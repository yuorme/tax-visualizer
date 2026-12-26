// All 51 places at once: grouped by region, lowest total first. On a phone each region is a row. A wide screen fits two
// or three regions side by side and splits each column by type of tax.
import regions from "virtual:us/regions";
import { bindChartKeys } from "../../../ui/chart-keys.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, must, qs } from "../../../ui/dom.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { StateResult, UsLine } from "../../results.ts";
import { shell } from "../shell.ts";
import { needOf } from "../topics/cards.ts";
import type { Region } from "../topics/view.ts";
import css from "./regions.css" with { type: "text" };

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const whole = (n: number) => Math.sign(n) * Math.round(Math.abs(n)) || 0;
export const usd = (n: number) => dollars.format(whole(n)).replace("-", "−");
const compact = (n: number) => (Math.abs(n) < 1000 ? String(whole(n)) : `${whole(n / 1000)}k`).replace("-", "−");

/** The types of tax in the order of the Canadian chart, with its colours. */
export const taxTypes: readonly { line: UsLine; label: string; colour: string }[] = [
  { line: "fed", label: "Federal income tax", colour: "f" },
  { line: "state", label: "State income tax", colour: "p" },
  { line: "local", label: "City and county income tax", colour: "c" },
  { line: "payroll", label: "Social Security and other payroll tax", colour: "y" },
  { line: "sales", label: "Sales tax", colour: "s" },
  { line: "property", label: "Property tax", colour: "h" },
  { line: "fuel", label: "Gas tax", colour: "g" },
];

const regionNames: Record<Region, string> = {
  northeast: "Northeast",
  "south-atlantic": "South Atlantic",
  "south-central": "South Central",
  midwest: "Midwest",
  west: "West",
};
const order: readonly Region[] = ["northeast", "south-atlantic", "south-central", "midwest", "west"];
export const everyState = order.flatMap(region => [...regions[region]]);

/** With this few totals, the lowest and highest say nothing about the country. */
export const fewTotals = 25;
const pick = ({ left, top }: DOMRect) => ({ left, top });

/** Why a state has no total, in a sentence. */
export function whyNone(state: StateResult) {
  const name = jurisdictionNames[state.jurisdiction];
  if (state.status === "withheld")
    return `We’re still checking our ${name === "District of Columbia" ? "DC" : name} numbers, so there’s no total yet.`;
  if (state.status === "complete") return "";
  const [first, ...more] = state.questions;
  const need = first ? needOf(first.path, first.reason) : "one more answer";
  return `${name} needs ${need}${more.length ? `, and ${more.length} more ${more.length === 1 ? "answer" : "answers"}` : ""}.`;
}

