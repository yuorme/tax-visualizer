import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs, StateIncomeTax, TaxLine, WorkerWageBases } from "../../../../../contracts/stages.ts";
import type { CoverageGap, Covered, Evidence } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import type { ScoredElection } from "../../../../household/elections.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { calculateFederalSubtraction } from "../../../federal-deduction/index.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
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

const boundedOregonGapPaths = new Set([
  "orSevereDisability",
  "orNetBenefits",
  "orRetirementHouseholdIncome",
  "orMedical",
  "orPriorService",
  "annualQualifyingPension",
]);

/** When Oregon's income tax return is incomplete, keep the default city-income line in the
 * known tax subtotal whenever the unanswered election(s) cannot change Portland's Arts Tax
 * or Eugene's Payroll Tax. */
export function oregonIncompleteCityTax({
  data,
  filingUnit,
  workers,
  inputs,
  gaps,
  price,
}: {
  data: JurisdictionData;
  filingUnit: FilingUnit;
  workers: readonly WorkerWageBases[];
  inputs: JurisdictionInputs;
  gaps: readonly CoverageGap[];
  price: (candidate: JurisdictionInputs) => Covered<ScoredElection>;
}): TaxLine | undefined {
  const cityInput = inputs.cityEffectivePercentOfGross;
  if (cityInput.status !== "available" || cityInput.origin !== "Default") return;
  const rule = oregonBaseRule(data);
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (!rule?.params["or-resident-city-v1"] || population?.stateTotal.status !== "available") return;
  const total = population.stateTotal.value;
  if (total <= 0) return;

  const city = group(rule.params["or-resident-city-v1"], "or-resident-city-v1");
  const portlandShare = levyResidents(population, "portland-arts") / total;
  const eugeneShare = levyResidents(population, "eugene-employee") / total;
  const eugene = eugenePayroll(city, workers, eugeneShare);
  const meta = cityEstimateMetadata(city, population.stateTotal.evidence, portlandShare, eugeneShare, eugene.evidence);
  const makeLine = (value: number): TaxLine => ({
    kind: "tax",
    category: "local-income",
    id: "city-income",
    jurisdiction: data.jurisdiction,
    amount: value,
    status: "estimated",
    evidence: meta.evidence,
    assumption: meta.assumption,
    householdLocal: true,
  });

  const grossWages = decimalSum(...workers.map(w => w.grossAnnualWages));
  const minimumAge = number(city, "portland-arts-minimum-age", "years");
  const taxableAdults = filingUnit.adults.filter(a => a.age >= minimumAge).length;
  if (grossWages <= 0) return makeLine(0);
  if (taxableAdults === 0) return makeLine(eugene.amount);

  const single = filingUnit.filingStatus === "single";
  const status = single ? "single" : "joint";
  const threshold = number(group(city["portland-arts-threshold"], "portland-arts-threshold"), status, "USD/year");
  const step = number(city, "portland-arts-dependent-step", "USD/year");
  const multiplier = number(
    group(city["portland-arts-dependent-multiplier"], "portland-arts-dependent-multiplier"),
    status,
    "multiplier",
  );
  const dependentDeduction = decimalProduct(filingUnit.dependents.length, step, multiplier);
  const cutoff = decimalSum(threshold, dependentDeduction);
  const minStandard = filingUnit.adults.some(a => a.claimableAsDependent)
    ? 0
    : number(group(rule.params["standard-deduction"], "standard-deduction"), filingUnit.filingStatus, "USD/year");
  const incomeWages = decimalSum(...workers.map(w => Math.max(0, w.federalIncomeWages)));
  if (Math.max(0, decimalSum(incomeWages, -minStandard)) <= cutoff) return makeLine(eugene.amount);

  const hasMissingBill = inputs.annualOwnerTax.status === "missing";
  const hasBoundedBill =
    gaps.some(g => g.path === "annualPropertyBill") && inputs.annualOwnerTax.status === "available";
  const allRecognized = gaps.every(
    g => boundedOregonGapPaths.has(g.path) || (g.path === "annualPropertyBill" && (hasMissingBill || hasBoundedBill)),
  );
  if (!allRecognized) return;

  const zeroBill = {
    status: "available" as const,
    value: 0,
    unit: "USD/year" as const,
    origin: "User-entered" as const,
    estimated: false as const,
  };
  const pensionGap = gaps.some(g => g.path === "annualQualifyingPension" || g.path === "orPriorService");
  const common: JurisdictionInputs = {
    ...inputs,
    westPricing: true,
    ...(pensionGap && { ordinaryPrivatePension: true }),
    ...(hasBoundedBill && { propertyReliefAlreadyIncluded: true }),
    ...(hasMissingBill && { annualOwnerTax: zeroBill, propertyReliefAlreadyIncluded: true }),
  };
  const variants: JurisdictionInputs[] = [
    { ...common, westRetirementBound: "minimum" },
    { ...common, westRetirementBound: "maximum" },
  ];
  if (pensionGap) {
    variants.push(
      { ...common, westRetirementBound: "minimum", pensionFullyExempt: true },
      { ...common, westRetirementBound: "maximum", pensionFullyExempt: true },
    );
  }
  if (hasBoundedBill) {
    variants.push(...variants.map(v => ({ ...v, annualOwnerTax: zeroBill })));
  }

  let agreed: number | undefined;
  for (const variant of variants) {
    const res = price(variant);
    if (res.status !== "complete") return;
    const value = res.value.stateTaxes[0].returnLines.cityIncomeTax;
    if (value === undefined) return;
    if (agreed === undefined) agreed = value;
    else if (Math.abs(agreed - value) > 1e-9) return;
  }
  if (agreed === undefined) return;
  // An unbounded missing property tax bill can only lower Oregon taxable income below
  // the threshold; if $0 property tax already gives $0 Portland Arts Tax, every bill does.
  if (hasMissingBill && Math.abs(agreed - eugene.amount) > 1e-9) return;
  return makeLine(agreed);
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
  // Exclude Oregon-taxable pensions so retirement income stays identical to main (#1176).
  const pension = filingUnit.adults.reduce(
    (sum, _, i) =>
      sum + (i ? (base.returnLines.spouseTaxablePension ?? 0) : (base.returnLines.primaryTaxablePension ?? 0)),
    0,
  );
  const wageTaxable = grossWages > 0 ? Math.max(0, base.taxableIncome - preliminaryFedSub - pension) : 0;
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
      const threshold = number(group(city["portland-arts-threshold"], "portland-arts-threshold"), status, "USD/year");
      const step = number(city, "portland-arts-dependent-step", "USD/year");
      const multiplier = number(
        group(city["portland-arts-dependent-multiplier"], "portland-arts-dependent-multiplier"),
        status,
        "multiplier",
      );
      const dependentDeduction = decimalProduct(filingUnit.dependents.length, step, multiplier);
      const artsTaxable = Math.max(0, decimalSum(wageTaxable, -dependentDeduction));
      const portlandBill =
        artsTaxable > threshold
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
