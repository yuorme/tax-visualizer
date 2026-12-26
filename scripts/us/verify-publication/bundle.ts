// Sizes of the two built files and the zod copies they carry. The US form and calculator are one script, so zod
// should be in the US script once and in index.html not at all. Uses scripts/build.ts itself; nothing here changes it.
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { buildPage, buildUsScript } from "../../build.ts";

const dist = path.resolve(import.meta.dirname, "../../../dist");

/** Each file in dist/ that a visitor can download. */
export function fileSizes() {
  return fs
    .readdirSync(dist)
    .filter(name => /\.(html|js)$/.test(name))
    .sort()
    .map(name => {
      const bytes = fs.readFileSync(path.join(dist, name));
      return { name, bytes: bytes.length, gzipBytes: gzipSync(bytes).length };
    });
}

/** Minified bytes of zod in each file's script, and that script's size. */
export async function zodCopies() {
  const us = await buildUsScript();
  const page = await buildPage(us);
  const measure = (sources: Map<string, number>) => {
    const total = (files: [string, number][]) => files.reduce((sum, [, bytes]) => sum + bytes, 0);
    const all = [...sources];
    return { total: total(all), zod: total(all.filter(([file]) => file.startsWith("node_modules/zod/"))) };
  };
  return { us: measure(us.sources), page: measure(page.sources) };
}
