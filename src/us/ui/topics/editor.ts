import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import type { UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import {
  applyCareDrafts,
  type CareDraftRow,
  careDraftsFromScenario,
  carePersonLabel,
  carePersonOptions,
  isOtherSentinel,
  maxCarePersons,
  memberById,
  nextCarePerson,
  syncCareDraftRows,
  uniqueCarePersonId,
} from "./care.ts";
import type { TopicEstimate } from "./estimate.ts";
import { applyTopicPending, FieldError, fieldsFor, type TopicField } from "./fields.ts";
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
  let lastUnit: UsScenario["filingUnit"] | undefined;
  let typing = "";
  let lastScenario: UsScenario;
  let lastEstimate: TopicEstimate | undefined;
  const pending = new Map<string, string>();
  let carePending: CareDraftRow[] | null = null;
  let clearCareClaim = false;
  const container = $("us-topic-fields");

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
    action.setAttribute("aria-label", `${action.textContent} ${f.label.toLowerCase()}`);
    action.onclick = () => {
      if (editable) {
        for (const target of f.clearGroup ?? [f.id]) pending.set(target, "");
        typing = "";
        update();
      } else {
        openAdvancedAndFocus(id);
      }
    };
    row.append(action);
    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
      control.oninput = () => {
        pending.set(f.id, control.value.trim());
        typing = f.id;
        update();
      };
      control.onblur = () => {
        if (typing === f.id) {
          typing = "";
          queueMicrotask(() => {
            if (!pending.size && carePending === null && lastScenario) render(lastScenario, lastEstimate);
          });
        }
      };
    }
    return row;
  }

  function currentCareRows(s: UsScenario): CareDraftRow[] {
    return carePending ? carePending.map(row => ({ ...row })) : careDraftsFromScenario(s.filingUnit);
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
      const rows = currentCareRows(lastScenario);
      rows.splice(index, 1);
      carePending = rows;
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
      const rows = currentCareRows(lastScenario);
      const row = rows[index];
      if (!row) return;
      const chosen = personSelect.value;
      if (isOtherSentinel(chosen)) {
        const used = new Set(rows.filter((_, j) => j !== index).map(r => r.personId));
        row.personId = uniqueCarePersonId(lastScenario.filingUnit, used);
      } else {
        row.personId = chosen;
        const member = memberById(lastScenario.filingUnit, chosen);
        if (member) row.ageAtCare = String(member.member.age);
      }
      carePending = rows;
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
    ageInput.oninput = () => {
      const rows = currentCareRows(lastScenario);
      const row = rows[index];
      if (!row) return;
      row.ageAtCare = ageInput.value.trim();
      carePending = rows;
      clearCareClaim = false;
      typing = `care-age-${n}`;
      update();
    };
    ageInput.onblur = () => {
      if (typing === `care-age-${n}`) {
        typing = "";
        queueMicrotask(() => {
          if (!pending.size && carePending === null && lastScenario) render(lastScenario, lastEstimate);
        });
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
        "Annual work-related care payments for this person, net of reimbursements and any excluded employer dependent care benefits.",
      ),
    );
    const expInput = node("input");
    expInput.id = `us-topic-care-expenses-${n}`;
    expInput.type = "text";
    expInput.inputMode = "decimal";
    expInput.autocomplete = "off";
    expInput.setAttribute("aria-describedby", origin.id);
    expInput.oninput = () => {
      const rows = currentCareRows(lastScenario);
      const row = rows[index];
      if (!row) return;
      row.netExpenses = expInput.value.trim();
      carePending = rows;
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
      const rows = currentCareRows(lastScenario);
      const row = rows[index];
      if (!row) return;
      row.incapableOfSelfCare = checkInput.checked;
      carePending = rows;
      clearCareClaim = false;
      typing = "";
      update();
    };
    checkRow.append(
      checkLabel,
      infoButton(
        `About care person ${n} incapable of self-care`,
        "Check if this person was physically or mentally incapable of self-care (required for a spouse on a joint return or a dependent age 13 or older).",
      ),
    );

    card.append(legend, head, personWrap, grid, checkRow);
    return card;
  }

  function renderCare(s: UsScenario, advanced: boolean) {
    const rows = carePending ?? careDraftsFromScenario(s.filingUnit);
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
      if (rows.length === 0) {
        const row = node("div");
        row.className = "us-topic-row";
        const caption = node("div");
        caption.className = "us-label";
        const label = node("span", "Dependent care");
        const origin = node("small", "Default");
        origin.className = "us-origin";
        origin.id = "us-topic-dependentCare-origin";
        caption.append(
          label,
          infoButton(
            "About dependent care",
            "Work-related care expenses for qualifying children under 13 or a spouse or dependent incapable of self-care (Form 2441). Switch Level to Advanced to add care persons.",
          ),
          origin,
        );
        const value = node("span", "None");
        value.id = "us-topic-dependentCare";
        value.setAttribute("aria-describedby", origin.id);
        row.append(caption, value);
        wrapper.append(row);
        return;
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
            "Work-related care payments entered for Form 2441. Click Show to edit or remove this care person in Advanced.",
          ),
          origin,
        );
        const dollars = Number(entry.netExpenses);
        const formatted = Number.isFinite(dollars)
          ? `$${Math.round(dollars).toLocaleString("en-US")}/year`
          : entry.netExpenses;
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
          "Enter each qualifying person's age during care and annual work-related net care expenses (after reimbursements and any excluded employer dependent care benefits). Adding a care person attests dependency or custodial-parent rules, residence, TIN and provider eligibility under Form 2441.",
        ),
        origin,
      );
      header.append(caption);

      const list = node("div");
      list.id = "us-care-list";

      const actions = node("div");
      actions.className = "us-care-actions";
      const add = node("button", "Add care person");
      add.type = "button";
      add.id = "us-topic-care-add";
      add.className = "linkbtn";
      add.onclick = () => {
        const next = currentCareRows(lastScenario);
        if (next.length >= maxCarePersons) return;
        const added = nextCarePerson(lastScenario.filingUnit, next);
        next.push(added);
        carePending = next;
        clearCareClaim = false;
        typing = "";
        render(lastScenario, lastEstimate);
        update();
        const focusId =
          added.ageAtCare === "" ? `us-topic-care-age-${next.length}` : `us-topic-care-expenses-${next.length}`;
        document.getElementById(focusId)?.focus();
      };
      const clearAll = node("button", "Clear dependent care");
      clearAll.type = "button";
      clearAll.id = "us-topic-care-clear";
      clearAll.className = "linkbtn";
      clearAll.onclick = () => {
        carePending = [];
        clearCareClaim = true;
        typing = "";
        render(lastScenario, lastEstimate);
        update();
      };
      actions.append(add, clearAll);
      wrapper.append(header, list, actions);
      container.append(wrapper);
    }

    const origin = $("us-topic-dependentCare-origin");
    origin.textContent = rows.length > 0 || s.filingUnit.dependentCare ? "User-entered" : "Default";
    const list = $("us-care-list");
    while (list.children.length > rows.length) list.lastElementChild?.remove();
    while (list.children.length < rows.length) list.append(createCareCard(list.children.length));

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
    });

    $<HTMLButtonElement>("us-topic-care-add").disabled = rows.length >= maxCarePersons;
    $<HTMLButtonElement>("us-topic-care-clear").hidden = rows.length === 0 && !s.filingUnit.dependentCare;
  }

  function render(s: UsScenario, estimate?: TopicEstimate) {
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
      return;
    }
    if (container.firstElementChild instanceof HTMLElement && container.firstElementChild.dataset.careMode) {
      container.replaceChildren();
    }
    const fields = fieldsFor(view.topic, s, view, estimate, tenureDefault);
    // Keep focused inputs mounted when another field appears, e.g. relief after the first digit of a bill.
    const rows = new Map(Array.from(container.children, row => [(row as HTMLElement).dataset.binding, row]));
    const bindings = fields.map(f => {
      const editable = !!f.set && (advanced || !!f.alwaysEditable);
      const key = JSON.stringify([f.id, f.label, editable, f.choices]);
      const row = rows.get(key) ?? createRow(f, editable);
      (row as HTMLElement).dataset.binding = key;
      rows.delete(key);
      return { f, row };
    });
    for (const row of rows.values()) row.remove();
    bindings.forEach(({ f, row }, i) => {
      if (container.children[i] !== row) container.insertBefore(row, container.children[i] ?? null);
      const el = $(`us-topic-${f.id}`);
      const tip = qs<HTMLButtonElement>(row, ".info");
      tip.hidden = !f.hint;
      tip.dataset.tip = f.hint ?? "";
      const origin = $(`${el.id}-origin`);
      el.setAttribute("aria-describedby", origin.id);
      origin.textContent = f.id === "gallons" ? "Calculated" : f.entered ? "User-entered" : "Default";
      qs<HTMLButtonElement>(row, ".linkbtn").hidden = !f.entered || !f.set;
      if (el instanceof HTMLSelectElement) {
        el.options[0].text = f.entered || !f.effective ? "Use default" : `Default · ${f.effective}`;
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
      carePending = null;
      clearCareClaim = false;
      typing = "";
      lastHome = undefined;
      lastUnit = undefined;
    },
    setHome(s: UsScenario) {
      if (lastHome === s.home) return;
      if (lastHome) {
        for (const id of [
          "annualPropertyBill",
          "relief",
          "combinedSalesPercent",
          "countyEffectivePercentOfGross",
          "cityEffectivePercentOfGross",
          "paCityIncomeTaxPercentOfGross",
        ])
          pending.delete(id);
        typing = "";
      }
      if (view.destination === s.home) view.destination = lastHome;
      for (const option of destination.options) option.disabled = option.value === s.home;
      lastHome = s.home;
      render(s);
    },
    read(s: UsScenario) {
      try {
        if (view.topic === "Dependent care") {
          if (carePending !== null || clearCareClaim) {
            if (carePending !== null && lastUnit) {
              carePending = syncCareDraftRows(lastUnit, s.filingUnit, carePending);
            }
            applyCareDrafts(s.filingUnit, carePending ?? [], clearCareClaim);
          }
        } else {
          // Rebuild the field bindings against the new filing unit, including any newly added or removed earners.
          applyTopicPending(view.topic, s, view, pending, tenureDefault);
        }
      } catch (error) {
        if (error instanceof FieldError) {
          document.getElementById(`us-topic-${error.fieldId}`)?.setAttribute("aria-invalid", "true");
        }
        throw error;
      }
      if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
      return s;
    },
    accept(s: UsScenario) {
      if (pending.has("tenure")) tenureDefault = !pending.get("tenure");
      pending.clear();
      carePending = null;
      clearCareClaim = false;
      render(s);
    },
    setInvalid(invalid: boolean) {
      // Keep an invalid topic control reachable until it is corrected or its override is cleared.
      const dirty = pending.size > 0 || carePending !== null || clearCareClaim;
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
