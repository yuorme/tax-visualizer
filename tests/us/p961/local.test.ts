import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { group } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { paLocalWages } from "../../../src/us/engine/state/local-income.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { child, household, near, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const pa = "US-PA";
const launch = loadProfiles(2026);
function jurisdiction(code: UsScenario["home"]) {
  const data = year.jurisdictions.find(d => d.jurisdiction === code);
  assert.ok(data);
  return data;
}
const column = jurisdiction(pa);
const oregon = jurisdiction("US-OR");
const population = 13_059_432;

function renter(options: Parameters<typeof household>[1]) {
  return household(pa, { ...options, entries: { monthlyQualifyingRent: 0 } });
}

function price(s: UsScenario, data: JurisdictionData = column) {
  const { quantities, results } = calculateHousehold(s, {
    ...year,
    jurisdictions: s.home === pa ? [data] : [oregon, data],
  });
  const bar = results.find(r => r.jurisdiction === pa);
  assert.ok(bar);
  if (bar.tax.status === "incomplete") assert.fail(JSON.stringify(bar.tax.gaps));
  assert.equal(bar.incomeTax.status, "complete");
  assert.equal(quantities.workers.status, "complete");
  const workers = quantities.workers.value;
  const income = bar.incomeTax.value;
  const line = (id: string) => bar.tax.lines.find(l => l.id === id)?.amount;
  return {
    total: bar.tax.netYearlyTax,
    payment: income.estimatedStateLocalIncomeTaxPaid.value,
    federal: income.federal,
    city: line("city-income"),
    county: line("county-income"),
    refund: -(line("pa-philadelphia-wage-refund") ?? 0) || 0,
    local: () =>
      paLocalWages({
        data,
        workers,
        filingUnit: s.filingUnit,
        jurisdictionInputs: bar.inputs,
      }),
  };
}

function alternative() {
  const data = structuredClone(column);
  const base = data.incomeTax.base;
  assert.equal(base.status, "available");
  return { data, params: group(base.programs[0].params["pa-resident-local-v1"], "local") };
}

function gap(s: UsScenario, path: string) {
  const { tax } = calculateHousehold(s, { ...year, jurisdictions: [column] }).results[0];
  assert.equal(tax.status, "incomplete");
  assert.equal(tax.eligibleForRanking, false);
  assert.equal(tax.netYearlyTax, null);
  assert.match(JSON.stringify(tax.gaps), new RegExp(path));
}

for (const row of golden.pensionPetitions) {
  test(`PA age ${row.age} pension classification includes both SP and the Philadelphia petition`, () => {
    const s = renter({ wages: [row.wages], adultAge: row.age });
    const a = s.filingUnit.adults[0];
    a.annualHealthPremium = 6000;
    a.traditional401kAnnual = row.deferral;
    a.annualQualifyingPension = row.pension;
    gap(s, "paPension");
    a.paPension = "unclassified";
    gap(s, "paPension");

    // State forgiveness alone is below materiality. The common case is then sufficient.
    const { data, params } = alternative();
    params["claim-refund"] = false;
    near(price(s, data).total, row.ordinary + row.refund, "no petition");
    a.paPension = "ordinary";
    const ordinary = price(s);
    near(ordinary.total, row.ordinary, "exempt pension");
    near(ordinary.refund, row.refund, "last SP band");
    a.paPension = "taxable";
    a.paLocalTaxablePension = 0;
    const taxable = price(s);
    near(taxable.total, row.taxable, "state taxable only");
    assert.equal(taxable.refund, 0);
    assert.equal(taxable.city, ordinary.city);
    near(taxable.payment - ordinary.payment, row.stateChange, "remittance excludes petition");
  });
}

for (const row of golden.petitionBoundary) {
  test(`PA ${row.gross} fully excluded wages can gain a petition from state-only pension pay`, () => {
    const s = renter({ wages: [row.gross], adultAge: 67 });
    const a = s.filingUnit.adults[0];
    a.annualHealthPremium = row.gross;
    a.annualQualifyingPension = 500;
    if (row.gross === 5561) near(price(s).total, row.ordinary, "range below $15");
    else gap(s, "paPension");
    a.paPension = "ordinary";
    near(price(s).total, row.ordinary, "no SP income");
    a.paPension = "taxable";
    a.paLocalTaxablePension = 0;
    near(price(s).total, row.stateOnly, "state compensation unlocks petition");
    a.paLocalTaxablePension = 500;
    near(price(s).total, row.both, "local income partially offsets petition");
  });
}

