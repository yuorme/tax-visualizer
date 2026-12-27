import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { FederalElection, StateBaseInput } from "../../../src/us/contracts/stages.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import {
  calculateFederal,
  calculateFederalProvisional,
  calculateWageBases,
} from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { candidate, child, complete, near, scenario } from "../p5/helpers.ts";
import final from "./final.json" with { type: "json" };
import g from "./review.json" with { type: "json" };

let data: ReturnType<typeof productionYear>;
let options: { federalData?: typeof data.federal }[];

test.beforeEach(() => {
  data = productionYear(2026);
  options = [{}, { federalData: data.federal }];
});

const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
function renter(home: Jurisdiction = "US-TX", wages = 120000) {
  const s = scenario([wages]);
  s.home = home;
  s.tenure = "renter";
  const a = s.filingUnit.adults[0];
  const lower = wages === 82000;
  if (home === "US-WV") Object.assign(a, { wvDisabled: false, wvSurvivor: "none" });
  if (home === "US-VA") a.vaDisabilityIncome = 0;
  a.age = lower ? 63 : 62;
  a.socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: lower ? -7000 : -6000 };
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: lower ? 1000 : 1050 };
  s.household = lower
    ? { annualTaxableSpending: 10000 }
    : { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 1250, qualifyingRentMonths: 12 };
  if (!lower) s.homeOverrides = { home, year: 2026, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
  return s;
}
function run(s: UsScenario) {
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  return calculateHousehold(s, year, { salesTaxOverride: { home: s.home, year: 2026, eligibleGeneralSalesTax: 0 } });
}
function check(s: UsScenario, total: number) {
  const bar = run(s).results[0];
  const r = complete(bar.incomeTax);
  assert.equal(bar.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
  return r;
}
function federal(s: UsScenario, election: FederalElection = "standard") {
  const input = {
    scenario: s,
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, data.federal)),
    data: data.federal,
    candidate: candidate(election),
  };
  return [calculateFederal(input), calculateFederalProvisional(input)] as const;
}
function passes(s: UsScenario, election?: FederalElection) {
  const [f, p] = federal(s, election);
  return [complete(f), complete(p).linesBeforeIncomeTaxSalt];
}
for (const [key, wage] of [
  ["standard", 120000],
  ["renter", 82000],
] as const) {
  for (const [home, [state, total]] of Object.entries(g[key])) {
    test(`${home} ${wage} repayment, live and saved annual tax`, () => {
      const s = renter(home as Jurisdiction, wage);
      for (const input of [s, saved(s)]) {
        const r = check(input, total);
        assert.equal(r.federal.netIncomeTax, wage === 82000 ? 8216 : 16520);
        assert.equal(r.stateTaxes[0]?.netIncomeTax ?? 0, state);
      }
    });
  }
  for (const split of ["omitted", "mixed"]) {
    test(`both repayment facts suffice with ${split} split at ${wage}`, () => {
      const s = renter("US-TX", wage);
      const a = s.filingUnit.adults[0];
      if (split === "mixed") a.railroadEquivalentBenefits = { gross: 1000, taxable: 0 };
      else if (a.socialSecurityBenefits) delete a.socialSecurityBenefits.nontaxable;
      for (const input of [s, saved(s)]) {
        for (const result of passes(input)) assert.equal(result.netIncomeTax, wage === 82000 ? 8216 : 16520);
        check(input, g[key]["US-TX"][1]);
      }
    });
  }
}

