// P12: the California–province card under the US editor. It reads the editor's household, asks the US worker for
// the P11 pair and shows both native results, the matched difference and the separate health cost.
import workerSource from "virtual:us/worker";
import { years } from "../../../canada/browser.ts";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import type { UsScenario } from "../../contracts/household.ts";
import type { PairAnswer, PairReply, PairRequest } from "./estimate.ts";
import { type PairCell, type PairModel, pairModel } from "./model.ts";
import css from "./pair.css" with { type: "text" };
import { type PairChoice, pairProfile, provinces } from "./scenario.ts";

const STORAGE_KEY = "taxcmp-us-pair";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function info(label: string, text: string) {
  const button = element("button", "i", "info");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.dataset.tip = text;
  return button;
}

function savedChoice(): PairChoice {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    const province = provinces.find(([code]) => code === raw?.province)?.[0];
    const displayCurrency = raw?.displayCurrency === "CAD" ? "CAD" : "USD";
    const birthMonths = Object.fromEntries(
      Object.entries(raw?.birthMonths ?? {}).filter(
        (entry): entry is [string, number] =>
          Number.isInteger(entry[1]) && Number(entry[1]) >= 1 && Number(entry[1]) <= 12,
      ),
    );
    return { province: province ?? "ON", displayCurrency, birthMonths };
  } catch {
    return { province: "ON", displayCurrency: "USD", birthMonths: {} };
  }
}

function row(cell: PairCell, className?: string) {
  const tr = element("tr", undefined, className);
  tr.append(element("th", cell.label), element("td", cell.us), element("td", cell.canada));
  tr.firstElementChild?.setAttribute("scope", "row");
  return tr;
}

function table(model: PairModel) {
  const t = element("table", undefined, "cp-table");
  t.id = "us-pair-table";
  const caption = element("caption", `${model.columns.map(c => `${c.name} (${c.code}) in ${c.currency}`).join(", ")}`);
  caption.className = "cp-sr";
  const head = element("tr");
  head.append(element("td"));
  for (const column of model.columns) {
    const th = element("th", column.code);
    th.scope = "col";
    th.title = column.name;
    th.append(element("small", column.currency));
    head.append(th);
  }
  const thead = element("thead");
  thead.append(head);
  const body = element("tbody");
  for (const cell of model.rows) body.append(row(cell));
  body.append(row(model.total, "cp-total"), row(model.inDisplay), row(model.share));
  t.append(caption, thead, body);
  return t;
}

function healthTable(model: PairModel) {
  const t = element("table", undefined, "cp-table");
  t.id = "us-pair-health";
  const caption = element("caption", "Health cost by jurisdiction");
  caption.className = "cp-sr";
  const usCell = element("td", model.health.us);
  if (model.health.usDisplay) usCell.append(element("small", model.health.usDisplay));
  usCell.append(element("small", model.health.usOrigin, "cp-origin"));
  const canadaCell = element("td", model.health.canada);
  canadaCell.append(element("small", "Public coverage", "cp-origin"));
  const tr = element("tr");
  const th = element("th", "Employee premium");
  th.scope = "row";
  tr.append(th, usCell, canadaCell);
  const body = element("tbody");
  body.append(tr);
  t.append(caption, body);
  return t;
}

