import regions from "virtual:us/regions";
import workerSource from "virtual:us/worker";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { changeHome, parseScenario, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { regionChart, regionLabel, regionOf } from "../regions/chart.ts";
import { topicEditor } from "../topics/editor.ts";
import type { EstimateRequest, TopicEstimate } from "../topics/estimate.ts";
import { type Region, viewSchema } from "../topics/view.ts";
import { type WageDraft, wageHash, wholeDollarScenario } from "./draft.ts";
import { field, input, maxDependents, numberField, readFilingUnit, showPeople, wageDollars } from "./fields.ts";
import { showEstimate } from "./result.ts";
import css from "./wages.css" with { type: "text" };

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

export function wageEditor(root: HTMLElement, commit: (draft: WageDraft, hash: string) => void) {
  root.innerHTML = `<style>${css}</style><div class="us-workspace">
    <section class="us-card" id="us-region-chart" aria-labelledby="us-chart-title"></section>
    <section class="us-card"><div class="lbl-row"><h2>Wage household</h2>
    ${info("About US tax estimates", "Estimates assume full-year residence and work in your home jurisdiction and one covered private-sector job per earner.")}</div>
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
  const topics = topicEditor($("us-topics"), update);
  const chart = regionChart($("us-region-chart"), region => {
    topics.view.region = region;
    update();
  });
  let base: UsScenario;
  let defaults: Set<string>;
  let generation = 0;
  const retired = new Set<string>();
  let editing: HTMLInputElement | undefined;

  // History state belongs to this tab and entry. It survives a reload without
  // putting invalid text or a partially validated household in a shared URL.
  function remember() {
    try {
      const draft = { scenario: parseScenario(base), defaults: [...defaults], view: topics.view };
      wageHash(draft);
      history.replaceState({ usWorking: draft, hash: location.hash }, "");
    } catch {}
  }

  function recover(draft: WageDraft): WageDraft {
    try {
      const { usWorking, hash } = history.state ?? {};
      if (usWorking && hash === location.hash) {
        const recovered = {
          scenario: parseScenario(usWorking.scenario),
          defaults: usWorking.defaults,
          view: viewSchema.parse(usWorking.view),
        };
        wageHash(recovered);
        return recovered;
      }
    } catch {}
    return draft;
  }

  async function calculate(scenario: UsScenario, region: Region, current: number) {
    results.textContent = "Calculating…";
    chart.clear("Calculating…");
    try {
      const { destination } = topics.view;
      const comparison = $("us-comparison");
      comparison.replaceChildren();
      const answer = await calculator.calculate({ scenario, destination, chartMembers: regions[region] });
      if (answer && current === generation) {
        chart.render(answer.chart, scenario.home, destination);
        if (!editing) topics.render(scenario, answer);
        showEstimate(results, answer.home, jurisdictionNames[scenario.home], answer.sources);
        if (destination) {
          showEstimate(comparison, answer.destination, jurisdictionNames[destination], answer.sources);
          const heading = document.createElement("h2");
          heading.textContent = jurisdictionNames[destination];
          comparison.prepend(heading);
        }
      }
    } catch {
      if (current === generation) {
        results.textContent = "The estimate could not be calculated for this household.";
        chart.clear(results.textContent);
      }
    }
  }

  // Topic edits advance the working household even when another control
  // prevents publishing it. Only a successful read below updates the link.
  function update(edited?: UsScenario) {
    const care = topics.view.topic === "Dependent care";
    // Only the independent draft replaces browser form restoration on Back.
    form.autocomplete = care ? "on" : "off";
    const current = ++generation;
    try {
      if (edited) base = edited;
      const selectedHome = jurisdictionSchema.parse(home.value);
      if (base.home !== selectedHome) {
        base = changeHome(base, selectedHome);
        delete topics.view.region;
      }
      if (care) topics.sync(base);
      const homeRegion = regionOf(base.home);
      const selectedRegion = topics.view.region ?? homeRegion;
      chart.select(selectedRegion, base.year);
      $("us-region").textContent = `${regionLabel(homeRegion)} · ${base.year} · USD`;
      $("us-result-home").textContent = jurisdictionNames[base.home];
      showPeople(base.filingUnit, defaults);
      const controls = form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]");
      errorMessage.remove();
      for (const el of root.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute("aria-invalid");
      for (const control of controls) {
        const origin = $(`us-origin-${control.name}`);
        control.setAttribute("aria-describedby", origin.id);
        origin.textContent = control.value === "" ? "" : defaults.has(control.name) ? "Default" : "User-entered";
      }
      const { unit, invalid } = readFilingUnit(base.filingUnit, care ? undefined : { retired });
      let scenario: UsScenario;
      if (care) {
        // A rejected care row must leave the previous filing unit in place for the next read.
        scenario = topics.read({ ...structuredClone(base), filingUnit: unit });
      } else {
        // Save completed wage edits independently of rejected topic text.
        if (JSON.stringify(unit) !== JSON.stringify(base.filingUnit)) base = { ...base, filingUnit: unit };
        topics.sync(base);
        scenario = topics.read(structuredClone(base));
        if (invalid) {
          base = scenario;
          topics.render(scenario);
          throw invalid;
        }
      }
      const seeded = Array.from(controls, el => el.name).filter(key => defaults.has(key));
      if (topics.defaultTenure) seeded.push("tenure");
      const view = topics.view;
      const hasView =
        view.region || view.destination || view.topic !== "Household" || view.units !== "us" || view.advanced.length;
      const draft = { scenario, defaults: seeded, ...(hasView && { view: structuredClone(view) }) };
      const hash = wageHash(draft);
      base = scenario;
      commit(draft, hash);
      topics.setInvalid(false);
      topics.accept(scenario);
      copy.disabled = false;
      void calculate(scenario, selectedRegion, current);
    } catch (error) {
      if (!care) remember();
      calculator.cancel();
      topics.setInvalid(true);
      $("us-comparison").replaceChildren();
      copy.disabled = true;
      $("share-fallback").hidden = true;
      $("share-status").textContent = "";
      const invalid = root.querySelector<HTMLInputElement>('[aria-invalid="true"]');
      errorMessage.textContent = error instanceof Error ? error.message : "Check the household entries.";
      if (invalid) {
        invalid.after(errorMessage);
        invalid.setAttribute("aria-describedby", errorMessage.id);
      } else form.append(errorMessage);
      results.textContent = "Complete the household entries to see your estimate.";
      chart.clear(results.textContent);
    }
  }

  // Text is owned by its control until completion. A programmatic view
  // switch can happen without blur, so finish against the outgoing bindings
  // before a select or radio handler rebuilds them.
  function finish() {
    editing?.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const isCareMemberAge = (el: EventTarget | null): el is HTMLInputElement => {
    if (!(el instanceof HTMLInputElement)) return false;
    const carePersons = base?.filingUnit.dependentCare?.persons;
    if (!carePersons?.length) return false;
    if (el.name.startsWith("dependent-age-")) {
      const idx = Number(el.name.slice("dependent-age-".length)) - 1;
      const id = base.filingUnit.dependents[idx]?.id;
      return id !== undefined && carePersons.some(p => p.personId === id);
    }
    if (el.name.startsWith("age-")) {
      const idx = Number(el.name.slice("age-".length)) - 1;
      const id = base.filingUnit.adults[idx]?.id;
      return id !== undefined && carePersons.some(p => p.personId === id);
    }
    return false;
  };
  function isEntry(el: EventTarget | null): el is HTMLInputElement {
    if (topics.view.topic === "Dependent care") return isCareMemberAge(el);
    return (
      el instanceof HTMLInputElement &&
      (el.type === "text" || el.type === "number") &&
      (el.form === form || el.id.startsWith("us-topic-"))
    );
  }
  root.addEventListener(
    "input",
    event => {
      if (editing && editing !== event.target) finish();
      if (isEntry(event.target)) editing = event.target;
    },
    true,
  );
  root.addEventListener(
    "change",
    event => {
      if (editing === event.target) editing = undefined;
      else if (editing) finish();
    },
    true,
  );
  root.addEventListener("focusout", event => {
    if (event.target === editing) finish();
  });
  root.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.target === editing && !event.isComposing) {
      event.preventDefault();
      finish();
    }
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    finish();
  });
  form.addEventListener("input", event => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || isEntry(el)) return;
    defaults.delete(el.name);
    update();
  });
  form.addEventListener("change", event => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement)) return;
    if (el.hasAttribute("data-money") && el.validity.valid && Number.isSafeInteger(wageDollars(el.value)))
      el.value = wageDollars(el.value).toLocaleString("en-US");
    if (!isEntry(el)) return;
    defaults.delete(el.name);
    update();
  });

  return {
    restore(draft: WageDraft) {
      editing = undefined;
      retired.clear();
      draft = recover(draft);
      base = wholeDollarScenario(draft.scenario);
      defaults = new Set(draft.defaults);
      topics.restore(draft.view, defaults.has("tenure"));
      home.value = base.home;
      $<HTMLSelectElement>("us-filing").value = base.filingUnit.filingStatus;
      input("count").value = String(base.filingUnit.dependents.length);
      $("us-adults").replaceChildren();
      $("us-dependents").replaceChildren();
      update();
    },
    suspend() {
      generation++;
      calculator.cancel();
      copy.disabled = false;
    },
  };
}
