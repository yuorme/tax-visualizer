import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { resolveInput, resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { dayCareRebate } from "../../../src/us/engine/state/credits/regions/w/new-mexico-care.ts";
import { blockers } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { input as creditInput, entry } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import facts from "./claim-facts-golden.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };
import review from "./review-golden.json" with { type: "json" };

function scenario(state: "NE" | "KS" | "NM", wages: number[], age: number, net: number, excluded = 0) {
  const dependent = child(age);
  const s = household(`US-${state}`, {
    wages,
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    dependents: [dependent],
    tenure: "owner",
    overrides: { annualPropertyBill: 0, ...(state === "NE" && { nePtcQualifiedPaid: 0 }) },
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: dependent.id, ageAtCare: age, netExpenses: net }],
    excludedDependentCareBenefits: excluded,
  };
  return s;
}
type Scenario = ReturnType<typeof scenario>;
const column = (s: Scenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });

// Keep the #669 line 18a bill on the #736 statewide parcel. An entered bill needs a county (#1022).
function nmStatewideParcel(s: Scenario, bill: number) {
  assert.equal(s.home, "US-NM");
  s.seniorResidence = "launch-2026";
  delete s.homeOverrides;
  const data = column(s);
  const nm = structuredClone(data.jurisdictions[0]);
  const { medianOwnerValue, ownerEffectiveRate } = nm.housing;
  assert.equal(medianOwnerValue.status, "available");
  assert.equal(ownerEffectiveRate.status, "available");
  medianOwnerValue.value = Math.round(bill / ownerEffectiveRate.value);
  return { ...data, jurisdictions: [nm] };
}

const result = (s: Scenario) => complete(parseScenario(s), column(s));
const gaps = (s: Scenario) => incomplete(parseScenario(s), column(s));
const gap = (s: Scenario, id: string, maximum: number) => {
  const reason = gaps(s).find(g => g.path === id)?.reason;
  assert.ok(reason);
  const link = id === "ne-childcare-parent" ? "/issues/982" : "/issues/669";
  assert.ok(reason.includes(`up to $${maximum.toLocaleString("en-US")}.`) && reason.includes(link), reason);
  return reason;
};

test("Form 7203 follows the child certified by DOR even when another enrolled child qualifies", () => {
  const s = scenario("NE", [40000], 5, 0);
  const unit = s.filingUnit;
  delete unit.dependentCare;
  const original = unit.dependents[0];
  original.childTaxCreditQualifyingChild = false;
  original.eitcQualifyingChild = false;
  unit.dependents.push(child(5, { id: "replacement", neQualifyingCareProgram: true }));
  unit.neForm7203ReservedAmount = 2000;
  gap(s, "ne-childcare-parent", 2000);
  unit.neForm7203CertifiedChildIds = [original.id];
  const r = result(s);
  assert.equal(r.line("credit:ne-childcare-parent:applied"), review.neReplacement.state);
  assert.equal(r.bar.tax.netYearlyTax, review.neReplacement.yearlyTax);
  unit.neForm7203CertifiedChildIds.push("replacement");
  gap(s, "ne-childcare-parent", 2000); // A partial reservation could have been allocated to either child.
  unit.neForm7203ReservedAmount = 4000;
  assert.equal(result(s).credit("ne-childcare-parent"), 2000); // Both were fully funded.
  unit.adults[0].grossAnnualWages = 80000;
  unit.neForm7203ReservedAmount = 2999;
  gap(s, "ne-childcare-parent", 1000); // At most $2,000 for the other child leaves only $999 guaranteed.
  unit.neForm7203ReservedAmount = 3000;
  assert.equal(result(s).credit("ne-childcare-parent"), 1000);
  unit.neForm7203CertifiedChildIds.push("replacement");
  assert.throws(() => parseScenario(s), /certified child may appear only once/);
});

test("A fully funded Form 7203 still requires both certified children's enrollment above poverty", () => {
  const s = scenario("NE", [40000], 5, 0);
  const unit = s.filingUnit;
  delete unit.dependentCare;
  unit.dependents[0].neQualifyingCareProgram = true;
  const younger = child(3);
  unit.dependents.push(younger);
  unit.neForm7203CertifiedChildIds = unit.dependents.map(d => d.id);
  const g = review.neSecondEnrollment;
  unit.neForm7203ReservedAmount = 4000;
  gap(s, "ne-childcare-parent", g.maximum);
  younger.neQualifyingCareProgram = false;
  assert.equal(result(s).bar.tax.netYearlyTax, g.oneEnrolled);
  younger.neQualifyingCareProgram = true;
  assert.equal(result(s).bar.tax.netYearlyTax, g.bothEnrolled);
});

test("Nebraska free qualifying care can change a return with no shared payments", () => {
  for (const row of review.neFreeCare) {
    const s = scenario("NE", [row.income], row.age, 0);
    delete s.filingUnit.dependentCare;
    assert.equal(result(s).bar.tax.netYearlyTax, row.withoutClaim);
    s.filingUnit.neForm7203ReservedAmount = 0;
    assert.equal(result(s).bar.tax.netYearlyTax, row.withoutClaim);
    s.filingUnit.dependents[0].neQualifyingCareProgram = true;
    s.filingUnit.neForm7203CertifiedChildIds = [s.filingUnit.dependents[0].id];
    s.filingUnit.neForm7203ReservedAmount = row.reserved;
    const r = result(s);
    assert.equal(r.credit("ne-childcare-parent"), row.reserved);
    assert.equal(r.bar.tax.netYearlyTax, row.yearlyTax);
  }
});

test("Federal payments in California leave a separate PIT-CG award possible in New Mexico", () => {
  const s = scenario("NM", [25000], 8, 215);
  s.filingUnit.dependents.push(child(14));
  const expected = review.nmIndependentCare;
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  gap(s, "nm-child-day-care", 960 - expected.federal);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.caServiceLocation = "california";
  gap(s, "nm-child-day-care", 960 - expected.federal);
  s.filingUnit.nmPitRc.qualifyingCare = {};
  assert.equal(result(s).bar.tax.netYearlyTax, expected.withoutStateClaim);
  s.filingUnit.nmPitRc.qualifyingCare = { "child-14": [{ days: 100, dailyFee: 8 }] };
  const r = result(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, expected.federal);
  assert.equal(r.credit("nm-child-day-care"), expected.state);
  assert.equal(r.bar.tax.netYearlyTax, expected.yearlyTax);

  const run = (nmPitRc: Scenario["filingUnit"]["nmPitRc"]) =>
    stage(
      "NM",
      25000,
      1000,
      86,
      { careQualifyingPersons: 1, careNetExpenses: 215, dependentCareCredit: 86 },
      { omitPayments: "absent-claim", secondChildAge: 14, nmPitRc },
    );
  const partial = run({ additionalHouseholdIncome: 0 });
  assert.equal(partial.status, "incomplete");
  assert.ok(partial.gaps.some(g => g.path === "nm-child-day-care" && g.reason.includes("/issues/669")));
  const filed = run(s.filingUnit.nmPitRc);
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:nm-child-day-care:applied"], expected.state);

  delete s.filingUnit.dependentCare;
  delete s.filingUnit.nmPitRc.qualifyingCare;
  gap(s, "nm-child-day-care", 960); // No Form 2441 at all.
});

