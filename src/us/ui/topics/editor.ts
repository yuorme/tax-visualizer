import workerSource from "virtual:us/worker";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { pruneDcDisabilityClaimants, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import type { TextBoxes } from "../boxes.ts";
import { personGroup } from "../people.ts";
import { seniorHome } from "../wages/result.ts";
import type { WageRequest } from "../wages/worker.ts";
import {
  baseOf,
  billElsewhere,
  boxesFor,
  type Card,
  cardOfTopic,
  cards,
  choiceOf,
  labelOf,
  placeOf,
  tipOf,
} from "./cards.ts";
import {
  applyCareDraft,
  type CareDraft,
  type CareDraftRow,
  careDraftFromScenario,
  carePersonLabel,
  carePersonOptions,
  legacyCareSummary,
  maxCarePersons,
  nextCarePerson,
  reassignCareDraftRow,
  syncCareDraftRows,
} from "./care.ts";
import { type DcCare, type DcCareText, dcCareChildren, dcCareText, renderDcCareForms } from "./dc-care.ts";
import type { FederalTopicLimits, TopicEstimate } from "./estimate.ts";
import {
  applyTopicPending,
  clearStaleAnswers,
  FieldError,
  fieldsFor,
  type OregonMembership,
  oregonCareQuestions,
  pitCgEdits,
  pitCgFieldId,
  pitCgMovedId,
  pitCgPerson,
  type TopicField,
} from "./fields.ts";
import css from "./topics.css" with { type: "text" };
import { type Topic, type TopicView, topicNames, viewSchema } from "./view.ts";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

function infoButton(label: string, tipText: string) {
  const tip = node("button", "i");
  tip.type = "button";
  tip.className = "info";
  tip.setAttribute("aria-label", label);
  tip.dataset.tip = tipText;
  return tip;
}

function syncOptions(select: HTMLSelectElement, choices: readonly [string, string][]) {
  const matches =
    select.options.length === choices.length &&
    choices.every(
      ([value, text], index) => select.options[index].value === value && select.options[index].text === text,
    );
  if (matches) return;
  select.replaceChildren();
  for (const [value, text] of choices) select.add(new Option(text, value));
}

/** A field's row, which keeps its elements when the field is renumbered. */
interface FieldRow {
  field: TopicField;
  topic: Topic;
  editable: boolean;
  label: HTMLElement;
  tip: HTMLButtonElement;
  origin: HTMLElement;
  control: HTMLElement;
  action: HTMLButtonElement;
  /** Around a money box or a number with a unit. */
  before: HTMLElement;
  after: HTMLElement;
}

/** A question with the topic that writes it. */
interface Placed {
  f: TopicField;
  topic: Topic;
  order: number;
}

const isMoney = (f: TopicField) => /\(USD\)/.test(f.label);
/** A dollar amount as the pay box shows it. */
const grouped = (text: string) => (/^\d{4,}$/.test(text) ? Number(text).toLocaleString("en-US") : text);
const ungrouped = (text: string) => (/^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(text) ? text.replaceAll(",", "") : text);
function unitOf(f: TopicField) {
  if (f.id.startsWith("nmFee-")) return "a day";
  if (f.id === "litresPer100Km") return "mpg";
  if (f.id === "annualMiles") return "a year";
  if (f.id === "gallons") return "gallons a year";
  if (/%/.test(f.label)) return "%";
  if (/\bmonthly\b|per month/i.test(f.label)) return "a month";
  return isMoney(f) && !["homeValue"].includes(f.id) ? "a year" : "";
}

function cloneCareDraft(draft: CareDraft): CareDraft {
  return {
    rows: draft.rows.map(row => ({ ...row })),
    excludedBenefits: draft.excludedBenefits,
    ...(draft.legacyPending && { legacyPending: true }),
  };
}

/** Boxes of one card that are finished together. The others stand alone or belong to an earner or a care person. */
const linkedBoxes = [
  ["annualPropertyBill", "relief", "njEmbeddedRelief", "ksRefundAdvance"],
  ["cityEffectivePercentOfGross", "paCityIncomeTaxPercentOfGross"],
  ["priorDcRentalMonths", "priorDcOwnerMonths", "finalDcRentalMonths"],
  ["nhDp8Town", "nhDp8Assessment", "nhDp8Share"],
  ["miOtherReceipts", "miPublicAssistance"],
];

/** Finished edits that the household hasn't accepted yet, in the form that a reload brings back. */
export interface TopicEdits {
  pending: [string, string][];
  care: CareDraft | null;
  clearCare: boolean;
  dc?: { id: string; care?: DcCare };
  dcUnapplied?: { id: string; text: DcCareText };
}

/** The limits on Social Security name form lines and "earners". */
function inPlainWords(error: FieldError) {
  if (!/^socialSecurity/.test(error.fieldId) || !/cannot exceed/.test(error.message)) return error;
  const [, most] = /\((\$[\d,.]+)\)/.exec(error.message) ?? [];
  const both = /Combined/.test(error.message) ? " for the two of you" : "";
  return new FieldError(
    error.fieldId,
    `The taxed part can’t be more than ${most ? `${most}${both}` : "the yearly benefit"}.`,
  );
}

/** One part of a person's Social Security, by the person's id. The other part is missing. */
export type HalfBenefits = Record<string, { gross?: string; taxable?: string }>;

/** `drawn` runs after each redraw, whose new controls may have to be locked. `newCareId` is for another care person. */
export function topicEditor(
  root: HTMLElement,
  boxes: TextBoxes,
  update: (edited?: HTMLElement) => void,
  drawn: () => void,
  newCareId: (used: string[]) => string,
) {
  root.innerHTML = `<style>${css}</style><div id="us-care"></div><div id="us-topic-fields" class="us-rows"></div>
    <details id="us-rare" class="us-rare"><summary>Less common questions</summary><div id="us-rare-fields" class="us-rows"></div></details>`;
  const destination = $<HTMLSelectElement>("us-destination");
  destination.add(new Option("Choose a state", ""));
  for (const code of jurisdictionSchema.options)
    destination.add(new Option(code === "US-DC" ? "Washington, DC" : jurisdictionNames[code], code));

  let view: TopicView = viewSchema.parse({});
  /** The open card. It isn't part of the household, so opening another one changes no link. */
  let card: Card = "household";
  /** The boxes that the home or the compared state still needs, from the last reply. */
  let needed = new Set<string>();
  /** The topic of each pending edit, because a card can hold questions of several. */
  const topicOf = new Map<string, Topic>();
  let tenureDefault = true;
  let lastHome: UsScenario["home"] | undefined;
  let lastYear: UsScenario["year"] | undefined;
  let lastUnit: UsScenario["filingUnit"] | undefined;
  let lastScenario: UsScenario;
  let lastEstimate: TopicEstimate | undefined;
  // Keep conditional inputs mounted between an edit and the worker's reply.
  const noOkRelief: TopicEstimate["okRelief"] = { gaps: [], sales: false, property: false };
  let okRelief = noOkRelief;
  let meCare: TopicEstimate["meCare"];
  let nhDp8: TopicEstimate["nhDp8"];
  /** Missing until the calculator's first reply. */
  let federalLimits: FederalTopicLimits | undefined;
  let dcCareAgeLimit: number | undefined;
  const pending = new Map<string, string>();
  let carePending: CareDraft | null = null;
  let dcCarePending: { id: string; care?: DcCare } | undefined;
  let clearCareClaim = false;
  /** Taxable Social Security awaiting the gross amount, by person. */
  // A person's id comes from the draft and can also be a property name on Object.prototype.
  let halfBenefits: HalfBenefits = Object.create(null);
  /** What it is once the edits being read are accepted. */
  let nextBenefits = halfBenefits;
  /** Schedule ELC entries that haven't been applied. */
  let dcUnapplied: TopicEdits["dcUnapplied"];
  /** The default last filled into each box. */
  const prefills = new WeakMap<HTMLInputElement, string>();
  const rowOf = new WeakMap<Element, FieldRow>();
  const container = $("us-topic-fields");
  const rare = $<HTMLDetailsElement>("us-rare");
  const rareFields = $("us-rare-fields");
  const careRoot = $("us-care");

  // The result names a single gap for the whole return. Keep the link usable even if the visitor
  // follows it before the individual checks finish. It always leads to the first unanswered child.
  const orPath = "orWfhdcHouseholdMember";
  const careTarget = node("span");
  careTarget.id = `us-topic-${orPath}`;
  careTarget.tabIndex = -1;
  const focusMember = () => {
    if (document.activeElement !== careTarget) return;
    const first = container.querySelector<HTMLSelectElement>(`.us-needed select[id^="us-topic-${orPath}-"]`);
    first?.focus();
  };
  careTarget.onfocus = focusMember;
  let membership: OregonMembership = new Map();
  let checking: TopicEstimate | undefined;
  let checker: CalculationClient<WageRequest, TopicEstimate> | undefined;

  // Only open a calculator for returns with an Oregon question or a saved override. Keep these
  // checks separate from the page's live calculation so neither can cancel the other.
  async function checkMembership(s: UsScenario, estimate: TopicEstimate) {
    checking = estimate;
    careTarget.textContent = "";
    const found = await oregonCareQuestions(s, view.destination, estimate, async scenario => {
      if (checking !== estimate) return;
      checker ??= new CalculationClient<WageRequest, TopicEstimate>(workerSource);
      return checker.calculate({ scenario, destination: "US-OR", assumedChild: false });
    }).catch(() => {
      if (checking === estimate)
        careTarget.textContent = "Reload the page to check which children Oregon needs to ask about.";
      return new Map();
    });
    if (!found || (!found.size && !membership.size)) return;
    await boxes.landed();
    if (estimate !== lastEstimate || estimate !== checking) return;
    membership = found;
    needed = neededBoxes(estimate);
    if (card === "children") {
      renderCard(lastScenario, estimate);
      drawn();
      focusMember();
    }
  }

  function incapableTip() {
    const cutoff = federalLimits?.careQualifyingChildAgeExclusive;
    const ageRule =
      cutoff !== undefined ? `someone aged ${cutoff} or over` : "someone past the age limit for child care";
    return `Tick this if they couldn’t look after themselves because of a disability. Care for your spouse, or for ${ageRule}, only counts if this is ticked.`;
  }

  function compare() {
    view.destination = destination.value ? jurisdictionSchema.parse(destination.value) : undefined;
    update();
  }
  destination.onchange = compare;

  function recordEdit(id: string, value: string, topic: Topic) {
    topicOf.set(id, topic);
    if (id.startsWith("orWbfMethod-")) pending.delete(id.replace("orWbfMethod-", "orWbfHours-"));
    if (id.startsWith("ndPensionExclusions-")) {
      // A classification choice supersedes earlier amount edits for this recipient.
      const recipient = id.slice("ndPensionExclusions-".length);
      for (const key of pending.keys()) {
        if (key.startsWith("ndPension-") && key.endsWith(`-${recipient}`)) pending.delete(key);
      }
    }
    pending.delete(id); // Keep the latest edit last.
    pending.set(id, value);
  }

  function createRow({ f: field, topic }: Placed, editable: boolean) {
    const row = node("div");
    row.className = "us-topic-row";
    const caption = node("div");
    caption.className = "us-label";
    const label = node(editable ? "label" : "span");
    const tip = infoButton("", "");
    const origin = node("small");
    origin.className = "us-origin";
    const control = editable ? node(field.choices ? "select" : "input") : node("span");
    const action = node("button", "Reset");
    action.type = "button";
    action.className = "linkbtn";
    caption.append(label, tip, origin, action);
    const before = node("span", "$");
    const after = node("span");
    after.className = "per";
    if (control instanceof HTMLInputElement) {
      const box = node("div");
      box.className = "money sm";
      box.append(before, control, after);
      row.append(caption, box);
    } else row.append(caption, control);
    // Finishing a box may renumber this row before its own control acts, so read the field only then.
    const parts: FieldRow = { field, topic, editable, label, tip, origin, control, action, before, after };
    rowOf.set(row, parts);
    action.onclick = () => {
      const { id, clearGroup = [id] } = parts.field;
      for (const target of clearGroup) {
        recordEdit(target, "", parts.topic);
        const box = document.getElementById(`us-topic-${target}`);
        if (box instanceof HTMLInputElement || box instanceof HTMLSelectElement) box.value = "";
      }
      update(control);
      (document.getElementById(`us-topic-${id}`) ?? control).focus();
    };
    if (control instanceof HTMLInputElement) {
      control.type = "text";
      control.inputMode = "decimal";
      control.autocomplete = "off";
      boxes.bind(control, () => {
        recordEdit(parts.field.id, ungrouped(control.value.trim()), parts.topic);
        update(control);
      });
    } else if (control instanceof HTMLSelectElement) {
      control.onchange = () => {
        recordEdit(parts.field.id, control.value, parts.topic);
        update(control);
      };
    }
    return row;
  }

  /** Name a row after its field, which may have a new number, label or choices. */
  function nameRow({ label, tip, origin, control, action, before, after }: FieldRow, f: TopicField) {
    const id = `us-topic-${f.id}`;
    control.id = id;
    origin.id = `${id}-origin`;
    const name = labelOf(f.id, f.label, lastScenario.filingUnit.adults.length > 1, lastScenario.home);
    label.textContent = name;
    if (label instanceof HTMLLabelElement) label.htmlFor = id;
    const spoken = /^(?:Your|Own|Rent|Home|Property|Spending|Miles|Gas|Taxable|Kind)\b/.test(name)
      ? name.charAt(0).toLowerCase() + name.slice(1)
      : name;
    tip.setAttribute("aria-label", `About ${spoken}`);
    action.setAttribute("aria-label", `Reset ${spoken}`);
    before.hidden = !isMoney(f);
    after.textContent = unitOf(f);
    after.hidden = !after.textContent;
    if (isMoney(f)) control.dataset.money = "";
    else delete control.dataset.money;
    if (!(control instanceof HTMLSelectElement) || !f.choices) return;
    const choices = f.choices.map(([value, text]): [string, string] => [value, choiceOf(f.id, text, value)]);
    // Keep the blank option so that an explicit answer matching an assumption can still be given or reset.
    const blank = /^(?:|Unknown|Unclassified|Unconfirmed)$/.test(f.emptyChoice ?? f.effective)
      ? "Not answered"
      : `${f.id === "tenure" || f.id.startsWith("orWbfMethod") ? "" : "Assumed: "}${choiceOf(f.id, (f.emptyChoice ?? f.effective).replace(/ assumed$/, ""))}`;
    syncOptions(control, [["", blank], ...choices]);
  }

  /**
   * Give each row its field's number in the accepted household, so that what the visitor pressed, chose or selected
   * stays with its statement.
   */
  function renumberRows(moved: (id: string) => string | undefined) {
    const focused = document.activeElement;
    const taken = new Map<string, HTMLElement>();
    for (const row of root.querySelectorAll<HTMLElement>(".us-topic-row")) {
      const parts = rowOf.get(row);
      if (!parts) continue;
      const id = moved(parts.field.id);
      // Several blank rows become the one at the end. Keep the one in use.
      const other = id === undefined ? undefined : taken.get(id);
      if (id === undefined || other?.contains(focused)) {
        row.remove();
        continue;
      }
      other?.remove();
      taken.set(id, row);
      parts.field = { ...parts.field, id };
    }
  }

  function currentCareDraft(s: UsScenario): CareDraft {
    return carePending ? cloneCareDraft(carePending) : careDraftFromScenario(s.filingUnit);
  }

  function saveDcCare(id: string, care?: DcCare) {
    dcUnapplied = undefined;
    dcCarePending = { id, care };
    update();
  }
  function typeDcCare(id: string, form: HTMLFormElement, text?: DcCareText) {
    dcUnapplied = text && { id, text };
    // Save every change, including edits to a form already waiting for Apply.
    update(form);
  }

  /** The group that a field is finished with. */
  function groupOf(id: string, topic: Topic, unit: UsScenario["filingUnit"]) {
    const care = pitCgPerson(id, unit);
    if (care) return personGroup("care", care);
    if (id.startsWith("orWbf")) return id.replace(/^\w+/, "orWbf");
    if (id.startsWith("socialSecurity")) return `social-security ${id.replace(/.*-/, "retirement-")}`;
    if (topic === "Retirement" && /-\d+$/.test(id)) return id.replace(/.*-/, "retirement-");
    return linkedBoxes.find(boxes => boxes.includes(id))?.[0] ?? id;
  }

  /** A care person's card. It keeps its elements when people above it leave. */
  function createCareCard() {
    const card = node("fieldset");
    card.className = "us-care-person";
    /** Change this card's person. Finishing a box may have moved the card, so find its place only then. */
    function edit(change: (draft: CareDraft, at: number) => void, box?: HTMLElement) {
      const at = Array.from(card.parentElement?.children ?? []).indexOf(card);
      const draft = currentCareDraft(lastScenario);
      if (!draft.rows[at]) return;
      change(draft, at);
      carePending = draft;
      clearCareClaim = false;
      if (!box) render(lastScenario, lastEstimate);
      update(box);
    }

    const head = node("div");
    head.className = "us-care-head";
    const legend = node("legend");
    const origin = node("small", "User-entered");
    origin.className = "us-origin";
    const remove = node("button", "Remove");
    remove.type = "button";
    remove.className = "linkbtn";
    remove.onclick = () =>
      edit((draft, at) => {
        draft.rows.splice(at, 1);
        card.remove();
        if (draft.rows.length === 0 && lastScenario.filingUnit.paScheduleDC) delete draft.legacyPending;
      });
    head.append(origin, remove);

    function careField(control: HTMLElement, text: string, tip: string) {
      const wrap = node("div");
      wrap.className = "us-care-field";
      const caption = node("div");
      caption.className = "us-label";
      const label = node("label", text);
      const info = infoButton("", tip);
      caption.append(label, info);
      wrap.append(caption, control);
      return { wrap, label, info, control };
    }
    function textBox(inputMode: string, key: "ageAtCare" | "netExpenses") {
      const box = node("input");
      box.type = "text";
      box.inputMode = inputMode;
      box.autocomplete = "off";
      boxes.bind(box, () =>
        edit((draft, at) => {
          draft.rows[at][key] = ungrouped(box.value.trim());
        }, box),
      );
      return box;
    }
    const person = node("select");
    person.onchange = () => {
      const chosen = person.value;
      edit((draft, at) => {
        draft.rows = reassignCareDraftRow(lastScenario.filingUnit, draft.rows, at, chosen, newCareId);
        card.dataset.person = draft.rows[at].personId;
      });
    };
    const personField = careField(
      person,
      "Who was cared for",
      "One of your children, someone else you support, or a spouse who can’t look after themselves.",
    );
    const age = textBox("numeric", "ageAtCare");
    const ageField = careField(
      age,
      "Age when cared for",
      "Their age when the care was given: the age you entered above, or a year younger if they had a birthday after it.",
    );
    const expenses = textBox("decimal", "netExpenses");
    expenses.dataset.money = "";
    const expensesField = careField(
      expenses,
      "Yearly cost",
      "What you paid so that you could work: daycare, a sitter, after-school care or day camp. Leave out school fees and anything paid from a dependent care account at work.",
    );
    const grid = node("div");
    grid.className = "us-care-grid";
    grid.append(ageField.wrap, expensesField.wrap);

    const checkRow = node("div");
    checkRow.className = "us-care-check";
    const checkLabel = node("label");
    const incapable = node("input");
    incapable.type = "checkbox";
    checkLabel.append(incapable, " Can’t look after themselves");
    incapable.onchange = () => {
      const { checked } = incapable;
      edit((draft, at) => {
        draft.rows[at].incapableOfSelfCare = checked;
      });
    };
    const incapableInfo = infoButton("", "");
    checkRow.append(checkLabel, incapableInfo);
    card.append(legend, head, personField.wrap, grid, checkRow);

    return Object.assign(card, {
      show(n: number, entry: CareDraftRow, options: [string, string][], tip: string) {
        card.dataset.person = entry.personId;
        card.dataset.group = personGroup("care", entry.personId);
        legend.textContent = `Care for ${carePersonLabel(lastScenario.filingUnit, entry.personId)}`;
        origin.id = `us-topic-care-person-${n}-origin`;
        origin.textContent = "User-entered";
        origin.classList.add("sr-only");
        remove.setAttribute(
          "aria-label",
          `Remove care for ${carePersonLabel(lastScenario.filingUnit, entry.personId)}`,
        );
        for (const [{ control, label, info }, key, name] of [
          [personField, "person", "who was cared for"],
          [ageField, "age", "their age when cared for"],
          [expensesField, "expenses", "care costs"],
        ] as const) {
          control.id = label.htmlFor = `us-topic-care-${key}-${n}`;
          control.setAttribute("aria-describedby", origin.id);
          info.setAttribute("aria-label", `About ${name}, person ${n}`);
        }
        incapable.id = `us-topic-care-incapable-${n}`;
        incapableInfo.setAttribute("aria-label", `About not being able to look after themselves, person ${n}`);
        incapableInfo.dataset.tip = tip;
        syncOptions(person, options);
        person.value = entry.personId;
        boxes.show(age, entry.ageAtCare);
        boxes.show(expenses, grouped(entry.netExpenses));
        incapable.checked = entry.incapableOfSelfCare === true;
      },
    });
  }

  function renderCare(s: UsScenario) {
    const draft = carePending ?? careDraftFromScenario(s.filingUnit);
    const rows = draft.rows;
    const legacy = legacyCareSummary(s.filingUnit);
    const savedExcluded = (s.filingUnit.dependentCare ?? s.filingUnit.paScheduleDC)?.excludedDependentCareBenefits;
    const dcChildren = dcCareChildren(s, dcCareAgeLimit);

    let wrapper = careRoot.firstElementChild as HTMLElement | null;
    if (!wrapper) {
      wrapper = node("div");
      wrapper.className = "us-care-editor";

      const header = node("div");
      header.className = "us-care-toolbar";
      const caption = node("div");
      caption.className = "us-label";
      const title = node("h4", "Child care and other care");
      const origin = node("small");
      origin.className = "us-origin";
      origin.id = "us-topic-dependentCare-origin";
      caption.append(
        title,
        infoButton(
          "About care costs",
          "Care you paid for so that you could work can earn a tax credit. It counts for young children and for anyone who lives with you and can’t look after themselves. You need the provider’s name and tax number to claim it.",
        ),
        origin,
      );
      header.append(caption);

      const legacyRow = node("div");
      legacyRow.id = "us-topic-care-legacy-banner";
      legacyRow.className = "us-topic-row";
      legacyRow.hidden = true;
      const legacyCaption = node("div");
      legacyCaption.className = "us-label";
      const legacyTitle = node("span", "Care costs from an older link");
      const legacyOrigin = node("small");
      legacyOrigin.className = "us-origin";
      legacyOrigin.id = "us-topic-care-legacy-banner-origin";
      legacyCaption.append(
        legacyTitle,
        infoButton(
          "About care costs from an older link",
          "These still count until you add who the care was for, or remove them.",
        ),
        legacyOrigin,
      );
      const legacyValue = node("span");
      legacyValue.id = "us-topic-care-legacy-banner-value";
      legacyValue.setAttribute("aria-describedby", legacyOrigin.id);
      legacyRow.append(legacyCaption, legacyValue);

      const list = node("div");
      list.id = "us-care-list";

      const excludedRow = node("div");
      excludedRow.className = "us-topic-row us-care-excluded";
      excludedRow.dataset.group = "care-excluded";
      const excludedCaption = node("div");
      excludedCaption.className = "us-label";
      const excludedLabel = node("label", "Dependent care account at work");
      excludedLabel.htmlFor = "us-topic-care-excluded";
      const excludedOrigin = node("small");
      excludedOrigin.className = "us-origin";
      excludedOrigin.id = "us-topic-care-excluded-origin";
      excludedCaption.append(
        excludedLabel,
        infoButton(
          "About a dependent care account at work",
          "What your employer or your own pre-tax account (an FSA) paid towards care this year. It is Box 10 of Form W-2 (IRC §129). Leave it blank if you have none.",
        ),
        excludedOrigin,
      );
      const excludedInput = node("input");
      excludedInput.id = "us-topic-care-excluded";
      excludedInput.type = "text";
      excludedInput.inputMode = "decimal";
      excludedInput.dataset.money = "";
      excludedInput.autocomplete = "off";
      excludedInput.placeholder = "0";
      excludedInput.setAttribute("aria-describedby", excludedOrigin.id);
      boxes.bind(excludedInput, () => {
        const next = currentCareDraft(lastScenario);
        next.excludedBenefits = ungrouped(excludedInput.value.trim());
        carePending = next;
        clearCareClaim = false;
        update(excludedInput);
      });
      const clearExcluded = node("button", "Reset");
      clearExcluded.type = "button";
      clearExcluded.id = "us-topic-care-excluded-clear";
      clearExcluded.className = "linkbtn";
      clearExcluded.setAttribute("aria-label", "Reset the dependent care account at work");
      clearExcluded.onclick = () => {
        const next = currentCareDraft(lastScenario);
        next.excludedBenefits = "";
        excludedInput.value = "";
        carePending = next;
        clearCareClaim = false;
        update();
      };
      excludedRow.append(excludedCaption, excludedInput, clearExcluded);

      const actions = node("div");
      actions.className = "us-care-actions";
      const add = node("button", "Add care costs");
      add.type = "button";
      add.id = "us-topic-care-add";
      add.className = "linkbtn";
      add.onclick = () => {
        const next = currentCareDraft(lastScenario);
        if (next.rows.length >= maxCarePersons) return;
        const replacingLegacy = Boolean(lastScenario.filingUnit.paScheduleDC);
        const added = nextCarePerson(lastScenario.filingUnit, next.rows, replacingLegacy, newCareId);
        next.rows.push(added);
        if (replacingLegacy) next.legacyPending = true;
        carePending = next;
        clearCareClaim = false;
        render(lastScenario, lastEstimate);
        update();
        const focusId =
          added.ageAtCare === ""
            ? `us-topic-care-age-${next.rows.length}`
            : `us-topic-care-expenses-${next.rows.length}`;
        document.getElementById(focusId)?.focus();
      };
      const clearAll = node("button", "Remove all care costs");
      clearAll.type = "button";
      clearAll.id = "us-topic-care-clear";
      clearAll.className = "linkbtn";
      clearAll.onclick = () => {
        carePending = { rows: [], excludedBenefits: "" };
        clearCareClaim = true;
        render(lastScenario, lastEstimate);
        update();
      };
      actions.append(add, clearAll);
      const dcForms = node("div");
      dcForms.id = "us-dc-care-forms";
      wrapper.append(header, legacyRow, list, excludedRow, actions, dcForms);
      careRoot.append(wrapper, careTarget);
    }

    const cutoff = federalLimits?.careQualifyingChildAgeExclusive;
    const about = careRoot.querySelector<HTMLElement>('[aria-label="About care costs"]');
    if (about && cutoff !== undefined)
      about.dataset.tip = `Care you paid for so that you could work can earn a tax credit for a child under age ${cutoff} or someone who lives with you and can’t look after themselves. You need the provider’s name and tax number on Form 2441.`;
    const origin = $("us-topic-dependentCare-origin");
    origin.textContent = rows.length > 0 || s.filingUnit.dependentCare || s.filingUnit.paScheduleDC ? "" : "None";

    const legacyBanner = $("us-topic-care-legacy-banner");
    const legacyValue = $("us-topic-care-legacy-banner-value");
    if (legacy) {
      const peopleText = `${legacy.count} ${legacy.count === 1 ? "person" : "persons"}`;
      legacyValue.textContent = `${peopleText} · $${legacy.total.toLocaleString("en-US")}/year`;
      legacyBanner.hidden = false;
    } else {
      legacyValue.textContent = "";
      legacyBanner.hidden = true;
    }

    $("us-topic-care-legacy-banner-origin").textContent = legacy ? "User-entered" : "";
    const list = $("us-care-list");
    const cards = Array.from(list.children) as ReturnType<typeof createCareCard>[];
    const shown = rows.map(entry => {
      const at = cards.findIndex(card => card.dataset.person === entry.personId);
      return at < 0 ? createCareCard() : cards.splice(at, 1)[0];
    });
    for (const card of cards) card.remove();
    shown.forEach((card, index) => {
      if (list.children[index] !== card) list.insertBefore(card, list.children[index] ?? null);
      card.show(index + 1, rows[index], carePersonOptions(s.filingUnit, rows[index].personId), incapableTip());
    });

    const excludedInput = $<HTMLInputElement>("us-topic-care-excluded");
    boxes.show(excludedInput, grouped(draft.excludedBenefits));
    // An account at work only matters once there is care to pay for.
    (excludedInput.closest(".us-care-excluded") as HTMLElement).hidden =
      !rows.length && !draft.excludedBenefits && savedExcluded === undefined;
    const excludedOrigin = $("us-topic-care-excluded-origin");
    excludedOrigin.textContent = savedExcluded === undefined ? "" : "User-entered";
    excludedOrigin.classList.add("sr-only");
    $<HTMLButtonElement>("us-topic-care-excluded-clear").hidden =
      savedExcluded === undefined && draft.excludedBenefits === "";

    $<HTMLButtonElement>("us-topic-care-add").disabled = rows.length >= maxCarePersons;
    $<HTMLButtonElement>("us-topic-care-clear").hidden =
      rows.length === 0 && !s.filingUnit.dependentCare && !s.filingUnit.paScheduleDC;
    renderDcCareForms($("us-dc-care-forms"), dcChildren, saveDcCare, typeDcCare, dcUnapplied);
  }

  function render(s: UsScenario, estimate?: TopicEstimate) {
    if (lastYear !== s.year) {
      federalLimits = undefined;
      dcCareAgeLimit = undefined;
      meCare = undefined;
      nhDp8 = undefined;
    }
    lastYear = s.year;
    if (estimate) {
      // Commit the repaired link after the current worker reply finishes rendering.
      if (clearStaleAnswers(s, estimate)) queueMicrotask(update);
      okRelief = estimate.okRelief;
      meCare = estimate.meCare;
      nhDp8 = estimate.nhDp8;
      federalLimits = estimate.federalLimits;
      dcCareAgeLimit = estimate.dcCareAgeLimit;
    }
    lastScenario = s;
    lastUnit = s.filingUnit;
    lastEstimate = estimate;
    destination.value = view.destination ?? "";
    if (estimate) {
      if (checking !== estimate) void checkMembership(s, estimate);
      needed = neededBoxes(estimate);
    } else checking = undefined;
    careRoot.hidden = card !== "children";
    if (card === "children") renderCare(s);
    renderCard(s, estimate);
    drawn();
  }

  /** What one topic asks about the home and the compared state. */
  function askedBy(topic: Topic, s: UsScenario, estimate?: TopicEstimate) {
    const ask = (region: TopicView["region"]) =>
      fieldsFor(topic, s, { ...view, topic, region }, estimate, tenureDefault, okRelief, meCare, nhDp8, membership);
    // The calculator also asks about the other states of a chart's region. Those come and go with the region.
    const elsewhere = new Set(ask("midwest").map(f => f.id));
    return ask("west")
      .filter(f => elsewhere.has(f.id))
      .map(f => shownAs(f, s, estimate));
  }
  /** Fill in what the calculator used for a blank box, and the half of a benefit that it couldn't use. */
  function shownAs(f: TopicField, s: UsScenario, estimate?: TopicEstimate): TopicField {
    const half = halfOf(f.id, s);
    if (half)
      return { ...f, entered: !!half.text, entry: half.text ?? "", effective: half.text ?? "", hideClear: !half.text };
    const away = estimate?.destination.status === "available" ? estimate.destination : undefined;
    if (f.entered || !estimate) return f;
    const there = billElsewhere(f.id);
    if (there && there === view.destination?.slice(3)) {
      const bill = away?.inputs.annualOwnerTax;
      const text = bill?.status === "available" ? String(Math.round(bill.value)) : "";
      return { ...f, entry: text, effective: text };
    }
    if (f.id.startsWith("nmCoveredQuarters-")) {
      const used = [estimate.home, away]
        .flatMap(column => (column?.status === "available" ? column.assumptions : []))
        .find(({ label }) => label.startsWith("NM covered"))?.input;
      if (used?.status === "available") return { ...f, effective: String(used.value) };
    }
    return f;
  }
  /** Which part of an unfinished benefit a box holds, if it is one of those. */
  function halfOf(id: string, s: UsScenario) {
    const [, part, n] = /^socialSecurity(Gross|Taxable)-(\d)$/.exec(id) ?? [];
    const half = n && halfBenefits[s.filingUnit.adults[Number(n) - 1]?.id];
    return half ? { text: part === "Gross" ? half.gross : half.taxable } : undefined;
  }

  /** Only a taxable amount without a gross benefit needs to wait. Gross alone uses the federal worksheet. */
  function setBenefitsAside(edits: ReadonlyMap<string, string>, s: UsScenario) {
    const rest = new Map(edits);
    nextBenefits = Object.create(null);
    for (const [i, adult] of s.filingUnit.adults.entries()) {
      const [grossId, taxableId, nontaxableId] = ["Gross", "Taxable", "Nontaxable"].map(
        part => `socialSecurity${part}-${i + 1}`,
      );
      const half = halfBenefits[adult.id];
      const saved = adult.socialSecurityBenefits;
      const unfiled = adult.unfiledSocialSecurity;
      const now = (id: string, held?: string, amount?: number) => rest.get(id) ?? held ?? amount?.toString() ?? "";
      const gross = now(grossId, half?.gross, saved?.gross ?? unfiled?.gross);
      let taxable = now(taxableId, half?.taxable, saved?.taxable);
      const readable = [gross, taxable].every(text => !text || /^\d+(?:\.\d*)?$/.test(text));
      if ((!half && !rest.has(grossId) && !rest.has(taxableId)) || !readable) {
        if (half) nextBenefits[adult.id] = half;
        continue;
      }
      if (Number(gross) === 0 && gross) taxable ||= "0";
      if (taxable && !gross) nextBenefits[adult.id] = { taxable };
      rest.set(grossId, gross);
      rest.set(taxableId, gross ? taxable : "");
      if (!gross) rest.set(nontaxableId, "");
      else if (!taxable) {
        if (saved && !rest.has(nontaxableId) && saved.nontaxable === saved.gross - saved.taxable)
          rest.set(nontaxableId, "");
      } else if (!rest.has(nontaxableId)) {
        // What isn't taxed is the rest of the benefit, unless the visitor repaid some and said so.
        const left = Math.round((Number(gross) - Number(taxable)) * 100) / 100;
        const own = saved?.nontaxable ?? unfiled?.nontaxable;
        const repaid = own !== undefined && (!saved || Math.abs(saved.gross - saved.taxable - own) >= 0.01);
        if (!repaid && left >= 0) rest.set(nontaxableId, String(left));
      }
      topicOf.set(grossId, "Retirement").set(taxableId, "Retirement").set(nontaxableId, "Retirement");
    }
    return rest;
  }

  /** The questions of a card: the ordinary ones and those that a total waits for, then the rest. */
  function questionsOf(name: Card, s: UsScenario, estimate?: TopicEstimate) {
    const seen = new Set<string>();
    const all = cards[name].topics.flatMap(topic =>
      askedBy(topic, s, estimate).flatMap((f): Placed[] => {
        const place = placeOf(topic, f.id, s.tenure === "renter");
        if (place.card !== name || seen.has(f.id)) return [];
        seen.add(f.id);
        return [{ f, topic, order: needed.has(f.id) && place.order < 0 ? 99 : place.order }];
      }),
    );
    return {
      usual: all.filter(p => p.order >= 0).sort((a, b) => a.order - b.order),
      // The hours are the question. How they are counted only changes it.
      rest: all
        .filter(p => p.order < 0)
        .sort((a, b) => Number(a.f.id.startsWith("orWbfMethod")) - Number(b.f.id.startsWith("orWbfMethod"))),
    };
  }

  /** The boxes behind the answers that either total waits for. */
  function neededBoxes(estimate: TopicEstimate) {
    const found = new Set<string>();
    for (const state of estimate.states) {
      if (state.status !== "blank" || ![lastScenario.home, view.destination].includes(state.jurisdiction)) continue;
      for (const { path } of state.questions) {
        if (path === orPath) {
          for (const [i, child] of lastScenario.filingUnit.dependents.entries())
            if (membership.get(child.id) === "ask" && child.orWfhdcHouseholdMember === undefined)
              found.add(`${orPath}-${i + 1}`);
          continue;
        }
        const box = locate(path, state.jurisdiction, estimate);
        if (box) found.add(box);
      }
    }
    return found;
  }
  function locate(path: string, state: UsScenario["home"], estimate = lastEstimate) {
    if (path === orPath) return orPath;
    const names = boxesFor(path, state, lastScenario.home);
    const ids = topicNames.flatMap(topic => askedBy(topic, lastScenario, estimate).flatMap(f => (f.set ? [f.id] : [])));
    return names.map(name => ids.find(id => id === name || baseOf(id) === name)).find(Boolean);
  }

  function renderCard(s: UsScenario, estimate?: TopicEstimate) {
    const { usual, rest } = questionsOf(card, s, estimate);
    // A row that is in use stays in its part of the card, because moving it would drop the focus.
    const inUse = (parent: HTMLElement) =>
      Array.from(parent.children).flatMap(row => {
        const parts = rowOf.get(row);
        return parts && (row.contains(document.activeElement) || boxes.holds(parts.control)) ? [parts.field.id] : [];
      });
    for (const [parent, mine, others] of [
      [container, usual, rest],
      [rareFields, rest, usual],
    ] as const)
      for (const id of inUse(parent)) {
        const at = others.findIndex(p => p.f.id === id);
        if (at >= 0) mine.push(...others.splice(at, 1));
      }
    renderFields(container, usual, estimate);
    renderFields(rareFields, rest, estimate);
    rare.hidden = !rareFields.childElementCount;
  }

  function renderFields(parent: HTMLElement, fields: Placed[], estimate?: TopicEstimate) {
    // Keep inputs mounted when another field appears, e.g. relief after a bill. The row being typed in stays until its
    // text counts, even if a late worker reply no longer asks for it.
    const spare = new Map<string, HTMLElement>();
    for (const row of parent.children) {
      const parts = rowOf.get(row);
      if (parts) spare.set(parts.field.id, row as HTMLElement);
    }
    const bindings = fields.map(placed => {
      const { f } = placed;
      const editable = !!f.set && !f.resetOnly;
      const old = spare.get(f.id);
      const parts = old && rowOf.get(old);
      const fits =
        parts?.editable === editable && (!editable || parts.control instanceof HTMLSelectElement === !!f.choices);
      const row = old && (fits || boxes.holds(parts?.control ?? null)) ? old : createRow(placed, editable);
      if (row === old) spare.delete(f.id);
      return { placed, row, editable };
    });
    for (const row of spare.values()) if (!boxes.holds(rowOf.get(row)?.control ?? null)) row.remove();
    bindings.forEach(({ placed: { f, topic }, row, editable }, i) => {
      if (parent.children[i] !== row) parent.insertBefore(row, parent.children[i] ?? null);
      const parts = rowOf.get(row);
      if (!parts) return;
      parts.field = f;
      parts.topic = topic;
      row.dataset.group = groupOf(f.id, topic, lastScenario.filingUnit);
      row.classList.toggle("us-needed", (needed.has(f.id) || !!halfOf(f.id, lastScenario)) && !f.entered);
      nameRow(parts, f);
      const { tip, origin, control: el, action } = parts;
      tip.dataset.tip = tipOf(f, lastScenario.home);
      tip.hidden = !tip.dataset.tip;
      el.setAttribute("aria-describedby", origin.id);
      const known = f.effective && !/^(?:Unknown|Unclassified|Unconfirmed)$/.test(f.effective);
      const half = halfOf(f.id, lastScenario);
      origin.textContent = half
        ? half.text
          ? "Not counted yet"
          : "Needed to count it"
        : f.entered
          ? "User-entered"
          : f.id === "gallons"
            ? "Worked out"
            : needed.has(f.id)
              ? "Needed for the total"
              : known && !/\bEnter\b/.test(f.effective)
                ? "Assumed"
                : "";
      origin.classList.toggle("sr-only", origin.textContent === "User-entered");
      if (estimate && f.id === "homeValue" && !f.entered) {
        const states = [
          seniorHome(estimate.home) && jurisdictionNames[lastScenario.home],
          view.destination && seniorHome(estimate.destination) && jurisdictionNames[view.destination],
        ].filter((name): name is string => !!name);
        if (states.length) origin.textContent = `Replaced by a typical senior’s home in ${states.join(" and ")}`;
      }
      action.hidden = !f.entered || !f.set || (editable && !!f.hideClear);
      if (el instanceof HTMLSelectElement) el.value = pending.get(f.id) ?? f.entry;
      else if (el instanceof HTMLInputElement) {
        // A default that is a sentence is the calculator's own reason, which the page says in its own words.
        el.placeholder = f.id.startsWith("orWbfHours-")
          ? "Full time"
          : /[a-z]{3}/.test(f.effective) && !/^(Estimated tax|Unavailable|Municipal service fee)/.test(f.effective)
            ? ""
            : f.effective;
        const raw = pending.get(f.id) ?? f.entry;
        const text =
          isMoney(f) || f.id === "annualMiles"
            ? grouped(raw)
            : f.id === "litresPer100Km" && /^\d+\.\d{3,}$/.test(raw)
              ? String(Math.round(Number(raw) * 10) / 10)
              : raw;
        if (estimate && !f.entered && !pending.has(f.id)) prefills.set(el, text);
        // The worker's reply brings the default back. Blanking it until then would drop the visitor's selection.
        if (estimate || text || !el.value || el.value !== prefills.get(el)) boxes.show(el, text);
      } else {
        const text = f.effective || f.entry;
        el.textContent = text
          ? [text, unitOf(f)].filter(Boolean).join(" ")
          : estimate
            ? "Not available"
            : "Calculating…";
      }
    });
  }

  function open(name: Card) {
    card = name;
    render(lastScenario, lastEstimate);
  }

  /** These forms keep what was typed in them. The next redraw builds them again. */
  const clearDcCareForms = () => document.getElementById("us-dc-care-forms")?.replaceChildren();

  function discard() {
    pending.clear();
    topicOf.clear();
    carePending = null;
    clearCareClaim = false;
    dcCarePending = undefined;
    dcUnapplied = undefined;
    nextBenefits = halfBenefits;
  }

  return {
    restore(saved: TopicView | undefined, seededTenure: boolean) {
      halfBenefits = Object.create(null);
      // The page only asks in miles and mpg now. An older link may have asked in kilometres.
      view = viewSchema.parse({ ...saved, units: "us" });
      card = view.card ?? cardOfTopic[view.topic];
      rare.open = view.advanced.includes(view.topic);
      needed = new Set();
      membership = new Map();
      checking = undefined;
      checker?.cancel();
      tenureDefault = seededTenure;
      discard();
      clearDcCareForms();
      lastHome = undefined;
      okRelief = noOkRelief;
      meCare = undefined;
      nhDp8 = undefined;
      lastUnit = undefined;
    },
    setHome(s: UsScenario) {
      if (lastHome === s.home) return;
      if (view.destination === s.home) view.destination = lastHome;
      if (s.home !== "US-NH" && view.destination !== "US-NH") nhDp8 = undefined;
      for (const option of destination.options) option.disabled = option.value === s.home;
      lastHome = s.home;
      render(s);
    },
    /** `calculated` means that a reply is here or on its way, so an entry can wait for its limit. */
    read(s: UsScenario, calculated: boolean) {
      let careRows: CareDraft["rows"] | undefined;
      try {
        if (carePending !== null || clearCareClaim) {
          // A pending split refers to the previous federal expenses.
          pending.delete("meStar5");
          meCare = undefined;
          const draft = carePending ?? { rows: [], excludedBenefits: "" };
          // Keep the draft itself until the household is accepted, in case the person returns.
          careRows = lastUnit ? syncCareDraftRows(lastUnit, s.filingUnit, draft.rows) : draft.rows;
          applyCareDraft(s.filingUnit, { ...draft, rows: careRows }, clearCareClaim);
          if (s.filingUnit.paScheduleDC && careRows.length)
            throw new FieldError(
              "care-expenses-1",
              "Enter what the care cost for the year to replace the older amount.",
            );
        }
        if (dcUnapplied) throw new FieldError("dc-care", "Choose Apply Schedule ELC to use these answers.");
        if (dcCarePending && s.home === "US-DC") {
          const child = s.filingUnit.dependents.find(dependent => dependent.id === dcCarePending?.id);
          if (child && dcCarePending.care) child.dcChildCare = dcCarePending.care;
          else if (child) delete child.dcChildCare;
        }
        // Rebuild the field bindings against the new filing unit, including changed care recipients.
        const moved = lastUnit ? pitCgEdits(pending, lastUnit, s.filingUnit) : pending;
        const edits = setBenefitsAside(moved, s);
        if (edits.size) {
          const touched = new Set([...edits.keys()].map(id => topicOf.get(id) ?? view.topic));
          for (const topic of topicNames)
            if (touched.has(topic))
              applyTopicPending(topic, s, view, edits, tenureDefault, federalLimits, meCare, nhDp8, membership);
          const benefits = [...edits.keys()].findLast(id => id.startsWith("socialSecurity"));
          if (benefits && !federalLimits && calculated)
            throw new FieldError(benefits, "Checking the federal limit on taxable Social Security benefits.");
        }
      } catch (error) {
        if (error instanceof FieldError) {
          // The page still numbers people as in the last accepted household.
          let id = lastUnit ? pitCgFieldId(error.fieldId, s.filingUnit, lastUnit) : error.fieldId;
          const [, part, n] = /^(care-(?:person|age|expenses)-)(\d+)$/.exec(error.fieldId) ?? [];
          const row = n && careRows?.[Number(n) - 1];
          if (row && carePending) id = `${part}${carePending.rows.indexOf(row) + 1}`;
          document.getElementById(`us-topic-${id}`)?.setAttribute("aria-invalid", "true");
        }
        throw error instanceof FieldError ? inPlainWords(error) : error;
      }
      pruneDcDisabilityClaimants(s);
      if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
      return s;
    },
    /** `estimate` is this household's, if the page shows it already. */
    accept(s: UsScenario, estimate?: TopicEstimate) {
      const edits = new Map(pending);
      const from = lastUnit ?? s.filingUnit;
      if (pending.has("tenure")) tenureDefault = !pending.get("tenure");
      halfBenefits = nextBenefits;
      discard();
      renumberRows(id => pitCgMovedId(id, from, s.filingUnit, edits));
      render(s, estimate);
    },
    /** Show the last accepted household in the current view, with the refused text still in its box. */
    refuse() {
      // Something else is unfinished, so these are locked. A press may just have changed one of them.
      if (!dcUnapplied && !dcCarePending) clearDcCareForms();
      render(lastScenario, lastEstimate);
    },
    /** Take back every edit that isn't accepted. */
    undo(saved: TopicView) {
      discard();
      clearDcCareForms();
      view = structuredClone(saved);
    },
    get edits(): TopicEdits | undefined {
      if (!pending.size && !carePending && !clearCareClaim && !dcCarePending && !dcUnapplied) return undefined;
      return { pending: [...pending], care: carePending, clearCare: clearCareClaim, dc: dcCarePending, dcUnapplied };
    },
    /** Bring back edits that were waiting when the page was left. */
    resume(edits: TopicEdits | undefined, saved: TopicView) {
      view = viewSchema.parse(saved);
      for (const [id, text] of edits?.pending ?? []) {
        pending.set(id, text);
        const topic = topicNames.find(name => askedBy(name, lastScenario, lastEstimate).some(f => f.id === id));
        if (topic) topicOf.set(id, topic);
      }
      carePending = edits?.care ?? null;
      clearCareClaim = edits?.clearCare ?? false;
      const { dc, dcUnapplied: typed } = edits ?? {};
      // Refused answers come back in their form, to be applied again.
      dcUnapplied = typed ?? (dc?.care && { id: dc.id, text: dcCareText(dc.care) });
      dcCarePending = dcUnapplied ? undefined : dc;
      clearDcCareForms();
    },
    /** What the last accepted household holds in one of this editor's boxes, as the visitor would read it. */
    accepted(control: Element) {
      const field = rowOf.get(control.closest(".us-topic-row") ?? control)?.field;
      if (!field) return;
      const { id } = field;
      const q = lastEstimate?.quantities;
      const workerField = /^(premium|traditional401kAnnual|roth401kAnnual)-(\d+)$/.exec(id);
      if (workerField) {
        const worker = q?.workers.status === "complete" && q.workers.value[Number(workerField[2]) - 1];
        if (!worker || field.resolved == null) return;
        // A 401(k) election and the payment the worker could actually make can differ.
        if (workerField[1] === "traditional401kAnnual") return String(Math.round(worker.traditional401kReduction));
        if (workerField[1] === "roth401kAnnual") return String(Math.round(worker.roth401kPayment));
      }
      if ((id === "annualMiles" || id === "litresPer100Km") && q?.annualGasolineUsGallons.status !== "complete") return;
      const home = lastEstimate?.home;
      const line = id === "annualPropertyBill" ? "property" : id === "annualTaxableSpending" ? "sales" : undefined;
      if (line && (home?.status !== "available" || home.tax.lines.find(l => l.id === line)?.status === "missing"))
        return;
      if (field.resolved !== undefined) return field.resolved ?? undefined;
      const text = field.entered ? field.entry : field.effective;
      const choice = field.choices?.find(([value]) => value === text);
      if (choice) return choiceOf(field.id, choice[1], choice[0]);
      return field.choices || /[a-z]{3}/.test(text) ? "" : text;
    },
    /** Open the care person's card, whose age during care goes with their year-end age. */
    showCareAge(group: string) {
      open("children");
      careRoot.querySelector<HTMLElement>(`[data-group="${CSS.escape(group)}"] input`)?.focus();
    },
    /** Compare the home with another state. */
    compare(state: UsScenario["home"]) {
      if (destination.disabled || state === lastScenario.home || state === view.destination) return;
      destination.value = state;
      compare();
    },
    open,
    get card() {
      return card;
    },
    /** The box that answers a state's question, if the page has one. */
    locate,
    /** The card that a box is on. */
    cardOf(id: string): Card | undefined {
      if (id === orPath || id.startsWith("care-") || id === "dc-care") return "children";
      for (const topic of topicNames)
        if (askedBy(topic, lastScenario, lastEstimate).some(f => f.id === id))
          return placeOf(topic, id, lastScenario.tenure === "renter").card;
    },

    render,
    /** Benefits that aren't counted yet. */
    get halfBenefits() {
      return halfBenefits;
    },
    /** Bring those back after a reload. */
    holdBenefits(kept: HalfBenefits) {
      halfBenefits = nextBenefits = Object.assign(Object.create(null), kept);
      render(lastScenario, lastEstimate);
    },
    /** What the page calls each question, by its box. The questions that aren't on the page have no name here. */
    names() {
      const { filingUnit, home } = lastScenario;
      return new Map(
        topicNames.flatMap(topic =>
          askedBy(topic, lastScenario, lastEstimate).map(f => [
            `us-topic-${f.id}`,
            labelOf(f.id, f.label, filingUnit.adults.length > 1, home),
          ]),
        ),
      );
    },
    get view(): TopicView {
      // An older link chooses a topic. Remember the card where a visitor last made a change,
      // without writing a new link for just looking at a different card.
      const saved = { ...view };
      if (card === cardOfTopic[view.topic]) delete saved.card;
      else saved.card = card;
      // Serialize in the same order as a link read on reload.
      return viewSchema.parse(saved);
    },
    get defaultTenure() {
      return pending.has("tenure") ? !pending.get("tenure") : tenureDefault;
    },
  };
}
