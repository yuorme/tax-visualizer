import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { context, preview, promote, summary } from "../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, parseTable, scoreCase } from "../../../scripts/us/acceptance/compare.ts";
import { guardCell, guardedPreview } from "../../../scripts/us/acceptance/guard.ts";
import { csv, report } from "../../../scripts/us/acceptance/report.ts";
import { readEvidence, reviewedCaptures, withFacts } from "../../../scripts/us/acceptance/scope.ts";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { PublicationProfile } from "../../../src/us/data/schema.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { applyCareDrafts } from "../../../src/us/ui/topics/care.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";

const ctx = context();
const ok = readEvidence("OK");
const launch = withFacts(ctx.launch, ok);

test("wave 6 retains the reviewed PA and OK comparisons separately from the original observations", () => {
  const states = new Set(["OK", "PA"]);
  const runs = [...states].flatMap(state => preview(state, ctx).runs);
  const ledger = report(runs, ctx.previous, states);
  const saved = readFileSync("docs/verification/2026/sources/p736-wave6-triage.csv", "utf8");
  const rows = parseTable(saved);
  assert.equal(rows.size, 60);
  const lines = csv(ledger)
    .trimEnd()
    .split("\n")
    .filter((line, i) => !i || states.has(line.split(",")[0]));
  assert.equal(`${lines.join("\n")}\n`, saved);
  for (const { id, state, digest } of runs) {
    const row = rows.get(id);
    const live = ctx.previous.get(id);
    const original = ctx.base.oracle.get(id);
    assert.ok(row && live && original, id);
    assert.equal(row.acceptance, "pass", id);
    if (state === "PA") {
      assert.deepEqual(live, row, id);
      assert.equal(digest, original.digest);
    } else {
      assert.equal(live.acceptance, "fail", id);
      assert.equal(row.control_outcome, live.outcome, id);
      assert.equal(row.control_acceptance, live.acceptance, id);
    }
  }
});

test("the OK review covers ten receipt histories and cannot clear the four missing comparison bills", () => {
  const { result, cases, check, verify } = guardedPreview("OK", ctx);
  const detail = summary(result);
  assert.deepEqual(reviewedCaptures.OK, {
    digest: "da85221efbe6dad49dd38e0fc2dee6144fd1e01f8f432beafce2d8b0dc1263e1",
    review: "https://github.com/yuorme/tax-visualizer/pull/1089#issuecomment-7933290333",
  });
  assert.deepEqual([detail.pass, detail.rawMismatch, detail.otherBlockers, detail.publication], [30, 0, 1, "withheld"]);
  assert.equal(detail.worst?.id, "OK/mfj-senior-working/owner");
  assert.equal(detail.worst.delta.toFixed(8), "4.00002262");
  assert.throws(() => promote(ctx, new Map([["OK", ok.digest]])), /blocked OK/);
  let receipts = 0;
  for (const sample of cases) {
    const { profile, tenure, filingUnit } = sample.input;
    const id = `OK/${profile}/${tenure}`;
    check(id);
    const sheet = result.tables.hand.get(id);
    const original = ctx.base.oracle.get(id);
    const staged = result.tables.oracle.get(id);
    assert.ok(sheet && original && staged);
    if (filingUnit.okEitcReceived) {
      receipts++;
      assert.notEqual(staged.digest, original.digest);
      assert.deepEqual({ ...staged, digest: original.digest }, original, id);
      assert.deepEqual(filingUnit.okEitcReceived, { federal: Number(sheet["ok-line9"]), oklahoma: 0 });
      assert.equal(filingUnit.okSalesClaim, "ordinary");
      assert.equal(filingUnit.okOtherReceipts, 0);
    } else assert.deepEqual(staged, original, id);
    if (profile === "hoh-one-child") {
      assert.deepEqual(
        [sheet["ok-gross-relief"], sheet["ok-sales-relief"], sheet["state-income"]],
        ["0.0000", "80.0000", "1008.0000"],
      );
    }
    if (profile === "single-senior-retired") {
      const copy = structuredClone(sample);
      assert.equal(copy.result.incomeTax.status, "complete");
      const tax = copy.result.incomeTax.value.stateTaxes[0];
      tax.refundableCredits = tax.refundableCredits.filter(c => c.programId !== "ok-property-refund");
      const missing = scoreCase(copy, result.tables, ok);
      assert.ok(missing.lineFailures?.includes("ok-property-refund"), id);
      assert.equal(acceptsRun(missing), false);
    }
  }
  assert.equal(receipts, 10);
  verify();
});

