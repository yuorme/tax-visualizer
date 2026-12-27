import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { answerVisitorGaps, visitor } from "../../../src/us/engine/household/visitor-answers.ts";
import { visitorBenefits } from "../../../src/us/engine/household/visitor-benefits.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const data = productionYear(2026);
const withheld = withheldJurisdictions(2026);
const states = data.jurisdictions.map(j => j.jurisdiction);

function ordinary() {
  const cases: UsScenario[] = [];
  let seed = 1227;
  const rand = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  for (let i = 0; i < 200; i++) {
    const s = defaultUsScenario(),
      u = s.filingUnit,
      senior = i % 3 === 0,
      joint = rand(2),
      children = senior ? 0 : rand(4);
    s.home = states[rand(51)];
    s.tenure = rand(2) ? "owner" : "renter";
    if (i % 4 === 1 && s.tenure === "renter") s.household.monthlyQualifyingRent = rand(3500);
    if (i % 4 === 2 && s.tenure === "owner")
      s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: rand(8000) };
    const income = i < 2 ? 400000 * i : rand(i % 2 ? 400001 : 60001);
    const first = joint ? rand(income + 1) : income;
    u.filingStatus = joint ? "married-filing-jointly" : children ? "head-of-household" : "single";
    u.adults = (joint ? [first, income - first] : [income]).map((amount, k) => {
      const pension = senior ? (i % 2 ? rand(amount + 1) : amount) : 0;
      return {
        ...u.adults[0],
        id: `adult-${k + 1}`,
        age: senior ? 65 + rand(31) : 30 + rand(35),
        grossAnnualWages: amount - pension,
        annualQualifyingPension: pension,
      };
    });
    u.dependents = Array.from({ length: children }, (_, k) => ({
      id: `child-${k + 1}`,
      age: rand(17),
      eligibleSsn: true,
      monthsInHome: 12,
      relationship: "child",
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
    }));
    cases.push(s);
  }
  return cases;
}
const samples = ordinary();

