// Observe elections and assertion differences only; check-existing.py independently checks their tax arithmetic.
// fnm exec --using=26 node --import tsx docs/verification/258-pension-splitting-history/audit-existing.ts <base-ref>
// Redirect stdout to a temporary file, never a committed cell list.
import { execFileSync } from "node:child_process";
import { loadYear } from "../../../src/data/load.ts";
import { blank, type Household, household, type Person } from "../../../src/engine/index.ts";

interface Case {
  id: string;
  province: string;
  household: Omit<Partial<Household>, "people"> & { people: Partial<Person>[] };
  expected: Record<string, number>;
}
const changes = [];
const base = process.argv[2] ?? "origin/feat/199-oas-history";
for (const year of [2019, 2020, 2021, 2022, 2023, 2024]) {
  const y = loadYear(year);
  for (const group of ["senior-credits-history", "oas-history"]) {
    const path = `tests/golden/features/${group}/${year}.json`;
    const fixture: { defaults: Omit<Household, "people">; cases: Case[] } = JSON.parse(
      execFileSync("git", ["show", `${base}:${path}`], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 }),
    );
    for (const c of fixture.cases) {
      if (c.household.people.length !== 2 || !c.household.people.some(p => p.retirementIncome?.length)) continue;
      const p = y.provinces.find(p => p.code === c.province);
      if (!p) throw new Error(c.province);
      const hh = { ...fixture.defaults, ...c.household, people: c.household.people.map(x => ({ ...blank(0), ...x })) };
      const r = household(y, p, hh);
      const diff: Record<string, [number, number]> = {};
      for (const [path, before] of Object.entries(c.expected)) {
        let value: unknown = r;
        for (const key of path.split(".")) {
          if (!value || typeof value !== "object" || !(key in value)) throw new Error(path);
          value = (value as Record<string, unknown>)[key];
        }
        if (typeof value !== "number") throw new Error(path);
        const after = Math.round(value * 1e4) / 1e4;
        if (before !== after) diff[path] = [before, after];
      }
      if (Object.keys(diff).length)
        changes.push({ group, year, id: c.id, province: c.province, household: c.household, split: r.breakdown.pensionSplit, diff });
    }
  }
}
process.stdout.write(`${JSON.stringify(changes)}\n`);
