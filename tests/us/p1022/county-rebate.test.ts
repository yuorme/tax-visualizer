import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator, propertyTaxForDeductions } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };
import receipts from "./receipts.json" with { type: "json" };
import review from "./review.json" with { type: "json" };
import section125 from "./section125.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NM") };
const line = "credit:nm-county-low-income-property-rebate:applied";
const comprehensive = "credit:nm-low-income-comprehensive-rebate:applied";
const profiles = loadProfiles(2026).profiles;

test("Box 18 counties account for the statewide estimate using the Census resident counts", () => {
  const housing = data.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const rule = housing.programs.find(p => p.id === "nm-county-low-income-property-rebate");
  const counties = rule?.params["eligible-counties"];
  assert.ok(Array.isArray(counties));
  const source = new URL("../../../docs/verification/2026/sources/p4-w-population-west.txt", import.meta.url);
  const population = new Map<string, number>();
  for (const row of readFileSync(source, "utf8").split("\n")) {
    const [, , , state, name, count] = row.split("|");
    if (state === "New Mexico") population.set(name, Number(count));
  }
  const residents = counties.map(name => {
    const count = population.get(`${name} County`);
    assert.ok(count);
    return count;
  });
  const total = population.get("New Mexico");
  assert.ok(total);
  const share = rule?.params["population-weighted-eligibility"];
  assert.ok(share && typeof share === "object" && "value" in share);
  assert.equal(share.value, residents.reduce((a, b) => a + b, 0) / total);
});

for (const { tenure, county, pension, additional = 0, bill = 1756, rebate } of golden) {
  test(`NM single-eitc ${tenure} county ${county ?? "unknown"}, pension ${pension ?? 0}, other ${additional}`, () => {
    const profile = profiles.find(p => p.id === "single-eitc");
    assert.ok(profile && (tenure === "owner" || tenure === "renter"));
    const s = profileScenario(profile, tenure, "US-NM");
    if (tenure === "owner")
      s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill, propertyReliefAlreadyIncluded: false };
    s.filingUnit.nmPitRc = { additionalHouseholdIncome: additional };
    if (pension) {
      s.filingUnit.adults[0].annualQualifyingPension = pension;
      const fields = fieldsFor("Home", s, viewSchema.parse({}));
      const basis = fields.find(f => f.id === "nmPensionBasis");
      const choice = fields.find(f => f.id === "nmRebateCounty");
      assert.ok(basis?.set && choice?.set);
      basis.set("0");
      choice.set(county?.toString() ?? "");
      assert.equal(s.filingUnit.nmPitRc.pensionBasis, 0);
    } else if (county !== undefined) s.filingUnit.nmRebateCounty = county;
    assert.equal(s.filingUnit.nmRebateCounty, county);
    if (county === undefined) {
      const filed = credits(filedInput(s));
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines[line], rebate);
    }
    const result = complete(s, data);
    assert.equal(result.line(line), rebate);
    if (tenure === "owner") {
      const { quantities } = calculateHousehold(s, data);
      assert.equal(quantities.workers.status, "complete");
      const deduction = propertyTaxForDeductions({
        data: data.jurisdictions[0],
        filingUnit: s.filingUnit,
        quantities,
        workers: quantities.workers.value,
        jurisdictionInputs: result.bar.inputs,
      });
      assert.equal(deduction.status, "complete");
      assert.equal(deduction.value.status, "available");
      assert.equal(deduction.value.value, bill - rebate);
    }
    if (!additional) {
      // Hold the other launch lines fixed. The pension reduces federal and NM credits by $76 and $19.
      const fixed = 575.25 + 216.9051501751 + 13328 * 0.0765 + 9 - 475 - 119 - 136;
      const before = fixed + (tenure === "owner" ? bill : 0) + (pension ? 95 : 0);
      assert.equal(result.bar.tax.netYearlyTax?.toFixed(4), (before - rebate).toFixed(4));
    }
  });
}

function owner(wages: number, bill: number, included = false) {
  const s = household("US-NM", {
    wages: [wages],
    tenure: "owner",
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: included },
  });
  s.filingUnit.nmRebateCounty = true;
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  return s;
}

