import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import type { FilingUnit } from "../../../src/us/contracts/household.ts";
import type { FederalElection } from "../../../src/us/contracts/stages.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import {
  type CreditInput,
  calculateStateCredits,
  stateCreditCoverage,
} from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, data, inputFor } from "../p6a-mw/helpers.ts";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const wi = data.jurisdictions.find(j => j.jurisdiction === "US-WI");
assert.ok(wi);
const { credits, housingCredits } = parse(read("inputs/WI.yaml"));
const { schedule } = parse(read("../p6b/inputs/2026/midwest/WI.yaml")).incomeTax;
const [column] = validateYear({
  ...data,
  sources: {
    ...data.sources,
    ...parse(read("../p6b/inputs/2026/sources.yaml")),
    ...parse(read("inputs/sources.yaml")),
  },
  jurisdictions: [{ ...wi, incomeTax: { ...wi.incomeTax, schedule, credits }, housingCredits }],
}).jurisdictions;

interface Worksheet {
  id: string;
  wages: number[];
  tax: number;
  expected: Record<string, number>;
  net: number;
  status?: FilingUnit["filingStatus"];
  ownerTax?: number;
  rent?: number;
  subsidized?: boolean;
  adultAge?: number;
  childAges?: number[];
  childMonths?: number[];
  relationship?: FilingUnit["dependents"][number]["relationship"];
  childEligibleSsns?: boolean[];
  otherDependent?: boolean;
  eitcOnly?: boolean;
  federalEitc?: number;
  premiums?: number[];
  traditional?: number[];
  medical?: number;
  gifts?: number;
  mortgage?: number;
  deduction?: number;
  paidTax?: number;
  federalElection?: FederalElection;
  allPrograms?: boolean;
}
const cases: Worksheet[] = JSON.parse(read("golden.json"));

test("the four lookup tables reproduce the printed rows and column endpoints", () => {
  // Hash sorted [lower, exclusive upper, benefit] triples independently transcribed from the DOR pages.
  const digests = {
    "owner-table": "c55b9376e3cce6b7a8f9aee515931260855ffa6bbf6a4438d981e396044f8d5d",
    "renter-table": "3540edb2626b438114338660da04564f9c204e94e79ce1f902cca3700e50c837",
    "table-a": "088565044e30b4dfc3b36cf6f3d2e55f9c1680424b502e99fdced9aa5d92caea",
    "table-b": "5df775a3e2d043e2afd283dbf74787cdd60aa22611ceeb3df166c7917e90c7f0",
  };
  for (const [key, digest] of Object.entries(digests)) {
    const p = housingCredits.programs.find((program: { params: Record<string, unknown> }) => key in program.params);
    const values = p.params[key].map(({ fields }: { fields: Record<string, { value: number }> }) => [
      fields.from.value,
      fields["through-exclusive"].value,
      fields.amount.value,
    ]);
    assert.equal(createHash("sha256").update(JSON.stringify(values)).digest("hex"), digest, key);
  }
});

function input(f: Worksheet): CreditInput {
  const options = { itemizedIncomeOrSalesTax: f.paidTax };
  const value = inputFor({
    ...f,
    jurisdiction: "US-WI",
    afterTax: true,
    renter: f.rent !== undefined,
    options,
    dependentFacts: f.childAges?.map((age, i) => ({
      age,
      monthsInHome: f.childMonths?.[i] ?? 12,
      relationship: f.relationship ?? "child",
      eligibleSsn: f.childEligibleSsns?.[i] ?? true,
      childTaxCreditQualifyingChild: !f.otherDependent && !f.eitcOnly && (f.childEligibleSsns?.[i] ?? true),
      otherDependentCreditEligible: f.otherDependent ?? false,
    })),
  });
  const [base] = complete(calculateStateBase(value, options));
  if (f.adultAge !== undefined) value.filingUnit.adults[0].age = f.adultAge;
  assert.equal(value.federal.pass, "final");
  // Isolate the individual worksheet with the stated Form 1 and federal reference lines.
  value.federal.lines.earnedIncomeCredit = f.federalEitc ?? 0;
  base.deduction = f.deduction ?? 0;
  const select = <P extends { id: string }>(set: { programs: P[] }) => ({
    status: "available" as const,
    programs: set.programs.filter(p => f.allPrograms || p.id in f.expected),
  });
  assert.equal(column.incomeTax.credits.status, "available");
  assert.equal(column.housingCredits.status, "available");
  const state = {
    ...column,
    incomeTax: { ...column.incomeTax, credits: select(column.incomeTax.credits) },
    housingCredits: select(column.housingCredits),
  };
  return {
    ...value,
    data: state,
    base,
    quantities: { ...value.quantities, housingSubsidyStatus: f.subsidized ? "subsidized" : "unknown" },
    schedule: {
      unitId: base.unitId,
      scheduleTax: f.tax,
      recapture: 0,
      surcharges: 0,
      taxBeforeCredits: f.tax,
      returnLines: {},
    },
  };
}
function example(id: string) {
  const fixture = cases.find(f => f.id === id);
  assert.ok(fixture, id);
  return input(fixture);
}

