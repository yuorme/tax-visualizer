import type { FilingUnit } from "../../../../../contracts/household.ts";
import type {
  JurisdictionInputs,
  StateIncomeTax,
  StateTaxBase,
  TaxLine,
  WorkerWageBases,
} from "../../../../../contracts/stages.ts";
import type { Covered, Evidence } from "../../../../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../../../../data/schema.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import type { ScoredElection } from "../../../../household/elections.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { calculateFederalSubtraction } from "../../../federal-deduction/index.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import { openWestPensions, westGrossBill } from "../../../west/bounds.ts";
import { amount, CoverageError, group, number, rows } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";

export interface OregonLocalResult {
  lines: Record<string, number>;
  estimates: NonNullable<StateIncomeTax["localEstimates"]>;
}

function levyResidents(
  population: NonNullable<Extract<JurisdictionData["localIncome"], { status: "available" }>["population"]>,
  id: string,
) {
  let count = 0;
  for (const area of population.areas) {
    if (!area.levies.some(l => l.id === id)) continue;
    if (area.residents.status !== "available") throw new CoverageError(id, "Missing resident weight");
    count += area.residents.value;
  }
  if (!count) throw new CoverageError(id, "Missing resident levy");
  return count;
}

function collectEvidence(entries: readonly unknown[]): Evidence[] {
  const out: Evidence[] = [];
  for (const entry of entries) {
    if (entry && typeof entry === "object" && "evidence" in entry && entry.evidence) {
      out.push(entry.evidence as Evidence);
    }
  }
  return out;
}

function oregonBaseRule(data: JurisdictionData) {
  const set = data.incomeTax.base;
  return set.status === "available" ? set.programs.find(p => p.program === "or-resident-base-v2") : undefined;
}

function eugenePayroll(
  city: Fields,
  workers: readonly WorkerWageBases[],
  eugeneShare: number,
): { amount: number; evidence: Evidence[] } {
  const rate = number(city, "eugene-rate", "percent");
  const fullTimeHours = number(city, "eugene-full-time-hours", "count");
  const periods = rows(city["eugene-periods"], "eugene-periods");
  let bill = 0;
  for (const worker of workers) {
    const gross = worker.grossAnnualWages;
    const subject = Math.max(0, worker.federalIncomeWages);
    if (gross <= 0 || subject <= 0) continue;
    for (const period of periods) {
      const minWage = number(period, "minimum-wage", "USD");
      const share = number(period, "share-of-year", "fraction");
      const cutoff = decimalProduct(minWage, fullTimeHours);
      if (gross > cutoff) {
        bill = decimalSum(bill, decimalProduct(subject, share, rate, 0.01));
      }
    }
  }
  return {
    amount: bill * eugeneShare,
    evidence: collectEvidence([
      city["eugene-rate"],
      city["eugene-full-time-hours"],
      ...periods.flatMap(p => [p["minimum-wage"], p["share-of-year"]]),
    ]),
  };
}

function cityEstimateMetadata(
  city: Fields,
  stateTotalEvidence: Evidence,
  portlandShare: number,
  eugeneShare: number,
  eugeneEvidence: readonly Evidence[],
) {
  const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  const singleThreshold = number(
    group(city["portland-arts-threshold"], "portland-arts-threshold"),
    "single",
    "USD/year",
  );
  const jointThreshold = number(group(city["portland-arts-threshold"], "portland-arts-threshold"), "joint", "USD/year");
  const eugeneRate = number(city, "eugene-rate", "percent");
  return {
    assumption: `We assume you work all year with even monthly pay in your city of residence. Portland’s Arts Education Tax applies in Portland (${percent(portlandShare)} of Oregon residents) above ${usd(singleThreshold)} single or ${usd(jointThreshold)} joint/HoH Oregon taxable income after dependent deductions. Eugene’s ${eugeneRate}% payroll tax applies in Eugene (${percent(eugeneShare)}) above Oregon’s minimum wage on wages after pre-tax deductions; part-year or uneven pay can move the weighted estimate. Most Oregonians pay neither; we weight each tax by its share of residents.`,
    evidence: [
      stateTotalEvidence,
      ...collectEvidence([
        city["portland-arts-per-adult"],
        city["portland-arts-minimum-age"],
        city["portland-arts-dependent-step"],
      ]),
      ...eugeneEvidence,
    ],
  };
}

