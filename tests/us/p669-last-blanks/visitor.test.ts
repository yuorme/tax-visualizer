import assert from "node:assert/strict";
import test from "node:test";
import retirement from "../../../data/us/2026/disability-retirement.json" with { type: "json" };
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { answerVisitorGaps } from "../../../src/us/engine/household/visitor-answers.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, household, year } from "../p414-south-central/production.ts";
import g from "./golden.json" with { type: "json" };
import fixes from "./roster-home.json" with { type: "json" };

type State = UsScenario["home"];
function caseFor(home: State, wages: number[], ages = [5], net = 1000, excluded = 0) {
  const s = household(home, {
    wages,
    status: wages.length > 1 ? "married-filing-jointly" : ages.length ? "head-of-household" : "single",
    dependents: ages.map(age => child(age)),
    entries: { monthlyQualifyingRent: 0 },
  });
  if (ages.length)
    s.filingUnit.dependentCare = {
      persons: ages.map((age, i) => ({ personId: `child-${age}`, ageAtCare: age, netExpenses: i ? 0 : net })),
      excludedDependentCareBenefits: excluded,
    };
  return s;
}
function run(s: UsScenario, state = s.home, explicit = false) {
  const data = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === state || j.jurisdiction === s.home),
  };
  return calculateHousehold(s, data, { typicalSeniorHomes: [s.home, state], requireExplicitAnswers: explicit });
}
function price(s: UsScenario, state = s.home) {
  const before = structuredClone(s);
  const result = run(s, state).results.find(r => r.jurisdiction === state);
  assert.ok(result);
  assert.deepEqual(s, before);
  if (result.tax.status !== "complete") assert.fail(JSON.stringify(result.tax.gaps));
  assert.equal(result.incomeTax.status, "complete");
  const income = result.incomeTax.value;
  const answers = result.assumedAnswers ?? [];
  return {
    income,
    result,
    answers,
    has: (re: RegExp) => answers.some(a => re.test(a.label) && /assumed/i.test(a.note)),
    credit: (id: string) => income.stateTaxes.reduce((n, t) => n + t.returnLines[`credit:${id}:applied`], 0),
    stateTax: income.stateTaxes.reduce((n, t) => n + t.netIncomeTax, 0),
  };
}
const or = "or-working-family-dependent-care";
test("OR line 14 uses half a year for a claimed relative, independently of the federal care test", () => {
  const s = caseFor("US-OR", [21640]);
  const d = child(62, { relationship: "other", monthsInHome: 6 });
  s.filingUnit.dependents.push(d);
  assert.equal(run(s, s.home, true).results[0].tax.status, "incomplete");
  const p = price(s);
  assert.ok(p.has(/Oregon care household/));
  assert.equal(p.credit(or), g.OR.three);
  for (const yes of [false, true]) {
    d.orWfhdcHouseholdMember = yes;
    const x = price(s);
    assert.equal(x.credit(or), yes ? g.OR.three : g.OR.two);
    assert.ok(!x.has(/Oregon care household/));
  }
  delete d.orWfhdcHouseholdMember;
  d.monthsInHome = 5;
  assert.equal(price(s).credit(or), g.OR.two);
  d.monthsInHome = 7;
  assert.equal(price(s).credit(or), g.OR.three);
  d.relationship = "foster-child";
  assert.equal(price(s).credit(or), g.OR.two);
  d.relationship = "child";
  d.otherDependentCreditEligible = false;
  const pending = run(s).results[0].tax;
  assert.equal(pending.status, "incomplete");
  assert.ok(pending.gaps.some(g => g.reason.includes("orWfhdcHouseholdMember")));
  d.orWfhdcHouseholdMember = false;
  assert.equal(price(s).credit(or), g.OR.two);
});
test("OR and MA do not invent beneficiaries for an exclusion", () => {
  const s = caseFor("US-FL", [21640], [17], 1000, 4000);
  const p = price(s, "US-MA");
  assert.ok(p.has(/unlisted care/));
  assert.equal(p.credit("ma-child-family"), g.MA.noRecipient);
  assert.equal(price(s, "US-OR").credit(or), g.OR.noRecipient);
  s.filingUnit.dependents[0].otherDependentCreditEligible = false;
  s.filingUnit.dependents.push(child(5));
  s.filingUnit.dependentCare?.persons.push({ personId: "child-5", ageAtCare: 5, netExpenses: 1000 });
  const pending = run(s, "US-OR").results.find(r => r.jurisdiction === "US-OR")?.tax;
  assert.equal(pending?.status, "incomplete");
  assert.ok(pending.gaps.some(g => g.reason.includes("orWfhdcHouseholdMember")));
  s.filingUnit.dependents[0].orWfhdcHouseholdMember = false;
  const x = price(s, "US-OR");
  assert.ok(x.has(/care account allocation/));
  assert.equal(x.credit(or), g.OR.reimbursed);
});
test("OR medical itemization does not duplicate expenses by default", () => {
  const s = caseFor("US-OR", [21640]);
  s.household.annualUnreimbursedMedical = 16000;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].incapableOfSelfCare = true;
  const p = price(s);
  assert.ok(p.has(/medical and care/));
  assert.equal(p.credit(or), g.OR.two);
  care.orCareAlsoClaimedAsMedical = false;
  assert.ok(!price(s).has(/medical and care/));
});
test("OR keeps the excluded payment for an only child after the last care row is removed", () => {
  const s = caseFor("US-OR", [48000], [5], 0, 2500);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const listed = price(s);
  assert.equal(listed.credit(or), 825); // $2,500 × 33% for a family of two, January age four.
  care.persons.pop();
  assert.equal(run(s, s.home, true).results[0].tax.status, "incomplete");
  const p = price(s);
  assert.ok(p.has(/Oregon care account recipient/));
  assert.equal(p.credit(or), 825);
  assert.equal(p.result.tax.netYearlyTax, listed.result.tax.netYearlyTax);
  care.excludedDependentCareBenefits = 0;
  const cleared = price(s);
  assert.ok(!cleared.has(/Oregon care account recipient/));
  assert.equal(cleared.stateTax, listed.stateTax + 825);
});
test("A spouse needing care gets the monthly floor only for the months claimed", () => {
  const s = caseFor("US-OR", [21640, 0], []);
  const care: NonNullable<UsScenario["filingUnit"]["dependentCare"]> = {
    persons: [{ personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: 0 }],
    excludedDependentCareBenefits: 3000,
  };
  s.filingUnit.dependentCare = care;
  const p = price(s);
  assert.ok(p.has(/Spouse care period/));
  assert.equal(p.credit(or), g.OR.spouse);
  care.deemedEarningsMonths = [{ month: 3, workerId: "adult-1", reason: "incapable", actualEarnedIncome: 0 }];
  assert.equal(price(s).credit(or), g.OR.march);
  delete care.deemedEarningsMonths;
  care.excludedDependentCareBenefits = 0;
  care.persons[0].netExpenses = 10000;
  s.filingUnit.adults[0].grossAnnualWages = 127543;
  assert.equal(price(s, "US-SC").credit("sc-dependent-care"), g.SC.spouse);
  care.persons.push({ personId: "adult-0", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: 1000 });
  assert.equal(price(s, "US-SC").credit("sc-dependent-care"), g.SC.both);
  care.persons.pop();
  s.filingUnit.dependents.push(child(7));
  care.persons.push({ personId: "child-7", ageAtCare: 7, netExpenses: 12000 });
  care.excludedDependentCareBenefits = 5000;
  const id = price(s, "US-ID");
  assert.ok(id.has(/Spouse care period/));
  assert.equal(id.income.stateReturn.bases[0].returnLines.dependentCareSubtraction, g.ID.higherCeiling);
  care.excludedDependentCareBenefits = 7500;
  const hi = price(s, "US-HI");
  assert.ok(hi.has(/Spouse care period/));
  assert.equal(hi.credit("hi-dependent-care-credit"), g.HI.twoPeople);
});
test("AR and WI assign excess W-2 benefits to the larger wage only without a split", () => {
  const s = caseFor("US-AR", [10000, 45000], [5, 8], 0, 7500);
  assert.equal(price(s).stateTax, g.AR.higher);
  s.filingUnit.ar2441 = { firstSpouseWageAddition: 2500 };
  assert.equal(price(s).stateTax, g.AR.lower);
  const w = caseFor("US-WI", [100000, 7000], [5], 0, 7500);
  assert.equal(price(w).credit("wi-married-couple-credit"), g.WI.higher);
  w.filingUnit.wiFirstSpouseCareWageAddition = 0;
  assert.equal(price(w).credit("wi-married-couple-credit"), g.WI.lower);
});
test("WI counts an unlisted child during the under-13 part of the year without expenses", () => {
  const s = caseFor("US-WI", [110000], [5], 22000);
  const extra = child(13);
  s.filingUnit.dependents.push(extra);
  const p = price(s);
  assert.ok(p.has(/additional care/));
  assert.ok(p.answers.some(a => a.effective.includes("after January 1")));
  assert.equal(p.credit("wi-dependent-care"), g.WI.two);
  assert.equal(p.income.federal.additionalLines.careExpenseBasis, 6000);
  extra.januaryFirstBirthday = true;
  const january = price(s);
  assert.equal(january.credit("wi-dependent-care"), g.WI.one);
  assert.equal(january.income.federal.additionalLines.careExpenseBasis, 3000);
  extra.age = 12;
  assert.equal(price(s).credit("wi-dependent-care"), g.WI.two);
});
test("WI-2441 counts a second qualifying person with or without a zero-dollar row", () => {
  const s = caseFor("US-WI", [140000], [4], 14000, 6000);
  s.household = { monthlyQualifyingRent: 1350 };
  s.filingUnit.adults[0].age = 41;
  const older = child(13);
  s.filingUnit.dependents.push(older);
  for (const januaryFirstBirthday of [undefined, false, true]) {
    older.januaryFirstBirthday = januaryFirstBirthday;
    const p = price(s);
    // ($14,000 + $6,000 - $5,000) × 20%, limited to $10,000 of expenses for one person.
    assert.equal(p.credit("wi-dependent-care"), januaryFirstBirthday ? 2000 : 3000);
    assert.equal(p.result.tax.netYearlyTax?.toFixed(2), januaryFirstBirthday ? "30908.35" : "29908.35");
  }
  older.januaryFirstBirthday = false;
  s.filingUnit.dependentCare?.persons.push({ personId: older.id, ageAtCare: 12, netExpenses: 0 });
  const listed = price(s);
  assert.equal(listed.credit("wi-dependent-care"), 3000);
  assert.ok(!listed.has(/additional care/));
});
test("WI does not subtract prior benefits from Schedule H without a prior claim", () => {
  const s = caseFor("US-WI", [18000], []);
  s.household.monthlyQualifyingRent = 1250;
  const a = s.filingUnit.adults[0];
  a.age = 67;
  a.socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 869.49 };
  const p = price(s);
  assert.ok(p.has(/prior homestead/));
  assert.equal(p.credit("wi-homestead"), g.WI.noPrior);
  s.filingUnit.wiPriorHomesteadRepayment = 130.51;
  assert.equal(price(s).credit("wi-homestead"), g.WI.repaid);
});
test("PA Schedule SP counts payroll deductions, leaving the original funding question open for filing", () => {
  const s = caseFor("US-PA", [24000], [2, 4], 4000, 5000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[1].netExpenses = 3000;
  const p = price(s);
  assert.ok(p.has(/care account funding/));
  assert.equal(p.credit("pa-tax-forgiveness"), g.PA.forgiveness);
  assert.equal(run(s, s.home, true).results[0].tax.status, "incomplete");
});
test("PA uses the older applicant on a joint disability claim", () => {
  const s = caseFor("US-PA", [0, 0], []);
  s.household.monthlyQualifyingRent = 1000;
  s.filingUnit.adults[0].age = 17;
  s.pa1000 = { permanentlyDisabledUnableToWork: true };
  const p = price(s);
  assert.ok(p.has(/PA-1000 claimant/));
  assert.equal(p.credit("pa-property-tax-rent-rebate"), g.PA.rebate);
  s.pa1000.claimantAge = 17;
  assert.equal(price(s).credit("pa-property-tax-rent-rebate"), 0);
});
test("PA-1000 comparison payments are entered to cents before parsing", () => {
  const s = caseFor("US-PA", [0], []);
  s.filingUnit.adults[0].age = 69;
  const data = year.jurisdictions.find(j => j.jurisdiction === s.home);
  assert.ok(data);
  const {
    results: [r],
    quantities,
  } = run(s);
  for (const [key, amount, expected] of [
    ["qualifyingPropertyTaxPaid", 333.335, g.PA.taxPaid],
    ["qualifyingRentPaid", 422.224, g.PA.rentPaid],
  ] as const) {
    const bill = r.inputs.annualOwnerTax;
    assert.equal(bill.status, "available");
    const payment = { ...bill, value: amount };
    const result = {
      ...r,
      inputs: { ...r.inputs, annualQualifyingRent: payment, annualOwnerTax: payment },
      incomeTax: { status: "incomplete" as const, gaps: [{ path: `pa1000.${key}`, reason: "payment" }] },
    };
    assert.equal(answerVisitorGaps(s, result, quantities, [], data)?.pa1000?.[key], expected);
  }
});
test("NE honors approved funds, named children, tier, zero and explicit ineligibility", () => {
  const s = caseFor("US-NE", [75000]);
  const u = s.filingUnit;
  const id = "ne-childcare-parent";
  u.neForm7203ReservedAmount = 1;
  const p = price(s);
  assert.equal(p.credit(id), g.NE.reserved);
  assert.ok(p.answers.some(a => a.control === "neEnrolled-1"));
  u.neForm7203CertifiedChildIds = ["child-5"];
  delete u.neForm7203ReservedAmount;
  assert.equal(price(s).credit(id), g.NE.full);
  u.adults[0].grossAnnualWages++;
  assert.equal(price(s).credit(id), g.NE.upperTier);
  u.dependents[0].neQualifyingCareProgram = false;
  assert.equal(price(s).credit(id), g.NE.denied);
  u.dependents[0].neQualifyingCareProgram = true;
  u.neForm7203ReservedAmount = 0;
  assert.equal(price(s).credit(id), g.NE.denied);
});
test("NJ disability relief uses the entered net bill when the relief choice is blank", () => {
  const s = household("US-NJ", { wages: [1900], tenure: "owner", overrides: { annualPropertyBill: 5000 } });
  s.filingUnit.adults[0].njPensionDisability = true;
  const p = price(s);
  assert.equal(p.answers.filter(a => a.control === "relief").length, 1);
  const bill = p.result.display?.annualOwnerTax;
  assert.equal(bill?.status, "available");
  assert.equal(bill.value, g.NJ.bill);
});
test("NJ the included amount establishes a minimum prior payment without a second refund", () => {
  const s = household("US-NJ", {
    wages: [34000],
    tenure: "owner",
    overrides: { annualPropertyBill: 0, propertyReliefAlreadyIncluded: true, njEmbeddedRelief: 1200 },
  });
  s.filingUnit.adults[0].njPriorDisability = true;
  const p = price(s);
  assert.equal(p.answers.find(a => a.control === "njPropertyPayments")?.effective, "$1,200");
  assert.equal(p.credit("nj-senior-property-programs"), g.NJ.remainingPayment);
  s.filingUnit.adults[0].age = 66;
  const senior = price(s);
  assert.equal(
    senior.credit("nj-senior-property-programs") + senior.credit("nj-anchor-prior-year-proxy"),
    g.NJ.seniorPayment,
  );
});
test("OH a past claim does not imply any unused annual carry", () => {
  const s = caseFor("US-OH", [60000], []);
  s.filingUnit.ohPriorLumpSumRetirementCredit = true;
  const id = "oh-lump-sum-retirement-carryforward";
  const p = price(s);
  assert.equal(p.credit(id), g.OH.noCarry);
  assert.ok(p.answers.some(a => a.control === "ohAnnualLumpSumCarryforward"));
  s.filingUnit.ohAnnualLumpSumCarryforward = 25;
  assert.equal(price(s).credit(id), g.OH.carry);
});
test("OH current retirement election keeps the pension and assumes no earlier distribution credit", () => {
  const s = caseFor("US-OH", [60000], []);
  const a = s.filingUnit.adults[0];
  a.age = 50;
  a.annualQualifyingPension = 20000;
  a.ohLumpSum = "retirement";
  const current = price(s);
  assert.ok(current.answers.some(a => a.control === "ohRetirementIncome-1"));
  assert.equal(current.credit("oh-retirement"), g.OH.election);
  a.age = 65;
  a.ohRetirementIncome = 6;
  const p = price(s);
  assert.ok(p.answers.some(a => a.control === "ohPriorLumpSumDistributionCredit"));
  assert.equal(p.credit("oh-senior"), g.OH.senior);
});
for (const [code, expected] of Object.entries(g.pension)) {
  test(`${code} prices the unallocated pension without changing the mixed selection`, () => {
    const state = `US-${code}` as State;
    const s = caseFor(state, [60000], []);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 10000;
    const key = `${code.toLowerCase()}Pension`;
    Object.assign(a, { [key]: "unclassified", mixedPensions: [state] });
    const p = price(s);
    assert.ok(p.has(/mixed pension/));
    assert.equal(p.income.stateReturn.bases[0].adjustedGrossIncome, expected);
    delete a.mixedPensions;
    Object.assign(a, { [key]: code === "IN" ? {} : "ordinary" });
    assert.equal(price(s).result.tax.netYearlyTax, p.result.tax.netYearlyTax);
  });
}

test("NYC line 69 discloses the IRA share independently of the NY pension class", () => {
  const s = caseFor("US-NY", [243000], []);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { age: 67, annualQualifyingPension: 19000, nyPension: "unclassified", mixedPensions: [s.home] });
  // $262,000 less $12,000 of IRA distributions would reach the $250,000 school credit limit.
  for (const kind of ["unclassified", "ordinary", undefined] as const) {
    a.nyPension = kind;
    if (kind !== "unclassified") delete a.mixedPensions;
    const p = price(s);
    assert.equal(p.has(/mixed pension/), kind === "unclassified");
    assert.equal(p.answers.filter(v => v.effective === "No IRA distributions").length, 1);
    assert.equal(p.income.federal.adjustedGrossIncome, 262000);
  }
  a.grossAnnualWages = 231000;
  assert.ok(!price(s).has(/school credit/));
});

