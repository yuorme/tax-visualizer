import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultUsScenario,
  readUsDraft,
  restoreUsScenario,
  usScenarioHash,
} from "../../../src/ui/country/us-scenario.ts";
import { changeHome, outsideWorkingAgeCoverage, type UsScenario } from "../../../src/us/contracts/household.ts";
import { assumedSeniorResidence, ohioExample } from "../../../src/us/data/senior-residences.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
import { filed, local } from "../p841/support.ts";
import golden from "./golden.json" with { type: "json" };
import review from "./round1.json" with { type: "json" };

// Independent sums and form lines are in docs/verification/2026/us/p664-oh.md.
const only = (...codes: string[]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
});
const data = only("US-OH");
/** The Ohio bar, with the home's own data for its spending, mileage and home value defaults. */
function ohioBar(s: UsScenario) {
  const bar = calculateHousehold(s, only(s.home, "US-OH")).results.find(r => r.jurisdiction === "US-OH");
  assert.ok(bar);
  return bar;
}
const { profiles, editableInputs } = loadProfiles(2026);
type Split = NonNullable<UsScenario["filingUnit"]["ohMedicalPremiums"]>;

interface Case {
  wages: number[];
  ages: number[];
  children?: number[];
  /** Annual premium entries. Null keeps the page's default. */
  premiums?: (number | null)[];
  medical: number;
  /** An owner's mortgage interest and property tax bill. */
  mortgage?: number;
  property?: number;
}
/** No spending or driving, so the total holds income, payroll, local and any property taxes alone. */
function resident(
  { wages, ages, children = [], premiums = [], medical, mortgage, property }: Case,
  home: UsScenario["home"] = "US-OH",
) {
  const s = household(home, {
    wages,
    status: wages.length > 1 ? "married-filing-jointly" : "single",
    dependents: children.map(age => child(age)),
    entries: { annualUnreimbursedMedical: medical, ...(mortgage && { annualMortgageInterest: mortgage }) },
    ...(property && { tenure: "owner", overrides: { annualPropertyBill: property } }),
  });
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  for (const [i, adult] of s.filingUnit.adults.entries()) {
    adult.age = ages[i];
    delete adult.healthPremiumTreatment;
    delete adult.annualHealthPremium;
    if (typeof premiums[i] === "number") adult.annualHealthPremium = premiums[i];
  }
  return s;
}
const afterTax = (s: UsScenario, ...workers: number[]) => {
  for (const i of workers) s.filingUnit.adults[i].healthPremiumTreatment = "after-tax";
  return s;
};
function example(s: UsScenario) {
  s.seniorResidence = "launch-2026";
  return ohioExample(s);
}
function total(s: UsScenario) {
  const { tax } = complete(s, data).bar;
  assert.equal(tax.status, "complete");
  return tax.netYearlyTax;
}
const line1 = (amount: number, includedInOtherMedical = amount): Split => ({
  withoutMedicareOrEmployerPlan: amount,
  federalEligibleLine1: amount,
  longTermCare: 0,
  includedInOtherMedical,
});
const care = (amount: number, longTermCareInsuredId: string): Split => ({
  withoutMedicareOrEmployerPlan: 0,
  longTermCare: amount,
  federalEligibleLongTermCare: amount,
  longTermCareInsuredId,
  includedInOtherMedical: amount,
});
function gaps(s: UsScenario) {
  const bar = ohioBar(s);
  assert.equal(bar.tax.status, "incomplete");
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  return bar.tax.gaps.map(g => `${g.path} ${g.reason}`).join("\n");
}
const near6 = (actual: number | null, expected: number) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

