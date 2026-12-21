import { readFileSync } from "node:fs";
import test from "node:test";
import { context, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import {
  acceptsRun,
  evaluateState,
  evidencedJurisdictions,
  modeledAgreement,
  parseTable,
  type Row,
  scoreCase,
  selected,
} from "../../../../../scripts/us/acceptance/compare.ts";
import {
  guardCell,
  guardedPreview,
  guardInput,
  type StateAssertions,
  stateAssertions,
} from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../../../src/us/engine/state/credits/index.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { jurisdictionStatus } from "../../../../../src/us/publication/status.ts";
import { input as creditInput } from "../../../p6c-sc/helpers.ts";

const assert: StateAssertions = stateAssertions("ME");

const ctx = context();
assert.equal(selected(ctx.base, new Set(["ME"])).hand.size, 0);
const evidence = readEvidence("ME");
const { result: staged, cases, raw: rawRuns, verify } = assert.preview(ctx);
const { launch, tables, runs, checks } = staged;
type Sample = (typeof cases)[number];
const child = "me-child-dependent-care";
const adult = "me-adult-dependent-care";
const key = ({ input }: Sample) => ["ME", input.profile, input.tenure].join("/");

function cell(row: Row, field: string) {
  assert.match(row[field] ?? "", /^-?\d+\.\d{4}$/, [row.profile, row.tenure, field].join("/"));
  return Number(row[field]);
}

function close(actual: number, expected: number, label: string, limit = 0.0001) {
  assert.ok(assert.within(actual, expected, limit), `${label} got ${actual} expected ${expected}`);
}

const charges = ["sales", "property", "federal_gasoline", "state_gasoline", "county-income", "city-income"];
const fica = {
  "federal-social-security": "employee_social_security_tax",
  "federal-medicare": "employee_medicare_tax",
  "federal-additional-medicare": "additional_medicare_tax",
};

function checkHand(sample: Sample, sheet: Row) {
  const { tax, incomeTax } = sample.result;
  const id = key(sample);
  assert.equal(tax.status, "complete", id);
  assert.equal(incomeTax.status, "complete", id);
  const amount = (field: string) => cell(sheet, field);
  const check = (field: string, v: number) => {
    const expected = amount(field);
    guardCell(`${id}/${field}`, v, expected);
    close(v, expected, `${id} ${field}`);
  };
  const fields = [...charges, ...Object.keys(fica), "me-pfml", "state-income", "federal-income"];
  assert.deepEqual(tax.lines.map(l => l.id).sort(), fields.map(f => f.replace("_", "-")).sort(), id);
  let total = 0;
  for (const field of fields) {
    const line: (typeof tax.lines)[number] | undefined = tax.lines.find(l => l.id === field.replace("_", "-"));
    assert.ok(line && line.status !== "missing", field);
    check(field, line.status === "inapplicable" ? 0 : line.amount);
    total += amount(field);
  }
  close(tax.netYearlyTax, total, id, 0.0003);
  assert.deepEqual(
    tax.lines.filter(l => l.category === "employee-payroll" && l.jurisdiction !== "US").map(l => l.id),
    ["me-pfml"],
  );
  assert.equal(amount("me-other-worker"), 0, id);
  const { stateTaxes, stateReturn, federal, estimatedStateLocalIncomeTaxPaid } = incomeTax.value;
  const [base] = stateReturn.bases;
  const [state] = stateTaxes;
  assert.equal(stateTaxes.length, 1);
  check("state-payment", estimatedStateLocalIncomeTaxPaid.value);
  check("me-before", state.taxBeforeCredits);
  check("me-deduction", base.deduction);
  check("me-exemption", base.exemptions);
  check("me-agi", base.adjustedGrossIncome);
  check("me-taxable", base.taxableIncome);
  check("federal-agi", federal.adjustedGrossIncome);
  check("federal-taxable", federal.taxableIncome);
  check("federal-eic", federal.earnedIncomeCredit);
  check("federal-care", federal.additionalLines.dependentCareCredit ?? 0);
  check(
    "state-refund",
    state.refundableCredits.reduce((sum, c) => sum + c.amount, 0),
  );
  const sales = `me-sales-fairness-${sample.input.filingUnit.filingStatus}`;
  const ordinary = ["me-dependent-credit", "me-property-fairness", "me-earned-income", sales];
  for (const kind of ["refundable", "nonrefundable"] as const) {
    const credits = kind === "refundable" ? state.refundableCredits : state.nonrefundableCredits;
    const expected = kind === "refundable" ? [...ordinary] : [];
    for (const name of [child, adult]) {
      const program = `${name}:${kind}`;
      if (sample.input.filingUnit.dependentCare) expected.push(program);
      else check(`${name}-${kind}`, 0);
    }
    assert.deepEqual(credits.map(c => c.programId).sort(), expected.sort(), id);
    for (const credit of credits) {
      assert.equal(credit.refundable, kind === "refundable");
      check(credit.programId === sales ? "me-sales-fairness" : credit.programId.replace(":", "-"), credit.amount);
    }
  }
}

// The pin uses continuous rates where the IRS uses table midpoints. Rebuild
// the unrounded federal return separately so opposite errors cannot cancel.
function continuousFederal(sample: Sample, sheet: Row) {
  const { filingUnit: u } = sample.input;
  const joint = u.adults.length === 2;
  const head = u.filingStatus === "head-of-household";
  const k = u.dependents.length;
  const agi = cell(sheet, "federal-agi");
  const base = cell(sheet, "federal-taxable");
  const earned = u.adults.reduce((sum, a) => sum + a.grossAnnualWages, 0);
  const phaseStart = k ? (joint ? 31160 : 23890) : joint ? 18140 : 10860;
  const eic = earned
    ? Math.max(
        0,
        Math.min([664, 4427, 7316][k], agi * [0.0765, 0.34, 0.4][k]) -
          [0.0765, 0.1598, 0.2106][k] * Math.max(0, agi - phaseStart),
      )
    : 0;
  // Above $100k the filed and continuous schedules already coincide.
  if (base >= 100000) {
    assert.equal(eic, 0);
    return { eic, refund: 0, net: cell(sheet, "federal-income") };
  }
  assert.ok(base <= (joint ? 100800 : 50400));
  const regular = 0.1 * base + 0.02 * Math.max(0, base - (joint ? 24800 : head ? 17700 : 12400));
  const available = Math.max(0, regular - cell(sheet, "federal-care"));
  const actc = Math.min(Math.max(0, k * 2200 - available), k * 1700, 0.15 * Math.max(0, agi - 2500));
  return { eic, refund: eic + actc, net: Math.max(0, available - k * 2200) - actc - eic };
}

// Trace raw PE US 2.162.1 on the launch facts only. Keep the exemption,
// pension and continuous bracket differences in the signed comparison.
function checkOracle(sample: Sample, sheet: Row, pe: Row) {
  const { filingUnit: u, profile, tenure } = sample.input;
  const id = key(sample);
  const amount = (field: string) => cell(sheet, field);
  const check = (field: string, v: number, limit = 0.01) => close(cell(pe, field), v, `${id} ${field}`, limit);
  const { eic, net, refund } = continuousFederal(sample, sheet);
  check("adjusted_gross_income", amount("federal-agi"));
  // The largest float32 spacing here is 1/32 dollar on the high joint case.
  check("taxable_income", amount("federal-taxable"), 0.016);
  check("income_tax", net);
  check("income_tax_refundable_credits", refund);
  check("eitc", eic);
  for (const [field, pinned] of Object.entries(fica)) check(pinned, amount(field));
  for (const field of [
    "local_income_tax_before_refundable_credits",
    "local_income_tax",
    "local_occupational_tax",
    "household_refundable_local_tax_credits",
    "state_property_tax_refunds",
  ])
    assert.equal(cell(pe, field), 0);
  check("state_and_local_sales_or_income_tax", Math.max(amount("sales"), amount("state-payment")));
  const grossLeave = u.adults.reduce((sum, a) => sum + 0.005 * Math.min(a.grossAnnualWages, 184500), 0);
  check("employee_state_payroll_tax", grossLeave);

  const joint = u.adults.length === 2;
  const head = u.filingStatus === "head-of-household";
  const senior = u.adults.some(a => a.age >= 65);
  const pension = profile === "single-senior-working-pension";
  const agi = pension ? 120000 - 20000 * (1 - (140400 - 127900) / 100000) : amount("me-agi");
  const deduction = pension ? 17750 * (1 - (agi - 102250) / 75000) : amount("me-deduction");
  const exemption =
    5250 * u.adults.length * (1 - Math.max(0, agi - (joint ? 409150 : head ? 375050 : 341000)) / 125000);
  const base = Math.max(0, agi - deduction - exemption);
  const [low, high] = joint ? [54850, 129750] : head ? [41100, 97300] : [27400, 64850];
  const pre = 0.058 * base + 0.0095 * Math.max(0, base - low) + 0.004 * Math.max(0, base - high);
  const receipts =
    amount("federal-agi") + u.adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.nontaxable ?? 0), 0);
  const paid = tenure === "owner" ? amount("property") : 15948 * 0.85 * 0.15;
  const capped = senior || joint || head ? paid : Math.min(2600, paid);
  const ptfc = Math.min(senior ? 2000 : 1500, Math.max(0, capped - 0.04 * receipts));
  const fixed = (u.dependents.length ? 0.25 : 0.5) * eic + ptfc;
  const dep = amount("me-dependent-credit");
  const count = u.dependents.reduce((sum, c) => sum + (c.age < 6 ? 2 : 1), 0);
  const steps = Math.ceil(Math.max(0, agi - (joint ? 153500 : head ? 127950 : 102350)) / 500);
  assert.equal(dep, Math.max(0, 315 * count - 20 * steps));
  // Schedule PTFC/STFC line 17 floors the indexed base including additions.
  const extra = Math.min(2, Math.max(0, u.dependents.length - Number(head)));
  const combined = joint || head ? 175 + 25 * extra : 125;
  const threshold = joint ? 52100 : head ? 39050 : 26050;
  const reductions = Math.ceil(Math.max(0, receipts - threshold) / (joint ? 1000 : head ? 750 : 500));
  const sales = Math.max(0, 5 * Math.floor((combined * 1279) / 5000) - reductions * (joint ? 20 : head ? 15 : 10));
  const oldCare = u.dependentCare?.persons.length ? (joint ? 6000 * 0.2 : 3000 * 0.25) * 0.25 : 0;
  const oldRefund = fixed + Math.max(0, 310 * count - 20 * steps) + sales + oldCare;
  check("state_refundable_credits", oldRefund);
  check("state_income_tax", pre - oldRefund);
  const replacements: Record<string, number> = {};
  if (!assert.atMost(grossLeave, amount("me-pfml"), 0.0001)) replacements["review-leave"] = amount("me-pfml");
  const offset = amount("me-child-dependent-care-nonrefundable");
  if (offset) replacements["review-net"] = pre - oldRefund - offset;
  if (dep) replacements["review-refund"] = fixed + dep + sales + amount("me-child-dependent-care-refundable");
  assert.deepEqual(
    evidence.findings.filter(f => f.id === id).map(f => f.replacement),
    Object.keys(replacements),
    id,
  );
  for (const name of ["review-leave", "review-net", "review-refund"]) {
    if (name in replacements) close(amount(name), replacements[name], `${id} ${name}`);
    else assert.equal(sheet[name], "");
  }
}

