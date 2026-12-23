import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, federallyClaimable, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, StateContext } from "../../contracts/stages.ts";
import { group, number, positive, rows } from "../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { amount, CoverageError, flag } from "./base/shared.ts";
import { roundShare } from "./federal-deduction/rounding.ts";

type PaWages = Pick<StateContext, "data" | "workers" | "filingUnit" | "jurisdictionInputs">;

function paSchedules(data: PaWages["data"]) {
  const base = data.incomeTax.base;
  const program = base.status === "available" && base.programs.find(p => p.id === "pa-gross-compensation");
  const local = data.localIncome;
  const total = local.status === "available" && local.population?.stateTotal;
  if (!program || !total || total.status !== "available" || !total.value)
    throw new CoverageError("localIncome.population", "Missing Pennsylvania resident schedules or weights");
  return { params: group(program.params["pa-resident-local-v1"], "pa-resident-local-v1"), population: total.value };
}

function compensation(worker: PaWages["workers"][number]) {
  return decimalSum(worker.grossAnnualWages, -worker.section125Reduction);
}

function localRetirement(a: FilingUnit["adults"][number], facts: JurisdictionInputs) {
  return a.paLocalTaxablePension ?? (facts.paExcludeLocalPension ? 0 : paRetirementCompensation(a, facts));
}

// One worksite per wage earner. A pension by itself does not establish employment.
function paWorkers({ workers, filingUnit, jurisdictionInputs }: PaWages) {
  return workers
    .filter(w => w.grossAnnualWages > 0)
    .map(w => {
      const adult = filingUnit.adults.find(a => a.id === w.workerId);
      if (!adult) throw new CoverageError("workers", "Missing PA worker");
      const pension = localRetirement(adult, jurisdictionInputs);
      return {
        adult,
        gross: decimalSum(w.grossAnnualWages, pension),
        earned: decimalSum(compensation(w), pension),
      };
    });
}

/** Apply each authority's exemption before combining the two fees for installment collection. */
function paLocalServices(
  { params, population }: ReturnType<typeof paSchedules>,
  workers: ReturnType<typeof paWorkers>,
) {
  const periods = positive(params, "pay-periods", "count");
  const limit = number(params, "lump-sum-through", "USD/year");
  const schedules = rows(params["local-services"], "local-services");
  let cents = 0;
  for (const { earned } of workers) {
    for (const row of schedules) {
      const fee = (authority: string) => {
        const minimum = `${authority}-minimum`;
        return minimum in row && earned < number(row, minimum, "USD/year") ? 0 : number(row, authority, "USD/year");
      };
      const combined = fee("municipal") + fee("school");
      const due = combined <= limit ? combined * 100 : Math.floor((combined * 100) / periods) * periods;
      cents += due * number(row, "residents", "count");
    }
  }
  return cents / (100 * population);
}

// An approved partial SP also qualifies for the full city rate reduction. Follow SP's
// combined household columns, including the separately rounded nontaxable premium entry.
function paPetitionRange({ data, workers, filingUnit, jurisdictionInputs }: PaWages) {
  const credits = data.incomeTax.credits;
  const sp = credits.status === "available" && credits.programs.find(p => p.id === "pa-tax-forgiveness");
  if (!sp) throw new CoverageError("pa-tax-forgiveness", "Missing Schedule SP");
  const allowed = sp.params["qualifying-relationships"];
  if (!Array.isArray(allowed)) throw new CoverageError("qualifying-relationships", "Missing Schedule SP relationships");
  let confirmed = 0;
  let possible = 0;
  const details = filingUnit.paDescendantRelationships;
  for (const d of filingUnit.dependents) {
    if (!d.childTaxCreditQualifyingChild && !d.otherDependentCreditEligible) continue;
    const detail = details && Object.hasOwn(details, d.id) ? details[d.id] : undefined;
    const keys =
      d.relationship !== "descendant" ? [d.relationship] : detail ? [detail] : ["grandchild", "other-descendant"];
    if (keys.every(key => allowed.includes(key))) confirmed++;
    if (keys.some(key => allowed.includes(key))) possible++;
  }
  const joint = filingUnit.filingStatus === "married-filing-jointly";
  const ceiling = (count: number) =>
    number(sp.params, joint ? "married-full-income-cap" : "unmarried-full-income-cap", "USD/year") +
    count * number(sp.params, "per-dependent-child", "USD/year") +
    number(sp.params, "partial-last-excess", "USD/year");
  const pay = decimalSum(
    ...workers.map(compensation),
    ...filingUnit.adults.map(a => paRetirementCompensation(a, jurisdictionInputs)),
  );
  const premiums = Math.round(decimalSum(...workers.map(w => w.section125Reduction)));
  return { pay, confirmed: ceiling(confirmed) - premiums, possible: ceiling(possible) - premiums, params: sp.params };
}

