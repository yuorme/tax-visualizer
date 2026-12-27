import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateFederal } from "../../../src/us/engine/federal/index.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import {
  applyCareDraft,
  applyCareDrafts,
  careAgeProblem,
  careDraftFromScenario,
  careDraftsFromScenario,
  carePersonOptions,
  legacyCareSummary,
  nextCarePerson,
  reassignCareDraftRow,
  syncCareDraftRows,
  syncDependentCareWithFilingUnit,
} from "../../../src/us/ui/topics/care.ts";
import { federalTopicLimits, type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applySocialSecurity, applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { linkedDraft, wageHash, wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";

let data: ReturnType<typeof productionYear>;
let federalLimits: ReturnType<typeof federalTopicLimits>;

test.beforeEach(() => {
  data = productionYear(2026);
  federalLimits = federalTopicLimits(data.federal);
});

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

function childDependent(
  id: string,
  age: number,
  monthsInHome = 12,
  ctc = monthsInHome > 6,
): UsScenario["filingUnit"]["dependents"][number] {
  return {
    id,
    age,
    eligibleSsn: true,
    monthsInHome,
    relationship: "child",
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: ctc,
    otherDependentCreditEligible: false,
  };
}

test("US editor source names all #730 launch input fields and reads federal limits from year data", () => {
  const root = new URL("../../../", import.meta.url);
  const files = globSync("src/us/ui/**/*.ts", { cwd: root });
  const source = files.map(file => readFileSync(new URL(file, root), "utf8")).join("\n");
  for (const field of [
    "socialSecurityBenefits",
    "annualQualifyingPension",
    "dependentCare",
    "excludedDependentCareBenefits",
    "personId",
    "ageAtCare",
    "netExpenses",
  ]) {
    assert.match(source, new RegExp(`\\b${field}\\b`), `Expected US editor source to reference ${field}`);
  }
  assert.equal(federalLimits.careQualifyingChildAgeExclusive, 13);
  assert.equal(federalLimits.socialSecurityMaxTaxableRate, 0.85);
});

test("single ND senior: pension and Social Security match independent 2026 federal and ND calculations", () => {
  const s = baseScenario();
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 0);

  // Enter $30,000 qualifying pension: AGI 30,000 - std 18,150 - enhanced 6,000 = 5,850 taxable -> $588 tax.
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map([["annualQualifyingPension-1", "29999.60"]]),
    false,
    federalLimits,
  );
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
    false,
    federalLimits,
  );
  assert.deepEqual(s.filingUnit.adults[0].socialSecurityBenefits, {
    gross: 24000,
    taxable: 11300,
    nontaxable: 12700,
  });
  parseScenario(s);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 1813);

  // Clearing nontaxable keeps gross and taxable; taxable hides separate Clear; statement Clear removes all three.
  applyTopicPending("Retirement", s, advanced, new Map([["socialSecurityNontaxable-1", ""]]), false, federalLimits);
  assert.deepEqual(s.filingUnit.adults[0].socialSecurityBenefits, { gross: 24000, taxable: 11300 });
  const fieldsAfterNontaxableClear = fieldsFor("Retirement", s, advanced);
  assert.equal(fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityNontaxable-1")?.entered, false);
  assert.equal(fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityNontaxable-1")?.effective, "Not entered");
  assert.equal(fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityTaxable-1")?.hideClear, true);

  const grossField = fieldsAfterNontaxableClear.find(f => f.id === "socialSecurityGross-1");
  assert.deepEqual(grossField?.clearGroup, [
    "socialSecurityGross-1",
    "socialSecurityTaxable-1",
    "socialSecurityNontaxable-1",
  ]);
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map((grossField?.clearGroup ?? []).map(id => [id, ""])),
    false,
    federalLimits,
  );
  assert.equal(s.filingUnit.adults[0].socialSecurityBenefits, undefined);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 588);

  // Clearing pension restores Default ($0).
  applyTopicPending("Retirement", s, advanced, new Map([["annualQualifyingPension-1", ""]]), false, federalLimits);
  assert.equal(s.filingUnit.adults[0].annualQualifyingPension, undefined);
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 0);
});

