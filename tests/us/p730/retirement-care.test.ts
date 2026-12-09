import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateFederal } from "../../../src/us/engine/federal/index.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import {
  applyCareDrafts,
  careDraftsFromScenario,
  carePersonOptions,
  nextCarePerson,
  syncCareDraftRows,
  syncDependentCareWithFilingUnit,
} from "../../../src/us/ui/topics/care.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applySocialSecurity, applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { linkedDraft, wageHash, wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";

const data = loadYear(2026);
const advanced = viewSchema.parse({ advanced: [...topicNames] });

function complete(column: TopicEstimate["home"]) {
  assert.equal(column.status, "available");
  assert.equal(column.tax.status, "complete");
  return column.tax;
}

function baseScenario(overrides: Partial<UsScenario> = {}): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home: "US-ND",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 70, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 0 }],
      dependents: [],
    },
    tenure: "renter",
    housingSubsidyStatus: "unsubsidized",
    household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0, qualifyingRentMonths: 12 },
    ...overrides,
  });
}

function childDependent(id: string, age: number): UsScenario["filingUnit"]["dependents"][number] {
  return {
    id,
    age,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child",
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
  };
}

test("US editor source names all three #730 launch input fields for static publication scans", () => {
  const root = new URL("../../../", import.meta.url);
  const files = globSync("src/us/ui/**/*.ts", { cwd: root });
  const source = files.map(file => readFileSync(new URL(file, root), "utf8")).join("\n");
  for (const field of [
    "socialSecurityBenefits",
    "annualQualifyingPension",
    "dependentCare",
    "personId",
    "ageAtCare",
    "netExpenses",
  ]) {
    assert.match(source, new RegExp(`\\b${field}\\b`), `Expected US editor source to reference ${field}`);
  }
});

test("single ND senior: pension and Social Security match independent 2026 federal and ND calculations", () => {
  const s = baseScenario();
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 0);

  // Enter $30,000 qualifying pension: AGI 30,000 - std 18,150 - enhanced 6,000 = 5,850 taxable -> $588 tax.
  applyTopicPending("Retirement", s, advanced, new Map([["annualQualifyingPension-1", "29999.60"]]));
  assert.equal(s.filingUnit.adults[0].annualQualifyingPension, 30000);
  parseScenario(s);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 588);

  // Enter SSA-1099 statement: gross $24,000, taxable $11,300 (IRS worksheet), nontaxable $12,700.
  // AGI 41,300 - 18,150 - 6,000 = 17,150 taxable -> Tax Table midpoint 17,175 -> $1,813 federal, $0 ND.
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map([
      ["socialSecurityGross-1", "24000"],
      ["socialSecurityTaxable-1", "11300"],
      ["socialSecurityNontaxable-1", "12700"],
    ]),
  );
  assert.deepEqual(s.filingUnit.adults[0].socialSecurityBenefits, {
    gross: 24000,
    taxable: 11300,
    nontaxable: 12700,
  });
  parseScenario(s);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 1813);

  // Clearing nontaxable keeps gross and taxable; clearing all three removes socialSecurityBenefits.
  applyTopicPending("Retirement", s, advanced, new Map([["socialSecurityNontaxable-1", ""]]));
  assert.deepEqual(s.filingUnit.adults[0].socialSecurityBenefits, { gross: 24000, taxable: 11300 });
  const fieldsAfterNontaxableClear = fieldsFor("Retirement", s, advanced);
  assert.equal(fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityNontaxable-1")?.entered, false);
  assert.equal(fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityNontaxable-1")?.effective, "Not entered");

  const grossField = fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityGross-1");
  assert.deepEqual(grossField?.clearGroup, [
    "socialSecurityGross-1",
    "socialSecurityTaxable-1",
    "socialSecurityNontaxable-1",
  ]);
  applyTopicPending("Retirement", s, advanced, new Map((grossField?.clearGroup ?? []).map(id => [id, ""])));
  assert.equal(s.filingUnit.adults[0].socialSecurityBenefits, undefined);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 588);

  // Clearing pension restores Default ($0).
  applyTopicPending("Retirement", s, advanced, new Map([["annualQualifyingPension-1", ""]]));
  assert.equal(s.filingUnit.adults[0].annualQualifyingPension, undefined);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 0);
});

