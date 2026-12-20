import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { context, preview } from "../../../scripts/us/acceptance/batch.ts";
import { controlProfiles, launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun } from "../../../scripts/us/acceptance/compare.ts";
import {
  guardCell,
  guardDigest,
  guardedPreview,
  guardInput,
  guardLiveHolds,
  guardRun,
  guardViews,
  stateBounds,
  verifyCoverage,
} from "../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../scripts/us/acceptance/scope.ts";

const ctx = context();

test("one unit, cent or fourth decimal fails its own cell assertion", () => {
  for (const [label, kind, expected, step] of [
    ["eligible", "flag", 0, 1],
    ["homes", "count", 30, 1],
    ["refund", "amount", -384, 0.01],
    ["direct", "amount", 12.3456, 0.0001],
    ["ME/single/owner/property", "amount", 3327.9509, 0.0001],
    ["exact fractional", "exact", 12.3456, 0.0001],
  ] as const) {
    guardCell(label, expected, expected, kind);
    for (const sign of [-1, 1])
      assert.throws(() => guardCell(label, expected + sign * step, expected, kind), /expected/);
  }
  assert.throws(() => guardCell("eligible", 0.005, 0, "flag"));
  for (const label of [
    "OR/single/owner/or-workers-benefit-fund",
    "CT/single/owner/ct-paid-leave",
    "NJ/single-senior-retired/owner/nj-stay",
  ])
    assert.throws(() => guardCell(label, 18.720000000000002, 18.72));
  assert.throws(() => guardCell("homes", 30.000000001, 30, "count"));
  assert.throws(() => guardCell("exact", 12.34564, 12.3456, "exact"));
  guardCell("rounded", 12.34564, 12.3456);
});

test("integer-dollar noise passes but sub-cent changes and missing zeros fail", () => {
  guardCell("CO/hoh-one-child/owner/co-famli", 242.00000000000003, 242);
  guardCell("ME/single-high-itemizing/renter/sales", 977.9999999999999, 978);
  for (const value of [0, 1, -384, 1992])
    for (const shift of [0.005, 0.00004]) assert.throws(() => guardCell("dollars", value + shift, value));
  for (const actual of [undefined, null, "", false, NaN, Infinity])
    assert.throws(() => guardCell("zero", actual as number, 0));
});

test("one home cannot trade a weaker state comparison for a tighter city comparison", () => {
  const { check, verify, result, cases } = guardedPreview("GA", ctx);
  const id = "GA/single/owner";
  for (const run of result.runs) if (run.id !== id) check(run.id);
  const sample = cases.find(s => s.input.profile === "single" && s.input.tenure === "owner");
  const line = sample?.result.tax.lines.find(l => l.id === "state-income");
  const row = result.tables.hand.get(id);
  assert.ok(line?.amount !== undefined && row);
  line.amount += 0.005;
  const { within } = stateBounds("GA", () => {});
  assert.ok(within(line.amount, Number(row["state-income"]), 0.01));
  assert.equal(sample?.result.tax.lines.find(l => l.id === "city-income")?.amount, Number(row["city-income"]));
  assert.throws(() => check(id), /GA\/single\/owner\/state-income expected/);
  assert.throws(verify, /missing comparisons.*GA\/single\/owner\/state-income/);
});

test("NC rejects refund substitution, target against itself, computed keys and aliased comparisons", () => {
  const { check, verify, result, cases } = guardedPreview("NC", ctx);
  const id = "NC/single/owner";
  const row = result.tables.hand.get(id);
  const sample = cases.find(s => s.input.profile === "single" && s.input.tenure === "owner");
  const line = sample?.result.tax.lines.find(l => l.id === "state-income");
  assert.ok(row && line?.amount !== undefined);
  const target = Number(row["state-income"]);
  assert.equal(Number(row["state-refund"]), 0);
  for (const args of [
    [id, "state-income", "state-refund"],
    [id, target, target],
    [id, 0, 0],
  ])
    assert.throws(() => Reflect.apply(check, undefined, args), /only a home key/);
  for (const run of result.runs) if (run.id !== id) check(run.id);
  const key = ["am", "ount"].join("");
  const loose = Math.abs;
  line.amount += 0.005;
  assert.ok(loose(Reflect.get(line, key) - target) < 0.01);
  assert.throws(verify, /missing comparisons.*NC\/single\/owner\/state-income/);
  row["state-income"] = String(line.amount);
  assert.throws(() => check(id), /state-income expected 1819/);
});

