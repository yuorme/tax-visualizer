import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as filedInput } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import finalReview from "./final-review-golden.json" with { type: "json" };
import followup from "./followup-golden.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

import review from "./review-golden.json" with { type: "json" };

type State = keyof typeof golden;

function creditInput(...args: Parameters<typeof filedInput>) {
  const input = filedInput(...args);
  if (input.data.jurisdiction === "US-IA") input.jurisdictionInputs.iaRentReceipts = [];
  return input;
}

function scenario(state: State, wages: number[], expenses: number[], excluded = 0, ages?: number[]) {
  const dependents = expenses.map((_, i) => child(ages?.[i] ?? 5 + i));
  const s = household(`US-${state}`, {
    wages,
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    dependents,
    tenure: "owner",
    overrides: { annualPropertyBill: 0, ...(state === "IA" && { iaRentReceipts: [] }) },
  });
  s.filingUnit.dependentCare = {
    persons: expenses.map((netExpenses, i) => ({
      personId: dependents[i].id,
      ageAtCare: dependents[i].age,
      netExpenses,
    })),
    excludedDependentCareBenefits: excluded,
  };
  return s;
}
const column = (s: ReturnType<typeof scenario>) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home),
});
const result = (s: ReturnType<typeof scenario>) => complete(parseScenario(s), column(s));
const gaps = (s: ReturnType<typeof scenario>) => incomplete(parseScenario(s), column(s));
for (const state of ["MN", "WI", "IA"] as const) {
  const id = `${state.toLowerCase()}-dependent-care`;
  test(`${state} filed care awards and benefits, including phaseout boundaries`, () => {
    for (const row of golden[state]) {
      const s = scenario(state, row.wages, row.expenses, row.excluded);
      const r = result(s);
      assert.equal(r.line(`credit:${id}:applied`), row.credit, JSON.stringify(row));
      assert.equal(r.income.stateReturn.bases[0].additions, state === "WI" ? Math.max(0, row.excluded - 5000) : 0);
      const ledger =
        state === "WI" ? r.income.stateTaxes[0].nonrefundableCredits : r.income.stateTaxes[0].refundableCredits;
      assert.ok(ledger.some(c => c.programId === id && c.amount === row.credit));
    }
  });
  test(`${state} needs the missing incapacity months when they can change the joint award`, () => {
    const s = scenario(state, [60000, 0], [3000]);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    const spouse = s.filingUnit.adults[1];
    care.persons = [{ personId: spouse.id, ageAtCare: spouse.age, incapableOfSelfCare: true, netExpenses: 3000 }];
    assert.ok(gaps(s).some(g => g.path === "deemedEarningsMonths" && g.reason.includes("/issues/669")));
    care.deemedEarningsMonths = Array.from({ length: 12 }, (_, i) => ({
      workerId: spouse.id,
      month: i + 1,
      reason: "incapable",
    }));
    const full = result(s);
    assert.equal(full.income.federal.additionalLines.dependentCareCredit, 1050);
    assert.equal(full.credit(id), { MN: 600, WI: 1050, IA: 525 }[state]);
    care.deemedEarningsMonths = [];
    assert.equal(result(s).credit(id), 0);
    delete care.deemedEarningsMonths;
    care.persons[0].netExpenses = 200; // A single guaranteed month already covers the entire expense.
    assert.equal(result(s).credit(id), { MN: 40, WI: 70, IA: 35 }[state]);
  });

  test(`${state} standalone credit stage requires each deciding Form 2441 line`, () => {
    const s = scenario(state, [50000], [3000]);
    const input = {
      ...creditInput(
        {
          id: "missing-2441",
          jurisdiction: s.home,
          income: 50000,
          taxable: 25850,
          tax: 5000,
          status: "head-of-household",
          childAges: [5],
          expected: {},
          net: 0,
        },
        year,
      ),
      filingUnit: s.filingUnit,
    };
    const federal = result(s).income.federal;
    const calculate = createStateCreditCalculator({ federalData: year.federal });
    const run = (lines: Record<string, number>) =>
      calculate({ ...input, federal: { pass: "final", lines: { ...federal, additionalLines: lines } } });
    const full = run(federal.additionalLines);
    assert.equal(full.status, "complete");
    assert.equal(full.value.returnLines[`credit:${id}:applied`], { MN: 600, WI: 1050, IA: 525 }[state]);
    const required =
      state === "IA"
        ? ["careTentativeCredit"]
        : [
            "careQualifyingPersons",
            "careNetExpenses",
            "careEarnedIncomeLimit",
            ...(state === "MN" ? ["careExcludedBenefits"] : []),
          ];
    for (const field of required) {
      const lines = { ...federal.additionalLines };
      delete lines[field];
      const partial = run(lines);
      assert.equal(partial.status, "incomplete", field);
      assert.ok(
        partial.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/692")),
        field,
      );
    }
  });

  test(`${state} uses age at service, residence and incapacity with a timely ITIN`, () => {
    const s = scenario(state, [50000], [3000]);
    const dependent = s.filingUnit.dependents[0];
    dependent.age = 13;
    dependent.eligibleSsn = false;
    const claim = s.filingUnit.dependentCare;
    assert.ok(claim);
    const person = claim.persons[0];
    person.ageAtCare = 12;
    const award = { MN: 600, WI: 1050, IA: 525 }[state];
    assert.equal(result(s).credit(id), award);
    person.ageAtCare = 13;
    assert.equal(result(s).credit(id), 0);
    person.incapableOfSelfCare = true;
    assert.equal(result(s).credit(id), award);
    person.residenceTestMet = false;
    assert.equal(result(s).credit(id), 0);
    claim.excludedDependentCareBenefits = 7501;
    assert.ok(gaps(s).some(g => g.reason.includes("/issues/667")));
  });
}