function allStates(scenario: UsScenario, id: string, destination?: Jurisdiction) {
  const before = usScenarioHash(scenario);
  const estimate = destination
    ? wageComparison({ scenario, destination, chartMembers: states }, data, withheld)
    : topicEstimate({ scenario, chartMembers: states }, data, withheld);
  assert.equal(usScenarioHash(scenario), before);
  assert.equal(estimate.states.length, 51);
  for (const row of estimate.states) {
    if (row.jurisdiction === "US-DC") {
      assert.equal(row.status, "withheld");
      assert.equal(row.netTax, null);
      continue;
    }
    const at = `${id} ${row.jurisdiction}`;
    assert.equal(row.status, "complete", `${at} ${"questions" in row ? row.questions.map(q => q.path).join(",") : ""}`);
    assert.ok(Number.isFinite(row.netTax), at);
    const bar = estimate.chart.find(b => b.jurisdiction === row.jurisdiction);
    assert.equal(bar?.total, row.netTax, at);
    for (const a of row.assumedAnswers) {
      assert.ok(bar?.assumption?.includes(a.note), at);
      if (!a.control) assert.match(a.note, /not covered:/i, at);
      assert.doesNotMatch(a.note, /#\d+|https?:|filingUnit|jurisdictionInputs/, at);
    }
  }
}

test("200 seeded ordinary households, all 51 places, no guessed answers in links", () => {
  for (const [i, s] of samples.entries()) allStates(s, String(i));
});

test("the three California households from #1227 each have 50 totals", () => {
  const s = defaultUsScenario();
  s.tenure = "renter";
  s.filingUnit.adults[0].grossAnnualWages = 75000;
  allStates(s, "single");
  const p = loadProfiles(2026).profiles.find(p => p.id === "mfj-two-children");
  assert.ok(p);
  const family = defaultUsScenario();
  family.filingUnit = structuredClone(p.filingUnit);
  family.filingUnit.adults[0].age = 40;
  family.filingUnit.adults[1].age = 38;
  allStates(family, "family");
  for (const a of family.filingUnit.adults) a.grossAnnualWages = 0;
  allStates(family, "family without wages");
  family.filingUnit.dependents = [];
  family.filingUnit.adults.forEach((a, i) => {
    a.age = i ? 68 : 70;
    a.grossAnnualWages = 0;
  });
  family.filingUnit.adults[0].annualQualifyingPension = 30000;
  allStates(family, "retired");
});

function sample(name: string, tenure: UsScenario["tenure"] = "renter") {
  const profile = loadProfiles(2026).profiles.find(p => p.id === name);
  assert.ok(profile);
  delete profile.seniorResidence;
  delete profile.caseFacts;
  return profileScenario(profile, tenure, "US-FL");
}

function read(scenario: UsScenario, state: Jurisdiction) {
  const destination = state === scenario.home ? undefined : state;
  const estimate = topicEstimate({ scenario, destination, chartMembers: [state] }, data, withheld);
  const row = estimate.states.find(r => r.jurisdiction === state);
  assert.ok(row);
  const fields = topicNames.flatMap(topic => fieldsFor(topic, scenario, viewSchema.parse({ destination }), estimate));
  return { row, fields };
}

// Each fixture names its own editor answer. Enter it through the actual
// binding, then remove it and require the original estimate to return.
function check(state: string, s: UsScenario, id: string, value: string) {
  const code = jurisdictionSchema.parse(`US-${state}`);
  const { row, fields } = read(s, code);
  const note = row.assumedAnswers.find(a => a.control === id);
  assert.ok(note, `${state} ${id} missing from ${row.assumedAnswers.map(a => a.control)}`);
  const field = fields.find(f => f.id === id);
  assert.ok(field?.set);
  assert.equal(field.label, note.label);
  assert.equal(field.entered, false);
  assert.ok(field.hint?.includes(note.note));
  field.set(value);
  const after = read(s, code);
  assert.equal(after.row.status, "complete", JSON.stringify("questions" in after.row ? after.row.questions : []));
  assert.ok(!after.row.assumedAnswers.some(a => a.control === id));
  const edited = after.fields.find(f => f.id === id);
  assert.ok(edited?.entered && edited.set);
  assert.equal(edited.entry, value);
  edited.set("");
  const reset = read(s, code);
  assert.equal(reset.row.netTax, row.netTax);
  assert.ok(reset.row.assumedAnswers.some(a => a.control === id));
}

const questions = [
  ["CA", "caSeniorHead-1", "true", "single-senior-retired", "owner"],
  ["AZ", "azSharedHome", "true", "single-senior-retired", "owner"],
  ["MD", "mdRtcEligible", "false", "single-senior-retired", "owner"],
  ["NJ", "njWorksheetH", "0", "single-senior-retired", "owner"],
  ["OR", "orRetirementHouseholdIncome", "50000", "single-senior-retired", "owner"],
  ["PA", "supplementalCityResident", "true", "single-senior-retired", "owner"],
  ["PA", "qualifyingPropertyTaxPaid", "0", "single-senior-retired", "owner"],
  ["ME", "meDisabledVeteran", "true", "single"],
  ["HI", "hiAdultPresenceMonths-1", "0", "single-eitc"],
  ["HI", "monthlyQualifyingRent", "0", "single-eitc"],
  ["HI", "hiPresenceMonths-1", "0", "hoh-one-child"],
  ["NH", "nhDp8Town", "manchester", "single-eitc", "owner"],
  ["NH", "nhDp8Assessment", "0", "single-eitc", "owner"],
  ["NH", "nhDp8Share", "0", "single-eitc", "owner"],
  ["NM", "nmPitRcIncome", "20000", "single-eitc", "owner"],
  ["NY", "nyResidenceMonths", "0", "single-eitc", "owner"],
  ["NY", "nyRealPropertyValue", "1000", "single-eitc", "owner"],
  ["OK", "okSalesResident-1", "false", "hoh-one-child", "owner"],
  ["OK", "okReceived-federal", "20000", "single-eitc"],
  ["OK", "okReceived-oklahoma", "20000", "single-eitc"],
  ["PA", "permanentlyDisabledUnableToWork", "true", "single-eitc"],
  ["VT", "vtVeteran-1", "true", "single-eitc"],
  ["WI", "wiAdditionalHomesteadIncome", "20000", "single-eitc", "owner"],
  ["WV", "wvHeptcOtherIncome", "20000", "single-eitc", "owner"],
  ["VT", "subsidy", "unsubsidized", "single-eitc"],
  ["NM", "nmCareClaim", "none", "hoh-eitc-two-children", "owner"],
  ["ME", "meStar5", "0", "hoh-child-care", "owner"],
  ["AZ", "azForm201", "100", "single-senior-retired"],
  ["AZ", "azPtcHouseholdIncome", "50000", "single-senior-retired"],
  ["MA", "maTaxableRental", "false", "single-senior-retired"],
  ["MA", "maAdditionalIncome", "50000", "single-senior-retired"],
  ["MD", "mdRtcIncome", "50000", "single-senior-retired"],
  ["CT", "ctRenterGrant", "100", "single-senior-retired"],
  ["ID", "idFoodMonths-1", "0", "single-senior-retired"],
  ["NJ", "njPropertyPayments", "100", "single-senior-retired"],
  ["PA", "householdIncomeLine13", "50000", "single-senior-retired"],
  ["PA", "qualifyingRentPaid", "0", "single-senior-retired"],
  ["PA", "landlordPaidTaxOrPilt", "false", "single-senior-retired"],
  ["RI", "riAdditionalMember", "true", "single-senior-retired"],
  ["RI", "riEligibleRent", "0", "single-senior-retired"],
  ["RI", "riAdditionalIncome", "50000", "single-senior-retired"],
  ["RI", "riPropertyClaim", "ineligible", "single-senior-retired"],
  ["MI", "miCityQualifiedPension-1", "qualified", "single-senior-retired"],
  ["ND", "ndPensionExclusions-1", "none", "single-senior-working-pension"],
  ["NE", "nePension-1", "military", "single-senior-working-pension"],
] as const;
for (const [state, id, value, profile, tenure] of questions)
  test(`${state} · entered ${id} wins`, () => check(state, sample(profile, tenure), id, value));

for (const [state, id, value, index] of [
  ["IN", "inElderly-residentMonths-1", "0", 0],
  ["IN", "inElderly-prisonDays-1", "365", 0],
  ["KS", "ksFederalEitcReceived", "20000", 0],
  ["NM", "nmPensionBasis", "20000", 0],
  ["NJ", "njSpecialExclusion", "true", 3],
  ["PA", "widowedDuringYear", "true", 4],
  ["AZ", "azTitleXvi", "true", 8],
  ["WI", "wiRentIncludesHeat", "false", 29],
  ["GA", "gaRetirementDisability-1", "true", 59],
  ["MI", "miNoMove", "true", 24],
  ["HI", "hiGestationPresence-1", "false", 122],
  ["NM", "nmPitRcRent", "0", 42],
] as const)
  test(`${state} · entered ${id} wins`, () => check(state, structuredClone(samples[index]), id, value));

for (const state of "AL AR AZ CA CT DE GA ID KS MA MD ME MI MN MS NC NM NY OR PA RI SC VA VT WI WV".split(" ")) {
  test(`${state} · an entered pension type wins`, () => {
    const id = `${state.toLowerCase()}Pension-1`;
    const s = sample("single-senior-retired");
    s.filingUnit.adults[0].annualQualifyingPension = 75000;
    if (state === "GA") s.filingUnit.adults[0].age = 45;
    check(state, s, id, "ordinary");
  });
}

for (const [state, id, answer] of [
  ["IN", "inPension-1", "ordinary"],
  ["KY", "kyExemptPension-1", "0"],
  ["LA", "laExemptPension-1", "0"],
  ["OK", "okExemptPension-1", "0"],
  ["HI", "hiExemptPension-1", "0"],
  ["OH", "ohRetirementIncome-1", "0"],
  ["NJ", "njTaxablePension-1", "0"],
] as const)
  test(`${state} · an entered pension amount or choice wins`, () => {
    const s = sample("single-senior-retired");
    s.filingUnit.adults[0].annualQualifyingPension = 75000;
    check(state, s, id, answer);
  });

for (const [state, id, value] of [
  ["NE", "nePtcQualifiedPaid", "125"],
  ["WV", "wvSctcTax", "0"],
  ["WI", "wiPropertyTaxPaid", "0"],
  ["OK", "okPropertyClaim", "excluded"],
  ["OK", "okSalesClaim", "excluded"],
  ["OK", "okOtherReceipts", "12000"],
  ["KS", "eligibleGeneralPropertyTax", "1000"],
  ["KS", "ksRefundAdvance", "0"],
  ["MI", "miHomesteadTaxableValueExcludingFarmland", "1000"],
  ["MA", "maWaterSewer", "0"],
  ["MA", "maAssessedValue", "250000"],
] as const)
  test(`${state} · personal bill and ${id} both win`, () => {
    const s = defaultUsScenario();
    s.home = jurisdictionSchema.parse(`US-${state}`);
    s.filingUnit.adults[0].age = 75;
    if (state === "WI") s.filingUnit.adults[0].annualQualifyingPension = 25000;
    s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: 3000 };
    check(state, s, id, value);
  });

