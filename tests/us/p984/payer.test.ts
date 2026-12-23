import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { federalLines, makeBase } from "../../../src/us/engine/state/base/shared.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { marylandLocalTaxes } from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete as covered, inputFor } from "../p6a-sa/helpers.ts";
import { child, complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type Overrides = Omit<NonNullable<UsScenario["homeOverrides"]>, "home" | "year">;
type Adult = UsScenario["filingUnit"]["adults"][number];

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD") };
const options = { federalData: year.federal };
const credits = createStateCreditCalculator(options);
const payer = "mdDependentCarePayer";

function couple(wages: number[], care: number, first: Partial<Adult> = {}, overrides: Overrides = {}, children = 1) {
  const s = household("US-MD", {
    status: "married-filing-jointly",
    wages,
    dependents: Array.from({ length: children }, (_, i) => child(i + 5)),
    tenure: "owner",
    overrides: { annualPropertyBill: 0, marylandLocality: "allegany", ...overrides },
  });
  Object.assign(s.filingUnit.adults[0], first);
  s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: care }] };
  return s;
}

function annual(s: UsScenario) {
  const { netYearlyTax } = complete(s, data).bar.tax;
  assert.ok(netYearlyTax !== null);
  return netYearlyTax;
}

const paths = (s: UsScenario) => incomplete(s, data).map(g => g.path);

/** Filed federal lines for the same family. Payroll and federal tax are fixed, so only the state return varies. */
function filed(
  s: UsScenario,
  preliminary: boolean,
  lines: { agi: number; eic?: number; before?: number; net?: number; extra: Record<string, number> },
) {
  const input = inputFor({
    jurisdiction: "US-MD",
    preliminary,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
  });
  input.data = data.jurisdictions[0];
  input.filingUnit = s.filingUnit;
  input.jurisdictionInputs.marylandLocality = s.homeOverrides?.marylandLocality;
  Object.assign(federalLines(input), {
    adjustedGrossIncome: lines.agi,
    earnedIncomeCredit: lines.eic ?? 0,
    taxBeforeCredits: lines.before ?? 5000,
    netIncomeTax: lines.net ?? 0,
    additionalLines: lines.extra,
  });
  return input;
}

type Filed = ReturnType<typeof filed>;
type Base = Parameters<typeof calculateStateSchedule>[0]["base"];

function settle(input: Filed, base: Base) {
  const schedule = covered(calculateStateSchedule({ ...input, base }));
  const stage = { ...input, base, schedule };
  const state = marylandLocalTaxes(stage, year.federal, covered(credits(stage)));
  const local = (state.returnLines.countyIncomeTax ?? 0) + (state.returnLines.cityIncomeTax ?? 0);
  return {
    line14: base.returnLines.twoIncomeSubtraction,
    taxable: base.taxableIncome,
    schedule: schedule.taxBeforeCredits,
    county: local,
    total: state.netIncomeTax + local - (state.localSupplement?.amount ?? 0),
  };
}

/** One hand-entered Worksheet 13D answer, supplied past the base stage. */
function endpoint(input: Filed, care: number, line14: number, below = 0, otherSubtractions = 0) {
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const people = input.filingUnit.adults.length + input.filingUnit.dependents.length;
  const older = input.filingUnit.adults.filter(a => a.age >= 65).length;
  const subtractions = otherSubtractions + care + line14;
  return settle(
    input,
    makeBase(
      input,
      {
        adjustedGrossIncome: agi - subtractions,
        additions: 0,
        subtractions,
        deduction: 6850,
        exemptions: people * 3200 + older * 1000,
      },
      { belowFilingThreshold: below, dependentCareSubtraction: care, twoIncomeSubtraction: line14 },
    ),
  );
}

function filedOutcome(input: Filed) {
  const base = calculateStateBase(input, options);
  const candidates = stateBaseCandidates(input, options);
  assert.equal(base.status, candidates.status);
  if (base.status === "incomplete") return base.gaps[0].path;
  return settle(input, base.value[0]);
}