for (const [name, expected] of Object.entries(golden.complete))
  test(`Ohio medical worksheet with an employer plan, at home and beside Texas: ${name}`, () => {
    const setup = expected as unknown as Case;
    const s = example(resident(setup));
    if (name === "second-premium-after-tax") afterTax(s, 1);
    const away = example(resident(setup, "US-TX"));
    if (name === "second-premium-after-tax") afterTax(away, 1);
    const result = complete(s, data);
    // An entered property bill belongs to the home alone, so the owner has no matching column.
    for (const bar of setup.property ? [result.bar] : [result.bar, ohioBar(away)]) {
      assert.equal(bar.tax.status, "complete");
      near6(bar.tax.netYearlyTax, expected.total);
      const line = (id: string) => bar.tax.lines.find(l => l.id === id)?.amount;
      near(line("state-income"), expected.state, `${name} state`);
      near(line("county-income"), expected.school / golden.population, `${name} school`);
      near(line("city-income"), expected.city / golden.population, `${name} city`);
      near(line("federal-income"), expected.federal, `${name} federal`);
    }
    const [base] = result.income.stateReturn.bases;
    assert.equal(base.subtractions, expected.deduction);
    assert.equal(base.taxableIncome, expected.taxable);
    assert.match(JSON.stringify(result.bar.tax.lines), /subject to the Ohio AGI floor/);
  });

test("Long-term care premiums already above the floor leave the Ohio deduction unchanged", () => {
  const { "single-medical": single, "family-default-plan": family } = golden.complete;
  const one = resident(single);
  one.filingUnit.ohMedicalPremiums = care(500, "adult-0");
  near6(total(one), single.total);
  const four = resident(family);
  four.filingUnit.ohMedicalPremiums = care(500, "child-7");
  near6(total(four), family.total);
  // The wrong line would understate the household's tax by $129.
  one.filingUnit.ohMedicalPremiums = line1(15000);
  near6(total(one), golden.line1["single-medical"]);
});

test("Personal annual payroll amounts cannot establish every month's eligibility", () => {
  const wages = [60000, 40000];
  for (const setup of Object.values(golden.complete)) {
    const s = resident(setup);
    if (setup === golden.complete["second-premium-after-tax"]) afterTax(s, 1);
    assert.match(gaps(s), /ohMedicalPremiums/);
    s.filingUnit.ohMedicalPremiums = line1(0);
    near6(total(s), setup.total);
  }
  // An explicit zero premium says nothing about marketplace premiums inside the medical entry.
  assert.match(
    gaps(resident({ wages: [60000], ages: [35], premiums: [0], medical: 15000 })),
    /ohMedicalPremiums.*#664/,
  );

  // One spouse's own premium does not show that the other could join.
  const one = resident({ wages, ages: [40, 40], premiums: [3000, 0], medical: 15000 });
  assert.match(gaps(one), /ohMedicalPremiums/);
  for (const [i, split] of [line1(0), line1(15000)].entries()) {
    one.filingUnit.ohMedicalPremiums = split;
    near6(total(one), golden.line1["one-spouse-pretax"][i]);
  }

  // The launch check's $3,000 premium for each earner. Its true worksheet line moves tax by $89 and $169.
  const single = afterTax(resident({ wages: [60000], ages: [35], premiums: [3000], medical: 0 }), 0);
  const family = afterTax(
    resident({ wages, ages: [40, 38], children: [7, 11], premiums: [3000, 3000], medical: 0 }),
    0,
    1,
  );
  for (const [s, premium, totals] of [
    [single, 3000, golden.line1["single-after-tax"]],
    [family, 6000, golden.line1["family-after-tax"]],
  ] as const) {
    assert.match(gaps(s), /ohMedicalPremiums/);
    for (const [i, amount] of [0, premium].entries()) {
      s.filingUnit.ohMedicalPremiums = line1(amount, 0);
      near6(total(s), totals[i]);
    }
  }
});

test("Schedule A's age limit bounds the long-term care premiums a medical entry can hold", () => {
  const [[through, first], [next, second]] = golden.longTermCare.limits;
  const [ordinary, limited, over] = golden.longTermCare.totals;
  const zero = {
    home: "US-OH" as const,
    year: 2026 as const,
    cityEffectivePercentOfGross: 0,
    countyEffectivePercentOfGross: 0,
  };
  const setup = { wages: [60000], ages: [through], medical: 2000 };
  const s = example(resident(setup));
  s.homeOverrides = zero;
  near6(total(s), ordinary);
  s.filingUnit.ohMedicalPremiums = care(first, "adult-0");
  near6(total(s), limited);
  assert.ok(ordinary - limited <= 15);

  const birthday = example(resident(setup));
  birthday.homeOverrides = zero;
  birthday.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.match(gaps(birthday), /ohMedicalPremiums/);

  const older = example(resident({ ...setup, ages: [next] }));
  older.homeOverrides = zero;
  assert.match(gaps(older), /ohMedicalPremiums/);
  older.filingUnit.ohMedicalPremiums = care(second, "adult-0");
  near6(total(older), over);
  assert.ok(ordinary - over > 15);

  // Each insured person has a separate limit, so a second person can double the effect.
  const joint = example(resident({ wages: [60000, 40000], ages: [through, through], medical: 2000 }));
  joint.homeOverrides = zero;
  assert.match(gaps(joint), /ohMedicalPremiums/);
  // A $400 entry cannot hold more than $400 of premiums: 2.75% × $400 = $11.
  joint.household.annualUnreimbursedMedical = 400;
  complete(joint, data);
});