test("Minnesota and Iowa flag separately elected worksheets even without payments", () => {
  const s = scenario("MN", [50000], [0]);
  s.filingUnit.dependents[0].age = 0;
  delete s.filingUnit.dependentCare;
  assert.equal(result(s).credit("mn-dependent-care"), 0);
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  assert.equal(result(s).credit("mn-dependent-care"), 600);
  s.filingUnit.dependents[0].age = 5;
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/issues/692")));
  const ia = scenario("IA", [50000], [3000]);
  ia.filingUnit.iaClaimsEarlyChildhoodDevelopment = true;
  assert.ok(gaps(ia).some(g => g.path === "iaClaimsEarlyChildhoodDevelopment" && g.reason.includes("/issues/692")));
});

test("Wisconsin's addback reprices the state deduction and EIC; WI-2441 still uses federal AGI", () => {
  const s = scenario("WI", [50000], [0], 7500);
  const r = result(s);
  const base = r.income.stateReturn.bases[0];
  const matched = result(scenario("WI", [52500], [0]));
  assert.equal(base.adjustedGrossIncome, 52500);
  assert.equal(base.deduction, matched.income.stateReturn.bases[0].deduction);
  assert.equal(base.taxableIncome, matched.income.stateReturn.bases[0].taxableIncome);
  assert.equal(r.income.federal.adjustedGrossIncome, 50000);
  assert.equal(r.income.federal.earnedIncomeCredit, 251);
  assert.equal(r.line("credit:wi-eitc:applied"), 0);
  assert.equal(result(scenario("WI", [75000], [0], 7500)).credit("wi-dependent-care"), 875);
  const phaseIn = result(scenario("WI", [9000], [0], 7500));
  assert.equal(phaseIn.income.federal.earnedIncomeCredit, 3069);
  assert.equal(phaseIn.line("credit:wi-eitc:applied"), 157);
});

test("Wisconsin allocates taxable benefits to married wages while leaving WI-2441 earnings federal", () => {
  const s = scenario("WI", [70000, 7000], [12000], 7500);
  const capped = result(s);
  assert.equal(capped.line("credit:wi-married-couple-credit:entitlement"), undefined);
  assert.equal(capped.credit("wi-married-couple-credit"), 77); // $2,527 tax less $2,450 WI-2441.
  for (const [first, expected] of [
    [0, 285],
    [1000, 255],
    [2500, 210],
  ]) {
    s.filingUnit.wiFirstSpouseCareWageAddition = first;
    const r = result(s);
    assert.equal(r.line("credit:wi-married-couple-credit:entitlement"), expected);
    assert.equal(r.line("credit:wi-dependent-care:entitlement"), 2450);
    assert.equal(r.credit("wi-married-couple-credit"), capped.credit("wi-married-couple-credit"));
  }
  const material = scenario("WI", [100000, 7000], [0], 7500);
  assert.ok(gaps(material).some(g => g.path === "wiFirstSpouseCareWageAddition" && g.reason.includes("/issues/692")));
  for (const [first, applied] of [
    [0, 285],
    [2500, 210],
  ]) {
    material.filingUnit.wiFirstSpouseCareWageAddition = first;
    assert.equal(result(material).credit("wi-married-couple-credit"), applied);
  }
  s.filingUnit.wiFirstSpouseCareWageAddition = 2501;
  assert.ok(gaps(s).some(g => g.path === "wiFirstSpouseCareWageAddition"));
});

test("Wisconsin applies both rate steps, whole-dollar ties and the liability limit", () => {
  for (const [wage, net, entitlement] of [
    [15000, 1001, 501],
    [15001, 1000, 490],
    [17001, 1000, 480],
    [43001, 30, 11],
  ]) {
    const r = result(scenario("WI", [wage], [net]));
    assert.equal(r.line("credit:wi-dependent-care:entitlement"), entitlement);
    if (wage === 15000) assert.equal(r.credit("wi-dependent-care"), 0);
  }
});

test("Iowa tiers use IA 1040 line 4 after the standard deduction and before low-income tax relief", () => {
  for (const [line4, below, at] of [
    [10000, 75, 65],
    [20000, 65, 55],
    [25000, 55, 50],
    [35000, 50, 40],
    [40000, 40, 30],
    [90000, 30, 0],
  ]) {
    for (const [offset, percent] of [
      [-1, below],
      [0, at],
    ]) {
      const r = result(scenario("IA", [24150 + line4 + offset], [3000]));
      const tentative = r.income.federal.additionalLines.careTentativeCredit;
      assert.equal(r.income.stateReturn.bases[0].taxableIncome, line4 + offset);
      assert.equal(r.credit("ia-dependent-care"), Math.round((tentative * percent) / 100));
    }
  }
});