for (const reversed of [false, true]) {
  test(`nonpositive maximum joint Box 5 rejects positive line 6b, reversed=${reversed}`, () => {
    const s = scenario([82000, 48000]);
    const [a, b] = reversed ? [s.filingUnit.adults[1], s.filingUnit.adults[0]] : s.filingUnit.adults;
    a.socialSecurityBenefits = { gross: 2000, taxable: 1000 };
    b.railroadEquivalentBenefits = { gross: 0, taxable: 0, nontaxable: -7000 };
    for (const net of [-7000, -2000]) {
      b.railroadEquivalentBenefits.nontaxable = net;
      for (const input of [s, saved(s)]) {
        for (const result of [...federal(input), run(input).results[0].incomeTax]) {
          assert.equal(result.status, "incomplete");
          assert.match(result.gaps[0].reason, /zero taxable benefits/);
        }
      }
    }
    a.socialSecurityBenefits.taxable = 0;
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 0 };
    for (const result of passes(s)) assert.equal(result.netIncomeTax, g.joint);
  });
}
test("negative tax decrease is rejected on saved and live inputs", () => {
  const s = renter();
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: -1000 };
  assert.throws(() => saved(s), /priorTaxDecrease/);
  assert.throws(() => run(s), /priorTaxDecrease/);
  for (const result of federal(s)) {
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, "filingUnit.excessBenefitRepayment.priorTaxDecrease");
  }
});
test("§68 limits the repayment along with other itemized deductions", () => {
  const s = renter("US-TX", 800000);
  s.household.annualCharitableGifts = 30000;
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
  for (const r of [...passes(s, "itemized-sales-tax"), check(saved(s), g.highIncome[1]).federal]) {
    near(r.netIncomeTax, g.highIncome[0]);
    near(r.additionalLines.section68Reduction, (31000 * 2) / 37);
  }
});
test("compare after child credits including the refundable part", () => {
  const s = scenario([55000], "head-of-household");
  s.filingUnit.dependents = [child("child")];
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 0, taxable: 0, nontaxable: -8000 };
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 7000, priorTaxDecrease: 500 };
  s.household = { annualMortgageInterest: 46000, annualTaxableSpending: 0, annualMiles: 0 };
  s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: 0 };
  for (const r of [...passes(s, "itemized-sales-tax"), complete(run(saved(s)).results[0].incomeTax).federal]) {
    assert.equal(r.netIncomeTax, g.afterCredits);
    assert.equal(r.additionalLines.claimOfRightCredit, 500);
  }
});
test("tie between standard plus credit and itemized method 1 takes the deduction", () => {
  const s = renter();
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: -22000 };
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 18000, priorTaxDecrease: 418 };
  for (const input of [s, saved(s)]) {
    const r = check(input, g.tie[1]);
    assert.equal(r.federal.netIncomeTax, g.tie[0]);
    assert.equal(r.federal.additionalLines.claimOfRightDeduction, 18000);
  }
});

function filed(s: UsScenario, preliminary: boolean, deduct: boolean): StateBaseInput {
  const { quantities, results } = run(s);
  const lines = passes(s, deduct ? "itemized-sales-tax" : "standard")[Number(preliminary)];
  const additionalLines = { ...lines.additionalLines };
  delete additionalLines.excessBenefitRepayment;
  lines.additionalLines = additionalLines;
  const column = data.jurisdictions.find(j => j.jurisdiction === s.home);
  assert.ok(column);
  const input = {
    data: column,
    filingUnit: s.filingUnit,
    workers: complete(quantities.workers),
    quantities,
    jurisdictionInputs: results[0].inputs,
    elections: candidate(deduct ? "itemized-sales-tax" : "standard").elections,
  };
  input.elections.state = "no-deduction";
  return preliminary
    ? {
        ...input,
        pass: "preliminary",
        federal: { pass: "preliminary", linesBeforeIncomeTaxSalt: lines },
        federalTaxSubtraction: 0,
      }
    : { ...input, pass: "final", federal: { pass: "final", lines }, federalTaxSubtraction: 0 };
}
for (const preliminary of [true, false]) {
  for (const deduct of [true, false]) {
    const label = `${preliminary ? "preliminary" : "final"} ${deduct ? "deduction" : "credit"}`;
    test(`Illinois Schedule M without synthetic marker, ${label}`, () => {
      const s = renter("US-IL");
      if (deduct) s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
      const input = filed(saved(s), preliminary, deduct);
      for (const opts of [{}, { federalData: data.federal }]) {
        const bases = complete(calculateStateBase(input, opts));
        assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
        const base = bases[0];
        assert.equal(base.taxableIncome, g.illinoisBase);
        const schedule = complete(calculateStateSchedule({ ...input, base }));
        const unit = { base, schedule };
        const tax = complete(
          createStateCreditCalculator({ federalData: data.federal, selectedUnits: [unit] })({ ...input, ...unit }),
        );
        assert.equal(tax.netIncomeTax, g.standard["US-IL"][0]);
      }
    });
    test(`CT-1040 CRC needs prior CT tax even without synthetic marker, ${label}`, () => {
      const s = renter("US-CT", 150000);
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 0, taxable: 0, nontaxable: -8000 };
      s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 6800, priorTaxDecrease: deduct ? 0 : 1632 };
      const input = filed(saved(s), preliminary, deduct);
      for (const opts of [{}, { federalData: data.federal }]) {
        for (const result of [
          calculateStateBase(input, opts),
          stateBaseCandidates(input, opts),
          run(s).results[0].incomeTax,
        ]) {
          assert.equal(result.status, "incomplete");
          assert.match(result.gaps[0].reason, /#866/);
        }
      }
    });
  }
}