test("The school return makes the spread exactly $15, and the weighted returns exceed it", () => {
  const s = example(resident({ wages: [60000], ages: [40], medical: 2000 }));
  assert.match(gaps(s), /ohMedicalPremiums/);
  const district = example(resident({ wages: [60000], ages: [40], medical: 2000 }));
  district.homeOverrides = {
    home: "US-OH",
    year: 2026,
    cityEffectivePercentOfGross: 0,
    ohSchoolDistrict: { base: "earned", ratePercent: 0.25 },
  };
  near6(total(district), golden.earnedQuarterPercent[0]);
  for (const [i, amount] of [0, 500].entries()) {
    s.filingUnit.ohMedicalPremiums = district.filingUnit.ohMedicalPremiums = care(amount, "adult-0");
    near6(total(s), golden.weightedLocal[i]);
    near6(total(district), golden.earnedQuarterPercent[i]);
  }
});

test("An unanswered Ohio election is the only question left beside a harmless medical entry", () => {
  const s = resident({ ...golden.complete["single-medical"], medical: 1 });
  const known = complete(s, data);
  delete s.filingUnit.ohPriorLumpSumRetirementCredit;
  const reasons = gaps(s);
  assert.match(reasons, /ohPriorLumpSumRetirementCredit.*#664/);
  assert.doesNotMatch(reasons, /ohMedicalPremiums/);
  const ref = structuredClone(s);
  ref.filingUnit.ohPriorLumpSumRetirementCredit = false;
  const result = filed(s, ref);
  assert.equal(result.status, "incomplete");
  assert.deepEqual(
    result.gaps.map(g => g.path),
    ["ohPriorLumpSumRetirementCredit"],
  );
  const [bar] = calculateHousehold(s, data).results;
  const line = (id: string) => bar.tax.lines.find(l => l.id === id)?.amount;
  assert.equal(line("county-income"), known.tax("county-income"));
  assert.equal(line("city-income"), known.tax("city-income"));
  // A material question still appears beside it.
  s.household.annualUnreimbursedMedical = 15000;
  assert.match(gaps(s), /ohMedicalPremiums/);
});

test("Ohio medical edits equal the explicit worksheet in both tenures and retain the personal gap", () => {
  for (const [name, expected] of Object.entries(golden.edits)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile && editableInputs.profiles.includes(name));
    for (const tenure of profile.tenures) {
      for (const [id, amounts] of Object.entries(expected)) {
        const edit = editableInputs.edits.find(e => e.id === id);
        assert.ok(edit);
        const s = editedScenario(profileScenario(profile, tenure, "US-OH"), edit);
        assert.ok(!("invalid" in s));
        const assumed = total(s);
        assert.equal(assumed?.toFixed(2), amounts[tenure].toFixed(2));
        delete s.seniorResidence;
        s.filingUnit.ohPriorLumpSumRetirementCredit = false;
        assert.match(gaps(s), /ohMedicalPremiums/);
        s.filingUnit.ohMedicalPremiums = line1(0);
        assert.equal(total(s), assumed);
        if (id === "medical-expenses") {
          s.filingUnit.ohMedicalPremiums = care(500, s.filingUnit.adults[0].id);
          assert.equal(total(s), assumed);
        }
      }
    }
  }
});

