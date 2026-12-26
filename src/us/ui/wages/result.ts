// The results beside the chart: both totals, what they rest on, and where the tax goes. Every amount is the
// calculator's own. Nothing here prices a tax.
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { displayEfficiency } from "../../../ui/driving-units.ts";
import type { UsScenario } from "../../contracts/household.ts";
import type { Evidence, Jurisdiction, ResolvedInput } from "../../contracts/values.ts";
import { fewTotals, taxTypes, usd, whyNone } from "../regions/chart.ts";
import { assumedAnswer, baseOf, labelOf, needOf, plain, plainNames } from "../topics/cards.ts";
import type { HalfBenefits } from "../topics/editor.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import { usesChildDefaults } from "./credits.ts";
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

/** Our own notes aren't sources to a visitor, and neither is how a figure was put together. */
function sourceText(evidence: Evidence | undefined, sources: Record<string, string>) {
  const names = [...new Set((evidence?.sources ?? []).map(id => sources[id] ?? id))].filter(
    name => !/^p\d|^[\w-]+$|#\d|pinned|collection assumptions|\.pptx$/.test(name),
  );
  return names.length ? `Source: ${names.join("; ")}.` : "";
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
  column.status === "available"
    ? column.assumedAnswers.find(({ effective }) => /^Typical (?:home|bill)/.test(effective))
    : undefined;
/** A typical senior's home differs from state to state, so it takes the place of the same home in each. */
export const seniorHome = (column: WageEstimate) => !!homeNote(column)?.effective.startsWith("Typical home");

/** The home that the totals are for, and the way to the visitor's own. The pay is right above. */
export function showBasis({ estimate, scenario, away }: Results, example: boolean, change: () => void) {
  const { homeValue, monthlyQualifyingRent: rent } = estimate.quantities;
  const renter = scenario.tenure === "renter";
  const amount = renter ? rent : homeValue;
  const home = `${amount.status === "available" ? `${usd(amount.value)} ` : ""}${renter ? "rent" : "home"}`;
  $("us-title").textContent = `Tax across the US, ${scenario.year}`;
  $("us-basis").replaceChildren(
    seniorHome(estimate.home) || seniorHome(estimate.destination)
      ? "Typical senior’s home in each state. "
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
  const places = done.some(state => state.jurisdiction === "US-DC") ? "places" : "states";
  const code = lowest.jurisdiction;
  const answer = `${jurisdictionNames[code]}, ${usd(lowest.netTax)}`;
  root.append(
    done.length > fewTotals
      ? `Lowest of ${done.length} totals: `
      : done.length > 1
        ? `Only ${done.length} ${places} have a total so far, and another one could be lower. Lowest so far: `
        : "Only one state has a total so far: ",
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
        : " Enter the yearly benefit too. ",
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
    const boxes = [...new Set(state.questions.map(q => find(q.path, state.jurisdiction)))].filter(
      id => id !== undefined,
    );
    line.append(
      state.questions.length > 1 && state.status === "blank"
        ? `${jurisdictionNames[state.jurisdiction]} needs ${new Intl.ListFormat("en-US").format([...new Set(state.questions.map(q => needOf(q.path, q.reason)))].slice(0, 3))}.`
        : whyNone(state),
    );
    if (state.status === "blank" && boxes.length)
      line.append(
        " ",
        link("Answer it", () => go(boxes[0])),
      );
    else if (
      state.status === "blank" &&
      state.jurisdiction !== scenario.home &&
      !line.textContent?.includes("can’t ask")
    )
      line.append(` That can only be answered with ${jurisdictionNames[state.jurisdiction]} as your home state.`);
    needs.append(line);
  }
  const [home, other] = pair.map(({ state }) => (state?.status === "complete" ? state : undefined));
  const line = $("us-difference");
  line.replaceChildren();
  if (!away) line.textContent = "Tap any state to compare it.";
  if (!home || !other) return "";
  const difference = Math.round(other.netTax) - Math.round(home.netTax);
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
  /** Why it has no box: it needs its state as home or the property tax bill first, or nothing on this page asks it. */
  where?: "home" | "bill" | "nowhere";
}

/** The calculator's own list, by the box that changes each one. */
function typicalAmounts({ estimate, scenario, defaults }: Results, name: (id: string) => string) {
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
    const seniors = [estimate.home, estimate.destination].filter(seniorHome).length;
    const line = list.at(-1);
    if (line?.id === "us-topic-homeValue" && seniors) {
      const all = seniors === (estimate.destination.status === "available" ? 2 : 1);
      if (all) line.value = "Typical in each state";
      else line.note = "One of the two states uses a typical senior’s home instead.";
    }
  } else add("monthlyQualifyingRent", q.monthlyQualifyingRent, " a month");
  add("annualTaxableSpending", q.annualTaxableSpending, " a year");
  add("annualMiles", q.annualMiles);
  add("litresPer100Km", q.litresPer100Km);
  if (q.workers.status === "complete")
    for (const [i, worker] of q.workers.value.entries()) {
      add(`premium-${i + 1}`, worker.healthPremium, " a year");
      if (scenario.filingUnit.adults[i].grossAnnualWages) add(`traditional401kAnnual-${i + 1}`, worker.traditional401k);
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
      ...(assumed && !seniorHome(column) && { note: "A typical bill, without a senior discount." }),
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
    if (answer === homeNote(column)) continue;
    const id = answer.control && `us-topic-${answer.control}`;
    const { label, value, where } = assumedAnswer(answer, state, joint, scenario.home);
    // The same answer for both adults takes one line. It leads to the first one's box.
    const first = answers.find(a => a.id && baseOf(a.id) === baseOf(id) && a.id !== id && a.value === value);
    if (first && /^Your spouse’s /.test(label)) {
      const what = first.label.replace(/^Your /, "").replace(/ \([^)]*\)$/, "");
      first.label = `${what.charAt(0).toUpperCase()}${what.slice(1)}, for both of you`;
      continue;
    }
    // Some boxes only appear once the bill they go with has been entered.
    answers.push({ id, label, value, where: where ?? (names.has(id) ? undefined : "bill") });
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
      if (earners.includes(`earner ${i + 1}`)) answers.push({ id: `us-topic-${id}-${i + 1}`, label, value });
  };
  if (column.wbf) each(column.wbf.earners, "orWbfHours", "Hours worked in the year", "Full time");
  for (const { label, input } of column.assumptions)
    if (/^NM covered/.test(label) && input.status === "available")
      each(label, "nmCoveredQuarters", "Quarters with a covered job", String(input.value));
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
  list.replaceChildren();
  let count = 0;
  const onPage = (id: string) => names.has(id) || !!document.getElementById(id);
  function group(title: string, answers: Assumed[]) {
    if (!answers.length) return;
    count += answers.length;
    const rows = element("ul");
    for (const { id, label, value, note } of answers) {
      const row = element("li");
      const line = onPage(id) ? link("", () => go(id)) : element("div");
      if (onPage(id)) line.setAttribute("aria-label", `Change ${label}, now ${value}`);
      line.append(element("span", label), element("b", value));
      row.append(line);
      if (note) row.append(element("small", note));
      rows.append(row);
    }
    list.append(element("h3", title), rows);
  }
  /** Answers that all say the same, side by side. */
  function together(title: HTMLElement, answers: Assumed[], value: string) {
    if (!answers.length) return;
    const line = element("div", undefined, "us-zero");
    for (const { id, label } of answers) {
      const text = label.replace(/^Your /, "");
      const shown = text.charAt(0).toUpperCase() + text.slice(1);
      const change = onPage(id) ? link(shown, () => go(id)) : element("span", shown);
      if (onPage(id)) change.setAttribute("aria-label", `Change ${label}, now ${value}`);
      line.append(change);
    }
    list.append(title, line);
  }
  if (seniorHome(estimate.home) || seniorHome(estimate.destination))
    list.append(
      element(
        "p",
        "Each state’s bill is for a typical senior’s home there, after senior discounts. We also assume the usual income and claims of earlier years.",
        "us-note",
      ),
    );
  for (const [state, column] of [
    [scenario.home, estimate.home],
    [away, estimate.destination],
  ] as const) {
    if (!state || stateIn(results, state)?.status !== "complete") continue;
    const name = jurisdictionNames[state];
    // Everything here is about this state, so its name isn't repeated.
    const answers = [
      ...propertyBill(column, scenario, find("annualPropertyBill", state)),
      ...stateAnswers(column, state, scenario, names).map(answer => ({
        ...answer,
        label: answer.label.replace(` (${name})`, "").replace(` for ${name}`, ""),
      })),
    ];
    const no = answers.filter(({ value }) => value === "No" || value === "$0");
    const others = answers.filter(answer => !no.includes(answer));
    group(name, others);
    together(others.length ? element("p", "“No” or $0:", "us-note") : element("h3", `${name}: “no” or $0`), no, "no or $0");
    count += no.length;
    const reasons = new Set(answers.filter(({ id }) => !onPage(id)).map(({ where }) => where));
    const why = [
      reasons.has("bill") && `Enter your property tax bill in ${name} to change the ones that aren’t links.`,
      reasons.has("home") && `Some can only be changed with ${name} as your home state.`,
      reasons.has("nowhere") && "This page can’t ask about some of these yet.",
    ].filter(text => text !== false);
    if (why.length) list.append(element("p", why.join(" "), "us-note"));
  }
  const { list: typical, zero } = typicalAmounts(results, nameOf);

  const people = scenario.filingUnit.dependents.flatMap((child, i): Assumed[] => {
    if (!usesChildDefaults(child)) return [];
    const answers: Assumed[] = [];
    for (const [key, credit] of [
      ["childTaxCreditQualifyingChild", "child tax credit"],
      ["otherDependentCreditEligible", "other dependent credit"],
      ["eitcQualifyingChild", "earned income credit"],
    ] as const) {
      const name = `${key}-${i + 1}`;
      if (defaults.has(name))
        answers.push({ id: `us-${name}`, label: `Child ${i + 1} · ${credit}`, value: child[key] ? "Yes" : "No" });
    }
    return answers;
  });
  group("Every state", [...typical, ...people]);
  together(element("p", "$0:", "us-note"), zero, "$0");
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
  root.replaceChildren();
  const columns = [stateIn(results, scenario.home), stateIn(results, away)].filter(state => state !== undefined);
  const complete = columns.filter(state => state.status === "complete");
  root.append(element("h2", "Where the tax goes"));
  for (const state of columns) if (state.status !== "complete") root.append(element("p", whyNone(state), "us-note"));
  if (!complete.length) return;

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
      const difference = Math.round(amounts[1]) - Math.round(amounts[0]);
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
  for (const [state, column] of [
    [scenario.home, estimate.home],
    [away, estimate.destination],
  ] as const)
    if (state && column.status === "available") root.append(ratesAndSources(state, column, estimate.sources));
}

