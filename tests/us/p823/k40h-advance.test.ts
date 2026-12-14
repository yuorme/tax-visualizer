import assert from "node:assert/strict";
import test from "node:test";
import { changeHome } from "../../../src/us/contracts/household.ts";
import type { Covered } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import type { KansasClaim } from "../../../src/us/engine/state/ks/homestead.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import golden from "./k40h-advance-golden.json" with { type: "json" };

const year = loadYear(2026);
const ksData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-KS") };
const launch = loadProfiles(2026);
const calculateCredits = createStateCreditCalculator({ federalData: year.federal });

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

test("Launch single/owner net property bill defaults unknown advance to $0 with disclosed evidence", () => {
  const base = scenario("single");
  const billEdit = launch.editableInputs.edits.find(e => e.id === "property-bill");
  assert.ok(billEdit);
  const edited = editedScenario(base, billEdit);
  assert.ok(!("invalid" in edited));

  const home = price(base);
  assert.equal(home.tax.status, "complete");
  assert.equal(home.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.homeSigned.toFixed(2));
  assert.equal(ksCredit(home).evidence.estimated, false);

  const net = price(edited);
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
  const filed = filedClaim(edited);
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:applied"], 0);
  assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:repayment"] ?? 0, 0);
  const filedCredit = filed.value.refundableCredits.find(c => c.programId === "ks-homestead-deferred");
  assert.equal(filedCredit?.evidence.estimated, true);

  const filedMissingBill = filedClaim(edited, undefined, {
    annualOwnerTax: { status: "missing", unit: "USD/year", reason: "unentered bill" },
  });
  assert.equal(filedMissingBill.status, "complete");
  assert.equal(filedMissingBill.value.returnLines["credit:ks-homestead-deferred:applied"], 0);

  // Explicit refundAdvance: 0 skips the assumption (stays published, not estimated).
  const explicitZero = price(edited, { refundAdvance: 0 });
  assert.equal(explicitZero.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.netBill6000Signed.toFixed(2));
  assert.equal(ksCredit(explicitZero).evidence.estimated, false);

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

test("Age boundary: 55 and 56 default unknown advance to $0; 57+ keeps the gap on either spouse", () => {
  // Age 55 (born 1971): ineligible in both 2025 and 2026.
  const age55 = scenario("single");
  age55.filingUnit.adults[0].age = 55;
  age55.filingUnit.adults[0].grossAnnualWages = 20000;
  age55.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 3000, propertyReliefAlreadyIncluded: true };
  const r55 = price(age55, { federalEitcReceived: 0 });
  assert.equal(ksCredit(r55).amount, 0);
  assert.equal(ksCredit(r55).evidence.estimated, true);
  const f55 = filedClaim(age55, { federalEitcReceived: 0 });
  assert.equal(f55.status, "complete");
  assert.equal(f55.value.returnLines["credit:ks-homestead-deferred:applied"], 0);

  // Age 56 (born 1970): eligible in 2026 (born before Jan 1, 1971), ineligible in 2025 (not born before Jan 1, 1970).
  const age56 = structuredClone(age55);
  age56.filingUnit.adults[0].age = 56;
  const r56 = price(age56, { federalEitcReceived: 0 });
  assert.equal(ksCredit(r56).amount, golden.newlyEligibleAge56.defaultAdvanceAward);
  assert.equal(r56.tax.netYearlyTax?.toFixed(2), golden.newlyEligibleAge56.defaultAdvanceSigned.toFixed(2));
  assert.equal(ksCredit(r56).evidence.estimated, true);
  // With a user-entered homeValue (published/user-entered), estimated: true comes strictly from the $0 advance assumption.
  const age56UserHome = structuredClone(age56);
  age56UserHome.household.homeValue = 250000;
  assert.equal(ksCredit(price(age56UserHome, { federalEitcReceived: 0 })).evidence.estimated, true);
  assert.equal(ksCredit(price(age56UserHome, { federalEitcReceived: 0, refundAdvance: 0 })).evidence.estimated, false);
  const f56 = filedClaim(age56, { federalEitcReceived: 0 });
  assert.equal(f56.status, "complete");
  assert.equal(f56.value.returnLines["credit:ks-homestead-deferred:applied"], 315);

  // Age 56 with BOTH EITC receipt and advance omitted reports federalEitcReceived, not refundAdvance.
  assertGap(price(age56).incomeTax, "ksHomestead.federalEitcReceived");
  assertGap(filedClaim(age56), "ksHomestead.federalEitcReceived");

  // Age 56 above the income limit (!band) still defaults unknown advance to $0.
  const age56High = scenario("single");
  age56High.filingUnit.adults[0].age = 56;
  age56High.homeOverrides = {
    home: "US-KS",
    year: 2026,
    annualPropertyBill: 6000,
    propertyReliefAlreadyIncluded: true,
  };
  assert.equal(ksCredit(price(age56High)).amount, 0);
  assert.equal(ksCredit(price(age56High)).evidence.estimated, true);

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

  // Joint household where only spouse (adult-2) is age 57 keeps the gap; at 56 it defaults to $0.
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
  assert.equal(ksCredit(price(jointSpouse57)).amount, 0);
  assert.equal(ksCredit(price(jointSpouse57)).evidence.estimated, true);
});

test("Child age boundaries: 0, 1 and 19 default advance to $0; 2 through 18 keep the gap", () => {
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
  assert.equal(ksCredit(price(u0, { federalEitcReceived: 0 })).amount, 0);
  assert.equal(ksCredit(price(u0, { federalEitcReceived: 0 })).evidence.estimated, true);

  // Age 1 (born 2025): eligible in 2026, ineligible in 2025 -> defaults advance to $0 and awards $385.
  const u1 = makeChildUnit(1);
  const r1 = price(u1, { federalEitcReceived: 0 });
  assert.equal(ksCredit(r1).amount, golden.childAgeBoundaries.age1DefaultAward);
  assert.equal(r1.tax.netYearlyTax?.toFixed(2), golden.childAgeBoundaries.age1DefaultSigned.toFixed(2));
  assert.equal(ksCredit(r1).evidence.estimated, true);
  assertGap(price(u1).incomeTax, "ksHomestead.federalEitcReceived");
  assertGap(filedClaim(u1), "ksHomestead.federalEitcReceived");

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

  // Age 19 (born 2007, aged out in 2025): defaults advance to $0, award $0.
  const u19 = makeChildUnit(19);
  const r19 = price(u19, { federalEitcReceived: 0 });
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

  // Over $350,000 valuation ceiling with no prior-year claimant qualifier defaults advance to $0.
  const overCeilingSingle = structuredClone(unit);
  overCeilingSingle.household.homeValue = 350001;
  const rOver = price(overCeilingSingle);
  assert.equal(rOver.tax.netYearlyTax?.toFixed(2), golden.singleOwnerNetBill.netBill6000Signed.toFixed(2));
  assert.equal(ksCredit(rOver).evidence.estimated, true);

  // Legally blind with unspecified qualification keeps the gap in filed-lines; explicit false defaults to $0.
  const blind = structuredClone(unit);
  blind.filingUnit.adults[0].legallyBlind = true;
  assertGap(filedClaim(blind), "ksHomestead.refundAdvance");
  const blindRuledOut = filedClaim(blind, { disabilityVeteranOrSurvivorQualification: false });
  assert.equal(blindRuledOut.status, "complete");
  assert.equal(blindRuledOut.value.returnLines["credit:ks-homestead-deferred:applied"], 0);

  // Materiality boundary when prior-year advance IS plausible and !band: $15 passes, $16 gaps.
  const smallBill = structuredClone(unit);
  smallBill.homeOverrides = { home: "US-KS", year: 2026, annualPropertyBill: 15, propertyReliefAlreadyIncluded: true };
  assert.equal(ksCredit(price(smallBill, { disabilityVeteranOrSurvivorQualification: true })).amount, 0);
  smallBill.homeOverrides.annualPropertyBill = 16;
  assertGap(
    price(smallBill, { disabilityVeteranOrSurvivorQualification: true }).incomeTax,
    "ksHomestead.refundAdvance",
  );
});

test("Early exits for renter and otherClaimFiled stay unchanged on net bills", () => {
  const renter = scenario("single", "renter");
  assert.equal(ksCredit(price(renter, { refundAdvance: 200 })).amount, 0);
  assert.equal(repayment(price(renter, { refundAdvance: 200 })), 0);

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
