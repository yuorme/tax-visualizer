import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { StateBaseInput, StateTaxBase } from "../../../src/us/contracts/stages.ts";
import { createHouseholdDefaultsResolver } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { ohioLocalReturn } from "../../../src/us/engine/state/base/regions/mw/ohio.ts";
import { ohioSchedules } from "../../../src/us/engine/state/base/regions/mw/ohio-local.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { child, complete, household, moved, near, year } from "../p414-midwest/production.ts";
import golden from "./ohio-local-golden.json" with { type: "json" };

const home = "US-OH";
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
const [ohio] = data.jurisdictions;
const quantities = createHouseholdDefaultsResolver(calculateWageBases);
const profiles = loadProfiles(2026).profiles;
const { districts, municipalities, weighted } = golden;
const single = (wages: number, age = 40) => household(home, { wages: [wages], adultAge: age });

// Isolate a single resident return without replacing its published terms.
function area(school: string, municipal: string | null = null, workplace: string | null = null) {
  return {
    ...ohioSchedules,
    population: {
      ...ohioSchedules.population,
      total: 1,
      areas: { probe: { residents: 1, school, municipal, workplace } },
    },
  };
}
function local(s: UsScenario, kind: "municipal" | "district", schedules = ohioSchedules) {
  const line = ohioLocalReturn(s, ohio, quantities(s, data), kind, schedules);
  assert.ok(line && line.status === "available" && line.origin === "Default", JSON.stringify(line));
  assert.equal(line.evidence.estimated, true);
  return line.value;
}
const schools = (s: UsScenario) => ["3201", "0502"].map(id => local(s, "district", area(id)));
const city = (s: UsScenario, place: string | null, job: string | null = null) =>
  local(s, "municipal", area("9999", place, job));
function defaults(s: UsScenario, name: keyof typeof weighted) {
  const r = complete(s, data);
  for (const [i, id] of ["county-income", "city-income"].entries()) {
    const line = r.bar.tax.lines.find(l => l.id === id);
    assert.ok(line && line.status === "estimated");
    assert.ok(line.evidence.some(e => e.sources.includes("p420-population")));
    assert.ok(line.evidence.some(e => e.sources.includes(i ? "p420-jedd-rates" : "p420-school-bases")));
    near(line.amount, weighted[name][i] / golden.population, name);
  }
  return r;
}

for (const p of profiles) {
  if (!(p.id in weighted)) continue;
  const name = p.id as keyof typeof weighted;
  for (const tenure of ["owner", "renter"] as const)
    test(`Ohio resident-weighted returns at home and away: ${name} ${tenure}`, () => {
      const resident = profileScenario(p, tenure, home);
      const away = profileScenario(p, tenure, "US-TX", home);
      // The wage profile leaves state carryforward history blank (#664). Price a known no-election case.
      if (name === "single") {
        resident.filingUnit.ohPriorLumpSumRetirementCredit = false;
        away.filingUnit.ohPriorLumpSumRetirementCredit = false;
      }
      const result = defaults(resident, name);
      away.homeOverrides = {
        home: "US-TX",
        year: 2026,
        countyEffectivePercentOfGross: 0,
        cityEffectivePercentOfGross: 4,
      };
      const column = calculateHousehold(away, {
        ...year,
        jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-TX"),
      }).results.find(r => r.jurisdiction === home);
      assert.equal(column?.tax.status, "complete");
      for (const id of ["county-income", "city-income"])
        assert.equal(column.tax.lines.find(l => l.id === id)?.amount, result.tax(id));
      if (name.endsWith("-retired")) {
        assert.equal(result.tax("county-income")?.toFixed(2), name.startsWith("mfj") ? "24.41" : "15.24");
        assert.equal(result.tax("state-income"), 0);
      }
    });
}

