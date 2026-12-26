import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor } from "../p6a-sa/helpers.ts";
import { complete as covered, input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./review.json" with { type: "json" };

const calculate = createStateCreditCalculator({ federalData: year.federal });
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
function estimate(s: UsScenario) {
  const result = complete(saved(s), data(s));
  const annual = result.bar.tax.netYearlyTax;
  assert.ok(annual !== null);
  return { ...result, annual };
}

function stage(
  code: "DC" | "PA" | "CA" | "CO" | "OH" | "LA" | "NE" | "MD" | "KS" | "IA",
  wages: number[],
  lines: Record<string, number>,
  preliminary: boolean,
  stale?: number,
  tax = 2000,
) {
  const id = code === "PA" ? "pa-child-dependent-care" : `${code.toLowerCase()}-dependent-care`;
  const income = wages.reduce((a, b) => a + b);
  const i = input(
    {
      id,
      jurisdiction: `US-${code}`,
      income,
      wages,
      status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
      tax,
      childAges: [8],
      net: 0,
      expected: {},
      programs: [code === "PA" ? "pa-schedule-dc" : `${id}-v1`],
    },
    year,
  );
  if (stale !== undefined)
    i.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 8, netExpenses: stale }] };
  assert.equal(i.federal.pass, "final");
  const federal = {
    ...i.federal.lines,
    additionalLines: lines,
    taxBeforeCredits: income === 33001 || income === 33000 ? 81 : income === 32800 ? 61 : income === 25000 ? 86 : 0,
  };
  i.federal = preliminary
    ? { pass: "preliminary", linesBeforeIncomeTaxSalt: federal }
    : { pass: "final", lines: federal };
  const run = () => calculate(i);
  return { i, run, amount: () => covered(run()).returnLines[`credit:${id}:applied`] };
}

function operands(net: number, earned: number, allowed = 0) {
  return {
    careQualifyingPersons: 1,
    careNetExpenses: net,
    careEarnedIncomeLimit: earned,
    careExcludedBenefits: 0,
    dependentCareCredit: allowed,
  };
}

for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  for (const g of golden.dc)
    test(`DC ${pass} filed $${g.net} overrides prior payments and agrees with household`, () => {
      const s = household("US-DC", {
        wages: g.wages,
        status: g.wages.length === 1 ? "head-of-household" : "married-filing-jointly",
        dependents: [child(8)],
        tenure: "owner",
        overrides: { annualPropertyBill: 0 },
      });
      s.filingUnit.dependentCare = { persons: [{ personId: "child-8", ageAtCare: 8, netExpenses: g.net }] };
      const r = estimate(s);
      assert.equal(r.credit("dc-dependent-care"), g.credit);
      assert.equal(Number(r.annual.toFixed(2)), g.annual);
      for (const stale of [g.stale, undefined, g.net]) {
        const lines = operands(g.net, Math.min(...g.wages), g.allowed);
        const amount = stage("DC", g.wages, lines, preliminary, stale, g.tax).amount();
        assert.equal(amount, g.credit);
        assert.equal(r.annual + g.credit - amount, g.annual);
      }
    });
  test(`DC ${pass} zero receipt leaves a positive tentative credit`, () => {
    assert.equal(stage("DC", [33000], { dependentCareCredit: 0 }, preliminary, 250).amount(), golden.dcUnclaimed);
    assert.equal(
      stage("DC", [33000], { careExpenseBasis: 250, dependentCareCredit: 0 }, preliminary).amount(),
      golden.dcUnclaimed,
    );
    assert.equal(
      stage("DC", [33000], { careTentativeCredit: 103, dependentCareCredit: 0 }, preliminary).amount(),
      golden.dcUnclaimed,
    );
  });
  test(`DC ${pass} bounds the applied credit without assuming stale expenses`, () => {
    const partial = (net: number, tax = 1000) =>
      stage("DC", [30000, 3000], { careQualifyingPersons: 1, careNetExpenses: net }, preliminary, 3000, tax);
    assert.equal(partial(25).amount(), 0);
    assert.equal(partial(115).amount(), 0);
    assert.equal(partial(120).run().status, "incomplete");
    assert.equal(partial(120, 15).amount(), 0);
  });
  test(`PA ${pass} uses fixed line 6 without an earnings line`, () => {
    assert.equal(
      stage(
        "PA",
        [33000, 0],
        { careQualifyingPersons: 1, careExpenseBasis: 250, dependentCareCredit: 81 },
        preliminary,
      ).amount(),
      golden.fixedPa,
    );
  });
  test(`PA and MD ${pass} recover the narrow basis interval from the filed rounded line`, () => {
    const lines = {
      careQualifyingPersons: 1,
      careNetExpenses: 251,
      careExcludedBenefits: 0,
      careTentativeCredit: 103,
      dependentCareCredit: 61,
    };
    assert.equal(stage("PA", [32800, 0], lines, preliminary).amount(), golden.fixedPa);
    const md = inputFor({ jurisdiction: "US-MD", wages: [32800, 0], dependents: 1, preliminary });
    const column = year.jurisdictions.find(j => j.jurisdiction === "US-MD");
    assert.ok(column);
    md.data = column;
    const fed = md.federal.pass === "final" ? md.federal.lines : md.federal.linesBeforeIncomeTaxSalt;
    Object.assign(fed.additionalLines, lines);
    assert.equal(
      covered(calculateStateBase(md, { federalData: year.federal }))[0].returnLines.dependentCareSubtraction,
      250,
    );
  });
  test(`Louisiana ${pass} uses a filed basis even when the saved child fee was smaller`, () => {
    const la = stage("LA", [25000], { careExpenseBasis: 3000, dependentCareCredit: 0 }, preliminary, 50);
    assert.equal(la.amount(), golden.matches.LA);
  });
  test(`KS ${pass} filed allowed amount supersedes an older negative declaration`, () => {
    const ks = stage("KS", [33000, 1], { dependentCareCredit: 81 }, preliminary);
    ks.i.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [50] };
    assert.equal(ks.amount(), 41);
  });
  for (const [code, wages] of [
    ["CA", 33000],
    ["CO", 33000],
    ["NE", 15000],
    ["OH", 19000],
    ["LA", 25000],
  ] as const)
    test(`${code} ${pass} uses filed operands for the unreduced credit`, () => {
      for (const stale of code === "LA" ? [50] : [50, undefined]) {
        const f = stage(code, [wages], operands(3000, wages), preliminary, stale);
        assert.equal(f.amount(), golden.matches[code]);
      }
    });
}

