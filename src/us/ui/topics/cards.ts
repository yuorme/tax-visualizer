// Which card of the page each question sits on, in the words the visitor reads. The questions themselves, and what they
// write, come from fields.ts.
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { qualifyingPayments, type UsScenario } from "../../contracts/household.ts";
import type { TopicField } from "./fields.ts";
import type { Topic } from "./view.ts";

export const njRecoveryTip =
  "Check the return for each year you deducted property tax. If that deduction reduced your federal tax, enter the taxable part from IRS Publication 525. Stay NJ paid in 2026 relates to 2024.";

export const cardNames = ["household", "children", "home", "retirement", "spending", "deductions"] as const;
export type Card = (typeof cardNames)[number];

export const cards: Record<Card, { title: string; topics: readonly Topic[]; tip: string }> = {
  household: {
    title: "Household",
    topics: ["Household"],
    tip: "The estimate assumes that you live and work in one state all year, with one ordinary job for each person who works. It leaves out investment income and self-employment.",
  },
  children: {
    title: "Children and care",
    topics: ["Dependent care"],
    tip: "Children and other people you support can lower your tax. So can what you pay for their care while you work.",
  },
  home: {
    title: "Home",
    topics: ["Home", "Household"],
    tip: "The same home is priced in every state: its value at that state's usual property tax rate. Renters have no property tax of their own, but some states give them a credit.",
  },
  retirement: {
    title: "Retirement",
    topics: ["Retirement"],
    tip: "Pensions, IRA withdrawals and Social Security. States tax them very differently.",
  },
  spending: {
    title: "Spending and driving",
    topics: ["Household", "Driving"],
    tip: "These set your sales tax and gas tax. We fill in amounts that are usual for your pay and the size of your household.",
  },
  deductions: {
    title: "Deductions",
    topics: ["Retirement", "Household", "Home"],
    tip: "Amounts that can lower the income you pay tax on.",
  },
};

/** Where a visitor who opened an older link was working. */
export const cardOfTopic: Record<Topic, Card> = {
  Household: "household",
  Home: "home",
  Driving: "spending",
  Retirement: "retirement",
  "Dependent care": "children",
};

interface Wording {
  card: Card;
  label: string;
  tip?: string;
  /** What to call the choices, in place of the calculator's names for them. */
  choices?: Record<string, string>;
}

const upToZero = "We assume $0.";
/** The ordinary questions, in the order that each card shows them. `Your` becomes the person's. */
const ordinary: Record<string, Wording> = {
  tenure: {
    card: "home",
    label: "Own or rent",
    choices: { owner: "Own", renter: "Rent" },
  },
  homeValue: {
    card: "home",
    label: "Home value",
    tip: "We fill in the typical value in your state (US Census Bureau, 2025). It sets the property tax in every state. When a state uses a typical senior’s home instead, we say so here. Enter your own value to replace it.",
  },
  annualPropertyBill: {
    card: "home",
    label: "Property tax bill",
    tip: "We fill in your home's value times the usual rate in your state (US Census Bureau, 2025). Enter your own bill if you know it. It changes this state only. For a senior, enter the amount after any senior discount, because each state gives its own.",
  },
  monthlyQualifyingRent: {
    card: "home",
    label: "Rent",
    tip: "We fill in the typical rent in your state (US Census Bureau, 2025). Rent isn't a tax, but some states give renters a credit for it.",
  },
  annualQualifyingPension: {
    card: "retirement",
    label: "Your pension and IRAs",
    tip: "The taxable amount for the year from pensions, 401(k)s and IRAs. Leave out early withdrawals and Roth accounts.",
  },
  socialSecurityGross: {
    card: "retirement",
    label: "Your yearly Social Security",
    tip: "What you get in a year: your monthly benefit times 12, before Medicare premiums are taken off. The yearly statement from Social Security (SSA-1099) has it in Box 5.",
  },
  socialSecurityTaxable: {
    card: "retirement",
    label: "Taxed part of your Social Security",
    tip: "Only part of the benefit is taxed, and often none of it. The amount is on line 6b of your federal tax return (Form 1040). For a couple, split that line between you. Leave this blank to use the federal worksheet.",
  },
  annualTaxableSpending: {
    card: "spending",
    label: "Spending with sales tax",
    tip: "What you spend in a year on things that are charged sales tax, before the tax. We fill in the IRS's usual amount for your income and household. Rent doesn't count, and in most states neither do groceries.",
  },
  annualMiles: {
    card: "spending",
    label: "Miles driven",
    tip: "We fill in the average for one driver per adult in your state (Federal Highway Administration, 2024).",
  },
  litresPer100Km: {
    card: "spending",
    label: "Gas mileage",
    tip: "We fill in an average for cars and light trucks. Enter 0 if you don't buy gas.",
  },
  traditional401kAnnual: {
    card: "deductions",
    label: "Your 401(k) savings",
    tip: `What you put into a traditional 401(k) from your pay this year, before tax. ${upToZero}`,
  },
  premium: {
    card: "deductions",
    label: "Your health premiums",
    tip: "What comes out of your pay for health insurance at work, not your employer's share. We fill in the national average (KFF, 2026). It usually comes out before tax.",
  },
  annualMortgageInterest: {
    card: "deductions",
    label: "Mortgage interest",
    tip: `Interest you paid on your home loan this year. ${upToZero}`,
  },
  annualCharitableGifts: {
    card: "deductions",
    label: "Gifts to charity",
    tip: `Cash gifts to charities this year. ${upToZero}`,
  },
  annualUnreimbursedMedical: {
    card: "deductions",
    label: "Medical bills you paid",
    tip: `Medical and dental costs that insurance didn't cover. ${upToZero}`,
  },
};

