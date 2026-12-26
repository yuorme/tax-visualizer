import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import {
  changeHome,
  parseScenario,
  savedComparisonBills,
  scenarioSchema,
  type UsScenario,
} from "../../../src/us/contracts/household.ts";
import { clearedAnswers, undoableChange } from "../../../src/us/ui/cleared.ts";
import { removePeople } from "../../../src/us/ui/people.ts";
import { applyTopicPending, setComparisonBill } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

// Enumerate the *saved* contract, including unmounted fields, old claims, union alternatives and amounts
// below records or arrays. Looking only at visible labels misses, for example, both legacy PA and NH.
type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
  additionalProperties?: Schema | boolean;
  anyOf?: Schema[];
  oneOf?: Schema[];
};
function numbers(field: Schema, path = ""): string[] {
  if (field.type === "number" || field.type === "integer") return [path];
  return [
    ...Object.entries(field.properties ?? {}).flatMap(([key, f]) => numbers(f, path ? `${path}.${key}` : key)),
    ...(field.items ? numbers(field.items, `${path}[]`) : []),
    ...(typeof field.additionalProperties === "object" ? numbers(field.additionalProperties, `${path}{}`) : []),
    ...(field.anyOf ?? field.oneOf ?? []).flatMap(f => numbers(f, path)),
  ];
}

// Whole groups with other owners. For example, an address-independent NE payment can include an earlier home.
// Leave new numeric fields unclassified until someone has checked their question or form.
const other = new Set(
  `
year homeOverrides.year nmCoveredQuarters{} orWbfHours{} orWbfHours{}[]
household.annualTaxableSpending household.homeValue household.monthlyQualifyingRent household.qualifyingRentMonths
household.annualMiles household.litresPer100Km household.annualMortgageInterest household.annualCharitableGifts
household.annualUnreimbursedMedical
`
    .trim()
    .split(/\s+/),
);
for (const key of `adults[] dependents[] okPriorYearEic laOtherFamilyIncome ksFederalEitcReceived okOtherReceipts
okEitcReceived ohMedicalPremiums miPublicAssistance miPreviousMonthlyRent miOtherReceipts miAdditionalPremiums
ohAnnualLumpSumCarryforward nyCareWorksheet nycCareResidence njTaxableCareBenefits njFirstWorkerExcludedCareBenefits
meCareProviderExpenses meAdultCareExpenses[] maForm1 wiAdditionalHomesteadIncome wiPriorHomesteadRepayment
wiFirstSpouseCareWageAddition scFirstSpouseCareWageAddition neForm7203ReservedAmount orRetirementHouseholdIncome
njTaxableRecovery njPropertyPayments ctRenterGrant ctRailroadRemainder riAdditionalIncome riEligibleRent
nyResidenceMonths nyRealPropertyValue dcRental wvHeptcOtherIncome mdRtcIncome maAdditionalIncome azPtcHouseholdIncome
azForm201 nmMedical nmPitRcRent nmPitRc ar2441 dependentCare paScheduleDC refundableAmericanOpportunityCredit
nonrefundableEducationCredit excessBenefitRepayment dcScheduleN`.split(/\s+/))
  other.add(`filingUnit.${key}`);
for (const key of `annualPropertyBill nePtcQualifiedPaid ohSchoolDistrict ohMunicipalRatePercent ohMunicipalBase
dcIncomeTaxPaid dcPropertyTaxPaid dcScheduleH iaRentReceipts[] moPensions{} ctVehiclePropertyTaxPaid[]
vtAnnualUnitNetRent mnPriorYearPropertyTaxRefund mnPaidLeaveWithheld mnPaidLeaveEmployerPickup combinedSalesPercent
countyEffectivePercentOfGross cityEffectivePercentOfGross paCityIncomeTaxPercentOfGross vtHomestead.householdIncomeLineZ
ksHomestead.federalEitcReceived ksHomestead.wagesOrKansasAgi ksHomestead.otherTaxableIncome
ksHomestead.eligibleSocialSecurityAndSsi ksHomestead.additionalPensionsAndRailroad ksHomestead.assistance
ksHomestead.otherHouseholdIncome ksHomestead.svrOtherKansasAgi ndPropertyRelief.applicantAge
ndPropertyRelief.adjustedHouseholdIncome ndPropertyRelief.annualEligibleRent`.split(/\s+/))
  other.add(`homeOverrides.${key}`);