test("NYC allocates the settled state credit using the other recipient's December age", () => {
  const s = caseFor("US-NY", [3000], [3], 4000);
  s.filingUnit.nycCareResidence = "full-year";
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons.push({ personId: "other", ageAtCare: 12, netExpenses: 4000 });
  const p = price(s);
  assert.ok(p.has(/December age/));
  assert.equal(p.credit("nyc-dependent-care-inventory"), g.NY.underThirteen);
  care.persons[1].nyAgeAtYearEnd = 13;
  assert.equal(price(s).credit("nyc-dependent-care-inventory"), g.NY.birthday);
});
test("Requested inputs replay the original benefit split and sales election, even after another edit", () => {
  const s = caseFor("US-NY", [30000], []);
  delete s.household.annualTaxableSpending;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 5000 };
  const submitted = run(s, "US-NM", true);
  const estimate = run(s, "US-NM");
  assert.ok(estimate.results.some(r => r.assumedAnswers?.some(a => a.control === "socialSecurityNontaxable-1")));
  s.filingUnit.adults[0].grossAnnualWages = 0;
  for (const [i, r] of estimate.results.entries()) assert.deepEqual(r.inputs, submitted.results[i].inputs);
});

test("LA applies the adaptation limit to family receipts, including an entered dollar", () => {
  const s = household("US-LA", {
    status: "married-filing-jointly",
    wages: [25000, 25000],
    tenure: "owner",
    overrides: { annualPropertyBill: 1300, propertyReliefAlreadyIncluded: true },
  });
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  a.laHomeAdaptations = 5000;
  const p = price(s);
  assert.ok(p.answers.some(a => a.control === "laOtherFamilyIncome"));
  assert.equal(p.stateTax, g.LA.atLimit);
  s.filingUnit.laOtherFamilyIncome = 1;
  assert.equal(price(s).stateTax, g.LA.over);
});

