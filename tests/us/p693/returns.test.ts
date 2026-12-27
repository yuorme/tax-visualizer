import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { applyCareDraft, careDraftFromScenario } from "../../../src/us/ui/topics/care.ts";
import { complete as covered, input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./returns.json" with { type: "json" };

function column(home: UsScenario["home"]) {
  return { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
}

function saved(s: UsScenario) {
  const copy = parseScenario(JSON.parse(JSON.stringify(s)));
  applyCareDraft(copy.filingUnit, careDraftFromScenario(copy.filingUnit));
  return parseScenario(copy);
}

function spouse(home: UsScenario["home"], wages = golden.ks.wages) {
  const s = household(home, {
    status: "married-filing-jointly",
    wages: [wages, 0],
    dependents: [child(8)],
    tenure: "owner",
    overrides: {
      annualPropertyBill: 0,
      ...(home === "US-OH" && { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 }),
    },
  });
  const partner = s.filingUnit.adults[1];
  s.filingUnit.dependentCare = {
    persons: [
      { personId: partner.id, ageAtCare: partner.age, incapableOfSelfCare: true, netExpenses: golden.ks.expenses },
    ],
  };
  return s;
}

test("Kansas ranks a saved spouse claim when line 11 alone is fixed", () => {
  const s = spouse("US-KS");
  const g = golden.ks;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  for (const months of [0, 1, 12]) {
    if (months)
      care.deemedEarningsMonths = Array.from({ length: months }, (_, i) => ({
        workerId: "adult-1",
        month: i + 1,
        reason: "incapable",
      }));
    const r = complete(saved(s), column(s.home));
    const lines = r.income.federal.additionalLines;
    assert.equal(lines.dependentCareCredit, g.allowed);
    assert.equal(lines.careTentativeCredit, months === 0 ? undefined : months === 1 ? g.oneMonth : g.fullYear);
    assert.equal(lines.careExpenseBasis, months ? Math.min(months * 500, g.expenses) : undefined);
    assert.equal(lines.careEarnedIncomeLimit, months ? months * 500 : undefined);
    assert.equal(r.credit("ks-dependent-care"), g.credit);
    assert.equal(r.bar.tax.netYearlyTax, g.annual);
  }
});

test("Kansas keeps a gap if the month count can make itemizing win", () => {
  const s = spouse("US-KS");
  const g = golden.sales;
  const run = () =>
    calculateHousehold(saved(s), column(s.home), {
      salesTaxOverride: { home: s.home, year: s.year, eligibleGeneralSalesTax: g.deduction },
    }).results[0];
  const pending = run();
  assert.equal(pending.tax.eligibleForRanking, false);
  assert.equal(pending.incomeTax.status, "incomplete");
  assert.ok(pending.incomeTax.gaps.some(g => g.path === "deemedEarningsMonths"));
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  for (const months of [1, 12]) {
    care.deemedEarningsMonths = Array.from({ length: months }, (_, i) => ({
      workerId: "adult-1",
      month: i + 1,
      reason: "incapable",
    }));
    assert.equal(run().tax.netYearlyTax, months === 1 ? g.oneMonth : g.fullYear);
  }
});

test("Rounding can settle line 9a before line 6 and the expense cap can settle line 6 before earnings", () => {
  const s = spouse("US-KS");
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].netExpenses = [{ serviceMonth: 4, amountPaid: golden.rounding.expenses, qualifiedDcFacility: false }];
  const run = () => complete(saved(s), column(s.home)).income.federal.additionalLines;
  const lines = run();
  assert.equal(lines.careTentativeCredit, golden.rounding.tentative);
  assert.equal(lines.careExpenseBasis, golden.rounding.expenses);
  assert.equal(lines.dependentCareCredit, golden.rounding.allowed);
  care.persons[0].netExpenses = 250;
  const capped = run();
  assert.equal(capped.careExpenseBasis, 250);
  assert.equal(capped.careEarnedIncomeLimit, undefined);
  s.filingUnit.adults[0].grossAnnualWages = 34000;
  care.persons[0].netExpenses = 3000;
  assert.equal(run().dependentCareCredit, 181);
  // Keep the original one-person uncertainty and rounding checks independently.
  s.filingUnit.dependents = [];
  assert.ok(
    incomplete(saved(s), column(s.home)).some(
      g => g.path === "deemedEarningsMonths" && g.reason.includes("/issues/669"),
    ),
  );
  s.filingUnit.adults[0].grossAnnualWages = golden.ks.wages;
  care.persons[0].netExpenses = golden.rounding.expenses;
  assert.equal(run().careExpenseBasis, undefined);
  assert.equal(run().careTentativeCredit, golden.rounding.tentative);
});

test("Minnesota, Wisconsin and Oregon use their own limits when a single month covers the bill", () => {
  for (const [home, wage, id, amount] of [
    ["US-MN", 60000, "mn-dependent-care", golden.bound.mn],
    ["US-WI", 60000, "wi-dependent-care", golden.bound.wi],
    ["US-OR", 15000, "or-working-family-dependent-care", golden.bound.or],
  ] as const) {
    const s = spouse(home, wage);
    assert.ok(s.filingUnit.dependentCare);
    s.filingUnit.dependentCare.persons[0].netExpenses = 200;
    const r = complete(saved(s), column(home));
    assert.equal(r.income.federal.additionalLines.careEarnedIncomeLimit, undefined);
    assert.equal(r.credit(id), amount);
  }
});

test("PIT-RC offsets the fixed zero on line 11 independently of the spouse's tentative credit", () => {
  const s = spouse("US-NM", golden.nm.wages);
  s.filingUnit.dependents = [child(14)];
  s.filingUnit.nmPitRc = {
    additionalHouseholdIncome: 0,
    pensionBasis: 0,
    qualifyingCare: { "child-14": [{ days: 100, dailyFee: 8 }] },
  };
  const r = complete(saved(s), column(s.home));
  assert.equal(r.income.federal.additionalLines.careTentativeCredit, undefined);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
  assert.equal(r.credit("nm-child-day-care"), golden.nm.credit);
  assert.equal(r.bar.tax.netYearlyTax, golden.bound.nm);
});

test("Ohio uses the allowed line while DC, Maryland and Pennsylvania retain deciding worksheet gaps", () => {
  const s = spouse("US-OH");
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  const r = complete(saved(s), column(s.home));
  assert.equal(r.line("credit:oh-dependent-care:entitlement"), golden.filed.oh);
  for (const home of ["US-DC", "US-MD", "US-PA", "US-NE"] as const) {
    const claim = spouse(home, home === "US-NE" ? 18000 : golden.ks.wages);
    if (home === "US-NE" && claim.homeOverrides) claim.homeOverrides.nePtcQualifiedPaid = 0;
    const path = home === "US-DC" || home === "US-NE" ? "dependentCare" : "careExpenseBasis";
    const gaps = incomplete(saved(claim), column(home));
    assert.ok(
      gaps.some(g => g.path === path && g.reason.includes("/issues/693")),
      JSON.stringify(gaps),
    );
  }
});

test("Louisiana cannot treat an unknown child-only tentative credit as zero", () => {
  const s = spouse("US-LA", 22000);
  s.filingUnit.adults[1].careFullTimeStudent = true;
  s.filingUnit.dependentCare = { persons: [{ personId: "child-8", ageAtCare: 8, netExpenses: 3000 }] };
  assert.ok(
    incomplete(saved(s), column(s.home)).some(
      g => g.path === "careTentativeCredit" && g.reason.includes("/issues/669"),
    ),
  );
});

function filed(
  code: "KS" | "NE" | "OH" | "MD" | "DC" | "NM",
  lines: Record<string, number>,
  income = 33000,
  federalTax = 81,
  tax = 1000,
  preliminary = false,
) {
  const jurisdiction = `US-${code}` as const;
  const id = code === "NM" ? "nm-child-day-care" : `${code.toLowerCase()}-dependent-care`;
  const stage = input(
    {
      id,
      jurisdiction,
      income,
      tax,
      status: "married-filing-jointly",
      childAges: [8],
      expected: {},
      net: 0,
      programs: [`${id}-v1`],
    },
    column(jurisdiction),
  );
  if (code === "NM")
    stage.filingUnit.nmPitRc = {
      additionalHouseholdIncome: 0,
      qualifyingCare: { "child-0": [{ days: 100, dailyFee: 8 }] },
    };
  assert.equal(stage.federal.pass, "final");
  const federal = { ...stage.federal.lines, additionalLines: lines, taxBeforeCredits: federalTax };
  const result = createStateCreditCalculator({ federalData: year.federal })({
    ...stage,
    federal: preliminary
      ? { pass: "preliminary", linesBeforeIncomeTaxSalt: federal }
      : { pass: "final", lines: federal },
  });
  return { result, applied: () => covered(result).returnLines[`credit:${id}:applied`] };
}

test("Partial filed worksheets select Ohio, Maryland and DC in both passes", () => {
  const onlyAllowed = { dependentCareCredit: golden.ks.allowed };
  for (const preliminary of [true, false]) {
    assert.equal(filed("OH", onlyAllowed, 33000, 81, 1000, preliminary).applied(), golden.filed.oh);
    assert.equal(filed("MD", onlyAllowed, 33000, 81, 1000, preliminary).applied(), golden.filed.md);
    for (const code of ["OH", "DC"] as const) {
      const income = code === "OH" ? 19000 : 33000;
      const unknown = filed(code, onlyAllowed, income, 81, 1000, preliminary).result;
      assert.equal(unknown.status, "incomplete");
      assert.ok(unknown.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/693")));
      assert.equal(filed(code, onlyAllowed, income, 81, 0, preliminary).applied(), 0);
    }
    assert.equal(filed("DC", { careExpenseBasis: 250 }, 33000, 81, 1000, preliminary).applied(), golden.filed.dc);
  }
  assert.equal(filed("OH", { careQualifyingPersons: 1 }, 40000).applied(), 0);
  assert.equal(filed("DC", {}, 33000).applied(), undefined);
});

test("Filed line 6 controls Kansas, Nebraska and the New Mexico offset without repeated payments", () => {
  const g = golden.filed;
  assert.equal(filed("KS", { careExpenseBasis: 0 }, 50000, 2000).applied(), g.ksZero);
  assert.equal(filed("KS", { careExcludedBenefits: 6000 }, 50000, 2000).applied(), 0);
  assert.equal(filed("KS", { careExcludedBenefits: 3000 }, 50000, 2000).result.status, "incomplete");
  assert.equal(filed("NE", { careQualifyingPersons: 1, careExcludedBenefits: 3000 }, 15000, 0).applied(), 0);
  assert.equal(filed("KS", { careExpenseBasis: 3000 }, 50000, 2000).applied(), g.ksBasis);
  assert.equal(filed("NE", { careExpenseBasis: 0 }, 15000, 0, 2000).applied(), 0);
  assert.equal(filed("NE", { careExpenseBasis: 3000 }, 15000, 0, 2000).applied(), g.neBasis);
  assert.equal(filed("NM", { careExpenseBasis: 800 }, 25000, 86).applied(), g.nmOffset);
  assert.equal(filed("NM", { careExpenseBasis: 800 }, 25000, 500).applied(), 0);
  assert.equal(filed("KS", { careQualifyingPersons: 1 }, 50000, 2000).result.status, "incomplete");
});

test("Saved Form 7203 and PIT-CG claims reach signed household totals independently of federal payments", () => {
  for (const code of ["NE", "NM"] as const) {
    const g = code === "NE" ? golden.ne : golden.nm;
    const s = household(`US-${code}`, {
      status: "head-of-household",
      wages: [g.wages],
      dependents: [child(code === "NE" ? 5 : 14)],
      tenure: "owner",
      overrides: { annualPropertyBill: 0, ...(code === "NE" && { nePtcQualifiedPaid: 0 }) },
    });
    const u = s.filingUnit;
    if (code === "NE") u.neForm7203ReservedAmount = 0;
    else u.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0, qualifyingCare: {} };
    const run = () => complete(saved(s), column(s.home));
    assert.equal(run().bar.tax.netYearlyTax, g.before);
    if (code === "NE") {
      u.neForm7203CertifiedChildIds = ["child-5"];
      u.neForm7203ReservedAmount = golden.ne.reserved;
    } else if (u.nmPitRc)
      u.nmPitRc.qualifyingCare = { "child-14": [{ days: golden.nm.days, dailyFee: golden.nm.fee }] };
    const r = run();
    assert.equal(r.bar.tax.netYearlyTax, g.after);
    assert.equal(
      r.credit(code === "NE" ? "ne-childcare-parent" : "nm-child-day-care"),
      code === "NE" ? golden.ne.reserved : golden.nm.credit,
    );
  }
});