test("Wisconsin Form 1 line 14 takes the available tax before the school property tax credit", () => {
  const s = scenario("WI", [30000], [10000]);
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 4000 };
  const r = result(s);
  assert.equal(r.income.stateTaxes[0].taxBeforeCredits, 450);
  assert.equal(r.line("credit:wi-dependent-care:entitlement"), 4200);
  assert.equal(r.credit("wi-dependent-care"), 450);
  assert.equal(r.line("credit:wi-school-property-credit:entitlement"), 300);
  assert.equal(r.credit("wi-school-property-credit"), 0);
});

test("MN, WI and IA include deemed earnings for an eligible spouse with no wages", () => {
  for (const state of ["MN", "WI", "IA"] as const) {
    const s = scenario(state, [60000, 0], [5000, 0]);
    const claim = s.filingUnit.dependentCare;
    assert.ok(claim);
    claim.deemedEarningsMonths = [{ month: 1, workerId: "adult-1", actualEarnedIncome: 0 }];
    // $500 x .20 (MN) or .35 (WI). Iowa line 4 = $27,800; 50% x $175 rounds up.
    assert.equal(result(s).credit(`${state.toLowerCase()}-dependent-care`), { MN: 100, WI: 175, IA: 88 }[state]);
  }
});

test("Wisconsin uses a filed section 129 exclusion when the recipient is unnamed", () => {
  const s = scenario("WI", [50000], [], 7500);
  assert.equal(result(s).line("credit:wi-dependent-care:entitlement"), 875);
});

test("The Minnesota and Iowa elections stay within their own jurisdiction", () => {
  const wi = scenario("WI", [50000], [3000]);
  const original = result(wi);
  for (const field of ["mnClaimsLicensedDayCareExpenses", "iaClaimsEarlyChildhoodDevelopment"] as const) {
    wi.filingUnit[field] = true;
    const elected = result(wi);
    assert.equal(elected.credit("wi-dependent-care"), 1050);
    assert.equal(elected.bar.tax.netYearlyTax, original.bar.tax.netYearlyTax);
    delete wi.filingUnit[field];
  }
});

test("Minnesota and Iowa income limits settle ineligible alternative elections", () => {
  for (const state of ["MN", "IA"] as const) {
    const s = scenario(state, [150000], [3000]);
    s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
    s.filingUnit.iaClaimsEarlyChildhoodDevelopment = true;
    const r = result(s);
    assert.equal(r.credit(`${state.toLowerCase()}-dependent-care`), 0);
    if (state === "IA") assert.equal(r.income.stateReturn.bases[0].taxableIncome, 125850);
  }
  const mn = scenario("MN", [77610], [3000]);
  mn.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  assert.equal(result(mn).credit("mn-dependent-care"), 0);
  mn.filingUnit.dependents.push(child(3)); // An operator may have a second child outside Form 2441.
  assert.ok(gaps(mn).some(g => g.path === "mnClaimsLicensedDayCareExpenses"));
});

test("Wisconsin checks unresolved earnings against WI-2441 after its own benefits exclusion", () => {
  const s = scenario("WI", [60000, 0], [0], 7500);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const spouse = s.filingUnit.adults[1];
  care.persons = [{ personId: spouse.id, ageAtCare: spouse.age, incapableOfSelfCare: true, netExpenses: 0 }];
  s.filingUnit.wiFirstSpouseCareWageAddition = 2500;
  assert.ok(gaps(s).some(g => g.path === "deemedEarningsMonths" && g.reason.includes("/issues/692")));
  care.deemedEarningsMonths = Array.from({ length: 10 }, (_, i) => ({
    workerId: spouse.id,
    month: i + 1,
    reason: "incapable",
  }));
  const full = result(s);
  assert.equal(full.income.federal.additionalLines.careExpenseBasis, 0);
  assert.equal(full.credit("wi-dependent-care"), 875);
  delete care.deemedEarningsMonths;
  care.excludedDependentCareBenefits = 5250;
  s.filingUnit.wiFirstSpouseCareWageAddition = 250;
  assert.equal(result(s).credit("wi-dependent-care"), 88);
  spouse.grossAnnualWages = 500;
  care.excludedDependentCareBenefits = 7500;
  care.deemedEarningsMonths = [{ workerId: spouse.id, month: 1, reason: "incapable" }];
  assert.ok(gaps(s).some(g => g.path === "deemedEarningsMonths" && g.reason.includes("/issues/692")));
  for (const [pay, credit] of [
    [250, 263],
    [0, 350],
  ]) {
    care.deemedEarningsMonths[0].actualEarnedIncome = pay;
    assert.equal(result(s).credit("wi-dependent-care"), credit);
  }
});

test("Wisconsin needs the wage split only if the married couple credit applied can change", () => {
  const s = scenario("WI", [7500, 7500], [0], 7500);
  for (const first of [undefined, 0, 1250, 2500]) {
    s.filingUnit.wiFirstSpouseCareWageAddition = first;
    const r = result(s);
    assert.equal(r.credit("wi-married-couple-credit"), 0);
    assert.equal(r.income.stateTaxes[0].netIncomeTax, -177);
    assert.equal(r.bar.tax.netYearlyTax, -5156.5);
    if (first === undefined) assert.equal(r.line("credit:wi-married-couple-credit:entitlement"), undefined);
  }
  const atCap = scenario("WI", [90000, 15999], [0], 7500);
  assert.equal(result(atCap).line("credit:wi-married-couple-credit:entitlement"), 480);
  const equalWages = scenario("WI", [10016, 10016], [0], 5001);
  assert.equal(result(equalWages).line("credit:wi-married-couple-credit:entitlement"), 300);
});

