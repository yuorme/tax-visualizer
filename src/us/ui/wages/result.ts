import { displayEfficiency } from "../../../ui/driving-units.ts";
import type { Evidence, ResolvedInput } from "../../contracts/values.ts";
import { evidenceText } from "../topics/evidence.ts";
import type { WageEstimate } from "./estimate.ts";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

function assumptionValue(input: Extract<ResolvedInput, { status: "available" }>) {
  if (input.unit === "L/100km") return `${quantity.format(displayEfficiency(input.value, "us"))} US mpg`;
  if (input.unit === "miles/year") return `${Math.round(input.value).toLocaleString("en-US")} miles/year`;
  if (input.unit.startsWith("USD")) return dollars.format(input.value) + input.unit.slice(3);
  return `${quantity.format(input.value)} ${input.unit}`;
}

function coverageReason(reason: string) {
  const fragment = document.createDocumentFragment();
  const issue = reason.match(/https:\/\/github\.com\/yuorme\/tax-visualizer\/issues\/(\d+)$/);
  if (issue) {
    const link = element("a", `Issue #${issue[1]}`);
    link.href = issue[0];
    fragment.append(reason.slice(0, issue.index), link);
  } else fragment.append(reason);
  return fragment;
}

function disclosure(root: HTMLElement, title: string, key: string, initiallyOpen = false) {
  const details = element("details");
  const summary = element("summary", title);
  details.append(summary);
  details.open = root.dataset[key] === undefined ? initiallyOpen : root.dataset[key] === "true";
  // The click may also finish a box, which replaces the results before they report the toggle.
  summary.onclick = () => {
    root.dataset[key] = String(!details.open);
  };
  details.ontoggle = () => {
    if (details.isConnected) root.dataset[key] = String(details.open);
  };
  return details;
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
    term.append(" ", tip);
  }
  return term;
}

export function showEstimate(root: HTMLElement, estimate: WageEstimate, home: string, sources: Record<string, string>) {
  root.replaceChildren();
  if (estimate.status === "missing") {
    root.append(element("h3", "Coverage gap"), element("p", `No jurisdiction data is available for ${home}.`));
    return;
  }
  const { tax } = estimate;
  const total = tax.status === "complete";
  root.append(element("h3", total ? "Estimated yearly tax" : "Known yearly tax subtotal"));
  const amount = element("p", dollars.format(total ? tax.netYearlyTax : tax.knownTaxSubtotal));
  amount.className = "us-total";
  root.append(amount);
  if (tax.status === "incomplete") {
    const gaps = disclosure(root, "Coverage gaps", "showGaps");
    const list = element("ul");
    for (const gap of tax.gaps) {
      const item = element("li");
      item.append(coverageReason(gap.reason));
      list.append(item);
    }
    gaps.append(list);
    root.append(gaps);
  }
  const answers = [...estimate.assumedAnswers];
  if (estimate.ohioHistory)
    answers.push({
      control: "ohPriorLumpSumRetirementCredit",
      label: "Prior Ohio retirement credit",
      effective: "No past claim",
      note: estimate.ohioHistory,
    });
  const local = disclosure(root, "Jurisdiction taxes", "showLocal", true);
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
    const wilmingtonWage = id === "city-income" && line.jurisdiction === "US-DE" && line.householdLocal;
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
    if (line.amount === undefined) amount.append(coverageReason(line.reason));
    else {
      amount.textContent = split
        ? `${cents.format(line.amount)} · ${split}`
        : `${dollars.format(line.amount)}${rate}${origin}`;
      if (line.assumption && !occupationalFee && !wilmingtonWage) amount.append(` · ${line.assumption}`);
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
  for (const { label, effective, note } of answers)
    lines.append(termWithSource(label, undefined, sources, note), element("dd", `${effective} assumed`));
  local.append(lines);
  root.append(local);
  const details = disclosure(root, "Household assumptions", "showAssumptions");
  const rows = element("dl");
  for (const { label, input } of estimate.assumptions) {
    rows.append(termWithSource(label, "evidence" in input ? input.evidence : undefined, sources));
    if (input.status !== "available") {
      rows.append(element("dd", input.reason));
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
        : gallons.gaps.map(g => g.reason).join(" "),
    ),
  );
  details.append(rows);
  root.append(details);
}
