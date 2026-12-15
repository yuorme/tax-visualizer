import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { Covered } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateFederal } from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { resolveIndianaCountyTax } from "../../../src/us/engine/state/base/regions/mw/indiana.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { candidate } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const year = loadYear(2026);
const federal = year.federal;
const state = (code: JurisdictionData["jurisdiction"]) => {
  const column = year.jurisdictions.find(j => j.jurisdiction === code);
  assert.ok(column, code);
  return column;
};
const inData = state("US-IN");
const caData = state("US-CA");
const singleState = (column: JurisdictionData) => ({ ...year, jurisdictions: [column] });
const calculateCaCredits = createStateCreditCalculator({ federalData: federal });

function complete<T>(result: Covered<T>, label = "result"): T {
  assert.equal(
    result.status,
    "complete",
    `${label}: ${result.status === "incomplete" ? result.gaps.map(g => `${g.path}: ${g.reason}`).join("; ") : ""}`,
  );
  return result.value;
}

function lineSum(
  bar: ReturnType<typeof calculateHousehold>["results"][number],
  filter: (line: (typeof bar.tax.lines)[number]) => boolean,
) {
  let total = 0;
  for (const line of bar.tax.lines) {
    if (!filter(line)) continue;
    assert.equal(line.kind, "tax");
    assert.notEqual(line.status, "missing");
    if (line.kind === "tax" && line.status !== "missing" && line.amount !== undefined) total += line.amount;
  }
  return total;
}

function near(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 1e-4, `${label}: expected ${expected}, got ${actual}`);
}

type BenefitInput = { gross: number; taxable: number; nontaxable?: number };
type AdultFixture = {
  age: number;
  wages: number;
  socialSecurityBenefits?: BenefitInput;
  railroadEquivalentBenefits?: BenefitInput;
  inElderlyClaim?: { residentMonths: number; prisonDays: number };
};

function makeScenario(opts: {
  home: "US-IN" | "US-CA";
  filingStatus: UsScenario["filingUnit"]["filingStatus"];
  adults: readonly AdultFixture[];
  tenure: "renter" | "owner";
  monthlyRent?: number;
  annualPropertyBill?: number;
  countyFips?: string;
  inLakeResidentialCreditClaimed?: boolean;
  mortgage?: number;
  medical?: number;
  dependents?: UsScenario["filingUnit"]["dependents"];
  dependentCare?: UsScenario["filingUnit"]["dependentCare"];
}): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home: opts.home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: opts.tenure,
    ...(opts.tenure === "renter" ? { housingSubsidyStatus: "unsubsidized" as const } : {}),
    filingUnit: {
      filingStatus: opts.filingStatus,
      ...(opts.home === "US-CA" && opts.tenure === "renter" && { caRenterEligible: true }),
      eligibleForFilingStatus: true,
      adults: opts.adults.map((a, i) => ({
        id: `a${i + 1}`,
        age: a.age,
        eligibleSsn: true,
        grossAnnualWages: a.wages,
        annualHealthPremium: 0,
        ...(a.socialSecurityBenefits ? { socialSecurityBenefits: a.socialSecurityBenefits } : {}),
        ...(a.railroadEquivalentBenefits ? { railroadEquivalentBenefits: a.railroadEquivalentBenefits } : {}),
        ...(a.inElderlyClaim ? { inElderlyClaim: a.inElderlyClaim } : {}),
      })),
      dependents: opts.dependents ?? [],
      ...(opts.dependentCare ? { dependentCare: opts.dependentCare } : {}),
    },
    household: {
      annualTaxableSpending: 0,
      annualMiles: 0,
      ...(opts.mortgage !== undefined ? { annualMortgageInterest: opts.mortgage } : {}),
      annualCharitableGifts: 0,
      annualUnreimbursedMedical: opts.medical ?? 0,
      ...(opts.tenure === "renter"
        ? { monthlyQualifyingRent: opts.monthlyRent ?? 1000, qualifyingRentMonths: 12 }
        : { homeValue: 300000 }),
    },
    ...(opts.countyFips || opts.annualPropertyBill !== undefined || opts.inLakeResidentialCreditClaimed
      ? {
          homeOverrides: {
            home: opts.home,
            year: 2026,
            ...(opts.countyFips ? { inCountyFips: opts.countyFips } : {}),
            ...(opts.annualPropertyBill !== undefined ? { annualPropertyBill: opts.annualPropertyBill } : {}),
            ...(opts.inLakeResidentialCreditClaimed ? { inLakeResidentialCreditClaimed: true } : {}),
          },
        }
      : {}),
  });
}