test("MFJ ND senior couple: per-recipient Social Security shares reconcile to joint line 6b and reject double counting", () => {
  // Sol's ND couple case: $30,000 gross SS each, $40,000 combined pension -> $28,100 joint taxable -> $2,063 tax.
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

  // Entering the full $28,100 joint taxable amount on BOTH spouses ($56,200 > 85% of $60,000 = $51,000) is rejected.
  assert.throws(
    () =>
      applyTopicPending(
        "Retirement",
        structuredClone(s),
        advanced,
        new Map([
          ["annualQualifyingPension-1", "25000"],
          ["annualQualifyingPension-2", "15000"],
          ["socialSecurityGross-1", "30000"],
          ["socialSecurityTaxable-1", "28100"],
          ["socialSecurityGross-2", "30000"],
          ["socialSecurityTaxable-2", "28100"],
        ]),
        false,
        federalLimits,
      ),
    error =>
      error instanceof FieldError &&
      error.fieldId === "socialSecurityTaxable-2" &&
      /85%/.test(error.message) &&
      /split/i.test(error.message),
  );

  // Splitting the $28,100 joint taxable total ($14,050 each) matches independent 2026 federal + ND calculation ($2,063).
  applyTopicPending(
    "Retirement",
    s,
    advanced,
    new Map([
      ["annualQualifyingPension-1", "25000"],
      ["annualQualifyingPension-2", "15000"],
      ["socialSecurityGross-1", "30000"],
      ["socialSecurityTaxable-1", "14050"],
      ["socialSecurityNontaxable-1", "15950"],
      ["socialSecurityGross-2", "30000"],
      ["socialSecurityTaxable-2", "14050"],
      ["socialSecurityNontaxable-2", "15950"],
    ]),
    false,
    federalLimits,
  );
  parseScenario(s);
  // AGI 68,100 - std 35,500 - enhanced 12,000 = 20,600 -> midpoint 20,625 -> 10% = $2,062.50 -> $2,063 federal, $0 ND.
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 2063);

  // Tooltips explicitly state per-recipient shares and joint Form 1040 / Schedule R reconciliation.
  const fields = fieldsFor("Retirement", s, advanced);
  assert.match(fields.find(f => f.id === "socialSecurityGross-1")?.hint ?? "", /this recipient's own/i);
  assert.match(fields.find(f => f.id === "socialSecurityTaxable-1")?.hint ?? "", /split the joint line 6b/i);
  assert.match(fields.find(f => f.id === "socialSecurityNontaxable-1")?.hint ?? "", /Schedule R line 13a/i);
});

