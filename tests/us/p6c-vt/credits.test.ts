import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import { type CreditInput, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { complete, entry, type Fixture, input as makeInput, near } from "../p6c-sc/helpers.ts";

const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, file), "utf8");
const national = loadYear(2026, path.join(import.meta.dirname, "../p5/inputs"));
const data = validateYear({
  ...national,
  sources: { ...national.sources, ...parse(read("inputs/sources.yaml")) },
  jurisdictions: [parse(read("inputs/VT.yaml"))],
});
const calculate = createStateCreditCalculator({ federalData: data.federal });

interface Example extends Omit<Fixture, "jurisdiction" | "tax" | "expected" | "net"> {
  tax?: number;
  credit?: number;
  gap?: string;
  deferredGap?: string;
  entitlement?: number;
  charity?: number;
  reliefIncluded?: boolean;
  subsidy?: CreditInput["quantities"]["housingSubsidyStatus"];
  rentBasis?: CreditInput["quantities"]["rentBasis"];
  county?: string;
  federalElection?: CreditInput["elections"]["federal"];
}
const golden: Record<string, Example[]> = JSON.parse(read("golden.json"));

function input(example: Example, programs?: string[]) {
  const value = makeInput(
    { ...example, jurisdiction: "US-VT", tax: example.tax ?? 1000, expected: {}, net: 0, programs },
    data,
  );
  value.quantities.annualCharitableGifts = entry(example.charity ?? 0, "USD/year");
  value.quantities.housingSubsidyStatus = example.subsidy ?? "unsubsidized";
  value.quantities.rentBasis = example.rentBasis ?? "actual-qualifying-rent";
  value.jurisdictionInputs.propertyReliefAlreadyIncluded = example.reliefIncluded ?? true;
  value.elections.federal = example.federalElection ?? "standard";
  if (example.county) {
    // Isolate a county's contribution through the normal registry. The public scenario uses all 14 weights.
    const housing = value.data.housingCredits;
    assert.ok(housing.status === "available");
    const params = housing.programs.find(p => p.id === "vt-renter-credit")?.params;
    assert.ok(params);
    const counties = params["county-schedule"];
    assert.ok(Array.isArray(counties));
    const selected = counties.find(
      row => typeof row === "object" && "fields" in row && row.fields.county === example.county,
    );
    assert.ok(selected && typeof selected === "object" && "fields" in selected);
    params["county-schedule"] = [selected];
    params["population-total"] = selected.fields.residents;
  }
  return value;
}

for (const [program, examples] of Object.entries(golden)) {
  for (const example of examples) {
    test(`2026 Vermont ${example.id}`, () => {
      const result = calculate(input(example, [program]));
      if (example.gap) {
        assert.ok(result.status === "incomplete");
        assert.deepEqual(
          result.gaps.map(g => g.path),
          [example.gap],
        );
        return;
      }
      const value = complete(result);
      const [line] = program === "vt-general-charitable-credit" ? value.nonrefundableCredits : value.refundableCredits;
      assert.equal(line.programId, program);
      assert.ok(example.credit !== undefined);
      near(line.amount, example.credit);
      near(value.netIncomeTax, (example.tax ?? 1000) - example.credit);
      if (example.deferredGap) {
        const claim = line.deferredPropertyBill;
        assert.equal(claim?.fiscalYear, 2028);
        assert.equal(claim.entitlement.status, "incomplete");
        assert.deepEqual(
          claim.entitlement.gaps.map(gap => gap.path),
          [example.deferredGap],
        );
        assert.equal(value.returnLines[`credit:${program}:entitlement`], undefined);
      }
      if (example.entitlement !== undefined)
        assert.equal(value.returnLines[`credit:${program}:entitlement`], example.entitlement);
    });
  }
}

test("a joint Vermont return applies one nonrefundable gift credit before the family refunds", () => {
  const value = input({
    id: "all-five",
    income: 20000,
    status: "married-filing-jointly",
    wages: [0, 20000],
    tax: 100,
    charity: 10000,
    federalEitc: 1000,
    childAges: [6],
    ownerTax: 2000,
  });
  const result = complete(calculate(value));
  assert.deepEqual(
    result.nonrefundableCredits.map(c => [c.programId, c.amount]),
    [["vt-general-charitable-credit", 100]],
  );
  assert.deepEqual(
    result.refundableCredits.map(c => [c.programId, c.amount]),
    [
      ["vt-earned-income", 380],
      ["vt-child-credit", 1000],
      ["vt-owner-property-credit", 0],
      ["vt-renter-credit", 0],
    ],
  );
  assert.equal(result.netIncomeTax, -1380);
});

test("the weighted renter award carries the HUD inputs and Census weights it consumed", () => {
  const result = complete(calculate(input(golden["vt-renter-credit"][0], ["vt-renter-credit"])));
  const { evidence } = result.refundableCredits[0];
  assert.ok(evidence.estimated);
  for (const id of ["p4-ne-vt-hud-limits-2026", "p4-ne-vt-hud-rents-2026", "p4-ne-fix-vt-county-pop"])
    assert.ok(evidence.sources.includes(id), id);
});

test("owner relief distinguishes a missing bill, a zero bill, and income above the ceiling", () => {
  const value = input({ id: "owner", income: 109101, reliefIncluded: false }, ["vt-owner-property-credit"]);
  // The known zero bill settles the claim even without the federal FICA parameters.
  assert.equal(complete(createStateCreditCalculator()(value)).refundableCredits[0].amount, 0);
  value.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "Bill unavailable" };
  const below = complete(calculate(value)).refundableCredits[0].deferredPropertyBill?.entitlement;
  assert.equal(below?.status, "incomplete");
  assert.equal(below.gaps[0].path, "jurisdictionInputs.annualOwnerTax");
  const above = input({ id: "owner", income: 118139, reliefIncluded: false }, ["vt-owner-property-credit"]);
  above.jurisdictionInputs.annualOwnerTax = value.jurisdictionInputs.annualOwnerTax;
  assert.equal(complete(calculate(above)).refundableCredits[0].amount, 0);
});
