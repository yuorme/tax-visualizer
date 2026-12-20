import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator, propertyTaxForDeductions } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NM") };
const line = "credit:nm-county-low-income-property-rebate:applied";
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
      const fixed = 575.25 + 216.9051501751 + 13328 * 0.0765 + 9 - 475 - 119 - 124;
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

test("Filed AGI floors PIT-RC income and a stale owner bill cannot qualify a renter", () => {
  const s = owner(15000, 800);
  const { bar, income } = complete(s, data);
  const { quantities } = calculateHousehold(s, data);
  assert.equal(quantities.workers.status, "complete");
  const workers = quantities.workers.value;
  const credits = createStateCreditCalculator({ federalData: year.federal });
  function filed(nmRebateCounty: boolean, adjustedGrossIncome: number, tenure = quantities.tenure) {
    const input = {
      data: data.jurisdictions[0],
      quantities: { ...quantities, tenure },
      workers,
      filingUnit: { ...s.filingUnit, nmRebateCounty },
      jurisdictionInputs: bar.inputs,
      elections: income.elections,
      pass: "final" as const,
      federal: { pass: "final" as const, lines: { ...income.federal, adjustedGrossIncome } },
      base: income.stateReturn.bases[0],
      federalTaxSubtraction: 0,
    };
    const schedule = calculateStateSchedule(input);
    assert.equal(schedule.status, "complete");
    const result = credits({ ...input, schedule: schedule.value });
    assert.equal(result.status, "complete");
    return result.value.returnLines[line];
  }
  assert.equal(filed(false, 24000), 0);
  assert.equal(filed(true, 24000), 280);
  assert.equal(filed(true, 24001), 0);
  assert.equal(filed(true, 24000, "renter"), 0);
});
