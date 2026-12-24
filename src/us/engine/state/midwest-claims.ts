import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit } from "../../contracts/household.ts";
import type { JurisdictionInputs, WorkerWageBases } from "../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { CoverageError, covered, group, number, program } from "../federal/parameters.ts";
import { benefitStatements, hasBenefitStatements, minimumBox5AtRate, taxableBenefitTotal } from "../federal/seniors.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Facts = JurisdictionInputs;
type Variation = { gap: CoverageGap; apply: Iterable<(facts: Facts) => Facts>; stopAtMaterial?: boolean };

export function variation(path: string, reason: string, ...alternatives: Partial<Facts>[]): Variation {
  return { gap: { path, reason }, apply: alternatives.map(change => facts => ({ ...facts, ...change })) };
}

// Compare applied dollars after all nonrefundable limits, including combinations
// where one fact can matter only after another changes. Keep the common case first.
export function compareClaims<T>(
  inputs: Facts,
  changes: Variation[],
  price: (facts: Facts) => Covered<T>,
  score: (value: T, facts: Facts) => number,
): Covered<T> {
  const baseline = price(inputs);
  if (!changes.length || baseline.status === "incomplete") return baseline;
  const variants = [inputs];
  const scores = [score(baseline.value, inputs)];
  let low = scores[0],
    high = low;
  const gaps = new Map<string, CoverageGap>();
  for (const { gap, apply, stopAtMaterial } of changes) {
    const count = variants.length;
    for (const change of apply)
      for (let i = 0; i < count; i++) {
        const facts = change(variants[i]);
        const next = price(facts);
        if (next.status === "incomplete") return next;
        const value = score(next.value, facts);
        variants.push(facts);
        scores.push(value);
        if (value !== scores[i]) gaps.set(gap.path, gap);
        low = Math.min(low, value);
        high = Math.max(high, value);
        // A gross assessment can be large. Stop once the signed range proves a gap.
        if (stopAtMaterial && decimalSum(high, -low) > materiality.annualTaxUsd)
          return { status: "incomplete", gaps: [...gaps.values()] };
      }
  }
  // Worksheet B rounding can reverse the direction inside the payment range.
  if (inputs.wiScheduleITaxes === "minimum" && low !== high) {
    gaps.delete(scheduleITaxesGap.path);
    return { status: "incomplete", gaps: [scheduleITaxesGap, ...gaps.values()] };
  }
  return decimalSum(high, -low) > materiality.annualTaxUsd
    ? { status: "incomplete", gaps: [...gaps.values()] }
    : baseline;
}

// Schedule H can subtract up to Box 4 (gross less net), including amounts
// beyond this year's receipts. A missing split with zero taxable has no floor.
function maximumHomesteadRepayment(unit: FilingUnit, data: JurisdictionData) {
  const statements = benefitStatements(unit);
  const gross = decimalSum(...statements.map(b => b.gross));
  const taxable = taxableBenefitTotal(unit);
  const knownNet = decimalSum(taxable, ...statements.map(b => b.nontaxable ?? 0));
  if (statements.every(b => b.nontaxable !== undefined)) return decimalSum(gross, -knownNet);
  const open = statements.some(b => !b.taxable && b.nontaxable === undefined);
  if (open && !taxable) return Infinity;
  const limits = data.federalBenefitLimits;
  const floor = limits ? minimumBox5AtRate(taxable, gross, number(limits, "upper-rate", "fraction")) : taxable;
  return decimalSum(gross, -Math.max(floor, open ? 0 : knownNet));
}

export const scheduleITaxesGap: CoverageGap = {
  path: "itemizedIncomeOrSalesTax",
  reason: "Wisconsin Schedule I needs uncapped income or sales tax paid",
};

/** Retry only when Schedule I actually needs the missing payment. Cross both ends with every open fact. */
export function compareFiledClaims<T>(...args: Parameters<typeof compareClaims<T>>): Covered<T> {
  const result = compareClaims(...args);
  const [inputs, changes, price, score] = args;
  const { path, reason } = scheduleITaxesGap;
  if (result.status === "complete" || !result.gaps.some(g => g.path === path)) return result;
  return compareClaims(
    { ...inputs, wiScheduleITaxes: "minimum" },
    [...changes, variation(path, reason, { wiScheduleITaxes: "unlimited" })],
    price,
    score,
  );
}