test("A filed Form 2441 can identify a recipient count without naming the custodial child", () => {
  const g = review.nmAnonymousRecipient;
  const run = (nmPitRc?: Scenario["filingUnit"]["nmPitRc"]) =>
    stage(
      "NM",
      25000,
      1000,
      500,
      { careQualifyingPersons: 1, careNetExpenses: 300, dependentCareCredit: 86 },
      {
        omitPayments: "absent-claim",
        emptyRoster: true,
        nmPitRc,
      },
    );
  const missing = run();
  assert.equal(missing.status, "incomplete");
  assert.ok(
    missing.gaps.some(
      gap => gap.reason.includes(`up to $${g.maximumAfterOffset}.`) && gap.reason.includes("/issues/669"),
    ),
  );
  const supplied = run({
    custodialYearEndAges: { released: 13 },
    qualifyingCare: { released: [{ days: 100, dailyFee: 8 }] },
    additionalHouseholdIncome: 0,
  });
  assert.equal(supplied.status, "complete");
  assert.equal(supplied.value.returnLines["credit:nm-child-day-care:applied"], g.filedClaim);
  const denied = run({ qualifyingCare: {}, additionalHouseholdIncome: 0 });
  assert.equal(denied.status, "complete");
  assert.equal(denied.value.returnLines["credit:nm-child-day-care:applied"], 0);
});

