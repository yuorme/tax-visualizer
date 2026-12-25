// Node-only, like the year loader. The publication files sit beside the year's data.
import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { type Jurisdiction, jurisdictionSchema } from "../contracts/values.ts";
import { DATA_DIR } from "../data/load.ts";
import {
  type PublicationProfilesFile,
  type PublicationStatusFile,
  publicationProfilesFileSchema,
  publicationStatusFileSchema,
} from "../data/schema.ts";

export const publicationDir = (year: number, root = DATA_DIR) => path.join(root, String(year), "publication");
export const profilesPath = (year: number, root = DATA_DIR) => path.join(publicationDir(year, root), "profiles.yaml");
export const statusPath = (year: number, root = DATA_DIR) => path.join(publicationDir(year, root), "status.yaml");

function read(file: string): unknown {
  return parse(fs.readFileSync(file, "utf8"), { uniqueKeys: true });
}

export function loadProfiles(year: number, root = DATA_DIR): PublicationProfilesFile {
  const file = profilesPath(year, root);
  const result = publicationProfilesFileSchema.safeParse(read(file));
  if (!result.success) throw new Error(`${file}: ${result.error.message}`);
  if (result.data.year !== year) throw new Error(`${file}: year must be ${year}`);
  return result.data;
}

export function loadStatus(year: number, root = DATA_DIR): PublicationStatusFile {
  const file = statusPath(year, root);
  const result = publicationStatusFileSchema.safeParse(read(file));
  if (!result.success) throw new Error(`${file}: ${result.error.message}`);
  if (result.data.year !== year) throw new Error(`${file}: year must be ${year}`);
  return result.data;
}

/** Jurisdictions whose own checks haven't passed. The page gets their status with each result. */
export function withheldJurisdictions(year: number, root = DATA_DIR): Jurisdiction[] {
  const { jurisdictions } = loadStatus(year, root);
  return jurisdictionSchema.options.filter(code => jurisdictions[code].status === "withheld");
}
