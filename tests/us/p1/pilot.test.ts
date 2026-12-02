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
  // Line 7 rounds .58422 to .5842: 6191.194 + 332.60 × .5842 = 6385.49892.
  assert.equal(atAgi(136861).bars[2].stateIncome, 6385);
});

test("NY household credit Table 2 column 2 includes the upper AGI endpoint", () => {
  for (const [agi, credit] of [
    [27999, 45],
    [28000, 45],
    [28001, 25],
  ]) {
    assert.equal(atAgi(agi).bars[2].stateIncome, 466 - credit);
  }
});

test("the saver's credit gap includes $80,500 for a joint filer with a deferral", () => {
  for (const [agi, eligible] of [
    [80499, true],
    [80500, true],
    [80501, false],
  ] as const) {
    const { bars } = compare({
      ...basic,
      workers: [{ gross: agi + 1000, traditional: 1000, premium: 0 }, { gross: 0 }],
    });
    for (const bar of bars) {
      assert.deepEqual(bar.gaps, eligible ? ["Saver’s credit"] : []);
      assert.equal(bar.total === null, eligible);
    }
  }
});

test("the pilot completes all three worksheets through $150,000 AGI", () => {
  for (const agi of [149999, 150000, 150001]) {
    for (const bar of atAgi(agi).bars) {
      assert.deepEqual(bar.gaps, agi > 150000 ? ["Income outside pilot worksheets"] : []);
      assert.equal(bar.total === null, agi > 150000);
    }
  }
});

test("a $1.1M CA home at $150k AGI has a complete TX bar", () => {
  const [tx] = compare({ home: "CA", homeValue: 1100000, workers: [{ gross: 150000, premium: 0 }, { gross: 0 }] }).bars;
  assert.equal(tx.charges.property, 13697.12);
  assert.deepEqual(tx.gaps, []);
  assert.equal(tx.total, 42215.94);
});

test("the TX sales election uses the larger of the state-plus-local table and actual tax", () => {
  // $839 state + $839 × 2% / 6.25% = $1,107.48. The whole-dollar bill can tip the federal election.
  for (const bill of [31092, 31093]) {
    const [tx] = compare({
      ...basic,
      spending: 0,
      homeOverrides: { state: "TX", year: 2026, propertyBill: bill },
    }).bars;
    assert.equal(tx.charges.sales, 0);
    assert.deepEqual(tx.gaps, bill === 31093 ? ["Itemized election"] : []);
  }
  const [tx] = compare({
    ...basic,
    spending: 14000,
    homeOverrides: { state: "TX", year: 2026, propertyBill: 31092 },
  }).bars;
  assert.equal(tx.charges.sales, 1148);
  assert.deepEqual(tx.gaps, ["Itemized election"]);
});

test("only NY's state election tips when the home bill exceeds $16,050", () => {
  for (const bill of [16050, 16051]) {
    const bars = compare({ ...basic, home: "NY", homeOverrides: { state: "NY", year: 2026, propertyBill: bill } }).bars;
    assert.deepEqual(
      bars.map(b => b.gaps),
      [[], [], bill === 16051 ? ["Itemized election"] : []],
    );
    assert.equal(bars[2].total === null, bill === 16051);
  }
});

test("only after-tax premiums enter the medical deduction above the 7.5% floor", () => {
  // Same $60,000 AGI and $16,000 TX bill. Only the after-tax payment adds $25,000 − $4,500.
  for (const afterTax of [false, true]) {
    const {
      agi,
      bars: [tx],
    } = compare({
      ...basic,
      homeOverrides: { state: "TX", year: 2026, propertyBill: 16000 },
      workers: [{ gross: afterTax ? 60000 : 85000, premium: 25000, afterTax }, { gross: 0 }],
    });
    assert.equal(agi, 60000);
    assert.deepEqual(tx.gaps, afterTax ? ["Itemized election"] : []);
    assert.equal(tx.total === null, afterTax);
  }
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
  const capped = compare(cap).bars;
  assert.deepEqual(
    capped.map(b => b.total),
    [null, null, null],
  );
  assert.deepEqual(
    capped.map(b => b.subtotal),
    [25463.22, 27650.86, 29447.18],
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
