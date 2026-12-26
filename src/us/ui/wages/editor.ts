import regions from "virtual:us/regions";
import workerSource from "virtual:us/worker";
import { ZodError } from "zod";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import { changeHome, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { textBoxes } from "../boxes.ts";
import { editGuard, putAfter } from "../guard.ts";
import { newPersonId, peopleIn, personGroup, type Roster, removePeople, resizeRoster, rosterOf } from "../people.ts";
import { regionChart, regionLabel, regionOf } from "../regions/chart.ts";
import { careAgeProblem, careDraftFromScenario } from "../topics/care.ts";
import { topicEditor } from "../topics/editor.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import type { Region, TopicView } from "../topics/view.ts";
import { usesChildDefaults } from "./credits.ts";
import { acceptDraft, openedScenario, sameLink, type WageDraft } from "./draft.ts";
import {
  type Entry,
  enteredIn,
  entryText,
  field,
  maxDependents,
  newEntry,
  numberField,
  peopleAskedFor,
  readFilingUnit,
  savedEntries,
  showPeople,
  withCreditDefaults,
} from "./fields.ts";
import { showEstimate } from "./result.ts";
import { keepUnfinished, readUnfinished, type Unfinished } from "./unfinished.ts";
import css from "./wages.css" with { type: "text" };
import type { WageRequest } from "./worker.ts";

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

function creditAssumptions(panel: HTMLElement, scenario: UsScenario, defaults: readonly string[]) {
  const line = document.createElement("p");
  for (const [i, dependent] of scenario.filingUnit.dependents.entries()) {
    if (!usesChildDefaults(dependent)) continue;
    const n = i + 1;
    const links = [];
    for (const [key, label] of [
      ["childTaxCreditQualifyingChild", "child tax credit"],
      ["otherDependentCreditEligible", "other dependent credit"],
      ["eitcQualifyingChild", "earned income credit"],
    ] as const) {
      const name = `${key}-${n}`;
      if (!defaults.includes(name)) continue;
      const link = document.createElement("button");
      link.type = "button";
      link.className = "linkbtn";
      link.textContent = `${label} ${dependent[key] ? "yes" : "no"}`;
      link.setAttribute("aria-label", `Dependent ${n} ${link.textContent}`);
      link.onclick = () => $(`us-${name}`).focus();
      links.push(link);
    }
    if (!links.length) continue;
    line.append(line.childNodes.length ? " · " : "Assumed for ", `dependent ${n} — `);
    for (const [index, link] of links.entries()) line.append(index ? ", " : "", link);
  }
  if (line.childNodes.length) panel.querySelector("dl")?.after(line);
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
  const calculator = new CalculationClient<WageRequest, TopicEstimate>(workerSource);
  const boxes = textBoxes(root, [form, $("us-topics")], box => (box.form === form ? () => enter(box) : undefined));
  const guard = editGuard([form, $("us-topics"), $("us-region-chart"), qs(root, ".us-destination")], undo, group =>
    topics.showCareAge(group),
  );
  const topics = topicEditor($("us-topics"), boxes, update, guard.sweep, used =>
    newPersonId("care-person", base, { retired: roster.retired, used }),
  );
  const chart = regionChart($("us-region-chart"), region => {
    topics.view.region = region;
    update();
  });
  /** The last accepted household. Only accepting another one changes it. */
  let base: UsScenario;
  /** The home on the page, which a refused household hasn't moved to yet. */
  let shownHome: UsScenario["home"];
  /** Finished entries of the wage form that aren't accepted yet, by control name. */
  const entered = new Map<string, { entry: Entry; text: string }>();
  /** What the accepted household holds for each control. */
  let saved: Record<string, Entry> = {};
  /** Who the rows of the form stand for. It differs from the accepted household while people are joining or leaving. */
  let roster: Roster = { adults: [], dependents: [] };
  /** Whether a control belongs to someone who isn't in the accepted household, whatever that holds for its row. */
  function isNew(name: string) {
    const [, field, n] = /^(.+)-(\d+)$/.exec(name) ?? [];
    if (!n) return false;
    const list = /^(wages|age|ssn)$/.test(field) ? "adults" : "dependents";
    return roster[list][Number(n) - 1] !== base.filingUnit[list][Number(n) - 1]?.id;
  }
  const entries = (name: string) => {
    const mine = entered.get(name);
    return mine ? mine.entry : isNew(name) ? newEntry(name) : saved[name];
  };
  /** The household to save and calculate once the current event is over. */
  let unwritten: ReturnType<typeof acceptDraft> | undefined;
  let defaults: Set<string>;
  /** Everything that Undo goes back to, with the link it was written to. Missing until a household is accepted. */
  let finished: { hash: string; defaults: string[]; view: TopicView } | undefined;
  /** The link of the household that the calculator was last asked for, and its reply while the page shows it. */
  let asked: string | undefined;
  let shown: TopicEstimate | undefined;
  /** Something is refused. The page is locked around it. */
  let unfinished = false;
  /** Work from before a reload, which waits for the calculator's fields and limits. The page is locked until then. */
  let waiting: Unfinished | undefined;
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

  function showColumn(
    panel: HTMLElement,
    column: TopicEstimate["home"],
    place: UsScenario["home"],
    scenario: UsScenario,
    answer: TopicEstimate,
  ) {
    showEstimate(panel, column, jurisdictionNames[place], answer.sources);
    creditAssumptions(panel, scenario, finished?.defaults ?? []);
    if (column.status !== "available") return;
    for (const { control, label } of column.assumedAnswers) {
      if (!["ksFederalEitcReceived", "wiAdditionalHomesteadIncome", "wiRentIncludesHeat"].includes(control)) continue;
      const link = document.createElement("button");
      link.type = "button";
      link.className = "linkbtn";
      link.textContent = `Edit ${label}`;
      link.onclick = () => {
        if (unfinished) return;
        topics.view.topic = "Home";
        if (!topics.view.advanced.includes("Home")) topics.view.advanced.push("Home");
        update();
        $(`us-topic-${control}`).focus();
      };
      panel.querySelector(".us-total")?.after(link);
    }
  }

  async function calculate(scenario: UsScenario, region: Region, current: number) {
    noteFocus();
    shown = undefined;
    results.textContent = "Calculating…";
    chart.clear("Calculating…");
    try {
      const { destination } = topics.view;
      const comparison = $("us-comparison");
      comparison.replaceChildren();
      const defaults = finished?.defaults ?? [];
      const assumedChild = scenario.filingUnit.dependents.some(
        (d, i) =>
          (d.childTaxCreditQualifyingChild && defaults.includes(`childTaxCreditQualifyingChild-${i + 1}`)) ||
          (d.otherDependentCreditEligible && defaults.includes(`otherDependentCreditEligible-${i + 1}`)),
      );
      const answer = await calculator.calculate({ scenario, destination, chartMembers: regions[region], assumedChild });
      await boxes.landed();
      if (answer && current === generation) {
        shown = answer;
        chart.render(answer.chart, scenario.home, destination);
        topics.render(scenario, answer);
        showColumn(results, answer.home, scenario.home, scenario, answer);
        if (destination) {
          showColumn(comparison, answer.destination, destination, scenario, answer);
          const heading = document.createElement("h2");
          heading.textContent = jurisdictionNames[destination];
          comparison.prepend(heading);
        }
        returnFocus();
        if (waiting) resume(waiting);
        // The reply can bring the box, default or limit that the unfinished work is about.
        else if (unfinished && finished) update();
      }
    } catch {
      if (current === generation) {
        // The next household is calculated even if it is this one again. Work that waits for the reply goes on waiting.
        asked = undefined;
        const retry = waiting ? " Reload the page to bring back your last entry." : "";
        results.textContent = `The estimate could not be calculated for this household.${retry}`;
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
    const { controls, answers } = showForm();
    errorMessage.remove();
    for (const el of root.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute("aria-invalid");
    try {
      // A refused edit may have been partly written, so it only ever touches a copy.
      const next = structuredClone(from);
      const rows = [...roster.adults, ...roster.dependents];
      const { adults, dependents } = next.filingUnit;
      removePeople(
        next,
        [...adults, ...dependents].map(({ id }) => id).filter(id => !rows.includes(id)),
      );
      const read = topics.read({ ...next, filingUnit: readFilingUnit(next.filingUnit, answers, roster) }, !!finished);
      const problem = careAgeProblem(read.filingUnit);
      if (problem) throw new Error(problem);
      // Someone who was only on the care claim leaves with their card.
      const staying = peopleIn(read.filingUnit);
      const highest = removePeople(
        read,
        peopleIn(base.filingUnit).filter(id => !staying.includes(id)),
      );
      const retired = Math.max(roster.retired ?? 0, highest);
      const seeded = controls.map(el => el.name).filter(key => defaults.has(key));
      if (topics.defaultTenure) seeded.push("tenure");
      const view = structuredClone(topics.view);
      const hasView =
        view.region || view.destination || view.topic !== "Household" || view.units !== "us" || view.advanced.length;
      unwritten = acceptDraft(
        { scenario: read, defaults: seeded, ...(hasView && { view }), ...(retired && { retired }) },
        base,
      );
      base = unwritten.draft.scenario;
      finished = { hash: unwritten.hash, defaults: [...defaults], view };
      unfinished = false;
      entered.clear();
      saved = savedEntries(base);
      roster = rosterOf(base.filingUnit, retired);
      guard.release();
      showForm();
      edits = [];
      refused = undefined;
      // The page has the totals of this household already, or waits for them.
      const same = finished.hash === asked;
      if (same) unwritten = undefined;
      topics.accept(base, same ? shown : undefined);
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
    const at = invalid ?? edited.at(-1);
    const placeError = () => {
      const closed = at?.isConnected && closedSection(at);
      if (closed) putAfter(closed, errorMessage);
      else if (at?.isConnected && !(at instanceof HTMLFormElement)) putAfter(at.closest("label") ?? at, errorMessage);
      else {
        const parent = at?.isConnected ? at : form;
        if (errorMessage.parentElement !== parent) parent.append(errorMessage);
      }
      return errorMessage;
    };
    if (invalid) invalid.setAttribute("aria-describedby", errorMessage.id);
    note(edited[0] ?? invalid, placeError, true, guard.unfinished(marked).find(isHiddenCare));
    // The visitor may have moved on to a control that has just been locked.
    if (document.activeElement?.matches(":disabled")) at?.focus({ preventScroll: true });
  }
  /**
   * Say what is unfinished. A household that was opened with a problem isn't locked, because it may need more than one
   * repair and has nothing to go back to.
   */
  function note(control: HTMLElement | null | undefined, place: () => HTMLElement, lock: boolean, elsewhere?: string) {
    guard.hold({ ...describe(control), lock: lock && !!finished, canUndo: !!finished, elsewhere, place });
  }
  /** Whether a group holds an age during care that can't be seen on this page. */
  const isHiddenCare = (group: string) =>
    !!base.filingUnit.dependentCare?.persons.some(({ personId }) => personGroup("care", personId) === group) &&
    !$("us-topics")
      .querySelector(`[data-group="${CSS.escape(group)}"]`)
      ?.getClientRects().length;
  /** The outermost collapsed section around a control. What is inside can't be seen or reached. */
  function closedSection(el: Element) {
    let closed: HTMLElement | undefined;
    for (let part = el.closest("details"); part; part = part.parentElement?.closest("details") ?? null)
      if (!part.open) closed = part;
    return closed;
  }
  /** Name a control, and the value that the totals on the page use for it. */
  function describe(control: HTMLElement | null | undefined): { name: string; value?: string } {
    if (waiting) return { name: "Your last entry" };
    if (!control) return { name: "This change" };
    // A new person is unfinished as a whole.
    if (control.dataset.group === "people") {
      if (control.id === "us-count" || edits.includes("us-count")) {
        const count = `${saved.count} ${saved.count === 1 ? "dependent" : "dependents"}`;
        return { name: "Number of dependents", ...(shown && { value: count }) };
      }
      control = $("us-filing");
    }
    const legend = (control.closest("fieldset") ?? control).querySelector("legend")?.textContent;
    const label = root.querySelector(`label[for="${CSS.escape(control.id)}"]`) ?? control.closest("label");
    const text = label?.textContent?.replace(/\s*\((?:USD|US mpg)\)/, "").trim();
    const name = [legend, text].filter(Boolean).join(" · ") || "This change";
    return { name, ...(shown && { value: valueInUse(control) }) };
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
    waiting = undefined;
    if (!finished) return;
    roster = rosterOf(base.filingUnit, roster.retired);
    defaults = new Set(finished.defaults);
    guard.release();
    shownHome = base.home;
    topics.undo(finished.view);
    update();
    const box = document.getElementById(first ?? "");
    ((box?.matches("form") ? box.querySelector("select") : box) ?? home).focus({ preventScroll: true });
  }

  /** Save, link and calculate what the event led to. A click can finish one box and also make a refused change. */
  function write() {
    const accepted = unwritten;
    unwritten = undefined;
    keep();
    if (accepted) {
      asked = accepted.hash;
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

  /** Keep what isn't finished in this tab. What was submitted and what is only being typed stay apart. */
  function keep() {
    if (!finished) return;
    if (waiting) return keepUnfinished(waiting);
    const box = boxes.typed();
    if (!unfinished && !box) return keepUnfinished(undefined);
    keepUnfinished({
      link: finished.hash,
      entries: [...entered],
      roster,
      defaults: [...defaults],
      topics: topics.edits,
      view: topics.view,
      edits,
      ...(box && { typed: { id: box.id, text: box.value } }),
    });
  }

  /** Lock the page until the calculator replies, unless this work belongs to another household. */
  function expect(work: Unfinished | undefined) {
    if (!work || !finished || !sameLink(work.link, finished.hash)) return;
    waiting = work;
    keepUnfinished(work);
    note(undefined, () => form, true);
  }
  /** Bring back unfinished work, now that the page has every box and limit it had then. */
  function resume(work: Unfinished) {
    waiting = undefined;
    guard.release();
    topics.resume(work.topics, work.view);
    ({ roster, edits } = work);
    defaults = new Set(work.defaults);
    for (const [name, { entry, text }] of work.entries) entered.set(name, { entry: entry ?? Number.NaN, text });
    update();
    const box = work.typed && document.getElementById(work.typed.id);
    for (const el of [box, root.querySelector('[aria-invalid="true"]')])
      el?.closest("details")?.setAttribute("open", "");
    if (!work.typed || !(box instanceof HTMLInputElement) || box.disabled) return;
    boxes.retype(box, work.typed.text);
    if (!unfinished) note(box, () => box, false);
  }
  window.addEventListener("pagehide", () => {
    if (root.hidden) return;
    boxes.flush();
    keep();
  });
  // Closing a section would hide the note and Undo with the unfinished box.
  form.addEventListener("toggle", guard.follow, true);

  /** Show every entry of the wage form, except in a box that is being typed in. */
  function showForm() {
    const names = () => Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]"));
    const before = new Set(names().map(el => el.name));
    resizeRoster(roster, peopleAskedFor(entries), base);
    showPeople(roster);
    const controls = names();
    const after = new Set(controls.map(el => el.name));
    for (const name of before) {
      if (after.has(name)) continue;
      entered.delete(name);
      defaults.delete(name);
    }
    const answers = withCreditDefaults(entries, defaults, roster, base.filingUnit);
    for (const control of controls) {
      const { name } = control;
      const entry = answers(name);
      // A person who isn't in the household yet starts with the editor's defaults.
      if (!before.has(name) && entry !== undefined && isNew(name) && !entered.has(name)) defaults.add(name);
      if (control instanceof HTMLSelectElement) control.value = String(entry);
      else if (control.type === "checkbox") control.checked = entry === true;
      else {
        boxes.show(control, entryText(control, entry) ?? entered.get(name)?.text ?? "");
      }
      const origin = $(`us-origin-${name}`);
      control.setAttribute("aria-describedby", origin.id);
      control.dataset.group = groupOf(name);
      origin.textContent = control.value === "" ? "" : defaults.has(name) ? "Default" : "User-entered";
    }
    return { controls, answers };
  }

  /** The group that a control of the wage form is finished with. */
  function groupOf(name: string) {
    if (name === "count" || name === "filing" || isNew(name)) return "people";
    const [, kind, n] = /^(age|dependent-age)-(\d+)$/.exec(name) ?? [];
    const { adults, dependents } = base.filingUnit;
    const person = kind && (kind === "age" ? adults : dependents)[Number(n) - 1];
    return person ? `${name} ${personGroup("care", person.id)}` : name;
  }

  /** Record what one control holds, and nothing else. */
  function enter(control: HTMLInputElement | HTMLSelectElement) {
    defaults.delete(control.name);
    entered.set(control.name, { entry: enteredIn(control), text: control.value });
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
      waiting = undefined;
      finished = asked = shown = undefined;
      unfinished = false;
      guard.release();
      base = openedScenario(draft.scenario);
      saved = savedEntries(base);
      roster = rosterOf(base.filingUnit, draft.retired);
      shownHome = base.home;
      defaults = new Set(draft.defaults);
      topics.restore(draft.view, defaults.has("tenure"));
      $("us-adults").replaceChildren();
      $("us-dependents").replaceChildren();
      // Accepting the household clears what was kept.
      const work = readUnfinished();
      update();
      expect(work);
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
      return unfinished || !!waiting || !!boxes.typed();
    },
  };
}