function checkProbe(probes: typeof evidence.probes) {
  assert.deepEqual(
    probes.map(({ id, signedUSD }) => [id, signedUSD]),
    [["ME/single/owner", 15681.7671]],
  );
}

test("ME uses four new provider statements and retains every signed raw discrepancy", () => {
  assert.throws(
    () => evaluateState({ ...evidence, findings: [] }, ctx.launch, ctx.base, undefined, ctx.data, false),
    /missing attribution ME\/hoh-one-child\/owner aligned/,
  );
  checkProbe(evidence.probes);
  assert.equal(summary(staged).publication, "withheld");
  assert.deepEqual(
    staged.status.blockers.map(b => [b.check, b.path, b.issues]),
    [["editable-inputs", "filingUnit.meCareProviderExpenses", [1052]]],
  );
  const { cases: count, pass, incomplete, otherBlockers, rawMismatch, worst } = summary(staged);
  assert.deepEqual([count, pass, incomplete, otherBlockers, rawMismatch], [30, 30, 0, 1, 14]);
  assert.equal(worst?.id, "ME/mfj-no-children/owner");
  assert.ok(worst);
  close(worst.delta, -7.8627, worst.id);
  assert.equal(evidence.findings.length, 32);
  const additions = parseTable(readFileSync(new URL("supplement.csv", import.meta.url), "utf8"));
  assert.equal(additions.size, 4);
  for (const sample of cases) {
    const id = key(sample);
    const sheet = tables.hand.get(id),
      pe = tables.oracle.get(id);
    const run = runs.find(r => r.id === id);
    assert.ok(sheet && pe && run && acceptsRun(run) && run.comparable && run.handDelta !== undefined, id);
    assert.equal(sample.defaultResult, undefined);
    assert.equal(sample.input.county, null);
    const care = !!sample.input.filingUnit.dependentCare;
    assert.equal(additions.has(id), care);
    const original = ctx.base.oracle.get(id);
    assert.ok(original, id);
    assert.equal(original.digest !== sample.digest, care);
    guardInput(sample, pe, true);
    checkHand(sample, sheet);
    assert.check(id);
    checkOracle(sample, sheet, pe);

    const raw = rawRuns.find(r => r.id === id);
    assert.ok(raw, id);
    const familyLeave = [
      "hoh-one-child",
      "hoh-eitc-two-children",
      "mfj-no-children",
      "mfj-two-children",
      "mfj-eitc-two-children",
    ].includes(sample.input.profile);
    assert.equal(!modeledAgreement(run), familyLeave || care, id);
    if (familyLeave || care) close(run.statePayrollTax, -7471 * 0.005, id);
    const tax = sample.result.tax;
    assert.equal(tax.status, "complete");
    // Recompute both signed totals independently of replaceLine. Tax is
    // already net of refunds. Include each worker charge exactly once.
    const shared =
      charges.reduce((sum, name) => sum + cell(sheet, name), 0) +
      ["income_tax", ...Object.values(fica)].reduce((sum, name) => sum + cell(pe, name), 0);
    const rawTotal = shared + cell(pe, "state_income_tax") + cell(pe, "employee_state_payroll_tax");
    const net = sheet["review-net"] ? cell(sheet, "review-net") : cell(pe, "state_income_tax");
    const change = sheet["review-refund"] ? cell(sheet, "review-refund") - cell(pe, "state_refundable_credits") : 0;
    const expected = shared + net - change + cell(sheet, "me-pfml");
    for (const [result, total] of [
      [raw, rawTotal],
      [run, expected],
    ] as const) {
      assert.ok(result.complete && result.comparable && result.handDelta !== undefined, id);
      assert.deepEqual(result.filedWorksheets?.aligned?.failures, [], id);
      close(tax.netYearlyTax - rawTotal, result.delta + result.handDelta, id);
      close(tax.netYearlyTax - total, result.comparable.delta + result.handDelta, id);
    }
    assert.ok(assert.atMost(tax.netYearlyTax, expected, 15), id);
    if (id === "ME/single/owner") {
      close(rawTotal, 15690.1271, id);
      close(tax.netYearlyTax - raw.delta - (raw.handDelta ?? Number.NaN), 15690.1271, id);
      close(tax.netYearlyTax - run.delta - run.handDelta, 15690.1271, id);
      close(expected, evidence.probes[0].signedUSD, id);
      close(tax.netYearlyTax - run.comparable.delta - run.handDelta, evidence.probes[0].signedUSD, id);
    }
    if (id === "ME/mfj-two-children/owner") {
      const leaveOnly = scoreCase(sample, tables, {
        ...evidence,
        findings: evidence.findings.filter(f => f.finding === "me-leave"),
      });
      assert.ok(leaveOnly.comparable && !acceptsRun(leaveOnly));
      close(leaveOnly.comparable.delta + run.handDelta, -15.9618, id);
    }
  }
  const passing = evidencedJurisdictions(launch, rawRuns);
  const status = jurisdictionStatus(checks, launch, staged.blockers, passing);
  const report = summary({ ...staged, runs: rawRuns, status });
  assert.equal(report.pass, 16);
  assert.equal(report.otherBlockers, 1);
  assert.ok(status.blockers.some(b => b.check === "acceptance"));
  assert.equal(report.publication, "withheld");
  verify();
});

