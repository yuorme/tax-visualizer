import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { covered, number } from "../federal/parameters.ts";
import type { ScoredElection } from "./elections.ts";

type Price = (inputs: JurisdictionInputs) => Covered<ScoredElection>;

// Compare whole returns, including the SALT payment in the preliminary pass. SB 16
// cannot be selected just by comparing the two Wisconsin taxable incomes.
export function priceMidwest(scenario: UsScenario, data: JurisdictionData, inputs: JurisdictionInputs, price: Price) {
  const unit = scenario.filingUnit;
  const { adults } = unit;
  const mn = data.jurisdiction === "US-MN";
  const set = data.incomeTax.base;
  const rule =
    set.status === "available" &&
    set.programs.find(p => p.program === (mn ? "mn-resident-income-v2" : "wi-resident-income-v3"));
  if (!rule) return price(inputs);
  const ages = covered(() => ({
    senior: number(rule.params, "senior-age", "years"),
    restricted: mn ? Infinity : number(rule.params, "restricted-age", "years"),
  }));
  if (ages.status === "incomplete") return ages;
  const restricted = adults.some(a => attainedAge(a) >= ages.value.restricted && a.annualQualifyingPension);
  const select = (facts: JurisdictionInputs) => {
    const regular = price(facts);
    if (!restricted || regular.status === "incomplete") return regular;
    const elected = price({ ...facts, wiRestrictedRetirement: true });
    if (elected.status === "incomplete") return elected;
    return elected.value.score < regular.value.score ? elected : regular;
  };
  const variants = [inputs];
  const gaps: CoverageGap[] = [];
  function vary(path: string, reason: string, ...alternatives: Partial<JurisdictionInputs>[]) {
    gaps.push({ path, reason });
    const previous = variants.slice();
    for (const change of alternatives) for (const v of previous) variants.push({ ...v, ...change });
  }
  if (
    !inputs.ordinaryPrivatePension &&
    adults.some(a => a.annualQualifyingPension && !(mn ? a.mnPension : a.wiPension))
  ) {
    variants[0] = { ...inputs, ordinaryPrivatePension: true };
    vary(
      "annualQualifyingPension",
      "Classify the pension for this state on Retirement (#696)",
      { pensionFullyExempt: true },
      ...(mn ? [{ mnRailroadPension: true }] : []),
    );
  }
  const renter = scenario.tenure === "renter";
  if (
    mn &&
    renter &&
    adults.some(a => a.legallyBlind) &&
    !adults.some(a => attainedAge(a) >= ages.value.senior) &&
    unit.mnRenterDisabled === undefined
  )
    vary("mnRenterDisabled", "Confirm disability for M1RENT line 6 under Home (#794)", { mnDisabledRenter: true });
  if (!mn && adults.some(outsideWorkingAgeCoverage)) {
    if (adults.some(a => a.legallyBlind && a.grossAnnualWages && a.wiBlindTransport === undefined))
      vary("wiBlindTransport", "Enter qualifying transportation or zero under Retirement (#696)", {
        wiMaximumTransport: true,
      });
    if (
      unit.wiHomesteadDisabled === undefined &&
      adults.some(a => a.legallyBlind) &&
      !adults.some(a => a.grossAnnualWages)
    )
      vary("wiHomesteadDisabled", "Confirm disability for Schedule H under Home (#794)", { wiDisabledClaim: true });
    if (renter && unit.wiRentIncludesHeat === undefined && !inputs.ordinaryPrivatePension)
      vary("wiRentIncludesHeat", "Confirm whether rent includes heat under Home (#794)", { wiSeparateHeat: true });
    if (
      !inputs.ordinaryPrivatePension &&
      unit.wiAdditionalHomesteadIncome === undefined &&
      adults.some(a => a.annualQualifyingPension)
    )
      vary(
        "wiAdditionalHomesteadIncome",
        "Enter additional Schedule H receipts including pension basis or zero under Home (#794)",
        { wiNoHomestead: true },
      );
  }
  const baseline = select(variants[0]);
  if (baseline.status === "incomplete" || variants.length === 1) return baseline;
  let low = baseline.value.score;
  let high = low;
  for (const variant of variants.slice(1)) {
    const next = select(variant);
    if (next.status === "incomplete") return next;
    low = Math.min(low, next.value.score);
    high = Math.max(high, next.value.score);
    if (high - low > materiality.annualTaxUsd) return { status: "incomplete" as const, gaps };
  }
  return baseline;
}