test("MFJ ND senior couple: per-adult pensions and Social Security match independent 2026 calculation", () => {
  const s = baseScenario({
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: [
        { id: "adult-1", age: 68, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 0 },
        { id: "adult-2", age: 66, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 0 },
      ],
      dependents: [],
    },
  });
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map([
      ["annualQualifyingPension-1", "30000"],
      ["annualQualifyingPension-2", "20000"],
      ["socialSecurityGross-1", "24000"],
      ["socialSecurityTaxable-1", "16860"],
      ["socialSecurityNontaxable-1", "7140"],
      ["socialSecurityGross-2", "16000"],
      ["socialSecurityTaxable-2", "11240"],
      ["socialSecurityNontaxable-2", "4760"],
    ]),
  );
  parseScenario(s);
  // AGI 78,100 - std 35,500 - enhanced 12,000 = 30,600 -> midpoint 30,625 -> $3,179 federal, $0 ND.
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 3179);
});

test("Schedule R nontaxable field wires through to federal elderly credit calculation", () => {
  const s = baseScenario({
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: 0 },
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 65, eligibleSsn: true, grossAnnualWages: 15000, annualHealthPremium: 0 }],
      dependents: [],
    },
  });
  const workers = calculateWageBases(s, data.federal);
  assert.equal(workers.status, "complete");
  const candidate = {
    elections: { federal: "itemized-sales-tax" as const, state: "standard" as const },
    estimatedStateLocalIncomeTaxPaid: {
      status: "complete" as const,
      value: {
        value: 0,
        unit: "USD/year" as const,
        estimated: true as const,
        method: "preliminary-liabilities-federal-subtraction-disabled" as const,
        evidence: [],
      },
    },
    eligibleGeneralSalesTax: {
      status: "available" as const,
      value: 0,
      unit: "USD/year" as const,
      origin: "User-entered" as const,
      estimated: false as const,
    },
    deductibleRealPropertyTax: {
      status: "available" as const,
      value: 0,
      unit: "USD/year" as const,
      origin: "User-entered" as const,
      estimated: false as const,
    },
  };
  // Without nontaxable, $911 gross / $0 taxable triggers Schedule R coverage gap #717.
  applySocialSecurity(
    s.filingUnit.adults[0],
    1,
    new Map([
      ["socialSecurityGross-1", "911"],
      ["socialSecurityTaxable-1", "0"],
    ]),
  );
  const gapped = calculateFederal({
    filingUnit: s.filingUnit,
    workers: workers.value,
    data: data.federal,
    scenario: s,
    candidate,
  });
  assert.equal(gapped.status, "incomplete");
  assert.match(gapped.gaps[0].reason, /#717/);

  // Entering nontaxable $500 resolves Schedule R line 13a: (5000 - 0.5*(15000-7500) - 500) * 0.15 = 112.5.
  applySocialSecurity(s.filingUnit.adults[0], 1, new Map([["socialSecurityNontaxable-1", "500"]]));
  const resolved = calculateFederal({
    filingUnit: s.filingUnit,
    workers: workers.value,
    data: data.federal,
    scenario: s,
    candidate,
  });
  assert.equal(resolved.status, "complete");
  assert.equal(resolved.value.additionalLines.elderlyCredit, 112.5);
});

