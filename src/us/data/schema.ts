import { z } from "zod";
import { filingUnitSchema, homeOverridesSchema, householdEntriesSchema } from "../contracts/household.ts";
import {
  type Datum,
  datumSchema,
  evidenceSchema,
  identifierSchema,
  inapplicableSchema,
  jurisdictionSchema,
  missingSchema,
  nonnegativeSchema,
  periodSchema,
  stateFilingStatusSchema,
  taxYearSchema,
  unitSchema,
} from "../contracts/values.ts";

export const sourceSchema = z.strictObject({
  label: z.string().min(1),
  publisher: z.string().min(1),
  url: z.url(),
  vintage: z.string().min(1),
  publishedOn: z.iso.date().optional(),
  retrievedOn: z.iso.date().optional(),
  publicationStatus: z.enum(["final", "draft"]),
});
export const sourceFileSchema = z.record(identifierSchema, sourceSchema);
export const sourcesSchema = sourceFileSchema.refine(s => Object.keys(s).length > 0, "sources required");

// Open program IDs let later rule PRs add formulas without a year branch. Every numeric leaf remains validated.
// Grouping uses { fields: ... } so a malformed numeric datum cannot pass as an arbitrary object.
export type Parameter = Datum | string | boolean | Parameter[] | { fields: Record<string, Parameter> };
export const parameterSchema: z.ZodType<Parameter> = z.lazy(() =>
  z.union([
    ...unitSchema.options.map(unit => datumSchema(unit)),
    z.string(),
    z.boolean(),
    z.array(parameterSchema),
    z.strictObject({ fields: z.record(identifierSchema, parameterSchema) }),
  ]),
);

export const stageSchema = z.enum([
  "federal-income",
  "federal-payroll",
  "state-base",
  "state-schedule",
  "state-credit",
  "state-federal-subtraction",
  "employee-payroll",
  "housing-credit",
]);

export function programSetSchema<Stage extends z.infer<typeof stageSchema>>(stage: Stage) {
  return z.discriminatedUnion("status", [
    z
      .strictObject({
        status: z.literal("available"),
        programs: z
          .array(
            z.strictObject({
              id: identifierSchema,
              program: identifierSchema,
              stage: z.literal(stage),
              effective: periodSchema,
              evidence: evidenceSchema,
              filingStatuses: z.array(stateFilingStatusSchema).min(1),
              params: z.record(identifierSchema, parameterSchema),
            }),
          )
          .min(1),
      })
      .superRefine((set, ctx) => {
        for (let i = 0; i < set.programs.length; i++) {
          const p = set.programs[i];
          if (stage.startsWith("federal-") && p.filingStatuses.includes("married-filing-separately")) {
            ctx.addIssue({
              code: "custom",
              path: ["programs", i, "filingStatuses"],
              message: "separate federal returns are outside launch scope",
            });
          }
          if (new Set(p.filingStatuses).size !== p.filingStatuses.length) {
            ctx.addIssue({
              code: "custom",
              path: ["programs", i, "filingStatuses"],
              message: "duplicate filing status",
            });
          }
          for (const previous of set.programs.slice(0, i)) {
            if (
              p.id === previous.id &&
              p.effective.from <= previous.effective.through &&
              previous.effective.from <= p.effective.through
            ) {
              ctx.addIssue({ code: "custom", path: ["programs", i], message: "overlapping dates for program ID" });
            }
          }
        }
      }),
    missingSchema,
    inapplicableSchema,
  ]);
}
export type ProgramSet = z.infer<ReturnType<typeof programSetSchema>>;

function derivedDatumSchema<U extends z.infer<typeof unitSchema>>(unit: U) {
  return datumSchema(unit).refine(
    d => d.status !== "available" || (d.evidence.estimated && !!d.evidence.derivation),
    "derived defaults require estimated: true and a derivation",
  );
}

function positiveDatumSchema<U extends z.infer<typeof unitSchema>>(unit: U) {
  return datumSchema(unit).refine(d => d.status !== "available" || d.value > 0, "conversion factor must be positive");
}

export const datedFuelSchema = z.discriminatedUnion("status", [
  z
    .strictObject({
      status: z.literal("available"),
      // USD per US gallon, with general sales tax removed to prevent double counting.
      salesTaxExcluded: z.literal(true),
      periods: z.array(z.strictObject({ effective: periodSchema, rate: datumSchema("USD/US-gallon") })).min(1),
    })
    .superRefine((fuel, ctx) => {
      for (let i = 1; i < fuel.periods.length; i++) {
        const expected = new Date(`${fuel.periods[i - 1].effective.through}T00:00:00Z`);
        if (!Number.isFinite(expected.getTime())) continue; // Date schema supplies the validation error.
        expected.setUTCDate(expected.getUTCDate() + 1);
        if (fuel.periods[i].effective.from !== expected.toISOString().slice(0, 10)) {
          ctx.addIssue({
            code: "custom",
            path: ["periods", i],
            message: "fuel periods must be contiguous and ordered",
          });
        }
      }
    }),
  missingSchema,
]);

