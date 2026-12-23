import regions from "virtual:us/regions";
import { bindChartKeys } from "../../../ui/chart.ts";
import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { $, must, qs } from "../../../ui/dom.ts";
import { hideTip } from "../../../ui/tooltips.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { TopicEstimate } from "../topics/estimate.ts";
import { type Region, regionSchema } from "../topics/view.ts";
import css from "./regions.css" with { type: "text" };

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 });

export const regionLabel = (region: Region) =>
  region
    .split("-")
    .map(word => word[0].toUpperCase() + word.slice(1))
    .join(" ");
export const regionOf = (home: Jurisdiction) =>
  must(
    regionSchema.options.find(region => regions[region].some(code => code === home)),
    "US region",
  );

export function regionChart(root: HTMLElement, select: (region: Region) => void) {
  root.innerHTML = `<style>${css}</style>
    <div class="us-chart-header"><h2 id="us-chart-title">Yearly tax by jurisdiction</h2><span id="us-chart-unit"></span></div>
    <fieldset id="us-region-picker"><legend>Region</legend></fieldset>
    <div id="us-region-plot" role="group" aria-labelledby="us-chart-title"></div>
    <div id="us-chart-status" role="status"></div>`;
  const picker = $<HTMLFieldSetElement>("us-region-picker");
  const plot = $("us-region-plot");
  const status = $("us-chart-status");
  for (const region of regionSchema.options) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "us-chart-region";
    radio.value = region;
    radio.onchange = () => select(region);
    label.append(radio, regionLabel(region));
    picker.append(label);
  }
  bindChartKeys(plot);

  function clear(message: string) {
    if (plot.querySelector('[aria-describedby="tip"]')) hideTip();
    plot.replaceChildren();
    status.textContent = message;
  }
  return {
    select(region: Region, year: number) {
      for (const radio of picker.querySelectorAll("input")) radio.checked = radio.value === region;
      $("us-chart-unit").textContent = `${year} · USD`;
    },
    clear,
    render(columns: TopicEstimate["chart"], home: Jurisdiction, destination?: Jurisdiction) {
      const amounts = columns.map(c => c.total ?? 0);
      const low = Math.min(0, ...amounts);
      const span = Math.max(0, ...amounts) - low || 1;
      plot.style.setProperty("--zero", `${(-low / span) * 100}%`);
      const entry = columns.find(c => c.jurisdiction === home) ?? columns[0];
      for (const column of columns) {
        const { jurisdiction, total, subtotal } = column;
        const name = jurisdictionNames[jurisdiction];
        const role = jurisdiction === home ? " (home)" : jurisdiction === destination ? " (destination)" : "";
        const detail =
          total !== null
            ? `Estimated yearly tax ${dollars.format(total)}`
            : subtotal !== null
              ? `Coverage gap · Known yearly tax subtotal ${dollars.format(subtotal)}`
              : "No jurisdiction data";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "code us-chart-column";
        button.tabIndex = column === entry ? 0 : -1;
        button.dataset.tip = [`${name}${role}`, detail, column.assumption].filter(Boolean).join(" · ");
        const code = jurisdiction.slice(3);
        button.setAttribute("aria-label", `${code} · ${button.dataset.tip}`);
        button.innerHTML =
          '<span class="us-bar-track"><span class="us-bar-value"></span></span><span class="us-bar-code"></span>';
        const track = qs(button, ".us-bar-track");
        const value = qs(track, ".us-bar-value");
        value.textContent = total === null ? "—" : compact.format(total).replace("-", "−");
        track.style.setProperty("--value", `${(((total ?? 0) - low) / span) * 100}%`);
        if (total !== null) {
          const bar = document.createElement("i");
          bar.className = "us-tax-bar";
          track.append(bar);
          button.classList.toggle("negative", total < 0);
        }
        qs(button, ".us-bar-code").textContent = code;
        plot.append(button);
      }
      status.textContent = columns.some(c => c.total === null) ? "— Coverage gap" : "";
    },
  };
}