test("Ohio default local payments flow once to Schedule A and the owner's tax table row", () => {
  for (const name of ["ny-owner", "tx-renting-family"] as const) {
    const s = moved(name, home);
    s.filingUnit.ohPriorLumpSumRetirementCredit = false;
    const r = defaults(s, name);
    const local = (weighted[name][0] + weighted[name][1]) / golden.population;
    const owner = name === "ny-owner";
    near(r.income.estimatedStateLocalIncomeTaxPaid.value, (owner ? 2313 : 1967) + local, "Schedule A");
    near(r.income.federal.taxableIncome, owner ? 74703.07651352645 - local : 62800, "taxable");
    near(r.bar.tax.netYearlyTax, owner ? 27718.528320493395 + local - 330 : 15334.8 + local, "signed annual tax");
  }
});

test("Ohio pension, pre-tax premium and deferral select three different wage bases", () => {
  const s = single(100050);
  Object.assign(s.filingUnit.adults[0], {
    annualHealthPremium: 1000,
    traditional401kAnnual: 5000,
    annualQualifyingPension: 3000,
    ohRetirementIncome: 3000,
  });
  defaults(s, "private-pension");
  assert.deepEqual(schools(s), districts.pension);
  assert.equal(city(s, "86492"), 499);
  assert.equal(city(s, "76582"), 470);
  assert.equal(local(s, "district", area("9999")), 0);
  assert.equal(city(s, null), 0);
});

test("Ohio medical deduction limits earned income before weighting", () => {
  const s = single(41000);
  s.household.annualUnreimbursedMedical = 4475;
  Object.assign(s.filingUnit.adults[0], { annualHealthPremium: 1000, healthPremiumTreatment: "after-tax" });
  const missing = calculateHousehold(s, data).results[0];
  assert.equal(missing.tax.status, "incomplete");
  assert.match(JSON.stringify(missing.tax.gaps), /ohMedicalPremiums/);
  s.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 600,
    federalEligibleLine1: 600,
    longTermCare: 400,
    federalEligibleLongTermCare: 400,
    includedInOtherMedical: 400,
  };
  assert.deepEqual(schools(s), districts.medical);
  defaults(s, "medical");
});

test("Ohio MAGI selects the exemption tier and only traditional districts subtract it", () => {
  for (const [wages, expected] of districts.exemptions)
    assert.deepEqual(schools(single(wages)), [expected, Math.round(wages / 100)]);
  const s = single(100000);
  s.filingUnit.dependents = [
    child(60, { relationship: "other", eligibleSsn: false, otherDependentCreditEligible: false }),
  ];
  const d = s.filingUnit.dependents[0];
  assert.equal(ohioLocalReturn(s, ohio, quantities(s, data), "district")?.status, "missing");
  for (const [i, eligible] of [true, false].entries()) {
    d.ohDependentExemption = eligible;
    assert.deepEqual(schools(s), [districts.parent[i], 1000]);
  }
  s.filingUnit.adults[0].ohExemptionAllowableToAnother = true;
  assert.deepEqual(schools(s), [1000, 1000]);
});

test("Ohio actual age at year end, one senior credit per district return, capped before averaging", () => {
  const s = single(40000, 64);
  for (const januaryFirstBirthday of [true, false]) {
    s.filingUnit.adults[0].januaryFirstBirthday = januaryFirstBirthday;
    assert.deepEqual(schools(s), [districts.age[0], 400]);
    assert.equal(local(s, "district"), weighted["birthday-single"][0] / golden.population);
  }
  s.filingUnit.adults[0].age = 65;
  s.filingUnit.ohPriorLumpSumDistributionCredit = true;
  assert.deepEqual(schools(s), [districts.age[1], 350]);
  const joint = household(home, { status: "married-filing-jointly", wages: [20000, 20000], adultAge: 65 });
  for (const age of [64, 65]) {
    joint.filingUnit.adults[0].age = age;
    assert.deepEqual(schools(joint), [districts.joint, 350]);
  }
  for (const adult of joint.filingUnit.adults) adult.age = 64;
  joint.filingUnit.adults[1].januaryFirstBirthday = true;
  assert.equal(local(joint, "district"), weighted["birthday-joint"][0] / golden.population);
  for (const example of [s, joint])
    assert.equal(local(example, "municipal"), weighted["birthday-joint"][1] / golden.population);
  for (const [wages, expected] of districts.floor) assert.equal(schools(single(wages, 65))[1], expected);
  const low = single(5000, 65);
  low.filingUnit.ohPriorLumpSumDistributionCredit = false;
  defaults(low, "senior-floor");
});