export function wisconsinClaims(
  unit: FilingUnit,
  owner: boolean,
  data: JurisdictionData,
  inputs: Facts,
  federal?: FederalData,
) {
  return covered(() => {
    const changes: Variation[] = [];
    const housing = data.housingCredits;
    const h = housing.status === "available" && housing.programs.find(p => p.program === "wi-homestead-v2");
    if (!h) return changes;
    const repayment = maximumHomesteadRepayment(unit, data);
    const path = "wiPriorHomesteadRepayment";
    if ((unit.wiPriorHomesteadRepayment ?? 0) > repayment)
      throw new CoverageError(path, "Prior Schedule H benefits repaid cannot exceed total benefit repayments");
    if (repayment > 0 && unit.wiPriorHomesteadRepayment === undefined)
      changes.push(
        variation(path, "Benefits repaid from prior Wisconsin homestead claims can change Schedule H (#866)", {
          wiHomesteadRepaymentBound: Number.isFinite(repayment) ? repayment : "unbounded",
        }),
      );
    const { adults } = unit;
    const blind = adults.some(a => a.legallyBlind);
    const age = number(h.params, "unearned-eligibility-age", "years");
    const ageEligible = adults.some(a => attainedAge(a) >= age);
    const retirement =
      ageEligible ||
      blind ||
      unit.wiHomesteadDisabled ||
      adults.some(a => a.annualQualifyingPension) ||
      hasBenefitStatements(unit);
    const assumed = owner ? inputs.seniorLaunchParcel || inputs.wiLaunchClaims : inputs.wiLaunchClaims;
    if (adults.some(a => a.legallyBlind && a.grossAnnualWages && a.wiBlindTransport === undefined))
      changes.push(
        variation("wiBlindTransport", "Enter qualifying transportation or zero under Retirement (#696)", {
          wiMaximumTransport: true,
        }),
      );
    // The Schedule H formula applies this endpoint only when Box 1 earned income is zero.
    if (!ageEligible && unit.wiHomesteadDisabled === undefined && !assumed)
      changes.push(
        variation("wiHomesteadDisabled", "Confirm disability for Schedule H under Home (#794)", {
          wiDisabledClaim: true,
        }),
      );
    if (!owner && unit.wiRentIncludesHeat === undefined && !assumed)
      changes.push(
        variation("wiRentIncludesHeat", "Confirm whether rent includes heat under Home (#794)", {
          wiSeparateHeat: true,
        }),
      );
    if (unit.wiAdditionalHomesteadIncome === undefined && !assumed)
      changes.push(
        variation(
          "wiAdditionalHomesteadIncome",
          "Enter additional Schedule H receipts including pension basis or zero under Home (#794)",
          { wiNoHomestead: true },
        ),
      );
    if (owner && retirement && !assumed && inputs.wiPropertyTaxPaid === undefined) {
      const school = housing.programs.find(p => p.program === "wi-school-property-v2");
      if (school) {
        const schoolLimit = number(school.params, "maximum", "USD/year") / number(school.params, "rate", "fraction");
        const salt = federal
          ? group(
              program(federal, "incomeTax", "us-federal-itemized-deductions-v1", unit.filingStatus).params.salt,
              "salt",
            )
          : undefined;
        const maximum = salt ? Math.max(schoolLimit, number(salt, "maximum-deduction", "USD/year")) : schoolLimit;
        changes.push(
          variation(
            "wiPropertyTaxPaid",
            "Enter property tax paid during the year after refunds, or zero, under Home (#794)",
            { wiPropertyTaxPaid: 0 },
            { wiPropertyTaxPaid: maximum },
          ),
        );
      }
    }
    // A filed Form 1 uses paid tax. Only Schedule H reads the net assessment,
    // and its award is nondecreasing from zero to the entered gross amount.
    const bill = inputs.annualOwnerTax;
    if (
      !federal &&
      owner &&
      !inputs.propertyReliefAlreadyIncluded &&
      bill.status === "available" &&
      bill.origin === "User-entered" &&
      bill.value > 0
    )
      changes.unshift(
        variation("annualPropertyBill", "Enter the net Wisconsin assessment after assessor credits (#794)", {
          annualOwnerTax: { ...bill, value: 0 },
        }),
      );
    return changes;
  });
}

const benefitReason = "Enter nontaxable benefits for the Minnesota retirement and marriage worksheets (#696)";

