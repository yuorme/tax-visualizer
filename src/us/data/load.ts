// Node-only, deliberately not connected to the Canadian build or UI.
import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { identifierSchema, type Jurisdiction, nonnegativeSchema } from "../contracts/values.ts";
import {
  type JurisdictionData,
  jurisdictionDataSchema,
  localSupplementSchema,
  type NhDp8Town,
  type ProgramSet,
  parameterSchema,
  sourceFileSchema,
  type UsYearData,
  yearDataSchema,
} from "./schema.ts";

export const DATA_DIR = path.resolve(import.meta.dirname, "../../../data/us");
export const regions = {
  northeast: ["US-CT", "US-MA", "US-ME", "US-NH", "US-NJ", "US-NY", "US-PA", "US-RI", "US-VT"],
  midwest: ["US-IA", "US-IL", "US-IN", "US-KS", "US-MI", "US-MN", "US-MO", "US-ND", "US-NE", "US-OH", "US-SD", "US-WI"],
  "south-atlantic": ["US-DC", "US-DE", "US-FL", "US-GA", "US-MD", "US-NC", "US-SC", "US-VA", "US-WV"],
  "south-central": ["US-AL", "US-AR", "US-KY", "US-LA", "US-MS", "US-OK", "US-TN", "US-TX"],
  west: [
    "US-AK",
    "US-AZ",
    "US-CA",
    "US-CO",
    "US-HI",
    "US-ID",
    "US-MT",
    "US-NM",
    "US-NV",
    "US-OR",
    "US-UT",
    "US-WA",
    "US-WY",
  ],
} satisfies Record<string, Jurisdiction[]>;

export function validateYear(raw: unknown): UsYearData {
  const result = yearDataSchema.safeParse(raw);
  if (!result.success)
    throw new Error(
      `US data failed validation:\n${result.error.issues.map(i => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`,
    );
  const year = result.data;
  const income = year.federal.incomeTax;
  const benefits =
    income.status === "available" &&
    income.programs.find(p => p.program === "us-federal-senior-return-v2")?.params["social-security-taxability"];
  if (benefits && typeof benefits === "object" && "fields" in benefits) {
    const limits = Object.fromEntries(
      Object.entries(benefits.fields).filter(
        ([key]) => key === "upper-rate" || key === "prior-year-repayment-threshold",
      ),
    );
    // MI-1040CR also needs Worksheet 1 to constrain repayments from a filed line 6b.
    for (const column of year.jurisdictions)
      column.federalBenefitLimits = column.jurisdiction === "US-MI" ? benefits.fields : limits;
  }
  const hiPayroll = year.jurisdictions.find(j => j.jurisdiction === "US-HI")?.employeePayroll;
  if (hiPayroll?.status === "available") {
    const programs = hiPayroll.programs.filter(p => p.id === "hi-prepaid-health-premium-limit");
    year.federal.defaults.health.hawaiiPrepaidHealth = programs.length
      ? { status: "available", programs }
      : { status: "missing", reason: "Hawaii Prepaid Health Care rule missing" };
  } else if (hiPayroll) year.federal.defaults.health.hawaiiPrepaidHealth = hiPayroll;
  const nhColumn = year.jurisdictions.find(j => j.jurisdiction === "US-NH");
  if (nhColumn && year.nhDp8Towns?.length && !nhColumn.nhDp8Towns) nhColumn.nhDp8Towns = year.nhDp8Towns;
  return year;
}

