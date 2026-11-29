// Basic/Advanced detail levels for the input panels, and the phone chart's expand button.
//
// Each tab panel with a mode bar shows Basic or Advanced. Fields marked data-level="advanced" are hidden in Basic by
// CSS only, so the app's own `hidden` attributes keep meaning "doesn't apply here". The level is a view preference,
// not part of the scenario: it lives in this browser's storage, never in the shared link. A value that changes the
// result is never hidden silently: in Basic, a panel names the advanced settings in the scenario (for every adult),
// its tab carries a mark, and on page load (including a shared link) a panel with such settings opens in Advanced.

type Level = "basic" | "advanced";
const KEY = "ptc-detail-levels";

/** One advanced value in the scenario: what to call it, the field to focus, and whose it is (null: household). */
export type AdvancedSetting = { label: string; id: string; person: number | null };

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

export function detailLevels(settings: () => Record<string, AdvancedSetting[]>, activePerson: () => number) {
  const prefs = loadPrefs();
  const panels = [...document.querySelectorAll<HTMLElement>(".tab-panel[data-mode]")];
  const tabOf = (panel: HTMLElement) => panel.id.replace(/^panel-/, "");

  const apply = (panel: HTMLElement, level: Level) => {
    panel.dataset.mode = level;
    for (const b of panel.querySelectorAll<HTMLElement>(".mode-seg [data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === level));
  };

  const refresh = () => {
    const all = settings();
    for (const panel of panels) {
      const tab = tabOf(panel);
      const inUse = all[tab] ?? [];
      const hiding = panel.dataset.mode === "basic" && inUse.length > 0;
      const note = panel.querySelector<HTMLElement>(`[data-adv-note-for="${tab}"]`);
      if (note) {
        note.hidden = !hiding;
        if (hiding) {
          note.innerHTML = "";
          note.append(`Set in Advanced: ${inUse.map(s => s.label).join(", ")}. `);
          const show = document.createElement("button");
          show.type = "button";
          show.className = "linkbtn adv-show";
          show.dataset.mode = "advanced";
          // Focus the first setting the selected adult can see; otherwise the Advanced button.
          show.dataset.focus = inUse.find(s => s.id && (s.person === null || s.person === activePerson()))?.id ?? "";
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
        mark.textContent = hiding ? " (has advanced settings)" : "";
      }
    }
  };

  for (const panel of panels) {
    panel.addEventListener("click", e => {
      const b = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-mode]") : null;
      if (!b || b === panel || (b.dataset.mode !== "basic" && b.dataset.mode !== "advanced")) return;
      const level = b.dataset.mode;
      const focusId = b.dataset.focus;
      const fromNote = b.classList.contains("adv-show");
      apply(panel, level);
      prefs[tabOf(panel)] = level;
      savePrefs(prefs);
      refresh();
      if (fromNote) {
        // The note disappears; keep the keyboard where the reader was heading.
        const field = focusId ? document.getElementById(focusId) : null;
        const target = field?.getClientRects().length
          ? field.matches("input, select, button")
            ? field
            : field.querySelector<HTMLElement>("input, select, button")
          : null;
        (target ?? panel.querySelector<HTMLElement>('.mode-seg [data-mode="advanced"]'))?.focus();
      }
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

  // First view: the stored level, but Advanced wherever the scenario (a shared link, say) has advanced settings.
  setTimeout(() => {
    const all = settings();
    for (const panel of panels) {
      const stored = prefs[tabOf(panel)] ?? "basic";
      apply(panel, all[tabOf(panel)]?.length ? "advanced" : stored);
    }
    refresh();
  }, 0);

  // Phone chart: compact and pinned while editing; "Legend & options" opens the full chart in place (still pinned,
  // scrolling inside itself), and closing it returns focus to the same button.
  const pane = document.getElementById("results-pane");
  // Scroll padding follows the pinned pane's real height (zoom, larger text, expanded state).
  if (pane)
    new ResizeObserver(() => {
      const pinned = getComputedStyle(pane).position === "sticky" && innerWidth < 960;
      document.documentElement.style.setProperty("--pin-height", `${pinned ? pane.offsetHeight + 12 : 0}px`);
    }).observe(pane);
  const expand = document.getElementById("chart-expand");
  expand?.addEventListener("click", () => {
    const open = pane?.classList.toggle("expanded") ?? false;
    expand.setAttribute("aria-expanded", String(open));
    expand.textContent = open ? "Compact chart" : "Legend & options";
    expand.focus();
  });
}