const rareWording: Record<string, Partial<Wording>> = {
  combinedSalesPercent: { card: "spending", label: "Sales tax rate where you live" },
  gallons: { card: "spending", label: "Gas used" },
  countyEffectivePercentOfGross: {
    card: "home",
    label: "County income tax, as a share of pay",
    tip: "We fill in the average for people in your state. Your county's income tax for the year divided by your pay.",
  },
  paCityIncomeTaxPercentOfGross: { card: "home", label: "City income tax only, as a share of pay" },
  cityEffectivePercentOfGross: {
    card: "home",
    label: "City income tax, as a share of pay",
    tip: "We fill in the average for people in your state. Your city's income tax for the year divided by your pay.",
  },
  qualifyingRentMonths: { card: "home", label: "Months you paid rent" },
  subsidy: {
    card: "home",
    label: "Help with your rent",
    choices: { subsidized: "Yes, a housing subsidy", unsubsidized: "No subsidy" },
  },
  caRenterEligible: { card: "home", label: "Meets California's rules for the renter's credit" },
  roth401kAnnual: { card: "deductions", label: "Your Roth 401(k) savings" },
  payer: { card: "deductions", label: "Who pays the health premiums" },
  "premium-tier": { card: "deductions", label: "Health plan" },
  treatment: {
    card: "deductions",
    label: "How your premiums are paid",
    tip: "Most employers take premiums out of your pay before tax. If yours come out after tax, they don't lower your tax.",
    choices: { "Pre-tax (Section 125)": "Before tax", "After tax": "After tax" },
  },
  nmMedical: { card: "deductions", label: "New Mexico medical costs" },
  orMedical: { card: "deductions", label: "Your medical costs for Oregon" },
  orWbfHours: {
    label: "Your hours worked in the year (Oregon)",
    tip: "Oregon takes a very small part of your pay for each hour you work. Leave it blank for a full-time job all year. Otherwise count every hour you were paid to work, not holidays or sick days.",
  },
  orWbfMethod: {
    label: "How your Oregon hours are counted",
    tip: "Choose the weekly amount only if your employer doesn't track your hours and takes the same amount every week. Most people should leave this as it is.",
    choices: { "Enter annual hours": "By the hour", "untracked-flat": "The same amount every week" },
  },
  orSevereDisability: { label: "Your severe disability (Oregon)" },
  nmCoveredQuarters: {
    label: "Your quarters with a covered job (New Mexico)",
    tip: "New Mexico takes a small fee from your pay in each quarter that ends while you have a job. Most people with one job all year have 4.",
  },
  hiDisability: { label: "Your disability certificate (Hawaii)" },
  vaDisabilityIncome: { label: "Your disability pay (Virginia)" },
  wvDisabled: { label: "Your permanent disability (West Virginia)" },
  wvSurvivor: { label: "Surviving spouse (West Virginia)" },
  mnRenterDisabled: { label: "Renter with a disability (Minnesota)" },
  njTaxableRental: { label: "Your rental pays property tax (New Jersey)" },
  neReservation: { label: "Child care credit reserved for you (Nebraska)" },
  ohPriorLumpSumRetirementCredit: { label: "Earlier retirement credit for a lump sum (Ohio)" },
  ohPriorLumpSumDistributionCredit: { label: "Earlier senior credit for a lump sum (Ohio)" },
  socialSecurityNontaxable: {
    label: "Tax-free part of your Social Security",
    tip: "Box 5 of Form SSA-1099 less the taxable part. We work it out from the two amounts above. Change it only if you had to pay benefits back.",
  },
  azLotForm201: { label: "Property tax on a rented lot (Arizona)" },
  azPtcHouseholdIncome: { label: "Household income for the property tax credit (Arizona)" },
  azSharedHome: { label: "Someone else lives in your home (Arizona)" },
  caSeniorHead: { label: "Your past senior head of household credit (California)" },
  ctRenterGrant: { label: "Renter’s grant you received (Connecticut)" },
  eligibleGeneralPropertyTax: { label: "Property tax that counts for the refund (Kansas)" },
  deductiblePropertyTaxPaid: { label: "Deductible property tax paid (Kansas)" },
  gaRetirementDisability: { label: "Your retirement exclusion for disability (Georgia)" },
  ksRefundAdvance: { label: "Refund paid to you early (Kansas)" },
  hiAdultPresenceMonths: { label: "Your months in Hawaii" },
  hiPresenceMonths: { label: "months in Hawaii" },
  hiGestationPresence: { label: "in Hawaii before and after birth" },
  hiExemptPension: { label: "Your pension that isn’t taxed (Hawaii)" },
  idFoodMonths: { label: "Your months that count for the food credit (Idaho)" },
  householdIncomeLine13: { label: "Household income for the property tax rebate (Pennsylvania)" },
  qualifyingPropertyTaxPaid: { label: "Property tax that counts for the rebate (Pennsylvania)" },
  qualifyingRentPaid: { label: "Annual rent that counts for the rebate (Pennsylvania)" },
  supplementalCityResident: { label: "Live in Philadelphia, Pittsburgh or Scranton" },
  inLakeResidentialCreditClaimed: { label: "Property tax paid on a Lake County home (Indiana)" },
  kyExemptPension: { label: "Your pension that isn’t taxed (Kentucky)" },
  laExemptPension: { label: "Your pension that isn’t taxed (Louisiana)" },
  okExemptPension: { label: "Your pension that isn’t taxed (Oklahoma)" },
  maAdditionalIncome: { label: "Other income for the senior credit (Massachusetts)" },
  maAssessedValue: { label: "Assessed value of your home (Massachusetts)" },
  maEligiblePropertyTax: { label: "Property tax that counts for the senior credit (Massachusetts)" },
  maWaterSewer: { label: "Water and sewer bills (Massachusetts)" },
  mdPensionDisability: { label: "Either of you is totally disabled (Maryland)" },
  mdRtcEligible: { label: "Renter’s credit for a senior or disabled person (Maryland)" },
  mdRtcIncome: { label: "Household income last year (Maryland)" },
  mnDisabilityIncome: { label: "Disability pay in your wages (Minnesota)" },
  njDisabled: { label: "Your disability exemption (New Jersey)" },
  njPriorDisability: { label: "Your disability benefits last year (New Jersey)" },
  njPensionDisability: { label: "Your pension exclusion for disability (New Jersey)" },
  meDeferredTax: { label: "Property tax the state paid for you (Maine)" },
  meDisabledVeteran: { label: "Veteran with a 100% disability rating (Maine)" },
  miAdditionalPremiums: { label: "Other medical premiums you paid (Michigan)" },
  miHomesteadTaxableValueExcludingFarmland: { label: "Taxable value on your property tax bill (Michigan)" },
  miOtherReceipts: { label: "Other money your household received (Michigan)" },
  miSpecialExemption: { label: "Your disability exemption (Michigan)" },
  nePtcQualifiedPaid: { label: "Property tax paid to a community college (Nebraska)" },
  nhDp8Town: { label: "Your town (New Hampshire)" },
  nhDp8Assessment: { label: "Assessed value of your home (New Hampshire)" },
  nhDp8Share: { label: "Share of the home that you own and live in (New Hampshire)" },
  njPropertyPayments: { label: "Property tax relief you received (New Jersey)" },
  njTaxableRecovery: {
    label: "Taxed part of your property tax relief (New Jersey, Schedule 1 line 8z)",
    tip: njRecoveryTip,
  },
  njTaxablePension: { label: "Your pension that is taxed (New Jersey)" },
  njWorksheetH: { label: "Property tax that counts for the deduction (New Jersey)" },
  nmLotRent: { label: "Rent for the land under a mobile home (New Mexico)" },
  nmRebateCounty: { label: "Your county (New Mexico)" },
  nmPitRcRent: { label: "Annual rent for the senior rebate (New Mexico)" },
  nyRealPropertyValue: { label: "Value of all the property you own (New York)" },
  nyResidenceMonths: { label: "Months in the same home (New York)" },
  ohRetirementIncome: { label: "Your pension that counts for the retirement credit (Ohio)" },
  okOtherReceipts: { label: "Other money your household received (Oklahoma)" },
  "okReceived-federal": { label: "Federal earned income credit you received (Oklahoma)" },
  "okReceived-oklahoma": { label: "State earned income credit you received (Oklahoma)" },
  okSalesClaim: { label: "Sales tax credit (Oklahoma)" },
  okPropertyClaim: { label: "Property tax refund (Oklahoma)" },
  okSalesResident: { label: "lived in Oklahoma all year" },
  orRetirementHouseholdIncome: { label: "Household income for the retirement credit (Oregon)" },
  riAdditionalIncome: { label: "Other income in your household (Rhode Island)" },
  riAdditionalMember: { label: "Someone else lives with you (Rhode Island)" },
  riEligibleTax: { label: "Property tax that counts for the credit (Rhode Island)" },
  riLandRent: { label: "Rent for the land under your home (Rhode Island)" },
  riPropertyClaim: { label: "Property tax credit (Rhode Island)" },
  vtVeteran: { label: "Your military service, with proof (Vermont)" },
  wiAdditionalHomesteadIncome: { label: "Other income in your household (Wisconsin)" },
  wiPropertyTaxPaid: { label: "Property tax you paid during the year (Wisconsin)" },
  wvHeptcOtherIncome: { label: "Other money your household received (West Virginia)" },
  wvSctcTax: { label: "Property tax that counts for the senior credit (West Virginia)" },
};

