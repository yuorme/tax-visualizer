import assert from "node:assert/strict";
import test from "node:test";
import type { FilingUnit } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";

// #793: without Form 2441 lines the saved claim is the whole claim, so its payments and recipients bound line 3.
const ids = { MS: "ms-dependent-care", OK: "ok-child-credit", WV: "wv-dependent-care" } as const;
type State = keyof typeof ids;
const states = Object.keys(ids) as State[];
const withFederal = createStateCreditCalculator({ federalData: year.federal });
type Options = Partial<Parameters<typeof stageInput>[0]>;
type Care = NonNullable<FilingUnit["dependentCare"]>;

function filed(code: State, lines: Record<string, number>, options: Options = {}) {
  const input = stageInput(
    {
      id: "p793",
      jurisdiction: `US-${code}`,
      income: 50000,
      tax: 999,
      tenure: "renter",
      status: "head-of-household",
      childAges: [5, 6],
      expected: {},
      net: 0,
      ...options,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  // Filed controls assume no EIC payments. The full household below received $251 (p1023.md).
  if (code === "OK") input.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  input.federal.lines.additionalLines = lines;
  input.federal.lines.taxBeforeCredits = 1500;
  return input;
}
type Input = ReturnType<typeof filed>;
const payment = (amountPaid: number) => ({ qualifiedDcFacility: false, serviceMonth: 1, amountPaid });
const persons = (...amounts: number[]): Care["persons"] =>
  amounts.map((netExpenses, i) => ({ personId: `child-${i}`, ageAtCare: 5 + i, netExpenses }));
function claim(code: State, care: Partial<FilingUnit>, lines: Record<string, number> = {}, options: Options = {}) {
  const input = filed(code, lines, options);
  Object.assign(input.filingUnit, care);
  return input;
}
const preliminary = (input: Input): Input => {
  assert.equal(input.federal.pass, "final");
  return { ...input, federal: { pass: "preliminary", linesBeforeIncomeTaxSalt: input.federal.lines } };
};
const award = (code: State, input: Input, run = calculateStateCredits) =>
  value(run(input)).returnLines[`credit:${ids[code]}:applied`];
function missing(input: Input, run = calculateStateCredits) {
  const r = run(input);
  assert.equal(r.status, "incomplete");
  assert.ok(r.gaps.some(g => g.path === "dependentCare" && g.reason.includes("Schedule 3, line 2")));
}
// $1 × 35% rounds to $0 on Form 2441. Below these payments the state award is at most $15 (p764 has the same bases).
const firstMaterial = { MS: 176, OK: 222, WV: 88 };

for (const code of states) {
  test(`${code} default calculator completes a $1 household claim without Form 2441 lines on both passes`, () => {
    for (const care of [persons(1), persons(1, 0)]) {
      const input = claim(code, { dependentCare: { persons: care } });
      for (const run of [calculateStateCredits, withFederal]) {
        assert.equal(award(code, input, run), 0);
        assert.equal(award(code, preliminary(input), run), 0);
      }
    }
  });

  test(`${code} default calculator bounds one or two recipients by the entered payments`, () => {
    const last = firstMaterial[code] - 1;
    for (const split of [[last], [last - 40, 40]]) {
      assert.equal(award(code, claim(code, { dependentCare: { persons: persons(...split) } })), 0, `${split}`);
      const over = split.map((amount, i) => amount + (i === 0 ? 1 : 0));
      missing(claim(code, { dependentCare: { persons: persons(...over) } }));
    }
    // A recipient's payment list counts in full, like Form 2441 line 2 column (d).
    const paid = (...amounts: number[]): Care["persons"] => [
      { personId: "child-0", ageAtCare: 5, netExpenses: amounts.map(amountPaid => payment(amountPaid)) },
    ];
    assert.equal(award(code, claim(code, { dependentCare: { persons: paid(last - 40, 40) } })), 0);
    missing(claim(code, { dependentCare: { persons: paid(last - 39, 40) } }));
  });

  test(`${code} default calculator bounds a saved Schedule DC claim by its qualifying expenses`, () => {
    const last = firstMaterial[code] - 1;
    for (const expenses of [[1], [last], [last - 40, 40]]) {
      const saved = { paScheduleDC: { qualifyingExpenses: expenses, receivedFederalCredit: true } };
      assert.equal(award(code, claim(code, saved)), 0, `${expenses}`);
      assert.equal(award(code, preliminary(claim(code, saved))), 0, `${expenses}`);
    }
    missing(claim(code, { paScheduleDC: { qualifyingExpenses: [firstMaterial[code]], receivedFederalCredit: true } }));
    // Saved DC payments may be further work-related care that only a shared claim can sort (#679).
    const unsorted = claim(code, { paScheduleDC: { qualifyingExpenses: [1], receivedFederalCredit: true } });
    unsorted.filingUnit.dependents[0].dcChildCare = {
      birthMonth: 1,
      receivedDistrictSubsidy: false,
      claimedByAnotherTaxpayer: false,
      payments: [payment(3000)],
    };
    missing(unsorted);
  });

  test(`${code} still requests the claimed amount when any Form 2441 line accompanies a $1 saved claim`, () => {
    // Filed recipients may be absent from the saved list, so the saved payments cannot bound a filed return.
    const filedLines: Record<string, number>[] = [
      { careQualifyingPersons: 1 },
      { careQualifyingPersons: 2 },
      { careExcludedBenefits: 0 },
    ];
    for (const lines of filedLines) {
      missing(claim(code, { dependentCare: { persons: persons(1) } }, lines));
      missing(claim(code, { paScheduleDC: { qualifyingExpenses: [1], receivedFederalCredit: true } }, lines));
    }
  });

  test(`${code} keeps the early returns ahead of the entered-payment bound`, () => {
    const material = persons(3000, 3000);
    const unclaimed = { paScheduleDC: { qualifyingExpenses: [3000], receivedFederalCredit: false } };
    assert.equal(award(code, claim(code, unclaimed)), 0);
    assert.equal(award(code, claim(code, { dependentCare: { persons: material } }, { dependentCareCredit: 0 })), 0);
    const noTax = claim(code, { dependentCare: { persons: material } });
    assert.equal(noTax.federal.pass, "final");
    noTax.federal.lines.taxBeforeCredits = 0;
    assert.equal(award(code, noTax), 0);
    assert.equal(award(code, claim(code, { dependentCare: { persons: persons(0, 0) } })), 0);
  });

  test(`${code} completes a $1 household claim through the full household calculation`, () => {
    const s = household(`US-${code}`, { wages: [50000], dependents: [child(5)], status: "head-of-household" });
    if (code === "OK") s.filingUnit.okEitcReceived = { federal: 251, oklahoma: 0 };
    s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 1 }] };
    const r = complete(s, { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
    // Oklahoma's child branch is 5% of the $2,200 federal child credit.
    assert.equal(r.credit(ids[code]), code === "OK" ? 110 : 0);
  });
}

// One incapacity month with $0 pay deems $250 (one person) or $500 (two or more) for the $200 earner.
// 35% of $450 is $158 and of $700 is $245; Oklahoma's 20% gives $32 or $49 against the $25 child branch.
const deemed = (count: number, lines: boolean) => {
  const incapable = { personId: "adult-1", ageAtCare: 40, residenceTestMet: true, incapableOfSelfCare: true };
  const recipients = [{ ...incapable, netExpenses: 3000 }, ...persons(3000)].slice(0, count);
  const options = { wages: [49800, 200], status: "married-filing-jointly" as const, childAges: [5], federalChild: 500 };
  const care = {
    persons: recipients,
    deemedEarningsMonths: [{ workerId: "adult-1", month: 1, reason: "incapable" as const, actualEarnedIncome: 0 }],
  };
  const filedLines: Record<string, number> = lines
    ? { careNetExpenses: 3000 * count, careQualifyingPersons: count }
    : {};
  return claim("OK", { dependentCare: care }, filedLines, options);
};

test("OK uses the two-person deemed-earnings floor for two filed or entered recipients", () => {
  for (const lines of [true, false]) {
    assert.equal(award("OK", deemed(1, lines)), 25, `lines ${lines}`);
    missing(deemed(2, lines));
  }
});

function mixed(code: State, legacy: number, ...payments: number[]) {
  const input = claim(
    code,
    { paScheduleDC: { qualifyingExpenses: [legacy], receivedFederalCredit: true } },
    {},
    {
      income: 49998,
      childAges: [5],
    },
  );
  input.filingUnit.dependents[0].dcChildCare = {
    birthMonth: 1,
    receivedDistrictSubsidy: false,
    claimedByAnotherTaxpayer: false,
    payments: payments.map(payment),
  };
  return input;
}

for (const code of states) {
  test(`${code} bounds mixed DC payments on both passes`, () => {
    for (const run of [calculateStateCredits, withFederal]) {
      const tiny = mixed(code, 1, 1);
      assert.equal(award(code, tiny, run), 0);
      assert.equal(award(code, preliminary(tiny), run), 0);
      missing(mixed(code, 1, firstMaterial[code] - 2, 1), run);
    }
  });

  test(`${code} includes unsorted payments even with a zero Schedule DC subtotal`, () => {
    const input = mixed(code, 0, 501);
    for (const run of [calculateStateCredits, withFederal]) {
      missing(input, run);
      missing(preliminary(input), run);
    }
  });

  test(`${code} uses age during care and allows incapacity at age 13`, () => {
    const care = (ageAtCare: number, incapableOfSelfCare: boolean) =>
      claim(
        code,
        { dependentCare: { persons: [{ personId: "child-0", ageAtCare, incapableOfSelfCare, netExpenses: 621 }] } },
        {},
        { income: 49600, childAges: [13] },
      );
    const ineligible = care(13, false);
    assert.equal(award(code, ineligible), 0);
    assert.equal(award(code, preliminary(ineligible)), 0);
    assert.equal(award(code, ineligible, withFederal), 0);
    missing(care(12, false));
    missing(care(13, true));
  });
}

test("WV applies the one-person ceiling unless a second qualifying person is present even at zero cost", () => {
  const capped = (recipients: Care["persons"]) =>
    claim(
      "WV",
      {
        dependentCare: { persons: recipients, excludedDependentCareBenefits: 3000 },
      },
      {},
      { income: 49760 },
    );
  assert.equal(award("WV", capped(persons(2011))), 0);
  missing(capped(persons(2011, 0)));
  assert.equal(award("WV", capped(persons(2011, 0)), withFederal), 352);
});

test("WV uses the filed $700 credit over stale nonreceipt on both passes", () => {
  const input = claim(
    "WV",
    { paScheduleDC: { qualifyingExpenses: [2000], receivedFederalCredit: false } },
    { dependentCareCredit: 700 },
  );
  for (const pass of [input, preliminary(input)]) {
    assert.equal(award("WV", pass), 350);
    assert.equal(award("WV", { ...pass, federalCareSource: "filed" }), 350);
    assert.equal(award("WV", { ...pass, federalCareSource: "household" }), 0);
  }
});

const legacyAward = { MS: 175, OK: 140, WV: 350 };
const smallAward = { MS: 1, OK: 1, WV: 2 };
for (const code of states) {
  for (const [calculator, run] of [
    ["default", calculateStateCredits],
    ["federal", withFederal],
  ] as const) {
    for (const pass of ["final", "preliminary"]) {
      const stage = (input: Input) => (pass === "final" ? input : preliminary(input));
      const name = `${code} ${calculator} ${pass}`;
      test(`${name} prices both mixed claim endpoints from the known legacy subtotal`, () => {
        assert.equal(award(code, stage(mixed(code, 2000, 1)), run), legacyAward[code]);
        assert.equal(award(code, stage(mixed(code, 2000, firstMaterial[code] - 1)), run), legacyAward[code]);
        missing(stage(mixed(code, 2000, firstMaterial[code])), run);
        const limited = mixed(code, 2000, 501);
        assert.ok(limited.filingUnit.paScheduleDC);
        limited.filingUnit.paScheduleDC.earnedIncomeLimit = 10;
        assert.equal(award(code, stage(limited), run), smallAward[code]);
      });

      test(`${name} excludes self-supporting DC recipients before summing and counting`, () => {
        for (const age of [5, 14]) {
          const input = mixed(code, 10, 621);
          if (code === "OK") input.filingUnit.okSalesClaim = "ordinary";
          Object.assign(input.filingUnit.dependents[0], {
            age,
            providedOverHalfOwnSupport: true,
            childTaxCreditQualifyingChild: false,
            eitcQualifyingChild: false,
          });
          assert.equal(award(code, stage(input), run), smallAward[code]);
          assert.ok(input.filingUnit.paScheduleDC);
          input.filingUnit.paScheduleDC.qualifyingExpenses = [2011];
          input.filingUnit.paScheduleDC.excludedDependentCareBenefits = 3000;
          assert.equal(award(code, stage(input), run), 0);
        }
      });

      test(`${name} checks ordinary DC residence and retains the newborn exception`, () => {
        const input = mixed(code, 10, 621);
        const child = input.filingUnit.dependents[0];
        child.okSalesResident = true;
        child.monthsInHome = 6;
        assert.equal(award(code, stage(input), run), smallAward[code]);
        child.monthsInHome = 7;
        missing(stage(input), run);
        child.age = 0;
        child.monthsInHome = 1;
        missing(stage(input), run);
      });

      test(`${name} caps a complete claim at the capable nonstudent spouse's wages`, () => {
        for (const wages of [
          [49997, 1],
          [1, 49997],
        ]) {
          const options = { income: 49998, wages, status: "married-filing-jointly" as const, childAges: [5] };
          const care = { dependentCare: { persons: persons(621) } };
          assert.equal(award(code, stage(claim(code, care, {}, options)), run), 0);
          missing(stage(claim(code, care, { careNetExpenses: 621 }, options)), run);
          const student = claim(code, care, {}, options);
          student.filingUnit.adults[wages.indexOf(1)].careFullTimeStudent = true;
          if (run === calculateStateCredits) missing(stage(student), run);
          else assert.equal(award(code, stage(student), run), { MS: 54, OK: 43, WV: 109 }[code]);
        }
      });
    }
  }
}
