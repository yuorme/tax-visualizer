import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { Datum } from "../../../src/us/contracts/values.ts";
import { selectElection } from "../../../src/us/engine/household/elections.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { oregonLocal } from "../../../src/us/engine/state/credits/regions/w/oregon-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { input, complete as unwrap } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

type Home = "US-MD" | "US-OR";
type Status = UsScenario["filingUnit"]["filingStatus"];
const cents = (value: number | null | undefined) => Number(value?.toFixed(2));
const only = (...codes: string[]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
});
const result = (s: UsScenario) => complete(s, only(s.home as Home));
const local = (s: UsScenario) => {
  const { tax } = result(s);
  return [cents(tax("county-income")), cents(tax("city-income"))];
};

function scenario(home: Home, wages: number, pensions: number[], owner = false, kind = "ordinary") {
  const s = household(home, {
    wages: pensions.map((_, i) => (i ? 0 : wages)),
    status: pensions.length === 2 ? "married-filing-jointly" : "single",
    tenure: owner ? "owner" : "renter",
    overrides: owner ? { annualPropertyBill: 5000, propertyReliefAlreadyIncluded: true } : {},
  });
  s.filingUnit.adults.forEach((a, i) => {
    a.age = [70, 68][i];
    if (home === "US-OR") a.orSevereDisability = false;
    if (!pensions[i]) return;
    a.annualQualifyingPension = pensions[i];
    Object.assign(a, home === "US-MD" ? { mdPension: kind } : { orPension: kind });
    if (kind === "federal") Object.assign(a, { orPriorService: 0, orTotalService: 300 });
  });
  if (home === "US-MD" && !owner) s.filingUnit.mdRtcIncome = 90000;
  return s;
}

function withheld(s: UsScenario, reason: RegExp, home = s.home as Home) {
  const bar = calculateHousehold(s, only(home, s.home)).results.find(r => r.jurisdiction === home);
  assert.ok(bar);
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), reason);
}
const pers = /Oregon PERS benefits are exempt/;

for (const [home, cases] of [
  ["US-MD", golden.maryland],
  ["US-OR", golden.oregon],
] as const)
  for (const row of cases)
    test(`${home} annual total for wages ${row.wages}, pensions ${row.pensions} ${row.class ?? ""}`, () => {
      const s = scenario(home, row.wages, row.pensions, row.owner, row.class);
      s.household = {};
      for (const a of s.filingUnit.adults) {
        const gross = row.ss / row.pensions.length;
        if (gross) a.socialSecurityBenefits = { gross, taxable: gross * 0.85, nontaxable: gross * 0.15 };
      }
      const { bar, income } = result(s);
      assert.equal(income.stateReturn.bases[0].taxableIncome, row.taxable);
      assert.deepEqual(local(s), [row.county, row.city]);
      assert.equal(cents(bar.tax.netYearlyTax), row.total);
      // Schedule A line 5a includes the estimate. Oregon's payment is measured before the federal tax subtraction.
      const none = structuredClone(s);
      Object.assign(none.homeOverrides ?? {}, { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 });
      const paid = (v: UsScenario) => result(v).income.estimatedStateLocalIncomeTaxPaid.value;
      assert.ok(Math.abs(paid(s) - paid(none) - row.payment) < 0.0051);
      s.filingUnit.adults.reverse();
      assert.equal(cents(result(s).bar.tax.netYearlyTax), row.total);
    });

test("A pension discloses its method and keeps wage-only lines unchanged", () => {
  const line = (s: UsScenario, id: string) => {
    const found = result(s).bar.tax.lines.find(l => l.id === id);
    return found && "assumption" in found ? found.assumption : undefined;
  };
  assert.match(line(scenario("US-MD", 0, [60000]), "county-income") ?? "", /each county’s/);
  assert.match(line(scenario("US-OR", 0, [60000]), "city-income") ?? "", /Assumes no Oregon PERS/);
  assert.doesNotMatch(line(scenario("US-MD", 75000, [0]), "county-income") ?? "", /pensions/);
  assert.doesNotMatch(line(scenario("US-OR", 75000, [0]), "city-income") ?? "", /pensions/);
});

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
    const s = scenario("US-MD", 0, [pension]);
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
    const s = scenario("US-MD", 0, [Number(pension)]);
    // Age 60 has no pension exclusion, so only 3,400 + 3,200 comes off.
    s.filingUnit.adults[0].age = 60;
    s.filingUnit.mdPensionDisability = false;
    // The exemption falls to zero above 150,000 of federal AGI.
    if (Number(pension) > 150000) s.filingUnit.adults[0].annualQualifyingPension = Number(pension) - 3200;
    assert.deepEqual(local(s), [county, city]);
  }
});

