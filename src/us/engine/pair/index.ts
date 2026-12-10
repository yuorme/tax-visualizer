// P11: one household modelled as two alternative full-year residences, California and a Canadian province.
// Monetary entries are converted to each side's currency before tax; results are converted after tax.
import { z } from "zod";
import workingAgeCoverage from "../../../../data/us/working-age-coverage.json" with { type: "json" };
import type { YearData } from "../../../data/schema.ts";
import { blank, compute, type Household, type Result } from "../../../engine/index.ts";
import type { UsScenario } from "../../contracts/household.ts";
import type { HealthCost, TaxLineIdentity } from "../../contracts/stages.ts";
import {
  type CoverageGap,
  type Covered,
  type Evidence,
  filingStatusSchema,
  nonnegativeSchema,
  type ResolvedInput,
  taxYearSchema,
} from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../household.ts";
import { type Currency, convert, currencySchema, type Fx } from "./fx.ts";

export const PAIR_US_JURISDICTION = "US-CA";
const provinceSchema = z.enum(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"]);
const idSchema = z.string().min(1);

/**
 * The profile both engines support: one or two working-age wage earners and their own minor children, living
 * together all year at one address with no other income. Every monetary entry is annual unless named monthly,
 * in inputCurrency, except an actual property bill, which is in its own side's currency.
 */
export const pairScenarioSchema = z
  .strictObject({
    year: taxYearSchema,
    province: provinceSchema,
    inputCurrency: currencySchema,
    displayCurrency: currencySchema,
    // Explicit and attested: a Canadian marital or common-law status never selects a US filing status.
    usFilingStatus: filingStatusSchema,
    eligibleForUsFilingStatus: z.literal(true),
    adults: z
      .array(
        z.strictObject({
          id: idSchema,
          age: z.int().min(18).max(workingAgeCoverage.maximumAttainedAge),
          eligibleSsn: z.boolean(),
          grossAnnualWages: nonnegativeSchema,
          // US employee premium; omitted uses the US default. Canada assumes public coverage with no premium.
          annualHealthPremium: nonnegativeSchema.optional(),
          healthPremiumTreatment: z.enum(["section125", "after-tax"]).optional(),
        }),
      )
      .min(1)
      .max(2),
    // The adults' own children under 17 at year end, living in the home all year and not self-supporting.
    children: z.array(z.strictObject({ id: idSchema, age: z.int().min(0).max(16), eligibleSsn: z.boolean() })),
    tenure: z.enum(["owner", "renter"]),
    household: z.strictObject({
      annualTaxableSpending: nonnegativeSchema.optional(),
      homeValue: nonnegativeSchema.optional(),
      monthlyRent: nonnegativeSchema.optional(),
      annualDistance: nonnegativeSchema.optional(),
      distanceUnit: z.enum(["km", "miles"]).optional(),
      litresPer100Km: nonnegativeSchema.optional(),
    }),
    // A bill belongs to one real address, so it replaces only that side's estimate.
    actualPropertyBill: z.strictObject({ side: z.enum(["US", "CA"]), annualAmount: nonnegativeSchema }).optional(),
  })
  .superRefine((s, ctx) => {
    const couple = s.adults.length === 2;
    if (couple !== (s.usFilingStatus === "married-filing-jointly"))
      ctx.addIssue({
        code: "custom",
        path: ["usFilingStatus"],
        message: "Two adults must be eligible to file jointly; one adult files single or head of household",
      });
    if (s.usFilingStatus === "head-of-household" && !s.children.length)
      ctx.addIssue({ code: "custom", path: ["usFilingStatus"], message: "Head of household needs a child" });
    const ids = [...s.adults, ...s.children].map(p => p.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "person IDs must be unique" });
    if (s.tenure === "owner" && s.household.monthlyRent !== undefined)
      ctx.addIssue({ code: "custom", path: ["household", "monthlyRent"], message: "rent requires renter tenure" });
    if (s.tenure === "renter" && s.household.homeValue !== undefined)
      ctx.addIssue({ code: "custom", path: ["household", "homeValue"], message: "home value requires owner tenure" });
    if (s.tenure === "renter" && s.actualPropertyBill)
      ctx.addIssue({ code: "custom", path: ["actualPropertyBill"], message: "a renter has no owner bill" });
    if ((s.household.annualDistance === undefined) !== (s.household.distanceUnit === undefined))
      ctx.addIssue({ code: "custom", path: ["household", "distanceUnit"], message: "enter distance with its unit" });
  });