function resultFor(s: UsScenario, includeMD = false) {
  const jurisdictions = ctx.data.jurisdictions.filter(
    j => j.jurisdiction === "US-ME" || (includeMD && j.jurisdiction === "US-MD"),
  );
  const result = calculateHousehold(s, { ...ctx.data, jurisdictions }).results.find(r => r.jurisdiction === "US-ME");
  assert.ok(result);
  return result;
}

test("ME independently prices the Maryland-home column and every offered edit", () => {
  assert.equal(checks.findings.length, 8);
  assert.ok(
    checks.findings.every(f => f.check === "editable-inputs" && f.path === "filingUnit.meCareProviderExpenses"),
  );
  assert.equal(checks.runs.length, 118);
  let edits = 0;
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const p = launch.profiles.find(v => v.id === profile);
    const sheet = tables.hand.get(key(sample));
    assert.ok(p && sheet);
    const column = profileScenario(p, tenure, "US-MD", "US-ME");
    assert.deepEqual(column.filingUnit.meCareProviderExpenses, sample.input.filingUnit.meCareProviderExpenses);
    assert.deepEqual(column.filingUnit.meAdultCareExpenses, sample.input.filingUnit.meAdultCareExpenses);
    const { tax } = resultFor(column, true);
    assert.equal(tax.status, "complete");
    close(tax.netYearlyTax, cell(sheet, "column-total"), key(sample));
    const home = profileScenario(p, tenure, "US-ME");
    const priced = [];
    if (launch.editableInputs.profiles.includes(profile))
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, profile, tenure, "US-ME")) continue;
        const scenario = editedScenario(home, edit);
        assert.ok(!("invalid" in scenario));
        const edited = resultFor(scenario, !!edit.homeOverrides).tax;
        assert.equal(edited.status, "complete", edit.id);
        const field = `edit-${edit.id}`;
        close(edited.netYearlyTax, cell(sheet, field), `${key(sample)} ${field}`);
        priced.push(field);
        edits++;
      }
    assert.deepEqual(
      Object.keys(sheet)
        .filter(k => k.startsWith("edit-") && sheet[k])
        .sort(),
      priced.sort(),
    );
  }
  assert.equal(edits, 58);
});

