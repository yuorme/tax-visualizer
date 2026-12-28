import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import type { NamedBlank } from "../../../src/us/engine/household/blank-answers.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft, startingDraft } from "../../../src/us/ui/wages/draft.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

// @ts-expect-error A disclosure always names the fact.
const noText: NamedBlank = { control: "mdRtcIncome", value: 0 };
// @ts-expect-error A number without a control needs a specific limitation.
const noLink: NamedBlank = { text: "Last year's income", value: 0 };
void [noText, noLink];

let data: ReturnType<typeof productionYear>;
beforeEach(() => {
  data = productionYear(2026);
});
const view = viewSchema.parse({ advanced: [...topicNames] });

function household(state: string, age = 30, pay = 25000, bill: number | "rent" = 2000, joint = false) {
  const s = startingDraft().scenario;
  s.home = jurisdictionSchema.parse(`US-${state}`);
  const unit = s.filingUnit;
  if (joint) {
    unit.filingStatus = "married-filing-jointly";
    unit.adults.push({ ...unit.adults[0], id: "adult-2" });
  }
  for (const [i, a] of unit.adults.entries()) {
    a.age = age - i * 2;
    a.grossAnnualWages = joint ? pay * (i ? 0.4 : 0.6) : pay;
  }
  if (bill === "rent") {
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 1500;
  } else s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill };
  return s;
}

function read(s: UsScenario) {
  const saved = usScenarioHash(s);
  const estimate = wageComparison({ scenario: s }, data, []);
  assert.equal(usScenarioHash(s), saved);
  const { home } = estimate;
  assert.equal(home.status, "available");
  assert.equal(home.tax.status, "complete");
  const find = (key: string) => {
    const hits = home.assumedAnswers.filter(
      a => a.control === key || (a.blank && "share" in a.blank && a.blank.share === key),
    );
    assert.ok(hits.length <= 1, `duplicate ${key}`);
    return hits[0]?.blank;
  };
  const edit = (id: string, value: string) => {
    const copy = structuredClone(s);
    const topic = topicNames.find(t =>
      fieldsFor(t, copy, view, estimate).some(f => f.id === id && f.set && !f.entered),
    );
    assert.ok(topic, id);
    applyTopicPending(
      topic,
      copy,
      view,
      new Map([[id, value]]),
      false,
      estimate.federalLimits,
      estimate.meCare,
      estimate.nhDp8,
    );
    return acceptDraft({ scenario: copy, defaults: [], view }, s).draft.scenario;
  };
  return { find, edit, total: home.tax.netYearlyTax, answers: home.assumedAnswers };
}

// The expected difference for entering a default is zero. The fixtures supply the
// payments independently of the reply (12 × $1,500 rent, gross pay, or the typed bill).
function replay(s: UsScenario, id: string, expected: NamedBlank["value"]) {
  const before = read(s);
  const blank = before.find(id);
  assert.ok(blank, id);
  assert.equal(blank.value, expected);
  assert.ok(blank.text && "control" in blank);
  const entered = before.edit(id, String(expected));
  assert.notDeepEqual(entered, s);
  const after = read(entered);
  assert.ok(Math.abs(before.total - after.total) <= 1, `${id} ${before.total} → ${after.total}`);
  assert.ok(!after.answers.some(a => a.control === id), id);
  assert.ok(!read(household("TX", 35, 45000, "rent")).find(id));
}

for (const [state, id, value, age, pay, bill] of [
  ["IN", "relief", true, 66, 71000, 8000],
  ["MA", "maEligiblePropertyTax", 8000, 70, 40000, 8000],
  ["KS", "deductiblePropertyTaxPaid", 11000, 38, 250000, 11000],
  ["WI", "wiPropertyTaxPaid", 11000, 38, 250000, 11000],
  ["ME", "meDeferredTax", 0, 65, 25000, 0],
  ["NJ", "njPropertyPayments", 450, 30, 25000, "rent"],
  ["NJ", "njTaxableRental", true, 30, 25000, "rent"],
  ["NJ", "njWorksheetH", 8000, 45, 80000, 8000],
  ["MD", "mdRtcEligible", false, 30, 25000, "rent"],
  ["MD", "mdRtcIncome", 25000, 70, 25000, "rent"],
  ["PA", "qualifyingRentPaid", 18000, 70, 40000, "rent"],
  ["RI", "riPropertyClaim", "eligible", 30, 25000, "rent"],
  ["RI", "riEligibleTax", 8000, 70, 40000, 8000],
  ["NE", "nePtcQualifiedPaid", 0, 30, 25000, "rent"],
  ["WV", "wvSctcTax", 0, 60, 200000, 2500],
] as const)
  test(`${state} · ${id}`, () => replay(household(state, age, pay, bill), id, value));

