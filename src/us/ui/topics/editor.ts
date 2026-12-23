import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import {
  billDependents,
  comparisonBills,
  pruneDcDisabilityClaimants,
  type UsScenario,
} from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import {
  applyCareDraft,
  type CareDraft,
  careDraftFromScenario,
  carePersonLabel,
  carePersonOptions,
  legacyCareSummary,
  maxCarePersons,
  nextCarePerson,
  reassignCareDraftRow,
  syncCareDraftRows,
} from "./care.ts";
import { type DcCare, dcCareChildren, dcCareTip, renderDcCareForms } from "./dc-care.ts";
import type { FederalTopicLimits, TopicEstimate } from "./estimate.ts";
import {
  applyTopicPending,
  FieldError,
  fieldsFor,
  showsComparisonBill,
  showsState,
  type TopicField,
} from "./fields.ts";
import css from "./topics.css" with { type: "text" };
import { type TopicView, topicNames, viewSchema } from "./view.ts";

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

function cloneCareDraft(draft: CareDraft): CareDraft {
  return {
    rows: draft.rows.map(row => ({ ...row })),
    excludedBenefits: draft.excludedBenefits,
    ...(draft.legacyPending && { legacyPending: true }),
  };
}

export function topicEditor(root: HTMLElement, update: () => void) {
  root.innerHTML = `<style>${css}</style><div class="us-topic-toolbar">
    <label>Topic <select id="us-topic"></select></label>
    <label>Level <select id="us-level"><option>Basic</option><option>Advanced</option></select></label>
    <label id="us-units-label">Driving units <select id="us-units"><option value="us">US customary</option>
    <option value="metric">Metric</option></select></label></div><div id="us-topic-fields"></div>`;
  const picker = $<HTMLSelectElement>("us-topic"),
    level = $<HTMLSelectElement>("us-level"),
    units = $<HTMLSelectElement>("us-units"),
    destination = $<HTMLSelectElement>("us-destination");
  for (const topic of topicNames) picker.add(new Option(topic, topic));
  destination.add(new Option("Home only", ""));
  for (const code of jurisdictionSchema.options) destination.add(new Option(jurisdictionNames[code], code));

  let view: TopicView = viewSchema.parse({});
  let tenureDefault = true;
  let lastHome: UsScenario["home"] | undefined;
  let lastYear: UsScenario["year"] | undefined;
  let lastUnit: UsScenario["filingUnit"] | undefined;
  let typing = "";
  let lastScenario: UsScenario;
  let lastEstimate: TopicEstimate | undefined;
  // Keep conditional inputs mounted between keystrokes and the worker's reply.
  const noOkRelief: TopicEstimate["okRelief"] = { gaps: [], sales: false, property: false };
  let okRelief = noOkRelief;
  let meCare: TopicEstimate["meCare"];
  let nhDp8: TopicEstimate["nhDp8"];
  let federalLimits: FederalTopicLimits = {};
  let dcCareAgeLimit: number | undefined;
  const pending = new Map<string, string>();
  // Amounts accepted while the current bill field has been in use, starting with the saved one.
  let accepted: string[] = [];
  let billEdited = false;
  let carePending: CareDraft | null = null;
  let dcCarePending: { id: string; care?: DcCare } | undefined;
  let clearCareClaim = false;
  const container = $("us-topic-fields");

  function careTopicTip() {
    const cutoff = federalLimits.careQualifyingChildAgeExclusive;
    const childRule =
      cutoff !== undefined
        ? `qualifying children under age ${cutoff}`
        : "qualifying children under Form 2441's age limit";
    return `Work-related care expenses for ${childRule} or a spouse or dependent incapable of self-care (Form 2441). Switch Level to Advanced to add care persons.`;
  }

  function incapableTip() {
    const cutoff = federalLimits.careQualifyingChildAgeExclusive;
    const ageRule =
      cutoff !== undefined
        ? `a dependent age ${cutoff} or older`
        : "a dependent at or above Form 2441's qualifying-child age limit";
    return `Check if this person was physically or mentally incapable of self-care (required for a spouse on a joint return or ${ageRule}).`;
  }

  function navigate() {
    view.topic = topicNames.find(n => n === picker.value) ?? "Household";
    view.units = units.value === "metric" ? "metric" : "us";
    view.destination = destination.value ? jurisdictionSchema.parse(destination.value) : undefined;
    typing = "";
    update();
  }
  picker.onchange = navigate;
  units.onchange = navigate;
  destination.onchange = navigate;
  level.onchange = () => {
    view.advanced = view.advanced.filter(t => t !== view.topic);
    if (level.value === "Advanced") view.advanced.push(view.topic);
    navigate();
  };

  function openAdvancedAndFocus(elementId: string) {
    level.value = "Advanced";
    level.dispatchEvent(new Event("change"));
    document.getElementById(elementId)?.focus();
  }

  function billField(state: UsScenario["home"]) {
    return state === lastScenario.home ? "annualPropertyBill" : comparisonBills.find(b => b.state === state)?.key;
  }

  // Some answers only describe the bill they were entered with. Put edits to those bills and answers
  // straight into the household, in order. A removal then stays final, and neither a blank field
  // elsewhere nor a hidden chart can revive a retired answer or drop a newer one. Refused text stays
  // pending, as in any other field.
  function saveBillEdit(id: string, text: string) {
    const answers = billDependents.filter(d => billField(d.state) === id);
    const state = (answers[0] ?? billDependents.find(d => d.key === id))?.state;
    if (!state || lastScenario.tenure !== "owner") return false;
    const field = fieldsFor("Home", lastScenario, { ...view, destination: state }).find(f => f.id === id);
    if (!field?.set) return false;
    if (typing !== id) accepted = [field.entry];
    typing = id;
    const unit = { ...lastScenario.filingUnit };
    try {
      field.set(text);
    } catch {
      // Digits typed or deleted on the way to a refused amount were never an answer. Save the one before them.
      const oneKey = (a: string, b: string) =>
        Math.abs(a.length - b.length) === 1 && (a.startsWith(b) || b.startsWith(a));
      const last = accepted.findLastIndex((amount, i) => !i || !amount || !oneKey(accepted[i + 1] ?? text, amount));
      if (last === accepted.length - 1) return false;
      accepted.length = last + 1;
      field.set(accepted[last]);
      if (answers.length) Object.assign(lastScenario.filingUnit, unit);
      pending.delete(id);
      update();
      return false;
    }
    accepted.push(text);
    pending.delete(id);
    billEdited = true;
    if (!text && answers.length) {
      // Answers given against the estimate stay when the user backs out of adding a bill.
      if (!accepted[0]) Object.assign(lastScenario.filingUnit, unit);
      else
        for (const { key } of answers) {
          pending.delete(key);
          const el = document.getElementById(`us-topic-${key}`);
          if (el instanceof HTMLInputElement) el.value = "";
        }
    }
    return true;
  }

  function recordEdit(id: string, value: string) {
    if (id.startsWith("orWbfMethod-")) pending.delete(id.replace("orWbfMethod-", "orWbfHours-"));
    if (id.startsWith("ndPensionExclusions-")) {
      // A classification choice supersedes earlier amount edits for this recipient.
      const recipient = id.slice("ndPensionExclusions-".length);
      for (const key of pending.keys()) {
        if (key.startsWith("ndPension-") && key.endsWith(`-${recipient}`)) pending.delete(key);
      }
    }
    if (saveBillEdit(id, value)) return;
    pending.set(id, value);
    if (id === "tenure" && value === "renter")
      for (const { state, key } of billDependents) {
        saveBillEdit(billField(state) ?? "", "");
        saveBillEdit(key, "");
      }
  }

  function createRow(f: TopicField, editable: boolean) {
    const row = node("div");
    row.className = "us-topic-row";
    const caption = node("div");
    caption.className = "us-label";
    const label = node(editable ? "label" : "span", f.label);
    const id = `us-topic-${f.id}`;
    if (label instanceof HTMLLabelElement) label.htmlFor = id;
    const tip = node("button", "i");
    tip.type = "button";
    tip.className = "info";
    tip.setAttribute("aria-label", `About ${f.label.toLowerCase()}`);
    const origin = node("small");
    origin.className = "us-origin";
    origin.id = `${id}-origin`;
    caption.append(label, tip, origin);
    const control = editable ? node(f.choices ? "select" : "input") : node("span");
    control.id = id;
    if (control instanceof HTMLInputElement) {
      control.type = "text";
      control.inputMode = "decimal";
      control.autocomplete = "off";
    }
    if (control instanceof HTMLSelectElement) {
      control.add(new Option("Default", ""));
      for (const [value, name] of f.choices ?? []) control.add(new Option(name, value));
    }
    row.append(caption, control);
    const action = node("button", editable ? "Clear" : "Show");
    action.type = "button";
    action.className = "linkbtn";
    action.setAttribute(
      "aria-label",
      editable ? (f.clearLabel ?? `Clear ${f.label.toLowerCase()}`) : `Show ${f.label.toLowerCase()}`,
    );
    action.onclick = () => {
      if (editable) {
        for (const target of f.clearGroup ?? [f.id]) {
          recordEdit(target, "");
          const targetEl = document.getElementById(`us-topic-${target}`);
          if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLSelectElement) targetEl.value = "";
        }
        typing = "";
        update();
      } else {
        openAdvancedAndFocus(id);
      }
    };
    row.append(action);
    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
      control.oninput = () => {
        recordEdit(f.id, control.value.trim());
        typing = f.id;
        update();
      };
      control.onblur = () => {
        if (typing === f.id) {
          typing = "";
          queueMicrotask(() => {
            if (!pending.size && !billEdited && carePending === null && lastScenario)
              render(lastScenario, lastEstimate);
          });
        }
      };
    }
    return row;
  }

  function currentCareDraft(s: UsScenario): CareDraft {
    return carePending ? cloneCareDraft(carePending) : careDraftFromScenario(s.filingUnit);
  }

  function saveDcCare(id: string, care?: DcCare) {
    dcCarePending = { id, care };
    update();
  }

  function createCareCard(index: number) {
    const n = index + 1;
    const card = node("fieldset");
    card.className = "us-care-person";
    card.dataset.careIndex = String(index);

    const head = node("div");
    head.className = "us-care-head";
    const legend = node("legend", `Care person ${n}`);
    const origin = node("small", "User-entered");
    origin.className = "us-origin";
    origin.id = `us-topic-care-person-${n}-origin`;
    const remove = node("button", "Remove");
    remove.type = "button";
    remove.className = "linkbtn";
    remove.setAttribute("aria-label", `Remove care person ${n}`);
    remove.onclick = () => {
      const draft = currentCareDraft(lastScenario);
      draft.rows.splice(index, 1);
      if (draft.rows.length === 0 && lastScenario.filingUnit.paScheduleDC) {
        delete draft.legacyPending;
      }
      carePending = draft;
      clearCareClaim = false;
      typing = "";
      render(lastScenario, lastEstimate);
      update();
    };
    head.append(origin, remove);

    const personWrap = node("div");
    personWrap.className = "us-care-field";
    const personCaption = node("div");
    personCaption.className = "us-label";
    const personLabel = node("label", "Care person");
    personLabel.htmlFor = `us-topic-care-person-${n}`;
    personCaption.append(
      personLabel,
      infoButton(
        `About care person ${n} selection`,
        "Choose a household dependent, a spouse incapable of self-care on a joint return, or another qualifying person (such as a child claimed by a noncustodial parent). Each person may appear only once.",
      ),
    );
    const personSelect = node("select");
    personSelect.id = `us-topic-care-person-${n}`;
    personSelect.setAttribute("aria-describedby", origin.id);
    personSelect.onchange = () => {
      const draft = currentCareDraft(lastScenario);
      draft.rows = reassignCareDraftRow(lastScenario.filingUnit, draft.rows, index, personSelect.value);
      carePending = draft;
      clearCareClaim = false;
      typing = "";
      render(lastScenario, lastEstimate);
      update();
    };
    personWrap.append(personCaption, personSelect);

    const grid = node("div");
    grid.className = "us-care-grid";

    const ageWrap = node("div");
    ageWrap.className = "us-care-field";
    const ageCaption = node("div");
    ageCaption.className = "us-label";
    const ageLabel = node("label", "Age during care");
    ageLabel.htmlFor = `us-topic-care-age-${n}`;
    ageCaption.append(
      ageLabel,
      infoButton(
        `About care person ${n} age during care`,
        "Person's age when care was provided. For a household member, enter their year-end age or one year younger if they had a birthday after care.",
      ),
    );
    const ageInput = node("input");
    ageInput.id = `us-topic-care-age-${n}`;
    ageInput.type = "text";
    ageInput.inputMode = "numeric";
    ageInput.autocomplete = "off";
    ageInput.setAttribute("aria-describedby", origin.id);
    const commitAge = () => {
      const draft = currentCareDraft(lastScenario);
      const row = draft.rows[index];
      if (!row) return;
      row.ageAtCare = ageInput.value.trim();
      carePending = draft;
      clearCareClaim = false;
      typing = "";
      update();
    };
    ageInput.oninput = () => {
      typing = `care-age-${n}`;
    };
    ageInput.onchange = commitAge;
    ageInput.onblur = () => {
      if (typing === `care-age-${n}`) {
        commitAge();
      }
    };
    ageInput.onkeydown = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitAge();
      }
    };
    ageWrap.append(ageCaption, ageInput);

    const expWrap = node("div");
    expWrap.className = "us-care-field";
    const expCaption = node("div");
    expCaption.className = "us-label";
    const expLabel = node("label", "Annual net care expenses (USD)");
    expLabel.htmlFor = `us-topic-care-expenses-${n}`;
    expCaption.append(
      expLabel,
      infoButton(
        `About care person ${n} annual net care expenses`,
        "Annual work-related care payments for this person after subtracting reimbursements and any excluded employer dependent care benefits (Form 2441 Part II; do not include expenses paid with excluded benefits). Enter excluded employer benefits separately below so Form 2441 reduces the dollar ceiling.",
      ),
    );
    const expInput = node("input");
    expInput.id = `us-topic-care-expenses-${n}`;
    expInput.type = "text";
    expInput.inputMode = "decimal";
    expInput.autocomplete = "off";
    expInput.setAttribute("aria-describedby", origin.id);
    expInput.oninput = () => {
      const draft = currentCareDraft(lastScenario);
      const row = draft.rows[index];
      if (!row) return;
      row.netExpenses = expInput.value.trim();
      carePending = draft;
      clearCareClaim = false;
      typing = `care-expenses-${n}`;
      update();
    };
    expInput.onblur = () => {
      if (typing === `care-expenses-${n}`) {
        typing = "";
        queueMicrotask(() => {
          if (!pending.size && carePending === null && lastScenario) render(lastScenario, lastEstimate);
        });
      }
    };
    expWrap.append(expCaption, expInput);
    grid.append(ageWrap, expWrap);

    const checkRow = node("div");
    checkRow.className = "us-care-check";
    const checkLabel = node("label");
    const checkInput = node("input");
    checkInput.type = "checkbox";
    checkInput.id = `us-topic-care-incapable-${n}`;
    checkLabel.append(checkInput, " Incapable of self-care");
    checkInput.onchange = () => {
      const draft = currentCareDraft(lastScenario);
      const row = draft.rows[index];
      if (!row) return;
      row.incapableOfSelfCare = checkInput.checked;
      carePending = draft;
      clearCareClaim = false;
      typing = "";
      update();
    };
    const incapableInfo = infoButton(`About care person ${n} incapable of self-care`, incapableTip());
    incapableInfo.dataset.role = "care-incapable-tip";
    checkRow.append(checkLabel, incapableInfo);

    card.append(legend, head, personWrap, grid, checkRow);
    return card;
  }

  function renderCare(s: UsScenario, advanced: boolean) {
    const draft = carePending ?? careDraftFromScenario(s.filingUnit);
    const rows = draft.rows;
    const legacy = legacyCareSummary(s.filingUnit);
    const savedExcluded = (s.filingUnit.dependentCare ?? s.filingUnit.paScheduleDC)?.excludedDependentCareBenefits;
    const hasExcluded = draft.excludedBenefits.trim() !== "" || savedExcluded !== undefined;
    const dcChildren = dcCareChildren(s, dcCareAgeLimit);

    if (!advanced) {
      const existing = container.firstElementChild;
      if (!(existing instanceof HTMLElement) || existing.dataset.careMode !== "basic") container.replaceChildren();
      let wrapper = container.firstElementChild as HTMLElement | null;
      if (!wrapper) {
        wrapper = node("div");
        wrapper.dataset.careMode = "basic";
        container.append(wrapper);
      }
      wrapper.replaceChildren();
      if (rows.length === 0 && !legacy && !hasExcluded && !dcChildren.length) {
        const row = node("div");
        row.className = "us-topic-row";
        const caption = node("div");
        caption.className = "us-label";
        const label = node("span", "Federal dependent care");
        const origin = node("small", "Default");
        origin.className = "us-origin";
        origin.id = "us-topic-dependentCare-origin";
        caption.append(label, infoButton("About dependent care", careTopicTip()), origin);
        const value = node("span", "None");
        value.id = "us-topic-dependentCare";
        value.setAttribute("aria-describedby", origin.id);
        row.append(caption, value);
        wrapper.append(row);
        return;
      }
      if (legacy && rows.length === 0) {
        const row = node("div");
        row.className = "us-topic-row";
        const caption = node("div");
        caption.className = "us-label";
        const label = node("span", "Saved dependent care claim");
        const origin = node("small", "User-entered");
        origin.className = "us-origin";
        origin.id = "us-topic-care-legacy-origin";
        caption.append(
          label,
          infoButton(
            "About saved dependent care claim",
            "Saved dependent care claim from an older link. Click Show to replace it with per-person entries or clear dependent care.",
          ),
          origin,
        );
        const peopleText = `${legacy.count} ${legacy.count === 1 ? "person" : "persons"}`;
        const value = node("span", `${peopleText} · $${legacy.total.toLocaleString("en-US")}/year`);
        value.id = "us-topic-care-legacy";
        value.setAttribute("aria-describedby", origin.id);
        const show = node("button", "Show");
        show.type = "button";
        show.className = "linkbtn";
        show.setAttribute("aria-label", "Show saved dependent care claim");
        show.onclick = () => openAdvancedAndFocus("us-topic-care-add");
        row.append(caption, value, show);
        wrapper.append(row);
      }
      rows.forEach((entry, index) => {
        const n = index + 1;
        const row = node("div");
        row.className = "us-topic-row";
        const caption = node("div");
        caption.className = "us-label";
        const personName = carePersonLabel(s.filingUnit, entry.personId);
        const label = node("span", `Care person ${n} · ${personName}`);
        const origin = node("small", "User-entered");
        origin.className = "us-origin";
        origin.id = `us-topic-care-summary-${n}-origin`;
        caption.append(
          label,
          infoButton(
            `About care person ${n}`,
            "Work-related net care payments entered for Form 2441. Click Show to edit or remove this care person in Advanced.",
          ),
          origin,
        );
        const dollars = Number(entry.netExpenses);
        const formatted =
          entry.netExpenses !== "" && Number.isFinite(dollars)
            ? `$${Math.round(dollars).toLocaleString("en-US")}/year`
            : entry.netExpenses || "—";
        const parts = [`Age at care ${entry.ageAtCare || "—"}`, formatted];
        if (entry.incapableOfSelfCare) parts.push("Incapable of self-care");
        const value = node("span", parts.join(" · "));
        value.id = `us-topic-care-summary-${n}`;
        value.setAttribute("aria-describedby", origin.id);
        const show = node("button", "Show");
        show.type = "button";
        show.className = "linkbtn";
        show.setAttribute("aria-label", `Show care person ${n}`);
        show.onclick = () => openAdvancedAndFocus(`us-topic-care-expenses-${n}`);
        row.append(caption, value, show);
        wrapper.append(row);
      });
      if (hasExcluded) {
        const row = node("div");
        row.className = "us-topic-row";
        const caption = node("div");
        caption.className = "us-label";
        const label = node("span", "Excluded employer dependent care benefits");
        const origin = node("small", "User-entered");
        origin.className = "us-origin";
        origin.id = "us-topic-care-excluded-summary-origin";
        caption.append(
          label,
          infoButton(
            "About excluded employer dependent care benefits",
            "Employer dependent-care assistance excluded under IRC §129 (Form 2441 Part III). Click Show to edit or clear in Advanced.",
          ),
          origin,
        );
        const amount = savedExcluded ?? Number(draft.excludedBenefits);
        const text = Number.isFinite(amount)
          ? `$${Math.round(amount).toLocaleString("en-US")}/year`
          : draft.excludedBenefits;
        const value = node("span", text);
        value.id = "us-topic-care-excluded-summary";
        value.setAttribute("aria-describedby", origin.id);
        const show = node("button", "Show");
        show.type = "button";
        show.className = "linkbtn";
        show.setAttribute("aria-label", "Show excluded employer dependent care benefits");
        show.onclick = () => openAdvancedAndFocus("us-topic-care-excluded");
        row.append(caption, value, show);
        wrapper.append(row);
      }
      for (const { child, number } of dcChildren) {
        const row = node("div");
        row.className = "us-topic-row";
        const caption = node("div");
        caption.className = "us-label";
        const label = `Schedule ELC · Dependent ${number}`;
        const origin = node("small", child.dcChildCare ? "User-entered" : "Default");
        origin.className = "us-origin";
        caption.append(node("span", label), infoButton(`About ${label}`, dcCareTip), origin);
        const show = node("button", "Show");
        show.type = "button";
        show.className = "linkbtn";
        show.setAttribute("aria-label", `Show ${label}`);
        show.onclick = () => openAdvancedAndFocus(`us-dc-care-${number}-birth`);
        row.append(caption, show);
        wrapper.append(row);
      }
      return;
    }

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
      const title = node("span", "Dependent care claim");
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
      excludedInput.oninput = () => {
        const next = currentCareDraft(lastScenario);
        next.excludedBenefits = excludedInput.value.trim();
        carePending = next;
        clearCareClaim = false;
        typing = "care-excluded";
        update();
      };
      excludedInput.onblur = () => {
        if (typing === "care-excluded") {
          typing = "";
          queueMicrotask(() => {
            if (!pending.size && carePending === null && lastScenario) render(lastScenario, lastEstimate);
          });
        }
      };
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
        typing = "";
        update();
      };
      excludedRow.append(excludedCaption, excludedInput, clearExcluded);

      const actions = node("div");
      actions.className = "us-care-actions";
      const add = node("button", "Add care person");
      add.type = "button";
      add.id = "us-topic-care-add";
      add.className = "linkbtn";
      add.onclick = () => {
        const next = currentCareDraft(lastScenario);
        if (next.rows.length >= maxCarePersons) return;
        const replacingLegacy = Boolean(lastScenario.filingUnit.paScheduleDC);
        const added = nextCarePerson(lastScenario.filingUnit, next.rows, replacingLegacy);
        next.rows.push(added);
        if (replacingLegacy) next.legacyPending = true;
        carePending = next;
        clearCareClaim = false;
        typing = "";
        render(lastScenario, lastEstimate);
        if (!replacingLegacy) update();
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
        typing = "";
        render(lastScenario, lastEstimate);
        update();
      };
      actions.append(add, clearAll);
      const dcForms = node("div");
      dcForms.id = "us-dc-care-forms";
      wrapper.append(header, legacyRow, list, excludedRow, actions, dcForms);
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
    while (list.children.length > rows.length) list.lastElementChild?.remove();
    while (list.children.length < rows.length) list.append(createCareCard(list.children.length));

    const currentIncapableTip = incapableTip();
    rows.forEach((entry, index) => {
      const n = index + 1;
      const select = $<HTMLSelectElement>(`us-topic-care-person-${n}`);
      const options = carePersonOptions(s.filingUnit, entry.personId);
      syncOptions(select, options);
      select.value = entry.personId;

      const ageInput = $<HTMLInputElement>(`us-topic-care-age-${n}`);
      if (typing !== `care-age-${n}` || document.activeElement !== ageInput) ageInput.value = entry.ageAtCare;

      const expInput = $<HTMLInputElement>(`us-topic-care-expenses-${n}`);
      if (typing !== `care-expenses-${n}` || document.activeElement !== expInput) expInput.value = entry.netExpenses;

      const checkInput = $<HTMLInputElement>(`us-topic-care-incapable-${n}`);
      checkInput.checked = entry.incapableOfSelfCare;

      const tipBtn = list.children[index]?.querySelector<HTMLButtonElement>('[data-role="care-incapable-tip"]');
      if (tipBtn) tipBtn.dataset.tip = currentIncapableTip;
    });

    const excludedInput = $<HTMLInputElement>("us-topic-care-excluded");
    if (typing !== "care-excluded" || document.activeElement !== excludedInput) {
      excludedInput.value = draft.excludedBenefits;
    }
    const excludedOrigin = $("us-topic-care-excluded-origin");
    excludedOrigin.textContent = savedExcluded !== undefined ? "User-entered" : "Default";
    $<HTMLButtonElement>("us-topic-care-excluded-clear").hidden =
      savedExcluded === undefined && draft.excludedBenefits === "";

    $<HTMLButtonElement>("us-topic-care-add").disabled = rows.length >= maxCarePersons;
    $<HTMLButtonElement>("us-topic-care-clear").hidden =
      rows.length === 0 && !s.filingUnit.dependentCare && !s.filingUnit.paScheduleDC;
    renderDcCareForms($("us-dc-care-forms"), dcChildren, saveDcCare);
  }

  function render(s: UsScenario, estimate?: TopicEstimate) {
    if (lastYear !== s.year) {
      federalLimits = {};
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
    picker.value = view.topic;
    units.value = view.units;
    destination.value = view.destination ?? "";
    const advanced = view.advanced.includes(view.topic);
    level.value = advanced ? "Advanced" : "Basic";
    $("us-units-label").hidden = view.topic !== "Driving";
    if (view.topic === "Dependent care") {
      renderCare(s, advanced);
      let stateFields = container.querySelector<HTMLElement>(".us-state-care");
      if (!stateFields) {
        stateFields = node("div");
        stateFields.className = "us-state-care";
        container.append(stateFields);
      }
      const fields = fieldsFor(view.topic, s, view, estimate, tenureDefault, undefined, meCare);
      renderFields(
        stateFields,
        advanced ? fields : fields.filter(f => f.entered || f.alwaysEditable),
        advanced,
        estimate,
      );
      return;
    }
    if (container.firstElementChild instanceof HTMLElement && container.firstElementChild.dataset.careMode) {
      container.replaceChildren();
    }
    const fields = fieldsFor(view.topic, s, view, estimate, tenureDefault, okRelief, undefined, nhDp8);
    renderFields(container, fields, advanced, estimate);
  }

  function renderFields(parent: HTMLElement, fields: TopicField[], advanced: boolean, estimate?: TopicEstimate) {
    // Keep focused inputs mounted when another field appears, e.g. relief after the first digit of a bill.
    const rows = new Map(Array.from(parent.children, row => [(row as HTMLElement).dataset.binding, row]));
    const bindings = fields.map(f => {
      const editable = !!f.set && (advanced || !!f.alwaysEditable);
      const key = JSON.stringify([f.id, f.label, editable, f.choices, f.clearLabel, f.hideClear]);
      const row = rows.get(key) ?? createRow(f, editable);
      (row as HTMLElement).dataset.binding = key;
      rows.delete(key);
      return { f, row, editable };
    });
    for (const row of rows.values()) row.remove();
    bindings.forEach(({ f, row, editable }, i) => {
      if (parent.children[i] !== row) parent.insertBefore(row, parent.children[i] ?? null);
      const el = $(`us-topic-${f.id}`);
      const tip = qs<HTMLButtonElement>(row, ".info");
      tip.hidden = !f.hint;
      tip.dataset.tip = f.hint ?? "";
      const origin = $(`${el.id}-origin`);
      el.setAttribute("aria-describedby", origin.id);
      origin.textContent =
        f.id === "gallons" ? "Calculated" : f.entered ? "User-entered" : (f.emptyOrigin ?? "Default");
      qs<HTMLButtonElement>(row, ".linkbtn").hidden = !f.entered || !f.set || (editable && !!f.hideClear);
      if (el instanceof HTMLSelectElement) {
        el.options[0].text = f.emptyChoice ?? (f.entered || !f.effective ? "Use default" : `Default · ${f.effective}`);
        el.value = pending.get(f.id) ?? f.entry;
      } else if (el instanceof HTMLInputElement) {
        el.placeholder = f.effective;
        if (typing !== f.id || document.activeElement !== el) el.value = pending.get(f.id) ?? f.entry;
      } else {
        el.textContent = f.effective || f.entry || (estimate ? "Unavailable" : "Calculating…");
      }
    });
  }

  return {
    restore(saved: TopicView | undefined, seededTenure: boolean) {
      view = viewSchema.parse(saved ?? {});
      tenureDefault = seededTenure;
      pending.clear();
      billEdited = false;
      carePending = null;
      dcCarePending = undefined;
      clearCareClaim = false;
      typing = "";
      lastHome = undefined;
      okRelief = noOkRelief;
      meCare = undefined;
      nhDp8 = undefined;
      lastUnit = undefined;
    },
    setHome(s: UsScenario) {
      if (lastHome === s.home) return;
      if (lastHome) {
        for (const { state, key } of billDependents) if (state === lastHome || state === s.home) pending.delete(key);
        for (const id of [
          "dcClaimant",
          "dcEligible",
          "dcDisabledOwner",
          "dcIncomeTaxPaid",
          "dcPropertyTaxPaid",
          "wiPropertyTaxPaid",
          "dcDisabilityClaimants",
          "dcRentShare",
          "dcTaxableRental",
          "finalDcRentalMonths",
          "priorDcRentalMonths",
          "priorDcOwnerMonths",
          "annualRentalSupplement",
          "annualPropertyBill",
          "njEmbeddedRelief",
          "ksPriorYearRefundAwarded",
          "ksRefundAdvance",
          "eligibleGeneralPropertyTax",
          "deductiblePropertyTaxPaid",
          "svrQualification",
          "nePtcQualifiedPaid",
          "relief",
          "combinedSalesPercent",
          "countyEffectivePercentOfGross",
          "cityEffectivePercentOfGross",
          "paCityIncomeTaxPercentOfGross",
        ])
          pending.delete(id);
        billEdited = false;
        typing = "";
      }
      if (view.destination === s.home) view.destination = lastHome;
      if (s.home !== "US-NH" && view.destination !== "US-NH") {
        for (const id of ["nhDp8Town", "nhDp8Assessment", "nhDp8Share"]) pending.delete(id);
        nhDp8 = undefined;
      }
      for (const option of destination.options) option.disabled = option.value === s.home;
      lastHome = s.home;
      render(s);
    },
    read(s: UsScenario) {
      // Region changes can hide pending edits without changing the home or destination.
      for (const { state, key } of comparisonBills) {
        if (!showsComparisonBill(s, view, state)) pending.delete(key);
      }
      if (!showsState(s.home, view, "US-OK")) {
        for (const id of pending.keys()) {
          if (id.startsWith("ok") && !id.startsWith("okExemptPension-")) pending.delete(id);
        }
      }
      if (!showsState(s.home, view, "US-PA")) {
        for (const id of [
          "widowedDuringYear",
          "permanentlyDisabledUnableToWork",
          "householdIncomeLine13",
          "qualifyingRentPaid",
          "qualifyingPropertyTaxPaid",
          "landlordPaidTaxOrPilt",
          "supplementalCityResident",
        ])
          pending.delete(id);
      }
      // A removed spouse's ID may be reused when switching back to joint filing.
      for (const key of ["orWbfHours", "nmCoveredQuarters"] as const) {
        const entries = s[key];
        if (!entries) continue;
        for (const id of Object.keys(entries))
          if (!s.filingUnit.adults.some(adult => adult.id === id)) delete entries[id];
        if (!Object.keys(entries).length) delete s[key];
      }
      try {
        if (view.topic === "Dependent care") {
          if (carePending !== null || clearCareClaim) {
            // A pending split refers to the previous federal expenses.
            pending.delete("meStar5");
            meCare = undefined;
            if (carePending !== null && lastUnit) {
              carePending = {
                ...carePending,
                rows: syncCareDraftRows(lastUnit, s.filingUnit, carePending.rows),
              };
            }
            applyCareDraft(s.filingUnit, carePending ?? { rows: [], excludedBenefits: "" }, clearCareClaim);
          }
          if (dcCarePending && s.home === "US-DC") {
            const child = s.filingUnit.dependents.find(dependent => dependent.id === dcCarePending?.id);
            if (child && dcCarePending.care) child.dcChildCare = dcCarePending.care;
            else if (child) delete child.dcChildCare;
          }
        }
        // Rebuild the field bindings against the new filing unit, including changed care recipients.
        if (view.topic !== "Dependent care" || pending.size)
          applyTopicPending(view.topic, s, view, pending, tenureDefault, federalLimits, meCare, nhDp8);
      } catch (error) {
        if (error instanceof FieldError) {
          document.getElementById(`us-topic-${error.fieldId}`)?.setAttribute("aria-invalid", "true");
        }
        throw error;
      }
      pruneDcDisabilityClaimants(s);
      if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
      return s;
    },
    accept(s: UsScenario) {
      if (pending.has("tenure")) tenureDefault = !pending.get("tenure");
      pending.clear();
      billEdited = false;
      const keepUncommittedLegacy = Boolean(
        s.filingUnit.paScheduleDC &&
          carePending?.legacyPending &&
          carePending.rows.length > 0 &&
          carePending.rows.every(r => r.netExpenses.trim() === ""),
      );
      if (!keepUncommittedLegacy) carePending = null;
      dcCarePending = undefined;
      clearCareClaim = false;
      render(s);
    },
    setInvalid(invalid: boolean) {
      // Keep an invalid topic control reachable until it is corrected or its override is cleared.
      const dirty = pending.size > 0 || billEdited || carePending !== null || clearCareClaim;
      picker.disabled = level.disabled = units.disabled = destination.disabled = invalid && dirty;
    },
    render,
    get view() {
      return view;
    },
    get defaultTenure() {
      return pending.has("tenure") ? !pending.get("tenure") : tenureDefault;
    },
  };
}