function spouse(home: UsScenario["home"], wage: number, net: number, pay = 0) {
  const s = household(home, {
    status: "married-filing-jointly",
    wages: [wage, pay],
    dependents: [child(8)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: net }],
  };
  return s;
}

function months(s: UsScenario, count: number, firstPay = 0) {
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = Array.from({ length: count }, (_, i) => ({
    workerId: "adult-1",
    month: i + 1,
    actualEarnedIncome: i === 0 ? firstPay : 0,
    reason: "incapable",
  }));
}

for (const g of golden.pa)
  test(`PA at $${g.wages} rounds both possible bases alike`, () => {
    const s = spouse("US-PA", g.wages, 251);
    for (let n = 0; n <= 12; n++) {
      if (n) months(s, n);
      const r = estimate(s);
      assert.equal(r.credit("pa-child-dependent-care"), golden.fixedPa);
      assert.equal(Number(r.annual.toFixed(2)), g.annual);
      if (!n) assert.equal(r.income.federal.additionalLines.careExpenseBasis, undefined);
    }
  });
test("PA household line 6 is fixed before the spouse's earnings", () => {
  const r = estimate(spouse("US-PA", 33000, 250));
  assert.equal(r.income.federal.additionalLines.careEarnedIncomeLimit, undefined);
  assert.equal(r.credit("pa-child-dependent-care"), golden.fixedPa);
});
for (const code of ["MD", "DC"] as const)
  test(`${code} ranks the small total range across all elections`, () => {
    const s = code === "MD" ? spouse("US-MD", 32800, 251) : spouse("US-DC", 33000, 260);
    const possible = new Set<number>();
    for (let n = 1; n <= 12; n++) {
      months(s, n);
      possible.add(estimate(s).annual);
    }
    if (code === "MD")
      assert.deepEqual(
        [...possible].map(n => Number(n.toFixed(2))),
        golden.md,
      );
    else {
      assert.equal(Math.max(...possible) - Math.min(...possible), 1);
      assert.deepEqual([...possible], golden.dcMonths);
    }
    delete s.filingUnit.dependentCare?.deemedEarningsMonths;
    const r = estimate(s);
    assert.equal(r.annual, Math.max(...possible));
    assert.equal(r.income.federal.additionalLines.careExpenseBasis, undefined);
    assert.equal(r.income.federal.additionalLines.careTentativeCredit, code === "MD" ? 103 : undefined);
  });
