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
import { assumedSeniorResidence, type ExampleScenario, ohioPublicationFacts } from "../data/senior-residences.ts";
import { createHouseholdDefaultsResolver, resolveJurisdictionInputs } from "./defaults/resolve.ts";
import { calculateDefaultTaxes } from "./defaults/taxes.ts";
import { prepareCare } from "./federal/care.ts";
import { calculateFederalPayroll, calculateWageBases } from "./federal/index.ts";
import { CoverageError, covered, number } from "./federal/parameters.ts";
import { missingDisabilityWages } from "./federal/seniors.ts";
import { type ScoredElection, selectElection } from "./household/elections.ts";
import { pricePensionBounds } from "./household/indiana.ts";
import { iowaResidentProgram } from "./household/iowa-surtax.ts";
import { neMedicalWorkers } from "./household/midwest-seniors.ts";
import { priceNyRetirement } from "./household/ny-retirement.ts";
import { ohioRange, priceOhioBounds } from "./household/ohio.ts";
import { disclosure } from "./household/senior-answers.ts";
import {
  checkSeniorRebates,
  priceSeniorElection,
  resolveSeniorProperty,
  seniorHouseholdProgram,
} from "./household/senior-property.ts";
import { type AssumedAnswer, withUsualAnswers } from "./household/usual-answers.ts";
import { type VisitorScenario, visitor } from "./household/visitor-answers.ts";
import { visitorBenefits } from "./household/visitor-benefits.ts";
import { calculateEmployeePayroll } from "./payroll/index.ts";
import {
  lakeGap,
  pensionGap,
  resolveIndianaCountyTax,
  unknownIndianaPension,
} from "./state/base/regions/mw/indiana.ts";
import { newYorkLocalAssumptions } from "./state/credits/regions/ne/new-york-local.ts";
import { oregonUnfinishedCityLine } from "./state/credits/regions/w/oregon-local.ts";
import { type KansasClaim, ksClaimSchema } from "./state/ks/homestead.ts";
import { kansasPaymentGap } from "./state/ks/refunds.ts";
import { ohioHistoryNote } from "./state/mi-oh-claims.ts";
import { moBillFullyRefundable } from "./state/mo/property-credit.ts";
import { withPaWorkers } from "./state/northeast.ts";
import { priceNmExposure } from "./state/west/new-mexico.ts";
import { decimalSum } from "./wage-arithmetic.ts";

export interface HouseholdOptions {
  /** Visitor estimates can use a typical home. Filed returns and publication keep their explicit parcel. */
  typicalSeniorHomes?: readonly Jurisdiction[];
  /** Replay historical controls that recorded a missing payment before #1153. */
  requireExplicitAnswers?: boolean;
  /** Filed Kansas claim for the scenario year. Only federal EITC receipts follow a comparison return. */
  ksHomestead?: { year: UsScenario["year"]; claim: KansasClaim };
  salesTaxOverride?: { home: Jurisdiction; year: UsScenario["year"]; eligibleGeneralSalesTax: number };
}
export interface HouseholdJurisdictionResult extends UsJurisdictionResult {
  inputs: JurisdictionInputs & { eligibleGeneralSalesTax: ResolvedInput<"USD/year"> };
  incomeTax: Covered<ScoredElection>;
  assumedAnswers?: readonly AssumedAnswer[];
  /** Values shown beside a visitor total. Never pass the assumed bill or parcel to a filed return. */
  display?: ReturnType<typeof estimateDetails>;
}
export interface HouseholdResult extends UsComparisonResult {
  results: readonly HouseholdJurisdictionResult[];
}

