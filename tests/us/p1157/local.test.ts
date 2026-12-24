import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { Datum } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const cents = (value: number | null | undefined) => Number(value?.toFixed(2));
const only = (...codes: string[]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
});
const result = (s: UsScenario) => complete(s, only(s.home));
const local = (s: UsScenario) => {
  const { tax } = result(s);
  return [cents(tax("county-income")), cents(tax("city-income"))];
};

function scenario(wages: number, pensions: number[], owner = false, kind = "ordinary") {
  const s = household("US-MD", {
    wages: pensions.map((_, i) => (i ? 0 : wages)),
    status: pensions.length === 2 ? "married-filing-jointly" : "single",
    tenure: owner ? "owner" : "renter",
    overrides: owner ? { annualPropertyBill: 5000, propertyReliefAlreadyIncluded: true } : {},
  });
  s.filingUnit.adults.forEach((a, i) => {
    a.age = [70, 68][i];
    if (!pensions[i]) return;
    a.annualQualifyingPension = pensions[i];
    Object.assign(a, { mdPension: kind });
  });
  if (!owner) s.filingUnit.mdRtcIncome = 90000;
  return s;
}

function withheld(s: UsScenario, reason: RegExp) {
  const [bar] = calculateHousehold(s, only(s.home)).results;
  assert.ok(bar);
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), reason);
}

