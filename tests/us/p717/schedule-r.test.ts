import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { type BenefitStatement, parseScenario } from "../../../src/us/contracts/household.ts";
import { DATA_DIR } from "../../../src/us/data/load.ts";
import { federalDataSchema } from "../../../src/us/data/schema.ts";
import { calculateFederal, calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { data as archivedFederal, calculate, candidate, complete, scenario } from "../p5/helpers.ts";
import goldens from "./schedule-r-goldens.json" with { type: "json" };

const federal = federalDataSchema.parse(parse(fs.readFileSync(path.join(DATA_DIR, "2026/federal.yaml"), "utf8")));

function rawCalculate(s: ReturnType<typeof scenario>, c = candidate("itemized-sales-tax"), data = federal) {
  return calculateFederal({
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, data)),
    data,
    scenario: s,
    candidate: c,
  });
}

for (const g of goldens) {
  test(g.name, () => {
    const s = scenario(g.wages, g.status as "single" | "married-filing-jointly");
    for (const [i, a] of s.filingUnit.adults.entries()) {
      a.age = g.ages[i];
      if (g.january === i) a.januaryFirstBirthday = true;
      if (g.itin === i) a.eligibleSsn = false;
      const ss = g.socialSecurity?.[i];
      if (ss) a.socialSecurityBenefits = ss;
      const rrb = g.railroad?.[i];
      if (rrb) a.railroadRetirementBenefits = rrb;
    }
    const parsed = parseScenario(s);
    const result = calculate(parsed, candidate("itemized-sales-tax"), federal);
    assert.equal(result.regularIncomeTax, g.regularTax);
    assert.equal(result.additionalLines.elderlyCredit, g.elderlyCredit);
    assert.equal(result.netIncomeTax, g.netIncomeTax);
  });
}

test("Joint Schedule R line 13a is invariant to spouse order and uses Box 7 when only one spouse is 65", () => {
  const s = scenario([10000, 5500]);
  Object.assign(s.filingUnit.adults[0], {
    age: 65,
    eligibleSsn: false,
    socialSecurityBenefits: { nontaxable: 1000 },
  });
  Object.assign(s.filingUnit.adults[1], {
    age: 64,
    januaryFirstBirthday: true,
    railroadRetirementBenefits: { gross: 1500, taxable: 0 },
  });
  for (let i = 0; i < 2; i++) {
    const result = calculate(s, candidate("itemized-sales-tax"), federal);
    assert.equal(result.additionalLines.elderlyCredit, 337.5);
    assert.equal(result.netIncomeTax, 615.5);
    s.filingUnit.adults.reverse();
  }
  s.filingUnit.adults[1].januaryFirstBirthday = false;
  assert.equal(calculate(s, candidate("itemized-sales-tax"), federal).additionalLines.elderlyCredit, 0);
});

test("Schedule R keeps exact decimal arithmetic with fractional nontaxable benefits", () => {
  const s = scenario([15000]);
  Object.assign(s.filingUnit.adults[0], {
    age: 65,
    socialSecurityBenefits: { nontaxable: 499.5 },
  });
  // Line 12 = 5000, line 17 = 3750, line 18 = 4249.5, line 19 = 750.5, line 20 = 112.575.
  const result = calculate(s, candidate("itemized-sales-tax"), federal);
  assert.equal(result.additionalLines.elderlyCredit, 112.575);
});

