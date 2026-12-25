// Run after `npm run build`. Fails when a file that visitors download is over its size limit, or when dist/ doesn't
// hold exactly the page and the US script that it names. Canadian visitors download only index.html (#1218).
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

// Compressed bytes, about 10% over the first split build. Raise a limit only in a PR that says what the bytes are for.
const LIMITS = { "index.html": 520_000, "US script": 1_675_000 };

const dist = path.resolve(import.meta.dirname, "../dist");
const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const named = [...new Set(html.match(/\bus-[0-9a-f]{12}\.js\b/g))];
const files = fs
  .readdirSync(dist)
  .filter(name => !name.startsWith("."))
  .sort();
const problems = [];
if (named.length !== 1) problems.push(`index.html must name one US script, not ${named.join(", ") || "none"}`);
if (files.join() !== ["index.html", ...named].sort().join())
  problems.push(`dist/ must hold index.html and the script it names, not ${files.join(", ")}`);
for (const file of files) {
  const label = file === "index.html" ? file : "US script";
  const bytes = fs.readFileSync(path.join(dist, file));
  const compressed = gzipSync(bytes, { level: 9 }).length;
  console.log(`${file}: ${bytes.length} bytes, ${compressed} compressed (limit ${LIMITS[label]})`);
  if (compressed > LIMITS[label]) problems.push(`${file} is ${compressed - LIMITS[label]} bytes over its limit`);
}
for (const problem of problems) console.error(problem);
if (problems.length) process.exitCode = 1;
