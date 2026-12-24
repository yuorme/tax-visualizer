import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import tables from "../../../data/us/2026/ny-pension-tables.json" with { type: "json" };
import { calculateFederalPayroll } from "../../../src/us/engine/federal/payroll.ts";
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

function omitted(wages: number, first: number, second: number, family = false) {
  const s = mixed(wages, first, second, family);
  delete s.filingUnit.adults[1].nyDisabilityPay;
  delete s.filingUnit.adults[1].nyDisabilityLine5;
  return s;
}

function signedJoint(income: number) {
  return (
    nys(income) + weight(nyc(income) - 162 - Math.round((income - 21600) * 0.00228), Math.round(nys(income) * 0.1675))
  );
}

test("Omitted disability answers include taxable pay and the interior minimum for either spouse", () => {
  for (const { wages, first, second, show, spread } of golden.omitted) {
    const bills = Array.from({ length: first + 1 }, (_, x) => signedJoint(wages + first + second - 16050 - x));
    assert.equal(Number((Math.max(...bills) - Math.min(...bills) + second * 0.0765).toFixed(5)), spread);
    const s = omitted(wages, first, second);
    for (let n = 0; n < 2; n++) {
      const result = tax(s);
      assert.equal(result.status === "complete", show);
      if (!show) assert.match(gaps(result), /nyDisabilityPay/);
      s.filingUnit.adults.reverse();
    }
  }
});

test("Explicit zero and line 1h stay fixed, but payroll No leaves the taxable portion open", () => {
  const s = omitted(50000, 1, 300);
  const [a, b] = s.filingUnit.adults;
  b.nyDisabilityLine5 = 0;
  assert.match(gaps(tax(s)), /nyDisabilityPay/);
  b.nyDisabilityPay = 0;
  assert.equal(tax(s).status, "complete");
  delete b.nyDisabilityPay;
  b.disabilityLine1h = 0;
  assert.equal(tax(s).status, "complete");
  delete b.nyDisabilityLine5;
  b.disabilityLine1h = 100;
  assert.equal(tax(s).status, "complete");
  b.disabilityLine1h = 300;
  const missing = gaps(tax(s));
  assert.match(missing, /disabilityPayrollExempt/);
  assert.match(missing, /nyDisabilityLine5/);
  assert.doesNotMatch(missing, /disabilityLine1h/);
  b.disabilityPayrollExempt = true;
  a.nyAfterBirthday = 1;
  const exempt = tax(s).netYearlyTax;
  assert.ok(exempt !== null);
  b.disabilityPayrollExempt = false;
  assert.match(gaps(tax(s)), /amount of disability pay subject to payroll taxes/);
  // The two possible payroll treatments still differ by $22.95.
  assert.equal(Number(payrollIncrease(s, 1, 300).toFixed(2)), 22.95);
});

// Change only the FICA bases. Federal line 1h is already in pension income.
function payrollIncrease(s: ReturnType<typeof household>, index: number, amount: number) {
  const { workers } = calculateHousehold(s, data).quantities;
  assert.ok(workers.status === "complete");
  const payroll = (pay: number) =>
    calculateFederalPayroll({
      filingUnit: s.filingUnit,
      workers: workers.value.map((w, i) =>
        i === index
          ? { ...w, socialSecurityWages: w.socialSecurityWages + pay, medicareWages: w.medicareWages + pay }
          : w,
      ),
      data: data.federal,
    }).reduce((sum, line) => sum + (line.amount ?? Number.NaN), 0);
  return payroll(amount) - payroll(0);
}

test("Payroll No and blank IT-221 line 5 leave the amount subject to payroll taxes unknown", () => {
  const s = household("US-NY", { wages: [61420], adultAge: 52 });
  const [a] = s.filingUnit.adults;
  Object.assign(a, {
    annualQualifyingPension: 1200,
    nyPension: "ineligible",
    nyDisabilityPay: 1200,
    disabilityLine1h: 1200,
    disabilityPayrollExempt: true,
  });
  const base = tax(s).netYearlyTax;
  assert.ok(base !== null);
  assert.equal(base.toFixed(2), "13897.36");
  a.disabilityPayrollExempt = false;
  for (const [pay, total] of [
    [600, "13943.26"],
    [1200, "13989.16"],
  ] as const)
    assert.equal((base + payrollIncrease(s, 0, pay)).toFixed(2), total);
  const missing = tax(s);
  assert.match(gaps(missing), /disabilityPayrollExempt.*amount of disability pay subject to payroll taxes/);
  assert.equal(missing.netYearlyTax, null);
  assert.equal(missing.eligibleForRanking, false);
  assert.equal(missing.knownTaxSubtotal.toFixed(2), "4995.16");
  const city = missing.lines.find(line => line.id === "city-income");
  assert.equal(city?.householdLocal, true);
  assert.equal(city?.status, "missing");
  assert.equal(city?.amount, undefined);
  for (const percent of [0, 1]) {
    const entered = tax({ ...s, homeOverrides: { home: "US-NY", year: 2026, cityEffectivePercentOfGross: percent } });
    const bill = entered.lines.find(line => line.id === "city-income");
    assert.equal(entered.status, "incomplete");
    assert.equal(bill?.householdLocal, undefined);
    assert.equal(bill?.amount?.toFixed(2), percent ? "614.20" : "0.00");
    assert.equal(entered.knownTaxSubtotal.toFixed(2), percent ? "5609.36" : "4995.16");
  }
  a.nyDisabilityLine5 = 0;
  assert.match(gaps(tax(s)), /disabilityPayrollExempt/);
  delete a.nyDisabilityLine5;
  a.disabilityLine1h = 100;
  assert.equal(tax(s).status, "complete");
});