for (const [state, key] of [
  ["NJ", "njDisabled"],
  ["NJ", "njPriorDisability"],
  ["NJ", "njPensionDisability"],
  ["MI", "miSpecialExemption"],
  ["MN", "mnDisabilityIncome"],
  ["GA", "gaRetirementDisability"],
] as const)
  for (const n of [1, 2])
    test(`${key} for person ${n}`, () => {
      const s = household(state, 45, 50000, "rent", true);
      if (key === "njPensionDisability") for (const adult of s.filingUnit.adults) adult.annualQualifyingPension = 12000;
      const id = `${key}-${n}`;
      const value = key === "mnDisabilityIncome" ? 0 : false;
      replay(s, id, value);
      const other = read(read(s).edit(id, String(value))).find(`${key}-${3 - n}`);
      assert.ok(other && "control" in other && other.person === 3 - n);
    });

for (const [state, key] of [
  ["IL", "ilEligiblePropertyTax"],
  ["ME", "meEligiblePropertyTax"],
] as const)
  test(`${state} · the full qualifying payment links to the editable amount`, () => {
    const s = household(state, 70, 40000, 8000);
    const before = read(s);
    const share = before.find(key);
    assert.ok(share && "control" in share && share.control === key);
    assert.equal(share.value, 8000);
    assert.ok(!read(household(state, 70, 40000, "rent")).find(key));
    assert.equal(read(before.edit(key, "8000")).total, before.total);
    const zero = read(before.edit(key, "0"));
    assert.ok(!zero.find(key));
    assert.ok(zero.total > before.total);
    assert.ok(!read(household(state, 70, 40000, 0)).find(key));
    assert.ok(!read(household(state, 70, 300000, 3300)).find(key));
  });

test("NM · a statewide average has no single county equivalent", () => {
  const s = household("NM");
  const before = read(s);
  const id = "nmRebateCounty";
  const average = before.find(id);
  assert.ok(average?.average);
  assert.equal(average.display, "State average of $176.69");
  const county = read(before.edit(id, "Catron"));
  assert.ok(!county.find(id));
  assert.ok(Math.abs(county.total - before.total - 176.69) < 0.01);
  const cleared = before.edit(id, "Catron");
  delete cleared.filingUnit.nmRebateCounty;
  assert.equal(read(cleared).total, before.total);
});

test("do not infer a disability pension question or a second payment from unrelated boxes", () => {
  const s = household("NJ");
  assert.ok(!read(s).find("njPensionDisability-1"));
  s.filingUnit.njPropertyPayments = 0;
  assert.ok(!read(s).find("njPriorDisability-1"));
  assert.ok(!read(s).find("njPropertyPayments"));
  assert.ok(!read(household("MA")).find("maEligiblePropertyTax"));
  assert.ok(!read(household("MN", 35, 0, "rent")).find("mnDisabilityIncome-1"));
});