for (const [home, [state, total]] of Object.entries(g.otherStates)) {
  test(`${home} standard repayment and eligibility for a separate state claim`, () => {
    const s = renter(home as Jurisdiction);
    s.filingUnit.adults[0].age = 55;
    s.seniorResidence = "launch-2026";
    assert.ok(s.homeOverrides);
    if (home === "US-OH") s.filingUnit.ohPriorLumpSumRetirementCredit = false;
    if (home === "US-IA") s.homeOverrides.iaRentReceipts = [];
    if (home === "US-MO") s.homeOverrides.moPtcEligible = false;
    if (home === "US-DC") delete s.homeOverrides;
    const r = check(saved(s), total);
    assert.equal(r.stateTaxes[0].netIncomeTax, state);
  });
}

test("a railroad-only repayment cannot restore previously taxed CT income", () => {
  const s = renter("US-CT");
  s.filingUnit.ctRenterGrant = 0;
  const a = s.filingUnit.adults[0];
  a.railroadEquivalentBenefits = a.socialSecurityBenefits;
  delete a.socialSecurityBenefits;
  check(saved(s), g.railroadCT);
  for (const pass of [true, false]) {
    const input = filed(s, pass, false);
    assert.equal(complete(calculateStateBase(input))[0].taxableIncome, 120000);
    assert.equal([...complete(stateBaseCandidates(input))][0].bases[0].taxableIncome, 120000);
  }
});

test("Schedule M survives the exemption cutoff and distinguishes the credit from its basis", () => {
  const s = renter("US-IL", 300000);
  for (const pass of [true, false]) {
    const input = filed(saved(s), pass, false);
    const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
    lines.additionalLines = {};
    assert.equal(complete(calculateStateBase(input))[0].taxableIncome, g.illinoisHigh);
    input.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 3000 };
    assert.equal(complete(calculateStateBase(input))[0].taxableIncome, 300000);
    delete input.filingUnit.excessBenefitRepayment;
    lines.additionalLines = { claimOfRightCredit: 1050 };
    for (const result of [calculateStateBase(input), stateBaseCandidates(input)]) {
      assert.equal(result.status, "incomplete");
      assert.match(result.gaps[0].reason, /#865/);
    }
    lines.additionalLines = { claimOfRightDeduction: 5000 };
    input.elections.federal = "itemized-sales-tax";
    assert.equal(complete(calculateStateBase(input))[0].taxableIncome, g.illinoisHigh);
  }
});

test("known combined excess also fixes the IRS spending row and Schedule R", () => {
  const s = renter("US-IN", 19000);
  delete s.household.annualTaxableSpending;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0 };
  const bar = run(s).results[0];
  assert.equal(bar.tax.lines.find(l => l.id === "sales")?.amount?.toFixed(2), g.indianaSales.toFixed(2));
  const senior = renter("US-TX", 15000);
  senior.filingUnit.adults[0].age = 65;
  senior.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 0 };
  for (const r of passes(senior, "itemized-sales-tax")) assert.equal(r.additionalLines.elderlyCredit, g.scheduleR);
});

