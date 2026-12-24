import { execFileSync } from "node:child_process";
import test from "node:test";
import { context, preview, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import {
  acceptsRun,
  evaluateState,
  modeledAgreement,
  type Row,
  scoreCase,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { guardInput, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("NY");

const renter = "NY/mfj-high-itemizing/renter";
const replay = `
import json, sys
from runpy import run_path
from worksheet import STATES, common, generate
rows, records = json.load(sys.stdin)
scenario = run_path(str(STATES / "NY/worksheet.py"))["scenario"]
for row in rows:
    cells, q = common(row)
    assert row["homeValue"] == q["valuation"] and row["rent"] == q["rent"]
    assert abs(row["spending"] * .0854 - cells["sales"]) < .0001
    assert abs(row["miles"] * 1.609344 * row["litresPer100Km"] / 100 / 3.785411784 - q["gallons"]) < .0001
    for (gross, premium, excluded, deferred), worker in zip(q["workers"], row["workers"], strict=True):
        assert premium == worker["premium"] and excluded == (premium if worker["treatment"] == "section125" else 0)
        assert deferred == worker["traditional"] == worker["roth"] == 0
print(json.dumps([list(generate("NY", rows)), [scenario(s, rows[i]) for i, s in records]]))
`;

type Prices = Record<string, number>;
function near(label: string, actual: number | undefined, expected: number, limit = 0.0001) {
  assert.ok(
    typeof actual === "number" && assert.within(actual, expected, limit),
    `${label} got ${actual}, expected ${expected}`,
  );
}

// The generator omits inapplicable sensitivity columns. A computed zero must still be present and exact.
function checkSheet(sheet: Row, generated: Row) {
  assert.deepEqual(Object.fromEntries(Object.entries(sheet).filter(([, v]) => v !== "")), generated);
}

function checkModel(id: string, raw: Row, sheet: Row, p: string) {
  const value = (key: string) => {
    assert.match(raw[key], /^-?\d+\.\d{4}$/, `${id}/${key}`);
    return Number(raw[key]);
  };
  const check = (key: string, expected: number, limit = 0.01) => near(`${id}/${key}`, value(key), expected, limit);
  const n = (key: string) => {
    assert.ok(sheet[key]?.trim(), `${id}/${key}`);
    return Number(sheet[key]);
  };
  const amount = (key: string) => n(p + key);
  for (const [field, key] of Object.entries({
    employee_social_security_tax: "federal-social-security",
    employee_medicare_tax: "federal-medicare",
    additional_medicare_tax: "federal-additional-medicare",
    ny_employee_disability_benefits_contribution: "ny-disability",
    ny_employee_paid_family_leave_contribution: "ny-paid-family-leave",
    adjusted_gross_income: "federal-agi",
  }))
    check(field, n(key));
  check("employee_state_payroll_tax", n("ny-paid-family-leave") + n("ny-disability"));
  check("local_occupational_tax", 0);
  check("local_income_tax_before_refundable_credits", amount("city-income") + amount("county-income"));
  // PE's county is Albany, so its raw refund stays zero. A finding carries the NYC refund (#1180).
  check("household_refundable_local_tax_credits", 0);
  assert.equal(p ? Number(sheet["review-nyc-refund"]) : 0, amount("local-refund"));
  check("local_income_tax", p ? n("default-local-payment") : amount("city-income"));
  check("state_property_tax_refunds", 0);
  check("state_withheld_income_tax", amount("state-payment"));
  check("state_and_local_sales_or_income_tax", amount("line5a"));
  const taxable = amount("federal-taxable");
  if (id === renter && !p) assert.equal(value("taxable_income"), Math.fround(taxable));
  // PE's float32 step is $0.03 here, so this one compares with the float32 value of the hand amount.
  else if (id === "NY/mfj-high-itemizing/owner" && p)
    check("taxable_income", Math.fround(n("federal-agi") - Math.fround(amount("federal-deduction"))));
  else check("taxable_income", taxable);
  if (p) {
    check("tax_unit_itemizes", Number(assert.above(amount("salt"), 0)));
    check("salt_deduction", amount("line5a") + n("property"));
    check("additional_senior_deduction", amount("schedule-1a"));
    check("taxable_income_deductions", amount("federal-deduction") + amount("schedule-1a"));
  }
  // PE uses continuous scales and interpolated EIC. Compare each signed income and refund independently.
  check("eitc", n("federal-eic"), 2);
  check("income_tax_refundable_credits", n("federal-eic") + amount("federal-actc"), 2);
  check("income_tax", amount("federal-income"), taxable < 100000 ? 3.01 : 0.01);
  check("state_refundable_credits", n("state-refund"), 0.5);
  if (id.startsWith("NY/mfj-high-itemizing/")) {
    // Reconstruct the pinned model's property-only pool and continuous schedule before any replacement.
    const agi = n("ny-agi");
    const pool = n("property") + (id === renter ? 0 : 36000) + 30000 - 0.005 * agi;
    const deduction = 0.75 * (pool - 0.03 * (agi - 418350));
    check("state_income_tax", 17928.55 + (agi - 2000 - deduction - 323200) * 0.0685 + 4211);
  } else check("state_income_tax", amount("state-income"), 2);
}

function checkReturn(id: string, { tax, incomeTax }: HouseholdJurisdictionResult, ref: Prices, p: string) {
  assert.equal(tax.status, "complete", id);
  assert.equal(incomeTax.status, "complete", id);
  const {
    federal: f,
    stateTaxes: [ny],
    stateReturn: {
      bases: [base],
    },
    elections,
    estimatedStateLocalIncomeTaxPaid,
  } = incomeTax.value;
  const amount = (field: string) => ref[p + field];
  const lines: Prices = {
    "county-income": amount("county-income"),
    "city-income": amount("city-income"),
    "state-income": amount("carried-income"),
    "federal-income": amount("federal-income"),
    "federal-gasoline": ref.federal_gasoline,
    "state-gasoline": ref.state_gasoline,
  };
  for (const k of [
    "sales",
    "property",
    "ny-paid-family-leave",
    "ny-disability",
    "federal-social-security",
    "federal-medicare",
    "federal-additional-medicare",
  ])
    lines[k] = ref[k];
  if (amount("local-refund")) lines["nyc-refundable-credits"] = -amount("local-refund");
  assert.deepEqual(tax.lines.map(l => l.id).sort(), Object.keys(lines).sort(), id);
  for (const line of tax.lines) near(`${id}/${line.id}`, line.amount, lines[line.id]);
  assert.equal(ref["ny-ui"], 0);
  assert.equal(ref["local-refund"], 0);
  const credits = [...ny.nonrefundableCredits, ...ny.refundableCredits];
  for (const c of credits) near(`${id}/${c.programId}`, c.amount, ref[c.programId]);
  for (const k of [
    "ny-household",
    "ny-earned-income",
    "ny-empire-child",
    "ny-real-property-credit",
    "ny-dependent-care-2026",
    "nyc-dependent-care-inventory",
  ])
    near(
      `${id}/${k}`,
      credits.filter(c => c.programId === k).reduce((a, c) => a + c.amount, 0),
      ref[k],
    );
  near(
    id,
    ny.refundableCredits.reduce((a, c) => a + c.amount, 0),
    ref["state-refund"],
  );
  near(id, base.adjustedGrossIncome, ref["ny-agi"]);
  near(id, base.deduction, amount("ny-deduction"));
  near(id, estimatedStateLocalIncomeTaxPaid.value, amount("state-payment") + (p ? amount("local-payment") : 0));
  near(id, f.adjustedGrossIncome, ref["federal-agi"]);
  near(id, f.earnedIncomeCredit, ref["federal-eic"]);
  near(id, f.netIncomeTax, amount("federal-income"));
  near(id, f.regularIncomeTax, amount("regular"));
  near(id, f.additionalLines.saversCredit ?? 0, amount("federal-saver"));
  near(id, f.nonrefundableCredits - f.childTaxCredit, amount("federal-care") + amount("federal-saver"));
  near(id, f.childTaxCredit, amount("federal-ctc"));
  near(id, f.additionalChildTaxCredit, amount("federal-actc"));
  near(id, f.deduction, amount("federal-deduction"));
  near(id, f.additionalLines.enhancedSeniorDeduction ?? 0, amount("schedule-1a"));
  near(id, f.taxableIncome, amount("federal-taxable"));
  near(id, f.allowedSalt, amount("salt"));
  assert.equal(f.alternativeMinimumTax, 0);
  assert.equal(elections.federal, amount("salt") ? "itemized-income-tax" : "standard");
  near(
    id,
    tax.netYearlyTax,
    Object.values(lines).reduce((n, v) => n + v, 0),
  );
  assert.ok(assert.atMost(tax.netYearlyTax, amount("signed"), 15), id);
}

const ctx = context();
const evidence = readEvidence("NY");
const submission = preview("NY", ctx);
const { tables } = submission;
const cases = assert.cases(new Set(["NY"]), ctx.launch, ctx.data);

test("NY preserves the raw IT-196 and NYC refund exceptions and checks both signed returns", () => {
  const report = summary(submission);
  assert.deepEqual(
    [report.cases, report.incomplete, report.pass, report.rawMismatch, report.otherBlockers],
    [30, 0, 30, 9, 0],
  );
  assert.equal(report.worst?.id, renter);
  near("worst Albany", report.worst?.delta, -12.278027);
  assert.equal(report.filedWorksheetWorst?.id, "NY/mfj-high-itemizing/owner");
  near("filed", report.filedWorksheetWorst?.delta, 12.002153);
  assert.deepEqual(submission.checks.findings, []);
  assert.equal(evidence.findings.length, 11);
  const refunds = evidence.findings.filter(f => f.finding === "nyc-refundable-credits");
  const allocation = evidence.findings.filter(f => f.finding !== "nyc-refundable-credits");
  assert.deepEqual(
    allocation.map(f => [f.id, f.finding]),
    [[renter, "ny-it196-allocation"]],
  );
  assert.deepEqual(
    refunds.map(f => f.id).sort(),
    [...tables.hand].flatMap(([id, row]) => (Number(row["default-local-refund"]) ? [id] : [])).sort(),
  );
  const without = (findings: typeof refunds) =>
    evaluateState({ ...evidence, findings }, ctx.launch, ctx.base, undefined, ctx.data, false);
  assert.throws(() => without(refunds), /missing attribution NY\/mfj-high-itemizing\/renter statewide/);
  assert.throws(() => without(allocation), /missing attribution NY\/hoh-eitc-two-children\/owner statewide/);
  // PE prices no NYC refund for its Albany household. The single worker's $11.59 stays below $15.
  const material = new Set(refunds.map(f => f.id).filter(id => !id.startsWith("NY/single-eitc/")));
  assert.equal(material.size, 8);
  const raw = cases.map(s => scoreCase(s, tables, { ...evidence, findings: [] }));
  assert.equal(raw.filter(acceptsRun).length, 21);
  for (const r of raw) {
    assert.ok(r.complete && r.worksheetControls && modeledAgreement(r) && r.rawStatewide, r.id);
    assert.equal(modeledAgreement(r.rawStatewide), r.id !== renter && !material.has(r.id));
    assert.equal(acceptsRun(r), r.id !== renter && !material.has(r.id));
  }
  // The head's $640.34 refund is the largest one PE omits.
  const worst = summary({ ...submission, runs: raw }).worst;
  assert.equal(worst?.id.replace(/\/(owner|renter)$/, ""), "NY/hoh-eitc-two-children");
  // PE's unrounded EITC adds $1.6002 federally and $0.6489 in New York.
  near("raw worst", worst?.delta, -640.3356 + 1.6002 + 0.6489);
  const statewide = (run: (typeof raw)[number]) => run.rawStatewide?.delta;
  near("raw statewide", statewide(raw.find(r => r.id === renter) ?? raw[0]), -15.275022);
  near("worst raw pass", summary({ ...submission, runs: raw.filter(acceptsRun) }).worst?.delta, -11.62247);
  const run = submission.runs.find(r => r.id === renter);
  assert.ok(run?.statewide && run.rawStatewide);
  assert.equal(run.statewideAttribution, "ny-it196-allocation");
  near("raw NY", run.rawStatewide.stateTax, -15.2754);
  near("indexed NY", run.statewide.stateTax, 7);
  near("indexed total", run.statewide.delta + (run.handDelta ?? NaN), 7.000378);
});

test("NY independent Albany, home, Nevada column and editor worksheets", () => {
  const { data, launch } = ctx;
  const index = data.jurisdictions.findIndex(j => j.jurisdiction === "US-NY");
  const column = data.jurisdictions[index],
    neighbour = data.jurisdictions[index - 1];
  assert.equal(neighbour.jurisdiction, "US-NV");
  const records: { i: number; id: string; view: string; scenario: UsScenario; result: HouseholdJurisdictionResult }[] =
    [];
  for (const [i, sample] of cases.entries()) {
    const { input, result, defaultResult } = sample;
    const { profile, tenure } = input;
    const id = ["NY", profile, tenure].join("/");
    assert.check(id);
    const profileRow = launch.profiles.find(p => p.id === profile);
    assert.ok(profileRow && defaultResult);
    const scenario = profileScenario(profileRow, tenure, "US-NY");
    records.push(
      { i, id, scenario, view: "aligned", result },
      { i, id, scenario, view: "home", result: defaultResult },
    );
    const add = (view: string, s: UsScenario) => {
      const result = calculateHousehold(s, { ...data, jurisdictions: [neighbour, column] }).results.find(
        r => r.jurisdiction === "US-NY",
      );
      assert.ok(result);
      records.push({ i, id, scenario: s, view, result });
    };
    add("column", profileScenario(profileRow, tenure, "US-NV", "US-NY"));
    if (launch.editableInputs.profiles.includes(profile))
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, profile, tenure, "US-NY")) continue;
        const next = editedScenario(scenario, edit);
        assert.ok(!("invalid" in next));
        add(edit.id, next);
      }
  }
  assert.equal(records.length, 30 * 3 + 58);
  const [rows, expected]: [Row[], Prices[]] = JSON.parse(
    execFileSync("python3", ["-B", "-c", replay], {
      encoding: "utf8",
      env: { ...process.env, PYTHONPATH: "scripts/us/acceptance" },
      input: JSON.stringify([cases.map(c => c.input), records.map(r => [r.i, r.scenario])]),
    }),
  );
  assert.equal(rows.length, 30);
  assert.equal(expected.length, records.length);
  for (const [i, { id, view, result }] of records.entries()) {
    const p = view === "aligned" ? "" : "default-";
    const label = `${id}/${view}`;
    checkReturn(label, result, expected[i], p);
    if (view !== "aligned" && view !== "home") continue;
    const row = tables.hand.get(id);
    const pe = (p ? tables.supplement : tables.oracle).get(id);
    const generated = rows[records[i].i];
    const sample = cases[records[i].i];
    assert.ok(row && pe && result.tax.status === "complete");
    checkSheet(row, generated);
    guardInput(sample, pe, true);
    checkModel(id, pe, row, p);
    const n = (k: string) => Number(row[p + k]);
    const total = result.tax.netYearlyTax;
    near(label, total - n("carried-signed"), sample.input.profile === "mfj-senior-working" ? -1 : 0);
    near(label, n("signed"), expected[i][`${p}signed`]);
    near(label, n("state-income"), expected[i][`${p}state-income`]);
    near(label, Number(row["ny-star"]), sample.input.seniorResidence && sample.input.tenure === "owner" ? 1000 : 0);
    if (!p) {
      const { incomeTaxPayment, salesTax, property, localPayment } = sample.input;
      near(label, incomeTaxPayment ?? undefined, n("state-payment"));
      near(label, property ?? undefined, n("property"));
      near(label, salesTax ?? undefined, n("sales"));
      near(label, localPayment, n("city-income"));
    } else if (sample.input.profile === "mfj-high-itemizing") {
      // Line 54 on the preliminary return funds the payment. Both cities reprice on the final return.
      near(label, n("local-payment"), sample.input.tenure === "owner" ? 6424.6341 : 6949.0444);
      near(label, n("city-income"), sample.input.tenure === "owner" ? 6045.2077 : 6536.1207);
    } else near(label, n("local-payment"), expected[i]["default-local-payment"]);
    for (const k of ["no-db", "no-pfl", "neither"]) {
      const db: number = Number(row["ny-disability"]),
        pfl: number = Number(row["ny-paid-family-leave"]);
      assert.equal(total - n(k) > 15, db > 0);
      if (sample.input.charity)
        near(label, n(`paid-${k}`), n(k) + (k === "no-db" ? db : k === "no-pfl" ? pfl : db + pfl), 0.01);
    }
    if (sample.input.profile === "single-senior-working-pension") near(label, total - n("neither"), 443.11);
    if (Number(row["ny-dependent-care-2026"])) {
      const joint = sample.input.profile === "mfj-child-care";
      // Without the $1,987 the joint state tax is $2,729 instead of $742. The 16.75% Yonkers surcharge
      // rises from $124 to $457, or to $180 with a $331 loss. 212,603 of 20,002,427 people pay it.
      const surcharge = (dollars: number) => (p && joint ? (dollars * 212603) / 20002427 : 0);
      near(label, n("no-ny-care"), n("signed") + Number(row["ny-dependent-care-2026"]) + surcharge(457 - 124));
      near(label, n("no-care"), n("signed") + (joint ? 4087 : 2042) + surcharge(457 - 124));
      if (joint) {
        near(label, n("only-7000"), n("signed"));
        near(label, n("only-5000"), n("signed") + 681 + surcharge(180 - 124));
      }
    }
    if (sample.input.profile === "mfj-high-itemizing") {
      const run = submission.runs.find(r => r.id === id);
      assert.ok(run?.rawStatewide && run.handDelta !== undefined);
      const delta = (p ? run.rawStatewide : run).delta + run.handDelta;
      for (const limit of [408850, 418350, 419700]) {
        const tag = `limit-${limit}-`;
        const residual: number = delta + Number(pe.state_income_tax) - n(`${tag}fixed`);
        const repriced: number =
          n("federal-income") +
          n("carried-income") -
          n(`${tag}net`) -
          n(`${tag}federal`) +
          n("city-income") -
          n(`${tag}local`);
        if (p && limit === 419700) {
          near(label, n(`${tag}payment`), id === renter ? 36615.3699 : 33945.5304);
          near(label, repriced, id === renter ? 3.9526 : 8.4787);
        }
        assert.ok(assert.atMost(residual, 0, 15) && assert.atMost(repriced, 0, 15), label);
      }
      if (id === renter && p) {
        assert.equal(result.incomeTax.status, "complete");
        const { returnLines: it } = result.incomeTax.value.stateReturn.bases[0];
        assert.deepEqual(
          [
            it.itemizedLine40Reduction,
            it.itemizedLine40,
            it.itemizedLine41Ratio,
            it.itemizedLine41,
            it.itemizedLine45,
            it.itemizedLine46,
          ],
          [1010, 63412, 0.0157, 36060, 27352, 6838],
        );
        assert.equal(n("limit-419700-fixed"), 28764);
        assert.equal(n("limit-419700-deduction"), 20617);
        assert.equal(Number(row["review-ny-it196"]), n("state-income"));
        near(
          label,
          n("federal-income") + n("carried-income") - n("limit-419700-net") - n("limit-419700-federal"),
          2.2253,
        );
      }
    }
  }
});