test("KS · deductible tax follows the general payment net of the advance", () => {
  const s = household("KS", 70, 35000, 4000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.ksHomestead = { eligibleGeneralPropertyTax: 3000, refundAdvance: 400 };
  replay(s, "deductiblePropertyTaxPaid", 2600);
});

test("KS · the scaled first appraisal and base tax are one uneditable history", () => {
  // Half the example value halves the $3,000 levy, $200,000 appraisal and $2,600 base.
  const s = household("KS", 70, 40000);
  delete s.homeOverrides;
  s.household.homeValue = 126300;
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const before = read(s);
  assert.equal(before.total.toFixed(2), "8613.04");
  for (const r of [before, read(before.edit("annualPropertyBill", "1500"))]) {
    assert.equal(r.total, before.total);
    const history = r.answers.filter(a => a.label === "Kansas base-year history");
    assert.equal(history.length, 1);
    assert.equal(history[0].control, "");
    assert.match(history[0].effective, /first appraisal \$100,000, tax \$1,300/);
  }
});

test("NJ · a scaled bill, the deduction and the earlier payment have distinct answers", () => {
  // Half the example levy. ANCHOR $1,550 + Freeze $250 + Stay $187.50.
  const s = household("NJ", 70, 40000);
  delete s.homeOverrides;
  s.household.homeValue = 265400;
  const before = read(s);
  assert.equal(before.total.toFixed(2), "8649.57");
  assert.deepEqual(
    before.answers.filter(a => a.billKind).map(a => a.control),
    ["annualPropertyBill"],
  );
  assert.equal(before.find("njWorksheetH")?.value, 4000);
  assert.equal(before.find("njPropertyPayments")?.value, 1987.5);
  const cash = before.answers.find(a => a.control === "njPropertyPayments");
  assert.match(cash?.paymentDetail ?? "", /2024 tax \$4,000, 2025 tax \$4,250, base \$4,000/);
  const confirmed = read(before.edit("annualPropertyBill", "4500"));
  assert.equal(confirmed.total, before.total);
  assert.ok(!confirmed.answers.some(a => a.billKind));
  replay(s, "njPropertyPayments", 1987.5);
});

test("NJ · a blank taxable share is zero with either a typical or an entered payment", () => {
  // p1259, Repeating the displayed payment and bill. $4,119.63 + $16,000
  // + $3,607 federal. Entering $785.16 as taxable raises federal tax by $96.
  const s = household("NJ", 35, 49000, 16000);
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const before = read(s);
  assert.equal(before.total.toFixed(2), "23726.63");
  assert.equal(before.find("njWorksheetH")?.value, 16000);
  assert.equal(before.find("njPropertyPayments")?.value, 1500);
  const paid = read(before.edit("njPropertyPayments", "1500"));
  assert.ok(!paid.answers.some(a => a.control === "njPropertyPayments"));
  for (const r of [before, paid]) {
    assert.equal(r.total, before.total);
    assert.deepEqual(
      r.answers.filter(a => a.control === "njTaxableRecovery").map(a => a.effective),
      ["$0"],
    );
  }
  const zero = read(paid.edit("njTaxableRecovery", "0"));
  assert.equal(zero.total.toFixed(2), "23726.63");
  assert.ok(!zero.answers.some(a => a.control === "njTaxableRecovery"));
  const entered = read(paid.edit("njTaxableRecovery", "785.16"));
  assert.equal(entered.total.toFixed(2), "23822.63");
  assert.ok(!entered.answers.some(a => a.control === "njTaxableRecovery"));
});

test("NJ · zero estimated prior cash still names the blank part already in the bill", () => {
  const s = household("NJ", 56, 29400, 4759);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  Object.assign(s.filingUnit.adults[0], { annualHealthPremium: 1200, healthPremiumTreatment: "after-tax" });
  const before = read(s);
  assert.equal(before.find("njPropertyPayments")?.value, 0);
  const embedded = "njEmbeddedRelief";
  assert.deepEqual(
    before.answers.filter(a => a.control === embedded).map(a => a.effective),
    ["$0"],
  );
  const confirmed = read(before.edit(embedded, "0"));
  assert.equal(confirmed.total, before.total);
  assert.ok(!confirmed.answers.some(a => a.control === embedded));
  // $2,380 restored to the levy at 1.75% saves $41.65, rounded to $42.
  assert.equal(read(before.edit(embedded, "2380")).total, before.total - 42);
});

for (const joint of [false, true])
  test(`MN · the ${joint ? "joint" : "single"} retirement limit accompanies only an estimated refund history`, () => {
    const s = household("MN", 70, 160000, 4000, joint);
    for (const a of s.filingUnit.adults) a.annualHealthPremium = 0;
    s.filingUnit.adults[0].traditional401kAnnual = 20000;
    const history = () => read(s).answers.filter(a => a.label === "Minnesota example’s M1PR history");
    const entries = history();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].control, "");
    // $160,000 less $5,300 and $7,500 exceeds $142,490. With $15,000 it stays below.
    assert.match(
      entries[0].effective,
      joint ? /\$45,000.*subtracts \$15,000.*limit \$15,000/ : /\$147,200.*subtracts \$7,500.*limit \$7,500/,
    );
    assert.ok(s.homeOverrides);
    s.homeOverrides.mnHomesteadRefundReceived = { priorYearHouseholdIncome: 45000 };
    assert.equal(history().length, 0);
  });

test("NJ · benefits can signal a possible prior claim before senior age", () => {
  const s = household("NJ", 64, 2700, 4345);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 72600;
  a.unfiledSocialSecurity = { gross: 16400, nontaxable: 6560 };
  a.annualHealthPremium = 2700;
  a.healthPremiumTreatment = "section125";
  const id = "njPriorDisability-1";
  replay(s, id, true);
  const before = read(s);
  assert.match(before.find(id)?.text ?? "", /Possible/);
  assert.ok(read(before.edit(id, "false")).total < before.total);
});

