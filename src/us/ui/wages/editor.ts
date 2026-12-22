import regions from "virtual:us/regions";
import workerSource from "virtual:us/worker";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $ } from "../../../ui/dom.ts";
import { changeHome, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { regionChart, regionLabel, regionOf } from "../regions/chart.ts";
import { topicEditor } from "../topics/editor.ts";
import type { EstimateRequest, TopicEstimate } from "../topics/estimate.ts";
import type { Region } from "../topics/view.ts";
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
  let dirtyAgeEl: HTMLInputElement | null = null;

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
        topics.render(scenario, answer);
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
    const current = ++generation;
    if (edited) base = edited;
    const selectedHome = jurisdictionSchema.parse(home.value);
    if (base.home !== selectedHome) {
      base = changeHome(base, selectedHome);
      delete topics.view.region;
    }
    topics.sync(base);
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
    try {
      const scenario = structuredClone(base);
      scenario.filingUnit = readFilingUnit(scenario.filingUnit);
      topics.read(scenario);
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
  const commitAgeInput = (el: HTMLInputElement) => {
    dirtyAgeEl = null;
    defaults.delete(el.name);
    update();
  };

  form.addEventListener("submit", e => {
    e.preventDefault();
    if (dirtyAgeEl && document.activeElement === dirtyAgeEl) commitAgeInput(dirtyAgeEl);
  });
  form.addEventListener("input", event => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return;
    // Defer year-end age commits for care members to change/blur so multi-digit typing (e.g. 12 -> 13) keeps compatible care ages.
    if (isCareMemberAge(el)) {
      dirtyAgeEl = el;
      return;
    }
    defaults.delete(el.name);
    update();
  });
  form.addEventListener("change", event => {
    const el = event.target;
    if (el instanceof HTMLInputElement && (el === dirtyAgeEl || isCareMemberAge(el))) {
      commitAgeInput(el);
      return;
    }
    if (
      el instanceof HTMLInputElement &&
      el.hasAttribute("data-money") &&
      el.validity.valid &&
      Number.isSafeInteger(wageDollars(el.value))
    )
      el.value = wageDollars(el.value).toLocaleString("en-US");
  });
  form.addEventListener("focusout", event => {
    const el = event.target;
    if (el instanceof HTMLInputElement && el === dirtyAgeEl) commitAgeInput(el);
  });

  return {
    restore(draft: WageDraft) {
      dirtyAgeEl = null;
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
