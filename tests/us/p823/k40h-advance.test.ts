import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { changeHome } from "../../../src/us/contracts/household.ts";
import type { Covered } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import type { KansasClaim } from "../../../src/us/engine/state/ks/homestead.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./k40h-advance-golden.json" with { type: "json" };
import settlements from "./settlements.json" with { type: "json" };
import transitions from "./transitions.json" with { type: "json" };

const launch = loadProfiles(2026);
let year: ReturnType<typeof productionYear>;
let ksData: ReturnType<typeof productionYear>;
let calculateCredits: ReturnType<typeof createStateCreditCalculator>;

test.beforeEach(() => {
  year = productionYear(2026);
  ksData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-KS") };
  calculateCredits = createStateCreditCalculator({ federalData: year.federal });
});

function scenario(id: string, tenure: "owner" | "renter" = "owner") {
  const profile = launch.profiles.find(p => p.id === id);
  assert.ok(profile);
  return profileScenario(profile, tenure, "US-KS");
}

function price(unit: ReturnType<typeof scenario>, claim?: KansasClaim) {
  return calculateHousehold(unit, ksData, claim && { ksHomestead: { year: 2026, claim } }).results[0];
}

function ksCredit(result: ReturnType<typeof price>) {
  assert.equal(result.incomeTax.status, "complete", JSON.stringify(result.incomeTax));
  const credit = result.incomeTax.value.stateTaxes
    .flatMap(t => t.refundableCredits)
    .find(c => c.programId === "ks-homestead-deferred");
  assert.ok(credit);
  return credit;
}

function repayment(result: ReturnType<typeof price>) {
  assert.equal(result.incomeTax.status, "complete", JSON.stringify(result.incomeTax));
  return result.incomeTax.value.stateTaxes[0].returnLines["credit:ks-homestead-deferred:repayment"] ?? 0;
}

function assertGap(result: Covered<unknown>, path: string, issueFragment = "/issues/736") {
  assert.equal(result.status, "incomplete");
  assert.ok(
    result.gaps.some(g => g.path === path && g.reason.includes(issueFragment)),
    JSON.stringify(result.gaps),
  );
}