test("Ohio weights filed amounts, retaining untaxed residents and flooring each credit separately", () => {
  const schedules = {
    ...ohioSchedules,
    population: {
      ...ohioSchedules.population,
      total: 4,
      areas: {
        two: { residents: 2, school: "3201", municipal: "15000", workplace: null },
        one: { residents: 1, school: "0502", municipal: "57260", workplace: "9126" },
        untaxed: { residents: 1, school: "9999", municipal: null, workplace: null },
      },
    },
  };
  const s = single(6000, 65);
  assert.deepEqual([local(s, "district", schedules), local(s, "municipal", schedules)], golden.fourResidents);
});

test("Ohio municipality counts Box 5 from the birthday, rounding $94.50 up", () => {
  const s = single(5250, 17);
  const a = s.filingUnit.adults[0];
  assert.equal(city(s, "15000"), municipalities.birthday[0]);
  a.age = 18;
  assert.equal(ohioLocalReturn(s, ohio, quantities(s, data), "municipal")?.status, "missing");
  a.ohAdultMunicipalWages = 0;
  assert.equal(city(s, "15000"), 0);
  a.ohAdultMunicipalWages = 1000;
  assert.equal(city(s, "15000"), municipalities.birthday[1]);
  a.januaryFirstBirthday = true;
  assert.equal(city(s, "15000"), municipalities.birthday[2]);
});

test("Indian Hill cutoff precedes retirement adjustments, capped once and limited by state eligibility", () => {
  for (const [wages, pension, tax] of municipalities.indianHill) {
    const s = single(wages);
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: pension, ohRetirementIncome: pension });
    assert.equal(city(s, "76582"), tax);
  }
  const s = single(97899);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 4000, ohRetirementIncome: 4000 });
  assert.equal(city(s, "76582"), municipalities.retirementLimit[0]);
  a.grossAnnualWages++;
  assert.equal(city(s, "76582"), municipalities.retirementLimit[1]);
  a.grossAnnualWages = 10000;
  s.filingUnit.ohPriorLumpSumRetirementCredit = true;
  assert.equal(city(s, "76582"), 70);
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  a.ohRetirementIncome = 0;
  assert.equal(city(s, "76582"), 70);
  a.ohRetirementIncome = 2000;
  assert.equal(city(s, "76582"), 60);
});

