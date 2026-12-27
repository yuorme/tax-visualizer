import bills from "../../../../data/us/2026/publication/property-bills.json" with { type: "json" };
import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit, outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { assumedOwnerResidence, assumedSeniorResidence, ownerDescription } from "../../data/senior-residences.ts";
import { type ScaledOwner, seniorScale } from "../defaults/property.ts";
import { CoverageError, covered, number, type Program } from "../federal/parameters.ts";
import { hasBenefitStatements } from "../federal/seniors.ts";
import { priceNj } from "../state/base/regions/ne/new-jersey.ts";
import {
  retirementGap as saRetirementGap,
  uncertainPension,
  wvBillFloor,
  wvHomestead,
} from "../state/base/regions/sa/retirement.ts";
import {
  familyIncomeGap,
  missingFamilyIncome,
  pensionChoices,
  southCentralRetirement,
} from "../state/base/regions/sc/retirement.ts";
import { westPensionType } from "../state/base/regions/w/retirement.ts";
import { njBillHistory } from "../state/credits/regions/ne/new-jersey.ts";
import { contribution, decimal, housingAward } from "../state/credits/regions/sa/maryland-housing.ts";
import { ptapAssessments } from "../state/credits/regions/w/ptap.ts";
import { dcIncomeBounds } from "../state/dc/income.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { possibleSvrClaim } from "../state/ks/refunds.ts";
import { claimBounds } from "../state/mi-oh-claims.ts";
import { compareClaims, neHomesteadAge, smallBill, wisconsinClaims } from "../state/midwest-claims.ts";
import { priceMissouriElection } from "../state/mo/retirement.ts";
import { neLaunchPtcPayment } from "../state/ne/ptc.ts";
import { ctRelief, priceNortheast } from "../state/northeast.ts";
import { priceWestReturn } from "../state/west/bounds.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import type { ScoredElection } from "./elections.ts";
import { priceMidwest } from "./midwest-seniors.ts";
import { visitor } from "./visitor-answers.ts";

// The home editor accepts the final bill including relief. A gross bill or statewide
// effective rate cannot establish a parcel's exemption or historical ceiling.
export function seniorHouseholdProgram(data: JurisdictionData, unit: FilingUnit) {
  if (data.housingCredits.status !== "available") return;
  return data.housingCredits.programs.find(
    p => p.params["senior-household-program"] === "net-owner-bill-v1" && p.filingStatuses.includes(unit.filingStatus),
  );
}

// Separate rebate payments can reach renters and owners, even after an owner enters a net bill.
export function checkSeniorRebates(
  scenario: UsScenario,
  data: JurisdictionData,
  program: Program,
  defaults?: ReadonlySet<string>,
) {
  if (
    defaults?.has("akSeniorSalesTax") ||
    defaults?.has("coPropertyRentHeat") ||
    defaults?.has("sdSeniorSalesTaxRefund")
  )
    return;
  const residence = assumedSeniorResidence(scenario, data.jurisdiction);
  if (
    data.jurisdiction === "US-CO" &&
    scenario.filingUnit.adults.some(a => a.age - 1 >= number(program.params, "ptc-survivor-age", "years")) &&
    (residence?.priorRefundIncome ?? 0) <
      number(
        program.params,
        scenario.filingUnit.filingStatus === "married-filing-jointly" ? "ptc-joint-limit" : "ptc-single-limit",
        "USD/year",
      )
  ) {
    const ordinaryAge = scenario.filingUnit.adults.some(a => a.age - 1 >= number(program.params, "ptc-age", "years"));
    const survivor = ordinaryAge ? "" : " and qualifying surviving-spouse status";
    throw new CoverageError(
      "coPropertyRentHeat",
      `Colorado PTC needs 2025 full-year residence, income, qualifying expenses, dependent status${survivor} (#794)`,
    );
  }
  const alaska = data.jurisdiction === "US-AK";
  if (!alaska && data.jurisdiction !== "US-SD") return;
  if (alaska && residence?.alaskaSalesCardAndClaim === false) return;
  if (!alaska && residence?.priorRefundIncome !== undefined) {
    const people = scenario.filingUnit.adults.length + scenario.filingUnit.dependents.length;
    const limit = people === 1 ? "single-income-ceiling" : "multi-person-income-ceiling";
    if (residence.priorRefundIncome > number(program.params, limit, "USD/year")) return;
  }
  if (alaska && scenario.filingUnit.adults.some(a => a.age >= number(program.params, "municipal-senior-age", "years")))
    throw new CoverageError(
      "akSeniorSalesTax",
      "Municipal senior sales tax relief needs locality and prior-year claim facts (#696)",
    );
  // Even a younger, currently nonblind filer may have qualified for disability in the prior year.
  if (!alaska)
    throw new CoverageError(
      "sdSeniorSalesTaxRefund",
      "South Dakota needs the prior-year sales tax refund claim or disability eligibility (#696)",
    );
}

// The approved Alabama example has no city levy. H-4 leaves school tax intact.
export function alabamaHomestead(
  program: Program,
  prior: { federalTaxable: number; stateAdjusted: number },
  county: number,
  school: number,
) {
  const limit = number(program.params, "income-limit", "USD/year");
  if (prior.federalTaxable <= limit) return [0, 0];
  const low = prior.stateAdjusted < limit;
  const amount = number(program.params, low ? "low-income-exemption" : "county-exemption", "USD");
  return [Math.max(0, county - amount), Math.max(0, school - (low ? amount : 0))];
}

export function schoolRelief(program: Program, school: number, eligible: boolean) {
  return eligible
    ? Math.min(
        number(program.params, "school-maximum", "USD/year"),
        school * number(program.params, "school-rate", "fraction"),
      )
    : 0;
}

// Reconstruct amounts before the fixed exemptions already taken in the example.
// Percentage exemptions scale with their base. Historical ceilings stay fixed.
function scaledLevies(
  data: JurisdictionData,
  program: Program,
  parcel: NonNullable<ReturnType<typeof assumedOwnerResidence>>,
  ratio: number,
) {
  const state = data.jurisdiction;
  const exemptions: Partial<Record<string, { levies: number[] }>> = bills.exemptions;
  const values = parcel.levies.map(({ taxableValue }, i) => {
    const fixed = exemptions[state]?.levies[i] ?? 0;
    return Math.max(0, (taxableValue + fixed) * ratio - fixed);
  });
  const rules = data.housingCredits;
  if (state === "US-CO") {
    const { value, share, limit } = bills.colorado;
    const assessed = (gross: number) => gross - Math.min(gross, limit) * share;
    return parcel.levies.map(l => (l.taxableValue * assessed(value * ratio)) / assessed(value));
  }
  if (state === "US-WA") {
    const gross = bills.washington.assessment * ratio;
    values[0] = Math.max(
      0,
      gross -
        Math.max(
          number(program.params, "lowest-tier-minimum-exempt-value", "USD"),
          gross * number(program.params, "lowest-tier-exempt-fraction", "fraction"),
        ),
    );
  }
  if (state === "US-NC" && rules.status === "available") {
    const exclusion = rules.programs.find(p => p.program === "nc-elderly-disabled-homestead-exclusion-v1");
    if (exclusion) {
      const share = number(exclusion.params, "assessed-value-percent", "percent") / 100;
      const gross = values[0] / (1 - share);
      values[0] = Math.max(
        0,
        gross - Math.max(gross * share, number(exclusion.params, "minimum-value-exclusion", "USD/year")),
      );
    }
  }
  return values;
}

