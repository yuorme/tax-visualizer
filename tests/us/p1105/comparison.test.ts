import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import {
  changeHome,
  comparisonBills,
  nmCounties,
  parseScenario,
  type UsScenario,
} from "../../../src/us/contracts/household.ts";
import { type CoverageGap, type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear, regions } from "../../../src/us/data/load.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, loadStatus } from "../../../src/us/publication/load.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type TopicView, viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);
const { profiles } = loadProfiles(2026);
const bill = "nmComparisonPropertyBill";

function household(profile: (typeof profiles)[number], tenure: UsScenario["tenure"], home: Jurisdiction) {
  const s = changeHome(defaultUsScenario(), home);
  s.tenure = tenure;
  const { filingStatus, adults, dependents, dependentCare } = profile.filingUnit;
  // Retain the shared filing inputs only. Destination answers must come from visible controls.
  s.filingUnit = {
    ...s.filingUnit,
    filingStatus,
    adults: adults.map(
      ({
        id,
        age,
        eligibleSsn,
        grossAnnualWages,
        annualHealthPremium,
        annualQualifyingPension,
        socialSecurityBenefits,
      }) => ({
        id,
        age,
        eligibleSsn,
        grossAnnualWages,
        annualHealthPremium,
        annualQualifyingPension,
        socialSecurityBenefits,
      }),
    ),
    dependents: dependents.map(({ dcChildCare: _dc, ...child }) => child),
    ...(dependentCare && { dependentCare: structuredClone(dependentCare) }),
  };
  s.household = { ...profile.household, ...(tenure === "owner" && profile.ownerHousehold) };
  return s;
}

function answer(s: UsScenario, view: TopicView, answers: Record<string, string>, estimate?: TopicEstimate) {
  for (const topic of ["Retirement", "Home", "Household", "Dependent care"] as const) {
    const edits = new Map<string, string>();
    for (const { id, choices, set, entered } of fieldsFor(topic, s, view, estimate)) {
      const value = answers[id];
      if (!set || entered || value === undefined) continue;
      if (choices)
        assert.ok(
          choices.some(([v]) => v === value),
          id,
        );
      edits.set(id, value);
    }
    if (edits.size)
      applyTopicPending(topic, s, view, edits, false, estimate?.federalLimits, estimate?.meCare, estimate?.nhDp8);
  }
}

const nmAnswers = {
  "nmCoveredQuarters-1": "4",
  "nmCoveredQuarters-2": "4",
  "nmPension-1": "ordinary",
  "nmPension-2": "ordinary",
  nmPitRcIncome: "0",
  nmPensionBasis: "0",
  nmCareClaim: "none",
};

// PIT-RC Table 3 and lines 17c/18c. See docs/verification/2026/us/p1105.md.
for (const home of ["US-NJ", "US-NM"] as const)
  for (const senior of [false, true]) {
    test(`NM owner bill preserves county relief from ${home} at ${senior ? 65 : 30}`, () => {
      const profile = profiles.find(p => p.id === "single-eitc");
      assert.ok(profile);
      const s = household(profile, "owner", home);
      const local = home === "US-NM";
      const view = viewSchema.parse(local ? {} : { destination: "US-NM" });
      const edit = (id: string, value: string) => applyTopicPending("Home", s, view, new Map([[id, value]]));
      if (senior) {
        Object.assign(s.filingUnit.adults[0], { age: 65, grossAnnualWages: 0 });
        s.household = { annualTaxableSpending: 0, annualMiles: 0 };
        edit("nmPensionBasis", "0");
      }
      edit("nmPitRcIncome", "0");
      edit(local ? "annualPropertyBill" : bill, "1600");
      // $13,328 × the payroll rate, plus the other ledger lines in the worksheet.
      // At zero income the senior also gets line 14 and the separate line 17c cap.
      const beforeCounty = senior ? 1600 - 384 - 250 : local ? 2690.7472 : 2514.5468;
      const award = Math.min(350, 1600 * (senior ? 0.75 : 0.6));
      for (const county of [...nmCounties, true, false, ""]) {
        if (typeof county === "boolean") s.filingUnit.nmRebateCounty = county;
        else edit("nmRebateCounty", county);
        const scenario = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
        assert.ok(scenario);
        assert.equal(scenario.filingUnit.nmRebateCounty, county === "" ? undefined : county);
        const estimate = topicEstimate({ scenario, destination: view.destination }, data);
        const nm = local ? estimate.home : estimate.destination;
        assert.equal(nm.status, "available");
        const eligible =
          county === true || ["Bernalillo", "Doña Ana", "Los Alamos", "Santa Fe"].includes(String(county));
        const rebate = county === "" ? award * (1073006 / 2125498) : eligible ? award : 0;
        assert.equal(nm.tax.netYearlyTax?.toFixed(2), (beforeCounty - rebate).toFixed(2), String(county));
        assert.ok(fieldsFor("Home", scenario, view, estimate).some(f => f.id === "nmRebateCounty"));
      }
    });
  }

