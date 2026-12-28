// Builds dist/: index.html is the page with Canada's app and data inlined, and us-<hash>.js is the US form, calculator
// and data, which the page loads when the US view opens. Both work from a folder, on GitHub Pages, or as a published
// artifact.
//   npm run build            one build
//   npm run dev              rebuild on every change to src/ or data/

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import { loadCanadaBuild } from "../src/canada/build.ts";
import { evidenceSchema, taxYearSchema } from "../src/us/contracts/values.ts";
import { loadYear as loadUsYear, regions } from "../src/us/data/load.ts";
import { sourcesSchema, type UsYearData } from "../src/us/data/schema.ts";
import { loadFx } from "../src/us/engine/pair/load.ts";
import { withheldJurisdictions } from "../src/us/publication/load.ts";
import { restoreUsYear } from "../src/us/ui/wages/restore-year.ts";
import { prepareDcCare } from "./us/dc-care.ts";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const watch = process.argv.includes("--watch");

export interface CountryBuild {
  id: string;
  latestYear: number;
  /** Bundled apart and imported as virtual:<id>/worker. */
  workerEntry: string;
  /** Browser-ready JS expressions for validated data, imported as virtual:<id>/<name>. */
  modules: Record<string, string>;
}

async function bundle(entry: string, plugins: esbuild.Plugin[] = []) {
  const result = await esbuild.build({
    entryPoints: [path.resolve(root, entry)],
    bundle: true,
    format: "iife",
    target: "es2020",
    minify: !watch,
    write: false,
    metafile: true,
    absWorkingDir: root,
    plugins,
    loader: { ".png": "dataurl" },
    logLevel: "warning",
  });
  // Bytes that each source file adds to the bundle.
  const inputs = Object.entries(Object.values(result.metafile.outputs)[0].inputs);
  return {
    text: result.outputFiles[0].text,
    sources: new Map(inputs.map(([file, { bytesInOutput }]) => [file, bytesInOutput])),
  };
}
type Bundle = Awaited<ReturnType<typeof bundle>>;

/** What index.html and the worker inside it must do without. */
const US_OR_LIBRARY = /^src\/us\/|^node_modules\//;

function virtualModules(namespace: string, modules: Map<string, string>): esbuild.Plugin {
  return {
    name: "country-modules",
    setup(b) {
      b.onResolve({ filter: /^virtual:/ }, ({ path }) => (modules.has(path) ? { path, namespace } : undefined));
      b.onLoad({ filter: /.*/, namespace }, ({ path }) => ({
        contents: `export default ${modules.get(path)};`,
        loader: "js",
      }));
    },
  };
}

export async function countryModules(country: CountryBuild) {
  if (Object.hasOwn(country.modules, "worker"))
    throw new Error(`${country.id}: country module key "worker" is reserved`);
  const prefix = `virtual:${country.id}/`;
  const data = new Map(Object.entries(country.modules).map(([name, expression]) => [prefix + name, expression]));
  // Workers are separate bundles, so a country can import its own data there if needed.
  const worker = await bundle(country.workerEntry, [virtualModules(country.id, data)]);
  assertApart(`The ${country.id} worker`, worker, US_OR_LIBRARY);
  data.set(`${prefix}worker`, JSON.stringify(worker.text));
  return virtualModules(country.id, data);
}

/** Stops the build when a file carries what the other one is for. */
function assertApart(name: string, { sources }: Bundle, others: RegExp) {
  const wrong = [...sources].filter(([file, bytes]) => bytes > 0 && others.test(file)).map(([file]) => file);
  if (wrong.length) throw new Error(`${name} must not include ${wrong.join(", ")}`);
}

/** Index only the source catalogue and evidence fields. JSON keys retain their original order. */
export function packUsYear(year: UsYearData) {
  if (!sourcesSchema.safeParse(year.sources).success) throw new Error("Cannot pack US year: unexpected sources shape");
  const sources = new Map<string, number>();
  const notes = new Map<string, number>();
  const data = JSON.stringify(year, function (key, value) {
    const table = this === year.sources ? sources : key === "evidence" ? notes : undefined;
    if (!table) return value;
    const json = JSON.stringify(value);
    const index = table.get(json);
    if (index !== undefined) return index;
    if (table === notes && !evidenceSchema.safeParse(value).success)
      throw new Error(`Cannot pack US year: unexpected evidence shape: ${json}`);
    table.set(json, table.size);
    return table.size - 1;
  });
  // The map keys are already serialized JSON, in index order.
  const entries = (table: Map<string, number>) => [...table.keys()].join(",");
  const bytes = gzipSync(`{"data":${data},"sources":[${entries(sources)}],"notes":[${entries(notes)}]}`);
  return bytes.toString("base64");
}

