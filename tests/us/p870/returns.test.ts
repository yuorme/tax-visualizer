import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import local from "../p1050/ohio-local-golden.json" with { type: "json" };
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const zero = { ohMunicipalRatePercent: 0, ohSchoolDistrict: { base: "traditional" as const, ratePercent: 0 } };
const mi = golden["US-MI"],
  oh = golden["US-OH"];
function gap(s: UsScenario, re: RegExp) {
  const r = calculateHousehold(s, data(s)).results[0];
  assert.equal(r.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(r.incomeTax), re);
}
function set(s: UsScenario, id: string, value: string) {
  const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === id);
  assert.ok(field?.set, id);
  field.set(value);
}
function single(code: "US-MI" | "US-OH", wages = 50000, age = 65) {
  const s = household(code, {
    wages: [wages],
    adultAge: age,
    entries: { monthlyQualifyingRent: 0 },
    overrides: code === "US-OH" ? zero : {},
  });
  if (code === "US-OH") s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  return s;
}
for (const code of ["US-MI", "US-OH"] as const) {
  const g = golden[code];
  const ohio = code === "US-OH";
  for (const [name, pair] of Object.entries(g.launch)) {
    const p = profiles.find(x => x.id === name);
    assert.ok(p);
    for (const tenure of ["renter", "owner"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const s = profileScenario(p, tenure, code);
        if (ohio) {
          const resident = result(s);
          const expected = local.weighted[name as keyof typeof local.weighted];
          assert.equal(resident.tax("county-income"), expected[0] / local.population);
          assert.equal(resident.tax("city-income"), expected[1] / local.population);
          // Preserve the original signed returns with explicitly entered zero rates.
          s.homeOverrides = { home: code, year: 2026, ...zero };
        }
        const r = result(s);
        assert.equal(r.tax("property"), tenure === "owner" ? g.bill : 0);
        assert.equal(r.tax("state-income"), pair[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), pair[tenure][1].toFixed(2));
        const away = profileScenario(p, tenure, "US-TX", code);
        const bar = calculateHousehold(away, {
          ...year,
          jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === code || j.jurisdiction === "US-TX"),
        }).results.find(r => r.jurisdiction === code);
        assert.ok(bar);
        assert.equal(bar.tax.eligibleForRanking, true);
        if (ohio) {
          const expected = local.weighted[name as keyof typeof local.weighted];
          assert.equal(bar.tax.lines.find(l => l.id === "county-income")?.amount, expected[0] / local.population);
          assert.equal(bar.tax.lines.find(l => l.id === "city-income")?.amount, expected[1] / local.population);
        }
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = single(code, 50000, 64);
    const a = s.filingUnit.adults[0];
    for (const [age, jan] of [
      [64, false],
      [64, true],
      [65, false],
    ] as const)
      for (const blind of [false, true]) {
        Object.assign(a, { age, januaryFirstBirthday: jan, legallyBlind: blind });
        const r = result(s);
        assert.equal(r.income.elections.federal, "standard");
        assert.equal(r.income.stateReturn.bases[0].exemptions, ohio ? 2150 : blind ? mi.special[1] : mi.special[0]);
        if (ohio) assert.equal(r.credit("oh-senior"), age === 65 ? 50 : 0);
      }
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      status: "married-filing-jointly",
      wages: [90000, 0],
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: {
        ...(ohio ? zero : { miHomesteadTaxableValueExcludingFarmland: 100000 }),
        annualPropertyBill: 2000,
        propertyReliefAlreadyIncluded: true,
      },
    });
    if (ohio) s.filingUnit.ohPriorLumpSumDistributionCredit = false;
    Object.assign(s.filingUnit.adults[1], { age: 65, legallyBlind: true });
    for (let i = 0; i < 2; i++) {
      s.filingUnit.adults.reverse();
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, "no-deduction");
      assert.equal(r.income.stateReturn.bases[0].taxableIncome, g.itemizedBase);
      if (ohio) assert.equal(r.credit("oh-senior"), oh.senior);
    }
    Object.assign(s.filingUnit.adults[0], { age: 65, legallyBlind: true });
    if (ohio) assert.equal(result(s).credit("oh-senior"), oh.senior);
    else assert.equal(base(s).exemptions, mi.special[2]);
  });
  test(`${code} claimable filer`, () => {
    for (const i of [0, 1]) {
      const s = household(code, {
        status: "married-filing-jointly",
        wages: [50000, 0],
        adultAge: 65,
        overrides: ohio ? zero : {},
      });
      s.filingUnit.adults[i].claimableAsDependent = true;
      gap(s, /claimable|dependent/i);
    }
  });
  test(`${code} owner overrides`, () => {
    const s = household(code, { wages: [90000], adultAge: 70, tenure: "owner", overrides: ohio ? zero : {} });
    if (ohio) s.filingUnit.ohPriorLumpSumDistributionCredit = false;
    gap(s, /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    assert.equal(result(s).tax("property"), g.bill);
    s.filingUnit.adults[0].age = 65;
    gap(s, /annualPropertyBill/);
    s.filingUnit.adults[0].age = 66;
    assert.equal(result(s).tax("property"), g.bill);
    s.household.homeValue = 250000;
    gap(s, /annualPropertyBill/);
    const o = s.homeOverrides;
    assert.ok(o);
    o.annualPropertyBill = 1500;
    o.propertyReliefAlreadyIncluded = false;
    gap(s, /annualPropertyBill/);
    o.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 1500);
    o.propertyReliefAlreadyIncluded = false;
    for (const value of [0, 1, 15]) {
      o.annualPropertyBill = value;
      assert.equal(result(s).tax("property"), value);
    }
  });
  test(`${code} saved pensions`, () => {
    const s = single(code);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 20000;
    if (!ohio) a.miCityQualifiedPension = true;
    gap(parseScenario(s), ohio ? /ohRetirementIncome/ : /miPension/);
    const id = ohio ? "ohRetirementIncome-1" : "miPension-1";
    set(s, id, ohio ? "20000" : "ordinary");
    assert.equal(base(parseScenario(s)).adjustedGrossIncome, ohio ? 70000 : 50000);
    set(s, id, ohio ? "0" : "taxable");
    assert.equal(base(s).adjustedGrossIncome, 70000);
    if (ohio) assert.equal(result(s).credit("oh-retirement"), 0);
    set(s, "annualQualifyingPension-1", "");
    assert.equal(a.ohRetirementIncome ?? a.miPension, undefined);
    assert.equal(base(s).adjustedGrossIncome, 50000);
  });
}

