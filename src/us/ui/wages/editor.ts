import regions from "virtual:us/regions";
import workerSource from "virtual:us/worker";
import { ZodError } from "zod";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { changeHome, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { textBoxes } from "../boxes.ts";
import { regionChart, regionLabel, regionOf } from "../regions/chart.ts";
import { topicEditor } from "../topics/editor.ts";
import type { EstimateRequest, TopicEstimate } from "../topics/estimate.ts";
import type { Region } from "../topics/view.ts";
import { acceptDraft, openedScenario, type WageDraft } from "./draft.ts";
import {
  type Entry,
  enteredIn,
  entryText,
  field,
  maxDependents,
  newEntry,
  numberField,
  readFilingUnit,
  savedEntries,
  showPeople,
} from "./fields.ts";
import { showEstimate } from "./result.ts";
import css from "./wages.css" with { type: "text" };

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

export function wageEditor(
  root: HTMLElement,
  commit: (draft: WageDraft, hash: string) => void,
  refuse: () => void = () => {},
) {
  root.innerHTML = `<style>${css}</style><div class="us-workspace">
    <section class="us-card" id="us-region-chart" aria-labelledby="us-chart-title"></section>
    <section class="us-card"><div class="lbl-row"><h2>Wage household</h2>
    ${info("About US tax estimates", "Estimates assume full-year residence and work in your home jurisdiction and one covered private-sector job per earner. We estimate state income tax paid before refundable credits, as with ordinary withholding. Arkansas uses tax after credits. In DC, enter your actual payment to change it.")}</div>
    <form id="us-form" novalidate>
    <div class="us-pair">${field("home", "Home jurisdiction", "<select CONTROL></select>")}
    ${field(
      "filing",
      "Eligible filing status",
      `<select CONTROL>
      <option value="single">Single</option><option value="head-of-household">Head of household</option>
      <option value="married-filing-jointly">Married filing jointly</option></select>`,
    )}</div>
    <div id="us-adults"></div>
    ${numberField("count", "Number of dependents", maxDependents)}
    <div id="us-dependents"></div></form><section id="us-topics" aria-label="Household assumptions editor"></section></section>
    <section class="us-card us-result" aria-label="Jurisdiction estimates">
      <p id="us-region"></p><h2 id="us-result-home"></h2>
      <div id="us-estimate" role="status"></div>
      <label class="us-destination">Compare with <select id="us-destination"></select></label>
      <div id="us-comparison" role="status"></div></section></div>`;
  const form = $<HTMLFormElement>("us-form");
  const errorMessage = document.createElement("p");
  errorMessage.id = "us-form-error";
  errorMessage.setAttribute("role", "alert");
  const home = $<HTMLSelectElement>("us-home");
  for (const code of jurisdictionSchema.options) home.add(new Option(jurisdictionNames[code], code));
  const results = $("us-estimate");
  const copy = $<HTMLButtonElement>("copy-link");
  const calculator = new CalculationClient<EstimateRequest, TopicEstimate>(workerSource);
  const boxes = textBoxes(root, [form, $("us-topics")], box => (box.form === form ? () => enter(box) : undefined));
  const topics = topicEditor($("us-topics"), boxes, update);
  const chart = regionChart($("us-region-chart"), region => {
    topics.view.region = region;
    update();
  });
  /** The last accepted household. Only accepting another one changes it. */
  let base: UsScenario;
  /** The home on the page, which a refused household hasn't moved to yet. */
  let shownHome: UsScenario["home"];
  /** Finished entries of the wage form that aren't accepted yet, by control name. */
  const entered = new Map<string, Entry>();
  /** What the accepted household holds for each control. */
  let saved: Record<string, Entry> = {};
  const entries = (name: string) =>
    entered.has(name) ? entered.get(name) : name in saved ? saved[name] : newEntry(name);
  /** The household to save and calculate once the current event is over. */
  let unwritten: ReturnType<typeof acceptDraft> | undefined;
  let defaults: Set<string>;
  let generation = 0;
  /** Controls edited since a household was last accepted, latest last. */
  let edits: string[] = [];
  /** The one marked as the reason the whole household is refused. */
  let refused: string | undefined;
  /** The results or chart control that a recalculation took the focus from. */
  let replaced: { area: HTMLElement; name: string } | undefined;

  /** Recalculating replaces these controls. Without this a first click on one while a box is open would be lost. */
  function noteFocus() {
    const el = document.activeElement;
    const area = ["us-region-plot", "us-estimate", "us-comparison"].map(id => $(id)).find(part => part.contains(el));
    if (area && el) replaced = { area, name: controlName(el) };
    else if (el !== document.body) replaced = undefined;
  }
  function returnFocus() {
    if (!replaced || document.activeElement !== document.body) return;
    const { area, name } = replaced;
    replaced = undefined;
    const controls = area.querySelectorAll<HTMLElement>("button, summary, a");
    Array.from(controls)
      .find(el => controlName(el) === name)
      ?.focus({ preventScroll: true });
  }
  // A chart column's name goes on with its amount, which may have changed.
  const controlName = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent).split(" · ")[0];

  /** The box to mark when entries break a rule together: the marked one while the rule is about its person. */
  function culprit(error: unknown) {
    const cause = error instanceof Error && error.cause instanceof ZodError ? error.cause : undefined;
    const path = cause?.issues.find(issue => issue.code === "custom")?.path ?? [];
    const at = path.findIndex(part => part === "adults" || part === "dependents");
    const n = at < 0 ? undefined : path[at + 1];
    const latest = edits.filter(id => document.getElementById(id)).reverse();
    const theirs = latest.filter(id => typeof n !== "number" || id.endsWith(`-${n + 1}`));
    return (
      theirs.find(id => id === refused) ?? theirs.find(id => id.includes(String(path.at(-1)))) ?? theirs[0] ?? latest[0]
    );
  }

  async function calculate(scenario: UsScenario, region: Region, current: number) {
    noteFocus();
    results.textContent = "Calculating…";
    chart.clear("Calculating…");
    try {
      const { destination } = topics.view;
      const comparison = $("us-comparison");
      comparison.replaceChildren();
      const answer = await calculator.calculate({ scenario, destination, chartMembers: regions[region] });
      await boxes.landed();
      if (answer && current === generation) {
        chart.render(answer.chart, scenario.home, destination);
        topics.render(scenario, answer);
        showEstimate(results, answer.home, jurisdictionNames[scenario.home], answer.sources);
        if (destination) {
          showEstimate(comparison, answer.destination, jurisdictionNames[destination], answer.sources);
          const heading = document.createElement("h2");
          heading.textContent = jurisdictionNames[destination];
          comparison.prepend(heading);
        }
        returnFocus();
      }
    } catch {
      if (current === generation) {
        results.textContent = "The estimate could not be calculated for this household.";
        chart.clear(results.textContent);
      }
    }
  }

  /** Accept the finished entries together with the last accepted household, or show why not. */
  function update(edited?: HTMLElement) {
    if (edited) edits = [...edits.filter(id => id !== edited.id), edited.id];
    const selectedHome = jurisdictionSchema.parse(entries("home"));
    if (shownHome !== selectedHome) delete topics.view.region;
    shownHome = selectedHome;
    const from = base.home === selectedHome ? base : changeHome(base, selectedHome);
    topics.setHome(from);
    const homeRegion = regionOf(selectedHome);
    const region = topics.view.region ?? homeRegion;
    chart.select(region, base.year);
    $("us-region").textContent = `${regionLabel(homeRegion)} · ${base.year} · USD`;
    $("us-result-home").textContent = jurisdictionNames[selectedHome];
    const controls = showForm();
    errorMessage.remove();
    for (const el of root.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute("aria-invalid");
    try {
      // A refused edit may have been partly written, so it only ever touches a copy.
      const next = structuredClone(from);
      const read = topics.read({ ...next, filingUnit: readFilingUnit(next.filingUnit, entries) });
      const seeded = controls.map(el => el.name).filter(key => defaults.has(key));
      if (topics.defaultTenure) seeded.push("tenure");
      const view = topics.view;
      const hasView =
        view.region || view.destination || view.topic !== "Household" || view.units !== "us" || view.advanced.length;
      unwritten = acceptDraft(
        { scenario: read, defaults: seeded, ...(hasView && { view: structuredClone(view) }) },
        base,
      );
      base = unwritten.draft.scenario;
      entered.clear();
      saved = savedEntries(base);
      showForm();
      edits = [];
      refused = undefined;
      topics.setInvalid(false);
      topics.accept(base);
      copy.disabled = false;
    } catch (error) {
      topics.setInvalid(true);
      copy.disabled = true;
      let invalid = root.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!invalid) {
        refused = culprit(error);
        invalid = refused ? document.getElementById(refused) : null;
        invalid?.setAttribute("aria-invalid", "true");
      }
      errorMessage.textContent = error instanceof Error ? error.message : "Check the household entries.";
      if (invalid) {
        (invalid.closest("label") ?? invalid).after(errorMessage);
        invalid.setAttribute("aria-describedby", errorMessage.id);
      } else form.append(errorMessage);
    }
    boxes.afterEvent(write);
  }

  /** Save, link and calculate what the event led to. A click can finish one box and also make a refused change. */
  function write() {
    const accepted = unwritten;
    unwritten = undefined;
    const current = ++generation;
    if (accepted) commit(accepted.draft, accepted.hash);
    if (!errorMessage.isConnected) {
      void calculate(base, topics.view.region ?? regionOf(base.home), current);
      return;
    }
    calculator.cancel();
    $("us-comparison").replaceChildren();
    $("share-fallback").hidden = true;
    $("share-status").textContent = "";
    results.textContent = "Complete the household entries to see your estimate.";
    chart.clear(results.textContent);
    refuse();
  }

  /** Show every entry of the wage form, except in a box that is being typed in. */
  function showForm() {
    const names = () => Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]"));
    const before = new Set(names().map(el => el.name));
    showPeople(entries);
    const controls = names();
    const after = new Set(controls.map(el => el.name));
    for (const name of before) {
      if (after.has(name)) continue;
      entered.delete(name);
      defaults.delete(name);
    }
    for (const control of controls) {
      const { name } = control;
      const entry = entries(name);
      // A person who isn't in the household yet starts with the editor's defaults.
      if (!before.has(name) && entry !== undefined && !(name in saved)) defaults.add(name);
      if (control instanceof HTMLSelectElement) control.value = String(entry);
      else if (control.type === "checkbox") control.checked = entry === true;
      else {
        const text = entryText(control, entry);
        if (text !== undefined) boxes.show(control, text);
      }
      const origin = $(`us-origin-${name}`);
      control.setAttribute("aria-describedby", origin.id);
      origin.textContent = control.value === "" ? "" : defaults.has(name) ? "Default" : "User-entered";
    }
    return controls;
  }

  /** Record what one control holds, and nothing else. */
  function enter(control: HTMLInputElement | HTMLSelectElement) {
    defaults.delete(control.name);
    entered.set(control.name, enteredIn(control));
    update(control);
  }

  form.addEventListener("submit", e => e.preventDefault());
  form.addEventListener("change", ({ target }) => {
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target.type === "checkbox"))
      enter(target);
  });

  return {
    restore(draft: WageDraft) {
      boxes.discard();
      entered.clear();
      edits = [];
      refused = undefined;
      base = openedScenario(draft.scenario);
      saved = savedEntries(base);
      shownHome = base.home;
      defaults = new Set(draft.defaults);
      topics.restore(draft.view, defaults.has("tenure"));
      $("us-adults").replaceChildren();
      $("us-dependents").replaceChildren();
      update();
    },
    suspend() {
      generation++;
      calculator.cancel();
      copy.disabled = false;
    },
  };
}
