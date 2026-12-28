import workerSource from "virtual:us/worker";
import { ZodError } from "zod";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import { changeHome, propertyBill, qualifyingPayments, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { textBoxes } from "../boxes.ts";
import { undoableChange } from "../cleared.ts";
import { editGuard, putAfter } from "../guard.ts";
import {
  newPersonId,
  peopleIn,
  personGroup,
  type Roster,
  rememberClaimant,
  removePeople,
  resizeRoster,
  rosterOf,
} from "../people.ts";
import { everyState, stateChart, usd } from "../regions/chart.ts";
import { shell } from "../shell.ts";
import { type Card, cardNames, cards } from "../topics/cards.ts";
import { careAgeProblem, careDraftFromScenario } from "../topics/care.ts";
import { topicEditor } from "../topics/editor.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import { continueBillSwitch } from "../topics/fields.ts";
import { isBillOrAdjustment } from "../topics/qualifying-payment.ts";
import type { TopicView } from "../topics/view.ts";
import { acceptDraft, openedScenario, sameLink, startingDraft, type WageDraft, wageHash } from "./draft.ts";
import {
  checkJoiningSpouse,
  creditsLine,
  type Entry,
  enteredIn,
  entryText,
  field,
  maxDependents,
  newEntry,
  readFilingUnit,
  savedEntries,
  showPeople,
  withCreditDefaults,
} from "./fields.ts";
import { paySliders, placeSlider } from "./pay-slider.ts";
import { type Chip, peopleChips } from "./people-chips.ts";
import {
  answerDollars,
  type Results,
  seniorHome,
  showAssumed,
  showBasis,
  showBreakdown,
  showHalfBenefits,
  showLowest,
  showTotals,
} from "./result.ts";
import {
  keepBenefits,
  keepUnfinished,
  readBenefits,
  readUnfinished,
  rememberHead,
  type Unfinished,
  wasHead,
} from "./unfinished.ts";
import css from "./wages.css" with { type: "text" };
import type { WageRequest } from "./worker.ts";

const married = "married-filing-jointly";
/** What someone new needs before they count. The rest has a usual answer. */
const needed = { adults: ["wages", "age"], dependents: ["dependent-age"] } as const;

/** How long the typing has to stop before an amount counts. */
const typingPause = 300;
/** A state's name as its menu has room for. */
const menuName = (code: UsScenario["home"]) => (code === "US-DC" ? "Washington, DC" : jurisdictionNames[code]);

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
      <div class="scenario-head"><h2 id="us-pay-title">Your household</h2></div>
      <div class="us-pay-grid"><div id="us-pay"></div>
      ${field(
        "filing",
        "Filing status",
        `<select CONTROL><option value="single">Single</option>
        <option value="married-filing-jointly">Married</option>
        <option value="head-of-household">Head of household</option></select>`,
      )}</div>
      <div id="us-people" class="people" role="group" aria-label="People in your household"></div>
      <button type="button" class="linkbtn" id="us-restart">Start over</button>
      <p class="us-note" id="us-joining" role="status"></p>
    </section>
    <section class="results us-results" id="us-results" aria-label="Results">
      <div class="result-tools"><fieldset class="seg comparison-view" aria-label="Results to show">
        <button type="button" data-view="states" aria-pressed="true">All states</button>
        <button type="button" data-view="breakdown" aria-pressed="false">Breakdown</button>
        <button type="button" data-view="pair" aria-pressed="false">California and Canada</button></fieldset></div>
      <div id="us-comparison">
        <div class="chart-heading"><div class="lbl-row"><h2 id="us-title">Tax across the US</h2>${info("About these estimates", "We assume you live and work in one state all year, with one private-sector job per worker. We estimate state tax paid before refundable credits, as with ordinary withholding. Arkansas uses tax after credits. In DC you can enter the actual payment. Your household is saved on this device. Unfinished entries stay in this tab until you close it or open another household.")}</div>
          <div class="us-basis"><p id="us-basis"></p><p id="us-stale" role="status"></p></div></div>
        <div class="benchmarks">
          <div><label class="benchmark-label" for="us-home">Home state</label>
            <select id="us-home" name="home" form="us-form" class="prov-select" aria-describedby="us-origin-home"></select>
            <strong id="us-home-total"></strong><small id="us-origin-home" class="sr-only"></small></div>
          <div class="us-destination"><label class="benchmark-label" for="us-destination">Compare with</label>
            <select id="us-destination" class="prov-select"></select><strong id="us-away-total"></strong></div>
        </div>
        <p id="us-difference" role="status"></p><p id="us-lowest"></p><div id="us-needs"></div>
        <details id="us-assumed" hidden><summary id="us-assumed-title"></summary><div id="us-assumed-list"></div></details>
      </div>
      <section id="us-states-view" aria-label="Yearly tax in every state"></section>
      <section id="us-breakdown-view" aria-label="Tax by type" hidden></section>
      <section id="us-pair" aria-labelledby="us-pair-title" hidden></section>
    </section>
    <div class="us-editor-wrap"><section class="control us-editor" id="us-editor" aria-label="Your household in detail">
      <fieldset class="tabbar" id="us-cards" aria-label="What to edit">${cardNames
        .map(
          name =>
            `<button type="button" data-card="${name}" aria-expanded="false" aria-controls="us-panel"><b>${cards[name].title}</b><small></small></button>`,
        )
        .join("")}</fieldset>
      <div id="us-panel"><div class="lbl-row"><h3 id="us-panel-title"></h3>${info("About this card", "")}</div>
      <div data-panel="household"><div id="us-adults"></div></div>
      <div data-panel="children"><div id="us-dependents"></div>
        <button type="button" class="linkbtn" id="us-add-child"></button></div>
      <section id="us-topics" aria-labelledby="us-panel-title"></section></div>
    </section></div></div>
    <button type="button" id="us-pin"></button>`;
  const cleared = document.createElement("div");
  cleared.id = "us-cleared";
  cleared.innerHTML = '<p role="status"></p><button type="button" id="us-undo-cleared">Undo</button>';
  const form = $<HTMLFormElement>("us-form");
  const errorMessage = document.createElement("p");
  errorMessage.id = "us-form-error";
  errorMessage.setAttribute("role", "alert");
  const home = $<HTMLSelectElement>("us-home");
  for (const code of jurisdictionSchema.options) home.add(new Option(menuName(code), code));
  const results = $("us-results");
  const comparison = $("us-comparison");
  const pin = $("us-pin");
  const copy = $<HTMLButtonElement>("copy-link");
  const calculator = new CalculationClient<WageRequest, TopicEstimate>(workerSource);
  const editors = [$("us-pay-card"), comparison, $("us-editor")];
  const boxes = textBoxes(root, editors, box => (box.form === form && box.name ? () => enter(box) : undefined));
  const guard = editGuard([...editors, $("us-states-view")], undo, group => {
    topics.showCareAge(group);
    showCard();
  });
  const topics = topicEditor($("us-topics"), boxes, update, guard.sweep, used =>
    newPersonId("care-person", base, { retired: roster.retired, used }),
  );
  const chart = stateChart($("us-states-view"), pin, state => {
    if (!guard.locked) topics.compare(state);
  });
  /** What the results on the page were drawn from. They stay visible while the next ones are calculated. */
  let drawnFrom: Results | undefined;
  /** The last accepted household. Only accepting another one changes it. */
  let base: UsScenario;
  /** Finished entries of the wage form that aren't accepted yet, by `keyOf` their control. */
  const entered = new Map<string, { entry: Entry; text: string }>();
  /** What the accepted household holds for each control. */
  let saved: Record<string, Entry> = {};
  /** Who the rows of the form stand for. It differs from the accepted household while people are joining or leaving. */
  let roster: Roster = { adults: [], dependents: [] };
  /** Controls are numbered by row. This says who a control is about, so that an answer stays with its person. */
  function personOf(name: string) {
    const [, field, n] = /^(.+)-(\d+)$/.exec(name) ?? [];
    if (!n) return;
    const list = /^(wages|age|ssn)$/.test(field) ? "adults" : "dependents";
    const id = roster[list][Number(n) - 1];
    return { field, id, at: base.filingUnit[list].findIndex(person => person.id === id) };
  }
  const keyOf = (name: string) => {
    const person = personOf(name);
    return person ? `${person.field} ${person.id}` : name;
  };
  /** Whether a control belongs to someone who isn't in the accepted household. */
  const isNew = (name: string) => personOf(name)?.at === -1;
  /** What the accepted household holds for a control, or what someone new starts with. */
  function savedFor(name: string) {
    const person = personOf(name);
    if (!person) return saved[name];
    return person.at < 0 ? newEntry(name) : saved[`${person.field}-${person.at + 1}`];
  }
  const entries = (name: string) => {
    const mine = entered.get(keyOf(name));
    return mine ? mine.entry : savedFor(name);
  };
  /** Someone new whose boxes are still blank. They count once those are filled. Until then nothing is refused. */
  const missing = (list: Chip["list"], at: number) =>
    needed[list]
      .filter(field => isNew(`${field}-${at + 1}`) && entries(`${field}-${at + 1}`) === undefined)
      .map(field => (field === "wages" ? "pay" : "age"));
  const isJoining = (list: Chip["list"], at: number) => missing(list, at).length > 0;
  const joiners = () => ({
    adults: roster.adults.filter((_, at) => isJoining("adults", at)),
    dependents: roster.dependents.filter((_, at) => isJoining("dependents", at)),
  });
  /** Go back to the accepted household, with the people who are still joining it and what is known about them. */
  function settle(joining: ReturnType<typeof joiners>) {
    const ids = [...joining.adults, ...joining.dependents];
    for (const key of [...entered.keys()]) {
      const id = key.includes(" ") ? key.slice(key.indexOf(" ") + 1) : undefined;
      if (id === undefined ? key !== "filing" || !joining.adults.length : !ids.includes(id)) entered.delete(key);
    }
    const { adults, dependents, retired } = rosterOf(base.filingUnit, roster.retired);
    roster = {
      adults: [...adults, ...joining.adults],
      dependents: [...dependents, ...joining.dependents],
      retired,
    };
  }
  /** The status to go back to when a spouse leaves. */
  let statusAlone = "single";
  /** The household to save and calculate once the current event is over. */
  let unwritten: ReturnType<typeof acceptDraft> | undefined;
  let defaults: Set<string>;
  /** Everything that Undo goes back to, with the link it was written to. Missing until a household is accepted. */
  type Snapshot = ReturnType<typeof acceptDraft> & {
    work?: Unfinished;
    benefits: typeof topics.halfBenefits;
    head: boolean;
  };
  // Typeahead and arrow keys can report several changes during a single selection.
  let selection: { control: HTMLSelectElement; before: Snapshot } | undefined;
  root.addEventListener("focusout", ({ target }) => {
    if (selection?.control === target) selection = undefined;
  });
  let finished: (Omit<Snapshot, "benefits"> & { defaults: string[]; view: TopicView }) | undefined;
  const acceptedLink = () => finished?.hash;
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
    const area = ["us-basis", "us-lowest", "us-needs", "us-assumed-list", "us-breakdown-view"]
      .map(id => $(id))
      .find(part => part.contains(el));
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

  async function calculate({ scenario, defaults: seeded }: WageDraft, current: number) {
    // Take the assumptions from the same accepted answers as the total, even if another edit has started.
    const assumed = new Set(seeded);
    shown = undefined;
    results.dataset.busy = "";
    showStale();
    try {
      const { destination } = topics.view;
      const assumedChild = scenario.filingUnit.dependents.some(
        (d, i) =>
          (d.childTaxCreditQualifyingChild && assumed.has(`childTaxCreditQualifyingChild-${i + 1}`)) ||
          (d.otherDependentCreditEligible && assumed.has(`otherDependentCreditEligible-${i + 1}`)),
      );
      const answer = await calculator.calculate({ scenario, destination, chartMembers: everyState, assumedChild });
      await boxes.landed();
      if (answer && current === generation) {
        shown = answer;
        delete results.dataset.busy;
        holdStill(() => {
          topics.render(scenario, answer);
          drawnFrom = { estimate: answer, scenario, away: destination, defaults: assumed };
          draw();
        });
        if (waiting) resume(waiting);
        // The reply can bring the box, default or limit that the unfinished work is about.
        else if (unfinished && finished) update();
        // The typing or the slider went on while this was calculated.
        if (paused) countTyping();
        if (sliders.moving) countSlide();
        showStale();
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

  /** Redraw without moving the box in use on the screen, whatever changes its height above it. */
  function holdStill(redraw: () => void) {
    const box = document.activeElement;
    const at = box && $("us-editor").contains(box) ? box.getBoundingClientRect().top : undefined;
    redraw();
    if (at !== undefined && box === document.activeElement && box?.getClientRects().length)
      scrollBy({ top: box.getBoundingClientRect().top - at, behavior: "instant" });
  }

  /** Care statements, benefits and premiums count with the answers that go with them, even after a pause. */
  const follows = (box: HTMLInputElement) => {
    if (isBillOrAdjustment(box.id.replace(/^us-topic-/, ""))) return false;
    return (
      /^us-wages-/.test(box.id) ||
      (!!box.closest(".us-topic-row") && !/socialSecurity|care-|nmDays-|nmFee-|premium-/.test(box.id))
    );
  };
  let typing = 0;
  /** The typing has paused, but the last totals are still being calculated. */
  let paused = false;
  /** What a trial refused. It waits until its box is left. */
  let stuck: string | undefined;
  /** Whether a refusal is only a trial's, which leaves the page as it was. */
  let trying = false;
  /** Count the amount so far, if the household accepts it. What is still refused then waits until its box is left. */
  function countTyping() {
    paused = false;
    // Without a reply the calculator would have to start again, which is slow on a phone.
    if ("busy" in results.dataset) {
      paused = true;
      return;
    }
    const box = boxes.typed();
    if (!box?.value.trim() || !follows(box) || unfinished || waiting || !finished || guard.noted) return;
    boxes.tryTyped(() => {
      trying = true;
      try {
        boxes.commit(box);
        return !unfinished;
      } finally {
        trying = false;
        stuck = unfinished ? box.value : undefined;
        if (unfinished) dropTrial();
      }
    });
    showStale();
  }
  /** Take back the entries that were made since a household was last accepted. */
  function dropEdits() {
    for (const id of edits) entered.delete(keyOf(id.replace(/^us-/, "")));
    settle(joiners());
    edits = [];
    refused = undefined;
  }
  function dropTrial() {
    if (!finished) return;
    dropEdits();
    unfinished = false;
    defaults = new Set(finished.defaults);
    errorMessage.remove();
    for (const el of root.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute("aria-invalid");
    topics.undo(finished.view);
    topics.refuse();
    showForm();
  }

  const sliders = paySliders(root, countSlide, enter);
  /** Count the pay that a slider shows. While the calculator is busy, its reply does this. */
  function countSlide() {
    if (!("busy" in results.dataset)) finishPay();
    showStale();
  }

  function finishPay() {
    if (sliders.moving) update();
  }
  // A final change (including a keyboard step) must reach the URL before a reload starts.
  for (const type of ["change", "focusout"])
    root.addEventListener(type, event => {
      if (event.target instanceof HTMLInputElement && event.target.type === "range") finishPay();
    });

  /** Say so whenever the totals aren't yet those of what is on the page. */
  function showStale() {
    const typed = boxes.typed();
    const kind =
      unfinished ||
      waiting ||
      (typed && (!follows(typed) || !typed.value.trim() || typed.value === stuck || guard.noted))
        ? "open"
        : typed || sliders.moving || "busy" in results.dataset
          ? "soon"
          : "";
    if (results.dataset.stale === kind || !drawnFrom) return;
    results.dataset.stale = pin.dataset.stale = kind;
    $("us-stale").textContent =
      kind === "open"
        ? "Not updated yet. These totals are from before your last change."
        : kind
          ? "Updating the totals…"
          : "";
    pinNote();
  }

  /** Without totals the page says why, in place of all of them. */
  function blank(message: string) {
    delete results.dataset.busy;
    drawnFrom = undefined;
    for (const id of ["us-home-total", "us-away-total"]) $(id).textContent = "—";
    results.dataset.stale = pin.dataset.stale = "";
    for (const id of ["us-basis", "us-stale", "us-lowest", "us-difference", "us-needs", "us-breakdown-view"])
      $(id).replaceChildren();
    $("us-assumed").hidden = true;
    chart.clear(message);
    chart.pinned([], "");
  }

  /** The generic city and county slots also carry two different levies. Keep rate overrides generic. */
  function nameLocalLevies({ scenario, away }: Results) {
    const list = $("us-assumed-list");
    for (const [state, slot, label] of [
      ["US-CO", "city", "Occupational privilege tax"],
      ["US-OH", "county", "School district income tax"],
    ] as const) {
      const home = state === scenario.home;
      if (!home && state !== away) continue;
      const key = `${slot}EffectivePercentOfGross` as const;
      if (home && scenario.homeOverrides?.[key] !== undefined) continue;
      const amount = document.querySelector(`#us-local-${home ? "home" : "away"} [data-line="${slot}-income"]`);
      const term = amount?.previousElementSibling?.firstChild;
      if (term) term.textContent = label;
      const name = jurisdictionNames[state];
      if (home) {
        const change = list.querySelector(`button[data-control="us-topic-${key}"]`);
        if (!change) continue;
        change.textContent = change.textContent.replace(/^(City|County) income tax/, label);
        change.setAttribute("aria-label", `Change ${name} ${change.textContent}`);
      } else {
        const generic = slot === "city" ? "City income tax" : "County income tax";
        for (const text of list.querySelectorAll(`section[data-state="${name}"] li > div > span`))
          if (text.textContent === `${generic} (home only)`) text.textContent = `${label} (home only)`;
      }
    }
  }

  function draw() {
    if (!drawnFrom) return;
    const { estimate, scenario, away } = drawnFrom;
    noteFocus();
    chart.render(
      estimate.states,
      scenario.home,
      away,
      new Map(estimate.chart.map(row => [row.jurisdiction, row.assumption])),
    );
    const find = (path: string, state: UsScenario["home"]) => {
      const id = topics.locate(path, state);
      return id && `us-topic-${id}`;
    };
    difference = showTotals(drawnFrom, find, goTo);
    // What the calculator doesn't know can't be in its totals, so it is said beside them.
    halfCounted = showHalfBenefits(topics.halfBenefits, scenario, goTo);
    showLowest(drawnFrom, state => {
      if (!guard.locked) topics.compare(state);
    });
    showAssumed(drawnFrom, topics.names(), find, goTo);
    showBreakdown($("us-breakdown-view"), drawnFrom);
    nameLocalLevies(drawnFrom);
    const example = drawnFrom.defaults.has("wages-1") && scenario.filingUnit.adults.length === 1;
    showBasis(drawnFrom, example, () => showCards("us-topic-tenure"));
    pinNote();
    showSummaries();
    returnFocus();
    // Its button may just have been replaced.
    if (!document.querySelector('[aria-describedby="tip"]')) shell().hideTip();
    if (guard.locked) guard.sweep();
    placePin();
  }
  let difference = "";
  let halfCounted = false;
  function pinNote() {
    if (!drawnFrom) return;
    const { scenario, away } = drawnFrom;
    const { stale } = results.dataset;
    chart.pinned(
      [
        { name: jurisdictionNames[scenario.home], total: $("us-home-total").textContent, role: "home" },
        ...(away
          ? [{ name: jurisdictionNames[away], total: $("us-away-total").textContent, role: "away" } as const]
          : []),
      ],
      stale === "open" ? "Not updated yet" : stale ? "Updating…" : halfCounted ? "Without Social Security" : difference,
    );
  }

  /** One line on each card, so that the household can be read without opening them. */
  function showSummaries() {
    if (!drawnFrom) return;
    const { estimate, scenario } = drawnFrom;
    const { adults, dependents, dependentCare } = scenario.filingUnit;
    const q = estimate.quantities;
    const amount = (input: { status: string; value?: number }) =>
      input.status === "available" && input.value !== undefined ? answerDollars(input.value) : "";
    const total = (key: "annualQualifyingPension") => adults.reduce((sum, adult) => sum + (adult[key] ?? 0), 0);
    const benefits = adults.reduce(
      (sum, adult) => sum + (adult.socialSecurityBenefits?.gross ?? adult.unfiledSocialSecurity?.gross ?? 0),
      0,
    );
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
          : seniorHome(estimate.home)
            ? "Own, typical senior’s home"
            : `Own, ${amount(q.homeValue)}`,
      retirement:
        [
          pension && `${usd(pension)} pension`,
          benefits && `${usd(benefits)} Social Security`,
          halfCounted && "Social Security not counted",
        ]
          .filter(Boolean)
          .join(", ") || "None",
      spending: amount(q.annualTaxableSpending),
      deductions: premium ? `${answerDollars(premium)} health premiums` : "None",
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
  /** Go to a box, with the cards above it. */
  function showCards(id: string) {
    const box = reveal(id);
    box?.focus({ preventScroll: true });
    if (box) bringCards(box);
  }
  /** Scroll the cards to the top, unless the box can be seen already. */
  function bringCards(box: Element) {
    const { top, bottom } = visible();
    const cardsAt = $("us-cards").getBoundingClientRect();
    if (cardsAt.top >= top && box.getBoundingClientRect().bottom <= bottom - 8) return;
    if (box.getBoundingClientRect().bottom - cardsAt.top > bottom - top - pin.offsetHeight - 24)
      box.scrollIntoView({ block: "center", behavior: "instant" });
    else $("us-cards").scrollIntoView({ block: "start", behavior: "instant" });
  }

  /** Accept the finished entries together with the last accepted household, or show why not. */
  function update(edited?: HTMLElement, restoredView?: TopicView) {
    clearTimeout(typing);
    if (edited || topics.edits) {
      if (!edited || edited !== selection?.control) selection = undefined;
      cleared.remove();
    }
    // What a slider shows is an entry too, whatever is counted first.
    for (const box of sliders.take()) {
      if (!personOf(box.name)?.id) continue;
      record(box);
      if (!edits.includes(box.id)) edits.push(box.id);
    }
    if (edited) edits = [...edits.filter(id => id !== edited.id), edited.id];
    const selectedHome = jurisdictionSchema.parse(entries("home"));
    const from = base.home === selectedHome ? base : changeHome(base, selectedHome);
    topics.setHome(from);
    const { controls, answers } = showForm();
    errorMessage.remove();
    for (const el of root.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute("aria-invalid");
    try {
      // A refused edit may have been partly written, so it only ever touches a copy.
      const next = structuredClone(from);
      // Older links can carry more people than the editor can add. Keep them all until the visitor removes one.
      if (roster.dependents.length > maxDependents)
        throw new Error(`Enter a number of dependents from 0 to ${maxDependents}. Remove a person to continue.`);
      const joining = joiners();
      if (joining.adults.length) checkJoiningSpouse(answers);
      const counted: Roster = {
        adults: roster.adults.filter(id => !joining.adults.includes(id)),
        dependents: roster.dependents.filter(id => !joining.dependents.includes(id)),
      };
      const rows = [...counted.adults, ...counted.dependents];
      const { adults, dependents } = next.filingUnit;
      removePeople(
        next,
        [...adults, ...dependents].map(({ id }) => id).filter(id => !rows.includes(id)),
      );
      // A couple files together once both of them count.
      const { filingStatus } = next.filingUnit;
      const known = (name: string) => (name === "filing" && joining.adults.length ? filingStatus : answers(name));
      const filingUnit = readFilingUnit(next.filingUnit, known, counted);
      rememberClaimant(next, filingUnit);
      if (edited?.id === "us-topic-annualPropertyBill") continueBillSwitch(base, next);
      const read = topics.read({ ...next, filingUnit }, !!finished);
      const problem = careAgeProblem(read.filingUnit);
      if (problem) throw new Error(problem);
      // Someone who was only on the care claim leaves with their card.
      const staying = peopleIn(read.filingUnit);
      const retired = removePeople(
        read,
        peopleIn(base.filingUnit).filter(id => !staying.includes(id)),
        roster.retired,
      );
      const seeded = controls.map(el => el.name).filter(key => defaults.has(key) && !rowIsJoining(key, joining));
      if (topics.defaultTenure) seeded.push("tenure");
      const view = structuredClone(restoredView ?? topics.view);
      if (typeof retired === "string") view.retiredThrough = retired;
      const hasView =
        view.retiredThrough ||
        view.card ||
        view.region ||
        view.destination ||
        view.topic !== "Household" ||
        view.units !== "us" ||
        view.advanced.length;
      unwritten = acceptDraft(
        {
          scenario: read,
          defaults: seeded,
          ...(hasView && { view }),
          ...(typeof retired === "number" && retired && { retired }),
        },
        base,
      );
      if (edited?.id === "us-topic-relief") continueBillSwitch(read, unwritten.draft.scenario);
      if (finished) {
        const before = { ...finished, benefits: topics.halfBenefits };
        if (edited instanceof HTMLSelectElement && document.activeElement === edited)
          selection ??= { control: edited, before };
        const change = undoableChange(
          edited && selection ? selection.before : before,
          unwritten.draft.scenario,
          roster,
          edited?.id,
        );
        // A pause can preview a valid amount, but only leaving the box or pressing Enter can discard answers.
        if (trying && change) {
          unwritten = undefined;
          unfinished = true;
          return;
        }
        if (change) offerUndo(change.snapshot, change.message);
        else if (anyJoining() || unwritten.hash !== finished.hash) cleared.remove();
      }
      base = unwritten.draft.scenario;
      if (topics.defaultTenure) defaults.add("tenure");
      else defaults.delete("tenure");
      finished = {
        ...unwritten,
        defaults: [...defaults],
        view,
        head: statusAlone === "head-of-household",
      };
      unfinished = false;
      saved = savedEntries(base);
      roster.retired = retired;
      settle(joining);
      guard.release();
      showForm();
      edits = [];
      refused = undefined;
      // The page has the totals of this household already, or waits for them.
      const same = finished.hash === asked;
      if (!same) shown = undefined;
      if (!same && previous) forgetRestart();
      if (same) unwritten = undefined;
      topics.accept(base, same ? shown : undefined);
      if (anyJoining()) finished.work = structuredClone(currentWork(finished.hash));
      keepBenefits(finished.hash, topics.halfBenefits);
      copy.disabled = false;
      // A benefit that isn't counted yet changes only what the page says about it.
      if (same && shown) draw();
    } catch (error) {
      unfinished = true;
      if (trying) return;
      topics.refuse();
      let invalid = root.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!invalid) {
        refused = culprit(error);
        invalid = refused ? document.getElementById(refused) : null;
        if (invalid?.matches("input, select")) invalid.setAttribute("aria-invalid", "true");
      }
      const reason = error instanceof Error ? error.message : "Check the household entries.";
      errorMessage.textContent = reason.replace(/ \(usd\)/i, "");
      hold(invalid);
    }
    boxes.afterEvent(write);
    showStale();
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
  /** Name a control and distinguish an entry above the bill from the amount used. */
  function describe(control: HTMLElement | null | undefined): { name: string; value?: string; lastEntry?: string } {
    if (waiting) return { name: "Your last entry" };
    if (!control) return { name: "This change" };
    // A new person is unfinished as a whole.
    const [, kind, n] = /^us-(.+)-(\d+)$/.exec(control.id) ?? [];
    if (n && control.matches("[form=us-form]") && isNew(`${kind}-${n}`))
      return { name: /^(wages|age|ssn)$/.test(kind) ? "Your spouse" : `Child ${n}` };
    const legend = (control.closest("fieldset") ?? control).querySelector("legend")?.textContent;
    const label = root.querySelector(`label[for="${CSS.escape(control.id)}"]`) ?? control.closest("label");
    const text = label?.textContent?.trim();
    const name = [legend, text].filter(Boolean).join(" · ") || "This change";
    const payment = qualifyingPayments.find(p => control.id === `us-topic-${p.key}`);
    if (payment) {
      const entered = base.filingUnit[payment.key];
      const bill = propertyBill(base, payment.state);
      if (entered !== undefined && bill !== undefined && entered > bill) return { name, lastEntry: usd(entered) };
    }
    return { name, ...(shown && { value: valueInUse(control) }) };
  }

  function valueInUse(control: HTMLElement): string | undefined {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    const show = (value: string, money: boolean) =>
      money && Number(value) >= 0 && value !== "" ? `$${Number(value).toLocaleString("en-US")}` : value;
    const money = "money" in control.dataset;
    let value: string | undefined;
    if (control.form === form) {
      const wage = /^wages-(\d+)$/.exec(control.name);
      if (wage) {
        const workers = shown?.quantities.workers;
        const worker = workers?.status === "complete" && workers.value[Number(wage[1]) - 1];
        return worker && shown?.home.status === "available" ? show(String(worker.grossAnnualWages), true) : undefined;
      }
      const entry = savedFor(control.name);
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

  /** Undo the accepted change as a whole, including the previous bill or spouse, link and unfinished benefits. */
  function offerUndo(snapshot: Snapshot, message: string) {
    qs(cleared, "p").textContent = message;
    qs<HTMLButtonElement>(cleared, "button").onclick = () => {
      if (unfinished || !cleared.isConnected) return;
      restoreSnapshot(snapshot);
    };
    root.append(cleared);
  }

  function undo() {
    const first = edits[0];
    boxes.discard();
    waiting = undefined;
    if (!finished) return;
    dropEdits();
    defaults = new Set(finished.defaults);
    guard.release();
    topics.undo(finished.view);
    update(undefined, finished.view);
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
      rememberHead(
        accepted.hash,
        accepted.draft.scenario.filingUnit.filingStatus === married && statusAlone === "head-of-household",
      );
      commit(accepted.draft, accepted.hash);
      void calculate(accepted.draft, ++generation);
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
    if (!unfinished && !box && !anyJoining()) return keepUnfinished(undefined);
    keepUnfinished(currentWork(finished.hash, box));
  }
  function currentWork(link: string, box?: HTMLInputElement): Unfinished {
    return {
      link,
      entries: [...entered],
      roster,
      defaults: [...defaults],
      topics: topics.edits,
      view: topics.view,
      card: topics.card,
      edits,
      ...(box && { typed: { id: box.id, text: box.value } }),
    };
  }

  /** Lock the page until the calculator replies, unless this work belongs to another household. */
  function expect(work: Unfinished | undefined) {
    if (!work || !finished || !sameLink(work.link, finished.hash)) return;
    // Even a blank new row rechecks benefits set aside for the other people.
    if (!work.edits.length && !work.typed && !work.topics && !Object.keys(topics.halfBenefits).length)
      return resume(work);
    waiting = work;
    keepUnfinished(work);
    note(undefined, () => $("us-pay-card"), true);
  }
  /** Bring back unfinished work, now that the page has every box and limit it had then. */
  function resume(work: Unfinished) {
    waiting = undefined;
    guard.release();
    topics.resume(work.topics, work.view);
    // The active card may differ from the topic in an old link. Mount it before finding the refused controls.
    if (work.card && cardNames.includes(work.card) && work.card !== topics.card) {
      topics.open(work.card);
      showCard();
    }
    ({ roster, edits } = work);
    defaults = new Set(work.defaults);
    for (const [name, { entry, text }] of work.entries) entered.set(name, { entry: entry ?? Number.NaN, text });
    // Opening a card to recover unfinished text must keep the link and totals of the last finished edit.
    update(undefined, finished?.view);
    for (const id of [work.edits.at(-1), work.typed?.id]) if (id) reveal(id);
    const box = work.typed && document.getElementById(work.typed.id);
    if (!work.typed || !(box instanceof HTMLInputElement) || box.disabled) return;
    boxes.retype(box, work.typed.text);
    if (!unfinished) note(box, () => box, false);
  }
  function flushPay() {
    if (root.hidden) return;
    finishPay();
    boxes.flush();
    keep();
  }
  window.addEventListener("pagehide", flushPay);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushPay();
  });
  // Closing a section would hide the note and Undo with the unfinished box.
  root.addEventListener("toggle", guard.follow, true);

  qs(root, "#us-cards").addEventListener("click", ({ target }) => {
    const button = target instanceof Element && target.closest<HTMLElement>("button");
    const card = button && cardNames.find(name => name === button.dataset.card);
    if (!card) return;
    topics.open(card);
    showCard();
    const first = Array.from(root.querySelectorAll("#us-panel :is(input, select, .linkbtn)")).find(
      el => el.getClientRects().length,
    );
    bringCards(first ?? $("us-panel"));
  });
  qs(root, ".comparison-view").addEventListener("click", ({ target }) => {
    const button = target instanceof Element && target.closest<HTMLElement>("button");
    const view = button ? button.dataset.view : undefined;
    if (!view) return;
    for (const tab of root.querySelectorAll<HTMLElement>(".comparison-view button"))
      tab.setAttribute("aria-pressed", String(tab === button));
    $("us-states-view").hidden = view !== "states";
    $("us-breakdown-view").hidden = view !== "breakdown";
    comparison.hidden = view === "pair";
    $("us-pair").hidden = view !== "pair";
    showPair(view === "pair");
    placePin();
  });
  pin.addEventListener("click", () => {
    scrollTo({ top: results.getBoundingClientRect().top + scrollY - 8, behavior: "smooth" });
  });
  /** The part of the page that can be seen, without what a phone's keyboard covers. */
  function visible() {
    const view = window.visualViewport;
    // While the page is zoomed in, only its layout says what is where.
    const top = view && view.scale < 1.05 ? view.offsetTop : 0;
    return { top, bottom: top + (view && view.scale < 1.05 ? view.height : innerHeight) };
  }
  /** The bar takes over as soon as either total can't be seen. The small chart joins it once the chart is gone too. */
  function placePin() {
    if (root.hidden) return;
    const { top, bottom } = visible();
    // The state pair would be misleading while the province comparison is open.
    const seen =
      comparison.hidden ||
      ["us-home-total", "us-away-total"].every(id => {
        const at = $(id).getBoundingClientRect();
        return at.top >= top && at.bottom <= bottom;
      });
    pin.style.top = `${top}px`;
    pin.classList.toggle("is-shown", !seen && !!drawnFrom);
    pin.classList.toggle("has-bars", results.getBoundingClientRect().bottom < top + 90);
  }
  let placing = 0;
  const placeSoon = () => {
    cancelAnimationFrame(placing);
    placing = requestAnimationFrame(placePin);
  };
  for (const target of [window, window.visualViewport])
    for (const type of ["scroll", "resize"]) target?.addEventListener(type, placeSoon, { passive: true });
  root.addEventListener("focusin", placeSoon);
  // A desktop pane that is taller than the window scrolls until its last line is in view.
  new ResizeObserver(() => {
    results.style.setProperty("--results-height", `${results.offsetHeight}px`);
    placeSoon();
  }).observe(results);

  // The first tap on an amount selects it, so that typing replaces it.
  let arriving: HTMLInputElement | undefined;
  function arrive({ target }: Event) {
    arriving = target instanceof HTMLInputElement && "money" in target.dataset ? target : undefined;
    arriving?.select();
  }
  root.addEventListener("focusin", arrive);
  // Enter finishes the amount but stays in its box. What is typed next is a new amount.
  root.addEventListener("keydown", event => {
    if (event.key === "Enter") arrive(event);
    if (event.key === "Escape" && !event.isComposing && guard.noted && event.target === boxes.typed()) {
      event.preventDefault();
      undo();
    }
  });
  root.addEventListener("click", ({ target }) => {
    // The tap itself puts the caret where the finger was.
    if (target === arriving && arriving?.selectionStart === arriving?.selectionEnd) arriving?.select();
    arriving = undefined;
  });
  root.addEventListener("input", ({ target }) => {
    cleared.remove();
    if (target instanceof HTMLInputElement && target.id.startsWith("us-wages-"))
      target.classList.toggle("us-long", target.value.length > 6);
    clearTimeout(typing);
    paused = false;
    typing = window.setTimeout(countTyping, typingPause);
    showStale();
  });

  /** Show every entry of the wage form, except in a box that is being typed in. */
  function showForm() {
    const names = () =>
      Array.from(form.elements).filter(
        (el): el is HTMLInputElement | HTMLSelectElement =>
          (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && !!el.name,
      );
    const before = new Set(names().map(el => el.name));
    showPeople(roster);
    const controls = names();
    const after = new Set(controls.map(el => el.name));
    for (const name of before) if (!after.has(name)) defaults.delete(name);
    // Someone with only half their entries must not affect another person's eligibility.
    const counted = { ...roster, adults: roster.adults.filter((_, i) => !isJoining("adults", i)) };
    const answers = withCreditDefaults(entries, defaults, counted, base.filingUnit);
    for (const control of controls) {
      const { name } = control;
      const entry = answers(name);
      // A person who isn't in the household yet starts with the editor's defaults.
      if (!before.has(name) && entry !== undefined && isNew(name) && !entered.has(keyOf(name))) defaults.add(name);
      if (control instanceof HTMLSelectElement) control.value = String(entry);
      else if (control.type === "checkbox") control.checked = entry === true;
      else {
        boxes.show(control, entryText(control, entry) ?? entered.get(keyOf(name))?.text ?? "");
        if (name.startsWith("wages-")) control.classList.toggle("us-long", control.value.length > 6);
      }
      const origin = $(`us-origin-${name}`);
      control.setAttribute("aria-describedby", origin.id);
      control.dataset.group = groupOf(name);
      const example = name === "wages-1" && defaults.has(name);
      origin.textContent = example
        ? "Example"
        : entry === undefined
          ? ""
          : defaults.has(name)
            ? "Assumed"
            : "User-entered";
      origin.classList.toggle("sr-only", !example && !(defaults.has(name) && /Credit|eitc/.test(name)));
      if (/^wages-/.test(name) && !(typeof entry === "number" && Number.isNaN(entry)))
        placeSlider(control as HTMLInputElement, Number(entry ?? 0));
    }
    for (const n of roster.dependents.keys()) $(`us-counts-${n + 1}`).textContent = creditsLine(n + 1);
    showChips();
    return { controls, answers };
  }
  const anyJoining = () => Object.values(joiners()).some(ids => ids.length > 0);
  /** Whether a control's row stands for someone who is still joining. */
  function rowIsJoining(name: string, { adults, dependents }: ReturnType<typeof joiners>) {
    const id = personOf(name)?.id;
    return id !== undefined && [...adults, ...dependents].includes(id);
  }

  function showChips() {
    const chip = (list: Chip["list"]) => (id: string, at: number) => {
      const box = `${list === "adults" ? "age" : "dependent-age"}-${at + 1}`;
      const age = entries(box);
      const [first] = missing(list, at);
      return {
        id,
        list,
        at,
        joining: !!first,
        // Someone new can be removed again while a box of theirs is refused.
        group: isNew(box) ? "people" : undefined,
        name: list === "dependents" ? `Child ${at + 1}` : at ? "Spouse" : "You",
        detail: first ? `Add ${first}` : Number.isSafeInteger(age) ? `Age ${age}` : "Check age",
      };
    };
    const people = [...roster.adults.map(chip("adults")), ...roster.dependents.map(chip("dependents"))];
    const room = { adults: roster.adults.length < 2, dependents: roster.dependents.length < maxDependents };
    chips.show(people, room);
    const add = $("us-add-child");
    add.hidden = !room.dependents;
    add.textContent = roster.dependents.length ? "Add another" : "Add a child or someone else you support";
    $("us-joining").textContent = people
      .filter(({ joining }) => joining)
      .map(({ list, at, name }) => {
        const who = list === "adults" ? "Your spouse" : name;
        return `${who} counts once you enter their ${missing(list, at).join(" and ")}.`;
      })
      .join(" ");
  }
  const chips = peopleChips($("us-people"), {
    open({ list, at }) {
      if (list === "dependents") showCards(`us-dependent-age-${at + 1}`);
      else if (at) goTo(missing(list, at)[0] === "pay" ? "us-wages-2" : "us-age-2");
      else showCards("us-age-1");
    },
    remove(chip) {
      if (chip.list === "adults") setFiling(statusAlone);
      else {
        leave("dependents", chip.at);
        update();
      }
      chips.focusAdder(chip.list);
    },
    add(list) {
      if (list === "adults") {
        setFiling(married);
        goTo("us-wages-2");
      } else addChild();
    },
  });
  $("us-add-child").onclick = addChild;
  /** One at a time: a child without an age comes first. */
  function addChild() {
    const blank = roster.dependents.findIndex((_, at) => isJoining("dependents", at));
    if (blank < 0) {
      resizeRoster(roster, { dependents: roster.dependents.length + 1 }, base);
      update();
    }
    showCards(`us-dependent-age-${blank < 0 ? roster.dependents.length : blank + 1}`);
  }
  /** Take someone's row out. The rows after it move up, with the marks of their untouched controls. */
  function leave(list: Chip["list"], at: number) {
    const [gone] = roster[list].splice(at, 1);
    for (const key of [...entered.keys()]) if (key.endsWith(` ${gone}`)) entered.delete(key);
    const marks = [...defaults];
    defaults.clear();
    for (const name of marks) {
      const [, field, n] = /^(.+)-(\d+)$/.exec(name) ?? [];
      const mine = !!n && /^(wages|age|ssn)$/.test(field) === (list === "adults");
      if (!mine || Number(n) <= at) defaults.add(name);
      else if (Number(n) > at + 1) defaults.add(`${field}-${Number(n) - 1}`);
    }
  }
  /** A spouse joins or leaves with the filing status, whichever of the two the visitor uses. */
  function setFiling(status: string) {
    const before = String(entries("filing"));
    if (before !== married) statusAlone = before;
    defaults.delete("filing");
    entered.set("filing", { entry: status, text: status });
    if (status === married) resizeRoster(roster, { adults: 2 }, base);
    else if (roster.adults.length > 1) leave("adults", 1);
    update($("us-filing"));
  }

  /** The group that a control of the wage form is finished with. */
  function groupOf(name: string) {
    if (name === "filing" || isNew(name)) return "people";
    return /^(age|dependent-age)-/.test(name) ? `${name} ${personGroup("care", personOf(name)?.id ?? "")}` : name;
  }

  /** Record what one control holds, and nothing else. */
  function record(control: HTMLInputElement | HTMLSelectElement) {
    defaults.delete(control.name);
    // Emptying a new person's box again leaves it as it was.
    const blank = control.value === "" && !control.validity.badInput && savedFor(control.name) === undefined;
    if (blank) entered.delete(keyOf(control.name));
    else entered.set(keyOf(control.name), { entry: enteredIn(control), text: control.value });
  }
  function enter(control: HTMLInputElement | HTMLSelectElement) {
    if (control.name === "filing") return setFiling(control.value);
    record(control);
    update(control);
  }

  form.addEventListener("submit", e => e.preventDefault());
  root.addEventListener("change", ({ target }) => {
    if (!(target instanceof HTMLSelectElement || target instanceof HTMLInputElement)) return;
    if (target.form !== form || !target.name) return;
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target.type === "checkbox"))
      enter(target);
  });

  const restart = $("us-restart");
  let previous: Snapshot | undefined;
  function restoreSnapshot({ draft, hash, work, benefits, head }: Snapshot) {
    keepUnfinished(work);
    keepBenefits(hash, benefits);
    rememberHead(hash, head);
    restore(draft, hash);
  }
  function forgetRestart() {
    previous = undefined;
    restart.textContent = "Start over";
  }
  function startOver() {
    flushPay();
    if (previous) {
      restoreSnapshot(previous);
    } else {
      const before = finished && {
        draft: finished.draft,
        hash: finished.hash,
        work: readUnfinished(),
        benefits: topics.halfBenefits,
        head: statusAlone === "head-of-household",
      };
      keepUnfinished(undefined);
      keepBenefits("", {});
      restore(startingDraft());
      if (before) {
        previous = before;
        restart.textContent = "Undo start over";
      }
    }
    restart.focus();
  }
  restart.onclick = startOver;
  function restore(draft: WageDraft, acceptedHash?: string) {
    selection = undefined;
    forgetRestart();
    cleared.remove();
    boxes.discard();
    entered.clear();
    edits = [];
    refused = undefined;
    waiting = undefined;
    finished = asked = shown = undefined;
    unfinished = false;
    guard.release();
    // Undo already has the accepted draft. Parsing it again can reorder the fields in its link.
    base = acceptedHash ? draft.scenario : openedScenario(draft.scenario, draft.exact);
    saved = savedEntries(base);
    roster = rosterOf(base.filingUnit, draft.view?.retiredThrough ?? draft.retired);
    statusAlone =
      base.filingUnit.filingStatus === "head-of-household" ||
      (base.filingUnit.filingStatus === married && (wasHead(location.hash) || wasHead(acceptedHash ?? wageHash(draft))))
        ? "head-of-household"
        : "single";
    defaults = new Set(draft.defaults);
    topics.restore(draft.view, defaults.has("tenure"));
    showCard();
    $("us-pay").replaceChildren();
    $("us-adults").replaceChildren();
    $("us-dependents").replaceChildren();
    // Accepting the household clears what was kept.
    const work = readUnfinished();
    const benefits = readBenefits();
    update();
    const link = acceptedLink();
    if (link && benefits?.link && sameLink(benefits.link, link)) {
      topics.holdBenefits(benefits.benefits);
      keepBenefits(link, benefits.benefits);
    }
    expect(work);
  }
  return {
    restore,
    flushPay,
    suspend() {
      flushPay();
      generation++;
      calculator.cancel();
      copy.disabled = false;
    },
    /** Resolves once no press or tap is under way. */
    landed: boxes.landed,
    get unfinished() {
      return unfinished || anyJoining() || !!waiting || !!boxes.typed() || Object.keys(topics.halfBenefits).length > 0;
    },
  };
}