for (const home of ["US-NJ", "US-TX"] as const) {
  test(`New Mexico completes all 30 comparisons from ${home} without a launch residence`, () => {
    const view = viewSchema.parse({ destination: "US-NM" });
    let complete = 0;
    let bills = 0;
    for (const profile of profiles)
      for (const tenure of profile.tenures) {
        const s = household(profile, tenure, home);
        const estimate = () => topicEstimate({ scenario: s, destination: view.destination }, data);
        const label = `${profile.id}/${tenure}`;
        answer(s, view, nmAnswers);
        if (tenure === "owner" && profile.id.includes("senior")) {
          answer(s, view, { annualPropertyBill: "6500" });
          const before = estimate();
          assert.equal(before.destination.status, "available");
          assert.equal(before.destination.tax.netYearlyTax, null, label);
          assert.ok(fieldsFor("Home", s, view, before).find(f => f.id === bill)?.alwaysEditable);
          answer(s, view, { [bill]: "1600" });
          const first = estimate();
          assert.equal(first.home.status, "available");
          assert.equal(before.home.status, "available");
          assert.deepEqual(first.home.tax, before.home.tax);
          assert.equal(first.destination.status, "available");
          assert.equal(first.destination.inputs.propertyReliefAlreadyIncluded, true);
          assert.ok(first.destination.tax.netYearlyTax !== null, label);
          // All four take the standard deduction and are above the PIT-RC rebate limits.
          // Only the NM property charge changes.
          applyTopicPending("Home", s, view, new Map([[bill, "1850.25"]]));
          const second = estimate();
          assert.equal(second.home.status, "available");
          assert.deepEqual(second.home.tax, before.home.tax);
          assert.equal(second.destination.status, "available");
          assert.ok(second.destination.tax.netYearlyTax !== null);
          assert.equal(
            (second.destination.tax.netYearlyTax - first.destination.tax.netYearlyTax).toFixed(2),
            "250.25",
            label,
          );
          bills++;
        }
        const { destination } = estimate();
        assert.equal(destination.status, "available");
        assert.equal(destination.tax.status, "complete", label);
        assert.equal(s.seniorResidence, undefined);
        complete++;
      }
    assert.equal(complete, 30);
    assert.equal(bills, 4);
  });
}

test("West chart keeps the saved county through zero and positive NM bills at the Table 3 limit", () => {
  const s = changeHome(defaultUsScenario(), "US-NJ");
  Object.assign(s.filingUnit.adults[0], { age: 64, grossAnnualWages: 24000, annualHealthPremium: 0 });
  const view = viewSchema.parse({ region: "west" });
  const edit = (id: string, value: string) => applyTopicPending("Home", s, view, new Map([[id, value]]));
  const total = (visible: boolean) => {
    const estimate = topicEstimate({ scenario: s, chartMembers: ["US-NM"] }, data);
    const amount = estimate.chart[0].total;
    assert.ok(amount !== null);
    assert.equal(estimate.showNmRebateCounty, visible);
    return amount;
  };
  edit("nmPitRcIncome", "0");
  edit("nmRebateCounty", "Santa Fe");
  edit(bill, "0");
  const zero = total(false);
  edit(bill, "90");
  // At $24,000 round $90 × 35% = $31.50 to $32 before weighting.
  assert.equal((total(true) - zero).toFixed(2), "58.00");
  edit("nmRebateCounty", "");
  assert.equal((total(true) - zero).toFixed(2), "73.85");
  edit("nmPitRcIncome", "1");
  assert.equal((total(false) - zero).toFixed(2), "90.00");
});