function filedClaim(
  unit: ReturnType<typeof scenario>,
  claim?: KansasClaim,
  inputOverrides?: Partial<ReturnType<typeof price>["inputs"]>,
) {
  // Price the K-40 base and schedule on a clean working-age clone when the probe sets adult flags like legallyBlind.
  const cleanUnit = structuredClone(unit);
  for (const adult of cleanUnit.filingUnit.adults) {
    if (adult.legallyBlind) adult.legallyBlind = false;
    if (adult.age >= 65) adult.age = 60;
  }
  const {
    quantities,
    results: [row],
  } = calculateHousehold(cleanUnit, ksData, {
    ksHomestead: {
      year: unit.year,
      claim: { federalEitcReceived: 0, eligibleGeneralPropertyTax: 0, refundAdvance: 0 },
    },
  });
  assert.equal(quantities.workers.status, "complete");
  assert.equal(row.incomeTax.status, "complete");
  const { stateReturn, federal, elections } = row.incomeTax.value;
  const inputs = { ...row.inputs, ...inputOverrides };
  if (claim === undefined) delete inputs.ksHomestead;
  else inputs.ksHomestead = claim;
  const input = {
    filingUnit: unit.filingUnit,
    workers: quantities.workers.value,
    quantities,
    data: ksData.jurisdictions[0],
    elections,
    base: stateReturn.bases[0],
    federal: { pass: "final" as const, lines: federal },
    jurisdictionInputs: inputs,
    federalCareSource: "filed" as const,
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  return calculateCredits({ ...input, schedule: schedule.value });
}

const noRefund = { priorYearRefundAwarded: false };
const noRefundOrEitc = { ...noRefund, federalEitcReceived: 0 };
const noRefundReason = /\$0 Kansas advance.*no 2025 refund was awarded.*K-40H, K-40PT or K-40SVR/;

function assertAdvanceGap(unit: ReturnType<typeof scenario>, claim?: KansasClaim) {
  assertGap(price(unit, claim).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(unit, claim), "ksHomestead.refundAdvance");
}

function disclosure(result: ReturnType<typeof price>) {
  const line = result.tax.lines.find(line => line.id === "state-income");
  assert.ok(line && "assumption" in line && line.assumption);
  assert.ok(line.evidence.some(e => e.estimated && e.derivation === line.assumption));
  assert.equal(ksCredit(result).evidence.derivation, line.assumption);
  return line.assumption;
}

test("Only the launch single owner supplies no prior refund and discloses the zero on a net bill", () => {
  const base = scenario("single");
  const billEdit = launch.editableInputs.edits.find(e => e.id === "property-bill");
  assert.ok(billEdit);
  const edited = editedScenario(base, billEdit);
  assert.ok(!("invalid" in edited));

  const home = price(base);
  assert.equal(home.tax.status, "complete");
  assert.equal(home.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.homeSigned.toFixed(2));
  assert.equal(ksCredit(home).evidence.estimated, false);

  assert.equal(edited.homeOverrides?.ksPriorYearRefundAwarded, false);
  assert.equal(scenario("single", "renter").homeOverrides?.ksPriorYearRefundAwarded, undefined);
  const net = price(edited);
  assert.match(disclosure(net), noRefundReason);
  const noHistory = structuredClone(edited);
  delete noHistory.homeOverrides?.ksPriorYearRefundAwarded;
  assertAdvanceGap(noHistory);
  assertAdvanceGap(noHistory, { priorYearRefundAwarded: true });
  assert.equal(
    price(noHistory, { priorYearRefundAwarded: true, refundAdvance: 0 }).tax.netYearlyTax,
    net.tax.netYearlyTax,
  );
  assert.equal(net.tax.status, "complete");
  assert.equal(net.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.netBill6000Signed.toFixed(2));
  const credit = ksCredit(net);
  assert.equal(credit.amount, golden.singleOwnerNetBill.netBill6000Award);
  assert.equal(repayment(net), golden.singleOwnerNetBill.netBill6000Repayment);
  assert.equal(credit.evidence.estimated, true);
  assert.equal(credit.evidence.basis, "derived");
  for (const id of ["p823-ks-79-4521", "p823-ks-79-4502", "p823-ks-79-4508a", "p4-mw-r1-ks-refunds"]) {
    assert.ok(credit.evidence.sources.includes(id), `missing source ${id}`);
  }

  // Standalone filed-lines path also defaults cleanly, including when annualOwnerTax is missing.
  const filed = filedClaim(edited, noRefund);
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:applied"], 0);
  assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:repayment"] ?? 0, 0);
  const filedCredit = filed.value.refundableCredits.find(c => c.programId === "ks-homestead-deferred");
  assert.equal(filedCredit?.evidence.estimated, true);

  assert.match(filedCredit?.evidence.derivation ?? "", noRefundReason);
  const filedMissingBill = filedClaim(edited, noRefund, {
    annualOwnerTax: { status: "missing", unit: "USD/year", reason: "unentered bill" },
  });
  assert.equal(filedMissingBill.status, "complete");
  assert.equal(filedMissingBill.value.returnLines["credit:ks-homestead-deferred:applied"], 0);

  // Explicit refundAdvance: 0 skips the assumption (stays published, not estimated).
  const explicitZero = price(edited, { refundAdvance: 0 });
  assert.equal(explicitZero.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.netBill6000Signed.toFixed(2));
  assert.equal(ksCredit(explicitZero).evidence.estimated, false);
  assert.equal(ksCredit(explicitZero).assumption, undefined);
  assert.ok(edited.homeOverrides);
  edited.homeOverrides.ksRefundAdvance = 200;
  assert.equal(repayment(price(edited)), 200);
  assert.equal(ksCredit(price(edited)).assumption, undefined);
  assert.equal(repayment(price(edited, { refundAdvance: 0 })), 0);

  // Gross bill edit (propertyReliefAlreadyIncluded: false) also completes without the assumption.
  const grossEdit = launch.editableInputs.edits.find(e => e.id === "property-bill-before-relief");
  assert.ok(grossEdit);
  const grossScenario = editedScenario(base, grossEdit);
  assert.ok(!("invalid" in grossScenario));
  const gross = price(grossScenario);
  assert.equal(gross.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.netBill6000Signed.toFixed(2));
  assert.equal(ksCredit(gross).evidence.estimated, false);

  // Non-home KS column is unaffected by another home state's net property bill override.
  const away = changeHome(base, "US-MO");
  const twoStates = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-MO", "US-KS"].includes(j.jurisdiction)),
  };
  const ksColBase = calculateHousehold(away, twoStates).results.find(r => r.jurisdiction === "US-KS");
  away.homeOverrides = { home: "US-MO", year: 2026, annualPropertyBill: 6000, propertyReliefAlreadyIncluded: true };
  const ksColEdited = calculateHousehold(away, twoStates).results.find(r => r.jurisdiction === "US-KS");
  assert.ok(ksColBase && ksColEdited);
  assert.equal(ksColEdited.tax.status, "complete");
  assert.equal(ksColEdited.tax.netYearlyTax, ksColBase.tax.netYearlyTax);
  assert.equal(ksCredit(ksColEdited).evidence.estimated, false);
});

