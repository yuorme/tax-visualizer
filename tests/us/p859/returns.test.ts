import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { ctRelief } from "../../../src/us/engine/state/northeast.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete as covered, input } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const cents = (amount: number | null) => Number(amount?.toFixed(2));
function gap(s: UsScenario, path: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), path);
}
const ct = golden["US-CT"],
  ri = golden["US-RI"];
const noRent = { monthlyQualifyingRent: 0 };
const joint = "married-filing-jointly";
const view = viewSchema.parse({});
const retirement = (s: UsScenario, id: string) => fieldsFor("Retirement", s, view).find(f => f.id === id);
function filed(s: UsScenario, income: number) {
  const fixture = input(
    {
      id: "retirement",
      jurisdiction: s.home,
      income,
      wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
      status: s.filingUnit.filingStatus,
      expected: {},
      tax: 0,
      net: 0,
      tenure: s.tenure,
      homeValue: s.household.homeValue,
      ownerTax: s.homeOverrides?.annualPropertyBill,
    },
    year,
  );
  assert.equal(fixture.federal.pass, "final");
  return {
    ...fixture,
    federal: fixture.federal,
    filingUnit: s.filingUnit,
    elections: { ...fixture.elections, state: s.home === "US-CT" ? ("no-deduction" as const) : ("standard" as const) },
    pass: "final" as const,
    federalTaxSubtraction: 0,
  };
}
for (const code of ["US-CT", "US-RI"] as const) {
  const g = golden[code];
  const key = code === "US-CT" ? "ctPension" : "riPension";
  for (const [name, expected] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const s = profileScenario(profile, tenure, code);
        for (let n = 0; n < s.filingUnit.adults.length; n++) {
          const r = result(s);
          assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, expected[0]);
          assert.equal(
            r.income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
            expected[tenure === "owner" ? 1 : 2],
          );
          assert.equal(cents(r.bar.tax.netYearlyTax), expected[tenure === "owner" ? 3 : 4]);
          assert.equal(
            r.tax("property"),
            tenure === "owner" ? (code === "US-CT" && name.startsWith("mfj") ? 4000 : g.bill) : 0,
          );
          assert.equal(r.income.elections.federal, "standard");
          s.filingUnit.adults.reverse();
        }
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = household(code, { wages: [50000], adultAge: 64, entries: noRent });
    const a = s.filingUnit.adults[0];
    s.filingUnit.ctRenterGrant = 0;
    const taxable = code === "US-CT" ? 50000 : 33550;
    assert.equal(base(s).taxableIncome, taxable);
    a.legallyBlind = true;
    assert.equal(cents(result(s).bar.tax.netYearlyTax), g.blind);
    a.januaryFirstBirthday = true;
    assert.equal(base(s).taxableIncome, taxable);
    a.januaryFirstBirthday = false;
    a.age = 65;
    for (const blind of [true, false]) {
      a.legallyBlind = blind;
      assert.equal(base(s).taxableIncome, taxable);
    }
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      status: joint,
      wages: [90000, 0],
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    const [earner, b] = s.filingUnit.adults;
    Object.assign(b, { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let n = 0; n < 2; n++) {
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, code === "US-CT" ? "no-deduction" : "standard");
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, cents(r.bar.tax.netYearlyTax)],
        g.itemized,
      );
      b.age = 65;
      assert.equal(base(s).taxableIncome, code === "US-CT" ? 90000 : 57100);
      earner.age = 67;
      assert.equal(base(s).taxableIncome, code === "US-CT" ? 90000 : 57100);
      earner.age = 40;
      b.age = 64;
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    for (const i of [0, 1]) {
      const s = household(code, { status: joint, wages: [80000, 0], adultAge: 68 });
      s.filingUnit.adults[i].claimableAsDependent = true;
      gap(s, /dependent/i);
    }
  });
  test(`${code} saved claims and owner overrides`, () => {
    const s = household(code, { wages: [80000], adultAge: 70, tenure: "owner" });
    gap(parseScenario(s), /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    assert.equal(result(s).tax("property"), g.bill);
    const moved = { ...s, home: "US-TX" as const, homeOverrides: undefined };
    const away = calculateHousehold(moved, {
      ...year,
      jurisdictions: [...data(s).jurisdictions, ...data(moved).jurisdictions],
    }).results[0];
    assert.equal(away.tax.lines.find(l => l.id === "property")?.amount, g.bill);
    s.household.homeValue = 120000;
    gap(s, /annualPropertyBill/);
    const bill: NonNullable<UsScenario["homeOverrides"]> = { home: code, year: 2026, annualPropertyBill: 600 };
    s.homeOverrides = bill;
    assert.equal(result(s).tax("property"), 600);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 600);
    bill.propertyReliefAlreadyIncluded = false;
    gap(s, /annualPropertyBill/);
    for (const amount of [0, 15, 16]) {
      bill.annualPropertyBill = amount;
      if (amount === 16) gap(s, /annualPropertyBill/);
      else assert.equal(result(s).tax("property"), amount);
    }
    delete s.seniorResidence;
    delete s.homeOverrides;
    Object.assign(s.filingUnit.adults[0], { age: 40, legallyBlind: true });
    gap(s, /annualPropertyBill/);
    s.tenure = "renter";
    s.filingUnit.ctRenterGrant = 0;
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} pension bounds`, () => {
    const s = household(code, { wages: [80000], adultAge: 68 });
    const a = s.filingUnit.adults[0];
    s.filingUnit.ctRenterGrant = 0;
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, code === "US-CT" ? 80045 : 80000);
    a.annualQualifyingPension = 45000;
    gap(parseScenario(s), new RegExp(key));
    s.seniorResidence = "launch-2026";
    assert.equal(base(s).adjustedGrossIncome, 125000);
    a[key] = "railroad";
    assert.equal(base(s).adjustedGrossIncome, 80000);
    a[key] = "unclassified";
    gap(s, new RegExp(key));
    delete s.seniorResidence;
    delete a[key];
    a.annualQualifyingPension = 100;
    a.grossAnnualWages = 120000;
    s.tenure = "owner";
    s.homeOverrides = { home: code, year: 2026, annualPropertyBill: 15, propertyReliefAlreadyIncluded: false };
    gap(s, /annualPropertyBill/);
  });
  test(`${code} filed retirement`, () => {
    const s = household(code, { wages: [80000], adultAge: 70 });
    const a = s.filingUnit.adults[0];
    s.filingUnit.ctRenterGrant = 0;
    a.annualQualifyingPension = 1;
    assert.equal(covered(calculateStateBase(filed(s, 80001)))[0].adjustedGrossIncome, 80000);
    a.annualQualifyingPension = 30000;
    assert.equal(calculateStateBase(filed(s, 110000)).status, "incomplete");
    assert.equal(stateBaseCandidates(filed(s, 110000)).status, "incomplete");
    a[key] = "military";
    assert.equal(covered(calculateStateBase(filed(s, 110000)))[0].adjustedGrossIncome, 80000);
  });
  test(`${code} retirement editor`, () => {
    const s = household(code, { wages: [80000], adultAge: 59 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 25000;
    const field = retirement(s, `${key}-1`);
    assert.ok(field?.set);
    field.set("ordinary");
    assert.equal(parseScenario(s).filingUnit.adults[0][key], "ordinary");
    retirement(s, "annualQualifyingPension-1")?.set?.("50000");
    field.set("military");
    assert.equal(a[key], undefined);

    retirement(s, `${key}-1`)?.set?.("military");
    retirement(s, "annualQualifyingPension-1")?.set?.("");
    assert.equal(a[key], undefined);
  });
}

function subtraction(s: UsScenario, agi: number) {
  return covered(calculateStateBase(filed(s, agi)))[0].subtractions;
}

test("CT pension bands and special pay", () => {
  for (const status of ["single", "head-of-household", joint] as const) {
    const s = household("US-CT", {
      wages: status === joint ? [50000, 0] : [50000],
      status,
      dependents: status === "head-of-household" ? [child(8)] : [],
    });
    const a = s.filingUnit.adults.at(-1);
    assert.ok(a);
    a.annualQualifyingPension = 20000;
    for (const kind of ["ordinary", "ira"] as const) {
      a.ctPension = kind;
      const limits =
        status === joint
          ? [100000, 105000, 110000, 115000, 120000, 125000, 130000, 140000, 150000]
          : [75000, 77500, 80000, 82500, 85000, 87500, 90000, 95000, 100000];
      for (const [i, limit] of limits.entries()) {
        assert.equal(subtraction(s, limit - 1), ct.pension[i]);
        assert.equal(subtraction(s, limit), ct.pension[i + 1]);
      }
    }
    a.ctPension = "teacher";
    assert.equal(subtraction(s, 70000), 20000);
    assert.equal(subtraction(s, 150000), 10000);
    a.ctPension = "taxable";
    assert.equal(subtraction(s, 70000), 0);
    a.ctPension = "military";
    assert.equal(subtraction(s, 150000), 20000);
    a.ctPension = "ordinary";
    a.annualQualifyingPension = 20;
    assert.equal(subtraction(s, status === joint ? 140000 : 95000), 1);
  }
});

test("CT line 41 and railroad", () => {
  for (const status of ["single", "head-of-household", joint] as const) {
    const s = household("US-CT", {
      wages: status === joint ? [60000, 0] : [60000],
      status,
      dependents: status === "head-of-household" ? [child(7)] : [],
    });
    s.filingUnit.ctRenterGrant = 0;
    const a = s.filingUnit.adults.at(-1);
    assert.ok(a);
    const cutoff = status === "single" ? 75000 : 100000;
    a.socialSecurityBenefits = { gross: 24000, taxable: 20400, nontaxable: 3600 };
    assert.equal(subtraction(s, cutoff - 1), ct.social[0]);
    assert.equal(subtraction(s, cutoff), ct.social[1]);
    a.socialSecurityBenefits = { gross: 24002, taxable: 20400, nontaxable: 3602 };
    assert.equal(subtraction(s, cutoff), 14399);
    a.socialSecurityBenefits = { gross: 24000, taxable: 17000, nontaxable: 3000 };
    assert.equal(subtraction(s, cutoff), 12000);
    delete a.socialSecurityBenefits.nontaxable;
    assert.equal(calculateStateBase(filed(s, cutoff)).status, "incomplete");
    a.socialSecurityBenefits = { gross: 24000, taxable: 2000, nontaxable: 22000 };
    assert.equal(subtraction(s, cutoff), 0);
    a.socialSecurityBenefits = { gross: 20000, taxable: 15000, nontaxable: 5000 };
    a.railroadEquivalentBenefits = { gross: 10000, taxable: 5000, nontaxable: 5000 };
    assert.equal(calculateStateBase(filed(s, cutoff)).status, "incomplete");
    s.filingUnit.ctRailroadRemainder = 2500;
    assert.equal(subtraction(s, cutoff), ct.social[2]);
    delete a.socialSecurityBenefits;
    a.railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    assert.equal(subtraction(s, cutoff), ct.social[3]);
  }
  const s = household("US-CT", { wages: [35000] });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 60000, taxable: 40000, nontaxable: 20000 };
  assert.equal(subtraction(s, 75000), 30000);
});

test("CT Schedule 3 and prior relief", () => {
  const s = household("US-CT", { wages: [49500], adultAge: 64, overrides: { ctVehiclePropertyTaxPaid: [350] } });
  s.filingUnit.ctRenterGrant = 0;
  const a = s.filingUnit.adults[0];
  for (const age of [64, 65]) {
    a.age = age;
    for (const [i, w] of [49500, 49501, 109500, 109501].entries()) {
      a.grossAnnualWages = w;
      assert.equal(result(s).credit("ct-property-tax-credit"), ct.property[i]);
    }
  }
  delete s.homeOverrides;
  delete s.filingUnit.ctRenterGrant;
  gap(parseScenario(s), /ctRenterGrant/);
  s.seniorResidence = "launch-2026";
  const grant = () => result(s).credit("ct-senior-disabled-renter");
  assert.equal(grant(), 0);
  a.age = 66;
  assert.equal(grant(), 500);
  s.filingUnit.ctRenterGrant = 175;
  assert.equal(grant(), 175);
  s.tenure = "owner";
  assert.equal(grant(), 0);
  assert.equal(result(s).credit("ct-property-tax-credit"), 0);
  a.grossAnnualWages = 49500;
  assert.equal(result(s).credit("ct-property-tax-credit"), 300);
  const housing = data(s).jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const [owner, renter] = ["ct-senior-disabled-homeowner", "ct-senior-disabled-renter"].map(id => {
    const program = housing.programs.find(p => p.id === id);
    assert.ok(program);
    return program.params;
  });
  for (const [income, credit, rebate] of [
    [23300, 1000, 700],
    [23301, 750, 500],
    [31201, 500, 250],
    [38801, 250, 150],
    [46301, 0, 0],
  ]) {
    assert.equal(ctRelief(owner, s.filingUnit, income, 5000), credit);
    assert.equal(ctRelief(renter, s.filingUnit, income), rebate);
  }
  assert.equal(ctRelief(owner, s.filingUnit, 30000, 1500), 450);
  assert.equal(ctRelief(owner, s.filingUnit, 30000, 500), 250);
});

test("RI Schedule M recipients and limits", () => {
  const s = household("US-RI", { wages: [30000, 0], status: joint, adultAge: 66 });
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { riPension: "ordinary", annualQualifyingPension: 56000 });
  Object.assign(b, { riPension: "ordinary", annualQualifyingPension: 12000 });
  assert.equal(subtraction(s, 98000), ri.pension[0]);
  a.januaryFirstBirthday = true;
  assert.equal(subtraction(s, 98000), ri.pension[1]);
  b.age = 67;
  assert.equal(subtraction(s, 138100), ri.pension[2]);
  assert.equal(subtraction(s, 138101), 0);
  a.riPension = "ira";
  assert.equal(subtraction(s, 98000), ri.pension[3]);
  a.riPension = "military";
  b.riPension = "railroad";
  assert.equal(subtraction(s, 150000), ri.pension[4]);
  delete a.annualQualifyingPension;
  delete b.annualQualifyingPension;
  a.socialSecurityBenefits = { gross: 24000, taxable: 5000, nontaxable: 19000 };
  b.socialSecurityBenefits = { gross: 16000, taxable: 6100, nontaxable: 9900 };
  b.age = 66;
  assert.equal(subtraction(s, 138099), ri.social[0]);
  b.age = 67;
  assert.equal(subtraction(s, 138099), ri.social[1]);
  assert.equal(subtraction(s, 138100), ri.social[2]);
  b.age = 66;
  a.socialSecurityBenefits = { gross: 20000, taxable: 9000, nontaxable: 11000 };
  b.socialSecurityBenefits = { gross: 10000, taxable: 6000, nontaxable: 4000 };
  assert.equal(subtraction(s, 75000), 10001);
  delete b.socialSecurityBenefits.nontaxable;
  assert.equal(calculateStateBase(filed(s, 75000)).status, "incomplete");
  delete b.socialSecurityBenefits;
  b.railroadEquivalentBenefits = { gross: 10000, taxable: 6000, nontaxable: 4000 };
  assert.equal(subtraction(s, 138100), 6000);
  assert.equal(subtraction(s, 75000), 15000);
  const single = household("US-RI", { wages: [70000], adultAge: 67 });
  Object.assign(single.filingUnit.adults[0], {
    riPension: "ordinary",
    annualQualifyingPension: 20000,
    socialSecurityBenefits: { gross: 20000, taxable: 10000, nontaxable: 10000 },
  });
  assert.equal(subtraction(single, 110499), 30000);
  assert.equal(subtraction(single, 110500), 20000);
  assert.equal(subtraction(single, 110501), 0);
});

test("RI 1040H eligibility and bands", () => {
  const s = household("US-RI", {
    wages: [10000],
    adultAge: 64,
    tenure: "owner",
    overrides: { annualPropertyBill: 3000 },
  });
  const a = s.filingUnit.adults[0];
  const u = s.filingUnit;
  Object.assign(u, { riPropertyClaim: "eligible", riAdditionalIncome: 0, riEligibleTax: 1000 });
  const credit = () => result(s).credit("ri-elderly-disabled-property");
  a.januaryFirstBirthday = true;
  a.legallyBlind = true;
  assert.equal(credit(), 0);
  u.riPropertyClaim = "disabled";
  assert.equal(credit(), 600);
  u.riPropertyClaim = "eligible";
  a.age = 65;
  assert.equal(credit(), 600);
  for (const [income, one, two] of ri.property) {
    a.grossAnnualWages = income;
    for (const [members, share] of [
      [1, one],
      [2, two],
    ]) {
      u.dependents = members === 1 ? [] : [child(1)];
      u.riEligibleTax = share + 100;
      assert.equal(credit(), 100);
    }
  }
  a.grossAnnualWages = 41426;
  assert.equal(credit(), 0);
  u.dependents = [];
  a.grossAnnualWages = 10000;
  u.riEligibleTax = 400;
  assert.equal(credit(), 0);
  u.riEligibleTax = 1116;
  assert.equal(credit(), 715);
  delete s.homeOverrides;
  s.tenure = "renter";
  u.riEligibleRent = 5000;
  assert.equal(credit(), 600);
  u.riEligibleRent = 0;
  assert.equal(credit(), 0);
  const couple = household("US-RI", { wages: [15000, 0], status: joint, entries: { monthlyQualifyingRent: 500 } });
  Object.assign(couple.filingUnit, { riPropertyClaim: "eligible", riAdditionalIncome: 0 });
  couple.filingUnit.adults[1].age = 65;
  for (let i = 0; i < 2; i++) {
    assert.equal(result(couple).credit("ri-elderly-disabled-property"), 450);
    couple.filingUnit.adults.reverse();
  }
});

test("RI 1040H saved claims", () => {
  const s = household("US-RI", { wages: [20000], adultAge: 65, entries: { monthlyQualifyingRent: 1000 } });
  const u = s.filingUnit;
  const credit = () => result(s).credit("ri-elderly-disabled-property");
  gap(parseScenario(s), /riPropertyClaim/);
  u.riPropertyClaim = "ineligible";
  assert.equal(credit(), 0);
  u.riPropertyClaim = "eligible";
  gap(s, /riAdditionalIncome/);
  u.riAdditionalIncome = 0;
  assert.equal(credit(), 715);
  u.riAdditionalIncome = 21426;
  assert.equal(credit(), 0);
  u.riAdditionalIncome = 0;
  const a = u.adults[0];
  a.socialSecurityBenefits = { gross: 22000, taxable: 3000, nontaxable: 19000 };
  assert.equal(credit(), 0);
  a.socialSecurityBenefits = { gross: 22000, taxable: 3000, nontaxable: 7000 };
  assert.equal(credit(), 600);
  delete a.socialSecurityBenefits.nontaxable;
  gap(s, /nontaxable/);
  a.age = 64;
  delete u.riPropertyClaim;
  gap(s, /riPropertyClaim/);
});

test("CT and RI claim editors", () => {
  for (const code of ["US-CT", "US-RI"] as const) {
    const s = household(code, { wages: [18000], adultAge: 68 });
    const field = (key: string) => {
      const entry = fieldsFor("Home", s, view).find(f => f.id === key);
      assert.ok(entry?.set);
      return entry;
    };
    if (code === "US-CT") {
      field("ctRenterGrant").set?.("400");
      assert.equal(parseScenario(s).filingUnit.ctRenterGrant, 400);
      field("ctRenterGrant").set?.("");
      assert.equal(s.filingUnit.ctRenterGrant, undefined);
    } else {
      field("riPropertyClaim").set?.("eligible");
      field("riAdditionalIncome").set?.("0");
      field("riEligibleRent").set?.("7000");
      assert.equal(result(parseScenario(s)).credit("ri-elderly-disabled-property"), 320);
      field("riPropertyClaim").set?.("");
      gap(s, /riPropertyClaim/);
    }
  }
});