for (const prefix of ["pa1000", "homeOverrides.pa1000"])
  for (const key of [
    "claimantAge",
    "coResidentSpouseAge",
    "widowedDays",
    "householdIncomeLine13",
    "qualifyingRentPaid",
  ])
    other.add(`${prefix}.${key}`);

const all = [...new Set(numbers(z.toJSONSchema(scenarioSchema, { io: "input", unrepresentable: "any" }) as Schema))];
const comparisons = all.filter(path => path.endsWith("ComparisonPropertyBill"));
const parcels = all.filter(
  path => !comparisons.includes(path) && ![...other].some(group => path === group || path.startsWith(`${group}.`)),
);
const stateOf = (path: string) => {
  const key = path.replace(/^(filingUnit|homeOverrides)\./, "");
  return `US-${key.slice(0, 2).toUpperCase()}` as UsScenario["home"];
};
test("every saved amount has a classification, including bills outside the editor", () => {
  assert.ok(all.includes("filingUnit.adults[].unfiledSocialSecurity.gross"));
  assert.ok(all.includes("homeOverrides.ksHomestead.svrBaseYear.tax"));
  assert.ok(all.includes("homeOverrides.pa1000.qualifyingPropertyTaxPaid"));
  assert.ok(all.includes("filingUnit.nmPitRc.qualifyingCare{}[].dailyFee"));
  assert.ok(comparisons.length >= 20);
  for (const key of other)
    assert.ok(
      all.some(path => path === key || path.startsWith(`${key}.`)),
      key,
    );
});

function edit(s: UsScenario, key: string, value: string) {
  applyTopicPending("Home", s, viewSchema.parse({}), new Map([[key, value]]));
}
const parcel = {
  assessedValueAfterExemptions: 100000,
  qualifyingHomesteadPercent: 100,
  equalizationRatio: 1,
  stateEducationTaxPerThousand: 2,
};
const applicant = { applicantAge: 70, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 10000 };
const fixtures: Record<string, Partial<NonNullable<UsScenario["homeOverrides"]>>> = {
  IN: { inLakeResidentialCreditClaimed: true },
  KS: {
    ksRefundAdvance: 100,
    ksHomestead: {
      eligibleGeneralPropertyTax: 100,
      deductiblePropertyTaxPaid: 100,
      refundAdvance: 100,
      timelyPaidTax: 100,
      svrBaseYear: { value: 100, tax: 10 },
    },
  },
  MI: {
    miFarmland: { agreementTax: 100, otherEligibleTax: 20 },
    miHomeHeating: { billing: "separate", exemptions: 1, billedCosts: 500 },
    miHomesteadTaxableValueExcludingFarmland: 20000,
  },
  MN: {
    mnHomesteadRefundReceived: {
      priorYearHouseholdIncome: 20000,
      specialRefund: { adjustedPriorPropertyTax: 100, improvementsAndExclusionsPercent: 10 },
      qualifyingLotRent: 300,
    },
  },
  ND: {
    ndPropertyRelief: {
      tenure: "owner",
      primaryResidenceApproved: true,
      homestead: { ...applicant, taxableAssessedValue: 20000, millRate: 1 },
      mobileHomeLotRefund: { ...applicant, annualEligibleRent: 2000 },
    },
  },
  NH: { nhHomesteadRelief: parcel },
  NJ: { njEmbeddedRelief: 100 },
  PA: { pa1000: { qualifyingPropertyTaxPaid: 0 } },
  VT: {
    vtHomestead: {
      listedHousesiteValue: 100000,
      educationRatePercent: 1,
      municipalRatePercent: 1,
      commonLevelOfAppraisal: 1,
      incomeSpendingAdjustment: 1,
    },
  },
  WI: { wiPropertyTaxPaid: 0 },
  WV: { wvSctcTax: 100 },
};
function at(s: UsScenario, path: string) {
  return path.split(".").reduce<unknown>((parent, key) => parent && Reflect.get(parent as object, key), s);
}
function addParcel(s: UsScenario, path: string) {
  if (path.startsWith("homeOverrides."))
    Object.assign(s.homeOverrides ?? {}, structuredClone(fixtures[s.home.slice(3)]));
  else if (path.startsWith("filingUnit.")) Object.assign(s.filingUnit, { [path.split(".")[1]]: 0 });
  else if (s.home === "US-NH") s.nhHomesteadRelief = { ...parcel };
  else if (s.home === "US-PA") s.pa1000 = { qualifyingPropertyTaxPaid: 0 };
}
for (const path of parcels) {
  const home = stateOf(path);
  test(`${home} · ${path} goes with this property only`, () => {
    const s = defaultUsScenario();
    s.home = home;
    s.homeOverrides = { home, year: s.year, annualPropertyBill: 2500 };
    addParcel(s, path);
    const start = parseScenario(s);
    assert.notEqual(at(start, path), undefined);
    for (const value of ["2500", "3500", ""]) {
      const next = structuredClone(start);
      edit(next, "annualPropertyBill", value);
      assert.equal(at(parseScenario(next), path), value === "2500" ? at(start, path) : undefined);
      assert.equal(clearedAnswers(start, next).length > 0, value !== "2500");
    }
    const leased = structuredClone(start);
    edit(leased, "tenure", "renter");
    edit(leased, "tenure", "owner");
    assert.equal(at(parseScenario(leased), path), undefined);
    assert.equal(at(changeHome(start, "US-NV"), path), undefined);
  });
}

