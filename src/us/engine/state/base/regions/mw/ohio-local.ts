import raw from "../../../../../../../data/us/2026/local/oh/schedules.json" with { type: "json" };
import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Evidence } from "../../../../../contracts/values.ts";
import { type JurisdictionData, ohioLocalSchedulesSchema } from "../../../../../data/schema.ts";
import { CoverageError, type Fields, group, number } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { trackEvidence } from "../../../credits/evidence.ts";

export const ohioSchedules = ohioLocalSchedulesSchema.parse(raw);
type Schedules = typeof ohioSchedules;
type Levy = Schedules["schools"][string] | Schedules["municipalities"][string] | Schedules["workplaces"][string];

export const localAssumptions = {
  district:
    "Resident-weighted SD 100 returns, including untaxed areas. Traditional districts tax Ohio MAGI less exemptions. Earned-income districts tax compensation up to MAGI. One senior credit per return.",
  municipal:
    "Resident-weighted municipal and JEDD/JEDZ returns, assuming uniform pay and work at home. Includes overlap credits, estimated zero schedules and only active mapped workplace levies (#420). Indian Hill uses Ohio AGI and assumes ordinary private retirement income unless specified.",
};

// Full-year residents earn uniformly. Intersect inclusive Finder dates with the filing year before rounding.
function levyTax(base: number, levy: Levy, year: number) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const { from, through } = levy.effective;
  if (from <= start && through >= end) return Math.round(decimalProduct(base, levy.rate));
  const first = Date.parse(start);
  const next = Date.parse(`${year + 1}-01-01`);
  const day = next - Date.parse(end);
  const duration = Math.min(Date.parse(through) + day, next) - Math.max(Date.parse(from), first);
  return Math.round(decimalProduct(base, levy.rate, Math.max(0, duration / day)) / ((next - first) / day));
}

export function weightedDistrict(
  schedules: Schedules,
  traditional: number,
  earned: number,
  credit: number,
  used: Set<Evidence>,
) {
  const { population, schools, year } = schedules;
  used.add(population.evidence);
  let total = 0;
  let applied = 0;
  for (const { residents, school } of Object.values(population.areas)) {
    const district = schools[school];
    used.add(district.evidence);
    if (district.base === "no-tax") continue;
    const base = district.base === "traditional" ? traditional : earned;
    const tax = levyTax(base, district, year);
    const credited = Math.min(tax, credit);
    total += residents * (tax - credited);
    applied += residents * credited;
  }
  return { tax: total / population.total, credit: applied / population.total };
}

// Employer disability retirement on 1040 line 1h is part of the pension, not an extra receipt.
// Payments converted to ordinary retirement are outside that line.
export function ohioTaxablePension(adult: FilingUnit["adults"][number]) {
  return decimalSum(adult.annualQualifyingPension ?? 0, -(adult.disabilityLine1h ?? 0));
}

// Indian Hill lines 1–5. The ordinary private pensions in the household model fall under 4b, never 4a.
// Eligibility, not the state credit left after the liability cap, controls the deduction.
export function indianHillBase(
  unit: FilingUnit,
  magi: number,
  exemptions: number,
  params: Fields,
  data: JurisdictionData,
  schedules: Schedules,
  used: Set<Evidence>,
) {
  const cutoffs = group(params["municipal-agi-cutoffs"], "municipal-agi-cutoffs");
  if (magi <= number(cutoffs, "indian-hill", "USD/year")) return 0;
  const eligible = Math.round(decimalSum(...unit.adults.map(a => a.ohRetirementIncome ?? ohioTaxablePension(a))));
  if (
    !eligible ||
    unit.ohPriorLumpSumRetirementCredit ||
    unit.adults.some(a => a.ohLumpSum === "retirement" || a.ohLumpSum === "both")
  )
    return magi;
  const rules = data.incomeTax.credits;
  const rule = rules.status === "available" && rules.programs.find(p => p.program === "oh-retirement-income-v2");
  if (!rule) throw new CoverageError("ohRetirementIncome", "Missing Ohio retirement credit parameters (#420)");
  const retirement = trackEvidence(rule, used).params;
  const limits = retirement["retirement-income-through"];
  if (!Array.isArray(limits)) throw new CoverageError("ohRetirementIncome", "Missing Ohio retirement tiers (#420)");
  if (
    magi - exemptions >= number(retirement, "income-less-exemptions-through-exclusive", "USD/year") ||
    eligible <= number({ limit: limits[0] }, "limit", "USD/year")
  )
    return magi;
  const hill = schedules.retirement.indianHill;
  used.add(hill.evidence);
  return Math.max(0, magi - Math.min(eligible, hill.otherMaximumUsd));
}

export function weightedMunicipal(schedules: Schedules, wages: number, ohioAgiBase: number, used: Set<Evidence>) {
  const { population, municipalities, workplaces, year } = schedules;
  used.add(population.evidence);
  used.add(schedules.retirement.evidence);
  let total = 0;
  let applied = 0;
  for (const { residents, municipal, workplace } of Object.values(population.areas)) {
    const city = municipal && municipalities[municipal];
    const district = workplace && workplaces[workplace];
    // The schema permits unmatched boundary IDs only when explicitly listed. Finder's levies have expired.
    let bill = 0;
    if (city) {
      used.add(city.evidence);
      if (city.base !== "no-tax") bill = levyTax(city.base === "ohio-agi" ? ohioAgiBase : wages, city, year);
    }
    if (district) {
      used.add(district.evidence);
      const workplaceTax = levyTax(wages, district, year);
      if (city && bill && workplaceTax) {
        const credit = city.credit;
        if (!credit) throw new CoverageError("municipal.credit", `Missing overlap credit for ${city.name} (#420)`);
        used.add(credit.evidence);
        // RITA Form 37 caps line 5c before line 6. Other rosters give the final credit limit.
        const cap = Math.round(decimalProduct(wages, credit.cap));
        const offset = credit.evidence.sources.includes("p420-rita-credits")
          ? Math.round(decimalProduct(Math.min(workplaceTax, cap), credit.factor))
          : Math.min(Math.round(decimalProduct(workplaceTax, credit.factor)), cap);
        const credited = Math.min(bill, offset);
        bill -= credited;
        applied += residents * credited;
      }
      bill += workplaceTax;
    }
    total += residents * bill;
  }
  return { tax: total / population.total, credit: applied / population.total };
}