test("the West chart offers NM questions even without a destination", () => {
  const view = viewSchema.parse({ region: "west" });
  for (const profile of profiles)
    for (const tenure of profile.tenures) {
      const s = household(profile, tenure, "US-TX");
      const answers: Record<string, string> = { ...nmAnswers };
      if (profile.id.includes("senior")) answers[bill] = "1600";
      answer(s, view, answers);
      const { chart } = topicEstimate({ scenario: s, chartMembers: ["US-NM"] }, data);
      assert.ok(chart[0].total !== null, `${profile.id}/${tenure}`);
    }
});

test("a saved NM bill belongs only to its comparison and is discarded on moving or renting", () => {
  const s = changeHome(defaultUsScenario(), "US-TX");
  const view = viewSchema.parse({ region: "west", destination: "US-PA" });
  const edit = (value: string) => applyTopicPending("Home", s, view, new Map([[bill, value]]));
  s.filingUnit.adults[0].grossAnnualWages = 100000;
  answer(s, view, { annualPropertyBill: "6500", paComparisonPropertyBill: "4000", [bill]: "0" });
  applyTopicPending("Home", s, view, new Map([["relief", "false"]]));
  const price = () => topicEstimate({ scenario: s, destination: "US-PA", chartMembers: ["US-NM"] }, data);
  const zero = price();
  assert.ok(zero.chart[0].total !== null);
  edit("1600.25");
  const paid = price();
  assert.ok(paid.chart[0].total !== null);
  assert.equal((paid.chart[0].total - zero.chart[0].total).toFixed(2), "1600.25");
  assert.deepEqual(paid.home, zero.home);
  assert.deepEqual(paid.destination, zero.destination);
  const saved = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.deepEqual(saved, s);
  const moved = changeHome(s, "US-NM");
  assert.equal(moved[bill], undefined);
  assert.equal(moved.paComparisonPropertyBill, 4000);
  assert.equal(moved.homeOverrides, undefined);
  assert.throws(() => parseScenario({ ...moved, [bill]: 0 }), /New Mexico comparison bill/);
  assert.throws(
    () => parseScenario({ ...defaultUsScenario(), tenure: "renter", [bill]: 0 }),
    /New Mexico comparison bill/,
  );
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["tenure", "renter"],
      [bill, "invalid"],
    ]),
  );
  assert.equal(s[bill], undefined);
  assert.equal(s.paComparisonPropertyBill, undefined);
  assert.ok(!fieldsFor("Home", s, view).some(f => f.id === bill));
});