test("Social Security and pension validation catches incomplete statements, sum bounds and preserves explicit zeros", () => {
  const s = baseScenario();
  const adult = s.filingUnit.adults[0];

  assert.throws(
    () => applySocialSecurity(adult, 1, new Map([["socialSecurityGross-1", "24000"]])),
    error => error instanceof FieldError && error.fieldId === "socialSecurityTaxable-1",
  );
  assert.throws(
    () => applySocialSecurity(adult, 1, new Map([["socialSecurityTaxable-1", "3500"]])),
    error => error instanceof FieldError && error.fieldId === "socialSecurityGross-1",
  );
  assert.throws(
    () =>
      applySocialSecurity(
        adult,
        1,
        new Map([
          ["socialSecurityGross-1", "100"],
          ["socialSecurityTaxable-1", "50.01"],
          ["socialSecurityNontaxable-1", "50"],
        ]),
      ),
    error => error instanceof FieldError && error.fieldId === "socialSecurityNontaxable-1",
  );
  assert.throws(
    () => applyTopicPending("Retirement", s, advanced, new Map([["annualQualifyingPension-1", "-10"]])),
    error => error instanceof FieldError && error.fieldId === "annualQualifyingPension-1",
  );

  // Explicit zero and cent precision are accepted and retained as User-entered.
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map([
      ["annualQualifyingPension-1", "0"],
      ["socialSecurityGross-1", "100.40"],
      ["socialSecurityTaxable-1", "50.20"],
      ["socialSecurityNontaxable-1", "50.20"],
    ]),
  );
  assert.equal(adult.annualQualifyingPension, 0);
  assert.deepEqual(adult.socialSecurityBenefits, { gross: 100.4, taxable: 50.2, nontaxable: 50.2 });
  parseScenario(s);
  // wholeDollarScenario preserves benefitStatement cents so taxable + nontaxable <= gross is never violated.
  assert.deepEqual(wholeDollarScenario(s).filingUnit.adults[0].socialSecurityBenefits, {
    gross: 100.4,
    taxable: 50.2,
    nontaxable: 50.2,
  });
  const fields = fieldsFor("Retirement", s, advanced);
  assert.equal(fields.find(f => f.id === "annualQualifyingPension-1")?.entered, true);
  assert.equal(fields.find(f => f.id === "socialSecurityGross-1")?.entered, true);
});

test("TX head of household and MFJ dependent care match independent 2026 Form 2441 calculations", () => {
  // HoH, $60,000 wages, 1 child age 4: baseline $6,341; with $6,000 care (capped at $3,000 × 35% = $1,050) -> $5,291.
  const hoh = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "head-of-household",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
      dependents: [childDependent("dependent-1", 4)],
    },
  });
  assert.equal(complete(topicEstimate({ scenario: hoh }, data).home).netYearlyTax, 6341);

  const row1 = nextCarePerson(hoh.filingUnit, []);
  assert.deepEqual(row1, { personId: "dependent-1", ageAtCare: "4", netExpenses: "0", incapableOfSelfCare: false });
  applyCareDrafts(hoh.filingUnit, [{ ...row1, netExpenses: "5999.60" }]);
  assert.deepEqual(hoh.filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 6000 }],
  });
  parseScenario(hoh);
  assert.equal(complete(topicEstimate({ scenario: hoh }, data).home).netYearlyTax, 5291);

  // Child turning 13: ageAtCare 12 qualifies ($5,291), ageAtCare 13 does not ($6,341) unless incapableOfSelfCare ($5,291).
  hoh.filingUnit.dependents[0].age = 13;
  applyCareDrafts(hoh.filingUnit, [
    { personId: "dependent-1", ageAtCare: "12", netExpenses: "3000", incapableOfSelfCare: false },
  ]);
  assert.equal(complete(topicEstimate({ scenario: hoh }, data).home).netYearlyTax, 5291);
  applyCareDrafts(hoh.filingUnit, [
    { personId: "dependent-1", ageAtCare: "13", netExpenses: "3000", incapableOfSelfCare: false },
  ]);
  assert.equal(complete(topicEstimate({ scenario: hoh }, data).home).netYearlyTax, 6341);
  applyCareDrafts(hoh.filingUnit, [
    { personId: "dependent-1", ageAtCare: "13", netExpenses: "3000", incapableOfSelfCare: true },
  ]);
  assert.equal(complete(topicEstimate({ scenario: hoh }, data).home).netYearlyTax, 5291);

  // MFJ, $65k + $45k wages, 2 children ages 2 & 5: baseline $12,858; $4k + $3k care (capped at $6,000 × 35% = $2,100) -> $10,758.
  const mfj = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: [
        { id: "adult-1", age: 36, eligibleSsn: true, grossAnnualWages: 65000, annualHealthPremium: 0 },
        { id: "adult-2", age: 35, eligibleSsn: true, grossAnnualWages: 45000, annualHealthPremium: 0 },
      ],
      dependents: [childDependent("child-1", 2), childDependent("child-2", 5)],
    },
  });
  assert.equal(complete(topicEstimate({ scenario: mfj }, data).home).netYearlyTax, 12858);
  applyCareDrafts(mfj.filingUnit, [
    { personId: "child-1", ageAtCare: "2", netExpenses: "4000", incapableOfSelfCare: false },
    { personId: "child-2", ageAtCare: "5", netExpenses: "3000", incapableOfSelfCare: false },
  ]);
  parseScenario(mfj);
  assert.equal(complete(topicEstimate({ scenario: mfj }, data).home).netYearlyTax, 10758);
});