export type PairScenario = z.infer<typeof pairScenarioSchema>;

/** Both sides report every amount in these groups, so their totals cover the same taxes and family transfers. */
export type PairCategory = "income" | "employee-payroll" | "sales" | "property" | "gasoline" | "credits-and-benefits";
const usCategory = {
  income: "income",
  "local-income": "income",
  "employee-payroll": "employee-payroll",
  sales: "sales",
  property: "property",
  gasoline: "gasoline",
  "refundable-credit": "credits-and-benefits",
} as const satisfies Record<TaxLineIdentity["category"], PairCategory>;
const emptyCategories = (): Record<PairCategory, number> => ({
  income: 0,
  "employee-payroll": 0,
  sales: 0,
  property: 0,
  gasoline: 0,
  "credits-and-benefits": 0,
});

/** One shared quantity on both sides. Defaults are resolved once, from the California home, in USD. */
export interface SharedAmount {
  origin: "Default" | "User-entered";
  usd: number;
  cad: number;
  evidence?: Evidence;
}
export interface SharedDriving {
  distance: { origin: "Default" | "User-entered"; miles: number; km: number; evidence?: Evidence };
  litresPer100Km: { origin: "Default" | "User-entered"; value: number; evidence?: Evidence };
}

export interface PairSide<C extends Currency> {
  currency: C;
  byCategory: Record<PairCategory, number>;
  /** Signed native total; for an incomplete side, the known subtotal. */
  nativeTotal: number;
  displayTotal: number;
}

export interface PairResult {
  year: PairScenario["year"];
  displayCurrency: Currency;
  fx: Pick<Fx["cadPerUsd"], "value" | "kind" | "observedOn" | "evidence">;
  inputs: {
    us: UsScenario;
    canada: Household;
    grossAnnualWages: readonly { id: string; usd: number; cad: number }[];
    annualTaxableSpending: SharedAmount;
    housing: { kind: "home-value" | "monthly-rent" } & SharedAmount;
    driving: SharedDriving;
  };
  us: PairSide<"USD"> & { jurisdiction: typeof PAIR_US_JURISDICTION; result: HouseholdJurisdictionResult };
  canada: PairSide<"CAD"> & { province: PairScenario["province"]; result: Result };
  /** US minus Canada in the display currency, only when both sides price every line. */
  matched: { status: "complete"; difference: number } | { status: "incomplete"; difference: null; gaps: CoverageGap[] };
  /** Never part of a tax total or the difference. */
  healthCost: {
    us: Covered<{ native: HealthCost; display: number }>;
    canada: { annualEmployeePremium: 0; display: 0; basis: "public-coverage" };
  };
  /** Gross wages before payroll exclusions, in the display currency, for both sides. */
  grossAnnualWageDenominator: number;
}

const whole = (value: number) => Math.round(value);

function shared(input: ResolvedInput, entered: number | undefined, inputCurrency: Currency, fx: Fx): SharedAmount {
  if (input.status !== "available") throw new Error(`shared input unavailable: ${input.reason}`);
  if (entered !== undefined) {
    // Keep the entry exact on its own side; the engine on the other side receives whole converted units.
    const other = whole(convert(entered, inputCurrency, inputCurrency === "USD" ? "CAD" : "USD", fx));
    return inputCurrency === "USD"
      ? { origin: "User-entered", usd: entered, cad: other }
      : { origin: "User-entered", usd: other, cad: entered };
  }
  if (input.origin !== "Default") throw new Error("a resolved entry must come from the pair scenario");
  return {
    origin: "Default",
    usd: input.value,
    cad: whole(convert(input.value, "USD", "CAD", fx)),
    evidence: input.evidence,
  };
}