function indianaBill(ratio: number, mills: number, gross?: number) {
  const p = bills.indiana;
  const assessment = p.assessment * ratio;
  const taxable = Math.max(0, assessment - p.deduction) * (1 - p.supplementalDeduction);
  const capped = Math.min(gross ?? (taxable * mills) / 1000, assessment * p.taxCap);
  const afterAge = Math.max(0, capped - p.ageCredit);
  return Math.min(p.growthLimit, afterAge - Math.min(p.maximum, afterAge * p.supplementalCredit));
}

declare module "../../contracts/stages.ts" {
  interface JurisdictionInputs {
    maExampleAssessment?: number;
    /** Dollar credits printed on the example bill, after assessment exemptions. */
    exampleBillCredit?: number;
  }
}

export function resolveSeniorProperty(
  scenario: ScaledOwner,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  program: Program | undefined,
  gross?: number,
): JurisdictionInputs {
  const { annualOwnerTax: bill } = inputs;
  const scale = scenario[seniorScale];
  if (gross !== undefined && data.jurisdiction === "US-IN" && inputs.seniorLaunchParcel) {
    const parcel = assumedOwnerResidence(scenario, data.jurisdiction);
    if (parcel)
      return { ...inputs, exampleBillCredit: gross - indianaBill(scale?.ratio ?? 1, parcel.levies[0].mills, gross) };
  }
  // Indiana's county pass has already resolved the unscaled launch parcel.
  if (
    scale &&
    inputs.seniorLaunchParcel &&
    data.jurisdiction === "US-IN" &&
    bill.status === "available" &&
    bill.origin === "Default"
  ) {
    const parcel = assumedOwnerResidence(scenario, data.jurisdiction);
    if (parcel)
      return {
        ...inputs,
        annualOwnerTax: {
          ...bill,
          value: indianaBill(scale.ratio, parcel.levies[0].mills),
          evidence: {
            ...bill.evidence,
            sources: [...parcel.sources, ...scale.sources],
            derivation: `Typical senior owner’s assessment scaled by entered home value divided by $${scale.median} before deductions, credits and tax caps.`,
          },
        },
      };
  }
  if (
    scenario.tenure !== "owner" ||
    !program ||
    inputs.propertyReliefAlreadyIncluded ||
    bill.status !== "available" ||
    bill.value === 0
  )
    return inputs;
  // A gross Indiana bill can omit disability or surviving-spouse relief at working age.
  // Only the unedited wage estimate assumes neither. A January 1 birthday alone
  // does not establish a claim on the preceding year's roll.
  const indianaDisability =
    data.jurisdiction === "US-IN" &&
    scenario.filingUnit.adults.some(
      a => a.disabilityLine1h || (a.inPension && a.inPension !== "unclassified" && a.inPension.disability),
    );
  if (
    data.jurisdiction === "US-IN" &&
    bill.origin === "Default" &&
    !indianaDisability &&
    !scenario.filingUnit.adults.some(({ age, legallyBlind }) => outsideWorkingAgeCoverage({ age, legallyBlind }))
  )
    return { ...inputs, propertyReliefAlreadyIncluded: true };
  // The working-age wage preset assumes no disability claim. An explicit
  // disability fact or retirement income supersedes that assumption.
  if (
    ["US-KY", "US-LA", "US-OK"].includes(data.jurisdiction) &&
    scenario.seniorResidence === "launch-2026" &&
    !hasBenefitStatements(scenario.filingUnit) &&
    scenario.filingUnit.adults.every(
      a => a.grossAnnualWages && !outsideWorkingAgeCoverage(a) && !a.annualQualifyingPension,
    ) &&
    !(data.jurisdiction === "US-LA" && scenario.filingUnit.adults.some(a => a.laHomeAdaptations)) &&
    !(
      data.jurisdiction === "US-OK" &&
      (scenario.filingUnit.okPropertyClaim === "eligible" || scenario.filingUnit.okSalesClaim === "disability")
    )
  )
    return inputs;
  // Only Connecticut assumes no further personal relief. Wisconsin needs the
  // parcel's net assessment unless the full return comparison below is immaterial.
  if (
    (data.jurisdiction === "US-CT" || data.jurisdiction === "US-WI") &&
    scenario.seniorResidence === "launch-2026" &&
    bill.origin === "User-entered" &&
    bill.value > materiality.annualTaxUsd &&
    !hasBenefitStatements(scenario.filingUnit) &&
    !(data.jurisdiction === "US-CT" && scenario.filingUnit.ctRenterGrant) &&
    !(data.jurisdiction === "US-WI" && scenario.filingUnit.wiHomesteadDisabled) &&
    scenario.filingUnit.adults.every(
      a =>
        a.grossAnnualWages > 0 &&
        !outsideWorkingAgeCoverage(a) &&
        !a.annualQualifyingPension &&
        (data.jurisdiction === "US-CT"
          ? a.age - 1 < number(program.params, "surviving-spouse-age", "years")
          : attainedAge(a) < number(program.params, "unearned-eligibility-age", "years")),
    )
  ) {
    if (data.jurisdiction === "US-CT") return { ...inputs, workingLaunchGrossBill: true };
    // A bill spanning another full school-credit maximum beyond Schedule H's
    // assessment cap is necessarily material (see p887). Leave its ledger missing.
    const housing = data.housingCredits;
    const school = housing.status === "available" && housing.programs.find(p => p.id === "wi-school-property-credit");
    if (
      school &&
      bill.value <=
        number(program.params, "maximum-eligible-property-tax", "USD/year") +
          number(school.params, "maximum", "USD/year")
    )
      return inputs;
  }
  // GA and NC test age on January 1 of the assessment year. SC uses the preceding December 31.
  if (["US-GA", "US-NC", "US-SC"].includes(data.jurisdiction)) {
    const prior = data.jurisdiction === "US-SC";
    const age = number(program.params, "homestead-age", "years");
    // A disability claim does not require a pension or a taxable line 6b.
    // Only the representative working household's default parcel assumes
    // no disability relief. A personal bill or value supersedes that parcel.
    const workingParcel =
      scenario.seniorResidence &&
      bill.origin === "Default" &&
      scenario.household.homeValue === undefined &&
      scenario.filingUnit.adults.every(a => a.grossAnnualWages);
    const disability =
      data.jurisdiction !== "US-GA" &&
      ((!workingParcel && hasBenefitStatements(scenario.filingUnit)) ||
        scenario.filingUnit.adults.some(
          a =>
            a.annualQualifyingPension ||
            a.gaRetirementDisability ||
            (!a.grossAnnualWages && bill.origin === "User-entered"),
        ));
    if (
      !disability &&
      !scenario.filingUnit.adults.some(a => a.legallyBlind || a.age - Number(prior || !a.januaryFirstBirthday) >= age)
    )
      return inputs;
    // Preserve the entered charge for the ledger until the joint election comparison below.
    if (bill.origin === "User-entered") return { ...inputs, propertyReliefAlreadyIncluded: true };
  }
  if (data.jurisdiction === "US-MN" && inputs.mnHomesteadRefundReceived && bill.origin === "User-entered")
    return inputs;
  if (
    ["US-DE", "US-MD", "US-VA", "US-WV", "US-CT", "US-RI"].includes(data.jurisdiction) &&
    bill.origin === "User-entered"
  )
    return { ...inputs, propertyReliefAlreadyIncluded: true };
  const residence = indianaDisability ? undefined : assumedOwnerResidence(scenario, data.jurisdiction);
  let schoolEligible: boolean | undefined = false;
  if (residence && data.jurisdiction === "US-DE") {
    const age = number(program.params, "school-age", "years");
    const { adults } = scenario.filingUnit;
    schoolEligible = adults.some(a => a.age > age || (a.age === age && a.januaryFirstBirthday));
    // An owner turning the qualifying age this year might have done so after June 30.
    if (!schoolEligible && adults.some(a => a.age === age)) schoolEligible = undefined;
  }
  // Kansas claims settle separately. A personal Nebraska payment can include the current
  // assessment. Only the example is known to cover the previous assessment exclusively.
  const ks = data.jurisdiction === "US-KS";
  const ne = data.jurisdiction === "US-NE";
  const claim = inputs.ksHomestead;
  const personal = visitor in scenario;
  if (ks) {
    // A personal parcel can have a zero bill or no eligible base year.
    if (
      bill.origin === "User-entered" ||
      scenario.household.homeValue !== undefined ||
      ((!personal || claim?.otherClaimFiled) &&
        (claim?.refundAdvance !== undefined ||
          claim?.eligibleGeneralPropertyTax !== undefined ||
          claim?.deductiblePropertyTaxPaid !== undefined ||
          claim?.svrBaseYear !== undefined))
    )
      return inputs;
  }
  const neEligible = (lag: number) => ne && neHomesteadAge(scenario.filingUnit, data, lag);
  // Filed examples require the complete approved roll. A visitor can
  // replace a claim independently from the levy and earlier receipts.
  if (
    residence &&
    (!neEligible(1) ||
      (residence.priorRefundIncome ?? 0) >=
        number(
          program.params,
          scenario.filingUnit.adults.length > 1 ? "joint-no-relief-from" : "single-no-relief-from",
          "USD/year",
        )) &&
    schoolEligible !== undefined &&
    (personal || (!inputs.mnHomesteadRefundReceived && !inputs.mnPriorYearPropertyTaxRefund)) &&
    (data.jurisdiction !== "US-CO" ||
      scenario.filingUnit.adults.some(
        a => a.age - (a.januaryFirstBirthday ? 1 : 2) >= number(program.params, "homestead-age", "years"),
      )) &&
    scenario.household.homeValue === undefined &&
    (data.jurisdiction !== "US-MS" ||
      scenario.filingUnit.adults.some(
        a =>
          a.age - Number(!a.januaryFirstBirthday) - number(program.params, "assessment-lag", "years") >=
          number(program.params, "assessment-age", "years"),
      )) &&
    (personal || inputs.miHomesteadTaxableValueExcludingFarmland === undefined) &&
    (personal || !inputs.nhHomesteadRelief) &&
    (personal || !inputs.vtHomestead) &&
    (personal || data.jurisdiction !== "US-MA" || scenario.filingUnit.maAssessedValue === undefined) &&
    bill.origin === "Default"
  ) {
    const iaSecondInstallment =
      data.jurisdiction === "US-IA" &&
      !scenario.filingUnit.adults.some(
        a =>
          a.age -
            number(program.params, "second-installment-assessment-years-before-payment", "years") -
            Number(!a.januaryFirstBirthday) >=
          number(program.params, "second-installment-age-on-january-first", "years"),
      );
    const missedExemption = iaSecondInstallment
      ? (number(program.params, "senior-exempt-value", "USD") * residence.levies[1].mills) / 1000
      : 0;
    // SC requires eligibility in the prior tax year, itself tested on the preceding December 31.
    const priorCredit =
      residence.priorEligibilityCredit &&
      scenario.filingUnit.adults.some(a => a.age - 2 >= number(program.params, "homestead-age", "years"))
        ? residence.priorEligibilityCredit
        : 0;
    const mt =
      data.jurisdiction === "US-MT" && (scale || gross !== undefined)
        ? ptapAssessments(bills.montana.marketValue * (scale?.ratio ?? 1), bills.montana.reduction, program.params)
        : undefined;
    const values = scale
      ? scaledLevies(data, program, residence, scale.ratio)
      : residence.levies.map(l => l.taxableValue);
    if (mt) values[0] = mt.reduced;
    const taxable = residence.alPriorIncome
      ? alabamaHomestead(program, residence.alPriorIncome, values[0], values[1])
      : values;
    if (
      data.jurisdiction === "US-KY" ||
      data.jurisdiction === "US-LA" ||
      (data.jurisdiction === "US-OK" &&
        residence.priorRefundIncome !== undefined &&
        residence.priorRefundIncome <= number(program.params, "additional-income-limit", "USD/year"))
    )
      taxable[0] = Math.max(0, taxable[0] - number(program.params, "homestead-exemption", "USD"));
    if (data.jurisdiction === "US-MS")
      taxable[0] = Math.max(0, taxable[0] - number(program.params, "additional-exemption", "USD"));
    if (
      data.jurisdiction === "US-OH" &&
      residence.priorRefundIncome !== undefined &&
      residence.priorRefundIncome <= number(program.params, "income-limit", "USD/year") &&
      scenario.filingUnit.adults.some(a => a.age - 1 >= number(program.params, "homestead-age", "years"))
    )
      taxable[0] = Math.max(0, taxable[0] - number(program.params, "exempt-value", "USD"));
    const wv = data.jurisdiction === "US-WV" && wvHomestead(scenario.filingUnit, program.params, inputs) === true;
    if (wv) taxable[0] = Math.max(0, taxable[0] - number(program.params, "exemption", "USD"));
    const levy = (i: number) =>
      Math.min((taxable[i] * residence.levies[i].mills) / 1000, residence.levies[i].ceiling ?? Infinity);
    const value = residence.levies.reduce((sum, _, i) => sum + levy(i), 0);
    // For an entered gross charge, keep the same assessment and levy shares.
    const portion = (i: number) => (gross !== undefined && value ? (gross * levy(i)) / value : levy(i));
    let credit = residence.billCredit ?? 0;
    if (data.jurisdiction === "US-CT" && residence.priorRefundIncome !== undefined)
      credit = ctRelief(program.params, scenario.filingUnit, residence.priorRefundIncome, gross ?? value);
    if (data.jurisdiction === "US-DE") credit = schoolRelief(program, portion(0), schoolEligible);
    if (data.jurisdiction === "US-MD" && residence.priorRefundIncome !== undefined) {
      const eligible = Math.min(taxable[0], number(program.params, "taxed-assessment-cap", "USD/year"));
      credit = housingAward(
        gross !== undefined && taxable[0]
          ? decimal(gross).scaleBy(eligible, taxable[0])
          : decimal((eligible * residence.levies[0].mills) / 1000),
        contribution(program.params, decimal(residence.priorRefundIncome)),
        decimal(number(program.params, "minimum-credit", "USD/year")),
      );
    }
    if (data.jurisdiction === "US-AR") credit = number(program.params, "payment-year-credit", "USD/year");
    if ((scale || gross !== undefined) && data.jurisdiction === "US-VA")
      credit = (gross ?? value) * bills.virginia.share;
    if (mt && gross !== undefined && mt.baseline) credit = gross * (1 - mt.reduced / mt.baseline);
    // The pinned publication example states a net cost. Home asks for the
    // actual levy. Show it before M1PR and price the same claim on either path.
    const separateRefund =
      program.program === "mn-homestead-refund-v2" &&
      (scale ||
        gross !== undefined ||
        inputs.visitorPropertyIncome !== undefined ||
        inputs.mnHomesteadRefundReceived ||
        inputs.mnPriorYearPropertyTaxRefund);
    if (separateRefund) credit = 0;
    if ((scale || gross !== undefined) && data.jurisdiction === "US-NY") credit = Math.min(credit, portion(1));
    if (scale && ne) {
      const general = (v: number) =>
        roundProduct(v, number(program.params, "launch-nonagland-credit-rate", "fraction") * 100) / 100;
      // The school share follows this parcel's share of school levies. Only
      // the general credit reduces the community college payment.
      const school = credit - general(residence.levies[0].taxableValue);
      credit = general(taxable[0]) + roundProduct(school, scale.ratio * 100) / 100;
    }
    const ksBenefits = ks
      ? decimalSum(...scenario.filingUnit.adults.map(a => a.socialSecurityBenefits?.gross ?? 0))
      : 0;
    const dp8 = inputs.nhHomesteadRelief;
    // The resolver fills a town-only draft from the general table. A saved
    // ratio may equal that lookup, so check the draft before using the proxy.
    const useManchesterProxy =
      personal && dp8?.town === "manchester" && scenario.nhHomesteadRelief?.equalizationRatio === undefined;
    return {
      ...inputs,
      propertyReliefAlreadyIncluded: !separateRefund,
      ...(personal && residence.njClaims && { njHistory: njBillHistory(data, scenario.filingUnit, value) }),
      seniorLaunchParcel: true,
      ...(gross !== undefined && { exampleBillCredit: credit }),
      ...(separateRefund &&
        !inputs.mnHomesteadRefundReceived && {
          mnHomesteadRefundReceived: {
            priorYearHouseholdIncome: inputs.visitorPropertyIncome ?? bills.minnesota.priorIncome,
          },
        }),
      ...(scale &&
        ne &&
        inputs.nePtcQualifiedPaid?.status === "available" &&
        inputs.nePtcQualifiedPaid.origin === "Default" && {
          nePtcQualifiedPaid: neLaunchPtcPayment(
            { status: "available", unit: "USD", value: taxable[0], evidence: inputs.nePtcQualifiedPaid.evidence },
            data.housingCredits,
          ),
        }),
      ...(scale && residence.maAssessedValue !== undefined && { maExampleAssessment: Math.round(taxable[0]) }),
      ...(data.jurisdiction === "US-MI" &&
        inputs.miHomesteadTaxableValueExcludingFarmland === undefined && {
          miHomesteadTaxableValueExcludingFarmland: Math.round(taxable[0]),
        }),
      ...(wv && {
        wvSctcTax:
          inputs.wvSctcTax ??
          (Math.min(taxable[0], number(program.params, "credit-base", "USD")) * residence.levies[0].mills) / 1000,
      }),
      ...(ks && {
        ksHomestead: {
          refundAdvance: 0,
          // A saved levy doesn't classify benefits. Use the visitor default
          // before spreading individual answers, including an explicit zero.
          ...((!claim || !ksBenefits || (personal && !claim.otherClaimFiled)) && {
            eligibleSocialSecurityAndSsi: ksBenefits,
          }),
          svrBaseYear: residence.ksBaseYear,
          eligibleGeneralPropertyTax: value,
          // Personal SVR evidence leaves lines 2–3 open. A filed PT needs its own line 11.
          ...((!possibleSvrClaim(claim) || (personal && !claim?.otherClaimFiled)) && {
            svrQualification: "none" as const,
          }),
          ...(!claim?.otherClaimFiled && {
            timelyPaidTax: Math.min(value, claim?.eligibleGeneralPropertyTax ?? value),
          }),
          ...claim,
        },
      }),
      ...(residence.vtHomestead && {
        vtHomestead: { ...residence.vtHomestead, listedHousesiteValue: Math.round(taxable[0]), ...inputs.vtHomestead },
      }),
      ...(residence.nhHomesteadRelief && {
        nhHomesteadRelief: {
          ...residence.nhHomesteadRelief,
          assessedValueAfterExemptions: Math.round(taxable[0]),
          ...dp8,
          ...(useManchesterProxy && { equalizationRatio: residence.nhHomesteadRelief.equalizationRatio }),
        },
      }),
      annualOwnerTax: {
        ...bill,
        value: Math.max(0, value + missedExemption - credit - priorCredit),
        evidence: {
          sources: [...residence.sources, ...(scale?.sources ?? [])],
          basis: "derived",
          vintage: "2026 launch parcel",
          estimated: true,
          derivation: scale
            ? `Typical senior owner’s assessment scaled by entered home value divided by $${scale.median} before fixed relief and caps.`
            : personal && (residence.njClaims || (program.program === "mn-homestead-refund-v2" && separateRefund))
              ? "Typical senior assessment. See the prior income and payment assumptions beside this total."
              : data.jurisdiction === "US-DE" && !schoolEligible
                ? "Assumed senior residence (#794). Long-held principal home. No owner reached the school credit age by June 30. No other relief."
                : `Assumed senior residence (#794). ${ownerDescription(residence)}`,
        },
      },
    };
  }
  if (ks || (ne && !neEligible(0))) return inputs;
  // Nevada repealed the age-based rebate. NRS 361.085 still exempts a blind owner's property.
  if (data.jurisdiction === "US-NV" && !scenario.filingUnit.adults.some(a => a.legallyBlind)) return inputs;
  // Juneau uses actual age on December 31 of the preceding year for the assessment exemption.
  if (
    data.jurisdiction === "US-AK" &&
    !scenario.filingUnit.adults.some(a => a.age - 1 >= number(program.params, "municipal-senior-age", "years"))
  )
    return inputs;
  if (program.program === "nj-pas-payments-v2" && bill.origin === "User-entered") {
    // PTD counts private distributions before basis recovery. Where the payer is unknown, even
    // the maximum public pension exclusion may leave enough line 20a income to disqualify.
    const { adults } = scenario.filingUnit;
    const wages = decimalSum(...adults.map(a => a.grossAnnualWages));
    const pensions = decimalSum(
      ...adults.map(a => {
        const taxable = typeof a.njTaxablePension === "number" ? a.njTaxablePension : 0;
        return inputs.ordinaryPrivatePension
          ? Math.max(taxable, a.njGrossPension ?? 0, a.annualQualifyingPension ?? 0)
          : taxable;
      }),
    );
    const maximum = inputs.ordinaryPrivatePension
      ? 0
      : adults.length * number(program.params, "municipal-public-pension-maximum", "USD/year");
    if (
      decimalSum(wages, Math.max(0, pensions - maximum)) > number(program.params, "municipal-income-limit", "USD/year")
    )
      return inputs;
  }
  // Keep the gross flag until the full election can price relief and deductions together.
  if (bill.origin === "User-entered" && ["US-CA", "US-OR", "US-HI", "US-NE"].includes(data.jurisdiction)) return inputs;
  // Schedule 2EC and the South Central itemized deductions need a full return comparison below.
  if (
    bill.origin === "User-entered" &&
    ["US-MT", "US-AL", "US-AR", "US-MS", "US-KY", "US-LA", "US-OK"].includes(data.jurisdiction)
  )
    return { ...inputs, propertyReliefAlreadyIncluded: true };
  if (bill.origin === "User-entered" && bill.value <= materiality.annualTaxUsd) {
    if (data.jurisdiction === "US-NM") return { ...inputs, propertyReliefAlreadyIncluded: true, nmGrossBill: true };
    if (["US-TX", "US-MN", "US-WI", "US-MI", "US-OH"].includes(data.jurisdiction)) return inputs;
    if (
      [
        "US-CO",
        "US-UT",
        "US-IA",
        "US-IL",
        "US-MO",
        "US-AZ",
        "US-ID",
        "US-ME",
        "US-MA",
        "US-VT",
        "US-NY",
        "US-PA",
      ].includes(data.jurisdiction)
    )
      return { ...inputs, propertyReliefAlreadyIncluded: true };
  }
  return {
    ...inputs,
    annualOwnerTax: {
      status: "missing",
      unit: "USD/year",
      path: "annualPropertyBill",
      reason:
        data.jurisdiction === "US-WI"
          ? "Enter the net Wisconsin assessment after assessor credits (#794)"
          : `Enter the property bill after the ${program.params["owner-relief-description"]} (#696)`,
    },
  };
}