test("PA same-worksite retirement pay joins the worker's EIT return and LST exemption", () => {
  const s = renter({ wages: [11999], adultAge: 61 });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 1;
  gap(s, "paPension");
  a.paPension = "taxable";
  gap(s, "paLocalTaxablePension");
  a.paLocalTaxablePension = 0;
  near(price(s).total, golden.worksite.excluded, "locally excluded");
  a.paLocalTaxablePension = 1;
  const r = price(s);
  near(r.total, golden.worksite.included, "locally taxable");
  near(r.city, golden.worksite.city, "one filing and one fee");
  near(r.payment, golden.worksite.payment, "exclude the repriced LST");
  near(r.local().lst, 49_385_537_876 / (100 * population), "at the floor");
  a.annualHealthPremium = 0.5;
  const fraction = price(s).local();
  near(fraction.lst, 2_972_961_820 / (100 * population), "actual combined pay");
  near(fraction.eit, 1_703_458_350 / population, "combined pay rounded once");
});

test("PA retirement pay cannot lift a different worker over the LST floor", () => {
  const s = renter({ status: "married-filing-jointly", wages: [11999, 0], adultAge: 67 });
  Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 1, paPension: "taxable", paLocalTaxablePension: 1 });
  for (let i = 0; i < 2; i++) {
    near(price(s).local().lst, 2_972_961_820 / (100 * population), "spouse without wages");
    s.filingUnit.adults.reverse();
  }
});

test("PA descendant can change the petition when SP rounds to zero either way", () => {
  const s = renter({ wages: [18250], dependents: [child(10, { id: "d", relationship: "descendant" })] });
  s.filingUnit.adults[0].annualHealthPremium = 18150;
  gap(s, "paDescendantRelationships");
  const { data, params } = alternative();
  params["claim-refund"] = false;
  near(price(s, data).total, golden.descendant["other-descendant"], "relationship does not affect state tax");
  for (const kind of ["grandchild", "other-descendant"] as const) {
    s.filingUnit.paDescendantRelationships = { d: kind };
    near(price(s).total, golden.descendant[kind], kind);
  }
});

test("PA petition requires positive PA compensation even with gross Philadelphia withholding", () => {
  const s = renter({ wages: [8750] });
  s.filingUnit.adults[0].annualHealthPremium = 8750;
  const r = price(s);
  near(r.total, golden.zeroCompensation, "no taxable compensation");
  near(r.local().wage, 39.42256085948, "gross wages");
  assert.equal(r.refund, 0);
});

test("PA petition counts a child claimed for the other dependent credit alone", () => {
  const s = renter({ wages: [18250], dependents: [child(17)] });
  s.filingUnit.adults[0].annualHealthPremium = 18150;
  near(price(s).total, golden.descendant.grandchild, "ODC only");
  near(price(s).refund, 49.22433866496, "claimed child");
});

for (const row of golden.returns) {
  for (const tenure of ["owner", "renter"] as const) {
    test(`PA ${row.profile} ${tenure} ${row.edit ?? "statewide"} matches the district worksheet`, () => {
      const profile = launch.profiles.find(p => p.id === row.profile);
      assert.ok(profile);
      const base = profileScenario(profile, tenure, pa);
      const edit = launch.editableInputs.edits.find(e => e.id === row.edit);
      assert.equal(edit?.id ?? null, row.edit);
      const s = edit ? editedScenario(base, edit) : base;
      assert.ok(!("invalid" in s));
      const r = price(s);
      const local = r.local();
      for (const key of ["eit", "wage", "lst", "refund"] as const) near(local[key], row[key], key);
      near(r.city, row.eit + row.wage + row.lst, "gross city bill");
      near(r.refund, row.refund, "petition");
      near(r.payment, row.payment, "line 5a");
      near(r.total, row[tenure], "annual tax");
      if (row.profile === "mfj-high-itemizing") {
        near(r.federal.allowedSalt, row.payment + (tenure === "owner" ? 3270.1644549090565 : 0), "SALT");
        near(r.federal.netIncomeTax, tenure === "owner" ? 68081.89149485093 : 77506.7309640291, "federal");
      }
      if (row.column) {
        const comparison = price(profileScenario(profile, tenure, "US-OR", pa));
        near(comparison.total, row.column[tenure], "PA beside OR");
        near(comparison.payment, row.payment, "column remittance");
      }
      if (row.noPetition) {
        const { data, params } = alternative();
        params["claim-refund"] = false;
        const noClaim = price(s, data);
        assert.equal(noClaim.refund, 0);
        assert.equal(noClaim.city, r.city);
        assert.equal(noClaim.payment, r.payment);
        near(noClaim.total, row.noPetition[tenure], "no Philadelphia petition, SP still filed");
      }
    });
  }
}