export const baseOf = (id: string) => id.replace(/(?:-\d+)+$/, "");
const personIn = (id: string) => Number(/-(\d+)(?:-\d+)*$/.exec(id)?.[1] ?? 0);
const isPensionKind = (base: string) => /^[a-z]{2}Pension$/.test(base);
/** The property tax bill for the same home in another state. */
export const billElsewhere = (id: string) => /^([a-z]{2})ComparisonPropertyBill$/.exec(id)?.[1].toUpperCase();

/** A qualifying payment is finished with the bill for its own state. */
export function paymentBill(id: string, home: UsScenario["home"]) {
  const payment = qualifyingPayments.find(p => p.key === id);
  if (payment) return boxesFor("annualPropertyBill", payment.state, home)[0];
}

/** The card, and whether the question is an ordinary one. Everything else is folded away. */
export function placeOf(
  topic: Topic,
  id: string,
  renter: boolean,
  home?: UsScenario["home"],
): { card: Card; order: number } {
  const bill = home && paymentBill(id, home);
  if (bill || billElsewhere(id)) {
    const at = Object.keys(ordinary).indexOf("annualPropertyBill");
    // Home bill, home payment, comparison bill, comparison payment.
    const parent = bill === "annualPropertyBill" ? at : at + 0.5;
    return { card: "home", order: bill ? parent + 0.25 : parent };
  }
  const base = baseOf(id);
  if (base === "orWfhdcHouseholdMember") return { card: "children", order: 0 };
  const order = Object.keys(ordinary).indexOf(base);
  // An owner is only asked for the rent of the land under a mobile home.
  const common = order >= 0 && !(base === "monthlyQualifyingRent" && !renter);
  const card =
    ordinary[base]?.card ?? rareWording[base]?.card ?? (isPensionKind(base) ? "retirement" : cardOfTopic[topic]);
  return { card, order: common ? order : isPensionKind(base) ? Object.keys(ordinary).length : -1 };
}

