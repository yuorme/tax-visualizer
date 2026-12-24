// P12 (#436): the pair card's profile gate, worker answer and display model. The engine figures are P11's; these
// tests check that the card places each one on the right side, keeps health cost out of tax and hides the
// difference whenever either side has a gap.
import assert from "node:assert/strict";
import test from "node:test";
import { loadYear as loadCanadaYear } from "../../../src/data/load.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { loadFx } from "../../../src/us/engine/pair/load.ts";
import { type PairAnswer, type PairRequest, pairEstimate } from "../../../src/us/ui/pair/estimate.ts";
import { categoryLabels, money, pairModel } from "../../../src/us/ui/pair/model.ts";
import { type PairChoice, pairProfile } from "../../../src/us/ui/pair/scenario.ts";

const us = loadYear(2026);
const canadaYear = loadCanadaYear(2026);
const fx = loadFx(2026);
const choice = (province: PairChoice["province"] = "ON", displayCurrency: "USD" | "CAD" = "USD"): PairChoice => ({
  province,
  displayCurrency,
  birthMonths: new Map(),
});

const child = (id: string, age: number, ctc = true) => ({
  id,
  age,
  eligibleSsn: true,
  monthsInHome: 12,
  relationship: "child" as const,
  fullTimeStudent: false,
  permanentlyDisabled: false,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: ctc,
  otherDependentCreditEligible: !ctc,
});
function family(): UsScenario {
  return {
    country: "US",
    year: 2026,
    home: "US-CA",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: [
        { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 90000 },
        { id: "adult-2", age: 38, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 3000 },
      ],
      dependents: [child("child-1", 4), child("child-2", 9)],
    },
    tenure: "owner",
    household: { annualMiles: 10000 },
    homeOverrides: { home: "US-CA", year: 2026, annualPropertyBill: 8000 },
  };
}
function single55(): UsScenario {
  return {
    ...family(),
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 55, eligibleSsn: true, grossAnnualWages: 5600 }],
      dependents: [],
    },
    tenure: "renter",
    household: { annualTaxableSpending: 4200, monthlyQualifyingRent: 560, annualMiles: 0 },
    homeOverrides: undefined,
  };
}

function request(scenario: UsScenario, pick = choice()): PairRequest {
  const profile = pairProfile(scenario, pick);
  assert.equal(profile.status, "ready", JSON.stringify(profile));
  if (profile.status !== "ready") throw new Error("outside");
  const canada = { ...canadaYear, provinces: canadaYear.provinces.filter(p => p.code === pick.province) };
  const childCredits = scenario.filingUnit.dependents.map(d => ({
    childTaxCreditQualifyingChild: d.childTaxCreditQualifyingChild,
    otherDependentCreditEligible: d.otherDependentCreditEligible,
  }));
  return { pair: profile.scenario, canada, childCredits };
}
function ready(scenario: UsScenario, pick = choice()): PairAnswer {
  const answer = pairEstimate(request(scenario, pick), us, fx);
  assert.equal(answer.status, "ready", JSON.stringify(answer));
  return answer as PairAnswer;
}
const amount = (text: string) => {
  const match = /(−)?(?:US\$|C\$)([\d,]+)/.exec(text);
  assert.ok(match, text);
  return (match[1] ? -1 : 1) * Number(match[2].replaceAll(",", ""));
};