for (const profile of profiles)
  for (const tenure of profile.tenures)
    test(`Ohio completes the launch household at home and beside New York: ${profile.id} ${tenure}`, () => {
      for (const home of ["US-OH", "US-NY"] as const) {
        const s = profileScenario(profile, tenure, home, "US-OH");
        const { tax } = ohioBar(s);
        assert.equal(tax.status, "complete");
        // Replay as a personal household. Either a prior carry can absorb the
        // remaining state tax, or even the largest award leaves the same total.
        if (!s.filingUnit.adults.some(outsideWorkingAgeCoverage)) {
          const old = ohioBar(restoreUsScenario(JSON.parse(JSON.stringify(s)))).tax;
          const state = tax.lines.find(l => l.id === "state-income")?.amount;
          assert.ok(typeof state === "number");
          if (state === 0) assert.equal(old.netYearlyTax, tax.netYearlyTax);
          else {
            assert.ok(state > 15);
            assert.equal(old.status, "incomplete");
            assert.match(JSON.stringify(old.gaps), /ohPriorLumpSumRetirementCredit/);
          }
        }
        // The launch assumption equals the answer a household without the credit gives, and only that answer.
        s.filingUnit.ohPriorLumpSumRetirementCredit = false;
        assert.equal(ohioBar(s).tax.netYearlyTax, tax.netYearlyTax);
      }
    });

test("The Ohio launch claim means no earlier election and leaves pensions unclassified", () => {
  const s = example(household("US-OH", { wages: [60000] }));
  const [adult] = s.filingUnit.adults;
  delete s.filingUnit.ohPriorLumpSumRetirementCredit;
  adult.annualQualifyingPension = 10000;
  assert.match(gaps(s), /ohRetirementIncome/);
  adult.ohRetirementIncome = 10000;
  // Over $8,000 of retirement income keeps the full $200 annual credit, which an earlier election would bar.
  const state = () => complete(s, data).bar.tax.lines.find(l => l.id === "state-income")?.amount ?? 0;
  const launched = state();
  s.filingUnit.ohPriorLumpSumRetirementCredit = true;
  s.filingUnit.ohAnnualLumpSumCarryforward = 0;
  assert.equal(state() - launched, 200);
});

test("Ohio prices the carry after care, exemptions and the EITC, even beside an unanswered medical dollar", () => {
  const profile = profiles.find(p => p.id === "hoh-child-care");
  assert.ok(profile);
  const expected = review.childCare;
  for (const tenure of profile.tenures) {
    for (const home of ["US-OH", "US-NY"] as const) {
      const s = profileScenario({ ...profile, seniorResidence: undefined }, tenure, home, "US-OH");
      const ref = structuredClone(s);
      ref.filingUnit.ohPriorLumpSumRetirementCredit = false;
      const no = ohioBar(ref);
      assert.equal(no.incomeTax.status, "complete");
      const {
        federal,
        stateTaxes: [tax],
      } = no.incomeTax.value;
      assert.equal(federal.earnedIncomeCredit, expected.federalEitc);
      assert.equal(tax.taxBeforeCredits, expected.before);
      assert.equal(tax.returnLines["credit:oh-dependent-care:applied"], expected.care);
      assert.equal(tax.returnLines["credit:oh-exemption-credit:applied"], expected.exemption);
      assert.equal(tax.returnLines["credit:oh-eitc:applied"], expected.appliedEitc);
      assert.equal(tax.netIncomeTax, 0);
      if (home === "US-OH") assert.equal(no.tax.netYearlyTax?.toFixed(2), expected.home[tenure].toFixed(2));
      else if (tenure === "renter") assert.equal(no.tax.netYearlyTax?.toFixed(2), expected.besideNY.toFixed(2));
      for (const medical of [0, 1]) {
        s.household.annualUnreimbursedMedical = medical;
        for (const history of [undefined, true]) {
          s.filingUnit.ohPriorLumpSumRetirementCredit = history;
          assert.equal(ohioBar(s).tax.netYearlyTax, no.tax.netYearlyTax);
          if (home === "US-OH") {
            const result = filed(s, ref);
            assert.equal(result.status, "complete");
            assert.equal(result.value.netIncomeTax, 0);
          }
        }
      }
    }
  }
});

