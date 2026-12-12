import type { UsScenario } from "../../us/contracts/household.ts";
import { pairView } from "../../us/ui/pair/view.ts";
import { linkedDraft, savedDraft, wageHash } from "../../us/ui/wages/draft.ts";
import { wageEditor } from "../../us/ui/wages/editor.ts";
import { $, qs } from "../dom.ts";
import { hideTip } from "../tooltips.ts";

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
  let draft = linkedUs ? linkedDraft(linkedUs, location.hash) : null;
  const usPanel = $("us-view");
  let editor: ReturnType<typeof wageEditor> | undefined;
  let pair: ReturnType<typeof pairView> | undefined;

  return {
    get showingUs() {
      return showingUs;
    },
    shareHash: () => (showingUs && draft ? wageHash(draft) : null),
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
          draft ??= savedDraft();
          document.title = `US Tax Compare ${draft.scenario.year}`;
          editor ??= wageEditor(usPanel, (edited, hash) => {
            draft = edited;
            try {
              localStorage.setItem("taxcmp-us", JSON.stringify(edited));
            } catch {}
            updateAddress(hash);
            pair?.update(edited.scenario);
          });
          if (!pair) {
            // P12: the California–province card follows the editor's committed household.
            const card = document.createElement("section");
            card.className = "us-card";
            card.id = "us-pair";
            card.setAttribute("aria-labelledby", "us-pair-title");
            qs(usPanel, ".us-workspace").append(card);
            pair = pairView(card);
            // The editor commits only valid households; after its own handlers run, an error means none was.
            for (const type of ["input", "change", "focusout"])
              usPanel.addEventListener(type, event => {
                if (!card.contains(event.target as Node) && document.getElementById("us-form-error")?.isConnected)
                  pair?.stale();
              });
          }
          editor.restore(draft);
        } else {
          editor?.suspend();
          pair?.suspend();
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