test("ME requires the provider input and applies the two Schedule A columns separately", () => {
  for (const sample of cases.filter(c => c.input.filingUnit.dependentCare)) {
    const { profile, tenure } = sample.input;
    const p = launch.profiles.find(v => v.id === profile);
    assert.ok(p);
    const home = profileScenario(p, tenure, "US-ME");
    const joint = profile === "mfj-child-care";
    const paid = joint ? 12000 : 6000;
    const unit = home.filingUnit;
    assert.deepEqual(unit.meCareProviderExpenses, { regular: paid, star5: 0 });
    assert.deepEqual(unit.meAdultCareExpenses, []);
    const original = sample.result.tax;
    assert.equal(original.status, "complete");
    delete unit.meCareProviderExpenses;
    const blank = resultFor(home).tax;
    assert.equal(blank.status, "incomplete");
    assert.equal(blank.netYearlyTax, null);
    // The uneven splits each gain a dollar if line 1b is left unrounded.
    for (const [star5, refund, offset] of joint
      ? [
          [0, 500, 25],
          [4060, 500, 203],
          [6000, 500, 288],
          [12000, 500, 550],
        ]
      : [
          [0, 260, 0],
          [2003, 346, 0],
          [3000, 390, 0],
          [6000, 500, 19],
        ]) {
      unit.meCareProviderExpenses = { regular: paid - star5, star5 };
      const { tax, incomeTax } = resultFor(home);
      assert.equal(tax.status, "complete");
      assert.equal(incomeTax.status, "complete");
      const { stateTaxes, federal } = incomeTax.value;
      assert.equal(federal.additionalLines.dependentCareCredit, joint ? 2100 : 1038);
      assert.equal(stateTaxes[0].refundableCredits.find(c => c.programId === `${child}:refundable`)?.amount, refund);
      assert.equal(
        stateTaxes[0].nonrefundableCredits.find(c => c.programId === `${child}:nonrefundable`)?.amount,
        offset,
      );
      close(tax.netYearlyTax, original.netYearlyTax + (joint ? 525 : 260) - refund - offset, key(sample));
    }
  }
});

