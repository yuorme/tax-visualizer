import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { dependentCare } from "../../../src/us/engine/state/credits/regions/sa/maryland.ts";
import { complete as covered, input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

function column(home: "US-DC" | "US-MD") {
  return { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
}

for (const code of ["DC", "MD"] as const) {
  const home = `US-${code}` as const;
  const data = column(home);
  for (const c of golden[code]) {
    test(`${code} ${c.id}`, () => {
      const joint = c.wages.length === 2;
      const extra = ("extraDependents" in c && c.extraDependents) || 0;
      const s = household(home, {
        wages: c.wages,
        status: joint ? "married-filing-jointly" : "head-of-household",
        dependents: [child(c.age), ...Array.from({ length: extra }, (_, i) => child(i + 6))],
        tenure: "owner",
        overrides: { annualPropertyBill: 0 },
      });
      s.filingUnit.dependentCare = {
        persons: [
          {
            personId: `child-${c.age}`,
            ageAtCare: ("ageAtCare" in c && c.ageAtCare) || c.age,
            incapableOfSelfCare: "incapable" in c && c.incapable,
            netExpenses: c.net,
          },
        ],
        excludedDependentCareBenefits: c.excluded,
      };
      const result = complete(s, data);
      assert.equal(result.credit(`${code.toLowerCase()}-dependent-care`), c.award);
      const base = result.income.stateReturn.bases[0];
      const care = "subtraction" in c ? c.subtraction : 0;
      const twoIncome = joint && code === "MD" ? 1200 : 0;
      assert.equal(
        result.income.stateReturn.bases.reduce((sum, unit) => sum + unit.adjustedGrossIncome, 0),
        c.wages.reduce((a, b) => a + b, 0) - care - twoIncome,
      );
      if ("subtraction" in c) {
        assert.equal(base.returnLines.dependentCareSubtraction ?? 0, c.subtraction);
        assert.equal(result.credit("md-dependent-care:refundable"), c.refund ?? 0);
      }
    });
  }
}

function careStage(
  home: "US-DC" | "US-MD",
  income: number,
  joint: boolean,
  tax: number,
  allowed: number,
  tentative = allowed,
) {
  const stage = input(
    {
      id: "care",
      jurisdiction: home,
      income,
      stateAgi: income - 3000,
      status: joint ? "married-filing-jointly" : "single",
      tax,
      expected: {},
      net: 0,
      programs: [`${home.slice(3).toLowerCase()}-dependent-care-v1`],
    },
    column(home),
  );
  assert.equal(stage.federal.pass, "final");
  stage.federal.lines.additionalLines = { careTentativeCredit: tentative, dependentCareCredit: allowed };
  return stage;
}

test("DC Calculation J transfers the unused share to the second spouse and caps the combined award", () => {
  for (const [taxA, taxB, expectedA, expectedB] of golden.dcSplit) {
    const stages = [taxA, taxB].map((tax, i) => {
      const stage = careStage("US-DC", 50000, true, tax, 0, 1050);
      stage.base = {
        ...stage.base,
        filingStatus: "married-filing-separately",
        adultIds: [`adult-${i}`],
        unitId: `spouse-${i}`,
      };
      stage.schedule = { ...stage.schedule, unitId: stage.base.unitId };
      return stage;
    });
    const calc = createStateCreditCalculator({ selectedUnits: [...stages].reverse() });
    const unbound = createStateCreditCalculator()(stages[1]);
    assert.equal(unbound.status, "incomplete");
    assert.ok(unbound.gaps.some(g => g.path === "selectedUnits" && g.reason.includes("/issues/669")));
    assert.deepEqual(
      stages.map(stage => covered(calc(stage)).returnLines["credit:dc-dependent-care:applied"]),
      [expectedA, expectedB],
    );
  }
});

test("Maryland Part B uses federal AGI and line 11 and rounds only the final product", () => {
  const calc = createStateCreditCalculator();
  for (const [income, joint, allowed, expected] of [
    [30000, false, 1000, 320],
    [30001, false, 1000, 317],
    [32000, false, 1000, 317],
    [32001, false, 1000, 314],
    [53000, true, 1000, 317],
    [53001, true, 1000, 314],
    [30001, false, 8, 3],
    [30001, false, 11, 3],
  ] as const) {
    const stage = careStage("US-MD", income, joint, 1000, allowed, 1500);
    assert.equal(covered(calc(stage)).returnLines["credit:md-dependent-care:applied"], expected);
  }
});

for (const { joint, income, refund } of golden.mdRefundCeilings) {
  test(`MD Worksheet 21B uses pre-credit tax at ${joint ? "joint" : "individual"} FAGI of $${income}`, () => {
    const stage = careStage("US-MD", income, joint, 100, 1000);
    // Force prior offsets to consume all $100. Worksheet 21B still subtracts the full $100.
    const programs = stage.data.incomeTax.credits;
    assert.equal(programs.status, "available");
    programs.programs.unshift({ ...programs.programs[0], id: "prior", program: "prior-offset" });
    const calc = createStateCreditCalculator({
      registry: {
        "prior-offset": {
          order: 10,
          scope: "filing-unit",
          refundability: () => false,
          calculate: () => ({ amount: 100 }),
        },
        "md-dependent-care-v1": dependentCare,
      },
    });
    const lines = covered(calc(stage)).returnLines;
    assert.equal(lines["credit:md-dependent-care:nonrefundable:entitlement"], 100);
    assert.equal(lines["credit:md-dependent-care:nonrefundable:applied"], 0);
    assert.equal(lines["credit:md-dependent-care:refundable:applied"], refund);
  });
}

test("Maryland worksheet 13D only requires payer shares when the lower earner's subtraction could change", () => {
  const data = column("US-MD");
  const s = household("US-MD", {
    status: "married-filing-jointly",
    wages: [55000, 4200],
    dependents: [child(5)],
    tenure: "owner",
  });
  s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 3000 }] };
  assert.equal(complete(s, data).income.stateReturn.bases[0].returnLines.twoIncomeSubtraction, 1200);
  // $1 less lets the payer move line 14 by only $1, which cannot move the total by more than $15 (#984).
  s.filingUnit.adults[1].grossAnnualWages--;
  assert.equal(complete(s, data).income.stateReturn.bases[0].returnLines.twoIncomeSubtraction, 1199);
  s.filingUnit.adults[1].grossAnnualWages = 3000;
  assert.ok(incomplete(s, data).some(g => g.path === "mdDependentCarePayer" && g.reason.includes("/issues/669")));
  // Both spouses have different qualifying student months. The expense consumes their combined actual wages.
  for (const worker of s.filingUnit.adults) worker.grossAnnualWages = 1;
  s.filingUnit.dependentCare.persons[0].netExpenses = 2;
  s.filingUnit.dependentCare.deemedEarningsMonths = [
    { workerId: "adult-0", month: 1, actualEarnedIncome: 0 },
    { workerId: "adult-1", month: 2, actualEarnedIncome: 0 },
  ];
  const base = complete(s, data).income.stateReturn.bases[0];
  assert.equal(base.returnLines.dependentCareSubtraction, 2);
  assert.equal(base.returnLines.twoIncomeSubtraction, 0);
});

