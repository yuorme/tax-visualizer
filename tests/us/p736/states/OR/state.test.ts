import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { launchCases } from "../../../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  captures,
  parseTable,
  scoreCase,
  selected,
  tolerance,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const states = new Set(["OR"]);
const cases = [...launchCases(states)];
const base = selected(captures(), states);
const hand = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
const evidence = readEvidence("OR");
const leave = "or-paid-family-medical-leave";
const transit = "or-statewide-transit";
const wbf = "or-workers-benefit-fund";

test("OR preserves the West cells and corrects only the reviewed employee line in both totals", () => {
  assert.equal(cases.length, 30);
  assert.equal(hand.size, 30);
  assert.equal(evidence.findings.length, 14);
  let conditional = 0;
  let halfTimeFailures = 0;
  let shortYearFailures = 0;
  for (const sample of cases) {
    const { profile, tenure, filingUnit, workers } = sample.input;
    const id = `OR/${profile}/${tenure}`;
    const row = hand.get(id);
    const pe = base.oracle.get(id);
    const west = base.hand.get(id);
    const statewide = base.supplement.get(id);
    assert.ok(row && pe && west && statewide, id);
    for (const [k, v] of Object.entries(west)) if (v !== "") assert.equal(row[k], v, `${id} ${k}`);
    const cell = (key: string) => {
      assert.ok(row[key]?.trim(), `${id} missing ${key}`);
      return Number(row[key]);
    };
    const run = scoreCase(sample, { ...base, hand }, evidence);
    assert.ok(run.comparable && run.rawRegional && run.regionalReturn && acceptsRun(run), id);
    const gross = filingUnit.adults.map(a => a.grossAnnualWages);
    const active = gross.filter(w => w > 0).length;
    const raw = gross.reduce((n, w) => n + Math.min(w, 184500), 0) * 0.006;
    assert.equal(Number(pe.or_employee_paid_leave_contribution), raw, id);
    assert.equal(Number(pe.or_employee_statewide_transit_tax), cell(transit), id);
    assert.ok(Math.abs(raw + cell(transit) - Number(pe.employee_state_payroll_tax)) < 0.01, id);
    const gap = raw - cell(leave);
    assert.equal(run.worstPayrollProgram.toFixed(3), gap.toFixed(3), id);
    assert.equal(run.attribution, gap > tolerance ? "or-leave" : "", id);
    if (run.attribution) {
      assert.equal(gap.toFixed(3), "44.826", id);
      assert.equal(workers[0].treatment, "section125", id);
      assert.equal(workers[0].premium, 7471, id);
      assert.equal(cell("review-or-leave"), cell(leave), id);
      assert.equal(acceptsRun(scoreCase(sample, base, { ...evidence, findings: [] })), false, id);
      assert.ok(Math.abs(run.comparable.worstPayrollProgram) < 0.01, id);
      assert.ok(Math.abs(run.comparable.delta - run.delta - gap) < 0.0001, id);
      assert.ok(Math.abs(run.regionalReturn.delta - run.rawRegional.delta - gap) < 0.0001, id);
    } else {
      assert.ok(!row["review-or-leave"], id);
      assert.equal(run.comparable.delta, run.delta, id);
    }

    // Gross charges and net returns, counting PE-covered leave, transit and credits once.
    const other =
      ["sales", "property", "federal_gasoline", "state_gasoline", leave, transit, wbf].reduce(
        (sum, k) => sum + cell(k),
        0,
      ) +
      Number(pe.employee_social_security_tax) +
      Number(pe.employee_medicare_tax) +
      Number(pe.additional_medicare_tax);
    assert.equal(cell(wbf), active * 18.72, id);
    if (active) conditional++;
    const residuals = [];
    for (const [prefix, result, oracle] of [
      ["", sample.result, pe],
      ["default-", sample.defaultResult, statewide],
    ] as const) {
      assert.ok(result && result.incomeTax.status === "complete" && result.tax.status === "complete", id);
      const { estimatedStateLocalIncomeTaxPaid, stateReturn, stateTaxes } = result.incomeTax.value;
      const local = cell(`${prefix}county-income`) + cell(`${prefix}city-income`);
      assert.ok(Math.abs(estimatedStateLocalIncomeTaxPaid.value - local - cell(`${prefix}state-payment`)) < 0.01, id);
      assert.equal(stateReturn.bases[0].federalTaxSubtraction, cell("or-federal-subtraction"), id);
      const { nonrefundableCredits, refundableCredits, netIncomeTax } = stateTaxes[0];
      assert.equal(netIncomeTax, cell(`${prefix}or-net`), id);
      assert.equal(
        nonrefundableCredits.find(c => c.programId === "or-personal-exemption-credit")?.amount,
        cell(`${prefix}or-exemption`),
        id,
      );
      assert.equal(
        nonrefundableCredits.reduce((n, c) => n + c.amount, 0),
        cell(`${prefix}or-exemption`),
        id,
      );
      for (const [program, field] of [
        ["or-earned-income-credit", "or-eic"],
        ["or-kids-credit", "or-kids"],
        ["or-working-family-dependent-care", "or-wfhdc"],
      ]) {
        assert.equal(refundableCredits.find(c => c.programId === program)?.amount ?? 0, cell(field), id);
      }
      assert.equal(cell("default-local-refund"), 0, id);
      const expected = other + local + Number(oracle.income_tax) + Number(oracle.state_income_tax);
      const difference = result.tax.netYearlyTax - expected;
      assert.ok(Math.abs(difference) <= tolerance, id);
      assert.ok(Math.abs(difference + Number(oracle.state_income_tax) - cell(`${prefix}or-net`)) <= tolerance, id);
      if (profile.endsWith("-high-itemizing")) {
        const federal = cell(`${prefix}federal-itemized-net`);
        assert.ok(Math.abs(result.incomeTax.value.federal.netIncomeTax - federal) < 0.01, id);
        const matched = other + local + federal + cell(`${prefix}or-net`);
        assert.ok(Math.abs(result.tax.netYearlyTax - matched) < 0.01, id);
      }
      residuals.push(difference);
    }
    // 52 tracked 20-hour weeks instead of 40. Same gross and benefit elections.
    if (residuals.some(d => Math.abs(d + active * 9.36) > tolerance)) halfTimeFailures++;
    // Ten 20-hour pay periods instead, $1.80 per worker for the year.
    if (residuals.some(d => Math.abs(d + active * (18.72 - 1.8)) > tolerance)) shortYearFailures++;
  }
  assert.equal(conditional, 26);
  assert.equal(halfTimeFailures, 8);
  assert.equal(shortYearFailures, 22);
});

