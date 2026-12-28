// The results beside the chart: both totals, what they rest on, and where the tax goes. Every amount is the
// calculator's own. Nothing here prices a tax.
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { displayEfficiency } from "../../../ui/driving-units.ts";
import type { UsScenario } from "../../contracts/household.ts";
import type { Evidence, Jurisdiction, ResolvedInput } from "../../contracts/values.ts";
import { familyLimits } from "../../engine/household/blank-answers.ts";
import { taxTypes, usd, whole, whyNone } from "../regions/chart.ts";
import { assumedAnswer, labelOf, localOverride, needOf, njRecoveryTip, plain } from "../topics/cards.ts";
import type { HalfBenefits } from "../topics/editor.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import { evidenceText } from "../topics/evidence.ts";
import { creditAssumption, incomeLimit } from "./credits.ts";
import type { WageEstimate } from "./estimate.ts";

const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
type Column = Extract<WageEstimate, { status: "available" }>;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function link(text: string, run: () => void) {
  const button = element("button", text, "linkbtn");
  button.type = "button";
  button.onclick = run;
  return button;
}

export interface Results {
  estimate: TopicEstimate;
  scenario: UsScenario;
  away?: Jurisdiction;
  /** Controls that still hold what the page started with. */
  defaults: ReadonlySet<string>;
}
/** Open the card that a box is on, and go to the box. */
type GoTo = (id: string) => void;

const stateIn = ({ estimate }: Results, code?: Jurisdiction) => estimate.states.find(s => s.jurisdiction === code);

/** What the calculator says about the home it assumed for an owner without a bill. */
const homeNote = (column: WageEstimate) =>
  column.status === "available" ? column.assumedAnswers.find(answer => answer.billKind) : undefined;
/** A typical senior's home differs from state to state, so it takes the place of the same home in each. */
export const seniorHome = (column: WageEstimate) =>
  homeNote(column)?.billKind === "senior" ||
  (column.status === "available" && column.inputs.ksExampleValue !== undefined);

function kansasValue({ home, destination }: Results["estimate"]) {
  return (
    (home.status === "available" ? home.inputs.ksExampleValue : undefined) ??
    (destination.status === "available" ? destination.inputs.ksExampleValue : undefined)
  );
}

function typicalStates({ estimate, scenario, away }: Results) {
  return [
    seniorHome(estimate.home) && jurisdictionNames[scenario.home],
    away && seniorHome(estimate.destination) && jurisdictionNames[away],
  ]
    .filter((name): name is string => !!name)
    .join(" and ");
}

/** The home that the totals are for, and the way to the visitor's own. The pay is right above. */
export function showBasis(results: Results, example: boolean, change: () => void) {
  const { estimate, scenario, away } = results;
  const states = typicalStates(results);
  const { homeValue, monthlyQualifyingRent: rent } = estimate.quantities;
  const renter = scenario.tenure === "renter";
  const ks = kansasValue(estimate);
  const amount = renter ? rent : homeValue;
  const home = `${amount.status === "available" ? `${usd(amount.value)} ` : ""}${renter ? "rent" : "home"}`;
  $("us-title").textContent = `Tax across the US, ${scenario.year}`;
  $("us-basis").replaceChildren(
    ks !== undefined
      ? `Kansas example ${usd(ks)}. Other states use the ${home} unless marked as examples. `
      : states
        ? `Typical senior’s home in ${states}. `
        : `Same ${home} in ${away ? "both states" : "every state"}. `,
    link(example ? "Make it yours" : "Change it", change),
  );
}

/** The lowest total, with how many states it was picked from. */
export function showLowest({ estimate, scenario, away }: Results, compare: (state: Jurisdiction) => void) {
  const root = $("us-lowest");
  const done = estimate.states.filter(state => state.status === "complete");
  const [first, ...others] = done;
  root.replaceChildren();
  if (!first) return;
  const lowest = others.reduce((low, state) => (state.netTax < low.netTax ? state : low), first);
  const code = lowest.jurisdiction;
  const answer = `${jurisdictionNames[code]}, ${usd(lowest.netTax)}`;
  root.append(
    `Lowest of ${done.length} totals: `,
    code === scenario.home || code === away ? element("b", answer) : link(answer, () => compare(code)),
  );
}

/** Social Security that was entered without the other half that the calculator needs. */
export function showHalfBenefits(benefits: HalfBenefits, { filingUnit }: UsScenario, go: GoTo) {
  const lines = filingUnit.adults.flatMap(({ id }, i) => {
    const half = benefits[id];
    if (!half) return [];
    const whose = i ? "Your spouse’s" : "Your";
    const line = element("p", undefined, "us-half");
    line.append(
      element("b", `${whose} Social Security isn’t counted yet.`),
      half.gross
        ? ` The totals leave out the ${usd(Number(half.gross))}. To count it we need the part that is taxed: line 6b of your federal return. `
        : ` Enter the yearly benefit to count the ${usd(Number(half.taxable))} taxable amount. `,
      link("Enter it", () => go(`us-topic-socialSecurity${half.gross ? "Taxable" : "Gross"}-${i + 1}`)),
    );
    return [line];
  });
  for (const old of document.querySelectorAll("#us-needs .us-half")) old.remove();
  $("us-needs").prepend(...lines);
  return lines.length > 0;
}

