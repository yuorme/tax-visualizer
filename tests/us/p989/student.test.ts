import assert from "node:assert/strict";
import test from "node:test";
import { type FilingUnit, parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { complete, type Fixture, input } from "../p6c-sc/helpers.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

type Adult = Partial<FilingUnit["adults"][number]>;
const claimable: Adult = { claimableAsDependent: true };
const programs = ["pa-tax-forgiveness-relationships"];

/** The credit stage on a filed return. The answer is Schedule SP question 2, blank when omitted. */
function filed(
  { splitAdult, ...fixture }: Partial<Fixture> & { splitAdult?: 0 | 1 },
  adults: Adult[],
  answer?: number,
) {
  const x = input(
    { id: "p989", jurisdiction: "US-PA", programs, income: 0, tax: 0, expected: {}, net: 0, ...fixture },
    year,
  );
  adults.forEach((facts, i) => {
    Object.assign(x.filingUnit.adults[i], facts);
  });
  const returnLines: Record<string, number> = answer === undefined ? {} : { paClaimantForgivenessEligible: answer };
  const unitId = `state-unit:adult-${splitAdult}`;
  const split = splitAdult !== undefined && {
    unitId,
    adultIds: [x.filingUnit.adults[splitAdult].id],
    filingStatus: "married-filing-separately" as const,
  };
  return createStateCreditCalculator({ federalData: year.federal })({
    ...x,
    base: { ...x.base, ...split, returnLines },
    schedule: { ...x.schedule, ...(split && { unitId }) },
  });
}

function check(result: ReturnType<typeof filed>, expected: number | string, tax: number) {
  if (expected === "gap") {
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, "paClaimantForgivenessEligible");
    return;
  }
  const credits = complete(result);
  assert.equal(credits.nonrefundableCredits[0].amount, expected);
  assert.equal(credits.netIncomeTax, tax - Number(expected));
}

for (const { income, tax, yes, no, blank } of golden.single)
  test(`PA claimable student with $${income} follows the claimant's Schedule SP eligibility`, () => {
    const row = { income, tax };
    const student = { ...claimable, age: 19 };
    check(filed(row, [student], 1), yes, tax);
    check(filed(row, [student], 0), no, tax);
    check(filed(row, [student]), blank, tax);
    // Anyone else keeps the table award, even with a leftover answer.
    for (const answer of [undefined, 0, 1]) check(filed(row, [{ claimableAsDependent: false }], answer), yes, tax);
  });

test("PA assumed ineligibility is disclosed, and an established one is not an estimate", () => {
  const { income, tax } = golden.single[0];
  const assumed = complete(filed({ income, tax }, [claimable])).nonrefundableCredits[0];
  assert.match(assumed.assumption ?? "", /may claim this filer/);
  assert.equal(assumed.evidence.estimated, true);
  const established = complete(filed({ income, tax }, [claimable], 0)).nonrefundableCredits[0];
  assert.equal(established.evidence.estimated, false);
});

test("PA forgiveness reads Ohio's positive attestation as federal dependency", () => {
  const { income, tax, yes, no } = golden.single[4];
  check(filed({ income, tax }, [{ ohExemptionAllowableToAnother: true }], 0), no, tax);
  check(filed({ income, tax }, [{ ohExemptionAllowableToAnother: false }], 0), yes, tax);
});

test("PA rejects a question 2 line other than yes or no", () => {
  const { income, tax } = golden.single[4];
  check(filed({ income, tax }, [claimable], 2), "gap", tax);
});

test("PA claimable spouse blocks a joint claim but not the other spouse's separate claim", () => {
  const { joint, separate } = golden.couple;
  const income = golden.couple.wages[0] + golden.couple.wages[1];
  for (const reverse of [false, true]) {
    const order = <T>(values: T[]) => (reverse ? [...values].reverse() : values);
    const adults = order<Adult>([{}, claimable]);
    const common = { income, wages: order(golden.couple.wages), status: "married-filing-jointly" as const };
    for (const [answer, key] of [
      [1, "yes"],
      [0, "no"],
    ] as const) {
      check(filed({ ...common, tax: joint.tax }, adults, answer), joint[key], joint.tax);
      for (const splitAdult of [0, 1] as const) {
        const row = order(separate)[splitAdult];
        check(filed({ ...common, tax: row.tax, splitAdult }, adults, answer), row[key], row.tax);
      }
    }
    // The spouse nobody can claim has no question 2 to answer.
    const { tax, no } = separate[0];
    check(filed({ ...common, tax, splitAdult: reverse ? 1 : 0 }, adults), no, tax);
    check(filed({ ...common, tax: joint.tax }, adults), "gap", joint.tax);
  }
});

test("PA claimable parent gets no allowance for their own child", () => {
  const { income, tax, claimable: dependent, independent } = golden.ownChild;
  const row = { income, tax, childAges: [1] };
  check(filed(row, [claimable], 1), dependent, tax);
  check(filed(row, [claimable]), dependent, tax);
  check(filed(row, [{}]), independent, tax);
});

test("PA household keeps its dependent-filer gap and withholds the Philadelphia refund with it", () => {
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-PA") };
  const refund = (wages: number, facts: Adult) => {
    const s = household("US-PA", { wages: [wages], adultAge: 19, entries: { monthlyQualifyingRent: 0 } });
    Object.assign(s.filingUnit.adults[0], facts);
    const { tax } = calculateHousehold(parseScenario(s), data).results[0];
    return { tax, line: tax.lines.find(l => l.id === "pa-philadelphia-wage-refund") };
  };
  const student = refund(8000, claimable);
  assert.equal(student.tax.status, "incomplete");
  assert.equal(student.tax.eligibleForRanking, false);
  assert.deepEqual(
    student.tax.gaps.map(g => [g.path, g.reason.split(":")[0]]),
    [
      ["pa-philadelphia-wage-refund", "claimableAsDependent"],
      ["income-election", "claimableAsDependent"],
    ],
  );
  assert.equal(student.line?.status, "missing");
  const independent = refund(8000, {});
  assert.equal(independent.tax.status, "complete");
  assert.ok((independent.line?.amount ?? 0) < -15);
  // Above the last SP band there is no refund to withhold. One within $15 is assumed not to be due.
  assert.equal(refund(8751, claimable).line, undefined);
  assert.equal(refund(1000, claimable).line, undefined);
  assert.ok((refund(1000, {}).line?.amount ?? 0) < 0);
});

test("PA filed base keeps the same dependent-filer gap", () => {
  const x = input({ id: "p989", jurisdiction: "US-PA", income: 8000, tax: 0, expected: {}, net: 0 }, year);
  assert.equal(x.federal.pass, "final");
  Object.assign(x.filingUnit.adults[0], claimable);
  const base = calculateStateBase({
    ...x,
    federal: x.federal,
    pass: "final",
    federalTaxSubtraction: 0,
    elections: { ...x.elections, state: "no-deduction" },
  });
  assert.equal(base.status, "incomplete");
  assert.equal(base.gaps[0].path, "claimableAsDependent");
});

test("PA household never awards forgiveness to a claimable filer with a claimed child", () => {
  const s = household("US-PA", { wages: [10000], dependents: [child(1)], entries: { monthlyQualifyingRent: 0 } });
  Object.assign(s.filingUnit.adults[0], claimable);
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-PA") };
  assert.equal(calculateHousehold(parseScenario(s), data).results[0].tax.eligibleForRanking, false);
});