function estimateDetails(j: JurisdictionInputs) {
  return {
    annualOwnerTax: j.annualOwnerTax,
    propertyReliefAlreadyIncluded: j.propertyReliefAlreadyIncluded,
    seniorLaunchParcel: j.seniorLaunchParcel,
    northeastLaunchClaims: j.northeastLaunchClaims,
    nePtcQualifiedPaid: j.nePtcQualifiedPaid,
    maExampleAssessment: j.maExampleAssessment,
    nhHomesteadRelief: j.nhHomesteadRelief,
    vtHomestead: j.vtHomestead,
    wvSctcTax: j.wvSctcTax,
    ksHomestead: j.ksHomestead,
    ksExampleValue: j.ksExampleValue,
    coDisabilityBenefitsRuledOut: j.coDisabilityBenefitsRuledOut,
    inCountyTax: j.inCountyTax,
    miCityTax: j.miCityTax,
    combinedSalesPercent: j.combinedSalesPercent,
    countyEffectivePercentOfGross: j.countyEffectivePercentOfGross,
    cityEffectivePercentOfGross: j.cityEffectivePercentOfGross,
    dcLaunchLease: j.dcLaunchLease,
  };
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
  assumption?: string,
): TaxLine {
  return {
    kind: "tax",
    category: "income",
    ...(assumption && { assumption }),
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
  ksHomestead?: KansasClaim,
  trialContext?: {
    range?: ReturnType<typeof ohioRange>;
    trial?: JurisdictionInputs;
  },
): Omit<HouseholdJurisdictionResult, "healthCost"> {
  const { filingUnit } = scenario;
  const { jurisdiction } = data;
  const senior = filingUnit.adults.some(outsideWorkingAgeCoverage);
  const uncertainDisability = filingUnit.adults.some(
    a => missingDisabilityWages(a) || (a.disabilityLine1h && !a.disabilityPayrollExempt),
  );
  function pensionBounds() {
    if (quantities.workers.status !== "complete") return;
    const range = jurisdiction === "US-OH" ? ohioRange() : undefined;
    const priced = pricePensionBounds(
      scenario,
      jurisdiction,
      quantities.workers.value,
      seniorHouseholdProgram(data, filingUnit),
      (variant, workers) =>
        calculateBar(
          variant,
          federalData,
          data,
          workers ? { ...quantities, workers: { status: "complete", value: workers } } : quantities,
          actual,
          ksHomestead,
          { range },
        ),
    );
    if (priced && !range?.material) return priced;
  }
  if (jurisdiction === "US-IN" || (jurisdiction !== "US-NY" && uncertainDisability)) {
    const priced = pensionBounds();
    if (priced) return priced;
  }
  const explicitGrossBill =
    ["US-WI", "US-KY", "US-LA", "US-OK", "US-CT"].includes(jurisdiction) &&
    scenario.home === jurisdiction &&
    scenario.homeOverrides?.propertyReliefAlreadyIncluded === false;
  const riDisabilityRelief =
    jurisdiction === "US-RI" &&
    (filingUnit.riPropertyClaim === "disabled" ||
      (!scenario.seniorResidence && filingUnit.adults.some(a => a.socialSecurityBenefits?.gross)));
  const ownerRelief =
    senior ||
    riDisabilityRelief ||
    (jurisdiction === "US-NJ" && filingUnit.adults.some(a => a.njDisabled || a.njPriorDisability)) ||
    (jurisdiction === "US-WV" && filingUnit.adults.some(a => a.wvDisabled)) ||
    explicitGrossBill ||
    ["US-GA", "US-NC", "US-SC"].includes(jurisdiction);
  const seniorProgram =
    ownerRelief || ["US-CA", "US-CO", "US-HI", "US-MO"].includes(jurisdiction)
      ? seniorHouseholdProgram(data, filingUnit)
      : undefined;
  const freezeAge =
    jurisdiction === "US-MO" && seniorProgram
      ? number(seniorProgram.params, "county-freeze-minimum-age", "years")
      : undefined;
  // The first eligible year establishes the Missouri base bill. Only subsequent increases can qualify.
  const mayHaveOwnerRelief =
    freezeAge === undefined
      ? ownerRelief ||
        (jurisdiction === "US-HI" &&
          seniorProgram &&
          (!scenario.seniorResidence ||
            filingUnit.adults.some(
              a => a.hiDisability || a.age >= number(seniorProgram.params, "first-county-age", "years"),
            ))) ||
        // The working-age launch proxy assumes no base transfer. An explicit gross bill
        // overrides that assumption and is always repriced in priceWestReturn.
        (jurisdiction === "US-CA" &&
          (!scenario.seniorResidence || scenario.household.homeValue !== undefined) &&
          seniorProgram &&
          filingUnit.adults.some(a => a.age >= number(seniorProgram.params, "transfer-age", "years")))
      : filingUnit.adults.some(a => a.age > freezeAge);
  const raw = resolveJurisdictionInputs({ scenario, quantities, data });
  const defaults = (scenario as VisitorScenario)[visitor];
  if (defaults) {
    Object.assign(raw, defaults.inputs, { visitorDefaults: defaults.paths });
    if (defaults.paths.has("nycCareResidence")) raw.localAssumptions = newYorkLocalAssumptions(raw);
    if (jurisdiction === "US-OK") raw.observedClaims = new Set();
  }
  // Receipt and refund history alone leave the example household's other assumptions intact.
  const {
    federalEitcReceived = filingUnit.ksFederalEitcReceived,
    priorYearRefundAwarded,
    priorYearRefundReceived,
    ...ksFacts
  } = ksHomestead ?? {};
  if (ksHomestead && Object.values(ksFacts).some(value => value !== undefined)) {
    raw.ksHomestead = {
      ...raw.ksHomestead,
      ...Object.fromEntries(Object.entries(ksFacts).filter(([, value]) => value !== undefined)),
    };
    const advance = ksFacts.refundAdvance;
    const bill = raw.annualOwnerTax;
    if (advance && scenario.tenure === "owner" && !raw.propertyReliefAlreadyIncluded && bill.status === "available") {
      // Enter a gross or net bill on the same basis for the property ledger and both deduction elections.
      raw.annualOwnerTax =
        advance > bill.value
          ? {
              status: "missing",
              unit: "USD/year",
              path: "ksHomestead.refundAdvance",
              reason: "K-40H advance exceeds the gross property bill",
            }
          : { ...bill, value: decimalSum(bill.value, -advance) };
      raw.propertyReliefAlreadyIncluded = true;
    }
  }
  const fullyRefundable =
    jurisdiction === "US-MO" && seniorProgram && moBillFullyRefundable(scenario, raw, seniorProgram);
  let resolved = resolveSeniorProperty(
    scenario,
    data,
    fullyRefundable ? { ...raw, propertyReliefAlreadyIncluded: true } : raw,
    mayHaveOwnerRelief ? seniorProgram : undefined,
  );
  // The resolver parses a stored scenario, stripping the column-only scale.
  // Price CT-40 on the same scaled payment as IT-40 before either election.
  if (jurisdiction === "US-IN" && resolved.annualOwnerTax !== raw.annualOwnerTax && resolved.seniorLaunchParcel)
    resolved.inCountyTax = resolveIndianaCountyTax(scenario, quantities, resolved, data);
  if (jurisdiction === "US-KS" && scenario.tenure === "owner") {
    const history: KansasClaim = {};
    if (federalEitcReceived !== undefined) history.federalEitcReceived = federalEitcReceived;
    if (priorYearRefundAwarded !== undefined) history.priorYearRefundAwarded = priorYearRefundAwarded;
    if (priorYearRefundReceived !== undefined) history.priorYearRefundReceived = priorYearRefundReceived;
    if (Object.keys(history).length) resolved.ksHomestead = { ...resolved.ksHomestead, ...history };
    const gap = kansasPaymentGap(resolved);
    if (gap)
      resolved = {
        ...raw,
        ksHomestead: { ...raw.ksHomestead, ...history },
        annualOwnerTax: { status: "missing", unit: "USD/year", ...gap },
      };
  }
  if (trialContext?.trial) resolved = trialContext.trial;
  else if (jurisdiction === "US-OH" && !uncertainDisability) {
    const example = assumedSeniorResidence(scenario, jurisdiction);
    if (filingUnit.ohPriorLumpSumRetirementCredit === undefined && example?.ohPriorRetirementElection !== undefined)
      resolved = { ...resolved, ohPriorRetirementBound: example.ohPriorRetirementElection };
    const priced = priceOhioBounds(
      scenario,
      federalData,
      !!(example?.ohFullYearEmployerPlan && example.ohScheduleAMedicalOnly),
      data,
      quantities,
      resolved,
      (variant, facts) => calculateBar(variant, federalData, data, quantities, actual, undefined, { trial: facts }),
      trialContext?.range,
    );
    if (priced) return priced;
  }
  const ny =
    jurisdiction === "US-NY" && !trialContext && quantities.workers.status === "complete"
      ? priceNyRetirement(
          scenario,
          data,
          federalData,
          resolved,
          quantities.workers.value,
          () => !!pensionBounds(),
          (variant, trial, workers) =>
            calculateBar(
              variant,
              federalData,
              data,
              { ...quantities, workers: { status: "complete", value: workers } },
              actual,
              undefined,
              { trial },
            ),
        )
      : undefined;
  if (ny?.status === "complete") return ny.value;
  // Fall back to the federal comparison for an unknown payroll-taxable amount.
  if (jurisdiction === "US-NY" && !trialContext && !ny && uncertainDisability) {
    const priced = pensionBounds();
    if (priced) return priced;
  }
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
  if (ny?.status === "incomplete") incomeGaps.push(...ny.gaps);
  // Preserve independent property and payroll lines when a destination cannot price the full return.
  const householdCoverage = covered(() => {
    const bill = inputs.annualOwnerTax;
    if (bill.status === "missing" && bill.path) throw new CoverageError(bill.path, bill.reason);
    if (jurisdiction === "US-IN") {
      const missing = filingUnit.adults.find(a => unknownIndianaPension(a, inputs.ordinaryPrivatePension));
      if (missing) throw pensionGap(missing);
      if (
        scenario.tenure === "owner" &&
        bill.status === "available" &&
        bill.origin === "User-entered" &&
        bill.value > 0 &&
        inputs.inLakeResidentialCreditClaimed === undefined
      )
        throw lakeGap();
    }
    if (seniorProgram) return checkSeniorRebates(scenario, data, seniorProgram, defaults?.paths);
    if (!senior || jurisdiction === "US-ND") return;
    if (jurisdiction === "US-IN" && !filingUnit.adults.some(a => a.annualQualifyingPension)) return;
    throw new CoverageError(
      "filingUnit.adults.age",
      `Senior or blind household return is unverified for ${jurisdiction} (#696)`,
    );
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
    // PTC is a separate prior-year payment. Check the current return for an independent DAC gap as well.
    const ptcOnly = incomeGaps.length === 1 && incomeGaps[0].path === "coPropertyRentHeat";
    const electionInputs = jurisdiction === "US-PA" ? withPaWorkers(inputs, workers.value) : inputs;
    const price = (candidate: JurisdictionInputs, observe?: (total: number) => void) =>
      priceSeniorElection(
        scenario,
        data,
        candidate,
        federalData,
        (jurisdictionInputs, variant = scenario) => {
          const trial =
            jurisdiction === "US-PA" &&
            (jurisdictionInputs.northeastPensionBound || jurisdictionInputs.paExcludeLocalPension);
          const ledger = trial
            ? calculateDefaultTaxes({
                scenario: variant,
                quantities,
                inputs: jurisdictionInputs,
                federal: federalData,
                data,
              })
            : lines;
          const payments = trial ? ledger.filter(line => line.category === "local-income") : local;
          const petition = ledger.find(line => line.id === "pa-philadelphia-wage-refund");
          if (trial) {
            const missing = [...payments, petition].find(line => line?.status === "missing");
            if (missing?.status === "missing")
              return { status: "incomplete", gaps: [{ path: missing.id, reason: missing.reason }] };
          }
          const election = selectElection({
            scenario: variant,
            workers:
              jurisdiction === "US-NE" ? neMedicalWorkers(scenario, workers.value, jurisdictionInputs) : workers.value,
            quantities,
            jurisdictionInputs,
            data,
            federalData,
            eligibleGeneralSalesTax,
            localIncomeTax: decimalSum(...payments.map(line => line.amount ?? 0)),
            paymentEvidence: [...stateEvidence, ...payments.flatMap(l => (l.status === "missing" ? [] : l.evidence))],
          });
          // The petition changes the signed comparison, never the gross Schedule A payment.
          if (!petition?.amount || election.status === "incomplete") return election;
          return {
            status: "complete",
            value: { ...election.value, score: decimalSum(election.value.score, petition.amount) },
          };
        },
        observe,
      );
    incomeTax = incomeGaps.length && !ptcOnly ? { status: "incomplete", gaps: incomeGaps } : price(electionInputs);
    const nm =
      jurisdiction === "US-NM" &&
      priceNmExposure(
        { filingUnit, quantities, workers: workers.value, jurisdictionInputs: electionInputs },
        incomeTax,
        price,
        election => election.score,
      );
    if (nm) incomeTax = nm.baseline;
    lines.push(
      ...calculateFederalPayroll({ filingUnit, workers: workers.value, data: federalData }),
      ...calculateEmployeePayroll({
        nmCoveredQuarters: scenario.nmCoveredQuarters,
        nmPitRcRange: nm ? nm.range : undefined,
        orWbfHours: scenario.orWbfHours,
        filingUnit,
        workers: workers.value,
        federal: federalData,
        jurisdiction: data,
        mnPaidLeaveWithheld: resolved.mnPaidLeaveWithheld,
      }),
    );
    if (ptcOnly)
      incomeTax = {
        status: "incomplete",
        gaps: [...incomeGaps, ...(incomeTax.status === "incomplete" ? incomeTax.gaps : [])],
      };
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
        const estimates = best.stateTaxes[0].localEstimates;
        const estimate = estimates?.[id];
        if (estimates && !estimate) continue;
        const index = lines.findIndex(line => line.id === id);
        const assumption = estimate?.assumption ?? inputs.localAssumptions?.[id];
        const rate = id === "county-income" ? inputs.countyEffectivePercentOfGross : inputs.cityEffectivePercentOfGross;
        const evidence =
          estimate?.evidence ?? (assumption && "evidence" in rate ? [...stateEvidence, rate.evidence] : stateEvidence);
        lines[index] = {
          kind: "tax",
          category: "local-income",
          id,
          jurisdiction,
          amount,
          status: evidence.some(e => e.estimated) ? "estimated" : "calculated",
          evidence,
          ...(assumption && { assumption, householdLocal: true }),
        };
      }
    }
    const federalEvidence = programEvidence([federalData.incomeTax]);
    const salesEstimated =
      eligibleGeneralSalesTax.status === "available" && eligibleGeneralSalesTax.origin === "Default";
    const estimated =
      best.elections.federal === "itemized-income-tax" ||
      (best.elections.federal === "itemized-sales-tax" && salesEstimated);
    const credits = best.stateTaxes.flatMap(tax => [...tax.nonrefundableCredits, ...tax.refundableCredits]);
    const appliedCreditEvidence = credits
      .filter(credit => credit.amount > 0 || credit.assumption)
      .map(credit => credit.evidence);
    const assumptions = credits.flatMap(credit => (credit.assumption ? [credit.assumption] : []));
    const history = jurisdiction === "US-OH" && ohioHistoryNote(scenario, inputs, best, data);
    if (history) assumptions.unshift(history);
    lines.push(
      incomeLine("federal-income", "US", best.federal.netIncomeTax, federalEvidence, estimated),
      incomeLine(
        "state-income",
        jurisdiction,
        jurisdiction === "US-ND"
          ? best.stateTaxes[0].returnLines.incomeTaxAfterCredits
          : best.stateTaxes.reduce((s, t) => s + t.netIncomeTax, 0),
        [...stateEvidence, ...appliedCreditEvidence],
        estimated || !!history,
        assumptions.join(" "),
      ),
    );
  } else {
    // These defaults depend on the failed election. Entered rates are independent wage payments.
    for (const [index, line] of lines.entries()) {
      const { id } = line;
      if (line.independentOfReturn) continue;
      if (jurisdiction === "US-OR" && id === "city-income" && line.householdLocal && line.amount !== undefined) {
        lines[index] = oregonUnfinishedCityLine(line, data);
        continue;
      }
      if (line.householdLocal || ((id === "county-income" || id === "city-income") && inputs.localAssumptions?.[id]))
        lines[index] = {
          kind: "tax",
          category: "local-income",
          id,
          jurisdiction,
          householdLocal: true,
          status: "missing",
          reason: "Unavailable until the income tax return is complete.",
        };
    }
    // A failed Wisconsin assessment comparison leaves the entered gross bill
    // available to Home, but its net charge is unknown for the ledger.
    if (jurisdiction === "US-WI" && explicitGrossBill && inputs.annualOwnerTax.status === "available") {
      const gap = incomeTax.gaps.find(g => g.path === "annualPropertyBill");
      if (gap) {
        const index = lines.findIndex(line => line.id === "property");
        lines[index] = {
          kind: "tax",
          id: "property",
          category: "property",
          jurisdiction,
          status: "missing",
          reason: gap.reason,
        };
      }
    }
    const payment = inputs.nePtcQualifiedPaid;
    if (payment?.status === "missing" && !incomeTax.gaps.some(gap => gap.path === "nePtcQualifiedPaid"))
      incomeTax = {
        status: "incomplete",
        gaps: [...incomeTax.gaps, { path: "nePtcQualifiedPaid", reason: payment.reason }],
      };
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
  // A trial payment is net for the election only. Keep the user's original
  // answer on a Connecticut or Rhode Island bill, including a fully offset one.
  const pricedGrossBill =
    (jurisdiction === "US-CT" || jurisdiction === "US-RI") &&
    raw.annualOwnerTax.status === "available" &&
    raw.annualOwnerTax.origin === "User-entered" &&
    !raw.propertyReliefAlreadyIncluded;
  return {
    jurisdiction,
    // Keep the entered gross assessment visible to the editor. The property
    // ledger and both election passes still require the missing net amount.
    inputs:
      explicitGrossBill && inputs.annualOwnerTax.status === "missing"
        ? { ...inputs, annualOwnerTax: raw.annualOwnerTax }
        : pricedGrossBill
          ? { ...inputs, propertyReliefAlreadyIncluded: false }
          : inputs,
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

// Fixed-cell returns re-enter calculateHousehold with this same data object.
// Keep the home defaults, but only the requested column needs election prices.
const replayColumn = Symbol("sales table replay column");
type ReplayYear = UsYearData & { [replayColumn]?: JurisdictionData };

function prepareHousehold(raw: ExampleScenario, data: ReplayYear, options: HouseholdOptions) {
  let scenario: ExampleScenario = parseScenario(raw);
  if (raw[ohioPublicationFacts]) scenario[ohioPublicationFacts] = raw[ohioPublicationFacts];
  const estimate = !!options.typicalSeniorHomes?.length && !options.requireExplicitAnswers;
  const sharedAnswers = visitorBenefits(scenario, data.federal, estimate);
  const care = prepareCare(scenario.filingUnit, data.federal, estimate);
  for (const child of care?.birthdays ?? []) {
    const index = scenario.filingUnit.dependents.indexOf(child) + 1;
    const effective = `Child ${index} turned ${child.age} after January 1`;
    sharedAnswers.push({
      control: "",
      label: "Birthday for the additional care limit",
      effective,
      note: `${effective} assumed for the annual care limit. Not covered: January 1 birthdays.`,
    });
  }
  for (const child of care?.newborns ?? []) {
    const index = scenario.filingUnit.dependents.indexOf(child) + 1;
    const effective = `Child ${index} lived with you for more than half the time since birth`;
    sharedAnswers.push({
      control: "",
      label: "Newborn residence for care",
      effective,
      note: `${effective} assumed. Not covered: a different count of nights since birth.`,
    });
  }
  // Seed the owner's benefit test before the recovery enters AGI.
  // Renters assume no recovery unless they report one.
  const estimateRecovery =
    scenario.home === "US-NJ" &&
    options.typicalSeniorHomes?.includes(scenario.home) &&
    !options.requireExplicitAnswers &&
    scenario.filingUnit.njPropertyPayments &&
    scenario.filingUnit.njTaxableRecovery === undefined;
  if (estimateRecovery && scenario.tenure === "renter") {
    scenario.filingUnit.njTaxableRecovery = 0;
    sharedAnswers.push(disclosure("njTaxableRecovery", "Federally taxable NJ property recovery (USD)", "$0", "Home"));
  }
  const spendingScenario = () =>
    estimateRecovery ? { ...scenario, filingUnit: { ...scenario.filingUnit, njTaxableRecovery: 0 } } : scenario;
  const override = options.salesTaxOverride;
  const actual =
    override?.home === scenario.home && override.year === scenario.year ? override.eligibleGeneralSalesTax : undefined;
  let quantities = resolveQuantities(spendingScenario(), data, actual);
  // Oregon shares include after-tax premiums. If no other medical total was supplied,
  // carry the established remainder to both Schedule A and OR-A exactly once.
  if (
    scenario.household.annualUnreimbursedMedical === undefined &&
    scenario.filingUnit.adults.some(a => a.orMedical) &&
    quantities.workers.status === "complete"
  ) {
    const shares = decimalSum(...scenario.filingUnit.adults.map(a => a.orMedical ?? 0));
    const premiums = decimalSum(
      ...quantities.workers.value.map(w =>
        w.healthPremiumTreatment === "after-tax" && w.healthPremium.status === "available" ? w.healthPremium.value : 0,
      ),
    );
    if (shares > premiums) {
      scenario = {
        ...scenario,
        household: { ...scenario.household, annualUnreimbursedMedical: decimalSum(shares, -premiums) },
      };
      quantities = resolveQuantities(spendingScenario(), data, actual);
    }
  }
  const overrideClaim = options.ksHomestead?.year === scenario.year ? options.ksHomestead.claim : undefined;
  if (scenario.home !== "US-KS" && overrideClaim?.federalEitcReceived !== undefined)
    scenario.filingUnit.ksFederalEitcReceived = ksClaimSchema.shape.federalEitcReceived.parse(
      overrideClaim.federalEitcReceived,
    );
  const { ksPriorYearRefundAwarded, ksRefundAdvance, ksHomestead } = scenario.homeOverrides ?? {};
  const ksClaim =
    scenario.home === "US-KS" &&
    (overrideClaim || ksHomestead || ksPriorYearRefundAwarded !== undefined || ksRefundAdvance !== undefined)
      ? ksClaimSchema.parse({
          ...ksHomestead,
          ...(ksPriorYearRefundAwarded !== undefined && { priorYearRefundAwarded: ksPriorYearRefundAwarded }),
          ...(ksRefundAdvance !== undefined && { refundAdvance: ksRefundAdvance }),
          ...overrideClaim,
        })
      : undefined;
  return { scenario, quantities, sharedAnswers, actual, ksClaim };
}

/** Resolve the home household once, then compare each supplied jurisdiction for the same tax year. */
export function calculateHousehold(
  raw: ExampleScenario,
  data: UsYearData,
  options: HouseholdOptions = {},
): HouseholdResult {
  const only = (data as ReplayYear)[replayColumn];
  const prepared = prepareHousehold(raw, data, options);
  const { scenario, sharedAnswers, actual, ksClaim } = prepared;
  let { quantities } = prepared;
  // Shared visitor answers (benefits and NJ recoveries) can change the
  // spending band before any state is priced. Keep a clean copy for replay.
  const replay =
    (sharedAnswers.length ||
      (scenario.filingUnit.njPropertyPayments && scenario.filingUnit.njTaxableRecovery === undefined)) &&
    options.typicalSeniorHomes?.length &&
    !options.requireExplicitAnswers
      ? { ...parseScenario(raw), [ohioPublicationFacts]: raw[ohioPublicationFacts] }
      : undefined;
  const home = data.jurisdictions.find(j => j.jurisdiction === scenario.home);
  const median = home?.housing.medianOwnerValue;
  const priceFor =
    (column: JurisdictionData) =>
    (variant: VisitorScenario, shared = quantities) =>
      calculateBar(
        variant,
        data.federal,
        column,
        variant[visitor] ? { ...shared, ...variant[visitor].quantities } : shared,
        column.jurisdiction === scenario.home ? actual : undefined,
        column.jurisdiction === "US-KS" ? ksClaim : undefined,
      );
  // Schedule A sales table line 1 includes taxable recoveries. Use the
  // home return's Pub. 525 result even when both payment boxes are blank.
  // Only the spending copy gets the inferred amounts. Every comparison
  // column uses the same home band, and a filed replay keeps its own facts.
  let preliminary: ReturnType<typeof withUsualAnswers> | undefined;
  if (
    home?.jurisdiction === "US-NJ" &&
    options.typicalSeniorHomes?.includes(home.jurisdiction) &&
    !options.requireExplicitAnswers &&
    scenario.tenure === "owner" &&
    scenario.filingUnit.njTaxableRecovery === undefined &&
    scenario.filingUnit.njPropertyPayments !== 0 &&
    scenario.household.annualTaxableSpending === undefined
  ) {
    preliminary = withUsualAnswers(scenario, home, priceFor(home), quantities, sharedAnswers, median);
    const tax = preliminary.incomeTax;
    const recovery = tax.status === "complete" && tax.value.federal.additionalLines.schedule1Line8z;
    if (tax.status === "complete" && recovery) {
      const filingUnit = {
        ...scenario.filingUnit,
        njPropertyPayments:
          scenario.filingUnit.njPropertyPayments ?? tax.value.stateTaxes[0].returnLines.priorYearPropertyTaxRefund,
        njTaxableRecovery: recovery,
      };
      quantities = resolveQuantities({ ...scenario, filingUnit }, data, actual);
      preliminary = undefined;
    }
  }
  const healthCost = health(quantities.workers);
  return {
    year: data.year,
    home: scenario.home,
    quantities,
    results: (only ? [only] : data.jurisdictions).map(column => {
      const price = priceFor(column);
      const published = options.typicalSeniorHomes?.includes(column.jurisdiction);
      const result = options.requireExplicitAnswers
        ? price(scenario)
        : column === home && preliminary
          ? preliminary
          : withUsualAnswers(scenario, column, price, published ? quantities : undefined, sharedAnswers, median);
      if (!published || options.requireExplicitAnswers) return { ...result, healthCost };
      // A filed replay must start before visitorColumn, billDefaults and property trials.
      // Resolve the original inputs only for callers that request them. The chart
      // reads display values and should not price a second return for every state.
      let original: HouseholdJurisdictionResult["inputs"] | undefined;
      return {
        ...result,
        healthCost,
        display: estimateDetails(result.inputs),
        get inputs() {
          if (original) return original;
          // A missing benefit split can require multiple IRS spending cells.
          const submitted = replay
            ? prepareHousehold(
                replay,
                { ...data, [replayColumn]: column },
                { ...options, requireExplicitAnswers: true },
              )
            : prepared;
          original = price(submitted.scenario, submitted.quantities).inputs;
          return original;
        },
      };
    }),
  };
}
