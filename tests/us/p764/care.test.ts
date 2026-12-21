import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const ids = { MS: "ms-dependent-care", OK: "ok-child-credit", WV: "wv-dependent-care" } as const;
type State = keyof typeof ids;
const states = Object.keys(ids) as State[];
const calculate = createStateCreditCalculator({ federalData: year.federal });
function filed(code: State, lines: Record<string, number>, options: Partial<Parameters<typeof stageInput>[0]> = {}) {
  const input = stageInput(
    {
      id: "filed 2441",
      jurisdiction: `US-${code}`,
      income: 50000,
      tax: 999,
      tenure: "renter",
      status: "head-of-household",
      childAges: [5],
      expected: {},
      net: 0,
      ...options,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  // The synthetic filed lines have no EIC. Assume neither amount was received (p1023.md).
  if (code === "OK") input.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  if (code === "WV") {
    input.filingUnit.wvHeptcOtherIncome = 0;
    input.filingUnit.adults[0].wvDisabled = false;
  }
  input.federal.lines.additionalLines = lines;
  input.federal.lines.taxBeforeCredits = 1500;
  return input;
}
const award = (code: State, input: ReturnType<typeof filed>, run = calculate) =>
  value(run(input)).returnLines[`credit:${ids[code]}:applied`];
function missing(input: ReturnType<typeof filed>, run = calculate) {
  const r = run(input);
  assert.equal(r.status, "incomplete");
  assert.ok(r.gaps.some(g => g.path === golden.missing && g.reason.includes("/issues/669")));
}

for (const code of states) {
  test(`${code} bounds both filed passes by the lower spouse's earnings`, () => {
    for (const lowerWages of [0, 50]) {
      const input = filed(
        code,
        { careNetExpenses: 3000, careQualifyingPersons: 1 },
        {
          wages: [50000 - lowerWages, lowerWages],
          status: "married-filing-jointly",
          childEligibleSsns: [false],
          childrenQualify: false,
          childOtherDependents: [true],
          federalChild: 500,
        },
      );
      if (code === "OK") input.filingUnit.okSalesClaim = "ordinary";
      input.filingUnit.dependentCare = {
        persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 3000 }],
        deemedEarningsMonths: [],
      };
      assert.equal(input.federal.pass, "final");
      const lines = input.federal.lines;
      const preliminary = { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: lines };
      const minimum = code === "OK" ? 25 : 0;
      for (const federal of [input.federal, preliminary]) {
        for (const run of [calculate, calculateStateCredits])
          assert.equal(award(code, { ...input, federal }, run), minimum);
      }
      // Line 6 is $0 or $50. At 35% the largest filed award is $0 or $18.
      lines.additionalLines = { ...lines.additionalLines, dependentCareCredit: lowerWages === 50 ? 18 : 0 };
      const spread = lowerWages === 50 ? { MS: 5, OK: 0, WV: 9 }[code] : 0;
      assert.equal(award(code, input), minimum + spread);
    }
  });

  test(`${code} applies the Form 2441 rate to a filed basis through the default calculator`, () => {
    const input = filed(code, { careExpenseBasis: 78 });
    assert.equal(award(code, input, calculateStateCredits), 0);
    assert.equal(input.federal.pass, "final");
    // $78 × 35% gives $27 on Form 2441, before the state percentage.
    input.federal.lines.additionalLines = { careExpenseBasis: 78, dependentCareCredit: 27 };
    assert.equal(award(code, input, calculateStateCredits), { MS: 7, OK: 5, WV: 14 }[code]);
    const firstMaterialBasis = { MS: 176, OK: 222, WV: 88 }[code];
    input.federal.lines.additionalLines = { careExpenseBasis: firstMaterialBasis - 1 };
    assert.equal(award(code, input, calculateStateCredits), 0);
    input.federal.lines.additionalLines = { careExpenseBasis: firstMaterialBasis };
    missing(input, calculateStateCredits);
    // At $39,000 the rate is 38%, so the same previously immaterial basis can change tax by over $15.
    missing(filed(code, { careExpenseBasis: firstMaterialBasis - 1 }, { income: 39000 }), calculateStateCredits);
  });

  test(`${code} honors a positive filed or saved earnings limit and allows declared student months`, () => {
    const input = filed(
      code,
      { careNetExpenses: 3000, careQualifyingPersons: 1 },
      {
        wages: [49950, 50],
        status: "married-filing-jointly",
      },
    );
    assert.equal(input.federal.pass, "final");
    const lines = input.federal.lines.additionalLines;
    input.federal.lines.additionalLines = { ...lines, careEarnedIncomeLimit: 50 };
    assert.equal(award(code, input), 0);
    input.federal.lines.additionalLines = lines;
    input.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], earnedIncomeLimit: 50, receivedFederalCredit: true };
    assert.equal(award(code, input), 0);
    delete input.filingUnit.paScheduleDC;
    missing(input);

    const student = filed(code, lines, { wages: [50000, 0], status: "married-filing-jointly" });
    student.filingUnit.adults[1].careFullTimeStudent = true;
    student.filingUnit.dependentCare = {
      persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 3000 }],
      deemedEarningsMonths: [1, 2, 3, 4, 5].map(month => ({ workerId: "adult-1", month, reason: "student" })),
    };
    missing(student);
  });

  test(`${code} prices a household care claim, including service age, incapacity and reimbursed care`, () => {
    const run = (age: number, incapable: boolean, excluded = 0) => {
      const s = household(`US-${code}`, {
        wages: [50000],
        dependents: [child(age)],
        status: "head-of-household",
        tenure: "owner",
        overrides: { annualPropertyBill: 0 },
      });
      if (code === "OK") s.filingUnit.okEitcReceived = { federal: 251, oklahoma: 0 };
      s.filingUnit.dependentCare = {
        persons: [
          {
            personId: `child-${age}`,
            ageAtCare: age,
            incapableOfSelfCare: incapable,
            netExpenses: excluded ? 0 : 3000,
          },
        ],
        excludedDependentCareBenefits: excluded,
      };
      return complete(s, { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
    };
    for (const [age, incapable] of [
      [5, false],
      [12, false],
      [13, true],
    ] as const) {
      const r = run(age, incapable);
      assert.equal(r.income.federal.additionalLines.dependentCareCredit, 1050);
      assert.equal(r.credit(ids[code]), golden[code].ordinary);
    }
    for (const r of [run(13, false), run(5, false, 7500)])
      assert.equal(r.credit(ids[code]), code === "OK" ? golden.OK.child : 0);
  });

  test(`${code} reads the actual filed amount on both passes and honors explicit nonreceipt`, () => {
    const input = filed(code, { careTentativeCredit: 1500, dependentCareCredit: 79 });
    const expected = code === "MS" ? golden.MS.allowed : code === "WV" ? golden.WV.allowed : 16;
    assert.equal(award(code, input), expected);
    assert.equal(input.federal.pass, "final");
    const lines = input.federal.lines;
    assert.equal(
      award(code, { ...input, federal: { pass: "preliminary", linesBeforeIncomeTaxSalt: lines } }),
      expected,
    );
    input.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
    assert.equal(award(code, input), expected);
    assert.equal(award(code, { ...input, federalCareSource: "household" }), 0);
    delete input.filingUnit.paScheduleDC;
    lines.additionalLines = { careTentativeCredit: 1500, dependentCareCredit: 0 };
    assert.equal(award(code, input), 0);
    assert.equal(award(code, filed(code, { dependentCareCredit: 1050 }, { tax: 17 })), golden[code].capped);
  });

  test(`${code} computes a complete standalone household claim and accepts filed care for an incapable adult`, () => {
    const input = filed(code, {});
    input.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 3000 }] };
    assert.equal(award(code, input), golden[code].ordinary);
    input.filingUnit.dependentCare = {
      persons: [
        { personId: "parent", ageAtCare: 70, residenceTestMet: true, incapableOfSelfCare: true, netExpenses: 3000 },
      ],
    };
    assert.equal(input.federal.pass, "final");
    input.federal.lines.additionalLines = { careQualifyingPersons: 1, dependentCareCredit: 1050 };
    assert.equal(award(code, input), golden[code].ordinary);
  });

  test(`${code} resolves filed zeros and materiality before requesting a missing claimed amount`, () => {
    for (const key of [
      "careNetExpenses",
      "careExpenseBasis",
      "careEarnedIncomeLimit",
      "careQualifyingPersons",
      "careTentativeCredit",
    ]) {
      assert.equal(award(code, filed(code, { [key]: 0 })), 0, key);
    }
    const partial = filed(code, { careNetExpenses: 3000, careQualifyingPersons: 2 });
    partial.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 0 }] };
    missing(partial);
    missing(filed(code, { careExpenseBasis: 3000 }));
    assert.equal(award(code, filed(code, { careNetExpenses: 3000, careExcludedBenefits: 7500 })), 0);
    const known = filed(code, { careNetExpenses: 3000 });
    assert.equal(known.federal.pass, "final");
    known.federal.lines.taxBeforeCredits = 0;
    assert.equal(award(code, known), 0);
    assert.equal(award(code, filed(code, { careTentativeCredit: 1050 }, { tax: 15 })), 0);
    missing(filed(code, { careTentativeCredit: 1050 }, { tax: 16 }));
    // Even without the household claim, one dollar of basis cannot move the state return materially.
    assert.equal(award(code, filed(code, { careExpenseBasis: 1 })), 0);
  });
}

