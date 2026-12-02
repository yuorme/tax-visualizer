import { signedMoney as money, pct } from "./format.ts";

/** How a comparison row is shown: tax, rate (pp), money left (income) or benefits and credits (credit). */
type Kind = "tax" | "pp" | "income" | "credit";
// Difference cell: for tax, lower is better; for benefits and money left over, higher is better
export const differenceCell = (a: number, b: number, kind: Kind) => {
  const d = b - a;
  if (kind === "pp") {
    const v = d * 100;
    return Math.abs(v) < 0.05
      ? `<td class="r">–</td>`
      : `<td class="r ${v < 0 ? "better" : "worse"}">${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} pts</td>`;
  }
  if (Math.abs(d) < 0.5) return `<td class="r">–</td>`;
  const good = kind === "income" ? d > 0 : d < 0;
  return `<td class="r ${good ? "better" : "worse"}">${d > 0 ? "+" : "−"}${money(Math.abs(d))}</td>`;
};
export const formatCell = (v: number, kind: Kind) =>
  kind === "pp" ? pct(v) : kind === "credit" ? (v < -0.5 ? `−${money(-v)}` : money(0)) : money(v);
export const comparisonRow = (label: string, a: number, b: number, kind: Kind = "tax", cls = "") =>
  `<tr class="${cls}"><td>${label}</td><td class="r">${formatCell(a, kind)}</td><td class="r">${formatCell(b, kind)}</td>${differenceCell(a, b, kind)}</tr>`;

interface JurisdictionHeader {
  code: string;
  name: string;
}

export function comparisonTable(home: JurisdictionHeader, destination: JurisdictionHeader, rows: string) {
  const header = ({ name, code }: JurisdictionHeader) =>
    `<th scope="col" class="r" aria-label="${name}"><span class="province-name">${name}</span><span class="province-code">${code}</span></th>`;
  return `<div class="cmp-wrap"><table class="cmp">
      <thead><tr><th scope="col">Tax or benefit</th>${header(home)}${header(destination)}<th scope="col" class="r">Difference</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}
