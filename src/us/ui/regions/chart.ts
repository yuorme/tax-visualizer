import regions from "virtual:us/regions";
import { bindChartKeys } from "../../../ui/chart-keys.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, must } from "../../../ui/dom.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { StateResult } from "../../results.ts";
import { shell } from "../shell.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import { type Region, regionSchema } from "../topics/view.ts";
import { element, money } from "../words.ts";
import css from "./regions.css" with { type: "text" };

const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const regionLabel = (region: Region) =>
  region
    .split("-")
    .map(word => word[0].toUpperCase() + word.slice(1))
    .join(" ");
export const regionOf = (home: Jurisdiction) =>
  must(
    regionSchema.options.find(region => regions[region].some(code => code === home)),
    "US region",
  );

/** Each region uses the same zero line and scale in the nationwide view. Only finished amounts are ranked. */
export function regionChart(
  root: HTMLElement,
  select: (region: Region) => void,
  compare: (code: Jurisdiction) => void,
) {
  root.innerHTML = `<style>${css}</style>
    <div class="us-chart-header">
      <select class="prov-select" id="us-region-picker" aria-label="Chart region"></select>
      <b id="us-all-title" hidden></b>
      <button class="linkbtn" id="us-breakdown" type="button">Tax breakdown</button>
      <span><span id="us-order">Lowest first</span> <button class="info" type="button" aria-label="About the state chart"
        data-tip="Choose a state to compare it with home. Each region starts with the lowest yearly tax. A question mark means there’s an answer you can give. Stripes mean we can’t calculate a total yet. Select the state to see why. Use the left and right arrow keys to explore, then Enter to select.">i</button></span>
    </div>
    <div id="us-region-plot" class="net-view" role="group" aria-label="Estimated yearly tax by state"></div>
    <div id="us-chart-status" role="status"></div>`;
  const picker = $<HTMLSelectElement>("us-region-picker");
  const plot = $("us-region-plot");
  const status = $("us-chart-status");
  for (const region of regionSchema.options) picker.add(new Option(regionLabel(region), region));
  picker.onchange = () => select(regionSchema.parse(picker.value));
  bindChartKeys(plot);
  let all = false;
  let answer: TopicEstimate | undefined;
  let home: Jurisdiction;
  let destination: Jurisdiction | undefined;
  let reasons: ReadonlyMap<Jurisdiction, string>;

  function draw() {
    if (!answer) return;
    const focus = plot.querySelector<HTMLButtonElement>(":focus")?.dataset.state;
    if (plot.querySelector('[aria-describedby="tip"]')) shell().hideTip();
    const selected = all ? regionSchema.options : [regionSchema.parse(picker.value)];
    const states = answer.states.filter(s => selected.includes(regionOf(s.jurisdiction)));
    const amounts = states.flatMap(s => (s.canOrder ? [s.netTax] : []));
    const lowest = states.find(s => s.canOrder && s.netTax === Math.min(...amounts));
    $("us-all-title").textContent = lowest?.canOrder
      ? `Lowest estimate · ${jurisdictionNames[lowest.jurisdiction]} ${money(lowest.netTax)}`
      : "No complete estimates yet";
    plot.classList.toggle(
      "us-long-amounts",
      amounts.some(n => money(n).length > 7),
    );
    const low = Math.min(0, ...amounts);
    const high = Math.max(0, ...amounts);
    const span = high - low || 1;
    const pos = (value: number) => `${(100 * (value - low)) / span}%`;
    const assumptions = new Set(answer.chart.filter(c => c.assumption).map(c => c.jurisdiction));
    const entry = [focus, destination, home].find(id => states.some(s => s.jurisdiction === id));
    const chart = document.createDocumentFragment();
    let first: HTMLButtonElement | undefined;
    let current: HTMLButtonElement | undefined;
    for (const region of selected) {
      const group = element("div", undefined, "us-row");
      const title = regionLabel(region);
      if (all) group.append(element("div", title, "us-row-label"));
      const grid = element("div", undefined, "cc-grid");
      const base = element("i", undefined, "base");
      base.style.bottom = pos(0);
      grid.append(base);
      if (!all) {
        for (const n of [0.5, 1]) {
          const line = element("i");
          line.style.bottom = `${n * 100}%`;
          if (low + n * span !== 0) grid.append(line);
        }
      }
      const columns = element("div", undefined, "cc-cols");
      columns.setAttribute("role", "group");
      columns.setAttribute("aria-label", title);
      const ordered = states
        .filter(s => regionOf(s.jurisdiction) === region)
        .sort((a, b) =>
          a.canOrder && b.canOrder
            ? a.netTax - b.netTax
            : Number(b.canOrder) - Number(a.canOrder) ||
              Number(a.status === "withheld") - Number(b.status === "withheld") ||
              a.jurisdiction.localeCompare(b.jurisdiction),
        );
      for (const state of ordered) {
        const code = state.jurisdiction;
        const button = column(state, home, destination, assumptions.has(code), pos, span, all, reasons.get(code));
        button.onclick = () => {
          shell().hideTip();
          if (code !== home) compare(code);
        };
        columns.append(button);
        first ??= button;
        if (code === entry) current = button;
      }
      const wrap = element("div", undefined, "cc-plot");
      wrap.append(grid, columns);
      group.append(wrap);
      chart.append(group);
    }
    const stop = current ?? first;
    if (stop) stop.tabIndex = 0;
    plot.style.minHeight = "";
    plot.replaceChildren(chart);
    if (focus) {
      stop?.focus({ preventScroll: true });
      // Restoring focus after a tap would reopen the tip over the form.
      if (matchMedia("(pointer: coarse)").matches) shell().hideTip();
    }
    status.replaceChildren();
    if (states.some(s => !s.canOrder && !reasons.has(s.jurisdiction)))
      status.append(element("span", "? Needs an answer"));
    if (states.some(s => reasons.has(s.jurisdiction)))
      status.append(element("span", "Not available yet", "us-stripes"));
    if (states.some(s => s.canOrder && assumptions.has(s.jurisdiction)))
      status.append(element("span", "* Assumptions"));
  }

  return {
    select(region: Region) {
      picker.value = region;
    },
    expand(expanded: boolean) {
      all = expanded;
      picker.hidden = all;
      $("us-all-title").hidden = !all;
      $("us-order").hidden = all;
      $("us-breakdown").hidden = all;
      plot.classList.toggle("us-all", all);
      draw();
    },
    clear(message: string) {
      if (plot.querySelector('[aria-describedby="tip"]')) shell().hideTip();
      if (answer) plot.style.minHeight = `${plot.offsetHeight}px`;
      answer = undefined;
      plot.replaceChildren();
      status.textContent = message;
    },
    render(
      next: TopicEstimate,
      local: Jurisdiction,
      unavailable: ReadonlyMap<Jurisdiction, string>,
      away?: Jurisdiction,
    ) {
      answer = next;
      reasons = unavailable;
      home = local;
      destination = away;
      draw();
    },
  };
}

