import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadYear } from "../../../src/us/data/load.ts";
import type { ProgramSet } from "../../../src/us/data/schema.ts";
import { submitted } from "./batch.ts";
import { parseTable, readTable } from "./compare.ts";
import { readEvidence, statesDir } from "./scope.ts";

// Translate worksheet names only here, never normalize an observed program ID.
// LA prices both parts in one column. Other elections have separate columns.
const columns: Record<string, string[]> = {
  "ar-care": ["ar-dependent-care:ordinary"],
  "ct-personal": ["ct-personal-credit-{status}"],
  "review-ct-grant": ["ct-senior-disabled-renter"],
  "la-dependent-care": ["la-dependent-care:nonrefundable", "la-dependent-care:refundable"],
  "la-workforce-child-care": ["la-workforce-child-care:nonrefundable", "la-workforce-child-care:refundable"],
  "me-sales-fairness": ["me-sales-fairness-{status}"],
  "review-mi-refund": ["mi-homestead-credit"],
  "or-exemption": ["or-personal-exemption-credit"],
  "or-eic": ["or-earned-income-credit"],
  "or-kids": ["or-kids-credit"],
  "or-wfhdc": ["or-working-family-dependent-care"],
  sp: ["pa-tax-forgiveness"],
  working: ["pa-working-pennsylvanians"],
  care: ["pa-child-dependent-care"],
  ptrr: ["pa-property-tax-rent-rebate"],
  "va-low-income-credit": ["va-low-income-credit-election:nonrefundable"],
  "va-refundable-eitc": ["va-low-income-credit-election:refundable"],
  "va-local-housing-refund": ["va-ordinary-housing-relief-default"],
};

// Inventory-only columns have no launch award. Their worksheets still require a numeric zero.
const inventory = new Set([
  "ma-conservation-land-donation",
  "ma-community-investment",
  "ma-residential-improvement-credits",
  "ri-residential-lead-credit",
  "wv-nonfamily-adoption-credit",
  "wv-motor-vehicle-property-tax-credit",
  "wv-disabled-veteran-property-tax-credit",
  "nc-dependent-care-repealed",
  "nc-historic-home-rehabilitation-credit",
]);

function programIds(set: ProgramSet) {
  return set.status === "available" ? set.programs.map(p => p.id) : [];
}

export function generateLines(data = loadYear(2026)) {
  const base = readTable("hand");
  return Object.fromEntries(
    submitted().map(state => {
      const evidence = readEvidence(state);
      const column = data.jurisdictions.find(j => j.jurisdiction === `US-${state}`);
      assert.ok(column);
      const payroll = programIds(column.employeePayroll).sort();
      const programs = new Set([...programIds(column.incomeTax.credits), ...programIds(column.housingCredits)]);
      const rows = new Map([...base].filter(([id]) => id.startsWith(`${state}/`)));
      if (evidence.hand === "hand.csv")
        for (const [id, row] of parseTable(readFileSync(join(statesDir, state, evidence.hand), "utf8")))
          rows.set(id, row);
      assert.equal(rows.size, 30, state);
      const fields = [...new Set(evidence.coverage.flatMap(c => c.fields))].sort();
      const required: string[] = [];
      const sparse: Record<string, string[]> = {};
      const references: string[] = [];
      const credits: Record<string, string[]> = {};
      for (const field of fields) {
        const homes = [...rows]
          .filter(([, row]) => row[field]?.trim())
          .map(([id]) => id.slice(3))
          .sort();
        if (!homes.length) references.push(field);
        else if (homes.length === rows.size) required.push(field);
        else sparse[field] = homes;
        if (columns[field]) credits[field] = columns[field];
        else if (inventory.has(field)) credits[field] = [];
        else if (programs.has(field) && field !== "vt-education-savings" && field !== "vt-farm-income-averaging")
          credits[field] = [field];
        else {
          const part = /^(.*)-(nonrefundable|refundable)$/.exec(field);
          if (part && programs.has(part[1])) credits[field] = [`${part[1]}:${part[2]}`];
        }
      }
      return [state, { hand: evidence.hand, required, sparse, references, payroll, credits }];
    }),
  );
}

if (import.meta.main) {
  const file = join(import.meta.dirname, "worksheet-lines.json");
  const formatted = execFileSync("node_modules/.bin/biome", ["format", `--stdin-file-path=${file}`], {
    input: JSON.stringify(generateLines(), null, 2),
  });
  writeFileSync(file, formatted);
}
