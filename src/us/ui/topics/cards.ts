import { $ } from "../../../ui/dom.ts";
import type { UsScenario } from "../../contracts/household.ts";
import { money } from "../words.ts";
import type { TopicEstimate } from "./estimate.ts";
import type { TopicField } from "./fields.ts";
import type { Topic } from "./view.ts";

const cards = {
  children: ["Children & care", "State care credits"],
  home: ["Home", "Other housing questions"],
  retirement: ["Retirement", "Pension types and other questions"],
  spending: ["Spending & driving", "Sales tax and driving units"],
  deductions: ["Deductions", "Health coverage details"],
  special: ["Special situations", "State credits and exemptions"],
};
type Card = keyof typeof cards;
const cardOf: Record<Topic, Card> = {
  Home: "home",
  Household: "special",
  Retirement: "retirement",
  Driving: "spending",
  "Dependent care": "children",
};

const order = [
  "tenure",
  "homeValue",
  "monthlyQualifyingRent",
  "qualifyingRentMonths",
  "annualPropertyBill",
  "annualMortgageInterest",
  "annualQualifyingPension",
  "socialSecurityGross",
  "socialSecurityTaxable",
  "socialSecurityNontaxable",
  "traditional401kAnnual",
  "roth401kAnnual",
  "annualTaxableSpending",
  "annualMiles",
  "litresPer100Km",
  "gallons",
  "annualCharitableGifts",
  "annualUnreimbursedMedical",
  "premium",
];

function group(topic: Topic, id: string, owner: boolean): [Card, boolean] {
  if (id === "annualTaxableSpending") return ["spending", false];
  if (id === "combinedSalesPercent") return ["spending", true];
  if (/^(premium-\d|annualCharitable|annualUnreimbursed)/.test(id)) return ["deductions", false];
  if (/^(premium-tier|payer|treatment-)/.test(id)) return ["deductions", true];
  if (/^(cityEffective|countyEffective|paCityIncome)/.test(id)) return ["special", false];
  if (/^(monthlyQualifyingRent|qualifyingRentMonths)/.test(id)) return ["home", owner];
  if (/^(traditional401k|roth401k|socialSecurity|annualQualifyingPension)/.test(id)) return ["retirement", false];
  if (id === "caRenterEligible") return ["home", true];
  return [cardOf[topic], !order.includes(id)];
}

export const labels: Record<string, string> = {
  tenure: "Do you own or rent?",
  annualTaxableSpending: "Taxable spending per year (USD)",
  annualCharitableGifts: "Charitable gifts per year (USD)",
  annualUnreimbursedMedical: "Out-of-pocket medical expenses per year (USD)",
  annualMiles: "Distance driven per year (miles)",
  "socialSecurityGross-1": "Your yearly Social Security benefit (USD)",
  "socialSecurityGross-2": "Your spouse’s yearly Social Security benefit (USD)",
  "socialSecurityTaxable-1": "Your taxable amount (Form 1040, line 6b)",
  "socialSecurityTaxable-2": "Your spouse’s taxable amount (Form 1040, line 6b)",
  "socialSecurityNontaxable-1": "Your tax-free amount (USD)",
  "socialSecurityNontaxable-2": "Your spouse’s tax-free amount (USD)",
};

export function cardMarkup() {
  return Object.entries(cards)
    .map(
      ([key, [title, more]]) => `
    <details id="us-card-${key}" class="us-section">
      <summary><b>${title}</b><span id="us-summary-${key}"></span></summary>
      ${key === "children" ? '<div id="us-dependents"></div><div id="us-care"></div>' : ""}
      ${key === "special" ? '<div id="us-ssns"></div>' : ""}
      <div id="us-main-${key}"></div>
      <details class="us-more"><summary>${more}</summary>
        ${
          key === "spending"
            ? `<label id="us-units-label">Driving units <select id="us-units"><option value="us">US customary</option>
        <option value="metric">Metric</option></select></label>`
            : ""
        }
        <div id="us-other-${key}"></div>
      </details>
    </details>`,
    )
    .join("");
}