test("RI counts a resident for part of a month only when reported", () => {
  const s = caseFor("US-RI", [15000], []);
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.dependents = [child(89, { relationship: "other", monthsInHome: 0 })];
  s.household.monthlyQualifyingRent = 500;
  const p = price(s);
  assert.ok(p.answers.some(a => a.control === "riPartialMonthMember"));
  assert.equal(p.credit("ri-elderly-disabled-property"), g.RI.alone);
  s.filingUnit.riPartialMonthMember = true;
  assert.equal(price(s).credit("ri-elderly-disabled-property"), g.RI.shared);
});
test("RI line 2 above the typical property bill raises only the missing payment", () => {
  const s = household("US-CT", { tenure: "owner", wages: [15000] });
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.riEligibleTax = 15200;
  s.filingUnit.riLandRent = 1000;
  const p = price(s, "US-RI");
  const bill = p.result.display?.annualOwnerTax;
  assert.equal(bill?.status, "available");
  assert.equal(bill.value, g.RI.bill);
  assert.ok(p.has(/property tax bill/));
  assert.equal(p.credit("ri-elderly-disabled-property"), g.RI.credit);
  s.home = "US-RI";
  s.homeOverrides = { year: 2026, home: s.home, annualPropertyBill: 0, propertyReliefAlreadyIncluded: true };
  assert.equal(run(s).results[0].tax.status, "incomplete");
});