for (const row of golden.maryland)
  test(`Maryland annual total for wages ${row.wages}, pensions ${row.pensions} ${row.class ?? ""}`, () => {
    const s = scenario(row.wages, row.pensions, row.owner, row.class);
    s.household = {};
    for (const a of s.filingUnit.adults) {
      const gross = row.ss / row.pensions.length;
      if (gross) a.socialSecurityBenefits = { gross, taxable: gross * 0.85, nontaxable: gross * 0.15 };
    }
    const { bar, income } = result(s);
    assert.equal(income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.deepEqual(local(s), [row.county, row.city]);
    assert.equal(cents(bar.tax.netYearlyTax), row.total);
    // Schedule A line 5a includes the estimate.
    const none = structuredClone(s);
    Object.assign(none.homeOverrides ?? {}, { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 });
    const paid = (v: UsScenario) => result(v).income.estimatedStateLocalIncomeTaxPaid.value;
    assert.ok(Math.abs(paid(s) - paid(none) - row.payment) < 0.0051);
    s.filingUnit.adults.reverse();
    assert.equal(cents(result(s).bar.tax.netYearlyTax), row.total);
  });

test("Maryland explains the estimate for pensions and wages", () => {
  const line = (s: UsScenario, id: string) => {
    const found = result(s).bar.tax.lines.find(l => l.id === id);
    return found && "assumption" in found ? found.assumption : undefined;
  };
  assert.match(line(scenario(0, [60000]), "county-income") ?? "", /each county’s/);
  assert.equal(line(scenario(75000, [0]), "county-income"), countyNote);
});

const countyNote =
  "The percentage is a benchmark. We calculate each county’s tax on your Maryland taxable income, subtract local credits and weight the result by its share of Maryland residents.";
const cityNote =
  "The percentage is a benchmark. We calculate Baltimore City’s tax on your Maryland taxable income, subtract local credits and weight the result by its share of Maryland residents.";

for (const [county, city] of [
  [undefined, undefined],
  [2, undefined],
  [undefined, 1],
  [2, 1],
  [0, undefined],
  [undefined, 0],
] as const) {
  for (const home of ["US-MD", "US-TX"] as const)
    test(`Maryland pension text with ${home} home, county ${county ?? "default"}, city ${city ?? "default"}`, () => {
      const s = scenario(30000, [60000]);
      s.home = home;
      s.homeOverrides = { home, year: 2026, countyEffectivePercentOfGross: county, cityEffectivePercentOfGross: city };
      const bar = calculateHousehold(s, only("US-MD", home)).results.find(r => r.jurisdiction === "US-MD");
      assert.ok(bar);
      const note = (id: string) => {
        const line = bar.tax.lines.find(l => l.id === id);
        assert.ok(line && line.amount !== undefined);
        return line.assumption;
      };
      assert.equal(note("county-income"), home === "US-MD" && county !== undefined ? undefined : countyNote);
      assert.equal(note("city-income"), home === "US-MD" && city !== undefined ? undefined : cityNote);
    });
}

test("The Maryland average is the resident-weighted Form 502 bill of all 24 localities", () => {
  const population = only("US-MD").jurisdictions[0].localIncome;
  assert.ok(population.status === "available" && population.population);
  const { areas } = population.population;
  const fips: Record<string, string> = {
    allegany: "001",
    "anne-arundel": "003",
    "baltimore-county": "005",
    calvert: "009",
    caroline: "011",
    carroll: "013",
    cecil: "015",
    charles: "017",
    dorchester: "019",
    frederick: "021",
    garrett: "023",
    harford: "025",
    howard: "027",
    kent: "029",
    montgomery: "031",
    "prince-georges": "033",
    "queen-annes": "035",
    "st-marys": "037",
    somerset: "039",
    talbot: "041",
    washington: "043",
    wicomico: "045",
    worcester: "047",
    "baltimore-city": "510",
  };
  for (const pension of [40000, 90000]) {
    const s = scenario(0, [pension]);
    const total = [0, 0];
    for (const [locality, code] of Object.entries(fips)) {
      const area = areas.find(a => a.id === `md-${code}`);
      assert.ok(area?.residents.status === "available");
      const named = structuredClone(s);
      Object.assign(named.homeOverrides ?? {}, { marylandLocality: locality });
      const bill = local(named);
      total[0] += (bill[0] * area.residents.value) / 6265347;
      total[1] += (bill[1] * area.residents.value) / 6265347;
    }
    assert.deepEqual(local(s), total.map(cents));
  }
});

test("Anne Arundel and Frederick bands change at their printed limits", () => {
  for (const [, pension, county, city] of golden.marylandSchedules) {
    const s = scenario(0, [Number(pension)]);
    // Age 60 has no pension exclusion, so only 3,400 + 3,200 comes off.
    s.filingUnit.adults[0].age = 60;
    s.filingUnit.mdPensionDisability = false;
    // The exemption falls to zero above 150,000 of federal AGI.
    if (Number(pension) > 150000) s.filingUnit.adults[0].annualQualifyingPension = Number(pension) - 3200;
    assert.deepEqual(local(s), [county, city]);
  }
});

test("Maryland below the filing threshold owes nothing locally", () => {
  const s = scenario(0, [16099], false, "ineligible");
  s.filingUnit.adults[0].age = 60;
  assert.deepEqual(local(s), [0, 0]);
  s.filingUnit.adults[0].annualQualifyingPension = 16100;
  assert.ok(local(s)[0] > 250);
});

for (const row of golden.anneArundelUpper)
  test(`Anne Arundel at 3.20% on taxable income of ${row.taxable}`, () => {
    const s = scenario(0, row.pensions);
    for (const a of s.filingUnit.adults) a.age = 60;
    s.filingUnit.mdPensionDisability = false;
    assert.equal(result(s).income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.deepEqual(local(s), [row.county, row.city]);
    assert.ok(s.homeOverrides);
    s.homeOverrides.marylandLocality = "anne-arundel";
    assert.deepEqual(local(s), [row.anne, 0]);
  });

test("Maryland local credits offset the pension's tax once", () => {
  // Wages of $1,000 give a $410 federal credit. Only the first return is under the $33,000 poverty line.
  for (const [pension, county, city] of golden.marylandCredits) {
    const s = scenario(1000, [pension, 0], false, "ineligible");
    for (const a of s.filingUnit.adults) a.age = 60;
    s.filingUnit.dependents.push(child(10), child(12));
    s.filingUnit.mdPensionDisability = false;
    assert.deepEqual(local(s), [county, city]);
  }
});

test("Maryland withholds when state and local tax together depend on the pension class", () => {
  const s = scenario(40000, [golden.marylandUnknown.withheld]);
  const [adult] = s.filingUnit.adults;
  adult.mdPension = "unclassified";
  withheld(s, /annualQualifyingPension/);
  // The state difference alone is under $15.
  const totals = (["ordinary", "ineligible"] as const).map(mdPension => {
    adult.mdPension = mdPension;
    return result(s).income.stateTaxes[0].netIncomeTax;
  });
  assert.ok(totals[1] - totals[0] < 15);
  adult.mdPension = "unclassified";
  adult.annualQualifyingPension = golden.marylandUnknown.complete[0];
  assert.equal(cents(result(s).bar.tax.netYearlyTax), golden.marylandUnknown.complete[1]);
});

test("Maryland entered percentages including zero replace only their own estimate and survive links", () => {
  const retired = golden.maryland[3];
  const s = scenario(30000, [60000]);
  assert.ok(s.homeOverrides);
  for (const percent of [0, 2]) {
    s.homeOverrides.countyEffectivePercentOfGross = percent;
    const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
    assert.ok(draft);
    assert.deepEqual(local(wholeDollarScenario(draft)), [300 * percent, retired.city]);
    s.homeOverrides.cityEffectivePercentOfGross = percent;
    assert.deepEqual(local(s), [300 * percent, 300 * percent]);
    delete s.homeOverrides.countyEffectivePercentOfGross;
    assert.deepEqual(local(s), [retired.county, 300 * percent]);
    delete s.homeOverrides.cityEffectivePercentOfGross;
  }
  assert.deepEqual(local(s), [retired.county, retired.city]);
});

test("A destination ignores the home percentages", () => {
  const row = golden.maryland[3];
  const s = scenario(30000, [60000]);
  s.home = "US-TX";
  s.homeOverrides = { home: "US-TX", year: 2026, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
  const bar = calculateHousehold(s, only("US-MD", s.home)).results.find(r => r.jurisdiction === "US-MD");
  assert.equal(bar?.tax.eligibleForRanking, true);
  const amount = (id: string) => cents(bar?.tax.lines.find(l => l.id === id)?.amount);
  assert.deepEqual([amount("county-income"), amount("city-income")], [row.county, row.city]);
});

test("Filed Maryland returns withhold the same unknown facts", () => {
  const x = input(
    {
      id: "local",
      jurisdiction: "US-MD",
      income: 60200,
      status: "single",
      wages: [0],
      adultAge: 60,
      tenure: "renter",
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  const data = x.data.localIncome;
  assert.equal(data.status, "available");
  for (const key of ["countyEffectivePercentOfGross", "cityEffectivePercentOfGross"] as const) {
    const rate: Datum = data[key];
    assert.ok(rate.status === "available");
    x.jurisdictionInputs[key] = { ...rate, unit: "percent", origin: "Default" };
  }
  assert.equal(x.federal.pass, "final");
  const md = { ...x, pass: "final" as const, federal: x.federal, federalTaxSubtraction: 0 };
  // $200 more or less in Maryland income moves state tax by under $15 and both taxes by more.
  const [adult] = md.filingUnit.adults;
  Object.assign(adult, { age: 70, annualQualifyingPension: 200, mdPension: "unclassified" });
  const unknown = calculateStateBase(md, { federalData: year.federal });
  assert.equal(unknown.status, "incomplete");
  adult.annualQualifyingPension = 150;
  assert.equal(calculateStateBase(md, { federalData: year.federal }).status, "complete");
});