test("RC-7 Los Alamos example, zero bill, relief already included and exact half-dollar", () => {
  assert.equal(complete(owner(19000, 800), data).line(line), 350);
  assert.equal(complete(owner(19000, 0), data).line(line), 0);
  assert.equal(complete(owner(19000, 800, true), data).line(line), 0);
  assert.equal(complete(owner(24000, 90), data).line(line), 32);
});

test("Section 4 honors the same county on either side of the senior age boundary", () => {
  for (const age of [64, 65]) {
    for (const januaryFirstBirthday of [false, true]) {
      // Senior bills include the valuation freeze before the separate PIT-RC claim.
      const s = owner(19000, 800, age === 65 || januaryFirstBirthday);
      s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
      Object.assign(s.filingUnit.adults[0], { age, januaryFirstBirthday });
      s.filingUnit.nmRebateCounty = true;
      assert.equal(complete(s, data).line(line), 350);
      s.filingUnit.nmRebateCounty = false;
      assert.equal(complete(s, data).line(line), 0);
    }
  }
});

// Build the filed worksheet with complete facts, then price the original claim independently.
function filedInput(s: UsScenario) {
  const seed = structuredClone(s);
  seed.filingUnit.nmRebateCounty ??= false;
  seed.filingUnit.nmPitRc ??= {};
  seed.filingUnit.nmPitRc.additionalHouseholdIncome ??= 0;
  seed.filingUnit.nmPitRc.pensionBasis ??= 0;
  for (const adult of seed.filingUnit.adults) delete adult.claimableAsDependent;
  const { bar, income } = complete(seed, data);
  const { quantities } = calculateHousehold(seed, data);
  assert.equal(quantities.workers.status, "complete");
  const input = {
    data: data.jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    base: income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  return { ...input, schedule: schedule.value };
}
const credits = createStateCreditCalculator({ federalData: year.federal });

test("Table 3 keeps both inclusive county endpoints after the premium", () => {
  for (const row of section125.otherIncome) {
    const s = owner(15000, 800);
    s.filingUnit.adults[0].annualHealthPremium = 1672;
    s.filingUnit.nmPitRc = { additionalHouseholdIncome: row.additional };
    assert.equal(complete(s, data).line(line), row.county);
    const filed = credits(filedInput(s));
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines[line], row.county);
  }
});

test("Line 4 subtracts each pretax election once in household and filed returns", () => {
  for (const row of section125.joint) {
    const s = joint([12001, 12001], 90);
    s.nmCoveredQuarters = { "adult-0": 4 };
    const [first, second] = s.filingUnit.adults;
    first.annualHealthPremium = 1;
    second.annualHealthPremium = row.premium;
    second.healthPremiumTreatment = row.treatment === "section125" ? "section125" : "after-tax";
    const r = complete(s, data);
    assert.equal(r.income.federal.adjustedGrossIncome, row.income);
    assert.equal(r.line(line), row.county);
    const input = filedInput(s);
    // A stale saved election cannot change already resolved payroll or the filed AGI floor.
    second.annualHealthPremium = 1000;
    for (const adjustedGrossIncome of [23000, 24001]) {
      const filed = credits({
        ...input,
        federal: { pass: "final", lines: { ...input.federal.lines, adjustedGrossIncome } },
      });
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines[line], adjustedGrossIncome > 24000 ? 0 : row.county);
    }
  }
});

test("A confirmed assessment and weighted county leave only PIT-CG uncertainty", () => {
  for (const row of section125.care) {
    const s = household("US-NM", {
      wages: [24001],
      status: "head-of-household",
      dependents: [child(5)],
      tenure: "owner",
      overrides: { annualPropertyBill: 26, propertyReliefAlreadyIncluded: false },
    });
    s.nmCoveredQuarters = { "adult-0": 4 };
    s.filingUnit.adults[0].annualHealthPremium = 1;
    s.filingUnit.nmPitRc = {
      additionalHouseholdIncome: 0,
      qualifyingCare: { custodial: [{ days: row.days, dailyFee: 8 }] },
    };
    const bar = calculateHousehold(s, data).results[0];
    assert.equal(bar.tax.eligibleForRanking, row.ranked);
    const filed = credits(filedInput(s));
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines[line], row.county * (1073006 / 2125498));
    assert.equal(complete(s, data).line(line), row.county * (1073006 / 2125498));
    s.filingUnit.nmRebateCounty = true;
    s.filingUnit.nmPitRc.custodialYearEndAges = { custodial: 14 };
    const known = complete(s, data);
    assert.equal(known.line(line), row.county);
    assert.equal(known.line("credit:nm-child-day-care:applied"), row.maximum);
  }
});