// Ordinary private pensions, no disability or prior lump-sum claims, full-year work and rental.
function answersFor(s: UsScenario, state: Jurisdiction) {
  const a: Record<string, string> = {
    ...(s.tenure === "renter" && { subsidy: "unsubsidized", monthlyQualifyingRent: "1500" }),
    ...(s.tenure === "renter" && { caRenterEligible: "true" }),
    ctRenterGrant: "0",
    meDisabledVeteran: "false",
    meStar5: "0",
    mdRtcEligible: "false",
    mdRtcIncome: "60000",
    maTaxableRental: "true",
    maAdditionalIncome: "0",
    maAssessedValue: "300000",
    maWaterSewer: "0",
    mnRenterDisabled: "false",
    neReservation: "0",
    nhDp8Assessment: "487100",
    nhDp8Share: "100",
    nhDp8Town: "manchester",
    njPropertyPayments: "0",
    njTaxableRental: "true",
    nyResidenceMonths: "12",
    nyRealPropertyValue: "300000",
    nyTaxableRental: "true",
    ohPriorLumpSumRetirementCredit: "false",
    ohPriorLumpSumDistributionCredit: "false",
    okSalesClaim: "ordinary",
    okOtherReceipts: "0",
    "okReceived-federal": "0",
    "okReceived-oklahoma": "0",
    permanentlyDisabledUnableToWork: "false",
    widowedDuringYear: "false",
    landlordPaidTaxOrPilt: "true",
    supplementalCityResident: "false",
    qualifyingRentPaid: "18000",
    riPropertyClaim: "eligible",
    riAdditionalIncome: "0",
    riAdditionalMember: "false",
    riEligibleRent: "18000",
    wiAdditionalHomesteadIncome: "0",
    wiHomesteadDisabled: "false",
    wiRentIncludesHeat: "false",
    wvHeptcOtherIncome: "0",
    azSharedHome: "false",
    azTitleXvi: "false",
    azForm201: "18000",
    ...nmAnswers,
  };
  const adults = s.filingUnit.adults;
  const income = adults.reduce((n, w) => n + w.grossAnnualWages + (w.annualQualifyingPension ?? 0), 0);
  a.azPtcHouseholdIncome = String(income);
  a.householdIncomeLine13 = String(income + adults.reduce((n, w) => n + (w.socialSecurityBenefits?.gross ?? 0) / 2, 0));
  for (const [i, w] of adults.entries()) {
    const n = i + 1;
    for (const key of ["caSeniorHead", "hiDisability", "orSevereDisability", "vtVeteran", "wvDisabled"])
      a[`${key}-${n}`] = "false";
    a[`wvSurvivor-${n}`] = "none";
    a[`hiAdultPresenceMonths-${n}`] = "12";
    a[`orWbfHours-${n}`] = "2080";
    a[`vaDisabilityIncome-${n}`] = "0";
    if (!w.annualQualifyingPension) continue;
    a[`${state.slice(3).toLowerCase()}Pension-${n}`] = "ordinary";
    for (const key of [
      "hiExemptPension",
      "kyExemptPension",
      "laExemptPension",
      "okExemptPension",
      "dcSurvivor",
      "paTaxablePension",
    ])
      a[`${key}-${n}`] = "0";
    a[`miCityQualifiedPension-${n}`] = "qualified";
    a[`ndPensionExclusions-${n}`] = "none";
    a[`njTaxablePension-${n}`] = String(w.annualQualifyingPension);
    a[`njGrossPension-${n}`] = String(w.annualQualifyingPension);
    a[`ohRetirementIncome-${n}`] = String(w.annualQualifyingPension);
  }
  for (let n = 1; n <= adults.length + s.filingUnit.dependents.length; n++) {
    a[`idFoodMonths-${n}`] = "12";
    a[`hiPresenceMonths-${n}`] = "12";
  }
  const comparison = comparisonBills.find(b => b.state === state);
  if (comparison && adults.some(w => w.socialSecurityBenefits)) a[comparison.key] = "1600";
  return a;
}

// Keep withheld exceptions separate from the published cases in #1108.
const seniors = ["single-senior-retired", "mfj-senior-retired", "single-senior-working-pension", "mfj-senior-working"];
const seniorOwners = seniors.map(id => `${id}/owner`);

test("senior owners can complete the new bill comparisons from the regional chart alone", () => {
  const failures: string[] = [];
  let count = 0;
  for (const code of ["AL", "AR", "CA", "DE", "FL", "GA", "ID", "KY", "MS", "NC", "SC", "TX", "VA", "WA"] as const) {
    const state = `US-${code}` as const;
    const region = Object.entries(regions).find(([, codes]) => codes.some(code => code === state))?.[0];
    const view = viewSchema.parse({ region });
    for (const profile of profiles.filter(p => seniors.includes(p.id))) {
      const s = household(profile, "owner", "US-NV");
      const key = `${code.toLowerCase()}ComparisonPropertyBill`;
      assert.ok(
        fieldsFor("Home", s, view).some(f => f.id === key && f.alwaysEditable),
        key,
      );
      answer(s, view, answersFor(s, state));
      count++;
      const { chart } = topicEstimate({ scenario: s, chartMembers: [state] }, data);
      if (chart[0].total === null) failures.push(`${state} ${profile.id}`);
    }
  }
  assert.equal(count, 56);
  assert.deepEqual(failures, []);
});

