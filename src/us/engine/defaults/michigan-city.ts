import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { federallyClaimable } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import { claimedDependents } from "../state/credits/shared.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import type { DefaultTaxesInput } from "./taxes.ts";

const otherIncome = {
  investment: "interest, dividends or investment gains",
  business: "business, partnership or rental income",
  other: "estate, trust or other taxable income",
};

function filedTax(wages: number, retirement: number, exemption: number, rate: number, keepsCents = false) {
  const base = keepsCents ? decimalSum(wages, retirement) : Math.round(wages) + Math.round(retirement);
  const tax = decimalProduct(Math.max(0, base - exemption), rate);
  return keepsCents ? Math.round(decimalProduct(tax, 100)) / 100 : Math.round(tax);
}

export function michiganCityTax({
  data,
  quantities,
  scenario,
  inputs,
}: Pick<DefaultTaxesInput, "data" | "quantities" | "scenario" | "inputs">): JurisdictionInputs["miCityTax"] {
  const local = data.localIncome;
  const rate = inputs.cityEffectivePercentOfGross;
  if (local.status !== "available" || !local.residentCityReturns || rate.status !== "available") return undefined;
  const { filingUnit } = scenario;
  const wageOverride = rate.origin === "User-entered";
  const { population, residentCityReturns: schedule } = local;
  const missing = (reason: string, path?: string) => ({
    tax: { status: "missing", unit: "USD/year", reason, ...(path && { gaps: [{ path, reason }] }) } as const,
    evidence: schedule.evidence,
  });
  if (filingUnit.miCityOtherIncome)
    return missing(
      `Michigan city tax needs return amounts and exclusions for ${otherIncome[filingUnit.miCityOtherIncome]}. https://github.com/yuorme/tax-visualizer/issues/821`,
      "miCityOtherIncome",
    );
  if (wageOverride && !filingUnit.adults.some(a => a.annualQualifyingPension || a.iaSurvivorPensions?.length))
    return undefined;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value)
    return missing("Michigan resident city tax requires the statewide resident population");
  if (quantities.workers.status === "incomplete") return missing(quantities.workers.gaps.map(g => g.reason).join("; "));
  const wages = totalIncomeWages(quantities.workers.value);
  let nonspouse = 0;
  let nonspouseIra = 0;
  let spouse = 0;
  let unclassified = 0;
  for (const adult of filingUnit.adults) {
    const pension = adult.annualQualifyingPension ?? 0;
    const payments = adult.iaSurvivorPensions ?? [];
    const remainder = decimalSum(pension, ...payments.map(p => -p.amount));
    if (remainder < 0)
      return missing(
        "Michigan city survivor payments exceed the recipient's pension. https://github.com/yuorme/tax-visualizer/issues/821",
        "iaSurvivorPensions",
      );
    for (const p of payments) {
      if (p.beneficiary === "surviving-spouse") spouse = decimalSum(spouse, p.amount);
      else {
        nonspouse = decimalSum(nonspouse, p.amount);
        if (p.inheritedIra) nonspouseIra = decimalSum(nonspouseIra, p.amount);
      }
    }
    if (!adult.miCityQualifiedPension) unclassified = decimalSum(unclassified, remainder);
  }
  const claimableFilers = filingUnit.adults.filter(federallyClaimable).length;
  const ordinary = filingUnit.adults.length - claimableFilers + claimedDependents(scenario).length;
  const extra = filingUnit.adults.reduce(
    (n, a) => n + Number(a.age >= schedule.seniorAge) + Number(!!a.legallyBlind),
    0,
  );
  let weighted = 0;
  let uncertainty = 0;
  const totalRetirementAtIssue = decimalSum(nonspouse, spouse, unclassified);
  for (const area of population.areas) {
    for (const levy of area.levies) {
      const city = schedule.cities[levy.id];
      if (!city || area.residents.status !== "available")
        return missing(`Missing city terms or population for ${levy.id}`);
      const exemptions =
        ordinary + (city.allowsClaimableFiler ? claimableFilers : 0) + (city.noAgeOrBlindAllowance ? 0 : extra);
      const exemption = exemptions * city.exemptionDollars;
      const deathBenefits = city.retirementRule === "death-beneficiary";
      const known = deathBenefits ? nonspouse : city.retirementRule === "inherited-ira" ? nonspouseIra : 0;
      const filed = filedTax(wages, known, exemption, city.rateFraction, city.keepsCents);
      // Replace only the wage-only return. Retirement still uses the exemptions left after wages.
      const replaced = wageOverride ? filedTax(wages, 0, exemption, city.rateFraction, city.keepsCents) : 0;
      weighted += area.residents.value * (filed - replaced);
      if (city.retirementRule !== "exempt") {
        const possible = deathBenefits ? decimalSum(nonspouse, unclassified) : totalRetirementAtIssue;
        if (possible > known) {
          const upper = filedTax(wages, possible, exemption, city.rateFraction, city.keepsCents);
          uncertainty += area.residents.value * (upper - filed);
        }
      }
    }
  }
  const statePopulation = population.stateTotal.value;
  if (wageOverride && weighted === 0 && uncertainty === 0) return undefined;
  const grossWages = decimalSum(...filingUnit.adults.map(a => a.grossAnnualWages));
  const overrideTax = wageOverride ? decimalProduct(0.01, rate.value, grossWages) : 0;
  const returnTax = weighted / statePopulation;
  const estimated = overrideTax + returnTax;
  if (uncertainty > materiality.annualTaxUsd * statePopulation) {
    const maximum = overrideTax + (weighted + uncertainty) / statePopulation;
    return missing(
      `Michigan city tax depends on the local treatment of the IRA or pension distribution ($${estimated.toFixed(2)} to $${maximum.toFixed(2)} statewide). https://github.com/yuorme/tax-visualizer/issues/821`,
      "miCityQualifiedPension",
    );
  }
  const effectivePercentOfGross =
    !wageOverride && nonspouse === 0 && grossWages > 0 ? (estimated / grossWages) * 100 : undefined;
  return {
    tax: {
      status: "available",
      origin: "Default",
      unit: "USD/year",
      value: estimated,
      ...(uncertainty > 0 && { assumption: "Assumes exemption where retirement treatment is uncertain" }),
      evidence: schedule.evidence,
    },
    ...(effectivePercentOfGross !== undefined && { effectivePercentOfGross }),
    ...(wageOverride && { wageOverride: { percent: rate.value, wageTax: overrideTax, retirementTax: returnTax } }),
    evidence: schedule.evidence,
  };
}
