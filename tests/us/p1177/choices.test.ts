import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { changeHome, filingUnitSchema, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { undoableChange } from "../../../src/us/ui/cleared.ts";
import { removePeople, rosterOf } from "../../../src/us/ui/people.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, clearStaleAnswers, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft } from "../../../src/us/ui/wages/draft.ts";
import { readFilingUnit, savedEntries } from "../../../src/us/ui/wages/fields.ts";

// Exercise the questions the form actually offers. The oracle below reads the saved JSON,
// including hidden answers. The oracle has no dependency on the notice builder.
const view = viewSchema.parse({});
const care = { total: 1000, possibleQuality: 1000 };
const membership = new Set(["dependent-2"]);
const parcel = {
  incomplete: false,
  towns: [{ id: "town", label: "Town", equalizationRatio: 1, stateEducationTaxPerThousand: 2 }],
};
function questions(s: UsScenario) {
  return topicNames.flatMap(topic =>
    fieldsFor(topic, s, view, undefined, false, undefined, care, parcel, membership)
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
    orWfhdcHouseholdMember: "true",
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
  const single = tenure === "renter" && ["US-AZ", "US-RI", "US-WV"].includes(home);
  const alone = single && home === "US-AZ";
  const s = parseScenario({
    country: "US",
    year: 2026,
    home,
    tenure,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    household: { annualMiles: 0, annualTaxableSpending: 0 },
    filingUnit: {
      filingStatus: single ? "single" : "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: (single ? [70] : [70, 60]).map((age, i) => ({
        id: `adult-${i + 1}`,
        age,
        grossAnnualWages: 30000,
        eligibleSsn: true,
        annualQualifyingPension: 20000,
        ...(["US-WI", "US-MD"].includes(home) && { legallyBlind: true }),
        ...(home === "US-CT" && {
          socialSecurityBenefits: { gross: 1000, taxable: 500, nontaxable: 500 },
          railroadEquivalentBenefits: { gross: 1000, taxable: 500 },
        }),
      })),
      dependents: (alone ? [] : [5, home === "US-HI" ? 0 : 8]).map((age, i) => ({
        id: `dependent-${i + 1}`,
        age,
        grossIncome: 100,
        relationship: "child",
        eligibleSsn: true,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
        monthsInHome: single && home === "US-RI" ? 0 : 12,
        fullTimeStudent: false,
        permanentlyDisabled: false,
      })),
      ...(!alone && { dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 5, netExpenses: 1000 }] } }),
      ...(home === "US-NM" && {
        nmPitRc: {
          qualifyingCare: { "dependent-1": [{ days: 5, dailyFee: 8 }], "care-1": [{ days: 10, dailyFee: 0 }] },
        },
      }),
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
          ksHomestead: { svrQualification: "none" },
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
    ilEligiblePropertyTax: "IL eligible tax",
    maEligiblePropertyTax: "MA eligible tax",
    maWaterSewer: "water and sewer",
    meEligiblePropertyTax: "ME eligible tax",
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
function disappeared(before: unknown, after: unknown, question = "", key = ""): string[] {
  if (before === undefined || ["year", "home", "mixedPensions"].includes(key)) return [];
  // Direct care edits can change a statement, but must not silently remove a row.
  if (key === "qualifyingCare" && ["nmDays", "nmFee"].includes(question) && before && typeof before === "object") {
    const remaining = after && typeof after === "object" ? after : {};
    return Object.entries(before).some(([id, rows]) => rows.length > (Reflect.get(remaining, id)?.length ?? 0))
      ? [key]
      : [];
  }
  // The gross and split share one reset. A switch to worksheet mode also replaces this record.
  if (key === "socialSecurityBenefits" && after === undefined) return [key];
  if (["nmCoveredQuarters", "orWbfHours", "qualifyingCare"].includes(key))
    return isDeepStrictEqual(before, after) ? [] : [key];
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
    return disappeared(v, current, question, k);
  });
}