test("Schedule R nontaxable field wires through to federal elderly credit calculation", () => {
  const s = baseScenario({
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: 0 },
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 65, eligibleSsn: true, grossAnnualWages: 14999, annualHealthPremium: 0 }],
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
  // Without nontaxable, $912 gross / $1 taxable reports missing Schedule R line 13a input.
  applySocialSecurity(
    s.filingUnit.adults[0],
    1,
    new Map([
      ["socialSecurityGross-1", "912"],
      ["socialSecurityTaxable-1", "1"],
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
  assert.match(gapped.gaps[0].reason, /nontaxable benefits for Schedule R line 13a/i);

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

test("Social Security and pension validation catches incomplete statements, 85% ceiling, Ohio credit Clear and M5 rounding", () => {
  const s = baseScenario();
  const adult = s.filingUnit.adults[0];

  applySocialSecurity(adult, 1, new Map([["socialSecurityGross-1", "24000"]]));
  assert.deepEqual(adult.unfiledSocialSecurity, { gross: 24000 });
  assert.equal(adult.socialSecurityBenefits, undefined);
  applySocialSecurity(adult, 1, new Map([["socialSecurityGross-1", ""]]));
  assert.equal(adult.unfiledSocialSecurity, undefined);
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
  // Single filer exceeding 85% of gross is rejected by Form 1040 line 6b validation.
  assert.throws(
    () =>
      applyTopicPending(
        "Retirement",
        structuredClone(s),
        advanced,
        new Map([
          ["socialSecurityGross-1", "10000"],
          ["socialSecurityTaxable-1", "8500.01"],
        ]),
        false,
        federalLimits,
      ),
    error => error instanceof FieldError && error.fieldId === "socialSecurityTaxable-1" && /85%/.test(error.message),
  );
  assert.throws(
    () =>
      applyTopicPending(
        "Retirement",
        s,
        advanced,
        new Map([["annualQualifyingPension-1", "-10"]]),
        false,
        federalLimits,
      ),
    error => error instanceof FieldError && error.fieldId === "annualQualifyingPension-1",
  );

  // Positive Ohio retirement credit income: lowering pension below it errors, while Clear resets both cleanly.
  const ohio = baseScenario();
  ohio.filingUnit.adults[0].annualQualifyingPension = 30000;
  ohio.filingUnit.adults[0].ohRetirementIncome = 10000;
  assert.throws(
    () =>
      applyTopicPending(
        "Retirement",
        ohio,
        advanced,
        new Map([["annualQualifyingPension-1", "5000"]]),
        false,
        federalLimits,
      ),
    error => error instanceof FieldError && error.fieldId === "annualQualifyingPension-1" && /Ohio/.test(error.message),
  );
  applyTopicPending("Retirement", ohio, advanced, new Map([["annualQualifyingPension-1", ""]]), false, federalLimits);
  assert.equal(ohio.filingUnit.adults[0].annualQualifyingPension, undefined);
  assert.equal(ohio.filingUnit.adults[0].ohRetirementIncome, undefined);
  parseScenario(ohio);

  // M5 guard: wholeDollarScenario must not round annualQualifyingPension down below ohRetirementIncome.
  const ohioFractional = baseScenario();
  ohioFractional.filingUnit.adults[0].annualQualifyingPension = 10000.4;
  ohioFractional.filingUnit.adults[0].ohRetirementIncome = 10000.4;
  const normalizedOhio = wholeDollarScenario(ohioFractional);
  assert.equal(normalizedOhio.filingUnit.adults[0].annualQualifyingPension, 10000.4);
  parseScenario(normalizedOhio);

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
    false,
    federalLimits,
  );
  assert.equal(adult.annualQualifyingPension, 0);
  assert.deepEqual(adult.socialSecurityBenefits, { gross: 100.4, taxable: 50.2, nontaxable: 50.2 });
  parseScenario(s);
  assert.deepEqual(wholeDollarScenario(s).filingUnit.adults[0].socialSecurityBenefits, {
    gross: 100.4,
    taxable: 50.2,
    nontaxable: 50.2,
  });
  const fields = fieldsFor("Retirement", s, advanced);
  assert.equal(fields.find(f => f.id === "annualQualifyingPension-1")?.entered, true);
  assert.equal(fields.find(f => f.id === "socialSecurityGross-1")?.entered, true);
});

test("TX head of household and MFJ dependent care match independent 2026 Form 2441 calculations including excluded benefits", () => {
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
  assert.deepEqual(row1, { personId: "dependent-1", ageAtCare: "4", netExpenses: "0" });
  applyCareDrafts(hoh.filingUnit, [{ ...row1, netExpenses: "5999.60" }]);
  assert.deepEqual(hoh.filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 6000 }],
  });
  parseScenario(hoh);
  assert.equal(complete(topicEstimate({ scenario: hoh }, data).home).netYearlyTax, 5291);

  // Sol's TX HoH excluded employer benefits case: $64k wages, $8k care paid, $5k excluded -> $3k net + $5k excluded -> $7,127.
  const excludedCase = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "head-of-household",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 64000, annualHealthPremium: 0 }],
      dependents: [childDependent("dependent-1", 4)],
    },
  });
  // Federal before credits $4,431 - $2,200 CTC + $4,896 FICA = $7,127.
  assert.equal(complete(topicEstimate({ scenario: excludedCase }, data).home).netYearlyTax, 7127);
  applyCareDraft(excludedCase.filingUnit, {
    rows: [{ personId: "dependent-1", ageAtCare: "4", netExpenses: "3000" }],
    excludedBenefits: "5000",
  });
  assert.deepEqual(excludedCase.filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 3000 }],
    excludedDependentCareBenefits: 5000,
  });
  parseScenario(excludedCase);
  assert.equal(complete(topicEstimate({ scenario: excludedCase }, data).home).netYearlyTax, 7127);

  // Partial exclusion: $2,500 gross care, $2,000 excluded -> $500 net, $1,000 reduced cap -> $500 × 35% = $175 credit -> $6,952.
  applyCareDraft(excludedCase.filingUnit, {
    rows: [{ personId: "dependent-1", ageAtCare: "4", netExpenses: "500", incapableOfSelfCare: false }],
    excludedBenefits: "2000",
  });
  assert.equal(complete(topicEstimate({ scenario: excludedCase }, data).home).netYearlyTax, 6952);

  // Invalid excluded benefits rejected; clearing excluded benefits preserves persons.
  assert.throws(
    () =>
      applyCareDraft(excludedCase.filingUnit, {
        rows: [{ personId: "dependent-1", ageAtCare: "4", netExpenses: "500", incapableOfSelfCare: false }],
        excludedBenefits: "-100",
      }),
    error => error instanceof FieldError && error.fieldId === "care-excluded",
  );
  applyCareDraft(excludedCase.filingUnit, {
    rows: [{ personId: "dependent-1", ageAtCare: "4", netExpenses: "500", incapableOfSelfCare: false }],
    excludedBenefits: "",
  });
  assert.equal(excludedCase.filingUnit.dependentCare?.excludedDependentCareBenefits, undefined);
  assert.equal(excludedCase.filingUnit.dependentCare?.persons.length, 1);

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

  // MFJ, $65k + $45k wages, 2 children ages 2 & 5: baseline $12,858; $4k + $2k care (cap $6,000 × 35% = $2,100) -> $10,758.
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
    { personId: "child-2", ageAtCare: "5", netExpenses: "2000", incapableOfSelfCare: false },
  ]);
  parseScenario(mfj);
  assert.equal(complete(topicEstimate({ scenario: mfj }, data).home).netYearlyTax, 10758);
});