// Bounds are inclusive. Null is an open end, never Infinity in a portable YAML/JSON contract.
const spendingRowsSchema = z
  .array(
    z.strictObject({
      incomeFrom: nonnegativeSchema,
      incomeThrough: nonnegativeSchema.nullable(),
      familySizeFrom: nonnegativeSchema.int().positive(),
      familySizeThrough: nonnegativeSchema.int().positive().nullable(),
      value: nonnegativeSchema,
    }),
  )
  .min(1)
  .superRefine((rows, ctx) => {
    rows.forEach((r, i) => {
      if (
        (r.incomeThrough !== null && r.incomeThrough < r.incomeFrom) ||
        (r.familySizeThrough !== null && r.familySizeThrough < r.familySizeFrom)
      ) {
        ctx.addIssue({ code: "custom", path: [i], message: "grid bounds must be ordered" });
      }
      if (
        rows
          .slice(0, i)
          .some(
            p =>
              r.incomeFrom <= (p.incomeThrough ?? Infinity) &&
              p.incomeFrom <= (r.incomeThrough ?? Infinity) &&
              r.familySizeFrom <= (p.familySizeThrough ?? Infinity) &&
              p.familySizeFrom <= (r.familySizeThrough ?? Infinity),
          )
      ) {
        ctx.addIssue({ code: "custom", path: [i], message: "spending grid cells overlap" });
      }
    });
  });
const gridFields = {
  evidence: evidenceSchema,
  incomeUnit: z.literal("USD/year"),
  familySizeUnit: z.literal("count"),
  valueUnit: z.literal("USD/year"),
  rows: spendingRowsSchema,
};
export const spendingSchema = z.discriminatedUnion("method", [
  z
    .strictObject({ method: z.literal("irs-state-cell"), ...gridFields, headingRate: datumSchema("fraction") })
    .superRefine((s, ctx) => {
      if (s.headingRate.status !== "available" || s.headingRate.value <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["headingRate"],
          message: "IRS cells need a positive source-edition heading rate",
        });
      } else if (s.headingRate.evidence.vintage !== s.evidence.vintage) {
        ctx.addIssue({
          code: "custom",
          path: ["headingRate"],
          message: "replace IRS cells and heading rates together",
        });
      }
    }),
  z
    .strictObject({ method: z.literal("bls-alaska"), ...gridFields })
    .refine(s => s.evidence.estimated && !!s.evidence.derivation, "BLS spending is an inferred estimate"),
  z
    .strictObject({ method: z.literal("population-weighted-irs"), ...gridFields })
    .refine(s => s.evidence.estimated && !!s.evidence.derivation, "weighted IRS spending is an inferred estimate"),
  z.strictObject({ method: z.literal("missing"), reason: z.string().min(1) }),
]);