for (const home of [
  "US-CA",
  "US-IN",
  "US-PA",
  "US-IL",
  "US-SC",
  "US-MA",
  "US-NJ",
  "US-MI",
  "US-WI",
  "US-NC",
] as const) {
  test(`${home} state tax is the same with either federal method, including filed returns`, () => {
    const s = renter(home);
    s.household.annualCharitableGifts = 30000;
    const tax = (decrease: number) => {
      s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: decrease };
      const r = complete(run(saved(s)).results[0].incomeTax);
      if (decrease) assert.equal(r.federal.additionalLines.claimOfRightCredit, decrease);
      else assert.equal(r.federal.additionalLines.claimOfRightDeduction, 5000);
      for (const pass of [true, false]) {
        const input = filed(saved(s), pass, !decrease);
        input.elections.state = r.elections.state;
        const opts = { federalData: data.federal };
        const base = complete(calculateStateBase(input, opts))[0];
        const candidates = [...complete(stateBaseCandidates(input, opts))];
        // NJ prices the renter's property deduction before the ordinary filed base.
        if (home === "US-NJ") {
          assert.equal(base.taxableIncome, 119000);
          assert.deepEqual(candidates[1].bases[0], {
            ...base,
            unitId: "state-unit:nj-property-credit",
            returnLines: { ...base.returnLines, propertyTaxDeduction: 0, propertyTaxCreditElected: 1 },
          });
        } else assert.deepEqual(candidates[0].bases[0], base);
        assert.equal(candidates[0].bases[0].taxableIncome, r.stateReturn.bases[0].taxableIncome);
      }
      return r.stateTaxes[0].netIncomeTax;
    };
    assert.equal(tax(0), tax(2000));
  });
}

test("the state starting line carries a Schedule A repayment exactly once", () => {
  for (const home of ["US-CO", "US-MT", "US-NM", "US-ND", "US-IA", "US-OK", "US-DC", "US-ME", "US-MD"] as const) {
    const s = renter(home);
    s.filingUnit.adults[0].age = 55;
    assert.ok(s.homeOverrides);
    if (home === "US-IA") s.homeOverrides.iaRentReceipts = [];
    if (home === "US-DC") delete s.homeOverrides;
    s.household.annualCharitableGifts = 30000;
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
    const r = complete(run(s).results[0].incomeTax);
    assert.equal(r.federal.additionalLines.claimOfRightDeduction, 5000, home);
    for (const pass of [true, false]) {
      const input = filed(s, pass, true);
      input.elections.state = "itemized";
      const opts = { federalData: data.federal };
      const bases = complete(calculateStateBase(input, opts));
      assert.equal(
        bases[0].taxableIncome,
        home === "US-OK" ? 84600 : home === "US-ME" ? 88442 : home === "US-MD" ? 84000 : 85600,
        home,
      );
      assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
    }
  }
});

for (const [home, [state, total]] of Object.entries(g.itemization)) {
  test(`${home} state itemization must be material to block the selected return`, () => {
    const s = renter(home as Jurisdiction);
    const a = s.filingUnit.adults[0];
    a.age = 55;
    if (home === "US-OR") s.orWbfHours = { [a.id]: "untracked-flat" };
    if (home === "US-GA") a.gaRetirementDisability = false;
    if (home === "US-DE") a.deDisabled = false;
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 3001, priorTaxDecrease: 1050 };
    for (const input of [s, saved(s)]) assert.equal(check(input, total).stateTaxes[0].netIncomeTax, state);
    const opts = { federalData: data.federal };
    for (const pass of [true, false]) {
      const input = filed(s, pass, false);
      input.elections.state = "standard";
      const bases = complete(calculateStateBase(input, opts));
      assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
    }
    s.household.annualCharitableGifts = 30000;
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
    for (const pass of [true, false]) {
      const input = filed(saved(s), pass, true);
      input.elections.state = "itemized";
      for (const result of [
        run(s).results[0].incomeTax,
        calculateStateBase(input, opts),
        stateBaseCandidates(input, opts),
      ]) {
        assert.equal(result.status, "incomplete");
        assert.match(result.gaps[0].reason, /#866/);
      }
    }
  });
}

