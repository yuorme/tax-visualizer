import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const mn = golden["US-MN"],
  wi = golden["US-WI"];
type Home = keyof typeof golden;
function gap(s: UsScenario, path: string) {
  const r = calculateHousehold(s, data(s)).results[0];
  assert.equal(r.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(r.incomeTax), new RegExp(path));
}
function wages(home: Home, amount: number, age = 65, second?: number) {
  return household(home, {
    wages: second === undefined ? [amount] : [amount, second],
    adultAge: age,
    status: second === undefined ? "single" : "married-filing-jointly",
    entries: { monthlyQualifyingRent: 0 },
  });
}
for (const code of ["US-MN", "US-WI"] as const) {
  const g = golden[code];
  for (const [name, amounts] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(profile, tenure, code));
        assert.equal(r.income.stateTaxes[0].netIncomeTax, amounts[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), amounts[tenure][1].toFixed(2));
        assert.equal(r.tax("property"), tenure === "renter" ? 0 : code === "US-MN" ? mn.m1pr[2] : 3000);
        if (code === "US-MN" && tenure === "renter")
          assert.equal(
            r.credit("mn-renter-credit"),
            [mn.rent[0], mn.rent[1], 0, mn.rent[2]][Object.keys(g.launch).indexOf(name)],
          );
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = wages(code, 50000, 64);
    const a = s.filingUnit.adults[0];
    const amount = () => (code === "US-MN" ? base(s).deduction : base(s).exemptions);
    assert.equal(amount(), code === "US-MN" ? 15300 : 700);
    a.legallyBlind = true;
    if (code === "US-WI") a.wiBlindTransport = 0;
    assert.equal(result(s).bar.tax.netYearlyTax, g.blind);
    a.januaryFirstBirthday = true;
    assert.equal(amount(), code === "US-MN" ? 19300 : 950);
    a.age = 65;
    a.januaryFirstBirthday = false;
    assert.equal(amount(), code === "US-MN" ? 19300 : 950);
    a.legallyBlind = false;
    assert.equal(amount(), code === "US-MN" ? 17300 : 950);
    const j = wages(code, 60000, 65, 20000);
    for (const adult of j.filingUnit.adults) Object.assign(adult, { legallyBlind: true, wiBlindTransport: 0 });
    assert.equal(code === "US-MN" ? base(j).deduction : base(j).exemptions, code === "US-MN" ? 37000 : 1900);
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, ...(code === "US-WI" && { wiPropertyTaxPaid: 2000 }) },
    });
    Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let n = 0; n < 2; n++) {
      const r = result(s);
      assert.equal(r.income.elections.federal, "itemized-income-tax");
      assert.equal(r.income.elections.state, code === "US-MN" ? "itemized" : "standard");
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, r.bar.tax.netYearlyTax],
        g.itemized,
      );
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    const s = wages(code, 50000);
    s.filingUnit.adults[0].claimableAsDependent = true;
    gap(s, "claimableAsDependent|dependent");
  });
  test(`${code} saved claims and owner overrides`, () => {
    const s = household(code, { wages: [60000], adultAge: 70, tenure: "owner" });
    gap(s, "annualPropertyBill");
    s.seniorResidence = "launch-2026";
    s.household.homeValue = 100000;
    gap(s, "annualPropertyBill");
    const o = s.homeOverrides;
    assert.ok(o);
    o.annualPropertyBill = 3000;
    o.propertyReliefAlreadyIncluded = false;
    gap(s, "annualPropertyBill");
    o.propertyReliefAlreadyIncluded = true;
    if (code === "US-WI") {
      o.wiPropertyTaxPaid = 3000;
      assert.equal(result(s).credit("wi-school-property-credit"), wi.school[2]);
    }
    assert.equal(result(s).tax("property"), 3000);
    o.annualPropertyBill = 0;
    o.propertyReliefAlreadyIncluded = false;
    assert.equal(result(s).tax("property"), 0);
    delete s.seniorResidence;
    delete s.homeOverrides;
    s.tenure = "renter";
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} pension bounds and classes`, () => {
    const s = wages(code, 80000);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, 80100);
    a.annualQualifyingPension = 20000;
    gap(s, "annualQualifyingPension");
    const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(
      f => f.id === (code === "US-MN" ? "mnPension-1" : "wiPension-1"),
    );
    assert.ok(field?.set);
    for (const type of ["ordinary", "military", "railroad", "public"]) {
      field.set(type);
      assert.equal(
        base(parseScenario(s)).subtractions,
        type === "ordinary" ? 0 : type === "public" && code === "US-MN" ? 4155 : 20000,
      );
    }
  });
}

test("MN deduction limits and AMT", () => {
  assert.equal(base(wages("US-MN", 1107751)).deduction, mn.amt[0]);
  assert.equal(base(wages("US-MN", 244500)).deduction, 17297);
  const s = wages("US-MN", 12200);
  assert.equal(result(s).line("mn-minimum-tax-income"), mn.amt[1]);
  s.filingUnit.adults[0].grossAnnualWages = 125000;
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 5000, mnPension: "military" });
  s.household.annualCharitableGifts = 40000;
  assert.equal(result(s).income.elections.state, "itemized");
  assert.equal(result(s).line("mn-minimum-tax-income"), 86300);
});
test("MN Social Security methods", () => {
  const s = wages("US-MN", 0);
  const a = s.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 12000, taxable: 10005, nontaxable: 1995 };
  assert.deepEqual(
    [86410, 86411, 90410, 90411, 126410].map(agi => {
      a.grossAnnualWages = agi - 10005;
      return base(s).returnLines.mnRetirement;
    }),
    mn.social,
  );
  a.grossAnnualWages = 26410;
  a.socialSecurityBenefits = { gross: 120000, taxable: 100000, nontaxable: 20000 };
  assert.equal(base(s).returnLines.mnRetirement, 1128);
  delete a.socialSecurityBenefits.nontaxable;
  gap(s, "nontaxable");
  a.socialSecurityBenefits = { gross: 12000, taxable: 10005, nontaxable: 1995 };
  a.railroadEquivalentBenefits = { gross: 6000, taxable: 5000, nontaxable: 1000 };
  a.grossAnnualWages = 120000;
  assert.equal(base(s).returnLines.mnRetirement, 5000);
  a.grossAnnualWages = 40000;
  assert.equal(base(s).returnLines.mnRetirement, 15005);
});
test("MN elderly and disability limits", () => {
  const elderly = (s: UsScenario) => base(s).returnLines.mnElderly;
  assert.deepEqual(
    [14500, 14501, 33698, 33700].map(w => elderly(wages("US-MN", w))),
    mn.elderly,
  );
  const s = wages("US-MN", 20000, 64);
  const a = s.filingUnit.adults[0];
  assert.equal(elderly(s), 0);
  a.mnDisabilityIncome = 20001;
  gap(s, "mnDisabilityIncome");
  a.mnDisabilityIncome = 5000;
  assert.equal(elderly(s), 2250);
  a.januaryFirstBirthday = true;
  assert.equal(elderly(s), 6850);
  a.socialSecurityBenefits = { gross: 6850, taxable: 0, nontaxable: 6850 };
  assert.equal(elderly(s), 0);
  delete a.socialSecurityBenefits;
  a.railroadEquivalentBenefits = { gross: 3000, taxable: 1000, nontaxable: 2000 };
  assert.equal(elderly(s), 3850);
  const j = wages("US-MN", 38500, 65, 0);
  assert.equal(elderly(j), 1750);
  j.filingUnit.adults[0].age = 64;
  assert.equal(elderly(j), 0);
  j.filingUnit.adults.reverse();
  assert.equal(elderly(j), 0);
  j.filingUnit.adults[1].age = 65;
  j.filingUnit.adults[1].grossAnnualWages = 42000;
  assert.equal(elderly(j), 0);
});
test("MN public phaseout and marriage", () => {
  const s = wages("US-MN", 0);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 20000;
  a.mnPension = "public";
  assert.deepEqual(
    [86410, 86411, 88410, 88411, 106410].map(agi => {
      a.grossAnnualWages = agi - 20000;
      return base(s).returnLines.mnRetirement;
    }),
    mn.public,
  );
  const j = wages("US-MN", 51000, 65, 0);
  const spouse = j.filingUnit.adults[1];
  spouse.annualQualifyingPension = 31000;
  spouse.mnPension = "ordinary";
  assert.equal(result(j).credit("mn-marriage"), 0);
  j.filingUnit.adults[0].grossAnnualWages = 51800;
  assert.equal(result(j).credit("mn-marriage"), 12);
  spouse.mnPension = "railroad";
  assert.equal(result(j).credit("mn-marriage"), 0);
  spouse.mnPension = "public";
  assert.equal(base(j).returnLines.mnRetirement, 27690);
  spouse.mnPension = "ordinary";
  spouse.annualQualifyingPension = 30000;
  j.filingUnit.adults[0].grossAnnualWages = 55000;
  spouse.socialSecurityBenefits = { gross: 2000, taxable: 0, nontaxable: 2000 };
  j.filingUnit.adults[0].socialSecurityBenefits = { gross: 6000, taxable: 4000, nontaxable: 2000 };
  assert.equal(result(j).credit("mn-marriage"), 12);
});
test("MN renter and worker eligibility", () => {
  const s = wages("US-MN", 23500, 64);
  const a = s.filingUnit.adults[0];
  s.household.monthlyQualifyingRent = 1357;
  const rent = () => result(s).credit("mn-renter-credit");
  s.filingUnit.mnRenterDisabled = false;
  assert.equal(rent(), 1951);
  a.legallyBlind = true;
  assert.equal(rent(), 2151);
  s.filingUnit.mnRenterDisabled = true;
  assert.equal(rent(), 2151);
  a.januaryFirstBirthday = true;
  assert.equal(rent(), 2151);
  s.filingUnit.dependents.push(child(0, { monthsInHome: 1 }));
  assert.equal(rent(), 2384);
  s.filingUnit.dependents = [];
  a.grossAnnualWages = 84630;
  assert.equal(rent(), 0);
  a.grossAnnualWages = 23500;
  s.household.monthlyQualifyingRent = 1000;
  assert.equal(rent(), 1519);
  s.household.monthlyQualifyingRent = 0;
  assert.equal(rent(), 0);
  const j = wages("US-MN", 10000, 65, 0);
  assert.equal(result(j).credit("mn-child-working-family"), 0);
  j.filingUnit.adults[1].age = 64;
  assert.equal(result(j).credit("mn-child-working-family"), 388);
  j.filingUnit.adults[1].januaryFirstBirthday = true;
  assert.equal(result(j).credit("mn-child-working-family"), 388);
});
test("MN M1PR claims and recoveries", () => {
  const s = household("US-MN", {
    wages: [40000],
    adultAge: 70,
    tenure: "owner",
    overrides: {
      annualPropertyBill: 4000,
      propertyReliefAlreadyIncluded: false,
      mnHomesteadRefundReceived: { priorYearHouseholdIncome: 45000 },
    },
  });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const credit = () => result(s).credit("mn-homeowner-refund");
  assert.equal(credit(), mn.m1pr[0] + mn.m1pr[1]);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(credit(), 0);
  s.homeOverrides.mnPriorYearPropertyTaxRefund = { amountReceived: 400, federallyTaxableAmount: 100 };
  assert.equal(credit(), 400);
  assert.equal(base(s).returnLines.federalAdjustedGrossIncome, 48600);
});

test("WI SB recipients and caps", () => {
  const s = wages("US-WI", 4999, 64);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 10000;
  a.wiPension = "ordinary";
  assert.equal(base(s).subtractions, 0);
  a.januaryFirstBirthday = true;
  assert.equal(base(s).subtractions, wi.pensions[0]);
  a.grossAnnualWages++;
  assert.equal(base(s).subtractions, 0);
  const j = wages("US-WI", 4999, 65, 5000);
  for (const p of j.filingUnit.adults) Object.assign(p, { annualQualifyingPension: 10000, wiPension: "ordinary" });
  assert.equal(base(j).subtractions, wi.pensions[1]);
  j.filingUnit.adults[0].grossAnnualWages++;
  assert.equal(base(j).subtractions, 0);
  const pair = wages("US-WI", 50000, 66, 0);
  const [first, second] = pair.filingUnit.adults;
  Object.assign(second, { annualQualifyingPension: 60000, wiPension: "ordinary" });
  first.age = 67;
  assert.equal(base(pair).subtractions, 0);
  first.age = 66;
  second.januaryFirstBirthday = true;
  assert.equal(base(pair).subtractions, wi.pensions[2]);
  first.age = 67;
  assert.equal(base(pair).subtractions, wi.pensions[3]);
  pair.filingUnit.adults.reverse();
  assert.equal(base(pair).subtractions, wi.pensions[3]);
  first.annualQualifyingPension = 5000;
  first.wiPension = "public";
  assert.equal(base(pair).subtractions, 53000);
  second.wiPension = "military";
  second.railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  assert.equal(base(pair).subtractions, 73500);
  assert.equal(base(pair).returnLines.wiRestrictedRetirement, 0);
});
test("WI credit election and transport", () => {
  const s = wages("US-WI", 100000, 67);
  const a = s.filingUnit.adults[0];
  s.household.monthlyQualifyingRent = 1300;
  a.wiPension = "ordinary";
  a.annualQualifyingPension = 1000;
  assert.equal(result(s).credit("wi-school-property-credit"), 300);
  a.annualQualifyingPension = 20000;
  assert.equal(base(s).subtractions, 20000);
  assert.equal(result(s).credit("wi-school-property-credit"), 0);
  a.legallyBlind = true;
  gap(s, "wiBlindTransport");
  a.wiBlindTransport = 3100;
  assert.equal(base(s).subtractions, 0);
  assert.equal(result(s).credit("wi-blind-worker-transport"), wi.transport[1]);
  a.wiBlindTransport = 1;
  a.annualQualifyingPension = 0;
  assert.equal(result(s).credit("wi-blind-worker-transport"), wi.transport[0]);
  const j = wages("US-WI", 90000, 68, 100000);
  for (const adult of j.filingUnit.adults) Object.assign(adult, { legallyBlind: true, wiBlindTransport: 4000 });
  assert.equal(result(j).credit("wi-blind-worker-transport"), wi.transport[2]);
  for (const adult of j.filingUnit.adults)
    Object.assign(adult, { wiBlindTransport: 0, annualQualifyingPension: 30000, wiPension: "ordinary" });
  j.household.annualCharitableGifts = 30000;
  assert.equal(base(j).subtractions, 48000);
  assert.equal(result(j).credit("wi-married-couple-credit"), 0);
  assert.equal(result(j).credit("wi-itemized-credit"), 0);
  const low = wages("US-WI", 0, 70);
  low.household.monthlyQualifyingRent = 1300;
  Object.assign(low.filingUnit.adults[0], { annualQualifyingPension: 16000, wiPension: "ordinary" });
  gap(low, "wiAdditionalHomesteadIncome");
  low.filingUnit.wiAdditionalHomesteadIncome = 0;
  assert.ok(result(low).credit("wi-homestead") > 0);
  assert.equal(base(low).returnLines.wiRestrictedRetirement, 0);
});
test("WI homestead income and payments", () => {
  const s = wages("US-WI", 0, 61);
  const a = s.filingUnit.adults[0];
  s.household.monthlyQualifyingRent = 500;
  const h = () => result(s).credit("wi-homestead");
  gap(s, "wiHomesteadDisabled");
  s.filingUnit.wiHomesteadDisabled = false;
  assert.equal(h(), 0);
  delete s.filingUnit.wiHomesteadDisabled;
  a.legallyBlind = true;
  gap(s, "wiHomesteadDisabled");
  a.legallyBlind = false;
  s.filingUnit.wiRentIncludesHeat = true;
  s.filingUnit.wiAdditionalHomesteadIncome = 0;
  s.filingUnit.wiHomesteadDisabled = true;
  assert.equal(h(), wi.homestead[1]);
  s.filingUnit.wiHomesteadDisabled = false;
  a.januaryFirstBirthday = true;
  assert.equal(h(), wi.homestead[1]);
  a.age = 65;
  delete s.filingUnit.wiRentIncludesHeat;
  gap(s, "wiRentIncludesHeat");
  s.filingUnit.wiRentIncludesHeat = false;
  assert.equal(h(), wi.homestead[0]);
  s.filingUnit.wiRentIncludesHeat = true;
  s.household.monthlyQualifyingRent = 250;
  assert.equal(h(), wi.homestead[2]);
  a.socialSecurityBenefits = { gross: 24680, taxable: 0, nontaxable: 24680 };
  assert.equal(h(), 0);
  a.socialSecurityBenefits.gross = 7000;
  a.socialSecurityBenefits.nontaxable = 7000;
  const without = h();
  a.grossAnnualWages = 3000;
  a.annualHealthPremium = 3000;
  a.healthPremiumTreatment = "after-tax";
  assert.equal(h(), without);
  a.annualHealthPremium = 0;
  a.traditional401kAnnual = 1000;
  assert.ok(h() < without);
  a.grossAnnualWages = 60000;
  s.household.monthlyQualifyingRent = 500;
  assert.equal(result(s).credit("wi-school-property-credit"), wi.school[0]);
  s.filingUnit.wiRentIncludesHeat = false;
  assert.equal(result(s).credit("wi-school-property-credit"), wi.school[1]);
  s.tenure = "owner";
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 1460;
  s.homeOverrides.wiPropertyTaxPaid = 1460;
  delete a.socialSecurityBenefits;
  a.grossAnnualWages = 0;
  a.traditional401kAnnual = 0;
  assert.equal(h(), wi.homestead[0]);
  s.homeOverrides.annualPropertyBill = 0;
  assert.equal(h(), 0);
});