export function minnesotaClaims(unit: FilingUnit, owner: boolean, inputs: Facts) {
  const changes: Variation[] = [];
  // Line 6 is one joint subtraction. The formula already recognizes either
  // spouse's age, blindness and qualifying pay, even on the no-claim branch.
  if (!owner && unit.mnRenterDisabled === undefined && inputs.mnDisabledClaim === undefined)
    changes.push(
      variation("mnRenterDisabled", "Confirm either spouse's renter disability claim under Home (#794)", {
        mnDisabledClaim: true,
      }),
    );
  if (
    unit.adults.length === 2 &&
    unit.adults.every(a => a.socialSecurityBenefits?.gross) &&
    unit.adults.some(a => a.socialSecurityBenefits?.nontaxable === undefined)
  )
    changes.push(variation("nontaxable", benefitReason, { mnMarriageBound: "maximum" }));
  return changes;
}

// The ledger adds the charge outside the election. An interior dollar can
// move an itemized deduction into a cheaper tax-table row before the next bill.
export function smallBill(inputs: Facts, repriceGross = false): Variation[] {
  const bill = inputs.annualOwnerTax;
  if (
    inputs.propertyReliefAlreadyIncluded ||
    inputs.mnHomesteadRefundReceived ||
    bill.status !== "available" ||
    bill.origin !== "User-entered" ||
    bill.value <= 0 ||
    (!repriceGross && bill.value > materiality.annualTaxUsd)
  )
    return [];
  // Price zero against the gross baseline first, then each interior payment.
  const apply = function* () {
    for (let n = 0; n < bill.value; n++) {
      const value = n;
      yield (facts: Facts) => ({ ...facts, annualOwnerTax: { ...bill, value } });
    }
  };
  return [
    {
      gap: { path: "annualPropertyBill", reason: "Enter the property bill after relief under Home (#794)" },
      apply: apply(),
      stopAtMaterial: repriceGross,
    },
  ];
}

// Only the documented launch assessment is known to predate the payment year.
export function neHomesteadAge(unit: FilingUnit, data: JurisdictionData, lag = 0) {
  const h = data.housingCredits;
  const ptc = h.status === "available" && h.programs.find(p => p.program === "ne-form-ptc-v1");
  return !!ptc && unit.adults.some(a => a.age - 1 - lag >= number(ptc.params, "homestead-age", "years"));
}

export function retirementBounds(unit: FilingUnit, inputs: Facts, state: string, workers?: readonly WorkerWageBases[]) {
  const mn = state === "US-MN";
  const { adults } = unit;
  const changes: Variation[] = [];
  let common: Facts = { ...inputs, midwestClaimBound: true };
  if (state === "US-NE") {
    const missing = adults.filter(
      a =>
        a.neRetiredPublicSafety !== false &&
        (a.neRetiredPublicSafety === undefined || a.neEligibleHealthPremium === undefined) &&
        (workers?.find(w => w.workerId === a.id)?.healthPremiumTreatment ?? a.healthPremiumTreatment) === "after-tax",
    );
    if (missing.length) {
      const service = missing.some(a => a.neRetiredPublicSafety === undefined);
      changes.push(
        variation(
          service ? "neRetiredPublicSafety" : "neEligibleHealthPremium",
          service
            ? "Confirm qualifying retired firefighter or law enforcement service on Retirement (#696)"
            : "Enter eligible premiums after federal exclusions on Retirement (#696)",
          { neAssumeQualifiedService: true },
        ),
      );
    }
  }
  if (state === "US-KS" || state === "US-NE" || !inputs.ordinaryPrivatePension) {
    for (const a of adults) {
      const kind = state === "US-KS" ? a.ksPension : state === "US-NE" ? a.nePension : mn ? a.mnPension : a.wiPension;
      const portion = state === "US-KS" ? a.ksExemptPension : state === "US-NE" ? a.neExemptPension : undefined;
      if (!a.annualQualifyingPension || kind || portion !== undefined) continue;
      common = { ...common, midwestPensions: { ...common.midwestPensions, [a.id]: "ordinary" } };
      const kinds = mn ? (["military", "railroad", "public"] as const) : (["military"] as const);
      changes.push({
        gap: { path: "annualQualifyingPension", reason: "Classify each pension for this state on Retirement (#696)" },
        apply: kinds.map(kind => facts => ({ ...facts, midwestPensions: { ...facts.midwestPensions, [a.id]: kind } })),
      });
    }
  }
  if (state === "US-KS" && changes.length)
    changes.push(
      variation(
        "ksPropertyClaim",
        "Supply Kansas refund history and receipts (#794)",
        { ksSettlementBound: "least" },
        { ksSettlementBound: "greatest" },
      ),
    );
  if (mn && benefitStatements(unit).some(b => b.nontaxable === undefined)) {
    common = { ...common, mnMaximumBox5: false, mnMarriageBound: "minimum" };
    changes.push(variation("nontaxable", benefitReason, { mnMaximumBox5: true }));
  }
  return { common, changes };
}