test("West chart offers California renter eligibility and both Idaho railroad amounts", () => {
  const view = viewSchema.parse({ region: "west" });
  for (const id of ["mfj-two-children", "mfj-child-care", "mfj-senior-working"]) {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile);
    const s = household(profile, "renter", "US-NV");
    answer(s, view, answersFor(s, "US-CA"));
    assert.equal(s.filingUnit.caRenterEligible, true);
    assert.notEqual(topicEstimate({ scenario: s, chartMembers: ["US-CA"] }, data).chart[0].total, null, id);
  }
  const s = changeHome(defaultUsScenario(), "US-NV");
  Object.assign(s.filingUnit.adults[0], { age: 70, annualQualifyingPension: 16000 });
  answer(s, view, { "idPension-1": "railroad", "idFoodMonths-1": "12", idComparisonPropertyBill: "3100" });
  answer(s, view, { "idRailroadNet-1": "16000", "idRailroadDisabilityWages-1": "0" });
  assert.equal(s.filingUnit.adults[0].idRailroadNet, 16000);
  assert.equal(s.filingUnit.adults[0].idRailroadDisabilityWages, 0);
  assert.notEqual(topicEstimate({ scenario: s, chartMembers: ["US-ID"] }, data).chart[0].total, null);
});

test("browsing the Northeast leaves a stale Maine care split alone until Maine is selected", () => {
  const profile = profiles.find(p => p.id === "mfj-child-care");
  assert.ok(profile);
  const scenario = profileScenario(profile, "owner", "US-NV", "US-ME");
  const unit = scenario.filingUnit;
  assert.ok(unit.dependentCare);
  // As in p1052, the first child is no longer a newborn and only the second bill qualifies.
  Object.assign(unit.dependents[0], { age: 1, monthsInHome: 4 });
  unit.dependentCare.persons[0].ageAtCare = 0;
  unit.dependentCare.persons[1].netExpenses = 100;
  unit.meCareProviderExpenses = { regular: 4100, star5: 3000 };
  const request = { scenario, chartMembers: regions.northeast };
  assert.equal(topicEstimate(request, data).clearStaleMeCare, false);
  assert.equal(topicEstimate({ ...request, destination: "US-ME" }, data).clearStaleMeCare, true);
  assert.deepEqual(unit.meCareProviderExpenses, { regular: 4100, star5: 3000 });
});

test("return-credit states complete every regional case with a personal bill for each owner", () => {
  let count = 0;
  for (const code of ["IL", "MA", "ME", "RI"] as const) {
    const state = `US-${code}` as const;
    const view = viewSchema.parse({ region: code === "IL" ? "midwest" : "northeast" });
    for (const profile of profiles)
      for (const tenure of profile.tenures) {
        const s = household(profile, tenure, "US-NV");
        const key = `${code.toLowerCase()}ComparisonPropertyBill`;
        const answers = { ...answersFor(s, state), [key]: "1600" };
        const estimate = () => topicEstimate({ scenario: s, chartMembers: [state] }, data);
        answer(s, view, answers, estimate());
        if (tenure === "owner") {
          const fields = fieldsFor("Home", s, view);
          assert.ok(fields.find(f => f.id === key)?.entered, key);
          if (code === "RI") assert.equal(s.filingUnit.riPropertyClaim, "eligible");
          if (code === "ME") assert.equal(s.filingUnit.meDisabledVeteran, false);
          if (code === "MA" && seniors.includes(profile.id)) assert.equal(s.filingUnit.maWaterSewer, 0);
        }
        assert.notEqual(estimate().chart[0].total, null, `${code} ${profile.id}/${tenure}`);
        count++;
      }
  }
  assert.equal(count, 120);
});

const withheld = [
  {
    state: "US-DC",
    issue: 916,
    path: "dcChildCare",
    cases: ["hoh-child-care/owner", "hoh-child-care/renter", "mfj-child-care/owner", "mfj-child-care/renter"],
  },
  {
    state: "US-DC",
    issue: 916,
    path: "dcScheduleH.rentShare",
    cases: ["mfj-eitc-two-children/renter", "mfj-senior-retired/renter"],
  },
  { state: "US-DC", issue: 794, path: "annualPropertyBill", cases: seniorOwners },
  { state: "US-OH", issue: 696, path: "annualPropertyBill", cases: seniorOwners },
  { state: "US-OR", issue: 696, path: "annualPropertyBill", cases: seniorOwners },
  { state: "US-WI", issue: 794, path: "annualPropertyBill", cases: seniorOwners },
] as const;