function standaloneCheck(scenario: UsScenario, data: JurisdictionData) {
  const {
    quantities,
    results: [bar],
  } = calculateHousehold(scenario, singleState(data));
  const income = complete(bar.incomeTax, "household");
  const workers = complete(quantities.workers, "workers");
  const [base] = complete(
    calculateStateBase(
      {
        data,
        quantities,
        filingUnit: scenario.filingUnit,
        workers,
        jurisdictionInputs: bar.inputs,
        elections: income.elections,
        pass: "final",
        federal: { pass: "final", lines: income.federal },
        federalTaxSubtraction: income.stateReturn.bases[0].federalTaxSubtraction,
      },
      { federalData: federal },
    ),
    "standalone base",
  );
  const schedule = complete(
    calculateStateSchedule({
      data,
      quantities,
      filingUnit: scenario.filingUnit,
      workers,
      jurisdictionInputs: bar.inputs,
      elections: income.elections,
      base,
    }),
    "standalone schedule",
  );
  const credits = complete(
    calculateCaCredits({
      data,
      quantities,
      filingUnit: scenario.filingUnit,
      workers,
      jurisdictionInputs: bar.inputs,
      elections: income.elections,
      federal: { pass: "final", lines: income.federal },
      base,
      schedule,
    }),
    "standalone credits",
  );
  return { bar, income, base, schedule, credits, quantities };
}

for (const c of golden.indiana) {
  test(`Indiana hand-worked golden: ${c.id}`, () => {
    const scenario = makeScenario({
      home: "US-IN",
      filingStatus: c.filingStatus as UsScenario["filingUnit"]["filingStatus"],
      adults: c.adults,
      tenure: c.tenure as "renter" | "owner",
      monthlyRent: "monthlyRent" in c ? c.monthlyRent : undefined,
      annualPropertyBill: "annualPropertyBill" in c ? c.annualPropertyBill : undefined,
      countyFips: c.countyFips,
      inLakeResidentialCreditClaimed:
        "inLakeResidentialCreditClaimed" in c ? c.inLakeResidentialCreditClaimed : undefined,
    });
    const { bar, income, base, credits } = standaloneCheck(scenario, inData);
    const e = c.expected;
    assert.equal(income.federal.adjustedGrossIncome, e.federalAgi, "federal AGI");
    assert.equal(income.federal.netIncomeTax, e.federalIncomeTax, "federal income tax");
    near(
      lineSum(bar, l => l.jurisdiction === "US" && l.category === "employee-payroll"),
      e.federalPayroll,
      "federal payroll",
    );
    assert.equal(base.adjustedGrossIncome, e.stateAgi, "state AGI");
    assert.equal(base.subtractions, e.stateSubtractions, "state subtractions");
    if ("socialSecurityDeduction" in e) {
      assert.equal(base.returnLines.socialSecurityDeduction, e.socialSecurityDeduction, "Schedule 2 line 5");
    } else {
      assert.equal(base.returnLines.socialSecurityDeduction, undefined, "no Schedule 2 line 5 at $0 taxable");
    }
    assert.equal(base.exemptions, e.stateExemptions, "Schedule 3 exemptions");
    assert.equal(base.taxableIncome, e.stateTaxable, "IT-40 line 7");
    assert.equal(income.stateReturn.bases[0].taxableIncome, e.stateTaxable, "household IT-40 line 7");
    assert.equal(credits.netIncomeTax, e.stateIncomeTax, "standalone state net income tax");
    assert.equal(income.stateTaxes[0].netIncomeTax, e.stateIncomeTax, "household state net income tax");
    assert.equal(
      lineSum(bar, l => l.category === "local-income"),
      e.countyTax,
      "CT-40 county tax",
    );
    if ("elderlyCredit" in e) {
      const elderly = credits.refundableCredits.find(cr => cr.programId === "in-elderly");
      assert.equal(elderly?.amount ?? 0, e.elderlyCredit, "Schedule 5 line 5 elderly credit");
    }
    if ("lakeCredit" in e) {
      const lake = credits.refundableCredits.find(cr => cr.programId === "in-lake-county");
      assert.equal(lake?.amount ?? 0, e.lakeCredit, "Schedule 5 line 7 Lake County credit");
    }
    assert.notEqual(bar.tax.netYearlyTax, null, "net yearly tax present");
    near(bar.tax.netYearlyTax ?? Number.NaN, e.netYearlyTax, "net yearly tax");
  });
}