test("Kentucky election compares the winning annual returns at $15 and $16", () => {
  const s = renter("US-KY");
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 3800, priorTaxDecrease: 1050 };
  check(saved(s), g.itemization["US-KY"][1]);
  s.filingUnit.excessBenefitRepayment.includedInPriorIncome = 3820;
  const result = run(s).results[0].incomeTax;
  assert.equal(result.status, "incomplete");
  assert.match(result.gaps[0].reason, /#866/);
});

test("filed state returns reject impossible taxable benefits even with an omitted split", () => {
  for (const pass of [true, false]) {
    const input = filed(renter("US-PA"), pass, false);
    const a = input.filingUnit.adults[0];
    a.socialSecurityBenefits = { gross: 2000, taxable: 1000 };
    a.railroadEquivalentBenefits = { gross: 0, taxable: 0, nontaxable: -7000 };
    delete input.filingUnit.excessBenefitRepayment;
    for (const r of [calculateStateBase(input), stateBaseCandidates(input)]) {
      assert.equal(r.status, "incomplete");
      assert.match(r.gaps[0].reason, /zero taxable benefits/);
    }
  }
});

test("Connecticut detects filed credit, deduction and saved facts independently", () => {
  for (const pass of [true, false]) {
    const cases: Record<string, number>[] = [{ claimOfRightCredit: 1050 }, { claimOfRightDeduction: 5000 }, {}];
    for (const evidence of cases) {
      const input = filed(renter("US-CT"), pass, "claimOfRightDeduction" in evidence);
      const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
      lines.additionalLines = evidence;
      if (Object.keys(evidence).length) delete input.filingUnit.excessBenefitRepayment;
      for (const r of [calculateStateBase(input), stateBaseCandidates(input)]) {
        assert.equal(r.status, "incomplete");
        assert.match(r.gaps[0].reason, /#866/);
      }
    }
  }
});

for (const home of ["US-AL", "US-MS", "US-HI"] as const) {
  test(`${home} filed standard is known even when household itemization is material`, () => {
    const s = renter(home);
    s.filingUnit.adults[0].age = 55;
    if (home === "US-HI") Object.assign(s.filingUnit.adults[0], { hiDisability: false, hiPresenceMonths: 12 });
    s.household.annualCharitableGifts = 30000;
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
    const opts = { federalData: data.federal };
    for (const pass of [true, false]) {
      const input = filed(s, pass, false);
      input.elections.state = "standard";
      const bases = complete(calculateStateBase(input, opts));
      assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
      input.elections.state = "itemized";
      for (const result of [
        run(saved(s)).results[0].incomeTax,
        calculateStateBase(input, opts),
        stateBaseCandidates(input, opts),
      ]) {
        assert.equal(result.status, "incomplete");
        assert.match(result.gaps[0].reason, /#866/);
      }
    }
  });
}

test("Utah and Nebraska only test a separate subtraction on the credit path", () => {
  for (const home of ["US-UT", "US-NE"] as const) {
    const s = renter(home);
    s.seniorResidence = "launch-2026";
    s.filingUnit.adults[0].age = 55;
    s.household.annualCharitableGifts = 30000;
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
    const r = complete(run(saved(s)).results[0].incomeTax);
    assert.equal(r.federal.additionalLines.claimOfRightDeduction, 5000);
    for (const pass of [true, false]) {
      const input = filed(s, pass, true);
      input.elections.state = "itemized";
      const opts = { federalData: data.federal };
      const bases = complete(calculateStateBase(input, opts));
      assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
      assert.equal(bases[0].taxableIncome, home === "US-UT" ? 120000 : 85600);
    }
  }
  const s = renter("US-UT");
  s.seniorResidence = "launch-2026";
  const a = s.filingUnit.adults[0];
  a.railroadEquivalentBenefits = a.socialSecurityBenefits;
  delete a.socialSecurityBenefits;
  check(saved(s), g.railroadUT);
});

test("Arizona add-back matters on a winning deduction and never on a filed credit", () => {
  const s = renter("US-AZ");
  s.household.annualCharitableGifts = 30000;
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 0 };
  for (const pass of [true, false]) {
    const input = filed(s, pass, true);
    input.elections.state = "itemized";
    const opts = { federalData: data.federal };
    for (const r of [run(s).results[0].incomeTax, calculateStateBase(input, opts), stateBaseCandidates(input, opts)]) {
      assert.equal(r.status, "incomplete");
      assert.match(r.gaps[0].reason, /#866/);
    }
    const credit = filed(renter("US-AZ"), pass, false);
    credit.elections.state = "standard";
    assert.equal(complete(calculateStateBase(credit, opts))[0].taxableIncome, 103900);
    assert.equal([...complete(stateBaseCandidates(credit, opts))][0].bases[0].taxableIncome, 103900);
  }
});

// Final review. Exercise saved scenarios and filed returns with and without the federal worksheet.
function filedCredits(input: StateBaseInput) {
  const bases = complete(calculateStateBase(input));
  assert.deepEqual([...complete(stateBaseCandidates(input))][0].bases, bases);
  const base = bases[0];
  const schedule = complete(calculateStateSchedule({ ...input, base }));
  const unit = { base, schedule };
  return createStateCreditCalculator({ federalData: data.federal, selectedUnits: [unit] })({ ...input, ...unit });
}

function senior(home: "US-NE" | "US-WI", wages: number) {
  const s = renter(home, wages);
  s.seniorResidence = "launch-2026";
  s.filingUnit.adults[0].age = 67;
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 800 };
  return s;
}

for (const [repayment, credit, total] of final.wi) {
  test(`WI prior Schedule H receipts repaid ${repayment}, live and saved`, () => {
    const s = senior("US-WI", 18000);
    s.filingUnit.wiPriorHomesteadRepayment = repayment;
    for (const input of [s, saved(s)]) assert.equal(check(input, total).stateTaxes[0].netIncomeTax, -credit);
  });
}
test("WI compares unknown prior Schedule H receipts even under launch assumptions", () => {
  const s = senior("US-WI", 18000);
  for (const input of [s, saved(s)]) {
    const bar = run(input).results[0];
    assert.equal(bar.tax.netYearlyTax, null);
    assert.ok(bar.tax.gaps.some(g => g.reason.includes("#866")));
  }
});
test("WI bounds Schedule H by actual repayments, even below the federal threshold", () => {
  const s = senior("US-WI", 18000);
  delete s.filingUnit.excessBenefitRepayment;
  const a = s.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 869.5 };
  check(saved(s), final.wiSmall[0]);
  a.socialSecurityBenefits.nontaxable = 869.49;
  assert.equal(run(s).results[0].tax.netYearlyTax, null);
  s.filingUnit.wiPriorHomesteadRepayment = 130.52;
  const invalid = run(saved(s)).results[0].incomeTax;
  assert.equal(invalid.status, "incomplete");
  assert.match(invalid.gaps[0].reason, /cannot exceed/);
  s.filingUnit.wiPriorHomesteadRepayment = 130.51;
  check(saved(s), final.wiSmall[1]);
});
test("WI an omitted split can conceal a prior claim even above the Schedule H ceiling", () => {
  const s = senior("US-WI", 30000);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0 };
  const bar = run(saved(s)).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.ok(bar.tax.gaps.some(g => g.reason.includes("#866")));
});
for (const [wages, , tax, total] of final.ne) {
  test(`NE credit uses Schedule I line 29 at ${wages}, live and saved`, () => {
    const s = wages === 6000 ? senior("US-NE", wages) : renter("US-NE");
    for (const input of [s, saved(s)]) assert.equal(check(input, total).stateTaxes[0].netIncomeTax, tax);
  });
}