test("OH prior distributions belong to the older spouse unless the recipient is named", () => {
  const s = caseFor("US-OH", [60000, 0], []);
  const u = s.filingUnit;
  for (const [i, a] of u.adults.entries()) {
    a.age = 65 + i;
    a.annualQualifyingPension = 15000;
    a.ohRetirementIncome = 15000;
  }
  u.adults[1].ohLumpSum = "both";
  u.ohPriorLumpSumRetirementCredit = true;
  u.ohPriorLumpSumDistributionCredit = true;
  u.ohAnnualLumpSumCarryforward = 0;
  const p = price(s);
  for (const control of ["ohPriorDistributionRecipient", "ohPriorRetirementRecipient"])
    assert.equal(p.answers.find(a => a.control === control)?.effective, "Earner 2");
  assert.equal(p.credit("oh-senior"), g.OH.repeat);
  u.adults[0].ohPriorDistributionRecipient = true;
  assert.equal(price(s).credit("oh-senior"), g.OH.first);
});

test("KS timely tax cannot exceed the payment even with a larger assessment", () => {
  const s = household("US-KS", {
    wages: [25968],
    tenure: "owner",
    entries: { homeValue: 200000 },
    overrides: { annualPropertyBill: 2002, ksHomestead: { eligibleGeneralPropertyTax: 3000 } },
  });
  s.filingUnit.adults[0].age = 66;
  const p = price(s);
  assert.equal(p.credit("ks-safesr-deferred"), g.KS.timely);
  assert.ok(p.answers.some(a => a.effective === "$2,002 paid on time"));
  const claim = s.homeOverrides?.ksHomestead;
  assert.ok(claim);
  claim.timelyPaidTax = 0;
  assert.equal(price(s).credit("ks-homestead-deferred"), g.KS.none);
});

