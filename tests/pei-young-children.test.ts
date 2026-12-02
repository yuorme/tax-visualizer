import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { compute, household } from "../src/engine/household.ts";
import { blank, type Household, type Person } from "../src/engine/types.ts";
import { DEFAULT_INCOME, spendEst } from "../src/ui/defaults.ts";
import { footerNotes } from "../src/ui/notes.ts";
import { formReturns } from "./claimants-forms.ts";

interface Feature {
  id: string;
  year: number;
  household: Omit<Partial<Household>, "people"> & { people: Partial<Person>[] };
  childcareClaims?: number[];
  expected: Record<string, number>;
}
const fixture: { defaults: Omit<Household, "people">; cases: Feature[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/pei-young-children.json", import.meta.url), "utf8"),
);
const input = (c: Feature): Household => ({
  ...fixture.defaults,
  ...c.household,
  people: c.household.people.map(p => ({ ...blank(0), ...p })),
});
const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${label}: ${actual} != ${expected}`);

test("PE young-child golden IDs are unique; the credit and claimant rule end in 2025", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  for (const c of fixture.cases) assert.ok(Object.keys(c.expected).length > 0);
  const p2025 = loadYear(2025).provinces.find(p => p.code === "PE");
  assert.ok(p2025?.childAmount);
  assert.equal(p2025.childAmount.perChild, 1200);
  assert.equal(p2025.childAmount.ages, "under6");
  assert.equal(p2025.childAmount.estimated ?? false, false);
  assert.deepEqual(p2025.claimants?.childAmount, { claimant: "lower-net-income", transfer: "none" });
  const p2026 = loadYear(2026).provinces.find(p => p.code === "PE");
  assert.ok(p2026);
  assert.equal(p2026.childAmount, undefined);
  assert.equal(p2026.claimants?.childAmount, undefined);
});

for (const c of fixture.cases) {
  test(`PE young-child golden: ${c.id}`, () => {
    const y = loadYear(c.year);
    const p = y.provinces.find(p => p.code === "PE");
    assert.ok(p);
    const hh = input(c);
    const result = compute(y, p, hh);
    for (const [path, expected] of Object.entries(c.expected)) {
      let actual: unknown = result;
      for (const key of path.split(".")) {
        assert.ok(actual !== null && typeof actual === "object" && key in actual, path);
        actual = (actual as Record<string, unknown>)[key];
      }
      assert.equal(typeof actual, "number", path);
      near(actual as number, expected, path);
    }
    // The independent return worksheet has no childcare algorithm. These verified claims enter line 21400
    // as deductions; ages supply the existing annual child counts, not monthly eligibility.
    // Bill 23 repeals the 2026 PE child amount. Under-six counts enter the worksheet only for that amount.
    const eligibleForChildAmount =
      c.year === 2026 ? 0 : (hh.childcare?.children?.filter(c => c.age < 6).length ?? hh.under6);
    const formInput = {
      ...hh,
      childcare: undefined,
      kids: hh.childcare?.children?.filter(c => c.age < 18).length ?? hh.kids,
      under6: eligibleForChildAmount,
      people: hh.people.map((person, i) => ({ ...person, ded: person.ded + (c.childcareClaims?.[i] ?? 0) })),
    };
    const legal = formReturns(c.year, "PE", formInput);
    near(
      result.prov,
      legal[0].reduce((sum, r) => sum + r.prov, 0),
      "independent PE428",
    );
    if (hh.people.length === 2) {
      const reversed = household(y, p, {
        ...hh,
        people: [...hh.people].reverse(),
        childcare: hh.childcare
          ? { ...hh.childcare, manualClaims: hh.childcare.manualClaims?.toReversed() }
          : undefined,
      });
      near(reversed.total, household(y, p, hh).total, "spouse order");
    }
  });
}

test("PE claimant and capacity rules apply in 2025; the 2026 repeal removes the tax savings", () => {
  const caseInput = (year: number, id: string) => {
    const c = fixture.cases.find(c => c.id === `${year}-${id}`);
    assert.ok(c);
    return input(c);
  };
  const y = loadYear(2025);
  const p = y.provinces.find(p => p.code === "PE");
  assert.ok(p?.childAmount && p.claimants?.childAmount);
  const size = caseInput(2025, "size-check");
  const omitted = { ...p, childAmount: undefined };
  near(compute(y, omitted, size).total - compute(y, p, size).total, 114, "2025 annual savings");
  near((114 / 60000) * 100, 0.19, "percentage points");
  const zero = caseInput(2025, "zero-income-no-transfer");
  near(household(y, p, zero).prov, household(y, omitted, zero).prov, "zero-income spouse cannot use credit");
  const wrongOwner = { ...p, claimants: { ...p.claimants, childAmount: undefined } };
  assert.ok(household(y, wrongOwner, zero).prov < household(y, p, zero).prov);
  const wrongTransfer = structuredClone(p);
  assert.ok(wrongTransfer.claimants?.childAmount);
  wrongTransfer.claimants.childAmount.transfer = "schedule-2";
  assert.ok(household(y, wrongTransfer, zero).prov < household(y, p, zero).prov);
  const tied = household(y, p, caseInput(2025, "tie-dividends"));
  assert.equal(tied.list[0].kidAmt, 0);
  assert.equal(tied.list[1].kidAmt, 1200);
  const age5 = household(y, p, caseInput(2025, "age-5"));
  const age6 = household(y, p, caseInput(2025, "age-6"));
  near(age6.prov - age5.prov, 114, "2025 annual age cutoff");

  const y2026 = loadYear(2026);
  const p2026 = y2026.provinces.find(p => p.code === "PE");
  assert.ok(p2026);
  const size2026 = caseInput(2026, "size-check");
  const repealed = compute(y2026, p2026, size2026);
  near(repealed.prov, 2850, "2026 tax after repeal");
  assert.deepEqual(
    repealed.list.map(({ kidAmt, pKid }) => [kidAmt, pKid]),
    [
      [0, 0],
      [0, 0],
    ],
  );
  const restored = {
    ...p2026,
    childAmount: p.childAmount,
    claimants: { ...p2026.claimants, childAmount: p.claimants.childAmount },
  };
  near(repealed.prov - compute(y2026, restored, size2026).prov, 114, "continuing the repealed credit understates tax");
  near(
    household(y2026, p2026, caseInput(2026, "age-6")).prov,
    household(y2026, p2026, caseInput(2026, "age-5")).prov,
    "2026 provincial tax has no young-child cutoff",
  );
});

test("PE notes describe the historical credit and omit it for 2026", () => {
  const page = { defaultIncome: DEFAULT_INCOME, spendEst };
  const y2025 = loadYear(2025);
  const notes2025 = footerNotes(y2025, page);
  assert.match(notes2025, /worth up to \$114 in tax savings per child/);
  assert.match(notes2025, /Unused amounts do not transfer/);
  assert.match(notes2025, /does not prorate for births, birthdays or residence changes/);
  assert.match(notes2025, /Claimant coverage spans 2019–2026; 2019–2025 is verified and 2026 remains provisional\./);
  assert.doesNotMatch(notes2025, /legacy claimant calculation|claimant-coverage step at 2025/);
  assert.doesNotMatch(notes2025, /amount and rules provisionally continue/);
  const p = y2025.provinces.find(p => p.code === "PE");
  assert.ok(p?.childAmount);
  p.childAmount.perChild = 2400;
  assert.match(footerNotes(y2025, page), /worth up to \$228 in tax savings per child/);
  const notes2026 = footerNotes(loadYear(2026), page);
  assert.doesNotMatch(
    notes2026,
    /Prince Edward Island's young-child amount|worth up to \$114 in tax savings per child/,
  );
  for (let year = 2019; year <= 2024; year++) {
    const notes = footerNotes(loadYear(year), page);
    assert.match(notes, /Claimant coverage spans 2019–2026; 2019–2025 is verified and 2026 remains provisional\./);
    assert.doesNotMatch(notes, /legacy claimant calculation|claimant-coverage step at 2025/);
    const p = loadYear(year).provinces.find(p => p.code === "PE");
    assert.deepEqual(p?.childAmount, { perChild: 1200, ages: "under6" }, `${year}: existing amount retained`);
    assert.deepEqual(
      p?.claimants?.childAmount,
      { claimant: "lower-net-income", transfer: "none" },
      `${year}: reviewed historical claimant rule enabled`,
    );
  }
});