const stateCodes = new Map(Object.entries(jurisdictionNames).map(([id, name]) => [id.slice(3), name]));
const whose = (n: number) => (n === 2 ? "Your spouse’s" : "Your");
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Name the people as the page does, and the states in full. */
export function plainNames(text: string) {
  return text
    .replace(/\b(?:earner|Earner) 1\b(?! and)/g, "you")
    .replace(/\b(?:earner|Earner) 2\b/g, "your spouse")
    .replace(/\bDependent (\d)/g, "Child $1")
    .replace(/\b([A-Z]{2})\b(?= |-[a-z])/g, code => (code === "DC" ? code : (stateCodes.get(code) ?? code)));
}

export function localOverride(id: string, home: UsScenario["home"]) {
  if (id === "countyEffectivePercentOfGross") return home === "US-IN" || home === "US-IA";
  return id === "cityEffectivePercentOfGross" && ["US-MI", "US-IA", "US-PA", "US-MO"].includes(home);
}

/** A question's label. `calculator` is the one that fields.ts gives it. */
export function labelOf(id: string, calculator: string, joint: boolean, home: UsScenario["home"]) {
  const base = baseOf(id);
  if (localOverride(id, home))
    return `${id.startsWith("city") ? "City" : "County"} income tax override (% of gross pay)`;
  // The recipient comes from the question. Some ids also carry a statement number or no person number at all.
  const n = Number(/^(?:Earner|Dependent) (\d+)\b/.exec(calculator)?.[1] ?? personIn(id));
  if (isPensionKind(base)) {
    const state = stateCodes.get(base.slice(0, 2).toUpperCase()) ?? "";
    return `Kind of pension for ${state}${joint ? (n === 2 ? " (your spouse)" : " (you)") : ""}`;
  }
  const bill = billElsewhere(id) ?? (id === "annualPropertyBill" && home.slice(3));
  if (bill) return `Property tax bill in ${stateCodes.get(bill)}`;
  // An owner's box for rent is about something else in each of these states.
  if (/mobile-home pad/.test(calculator)) return "Rent for the land under a mobile home (California)";
  if (/rent before purchase/.test(calculator)) return "Monthly rent before you bought your home (Hawaii)";
  if (base === "monthlyQualifyingRent" && calculator === "Monthly gross rent (USD)") return "Gross rent";
  const known = (ordinary[base] ?? rareWording[base])?.label;
  if (known && /^Dependent \d/.test(calculator)) return `Child ${n}: ${known.replace(/^Your /, "")}`;
  if (known && joint && n && /^Earner /.test(calculator) && !/\byour\b/i.test(known))
    return `${n === 2 ? "Your spouse" : "You"}: ${known}`;
  if (known)
    return known.replace(/\b(Y|y)our\b/, (_, y) => (n === 2 ? (y === "Y" ? whose(2) : "your spouse’s") : `${y}our`));
  const person = /^(?:Earner|Dependent) \d(?: · | )/.exec(calculator);
  const rest = calculator.replace(/\s*\((?:USD|US mpg|%|miles)\)/g, "").slice(person?.[0].length ?? 0);
  const who = !person
    ? ""
    : person[0].startsWith("D")
      ? `Child ${n}: `
      : joint
        ? n === 2
          ? "Your spouse: "
          : "You: "
        : "";
  return who + sentence(plainNames(person ? sentence(rest) : rest));
}