for (const row of golden.household) {
  const completes = row.lower.annual - row.higher.annual <= 15;
  const build = () => {
    const s = couple(
      row.wages,
      row.care,
      { age: row.age },
      {
        marylandLocality: row.locality === "montgomery" ? "montgomery" : "allegany",
      },
    );
    if (row.benefits) s.filingUnit.adults[0].socialSecurityBenefits = row.benefits;
    return s;
  };
  test(`MD household, ${row.id}: ${completes ? "completes" : "needs the payer"}`, () => {
    if (!completes) {
      assert.ok(paths(build()).includes(payer));
      return;
    }
    const { bar, income, tax } = complete(build(), data);
    near(bar.tax.netYearlyTax, row.lower.annual, "annual tax");
    const [base] = income.stateReturn.bases;
    assert.equal(base.returnLines.twoIncomeSubtraction, row.lower.line14);
    assert.equal(base.returnLines.maxTwoIncomeSubtraction, row.higher.line14);
    assert.equal(base.taxableIncome, row.lower.taxable);
    assert.equal(income.stateTaxes[0].taxBeforeCredits, row.lower.schedule);
    assert.equal(tax("county-income"), row.lower.county);
    const line = bar.tax.lines.find(l => l.id === "state-income");
    assert.match((line && "assumption" in line && line.assumption) || "", /less income paid the care/);
  });

  for (const preliminary of [true, false])
    test(`MD filed ${preliminary ? "preliminary" : "final"}, ${row.id}: both hand endpoints`, () => {
      const benefits = row.benefits?.taxable ?? 0;
      const input = filed(build(), preliminary, {
        agi: row.wages[0] + row.wages[1] + benefits,
        eic: row.benefits ? 2787 : 0,
        before: row.benefits ? 156 : 3083,
        extra: { careExpenseBasis: row.care, dependentCareCredit: row.benefits ? 156 : 347 },
      });
      const ends = [row.lower, row.higher].map(({ line14 }) =>
        endpoint(input, row.care, line14, 0, Math.round(benefits)),
      );
      for (const [i, expected] of [row.lower, row.higher].entries()) {
        const { line14, taxable, schedule, county } = ends[i];
        const { annual: _, ...lines } = expected;
        assert.deepEqual({ line14, taxable, schedule, county }, lines);
      }
      near(ends[0].total - ends[1].total, row.lower.annual - row.higher.annual, "payer difference");
      assert.deepEqual(filedOutcome(input), completes ? ends[0] : payer);
    });
}

test("MD household prices the payer with an unclassified pension", () => {
  const pension = (care: number, mdPension?: Adult["mdPension"]) =>
    couple([60000, 2000], care, { age: 66, annualQualifyingPension: 100, mdPension });
  // $5 for the payer plus $8 for the pension.
  near(annual(pension(850)), 6714, "$13 in all");
  // Either fact alone moves tax by at most $9. Together they move it by $17.
  near(annual(pension(900, "ordinary")), 6692, "known pension");
  assert.deepEqual(paths(pension(900)).sort(), ["annualQualifyingPension", payer]);

  for (const preliminary of [true, false])
    for (const care of [850, 900]) {
      const extra = { careExpenseBasis: care, dependentCareCredit: Math.round(care * 0.35) };
      const input = filed(pension(care), preliminary, { agi: 62100, extra });
      const highest = endpoint(input, care, 2000 - care).total;
      const lowest = endpoint(input, care, 1200, 0, 100).total;
      assert.equal(highest - lowest, care === 850 ? 13 : 17);
      const outcome = filedOutcome(input);
      if (care === 850) assert.deepEqual(outcome, endpoint(input, care, 1150, 0, 100));
      else assert.equal(outcome, payer);
    }
});

test("MD household prices the payer with a small gross property bill", () => {
  const bill = (care: number, net: boolean) =>
    couple([60000, 2000], care, { age: 66 }, { annualPropertyBill: 10, propertyReliefAlreadyIncluded: net });
  near(annual(bill(850, false)), 6713, "$5 and $10");
  complete(bill(900, true), data);
  assert.deepEqual(paths(bill(900, false)).sort(), ["annualPropertyBill", payer]);
});

test("MD household prices the payer with a small unconfirmed renters' claim", () => {
  const renter = (care: number, rent: number) => {
    const s = couple([60000, 2000], care, { age: 66 });
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = rent;
    s.homeOverrides = { home: "US-MD", year: 2026, marylandLocality: "allegany" };
    return s;
  };
  // RTC-1 allows at most 15% of the rent: $9 on $60 and $14 on $96 a year.
  near(annual(renter(850, 5)), 6703, "$5 and $9");
  complete(renter(500, 8), data);
  assert.deepEqual(paths(renter(900, 8)).sort(), [payer, "mdRtcIncome"]);
});