test("Missouri private pensions agree with explicit allocations for both earners", () => {
  for (const index of [66, 174]) {
    const s = structuredClone(samples[index]);
    s.home = "US-MO";
    delete s.homeOverrides;
    const initial = read(s, s.home).row;
    assert.equal(initial.status, "complete");
    assert.ok(initial.assumedAnswers.some(a => a.note.includes("Missouri special pension types")));
    s.homeOverrides = {
      home: s.home,
      year: s.year,
      moPensions: Object.fromEntries(s.filingUnit.adults.map(a => [a.id, { public: 0, military: 0, railroad: 0 }])),
    };
    const actual = read(s, s.home).row;
    assert.equal(actual.netTax, initial.netTax);
    assert.ok(!actual.assumedAnswers.some(a => a.note.includes("Missouri special pension types")));
  }
});

test("Oklahoma keeps one entered receipt while assuming the other, even on a zero award", () => {
  const s = sample("single-eitc");
  s.filingUnit.okEitcReceived = { federal: 1 };
  const initial = read(s, "US-OK").row;
  assert.equal(initial.status, "complete");
  assert.ok(initial.assumedAnswers.some(a => a.control === "okReceived-oklahoma"));
  assert.ok(!initial.assumedAnswers.some(a => a.control === "okReceived-federal"));
  s.filingUnit.okEitcReceived.oklahoma = 0;
  assert.equal(read(s, "US-OK").row.netTax, initial.netTax);
  const saved = defaultUsScenario();
  saved.home = "US-OK";
  saved.seniorResidence = "launch-2026";
  saved.filingUnit.adults[0].age = 70;
  saved.homeOverrides = { year: saved.year, home: saved.home, annualPropertyBill: 0 };
  const zero = read(saved, saved.home).row;
  assert.ok(zero.assumedAnswers.some(a => a.control === "okPropertyClaim"));
  assert.ok(!zero.assumedAnswers.some(a => a.control === "annualPropertyBill"));
});

test("entered state answers still control the next question after a partial claim", () => {
  const s = defaultUsScenario();
  s.home = "US-IN";
  s.homeOverrides = { year: s.year, home: s.home, inCountyFips: "089", annualPropertyBill: 3000 };
  check("IN", s, "inLakeResidentialCreditClaimed", "false");
  const de = defaultUsScenario();
  de.home = "US-DE";
  de.tenure = "renter";
  Object.assign(de.filingUnit.adults[0], {
    age: 59,
    annualHealthPremium: 0,
    annualQualifyingPension: 10000,
    dePension: "ineligible",
  });
  check("DE", de, "deDisabled-1", "true");
  const nj = defaultUsScenario();
  nj.filingUnit.adults[0].age = 68;
  nj.filingUnit.njPropertyPayments = 1000;
  check("NJ", nj, "njTaxableRecovery", "50");
  const r = defaultUsScenario();
  r.tenure = "renter";
  r.household.monthlyQualifyingRent = 350;
  check("NY", r, "nyTaxableRental", "false");
  check("WI", r, "wiHomesteadDisabled", "true");
});

test("ordinary pensions before and during the qualifying birthday year, all 51 places", () => {
  for (const age of [55, 59, 60, 64]) {
    const s = defaultUsScenario();
    s.tenure = "renter";
    const a = s.filingUnit.adults[0];
    Object.assign(a, { age, grossAnnualWages: 15000, annualQualifyingPension: 35000 });
    allStates(s, `pension ${age}`);
    a.nyPension = "ordinary";
    check("NY", s, "nyDisabilityPay-1", "0");
    if (age === 59 || age === 60) check("NY", s, "nyAfterBirthday-1", "5000");
    if (age === 55) check("MD", s, "mdPensionDisability", "true");
  }
});

test("Oklahoma assumes full-year residence for visitors but Michigan still flags unsupported income", () => {
  const s = sample("hoh-one-child");
  s.filingUnit.adults[0].grossAnnualWages = 15000;
  s.filingUnit.miCityOtherIncome = "investment";
  const child = s.filingUnit.dependents[0];
  child.monthsInHome = 8;
  const mi = read(s, "US-MI").row;
  assert.equal(mi.status, "blank");
  assert.ok(mi.questions.some(q => q.path === "miCityOtherIncome" && q.reason));

  const ok = read(s, "US-OK").row;
  assert.equal(ok.status, "complete");
  assert.ok(ok.assumedAnswers.some(a => a.control === "okSalesResident-1" && a.effective === "Yes"));
  child.okSalesResident = true;
  assert.equal(read(s, "US-OK").row.netTax, ok.netTax);
  child.okSalesResident = false;
  // Form 538-S loses one $40 exemption at this income.
  assert.equal(read(s, "US-OK").row.netTax, ok.netTax + 40);
});