for (const c of golden.california) {
  test(`California hand-worked golden: ${c.id}`, () => {
    const scenario = makeScenario({
      home: "US-CA",
      filingStatus: c.filingStatus as UsScenario["filingUnit"]["filingStatus"],
      adults: c.adults,
      tenure: c.tenure as "renter" | "owner",
      monthlyRent: "monthlyRent" in c ? c.monthlyRent : undefined,
      annualPropertyBill: "annualPropertyBill" in c ? c.annualPropertyBill : undefined,
      mortgage: "mortgage" in c ? c.mortgage : undefined,
      medical: "medical" in c ? c.medical : undefined,
    });
    const { bar, income, base, schedule, credits } = standaloneCheck(scenario, caData);
    const e = c.expected;
    assert.equal(income.federal.adjustedGrossIncome, e.federalAgi, "federal AGI");
    if ("federalIncomeTax" in e) assert.equal(income.federal.netIncomeTax, e.federalIncomeTax, "federal income tax");
    if ("federalPayroll" in e && e.federalPayroll !== undefined) {
      near(
        lineSum(bar, l => l.jurisdiction === "US" && l.category === "employee-payroll"),
        e.federalPayroll,
        "federal payroll",
      );
    }
    assert.equal(base.adjustedGrossIncome, e.stateAgi, "CA AGI (line 17)");
    assert.equal(base.subtractions, e.stateSubtractions, "CA subtractions");
    if ("socialSecuritySubtraction" in e) {
      assert.equal(base.returnLines.socialSecuritySubtraction, e.socialSecuritySubtraction, "Schedule CA line 6b");
    } else {
      assert.equal(base.returnLines.socialSecuritySubtraction, undefined, "no line 6b subtraction at $0 taxable");
    }
    if ("medicalDeduction" in e)
      assert.equal(base.returnLines.medicalDeduction, e.medicalDeduction, "medical deduction");
    if ("itemizedReduction" in e)
      assert.equal(base.returnLines.itemizedReduction, e.itemizedReduction, "itemized reduction");
    assert.equal(base.taxableIncome, e.stateTaxable, "CA taxable income (line 19)");
    assert.equal(income.stateReturn.bases[0].taxableIncome, e.stateTaxable, "household CA taxable");
    assert.equal(schedule.scheduleTax, e.caRegularTax, "CA regular tax");
    assert.equal(schedule.surcharges, e.caAmt, "CA AMT / surcharges");
    if ("caAmtIncome" in e)
      assert.equal(schedule.returnLines["ca-alternative-minimum-tax-income"], e.caAmtIncome, "Schedule P AMTI");
    const exCredit = credits.nonrefundableCredits.find(cr => cr.programId === "ca-exemption-credits");
    assert.equal(exCredit?.amount ?? 0, e.exemptionCredit, "CA exemption credit");
    if ("renterCredit" in e) {
      const renter = credits.nonrefundableCredits.find(cr => cr.programId === "ca-renter-credit");
      assert.equal(renter?.amount ?? 0, e.renterCredit, "CA renter credit");
    }
    if ("calEitc" in e) {
      const eitc = credits.refundableCredits.find(cr => cr.programId === "ca-earned-income-credit");
      assert.equal(eitc?.amount ?? 0, e.calEitc, "CalEITC");
    }
    assert.equal(credits.netIncomeTax, e.stateIncomeTax, "standalone CA net income tax");
    assert.equal(income.stateTaxes[0].netIncomeTax, e.stateIncomeTax, "household CA net income tax");
    if ("caSdi" in e && e.caSdi !== undefined) {
      near(
        lineSum(bar, l => l.jurisdiction === "US-CA" && l.category === "employee-payroll"),
        e.caSdi,
        "CA SDI",
      );
    }
    if ("netYearlyTax" in e && e.netYearlyTax !== undefined) {
      assert.notEqual(bar.tax.netYearlyTax, null, "net yearly tax present");
      near(bar.tax.netYearlyTax ?? Number.NaN, e.netYearlyTax, "net yearly tax");
    }
  });
}

