import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import type { Parameter } from "../../../src/us/data/schema.ts";
import { amount, column, fields, filingStatuses, operativeTopPercent, params, programs } from "./data-helpers.ts";

// Independent form worksheets are witnesses for the collected contract, not a production US engine.
test("CA2026 YCTC/FYTC preserve1229 at28358 and first reach zero at34051", () => {
  const p = params(column("CA").incomeTax.credits, "ca-young-child-credit");
  assert.equal(p["phaseout-intermediate-rounding"], "truncate");
  assert.equal(p["final-credit-rounding"], "nearest-whole-dollar");
  const truncate = (n: number, precision: Parameter) => {
    const scale = 10 ** amount(precision);
    return Math.floor((n + Number.EPSILON) * scale) / scale;
  };
  const credit = (earnings: number) => {
    if (earnings >= amount(p["phaseout-end-exclusive"])) return 0;
    const excess = Math.max(0, earnings - amount(p["phaseout-start"]));
    const line26 = truncate(excess / amount(p["phaseout-step"]), p["phaseout-quotient-decimals"]);
    const line27 = truncate(line26 * amount(p["phaseout-reduction"]), p["phaseout-reduction-decimals"]);
    const remaining = Math.max(0, amount(p.maximum) - line27);
    return remaining > 0 && remaining < 1 ? amount(p["positive-credit-minimum"]) : Math.round(remaining);
  };
  assert.equal(credit(28357), 1229);
  assert.equal(credit(28358), 1229);
  assert.equal(credit(28360), 1228);
  assert.equal(credit(28457), 1207);
  assert.equal(credit(34018), 7);
  assert.equal(credit(34050), 1);
  assert.equal(credit(34051), 0);
  for (let earnings = 28357; earnings <= 34050; earnings++) assert.ok(credit(earnings) > 0);
  const foster = params(column("CA").incomeTax.credits, "ca-foster-youth-credit-unused");
  assert.equal(foster["model-enabled"], false);
  assert.equal(amount(foster["per-eligible-adult"]), 1229);
  assert.equal(amount(foster["phaseout-start"]), 28357);
  assert.equal(amount(foster["phaseout-end-exclusive"]), 34051);
  assert.equal(amount(foster["phaseout-reduction-two-adults"]), 43.16);
  const fosterCredit = (agi: number, adults: number) => {
    if (agi >= amount(foster["phaseout-end-exclusive"])) return 0;
    const excess = Math.max(0, agi - amount(foster["phaseout-start"]));
    const quotient = truncate(excess / amount(foster["phaseout-step"]), foster["phaseout-quotient-decimals"]);
    const rate = foster[adults === 2 ? "phaseout-reduction-two-adults" : "phaseout-reduction"];
    const reduction = truncate(quotient * amount(rate), foster["phaseout-reduction-decimals"]);
    const remaining = Math.max(0, adults * amount(foster["per-eligible-adult"]) - reduction);
    return remaining > 0 && remaining < 1 ? amount(foster["positive-credit-minimum"]) : Math.round(remaining);
  };
  for (const adults of [1, 2]) {
    assert.equal(fosterCredit(28358, adults), adults * 1229);
    assert.equal(fosterCredit(34050, adults), 1);
    assert.equal(fosterCredit(34051, adults), 0);
  }
});