/** A wrong but in-range reference can survive gzip and the worker's index checks. */
export async function verifyUsYear(year: UsYearData, encoded: string) {
  const restored = await restoreUsYear(encoded);
  if (JSON.stringify(restored) !== JSON.stringify(year)) throw new Error("Packed US year differs from the original");
}

/**
 * The US script. Its calculator is a worker that runs the same script, so the code that the form and the calculator
 * share ships once. The script is one named function, because a function can give a worker its own source; a script
 * file opened from a folder can't be read back in any other way.
 */
export async function buildUsScript(us = loadUsYear(taxYearSchema.value)) {
  const encoded = packUsYear(us);
  await verifyUsYear(us, encoded);
  const data = new Map([
    ["virtual:us/compressedYear", JSON.stringify(encoded)],
    ["virtual:us/regions", JSON.stringify(regions)],
    // P12: the dated exchange rate for the California–province pair.
    ["virtual:us/fx", JSON.stringify(loadFx(us.year))],
    ["virtual:us/withheld", JSON.stringify(withheldJurisdictions(us.year))],
    ["virtual:us/worker", '"(" + taxcmpUsScript + ")()"'],
  ]);
  const js = await bundle("src/us/ui/script.ts", [
    virtualModules("us", data),
    // The view schema and its Node tests import the loader's map. Expose just that export in the browser.
    {
      name: "us-region-map",
      setup(b) {
        b.onLoad({ filter: /[/\\]us[/\\]data[/\\]load\.ts$/ }, () => ({
          contents: 'export { default as regions } from "virtual:us/regions";',
        }));
      },
    },
  ]);
  // index.html has Canada's data, and a second copy of its page code would handle every event twice.
  assertApart("The US script", js, /^canada:|^src\/canada\/browser\.ts|^src\/ui\/(app|chart|tooltips)\.ts/);
  const code = `function taxcmpUsScript(){${js.text}}\ntaxcmpUsScript();\n`;
  // The name follows the contents, and the script carries it too, so a page only runs the script it was built with.
  const file = `us-${createHash("sha256").update(code).digest("hex").slice(0, 12)}.js`;
  return { file, text: `${code}var taxcmpUsFile="${file}";\n`, year: us.year, sources: js.sources };
}

export async function buildPage(us: Awaited<ReturnType<typeof buildUsScript>>) {
  const canada = loadCanadaBuild();
  const script = new Map([["virtual:us/script", JSON.stringify({ file: us.file, year: us.year })]]);
  const js = await bundle("src/ui/app.ts", [await countryModules(canada), virtualModules("us", script)]);
  assertApart("index.html", js, US_OR_LIBRARY);
  const sourceCss = fs.readFileSync(path.join(root, "src/ui/styles.css"), "utf8");
  const css = watch ? sourceCss : (await esbuild.transform(sourceCss, { loader: "css", minify: true })).code;
  const html = fs
    .readFileSync(path.join(root, "src/ui/index.html"), "utf8")
    .replace("{{YEAR}}", String(canada.latestYear))
    .replace("{{US_SCRIPT}}", us.file)
    .replace("{{US_YEAR}}", String(us.year))
    .replace("/*{{CSS}}*/", () => css)
    .replace("/*{{JS}}*/", () => js.text.replaceAll("</script", "<\\/script"));
  return { html, sources: js.sources };
}

async function build() {
  const t0 = Date.now();
  const year = loadUsYear(taxYearSchema.value);
  const us = await buildUsScript(year);
  const { html } = await buildPage(us);
  fs.mkdirSync(dist, { recursive: true });
  // The script goes first, so that index.html never names a file that isn't there.
  fs.writeFileSync(path.join(dist, us.file), us.text);
  fs.writeFileSync(path.join(dist, "index.html"), html);
  for (const file of fs.readdirSync(dist))
    if (/^us-.*\.js$/.test(file) && file !== us.file) fs.rmSync(path.join(dist, file));
  if (process.env.PREPARE_DC_CARE) {
    if (!process.env.GITHUB_OUTPUT) throw new Error("Missing build output path");
    const digest = prepareDcCare(year, process.env.GITHUB_SHA);
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `dc_care_digest=${digest}\n`);
  }
  const kb = (text: string) => `${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`;
  console.log(`dist/index.html  ${kb(html)}, dist/${us.file}  ${kb(us.text)}  (${Date.now() - t0} ms)`);
}

if (import.meta.main) await build();
if (import.meta.main && watch) {
  let timer: NodeJS.Timeout | undefined;
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(() => build().catch(e => console.error(e.message)), 100);
  };
  for (const dir of [path.join(root, "src"), path.join(root, "data")]) fs.watch(dir, { recursive: true }, again);
  console.log("watching src/ and data/ …");
}