test("moving into a comparison retires its amounts and leaves the other comparisons alone", () => {
  const s = defaultUsScenario();
  s.home = "US-NV";
  s.maComparisonPropertyBill = 4000;
  s.filingUnit.maWaterSewer = 0;
  s.filingUnit.riLandRent = 550;
  const moved = changeHome(s, "US-MA");
  assert.equal(moved.filingUnit.maWaterSewer, undefined);
  assert.equal(moved.filingUnit.riLandRent, 550);
  assert.deepEqual(clearedAnswers(s, moved), ["MA comparison bill", "MA water and sewer charges"]);
});

test("a departing Ohio claimant also takes a zero carryforward", () => {
  const s = defaultUsScenario();
  const u = s.filingUnit;
  u.adults.push({ ...u.adults[0], id: "spouse", ohPriorRetirementRecipient: true });
  u.filingStatus = "married-filing-jointly";
  u.ohPriorLumpSumRetirementCredit = true;
  u.ohAnnualLumpSumCarryforward = 0;
  const before = structuredClone(s);
  removePeople(s, ["spouse"]);
  assert.deepEqual(clearedAnswers(before, s), ["OH prior retirement credit", "OH annual carryforward"]);
});

test("the newly submitted PA amount belongs to the replacement, even if its box is earlier on the form", () => {
  const s = defaultUsScenario();
  s.home = "US-PA";
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 4000 };
  s.pa1000 = { qualifyingPropertyTaxPaid: 25 };
  applyTopicPending(
    "Home",
    s,
    viewSchema.parse({}),
    new Map([
      ["qualifyingPropertyTaxPaid", "500"],
      ["annualPropertyBill", "2000"],
    ]),
  );
  assert.equal(s.pa1000?.qualifyingPropertyTaxPaid, 500);
});

test("a pending owner-only answer cannot come back after the tenure switch", () => {
  const s = defaultUsScenario();
  s.home = "US-MA";
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.maWaterSewer = 100;
  applyTopicPending(
    "Home",
    s,
    viewSchema.parse({}),
    new Map([
      ["maWaterSewer", "550"],
      ["tenure", "renter"],
    ]),
  );
  assert.equal(s.filingUnit.maWaterSewer, undefined);
  edit(s, "tenure", "owner");
  assert.equal(s.filingUnit.maWaterSewer, undefined);
});

test("changing a Kansas bill by the amount of an advance alone is not a gross/net confirmation", () => {
  const s = defaultUsScenario();
  s.home = "US-KS";
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 3000, ksRefundAdvance: 500 };
  edit(s, "annualPropertyBill", "3500");
  assert.equal(s.homeOverrides.ksRefundAdvance, undefined);
});

