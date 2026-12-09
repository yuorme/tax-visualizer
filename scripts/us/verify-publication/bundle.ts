// Offline page size and the zod copies it carries. The page inlines each country's worker as a string, so a
// library bundled into both the page and a worker ships twice. Measured with the same entries and options as
// scripts/build.ts, plus esbuild metafiles; nothing here changes the build.
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import { loadCanadaBuild } from "../../../src/canada/build.ts";
import { taxYearSchema } from "../../../src/us/contracts/values.ts";
import { loadYear, regions } from "../../../src/us/data/load.ts";
import { type CountryBuild, countryModules } from "../../build.ts";

const root = path.resolve(import.meta.dirname, "../../..");

export function pageSize(file = path.join(root, "dist/index.html")) {
  const bytes = fs.readFileSync(file);
  return { bytes: bytes.length, gzipBytes: gzipSync(bytes).length };
}

const zodInput = /(?:^|\/)node_modules\/zod\//;
function libraryBytes(metafile: esbuild.Metafile, pattern: RegExp) {
  const output = Object.values(metafile.outputs)[0];
  let library = 0;
  for (const [input, { bytesInOutput }] of Object.entries(output.inputs))
    if (pattern.test(input)) library += bytesInOutput;
  return { total: output.bytes, library };
}

const options = {
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  write: false,
  metafile: true,
  loader: { ".png": "dataurl" },
  logLevel: "warning",
} satisfies esbuild.BuildOptions;

function virtual(namespace: string, modules: Record<string, string>): esbuild.Plugin {
  return {
    name: `${namespace}-measure`,
    setup(b) {
      b.onResolve({ filter: /^virtual:/ }, ({ path }) =>
        Object.hasOwn(modules, path) ? { path, namespace } : undefined,
      );
      b.onLoad({ filter: /.*/, namespace }, ({ path }) => ({
        contents: `export default ${modules[path]};`,
        loader: "js",
      }));
    },
  };
}

/** Minified bytes of zod in the US worker and in the page script, and each bundle's size. */
export async function zodCopies() {
  const year = loadYear(taxYearSchema.value);
  const usModules = {
    compressedYear: JSON.stringify(gzipSync(JSON.stringify(year)).toString("base64")),
    regions: JSON.stringify(regions),
  };
  const worker = await esbuild.build({
    ...options,
    entryPoints: [path.join(root, "src/us/ui/wages/worker.ts")],
    plugins: [
      virtual(
        "us",
        Object.fromEntries(Object.entries(usModules).map(([name, value]) => [`virtual:us/${name}`, value])),
      ),
    ],
  });
  const us: CountryBuild = {
    id: "us",
    latestYear: year.year,
    workerEntry: "src/us/ui/wages/worker.ts",
    modules: usModules,
  };
  const plugins = await Promise.all([loadCanadaBuild(), us].map(countryModules));
  plugins.push({
    name: "us-region-map",
    setup(b) {
      b.onLoad({ filter: /[/\\]us[/\\]data[/\\]load\.ts$/ }, () => ({
        contents: 'export { default as regions } from "virtual:us/regions";',
      }));
    },
  });
  const page = await esbuild.build({ ...options, entryPoints: [path.join(root, "src/ui/app.ts")], plugins });
  return {
    worker: libraryBytes(worker.metafile, zodInput),
    page: libraryBytes(page.metafile, zodInput),
  };
}