test("MI tiers and benefits", () => {
  for (const [age, taxable] of mi.tiers) assert.equal(base(single("US-MI", 50000, age)).taxableIncome, taxable);
  const s = single("US-MI", 50000, 66);
  const a = s.filingUnit.adults[0];
  assert.equal(base(s).taxableIncome, 44100);
  a.januaryFirstBirthday = true;
  assert.equal(base(s).taxableIncome, 30000);
  Object.assign(a, { miCityQualifiedPension: true, miPension: "ordinary", annualQualifyingPension: 70000 });
  assert.equal(base(s).subtractions, mi.pension[0]);
  a.miPension = "public";
  assert.equal(base(s).subtractions, mi.pension[0]);
  a.age = 81;
  assert.equal(base(s).subtractions, mi.pension[2]);
  a.age = 70;
  a.miPension = "safety";
  assert.equal(base(s).subtractions, mi.pension[2]);
  a.miPension = "exempt";
  assert.equal(base(s).subtractions, mi.pension[2]);
  a.miPension = "ordinary";
  a.annualQualifyingPension = 0;
  a.socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  assert.equal(base(s).subtractions, mi.benefits[0]);
  delete a.socialSecurityBenefits;
  a.railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  assert.equal(base(s).subtractions, mi.benefits[1]);
  const j = household("US-MI", { wages: [60000, 0], status: "married-filing-jointly" });
  j.filingUnit.adults[1].age = 74;
  for (let i = 0; i < 2; i++) {
    j.filingUnit.adults.reverse();
    assert.equal(base(j).taxableIncome, 8200);
  }
  for (const a of j.filingUnit.adults)
    Object.assign(a, { miCityQualifiedPension: true, miPension: "ordinary", annualQualifyingPension: 70000 });
  assert.equal(base(j).subtractions, mi.pension[1]);
  assert.equal(base(single("US-MI", 10000)).subtractions, mi.elderly);
});

