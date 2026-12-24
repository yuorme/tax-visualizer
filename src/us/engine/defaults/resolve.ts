import {
  outsideWorkingAgeCoverage,
  overridesFor,
  parseScenario,
  propertyBill,
  type UsScenario,
} from "../../contracts/household.ts";
import type {
  HouseholdDefaultsResolver,
  JurisdictionInputs,
  JurisdictionInputsResolver,
  SharedHouseholdQuantities,
  WageBaseCalculator,
} from "../../contracts/stages.ts";
import {
  type Covered,
  type Datum,
  derivedEvidence,
  type Jurisdiction,
  type ResolvedInput,
  type Unit,
} from "../../contracts/values.ts";
import type { FederalData, JurisdictionData, NhDp8Town, UsYearData } from "../../data/schema.ts";
import { assumedSeniorResidence } from "../../data/senior-residences.ts";
import { covered, group, program } from "../federal/parameters.ts";
import {
  benefitStatements,
  benefitWorksheet,
  missingDisabilityWages,
  seniorProgram,
  socialSecurityMaxTaxableRate,
} from "../federal/seniors.ts";
import { fixedCellReturns, materialSalesRange, priceSalesCells } from "../household/sales-table.ts";
import { resolveSeniorProperty, seniorHouseholdProgram } from "../household/senior-property.ts";
import { resolveIndianaCountyTax } from "../state/base/regions/mw/indiana.ts";
import { type NjPricing, njPricing, njProxyRecoveries } from "../state/base/regions/ne/new-jersey.ts";
import { dcBillReason, needsDcNetBill } from "../state/dc/property.ts";
import { neLaunchPtcPayment, unknownPtcPayment } from "../state/ne/ptc.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { michiganCityTax } from "./michigan-city.ts";

export { derivedEvidence };

export function resolveInput<U extends Unit>(datum: Datum<U>, entry?: number): ResolvedInput<U> {
  if (entry !== undefined) return entered(entry, datum.unit);
  return datum.status === "available" ? { ...datum, origin: "Default" } : datum;
}

function entered<U extends Unit>(value: number, unit: U): ResolvedInput<U> {
  return { status: "available", value, unit, origin: "User-entered", estimated: false };
}

/** These defaults follow the saved scenario's launch assumptions, independently of numeric data availability. */
function assumptionInput<U extends Unit>(
  value: number,
  unit: U,
  scenario: { year: number },
  derivation: string,
): ResolvedInput<U> {
  return {
    status: "available",
    value,
    unit,
    origin: "Default",
    evidence: {
      // Registered in the national source index; its publication is docs/us-scoping.md, not a monetary datum.
      sources: ["p4-fed-model-defaults"],
      vintage: String(scenario.year),
      basis: "derived",
      estimated: true,
      derivation,
    },
  };
}

export function missing<U extends Unit>(unit: U, reason: string): ResolvedInput<U> {
  return { status: "missing", unit, reason };
}

export function product<U extends Unit>(
  inputs: readonly ResolvedInput[],
  unit: U,
  scale: number,
  derivation: string,
): ResolvedInput<U> {
  const zero = inputs.some(i => i.status === "available" && i.value === 0);
  const inapplicable = inputs.find(i => i.status === "inapplicable");
  if (inapplicable) return { ...inapplicable, unit };
  const unavailable = inputs.find(i => i.status !== "available");
  if (!zero && unavailable) return { ...unavailable, unit };
  const defaults = inputs.filter(i => i.status === "available" && i.origin === "Default");
  const value = zero ? 0 : decimalProduct(scale, ...inputs.map(i => (i.status === "available" ? i.value : 0)));
  return defaults.length
    ? { status: "available", value, unit, origin: "Default", evidence: derivedEvidence(defaults, derivation) }
    : { status: "available", value, unit, origin: "User-entered", estimated: false };
}