// #1108. Keep the profile IDs and jurisdictions explicit so new launch cases cannot inherit a gap.
const eitc = ["single-eitc", "hoh-eitc-two-children", "mfj-eitc-two-children"];
const workingAge = [
  ...eitc,
  "single",
  "single-high-itemizing",
  "hoh-one-child",
  "hoh-child-care",
  "mfj-no-children",
  "mfj-two-children",
  "mfj-child-care",
  "mfj-high-itemizing",
];
const bothTenures = (ids: string[]) => ids.flatMap(id => [`${id}/owner`, `${id}/renter`]);
const workingOwners = workingAge.map(id => `${id}/owner`);
const seniorRenters = seniors.map(id => `${id}/renter`);
const exceptSeniorOwners = [...bothTenures(workingAge), ...seniorRenters];
const iowaSurtax = [
  "county-income: Iowa surtax requires IA 1040 line 18",
  "city-income: Iowa surtax requires IA 1040 line 18",
];
const publishedKnownGaps = [
  {
    states: [
      "US-AK",
      "US-AZ",
      "US-CO",
      "US-CT",
      "US-HI",
      "US-LA",
      "US-MD",
      "US-MI",
      "US-MN",
      "US-MO",
      "US-MT",
      "US-NH",
      "US-NJ",
      "US-NY",
      "US-SD",
      "US-TN",
      "US-UT",
      "US-VT",
      "US-WV",
      "US-WY",
    ],
    cases: seniorOwners,
    inputs: ["annualPropertyBill"],
  },
  { states: ["US-AK"], cases: seniorRenters, inputs: ["akSeniorSalesTax"] },
  { states: ["US-CO"], cases: bothTenures(eitc), inputs: ["coDisabilityAssistance"] },
  {
    states: ["US-CO"],
    cases: ["single-senior-retired/renter", "mfj-senior-retired/renter", "mfj-senior-working/renter"],
    inputs: ["coPropertyRentHeat"],
  },
  {
    states: ["US-CO"],
    cases: ["single-senior-working-pension/renter"],
    inputs: ["coPropertyRentHeat", "annualQualifyingPension"],
  },
  { states: ["US-HI"], cases: workingOwners, inputs: ["annualPropertyBill"] },
  { states: ["US-IA"], cases: seniorOwners, inputs: ["annualPropertyBill", ...iowaSurtax] },
  { states: ["US-IA"], cases: exceptSeniorOwners, inputs: ["iaRentReceipts", ...iowaSurtax] },
  { states: ["US-IN"], cases: seniorOwners, inputs: ["annualPropertyBill", "county-income: housingPayment"] },
  {
    states: ["US-KS"],
    cases: ["single-senior-retired/owner", "mfj-senior-retired/owner", "mfj-senior-working/owner"],
    inputs: ["ksHomestead.svrBaseYear"],
  },
  { states: ["US-LA"], cases: bothTenures(["mfj-child-care"]), inputs: ["laCertifiedCareStars"] },
  { states: ["US-MO"], cases: bothTenures([...eitc, "hoh-child-care"]), inputs: ["moPtcEligible"] },
  { states: ["US-MO"], cases: ["single-senior-working-pension/renter"], inputs: ["moPensions"] },
  { states: ["US-MT"], cases: ["single-senior-retired/renter"], inputs: ["mtRefundsReceived"] },
  { states: ["US-MT"], cases: ["single-senior-working-pension/renter"], inputs: ["annualQualifyingPension"] },
  { states: ["US-NE"], cases: workingOwners, inputs: ["nePtcQualifiedPaid"] },
  { states: ["US-NE"], cases: seniorOwners, inputs: ["annualPropertyBill", "nePtcQualifiedPaid"] },
  { states: ["US-SD"], cases: seniorRenters, inputs: ["sdSeniorSalesTaxRefund"] },
  { states: ["US-UT"], cases: exceptSeniorOwners, inputs: ["utRenterRefund"] },
] satisfies { states: Jurisdiction[]; cases: string[]; inputs: string[] }[];