/** Oregon taxable income above which Portland's Arts Tax is due, after PCC 6.10.140's dependent deduction. */
function portlandLimit(city: Fields, status: "single" | "joint", unit: FilingUnit) {
  const amountFor = (key: string, units: "USD/year" | "multiplier") => number(group(city[key], key), status, units);
  return decimalSum(
    amountFor("portland-arts-threshold", "USD/year"),
    decimalProduct(
      unit.dependents.length,
      number(city, "portland-arts-dependent-step", "USD/year"),
      amountFor("portland-arts-dependent-multiplier", "multiplier"),
    ),
  );
}

/** Oregon-taxable pensions, excluded from local taxes so retirement income stays identical to main (#1176). */
function taxablePensions(base: Pick<StateTaxBase, "returnLines">) {
  return (base.returnLines.primaryTaxablePension ?? 0) + (base.returnLines.spouseTaxablePension ?? 0);
}

/** Preliminary payroll-withheld Eugene Community Safety Payroll Tax for Oregon's default city line.
 * Returns undefined if the city rule or population data is absent (preserving legacy benchmark behavior). */
export function oregonEugeneCityTax(
  data: JurisdictionData,
  workers: readonly WorkerWageBases[],
): { amount: number; evidence: Evidence[] } | undefined {
  const rule = oregonBaseRule(data);
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (!rule?.params["or-resident-city-v1"] || population?.stateTotal.status !== "available") return;
  const total = population.stateTotal.value;
  if (total <= 0) throw new CoverageError("localIncome.population", "Missing state population");
  const city = group(rule.params["or-resident-city-v1"], "or-resident-city-v1");
  const eugeneShare = levyResidents(population, "eugene-employee") / total;
  const result = eugenePayroll(city, workers, eugeneShare);
  return { amount: result.amount, evidence: [population.stateTotal.evidence, ...result.evidence] };
}

/** Dollars of Oregon taxable income. One federal and one Oregon tax-table row together move it by less, so a
 * comparison farther than this from the limit cannot change between two priced bills with the same elections. */
const tableRows = 50;

/** Oregon's default city line while its income tax return is incomplete. Eugene's payroll tax needs only wages.
 * Portland's Arts Tax turns on one comparison with Oregon taxable income, so reprice the return with every answer
 * the open questions still allow and keep the line only when all of them give the same tax. The open questions
 * come from the inputs: the reported gaps stop at the first question that matters. */
