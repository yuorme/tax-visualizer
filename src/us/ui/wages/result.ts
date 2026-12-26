import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { comparisonBills, type UsScenario } from "../../contracts/household.ts";
import type { CoverageGap, Jurisdiction } from "../../contracts/values.ts";
import { type StateResult, type UsLine, usLines } from "../../results.ts";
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
  inPension: "Pension type",
  svrBaseYear: "Past home value and property tax",
};

function target(key: string) {
  const el = document.getElementById(`us-topic-${key}`);
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el : null;
}

function question(gap: CoverageGap, state: Jurisdiction, s: UsScenario) {
  const key = gap.path.split(".").at(-1) ?? gap.path;
  const benefits = gap.path.match(/adults\[(\d+)\]\.socialSecurityBenefits\.nontaxable$/);
  const aliases: Record<string, string | undefined> = {
    annualPropertyBill: state === s.home ? key : comparisonBills.find(b => b.state === state)?.key,
    nontaxable: benefits ? `socialSecurityNontaxable-${Number(benefits[1]) + 1}` : undefined,
    "me-child-dependent-care": "meStar5",
    "nh-low-moderate-property-relief": "nhDp8Town",
    "ne-childcare-parent": "neReservation",
  };
  const id = key in aliases ? aliases[key] : key;
  const adult = s.filingUnit.adults.findIndex(a => gap.path.startsWith(`${a.id}.`));
  const box = id && (target(id) ?? target(`${id}-${Math.max(0, adult) + 1}`));
  const reason = plain(gap.reason.split(/launch example/i)[0]).replace(/\.$/, "");
  const label = benefits
    ? `${benefits[1] === "0" ? "Your" : "Your spouse’s"} tax-free Social Security amount`
    : (gapNames[key] ?? reason);
  return { box, key, label, reason };
}

const missing: Record<string, string> = {
  annualPropertyBill: "We can’t use a property tax bill here yet.",
  nePtcQualifiedPaid: "We can’t include the college property tax credit yet.",
  iaRentReceipts: "We can’t include past rent refunds yet.",
  utRenterRefund: "We can’t include past rent refunds yet.",
  ohDependentExemption: "We can’t check who qualifies as a dependent yet.",
  svrBaseYear: "We can’t compare past home values here yet.",
  miCityQualifiedPension: "We can’t tell how the city taxes this pension yet.",
};

/** Selected states need a real editable control. A few controls appear only on selection. */
function unavailable(state: StateResult, s: UsScenario, selected: boolean) {
  if (state.canOrder) return;
  if (state.status === "withheld") return `We’re still checking the calculation for ${state.jurisdiction.slice(3)}.`;
  const fallback = "We can’t calculate tax for this household here yet.";
  if (!state.questions.length) return fallback;
  for (const gap of state.questions) {
    const { box, key } = question(gap, state.jurisdiction, s);
    if (box) continue;
    if (!selected) {
      if (
        key === "annualPropertyBill" &&
        s.tenure === "owner" &&
        comparisonBills.some(b => b.state === state.jurisdiction)
      )
        continue;
      if (
        [
          "inPension",
          "miCityQualifiedPension",
          "me-child-dependent-care",
          "nh-low-moderate-property-relief",
          "ne-childcare-parent",
        ].includes(key)
      )
        continue;
    }
    return missing[key] ?? fallback;
  }
}

function action(label: string, box: HTMLElement) {
  const edit = element("button", label, "linkbtn");
  edit.type = "button";
  edit.onclick = () => {
    $<HTMLDialogElement>("us-answer-dialog").close();
    visit(box);
  };
  return edit;
}

function score(root: HTMLElement, state: StateResult | undefined, reason?: string) {
  root.replaceChildren();
  if (!state) {
    root.append(element("span", "Choose a state"));
  } else if (state.canOrder) {
    root.append(element("strong", money(state.netTax), "us-total"));
  } else {
    const more = element("button", reason ? "Not available yet" : "Needs an answer", "linkbtn");
    more.type = "button";
    more.setAttribute("aria-haspopup", "dialog");
    more.onclick = () => $<HTMLDialogElement>("us-answer-dialog").showModal();
    root.append(more);
  }
}

function notes(root: HTMLElement, s: UsScenario, state: StateResult, column: TopicEstimate["home"], why?: string) {
  const id = state.jurisdiction;
  const code = id.slice(3);
  if (why) {
    root.append(element("li", `${code} · ${why}`));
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
    const label = plain(answer.label).replace(" (USD)", "");
    const box = target(answer.control);
    row.className = "assumed";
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
  const reasons = new Map<Jurisdiction, string>();
  for (const state of answer.states) {
    const why = unavailable(state, s, state === home || state === away);
    if (why) reasons.set(state.jurisdiction, why);
  }
  const here = home && reasons.get(home.jurisdiction);
  const there = away && reasons.get(away.jurisdiction);
  score($("us-estimate"), home, here);
  score($("us-comparison"), away, there);
  const comparison = $("us-difference");
  comparison.textContent =
    there ?? here ?? (!away ? "Choose a state to compare." : "Tap “Needs an answer” to finish the estimate.");
  if (home?.canOrder && away?.canOrder) {
    // Compare the two amounts as displayed, so the difference agrees to the dollar.
    const delta = Math.round(away.netTax) - Math.round(home.netTax);
    comparison.textContent = delta
      ? `${jurisdictionNames[away.jurisdiction]} costs ${money(Math.abs(delta))} ${delta > 0 ? "more" : "less"} a year.`
      : "Both states cost the same per year.";
  }
  const list = $("us-answers");
  list.replaceChildren();
  const value = answer.quantities.homeValue;
  const shared = $("us-shared-home");
  shared.hidden = true;
  if (s.tenure === "owner" && value.status === "available") {
    shared.hidden = !away;
    shared.textContent = `Same ${money(value.value)} home in both states.`;
    if (value.origin === "Default") {
      const row = element("li", undefined, "assumed");
      row.append(
        element("b", "Own · "),
        action(`${money(value.value)} home`, $("us-topic-homeValue")),
        " assumed. Changing your home state changes this value.",
      );
      list.append(row);
    }
  }
  if (home) notes(list, s, home, answer.home, here);
  if (away) notes(list, s, away, answer.destination, there);
  list.hidden = !list.childElementCount;
  const count = list.querySelectorAll(".assumed").length;
  const open = $("us-open-answers");
  open.hidden = !count;
  open.textContent = `${count} assumed answer${count === 1 ? "" : "s"}`;
  $("us-answer-title").textContent = count === list.childElementCount ? "Assumed answers" : "About these estimates";
  breakdown(
    $("us-ledger"),
    [home, away].filter((s): s is StateResult => !!s),
  );
  return reasons;
}
