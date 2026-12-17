import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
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

/** Apply each authority's exemption before combining the two fees for installment collection. */
function paLocalServices({ params, population }: ReturnType<typeof paSchedules>, workers: PaWages["workers"]) {
  const periods = positive(params, "pay-periods", "count");
  const limit = number(params, "lump-sum-through", "USD/year");
  const schedules = rows(params["local-services"], "local-services");
  let cents = 0;
  for (const worker of workers) {
    if (!worker.grossAnnualWages) continue;
    const wages = compensation(worker);
    for (const row of schedules) {
      const fee = (authority: string) => {
        const minimum = `${authority}-minimum`;
        return minimum in row && wages < number(row, minimum, "USD/year") ? 0 : number(row, authority, "USD/year");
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
function paPetitionEligible({ data, workers, filingUnit, jurisdictionInputs }: PaWages) {
  const credits = data.incomeTax.credits;
  const sp = credits.status === "available" && credits.programs.find(p => p.id === "pa-tax-forgiveness");
  if (!sp) throw new CoverageError("pa-tax-forgiveness", "Missing Schedule SP");
  const allowed = sp.params["qualifying-relationships"];
  if (!Array.isArray(allowed)) throw new CoverageError("qualifying-relationships", "Missing Schedule SP relationships");
  const count = filingUnit.dependents.filter(d => {
    const relationship =
      d.relationship === "descendant" ? filingUnit.paDescendantRelationships?.[d.id] : d.relationship;
    return (
      (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) &&
      relationship &&
      allowed.includes(relationship)
    );
  }).length;
  const joint = filingUnit.filingStatus === "married-filing-jointly";
  const ceiling =
    number(sp.params, joint ? "married-full-income-cap" : "unmarried-full-income-cap", "USD/year") +
    count * number(sp.params, "per-dependent-child", "USD/year") +
    number(sp.params, "partial-last-excess", "USD/year");
  const taxable = Math.round(
    decimalSum(
      ...workers.map(compensation),
      ...filingUnit.adults.map(a => paRetirementCompensation(a, jurisdictionInputs)),
    ),
  );
  return taxable > 0 && taxable + Math.round(decimalSum(...workers.map(w => w.section125Reduction))) <= ceiling;
}

/** Separate annual Act 32 returns. Philadelphia withholds on gross and refunds by petition after filing. */
export function paLocalWages(input: PaWages) {
  const schedules = paSchedules(input.data);
  const { params, population } = schedules;
  const before = positive(params, "days-before-july", "days");
  const after = positive(params, "days-from-july", "days");
  const days = before + after;
  const rates = rows(params["earned-income"], "earned-income");
  let filed = 0;
  for (const worker of input.workers) {
    // §502(c)(1) requires whole dollars on the annual return, including the wage entry.
    const pay = Math.round(compensation(worker));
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
  const gross = decimalSum(...input.workers.map(w => w.grossAnnualWages));
  const cityPay = (gross * number(params, "philadelphia-residents", "count")) / population;
  const rate =
    (before * number(params, "wage-rate", "percent") + after * number(params, "july-wage-rate", "percent")) / days;
  const wage = (cityPay * rate) / 100;
  const refund =
    gross && flag(params, "claim-refund") && paPetitionEligible(input)
      ? wage - (cityPay * number(params, "petition-rate", "percent")) / 100
      : 0;
  return { eit: filed / population, wage, lst: paLocalServices(schedules, input.workers), refund };
}

export function paRetirementCompensation(a: FilingUnit["adults"][number], facts: JurisdictionInputs) {
  const kind = a.paPension;
  if (kind === "ordinary") return a.paTaxablePension ?? 0;
  const unknown = (!kind && !facts.ordinaryPrivatePension) || kind === "unclassified";
  return kind === "taxable" || (unknown && facts.northeastPensionBound === "taxable")
    ? (a.annualQualifyingPension ?? 0)
    : 0;
}

export function missingPaLocalPension(unit: FilingUnit, facts: JurisdictionInputs) {
  return unit.adults.some(a => a.paLocalTaxablePension === undefined && paRetirementCompensation(a, facts) > 0);
}

// Act 32 follows state compensation. Philadelphia §104 excludes qualifying periodic payments.
// A rate alone cannot distinguish the two. Price the missing portion separately from worker fees.
export function paRetirementEit(data: StateContext["data"], jurisdictionInputs: JurisdictionInputs, unit: FilingUnit) {
  if (data.jurisdiction !== "US-PA") return 0;
  const taxable = decimalSum(
    ...unit.adults.map(
      a =>
        a.paLocalTaxablePension ??
        (jurisdictionInputs.paExcludeLocalPension ? 0 : paRetirementCompensation(a, jurisdictionInputs)),
    ),
  );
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
    return decimalSum(billed, -paLocalServices(paSchedules(data), workers));
  }
  const gross = decimalSum(...workers.map(w => w.grossAnnualWages));
  return decimalSum(
    incomeComponent(data, jurisdictionInputs, "city", gross),
    incomeComponent(data, jurisdictionInputs, "county", gross),
    paRetirementEit(data, jurisdictionInputs, scenario.filingUnit),
  );
}