test("Ohio inclusive partial-year schedules and resident credits on overlapping levies", () => {
  const s = single(73328);
  assert.equal(city(s, "86492"), municipalities.woodville);
  assert.equal(city(s, null, "9158"), municipalities.mayStart);
  for (const [place, job, total] of municipalities.overlap)
    assert.equal(city(single(100000), String(place), String(job)), total);
  const schedules = structuredClone(area("9999", "62148", "9054"));
  schedules.municipalities["62148"].credit = null;
  const gap = ohioLocalReturn(s, ohio, quantities(s, data), "municipal", schedules);
  assert.ok(gap?.status === "missing");
  assert.match(gap.reason, /#420/);
});

test("RITA Form 37 caps before the factor and the Columbus roster caps after it", () => {
  // Isolate published schedules. No partial RITA factor occurs in the mapped overlaps.
  for (const [place, job, pay, total] of municipalities.creditOrder)
    assert.equal(city(single(Number(pay)), String(place), String(job)), total, `${place}/${job} at ${pay}`);

  // The same hypothetical half-credit case previously stopped pending Form 37.
  const schedules = structuredClone(area("9999", "04500", "9054"));
  const credit = schedules.municipalities["04500"].credit;
  assert.ok(credit);
  credit.factor = 0.5;
  assert.equal(local(single(73328), "municipal", schedules), municipalities.beachwoodHalfFactor);
});

test("Ohio home entries replace only their own line, including explicit zeros", () => {
  const s = single(100050);
  const base = complete(s, data);
  s.homeOverrides = { home, year: 2026, ohSchoolDistrict: { base: "earned", ratePercent: 0 } };
  const district = complete(s, data);
  assert.equal(district.tax("county-income"), 0);
  assert.equal(district.tax("city-income"), base.tax("city-income"));
  s.homeOverrides = { home, year: 2026, cityEffectivePercentOfGross: 1 };
  const municipal = complete(s, data);
  assert.equal(municipal.tax("county-income"), base.tax("county-income"));
  assert.equal(municipal.tax("city-income"), 1000.5);
});
test("Ohio deducts line 1h disability pensions at home and beside Indiana, retaining federal tax", () => {
  assert.equal(ohio.incomeTax.base.status, "available");
  const rule = ohio.incomeTax.base.programs[0];
  assert.ok(rule.evidence.sources.includes("p633-oh-medical-law"));
  assert.match(rule.evidence.derivation ?? "", /5747\.01\(A\)\(4\)/);
  for (const [age, pay, expected] of golden.disability.annual) {
    const s = single(0, age);
    s.filingUnit.ohPriorLumpSumDistributionCredit = false;
    Object.assign(s.filingUnit.adults[0], {
      legallyBlind: age === 50,
      annualQualifyingPension: pay,
      disabilityLine1h: pay,
      disabilityPayrollExempt: true,
      ...(age === 65 && { inPension: { disability: pay } }),
    });
    const r = complete(s, data);
    assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 0);
    assert.deepEqual([r.tax("state-income"), r.tax("county-income"), r.tax("city-income")], [0, 0, 0]);
    assert.equal(r.bar.tax.netYearlyTax, expected);
    const away = calculateHousehold(
      { ...s, home: "US-IN", homeOverrides: undefined },
      {
        ...year,
        jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-IN"),
      },
    );
    assert.equal(away.results.find(r => r.jurisdiction === home)?.tax.netYearlyTax, expected);
  }
});

test("Ohio excludes disability once, including from retirement and joint credit eligibility", () => {
  const s = single(50000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 25000, disabilityPayrollExempt: true, ohRetirementIncome: 25000 });
  for (const [retired, school, village] of golden.disability.mixed) {
    a.disabilityLine1h = 25000 - retired;
    assert.equal(schools(s)[0], school);
    assert.equal(city(s, "76582"), village);
    assert.equal(complete(s, data).income.stateReturn.bases[0].adjustedGrossIncome, 50000 + retired);
  }
  a.disabilityLine1h = 0;
  a.grossAnnualWages = 0;
  assert.deepEqual([schools(s)[0], city(s, "76582")], golden.disability.converted);
  const joint = household(home, { status: "married-filing-jointly", wages: [50000, 0] });
  Object.assign(joint.filingUnit.adults[1], {
    annualQualifyingPension: 25000,
    disabilityLine1h: 25000,
    disabilityPayrollExempt: true,
  });
  const r = complete(joint, data);
  assert.equal(r.credit("oh-joint-credit"), 0);
  assert.equal(r.credit("oh-retirement"), 0);
});

function missing(s: UsScenario, key: string) {
  const [bar] = calculateHousehold(s, data).results;
  assert.equal(bar.tax.status, "incomplete");
  assert.match(JSON.stringify(bar.tax.gaps), new RegExp(key));
}

test("Ohio birthday allocation uses half of Box 5 only within the annual tolerance", () => {
  for (const [pay, assumed, full] of golden.bounds.birthday) {
    assert.ok(pay && full);
    const s = single(pay, 18);
    if (assumed === null) missing(s, "ohAdultMunicipalWages");
    else {
      const r = complete(s, data);
      assert.equal(r.tax("city-income"), assumed / golden.population);
      assert.match(JSON.stringify(r.bar.tax.lines), /half the birthday-year pay/);
    }
    const adult = s.filingUnit.adults[0];
    assert.equal(adult.ohAdultMunicipalWages, undefined);
    adult.ohAdultMunicipalWages = 0;
    assert.equal(complete(s, data).tax("city-income"), 0);
    adult.ohAdultMunicipalWages = pay;
    assert.equal(complete(s, data).tax("city-income"), full / golden.population);
  }
});

