import { federallyClaimable } from "../../../../../contracts/household.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import { newJerseyPropertyCredit, newJerseyPropertyTaxPaid } from "../../../credits/regions/ne/housing.ts";
import { massachusettsExclusions } from "../../care-coverage.ts";
import {
  amount,
  CoverageError,
  conformWages,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  flag,
  makeBase,
  medicalExpenses,
  number,
  positive,
  requireElection,
} from "../../shared.ts";
import type {
  BaseRuleContext,
  StateBaseCandidate,
  StateBaseFormula,
  StateBaseRuleWithCandidates,
} from "../../types.ts";

import { connecticutSubtraction, rhodeIslandSubtraction } from "./ct-ri.ts";
import { njRetirement } from "./new-jersey.ts";
import { additionalStandard, maineSubtraction, massachusettsAdjustments, vermontSubtraction } from "./retirement.ts";

const conforming = { section125: true, traditional401k: true, roth401k: false };

function statusSuffix(context: BaseRuleContext): string {
  switch (context.input.filingUnit.filingStatus) {
    case "married-filing-jointly":
      return "joint";
    case "head-of-household":
      return "head";
    default:
      return "single-separate";
  }
}

function federalMedical({ input }: BaseRuleContext): number {
  if (input.elections.federal === "standard") return 0;
  return Math.round(
    finiteAmount(federalLines(input).additionalLines.medicalDeduction, "federal.additionalLines.medicalDeduction"),
  );
}

export const connecticut: StateBaseFormula = ({ input, program }) => {
  requireElection(input.elections.state, ["no-deduction"]);
  const p = program.params;
  const income = conformWages(input, conforming);
  if (program.program === "ct-resident-base-v2") {
    const retirement = connecticutSubtraction(input, p);
    income.subtractions += retirement;
    income.adjustedGrossIncome -= retirement;
  }
  const rawSteps =
    excess(income.adjustedGrossIncome, number(p, "exemption-phaseout-over", "USD/year")) /
    positive(p, "exemption-phaseout-step", "USD/year");
  const steps = flag(p, "round-phaseout-up") ? Math.ceil(rawSteps) : rawSteps;
  const exemptions = excess(
    number(p, "personal-exemption", "USD/year") +
      dependentExemptions(input, number(p, "dependent-exemption", "USD/year")),
    steps * number(p, "exemption-reduction-per-step", "USD/year"),
  );
  return [makeBase(input, { ...income, deduction: number(p, "standard-deduction", "USD/year"), exemptions })];
};

export const maine: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  if (input.elections.state === "itemized" && input.elections.federal === "standard") {
    throw new CoverageError("elections.state", "Maine itemization requires federal itemization (36 MRS 5125(1))");
  }
  const income = conformWages(input, conforming);
  const retirement = maineSubtraction(context);
  income.subtractions += retirement;
  income.adjustedGrossIncome -= retirement;
  const agi = income.adjustedGrossIncome;
  const scale = 10 ** number(p, "phaseout-fraction-decimals", "count");
  const phaseout = (value: number, prefix: string) => {
    const scaledRatio = Math.round(
      Math.min(
        1,
        excess(agi, number(p, `${prefix}-phaseout-over`, "USD/year")) /
          positive(p, `${prefix}-phaseout-width`, "USD/year"),
      ) * scale,
    );
    // Worksheet line 7 rounds the reduction before line 8 subtracts it.
    // Multiply the integer ratio first so a binary approximation cannot lower a half-dollar tie.
    return { remaining: value - Math.round((value * scaledRatio) / scale), ratio: scaledRatio / scale };
  };
  const standard = number(p, "standard-deduction", "USD/year") + additionalStandard(context);
  let before = standard;
  let medical = 0;
  if (input.elections.state === "itemized") {
    const federal = federalLines(input);
    medical = federalMedical(context);
    const adjusted = Math.round(
      federal.deduction - federal.allowedSalt + amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax"),
    );
    // Schedule 2 limits the total to the nonmedical cap PLUS medical, rather than capping medical itself.
    before = Math.max(0, Math.min(adjusted, number(p, "nonmedical-itemized-cap", "USD/year") + medical));
    if (before < standard) {
      throw new CoverageError(
        "elections.state",
        "Maine Schedule 2 line 7 is below the standard deduction; elect standard",
      );
    }
  }
  const deduction = phaseout(before, "deduction");
  const exemption = phaseout(
    dependentExemptions(
      input,
      number(p, "dependent-exemption", "USD/year"),
      number(p, "personal-exemption-per-adult", "USD/year"),
    ),
    "exemption",
  );
  return [
    makeBase(
      input,
      { ...income, deduction: deduction.remaining, exemptions: exemption.remaining },
      {
        deductionBeforePhaseout: before,
        deductionPhaseoutRatio: deduction.ratio,
        exemptionPhaseoutRatio: exemption.ratio,
        medicalDeduction: medical,
      },
    ),
  ];
};

