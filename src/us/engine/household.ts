import { outsideWorkingAgeCoverage, parseScenario, type UsScenario } from "../contracts/household.ts";
import type {
  HealthCost,
  JurisdictionInputs,
  SharedHouseholdQuantities,
  TaxLine,
  TaxTotals,
  UsComparisonResult,
  UsJurisdictionResult,
} from "../contracts/stages.ts";
import type { Covered, Evidence, Jurisdiction, ResolvedInput } from "../contracts/values.ts";
import type { FederalData, JurisdictionData, ProgramSet, UsYearData } from "../data/schema.ts";
import {
  createHouseholdDefaultsResolver,
  missing,
  resolveJurisdictionInputs,
  resolveTableSpending,
} from "./defaults/resolve.ts";
import { calculateDefaultTaxes } from "./defaults/taxes.ts";
import { calculateFederalPayroll, calculateWageBases } from "./federal/index.ts";
import { CoverageError, covered } from "./federal/parameters.ts";
import { type ScoredElection, selectElection } from "./household/elections.ts";
import { iowaResidentProgram } from "./household/iowa-surtax.ts";
import { checkSeniorSalesRefund, resolveSeniorProperty, seniorHouseholdProgram } from "./household/senior-property.ts";
import { calculateEmployeePayroll } from "./payroll/index.ts";
import { decimalSum } from "./wage-arithmetic.ts";

export interface HouseholdOptions {
  salesTaxOverride?: { home: Jurisdiction; year: UsScenario["year"]; eligibleGeneralSalesTax: number };
}
export interface HouseholdJurisdictionResult extends UsJurisdictionResult {
  inputs: JurisdictionInputs & { eligibleGeneralSalesTax: ResolvedInput<"USD/year"> };
  incomeTax: Covered<ScoredElection>;
}
export interface HouseholdResult extends UsComparisonResult {
  results: readonly HouseholdJurisdictionResult[];
}

function salesDeduction(sales: TaxLine, year: UsScenario["year"], actual?: number): ResolvedInput<"USD/year"> {
  if (actual !== undefined) {
    if (!Number.isSafeInteger(actual) || actual < 0)
      throw new RangeError("Eligible sales tax must be nonnegative whole dollars");
    return { status: "available", unit: "USD/year", origin: "User-entered", estimated: false, value: actual };
  }
  if (sales.status === "missing") return { status: "missing", unit: "USD/year", reason: sales.reason };
  return {
    status: "available",
    unit: "USD/year",
    origin: "Default",
    value: sales.amount ?? 0,
    evidence: {
      sources: [...new Set(["p4-fed-model-defaults", ...sales.evidence.flatMap(e => e.sources)])],
      vintage: [...new Set([String(year), ...sales.evidence.map(e => e.vintage)])].join("; "),
      basis: "derived",
      estimated: true,
      derivation:
        "Modeled state and local sales tax on shared taxable spending estimates Schedule A actual expenses. " +
        "The default can understate the deduction when the IRS optional table allows more.",
    },
  };
}

function health(workers: SharedHouseholdQuantities["workers"]): Covered<HealthCost> {
  if (workers.status === "incomplete") return workers;
  let annualEmployeePremium = 0;
  const payments = [];
  for (const { workerId, healthPremium: premium } of workers.value) {
    if (premium.status !== "available")
      return { status: "incomplete", gaps: [{ path: `${workerId}.healthPremium`, reason: premium.reason }] };
    annualEmployeePremium += premium.value;
    payments.push({ workerId, premium });
  }
  return { status: "complete", value: { kind: "health-cost", annualEmployeePremium, unit: "USD/year", payments } };
}

function totals(lines: readonly TaxLine[]): TaxTotals {
  const knownTaxSubtotal = lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);
  const gaps = lines.flatMap(line => (line.status === "missing" ? [{ path: line.id, reason: line.reason }] : []));
  return gaps.length
    ? { status: "incomplete", knownTaxSubtotal, netYearlyTax: null, eligibleForRanking: false, gaps }
    : { status: "complete", knownTaxSubtotal, netYearlyTax: knownTaxSubtotal, eligibleForRanking: true };
}

