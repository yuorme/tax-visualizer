/** Put an element after another, unless it is there already. Moving it would drop the focus and repeat an alert. */
export function putAfter(place: Element, el: Element) {
  if (place.nextElementSibling !== el) place.after(el);
}

/**
 * One unfinished group at a time. A group is what has to be finished together: one box, or boxes that limit each other,
 * such as a child's year-end age and age during care. While it is refused, every other control that could change the
 * household is locked, so no answer can be lost, moved or reused. Undo is always there.
 *
 * Controls name their groups in `data-group`, on themselves or around them. A control without one, such as the region
 * or topic, locks whenever something is unfinished.
 */
export function editGuard(roots: readonly HTMLElement[], undo: () => void, show: (group: string) => void) {
  const bar = document.createElement("div");
  bar.id = "us-unfinished";
  bar.innerHTML = `<p></p><button type="button" class="linkbtn" id="us-unfinished-show">Show age when cared for</button>
    <button type="button" id="us-undo" data-undo>Undo</button>`;
  const [text, showButton, undoButton] = bar.children as unknown as [HTMLElement, HTMLButtonElement, HTMLButtonElement];
  undoButton.onclick = undo;
  let open = new Set<string>();
  let locked = false;
  let reason = "";
  /** The bar follows the box in the document, so it is the next stop of the Tab key. */
  let place: () => HTMLElement | undefined = () => undefined;

  const groupsOf = (el: Element) => el.closest<HTMLElement>("[data-group]")?.dataset.group?.split(" ") ?? [];
  const isOpen = (el: Element) => groupsOf(el).some(group => open.has(group));

  /** Runs after every redraw, because it can bring new controls. */
  function sweep() {
    for (const root of roots)
      for (const el of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
        "input, select, button:not(.info)",
      )) {
        if (bar.contains(el)) continue;
        if (locked && !isOpen(el)) {
          if (el.disabled) continue;
          el.disabled = true;
          el.dataset.locked = "";
          el.title = reason;
        } else if ("locked" in el.dataset) {
          el.disabled = false;
          delete el.dataset.locked;
          el.removeAttribute("title");
        }
      }
    follow();
  }
  /** Keep the bar with its box, or outside a section that has been closed around it. */
  function follow() {
    const at = text.textContent ? place() : undefined;
    if (at) putAfter(at, bar);
  }

  return {
    /** Something is refused, so nothing else may change the household. */
    get locked() {
      return locked;
    },
    /** The page says that something is unfinished, locked or not. */
    get noted() {
      return bar.isConnected;
    },
    sweep,
    follow,
    /** Everything unlocks. Call it before drawing the accepted household. */
    release() {
      open = new Set();
      locked = false;
      text.textContent = "";
      bar.remove();
      sweep();
    },
    /** These controls are what is unfinished. Returns their groups, which stay open. */
    unfinished(controls: readonly Element[]) {
      open = new Set(controls.flatMap(groupsOf));
      return [...open];
    },
    hold(options: {
      name: string;
      value?: string;
      lastEntry?: string;
      lock: boolean;
      canUndo: boolean;
      /** The group of an age during care on another card, which the visitor can open from here. */
      elsewhere?: string;
      place: () => HTMLElement | undefined;
    }) {
      const { name, value, lastEntry, elsewhere } = options;
      const use = lastEntry
        ? ` The last amount you entered was ${lastEntry}.`
        : value === undefined
          ? ""
          : value
            ? ` The totals still use ${value}.`
            : " The totals still leave it blank.";
      text.textContent = `${name} isn’t finished.${use}${options.lock ? " Finish or undo it to change anything else." : ""}`;
      reason = `Finish or undo ${name} first`;
      locked = options.lock;
      ({ place } = options);
      showButton.hidden = !elsewhere;
      showButton.onclick = () => show(elsewhere ?? "");
      undoButton.hidden = !options.canUndo;
      undoButton.setAttribute("aria-label", `Undo ${name}`);
      sweep();
    },
  };
}
