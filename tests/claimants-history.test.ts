import assert from "node:assert/strict";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { compute, household } from "../src/engine/household.ts";
import { blank, type Household, type Person } from "../src/engine/types.ts";

// Independent feature goldens: annual constants and arithmetic from the reviewed form-line worksheets in
// docs/verification/241-history/{SK,NS,NU,NB,NL,PE}.md. No capture mode or runtime-data-derived expectations.
// Other income avoids payroll/tuition inputs. Reduction cases disable personal credits to isolate the form's
// claimant, unused balance and FTC order. Both adults have positive income in the main cases for every province.
const years = [2019, 2020, 2021, 2022, 2023, 2024];
const sk = [
  [16065, 6094, 45225],
  [16065, 6094, 45225],
  [16225, 6155, 45677],
  [16615, 6303, 46773],
  [17661, 6700, 49720],
  [18491, 7015, 52057],
];
const nu = [
  [16000, 45414],
  [16304, 46277],
  [16467, 46740],
  [16862, 47862],
  [17925, 50877],
  [18767, 53268],
];
// NB428 basic/spouse amounts and base thresholds, NL428 family maxima, PE428 base thresholds.
const reductions = [
  [665, 17130, 1324, 17000],
  [678, 17455, 1338, 18000],
  [684, 17840, 1343, 19000],
  [701, 19177, 1380, 20000],
  [746, 20385, 1459, 20750],
  [781, 21343, 1518, 21500],
];
const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${label}: ${actual} != ${expected}`);
const input = (people: Partial<Person>[], extra: Partial<Household> = {}): Household => ({
  people: people.map(p => ({ ...blank(0), ...p })),
  active: 0,
  spouse: true,
  adults: 2,
  kids: 0,
  under6: 0,
  useBpa: true,
  whRate: 1,
  useCredits: false,
  homeValue: 0,
  rent: 0,
  monthlySpending: 0,
  ...extra,
});

for (const [i, year] of years.entries()) {
  const y = loadYear(year);
  const province = (code: string) => {
    const p = y.provinces.find(p => p.code === code);
    assert.ok(p);
    return p;
  };
  const run = (code: string, hh: Household) => {
    const p = province(code);
    const result = household(y, p, hh);
    near(household(y, p, { ...hh, people: [...hh.people].reverse() }).prov, result.prov, "spouse reversal");
    return result;
  };

  for (const code of ["SK", "NU"]) {
    const [basic, child, ceiling, rate, secondRate] =
      code === "SK" ? [...sk[i], 0.105, 0.125] : [nu[i][0], 1200, nu[i][1], 0.04, 0.07];
    // S2 capacity is donor tax / first rate less BPA (no contributions); the receiver is in the first band.
    for (const capacity of [0, 600, child - 1, child, child + 1]) {
      test(`${year} ${code}: S2 capacity ${capacity}, full/partial/zero unused child base`, () => {
        const result = run(code, input([{ oth: basic + capacity }, { oth: 35000 }], { kids: 1, under6: 1 }));
        const [donor, receiver] = result.list;
        const unused = Math.max(0, child - capacity);
        near(donor.kidAmt, child, "lower-income initial claim");
        near(receiver.kidAmt, 0, "receiver has no second initial claim");
        near(donor.pKid, Math.min(child, capacity) * rate, "own child credit");
        near(receiver.breakdown.childTransfer.base, unused, "S2 final line");
        near(receiver.pKid, unused * rate, "line 58640 converted to credit");
        near(donor.prov, Math.max(0, capacity - child) * rate, "donor tax");
      });
    }
    test(`${year} ${code}: upper-bracket S2 uses bracket tax, excluding donor FTC`, () => {
      // Ten child bases leave a transfer even when the donor is above the first band. A fully credited foreign
      // return still consumes S2 capacity: neither dividends nor FTC appears in the schedule's subtraction.
      const hh = input([{ fd: 60000 }, { oth: 100000 }], { kids: 10, under6: 10 });
      const result = run(code, hh);
      const bracketTax = ceiling * rate + (60000 - ceiling) * secondRate;
      const capacity = bracketTax / rate - basic;
      const unused = Math.max(0, 10 * child - capacity);
      near(result.list[0].kidAmt, 10 * child, "whole initial claim");
      near(result.list[1].breakdown.childTransfer.base, unused, "bracket-equivalent S2 capacity");
      near(result.list[0].prov, 0, "donor final tax cannot measure unused base");
    });
    test(`${year} ${code}: tied child claims minimize final tax after FTC`, () => {
      const result = run(code, input([{ fd: 35000 }, { oth: 35000 }], { kids: 1, under6: 1 }));
      near(result.list[0].kidAmt, 0, "foreign-credited spouse cannot use child credit");
      near(result.list[1].kidAmt, child, "whole tied claim on domestic spouse");
      near(result.list[1].pKid, child * rate, "usable tied child credit");
    });
  }

  for (const code of ["NS", "PE"]) {
    const basic = code === "NS" ? 11481 : [9160, 10000, 10500, 11250, 12750, 13500][i];
    const rate = code === "NS" ? 0.0879 : year === 2024 ? 0.0965 : 0.098;
    for (const capacity of [0, 600, 1199, 1200, 1201]) {
      test(`${year} ${code}: nontransferable child capacity ${capacity}`, () => {
        const hh = input([{ oth: basic + capacity }, { oth: 60000 }], { kids: 1, under6: 1 });
        const result = run(code, hh);
        near(result.list[0].kidAmt, 1200, "lower-net-income claimant");
        near(result.list[0].pKid, Math.min(capacity, 1200) * rate, "limited child credit");
        near(result.list[1].pKid, 0, "unused child amount cannot transfer");
        near(result.list[1].breakdown.childTransfer.base, 0, "no S2 child base");
        const withoutChild = household(y, province(code), { ...hh, kids: 0, under6: 0 });
        near(withoutChild.prov - result.prov, Math.min(capacity, 1200) * rate, "household savings");
      });
    }
    test(`${year} ${code}: tied net incomes elect child claim using final tax`, () => {
      const result = run(code, input([{ fd: 30000 }, { oth: 30000 }], { kids: 1, under6: 1 }));
      near(result.list[0].kidAmt, 0, "fully foreign-credited spouse should not claim");
      near(result.list[1].kidAmt, 1200, "usable tied claim");
      near(result.list[1].pKid, 1200 * rate, "full child value");
    });
  }

  const [nbAmount, nbThreshold, nlMaximum, peThreshold] = reductions[i];
  for (const code of ["NB", "NL", "NS"]) {
    test(`${year} ${code}: single-return reduction follows FTC`, () => {
      const rate = code === "NS" ? 0.0879 : code === "NL" ? 0.087 : year >= 2021 ? 0.094 : 0.0968;
      const reduction =
        code === "NS"
          ? 50
          : code === "NL"
            ? [850, 859, 862, 886, 936, 974][i]
            : nbAmount - 0.03 * Math.max(0, 20000 - nbThreshold);
      const result = household(y, province(code), input([{ oth: 12000, fd: 8000 }], { adults: 1, useBpa: false }));
      near(result.list[0].pFtc, 8000 * rate, "T2036 uses tax before reduction");
      near(result.list[0].lowRed, reduction, "single entitlement after FTC");
      near(result.prov, 12000 * rate - reduction, "single tax");
    });
  }
  for (const code of ["NB", "NL"]) {
    test(`${year} ${code}: unused reduction transfers after FTC, counted once`, () => {
      const rate = code === "NL" ? 0.087 : year >= 2021 ? 0.094 : 0.0968;
      const reduction = code === "NL" ? nlMaximum : 2 * nbAmount - 0.03 * (28000 - nbThreshold);
      // High spouse: 16,000 × rate; half foreign → T2036 removes half, leaving 8,000 × rate.
      // Federal withholding remaining at 100% exceeds that cap in every year. The low spouse has no FTC.
      const result = run(code, input([{ oth: 12000 }, { oth: 8000, fd: 8000 }], { useBpa: false }));
      const usedByHigh = Math.min(reduction, 8000 * rate);
      const transferred = reduction - usedByHigh;
      const usedByLow = Math.min(12000 * rate, transferred);
      near(result.list[1].pFtc, 8000 * rate, "FTC before reduction");
      near(result.list[1].lowRed, usedByHigh, "original reduction used");
      near(result.list[0].lowRed, usedByLow, "unused reduction used by receiver");
      near(result.prov, 20000 * rate - usedByHigh - usedByLow, "family tax");
    });
  }
  test(`${year} NS: family reduction election follows FTC and has no transfer`, () => {
    const result = run("NS", input([{ oth: 12000 }, { fd: 16000 }], { useBpa: false, kids: 2 }));
    // NS428 family base 300 + 300 + 2 × 165, less 5% × (28,000 - 15,000) = 280.
    near(result.list[0].lowRed, 280, "elect low-income spouse with usable tax");
    near(result.list[1].lowRed, 0, "foreign-credited spouse uses no reduction");
    near(result.prov, 12000 * 0.0879 - 280, "tax after election");
    const limited = run("NS", input([{ oth: 4000 }, { oth: 5000 }], { useBpa: false }));
    near(limited.list[0].lowRed, 0, "no unused transfer to lower spouse");
    near(limited.list[1].lowRed, 5000 * 0.0879, "higher spouse absorbs only own tax");
    near(limited.prov, 4000 * 0.0879, "unused family reduction is lost");
  });
  test(`${year} PE: elect reduction before FTC independently of child claimant`, () => {
    const rate = year === 2024 ? 0.0965 : 0.098;
    const reduction = 700 - 0.05 * (28000 - peThreshold);
    const result = run("PE", input([{ oth: 12000 }, { fd: 16000 }], { useBpa: false }));
    near(result.list[0].lowRed, reduction, "elect domestic spouse");
    near(result.list[1].lowRed, 0, "preserve foreign credit");
    near(result.list[1].pFtc, 16000 * rate, "FTC after legal reduction election");
    near(result.prov, 12000 * rate - reduction, "minimum final household tax");
    // Both returns have insufficient capacity for the $700 entitlement; transfer may exhaust both, not refund.
    const limited = run("PE", input([{ oth: 3500 }, { oth: 3600 }], { useBpa: false }));
    near(limited.list[0].lowRed, 3500 * rate, "incoming unused reduction");
    near(limited.list[1].lowRed, 3600 * rate, "original claimant's reduction");
    near(limited.prov, 0, "non-refundable household floor");
  });
}

// Frozen independently calculated examples of changed single-return golden cells. The README gives each
// original form line, payroll deduction, FTC fraction and next-$100 calculation (Decimal arithmetic).
for (const [code, wage, kids, current, previous] of [
  ["NB", 25000, 0, 0.3136305053305542, 0.3306590579529475],
  ["NL", 25000, 0, 0.4360934966241486, 0.4399151399706795],
  ["NS", 30000, 2, 0.4773259878078193, 0.4777247702530751],
] as const) {
  test(`2019 ${code}: independently recalculated single foreign-dividend marginal golden`, () => {
    const y = loadYear(2019);
    const p = y.provinces.find(p => p.code === code);
    assert.ok(p?.claimants?.lowIncomeReduction);
    const hh = input([{ ord: wage }], { adults: 1, kids, useCredits: code !== "NS", whRate: 0.15 });
    near(compute(y, p, hh).margBy.fd, current, "correct form ordering");
    const wrong = structuredClone(p);
    assert.ok(wrong.claimants?.lowIncomeReduction);
    wrong.claimants.lowIncomeReduction.order = "before-foreign-tax-credit";
    near(compute(y, wrong, hh).margBy.fd, previous, "obsolete ordering reproduces old golden");
  });
}