test("NY rejects blank zeros and offsetting $14 errors without relying on the evidence digest", () => {
  const id = "NY/single/owner";
  const sample = cases.find(s => s.input.profile === "single" && s.input.tenure === "owner");
  const row = tables.hand.get(id);
  assert.ok(sample && row);
  const generated = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== ""));
  for (const p of ["", "default-"]) {
    const pe = (p ? tables.supplement : tables.oracle).get(id);
    assert.ok(pe);
    checkModel(id, pe, row, p);
    const offset = (row: Row, a: string, b: string) => ({
      ...row,
      [a]: (+row[a] + 14).toFixed(4),
      [b]: (+row[b] - 14).toFixed(4),
    });
    assert.throws(
      () => checkModel(id, offset(pe, "employee_social_security_tax", "employee_medicare_tax"), row, p),
      /employee_social_security_tax/,
    );
    const split = offset(pe, "state_income_tax", "income_tax");
    assert.throws(() => checkModel(id, split, row, p), /\/income_tax/);
    assert.throws(() => checkModel(id, { ...split, income_tax: pe.income_tax }, row, p), /\/state_income_tax/);
    assert.throws(() => checkModel(id, { ...pe, state_refundable_credits: "" }, row, p));
    assert.throws(() => checkSheet(offset(row, "property", "state_gasoline"), generated));
    assert.throws(() => checkSheet(offset(row, `${p}state-income`, `${p}federal-income`), generated));
    for (const k of ["ny-ui", `${p}county-income`, `${p}local-refund`, `${p}schedule-1a`])
      assert.throws(() => checkSheet({ ...row, [k]: "" }, generated));
    const changes: Row[] = [{ "county-income": "" }, { property: "0.0000" }, { "default-local-refund": "16.0000" }];
    for (const change of changes) {
      const hand = new Map(tables.hand).set(id, { ...row, ...change });
      assert.ok(!acceptsRun(scoreCase(sample, { ...tables, hand }, evidence)));
    }
  }
});
