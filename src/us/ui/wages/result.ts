import type { WageEstimate } from "./estimate.ts";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

export function showEstimate(root: HTMLElement, estimate: WageEstimate, home: string) {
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
    const gaps = element("details");
    gaps.append(element("summary", "Coverage gaps"));
    const list = element("ul");
    for (const gap of tax.gaps) list.append(element("li", gap.reason));
    gaps.append(list);
    root.append(gaps);
  }
  const details = element("details");
  details.append(element("summary", "Household assumptions"));
  const rows = element("dl");
  for (const { label, input, sources } of estimate.assumptions) {
    const term = element("dt", label);
    rows.append(term);
    if (input.status !== "available") {
      rows.append(element("dd", input.reason));
      continue;
    }
    const value = input.unit.startsWith("USD") ? dollars.format(input.value) : quantity.format(input.value);
    const unit = input.unit.replace("USD", "");
    const amount = element("dd", `${value}${unit.startsWith("/") || !unit ? "" : " "}${unit} · ${input.origin}`);
    if (input.origin === "Default") {
      const tip = element("button", "i");
      tip.type = "button";
      tip.className = "info";
      tip.setAttribute("aria-label", `Source for ${label.toLowerCase()}`);
      const { evidence } = input;
      tip.dataset.tip = [evidence.estimated ? "Estimated." : "", ...sources, evidence.vintage, evidence.derivation]
        .filter(Boolean)
        .join(" ");
      term.append(" ", tip);
    }
    rows.append(amount);
  }
  details.append(rows);
  root.append(details);
}