test("golden receipt and presence changes use the published dollar amounts", () => {
  for (const [state, key, change] of [
    ["US-ID", "idFoodMonths", 155],
    ["US-HI", "hiPresenceMonths", 200],
  ] as const) {
    const s = defaultUsScenario();
    s.home = state;
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 0;
    const a = s.filingUnit.adults[0];
    Object.assign(a, { age: 70, grossAnnualWages: 20000 });
    const before = read(s, state).row.netTax;
    assert.ok(before !== null);
    a[key] = 0;
    assert.equal(read(s, state).row.netTax?.toFixed(2), (before + change).toFixed(2), state);
  }
  const s = defaultUsScenario();
  s.home = "US-OK";
  s.tenure = "renter";
  s.filingUnit.adults[0].grossAnnualWages = 15000;
  const before = read(s, s.home).row.netTax;
  assert.ok(before !== null);
  s.filingUnit.okEitcReceived = { federal: 7152 };
  assert.equal(read(s, s.home).row.netTax?.toFixed(2), (before + 40).toFixed(2));
});

function retired(home: Jurisdiction, age: number, pension: number, rent = 0) {
  const s = defaultUsScenario();
  s.home = home;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: rent };
  Object.assign(s.filingUnit.adults[0], { age, annualHealthPremium: 0, annualQualifyingPension: pension });
  return s;
}

function signedState(scenario: UsScenario) {
  const { home } = topicEstimate({ scenario }, data, withheld);
  assert.equal(home.status, "available");
  assert.equal(home.tax.status, "complete");
  const amount = home.tax.lines.find(l => l.id === "state-income")?.amount;
  assert.ok(amount !== undefined);
  return amount;
}

test("MI senior assessment scales before applying the capped $1,900 credit", () => {
  const s = retired("US-MI", 66, 0);
  s.tenure = "owner";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, homeValue: 180000 };
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 3500 };
  s.filingUnit.adults[0].grossAnnualWages = 20000;
  const { row } = read(s, s.home);
  assert.equal(row.netTax?.toFixed(2), "3775.64");
  assert.equal(signedState(s), -1301);
  // The $3,500 bill at 30 mills implies $116,666.67, below the taxable-value ceiling.
  assert.ok(row.assumedAnswers.some(a => a.effective.includes("$116,667")));
  s.homeOverrides.miHomesteadTaxableValueExcludingFarmland = 180000;
  assert.equal(signedState(s), 599);
});

test("NY regular monthly pension at 60 qualifies for six payments and the $20,000 cap", () => {
  const s = retired("US-NY", 60, 48000, 1200);
  const a = s.filingUnit.adults[0];
  const { row } = read(s, s.home);
  assert.equal(row.netTax?.toFixed(2), "4745.84");
  assert.equal(signedState(s), 917);
  assert.ok(row.assumedAnswers.some(a => a.control === "nyAfterBirthday-1" && a.effective.includes("$24,000")));
  a.age = 59;
  assert.equal(signedState(s), 1997);
  a.januaryFirstBirthday = true;
  const restored = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(restored);
  assert.equal(read(restored, "US-NY").row.netTax?.toFixed(2), "4745.84");
  assert.equal(signedState(restored), 917);
  a.januaryFirstBirthday = false;
  assert.equal(signedState(s), 1997);
  a.age = 60;
  a.nyPension = "ordinary";
  a.nyAfterBirthday = 0;
  assert.equal(signedState(s), 1997);
  assert.ok(!read(s, s.home).row.assumedAnswers.some(a => a.control === "nyAfterBirthday-1"));
  delete a.nyAfterBirthday;
  a.annualQualifyingPension = 30000;
  assert.ok(read(s, s.home).row.assumedAnswers.some(a => a.effective.includes("$15,000")));
  a.januaryFirstBirthday = true;
  assert.ok(!read(s, s.home).row.assumedAnswers.some(a => a.control === "nyAfterBirthday-1"));
});

test("MS ordinary pension is excluded, taxable early payments cost $1,208", () => {
  const s = retired("US-MS", 70, 50000);
  assert.equal(signedState(s), 0);
  s.filingUnit.adults[0].msPension = "taxable";
  assert.equal(signedState(s), 1208);
});

test("OR retirement income reduces the credit to $225", () => {
  const s = retired("US-OR", 70, 20000);
  const initial = signedState(s);
  s.filingUnit.orRetirementHouseholdIncome = 22500;
  assert.equal(signedState(s) - initial, 225);
});

test("OK senior eligibility gives the $200 refund starting at 65", () => {
  const s = retired("US-OK", 65, 0);
  s.tenure = "owner";
  delete s.household.monthlyQualifyingRent;
  s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: 3000 };
  assert.equal(signedState(s), -240);
  s.filingUnit.adults[0].age = 64;
  assert.equal(signedState(s), -40);
});

test("MD ordinary pension at 55 gets no disability exclusion", () => {
  const s = retired("US-MD", 55, 30000);
  assert.equal(signedState(s), 1060);
  s.filingUnit.mdPensionDisability = true;
  assert.equal(signedState(s), 0);
});

test("MA private taxable rental gets $2,890, subsidized rental gets zero", () => {
  const s = retired("US-MA", 70, 0, 1200);
  assert.equal(signedState(s), -2890);
  s.filingUnit.maTaxableRental = false;
  assert.equal(signedState(s), 0);
  delete s.filingUnit.maTaxableRental;
  s.housingSubsidyStatus = "subsidized";
  assert.equal(signedState(s), 0);
});