test("an in-profile household maps to the pair with US-dollar entries and a California-only bill", () => {
  const profile = pairProfile(family(), choice("BC", "CAD"));
  assert.equal(profile.status, "ready");
  if (profile.status !== "ready") return;
  assert.deepEqual(profile.scenario, {
    year: 2026,
    province: "BC",
    inputCurrency: "USD",
    displayCurrency: "CAD",
    usFilingStatus: "married-filing-jointly",
    eligibleForUsFilingStatus: true,
    adults: [
      { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 90000 },
      { id: "adult-2", age: 38, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 3000 },
    ],
    children: [
      { id: "child-1", age: 4, eligibleSsn: true },
      { id: "child-2", age: 9, eligibleSsn: true },
    ],
    tenure: "owner",
    household: { annualDistance: 10000, distanceUnit: "miles" },
    actualPropertyBill: { side: "US", annualAmount: 8000 },
  });
  const withMonth = pairProfile(family(), { ...choice(), birthMonths: new Map([["adult-2", 7]]) });
  assert.equal(withMonth.status === "ready" && withMonth.scenario.adults[1].birthMonth, 7);
});

test("entries one side cannot model keep the household out of the pair, each with a reason", () => {
  const outside = (edit: (s: UsScenario) => void, pattern: RegExp) => {
    const s = family();
    edit(s);
    const profile = pairProfile(s, choice());
    assert.equal(profile.status, "outside");
    assert.match(profile.status === "outside" ? profile.reasons.join(" ") : "", pattern);
  };
  outside(s => (s.home = "US-NY"), /Choose California/);
  outside(s => (s.filingUnit.adults[0].traditional401kAnnual = 5000), /Earner 1 has retirement, 401\(k\)/);
  outside(s => (s.filingUnit.adults[1].januaryFirstBirthday = true), /Earner 2/);
  outside(s => (s.filingUnit.dependentCare = { persons: [] }), /care, education/);
  outside(s => (s.filingUnit.defaultPremiumPayerId = "adult-1"), /US-only filing entries/);
  outside(s => (s.filingUnit.dependents[0].relationship = "stepchild"), /Dependent 1 must be your own child/);
  outside(s => (s.filingUnit.dependents[1].monthsInHome = 11), /Dependent 2/);
  outside(s => (s.filingUnit.dependents[1].eitcQualifyingChild = false), /Dependent 2/);
  outside(s => (s.household.annualMortgageInterest = 10000), /mortgage interest/);
  outside(s => (s.housingSubsidyStatus = "unsubsidized"), /housing subsidy/);
  outside(
    s => Object.assign(s, { tenure: "renter", homeOverrides: undefined, household: { qualifyingRentMonths: 6 } }),
    /12 months/,
  );
  outside(s => {
    s.homeOverrides = { home: "US-CA", year: 2026, cityEffectivePercentOfGross: 1 };
  }, /local overrides/);
  // A false attestation claims nothing, so it stays in the profile.
  const s = family();
  s.filingUnit.adults[0].legallyBlind = false;
  assert.equal(pairProfile(s, choice()).status, "ready");
});

for (const status of ["single", "head-of-household", "married-filing-jointly"] as const)
  test(`California–Ontario discloses only an assumed renter credit for ${status}`, () => {
    const s = single55();
    const u = s.filingUnit;
    u.filingStatus = status;
    Object.assign(u.adults[0], { age: 35, grossAnnualWages: 50000, annualHealthPremium: 0 });
    if (status === "married-filing-jointly") u.adults.push({ ...u.adults[0], id: "adult-2" });
    if (status === "head-of-household") {
      u.adults[0].grossAnnualWages = 80000;
      u.dependents.push(child("child-1", 4));
    }
    s.household = { monthlyQualifyingRent: 1500, annualTaxableSpending: 0, annualMiles: 0 };
    const blank = pairModel(ready(s));
    assert.equal(blank.difference.status, "complete");
    assert.equal(
      blank.total.usNote,
      "Yes assumed. Change “California renter’s credit housing requirements met” under Household.",
    );
    assert.equal(blank.total.canadaNote, undefined);
    for (const answer of [true, false, "one-spouse"] as const) {
      if (answer === "one-spouse" && status !== "married-filing-jointly") continue;
      u.caRenterEligible = answer;
      const model = pairModel(ready(s));
      assert.equal(model.total.usNote, undefined);
      const lost = answer === true ? 0 : answer === "one-spouse" || status === "single" ? 60 : 120;
      assert.equal(amount(model.total.us) - amount(blank.total.us), lost);
      assert.equal(model.difference.status, "complete");
      assert.equal(amount(model.difference.amount) - amount(blank.difference.amount), lost);
    }
  });