test("WV a working-age owner reporting SCTC-A tax can qualify by disability", () => {
  const s = household("US-WV", {
    wages: [50000],
    tenure: "owner",
    overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true, wvSctcTax: 200 },
  });
  const a = s.filingUnit.adults[0];
  a.age = 50;
  delete a.wvDisabled;
  const p = price(s);
  assert.ok(p.has(/West Virginia disability/));
  assert.equal(p.income.stateReturn.bases[0].taxableIncome, g.WV.single);
  a.wvDisabled = true;
  assert.equal(price(s).result.tax.netYearlyTax, p.result.tax.netYearlyTax);
  assert.ok(!price(s).has(/West Virginia disability/));
});

test("WV SCTC-A identifies one owner in either earner order only for visitor estimates", () => {
  for (const worker of [0, 1]) {
    const s = household("US-WV", {
      wages: worker ? [0, 30000] : [30000, 0],
      tenure: "owner",
      status: "married-filing-jointly",
      overrides: {
        annualPropertyBill: 900,
        propertyReliefAlreadyIncluded: true,
        wvSctcTax: 300,
        cityEffectivePercentOfGross: 0,
      },
      entries: { annualTaxableSpending: 0, annualMiles: 0 },
    });
    for (const a of s.filingUnit.adults) delete a.wvDisabled;
    s.filingUnit.wvHeptcOtherIncome = 0;
    assert.equal(run(s, s.home, true).results[0].tax.status, "incomplete");
    const p = price(s);
    assert.equal(p.result.tax.netYearlyTax, g.WV.nonworker);
    assert.ok(p.answers.some(a => a.control === `wvDisabled-${2 - worker}` && a.effective.startsWith("Yes")));
    s.filingUnit.adults[1 - worker].wvDisabled = false;
    const q = price(s);
    assert.equal(q.result.tax.netYearlyTax, g.WV.worker);
    assert.ok(q.answers.some(a => a.control === `wvDisabled-${worker + 1}` && a.effective.startsWith("Yes")));
    s.filingUnit.adults[worker].wvDisabled = false;
    assert.equal(price(s).result.tax.netYearlyTax, g.WV.neither);
  }
});

test("Children and an incapable spouse share the Form 2441 earnings limit across states", () => {
  const s = caseFor("US-FL", [15000, 0], [5, 8], 6000);
  s.filingUnit.dependentCare?.persons.push({
    personId: "adult-1",
    ageAtCare: 40,
    netExpenses: 500,
    incapableOfSelfCare: true,
  });
  for (const code of ["CO", "IA", "LA", "NE"] as const) {
    const p = price(s, `US-${code}`);
    assert.ok(p.has(/Spouse care period/));
    assert.equal(p.credit(`${code.toLowerCase()}-dependent-care`), g[code].family);
  }
  const md = price(s, "US-MD");
  assert.ok(md.has(/Spouse care period/));
  assert.equal(md.income.stateReturn.bases[0].returnLines.dependentCareSubtraction, g.MD.family);
});

test("MI a reported move keeps the current rent estimate only until former rent is known", () => {
  const s = household("US-MI", { wages: [40000], entries: { monthlyQualifyingRent: 1500 } });
  s.filingUnit.adults[0].age = 65;
  s.filingUnit.miNoMove = false;
  const p = price(s);
  assert.ok(p.answers.some(a => a.control === "miPreviousMonthlyRent" && a.effective.includes("$1,500")));
  assert.ok(!p.answers.some(a => a.control === "miNoMove"));
  assert.equal(p.credit("mi-homestead-credit"), g.MI.same);
  for (const amount of [0, 1200, 1500]) {
    s.filingUnit.miPreviousMonthlyRent = amount;
    const q = price(s);
    assert.ok(!q.answers.some(a => a.control === "miPreviousMonthlyRent"));
    assert.equal(q.credit("mi-homestead-credit"), amount === 1500 ? g.MI.same : g.MI.lower);
  }
});

