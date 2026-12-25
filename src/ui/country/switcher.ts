import { years } from "../../canada/browser.ts";
import type { UsPage } from "../../us/ui/page.ts";
import { $, qs } from "../dom.ts";
import { hideTip } from "../tooltips.ts";
import { loadUs, ReplacedError, usFile, usYear } from "./us-script.ts";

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
  clearShare();
}

function clearShare() {
  $("share-status").textContent = "";
  $("share-fallback").hidden = true;
}

/** The US script gets its own copy, so nothing it does can change a Canadian result. */
const canadaYear = (year: number) => structuredClone(years[year]);

/** `usLink` is the fragment of the US link that was opened. Only the US script can tell whether its household is valid. */
export function countrySwitcher(usLink: string | null) {
  // The page was reloaded while the US view was still on its way: see show().
  let showingUs = usLink !== null || history.state === "US";
  let page: UsPage | undefined;
  /** Counts the switches, so that a script that arrives late can't change what is on screen. */
  let visit = 0;
  let shownCanada = false;

  return {
    get showingUs() {
      return showingUs;
    },
    get visit() {
      return visit;
    },
    shareHash: () => (showingUs && page ? page.shareHash() : null),
    /** Copying shares the last finished household, so say when something else is on the page. */
    get shareNote() {
      return showingUs && page?.unfinished ? " without the unfinished entry" : "";
    },
    mount(renderCanada: () => void, suspendCanada: () => void) {
      const button = $("switch-country");
      const copy = $<HTMLButtonElement>("copy-link");
      const year = $<HTMLSelectElement>("tax-year");
      const name = $("app-name");
      const panel = $("us-view");
      const canadianName = name.textContent;
      function show() {
        hideTip();
        // A link from the other view, and what was said about it.
        clearShare();
        visit++;
        // Until the US view opens, the address still has the Canadian link. Note where a reload should go. The next
        // updateAddress, from either view, removes the note.
        try {
          if (showingUs && !page) history.replaceState("US", "");
        } catch {}
        $("canada-view").style.display = showingUs ? "none" : "";
        $("skip-salary").hidden = showingUs;
        year.hidden = showingUs;
        qs<HTMLElement>(document, 'label[for="tax-year"]').hidden = showingUs;
        panel.hidden = !showingUs;
        name.textContent = showingUs ? "US Tax Compare" : canadianName;
        button.textContent = showingUs ? "Canada view" : "US view";
        button.setAttribute("aria-label", showingUs ? "Switch to Canada view" : "Switch to US view (United States)");
        if (showingUs) {
          suspendCanada();
          $("notes").hidden = true;
          document.body.dataset.calculating = "false";
          document.title = `US Tax Compare ${usYear}`;
          if (page) page.show();
          else void openUsPage();
        } else {
          shownCanada = true;
          copy.disabled = false;
          page?.suspend();
          document.title = `${canadianName} ${year.value}`;
          renderCanada();
        }
      }

      async function openUsPage() {
        const mine = visit;
        // There is no US household to copy yet.
        copy.disabled = true;
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        panel.className = "us-waiting";
        panel.replaceChildren(status);
        status.textContent = "Loading the US view…";
        let openUs: Awaited<ReturnType<typeof loadUs>>;
        try {
          openUs = await loadUs();
        } catch (error) {
          if (mine === visit) fail(status, error instanceof ReplacedError);
          return;
        }
        if (mine !== visit) return;
        const opened = openUs(panel, { canadaYear, hideTip, updateAddress }, usLink);
        if (!opened.linkRead && !shownCanada) {
          // As with any link that can't be read, open the clean Canadian defaults. The new fragment reloads the page.
          location.replace("#s=1");
          return;
        }
        page = opened;
        panel.className = "";
        copy.disabled = false;
        page.show();
      }

      function fail(status: HTMLElement, replaced: boolean) {
        const again = document.createElement("button");
        again.type = "button";
        again.className = "linkbtn";
        if (replaced) {
          status.textContent = "This page has been updated since you opened it. Reload the page to open the US view.";
          again.textContent = "Reload the page";
          again.addEventListener("click", () => location.reload());
        } else {
          status.textContent =
            location.protocol === "file:"
              ? `The US view didn't load. Keep ${usFile} in the same folder as this page, then try again.`
              : "The US view didn't load. Check your connection and try again. If that doesn't help, reload the page.";
          again.textContent = "Try again";
          again.addEventListener("click", () => {
            // The button is about to go. Keep the keyboard in the US view.
            panel.tabIndex = -1;
            panel.addEventListener("blur", () => panel.removeAttribute("tabindex"), { once: true });
            panel.focus({ preventScroll: true });
            show();
          });
        }
        panel.append(again);
      }

      button.addEventListener("click", () => {
        showingUs = !showingUs;
        show();
      });
      show();
    },
  };
}