test("Saved Kansas advance facts stay with the owner, home and actual bill", () => {
  const owner = scenario("single");
  owner.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 6000, ksRefundAdvance: 200 };
  assert.equal(repayment(price(owner)), 200);
  assert.equal(changeHome(owner, "US-MO").homeOverrides, undefined);
  const misplaced = {
    ...owner,
    home: "US-MO" as const,
    homeOverrides: { ...owner.homeOverrides, home: "US-MO" as const },
  };
  assert.throws(() => price(misplaced), /require a Kansas home/);
  delete owner.homeOverrides.annualPropertyBill;
  assert.throws(() => price(owner), /requires an actual bill/);
  delete owner.homeOverrides.ksRefundAdvance;
  owner.homeOverrides.ksPriorYearRefundAwarded = false;
  owner.tenure = "renter";
  assert.throws(() => price(owner), /requires owner tenure/);
});

test("Adult ages 55, 56 and 57 cannot establish a zero advance on either spouse", () => {
  // Age 55 (born 1971): ineligible in both 2025 and 2026.
  const age55 = scenario("single");
  age55.filingUnit.adults[0].age = 55;
  age55.filingUnit.adults[0].grossAnnualWages = 20000;
  age55.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 3000, propertyReliefAlreadyIncluded: true };
  assertAdvanceGap(age55, { federalEitcReceived: 0 });
  const r55 = price(age55, noRefundOrEitc);
  assert.equal(ksCredit(r55).amount, 0);
  assert.equal(ksCredit(r55).evidence.estimated, true);
  const f55 = filedClaim(age55, noRefundOrEitc);
  assert.equal(f55.status, "complete");
  assert.equal(f55.value.returnLines["credit:ks-homestead-deferred:applied"], 0);

  // Age 56 (born 1970): eligible in 2026 (born before Jan 1, 1971), ineligible in 2025 (not born before Jan 1, 1970).
  const age56 = structuredClone(age55);
  age56.filingUnit.adults[0].age = 56;
  assertAdvanceGap(age56, { federalEitcReceived: 0 });
  const r56 = price(age56, noRefundOrEitc);
  assert.equal(ksCredit(r56).amount, golden.newlyEligibleAge56.defaultAdvanceAward);
  assert.equal(r56.tax.netYearlyTax?.toFixed(2), golden.newlyEligibleAge56.defaultAdvanceSigned.toFixed(2));
  assert.equal(ksCredit(r56).evidence.estimated, true);
  assert.match(disclosure(r56), noRefundReason);
  // With a user-entered homeValue (published/user-entered), estimated: true comes strictly from the $0 advance assumption.
  const age56UserHome = structuredClone(age56);
  age56UserHome.household.homeValue = 250000;
  assert.equal(ksCredit(price(age56UserHome, noRefundOrEitc)).evidence.estimated, true);
  assert.equal(ksCredit(price(age56UserHome, { federalEitcReceived: 0, refundAdvance: 0 })).evidence.estimated, false);
  const f56 = filedClaim(age56, noRefundOrEitc);
  assert.equal(f56.status, "complete");
  assert.equal(f56.value.returnLines["credit:ks-homestead-deferred:applied"], 315);
  assert.ok(f56.value.refundableCredits.some(c => noRefundReason.test(c.evidence.derivation ?? "")));

  // A known zero leaves the separate EITC question open.
  assertGap(price(age56, noRefund).incomeTax, "ksHomestead.federalEitcReceived");
  assertGap(filedClaim(age56, noRefund), "ksHomestead.federalEitcReceived");

  // Income above the current limit cannot establish a zero advance.
  const age56High = scenario("single");
  age56High.filingUnit.adults[0].age = 56;
  age56High.homeOverrides = {
    home: "US-KS",
    year: 2026,
    annualPropertyBill: 6000,
    propertyReliefAlreadyIncluded: true,
  };
  assertAdvanceGap(age56High);
  assert.equal(ksCredit(price(age56High, noRefund)).amount, 0);
  assert.equal(ksCredit(price(age56High, noRefund)).evidence.estimated, true);

  // Age 57 (born 1969): eligible in 2025 -> keeps refundAdvance gap at low income, high income, and >$350k home.
  const age57 = structuredClone(age55);
  age57.filingUnit.adults[0].age = 57;
  assertGap(price(age57, { federalEitcReceived: 0 }).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(age57, { federalEitcReceived: 0 }), "ksHomestead.refundAdvance");

  const age57High = structuredClone(age56High);
  age57High.filingUnit.adults[0].age = 57;
  assertGap(price(age57High).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(age57High), "ksHomestead.refundAdvance");

  const age57OverCeiling = structuredClone(age57);
  age57OverCeiling.household.homeValue = 350001;
  assertGap(price(age57OverCeiling, { federalEitcReceived: 0 }).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(age57OverCeiling, { federalEitcReceived: 0 }), "ksHomestead.refundAdvance");

  // Joint household where only spouse (adult-2) is age 57 keeps the gap at both 57 and 56.
  const jointSpouse57 = scenario("mfj-no-children");
  jointSpouse57.filingUnit.adults[0].age = 40;
  jointSpouse57.filingUnit.adults[1].age = 57;
  jointSpouse57.homeOverrides = {
    home: "US-KS",
    year: 2026,
    annualPropertyBill: 6000,
    propertyReliefAlreadyIncluded: true,
  };
  assertGap(price(jointSpouse57).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(jointSpouse57), "ksHomestead.refundAdvance");

  jointSpouse57.filingUnit.adults[1].age = 56;
  assertAdvanceGap(jointSpouse57);
  assert.equal(ksCredit(price(jointSpouse57, noRefund)).amount, 0);
  assert.equal(ksCredit(price(jointSpouse57, noRefund)).evidence.estimated, true);
});