for (const { pay, filedDollars, serviceCents, refund } of golden.workers) {
  test(`PA single ${pay} annual EIT, July rates, low-income exemptions and petition`, () => {
    const r = price(renter({ wages: [pay] }));
    const local = r.local();
    const eit = filedDollars / population;
    const wage = (pay * (3740 * 181 + 3735 * 184) * 1_574_281) / (365 * 100_000 * population);
    const lst = serviceCents / 100 / population;
    near(local.eit, eit, "filed municipal + school");
    near(local.wage, wage, "Philadelphia withholding");
    near(local.lst, lst, "weekly payroll");
    near(r.city, eit + wage + lst, "city");
    near(r.refund, refund ?? 0, "SP eligibility");
  });
}

test("Only the worker who reaches the local exemption pays, even when spouses earn enough together", () => {
  const s = renter({ status: "married-filing-jointly", wages: [12000, 12000] });
  s.filingUnit.adults[0].annualHealthPremium = 1;
  const due = (2_972_961_820 + 49_385_537_876) / (100 * population);
  for (let i = 0; i < 2; i++) {
    const r = price(s);
    near(r.local().lst, due, "individual fees");
    near(r.local().eit, (1_680_162_390 + 1_703_458_350) / population, "individual filings");
    s.filingUnit.adults.reverse();
  }
});

test("Act 32 reports whole compensation at the half while weekly LST uses actual income", () => {
  const s = renter({ wages: [12000] });
  const a = s.filingUnit.adults[0];
  a.annualHealthPremium = 0.5;
  const lower = price(s).local();
  near(lower.eit, 1_703_458_350 / population, "whole-dollar filing");
  near(lower.lst, 2_972_961_820 / (100 * population), "below the LST floor");
  a.annualHealthPremium = 0.51;
  near(price(s).local().eit, 1_680_162_390 / population, "below the half");
});

// Replay the individual DCED records, independent of production's grouped schedules.
// Rates here are integer millionths of a dollar, with one half added before flooring.
function register(part: string) {
  const source = new URL(`../../../docs/verification/2026/sources/p4-pa-register-${part}.txt`, import.meta.url);
  const records = readFileSync(source, "utf8").trimEnd().split("\n").slice(8);
  return records.map(record => {
    const fields = record.split(",");
    assert.equal(fields.length, 25);
    return [fields[23], fields] as const;
  });
}

test("All 2,631 resident weights reproduce each filed dollar and collected cent at the worksheet boundaries", () => {
  const current = new Map(["2026-1", "2026-2", "2026-3"].flatMap(register));
  const prior = new Map(register("2025-prior"));
  const live = new Map(register("realtime"));
  const weights = readFileSync(new URL("../p4-pa/population-weights.csv", import.meta.url), "utf8")
    .trimEnd()
    .split("\n")
    .slice(1);
  assert.equal(weights.length, 2631);
  const districts = weights.map(record => {
    const [, psd, n] = record.split(",");
    const row = (psd === "360999" ? live : current).get(psd);
    assert.ok(row);
    const days = (i: number) => {
      const rate = Math.round(+row[i] * 10000);
      if (row[i + 1] !== "07/01/2026") return rate * 365;
      const old = prior.get(psd);
      assert.ok(old);
      return Math.round(+old[i] * 10000) * 181 + rate * 184;
    };
    return {
      n: +n,
      psd,
      m: days(8),
      s: days(10),
      limits: [+row[14], +row[15]],
      fees: [+row[16], +row[18]],
      floors: [+row[21], +row[22]],
    };
  });
  assert.equal(
    districts.reduce((sum, d) => sum + d.n, 0),
    population,
  );
  assert.equal(districts.find(d => d.psd === "510101")?.n, 1_574_281);
  for (const { pay, filedDollars, serviceCents } of golden.workers) {
    if (!pay) continue;
    let filed = 0,
      collected = 0;
    for (const { n, psd, m, s, limits, fees, floors } of districts) {
      if (psd === "510101") continue;
      const days = (pay >= limits[0] ? m : 0) + (pay >= limits[1] ? s : 0);
      filed += n * Math.floor((pay * days + 182_500_000) / 365_000_000);
      const fee = fees.reduce((sum, v, i) => sum + (pay >= floors[i] ? v : 0), 0);
      collected += n * (fee > 10 ? Math.trunc((100 * fee) / 52) * 52 : fee * 100);
      if (psd === "580401") assert.equal(days + fee, 0, "Apolacon");
    }
    assert.equal(filed, filedDollars, String(pay));
    assert.equal(collected, serviceCents, String(pay));
  }
});

