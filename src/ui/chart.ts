import type { historyComparison } from "../engine/history.ts";
import { $, closest, qs } from "./dom.ts";
import { historyMoney, kMoney, pct, signedMoney } from "./notes.ts";
import { provinceFlags } from "./province-flags.ts";
import type { ChartMetric } from "./scenario-url.ts";

type HistoryProvince = ReturnType<typeof historyComparison>["rows"][number]["provinces"][number];

// The engine's breakdown keys, in stacking order, paired with their chart colours and tooltip labels.
const segments = [
  ["fed", "f", "Federal income tax"],
  ["prov", "p", "Provincial / territorial income tax"],
  ["payroll", "y", "CPP/QPP, EI & health premiums"],
  ["wh", "w", "Foreign tax withheld"],
  ["sales", "s", "Sales tax"],
  ["property", "h", "Property tax"],
  ["fuel", "g", "Fuel tax"],
  ["carbon", "c", "Carbon pricing"],
] as const;
const benefits = ["benefits", "ben", "Benefits and credits"] as const;
type Segment = (typeof segments)[number] | typeof benefits;
export type SegmentKey = Segment[0];

export interface ChartColumn extends HistoryProvince {
  id: string;
  label: string;
  role: "home" | "dest" | undefined;
  /** Both provinces and their difference for this year, in the selected chart metric. */
  comparison?: { label: string; difference: string };
  // Only Nationwide has marginal rates, province flags and detailed single-year tax calculations.
  province?: {
    marginal: number;
    quebec: boolean;
    benefitLabel: string;
    base: number;
    note: (kind: SegmentKey) => string;
  };
}

export const chartTips = new WeakMap<Element, string>();
const compactAmount = new Intl.NumberFormat("en-CA", { notation: "compact", maximumFractionDigits: 0 });
const compactTick = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  notation: "compact",
  maximumFractionDigits: 1,
});

function value(col: ChartColumn, metric: ChartMetric) {
  return metric === "after-tax" ? col.afterTax : metric === "usd" ? col.tax : col.rate;
}
function stackTop(col: ChartColumn, metric: ChartMetric) {
  return metric === "usd" ? col.gross : col.income > 0 ? col.gross / col.income : 0;
}

function renderAxis(columns: ChartColumn[], metric: ChartMetric) {
  const minNet = Math.min(0, ...columns.map(col => value(col, metric)));
  let hi: number, lo: number;
  const ticks: number[] = [];
  if (metric !== "pct") {
    const maxValue = Math.max(1, ...columns.map(col => (metric === "after-tax" ? col.afterTax : col.gross)));
    const step =
      [500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 250000, 500000].find(
        st => Math.ceil((maxValue * 1.04) / st) + Math.ceil((-minNet * 1.04) / st) <= 6,
      ) || (metric === "after-tax" ? Math.max(1e6, 10 ** Math.ceil(Math.log10((maxValue - minNet) / 4))) : 1e6);
    hi = Math.ceil((maxValue * 1.04) / step) * step;
    lo = -Math.ceil((-minNet * 1.04) / step) * step;
    for (let t = lo; t <= hi + 1e-6; t += step) ticks.push(t);
  } else {
    // Start at 40% and widen in 5-point steps to fit the tallest stack.
    const top = Math.max(...columns.map(col => stackTop(col, metric)));
    hi = Math.max(0.4, (Math.ceil((top * 100 + 1) / 5) * 5) / 100);
    lo = minNet < 0 ? -Math.ceil((-minNet + 0.01) * 10) / 10 : 0;
    for (let i = Math.round(lo * 10); i <= Math.round(hi * 10); i++) ticks.push(i / 10);
    if (hi - ticks[ticks.length - 1] > 0.051) ticks.push(hi);
  }
  const span = hi - lo;
  const pos = (n: number) => ((n - lo) / span) * 100;
  const tickLabel = (t: number) => {
    if (metric === "after-tax" || (metric === "usd" && columns[0]?.comparison))
      return compactTick.format(t).replace("-", "−");
    const sign = t < 0 ? "−" : "";
    return sign + (metric === "usd" ? kMoney(Math.abs(t)) : pct(Math.abs(t), 0));
  };
  $("cc-y").innerHTML =
    ticks.map(t => `<span style="top:calc(var(--plot-h) * ${1 - (t - lo) / span})">${tickLabel(t)}</span>`).join("") +
    (columns[0]?.province
      ? '<span class="key" style="top:calc(var(--plot-h) + 24px + var(--flag-row))">marg.</span>'
      : "");
  $("cc-grid").innerHTML = ticks
    .map(t => `<i class="${Math.abs(t) < 1e-9 ? "base" : ""}" style="bottom:${pos(t)}%"></i>`)
    .join("");
  return { span, pos };
}