test("MD household prices the payer with an unknown payroll exemption for disability pay", () => {
  const disability = (care: number, known: Partial<Adult> = {}) =>
    couple([60000, 2000], care, {
      age: 66,
      annualQualifyingPension: 100,
      mdPension: "ordinary",
      nyPension: "ordinary",
      nyDisabilityPay: 100,
      ...known,
    });
  // Payroll tax on $100 is $7.65. The payer adds $5 or $9.
  near(annual(disability(850)), 6714, "$12.65 in all");
  complete(disability(900, { disabilityLine1h: 0 }), data);
  assert.ok(paths(disability(900)).includes("disabilityLine1h"));
});

test("MD household prices the payer with unlisted student months", () => {
  const student = (pay?: number[]) => {
    const s = couple([37500, 300], 1275, {}, {}, 7);
    s.filingUnit.adults[1].careFullTimeStudent = true;
    if (pay && s.filingUnit.dependentCare)
      s.filingUnit.dependentCare.deemedEarningsMonths = pay.map((actualEarnedIncome, i) => ({
        workerId: "adult-1",
        month: i + 1,
        reason: "student" as const,
        actualEarnedIncome,
      }));
    return s;
  };
  // Five months give line 6 from $1,250 to $1,275, depending on where the $300 was earned.
  const low = complete(student([250, 50, 0, 0, 0]), data);
  const high = complete(student([250, 0, 0, 0, 0]), data);
  assert.equal(low.income.federal.additionalLines.careExpenseBasis, 1250);
  assert.equal(high.income.federal.additionalLines.careExpenseBasis, 1275);
  assert.deepEqual(paths(student()).sort(), ["deemedEarningsMonths", payer]);
});

test("MD filed return prices the payer with an inferred care basis", () => {
  for (const preliminary of [true, false])
    for (const [credit, first, last, spread] of [
      [340, 970, 972, 15],
      [347, 990, 992, 16],
    ]) {
      // Line 9a of $340 or $347 at 35% fits three whole-dollar amounts on line 6.
      const input = filed(couple([60000, 2000], first), preliminary, {
        agi: 62000,
        before: 3083,
        extra: { careTentativeCredit: credit },
      });
      const highest = endpoint(input, first, 2000 - first);
      const lowest = endpoint(input, last, 1200);
      assert.equal(highest.total - lowest.total, spread);
      assert.deepEqual(filedOutcome(input), spread <= 15 ? highest : payer);
    }
});

test("MD filed return without gross income compares both filing readings and every payer", () => {
  for (const preliminary of [true, false]) {
    const input = (rate: number) => {
      const s = couple([34000, 2000], 1500, { age: 66 });
      s.filingUnit.adults[1].age = 66;
      s.filingUnit.dependents = [];
      const facts = filed(s, preliminary, { agi: 35000, extra: { careExpenseBasis: 1500, dependentCareCredit: 0 } });
      delete facts.jurisdictionInputs.marylandLocality;
      facts.jurisdictionInputs.countyEffectivePercentOfGross = {
        status: "available",
        origin: "User-entered",
        estimated: false,
        unit: "percent",
        value: rate,
      };
      return facts;
    };
    // The $1,750 senior credit absorbs state tax at either end, on either side of the $35,500 floor.
    for (const [line14, below] of [
      [500, 0],
      [1200, 0],
      [500, 1],
    ])
      assert.equal(endpoint(input(0), 1500, line14, below).total, 0);
    const outcome = filedOutcome(input(0));
    assert.ok(typeof outcome === "object");
    assert.equal(outcome.total, 0);
    // A 0.05% local estimate on $36,000 adds $18 only if a return is required.
    assert.equal(filedOutcome(input(0.05)), "federalGrossIncome");
  }
});

test("MD filed return checks payer splits between two endpoints that agree within $15", () => {
  for (const preliminary of [true, false]) {
    const s = couple([40000, 2000], 2000, {}, { marylandLocality: "worcester" }, 6);
    const input = filed(s, preliminary, {
      agi: 42000,
      eic: 600,
      extra: { careExpenseBasis: 2000, dependentCareCredit: 0 },
    });
    // At $125 the state EIC alone clears the $300 schedule tax. With no state poverty credit left,
    // the local one is lost: round($7,425 × 2.25%) − $135 of local EIC = $32.
    const totals = [0, 125, 1200].map(line14 => endpoint(input, 2000, line14).total);
    assert.deepEqual(totals, [0, 32, -12]);
    assert.equal(filedOutcome(input), payer);
  }
});