test("Saved PA receipt affects Maryland's claimed-credit line while DC and the MD subtraction still use the expenses", () => {
  for (const home of ["US-DC", "US-MD"] as const) {
    const s = household(home, { status: "head-of-household", wages: [50000], dependents: [child(5)], tenure: "owner" });
    s.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [3000] };
    const result = complete(s, column(home));
    assert.equal(result.income.federal.additionalLines.dependentCareCredit, 1050);
    if (home === "US-DC") assert.equal(result.credit("dc-dependent-care"), 336);
    else {
      assert.equal(result.income.stateReturn.bases[0].returnLines.dependentCareSubtraction, 3000);
      assert.equal(result.credit("md-dependent-care"), 0);
    }
  }
});

test("DC and Maryland accept a qualifying ITIN, use the birth-year residence exception and honor a failed residence test", () => {
  for (const home of ["US-DC", "US-MD"] as const) {
    const s = household(home, {
      status: "head-of-household",
      wages: [50000],
      dependents: [child(0, { monthsInHome: 1, eligibleSsn: false })],
      tenure: "owner",
    });
    s.filingUnit.dependentCare = {
      persons: [
        {
          personId: "child-0",
          ageAtCare: 0,
          netExpenses: [{ amountPaid: 3000, qualifiedDcFacility: false, serviceMonth: 12 }],
        },
      ],
    };
    const data = column(home);
    const id = home === "US-DC" ? "dc-dependent-care" : "md-dependent-care";
    assert.equal(complete(s, data).credit(id), home === "US-DC" ? 336 : 302);
    s.filingUnit.dependentCare.persons[0].residenceTestMet = false;
    assert.equal(complete(s, data).credit(id), 0);
  }
});
