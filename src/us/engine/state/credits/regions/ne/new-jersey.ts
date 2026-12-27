import { type FilingUnit, outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import { seniorResidenceExample } from "../../../../../data/senior-residences.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, number } from "../../shared.ts";
import type { CreditInput, CreditResult } from "../../types.ts";

export function njOwnerCap(p: Fields, gross: number) {
  return gross <= number(p, "owner-full-income-through", "USD/year")
    ? number(p, "owner-full-cap", "USD/year")
    : gross <= number(p, "owner-reduced-income-through", "USD/year")
      ? number(p, "owner-reduced-cap", "USD/year")
      : 0;
}

export function njExample() {
  const residence = seniorResidenceExample("US-NJ");
  if (!residence?.njClaims) throw new CoverageError("njClaims", "Missing NJ prior-year example (#794)");
  return { ...residence, ...residence.njClaims };
}

declare module "../../../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    njHistory?: ReturnType<typeof njBillHistory>;
  }
}

// Worksheet H uses eligibility for the current year. Cash received now
// depends on the two earlier PAS years. Restore any embedded amount once.
export function njBillHistory(
  data: JurisdictionData,
  u: FilingUnit,
  levy: number,
  scale: (value: number) => number,
  wages: number,
) {
  const set = data.housingCredits;
  const rule = set.status === "available" && set.programs.find(p => p.id === "nj-senior-property-programs");
  if (!rule) throw new CoverageError("nj-senior-property-programs", "Missing NJ Freeze parameters");
  const facts = njExample();
  const currentLimit = number(rule.params, "senior-freeze-income-2025", "USD/year");
  facts.tax2024 = scale(facts.tax2024);
  facts.tax2025 = scale(facts.tax2025);
  facts.baseTax = scale(facts.baseTax);
  // PAS-1 a–e starts at NJ-1040 line 27, before the retirement
  // exclusion. Line 20b basis is not an addition. Of the separate
  // additions only SSA-1099 benefits are present in this example.
  const line20a = Math.round(
    decimalSum(
      ...u.adults.map(a =>
        typeof a.njTaxablePension === "number" ? a.njTaxablePension : (a.annualQualifyingPension ?? 0),
      ),
    ),
  );
  const line27 = Math.round(decimalSum(wages, u.njTaxableCareBenefits ?? 0)) + line20a;
  const income = decimalSum(line27, ...u.adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
  facts.income2024 = Math.max(facts.income2024, income);
  facts.income2025 = Math.max(facts.income2025, income);
  const worksheetH = facts.income2025 <= currentLimit ? facts.baseTax : levy;
  return { facts, worksheetH, currentLimit };
}

function priorElection(input: CreditInput, facts: ReturnType<typeof njExample>, rule: Fields, anchor: Fields) {
  const housing = input.data.housingCredits;
  const election = housing.status === "available" && housing.programs.find(p => p.program === "nj-worksheet-h-v2");
  if (!election) throw new CoverageError("njWorksheetH", "Missing NJ property election");
  const frozen =
    facts.income2024 <= number(rule, "senior-freeze-income-2024", "USD/year") &&
    facts.income2025 <= number(rule, "senior-freeze-income-2025", "USD/year");
  const eligible = Math.round(frozen ? facts.baseTax : facts.tax2025);
  const deduction = Math.min(eligible, number(election.params, "deduction-cap", "USD/year"));
  const tax = (amount: number) => {
    const taxableIncome = Math.max(0, facts.gross2025 - input.base.exemptions - amount);
    const result = calculateStateSchedule({
      ...input,
      base: {
        ...input.base,
        adjustedGrossIncome: facts.gross2025,
        taxableIncome,
        returnLines: {
          ...input.base.returnLines,
          belowFilingThreshold: Number(facts.gross2025 <= input.base.returnLines.grossIncomeFilingThreshold),
        },
      },
    });
    if (result.status === "incomplete")
      throw new CoverageError("njPropertyPayments", "Missing NJ schedule for prior election");
    return result.value.taxBeforeCredits;
  };
  return decimalSum(tax(0), -tax(deduction)) < number(anchor, "unclaimed-property-credit", "USD/year");
}

// Full-year taxable home, no other municipal credits. The two claim years
// have independent caps. A 2025 Stay award is not cash received in 2026.
export function njPayments(
  anchor: Fields,
  p: Fields,
  facts: ReturnType<typeof njExample>,
  age: number,
  owner: boolean,
) {
  const senior = number(p, "staynj-age-minimum", "years");
  const prior = age - 1 >= senior;
  const unclaimedCredit = (claimed: boolean) =>
    prior && !claimed ? number(anchor, "unclaimed-property-credit", "USD/year") : 0;
  if (!owner)
    return {
      anchor:
        facts.gross2025 <= number(anchor, "tenant-income-through", "USD/year")
          ? prior
            ? number(p, "anchor-age65-tenant", "USD/year") + unclaimedCredit(facts.tenantCreditClaimed)
            : number(anchor, "tenant-award", "USD/year")
          : 0,
      freeze: 0,
      stay: 0,
    };
  const eligible =
    (prior || facts.priorDisability) &&
    facts.income2024 <= number(p, "senior-freeze-income-2024", "USD/year") &&
    facts.income2025 <= number(p, "senior-freeze-income-2025", "USD/year");
  const freeze = eligible ? Math.max(0, facts.tax2025 - facts.baseTax) : 0;
  const award = njOwnerCap(anchor, facts.gross2025);
  const payment = award ? Math.min(award + unclaimedCredit(facts.ownerCreditClaimed), facts.tax2025 - freeze) : 0;
  let stay = 0;
  if (age - 2 >= senior && facts.income2024 < number(p, "staynj-original-income-below", "USD/year")) {
    const previous = njOwnerCap(anchor, facts.gross2024);
    const supplement = previous ? number(p, "anchor-age65-supplement", "USD/year") : 0;
    const reimbursement =
      facts.income2024 <= number(p, "senior-freeze-income-2024", "USD/year")
        ? Math.max(0, facts.tax2024 - facts.baseTax)
        : 0;
    const target = Math.min(
      number(p, "staynj-original-cap", "USD/year"),
      decimalProduct(facts.tax2024, number(p, "staynj-original-property-share", "percent"), 0.01),
    );
    stay = decimalProduct(
      Math.max(0, target - previous - supplement - reimbursement),
      number(p, "staynj-2026-payment-fraction", "percent"),
      0.01,
    );
  }
  return { anchor: payment, freeze, stay };
}

// Neither current wages nor current disability status rules out a prior SSDI or railroad award.
export function possiblePriorFreeze(a: FilingUnit["adults"][number]) {
  return a.njPriorDisability ?? !!(a.socialSecurityBenefits?.gross || a.railroadEquivalentBenefits?.gross);
}

export function njPriorPayments(input: CreditInput, portion: "anchor" | "senior"): CreditResult | undefined {
  const u = input.filingUnit;
  const owner = input.quantities.tenure === "owner";
  const possiblePtr = u.adults.some(a => a.njPriorDisability || (owner && possiblePriorFreeze(a)));
  const senior = u.adults.some(a => outsideWorkingAgeCoverage(a) || a.njDisabled);
  if (u.njPropertyPayments !== undefined) {
    // Keep a working owner's separate ANCHOR on its own credit line
    // when confirmed. The combined line settles any embedded advance.
    const j = input.jurisdictionInputs;
    const anchorOnly = owner && j.visitorDefaults && !senior && !possiblePtr && !j.njEmbeddedRelief;
    return portion === (anchorOnly ? "anchor" : "senior")
      ? { amount: u.njPropertyPayments, assumption: "Combined ANCHOR, Senior Freeze and Stay NJ payment." }
      : { amount: 0 };
  }
  if (!possiblePtr && !senior) return;
  const j = input.jurisdictionInputs;
  if (!(owner ? j.seniorLaunchParcel : j.northeastLaunchClaims))
    throw new CoverageError(
      "njPropertyPayments",
      "Enter prior NJ ANCHOR, Senior Freeze and Stay NJ payments received, or zero (#794)",
    );
  const set = input.data.housingCredits;
  const rule = set.status === "available" && set.programs.find(p => p.id === "nj-senior-property-programs");
  const anchor = set.status === "available" && set.programs.find(p => p.program === "nj-pas-payments-v2");
  if (!rule || !anchor) throw new CoverageError("nj-senior-property-programs", "Missing NJ payment parameters");
  const history = owner ? j.njHistory : undefined;
  const example = { ...(history?.facts ?? njExample()), priorDisability: u.adults.some(a => a.njPriorDisability) };
  if (history) {
    example.gross2024 = Math.max(example.gross2024, input.base.adjustedGrossIncome);
    example.gross2025 = Math.max(example.gross2025, input.base.adjustedGrossIncome);
    example.income2024 = Math.max(example.income2024, example.gross2024);
    example.income2025 = Math.max(example.income2025, example.gross2025);
    example.ownerCreditClaimed = priorElection(input, example, rule.params, anchor.params);
  }
  const award = njPayments(anchor.params, rule.params, example, Math.max(...u.adults.map(a => a.age)), owner);
  if (history) {
    for (const key of ["anchor", "freeze", "stay"] as const) award[key] = roundProduct(award[key], 100) / 100;
  }
  // A visitor can report an embedded amount without replacing the prior
  // claims. Settle it against ANCHOR and then Stay, leaving Freeze intact.
  const embedded = owner && j.visitorDefaults && j.propertyReliefAlreadyIncluded ? (j.njEmbeddedRelief ?? 0) : 0;
  // A known embedded payment outweighs a smaller historical estimate.
  // Do not invent a repayment or suggest a combined amount below that floor.
  if (history && embedded > decimalSum(award.anchor, award.freeze, award.stay)) {
    return {
      amount: portion === "anchor" ? embedded : 0,
      ...(portion === "anchor" && { advanceAlreadyReceived: embedded }),
      assumption: "Reported relief already received on the bill. No additional payment assumed.",
    };
  }
  const money = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const summary = history
    ? `2024 tax ${money(example.tax2024)}, 2025 tax ${money(example.tax2025)}, base ${money(example.baseTax)}. Prior PAS income ${money(example.income2025)}, NJ gross ${money(example.gross2025)}. Estimated current Freeze ceiling ${money(history.currentLimit)}.`
    : owner
      ? example.owner
      : example.renter;
  const advance = portion === "anchor" ? Math.min(embedded, award.anchor) : Math.max(0, embedded - award.anchor);
  return {
    ...(advance && { advanceAlreadyReceived: advance }),
    amount: portion === "anchor" ? award.anchor : decimalSum(award.freeze, award.stay),
    evidence: [rule.evidence, anchor.evidence],
    assumption: `${summary} ANCHOR ${money(award.anchor)}, Senior Freeze ${money(award.freeze)}, Stay NJ ${money(award.stay)}`,
  };
}