test("CA published2026 CalEITC limits and all four maxima constrain the estimated658-row table", () => {
  const p = params(column("CA").incomeTax.credits, "ca-earned-income-credit");
  const columns = ["no-children", "one-child", "two-children", "three-plus-children"];
  const maxima = [313, 2088, 3447, 3878];
  const published = (datum: Parameter | undefined, expected: number) => {
    assert.equal(amount(datum), expected);
    assert.ok(datum && typeof datum === "object" && "evidence" in datum);
    assert.equal(datum.evidence.basis, "published");
    assert.equal(datum.evidence.estimated, false);
    assert.ok(datum.evidence.sources.includes("p4-w-ca-2026-manual"));
  };
  published(p["income-limit-inclusive"], 34050);
  published(p["investment-income-limit"], 4978);
  for (const [i, key] of columns.entries()) published(fields(p["maximum-credit"])[key], maxima[i]);
  assert.ok(Array.isArray(p.rows));
  const rows = p.rows.map(fields);
  const source = fs.readFileSync(
    new URL("../../../docs/verification/2026/sources/p4-w-ca-eitc.txt", import.meta.url),
    "utf8",
  );
  const original = source
    .split("\n")
    .filter(line => /^[\d,]+(?: \| [\d,]+){5}$/.test(line))
    .map(line => line.split(" | ").map(cell => Number(cell.replaceAll(",", ""))));
  assert.equal(original.length, 658);
  assert.equal(rows.length, 658);
  let previous = 0;
  for (const [i, row] of rows.entries()) {
    assert.equal(amount(row.from), previous + 1);
    // Independent published-endpoint reconciliation of the retained2025 table.
    assert.equal(amount(row.through), Math.round((original[i][1] * 34050) / 32900));
    for (const [j, key] of columns.entries()) {
      assert.equal(amount(row[key]), Math.round((original[i][j + 2] * maxima[j]) / [302, 2016, 3339, 3756][j]));
    }
    assert.ok(row.through && typeof row.through === "object" && "evidence" in row.through);
    assert.equal(row.through.evidence.estimated, true);
    previous = amount(row.through);
  }
  assert.equal(previous, 34050);
  const lookup = (income: number, investment: number, key: string) => {
    if (income > amount(p["income-limit-inclusive"]) || investment > amount(p["investment-income-limit"])) return 0;
    const row = rows.find(r => amount(r.from) <= income && amount(r.through) >= income);
    return row ? amount(row[key]) : 0;
  };
  for (const [j, key] of columns.entries()) {
    assert.equal(Math.max(...rows.map(row => amount(row[key]))), maxima[j]);
    assert.equal(lookup(34050, 4978, key), 1);
    assert.equal(lookup(34051, 4978, key), 0);
    assert.equal(lookup(10000, 4979, key), 0);
    assert.equal(lookup(0, 0, key), 0);
  }
});

test("CA reviewer single renter50000 case is913 income tax and650 SDI", () => {
  const ca = column("CA");
  const table = params(ca.incomeTax.schedule, "ca-published-tax-table").rows;
  assert.ok(Array.isArray(table));
  const base = params(ca.incomeTax.base, "ca-resident-base");
  const personal = params(ca.incomeTax.credits, "ca-exemption-credits");
  const renter = params(ca.housingCredits, "ca-renter-credit");
  const taxable = 50000 - amount(fields(base["standard-deduction"]).single);
  const row = table.map(fields).find(r => amount(r.from) <= taxable && amount(r.through) >= taxable);
  assert.ok(row);
  assert.ok(50000 <= amount(fields(renter["maximum-agi"]).single));
  assert.equal(
    amount(row.single) - amount(fields(personal.personal).single) - amount(fields(renter.amount).single),
    913,
  );
  const sdi = programs(ca.employeePayroll).find(p => p.id.includes("disability"));
  assert.ok(sdi);
  assert.equal(50000 * amount(sdi.params.rate), 650);
});

test("OR PaidLeave excludes5000 Section125 premium from75000 but retains401k deferrals", () => {
  const p = params(column("OR").employeePayroll, "or-paid-family-medical-leave");
  assert.equal(p["exclude-section125-health"], true);
  assert.equal(p["exclude-traditional401k"], false);
  const contribution = (wages: number, health: number, retirement: number) =>
    Math.min(
      amount(p["wage-cap"]),
      wages - (p["exclude-section125-health"] ? health : 0) - (p["exclude-traditional401k"] ? retirement : 0),
    ) * amount(p["employee-rate"]);
  assert.equal(contribution(75000, 5000, 10000), 420);
  assert.equal(contribution(200000, 5000, 10000), 1107);
});