/** `find` gives the box that answers a question, if this page has one. */
export function showTotals(
  results: Results,
  find: (path: string, state: Jurisdiction) => string | undefined,
  go: GoTo,
) {
  const { scenario, away } = results;
  const pair = [
    { state: stateIn(results, scenario.home), total: $("us-home-total") },
    { state: stateIn(results, away), total: $("us-away-total") },
  ];
  const needs = $("us-needs");
  needs.replaceChildren();
  for (const { state, total } of pair) {
    total.textContent = !state ? "—" : state.status === "complete" ? usd(state.netTax) : "No total yet";
    total.classList.toggle("is-none", state?.status !== "complete");
    if (!state || state.status === "complete") continue;
    const line = element("p");
    const boxes = state.questions.flatMap(q => {
      const id = find(q.path, state.jurisdiction);
      return id ? [{ id, need: needOf(q.path, q.reason) }] : [];
    });
    if (state.status === "blank" && boxes.length) {
      const questions = [...new Set(boxes.map(box => box.need))].slice(0, 3);
      line.append(
        `${jurisdictionNames[state.jurisdiction]} needs ${new Intl.ListFormat("en-US").format(questions)}. `,
        link("Answer it", () => go(boxes[0].id)),
      );
    } else line.append(whyNone(state));
    needs.append(line);
  }
  const [home, other] = pair.map(({ state }) => (state?.status === "complete" ? state : undefined));
  const line = $("us-difference");
  line.replaceChildren();
  if (!away) line.textContent = "Tap any state to compare it.";
  if (!home || !other) return "";
  const difference = whole(other.netTax) - whole(home.netTax);
  const [here, there] = [jurisdictionNames[home.jurisdiction], jurisdictionNames[other.jurisdiction]];
  if (Math.abs(difference) < 1) {
    line.textContent = `${there} and ${here} come out the same.`;
    return "Same";
  }
  const less = difference < 0;
  line.append(
    `${there} is `,
    element("b", `${usd(Math.abs(difference))} a year ${less ? "less" : "more"}`, less ? "us-less" : "us-more"),
    ` than ${here}.`,
  );
  return `${usd(Math.abs(difference))} ${less ? "less" : "more"}`;
}

interface Assumed {
  id: string;
  label: string;
  value: string;
  /** More about it, under its line. */
  note?: string;
  tip?: string;
  /** Why it has no box: it needs its state as home or the property tax bill first, or nothing on this page asks it. */
  where?: "home" | "bill" | "payments" | "nowhere";
  disability?: { person: 1 | 2; text: string };
}

/** The calculator's own list, by the box that changes each one. */
function typicalAmounts(results: Results, name: (id: string) => string) {
  const { estimate, scenario, defaults } = results;
  const q = estimate.quantities;
  const list: Assumed[] = [];
  const zero: Assumed[] = [];
  function add(id: string, input: ResolvedInput | undefined, unit = "") {
    if (input?.status !== "available" || input.origin !== "Default") return;
    const value =
      input.unit === "L/100km"
        ? `${Math.round(displayEfficiency(input.value, "us"))} mpg`
        : input.unit === "miles/year"
          ? `${Math.round(input.value).toLocaleString("en-US")} miles a year`
          : `${usd(input.value)}${unit}`;
    (input.value ? list : zero).push({ id: `us-topic-${id}`, label: name(id), value });
  }
  if (defaults.has("tenure"))
    list.push({ id: "us-topic-tenure", label: "Own or rent", value: scenario.tenure === "renter" ? "Rent" : "Own" });
  if (scenario.tenure === "owner") {
    add("homeValue", q.homeValue);
    const states = typicalStates(results);
    const line = list.at(-1);
    const ks = kansasValue(estimate);
    if (line?.id === "us-topic-homeValue") {
      if (ks !== undefined) line.value = `${usd(ks)} in Kansas, ${line.value} for comparison`;
      else if (states) line.value = `Typical in ${states}`;
    }
  } else {
    add("monthlyQualifyingRent", q.monthlyQualifyingRent, " a month");
    const months = q.qualifyingRentMonths;
    if (months.status === "available" && months.origin === "Default")
      list.push({
        id: "us-topic-qualifyingRentMonths",
        label: name("qualifyingRentMonths"),
        value: String(months.value),
      });
  }
  add("annualTaxableSpending", q.annualTaxableSpending, " a year");
  add("annualMiles", q.annualMiles);
  add("litresPer100Km", q.litresPer100Km);
  if (q.workers.status === "complete")
    for (const [i, worker] of q.workers.value.entries()) {
      add(`premium-${i + 1}`, worker.healthPremium, " a year");
      if (scenario.filingUnit.adults[i].grossAnnualWages) {
        add(`traditional401kAnnual-${i + 1}`, worker.traditional401k);
        add(`roth401kAnnual-${i + 1}`, worker.roth401k);
      }
    }
  if (scenario.tenure === "owner") add("annualMortgageInterest", q.annualMortgageInterest);
  add("annualCharitableGifts", q.annualCharitableGifts);
  add("annualUnreimbursedMedical", q.annualUnreimbursedMedical);
  return { list, zero };
}

