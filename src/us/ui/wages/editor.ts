import workerSource from "virtual:us/worker";
import { ZodError } from "zod";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import { changeHome, filingUnitSchema, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { textBoxes } from "../boxes.ts";
import { editGuard, putAfter } from "../guard.ts";
import { newPersonId, peopleIn, personGroup, type Roster, removePeople, resizeRoster, rosterOf } from "../people.ts";
import { everyState, stateChart, usd } from "../regions/chart.ts";
import { type Card, cardNames, cards } from "../topics/cards.ts";
import { careAgeProblem, careDraftFromScenario } from "../topics/care.ts";
import { topicEditor } from "../topics/editor.ts";
import type { EstimateRequest, TopicEstimate } from "../topics/estimate.ts";
import type { TopicView } from "../topics/view.ts";
import { usualCredits } from "./child-credits.ts";
import { acceptDraft, openedScenario, sameLink, type WageDraft } from "./draft.ts";
import {
  creditsLine,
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
} from "./fields.ts";
import { type Results, showAssumed, showBreakdown, showTotals } from "./result.ts";
import { keepUnfinished, readUnfinished, type Unfinished } from "./unfinished.ts";
import css from "./wages.css" with { type: "text" };

const dependentSchema = filingUnitSchema.shape.dependents.element.shape;

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

export function wageEditor(
  root: HTMLElement,
  commit: (draft: WageDraft, hash: string) => void,
  /** The household that was opened can't be calculated, so there are no totals. */
  refuse: () => void = () => {},
  /** The California–province tab was opened or closed. */
  showPair: (open: boolean) => void = () => {},
) {
  root.innerHTML = `<style>${css}</style><form id="us-form" novalidate></form><div class="workspace us-workspace">
    <section class="control us-pay-card" id="us-pay-card" aria-labelledby="us-pay-title">
      <div class="scenario-head"><h2 id="us-pay-title">Your household</h2>
        <span class="lbl-row"><span id="us-example" class="us-pill" hidden>Example</span>${info("About these estimates", "An estimate of a full year of taxes for 2026: income, payroll, sales, property and gas tax, after credits. It assumes you live and work in one state all year. Your entries stay on this device.")}</span></div>
      <div id="us-pay"></div>
      ${field(
        "filing",
        "Filing as",
        `<select CONTROL><option value="single">Single</option>
        <option value="married-filing-jointly">Married, filing together</option>
        <option value="head-of-household">Head of household</option></select>`,
      )}
    </section>
    <section class="results us-results" id="us-results" aria-label="Results">
      <div class="result-tools"><fieldset class="seg comparison-view" aria-label="Results to show">
        <button type="button" data-view="states" aria-pressed="true">All states</button>
        <button type="button" data-view="breakdown" aria-pressed="false">Breakdown</button>
        <button type="button" data-view="pair" aria-pressed="false">California and Canada</button></fieldset></div>
      <div id="us-comparison">
        <div class="chart-heading"><h2>Tax across the US</h2><p id="us-basis"></p></div>
        <div class="benchmarks">
          <div><label class="benchmark-label" for="us-home">Home state</label>
            <select id="us-home" name="home" form="us-form" class="prov-select" aria-describedby="us-origin-home"></select>
            <strong id="us-home-total"></strong><small id="us-origin-home" class="sr-only"></small></div>
          <div class="us-destination"><label class="benchmark-label" for="us-destination">Compare with</label>
            <select id="us-destination" class="prov-select"></select><strong id="us-away-total"></strong></div>
        </div>
        <p id="us-difference" role="status"></p><div id="us-needs"></div>
        <details id="us-assumed" hidden><summary id="us-assumed-title"></summary><div id="us-assumed-list"></div></details>
      </div>
      <section id="us-states-view" aria-label="Yearly tax in every state"></section>
      <section id="us-breakdown-view" aria-label="Tax by type" hidden></section>
      <section id="us-pair" aria-labelledby="us-pair-title" hidden></section>
    </section>
    <section class="control us-editor" id="us-editor" aria-label="Your household in detail">
      <fieldset class="tabbar" id="us-cards" aria-label="What to edit">${cardNames
        .map(
          name =>
            `<button type="button" data-card="${name}" aria-expanded="false" aria-controls="us-panel"><b>${cards[name].title}</b><small></small></button>`,
        )
        .join("")}</fieldset>
      <div id="us-panel"><div class="lbl-row"><h3 id="us-panel-title"></h3>${info("About this card", "")}</div>
      <div data-panel="household"><div id="us-adults"></div></div>
      <div data-panel="children">${numberField("count", "Children and others you support", maxDependents)}
        <div id="us-dependents"></div></div>
      <section id="us-topics" aria-labelledby="us-panel-title"></section></div>
    </section></div>
    <button type="button" id="us-pin" aria-label="Back to the chart"></button>`;
  const form = $<HTMLFormElement>("us-form");
  const errorMessage = document.createElement("p");
  errorMessage.id = "us-form-error";
  errorMessage.setAttribute("role", "alert");
  const home = $<HTMLSelectElement>("us-home");
  for (const code of jurisdictionSchema.options) home.add(new Option(jurisdictionNames[code], code));
  const results = $("us-results");
  const comparison = $("us-comparison");
  const pin = $("us-pin");
  const copy = $<HTMLButtonElement>("copy-link");
  const calculator = new CalculationClient<EstimateRequest, TopicEstimate>(workerSource);
  const editors = [$("us-pay-card"), comparison, $("us-editor")];
  const boxes = textBoxes(root, editors, box => (box.form === form && box.name ? () => enter(box) : undefined));
  const guard = editGuard(editors, undo, group => {
    topics.showCareAge(group);
    showCard();
  });
  const topics = topicEditor($("us-topics"), boxes, update, guard.sweep, used =>
    newPersonId("care-person", base, { retired: roster.retired, used }),
  );
  const chart = stateChart($("us-states-view"), pin, state => {
    if (!guard.locked) topics.compare(state);
  });
  const basis = $("us-basis");
  /** What the results on the page were drawn from. They stay, dimmed, while the next ones are calculated. */
  let drawnFrom: Results | undefined;
  /** The last accepted household. Only accepting another one changes it. */
  let base: UsScenario;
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
    const area = ["us-needs", "us-assumed-list", "us-breakdown-view"].map(id => $(id)).find(part => part.contains(el));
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

  async function calculate(scenario: UsScenario, current: number) {
    shown = undefined;
    results.dataset.busy = "";
    try {
      const { destination } = topics.view;
      const answer = await calculator.calculate({ scenario, destination, chartMembers: everyState });
      await boxes.landed();
      if (answer && current === generation) {
        shown = answer;
        delete results.dataset.busy;
        topics.render(scenario, answer);
        drawnFrom = { estimate: answer, scenario, away: destination, defaults: new Set(defaults) };
        draw();
        if (waiting) resume(waiting);
        // The reply can bring the box, default or limit that the unfinished work is about.
        else if (unfinished && finished) update();
      }
    } catch (error) {
      if (current === generation) {
        console.error(error);
        // The next household is calculated even if it is this one again. Work that waits for the reply goes on waiting.
        asked = undefined;
        const retry = waiting ? " Reload the page to bring back your last entry." : "";
        blank(`These taxes couldn’t be worked out for this household.${retry}`);
      }
    }
  }

  /** Without totals the page says why, in place of all of them. */
  function blank(message: string) {
    delete results.dataset.busy;
    drawnFrom = undefined;
    basis.textContent = "";
    for (const id of ["us-home-total", "us-away-total"]) $(id).textContent = "—";
    for (const id of ["us-difference", "us-needs", "us-breakdown-view"]) $(id).replaceChildren();
    $("us-assumed").hidden = true;
    chart.clear(message);
    chart.pinned([], "");
  }

  function draw() {
    if (!drawnFrom) return;
    const { estimate, scenario, away } = drawnFrom;
    noteFocus();
    chart.render(estimate.states, scenario.home, away);
    const difference = showTotals(drawnFrom, topics.locate, goTo);
    showAssumed(drawnFrom, goTo);
    showBreakdown($("us-breakdown-view"), drawnFrom);
    const pay = scenario.filingUnit.adults.reduce((sum, adult) => sum + adult.grossAnnualWages, 0);
    basis.textContent = defaults.has("wages-1")
      ? `Example: one person who earns ${usd(pay)} and ${scenario.tenure === "renter" ? "rents" : "owns"} a home. Change it to yours.`
      : `All taxes for a year${pay ? ` on ${usd(pay)} of pay` : ""}, after credits`;
    chart.pinned(
      [
        { name: jurisdictionNames[scenario.home], total: $("us-home-total").textContent, role: "home" },
        ...(away
          ? [{ name: jurisdictionNames[away], total: $("us-away-total").textContent, role: "away" } as const]
          : []),
      ],
      difference,
    );
    showSummaries();
    returnFocus();
  }

  /** One line on each card, so that the household can be read without opening them. */
  function showSummaries() {
    if (!drawnFrom) return;
    const { estimate, scenario } = drawnFrom;
    const { adults, dependents, dependentCare } = scenario.filingUnit;
    const q = estimate.quantities;
    const amount = (input: { status: string; value?: number }) =>
      input.status === "available" && input.value !== undefined ? usd(input.value) : "";
    const total = (key: "annualQualifyingPension") => adults.reduce((sum, adult) => sum + (adult[key] ?? 0), 0);
    const benefits = adults.reduce((sum, adult) => sum + (adult.socialSecurityBenefits?.gross ?? 0), 0);
    const pension = total("annualQualifyingPension");
    const premiums = q.workers.status === "complete" ? q.workers.value.map(worker => worker.healthPremium) : [];
    const premium = premiums.reduce((sum, input) => sum + (input.status === "available" ? input.value : 0), 0);
    const text: Record<Card, string> = {
      household: adults.length > 1 ? `Ages ${adults[0].age} and ${adults[1].age}` : `Age ${adults[0].age}`,
      children: dependents.length
        ? `${dependents.length}${dependentCare?.persons.length ? ", with care costs" : ""}`
        : "None",
      home:
        scenario.tenure === "renter"
          ? `Rent${amount(q.monthlyQualifyingRent) && ` ${amount(q.monthlyQualifyingRent)} a month`}`
          : `Own, ${amount(q.homeValue)}`,
      retirement:
        [pension && `${usd(pension)} pension`, benefits && `${usd(benefits)} Social Security`]
          .filter(Boolean)
          .join(", ") || "None",
      spending: amount(q.annualTaxableSpending),
      deductions: premium ? `${usd(premium)} health premiums` : "None",
    };
    for (const name of cardNames) qs(root, `#us-cards [data-card="${name}"] small`).textContent = text[name];
  }

  /** Show the open card's part of the wage form beside its questions. */
  function showCard() {
    const { card } = topics;
    for (const button of root.querySelectorAll<HTMLElement>("#us-cards button"))
      button.setAttribute("aria-expanded", String(button.dataset.card === card));
    for (const panel of root.querySelectorAll<HTMLElement>("[data-panel]")) panel.hidden = panel.dataset.panel !== card;
    $("us-panel-title").textContent = cards[card].title;
    const tip = qs<HTMLElement>(root, "#us-panel .info");
    tip.dataset.tip = cards[card].tip;
    tip.setAttribute("aria-label", `About ${cards[card].title.toLowerCase()}`);
  }
  /** Open the card that a box is on, and whatever is folded around it. */
  function reveal(id: string) {
    const panel = document.getElementById(id)?.closest<HTMLElement>("[data-panel]")?.dataset.panel;
    const card = cardNames.find(name => name === panel) ?? topics.cardOf(id.replace("us-topic-", ""));
    if (card && card !== topics.card) {
      topics.open(card);
      showCard();
    }
    const box = document.getElementById(id);
    for (let fold = box?.closest("details"); fold; fold = fold.parentElement?.closest("details")) fold.open = true;
    return box;
  }
  function goTo(id: string) {
    const box = reveal(id);
    if (!box) return;
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  /** Accept the finished entries together with the last accepted household, or show why not. */
  function update(edited?: HTMLElement) {
    if (edited) edits = [...edits.filter(id => id !== edited.id), edited.id];
    const selectedHome = jurisdictionSchema.parse(entries("home"));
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
      errorMessage.textContent = error instanceof Error ? error.message : "Check the household entries.";
      hold(invalid);
    }
    $("us-example").hidden = !defaults.has("wages-1");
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
      else if (at?.isConnected && !(at instanceof HTMLFormElement))
        putAfter(at.closest(".benchmarks") ?? at.closest(".money") ?? at.closest("label") ?? at, errorMessage);
      else {
        const parent = at?.isConnected ? at : $("us-pay-card");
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
        return { name: "The number of children", ...(shown && { value: String(saved.count) }) };
      }
      control = $("us-filing");
    }
    const legend = (control.closest("fieldset") ?? control).querySelector("legend")?.textContent;
    const label = root.querySelector(`label[for="${CSS.escape(control.id)}"]`) ?? control.closest("label");
    const text = label?.textContent?.trim();
    const name = [legend, text].filter(Boolean).join(" · ") || "This change";
    return { name, ...(shown && { value: valueInUse(control) }) };
  }

  function valueInUse(control: HTMLElement): string | undefined {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    const show = (value: string, money: boolean) =>
      money && Number(value) >= 0 && value !== "" ? `$${Number(value).toLocaleString("en-US")}` : value;
    const money = "money" in control.dataset;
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
    blank("Finish the household entries to see the totals.");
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
    note(undefined, () => $("us-pay-card"), true);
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
    for (const id of [work.edits.at(-1), work.typed?.id]) if (id) reveal(id);
    const box = work.typed && document.getElementById(work.typed.id);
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
  root.addEventListener("toggle", guard.follow, true);

  qs(root, "#us-cards").addEventListener("click", ({ target }) => {
    const button = target instanceof Element && target.closest<HTMLElement>("button");
    const card = button && cardNames.find(name => name === button.dataset.card);
    if (!card) return;
    topics.open(card);
    showCard();
  });
  qs(root, ".comparison-view").addEventListener("click", ({ target }) => {
    const button = target instanceof Element && target.closest<HTMLElement>("button");
    const view = button && button.dataset.view;
    if (!view) return;
    for (const tab of root.querySelectorAll<HTMLElement>(".comparison-view button"))
      tab.setAttribute("aria-pressed", String(tab === button));
    $("us-states-view").hidden = view !== "states";
    $("us-breakdown-view").hidden = view !== "breakdown";
    comparison.hidden = view === "pair";
    $("us-pair").hidden = view !== "pair";
    showPair(view === "pair");
  });
  pin.addEventListener("click", () => {
    scrollTo({ top: results.getBoundingClientRect().top + scrollY - 8, behavior: "smooth" });
  });
  // The bar takes over once the last of the results leaves the top of the screen.
  new IntersectionObserver(
    ([entry]) => pin.classList.toggle("is-shown", !entry.isIntersecting && entry.boundingClientRect.top < 0),
    { rootMargin: "-90px 0px 0px" },
  ).observe(results);
  // A desktop pane that is taller than the window scrolls until its last line is in view.
  new ResizeObserver(() => results.style.setProperty("--results-height", `${results.offsetHeight}px`)).observe(results);

  /** Show every entry of the wage form, except in a box that is being typed in. */
  function showForm() {
    const names = () =>
      Array.from(form.elements).filter(
        (el): el is HTMLInputElement | HTMLSelectElement =>
          (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && !!el.name,
      );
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
      const example = /^(?:wages|age)-1$/.test(name) && defaults.has("wages-1");
      origin.textContent = control.value === "" || !defaults.has(name) || !example ? "" : "Example";
    }
    for (const n of roster.dependents.keys()) $(`us-counts-${n + 1}`).textContent = creditsLine(n + 1);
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
    const [, child] = /^(?:dependent-age|relationship)-(\d+)$/.exec(control.name) ?? [];
    if (child) assumeCredits(child);
    update(control);
  }

  /** Tick the credits that a child of this age usually counts for, unless the visitor has answered. */
  function assumeCredits(n: string) {
    const age = entries(`dependent-age-${n}`);
    if (typeof age !== "number" || !Number.isInteger(age)) return;
    const relationship = dependentSchema.relationship.parse(entries(`relationship-${n}`));
    for (const [key, entry] of Object.entries(usualCredits(age, relationship)))
      if (defaults.has(`${key}-${n}`)) entered.set(`${key}-${n}`, { entry, text: "" });
  }

  form.addEventListener("submit", e => e.preventDefault());
  root.addEventListener("change", ({ target }) => {
    if (!(target instanceof HTMLSelectElement || target instanceof HTMLInputElement)) return;
    if (target.form !== form || !target.name) return;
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
      defaults = new Set(draft.defaults);
      topics.restore(draft.view, defaults.has("tenure"));
      showCard();
      $("us-pay").replaceChildren();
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