const controlName = (id: string) => id.replace(/(?:-\d+)+$/, "");

// Collect literal field declarations even when no example exposes them. Resolve generated names
// separately on fresh households, without using the edited scenarios, savedEntries or their filters.
function definedControls() {
  const ids = new Set<string>(["home", "filing"]);
  const source = (part: string) =>
    readFileSync(new URL(`../../../src/us/ui/${part}/fields.ts`, import.meta.url), "utf8");
  const wages = source("wages");
  const topics = source("topics");
  for (const match of (wages + topics).matchAll(
    /(?:\b(?:numberField|field|check|choice|numeric|shared|scoped|receipt|yesNo)\(|\bid:)\s*["'`]([\w-]+?)(?:-\$\{(?:n|i \+ 1)\})?["'`](?!\s*\+)/g,
  )) {
    const id = match[1];
    if (!["premium-tier", "gallons", "meRegular", "nhDp8Rates"].includes(id)) ids.add(id);
  }
  for (const [, facts] of wages.matchAll(/const (?:creditFacts|otherFacts) = \{([^}]+)\}/g))
    for (const [, key] of facts.matchAll(/(\w+):/g)) ids.add(key);
  for (const home of jurisdictionSchema.options)
    for (const tenure of ["owner", "renter"] as const) {
      const s = household([25000], [70], [0, 5]);
      s.home = home;
      s.tenure = tenure;
      s.filingUnit.adults[0].annualQualifyingPension = 10000;
      for (const topic of topicNames)
        for (const field of fieldsFor(topic, s, view, undefined, false, undefined, care, parcel, membership))
          if (field.set) ids.add(controlName(field.id));
    }
  return ids;
}

const data = productionYear(2026);

test("calculator cleanup of a stale Maine provider split identifies the lost answers for Undo", () => {
  const before = household([52000, 41000], [42, 39], [3, 6]);
  before.home = "US-ME";
  const unit = before.filingUnit;
  unit.dependents[0].monthsInHome = 4;
  unit.dependentCare = {
    persons: [
      { personId: "child-1", ageAtCare: 3, netExpenses: 2400 },
      { personId: "child-2", ageAtCare: 6, netExpenses: 600 },
    ],
  };
  unit.meCareProviderExpenses = { regular: 1800, star5: 1200 };
  const next = structuredClone(before);
  const estimate = topicEstimate({ scenario: next }, data, []);
  assert.ok(clearStaleAnswers(next, estimate));
  assert.equal(next.filingUnit.meCareProviderExpenses, undefined);
  const change = undoableChange({ draft: { scenario: before, defaults: [] } }, next);
  assert.ok(change);
  assert.match(change.message, /ME regular and Star 5 care expenses/);
  assert.deepEqual(acceptDraft(change.snapshot.draft).draft.scenario, before);
});

test("every parent choice names all discarded answers and Undo restores the saved JSON", { timeout: 30000 }, () => {
  const failures = new Set<string>();
  const covered = new Set<string>();
  let edits = 0;
  const choicesSeen = new Set<string>();
  const choicesChanged = new Set<string>();
  const exercised = new Set<string>();
  const required = definedControls();
  for (const id of ["hiGestationPresence", "wvSurvivor", "dependent-income", "nmDays", "nmFee"])
    assert.ok(required.has(id), `Missing page control: ${id}`);
  for (const home of jurisdictionSchema.options)
    for (const tenure of ["owner", "renter"] as const) {
      const { before, own } = answered(home, tenure);
      const saved = structuredClone(before);
      function check(id: string, next: UsScenario) {
        edits++;
        const question = controlName(id);
        exercised.add(question);
        if (question === "wages" && (next.home === "US-NH" || next.home === "US-ME")) {
          const estimate = topicEstimate({ scenario: next }, data, []);
          const parcelBeforeReply = structuredClone(next.nhHomesteadRelief);
          if (estimate.clearStaleNhDp8 && parcelBeforeReply) covered.add("wages inactive parcel");
          clearStaleAnswers(next, estimate);
          if (next.tenure === "owner") assert.deepEqual(next.nhHomesteadRelief, parcelBeforeReply);
        }
        const lost = disappeared(before, next, question).filter(
          k =>
            k !== question &&
            !own.get(id)?.includes(k) &&
            !(question.startsWith("socialSecurity") && k === "socialSecurityBenefits") &&
            !(question === "socialSecurityNontaxable" && k === "nontaxable"),
        );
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
        if (change) assert.deepEqual(acceptDraft(change.snapshot.draft).draft.scenario, saved, id);
      }
      for (const { topic, field: f } of questions(before)) {
        if (f.choices) choicesSeen.add(f.id);
        const choices = f.choices?.map(([v]) => v) ?? ["0", "2100"];
        for (const value of new Set([...choices, ""])) {
          if (value === f.entry) continue;
          let next = structuredClone(before);
          try {
            const reset = !value && f.clearGroup && !f.hideClear ? f.clearGroup : [f.id];
            applyTopicPending(
              topic,
              next,
              view,
              new Map(reset.map(id => [id, value])),
              false,
              undefined,
              care,
              parcel,
              membership,
            );
            next = parseScenario(next);
          } catch (error) {
            // A refused combination never reaches a save. Every list must still have a successful edit.
            if (error instanceof FieldError || error instanceof z.ZodError) continue;
            throw error;
          }
          if (f.id === "hiGestationPresence-2")
            assert.equal(
              next.filingUnit.dependents[1].hiGestationPresence,
              value === "" ? undefined : value === "true",
            );
          if (f.id === "wvSurvivor-1") assert.equal(next.filingUnit.adults[0].wvSurvivor, value || undefined);
          if (!value && (f.id === "nmDays-1-1" || f.id === "nmFee-1-1")) {
            const rows = next.filingUnit.nmPitRc?.qualifyingCare;
            assert.equal(rows?.["dependent-1"], undefined);
            assert.deepEqual(rows?.["care-1"], [{ days: 10, dailyFee: 0 }]);
            covered.add(`reset ${f.id}`);
          }
          if (isDeepStrictEqual(next, before)) continue;
          if (f.choices) choicesChanged.add(f.id);
          check(f.id, next);
        }
      }
      if (home === "US-OR") {
        const id = "orWfhdcHouseholdMember-2";
        const next = structuredClone(before);
        for (const value of ["false", "", "true"]) {
          applyTopicPending(
            "Dependent care",
            next,
            view,
            new Map([[id, value]]),
            false,
            undefined,
            care,
            parcel,
            membership,
          );
          assert.equal(next.filingUnit.dependents[1].orWfhdcHouseholdMember, value ? value === "true" : undefined);
          const removed = structuredClone(next);
          removePeople(removed, ["dependent-2"]);
          const change = undoableChange({ draft: { scenario: next, defaults: [] } }, removed);
          assert.ok(change);
          assert.deepEqual(acceptDraft(change.snapshot.draft).draft.scenario, next);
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
          if (name.startsWith("dependent-income-"))
            assert.equal(next.filingUnit.dependents[Number(name.split("-").at(-1)) - 1].grossIncome, value);
          if (!isDeepStrictEqual(next, before)) check(name, next);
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
    "nmDays qualifyingCare",
    "nmFee qualifyingCare",
    "reset nmDays-1-1",
    "reset nmFee-1-1",
    "wages inactive parcel",
    "filing caRenterEligible",
    "njPropertyPayments njTaxableRecovery",
  ])
    assert.ok(covered.has(pair), pair);
  assert.ok(edits > 10000);
  assert.deepEqual(
    [...required].filter(id => !exercised.has(id)),
    [],
  );
  assert.deepEqual([...failures], []);
});
