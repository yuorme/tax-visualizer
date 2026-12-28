import type { FilingUnit } from "../../contracts/household.ts";
import type { FederalReturnLines, WorkerWageBases } from "../../contracts/stages.ts";
import type { FilingStatus } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, covered, type Fields, group, number, positive, program } from "./parameters.ts";

export function applicableCareRate(agi: number, status: FilingStatus, params: Fields) {
  const first = group(params["first-phase-down"], "first-phase-down");
  const second = group(params["second-phase-down"], "second-phase-down");
  const step = number(params, "rate-reduction-per-step", "fraction");
  const reduction = (start: number, width: number) => decimalProduct(step, Math.ceil(Math.max(0, agi - start) / width));
  const firstRate = Math.max(
    number(params, "intermediate-rate-floor", "fraction"),
    decimalSum(
      number(params, "maximum-rate", "fraction"),
      -reduction(number(first, "agi-start", "USD/year"), positive(first, "income-step", "USD/year")),
    ),
  );
  return Math.max(
    number(params, "minimum-rate", "fraction"),
    decimalSum(firstRate, -reduction(byStatus(second, "agi-start", status), byStatus(second, "income-step", status))),
  );
}

/** Invert current-year line 9a's whole-dollar rounding. A positive, uncapped line 11 also fixes line 9a. */
export function creditExpenseBounds(federal: FederalReturnLines, rate: number): readonly [number, number] {
  const { careTentativeCredit, dependentCareCredit } = federal.additionalLines;
  const tentative =
    careTentativeCredit ??
    (dependentCareCredit > 0 && dependentCareCredit < federal.taxBeforeCredits ? dependentCareCredit : undefined);
  const percent = Math.round(rate * 100);
  const firstBasis = (credit: number) => Math.max(0, Math.ceil((credit * 100 - 50) / percent));
  return [
    firstBasis(tentative ?? dependentCareCredit ?? 0),
    tentative === undefined ? Infinity : firstBasis(tentative + 1) - 1,
  ];
}

type CarePerson = NonNullable<FilingUnit["dependentCare"]>["persons"][number];

export function netCareExpense(person: CarePerson) {
  return typeof person.netExpenses === "number"
    ? person.netExpenses
    : decimalSum(...person.netExpenses.map(payment => payment.amountPaid));
}

type Dependent = FilingUnit["dependents"][number];

export function careResidence(child: Dependent, halfYear: number, attested?: boolean) {
  if (attested !== undefined) return attested;
  if (child.monthsInHome > halfYear) return true;
  if (child.age !== 0) return child.monthsInHome === halfYear ? undefined : false;
  const birthMonth = child.dcChildCare?.birthMonth;
  if (birthMonth === undefined) return undefined;
  const monthsAlive = halfYear * 2 - birthMonth + 1;
  // Home time is in completed months. Life can include a partial birth month, and home time a partial last month.
  if (child.monthsInHome * 2 > monthsAlive) return true;
  if ((child.monthsInHome + 1) * 2 < monthsAlive - 1) return false;
  return undefined;
}

// Keep the annual worksheet off the entered claim. In particular, a zero on line 2
// says nothing about attendance, provider, reimbursement or age when services were paid.
const annualCare = Symbol("Form 2441 annual people");
type CareRoster = {
  persons: CarePerson[];
  possible: Dependent[];
  birthdays: Dependent[];
  unresolvedBirthday: boolean;
  newborns: Dependent[];
};
type PreparedUnit = FilingUnit & { [annualCare]?: CareRoster };

