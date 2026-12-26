import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { changeHome, filingUnitSchema, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { undoableChange } from "../../../src/us/ui/cleared.ts";
import { removePeople, rosterOf } from "../../../src/us/ui/people.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft } from "../../../src/us/ui/wages/draft.ts";
import { readFilingUnit, savedEntries } from "../../../src/us/ui/wages/fields.ts";

// Exercise the questions the form actually offers. The oracle below reads the saved JSON,
// including hidden answers. The oracle has no dependency on the notice builder.
const view = viewSchema.parse({});
const care = { total: 1000, possibleQuality: 1000 };
const parcel = {
  incomplete: false,
  towns: [{ id: "town", label: "Town", equalizationRatio: 1, stateEducationTaxPerThousand: 2 }],
};
function questions(s: UsScenario) {
  return topicNames.flatMap(topic =>
    fieldsFor(topic, s, view, undefined, false, undefined, care, parcel)
      .filter(f => f.set)
      .map(field => ({ topic, field })),
  );
}

// Pick answers that open additional questions. The pension classifications for KS and NE
// stay blank so the separate exempt amounts are editable.
const examples = new Map(
  Object.entries({
    dcEligible: "all",
    subsidy: "subsidized",
    priorDcOwnerMonths: "1",
    miNoMove: "false",
    neCertified: "no",
    treatment: "after-tax",
    inPension: "parts",
    idPension: "railroad",
    orPension: "federal",
    ksPension: "",
    nePension: "",
    orWbfMethod: "",
    ndPensionExclusions: "",
    orWbfHours: "0",
    premium: "2000",
    annualPropertyBill: "3000",
    njPropertyPayments: "200",
    cityEffectivePercentOfGross: "2",
    paTaxablePension: "500",
    nyDisabilityPay: "500",
    nyDisabilityLine5: "200",
    disabilityLine1h: "500",
    orTotalService: "12",
    ohPriorRetirementRecipient: "both",
    ohPriorDistributionRecipient: "both",
  }),
);
function answered(home: UsScenario["home"], tenure: UsScenario["tenure"]) {
  const s = parseScenario({
    country: "US",
    year: 2026,
    home,
    tenure,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    household: { annualMiles: 0, annualTaxableSpending: 0 },
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: [70, 60].map((age, i) => ({
        id: `adult-${i + 1}`,
        age,
        grossAnnualWages: 30000,
        eligibleSsn: true,
        annualQualifyingPension: 20000,
      })),
      dependents: [5, 8].map((age, i) => ({
        id: `dependent-${i + 1}`,
        age,
        relationship: "child",
        eligibleSsn: true,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
        monthsInHome: 12,
        fullTimeStudent: false,
        permanentlyDisabled: false,
      })),
      dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 5, netExpenses: 1000 }] },
      ...(home === "US-NM" && { nmPitRc: { qualifyingCare: { "dependent-1": [{ days: 5, dailyFee: 8 }] } } }),
      ...(home === "US-MA" && { maForm1: { assessedSpouseCount: 2 } }),
    },
    ...(home === "US-OR" && { orWbfHours: { "adult-2": [30, 40] } }),
    ...(home === "US-KS" &&
      tenure === "owner" && {
        homeOverrides: {
          home,
          year: 2026,
          annualPropertyBill: 3000,
          ksPriorYearRefundReceived: true,
          ksPriorYearRefundAwarded: true,
        },
      }),
  });
  // Identify each control's own storage from what entering it adds, before changing parents.
  const own = new Map<string, string[]>();
  for (;;) {
    const previous = own.size;
    for (const { field: f } of questions(s)) {
      // Paired day/fee entries are seeded together above. Social Security has a single group reset.
      if (own.has(f.id) || f.entered || f.clearGroup || f.id.startsWith("socialSecurity")) continue;
      const prior = structuredClone(s);
      const key = f.id.replace(/-\d+$/, "");
      const answer = examples.get(key) ?? f.choices?.[0]?.[0] ?? "1";
      if (answer) f.set?.(answer);
      // Every child has an explicit No when the list is empty. Resetting one also resets the other.
      own.set(
        f.id,
        disappeared(s, prior).filter(k => k !== "neForm7203CertifiedChildIds"),
      );
    }
    if (previous === own.size) break;
  }
  return { before: acceptDraft({ scenario: s, defaults: [] }).draft.scenario, own };
}

