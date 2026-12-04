import regions from "virtual:us/regions";
import workerSource from "virtual:us/worker";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, must } from "../../../ui/dom.ts";
import { changeHome, type UsScenario } from "../../contracts/household.ts";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { type WageDraft, wageHash, wholeDollarScenario } from "./draft.ts";
import type { WageEstimate } from "./estimate.ts";
import { field, input, maxDependents, numberField, readFilingUnit, showPeople } from "./fields.ts";
import { showEstimate } from "./result.ts";
import css from "./wages.css" with { type: "text" };

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

export function wageEditor(root: HTMLElement, commit: (draft: WageDraft, hash: string) => void) {
  root.innerHTML = `<style>${css}</style><div class="us-workspace">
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
    <div id="us-dependents"></div></form></section>
    <section class="us-card us-result" aria-label="Home jurisdiction estimate">
      <p id="us-region"></p><h2 id="us-result-home"></h2>
      <div id="us-estimate" role="status"></div></section></div>`;
  const form = $<HTMLFormElement>("us-form");
  const errorMessage = document.createElement("p");
  errorMessage.id = "us-form-error";
  errorMessage.setAttribute("role", "alert");
  const home = $<HTMLSelectElement>("us-home");
  for (const code of jurisdictionSchema.options) home.add(new Option(jurisdictionNames[code], code));
  const results = $("us-estimate");
  const copy = $<HTMLButtonElement>("copy-link");
  const calculator = new CalculationClient<UsScenario, WageEstimate>(workerSource);
  let base: UsScenario;
  let defaults: Set<string>;
  let generation = 0;

  async function calculate(scenario: UsScenario, current: number) {
    results.textContent = "Calculating…";
    try {
      const answer = await calculator.calculate(scenario);
      if (answer && current === generation) showEstimate(results, answer, jurisdictionNames[scenario.home]);
    } catch {
      if (current === generation) results.textContent = "The estimate could not be calculated for this household.";
    }
  }

  function update() {
    const current = ++generation;
    base = changeHome(base, jurisdictionSchema.parse(home.value));
    const [region] = must(
      Object.entries(regions).find(([, codes]) => codes.some(code => code === base.home)),
      "US region",
    );
    $("us-region").textContent = `${region
      .split("-")
      .map(word => word[0].toUpperCase() + word.slice(1))
      .join(" ")} · ${base.year} · USD`;
    $("us-result-home").textContent = jurisdictionNames[base.home];
    showPeople(base.filingUnit, defaults);
    const controls = form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]");
    errorMessage.remove();
    for (const control of controls) {
      control.removeAttribute("aria-invalid");
      const origin = $(`us-origin-${control.name}`);
      control.setAttribute("aria-describedby", origin.id);
      origin.textContent = control.value === "" ? "" : defaults.has(control.name) ? "Default" : "User-entered";
    }
    try {
      const scenario = { ...base, filingUnit: readFilingUnit(base.filingUnit) };
      const draft = { scenario, defaults: Array.from(controls, el => el.name).filter(key => defaults.has(key)) };
      const hash = wageHash(draft);
      base = scenario;
      commit(draft, hash);
      copy.disabled = false;
      void calculate(scenario, current);
    } catch (error) {
      calculator.cancel();
      copy.disabled = true;
      $("share-fallback").hidden = true;
      $("share-status").textContent = "";
      const invalid = form.querySelector<HTMLInputElement>('[aria-invalid="true"]');
      errorMessage.textContent = error instanceof Error ? error.message : "Check the household entries.";
      if (invalid) {
        invalid.after(errorMessage);
        invalid.setAttribute("aria-describedby", errorMessage.id);
      } else form.append(errorMessage);
      results.textContent = "Complete the household entries to see your estimate.";
    }
  }

  form.addEventListener("submit", e => e.preventDefault());
  form.addEventListener("input", event => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return;
    defaults.delete(el.name);
    update();
  });
  form.addEventListener("change", event => {
    const el = event.target;
    if (
      el instanceof HTMLInputElement &&
      el.hasAttribute("data-money") &&
      el.validity.valid &&
      Number.isSafeInteger(Math.round(el.valueAsNumber))
    )
      el.value = String(Math.round(el.valueAsNumber));
  });

  return {
    restore(draft: WageDraft) {
      base = wholeDollarScenario(draft.scenario);
      defaults = new Set(draft.defaults);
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