test("ME child and adult worksheets each refund up to $500, then use the remaining liability in order", () => {
  const calculate = createStateCreditCalculator({ federalData: ctx.data.federal });
  for (const [tax, childOffset, adultOffset] of [
    [1000, 550, 25],
    [562, 550, 12],
    [549, 549, 0],
  ]) {
    const input = creditInput(
      { id: "care", jurisdiction: "US-ME", income: 75000, tax, programs: [child, adult], expected: {}, net: 0 },
      ctx.data,
    );
    assert.equal(input.federal.pass, "final");
    input.federal.lines.taxBeforeCredits = 3000;
    input.federal.lines.additionalLines = {
      dependentCareCredit: 2100,
      careNetExpenses: 6000,
      careQualifyingPersons: 2,
    };
    input.filingUnit.meCareProviderExpenses = { regular: 0, star5: 6000 };
    input.filingUnit.meAdultCareExpenses = [5000, 2000];
    const result = calculate(input);
    assert.equal(result.status, "complete");
    for (const [program, offset] of [
      [child, childOffset],
      [adult, adultOffset],
    ] as const) {
      const prefix = `credit:${program}`;
      assert.equal(result.value.returnLines[`${prefix}:refundable:applied`], 500);
      assert.equal(result.value.returnLines[`${prefix}:nonrefundable:applied`], offset);
    }
  }
});