test("Schedule 2 requests a split one dollar above the guaranteed applied credit", () => {
  const input = creditInput(
    {
      id: "schedule-2-cap",
      jurisdiction: "US-WI",
      programs: ["lesser-earner-credit"],
      income: 107000,
      wages: [100000, 7000],
      status: "married-filing-jointly",
      tax: 210,
      net: 0,
      expected: {},
    },
    year,
  );
  input.base = { ...input.base, returnLines: { ...input.base.returnLines, careWageAddition: 2500 } };
  const calculate = createStateCreditCalculator();
  const capped = calculate(input);
  assert.equal(capped.status, "complete");
  assert.equal(capped.value.returnLines["credit:wi-married-couple-credit:applied"], 210);
  assert.equal(capped.value.returnLines["credit:wi-married-couple-credit:entitlement"], undefined);
  input.schedule.taxBeforeCredits++;
  assert.equal(calculate(input).status, "incomplete");
});

test("WI-2441 applies the guaranteed credit when Form 1 caps the missing-month worksheet", () => {
  const row = followup.wiCapped;
  const s = scenario("WI", row.wages, [row.net[0]], row.excluded);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons.push({ personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: row.net[1] });
  s.filingUnit.wiFirstSpouseCareWageAddition = 2500;
  for (const months of [undefined, 0, 1, 4]) {
    care.deemedEarningsMonths =
      months === undefined
        ? undefined
        : Array.from({ length: months }, (_, i) => ({ workerId: "adult-1", month: i + 1, actualEarnedIncome: 0 }));
    const r = result(s);
    assert.equal(r.line("credit:wi-dependent-care:applied"), row.applied);
    assert.equal(
      r.line("credit:wi-dependent-care:entitlement"),
      months === undefined ? undefined : 3280 + months * 205,
    );
    assert.equal(r.income.stateTaxes[0].netIncomeTax, row.stateTax);
    assert.equal(r.bar.tax.netYearlyTax, row.yearlyTax);
  }
});

test("WI-2441 has a zero applied credit with the reimbursed person missing and no remaining tax", () => {
  const row = followup.wiMissingPerson;
  const s = scenario("WI", row.wages, [0], row.excluded);
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.persons = [];
  const r = result(s);
  assert.equal(r.line("credit:wi-dependent-care:applied"), row.applied);
  assert.equal(r.line("credit:wi-dependent-care:entitlement"), 1250);
  assert.equal(r.income.stateTaxes[0].netIncomeTax, row.stateTax);
  assert.equal(r.bar.tax.netYearlyTax, row.yearlyTax);
});

test("Minnesota's rounded reduction can settle even a missing federal worksheet", () => {
  for (const row of followup.mnPhaseout) {
    const s = scenario("MN", [row.wages], row.expenses);
    const r = result(s);
    assert.equal(r.line("credit:mn-dependent-care:applied"), row.credit);
    const input = creditInput(
      {
        id: "M1CD",
        jurisdiction: s.home,
        programs: ["mn-dependent-care-v1"],
        income: row.wages,
        status: "head-of-household",
        tax: 10000,
        expected: {},
        net: 0,
      },
      year,
    );
    input.filingUnit = s.filingUnit;
    input.federal = { pass: "final", lines: { ...r.income.federal, additionalLines: {} } };
    const filed = createStateCreditCalculator()(input);
    if (row.credit) {
      assert.equal(filed.status, "incomplete");
      assert.ok(filed.gaps.some(g => g.reason.includes("/issues/692")));
    } else {
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines["credit:mn-dependent-care:applied"], 0);
    }
  }
});