test("OR rejects a missing worker zero, a stale leave replacement and an independent transit error", () => {
  function mutate(profile: string, field: string, value: string) {
    const id = `OR/${profile}/owner`;
    const sample = cases.find(s => s.input.profile === profile && s.input.tenure === "owner");
    const original = hand.get(id);
    assert.ok(sample && original);
    const edited = new Map(hand).set(id, { ...original, [field]: value });
    return scoreCase(sample, { ...base, hand: edited }, evidence);
  }
  assert.equal(acceptsRun(mutate("single-senior-retired", wbf, "")), false);
  assert.throws(() => mutate("mfj-no-children", "review-or-leave", "720.0000"), /empty PE replacement/);
  assert.equal(acceptsRun(mutate("mfj-no-children", "review-or-leave", "112.5290")), false);
  assert.equal(acceptsRun(mutate("mfj-no-children", transit, "112.5490")), false);

  // The hand payroll still agrees and the aggregate stays fixed. A wrong PE
  // transit program must survive the leave replacement and fail on its own.
  const id = "OR/mfj-no-children/owner";
  const sample = cases.find(s => s.input.profile === "mfj-no-children" && s.input.tenure === "owner");
  const raw = base.oracle.get(id);
  assert.ok(sample && raw);
  const oracle = new Map(base.oracle).set(id, { ...raw, or_employee_statewide_transit_tax: "132.5290" });
  const changed = scoreCase(sample, { ...base, hand, oracle }, evidence);
  assert.ok(changed.comparable && Math.abs(changed.comparable.statePayrollTax) < 0.01);
  assert.equal(changed.comparable.worstPayrollProgram, 20);
  assert.equal(acceptsRun(changed), false);
});