function lakeElectionTax(lines: readonly TaxLine[]): number {
  let total = 0;
  for (const line of lines) {
    // Compare the federal, IT-40 and CT-40 amounts in whole dollars. City tax is identical on both returns.
    if (line.category === "income" || line.id === "county-income") {
      const amount = line.amount ?? 0;
      total += Math.sign(amount) * Math.round(Math.abs(amount));
    }
  }
  return total;
}

function programEvidence(sets: readonly ProgramSet[]): Evidence[] {
  return sets.flatMap(set =>
    set.status === "available"
      ? set.programs.map(p => p.evidence)
      : set.status === "inapplicable"
        ? [set.evidence]
        : [],
  );
}
function incomeLine(
  id: string,
  jurisdiction: TaxLine["jurisdiction"],
  amount: number,
  evidence: Evidence[],
  estimated: boolean,
): TaxLine {
  return {
    kind: "tax",
    category: "income",
    id,
    jurisdiction,
    status: estimated || evidence.some(e => e.estimated) ? "estimated" : "calculated",
    amount,
    evidence,
  };
}

function calculateBar(
  scenario: UsScenario,
  federalData: FederalData,
  data: JurisdictionData,
  quantities: SharedHouseholdQuantities,
  actual?: number,
): Omit<HouseholdJurisdictionResult, "healthCost"> {
  const { filingUnit } = scenario;
  const { jurisdiction } = data;
  const seniorProgram = filingUnit.adults.some(outsideWorkingAgeCoverage)
    ? seniorHouseholdProgram(data, filingUnit)
    : undefined;
  const resolved = resolveSeniorProperty(
    scenario,
    data,
    resolveJurisdictionInputs({ scenario, quantities, data }),
    seniorProgram,
  );
  const lines = [...calculateDefaultTaxes({ scenario, quantities, inputs: resolved, federal: federalData, data })];
  const sales = lines.find(line => line.category === "sales");
  if (!sales) throw new Error("Default tax ledger must include the sales line");
  const eligibleGeneralSalesTax = salesDeduction(sales, data.year, actual);
  const inputs = { ...resolved, eligibleGeneralSalesTax };
  const local = lines.filter(line => line.category === "local-income");
  // Iowa's default school and EMS lines are priced for each candidate once line 18 is known.
  const iaProgram = iowaResidentProgram(data);
  const incomeGaps = iaProgram
    ? []
    : local.flatMap(line => (line.status === "missing" ? [{ path: line.id, reason: line.reason }] : []));
  // Preserve independent property and payroll lines when a destination cannot price the full return.
  const householdCoverage = covered(() => {
    const bill = inputs.annualOwnerTax;
    if (bill.status === "missing" && bill.path) throw new CoverageError(bill.path, bill.reason);
    if (!filingUnit.adults.some(outsideWorkingAgeCoverage) || jurisdiction === "US-ND") return;
    if (seniorProgram) return checkSeniorSalesRefund(scenario, data, seniorProgram);
    if (jurisdiction === "US-DC") {
      if (inputs.annualOwnerTax.status === "missing")
        throw new CoverageError("annualPropertyBill", inputs.annualOwnerTax.reason);
      if (filingUnit.adults.some(a => a.annualQualifyingPension))
        throw new CoverageError(
          "annualQualifyingPension",
          "DC pension and survivor exclusions need the pension type (#702)",
        );
      return;
    }
    if (jurisdiction !== "US-IN")
      throw new CoverageError(
        "filingUnit.adults.age",
        `Senior or blind household return is unverified for ${jurisdiction} (#696)`,
      );
    if (inputs.annualOwnerTax.status === "missing")
      throw new CoverageError("annualPropertyBill", inputs.annualOwnerTax.reason);
    if (filingUnit.adults.some(a => a.annualQualifyingPension))
      throw new CoverageError("annualQualifyingPension", "Indiana pension adjustments require the pension type (#696)");
  });
  if (householdCoverage.status === "incomplete") incomeGaps.unshift(...householdCoverage.gaps);
  const workers = quantities.workers;
  const stateEvidence = programEvidence([...Object.values(data.incomeTax), data.housingCredits]);
  let incomeTax: Covered<ScoredElection>;
  if (workers.status === "incomplete") {
    incomeTax =
      householdCoverage.status === "incomplete"
        ? { status: "incomplete", gaps: [...householdCoverage.gaps, ...workers.gaps] }
        : workers;
    lines.push({
      kind: "tax",
      category: "employee-payroll",
      id: "employee-payroll",
      jurisdiction,
      status: "missing",
      reason: workers.gaps.map(g => g.reason).join("; "),
    });
  } else {
    lines.push(
      ...calculateFederalPayroll({ filingUnit, workers: workers.value, data: federalData }),
      ...calculateEmployeePayroll({
        filingUnit,
        workers: workers.value,
        federal: federalData,
        jurisdiction: data,
        mnPaidLeaveWithheld: resolved.mnPaidLeaveWithheld,
      }),
    );
    incomeTax = incomeGaps.length
      ? { status: "incomplete", gaps: incomeGaps }
      : selectElection({
          scenario,
          workers: workers.value,
          quantities,
          jurisdictionInputs: inputs,
          data,
          federalData,
          eligibleGeneralSalesTax,
          localIncomeTax: decimalSum(...local.map(line => line.amount ?? 0)),
          paymentEvidence: [...stateEvidence, ...local.flatMap(l => (l.status === "missing" ? [] : l.evidence))],
        });
  }
  if (incomeTax.status === "complete") {
    const best = incomeTax.value;
    const surtax = best.iowaLocalTax;
    if (surtax && iaProgram) {
      for (const [index, line] of lines.entries()) {
        if ((line.id === "city-income" || line.id === "county-income") && line.status === "missing")
          lines[index] = {
            kind: "tax",
            id: line.id,
            category: "local-income",
            jurisdiction,
            status: "estimated",
            amount: surtax[line.id],
            evidence: [iaProgram.evidence],
          };
      }
    }
    const supplement = best.stateTaxes[0].localSupplement;
    if (supplement)
      lines.push({
        kind: "tax",
        category: "refundable-credit",
        id: supplement.programId,
        jurisdiction,
        status: supplement.evidence.estimated ? "estimated" : "calculated",
        amount: -supplement.amount || 0,
        evidence: [supplement.evidence],
      });
    const localReturn = best.stateTaxes[0].returnLines;
    if (localReturn.countyIncomeTax !== undefined) {
      for (const [id, amount] of [
        ["county-income", localReturn.countyIncomeTax],
        ["city-income", localReturn.cityIncomeTax],
      ] as const) {
        const index = lines.findIndex(line => line.id === id);
        lines[index] = {
          kind: "tax",
          category: "local-income",
          id,
          jurisdiction,
          amount,
          status: stateEvidence.some(e => e.estimated) ? "estimated" : "calculated",
          evidence: stateEvidence,
        };
      }
    }
    const federalEvidence = programEvidence([federalData.incomeTax]);
    const salesEstimated =
      eligibleGeneralSalesTax.status === "available" && eligibleGeneralSalesTax.origin === "Default";
    const estimated =
      best.elections.federal === "itemized-income-tax" ||
      (best.elections.federal === "itemized-sales-tax" && salesEstimated);
    const appliedCreditEvidence = best.stateTaxes.flatMap(tax =>
      [...tax.nonrefundableCredits, ...tax.refundableCredits]
        .filter(credit => credit.amount > 0)
        .map(credit => credit.evidence),
    );
    lines.push(
      incomeLine("federal-income", "US", best.federal.netIncomeTax, federalEvidence, estimated),
      incomeLine(
        "state-income",
        jurisdiction,
        jurisdiction === "US-ND"
          ? best.stateTaxes[0].returnLines.incomeTaxAfterCredits
          : best.stateTaxes.reduce((s, t) => s + t.netIncomeTax, 0),
        [...stateEvidence, ...appliedCreditEvidence],
        estimated,
      ),
    );
  } else {
    const reason = incomeTax.gaps.map(g => `${g.path}: ${g.reason}`).join("; ");
    lines.push({ kind: "tax", id: "income-election", category: "income", jurisdiction, status: "missing", reason });
  }
  // An attested Lake County bill permits either Schedule 5 or the homeowner deduction.
  // Price the other return with its own CT-40 and Schedule A payment, including federal table rounding.
  if (resolved.inLakeResidentialCreditClaimed && scenario.homeOverrides && incomeTax.status === "complete") {
    const deduction = calculateBar(
      { ...scenario, homeOverrides: { ...scenario.homeOverrides, inLakeResidentialCreditClaimed: false } },
      federalData,
      data,
      quantities,
      actual,
    );
    if (deduction.incomeTax.status === "incomplete" || lakeElectionTax(deduction.tax.lines) < lakeElectionTax(lines))
      return deduction;
  }
  return {
    jurisdiction,
    inputs,
    incomeTax,
    selectedElections:
      incomeTax.status === "complete" ? { status: "complete" as const, value: incomeTax.value.elections } : incomeTax,
    tax: {
      ...totals(lines),
      lines,
      grossAnnualWageDenominator: filingUnit.adults.reduce((s, w) => s + w.grossAnnualWages, 0),
    },
  };
}