export const localIncomeSchema = z.discriminatedUnion("status", [
  z
    .strictObject({
      status: z.literal("available"),
      countyEffectivePercentOfGross: datumSchema("percent"),
      cityEffectivePercentOfGross: datumSchema("percent"),
      basicEffectivePercentOfGross: datumSchema("percent"),
      residentCityReturns: z
        .strictObject({
          program: z.literal("mi-resident-city-income"),
          evidence: evidenceSchema,
          seniorAge: nonnegativeSchema.int(),
          cities: z.record(
            identifierSchema,
            z.strictObject({
              rateFraction: nonnegativeSchema.max(1),
              exemptionDollars: nonnegativeSchema.int(),
              keepsCents: z.literal(true).optional(),
              noAgeOrBlindAllowance: z.literal(true).optional(),
              allowsClaimableFiler: z.literal(true).optional(),
              retirementRule: z.enum(["death-beneficiary", "inherited-ira", "exempt"]).optional(),
            }),
          ),
        })
        .optional(),
      workerOccupationalSchedules: z
        .strictObject({
          program: z.literal("worker-occupational-areas-v2"),
          evidence: evidenceSchema,
          countyAdjustments: z.record(
            identifierSchema,
            z.strictObject({
              countyLevyId: identifierSchema,
              treatment: z.union([
                z.literal("exclude"),
                z.literal("credit-city"),
                z.strictObject({ rateFraction: nonnegativeSchema.max(1) }),
              ]),
              evidence: evidenceSchema,
            }),
          ),
          levies: z.record(
            identifierSchema,
            z.strictObject({
              evidence: evidenceSchema,
              exemptBelowAnnualWages: nonnegativeSchema.optional(),
              seniorExemption: z
                .strictObject({
                  minimumAge: nonnegativeSchema.int(),
                  ageAt: z.enum(["year-start", "year-end"]),
                  exemptWages: z.union([nonnegativeSchema, z.literal("all")]),
                })
                .optional(),
              tiers: z
                .array(
                  z.strictObject({
                    rateFraction: nonnegativeSchema.max(1),
                    rateChange: z
                      .strictObject({ from: z.iso.date(), rateFraction: nonnegativeSchema.max(1) })
                      .optional(),
                    maxAnnualWages: nonnegativeSchema.optional(),
                    maxAnnualTax: nonnegativeSchema.optional(),
                  }),
                )
                .min(1),
            }),
          ),
        })
        .optional(),
      fixedMonthlyCityFees: z
        .strictObject({
          program: z.literal("co-city-occupational-fees-v1"),
          evidence: evidenceSchema,
          monthsPerYear: datumSchema("months"),
          cities: z.record(
            identifierSchema,
            z.strictObject({
              evidence: evidenceSchema,
              monthlyFee: datumSchema("USD/month"),
              monthlyEarningsMinimum: datumSchema("USD/month"),
              /** Whether pay of exactly the minimum already owes the fee. */
              minimumTest: z.enum(["at-least", "above"]),
            }),
          ),
        })
        .optional(),
      cityWageTaxes: z
        .strictObject({
          program: z.literal("de-wilmington-wage-tax-v1"),
          evidence: evidenceSchema,
          cities: z.record(
            identifierSchema,
            z.strictObject({
              evidence: evidenceSchema,
              rate: datumSchema("fraction"),
              wageBase: z.literal("after-section125"),
            }),
          ),
        })
        .optional(),
      benchmark: z
        .strictObject({
          filingStatus: z.literal("single"),
          grossAnnualWages: datumSchema("USD/year"),
          dependents: z.literal(0),
          residenceAndWork: z.literal("same-locality"),
        })
        .optional(),
      population: z
        .strictObject({
          stateTotal: datumSchema("count"),
          // Mutually exclusive areas include untaxed residents. District levies occur in one component only.
          areas: z
            .array(
              z
                .strictObject({
                  id: identifierSchema,
                  residents: datumSchema("count"),
                  countyAnnualTaxAtBenchmark: datumSchema("USD/year"),
                  cityAnnualTaxAtBenchmark: datumSchema("USD/year"),
                  levies: z.array(
                    z.strictObject({
                      id: identifierSchema,
                      // School/district levies belong to one component, never both.
                      component: z.enum(["county", "city"]),
                      onlyAboveBenchmark: z.boolean(),
                      statutoryBase: z.strictObject({
                        kind: z.enum([
                          "gross-wages",
                          "federal-adjusted-gross-income",
                          "state-adjusted-gross-income",
                          "state-taxable-income",
                          "local-taxable-income",
                          "state-income-tax",
                          "per-worker",
                        ]),
                        definition: z.string().min(1),
                      }),
                      effective: periodSchema,
                      evidence: evidenceSchema,
                      annualTaxAtBenchmark: datumSchema("USD/year"),
                      effectivePercentOfGross: derivedDatumSchema("percent"),
                    }),
                  ),
                })
                .superRefine((area, ctx) => {
                  for (const component of ["county", "city"] as const) {
                    const tax =
                      component === "county" ? area.countyAnnualTaxAtBenchmark : area.cityAnnualTaxAtBenchmark;
                    if (
                      tax.status === "available" &&
                      tax.value > 0 &&
                      !area.levies.some(levy => levy.component === component)
                    ) {
                      ctx.addIssue({
                        code: "custom",
                        path: ["levies"],
                        message: `positive ${component} benchmark tax requires a matching levy`,
                      });
                    }
                  }
                  for (let i = 0; i < area.levies.length; i++) {
                    const levy = area.levies[i];
                    if (
                      area.levies
                        .slice(0, i)
                        .some(
                          previous =>
                            previous.id === levy.id &&
                            levy.effective.from <= previous.effective.through &&
                            previous.effective.from <= levy.effective.through,
                        )
                    ) {
                      ctx.addIssue({
                        code: "custom",
                        path: ["levies", i],
                        message: "overlapping dates for the same levy ID within an area",
                      });
                    }
                  }
                }),
            )
            .min(1),
        })
        .optional(),
    })
    .superRefine((local, ctx) => {
      if (local.residentCityReturns) {
        const cities = new Set(local.population?.areas.flatMap(a => a.levies.map(l => l.id)));
        const schedules = Object.keys(local.residentCityReturns.cities);
        if (!cities.size || cities.size !== schedules.length || schedules.some(id => !cities.has(id))) {
          ctx.addIssue({ code: "custom", message: "resident city schedules must match the population levy IDs" });
        }
      }
      if (local.workerOccupationalSchedules) {
        const levyIds = new Set(local.population?.areas.flatMap(a => a.levies.map(l => l.id)));
        const schedules = Object.keys(local.workerOccupationalSchedules.levies);
        for (const [id, rule] of Object.entries(local.workerOccupationalSchedules.countyAdjustments)) {
          const area = local.population?.areas.find(a => a.id === id);
          if (
            !area?.levies.some(l => l.component === "county" && l.id === rule.countyLevyId) ||
            (rule.treatment === "credit-city" && area.levies.filter(l => l.component === "city").length !== 1) ||
            (typeof rule.treatment === "object" && !schedules.includes(rule.countyLevyId))
          ) {
            ctx.addIssue({ code: "custom", message: `invalid county adjustment for ${id}` });
          }
        }
        if (!local.benchmark || !levyIds.size || !schedules.length || schedules.some(id => !levyIds.has(id))) {
          ctx.addIssue({
            code: "custom",
            message: "worker occupational schedules must match existing population levy IDs and benchmark",
          });
        }
      }
      if (local.fixedMonthlyCityFees) {
        const levyIds = new Set(
          local.population?.areas.flatMap(a => a.levies.filter(l => l.component === "city").map(l => l.id)),
        );
        const schedules = Object.keys(local.fixedMonthlyCityFees.cities);
        if (!levyIds.size || levyIds.size !== schedules.length || schedules.some(id => !levyIds.has(id))) {
          ctx.addIssue({
            code: "custom",
            message: "fixed monthly city fee schedules must match the population city levy IDs",
          });
        }
      }
      if (local.cityWageTaxes) {
        const levyIds = new Set(
          local.population?.areas.flatMap(a => a.levies.filter(l => l.component === "city").map(l => l.id)),
        );
        const schedules = Object.keys(local.cityWageTaxes.cities);
        if (!levyIds.size || levyIds.size !== schedules.length || schedules.some(id => !levyIds.has(id))) {
          ctx.addIssue({
            code: "custom",
            message: "city wage tax schedules must match the population city levy IDs",
          });
        }
      }
      const rates = [
        local.countyEffectivePercentOfGross,
        local.cityEffectivePercentOfGross,
        local.basicEffectivePercentOfGross,
      ];
      for (const [i, rate] of rates.entries()) {
        if (rate.status === "available" && rate.value > 0 && (!rate.evidence.estimated || !rate.evidence.derivation)) {
          const field = [
            "countyEffectivePercentOfGross",
            "cityEffectivePercentOfGross",
            "basicEffectivePercentOfGross",
          ][i];
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: "population-weighted local rates require estimated: true and a derivation",
          });
        }
      }
      if (rates.every(r => r.status === "available")) {
        const [county, city, basic] = rates.map(r => (r.status === "available" ? r.value : NaN));
        if (Math.abs(county + city - basic) > 1e-9)
          ctx.addIssue({ code: "custom", message: "county and city must reproduce Basic" });
        if (basic > 0 && (!local.benchmark || !local.population))
          ctx.addIssue({ code: "custom", message: "positive local estimates require benchmark and population inputs" });
      }
      if (local.population) {
        const { stateTotal, areas } = local.population;
        if (new Set(areas.map(a => a.id)).size !== areas.length)
          ctx.addIssue({ code: "custom", message: "duplicate local area" });
        if (stateTotal.status === "available" && areas.every(a => a.residents.status === "available")) {
          const sum = areas.reduce((s, a) => s + (a.residents.status === "available" ? a.residents.value : 0), 0);
          if (sum !== stateTotal.value)
            ctx.addIssue({ code: "custom", message: "local populations must reconcile to state total" });
        }
      }
    }),
  missingSchema,
  inapplicableSchema,
]);