test("MS code 44 uses inclusive federal AGI and pools both spouse columns once in either order", () => {
  assert.equal(
    award("MS", filed("MS", { careTentativeCredit: 1050 }, { income: 50001, stateAgi: 49000 })),
    golden.MS.above,
  );
  for (const wages of [
    [2000, 48000],
    [48000, 2000],
  ]) {
    const s = household("US-MS", { wages, dependents: [child(5)], status: "married-filing-jointly" });
    s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 3000 }] };
    const r = complete(s, { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
    assert.equal(r.income.stateReturn.bases.length, 2);
    assert.equal(r.credit(ids.MS), golden.MS.joint);
  }
});

test("OK Schedule 511-F chooses the greater branch, then prorates and applies the tax cap", () => {
  const child = { federalChild: 500, federalAdditionalChild: 1700 };
  assert.equal(
    award("OK", filed("OK", { dependentCareCredit: 1050 }, { ...child, income: 100000 })),
    golden.OK.ceiling,
  );
  assert.equal(
    award("OK", filed("OK", { careTentativeCredit: 1050 }, { ...child, income: 100001, stateAgi: 50000 })),
    golden.OK.above,
  );
  assert.equal(
    award("OK", filed("OK", { dependentCareCredit: 1050 }, { ...child, stateAgi: 25000 })),
    golden.OK.prorated,
  );
  assert.equal(award("OK", filed("OK", { careTentativeCredit: 550 }, child)), golden.OK.child);
  assert.equal(award("OK", filed("OK", { careTentativeCredit: 625 }, child)), golden.OK.child);
  missing(filed("OK", { careTentativeCredit: 630 }, child));
  // $0.50 on the final ratio is rounded up even for a non-terminating binary fraction.
  assert.equal(award("OK", filed("OK", { dependentCareCredit: 250 }, { stateAgi: 14500 })), 15);
});

test("WV applies the family credit first and combines care with the HEPTC minimum refund", () => {
  assert.equal(award("WV", filed("WV", { careTentativeCredit: 1050 }, { income: 20000 })), golden.WV.familyFirst);
  const house = { tax: 100, income: 30000, tenure: "owner" as const, ownerTax: 1309 };
  for (const [federal, expectedCare, property] of [
    [0, 0, golden.WV.lowProperty],
    [21, golden.WV.highCare, golden.WV.highProperty],
  ]) {
    const r = value(calculate(filed("WV", { dependentCareCredit: federal }, house)));
    assert.equal(r.returnLines["credit:wv-dependent-care:applied"], expectedCare);
    assert.equal(r.returnLines["credit:wv-homestead-excess-property-tax-credit:applied"], property);
  }
  missing(filed("WV", { careTentativeCredit: 21 }, house));
});