test("OR2026 ODOT load-fee equivalent adds0.001 per gallon to0.40 excise", () => {
  const g = column("OR").driving.gasoline;
  assert.equal(g.status, "available");
  if (g.status !== "available") throw new Error("fuel unavailable");
  assert.equal(g.periods.length, 1);
  assert.equal(amount(g.periods[0].rate), 0.401);
  assert.equal(g.periods[0].rate.status, "available");
  if (g.periods[0].rate.status !== "available") throw new Error("rate unavailable");
  assert.equal(g.periods[0].rate.evidence.estimated, true);
  assert.ok(g.periods[0].rate.evidence.sources.includes("p4-w-or-load-fee"));
});

test("WA precedingDecember31 age and all39 county local levies include Mason995 example", () => {
  const p = params(column("WA").housingCredits, "wa-senior-property-exemption");
  assert.equal(p["age-reference"], "preceding-december-31");
  const qualifies = (yearEndAge: number) => yearEndAge - amount(p["year-end-age-offset"]) >= amount(p["minimum-age"]);
  assert.equal(qualifies(61), false); // Turns61 in2026, first eligible by age in2027.
  assert.equal(qualifies(62), true);
  const counties = p["county-weights-and-limits"];
  assert.ok(Array.isArray(counties));
  assert.equal(counties.length, 39);
  for (const county of counties.map(fields)) {
    assert.ok(amount(county["local-regular-rate"]) > 0);
    assert.ok(amount(county["local-excess-rate"]) > 0);
  }
  const mason = counties.map(fields).find(c => c.county === "county-045");
  assert.ok(mason);
  assert.equal(500000 * amount(mason["local-excess-rate"]), 995);
  const exemptValue = Math.max(
    amount(p["lowest-tier-minimum-exempt-value"]),
    500000 * amount(p["lowest-tier-exempt-fraction"]),
  );
  assert.equal(exemptValue * amount(mason["local-regular-rate"]), 1116);
  // Mason has no separately recorded fully exempt regular component; both excess components remain.
  assert.equal(
    Math.round(500000 * (amount(p["state-part2-rate-proxy"]) + amount(mason["local-excess-rate"])) * 100) / 100,
    1400.96,
  );
});

test("WA King parks senior exemption adds116.45 or34.13 weighted at75000 income without duplicating partial relief", () => {
  const p = params(column("WA").housingCredits, "wa-senior-property-exemption");
  assert.ok(Array.isArray(p["county-weights-and-limits"]));
  const king = p["county-weights-and-limits"].map(fields).find(c => c.county === "county-033");
  assert.ok(king);
  assert.ok(Array.isArray(king["income-thresholds"]));
  const [it1, it2, it3] = king["income-thresholds"].map(amount);
  assert.ok(75000 > it2 && 75000 <= it3);
  assert.ok(62 - amount(p["year-end-age-offset"]) >= amount(p["minimum-age"]));
  const fullRate = amount(king["local-fully-exempt-regular-rate"]);
  const partialRate = amount(king["local-regular-rate"]) - fullRate;
  const cents = (n: number) => Math.round(n * 100) / 100;
  const baseRate = amount(p["state-part2-rate-proxy"]) + amount(king["local-excess-rate"]);
  const relief = (income: number, bill: number, parks: boolean) => {
    if (income > it3) return 0;
    const partialValue =
      income <= it1
        ? Math.min(
            500000,
            Math.max(amount(p["lowest-tier-minimum-exempt-value"]), 500000 * amount(p["lowest-tier-exempt-fraction"])),
          )
        : income <= it2
          ? Math.min(
              500000,
              amount(p["middle-tier-maximum-exempt-value"]),
              Math.max(
                amount(p["middle-tier-minimum-exempt-value"]),
                500000 * amount(p["middle-tier-exempt-fraction"]),
              ),
            )
          : 0;
    return Math.min(
      bill,
      500000 * (baseRate + (parks ? fullRate : 0)) +
        partialValue *
          (amount(p["state-part1-rate-proxy"]) + (parks ? partialRate : amount(king["local-regular-rate"]))),
    );
  };
  assert.equal(cents(500000 * fullRate), 116.45);
  assert.equal(cents((relief(75000, 10000, true) - relief(75000, 10000, false)) * amount(king.weight)), 34.13);
  assert.equal(cents(relief(75000, 10000, true) - relief(75000, 10000, false)), 116.45);
  // The parks component already received partial relief below IT2; subtract that overlap.
  assert.equal(cents(relief(60000, 10000, true) - relief(60000, 10000, false)), 46.58);
  assert.equal(cents(relief(72000, 10000, true) - relief(72000, 10000, false)), 100.15);
  assert.equal(relief(84001, 10000, true), 0);
  assert.equal(relief(75000, 100, true), 100);
});

