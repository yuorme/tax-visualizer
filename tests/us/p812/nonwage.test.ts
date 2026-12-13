import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { household, near, year } from "../p414-midwest/production.ts";
import golden from "./nonwage-golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MI") };
function city(scenario: ReturnType<typeof household>) {
  const [bar] = calculateHousehold(scenario, data).results;
  const line = bar.tax.lines.find(l => l.id === "city-income");
  assert.ok(line);
  if (line.status === "missing") {
    assert.equal(line.amount, undefined);
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.match(line.reason, /Michigan city.*https:\/\/github.com\/yuorme\/tax-visualizer\/issues\/821$/);
  }
  return line;
}

for (const tenure of ["owner", "renter"] as const) {
  test(`Michigan ${tenure} prices only supported retirement classifications`, () => {
    const s = household("US-MI", { tenure, wages: [0], adultAge: 50 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 75000;
    assert.equal(city(s).status, golden.unclassified75000);
    a.miCityQualifiedPension = true;
    assert.equal(city(s).amount, golden.qualifiedPension75000);
    a.iaSurvivorPensions = [
      {
        amount: 75000,
        beneficiary: "insurable-interest",
        inheritedIra: true,
        coveredPublicSafetyPlan: false,
        decedentWouldQualifyByAgeOrDisability: true,
      },
    ];
    const inherited = city(s);
    assert.equal(inherited.status, golden.nonspouseIra75000);
    assert.ok(inherited.status === "missing");
    assert.match(inherited.reason, /\$39\.10 to \$184\.67/);
    assert.ok(s.homeOverrides);
    s.homeOverrides.cityEffectivePercentOfGross = 1;
    assert.equal(city(s).status, golden.nonspouseIra75000);
    delete s.homeOverrides.cityEffectivePercentOfGross;
    a.iaSurvivorPensions[0].amount = 5000;
    assert.equal(city(s).amount, golden.nonspouseIra5000);
    a.iaSurvivorPensions[0].inheritedIra = false;
    assert.equal(city(s).amount, golden.nonspouseEmployerPlan5000);
    a.iaSurvivorPensions[0].beneficiary = "surviving-spouse";
    assert.equal(city(s).amount, 0);
  });
}

for (const override of [0, 2]) {
  test(`Michigan city wage override of ${override}% preserves inherited IRA tax and coverage gaps`, () => {
    const s = household("US-MI", { wages: [1], adultAge: 50 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 75000;
    a.iaSurvivorPensions = [
      {
        amount: 75000,
        beneficiary: "insurable-interest",
        inheritedIra: true,
        coveredPublicSafetyPlan: false,
        decedentWouldQualifyByAgeOrDisability: true,
      },
    ];
    assert.ok(s.homeOverrides);
    s.homeOverrides.cityEffectivePercentOfGross = override;
    const gap = city(s);
    assert.ok(gap.status === "missing");
    assert.ok(gap.reason.includes(`$${(39.1 + override / 100).toFixed(2)} to`));

    // With taxable wages and a smaller IRA, only the wage-only part of the combined return is replaced.
    a.grossAnnualWages = 20000;
    a.iaSurvivorPensions[0].amount = 5000;
    a.annualQualifyingPension = 5000;
    delete s.homeOverrides.cityEffectivePercentOfGross;
    const combined = city(s).amount;
    const wageOnly = city(household("US-MI", { wages: [20000], adultAge: 50 })).amount;
    assert.ok(combined !== undefined && wageOnly !== undefined && combined > wageOnly && wageOnly > 0);
    s.homeOverrides.cityEffectivePercentOfGross = override;
    near(city(s).amount, combined - wageOnly + (20000 * override) / 100, "city payment with wage override");
  });
}

test("Michigan city returns distinguish exempt benefits from reported taxable bank interest", () => {
  const s = household("US-MI", { wages: [0], adultAge: 70 });
  const a = s.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 40000, taxable: 10000, nontaxable: 30000 };
  a.railroadEquivalentBenefits = { gross: 20000, taxable: 5000, nontaxable: 15000 };
  assert.equal(city(s).amount, golden.socialSecurityAndRailroad);
  s.filingUnit.miCityOtherIncome = "investment";
  const interest = city(s);
  assert.equal(interest.status, golden.bankInterest);
  assert.ok(interest.status === "missing");
  assert.match(interest.reason, /interest/);
});

test("Michigan rounds each return before testing the statewide retirement spread", () => {
  const s = household("US-MI", { wages: [0], adultAge: 50 });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 6649.49;
  const low = city(s);
  assert.equal(low.amount, golden.belowRoundingBoundary);
  assert.ok(low.status === "estimated" && low.assumption?.includes("exemption"));
  a.annualQualifyingPension = 6649.5;
  assert.equal(city(s).status, golden.atRoundingBoundary);
});

test("Michigan combines both spouses' distributions before applying materiality", () => {
  const s = household("US-MI", { wages: [0, 0], status: "married-filing-jointly", adultAge: 50 });
  for (const a of s.filingUnit.adults) a.annualQualifyingPension = 5000;
  assert.equal(city(s).status, golden.jointUnclassified);
});