function valueLabel(net: number, metric: ChartMetric, narrow: boolean, history: boolean) {
  if (metric === "pct") {
    if (history && Math.abs(net) >= 1) return compactAmount.format(net * 100) + (narrow ? "" : "%");
    return narrow ? (net * 100).toFixed(1) : pct(net);
  }
  const sign = net < 0 ? "−" : "";
  const amount = Math.abs(net);
  if (metric === "after-tax" || history) return sign + (narrow ? "" : "$") + compactAmount.format(amount);
  return sign + (narrow ? `${Math.round(amount / 1000)}k` : kMoney(amount));
}

function segmentTip(col: ChartColumn, [key, , name]: Segment) {
  const money = col.comparison ? historyMoney : signedMoney;
  const amount = col.breakdown[key];
  const base = col.province?.base ?? col.income;
  const share = base > 0 ? (key === "benefits" ? -amount : amount) / base : 0;
  const note = col.province?.note(key);
  const formatted = key === "benefits" ? `−${money(-amount)}` : money(amount);
  return `<b>${col.name} · ${name}</b><span class="t-num">${formatted} a year · ${pct(share)} of income</span>
    ${note ? `<span class="t-sub">${note}.</span>` : ""}
    <span class="t-sub t-num">Net total: ${money(col.tax)} · ${pct(col.rate)} of income</span>`;
}

function createColumn(col: ChartColumn) {
  const el = document.createElement("li");
  el.className = "col";
  el.id = col.id;
  const flag = col.province
    ? `<img class="province-flag" src="${provinceFlags[col.code]}" data-province="${col.code}" alt="" aria-hidden="true" width="72" height="52">`
    : "";
  el.innerHTML = `<div class="col-plot"><span class="cv"></span><span class="net-bar"></span><div class="stack">${segments.map(([, c]) => `<i class="${c}"></i>`).join("")}</div><i class="ben"></i></div>
    <button type="button" class="code" tabindex="-1" title="${col.name}">${flag}${col.label}${col.province?.quebec ? "<sup>†</sup>" : ""}</button>${col.province ? '<div class="cm"></div><div class="tag"></div>' : ""}`;
  return el;
}

