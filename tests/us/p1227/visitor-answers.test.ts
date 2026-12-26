import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";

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

function allStates(scenario: UsScenario, id: string) {
  const before = usScenarioHash(scenario);
  const estimate = topicEstimate({ scenario, chartMembers: states }, data, withheld);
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

test("known unsupported income and incomplete residence are not answered by a guess", () => {
  const s = sample("hoh-one-child");
  s.filingUnit.adults[0].grossAnnualWages = 15000;
  s.filingUnit.miCityOtherIncome = "investment";
  s.filingUnit.dependents[0].monthsInHome = 8;
  for (const [state, path] of [
    ["US-OK", "okSalesResident"],
    ["US-MI", "miCityOtherIncome"],
  ] as const) {
    const row = read(s, state).row;
    assert.equal(row.status, "blank");
    assert.ok(row.questions.some(q => q.path === path && q.reason));
  }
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