test("Kansas prices the dollar both inside and outside the deemed months", () => {
  const s = spouse("US-KS", 33000, 3000, 1);
  for (let n = 0; n <= 12; n++)
    for (const pay of n === 12 ? [1] : [0, 1]) {
      if (n) months(s, n, pay);
      const r = estimate(s);
      assert.equal(Number(r.annual.toFixed(2)), golden.ks);
      assert.equal(r.credit("ks-dependent-care"), 41);
      if (!n) assert.equal(r.income.federal.additionalLines.careTentativeCredit, undefined);
    }
});
test("The same Kansas dollar cannot hide a winning itemization", () => {
  const s = spouse("US-KS", 33000, 3000, 1);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const price = () =>
    calculateHousehold(saved(s), data(s), {
      salesTaxOverride: { home: s.home, year: s.year, eligibleGeneralSalesTax: 24000 },
    }).results[0];
  assert.equal(price().tax.eligibleForRanking, false);
  months(s, 1, 1);
  assert.equal(Number(price().tax.netYearlyTax?.toFixed(2)), golden.ks);
  months(s, 12, 1);
  assert.equal(Number(price().tax.netYearlyTax?.toFixed(2)), -4006.42);
});
test("A specified month with unallocated pay still permits the fixed Kansas match", () => {
  const s = spouse("US-KS", 33000, 3000, 1);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = [{ month: 1, workerId: "adult-1", reason: "incapable" }];
  assert.equal(Number(estimate(s).annual.toFixed(2)), golden.ks);
});
const view = viewSchema.parse({ topic: "Dependent care", advanced: ["Dependent care"] });
function edit(s: UsScenario, values: Record<string, string>) {
  const fields = fieldsFor(view.topic, s, view);
  for (const id in values)
    assert.ok(
      fields.some(f => f.id === id && f.hint && f.set),
      id,
    );
  applyTopicPending(view.topic, s, view, new Map(Object.entries(values)));
  return estimate(s);
}
for (const code of ["NE", "NM"] as const)
  test(`${code} editor creates both negative and signed claims from scratch`, () => {
    const ne = code === "NE";
    const g = ne ? golden.ne : golden.nm;
    const s = household(`US-${code}`, {
      status: "head-of-household",
      wages: [ne ? 18000 : 25000],
      dependents: [child(ne ? 5 : 14)],
      tenure: "owner",
      overrides: { annualPropertyBill: 0, ...(ne && { nePtcQualifiedPaid: 0 }) },
    });
    if (ne) assert.equal(estimate(s).annual, g.before);
    else assert.ok(incomplete(s, data(s)).length);
    const zero = ne ? edit(s, { neReservation: "0" }) : edit(s, { nmPitRcIncome: "0", nmCareClaim: "none" });
    assert.equal(zero.bar.tax.netYearlyTax, g.before);
    if (!ne) edit(s, { "nmDays-1-1": "100", "nmFee-1-1": "7" });
    const r = ne
      ? edit(s, { neReservation: "737", "neCertified-1": "yes", "neParent-1": "yes", "neEnrolled-1": "no" })
      : edit(s, { "nmDays-1-2": "50", "nmFee-1-2": "10" });
    assert.equal(r.annual, g.after);
    assert.equal(r.credit(ne ? "ne-childcare-parent" : "nm-child-day-care"), g.credit);
    assert.equal(s.filingUnit.dependentCare, undefined);
    if (ne) assert.equal(edit(s, { "neParent-1": "no" }).bar.tax.netYearlyTax, g.before);
    else assert.equal(edit(s, { nmCareClaim: "none" }).bar.tax.netYearlyTax, g.before);
  });

test("Form 7203 enrollment controls a reservation above the poverty guideline", () => {
  const s = household("US-NE", {
    status: "head-of-household",
    wages: [50000],
    dependents: [child(5)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0, nePtcQualifiedPaid: 0 },
  });
  assert.equal(
    edit(s, { neReservation: "737", "neCertified-1": "yes", "neEnrolled-1": "no" }).credit("ne-childcare-parent"),
    0,
  );
  assert.equal(edit(s, { "neEnrolled-1": "yes" }).credit("ne-childcare-parent"), 737);
  assert.equal(edit(s, { "neCertified-1": "no" }).credit("ne-childcare-parent"), 0);
});
test("PIT-CG keeps cents, rejects partial periods and clears a fee without dropping other children", () => {
  const s = household("US-NM", {
    status: "head-of-household",
    wages: [25000],
    dependents: [child(14), child(13)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  const apply = (values: Record<string, string>) =>
    applyTopicPending(view.topic, s, view, new Map(Object.entries(values)));
  assert.throws(() => apply({ "nmDays-1-1": "1" }), /daily fee/);
  assert.throws(() => apply({ "nmDays-1-1": "366", "nmFee-1-1": "7" }), /only once/);
  assert.throws(() => apply({ "nmDays-1-1": "1", "nmFee-1-1": "6.255" }), /daily fee/);
  apply({ nmPitRcIncome: "0", "nmDays-1-1": "1", "nmFee-1-1": "6.25", "nmDays-2-1": "100", "nmFee-2-1": "8" });
  assert.equal(estimate(s).credit("nm-child-day-care"), 323);
  apply({ "nmDays-1-1": "", "nmFee-1-1": "" });
  assert.equal(estimate(s).credit("nm-child-day-care"), 320);
});