/** Draw the supplied columns in order. A stable ID preserves the inspected column across input changes. */
export function renderChart(columns: ChartColumn[], metric: ChartMetric, showStack: boolean, narrow: boolean) {
  const ids = new Set(columns.map(col => col.id));
  for (const el of Array.from(list.children)) if (!ids.has(el.id)) el.remove();
  const { pos, span } = renderAxis(columns, metric);
  let longestNegativeLabel = 0;
  for (const [i, col] of columns.entries()) {
    const el = document.getElementById(col.id) ?? createColumn(col);
    if (list.children[i] !== el) list.insertBefore(el, list.children[i] ?? null);
    const net = value(col, metric);
    const netBar = qs(el, ".net-bar");
    netBar.style.bottom = `${pos(Math.min(0, net))}%`;
    netBar.style.height = `${(Math.abs(net) / span) * 100}%`;
    const { province } = col;
    const money = col.comparison ? historyMoney : signedMoney;
    el.classList.toggle("is-home", col.role === "home");
    el.classList.toggle("is-dest", col.role === "dest");
    const roleLabel = col.role === "home" ? " (home)" : col.role === "dest" ? " (destination)" : "";
    const name = col.comparison ? col.name + roleLabel : col.name;
    const description =
      metric === "after-tax"
        ? `${name} · Total income ${money(col.income)} · Net tax ${money(col.tax)} · After-tax income ${money(net)}`
        : `${name} · ${money(col.tax)} net tax · ${pct(col.rate)} of income${province ? ` · ${pct(province.marginal)} marginal` : ` · Total income ${money(col.income)}`}`;
    const comparison = col.comparison;
    const comparisonTip = comparison
      ? `<span class="t-sub t-num">${comparison.label}: <span class="difference">${comparison.difference}</span></span>`
      : "";
    const summaryLabel = comparison ? `${description} · ${comparison.label}: ${comparison.difference}` : description;
    const inspect = qs(el, ".code");
    inspect.setAttribute(
      "aria-label",
      province ? `${col.label}${province.quebec ? "†" : ""} · ${description}` : summaryLabel,
    );
    chartTips.set(inspect, description + comparisonTip);
    chartTips.set(netBar, description + comparisonTip);
    const top = stackTop(col, metric);
    if (metric !== "after-tax") {
      const stack = qs(el, ".stack");
      stack.style.bottom = `${pos(0)}%`;
      stack.style.height = `${(Math.max(0, top) / span) * 100}%`;
      const last = segments.findLast(([key]) => col.breakdown[key] > 0.5) ?? segments[0];
      for (const segment of segments) {
        const [key, c] = segment;
        const seg = qs(el, `.${c}`);
        seg.style.height = `${col.gross > 0 ? (col.breakdown[key] / col.gross) * 100 : 0}%`;
        seg.classList.toggle("end", segment === last);
        chartTips.set(seg, segmentTip(col, segment) + comparisonTip);
      }
      const ben = qs(el, ".ben");
      ben.style.bottom = `${pos(net)}%`;
      ben.style.height = `${((top - net) / span) * 100}%`;
      ben.hidden = -col.breakdown.benefits < 0.5;
      chartTips.set(ben, segmentTip(col, benefits) + comparisonTip);
    }
    const cv = qs(el, ".cv");
    cv.textContent = valueLabel(net, metric, narrow, !!col.comparison);
    cv.classList.toggle("is-negative", net < 0);
    cv.style.setProperty("--value-position", `${pos(net < 0 ? net : Math.max(0, showStack ? top : net))}%`);
    if (net < 0) longestNegativeLabel = Math.max(longestNegativeLabel, cv.textContent.length);
    if (province) {
      qs(el, ".cm").textContent = narrow ? (province.marginal * 100).toFixed(1) : pct(province.marginal);
      qs(el, ".tag").textContent = col.role === "home" ? "home" : col.role === "dest" ? "dest." : "";
      const summary =
        metric === "after-tax"
          ? `after-tax income ${money(net)}`
          : `net ${pct(col.rate)} of income, marginal ${pct(province.marginal)}, total ${money(col.tax)}${-col.breakdown.benefits > 0.5 ? ` after ${money(-col.breakdown.benefits)} of ${province.benefitLabel}` : ""}`;
      el.setAttribute("aria-label", `${col.name}${roleLabel}: ${summary}`);
    } else {
      const breakdown = [...segments, benefits]
        .filter(([key]) => Math.abs(col.breakdown[key]) >= 0.5)
        .map(([key, , name]) => `${name} ${money(col.breakdown[key])}`);
      el.setAttribute("aria-label", [summaryLabel, ...breakdown].join(" · "));
    }
  }
  if (columns.length && !list.querySelector('button[tabindex="0"]')) {
    const first = columns.find(col => col.role === "home") ?? columns[0];
    qs($(first.id), "button.code").tabIndex = 0;
  }
  qs($("results"), ".cc").style.setProperty("--negative-label-length", String(longestNegativeLabel));
}

// Arrow keys follow the displayed order. Tab enters and leaves the chart once.
const list = $("cols");
list.addEventListener("focusin", event => {
  const selected = closest(event.target, "button.code");
  if (selected)
    for (const button of list.querySelectorAll<HTMLButtonElement>("button.code"))
      button.tabIndex = button === selected ? 0 : -1;
});
list.addEventListener("keydown", event => {
  const buttons = [...list.querySelectorAll<HTMLButtonElement>("button.code")];
  if (!(event.target instanceof HTMLButtonElement)) return;
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  const positions: Record<string, number> = {
    ArrowLeft: (index + buttons.length - 1) % buttons.length,
    ArrowRight: (index + 1) % buttons.length,
    Home: 0,
    End: buttons.length - 1,
  };
  if (Object.hasOwn(positions, event.key)) {
    event.preventDefault();
    const button = buttons[positions[event.key]];
    if (button.closest("#history-chart")) button.scrollIntoView({ block: "nearest", inline: "nearest" });
    button.focus();
  }
});