test("An unrelated nondependent outside the home gives a rankable zero on PIT-RC", () => {
  const s = scenario("NM", [25000], 8, 0);
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  s.filingUnit.filingStatus = "single";
  delete s.filingUnit.dependentCare;
  Object.assign(s.filingUnit.dependents[0], {
    relationship: "other",
    monthsInHome: 0,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
  const r = result(s);
  assert.equal(r.credit("nm-child-day-care"), review.nmUnrelatedChild.state);
  assert.equal(r.bar.tax.netYearlyTax, review.nmUnrelatedChild.yearlyTax);
  Object.assign(s.filingUnit.dependents[0], { monthsInHome: 12, otherDependentCreditEligible: true });
  gap(s, "nm-child-day-care", 480);
});

test("PIT-CG uses December age when a non-roster recipient turns fifteen after care", () => {
  const launch = loadProfiles(2026);
  for (const income of [18000, 25000]) {
    const s = scenario("NM", [income], 8, 0);
    s.filingUnit.dependentCare = {
      persons: [{ personId: "custodial", ageAtCare: 14, residenceTestMet: false, netExpenses: 800 }],
    };
    s.filingUnit.nmPitRc = {
      additionalHouseholdIncome: 0,
      qualifyingCare: { custodial: [{ days: 100, dailyFee: 8 }] },
    };
    const missing = gaps(s).find(g => g.path === "nmPitRc.qualifyingCare" && g.reason.includes("/issues/669"));
    assert.ok(missing);
    const finding = { ...missing, check: "complete", profile: "custodial/owner", view: "home" } as const;
    assert.deepEqual(blockers([finding], launch, s.home)[0].issues, [669]);
    s.filingUnit.nmPitRc.custodialYearEndAges = { custodial: 15 };
    assert.equal(result(s).credit("nm-child-day-care"), review.nmCustodialBirthday.at15);
    s.filingUnit.nmPitRc.custodialYearEndAges.custodial = 14;
    assert.equal(result(s).credit("nm-child-day-care"), review.nmCustodialBirthday.at14);
    delete s.filingUnit.nmPitRc.custodialYearEndAges;
    s.filingUnit.dependentCare.persons[0].ageAtCare = 13;
    assert.equal(result(s).credit("nm-child-day-care"), review.nmCustodialBirthday.at14);
    s.filingUnit.nmPitRc.custodialYearEndAges = { custodial: 15 };
    assert.throws(() => parseScenario(s), /PIT-RC year-end age must agree/);
  }
});

// Check the full ledger first. With the same filed facts, section 5 can be settled independently of line 14.
function filedDayCare(run: (programs?: string[]) => ReturnType<typeof stage>) {
  const full = run();
  assert.equal(full.status, "incomplete");
  assert.deepEqual(
    full.gaps.map(g => g.path),
    ["nmPitRc.additionalHouseholdIncome"],
  );
  const care = run(["nm-child-day-care-v1"]);
  assert.equal(care.status, "complete");
  return care;
}

test("PIT-RC statutory income and federal offset settle zero before requesting missing facts", () => {
  const claim = { qualifyingCare: { "child-8": [{ days: 100, dailyFee: 8 }] } };
  const run = (federalAgi: number, programs?: string[]) =>
    stage("NM", 25000, 1000, 500, { dependentCareCredit: 0 }, { federalAgi, nmPitRc: claim, programs });
  const income = review.nmFiledIncome;
  const cutOff = filedDayCare(programs => run(income.agi, programs));
  assert.equal(cutOff.value.returnLines["credit:nm-child-day-care:applied"], income.state);
  const boundary = run(income.atCeiling);
  assert.equal(boundary.status, "incomplete");
  assert.ok(
    boundary.gaps.some(g => g.path === "nm-child-day-care" && g.reason.includes(`up to $${income.possibleAtCeiling}.`)),
  );

  const s = scenario("NM", [25000], 8, 1200);
  s.filingUnit.filingStatus = "single";
  s.filingUnit.nmPitRc = {
    qualifyingCare: { unidentified: [{ days: 100, dailyFee: 8 }] },
    additionalHouseholdIncome: 0,
  };
  const r = result(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, review.nmOffsetZero.federal);
  assert.equal(r.credit("nm-child-day-care"), review.nmOffsetZero.state);
  assert.equal(r.bar.tax.netYearlyTax, review.nmOffsetZero.yearlyTax);
});

test("Form 7203 applies the DOR reservation up to the actual year's statutory award", () => {
  for (const row of facts.neReservation) {
    const s = scenario("NE", [row.income], row.age, 0);
    delete s.filingUnit.dependentCare;
    s.filingUnit.neForm7203ReservedAmount = row.reserved;
    s.filingUnit.neForm7203CertifiedChildIds = [s.filingUnit.dependents[0].id];
    s.filingUnit.dependents[0].neQualifyingCareProgram = row.enrolled;
    const r = result(s);
    assert.equal(r.line("credit:ne-childcare-parent:applied"), row.credit);
    assert.equal(
      r.income.stateTaxes[0].refundableCredits.find(c => c.programId === "ne-childcare-parent")?.amount,
      row.credit,
    );
  }
});

test("Form 7203 asks for guardianship or enrollment only if it can change the certified award", () => {
  const s = scenario("NE", [50000], 5, 0);
  delete s.filingUnit.dependentCare;
  const unit = s.filingUnit;
  const dependent = unit.dependents[0];
  unit.neForm7203CertifiedChildIds = [dependent.id];
  unit.neForm7203ReservedAmount = 900;
  assert.match(gap(s, "ne-childcare-parent", 900), /qualifying enrollment/);
  dependent.neQualifyingCareProgram = true;
  dependent.relationship = "sibling";
  gap(s, "ne-childcare-parent", 900);
  dependent.neParentOrLegalGuardian = false;
  assert.equal(result(s).credit("ne-childcare-parent"), 0);
  dependent.neParentOrLegalGuardian = true;
  dependent.eligibleSsn = false;
  dependent.childTaxCreditQualifyingChild = false;
  dependent.otherDependentCreditEligible = true;
  assert.equal(result(s).credit("ne-childcare-parent"), 900);
  delete dependent.neParentOrLegalGuardian;
  unit.dependents.push(child(4, { neQualifyingCareProgram: true }));
  unit.neForm7203CertifiedChildIds = ["child-4"];
  assert.equal(result(s).credit("ne-childcare-parent"), 900);
  unit.neForm7203ReservedAmount = 3000;
  unit.neForm7203CertifiedChildIds = [dependent.id, "child-4"];
  gap(s, "ne-childcare-parent", 3000);
  dependent.relationship = "foster-child";
  assert.equal(result(s).credit("ne-childcare-parent"), 3000);
  dependent.relationship = "sibling";
  dependent.inLegalGuardianship = "first-eligible-year";
  assert.equal(result(s).credit("ne-childcare-parent"), 3000);
});

test("Filed current-year Form 2441 line 6 completes Nebraska 2441N without repeating payments", () => {
  for (const { income, basis, credit } of facts.neFiledBasis) {
    const r = stage(
      "NE",
      income,
      2000,
      1200,
      { careExpenseBasis: basis },
      { omitPayments: "absent-claim", useFederalData: false },
    );
    assert.equal(r.status, "complete");
    assert.equal(r.value.returnLines["credit:ne-dependent-care:applied"], credit);
  }
});

test("PIT-CG and PIT-RC household inputs reach the refundable credit ledger", () => {
  for (const row of facts.nmStatements) {
    const s = scenario("NM", [25000], row.age, 800, row.excluded);
    if (!row.excluded) delete s.filingUnit.dependentCare;
    const dependent = s.filingUnit.dependents[0];
    s.filingUnit.nmPitRc = {
      qualifyingCare: { [dependent.id]: row.daysAndFees.map(([days, dailyFee]) => ({ days, dailyFee })) },
      additionalHouseholdIncome: row.additional,
    };
    const r = result(s);
    assert.equal(r.line("credit:nm-child-day-care:applied"), row.credit);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit ?? 0, 0);
    assert.equal(
      r.income.stateTaxes[0].refundableCredits.find(c => c.programId === "nm-child-day-care")?.amount,
      row.credit,
    );
  }
});

test("PIT-RC gaps missing line 12 income only while a payment remains after the federal offset", () => {
  const s = scenario("NM", [25000], 8, 800);
  const id = s.filingUnit.dependents[0].id;
  s.filingUnit.nmPitRc = { qualifyingCare: { [id]: [{ days: 100, dailyFee: 8 }] } };
  gap(s, "nm-child-day-care", 234); // $320 less $86 of federal liability.
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
  const r = result(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, facts.nmFederalOffset.federal);
  assert.equal(r.credit("nm-child-day-care"), facts.nmFederalOffset.applied);
  assert.equal(r.credit("nm-child-day-care") + facts.nmFederalOffset.federal, facts.nmFederalOffset.gross);
  delete s.filingUnit.nmPitRc.additionalHouseholdIncome;
  checkUnconfirmedOffsets(s);
});

function checkUnconfirmedOffsets(s: Scenario) {
  const result = (claim: Scenario) => {
    assert.deepEqual(
      gaps(claim).map(g => g.path),
      ["nmPitRc.additionalHouseholdIncome"],
    );
    const data = column(claim);
    const nm = structuredClone(data.jurisdictions[0]);
    const credits = nm.incomeTax.credits;
    assert.equal(credits.status, "available");
    credits.programs = credits.programs.filter(p => p.program === "nm-child-day-care-v1");
    assert.equal(credits.programs.length, 1);
    const worksheet = complete(parseScenario(claim), { ...data, jurisdictions: [nm] });
    assert.ok(Number.isFinite(worksheet.line("credit:nm-child-day-care:applied")));
    return worksheet;
  };
  const id = s.filingUnit.dependents[0].id;
  assert.ok(s.filingUnit.nmPitRc);
  s.filingUnit.nmPitRc.qualifyingCare = { [id]: [{ days: 43, dailyFee: 5 }] };
  assert.equal(result(s).credit("nm-child-day-care"), 0);
  s.filingUnit.nmPitRc.qualifyingCare = {};
  assert.equal(result(s).line("credit:nm-child-day-care:applied"), 0);
}

test("PIT-CG qualifying days use state dependency and a joint disabled-spouse period", () => {
  const s = scenario("NM", [25000, 0], 8, 800);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons = [{ personId: "custodial", ageAtCare: 14, residenceTestMet: false, netExpenses: 800 }];
  s.filingUnit.nmPitRc = { qualifyingCare: { custodial: [{ days: 100, dailyFee: 8 }] }, additionalHouseholdIncome: 0 };
  assert.ok(gaps(s).some(g => g.path === "nmPitRc.qualifyingCare" && g.reason.includes("/issues/669")));
  s.filingUnit.nmPitRc.custodialYearEndAges = { custodial: 14 };
  assert.equal(result(s).credit("nm-child-day-care"), 320);
  s.filingUnit.nmPitRc.qualifyingCare = { [s.filingUnit.adults[1].id]: [{ days: 100, dailyFee: 8 }] };
  assert.equal(result(s).credit("nm-child-day-care"), 0);
  s.filingUnit.nmPitRc.qualifyingCare = { typo: [{ days: 100, dailyFee: 8 }] };
  assert.ok(gaps(s).some(g => g.path === "nmPitRc.qualifyingCare" && g.reason.includes("/issues/669")));
});

test("PIT-RC applies the child and return ceilings across signed statements", () => {
  const s = scenario("NM", [25000], 14, 0);
  delete s.filingUnit.dependentCare;
  const unit = s.filingUnit;
  unit.nmPitRc = {
    additionalHouseholdIncome: 0,
    qualifyingCare: {
      "child-14": [
        { days: 120, dailyFee: 10 },
        { days: 80, dailyFee: 8 },
      ],
    },
  };
  assert.equal(result(s).credit("nm-child-day-care"), facts.nmThreeChildStatement.oneChild);
  assert.ok(unit.nmPitRc.qualifyingCare);
  for (const id of ["second", "third"]) {
    unit.dependents.push(child(14, { id }));
    Object.assign(unit.nmPitRc.qualifyingCare, { [id]: [{ days: 200, dailyFee: 10 }] });
  }
  assert.equal(result(s).credit("nm-child-day-care"), facts.nmThreeChildStatement.threeChildren);
  Object.assign(unit.dependents[0], { providedOverHalfOwnSupport: true, childTaxCreditQualifyingChild: false });
  assert.equal(result(s).credit("nm-child-day-care"), facts.nmThreeChildStatement.twoEligible);
});

test("PIT-CG checks distinct service days against a known birth month", () => {
  const s = scenario("NM", [25000], 0, 0);
  s.filingUnit.dependents[0].dcChildCare = {
    birthMonth: 12,
    receivedDistrictSubsidy: false,
    claimedByAnotherTaxpayer: false,
  };
  const rows = [
    { days: 30, dailyFee: 8 },
    { days: 1, dailyFee: 6 },
  ];
  s.filingUnit.nmPitRc = { qualifyingCare: { "child-0": rows }, additionalHouseholdIncome: 0 };
  assert.equal(result(s).credit("nm-child-day-care"), 98); // (30 × $8 + $6) × 40% = $98.40.
  rows[1].days++;
  assert.ok(gaps(s).some(g => g.path === "nmPitRc.qualifyingCare" && g.reason.includes("/issues/669")));
  s.filingUnit.filingStatus = "single";
  s.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 0, netExpenses: 250 }] };
  rows[0].days = 200;
  const offset = result(s);
  assert.equal(offset.income.federal.additionalLines.dependentCareCredit, 113);
  assert.equal(offset.credit("nm-child-day-care"), 0); // December permits at most 31 × $8 × 40%, rounded to $99.
});