test("Child ages 0, 1, 2, 18 and 19 cannot establish a zero advance", () => {
  const makeChildUnit = (
    age: number,
    overrides?: Partial<ReturnType<typeof scenario>["filingUnit"]["dependents"][0]>,
  ) => {
    const unit = scenario("hoh-eitc-two-children");
    const child = {
      ...unit.filingUnit.dependents[0],
      age,
      ...(age >= 18 ? { childTaxCreditQualifyingChild: false, otherDependentCreditEligible: true } : {}),
      ...overrides,
    };
    unit.filingUnit.dependents = [child];
    unit.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 2728, propertyReliefAlreadyIncluded: true };
    return unit;
  };

  // Age 0 (born 2026): ineligible in 2025 and 2026.
  const u0 = makeChildUnit(0);
  assertAdvanceGap(u0, { federalEitcReceived: 0 });
  assert.equal(ksCredit(price(u0, noRefundOrEitc)).amount, 0);
  assert.equal(ksCredit(price(u0, noRefundOrEitc)).evidence.estimated, true);

  // Age 1 (born 2025): eligible in 2026, too young in 2025. With no prior refund the full award is $385.
  const u1 = makeChildUnit(1);
  assertAdvanceGap(u1, { federalEitcReceived: 0 });
  const r1 = price(u1, noRefundOrEitc);
  assert.equal(ksCredit(r1).amount, golden.childAgeBoundaries.age1DefaultAward);
  assert.equal(r1.tax.netYearlyTax?.toFixed(2), golden.childAgeBoundaries.age1DefaultSigned.toFixed(2));
  assert.equal(ksCredit(r1).evidence.estimated, true);
  assertGap(price(u1, noRefund).incomeTax, "ksHomestead.federalEitcReceived");
  assertGap(filedClaim(u1, noRefund), "ksHomestead.federalEitcReceived");

  // Age 2 (born 2024): eligible in 2025 -> keeps refundAdvance gap.
  const u2 = makeChildUnit(2);
  assertGap(price(u2, { federalEitcReceived: 0 }).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(u2, { federalEitcReceived: 0 }), "ksHomestead.refundAdvance");

  // Age 18 (born 2008, last child ages out in 2026): keeps gap even when part-year or self-supporting in 2026.
  const u18 = makeChildUnit(18);
  assertGap(price(u18, { federalEitcReceived: 0 }).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(u18, { federalEitcReceived: 0 }), "ksHomestead.refundAdvance");

  const u18PartYear = makeChildUnit(18, {
    monthsInHome: 6,
    providedOverHalfOwnSupport: true,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: false,
  });
  assertGap(price(u18PartYear, { federalEitcReceived: 0 }).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(u18PartYear, { federalEitcReceived: 0 }), "ksHomestead.refundAdvance");

  // Age 19 (born 2007, aged out in 2025): award $0 with or without a prior refund.
  const u19 = makeChildUnit(19);
  assertAdvanceGap(u19, { federalEitcReceived: 0 });
  const r19 = price(u19, noRefundOrEitc);
  assert.equal(ksCredit(r19).amount, golden.childAgeBoundaries.age19DefaultAward);
  assert.equal(r19.tax.netYearlyTax?.toFixed(2), golden.childAgeBoundaries.age19DefaultSigned.toFixed(2));
  assert.equal(ksCredit(r19).evidence.estimated, true);

  // Launch mfj-two-children/owner (children ages 7 and 11) keeps the refundAdvance gap on edit:property-bill.
  const mfj = scenario("mfj-two-children");
  const billEdit = launch.editableInputs.edits.find(e => e.id === "property-bill");
  assert.ok(billEdit);
  const mfjNet = editedScenario(mfj, billEdit);
  assert.ok(!("invalid" in mfjNet));
  assertGap(price(mfjNet).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(mfjNet), "ksHomestead.refundAdvance");
});

