import { chartTips } from "./chart.ts";
import { $, closest } from "./dom.ts";

// Tooltips: hover with a mouse, focus with the keyboard, or tap on touch.
const tip = $("tip");
let tipFor: HTMLElement | null = null;
let tipAnchorBounds: DOMRect;
let tipPageScroll = [0, 0]; // document scroll offsets when the tip opened
function showTip(btn: HTMLElement) {
  if (document.body.dataset.calculating === "true") return;
  if (tipFor && tipFor !== btn) tipFor.removeAttribute("aria-describedby");
  const seg = chartTips.get(btn);
  if (seg) tip.innerHTML = seg;
  else tip.textContent = btn.dataset.tip ?? "";
  tip.hidden = false;
  tipFor = btn;
  for (const x of document.querySelectorAll(".stack i.hot, .ben.hot")) x.classList.remove("hot");
  if (seg) btn.classList.add("hot");
  btn.setAttribute("aria-describedby", "tip");
  const b = btn.getBoundingClientRect(),
    w = tip.offsetWidth,
    h = tip.offsetHeight;
  tipAnchorBounds = b;
  tipPageScroll = [scrollX, scrollY];
  const left = Math.max(12, Math.min(b.left + b.width / 2 - w / 2, innerWidth - w - 12));
  // Chart segments: show above the segment so the province labels stay visible; info icons: below
  let top = seg ? b.top - h - 8 : b.bottom + 8;
  if (seg && top < 8) top = b.bottom + 8;
  if (!seg && top + h > innerHeight - 8) top = Math.max(8, b.top - h - 8);
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}
export function hideTip() {
  if (tipFor) {
    tipFor.removeAttribute("aria-describedby");
    tipFor.classList.remove("hot");
  }
  tip.hidden = true;
  tipFor = null;
}
const tipTarget = (t: EventTarget | null) =>
  closest(t, ".info") || closest(t, ".stack i, .col .ben, .net-bar, button.code");
let hovered: HTMLElement | null = null;
let lastPoint = "";
document.addEventListener(
  "pointerdown",
  e => {
    if (e.pointerType !== "mouse") return;
    hovered = tipTarget(e.target);
    lastPoint = `${e.clientX},${e.clientY}`;
  },
  true,
);
document.addEventListener("pointermove", e => {
  if (e.pointerType !== "mouse") return;
  const point = `${e.clientX},${e.clientY}`;
  if (point === lastPoint) return;
  lastPoint = point;
  const b = tipTarget(e.target);
  if (b === hovered) return;
  hovered = b;
  if (b) showTip(b);
});
document.addEventListener("pointerover", e => {
  if (e.isTrusted || e.pointerType !== "mouse") return;
  const b = tipTarget(e.target);
  if (b) showTip(b);
});
document.addEventListener("pointerout", e => {
  if (e.pointerType !== "mouse") return;
  if (!e.relatedTarget) {
    hovered = null;
    lastPoint = "";
  }
  const b = tipTarget(e.target);
  if (!b || b.contains(e.relatedTarget instanceof Node ? e.relatedTarget : null)) return;
  if (hovered === b) hovered = null;
  if (tipFor === b) hideTip();
});
document.addEventListener("focusin", e => {
  const b = closest(e.target, ".info, button.code");
  if (b) showTip(b);
});
document.addEventListener("focusout", e => {
  const b = closest(e.target, ".info, button.code");
  if (b && tipFor === b) hideTip();
});
document.addEventListener(
  "click",
  e => {
    const b = closest(e.target, ".info");
    const seg = closest(e.target, ".stack i, .col .ben, .net-bar, button.code");
    if (b) {
      e.preventDefault();
      e.stopPropagation();
      showTip(b);
    } // preventDefault: an info button only shows its tip, even inside another control
    else if (seg) showTip(seg);
    else if (tipFor) hideTip();
  },
  true,
);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && tipFor) {
    if (tipFor.matches(":hover")) hovered = tipFor;
    hideTip();
  }
});
addEventListener(
  "scroll",
  e => {
    if (!tipFor || (closest(e.target, ".cc-scroll") && !closest(e.target, "#history-chart .plot-viewport"))) return;
    // A scroll that happened before the tap can deliver its event after the tooltip opens, so dismiss only when
    // the page or the trigger has moved since then. The page check covers a trigger pinned in place (mobile chart).
    const bounds = tipFor.getBoundingClientRect();
    if (
      scrollX !== tipPageScroll[0] ||
      scrollY !== tipPageScroll[1] ||
      bounds.left !== tipAnchorBounds.left ||
      bounds.top !== tipAnchorBounds.top
    )
      hideTip();
  },
  { passive: true, capture: true },
);
addEventListener("resize", () => {
  if (tipFor) hideTip();
});

export function refreshChartTip() {
  if (tipFor && !tipFor.isConnected) hideTip();
  else if (tipFor && chartTips.has(tipFor) && tipFor.closest(".col")) showTip(tipFor);
}