/** Reprice the deduction election at the bounds of the missing facts, including interactions on Schedule A.
 * A positive Montana award restores the owner's deducted property expense. One dollar and zero therefore
 * need separate returns even if the largest possible credit is small. */
export function priceSeniorElection(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  federal: FederalData,
  price: (inputs: JurisdictionInputs, variant?: UsScenario) => Covered<ScoredElection>,
  observeTotal?: (total: number) => void,
): Covered<ScoredElection> {
  if (data.jurisdiction === "US-MI" || data.jurisdiction === "US-OH") {
    // Ohio household trials already include the retirement and bill alternatives.
    if (inputs.midwestClaimBound) return price(inputs);
    const { common, changes } = claimBounds(
      scenario.filingUnit,
      inputs,
      data.jurisdiction === "US-MI",
      scenario.tenure === "owner",
      "household",
    );
    return compareClaims(common, changes, price, (v, f) =>
      decimalSum(v.score, f.annualOwnerTax.status === "available" ? f.annualOwnerTax.value : 0),
    );
  }
  if (data.jurisdiction === "US-NJ" && data.incomeTax.base.status === "available") {
    const program = data.incomeTax.base.programs.find(p => p.program === "nj-resident-base-v2");
    if (program) return priceNj(scenario.filingUnit, program.params, inputs, price, v => v.score, true);
  }
  if (["US-ME", "US-MA", "US-VT", "US-PA", "US-CT", "US-RI"].includes(data.jurisdiction))
    return priceNortheast(
      data,
      scenario.filingUnit,
      scenario.tenure,
      scenario.housingSubsidyStatus,
      inputs,
      price,
      v => v.score,
      scenario,
    );
  // Only wage-only launch owners can reach this point with a Wisconsin
  // gross bill above the ordinary small-bill limit. Price all assessment
  // dollars together with Schedule H alternatives, including the property
  // ledger outside the election. Form 1 and SALT honor a separate payment.
  if (
    data.jurisdiction === "US-WI" &&
    scenario.tenure === "owner" &&
    !inputs.propertyReliefAlreadyIncluded &&
    inputs.annualOwnerTax.status === "available" &&
    inputs.annualOwnerTax.origin === "User-entered" &&
    inputs.annualOwnerTax.value > materiality.annualTaxUsd
  ) {
    const claims = wisconsinClaims(scenario.filingUnit, true, data, inputs, federal);
    if (claims.status === "incomplete") return claims;
    return compareClaims(
      { ...inputs, midwestClaimBound: true },
      [...claims.value, ...smallBill(inputs, true)],
      price,
      (value, facts) =>
        decimalSum(value.score, facts.annualOwnerTax.status === "available" ? facts.annualOwnerTax.value : 0),
    );
  }
  if (["US-WI", "US-MN", "US-KS", "US-NE"].includes(data.jurisdiction))
    return priceMidwest(scenario, data, inputs, federal, price);
  if (Array.from(southCentralRetirement.values()).includes(data.jurisdiction)) {
    const set = data.incomeTax.base;
    const program = set.status === "available" && set.programs.find(p => southCentralRetirement.has(p.program));
    if (!program) return price(inputs);
    const bounds = covered(() => pensionChoices(scenario.filingUnit, inputs, program));
    if (bounds.status === "incomplete") return bounds;
    const bill = inputs.annualOwnerTax;
    const gross =
      scenario.home === data.jurisdiction &&
      scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
      inputs.propertyReliefAlreadyIncluded &&
      bill.status === "available" &&
      bill.value > 0
        ? bill.value
        : 0;
    // Household pricing has resolved the bill and pension choice. Keep the editor's
    // original gross flag and avoid treating this as a new standalone filed return.
    const family = missingFamilyIncome(scenario.filingUnit, data.jurisdiction);
    if (!gross && !family && bounds.value.length === 1)
      return price({ ...inputs, southCentralPensions: bounds.value[0] });
    const gaps: CoverageGap[] = [];
    if (family) gaps.push(familyIncomeGap);
    if (bounds.value.length > 1)
      gaps.push({ path: "annualQualifyingPension", reason: "Identify the pension type for each recipient (#696)" });
    if (gross) gaps.push({ path: "annualPropertyBill", reason: "Enter the final bill after homestead relief (#794)" });
    let common: Covered<ScoredElection> | undefined;
    let low = Infinity,
      high = -Infinity;
    // The property charge is outside the election score. Start with the endpoints to reject
    // material bills quickly, then check intermediate payments for income-tax table steps.
    function* payments() {
      yield gross;
      for (let value = 0; value < gross; value++) yield value;
    }
    for (const value of payments()) {
      const atBill = gross && bill.status === "available" ? { ...inputs, annualOwnerTax: { ...bill, value } } : inputs;
      function evaluate(facts: JurisdictionInputs): Covered<ScoredElection> {
        const result = price(facts);
        if (result.status === "incomplete") return result;
        if (family) {
          const without = price({ ...facts, laOverFamilyLimit: true });
          if (without.status === "incomplete") return without;
          low = Math.min(low, without.value.score + value);
          high = Math.max(high, without.value.score + value);
        }
        if (data.jurisdiction === "US-OK" && scenario.tenure === "owner") {
          const maximum = price({ ...facts, okMaximumRefund: true });
          if (maximum.status === "incomplete") return maximum;
          low = Math.min(low, maximum.value.score + value);
        }
        common ??= result;
        const total = result.value.score + value;
        low = Math.min(low, total);
        high = Math.max(high, total);
        return high - low > materiality.annualTaxUsd ? { status: "incomplete", gaps } : result;
      }
      const endpoints: ScoredElection[] = [];
      for (const southCentralPensions of bounds.value) {
        const result = evaluate({ ...atBill, southCentralPensions });
        if (result.status === "incomplete") return result;
        endpoints.push(result.value);
      }
      // A mixed pension can raise state tax before the preliminary payment steps federal tax down.
      // Within one federal row the state tax bounds suffice. Bisect across rows and price both sides
      // of each step, keeping the federal AGI fixed and varying only the state-exempt portion.
      for (const [i, types] of bounds.value.entries()) {
        for (const { id, annualQualifyingPension } of scenario.filingUnit.adults) {
          if (!annualQualifyingPension || !["ordinary", "taxable"].includes(types[id])) continue;
          const j = bounds.value.findIndex(
            c =>
              (c[id] === "railroad" || (types[id] === "taxable" && c[id] === "ordinary")) &&
              Object.keys(types).every(key => key === id || c[key] === types[key]),
          );
          if (j < 0) continue;
          const intervals: [number, number, ScoredElection, ScoredElection][] = [
            [0, annualQualifyingPension, endpoints[i], endpoints[j]],
          ];
          for (let interval = intervals.pop(); interval; interval = intervals.pop()) {
            const [from, to, left, right] = interval;
            if (left.federal.netIncomeTax === right.federal.netIncomeTax || to - from <= 1) continue;
            const mid = Math.floor((from + to) / 2);
            if (mid <= from || mid >= to) continue;
            const priced = evaluate({ ...atBill, southCentralPensions: types, southCentralExemptShare: { [id]: mid } });
            if (priced.status === "incomplete") return priced;
            intervals.push([from, mid, left, priced.value], [mid, to, priced.value, right]);
          }
        }
      }
    }
    return common ?? price(inputs);
  }
  if (data.jurisdiction === "US-DC" && data.incomeTax.base.status === "available") {
    const district = data.incomeTax.base.programs.find(p => p.program === "dc-resident-base-2026-v3");
    if (!district) return price(inputs);
    const bounds = covered(() => dcIncomeBounds(scenario.filingUnit, inputs, district.params));
    if (bounds.status === "incomplete") return bounds;
    const variants = bounds.value;
    const bill = inputs.annualOwnerTax;
    const gross =
      scenario.home === "US-DC" &&
      scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
      inputs.propertyReliefAlreadyIncluded &&
      bill.status === "available" &&
      bill.value > 0 &&
      bill.value <= materiality.annualTaxUsd;
    if (gross)
      variants.push(
        ...variants.map(v => ({
          inputs: { ...v.inputs, annualOwnerTax: { ...bill, value: 0 } },
          gap: { path: "annualPropertyBill", reason: "Enter the DC bill after relief (#794)" },
        })),
      );
    const common = price(variants[0].inputs);
    if (common.status === "incomplete" || variants.length === 1) return common;
    // The property charge is outside the election score. Compare it together with H, both income taxes
    // and the preliminary payment. Include a possible higher H award even when it alone is immaterial.
    const total = (v: JurisdictionInputs, e: ScoredElection) =>
      e.score + (v.annualOwnerTax.status === "available" ? v.annualOwnerTax.value : 0);
    let low = total(inputs, common.value);
    let high = low;
    for (const variant of variants) {
      for (const maximum of [false, true]) {
        if (!variant.gap && !maximum) continue;
        const alternate = price({ ...variant.inputs, dcMaximumScheduleH: maximum ? true : undefined });
        if (alternate.status === "incomplete") return alternate;
        const value = total(variant.inputs, alternate.value);
        low = Math.min(low, value);
        high = Math.max(high, value);
        if (high - low > materiality.annualTaxUsd && variant.gap) return { status: "incomplete", gaps: [variant.gap] };
      }
    }
    return common;
  }
  if (["US-CA", "US-OR", "US-HI"].includes(data.jurisdiction))
    return priceWestReturn(
      data,
      scenario.filingUnit,
      inputs,
      price,
      e => e.score,
      e => ({
        federalTax: e.federal.netIncomeTax,
        subtractions: e.stateReturn.bases[0].subtractions,
      }),
    );
  if (data.jurisdiction === "US-MO") return priceMissouriElection(scenario, inputs, price);
  if (["US-DE", "US-MD", "US-GA", "US-NC", "US-SC", "US-VA", "US-WV"].includes(data.jurisdiction))
    return priceSouthAtlantic(scenario, data, inputs, price);
  if (!["US-CO", "US-MT", "US-UT", "US-AZ", "US-ID", "US-NM"].includes(data.jurisdiction)) return price(inputs);
  const { adults, filingStatus } = scenario.filingUnit;
  const program =
    data.housingCredits.status === "available" &&
    data.housingCredits.programs.find(
      p => p.program === "mt-elderly-homeowner-renter-v2" && p.filingStatuses.includes(filingStatus),
    );
  const receiptAge = program && covered(() => number(program.params, "minimum-age", "years"));
  if (receiptAge && receiptAge.status === "incomplete") return receiptAge;
  const receipts = receiptAge && inputs.mtRefundsReceived === undefined && adults.some(a => a.age >= receiptAge.value);
  const pension =
    !inputs.ordinaryPrivatePension &&
    adults.some(a => a.annualQualifyingPension && !westPensionType(a, data.jurisdiction));
  const bill = inputs.annualOwnerTax;
  const gross =
    !inputs.nmPitRcTrial &&
    scenario.home === data.jurisdiction &&
    scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
    inputs.propertyReliefAlreadyIncluded &&
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0;
  const common: JurisdictionInputs = {
    ...inputs,
    ...(receipts && { mtRefundsReceived: 0 }),
    ...(pension && { ordinaryPrivatePension: true }),
  };
  let baseline = price(common);
  // An uncertain filed schedule can belong to an unelected route. Compare both winning returns,
  // including the preliminary SALT payment, before withholding the household total.
  const retirementGap =
    baseline.status === "incomplete" &&
    baseline.gaps.find(g =>
      ["idPension", "idRailroadNet", "idRailroadDisabilityWages", "nmCommunityIncome"].includes(g.path),
    );
  if (retirementGap) {
    common.westRetirementBound = "maximum";
    baseline = price(common);
  }
  if (baseline.status === "incomplete" || (!retirementGap && !receipts && !pension && !gross)) return baseline;
  // Only the signed election score and the property ledger vary across these cases.
  const score = (e: ScoredElection, v: JurisdictionInputs) =>
    e.score + (v.annualOwnerTax.status === "available" ? v.annualOwnerTax.value : 0);
  const variants: JurisdictionInputs[] = [common];
  const gaps: CoverageGap[] = [];
  const billGap = { path: "annualPropertyBill", reason: "Enter the bill after owner relief (#794)" };
  let itemizes = baseline.value.elections.federal !== "standard";
  let low = score(baseline.value, common);
  let high = low;
  function compare(gap: CoverageGap, alternatives: JurisdictionInputs[]): Covered<ScoredElection> | undefined {
    const oldLow = low;
    const oldHigh = high;
    for (const variant of alternatives) {
      const alternative = price(variant);
      if (alternative.status === "incomplete") return alternative;
      itemizes ||= alternative.value.elections.federal !== "standard";
      const total = score(alternative.value, variant);
      observeTotal?.(total);
      low = Math.min(low, total);
      high = Math.max(high, total);
      if (high - low > materiality.annualTaxUsd) return { status: "incomplete", gaps: [...gaps, gap] };
    }
    if (low !== oldLow || high !== oldHigh) gaps.push(gap);
    variants.push(...alternatives);
  }
  if (pension) {
    const gap = compare(
      { path: "annualQualifyingPension", reason: "State tax depends on the pension classification (#696)" },
      [{ ...common, pensionFullyExempt: true }],
    );
    if (gap) return gap;
  }
  if (retirementGap) {
    const gap = compare(
      retirementGap,
      variants.map(v => ({ ...v, westRetirementBound: "minimum" })),
    );
    if (gap) return gap;
  }
  if (gross && bill.status === "available") {
    // With standard deductions, each whole dollar of bill increases 2EC by at most one dollar.
    // The first round-up can minimize the signed total, and the last cent before the final round-up can maximize it.
    const lowerBills = [0];
    if (program && bill.value >= 0.5) lowerBills.push(0.5, Math.round(bill.value) - 0.51);
    const gap = compare(
      billGap,
      variants.flatMap(v => lowerBills.map(value => ({ ...v, annualOwnerTax: { ...bill, value } }))),
    );
    if (gap) return gap;
  }
  // Zero receipts and the unreduced bill maximize the refundable award, independently of pension classification.
  if (
    receipts &&
    baseline.value.stateTaxes.some(t => t.returnLines["credit:mt-elderly-homeowner-renter-credit:applied"] > 0)
  ) {
    const caps = scenario.tenure === "owner" ? [0, 1] : [0];
    const gap = compare(
      { path: "mtRefundsReceived", reason: "Schedule 2EC needs actual refundable credit receipts (#794)" },
      variants.flatMap(v => caps.map(mtMaximum2ec => ({ ...v, mtMaximum2ec }))),
    );
    if (gap) return gap;
  }
  // An itemizer can cross a federal tax-table boundary inside the bill range. The endpoint scores alone
  // cannot establish a bound for a material gross bill, even when their difference is small.
  if (gross && bill.value > materiality.annualTaxUsd && itemizes) return { status: "incomplete", gaps: [billGap] };
  return baseline;
}