test("Disability/blindness/veteran/survivor and valuation-ceiling exits keep the gap when plausible", () => {
  const unit = scenario("single");
  unit.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 6000, propertyReliefAlreadyIncluded: true };

  // Disability/veteran/survivor = true keeps the gap even above income limit and above $350,000 valuation ceiling.
  assertGap(price(unit, { disabilityVeteranOrSurvivorQualification: true }).incomeTax, "ksHomestead.refundAdvance");
  assertGap(filedClaim(unit, { disabilityVeteranOrSurvivorQualification: true }), "ksHomestead.refundAdvance");

  const overCeilingDisabled = structuredClone(unit);
  overCeilingDisabled.household.homeValue = 350001;
  assertGap(
    price(overCeilingDisabled, { disabilityVeteranOrSurvivorQualification: true }).incomeTax,
    "ksHomestead.refundAdvance",
  );
  assertGap(
    filedClaim(overCeilingDisabled, { disabilityVeteranOrSurvivorQualification: true }),
    "ksHomestead.refundAdvance",
  );

  // Current qualification can be new even if the prior year's refund was zero.
  const pending = { ...noRefund, disabilityVeteranOrSurvivorQualification: true };
  assertGap(price(overCeilingDisabled, pending).incomeTax, "ksHomestead.svrQualification", "#696");
  assertGap(filedClaim(overCeilingDisabled, pending), "ksHomestead.svrQualification", "#696");
  const newClaim = { ...pending, svrQualification: "none" as const };
  assert.match(disclosure(price(overCeilingDisabled, newClaim)), noRefundReason);
  const filedNoRefund = filedClaim(overCeilingDisabled, newClaim);
  assert.equal(filedNoRefund.status, "complete");
  assert.ok(filedNoRefund.value.refundableCredits.some(c => noRefundReason.test(c.evidence.derivation ?? "")));

  // Current appraisal cannot establish whether there was a prior refund.
  const overCeilingSingle = structuredClone(unit);
  overCeilingSingle.household.homeValue = 350001;
  assertAdvanceGap(overCeilingSingle);
  const rOver = price(overCeilingSingle, noRefund);
  assert.equal(rOver.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.netBill6000Signed.toFixed(2));
  assert.equal(ksCredit(rOver).evidence.estimated, true);

  // Legally blind with unspecified qualification keeps the gap in filed-lines; explicit false also leaves prior status open.
  const blind = structuredClone(unit);
  blind.filingUnit.adults[0].legallyBlind = true;
  assertGap(filedClaim(blind), "ksHomestead.refundAdvance");
  assertGap(filedClaim(blind, { disabilityVeteranOrSurvivorQualification: false }), "ksHomestead.refundAdvance");
  const blindRuledOut = filedClaim(blind, { ...noRefund, disabilityVeteranOrSurvivorQualification: false });
  assert.equal(blindRuledOut.status, "complete");
  assert.equal(blindRuledOut.value.returnLines["credit:ks-homestead-deferred:applied"], 0);

  assertAdvanceGap(unit, { disabilityVeteranOrSurvivorQualification: false });
});

test("Current appraisal cannot replace the materiality bound with an eligibility assumption", () => {
  const unit = scenario("single");
  unit.household.homeValue = 350001;
  unit.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 15, propertyReliefAlreadyIncluded: true };
  // An unknown SVR can pay $15 while a prior advance could instead cost $15.
  const pending = { disabilityVeteranOrSurvivorQualification: true };
  assertAdvanceGap(unit, pending);
  const claim = { ...pending, svrQualification: "none" as const };
  const bounded = /\$0 Kansas advance.*at most \$15/;
  const small = price(unit, claim);
  assert.equal(ksCredit(small).amount, 0);
  assert.match(disclosure(small), bounded);
  const filed = filedClaim(unit, claim);
  assert.equal(filed.status, "complete");
  assert.ok(filed.value.refundableCredits.some(c => bounded.test(c.evidence.derivation ?? "")));
  assert.match(disclosure(price(unit, noRefund)), noRefundReason);
  unit.homeOverrides.annualPropertyBill = 16;
  assertAdvanceGap(unit, claim);
  assert.match(disclosure(price(unit, noRefund)), noRefundReason);
});

