import { hash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadYear } from "../../src/us/data/load.ts";
import type { UsYearData } from "../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../..");
const fixture = "test-results/dc-care.json";

function dcOnly(year: UsYearData) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-DC");
  if (jurisdictions.length !== 1) throw new Error("Expected one DC column");
  return { ...year, jurisdictions };
}

// The expected digest travels as a job output, separately from the downloaded files.
function digest(dir: string, commit: string | undefined, input: string) {
  if (!commit) throw new Error("Missing commit for DC care fixture");
  const dist = path.join(dir, "dist");
  const files = fs
    .readdirSync(dist)
    .sort()
    .map(name => [name, hash("sha256", fs.readFileSync(path.join(dist, name)))]);
  return hash("sha256", JSON.stringify([commit, files, hash("sha256", input)]));
}

export function prepareDcCare(year: UsYearData, commit: string | undefined, dir = root) {
  const input = JSON.stringify(dcOnly(year));
  const file = path.join(dir, fixture);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, input);
  return digest(dir, commit, input);
}

export function dcCareData(year: number, env = process.env, dir = root): UsYearData {
  // Local runs always use current source files, even if a previous build left a fixture.
  if (!env.GITHUB_ACTIONS && env.DC_CARE_DIGEST === undefined) return dcOnly(loadYear(year));
  if (!env.DC_CARE_DIGEST) throw new Error("Missing DC care fixture digest");
  const input = fs.readFileSync(path.join(dir, fixture), "utf8");
  if (digest(dir, env.GITHUB_SHA, input) !== env.DC_CARE_DIGEST)
    throw new Error("DC care fixture does not match this commit and browser build");
  const data: UsYearData = JSON.parse(input);
  if (data.year !== year) throw new Error("Wrong DC care fixture year");
  return data;
}
