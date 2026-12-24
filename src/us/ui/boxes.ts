/**
 * Text counts once, when the visitor leaves the box or presses Enter, never while they type. Every other action in
 * the editor finishes the open box first, so a half-typed amount can't reach the household.
 *
 * Finishing can renumber rows, refill boxes and replace the results. So a mouse press finishes the box only once its
 * click has landed on what the visitor pointed at.
 */
export function textBoxes(commitFor: (box: HTMLInputElement) => (() => void) | undefined) {
  const commits = new WeakMap<HTMLInputElement, () => void>();
  /** The box with typing that hasn't counted yet. */
  let open: HTMLInputElement | null = null;
  /** What the focused box held when the visitor arrived or last finished it. */
  let before: { box: HTMLInputElement; text: string | null } | undefined;
  /** Between mouse down and mouse up. */
  let pressed = false;
  /** The visitor has left the box with a press whose click hasn't landed yet. */
  let leaving = false;
  let tabbing = false;
  /** The box a click chose while finishing another. The rows may have moved, so a double click must stay with it. */
  let clicked: HTMLInputElement | undefined;
  /** Controls that note their target before the box finishes. See act(). */
  const aimed = new WeakSet<EventTarget>();
  let waiting: (() => void) | undefined;

  const commitOf = (el: EventTarget | null) =>
    el instanceof HTMLInputElement && (el.type === "text" || el.type === "number")
      ? (commits.get(el) ?? commitFor(el))
      : undefined;
  // A number box reports text it can't read as "".
  const textOf = (box: HTMLInputElement) => (box.validity.badInput ? null : box.value.trim());

  function finish() {
    const box = open;
    if (!box) return;
    const untouched = before?.box === box && before.text === "" && textOf(box) === "";
    const repair = waiting;
    discard();
    // Typing into an empty box and erasing it again answers nothing.
    if (untouched) repair?.();
    else commitOf(box)?.();
    if (before?.box === box) before.text = textOf(box);
  }
  function discard() {
    open = null;
    leaving = false;
    waiting = undefined;
  }
  function leave() {
    if (pressed) leaving = true;
    else finish();
  }

  const on = <K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void) =>
    window.addEventListener(type, listener, true);
  // A control can change without taking focus, for example through assistive technology.
  function onOtherControl(event: Event) {
    const { target } = event;
    if (!open || !target || target === open || aimed.has(target)) return;
    const select = target instanceof HTMLSelectElement ? target : undefined;
    const chosen = select?.value;
    finish();
    if (!select || chosen === undefined) return;
    if (select.disabled) event.stopImmediatePropagation();
    else select.value = chosen;
  }
  on("focusin", ({ target }) => {
    if (commitOf(target)) before = { box: target as HTMLInputElement, text: textOf(target as HTMLInputElement) };
  });
  on("input", event => {
    onOtherControl(event);
    if (commitOf(event.target)) open = event.target as HTMLInputElement;
  });
  on("change", event => {
    if (event.target !== open || !open) return onOtherControl(event);
    // The arrows of a number box also report a change, but the visitor is still in the box.
    if (document.activeElement !== open || open.type === "text") leave();
  });
  on("focusout", ({ target }) => {
    // Switching to another window keeps the box active, so its text is still unfinished.
    if (open && target === open && document.activeElement !== open) leave();
  });
  on("keydown", event => {
    if (leaving) finish();
    const tab = event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey;
    // Finish before Tab picks the next stop, because the result table it might pick is about to be replaced.
    if (!open || event.target !== open || event.isComposing || !(event.key === "Enter" || tab)) return;
    tabbing = tab;
    finish();
    tabbing = false;
  });
  const within = (target: EventTarget | null, selector: string) =>
    target instanceof Element ? target.closest(selector) : null;
  // A refused box locks these. If its new text is accepted, the press that left it should already work. A tap sends its
  // mouse events after it ends, to whatever is there by then, so the control has to stay in its place.
  for (const type of ["pointerdown", "pointerup"] as const)
    on(type, ({ target, pointerType }) => {
      const locked = within(target, "select:disabled, button:disabled");
      if (!open || !locked || (type === "pointerdown") !== (pointerType === "mouse")) return;
      const { top } = locked.getBoundingClientRect();
      finish();
      window.scrollBy(0, locked.getBoundingClientRect().top - top);
    });
  const strays = ({ detail, target }: MouseEvent) => detail > 1 && clicked?.isConnected && target !== clicked;
  on("mousedown", event => {
    const { button, detail, target } = event;
    if (detail < 2) clicked = undefined;
    if (strays(event)) {
      event.preventDefault();
      clicked?.select();
      return;
    }
    if (leaving) finish();
    // A list opens on mouse down, so the box has to finish before it.
    pressed = button === 0 && !within(target, "select");
  });
  on("mouseup", () => {
    pressed = false;
    // The click follows at once. A press that ends elsewhere may have none.
    if (leaving) setTimeout(() => leaving && finish());
  });
  on("dragend", () => {
    pressed = false;
    if (leaving) finish();
  });
  on("click", event => {
    if (strays(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Buttons act on the finished household. Those with a tooltip only show it.
    const button = within(event.target, "button:not([data-tip])");
    if (!open || !(button instanceof HTMLButtonElement) || aimed.has(button)) return;
    finish();
    if (!button.disabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
  window.addEventListener("click", ({ target }) => {
    // Radio buttons and checkboxes report their own change next.
    if (!leaving || within(target, "label, input:is([type=radio], [type=checkbox])")) return;
    finish();
    if (document.activeElement instanceof HTMLInputElement) clicked = document.activeElement;
  });

  return {
    /** The box being typed in. Rendering must leave its text and its row alone. */
    get open() {
      return open;
    },
    /** Tab is about to move on from the box being finished. */
    get tabbing() {
      return tabbing;
    },
    bind(box: HTMLInputElement, commit: () => void) {
      commits.set(box, commit);
    },
    /**
     * For a control on a row that finishing may renumber. `aim` notes the row and any choice made, then returns the
     * action, which runs after the box has finished.
     */
    act(control: HTMLElement, type: "click" | "change", aim: () => () => void) {
      aimed.add(control);
      control.addEventListener(type, () => {
        const action = aim();
        finish();
        action();
      });
    },
    /** Show a box's text, unless it is being typed in. */
    show(box: HTMLInputElement, text: string) {
      if (box === open || box.value === text) return;
      const selected = document.activeElement === box && box.selectionStart !== box.selectionEnd;
      box.value = text;
      if (before?.box === box) before.text = text;
      // The visitor selected the old number to replace it. A caret after the new one would join the two.
      if (selected) box.select();
    },
    finish,
    discard,
    /** Run now, or once the open box is finished. Finishing a changed box recalculates anyway. */
    whenFinished(run: () => void) {
      if (open) waiting = run;
      else queueMicrotask(run);
    },
  };
}
export type TextBoxes = ReturnType<typeof textBoxes>;