export const massachusettsCareBase: StateBaseFormula = context => {
  const {
    input,
    program: { params: p },
  } = context;
  // Both input forms report benefits already excluded from federal wages under §129.
  const [excluded, other] = massachusettsExclusions(input);
  const limit = excluded || other ? number(p, "dependent-care-exclusion-maximum", "USD/year") : 0;
  const careAddback = excess(excluded, limit);
  if (other !== undefined && excess(other, limit) !== careAddback)
    throw new CoverageError(
      "excludedDependentCareBenefits",
      "Reconcile the entered and filed exclusions that change Massachusetts wages. See https://github.com/yuorme/tax-visualizer/issues/707.",
    );
  return massachusetts(context, careAddback);
};

export function massachusetts(context: BaseRuleContext, careAddback = 0) {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  const federalData = options.federalData;
  const p = program.params;
  const income = conformWages(input, conforming, "gross-wages");
  const { pension, exemptPension, ageBlind, reciprocal } = massachusettsAdjustments(
    input.filingUnit,
    input.jurisdictionInputs,
    program.program === "ma-resident-base-v2" ? p : undefined,
  );
  income.additions += careAddback + pension;
  income.adjustedGrossIncome += careAddback + pension;
  const fica = input.filingUnit.adults.map(adult => {
    const worker = input.workers.find(w => w.workerId === adult.id);
    if (!worker) throw new CoverageError("workers", "Missing adult wage base");
    if (!worker.socialSecurityWages && !worker.medicareWages) return 0;
    if (!federalData) throw new CoverageError("federalData", "Federal payroll data required for own FICA payments");
    const payments = calculateFederalPayroll({
      filingUnit: { ...input.filingUnit, adults: [adult] },
      workers: [worker],
      data: federalData,
    }).filter(line => line.id === "federal-social-security" || line.id === "federal-medicare");
    let total = 0;
    for (const line of payments) {
      if (line.status === "missing") throw new CoverageError("federalData.payroll", line.reason);
      if (line.amount === undefined) throw new CoverageError("federalData.payroll", "Required payroll amount missing");
      total += line.amount;
    }
    return Math.round(Math.min(total, number(p, "fica-medicare-deduction-per-worker-cap", "USD/year")));
  });
  const rent =
    input.quantities.tenure === "renter"
      ? Math.round(
          Math.min(
            (amount(input.jurisdictionInputs.annualQualifyingRent, "annualQualifyingRent") *
              number(p, "rent-percent", "percent")) /
              100,
            number(p, "rent-deduction-cap", "USD/year"),
          ),
        )
      : 0;
  const charity = Math.round(
    Math.min(
      amount(input.quantities.annualCharitableGifts, "gifts"),
      (income.adjustedGrossIncome * number(p, "charitable-2026-limit", "percent")) / 100,
    ),
  );
  const medical = federalMedical(context);
  const exemptions =
    number(p, `personal-${statusSuffix(context)}`, "USD/year") +
    dependentExemptions(input, number(p, "dependent-exemption", "USD/year")) +
    medical +
    ageBlind;
  return [
    makeBase(
      input,
      {
        ...income,
        deduction:
          reciprocal +
          fica.reduce((sum, own) => sum + own, 0) +
          rent +
          charity +
          number(p, "standard-deduction", "USD/year"),
        exemptions,
      },
      {
        ...(program.program === "ma-resident-base-v2" && {
          exemptPension,
          ageBlind,
          dependentExemption: dependentExemptions(input, number(p, "dependent-exemption", "USD/year")),
        }),
        ...(careAddback > 0 && { dependentCareWageAddback: careAddback }),
        ficaDeduction: fica.reduce((sum, own) => sum + own, 0),
        rentDeduction: rent,
        charityDeduction: charity,
        medicalExemption: medical,
        ...Object.fromEntries(fica.map((own, i) => [`ficaDeductionAdult${i}`, own])),
      },
    ),
  ];
}