test("Ohio prices medical classifications through both returns, including two half-dollar lines", () => {
  const s = single(50000);
  const total = () => Number(complete(s, data).bar.tax.netYearlyTax?.toFixed(2));
  const [ordinary, premium, below, above] = golden.bounds.medical;
  s.household.annualUnreimbursedMedical = 1;
  assert.equal(total(), ordinary);
  assert.match(JSON.stringify(complete(s, data).bar.tax.lines), /subject to the Ohio AGI floor/);
  s.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 1,
    federalEligibleLine1: 1,
    longTermCare: 0,
    includedInOtherMedical: 1,
  };
  assert.equal(total(), premium);
  delete s.filingUnit.ohMedicalPremiums;
  s.household.annualUnreimbursedMedical = 482;
  assert.equal(total(), ordinary);
  s.household.annualUnreimbursedMedical = 483;
  assert.equal(total(), ordinary);
  s.household.annualUnreimbursedMedical = 484;
  missing(s, "ohMedicalPremiums");
  s.household.annualUnreimbursedMedical = 483;
  s.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 483,
    federalEligibleLine1: 483,
    longTermCare: 0,
    includedInOtherMedical: 483,
  };
  assert.equal(total(), below);
  Object.assign(s.filingUnit.ohMedicalPremiums, {
    withoutMedicareOrEmployerPlan: 482.5,
    federalEligibleLine1: 482.5,
    longTermCare: 0.5,
    federalEligibleLongTermCare: 0.5,
  });
  assert.equal(total(), above);
});

test("Ohio medical allocation can cross a federal table row between the endpoints", () => {
  const s = household(home, {
    wages: [100000],
    tenure: "owner",
    entries: { annualMortgageInterest: 19988, annualUnreimbursedMedical: 650 },
    overrides: { annualPropertyBill: 2000, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 },
  });
  missing(s, "ohMedicalPremiums");
  for (const [amount, expected] of golden.bounds.owner) {
    s.filingUnit.ohMedicalPremiums = {
      withoutMedicareOrEmployerPlan: amount,
      federalEligibleLine1: amount,
      longTermCare: 0,
      includedInOtherMedical: amount,
    };
    assert.equal(complete(s, data).bar.tax.netYearlyTax, expected);
  }
});

test("Ohio dependent exemption can be immaterial, exactly $15 or material", () => {
  const s = single(500);
  const d = child(75, { relationship: "other", eligibleSsn: false, otherDependentCreditEligible: false });
  s.filingUnit.dependents = [d];
  assert.match(JSON.stringify(complete(s, data).bar.tax.lines), /unconfirmed dependent exemptions/);
  for (const answer of [undefined, false, true]) {
    d.ohDependentExemption = answer;
    assert.equal(Number(complete(s, data).bar.tax.netYearlyTax?.toFixed(2)), golden.bounds.parent);
  }
  delete d.ohDependentExemption;
  s.homeOverrides = { home, year: 2026, ohSchoolDistrict: { base: "traditional", ratePercent: 1 } };
  s.filingUnit.adults[0].grossAnnualWages = 3949;
  assert.equal(complete(s, data).tax("county-income"), golden.bounds.district[0]);
  s.filingUnit.adults[0].grossAnnualWages++;
  missing(s, "ohDependentExemption");
  d.ohDependentExemption = false;
  assert.equal(complete(s, data).tax("county-income"), golden.bounds.district[1]);
  d.ohDependentExemption = true;
  assert.equal(complete(s, data).tax("county-income"), 0);
});

