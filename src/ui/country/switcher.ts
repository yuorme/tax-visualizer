import regions from "virtual:us/regions";
import { changeHome, type UsScenario } from "../../us/contracts/household.ts";
import { jurisdictionSchema } from "../../us/contracts/values.ts";
import { $, must, qs } from "../dom.ts";
import { hideTip } from "../tooltips.ts";
import { jurisdictionNames } from "./jurisdiction-names.ts";
import { defaultUsScenario, restoreUsScenario, usScenarioHash } from "./us-scenario.ts";

function savedUsDraft() {
  try {
    const saved = localStorage.getItem("taxcmp-us");
    if (saved) return restoreUsScenario(JSON.parse(saved));
  } catch {}
  return defaultUsScenario();
}

// A resize or worker reply may render between a pasted fragment and its hashchange event.
let lastWrittenHash = location.hash;
export function updateAddress(hash: string) {
  if (location.hash !== lastWrittenHash) {
    const pending = new URLSearchParams(location.hash.slice(1));
    const leavingUs = new URLSearchParams(lastWrittenHash.slice(1)).get("country") === "US";
    if (leavingUs || pending.has("s") || pending.has("country")) return;
  }
  try {
    history.replaceState(null, "", hash);
    lastWrittenHash = location.hash;
  } catch {}
  $("share-status").textContent = "";
  $("share-fallback").hidden = true;
}

export function countrySwitcher(linkedUs: UsScenario | null) {
  let showingUs = linkedUs !== null;
  let draft = linkedUs;
  const usPanel = $("us-view");

  function renderUs(scenario: UsScenario) {
    if (!usPanel.hasChildNodes()) {
      usPanel.innerHTML = `<h2>Wage household <button type="button" class="info" aria-label="About US tax estimates"
        data-tip="Tax estimates are not yet available.">i</button></h2>
        <label for="us-home">Home jurisdiction</label> <select id="us-home" class="year-select"></select>
        <p id="us-region"></p>`;
      const select = $<HTMLSelectElement>("us-home");
      for (const code of jurisdictionSchema.options) select.add(new Option(jurisdictionNames[code], code));
      select.addEventListener("change", () => {
        if (!draft) return;
        draft = changeHome(draft, jurisdictionSchema.parse(select.value));
        renderUs(draft);
      });
    }
    $<HTMLSelectElement>("us-home").value = scenario.home;
    const [region] = must(
      Object.entries(regions).find(([, codes]) => codes.some(code => code === scenario.home)),
      `region for ${scenario.home}`,
    );
    const name = region
      .split("-")
      .map(word => word[0].toUpperCase() + word.slice(1))
      .join(" ");
    $("us-region").textContent = `${name} · ${scenario.year} · USD`;
    try {
      localStorage.setItem("taxcmp-us", JSON.stringify(scenario));
    } catch {}
    updateAddress(usScenarioHash(scenario));
  }

  return {
    get showingUs() {
      return showingUs;
    },
    shareHash: () => (showingUs && draft ? usScenarioHash(draft) : null),
    mount(renderCanada: () => void, suspendCanada: () => void) {
      const button = $("switch-country");
      const year = $<HTMLSelectElement>("tax-year");
      const name = $("app-name");
      const canadianName = name.textContent;
      function show() {
        hideTip();
        $("canada-view").style.display = showingUs ? "none" : "";
        $("skip-salary").hidden = showingUs;
        year.hidden = showingUs;
        qs<HTMLElement>(document, 'label[for="tax-year"]').hidden = showingUs;
        usPanel.hidden = !showingUs;
        name.textContent = showingUs ? "US Tax Compare" : canadianName;
        button.textContent = showingUs ? "Canada view" : "US view";
        button.setAttribute("aria-label", showingUs ? "Switch to Canada view" : "Switch to US view (United States)");
        if (showingUs) {
          suspendCanada();
          $("notes").hidden = true;
          document.body.dataset.calculating = "false";
          draft ??= savedUsDraft();
          document.title = `US Tax Compare ${draft.year}`;
          renderUs(draft);
        } else {
          document.title = `${canadianName} ${year.value}`;
          renderCanada();
        }
      }
      button.addEventListener("click", () => {
        showingUs = !showingUs;
        show();
      });
      show();
    },
  };
}
