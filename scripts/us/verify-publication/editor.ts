// Launch inputs the US editor can collect. The editor modules write scenario fields by name, so a field their code
// never names cannot be entered. This is a static scan of the input modules only, with comments removed: naming a
// field is necessary, not sufficient, for collecting it. checkJurisdiction() then applies each entry and checks
// its exact effect.
import fs from "node:fs";
import path from "node:path";
import type { PublicationBlocker, PublicationProfilesFile } from "../../../src/us/data/schema.ts";
import { compareBlockers } from "../../../src/us/publication/check.ts";
import { launchInputPaths } from "../../../src/us/publication/inputs.ts";

const root = path.resolve(import.meta.dirname, "../../..");
// The Household, Home, Driving and Retirement editors, and the country editor that builds the US scenario.
export const editorFiles = [
  "src/us/ui/wages/editor.ts",
  "src/us/ui/wages/fields.ts",
  "src/us/ui/topics/editor.ts",
  "src/us/ui/topics/fields.ts",
  "src/ui/country/switcher.ts",
];
// Fields no control asks for: adult and dependent ids are record keys the editor assigns, and
// eligibleForFilingStatus is z.literal(true) in src/us/contracts/household.ts.
const structuralFields = new Set(["id", "eligibleForFilingStatus"]);

/** Removes block and line comments; a // inside a string literal such as a URL can be removed too. */
export function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

export function editorSource(cwd = root): string {
  return editorFiles.map(file => withoutComments(fs.readFileSync(path.join(cwd, file), "utf8"))).join("\n");
}

const names = (source: string, field: string) => new RegExp(`\\b${field}\\b`).test(source);

export function editorBlockers(launch: PublicationProfilesFile, source: string): PublicationBlocker[] {
  const blockers: PublicationBlocker[] = [];
  const add = (inputPath: string, profiles: string[]) => {
    const issue = launch.issueLinks?.[inputPath];
    blockers.push({
      check: "editable-inputs",
      path: inputPath,
      issues: issue ? [issue] : [],
      reason: `The US editor cannot enter ${inputPath}${issue ? ` (#${issue})` : ""}`,
      profiles,
    });
  };
  for (const inputPath of launchInputPaths(launch.profiles)) {
    const field = inputPath.split(".").at(-1) ?? inputPath;
    if (structuralFields.has(field) || names(source, field)) continue;
    // The fields of an input the editor lacks are reported with it.
    if (blockers.some(b => inputPath.startsWith(`${b.path}.`))) continue;
    add(
      inputPath,
      launch.profiles
        .filter(profile => launchInputPaths([profile]).includes(inputPath))
        .flatMap(profile => profile.tenures.map(tenure => `${profile.id}/${tenure}`))
        .sort(),
    );
  }
  // Every field an editor entry in the launch file sets must also have a control.
  for (const edit of launch.editableInputs.edits) {
    const fields = [
      ...Object.keys(edit.household ?? {}).map(f => `household.${f}`),
      ...Object.keys(edit.homeOverrides ?? {}).map(f => `homeOverrides.${f}`),
      ...Object.keys(edit.adults ?? {}).map(f => `filingUnit.adults.${f}`),
      ...Object.keys(edit.filingUnit ?? {}).map(f => `filingUnit.${f}`),
      ...(edit.housingSubsidyStatus ? ["housingSubsidyStatus"] : []),
    ];
    for (const field of fields)
      if (!names(source, field.split(".").at(-1) ?? field) && !blockers.some(b => b.path === field))
        add(field, [`edit:${edit.id}`]);
  }
  return blockers.sort(compareBlockers);
}