function usScenarioOf(s: PairScenario, fx: Fx, kmPerMile: number): UsScenario {
  const usd = (value: number) =>
    s.inputCurrency === "USD" ? value : whole(convert(value, s.inputCurrency, "USD", fx));
  const h = s.household;
  const miles =
    h.annualDistance === undefined
      ? undefined
      : h.distanceUnit === "miles"
        ? h.annualDistance
        : h.annualDistance / kmPerMile;
  const bill = s.actualPropertyBill?.side === "US" ? s.actualPropertyBill.annualAmount : undefined;
  return {
    country: "US",
    year: s.year,
    home: PAIR_US_JURISDICTION,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: s.tenure,
    filingUnit: {
      filingStatus: s.usFilingStatus,
      eligibleForFilingStatus: s.eligibleForUsFilingStatus,
      adults: s.adults.map(a => ({
        id: a.id,
        age: a.age,
        eligibleSsn: a.eligibleSsn,
        grossAnnualWages: usd(a.grossAnnualWages),
        ...(a.annualHealthPremium !== undefined && { annualHealthPremium: usd(a.annualHealthPremium) }),
        ...(a.healthPremiumTreatment && { healthPremiumTreatment: a.healthPremiumTreatment }),
      })),
      dependents: s.children.map(c => ({
        id: c.id,
        age: c.age,
        eligibleSsn: c.eligibleSsn,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      })),
    },
    household: {
      ...(h.annualTaxableSpending !== undefined && { annualTaxableSpending: usd(h.annualTaxableSpending) }),
      ...(h.homeValue !== undefined && { homeValue: usd(h.homeValue) }),
      ...(h.monthlyRent !== undefined && { monthlyQualifyingRent: usd(h.monthlyRent) }),
      ...(miles !== undefined && { annualMiles: miles }),
      ...(h.litresPer100Km !== undefined && { litresPer100Km: h.litresPer100Km }),
    },
    ...(bill !== undefined && {
      homeOverrides: { home: PAIR_US_JURISDICTION, year: s.year, annualPropertyBill: bill },
    }),
  };
}

function driving(miles: ResolvedInput, litres: ResolvedInput, s: PairScenario, kmPerMile: number): SharedDriving {
  if (miles.status !== "available" || litres.status !== "available") throw new Error("shared driving unavailable");
  const { annualDistance, distanceUnit } = s.household;
  const evidence = (input: typeof miles) =>
    input.status === "available" && input.origin === "Default" ? { evidence: input.evidence } : {};
  return {
    distance: {
      origin: miles.origin,
      miles: miles.value,
      // An entry in kilometres stays exact on the Canadian side.
      km: annualDistance !== undefined && distanceUnit === "km" ? annualDistance : miles.value * kmPerMile,
      ...evidence(miles),
    },
    litresPer100Km: { origin: litres.origin, value: litres.value, ...evidence(litres) },
  };
}

function usSide(result: HouseholdJurisdictionResult, toDisplay: (usd: number) => number): PairResult["us"] {
  const byCategory = emptyCategories();
  for (const line of result.tax.lines)
    if (line.amount !== undefined) byCategory[usCategory[line.category]] += line.amount;
  const nativeTotal = result.tax.netYearlyTax ?? result.tax.knownTaxSubtotal;
  return {
    jurisdiction: PAIR_US_JURISDICTION,
    currency: "USD",
    byCategory,
    nativeTotal,
    displayTotal: toDisplay(nativeTotal),
    result,
  };
}

function canadaSide(
  province: PairScenario["province"],
  result: Result,
  toDisplay: (cad: number) => number,
): PairResult["canada"] {
  // No province charges consumer carbon in 2026. A charge, including its heating part, has no US counterpart.
  if (result.carbon) throw new Error(`${province}: classify the carbon charge before pairing`);
  const byCategory: Record<PairCategory, number> = {
    income: result.incomeTax,
    "employee-payroll": result.payroll,
    sales: result.sales,
    property: result.property,
    gasoline: result.fuel?.total ?? 0,
    "credits-and-benefits": -result.benefits,
  };
  return {
    province,
    currency: "CAD",
    byCategory,
    nativeTotal: result.total,
    displayTotal: toDisplay(result.total),
    result,
  };
}

export interface PairData {
  us: UsYearData;
  canada: YearData;
  fx: Fx;
}

