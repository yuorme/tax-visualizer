import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, input } from "../p6c-sc/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const year = productionYear(2026);
const pa = "US-PA";
const joint = "married-filing-jointly";
const savedWages = [10020, 6680];
const savedClaims = golden.saved.map(row => ({
  ...row,
  income: 16700,
  paid: row.owner ? 3000 : 9600,
}));

// Compare signed totals to the same household with no qualifying payment.
for (const home of [pa, "US-FL"] as const) {
  const destination = home === pa ? "US-FL" : pa;
  const view = viewSchema.parse({ destination });
  for (const tenure of ["renter", "owner"] as const) {
    const renter = tenure === "renter";
    const payment = renter ? "qualifyingRentPaid" : "qualifyingPropertyTaxPaid";
    const saved = savedClaims.filter(row => (row.owner ? "owner" : "renter") === tenure);
    for (const row of [...(renter ? golden.renters : golden.owners), ...saved]) {
      test(`PA-1000 from ${home}, ${tenure} ${JSON.stringify(row)}`, () => {
        const s = changeHome(defaultUsScenario(), home);
        s.filingUnit.filingStatus = row.ages.length === 2 ? joint : "single";
        s.filingUnit.adults = row.ages.map((age, i) => ({
          id: `adult-${i + 1}`,
          grossAnnualWages: "spouse" in row ? savedWages[i] : 19000 / row.ages.length,
          eligibleSsn: true,
          age,
        }));
        function edit(values: Record<string, string>) {
          const fields = fieldsFor("Home", s, view);
          for (const id of Object.keys(values))
            assert.ok(
              fields.some(f => f.id === id && f.set),
              id,
            );
          applyTopicPending("Home", s, view, new Map(Object.entries(values)));
        }
        edit({ tenure });
        edit({
          widowedDuringYear: row.widow?.toString() ?? "",
          permanentlyDisabledUnableToWork: row.disabled?.toString() ?? "",
          householdIncomeLine13: "income" in row ? String(row.income) : "19000",
          ...(renter
            ? { landlordPaidTaxOrPilt: "landlord" in row ? String(row.landlord) : "true" }
            : {
                supplementalCityResident: "false",
                annualPropertyBill: "3000",
                [home === pa ? "flComparisonPropertyBill" : "paComparisonPropertyBill"]: "3000",
              }),
        });
        if ("spouse" in row) s.pa1000 = { ...s.pa1000, coResidentSpouseAge: row.spouse };
        function estimate(paid: number) {
          edit({ [payment]: String(paid) });
          const scenario = "spouse" in row ? restoreUsScenario(s) : parseScenario(s);
          const e = topicEstimate({ scenario, destination }, year);
          assert.equal(e.home.status, "available");
          assert.equal(e.destination.status, "available");
          return home === pa ? [e.home.tax, e.destination.tax] : [e.destination.tax, e.home.tax];
        }
        const [base, other] = estimate(0);
        assert.equal(base.status, "complete");
        assert.equal(other.status, "complete");
        for (let order = 0; order < row.ages.length; order++) {
          const [tax, unchanged] = estimate(row.paid ?? 12000);
          assert.equal(unchanged.netYearlyTax, other.netYearlyTax);
          if (row.gap) {
            assert.equal(tax.status, "incomplete");
            assert.equal(tax.netYearlyTax, null);
            assert.equal(tax.eligibleForRanking, false);
            assert.ok(
              tax.gaps.some(g => g.reason.includes(`pa1000.${row.gap}`)),
              JSON.stringify(tax.gaps),
            );
          } else {
            assert.equal(tax.status, "complete");
            assert.equal(Number((base.netYearlyTax - tax.netYearlyTax).toFixed(2)), row.rebate);
          }
          s.filingUnit.adults.reverse();
        }
      });
    }
  }
}

function filedClaim(adultAges: number[], income: number, tenure: "owner" | "renter", wages?: number[]) {
  return input(
    {
      id: "pa1000",
      jurisdiction: pa,
      status: joint,
      adultAges,
      wages,
      income,
      programs: ["pa-property-tax-rent-rebate-v2"],
      tax: 0,
      expected: {},
      net: 0,
      tenure,
    },
    year,
  );
}

for (const row of savedClaims) {
  test(`Filed PA-1000 with only a saved spouse age ${JSON.stringify(row)}`, () => {
    const stage = filedClaim(row.ages, row.income, row.owner ? "owner" : "renter", savedWages);
    stage.jurisdictionInputs.pa1000 = {
      householdIncomeLine13: row.income,
      coResidentSpouseAge: row.spouse,
      widowedDuringYear: row.widow,
      permanentlyDisabledUnableToWork: row.disabled ?? undefined,
      ...(row.owner
        ? { qualifyingPropertyTaxPaid: row.paid, supplementalCityResident: false }
        : { qualifyingRentPaid: row.paid, landlordPaidTaxOrPilt: true }),
    };
    for (let order = 0; order < 2; order++) {
      const result = calculateStateCredits(stage);
      if (row.gap) {
        assert.equal(result.status, "incomplete");
        assert.equal(result.gaps[0].path, `pa1000.${row.gap}`);
      } else {
        assert.equal(complete(result).returnLines["credit:pa-property-tax-rent-rebate:applied"], row.rebate);
      }
      stage.filingUnit.adults.reverse();
    }
  });
}

test("Filed PA-1000 claimant age binds the personal test, while a resident senior qualifies either spouse", () => {
  for (const { claimant, spouse, widow, disabled, rebate } of golden.filed) {
    const stage = filedClaim([claimant, spouse], 19000, "renter");
    for (const adult of stage.filingUnit.adults) adult.januaryFirstBirthday = true;
    const facts = {
      householdIncomeLine13: 19000,
      qualifyingRentPaid: 12000,
      landlordPaidTaxOrPilt: true,
      widowedDuringYear: widow,
      permanentlyDisabledUnableToWork: disabled,
    };
    for (let order = 0; order < 2; order++) {
      if (widow || disabled) {
        stage.jurisdictionInputs.pa1000 = facts;
        const unknown = calculateStateCredits(stage);
        assert.equal(unknown.status, "incomplete");
        assert.equal(unknown.gaps[0].path, "pa1000.claimantAge");
      }
      stage.jurisdictionInputs.pa1000 = { ...facts, claimantAge: claimant, coResidentSpouseAge: spouse };
      assert.equal(
        complete(calculateStateCredits(stage)).returnLines["credit:pa-property-tax-rent-rebate:applied"],
        rebate,
      );
      // A stale spouse age cannot override the explicit claimant age.
      stage.jurisdictionInputs.pa1000.coResidentSpouseAge = claimant;
      assert.equal(
        complete(calculateStateCredits(stage)).returnLines["credit:pa-property-tax-rent-rebate:applied"],
        rebate,
      );
      stage.filingUnit.adults.reverse();
    }
  }
});
