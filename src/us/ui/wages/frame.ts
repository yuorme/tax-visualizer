import { $, qs } from "../../../ui/dom.ts";
import { field, maxDependents, numberField } from "./fields.ts";
import css from "./wages.css" with { type: "text" };

function info(name: string, text: string) {
  return `<button type="button" class="info" aria-label="${name}" data-tip="${text}">i</button>`;
}

export function frame(root: HTMLElement) {
  root.innerHTML = `<style>${css}</style>
    <div class="workspace us-workspace">
      <section class="results us-results" aria-label="Live comparison">
        <div class="result-tools">
          <fieldset class="seg comparison-view" aria-label="Results view">
            <button type="button" id="us-by-region" aria-pressed="true">By region</button>
            <button type="button" id="us-all" aria-pressed="false">All 51</button>
            <button type="button" id="us-canada" aria-pressed="false">California &amp; Canada</button>
          </fieldset>
          <span id="us-year"></span>
        </div>
        <section id="us-pair" aria-labelledby="us-pair-title" hidden></section>
        <div id="us-states">
          <div class="chart-heading lbl-row"><h2>Estimated yearly tax</h2>
            ${info("About yearly totals", "US dollars for one full year living and working in each state. Includes income, employee payroll, sales, property and gasoline taxes, less refundable credits. Figures are rounded separately. Each comparison uses the same household and spending.")}
          </div>
          <div class="us-pin">
            <div class="benchmarks">
              <div><label class="benchmark-label" for="us-home">Home state</label>
                <select class="prov-select" id="us-home" name="home" form="us-form"></select>
                <small class="sr-only" id="us-origin-home"></small>
                <div id="us-estimate" role="status"></div>
              </div>
              <div><label class="benchmark-label" for="us-destination">Compare with</label>
                <select class="prov-select" id="us-destination"></select>
                <div id="us-comparison" role="status"></div>
              </div>
            </div>
            <div class="us-summary">
              <strong id="us-difference" role="status"></strong>
              <span id="us-shared-home" hidden></span>
              <button class="linkbtn" id="us-open-answers" type="button" aria-haspopup="dialog" hidden></button>
            </div>
            <section id="us-region-chart" aria-label="State chart"></section>
          </div>
          <dialog id="us-answer-dialog" aria-labelledby="us-answer-title">
            <form method="dialog"><button type="submit" class="linkbtn">Close</button></form>
            <h3 id="us-answer-title">Your answers</h3>
            <ul id="us-answers"></ul>
          </dialog>
          <div id="us-detail"><section id="us-table" aria-labelledby="us-breakdown-title">
            <h3 id="us-breakdown-title">Tax breakdown</h3>
            <div id="us-ledger"></div>
          </section></div>
          <dialog id="us-breakdown-dialog" aria-labelledby="us-breakdown-title">
            <form method="dialog"><button type="submit" class="linkbtn">Close</button></form>
          </dialog>
        </div>
      </section>
      <section class="control us-control" aria-label="Edit household">
        <div class="scenario-head"><div class="lbl-row"><h2>Your household</h2>
          ${info("About your household", "Estimates assume one covered private-sector job per earner. We estimate state income tax paid before refundable credits, as with ordinary withholding. Arkansas uses tax after credits. In DC, enter your actual payment to change it. Your household is saved on this device. Unfinished entries stay in this tab until you close it or open another household.")}
        </div><span id="us-example" class="saved-tag" hidden>Example</span></div>
        <form id="us-form" novalidate>
          <div class="people" id="us-people" role="group" aria-label="Household members"></div>
          <div id="us-adults"></div>
          <div class="us-pair">${field(
            "filing",
            "Filing status",
            `<select CONTROL>
            <option value="single">Single</option><option value="head-of-household">Head of household</option>
            <option value="married-filing-jointly">Married filing jointly</option></select>`,
          )}
            ${numberField("count", "Dependents", maxDependents)}
          </div>
        </form>
        <section id="us-topics" aria-label="Household details"></section>
      </section>
    </div>`;
}

export function resultViews(root: HTMLElement, expand: (all: boolean) => void) {
  const pane = qs<HTMLElement>(root, ".us-results");
  const pinned = qs<HTMLElement>(pane, ".us-pin");
  const dialog = $<HTMLDialogElement>("us-breakdown-dialog");
  $("us-open-answers").onclick = () => $<HTMLDialogElement>("us-answer-dialog").showModal();
  $("us-breakdown").onclick = () => {
    dialog.append($("us-table"));
    dialog.showModal();
  };
  dialog.onclose = () => $("us-detail").append($("us-table"));
  const tabs = [$("us-by-region"), $("us-all"), $("us-canada")];
  function show(tab: HTMLElement) {
    const pair = tab.id === "us-canada";
    const all = tab.id === "us-all";
    for (const button of tabs) button.setAttribute("aria-pressed", String(tab === button));
    $("us-pair").hidden = !pair;
    $("us-states").hidden = pair;
    pane.classList.toggle("us-expanded", pair || all);
    expand(all);
  }
  for (const tab of tabs) tab.onclick = () => show(tab);
  const phone = matchMedia("(max-width: 859px)");
  // Leave room above focused fields for the part of the results that stays in view.
  const measure = () => {
    const height = pinned.offsetHeight;
    pane.style.setProperty("--us-offset", `${pinned.offsetTop - 2}px`);
    document.documentElement.style.setProperty("--us-pin", `${height + 22}px`);
  };
  // A software keyboard can shorten the visual viewport without changing CSS media queries.
  const fit = () => pane.classList.toggle("us-short", (window.visualViewport?.height ?? innerHeight) <= 460);
  window.visualViewport?.addEventListener("resize", fit);
  fit();
  const observer = new ResizeObserver(measure);
  observer.observe(pane);
  observer.observe(pinned);
  qs(root, ".us-control").addEventListener("focusin", () => {
    if (phone.matches && $("us-all").getAttribute("aria-pressed") === "true") {
      const active = document.activeElement;
      if (!active) return;
      const top = active.getBoundingClientRect().top;
      show(tabs[0]);
      window.scrollBy(0, active.getBoundingClientRect().top - top);
    }
  });
}