function resolveCarePeople(unit: FilingUnit, params: Fields, visitor = false): CareRoster {
  const ageLimit = number(params, "qualifying-child-age-exclusive", "years");
  const half = number(params, "ordinary-half-year-months", "months");
  const children = new Map(unit.dependents.map(d => [d.id, d]));
  const persons: CarePerson[] = [];
  const possible: Dependent[] = [];
  const birthdays: Dependent[] = [];
  let unresolvedBirthday = false;
  const newborns: Dependent[] = [];
  function include(child: Dependent, row?: CarePerson) {
    if (child.providedOverHalfOwnSupport) return;
    // §21(b)(1)(A) requires a §152(c) relationship even for a named recipient.
    // A supported relative can still qualify under the separate incapacity test.
    if (child.relationship === "other" && !row?.incapableOfSelfCare) return;
    const resident = careResidence(child, half, row?.residenceTestMet);
    if (resident === false) return;
    // A named claim attests identity, custody and (for a newborn) time alive.
    // Neither an SSN nor an exemption release alone decides §21 eligibility.
    const identified =
      row || child.childTaxCreditQualifyingChild || child.otherDependentCreditEligible || child.eitcQualifyingChild;
    const incapable = row?.incapableOfSelfCare;
    const birthday = child.age === ageLimit && !incapable;
    const january =
      child.januaryFirstBirthday ?? (row?.orAgeOnJanuary1 === undefined ? undefined : row.orAgeOnJanuary1 === ageLimit);
    if (!incapable && (child.age > ageLimit || (birthday && january))) {
      if (!row && child.permanentlyDisabled) possible.push(child);
      return;
    }
    // Resolve the birthday independently of identity and residence. A later
    // birthday alone cannot give an unclaimed child a second place on line 2.
    if (birthday && january === undefined && (!row || row.ageAtCare >= ageLimit)) {
      if (!visitor) {
        unresolvedBirthday = true;
        possible.push(child);
        return;
      }
      birthdays.push(child);
    }
    if (!identified || (resident === undefined && (child.age !== 0 || (!row && !visitor)))) {
      possible.push(child);
      return;
    }
    if (resident === undefined && !row) newborns.push(child);
    if (!row) {
      persons.push({ personId: child.id, ageAtCare: child.age, netExpenses: 0 });
    } else {
      // A later service cannot erase earlier qualifying days or contribute a fee for them.
      persons.push(!incapable && row.ageAtCare >= ageLimit ? { ...row, netExpenses: 0 } : row);
    }
  }
  for (const row of unit.dependentCare?.persons ?? []) {
    const child = children.get(row.personId);
    if (child) {
      children.delete(child.id); // A failed named test must never fall through to the roster.
      include(child, row);
    } else if (row.residenceTestMet !== false) {
      const spouse = unit.adults.some(a => a.id === row.personId);
      if (
        spouse ? unit.adults.length > 1 && row.incapableOfSelfCare : row.incapableOfSelfCare || row.ageAtCare < ageLimit
      )
        persons.push(row);
    }
  }
  for (const child of children.values()) include(child);
  return { persons, possible, birthdays, unresolvedBirthday, newborns };
}