// Copy only wage form fields. Build all other facts through the controls offered
// for the current estimate, without an example residence or injected claims.
function enter(p: PublicationProfile, tenure: UsScenario["tenure"], home: UsScenario["home"], code: "US-PA" | "US-OK") {
  const s = changeHome(defaultUsScenario(), home);
  const view = viewSchema.parse({ advanced: topicNames, destination: home === code ? undefined : code });
  const estimate = (scenario: UsScenario) =>
    topicEstimate({ scenario: restoreUsScenario(scenario), destination: view.destination }, ctx.data);
  const set = (topic: Topic, values: Record<string, string | number>) => {
    const fields = fieldsFor(topic, s, view, estimate(s));
    const entries = new Map<string, string>();
    for (const [key, value] of Object.entries(values)) {
      const field = fields.find(f => f.id === key);
      assert.ok(field?.set, `${p.id}/${home}/${topic}/${key}`);
      if (field.choices)
        assert.ok(
          field.choices.some(([choice]) => choice === String(value)),
          key,
        );
      entries.set(key, String(value));
    }
    applyTopicPending(topic, s, view, entries);
  };
  const unit = p.filingUnit;
  s.filingUnit.filingStatus = unit.filingStatus;
  s.filingUnit.adults = unit.adults.map(({ id, age, eligibleSsn, grossAnnualWages }) => ({
    id,
    age,
    eligibleSsn,
    grossAnnualWages,
  }));
  s.filingUnit.dependents = unit.dependents.map(
    ({
      id,
      age,
      eligibleSsn,
      monthsInHome,
      relationship,
      fullTimeStudent,
      permanentlyDisabled,
      eitcQualifyingChild,
      childTaxCreditQualifyingChild,
      otherDependentCreditEligible,
    }) => ({
      id,
      age,
      eligibleSsn,
      monthsInHome,
      relationship,
      fullTimeStudent,
      permanentlyDisabled,
      eitcQualifyingChild,
      childTaxCreditQualifyingChild,
      otherDependentCreditEligible,
    }),
  );
  set("Home", { tenure });
  if (unit.dependentCare)
    applyCareDrafts(
      s.filingUnit,
      unit.dependentCare.persons.map(c => ({
        personId: c.personId,
        ageAtCare: String(c.ageAtCare),
        netExpenses: String(c.netExpenses),
        incapableOfSelfCare: false,
      })),
    );
  if (p.household.annualCharitableGifts) set("Household", { annualCharitableGifts: p.household.annualCharitableGifts });
  if (tenure === "owner" && p.ownerHousehold?.annualMortgageInterest)
    set("Home", { annualMortgageInterest: p.ownerHousehold.annualMortgageInterest });
  const pa = code === "US-PA";
  const senior = p.id.includes("-senior-");
  for (const [i, a] of unit.adults.entries()) {
    const n = i + 1;
    if (a.annualHealthPremium !== undefined) set("Household", { [`premium-${n}`]: a.annualHealthPremium });
    if (a.annualQualifyingPension) {
      set("Retirement", { [`annualQualifyingPension-${n}`]: a.annualQualifyingPension });
      if (pa) {
        set("Retirement", { [`paPension-${n}`]: "ordinary" });
        set("Retirement", { [`paTaxablePension-${n}`]: 0 });
      } else set("Retirement", { [`okExemptPension-${n}`]: 0 });
    }
    const b = a.socialSecurityBenefits;
    if (b)
      set("Retirement", {
        [`socialSecurityGross-${n}`]: b.gross,
        [`socialSecurityTaxable-${n}`]: b.taxable,
        [`socialSecurityNontaxable-${n}`]: b.gross - b.taxable,
      });
  }
  if (senior && tenure === "owner" && (home === code || pa))
    set("Home", { [home === code ? "annualPropertyBill" : "paComparisonPropertyBill"]: pa ? 3000 : 1600 });
  if (pa) {
    set("Home", { permanentlyDisabledUnableToWork: "false", widowedDuringYear: "false" });
    if (senior)
      set("Home", {
        householdIncomeLine13: unit.adults.reduce(
          (n, a) =>
            n + a.grossAnnualWages + (a.annualQualifyingPension ?? 0) + (a.socialSecurityBenefits?.gross ?? 0) / 2,
          0,
        ),
        ...(tenure === "owner"
          ? { qualifyingPropertyTaxPaid: 3000, supplementalCityResident: "false" }
          : { qualifyingRentPaid: 15948, landlordPaidTaxOrPilt: "true" }),
      });
  } else if (senior && tenure === "owner" && home !== code) {
    // The only editable bill belongs to Ohio. Even entering the same amount
    // there leaves the Oklahoma parcel unknown and can mask later questions.
    set("Home", { annualPropertyBill: 1600 });
    assert.equal(s.homeOverrides?.home, "US-OH");
    assert.equal(s.homeOverrides.annualPropertyBill, 1600);
  } else {
    const facts = p.caseFacts?.find(f => f.jurisdiction === code && f.tenure === tenure)?.filingUnit;
    if (facts?.okEitcReceived || p.id === "single-senior-retired") {
      set("Household", {
        okSalesClaim: "ordinary",
        okOtherReceipts: 0,
        "okReceived-federal": facts?.okEitcReceived?.federal ?? 0,
        "okReceived-oklahoma": 0,
      });
    }
  }
  assert.equal(s.seniorResidence, undefined);
  const side = home === code ? "home" : "destination";
  const expected = estimate(profileScenario(p, tenure, home, code))[side];
  assert.equal(expected.status, "available");
  assert.equal(expected.tax.status, "complete");
  const actual = estimate(s)[side];
  assert.equal(actual.status, "available");
  return { actual: actual.tax, expected: expected.tax.netYearlyTax };
}

for (const [code, neighbour] of [
  ["US-PA", "US-OR"],
  ["US-OK", "US-OH"],
] as const) {
  test(`${code} launch totals through the personal editor at home and from ${neighbour}`, () => {
    const held = [];
    let matched = 0;
    for (const home of [code, neighbour])
      for (const profile of launch.profiles)
        for (const tenure of profile.tenures) {
          const { actual, expected } = enter(profile, tenure, home, code);
          const id = `${profile.id}/${tenure}`;
          if (actual.status !== "complete") {
            assert.equal(home, "US-OH");
            assert.equal(actual.netYearlyTax, null);
            assert.ok(
              actual.gaps.some(g => g.reason.includes("Oklahoma senior freeze")),
              id,
            );
            held.push(id);
          } else {
            guardCell(`${code}/${home}/${id}`, actual.netYearlyTax, expected, "exact");
            matched++;
          }
        }
    assert.equal(matched, code === "US-OK" ? 56 : 60);
    const checks = preview(code.slice(3), ctx).checks;
    assert.deepEqual(
      checks.findings.map(f => [f.profile, f.view, f.path]),
      held.map(id => [id, "column:US-OH", "annualPropertyBill"]),
    );
  });
}
