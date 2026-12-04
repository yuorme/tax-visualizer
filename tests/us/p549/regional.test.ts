import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateCredits, propertyTaxForDeductions } from "../../../src/us/engine/state/credits/index.ts";
import { complete } from "../p5/helpers.ts";
import { input as northeast } from "../p6c-ne/helpers.ts";
import { input as southAtlantic } from "../p6c-sa/helpers.ts";
import { input as west } from "../p6c-w/helpers.ts";
import { near } from "../p414-west/production.ts";

const common = { id: "owner", tax: 3000, expected: {}, net: 0 };
const cases = [
  {
    program: "md-homeowners-credit-v1",
    input: southAtlantic({
      ...common,
      jurisdiction: "US-MD",
      programs: ["md-homeowners-credit-v1"],
      income: 25000,
      homeValue: 200000,
      ownerTax: 2000,
      reliefIncluded: false,
    }),
    netBill: 1230,
    benefit: 770,
  },
  {
    program: "nm-county-low-income-property-rebate",
    input: west({
      ...common,
      jurisdiction: "US-NM",
      programs: ["nm-county-low-income-property-rebate"],
      income: 8001,
      ownerTax: 100,
    }),
    netBill: 64.66220151700919,
    benefit: 35.33779848299081,
  },
  {
    program: "wa-senior-property-exemption",
    input: west({
      ...common,
      jurisdiction: "US-WA",
      programs: ["wa-senior-property-exemption"],
      county: "county-033",
      adultAge: 62,
      income: 84000,
      homeValue: 100000,
      ownerTax: 100,
    }),
    netBill: 0,
    benefit: 100,
  },
  {
    program: "wa-senior-property-exemption (partial bill)",
    input: west({
      ...common,
      jurisdiction: "US-WA",
      programs: ["wa-senior-property-exemption"],
      county: "county-033",
      adultAge: 62,
      income: 50000,
      homeValue: 100000,
      ownerTax: 2000,
    }),
    netBill: 1316.089634,
    benefit: 683.910366,
  },
  {
    program: "nj-anchor-prior-year-proxy",
    input: northeast({
      ...common,
      jurisdiction: "US-NJ",
      programs: ["nj-anchor-prior-year-proxy"],
      reliefIncluded: false,
      income: 50000,
      ownerTax: 2000,
    }),
    netBill: 2000,
    benefit: 1500,
  },
];

for (const { program, input, netBill, benefit } of cases) {
  test(`${program} on Schedule A and the state ledger`, () => {
    const property = complete(propertyTaxForDeductions(input));
    assert.equal(property.status, "available");
    near(property.value, netBill, "property paid on this year's bill");
    const state = complete(calculateStateCredits(input));
    near(state.returnLines.incomeTaxAfterCredits, common.tax, "state income tax");
    near(state.netIncomeTax, common.tax - benefit, "state ledger including housing benefit");
  });
}

test("NJ Worksheet H credit reduces income tax and leaves the property bill intact", () => {
  const input = northeast({
    ...common,
    jurisdiction: "US-NJ",
    programs: ["nj-property-tax-election"],
    income: 50000,
    ownerTax: 2000,
    propertyElection: 1,
  });
  assert.deepEqual(complete(propertyTaxForDeductions(input)), input.jurisdictionInputs.annualOwnerTax);
  const state = complete(calculateStateCredits(input));
  assert.equal(state.returnLines.incomeTaxAfterCredits, 2950);
  assert.equal(state.netIncomeTax, 2950);
});