function pensionMinimum(trial: ScoredElection) {
  return trial.careMinimum ?? trial.score;
}

// DE and VA can switch filing methods. MD and WV cap individual exclusions. Search by
// recipient dollars so a switch cannot change the search coordinates. Hold other
// unknowns (including a small RTC payment) fixed while bracketing each federal step.
function mixedPensionRange(
  limits: number[],
  price: (bound: "minimum" | "maximum", amounts: number[]) => Covered<ScoredElection>,
  retirement: CoverageGap,
  min: number,
  max: number,
): Covered<{ min: number; max: number }> {
  for (const bound of ["minimum", "maximum"] as const) {
    const trials = new Map<string, ScoredElection>();
    const trial = (amounts: number[]): Covered<ScoredElection> => {
      const key = amounts.join(",");
      const cached = trials.get(key);
      if (cached) return { status: "complete", value: cached };
      const result = price(bound, amounts);
      if (result.status === "complete") trials.set(key, result.value);
      return result;
    };
    const pending = [[limits.map(() => 0), limits]];
    while (pending.length) {
      const pair = pending.pop();
      if (!pair) break;
      const [lo, hi] = pair;
      const left = trial(lo);
      if (left.status === "incomplete") return left;
      const right = trial(hi);
      if (right.status === "incomplete") return right;
      min = Math.min(min, pensionMinimum(left.value), pensionMinimum(right.value));
      max = Math.max(max, left.value.score, right.value.score);
      if (max - min > materiality.annualTaxUsd) return { status: "incomplete", gaps: [retirement] };
      if (left.value.federal.netIncomeTax === right.value.federal.netIncomeTax) continue;
      const widths = hi.map((v, i) => v - lo[i]);
      const i = widths.indexOf(Math.max(...widths));
      if (widths.reduce((a, b) => a + b, 0) <= 1) continue;
      const mid = lo[i] + Math.floor(widths[i] / 2);
      if (mid >= hi[i] || mid + 1 <= mid) continue;
      pending.push([lo, hi.with(i, mid)], [lo.with(i, mid + 1), hi]);
    }
  }
  return { status: "complete", value: { min, max } };
}