export const rhodeIsland: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard"]);
  const p = program.params;
  const income = conformWages(input, conforming);
  if (program.program === "ri-resident-base-v2") {
    const retirement = rhodeIslandSubtraction(input, p);
    income.subtractions += retirement;
    income.adjustedGrossIncome -= retirement;
  }
  const steps = Math.ceil(
    excess(income.adjustedGrossIncome, number(p, "phaseout-agi-start", "USD/year")) /
      positive(p, "phaseout-step", "USD/year"),
  );
  const fraction =
    income.adjustedGrossIncome > number(p, "phaseout-end", "USD/year")
      ? 0
      : Math.max(0, (100 - steps * number(p, "phaseout-step-percent", "percent")) / 100);
  const perPerson = number(p, "personal-dependent-exemption", "USD/year");
  return [
    makeBase(
      input,
      {
        ...income,
        deduction: Math.round(number(p, `standard-${statusSuffix(context)}`, "USD/year") * fraction),
        exemptions: Math.round(dependentExemptions(input, perPerson, perPerson) * fraction),
      },
      { allowanceFraction: fraction },
    ),
  ];
};

export const vermont: StateBaseFormula = context => {
  const { input, program, programs } = context;
  requireElection(input.elections.state, ["standard"]);
  const component = programs.find(p => p.program === "vt-medical-deduction");
  if (!component) throw new CoverageError("vt-medical-deduction", "Required medical component missing");
  const q = component.params;
  const p = program.params;
  const income = conformWages(input, conforming);
  const retirement = vermontSubtraction(context);
  income.subtractions += retirement;
  income.adjustedGrossIncome -= retirement;
  const standard = number(p, `standard-${statusSuffix(context)}`, "USD/year") + additionalStandard(context);
  const perPerson = number(p, "personal-dependent-exemption", "USD/year");
  const exemptions = dependentExemptions(input, perPerson, perPerson);
  const eligible = !flag(q, "requires-federal-itemization") || input.elections.federal !== "standard";
  let medical = eligible ? federalMedical(context) : 0;
  medical -= flag(q, "subtract-standard-deduction") ? standard : 0;
  medical -= flag(q, "subtract-personal-exemptions") ? exemptions : 0;
  if (flag(q, "floor-at-zero")) medical = Math.max(0, medical);
  return [makeBase(input, { ...income, deduction: standard + medical, exemptions }, { medicalDeduction: medical })];
};

const newJerseyBase: StateBaseFormula = ({ input, program, options }) => {
  requireElection(input.elections.state, ["no-deduction"]);
  if (options.filing === "separate-on-one-return") throw new CoverageError("filing", "NJ follows the federal unit");
  const p = program.params;
  const income = conformWages(input, { section125: false, traditional401k: true, roth401k: false }, "gross-wages");
  const unit = input.filingUnit;
  const entered = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  const filed = federalLines(input).additionalLines.careExcludedBenefits;
  const taxable = unit.njTaxableCareBenefits;
  // The first W-2 is the total on a sole-worker return. On a joint return the second W-2 can add more.
  const first = unit.njFirstWorkerExcludedCareBenefits;
  const unfiledMaximum = first === undefined ? 0 : unit.adults.length === 1 ? first : Infinity;
  if (
    (taxable === undefined && Math.max(entered ?? filed ?? unfiledMaximum, filed ?? 0) > 0) ||
    (taxable !== undefined && taxable > Math.min(entered ?? Infinity, filed ?? Infinity))
  )
    throw new CoverageError(
      program.id,
      "Enter the NJ-taxable portion of excluded care benefits, including salary reductions and taxable employer contributions. See https://github.com/yuorme/tax-visualizer/issues/700.",
    );
  income.additions += taxable ?? 0;
  income.adjustedGrossIncome += taxable ?? 0;
  const retirement =
    program.program === "nj-resident-base-v2"
      ? njRetirement(input, p, Math.round(income.adjustedGrossIncome))
      : undefined;
  if (retirement) {
    const excluded = retirement.pensionExclusion + retirement.otherRetirementExclusion;
    income.additions += retirement.taxablePension;
    income.subtractions += excluded;
    income.adjustedGrossIncome = Math.max(
      0,
      Math.round(income.adjustedGrossIncome) + retirement.taxablePension - excluded,
    );
  }
  const taxablePremiums = input.workers.reduce((sum, w) => sum + w.section125Reduction, 0);
  const medical = Math.round(
    excess(
      medicalExpenses(input) + taxablePremiums,
      (income.adjustedGrossIncome * number(p, "medical-floor", "percent")) / 100,
    ),
  );
  const exemptions = dependentExemptions(
    input,
    number(p, "per-dependent", "USD/year"),
    number(p, "personal-per-adult", "USD/year"),
  );
  // N.J.S.A. 54A:3-1.1 uses age at year end. The editor records full-time status but
  // not the school or payment share. Disclose the estimate on the visitor's return.
  const students =
    program.program === "nj-resident-base-v2"
      ? unit.dependents.filter(
          d =>
            (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) &&
            d.fullTimeStudent &&
            d.age < number(p, "college-age-under", "years"),
        )
      : [];
  const collegeStart = students.length ? number(p, "assumed-college-start", "years") : 0;
  const college = students.filter(d => d.age >= collegeStart).length;
  const collegeExemption = college ? college * number(p, "additional-eligible-college-dependent", "USD/year") : 0;
  const jointOrHead =
    input.filingUnit.filingStatus === "married-filing-jointly" || input.filingUnit.filingStatus === "head-of-household";
  const threshold = number(p, `filing-threshold-${jointOrHead ? "joint-head" : "single-separate"}`, "USD/year");
  if (
    retirement &&
    unit.adults.some(federallyClaimable) &&
    (unit.filingStatus !== "single" ||
      unit.dependents.length ||
      unit.dependentCare ||
      unit.paScheduleDC ||
      income.adjustedGrossIncome > threshold)
  )
    throw new CoverageError("claimableAsDependent", "Resident dependent-filer treatment needs verification (#664)");
  return [
    makeBase(
      input,
      {
        ...income,
        deduction: medical + number(p, "standard-deduction", "USD/year"),
        exemptions: exemptions + (retirement?.additionalExemptions ?? 0) + collegeExemption,
      },
      {
        ...retirement,
        ...(students.length && {
          collegeExemption,
          collegeStart,
          collegeEnd: number(p, "college-age-under", "years") - 1,
          youngerStudents: students.length - college,
        }),
        medicalDeduction: medical,
        belowFilingThreshold: income.adjustedGrossIncome <= threshold ? 1 : 0,
        grossIncomeFilingThreshold: threshold,
      },
    ),
  ];
};