for (const f of cases) {
  test(`Wisconsin worksheet: ${f.id}`, () => {
    const result = complete(calculateStateCredits(input(f)));
    assert.deepEqual(
      Object.fromEntries(
        [...result.nonrefundableCredits, ...result.refundableCredits].map(c => [c.programId, c.amount]),
      ),
      f.expected,
    );
    assert.equal(result.netIncomeTax, f.net);
  });
}

const returns: {
  federalElection: FederalElection;
  wages: number[];
  gifts: number;
  ownerTax: number;
  paidTax: number;
  expected: { federalSalt: number; scheduleTax: number; itemizedCredit: number; net: number };
}[] = JSON.parse(read("pease-returns.json"));

for (const f of returns) {
  test(`Wisconsin Schedule I uses uncapped tax paid with the ${f.federalElection} federal election`, () => {
    const options = { itemizedIncomeOrSalesTax: f.paidTax };
    const value = inputFor({ ...f, jurisdiction: "US-WI", options });
    assert.equal(value.federal.pass, "final");
    assert.equal(value.federal.lines.allowedSalt, f.expected.federalSalt);
    const [base] = complete(calculateStateBase(value, options));
    const state = { ...value, data: column, base };
    const schedule = complete(calculateStateSchedule(state));
    assert.equal(schedule.taxBeforeCredits, f.expected.scheduleTax);
    const result = complete(calculateStateCredits({ ...state, schedule }));
    assert.equal(result.returnLines["credit:wi-itemized-credit:applied"], f.expected.itemizedCredit);
    assert.equal(result.netIncomeTax, f.expected.net);
  });
}

test("Wisconsin registers all five 2026 credit entries", () => {
  assert.ok(stateCreditCoverage.jurisdictions.includes("US-WI"));
  const value = example("joint-liability-order");
  assert.equal(value.data.incomeTax.credits.status, "available");
  assert.equal(value.data.housingCredits.status, "available");
  value.data.incomeTax.credits.programs.reverse();
  value.data.housingCredits.programs.reverse();
  const result = complete(calculateStateCredits(value));
  assert.deepEqual(
    result.nonrefundableCredits.map(c => [c.programId, c.amount]),
    [
      ["wi-itemized-credit", 300],
      ["wi-school-property-credit", 14],
      ["wi-married-couple-credit", 86],
    ],
  );
  assert.equal(result.returnLines["credit:wi-married-couple-credit:entitlement"], 302);
  assert.equal(result.refundableCredits.length, 2);
});

for (const key of ["table-a", "table-b"]) {
  test(`Schedule H rejects an overlap anywhere in ${key}`, () => {
    const v = example("table-b-500");
    const set = structuredClone(v.data.housingCredits);
    assert.equal(set.status, "available");
    const bands = set.programs[0].params[key];
    assert.ok(Array.isArray(bands));
    const band = bands[4];
    assert.ok(typeof band === "object" && "fields" in band);
    const start = band.fields.from;
    assert.ok(typeof start === "object" && "status" in start && start.status === "available");
    start.value--;
    v.data.housingCredits = set;
    const result = calculateStateCredits(v);
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, key);
  });
}

test("subsidized proxy rent is missing only when the household can qualify", () => {
  for (const id of ["subsidized-private-renter-school", "subsidized-private-renter-homestead"]) {
    const v = example(id);
    v.quantities.rentBasis = "acs-gross-rent-proxy";
    const result = calculateStateCredits(v);
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, "jurisdictionInputs.annualQualifyingRent");
    if (id.endsWith("homestead")) {
      v.base.adjustedGrossIncome = 24680;
      assert.equal(complete(calculateStateCredits(v)).refundableCredits[0].amount, 0);
    }
  }
});

test("an uncapped Schedule A total includes both elected sales tax and property tax", () => {
  const value = example("pease-3-percent-includes-taxes");
  value.base.returnLines = {};
  assert.equal(complete(calculateStateCredits(value)).nonrefundableCredits[0].amount, 485);
});

test("a capped federal SALT amount cannot supply the uncapped Pease payment", () => {
  const value = example("pease-80-percent");
  value.base.returnLines = {};
  const result = calculateStateCredits(value);
  assert.equal(result.status, "incomplete");
  assert.equal(result.gaps[0].path, "itemizedIncomeOrSalesTax");
});