function column(
  state: StateResult,
  home: Jurisdiction,
  destination: Jurisdiction | undefined,
  assumed: boolean,
  pos: (value: number) => string,
  span: number,
  all: boolean,
  why?: string,
) {
  const id = state.jurisdiction;
  const code = id.slice(3);
  const role = id === home ? "home" : id === destination ? "dest" : "";
  const label = role === "home" ? " (home)" : role ? " (comparison)" : "";
  const detail = state.canOrder
    ? money(state.netTax) + (assumed ? " with assumed answers" : "")
    : (why ?? "Needs an answer");
  const button = element("button", undefined, "code col us-chart-column");
  button.type = "button";
  button.tabIndex = -1;
  button.dataset.state = id;
  button.dataset.tip = `${jurisdictionNames[id]}${label} · ${detail}`;
  button.setAttribute(
    "aria-label",
    all && state.canOrder
      ? `${code}${assumed ? "*" : ""} ${detail} · ${jurisdictionNames[id]}${label}`
      : `${code} · ${button.dataset.tip}`,
  );
  button.setAttribute("aria-pressed", String(role === "dest"));
  if (role) button.classList.add(`is-${role}`);
  const track = element("span", undefined, "col-plot");
  track.setAttribute("aria-hidden", "true");
  const caption = element("span", code, "us-code");
  if (state.canOrder) {
    const total = state.netTax;
    const bar = element("span", undefined, "net-bar");
    bar.style.setProperty("--start", pos(Math.min(0, total)));
    bar.style.setProperty("--length", `${(100 * Math.abs(total)) / span}%`);
    const value = element("span", undefined, "cv");
    value.dataset.amount = all ? money(total) : compact.format(total).replace("-", "−");
    const rounded = short.format(total).replace("-", "−");
    if (rounded.length <= 4) value.dataset.short = rounded;
    value.style.setProperty("--value-position", pos(Math.max(0, total)));
    track.append(bar, value);
    if (assumed) caption.append(element("sup", "*"));
  } else {
    track.append(element("span", why ? "" : "?", why ? "us-empty withheld" : "us-empty blank"));
  }
  button.append(track, caption);
  if (all && state.canOrder) button.append(element("span", money(state.netTax), "us-list-amount"));
  return button;
}