export const nhDp8TownSchema = z.strictObject({
  id: identifierSchema,
  label: z.string().min(1),
  equalizationRatio: z.number().positive(),
  stateEducationTaxPerThousand: nonnegativeSchema,
  estimated: z.boolean().optional(),
});
export type NhDp8Town = z.infer<typeof nhDp8TownSchema>;

export const jurisdictionDataSchema = z
  .strictObject({
    jurisdiction: jurisdictionSchema,
    // Copied from the year's federal worksheet for standalone filed state returns.
    federalBenefitLimits: z.record(identifierSchema, parameterSchema).optional(),
    nhDp8Towns: z.array(nhDp8TownSchema).optional(),
    name: z.string().min(1),
    year: taxYearSchema,
    incomeTax: z.strictObject({
      base: programSetSchema("state-base"),
      schedule: programSetSchema("state-schedule"),
      credits: programSetSchema("state-credit"),
      federalSubtraction: programSetSchema("state-federal-subtraction"),
    }),
    employeePayroll: programSetSchema("employee-payroll"),
    housingCredits: programSetSchema("housing-credit"),
    localIncome: localIncomeSchema,
    wvServiceFeeWeeks: derivedDatumSchema("weeks/year").optional(),
    sales: z.strictObject({
      stateRate: datumSchema("percent"),
      weightedLocalRate: derivedDatumSchema("percent"),
      combinedRate: datumSchema("percent"),
      spending: spendingSchema,
    }),
    housing: z.strictObject({
      medianOwnerValue: datumSchema("USD"),
      ownerEffectiveRate: derivedDatumSchema("fraction"),
      aggregateOwnerTaxes: datumSchema("USD/year"),
      aggregateOwnerValue: datumSchema("USD"),
      monthlyGrossRent: datumSchema("USD/month"),
    }),
    driving: z.strictObject({
      milesPerDriver: derivedDatumSchema("miles/driver/year"),
      lightDutyMiles: datumSchema("miles/year"),
      licensedDrivers: datumSchema("count"),
      gasoline: datedFuelSchema,
    }),
  })
  .superRefine((d, ctx) => {
    if (d.jurisdiction === "US-DC" && d.localIncome.status !== "inapplicable") {
      ctx.addIssue({ code: "custom", path: ["localIncome"], message: "DC county/city lines are inapplicable" });
    }
    if (d.sales.spending.method === "bls-alaska" && d.jurisdiction !== "US-AK") {
      ctx.addIssue({ code: "custom", path: ["sales", "spending"], message: "BLS spending method is Alaska-only" });
    }
  });
