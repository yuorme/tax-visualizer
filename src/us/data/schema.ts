import { z } from "zod";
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
  retrievedOn: z.iso.date(),
  publicationStatus: z.enum(["final", "draft"]),
});
export const sourcesSchema = z
  .record(identifierSchema, sourceSchema)
  .refine(s => Object.keys(s).length > 0, "sources required");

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

function homesteadBandBound(parameter: Parameter | undefined) {
  if (parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available") {
    if (parameter.unit === "USD/year") return parameter.value;
  }
}

function validateHomesteadBands(table: Parameter | undefined, path: (string | number)[], ctx: z.RefinementCtx) {
  if (!Array.isArray(table) || table.length === 0) {
    ctx.addIssue({ code: "custom", path, message: "homestead table requires at least one band" });
    return;
  }
  let expectedFrom = 0;
  for (const [i, row] of table.entries()) {
    const fields = typeof row === "object" && "fields" in row ? row.fields : undefined;
    const from = homesteadBandBound(fields?.from);
    const end = homesteadBandBound(fields?.["through-exclusive"]);
    if (from === undefined || end === undefined || end <= from) {
      ctx.addIssue({ code: "custom", path: [...path, i], message: "band requires increasing USD/year bounds" });
      return;
    }
    if (from !== expectedFrom) {
      ctx.addIssue({
        code: "custom",
        path: [...path, i, "fields", "from"],
        message: `expected band to start at ${expectedFrom}`,
      });
    }
    expectedFrom = end;
  }
  if (expectedFrom !== Number.MAX_SAFE_INTEGER) {
    ctx.addIssue({ code: "custom", path, message: "last homestead band must cover the open-ended range" });
  }
}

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
          if (p.program === "wi-homestead-tables") {
            for (const key of ["table-a", "table-b"]) {
              validateHomesteadBands(p.params[key], ["programs", i, "params", key], ctx);
            }
          }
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

export const jurisdictionDataSchema = z
  .strictObject({
    jurisdiction: jurisdictionSchema,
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