export function oregonIncompleteCityTax({
  data,
  federalData,
  filingUnit,
  workers,
  inputs,
  price,
}: {
  data: JurisdictionData;
  federalData: FederalData;
  filingUnit: FilingUnit;
  workers: readonly WorkerWageBases[];
  inputs: JurisdictionInputs;
  price: (candidate: JurisdictionInputs, unit: FilingUnit) => Covered<ScoredElection>;
}): TaxLine | undefined {
  const cityInput = inputs.cityEffectivePercentOfGross;
  if (cityInput.status !== "available" || cityInput.origin !== "Default") return;
  const rule = oregonBaseRule(data);
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (!rule?.params["or-resident-city-v1"] || population?.stateTotal.status !== "available") return;
  const { value: total, evidence: totalEvidence } = population.stateTotal;
  if (total <= 0) return;

  const city = group(rule.params["or-resident-city-v1"], "or-resident-city-v1");
  const portlandShare = levyResidents(population, "portland-arts") / total;
  const eugeneShare = levyResidents(population, "eugene-employee") / total;
  const eugene = eugenePayroll(city, workers, eugeneShare);
  const line = (value: number): TaxLine => ({
    kind: "tax",
    category: "local-income",
    id: "city-income",
    jurisdiction: data.jurisdiction,
    amount: value,
    status: "estimated",
    ...cityEstimateMetadata(city, totalEvidence, portlandShare, eugeneShare, eugene.evidence),
    householdLocal: true,
  });
  const minimumAge = number(city, "portland-arts-minimum-age", "years");
  if (!workers.some(w => w.grossAnnualWages > 0)) return line(0);
  if (!filingUnit.adults.some(a => a.age >= minimumAge)) return line(eugene.amount);

  const limit = portlandLimit(city, filingUnit.filingStatus === "single" ? "single" : "joint", filingUnit);
  const saltCap = number(
    group(
      program(federalData, "incomeTax", "us-federal-itemized-deductions-v1", filingUnit.filingStatus).params.salt,
      "salt",
    ),
    "maximum-deduction",
    "USD/year",
  );
  const fullSubtraction = federalSubtractionMaximum(data);
  const { adults } = filingUnit;
  const undecided = inputs.westLaunchClaims ? [] : adults.filter(a => a.orSevereDisability === undefined);
  const { pension, service } = openWestPensions(data.jurisdiction, adults, inputs);
  const claims: JurisdictionInputs[] = [];
  for (const westRetirementBound of ["minimum", "maximum"] as const)
    for (const pensionFullyExempt of pension ? [undefined, true as const] : [undefined])
      for (const orPensionCase of pension || service
        ? [undefined, "younger-only" as const, "credit-limit" as const]
        : [undefined])
        claims.push({
          ...inputs,
          westPricing: true,
          propertyReliefAlreadyIncluded: true,
          westRetirementBound,
          ...(pension && { ordinaryPrivatePension: true }),
          ...(pensionFullyExempt && { pensionFullyExempt }),
          ...(orPensionCase && { orPensionCase }),
        });

  let agreed: number | undefined;
  for (let disabled = 0; disabled <= undecided.length; disabled++) {
    const certified = new Set(undecided.slice(0, disabled));
    const unit = {
      ...filingUnit,
      adults: adults.map(a => (undecided.includes(a) ? { ...a, orSevereDisability: certified.has(a) } : a)),
    };
    // A bill still to be reduced by relief can end anywhere from zero to the entered amount. Schedule A and OR-A
    // stop counting property tax at the SALT cap, so no larger bill can change either return.
    const owner = inputs.annualOwnerTax;
    const gross = westGrossBill(data, unit, inputs)?.value;
    const highest = owner.status === "missing" ? saltCap : gross === undefined ? undefined : Math.min(gross, saltCap);
    for (const claim of claims) {
      const priced = new Map<number | undefined, ReturnType<typeof cityOutcome>>();
      const at = (bill: number | undefined) => {
        const known = priced.get(bill);
        if (known) return known;
        const annualOwnerTax =
          bill === undefined
            ? owner
            : ({
                status: "available",
                value: bill,
                unit: "USD/year",
                origin: "User-entered",
                estimated: false,
              } as const);
        const outcome = cityOutcome(price({ ...claim, annualOwnerTax }, unit));
        priced.set(bill, outcome);
        return outcome;
      };
      const agrees = (bill: number | undefined) => {
        const amount = at(bill)?.amount;
        agreed ??= amount;
        return amount !== undefined && amount === agreed;
      };
      // A higher bill only raises deductions and lowers the federal tax Oregon subtracts, so between two bills
      // taxable income stays within the range their extremes allow. If the winning elections differ, another
      // may win in between with any federal tax up to Oregon's full subtraction.
      const settled = (low: number, high: number): boolean => {
        const a = at(low);
        const b = at(high);
        if (!a || !b || !agrees(low) || !agrees(high)) return false;
        if (high - low <= 1) return true;
        const same = a.elections === b.elections;
        if (same && a.income === b.income && a.deduction === b.deduction && a.federalTax === b.federalTax) return true;
        const least =
          Math.min(a.income, b.income) -
          Math.max(a.deduction, b.deduction) -
          (same ? Math.max(a.federalTax, b.federalTax) : fullSubtraction);
        const most =
          Math.max(a.income, b.income) -
          Math.min(a.deduction, b.deduction) -
          (same ? Math.min(a.federalTax, b.federalTax) : 0);
        if (least > limit + tableRows || most < limit - tableRows) return true;
        const middle = Math.floor((low + high) / 2);
        return settled(low, middle) && settled(middle, high);
      };
      if (highest === undefined ? !agrees(undefined) : !settled(0, highest)) return;
    }
  }
  return agreed === undefined ? undefined : line(agreed);
}