function rail(home: keyof typeof final.railroad) {
  const s = renter(home);
  s.seniorResidence = "launch-2026";
  const a = s.filingUnit.adults[0];
  a.railroadEquivalentBenefits = a.socialSecurityBenefits;
  a.socialSecurityBenefits = { gross: 0, taxable: 0, nontaxable: 0 };
  return s;
}

for (const home of ["US-CT", "US-UT"] as const) {
  test(`${home} SSA without repayments does not change a railroad repayment`, () => {
    const [tax, total] = final.railroad[home];
    const s = rail(home);
    if (home === "US-CT") s.filingUnit.ctRenterGrant = 0;
    for (const gross of [0, 1000]) {
      s.filingUnit.adults[0].socialSecurityBenefits = { gross, taxable: 0, nontaxable: gross };
      for (const input of [s, saved(s)]) assert.equal(check(input, total).stateTaxes[0].netIncomeTax, tax);
    }
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 0, taxable: 0, nontaxable: -5000 };
    const result = run(saved(s)).results[0].incomeTax;
    assert.equal(result.status, "incomplete");
    assert.ok(result.gaps.some(g => g.reason.includes("#866")));
  });
}

function joint(reverse: boolean, taxable: number, net = -1900) {
  const s = scenario([82000, 48000]);
  s.tenure = "renter";
  s.household = renter().household;
  const [a, b] = reverse ? [...s.filingUnit.adults].reverse() : s.filingUnit.adults;
  a.socialSecurityBenefits = { gross: 2000, taxable };
  b.railroadEquivalentBenefits = { gross: 0, taxable: 0, nontaxable: net };
  return s;
}
for (const reversed of [false, true]) {
  test(`joint maximum line 6b respects both statements, reversed=${reversed}`, () => {
    const [taxable, tax, total] = final.tx;
    const valid = joint(reversed, taxable);
    for (const input of [valid, saved(valid)]) {
      for (const lines of [...passes(input), check(input, total).federal]) assert.equal(lines.netIncomeTax, tax);
    }
    // Whole-dollar entries may round an exact half up. Cents are exact.
    passes(joint(reversed, 94, -1890));
    for (const s of [joint(reversed, 1000), joint(reversed, 85.01), joint(reversed, 94, -1890.01)]) {
      for (const input of [s, saved(s)]) {
        for (const result of [...federal(input), run(input).results[0].incomeTax]) {
          assert.equal(result.status, "incomplete");
          assert.match(result.gaps[0].reason, /combined Box 5/);
        }
      }
    }
  });
}
for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  test(`WI Schedule H on filed ${pass} credits`, () => {
    const s = senior("US-WI", 18000);
    const input = filed(s, preliminary, false);
    input.elections.state = "standard";
    for (const [repayment, credit] of final.wi) {
      input.filingUnit.wiPriorHomesteadRepayment = repayment;
      assert.equal(complete(filedCredits(input)).netIncomeTax, -credit);
    }
    delete input.filingUnit.wiPriorHomesteadRepayment;
    const result = filedCredits(input);
    assert.equal(result.status, "incomplete");
    assert.ok(result.gaps.some(g => g.reason.includes("#866")));
  });
  for (const [wages, taxable, tax] of final.ne) {
    test(`NE Schedule I ${wages}, filed ${pass}`, () => {
      const s = wages === 6000 ? senior("US-NE", wages) : renter("US-NE");
      const input = filed(saved(s), preliminary, false);
      input.elections.state = "standard";
      for (const opts of options) {
        const bases = complete(calculateStateBase(input, opts));
        assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
        assert.equal(bases[0].taxableIncome, taxable);
        assert.equal(bases[0].subtractions, 5000);
      }
      assert.equal(complete(filedCredits(input)).netIncomeTax, tax);
    });
  }
  for (const home of ["US-CT", "US-UT"] as const) {
    test(`${home} zero SSA, filed ${pass}`, () => {
      const input = filed(saved(rail(home)), preliminary, false);
      if (home === "US-UT") input.elections.state = "standard";
      for (const opts of options) {
        const bases = complete(calculateStateBase(input, opts));
        assert.equal(bases[0].taxableIncome, 120000);
        assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
      }
    });
  }
  test(`NE saved standard method identifies the credit without synthetic lines, ${pass}`, () => {
    const input = filed(saved(renter("US-NE")), preliminary, false);
    input.elections.state = "standard";
    const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
    lines.additionalLines = {};
    for (const opts of options) {
      const bases = complete(calculateStateBase(input, opts));
      assert.equal(bases[0].taxableIncome, final.ne[0][1]);
      assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
    }
    lines.additionalLines = { claimOfRightCredit: 1050 };
    delete input.filingUnit.excessBenefitRepayment;
    for (const result of [calculateStateBase(input), stateBaseCandidates(input)]) {
      assert.equal(result.status, "incomplete");
      assert.match(result.gaps[0].reason, /#865/);
    }
  });
  test(`AZ standard return cannot add back a deduction with no filed method lines, ${pass}`, () => {
    const input = filed(saved(renter("US-AZ")), preliminary, false);
    input.elections.state = "standard";
    const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
    lines.additionalLines = {};
    const opts = { federalData: data.federal };
    const bases = complete(calculateStateBase(input, opts));
    assert.equal(bases[0].taxableIncome, 103900);
    assert.deepEqual([...complete(stateBaseCandidates(input, opts))][0].bases, bases);
  });
  for (const home of ["US-IL", "US-NE", "US-PA"] as const) {
    test(`${home} rejects basis above known Box 5, filed ${pass}`, () => {
      const s = renter(home);
      const input = filed(saved(s), preliminary, false);
      if (home === "US-NE") input.elections.state = "standard";
      input.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: -4000 };
      const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
      const cases: Record<string, number>[] = [
        { claimOfRightCredit: 1050 },
        { claimOfRightDeduction: 5000 },
        { excessBenefitRepayment: 5000 },
      ];
      for (const evidence of cases) {
        lines.additionalLines = evidence;
        if (!evidence.claimOfRightCredit) delete input.filingUnit.excessBenefitRepayment;
        for (const opts of options) {
          for (const result of [calculateStateBase(input, opts), stateBaseCandidates(input, opts)]) {
            assert.equal(result.status, "incomplete");
            assert.match(result.gaps[0].reason, /negative combined Box 5/);
          }
        }
      }
    });
  }
  for (const reversed of [false, true]) {
    test(`filed ${pass} joint cap, reversed=${reversed}`, () => {
      const input = filed(joint(reversed, 85), preliminary, false);
      input.filingUnit = joint(reversed, 1000).filingUnit;
      for (const opts of options) {
        for (const result of [calculateStateBase(input, opts), stateBaseCandidates(input, opts)]) {
          assert.equal(result.status, "incomplete");
          assert.match(result.gaps[0].reason, /combined Box 5/);
        }
      }
    });
  }
}

