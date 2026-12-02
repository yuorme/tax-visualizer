// The UI rules from AGENTS.md that a browser can check. Each check reads the page's structure through the
// selectors documented here, so if the markup changes, update the selector and its comment together.
import AxeBuilder from "@axe-core/playwright";

// Chart columns: every child of the chart's list (#cols) is one column, and its label is the column's .code
// element. The label may carry a <sup> footnote marker (the † on Quebec's column), which isn't part of the code.
// Nationwide has one code per jurisdiction. Over Time repeats the selected pair for each accessible table year.
export const COLUMNS = "#cols > *";
export const COLUMN_LABEL = ".code";
export const COLUMN_COUNT = 13;
export const MAX_LABEL_LENGTH = 2;

// Explanations go in info tooltips, not visible hint text. How the page marks each:
//  - tooltip text lives in the data-tip attribute of an info button (button.info[data-tip]), so it isn't page text,
//    and it's shown in the shared tooltip element ([role=tooltip]) only while one is open;
//  - secondary explanatory text is marked with the class "note" (small muted type); "hint" and "help" count too, so
//    hint text added under either name is caught.
// Rule: no visible element with one of those classes, except inside <header> (title and introduction), <footer>
// (the methodology notes and sources) and the tooltip itself.
// #57's approved visible results use .result-summary only for the net-rate/lowest-province summary, and
// .result-annotation only for short comparison-row values: sales/property/fuel rates and benefit composition.
// These classes are not for explanations. Taxable-income, spouse/dependant and marginal-rate explanations must
// use button.info[data-tip]; responsive acceptance checks assert this and keep ordinary .note text detectable.
export const HINT_TEXT = ".note, .hint, .help";
export const HINT_ALLOWED_IN = "header, footer, [role=tooltip]";

// Failures already on the page when these checks were added, reported on every run but not failed, so
// `npm run check` stays green. Each entry names the GitHub issue that tracks it; when that issue is fixed, delete the
// entry. The test prints a note when an entry no longer matches anything. Entries are exact, so that new problems in
// the same part of the page still fail:
//  - hint: the visible element itself must match `selector`;
//  - contrast: the element must be inside `within`, in a colour scheme listed in `colours`, and its colours must be
//    one of the foreground-on-background pairs listed for that scheme (as axe-core reports them).
export const KNOWN = [];

/** Reads the page for the per-state rules: sideways scrolling, chart column labels and visible hint text. */
export const inspect = page =>
  page.evaluate(
    ({ COLUMNS, COLUMN_LABEL, HINT_TEXT, HINT_ALLOWED_IN, known }) => {
      const where = el => {
        const id = el.closest("[id]");
        if (id) return `#${id.id}`;
        const named = el.closest("[aria-label]");
        return named ? `${named.tagName.toLowerCase()}[aria-label="${named.getAttribute("aria-label")}"]` : "body";
      };
      const labels = [...document.querySelectorAll(COLUMNS)].map(col => {
        const label = col.querySelector(COLUMN_LABEL)?.cloneNode(true);
        if (!label) return null;
        for (const sup of label.querySelectorAll("sup")) sup.remove();
        return label.textContent.trim();
      });
      const hints = [...document.querySelectorAll(HINT_TEXT)]
        .filter(el => !el.closest(HINT_ALLOWED_IN) && el.checkVisibility() && el.textContent.trim())
        .map(el => ({
          where: where(el),
          text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 120),
          known: known.find(k => el.matches(k.selector))?.id ?? null,
        }));
      const historyPairs = document.querySelector("#history-chart #cols")
        ? [...document.querySelectorAll("#history-rows th")].flatMap(th =>
            ["home", "dest"].map(id => `col-${th.textContent}-${document.getElementById(id).value}`),
          )
        : null;
      const columnIds = [...document.querySelectorAll(COLUMNS)].map(col => col.id);
      const plot = document.querySelector("#history-chart .plot-viewport");
      const historyOverflow = plot ? plot.scrollWidth - plot.clientWidth : 0;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        labels,
        historyPairs,
        historyOverflow,
        columnIds,
        hints,
      };
    },
    { COLUMNS, COLUMN_LABEL, HINT_TEXT, HINT_ALLOWED_IN, known: KNOWN.filter(k => k.rule === "hint") },
  );

/** Runs axe-core's colour-contrast rule on the page as it is now and returns each failing element. */
export async function contrastViolations(page, colorScheme) {
  const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  const nodes = violations
    .flatMap(v => v.nodes)
    .map(n => ({
      target: n.target,
      message: n.any[0]?.message ?? "",
      pair: `${n.any[0]?.data?.fgColor} on ${n.any[0]?.data?.bgColor}`,
    }));
  const known = KNOWN.filter(k => k.rule === "contrast" && k.colours[colorScheme]).map(k => ({
    id: k.id,
    within: k.within,
    pairs: k.colours[colorScheme],
  }));
  return page.evaluate(
    ({ nodes, known }) =>
      nodes.map(({ target, message, pair }) => {
        const el = typeof target[0] === "string" ? document.querySelector(target[0]) : null;
        return {
          target: target.join(" "),
          message: message.replace(/\s*Expected contrast.*$/, ""),
          known: (el && known.find(k => el.closest(k.within) && k.pairs.includes(pair))?.id) ?? null,
        };
      }),
    { nodes, known },
  );
}

/** Runs every axe-core rule (WCAG and best practice) on the page as it is now: each violation's rule and elements. */
export async function axeViolations(page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`);
}