test("a zero California bill keeps the Ontario comparison for every relief answer", () => {
  const s = single55();
  s.filingUnit.adults[0] = { id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 35000 };
  s.tenure = "owner";
  s.household = { homeValue: 800000, annualTaxableSpending: 10000, annualMiles: 0 };
  for (const relief of [undefined, true, false]) {
    s.homeOverrides = { home: "US-CA", year: 2026, annualPropertyBill: 0, propertyReliefAlreadyIncluded: relief };
    const model = pairModel(ready(s));
    assert.equal(model.total.us, "US$5,974");
    assert.equal(model.difference.status === "complete" && model.difference.amount, "−US$7,400");
  }
});

test("the worker applies P11's age limits and child-credit reading before showing numbers", () => {
  const reasons = (scenario: UsScenario) => {
    const answer = pairEstimate(request(scenario), us, fx);
    return answer.status === "outside" ? answer.reasons.join(" ") : "";
  };
  const young = family();
  young.filingUnit.adults[1].age = 18;
  assert.match(reasons(young), /Earner 2 must be 19 to 64 at year end/);
  const old = family();
  old.filingUnit.adults[0].age = 65;
  assert.match(reasons(old), /Earner 1 must be 19 to 64/);
  const adultChild = family();
  adultChild.filingUnit.dependents[0] = child("child-1", 18, false);
  assert.match(reasons(adultChild), /Dependent 1 must be 17 or younger/);
  // At 17 the pair claims the other-dependent credit, not the child tax credit (US data's age limit).
  const seventeen = family();
  seventeen.filingUnit.dependents[1] = child("child-2", 17, true);
  assert.match(reasons(seventeen), /Dependent 2 should be marked eligible for the other dependent credit/);
  seventeen.filingUnit.dependents[1] = child("child-2", 17, false);
  assert.equal(pairEstimate(request(seventeen), us, fx).status, "ready");
  const sixteen = family();
  sixteen.filingUnit.dependents[1] = child("child-2", 16, false);
  assert.match(reasons(sixteen), /Dependent 2 should be marked a qualifying child for the child tax credit/);
});

test("both columns are native, totals reconcile and the health premium is in no tax row", () => {
  const answer = ready(family());
  const model = pairModel(answer);
  assert.deepEqual(
    model.columns.map(c => [c.code, c.currency]),
    [
      ["CA", "USD"],
      ["ON", "CAD"],
    ],
  );
  assert.deepEqual(
    model.rows.map(r => r.label),
    Object.values(categoryLabels),
  );
  for (const side of ["us", "canada"] as const) {
    const sum = model.rows.reduce((total, r) => total + amount(r[side]), 0);
    assert.ok(Math.abs(sum - amount(model.total[side])) <= model.rows.length, `${side} rows reconcile to the total`);
  }
  assert.match(model.total.us, /^US\$/);
  assert.match(model.total.canada, /^C\$/);
  assert.equal(model.inDisplay.label, "Total in USD");
  assert.equal(amount(model.inDisplay.us), amount(model.total.us));
  // The entered US$3,000 premium plus the default for earner 1 is a health cost only.
  assert.equal(answer.healthCost.us.status, "complete");
  const premium = answer.healthCost.us.status === "complete" ? answer.healthCost.us.value.native : null;
  assert.ok(premium && premium.annualEmployeePremium >= 3000);
  assert.equal(model.health.us, money(premium?.annualEmployeePremium ?? 0, "USD"));
  assert.equal(model.health.usOrigin, "Default and User-entered");
  assert.equal(model.health.canada, "C$0");
  assert.equal(model.difference.status, "complete");
  if (answer.matched.status !== "complete" || model.difference.status !== "complete") return;
  assert.equal(
    amount(model.difference.amount),
    Math.round(answer.us.displayTotal - answer.canada.displayTotal),
    "US minus Canada, without the premium",
  );
  assert.equal(Math.round(answer.matched.difference), Math.round(answer.us.displayTotal - answer.canada.displayTotal));
  assert.match(model.difference.text, answer.matched.difference > 0 ? /more than Ontario's/ : /less than Ontario's/);
  assert.match(model.filing, /US return: married filing jointly.*Ontario: each adult files individually/);
});