test("Ohio combines birthday and medical uncertainty before applying the tolerance", () => {
  const s = single(1000, 18);
  s.homeOverrides = {
    home,
    year: 2026,
    ohMunicipalRatePercent: 1.4,
    ohMunicipalBase: { kind: "qualifying-wages" },
    ohSchoolDistrict: { base: "earned", ratePercent: 2 },
  };
  const [city, school] = golden.bounds.combined;
  assert.equal(complete(s, data).tax("city-income"), city / 2);
  s.household.annualUnreimbursedMedical = 100;
  missing(s, "ohAdultMunicipalWages");
  s.filingUnit.adults[0].ohAdultMunicipalWages = 0;
  const high = complete(s, data).tax("county-income");
  s.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 100,
    federalEligibleLine1: 100,
    longTermCare: 0,
    includedInOtherMedical: 100,
  };
  assert.equal(Number(high) - Number(complete(s, data).tax("county-income")), school);
});

test("Indian Hill allows distribution alone but excludes a current retirement election", () => {
  const s = single(10000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 4000, ohRetirementIncome: 4000 });
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  for (const [i, election] of (["distribution", "retirement", "both"] as const).entries()) {
    a.ohLumpSum = election;
    assert.equal(city(s, "76582"), municipalities.currentElection[i]);
  }
});

test("Filed Ohio disability subtraction cannot exceed either federal AGI inclusion or earned pay", () => {
  const s = single(50000);
  s.homeOverrides = { home, year: 2026, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
  const r = complete(s, data);
  const q = quantities(s, data);
  assert.equal(q.workers.status, "complete");
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 25000,
    disabilityLine1h: 25000,
    disabilityPayrollExempt: true,
    ohRetirementIncome: 0,
  });
  for (const [agi, earnedIncome, taxable] of golden.filed) {
    const lines = {
      ...r.income.federal,
      adjustedGrossIncome: agi,
      modifiedAdjustedGrossIncome: agi,
      additionalLines: { ...r.income.federal.additionalLines, federalIncomeWages: 50000, earnedIncome },
    };
    const context: StateBaseInput = {
      pass: "final",
      federalTaxSubtraction: 0,
      filingUnit: s.filingUnit,
      workers: q.workers.value,
      quantities: q,
      jurisdictionInputs: r.bar.inputs,
      data: ohio,
      elections: r.income.elections,
      federal: { pass: "final" as const, lines },
    };
    const bases: ReturnType<typeof calculateStateBase> = calculateStateBase(context, { federalData: year.federal });
    assert.equal(bases.status, "complete");
    const base: StateTaxBase = bases.value[0];
    assert.equal(base.taxableIncome, taxable);
    const scheduled: ReturnType<typeof calculateStateSchedule> = calculateStateSchedule({ ...context, base });
    assert.equal(scheduled.status, "complete");
    const tax: ReturnType<typeof calculateStateCredits> = calculateStateCredits({
      ...context,
      base,
      schedule: scheduled.value,
    });
    assert.equal(tax.status, "complete");
    if (agi === 50000) {
      assert.equal(tax.value.netIncomeTax, 932);
      assert.equal(tax.value.netIncomeTax + lines.netIncomeTax + 3825, 8580);
    }
  }
});

test("Ohio combines medical and retirement answers before deciding whether to rank the owner", () => {
  const s = household(home, {
    wages: [99000],
    adultAge: 50,
    tenure: "owner",
    entries: { annualMortgageInterest: 19998, annualUnreimbursedMedical: 200 },
    overrides: { annualPropertyBill: 2000, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 },
  });
  const adult = s.filingUnit.adults[0];
  Object.assign(adult, { legallyBlind: true, annualQualifyingPension: 1000 });
  s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  missing(s, "ohMedicalPremiums");
  assert.equal(calculateHousehold(s, data).results[0].tax.eligibleForRanking, false);
  for (const [premium, retired, state, federal, annual] of golden.bounds.retirement) {
    s.filingUnit.ohMedicalPremiums = {
      withoutMedicareOrEmployerPlan: premium,
      federalEligibleLine1: premium,
      includedInOtherMedical: premium,
      longTermCare: 0,
    };
    adult.ohRetirementIncome = retired;
    const r = complete(s, data);
    assert.deepEqual(
      [r.tax("state-income"), r.tax("federal-income"), r.bar.tax.netYearlyTax],
      [state, federal, annual],
    );
    delete adult.ohRetirementIncome;
    assert.equal(complete(s, data).bar.tax.eligibleForRanking, true);
  }
  delete s.filingUnit.ohMedicalPremiums;
  adult.ohRetirementIncome = 1000;
  assert.equal(complete(s, data).bar.tax.netYearlyTax, 23233.5);
});