function careOwner(age: number, pension = 0, bill = 0, wages = 30161) {
  const s = household("US-NM", {
    wages: [wages - pension],
    status: "head-of-household",
    dependents: [child(age)],
    tenure: "owner",
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
  });
  s.nmCoveredQuarters = { "adult-0": 4 };
  s.filingUnit.nmRebateCounty = false;
  s.filingUnit.adults[0].annualHealthPremium = 1;
  if (pension) s.filingUnit.adults[0].annualQualifyingPension = pension;
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
  return s;
}

// A settled state statement supplies the federal lines and base even when the actual claim blocks.
function filedCare(s: UsScenario) {
  const seed = structuredClone(s);
  seed.filingUnit.nmPitRc = { ...seed.filingUnit.nmPitRc, qualifyingCare: {} };
  return credits({ ...filedInput(seed), filingUnit: s.filingUnit });
}

function checkCare(s: UsScenario, annual: number | null, filed: number | null) {
  const result = filedCare(s);
  const { tax } = calculateHousehold(s, data).results[0];
  assert.deepEqual(
    {
      annual: tax.netYearlyTax?.toFixed(2) ?? null,
      ranked: tax.eligibleForRanking,
      filed: result.status === "complete" ? result.value.netIncomeTax : null,
    },
    { annual: annual?.toFixed(2) ?? null, ranked: annual !== null, filed },
  );
}

for (const row of section125.partial) {
  test(`PIT-CG retains 100 confirmed days with ${row.days} additional days of uncertain eligibility`, () => {
    const s = careOwner(14);
    const claim = s.filingUnit.nmPitRc;
    assert.ok(claim);
    claim.qualifyingCare = {
      "child-14": [{ days: 100, dailyFee: 8 }],
      custodial: [{ days: row.days, dailyFee: 1 }],
    };
    checkCare(s, row.annual, row.filed);
    for (const [age, award] of [
      [15, row.minimum],
      [14, row.maximum],
    ]) {
      claim.custodialYearEndAges = { custodial: age };
      assert.equal(complete(s, data).credit("nm-child-day-care"), award);
      checkCare(s, -4045.76 - award, -1342 - award);
    }
  });
}

function missingStatement(age: number, expenses: number, bill = 0, wages = 30161) {
  const s = careOwner(age, 0, bill, wages);
  s.filingUnit.dependentCare = {
    persons: [{ personId: `child-${age}`, ageAtCare: age, netExpenses: expenses }],
    excludedDependentCareBenefits: 0,
  };
  if (age === 14) s.filingUnit.nmPitRc = { ...s.filingUnit.nmPitRc, allPaymentsInCareClaim: true };
  return s;
}

for (const row of section125.missing) {
  test(`Missing PIT-CG with $${row.expenses} of expenses bounds both returns after Form 2441`, () => {
    const s = missingStatement(row.age, row.expenses);
    checkCare(s, row.annual, row.annual === null ? null : -1342);
    const claim = s.filingUnit.nmPitRc;
    assert.ok(claim);
    const before = row.age === 14 ? -4045.76 : -4148.76;
    claim.qualifyingCare = {};
    checkCare(s, before, -1342);
    const days = row.age === 14 ? row.expenses : 150;
    claim.qualifyingCare = { [`child-${row.age}`]: [{ days, dailyFee: row.age === 14 ? 1 : 8 }] };
    const full = complete(s, data);
    assert.equal(full.income.federal.additionalLines.dependentCareCredit ?? 0, row.federal);
    assert.equal(full.credit("nm-child-day-care"), row.maximum);
    checkCare(s, before - row.maximum, -1342 - row.maximum);
  });
}