test("ACTC spreads of $14.85, $15 and $15.15 when timing is settled", () => {
  for (const { pay, show } of golden.actc) {
    const s = omitted(20000, 1, pay, true);
    s.filingUnit.adults[0].nyAfterBirthday = 0;
    assert.equal(tax(s).status === "complete", show);
  }
});

test("320 full dollar grids with disability answers omitted and pension timing open", () => {
  for (let i = 0; i < 320; i++) {
    const family = i >= 160;
    const wages = family ? 20000 + (i % 25) : 49000 + ((i * 37) % 1500);
    const a = 1 + ((i * 13) % 149),
      b = 1 + ((i * 23) % (family ? 118 : 235));
    const s = omitted(wages, a, b, family);
    let low = Infinity,
      high = -Infinity;
    // FAGI excess exceeds both possible IT-221 claims. For every line 1
    // from zero through b, line 1h can run from zero through line 1.
    // Each (x,y) therefore covers all feasible line 1 and 5 answers at once.
    for (let x = 0; x <= a; x++) {
      const agi = wages + a + b - x;
      const income = agi - (family ? 18050 : 16050);
      const eic = Math.round((7316 * (2000 - Math.round((agi - 19999) / 5))) / 10000);
      const bill = family
        ? Math.max(0, nys(income) - 90) + weight(nyc(income) - 40 - eic - 125 - Math.round(income * 0.00171), 0)
        : signedJoint(income);
      for (let y = 0; y <= b; y++) {
        const signed = bill - (family ? y * 0.15 : 0);
        low = Math.min(low, signed);
        high = Math.max(high, signed + y * 0.0765);
      }
    }
    const result = tax(s);
    assert.equal(result.status === "complete", high - low <= 15, JSON.stringify({ i, wages, a, b, low, high }));
  }
});

test("Payroll just before an EIC table step can set the high end of a blank line 1h", () => {
  const s = omitted(1000, 0, 150);
  s.household.monthlyQualifyingRent = 0;
  s.filingUnit.adults[0].age = 55;
  // $49 of taxable pay is still in the first row. $150 earns $12 more
  // federal EIC and $4 more NYC credit. Together these span $17.47.
  assert.match(gaps(tax(s)), /nyDisabilityPay/);
  s.filingUnit.adults[1].annualQualifyingPension = 149;
  assert.equal(tax(s).status, "complete");
});

test("Both earners' inferred payroll bases combine, but declared amounts and eligibility limit them", () => {
  const s = couple(50000, 100, 100);
  const [a, b] = s.filingUnit.adults;
  for (const adult of [a, b]) Object.assign(adult, { age: 64, nyPension: "ineligible" });
  // FICA on $200 is $15.30. Neither recipient alone exceeds the limit.
  assert.match(gaps(tax(s)), /nyDisabilityPay/);
  b.nyDisabilityPay = 90;
  assert.equal(tax(s).status, "complete");
  delete b.nyDisabilityPay;
  b.age = 65;
  assert.equal(tax(s).status, "complete");
  b.age = 64;
  b.nyPension = "exempt";
  assert.equal(tax(s).status, "complete");
  b.nyPension = "ordinary";
  b.nyExemptPension = 95;
  assert.equal(tax(s).status, "complete");
});

test("Settled NY answers retain the federal payroll comparison for a nonexempt payment", () => {
  const s = mixed(50000, 1, 300, false);
  const [a, b] = s.filingUnit.adults;
  a.nyAfterBirthday = 0;
  b.disabilityPayrollExempt = false;
  b.disabilityLine1h = 100;
  assert.equal(tax(s).status, "complete");
  b.disabilityLine1h = 300;
  assert.match(gaps(tax(s)), /disabilityPayrollExempt/);
  delete b.disabilityPayrollExempt;
  assert.match(gaps(tax(s)), /disabilityPayrollExempt/);
});

test("An open IT-221 overlap and federal earnings enter the same comparison", () => {
  const s = household("US-NY", { wages: [0], adultAge: 61, entries: { monthlyQualifyingRent: 0 } });
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 18000,
    nyPension: "ordinary",
    nyIneligiblePension: 11000,
    nyDisabilityPay: 7000,
    nyDisabilityLine5: 5200,
  });
  const missing = gaps(tax(s));
  assert.match(missing, /nyDisabilityOverlap/);
  assert.match(missing, /disabilityLine1h/);
  assert.doesNotMatch(missing, /nyDisabilityPay|nyDisabilityLine5/);
});

test("Payroll up to the ACTC floor can set an interior maximum even without EIC", () => {
  const s = omitted(2480, 0, 115, true);
  s.household.monthlyQualifyingRent = 0;
  s.filingUnit.adults[0].eligibleSsn = false;
  // The first $20 adds $1.53 payroll before the earned route starts.
  // The last $95 can earn $14.25. Endpoints alone miss their $15.78 spread.
  assert.match(gaps(tax(s)), /nyDisabilityPay/);
  s.filingUnit.adults[1].annualQualifyingPension = 109;
  assert.equal(tax(s).status, "complete");
});

test("A known line 1h payment limits the exempt share of an unclassified pension", () => {
  const s = couple(50000, 0, 300, true);
  const b = s.filingUnit.adults[1];
  Object.assign(b, { age: 55, disabilityLine1h: 300, disabilityPayrollExempt: true });
  assert.equal(tax(s).status, "complete");
  b.disabilityLine1h = 0;
  assert.match(gaps(tax(s)), /nyPension/);
});