export function restoreCards(topic?: Topic) {
  for (const card of document.querySelectorAll<HTMLDetailsElement>("#us-topics details")) card.open = false;
  if (topic && topic !== "Household") $<HTMLDetailsElement>(`us-card-${cardOf[topic]}`).open = true;
}

/** Field bindings still use the original five topics. Put each question on just one card. */
export function distribute(
  s: UsScenario,
  sets: Map<Topic, TopicField[]>,
  sources: Map<string, Topic>,
  render: (el: HTMLElement, fields: TopicField[]) => void,
) {
  const groups = new Map<string, TopicField[]>();
  sources.clear();
  for (const [topic, fields] of sets)
    for (const f of fields) {
      if (sources.has(f.id)) continue;
      sources.set(f.id, topic);
      const [card, rare] = group(topic, f.id, s.tenure === "owner");
      const key = (rare ? "other-" : "main-") + card;
      const groupFields = groups.get(key) ?? [];
      groupFields.push(f);
      groups.set(key, groupFields);
    }
  for (const key of Object.keys(cards)) {
    for (const part of ["main-", "other-"]) {
      const el = $(`us-${part}${key}`);
      const fields = groups.get(part + key) ?? [];
      if (part === "main-")
        fields.sort((a, b) => order.indexOf(a.id.replace(/-\d+$/, "")) - order.indexOf(b.id.replace(/-\d+$/, "")));
      if (el.id === "us-main-retirement") {
        const lines = fields.filter(f => /^socialSecurity(Taxable|Nontaxable)-/.test(f.id));
        render(
          el,
          fields.filter(f => !lines.includes(f)),
        );
        for (const [i] of s.filingUnit.adults.entries()) {
          const gross = $(`us-topic-socialSecurityGross-${i + 1}`);
          let details = gross.parentElement?.querySelector("details");
          if (!details) {
            details = document.createElement("details");
            details.className = "us-benefit-lines";
            details.innerHTML = `<summary>Social Security tax details</summary><div></div>`;
            const note = document.createElement("p");
            note.setAttribute("role", "status");
            note.id = `${gross.id}-note`;
            gross.parentElement?.append(note, details);
          }
          const body = details.querySelector("div");
          if (body)
            render(
              body,
              lines.filter(f => f.id.endsWith(`-${i + 1}`)),
            );
        }
      } else render(el, fields);
      if (part === "other-" && el.parentElement) el.parentElement.hidden = key !== "spending" && !fields.length;
    }
  }
}

export function summarize(s: UsScenario, estimate?: TopicEstimate) {
  const { adults, dependents, dependentCare } = s.filingUnit;
  const n = dependents.length;
  const care = dependentCare?.persons.length;
  $("us-summary-children").textContent =
    (n ? `${n} dependent${n === 1 ? "" : "s"}` : "No dependents") + (care ? " · Care entered" : "");
  const own = s.tenure === "owner";
  const home = estimate?.quantities.homeValue;
  const assumed = own && home?.status === "available" && home.origin === "Default";
  const amount = assumed ? home.value : own ? s.household.homeValue : s.household.monthlyQualifyingRent;
  $("us-summary-home").textContent =
    (own ? "Own" : "Rent") +
    (amount !== undefined ? ` · ${money(amount)}${own ? "" : "/mo"}` : "") +
    (assumed ? " assumed" : "");
  const pension = adults.flatMap(a => (a.annualQualifyingPension ? [money(a.annualQualifyingPension)] : []));
  $("us-summary-retirement").textContent = pension.length ? pension.join(" + ") : "401(k), pensions";
  const miles = estimate?.quantities.annualMiles;
  if (estimate)
    $("us-summary-spending").textContent =
      miles?.status === "available" ? `${Math.round(miles.value).toLocaleString("en-US")} mi/yr` : "";
  $("us-summary-deductions").textContent = "Health, gifts, medical";
  $("us-summary-special").textContent = "Local & state taxes";
}