/** The bill that a state's total uses until the visitor enters one. */
function propertyBill(column: WageEstimate, { tenure }: UsScenario, id: string | undefined): Assumed[] {
  if (tenure !== "owner" || column.status !== "available") return [];
  const bill = column.inputs.annualOwnerTax;
  const assumed = homeNote(column);
  if (bill.status !== "available" || (bill.origin !== "Default" && !assumed)) return [];
  return [
    {
      id: id ?? "",
      label: "Property tax bill",
      value: `${usd(bill.value)} a year`,
      ...(assumed?.billKind === "scaled" && { note: assumed.effective }),
      ...(assumed?.billKind === "ordinary" && { note: "A typical bill, without a senior discount." }),
      ...(!id && { where: "home" }),
    },
  ];
}

/** What one state's total takes for granted because nobody has answered. Its property tax bill is listed apart. */
function stateAnswers(
  column: WageEstimate,
  state: Jurisdiction,
  scenario: UsScenario,
  names: ReadonlyMap<string, string>,
): Assumed[] {
  if (column.status !== "available") return [];
  const joint = scenario.filingUnit.adults.length > 1;
  const answers: Assumed[] = [];
  for (const answer of column.assumedAnswers) {
    if (answer.billKind) continue;
    // Gross rent is shared. Only Maine's utility allowance remains assumed
    // when the visitor has entered that rent.
    if (answer.rentUtilities) {
      answers.push({
        id: "",
        label: "Utilities included in rent",
        value: answer.rentUtilities,
        note: "You can’t change this percentage here.",
      });
      continue;
    }
    // On a confirmed gross bill the calculator still estimates the additional
    // credit. Keep its amount below the list, without asking about relief again.
    if (
      answer.control === "relief" &&
      state === scenario.home &&
      scenario.homeOverrides?.propertyReliefAlreadyIncluded !== undefined
    )
      continue;
    const id =
      answer.control &&
      (answer.control.startsWith("dependent-income-") ? `us-${answer.control}` : `us-topic-${answer.control}`);
    const { blank } = answer;
    if (blank && !answer.reliefChoice) {
      if ("share" in blank) {
        answers.push({ id: "", label: blank.text, value: blank.display, note: blank.limitation });
        continue;
      }
      const away = blank.homeOnly && state !== scenario.home;
      const who = joint && blank.person ? (blank.person === 1 ? "You · " : "Your spouse · ") : "";
      answers.push({
        id,
        label: who + blank.text,
        value: blank.display,
        disability: blank.disability && blank.person ? { person: blank.person, text: blank.disability } : undefined,
        where: away ? "home" : names.has(id) ? undefined : "bill",
        note: answer.paymentDetail,
      });
      continue;
    }
    const { label, value, where } = assumedAnswer(answer, state, joint, scenario.home);
    // Keep separate links even when both adults have the same answer.
    // Some boxes only appear once the bill they go with has been entered.
    if (answer.control === "njTaxableRecovery") {
      answers.push({
        id,
        where: names.has(id) ? undefined : "payments",
        label: "Schedule 1 line 8z",
        value: `${value} of your NJ property tax relief is assumed taxable.`,
        tip: njRecoveryTip,
      });
    } else answers.push({ id, label, value, where: where ?? (names.has(id) ? undefined : "bill") });
  }
  if (column.ohioHistory)
    answers.push({
      id: "us-topic-ohPriorLumpSumRetirementCredit",
      label: names.get("us-topic-ohPriorLumpSumRetirementCredit") ?? "Earlier credit for a lump-sum pension",
      value: "No",
    });
  /** One answer for each person that the calculator's note is about. */
  const each = (earners: string, id: string, label: string, value: string) => {
    for (const i of scenario.filingUnit.adults.keys())
      if (earners.includes(`earner ${i + 1}`))
        answers.push({
          id: `us-topic-${id}-${i + 1}`,
          label: joint ? `${i ? "Your spouse" : "You"} · ${label}` : label,
          value,
        });
  };
  if (column.wbf) each(column.wbf.earners, "orWbfHours", "Hours worked in the year", "Full time");
  for (const { label, input } of column.assumptions)
    if (/^NM covered/.test(label) && input.status === "available")
      each(label, "nmCoveredQuarters", "Quarters with a covered job", String(input.value));
  // Until a pension type is chosen, one link opens both follow-up questions.
  if (state === "US-NY") {
    for (const i of scenario.filingUnit.adults.keys()) {
      const pension = answers.find(a => a.id === `us-topic-nyPension-${i + 1}`);
      if (!pension) continue;
      pension.label = joint ? (i ? "Spouse’s pension" : "Your pension") : "Pension";
      for (const [key, text] of [
        ["nyAfterBirthday", "after qualifying birthday"],
        ["nyDisabilityPay", "disability pay"],
      ]) {
        const index = answers.findIndex(a => a.id === `us-topic-${key}-${i + 1}` && !names.has(a.id));
        if (index < 0) continue;
        const [detail] = answers.splice(index, 1);
        const amount = detail.value.split(" (")[0];
        pension.value += key === "nyAfterBirthday" ? `, ${amount} ${text}` : `, ${text} ${amount}`;
      }
    }
  }
  return answers;
}

