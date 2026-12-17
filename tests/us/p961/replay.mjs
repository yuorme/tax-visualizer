import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Run this revision's identical fixtures with each committed engine and its year data.
// The temporary exports leave the active checkout and Git worktrees untouched.
function replay(ref) {
  const dir = mkdtempSync(join(tmpdir(), "pa-961-"));
  try {
    const sha = execFileSync("git", ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], {
      encoding: "utf8",
    }).trim();
    const archive = join(dir, "source.tar");
    execFileSync("git", [
      "archive",
      "--output",
      archive,
      sha,
      "src",
      "scripts",
      "data/us",
      "package.json",
      "tests/us/p414-midwest/production.ts",
      "tests/us/p6c-sc",
      "tests/us/p8b/households.json",
    ]);
    execFileSync("tar", ["-xf", archive, "-C", dir]);
    symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
    mkdirSync(join(dir, "tests/us/p961"));
    copyFileSync(new URL("./review.ts", import.meta.url), join(dir, "tests/us/p961/review.ts"));
    const output = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        'import {rows} from "./tests/us/p961/review.ts";console.log(JSON.stringify(rows()))',
      ],
      { cwd: dir, encoding: "utf8" },
    );
    return { sha: sha.slice(0, 8), values: JSON.parse(output) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const [base = "174246f1", head = "HEAD"] = process.argv.slice(2);
const before = replay(base);
const after = replay(head);
const money = x => (typeof x === "number" ? (x >= 0 ? "+" : "") + x.toFixed(6) : x);
console.log("Signed annual USD", before.sha, after.sha);
for (const [name, value] of Object.entries(before.values)) {
  console.log([name, money(value), money(after.values[name])].join("\t"));
}
