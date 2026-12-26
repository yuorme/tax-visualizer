import { type FilingUnit, outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { seniorResidenceExample } from "../../../../../data/senior-residences.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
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
  if (u.njPropertyPayments !== undefined)
    return portion === "anchor"
      ? { amount: 0 }
      : { amount: u.njPropertyPayments, assumption: "Entered combined ANCHOR, Senior Freeze and Stay NJ payment." };
  const owner = input.quantities.tenure === "owner";
  const possiblePtr = u.adults.some(a => a.njPriorDisability || (owner && possiblePriorFreeze(a)));
  if (!possiblePtr && !u.adults.some(a => outsideWorkingAgeCoverage(a) || a.njDisabled || a.njPensionDisability))
    return;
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
  const example = { ...njExample(), priorDisability: u.adults.some(a => a.njPriorDisability) };
  const award = njPayments(anchor.params, rule.params, example, Math.max(...u.adults.map(a => a.age)), owner);
  // A visitor can report an embedded amount without replacing the prior
  // claims. Settle it against ANCHOR and then Stay, leaving Freeze intact.
  const embedded = owner && j.visitorDefaults && j.propertyReliefAlreadyIncluded ? (j.njEmbeddedRelief ?? 0) : 0;
  const advance = portion === "anchor" ? Math.min(embedded, award.anchor) : Math.max(0, embedded - award.anchor);
  return {
    ...(advance && { advanceAlreadyReceived: advance }),
    amount: portion === "anchor" ? award.anchor : decimalSum(award.freeze, award.stay),
    evidence: [rule.evidence, anchor.evidence],
    assumption: `${owner ? example.owner : example.renter} ANCHOR $${award.anchor}, Senior Freeze $${award.freeze}, Stay NJ $${award.stay} (#794).`,
  };
}