test("Maryland below the filing threshold owes nothing locally", () => {
  const s = scenario("US-MD", 0, [16099], false, "ineligible");
  s.filingUnit.adults[0].age = 60;
  assert.deepEqual(local(s), [0, 0]);
  s.filingUnit.adults[0].annualQualifyingPension = 16100;
  assert.ok(local(s)[0] > 250);
});

for (const row of golden.anneArundelUpper)
  test(`Anne Arundel at 3.20% on taxable income of ${row.taxable}`, () => {
    const s = scenario("US-MD", 0, row.pensions);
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
    const s = scenario("US-MD", 1000, [pension, 0], false, "ineligible");
    for (const a of s.filingUnit.adults) a.age = 60;
    s.filingUnit.dependents.push(child(10), child(12));
    s.filingUnit.mdPensionDisability = false;
    assert.deepEqual(local(s), [county, city]);
  }
});

test("Maryland withholds when state and local tax together depend on the pension class", () => {
  const s = scenario("US-MD", 40000, [golden.marylandUnknown.withheld]);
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

for (const [home, wages, pension, retired] of [
  ["US-MD", 30000, 60000, golden.maryland[3]],
  ["US-OR", 30000, 60000, golden.oregon[3]],
] as const)
  test(`${home} entered percentages including zero replace only their own estimate and survive links`, () => {
    const s = scenario(home, wages, [pension]);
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
  for (const [home, row] of [
    ["US-MD", golden.maryland[3]],
    ["US-OR", golden.oregon[3]],
  ] as const) {
    const s = scenario(home, 30000, [60000]);
    s.home = "US-TX";
    s.homeOverrides = { home: "US-TX", year: 2026, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
    const bar = calculateHousehold(s, only(home, s.home)).results.find(r => r.jurisdiction === home);
    assert.equal(bar?.tax.eligibleForRanking, true);
    const amount = (id: string) => cents(bar?.tax.lines.find(l => l.id === id)?.amount);
    assert.deepEqual([amount("county-income"), amount("city-income")], [row.county, row.city]);
  }
  const s = scenario("US-OR", 0, [150000]);
  s.home = "US-TX";
  s.homeOverrides = { home: "US-TX", year: 2026 };
  withheld(s, pers, "US-OR");
});

test("Oregon withholds ordinary pensions only once the PERS exemption is worth more than $15", () => {
  const at = (pension: number) => scenario("US-OR", 0, [pension]);
  assert.deepEqual(local(at(135306)), [7.44, 7.43]);
  withheld(at(135312), pers);
  assert.deepEqual(local(scenario("US-OR", 0, [216400, 0])), [0, 14.86]);
  withheld(scenario("US-OR", 0, [216700, 0]), pers);
  withheld(scenario("US-OR", 130000, [20000]), pers);
  const wages = scenario("US-OR", 130000, [20000], false, "federal");
  assert.deepEqual(local(wages), [0, 36.79]);
  const entered = at(150000);
  Object.assign(entered.homeOverrides ?? {}, { countyEffectivePercentOfGross: 0 });
  assert.deepEqual(local(entered), [0, 7.43]);
  // The senior launch example states a private pension.
  const launch = at(150000);
  delete launch.filingUnit.adults[0].orPension;
  delete launch.filingUnit.adults[0].orSevereDisability;
  launch.seniorResidence = "launch-2026";
  assert.deepEqual(local(launch), [135.05, 7.43]);
  // Weighted Metro and Multnomah increases of $22 and $33 together move the return by $15.58.
  withheld(scenario("US-OR", 160000, [2200]), pers);
});

// Price each endpoint with a known local classification, keeping all other election inputs unchanged.
function oregonElection(s: UsScenario, orLocalPension: "private" | "exempt") {
  const data = only("US-OR");
  const {
    quantities,
    results: [{ inputs }],
  } = calculateHousehold(s, data);
  return unwrap(
    selectElection({
      scenario: s,
      quantities,
      workers: unwrap(quantities.workers),
      data: data.jurisdictions[0],
      federalData: year.federal,
      eligibleGeneralSalesTax: inputs.eligibleGeneralSalesTax,
      jurisdictionInputs: { ...inputs, westPricing: true, orLocalPension },
      localIncomeTax: 0,
      paymentEvidence: [],
    }),
  );
}

function saved(s: UsScenario) {
  const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(draft);
  return wholeDollarScenario(draft);
}

for (const row of golden.oregonOwners)
  test(`OR-A line 5 uses the preliminary local payment once for a $${row.pension} pension`, () => {
    const s = scenario("US-OR", 0, [row.pension], true);
    s.filingUnit.adults[0].age = row.age;
    assert.ok(s.homeOverrides);
    s.homeOverrides.annualPropertyBill = row.property;
    s.household.annualCharitableGifts = row.gifts;
    const income = oregonElection(s, "private");
    const [base] = income.stateReturn.bases;
    assert.equal(base.deduction, row.deduction);
    assert.equal(base.taxableIncome, row.taxable);
    assert.equal(income.stateTaxes[0].netIncomeTax, row.state);
    assert.equal(cents(income.estimatedStateLocalIncomeTaxPaid.value), row.payment);
    assert.equal(cents(income.score + row.property), row.private);
    assert.equal(cents(oregonElection(s, "exempt").score + row.property), row.pers);
    if (row.published === null) withheld(saved(s), pers);
    else assert.equal(cents(result(saved(s)).bar.tax.netYearlyTax), row.published);
  });

for (const row of golden.oregonJoint)
  test(`Oregon prices both spouses and the full pension range for ${row.pensions}`, () => {
    const s = scenario("US-OR", 0, row.pensions);
    for (const a of s.filingUnit.adults) a.age = row.age;
    const second = s.filingUnit.adults[1];
    if (row.unknown === "class") delete second.orPension;
    if (row.unknown === "service") second.orPension = "federal";
    withheld(saved(s), pers);
    if (second.orPension === "federal") Object.assign(second, { orPriorService: 0, orTotalService: 1 });
    else second.orPension = "ordinary";
    const high = oregonElection(s, "private");
    assert.equal(high.federal.netIncomeTax, row.federal);
    assert.equal(cents(high.score), row.high);
    if (second.orPension === "federal") second.orPriorService = 1;
    else if (row.unknown === "class") second.orPension = "railroad";
    assert.equal(cents(oregonElection(s, "exempt").score), row.low);
  });

test("Oregon exempts one spouse's federal pension and taxes the other's private pension", () => {
  const s = scenario("US-OR", 0, [200000, 60000]);
  withheld(s, pers);
  Object.assign(s.filingUnit.adults[0], { orPension: "federal", orPriorService: 0, orTotalService: 300 });
  assert.deepEqual(local(s), [0, 14.86]);
  s.filingUnit.adults[1].annualQualifyingPension = 56000;
  assert.deepEqual(local(s), [0, 14.86]);
  s.filingUnit.adults[1].annualQualifyingPension = 53000;
  assert.deepEqual(local(s), [0, 0]);
});

function filed(home: Home, income: number, status: Status = "single") {
  const x = input(
    {
      id: "local",
      jurisdiction: home,
      income,
      status,
      wages: status === "married-filing-jointly" ? [0, 0] : [0],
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
  x.filingUnit.adults[0].annualQualifyingPension = income;
  assert.equal(x.federal.pass, "final");
  return { ...x, pass: "final" as const, federal: x.federal, federalTaxSubtraction: 0 };
}

test("Metro, Multnomah and arts bills use the published thresholds and rates", () => {
  for (const [status, taxable, dependents, county, city] of golden.oregonBills) {
    const x = filed("US-OR", 500000, status as Status);
    x.filingUnit.adults[0].orPension = "ordinary";
    for (let i = 0; i < Number(dependents); i++) x.filingUnit.dependents.push(child(10));
    x.base = {
      ...x.base,
      taxableIncome: Number(taxable),
      returnLines: { ...x.base.returnLines, primaryTaxablePension: 500000 },
    };
    x.jurisdictionInputs.orLocalPension = "private";
    const lines = oregonLocal(x);
    assert.deepEqual([cents(lines.countyIncomeTax ?? 0), cents(lines.cityIncomeTax ?? 0)], [county, city]);
  }
});

for (const row of golden.oregonJoint.filter(r => r.unknown !== "PERS"))
  test(`Oregon filed base and credits combine PERS and missing facts for ${row.pensions}`, () => {
    const [first, second] = row.pensions;
    const x = filed("US-OR", first + second, "married-filing-jointly");
    x.federalTaxSubtraction = row.federal;
    x.federal.lines.netIncomeTax = row.federal;
    for (const [i, adult] of x.filingUnit.adults.entries())
      Object.assign(adult, {
        age: row.age,
        annualQualifyingPension: row.pensions[i],
        orPension: "ordinary",
        orSevereDisability: false,
      });
    const spouse = x.filingUnit.adults[1];
    if (row.unknown === "service")
      Object.assign(spouse, { orPension: "federal", orPriorService: 0, orTotalService: 1 });
    const [base] = unwrap(calculateStateBase(x, { federalData: year.federal }));
    const schedule = unwrap(calculateStateSchedule({ ...x, base }));
    const price = createStateCreditCalculator({ federalData: year.federal, selectedUnits: [{ base, schedule }] });
    const credit = () => price({ ...x, base, schedule });
    const known = unwrap(credit());
    assert.equal(cents(row.federal + known.netIncomeTax + known.returnLines.localPensionTax), row.high);
    if (row.unknown === "service") delete spouse.orPriorService;
    else delete spouse.orPension;
    for (const outcome of [calculateStateBase(x, { federalData: year.federal }), credit()]) {
      assert.equal(outcome.status, "incomplete");
      assert.match(JSON.stringify(outcome.gaps), pers);
    }
    // Remove the arts charge. The remaining $9 or $4 alone should never block a filed return.
    x.jurisdictionInputs.cityEffectivePercentOfGross = {
      status: "available",
      value: 0,
      origin: "User-entered",
      unit: "percent",
      estimated: false,
    };
    unwrap(calculateStateBase(x, { federalData: year.federal }));
    unwrap(credit());
  });

test("Filed returns withhold the same unknown facts", () => {
  const or = filed("US-OR", 150000);
  or.filingUnit.adults[0].orPension = "ordinary";
  const [base] = unwrap(calculateStateBase(or, { federalData: year.federal }));
  const schedule = unwrap(calculateStateSchedule({ ...or, base }));
  const price = createStateCreditCalculator({ federalData: year.federal });
  const missing = price({ ...or, base, schedule });
  assert.ok(missing.status === "incomplete");
  assert.match(missing.gaps[0].reason, pers);
  or.jurisdictionInputs.ordinaryPrivatePension = true;
  assert.equal(cents(unwrap(price({ ...or, base, schedule })).returnLines.cityIncomeTax), 7.43);
  delete or.jurisdictionInputs.ordinaryPrivatePension;
  or.filingUnit.adults[0].orPension = "federal";
  Object.assign(or.filingUnit.adults[0], { orPriorService: 0, orTotalService: 300 });
  assert.equal(unwrap(price({ ...or, base, schedule })).returnLines.countyIncomeTax, undefined);
  // An unclassified $150 pension moves Oregon tax by about $13. Crossing $20,000 taxable adds $7.43 of arts tax.
  for (const [income, status] of [
    [22960, "incomplete"],
    [23960, "complete"],
  ] as const) {
    const x = filed("US-OR", income);
    Object.assign(x.filingUnit.adults[0], { annualQualifyingPension: 150, orSevereDisability: false });
    assert.equal(calculateStateBase(x, { federalData: year.federal }).status, status);
  }
  // The base resolves a small unclassified pension beside a large one and leaves the local gap to the credit stage.
  const joint = filed("US-OR", 250000, "married-filing-jointly");
  Object.assign(joint.filingUnit.adults[0], { annualQualifyingPension: 240000, orPension: "ordinary" });
  Object.assign(joint.filingUnit.adults[1], { age: 60, annualQualifyingPension: 100 });
  for (const a of joint.filingUnit.adults) a.orSevereDisability = false;
  assert.equal(calculateStateBase(joint, { federalData: year.federal }).status, "complete");
  // $200 more or less in Maryland income moves state tax by under $15 and both taxes by more.
  const md = filed("US-MD", 60200);
  const [adult] = md.filingUnit.adults;
  Object.assign(adult, { age: 70, annualQualifyingPension: 200, mdPension: "unclassified" });
  const unknown = calculateStateBase(md, { federalData: year.federal });
  assert.equal(unknown.status, "incomplete");
  adult.annualQualifyingPension = 150;
  assert.equal(calculateStateBase(md, { federalData: year.federal }).status, "complete");
});