test("MI city and special exemptions", () => {
  const s = single("US-MI", 50000);
  const a = s.filingUnit.adults[0];
  const senior = result(s).tax("city-income");
  assert.ok(senior);
  a.legallyBlind = true;
  a.miSpecialExemption = true;
  assert.ok((result(s).tax("city-income") ?? Infinity) < senior);
  assert.equal(base(s).exemptions, mi.special[1]);
  a.legallyBlind = false;
  assert.equal(base(s).exemptions, mi.special[1]);
  s.filingUnit.dependents = [child(9, { permanentlyDisabled: true, miDisabilityExemptionClaimed: true })];
  assert.equal(base(s).exemptions, mi.special[2]);
  Object.assign(a, { miPension: "ordinary", annualQualifyingPension: 60000 });
  gap(s, /821/);
  a.miCityQualifiedPension = true;
  assert.ok((result(s).tax("city-income") ?? Infinity) < senior);
});

function owner(wages: number, bill: number, value = 100000) {
  return household("US-MI", {
    wages: [wages],
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: bill, miHomesteadTaxableValueExcludingFarmland: value },
  });
}
const homestead = (s: UsScenario) => result(s).credit("mi-homestead-credit");
test("MI homestead tables", () => {
  for (const [wages, expected] of mi.owner) assert.equal(homestead(owner(wages, 1000)), expected, `${wages}`);
  const s = owner(25000, 2000);
  const a = s.filingUnit.adults[0];
  assert.equal(homestead(s), 1008);
  a.age = 64;
  assert.equal(homestead(s), 720);
  a.januaryFirstBirthday = true;
  assert.equal(homestead(s), 1008);
  a.legallyBlind = true;
  assert.equal(homestead(s), 1200);
  a.legallyBlind = false;
  a.miSpecialExemption = true;
  assert.equal(homestead(s), 1200);
});
test("MI owners and resource limits", () => {
  for (const [i, wages] of [64100, 64101, 73100, 73101].entries())
    assert.equal(homestead(owner(wages, 7000)), mi.phaseout[i]);
  assert.equal(homestead(owner(30000, 6000, 169800)), 1900);
  assert.equal(homestead(owner(30000, 6000, 169801)), 0);
  const s = household("US-MI", {
    wages: [40000, 10000],
    status: "married-filing-jointly",
    tenure: "owner",
    overrides: { annualPropertyBill: 1000, miHomesteadTaxableValueExcludingFarmland: 10000 },
  });
  for (const [i, a] of s.filingUnit.adults.entries()) {
    a.legallyBlind = true;
    assert.equal(homestead(s), mi.blindOwner[i]);
  }
  const b = owner(20000, 2000);
  const a = b.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 25000, taxable: 3500, nontaxable: 20500 };
  assert.equal(homestead(b), mi.resources[0]);
  b.filingUnit.miAdditionalPremiums = 4000;
  assert.equal(homestead(b), mi.resources[1]);
  b.filingUnit.miOtherReceipts = 4000;
  b.filingUnit.miPublicAssistance = 0;
  assert.equal(homestead(b), mi.resources[0]);
  delete a.socialSecurityBenefits.nontaxable;
  gap(b, /nontaxable/);
});
test("MI rent alternate and heating", () => {
  const s = single("US-MI", 40000);
  s.household.monthlyQualifyingRent = 1500;
  set(s, "miNoMove", "true");
  assert.equal(homestead(s), mi.alternate[0]);
  set(s, "miNoMove", "false");
  set(s, "miPreviousMonthlyRent", "1200");
  assert.equal(homestead(s), mi.alternate[1]);
  s.filingUnit.adults[0].age = 64;
  delete s.filingUnit.miPreviousMonthlyRent;
  assert.equal(homestead(s), 1716);
  delete s.household.monthlyQualifyingRent;
  s.housingSubsidyStatus = "subsidized";
  gap(s, /subsidized|subsidy/i);
  const t = single("US-MI", 5000);
  t.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 0, nontaxable: 5000 };
  assert.equal(result(t).credit("mi-home-heating"), 0);
  assert.ok(t.homeOverrides);
  t.homeOverrides.miHomeHeating = { billing: "separate", exemptions: 1, billedCosts: 0 };
  assert.equal(result(t).credit("mi-home-heating"), mi.heating);
});