test("PIT-RC uses remaining household income for every rebate sharing line 12", () => {
  const s = scenario("NM", [23500], 14, 0);
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 500, propertyReliefAlreadyIncluded: false };
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 7000 };
  s.filingUnit.nmPitRc.qualifyingCare = {};
  const r = result(s);
  assert.equal(r.credit("nm-low-income-comprehensive-rebate"), golden.nmPlanIncome.afterComprehensive);
  assert.equal(r.credit("nm-county-low-income-property-rebate"), golden.nmPlanIncome.afterCounty);
  assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 23500);
});

test("PIT-RC bounds a standalone federal worksheet before requesting the PIT-CG statements", () => {
  const run = (lines: Record<string, number>, nmPitRc?: Scenario["filingUnit"]["nmPitRc"]) =>
    stage("NM", 25000, 1000, 1500, lines, { omitPayments: "absent-claim", nmPitRc });
  const zeros: Record<string, number>[] = [
    { careQualifyingPersons: 1, dependentCareCredit: 960 },
    { dependentCareCredit: 1200 },
    { careExcludedBenefits: 5161 },
  ];
  for (const lines of zeros) {
    const r = run(lines, { additionalHouseholdIncome: 0 });
    assert.equal(r.status, "complete");
    assert.equal(r.value.returnLines["credit:nm-child-day-care:applied"], 0);
  }
  const separate = run({ careQualifyingPersons: 1, dependentCareCredit: 480 });
  assert.equal(separate.status, "incomplete");
  assert.ok(separate.gaps.some(g => g.reason.includes("up to $480."))); // One roster child plus one unnamed recipient.
  const stateOnly = stage("NM", 25000, 1000, 500, { careQualifyingPersons: 1, dependentCareCredit: 480 }, { age: 14 });
  assert.equal(stateOnly.status, "incomplete");
  assert.ok(stateOnly.gaps.some(g => g.reason.includes("up to $480."))); // Shared age 14 cannot identify the federal recipient.
  const r = run({ careNetExpenses: 215, dependentCareCredit: 85 });
  assert.equal(r.status, "incomplete");
  assert.ok(
    r.gaps.some(
      g => g.path === "nm-child-day-care" && g.reason.includes("up to $1,115.") && g.reason.includes("/issues/669"),
    ),
  );
  const unknown = run({ careQualifyingPersons: 1 });
  assert.equal(unknown.status, "incomplete");
  assert.ok(unknown.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/693")));
  const zeroBasis = run({ careExpenseBasis: 0, careNetExpenses: 215 });
  assert.equal(zeroBasis.status, "incomplete");
  assert.ok(zeroBasis.gaps.some(g => g.path === "nm-child-day-care" && g.reason.includes("up to $1,200.")));
  const noFederalExpenses = run({ careNetExpenses: 0 });
  assert.equal(noFederalExpenses.status, "incomplete");
  assert.ok(noFederalExpenses.gaps.some(g => g.path === "nm-child-day-care" && g.reason.includes("up to $480.")));
});

test("PIT-RC includes federally excluded benefits once above filed AGI for care and rebates", () => {
  const care = { qualifyingCare: { "child-8": [{ days: 100, dailyFee: 8 }] } };
  const run = (federalAgi: number, benefits: number, nmPitRc: Scenario["filingUnit"]["nmPitRc"], wage = 25000) =>
    stage(
      "NM",
      wage,
      1000,
      500,
      { dependentCareCredit: 0, careExcludedBenefits: benefits },
      {
        federalAgi,
        omitPayments: "absent-claim",
        ownerBill: 500,
        nmPitRc,
      },
    );
  const above = run(30000, 1000, care);
  assert.equal(above.status, "complete");
  assert.equal(above.value.returnLines["credit:nm-child-day-care:applied"], 0);
  const boundary = run(30000, 160, care);
  assert.equal(boundary.status, "incomplete");
  assert.ok(boundary.gaps.some(g => g.reason.includes("up to $320.")));
  const overlappingIncome = run(30000, 160, { ...care, additionalHouseholdIncome: 5000 });
  assert.equal(overlappingIncome.status, "complete");
  assert.equal(overlappingIncome.value.returnLines["credit:nm-child-day-care:applied"], 320);
  const filedBenefit = filedDayCare(programs =>
    stage("NM", 25000, 1000, 500, { careExcludedBenefits: 1000 }, { federalAgi: 30000, nmPitRc: care, programs }),
  );
  assert.equal(filedBenefit.value.returnLines["credit:nm-child-day-care:applied"], 0);
  const rebate = (federalAgi: number, benefits: number, wage = 25000) => {
    const r = run(federalAgi, benefits, { qualifyingCare: {} }, wage);
    assert.equal(r.status, "complete");
    return r.value.returnLines;
  };
  const comprehensive = "credit:nm-low-income-comprehensive-rebate:applied";
  const county = "credit:nm-county-low-income-property-rebate:applied";
  const g = review.nmTwoExemptionRebate;
  assert.equal(rebate(25000, 0)[comprehensive], g.at25000);
  assert.equal(rebate(30161, 0)[comprehensive], g.at30161);
  assert.equal(rebate(35000, 0)[comprehensive], g.at35000);
  assert.equal(rebate(35000, 2000)[comprehensive], g.at37000);
  assert.equal(rebate(24000, 0, 23500)[county], golden.nmPlanIncome.beforeCounty);
  assert.equal(rebate(24001, 0, 23500)[county], 0);
});

test("Nebraska files the two credits on opposite sides of the AGI boundary", () => {
  for (const [wage, net, excluded, refundable, nonrefundable] of golden.NE) {
    const r = result(scenario("NE", [wage], 8, net, excluded));
    const ledger = r.income.stateTaxes[0];
    assert.equal(
      ledger.refundableCredits.find(c => c.programId === "ne-dependent-care:refundable")?.amount,
      refundable,
      String(wage),
    );
    assert.equal(
      ledger.nonrefundableCredits.find(c => c.programId === "ne-dependent-care:nonrefundable")?.amount,
      nonrefundable,
      String(wage),
    );
    assert.equal(r.income.stateReturn.bases[0].additions, 0);
  }
});

test("Kansas K-40 follows federal allowed care, section 129 and the federal rate boundaries", () => {
  for (const [wage, net, excluded, award] of golden.KS) {
    const r = result(scenario("KS", [wage], 5, net, excluded));
    assert.equal(
      r.income.stateTaxes[0].nonrefundableCredits.find(c => c.programId === "ks-dependent-care")?.amount,
      award,
      String(wage),
    );
    assert.equal(r.income.stateReturn.bases[0].additions, 0);
  }
  const joint = result(scenario("KS", [19500, 19500], 8, 3000));
  assert.equal(joint.income.federal.additionalLines.careTentativeCredit, 1140);
  assert.equal(joint.income.federal.additionalLines.dependentCareCredit, 683);
  assert.equal(joint.credit("ks-dependent-care"), 342);
});

test("Kansas checks the SSN of each person actually claimed, including the spouse and non-care child", () => {
  const s = scenario("KS", [40000, 40000], 0, 3000);
  const unit = s.filingUnit;
  unit.dependents.push(child(9));
  for (const member of [...unit.adults, ...unit.dependents]) {
    member.eligibleSsn = false;
    assert.equal(result(s).credit("ks-dependent-care"), 0);
    member.eligibleSsn = true;
  }
  unit.dependents[1].eligibleSsn = false;
  unit.dependents[1].childTaxCreditQualifyingChild = false;
  unit.dependents[1].otherDependentCreditEligible = false;
  assert.equal(result(s).credit("ks-dependent-care"), 525);
});

// A blank estimate uses zero. An explicit reservation without a certificate
// still has to report the same statutory maximum and unresolved enrollment.
function reservationGap(s: Scenario, maximum: number) {
  assert.equal(result(s).credit("ne-childcare-parent"), 0);
  const claim = structuredClone(s);
  claim.filingUnit.neForm7203ReservedAmount = 10000;
  return gap(claim, "ne-childcare-parent", maximum);
}
test("Nebraska Form 7203 computes the statutory maximum before DOR approval", () => {
  for (const row of golden.NE7203) {
    const [wage, age, enrolled, maximum] = row as [number, number, boolean, number];
    const s = scenario("NE", [wage], age, 0);
    delete s.filingUnit.dependentCare;
    s.filingUnit.dependents[0].neQualifyingCareProgram = enrolled;
    if (maximum) assert.doesNotMatch(reservationGap(s, maximum), /qualifying enrollment/);
    else assert.equal(result(s).credit("ne-childcare-parent"), 0);
  }
  const s = scenario("NE", [80000], 0, 500);
  assert.match(reservationGap(s, 1000), /qualifying enrollment/);
  s.filingUnit.dependents.push(child(5));
  assert.match(reservationGap(s, 2000), /qualifying enrollment/);
  s.filingUnit.dependentCare?.persons.push({ personId: "child-5", ageAtCare: 5, netExpenses: 500 });
  assert.match(reservationGap(s, 2000), /qualifying enrollment/);
  const youngest = s.filingUnit.dependents[0];
  youngest.childTaxCreditQualifyingChild = false;
  youngest.otherDependentCreditEligible = false;
  assert.match(reservationGap(s, 1000), /qualifying enrollment/);
});

test("Nebraska free care above poverty requires confirmation of enrollment or nonclaim", () => {
  const { wage, age, credit, yearlyTax } = golden.neNoEnrollment;
  const s = scenario("NE", [wage], age, 0);
  delete s.filingUnit.dependentCare;
  reservationGap(s, 2000);
  s.filingUnit.dependents[0].neQualifyingCareProgram = false;
  const r = result(s);
  assert.equal(r.line("credit:ne-childcare-parent:applied"), credit);
  assert.equal(r.bar.tax.netYearlyTax, yearlyTax);
  s.filingUnit.adults[0].grossAnnualWages = 18000;
  assert.doesNotMatch(reservationGap(s, 2000), /qualifying enrollment/);
});

test("PIT-RC qualifying day and fee worksheets follow the daily, child and return ceilings", () => {
  const programs = year.jurisdictions.find(j => j.jurisdiction === "US-NM")?.incomeTax.credits;
  assert.ok(programs?.status === "available");
  const rule = programs.programs.find(p => p.id === "nm-child-day-care");
  assert.ok(rule && rule.params.refundable === true);
  for (const { children, federal, credit } of golden.nmQualifiedDays) {
    assert.equal(
      dayCareRebate(
        children.map(periods => periods.map(([days, netPaid]) => ({ days, netPaid }))),
        federal,
        rule.params,
      ),
      credit,
    );
  }
});

test("PIT-RC returns known zeros and gaps only a remaining possible rebate", () => {
  for (const row of golden.NM) {
    const s = scenario("NM", [row.wage], row.age, row.net, row.excluded);
    s.filingUnit.nmPitRc = { allPaymentsInCareClaim: true };
    if (row.maximum) gap(s, "nm-child-day-care", row.maximum);
    else {
      s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
      const r = result(s);
      assert.equal(r.line("credit:nm-child-day-care:applied"), 0);
      if (row.federalAllowed !== undefined)
        assert.equal(r.income.federal.additionalLines.dependentCareCredit, row.federalAllowed);
    }
  }
  const s = scenario("NM", [25000], 14, 1000);
  s.filingUnit.nmPitRc = { allPaymentsInCareClaim: true, additionalHouseholdIncome: 0 };
  s.filingUnit.dependents[0].eligibleSsn = false;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const person = care.persons[0];
  person.residenceTestMet = false;
  person.netExpenses = [
    { serviceMonth: 2, qualifiedDcFacility: false, amountPaid: 400 },
    { serviceMonth: 2, qualifiedDcFacility: false, amountPaid: 800 },
  ];
  gap(s, "nm-child-day-care", 90); // 28 February days x $8 x 40% = $89.60.
  person.netExpenses.push({ serviceMonth: 3, qualifiedDcFacility: true, amountPaid: 600 });
  gap(s, "nm-child-day-care", 90);
  person.netExpenses.push({ serviceMonth: 3, qualifiedDcFacility: false, amountPaid: 25 });
  gap(s, "nm-child-day-care", 100);
  care.caServiceLocation = "california";
  assert.equal(result(s).credit("nm-child-day-care"), 0);
  delete care.caServiceLocation;
  person.netExpenses = [
    { serviceMonth: 2, qualifiedDcFacility: false, amountPaid: 32 },
    { serviceMonth: 2, qualifiedDcFacility: false, amountPaid: 8 },
  ];
  gap(s, "nm-child-day-care", 16);
  // February care in the year the child turns 15 still fails the December age test.
  s.filingUnit.dependents[0].age = 15;
  assert.equal(result(s).credit("nm-child-day-care"), 0);
});

function selfSupportingChild(wage: number, age: number, net: number) {
  const s = scenario("NM", [wage], age, net);
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  s.filingUnit.filingStatus = "single";
  Object.assign(s.filingUnit.dependents[0], { childTaxCreditQualifyingChild: false, providedOverHalfOwnSupport: true });
  return result(s);
}

test("New Mexico excludes a child who provided over half their own support", () => {
  const { wage, age, net, credit, yearlyTax } = golden.nmSelfSupport;
  const r = selfSupportingChild(wage, age, net);
  assert.equal(r.line("credit:nm-child-day-care:applied"), credit);
  assert.equal(r.bar.tax.netYearlyTax, yearlyTax);
});

test("Form 2441 and PIT-RC both exclude a self-supporting child under 13", () => {
  const { wage, age, net, federalCredit, credit, yearlyTax } = golden.nmFederalSelfSupport;
  const r = selfSupportingChild(wage, age, net);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit ?? 0, federalCredit);
  assert.equal(r.line("credit:nm-child-day-care:applied"), credit);
  assert.equal(r.bar.tax.netYearlyTax, yearlyTax);
});