test("NE federal medical expenses can depend on an officer's premium before Schedule I eligibility", () => {
  const s = caseFor("US-NE", [100000], []);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    age: 59,
    januaryFirstBirthday: true,
    annualHealthPremium: 2000,
    healthPremiumTreatment: "after-tax",
    neRetiredPublicSafety: true,
  });
  s.household.annualUnreimbursedMedical = 30000;
  const p = price(s);
  assert.ok(p.answers.some(v => v.control === "neEligibleHealthPremium-1"));
  assert.equal(p.income.federal.additionalLines.medicalDeduction, g.NE.medical);
  assert.equal(p.income.stateReturn.bases[0].subtractions, g.NE.younger);
  a.neEligibleHealthPremium = 0;
  const q = price(s);
  assert.equal(q.income.federal.additionalLines.medicalDeduction, g.NE.excluded);
  assert.ok(!q.answers.some(v => v.control === "neEligibleHealthPremium-1"));
  delete a.neEligibleHealthPremium;
  a.age = 60;
  assert.equal(price(s).income.stateReturn.bases[0].subtractions, g.NE.line39);
});
test("VA uses the remaining federal ceiling for a child and a spouse after reimbursement", () => {
  const s = caseFor("US-FL", [28480, 0], [1], 10839, 5000);
  s.filingUnit.dependentCare?.persons.push({
    personId: "adult-1",
    ageAtCare: 40,
    netExpenses: 1130,
    incapableOfSelfCare: true,
  });
  const p = price(s, "US-VA");
  assert.ok(p.has(/Spouse care period/));
  assert.equal(
    p.income.stateReturn.bases.reduce((sum, b) => sum + b.returnLines.dependentCareDeduction, 0),
    g.VA.family,
  );
});

test("NE tries Schedule I before estimating a younger spouse's federal premium", () => {
  for (const first of [0, 1]) {
    const s = caseFor("US-NE", [70000, 70000], []);
    s.household.annualUnreimbursedMedical = 50000;
    for (const [i, a] of s.filingUnit.adults.entries())
      Object.assign(a, {
        age: i === first ? 59 : 60,
        annualHealthPremium: i === first ? 50 : 2000,
        healthPremiumTreatment: "after-tax",
        neRetiredPublicSafety: true,
      });
    const p = price(s);
    assert.equal(p.income.federal.additionalLines.medicalDeduction, g.NE.onePremium);
    assert.ok(!p.answers.some(a => a.control === `neEligibleHealthPremium-${first + 1}`));
    s.filingUnit.adults[first].annualHealthPremium = 2000;
    const q = price(s);
    assert.equal(q.income.federal.additionalLines.medicalDeduction, g.NE.bothPremiums);
    assert.ok(q.answers.some(a => a.control === `neEligibleHealthPremium-${first + 1}`));
    assert.equal(q.income.stateReturn.bases[0].subtractions, g.NE.line39);
  }
});

test("NY a pension outside line 29 does not establish a disability claim or wage split", () => {
  const s = caseFor("US-NY", [0], []);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { age: 59, annualQualifyingPension: 14000, nyPension: "ineligible" });
  const p = price(s);
  assert.ok(p.answers.some(v => v.control === "nyDisabilityPay-1"));
  assert.equal(p.income.stateReturn.bases[0].taxableIncome, g.NY.noClaim);
  a.nyDisabilityPay = 0;
  assert.ok(!price(s).answers.some(v => v.control === "nyDisabilityPay-1"));
  a.nyDisabilityPay = 5200;
  const split = price(s);
  assert.ok(split.answers.some(v => v.control === "nyDisabilityLine5-1"));
  assert.ok(split.answers.some(v => v.control === "disabilityLine1h-1"));
  assert.equal(split.income.federal.additionalLines.earnedIncome, g.NY.afterRetirement);
  assert.equal(split.income.stateReturn.bases[0].taxableIncome, g.NY.noClaim);
  a.nyDisabilityLine5 = 5200;
  assert.equal(price(s).income.stateReturn.bases[0].taxableIncome, g.NY.certified);
  a.disabilityLine1h = 5200;
  const wages = price(s);
  assert.ok(wages.answers.some(v => v.control === "disabilityPayrollExempt-1"));
  assert.equal(wages.income.federal.additionalLines.earnedIncome, g.NY.earned);
  assert.equal(wages.income.stateReturn.bases[0].taxableIncome, g.NY.certified);
  a.disabilityPayrollExempt = true;
  assert.equal(price(s).result.tax.netYearlyTax, wages.result.tax.netYearlyTax);
  a.disabilityPayrollExempt = false;
  assert.equal(run(s).results[0].tax.status, "incomplete");
});

test("Reported disability retirement before the plan minimum earns EIC unless line 1h is explicitly zero", () => {
  const s = caseFor("US-NY", [0], []);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    age: 35,
    annualQualifyingPension: 9400,
    nyPension: "ineligible",
    nyDisabilityPay: 9400,
    nyDisabilityLine5: 5200,
  });
  const p = price(s);
  assert.equal(p.income.federal.earnedIncomeCredit, 664);
  assert.ok(p.answers.some(v => v.control === "disabilityLine1h-1" && /minimum retirement age 55/.test(v.note)));
  assert.ok(p.answers.some(v => v.control === "disabilityPayrollExempt-1"));
  // $664 federal, $199 − $45 state, $199 + $63 city weighted by population.
  assert.equal(p.result.tax.netYearlyTax?.toFixed(2), "-930.44");
  delete a.nyDisabilityPay;
  const line5Only = price(s);
  assert.ok(line5Only.answers.some(v => v.control === "nyDisabilityPay-1" && v.effective === "$9,400"));
  assert.equal(line5Only.result.tax.netYearlyTax, p.result.tax.netYearlyTax);
  a.nyDisabilityPay = 9400;
  a.disabilityLine1h = 9400;
  assert.equal(price(s).result.tax.netYearlyTax, p.result.tax.netYearlyTax);
  a.disabilityLine1h = 0;
  const zero = price(s);
  assert.equal(zero.result.tax.netYearlyTax?.toFixed(2), "-27.04");
  assert.ok(!zero.has(/line 1h/));
  a.nyDisabilityLine5 = 0;
  assert.equal(price(s, "US-FL").result.tax.netYearlyTax, 0);
  delete a.disabilityLine1h;
  assert.equal(price(s, "US-FL").result.tax.netYearlyTax, -664);
});