/** The rates behind the local lines, with where they come from. */
function ratesAndSources(state: Jurisdiction, column: Column, sources: Record<string, string>) {
  const details = element("details", undefined, "us-sources");
  details.append(element("summary", `Local rates and sources: ${jurisdictionNames[state]}`));
  const list = element("dl");
  for (const [id, label, key] of [
    ["sales", "Sales tax", "combinedSalesPercent"],
    ["county-income", "County income tax", "countyEffectivePercentOfGross"],
    ["city-income", "City income tax", "cityEffectivePercentOfGross"],
    ["property", "Property tax", "annualOwnerTax"],
  ] as const) {
    const line = column.tax.lines.find(item => item.id === id);
    if (line?.amount === undefined) continue;
    const input = column.inputs[key];
    const rate = input.status === "available" && input.unit === "percent" ? ` at ${quantity.format(input.value)}%` : "";
    const term = element("dt", label);
    const source = sourceText("evidence" in input ? input.evidence : undefined, sources);
    if (source) {
      const tip = element("button", "i", "info");
      tip.type = "button";
      tip.setAttribute("aria-label", `Source for ${label.toLowerCase()}`);
      tip.dataset.tip = source;
      term.append(" ", tip);
    }
    const amount = element("dd", `${usd(line.amount)}${rate}`);
    amount.dataset.line = id;
    if (line.assumption) {
      const note = plainNames(plain(line.assumption));
      if (note) amount.append(element("small", note));
    }
    list.append(term, amount);
  }
  details.append(list);
  return details;
}