test("Maine withholding and Rhode Island municipal credit use the run and private evidence", () => {
  for (const [state, id, field, expected, shift] of [
    ["ME", "ME/mfj-child-care/owner", "state_withheld_income_tax", 1779, 0.0001],
    ["RI", "RI/single-senior-working-pension/owner", "ri-municipal-credit", 229.2, 0.00004],
  ] as const) {
    const { check, result } = guardedPreview(state, ctx);
    const row = (state === "ME" ? result.tables.oracle : result.tables.hand).get(id);
    assert.ok(row);
    assert.equal(Number(row[field]), expected);
    row[field] = String(expected + shift);
    assert.throws(() => check(id), new RegExp(field));
    assert.throws(() => guardCell(`${id}/${field}`, expected + shift, expected));
  }
});

test("each home is required once, including zeros", () => {
  const { check, verify, result } = guardedPreview("NC", ctx);
  const id = "NC/single/owner";
  assert.throws(() => check("NC/single/invalid"));
  for (const run of result.runs) check(run.id);
  assert.throws(() => check(id), /duplicate/);
  verify();
});

test("NJ Stay and review relief remain exact in both directions for all four owners", () => {
  const { result } = guardedPreview("NJ", ctx);
  let owners = 0;
  for (const [id, row] of result.tables.hand) {
    if (!row["review-relief"]) continue;
    owners++;
    for (const [field, expected] of [
      ["nj-stay", 1687.5],
      ["review-relief", 3687.5],
    ] as const) {
      assert.equal(Number(row[field]), expected);
      for (const shift of [-0.00004, 0.00004])
        assert.throws(() => guardCell(`${id}/${field}`, expected + shift, expected));
    }
  }
  assert.equal(owners, 4);
});

test("two ULPs are the maximum, strict bounds exclude both endpoints and probes require supported amounts", () => {
  const { within, atMost } = stateBounds("probe", () => {});
  for (const sign of [-1, 1]) {
    const ulp = 2 ** -34;
    guardCell("dollars", 442529 + sign * 2 * ulp, 442529);
    assert.throws(() => guardCell("dollars", 442529 + sign * 3 * ulp, 442529));
    assert.equal(within(sign * 0.01, 0, 0.01), false);
    assert.equal(atMost(sign * 0.01, 0, 0.01), true);
    for (const amount of [2 ** 24, 2 ** 44, 2 ** 45]) {
      assert.throws(() => guardCell("dollars", sign * amount + 0.005, sign * amount), /outside guard self-test range/);
      assert.throws(() => guardCell("dollars", sign * amount, sign * amount), /outside guard self-test range/);
    }
  }
});

test("exact, Michigan city, Maine AGI and unregistered cells retain their tightest precision", () => {
  assert.throws(() => guardCell("RI/single-senior-working-pension/owner/ri-municipal-credit", 229.20004, 229.2));
  const city = "MI/single/owner/city-income";
  const amount = 143.34873258;
  guardCell(city, amount + 1e-9, amount);
  for (const shift of [1e-8, 0.00001]) assert.throws(() => guardCell(city, amount + shift, amount));
  const agi = "ME/mfj-high-itemizing/owner/me-agi";
  guardCell(agi, 442529 + 2 ** -34, 442529);
  for (const shift of [2 ** -32, 0.0001]) assert.throws(() => guardCell(agi, 442529 + shift, 442529));
  for (const label of ["ME/single/owner/unknown", "ME/invalid/owner/property", "IA/single/invalid/city-income"])
    assert.throws(() => guardCell(label, 12.34568, 12.3456));
});