test("BLS median retirement age splits the birthday year only", () => {
  assert.equal(retirement.usualMinimumAge, 55);
  assert.ok(retirement.sources.some(source => source.startsWith("https://www.bls.gov/")));
  const s = caseFor("US-NY", [0], []);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 9400,
    nyPension: "ineligible",
    nyDisabilityPay: 9400,
    nyDisabilityLine5: 0,
  });
  for (const [age, januaryFirstBirthday, amount] of [
    [54, true, 9400],
    [55, false, 4700],
    [55, true, 0],
    [56, false, 0],
  ] as const) {
    Object.assign(a, { age, januaryFirstBirthday });
    assert.equal(price(s).income.federal.additionalLines.earnedIncome, amount);
  }
});

test("A spouse's disability default preserves an entered zero in either order", () => {
  const s = caseFor("US-NY", [0, 0], []);
  const adults = s.filingUnit.adults;
  for (const a of adults)
    Object.assign(a, {
      annualQualifyingPension: 4700,
      nyPension: "ineligible",
      nyDisabilityPay: 4700,
      nyDisabilityLine5: 0,
    });
  adults[0].disabilityLine1h = 0;
  for (const control of ["disabilityLine1h-2", "disabilityLine1h-1"]) {
    const p = price(s);
    assert.equal(p.income.federal.additionalLines.earnedIncome, 4700); // $0 + $4,700, both under 55.
    assert.deepEqual(
      p.answers.filter(v => v.control.startsWith("disabilityLine1h")).map(v => v.control),
      [control],
    );
    adults.reverse();
  }
});

test("NY with care also checks the payroll endpoints for an unclassified pension", () => {
  const s = caseFor("US-NY", [3049], [11], 4852);
  s.household.monthlyQualifyingRent = 184;
  const a = s.filingUnit.adults[0];
  Object.assign(a, { age: 54, annualQualifyingPension: 11011, nyPension: "unclassified", mixedPensions: [s.home] });
  const p = price(s);
  assert.ok(p.has(/mixed pension/));
  assert.equal(p.income.stateReturn.bases[0].adjustedGrossIncome, 14060); // $3,049 + $11,011.
  delete a.mixedPensions;
  a.nyPension = "ordinary";
  assert.equal(price(s).result.tax.netYearlyTax, p.result.tax.netYearlyTax);
});

test("NY tests the wage split with care and keeps a settled small pension", () => {
  const s = caseFor("US-NY", [215], [5], 12500, 7500);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { age: 59, annualQualifyingPension: 14000, nyPension: "ineligible" });
  const p = price(s);
  assert.equal(p.income.stateReturn.bases[0].adjustedGrossIncome, g.NY.carePension);
  assert.ok(p.answers.some(v => v.control === "nyDisabilityPay-1"));
  a.annualQualifyingPension = 10;
  const small = price(s);
  assert.equal(small.income.stateReturn.bases[0].adjustedGrossIncome, g.NY.small);
  assert.ok(!small.answers.some(v => v.control === "nyDisabilityPay-1"));
});

function disability(amount: number) {
  return {
    annualQualifyingPension: amount,
    nyPension: "ineligible",
    nyDisabilityPay: amount,
    nyDisabilityLine5: 0,
  } as const;
}

for (const state of ["WI", "NE", "OR", "FL"] as const) {
  test(`${state} visitor fallback counts both qualifying children on Form 2441 with only one payment`, () => {
    const wi = state === "WI";
    const s = caseFor(`US-${state}`, wi ? [130000, 10000] : [140000], [4], 6000, wi ? 5500 : 0);
    s.household.monthlyQualifyingRent = 1350;
    const u = s.filingUnit;
    for (const a of u.adults) a.age = 41;
    u.dependents.push(child(9));
    if (state === "NE") {
      u.neForm7203ReservedAmount = 1000;
      u.dependents[0].neQualifyingCareProgram = true;
    }
    if (state === "OR") u.dependents.push(child(62, { relationship: "other" }));
    if (state === "FL") Object.assign(u.adults[0], { age: 54, ...disability(9400) });
    const omitted = price(s);
    assert.ok(u.dependentCare);
    u.dependentCare.persons.push({ personId: "child-9", ageAtCare: 9, netExpenses: 0 });
    const zero = price(s);
    assert.equal(omitted.result.tax.netYearlyTax, zero.result.tax.netYearlyTax);
    for (const p of [omitted, zero]) {
      const lines = p.income.federal.additionalLines;
      assert.equal(lines.careQualifyingPersons, 2);
      assert.equal(lines.careExpenseBasis, wi ? 6000 - 5500 : 6000);
      assert.equal(lines.dependentCareCredit, wi ? 500 * 0.35 : 6000 * 0.2);
      // OR also deducts the $500 other dependent credit. Hold the local estimate fixed.
      const federal = p.result.tax.lines.find(l => l.id === "federal-income");
      assert.equal(state === "OR" ? federal?.amount : p.result.tax.netYearlyTax, fixes[state]);
    }
  });
}