test("Unknown nontaxable benefits raise a linked #717 coverage gap only when they can change the credit", () => {
  const s = scenario([15000]);
  s.filingUnit.adults[0].age = 65;

  // Partial statements whose nontaxable portion can change the $187.50 credit must gap with #717.
  for (const [field, statement] of [
    ["socialSecurityBenefits", { gross: 1000 }],
    ["socialSecurityBenefits", { taxable: 0 }],
    ["railroadRetirementBenefits", {}],
  ] as const) {
    delete s.filingUnit.adults[0].socialSecurityBenefits;
    delete s.filingUnit.adults[0].railroadRetirementBenefits;
    s.filingUnit.adults[0][field] = statement;
    const result = rawCalculate(s, candidate("itemized-sales-tax"));
    assert.equal(result.status, "incomplete");
    assert.ok(
      result.gaps.some(g => g.path === `filingUnit.adults.0.${field}.nontaxable` && g.reason.includes("#717")),
      JSON.stringify(result.gaps),
    );
  }

  // Standard deduction wipes out tax liability (afterCare = 0), so unknown benefits cannot change the $0 credit.
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000 };
  delete s.filingUnit.adults[0].railroadRetirementBenefits;
  assert.equal(calculate(s, candidate("standard"), federal).additionalLines.elderlyCredit, 0);

  // Known nontaxable benefits already eliminate the credit, so an additional unknown statement cannot change $0.
  s.filingUnit.adults[0].socialSecurityBenefits = { nontaxable: 1250 };
  s.filingUnit.adults[0].railroadRetirementBenefits = { gross: 500 };
  assert.equal(calculate(s, candidate("itemized-sales-tax"), federal).additionalLines.elderlyCredit, 0);

  // Explicit zero gross establishes zero nontaxable benefits and does not mask a second spouse's unknown statement.
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 0 };
  delete s.filingUnit.adults[0].railroadRetirementBenefits;
  assert.equal(calculate(s, candidate("itemized-sales-tax"), federal).additionalLines.elderlyCredit, 187.5);
  const joint = scenario([10000, 5500]);
  Object.assign(joint.filingUnit.adults[0], { age: 65, socialSecurityBenefits: { gross: 0 } });
  Object.assign(joint.filingUnit.adults[1], { age: 65, railroadRetirementBenefits: { gross: 3000 } });
  const jointGap = rawCalculate(joint, candidate("itemized-sales-tax"));
  assert.equal(jointGap.status, "incomplete");
  assert.ok(
    jointGap.gaps.some(g => g.path === "filingUnit.adults.1.railroadRetirementBenefits.nontaxable"),
    JSON.stringify(jointGap.gaps),
  );

  // AGI at or above $17,500 already phases out the single credit, so unknown benefits cannot change $0.
  s.filingUnit.adults[0].grossAnnualWages = 18000;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000 };
  assert.equal(calculate(s, candidate("itemized-sales-tax"), federal).additionalLines.elderlyCredit, 0);

  // Blind filer under 65 has $0 Schedule R initial amount, so unknown benefits cannot change $0.
  Object.assign(s.filingUnit.adults[0], { age: 50, legallyBlind: true, grossAnnualWages: 15000 });
  assert.equal(calculate(s, candidate("itemized-sales-tax"), federal).additionalLines.elderlyCredit, 0);
});

test("Tax liability cap binding across all possible nontaxable amounts avoids a spurious coverage gap", () => {
  const s = scenario([10000, 5500]);
  Object.assign(s.filingUnit.adults[0], {
    age: 65,
    eligibleSsn: false,
    socialSecurityBenefits: { gross: 1000 },
  });
  Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true });
  s.household.annualMortgageInterest = 9000;
  // Taxable income = $500 ($15,500 - $9,000 - $6,000), regular tax = $51. Credit before line 21 is $562.50..$712.50.
  const result = calculate(s, candidate("itemized-sales-tax"), federal);
  assert.equal(result.additionalLines.elderlyCredit, 51);

  // Increasing gross to $4,500 lowers minimum raw credit to $37.50 (< $51), so the unknown split now matters.
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 4500 };
  const incomplete = rawCalculate(s, candidate("itemized-sales-tax"));
  assert.equal(incomplete.status, "incomplete");
  assert.ok(incomplete.gaps.some(g => g.reason.includes("#717")));
});

test("Positive taxable Social Security or railroad benefits raise a linked #703 gap rather than omit AGI", () => {
  for (const statement of [
    { gross: 10000, taxable: 1500, nontaxable: 8500 },
    { gross: 10000, nontaxable: 8500 },
    { taxable: 1500 },
  ] as BenefitStatement[]) {
    const s = scenario([30000]);
    Object.assign(s.filingUnit.adults[0], { age: 65, socialSecurityBenefits: statement });
    const result = rawCalculate(s, candidate("standard"));
    assert.equal(result.status, "incomplete");
    assert.ok(
      result.gaps.some(
        g => g.path === "filingUnit.adults.0.socialSecurityBenefits.taxable" && g.reason.includes("#703"),
      ),
      JSON.stringify(result.gaps),
    );
  }
});

test("Archived federal data raises a linked #717 gap when benefit statements are entered", () => {
  const s = scenario([40000]);
  s.filingUnit.adults[0].socialSecurityBenefits = { nontaxable: 1000 };
  const result = rawCalculate(s, candidate("standard"), archivedFederal);
  assert.equal(result.status, "incomplete");
  assert.ok(result.gaps.some(g => g.reason.includes("#717")));
});

test("Benefit statement contract validates gross, taxable and nontaxable consistency", () => {
  const withStatement = (statement: Record<string, unknown>) => {
    const s = scenario([15000]);
    return {
      ...s,
      filingUnit: {
        ...s.filingUnit,
        adults: [{ ...s.filingUnit.adults[0], age: 65, socialSecurityBenefits: statement }],
      },
    };
  };

  assert.doesNotThrow(() => parseScenario(withStatement({ gross: 100.3, taxable: 0.1, nontaxable: 100.2 })));
  assert.throws(() => parseScenario(withStatement({ gross: 1000, taxable: 1200 })));
  assert.throws(() => parseScenario(withStatement({ gross: 1000, nontaxable: 1200 })));
  assert.throws(() => parseScenario(withStatement({ gross: 1000, taxable: 200, nontaxable: 700 })));
  assert.throws(() => parseScenario(withStatement({ nontaxable: -1 })));
  assert.throws(() => parseScenario(withStatement({ unknownField: 100 })));
});
