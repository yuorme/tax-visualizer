import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { countryModules } from "../../../scripts/build.ts";
import { loadCanadaBuild } from "../../../src/canada/build.ts";

test("country data and worker imports with the same names coexist in one offline bundle", async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "country-build-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const workerEntry = path.join(dir, "worker.js");
  writeFileSync(workerEntry, 'import years from "virtual:fixture/years"; postMessage(years[2026]);');
  const countries = [
    loadCanadaBuild(),
    { id: "fixture", latestYear: 2026, workerEntry, modules: { years: '{"2026":"separate schema"}' } },
  ];
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import canada from "virtual:canada/years";
        import fixture from "virtual:fixture/years";
        import worker from "virtual:fixture/worker";
        inspect(canada[2026].federal.brackets.at(-1)[0], fixture[2026], worker);
      `,
    },
    plugins: await Promise.all(countries.map(countryModules)),
    bundle: true,
    write: false,
  });
  const received: string[] = [];
  runInNewContext(outputFiles[0].text, {
    inspect(limit: number, value: string, worker: string) {
      assert.equal(limit, Infinity);
      assert.equal(value, "separate schema");
      runInNewContext(worker, { postMessage: (message: string) => received.push(message) });
    },
  });
  assert.deepEqual(received, ["separate schema"]);
});