test("MD subsidized lease keeps the tenant payment and both RTC-1 disclosures at home and away", () => {
  const s = retired("US-MD", 70, 15000, 900);
  s.housingSubsidyStatus = "subsidized";
  assert.equal(signedState(s), -1000);
  const md = data.jurisdictions.find(j => j.jurisdiction === "US-MD");
  assert.ok(md);
  const lease = structuredClone(s);
  lease.filingUnit.adults[0].mdPension = "ordinary";
  const filed = calculateHousehold(lease, { ...data, jurisdictions: [md] }, { requireExplicitAnswers: true });
  const first = answerVisitorGaps(lease, filed.results[0], filed.quantities, [], md);
  assert.ok(first?.[visitor]?.paths.has("mdRtcIncome"), "resolve prior income alongside the lease");
  for (const home of ["US-MD", "US-FL"] as const) {
    s.home = home;
    const { row } = read(s, "US-MD");
    for (const id of ["mdRtcIncome", "mdRtcEligible"]) assert.ok(row.assumedAnswers.some(a => a.control === id));
    assert.equal(row.netTax, -1000);
  }
  s.home = "US-MD";
  s.filingUnit.mdRtcEligible = false;
  assert.equal(signedState(s), 0);
  assert.equal(s.housingSubsidyStatus, "subsidized");
});

test("NJ gross alone, Wisconsin transport and working-age Idaho months are disclosed even without a gap", () => {
  const nj = retired("US-NJ", 70, 110000, 750);
  nj.filingUnit.adults[0].njGrossPension = 110000;
  check("NJ", nj, "njTaxablePension-1", "0");
  assert.equal(nj.filingUnit.adults[0].njGrossPension, 110000);
  const wi = retired("US-WI", 38, 0, 1000);
  Object.assign(wi.filingUnit.adults[0], { grossAnnualWages: 35000, legallyBlind: true });
  check("WI", wi, "wiBlindTransport-1", "1000");
  const id = retired("US-ID", 35, 0);
  assert.equal(signedState(id), -155);
  check("ID", id, "idFoodMonths-1", "0");
  id.filingUnit.adults[0].idFoodMonths = 0;
  assert.equal(signedState(id), 0);
});

test("benefit worksheet and no repayments are per earner and stay out of saved answers", () => {
  const s = retired("US-FL", 70, 20000, 850);
  const a = s.filingUnit.adults[0];
  read(s, s.home)
    .fields.find(f => f.id === "socialSecurityGross-1")
    ?.set?.("24000");
  const { row } = read(s, s.home);
  assert.ok(row.assumedAnswers.some(a => a.control === "socialSecurityTaxable-1" && a.effective.includes("$3,500")));
  assert.ok(
    row.assumedAnswers.some(a => a.control === "socialSecurityNontaxable-1" && a.effective.includes("$20,500")),
  );
  allStates(s, "gross alone");
  assert.equal(a.socialSecurityBenefits, undefined);
  a.unfiledSocialSecurity = { gross: 24000, nontaxable: 0 };
  const entered = read(s, s.home).row;
  assert.ok(entered.assumedAnswers.some(a => a.control === "socialSecurityTaxable-1" && a.effective.startsWith("$0 ")));
  assert.ok(!entered.assumedAnswers.some(a => a.control === "socialSecurityNontaxable-1"));
  delete a.unfiledSocialSecurity;
  a.socialSecurityBenefits = { gross: 24000, taxable: 0 };
  allStates(s, "filed zero");
  const zero = read(s, s.home).row;
  assert.ok(
    zero.assumedAnswers.some(a => a.control === "socialSecurityNontaxable-1" && a.effective.includes("$24,000")),
  );
  assert.ok(!zero.assumedAnswers.some(a => a.control === "socialSecurityTaxable-1"));
  a.socialSecurityBenefits.nontaxable = 0;
  assert.ok(!read(s, s.home).row.assumedAnswers.some(a => a.control.startsWith("socialSecurity")));
});

test("joint worksheet allocates $11,100 once and keeps a filed share", () => {
  const s = retired("US-FL", 70, 30000);
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults[0].unfiledSocialSecurity = { gross: 24000 };
  u.adults.push({ ...u.adults[0], id: "spouse", annualQualifyingPension: 0, unfiledSocialSecurity: { gross: 16000 } });
  const shares = () =>
    read(s, s.home)
      .row.assumedAnswers.filter(a => a.control.startsWith("socialSecurityTaxable"))
      .map(a => a.effective.split(" ")[0]);
  assert.deepEqual(shares(), ["$6,660", "$4,440"]);
  delete u.adults[0].unfiledSocialSecurity;
  u.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 7000 };
  assert.deepEqual(shares(), ["$4,100"]);
});

test("saved renter names ordinary pension and reloads a single amount edit without erasing deliberate choices", () => {
  const s = retired("US-FL", 70, 78000, 850);
  s.seniorResidence = "launch-2026";
  const ny = () => read(s, "US-NY");
  assert.ok(ny().row.assumedAnswers.some(a => a.control === "nyPension-1"));
  ny()
    .fields.find(f => f.id === "annualQualifyingPension-1")
    ?.set?.("81000");
  assert.equal(s.filingUnit.adults[0].annualQualifyingPension, 81000);
  const restored = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(restored);
  allStates(restored, "saved pension edit");
  ny()
    .fields.find(f => f.id === "nyPension-1")
    ?.set?.("military");
  assert.ok(!ny().row.assumedAnswers.some(a => a.control === "nyPension-1"));
  const military = ny().row.netTax;
  const ordinary = read(restored, "US-NY").row.netTax;
  assert.ok(military !== null && ordinary !== null && military < ordinary);
  ny()
    .fields.find(f => f.id === "nyPension-1")
    ?.set?.("unclassified");
  assert.ok(!ny().row.assumedAnswers.some(a => a.control === "nyPension-1"));
});