test("Early exits for renter and otherClaimFiled stay unchanged on net bills", () => {
  const renter = scenario("single", "renter");
  assert.equal(ksCredit(price(renter, { refundAdvance: 200 })).amount, 0);
  assert.equal(repayment(price(renter, { refundAdvance: 200 })), 0);
  const filed = filedClaim(renter, { refundAdvance: 200 });
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:repayment"] ?? 0, 0);

  const owner = scenario("single");
  owner.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 6000, propertyReliefAlreadyIncluded: true };
  for (const otherClaimFiled of ["K-40PT", "K-40SVR"] as const) {
    assertGap(price(owner, { otherClaimFiled }).incomeTax, "ksPropertyClaim", "#696");
    assertGap(filedClaim(owner, { otherClaimFiled }), "ksPropertyClaim", "#696");
  }
});

test("Saved inputs with an explicitly entered refundAdvance always settle even when prior-year ineligible", () => {
  // Launch single/owner ($6,000 net bill) with saved refundAdvance: 200 repays $200 in full.
  const singleNet = scenario("single");
  singleNet.homeOverrides = {
    home: "US-KS",
    year: 2026,
    annualPropertyBill: 6000,
    propertyReliefAlreadyIncluded: true,
  };
  const repaidSingle = price(singleNet, { refundAdvance: 200 });
  assert.equal(ksCredit(repaidSingle).amount, 0);
  assert.equal(repayment(repaidSingle), golden.singleOwnerNetBill.netBill6000SavedAdvance200Repayment);
  assert.equal(
    repaidSingle.tax.netYearlyTax?.toFixed(2),
    golden.singleOwnerNetBill.netBill6000SavedAdvance200Signed.toFixed(2),
  );
  assert.equal(ksCredit(repaidSingle).evidence.estimated, false);
  const filedSingle = filedClaim(singleNet, { refundAdvance: 200 });
  assert.equal(filedSingle.status, "complete");
  assert.equal(filedSingle.value.returnLines["credit:ks-homestead-deferred:repayment"], 200);

  // Gross bill ($6,200 gross, $200 advance) matches $6,000 net bill + $200 advance identically.
  const singleGross = scenario("single");
  singleGross.homeOverrides = {
    home: "US-KS",
    year: 2026,
    annualPropertyBill: 6200,
    propertyReliefAlreadyIncluded: false,
  };
  const repaidGross = price(singleGross, { refundAdvance: 200 });
  assert.equal(repaidGross.tax.lines.find(l => l.id === "property")?.amount, 6000);
  assert.equal(repayment(repaidGross), 200);
  assert.equal(
    repaidGross.tax.netYearlyTax?.toFixed(2),
    golden.singleOwnerNetBill.netBill6000SavedAdvance200Signed.toFixed(2),
  );

  // Newly eligible age 56 with saved refundAdvance: 200 reduces $315 award to $115 payout.
  const age56 = scenario("single");
  age56.filingUnit.adults[0].age = 56;
  age56.filingUnit.adults[0].grossAnnualWages = 20000;
  age56.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 3000, propertyReliefAlreadyIncluded: true };
  const r56 = price(age56, { federalEitcReceived: 0, refundAdvance: 200 });
  assert.equal(ksCredit(r56).amount, golden.newlyEligibleAge56.savedAdvance200Payout);
  assert.equal(r56.tax.netYearlyTax?.toFixed(2), golden.newlyEligibleAge56.savedAdvance200Signed.toFixed(2));
  const f56 = filedClaim(age56, { federalEitcReceived: 0, refundAdvance: 200 });
  assert.equal(f56.status, "complete");
  assert.equal(f56.value.returnLines["credit:ks-homestead-deferred:entitlement"], 315);
  assert.equal(f56.value.returnLines["credit:ks-homestead-deferred:applied"], 115);

  // Child age 19 (aged out in 2025) with saved refundAdvance: 385 repays $385 in full.
  const u19 = scenario("hoh-eitc-two-children");
  u19.filingUnit.dependents = [
    {
      ...u19.filingUnit.dependents[0],
      age: 19,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    },
  ];
  u19.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 2728, propertyReliefAlreadyIncluded: true };
  const r19 = price(u19, { federalEitcReceived: 0, refundAdvance: 385 });
  assert.equal(ksCredit(r19).amount, 0);
  assert.equal(repayment(r19), golden.childAgeBoundaries.age19SavedAdvance385Repayment);
  assert.equal(r19.tax.netYearlyTax?.toFixed(2), golden.childAgeBoundaries.age19SavedAdvance385Signed.toFixed(2));
  const f19 = filedClaim(u19, { federalEitcReceived: 0, refundAdvance: 385 });
  assert.equal(f19.status, "complete");
  assert.equal(f19.value.returnLines["credit:ks-homestead-deferred:repayment"], 385);
});

