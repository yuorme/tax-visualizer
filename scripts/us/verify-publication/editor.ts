// Launch inputs the US editor can collect. The editor writes scenario fields by name, so a field it never names
// cannot be entered. This is a static scan: naming a field is necessary, not sufficient, for collecting it.
import fs from "node:fs";
import path from "node:path";
import type { PublicationBlocker, PublicationProfilesFile } from "../../../src/us/data/schema.ts";
import { launchInputPaths } from "../../../src/us/publication/inputs.ts";

const root = path.resolve(import.meta.dirname, "../../..");
export const editorGlobs = ["src/us/ui/**/*.ts", "src/ui/country/*.ts"];

export function editorSource(cwd = root): string {
  return editorGlobs
    .flatMap(pattern => fs.globSync(pattern, { cwd }))
    .sort()
    .map(file => fs.readFileSync(path.join(cwd, file), "utf8"))
    .join("\n");
}

export function editorBlockers(launch: PublicationProfilesFile, source: string): PublicationBlocker[] {
  const blockers: PublicationBlocker[] = [];
  for (const inputPath of launchInputPaths(launch.profiles)) {
    const field = inputPath.split(".").at(-1) ?? inputPath;
    if (new RegExp(`\\b${field}\\b`).test(source)) continue;
    // The fields of an input the editor lacks are reported with it.
    if (blockers.some(b => inputPath.startsWith(`${b.path}.`))) continue;
    const issue = launch.issueLinks?.[inputPath];
    blockers.push({
      check: "editable-inputs",
      path: inputPath,
      issues: issue ? [issue] : [],
      reason: `The US editor cannot enter ${inputPath}${issue ? ` (#${issue})` : ""}`,
      profiles: launch.profiles
        .filter(profile => launchInputPaths([profile]).includes(inputPath))
        .flatMap(profile => profile.tenures.map(tenure => `${profile.id}/${tenure}`))
        .sort(),
    });
  }
  return blockers;
}