test("AZ ordinary state income tax fits within10000 SALT cap and saves100 on4000", () => {
  const az = column("AZ"),
    p = params(az.incomeTax.base, "az-resident-base");
  const deduction = (property: number, stateIncome: number) =>
    Math.min(amount(p["itemized-salt-cap"]), property + (p["itemized-state-income-tax-allowed"] ? stateIncome : 0));
  const rate = amount(params(az.incomeTax.schedule, "az-flat-income-tax").rate);
  assert.equal((deduction(5000, 4000) - deduction(5000, 0)) * rate, 100);
  assert.equal(deduction(9000, 4000), 10000);
});

test("ID4000 after-tax health premiums save212 with standard election and never duplicate itemized medical", () => {
  const id = column("ID"),
    p = params(id.incomeTax.base, "id-aftertax-health-deduction");
  assert.equal(p["aftertax-health-premiums-deductible"], true);
  assert.equal(p["standard-election-reduces-for-federal-itemization"], false);
  assert.equal(p["medical-allocation"], "health-premiums-first-then-long-term-care");
  const additional = (itemizes: boolean, agi: number, health: number, otherMedical: number, section125 = false) => {
    if (section125) return 0;
    const medical = itemizes ? Math.max(0, health + otherMedical - agi * amount(p["medical-agi-floor"])) : 0;
    return health - Math.min(health, medical);
  };
  const rate = amount(params(id.incomeTax.schedule, "id-flat-income-tax").rate);
  assert.equal(additional(false, 75000, 4000, 0) * rate, 212);
  assert.equal(additional(false, 75000, 4000, 10000), 4000);
  assert.equal(additional(true, 40000, 4000, 0), 3000);
  assert.equal(additional(true, 40000, 4000, 2000), 1000);
  assert.equal(additional(true, 40000, 4000, 5000), 0);
  assert.equal(additional(false, 75000, 4000, 0, true), 0);
});

test("UT qualifying newborn receives two2167 exemptions, adding130.02 before phaseout/rounding", () => {
  const p = params(column("UT").incomeTax.credits, "ut-taxpayer-credit");
  const count = (age: number) =>
    age === amount(p["newborn-age-at-year-end"]) ? amount(p["birth-year-dependent-multiplier"]) : 1;
  assert.equal(count(0), 2);
  assert.equal(count(1), 1);
  assert.equal((count(0) - count(1)) * amount(p["dependent-exemption"]), 2167);
  assert.equal(
    Math.round((count(0) - count(1)) * amount(p["dependent-exemption"]) * amount(p["credit-rate"]) * 100) / 100,
    130.02,
  );
});

test("WY actual100 bill overrides ACS and caps qualifying county-weighted refund at75", () => {
  const p = params(column("WY").housingCredits, "wy-property-tax-refund");
  assert.equal(p["bill-basis"], "resolved-actual-override-or-acs-default");
  const counties = p["county-weights-and-limits"];
  assert.ok(Array.isArray(counties));
  let refund = 0;
  for (const c of counties.map(fields)) {
    const cap = amount(c["refund-cap"]);
    refund += Math.min(100 * amount(p["fraction-of-bill"]), cap) * amount(c.weight);
  }
  assert.ok(Math.abs(refund - 75) < 1e-10);
  assert.equal(p["skip-if-actual-bill-includes-relief"], true);
});

