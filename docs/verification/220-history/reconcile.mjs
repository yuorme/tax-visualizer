// Reconcile only unavoidable #220 changes against the immutable stacked GIS head. No engine imports.
// --write applies independently calculated expectations; default verifies the committed files.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { albertaCash, annualCash, money } from "./calculate.mjs";

const root = path.resolve(import.meta.dirname, "../../..");
const base = "70d04f2e9c68ea6eb0dafb9767bcf6d8a8c89da5";
const original = file =>
  JSON.parse(execFileSync("git", ["show", `${base}:${file}`], { cwd: root, encoding: "utf8", maxBuffer: 20e6 }));
const incomes = c =>
  Array.from({ length: 12 }, (_, i) => {
    const fields = [1, 4, 6, 7, 10]
      .filter(m => m <= i + 1)
      .map(m => c.expected[`breakdown.gisAllowance.adults.0.monthly.${m - 1}.income`])
      .filter(n => n !== undefined);
    return fields.at(-1) ?? c.expected["breakdown.gisAllowance.adults.0.monthly.0.income"];
  });
const stats = {};
function output(file, value) {
  const old = original(file),
    counts = {};
  for (let i = 0; i < old.cases.length; i++) {
    const a = old.cases[i],
      b = value.cases[i];
    assert.deepEqual(a.household, b.household);
    const keys = Object.keys(a.expected).filter(k => a.expected[k] !== b.expected[k]);
    for (const k of ["optimum", "baselineNet"]) if (a[k] !== b[k]) keys.push(k);
    if (keys.length) {
      const row = (counts[a.province] ??= { cases: 0, cells: 0 });
      row.cases++;
      row.cells += keys.length;
    }
  }
  stats[file] = counts;
  const target = path.join(root, file);
  if (process.argv.includes("--write")) {
    // Preserve all original spelling/formatting, including .0 and escaped Unicode. Only changed numeric
    // assertions are replaced, within their original case. The decoded object is checked afterwards.
    const text = execFileSync("git", ["show", `${base}:${file}`], { cwd: root, encoding: "utf8", maxBuffer: 20e6 });
    let index = -1;
    const updated = text.replace(/(^\s*"id": "[^"]+",[\s\S]*?)(?=^\s*"id": "|$(?![\s\S]))/gm, chunk => {
      const a = old.cases[++index],
        b = value.cases[index];
      for (const [key, n] of Object.entries(b.expected))
        if (a.expected[key] !== n)
          chunk = chunk.replace(new RegExp(`("${key.replaceAll(".", "\\.")}"\\s*:\\s*)-?[\\d.eE+-]+`), `$1${n}`);
      for (const key of ["optimum", "baselineNet"])
        if (a[key] !== b[key]) chunk = chunk.replace(new RegExp(`("${key}"\\s*:\\s*)-?[\\d.eE+-]+`), `$1${b[key]}`);
      return chunk;
    });
    assert.deepEqual(JSON.parse(updated), value);
    fs.writeFileSync(target, updated);
  } else assert.deepEqual(JSON.parse(fs.readFileSync(target, "utf8")), value, file);
}
for (let year = 2019; year <= 2024; year++) {
  let file = `tests/golden/features/gis-history/${year}.json`,
    f = original(file);
  for (const c of f.cases) {
    const cash = annualCash(year, c.province, c.household.people, c.household.spouse, incomes(c)).reduce(
      (a, b) => a + b,
      0,
    );
    c.expected.benefits = money(c.expected.benefits + cash);
  }
  output(file, f);
  file = `tests/golden/features/oas-history/${year}.json`;
  f = original(file);
  for (const c of f.cases.filter(c => c.province === "AB")) {
    const cash = albertaCash(year, c.household.people, c.household.spouse).reduce((a, b) => a + b, 0);
    for (const key of ["benefits", "famNet", "list.0.breakdown.publicPensions.recoveryIncome"])
      if (key in c.expected) c.expected[key] = money(c.expected[key] + cash);
  }
  output(file, f);
}
const file = "tests/golden/features/gis-pension-history.json",
  f = original(file);
for (const c of f.cases.filter(c => c.province === "ON")) {
  const after = incomes(c),
    post = annualCash(c.year, "ON", c.household.people, true, after).reduce((a, b) => a + b, 0);
  c.expected.benefits = money(c.expected.benefits + post);
  if (c.optimum !== undefined) {
    const pre = annualCash(
      c.year,
      "ON",
      c.household.people,
      true,
      after.map(n => n + 1200),
    ).reduce((a, b) => a + b, 0);
    c.expected["breakdown.pensionSplit.saving"] = money(c.expected["breakdown.pensionSplit.saving"] + post - pre);
    c.optimum = money(c.optimum - post);
    c.baselineNet = money(c.baselineNet - pre);
  }
}
output(file, f);
console.log(JSON.stringify(stats, null, 2));