function federalSubtractionMaximum(data: JurisdictionData) {
  const set = data.incomeTax.federalSubtraction;
  const rule = set.status === "available" && set.programs.find(p => p.program === "or-federal-income-tax-subtraction");
  if (!rule) throw new CoverageError("incomeTax.federalSubtraction", "Missing Oregon federal tax subtraction");
  return number(rule.params, "maximum", "USD/year");
}

function cityOutcome(result: Covered<ScoredElection>) {
  if (result.status === "incomplete") return;
  const { elections, stateReturn, stateTaxes } = result.value;
  const [base] = stateReturn.bases;
  return {
    amount: stateTaxes[0].returnLines.cityIncomeTax,
    elections: `${elections.federal}/${elections.state}`,
    income: base.adjustedGrossIncome - taxablePensions(base),
    deduction: base.deduction,
    federalTax: base.federalTaxSubtraction,
  };
}

/** Metro SHS, Multnomah County Preschool for All, Portland Arts Education Tax, and Eugene Community Safety
 * Payroll Tax. County taxes apply to full-year residents' Oregon taxable wage income above filing-status
 * thresholds (Forms MET-40 and MC-40; p1172-or.md). City taxes weight Portland's fixed Arts Tax (PCC 6.10)
 * and Eugene's 0.44% payroll tax (Ordinance 20616) by each city's share of Oregon residents (p1203-or.md). */
