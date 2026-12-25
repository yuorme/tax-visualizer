import { type FilingUnit, outsideWorkingAgeCoverage, type UsScenario } from "./contracts/household.ts";
import type { Jurisdiction } from "./contracts/values.ts";
import { seniorResidenceExample } from "./data/senior-residences.ts";
import type { HouseholdJurisdictionResult } from "./engine/household.ts";
import { section24Dependent } from "./engine/state/credits/shared.ts";
import { ohioHistoryAssumption } from "./engine/state/mi-oh-claims.ts";
import { decimalSum } from "./engine/wage-arithmetic.ts";

/** A usual answer used in place of a blank one. #1164 supplies more of these on the household result. */
export interface AssumedAnswer {
  /** The id of the box that changes the answer. It is on the page when this state is the home or the comparison. */
  control: string;
  label: string;
  effective: string;
  note: string;
}

type Adult = FilingUnit["adults"][number];
type Rule = (context: ReturnType<typeof contextOf>) => (AssumedAnswer | false | undefined)[];

const none = "$0";
const wholeYear = "Full year";
const usd = (amount: number) => `$${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const answer = (control: string, label: string, effective: string, note = `${effective} assumed.`): AssumedAnswer => ({
  control,
  label,
  effective,
  note,
});

function contextOf(scenario: UsScenario, { jurisdiction, incomeTax, inputs }: HouseholdJurisdictionResult) {
  const unit = scenario.filingUnit;
  const { annualOwnerTax: bill, propertyReliefAlreadyIncluded } = inputs;
  const returns = incomeTax.status === "complete" ? incomeTax.value.stateTaxes : [];
  const credits = returns.flatMap(r => [...r.nonrefundableCredits, ...r.refundableCredits]);
  const owner = scenario.tenure === "owner";
  const credited = (...ids: string[]) =>
    decimalSum(...credits.flatMap(c => (ids.includes(c.programId) ? [c.amount] : [])));
  return {
    scenario,
    unit,
    inputs,
    owner,
    home: scenario.home === jurisdiction,
    /** The owner's own bill. "net" is a bill after relief. Its boxes only show at home. */
    billed:
      scenario.home === jurisdiction && owner && bill.status === "available" && bill.value > 0
        ? { entered: bill.origin === "User-entered", net: propertyReliefAlreadyIncluded }
        : undefined,
    senior: unit.adults.some(outsideWorkingAgeCoverage),
    taxed: returns.some(r => r.taxBeforeCredits > 0),
    credited,
    /** Whether any of these programs changed the return. */
    paid: (...ids: string[]) => credited(...ids) > 0,
    /** The credits a program settled by stating an assumption. */
    stated: (...ids: string[]) => credits.filter(c => c.assumption && ids.includes(c.programId)),
    /** One household question left blank. */
    ask: (key: keyof FilingUnit, label: string, effective: string) =>
      unit[key] === undefined && answer(key, label, effective),
    /** The same question left blank by each earner it applies to. */
    each: (key: keyof Adult, label: string, effective: string, applies: (a: Adult) => unknown = () => true) =>
      unit.adults.map((a, i) => {
        return a[key] === undefined && !!applies(a) && answer(`${key}-${i + 1}`, `Earner ${i + 1} ${label}`, effective);
      }),
  };
}

/** The launch example's kind of pension, by state. A visitor's own pension is asked about when its kind matters. */
const examplePension: Partial<Record<Jurisdiction, [key: keyof Adult, label: string, effective: string]>> = {
  "US-AL": ["alPension", "AL pension type", "Ordinary taxable pension"],
  "US-AR": ["arPension", "AR pension type", "Eligible pension or IRA"],
  "US-AZ": ["azPension", "AZ pension type", "Ordinary taxable pension"],
  "US-CA": ["caPension", "CA pension type", "Ordinary taxable pension"],
  "US-CT": ["ctPension", "CT pension type", "Ordinary taxable pension"],
  "US-DE": ["dePension", "DE pension type", "Eligible ordinary retirement income"],
  "US-HI": ["hiExemptPension", "Hawaii exempt pension (USD)", "The whole pension"],
  "US-ID": ["idPension", "ID pension type", "Ordinary taxable pension"],
  "US-IN": ["inPension", "Indiana pension", "Ordinary private pension"],
  "US-MA": ["maPension", "MA pension type", "Ordinary taxable pension"],
  "US-MD": ["mdPension", "MD pension type", "Qualified employee plan"],
  "US-ME": ["mePension", "ME pension type", "Eligible ordinary pension"],
  "US-MI": ["miPension", "Michigan state pension", "Ordinary"],
  "US-MN": ["mnPension", "MN pension type", "Ordinary taxable pension"],
  "US-MS": ["msPension", "MS pension type", "Exempt retirement payment"],
  "US-NC": ["ncPension", "NC pension type", "Ordinary taxable pension"],
  "US-NM": ["nmPension", "NM pension type", "Ordinary taxable pension"],
  "US-NY": ["nyPension", "NY pension type", "Private, disability or mixed pensions"],
  "US-OR": ["orPension", "OR pension type", "Ordinary taxable pension"],
  "US-PA": ["paPension", "PA pension type", "Eligible plan or mixed pensions"],
  "US-RI": ["riPension", "RI pension type", "Ordinary taxable pension"],
  "US-SC": ["scPension", "SC pension type", "Own ordinary or mixed military and ordinary plans"],
  "US-VA": ["vaPension", "VA pension type", "Ordinary taxable pension"],
  "US-VT": ["vtPension", "VT pension type", "Ordinary taxable pension"],
  "US-WI": ["wiPension", "WI pension type", "Ordinary taxable pension"],
  "US-WV": ["wvPension", "WV pension type", "Ordinary taxable pension"],
};

/**
 * What each state's return takes for granted when its own box is blank. The launch claims in the inputs mark the
 * answers that only the launch example has. Nothing here prices a tax: it reports what the engine already did.
 * `tests/us/p1210/assumed.test.ts` fills every box to find an answer this table misses.
 */
const stateRules: Partial<Record<Jurisdiction, Rule>> = {
  "US-CA": ({ inputs, taxed, paid, ask, each }) =>
    inputs.westLaunchClaims
      ? [
          paid("ca-renter-credit") &&
            ask("caRenterEligible", "California renter’s credit housing requirements met", "Yes"),
          ...each(
            "caSeniorHead",
            "California senior head credit history",
            "No",
            a => taxed && outsideWorkingAgeCoverage(a),
          ),
        ]
      : [],
  "US-CT": ({ stated, ask }) =>
    stated("ct-senior-disabled-renter").map(c =>
      ask("ctRenterGrant", "Connecticut renter grant received (USD)", usd(c.amount)),
    ),
  "US-GA": ({ taxed, each }) =>
    each(
      "gaRetirementDisability",
      "Georgia retirement disability",
      "No",
      a => taxed && !outsideWorkingAgeCoverage(a) && (a.grossAnnualWages || a.annualQualifyingPension),
    ),
  "US-HI": ({ inputs, unit, paid, each }) => {
    if (!inputs.westLaunchClaims) return [];
    const months = (id: string, who: string, people: readonly { hiPresenceMonths?: number }[]) =>
      people.map(
        (person, i) =>
          paid("hi-refundable-food-excise", "hi-low-income-renter-credit") &&
          person.hiPresenceMonths === undefined &&
          answer(`${id}-${i + 1}`, `${who} ${i + 1} months in Hawaii`, wholeYear),
      );
    return [
      ...months("hiAdultPresenceMonths", "Earner", unit.adults),
      ...months("hiPresenceMonths", "Dependent", unit.dependents),
      ...each("hiDisability", "Hawaii disability certification", "No"),
    ];
  },
  "US-ID": ({ unit: { adults, dependents } }) =>
    [...adults, ...dependents].map((person, i) => {
      const who = i < adults.length ? `Earner ${i + 1}` : `Dependent ${i + 1 - adults.length}`;
      return (
        person.idFoodMonths === undefined &&
        answer(`idFoodMonths-${i + 1}`, `${who} Idaho food credit months`, wholeYear)
      );
    }),
  // Lake County gives homeowners a credit in place of the deduction.
  "US-IN": ({ inputs, billed }) => [
    billed?.entered &&
      inputs.inLakeResidentialCreditClaimed === undefined &&
      answer("inLakeResidentialCreditClaimed", "Indiana tax paid on a Lake County home", "No"),
  ],
  // An entered bill may already be net of an advance on the refund.
  "US-KS": ({ inputs: { ksHomestead: claim }, billed, paid, ask }) => [
    paid("ks-homestead-deferred") &&
      claim?.federalEitcReceived === undefined &&
      ask("ksFederalEitcReceived", "Federal EITC received for Kansas K-40H (USD)", none),
    billed?.net &&
      claim?.refundAdvance === undefined &&
      claim?.priorYearRefundAwarded !== false &&
      answer("ksRefundAdvance", "Kansas refund advance (USD)", none),
  ],
  "US-MA": ({ inputs, owner, senior, paid, ask }) => {
    const parcel = seniorResidenceExample("US-MA");
    if (!inputs.northeastLaunchClaims || !senior) return [];
    const value =
      owner &&
      ask("maAssessedValue", "Massachusetts qualifying assessed value (USD)", usd(parcel?.maAssessedValue ?? 0));
    if (!paid("ma-senior-circuit-breaker")) return [value];
    return [
      value,
      ask("maAdditionalIncome", "Other Massachusetts Schedule CB income (USD)", none),
      !owner && ask("maTaxableRental", "Massachusetts private taxable rental without subsidies", "Yes"),
      owner && ask("maWaterSewer", "Massachusetts water and sewer charges (USD)", usd(parcel?.maWaterSewer ?? 0)),
    ];
  },
  // The working-age renter's estimate reads this year's income as last year's.
  "US-MD": ({ inputs, unit, owner, ask }) => [
    ask(
      "mdRtcEligible",
      "Maryland RTC-1 senior or disability eligibility",
      inputs.mdLaunchRtc ? "Qualifying lease" : owner ? "No prior rental" : "No",
    ),
    !owner &&
      (inputs.mdLaunchRtc || unit.dependents.length > 0) &&
      ask("mdRtcIncome", "Maryland RTC-1 prior household income (USD)", "This year’s income"),
  ],
  "US-ME": ({ inputs, ask }) => [
    inputs.northeastLaunchClaims && ask("meDisabledVeteran", "Maine permanent and total VA disability rating", "No"),
  ],
  "US-MI": ({ inputs: { miHomesteadTaxableValueExcludingFarmland: value }, scenario, home, paid, ask, each }) => [
    home &&
      value !== undefined &&
      scenario.homeOverrides?.miHomesteadTaxableValueExcludingFarmland === undefined &&
      answer("miHomesteadTaxableValueExcludingFarmland", "Michigan homestead taxable value (USD)", usd(value)),
    ask("miCityOtherIncome", "Other taxable Michigan city income", "None"),
    paid("mi-homestead-credit") && ask("miOtherReceipts", "Other Michigan household resources (USD)", none),
    ...each("miSpecialExemption", "Michigan disability exemption", "No", a => !a.legallyBlind),
  ],
  "US-MN": ({ inputs, senior, taxed, paid, ask, each }) => [
    ...each(
      "mnDisabilityIncome",
      "Minnesota M1R disability income (USD)",
      none,
      a => a.grossAnnualWages && (taxed || paid("mn-renter-credit")),
    ),
    inputs.mnDisabledClaim === false &&
      !senior &&
      paid("mn-renter-credit") &&
      ask("mnRenterDisabled", "Minnesota renter disability qualification", "No disability claim"),
  ],
  "US-NE": ({ inputs: { nePtcQualifiedPaid: paid }, home, owner }) => [
    home &&
      owner &&
      paid?.status === "available" &&
      paid.origin === "Default" &&
      answer("nePtcQualifiedPaid", "Qualifying community college property tax paid (USD)", usd(paid.value)),
  ],
  "US-NJ": ({ inputs, unit, owner, billed, credited, ask, each }) => {
    // This year's income stands in for last year's when the payments are blank.
    const payments = credited("nj-anchor-prior-year-proxy", "nj-senior-property-programs");
    const young = (a: Adult) => !outsideWorkingAgeCoverage(a);
    return [
      ...each("njDisabled", "New Jersey permanent disability", "No claim", a => !a.legallyBlind),
      ...each("njPensionDisability", "New Jersey pension disability", "No claim", young),
      ...each("njPriorDisability", "New Jersey prior Senior Freeze disability", "No", young),
      ask("njPropertyPayments", "New Jersey prior property payments (USD)", usd(payments)),
      billed?.entered &&
        billed.net &&
        inputs.njEmbeddedRelief === undefined &&
        unit.njPropertyPayments !== 0 &&
        answer("njEmbeddedRelief", "ANCHOR and Stay NJ included in bill (USD)", none),
      !owner &&
        inputs.northeastLaunchClaims &&
        ask("njTaxableRental", "New Jersey rental subject to property tax", "Yes"),
    ];
  },
  "US-NM": ({ inputs, unit, paid, ask }) => [
    paid("nm-county-low-income-property-rebate") &&
      ask("nmRebateCounty", "New Mexico county of residence", "Statewide average"),
    inputs.westLaunchClaims &&
      paid("nm-low-income-comprehensive-rebate", "nm-county-low-income-property-rebate") &&
      unit.nmPitRc?.additionalHouseholdIncome === undefined &&
      answer("nmPitRcIncome", "Other New Mexico PIT-RC household income (USD)", none),
  ],
  "US-OH": ({ scenario, senior, stated, ask }) => [
    !!scenario.seniorResidence &&
      senior &&
      ask("ohPriorLumpSumDistributionCredit", "Prior Ohio lump sum distribution credit", "No past claim"),
    stated("oh-lump-sum-retirement-carryforward").length > 0 &&
      ask("ohAnnualLumpSumCarryforward", "Ohio annual retirement carryforward (USD)", none),
  ],
  "US-OK": ({ inputs, unit, paid, ask }) => {
    const sales = paid("ok-sales-relief");
    return [
      inputs.okLaunchClaims && sales && ask("okSalesClaim", "Oklahoma 538-S eligibility", "Ordinary claim"),
      ...unit.dependents.map(
        (d, i) =>
          sales &&
          d.eligibleSsn &&
          section24Dependent(d) &&
          d.okSalesResident === undefined &&
          answer(`okSalesResident-${i + 1}`, `Dependent ${i + 1} Oklahoma full-year residence`, "Yes"),
      ),
      inputs.okLaunchClaims &&
        paid("ok-property-refund") &&
        ask("okPropertyClaim", "Oklahoma 538-H eligibility", "Qualifying owner"),
      inputs.okLaunchClaims &&
        (sales || paid("ok-property-refund")) &&
        ask("okOtherReceipts", "Oklahoma other receipts (USD)", none),
    ];
  },
  "US-OR": ({ inputs, taxed, each }) =>
    inputs.westLaunchClaims || taxed ? each("orSevereDisability", "Oregon severe disability", "No") : [],
  "US-PA": ({ inputs, owner }) =>
    inputs.northeastLaunchClaims && !inputs.pa1000
      ? [
          answer("widowedDuringYear", "PA-1000 widow or widower", "No"),
          answer("permanentlyDisabledUnableToWork", "PA-1000 qualifying disability", "No"),
          owner
            ? answer("supplementalCityResident", "PA supplemental rebate city", "No")
            : answer("landlordPaidTaxOrPilt", "PA landlord paid property tax or PILT", "Yes"),
        ]
      : [],
  "US-RI": ({ senior, ask }) => [
    ask(
      "riPropertyClaim",
      "Rhode Island property relief",
      senior ? "Eligible home, use age test" : "No disability claim",
    ),
  ],
  "US-VA": ({ each }) => each("vaDisabilityIncome", "Virginia disability pay (USD)", none),
  "US-VT": ({ inputs, unit, paid, each }) =>
    inputs.northeastLaunchClaims && unit.vtVeteran === undefined && !paid("vt-veteran")
      ? each("vtVeteran", "Vermont veteran with proof of service", "No")
      : [],
  "US-WI": ({ inputs, owner, senior, paid, ask }) => [
    owner &&
      !senior &&
      !inputs.wiLaunchClaims &&
      ask("wiHomesteadDisabled", "Wisconsin Schedule H disability", "No disability claim"),
    inputs.wiLaunchClaims &&
      paid("wi-homestead") &&
      ask("wiAdditionalHomesteadIncome", "Additional Wisconsin Schedule H receipts (USD)", none),
  ],
  "US-WV": ({ inputs, unit, senior, billed, paid, ask, each }) => [
    billed?.entered &&
      (senior || !inputs.wvLaunchClaims) &&
      inputs.wvSctcTax === undefined &&
      answer("wvSctcTax", "West Virginia SCTC-A tax (USD)", none),
    ...(inputs.wvLaunchClaims
      ? [
          ...each("wvDisabled", "West Virginia disability", "No", a => !outsideWorkingAgeCoverage(a)),
          ...unit.adults.map(
            (a, i) =>
              unit.adults.length === 1 &&
              a.wvSurvivor === undefined &&
              answer(`wvSurvivor-${i + 1}`, "West Virginia surviving spouse", "None"),
          ),
          paid("wv-homestead-excess-property-tax-credit") &&
            ask("wvHeptcOtherIncome", "West Virginia other household receipts (USD)", none),
        ]
      : []),
  ],
  "US-WY": ({ stated, unit }) =>
    unit.adults.map(
      (a, i) =>
        stated("wy-property-tax-refund").some(c => c.assumption?.includes("benefit repayments")) &&
        !!a.socialSecurityBenefits &&
        a.socialSecurityBenefits.nontaxable === undefined &&
        answer(
          `socialSecurityNontaxable-${i + 1}`,
          `Earner ${i + 1} nontaxable Social Security benefits (USD)`,
          "The rest of the benefits",
        ),
    ),
};

/** Payroll, local tax and credit lines state some assumptions themselves, with or without an income tax return. */
function fromLines(scenario: UsScenario, { tax }: HouseholdJurisdictionResult) {
  const answers: AssumedAnswer[] = [];
  for (const line of tax.lines) {
    if (!("assumption" in line) || !line.assumption) continue;
    const note = line.assumption;
    if (note.includes(ohioHistoryAssumption))
      answers.push(
        answer(
          "ohPriorLumpSumRetirementCredit",
          "Prior Ohio lump sum retirement credit",
          "No past claim",
          ohioHistoryAssumption,
        ),
      );
    if (line.jurisdiction === "US-MI" && line.category === "local-income")
      for (const [i, a] of scenario.filingUnit.adults.entries())
        if (a.annualQualifyingPension && !a.miCityQualifiedPension)
          answers.push(
            answer(
              `miCityQualifiedPension-${i + 1}`,
              `Earner ${i + 1} Michigan city pension classification`,
              "Tax-exempt",
              note,
            ),
          );
    const quarters = "assumedQuarters" in line ? line.assumedQuarters : undefined;
    if (line.id !== "or-workers-benefit-fund" && quarters === undefined) continue;
    for (const [, n] of note.matchAll(/earner (\d+)/g))
      answers.push(
        quarters === undefined
          ? answer(`orWbfHours-${n}`, `Earner ${n} Oregon WBF annual assessable hours`, "Full-time", note)
          : answer(`nmCoveredQuarters-${n}`, `Earner ${n} NM covered quarter-ends`, `${quarters} quarter-ends`, note),
      );
  }
  return answers;
}

/** Every usual answer behind this state's result, each with the box that changes it. */
export function assumedAnswers(
  scenario: UsScenario,
  result: HouseholdJurisdictionResult & { assumedAnswers?: readonly AssumedAnswer[] },
): AssumedAnswer[] {
  const answers: (AssumedAnswer | false | undefined)[] = [
    ...(result.assumedAnswers ?? []),
    ...fromLines(scenario, result),
  ];
  const { home, tenure, homeOverrides } = scenario;
  if (
    home === result.jurisdiction &&
    tenure === "owner" &&
    homeOverrides?.annualPropertyBill !== undefined &&
    homeOverrides.propertyReliefAlreadyIncluded === undefined
  )
    answers.push(
      answer("relief", "Property relief included in bill", result.inputs.propertyReliefAlreadyIncluded ? "Yes" : "No"),
    );
  // A return that still waits for an answer asks for it instead of assuming it.
  if (result.incomeTax.status === "complete") {
    const context = contextOf(scenario, result);
    const pension = examplePension[result.jurisdiction];
    // Arkansas and Mississippi never ask whether the plan is eligible.
    const eligible = result.jurisdiction === "US-AR" || result.jurisdiction === "US-MS";
    if (pension && (eligible || result.inputs.ordinaryPrivatePension))
      answers.push(...context.each(...pension, a => a.annualQualifyingPension));
    answers.push(...(stateRules[result.jurisdiction]?.(context) ?? []));
  }
  return answers.filter((a, i): a is AssumedAnswer => {
    return !!a && answers.findIndex(b => b && b.control === a.control) === i;
  });
}