test("Form 2441 counts a third child but respects residence, support and a January 1 birthday", () => {
  const s = caseFor("US-FL", [140000], [4], 6000);
  const u = s.filingUnit;
  Object.assign(u.adults[0], { age: 54, ...disability(9400) });
  const older = child(13);
  const younger = child(9);
  u.dependents.push(older, younger);
  const count = () => price(s).income.federal.additionalLines.careQualifyingPersons;
  assert.equal(count(), 3);
  older.januaryFirstBirthday = true;
  assert.equal(count(), 2);
  younger.monthsInHome = 5;
  assert.equal(count(), 1);
  younger.monthsInHome = 7;
  younger.childTaxCreditQualifyingChild = false;
  younger.otherDependentCreditEligible = true;
  younger.eligibleSsn = false;
  younger.eitcQualifyingChild = false;
  assert.equal(count(), 2);
  younger.otherDependentCreditEligible = false;
  younger.eligibleSsn = true;
  younger.eitcQualifyingChild = true;
  younger.providedOverHalfOwnSupport = true;
  assert.equal(count(), 1);
});

for (const home of ["US-NV", "US-KY"] as const) {
  test(`${home} to Nevada resolves line 1h before choosing the property bill`, () => {
    const ky = home === "US-KY";
    const s = caseFor(home, ky ? [73205, 19970] : [0, 50000], []);
    s.tenure = "owner";
    s.household = { annualMiles: ky ? 9708 : 0, annualTaxableSpending: ky ? 24122 : 0 };
    const [a, b] = s.filingUnit.adults;
    Object.assign(a, { age: 56, ...disability(ky ? 22143 : 9400) });
    b.age = 68;
    if (ky) {
      delete b.annualHealthPremium;
      delete b.healthPremiumTreatment;
      s.filingUnit.dependents.push(child(1, { januaryFirstBirthday: true }));
      s.homeOverrides = { home, year: 2026, annualPropertyBill: 802 };
    }
    const blank = price(s, "US-NV");
    assert.ok(blank.answers.some(v => v.control === "disabilityLine1h-1" && v.effective.startsWith("$0 ")));
    a.disabilityLine1h = 0;
    const entered = price(s, "US-NV");
    assert.equal(blank.result.tax.netYearlyTax, entered.result.tax.netYearlyTax);
    for (const p of [blank, entered]) {
      const bill = (ky ? 242000 : 459400) * (2142957400 / 412043853100);
      assert.equal(p.result.tax.lines.find(l => l.id === "property")?.amount?.toFixed(2), bill.toFixed(2));
      assert.equal(p.result.tax.netYearlyTax?.toFixed(2), String(ky ? fixes.NV.fromKY : fixes.NV.home));
    }
  });
}

test("The NYC school credit assumption does not select the care ceiling", () => {
  const s = caseFor("US-NY", [135000, 97000], [4], 16000, 2500);
  s.filingUnit.dependents.push(child(6), child(10));
  const a = s.filingUnit.adults[0];
  Object.assign(a, { age: 40, annualQualifyingPension: 24000, nyPension: "ordinary" });
  const p = price(s);
  assert.ok(p.has(/school credit/));
  assert.ok(!p.has(/additional care/));
  // Three qualifying children give $6,000 less $2,500. Keep the one-person control.
  assert.equal(p.income.federal.additionalLines.careExpenseBasis, 3500);
  s.filingUnit.dependents.splice(1);
  assert.equal(price(s).income.federal.additionalLines.careExpenseBasis, 500);
});

test("Kansas keeps the income gap when the missing pension type also selects a different home", () => {
  const s = caseFor("US-WI", [61879, 79478], []);
  s.tenure = "owner";
  s.household = { annualMiles: 10946, annualTaxableSpending: 11872 };
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { age: 58, annualHealthPremium: 1193, ...disability(25684) });
  b.age = 72;
  const held = run(s, "US-KS").results.find(r => r.jurisdiction === "US-KS");
  assert.ok(held && held.tax.status === "incomplete");
  assert.equal(held.incomeTax.status, "incomplete");
  assert.ok(held.incomeTax.gaps.some(gap => gap.path === "disabilityLine1h"));
  a.disabilityLine1h = 0;
  const example = price(s, "US-KS").result.tax;
  a.ksPension = "ordinary";
  const entered = price(s, "US-KS").result.tax;
  const market = 316500 * (3018555000 / 244960807700);
  assert.equal(example.lines.find(l => l.id === "property")?.amount, (25000 * 120) / 1000);
  assert.equal(entered.lines.find(l => l.id === "property")?.amount, market);
  assert.equal(entered.netYearlyTax, (example.netYearlyTax ?? 0) - 3000 + market);
  delete a.disabilityLine1h;
  assert.equal(price(s, "US-KS").result.tax.netYearlyTax, entered.netYearlyTax);
});

test("Kansas retains the senior bill when entering the pension type still requires the same parcel", () => {
  const s = caseFor("US-PA", [32388, 0], []);
  s.tenure = "owner";
  s.household = { annualMiles: 6313, annualTaxableSpending: 17281 };
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { age: 54, ...disability(26854) });
  b.age = 68;
  delete a.annualHealthPremium;
  delete b.annualHealthPremium;
  const assumed = price(s, "US-KS");
  assert.equal(assumed.result.tax.lines.find(l => l.id === "property")?.amount, (25000 * 120) / 1000);
  a.ksPension = "ordinary";
  assert.equal(price(s, "US-KS").result.tax.netYearlyTax, assumed.result.tax.netYearlyTax);
  a.disabilityLine1h = 26854;
  a.disabilityPayrollExempt = true;
  assert.equal(price(s, "US-KS").result.tax.netYearlyTax, assumed.result.tax.netYearlyTax);
});
