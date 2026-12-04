import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import type { Datum } from "../../../src/us/contracts/values.ts";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits as calculateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, type GoldenCase, inputFor } from "../p6a-ne/helpers.ts";

type Household = Omit<GoldenCase, "expected" | "id" | "jurisdiction"> & {
  newbornWithItin?: boolean;
  homeValue?: number;
};
interface HousingCase {
  id: string;
  input: Household;
  estimatedOwnerTax?: number;
  medicalDeduction: number;
  routes: {
    elected: 0 | 1 | null;
    propertyDeduction: number;
    taxableIncome: number;
    propertyCredit: number;
    netIncomeTax?: number;
    childCredit?: number;
  }[];
}
const cases: HousingCase[] = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
const election = "nj-property-tax-election";
function loadNewJersey(stage: "p6b" | "p6c-ne") {
  const file = new URL(`../${stage}/inputs/2026/northeast/NJ.yaml`, import.meta.url);
  return jurisdictionDataSchema.parse(parse(readFileSync(file, "utf8")));
}
const schedule = loadNewJersey("p6b");
const credit = loadNewJersey("p6c-ne");
// NJ collector d6f9e0bb, housing.ownerEffectiveRate (ACS 2025).
const ownerRate: Datum<"fraction"> = {
  status: "available",
  unit: "fraction",
  value: 23015962900 / 1436187203700,
  evidence: {
    sources: ["p4-ne-nj-acs-2025"],
    vintage: "2025",
    basis: "derived",
    estimated: true,
    derivation: "Aggregate owner taxes (B25090_001E) divided by aggregate owner value (B25082_001E).",
  },
};

function inputWithHousing(household: Household) {
  const input = inputFor(
    { ...household, jurisdiction: "US-NJ" },
    household.homeValue === undefined ? undefined : { homeValue: household.homeValue, rate: ownerRate },
  );
  input.data.incomeTax.schedule = schedule.incomeTax.schedule;
  const housing = structuredClone(credit.housingCredits);
  const income = structuredClone(credit.incomeTax.credits);
  assert.ok(housing.status === "available" && income.status === "available");
  housing.programs = housing.programs.filter(p => p.program === election);
  income.programs = income.programs.filter(p => household.newbornWithItin && p.program === "nj-child-credit");
  input.data.housingCredits = housing;
  input.data.incomeTax.credits = income;
  if (household.newbornWithItin) {
    // A claimed newborn with a timely ITIN lived with the parent for its entire life.
    Object.assign(input.filingUnit.dependents[0], {
      age: 0,
      monthsInHome: 1,
      eligibleSsn: false,
      eitcQualifyingChild: false,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    });
  }
  return input;
}

for (const c of cases) {
  test(`NJ Worksheet H: ${c.id}`, () => {
    for (const preliminary of [true, false]) {
      const input = inputWithHousing({ ...c.input, preliminary });
      if (c.estimatedOwnerTax !== undefined) {
        const bill = input.jurisdictionInputs.annualOwnerTax;
        assert.ok(bill.status === "available" && bill.origin === "Default");
        assert.equal(Math.round(bill.value * 10000) / 10000, c.estimatedOwnerTax);
      }
      const before = structuredClone(input);
      const iterable = complete(stateBaseCandidates(input));
      const candidates = [...iterable];
      assert.deepEqual([...iterable], candidates);
      assert.equal(candidates.length, c.routes.length);
      c.routes.forEach((expected, index) => {
        const candidate = candidates[index];
        assert.equal(candidate.filing, "federal-unit");
        assert.equal(candidate.bases.length, 1);
        const [base] = candidate.bases;
        assert.equal(base.returnLines.propertyTaxCreditElected, expected.elected ?? undefined);
        assert.equal(
          base.returnLines.propertyTaxDeduction,
          expected.elected === null ? undefined : expected.propertyDeduction,
        );
        assert.equal(base.returnLines.medicalDeduction, c.medicalDeduction);
        assert.equal(base.deduction, c.medicalDeduction + expected.propertyDeduction);
        assert.equal(base.taxableIncome, expected.taxableIncome);
        const schedule = complete(calculateStateSchedule({ ...input, base }));
        const result = complete(calculateCredits({ ...input, base, schedule }));
        const refund = (id: string) => result.refundableCredits.find(c => c.programId === id)?.amount;
        assert.equal(refund(election), expected.propertyCredit);
        if (expected.childCredit !== undefined) assert.equal(refund("nj-child-credit"), expected.childCredit);
        if (expected.netIncomeTax !== undefined) {
          // P6b keeps its floating-point schedule tax through credit reconciliation.
          const tolerance = Number.EPSILON * Math.abs(expected.netIncomeTax);
          assert.ok(Math.abs(result.netIncomeTax - expected.netIncomeTax) <= tolerance);
        }
      });
      assert.deepEqual(input, before);
    }
  });
}

