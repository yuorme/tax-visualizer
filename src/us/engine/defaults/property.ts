import bills from "../../../../data/us/2026/publication/property-bills.json" with { type: "json" };
import { outsideWorkingAgeCoverage, propertyBill, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { Datum, Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { seniorResidenceExample, typicalSeniorHome } from "../../data/senior-residences.ts";
import { number } from "../federal/parameters.ts";
import { type AssumedAnswer, disclosure, dollars } from "../household/senior-answers.ts";
import { type VisitorScenario, visitor } from "../household/visitor-answers.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { njBillHistory } from "../state/credits/regions/ne/new-jersey.ts";
import { neBillParcel } from "../state/ne/ptc.ts";
import { decimalSum } from "../wage-arithmetic.ts";

// Only the column copy requests the parcel. The entered market value stays in
// shared quantities for every eligibility test and for the other columns.
declare module "../../contracts/stages.ts" {
  interface JurisdictionInputs {
    ksExampleValue?: number;
  }
}

export const seniorScale = Symbol("senior assessment scale");
export type ScaledOwner = UsScenario & { [seniorScale]?: { ratio: number; median: number; sources: string[] } };

export function seniorEstimate(s: UsScenario, state: Jurisdiction, median?: Datum<"USD">): ScaledOwner | undefined {
  const value = s.household.homeValue;
  if (value === undefined) return typicalSeniorHome(s, state);
  if (!value || median?.status !== "available" || !median.value) return;
  const household = { ...s.household };
  delete household.homeValue;
  const example = typicalSeniorHome({ ...s, household }, state);
  if (!example) return;
  return {
    ...example,
    [seniorScale]: { ratio: value / median.value, median: median.value, sources: median.evidence.sources },
  };
}

// These examples infer a second assessment, levy share or claim from
// the bill. Home accepts whole dollars. Keep ordinary and filed bills exact.
export function estimatedParcelBill(state: Jurisdiction, net: number) {
  if (!["US-KS", "US-MA", "US-MI", "US-MN", "US-NE", "US-NH", "US-NJ", "US-VT", "US-WV"].includes(state)) return net;
  // Scaling a roll by a market-value ratio can land just below a true half.
  return Math.round(net + Number.EPSILON * net * 4);
}

// Always start with the original roll. Input is the levy after assessment
// exemptions, before separate refunds and advances. Nebraska can also
// supply the amount before the two credits printed on the bill.
export function exampleForLevy(data: JurisdictionData, s: VisitorScenario, bill: number, gross = false) {
  const state = data.jurisdiction;
  const example = seniorResidenceExample(state);
  const levy = example?.levies[0];
  if (!example || !levy) return;
  const home = s.home === state ? s.homeOverrides : undefined;
  const advance =
    state === "US-KS"
      ? (home?.ksRefundAdvance ?? home?.ksHomestead?.refundAdvance)
      : state === "US-NJ"
        ? home?.njEmbeddedRelief
        : undefined;
  const general = decimalSum(bill, gross ? 0 : (advance ?? 0));
  const scaled = (value: number) => (value * general * 1000) / (levy.taxableValue * levy.mills);
  const median = data.housing.medianOwnerValue;
  const rules = data.housingCredits;
  const wv =
    state === "US-WV" &&
    rules.status === "available" &&
    rules.programs.find(p => p.program === "wv-senior-citizens-property-tax-credit-v2");
  const ne =
    state === "US-NE" ? neBillParcel(rules, levy.taxableValue, example.billCredit ?? 0, bill, gross) : undefined;
  const base = example.ksBaseYear;
  return {
    assessment:
      ne?.value ??
      (state === "US-NH" ? Math.round((general * 100000) / levy.mills) / 100 : (general * 1000) / levy.mills),
    ne,
    wvSctcTax: wv ? Math.min(general, (number(wv.params, "credit-base", "USD") * levy.mills) / 1000) : undefined,
    ksBaseYear: base && { value: scaled(base.value), tax: scaled(base.tax) },
    ksValue:
      base && (s.household.homeValue ?? (median.status === "available" ? Math.round(scaled(median.value)) : undefined)),
    njHistory:
      example.njClaims && njBillHistory(data, s.filingUnit, general, scaled, s[visitor]?.inputs.njPasWages ?? 0),
    mnIncome: state === "US-MN" ? (s[visitor]?.inputs.visitorPropertyIncome ?? bills.minnesota.priorIncome) : undefined,
  };
}

const programs: Partial<Record<string, { payment: string; flag?: string; sources: string[] }>> = bills.programs;

// Only the calculation copy sees these assumptions. Keep personal answers
// in the original overrides, including explicit zero payments.
export function billDefaults(
  s: VisitorScenario,
  data: JurisdictionData,
  answers: AssumedAnswer[],
  parcel?: JurisdictionInputs,
): VisitorScenario {
  const state = data.jurisdiction;
  const defaults = s[visitor];
  if (!defaults || state === "US-DC") return s;
  if (s.tenure === "renter") {
    if (state === "US-ME") defaults.quantities.rentBasis = "acs-gross-rent-proxy";
    return s;
  }
  const bill = propertyBill(s, state);
  const home = s.home === state ? s.homeOverrides : undefined;
  const { inputs } = defaults;
  // Older drafts can supply the SCTC-A payment without a bill, even
  // outside the ages covered by the example assessment.
  if (bill === undefined) {
    if (state === "US-WV" && home?.wvSctcTax !== undefined) inputs.wvSctcTax = home.wvSctcTax;
    return s;
  }
  const senior = s.filingUnit.adults.some(outsideWorkingAgeCoverage);
  const rules = data.housingCredits.status === "available" ? data.housingCredits.programs : [];
  const workingRefund = !senior && rules.some(({ program }) => programs[program]?.flag === "working-age-refund");
  const gross = home?.propertyReliefAlreadyIncluded === false;
  const history = parcel && exampleForLevy(data, s, bill, gross);
  const m1pr = state === "US-MN" && (home?.mnHomesteadRefundReceived || parcel);
  if (m1pr && !home?.mnHomesteadRefundReceived && !home?.propertyReliefAlreadyIncluded)
    inputs.mnHomesteadRefundReceived = {
      priorYearHouseholdIncome: history?.mnIncome ?? inputs.visitorPropertyIncome ?? bills.minnesota.priorIncome,
    };
  if (home?.propertyReliefAlreadyIncluded === undefined && ((workingRefund && !home?.njEmbeddedRelief) || m1pr)) {
    inputs.propertyReliefAlreadyIncluded = false;
    // The separate payment answers the embedded-amount question too.
    // Don't link to a hidden box for a second, assumed zero.
    const embedded = answers.findIndex(a => a.control === "njEmbeddedRelief");
    if (embedded >= 0) answers.splice(embedded, 1);
  }
  if (
    home &&
    home.propertyReliefAlreadyIncluded === undefined &&
    rules.some(p => programs[p.program]?.payment === "separate")
  )
    answers.push(disclosure("relief", "Property relief included in bill", "On the bill only", "Home"));

  const ne = history?.ne;
  const credit = gross ? Math.min(bill, ne ? ne.credit : (parcel?.exampleBillCredit ?? 0)) : 0;
  const net = Math.round((bill - credit) * 100) / 100;
  if (parcel && history) {
    const { assessment, ksBaseYear: svrBaseYear, ksValue: current } = history;
    if (svrBaseYear && !home?.ksHomestead?.otherClaimFiled) {
      const median = data.housing.medianOwnerValue;
      const svrQualification = parcel.ksHomestead?.svrQualification;
      if (current !== undefined && s.household.homeValue === undefined && median.status === "available") {
        inputs.ksExampleValue = current;
        defaults.quantities.homeValue = { ...median, value: current, origin: "Default" };
      }
      inputs.ksHomestead = { svrBaseYear: home?.ksHomestead?.svrBaseYear ?? svrBaseYear, svrQualification };
      if (home?.ksHomestead?.svrBaseYear === undefined)
        answers.push({
          control: "",
          label: "Kansas base-year history",
          effective: `Example’s first appraisal ${dollars(svrBaseYear.value)}, tax ${dollars(svrBaseYear.tax)}${current === undefined ? "" : `, current value ${dollars(current)}`}`,
          note: `Kansas first appraisal ${dollars(svrBaseYear.value)}, freeze base tax ${dollars(svrBaseYear.tax)} assumed. Age test applies unless a special qualification is entered. Not covered: personal base-year history.`,
        });
    }
    if (state === "US-NJ") {
      inputs.seniorLaunchParcel = true;
      inputs.njHistory = history.njHistory;
    }
    const paid = ne ? ne.paid : parcel.nePtcQualifiedPaid;
    if (paid?.status === "available" && home?.nePtcQualifiedPaid === undefined) {
      // The example has only one parcel and no other payments on line 2a.
      inputs.nePtcQualifiedPaid = { ...paid, value: Math.min(Math.floor(net), paid.value) };
      inputs.seniorLaunchParcel = true;
    }
    if (parcel.nhHomesteadRelief && !home?.nhHomesteadRelief) {
      inputs.nhHomesteadRelief = {
        ...parcel.nhHomesteadRelief,
        ...(s.nhHomesteadRelief?.assessedValueAfterExemptions === undefined && {
          assessedValueAfterExemptions: assessment,
        }),
      };
      inputs.seniorLaunchParcel = true;
    }
    if (parcel.wvSctcTax !== undefined && home?.wvSctcTax === undefined) {
      inputs.wvSctcTax = history.wvSctcTax;
      inputs.seniorLaunchParcel = true;
    }
    if (
      parcel.miHomesteadTaxableValueExcludingFarmland !== undefined &&
      home?.miHomesteadTaxableValueExcludingFarmland === undefined
    ) {
      inputs.miHomesteadTaxableValueExcludingFarmland = Math.round(assessment);
      inputs.seniorLaunchParcel = true;
    }
    if (state === "US-MA") {
      inputs.maExampleAssessment = assessment;
      inputs.seniorLaunchParcel = true;
    }
    if (parcel.vtHomestead) {
      inputs.vtHomestead = {
        ...parcel.vtHomestead,
        listedHousesiteValue: assessment,
        ...home?.vtHomestead,
      };
      inputs.seniorLaunchParcel = true;
    }
  }

  // A gross bill is already assessed. Only relief printed as a credit
  // remains to be taken. KS advances and ND applications have their own
  // worksheets, as do working-age MD and MT homeowners.
  if (
    home?.propertyReliefAlreadyIncluded !== false ||
    workingRefund ||
    m1pr ||
    state === "US-KS" ||
    state === "US-ND" ||
    (!senior && (state === "US-MD" || state === "US-MT"))
  )
    return s;
  if (state === "US-NJ") inputs.njEmbeddedRelief = 0;
  const note = disclosure("relief", "Property relief included in bill", dollars(credit), "Home");
  note.note = `Estimated ${dollars(credit)} of additional bill credits, leaving ${dollars(net)} payable. Change the bill or relief choice under Home.`;
  answers.push(note);
  return { ...s, homeOverrides: { ...home, annualPropertyBill: net, propertyReliefAlreadyIncluded: true } };
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// The editor asks for the amount on the bill. The ledger already accounts for
// on-bill credits on a separate line, so leave the priced lines intact.
export function displayBill(result: Result, data: JurisdictionData): Result {
  const bill = result.inputs.annualOwnerTax;
  if (
    bill.status !== "available" ||
    bill.origin !== "Default" ||
    !bill.value ||
    result.incomeTax.status !== "complete" ||
    data.housingCredits.status !== "available"
  )
    return result;
  let net = bill.value;
  let derivation = "Estimated bill after on-bill relief. The property line and relief are itemized separately.";
  for (const { id, program } of data.housingCredits.programs) {
    // The original M1PR example records the net cost directly. Keep that
    // ledger and its arithmetic intact while showing the pre-refund levy.
    if (
      programs[program]?.flag === "filed-refund" &&
      result.inputs.seniorLaunchParcel &&
      !result.inputs.mnHomesteadRefundReceived
    ) {
      net += seniorResidenceExample(data.jurisdiction)?.billCredit ?? 0;
      derivation = `Estimated levy before the separate M1PR refund. The property line includes the refund and shows ${dollars(bill.value)} net.`;
    }
    if (programs[program]?.payment !== "bill") continue;
    for (const tax of result.incomeTax.value.stateTaxes) net -= tax.returnLines[`credit:${id}:applied`] ?? 0;
  }
  if (net === bill.value) return result;
  return {
    ...result,
    inputs: {
      ...result.inputs,
      annualOwnerTax: {
        ...bill,
        value: Math.max(0, net),
        evidence: {
          ...bill.evidence,
          derivation,
        },
      },
    },
  };
}
