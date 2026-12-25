// Builds dist/index.html: one self-contained page with the stylesheet, the app and every year of validated data
// inlined. It works from a file, on GitHub Pages, or as a published artifact.
//   npm run build            one build
//   npm run dev              rebuild on every change to src/ or data/

import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import { loadCanadaBuild } from "../src/canada/build.ts";
import { taxYearSchema } from "../src/us/contracts/values.ts";
import { loadYear as loadUsYear, regions } from "../src/us/data/load.ts";
import { loadFx } from "../src/us/engine/pair/load.ts";
import { withheldJurisdictions } from "../src/us/publication/load.ts";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "dist/index.html");
const watch = process.argv.includes("--watch");

export interface CountryBuild {
  id: string;
  latestYear: number;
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
    plugins,
    loader: { ".png": "dataurl" },
    logLevel: "warning",
  });
  return result.outputFiles[0].text;
}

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
  data.set(`${prefix}worker`, JSON.stringify(worker));
  return virtualModules(country.id, data);
}

/** Node-only build inputs, like loadCanadaBuild. */
export function loadUsBuild(us = loadUsYear(taxYearSchema.value)): CountryBuild {
  return {
    id: "us",
    latestYear: us.year,
    workerEntry: "src/us/ui/wages/worker.ts",
    modules: {
      compressedYear: JSON.stringify(gzipSync(JSON.stringify(us)).toString("base64")),
      regions: JSON.stringify(regions),
      // P12: the dated exchange rate for the California–province pair.
      fx: JSON.stringify(loadFx(us.year)),
      withheld: JSON.stringify(withheldJurisdictions(us.year)),
    },
  };
}

async function build() {
  const t0 = Date.now();
  const canada = loadCanadaBuild();
  const countries = [canada, loadUsBuild()];
  const plugins = await Promise.all(countries.map(countryModules));
  // The view schema and its Node tests import the loader's map. Expose just that export in the browser.
  plugins.push({
    name: "us-region-map",
    setup(b) {
      b.onLoad({ filter: /[/\\]us[/\\]data[/\\]load\.ts$/ }, () => ({
        contents: 'export { default as regions } from "virtual:us/regions";',
      }));
    },
  });
  const js = (await bundle("src/ui/app.ts", plugins)).replaceAll("</script", "<\\/script");
  const sourceCss = fs.readFileSync(path.join(root, "src/ui/styles.css"), "utf8");
  const css = watch ? sourceCss : (await esbuild.transform(sourceCss, { loader: "css", minify: true })).code;
  const year = String(canada.latestYear);
  const html = fs
    .readFileSync(path.join(root, "src/ui/index.html"), "utf8")
    .replace("{{YEAR}}", year)
    .replace("/*{{CSS}}*/", () => css)
    .replace("/*{{JS}}*/", () => js);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB  (${Date.now() - t0} ms)`);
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