for (const row of section125.zeroWages) {
  test(`Zero wages keep the weighted county rebate across pension classifications on a $${row.bill} bill`, () => {
    const s = owner(0, row.bill);
    delete s.filingUnit.nmRebateCounty;
    Object.assign(s.filingUnit.adults[0], { age: 62, annualQualifyingPension: 19500 });
    s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
    // The ordinary filed base fixes the $13 state tax. The same county share applies in each trial.
    const award = row.county * (1073006 / 2125498);
    assert.equal(complete(s, data).line(line), award);
    checkCare(s, row.annual, -93 - award);
    s.filingUnit.nmPitRc.qualifyingCare = { custodial: [] };
    checkCare(parseScenario(s), row.annual, -93 - award);
    for (const type of ["ordinary", "railroad", "military"] as const) {
      s.filingUnit.adults[0].nmPension = type;
      const beforeCounty = type === "ordinary" ? row.ordinary : row.exempt;
      delete s.filingUnit.nmRebateCounty;
      signedTotal(s, beforeCounty - award);
      for (const county of [false, true]) {
        s.filingUnit.nmRebateCounty = county;
        signedTotal(s, beforeCounty - (county ? row.county : 0));
      }
    }
  });
}

test("An owner with zero care retains the weighted award across pension classifications", () => {
  const s = owner(23701, 26);
  delete s.filingUnit.nmRebateCounty;
  s.nmCoveredQuarters = { "adult-0": 4 };
  Object.assign(s.filingUnit.adults[0], { age: 62, annualHealthPremium: 1, annualQualifyingPension: 300 });
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0, qualifyingCare: {} };
  const award = 9 * (1073006 / 2125498);
  const weighted = complete(s, data);
  assert.equal(weighted.line(line), award);
  const filed = credits(filedInput(s));
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines[line], award);
  for (const type of ["ordinary", "railroad"] as const) {
    s.filingUnit.adults[0].nmPension = type;
    assert.equal(complete(s, data).line(line), award);
  }
});

for (const row of section125.pension) {
  test(`Unclassified NM pension and $${row.care} of possible care with all quarters known`, () => {
    const s = careOwner(5, 500);
    const claim = s.filingUnit.nmPitRc;
    assert.ok(claim);
    claim.qualifyingCare = { custodial: [{ days: row.days, dailyFee: row.fee }] };
    // A filed ordinary pension base settles the $8 classification difference.
    checkCare(s, row.annual, -1342);
    const adult = s.filingUnit.adults[0];
    for (const type of ["ordinary", "railroad"] as const) {
      adult.nmPension = type;
      for (const age of [15, 14]) {
        claim.custodialYearEndAges = { custodial: age };
        const care = age === 14 ? row.care : 0;
        const r = complete(s, data);
        assert.equal(r.credit("nm-child-day-care"), care);
        const expected = type === "ordinary" ? -4084.01 - care : row.both + row.care - care;
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), expected.toFixed(2));
      }
    }
  });
}

test("Missing PIT-CG combines with dates, county and the last cent of an unresolved bill", () => {
  for (const [expenses, ranked] of [
    [16, true],
    [17, true],
    [27, false],
  ] as const) {
    const s = missingStatement(14, expenses);
    delete s.nmCoveredQuarters;
    checkCare(s, expenses === 16 ? -4045.76 : ranked ? -4050.26 : null, ranked ? -1342 : null);
    if (!ranked) {
      const payroll = calculateHousehold(s, data).results[0].tax.lines.find(
        l => l.id === "nm-workers-compensation-assessment",
      );
      assert.equal(payroll?.status, "missing");
      assert.match(payroll.reason, /NM covered quarter-ends/i);
      assert.doesNotMatch(payroll.reason, /#\d+|issues\/\d+/i);
    }
    const county = missingStatement(14, expenses, 26, 24001);
    delete county.filingUnit.nmRebateCounty;
    const award = 9 * (1073006 / 2125498);
    assert.equal(complete(county, data).line(line), award);
    const filed = filedCare(county);
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines[line], award);
  }
  const senior = missingStatement(14, 38, 0.01);
  senior.filingUnit.adults[0].age = 65;
  checkCare(senior, null, null);
});

test("The highest total can require minimum care at an intermediate property payment", () => {
  for (const [expenses, ranked] of [
    [36, true],
    [38, false],
  ] as const) {
    const s = missingStatement(14, expenses, 0.5, 16501);
    s.filingUnit.adults[0].age = 65;
    s.filingUnit.nmRebateCounty = true;
    // $0.49 gets no county rebate, while $0.50 gets $1. The joint spreads are $14.99 and $15.99.
    assert.equal(calculateHousehold(s, data).results[0].tax.eligibleForRanking, ranked);
    assert.equal(filedCare(s).status, ranked ? "complete" : "incomplete");
  }
});