for (const change of ["remarried", "childMoved"] as const) {
  const { bill, advance, withoutAdvance, withAdvance } = transitions[change];
  const unit = scenario(change === "remarried" ? "mfj-no-children" : "single");
  if (change === "remarried") {
    unit.household.homeValue = 360000;
    for (const adult of unit.filingUnit.adults) adult.grossAnnualWages = 30000;
  } else unit.filingUnit.adults[0].grossAnnualWages = 24000;
  unit.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: bill, propertyReliefAlreadyIncluded: true };
  const current = { disabilityVeteranOrSurvivorQualification: false };

  test(`${change} household cannot infer a zero advance from current eligibility`, () => {
    const zero = price(unit, { ...current, refundAdvance: 0 });
    assert.equal(zero.tax.netYearlyTax?.toFixed(2), withoutAdvance.toFixed(2));
    const paid = price(unit, { ...current, refundAdvance: advance });
    assert.equal(paid.tax.netYearlyTax?.toFixed(2), withAdvance.toFixed(2));
    assert.equal(repayment(paid), advance);
    const omitted = price(unit, current);
    assert.equal(omitted.tax.netYearlyTax, null);
    assertGap(omitted.incomeTax, "ksHomestead.refundAdvance");
  });

  test(`${change} filed lines require the advance even with no current award`, () => {
    const paid = filedClaim(unit, { ...current, refundAdvance: advance });
    assert.equal(paid.status, "complete");
    assert.equal(paid.value.returnLines["credit:ks-homestead-deferred:repayment"], advance);
    assertGap(filedClaim(unit, current), "ksHomestead.refundAdvance");
  });
}

const advanced = viewSchema.parse({ advanced: ["Home"] });