test("HI PHC caps employee-only cost at1.5% while retaining dependent cost separately", () => {
  const p = params(column("HI").employeePayroll, "hi-prepaid-health-premium-limit");
  assert.equal(p["cap-scope"], "employee-only-coverage");
  assert.equal(p["dependent-coverage-cap-applies"], false);
  const premium = (gross: number, singleWorker: number, dependent: number, actualSinglePlan: number) =>
    Math.min(
      singleWorker,
      gross * amount(p["health-premium-rate-cap"]),
      actualSinglePlan * amount(p["health-premium-share-cap"]),
    ) + dependent;
  assert.equal(premium(75000, 1672, 5799, 9325), 6924);
  assert.equal(premium(75000, 1672, 0, 9325), 1125);
  assert.equal(premium(75000, 1672, 5799, 1000), 6299);
  assert.match(String(p["dependent-premium-assumption"]), /7\(b\).*at least half/);
  assert.match(String(p["dependent-premium-assumption"]), /net of employer payment/);
  assert.match(String(p["dependent-premium-assumption"]), /do not.*halve it again/);
  // For a7(b) plan,5799 is the worker share; matching employer payment means11598 total dependent cost.
  const dependentPlanCost = 11598;
  const employerShare = 5799;
  assert.equal(premium(75000, 1672, dependentPlanCost - employerShare, 9325), 6924);
  assert.equal(p["tax-line-item"], false);
});

test("WA0.3% wholesale tax uses3.13 price forecast, adding0.00939 throughout2026", () => {
  const g = column("WA").driving.gasoline;
  assert.equal(g.status, "available");
  if (g.status !== "available") throw new Error("fuel unavailable");
  const bases = [0.554 + (1.48 + 0.04 + 0.01) / 42, 0.565 + (1.49 + 0.04 + 0.01) / 42];
  for (const [i, period] of g.periods.entries()) {
    assert.ok(Math.abs(amount(period.rate) - bases[i] - 0.00939) < 1e-12);
    assert.equal(period.rate.status, "available");
    if (period.rate.status !== "available") throw new Error("rate unavailable");
    assert.ok(period.rate.evidence.sources.includes("p4-w-wa-petroleum-tax"));
    assert.ok(period.rate.evidence.sources.includes("p4-w-wa-wholesale-price"));
    assert.equal(period.rate.evidence.estimated, true);
  }
});

test("HI food and WY no-income prior-year evidence explicitly mark2026 carryforward", () => {
  const hi = programs(column("HI").incomeTax.credits).find(p => p.id === "hi-refundable-food-excise");
  assert.ok(hi);
  assert.equal(hi.evidence.estimated, true);
  assert.match(hi.evidence.derivation ?? "", /2025.*2026/);
  for (const p of programs(column("WY").incomeTax.schedule)) {
    assert.equal(p.evidence.estimated, true);
    assert.match(p.evidence.derivation ?? "", /2025.*2026/);
  }
});

test("operative top-rate reference detects each of reviewer's seven-state mutations and CA surcharge", () => {
  for (const code of ["AZ", "HI", "ID", "MT", "NM", "OR", "UT", "CA"]) {
    for (const status of filingStatuses) {
      const copy = structuredClone(column(code));
      const expected = operativeTopPercent(copy, status);
      const applicable = programs(copy.incomeTax.schedule).filter(p => p.filingStatuses.includes(status));
      const p =
        code === "CA"
          ? applicable.find(p => p.id === "ca-behavioral-health-tax")
          : applicable.find(p => /-schedule-|-flat-income-tax$/.test(p.id));
      assert.ok(p);
      const rate = Array.isArray(p.params.brackets) ? fields(p.params.brackets.at(-1)).rate : p.params.rate;
      assert.ok(rate && typeof rate === "object" && "value" in rate);
      rate.value += 0.001;
      assert.notEqual(operativeTopPercent(copy, status), expected, `${code}/${status}`);
    }
  }
});