for (const tenure of ["owner", "renter"] as const) {
  test(`NJ ${tenure} reports missing payments only above the gross-income threshold`, () => {
    const key = tenure === "owner" ? "annualOwnerTax" : "annualQualifyingRent";
    for (const wage of [10000, 10001]) {
      const input = inputWithHousing({ wages: [wage], tenure });
      input.jurisdictionInputs[key] = { status: "missing", unit: "USD/year", reason: "No payment supplied" };
      const candidates = stateBaseCandidates(input);
      if (wage === 10001) {
        assert.equal(candidates.status, "incomplete");
        assert.equal(candidates.gaps[0].path, `jurisdictionInputs.${key}`);
      } else {
        const [candidate] = complete(candidates);
        const [base] = candidate.bases;
        const schedule = complete(calculateStateSchedule({ ...input, base }));
        const result = complete(calculateCredits({ ...input, base, schedule }));
        assert.equal(result.refundableCredits[0].amount, 0);
      }
    }
  });
}

test("an unresolved line 39 base cannot be scored for eligible housing", () => {
  const input = inputWithHousing({ wages: [35000], ownerTax: 100 });
  const [base] = complete(calculateStateBase(input));
  const schedule = complete(calculateStateSchedule({ ...input, base }));
  const unresolved = calculateCredits({ ...input, base, schedule });
  assert.equal(unresolved.status, "incomplete");
  assert.equal(unresolved.gaps[0].path, "base.returnLines.propertyTaxCreditElected");

  input.data.housingCredits = { status: "missing", reason: "Base-only input" };
  const [ordinary] = complete(stateBaseCandidates(input));
  assert.deepEqual(ordinary.bases, [base]);
  const missing = calculateCredits({ ...input, base: ordinary.bases[0], schedule });
  assert.equal(missing.status, "incomplete");
  assert.equal(missing.gaps[0].path, "housingCredits");
});

test("NJ rejects crossed Worksheet H bases and schedules in both passes", () => {
  const owner = cases.find(c => c.id === "owner-medical-and-deduction-win");
  assert.ok(owner);
  const idsByPass = [];
  for (const preliminary of [true, false]) {
    const input = inputWithHousing({ ...owner.input, preliminary });
    const [deduction, credit] = [...complete(stateBaseCandidates(input))].map(c => c.bases[0]);
    for (const [base, other] of [
      [credit, deduction],
      [deduction, credit],
    ]) {
      const schedule = complete(calculateStateSchedule({ ...input, base: other }));
      const crossed = calculateCredits({ ...input, base, schedule });
      assert.equal(crossed.status, "incomplete");
      assert.equal(crossed.gaps[0].path, "base.unitId");
    }
    idsByPass.push([deduction.unitId, credit.unitId]);
  }
  assert.deepEqual(idsByPass[0], idsByPass[1]);
});

test("candidate enumeration requires one active full-year housing formula for the filing status", () => {
  for (const invalid of [
    "missing",
    "duplicate",
    "other-status",
    "early-end",
    "late-start",
    "disabled",
    "missing-cap",
  ]) {
    const input = inputWithHousing({ wages: [35000], ownerTax: 100 });
    const set = input.data.housingCredits;
    assert.equal(set.status, "available");
    const program = set.programs[0];
    if (invalid === "missing") set.programs = [];
    if (invalid === "duplicate") set.programs.push({ ...program, id: "duplicate" });
    if (invalid === "other-status") program.filingStatuses = ["head-of-household"];
    if (invalid === "early-end") program.effective.through = "2026-06-30";
    if (invalid === "late-start") program.effective.from = "2026-07-01";
    if (invalid === "disabled") program.params["model-enabled"] = false;
    if (invalid === "missing-cap") delete program.params["deduction-cap"];
    const result = stateBaseCandidates(input);
    assert.equal(result.status, "incomplete", invalid);
    if (invalid === "late-start" || invalid === "early-end") assert.equal(result.gaps[0].path, election);
  }
});

test("NJ keeps both housing routes on the same federal filing unit", () => {
  const input = inputWithHousing({ wages: [45000, 35000], ownerTax: 500 });
  assert.equal(calculateStateBase(input, { filing: "separate-on-one-return" }).status, "incomplete");
  const candidates = [...complete(stateBaseCandidates(input))];
  assert.equal(candidates.length, 2);
  for (const [index, candidate] of candidates.entries()) {
    assert.equal(candidate.bases.length, 1);
    const [base] = candidate.bases;
    assert.deepEqual(
      base.adultIds,
      input.filingUnit.adults.map(adult => adult.id),
    );
    assert.equal(base.deduction, [500, 0][index]);
    const schedule = complete(calculateStateSchedule({ ...input, base }));
    const result = complete(calculateCredits({ ...input, base, schedule }));
    assert.equal(result.refundableCredits.find(c => c.programId === election)?.amount, [0, 50][index]);
  }
});