export function oregonLocal(input: CreditInput): OregonLocalResult | undefined {
  const { base, data, filingUnit, jurisdictionInputs: facts } = input;
  const countyInput = facts.countyEffectivePercentOfGross;
  const cityInput = facts.cityEffectivePercentOfGross;
  const countyDefault = countyInput.status === "available" && countyInput.origin === "Default";
  const cityDefault = cityInput.status === "available" && cityInput.origin === "Default";
  if (!countyDefault && !cityDefault) return;

  const rule = oregonBaseRule(data);
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (!rule || population?.stateTotal.status !== "available") return;

  const hasCountyRule = countyDefault && Boolean(rule.params["or-resident-local-v1"]);
  const hasCityRule = cityDefault && Boolean(rule.params["or-resident-city-v1"]);
  if (!hasCountyRule && !hasCityRule) return;

  const grossWages = decimalSum(...input.workers.map(w => w.grossAnnualWages));
  if (grossWages <= 0 && !hasCityRule) return;

  const total = population.stateTotal.value;
  if (total <= 0) throw new CoverageError("localIncome.population", "Missing state population");

  // On the preliminary pass, base.taxableIncome precedes Oregon's federal tax subtraction.
  // Subtract the provisional federal tax subtraction so households under the Oregon taxable
  // income thresholds do not remit preliminary local income tax into Schedule A or OR-A line 5.
  let preliminaryFedSub = 0;
  if (grossWages > 0 && input.federal.pass === "preliminary") {
    const sub = calculateFederalSubtraction({
      ...input,
      pass: "final",
      federal: input.federal.linesBeforeIncomeTaxSalt,
    });
    if (sub.status === "complete") preliminaryFedSub = sub.value;
  }
  const wageTaxable = grossWages > 0 ? Math.max(0, base.taxableIncome - preliminaryFedSub - taxablePensions(base)) : 0;
  const single = base.filingStatus === "single" || base.filingStatus === "married-filing-separately";
  const status = single ? "single" : "joint";
  const wageTax = (key: "countyEffectivePercentOfGross" | "cityEffectivePercentOfGross") =>
    decimalProduct(grossWages, amount(facts[key], key), 0.01);
  const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

  const estimates: NonNullable<StateIncomeTax["localEstimates"]> = {};
  let countyIncomeTax = wageTax("countyEffectivePercentOfGross");
  if (hasCountyRule && wageTaxable > 0) {
    const p = group(rule.params["or-resident-local-v1"], "or-resident-local-v1");
    const limit = (key: string) => number(group(p[key], key), status, "USD/year");
    const tax = (threshold: string, rate: string) =>
      roundShare(Math.max(0, wageTaxable - limit(threshold)), number(p, rate, "percent"), 100);
    const metroBill = tax("metro-threshold", "metro-rate");
    // MC-40 Part II rounds Tier 1 (line 6) and Tier 2 (line 7) separately to whole dollars before adding on line 8.
    const preschoolBill =
      tax("preschool-threshold", "preschool-rate") + tax("preschool-second-threshold", "preschool-second-rate");
    if (metroBill || preschoolBill) {
      const metroShare =
        (levyResidents(population, "metro-shs") * number(p, "metro-district-share", "fraction")) / total;
      const preschoolShare = levyResidents(population, "multnomah-pfa") / total;
      const countyIncrease = metroBill * metroShare + preschoolBill * preschoolShare;
      countyIncomeTax = decimalSum(countyIncomeTax, countyIncrease);
      estimates["county-income"] = {
        assumption: `We assume you live and work in the same place. Above the income thresholds, Metro SHS applies in the Metro district (${percent(metroShare)} of Oregon residents). Preschool for All applies only in Multnomah County (${percent(preschoolShare)}). Most Oregonians pay neither. We weight each tax by its share of residents.`,
        evidence: [
          population.stateTotal.evidence,
          ...collectEvidence([p["metro-district-share"], p["metro-rate"], p["preschool-rate"]]),
        ],
      };
    }
  }

  let cityIncomeTax = wageTax("cityEffectivePercentOfGross");
  if (hasCityRule) {
    const city = group(rule.params["or-resident-city-v1"], "or-resident-city-v1");
    const portlandShare = levyResidents(population, "portland-arts") / total;
    const eugeneShare = levyResidents(population, "eugene-employee") / total;
    let portlandWeighted = 0;
    let eugeneWeighted = 0;
    const eugene = eugenePayroll(city, input.workers, eugeneShare);
    if (grossWages > 0) {
      const minimumAge = number(city, "portland-arts-minimum-age", "years");
      const taxableAdults = filingUnit.adults.filter(a => base.adultIds.includes(a.id) && a.age >= minimumAge).length;
      const portlandBill =
        wageTaxable > portlandLimit(city, status, filingUnit)
          ? decimalProduct(taxableAdults, number(city, "portland-arts-per-adult", "USD/year"))
          : 0;
      portlandWeighted = portlandBill * portlandShare;
      eugeneWeighted = eugene.amount;
    }
    cityIncomeTax = decimalSum(portlandWeighted, eugeneWeighted);
    estimates["city-income"] = cityEstimateMetadata(
      city,
      population.stateTotal.evidence,
      portlandShare,
      eugeneShare,
      eugene.evidence,
    );
  }

  if (!Object.keys(estimates).length) return;
  return {
    lines: { countyIncomeTax, cityIncomeTax },
    estimates,
  };
}