test("Canadian display converts both totals and the premium, but no native amount", () => {
  const usd = ready(family());
  const cad = ready(family(), choice("ON", "CAD"));
  const model = pairModel(cad);
  assert.equal(model.inDisplay.label, "Total in CAD");
  assert.equal(model.total.us, pairModel(usd).total.us);
  assert.equal(amount(model.inDisplay.canada), amount(model.total.canada));
  assert.equal(amount(model.inDisplay.us), Math.round(usd.us.nativeTotal * fx.cadPerUsd.value));
  assert.match(model.health.usDisplay, /^C\$/);
  assert.match(model.denominator, /^C\$214,320$/);
});

test("the provisional rate is dated and disclosed; an annual average is not called provisional", () => {
  const answer = ready(family());
  const model = pairModel(answer);
  assert.equal(model.fx.text, "US$1 = C$1.4288 · daily rate, 2026-12-09");
  assert.equal(model.fx.provisional, true);
  assert.match(model.fx.tip, /annual average is not yet published/);
  assert.match(model.fx.tip, /Bank of Canada Valet series FXUSDCAD/);
  const final = pairModel({ ...answer, fx: { ...answer.fx, kind: "annual-average" } });
  assert.equal(final.fx.provisional, false);
  assert.match(final.fx.text, /annual average$/);
});

test("a Canadian birth-month gap hides the difference and names the earner; a month restores it", () => {
  const unknown = ready(single55(), choice("MB"));
  const model = pairModel(unknown);
  assert.equal(model.difference.status, "incomplete");
  assert.deepEqual(model.difference.status === "incomplete" && model.difference.reasons, [
    "Manitoba: earner 1's birth month is needed. The MB result depends on the birth month at age 55",
  ]);
  // Every total built on Manitoba's subtotal says so (reviewers' 375 px overflow case); California's are complete.
  for (const cell of [model.total, model.inDisplay, model.share]) {
    assert.equal(cell.canadaNote, "partial", cell.label);
    assert.equal(cell.usNote, undefined, cell.label);
  }
  const known = ready(single55(), { ...choice("MB"), birthMonths: new Map([["adult-1", 3]]) });
  assert.equal(pairModel(known).difference.status, "complete");
});

test("missing shared amounts and either side's gaps are listed, never priced as a difference", () => {
  const answer = ready(family());
  const missing = pairModel({
    ...answer,
    shared: {
      ...answer.shared,
      annualTaxableSpending: { origin: "Missing", usd: null, cad: null, reason: "no spending default" },
      driving: {
        distance: { origin: "Missing", miles: null, km: null, reason: "no mileage default" },
        litresPer100Km: { origin: "Missing", value: null, reason: "no efficiency default" },
      },
    },
    usGaps: [{ path: "sales", reason: "sales tax rate missing" }],
    canadaGaps: [{ path: "canada.household.annualTaxableSpending", reason: "no spending default" }],
    matched: { status: "incomplete", difference: null, gaps: [] },
  });
  const spending = missing.shared.find(r => r.label === "Taxable spending");
  assert.deepEqual(spending && [spending.value, spending.origin], ["Not available", "Missing: no spending default"]);
  assert.equal(missing.shared.find(r => r.label === "Driving")?.value, "Not available");
  const fuel = missing.shared.find(r => r.label === "Fuel use");
  assert.deepEqual(fuel && [fuel.value, fuel.origin], ["Not available", "Missing: no efficiency default"]);
  // With no driving P11 needs no fuel efficiency, so a missing one is not a gap.
  const parked = pairModel({
    ...answer,
    shared: {
      ...answer.shared,
      driving: {
        distance: { origin: "User-entered", miles: 0, km: 0 },
        litresPer100Km: { origin: "Missing", value: null, reason: "no efficiency default" },
      },
    },
  });
  assert.equal(parked.shared.find(r => r.label === "Fuel use")?.origin, "Not needed without driving");
  assert.deepEqual(missing.difference.status === "incomplete" && missing.difference.reasons, [
    "California: sales tax rate missing",
    "Ontario: no spending default",
  ]);
  assert.equal(missing.total.usNote, "partial");
  assert.equal(missing.share.canadaNote, "partial");
});