test("California MFJ Renter Credit drops to $0 at $111,661 CA AGI", () => {
  const scenario = makeScenario({
    home: "US-CA",
    filingStatus: "married-filing-jointly",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [
      { age: 64, wages: 111661, socialSecurityBenefits: { gross: 12000, taxable: 10000, nontaxable: 2000 } },
      { age: 64, wages: 0 },
    ],
  });
  const { base, credits } = standaloneCheck(scenario, caData);
  assert.equal(base.adjustedGrossIncome, 111661);
  assert.equal(credits.nonrefundableCredits.find(c => c.programId === "ca-renter-credit")?.amount ?? 0, 0);
  assert.equal(credits.netIncomeTax, 2648);
});

test("California CalEITC and YCTC use Form 1040 line 11b federal AGI across the $34,050/$34,051 limit", () => {
  const child = {
    id: "c1",
    age: 4,
    relationship: "child" as const,
    monthsInHome: 12,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eligibleSsn: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: true,
  };
  for (const [taxable, calEitc, yctc] of [
    [4050, 1, 874],
    [4051, 0, 0],
  ] as const) {
    const scenario = makeScenario({
      home: "US-CA",
      filingStatus: "head-of-household",
      tenure: "renter",
      monthlyRent: 1000,
      adults: [{ age: 64, wages: 30000, socialSecurityBenefits: { gross: 6000, taxable, nontaxable: 6000 - taxable } }],
      dependents: [child],
    });
    const { base, credits } = standaloneCheck(scenario, caData);
    assert.equal(base.adjustedGrossIncome, 30000, "CA AGI excludes taxable SS");
    assert.equal(credits.refundableCredits.find(c => c.programId === "ca-earned-income-credit")?.amount ?? 0, calEitc);
    assert.equal(credits.refundableCredits.find(c => c.programId === "ca-young-child-credit")?.amount ?? 0, yctc);
  }
});

test("California Form 3506 Dependent Care Credit uses Form 540 line 13 federal AGI tiers and $100,000 cutoff", () => {
  const child = {
    id: "c1",
    age: 8,
    relationship: "child" as const,
    monthsInHome: 12,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eligibleSsn: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: true,
  };
  // $68,000 wages + $5,000 taxable SS -> federal AGI $73,000 (> $70,000 -> 0.34 tier), CA AGI $68,000 (<= $70,000).
  const tierCase = makeScenario({
    home: "US-CA",
    filingStatus: "head-of-household",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [{ age: 64, wages: 68000, socialSecurityBenefits: { gross: 6000, taxable: 5000, nontaxable: 1000 } }],
    dependents: [child],
    dependentCare: {
      caServiceLocation: "california",
      persons: [{ personId: "c1", ageAtCare: 8, netExpenses: 3000 }],
    },
  });
  const tierRes = standaloneCheck(tierCase, caData);
  assert.equal(tierRes.base.adjustedGrossIncome, 68000);
  // Federal Form 2441: $3,000 * 0.35 = $1,050; Form 3506: round($1,050 * 0.34) = $357 (not $452).
  assert.equal(tierRes.credits.returnLines["credit:ca-dependent-care:entitlement"], 357);

  // $85,000 wages + $16,000 taxable SS -> federal AGI $101,000 (> $100,000 -> $0), CA AGI $85,000.
  const cutoffCase = makeScenario({
    home: "US-CA",
    filingStatus: "head-of-household",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [{ age: 64, wages: 85000, socialSecurityBenefits: { gross: 20000, taxable: 16000, nontaxable: 4000 } }],
    dependents: [child],
    dependentCare: {
      caServiceLocation: "california",
      persons: [{ personId: "c1", ageAtCare: 8, netExpenses: 3000 }],
    },
  });
  const cutoffRes = standaloneCheck(cutoffCase, caData);
  assert.equal(cutoffRes.base.adjustedGrossIncome, 85000);
  assert.equal(cutoffRes.credits.returnLines["credit:ca-dependent-care:entitlement"], 0);
  assert.equal(cutoffRes.credits.returnLines["credit:ca-dependent-care:applied"], 0);
});