/** Round each decimal money component to cents, with half cents away from zero, before any arithmetic. */
function moneyCents(value: number): bigint {
  if (value < 0) return -moneyCents(-value);
  const [coefficient, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = BigInt(whole + fraction);
  const shift = Number(exponent) + 2 - fraction.length;
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  return (digits + divisor / 2n) / divisor;
}

// The returned bounds are for the joint return, even when the taxable amount was allocated between recipients.
function netBenefitCents(scenario: UsScenario, federal: FederalData, otherIncome: bigint) {
  // A previously taxed part of a combined excess proves zero positive net benefits for the IRS table.
  if (scenario.filingUnit.excessBenefitRepayment?.includedInPriorIncome) return { minimum: 0n, maximum: 0n };
  let taxable = 0n;
  let known = 0n;
  let unknown = 0n;
  let possibleExcessRepayment = false;
  for (const b of benefitStatements(scenario.filingUnit)) {
    taxable += moneyCents(b.taxable);
    if (b.nontaxable === undefined) {
      unknown += moneyCents(b.gross) - moneyCents(b.taxable);
      possibleExcessRepayment ||= b.taxable === 0;
    } else known += moneyCents(b.nontaxable);
  }
  const maximum = taxable + (known + unknown > 0n ? known + unknown : 0n);
  let minimum = taxable + (!possibleExcessRepayment && known > 0n ? known : 0n);
  const rate = minimum < maximum && taxable ? socialSecurityMaxTaxableRate(federal) : undefined;
  if (rate) {
    // Whole-dollar line 6b may have rounded up from exactly 50 cents below the filed amount.
    const leastTaxable = taxable % 100n === 0n ? taxable - 50n : taxable;
    const ratePercent = BigInt(Math.round(rate * 100));
    const leastNet = (leastTaxable * 100n + ratePercent - 1n) / ratePercent;
    if (leastNet > minimum) minimum = leastNet < maximum ? leastNet : maximum;
    // The filed amount can include income outside the modeled return. Tighten the statutory cap only
    // when the reported wages, pension and taxable recoveries can account for line 6b at gross.
    const unit = scenario.filingUnit;
    const worksheet = covered(() => {
      const params = program(federal, "incomeTax", seniorProgram, unit.filingStatus).params;
      return benefitWorksheet(group(params["social-security-taxability"], "social-security-taxability"), unit);
    });
    if (worksheet.status === "complete") {
      const fits = (net: bigint) =>
        worksheet.value.taxableAtNet(Number(net) / 100, Number(otherIncome) / 100) >= Number(leastTaxable) / 100;
      if (fits(maximum)) {
        let high = maximum;
        while (minimum < high) {
          const mid = (minimum + high) / 2n;
          if (fits(mid)) high = mid;
          else minimum = mid + 1n;
        }
      }
    }
  }
  return { minimum, maximum };
}

const njHomeSpending = Symbol("NJ sales on restored levy");
const dcHomeSpending = Symbol("DC sales including Title III assistance");
type Spending = Pick<SharedHouseholdQuantities, "annualTaxableSpending" | "spendingRange"> & {
  [njHomeSpending]?: Spending;
  [dcHomeSpending]?: Spending;
  dcPayments?: { cell: number; minimum: number; maximum: number }[];
  [njPricing]?: NjPricing;
};

/** DC's ledger and deduction elections must use the same table cells, even when the shared range is wider. */
export function dcSpending(quantities: Spending) {
  return quantities[dcHomeSpending] ?? quantities;
}

export function spendingAtRate(
  quantities: Spending,
  rate: ResolvedInput<"percent">,
  jurisdiction: Jurisdiction,
  pricingElection = false,
): ResolvedInput<"USD/year"> {
  if (jurisdiction === "US-NJ" && quantities[njHomeSpending]) quantities = quantities[njHomeSpending];
  if (jurisdiction === "US-DC") quantities = dcSpending(quantities);
  const range = quantities.spendingRange;
  if (!range) return quantities.annualTaxableSpending;
  const prices = range.prices[jurisdiction];
  if (
    (pricingElection && (quantities.dcPayments || range.homeElection?.jurisdiction === jurisdiction)) ||
    (rate.status === "available" && !materialSalesRange(range.cells, prices, range.headingRate, rate.value))
  )
    return range.noRepayments;
  return missing(
    "USD/year",
    "missingRecovery" in range
      ? "Enter the federally taxable part of NJ prior payments, or zero, to determine spending (#794)"
      : "Enter nontaxable Social Security benefits or override Annual taxable spending under Household for railroad benefits (#788)",
  );
}

// This lease already specifies a sole payer and no assistance. Any different rental facts replace it.
function dcExampleLease(s: UsScenario) {
  const rental = s.filingUnit.dcRental;
  if (
    (rental && (rental.housing !== "taxable-unassisted" || rental.eligibleClaimantIds)) ||
    Object.values(s.homeOverrides?.dcScheduleH ?? {}).some(v => v !== undefined) ||
    s.housingSubsidyStatus !== undefined ||
    s.household.monthlyQualifyingRent !== undefined ||
    s.household.qualifyingRentMonths !== undefined
  )
    return;
  return assumedSeniorResidence(s, "US-DC")?.dcAnnualLease;
}

function resolveSpending(
  home: JurisdictionData | undefined,
  workers: SharedHouseholdQuantities["workers"],
  scenario: UsScenario,
  year: UsYearData,
  eligibleHomeSalesTax?: number,
): Spending {
  const amount = scenario.household.annualTaxableSpending;
  const o = scenario.homeOverrides;
  const net =
    home?.jurisdiction === "US-NJ" && o?.annualPropertyBill !== undefined && o.propertyReliefAlreadyIncluded !== false;
  if (amount !== undefined) return { annualTaxableSpending: entered(amount, "USD/year") };
  // The DC claim describes a hypothetical lease when comparing from elsewhere. Only assistance at a DC
  // home enters that home's IRS table. Preserve the shared spending estimate for all other destinations.
  const rental = scenario.tenure === "renter" ? scenario.filingUnit.dcRental : undefined;
  const legacy = o?.dcScheduleH;
  const open = rental
    ? rental.housing === "taxable-assisted"
    : scenario.tenure === "renter" &&
      scenario.housingSubsidyStatus !== "unsubsidized" &&
      (scenario.housingSubsidyStatus === "subsidized" || legacy?.taxablePrivateRental !== false) &&
      dcExampleLease(scenario) === undefined;
  const supplement =
    rental?.housing === "taxable-assisted" ? rental.annualRentalSupplement : legacy?.annualRentalSupplement;
  if (
    home?.jurisdiction === "US-DC" &&
    open &&
    (supplement === undefined || supplement !== (legacy?.annualRentalSupplement ?? 0))
  ) {
    const shared = resolveTableSpending(home, workers, scenario, year, eligibleHomeSalesTax);
    return {
      ...shared,
      [dcHomeSpending]: resolveTableSpending(
        home,
        workers,
        scenario,
        { ...year, jurisdictions: [home] },
        eligibleHomeSalesTax,
        undefined,
        { supplement },
      ),
    };
  }
  // The proxy affects which benefit splits fit, never spending at a fixed split.
  if (!net || !scenario.filingUnit.njPropertyPayments)
    return resolveTableSpending(home, workers, scenario, year, eligibleHomeSalesTax);

  // The net bill alone drove the shared estimate before NJ collected embedded payments.
  // Keep that baseline for destinations. Only the NJ return uses the reconstructed levy.
  const pricing: NjPricing | undefined = o.njEmbeddedRelief === undefined ? {} : undefined;
  const neutral = { ...scenario, homeOverrides: { ...o, njEmbeddedRelief: 0 } };
  const shared = resolveTableSpending(home, workers, neutral, year, eligibleHomeSalesTax, pricing);
  if (pricing) return { ...shared, [njPricing]: pricing };
  if (!o.njEmbeddedRelief) return shared;
  const local = resolveTableSpending(home, workers, scenario, { ...year, jurisdictions: [home] }, eligibleHomeSalesTax);
  return { ...shared, [njHomeSpending]: local };
}

function resolveTableSpending(
  home: JurisdictionData | undefined,
  workers: SharedHouseholdQuantities["workers"],
  scenario: UsScenario,
  year: UsYearData,
  eligibleHomeSalesTax?: number,
  pricing?: NjPricing,
  dc?: { supplement: number | undefined },
): Spending {
  const unavailable = (reason: string): Spending => ({ annualTaxableSpending: missing("USD/year", reason) });
  const grid = home?.sales.spending;
  if (!grid || grid.method === "missing") return unavailable(grid?.reason ?? "Home jurisdiction data missing");
  const { adults, dependents } = scenario.filingUnit;
  const familySize = adults.length + dependents.length;
  const rows = grid.rows.filter(
    r => familySize >= r.familySizeFrom && (r.familySizeThrough === null || familySize <= r.familySizeThrough),
  );
  let otherIncome = adults.reduce((sum, a) => sum + moneyCents(a.annualQualifyingPension ?? 0), 0n);
  if (grid.method === "bls-alaska") {
    otherIncome += adults.reduce((sum, a) => sum + moneyCents(a.grossAnnualWages), 0n);
    otherIncome += benefitStatements(scenario.filingUnit).reduce((sum, b) => sum + moneyCents(b.gross), 0n);
  } else {
    if (workers.status === "incomplete") return unavailable("Wage bases needed for IRS table income are missing");
    for (const w of workers.value) {
      otherIncome +=
        moneyCents(w.grossAnnualWages) - moneyCents(w.section125Reduction) - moneyCents(w.traditional401kReduction);
    }
    otherIncome += moneyCents(scenario.homeOverrides?.mnPriorYearPropertyTaxRefund?.federallyTaxableAmount ?? 0);
  }
  const care = scenario.filingUnit.dependentCare ?? scenario.filingUnit.paScheduleDC;
  const excluded =
    moneyCents(dc?.supplement ?? scenario.homeOverrides?.dcScheduleH?.annualRentalSupplement ?? 0) +
    moneyCents(care?.excludedDependentCareBenefits ?? 0);
  const bounds = (reportedRecovery: number, proxyRecovery = 0) => {
    if (grid.method === "bls-alaska") return { lower: otherIncome, upper: otherIncome };
    const taxable = otherIncome + moneyCents(reportedRecovery);
    const benefits = netBenefitCents(scenario, year.federal, taxable + moneyCents(proxyRecovery));
    const spendingIncome = taxable + excluded;
    return { lower: spendingIncome + benefits.minimum, upper: spendingIncome + benefits.maximum };
  };
  // Each printed inclusive whole-dollar upper bound includes cents up to the next dollar.
  const intersects = (r: (typeof rows)[number], lower: bigint, upper: bigint) =>
    upper >= moneyCents(r.incomeFrom) && (r.incomeThrough === null || lower < moneyCents(r.incomeThrough) + 100n);
  const heading = grid.method === "irs-state-cell" ? grid.headingRate : undefined;
  if (heading && heading.status !== "available") return unavailable("IRS heading rate missing");
  const headingRate = heading?.value ?? 1;
  // Estimate spending before the deduction election. Only a reported recovery is independent
  // of that election. As before, count it only if the home return accepts the reported facts.
  let interval = bounds(0);
  let row = rows.find(r => intersects(r, interval.upper, interval.upper));
  const hasRecovery =
    home.housingCredits.status === "available" &&
    home.housingCredits.programs.some(p => p.params["federal-treatment"] === "prior-year-property-tax-recovery");
  const local = { ...year, jurisdictions: [home] };
  const homeReturn = (cell: number) =>
    fixedCellReturns(scenario, local, cell / headingRate, eligibleHomeSalesTax)[0].incomeTax;
  const reported = scenario.filingUnit.njTaxableRecovery;
  if (row && reported && hasRecovery && homeReturn(row.value).status === "complete") {
    interval = bounds(reported);
    row = rows.find(r => intersects(r, interval.upper, interval.upper));
  }
  if (!row) return unavailable("No spending cell for home table income and IRS family size");
  if (pricing && scenario.homeOverrides) {
    const current = row;
    const overrides = scenario.homeOverrides;
    pricing.withSales = (njEmbeddedRelief, njTaxableRecovery, election) => {
      const income = bounds(election.federal.additionalLines.schedule1Line8z ?? 0).upper;
      if (intersects(current, income, income)) return { status: "complete", value: election.score };
      // Price an unknown taxable share of a reported payment like an explicit answer,
      // then compare in the original sales basis.
      const variant = {
        ...scenario,
        homeOverrides: { ...overrides, njEmbeddedRelief },
        filingUnit: { ...scenario.filingUnit, njTaxableRecovery },
      };
      const spending = resolveTableSpending(home, workers, variant, local, eligibleHomeSalesTax).annualTaxableSpending;
      if (spending.status !== "available")
        return { status: "incomplete", gaps: [{ path: "annualTaxableSpending", reason: spending.reason }] };
      const [bar] = fixedCellReturns(variant, local, spending.value, eligibleHomeSalesTax);
      if (bar.incomeTax.status === "incomplete") return bar.incomeTax;
      const rate = bar.inputs.combinedSalesPercent;
      if (rate.status !== "available")
        return { status: "incomplete", gaps: [{ path: "combinedSalesPercent", reason: rate.reason }] };
      const change = ((spending.value - current.value / headingRate) * rate.value) / 100;
      return { status: "complete", value: decimalSum(bar.incomeTax.value.score, change) };
    };
  }
  const statements = benefitStatements(scenario.filingUnit);
  const missingSplit = statements.some(b => b.nontaxable === undefined);
  const taxableBenefits = statements.some(b => b.taxable > 0);
  const trials = new Map<number, ReturnType<typeof fixedCellReturns>>();
  const owner = hasRecovery && scenario.tenure === "owner";
  const cash = scenario.filingUnit.njPropertyPayments;
  const unknownShare = owner && taxableBenefits && cash && reported === undefined ? cash : 0;
  // Reported recoveries enter both incomes. Bound the worksheet at the largest
  // share but allow the smallest spending income, including the zero answer.
  if (unknownShare) {
    const { lower } = bounds(0, unknownShare);
    if (lower < interval.lower) interval.lower = lower;
    interval.upper = bounds(unknownShare).upper;
  }
  const { upper } = interval;
  let incomeCents = interval.lower;
  const reachable = new Set<number>();
  if (missingSplit || unknownShare) {
    // As on the home return, a saved zero recovery without a payment does not replace the proxy.
    const proxy = taxableBenefits && owner && cash === undefined;
    // Only the no-disability answer allows the working-age proxy without
    // payment history. Keep the actual NJ coverage decision on the original facts.
    let trial = scenario;
    if (proxy && adults.some(a => a.njPriorDisability === undefined)) {
      const confirmed = adults.map(a => ({ ...a, njPriorDisability: a.njPriorDisability ?? false }));
      trial = { ...scenario, filingUnit: { ...scenario.filingUnit, adults: confirmed } };
    } else if (pricing && scenario.homeOverrides) {
      // Restore the unanswered amount for a combined price on the home election.
      trial = { ...scenario, homeOverrides: { ...scenario.homeOverrides, njEmbeddedRelief: undefined } };
    }
    // A row's own election can make a smaller net benefit fit line 6b. Start before
    // benefits, then test each candidate with its recovery only in the federal worksheet.
    const floor = proxy ? otherIncome + excluded : interval.lower;
    if (proxy) incomeCents = upper;
    for (const r of rows) {
      if (!intersects(r, floor, upper)) continue;
      if (owner && taxableBenefits && cash !== 0) {
        const bars = fixedCellReturns(trial, year, r.value / headingRate, eligibleHomeSalesTax);
        trials.set(r.value, bars);
        const income = bars.find(b => b.jurisdiction === home.jurisdiction)?.incomeTax;
        // More recovery admits smaller benefits. At the low end, gross may no
        // longer explain line 6b and only the statutory cap applies. Keep both.
        let lower = interval.lower;
        if (proxy && income) {
          lower = upper;
          for (const recovery of njProxyRecoveries(home, income)) {
            const candidate = bounds(0, recovery).lower;
            if (candidate < lower) lower = candidate;
          }
        }
        if (!intersects(r, lower, upper)) continue;
        let minimum = moneyCents(r.incomeFrom);
        if (minimum < lower) minimum = lower;
        if (minimum < incomeCents) incomeCents = minimum;
      }
      reachable.add(r.value);
    }
  }
  let annualTaxableSpending: ResolvedInput<"USD/year"> = {
    status: "available",
    value: row.value,
    unit: "USD/year",
    origin: "Default",
    evidence: grid.evidence,
  };
  if (heading) {
    annualTaxableSpending = {
      ...annualTaxableSpending,
      value: row.value / headingRate,
      evidence: derivedEvidence(
        [grid, heading],
        `Home IRS cell ${row.value} / source-edition heading rate ${headingRate}; table income cents ${incomeCents}${incomeCents !== upper ? `–${upper}` : ""}, family size ${familySize}. Shopper spending only, not a Schedule A deduction.`,
      ),
    };
  }
  if (dc && dc.supplement === undefined) {
    // Title III payments count as public assistance. Schedule H caps the credit, not the payment.
    // From the minimum net benefits upward every later table cell is reachable. Price the cells
    // together with H in the DC election, including when eligibility already proves a zero award.
    const dcPayments = rows
      .filter(r => r.incomeThrough === null || incomeCents < moneyCents(r.incomeThrough) + 100n)
      .map(r => ({
        cell: r.value,
        minimum: Math.max(0, Number(moneyCents(r.incomeFrom) - upper) / 100),
        maximum: r.incomeThrough === null ? Infinity : Number(moneyCents(r.incomeThrough) + 99n - incomeCents) / 100,
      }));
    return {
      annualTaxableSpending,
      dcPayments,
      spendingRange: {
        noRepayments: annualTaxableSpending,
        cells: dcPayments.map(p => p.cell),
        headingRate,
        prices: {},
      },
    };
  }
  if (reachable.size <= 1) return { annualTaxableSpending };
  const cells = [...reachable];
  annualTaxableSpending = {
    ...annualTaxableSpending,
    evidence: derivedEvidence(
      [annualTaxableSpending],
      (unknownShare ? "The missing taxable recovery assumes zero. " : "") +
        (missingSplit ? "The missing benefit split assumes no additional repayments. " : "") +
        (annualTaxableSpending.evidence.derivation ?? ""),
    ),
  };
  const homeRate = resolveInput(home.sales.combinedRate, scenario.homeOverrides?.combinedSalesPercent);
  const prices = taxableBenefits
    ? priceSalesCells(scenario, year, cells, headingRate, eligibleHomeSalesTax, trials)
    : {};
  // Across positive IRS cells a fixed Schedule A payment makes all elected deductions and credits identical.
  const fixedMaterial =
    homeRate.status === "available" && materialSalesRange(cells, undefined, headingRate, homeRate.value);
  const modeledMaterial =
    homeRate.status === "available" &&
    materialSalesRange(cells, prices[home.jurisdiction], headingRate, homeRate.value);
  const spendingRange = {
    noRepayments: annualTaxableSpending,
    ...(unknownShare && { missingRecovery: true }),
    prices,
    cells,
    headingRate,
    // Cached NJ trials already include the actual deduction and all score offsets.
    ...(!trials.size &&
      modeledMaterial !== fixedMaterial && {
        homeElection: { jurisdiction: home.jurisdiction, materialWithFixedDeduction: fixedMaterial },
      }),
  };
  return {
    annualTaxableSpending: spendingAtRate({ annualTaxableSpending, spendingRange }, homeRate, home.jurisdiction),
    spendingRange,
  };
}

// Payroll trials copy the shared quantities, then Schedule I and property trials copy the state
// inputs. Keep their election extrema local to this calculation and out of saved scenarios.
const dcRange = Symbol("DC election range");
const newDcRange = (payroll: boolean) => ({ low: Infinity, high: -Infinity, payroll });
type DcTrials = { [dcRange]?: ReturnType<typeof newDcRange> };
export function dcElectionRange(inputs: JurisdictionInputs & DcTrials) {
  return inputs[dcRange] ?? newDcRange(false);
}

function dcTrials(quantities: SharedHouseholdQuantities & DcTrials) {
  return { [dcRange]: quantities[dcRange] ?? newDcRange(false) };
}

/** Inject P5's wage calculator to keep Section 125/401(k) rules in their owning module. */
export function createHouseholdDefaultsResolver(calculateWageBases: WageBaseCalculator): HouseholdDefaultsResolver {
  return (raw, data, eligibleHomeSalesTax) => {
    const scenario = parseScenario(raw);
    if (scenario.year !== data.year) throw new Error("Scenario and data year must match");
    const { household: entries, filingUnit } = scenario;
    const home = data.jurisdictions.find(j => j.jurisdiction === scenario.home);
    const defaults = data.federal.defaults;
    const workers = calculateWageBases(scenario, data.federal);
    const higherPaid = filingUnit.adults.reduce((a, b) => (b.grossAnnualWages > a.grossAnnualWages ? b : a));
    const payer = filingUnit.defaultPremiumPayerId ?? higherPaid.id;
    const hasWages = filingUnit.adults.some(w => w.grossAnnualWages > 0);
    const annualMiles =
      entries.annualMiles === undefined
        ? product(
            [
              resolveInput(
                home?.driving.milesPerDriver ?? {
                  status: "missing",
                  unit: "miles/driver/year",
                  reason: "Home driving default missing",
                },
              ),
            ],
            "miles/year",
            filingUnit.adults.length,
            "Home miles per driver × one driver per adult.",
          )
        : entered(entries.annualMiles, "miles/year");
    const litresPer100Km = resolveInput(defaults.drivingEfficiency, entries.litresPer100Km);
    const factors = [
      annualMiles,
      litresPer100Km,
      resolveInput(defaults.kmPerMile),
      resolveInput(defaults.litresPerUsGallon),
    ];
    const zeroFuel = [annualMiles, litresPer100Km].some(i => i.status === "available" && i.value === 0);
    const gaps = factors.flatMap((i, index) =>
      i.status === "available"
        ? []
        : [{ path: ["annualMiles", "litresPer100Km", "kmPerMile", "litresPerUsGallon"][index], reason: i.reason }],
    );
    const annualGasolineUsGallons: Covered<number> = zeroFuel
      ? { status: "complete", value: 0 }
      : gaps.length
        ? { status: "incomplete", gaps }
        : {
            status: "complete",
            value:
              annualMiles.status === "available" &&
              litresPer100Km.status === "available" &&
              defaults.kmPerMile.status === "available" &&
              defaults.litresPerUsGallon.status === "available"
                ? (annualMiles.value * defaults.kmPerMile.value * litresPer100Km.value) /
                  100 /
                  defaults.litresPerUsGallon.value
                : 0,
          };
    // Full-year residence is a calendar rule, not a year-specific tax parameter.
    const qualifyingRentMonths =
      entries.qualifyingRentMonths !== undefined
        ? entered(entries.qualifyingRentMonths, "months")
        : assumptionInput(
            12,
            "months",
            scenario,
            `Scenario residenceAndWork=${scenario.residenceAndWork}: all calendar months qualify unless entered otherwise.`,
          );
    return {
      tenure: scenario.tenure,
      ...(filingUnit.adults.some(
        a => missingDisabilityWages(a) || (a.disabilityLine1h && !a.disabilityPayrollExempt),
      ) &&
        data.jurisdictions.some(j => j.jurisdiction === "US-DC") && { [dcRange]: newDcRange(true) }),
      housingSubsidyStatus: scenario.housingSubsidyStatus ?? "unknown",
      premiumPayer: {
        workerId: hasWages ? payer : null,
        origin: filingUnit.defaultPremiumPayerId === undefined ? "Default" : "User-entered",
      },
      ...resolveSpending(home, workers, scenario, data, eligibleHomeSalesTax),
      homeValue: resolveInput(
        home?.housing.medianOwnerValue ?? { status: "missing", unit: "USD", reason: "Home value default missing" },
        entries.homeValue,
      ),
      monthlyQualifyingRent: resolveInput(
        home?.housing.monthlyGrossRent ?? { status: "missing", unit: "USD/month", reason: "Home rent default missing" },
        entries.monthlyQualifyingRent,
      ),
      qualifyingRentMonths,
      rentBasis: entries.monthlyQualifyingRent === undefined ? "acs-gross-rent-proxy" : "actual-qualifying-rent",
      annualMiles,
      litresPer100Km,
      annualGasolineUsGallons,
      annualMortgageInterest: resolveInput(defaults.annualMortgageInterest, entries.annualMortgageInterest),
      annualCharitableGifts: resolveInput(defaults.annualCharitableGifts, entries.annualCharitableGifts),
      annualUnreimbursedMedical: resolveInput(defaults.annualUnreimbursedMedical, entries.annualUnreimbursedMedical),
      workers,
    };
  };
}

export function resolveNhHomesteadRelief(
  parcel: NonNullable<UsScenario["nhHomesteadRelief"]> | undefined,
  towns: readonly NhDp8Town[] | undefined,
): NonNullable<UsScenario["nhHomesteadRelief"]> | undefined {
  if (!parcel) return undefined;
  const matched = parcel.town ? towns?.find(t => t.id === parcel.town) : undefined;
  if (!matched) return parcel;
  return {
    ...parcel,
    ...(parcel.equalizationRatio === undefined && { equalizationRatio: matched.equalizationRatio }),
    ...(parcel.stateEducationTaxPerThousand === undefined && {
      stateEducationTaxPerThousand: matched.stateEducationTaxPerThousand,
    }),
  };
}

// The chart editor needs the same defaults even for unselected destinations.
export function usesNortheastLaunchClaims(s: UsScenario, state: Jurisdiction, bill = propertyBill(s, state)) {
  if (!s.seniorResidence) return false;
  // Personal comparisons replace the example's disability or income assumption.
  // Preserve saved home overrides and blank comparisons.
  if (state === "US-VT") return true;
  if (state === "US-ME" || state === "US-MA") return s.home === state || bill === undefined;
  if (!["US-NY", "US-PA", "US-CT", "US-RI", "US-NJ"].includes(state)) return false;
  if (state === "US-PA" && (s.pa1000 || (s.home === state && s.homeOverrides?.pa1000))) return false;
  if (s.tenure === "owner") return bill === undefined && s.household.homeValue === undefined;
  return (
    s.household.monthlyQualifyingRent === undefined &&
    s.household.qualifyingRentMonths === undefined &&
    s.housingSubsidyStatus !== "subsidized" &&
    (state !== "US-NJ" || s.filingUnit.njTaxableRental !== false)
  );
}

export const resolveJurisdictionInputs: JurisdictionInputsResolver = ({ scenario: raw, quantities, data }) => {
  const scenario = parseScenario(raw);
  if (scenario.year !== data.year) throw new Error("Scenario and data year must match");
  const overrides = overridesFor(scenario, data.jurisdiction);
  const local = data.localIncome;
  const component = (name: "countyEffectivePercentOfGross" | "cityEffectivePercentOfGross") =>
    resolveInput(local.status === "available" ? local[name] : { ...local, unit: "percent" }, overrides?.[name]);
  const residence = assumedSeniorResidence(scenario, data.jurisdiction);
  const annualPropertyBill = propertyBill(scenario, data.jurisdiction);
  // A working-age NM comparison bill precedes PIT-RC line 18c. For seniors the
  // flag instead confirms valuation relief, and PIT-RC still applies separately.
  const nmBeforeRebate =
    data.jurisdiction === "US-NM" &&
    scenario.home !== "US-NM" &&
    !scenario.filingUnit.adults.some(outsideWorkingAgeCoverage);
  const propertyReliefAlreadyIncluded =
    annualPropertyBill !== undefined && (overrides?.propertyReliefAlreadyIncluded ?? !nmBeforeRebate);
  const pricing = (quantities as Spending)[njPricing];
  const pa1000 = data.jurisdiction === "US-PA" ? (scenario.pa1000 ?? overrides?.pa1000) : undefined;
  const inputs = {
    ...(data.jurisdiction === "US-NM" &&
      scenario.nmCoveredQuarters && { nmCoveredQuarters: scenario.nmCoveredQuarters }),
    ...(data.jurisdiction === "US-NJ" && pricing && { [njPricing]: pricing }),
    ...(data.jurisdiction === "US-DC" && dcTrials(quantities)),
    ...(overrides?.inCountyFips && { inCountyFips: overrides.inCountyFips }),
    ...(overrides?.inLakeResidentialCreditClaimed !== undefined && {
      inLakeResidentialCreditClaimed: overrides.inLakeResidentialCreditClaimed,
    }),
    ...(pa1000 && { pa1000 }),
    ...(overrides?.miFarmland && { miFarmland: overrides.miFarmland }),
    ...(overrides?.miHomesteadTaxableValueExcludingFarmland !== undefined && {
      miHomesteadTaxableValueExcludingFarmland: overrides.miHomesteadTaxableValueExcludingFarmland,
    }),
    ...(overrides?.miHomeHeating && { miHomeHeating: overrides.miHomeHeating }),
    ...(overrides?.ctVehiclePropertyTaxPaid && { ctVehiclePropertyTaxPaid: overrides.ctVehiclePropertyTaxPaid }),
    ...(overrides?.ndPropertyRelief && { ndPropertyRelief: overrides.ndPropertyRelief }),
    ...(overrides?.wiPropertyTaxPaid !== undefined &&
      scenario.tenure === "owner" && {
        wiPropertyTaxPaid: overrides.wiPropertyTaxPaid,
      }),
    ...(overrides?.dcIncomeTaxPaid !== undefined && { dcIncomeTaxPaid: overrides.dcIncomeTaxPaid }),
    ...(overrides?.dcDisabledOwner && { dcDisabledOwner: true }),
    ...(overrides?.dcDisabilityClaimants && { dcDisabilityClaimants: overrides.dcDisabilityClaimants }),
    // Schedule A can include an earlier assessment paid after the taxpayer moved out.
    ...(overrides?.dcPropertyTaxPaid !== undefined && {
      dcPropertyTaxPaid: overrides.dcPropertyTaxPaid,
    }),
    ...(overrides?.dcScheduleH &&
      Object.values(overrides.dcScheduleH).some(v => v !== undefined) && { dcScheduleH: overrides.dcScheduleH }),
    ...(data.jurisdiction === "US-MD" && residence && scenario.tenure === "renter" && { mdLaunchRtc: true }),
    ...(overrides?.marylandLocality && { marylandLocality: overrides.marylandLocality }),
    ...(overrides?.mnPaidLeaveWithheld !== undefined && { mnPaidLeaveWithheld: overrides.mnPaidLeaveWithheld }),
    ...(overrides?.mnPaidLeaveEmployerPickup !== undefined && {
      mnPaidLeaveEmployerPickup: overrides.mnPaidLeaveEmployerPickup,
    }),
    ...(overrides?.mnPriorYearPropertyTaxRefund && {
      mnPriorYearPropertyTaxRefund: overrides.mnPriorYearPropertyTaxRefund,
    }),
    ...(overrides?.mnHomesteadRefundReceived && { mnHomesteadRefundReceived: overrides.mnHomesteadRefundReceived }),
    ...(data.jurisdiction === "US-NH" &&
      (scenario.nhHomesteadRelief ?? overrides?.nhHomesteadRelief) && {
        nhHomesteadRelief: resolveNhHomesteadRelief(
          scenario.nhHomesteadRelief ?? overrides?.nhHomesteadRelief,
          data.nhDp8Towns,
        ),
      }),
    ...(overrides?.vtHomestead && { vtHomestead: overrides.vtHomestead }),
    ...(overrides?.vtAnnualUnitNetRent !== undefined && {
      vtAnnualUnitNetRent: overrides.vtAnnualUnitNetRent,
    }),
    combinedSalesPercent: resolveInput(data.sales.combinedRate, overrides?.combinedSalesPercent),
    countyEffectivePercentOfGross: component("countyEffectivePercentOfGross"),
    cityEffectivePercentOfGross: component("cityEffectivePercentOfGross"),
    ...(overrides?.paCityIncomeTaxPercentOfGross !== undefined && {
      paCityIncomeTaxPercentOfGross: overrides.paCityIncomeTaxPercentOfGross,
    }),
    annualOwnerTax:
      quantities.tenure === "renter"
        ? assumptionInput(
            0,
            "USD/year",
            scenario,
            "Scenario tenure=renter: zero direct owner property tax; no owner rate or actual bill is used.",
          )
        : annualPropertyBill !== undefined
          ? entered(annualPropertyBill, "USD/year")
          : product(
              [quantities.homeValue, resolveInput(data.housing.ownerEffectiveRate)],
              "USD/year",
              1,
              "Shared home value × destination effective owner rate; relief is handled once by the housing-credit stage.",
            ),
    ordinaryPrivatePension: residence?.ordinaryPrivatePension,
    ...(data.jurisdiction === "US-VA" && scenario.seniorResidence && { vaLaunchClaims: true as const }),
    ...(data.jurisdiction === "US-WV" && scenario.seniorResidence && { wvLaunchClaims: true as const }),
    ...(data.jurisdiction === "US-WV" &&
      overrides?.annualPropertyBill !== undefined && {
        wvSctcTax: overrides.wvSctcTax,
      }),
    ...(residence && data.jurisdiction === "US-OK" && { okLaunchClaims: true }),
    ...(data.jurisdiction === "US-MN" &&
      scenario.seniorResidence === "launch-2026" && {
        mnDisabledClaim: false,
      }),
    ...(data.jurisdiction === "US-WI" &&
      scenario.seniorResidence === "launch-2026" &&
      (scenario.tenure === "renter" ||
        (overrides?.annualPropertyBill === undefined && scenario.household.homeValue === undefined)) && {
        wiLaunchClaims: true as const,
      }),
    ...(usesNortheastLaunchClaims(scenario, data.jurisdiction, annualPropertyBill) && {
      northeastLaunchClaims: true as const,
    }),
    ...(scenario.seniorResidence &&
      ["US-AZ", "US-ID", "US-NM", "US-CA", "US-OR", "US-HI"].includes(data.jurisdiction) && {
        westLaunchClaims: true as const,
      }),
    ...(data.jurisdiction === "US-IA" && {
      iaRentReceipts: overrides?.iaRentReceipts,
      iaPriorRentIncome: residence?.priorRefundIncome,
    }),
    ...(data.jurisdiction === "US-MO" && {
      moPtcEligible: overrides?.moPtcEligible ?? residence?.moOtherPtcEligibility,
      moPensions: overrides?.moPensions,
    }),
    mtRefundsReceived: residence?.mtRefundsReceived,
    coDisabilityBenefitsRuledOut: residence?.coDisabilityBenefitsRuledOut,
    utRenterClaim:
      quantities.tenure === "owner" && residence?.utRenterClaim && residence.utOwnerPriorQualifyingRent !== undefined
        ? { ...residence.utRenterClaim, priorQualifyingRent: residence.utOwnerPriorQualifyingRent }
        : residence?.utRenterClaim,
    propertyReliefAlreadyIncluded,
    ...(data.jurisdiction === "US-NJ" &&
      propertyReliefAlreadyIncluded &&
      overrides?.njEmbeddedRelief !== undefined && {
        njEmbeddedRelief: overrides.njEmbeddedRelief,
      }),
    annualQualifyingRent: product(
      [quantities.monthlyQualifyingRent, quantities.qualifyingRentMonths],
      "USD/year",
      1,
      "Shared monthly qualifying rent (ACS gross-rent proxy unless entered) × qualifying months; no renter credit calculated here.",
    ),
  };
  // CT-40 must see the same net payment as IT-40 and Schedule A.
  if (data.jurisdiction === "US-IN")
    Object.assign(
      inputs,
      resolveSeniorProperty(scenario, data, inputs, seniorHouseholdProgram(data, scenario.filingUnit)),
    );
  // The final DC lease determines Schedule H. Tax paid on the former home still enters the ledger and Schedule A.
  const housing = inputs.dcScheduleH;
  if (housing?.priorDcOwnerMonths)
    inputs.annualOwnerTax =
      overrides?.annualPropertyBill === undefined
        ? {
            status: "missing",
            unit: "USD/year",
            reason:
              "Enter the DC bill after relief on the former home (#702). https://github.com/yuorme/tax-visualizer/issues/794",
            path: "annualPropertyBill",
          }
        : entered(overrides.annualPropertyBill, "USD/year");
  else if (
    (housing?.finalDcRentalMonths !== undefined || housing?.priorDcRentalMonths !== undefined) &&
    housing.priorDcOwnerMonths === undefined &&
    (housing.finalDcRentalMonths ?? 0) + (housing.priorDcRentalMonths ?? 0) < 12 &&
    data.housingCredits.status === "available" &&
    data.housingCredits.programs.some(rule => rule.program === "dc-schedule-h-v2")
  ) {
    const needsFinalTerm = housing.finalDcRentalMonths === undefined;
    inputs.annualOwnerTax = {
      status: "missing",
      unit: "USD/year",
      path: needsFinalTerm ? "dcScheduleH.finalDcRentalMonths" : "dcScheduleH.priorDcOwnerMonths",
      reason: needsFinalTerm
        ? "Enter the final DC lease term to establish the housing history (#702)"
        : "Enter the earlier months as a DC owner of record to establish property tax (#702)",
    };
  }
  if (data.jurisdiction === "US-DC") {
    if (quantities.tenure === "owner" || housing?.priorDcOwnerMonths) {
      if (inputs.annualOwnerTax.status === "missing") return inputs;
      if (!needsDcNetBill(scenario.filingUnit, inputs)) {
        // Under the launch tolerance use a small gross bill as paid, including an explicit zero.
        if (
          !propertyReliefAlreadyIncluded &&
          inputs.annualOwnerTax.status === "available" &&
          (scenario.filingUnit.adults.some(outsideWorkingAgeCoverage) || overrides?.dcDisabledOwner)
        )
          return { ...inputs, propertyReliefAlreadyIncluded: true, dcGrossBill: inputs.annualOwnerTax.value };
        return inputs;
      }
      if (residence && !overrides?.dcDisabledOwner && quantities.tenure === "owner") {
        const parcel = resolveSeniorProperty(scenario, data, inputs, seniorHouseholdProgram(data, scenario.filingUnit));
        if (parcel.seniorLaunchParcel) return parcel;
      }
      return {
        ...inputs,
        annualOwnerTax: { status: "missing", unit: "USD/year", path: "annualPropertyBill", reason: dcBillReason },
      };
    }
    const lease = dcExampleLease(scenario);
    if (residence && lease !== undefined)
      return {
        ...inputs,
        dcLaunchLease: assumptionInput(
          lease / 12,
          "USD/month",
          scenario,
          `Assumed DC lease (#794). ${residence.renter}`,
        ),
        annualQualifyingRent: assumptionInput(
          lease,
          "USD/year",
          scenario,
          `Assumed DC lease (#794). ${residence.renter}`,
        ),
      };
  }
  if (data.jurisdiction === "US-NE") {
    const paid = overrides?.nePtcQualifiedPaid;
    if (paid !== undefined) return { ...inputs, nePtcQualifiedPaid: entered(paid, "USD/year") };
    if (quantities.tenure !== "owner") return inputs;
    const example = neLaunchPtcPayment(data.housing.medianOwnerValue, data.housingCredits);
    if (
      scenario.seniorResidence === "launch-2026" &&
      overrides?.annualPropertyBill === undefined &&
      scenario.household.homeValue === undefined
    ) {
      return { ...inputs, nePtcQualifiedPaid: example };
    }
    return {
      ...inputs,
      nePtcQualifiedPaid:
        example.status === "available" && example.origin === "Default"
          ? {
              ...unknownPtcPayment,
              reason: `${unknownPtcPayment.reason} Launch example ($${example.value}): ${example.evidence.derivation}`,
            }
          : unknownPtcPayment,
    };
  }
  const inCountyTax = resolveIndianaCountyTax(scenario, quantities, inputs, data);
  const miCityTax = michiganCityTax({ scenario, data, quantities, inputs });
  return {
    ...inputs,
    ...(inCountyTax && { inCountyTax }),
    ...(miCityTax && { miCityTax }),
  };
};