test("more loose checks cannot replace an exact or tighter registered comparison", () => {
  const counts = { exact: 132, equal: 950, deep: 652, "<0.0001": 7344, "<0.01": 248, "<0.04": 120, "<0.02": 16 };
  verifyCoverage("DE", counts);
  for (const rule of ["exact", "<0.0001"] as const)
    assert.throws(
      () => verifyCoverage("DE", { ...counts, [rule]: counts[rule] - 1, "<0.01": counts["<0.01"] + 1 }),
      /expected at least/,
    );
});

test("live Iowa city income retains the strict Midwest cent bound, captured cells remain exact", () => {
  const label = "IA/mfj-high-itemizing/renter/city-income";
  const expected = 493.0221;
  const live = 493.0215987156569;
  guardCell(label, live, expected);
  for (const sign of [-1, 1]) {
    guardCell(label, expected + sign * 0.0099, expected);
    assert.throws(() => guardCell(label, expected + sign * 0.01, expected));
  }
  assert.throws(() => guardCell(label, live, expected, "exact"));
  assert.throws(() => guardCell("MI/mfj-high-itemizing/renter/city-income", live, expected));
  assert.throws(() => guardCell("IA/mfj-high-itemizing/renter/other", live, expected));
});

test("original inputs reject substituted digests and added zero or empty receipts even after rehashing", () => {
  const [sample] = launchCases(new Set(["OK"]), controlProfiles(), ctx.data);
  const row = ctx.base.oracle.get(`OK/${sample.input.profile}/${sample.input.tenure}`);
  assert.ok(row);
  guardInput(sample, row);
  assert.throws(() => guardDigest("ME", "0".repeat(64)), /capture pin/);
  assert.throws(() => guardInput({ ...sample, digest: "0".repeat(64) }, row), /capture digest/);
  for (const extra of [{ okOtherReceipts: 0 }, { okEitcReceived: {} }]) {
    const input = structuredClone(sample.input);
    Object.assign(input.filingUnit, extra);
    const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    assert.throws(() => guardInput({ input, digest }, row), /capture digest/);
    assert.throws(() => guardInput({ input, digest }, { ...row, digest }), /pinned capture digest/);
    assert.throws(() => guardInput({ input, digest: sample.digest }, row), /input/);
  }
});

test("exact home, column and edit identities reject malformed, duplicate and relabelled views", () => {
  const result = preview("OK", ctx);
  guardViews(ctx, result);
  for (const view of ["homeowner", "home-invalid", "column:US-OH", "edit:rent"]) {
    const runs = structuredClone(result.checks.runs);
    runs[0].view = view;
    assert.throws(() => guardViews(ctx, { ...result, checks: { ...result.checks, runs } }));
  }
  const runs = structuredClone(result.checks.runs);
  runs[0] = runs[2];
  assert.throws(() => guardViews(ctx, { ...result, checks: { ...result.checks, runs } }));
});

test("DC live renter holds retain every profile, reason, path and issue", () => {
  const result = preview("DC", ctx);
  guardLiveHolds(ctx, result);
  let status: typeof result.status;
  for (const change of [
    () => status.blockers.pop(),
    () => status.blockers[1].profiles.pop(),
    () => status.blockers[1].issues.push(736),
    () => {
      status.blockers[1].path = "quantities.qualifyingRentMonths";
    },
    () => {
      status.blockers[1].reason = "changed";
    },
  ]) {
    status = structuredClone(result.status);
    change();
    assert.throws(() => guardLiveHolds(ctx, { ...result, status }));
  }
  const checks = structuredClone(result.checks);
  checks.findings[0].view = "edit:rent";
  assert.throws(() => guardLiveHolds(ctx, { ...result, checks }));
});

test("ME rejects an original worksheet hidden by the overlay", () => {
  const hand = new Map(ctx.base.hand);
  const row = preview("ME", ctx).tables.hand.get("ME/mfj-child-care/owner");
  assert.ok(row);
  hand.set("ME/mfj-child-care/owner", row);
  assert.throws(() => guardedPreview("ME", { ...ctx, base: { ...ctx.base, hand } }), /before overlay/);
});

