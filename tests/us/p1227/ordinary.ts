import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";

// Seeded independently of the list of states so each home sees the same people.
export function* ordinaryHomes(count: number) {
  let seed = 1233;
  const rand = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  for (let i = 0; i < count; i++) {
    const s = defaultUsScenario();
    const u = s.filingUnit;
    const joint = rand(2);
    const children = rand(4);
    const income = i === 0 ? 0 : i === 1 ? 250000 : rand(i % 2 ? 250001 : 60001);
    s.tenure = i % 3 ? "renter" : "owner";
    if (s.tenure === "renter") {
      if (i % 3 === 2) s.housingSubsidyStatus = "subsidized";
      if (rand(4)) s.household.monthlyQualifyingRent = 300 + rand(2801);
    } else if (rand(2)) {
      s.household.homeValue = 75000 + rand(425001);
      if (rand(2)) s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: rand(8001) };
    }
    const first = joint ? rand(income + 1) : income;
    u.filingStatus = joint ? "married-filing-jointly" : children ? "head-of-household" : "single";
    u.adults = (joint ? [first, income - first] : [income]).map((amount, k) => {
      const age = 18 + rand(73);
      const gross = age >= 62 || !rand(5) ? rand(Math.min(40000, amount) + 1) : 0;
      const pension = age >= 55 || !rand(4) ? rand(amount - gross + 1) : 0;
      const a: UsScenario["filingUnit"]["adults"][number] = {
        ...u.adults[0],
        id: `adult-${k + 1}`,
        age,
        grossAnnualWages: amount - gross - pension,
        annualQualifyingPension: pension,
      };
      if (gross) {
        if (rand(2)) a.unfiledSocialSecurity = { gross };
        else a.socialSecurityBenefits = { gross, taxable: rand(2) ? 0 : Math.floor(gross / 2) };
      }
      return a;
    });
    u.dependents = Array.from({ length: children }, (_, k) => ({
      id: `child-${k + 1}`,
      age: rand(Math.min(17, ...u.adults.map(a => a.age - 17))),
      eligibleSsn: true,
      monthsInHome: 12,
      relationship: "child",
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
    }));
    yield s;
  }
}