test("California Behavioral Health Services Tax excludes Schedule CA line 6b benefits", () => {
  const scenario = makeScenario({
    home: "US-CA",
    filingStatus: "single",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [{ age: 64, wages: 995000, socialSecurityBenefits: { gross: 36000, taxable: 30000, nontaxable: 6000 } }],
  });
  const { base, schedule } = standaloneCheck(scenario, caData);
  assert.equal(base.adjustedGrossIncome, 995000);
  assert.equal(base.taxableIncome, 989100);
  assert.equal(schedule.returnLines["ca-behavioral-health-tax"], 0);
});

test("California AMT does not double-count dependent-care addback or Schedule CA line 6b subtraction", () => {
  const child = {
    id: "c1",
    age: 8,
    relationship: "child" as const,
    monthsInHome: 12,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eligibleSsn: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: true,
  };
  // $150,000 wages + $30,000 taxable SS + $2,500 care addback ($7,500 excluded - $5,000 CA cap) -> CA AGI $152,500.
  // $77,500 property tax -> CA taxable $75,000 (regular tax $3,295); AMTI = $75,000 + $77,500 = $152,500.
  // TMT = round(($152,500 - $95,902) * 0.07) = round(3961.86) = $3,962 -> AMT = $3,962 - $3,295 = $667.
  const scenario = makeScenario({
    home: "US-CA",
    filingStatus: "single",
    tenure: "owner",
    annualPropertyBill: 77500,
    adults: [{ age: 64, wages: 150000, socialSecurityBenefits: { gross: 36000, taxable: 30000, nontaxable: 6000 } }],
    dependents: [child],
    dependentCare: {
      caServiceLocation: "california",
      excludedDependentCareBenefits: 7500,
      persons: [{ personId: "c1", ageAtCare: 8, netExpenses: 0 }],
    },
  });
  const { base, schedule } = standaloneCheck(scenario, caData);
  assert.equal(base.additions, 2500);
  assert.equal(base.subtractions, 30000);
  assert.equal(base.adjustedGrossIncome, 152500);
  assert.equal(base.taxableIncome, 75000);
  assert.equal(schedule.returnLines["ca-alternative-minimum-tax-income"], 152500);
  assert.equal(schedule.surcharges, 667);
});

test("Indiana v3 preserves legal-guardianship child exemption and population-weighted 92-county CT-40", () => {
  const ward = {
    id: "w1",
    age: 10,
    relationship: "other" as const,
    monthsInHome: 12,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eligibleSsn: true,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: true,
    eitcQualifyingChild: false,
    inLegalGuardianship: "previously-eligible" as const,
  };
  const scenario = makeScenario({
    home: "US-IN",
    filingStatus: "single",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [
      {
        age: 65,
        wages: 38300,
        railroadEquivalentBenefits: { gross: 2000, taxable: 1700, nontaxable: 300 },
        inElderlyClaim: { residentMonths: 12, prisonDays: 0 },
      },
    ],
    dependents: [ward],
  });
  // Federal AGI $40,000 -> no $500 extra senior exemption. Exemptions: $1,000 personal + $1,000 age65 + $1,000 dep + $1,500 ward = $4,500.
  const { bar, base } = standaloneCheck(scenario, inData);
  assert.equal(base.exemptions, 4500);
  assert.equal(base.taxableIncome, 30800);
  // Population-weighted CT-40 (no inCountyFips override) uses line 7 = $30,800.
  const county = lineSum(bar, l => l.category === "local-income");
  assert.ok(county > 0);
  const resolved = resolveIndianaCountyTax(
    scenario,
    bar.inputs ? calculateHousehold(scenario, singleState(inData)).quantities : ({} as never),
    bar.inputs,
    inData,
  );
  assert.equal(resolved?.liabilities.length, 92);
  // Check Hamilton (057, 1.1%) inside the 92-county vector: round(30,800 * 0.011) = 339.
  const hamiltonIdx =
    inData.localIncome.status === "available"
      ? (inData.localIncome.population?.areas.findIndex(a => a.id === "in-area-057") ?? -1)
      : -1;
  assert.ok(hamiltonIdx >= 0);
  assert.equal(resolved?.liabilities[hamiltonIdx].tax, 339);
});