test("care person reassignment resets person-specific facts and legacy paScheduleDC stays preserved until valid replacement", () => {
  // Reassigning from child-1 (with residenceTestMet, state age facts, incapacity, itemized DC payments) to child-2 (2 months in home).
  const reassignScenario = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "head-of-household",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
      dependents: [childDependent("child-1", 4, 12), childDependent("child-2", 6, 2)],
      dependentCare: {
        persons: [
          {
            personId: "child-1",
            ageAtCare: 4,
            residenceTestMet: true,
            orAgeOnJanuary1: 3,
            nyAgeAtYearEnd: 4,
            incapableOfSelfCare: true,
            netExpenses: [{ qualifiedDcFacility: true, serviceMonth: 1, amountPaid: 3000 }],
          },
        ],
      },
    },
  });
  // Before reassignment: child-1 qualifies -> $5,291.
  assert.equal(complete(topicEstimate({ scenario: reassignScenario }, data).home).netYearlyTax, 5291);

  const initialRows = careDraftsFromScenario(reassignScenario.filingUnit);
  const reassignedRows = reassignCareDraftRow(reassignScenario.filingUnit, initialRows, 0, "child-2");
  assert.equal(reassignedRows[0].personId, "child-2");
  assert.equal(reassignedRows[0].ageAtCare, "6");
  assert.equal(reassignedRows[0].extra, undefined);
  assert.equal(reassignedRows[0].itemizedExpenses, undefined);
  assert.equal(reassignedRows[0].itemizedSumText, undefined);
  assert.equal(reassignedRows[0].incapableOfSelfCare, undefined);

  applyCareDrafts(reassignScenario.filingUnit, reassignedRows);
  assert.deepEqual(reassignScenario.filingUnit.dependentCare?.persons, [
    { personId: "child-2", ageAtCare: 6, netExpenses: 3000 },
  ]);
  // child-2 lived at home only 2 months and did NOT inherit residenceTestMet: true -> $0 care credit -> $6,341.
  assert.equal(complete(topicEstimate({ scenario: reassignScenario }, data).home).netYearlyTax, 6341);

  // Reassigning to Other qualifying person clears ageAtCare to "".
  const otherRows = reassignCareDraftRow(reassignScenario.filingUnit, reassignedRows, 0, "__other__");
  assert.equal(otherRows[0].personId, "care-person-1");
  assert.equal(otherRows[0].ageAtCare, "");

  // Sol's legacy paScheduleDC case: $3,000 claim stays active until a valid replacement or explicit Clear.
  const legacyScenario = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "head-of-household",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
      dependents: [childDependent("dependent-1", 4)],
      paScheduleDC: { qualifyingExpenses: [3000], receivedFederalCredit: true },
    },
  });
  assert.deepEqual(legacyCareSummary(legacyScenario.filingUnit), { count: 1, total: 3000, excluded: undefined });
  assert.equal(complete(topicEstimate({ scenario: legacyScenario }, data).home).netYearlyTax, 5291);

  const pendingReplacement = nextCarePerson(legacyScenario.filingUnit, [], true);
  assert.equal(pendingReplacement.netExpenses, "");
  applyCareDraft(legacyScenario.filingUnit, {
    rows: [pendingReplacement],
    excludedBenefits: "",
    legacyPending: true,
  });
  assert.ok(legacyScenario.filingUnit.paScheduleDC, "Uncommitted add must preserve paScheduleDC");
  assert.equal(legacyScenario.filingUnit.dependentCare, undefined);
  assert.equal(complete(topicEstimate({ scenario: legacyScenario }, data).home).netYearlyTax, 5291);

  // Attempting to replace a positive legacy claim with $0 fails and keeps paScheduleDC intact.
  assert.throws(
    () =>
      applyCareDraft(legacyScenario.filingUnit, {
        rows: [{ ...pendingReplacement, netExpenses: "0" }],
        excludedBenefits: "",
        legacyPending: true,
      }),
    error => error instanceof FieldError && error.fieldId === "care-expenses-1" && /above \$0/.test(error.message),
  );
  assert.ok(legacyScenario.filingUnit.paScheduleDC);

  // Committing a valid replacement ($3,000) swaps paScheduleDC for dependentCare and keeps $5,291.
  applyCareDraft(legacyScenario.filingUnit, {
    rows: [{ ...pendingReplacement, netExpenses: "3000" }],
    excludedBenefits: "",
    legacyPending: true,
  });
  assert.equal(legacyScenario.filingUnit.paScheduleDC, undefined);
  assert.deepEqual(legacyScenario.filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 3000 }],
  });
  assert.equal(complete(topicEstimate({ scenario: legacyScenario }, data).home).netYearlyTax, 5291);

  // Explicit Clear deletes paScheduleDC completely.
  const clearLegacy = baseScenario({
    home: "US-TX",
    filingUnit: {
      filingStatus: "head-of-household",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
      dependents: [childDependent("dependent-1", 4)],
      paScheduleDC: { qualifyingExpenses: [3000], receivedFederalCredit: true },
    },
  });
  applyCareDraft(clearLegacy.filingUnit, { rows: [], excludedBenefits: "" }, true);
  assert.equal(clearLegacy.filingUnit.paScheduleDC, undefined);
  assert.equal(clearLegacy.filingUnit.dependentCare, undefined);
  assert.equal(complete(topicEstimate({ scenario: clearLegacy }, data).home).netYearlyTax, 6341);
});