export type JurisdictionData = z.infer<typeof jurisdictionDataSchema>;

export const federalDataSchema = z.strictObject({
  year: taxYearSchema,
  incomeTax: programSetSchema("federal-income"),
  payroll: programSetSchema("federal-payroll"),
  gasoline: datedFuelSchema,
  defaults: z.strictObject({
    health: z.strictObject({
      singleAnnualPremium: derivedDatumSchema("USD/year"),
      familyAnnualPremium: derivedDatumSchema("USD/year"),
      // The loader supplies Hawaii's regional PHC rule to callers that resolve wages from federal defaults alone.
      hawaiiPrepaidHealth: programSetSchema("employee-payroll").optional(),
      payer: z.literal("higher-gross-wages"),
      treatment: z.literal("section125"),
      noWages: z.literal("no-workplace-contribution"),
    }),
    traditional401kAnnual: datumSchema("USD/year"),
    roth401kAnnual: datumSchema("USD/year"),
    annualMortgageInterest: datumSchema("USD/year"),
    annualCharitableGifts: datumSchema("USD/year"),
    annualUnreimbursedMedical: datumSchema("USD/year"),
    drivingEfficiency: derivedDatumSchema("L/100km"),
    kmPerMile: positiveDatumSchema("km/mile"),
    litresPerUsGallon: positiveDatumSchema("L/US-gallon"),
  }),
});
export type FederalData = z.infer<typeof federalDataSchema>;
export const localSupplementSchema = z.strictObject({
  year: taxYearSchema,
  jurisdiction: z.enum(["US-OH", "US-PA"]),
  localIncome: localIncomeSchema,
});

export const yearDataSchema = z
  .strictObject({
    year: taxYearSchema,
    sources: sourcesSchema,
    federal: federalDataSchema,
    // Partial collections are loadable for program fixtures; publication is a separate coverage gate.
    jurisdictions: z.array(jurisdictionDataSchema),
    nhDp8Towns: z.array(nhDp8TownSchema).optional(),
  })
  .superRefine((year, ctx) => {
    const ids = year.jurisdictions.map(j => j.jurisdiction);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", path: ["jurisdictions"], message: "duplicate jurisdiction" });
    year.jurisdictions.forEach((column, index) => {
      const spending = column.sales.spending;
      if (spending.method !== "irs-state-cell") return;
      const evidence = [{ path: ["evidence"], value: spending.evidence }];
      if (spending.headingRate.status === "available")
        evidence.push({ path: ["headingRate", "evidence"], value: spending.headingRate.evidence });
      for (const entry of evidence) {
        if (entry.value.vintage !== String(year.year) && (!entry.value.estimated || !entry.value.derivation)) {
          ctx.addIssue({
            code: "custom",
            path: ["jurisdictions", index, "sales", "spending", ...entry.path],
            message: "prior-year IRS cells and heading rates require estimated: true and a derivation",
          });
        }
      }
    });
    const walk = (value: unknown, path: (string | number)[]) => {
      if (!value || typeof value !== "object") return;
      const record = value as Record<string, unknown>;
      if (path.at(-1) === "evidence" && Array.isArray(record.sources)) {
        for (const id of record.sources) {
          if (typeof id === "string" && !Object.hasOwn(year.sources, id))
            ctx.addIssue({ code: "custom", path: [...path, "sources"], message: `unknown source ${id}` });
          if (typeof id === "string" && year.sources[id]?.publicationStatus === "draft" && record.estimated !== true) {
            ctx.addIssue({ code: "custom", path, message: "draft publications must be estimated" });
          }
        }
        if (record.basis === "carry-forward" && record.vintage === String(year.year)) {
          ctx.addIssue({ code: "custom", path, message: "carry-forward must identify the earlier source vintage" });
        }
      }
      if (
        path.at(-1) === "effective" &&
        typeof record.from === "string" &&
        typeof record.through === "string" &&
        (String(record.from) < `${year.year}-01-01` || String(record.through) > `${year.year}-12-31`)
      ) {
        ctx.addIssue({ code: "custom", path, message: "effective period must lie in the tax year" });
      }
      if (path.at(-1) === "gasoline" && record.salesTaxExcluded === true && Array.isArray(record.periods)) {
        const periods = record.periods as { effective: { from: string; through: string } }[];
        if (
          periods[0]?.effective.from !== `${year.year}-01-01` ||
          periods.at(-1)?.effective.through !== `${year.year}-12-31`
        ) {
          ctx.addIssue({ code: "custom", path, message: "fuel periods must cover the full tax year" });
        }
      }
      for (const [key, child] of Object.entries(value)) walk(child, [...path, key]);
    };
    walk(year.federal, ["federal"]);
    walk(year.jurisdictions, ["jurisdictions"]);
  });