test("a raw mismatch cannot mask a second error, missing worksheet, blank or dropped zero", () => {
  const { result, cases, raw, verify, check } = guardedPreview("ME", ctx);
  for (const run of result.runs) check(run.id);
  const id = "ME/mfj-child-care/owner";
  const index = raw.findIndex(r => r.id === id);
  const sheet = result.tables.hand.get(id);
  assert.ok(sheet && index >= 0);
  const pe = result.tables.oracle.get(id);
  assert.ok(pe);
  const input = structuredClone(cases[index].input);
  Object.assign(input.filingUnit, { extraReceipt: 0 });
  const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  assert.throws(() => guardInput({ input, digest }, { ...pe, digest }, true), /pinned capture digest/);
  assert.equal(acceptsRun(raw[index]), false);
  const reconcile = () =>
    guardRun(result.runs[index], sheet, raw[index], cases[index], result.tables, readEvidence("ME"));
  reconcile();
  const aligned = raw[index].filedWorksheets?.aligned;
  assert.ok(aligned);
  const delta = aligned.delta;
  aligned.delta = 1234;
  assert.throws(reconcile, /raw\/aligned worksheet delta/);
  assert.throws(verify);
  aligned.delta = delta;
  const corrected = result.runs[index].filedWorksheets?.aligned;
  assert.ok(corrected);
  const stagedDelta = corrected.delta;
  corrected.delta = 1234;
  assert.throws(reconcile, /staged\/aligned worksheet delta/);
  corrected.delta = stagedDelta;
  const worksheets = raw[index].filedWorksheets;
  assert.ok(worksheets);
  delete raw[index].filedWorksheets;
  assert.throws(reconcile);
  raw[index].filedWorksheets = worksheets;
  const stateIncome = sheet["state-income"];
  sheet["state-income"] = "";
  assert.throws(reconcile, /state-income/);
  assert.throws(verify);
  sheet["state-income"] = stateIncome;
  reconcile();
  verify();
  for (const group of [raw, result.runs]) {
    const saved = group[index];
    const run = structuredClone(saved);
    group[index] = run;
    const reject = (mutate: () => void) => {
      Object.assign(run, structuredClone(saved));
      mutate();
      assert.throws(verify);
    };
    reject(() => {
      run.complete = false;
    });
    reject(() => {
      delete run.filedWorksheets;
    });
    reject(() => run.filedWorksheets?.aligned?.failures.push("bad"));
    reject(() => run.worksheetTotals.push(16));
    reject(() => {
      run.delta += 0.0001;
    });
    reject(() => {
      if (run.comparable) run.comparable.delta += 0.0001;
    });
    reject(() => {
      run.handDelta = (run.handDelta ?? 0) + 0.0001;
    });
    group[index] = saved;
  }
  const saved = raw.pop();
  assert.ok(saved);
  assert.throws(verify);
  raw.push(saved);
  const staged = result.runs.pop();
  assert.ok(staged);
  assert.throws(verify);
  result.runs.push(staged);
  assert.equal(sheet["city-income"], "0.0000");
  result.tables.hand.set(id, { ...sheet, "city-income": "" });
  assert.throws(verify);
  result.tables.hand.set(id, sheet);
  const sales = cases[index].result.tax.lines.find(l => l.id === "sales");
  assert.ok(sales?.amount !== undefined);
  const amount = sales.amount;
  sales.amount += 0.00004;
  assert.throws(verify);
  sales.amount = amount;
  const income = cases[index].result.incomeTax;
  assert.equal(income.status, "complete");
  const credits = income.value.stateTaxes[0].refundableCredits;
  const zero = credits.find(c => c.amount === 0);
  assert.ok(zero);
  income.value.stateTaxes[0].refundableCredits = credits.filter(c => c !== zero);
  assert.throws(verify);
  income.value.stateTaxes[0].refundableCredits = credits;
  verify();
});