test("dependent care validation, filing-unit synchronization, home changes and share links", () => {
  const s = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: [
        { id: "adult-1", age: 36, eligibleSsn: true, grossAnnualWages: 65000, annualHealthPremium: 0 },
        { id: "adult-2", age: 35, eligibleSsn: true, grossAnnualWages: 45000, annualHealthPremium: 0 },
      ],
      dependents: [childDependent("child-1", 4), childDependent("child-2", 6)],
    },
  });

  // Duplicate person rejected.
  assert.throws(
    () =>
      applyCareDrafts(s.filingUnit, [
        { personId: "child-1", ageAtCare: "4", netExpenses: "3000", incapableOfSelfCare: false },
        { personId: "child-1", ageAtCare: "4", netExpenses: "2000", incapableOfSelfCare: false },
      ]),
    error => error instanceof FieldError && error.fieldId === "care-person-2",
  );
  // Age mismatch against member's year-end age rejected.
  assert.throws(
    () =>
      applyCareDrafts(s.filingUnit, [
        { personId: "child-1", ageAtCare: "2", netExpenses: "3000", incapableOfSelfCare: false },
      ]),
    error => error instanceof FieldError && error.fieldId === "care-age-1",
  );
  assert.throws(
    () =>
      applyCareDrafts(s.filingUnit, [
        { personId: "child-1", ageAtCare: "5", netExpenses: "3000", incapableOfSelfCare: false },
      ]),
    error => error instanceof FieldError && error.fieldId === "care-age-1",
  );
  // Negative expense rejected.
  assert.throws(
    () =>
      applyCareDrafts(s.filingUnit, [
        { personId: "child-1", ageAtCare: "4", netExpenses: "-1", incapableOfSelfCare: false },
      ]),
    error => error instanceof FieldError && error.fieldId === "care-expenses-1",
  );

  // Add one household dependent and one external qualifying person, plus pension and Social Security.
  const external = nextCarePerson(s.filingUnit, [
    { personId: "child-1", ageAtCare: "4", netExpenses: "3000", incapableOfSelfCare: false },
    { personId: "child-2", ageAtCare: "6", netExpenses: "0", incapableOfSelfCare: false },
  ]);
  assert.equal(external.personId, "care-person-1");
  assert.equal(external.ageAtCare, "");
  applyCareDrafts(s.filingUnit, [
    { personId: "child-1", ageAtCare: "4", netExpenses: "3000", incapableOfSelfCare: false },
    { ...external, ageAtCare: "7", netExpenses: "2500" },
  ]);
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map([
      ["annualQualifyingPension-1", "12000"],
      ["socialSecurityGross-1", "10000"],
      ["socialSecurityTaxable-1", "8500"],
    ]),
  );

  // All three inputs are filing-unit entries, so they survive changing home jurisdiction.
  const moved = changeHome(changeHome(s, "US-CA"), "US-TX");
  assert.equal(moved.filingUnit.adults[0].annualQualifyingPension, 12000);
  assert.deepEqual(moved.filingUnit.adults[0].socialSecurityBenefits, { gross: 10000, taxable: 8500 });
  assert.deepEqual(moved.filingUnit.dependentCare, s.filingUnit.dependentCare);

  // Share link round-trip preserves scenario and Dependent care topic view.
  const view = viewSchema.parse({ topic: "Dependent care", advanced: ["Dependent care"] });
  const hash = wageHash({ scenario: s, defaults: [], view });
  const restored = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(restored);
  assert.deepEqual(restored, s);
  assert.deepEqual(linkedDraft(restored, hash).view, view);

  // Removing child-1 removes child-1's care row while preserving external care-person-1.
  const prevUnit = structuredClone(s.filingUnit);
  const nextUnit = structuredClone(s.filingUnit);
  nextUnit.dependents = [nextUnit.dependents[1]];
  syncDependentCareWithFilingUnit(prevUnit, nextUnit);
  assert.deepEqual(nextUnit.dependentCare?.persons, [{ personId: "care-person-1", ageAtCare: 7, netExpenses: 2500 }]);

  // Changing child-1's age from 4 to 8 syncs out-of-range ageAtCare to 8, while age 4 -> 5 keeps valid ageAtCare 4.
  const age5 = structuredClone(prevUnit);
  age5.dependents[0].age = 5;
  syncDependentCareWithFilingUnit(prevUnit, age5);
  assert.equal(age5.dependentCare?.persons[0].ageAtCare, 4);
  const age8 = structuredClone(prevUnit);
  age8.dependents[0].age = 8;
  syncDependentCareWithFilingUnit(prevUnit, age8);
  assert.equal(age8.dependentCare?.persons[0].ageAtCare, 8);

  // syncCareDraftRows drops removed dependents from in-progress care drafts.
  const pendingRows = careDraftsFromScenario(prevUnit);
  assert.equal(syncCareDraftRows(prevUnit, nextUnit, pendingRows).length, 1);

  // MFJ includes spouses in carePersonOptions; single omits them.
  assert.ok(carePersonOptions(prevUnit, "child-1").some(([id]) => id === "adult-2"));
  const singleUnit = { ...prevUnit, filingStatus: "single" as const, adults: [prevUnit.adults[0]] };
  assert.ok(!carePersonOptions(singleUnit, "child-1").some(([id]) => id === "adult-1"));

  // Preserving untouched extra fields and itemized carePayment arrays when not editing netExpenses.
  const itemized = baseScenario({
    home: "US-DC",
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 50000, annualHealthPremium: 0 }],
      dependents: [childDependent("child-1", 3)],
      dependentCare: {
        excludedDependentCareBenefits: 1000,
        persons: [
          {
            personId: "child-1",
            ageAtCare: 3,
            residenceTestMet: true,
            netExpenses: [{ qualifiedDcFacility: true, serviceMonth: 1, amountPaid: 500 }],
          },
        ],
      },
    },
  });
  const drafts = careDraftsFromScenario(itemized.filingUnit);
  assert.equal(drafts[0].netExpenses, "500");
  applyCareDrafts(itemized.filingUnit, drafts);
  assert.deepEqual(itemized.filingUnit.dependentCare?.persons[0].netExpenses, [
    { qualifiedDcFacility: true, serviceMonth: 1, amountPaid: 500 },
  ]);
  assert.equal(itemized.filingUnit.dependentCare?.excludedDependentCareBenefits, 1000);
  // Clearing the claim deletes dependentCare completely.
  applyCareDrafts(itemized.filingUnit, [], true);
  assert.equal(itemized.filingUnit.dependentCare, undefined);

  // Malformed saved link values are rejected before reaching the worker.
  const params = new URLSearchParams(usScenarioHash(s).slice(1));
  const rawDraft = JSON.parse(params.get("draft") ?? "");
  for (const patch of [
    {
      filingUnit: {
        ...rawDraft.filingUnit,
        adults: [
          { ...rawDraft.filingUnit.adults[0], socialSecurityBenefits: { gross: 100, taxable: 101 } },
          rawDraft.filingUnit.adults[1],
        ],
      },
    },
    {
      filingUnit: {
        ...rawDraft.filingUnit,
        adults: [{ ...rawDraft.filingUnit.adults[0], annualQualifyingPension: -1 }, rawDraft.filingUnit.adults[1]],
      },
    },
    {
      filingUnit: {
        ...rawDraft.filingUnit,
        dependentCare: { persons: [{ personId: "child-1", ageAtCare: 1, netExpenses: 500 }] },
      },
    },
  ]) {
    params.set("draft", JSON.stringify({ ...rawDraft, ...patch }));
    assert.equal(readUsDraft(params), null);
  }
});