/** Root is injectable so all future program PRs can use the production loader on copied publisher fixtures. */
export function loadYear(year: number, root = DATA_DIR): UsYearData {
  if (year !== 2026) throw new Error("US data supports tax year 2026 only");
  const directory = path.join(root, String(year));
  const read = (file: string): unknown => {
    try {
      return parse(fs.readFileSync(file, "utf8"), { uniqueKeys: true });
    } catch (error) {
      throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const jurisdictions = [];
  for (const [region, codes] of Object.entries(regions)) {
    const folder = path.join(directory, region);
    if (!fs.existsSync(folder)) continue;
    for (const name of fs
      .readdirSync(folder)
      .filter(f => f.endsWith(".yaml"))
      .sort()) {
      const file = path.join(folder, name);
      const result = jurisdictionDataSchema.safeParse(read(file));
      if (!result.success) throw new Error(`${file}: ${result.error.message}`);
      const column = result.data;
      if (name !== `${column.jurisdiction.slice(3)}.yaml`) throw new Error(`${file}: filename must match jurisdiction`);
      if (!(codes as Jurisdiction[]).includes(column.jurisdiction))
        throw new Error(`${file}: jurisdiction is in the wrong region`);
      jurisdictions.push(column);
    }
  }
  // Parameters collected after the regional file was hash-pinned can only fill absent keys.
  const supplements: Record<string, (column: JurisdictionData) => ProgramSet[]> = {
    base: column => [column.incomeTax.base],
    credit: column => [column.incomeTax.credits, column.housingCredits],
    schedule: column => [column.incomeTax.schedule],
    payroll: column => [column.employeePayroll],
  };
  for (const [kind, sets] of Object.entries(supplements)) {
    const folder = path.join(directory, `${kind}-parameters`);
    if (!fs.existsSync(folder)) continue;
    for (const name of fs.readdirSync(folder).filter(name => name.endsWith(".yaml"))) {
      const file = path.join(folder, name);
      const column = jurisdictions.find(j => name === `${j.jurisdiction.slice(3)}.yaml`);
      if (!column) throw new Error(`${file}: no matching regional jurisdiction`);
      const programs = sets(column).flatMap(set => (set.status === "available" ? set.programs : []));
      const additions = z.record(identifierSchema, z.record(identifierSchema, parameterSchema)).parse(read(file));
      for (const [id, params] of Object.entries(additions)) {
        const targets = programs.filter(p => p.id === id);
        if (targets.length !== 1) throw new Error(`${file}: expected one ${kind} program with ID ${id}`);
        for (const [key, value] of Object.entries(params)) {
          if (Object.hasOwn(targets[0].params, key)) throw new Error(`${file}: duplicate parameter ${id}.${key}`);
          targets[0].params[key] = value;
        }
      }
    }
  }
  // Specialist collectors own these files; the regional file leaves localIncome explicitly missing.
  for (const code of ["OH", "PA"] as const) {
    const file = path.join(directory, "local", code.toLowerCase(), "local-income.yaml");
    if (!fs.existsSync(file)) continue;
    const supplement = localSupplementSchema.parse(read(file));
    const column = jurisdictions.find(j => j.jurisdiction === `US-${code}`);
    if (!column || supplement.jurisdiction !== column.jurisdiction)
      throw new Error(`${file}: no matching regional jurisdiction`);
    if (column.localIncome.status !== "missing") throw new Error(`${file}: regional file already owns local income`);
    column.localIncome = supplement.localIncome;
  }
  jurisdictions.sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction));
  const sourceFiles = ["sources.yaml", ...fs.globSync("sources/*.yaml", { cwd: directory }).sort()];
  const sources: UsYearData["sources"] = {};
  const fileBySource = new Map<string, string>();
  for (const name of sourceFiles) {
    const file = path.join(directory, name);
    const result = sourceFileSchema.safeParse(read(file));
    if (!result.success) throw new Error(`${file}: ${result.error.message}`);
    for (const [id, source] of Object.entries(result.data)) {
      const previous = fileBySource.get(id);
      if (previous !== undefined) throw new Error(`duplicate source id "${id}" in ${previous} and ${file}`);
      fileBySource.set(id, file);
      sources[id] = source;
    }
  }
  const nhDp8File = path.join(directory, "local", "nh", "dp8.yaml");
  const nhDp8Towns: NhDp8Town[] = [];
  if (fs.existsSync(nhDp8File)) {
    const raw = read(nhDp8File);
    if (raw && typeof raw === "object") {
      const meta = new Set(["program", "sources", "equalizedCap", "factors", "single", "jointHead", "warrants"]);
      const townYearSchema = z.object({
        stateEducationTaxPerThousand: nonnegativeSchema,
        equalizationRatio: z.union([
          z.number().positive(),
          z.object({ value: z.number().positive(), estimated: z.boolean().optional() }),
        ]),
        label: z.string().min(1).optional(),
      });
      for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (meta.has(key) || !value || typeof value !== "object") continue;
        const yearEntry = (value as Record<string, unknown>)[String(year)];
        if (!yearEntry || typeof yearEntry !== "object") continue;
        const parsed = townYearSchema.parse(yearEntry);
        const ratio = parsed.equalizationRatio;
        const equalizationRatio = typeof ratio === "number" ? ratio : ratio.value;
        const estimated = typeof ratio === "object" && ratio.estimated === true;
        const label =
          parsed.label ??
          key
            .split("-")
            .map(part => part[0].toUpperCase() + part.slice(1))
            .join(" ");
        nhDp8Towns.push({
          id: key,
          label,
          equalizationRatio,
          stateEducationTaxPerThousand: parsed.stateEducationTaxPerThousand,
          ...(estimated && { estimated: true }),
        });
      }
      nhDp8Towns.sort((a, b) => a.label.localeCompare(b.label));
    }
  }
  const data = validateYear({
    year,
    sources,
    federal: read(path.join(directory, "federal.yaml")),
    jurisdictions,
    ...(nhDp8Towns.length && { nhDp8Towns }),
  });
  // A standalone state return carries the same filed-worksheet parameters as the national calculation.
  for (const { incomeTax } of data.jurisdictions) {
    if (incomeTax.credits.status !== "available") continue;
    for (const credit of incomeTax.credits.programs) {
      const id = credit.params["federal-worksheet"];
      if (typeof id !== "string") continue;
      const federal = data.federal.incomeTax;
      const worksheet = federal.status === "available" && federal.programs.find(p => p.id === id);
      if (!worksheet) throw new Error(`${credit.id}: missing federal worksheet ${id}`);
      credit.params["federal-worksheet"] = { fields: worksheet.params };
    }
  }
  return data;
}