// A filed bill fixes the property ledger. An explicitly gross bill can range from zero to
// the amount entered. The winning election includes both SALT passes but excludes that ledger.
function priceSouthAtlantic(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  price: (inputs: JurisdictionInputs) => Covered<ScoredElection>,
): Covered<ScoredElection> {
  const retirement = saRetirementGap(scenario.filingUnit, data, inputs);
  const common: JurisdictionInputs = retirement ? { ...inputs, saRetirementBound: "ordinary" } : inputs;
  const baseline = price(common);
  if (baseline.status === "incomplete") return baseline;
  const bill = inputs.annualOwnerTax;
  const gross =
    scenario.tenure === "owner" &&
    scenario.home === data.jurisdiction &&
    scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
    inputs.propertyReliefAlreadyIncluded &&
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0;
  if (!gross && !retirement) return baseline;
  const property = { path: "annualPropertyBill", reason: "Enter the bill after homestead or disability relief (#794)" };
  const gaps = retirement ? [retirement, property] : [property];
  let low = Infinity;
  let high = -Infinity;
  const exceeds = () => high - low > materiality.annualTaxUsd;

  // Hold the bill fixed while varying the pension. A larger exemption reduces state tax
  // but can raise federal tax by reducing the preliminary SALT payment. Between federal
  // steps the endpoint scores bound the range. Bisect across steps to include mixed plans
  // and different classifications for the spouses. Only the ordinary return is published.
  function range(value: number, original = false): Covered<{ min: number; max: number }> {
    const facts = !original && bill.status === "available" ? { ...common, annualOwnerTax: { ...bill, value } } : common;
    const first = original ? baseline : price(facts);
    if (first.status === "incomplete") return first;
    let min = first.value.score;
    let max = min;
    if (retirement) {
      const last = price({ ...facts, saRetirementBound: "maximum" });
      if (last.status === "incomplete") return last;
      const midAtlantic = ["US-DE", "US-MD", "US-VA", "US-WV"].includes(data.jurisdiction);
      if (midAtlantic) {
        const least = price({ ...facts, saRetirementBound: "minimum" });
        if (least.status === "incomplete") return least;
        // Each trial's score already includes its highest care total. Compare actual endpoints
        // across trials so a table step shared by the two unanswered facts counts only once.
        const minimum = retirement.path === "annualQualifyingPension" ? pensionMinimum : (t: ScoredElection) => t.score;
        min = Math.min(minimum(first.value), minimum(least.value), minimum(last.value));
        max = Math.max(max, least.value.score, last.value.score);
        if (max - min > materiality.annualTaxUsd) return { status: "incomplete", gaps: [retirement] };
        if (
          retirement.path === "annualQualifyingPension" &&
          least.value.federal.netIncomeTax !== last.value.federal.netIncomeTax
        ) {
          const limits = scenario.filingUnit.adults.map(a =>
            uncertainPension(a, data.jurisdiction, facts) ? Math.round(a.annualQualifyingPension ?? 0) : 0,
          );
          const mixed = mixedPensionRange(
            limits,
            (saRetirementBound, saPensionExclusions) => price({ ...facts, saRetirementBound, saPensionExclusions }),
            retirement,
            min,
            max,
          );
          if (mixed.status === "incomplete") return mixed;
          ({ min, max } = mixed.value);
        }
      }
      const intervals = midAtlantic ? [] : [[first.value, last.value]];
      while (intervals.length) {
        const pair = intervals.pop();
        if (!pair) break;
        const [a, b] = pair;
        min = Math.min(min, a.score, b.score);
        max = Math.max(max, a.score, b.score);
        if (max - min > materiality.annualTaxUsd) return { status: "incomplete", gaps: [retirement] };
        if (retirement.path !== "annualQualifyingPension" || a.federal.netIncomeTax === b.federal.netIncomeTax)
          continue;
        const from = a.stateReturn.bases[0].subtractions;
        const to = b.stateReturn.bases[0].subtractions;
        if (to - from <= 1) continue;
        const extra = Math.floor((from + to) / 2) - first.value.stateReturn.bases[0].subtractions;
        const middle = price({ ...facts, saRetirementBound: extra });
        if (middle.status === "incomplete") return middle;
        intervals.push([a, middle.value], [middle.value, b]);
      }
    }
    low = Math.min(low, min + value);
    high = Math.max(high, max + value);
    if (exceeds()) return { status: "incomplete", gaps };
    return { status: "complete", value: { min, max } };
  }

  const full = range(gross ? bill.value : 0, true);
  if (full.status === "incomplete") return full;
  if (!gross) return baseline;
  // Large bills usually exceed the tolerance at the endpoints alone.
  const floor = wvBillFloor(data, scenario.filingUnit, inputs, bill.value);
  if (floor === bill.value) return baseline;
  const minimum = range(floor);
  if (minimum.status === "incomplete") return minimum;
  // Within a single rounded state property deduction the preliminary payment is fixed.
  // Federal tax cannot rise as the deductible bill increases. Bound the signed total
  // with opposite endpoints and refine only if an interior step could alter the range.
  const end = Math.floor(bill.value * 100);
  for (let start = Math.round(floor * 100); start <= end; ) {
    const last = Math.min(end, Math.round(start / 100) * 100 + 49);
    const intervals = [[start, last]];
    while (intervals.length) {
      const interval = intervals.pop();
      if (!interval) break;
      const [left, right] = interval;
      const a = range(left / 100);
      if (a.status === "incomplete") return a;
      const b = range(right / 100);
      if (b.status === "incomplete") return b;
      if (right - left > 1 && (b.value.min + left / 100 < low || a.value.max + right / 100 > high)) {
        const middle = Math.floor((left + right) / 2);
        intervals.push([left, middle], [middle + 1, right]);
      }
    }
    start = last + 1;
  }
  return baseline;
}
