import regions from "virtual:us/regions";
import workerSource from "virtual:us/worker";
import { ZodError } from "zod";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import { changeHome, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { textBoxes } from "../boxes.ts";
import { editGuard } from "../guard.ts";
import { removePeople } from "../people.ts";
import { regionChart, regionLabel, regionOf } from "../regions/chart.ts";
import { careAgeProblem, careDraftFromScenario } from "../topics/care.ts";
import { topicEditor } from "../topics/editor.ts";
import type { EstimateRequest, TopicEstimate } from "../topics/estimate.ts";
import type { Region, TopicView } from "../topics/view.ts";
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
import { keepUnfinished, readUnfinished, type Unfinished } from "./unfinished.ts";
import css from "./wages.css" with { type: "text" };

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

export function wageEditor(
  root: HTMLElement,
  commit: (draft: WageDraft, hash: string) => void,
  /** The household that was opened can't be calculated, so there are no totals. */
  refuse: () => void = () => {},
) {
  root.innerHTML = `<style>${css}</style><div class="us-workspace">
    <section class="us-card" id="us-region-chart" aria-labelledby="us-chart-title"></section>
    <section class="us-card"><div class="lbl-row"><h2>Wage household</h2>
    ${info("About US tax estimates", "Estimates assume full-year residence and work in your home jurisdiction and one covered private-sector job per earner. We estimate state income tax paid before refundable credits, as with ordinary withholding. Arkansas uses tax after credits. In DC, enter your actual payment to change it. Your household is saved on this device. An unfinished entry stays in this browser tab until you close it or open another household.")}</div>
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
  const guard = editGuard([form, $("us-topics"), $("us-region-chart"), qs(root, ".us-destination")], undo, group =>
    topics.showCareAge(group.replace("care:", "")),
  );
  const topics = topicEditor($("us-topics"), boxes, update, guard.sweep);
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
  /** Everything that Undo goes back to, with the link it was written to. Missing until a household is accepted. */
  let finished: { hash: string; defaults: string[]; view: TopicView } | undefined;
  /** The highest number in the id of anyone who has been removed. */
  let retired: number | undefined;
  /** Something is refused. The page is locked around it. */
  let unfinished = false;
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
        retype();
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
    const controls = showForm();
    errorMessage.remove();
    for (const el of root.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute("aria-invalid");
    try {
      // A refused edit may have been partly written, so it only ever touches a copy.
      const next = structuredClone(from);
      const read = topics.read({ ...next, filingUnit: readFilingUnit(next, entries, retired) });
      const problem = careAgeProblem(read.filingUnit);
      if (problem) {
        guard.include([], [`care:${problem.personId}`]);
        throw new Error(problem.message);
      }
      const highest = Math.max(retired ?? 0, removePeople(base, read));
      const seeded = controls.map(el => el.name).filter(key => defaults.has(key));
      if (topics.defaultTenure) seeded.push("tenure");
      const view = structuredClone(topics.view);
      const hasView =
        view.region || view.destination || view.topic !== "Household" || view.units !== "us" || view.advanced.length;
      unwritten = acceptDraft(
        { scenario: read, defaults: seeded, ...(hasView && { view }), ...(highest && { retired: highest }) },
        base,
      );
      base = unwritten.draft.scenario;
      finished = { hash: unwritten.hash, defaults: [...defaults], view };
      retired = highest;
      unfinished = false;
      entered.clear();
      saved = savedEntries(base);
      guard.release();
      showForm();
      edits = [];
      refused = undefined;
      topics.accept(base, highest);
      copy.disabled = false;
    } catch (error) {
      unfinished = true;
      topics.refuse();
      let invalid = root.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!invalid) {
        refused = culprit(error);
        invalid = refused ? document.getElementById(refused) : null;
        if (invalid?.matches("input, select")) invalid.setAttribute("aria-invalid", "true");
      }
      errorMessage.textContent = error instanceof Error ? error.message : "Check the household entries.";
      hold(invalid);
    }
    const region = (unfinished ? finished?.view : topics.view)?.region ?? regionOf(base.home);
    chart.select(region, base.year);
    $("us-region").textContent = `${regionLabel(regionOf(base.home))} · ${base.year} · USD`;
    $("us-result-home").textContent = jurisdictionNames[base.home];
    boxes.afterEvent(write);
  }

  /** Put the reason at the refused box and lock the page around its group. */
  function hold(invalid: HTMLElement | null) {
    const edited = edits.flatMap(id => document.getElementById(id) ?? []);
    const marked = invalid ? [...edited, invalid] : edited;
    guard.include(marked);
    const at = invalid ?? edited.at(-1);
    const placeError = () => {
      if (at?.isConnected && at instanceof HTMLFormElement) at.append(errorMessage);
      else if (at?.isConnected) (at.closest("label") ?? at).after(errorMessage);
      else form.append(errorMessage);
      return errorMessage;
    };
    if (invalid) invalid.setAttribute("aria-describedby", errorMessage.id);
    const care = guard.groups.find(group => group.startsWith("care:"));
    const shown = !care || topicBox(care);
    guard.hold({
      ...describe(edited[0] ?? invalid),
      // A household that was opened with a problem may need more than one repair, and has no earlier totals to keep.
      lock: !!finished,
      canUndo: !!finished,
      ...(care && !shown && { elsewhere: { group: care, label: "age during care" } }),
      place: placeError,
    });
    // The visitor may have moved on to a control that has just been locked.
    if (document.activeElement?.matches(":disabled")) at?.focus({ preventScroll: true });
  }
  const topicBox = (group: string) =>
    $("us-topics")
      .querySelector(`[data-group="${CSS.escape(group)}"]`)
      ?.getClientRects().length;

  /** Name a control, and what the last accepted household holds there. */
  function describe(control: HTMLElement | null | undefined): { name: string; value?: string } {
    if (!control) return { name: "This change" };
    const legend = (control.closest("fieldset") ?? control).querySelector("legend")?.textContent;
    const label = root.querySelector(`label[for="${CSS.escape(control.id)}"]`) ?? control.closest("label");
    const text = label?.textContent?.replace(/\s*\((?:USD|US mpg)\)/, "").trim();
    // A new person is unfinished as a whole.
    if (control.dataset.group === "people") {
      const count = saved.count === 1 ? "1 dependent" : `${saved.count} dependents`;
      const filing = $<HTMLSelectElement>("us-filing");
      const status = Array.from(filing.options).find(option => option.value === saved.filing)?.text;
      return edits.includes("us-count")
        ? { name: "Number of dependents", value: count }
        : { name: "Eligible filing status", value: status };
    }
    const name = [legend, text].filter(Boolean).join(" · ") || "This change";
    return { name, ...(finished && { value: valueInUse(control) }) };
  }

  function valueInUse(control: HTMLElement): string | undefined {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    const show = (value: string, money: boolean) =>
      money && Number(value) >= 0 && value !== "" ? `$${Number(value).toLocaleString("en-US")}` : value;
    const money = !!root.querySelector(`label[for="${CSS.escape(control.id)}"]`)?.textContent?.includes("(USD)");
    let value: string | undefined;
    if (control.form === form) {
      const entry = saved[control.name];
      if (typeof entry === "boolean") return entry ? "“yes”" : "“no”";
      const option =
        control instanceof HTMLSelectElement && Array.from(control.options).find(o => o.value === String(entry));
      value = option ? option.text : String(entry ?? "");
    } else if (control.closest(".us-care-person")) {
      const { person } = (control.closest(".us-care-person") as HTMLElement).dataset;
      const row = careDraftFromScenario(base.filingUnit).rows.find(({ personId }) => personId === person);
      if (!row) return;
      value = control.id.includes("-age-")
        ? row.ageAtCare
        : control.id.includes("-expenses-")
          ? row.netExpenses
          : undefined;
    } else if (control.id === "us-topic-care-excluded") value = careDraftFromScenario(base.filingUnit).excludedBenefits;
    else value = topics.accepted(control);
    return value === undefined ? undefined : show(value, money);
  }

  function undo() {
    const first = edits[0];
    boxes.discard();
    entered.clear();
    edits = [];
    refused = undefined;
    typed = undefined;
    if (!finished) return;
    const { hash } = finished;
    defaults = new Set(finished.defaults);
    guard.release();
    shownHome = base.home;
    topics.undo(finished.view);
    update();
    // The page already shows and has saved this household.
    if (unwritten?.hash === hash) unwritten = undefined;
    const box = document.getElementById(first ?? "");
    ((box?.matches("form") ? box.querySelector("select") : box) ?? home).focus({ preventScroll: true });
  }

  /** Save, link and calculate what the event led to. A click can finish one box and also make a refused change. */
  function write() {
    const accepted = unwritten;
    unwritten = undefined;
    keep();
    if (accepted) {
      commit(accepted.draft, accepted.hash);
      void calculate(base, accepted.draft.view?.region ?? regionOf(base.home), ++generation);
    }
    if (finished) return;
    copy.disabled = true;
    $("share-fallback").hidden = true;
    $("share-status").textContent = "";
    results.textContent = "Complete the household entries to see your estimate.";
    chart.clear(results.textContent);
    refuse();
  }

  /** Text that a reload interrupted. Its box may only appear with the first estimate. */
  let typed: Unfinished["typed"];

  /** Keep what isn't finished in this tab. */
  function keep() {
    if (!finished) return;
    const box = boxes.typed();
    const open = box ? { id: box.id, text: box.value } : typed;
    if (!unfinished && !open) return keepUnfinished(undefined);
    const read = (name: string): [string, string | boolean][] => {
      const control = form.elements.namedItem(name);
      if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return [];
      return [[name, control.type === "checkbox" ? (control as HTMLInputElement).checked : control.value]];
    };
    keepUnfinished({
      link: finished.hash,
      entries: [...entered.keys()].flatMap(read),
      topics: topics.edits,
      view: topics.view,
      edits,
      groups: [...guard.groups],
      typed: open,
    });
  }

  function resume(work: Unfinished | undefined) {
    if (!work || work.link !== finished?.hash) return;
    topics.resume(work.topics, work.view);
    for (const [name, value] of work.entries) {
      const control = form.elements.namedItem(name);
      if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) continue;
      if (typeof value === "string") control.value = value;
      else if (control instanceof HTMLInputElement) control.checked = value;
      defaults.delete(name);
      entered.set(name, enteredIn(control));
      // A count or filing status adds the rows of the entries after it.
      showForm();
    }
    ({ edits, typed } = work);
    guard.include([], work.groups);
    if (work.entries.length || work.topics) update();
    retype();
  }
  function retype() {
    const box = typed && document.getElementById(typed.id);
    if (!typed || !(box instanceof HTMLInputElement) || box.disabled) return;
    boxes.retype(box, typed.text);
    typed = undefined;
    if (!unfinished) guard.hold({ ...describe(box), lock: false, canUndo: true, place: () => box });
  }
  window.addEventListener("pagehide", () => {
    if (!root.hidden) keep();
  });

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
      control.dataset.group = groupOf(name);
      origin.textContent = control.value === "" ? "" : defaults.has(name) ? "Default" : "User-entered";
    }
    return controls;
  }

  /** The group that a control of the wage form is finished with. */
  function groupOf(name: string) {
    if (name === "count" || name === "filing" || (!(name in saved) && name !== "home")) return "people";
    const [, kind, n] = /^(age|dependent-age)-(\d+)$/.exec(name) ?? [];
    const { adults, dependents } = base.filingUnit;
    const person = kind && (kind === "age" ? adults : dependents)[Number(n) - 1];
    return person ? `${name} care:${person.id}` : name;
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
      refused = typed = undefined;
      finished = undefined;
      unfinished = false;
      guard.release();
      base = openedScenario(draft.scenario);
      saved = savedEntries(base);
      shownHome = base.home;
      defaults = new Set(draft.defaults);
      topics.restore(draft.view, defaults.has("tenure"), draft.retired);
      $("us-adults").replaceChildren();
      $("us-dependents").replaceChildren();
      retired = draft.retired;
      // Accepting the household clears what was kept.
      const work = readUnfinished();
      update();
      resume(work);
    },
    suspend() {
      keep();
      generation++;
      calculator.cancel();
      copy.disabled = false;
    },
    /** Resolves once no press or tap is under way. */
    landed: boxes.landed,
    get unfinished() {
      return unfinished || !!boxes.typed();
    },
  };
}
