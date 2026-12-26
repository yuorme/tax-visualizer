// P12: the California–province card under the US editor. It reads the editor's household, asks the US worker for
// the P11 pair and shows both native results, the matched difference and the separate health cost.
import workerSource from "virtual:us/worker";
import { CalculationClient } from "../../../ui/calculation-client.ts";
import type { UsScenario } from "../../contracts/household.ts";
import { shell } from "../shell.ts";
import type { PairAnswer, PairReply, PairRequest } from "./estimate.ts";
import { type PairCell, type PairModel, pairModel } from "./model.ts";
import css from "./pair.css" with { type: "text" };
import { householdKey, type PairChoice, pairProfile, provinces } from "./scenario.ts";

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

/** The comparison's reasons in the words that the rest of the page uses. */
const words: [RegExp, string][] = [
  [/Choose California as the home jurisdiction\./, "This comparison is for California. Choose it as your home state."],
  [/Head of household needs a (?:dependent )?child.*/, "Head of household needs a child. Add one, or choose Single."],
  [
    /Remove care, education and other US-only filing entries;.*/,
    "Remove care costs and other US-only answers. Canada has no match for them.",
  ],
  [/Earner 1 has retirement.*/, "Your retirement income or savings can’t be compared with Canada yet."],
  [/Earner 2 has retirement.*/, "Your spouse’s retirement income or savings can’t be compared with Canada yet."],
  [/Clear mortgage interest.*/, "Remove mortgage interest, gifts and medical costs. They aren’t compared yet."],
  [/Clear the housing subsidy entry.*/, "Remove the rent help answer. It is only for the US."],
  [/Clear California local overrides other than.*/, "Remove the California answers other than the property tax bill."],
  [/an EITC qualifying child/, "counted for the earned income credit"],
  [/Earner 1 must be/, "You must be"],
  [/Earner 2 must be/, "Your spouse must be"],
  [/at year end/, "on December 31"],
  [/Dependent (\d+)/, "Child $1"],
  [/^Default(?: estimate)?$/, "Assumed"],
];
const say = (reason: string) => words.reduce((text, [from, to]) => text.replace(from, to), reason);

type Settings = Omit<PairChoice, "birthMonths">;

/** Only the province and currency are kept on the device; birth months belong to one household and are not stored. */
function savedSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    const province = provinces.find(([code]) => code === raw?.province)?.[0];
    const displayCurrency = raw?.displayCurrency === "CAD" ? "CAD" : "USD";
    return { province: province ?? "ON", displayCurrency };
  } catch {
    return { province: "ON", displayCurrency: "USD" };
  }
}

function cell(text: string, note?: string) {
  const td = element("td", text);
  if (note) td.append(element("small", say(note), "cp-origin"));
  return td;
}

function row(item: PairCell, className?: string) {
  const tr = element("tr", undefined, className);
  const th = element("th", item.label);
  th.scope = "row";
  tr.append(th, cell(item.us, item.usNote), cell(item.canada, item.canadaNote));
  return tr;
}

function columnHeads(model: PairModel) {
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
  return thead;
}

function table(model: PairModel) {
  const t = element("table", undefined, "cp-table");
  t.id = "us-pair-table";
  const caption = element("caption", `${model.columns.map(c => `${c.name} (${c.code}) in ${c.currency}`).join(", ")}`);
  caption.className = "cp-sr";
  const body = element("tbody");
  for (const item of model.rows) body.append(row(item));
  body.append(row(model.total, "cp-total"), row(model.inDisplay), row(model.share));
  t.append(caption, columnHeads(model), body);
  return t;
}

function healthTable(model: PairModel) {
  const t = element("table", undefined, "cp-table");
  t.id = "us-pair-health";
  const caption = element("caption", "Health cost by jurisdiction");
  caption.className = "cp-sr";
  const usCell = element("td", model.health.us);
  if (model.health.usDisplay) usCell.append(element("small", model.health.usDisplay));
  const origin = element("small", say(model.health.usOrigin), "cp-origin");
  if (model.health.tip) origin.append(" ", info("Source for the US employee premium", model.health.tip));
  usCell.append(origin);
  const canadaCell = element("td", model.health.canada);
  canadaCell.append(element("small", "Public coverage", "cp-origin"));
  const tr = element("tr");
  const th = element("th", "Employee premium");
  th.scope = "row";
  tr.append(th, usCell, canadaCell);
  const body = element("tbody");
  body.append(tr);
  const heads = columnHeads(model);
  heads.className = "cp-sr";
  t.append(caption, heads, body);
  return t;
}