// Seeded independently of the list of states so each home sees the same people.
function* ordinaryHomes(count: number) {
  let seed = 1233;
  const rand = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  for (let i = 0; i < count; i++) {
    const s = defaultUsScenario();
    const u = s.filingUnit;
    const joint = rand(2);
    const children = rand(4);
    const income = i === 0 ? 0 : i === 1 ? 250000 : rand(i % 2 ? 250001 : 60001);
    s.tenure = i % 3 ? "renter" : "owner";
    if (s.tenure === "renter") {
      if (i % 3 === 2) s.housingSubsidyStatus = "subsidized";
      if (rand(4)) s.household.monthlyQualifyingRent = 300 + rand(2801);
    } else if (rand(2)) {
      s.household.homeValue = 75000 + rand(425001);
      if (rand(2)) s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: rand(8001) };
    }
    const first = joint ? rand(income + 1) : income;
    u.filingStatus = joint ? "married-filing-jointly" : children ? "head-of-household" : "single";
    u.adults = (joint ? [first, income - first] : [income]).map((amount, k) => {
      const age = 18 + rand(73);
      const gross = age >= 62 || !rand(5) ? rand(Math.min(40000, amount) + 1) : 0;
      const pension = age >= 55 || !rand(4) ? rand(amount - gross + 1) : 0;
      const a: UsScenario["filingUnit"]["adults"][number] = {
        ...u.adults[0],
        id: `adult-${k + 1}`,
        age,
        grossAnnualWages: amount - gross - pension,
        annualQualifyingPension: pension,
      };
      if (gross) {
        if (rand(2)) a.unfiledSocialSecurity = { gross };
        else a.socialSecurityBenefits = { gross, taxable: rand(2) ? 0 : Math.floor(gross / 2) };
      }
      return a;
    });
    u.dependents = Array.from({ length: children }, (_, k) => ({
      id: `child-${k + 1}`,
      age: rand(Math.min(17, ...u.adults.map(a => a.age - 17))),
      eligibleSsn: true,
      monthsInHome: 12,
      relationship: "child",
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
    }));
    yield s;
  }
}

test("seeded ordinary households at home across all 50 published states", () => {
  for (const scenario of ordinaryHomes(8))
    for (const home of states) {
      if (home === "US-DC") continue;
      scenario.home = home;
      if (scenario.homeOverrides) scenario.homeOverrides.home = home;
      const row = topicEstimate({ scenario }, data, withheld).states[0];
      assert.ok(Number.isFinite(row.netTax), JSON.stringify({ scenario, row }));
    }
});

test("seeded wage comparisons combine care, relatives, pensions and partly answered bills", () => {
  const homes = ["US-OR", "US-PA", "US-NY", "US-NE", "US-AR", "US-WI", "US-MA", "US-HI", "US-OH", "US-NJ"] as const;
  for (const [i, s] of [...ordinaryHomes(homes.length)].entries()) {
    s.home = homes[i];
    const u = s.filingUnit;
    const a = u.adults[0];
    if (i === 0) a.grossAnnualWages = 21640;
    if (i === 1) a.grossAnnualWages = 1_000_000_000;
    if (i === 2) Object.assign(a, { age: 59, annualQualifyingPension: 14000, nyPension: "ineligible" });
    if (i % 2) a.annualHealthPremium = 0;
    if (i % 3 === 1) s.household.annualUnreimbursedMedical = 18000;
    if (i % 3 === 2) a.unfiledSocialSecurity = { gross: 12000 };
    if (a.unfiledSocialSecurity) delete a.socialSecurityBenefits;
    if (s.tenure === "owner") s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: i % 2 ? 5000 : 0 };
    const d = {
      id: "young",
      age: 5,
      eligibleSsn: true,
      monthsInHome: 12,
      relationship: "child" as const,
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
    };
    u.dependents.push(d, {
      ...d,
      id: "parent",
      relationship: "other",
      age: 67,
      monthsInHome: 6,
      eitcQualifyingChild: false,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    });
    u.dependentCare = {
      persons: [{ personId: d.id, ageAtCare: 5, netExpenses: 12500, incapableOfSelfCare: i % 2 === 1 }],
      excludedDependentCareBenefits: i % 3 ? 7500 : undefined,
    };
    if (i === 3) {
      u.filingStatus = "married-filing-jointly";
      u.adults = [15000, 0].map((grossAnnualWages, k) => ({
        id: `adult-${k + 1}`,
        age: 40,
        eligibleSsn: true,
        grossAnnualWages,
      }));
      u.dependentCare.persons.push({ personId: "adult-2", ageAtCare: 40, netExpenses: 500, incapableOfSelfCare: true });
    }
    if (i % 2) u.neForm7203ReservedAmount = 700;
    if (i === 8) u.ohPriorLumpSumRetirementCredit = true;
    if (i === 9) a.njPensionDisability = true;
    allStates(s, `cross-topic ${i}`, homes[(i + 1) % homes.length]);
  }
});

test("WA and MT property trials use the same benefit income as the return", () => {
  for (const home of ["US-WA", "US-MT"] as const) {
    const scenario = defaultUsScenario();
    scenario.home = home;
    Object.assign(scenario.filingUnit.adults[0], {
      age: 63,
      grossAnnualWages: home === "US-WA" ? 27386 : 5000,
      annualQualifyingPension: home === "US-WA" ? 74156 : 2000,
      unfiledSocialSecurity: { gross: 17362 },
    });
    const { row } = read(scenario, home);
    assert.equal(row.status, "complete");
    assert.ok(
      row.assumedAnswers.some(a => a.label.includes("prior income for property relief")),
      home,
    );
  }
});