export function stateChart(root: HTMLElement, pin: HTMLElement, choose: (state: Jurisdiction) => void) {
  root.innerHTML = `<style>${css}</style>
    <button type="button" class="linkbtn" id="us-show-amounts">Exact amounts</button>
    <div id="us-region-plot" role="group" aria-label="Yearly tax in every state, by region, lowest first"></div>
    <div id="us-amounts" role="group" aria-label="Exact yearly tax in every state, by region, lowest first" hidden></div>
    <p id="us-chart-status" role="status"></p>
    <div class="legend us-types">${taxTypes
      .map(
        t =>
          `<span><i class="sw us-${t.colour}"></i>${t.label.replace("Social Security and other payroll tax", "Payroll taxes")}</span>`,
      )
      .join("")}<span><i class="sw sw-ben"></i>Credits paid back to you</span></div>
    <div class="legend"><span><i class="sw us-home-colour"></i>Home</span><span><i class="sw us-away-colour"></i>Compared</span>
      <span class="us-key-none"><i class="sw us-none"></i>No total yet</span><span>Tap a state to compare it</span></div>`;
  pin.innerHTML = `<span class="us-pin-totals"></span><span class="us-pin-bars" aria-hidden="true"></span><span class="sr-only"> Back to the chart</span>`;
  const plot = $("us-region-plot");
  const status = $("us-chart-status");
  const pinBars = qs(pin, ".us-pin-bars");
  const columns = new Map<Jurisdiction, HTMLButtonElement>();
  const slivers = new Map<Jurisdiction, HTMLElement>();
  const amounts = $("us-amounts");
  const lines = new Map<Jurisdiction, HTMLButtonElement>();
  const groups = new Map<Region, { row: HTMLElement; pinned: HTMLElement; list: HTMLElement }>();
  for (const region of order) {
    const row = document.createElement("div");
    row.className = "us-region";
    row.dataset.region = region;
    row.style.setProperty("--states", String(regions[region].length));
    const name = document.createElement("span");
    name.className = "us-region-name";
    name.textContent = regionNames[region];
    row.append(name);
    const pinned = document.createElement("span");
    pinned.style.setProperty("--states", String(regions[region].length));
    const heading = document.createElement("h3");
    heading.textContent = regionNames[region];
    const list = document.createElement("div");
    const part = document.createElement("section");
    part.append(heading, list);
    amounts.append(part);
    for (const state of regions[region]) {
      const line = document.createElement("button");
      line.type = "button";
      line.className = "code us-amount";
      line.dataset.state = state;
      line.append(document.createElement("span"), " ", document.createElement("b"));
      line.onclick = () => choose(state);
      lines.set(state, line);
      list.append(line);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "code us-col";
      button.dataset.state = state;
      button.innerHTML = `<span class="us-col-plot" aria-hidden="true"><span class="us-stack">${taxTypes
        .map(t => `<i class="us-${t.colour}"></i>`)
        .join(
          "",
        )}</span><i class="us-ben"></i><i class="us-net"></i><span class="us-col-value"></span></span> <span class="us-col-code">${state.slice(3)}</span>`;
      button.onclick = () => {
        choose(state);
        // A finger covers the chart, and the total or what it needs has just appeared above it.
        if (matchMedia("(hover: none)").matches) shell().hideTip();
      };
      columns.set(state, button);
      const sliver = document.createElement("i");
      sliver.dataset.state = state;
      slivers.set(state, sliver);
      row.append(button);
      pinned.append(sliver);
    }
    plot.append(row);
    pinBars.append(pinned);
    groups.set(region, { row, pinned, list });
  }
  bindChartKeys(plot);
  bindChartKeys(amounts);
  // The amounts are a list, so the keys that go up and down move through it too.
  amounts.addEventListener("keydown", event => {
    const step = { ArrowUp: "ArrowLeft", ArrowDown: "ArrowRight" }[event.key];
    if (!step) return;
    event.preventDefault();
    event.target?.dispatchEvent(new KeyboardEvent("keydown", { key: step, bubbles: true }));
  });
  const swap = $("us-show-amounts");
  swap.onclick = () => {
    const show = !plot.hidden;
    amounts.hidden = !show;
    plot.hidden = show;
    root.classList.toggle("is-amounts", show);
    swap.textContent = show ? "Back to the bars" : "Exact amounts";
  };

  function clear(message: string) {
    if (plot.querySelector('[aria-describedby="tip"]')) shell().hideTip();
    root.classList.add("is-empty");
    status.textContent = message;
  }

  const openTip = () => plot.querySelector<HTMLElement>('[aria-describedby="tip"]');
  /** An open note never outlives the household it was about. It follows its column, or closes if that has moved. */
  function followTip(was: { column: HTMLElement; left: number; top: number } | undefined) {
    const now = openTip();
    if (!now) return;
    const { left, top } = now.getBoundingClientRect();
    if (was?.column === now && was.left === left && was.top === top) $("tip").textContent = now.dataset.tip ?? "";
    else shell().hideTip();
  }

  /** Lowest total first. The states without one follow, in the order of their names. */
  function sort(states: ReadonlyMap<Jurisdiction, StateResult>) {
    const active = document.activeElement;
    /** Put a region's places in order, unless they are in it already. */
    const place = (parent: HTMLElement, places: Jurisdiction[], from: ReadonlyMap<Jurisdiction, HTMLElement>) => {
      const now = Array.from(parent.querySelectorAll<HTMLElement>("[data-state]"), el => el.dataset.state);
      if (now.join() !== places.join()) parent.append(...places.map(state => must(from.get(state), "place")));
    };
    const total = (state: Jurisdiction) => states.get(state)?.netTax ?? Number.POSITIVE_INFINITY;
    for (const [region, { row, pinned, list }] of groups) {
      const sorted = [...regions[region]].sort((a, b) => {
        const [x, y] = [total(a), total(b)];
        return x === y ? a.localeCompare(b) : x - y;
      });
      place(row, sorted, columns);
      place(pinned, sorted, slivers);
      place(list, sorted, lines);
    }
    if (active instanceof HTMLElement && active !== document.activeElement && root.contains(active))
      active.focus({ preventScroll: true });
  }

  return {
    clear,
    render(
      results: readonly StateResult[],
      home: Jurisdiction,
      away: Jurisdiction | undefined,
      notes: ReadonlyMap<Jurisdiction, string | undefined>,
    ) {
      root.classList.remove("is-empty");
      const column = openTip();
      const tipAt = column ? { column, ...pick(column.getBoundingClientRect()) } : undefined;
      const states = new Map(results.map(state => [state.jurisdiction, state]));
      sort(states);
      const done = results.filter(state => state.status === "complete");
      const low = Math.min(0, ...done.map(state => state.netTax));
      const high = Math.max(1, ...done.map(state => state.grossTax));
      const highNet = Math.max(1, ...done.map(state => state.netTax));
      const entry = columns.has(home) ? home : everyState[0];
      for (const [code, button] of columns) {
        const state = states.get(code);
        const sliver = must(slivers.get(code), "pinned bar");
        const name = jurisdictionNames[code];
        const role = code === home ? " (home)" : code === away ? " (compared)" : "";
        const line = must(lines.get(code), "exact amount");
        for (const [el, group] of [
          [button, plot],
          [line, amounts],
        ])
          if (!group.contains(document.activeElement)) el.tabIndex = code === entry ? 0 : -1;
        qs(line, "span").textContent = code === "US-DC" ? "Washington, DC" : name;
        qs(line, "b").textContent = state?.status === "complete" ? usd(state.netTax) : "No total";
        line.setAttribute(
          "aria-label",
          `${qs(line, "span").textContent} ${qs(line, "b").textContent}${role}${state?.status === "complete" ? " per year" : ""}`,
        );
        for (const el of [button, sliver, line]) {
          el.classList.toggle("is-home", code === home);
          el.classList.toggle("is-dest", code === away);
          el.classList.toggle("is-none", state?.status !== "complete");
        }
        const value = qs(button, ".us-col-value");
        if (state?.status !== "complete") {
          value.textContent = "";
          button.dataset.tip = state ? whyNone(state) : `${name} has no data.`;
          button.setAttribute("aria-label", `${code.slice(3)} · ${name}${role}: no total yet. ${button.dataset.tip}`);
          sliver.removeAttribute("style");
          continue;
        }
        const set = (el: HTMLElement, from: number, to: number, top: number) => {
          const span = top - low;
          el.style.bottom = `${((Math.min(from, to) - low) / span) * 100}%`;
          el.style.height = `${(Math.abs(to - from) / span) * 100}%`;
        };
        const { netTax, grossTax, ledger } = state;
        // The stack is built from the bottom up, and refunds are the band that comes off its top.
        const stack = qs(button, ".us-stack");
        set(stack, 0, grossTax, high);
        for (const { line, colour } of taxTypes)
          qs<HTMLElement>(stack, `.us-${colour}`).style.flexGrow = String(Math.max(0, ledger[line].amount));
        const band = qs(button, ".us-ben");
        set(band, netTax, grossTax, high);
        band.hidden = grossTax - netTax < 1;
        set(qs(button, ".us-net"), 0, netTax, highNet);
        button.classList.toggle("is-negative", netTax < 0);
        button.style.setProperty("--top", `${((grossTax - low) / (high - low)) * 100}%`);
        button.style.setProperty("--top-net", `${((Math.max(0, netTax) - low) / (highNet - low)) * 100}%`);
        value.textContent = compact(netTax);
        set(sliver, 0, netTax, highNet);
        const parts = taxTypes
          .filter(t => Math.abs(ledger[t.line].amount) >= 1)
          .map(t => `${t.label} ${usd(ledger[t.line].amount)}`);
        if (Math.abs(ledger.benefits.amount) >= 1)
          parts.push(`Credits paid back to you ${usd(ledger.benefits.amount)}`);
        const note = notes.get(code);
        if (note) parts.push(note);
        button.dataset.tip = [`${name}${role}: ${usd(netTax)} a year`, ...parts].join("\n");
        button.setAttribute(
          "aria-label",
          `${value.textContent} ${code.slice(3)} · ${name}${role}: ${usd(netTax)} a year${note ? `. ${note}` : ""}`,
        );
      }
      followTip(tipAt);
      const last = [...done].sort((a, b) => a.netTax - b.netTax).at(-1);
      const none = results.filter(state => state.status === "blank").length;
      const text = [];
      if (last && done.length > fewTotals)
        text.push(`Highest: ${jurisdictionNames[last.jurisdiction]}, ${usd(last.netTax)}.`);
      const waiting = results.filter(state => state.status === "withheld").map(whyNone);
      if (none)
        text.push(
          none > 6
            ? `${none} states need an answer first. Tap one to see what it needs.`
            : `${new Intl.ListFormat("en-US").format(results.filter(s => s.status === "blank").map(s => jurisdictionNames[s.jurisdiction]))} ${none === 1 ? "needs" : "need"} an answer first.`,
        );
      status.textContent = [...text, ...waiting].join(" ");
    },
    /** What the bar at the top of a phone says once the totals have scrolled away. `note` is the difference, or why the
     * totals aren't this household's yet. */
    pinned(totals: readonly { name: string; total: string; role: "home" | "away" }[], note: string) {
      const line = qs(pin, ".us-pin-totals");
      line.replaceChildren(
        ...totals.map(({ name, total, role }) => {
          const part = document.createElement("span");
          part.innerHTML = `<i class="sw us-${role}-colour"></i>`;
          const amount = document.createElement("b");
          amount.textContent = total;
          part.append(`${name} `, amount, " ");
          return part;
        }),
      );
      if (note) {
        const part = document.createElement("span");
        part.className = "us-pin-note";
        part.textContent = note;
        line.append(part);
      }
    },
  };
}
