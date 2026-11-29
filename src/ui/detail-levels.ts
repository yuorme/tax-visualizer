// Basic/Advanced detail levels for the input panels, and the phone chart's expand button.
//
// Each tab panel with a mode bar shows Basic or Advanced. Fields marked data-level="advanced" are hidden in Basic by
// CSS only, so the app's own `hidden` attributes keep meaning "doesn't apply here". The level is a view preference,
// not part of the scenario: it lives in this browser's storage, never in the shared link. A value that changes the
// result is never hidden silently: in Basic, a panel lists the advanced inputs still in use, its tab carries a mark,
// and on page load (including a shared link) a panel with advanced inputs in use opens in Advanced.

type Level = "basic" | "advanced";
const KEY = "ptc-detail-levels";

function loadPrefs(): Record<string, Level> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function savePrefs(prefs: Record<string, Level>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage can be unavailable (private windows); the level then resets on reload, which is harmless.
  }
}

/** True when the app itself hides `el` (not applicable), as opposed to the Basic level hiding it. */
function notApplicable(el: Element, panel: Element) {
  for (let n: Element | null = el; n && n !== panel; n = n.parentElement) {
    if (n.hasAttribute("hidden")) return true;
    if (n.classList.contains("manual-only") && n.closest(".portfolio-view")) return true;
  }
  return false;
}

function labelOf(el: HTMLElement): string {
  const labelled = (el as HTMLInputElement).labels?.[0]?.textContent;
  const text =
    labelled ||
    el.getAttribute("aria-label") ||
    el.closest(".field")?.querySelector(".lbl")?.textContent ||
    el.closest("fieldset")?.getAttribute("aria-label") ||
    el.id;
  return text.replace(/\s+/g, " ").trim();
}

function isSet(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) {
    if (el.type === "range") return false; // mirrors a text box
    if (el.type === "checkbox") return el.checked !== el.defaultChecked;
    const reset = el.closest(".field")?.querySelector<HTMLElement>('.linkbtn[id$="-reset"]');
    if (reset) return !reset.hidden; // the app shows Reset only when the value differs from its default
    const raw = el.value.replace(/[$,\s%]/g, "");
    if (raw === "") return false;
    const n = Number(raw);
    return Number.isNaN(n) || n !== 0;
  }
  if (el instanceof HTMLSelectElement) return el.value !== (el.dataset.default ?? el.options[0]?.value ?? "");
  return false;
}

/** The advanced inputs of `panel` that currently differ from their defaults and apply to the result. */
export function advancedInUse(panel: HTMLElement): string[] {
  const found = new Set<string>();
  for (const zone of panel.querySelectorAll<HTMLElement>('[data-level="advanced"]')) {
    if (notApplicable(zone, panel)) continue;
    for (const el of zone.querySelectorAll<HTMLElement>("input, select")) {
      if (!notApplicable(el, panel) && isSet(el)) found.add(labelOf(el));
    }
    for (const seg of zone.querySelectorAll<HTMLElement>("fieldset.seg")) {
      const def = seg.querySelector<HTMLElement>("[data-default]");
      if (def && def.getAttribute("aria-pressed") !== "true" && !notApplicable(seg, panel)) found.add(labelOf(seg));
    }
  }
  return [...found];
}

export function detailLevels() {
  const prefs = loadPrefs();
  const panels = [...document.querySelectorAll<HTMLElement>(".tab-panel[data-mode]")];
  const tabOf = (panel: HTMLElement) => panel.id.replace(/^panel-/, "");

  const apply = (panel: HTMLElement, level: Level) => {
    panel.dataset.mode = level;
    for (const b of panel.querySelectorAll<HTMLElement>(".mode-seg [data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === level));
  };

  const refresh = () => {
    for (const panel of panels) {
      const tab = tabOf(panel);
      const inUse = advancedInUse(panel);
      const hiding = panel.dataset.mode === "basic" && inUse.length > 0;
      const note = panel.querySelector<HTMLElement>(`[data-adv-note-for="${tab}"]`);
      if (note) {
        note.hidden = !hiding;
        if (hiding) {
          note.innerHTML = "";
          note.append(`Also counted (Advanced): ${inUse.join(", ")}. `);
          const show = document.createElement("button");
          show.type = "button";
          show.className = "linkbtn adv-show";
          show.dataset.mode = "advanced";
          show.textContent = "Show";
          note.append(show);
        }
      }
      const button = document.getElementById(`tab-${tab}`);
      if (button) {
        button.classList.toggle("adv-hidden", hiding);
        let mark = button.querySelector<HTMLElement>(".adv-mark");
        if (!mark) {
          mark = document.createElement("span");
          mark.className = "adv-mark";
          button.append(mark);
        }
        mark.textContent = hiding ? " (includes advanced settings)" : "";
      }
    }
  };

  for (const panel of panels) {
    panel.addEventListener("click", e => {
      const b = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-mode]") : null;
      if (!b || b === panel || (b.dataset.mode !== "basic" && b.dataset.mode !== "advanced")) return;
      const level = b.dataset.mode;
      apply(panel, level);
      prefs[tabOf(panel)] = level;
      savePrefs(prefs);
      refresh();
    });
  }

  // Re-check after the app has handled each edit and redrawn.
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      refresh();
    }, 0);
  };
  for (const type of ["input", "change", "click"]) document.addEventListener(type, later);
  new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ["data-calculating"] });

  // First view: the stored level, but Advanced wherever the scenario (a shared link, say) uses advanced inputs.
  setTimeout(() => {
    for (const panel of panels) {
      const stored = prefs[tabOf(panel)] ?? "basic";
      apply(panel, advancedInUse(panel).length ? "advanced" : stored);
    }
    refresh();
  }, 0);

  // Phone chart: compact and pinned while editing; "Legend & options" opens the full chart in place.
  const pane = document.getElementById("results-pane");
  const expand = document.getElementById("chart-expand");
  expand?.addEventListener("click", () => {
    const open = pane?.classList.toggle("expanded") ?? false;
    expand.setAttribute("aria-expanded", String(open));
    expand.textContent = open ? "Compact chart" : "Legend & options";
  });
}