test("OH benefits and medical", () => {
  const s = single("US-OH", 70000);
  const a = s.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 12000, taxable: 10000, nontaxable: 1800 };
  s.household.annualUnreimbursedMedical = 8000;
  gap(s, /ohMedicalPremiums/);
  s.filingUnit.ohMedicalPremiums = { withoutMedicareOrEmployerPlan: 0, longTermCare: 0, includedInOtherMedical: 0 };
  const r = base(s);
  assert.deepEqual([r.adjustedGrossIncome, r.taxableIncome], oh.medical);
  a.railroadEquivalentBenefits = a.socialSecurityBenefits;
  delete a.socialSecurityBenefits;
  assert.equal(base(s).adjustedGrossIncome, 68000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.ohSchoolDistrict = { base: "traditional", ratePercent: 1 };
  assert.equal(result(s).tax("county-income"), 609);
});
test("OH local bases", () => {
  const s = single("US-OH");
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 20000, ohRetirementIncome: 20000 });
  const o = s.homeOverrides;
  assert.ok(o);
  o.ohSchoolDistrict = { base: "traditional", ratePercent: 1 };
  assert.equal(result(s).tax("county-income"), oh.district[0]);
  o.ohSchoolDistrict.base = "earned";
  assert.equal(result(s).tax("county-income"), oh.district[1]);
  o.ohMunicipalRatePercent = 1;
  o.ohMunicipalBase = { kind: "qualifying-wages" };
  assert.equal(result(s).tax("city-income"), oh.district[2]);
  o.ohMunicipalBase = { kind: "ohio-agi", municipality: "indian-hill", exemptIncome: 0, deductionAddbacks: 0 };
  assert.equal(result(s).tax("city-income"), oh.district[3]);
  s.filingUnit.adults[0].grossAnnualWages = 0;
  assert.equal(result(s).tax("county-income"), 0);
  o.ohSchoolDistrict.base = "traditional";
  assert.equal(result(s).tax("county-income"), oh.levy);
  s.filingUnit.ohPriorLumpSumDistributionCredit = true;
  assert.equal(result(s).tax("county-income"), oh.levy);
  o.ohSchoolDistrict.ratePercent = 0;
  assert.equal(result(s).tax("county-income"), 0);
});
test("OH credit limits", () => {
  const s = single("US-OH");
  const a = s.filingUnit.adults[0];
  for (const [amount, award] of oh.annual) {
    a.annualQualifyingPension = a.ohRetirementIncome = amount;
    assert.equal(result(s).credit("oh-retirement"), award);
  }
  for (const income of [99999, 100000, 100001]) {
    a.grossAnnualWages = income + 1900 - 8001;
    const r = result(s);
    assert.equal(r.credit("oh-retirement"), income < 100000 ? 200 : 0);
    assert.equal(r.credit("oh-senior"), income < 100000 ? 50 : 0);
  }
  const empty = single("US-OH", 0);
  delete empty.filingUnit.ohPriorLumpSumDistributionCredit;
  delete empty.filingUnit.ohPriorLumpSumRetirementCredit;
  assert.equal(result(empty).tax("state-income"), 0);
});
test("OH annual and lump sum elections", () => {
  const s = single("US-OH", 60000, 70);
  const u = s.filingUnit;
  const a = u.adults[0];
  a.annualQualifyingPension = a.ohRetirementIncome = 20000;
  delete u.ohPriorLumpSumRetirementCredit;
  assert.equal(result(s).credit("oh-retirement"), 200);
  set(s, "ohPriorLumpSumRetirementCredit", "false");
  delete u.ohPriorLumpSumDistributionCredit;
  assert.equal(result(s).credit("oh-senior"), 50);
  set(s, "ohPriorLumpSumDistributionCredit", "false");
  const awards = () => [result(s).credit("oh-retirement"), result(s).credit("oh-senior")];
  assert.deepEqual(awards(), [200, 50]);
  set(s, "ohLumpSum-1", "both");
  assert.deepEqual(awards(), oh.lump);
  a.ohLumpSum = "retirement";
  assert.deepEqual(awards(), [400, 50]);
  a.ohLumpSum = "distribution";
  assert.deepEqual(awards(), [200, 800]);
  delete a.ohLumpSum;
  set(s, "ohPriorLumpSumRetirementCredit", "true");
  gap(s, /ohAnnualLumpSumCarryforward/);
  set(s, "ohAnnualLumpSumCarryforward", "26");
  assert.deepEqual(awards(), [0, 50]);
  assert.equal(result(s).credit("oh-lump-sum-retirement-carryforward"), oh.carry);
  set(s, "ohPriorLumpSumRetirementCredit", "false");
  assert.equal(u.ohAnnualLumpSumCarryforward, undefined);
  set(s, "ohPriorLumpSumDistributionCredit", "true");
  assert.deepEqual(awards(), [200, 0]);
});

