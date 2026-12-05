import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Imported by check-scope.test.ts so this runs in both country shards and in the full suite.
test("US source captures are only consumed by US source and tests", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const files = fs.globSync("{src,tests,scripts}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,sh}", {
    cwd: root,
    exclude: ["src/us/**", "tests/us/**", "**/node_modules"],
  });
  for (const entry of files) {
    const file = entry.split(path.sep).join("/");
    if (file === "tests/check-scope.test.ts" || file === "tests/us-source-capture-guard.ts") continue;
    let code = fs.readFileSync(path.join(root, file), "utf8");
    if (file === "scripts/fetch-source.ts") {
      // The capture authoring CLI computes an output path and reads the Markdown index.
      code = code.replace('const dir = path.join(ROOT, "docs/verification", year, "sources");', "");
    }
    // A literal US name or a variable, concatenated suffix, or glob after the sources directory.
    assert.doesNotMatch(code, /\bsources\/(?:p\d|[*?[]|p?(?:\$\{|["'`]\s*\+))/, file);
    // A directory reference can be joined to a filename in a separate argument or statement.
    if (/\bverification\b/.test(code)) {
      assert.doesNotMatch(code, /(?:\/sources|["'`]sources)["'`]/, file);
    }
  }
});
