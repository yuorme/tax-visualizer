import { outsideWorkingAgeCoverage, overridesFor, parseScenario, type UsScenario } from "../../contracts/household.ts";
import type {
  HouseholdDefaultsResolver,
  JurisdictionInputsResolver,
  SharedHouseholdQuantities,
  WageBaseCalculator,
} from "../../contracts/stages.ts";
import type { Covered, Datum, Evidence, ResolvedInput, Unit } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { benefitStatements } from "../federal/seniors.ts";
import { resolveIndianaCountyTax } from "../state/base/regions/mw/indiana.ts";
import { decimalProduct } from "../wage-arithmetic.ts";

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

/** Preserve every contributing source and vintage for a derived default. */
export function derivedEvidence(inputs: readonly { evidence: Evidence }[], derivation: string): Evidence {
  return {
    sources: [...new Set(inputs.flatMap(i => i.evidence.sources))],
    vintage: [...new Set(inputs.map(i => i.evidence.vintage))].join("; "),
    basis: "derived",
    estimated: true,
    derivation,
  };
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

/** Round each nonnegative decimal money component to cents, with half cents upward, before any arithmetic. */
function moneyCents(value: number): bigint {
  const [coefficient, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = BigInt(whole + fraction);
  const shift = Number(exponent) + 2 - fraction.length;
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  return (digits + divisor / 2n) / divisor;
}

function spending(
  home: JurisdictionData | undefined,
  workers: SharedHouseholdQuantities["workers"],
  scenario: UsScenario,
): ResolvedInput<"USD/year"> {
  const grid = home?.sales.spending;
  if (!grid || grid.method === "missing") return missing("USD/year", grid?.reason ?? "Home jurisdiction data missing");
  const { adults, dependents } = scenario.filingUnit;
  const familySize = adults.length + dependents.length;
  let incomeCents = adults.reduce((sum, a) => sum + moneyCents(a.annualQualifyingPension ?? 0), 0n);
  let unknownBenefitCents = 0n;
  if (grid.method === "bls-alaska") {
    incomeCents += adults.reduce((sum, a) => sum + moneyCents(a.grossAnnualWages), 0n);
  } else {
    if (workers.status === "incomplete")
      return missing("USD/year", "Wage bases needed for IRS table income are missing");
    for (const w of workers.value) {
      incomeCents +=
        moneyCents(w.grossAnnualWages) - moneyCents(w.section125Reduction) - moneyCents(w.traditional401kReduction);
    }
    incomeCents += moneyCents(scenario.homeOverrides?.mnPriorYearPropertyTaxRefund?.federallyTaxableAmount ?? 0);
    // Schedule A worksheet line 1 uses AGI plus nontaxable benefits. Repayments can put net benefits below gross.
    for (const b of benefitStatements(scenario.filingUnit)) {
      const taxable = moneyCents(b.taxable);
      incomeCents += taxable;
      if (b.nontaxable !== undefined) incomeCents += moneyCents(b.nontaxable);
      else unknownBenefitCents += moneyCents(b.gross) - taxable;
    }
  }
  // A printed inclusive whole-dollar upper bound includes its cents up to the next whole dollar.
  const row = grid.rows.find(
    r =>
      incomeCents >= moneyCents(r.incomeFrom) &&
      (r.incomeThrough === null || incomeCents < moneyCents(r.incomeThrough) + 100n) &&
      familySize >= r.familySizeFrom &&
      (r.familySizeThrough === null || familySize <= r.familySizeThrough),
  );
  if (!row) return missing("USD/year", "No spending cell for home table income and IRS family size");
  if (row.incomeThrough !== null && incomeCents + unknownBenefitCents >= moneyCents(row.incomeThrough) + 100n) {
    return missing(
      "USD/year",
      "Enter nontaxable Social Security or railroad benefits, or enter annual taxable spending",
    );
  }
  if (grid.method !== "irs-state-cell") {
    return { status: "available", value: row.value, unit: "USD/year", origin: "Default", evidence: grid.evidence };
  }
  if (grid.headingRate.status !== "available") return missing("USD/year", "IRS heading rate missing");
  return {
    status: "available",
    value: row.value / grid.headingRate.value,
    unit: "USD/year",
    origin: "Default",
    evidence: derivedEvidence(
      [grid, grid.headingRate],
      `Home IRS cell ${row.value} / source-edition heading rate ${grid.headingRate.value}; table income cents ${incomeCents}${unknownBenefitCents ? `–${incomeCents + unknownBenefitCents}` : ""}, family size ${familySize}. Shopper spending only, not a Schedule A deduction.`,
    ),
  };
}

/** Inject P5's wage calculator to keep Section 125/401(k) rules in their owning module. */
export function createHouseholdDefaultsResolver(calculateWageBases: WageBaseCalculator): HouseholdDefaultsResolver {
  return (raw, data) => {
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
      housingSubsidyStatus: scenario.housingSubsidyStatus ?? "unknown",
      premiumPayer: {
        workerId: hasWages ? payer : null,
        origin: filingUnit.defaultPremiumPayerId === undefined ? "Default" : "User-entered",
      },
      annualTaxableSpending:
        entries.annualTaxableSpending === undefined
          ? spending(home, workers, scenario)
          : entered(entries.annualTaxableSpending, "USD/year"),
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

export const resolveJurisdictionInputs: JurisdictionInputsResolver = ({ scenario: raw, quantities, data }) => {
  const scenario = parseScenario(raw);
  if (scenario.year !== data.year) throw new Error("Scenario and data year must match");
  const overrides = overridesFor(scenario, data.jurisdiction);
  const local = data.localIncome;
  const component = (name: "countyEffectivePercentOfGross" | "cityEffectivePercentOfGross") =>
    resolveInput(local.status === "available" ? local[name] : { ...local, unit: "percent" }, overrides?.[name]);
  const propertyReliefAlreadyIncluded =
    overrides?.annualPropertyBill !== undefined && (overrides.propertyReliefAlreadyIncluded ?? true);
  const inputs = {
    ...(overrides?.inLakeResidentialCreditClaimed && { inLakeResidentialCreditClaimed: true }),
    ...(overrides?.pa1000 && { pa1000: overrides.pa1000 }),
    ...(overrides?.miFarmland && { miFarmland: overrides.miFarmland }),
    ...(overrides?.miHomesteadTaxableValueExcludingFarmland !== undefined && {
      miHomesteadTaxableValueExcludingFarmland: overrides.miHomesteadTaxableValueExcludingFarmland,
    }),
    ...(overrides?.miHomeHeating && { miHomeHeating: overrides.miHomeHeating }),
    ...(overrides?.ctVehiclePropertyTaxPaid && { ctVehiclePropertyTaxPaid: overrides.ctVehiclePropertyTaxPaid }),
    ...(overrides?.ndPropertyRelief && { ndPropertyRelief: overrides.ndPropertyRelief }),
    ...(overrides?.dcScheduleH && { dcScheduleH: overrides.dcScheduleH }),
    ...(overrides?.marylandLocality && { marylandLocality: overrides.marylandLocality }),
    ...(overrides?.mnPaidLeaveWithheld !== undefined && { mnPaidLeaveWithheld: overrides.mnPaidLeaveWithheld }),
    ...(overrides?.mnPaidLeaveEmployerPickup !== undefined && {
      mnPaidLeaveEmployerPickup: overrides.mnPaidLeaveEmployerPickup,
    }),
    ...(overrides?.mnPriorYearPropertyTaxRefund && {
      mnPriorYearPropertyTaxRefund: overrides.mnPriorYearPropertyTaxRefund,
    }),
    ...(overrides?.mnHomesteadRefundReceived && { mnHomesteadRefundReceived: overrides.mnHomesteadRefundReceived }),
    ...(overrides?.nhHomesteadRelief && { nhHomesteadRelief: overrides.nhHomesteadRelief }),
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
        : overrides?.annualPropertyBill !== undefined
          ? entered(overrides.annualPropertyBill, "USD/year")
          : product(
              [quantities.homeValue, resolveInput(data.housing.ownerEffectiveRate)],
              "USD/year",
              1,
              "Shared home value × destination effective owner rate; relief is handled once by the housing-credit stage.",
            ),
    propertyReliefAlreadyIncluded,
    annualQualifyingRent: product(
      [quantities.monthlyQualifyingRent, quantities.qualifyingRentMonths],
      "USD/year",
      1,
      "Shared monthly qualifying rent (ACS gross-rent proxy unless entered) × qualifying months; no renter credit calculated here.",
    ),
  };
  if (
    data.jurisdiction === "US-IN" &&
    quantities.tenure === "owner" &&
    !propertyReliefAlreadyIncluded &&
    scenario.filingUnit.adults.some(({ age, legallyBlind }) => outsideWorkingAgeCoverage({ age, legallyBlind }))
  )
    inputs.annualOwnerTax = missing(
      "USD/year",
      "Enter the Indiana property bill after senior or blindness relief (#696)",
    );
  // The final DC lease determines Schedule H. Tax paid on the former home still enters the ledger and Schedule A.
  const housing = overrides?.dcScheduleH;
  if (housing?.priorDcOwnerMonths)
    inputs.annualOwnerTax =
      overrides?.annualPropertyBill === undefined
        ? missing("USD/year", "Enter the actual DC tax paid on the former home (#702)")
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
  if (
    data.jurisdiction === "US-DC" &&
    (quantities.tenure === "owner" || overrides?.dcScheduleH?.priorDcOwnerMonths) &&
    !propertyReliefAlreadyIncluded &&
    overrides?.annualPropertyBill !== 0 &&
    scenario.filingUnit.adults.some(({ age, legallyBlind }) => outsideWorkingAgeCoverage({ age, legallyBlind }))
  )
    inputs.annualOwnerTax = missing(
      "USD/year",
      "Enter the actual DC property bill after applicable owner relief (#702)",
    );
  const inCountyTax = resolveIndianaCountyTax(scenario, quantities, inputs, data);
  return inCountyTax ? { ...inputs, inCountyTax } : inputs;
};