test("PA · the eligible payment can be zero even when a different payment would earn a rebate", () => {
  const s = household("PA", 68, 25000, "rent");
  s.household.monthlyQualifyingRent = 0;
  replay(s, "qualifyingRentPaid", 0);
  assert.ok(!read(household("PA", 30, 25000, "rent")).find("qualifyingRentPaid"));
});

function oneChild(s: UsScenario) {
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.dependents.push({
    id: "dependent-1",
    age: 3,
    relationship: "child",
    monthsInHome: 12,
    eligibleSsn: true,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    childTaxCreditQualifyingChild: true,
    eitcQualifyingChild: true,
    otherDependentCreditEligible: false,
  });
}

test("MD · a family lease assumes no subsidy, separate from senior or disability eligibility", () => {
  const s = household("MD", 33, 3600, "rent");
  assert.ok(!read(s).find("subsidy"));
  oneChild(s);
  replay(s, "subsidy", "unsubsidized");
  const before = read(s);
  const supported = read(before.edit("subsidy", "subsidized"));
  assert.ok(!supported.find("subsidy"));
  assert.ok(supported.total > before.total);
});

test("KS · a gross bill can supply both the refund payment and the itemized deduction", () => {
  const s = household("KS", 30, 25400, 1850);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  oneChild(s);
  replay(s, "eligibleGeneralPropertyTax", 1850);
  const before = read(s);
  assert.ok(read(before.edit("eligibleGeneralPropertyTax", "0")).total > before.total);
});

test("PA · a senior's income still counts when it rules out the rebate", () => {
  const s = household("PA", 67, 62400, "rent");
  replay(s, "householdIncomeLine13", 62400);
  const before = read(s);
  assert.ok(read(before.edit("householdIncomeLine13", "46800")).total < before.total);
  assert.ok(!read(household("PA", 30, 62400, "rent")).find("householdIncomeLine13"));
});

test("NM · a partial year of rental payments supplies the senior rebate", () => {
  const s = household("NM", 75, 12500, "rent");
  s.household.monthlyQualifyingRent = 1237;
  s.household.qualifyingRentMonths = 10;
  replay(s, "nmPitRcRent", 12370);
  assert.ok(!read(household("NM", 75, 150000, "rent")).find("nmPitRcRent"));
});

// PR #1264 review. These are paired changes in signed annual tax. A declared
// answer must reproduce the blank exactly and cease to be an assumption.
for (const [key, delta] of [
  ["miOtherReceipts", 43],
  ["miAdditionalPremiums", -42],
] as const)
  test(`Michigan working-age claim · ${key} at home and away`, () => {
    for (const away of [false, true]) {
      const s = household(away ? "KY" : "MI", 32, 22500, "rent");
      s.household.monthlyQualifyingRent = 1275;
      // Hold spending and driving fixed when changing home. Otherwise the
      // Kentucky benchmarks also change Michigan sales and gasoline tax.
      if (away) {
        const q = wageComparison({ scenario: { ...s, home: "US-MI" } }, data, []).quantities;
        assert.equal(q.annualTaxableSpending.status, "available");
        assert.equal(q.annualMiles.status, "available");
        s.household.annualTaxableSpending = q.annualTaxableSpending.value;
        s.household.annualMiles = q.annualMiles.value;
      }
      for (const value of [undefined, 0, 2200]) {
        s.filingUnit[key] = value;
        const estimate = wageComparison({ scenario: s, destination: away ? "US-MI" : "US-KY" }, data, []);
        const result = away ? estimate.destination : estimate.home;
        assert.equal(result.status, "available");
        assert.equal(result.tax.status, "complete");
        assert.equal(result.tax.netYearlyTax.toFixed(2), (1834.48 + (value ? delta : 0)).toFixed(2));
        assert.deepEqual(
          result.assumedAnswers.filter(a => a.control === key).map(a => a.effective),
          value === undefined ? ["$0"] : [],
        );
      }
    }
  });

test("NY renter · ordinary pension and half the payments after the birthday", () => {
  const s = household("NY", 60, 22000, "rent");
  s.household.monthlyQualifyingRent = 1275;
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 31000;
  const before = read(s);
  assert.equal(before.total.toFixed(2), "8485.38");
  Object.assign(a, { nyPension: "ordinary", nyDisabilityPay: 0, nyAfterBirthday: 15500 });
  assert.equal(read(s).total, before.total);
  a.nyAfterBirthday = 0;
  assert.equal(read(s).total.toFixed(2), "9562.92");
});
