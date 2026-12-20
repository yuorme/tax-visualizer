import test from "node:test";
import { context, preview } from "../../../../../scripts/us/acceptance/batch.ts";
import {
  acceptsRun,
  evaluateState,
  modeledAgreement,
  type Row,
  scoreCase,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { guardedCases, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { AppliedCredit, TaxLine } from "../../../../../src/us/contracts/stages.ts";
import { number, rows } from "../../../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../../../src/us/engine/household.ts";
import { profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("VT");

const ctx = context();
const evidence = readEvidence("VT");
const { runs, tables, checks, launch } = preview("VT", ctx);
const cases = guardedCases(new Set(["VT"]), launch, ctx.data);

function near(actual: number, expected: number, label: string) {
  assert.ok(assert.within(actual, expected, 0.0001), `${label}: ${actual} vs ${expected}`);
}

function amount(row: Row, field: string) {
  assert.match(row[field] ?? "", /^-?\d+\.\d{4}$/, field);
  return Number(row[field]);
}

test("VT prices the signed return, every charge and each credit in Addison and statewide", () => {
  assert.equal(cases.length, 30);
  assert.equal(checks.runs.length, 118);
  assert.deepEqual(checks.findings, []);
  for (const { input, result, defaultResult } of cases) {
    const id = `VT/${input.profile}/${input.tenure}`;
    const row = tables.hand.get(id);
    assert.ok(row && defaultResult, id);
    assert.equal(input.county, "ADDISON_COUNTY_VT", id);
    for (const field of [
      "default-local-payment",
      "default-local-refund",
      "vt-other-employee-payroll",
      "vt-education-savings",
      "vt-farm-income-averaging",
    ])
      assert.equal(amount(row, field), 0, id);
    for (const [prefix, { tax, incomeTax }] of [
      ["", result],
      ["default-", defaultResult],
    ] as const) {
      assert.equal(tax.status, "complete", id);
      assert.equal(incomeTax.status, "complete", id);
      const { stateTaxes, estimatedStateLocalIncomeTaxPaid } = incomeTax.value;
      const state = stateTaxes[0];
      near(state.taxBeforeCredits, amount(row, "vt-tax-before-credits"), id);
      const payment = Math.max(0, amount(row, `${prefix}state-income`));
      near(estimatedStateLocalIncomeTaxPaid.value, payment, id);
      if (prefix) near(payment, amount(row, "default-state-payment"), id);
      const credits = [...state.refundableCredits, ...state.nonrefundableCredits];
      for (const name of [
        "vt-elderly-disabled",
        "vt-general-charitable-credit",
        "vt-earned-income",
        "vt-child-credit",
        "vt-dependent-care",
        "vt-veteran",
        "vt-owner-property-credit",
        "vt-renter-credit",
      ]) {
        const credit = credits.find(c => c.programId === name);
        // The care line is absent when there are no expenses.
        if (!input.filingUnit.dependentCare && name === "vt-dependent-care") {
          assert.equal(amount(row, name), 0, id);
          assert.equal(credit?.amount ?? 0, 0, id);
          continue;
        }
        assert.ok(credit, `${id} ${name}`);
        near(credit.amount, amount(row, name === "vt-renter-credit" ? prefix + name : name), `${id} ${name}`);
      }
      let total = 0;
      for (const line of [
        "property",
        "sales",
        "county-income",
        "city-income",
        "federal-gasoline",
        "state-gasoline",
        "federal-social-security",
        "federal-medicare",
        "federal-additional-medicare",
        "vt-child-care-contribution",
        "federal-income",
        "state-income",
      ]) {
        const charge: TaxLine | undefined = tax.lines.find(l => l.id === line);
        assert.ok(charge && charge.status !== "missing", `${id} ${line}`);
        const field = line.endsWith("-gasoline")
          ? line.replace("-", "_")
          : ["state-income", "county-income", "city-income"].includes(line)
            ? prefix + line
            : line;
        const expected = amount(row, field);
        near(charge.amount ?? 0, expected, `${id} ${field}`);
        total += expected;
      }
      // Renter relief is already in state-income. Allow for adding four-decimal cells.
      assert.ok(assert.within(tax.netYearlyTax, total, 0.001), id);
    }
  }
});

test("VT retains 11 + 12 raw mismatches and reconciles only the 25 specified PE lines", () => {
  assert.throws(
    () => evaluateState({ ...evidence, findings: [] }, launch, ctx.base, undefined, ctx.data, false),
    /missing attribution VT\/single-eitc\/renter aligned/,
  );
  assert.equal(runs.filter(r => !modeledAgreement(r)).length, 11);
  assert.equal(runs.filter(r => r.rawStatewide && !modeledAgreement(r.rawStatewide)).length, 12);
  assert.equal(evidence.findings.length, 25);
  for (const run of runs) {
    assert.ok(acceptsRun(run), run.id);
    assert.ok(run.comparable && modeledAgreement(run.comparable), run.id);
    assert.ok(run.statewide && modeledAgreement(run.statewide), run.id);
    assert.ok(
      Object.values(run.handDifferences).every(x => assert.within(x, 0, 0.01)),
      run.id,
    );
    for (const view of ["aligned", "statewide"] as const) {
      const filed = run.filedWorksheets?.[view];
      assert.ok(filed && !filed.failures.length && assert.atMost(filed.delta, 0, 15), run.id);
      const pin = (view === "aligned" ? tables.oracle : tables.supplement).get(run.id);
      const row = tables.hand.get(run.id);
      assert.ok(pin && row);
      const rent = amount(row, view === "aligned" ? "vt-renter-credit" : "default-vt-renter-credit");
      const expected: Record<string, number> = {};
      if (assert.differs(rent, amount(pin, "vt_renter_credit"))) expected.vt_renter_credit = rent;
      if (run.id.includes("/single-high-itemizing/")) expected.state_income_tax = 19119 - 925;
      if (run.id.includes("/hoh-child-care/")) expected.state_refundable_credits = 2783.2174;
      if (run.id.includes("/mfj-child-care/")) expected.state_refundable_credits = 3512;
      const findings = evidence.findings.filter(f => f.id === run.id && f.view === view);
      assert.deepEqual(Object.fromEntries(findings.map(f => [f.line, amount(row, f.replacement)])), expected, run.id);
    }
  }
});

test("VT care and rent both affect the same return once, with separate component and combined gates", () => {
  const id = "VT/hoh-child-care/renter";
  const sample = cases.find(c => c.input.profile === "hoh-child-care" && c.input.tenure === "renter");
  const row = tables.hand.get(id);
  const pe = tables.oracle.get(id);
  assert.ok(sample && row && pe);
  const mutate = (patch: Row) =>
    scoreCase(sample, { ...tables, hand: new Map(tables.hand).set(id, { ...row, ...patch }) }, evidence);
  const run = mutate({});
  assert.ok(run.comparable && run.statewide && run.rawStatewide);
  near(run.comparable.delta - run.delta, 207.0001 + 1697.3345 - 1347, id);
  near(run.statewide.delta - run.rawStatewide.delta, 207.0001 + 1805.1418 - 1347, id);
  assert.ok(!acceptsRun(mutate({ "county-income": "" })));
  assert.ok(!acceptsRun(mutate({ "review-rent": row["review-weighted"] })));
  assert.throws(() => mutate({ "review-refund": pe.state_refundable_credits }), /empty PE replacement/);
  assert.ok(!acceptsRun(mutate({ "review-refund": "2763.2174" })));
  const combined = mutate({
    "state-income": String(+row["state-income"] + 9),
    "vt-child-care-contribution": String(+row["vt-child-care-contribution"] + 9),
  });
  const filed = combined.filedWorksheets?.aligned;
  assert.ok(filed);
  assert.deepEqual(filed.failures, []);
  assert.ok(assert.below(filed.delta, -15) && !acceptsRun(combined));
});

test("VT eligible renter controls distinguish six months, zero rent and actual subsidized rent", () => {
  const data = { ...ctx.data, jurisdictions: ctx.data.jurisdictions.filter(j => j.jurisdiction === "US-VT") };
  function check(id: string, months: number, monthly: number, subsidy: boolean, award: number, beforeRent: number) {
    const profile = launch.profiles.find(p => p.id === id);
    assert.ok(profile);
    const scenario = profileScenario(profile, "renter", "US-VT");
    scenario.household = { ...scenario.household, qualifyingRentMonths: months, monthlyQualifyingRent: monthly };
    scenario.housingSubsidyStatus = subsidy ? "subsidized" : "unsubsidized";
    const { tax, incomeTax } = calculateHousehold(scenario, data).results[0];
    assert.equal(tax.status, "complete");
    assert.equal(incomeTax.status, "complete");
    const credit: AppliedCredit | undefined = incomeTax.value.stateTaxes[0].refundableCredits.find(
      c => c.programId === "vt-renter-credit",
    );
    assert.ok(credit);
    near(credit.amount, award, id);
    near(tax.netYearlyTax, beforeRent - award, id);
  }
  for (const [months, monthly, award] of [
    [5, 1338, 0],
    [6, 1338, 902.57087861],
    [12, 1338, 1805.14175722],
    [12, 0, 0],
  ]) {
    check("hoh-child-care", months, monthly, false, award, -3383.92787905);
  }
  check("hoh-one-child", 12, 1338, true, 2007, 4675.86212095);
  check("hoh-one-child", 6, 1338, true, 1003.5, 4675.86212095);
});

test("VT prorates Addison's four-person rent and halves it for an unclaimed co-resident", () => {
  const column = structuredClone(ctx.data.jurisdictions.find(j => j.jurisdiction === "US-VT"));
  assert.ok(column && column.housingCredits.status === "available");
  const params = column.housingCredits.programs.find(p => p.id === "vt-renter-credit")?.params;
  assert.ok(params);
  assert.equal(number(params, "claim-year", "count"), 2027);
  assert.equal(number(params, "credit-fmr-percent", "percent"), 12.5);
  assert.equal(number(params, "credit-cap", "USD/year"), 3250);
  const county = rows(params["county-schedule"], "county-schedule").find(c => c.county === "Addison");
  assert.ok(county);
  params["county-schedule"] = [{ fields: county }];
  params["population-total"] = county.residents;
  const profile = launch.profiles.find(p => p.id === "mfj-eitc-two-children");
  assert.ok(profile);
  for (const shared of [false, true]) {
    const scenario = profileScenario(profile, "renter", "US-VT");
    // Hold spending at the four-person IRS cell. An extra resident otherwise changes the sales proxy too.
    scenario.household = {
      ...scenario.household,
      annualTaxableSpending: 436 / 0.06,
      monthlyQualifyingRent: 1800,
      qualifyingRentMonths: shared ? 12 : 10,
    };
    scenario.housingSubsidyStatus = "unsubsidized";
    if (shared)
      scenario.filingUnit.dependents.push({
        ...scenario.filingUnit.dependents[0],
        id: "roommate",
        age: 25,
        relationship: "other",
        eitcQualifyingChild: false,
        childTaxCreditQualifyingChild: false,
        otherDependentCreditEligible: false,
      });
    const { tax, incomeTax }: HouseholdJurisdictionResult = calculateHousehold(scenario, {
      ...ctx.data,
      jurisdictions: [column],
    }).results[0];
    assert.equal(tax.status, "complete");
    assert.equal(incomeTax.status, "complete");
    const credit: AppliedCredit | undefined = incomeTax.value.stateTaxes[0].refundableCredits.find(
      c => c.programId === "vt-renter-credit",
    );
    assert.ok(credit);
    const award = 3175.5 * (shared ? 0.5 : 10 / 12);
    near(credit.amount, award, "Addison share");
    near(tax.netYearlyTax, -11219.1261581 - award, "Addison return");
  }
});