export function tipOf({ id, hint, resolved }: TopicField, home: UsScenario["home"]) {
  const base = baseOf(id);
  const known = ordinary[base]?.tip ?? rareWording[base]?.tip;
  if (resolved === null && localOverride(id, home))
    return "Leave blank to keep the estimate. Enter a percentage to replace it.";
  if (base === "premium" && hint) {
    const detail = plain(
      hint.replace("annual health premium field under Household → Advanced", "health premium box under Deductions"),
    );
    return [known, detail].filter(Boolean).join(" ");
  }
  // Keep the state-specific bill, credit and rent examples with the assumption they explain.
  if (hint && /^(annualPropertyBill|monthlyQualifyingRent|nePtcQualifiedPaid|relief)$/.test(base))
    return [known, hint].filter(Boolean).join(" ");
  if (known) {
    const detail = plainNames(plain((hint ?? "").split(/(?:^|\s)Estimated\. /)[0]));
    if (base === "homeValue" && detail) return detail;
    if (detail && /^(?:county|city)EffectivePercentOfGross$/.test(base)) return `${detail} ${known}`;
    return detail &&
      /^(orWbfHours|orWbfMethod|countyEffectivePercentOfGross|cityEffectivePercentOfGross|premium|socialSecurity|annualQualifyingPension)/.test(
        base,
      )
      ? `${known} ${detail}`
      : known;
  }
  if (billElsewhere(id))
    return `We fill in the same home's value times the usual rate there (US Census Bureau, 2025). Enter a bill if you know it. ${plainNames(plain(hint ?? ""))}`;
  if (isPensionKind(base))
    return "Some states don't tax military, railroad or government pensions. Leave it unanswered if your pension is a mix.";
  // After "Estimated" the hint names the calculator's own sources and how they were combined. What is assumed stands in
  // the box already.
  const own = (hint ?? "").replace(/^.*? assumed\. Change “[^”]*” under [^.]*\.\s*/, "");
  const help = plain(own.split(/(?:^|\s)Estimated\. /)[0]);
  return plainNames(help) || (hint ? "We fill in a published average. Enter your own amount if you know it." : "");
}

