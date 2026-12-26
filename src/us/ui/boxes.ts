/** Longer than any browser waits between the end of a tap and its click. */
const tapDelay = 500;

/**
 * When the visitor's edits count. Three rules hold for every control of the editor:
 *
 * 1. Text counts when the visitor leaves its box or presses Enter. Finishing a box records that box only. An amount can
 *    also count at a pause in the typing (`tryTyped`), but only if the household accepts it.
 * 2. What the visitor presses is found before anything is rebuilt. Rows keep their elements when they are renumbered
 *    (see the topic editor), so the action stays with the person or bill that was pressed.
 * 3. One event writes at most once, after all of its handlers have run.
 *
 * Finishing can renumber rows and replace the results, so a mouse press finishes the box it left only once its click
 * has landed. A list is the exception, because it opens on mouse down. A reply that would redraw the page waits for the
 * press or the tap to land too.
 *
 * Finishing can also lock the control that is being pressed. Whatever that press did to it is taken back.
 *
 * Dragging a slider isn't a press in this sense. It has no click to wait for, and the totals follow it as it moves.
 */
export function textBoxes(
  root: HTMLElement,
  editors: readonly HTMLElement[],
  commitFor: (box: HTMLInputElement) => (() => void) | undefined,
) {
  const commits = new WeakMap<HTMLInputElement, () => void>();
  /** What each box held when the visitor arrived or last finished it. */
  const arrived = new WeakMap<HTMLInputElement, string | null>();
  /** What the page last wanted each box to show, even if the visitor was typing in it. */
  const shown = new WeakMap<HTMLInputElement, string>();
  /** The box being typed in. */
  let open: HTMLInputElement | null = null;
  /** The box that the current mouse press left. It counts once the click has landed. */
  let left: HTMLInputElement | null = null;
  /** From mouse down to mouse up. */
  let pressing = false;
  /** From the first finger down until the tap's click. */
  let touching = false;
  let tapping = 0;
  /** This press has finished a box to unlock its control. The write waits, because its click may change more. */
  let unlocking = false;
  let unlockedNumber: HTMLInputElement | undefined;
  /** The control of the last press, where it was, and how far its arrow moved its number. */
  let pressed: { control?: HTMLElement; top: number; from: number; step: number; detail: number } | undefined;
  let landing = 0;
  let counting = false;
  /** The event whose handlers are running, and the write that waits for them. */
  let current: Event | undefined;
  let write: (() => void) | undefined;
  let landed: (() => void)[] = [];

  const commitOf = (el: EventTarget | null) =>
    el instanceof HTMLInputElement && (el.type === "text" || el.type === "number")
      ? (commits.get(el) ?? commitFor(el))
      : undefined;
  // A number box reports text it can't read as "".
  const textOf = (box: HTMLInputElement) => (box.validity.badInput ? null : box.value.trim());
  const within = (target: EventTarget | null, selector: string) =>
    target instanceof Element ? target.closest<HTMLElement>(selector) : null;
  /** Clicks on these are followed by a change or submit event, which does the work. */
  const reportsNext = (target: EventTarget | null) =>
    !!within(target, "label, input:is([type=radio], [type=checkbox]), form button[type=submit]");
  const isSlider = (target: EventTarget | null) => target instanceof HTMLInputElement && target.type === "range";
  const isLocked = (el: Element) => !el.isConnected || el.matches(":disabled");

  function count(box: HTMLInputElement | null) {
    if (!box?.isConnected) return;
    // Typing into an empty box and erasing it again answers nothing.
    const untouched = arrived.get(box) === "" && textOf(box) === "";
    counting = true;
    try {
      if (!untouched) commitOf(box)?.();
    } finally {
      counting = false;
    }
    arrived.set(box, textOf(box));
  }
  function finishLeft() {
    const box = left;
    left = null;
    count(box);
    // Its person may have gone with a lower number of dependents, or the lock may have closed it.
    if (open && isLocked(open)) {
      takeBack(open);
      open = null;
    }
  }
  /** Show what the household holds instead of what the visitor entered. */
  function takeBack(box: HTMLInputElement) {
    box.value = shown.get(box) ?? arrived.get(box) ?? "";
    arrived.set(box, textOf(box));
  }
  function finish() {
    finishLeft();
    const box = open;
    open = null;
    count(box);
  }
  function leave() {
    // A box that loses the focus because its row was removed wasn't left by the visitor. Its text goes with the row.
    if (!open || counting) return;
    if (!pressing) return finish();
    finishLeft();
    left = open;
    open = null;
  }
  /** Finish without moving the control under the pointer, so that a second click reaches it too. */
  function finishUnder(control: HTMLElement | undefined, run = finish) {
    if (!open && !left) return;
    const top = control?.getBoundingClientRect().top ?? 0;
    run();
    if (control?.getClientRects().length) window.scrollBy(0, control.getBoundingClientRect().top - top);
  }

  // The write waits for the event to reach the window again. An event that was stopped on its way can't hold it back.
  const running = () => !!current && current.eventPhase !== Event.NONE;
  function writeNow() {
    const run = write;
    write = undefined;
    run?.();
  }
  function begin(event: Event) {
    if (running() || !event.bubbles || !(event.target instanceof Node) || !root.contains(event.target)) return;
    if (!unlocking) writeNow();
    current = event;
  }
  function end(event: Event) {
    if (event !== current) return;
    current = undefined;
    if (!unlocking) writeNow();
  }
  function stop(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    end(event);
  }

  const on = <K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void) =>
    window.addEventListener(type, listener, true);
  on("focusin", ({ target }) => {
    // Coming back from another window isn't a new visit.
    if (target !== open && commitOf(target))
      arrived.set(target as HTMLInputElement, textOf(target as HTMLInputElement));
  });
  on("input", event => {
    const { target } = event;
    if (!commitOf(target)) {
      // Lists and checkboxes report a change next. A form that is applied as a whole takes the others' text at once.
      if (!(target instanceof HTMLInputElement) || /^(checkbox|radio)$/.test(target.type) || !controlAt(target)) return;
      return finishUnder(target);
    }
    const box = target as HTMLInputElement;
    if (!pressing) finishLeft();
    // A box can change without taking the focus, for example through assistive technology.
    if (open !== box) leave();
    if (isLocked(box)) return takeBack(box);
    if (left === box) left = null;
    open = box;
    if (pressing && pressed?.control === box) pressed.step = box.valueAsNumber - pressed.from;
  });
  on("change", event => {
    const { target } = event;
    // Rebuilding a form takes its box off the page, which reports a change that the visitor didn't make.
    if (counting) return event.stopImmediatePropagation();
    begin(event);
    if (commitOf(target)) {
      // The arrows of a number box also report a change, but the visitor is still in the box.
      if (target === open && (document.activeElement !== open || open?.type === "text")) leave();
      return;
    }
    unlocking = false;
    if (!open && !left) return;
    const list = target instanceof HTMLSelectElement ? target : undefined;
    const check = target instanceof HTMLInputElement && /^(checkbox|radio)$/.test(target.type) ? target : undefined;
    const control = list ?? check;
    const chosen = list ? list.value : check?.checked;
    finishUnder(control);
    if (!control || chosen === undefined) return;
    // The person or option may have gone, or the control may be locked. Then the page shows the household as it is.
    const offered = !list || Array.from(list.options).some(option => option.value === chosen);
    if (!control.isConnected || control.disabled || !offered) return stop(event);
    if (list) list.value = String(chosen);
    if (check) check.checked = chosen === true;
  });
  on("submit", event => {
    begin(event);
    unlocking = false;
    finish();
    if (isLocked(event.submitter ?? (event.target as HTMLFormElement))) stop(event);
  });
  on("focusout", ({ target }) => {
    // Switching to another window keeps the box active, so its text is still unfinished.
    if (open && target === open && document.activeElement !== open) leave();
  });
  on("keydown", event => {
    if (left) release();
    const tab = event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey;
    // Finish before Tab picks the next stop, because the result table it might pick is about to be replaced.
    if (!open || event.target !== open || event.isComposing || !(event.key === "Enter" || tab)) return;
    const { id } = open;
    finish();
    // Its row may have moved. Tab goes on from the box's place on the page.
    if (tab && document.activeElement?.id !== id) document.getElementById(id)?.focus({ preventScroll: true });
  });

  function release() {
    clearTimeout(landing);
    pressing = false;
    if (left) finishUnder(pressed?.control, finishLeft);
    flush();
    settle();
  }
  function flush() {
    unlocking = false;
    writeNow();
  }
  /** The click of a press that ended follows at once, before the timer. A press that ends elsewhere may have none. */
  function lift() {
    clearTimeout(landing);
    landing = window.setTimeout(release);
  }
  const busy = () => pressing || !!left || touching;
  /** Let the waiting replies draw once nothing is being pressed or tapped. */
  function settle() {
    if (busy()) return;
    root.style.paddingTop = "";
    root.style.translate = "";
    const waiting = landed;
    landed = [];
    for (const run of waiting) run();
  }
  function touched() {
    clearTimeout(tapping);
    touching = false;
    flush();
    settle();
  }
  // The browser sends a tap's click after the finger lifts, to whatever is there by then.
  on("touchstart", ({ target }) => {
    clearTimeout(tapping);
    touching = !isSlider(target);
  });
  on("touchend", ({ touches }) => {
    clearTimeout(tapping);
    // A scroll or a long press may have no click.
    if (!touches.length) tapping = window.setTimeout(touched, tapDelay);
  });
  // The browser cancels the pointer when a touch becomes a scroll.
  on("touchcancel", touched);
  on("pointercancel", touched);
  // A refused box locks these. If its new text is accepted, the press that left it should already work. A tap sends its
  // mouse events after it ends, to whatever is there by then, so the control has to stay in its place.
  for (const type of ["pointerdown", "pointerup"] as const)
    on(type, event => {
      const { target, pointerType } = event;
      if (type === "pointerdown") unlockedNumber = undefined;
      // A locked control under the mouse sends no mouse up.
      if (type === "pointerup" && pointerType === "mouse" && busy()) lift();
      const pressedOn = within(target, "select, button, input, label");
      const locked = pressedOn instanceof HTMLLabelElement ? pressedOn.control : pressedOn;
      if (!locked?.matches(":disabled") || (type === "pointerdown") !== (pointerType === "mouse")) return;
      if (!open && !left) return;
      const top = topOf(locked);
      unlocking = true;
      finishUnder(locked);
      if (isLocked(locked)) flush();
      else if (type === "pointerup" && !touching) lift();
      // The reason above it is gone. At the top of the page only this keeps the control under the pointer.
      root.style.paddingTop = `${Math.max(0, top - topOf(locked))}px`;
      // At the bottom of a short page there may be no more room to scroll in the other direction.
      const shift = top - topOf(locked);
      if (shift) root.style.translate = `0 ${shift}px`;
      if (locked instanceof HTMLInputElement && locked.type === "number" && !locked.disabled) unlockedNumber = locked;
    });
  const controlAt = (target: EventTarget | null) => {
    const el = within(target, "input, select, button, summary, label");
    const control = el instanceof HTMLLabelElement ? el.control : el;
    return control && editors.some(editor => editor.contains(control)) ? control : undefined;
  };
  const topOf = (control?: HTMLElement | null) => control?.getBoundingClientRect().top ?? 0;
  /** The page moved between the clicks of a double click. The rest of them still belong to the control pressed first. */
  const strayed = ({ detail, target }: MouseEvent) =>
    detail > 1 &&
    !!pressed &&
    (controlAt(target) !== pressed.control || Math.abs(topOf(pressed.control) - pressed.top) > 1);
  on("mousedown", event => {
    clearTimeout(landing);
    if (left) release();
    if (strayed(event)) {
      event.preventDefault();
      const control = pressed?.control;
      if (control instanceof HTMLInputElement && control.isConnected && commitOf(control)) {
        control.focus({ preventScroll: true });
        control.select();
      }
      return;
    }
    const control = controlAt(event.target);
    // The first press on a locked number finishes the preceding edit. Chromium can also step the now
    // enabled spinner on that same press if the box hasn't moved, depending on the viewport.
    if (control && control === unlockedNumber) {
      unlockedNumber = undefined;
      event.preventDefault();
      control.focus({ preventScroll: true });
    }
    const from = control instanceof HTMLInputElement ? control.valueAsNumber : Number.NaN;
    pressed = { control, top: topOf(control), from, step: 0, detail: event.detail };
    const list = within(event.target, "select");
    pressing = event.button === 0 && !list && !isSlider(event.target);
    if (!list) return;
    flush();
    if (!open) return;
    finishUnder(list);
    if (!list.isConnected || (list as HTMLSelectElement).disabled) event.preventDefault();
  });
  on("mouseup", () => {
    pressing = false;
    lift();
  });
  // These end a press without a mouse up.
  for (const type of ["dragend", "contextmenu"] as const) on(type, release);
  on("click", event => {
    if (strayed(event)) {
      stop(event);
      const { control, step } = pressed ?? {};
      // An arrow or checkbox moves once more. A button has already done its work, such as removing its row.
      if (!(control instanceof HTMLInputElement) || !control.isConnected) return;
      if (!commitOf(control)) control.click();
      // If this press reached the spinner and the page moved after input, the browser already took this step.
      else if (step && pressed?.detail !== event.detail) {
        const to = control.valueAsNumber + step;
        control.valueAsNumber = Math.max(Number(control.min), control.max ? Math.min(Number(control.max), to) : to);
        control.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return;
    }
    begin(event);
    if (!reportsNext(event.target)) unlocking = false;
    // Undo takes back what was typed, so it may not count first.
    if (within(event.target, "[data-undo]")) {
      open = left = null;
      return;
    }
    // A bar both shows a tooltip and changes the comparison. Only info buttons act without changing anything.
    const button = within(event.target, "button:not(.info)");
    if (!(button instanceof HTMLButtonElement) || (button.form && button.type === "submit")) return;
    finishUnder(button);
    if (button.disabled || !button.isConnected) stop(event);
  });
  window.addEventListener("click", event => {
    const next = reportsNext(event.target);
    if (left && !next) finishUnder(pressed?.control, finishLeft);
    end(event);
    if (!touching) return;
    clearTimeout(tapping);
    if (next) tapping = window.setTimeout(touched);
    else touched();
  });
  window.addEventListener("change", end);
  window.addEventListener("submit", end);

  return {
    /** The visitor is typing in this box, or its press hasn't landed. Rendering must leave its text and row alone. */
    holds: (box: Element | null) => !!box && (box === open || box === left),
    bind(box: HTMLInputElement, commit: () => void) {
      commits.set(box, commit);
    },
    /** What leaving the box would do. */
    commit(box: HTMLInputElement) {
      commitOf(box)?.();
    },
    /** Show a box's text, unless it is being typed in. */
    show(box: HTMLInputElement, text: string) {
      shown.set(box, text);
      if (box === open || box === left || box.value === text) return;
      const active = document.activeElement === box;
      const replacing = active && (box.value === "" || box.selectionStart !== box.selectionEnd);
      box.value = text;
      if (active) arrived.set(box, text);
      // The visitor is about to type over the old number or into an empty box. A caret after the new number would join
      // the two.
      if (replacing) box.select();
    },
    discard() {
      open = left = null;
    },
    /** The box being typed in, if its text has changed since the visitor arrived. */
    typed() {
      const box = open ?? left;
      return box?.isConnected && arrived.get(box) !== textOf(box) ? box : undefined;
    },
    /** The text so far counts, although the visitor is still in the box. `commit` says whether it was accepted. */
    tryTyped(commit: (box: HTMLInputElement) => boolean) {
      const box = open;
      if (!box?.isConnected || busy() || counting || running()) return;
      counting = true;
      try {
        if (commit(box)) arrived.set(box, textOf(box));
      } finally {
        counting = false;
      }
    },
    /** Put back text that was being typed before the page was reloaded. It still counts only once it is left. */
    retype(box: HTMLInputElement, text: string) {
      box.focus({ preventScroll: true });
      // Leaving it always finishes it, even if it is empty again.
      arrived.set(box, null);
      box.value = text;
      open = box;
    },
    /** Write once, after the handlers of the current event. */
    afterEvent(run: () => void) {
      if (running() || unlocking) write = run;
      else run();
    },
    /** The page is being left, so nothing more can follow. */
    flush,
    /** Resolves once no mouse press is under way, because rebuilding the page would move what it is on. */
    landed: () =>
      new Promise<void>(resolve => {
        if (busy()) landed.push(resolve);
        else resolve();
      }),
  };
}
export type TextBoxes = ReturnType<typeof textBoxes>;