test("NE and KS inherit section 21 residence, service age, deemed earnings and spouse earnings bounds", () => {
  for (const state of ["NE", "KS"] as const) {
    const id = state === "NE" ? "ne-dependent-care" : "ks-dependent-care";
    const s = scenario(state, [49000, 1000], 13, 3000);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    const person = care.persons[0];
    assert.equal(result(s).credit(id), 0);
    person.ageAtCare = 12;
    assert.equal(result(s).credit(id), state === "NE" ? 88 : 175);
    person.residenceTestMet = false;
    assert.equal(result(s).credit(id), 0);
    person.residenceTestMet = true;
    person.ageAtCare = 13;
    person.incapableOfSelfCare = true;
    s.filingUnit.adults[1].grossAnnualWages = 0;
    s.filingUnit.adults[1].careFullTimeStudent = true;
    assert.ok(gaps(s).some(g => g.path === "deemedEarningsMonths" && g.reason.includes("/issues/669")));
    person.netExpenses = 1000; // The five guaranteed months cover the entire expense.
    assert.equal(result(s).credit(id), state === "NE" ? 88 : 175);
    care.excludedDependentCareBenefits = 7501;
    assert.ok(gaps(s).some(g => g.reason.includes("/issues/667")));
  }
});

function stage(
  state: "NE" | "KS" | "NM",
  wage: number,
  stateTax: number,
  federalTax: number,
  lines: Record<string, number>,
  options: {
    useFederalData?: boolean;
    stateSeparate?: boolean;
    net?: number;
    federalAgi?: number;
    magi?: number;
    age?: number;
    omitPayments?: "absent-claim" | "empty-persons";
    savedReceipt?: boolean;
    nmPitRc?: Scenario["filingUnit"]["nmPitRc"];
    secondChildAge?: number;
    emptyRoster?: boolean;
    ownerBill?: number;
    programs?: string[];
  } = {},
) {
  const s = scenario(
    state,
    options.stateSeparate ? [wage / 2, wage / 2] : [wage],
    options.age ?? 8,
    options.net ?? 3000,
  );
  if (options.omitPayments === "absent-claim") delete s.filingUnit.dependentCare;
  if (options.nmPitRc) s.filingUnit.nmPitRc = options.nmPitRc;
  if (options.secondChildAge !== undefined) s.filingUnit.dependents.push(child(options.secondChildAge));
  if (options.emptyRoster) s.filingUnit.dependents = [];
  if (options.omitPayments === "empty-persons") s.filingUnit.dependentCare = { persons: [] };
  if (options.savedReceipt !== undefined) {
    delete s.filingUnit.dependentCare;
    s.filingUnit.paScheduleDC = {
      qualifyingExpenses: [options.net ?? 3000],
      receivedFederalCredit: options.savedReceipt,
    };
  }
  const data = options.ownerBill === undefined ? column(s) : nmStatewideParcel(s, options.ownerBill);
  const input = creditInput(
    {
      id: "worksheet",
      programs: options.programs,
      jurisdiction: s.home,
      income: wage,
      status: s.filingUnit.filingStatus,
      stateStatus: options.stateSeparate ? "married-filing-separately" : s.filingUnit.filingStatus,
      childAges: [8],
      tax: stateTax,
      expected: {},
      net: 0,
    },
    data,
  );
  assert.equal(input.federal.pass, "final");
  if (state === "NE") input.jurisdictionInputs.nePtcQualifiedPaid = entry(0, "USD/year");
  if (options.ownerBill !== undefined) {
    input.quantities.homeValue = resolveInput(input.data.housing.medianOwnerValue);
    const parcel = resolveJurisdictionInputs({ scenario: s, quantities: input.quantities, data: input.data });
    input.jurisdictionInputs.annualOwnerTax = parcel.annualOwnerTax;
    input.jurisdictionInputs.propertyReliefAlreadyIncluded = parcel.propertyReliefAlreadyIncluded;
    input.jurisdictionInputs.westLaunchClaims = parcel.westLaunchClaims;
  }
  return createStateCreditCalculator({ federalData: options.useFederalData === false ? undefined : year.federal })({
    ...input,
    filingUnit: s.filingUnit,
    federal: {
      pass: "final",
      lines: {
        ...input.federal.lines,
        adjustedGrossIncome: options.federalAgi ?? wage,
        modifiedAdjustedGrossIncome: options.magi ?? wage,
        taxBeforeCredits: federalTax,
        additionalLines: lines,
      },
    },
  });
}

