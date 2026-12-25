import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { comparisonBills, type UsScenario } from "../../contracts/household.ts";
import type { CoverageGap, Jurisdiction } from "../../contracts/values.ts";
import { type StateResult, type UsLine, usLines } from "../../results.ts";
import { withheldReason } from "../regions/chart.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import { element, money, plain, visit } from "../words.ts";

const lines: Record<UsLine, [string, string]> = {
  fed: ["Federal income", "fed"],
  state: ["State income", "prov"],
  local: ["Local income", "carbon"],
  payroll: ["Payroll", "pay"],
  sales: ["Sales", "sales"],
  property: ["Property", "propc"],
  fuel: ["Gasoline", "fuel"],
  benefits: ["Refundable credits", "gain"],
};

const gapNames: Record<string, string> = {
  annualPropertyBill: "Yearly property tax bill",
  nePtcQualifiedPaid: "Community college tax paid on Form PTC, line 2a",
  iaRentReceipts: "Past rent, income, eligibility and reimbursements for both claim years",
  utRenterRefund: "Prior rent, household income and eligibility for a rent refund",
  ohDependentExemption: "Eligibility for Ohio’s dependent exemption",
  "me-child-dependent-care": "Child care payments to a Star 5 provider",
  "nh-low-moderate-property-relief": "Town and property details for tax relief",
  miCityQualifiedPension: "How the city taxes your pension",
};

function target(key: string) {
  return document.getElementById(`us-topic-${key}`);
}

function question(gap: CoverageGap, state: Jurisdiction, s: UsScenario) {
  const key = gap.path.split(".").at(-1) ?? gap.path;
  const aliases: Record<string, string | undefined> = {
    annualPropertyBill: state === s.home ? key : comparisonBills.find(b => b.state === state)?.key,
    "me-child-dependent-care": "meStar5",
    "nh-low-moderate-property-relief": "nhDp8Town",
    "ne-childcare-parent": "neReservation",
  };
  const id = key in aliases ? aliases[key] : key;
  const adult = s.filingUnit.adults.findIndex(a => gap.path.startsWith(`${a.id}.`));
  const box = id && (target(id) ?? target(`${id}-${Math.max(0, adult) + 1}`));
  const reason = plain(gap.reason.split(/launch example/i)[0]).replace(/\.$/, "");
  return { box, label: gapNames[key] ?? reason, reason };
}

function action(label: string, box: HTMLElement) {
  const edit = element("button", label, "linkbtn");
  edit.type = "button";
  edit.onclick = () => {
    visit(box);
  };
  return edit;
}

function score(root: HTMLElement, state: StateResult | undefined) {
  root.replaceChildren();
  if (!state) {
    root.append(element("span", "Choose a state"));
  } else if (state.canOrder) {
    root.append(element("strong", money(state.netTax), "us-total"));
  } else {
    root.append(element("b", state.status === "withheld" ? "Under review" : "Answers needed"));
  }
}

function notes(root: HTMLElement, s: UsScenario, state: StateResult, column: TopicEstimate["home"]) {
  const id = state.jurisdiction;
  const code = id.slice(3);
  if (state.status === "withheld") {
    root.append(element("li", `${code} · ${withheldReason}`));
    return;
  }
  if (state.status === "blank") {
    for (const gap of state.questions) {
      const { box, label, reason } = question(gap, id, s);
      const row = element("li");
      row.append(element("b", `${code} · `), `${label} `);
      if (box) {
        const link = action("Answer", box);
        link.setAttribute("aria-label", `Answer for ${code} · ${label}`);
        row.append(link);
      } else {
        row.append(element("span", "· We can’t take this answer here yet."));
      }
      if (reason && label !== reason && box) {
        const tip = element("button", "i", "info");
        tip.type = "button";
        tip.setAttribute("aria-label", `About ${label}`);
        tip.dataset.tip = reason;
        row.append(" ", tip);
      }
      root.append(row);
    }
    if (!state.questions.length)
      root.append(element("li", `${code} · We don’t have enough information to estimate your taxes here.`));
  }
  if (column.status !== "available") return;
  const answers = [...column.assumedAnswers];
  if (column.ohioHistory)
    answers.push({
      label: "Prior Ohio retirement credit",
      control: "ohPriorLumpSumRetirementCredit",
      effective: "No past claim",
      note: column.ohioHistory,
    });
  for (const [i, adult] of s.filingUnit.adults.entries()) {
    const n = i + 1;
    if (column.wbf?.earners.includes(`earner ${n}`))
      answers.push({
        label: `Earner ${n} work schedule`,
        control: `orWbfHours-${n}`,
        effective: "Full time",
        note: column.wbf.detail,
      });
    const quarters = column.assumptions.find(
      a => a.label.startsWith("NM covered") && a.label.includes(`earner ${n}`),
    )?.input;
    if (id === "US-NM" && quarters?.status === "available" && s.nmCoveredQuarters?.[adult.id] === undefined)
      answers.push({
        label: `Earner ${n} covered quarters`,
        control: `nmCoveredQuarters-${n}`,
        effective: String(quarters.value),
        note: "",
      });
  }
  for (const answer of answers) {
    const row = element("li");
    const label = plain(answer.label)
      .replace(" (USD)", "")
      .replace(/^Earner 1 /, "Your ")
      .replace(/^Earner 2 /, "Spouse’s ");
    const box = target(answer.control);
    row.append(element("b", `${code} assumed · `), box ? action(label, box) : label, ` — ${answer.effective}`);
    root.append(row);
  }
}

/** The worker owns both the signed total and its allocation, including credits. */
function breakdown(root: HTMLElement, states: StateResult[]) {
  root.replaceChildren();
  if (!states.some(s => s.canOrder)) {
    root.append(element("p", "A breakdown will appear when a state has a total."));
    return;
  }
  const table = element("table");
  table.append(element("caption", "Estimated yearly tax in US dollars", "sr-only"));
  const head = table.createTHead().insertRow();
  head.append(element("th", "Type of tax"));
  for (const state of states) {
    const th = element("th", state.jurisdiction.slice(3));
    th.scope = "col";
    th.title = jurisdictionNames[state.jurisdiction];
    head.append(th);
  }
  const body = table.createTBody();
  for (const line of usLines) {
    const row = body.insertRow();
    const [label, color] = lines[line];
    const th = element("th", label);
    th.scope = "row";
    const swatch = element("i", undefined, "sw");
    swatch.style.backgroundColor = `var(--${color})`;
    th.prepend(swatch);
    row.append(th);
    for (const state of states) {
      const amount = state.canOrder ? state.ledger[line].amount : null;
      row.append(element("td", amount === null ? "—" : money(amount)));
    }
  }
  const total = table.createTFoot().insertRow();
  total.append(element("th", "Yearly total"));
  for (const state of states) total.append(element("td", state.canOrder ? money(state.netTax) : "—"));
  root.append(table);
}

export function showEstimate(s: UsScenario, destination: Jurisdiction | undefined, answer: TopicEstimate) {
  const home = answer.states.find(state => state.jurisdiction === s.home);
  const away = answer.states.find(state => state.jurisdiction === destination);
  score($("us-estimate"), home);
  score($("us-comparison"), away);
  const list = $("us-answers");
  list.replaceChildren();
  if (home) notes(list, s, home, answer.home);
  if (away) notes(list, s, away, answer.destination);
  list.hidden = !list.childElementCount;
  breakdown(
    $("us-ledger"),
    [home, away].filter((s): s is StateResult => !!s),
  );
}