test("The remaining Ohio liability can be exactly $15 or one EITC table row beyond it", () => {
  for (const { wages, tax, federalEitc, state } of review.remaining) {
    const s = household("US-OH", {
      wages: [wages],
      status: "head-of-household",
      dependents: [child(5)],
      overrides: local,
    });
    const known = complete(s, data);
    assert.equal(known.income.stateTaxes[0].taxBeforeCredits, tax);
    assert.equal(known.income.federal.earnedIncomeCredit, federalEitc);
    assert.equal(known.tax("state-income"), state);
    const ref = structuredClone(s);
    delete s.filingUnit.ohPriorLumpSumRetirementCredit;
    const result = filed(s, ref);
    if (state === 15) {
      assert.equal(result.status, "complete");
      assert.equal(result.value.netIncomeTax, state);
      assert.equal(total(s), known.bar.tax.netYearlyTax);
      assert.match(JSON.stringify(ohioBar(s).tax.lines), /Assumes no prior Ohio/);
      // A $100 deduction lowers the 1% district payment by another dollar.
      // The filed return holds that payment fixed. The household must include it.
      const combined = structuredClone(s);
      combined.household.annualUnreimbursedMedical = 100;
      combined.homeOverrides = {
        home: "US-OH",
        year: 2026,
        cityEffectivePercentOfGross: 0,
        ohSchoolDistrict: { base: "earned", ratePercent: 1 },
      };
      assert.match(gaps(combined), /ohMedicalPremiums/);
      assert.equal(filed(combined, ref).status, "complete");
      combined.filingUnit.ohPriorLumpSumRetirementCredit = false;
      const high = total(combined);
      combined.filingUnit.ohPriorLumpSumRetirementCredit = true;
      combined.filingUnit.ohAnnualLumpSumCarryforward = tax;
      combined.filingUnit.ohMedicalPremiums = line1(100);
      near(high - total(combined), 16, "combined spread");
    } else {
      assert.equal(result.status, "incomplete");
      assert.match(JSON.stringify(result.gaps), /ohPriorLumpSumRetirementCredit/);
      assert.match(gaps(s), /ohPriorLumpSumRetirementCredit/);
    }
    s.filingUnit.ohPriorLumpSumRetirementCredit = true;
    s.filingUnit.ohAnnualLumpSumCarryforward = tax;
    assert.equal(complete(s, data).tax("state-income"), 0);
  }
});

test("An intermediate Ohio carry can save more than the maximum after Schedule A", () => {
  const { wages, mortgage, property, carry, taxable, savings } = review.itemizer;
  const s = household("US-OH", {
    status: "head-of-household",
    wages: [wages],
    dependents: [child(5)],
    tenure: "owner",
    entries: { annualMortgageInterest: mortgage },
    overrides: { ...local, annualPropertyBill: property },
  });
  const no = total(s);
  delete s.filingUnit.ohPriorLumpSumRetirementCredit;
  assert.match(gaps(s), /ohPriorLumpSumRetirementCredit/);
  s.filingUnit.ohPriorLumpSumRetirementCredit = true;
  assert.match(gaps(s), /ohAnnualLumpSumCarryforward/);
  for (const [i, amount] of carry.entries()) {
    s.filingUnit.ohAnnualLumpSumCarryforward = amount;
    const result = complete(s, data);
    assert.equal(result.income.federal.taxableIncome, taxable[i]);
    assert.equal(result.bar.tax.status, "complete");
    near(no - result.bar.tax.netYearlyTax, savings[i], "net saving");
  }
});

test("A filed medical dollar can save $1 or cross the zero band", () => {
  for (const { wages, ordinary, full } of review.filed) {
    const s = household("US-OH", { wages: [wages], overrides: local, entries: { annualUnreimbursedMedical: 1 } });
    const ref = structuredClone(s);
    ref.filingUnit.ohMedicalPremiums = line1(0);
    const blank = filed(s, ref);
    if (ordinary - full <= 15) {
      assert.equal(blank.status, "complete");
      assert.equal(blank.value.netIncomeTax, ordinary);
      assert.equal(total(s), 10820);
    } else {
      assert.equal(blank.status, "incomplete");
      assert.match(JSON.stringify(blank.gaps), /ohMedicalPremiums/);
      assert.match(gaps(s), /ohMedicalPremiums/);
    }
    for (const [dollars, expected] of [ordinary, full].entries()) {
      s.filingUnit.ohMedicalPremiums = line1(dollars);
      const explicit = filed(s, ref);
      assert.equal(explicit.status, "complete");
      assert.equal(explicit.value.netIncomeTax, expected);
      if (ordinary - full === 1) assert.equal(total(s), 10820 - dollars);
    }
  }
});