test("Whole-dollar half-up rounding on Schedule 2 line 5 (Indiana) and Schedule CA line 6b (California)", () => {
  for (const [taxable, rounded] of [
    [432.49, 432],
    [432.5, 433],
  ] as const) {
    const inScenario = makeScenario({
      home: "US-IN",
      filingStatus: "single",
      countyFips: "057",
      tenure: "renter",
      monthlyRent: 1000,
      adults: [
        {
          age: 65,
          wages: 30000,
          socialSecurityBenefits: { gross: 1000, taxable, nontaxable: 1000 - taxable },
          inElderlyClaim: { residentMonths: 12, prisonDays: 0 },
        },
      ],
    });
    const inRes = standaloneCheck(inScenario, inData);
    // Federal AGI = 30000 + taxable -> rounded to 30000 + rounded; subtracting rounded leaves 30000 - 3000 - 2500 = 24500.
    assert.equal(inRes.base.returnLines.socialSecurityDeduction, rounded, `IN ${taxable}`);
    assert.equal(inRes.base.taxableIncome, 24500, `IN taxable ${taxable}`);

    const caScenario = makeScenario({
      home: "US-CA",
      filingStatus: "single",
      tenure: "renter",
      monthlyRent: 1000,
      adults: [{ age: 64, wages: 30000, socialSecurityBenefits: { gross: 1000, taxable, nontaxable: 1000 - taxable } }],
    });
    const caRes = standaloneCheck(caScenario, caData);
    assert.equal(caRes.base.returnLines.socialSecuritySubtraction, rounded, `CA ${taxable}`);
    assert.equal(caRes.base.adjustedGrossIncome, 30000, `CA AGI ${taxable}`);
  }
});

test("Archived in-resident-income-v2 and ca-resident-base still gap on taxable benefits with #724", () => {
  const archivedIn = structuredClone(inData);
  assert.equal(archivedIn.incomeTax.base.status, "available");
  archivedIn.incomeTax.base.programs[0].program = "in-resident-income-v2";

  const inScenario = makeScenario({
    home: "US-IN",
    filingStatus: "single",
    countyFips: "057",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [
      {
        age: 65,
        wages: 38300,
        railroadEquivalentBenefits: { gross: 2000, taxable: 1700, nontaxable: 300 },
        inElderlyClaim: { residentMonths: 12, prisonDays: 0 },
      },
    ],
  });
  const inHh = calculateHousehold(inScenario, singleState(archivedIn));
  assert.equal(inHh.results[0].incomeTax.status, "incomplete");
  assert.ok(inHh.results[0].incomeTax.gaps.some(g => g.reason.includes("#724")));
  const inCounty = resolveIndianaCountyTax(inScenario, inHh.quantities, inHh.results[0].inputs, archivedIn);
  assert.equal(inCounty?.tax.status, "missing");
  assert.ok(inCounty?.tax.status === "missing" && inCounty.tax.reason.includes("#724"));

  const archivedCa = structuredClone(caData);
  assert.equal(archivedCa.incomeTax.base.status, "available");
  archivedCa.incomeTax.base.programs[0].program = "ca-resident-base";

  const caScenario = makeScenario({
    home: "US-CA",
    filingStatus: "single",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [{ age: 64, wages: 72500, railroadEquivalentBenefits: { gross: 14000, taxable: 11900, nontaxable: 2100 } }],
  });
  const caHh = calculateHousehold(caScenario, singleState(archivedCa));
  assert.equal(caHh.results[0].incomeTax.status, "incomplete");
  assert.ok(caHh.results[0].incomeTax.gaps.some(g => g.reason.includes("#724")));
});