function paPetitionEligible(input: PaWages) {
  const { pay, confirmed, possible } = paPetitionRange(input);
  const taxable = Math.round(pay);
  if (!taxable || taxable > possible) return false;
  return taxable <= confirmed ? true : "unknown";
}

/** 72 P.S. §7301(c.2): another taxpayer's §151 dependent can't claim forgiveness, whatever that taxpayer's income.
 * Ohio's exemption has its own income limit, so a No there leaves federal dependency unknown. */
export function paDependents(adults: FilingUnit["adults"]) {
  return {
    known: adults.filter(federallyClaimable),
    unknown: adults.filter(a => a.claimableAsDependent === undefined && a.ohExemptionAllowableToAnother === false),
  };
}

/** Philadelphia's reduction in tax on these adults' wages after an approved petition. */
function paRefund({ params, population }: ReturnType<typeof paSchedules>, workers: ReturnType<typeof paWorkers>) {
  const gross = decimalSum(...workers.map(w => w.gross));
  const cityPay = (gross * number(params, "philadelphia-residents", "count")) / population;
  const before = positive(params, "days-before-july", "days");
  const after = positive(params, "days-from-july", "days");
  const rate =
    (before * number(params, "wage-rate", "percent") + after * number(params, "july-wage-rate", "percent")) /
    (before + after);
  const wage = (cityPay * rate) / 100;
  return { wage, relief: wage - (cityPay * number(params, "petition-rate", "percent")) / 100 };
}

/** Forgiveness on every PA return, plus the default city refund, that turns on an unknown dependency. */
export function paUnknownRelief(input: PaWages): number {
  const { unknown } = paDependents(input.filingUnit.adults);
  if (!unknown.length) return 0;
  const { pay, possible, params } = paPetitionRange(input);
  const taxable = Math.round(pay);
  if (!taxable || taxable > possible) return 0;
  const excess = Math.max(0, taxable - possible + number(params, "partial-last-excess", "USD/year"));
  const percent =
    100 -
    Math.ceil(excess / positive(params, "phaseout-step", "USD/year")) * number(params, "reduction-per-step", "percent");
  const schedule = input.data.incomeTax.schedule;
  const flat = schedule.status === "available" && schedule.programs.find(p => p.program === "pa-flat-wages");
  if (!flat) throw new CoverageError("incomeTax.schedule", "Missing Pennsylvania rate");
  const awards = unknown.map(a => {
    const wages = input.workers.filter(w => w.workerId === a.id).map(compensation);
    const income = Math.round(decimalSum(...wages, paRetirementCompensation(a, input.jurisdictionInputs)));
    return roundShare(roundShare(income, number(flat.params, "rate", "percent"), 100), percent, 100);
  });
  const city = input.jurisdictionInputs.cityEffectivePercentOfGross;
  if (city.status !== "available" || city.origin !== "Default") return decimalSum(...awards);
  const workers = paWorkers(input).filter(w => unknown.includes(w.adult));
  return decimalSum(...awards, paRefund(paSchedules(input.data), workers).relief);
}