test("Ohio bounds a disability pension remainder without changing federal income", () => {
  const s = single(50000);
  s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 25000, disabilityLine1h: 24999, disabilityPayrollExempt: true });
  for (const value of [undefined, 0, 1]) {
    a.ohRetirementIncome = value;
    const r = complete(s, data);
    assert.equal(r.income.federal.adjustedGrossIncome, 75000);
    assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 50001);
    assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), golden.bounds.remainder);
  }
  delete a.ohRetirementIncome;
  // Even a one-dollar exemption can cross the state zero band.
  a.grossAnnualWages = 28450;
  missing(s, "ohRetirementIncome");
  a.grossAnnualWages = 50000;
  a.disabilityLine1h = 24499;
  missing(s, "ohRetirementIncome");
});

test("Ohio prices all whole-dollar allocations of a single medical dollar at the tax cliff", () => {
  const s = single(28452);
  s.household.annualUnreimbursedMedical = 1;
  for (const line of [undefined, 1, 2, 3, 4]) {
    s.filingUnit.ohMedicalPremiums =
      line === undefined
        ? undefined
        : {
            withoutMedicareOrEmployerPlan: Number(line === 1),
            federalEligibleLine1: Number(line === 1),
            longTermCare: Number(line === 2),
            federalEligibleLongTermCare: Number(line === 2),
            includedInOtherMedical: Number(line < 3),
            line3IncludedInOtherMedical: Number(line === 3),
          };
    const r = complete(s, data);
    assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), golden.bounds.cliff);
  }
  delete s.filingUnit.ohMedicalPremiums;
  s.filingUnit.adults[0].grossAnnualWages--;
  missing(s, "ohMedicalPremiums");
});

test("Filed line 1h precedes a stale ordinary pension on either spouse", () => {
  for (const recipient of [0, 1]) {
    const s = household(home, { status: "married-filing-jointly", wages: [50000, 0] });
    const q = quantities(s, data);
    assert.equal(q.workers.status, "complete");
    const r = complete(s, data);
    for (const [i, adult] of s.filingUnit.adults.entries())
      Object.assign(adult, {
        annualQualifyingPension: 25000,
        disabilityLine1h: i === recipient ? 25000 : 0,
        ohRetirementIncome: 0,
      });
    const lines = {
      ...r.income.federal,
      adjustedGrossIncome: 75000,
      additionalLines: { federalIncomeWages: 50000, earnedIncome: 75000 },
    };
    const context: StateBaseInput = {
      filingUnit: s.filingUnit,
      workers: q.workers.value,
      quantities: q,
      jurisdictionInputs: r.bar.inputs,
      data: ohio,
      elections: r.income.elections,
      pass: "final",
      federalTaxSubtraction: 0,
      federal: { pass: "final", lines },
    };
    const result: ReturnType<typeof calculateStateBase> = calculateStateBase(context, { federalData: year.federal });
    assert.equal(result.status, "complete");
    assert.equal(result.value[0].taxableIncome, 45700);
  }
});

test("Ohio combines unsplit birthday pay with unanswered disability payroll treatment", () => {
  const s = single(500, 18);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 100, disabilityLine1h: 100, ohRetirementIncome: 0 });
  missing(s, "ohAdultMunicipalWages");
  a.disabilityPayrollExempt = true;
  assert.equal(complete(s, data).bar.tax.eligibleForRanking, true);
  delete a.disabilityPayrollExempt;
  a.ohAdultMunicipalWages = 0;
  assert.equal(complete(s, data).bar.tax.eligibleForRanking, true);
});