test("M1CD operator election uses the newborn worksheet and preserves ordinary expenses for older children", () => {
  for (const row of followup.mnOperator) {
    const s = scenario("MN", row.wages, row.expenses, row.excluded, row.ages);
    if (!row.expenses.some(Boolean) && !row.excluded) delete s.filingUnit.dependentCare;
    s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
    assert.equal(result(s).line("credit:mn-dependent-care:applied"), row.credit, JSON.stringify(row));
  }
  const twins = scenario("MN", [50000], [0, 0]);
  twins.filingUnit.dependents.forEach(d => {
    d.age = 0;
  });
  delete twins.filingUnit.dependentCare;
  twins.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  assert.ok(gaps(twins).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/issues/692")));
});

test("Iowa's joint election checks age when paid and rules out the ordinary credit for both spouses", () => {
  for (const row of followup.iaElection) {
    const s = scenario("IA", row.wages, [row.expenses], 0, [row.age]);
    if (!row.expenses) delete s.filingUnit.dependentCare;
    s.filingUnit.iaClaimsEarlyChildhoodDevelopment = true;
    assert.equal(result(s).line("credit:ia-dependent-care:applied"), row.credit);
  }
  for (const age of [3, 5, 6]) {
    const s = scenario("IA", [40000, 10000], [3000], 0, [age]);
    s.filingUnit.iaClaimsEarlyChildhoodDevelopment = true;
    assert.ok(
      gaps(s).some(g => g.path === "iaClaimsEarlyChildhoodDevelopment" && g.reason.includes("/issues/692")),
      String(age),
    );
  }
});

for (const state of ["MN", "WI", "IA"] as const) {
  test(`${state} standalone partial filed lines retain a linked gap without repeated expenses`, () => {
    const id = `${state.toLowerCase()}-dependent-care`;
    const s = scenario(state, [50000], [3000]);
    const federal = result(s).income.federal;
    const input = creditInput(
      {
        id,
        jurisdiction: s.home,
        programs: [`${id}-v1`],
        income: 50000,
        status: "head-of-household",
        taxable: 25850,
        tax: 1000,
        expected: {},
        net: 0,
      },
      year,
    );
    const calculate = createStateCreditCalculator();
    input.federal = { pass: "final", lines: { ...federal, additionalLines: { careNetExpenses: 3000 } } };
    const partial = calculate(input);
    assert.equal(partial.status, "incomplete");
    assert.ok(partial.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/692")));
    if (state === "WI") {
      input.schedule.taxBeforeCredits = 0;
      const fixed = calculate(input);
      assert.equal(fixed.status, "complete");
      assert.equal(fixed.value.returnLines[`credit:${id}:applied`], 0);
      assert.equal(fixed.value.returnLines[`credit:${id}:entitlement`], undefined);
      input.schedule.taxBeforeCredits = 1000;
    }
    input.federal = { pass: "final", lines: federal };
    const full = calculate(input);
    assert.equal(full.status, "complete");
    assert.equal(full.value.returnLines[`credit:${id}:applied`], { MN: 600, WI: 1000, IA: 525 }[state]);
  });
}

test("Iowa caps each possible developmental expense claim separately", () => {
  const s = scenario("IA", [50000], [5000, 0]);
  s.filingUnit.iaClaimsEarlyChildhoodDevelopment = true;
  const gap = () => gaps(s).find(g => g.path === "iaClaimsEarlyChildhoodDevelopment")?.reason ?? "";
  assert.match(gap(), /\$500\./);
  Object.assign(s.filingUnit.dependents[0], {
    providedOverHalfOwnSupport: true,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
  });
  assert.match(gap(), /\$250\./);
});

test("M1CD adds the newborn's parents' separate deemed earnings only as far as step 4 needs", () => {
  const row = followup.mnNewbornMonths;
  const s = scenario("MN", row.wages, [0], 0, [0]);
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  s.filingUnit.adults[1].careFullTimeStudent = true;
  assert.ok(gaps(s).some(g => g.path === "deemedEarningsMonths" && g.reason.includes("/issues/692")));
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = Array.from({ length: row.minimumMonths }, (_, i) => ({
    workerId: "adult-1",
    month: i + 1,
    actualEarnedIncome: 0,
    reason: "student",
  }));
  assert.equal(result(s).line("credit:mn-dependent-care:applied"), row.credit);
  delete care.deemedEarningsMonths;
  s.filingUnit.adults[0].grossAnnualWages = row.wagesAtCap[0];
  assert.equal(result(s).line("credit:mn-dependent-care:applied"), row.creditAtCap);
});

test("M1CD keeps the newborn gap when older-person payments have no worksheet allocation", () => {
  const s = scenario("MN", [49000, 1000], [0], 0, [0]);
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons.push({ personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: 500 });
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/issues/692")));
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [500], receivedFederalCredit: true };
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/issues/692")));
});

test("WI-2441 resolves missing pay when both possible awards round to the same dollar", () => {
  const s = scenario("WI", [60000, 0], [0], 5251);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons = [{ personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: 0 }];
  s.filingUnit.wiFirstSpouseCareWageAddition = 251;
  assert.equal(result(s).line("credit:wi-dependent-care:entitlement"), 88);
});

test("An anonymous Minnesota claim can include an operator child outside the roster", () => {
  const s = scenario("MN", [50000], [0], 0, [8]);
  delete s.filingUnit.dependentCare;
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [0], receivedFederalCredit: false };
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/issues/692")));
});

test("A newborn's excluded benefits can settle M1CD even with missing student months", () => {
  const s = scenario("MN", [1000, 0], [0], 750, [0]);
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  s.filingUnit.adults[1].careFullTimeStudent = true;
  // Five guaranteed months bring combined earnings to $2,250, the entire remaining ceiling.
  assert.equal(result(s).line("credit:mn-dependent-care:applied"), 788);
});

function operator(wages: number[], expenses: number[], ages: number[], excluded = 0) {
  const s = scenario("MN", wages, expenses, excluded, ages);
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  return s;
}
function filedCredit(s: ReturnType<typeof scenario>, lines: Record<string, number>) {
  const wages = s.filingUnit.adults.map(a => a.grossAnnualWages);
  const id = `${s.home.slice(3).toLowerCase()}-dependent-care`;
  const input = creditInput(
    {
      id,
      jurisdiction: s.home,
      programs: [`${id}-v1`],
      wages,
      income: wages.reduce((a, b) => a + b, 0),
      status: s.filingUnit.filingStatus,
      tax: 10000,
      expected: {},
      net: 0,
    },
    year,
  );
  input.filingUnit = s.filingUnit;
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = lines;
  return createStateCreditCalculator({ federalData: year.federal })(input);
}