test("money keeps whole units, a true minus sign and the country prefix", () => {
  assert.equal(money(1234.5, "USD"), "US$1,235");
  assert.equal(money(-2222.6, "CAD"), "−C$2,223");
  assert.equal(money(-0.4, "CAD"), "C$0");
});

test("reachable editor households that P11 rejects become reasons, never errors (Neon)", () => {
  const outside = (s: UsScenario, pattern: RegExp) => {
    const profile = pairProfile(s, choice());
    assert.equal(profile.status, "outside");
    assert.match(profile.status === "outside" ? profile.reasons.join(" ") : "", pattern);
  };
  const hoh = family();
  hoh.filingUnit = {
    ...hoh.filingUnit,
    filingStatus: "head-of-household",
    adults: [hoh.filingUnit.adults[0]],
    dependents: [],
  };
  outside(hoh, /Head of household needs a dependent child/);
  for (const flag of ["fullTimeStudent", "permanentlyDisabled"] as const) {
    const s = family();
    s.filingUnit.dependents[0][flag] = true;
    outside(s, /Dependent 1 must be your own child/);
  }
  // An explicit zero override is an entry the pair would drop.
  const zero = family();
  zero.homeOverrides = { home: "US-CA", year: 2026, cityEffectivePercentOfGross: 0 };
  outside(zero, /local overrides/);
  // The engine reads a bill as including relief, so "Yes" is the pair's own reading and "No" is not.
  const reliefNo = family();
  reliefNo.homeOverrides = {
    home: "US-CA",
    year: 2026,
    annualPropertyBill: 8000,
    propertyReliefAlreadyIncluded: false,
  };
  outside(reliefNo, /Property relief included in bill/);
  const reliefNoOne = family();
  reliefNoOne.homeOverrides = {
    home: "US-CA",
    year: 2026,
    annualPropertyBill: 1,
    propertyReliefAlreadyIncluded: false,
  };
  outside(reliefNoOne, /Property relief included in bill/);
  const reliefYes = family();
  reliefYes.homeOverrides = {
    home: "US-CA",
    year: 2026,
    annualPropertyBill: 8000,
    propertyReliefAlreadyIncluded: true,
  };
  assert.equal(pairProfile(reliefYes, choice()).status, "ready");

  // A tenure switch leaves the other tenure's entries in the editor; neither engine reads them.
  const renter = family();
  renter.tenure = "renter";
  renter.homeOverrides = undefined;
  renter.household = { homeValue: 800000, monthlyQualifyingRent: 2500 };
  const r = pairProfile(renter, choice());
  assert.deepEqual(r.status === "ready" && r.scenario.household, { monthlyRent: 2500 });
  assert.equal(pairEstimate(request(renter), us, fx).status, "ready");
  const owner = family();
  owner.household = { homeValue: 800000, monthlyQualifyingRent: 2500, qualifyingRentMonths: 6 };
  const o = pairProfile(owner, choice());
  assert.deepEqual(o.status === "ready" && o.scenario.household, { homeValue: 800000 });
  assert.equal(pairEstimate(request(owner), us, fx).status, "ready");

  // Anything else P11's schema rejects is listed by the worker rather than thrown.
  const req = request(family());
  const bad = pairEstimate(
    {
      ...req,
      pair: { ...req.pair, usFilingStatus: "head-of-household", adults: [req.pair.adults[0]], children: [] },
      childCredits: [],
    },
    us,
    fx,
  );
  assert.deepEqual(bad, { status: "outside", reasons: ["Head of household needs a child."] });
});