test("State liability caps and the Nebraska federal ceiling apply in form order", () => {
  const ne = stage("NE", 50000, 2000, 100, { dependentCareCredit: 100 });
  assert.equal(ne.status, "complete");
  assert.equal(ne.value.returnLines["credit:ne-dependent-care:applied"], 25);
  assert.equal(ne.value.netIncomeTax, 100);
  const ks = stage("KS", 50000, 40, 1000, { dependentCareCredit: 301 });
  assert.equal(ks.status, "complete");
  assert.equal(ks.value.returnLines["credit:ks-dependent-care:entitlement"], 151);
  assert.equal(ks.value.returnLines["credit:ks-dependent-care:applied"], 40);
});

test("Standalone Kansas and Nebraska returns use filed Form 2441 lines without repeated payments", () => {
  for (const [state, wage, line, credit] of [
    ["KS", 50000, "dependentCareCredit", 525],
    ["NE", 15000, "careTentativeCredit", 1500],
  ] as const) {
    const filed = result(scenario(state, [wage], 8, 3000)).income.federal;
    for (const omitPayments of ["absent-claim", "empty-persons"] as const) {
      const r = stage(
        state,
        wage,
        2000,
        filed.taxBeforeCredits,
        { [line]: filed.additionalLines[line] },
        { omitPayments },
      );
      assert.equal(r.status, "complete");
      assert.equal(r.value.returnLines[`credit:${state.toLowerCase()}-dependent-care:applied`], credit);
      const partial = stage(state, wage, 2000, filed.taxBeforeCredits, { careQualifyingPersons: 1 }, { omitPayments });
      assert.equal(partial.status, "incomplete");
      assert.ok(partial.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/693")));
    }
  }
  const ne = stage("NE", 22001, 1000, 501, { dependentCareCredit: 500 }, { omitPayments: "absent-claim" });
  assert.equal(ne.status, "complete");
  assert.equal(ne.value.returnLines["credit:ne-dependent-care:refundable:applied"], 450);
});

test("Standalone returns require the deciding federal care line for each AGI branch", () => {
  for (const [state, wage] of [
    ["NE", 50000],
    ["KS", 50000],
    ["NM", 25000],
  ] as const) {
    const r = stage(state, wage, 1000, 500, {});
    assert.equal(r.status, "incomplete");
    assert.ok(r.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/693")));
  }
  const nm = stage("NM", 25000, 1000, 500, { dependentCareCredit: 100, careTentativeCredit: 1200 });
  assert.equal(nm.status, "incomplete");
  assert.ok(nm.gaps.some(g => g.reason.includes("up to $380.")));
});

test("Missing federal worksheets preserve known zeros at the federal or remaining state tax limit", () => {
  for (const state of ["NE", "KS"] as const) {
    const id = `${state.toLowerCase()}-dependent-care`;
    for (const [stateTax, federalTax, net] of [
      [0, 500, 3000],
      [1000, 0, 3000],
      [1000, 500, 0],
    ]) {
      const r = stage(state, 50000, stateTax, federalTax, {}, { net });
      assert.equal(r.status, "complete");
      assert.equal(r.value.returnLines[`credit:${id}:applied`], 0);
    }
  }
  const ne = stage("NE", 50000, 200, 1000, {});
  // Two personal credits consume the Nebraska liability before line 23.
  assert.equal(ne.status, "complete");
  assert.equal(ne.value.returnLines["credit:ne-dependent-care:nonrefundable:entitlement"], undefined);
  for (const wage of [25000, 50000]) {
    const split = stage(
      "NE",
      wage,
      1000,
      1000,
      { dependentCareCredit: 500, careTentativeCredit: 700 },
      { stateSeparate: true },
    );
    assert.equal(split.status, "complete");
    assert.equal(split.value.returnLines["credit:ne-dependent-care:applied"], 0);
  }
});

test("Standalone zero federal tax establishes a zero Kansas match without federal parameters", () => {
  const r = stage("KS", 50000, 1000, 0, {}, { useFederalData: false });
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines["credit:ks-dependent-care:entitlement"], 0);
});
test("Form 7203 uses MAGI while 2441N selects its match using AGI", () => {
  const ne = stage(
    "NE",
    50000,
    1000,
    500,
    { dependentCareCredit: 400, careTentativeCredit: 500 },
    { federalAgi: 22001, magi: 160000, age: 5 },
  );
  assert.equal(ne.status, "complete");
  assert.equal(ne.value.returnLines["credit:ne-dependent-care:refundable:applied"], 450);
  assert.equal(ne.value.returnLines["credit:ne-childcare-parent:applied"], 0);
});
test("New Mexico uses PIT-RC income on the comprehensive and owner rebate lines in both passes", () => {
  const s = scenario("NM", [23500], 14, 0);
  const data = nmStatewideParcel(s, 500);
  const care = s.filingUnit.dependentCare;
  s.filingUnit.nmPitRc = { qualifyingCare: {} };
  assert.ok(care);
  const original = complete(parseScenario(s), data);
  assert.equal(original.credit("nm-low-income-comprehensive-rebate"), golden.nmPlanIncome.beforeComprehensive);
  assert.equal(original.credit("nm-county-low-income-property-rebate"), golden.nmPlanIncome.beforeCounty);
  care.excludedDependentCareBenefits = 7000;
  const adjusted = complete(parseScenario(s), data);
  assert.equal(adjusted.credit("nm-county-low-income-property-rebate"), golden.nmPlanIncome.afterCounty);
  assert.equal(adjusted.credit("nm-low-income-comprehensive-rebate"), golden.nmPlanIncome.afterComprehensive);
  assert.equal(adjusted.income.stateReturn.bases[0].adjustedGrossIncome, 23500);
});
test("Saved care claims keep their filed per-person expenses and excluded benefits", () => {
  for (const state of ["KS", "NE", "NM"] as const) {
    const s = scenario(state, [25000], 8, 0);
    delete s.filingUnit.dependentCare;
    s.filingUnit.paScheduleDC = {
      receivedFederalCredit: false,
      qualifyingExpenses: [3000],
      earnedIncomeLimit: 1000,
      excludedDependentCareBenefits: 2000,
    };
    if (state === "NM") {
      gap(s, "nm-child-day-care", 874); // The saved recipient could be additional to the roster child.
      s.filingUnit.nmPitRc = { allPaymentsInCareClaim: true };
      gap(s, "nm-child-day-care", 394); // $480 maximum less $86 federal tax ($850–874 taxable).
    } else assert.equal(result(s).credit(`${state.toLowerCase()}-dependent-care`), state === "KS" ? 0 : 315);
  }
});

test("Kansas and Nebraska nonrefundable matches respect the saved federal receipt declaration", () => {
  for (const state of ["KS", "NE"] as const) {
    const s = scenario(state, [50000], 8, 3000);
    delete s.filingUnit.dependentCare;
    s.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [3000] };
    const r = result(s);
    const expected = golden.savedUnclaimedMatch[state];
    const id = state === "KS" ? "ks-dependent-care" : "ne-dependent-care:nonrefundable";
    assert.equal(r.line(`credit:${id}:applied`), expected.credit);
    assert.equal(r.bar.tax.netYearlyTax, expected.yearlyTax);
    s.filingUnit.paScheduleDC.receivedFederalCredit = true;
    assert.equal(result(s).credit(id), state === "KS" ? 525 : 263);
  }
});