test("the ME and IL comparison amounts in older scenarios cannot survive renting", () => {
  const s = defaultUsScenario();
  s.home = "US-NV";
  s.meComparisonPropertyBill = 3000;
  s.ilComparisonPropertyBill = 4000;
  s.filingUnit.meEligiblePropertyTax = 250;
  s.filingUnit.ilEligiblePropertyTax = 500;
  edit(s, "tenure", "renter");
  assert.equal(s.meComparisonPropertyBill, undefined);
  assert.equal(s.ilComparisonPropertyBill, undefined);
  assert.equal(clearedAnswers({ ...s, tenure: "owner", meComparisonPropertyBill: 3000 }, s).length, 1);
});

test("a PA move keeps the legacy claimant's answers but no part of the old property", () => {
  const s = defaultUsScenario();
  s.home = "US-PA";
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    annualPropertyBill: 3000,
    pa1000: {
      householdIncomeLine13: 10000,
      permanentlyDisabledUnableToWork: false,
      qualifyingPropertyTaxPaid: 300,
      supplementalCityResident: true,
    },
  };
  const moved = changeHome(s, "US-NV");
  assert.deepEqual(moved.pa1000, { householdIncomeLine13: 10000, permanentlyDisabledUnableToWork: false });
  assert.equal(moved.homeOverrides, undefined);
});

// Build a fresh return from just the facts the visitor would still enter. The model stores no
// scenario, so a stale answer in an unrelated field also breaks the comparison.
type Facts = { moved: boolean; renter: boolean; bill?: number; original: boolean; spouse: boolean; child: boolean };
const initial: Facts = { moved: false, renter: false, bill: 2500, original: true, spouse: true, child: true };
function fresh(path: string, facts: Facts) {
  const s = defaultUsScenario();
  const comparison = comparisons.includes(path);
  s.home = comparison ? (facts.moved ? stateOf(path) : "US-NV") : facts.moved ? "US-NV" : stateOf(path);
  if (facts.renter) s.tenure = "renter";
  if (facts.bill !== undefined) {
    if (comparison) Reflect.set(s, path, facts.bill);
    else s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: facts.bill };
  }
  if (facts.original && !comparison) addParcel(s, path);
  const unit = s.filingUnit;
  if (facts.original && comparison) {
    if (path === "maComparisonPropertyBill") unit.maWaterSewer = 50;
    if (path === "riComparisonPropertyBill") unit.riEligibleTax = 0;
    if (path === "paComparisonPropertyBill") s.pa1000 = { qualifyingPropertyTaxPaid: 275 };
    if (path === "ilComparisonPropertyBill") unit.ilEligiblePropertyTax = 110;
    if (path === "meComparisonPropertyBill") unit.meEligiblePropertyTax = 120;
    if (path === "nmComparisonPropertyBill") unit.nmLotRent = 100;
  }
  if (facts.spouse) {
    unit.filingStatus = "married-filing-jointly";
    unit.adults.push({ ...unit.adults[0], id: "second", grossAnnualWages: 33201 });
  }
  if (facts.child) {
    unit.dependents.push({
      id: "kid",
      age: 5,
      monthsInHome: 12,
      relationship: "child",
      eligibleSsn: true,
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
    });
    unit.dependentCare = { persons: [{ personId: "kid", ageAtCare: 5, netExpenses: 2750 }] };
  }
  return parseScenario(s);
}