export type UsYearData = z.infer<typeof yearDataSchema>;

// Publication check (#434). Launch households are entered inputs, not tax parameters. Each profile is computed
// for every listed tenure with each jurisdiction as home, and again as a non-home column.
// A state may supply claim facts for one launch case. No changes to the shared family, wages or tenure.
const unit = filingUnitSchema.shape;
export const publicationCaseSchema = z
  .strictObject({
    jurisdiction: jurisdictionSchema,
    tenure: z.enum(["owner", "renter"]),
    homeOverrides: homeOverridesSchema.optional(),
    edit: z.string().min(1).optional(),
    filingUnit: z.strictObject(unit).omit({ adults: true, dependents: true }).partial().optional(),
    adults: z.record(identifierSchema, unit.adults.element.in.partial()).optional(),
    dependents: z.record(identifierSchema, z.strictObject(unit.dependents.element.shape).partial()).optional(),
  })
  .superRefine((facts, ctx) => {
    if (facts.edit && (facts.adults || facts.dependents || facts.filingUnit))
      ctx.addIssue({ code: "custom", message: "editor claims are home-only" });
    if (facts.homeOverrides && facts.homeOverrides.home !== facts.jurisdiction)
      ctx.addIssue({ code: "custom", message: "wrong home for claim" });
    const prefix = facts.jurisdiction.slice(3).toLowerCase();
    const keys = [
      facts.filingUnit ?? {},
      ...Object.values(facts.adults ?? {}),
      ...Object.values(facts.dependents ?? {}),
    ].flatMap(o => Object.keys(o));
    if (keys.some(k => !k.startsWith(prefix) || !/[A-Z]/.test(k[2])) || (!keys.length && !facts.homeOverrides))
      ctx.addIssue({ code: "custom", message: "expected jurisdiction-specific claim facts" });
  });

export const publicationProfileSchema = z.strictObject({
  id: identifierSchema,
  label: z.string().min(1),
  tenures: z.array(z.enum(["owner", "renter"])).min(1),
  // Refundable credits can exceed this household's taxes, so a negative yearly total is plausible.
  netRefundPossible: z.boolean(),
  filingUnit: filingUnitSchema,
  household: householdEntriesSchema,
  // Merged into household for owners only (mortgage interest is an owner entry).
  ownerHousehold: householdEntriesSchema.optional(),
  caseFacts: z.array(publicationCaseSchema).optional(),
  ksPriorYearRefundAwarded: z.boolean().optional(),
  seniorResidence: z.literal("launch-2026").optional(),
});
export type PublicationProfile = z.infer<typeof publicationProfileSchema>;