/** Separate annual Act 32 returns. Philadelphia withholds on gross and refunds by petition after filing. */
export function paLocalWages(input: PaWages) {
  const schedules = paSchedules(input.data);
  const { params, population } = schedules;
  const before = positive(params, "days-before-july", "days");
  const after = positive(params, "days-from-july", "days");
  const days = before + after;
  const rates = rows(params["earned-income"], "earned-income");
  const workers = paWorkers(input);
  let filed = 0;
  for (const { earned } of workers) {
    // §502(c)(1) requires whole dollars on the annual return, including the wage entry.
    const pay = Math.round(earned);
    if (!pay) continue;
    for (const row of rates) {
      const reduced = "minimum" in row && pay < number(row, "minimum", "USD/year");
      const rate = number(row, reduced ? "below" : "rate", "percent");
      const tax =
        "july-rate" in row
          ? roundShare(
              pay,
              decimalSum(decimalProduct(rate, before), decimalProduct(number(row, "july-rate", "percent"), after)),
              days * 100,
            )
          : roundShare(pay, rate, 100);
      filed += tax * number(row, "residents", "count");
    }
  }
  const { wage } = paRefund(schedules, workers);
  // The petition needs the worker's own approved Schedule SP. Both spouses' income still counts for eligibility.
  const { known, unknown } = paDependents(input.filingUnit.adults);
  const claimants = workers.filter(w => !known.includes(w.adult));
  const eligible = claimants.length && flag(params, "claim-refund") && paPetitionEligible(input);
  const relief = eligible ? paRefund(schedules, claimants).relief : 0;
  const refundGap =
    eligible && claimants.some(w => unknown.includes(w.adult)) && paUnknownRelief(input) > materiality.annualTaxUsd
      ? {
          path: "claimableAsDependent",
          reason: "Confirm federal dependency separately from the Ohio exemption for the Philadelphia refund (#664)",
        }
      : eligible === "unknown" && relief > materiality.annualTaxUsd
        ? {
            path: "paDescendantRelationships",
            reason: "Schedule SP needs the claimed descendant's relationship for the Philadelphia refund (#909)",
          }
        : undefined;
  const refund = eligible === true && !refundGap ? relief : 0;
  const lst = paLocalServices(schedules, workers);
  const retired = input.filingUnit.adults.filter(
    a => !input.workers.some(w => w.workerId === a.id && w.grossAnnualWages),
  );
  const pension = paRetirementEit(input.data, input.jurisdictionInputs, { adults: retired });
  const eit = decimalSum(filed / population, pension);
  return { eit, wage, lst, refund, refundGap, bill: decimalSum(eit, wage, lst) };
}

type PaTrial = JurisdictionInputs & { paPortions?: ReadonlyMap<string, number> };

export function paRetirementCompensation(a: FilingUnit["adults"][number], facts: PaTrial) {
  const portion = facts.paPortions?.get(a.id);
  if (portion !== undefined) return portion;
  const kind = a.paPension;
  if (kind === "ordinary") return a.paTaxablePension ?? 0;
  const unknown = (!kind && !facts.ordinaryPrivatePension) || kind === "unclassified";
  return kind === "taxable" || (unknown && facts.northeastPensionBound === "taxable")
    ? (a.annualQualifyingPension ?? 0)
    : 0;
}

// A pension can first establish positive compensation and then take the household
// out of the petition band. Allocate each boundary to either spouse first, keeping
// any confirmed retirement amounts fixed. The caller also tests all and none.
export function paPensionTrials(input: PaWages): PaTrial[] {
  const { filingUnit, jurisdictionInputs } = input;
  const unknown = filingUnit.adults.filter(
    a =>
      a.annualQualifyingPension &&
      (a.paPension === "unclassified" || (!a.paPension && !jurisdictionInputs.ordinaryPrivatePension)),
  );
  const full = decimalSum(...unknown.map(a => a.annualQualifyingPension ?? 0));
  const targets = new Set(unknown.map(a => a.annualQualifyingPension ?? 0));
  const city = jurisdictionInputs.cityEffectivePercentOfGross;
  if (city.status === "available" && city.origin === "Default" && input.workers.some(w => w.grossAnnualWages)) {
    const { pay, confirmed, possible } = paPetitionRange(input);
    // Adding whole dollars moves the rounded SP entry by the same amount.
    // Test the first positive entry even when the state credit rounds to zero.
    const taxable = Math.round(pay);
    if (!taxable) targets.add(1);
    for (const ceiling of [confirmed, possible]) {
      targets.add(ceiling - taxable);
      targets.add(ceiling - taxable + 1);
    }
  }
  const trials: PaTrial[] = [];
  const seen = new Set<string>();
  for (const amount of targets) {
    if (amount <= 0 || amount >= full) continue;
    for (const order of [unknown, [...unknown].reverse()]) {
      let remaining = amount;
      const paPortions = new Map<string, number>();
      for (const a of order) {
        const part = Math.min(remaining, a.annualQualifyingPension ?? 0);
        paPortions.set(a.id, part);
        remaining = decimalSum(remaining, -part);
      }
      const key = unknown.map(a => paPortions.get(a.id)).join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      trials.push({
        ...jurisdictionInputs,
        northeastPensionBound: "taxable",
        northeastClaimBound: "common",
        paPortions,
      });
    }
  }
  return trials;
}

