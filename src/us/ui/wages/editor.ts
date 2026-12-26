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
import { regionChart, regionOf } from "../regions/chart.ts";
import { shell } from "../shell.ts";
import { careAgeProblem, careDraftFromScenario } from "../topics/care.ts";
import { topicEditor } from "../topics/editor.ts";
import type { EstimateRequest, TopicEstimate } from "../topics/estimate.ts";
import type { TopicView } from "../topics/view.ts";
import { element, money, plain, reveal, visit } from "../words.ts";
import { acceptDraft, openedScenario, sameLink, type WageDraft } from "./draft.ts";
import {
  type Entry,
  enteredIn,
  entryText,
  maxDependents,
  newEntry,
  peopleAskedFor,
  readFilingUnit,
  savedEntries,
  showPeople,
} from "./fields.ts";
import { frame, resultViews } from "./frame.ts";
import { showEstimate } from "./result.ts";
import { keepUnfinished, readUnfinished, type Unfinished } from "./unfinished.ts";

export function wageEditor(
  root: HTMLElement,
  commit: (draft: WageDraft, hash: string) => void,
  /** The household that was opened can't be calculated, so there are no totals. */
  refuse: () => void = () => {},
) {
  frame(root);
  const form = $<HTMLFormElement>("us-form");
  const errorMessage = document.createElement("p");
  errorMessage.id = "us-form-error";
  errorMessage.setAttribute("role", "alert");
  const home = $<HTMLSelectElement>("us-home");
  for (const code of jurisdictionSchema.options)
    home.add(new Option(code === "US-DC" ? "Washington, DC" : jurisdictionNames[code], code));
  const results = $("us-estimate");
  const copy = $<HTMLButtonElement>("copy-link");
  const calculator = new CalculationClient<EstimateRequest, TopicEstimate>(workerSource);
  const editor = qs<HTMLElement>(root, ".us-control");
  const boxes = textBoxes(root, [editor, $("us-states")], box => (box.form === form ? () => enter(box) : undefined));
  const guard = editGuard([editor, $("us-states"), qs(root, ".us-results .result-tools")], undo, group =>
    topics.showCareAge(group),
  );
  const topics = topicEditor($("us-topics"), boxes, update, guard.sweep, used =>
    newPersonId("care-person", base, { retired: roster.retired, used }),
  );
  const chart = regionChart(
    $("us-region-chart"),
    region => {
      topics.view.region = region;
      update();
    },
    code => {
      topics.view.destination = code;
      update();
    },
  );
  resultViews(root, all => {
    chart.expand(all);
    guard.sweep();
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
    const area = ["us-region-plot", "us-answers"].map(id => $(id)).find(part => part.contains(el));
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
    if (area.id === "us-region-plot" && matchMedia("(pointer: coarse)").matches) shell().hideTip();
  }
  // A chart column's name goes on with its amount, which may have changed.
  const controlName = (el: Element) =>
    el.getAttribute("data-state") ?? (el.getAttribute("aria-label") ?? el.textContent).split(" · ")[0];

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

  async function calculate(scenario: UsScenario, current: number) {
    noteFocus();
    shown = undefined;
    $("us-states").setAttribute("aria-busy", "true");
    resetSummary();
    results.textContent = "…";
    $("us-comparison").textContent = "…";
    $("us-ledger").replaceChildren();
    if (!$("us-region-plot").childElementCount) chart.clear("Calculating…");
    try {
      const { destination } = topics.view;
      const answer = await calculator.calculate({ scenario, destination, chartMembers: jurisdictionSchema.options });
      await boxes.landed();
      if (answer && current === generation) {
        shown = answer;
        $("us-states").setAttribute("aria-busy", "false");
        topics.render(scenario, answer);
        const reasons = showEstimate(scenario, destination, answer);
        chart.render(answer, scenario.home, reasons, destination);
        guard.sweep();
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
        $("us-states").setAttribute("aria-busy", "false");
        $("us-comparison").textContent = "";
        chart.clear("");
      }
    }
  }

  function resetSummary() {
    $("us-open-answers").hidden = true;
    $("us-shared-home").hidden = true;
    $("us-difference").textContent = "";
    $("us-answers").replaceChildren();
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
      const rows = [...roster.adults, ...roster.dependents];
      const { adults, dependents } = next.filingUnit;
      removePeople(
        next,
        [...adults, ...dependents].map(({ id }) => id).filter(id => !rows.includes(id)),
      );
      const read = topics.read({ ...next, filingUnit: readFilingUnit(next.filingUnit, entries, roster) }, !!finished);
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
      // A new row has required blanks. Keep the people lock and explain the next
      // step, but only mark a value as wrong after the visitor has entered it.
      if (invalid instanceof HTMLInputElement && isNew(invalid.name) && entries(invalid.name) === undefined) {
        invalid.removeAttribute("aria-invalid");
        const n = invalid.name.split("-").at(-1);
        const child = invalid.name.startsWith("dependent-age-");
        const name = child ? `Child ${n}` : "your spouse";
        const need = child
          ? `Enter the age of ${name}`
          : entries("wages-2") === undefined && entries("age-2") === undefined
            ? "Enter your spouse’s pay and age"
            : invalid.name === "age-2"
              ? "Enter your spouse’s age"
              : "Enter your spouse’s pay";
        if (child) {
          reveal(invalid);
          $("us-summary-children").textContent = name;
        } else chooseAdult(1);
        guard.unfinished([invalid]);
        guard.hold({
          name,
          prompt: `${need}. Totals still use the previous household until you finish or undo.`,
          lock: !!finished,
          canUndo: !!finished,
          place: () => closedSection(invalid) ?? invalid.closest(".us-field") ?? invalid,
        });
      } else {
        errorMessage.textContent = error instanceof Error ? plain(error.message) : "Check the household entries.";
        hold(invalid);
      }
    }
    const region = (unfinished ? finished?.view : topics.view)?.region ?? regionOf(base.home);
    chart.select(region);
    $("us-year").textContent = `${base.year} · USD`;
    $("us-example").hidden = !(
      !unfinished &&
      defaults.has("wages-1") &&
      defaults.has("age-1") &&
      defaults.has("ssn-1") &&
      base.filingUnit.adults[0].grossAnnualWages === 75000 &&
      base.filingUnit.filingStatus === "single" &&
      !base.filingUnit.dependents.length &&
      base.tenure === "owner" &&
      !Object.keys(base.household).length &&
      !base.filingUnit.adults[0].annualQualifyingPension &&
      !base.homeOverrides
    );
    boxes.afterEvent(write);
  }

  /** Put the reason at the refused box and lock the page around its group. */
  function hold(invalid: HTMLElement | null) {
    const edited = edits.flatMap(id => document.getElementById(id) ?? []);
    const marked = invalid ? [...edited, invalid] : edited;
    const at = invalid ?? edited.at(-1);
    if (at) {
      if (at.closest("#us-dependents")) $("us-summary-children").textContent = "Check ages";
      const n = [...$("us-adults").children].findIndex(row => row.contains(at));
      if (n >= 0) chooseAdult(n);
      reveal(at);
    }
    const placeError = () => {
      const closed = at?.isConnected && closedSection(at);
      if (closed) putAfter(closed, errorMessage);
      else if (at?.isConnected && !(at instanceof HTMLFormElement))
        putAfter(at.closest(".money, label") ?? at, errorMessage);
      else {
        const parent = at?.isConnected ? at : form;
        if (errorMessage.parentElement !== parent) parent.append(errorMessage);
      }
      return errorMessage;
    };
    if (
      invalid?.getClientRects().length &&
      !invalid.matches(":focus") &&
      (invalid.getBoundingClientRect().top > innerHeight - 110 || invalid.getBoundingClientRect().bottom < 0)
    ) {
      invalid.scrollIntoView({ block: "center" });
    }
    if (invalid) invalid.setAttribute("aria-describedby", errorMessage.id);
    note(invalid ?? edited[0], placeError, true, guard.unfinished(marked).find(isHiddenCare));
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
      if (control instanceof HTMLInputElement && isNew(control.name)) {
        const n = control.name.split("-").at(-1);
        return {
          name: control.closest("#us-dependents") ? `Child ${n}’s information` : "Your spouse’s information",
          value: "the previous household",
        };
      }
      if (control.id === "us-count" || edits.includes("us-count")) {
        const count = `${saved.count} ${saved.count === 1 ? "dependent" : "dependents"}`;
        return { name: "Number of dependents", ...(shown && { value: count }) };
      }
      control = $("us-filing");
    }
    const legend = control.closest("fieldset")?.querySelector("legend:not(.sr-only)")?.textContent;
    const label = root.querySelector(`label[for="${CSS.escape(control.id)}"]`) ?? control.closest("label");
    const text = label?.textContent?.replace(/\s*\((?:USD|US mpg)\)/, "").trim();
    const name = [legend, text].filter(Boolean).join(" · ") || "This change";
    return { name, ...(shown && { value: valueInUse(control) }) };
  }

  function valueInUse(control: HTMLElement): string | undefined {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    const show = (value: string, money: boolean) =>
      money && Number(value) >= 0 && value !== "" ? `$${Number(value).toLocaleString("en-US")}` : value;
    const money =
      control.hasAttribute("data-money") ||
      !!root.querySelector(`label[for="${CSS.escape(control.id)}"]`)?.textContent?.includes("(USD)");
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
      void calculate(base, ++generation);
    }
    if (finished) return;
    copy.disabled = true;
    $("share-fallback").hidden = true;
    $("share-status").textContent = "";
    resetSummary();
    $("us-ledger").replaceChildren();
    $("us-comparison").replaceChildren();
    results.textContent = "Complete your entries.";
    chart.clear(results.textContent);
    refuse();
  }

  /** Keep what isn't finished in this tab. What was submitted and what is only being typed stay apart. */
  function keep() {
    if (!finished) return;
    if (waiting) return keepUnfinished(waiting);
    const box = boxes.typed();
    if (!unfinished && !box && !topics.partialBenefits) return keepUnfinished(undefined);
    keepUnfinished({
      link: finished.hash,
      entries: [...entered],
      roster,
      defaults: [...defaults],
      topics: topics.edits,
      partialBenefits: topics.partialBenefits,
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
    topics.resume(work.topics, work.view, work.partialBenefits);
    ({ roster, edits } = work);
    defaults = new Set(work.defaults);
    for (const [name, { entry, text }] of work.entries) entered.set(name, { entry: entry ?? Number.NaN, text });
    update();
    const box = work.typed && document.getElementById(work.typed.id);
    if (box) {
      const index = [...$("us-adults").children].findIndex(row => row.contains(box));
      if (index >= 0) chooseAdult(index);
    }
    for (const el of [box, root.querySelector('[aria-invalid="true"]')]) if (el instanceof HTMLElement) reveal(el);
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
  editor.addEventListener("toggle", guard.follow, true);
  let active = 0;
  function chooseAdult(index: number) {
    active = index;
    for (const [i, row] of Array.from($("us-adults").children).entries()) {
      (row as HTMLElement).hidden = i !== index;
      $("us-people").children[i]?.setAttribute("aria-pressed", String(i === index));
    }
  }

  /** Controls are numbered by position. Carry the remaining children's entries
   * and defaults with their ids when someone in the middle leaves. */
  function removeChild(index: number) {
    const rows = $("us-dependents").children;
    for (let i = index + 1; i < rows.length; i++) {
      for (const box of rows[i].querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]")) {
        if (box.form !== form) continue;
        const key = box.name.replace(/-\d+$/, `-${i}`);
        const entry = entries(box.name);
        if (entry === undefined) entered.delete(key);
        else entered.set(key, { entry, text: box.value });
        if (defaults.has(box.name)) defaults.add(key);
        else defaults.delete(key);
      }
    }
    roster.dependents.splice(index, 1);
    const count = $<HTMLInputElement>("us-count");
    count.value = String(roster.dependents.length);
    enter(count);
    $("us-card-children").querySelector("summary")?.focus({ preventScroll: true });
  }

  function removeButton(row: Element, label: string, fresh: boolean, remove: () => void) {
    let button = row.querySelector<HTMLButtonElement>(".us-remove");
    if (!button) {
      button = element("button", label, "linkbtn us-remove");
      button.type = "button";
      qs(row, "legend").after(button);
    }
    button.dataset.group = fresh ? "people" : "";
    button.onclick = remove;
  }

  function people() {
    const tabs = $("us-people");
    const counts = [roster.adults.length, roster.dependents.length].join("-");
    if (tabs.dataset.counts !== counts) {
      tabs.dataset.counts = counts;
      tabs.replaceChildren();
      function tab(title: string, run: () => void, add = false) {
        const button = element("button", undefined, add ? "person add" : "person");
        button.type = "button";
        button.append(element("b", title));
        if (!add) button.append(element("small"));
        button.onclick = run;
        tabs.append(button);
      }
      roster.adults.forEach((_, i) => {
        tab(i ? "Spouse" : "You", () => chooseAdult(i));
      });
      roster.dependents.forEach((_, i) => {
        tab(`Child ${i + 1}`, () => visit($(`us-dependent-age-${i + 1}`)));
      });
      if (roster.adults.length === 1)
        tab(
          "+ Spouse",
          () => {
            const filing = $<HTMLSelectElement>("us-filing");
            filing.value = "married-filing-jointly";
            enter(filing);
            visit($("us-wages-2"));
          },
          true,
        );
      if (roster.dependents.length < maxDependents)
        tab(
          "+ Child",
          () => {
            const count = $<HTMLInputElement>("us-count");
            count.value = String(roster.dependents.length + 1);
            enter(count);
            visit($(`us-dependent-age-${count.value}`));
          },
          true,
        );
    }
    chooseAdult(Math.min(active, roster.adults.length - 1));
    roster.adults.forEach((_, i) => {
      const value = entries(`wages-${i + 1}`);
      qs(tabs.children[i], "small").textContent =
        typeof value === "number" && Number.isFinite(value) ? money(value) : "Enter pay";
      const slider = $<HTMLInputElement>(`us-slider-${i + 1}`);
      const box = $<HTMLInputElement>(`us-wages-${i + 1}`);
      slider.setAttribute("aria-label", i ? "Your spouse’s yearly pay" : "Your yearly pay");
      if (i)
        removeButton($("us-adults").children[i], "Remove spouse", isNew(box.name), () => {
          const filing = $<HTMLSelectElement>("us-filing");
          filing.value = saved.filing === "head-of-household" ? "head-of-household" : "single";
          enter(filing);
          $("us-wages-1").focus({ preventScroll: true });
        });
      slider.dataset.group = box.dataset.group;
      slider.value = String(value || 0);
      slider.oninput = () => {
        box.value = Number(slider.value).toLocaleString("en-US");
      };
      slider.onchange = () => enter(box);
    });
    roster.dependents.forEach((_, i) => {
      const row = $("us-dependents").children[i];
      qs(row, "legend").textContent = `Child ${i + 1}`;
      removeButton(row, `Remove child ${i + 1}`, isNew(`dependent-age-${i + 1}`), () => removeChild(i));
      const age = entries(`dependent-age-${i + 1}`);
      qs(tabs.children[i + roster.adults.length], "small").textContent = Number.isFinite(age)
        ? `Age ${age}`
        : "Enter age";
    });
    for (const button of editor.querySelectorAll<HTMLButtonElement>(".us-child-care"))
      button.onclick = () => topics.careFor(roster.dependents[Number(button.dataset.child) - 1]);
  }

  /** Show every entry of the wage form, except in a box that is being typed in. */
  function showForm() {
    const names = () => [
      home,
      ...editor.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        "#us-form [name], #us-ssns [name], #us-dependents [name]",
      ),
    ];
    const before = new Set(names().map(el => el.name));
    resizeRoster(roster, peopleAskedFor(entries), base);
    showPeople(roster);
    const controls = names();
    for (const control of controls) if (control.form !== form) control.setAttribute("form", form.id);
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
    people();
    return controls;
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

  // Keep the normal leave/Enter path for incomplete numbers and locked groups.
  // A pause is long enough for a burst of digits to share a single worker request.
  let payTimer = 0;
  form.addEventListener("input", event => {
    clearTimeout(payTimer);
    const box = event.target;
    if (!(box instanceof HTMLInputElement) || !box.hasAttribute("data-money") || (event as InputEvent).isComposing)
      return;
    const text = box.value;
    payTimer = window.setTimeout(async () => {
      await boxes.landed();
      if (
        root.hidden ||
        unfinished ||
        waiting ||
        boxes.typed() !== box ||
        box.value !== text ||
        !Number.isSafeInteger(enteredIn(box))
      )
        return;
      enter(box);
      if (!unfinished) {
        boxes.checkpoint(box);
        keep();
      }
    }, 180);
  });
  let selectPay: HTMLInputElement | undefined;
  form.addEventListener("focusin", ({ target }) => {
    selectPay = target instanceof HTMLInputElement && target.hasAttribute("data-money") ? target : undefined;
    selectPay?.select();
  });
  form.addEventListener("click", ({ target }) => {
    // A touch browser can collapse the selection between focus and click.
    if (selectPay && target === selectPay) selectPay.select();
    selectPay = undefined;
  });

  form.addEventListener("submit", e => e.preventDefault());
  root.addEventListener("change", ({ target }) => {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) || target.form !== form) return;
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
      active = 0;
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
      return unfinished || !!waiting || !!boxes.typed() || !!topics.partialBenefits;
    },
  };
}