/** Mounts after the editor's result card and follows its committed household. */
export function pairView(root: HTMLElement) {
  root.innerHTML = `<style>${css}</style><div class="lbl-row"><h2 id="us-pair-title">California and a province</h2></div>
    <p class="cp-lead">The same household living all year in California or in a Canadian province.</p>
    <div class="cp-controls">
      <label>Province <select id="us-pair-province"></select></label>
      <label>Show totals in <select id="us-pair-currency"><option value="USD">US dollars</option><option value="CAD">Canadian dollars</option></select></label>
    </div>
    <div id="us-pair-result" role="status"></div>`;
  root
    .querySelector(".lbl-row")
    ?.append(
      info(
        "About the California–province comparison",
        "Both sides use the household above, entered in US dollars, and the same spending, home and driving amounts. Tax covers income, employee payroll, sales, property and gasoline taxes less refundable family credits and benefits. Health premiums are shown apart and never count as tax.",
      ),
    );
  const province = root.querySelector<HTMLSelectElement>("#us-pair-province") as HTMLSelectElement;
  const currency = root.querySelector<HTMLSelectElement>("#us-pair-currency") as HTMLSelectElement;
  const result = root.querySelector<HTMLElement>("#us-pair-result") as HTMLElement;
  for (const [code, name] of provinces) province.add(new Option(name, code));
  let choice = savedChoice();
  province.value = choice.province;
  currency.value = choice.displayCurrency;
  const calculator = new CalculationClient<PairRequest, PairReply>(workerSource);
  let scenario: UsScenario | null = null;
  let generation = 0;

  function onChange() {
    choice = {
      province: provinces.find(([code]) => code === province.value)?.[0] ?? "ON",
      displayCurrency: currency.value === "CAD" ? "CAD" : "USD",
      birthMonths: choice.birthMonths,
    };
    save();
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {}
    if (scenario) void calculate(scenario);
  }
  province.addEventListener("change", onChange);
  currency.addEventListener("change", onChange);

  function outside(reasons: readonly string[]) {
    root.dataset.state = "outside";
    const list = element("ul");
    for (const reason of reasons) list.append(element("li", reason));
    result.replaceChildren(element("p", "This household is outside the comparison:"), list);
  }

  async function calculate(us: UsScenario) {
    const current = ++generation;
    const profile = pairProfile(us, choice);
    if (profile.status === "outside") {
      calculator.cancel();
      outside(profile.reasons);
      return;
    }
    const year = years[profile.scenario.year];
    if (!year) {
      result.textContent = `No ${profile.scenario.year} Canadian data is installed.`;
      return;
    }
    const canada = { ...year, provinces: year.provinces.filter(p => p.code === choice.province) };
    result.textContent = "Calculating…";
    root.dataset.state = "calculating";
    try {
      const childCredits = us.filingUnit.dependents.map(d => ({
        childTaxCreditQualifyingChild: d.childTaxCreditQualifyingChild,
        otherDependentCreditEligible: d.otherDependentCreditEligible,
      }));
      const answer = await calculator.calculate({ pair: profile.scenario, canada, childCredits });
      if (answer && current === generation) {
        if (answer.status === "outside") outside(answer.reasons);
        else {
          show(pairModel(answer), answer);
          root.dataset.state = answer.matched.status;
        }
      }
    } catch {
      if (current === generation) {
        result.textContent = "The comparison could not be calculated for this household.";
        root.dataset.state = "error";
      }
    }
  }

  /** Birth-month pickers for earners whose Canadian result turns on the birthday, or who already entered one. */
  function birthMonthControls(answer: PairAnswer) {
    const needed = new Set(
      answer.canadaGaps.flatMap(gap => {
        const match = /^adults\.(\d+)\.birthMonth$/.exec(gap.path);
        return match ? [Number(match[1])] : [];
      }),
    );
    const box = element("div", undefined, "cp-controls");
    box.id = "us-pair-birth-months";
    for (const [i, id] of answer.adultIds.entries()) {
      if (!needed.has(i) && choice.birthMonths[id] === undefined) continue;
      const label = element("label", `Earner ${i + 1} birth month`);
      const select = element("select");
      select.add(new Option("Not entered", ""));
      for (let m = 1; m <= 12; m++)
        select.add(new Option(new Date(2000, m - 1, 1).toLocaleString("en-US", { month: "long" }), String(m)));
      select.value = String(choice.birthMonths[id] ?? "");
      select.addEventListener("change", () => {
        const birthMonths = { ...choice.birthMonths };
        if (select.value) birthMonths[id] = Number(select.value);
        else delete birthMonths[id];
        choice = { ...choice, birthMonths };
        save();
      });
      label.append(select);
      box.append(label);
    }
    return box;
  }

  function show(model: PairModel, answer: PairAnswer) {
    const heading = element("h3", model.title);
    heading.id = "us-pair-heading";
    const filing = element("p", undefined, "cp-note");
    filing.append("Filing assumptions ", info("About filing assumptions", model.filing));

    const difference = element("div", undefined, "cp-difference");
    difference.id = "us-pair-difference";
    difference.dataset.status = model.difference.status;
    const label = element("p", "Tax difference (California minus province)", "cp-label");
    label.append(
      " ",
      info(
        "About the tax difference",
        "Shown only when both sides price every matched tax line. It compares taxes, not living costs; the exchange rate is not a purchasing-power measure.",
      ),
    );
    difference.append(label);
    if (model.difference.status === "complete") difference.append(element("p", model.difference.amount, "cp-amount"));
    difference.append(element("p", model.difference.text));
    if (model.difference.status === "incomplete") {
      const reasons = element("ul");
      for (const reason of model.difference.reasons) reasons.append(element("li", reason));
      difference.append(reasons, birthMonthControls(answer));
    }

    const healthHead = element("h3", "Health cost (not tax)");
    healthHead.append(
      " ",
      info(
        "About health cost",
        "The US employee premium is a health cost, never a tax: it is left out of both totals and the difference. A pre-tax premium still lowers US taxable wages. Canada's public coverage has no assumed employee premium; private coverage is not modelled.",
      ),
    );

    const sharedHead = element("h3", "Same household on both sides");
    const list = element("dl", undefined, "cp-shared");
    list.id = "us-pair-shared";
    for (const item of model.shared) {
      const dt = element("dt", item.label);
      if (item.tip) dt.append(" ", info(`Source for ${item.label.toLowerCase()}`, item.tip));
      const dd = element("dd", item.value);
      dd.append(element("small", item.origin, "cp-origin"));
      list.append(dt, dd);
    }
    const wages = element("p", `Gross wages for the shares above: ${model.denominator}`, "cp-note");
    wages.id = "us-pair-denominator";

    const fx = element("p", model.fx.text, "cp-note");
    fx.id = "us-pair-fx";
    if (model.fx.provisional) fx.append(element("strong", " Provisional"));
    fx.append(" ", info("About the exchange rate", model.fx.tip));

    result.replaceChildren(
      heading,
      filing,
      table(model),
      difference,
      healthHead,
      healthTable(model),
      sharedHead,
      list,
      wages,
      fx,
    );
  }

  return {
    update(us: UsScenario) {
      scenario = us;
      void calculate(us);
    },
    suspend() {
      generation++;
      calculator.cancel();
    },
  };
}