function withheld(s: UsScenario, path: string) {
  const bar = calculateHousehold(s, data).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.equal(bar.tax.netYearlyTax, null);
  for (const stage of [bar.incomeTax, credits(filedInput(s))]) {
    assert.equal(stage.status, "incomplete");
    const gap = stage.gaps.find(g => g.path === path);
    assert.ok(gap, JSON.stringify(stage.gaps));
    assert.doesNotMatch(gap.reason, /914/);
    if (path === "nmPitRc.additionalHouseholdIncome") {
      assert.match(gap.reason, /confirm other PIT-RC household income, including zero/i);
    } else {
      assert.equal(path, "nmPitRc.pensionBasis");
      assert.match(gap.reason, /confirm untaxed pension receipts.*PIT-RC line 5/i);
    }
  }
}

test("The #669 personal $500 bill uses the weighted county rebate at $23,500 wages and $24,000 filed AGI", () => {
  const s = household("US-NM", {
    status: "head-of-household",
    wages: [23500],
    dependents: [child(14)],
    tenure: "owner",
    overrides: { annualPropertyBill: 500, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.nmPitRc = { qualifyingCare: {} };
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-14", ageAtCare: 14, netExpenses: 0 }],
    excludedDependentCareBenefits: 0,
  };
  withheld(s, "nmPitRc.additionalHouseholdIncome");
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
  assert.equal(complete(s, data).line(line), 175 * (1073006 / 2125498));
  delete s.filingUnit.nmPitRc.additionalHouseholdIncome;
  s.filingUnit.dependentCare.excludedDependentCareBenefits = 7000;
  withheld(s, "nmPitRc.additionalHouseholdIncome");
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
  assert.equal(complete(s, data).line(line), 0);

  delete s.filingUnit.nmPitRc.additionalHouseholdIncome;
  delete s.filingUnit.dependentCare;
  s.filingUnit.dependents = [child(8)];
  const input = filedInput(s);
  const filed = (adjustedGrossIncome: number) =>
    credits({
      ...input,
      federal: { pass: "final", lines: { ...input.federal.lines, adjustedGrossIncome } },
    });
  const atLimit = filed(24000);
  assert.equal(atLimit.status, "incomplete");
  assert.ok(atLimit.gaps.some(g => g.path === "nmPitRc.additionalHouseholdIncome"));
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
  const confirmed = filed(24000);
  assert.equal(confirmed.status, "complete");
  assert.equal(confirmed.value.returnLines[line], 175 * (1073006 / 2125498));
  delete s.filingUnit.nmPitRc.additionalHouseholdIncome;
  const missing = filed(24001);
  assert.equal(missing.status, "incomplete");
  assert.ok(missing.gaps.some(g => g.path === "nmPitRc.additionalHouseholdIncome"));
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 501;
  const above = filed(24001);
  assert.equal(above.status, "complete");
  assert.equal(above.value.returnLines[line], 0);
});

test("Filed AGI floors PIT-RC income and a stale owner bill cannot qualify a renter", () => {
  const input = filedInput(owner(15000, 800));
  function filed(nmRebateCounty: boolean, adjustedGrossIncome: number, tenure = input.quantities.tenure) {
    const result = credits({
      ...input,
      quantities: { ...input.quantities, tenure },
      filingUnit: { ...input.filingUnit, nmRebateCounty },
      federal: { pass: "final", lines: { ...input.federal.lines, adjustedGrossIncome } },
    });
    assert.equal(result.status, "complete");
    return result.value.returnLines[line];
  }
  assert.equal(filed(false, 24000), 0);
  assert.equal(filed(true, 24000), 280);
  assert.equal(filed(true, 24001), 0);
  assert.equal(filed(true, 24000, "renter"), 0);
  input.filingUnit.nmRebateCounty = false;
  input.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No bill" };
  assert.equal(filed(false, 24000), 0);
});

test("PIT-RC line 12 distinguishes blank, confirmed zero and $1 at the line 18 cutoff", () => {
  for (const row of review.otherIncome) {
    const s = owner(23000, 800);
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 1000, nmPension: "ordinary" });
    s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: row.additional };
    if (row.gap) {
      withheld(s, row.gap);
      const deduction = propertyTaxForDeductions(filedInput(s));
      assert.equal(deduction.status, "incomplete");
      assert.equal(deduction.gaps[0].path, row.gap);
      continue;
    }
    const result = complete(s, data);
    assert.equal(result.line(line), row.rebate);
    assert.equal(result.bar.tax.netYearlyTax, row.tax);
    const filed = credits(filedInput(s));
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines[line], row.rebate);
    assert.equal(filed.value.netIncomeTax, result.income.stateTaxes[0].netIncomeTax);
  }
});