test("ME rejects half-cent payment and probe changes and nonzero other worker charges", () => {
  const [probe] = evidence.probes;
  assert.throws(() => checkProbe([{ ...probe, signedUSD: 15681.7721 }]), assert.AssertionError);
  assert.throws(() => checkProbe([{ ...probe, id: "ME/single/renter" }]), assert.AssertionError);
  for (const [id, payment] of [
    ["ME/mfj-child-care/owner", "1779.0050"],
    ["ME/hoh-child-care/owner", "0.0050"],
  ]) {
    const sample = cases.find(s => key(s) === id);
    const sheet = tables.hand.get(id);
    const pe = tables.oracle.get(id);
    assert.ok(sample && sheet && pe);
    const changed = guardedPreview("ME", ctx);
    const altered = { ...pe, state_withheld_income_tax: payment };
    // Isolate withholding. All other PE checks must still pass with this change.
    checkOracle(sample, sheet, altered);
    changed.result.tables.oracle.set(id, altered);
    assert.throws(() => changed.check(id), /state_withheld_income_tax/);
    assert.throws(() => checkHand(sample, { ...sheet, "me-other-worker": "0.0001" }), assert.AssertionError);
  }
});

test("ME rejects blank zeros and offsetting $14 movements without relying on the manifest digest", () => {
  const sample = cases.find(s => key(s) === "ME/mfj-child-care/owner");
  assert.ok(sample);
  const id = key(sample);
  const sheet = tables.hand.get(id),
    pe = tables.oracle.get(id);
  assert.ok(sheet && pe);
  function shifted(row: Row, a: string, b: string) {
    return { ...row, [a]: (cell(row, a) + 14).toFixed(4), [b]: (cell(row, b) - 14).toFixed(4) };
  }
  for (const [a, b] of [
    ["employee_social_security_tax", "employee_medicare_tax"],
    ["state_income_tax", "income_tax"],
  ]) {
    assert.throws(() => checkOracle(sample, sheet, shifted(pe, a, b)), new RegExp(`${a}|${b}`));
    assert.throws(() => checkOracle(sample, sheet, shifted(pe, b, a)), new RegExp(`${a}|${b}`));
  }
  for (const field of ["additional_medicare_tax", "local_income_tax", "household_refundable_local_tax_credits"]) {
    assert.equal(cell(pe, field), 0);
    assert.throws(() => checkOracle(sample, sheet, { ...pe, [field]: "" }), new RegExp(field));
  }
  for (const [a, b] of [
    ["property", "state_gasoline"],
    ["state-income", "federal-income"],
    ["federal-social-security", "federal-medicare"],
    ["me-dependent-credit", "me-child-dependent-care-refundable"],
  ]) {
    assert.throws(() => checkHand(sample, shifted(sheet, a, b)), new RegExp(`${a}|${b}`));
  }
  for (const field of [
    "county-income",
    "city-income",
    "me-other-worker",
    "me-adult-dependent-care-refundable",
    "federal-additional-medicare",
  ]) {
    assert.equal(cell(sheet, field), 0);
    assert.throws(() => checkHand(sample, { ...sheet, [field]: "" }), new RegExp(field));
  }
  for (const [field, bad] of [
    ["county-income", ""],
    ["state-refund", "-1760.0000"],
    ["review-leave", "550.0000"],
    ["review-net", "2031.3825"],
  ]) {
    const hand = new Map(tables.hand).set(id, { ...sheet, [field]: bad });
    const score = (): ReturnType<typeof scoreCase> => scoreCase(sample, { ...tables, hand }, evidence);
    if (field === "review-leave") assert.throws(score, /empty PE replacement/);
    else assert.ok(!acceptsRun(score()), field);
  }
});