test("The editor keeps the saved advance when switching from net to gross and back", () => {
  const owner = scenario("single");
  const { net, gross, advance, total } = settlements.billSwitch;
  owner.homeOverrides = { home: owner.home, year: owner.year, annualPropertyBill: net, ksRefundAdvance: advance };
  const edit = (entries: Record<string, string>) =>
    applyTopicPending("Home", owner, advanced, new Map(Object.entries(entries)));
  const check = () => {
    const result = price(owner);
    assert.equal(result.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
    assert.equal(result.tax.lines.find(line => line.id === "property")?.amount, net);
    assert.equal(repayment(result), advance);
    assert.equal(fieldsFor("Home", owner, advanced).find(f => f.id === "ksRefundAdvance")?.entry, String(advance));
  };
  check();
  edit({ relief: "false" });
  edit({ annualPropertyBill: String(gross) });
  check();
  edit({ ksRefundAdvance: "0" });
  assert.equal(price(owner).tax.netYearlyTax?.toFixed(2), "19250.66");
  edit({ ksRefundAdvance: String(advance) });
  check();
  edit({ relief: "true", annualPropertyBill: String(net) });
  check();
  edit({ relief: "false", annualPropertyBill: String(gross), ksRefundAdvance: "0" });
  assert.equal(owner.homeOverrides.ksRefundAdvance, 0);
  edit({ annualPropertyBill: "" });
  assert.equal(owner.homeOverrides.ksRefundAdvance, undefined);
});

function benefitsOwner() {
  const owner = scenario("single");
  Object.assign(owner.filingUnit.adults[0], {
    age: 62,
    grossAnnualWages: 15000,
    socialSecurityBenefits: { gross: 20000, taxable: 0, nontaxable: 20000 },
  });
  owner.homeOverrides = { home: owner.home, year: owner.year, annualPropertyBill: settlements.benefits.net };
  return owner;
}

test("A $12 net bill and unclassified Social Security span $18 across the minimum award", () => {
  const unit = benefitsOwner();
  const { disability, ordinaryBeforeMinimum, ordinaryAtMinimum, ordinaryEndpoint } = settlements.benefits;
  for (const row of [disability, ordinaryBeforeMinimum, ordinaryAtMinimum, ordinaryEndpoint]) {
    const claim = {
      federalEitcReceived: 0,
      eligibleSocialSecurityAndSsi: row === disability ? 0 : 20000,
      refundAdvance: row.advance,
    };
    const result = price(unit, claim);
    assert.equal(result.tax.netYearlyTax?.toFixed(2), row.total.toFixed(2));
    assert.equal(ksCredit(result).amount, Math.max(0, row.award - row.advance));
    assert.equal(repayment(result), Math.max(0, row.advance - row.award));
    const filed = filedClaim(unit, claim);
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:entitlement"], row.award);
    assert.equal(
      filed.value.returnLines["credit:ks-homestead-deferred:repayment"] ?? 0,
      Math.max(0, row.advance - row.award),
    );
  }
  const result = price(unit, { federalEitcReceived: 0 });
  assert.equal(result.tax.netYearlyTax, null);
  assertGap(result.incomeTax, "ksHomestead.refundAdvance");
});

test("Filed lines include the settlement immediately before the minimum award", () => {
  assertGap(filedClaim(benefitsOwner(), { federalEitcReceived: 0 }), "ksHomestead.refundAdvance");
});

test("The prior-year question includes a refund award used entirely to repay an earlier advance", () => {
  const unit = scenario("single");
  unit.homeOverrides = { home: unit.home, year: unit.year, annualPropertyBill: 2728 };
  const question = fieldsFor("Home", unit, advanced).find(field => field.id.startsWith("ksPriorYear"));
  assert.ok(question);
  assert.match(question.label, /2025.*refund.*awarded/i);
  assert.match(question.hint ?? "", /applied to an earlier advance.*no check/i);
  question.set?.("true");
  assertGap(price(unit).incomeTax, "ksHomestead.refundAdvance");
});

test("An old no-check answer cannot establish that Kansas awarded no refund", () => {
  const unit = scenario("single");
  unit.filingUnit.adults[0].grossAnnualWages = 24000;
  unit.homeOverrides = { home: unit.home, year: unit.year, annualPropertyBill: 2728, ksPriorYearRefundReceived: false };
  assert.equal(price(unit).tax.netYearlyTax, null);
  assertGap(price(unit).incomeTax, "ksHomestead.refundAdvance");
  assertAdvanceGap(unit, { priorYearRefundReceived: false });
  assert.equal(price(unit, { refundAdvance: 385 }).tax.netYearlyTax?.toFixed(2), "6969.64");
});

test("The first payable award can raise the highest settlement at the $15 boundary", () => {
  const unit = benefitsOwner();
  // $12 at 35% pays nothing. $13 pays $5, so an advance of $1 leaves $4.
  // At the ordinary 5% rate a $12 advance is repayable in full. The spread is $16.
  const claim = { federalEitcReceived: 0, wagesOrKansasAgi: 20500 };
  assertAdvanceGap(unit, claim);
  const highest = price(unit, { ...claim, eligibleSocialSecurityAndSsi: 0, refundAdvance: 1 });
  assert.equal(ksCredit(highest).amount, 4);
  const lowest = price(unit, { ...claim, eligibleSocialSecurityAndSsi: 20000, refundAdvance: 12 });
  assert.equal(repayment(lowest), 12);

  // A filed line 12 stays fixed. The same advance range cannot change the $0 award.
  const fixed = { ...claim, eligibleGeneralPropertyTax: 12 };
  assert.match(disclosure(price(unit, fixed)), /at most \$15/);
  assert.equal(filedClaim(unit, fixed).status, "complete");

  // $11 at 40% also starts paying at a $1 advance. The range from -$11 to $4 is exactly $15.
  assert.ok(unit.homeOverrides);
  unit.homeOverrides.annualPropertyBill = 11;
  const boundary = { federalEitcReceived: 0, wagesOrKansasAgi: 19500 };
  assert.match(disclosure(price(unit, boundary)), /at most \$15/);
  assert.equal(filedClaim(unit, boundary).status, "complete");
});

test("The full advance still bounds repayment beyond the line 13 cap", () => {
  const unit = benefitsOwner();
  const claim = { federalEitcReceived: 0, wagesOrKansasAgi: 6000, eligibleSocialSecurityAndSsi: 0 };
  assert.ok(unit.homeOverrides);
  unit.homeOverrides.annualPropertyBill = 357;
  assert.match(disclosure(price(unit, claim)), /at most \$15/);
  assert.equal(filedClaim(unit, claim).status, "complete");
  unit.homeOverrides.annualPropertyBill = 358;
  assertAdvanceGap(unit, claim);
});

test("A prior award that left no check keeps the advance gap until the amount is known", () => {
  const unit = scenario("single");
  unit.filingUnit.adults[0].grossAnnualWages = 24000;
  unit.homeOverrides = { home: unit.home, year: unit.year, annualPropertyBill: 2728, ksPriorYearRefundAwarded: true };
  assertGap(price(unit).incomeTax, "ksHomestead.refundAdvance");
  assertAdvanceGap(unit, { priorYearRefundAwarded: true });
  const claim = { priorYearRefundAwarded: true, refundAdvance: 385 };
  assert.equal(price(unit, claim).tax.netYearlyTax?.toFixed(2), "6969.64");
  const filed = filedClaim(unit, claim);
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:repayment"], 385);
  unit.homeOverrides.ksPriorYearRefundAwarded = false;
  assert.match(disclosure(price(unit)), noRefundReason);
  assert.equal(price(unit).tax.netYearlyTax?.toFixed(2), "6584.64");
});