const descriptions = new Map(
  Object.entries({
    claimantId: "claimant",
    nmCoveredQuarters: "NM covered quarters",
    azLotForm201: "lot tax",
    deductiblePropertyTaxPaid: "deductible tax paid",
    eligibleGeneralPropertyTax: "general property tax",
    inLakeResidentialCreditClaimed: "Lake County residential credit",
    maEligiblePropertyTax: "MA eligible tax",
    maWaterSewer: "water and sewer",
    miHomesteadTaxableValueExcludingFarmland: "homestead taxable value",
    qualifyingPropertyTaxPaid: "PA-1000 eligible tax",
    wvSctcTax: "SCTC-A tax",
    town: "town",
    equalizationRatio: "town",
    stateEducationTaxPerThousand: "town",
    assessedValueAfterExemptions: "assessment",
    qualifyingHomesteadPercent: "share",
    annualPropertyBill: "property tax bill",
    propertyReliefAlreadyIncluded: "property relief included in bill",
    annualMortgageInterest: "mortgage interest",
    neForm7203CertifiedChildIds: "NE certified children",
    rentShare: "DC monthly rent share",
    annualRentalSupplement: "Title III supplement",
    eligibleClaimantIds: "DC qualifying payers",
    qualifyingCare: "signed days and daily fees",
    orWbfHours: "assessable hours",
    ohPriorRetirementRecipient: "retirement credit recipient",
    ohPriorDistributionRecipient: "distribution credit recipient",
    ohAnnualLumpSumCarryforward: "annual carryforward",
    meCareProviderExpenses: "regular and Star 5",
    caRenterEligible: "CA renter eligibility",
    ksPriorYearRefundReceived: "prior-year refund received",
    ksPriorYearRefundAwarded: "prior-year refund award",
    njEmbeddedRelief: "NJ relief included in the bill",
  }),
);
function disappeared(before: unknown, after: unknown, key = ""): string[] {
  if (before === undefined || ["year", "home", "mixedPensions"].includes(key)) return [];
  // Records indexed by person can lose a row while the rest of the record survives.
  if (["qualifyingCare", "nmCoveredQuarters", "orWbfHours"].includes(key))
    return JSON.stringify(before) === JSON.stringify(after) ? [] : [key];
  if (
    after === undefined &&
    (descriptions.has(key) ||
      !before ||
      typeof before !== "object" ||
      Array.isArray(before) ||
      !Object.keys(before).length)
  )
    return [key];
  if (!before || typeof before !== "object" || (Array.isArray(before) && key !== "adults" && key !== "dependents"))
    return [];
  return Object.entries(before).flatMap(([k, v]) => {
    const current = after && typeof after === "object" ? Reflect.get(after, k) : undefined;
    if (Array.isArray(before) && k === "1" && key === "adults" && !current) return []; // The removed row is itself the action.
    return disappeared(v, current, k);
  });
}

test("every parent choice names all discarded answers and Undo restores the saved JSON", { timeout: 30000 }, () => {
  const failures = new Set<string>();
  const covered = new Set<string>();
  let edits = 0;
  const choicesSeen = new Set<string>();
  const choicesChanged = new Set<string>();
  for (const home of jurisdictionSchema.options)
    for (const tenure of ["owner", "renter"] as const) {
      const { before, own } = answered(home, tenure);
      const saved = JSON.stringify(before);
      function check(id: string, next: UsScenario) {
        edits++;
        const question = id.replace(/-\d+$/, "");
        const lost = disappeared(before, next).filter(k => k !== question && !own.get(id)?.includes(k));
        const change = undoableChange({ draft: { scenario: before, defaults: [] } }, next, undefined, id);
        if (!lost.length) {
          if (change && !/PropertyBill$/.test(id) && !["home", "filing", "tenure"].includes(id))
            failures.add(`${home} direct ${id}: ${change.message}`);
          return;
        }
        const message = change?.message.toLowerCase() ?? "";
        for (const key of lost) {
          const expected =
            descriptions.get(key) ?? key.replace("ComparisonPropertyBill", "ComparisonBill").replace(/([A-Z])/g, " $1");
          if (!message.includes(expected.toLowerCase())) failures.add(`${home} ${id} lost ${key} in ${message}`);
          covered.add(`${question} ${key}`);
        }
        if (change) assert.equal(JSON.stringify(acceptDraft(change.snapshot.draft).draft.scenario), saved, id);
      }
      for (const { topic, field: f } of questions(before)) {
        if (f.choices) choicesSeen.add(f.id);
        const choices = f.choices?.map(([v]) => v) ?? ["0", "2100"];
        for (const value of [...choices, ""]) {
          if (value === f.entry || f.clearGroup || f.id.startsWith("socialSecurity")) continue;
          let next = structuredClone(before);
          try {
            applyTopicPending(topic, next, view, new Map([[f.id, value]]), false, undefined, care, parcel);
            next = parseScenario(next);
          } catch (error) {
            // A refused combination never reaches a save. Every list must still have a successful edit.
            if (error instanceof FieldError || error instanceof z.ZodError) continue;
            throw error;
          }
          if (f.choices && JSON.stringify(next) !== saved) choicesChanged.add(f.id);
          check(f.id, next);
        }
      }
      const entries = savedEntries(before);
      for (const [name, entry] of Object.entries(entries)) {
        if (name === "home") {
          // Exercise each origin and each destination in both tenures.
          const states = jurisdictionSchema.options;
          check(name, changeHome(before, states[(states.indexOf(home) + 1) % states.length]));
          continue;
        }
        const options =
          name === "filing"
            ? ["single", "head-of-household"]
            : name.startsWith("relationship-")
              ? filingUnitSchema.shape.dependents.element.shape.relationship.options
              : typeof entry === "boolean"
                ? [!entry]
                : [0, 1];
        for (const value of options) {
          if (value === entry) continue;
          const next = structuredClone(before);
          if (name === "filing") removePeople(next, ["adult-2"]);
          next.filingUnit = readFilingUnit(
            next.filingUnit,
            k => (k === name ? value : entries[k]),
            rosterOf(next.filingUnit),
          );
          check(name, next);
        }
      }
    }
  assert.deepEqual(
    [...choicesSeen].filter(id => !choicesChanged.has(id)),
    [],
  );
  // Anchor the sweep to independent examples, including both sibling and nested amounts.
  for (const pair of [
    "neCertified neForm7203CertifiedChildIds",
    "premium neEligibleHealthPremium",
    "dcEligible rentShare",
    "annualQualifyingPension njGrossPension",
    "annualQualifyingPension njTaxablePension",
    "inPension military",
    "ndPensionExclusions railroad",
    "nyPension nyDisabilityOverlap",
    "paTaxablePension paLocalTaxablePension",
    "months meCareProviderExpenses",
    "filing caRenterEligible",
    "njPropertyPayments njTaxableRecovery",
  ])
    assert.ok(covered.has(pair), pair);
  assert.ok(edits > 10000);
  assert.deepEqual([...failures], []);
});