export const newJersey: StateBaseRuleWithCandidates = {
  calculate: newJerseyBase,
  candidates(context) {
    const { input } = context;
    const [base] = newJerseyBase(context);
    const ordinary: StateBaseCandidate = { filing: "federal-unit", bases: [base] };
    const housing = input.data.housingCredits;
    // A base-only projection still supplies line 39. P6c propagates a missing housing collection before scoring.
    if (housing.status !== "available") return [ordinary];
    const programs = housing.programs.filter(
      p =>
        (p.program === "nj-property-tax-election" || p.program === "nj-worksheet-h-v2") &&
        p.filingStatuses.includes(base.filingStatus),
    );
    if (programs.length !== 1) throw new CoverageError("nj-property-tax-election", "Expected one housing election");
    const [program] = programs;
    if (
      program.params["model-enabled"] === false ||
      program.params["modelled-at-launch"] === false ||
      program.params["not-yet-modelled"] === true
    ) {
      throw new CoverageError(program.id, "NJ housing election is disabled");
    }
    if (
      program.effective.from !== `${input.data.year}-01-01` ||
      program.effective.through !== `${input.data.year}-12-31`
    ) {
      throw new CoverageError(program.id, "Partial-year NJ housing elections are unsupported");
    }
    const propertyInput = { ...input, base };
    if (!newJerseyPropertyCredit(propertyInput, program)) return [ordinary];
    // Only the visitor's owner estimate needs the uncapped line 40a for its disclosure.
    const propertyTaxPaid = newJerseyPropertyTaxPaid(propertyInput, program);
    const payment: Record<string, number> =
      input.quantities.tenure === "owner" && input.jurisdictionInputs.visitorDefaults ? { propertyTaxPaid } : {};
    const deduction = Math.min(propertyTaxPaid, number(program.params, "deduction-cap", "USD/year"));
    // Worksheet H lists column A first and gives it precedence on an exact tie.
    const choices: StateBaseCandidate[] = [
      {
        filing: "federal-unit",
        bases: [
          {
            ...base,
            unitId: `${base.unitId}:nj-property-deduction`,
            deduction: base.deduction + deduction,
            taxableIncome: excess(base.taxableIncome, deduction),
            returnLines: {
              ...base.returnLines,
              ...payment,
              propertyTaxDeduction: deduction,
              propertyTaxCreditElected: 0,
            },
          },
        ],
      },
      {
        filing: "federal-unit",
        bases: [
          {
            ...base,
            unitId: `${base.unitId}:nj-property-credit`,
            returnLines: { ...base.returnLines, ...payment, propertyTaxDeduction: 0, propertyTaxCreditElected: 1 },
          },
        ],
      },
    ];
    return base.returnLines.belowFilingThreshold ? choices.slice(1) : choices;
  },
};
