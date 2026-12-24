/**
 * Text counts once, when the visitor leaves the box or presses Enter, never while they type. Every other action in
 * the editor finishes the open box first, so a half-typed amount can't reach the household.
 */
export function textBoxes(commitFor: (box: HTMLInputElement) => (() => void) | undefined) {
  const commits = new WeakMap<HTMLInputElement, () => void>();
  /** The box with typing that hasn't counted yet. */
  let open: HTMLInputElement | null = null;
  /** What the focused box held when the visitor arrived or last finished it. */
  let before: { box: HTMLInputElement; text: string | null } | undefined;
  // Finishing a box can move the page. Between mouse down and mouse up that would make the click miss its target.
  let pressed = false;
  let leaving = false;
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
    if (!open || target === open) return;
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
    if (open && event.target === open && !event.isComposing && (event.key === "Enter" || tab)) finish();
  });
  on("mousedown", ({ button, target }) => {
    if (leaving) finish();
    pressed = button === 0 && !(target instanceof Element && target.closest("select"));
  });
  for (const type of ["mouseup", "dragend"] as const)
    on(type, () => {
      pressed = false;
      if (leaving) finish();
    });
  on("click", ({ target }) => {
    const el = target instanceof Element ? target : null;
    // Radio buttons and checkboxes report their own change.
    if (open && target !== open && !el?.closest("label, input")) finish();
  });

  return {
    /** The box being typed in. Rendering must leave its text and its row alone. */
    get open() {
      return open;
    },
    bind(box: HTMLInputElement, commit: () => void) {
      commits.set(box, commit);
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