const resolveQuantities = createHouseholdDefaultsResolver(calculateWageBases);

/** Reconcile a modeled prior-year property recovery with the spending row used to price the home election. */
function resolveHomeQuantities(scenario: UsScenario, data: UsYearData, eligibleSalesTax?: number) {
  const initial = resolveQuantities(scenario, data);
  const home = data.jurisdictions.find(j => j.jurisdiction === scenario.home);
  if (
    scenario.household.annualTaxableSpending !== undefined ||
    scenario.tenure !== "owner" ||
    home?.housingCredits.status !== "available" ||
    !home.housingCredits.programs.some(p => p.params["federal-treatment"] === "prior-year-property-tax-recovery")
  )
    return initial;

  // The sales-tax deduction can change the taxable recovery. Each price depends only on the cell's spending.
  const { spendingRange: _range, ...shared } = initial;
  const tried = new Set<number>();
  let quantities = initial;
  while (true) {
    const spending = quantities.spendingRange?.noRepayments ?? quantities.annualTaxableSpending;
    if (spending.status !== "available") return quantities;
    if (tried.has(spending.value))
      return {
        ...shared,
        annualTaxableSpending: missing(
          "USD/year",
          "Enter Annual taxable spending under Household to resolve the taxable property refund (#789)",
        ),
      };
    tried.add(spending.value);
    const bar = calculateBar(
      scenario,
      data.federal,
      home,
      { ...shared, annualTaxableSpending: spending },
      eligibleSalesTax,
    );
    if (bar.incomeTax.status === "incomplete") return quantities;
    const recovery = bar.incomeTax.value.federal.additionalLines.schedule1Line8z ?? 0;
    if (tried.size === 1 && recovery === 0) return quantities;
    const next = resolveTableSpending(home, quantities.workers, scenario, data.federal, recovery);
    quantities = { ...shared, ...next };
    const nextSpending = next.spendingRange?.noRepayments ?? next.annualTaxableSpending;
    if (nextSpending.status === "available" && nextSpending.value === spending.value) return quantities;
  }
}

/** Resolve the home household once, then compare each supplied jurisdiction for the same tax year. */
export function calculateHousehold(raw: UsScenario, data: UsYearData, options: HouseholdOptions = {}): HouseholdResult {
  const scenario = parseScenario(raw);
  const override = options.salesTaxOverride;
  const actual =
    override?.home === scenario.home && override.year === scenario.year ? override.eligibleGeneralSalesTax : undefined;
  const quantities = resolveHomeQuantities(scenario, data, actual);
  const healthCost = health(quantities.workers);
  return {
    year: data.year,
    home: scenario.home,
    quantities,
    results: data.jurisdictions.map(column => ({
      ...calculateBar(
        scenario,
        data.federal,
        column,
        quantities,
        column.jurisdiction === scenario.home ? actual : undefined,
      ),
      healthCost,
    })),
  };
}