for (const [index, path] of [...parcels, ...comparisons, "homeOverrides.inLakeResidentialCreditClaimed"].entries()) {
  test(`${path} · fresh household after each edit and Undo, then 200 seeded edits`, () => {
    const comparison = comparisons.includes(path);
    // For the two unmounted #1113 controls exercise the saved bill directly, without opening the editor gate.
    const locked = ["ilComparisonPropertyBill", "meComparisonPropertyBill"].includes(path);
    let model = initial;
    let current = fresh(path, model);
    assert.notEqual(at(current, path), undefined);
    let previous: { model: Facts; scenario: UsScenario } | undefined;
    type Action = "move" | "tenure" | "same" | "replace" | "clear" | "child" | "spouse" | "undo";
    function step(action: Action, n: number) {
      if (action === "undo") {
        assert.ok(previous);
        model = previous.model;
        current = previous.scenario;
        previous = undefined;
      } else {
        let next = structuredClone(current);
        const facts = { ...model };
        if (action === "move") {
          next = changeHome(next, comparison ? stateOf(path) : "US-NV");
          facts.moved = true;
          facts.bill = undefined;
          facts.original = false;
        } else if (action === "tenure") {
          facts.renter = !model.renter;
          facts.original = false;
          facts.bill = undefined;
          edit(next, "tenure", facts.renter ? "renter" : "owner");
        } else if (action === "child" || action === "spouse") {
          removePeople(next, [action === "child" ? "kid" : "second"]);
          facts[action] = false;
        } else {
          const value = action === "same" ? model.bill : action === "clear" ? undefined : 3500 + n;
          if (locked) {
            const bill = savedComparisonBills.find(b => b.key === path);
            assert.ok(bill);
            setComparisonBill(next, bill, value);
          } else
            applyTopicPending(
              "Home",
              next,
              viewSchema.parse({ destination: comparison ? stateOf(path) : undefined }),
              new Map([[comparison ? path : "annualPropertyBill", value?.toString() ?? ""]]),
            );
          facts.bill = value;
          if (action !== "same") facts.original = false;
        }
        // The topic editor omits an empty overrides envelope.
        if (next.homeOverrides && Object.keys(next.homeOverrides).length === 2) delete next.homeOverrides;
        const change = undoableChange({ draft: { scenario: current } }, next);
        const offered = action !== "same" && !(action === "replace" && model.bill === undefined);
        assert.equal(!!change, offered, action);
        if (action === "child") assert.match(change?.message ?? "", /care expenses/);
        previous = change && { model, scenario: change.snapshot.draft.scenario };
        current = parseScenario(next);
        model = facts;
      }
      assert.deepEqual(current, fresh(path, model), `${path} #${n} ${action}`);
    }
    const actions: Action[] = ["move", "child", "spouse", "tenure", "same", "replace", "clear"];
    for (const action of actions) {
      step(action, -1);
      if (action !== "same") step("undo", -1);
    }
    let seed = index + 1201;
    for (let i = 0; i < 200; i++) {
      // Open another fully answered household once every destructive action has run out.
      if (model.moved && !model.spouse && !model.child) {
        model = initial;
        current = fresh(path, model);
        previous = undefined;
      }
      const choices: Action[] = ["tenure"];
      if (!model.moved) choices.push("move");
      if (model.child) choices.push("child");
      if (model.spouse) choices.push("spouse");
      if (previous) choices.push("undo");
      if (!model.renter && !model.moved) {
        choices.push("replace");
        if (model.bill !== undefined) choices.push("clear", "same");
      }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      step(choices[Math.floor((seed / 2 ** 32) * choices.length)], i);
    }
  });
}

test("Kansas requires an immediate change in meaning as well as the exact conversion", () => {
  for (const net of [true, false]) {
    const bill = net ? 2500 : 3000;
    const other = net ? 3000 : 2500;
    const original = defaultUsScenario();
    original.home = "US-KS";
    original.homeOverrides = {
      home: original.home,
      year: original.year,
      annualPropertyBill: bill,
      propertyReliefAlreadyIncluded: net,
      ksRefundAdvance: 500,
      ksHomestead: { eligibleGeneralPropertyTax: 1200, deductiblePropertyTaxPaid: 500 },
    };
    for (const action of ["switch", "reconfirm", "none", "different", "intervening"]) {
      const s = structuredClone(original);
      if (action !== "none") edit(s, "relief", String(action === "reconfirm" ? net : !net));
      if (action === "intervening") edit(s, "homeValue", "200000");
      edit(s, "annualPropertyBill", String(action === "different" ? other + 1 : other));
      assert.equal(s.homeOverrides?.ksRefundAdvance, action === "switch" ? 500 : undefined, action);
      assert.deepEqual(
        s.homeOverrides?.ksHomestead,
        action === "switch" ? original.homeOverrides.ksHomestead : undefined,
        action,
      );
    }
  }
});