test("dependent care validation, filing-unit synchronization (including MFJ->Single/HoH), home changes and share links", () => {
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
    false,
    federalLimits,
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

  // Year-end age 4 -> 5 still fits care at 4. Age 8 doesn't, and the visitor is asked instead of the answer changing.
  const age5 = structuredClone(prevUnit);
  age5.dependents[0].age = 5;
  syncDependentCareWithFilingUnit(prevUnit, age5);
  assert.equal(age5.dependentCare?.persons[0].ageAtCare, 4);
  assert.equal(careAgeProblem(age5), undefined);
  const age8 = structuredClone(prevUnit);
  age8.dependents[0].age = 8;
  syncDependentCareWithFilingUnit(prevUnit, age8);
  assert.equal(age8.dependentCare?.persons[0].ageAtCare, 4);
  assert.match(careAgeProblem(age8) ?? "", /age when cared for is 4, which doesn’t fit age 8/);

  // MFJ -> Single / HoH drops adult-1 (as well as adult-2) from both saved dependentCare.persons and carePending drafts.
  const mfjWithSpouse = structuredClone(s.filingUnit);
  mfjWithSpouse.dependentCare = {
    persons: [
      { personId: "adult-1", ageAtCare: 36, incapableOfSelfCare: true, netExpenses: 3000 },
      { personId: "child-1", ageAtCare: 4, netExpenses: 2000 },
    ],
  };
  const switchedToSingle = structuredClone(mfjWithSpouse);
  switchedToSingle.filingStatus = "single";
  switchedToSingle.adults = [switchedToSingle.adults[0]];
  syncDependentCareWithFilingUnit(mfjWithSpouse, switchedToSingle);
  assert.deepEqual(switchedToSingle.dependentCare?.persons, [{ personId: "child-1", ageAtCare: 4, netExpenses: 2000 }]);
  const syncedSpouseDrafts = syncCareDraftRows(mfjWithSpouse, switchedToSingle, careDraftsFromScenario(mfjWithSpouse));
  assert.deepEqual(
    syncedSpouseDrafts.map(r => r.personId),
    ["child-1"],
  );

  // MFJ -> HoH when adult-1 was the only care person deletes dependentCare completely.
  const mfjOnlyAdult1 = structuredClone(s.filingUnit);
  mfjOnlyAdult1.dependentCare = {
    persons: [{ personId: "adult-1", ageAtCare: 36, incapableOfSelfCare: true, netExpenses: 3000 }],
  };
  const switchedToHoh = structuredClone(mfjOnlyAdult1);
  switchedToHoh.filingStatus = "head-of-household";
  switchedToHoh.adults = [switchedToHoh.adults[0]];
  syncDependentCareWithFilingUnit(mfjOnlyAdult1, switchedToHoh);
  assert.equal(switchedToHoh.dependentCare, undefined);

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
  const careDraft = careDraftFromScenario(itemized.filingUnit);
  assert.equal(careDraft.rows[0].netExpenses, "500");
  assert.equal(careDraft.excludedBenefits, "1000");
  applyCareDraft(itemized.filingUnit, careDraft);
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