/** `names` holds what the page calls each question. One that isn't there can't be changed from the list. */
export function showAssumed(
  results: Results,
  names: ReadonlyMap<string, string>,
  find: (path: string, state: Jurisdiction) => string | undefined,
  go: GoTo,
) {
  const { estimate, scenario, away, defaults } = results;
  const root = $<HTMLDetailsElement>("us-assumed");
  const joint = scenario.filingUnit.adults.length > 1;
  const nameOf = (id: string) => names.get(`us-topic-${id}`) ?? labelOf(id, "", joint, scenario.home);
  const list = $("us-assumed-list");
  const expanded = new Set(Array.from(list.querySelectorAll("details[open] > summary"), el => el.textContent));
  list.replaceChildren();
  const groups: { name: string; answers: Assumed[]; note?: string }[] = [];
  const completed: Jurisdiction[] = [];
  const onPage = (id: string) => names.has(id) || !!document.getElementById(id);
  const changeNames = new Map<string, HTMLElement[]>();
  function nameChange(button: HTMLElement, label: string, value: string) {
    const name = `Change ${label} ${value}`;
    button.setAttribute("aria-label", name);
    const matches = changeNames.get(name) ?? [];
    matches.push(button);
    changeNames.set(name, matches);
  }
  function group(parent: HTMLElement, answers: Assumed[]) {
    if (!answers.length) return;
    const rows = element("ul");
    for (const { id, label, value, note, tip, where } of answers) {
      const row = element("li");
      const target = where === "payments" ? "us-topic-njPropertyPayments" : id;
      const line = onPage(target) ? link("", () => go(target)) : element("div");
      if (id) line.dataset.control = id;
      if (onPage(target)) nameChange(line, label, value);
      if (tip) {
        line.textContent = `${label} · ${value}`;
        if (where === "payments")
          line.setAttribute("aria-label", `${line.textContent} Enter prior New Jersey property payments first`);
        const info = element("button", "i", "info");
        info.type = "button";
        info.setAttribute("aria-label", `About ${label}`);
        info.dataset.tip = tip;
        const pair = element("div");
        pair.append(line, info);
        row.append(pair);
      } else {
        line.append(element("span", label), " ", element("b", value));
        row.append(line);
      }
      if (note) row.append(element("small", note));
      rows.append(row);
    }
    parent.append(rows);
  }
  /** Answers that all say the same, side by side. */
  function together(parent: HTMLElement, answers: Assumed[], value: string) {
    if (!answers.length) return;
    const line = element("div", undefined, "us-zero");
    for (const { id, label, value } of answers) {
      const text = label.replace(/^Your /, "");
      const shown = text.charAt(0).toUpperCase() + text.slice(1);
      const change = onPage(id) ? link(shown, () => go(id)) : element("span", shown);
      if (id) change.dataset.control = id;
      if (onPage(id)) nameChange(change, label, value);
      line.append(change);
    }
    parent.append(element("p", value, "us-note"), line);
  }
  const states = typicalStates(results);
  const homeRates: [string, string][] = [];
  const { list: typical, zero } = typicalAmounts(results, nameOf);
  const rent = typical.find(answer => answer.id === "us-topic-monthlyQualifyingRent");
  if (states)
    list.append(
      element(
        "p",
        `In ${states}, the bill is for a typical senior’s home after senior discounts. We also assume the usual income and claims of earlier years.`,
        "us-note",
      ),
    );
  for (const [state, column] of [
    [scenario.home, estimate.home],
    [away, estimate.destination],
  ] as const) {
    if (!state || stateIn(results, state)?.status !== "complete") continue;
    completed.push(state);
    const name = jurisdictionNames[state];
    const answers = propertyBill(column, scenario, find("annualPropertyBill", state));
    for (const answer of stateAnswers(column, state, scenario, names)) {
      // A state may also assume how that same rent qualifies for its credit.
      if (rent && answer.id === rent.id) {
        const detail = `${name} assumes ${answer.value.toLowerCase()}.`;
        rent.note = rent.note ? `${rent.note} ${detail}` : detail;
        continue;
      }
      answer.label = answer.label.replace(` (${name})`, "").replace(` for ${name}`, "");
      answers.push(answer);
    }
    // A household calculation can replace the benchmark rate. Show the charge in this column.
    if (column.status === "available") {
      for (const [key, id, label] of [
        ["combinedSalesPercent", "sales", "Sales tax"],
        ["countyEffectivePercentOfGross", "county-income", "County income tax"],
        ["cityEffectivePercentOfGross", "city-income", state === "US-WV" ? "City service fee" : "City income tax"],
      ] as const) {
        const amount = column.tax.lines.find(line => line.id === id)?.amount;
        const rate = column.inputs[key];
        const override = localOverride(key, state) && rate.status === "inapplicable";
        if (amount === undefined || (!amount && !override)) continue;
        const value = id === "sales" && rate.status === "available" ? `${quantity.format(rate.value)}%` : usd(amount);
        const charge =
          (column.inputs.miCityTax && id === "city-income") || (column.inputs.inCountyTax && id === "county-income")
            ? value
            : cents.format(amount);
        const control = `us-topic-${key}`;
        if (state !== scenario.home) answers.push({ id: "", label, value, where: "home" });
        else if (names.has(control) && scenario.homeOverrides?.[key] === undefined)
          homeRates.push([
            control,
            override ? `${label} estimated at ${charge} · Override (% of gross pay)` : `${label} ${value}`,
          ]);
      }
    }
    for (const answer of answers) if (answer.where === "home") answer.label += " (home only)";
    const reasons = new Set(answers.filter(({ id }) => !onPage(id)).map(({ where }) => where));
    const grossBill =
      state === scenario.home &&
      scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
      column.status === "available" &&
      column.assumedAnswers.find(a => a.control === "relief" && !a.reliefChoice);
    const why = [
      grossBill ? grossBill.note : false,
      reasons.has("bill") && `Enter your property tax bill in ${name} to change the answers about that bill.`,
      reasons.has("home") && `Change “home only” answers with ${name} as your home state.`,
      reasons.has("nowhere") && "This page can’t ask about some of these yet.",
    ].filter(text => text !== false);
    if (answers.length) groups.push({ name, answers, note: why.join(" ") });
  }
  // Keep familiar facts in a single short line per person. Each answer can be changed independently.
  let facts = 0;
  function factsFor(who: string, answers: [string, string, string?][], parent = list) {
    if (!answers.length) return;
    const row = element("p", who && `${who} · `, "us-facts");
    for (const [id, text, name] of answers) {
      if (row.querySelector("button")) row.append(" · ");
      const button = link(text, () => go(id));
      button.dataset.control = id;
      button.setAttribute("aria-label", name ?? `Change ${who || "your"} ${text}`);
      row.append(button);
      if (parent === list) facts++;
    }
    parent.append(row);
  }
  const q = estimate.quantities;
  const { adults, defaultPremiumPayerId } = scenario.filingUnit;
  if (defaults.has("filing"))
    typical.push({
      id: "us-filing",
      label: "Filing status",
      value: $<HTMLSelectElement>("us-filing").selectedOptions[0].text,
    });
  for (const [i, adult] of adults.entries()) {
    const n = i + 1;
    const answers: [string, string][] = [];
    if (defaults.has(`age-${n}`)) answers.push([`us-age-${n}`, `Age ${adult.age}`]);
    if (defaults.has(`ssn-${n}`)) answers.push([`us-ssn-${n}`, adult.eligibleSsn ? "Has SSN" : "No SSN"]);
    const worker = q.workers.status === "complete" && q.workers.value[i];
    if (worker && worker.healthPremium.status === "available" && worker.healthPremium.value) {
      if (!adult.healthPremiumTreatment)
        answers.push([
          `us-topic-treatment-${n}`,
          worker.healthPremiumTreatment === "after-tax" ? "Premiums after tax" : "Premiums before tax",
        ]);
      if (
        joint &&
        !defaultPremiumPayerId &&
        q.premiumPayer.workerId === adult.id &&
        worker.healthPremium.origin === "Default"
      )
        typical.push({ id: "us-topic-payer", label: "Who pays the premiums", value: i ? "Your spouse" : "You" });
    }
    factsFor(joint ? (i ? "Your spouse" : "You") : "", answers);
  }
  factsFor(jurisdictionNames[scenario.home], homeRates);
  const people = scenario.filingUnit.dependents.flatMap((child, i): Assumed[] => {
    const n = i + 1;
    const common: [string, string][] = [
      ["relationship", child.relationship === "child" ? "Your child" : child.relationship],
      ["months", `${child.monthsInHome} months at home`],
      ["eligibleSsn", child.eligibleSsn ? "Has SSN" : "No SSN"],
      ["fullTimeStudent", child.fullTimeStudent ? "Full-time student" : "Not a full-time student"],
      ["permanentlyDisabled", child.permanentlyDisabled ? "Permanently disabled" : "No permanent disability"],
    ];
    factsFor(
      `Child ${n}`,
      common.filter(([key]) => defaults.has(`${key}-${n}`)).map(([key, text]) => [`us-${key}-${n}`, text]),
    );
    const assumption = creditAssumption(scenario.filingUnit, i, defaults.has(`otherDependentCreditEligible-${n}`));
    const answers: Assumed[] = [];
    const credits = [
      ["childTaxCreditQualifyingChild", "child tax credit"],
      ["otherDependentCreditEligible", "other dependent credit"],
      [
        "eitcQualifyingChild",
        child.eligibleSsn ? "earned income credit" : "earned income credit in states accepting ITINs",
      ],
    ] as const;
    for (const [key, credit] of credits) {
      const name = `${key}-${n}`;
      if (defaults.has(name))
        answers.push({ id: `us-${name}`, label: `Child ${n} · ${credit}`, value: child[key] ? "Yes" : "No" });
    }
    if (assumption?.credit && answers.length === credits.length) {
      answers.unshift({
        id: `us-${assumption.credit}-${n}`,
        label: `Dependent ${n}`,
        value: "Credits left off",
        tip: assumption.tip,
      });
    } else if (assumption?.description && answers.length) {
      const id = `us-dependent-income-${n}`;
      const income = assumption.relative && onPage(id);
      list.append(element("p", assumption.withoutSupport + (income ? "" : assumption.relative), "us-note"));
      if (income) answers.push({ id, label: `Dependent ${n} · gross income`, value: `Below ${incomeLimit}` });
    }
    return answers;
  });
  // Both returns can name the same household answer, such as the taxable
  // share of Social Security. Keep one link when the fact and value agree.
  const shared: Assumed[] = [];
  if (groups.length === 2) {
    const [home, destination] = groups;
    for (const a of home.answers) {
      if (!a.id || a.where || a.note) continue;
      if (
        destination.answers.some(
          b => b.id === a.id && b.label === a.label && b.value === a.value && !b.where && !b.note,
        )
      )
        shared.push(a);
    }
    for (const group of groups) group.answers = group.answers.filter(a => !shared.some(b => b.id === a.id));
  }
  groups.push({ name: "Every state", answers: [...people, ...shared, ...typical, ...zero] });
  const limits = completed.length ? familyLimits(scenario.filingUnit, completed) : [];
  if (limits.length) {
    const block = element("div", undefined, "us-limits");
    block.append(element("p", "Family assumptions you can’t change here", "us-note"));
    const items = element("ul");
    const item = element("li");
    const text = element("div");
    const lines = element("div");
    for (const line of limits) lines.append(element("div", line));
    text.append(lines);
    item.append(text);
    items.append(item);
    block.append(items);
    list.append(block);
  }
  const count = facts + Number(!!limits.length) + groups.reduce((sum, group) => sum + group.answers.length, 0);
  // Show the bills, claims and other positive amounts before the No and zero answers.
  // On long lists each state keeps its own disclosure, including any reason a box isn't available.
  const quiet = ({ value, note }: Assumed) => !note && (value === "No" || value === "$0");
  for (const { name, answers, note } of groups) {
    if (!answers.length) continue;
    const main = answers.filter(answer => !quiet(answer));
    const rest = answers.filter(answer => quiet(answer) && !answer.disability);
    const heading = element("h3", name);
    const section = element("section");
    section.dataset.state = name;
    section.append(heading);
    list.append(section);
    group(section, main);
    const disability = answers.filter(a => a.disability);
    if (disability.length) {
      section.append(element("p", "Disability answers", "us-note"));
      for (const person of [1, 2]) {
        const related = disability.filter(a => a.disability?.person === person);
        factsFor(
          joint ? (person === 1 ? "You · No" : "Spouse · No") : "No",
          related.map(({ id, label, disability }) => {
            const text = disability?.text ?? label;
            return [id, text, `Change ${text} (${name}, ${label}, No)`];
          }),
          section,
        );
      }
    }
    let parent: HTMLElement = section;
    if (count > 8 && rest.length) {
      const details = element("details");
      const text = `${name} · ${rest.length} more ${rest.length === 1 ? "answer" : "answers"}`;
      details.open = expanded.has(text);
      details.append(element("summary", text));
      section.append(details);
      parent = details;
    }
    together(
      parent,
      rest.filter(answer => answer.value === "No"),
      "No",
    );
    together(
      parent,
      rest.filter(answer => answer.value === "$0"),
      "$0",
    );
    if (note) section.append(element("p", note, "us-note"));
  }
  for (const [name, buttons] of changeNames)
    if (buttons.length > 1)
      for (const button of buttons)
        button.setAttribute("aria-label", `${name} in ${button.closest("section")?.dataset.state}`);
  root.hidden = !count;
  $("us-assumed-title").textContent = `Based on ${count} assumed ${count === 1 ? "answer" : "answers"}`;
}

