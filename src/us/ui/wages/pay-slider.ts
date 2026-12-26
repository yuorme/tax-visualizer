// Where the slider ends and how far one arrow key moves it. The box takes any amount, so neither limits the pay.
const end = 250_000;
const step = 1_000;
/** Safari allows 100 changes of the address in 30 seconds, and every amount that counts makes one. */
const between = 300;

export function paySlider(n: number) {
  return `<div class="us-slider"><span aria-hidden="true">$0</span>
    <input type="range" id="us-slider-${n}" min="0" max="${end}" step="${step}"
      aria-label="${n === 1 ? "Your" : "Spouse’s"} pay slider">
    <span aria-hidden="true">$${end / 1000}k</span></div>`;
}

/** Put the slider at the amount in its box. An amount past the end leaves it there. */
export function placeSlider(box: HTMLInputElement, amount: number) {
  const slider = document.getElementById(box.id.replace("wages", "slider")) as HTMLInputElement;
  slider.dataset.group = box.dataset.group;
  slider.value = String(amount);
  slider.style.setProperty("--at", String(Math.min(amount, end) / end));
  slider.setAttribute(
    "aria-valuetext",
    `$${amount.toLocaleString("en-US")}${amount > end ? ", past the end of the slider" : ""}`,
  );
}

/**
 * Moving a slider writes its box at once. `count` runs while it moves and when it stops. A finger that lands on a slider
 * to scroll the page may move it before the browser can tell, so `putBack` gets the box with the amount it had.
 */
export function paySliders(root: HTMLElement, count: () => void, putBack: (box: HTMLInputElement) => void) {
  let timer = 0;
  let last = 0;
  // Invariant: the box, slider, link and total always describe the same pay once committed.
  // Keep one pending amount per person during a drag. A later move can replace only that person's amount.
  const moved = new Set<HTMLInputElement>();
  let pressed: { box: HTMLInputElement; text: string } | undefined;
  const boxOf = (target: EventTarget | null) =>
    target instanceof HTMLInputElement && target.type === "range"
      ? (document.getElementById(target.id.replace("slider", "wages")) as HTMLInputElement)
      : undefined;
  function stop() {
    clearTimeout(timer);
    timer = 0;
  }
  function countSoon(least: number) {
    timer ||= window.setTimeout(
      () => {
        timer = 0;
        last = Date.now();
        count();
      },
      Math.max(least, last + between - Date.now()),
    );
  }
  root.addEventListener("input", ({ target }) => {
    const box = boxOf(target);
    if (!box) return;
    const amount = (target as HTMLInputElement).valueAsNumber;
    box.value = amount.toLocaleString("en-US");
    placeSlider(box, amount);
    moved.add(box);
    countSoon(between / 2);
  });
  root.addEventListener("pointerdown", ({ target }) => {
    const box = boxOf(target);
    pressed = box && { box, text: box.value };
  });
  window.addEventListener("pointerup", () => {
    pressed = undefined;
  });
  window.addEventListener("pointercancel", () => {
    if (!pressed) return;
    const { box, text } = pressed;
    pressed = undefined;
    moved.delete(box);
    if (!moved.size) stop();
    if (!box.isConnected || box.value === text) return;
    box.value = text;
    putBack(box);
  });
  return {
    /** A slider has written an amount that doesn't count yet. */
    get moving() {
      return moved.size > 0;
    },
    take() {
      stop();
      const boxes = [...moved].filter(box => box.isConnected);
      moved.clear();
      return boxes;
    },
  };
}