test("Standalone federal references can be inferred when the other filed line fixes the amount", () => {
  const ks = stage("KS", 50000, 1000, 401, { careTentativeCredit: 700 });
  assert.equal(ks.status, "complete");
  assert.equal(ks.value.returnLines["credit:ks-dependent-care:applied"], 201);
  const ne = stage("NE", 22001, 1000, 501, { dependentCareCredit: 500 }, { useFederalData: false });
  assert.equal(ne.status, "complete");
  assert.equal(ne.value.returnLines["credit:ne-dependent-care:applied"], 450);
  const reconstructed = stage("NE", 22001, 1000, 500, { dependentCareCredit: 500 });
  assert.equal(reconstructed.status, "complete");
  assert.equal(reconstructed.value.returnLines["credit:ne-dependent-care:applied"], 1242); // $3,000 × 46% × 90%.
  const unknown = stage("NE", 22001, 1000, 500, { dependentCareCredit: 500 }, { useFederalData: false });
  assert.equal(unknown.status, "incomplete");
  assert.ok(unknown.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/693")));
  const unclaimed = stage("NE", 22001, 1000, 500, { dependentCareCredit: 0 }, { savedReceipt: false });
  assert.equal(unclaimed.status, "complete");
  assert.equal(unclaimed.value.returnLines["credit:ne-dependent-care:refundable:applied"], 1242);
});

test("PIT-RC limits newborn service dates and excludes a spouse while retaining possible non-roster dependents", () => {
  const s = scenario("NM", [13000, 12000], 0, 800);
  s.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
  s.filingUnit.nmPitRc = { allPaymentsInCareClaim: true, additionalHouseholdIncome: 0 };
  s.filingUnit.dependents[0].dcChildCare = {
    birthMonth: 12,
    receivedDistrictSubsidy: false,
    claimedByAnotherTaxpayer: false,
  };
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  gap(s, "nm-child-day-care", 99);
  care.persons[0].netExpenses = [{ amountPaid: 800, qualifiedDcFacility: false, serviceMonth: 11 }];
  assert.equal(result(s).credit("nm-child-day-care"), 0);
  const spouse = s.filingUnit.adults[1];
  care.persons = [{ personId: spouse.id, ageAtCare: spouse.age, incapableOfSelfCare: true, netExpenses: 800 }];
  assert.equal(result(s).credit("nm-child-day-care"), 0);
  care.persons = [{ personId: "custodial-care", ageAtCare: 14, netExpenses: 800 }];
  gap(s, "nm-child-day-care", 320);
  care.excludedDependentCareBenefits = 7501;
  assert.ok(gaps(s).some(g => g.path === "excludedDependentCareBenefits" && g.reason.includes("/issues/667")));
});

test("A second eligible person raises the federal ceiling even with all payments for the first", () => {
  for (const state of ["KS", "NE"] as const) {
    const s = scenario(state, [state === "KS" ? 50000 : 25000], 8, 5000, 2000);
    const second = child(9);
    s.filingUnit.dependents.push(second);
    s.filingUnit.dependentCare?.persons.push({ personId: second.id, ageAtCare: 9, netExpenses: 0 });
    assert.equal(result(s).credit(`${state.toLowerCase()}-dependent-care`), state === "KS" ? 700 : 1260);
  }
});
