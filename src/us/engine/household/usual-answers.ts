import {
  comparisonBills,
  type FilingUnit,
  outsideWorkingAgeCoverage,
  propertyBill,
  type UsScenario,
} from "../../contracts/household.ts";
import type { SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { Datum, Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { type OwnerScenario, ordinaryOwnerBill } from "../../data/senior-residences.ts";
import { billDefaults, displayBill, seniorEstimate, seniorScale } from "../defaults/property.ts";
import { resolveJurisdictionInputs } from "../defaults/resolve.ts";
import { number } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { newJerseyPropertyTaxPaid, njLevyInputs } from "../state/credits/regions/ne/housing.ts";
import { smallMaineCareCredit } from "../state/credits/regions/ne/maine-care.ts";
import { nameBlanks } from "./blank-answers.ts";
import { dependentQuestions } from "./dependent-answers.ts";
import { type AssumedAnswer, disclosure, dollars, seniorAnswers } from "./senior-answers.ts";
import { resolveSeniorProperty, seniorHouseholdProgram } from "./senior-property.ts";
import { answerVisitorGaps, njCareAllocation, type VisitorScenario, visitorColumn } from "./visitor-answers.ts";

export type { AssumedAnswer } from "./senior-answers.ts";

type Adult = FilingUnit["adults"][number];
type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

function adult<K extends keyof Adult>(
  state: Jurisdiction,
  key: K,
  value: NonNullable<Adult[K]>,
  effective: string,
  label: string,
  topic: string,
  applies: (a: Adult, s: UsScenario, data: JurisdictionData) => boolean = () => true,
) {
  return {
    state,
    path: key,
    supply(s: UsScenario, answers: AssumedAnswer[], data: JurisdictionData) {
      const unit = s.filingUnit;
      const adults = unit.adults.map((a, i) => {
        if (a[key] !== undefined || !applies(a, s, data)) return a;
        const earner = key === "wvSurvivor" ? "" : `Earner ${i + 1} `;
        answers.push(disclosure(`${key}-${i + 1}`, earner + label, effective, topic));
        return { ...a, [key]: value };
      });
      return { ...unit, adults };
    },
  };
}

function household<K extends keyof FilingUnit>(
  state: Jurisdiction,
  key: K,
  value: NonNullable<FilingUnit[K]>,
  effective: string,
  label: string,
  topic: string,
  path: string = key,
  control: string = key,
) {
  return {
    state,
    path,
    supply({ filingUnit: unit }: UsScenario, answers: AssumedAnswer[]) {
      if (unit[key] !== undefined) return unit;
      // A named child on an approved certificate is evidence of a claim. Ask for its amount.
      if (key === "neForm7203ReservedAmount" && unit.neForm7203CertifiedChildIds?.length) return unit;
      // Only the annual senior credit is covered by #1153. A zero pension clears the election on parse.
      if (key === "ohPriorLumpSumDistributionCredit" && unit.adults.some(a => a.ohLumpSum)) return unit;
      answers.push(disclosure(control, label, effective, topic));
      return { ...unit, [key]: value };
    },
  };
}

// #1153. A coverage path is the authority for whether the question matters.
// Do not infer eligibility from a second set of tax thresholds in this table.
const questions = [
  ...dependentQuestions,
  adult(
    "US-VA",
    "vaDisabilityIncome",
    0,
    "$0",
    "Virginia disability pay (USD)",
    "Retirement → Advanced",
    a => !!(a.grossAnnualWages || (a.vaPension === "ordinary" && a.annualQualifyingPension)),
  ),
  adult("US-WV", "wvSurvivor", "none", "None", "West Virginia surviving spouse", "Retirement"),
  adult("US-WV", "wvDisabled", false, "No", "West Virginia disability", "Retirement", (a, s, data) => {
    const base = data.incomeTax.base;
    const wv = base.status === "available" && base.programs.find(p => p.program === "wv-resident-base-v2");
    if (!wv) return false;
    const age = number(wv.params, "senior-age", "years");
    // Positive SCTC-A tax establishes enrollment, but can't tell us which earner qualifies.
    // Let the visitor fallback identify a claimant only if Schedule M still needs one.
    if (
      s.home === "US-WV" &&
      s.tenure === "owner" &&
      s.homeOverrides?.wvSctcTax &&
      !s.filingUnit.adults.some(person => person.wvDisabled || person.age >= age)
    )
      return false;
    return a.age < age;
  }),
  adult(
    "US-HI",
    "hiDisability",
    false,
    "No",
    "Hawaii disability certification",
    "Household",
    (a, s) => !s.seniorResidence || !!a.legallyBlind,
  ),
  adult("US-OR", "orSevereDisability", false, "No", "Oregon severe disability", "Household"),
  household("US-MN", "mnRenterDisabled", false, "No", "Minnesota renter disability qualification", "Home → Advanced"),
  household(
    "US-NE",
    "neForm7203ReservedAmount",
    0,
    "No reservation ($0)",
    "Nebraska Form 7203 reservation (USD)",
    "Dependent care → Advanced",
    "ne-childcare-parent",
    "neReservation",
  ),
  household("US-NJ", "njTaxableRental", true, "Yes", "New Jersey rental subject to property tax", "Home → Advanced"),
  household(
    "US-CA",
    "caRenterEligible",
    true,
    "Yes",
    "California renter’s credit housing requirements met",
    "Household",
  ),
  household(
    "US-OH",
    "ohPriorLumpSumDistributionCredit",
    false,
    "No past claim",
    "Prior Ohio lump sum distribution credit",
    "Retirement",
  ),
];

// Check the parcel before pricing so that an incompatible assessment or a
// personal parcel never inherits the example's other answers (#794).
function ownerEstimate(
  scenario: UsScenario,
  data: JurisdictionData,
  quantities: SharedHouseholdQuantities,
  result: Result,
  median?: Datum<"USD">,
): OwnerScenario | undefined {
  // Some programs ask for a final bill before federal senior age. Use the
  // ordinary bill there too, without introducing another age cutoff.
  const bill = result.inputs.annualOwnerTax;
  const missingBill = bill.status === "missing" && bill.path === "annualPropertyBill";
  if (
    scenario.tenure !== "owner" ||
    data.jurisdiction === "US-DC" ||
    propertyBill(scenario, data.jurisdiction) !== undefined ||
    (!missingBill && !scenario.filingUnit.adults.some(outsideWorkingAgeCoverage))
  )
    return;
  const example = seniorEstimate(scenario, data.jurisdiction, median);
  if (example) {
    const inputs = resolveJurisdictionInputs({ scenario: example, data, quantities });
    const program = seniorHouseholdProgram(data, example.filingUnit);
    if (resolveSeniorProperty(example, data, inputs, program).seniorLaunchParcel) return example;
  }
  // An incompatible saved example must not carry its claim answers into
  // the regular bill. This copy never goes back into the draft.
  const ordinary: OwnerScenario = { ...scenario, [ordinaryOwnerBill]: true };
  delete ordinary.seniorResidence;
  return ordinary;
}

function homeAnswer(scenario: UsScenario, result: Result): AssumedAnswer {
  const state = result.jurisdiction;
  const scaled = seniorScale in scenario && result.inputs.seniorLaunchParcel;
  const effective = scaled
    ? "Estimated from a typical senior owner’s bill for a home of this value"
    : result.inputs.seniorLaunchParcel
      ? "Typical home for a senior owner"
      : "Typical bill without a senior discount";
  if (scenario.home === state) {
    const label =
      state === "US-CT"
        ? "Final annual property tax after all bill relief (USD)"
        : state === "US-WI"
          ? "Annual property tax after assessor credits (USD)"
          : "Actual annual property tax bill (USD)";
    const answer = disclosure("annualPropertyBill", label, effective, "Home");
    if (scaled) answer.note = `${effective}. Enter your bill under Home for a better total.`;
    return answer;
  }
  const comparison = comparisonBills.find(b => b.state === state);
  if (comparison) {
    const label = "label" in comparison ? comparison.label : `${state.slice(3)} final annual property tax bill (USD)`;
    const answer = disclosure(comparison.key, label, effective, "Home");
    if (scaled) answer.note = `${effective}. Enter “${label}” under Home for a better total.`;
    return answer;
  }
  return {
    control: "",
    label: "Property tax bill",
    effective,
    note: `${effective}${scaled ? "" : " assumed"}. A separate comparison bill is not covered: select ${state.slice(3)} as home and enter the bill under Home.`,
  };
}

/** Retry only a blocked column. Each pass fills a new blank, including a second
 * question exposed by the first (WV). Never change the saved or shared unit. */
export function withUsualAnswers(
  scenario: VisitorScenario,
  data: JurisdictionData,
  price: (s: OwnerScenario) => Result,
  visitorQuantities?: SharedHouseholdQuantities,
  sharedAnswers: readonly AssumedAnswer[] = [],
  median?: Datum<"USD">,
  estimateBill = true,
): Result {
  const answers = [...sharedAnswers];
  const submitted = scenario;
  const entered = scenario.home === data.jurisdiction ? scenario.homeOverrides : undefined;
  // A relief choice describes the bill. Keep the same independent claim
  // history when the owner confirms it, even if a no-history trial would
  // yield a complete return. Keep the direct path for unrelated programs.
  if (
    visitorQuantities &&
    estimateBill &&
    entered?.propertyReliefAlreadyIncluded !== undefined &&
    !["US-KS", "US-MA", "US-MI", "US-NE", "US-NH", "US-NJ", "US-VT", "US-WV"].includes(data.jurisdiction)
  ) {
    const direct = withUsualAnswers(scenario, data, price, visitorQuantities, sharedAnswers, median, false);
    if (direct.tax.status === "complete") return direct;
  }
  // A zero general tax settles the claim before the usual homestead trial.
  // Classify pensions before choosing a home, exactly as for an entered type.
  let usedHome = false;
  if (
    visitorQuantities &&
    data.jurisdiction === "US-KS" &&
    scenario.tenure === "owner" &&
    !scenario.seniorResidence &&
    propertyBill(scenario, data.jurisdiction) === undefined &&
    entered?.ksHomestead?.eligibleGeneralPropertyTax === 0
  ) {
    const example = seniorEstimate(scenario, data.jurisdiction, median);
    if (example) {
      scenario = example;
      usedHome = true;
    }
  }
  if (visitorQuantities) scenario = visitorColumn(scenario, data, answers, visitorQuantities);
  if (visitorQuantities && estimateBill) {
    // Resolve the very same parcel as the unedited estimate. A bill can
    // replace its payment without erasing the roll or prior claims.
    const bill = propertyBill(scenario, data.jurisdiction);
    const example =
      scenario.tenure === "owner" && bill !== undefined
        ? seniorEstimate({ ...scenario, homeOverrides: undefined }, data.jurisdiction, median)
        : undefined;
    if (example) {
      for (const c of comparisonBills) if (c.state === data.jurisdiction) delete example[c.key];
    }
    const parcel =
      example &&
      resolveSeniorProperty(
        example,
        data,
        resolveJurisdictionInputs({ scenario: example, data, quantities: visitorQuantities }),
        seniorHouseholdProgram(data, scenario.filingUnit),
        entered?.propertyReliefAlreadyIncluded === false ? bill : undefined,
      );
    scenario = billDefaults(scenario, data, answers, parcel?.seniorLaunchParcel ? parcel : undefined);
  }
  let result = price(scenario);
  while (result.tax.status === "incomplete") {
    if (visitorQuantities && data.jurisdiction === "US-NJ") {
      const allocated = njCareAllocation(scenario, result, answers);
      if (allocated) {
        scenario = allocated;
        result = price(scenario);
        continue;
      }
    }
    if (result.incomeTax.status === "complete") break;
    const { gaps } = result.incomeTax;
    const before = answers.length;
    for (const q of questions) {
      if (q.state !== result.jurisdiction || !gaps.some(g => g.path === q.path)) continue;
      const filingUnit = q.supply(scenario, answers, data, !!visitorQuantities);
      scenario = { ...scenario, filingUnit };
    }
    if (answers.length === before) {
      if (!visitorQuantities) break;
      // A missing federal wage split can block every state, even one that
      // already has a usable property bill. Reprice it before trying a parcel.
      const incomeGap = gaps.some(g => g.path === "disabilityLine1h" || g.path === "disabilityPayrollExempt");
      const estimate = !incomeGap && !usedHome && ownerEstimate(scenario, data, visitorQuantities, result, median);
      if (estimate) {
        scenario = estimate;
        usedHome = true;
      } else {
        const next = answerVisitorGaps(scenario, result, visitorQuantities, answers, data);
        if (!next) break;
        scenario = next;
      }
    }
    result = price(scenario);
  }
  const parcel = result.inputs.seniorLaunchParcel;
  if (visitorQuantities) {
    if (data.jurisdiction === "US-ID" && result.incomeTax.status === "complete") {
      const credit = result.incomeTax.value.stateTaxes[0].returnLines["credit:id-elder-family:applied"];
      if (credit > 0) {
        const label = "Idaho elder credit";
        const effective = `${dollars(credit)} for older relatives at home. You paid over half of household costs and each relative’s annual support`;
        answers.push({
          control: "",
          label,
          effective,
          note: `${label} assumed. ${effective}. Not covered: other support arrangements or developmental disability claims.`,
        });
      }
    }
    if (data.jurisdiction === "US-ME" && result.incomeTax.status === "complete") {
      const split = answers.find(a => a.control === "meStar5");
      const credits = data.incomeTax.credits;
      const rule = credits.status === "available" && credits.programs.find(p => p.id === "me-child-dependent-care");
      const federal = result.incomeTax.value.federal.additionalLines.dependentCareCredit;
      if (split && rule && federal !== undefined && smallMaineCareCredit(federal, rule.params)) {
        split.control = "";
        split.note = "Regular Maine care assumed. Not covered: small Star 5 provider adjustments.";
      }
    }
    // Read the winning levy before restoring the visitor's displayed bill.
    const priced = { ...result, inputs: { ...result.inputs } };
    let njPayment: number | undefined;
    if (
      data.jurisdiction === "US-NJ" &&
      submitted.tenure === "owner" &&
      submitted.filingUnit.njWorksheetH === undefined &&
      data.housingCredits.status === "available" &&
      result.incomeTax.status === "complete"
    ) {
      const base = result.incomeTax.value.stateReturn.bases[0];
      const election = data.housingCredits.programs.find(p => p.id === "nj-property-tax-election");
      if (election && base.returnLines.propertyTaxCreditElected !== undefined)
        njPayment = newJerseyPropertyTaxPaid(
          {
            base,
            filingUnit: scenario.filingUnit,
            quantities: visitorQuantities,
            jurisdictionInputs: njLevyInputs(result.inputs),
          },
          election,
        );
    }
    result = displayBill(result, data);
    // A gross bill can be netted for an election (e.g. a Kansas advance).
    if (entered?.propertyReliefAlreadyIncluded === false && result.inputs.annualOwnerTax.status === "available") {
      result.inputs.propertyReliefAlreadyIncluded = false;
      if (entered.annualPropertyBill !== undefined)
        result.inputs.annualOwnerTax = { ...result.inputs.annualOwnerTax, value: entered.annualPropertyBill };
    }
    const relief = answers.find(a => a.control === "relief" && a.effective === "On the bill only");
    if (relief) {
      const choice = result.inputs.propertyReliefAlreadyIncluded ? "Yes" : "No";
      relief.reliefChoice = choice;
      relief.note = `On the bill only assumed. Select ${choice} under Home for the same bill before separate payments.`;
    }
    const claims = seniorAnswers(scenario, data, result, visitorQuantities);
    if (
      (usedHome ||
        parcel ||
        (data.jurisdiction === "US-KS" &&
          scenario.tenure === "owner" &&
          scenario.filingUnit.adults.some(a => a.annualQualifyingPension && a.ksPension === "ordinary"))) &&
      !result.inputs.visitorDefaults?.has("riEligibleTax") &&
      result.inputs.annualOwnerTax.status === "available" &&
      result.inputs.annualOwnerTax.origin === "Default"
    ) {
      const answer = homeAnswer(scenario, result);
      if (parcel) {
        answer.note += " Includes the example’s parcel, relief, prior income and claim history where needed.";
        if ([...claims, ...answers].some(a => a.effective === "Ordinary private pension"))
          answer.note +=
            " Unspecified pensions are treated as ordinary private pensions. Change them under Retirement.";
      }
      answers.unshift(answer);
    }
    if (result.inputs.vaLaunchClaims || result.inputs.wvLaunchClaims) {
      // These usual answers can also be supplied directly by the example,
      // before a missing pension or bill has exposed the underlying question.
      for (const q of questions) {
        if (q.state !== result.jurisdiction) continue;
        if (
          q.path === "vaDisabilityIncome" ||
          q.path === "wvDisabled" ||
          (q.path === "wvSurvivor" && scenario.filingUnit.adults.length === 1)
        )
          q.supply(scenario, claims, data);
      }
    }
    for (const a of claims) {
      if (a.control && answers.some(previous => previous.control === a.control)) continue;
      if (
        result.jurisdiction === "US-MO" &&
        a.effective === "Ordinary private pension" &&
        answers.some(previous => previous.effective === a.effective)
      )
        continue;
      answers.push(a);
    }
    nameBlanks(submitted, scenario, data, visitorQuantities, priced, answers, njPayment);
  }
  if (!answers.length) return result;
  const line = result.tax.lines.find(l => l.id === "state-income");
  if (line && line.amount !== undefined) {
    line.status = "estimated";
    line.assumption = [line.assumption, ...answers.map(a => a.note)].filter(Boolean).join(" ");
  }
  return { ...result, assumedAnswers: answers };
}