test("IL accepts only the maximum valid basis or less", () => {
  const s = renter("US-IL");
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: -4000 };
  for (const input of [s, saved(s)]) {
    for (const r of [...federal(input), run(input).results[0].incomeTax]) {
      assert.equal(r.status, "incomplete");
      assert.match(r.gaps[0].reason, /negative combined Box 5/);
    }
  }
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 4000, priorTaxDecrease: 1050 };
  const [base, tax, total] = final.il;
  assert.equal(check(saved(s), total).stateTaxes[0].netIncomeTax, tax);
  for (const pass of [true, false]) {
    const input = filed(s, pass, false);
    assert.equal(complete(calculateStateBase(input))[0].taxableIncome, base);
    assert.equal(complete(filedCredits(input)).netIncomeTax, tax);
  }
});

test("OR-40 cannot retain the standard deduction and code 363 when repayment forces itemization", () => {
  const s = renter("US-OR");
  s.filingUnit.adults[0].age = 55;
  s.household.annualCharitableGifts = 600;
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 3001, priorTaxDecrease: 1050 };
  for (const input of [s, saved(s)]) {
    const result = run(input).results[0].incomeTax;
    assert.equal(result.status, "incomplete");
    assert.ok(result.gaps.some(g => g.reason.includes("#866")));
  }
});