test("a 17-year-old with neither credit marked is sent back to the editor", () => {
  const s = family();
  s.filingUnit.dependents[1] = {
    ...child("child-2", 17),
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  };
  const answer = pairEstimate(request(s), us, fx);
  assert.equal(answer.status, "outside");
  assert.match(
    answer.status === "outside" ? answer.reasons.join(" ") : "",
    /Dependent 2 should be marked eligible for the other dependent credit/,
  );
});

test("shares use display totals over the display denominator, so they do not depend on the currency", () => {
  const usd = pairModel(ready(family()));
  const cad = pairModel(ready(family(), choice("ON", "CAD")));
  assert.deepEqual([cad.share.us, cad.share.canada], [usd.share.us, usd.share.canada]);
  const answer = ready(family());
  const pct = (v: number) => `${(Math.round(v * 1000) / 10).toFixed(1).replace(/\.0$/, "")}%`;
  assert.equal(usd.share.us, pct(answer.us.nativeTotal / 150000));
  // A negative share keeps the true minus used for money.
  const refund = pairModel({ ...answer, canada: { ...answer.canada, displayTotal: -3000 } });
  assert.equal(refund.share.canada, "−2%");
});

test("the converted premium is the native premium at the dated rate, with its source", () => {
  const answer = ready(family(), choice("ON", "CAD"));
  const model = pairModel(answer);
  const premium =
    answer.healthCost.us.status === "complete" ? answer.healthCost.us.value.native.annualEmployeePremium : 0;
  assert.equal(amount(model.health.usDisplay), Math.round(premium * fx.cadPerUsd.value));
  assert.notEqual(amount(model.health.usDisplay), Math.round(premium));
  assert.match(model.health.tip, /Employer Health Benefits Survey/);
});

test("a California-only gap marks only California partial and lists only California", () => {
  const broken = structuredClone(us);
  const column = broken.jurisdictions.find(j => j.jurisdiction === "US-CA");
  assert.ok(column);
  column.sales.combinedRate = { status: "missing", unit: "percent", reason: "test: rate withheld" };
  const answer = pairEstimate(request(family()), broken, fx);
  assert.equal(answer.status, "ready");
  if (answer.status !== "ready") return;
  assert.deepEqual(answer.canadaGaps, []);
  assert.ok(answer.usGaps.length > 0);
  const model = pairModel(answer);
  assert.equal(model.difference.status, "incomplete");
  assert.ok(
    model.difference.status === "incomplete" && model.difference.reasons.every(r => r.startsWith("California: ")),
  );
  assert.deepEqual([model.total.usNote, model.total.canadaNote], ["partial", undefined]);
});

test("property tax says which side's amount is an entered bill and which is an estimate", () => {
  const property = (scenario: UsScenario) => pairModel(ready(scenario)).rows.find(r => r.label === "Property tax");
  const billed = property(family());
  assert.deepEqual([billed?.usNote, billed?.canadaNote], ["User-entered bill", "Default estimate"]);
  const estimated = family();
  estimated.homeOverrides = undefined;
  const e = property(estimated);
  assert.deepEqual([e?.usNote, e?.canadaNote], ["Default estimate", "Default estimate"]);
  const renter = property(single55());
  assert.deepEqual([renter?.usNote, renter?.canadaNote], [undefined, undefined]);
});