// The election line joins "path: reason" entries. A property or county line may
// repeat the same reason. Keep every independent input, including nested paths.
function missingInputs(gaps: CoverageGap[]) {
  const election = gaps.filter(g => g.path === "income-election").flatMap(g => g.reason.split("; "));
  const inputs = election.map(entry => {
    const parts = entry.split(": ");
    assert.ok(parts.length > 1, entry);
    return parts[0] === "county-income" ? parts.slice(0, 2).join(": ") : parts[0];
  });
  for (const { path, reason } of gaps) {
    if (path === "income-election") continue;
    const field = path === "property" ? "annualPropertyBill" : path;
    const entry = `${field}: ${reason}`;
    if (!election.includes(entry)) inputs.push(entry);
  }
  return inputs.sort();
}

test("launch comparison gaps match the published and withheld lists exactly", () => {
  const status = loadStatus(2026).jurisdictions;
  // Wave 7 publishes both states with no comparison exceptions.
  for (const code of ["US-OK", "US-NM"] as const) assert.equal(status[code].status, "published", code);
  const known = new Map<string, { issue: number; inputs: string[] }>();
  function record(state: Jurisdiction, cases: readonly string[], inputs: string[], issue: number) {
    for (const id of cases) {
      const key = `${state} ${id}`;
      assert.ok(!known.has(key), `Duplicate #${issue} exception: ${key}`);
      known.set(key, { issue, inputs: inputs.toSorted() });
    }
  }
  for (const { states, cases, inputs } of publishedKnownGaps)
    for (const state of states) {
      assert.equal(status[state].status, "published", state);
      record(state, cases, inputs, 1108);
    }
  for (const { state, cases, path, issue } of withheld) {
    assert.equal(status[state].status, "withheld", state);
    record(state, cases, [path], issue);
  }
  const failures: string[] = [];
  let count = 0;
  for (const state of jurisdictionSchema.options) {
    const view = viewSchema.parse({ destination: state });
    for (const profile of profiles)
      for (const tenure of profile.tenures) {
        const s = household(profile, tenure, state === "US-FL" ? "US-WA" : "US-FL");
        const estimate = () => topicEstimate({ scenario: s, destination: state, chartMembers: [state] }, data);
        const answers = answersFor(s, state);
        // Only these topics conditionally reveal questions based on an estimate.
        const initial = ["US-OK", "US-ME", "US-NH"].includes(state) ? estimate() : undefined;
        answer(s, view, answers, initial);
        let result = estimate();
        if (
          result.destination.status === "available" &&
          result.destination.tax.status === "incomplete" &&
          ["US-OK", "US-ME", "US-PA", "US-NH"].includes(state)
        ) {
          answer(s, view, answers, result);
          result = estimate();
        }
        const { destination } = result;
        assert.equal(destination.status, "available");
        count++;
        if (destination.tax.status === "complete") continue;
        const id = `${profile.id}/${tenure}`;
        const key = `${state} ${id}`;
        assert.equal(destination.tax.netYearlyTax, null, key);
        assert.equal(destination.tax.eligibleForRanking, false, key);
        assert.deepEqual(
          result.chart,
          [{ jurisdiction: state, total: null, subtotal: destination.tax.knownTaxSubtotal }],
          key,
        );

        const inputs = missingInputs(destination.tax.gaps);
        const gap = known.get(key);
        if (!gap) failures.push(`New ${status[state].status} gap: ${key} (${inputs.join(", ")})`);
        else if (inputs.length !== gap.inputs.length || inputs.some((input, i) => input !== gap.inputs[i]))
          failures.push(
            `Changed #${gap.issue} gap: ${key} expected ${gap.inputs.join(", ")}, got ${inputs.join(", ")}`,
          );
        known.delete(key);
      }
  }
  assert.equal(count, 51 * 30);
  for (const [key, { issue, inputs }] of known) failures.push(`Stale #${issue} exception: ${key} ${inputs.join(", ")}`);
  assert.equal(failures.length, 0, failures.join("\n"));
});