/** Mounts after the editor's result card and follows its committed household. */
/** `landed` resolves once no press or tap on the page is under way. */
export function pairView(root: HTMLElement, landed: () => Promise<void>) {
  root.innerHTML = `<style>${css}</style><div class="lbl-row"><h2 id="us-pair-title">California and a province</h2></div>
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
        "The same household living all year in California or in a Canadian province. Both sides use the household above, entered in US dollars, and the same spending, home and driving amounts. Tax covers income, employee payroll, sales, property and gasoline taxes less refundable family credits and benefits. Health premiums are shown apart and never count as tax.",
      ),
    );
  const province = root.querySelector<HTMLSelectElement>("#us-pair-province") as HTMLSelectElement;
  const currency = root.querySelector<HTMLSelectElement>("#us-pair-currency") as HTMLSelectElement;
  const result = root.querySelector<HTMLElement>("#us-pair-result") as HTMLElement;
  for (const [code, name] of provinces) province.add(new Option(name, code));
  let settings = savedSettings();
  province.value = settings.province;
  currency.value = settings.displayCurrency;
  // Birth months entered for the current household only, keyed by adult ID; any household change clears them.
  let months = { household: "", byAdult: new Map<string, number>() };
  const calculator = new CalculationClient<PairRequest, PairReply>(workerSource);
  let scenario: UsScenario | null = null;
  let generation = 0;

  function onChange() {
    settings = {
      province: provinces.find(([code]) => code === province.value)?.[0] ?? "ON",
      displayCurrency: currency.value === "CAD" ? "CAD" : "USD",
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {}
    recalculate();
  }
  function recalculate() {
    if (scenario) void calculate(scenario);
  }
  province.addEventListener("change", onChange);
  currency.addEventListener("change", onChange);

  function outside(reasons: readonly string[]) {
    root.dataset.state = "outside";
    const list = element("ul");
    for (const reason of reasons) list.append(element("li", say(reason)));
    result.replaceChildren(element("p", "This household can’t be compared with Canada yet:"), list);
  }

  async function calculate(us: UsScenario) {
    const current = ++generation;
    const household = householdKey(us);
    if (months.household !== household) months = { household, byAdult: new Map() };
    const profile = pairProfile(us, { ...settings, birthMonths: months.byAdult });
    if (profile.status === "outside") {
      calculator.cancel();
      outside(profile.reasons);
      return;
    }
    const year = shell().canadaYear(profile.scenario.year);
    if (!year) {
      result.textContent = `No ${profile.scenario.year} Canadian data is installed.`;
      return;
    }
    const canada = { ...year, provinces: year.provinces.filter(p => p.code === settings.province) };
    result.textContent = "Calculating…";
    root.dataset.state = "calculating";
    try {
      const childCredits = us.filingUnit.dependents.map(d => ({
        childTaxCreditQualifyingChild: d.childTaxCreditQualifyingChild,
        otherDependentCreditEligible: d.otherDependentCreditEligible,
      }));
      const answer = await calculator.calculate({ pair: profile.scenario, canada, childCredits });
      await landed();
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
      if (!needed.has(i) && !months.byAdult.has(id)) continue;
      const label = element("label", i ? "Your spouse’s birth month" : "Your birth month");
      const select = element("select");
      select.add(new Option("Not entered", ""));
      for (let m = 1; m <= 12; m++)
        select.add(new Option(new Date(2000, m - 1, 1).toLocaleString("en-US", { month: "long" }), String(m)));
      select.value = String(months.byAdult.get(id) ?? "");
      select.addEventListener("change", () => {
        if (select.value) months.byAdult.set(id, Number(select.value));
        else months.byAdult.delete(id);
        recalculate();
      });
      label.append(select);
      box.append(label);
    }
    return box.childElementCount ? [box] : [];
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
    label.append(" ", info("About the tax difference", "It compares taxes, not the cost of living."));
    difference.append(label);
    if (model.difference.status === "complete") difference.append(element("p", model.difference.amount, "cp-amount"));
    difference.append(element("p", model.difference.text));
    if (model.difference.status === "incomplete") {
      const reasons = element("ul");
      for (const reason of model.difference.reasons) reasons.append(element("li", say(reason)));
      difference.append(reasons);
    }
    // Shown whenever a month is needed or entered, so an applied month can always be changed or cleared.
    difference.append(...birthMonthControls(answer));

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
      dd.append(element("small", say(item.origin), "cp-origin"));
      list.append(dt, dd);
    }
    const wages = element("p", `Pay used for the shares above: ${model.denominator}`, "cp-note");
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
    /** The editor's entries are invalid: drop the last comparison rather than show it for a different household. */
    stale() {
      generation++;
      calculator.cancel();
      scenario = null;
      root.dataset.state = "stale";
      result.textContent = "Finish the household entries to see the comparison.";
    },
  };
}