const federalCredits: Record<string, string> = {
  "federal-dependent-care-credit": "child care credit",
  "federal-elderly-credit": "credit for the elderly or disabled",
  "federal-education-credit": "education credit",
  "federal-savers-credit": "saver’s credit",
  "federal-child-tax-credit": "child tax credit",
  "federal-earned-income-credit": "earned income credit",
  "federal-additional-child-tax-credit": "refundable child tax credit",
  "federal-american-opportunity-credit": "American opportunity credit",
};

export function showBreakdown(root: HTMLElement, results: Results) {
  const { scenario, away, estimate } = results;
  const opened = new Set(Array.from(root.querySelectorAll("details[open]"), el => el.id));
  root.replaceChildren();
  const columns = [stateIn(results, scenario.home), stateIn(results, away)].filter(state => state !== undefined);
  const complete = columns.filter(state => state.status === "complete");
  root.append(element("h2", "Where the tax goes"));
  for (const state of columns) if (state.status !== "complete") root.append(element("p", whyNone(state), "us-note"));
  function sources() {
    for (const [state, column] of [
      [scenario.home, estimate.home],
      [away, estimate.destination],
    ] as const)
      if (state && column.status === "available") {
        const details = ratesAndSources(state, column, estimate.sources, stateIn(results, state));
        details.id = state === scenario.home ? "us-local-home" : "us-local-away";
        details.open = opened.has(details.id);
        root.append(details);
      }
  }
  if (!complete.length) return sources();

  const bars = element("div", undefined, "us-split");
  const most = Math.max(1, ...complete.map(state => state.grossTax));
  for (const state of complete) {
    const bar = element("div", undefined, "us-split-bar");
    bar.setAttribute("aria-hidden", "true");
    for (const { line, colour } of taxTypes) {
      const part = element("i", undefined, `us-${colour}`);
      part.style.width = `${(Math.max(0, state.ledger[line].amount) / most) * 100}%`;
      bar.append(part);
    }
    bars.append(element("span", jurisdictionNames[state.jurisdiction]), bar);
  }
  root.append(bars);

  const table = element("table", undefined, "cmp us-breakdown");
  const caption = element("caption", "Yearly tax by type", "sr-only");
  const head = element("tr");
  const heading = (text: string, className?: string) => {
    const th = element("th", text, className);
    th.scope = "col";
    head.append(th);
  };
  heading("Type of tax");
  for (const state of complete) heading(jurisdictionNames[state.jurisdiction], "r");
  if (complete.length === 2) heading("Difference", "r");
  const thead = element("thead");
  thead.append(head);
  const body = element("tbody");
  function row(label: string, amounts: number[], colour?: string, className?: string) {
    const tr = element("tr", undefined, className);
    const th = element("th");
    th.scope = "row";
    if (colour) th.append(element("i", undefined, `sw us-${colour}`));
    th.append(label);
    tr.append(th, ...amounts.map(amount => element("td", usd(amount), "r")));
    if (amounts.length === 2) {
      const difference = whole(amounts[1]) - whole(amounts[0]);
      tr.append(
        element(
          "td",
          difference ? `${difference > 0 ? "+" : ""}${usd(difference)}` : "same",
          `r ${difference < 0 ? "better" : difference > 0 ? "worse" : "us-same"}`,
        ),
      );
    }
    body.append(tr);
  }
  for (const { line, label, colour } of taxTypes) {
    const amounts = complete.map(state => state.ledger[line].amount);
    if (amounts.some(amount => Math.abs(amount) >= 1)) row(label, amounts, colour);
  }
  const back = complete.map(state => state.ledger.benefits.amount);
  if (back.some(amount => Math.abs(amount) >= 1)) row("Credits paid back to you", back, "back");
  row(
    "Total for the year",
    complete.map(state => state.netTax),
    undefined,
    "sum",
  );
  table.append(caption, thead, body);
  root.append(table);

  const credits = complete[0].credits.filter(credit => federalCredits[credit.id]);
  if (credits.length)
    root.append(
      element(
        "p",
        `Already counted above: ${new Intl.ListFormat("en-US").format(credits.map(c => `${federalCredits[c.id]} ${usd(c.amount)}`))}.`,
        "us-note",
      ),
    );
  if (scenario.tenure === "renter")
    root.append(element("p", "Your landlord pays the property tax, so it isn’t shown as yours.", "us-note"));
  sources();
}

