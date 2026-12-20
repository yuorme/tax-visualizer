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
  guardViews,
} from "../../../scripts/us/acceptance/guard.ts";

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
  const { result, cases, raw, verify } = guardedPreview("ME", ctx);
  const id = "ME/mfj-child-care/owner";
  const index = raw.findIndex(r => r.id === id);
  const sheet = result.tables.hand.get(id);
  assert.ok(sheet && index >= 0);
  assert.equal(acceptsRun(raw[index]), false);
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
