import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { pruneDcDisabilityClaimants, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import type { TextBoxes } from "../boxes.ts";
import { personGroup } from "../people.ts";
import { plain, visit } from "../words.ts";
import { cardMarkup, distribute, labels, restoreCards, summarize } from "./cards.ts";
import {
  applyCareDraft,
  type CareDraft,
  type CareDraftRow,
  careDraftFromScenario,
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
  FieldError,
  fieldsFor,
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
  choices = choices.map(([key, label]) => [key, plain(label)]);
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
  editable: boolean;
  label: HTMLElement;
  tip: HTMLButtonElement;
  origin: HTMLElement;
  control: HTMLElement;
  action: HTMLButtonElement;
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

/** `drawn` runs after each redraw, whose new controls may have to be locked. `newCareId` is for another care person. */
export function topicEditor(
  root: HTMLElement,
  boxes: TextBoxes,
  update: (edited?: HTMLElement) => void,
  drawn: () => void,
  newCareId: (used: string[]) => string,
) {
  root.innerHTML = `<style>${css}</style><div id="us-topic-fields">${cardMarkup()}</div>`;
  const container = $("us-care");
  const sources = new Map<string, Topic>();
  const units = $<HTMLSelectElement>("us-units"),
    destination = $<HTMLSelectElement>("us-destination");
  destination.add(new Option("Choose state", ""));
  for (const code of jurisdictionSchema.options)
    destination.add(new Option(code === "US-DC" ? "Washington, DC" : jurisdictionNames[code], code));

  let view: TopicView = viewSchema.parse({});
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
  // A new benefit needs two figures. An incomplete statement stays in this tab
  // and outside the household, so it neither changes totals nor locks other edits.
  const benefits = new Map<string, string>();
  function benefitEdit(id: string, text: string) {
    const n = id.split("-")[1];
    const adult = lastScenario.filingUnit.adults[Number(n) - 1];
    if (adult?.socialSecurityBenefits || pending.size) return false;
    const ids = ["Gross", "Taxable", "Nontaxable"].map(kind => `socialSecurity${kind}-${n}`);
    if (text) benefits.set(id, text);
    else benefits.delete(id);
    if (benefits.has(ids[0]) && benefits.has(ids[1])) {
      for (const key of ids) {
        const value = benefits.get(key);
        if (value) recordEdit(key, value);
        benefits.delete(key);
      }
    }
    view.topic = "Retirement";
    return true;
  }
  let carePending: CareDraft | null = null;
  let dcCarePending: { id: string; care?: DcCare } | undefined;
  let clearCareClaim = false;
  /** Schedule ELC entries that haven't been applied. */
  let dcUnapplied: TopicEdits["dcUnapplied"];
  /** The default last filled into each box. */
  const prefills = new WeakMap<HTMLInputElement, string>();
  const rowOf = new WeakMap<Element, FieldRow>();
  function incapableTip() {
    const cutoff = federalLimits?.careQualifyingChildAgeExclusive;
    const ageRule =
      cutoff !== undefined
        ? `a dependent age ${cutoff} or older`
        : "a dependent at or above Form 2441's qualifying-child age limit";
    return `Check if this person was physically or mentally incapable of self-care (required for a spouse on a joint return or ${ageRule}).`;
  }

  units.onchange = () => {
    view.units = units.value === "metric" ? "metric" : "us";
    update();
  };
  destination.onchange = () => {
    view.destination = destination.value ? jurisdictionSchema.parse(destination.value) : undefined;
    update();
  };

  function recordEdit(id: string, value: string) {
    view.topic = sources.get(id) ?? view.topic;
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

  function createRow(field: TopicField, editable: boolean) {
    const row = node("div");
    row.className = "us-topic-row";
    const caption = node("div");
    caption.className = "us-label";
    const label = node(editable ? "label" : "span");
    const tip = infoButton("", "");
    const origin = node("small");
    origin.className = "us-origin";
    caption.append(label, tip, origin);
    const control = editable ? node(field.choices ? "select" : "input") : node("span");
    const action = node("button", editable ? "Clear" : "Show");
    action.type = "button";
    action.className = "linkbtn";
    row.append(caption, control, action);
    // Finishing a box may renumber this row before its own control acts, so read the field only then.
    const parts: FieldRow = { field, editable, label, tip, origin, control, action };
    rowOf.set(row, parts);
    action.onclick = () => {
      const { id, clearGroup = [id] } = parts.field;
      if (!editable) return;
      for (const target of clearGroup) {
        benefits.delete(target);
        recordEdit(target, "");
        const box = document.getElementById(`us-topic-${target}`);
        if (box instanceof HTMLInputElement || box instanceof HTMLSelectElement) box.value = "";
      }
      update(control);
    };
    if (control instanceof HTMLInputElement) {
      control.type = "text";
      control.inputMode = "decimal";
      control.autocomplete = "off";
      boxes.bind(control, () => {
        const { id } = parts.field;
        const value = control.value.trim();
        if (!id.startsWith("socialSecurity") || !benefitEdit(id, value)) recordEdit(id, value);
        update(control);
      });
    } else if (control instanceof HTMLSelectElement) {
      control.onchange = () => {
        recordEdit(parts.field.id, control.value);
        update(control);
      };
    }
    return row;
  }

  /** Name a row after its field, which may have a new number, label or choices. */
  function nameRow({ editable, label, tip, origin, control, action }: FieldRow, f: TopicField) {
    const id = `us-topic-${f.id}`;
    control.id = id;
    origin.id = `${id}-origin`;
    const nameFor = f.id === "annualMiles" && view.units === "metric" ? f.label : (labels[f.id] ?? f.label);
    label.textContent = plain(nameFor);
    if (label instanceof HTMLLabelElement) label.htmlFor = id;
    const name = label.textContent.toLowerCase();
    tip.setAttribute("aria-label", `About ${name}`);
    action.setAttribute("aria-label", editable ? plain(f.clearLabel ?? `Clear ${name}`) : `Show ${name}`);
    if (control instanceof HTMLSelectElement && f.choices)
      syncOptions(control, [["", control.options[0]?.text ?? "Default"], ...f.choices]);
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
    const open = dcUnapplied;
    dcUnapplied = text && { id, text };
    if (!open || !text) update(form);
  }

  /** The group that a field is finished with. */
  function groupOf(id: string, unit: UsScenario["filingUnit"]) {
    const care = pitCgPerson(id, unit);
    if (care) return personGroup("care", care);
    if (id.startsWith("orWbf")) return id.replace(/^\w+/, "orWbf");
    if (id.startsWith("socialSecurity")) return `social-security ${id.replace(/.*-/, "retirement-")}`;
    if (sources.get(id) === "Retirement" && /-\d+$/.test(id)) return id.replace(/.*-/, "retirement-");
    return linkedBoxes.find(boxes => boxes.includes(id))?.[0] ?? id;
  }

  /** A care person's card. It keeps its elements when people above it leave. */
  function createCareCard() {
    const card = node("fieldset");
    card.className = "us-care-person";
    /** Change this card's person. Finishing a box may have moved the card, so find its place only then. */
    function edit(change: (draft: CareDraft, at: number) => void, box?: HTMLElement) {
      const draft = currentCareDraft(lastScenario);
      const at = draft.rows.findIndex(row => row.personId === card.dataset.person);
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
          draft.rows[at][key] = box.value.trim();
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
      "Care person",
      "Choose a household dependent, a spouse incapable of self-care on a joint return, or another qualifying person (such as a child claimed by a noncustodial parent). Each person may appear only once.",
    );
    const age = textBox("numeric", "ageAtCare");
    const ageField = careField(
      age,
      "Age during care",
      "Person's age when care was provided. For a household member, enter their year-end age or one year younger if they had a birthday after care.",
    );
    const expenses = textBox("decimal", "netExpenses");
    const expensesField = careField(
      expenses,
      "Annual net care expenses (USD)",
      "Annual work-related care payments for this person after subtracting reimbursements and any excluded employer dependent care benefits (Form 2441 Part II; do not include expenses paid with excluded benefits). Enter excluded employer benefits separately below so Form 2441 reduces the dollar ceiling.",
    );
    const grid = node("div");
    grid.className = "us-care-grid";
    grid.append(ageField.wrap, expensesField.wrap);

    const checkRow = node("div");
    checkRow.className = "us-care-check";
    const checkLabel = node("label");
    const incapable = node("input");
    incapable.type = "checkbox";
    checkLabel.append(incapable, " Incapable of self-care");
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
        legend.textContent = `Care person ${n}`;
        origin.id = `us-topic-care-person-${n}-origin`;
        remove.setAttribute("aria-label", `Remove care person ${n}`);
        for (const [{ control, label, info }, key, name] of [
          [personField, "person", "selection"],
          [ageField, "age", "age during care"],
          [expensesField, "expenses", "annual net care expenses"],
        ] as const) {
          control.id = label.htmlFor = `us-topic-care-${key}-${n}`;
          control.setAttribute("aria-describedby", origin.id);
          info.setAttribute("aria-label", `About care person ${n} ${name}`);
        }
        incapable.id = `us-topic-care-incapable-${n}`;
        incapableInfo.setAttribute("aria-label", `About care person ${n} incapable of self-care`);
        incapableInfo.dataset.tip = tip;
        syncOptions(person, options);
        person.value = entry.personId;
        boxes.show(age, entry.ageAtCare);
        boxes.show(expenses, entry.netExpenses);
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

    let wrapper = container.firstElementChild as HTMLElement | null;
    if (wrapper?.dataset.careMode !== "advanced") {
      container.replaceChildren();
      wrapper = node("div");
      wrapper.dataset.careMode = "advanced";
      wrapper.className = "us-care-editor";

      const header = node("div");
      header.className = "us-care-toolbar";
      const caption = node("div");
      caption.className = "us-label";
      const title = node("span", "Other care expenses");
      const origin = node("small");
      origin.className = "us-origin";
      origin.id = "us-topic-dependentCare-origin";
      caption.append(
        title,
        infoButton(
          "About dependent care claim",
          "Enter each qualifying person's age during care and annual work-related net care expenses (after reimbursements and any excluded employer dependent care benefits), and report any excluded employer dependent care benefits separately below. Adding a care person attests dependency or custodial-parent rules, residence, TIN and provider eligibility under Form 2441.",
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
      const legacyTitle = node("span", "Saved dependent care claim");
      const legacyOrigin = node("small", "User-entered");
      legacyOrigin.className = "us-origin";
      legacyOrigin.id = "us-topic-care-legacy-banner-origin";
      legacyCaption.append(
        legacyTitle,
        infoButton(
          "About saved dependent care claim",
          "Saved dependent care expenses from an older link remain active until you add a replacement care person with positive expenses or clear dependent care.",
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
      const excludedLabel = node("label", "Excluded employer dependent care benefits (USD)");
      excludedLabel.htmlFor = "us-topic-care-excluded";
      const excludedOrigin = node("small");
      excludedOrigin.className = "us-origin";
      excludedOrigin.id = "us-topic-care-excluded-origin";
      excludedCaption.append(
        excludedLabel,
        infoButton(
          "About excluded employer dependent care benefits",
          "Employer dependent-care assistance already excluded from wages under IRC §129 (Form 2441 Part III). Enter this separately from each person's net care expenses so Form 2441 reduces the dollar ceiling. Leave blank for the default of $0.",
        ),
        excludedOrigin,
      );
      const excludedInput = node("input");
      excludedInput.id = "us-topic-care-excluded";
      excludedInput.type = "text";
      excludedInput.inputMode = "decimal";
      excludedInput.autocomplete = "off";
      excludedInput.placeholder = "0";
      excludedInput.setAttribute("aria-describedby", excludedOrigin.id);
      boxes.bind(excludedInput, () => {
        const next = currentCareDraft(lastScenario);
        next.excludedBenefits = excludedInput.value.trim();
        carePending = next;
        clearCareClaim = false;
        update(excludedInput);
      });
      const clearExcluded = node("button", "Clear");
      clearExcluded.type = "button";
      clearExcluded.id = "us-topic-care-excluded-clear";
      clearExcluded.className = "linkbtn";
      clearExcluded.setAttribute("aria-label", "Clear excluded employer dependent care benefits");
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
      const add = node("button", "Add a person receiving care");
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
      const clearAll = node("button", "Clear dependent care");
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
      const benefits = node("details");
      benefits.className = "us-more";
      benefits.append(node("summary", "Employer care benefits"), excludedRow);
      wrapper.append(header, legacyRow, list, actions, benefits, dcForms);
      container.append(wrapper);
    }

    const origin = $("us-topic-dependentCare-origin");
    origin.textContent =
      rows.length > 0 || s.filingUnit.dependentCare || s.filingUnit.paScheduleDC ? "User-entered" : "Default";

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

    const list = $("us-care-list");
    const slots = Array.from(root.querySelectorAll<HTMLElement>(".us-child-slot"));
    const cards = Array.from(root.querySelectorAll(".us-care-person")) as ReturnType<typeof createCareCard>[];
    const shown = rows.map(entry => {
      const at = cards.findIndex(card => card.dataset.person === entry.personId);
      return at < 0 ? createCareCard() : cards.splice(at, 1)[0];
    });
    for (const card of cards) card.remove();
    shown.forEach((card, index) => {
      const parent = slots.find(slot => slot.dataset.person === rows[index].personId) ?? list;
      if (card.parentElement !== parent) parent.append(card);
      card.show(index + 1, rows[index], carePersonOptions(s.filingUnit, rows[index].personId), incapableTip());
    });

    const excludedInput = $<HTMLInputElement>("us-topic-care-excluded");
    boxes.show(excludedInput, draft.excludedBenefits);
    const excludedOrigin = $("us-topic-care-excluded-origin");
    excludedOrigin.textContent = savedExcluded !== undefined ? "User-entered" : "Default";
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
      let repaired = false;
      if (estimate.clearStaleMeCare && s.filingUnit.meCareProviderExpenses) {
        delete s.filingUnit.meCareProviderExpenses;
        repaired = true;
      }
      if (estimate.clearStaleNhDp8 && (s.nhHomesteadRelief || s.homeOverrides?.nhHomesteadRelief)) {
        delete s.nhHomesteadRelief;
        delete s.homeOverrides?.nhHomesteadRelief;
        if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
        repaired = true;
      }
      // Commit the repaired link after the current worker reply finishes rendering.
      if (repaired) queueMicrotask(update);
      okRelief = estimate.okRelief;
      meCare = estimate.meCare;
      nhDp8 = estimate.nhDp8;
      federalLimits = estimate.federalLimits;
      dcCareAgeLimit = estimate.dcCareAgeLimit;
    }
    lastScenario = s;
    lastUnit = s.filingUnit;
    lastEstimate = estimate;
    summarize(s, estimate);
    units.value = view.units;
    destination.value = view.destination ?? "";
    renderCare(s);
    const sets = new Map<Topic, TopicField[]>();
    for (const topic of topicNames) {
      sets.set(topic, fieldsFor(topic, s, view, estimate, tenureDefault, okRelief, meCare, nhDp8));
    }
    distribute(s, sets, sources, (el, fields) => renderFields(el, fields, estimate));
    for (const [i] of s.filingUnit.adults.entries()) {
      const id = `socialSecurityGross-${i + 1}`;
      const gross = $(`us-topic-${id}`);
      const note = $(`${gross.id}-note`);
      const draft = [...benefits.keys()].some(key => key.endsWith(`-${i + 1}`));
      note.textContent = "";
      if (!draft) continue;
      const details = note.nextElementSibling;
      if (details instanceof HTMLDetailsElement) details.open = true;
      note.textContent = benefits.has(id)
        ? `This benefit isn’t in the totals yet. Enter ${s.filingUnit.adults.length > 1 ? "this person’s share of " : ""}the taxable amount from Form 1040, line 6b, even if it’s zero.`
        : "Enter the yearly benefit above to include it in the totals.";
      gross.setAttribute("aria-describedby", note.id);
      $("us-summary-retirement").textContent = "Social Security incomplete";
    }
    drawn();
  }

  function renderFields(parent: HTMLElement, fields: TopicField[], estimate?: TopicEstimate) {
    // Keep inputs mounted when another field appears, e.g. relief after a bill. The row being typed in stays until its
    // text counts, even if a late worker reply no longer asks for it.
    const spare = new Map<string, HTMLElement>();
    for (const row of parent.children) {
      const parts = rowOf.get(row);
      if (parts) spare.set(parts.field.id, row as HTMLElement);
    }
    const bindings = fields.map(f => {
      const editable = !!f.set;
      const old = spare.get(f.id);
      const parts = old && rowOf.get(old);
      const fits =
        parts?.editable === editable && (!editable || parts.control instanceof HTMLSelectElement === !!f.choices);
      const row = old && (fits || boxes.holds(parts?.control ?? null)) ? old : createRow(f, editable);
      if (row === old) spare.delete(f.id);
      return { f, row, editable };
    });
    for (const row of spare.values()) if (!boxes.holds(rowOf.get(row)?.control ?? null)) row.remove();
    bindings.forEach(({ f, row, editable }, i) => {
      if (parent.children[i] !== row) parent.insertBefore(row, parent.children[i] ?? null);
      const parts = rowOf.get(row);
      if (!parts) return;
      parts.field = f;
      row.dataset.group = groupOf(f.id, lastScenario.filingUnit);
      nameRow(parts, f);
      const { tip, origin, control: el, action } = parts;
      tip.hidden = !f.hint;
      tip.dataset.tip = plain(f.hint ?? "");
      el.setAttribute("aria-describedby", origin.id);
      origin.textContent =
        f.id === "gallons" ? "Calculated" : f.entered ? "User-entered" : (f.emptyOrigin ?? "Default");
      action.hidden = !f.entered || !f.set || (editable && !!f.hideClear);
      if (el instanceof HTMLSelectElement) {
        el.options[0].text =
          f.id === "tenure"
            ? "Own (default)"
            : plain(f.emptyChoice ?? (f.entered || !f.effective ? "Use default" : `Default · ${f.effective}`));
        el.value = pending.get(f.id) ?? f.entry;
      } else if (el instanceof HTMLInputElement) {
        el.placeholder = f.id.startsWith("socialSecurityTaxable-") ? "Form 1040, line 6b" : plain(f.effective);
        const text = pending.get(f.id) ?? benefits.get(f.id) ?? f.entry;
        if (benefits.has(f.id)) {
          origin.textContent = "Not included yet";
          if (f.id.startsWith("socialSecurityGross-")) action.hidden = false;
        }
        if (estimate && !f.entered && !pending.has(f.id)) prefills.set(el, text);
        // The worker's reply brings the default back. Blanking it until then would drop the visitor's selection.
        if (estimate || text || !el.value || el.value !== prefills.get(el)) boxes.show(el, text);
      } else {
        el.textContent = plain(f.effective || f.entry || (estimate ? "Unavailable" : "Calculating…"));
      }
    });
  }

  /** These forms keep what was typed in them. The next redraw builds them again. */
  const clearDcCareForms = () => document.getElementById("us-dc-care-forms")?.replaceChildren();

  function discard() {
    pending.clear();
    carePending = null;
    clearCareClaim = false;
    dcCarePending = undefined;
    dcUnapplied = undefined;
  }

  return {
    restore(saved: TopicView | undefined, seededTenure: boolean) {
      benefits.clear();
      view = viewSchema.parse(saved ?? {});
      restoreCards(saved?.topic);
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
        if (carePending || clearCareClaim || dcUnapplied || dcCarePending) {
          view.topic = "Dependent care";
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
                "Enter annual net care expenses for care person 1 to replace the saved claim.",
              );
          }
          if (dcUnapplied) throw new FieldError("dc-care", "Choose Apply Schedule ELC to use these answers.");
          if (dcCarePending && s.home === "US-DC") {
            const child = s.filingUnit.dependents.find(dependent => dependent.id === dcCarePending?.id);
            if (child && dcCarePending.care) child.dcChildCare = dcCarePending.care;
            else if (child) delete child.dcChildCare;
          }
        }
        // Rebuild the field bindings against the new filing unit, including changed care recipients.
        if (view.topic !== "Dependent care" || pending.size) {
          const edits = lastUnit ? pitCgEdits(pending, lastUnit, s.filingUnit) : pending;
          applyTopicPending(view.topic, s, view, edits, tenureDefault, federalLimits, meCare, nhDp8);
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
        throw error;
      }
      pruneDcDisabilityClaimants(s);
      if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
      return s;
    },
    /** `estimate` is this household's, if the page shows it already. */
    accept(s: UsScenario, estimate?: TopicEstimate) {
      const edits = new Map(pending);
      const from = lastUnit ?? s.filingUnit;
      for (const id of benefits.keys()) {
        const i = Number(id.split("-")[1]) - 1;
        if (from.adults[i]?.id !== s.filingUnit.adults[i]?.id || s.filingUnit.adults[i]?.socialSecurityBenefits)
          benefits.delete(id);
      }
      if (pending.has("tenure")) tenureDefault = !pending.get("tenure");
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
    resume(edits: TopicEdits | undefined, saved: TopicView, partial?: [string, string][]) {
      view = viewSchema.parse(saved);
      for (const [id, text] of partial ?? []) benefits.set(id, text);
      for (const [id, text] of edits?.pending ?? []) pending.set(id, text);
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
      const text = field.entered ? field.entry : field.effective;
      return field.choices?.find(([value]) => value === text)?.[1] ?? text;
    },
    /** Open the care person's card, whose age during care goes with their year-end age. */
    careFor(id: string) {
      const next = currentCareDraft(lastScenario);
      let i = next.rows.findIndex(row => row.personId === id);
      if (i === -1) {
        if (next.rows.length >= maxCarePersons) return;
        const unit = lastScenario.filingUnit;
        i = next.rows.length;
        next.rows.push(nextCarePerson(unit, next.rows, !!unit.paScheduleDC, newCareId));
        next.rows = reassignCareDraftRow(unit, next.rows, i, id, newCareId);
        if (unit.paScheduleDC) next.legacyPending = true;
        carePending = next;
        clearCareClaim = false;
        render(lastScenario, lastEstimate);
        update();
      }
      visit($(`us-topic-care-expenses-${i + 1}`));
    },
    showCareAge(group: string) {
      view.topic = "Dependent care";
      if (!view.advanced.includes(view.topic)) view.advanced.push(view.topic);
      update();
      const input = root.querySelector<HTMLElement>(`[data-group="${CSS.escape(group)}"] input`);
      if (input) visit(input);
    },
    render,
    get partialBenefits() {
      return benefits.size ? [...benefits] : undefined;
    },
    get view() {
      return view;
    },
    get defaultTenure() {
      return pending.has("tenure") ? !pending.get("tenure") : tenureDefault;
    },
  };
}
