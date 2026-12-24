import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import tables from "../../../data/us/2026/ny-pension-tables.json" with { type: "json" };
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { nyInterior } from "../../../src/us/engine/state/ny-tables.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./blanks.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NY") };
const source = readFileSync(
  new URL("../../../docs/verification/2026/sources/p858-ny-table.txt", import.meta.url),
  "utf8",
);
const extracted = source
  .replaceAll(",", "")
  .split("\n")
  .filter(line => /^\d+( \| \d+){4}$/.test(line))
  .map(line => line.split(" | ").map(Number));
test("Both IT-201 tables match every published band and filing status", () => {
  assert.deepEqual([...tables.state, ...tables.city], extracted);
});
const joint = "married-filing-jointly";
function couple(wages: number, first: number, second: number, unclassified = false) {
  const s = household("US-NY", { status: joint, wages: [wages, 0], adultAge: 70 });
  for (const [i, a] of s.filingUnit.adults.entries()) {
    Object.assign(a, {
      annualQualifyingPension: i ? second : first,
      ...(unclassified && { nyPension: "unclassified" }),
    });
  }
  return s;
}
function mixed(wages: number, first: number, second: number, kids = true) {
  const s = couple(wages, first, second);
  if (kids) s.filingUnit.dependents = [child(2), child(7)];
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { age: 59, nyPension: "ordinary", nyDisabilityPay: 0 });
  Object.assign(b, { age: 55, nyPension: "ineligible", nyDisabilityPay: second, nyDisabilityLine5: 0 });
  return s;
}
function tax(s: ReturnType<typeof household>) {
  return calculateHousehold(s, data).results[0].tax;
}
function gaps(result: ReturnType<typeof tax>) {
  assert.equal(result.status, "incomplete");
  return JSON.stringify(result.gaps);
}
test("Both blank and unclassified shares use the filing tables for the displayed answer too", () => {
  for (const { wages, pension, total } of golden.retired) {
    for (const kind of [false, true]) {
      const result = tax(couple(wages, pension, pension, kind));
      assert.equal(result.netYearlyTax === null ? null : Number(result.netYearlyTax.toFixed(2)), total);
      if (total === null) assert.match(gaps(result), /nyPension/);
    }
  }
});
test("A timing answer and line 1h move the two ends of the same signed range", () => {
  // $14.68 across both blanks. Adding the $5.74 payroll range would overstate it.
  assert.equal(tax(mixed(20000, 50, 75)).status, "complete");
  const s = mixed(20000, 140, 75);
  const missing = tax(s);
  assert.equal(missing.netYearlyTax, golden.family);
  assert.match(JSON.stringify(missing.gaps), /disabilityLine1h/);
  const implicit = mixed(20000, 140, 75);
  delete implicit.filingUnit.adults[1].nyDisabilityPay;
  delete implicit.filingUnit.adults[1].nyDisabilityLine5;
  assert.match(gaps(tax(implicit)), /nyDisabilityPay/);
  s.filingUnit.adults[1].disabilityLine1h = 0;
  assert.equal(tax(s).status, "complete");
});
test("The school reduction can put the minimum inside a tax table row", () => {
  const s = mixed(49141, 100, 109, false);
  s.filingUnit.adults[1].disabilityLine1h = 109;
  const missing = tax(s);
  assert.equal(missing.netYearlyTax, golden.interior);
  assert.match(JSON.stringify(missing.gaps), /disabilityPayrollExempt/);
  // A blank class puts the common result at the low end instead. The high
  // end of a trial must still enter the comparison with taxable sick pay.
  const other = mixed(49141, 100, 109, false);
  other.filingUnit.adults[0] = { ...couple(49141, 100, 109).filingUnit.adults[0] };
  other.filingUnit.adults[1].disabilityLine1h = 109;
  assert.match(gaps(tax(other)), /disabilityPayrollExempt/);
  s.filingUnit.adults[1].disabilityPayrollExempt = true;
  assert.equal(tax(s).status, "complete");
  const result = calculateHousehold(s, data).results[0].incomeTax;
  assert.ok(result.status === "complete");
  const base = result.value.stateReturn.bases[0];
  // round(.00228 × (income − 21600)) changes from 26 to 27 at 33,223.
  const shares = [
    ...nyInterior(data.jurisdictions[0], { ...base, subtractions: 100, taxableIncome: 33200 }, base, false),
  ];
  for (const income of [33222, 33223]) assert.ok(shares.includes(33300 - income));
});

// Independent joint IT-201 rows. The first three rows are short. The federal
// amount is constant across pension classes. Exhaust both recipients' shares.
const weight = (city: number, yonkers: number) => (8584629 * city + 212603 * yonkers) / 20002427;
const jointRow = (income: number) => Math.floor(income / 50) + 2;
const nys = (income: number) => extracted[jointRow(income)][3];
const nyc = (income: number) => extracted[1302 + jointRow(income)][3];
test("420 two-blank returns against full dollar grids, including payroll and ACTC", () => {
  let shown = 0;
  for (let i = 0; i < 420; i++) {
    let low = Infinity,
      high = -Infinity;
    const family = i >= 210;
    const wages = family ? 20000 + (i % 25) : 49000 + ((i * 37) % 1500);
    const a = family ? 30 + (i % 117) : 70 + (i % 76);
    const b = family ? 10 + ((i * 19) % 86) : 70 + ((i * 23) % 76);
    const s = family ? mixed(wages, a, b) : couple(wages, a, b, i % 2 === 1);
    for (let x = 0; x <= a; x++) {
      for (let y = 0; y <= b; y++) {
        let signed: number;
        if (family) {
          // x is the exclusion after 59½, y is the part of disability pay on 1h.
          const agi = wages + a + b - x,
            income = agi - 18050;
          const eic = Math.round((7316 * (2000 - Math.round((agi - 19999) / 5))) / 10000);
          signed =
            Math.max(0, nys(income) - 90) +
            weight(nyc(income) - 40 - eic - 125 - Math.round(income * 0.00171), 0) -
            y * 0.15;
        } else {
          const income = wages - 16050 + x + y;
          signed =
            nys(income) +
            weight(nyc(income) - 162 - Math.round((income - 21600) * 0.00228), Math.round(nys(income) * 0.1675));
        }
        low = Math.min(low, signed);
        high = Math.max(high, signed + (family ? y * 0.0765 : 0));
      }
    }
    const result = tax(s);
    assert.equal(result.status === "complete", high - low <= 15, JSON.stringify({ i, wages, a, b, low, high, result }));
    if (result.status === "complete") shown++;
  }
  assert.equal(shown, 134 + 122);
});