/** Run once on the parsed household. Column and election copies share this year's facts. */
export function prepareCare(unit: PreparedUnit, data: FederalData, visitor: boolean) {
  if (!unit.dependentCare?.persons.length) return;
  // Missing parameters still go through the federal stage's coverage handling.
  const result = covered(() => {
    const { params } = program(data, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
    return resolveCarePeople(unit, params, visitor);
  });
  if (result.status !== "complete") return;
  unit[annualCare] = result.value;
  return result.value;
}

export function annualCarePeople(unit: PreparedUnit) {
  return unit[annualCare]?.persons;
}

export function assumedCareBirthday(unit: PreparedUnit, id: string) {
  return unit[annualCare]?.birthdays.some(child => child.id === id);
}

export function careRoster(unit: PreparedUnit, params: Fields) {
  return unit[annualCare] ?? resolveCarePeople(unit, params);
}

export function section21Persons(unit: PreparedUnit, params: Fields) {
  const care = unit.dependentCare;
  // State source tracking records the §21 eligibility test for empty claims too.
  number(params, "qualifying-child-age-exclusive", "years");
  if (!care?.persons.length) return care?.persons;
  if (unit[annualCare]) return unit[annualCare].persons;
  // Standalone state stages may have a filed return. Match only named entries to its operands.
  return resolveCarePeople(unit, params).persons.filter(p => care.persons.some(row => row.personId === p.personId));
}

export function section21Expenses(unit: FilingUnit, params: Fields) {
  return section21Persons(unit, params)?.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses ?? [];
}

type DeemedMonth = NonNullable<NonNullable<FilingUnit["dependentCare"]>["deemedEarningsMonths"]>[number];

// Bounds on one worker's annual earnings for the selected worksheet. A missing split of annual pay
// can only change the supplement for months whose actual pay was not entered.
function workerEarnings(wages: number, entries: DeemedMonth[], floor: number, reason: "incapable" | undefined) {
  const recorded = entries.filter(m => m.actualEarnedIncome !== undefined);
  const remaining = decimalSum(wages, -decimalSum(...recorded.map(m => m.actualEarnedIncome ?? 0)));
  if (remaining < 0)
    throw new CoverageError("deemedEarningsMonths", "Monthly earnings exceed the worker's annual earned income");

  function bound(upper: boolean) {
    const counted = entries.filter(m => !reason || m.reason === reason || (upper && m.reason === undefined));
    const supplements = counted.map(m => Math.max(0, floor - (m.actualEarnedIncome ?? 0)));
    const missing = counted.filter(m => m.actualEarnedIncome === undefined).length;
    // To minimize supplements, distribute remaining pay across these months up to each floor.
    // To maximize them, put it outside these months, or in one month if the whole year is accounted for.
    let offset = Math.min(remaining, missing * floor);
    if (upper) {
      const mustAllocateHere = missing > 0 && recorded.length + missing === 12;
      offset = mustAllocateHere ? Math.min(remaining, floor) : 0;
    }
    return Math.round(decimalSum(wages, ...supplements, -offset));
  }
  return { lower: bound(false), upper: bound(true) };
}

// Pub. 503 and NY §606(c-2) include disability pay reported as employee compensation.
export function careEarnings(unit: FilingUnit, worker: WorkerWageBases) {
  return decimalSum(worker.federalIncomeWages, unit.adults.find(a => a.id === worker.workerId)?.disabilityLine1h ?? 0);
}

export function deemedCareAdults(unit: FilingUnit) {
  const incapable = new Set(
    unit.dependentCare?.persons.filter(p => p.incapableOfSelfCare && p.residenceTestMet !== false).map(p => p.personId),
  );
  return { incapable, eligible: unit.adults.filter(a => a.careFullTimeStudent || incapable.has(a.id)) };
}

export function careEarningsBounds(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  personCount: number,
  params: Fields,
  reason?: "incapable",
) {
  const care = unit.dependentCare;
  const months = care?.deemedEarningsMonths;
  const floor = number(
    group(params["deemed-earned-income-monthly-minimum"], "deemed-earned-income-monthly-minimum"),
    personCount === 1 ? "one-person" : "two-or-more-persons",
    "USD/month",
  );
  const { incapable, eligible } = deemedCareAdults(unit);
  const limits = workers.map(worker => {
    const earnings = careEarnings(unit, worker);
    if (months)
      return workerEarnings(
        earnings,
        months.filter(m => m.workerId === worker.workerId),
        floor,
        reason,
      );
    const wages = Math.round(earnings);
    const adult = eligible.find(a => a.id === worker.workerId);
    if (unit.adults.length !== 2 || !adult || (reason && !incapable.has(adult.id)))
      return { lower: wages, upper: wages };
    // Status alone establishes a minimum, without assigning any particular service or qualifying month.
    // A competing spouse may take the same month. Oregon also needs to distinguish overlapping reasons.
    let guaranteed = 0;
    if (eligible.length === 1 && !(reason && adult.careFullTimeStudent)) {
      guaranteed = adult.careFullTimeStudent
        ? number(params, "full-time-student-minimum-months", "months") * floor
        : floor;
    }
    return { lower: Math.max(wages, guaranteed), upper: Infinity };
  });
  const lower = Math.min(...limits.map(l => l.lower));
  const upper = Math.min(...limits.map(l => l.upper));
  return { lower, upper };
}

function missingMonths(unit: FilingUnit, issue: number) {
  return new CoverageError(
    "deemedEarningsMonths",
    (unit.dependentCare?.deemedEarningsMonths
      ? "Complete the monthly pay or month reason that affects the care expense basis."
      : "Enter the full list of qualifying student or incapacity months to determine the care expense basis.") +
      ` See https://github.com/yuorme/tax-visualizer/issues/${issue}.`,
  );
}

export function careEarnedIncomeLimit(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  personCount: number,
  params: Fields,
  expenseLimit: number,
  reason?: "incapable",
  issue = 669,
) {
  const { lower, upper } = careEarningsBounds(unit, workers, personCount, params, reason);
  if (Math.min(lower, expenseLimit) !== Math.min(upper, expenseLimit)) throw missingMonths(unit, issue);
  // When the expense ceiling binds, the lower bound suffices. States with a different ceiling check their own basis.
  return lower;
}

export function careExpenseLimit(unit: FilingUnit, expenses: readonly number[], params: Fields) {
  const netExpenses = decimalSum(...expenses);
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const category = expenses.length === 1 ? "one-person" : "two-or-more-persons";
  const cap = number(params, `expense-limit-${category}`, "USD/year");
  const expenseLimit = Math.min(Math.round(netExpenses), Math.max(0, cap - excluded));
  return { netExpenses, excluded, expenseLimit };
}

/** Part II, current-year services. Enter net payments; Part III line 28 separately reduces the ceiling. */
export function form2441(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  agi: number,
  tax: number,
  data: FederalData,
  eligibleExpenses?: readonly number[],
) {
  const care = unit.dependentCare;
  const legacy = care ? undefined : unit.paScheduleDC;
  if (!care && unit.dependents.some(child => child.dcChildCare?.payments?.some(payment => payment.amountPaid > 0)))
    throw new CoverageError(
      "dependentCare",
      "Identify work-related expenses from the saved DC payments in the shared claim, or enter an empty persons list to confirm none qualify for Form 2441. See #679 (https://github.com/yuorme/tax-visualizer/issues/679).",
    );
  if (!care && !legacy) return;
  const params = program(data, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  if (params.modelled !== true) throw new CoverageError("dependentCare", "Care credit parameters are inactive");
  const roster = !eligibleExpenses && care?.persons.length ? careRoster(unit, params) : undefined;
  const expenses = eligibleExpenses ?? roster?.persons.map(netCareExpense) ?? legacy?.qualifyingExpenses ?? [];
  if (!expenses.length) return;
  const { netExpenses, excluded, expenseLimit } = careExpenseLimit(unit, expenses, params);
  const saved = legacy?.earnedIncomeLimit;
  const { lower, upper } =
    saved === undefined ? careEarningsBounds(unit, workers, expenses.length, params) : { lower: saved, upper: saved };
  const basis = Math.min(expenseLimit, lower);
  const maximumBasis = Math.min(expenseLimit, upper);
  // A strict worksheet must not decide a material January 1 question by omission.
  if (expenses.length === 1 && roster?.unresolvedBirthday) {
    const higher = careExpenseLimit(unit, [...expenses, 0], params).expenseLimit;
    const earnings = careEarningsBounds(unit, workers, 2, params);
    if (Math.min(higher, earnings.lower) !== basis || Math.min(higher, earnings.upper) !== maximumBasis)
      throw new CoverageError(
        "dependentCare.persons",
        "Confirm whether the child was under the age limit for any day of the year. https://github.com/yuorme/tax-visualizer/issues/692",
      );
  }
  const rate = applicableCareRate(Math.round(agi), unit.filingStatus, params);
  const tentative = Math.round(decimalProduct(basis, rate));
  const maximumTentative = Math.round(decimalProduct(maximumBasis, rate));
  // Lines 6, 9a and 11 are monotone. Rounding or the liability limit can settle a later line first.
  const allowed = Math.min(tax, tentative);
  if (allowed !== Math.min(tax, maximumTentative)) throw missingMonths(unit, 669);
  return {
    careQualifyingPersons: expenses.length,
    careNetExpenses: netExpenses,
    careExcludedBenefits: excluded,
    ...(lower === upper && { careEarnedIncomeLimit: lower }),
    ...(basis === maximumBasis && { careExpenseBasis: basis }),
    ...(tentative === maximumTentative && { careTentativeCredit: tentative }),
    dependentCareCredit: allowed,
  };
}
