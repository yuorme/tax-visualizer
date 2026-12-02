import assert from "node:assert/strict";
import test from "node:test";
import type { Parameter } from "../../../src/us/data/schema.ts";
import { amount, column, fields, filingStatuses, operativeTopPercent, params, programs } from "./data-helpers.ts";

// Independent form worksheets are witnesses for the collected contract, not a production US engine.
test("CA Form3514 lines26–28 preserve1229 at28358 and truncate both intermediate results", () => {
  const p = params(column("CA").incomeTax.credits, "ca-young-child-credit");
  assert.equal(p["phaseout-intermediate-rounding"], "truncate");
  assert.equal(p["final-credit-rounding"], "nearest-whole-dollar");
  const truncate = (n: number, precision: Parameter) => {
    const scale = 10 ** amount(precision);
    return Math.floor((n + Number.EPSILON) * scale) / scale;
  };
  const credit = (earnings: number) => {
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
  assert.equal(credit(34017), 1);
  assert.equal(credit(34018), 0);
  const foster = params(column("CA").incomeTax.credits, "ca-foster-youth-credit-unused");
  assert.equal(foster["model-enabled"], false);
  assert.equal(amount(foster["phaseout-reduction-two-adults"]), 43.42);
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
  // At the highest qualifying income tier there is no regular-levy relief, but both excess components remain.
  assert.equal(
    Math.round(500000 * (amount(p["state-part2-rate-proxy"]) + amount(mason["local-excess-rate"])) * 100) / 100,
    1400.96,
  );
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
