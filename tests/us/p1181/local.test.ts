import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const cents = (n: number | undefined | null) => Number(n?.toFixed(2));

function marylandBar(s: UsScenario) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-MD" || j.jurisdiction === s.home);
  const result = calculateHousehold(s, { ...year, jurisdictions }).results.find(r => r.jurisdiction === "US-MD");
  assert.ok(result);
  return result;
}

function maryland(s: UsScenario) {
  const result = marylandBar(s);
  assert.ok(result.tax.eligibleForRanking);
  assert.equal(result.incomeTax.status, "complete");
  const amount = (id: string) => cents(result.tax.lines.find(line => line.id === id)?.amount);
  return {
    local: [amount("county-income"), amount("city-income")],
    annual: cents(result.tax.netYearlyTax),
    income: result.incomeTax.value,
  };
}

// Independently calculated from Form 502 and the Census file in p1181.md.
for (const row of golden.households) {
  test(`Maryland saved ${row.profile} ${row.wages ?? "launch"}`, () => {
    const profile = profiles.find(p => p.id === row.profile);
    assert.ok(profile);
    const s = profileScenario(profile, row.owner ? "owner" : "renter", "US-MD");
    row.wages?.forEach((grossAnnualWages, i) => {
      Object.assign(s.filingUnit.adults[i], {
        age: 35,
        grossAnnualWages,
        annualHealthPremium: 0,
        healthPremiumTreatment: "section125",
      });
    });
    const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
    assert.ok(draft);
    const { income, local, annual } = maryland(wholeDollarScenario(draft));
    assert.equal(income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.deepEqual(local, [row.county, row.city]);
    assert.equal(annual, row.annual);
    if (row.salt) assert.equal(cents(income.federal.allowedSalt), row.salt);
  });
}

test("Maryland comparison prices the household even at the benchmark wage and ignores home overrides", () => {
  const { wages, county, city, annual } = golden.destination;
  const s = household("US-TX", {
    wages: [wages],
    overrides: { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 1 },
  });
  const result = maryland(s);
  assert.deepEqual(result.local, [county, city]);
  assert.equal(result.annual, annual);
});

test("Maryland wage bills retain Census and state sources even at zero below the filing floor", () => {
  for (const wages of [30000, 1000]) {
    const s = household("US-MD", { wages: [wages] });
    const bar = marylandBar(s);
    for (const id of ["county-income", "city-income"]) {
      const line = bar.tax.lines.find(l => l.id === id);
      assert.ok(line?.householdLocal && line.amount !== undefined);
      assert.equal(line.amount === 0, wages === 1000);
      const sources = line.evidence.flatMap(e => e.sources);
      assert.ok(sources.includes("p4-sa-census-counties"));
      assert.ok(sources.includes("p4-sa-md-return"));
    }
    s.homeOverrides = { home: s.home, year: 2026, countyEffectivePercentOfGross: 0 };
    const lines = marylandBar(s).tax.lines;
    assert.equal(lines.find(l => l.id === "county-income")?.householdLocal, undefined);
    assert.equal(lines.find(l => l.id === "city-income")?.householdLocal, true);
  }
});

function pensionCare(wages: number, pension: number, expenses: number) {
  const s = household("US-MD", { status: "married-filing-jointly", wages: [wages, 0], adultAge: 60 });
  const [earner, spouse] = s.filingUnit.adults;
  earner.annualQualifyingPension = pension;
  earner.mdPension = "unclassified";
  s.filingUnit.mdPensionDisability = false;
  s.filingUnit.dependentCare = {
    persons: [{ personId: spouse.id, ageAtCare: 60, incapableOfSelfCare: true, netExpenses: expenses }],
  };
  return s;
}

function savedMaryland(s: UsScenario) {
  const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(draft);
  return marylandBar(wholeDollarScenario(draft)).tax;
}

test("Together blank pension class and care months exceed $15, while either answer restores ranking", () => {
  const g = golden.pensionCare;
  const s = pensionCare(g.wages, g.pension, g.expenses);
  const unknown = savedMaryland(s);
  assert.equal(unknown.netYearlyTax, g.bothBlank);
  assert.equal(unknown.eligibleForRanking, false);
  assert.equal(unknown.knownTaxSubtotal, 6885);
  assert.deepEqual(
    unknown.gaps.map(gap => gap.path),
    ["county-income", "city-income", "income-election"],
  );
  assert.match(unknown.gaps[2].reason, /^annualQualifyingPension: Classify each recipient's pension/);
  s.filingUnit.adults.reverse();
  assert.equal(savedMaryland(s).eligibleForRanking, false);
  s.filingUnit.adults.reverse();
  const earner = s.filingUnit.adults[0];
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  earner.mdPension = "ordinary";
  assert.equal(maryland(s).annual, g.ordinaryOneMonth);
  care.deemedEarningsMonths = [{ workerId: "adult-1", month: 1, reason: "incapable", actualEarnedIncome: 0 }];
  assert.equal(maryland(s).annual, g.ordinaryOneMonth);
  earner.mdPension = "unclassified";
  assert.equal(maryland(s).annual, g.ordinaryOneMonth);
  care.deemedEarningsMonths.push({ ...care.deemedEarningsMonths[0], month: 2 });
  earner.mdPension = "military";
  assert.equal(maryland(s).annual, g.militaryTwoMonths);
});

test("A comparison uses the Maryland range, and entered rates replace only their own component", () => {
  const s = pensionCare(70000, 79, 266);
  s.home = "US-TX";
  s.homeOverrides = { home: s.home, year: 2026, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
  assert.equal(savedMaryland(s).eligibleForRanking, false);
  // With just the city entered the county still moves the combined spread above $15.
  const partial = pensionCare(90000, 70, 268);
  partial.homeOverrides = { home: partial.home, year: 2026, cityEffectivePercentOfGross: 0 };
  assert.equal(savedMaryland(partial).eligibleForRanking, false);
  // The reverse leaves only the much smaller Baltimore City contribution.
  partial.homeOverrides = { home: partial.home, year: 2026, countyEffectivePercentOfGross: 0 };
  assert.equal(savedMaryland(partial).eligibleForRanking, true);
});

for (const row of golden.overlap) {
  test(`Maryland counts the shared table step once at $${row.expenses} of care`, () => {
    const s = pensionCare(row.wages, row.pension, row.expenses);
    if (row.countyRate !== undefined)
      s.homeOverrides = { home: s.home, year: 2026, countyEffectivePercentOfGross: row.countyRate };
    const unknown = savedMaryland(s);
    assert.equal(unknown.eligibleForRanking, true);
    assert.equal(cents(unknown.netYearlyTax), row.high);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    const earner = s.filingUnit.adults[0];
    earner.mdPension = "ordinary";
    care.deemedEarningsMonths = [{ workerId: "adult-1", month: 1, reason: "incapable", actualEarnedIncome: 0 }];
    assert.equal(maryland(s).annual, row.high);
    earner.mdPension = "military";
    care.deemedEarningsMonths.push({ ...care.deemedEarningsMonths[0], month: 2 });
    assert.equal(maryland(s).annual, row.low);
  });
}

test("Maryland checks the care minimum inside a federal itemization step", () => {
  const s = pensionCare(89960, 200, 260);
  s.tenure = "owner";
  s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true };
  s.household.annualMortgageInterest = 33000;
  const unknown = savedMaryland(s);
  assert.equal(unknown.eligibleForRanking, false);
  assert.match(unknown.gaps.at(-1)?.reason ?? "", /^annualQualifyingPension:/);
  // Neither end alone shows the $15.77 spread. With $150 excluded, federal tax is still in the lower row.
  const adult = s.filingUnit.adults[0];
  adult.mdPension = "ordinary";
  assert.equal(cents(maryland(s).income.score), 9311.62);
  adult.mdPension = "military";
  assert.equal(cents(maryland(s).income.careMinimum), 9298.67);
  // Move $50 of taxable income to wages to price the same partial exclusion. Score excludes payroll.
  adult.grossAnnualWages += 50;
  adult.annualQualifyingPension = 150;
  assert.equal(cents(maryland(s).income.careMinimum), 9295.85);
});

test("The combined screen keeps equality, small ranges and two entered rates rankable", () => {
  const atLimit = pensionCare(89917, 1, 276);
  atLimit.homeOverrides = { home: atLimit.home, year: 2026, countyEffectivePercentOfGross: 0 };
  assert.equal(savedMaryland(atLimit).eligibleForRanking, true);
  const over = pensionCare(89917, 1, 277);
  over.homeOverrides = atLimit.homeOverrides;
  assert.equal(savedMaryland(over).eligibleForRanking, false);
  const small = pensionCare(90047, 20, 270);
  small.homeOverrides = atLimit.homeOverrides;
  assert.equal(savedMaryland(small).eligibleForRanking, true);
  assert.equal(savedMaryland(pensionCare(90000, 70, 265)).eligibleForRanking, true);
  const entered = pensionCare(90047, 20, 273);
  entered.homeOverrides = { ...atLimit.homeOverrides, cityEffectivePercentOfGross: 0 };
  assert.equal(savedMaryland(entered).eligibleForRanking, true);
  assert.equal(maryland(entered).income.careMinimum, undefined);
});

test("Named Maryland returns do not use statewide household estimates", () => {
  const s = household("US-MD", { wages: [60000], overrides: { marylandLocality: "baltimore-city" } });
  const bar = marylandBar(s);
  assert.equal(bar.tax.eligibleForRanking, true);
  assert.equal(
    bar.tax.lines.some(line => line.householdLocal),
    false,
  );
  assert.deepEqual(maryland(s).local, [0, 1709]);
});

test("Maryland incomplete returns keep only independently entered local bills in the subtotal", () => {
  for (const home of ["US-MD", "US-TX"] as const) {
    for (const [county, city] of [
      [undefined, undefined],
      [2, undefined],
      [undefined, 1],
      [0, 0],
    ]) {
      const s = pensionCare(90000, 500, 268);
      s.home = home;
      s.homeOverrides = { home, year: 2026, countyEffectivePercentOfGross: county, cityEffectivePercentOfGross: city };
      const tax = savedMaryland(s);
      assert.equal(tax.eligibleForRanking, false);
      const rates = home === "US-MD" ? [county, city] : [];
      assert.equal(tax.knownTaxSubtotal, 6885 + 900 * ((rates[0] ?? 0) + (rates[1] ?? 0)));
      for (const [i, id] of ["county-income", "city-income"].entries()) {
        const line: TaxLine | undefined = tax.lines.find(l => l.id === id);
        assert.ok(line);
        const rate = rates[i];
        assert.equal(line.householdLocal, rate === undefined ? true : undefined);
        assert.equal(line.status === "missing", rate === undefined);
        assert.equal(line.amount, rate === undefined ? undefined : 900 * rate);
      }
    }
  }
});

test("Each entered percentage replaces just its own bill on gross wages", () => {
  const s = household("US-MD", { wages: [60000] });
  s.filingUnit.adults[0].annualHealthPremium = 1672;
  assert.ok(s.homeOverrides);
  for (const percent of [0, 2]) {
    s.homeOverrides.cityEffectivePercentOfGross = percent;
    assert.deepEqual(maryland(s).local, [1451, 600 * percent]);
    s.homeOverrides.countyEffectivePercentOfGross = percent;
    assert.deepEqual(maryland(s).local, [600 * percent, 600 * percent]);
    delete s.homeOverrides.cityEffectivePercentOfGross;
    assert.deepEqual(maryland(s).local, [600 * percent, 150.57]);
    delete s.homeOverrides.countyEffectivePercentOfGross;
  }
});

test("Worksheet 19C clears each bill through the poverty limit", () => {
  for (const [wage, county, city] of golden.poverty) {
    const s = household("US-MD", { status: "head-of-household", wages: [wage], dependents: [child(20), child(21)] });
    assert.deepEqual(maryland(s).local, [county, city]);
  }
});

test("A head uses the joint local schedules above the first Anne Arundel band", () => {
  const s = household("US-MD", { status: "head-of-household", wages: [88251], dependents: [child(8)] });
  assert.deepEqual(maryland(s).local, [2096.04, 218.34]);
});

test("A dollar of unclassified pension matters only on crossing Frederick's upper threshold", () => {
  const s = household("US-MD", { wages: [154399], adultAge: 70 });
  s.filingUnit.mdRtcIncome = 90000;
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 1;
  adult.mdPension = "unclassified";
  assert.deepEqual(maryland(s).local, [4230.08, 436.69]);
  adult.grossAnnualWages++;
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home);
  const [unknown] = calculateHousehold(s, { ...year, jurisdictions }).results;
  assert.equal(unknown.tax.netYearlyTax, null);
  assert.equal(unknown.tax.eligibleForRanking, false);
  adult.mdPension = "ordinary";
  assert.deepEqual(maryland(s).local, [4230.08, 436.69]);
  adult.mdPension = "ineligible";
  assert.deepEqual(maryland(s).local, [4247.48, 436.69]);
});

test("Frederick changes rates on the full joint base with wages and a taxable pension", () => {
  for (const [taxable, county, city] of golden.joint) {
    const s = household("US-MD", { status: "married-filing-jointly", wages: [60000, 0] });
    const exemptions = taxable <= 100001 ? 6400 : 0;
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: taxable + 6850 + exemptions - 60000,
      mdPension: "ineligible",
    });
    const result = maryland(s);
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.deepEqual(result.local, [county, city]);
  }
});