test("Other income can eliminate line 14 even when the known county award is only $15", () => {
  const s = owner(24000, 44);
  delete s.filingUnit.nmPitRc;
  withheld(s, "nmPitRc.additionalHouseholdIncome");
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  assert.equal(complete(s, data).line(comprehensive), 88);
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 12001;
  assert.equal(complete(s, data).line(comprehensive), 0);
});

test("A personal parcel still needs receipts and uses the same county share", () => {
  const profile = profiles.find(p => p.id === "single-eitc");
  assert.ok(profile);
  const s = profileScenario(profile, "owner", "US-NM");
  assert.equal(complete(s, data).line(line), 176.68899241495404);
  s.household.homeValue = 300000;
  withheld(s, "nmPitRc.additionalHouseholdIncome");
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  assert.equal(complete(s, data).line(line), 176.68899241495404);
  delete s.household.homeValue;
  assert.equal(complete(s, data).line(line), 176.68899241495404);
});

function joint(wages: number[], annualPropertyBill: number) {
  const s = household("US-NM", {
    wages,
    status: "married-filing-jointly",
    tenure: "owner",
    overrides: { annualPropertyBill, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.nmRebateCounty = true;
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  return s;
}

test("Statement C bars both filed rebates for a dependent but leaves the eligible spouse", () => {
  const s = owner(0, 800);
  s.filingUnit.adults[0].claimableAsDependent = true;
  const bar = calculateHousehold(s, data).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  const single = credits(filedInput(s));
  assert.equal(single.status, "complete");
  assert.equal(single.value.returnLines[line], review.dependent.county);
  assert.equal(single.value.returnLines[comprehensive], review.dependent.comprehensive);
  assert.equal(800 + single.value.netIncomeTax, review.dependent.tax);
  const couple = joint([0, 0], 800);
  couple.filingUnit.adults[0].claimableAsDependent = true;
  for (let i = 0; i < 2; i++) {
    const filed = credits(filedInput(couple));
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines[line], review.eligibleSpouse.county);
    assert.equal(filed.value.returnLines[comprehensive], review.eligibleSpouse.comprehensive);
    couple.filingUnit.adults.reverse();
  }
});

test("Joint section 4 pays one capped award", () => {
  const s = joint([9000, 6000], 900);
  s.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
  const result = complete(s, data);
  assert.equal(result.line(line), review.joint.county);
  assert.equal(result.bar.tax.netYearlyTax, review.joint.tax);
  const filed = credits(filedInput(s));
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines[line], review.joint.county);
});

test("Unknown county weights both sides of $15 for both working-age and senior owners", () => {
  for (const senior of [false, true]) {
    for (const row of review.boundary) {
      const s = owner(24000, row.bill, senior);
      s.nmCoveredQuarters = { "adult-0": 4 };
      if (senior) s.filingUnit.adults[0].age = 65;
      s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
      delete s.filingUnit.nmRebateCounty;
      assert.equal(complete(s, data).line(line), row.rebate);
      const filed = credits(filedInput(s));
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines[line], row.rebate);
      s.filingUnit.nmRebateCounty = true;
      assert.equal(complete(s, data).line(line), row.bill === 44 ? 15 : 16);
    }
  }
});

function signedTotal(s: UsScenario, expected: number) {
  const result = complete(s, data);
  assert.equal(result.bar.tax.netYearlyTax?.toFixed(4), expected.toFixed(4));
  const filed = credits(filedInput(s));
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.netIncomeTax, result.income.stateTaxes[0].netIncomeTax);
}