test("PA whole-dollar annual returns keep both traditional and Roth contributions", () => {
  const s = renter({ status: "married-filing-jointly", wages: [50000, 50000] });
  Object.assign(s.filingUnit.adults[0], { traditional401kAnnual: 10000 });
  Object.assign(s.filingUnit.adults[1], { roth401kAnnual: 8000 });
  const r = price(s).local();
  near(r.eit, 14_195_833_714 / population, "two returns");
  near(r.wage, 450.5435526798, "gross Philadelphia pay");
  near(price(renter({ wages: [100000] })).local().eit, 14_195_589_112 / population, "single return");
});

test("Monthly payroll truncates the combined installment without altering Schedule A", () => {
  const { data, params } = alternative();
  const periods = params["pay-periods"];
  assert.ok(periods && typeof periods === "object" && "status" in periods && periods.status === "available");
  periods.value = 12;
  const s = renter({ wages: [75000] });
  const monthly = price(s, data);
  near(monthly.local().lst, 640_744_381 / 16_324_290, "monthly LST");
  near(monthly.payment, price(s).payment, "payment");
});

test("The last partial SP band combines spouses, restores premiums and includes taxable retirement", () => {
  const s = renter({ status: "married-filing-jointly", wages: [10000, 5250] });
  s.filingUnit.adults[0].annualHealthPremium = 500;
  near(price(s).refund, 41.13266655565, "last dollar");
  s.filingUnit.adults[1].grossAnnualWages++;
  assert.equal(price(s).refund, 0);
  s.filingUnit.adults[1].grossAnnualWages--;
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 1, paPension: "taxable", paLocalTaxablePension: 0 });
  assert.equal(price(s).refund, 0);
});

test("SP counts claimed grandchildren but excludes further descendants", () => {
  const s = renter({ wages: [18250], dependents: [child(10, { id: "d", relationship: "descendant" })] });
  s.filingUnit.paDescendantRelationships = { d: "grandchild" };
  near(price(s).refund, 49.22433866496, "claimed grandchild");
  s.filingUnit.paDescendantRelationships.d = "other-descendant";
  assert.equal(price(s).refund, 0);
});

test("Apolacon zero and entered city splits replace the entire estimate, including any refund", () => {
  const s = renter({
    wages: [8750],
    overrides: { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 },
  });
  const zero = price(s);
  assert.deepEqual([zero.county, zero.city, zero.refund], [0, 0, 0]);
  assert.ok(s.homeOverrides);
  Object.assign(s.homeOverrides, {
    countyEffectivePercentOfGross: 1,
    cityEffectivePercentOfGross: 2,
    paCityIncomeTaxPercentOfGross: 0.5,
  });
  const entered = price(s);
  assert.deepEqual([entered.county, entered.city, entered.refund], [87.5, 175, 0]);
  near(entered.payment - zero.payment, 131.25, "county and EIT only");
  delete s.homeOverrides.cityEffectivePercentOfGross;
  delete s.homeOverrides.paCityIncomeTaxPercentOfGross;
  const cleared = price(s);
  near(cleared.refund, 23.60071031882, "petition restored");
  near(cleared.payment - zero.payment, 87.5 + 1_226_083_175 / population + 39.42256085948, "gross withholding");
});

test("Local retirement compensation adds deductible EIT only, with no worker charge", () => {
  const s = renter({ wages: [0], adultAge: 70 });
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 30000,
    paPension: "ordinary",
    paTaxablePension: 15000,
    paLocalTaxablePension: 0,
  });
  const exempt = price(s);
  assert.equal(exempt.city, 0);
  a.paLocalTaxablePension = 15000;
  const taxable = price(s);
  const pension = (15000 * 1.5376067483838711) / 100;
  near(taxable.city, pension, "pension income only");
  near(taxable.payment - exempt.payment, pension, "deductible pension EIT");
  assert.equal(taxable.refund, 0);
});
