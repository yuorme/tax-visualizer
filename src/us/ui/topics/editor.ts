import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, qs } from "../../../ui/dom.ts";
import type { UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import type { TopicEstimate } from "./estimate.ts";
import { fieldsFor, type TopicField } from "./fields.ts";
import css from "./topics.css" with { type: "text" };
import { type TopicView, topicNames, viewSchema } from "./view.ts";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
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
  let typing = "";
  let lastScenario: UsScenario;
  let lastEstimate: TopicEstimate | undefined;
  const pending = new Map<string, string>();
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
        pending.set(f.id, "");
        typing = "";
        update();
      } else {
        level.value = "Advanced";
        level.dispatchEvent(new Event("change"));
        $(id).focus();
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
            if (!pending.size && lastScenario) render(lastScenario, lastEstimate);
          });
        }
      };
    }
    return row;
  }

  function render(s: UsScenario, estimate?: TopicEstimate) {
    lastScenario = s;
    lastEstimate = estimate;
    picker.value = view.topic;
    units.value = view.units;
    destination.value = view.destination ?? "";
    const advanced = view.advanced.includes(view.topic);
    level.value = advanced ? "Advanced" : "Basic";
    $("us-units-label").hidden = view.topic !== "Driving";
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
      typing = "";
      lastHome = undefined;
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
      // Rebuild the field bindings against the new filing unit, including any newly added or removed earners.
      const fields = fieldsFor(view.topic, s, view, undefined, tenureDefault);
      for (const field of fields) {
        const text = pending.get(field.id);
        if (text === undefined) continue;
        // Switching tenure can hide an owner field while its invalid entry is still pending.
        if (s.tenure === "renter" && ["annualPropertyBill", "relief", "annualMortgageInterest"].includes(field.id))
          continue;
        if (field.id === "relief" && s.homeOverrides?.annualPropertyBill === undefined) continue;
        try {
          field.set?.(text);
        } catch (error) {
          document.getElementById(`us-topic-${field.id}`)?.setAttribute("aria-invalid", "true");
          throw error;
        }
      }
      if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
      return s;
    },
    accept(s: UsScenario) {
      if (pending.has("tenure")) tenureDefault = !pending.get("tenure");
      pending.clear();
      render(s);
    },
    setInvalid(invalid: boolean) {
      // Keep an invalid topic control reachable until it is corrected or its override is cleared.
      picker.disabled = level.disabled = units.disabled = destination.disabled = invalid && pending.size > 0;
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
