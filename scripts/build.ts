// Builds dist/index.html: one self-contained page with the stylesheet, the app and every year of validated data
// inlined. It works from a file, on GitHub Pages, or as a published artifact.
//   npm run build            one build
//   npm run dev              rebuild on every change to src/ or data/

import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { DATA_DIR, listYears, loadCpi, loadYear } from "../src/data/load.ts";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "dist/index.html");
const watch = process.argv.includes("--watch");

/** Serializes the data as a JS expression (JSON can't hold Infinity, used for the open-ended top bracket). */
function yearsModule(): string {
  const years = Object.fromEntries(listYears().map(y => [y, loadYear(y)]));
  const json = JSON.stringify(years, (_k, v) => (v === Infinity ? "__INF__" : v));
  return `export default ${json.replaceAll('"__INF__"', "Infinity")};`;
}

const virtualYears: esbuild.Plugin = {
  name: "virtual-years",
  setup(b) {
    b.onResolve({ filter: /^virtual:years$/ }, () => ({ path: "years", namespace: "virtual" }));
    b.onLoad({ filter: /.*/, namespace: "virtual" }, () => ({ contents: yearsModule(), loader: "js" }));
    b.onResolve({ filter: /^virtual:cpi$/ }, () => ({ path: "cpi", namespace: "cpi" }));
    b.onLoad({ filter: /.*/, namespace: "cpi" }, () => ({
      contents: `export default ${JSON.stringify(loadCpi())};`,
      loader: "js",
    }));
  },
};

async function bundle(): Promise<string> {
  const worker = await esbuild.build({
    entryPoints: [path.join(root, "src/ui/calculation-worker.ts")],
    bundle: true,
    format: "iife",
    target: "es2020",
    minify: !watch,
    write: false,
    logLevel: "warning",
  });
  const virtualWorker: esbuild.Plugin = {
    name: "virtual-calculation-worker",
    setup(b) {
      b.onResolve({ filter: /^virtual:calculation-worker$/ }, () => ({ path: "worker", namespace: "worker" }));
      b.onLoad({ filter: /.*/, namespace: "worker" }, () => ({
        contents: `export default ${JSON.stringify(worker.outputFiles[0].text)};`,
        loader: "js",
      }));
    },
  };
  const res = await esbuild.build({
    entryPoints: [path.join(root, "src/ui/app.ts")],
    bundle: true,
    format: "iife",
    target: "es2020",
    minify: !watch,
    write: false,
    plugins: [virtualYears, virtualWorker],
    loader: { ".png": "dataurl" },
    logLevel: "warning",
  });
  return res.outputFiles[0].text;
}

async function build() {
  const t0 = Date.now();
  const js = (await bundle()).replaceAll("</script", "<\\/script");
  const sourceCss = fs.readFileSync(path.join(root, "src/ui/styles.css"), "utf8");
  const css = watch ? sourceCss : (await esbuild.transform(sourceCss, { loader: "css", minify: true })).code;
  const year = String(Math.max(...listYears()));
  const html = fs
    .readFileSync(path.join(root, "src/ui/index.html"), "utf8")
    .replace("{{YEAR}}", year)
    .replace("/*{{CSS}}*/", () => css)
    .replace("/*{{JS}}*/", () => js);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB  (${Date.now() - t0} ms)`);
}

await build();
if (watch) {
  let timer: NodeJS.Timeout | undefined;
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(() => build().catch(e => console.error(e.message)), 100);
  };
  for (const dir of [path.join(root, "src"), path.dirname(DATA_DIR)]) fs.watch(dir, { recursive: true }, again);
  console.log("watching src/ and data/ …");
}