// One editor entry applied to a launch profile at home. notOfferedIn and onlyIn mirror where the editor offers it;
// anywhere else the scenario schema must accept it, or the fixture is reported as invalid. Each effect names a
// resolved value (dotted path under inputs, quantities or each worker) that must then equal the entry; a resolved
// input must also report User-entered. Entries under homeOverrides must leave every other column unchanged.
const effectValueSchema = z.union([z.number(), z.string(), z.boolean()]);
export const publicationEditSchema = z.strictObject({
  id: identifierSchema,
  label: z.string().min(1),
  tenure: z.enum(["owner", "renter"]).optional(),
  // Limits the entry to these launch profiles (for example a second earner as premium payer).
  profiles: z.array(identifierSchema).optional(),
  notOfferedIn: z.array(jurisdictionSchema).optional(),
  onlyIn: z.array(jurisdictionSchema).optional(),
  household: householdEntriesSchema.optional(),
  filingUnit: z
    .union([
      z.strictObject({ defaultPremiumPayerId: z.string().min(1) }),
      z.strictObject({ okSalesClaim: z.literal("ordinary") }),
    ])
    .optional(),
  homeOverrides: z
    .strictObject({
      combinedSalesPercent: nonnegativeSchema.optional(),
      countyEffectivePercentOfGross: nonnegativeSchema.optional(),
      cityEffectivePercentOfGross: nonnegativeSchema.optional(),
      paCityIncomeTaxPercentOfGross: nonnegativeSchema.optional(),
      annualPropertyBill: nonnegativeSchema.optional(),
      propertyReliefAlreadyIncluded: z.boolean().optional(),
      nePtcQualifiedPaid: nonnegativeSchema.int().optional(),
    })
    .optional(),
  housingSubsidyStatus: z.enum(["subsidized", "unsubsidized", "unknown"]).optional(),
  // Applied to every adult in the filing unit.
  adults: z
    .strictObject({
      annualHealthPremium: nonnegativeSchema.optional(),
      healthPremiumTreatment: z.enum(["section125", "after-tax"]).optional(),
      traditional401kAnnual: nonnegativeSchema.optional(),
      roth401kAnnual: nonnegativeSchema.optional(),
    })
    .optional(),
  effects: z
    .array(
      z.strictObject({
        path: z.string().regex(/^(?:inputs|quantities|workers)(?:\.[A-Za-z0-9]+)+$/),
        value: effectValueSchema,
      }),
    )
    .min(1),
  // Tax lines priced from this entry alone. They show the entered amount and cite no source.
  userEnteredLines: z.array(identifierSchema).optional(),
});
export type PublicationEdit = z.infer<typeof publicationEditSchema>;

// Text typed into the Oregon hours field and the yearly employee amount each accepted entry must add, worked out by
// hand. Rejected entries must leave the saved answer alone.
export const publicationOregonHoursSchema = z.strictObject({
  untrackedFlatUsd: nonnegativeSchema,
  annual: z.array(z.strictObject({ entry: z.string().min(1), usd: nonnegativeSchema })).min(1),
  rejected: z.array(z.string().min(1)).min(1),
});

export const publicationProfilesFileSchema = z
  .strictObject({
    year: taxYearSchema,
    profiles: z.array(publicationProfileSchema).min(1),
    editableInputs: z.strictObject({
      profiles: z.array(identifierSchema).min(1),
      edits: z.array(publicationEditSchema).min(1),
      orWbfHours: publicationOregonHoursSchema.optional(),
    }),
    // Offline performance: diagnostic budget reported by verify:publication (never a status.yaml blocker).
    performance: z.strictObject({ maxBarMilliseconds: z.number().positive() }),
    // Open issues for blockers whose reason cites none, keyed by "<jurisdiction>:<path>" or path: launch inputs the
    // editor cannot collect (launchInputPaths() paths) and engine gaps that name no issue themselves.
    issueLinks: z.record(z.string().min(1), z.int().positive()).optional(),
    // Closed or repurposed issues that engine messages still cite, mapped to the open issue that now tracks them.
    replacedIssues: z.record(z.string().regex(/^\d+$/), z.int().positive()).optional(),
    // The independent acceptance test checks this list against every launch profile and tenure.
    acceptance: z.strictObject({
      issue: z.int().positive(),
      verifiedJurisdictions: z.array(jurisdictionSchema).refine(ids => new Set(ids).size === ids.length),
    }),
  })
  .superRefine((file, ctx) => {
    const ids = file.profiles.map(p => p.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["profiles"], message: "duplicate id" });
    for (const profile of file.profiles) {
      const seen = new Set<string>();
      for (const facts of profile.caseFacts ?? []) {
        const id = [facts.jurisdiction, profile.id, facts.tenure, facts.edit].join("/");
        if (
          seen.has(id) ||
          !profile.tenures.includes(facts.tenure) ||
          (facts.edit &&
            (!file.editableInputs.profiles.includes(profile.id) ||
              !file.editableInputs.edits.some(e => e.id === facts.edit))) ||
          (["adults", "dependents"] as const).some(group =>
            Object.keys(facts[group] ?? {}).some(key => !profile.filingUnit[group].some(p => p.id === key)),
          )
        )
          ctx.addIssue({ code: "custom", message: `duplicate or unknown case or person in ${id}` });
        seen.add(id);
      }
    }
    for (const id of file.editableInputs.profiles)
      if (!ids.includes(id))
        ctx.addIssue({ code: "custom", path: ["editableInputs", "profiles"], message: `unknown profile ${id}` });
    const edits = file.editableInputs.edits.map(e => e.id);
    if (new Set(edits).size !== edits.length)
      ctx.addIssue({ code: "custom", path: ["editableInputs", "edits"], message: "duplicate edit id" });
  });
export type PublicationProfilesFile = z.infer<typeof publicationProfilesFileSchema>;