test("saved rentals name the example's own claim answers even on complete returns", () => {
  const s = retired("US-FL", 70, 12000);
  s.seniorResidence = "launch-2026";
  delete s.household.monthlyQualifyingRent;
  for (const [state, id] of [
    ["US-MA", "maTaxableRental"],
    ["US-PA", "landlordPaidTaxOrPilt"],
    ["US-MI", "miNoMove"],
    ["US-MI", "miCityQualifiedPension-1"],
    ["US-CT", "ctRenterGrant"],
    ["US-NM", "nmPensionBasis"],
    ["US-WI", "wiRentIncludesHeat"],
    ["US-ME", "meDisabledVeteran"],
    ["US-NJ", "njTaxableRental"],
  ] as const) {
    const { row } = read(s, state);
    assert.equal(row.status, "complete", state);
    assert.ok(
      row.assumedAnswers.some(a => a.control === id),
      id,
    );
  }
  const ut = read(s, "US-UT").row;
  assert.ok(ut.assumedAnswers.some(a => a.effective.includes("$12,000") && a.effective.includes("$30,000")));
});

test("California history follows each earner's age and West Virginia names the bill prerequisite", () => {
  const s = defaultUsScenario();
  s.home = "US-CA";
  s.filingUnit.filingStatus = "married-filing-jointly";
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.adults.push({ ...s.filingUnit.adults[0], age: 40, id: "spouse" });
  const ca = read(s, s.home).row.assumedAnswers;
  assert.ok(ca.some(a => a.control === "caSeniorHead-1"));
  assert.ok(!ca.some(a => a.control === "caSeniorHead-2"));
  s.home = "US-WV";
  s.filingUnit.filingStatus = "single";
  s.filingUnit.adults.pop();
  const wv = read(s, s.home).row.assumedAnswers.find(a => a.control === "wvSctcTax");
  assert.match(wv?.note ?? "", /enter your annual bill first/i);
});

test("WA adds back the exempt $20,400 while MT keeps only the taxable $9,600", () => {
  for (const home of ["US-WA", "US-MT"] as const) {
    const scenario = retired(home, 63, 25000);
    scenario.tenure = "owner";
    scenario.household = { homeValue: 240000 };
    scenario.filingUnit.adults[0].unfiledSocialSecurity = { gross: 30000 };
    const result = topicEstimate({ scenario }, data, withheld).home;
    assert.equal(result.status, "available");
    const income = result.assumedAnswers.find(a => a.label.endsWith("prior income for property relief"));
    assert.equal(
      income?.effective,
      home === "US-WA"
        ? "$55,000 from current taxable wages, pensions and net benefits"
        : "$34,600 from current taxable wages, pensions and taxable benefits",
    );
    assert.ok(!("visitorPropertyIncome" in result.inputs));
  }
});

function couple(pension: number, first: number, second: number) {
  const s = retired("US-FL", 70, pension);
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults[0].unfiledSocialSecurity = { gross: first };
  u.adults.push({
    ...u.adults[0],
    id: "spouse",
    age: 71,
    annualQualifyingPension: 0,
    unfiledSocialSecurity: { gross: second },
  });
  return s;
}

test("the joint worksheet reserves the constrained share in either order, including the rounded cap", () => {
  for (const [pension, first, second, exempt, shares, total] of [
    [40000, 22000, 22000, 20000, [19300, 2000], 1383],
    [40000, 22000, 22000, 0, [0, 21300], 1383],
    [80000, 27624, 8292, 1244, [23481, 7048], 7067],
  ] as const) {
    const s = couple(pension, first, second);
    s.filingUnit.adults[1].unfiledSocialSecurity = { gross: second, nontaxable: exempt };
    for (const reverse of [false, true]) {
      if (reverse) s.filingUnit.adults.reverse();
      const copy = structuredClone(s);
      visitorBenefits(copy, data.federal, true);
      assert.deepEqual(
        copy.filingUnit.adults.map(a => a.socialSecurityBenefits?.taxable),
        reverse ? [...shares].reverse() : shares,
      );
      assert.equal(read(s, s.home).row.netTax, total);
      allStates(s, "joint benefits");
    }
  }
});

test("a rounded dollar clipped to cents still obeys the exact joint benefit cap", () => {
  const s = couple(80000, 0.49, 0.5);
  for (const reverse of [false, true]) {
    if (reverse) s.filingUnit.adults.reverse();
    const copy = structuredClone(s);
    visitorBenefits(copy, data.federal, true);
    assert.equal(
      copy.filingUnit.adults.reduce((sum, a) => sum + Math.round((a.socialSecurityBenefits?.taxable ?? 0) * 100), 0),
      84,
    );
    assert.equal(read(s, s.home).row.status, "complete");
  }
});

test("500 couples keep the joint taxable total and entered amounts in both orders", () => {
  let seed = 0x122703;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 4294967296);
  };
  for (let i = 0; i < 500; i++) {
    const first = 1 + random(40000),
      second = 1 + random(40000),
      pension = random(100001);
    const gross = first + second;
    // Pub 915 worksheet in half dollars. Round line 19 only.
    const excess = Math.max(0, 2 * pension + gross - 64000);
    const taxable = Math.floor(
      (Math.min(170 * gross, 50 * Math.min(excess, 24000, 2 * gross) + 85 * Math.max(0, excess - 24000)) + 100) / 200,
    );
    const s = couple(pension, first, second);
    const lower = Math.max(0, taxable - first);
    const share = lower + random(Math.min(second, taxable) - lower + 1);
    const spouse = s.filingUnit.adults[1];
    const nontaxable = second - share;
    if (i % 4 === 1) {
      delete spouse.unfiledSocialSecurity;
      spouse.socialSecurityBenefits = { gross: second, taxable: share };
    } else if (i % 4 !== 0) {
      spouse.unfiledSocialSecurity = { gross: second, nontaxable };
      if (i % 4 === 3)
        s.filingUnit.adults[0].unfiledSocialSecurity = { gross: first, nontaxable: first - (taxable - share) };
    }
    const amounts = () => {
      const copy = structuredClone(s);
      visitorBenefits(copy, data.federal, true);
      const cents = copy.filingUnit.adults.map(a => {
        const b = a.socialSecurityBenefits;
        assert.ok(b && b.nontaxable !== undefined);
        assert.equal(Math.round((b.taxable + b.nontaxable) * 100), b.gross * 100);
        if (a.id === "spouse" && i % 4) assert.equal(b.taxable, share);
        return Math.round(b.taxable * 100);
      });
      assert.equal(cents[0] + cents[1], taxable * 100, `case ${i}`);
      return cents;
    };
    const expected = amounts();
    s.filingUnit.adults.reverse();
    assert.deepEqual(amounts(), expected.reverse());
  }
});