const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function assumptionValue(input: Extract<ResolvedInput, { status: "available" }>) {
  if (input.unit === "L/100km") return `${quantity.format(displayEfficiency(input.value, "us"))} US mpg`;
  if (input.unit === "miles/year") return `${Math.round(input.value).toLocaleString("en-US")} miles/year`;
  if (input.unit.startsWith("USD")) return usd(input.value) + input.unit.slice(3);
  return `${quantity.format(input.value)} ${input.unit}`;
}

function termWithSource(
  label: string,
  evidence: Evidence | undefined,
  sources: Record<string, string>,
  calculation?: string,
) {
  const term = element("dt", label);
  if (evidence || calculation) {
    const tip = element("button", "i");
    tip.type = "button";
    tip.className = "info";
    tip.setAttribute("aria-label", `Source for ${label.toLowerCase()}`);
    const source = evidence
      ? evidenceText(calculation ? { ...evidence, derivation: undefined } : evidence, sources)
      : "";
    tip.dataset.tip = [calculation, source].filter(Boolean).join(" ");
    if (tip.dataset.tip) term.append(" ", tip);
  }
  return term;
}

/** The rates, input values and sources behind one column of the breakdown. */
function ratesAndSources(
  state: Jurisdiction,
  estimate: Column,
  sources: Record<string, string>,
  result: ReturnType<typeof stateIn>,
) {
  const details = element("details", undefined, "us-sources");
  details.append(element("summary", `Local rates and sources: ${jurisdictionNames[state]}`));
  const { tax, assumedAnswers: answers } = estimate;
  if (tax.status === "incomplete") {
    details.append(element("p", `Known yearly tax subtotal: ${usd(tax.knownTaxSubtotal)}`));
    // The income line combines several questions. Use the individual paths from the chart.
    for (const gap of result && "questions" in result ? result.questions : tax.gaps) {
      const reason = element("p", plain(gap.reason) || `Still needed: ${needOf(gap.path, gap.reason)}.`);
      reason.dataset.gap = gap.path;
      details.append(reason);
    }
  }
  const lines = element("dl");
  for (const [id, label, key] of [
    ["sales", "Sales tax", "combinedSalesPercent"],
    ["county-income", "County income tax", "countyEffectivePercentOfGross"],
    ["city-income", "City income tax", "cityEffectivePercentOfGross"],
    ["property", "Owner property tax", "annualOwnerTax"],
  ] as const) {
    const line = tax.lines.find(item => item.id === id);
    if (!line) continue;
    const county = id === "county-income" ? estimate.inputs.inCountyTax?.tax : undefined;
    const ct40 = county && !(county.status === "available" && county.origin === "User-entered");
    const miCity = id === "city-income" ? estimate.inputs.miCityTax : undefined;
    const input = ct40 ? county : miCity ? miCity.tax : estimate.inputs[key];
    const serviceFee =
      id === "city-income" &&
      line.jurisdiction === "US-WV" &&
      input.status === "available" &&
      input.origin === "Default";
    const occupationalFee = id === "city-income" && line.jurisdiction === "US-CO" && line.householdLocal;
    const override = miCity?.wageOverride;
    const split =
      override &&
      `${cents.format(override.wageTax)} on wages at ${override.percent}% (User-entered) · ${cents.format(override.retirementTax)} on retirement (City returns)`;
    const rate = miCity
      ? `${miCity.effectivePercentOfGross !== undefined ? ` at ${quantity.format(miCity.effectivePercentOfGross)}%` : ""} · City returns`
      : ct40
        ? " · CT-40"
        : !serviceFee && !line.householdLocal && input.status === "available" && input.unit === "percent"
          ? ` at ${id === "city-income" && input.origin === "User-entered" ? input.value : quantity.format(input.value)}%`
          : "";
    const origin = input.status === "available" ? ` · ${input.origin}` : "";
    const amount = element("dd");
    if (line.amount === undefined) {
      amount.append(plain(line.reason) || "Not available");
      const issue = line.reason.match(/https:\/\/github\.com\/yuorme\/tax-visualizer\/issues\/(\d+)$/);
      if (issue) {
        const source = element("a", `Why ${label.toLowerCase()} is unavailable`);
        source.href = issue[0];
        amount.append(" ", source);
      }
    } else {
      amount.textContent = split ? `${cents.format(line.amount)} · ${split}` : `${usd(line.amount)}${rate}${origin}`;
      if (line.assumption && !occupationalFee && plain(line.assumption)) amount.append(` · ${plain(line.assumption)}`);
    }
    amount.dataset.line = id;
    const income = id === "property" && tax.lines.find(item => item.id === "state-income");
    const advance =
      income && "assumption" in income
        ? answers.reduce((text, a) => text.replace(a.note, ""), income.assumption ?? "").trim() || undefined
        : undefined;
    const calculation = split
      ? `${split}. City returns use exemptions left after wages. The extra tax on retirement is weighted by residents, including untaxed areas.`
      : line.householdLocal
        ? line.amount === undefined
          ? line.reason
          : line.assumption
        : (miCity?.evidence.derivation ?? advance);
    const localSources =
      line.householdLocal && line.amount !== undefined
        ? [...new Set(line.evidence.flatMap(e => e.sources))].map(id => sources[id] ?? id).join(" ")
        : undefined;
    lines.append(
      termWithSource(
        serviceFee ? "Municipal service fee" : occupationalFee ? "City occupational fees" : label,
        localSources ? undefined : "evidence" in input ? input.evidence : miCity?.evidence,
        sources,
        localSources ? `${calculation} ${localSources}` : calculation,
      ),
      amount,
    );
  }
  const { wbf } = estimate;
  if (wbf) {
    lines.append(
      termWithSource("Oregon WBF", wbf.evidence, sources, `${wbf.detail} Source: Oregon DCBS.`),
      element("dd", `${cents.format(wbf.amount)} · Full-time assumed for ${wbf.earners}`),
    );
  }
  details.append(lines);
  const rows = element("dl");
  for (const { label, input } of estimate.assumptions) {
    rows.append(termWithSource(label, "evidence" in input ? input.evidence : undefined, sources));
    if (input.status !== "available") {
      rows.append(element("dd", plain(input.reason)));
      continue;
    }
    const amount = element("dd", `${assumptionValue(input)} · ${input.origin}`);
    rows.append(amount);
  }
  const gallons = estimate.gallons;
  rows.append(
    element("dt", "Annual gasoline"),
    element(
      "dd",
      gallons.status === "complete"
        ? `${quantity.format(gallons.value)} US gallons/year`
        : gallons.gaps.map(g => plain(g.reason)).join(" "),
    ),
  );
  details.append(rows);
  return details;
}