for (const kind of ["joint", "senior"] as const) {
  test(`Blank county and other receipts on a $44 ${kind} bill can eliminate line 14`, () => {
    const row = receipts[kind];
    const s = kind === "joint" ? joint([12000, 12000], 44) : owner(24000, 44, true);
    if (kind === "joint") s.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
    if (kind === "senior") {
      s.nmCoveredQuarters = { "adult-0": 4 };
      s.filingUnit.adults[0].age = 65;
      s.seniorResidence = "launch-2026";
    }
    delete s.filingUnit.nmRebateCounty;
    s.filingUnit.nmPitRc = { pensionBasis: 0 };
    withheld(s, row.gap);
    s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
    signedTotal(s, row.outside - 15 * (1073006 / 2125498));
    s.filingUnit.nmRebateCounty = false;
    signedTotal(s, row.outside);
    s.filingUnit.nmRebateCounty = true;
    signedTotal(s, row.yes);
    delete s.filingUnit.nmRebateCounty;
    s.filingUnit.nmPitRc.additionalHouseholdIncome = 12001;
    signedTotal(s, row.above);
  });
}

test("A launch residence does not establish gross pension receipts on a personal return", () => {
  const s = owner(23000, 800);
  s.seniorResidence = "launch-2026";
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 1000, nmPension: "ordinary" });
  withheld(s, receipts.pension.gap);
  const deduction = propertyTaxForDeductions(filedInput(s));
  assert.equal(deduction.status, "incomplete");
  assert.equal(deduction.gaps[0].path, receipts.pension.gap);
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
  signedTotal(s, receipts.pension.zero);
  s.filingUnit.nmPitRc.pensionBasis = 1;
  signedTotal(s, receipts.pension.one);
  // Outside the participating counties the same blank still puts line 14 at risk.
  s.filingUnit.nmRebateCounty = false;
  delete s.filingUnit.nmPitRc.pensionBasis;
  withheld(s, receipts.pension.gap);
});

for (const edit of ["personalBill", "taxablePension", "enteredZero", "retained"] as const) {
  test(`A single ${edit} edit still requires receipts before weighting`, () => {
    const profile = profiles.find(p => p.id === "single-eitc");
    assert.ok(profile);
    const s = profileScenario(profile, "owner", "US-NM");
    const adult = s.filingUnit.adults[0];
    if (edit === "personalBill")
      s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 1756, propertyReliefAlreadyIncluded: false };
    else {
      adult.annualQualifyingPension = 1000;
      if (edit !== "taxablePension") {
        const basis = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "nmPensionBasis");
        assert.ok(basis?.set);
        basis.set(edit === "enteredZero" ? "0" : "1000");
        adult.annualQualifyingPension = 0;
        assert.equal(s.filingUnit.nmPitRc?.pensionBasis, edit === "enteredZero" ? 0 : 1000);
      }
    }
    assert.equal(s.filingUnit.nmPitRc?.additionalHouseholdIncome, undefined);
    assert.equal(s.filingUnit.nmRebateCounty, undefined);
    withheld(s, receipts[edit].gap);
    s.filingUnit.nmPitRc ??= {};
    s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
    if (edit === "taxablePension") s.filingUnit.nmPitRc.pensionBasis = 0;
    assert.equal(complete(s, data).line(line), 176.68899241495404);
    if (edit === "retained") {
      s.filingUnit.nmRebateCounty = false;
      signedTotal(s, receipts.retained.outside);
      s.filingUnit.nmRebateCounty = true;
      signedTotal(s, receipts.retained.yes);
    }
  });
}

test("Statement C also excludes a sole dependent from the senior property rebate", () => {
  const s = owner(0, 800, true);
  Object.assign(s.filingUnit.adults[0], { age: 65, claimableAsDependent: true });
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
  const filed = credits(filedInput(s));
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.returnLines["credit:nm-senior-property-rebate:applied"], receipts.dependent.seniorRebate);
  assert.equal(800 + filed.value.netIncomeTax, receipts.dependent.tax);
});

test("The smallest line 14 award is still material after section 4 ends", () => {
  const s = owner(36000, 44);
  delete s.filingUnit.nmRebateCounty;
  s.filingUnit.nmPitRc = { pensionBasis: 0 };
  withheld(s, receipts.lastBand.gap);
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 0;
  assert.equal(complete(s, data).line(comprehensive), receipts.lastBand.rebate);
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 1;
  assert.equal(complete(s, data).line(comprehensive), receipts.lastBand.above);
});