test("MI uncovered plans and saved claim bounds", () => {
  const s = single("US-MI", 50000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 100, miCityQualifiedPension: true });
  assert.equal(base(s).subtractions, 100);
  Object.assign(a, { age: 70, annualQualifyingPension: 10000, miPension: "uncovered" });
  assert.equal(base(s).subtractions, mi.uncovered[0]);
  const j = household("US-MI", { status: "married-filing-jointly", wages: [60000, 0], adultAge: 74 });
  for (const [index, adult] of j.filingUnit.adults.entries()) {
    Object.assign(adult, { annualQualifyingPension: 10000, miPension: "uncovered", miCityQualifiedPension: true });
    assert.equal(base(j).subtractions, mi.uncovered[index + 1]);
  }
  const saved = owner(30000, 6000);
  assert.ok(saved.homeOverrides);
  delete saved.homeOverrides.miHomesteadTaxableValueExcludingFarmland;
  gap(parseScenario(saved), /miHomesteadTaxableValueExcludingFarmland/);
});

test("OH joint lump sum recipients and levy floor", () => {
  const s = household("US-OH", { status: "married-filing-jointly", wages: [60000, 0], overrides: zero });
  const u = s.filingUnit;
  u.ohPriorLumpSumDistributionCredit = false;
  for (const [i, a] of u.adults.entries())
    Object.assign(a, {
      age: i ? 70 : 65,
      annualQualifyingPension: 12000,
      ohRetirementIncome: 12000,
      ohLumpSum: "retirement",
    });
  for (let i = 0; i < 2; i++) {
    u.adults.reverse();
    assert.equal(result(s).credit("oh-retirement"), oh.jointLump);
  }
  for (const a of u.adults) a.ohLumpSum = "distribution";
  assert.equal(result(s).tax("state-income"), 0);
  u.adults[0].age = 64;
  assert.equal(result(s).credit("oh-senior"), 800);
  const low = single("US-OH", 5000);
  assert.ok(low.homeOverrides);
  low.homeOverrides.ohSchoolDistrict = { base: "earned", ratePercent: 1 };
  assert.equal(result(low).tax("county-income"), 0);
  low.filingUnit.adults[0].age = 64;
  low.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(result(low).tax("county-income"), 50);
});

test("OH prior income ceiling and assessed year", () => {
  const s = single("US-OH", 50000, 66);
  s.seniorResidence = "launch-2026";
  s.tenure = "owner";
  const copy = structuredClone(data(s));
  const housing = copy.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const params = housing.programs[0].params;
  const limit = params["income-limit"];
  assert.ok(limit && typeof limit === "object" && "status" in limit && limit.status === "available");
  assert.equal(limit.value, 40000);
  // Hold the launch roll's income at $35,000 and move the threshold past it.
  for (const [value, bill] of [
    [35001, oh.bill],
    [35000, oh.bill],
    [34999, oh.unrelieved],
  ]) {
    params["income-limit"] = { ...limit, value };
    assert.equal(complete(s, copy).tax("property"), bill);
  }
});