function family(home: Jurisdiction, wages: number, age: number, spouse?: number) {
  const s = retired(home, 35, 0, 850);
  const u = s.filingUnit;
  u.adults[0].grossAnnualWages = wages;
  u.filingStatus = spouse === undefined ? "head-of-household" : "married-filing-jointly";
  if (spouse !== undefined) u.adults.push({ ...u.adults[0], id: "spouse", age: 33, grossAnnualWages: spouse });
  const child = sample("hoh-one-child").filingUnit.dependents[0];
  u.dependents = [{ ...child, age }];
  u.dependentCare = { persons: [{ personId: child.id, ageAtCare: age, netExpenses: 5000 }] };
  return s;
}

function careTotal(s: UsScenario, label: string) {
  const before = structuredClone(s);
  const home = read(s, s.home).row;
  const away = read({ ...s, home: "US-FL" }, s.home).row;
  for (const row of [home, away]) {
    assert.equal(row.status, "complete");
    assert.ok(
      row.assumedAnswers.some(a => a.label.includes(label)),
      label,
    );
  }
  assert.deepEqual(s, before);
  assert.ok(home.netTax !== null);
  return home.netTax;
}

test("NY weights IT-216 only for assumed residence and honors both explicit choices", () => {
  const s = family("US-NY", 25000, 2);
  const weighted = careTotal(s, "NYC child care residency");
  s.filingUnit.nycCareResidence = "nonresident";
  const outside = read(s, s.home).row.netTax;
  assert.ok(outside !== null);
  assert.equal((outside - weighted).toFixed(2), ((1181 * 8584629) / 20002427).toFixed(2));
  s.filingUnit.nycCareResidence = "full-year";
  const full = read(s, s.home).row;
  assert.equal(full.netTax, outside - 1181);
  assert.ok(!full.assumedAnswers.some(a => a.label.includes("NYC child care")));
});

test("Arkansas care without certification and Oregon January age yield to entered facts", () => {
  const ar = family("US-AR", 11000, 2);
  const regular = careTotal(ar, "Arkansas certified care");
  ar.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 0 } };
  assert.equal(read(ar, ar.home).row.netTax, regular - 210);
  const or = family("US-OR", 35000, 3);
  const januaryTwo = careTotal(or, "January 1 age");
  or.filingUnit.dependents[0].januaryFirstBirthday = true;
  assert.equal(read(or, or.home).row.netTax?.toFixed(2), (januaryTwo + 100).toFixed(2));
  const care = or.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].orAgeOnJanuary1 = 2;
  assert.equal(read(or, or.home).row.netTax, januaryTwo);
});

test("Maryland assigns care to the higher earner in either order", () => {
  const s = family("US-MD", 50000, 5, 4000);
  const md = data.jurisdictions.find(j => j.jurisdiction === s.home);
  assert.ok(md);
  for (const reverse of [false, true]) {
    if (reverse) s.filingUnit.adults.reverse();
    careTotal(s, "Maryland care expense allocation");
    const { incomeTax }: HouseholdJurisdictionResult = calculateHousehold(
      s,
      { ...data, jurisdictions: [md] },
      { typicalSeniorHomes: [s.home] },
    ).results[0];
    assert.equal(incomeTax.status, "complete");
    const lines: Readonly<Record<string, number>> = incomeTax.value.stateReturn.bases[0].returnLines;
    assert.equal(lines.dependentCareSubtraction, 3000);
    assert.equal(lines.twoIncomeSubtraction, 1200);
  }
});

test("Maine visitor prices regular care directly, preserving a Star 5 statement", () => {
  const s = family("US-ME", 11375, 11, 37508);
  s.household.monthlyQualifyingRent = 650;
  const u = s.filingUnit;
  u.adults[0].age = 51;
  u.adults[1].age = 52;
  u.dependents = [11, 5, 2, 0].map((age, i) => ({ ...u.dependents[0], id: `child-${i}`, age }));
  u.dependentCare = {
    persons: [7623, 3543].map((netExpenses, i) => ({
      personId: u.dependents[i].id,
      ageAtCare: u.dependents[i].age,
      netExpenses,
    })),
  };
  // The slow case leaves premiums, miles and spending unanswered. Explicit
  // zeros change the federal liability and can make a split search stop early.
  const blank = structuredClone(s);
  blank.household = { monthlyQualifyingRent: 650 };
  for (const adult of blank.filingUnit.adults) {
    delete adult.annualHealthPremium;
    delete adult.annualQualifyingPension;
  }
  const start = performance.now();
  const estimate = topicEstimate({ scenario: blank }, data, withheld);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 150, `Maine took ${elapsed} ms`);
  assert.ok(Number.isFinite(estimate.states[0].netTax));
  blank.filingUnit.meCareProviderExpenses = { regular: 11166, star5: 0 };
  assert.equal(read(blank, blank.home).row.netTax, estimate.states[0].netTax);
  const regular = careTotal(s, "Maine Star 5");
  u.meCareProviderExpenses = { regular: 11166, star5: 0 };
  assert.equal(read(s, s.home).row.netTax, regular);
  u.meCareProviderExpenses = { regular: 0, star5: 11166 };
  assert.equal(read(s, s.home).row.netTax, regular - 417);
  delete u.meCareProviderExpenses;
  u.dependentCare.persons[0].netExpenses = 50;
  u.dependentCare.persons.pop();
  assert.equal(topicEstimate({ scenario: s }, data, withheld).meCare, undefined);
});