test("M1CD carries the filed lower earner into both operator age paths", () => {
  const row = review.mnFiled;
  const s = operator(row.wages, [row.net], [0]);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = Array.from({ length: 5 }, (_, i) => ({
    workerId: "adult-1",
    month: i + 1,
    actualEarnedIncome: 0,
    reason: "student",
  }));
  const full = result(s);
  assert.equal(full.credit("mn-dependent-care"), row.credit);
  const lines = full.income.federal.additionalLines;
  assert.equal(lines.careEarnedIncomeLimit, row.earnings);
  delete care.deemedEarningsMonths;
  const filed = filedCredit(s, lines);
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:mn-dependent-care:applied"], row.credit);
  s.filingUnit.dependents[0].age = care.persons[0].ageAtCare = 3;
  const older = filedCredit(s, lines);
  assert.equal(older.status, "incomplete");
  assert.ok(older.gaps.some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/692")));
});

test("M1CD newborn residence follows time alive or the explicit residence determination", () => {
  const row = review.mnResidence;
  const s = operator(row.wages, [0], [0]);
  const infant = s.filingUnit.dependents[0];
  infant.monthsInHome = row.months;
  assert.ok(gaps(s).some(g => g.path === "residenceTestMet" && g.reason.includes("/692")));
  for (const [month, expected] of [
    [1, row.january],
    [12, row.december],
  ]) {
    infant.dcChildCare = { birthMonth: month, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
    assert.equal(result(s).credit("mn-dependent-care"), expected);
  }
  delete infant.dcChildCare;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  for (const qualifies of [false, true]) {
    care.persons[0].residenceTestMet = qualifies;
    assert.equal(result(s).credit("mn-dependent-care"), qualifies ? row.december : row.january);
  }
});

test("M1CD stops at the residual cap before asking for the older child's month details", () => {
  const row = review.mnResidual;
  const s = operator(row.wages, [0, row.olderNet], [0, 8], row.excluded);
  s.filingUnit.adults[1].careFullTimeStudent = true;
  const r = result(s);
  assert.equal(r.credit("mn-dependent-care"), row.credit);
  assert.equal(r.income.stateTaxes[0].netIncomeTax, row.stateTax);
  // Only the older child has a payment row. Both count toward the federal limit.
  // On M1CD the elected newborn fills the residual two-person limit even at $0 of spouse wages.
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons.shift();
  s.filingUnit.adults[1].grossAnnualWages = 0;
  assert.ok(gaps(s).some(g => g.path === "deemedEarningsMonths"));
  const [visitor] = calculateHousehold(s, column(s), { typicalSeniorHomes: [s.home] }).results;
  assert.equal(visitor.incomeTax.status, "complete");
  assert.ok(visitor.assumedAnswers?.some(a => a.label.includes("Student months") && a.effective.includes("Full year")));
  assert.equal(visitor.incomeTax.value.federal.additionalLines.careExpenseBasis, 3000);
  for (const months of [5, 6, 12]) {
    care.deemedEarningsMonths = Array.from({ length: months }, (_, i) => ({
      workerId: "adult-1",
      month: i + 1,
      reason: "student",
      actualEarnedIncome: 0,
    }));
    const onePayment = result(s);
    assert.equal(onePayment.income.federal.additionalLines.careExpenseBasis, months === 5 ? 2500 : 3000);
    assert.equal(onePayment.credit("mn-dependent-care"), row.credit);
    if (months === 12) assert.equal(visitor.tax.netYearlyTax, onePayment.bar.tax.netYearlyTax);
  }
});

test("M1CD compares ordinary expenses and the statutory newborn substitute at the draft trigger", () => {
  for (const row of review.mnAlternatives) {
    const s = operator(row.wages, row.expenses, [0, 8]);
    assert.equal(result(s).credit("mn-dependent-care"), row.credit);
  }
});

test("M1CD distinguishes a teen from a possible second qualifying person", () => {
  const row = review.mnTeen;
  const s = operator(row.wages, [0], [0], row.excluded);
  const teen = child(16);
  s.filingUnit.dependents.push(teen);
  assert.equal(result(s).credit("mn-dependent-care"), row.credit);
  teen.permanentlyDisabled = true; // Inability to care for oneself remains a separate determination.
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/692")));
});

test("M1CD needs the fee for an age-one enrollee and the operator relationship for a newborn", () => {
  const s = operator([50000], [0], [1]);
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/692")));
  const step = operator([50000], [0], [0]);
  step.filingUnit.dependents[0].relationship = "stepchild";
  assert.ok(gaps(step).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/692")));
});

test("M1CD needs the recipient of a positive filed payment or the enrollee among twins", () => {
  const s = operator([50000], [0], [0]);
  delete s.filingUnit.dependentCare;
  const paid = filedCredit(s, { careQualifyingPersons: 1, careNetExpenses: 500, careExcludedBenefits: 0 });
  assert.equal(paid.status, "incomplete");
  assert.ok(paid.gaps.some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/692")));
  const twins = operator([1000], [200], [0]);
  twins.filingUnit.dependents.push(child(0, { id: "twin" }));
  assert.ok(gaps(twins).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/692")));
});

test("Partial Form 2441 lines settle an exhausted Minnesota maximum or zero Iowa basis", () => {
  const row = review.partial;
  for (const state of ["MN", "IA"] as const) {
    const s = scenario(state, [state === "MN" ? row.mnIncome : row.iaIncome], [state === "MN" ? 3000 : 0]);
    const id = `${state.toLowerCase()}-dependent-care`;
    const normal = result(s);
    assert.equal(normal.credit(id), row.credit);
    delete s.filingUnit.dependentCare;
    const line = state === "MN" ? "careQualifyingPersons" : "careExpenseBasis";
    const check = filedCredit(s, { [line]: normal.income.federal.additionalLines[line] });
    assert.equal(check.status, "complete");
    assert.equal(check.value.returnLines[`credit:${id}:applied`], row.credit);
    const material = filedCredit(s, { [line]: state === "MN" ? 2 : 3000 });
    assert.equal(material.status, "incomplete");
    assert.ok(material.gaps.some(g => g.reason.includes("/692")));
  }
});

test("WI-2441 rounds both attainable earnings endpoints before requesting the last month's pay", () => {
  for (const row of review.wiMonthly) {
    const s = scenario("WI", row.wages, [row.net]);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    for (const pay of [undefined, 0, 1]) {
      care.deemedEarningsMonths = [...row.pay, pay].map((actualEarnedIncome, i) => ({
        workerId: "adult-1",
        month: i + 1,
        actualEarnedIncome,
        reason: "student",
      }));
      const r = result(s);
      assert.equal(r.credit("wi-dependent-care"), row.credit);
      assert.equal(r.line("credit:wi-dependent-care:entitlement"), row.credit);
      assert.equal(r.income.stateTaxes[0].netIncomeTax, row.stateTax);
    }
  }
});

test("WI-2441 counts fully reimbursed people, including a second child with no named payment", () => {
  const one = review.wiOmitted;
  const s = scenario("WI", one.wages, [], one.excluded);
  assert.equal(result(s).credit("wi-dependent-care"), one.credit);
  const row = review.wiTwo;
  const two = scenario("WI", row.wages, [row.net, 0], row.excluded, [5, 8]);
  const care = two.filingUnit.dependentCare;
  assert.ok(care);
  for (const named of [true, false]) {
    if (!named) care.persons.pop();
    const r = result(two);
    assert.equal(r.credit("wi-dependent-care"), row.credit);
    assert.equal(r.bar.tax.netYearlyTax, row.yearlyTax);
  }
  two.filingUnit.dependents[1].monthsInHome = 6;
  assert.ok(gaps(two).some(g => g.path === "dependentCare.persons" && g.reason.includes("/692")));
});

test("WI-2441 allocates remaining annual pay inside the year when all twelve months qualify", () => {
  const s = scenario("WI", [90000, 3251], [5000]);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  for (const lastTwo of [
    [undefined, undefined],
    [0, 251],
    [125, 126],
  ]) {
    care.deemedEarningsMonths = [...Array<number>(10).fill(300), ...lastTwo].map((actualEarnedIncome, i) => ({
      workerId: "adult-1",
      month: i + 1,
      actualEarnedIncome,
      reason: "student",
    }));
    // $3,251 annual wages plus $249–$250 of deemed pay. Both line 9 endpoints give $1,225.
    assert.equal(result(s).credit("wi-dependent-care"), 1225);
  }
});

test("M1CD keeps ordinary paid care after a January newborn fails residence", () => {
  for (const row of finalReview.mnNonresident) {
    const s = operator(row.wages, [0, row.olderPayment], [0, 8]);
    const infant = s.filingUnit.dependents[0];
    infant.monthsInHome = 1;
    infant.dcChildCare = { birthMonth: 1, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    // If the newborn was named, neither their paid expenses nor their place in the federal count may carry over.
    care.persons[0].netExpenses = 4000;
    assert.equal(result(s).credit("mn-dependent-care"), row.credit);
    care.persons.shift();
    const ordinary = result(s);
    assert.equal(ordinary.credit("mn-dependent-care"), row.credit);
    if (row.stateTax !== undefined) assert.equal(ordinary.income.stateTaxes[0].netIncomeTax, row.stateTax);
  }
});

test("M1CD uses both monthly earnings floors when the second child's residence is unresolved", () => {
  const row = finalReview.mnMonths;
  const s = operator(row.wages, [row.newbornPayment], [0]);
  const older = child(8, { monthsInHome: 6 });
  s.filingUnit.dependents.push(older);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = Array.from({ length: 5 }, (_, i) => ({
    workerId: "adult-1",
    month: i + 1,
    reason: "student",
    actualEarnedIncome: 0,
  }));
  assert.ok(gaps(s).some(g => g.path === "residenceTestMet" && g.reason.includes("/692")));
  const person = { personId: older.id, ageAtCare: older.age, netExpenses: 0, residenceTestMet: false };
  care.persons.push(person);
  assert.equal(result(s).credit("mn-dependent-care"), row.one);
  person.residenceTestMet = true;
  assert.equal(result(s).credit("mn-dependent-care"), row.two);
});

test("M1CD removes a nonresident newborn from the ordinary monthly earnings floor", () => {
  const s = operator([50000, 0], [0, 2500], [0, 8]);
  const infant = s.filingUnit.dependents[0];
  infant.monthsInHome = 1;
  infant.dcChildCare = { birthMonth: 1, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = Array.from({ length: 5 }, (_, i) => ({
    workerId: "adult-1",
    month: i + 1,
    reason: "student",
    actualEarnedIncome: 0,
  }));
  // Five one-person months give $1,250. Counting the ineligible baby would double the $250 award.
  assert.equal(result(s).credit("mn-dependent-care"), 250);
});

test("M1CD distinguishes filed lesser earnings from the parents' combined earnings", () => {
  const s = operator([1000, 0], [0], [0]);
  delete s.filingUnit.dependentCare;
  const filed = filedCredit(s, {
    careQualifyingPersons: 1,
    careEarnedIncomeLimit: 1000,
    careNetExpenses: 0,
    careExcludedBenefits: 0,
  });
  assert.equal(filed.status, "incomplete");
  assert.ok(filed.gaps.some(g => g.reason.includes("/692")));
  // Both are students. In one overlapping month the earning parent claims the month and earns all $1,000.
  // The unwaged spouse claims four or eight other months. The lesser-earner line stays at $1,000.
  for (const adult of s.filingUnit.adults) adult.careFullTimeStudent = true;
  for (const [count, credit] of [
    [4, 700],
    [8, 1050],
  ]) {
    s.filingUnit.dependentCare = {
      persons: [{ personId: s.filingUnit.dependents[0].id, ageAtCare: 0, netExpenses: 0 }],
      deemedEarningsMonths: [
        { workerId: "adult-0", month: 12, actualEarnedIncome: 1000, reason: "student" },
        ...Array.from({ length: count }, (_, i) => ({
          workerId: "adult-1",
          month: i + 1,
          actualEarnedIncome: 0,
          reason: "student" as const,
        })),
      ],
    };
    const r = result(s);
    assert.equal(r.income.federal.additionalLines.careEarnedIncomeLimit, 1000);
    assert.equal(r.credit("mn-dependent-care"), credit);
  }
});

test("M1CD includes the month of birth when checking half-of-life residence", () => {
  for (const [birthMonth, monthsInHome] of [
    [10, 2],
    [11, 1],
    [11, 0],
  ]) {
    const s = operator([50000, 0], [0], [0]);
    const infant = s.filingUnit.dependents[0];
    infant.monthsInHome = monthsInHome;
    infant.dcChildCare = { birthMonth, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
    if (birthMonth === 10) assert.equal(result(s).credit("mn-dependent-care"), 600);
    else assert.ok(gaps(s).some(g => g.path === "residenceTestMet" && g.reason.includes("/692")));
  }
});

test("M1CD counts a qualifying eight-year-old with no payment toward the exclusion ceiling", () => {
  const row = finalReview.mnUnlisted;
  const s = operator(row.wages, [0], [0], row.excluded);
  assert.equal(result(s).credit("mn-dependent-care"), row.one);
  s.filingUnit.dependents.push(child(8));
  assert.equal(result(s).credit("mn-dependent-care"), row.two);
});

test("WI-2441 needs the unlisted spouse's qualification when incapacity can change the cap", () => {
  const row = finalReview.wiCount;
  const s = scenario("WI", row.wages, [row.net], 7500);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const spouse = s.filingUnit.adults[1];
  care.deemedEarningsMonths = Array.from({ length: 7 }, (_, i) => ({
    workerId: spouse.id,
    month: i + 1,
    reason: "incapable",
    actualEarnedIncome: 0,
  }));
  assert.ok(gaps(s).some(g => g.path === "dependentCare.persons" && g.reason.includes("/692")));
  const person = {
    personId: spouse.id,
    ageAtCare: spouse.age,
    incapableOfSelfCare: true,
    netExpenses: 0,
    residenceTestMet: false,
  };
  care.persons.push(person);
  const one = result(s);
  assert.equal(one.credit("wi-dependent-care"), row.one);
  assert.equal(one.bar.tax.netYearlyTax, row.yearlyOneWithAddback);
  person.residenceTestMet = true;
  const two = result(s);
  assert.equal(two.credit("wi-dependent-care"), row.twoWithAddback);
  assert.equal(two.bar.tax.netYearlyTax, row.yearlyTwoWithAddback);
});

test("WI-2441 preserves the age-at-care and newborn residence boundaries for an unlisted second child", () => {
  const row = finalReview.wiCount;
  const s = scenario("WI", row.wages, [row.net]);
  const second = child(13);
  s.filingUnit.dependents.push(second);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const missing = () => assert.ok(gaps(s).some(g => g.path === "dependentCare.persons" && g.reason.includes("/692")));
  missing();
  const person = { personId: second.id, ageAtCare: 13, netExpenses: 0 };
  care.persons.push(person);
  missing();
  second.januaryFirstBirthday = true;
  assert.equal(result(s).credit("wi-dependent-care"), row.one);
  second.januaryFirstBirthday = false;
  assert.equal(result(s).credit("wi-dependent-care"), row.two);
  delete second.januaryFirstBirthday;
  person.ageAtCare = 12;
  assert.equal(result(s).credit("wi-dependent-care"), row.two);
  care.persons.pop();
  second.age = 0;
  second.monthsInHome = 2;
  missing();
  for (const [birthMonth, expected] of [
    [1, row.one],
    [11, row.two],
  ]) {
    second.dcChildCare = { birthMonth, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
    assert.equal(result(s).credit("wi-dependent-care"), expected);
  }
});

test("WI-2441's filed exclusion covers the addback even when Form 1 caps the applied credit", () => {
  const row = finalReview.wiFiledExclusion;
  const s = scenario("WI", row.wages, [], row.excluded);
  const r = result(s);
  assert.equal(r.line("credit:wi-dependent-care:entitlement"), row.entitlement);
  assert.equal(r.credit("wi-dependent-care"), row.applied);
});