/** Compute California and one province for the same household, then their difference in the display currency. */
export function calculatePair(raw: unknown, data: PairData): PairResult {
  const s = pairScenarioSchema.parse(raw);
  const { fx } = data;
  if (data.us.year !== s.year || data.canada.year !== s.year || fx.year !== s.year)
    throw new Error("Pair scenario, both years' data and the exchange rate must share one tax year");
  const province = data.canada.provinces.find(p => p.code === s.province);
  if (!province) throw new Error(`No ${s.year} data for ${s.province}`);
  const column = data.us.jurisdictions.find(j => j.jurisdiction === PAIR_US_JURISDICTION);
  if (!column) throw new Error(`No ${s.year} data for ${PAIR_US_JURISDICTION}`);
  const kmFactor = data.us.federal.defaults.kmPerMile;
  if (kmFactor.status !== "available") throw new Error("Kilometres per mile missing from US federal data");
  const kmPerMile = kmFactor.value;

  const usScenario = usScenarioOf(s, fx, kmPerMile);
  const usAnswer = calculateHousehold(usScenario, { ...data.us, jurisdictions: [column] });
  const q = usAnswer.quantities;
  const usResult = usAnswer.results[0];

  const cad = (value: number) =>
    s.inputCurrency === "CAD" ? value : whole(convert(value, s.inputCurrency, "CAD", fx));
  const spending = shared(q.annualTaxableSpending, s.household.annualTaxableSpending, s.inputCurrency, fx);
  const housing =
    s.tenure === "owner"
      ? { kind: "home-value" as const, ...shared(q.homeValue, s.household.homeValue, s.inputCurrency, fx) }
      : {
          kind: "monthly-rent" as const,
          ...shared(q.monthlyQualifyingRent, s.household.monthlyRent, s.inputCurrency, fx),
        };
  const drive = driving(q.annualMiles, q.litresPer100Km, s, kmPerMile);
  const children = s.children.map(c => c.age);
  const canadaHousehold: Household = {
    people: s.adults.map(a => blank(cad(a.grossAnnualWages))),
    active: 0,
    spouse: s.adults.length === 2,
    adults: s.adults.length,
    kids: children.length,
    under6: children.filter(age => age < 6).length,
    childAges: children,
    useBpa: true,
    whRate: 0,
    useCredits: true,
    homeValue: housing.kind === "home-value" ? housing.cad : 0,
    rent: housing.kind === "monthly-rent" ? housing.cad : 0,
    monthlySpending: spending.cad / 12,
    ...(s.actualPropertyBill?.side === "CA" && {
      propertyTaxBills: { [s.province]: s.actualPropertyBill.annualAmount },
    }),
    driving: { km: drive.distance.km, lPer100km: drive.litresPer100Km.value },
  };
  const canadaResult = compute(data.canada, province, canadaHousehold);

  const display = (from: Currency) => (amount: number) => convert(amount, from, s.displayCurrency, fx);
  const us = usSide(usResult, display("USD"));
  const canada = canadaSide(s.province, canadaResult, display("CAD"));
  const health = usResult.healthCost;
  return {
    year: s.year,
    displayCurrency: s.displayCurrency,
    fx: {
      value: fx.cadPerUsd.value,
      kind: fx.cadPerUsd.kind,
      observedOn: fx.cadPerUsd.observedOn,
      evidence: fx.cadPerUsd.evidence,
    },
    inputs: {
      us: usScenario,
      canada: canadaHousehold,
      grossAnnualWages: s.adults.map((a, i) => ({
        id: a.id,
        usd: usScenario.filingUnit.adults[i].grossAnnualWages,
        cad: canadaHousehold.people[i].ord,
      })),
      annualTaxableSpending: spending,
      housing,
      driving: drive,
    },
    us,
    canada,
    matched:
      usResult.tax.status === "complete"
        ? { status: "complete", difference: us.displayTotal - canada.displayTotal }
        : { status: "incomplete", difference: null, gaps: usResult.tax.gaps },
    healthCost: {
      us:
        health.status === "complete"
          ? {
              status: "complete",
              value: { native: health.value, display: display("USD")(health.value.annualEmployeePremium) },
            }
          : health,
      canada: { annualEmployeePremium: 0, display: 0, basis: "public-coverage" },
    },
    grossAnnualWageDenominator: s.adults.reduce(
      (sum, a) => sum + convert(a.grossAnnualWages, s.inputCurrency, s.displayCurrency, fx),
      0,
    ),
  };
}
