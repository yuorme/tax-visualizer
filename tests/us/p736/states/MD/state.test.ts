import { readFileSync } from "node:fs";
import test from "node:test";
import {
  acceptsRun,
  captures,
  modeledAgreement,
  parseTable,
  type Row,
  scoreCase,
  selected,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { guardCell, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("MD");

const states = new Set(["MD"]);
const cases = assert.cases(states);
const evidence = readEvidence("MD");
const tables = selected(captures(), states);
tables.hand = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
tables.supplement = parseTable(readFileSync(new URL("supplement.csv", import.meta.url), "utf8"));

type Sample = (typeof cases)[number];
function key({ input }: Sample) {
  return `MD/${input.profile}/${input.tenure}`;
}

// Check the form amounts before summing them. The shared comparison separately retains PE's
// continuous calculations and its $15 limit. Only the CSV's four-place precision is lost here.
function checkLines(sample: Sample, sheet: Row) {
  const id = key(sample);
  const amount = (field: string) => {
    assert.ok(sheet[field]?.trim(), `${id} missing ${field}`);
    const n = Number(sheet[field]);
    assert.ok(Number.isFinite(n), field);
    return n;
  };
  const check = (field: string, actual: number) => {
    const expected = amount(field);
    guardCell(`${id}/${field}`, actual, expected);
    assert.ok(assert.within(actual, expected, 0.0001), `${id} ${field} expected ${expected}, got ${actual}`);
  };
  for (const [prefix, result] of [
    ["", sample.result],
    ["default-", sample.defaultResult],
  ] as const) {
    assert.ok(result);
    const { tax, incomeTax } = result;
    assert.equal(tax.status, "complete", id);
    assert.equal(incomeTax.status, "complete", id);
    const { federal, stateTaxes, stateReturn, elections, estimatedStateLocalIncomeTaxPaid } = incomeTax.value;
    const state = stateTaxes[0];
    const base = stateReturn.bases[0];
    check("md-taxable", base.taxableIncome);
    check("md-before-credits", state.taxBeforeCredits);
    check("md-schedule-1a", federal.additionalLines.enhancedSeniorDeduction ?? 0);
    check("federal-eic", federal.earnedIncomeCredit);
    check(`${prefix}federal-deduction`, federal.deduction);
    check(`${prefix}federal-salt`, federal.allowedSalt);
    check(`${prefix}federal-taxable`, federal.taxableIncome);
    const itemize = sample.input.profile.endsWith("-high-itemizing");
    assert.equal(elections.state, itemize ? "itemized" : "standard");
    assert.equal(elections.federal, itemize ? "itemized-income-tax" : "standard");

    const credits = [...state.nonrefundableCredits, ...state.refundableCredits];
    for (const name of [
      "md-homeowners-credit",
      "md-renters-credit",
      "md-eitc-reconciliation:nonrefundable",
      "md-eitc-reconciliation:refundable",
      "md-child-credit",
      "md-senior-credit",
      "md-poverty-credit",
      "md-dependent-care:nonrefundable",
      "md-dependent-care:refundable",
    ]) {
      const matches = credits.filter(c => c.programId === name);
      const noCare = name.startsWith("md-dependent-care:") && !sample.input.filingUnit.dependentCare;
      assert.equal(matches.length, noCare ? 0 : 1, `${id} ${name}`);
      check(name.replace(":", "-"), matches[0]?.amount ?? 0);
    }
    const refunds = state.refundableCredits.reduce((sum, c) => sum + c.amount, 0);
    check(`${prefix}state-refund`, refunds);
    check("review-refund", refunds - amount("md-renters-credit") - amount("md-homeowners-credit"));
    const parcel = sample.input.tenure === "owner" && sample.input.seniorResidence;
    check("md-htc-in-bill", parcel ? 3000 - amount("property") : 0);

    let total = 0;
    for (const name of [
      "sales",
      "property",
      "federal-gasoline",
      "state-gasoline",
      "md-no-2026-famli-contribution",
      "federal-social-security",
      "federal-medicare",
      "federal-additional-medicare",
      "county-income",
      "city-income",
      "state-income",
      "federal-income",
    ]) {
      const lines: typeof tax.lines = tax.lines.filter(l => l.id === name);
      assert.equal(lines.length, 1, `${id} ${name}`);
      const field = name.endsWith("-income") ? prefix + name : name.replace("-gasoline", "_gasoline");
      const line = lines[0];
      check(field, line.status === "inapplicable" ? 0 : (line.amount ?? NaN));
      total += amount(field);
    }
    const field = `${prefix}local-refund`;
    const grant = amount(field);
    if (prefix) check("review-montgomery", state.localSupplement?.amount ?? 0);
    const match = Math.floor((amount("md-eitc-reconciliation-refundable") * 56 + 50) / 100);
    assert.equal(state.localSupplement?.amount ?? 0, prefix ? (match * 1074582) / 6265347 : 0, id);
    const benefits = tax.lines.filter(l => l.category === "refundable-credit");
    check(field, state.localSupplement?.amount ?? 0);
    assert.equal(benefits.length, grant ? 1 : 0);
    if (grant) {
      assert.equal(prefix, "default-");
      assert.equal(benefits[0].id, "montgomery-working-families-income-supplement");
      check(field, -(benefits[0].amount ?? NaN));
    } else {
      assert.equal(state.localSupplement, undefined);
    }
    total -= grant;
    check(`${prefix}annual`, tax.netYearlyTax);
    assert.ok(assert.within(total, tax.netYearlyTax, 0.001), id);
    const local = amount(`${prefix}county-income`) + amount(`${prefix}city-income`);
    assert.ok(
      assert.within(amount(`${prefix}state-payment`) + local, estimatedStateLocalIncomeTaxPaid.value, 0.001),
      id,
    );
    if (!prefix) {
      const bill = base.returnLines.belowFilingThreshold ? 0 : Math.round(base.taxableIncome * 0.032);
      const offset = Math.min(bill, Math.round(federal.earnedIncomeCredit * 0.32));
      check("md-local-bill", bill);
      check("md-local-eic", offset);
      check("review-county", bill - offset);
      check("county-income", bill - offset);
    }
  }
}

test("Maryland Form 502, separate relief and both signed returns agree on every launch key", () => {
  assert.equal(cases.length, 30);
  let grants = 0;
  let rawPass = 0;
  for (const sample of cases) {
    const id = key(sample);
    assert.check(id);
    const sheet = tables.hand.get(id);
    assert.ok(sheet, id);
    checkLines(sample, sheet);
    if (Number(sheet["default-local-refund"])) grants++;
    const pe = tables.supplement.get(id);
    assert.ok(pe, id);
    assert.equal(pe.md_montgomery_eitc, "0.0000", id);
    assert.equal(pe.household_refundable_local_tax_credits, "0.0000", id);
    const raw = scoreCase(sample, tables, { ...evidence, findings: [] });
    const run = scoreCase(sample, tables, evidence);
    assert.ok(run.filedWorksheets?.aligned && run.filedWorksheets.statewide, id);
    assert.ok(
      Object.values(run.handDifferences).every(d => assert.within(d, 0, 0.01)),
      id,
    );
    assert.equal(run.delta, raw.delta);
    assert.deepEqual(run.rawStatewide, raw.rawStatewide);
    if (acceptsRun(raw)) rawPass++;
  }
  assert.deepEqual({ rawPass, grants }, { rawPass: 4, grants: 8 });
});

test("Maryland requires each reviewed replacement", () => {
  let county = 0;
  let refunds = 0;
  let grants = 0;
  for (const sample of cases) {
    const id = key(sample);
    const sheet = tables.hand.get(id);
    assert.ok(sheet, id);
    const raw = scoreCase(sample, tables, { ...evidence, findings: [] });
    assert.ok(acceptsRun(scoreCase(sample, tables, evidence)), id);
    const fixes = evidence.findings.filter(f => f.id === id);
    for (const [view, original] of [
      ["aligned", raw],
      ["statewide", raw.rawStatewide],
    ] as const) {
      assert.ok(original);
      const entries = fixes.filter(f => f.view === view);
      const grant: boolean = view === "statewide" && Number(sheet["default-local-refund"]) > 0;
      const threshold = ["single-eitc", "mfj-eitc-two-children"].includes(sample.input.profile);
      assert.equal(entries.length, modeledAgreement(original) ? 0 : grant && threshold ? 2 : 1, `${id} ${view}`);
      for (const f of entries) {
        if (f.finding === "md-montgomery") {
          assert.ok(grant, id);
          assert.equal(f.line, "household_refundable_local_tax_credits");
          assert.equal(f.replacement, "review-montgomery");
          assert.equal(f.modeled, 0);
          assert.equal(sheet[f.replacement], sheet["default-local-refund"]);
          grants++;
        } else if (Number(sheet["county-income"]) > 0) {
          assert.equal(view, "aligned");
          assert.equal(f.finding, "md-allegany");
          assert.equal(f.line, "local_income_tax_before_refundable_credits");
          assert.equal(f.replacement, "review-county");
          county++;
        } else {
          assert.ok(threshold);
          assert.equal(f.finding, "md-threshold");
          assert.equal(f.line, "state_refundable_credits");
          assert.equal(f.replacement, "review-refund");
          refunds++;
        }
        assert.ok(!acceptsRun(scoreCase(sample, tables, { ...evidence, findings: fixes.filter(x => x !== f) })), id);
      }
    }
  }
  assert.equal(evidence.findings.length, 34);
  assert.deepEqual({ county, refunds, grants }, { county: 18, refunds: 8, grants: 8 });
});

test("Maryland rejects offsetting $14 swaps and every blanked required zero before netting", () => {
  const mutate = (id: string, changes: Row) => {
    const sample = cases.find(c => key(c) === id);
    assert.ok(sample);
    return checkLines(sample, { ...tables.hand.get(id), ...changes });
  };
  for (const [id, sheet] of tables.hand) {
    for (const [field, value] of Object.entries(sheet)) {
      if (value === "0.0000" || field === "default-local-refund" || field === "review-montgomery")
        assert.throws(() => mutate(id, { [field]: "" }), new RegExp(`missing ${field}`));
    }
  }
  for (const [id, plus, minus] of [
    ["MD/single/owner", "sales", "property"],
    ["MD/single/owner", "state_gasoline", "federal_gasoline"],
    ["MD/single/owner", "county-income", "state-income"],
    ["MD/single/owner", "default-city-income", "default-county-income"],
    ["MD/single/owner", "federal-social-security", "federal-medicare"],
    ["MD/mfj-eitc-two-children/renter", "default-local-refund", "default-annual"],
    ["MD/mfj-eitc-two-children/renter", "md-child-credit", "md-eitc-reconciliation-refundable"],
    ["MD/mfj-eitc-two-children/renter", "md-renters-credit", "md-child-credit"],
  ]) {
    const row = tables.hand.get(id);
    assert.ok(row);
    const changes = { [plus]: (+row[plus] + 14).toFixed(4), [minus]: (+row[minus] - 14).toFixed(4) };
    assert.throws(() => mutate(id, changes), new RegExp(`${plus}|${minus}`));
  }
});