export const publicationCheckSchema = z.enum([
  "complete",
  "negative-total",
  "line-sign",
  // Each shown amount cites a source ID that exists. This proves citation, not that the amount is right.
  "source-ids",
  "editable-inputs",
  "calculation-error",
  // Independent hand/table and PolicyEngine comparisons are still missing.
  "acceptance",
]);
export type PublicationCheck = z.infer<typeof publicationCheckSchema>;
export const publicationBlockerSchema = z.strictObject({
  check: publicationCheckSchema,
  path: z.string().min(1),
  // Issue numbers cited by the reason. Empty means the blocker links no issue.
  issues: z.array(z.int().positive()),
  reason: z.string().min(1),
  // Profile IDs with tenure, such as single/owner.
  profiles: z.array(z.string().min(1)).min(1),
});
export type PublicationBlocker = z.infer<typeof publicationBlockerSchema>;

export const publicationStatusFileSchema = z
  .strictObject({
    year: taxYearSchema,
    // Blockers that hold every jurisdiction, such as a launch input the editor cannot collect.
    launchBlockers: z.array(publicationBlockerSchema),
    jurisdictions: z.record(
      jurisdictionSchema,
      z.strictObject({ status: z.enum(["published", "withheld"]), blockers: z.array(publicationBlockerSchema) }),
    ),
  })
  .superRefine((file, ctx) => {
    for (const code of jurisdictionSchema.options) {
      const entry = file.jurisdictions[code];
      if (!entry) continue;
      const passes = entry.blockers.length === 0 && file.launchBlockers.length === 0;
      if ((entry.status === "published") !== passes)
        ctx.addIssue({
          code: "custom",
          path: ["jurisdictions", code, "status"],
          message: "published requires no jurisdiction or launch blockers",
        });
    }
  });
export type PublicationStatusFile = z.infer<typeof publicationStatusFileSchema>;

// Staged separately from localIncome. #1050 owns activation and household calculations.
const ohioFraction = z.number().min(0).max(1);
const ohioLevy = z.strictObject({
  name: z.string().min(1),
  effective: periodSchema,
  rate: ohioFraction,
  evidence: evidenceSchema,
});
const ohioDistrict = z.string().regex(/^\d{4}$/);
const ohioPlace = z.string().regex(/^\d{5}$/);
export const ohioLocalSchedulesSchema = z
  .strictObject({
    year: taxYearSchema,
    jurisdiction: z.literal("US-OH"),
    population: z.strictObject({
      total: z.int().positive(),
      evidence: evidenceSchema,
      areas: z.record(
        identifierSchema,
        z.strictObject({
          residents: z.int().nonnegative(),
          school: ohioDistrict,
          municipal: ohioPlace.nullable(),
          workplace: ohioDistrict.nullable(),
        }),
      ),
    }),
    schools: z.record(ohioDistrict, ohioLevy.extend({ base: z.enum(["traditional", "earned-income", "no-tax"]) })),
    municipalities: z.record(
      ohioPlace,
      ohioLevy.extend({
        base: z.enum(["qualifying-wages", "ohio-agi", "no-tax"]),
        credit: z.strictObject({ factor: ohioFraction, cap: ohioFraction, evidence: evidenceSchema }).nullable(),
      }),
    ),
    retirement: z.strictObject({
      qualifyingWages: z.literal("exclude-pensions"),
      evidence: evidenceSchema,
      indianHill: z.strictObject({
        fullDeduction: z.array(z.string().min(1)).min(1),
        otherRequiresOhioRetirementCreditEligibility: z.literal(true),
        otherMaximumUsd: z.int().positive(),
        evidence: evidenceSchema,
      }),
    }),
    workplaces: z.record(
      ohioDistrict,
      ohioLevy.extend({ base: z.literal("qualifying-wages"), hasBoundary: z.boolean() }),
    ),
    unmatchedBoundaries: z.array(ohioDistrict),
  })
  .superRefine((data, ctx) => {
    let total = 0;
    for (const [id, a] of Object.entries(data.population.areas)) {
      total += a.residents;
      if (
        !data.schools[a.school] ||
        (a.municipal && !data.municipalities[a.municipal]) ||
        (a.workplace && !data.workplaces[a.workplace]?.hasBoundary && !data.unmatchedBoundaries.includes(a.workplace))
      )
        ctx.addIssue({
          code: "custom",
          path: ["population", "areas", id],
          message: "Unknown or unallocated Ohio levy",
        });
    }
    if (total !== data.population.total) ctx.addIssue({ code: "custom", message: "Ohio population mismatch" });
    for (const row of [
      ...Object.values(data.schools),
      ...Object.values(data.municipalities),
      ...Object.values(data.workplaces),
    ]) {
      if (
        (row.rate === 0) !== (row.base === "no-tax") ||
        row.effective.from > "2026-12-31" ||
        row.effective.through < "2026-01-01"
      )
        ctx.addIssue({ code: "custom", message: "Invalid Ohio base or effective period" });
    }
  });
