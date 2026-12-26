import { closest } from "./dom.ts";

/** Moves the tab stop with the arrow keys. Both countries' charts use it. */
export function bindChartKeys(list: HTMLElement) {
  list.addEventListener("focusin", event => {
    const selected = closest(event.target, "button.code");
    if (selected)
      for (const button of list.querySelectorAll<HTMLButtonElement>("button.code"))
        button.tabIndex = button === selected ? 0 : -1;
  });
  list.addEventListener("keydown", event => {
    const buttons = [...list.querySelectorAll<HTMLButtonElement>("button.code")];
    if (!(event.target instanceof HTMLButtonElement)) return;
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const positions: Record<string, number> = {
      ArrowLeft: (index + buttons.length - 1) % buttons.length,
      ArrowRight: (index + 1) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    if (Object.hasOwn(positions, event.key)) {
      event.preventDefault();
      const button = buttons[positions[event.key]];
      if (button.closest("#history-chart")) button.scrollIntoView({ block: "nearest", inline: "nearest" });
      button.focus();
    }
  });
}