test("The long-term care limit includes each insured dependent", () => {
  const { wages, children, medical, ordinary, full } = review.insured;
  const s = example(
    household("US-OH", {
      status: "head-of-household",
      wages: [wages],
      dependents: children.map(age => child(age)),
      overrides: local,
      entries: { annualUnreimbursedMedical: medical },
    }),
  );
  assert.match(gaps(s), /ohMedicalPremiums/);
  // The same fully deductible total on line 1 models four separately capped $500 premiums.
  for (const [amount, expected] of [
    [0, ordinary],
    [medical, full],
  ]) {
    s.filingUnit.ohMedicalPremiums = line1(amount);
    assert.equal(complete(s, data).tax("state-income"), expected);
  }
});

test("An old residence tag in saved and shared drafts supplies neither Ohio answer", () => {
  for (const home of ["US-OH", "US-NY"] as const) {
    const old = afterTax(resident({ wages: [60000], ages: [35], premiums: [3000], medical: 0 }, home), 0);
    old.seniorResidence = "launch-2026";
    delete old.filingUnit.ohPriorLumpSumRetirementCredit;
    const { country, year, ...draft } = old;
    const hash = new URLSearchParams({ s: "1", country, year: String(year), draft: JSON.stringify(draft) });
    for (const s of [readUsDraft(hash), restoreUsScenario(JSON.parse(JSON.stringify(old)))]) {
      assert.ok(s);
      assert.equal(usScenarioHash(s), `#${hash}`);
      assert.equal(assumedSeniorResidence(s, "US-OH"), undefined);
      assert.match(gaps(s), /ohMedicalPremiums/);
      s.filingUnit.ohMedicalPremiums = line1(0);
      assert.match(gaps(s), /ohPriorLumpSumRetirementCredit/);
      s.filingUnit.ohPriorLumpSumRetirementCredit = false;
      near6(ohioBar(s).tax.netYearlyTax, review.legacy.ordinary);
      delete s.filingUnit.ohMedicalPremiums;
      assert.match(gaps(s), /ohMedicalPremiums/);
      s.filingUnit.ohMedicalPremiums = line1(3000, 0);
      s.filingUnit.ohPriorLumpSumRetirementCredit = true;
      s.filingUnit.ohAnnualLumpSumCarryforward = golden.carryforward;
      near6(ohioBar(s).tax.netYearlyTax, review.legacy.both);
    }
  }
});

test("Personal Ohio households confirm the election through the Retirement topic, home and destination", () => {
  const annual = golden.carryforward;
  for (const [home, destination] of [
    ["US-OH", undefined],
    ["US-CA", "US-OH"],
  ] as const) {
    const s = changeHome(defaultUsScenario(), home);
    s.filingUnit.adults[0].grossAnnualWages = 60000;
    const view = viewSchema.parse({ destination });
    const ohio = () => ohioBar(s).tax;
    const before = ohio();
    assert.equal(before.status, "incomplete");
    assert.match(
      JSON.stringify(before.gaps),
      /ohPriorLumpSumRetirementCredit.*Retirement.*Prior Ohio lump sum retirement credit.*#664/,
    );
    applyTopicPending("Retirement", s, view, new Map([["ohPriorLumpSumRetirementCredit", "false"]]));
    const none = ohio();
    assert.equal(none.status, "complete");
    // The smallest first-tier credit at age 31 is $25 × 51.2 = $1,280. With no tax that year it leaves
    // $1,280 / 50.2 = $25.498... rounded to $25 for each later year.
    applyTopicPending("Retirement", s, view, new Map([["ohPriorLumpSumRetirementCredit", "true"]]));
    assert.equal(ohio().status, "incomplete");
    assert.match(gaps(s), /Retirement.*Ohio annual retirement carryforward.*#664/);
    applyTopicPending("Retirement", s, view, new Map([["ohAnnualLumpSumCarryforward", String(annual)]]));
    const carried = ohio();
    assert.equal(carried.status, "complete");
    near(none.netYearlyTax - carried.netYearlyTax, annual, "carryforward");
  }
});