export function missingPaLocalPension(unit: FilingUnit, facts: JurisdictionInputs) {
  // State compensation can unlock a petition even when the same pay is locally exempt.
  // Test that endpoint too when the state classification itself is unanswered.
  const taxable = { ...facts, northeastPensionBound: "taxable" as const };
  return unit.adults.some(a => a.paLocalTaxablePension === undefined && paRetirementCompensation(a, taxable) > 0);
}

// Act 32 follows state compensation. Philadelphia §104 excludes qualifying periodic payments.
// Keep the income-only rate for entered rates and adults without a worksite.
export function paRetirementEit(
  data: StateContext["data"],
  jurisdictionInputs: JurisdictionInputs,
  { adults }: Pick<FilingUnit, "adults">,
) {
  if (data.jurisdiction !== "US-PA") return 0;
  const taxable = decimalSum(...adults.map(a => localRetirement(a, jurisdictionInputs)));
  return taxable ? incomeComponent(data, jurisdictionInputs, "city", taxable) : 0;
}

function incomeComponent(
  data: StateContext["data"],
  jurisdictionInputs: JurisdictionInputs,
  component: "city" | "county",
  gross: number,
) {
  const local = data.localIncome;
  const areas = local.status === "available" ? (local.population?.areas ?? []) : [];
  const paCityIncomeTax = jurisdictionInputs.paCityIncomeTaxPercentOfGross;
  const rate = jurisdictionInputs[`${component}EffectivePercentOfGross`];
  if (rate.status === "inapplicable" || (rate.status === "available" && rate.value === 0)) return 0;
  // A PA city entry represents the filed income tax unless the household supplies the split.
  if (
    component === "city" &&
    data.jurisdiction === "US-PA" &&
    rate.status === "available" &&
    rate.origin === "User-entered"
  ) {
    return decimalProduct(gross, paCityIncomeTax ?? rate.value, 0.01);
  }
  const levies = areas.flatMap(area =>
    area.levies.filter(levy => levy.component === component).map(levy => ({ levy, residents: area.residents })),
  );
  const isOccupational = ({ levy }: (typeof levies)[number]) => levy.statutoryBase.kind === "per-worker";
  let share = 1;
  if (levies.some(isOccupational)) {
    if (levies.every(isOccupational)) return 0;
    // A mixed component uses the same resident-weighted benchmark dollars as its effective rate.
    let income = 0;
    let total = 0;
    for (const row of levies) {
      const tax = row.levy.annualTaxAtBenchmark;
      if (tax.status !== "available" || row.residents.status !== "available")
        throw new CoverageError("localIncome.population", "Missing weights for the deductible share of local tax");
      const weighted = tax.value * row.residents.value;
      total += weighted;
      if (!isOccupational(row)) income += weighted;
    }
    if (!total) throw new CoverageError("localIncome.population", "No benchmark tax to apportion the local payment");
    share = income / total;
  }
  return decimalProduct(gross, amount(rate, component), 0.01, share);
}

/** Schedule A line 5a excludes flat occupational privilege taxes.
 * The levy inventory supplies the default split for mixed income taxes and fees. */
export function apportionLocalIncomeTax({
  data,
  workers,
  jurisdictionInputs,
  localIncomeTax: billed,
  scenario,
}: Pick<StateContext, "data" | "workers" | "jurisdictionInputs"> & {
  localIncomeTax: number;
  scenario: UsScenario;
}): number {
  const local = data.localIncome;
  const areas = local.status === "available" ? (local.population?.areas ?? []) : [];
  const paCityIncomeTax = jurisdictionInputs.paCityIncomeTaxPercentOfGross;
  if (!billed || (!areas.length && paCityIncomeTax === undefined)) return billed;
  const city = jurisdictionInputs.cityEffectivePercentOfGross;
  if (data.jurisdiction === "US-PA" && city.status === "available" && city.origin === "Default") {
    // Keep actual EIT, gross Wage Tax withholding, county and pension payments.
    // The subsequent Philadelphia petition is a separate refundable credit.
    const earners = paWorkers({ data, workers, jurisdictionInputs, filingUnit: scenario.filingUnit });
    return decimalSum(billed, -paLocalServices(paSchedules(data), earners));
  }
  const gross = decimalSum(...workers.map(w => w.grossAnnualWages));
  return decimalSum(
    incomeComponent(data, jurisdictionInputs, "city", gross),
    incomeComponent(data, jurisdictionInputs, "county", gross),
    paRetirementEit(data, jurisdictionInputs, scenario.filingUnit),
  );
}
