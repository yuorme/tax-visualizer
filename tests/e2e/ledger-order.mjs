// Focused browser assertions for #164 and #353, run by smoke.mjs at 375px in light mode.
import assert from "node:assert/strict";
import { settle } from "./page.mjs";
import { openTopic } from "./topics.mjs";

const REDUCTION = "Less low-income tax reduction";
const FOREIGN = "Less foreign tax credit";
// Each 428 form's line order, as recorded by `claimants.lowIncomeReduction.order` in that province's data.
const FORM_ORDER = { NB: FOREIGN, NL: FOREIGN, NS: FOREIGN, PE: REDUCTION };
// Historical claimant data now follows the verified forms too: 2024 NB applies FTC before the reduction.
const CASES = [
  // Year, other income that leaves both rows visible, and the row expected first in each province.
  ["2025", 8000, FORM_ORDER],
  ["2026", 8000, FORM_ORDER],
  ["2024", 18000, { NB: FOREIGN }],
];

export async function checkLedgerOrder(page) {
  await page.click("#view-detail");
  const type = async (id, value) => {
    await page.fill(`#${id}`, String(value));
    await page.dispatchEvent(`#${id}`, "input");
    await page.locator(`#${id}`).blur();
    await settle(page);
  };
  await type("income", 0);
  await openTopic(page, "income", "advanced");
  await type("fd", 12000);
  for (const [year, other, provinces] of CASES) {
    await page.selectOption("#tax-year", year);
    await settle(page);
    await type("oth", other);
    for (const [code, first] of Object.entries(provinces)) {
      await page.selectOption("#home", code);
      await settle(page);
      const labels = await page.$$eval("#detail-body .ledger", ledgers =>
        [...ledgers[1].querySelector("table").rows].map(r => r.cells[0].textContent.trim()),
      );
      const [low, foreign] = [labels.indexOf(REDUCTION), labels.indexOf(FOREIGN)];
      assert.ok(low >= 0 && foreign >= 0, `${year} ${code}: both rows must show, got ${labels.join(" | ")}`);
      assert.equal(low < foreign ? REDUCTION : FOREIGN, first, `${year} ${code}: ${labels.join(" | ")}`);
    }
  }
  await checkQuebecCreditOrder(page);
}

// #353: TP-1 applies the foreign tax credit (line 409), then the dividend credit (415), then the line 431
// transfer. Household and amounts from the PR #352 review's independent recalculation (2025).
const QC_ORDER = [
  [FOREIGN, "$802"],
  ["Less dividend tax credit", "$646"],
  ["Less partner's unused Quebec credit transferred", "$925"],
];

async function checkQuebecCreditOrder(page) {
  await page.evaluate(() => {
    localStorage.setItem(
      "taxcmp",
      JSON.stringify({
        v: 3,
        year: 2025,
        resultsView: "detail",
        home: "QC",
        dest: "ON",
        adults: 2,
        spouse: true,
        whRate: 0.15,
        people: [{ ord: 0, oth: 18000, ed: 4000, fd: 12000 }, { ord: 0 }],
        active: 0,
        useBpa: true,
        useCredits: false,
        spend: 0,
        km: 0,
      }),
    );
    history.replaceState(null, "", location.pathname);
  });
  await page.reload();
  await settle(page);
  const rows = await page.$$eval("#detail-body .ledger", ledgers =>
    [...ledgers[1].querySelector("table").rows].map(r => [...r.cells].map(c => c.textContent.trim())),
  );
  const shown = rows.map(r => r.join(" "));
  const at = QC_ORDER.map(([label, amount]) => {
    const i = rows.findIndex(r => r[0] === label);
    assert.ok(i >= 0, `QC 2025: "${label}" must show, got ${shown.join(" | ")}`);
    assert.ok(rows[i].slice(1).join(" ").includes(amount), `QC 2025: ${shown[i]} should show ${amount}`);
    return i;
  });
  assert.deepEqual(
    [...at].sort((a, b) => a - b),
    at,
    `QC 2025 credits out of return order: ${shown.join(" | ")}`,
  );
}
