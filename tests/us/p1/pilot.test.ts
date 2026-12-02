import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { advanced, after, basic, before, cap } from "../../../scripts/us/pilot/cases.ts";
import { changeHome, compare, payroll, type Scenario, wageBases } from "../../../scripts/us/pilot/model.ts";

const golden = JSON.parse(readFileSync(new URL("./golden-2026.json", import.meta.url), "utf8"));
const families = { basic, advanced, before, after, cap };
for (const [name, household] of Object.entries(families)) {
  test(`2026 P1 worksheet ledger: ${name}`, () => {
    const result = compare(household);
    const rows = Object.fromEntries(
      result.bars.map(b => [
        b.state,
        {
          ...b.charges,
          federalIncome: b.federalIncome,
          stateIncome: b.stateIncome,
          total: b.total,
        },
      ]),
    );
    assert.deepEqual(rows, golden[name]);
  });
}

function atAgi(agi: number) {
  return compare({ ...basic, workers: [{ gross: agi, premium: 0 }, { gross: 0 }] });
}

test("Pub 1040 example and FTB Schedule Y Smith example use different return-line rounding", () => {
  const [tx, ca] = compare(basic).bars;
  assert.equal(tx.income?.federalBeforeCredits, 2543); // $25,300–25,349, MFJ
  assert.equal(ca.stateIncome, 685 - 316); // $45,651–45,750 inclusive
  assert.equal(compare(advanced).bars[1].stateIncome, 4590 - 316); // line 31 before exemption credits
  assert.equal(atAgi(11800 + 45750).bars[1].stateIncome, 685 - 316);
  assert.equal(atAgi(11800 + 45751).bars[1].stateIncome, 687 - 316);
  assert.equal(atAgi(11800 + 100000).bars[1].stateIncome, 2969 - 316);
  assert.equal(atAgi(11800 + 100001).bars[1].stateIncome, 2970 - 316);
  assert.equal(atAgi(32200 + 99999).bars[0].federalIncome, 11501);
  assert.equal(atAgi(32200 + 100000).bars[0].federalIncome, 11504);
});

test("a dollar of spouse wages changes the EIC table row, including its footnote", () => {
  for (const [wages, credit] of [
    [26799, 3],
    [26800, 1],
    [26819, 1],
    [26820, 0],
  ]) {
    assert.equal(atAgi(wages).bars[0].federalIncome, credit ? -credit : 0);
  }
  assert.equal(atAgi(26800).bars[1].stateIncome, -57);
  assert.equal(atAgi(26801).bars[1].stateIncome, -56);
});

test("NY worksheet 1 recaptures the benefit of the lower brackets as AGI rises", () => {
  assert.equal(atAgi(107650).bars[2].stateIncome, 4614); // 1174 + .054 × (91600 − 27900)
  assert.equal(atAgi(132650).bars[2].stateIncome, 6130); // halfway from schedule to flat tax
  assert.equal(compare(advanced).bars[2].stateIncome, 6382);
});

test("Social Security stops per worker; joint Additional Medicare starts on the next dollar", () => {
  for (const [a, b, ss, extra] of [
    [184499, 65500, 15499.94, 0],
    [184500, 65500, 15500, 0],
    [184501, 65500, 15500, 0.01],
    [10000, 184501, 12059, 0],
    [184501, 184501, 22878, 1071.02],
  ]) {
    const bases = wageBases([
      { gross: a, premium: 0 },
      { gross: b, premium: 0 },
    ]);
    const tx = payroll(bases, "TX");
    assert.equal(tx.socialSecurity, ss);
    assert.equal(tx.additionalMedicare, extra);
    assert.equal(payroll(bases, "CA").disability, Math.round((a + b) * 1.3) / 100);
  }
});

test("only qualifying premium reduces both bases; deferrals and premiums cannot exceed pay", () => {
  const r = compare(advanced);
  assert.deepEqual(
    r.workers.map(w => [w.incomeWages, w.ficaWages]),
    [
      [99000, 107000],
      [37800, 37800],
    ],
  );
  assert.equal(r.premiumPaid, 4200);
  assert.equal(r.workers[1].treatmentOrigin, "User-entered");
  assert.equal(
    wageBases([{ gross: 100000, premium: 0, traditional: 50000 }, { gross: 0 }])[0].traditional.value,
    24500,
  );
  assert.deepEqual(
    wageBases([{ gross: 100, traditional: 10 }, { gross: 0 }]).map(w => w.ficaWages),
    [0, 0],
  );
  assert.equal(wageBases([{ gross: 0 }, { gross: 0 }])[0].premium.value, 0);
  assert.deepEqual(
    wageBases([{ gross: 10000 }, { gross: 15000 }]).map(w => w.premium.value),
    [0, 7471],
  );
});

test("home quantities travel with the family; clearing a home entry restores the sourced default", () => {
  const orig = compare(basic);
  assert.equal(orig.quantities.spending.value, 839 / 0.0625);
  assert.equal(orig.quantities.miles.value, 27670);
  assert.equal(orig.quantities.homeValue.value, 318100);
  assert.equal(orig.quantities.spending.estimated, true);
  const caHome = compare(changeHome(basic, "CA"));
  assert.equal(caHome.quantities.spending.value, 866 / 0.0725);
  assert.equal(caHome.quantities.miles.value, 20278);
  assert.equal(caHome.quantities.homeValue.value, 770700);
  const zero: Scenario = {
    ...basic,
    homeOverrides: { state: "TX", year: 2026, propertyBill: 0, salesPercent: 0, cityPercent: 1 },
  };
  const [home, ...dest] = compare(zero).bars;
  assert.equal(home.charges.property, 0);
  assert.equal(home.rates.property.origin, "User-entered");
  assert.equal(home.charges.city, 649.71);
  assert.deepEqual(dest, orig.bars.slice(1));
  for (const h of [
    changeHome(changeHome(zero, "NY"), "TX"),
    { ...zero, homeOverrides: { ...zero.homeOverrides, state: "NY" as const, year: 2026 } },
    { ...zero, homeOverrides: { ...zero.homeOverrides, state: "TX" as const, year: 2025 } },
  ]) {
    assert.deepEqual(compare(h).bars, orig.bars);
  }
  const moved = compare(changeHome(advanced, "CA"));
  assert.deepEqual(moved.quantities, compare(advanced).quantities);
  assert.equal(moved.bars[2].rates.city.origin, "Default");
  assert.equal(moved.bars[2].rates.city.estimated, true);
  assert.equal(compare({ ...basic, miles: 0 }).bars[2].charges.federalGas, 0);
});

test("unsupported elections and income ranges produce a subtotal; override percentages accept zero through 100", () => {
  assert.deepEqual(
    compare(cap).bars.map(b => b.total),
    [null, null, null],
  );
  const h: Scenario = { ...basic, homeOverrides: { state: "TX", year: 2026, propertyBill: 40000, salesPercent: 100 } };
  assert.equal(compare(h).bars[0].total, null);
  assert.equal(compare(h).bars[0].charges.sales, 13424);
  assert.deepEqual(
    compare({ ...basic, workers: [{ gross: 50000, traditional: 1000 }, { gross: 15000 }] }).bars[0].gaps,
    ["Saver’s credit"],
  );
  for (const value of [-1, 101, Infinity, NaN]) {
    assert.throws(
      () => compare({ ...basic, homeOverrides: { state: "TX", year: 2026, countyPercent: value } }),
      RangeError,
    );
  }
  assert.throws(() => compare({ ...basic, spending: -1 }), RangeError);
});
