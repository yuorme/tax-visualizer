import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { number } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { dependentQuestions } from "./dependent-answers.ts";

type Adult = FilingUnit["adults"][number];
type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

export interface AssumedAnswer {
  control: string;
  label: string;
  effective: string;
  note: string;
}

function disclosure(control: string, label: string, effective: string, topic: string): AssumedAnswer {
  return { control, label, effective, note: `${effective} assumed. Change “${label}” under ${topic}.` };
}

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
    // Leave Schedule M open unless another answer or age already accounts for the payment.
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

/** Retry only a blocked column. Each pass fills a new blank, including a second
 * question exposed by the first (WV). Never change the saved or shared unit. */
export function withUsualAnswers(
  scenario: UsScenario,
  data: JurisdictionData,
  price: (s: UsScenario) => Result,
): Result {
  let result = price(scenario);
  const answers: AssumedAnswer[] = [];
  while (result.incomeTax.status === "incomplete") {
    const { gaps } = result.incomeTax;
    const before = answers.length;
    for (const q of questions) {
      if (q.state !== result.jurisdiction || !gaps.some(g => g.path === q.path)) continue;
      const filingUnit = q.supply(scenario, answers, data);
      scenario = { ...scenario, filingUnit };
    }
    if (answers.length === before) break;
    result = price(scenario);
  }
  if (!answers.length) return result;
  const line = result.tax.lines.find(l => l.id === "state-income");
  if (line && line.amount !== undefined) {
    line.status = "estimated";
    line.assumption = [line.assumption, ...answers.map(a => a.note)].filter(Boolean).join(" ");
  }
  return { ...result, assumedAnswers: answers };
}