test("Zero-wage Social Security households floor taxable income at $0 in Indiana and California", () => {
  const inScenario = makeScenario({
    home: "US-IN",
    filingStatus: "single",
    countyFips: "057",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [
      {
        age: 65,
        wages: 0,
        socialSecurityBenefits: { gross: 20000, taxable: 5000, nontaxable: 15000 },
        inElderlyClaim: { residentMonths: 12, prisonDays: 0 },
      },
    ],
  });
  const inRes = standaloneCheck(inScenario, inData);
  assert.equal(inRes.base.returnLines.socialSecurityDeduction, 5000);
  assert.equal(inRes.base.taxableIncome, 0);
  assert.equal(inRes.credits.netIncomeTax, -40);
  assert.equal(
    lineSum(inRes.bar, l => l.category === "local-income"),
    0,
  );

  const caScenario = makeScenario({
    home: "US-CA",
    filingStatus: "single",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [{ age: 64, wages: 0, socialSecurityBenefits: { gross: 20000, taxable: 5000, nontaxable: 15000 } }],
  });
  const caRes = standaloneCheck(caScenario, caData);
  assert.equal(caRes.base.adjustedGrossIncome, 0);
  assert.equal(caRes.base.returnLines.socialSecuritySubtraction, 5000);
  assert.equal(caRes.base.taxableIncome, 0);
  assert.equal(caRes.credits.netIncomeTax, 0);
});

test("California MFJ combines SSA and Tier 1 RRB across both spouses on Schedule CA line 6b", () => {
  const scenario = makeScenario({
    home: "US-CA",
    filingStatus: "married-filing-jointly",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [
      { age: 64, wages: 60000, socialSecurityBenefits: { gross: 8000, taxable: 6000, nontaxable: 2000 } },
      { age: 64, wages: 51660, railroadEquivalentBenefits: { gross: 5000, taxable: 4000, nontaxable: 1000 } },
    ],
  });
  const { base, credits } = standaloneCheck(scenario, caData);
  assert.equal(base.returnLines.socialSecuritySubtraction, 10000);
  assert.equal(base.adjustedGrossIncome, 111660);
  assert.equal(base.taxableIncome, 99860);
  assert.equal(credits.nonrefundableCredits.find(c => c.programId === "ca-renter-credit")?.amount ?? 0, 120);
  assert.equal(credits.netIncomeTax, 2528);
});

test("California age-65+ standalone base/schedule exclude benefits while missing credit history retains #696 (not #724)", () => {
  const scenario = makeScenario({
    home: "US-CA",
    filingStatus: "single",
    tenure: "renter",
    monthlyRent: 1000,
    adults: [{ age: 65, wages: 72500, socialSecurityBenefits: { gross: 14000, taxable: 11900, nontaxable: 2100 } }],
  });
  const hh = calculateHousehold(scenario, singleState(caData));
  assert.equal(hh.results[0].incomeTax.status, "incomplete");
  assert.ok(hh.results[0].incomeTax.gaps.some(g => g.reason.includes("#696")));
  assert.ok(!hh.results[0].incomeTax.gaps.some(g => g.reason.includes("#724")));

  assert.ok(hh.results[0].incomeTax.gaps.some(g => g.path === "caSeniorHead"));
  scenario.filingUnit.adults[0].caSeniorHead = false;
  assert.equal(calculateHousehold(scenario, singleState(caData)).results[0].tax.status, "complete");
  const workers = complete(hh.quantities.workers);
  const fed = complete(
    calculateFederal({
      scenario,
      filingUnit: scenario.filingUnit,
      workers,
      data: federal,
      candidate: candidate("standard"),
    }),
  );
  const [base] = complete(
    calculateStateBase(
      {
        data: caData,
        quantities: hh.quantities,
        filingUnit: scenario.filingUnit,
        workers,
        jurisdictionInputs: hh.results[0].inputs,
        elections: { federal: "standard", state: "standard" },
        pass: "final",
        federal: { pass: "final", lines: fed },
        federalTaxSubtraction: 0,
      },
      { federalData: federal },
    ),
  );
  assert.equal(base.adjustedGrossIncome, 72500);
  assert.equal(base.returnLines.socialSecuritySubtraction, 11900);
  assert.equal(base.taxableIncome, 66600);
});