export function choiceOf(id: string, text: string, value = text) {
  const base = baseOf(id);
  const choices = (ordinary[base] ?? rareWording[base])?.choices;
  return choices?.[value] ?? choices?.[text] ?? sentence(plainNames(text));
}

const internal = /https?:|#\d|\bp\d+-|[a-z]{2,}[A-Z][a-z]|\w\.\w+[A-Z]|materiality|launch|pinned|packet/;
/** A reason without its issue numbers, links and the calculator's own names. Sentences that are only about those go. */
export function plain(text: string) {
  return text
    .replace(/\s*Launch example.*$/s, "")
    .replace(/\s*\((?:https?:\S+|#\d+)\)/g, "")
    .replace(/\s*(?:See )?https?:\S+?(?=\.?(?:\s|$))\.?/g, "")
    .replace(/\s*(?:→|->) (?:Advanced|Basic)/g, "")
    .replace(/home jurisdiction/g, "home state")
    .split(/(?<=[.!?])\s+/)
    .filter(part => part && !internal.test(part))
    .join(" ")
    .trim();
}

/** The calculator's words for an answer that nobody gave. */
const assumedValues: Record<string, string> = {
  None: "Neither",
  "Fully employer-funded and exempt": "All of it",
  "Full taxable pension": "All of it",
  "Federal taxable amount": "The same as for federal tax",
  "Taxable wages and non-railroad pensions only": "Pay and pensions",
  "Wages, pensions and half of net benefits": "Pay, pensions and half of Social Security",
  "Federal adjusted gross income less taxable benefits": "Your income without Social Security",
  "Ordinary claim": "You qualify",
  "Qualifying owner": "You qualify",
  "Eligible home, use age test": "You qualify by age",
  "Full bill plus qualifying land rent equivalent": "The whole bill",
  "Residence requirement met": "Long enough to qualify",
  "Shared home value only": "Only your home",
  "Example ANCHOR, Senior Freeze and Stay NJ payments": "Typical amounts",
  "Statewide average": "State average",
  "Full year": "All year",
  "No past claim": "No",
  "No prior rental": "No",
  "No pad rent": "$0",
  "No prior rent": "$0",
  "No reservation ($0)": "$0",
};
function plainValue(effective: string) {
  const [, bill] = /^\$([\d,.]+) (?:from the home bill|eligible)$/.exec(effective) ?? [];
  if (!bill) return assumedValues[effective] ?? effective;
  return `$${Math.round(Number(bill.replaceAll(",", ""))).toLocaleString("en-US")}, the whole bill`;
}
/** Answers that this page has no box for, by the calculator's name for them. */
const notAsked: Record<string, [label: string, value?: string]> = {
  "Alaska municipal senior sales relief": ["Senior sales tax card or rebate", "No"],
  "Colorado property, rent, heat and disability claims": [
    "Property tax, rent, heat and disability payments (last year’s income was too high)",
    "No",
  ],
  "Kansas base-year history": ["Kansas example’s earlier appraisal and bill (personal history can’t be entered)"],
  "Minnesota example’s M1PR history": ["Minnesota property tax refund (prior return can’t be entered)"],
  "Michigan home heating claims": ["Home heating credit", "No"],
  "Missouri property credit income adjustments": ["Other income for the property tax credit", "$0"],
  "Montana Schedule 2EC refund history": ["Credits paid back to you last year", "$0"],
  "South Dakota sales and property refunds": ["Sales and property tax refunds (last year’s income was too high)", "No"],
  "Utah prior rental refund": ["Renter’s refund for last year", "No"],
};
/** Answers that only the home state has a box for. A comparison names them without one. */
const homeOnly: Record<string, string> = {
  "Indiana tax paid on a Lake County home": "inLakeResidentialCreditClaimed",
  "Kansas general property tax (USD)": "eligibleGeneralPropertyTax",
  "Kansas refund advance (USD)": "ksRefundAdvance",
  "Michigan homestead taxable value (USD)": "miHomesteadTaxableValueExcludingFarmland",
  "Qualifying community college property tax paid (USD)": "nePtcQualifiedPaid",
  "West Virginia SCTC-A tax (USD)": "wvSctcTax",
  "Wisconsin property tax paid during the year (USD)": "wiPropertyTaxPaid",
};

/** An answer that a total takes for granted, in the page's words. `where` says what has to change before it has a box. */
export function assumedAnswer(
  {
    control,
    label,
    effective,
    reliefChoice,
  }: { control: string; label: string; effective: string; reliefChoice?: "Yes" | "No" },
  state: UsScenario["home"],
  joint: boolean,
  home: UsScenario["home"],
): { label: string; value: string; where?: "home" | "nowhere" } {
  const value = reliefChoice ? `${effective} (select ${reliefChoice} before separate payments)` : plainValue(effective);
  if (control) return { label: labelOf(control, label, joint, home), value };
  const homeBox = homeOnly[label.replace(/ in a comparison$/, "")];
  if (homeBox) return { label: labelOf(homeBox, label, joint, home), value, where: "home" };
  const [, person] = /^Earner (\d) special pension types$/.exec(label) ?? [];
  const pension = `${state.slice(3).toLowerCase()}Pension-${person}`;
  if (person) return { label: labelOf(pension, label, joint, home), value, where: "nowhere" };
  const [text, says] = notAsked[label] ?? [plainNames(plain(label))];
  return { label: text, value: says ?? value, where: "nowhere" };
}

/** What a state still needs, for the ones that visitors meet most. */
const needs: Record<string, string> = {
  orWfhdcHouseholdMember: "to know which children count in your household for the care credit",
  annualPropertyBill: "your property tax bill there, after any discount for homeowners or seniors",
  iaRentReceipts: "details of an earlier rent refund, which this page can’t ask about yet",
  utRenterRefund: "details of an earlier renter refund, which this page can’t ask about yet",
  nePtcQualifiedPaid: "the property tax you paid to a community college",
  "me-child-dependent-care": "how much of your care was with a top-rated provider",
  laCertifiedCareStars: "the quality rating of your child care",
  "nm-child-day-care": "the days and fees of your child care",
  dcChildCare: "your child’s birth month and care details",
  meDisabledVeteran: "whether you are a disabled veteran",
  permanentlyDisabledUnableToWork: "whether anyone is permanently disabled",
  hiAdultPresenceMonths: "how many months you spent in the state",
  inPension: "what kind of pension you have",
  annualQualifyingRent: "your full rent for the year",
  "socialSecurityBenefits.nontaxable": "the tax-free part of your Social Security",
  annualQualifyingPension: "what kind of pension you have",
  miCityQualifiedPension: "how your city taxes your pension",
  "nmPitRc.pensionBasis": "how much of your pension isn’t taxed",
  "nmPitRc.additionalHouseholdIncome": "any other income in your household",
  akSeniorSalesTax: "your city’s sales tax relief for seniors",
  coPropertyRentHeat: "last year’s income and housing costs",
  coDisabilityAssistance: "any disability benefits you get",
  "ksHomestead.refundAdvance": "any refund you were paid early",
  "ksHomestead.federalEitcReceived": "the federal earned income credit you received",
  ksPropertyClaim: "details of a property tax refund for seniors",
  mtRefundsReceived: "the credits paid back to you last year",
  "nh-low-moderate-property-relief": "your town and your home’s assessed value",
  sdSeniorSalesTaxRefund: "details of a tax refund for seniors",
  moPtcEligible: "whether anyone gets disability, veteran or survivor benefits",
  okEitcReceived: "the earned income credits you received",
  okSalesClaim: "whether you qualify for a sales tax credit",
  arkansasHomeMaintenance: "whether you pay over half the cost of your home",
  headOfFamilyMaintenance: "whether you pay over half the cost of your home",
  njSpecialExclusion: "whether you qualify for a special pension exclusion",
  mdRtcIncome: "your household’s income last year",
  maTaxableRental: "whether your rental pays property tax",
  riEligibleRent: "the rent that counts for the credit",
  riPropertyClaim: "whether you qualify for a property tax credit",
  riAdditionalMember: "whether someone else lives with you",
  azSharedHome: "whether someone else lives with you",
  vtVeteran: "whether you served in the military",
  housingSubsidyStatus: "whether you get help with your rent",
};
export function needOf(path: string, reason: string) {
  const name = path.split(".").at(-1) ?? path;
  const known = needs[path] ?? needs[name];
  if (known) return known;
  if (/^[a-z]{2}Pension/.test(name)) return "what kind of pension you have";
  // Otherwise what its box is called, if it has one.
  const label = rareWording[name]?.label?.replace(/ \([^)]*\)$/, "");
  if (label) return label.charAt(0).toLowerCase() + label.slice(1);
  const text = plainNames(plain(reason)).replace(/\.$/, "");
  if (!text) return "one more answer";
  const need = text.charAt(0).toLowerCase() + text.slice(1);
  return /^(?:enter|choose|confirm|select|check|answer|review)\b/.test(need) ? `you to ${need}` : need;
}

/** The box that answers what a state needs. The home and the compared state can have boxes of their own. */
export function boxesFor(path: string, state: UsScenario["home"], home: UsScenario["home"]) {
  const code = state.slice(3).toLowerCase();
  const [, person] = /^(?:adult|dependent)-(\d+)\./.exec(path) ?? [];
  const name = path.split(".").at(-1) ?? path;
  const aliases: Record<string, string> = {
    housingSubsidyStatus: "subsidy",
    annualQualifyingRent: "monthlyQualifyingRent",
    "me-child-dependent-care": "meStar5",
    "nh-low-moderate-property-relief": "nhDp8Town",
    "nm-child-day-care": "nmCareClaim",
  };
  if (name === "annualPropertyBill") return state === home ? [name] : [`${code}ComparisonPropertyBill`];
  return [person ? `${name}-${person}` : name, aliases[name] ?? name];
}
