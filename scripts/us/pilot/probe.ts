// Browser timing fixture only. The build script embeds this in a scratch copy of the Canadian HTML.
import { before } from "./cases.ts";
import { compare, type State } from "./model.ts";

const panel = document.createElement("section");
panel.id = "p1";
panel.setAttribute("aria-label", "US wage pilot");
const label = document.createElement("label");
label.textContent = "Second worker’s annual pay ";
const pay = document.createElement("input");
pay.type = "number";
pay.min = "0";
pay.value = String(before.workers[1].gross);
label.append(pay);
const chart = document.createElement("div");
chart.className = "p1-bars";
const detail = document.createElement("output");
panel.append(label, chart, detail);
document.body.prepend(panel);
let selected: State = "TX";

function draw() {
  const result = compare({ ...before, workers: [before.workers[0], { gross: pay.valueAsNumber }] });
  const maximum = Math.max(1, ...result.bars.map(b => b.total ?? 0));
  for (const bar of result.bars) {
    let button = chart.querySelector<HTMLButtonElement>(`[data-state="${bar.state}"]`);
    if (!button) {
      button = document.createElement("button");
      button.dataset.state = bar.state;
      button.addEventListener("click", () => {
        selected = bar.state;
        draw();
      });
      chart.append(button);
    }
    button.textContent = `${bar.state} ${bar.total?.toFixed(2) ?? "Incomplete"}`;
    button.style.borderBottomWidth = `${Math.max(1, (34 * (bar.total ?? 0)) / maximum)}px`;
    button.setAttribute("aria-pressed", String(selected === bar.state));
    if (bar.state === selected)
      detail.textContent = `${selected} federal income tax ${bar.federalIncome ?? "Incomplete"}`;
  }
}
pay.addEventListener("input", () => {
  if (pay.validity.valid && Number.isFinite(pay.valueAsNumber)) draw();
});
draw();
