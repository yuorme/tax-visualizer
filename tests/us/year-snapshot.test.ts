import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { deserialize, serialize } from "node:v8";

const repo = path.join(import.meta.dirname, "../..");
const texas = "data/us/2026/south-central/TX.yaml";
const { NODE_TEST_CONTEXT: _, US_YEAR_SNAPSHOT: __, ...outside } = process.env;

// Prints where the fixture came from and a value from it, after changing an earlier copy.
const probe = `import { usage } from "./scripts/us/test-fixtures/metrics.ts";
import { productionYear } from "./scripts/us/test-fixtures/production-year.ts";
const changed = productionYear(2026).jurisdictions[0];
changed.name = "changed";
changed.incomeTax.schedule.programs[0].params.amount.value = 999;
const { name, incomeTax } = productionYear(2026).jurisdictions[0];
console.log(usage.source, name, incomeTax.schedule.programs[0].params.amount.value);
`;

// A checkout with the real loader, fixture and shard runner, and a one-state year that loads in milliseconds.
function checkout(t: TestContext) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "tax-year-snapshot-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const item of [
    "package.json",
    "scripts/test-shards.ts",
    "scripts/test-shard-timings.json",
    "scripts/us/test-fixtures",
    "src/us/contracts",
    "src/us/data",
    // The household contract imports these two.
    "data/us/working-age-coverage.json",
    "data/us/2026/local/nm/counties.json",
  ])
    fs.cpSync(path.join(repo, item), path.join(root, item), { recursive: true });
  fs.cpSync(path.join(repo, "tests/us/p3/inputs"), path.join(root, "data/us"), { recursive: true });
  fs.symlinkSync(path.join(repo, "node_modules"), path.join(root, "node_modules"), "dir");
  fs.mkdirSync(path.join(root, "tests/us"), { recursive: true });
  fs.mkdirSync(path.join(root, "tmp"));
  const write = (file: string, source: string) => fs.writeFileSync(path.join(root, file), source);
  const edit = (file: string, from: string, to: string) => {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.ok(source.includes(from));
    write(file, source.replace(from, to));
  };
  write("probe.ts", probe);
  const env = { ...outside, TMPDIR: path.join(root, "tmp") };
  const node = (args: string[], reference?: string) =>
    spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", env: { ...env, US_YEAR_SNAPSHOT: reference } });
  const snapshot = (name = "year.v8") => {
    const result = node(["scripts/us/test-fixtures/year-snapshot.ts", path.join(root, name)]);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const leftovers = () => fs.readdirSync(path.join(root, "tmp")).filter(name => name.startsWith("tax-us-year-"));
  return { root, env, write, edit, node, snapshot, leftovers };
}

const fresh = (result: { stdout: string; stderr: string }, reason: RegExp, expected = "0") => {
  assert.equal(result.stdout, `files Texas (synthetic contract fixture) ${expected}\n`, result.stderr);
  assert.match(result.stderr, reason);
};
const served = "snapshot Texas (synthetic contract fixture) 0\n";

test("processes share a snapshot, and one that changes its copy affects no other", t => {
  const { node, snapshot } = checkout(t);
  const reference = snapshot();
  for (let run = 0; run < 2; run++) {
    const result = node(["probe.ts"], reference);
    assert.equal(result.stdout, served, result.stderr);
    assert.equal(result.stderr, "");
  }
  const alone = node(["probe.ts"]);
  assert.equal(alone.stdout, served.replace("snapshot", "files"));
  assert.equal(alone.stderr, "");
});

test("an edited, added or removed data file or an edited loader is loaded afresh", t => {
  const { root, node, snapshot, edit, write } = checkout(t);
  const reason = /the US data or its loader changed/;
  let reference = snapshot("edited");
  edit(texas, "amount: { status: available, value: 0", "amount: { status: available, value: 7");
  fresh(node(["probe.ts"], reference), reason, "7");

  reference = snapshot("added");
  write("data/us/2026/extra.yaml", "");
  fresh(node(["probe.ts"], reference), reason, "7");

  reference = snapshot("removed");
  fs.rmSync(path.join(root, "data/us/2026/extra.yaml"));
  fresh(node(["probe.ts"], reference), reason, "7");

  reference = snapshot("loader");
  edit("src/us/data/load.ts", "uniqueKeys: true", "uniqueKeys: false");
  fresh(node(["probe.ts"], reference), reason, "7");
});

test("a snapshot can't stand in for another year", t => {
  const { node, snapshot } = checkout(t);
  const source = `import { productionYear } from "./scripts/us/test-fixtures/production-year.ts"; productionYear(2025);`;
  const result = node(["--input-type=module-typescript", "--eval", source], snapshot());
  assert.match(result.stderr, /the snapshot holds 2026/);
  assert.match(result.stderr, /US data supports tax year 2026 only/);
});

test("a duplicate YAML key still fails in the strict loader", t => {
  const { node, snapshot, edit } = checkout(t);
  const reference = snapshot();
  edit(texas, "jurisdiction: US-TX", "jurisdiction: US-TX\njurisdiction: US-TX");
  const result = node(["probe.ts"], reference);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /TX\.yaml: Map keys must be unique/);
});

test("a missing, truncated, swapped or altered snapshot is ignored", t => {
  const { root, node, snapshot, edit } = checkout(t);
  const changed = /the snapshot changed/;
  const file = path.join(root, "year.v8");
  const reference = snapshot();
  const bytes = fs.readFileSync(file);

  fs.rmSync(file);
  fresh(node(["probe.ts"], reference), /ENOENT/);

  fs.writeFileSync(file, bytes.subarray(0, -1));
  fresh(node(["probe.ts"], reference), changed);

  // A snapshot of other data, then this checkout's own snapshot with a planted amount. Both are complete and list
  // the current files, so only the digest held outside the file gives them away.
  const amount = "amount: { status: available, value: ";
  edit(texas, `${amount}0`, `${amount}7`);
  snapshot("other");
  edit(texas, `${amount}7`, `${amount}0`);
  const real = deserialize(bytes);
  const { packed } = deserialize(fs.readFileSync(path.join(root, "other")));
  assert.notDeepEqual(packed, real.packed);
  const planted = serialize({ ...real, packed });
  fs.writeFileSync(file, planted);
  fresh(node(["probe.ts"], reference), changed);
  // The planted snapshot is otherwise valid: with its own digest it would be served.
  const own = `${createHash("sha256").update(planted).digest("hex")} ${file}`;
  assert.equal(node(["probe.ts"], own).stdout, served.replace("0\n", "7\n"));

  fs.copyFileSync(path.join(root, "other"), file);
  fresh(node(["probe.ts"], reference), changed);
});

test("a snapshot from another checkout with the same files is ignored", t => {
  const reference = checkout(t).snapshot();
  fresh(checkout(t).node(["probe.ts"], reference), /the US data or its loader changed/);
});

test("data that changes during the load makes no snapshot", t => {
  const { root, node, write } = checkout(t);
  write(
    "racing.ts",
    `import fs from "node:fs";
import { writeSnapshot } from "./scripts/us/test-fixtures/year-snapshot.ts";
const read = fs.readFileSync;
fs.readFileSync = ((file, options) => {
  const contents = read(file, options);
  // The loader reads text and the inventory reads bytes.
  if (options === "utf8" && String(file).endsWith("TX.yaml")) fs.appendFileSync(file, "# later\\n");
  return contents;
}) as typeof read;
writeSnapshot("year.v8", 2026);
`,
  );
  const result = node(["racing.ts"]);
  assert.match(result.stderr, /changed during the load/);
  assert.ok(!fs.existsSync(path.join(root, "year.v8")));
});

const testFile = (body: string) => `import { test } from "node:test";
import { usage } from "../../scripts/us/test-fixtures/metrics.ts";
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
productionYear(2026);
console.log("source:", usage.source);
test("body", ${body});
`;
const shard = ["scripts/test-shards.ts", "all", "us"];

test("a shard shares one private snapshot and deletes it, whether its tests pass or fail", t => {
  const { node, write, leftovers } = checkout(t);
  write("tests/us/a.test.ts", testFile("() => {}"));
  write(
    "tests/us/b.test.ts",
    `import fs from "node:fs";\n${testFile(`() => {
      const file = process.env.US_YEAR_SNAPSHOT.slice(65);
      for (const [name, mode] of [[file, 0o600], [file.slice(0, -"/year.v8".length), 0o700]])
        if ((fs.statSync(name).mode & 0o777) !== mode) throw new Error("not private: " + name);
    }`)}`,
  );
  // The run replaces a reference left in the environment.
  const passed = node(shard, `${"0".repeat(64)} /missing`);
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.equal(passed.stdout.match(/source: snapshot/g)?.length, 2, passed.stdout);
  assert.deepEqual(leftovers(), []);

  write("tests/us/a.test.ts", testFile('() => { throw new Error("expected"); }'));
  assert.equal(node(shard).status, 1);
  assert.deepEqual(leftovers(), []);
});

test("a shard whose data fails to load runs without a snapshot and reports the loader's error", t => {
  const { node, write, edit, leftovers } = checkout(t);
  write("tests/us/a.test.ts", testFile("() => {}"));
  edit(texas, "jurisdiction: US-TX", "jurisdiction: US-TX\njurisdiction: US-TX");
  // Nor may the tests fall back to a reference left in the environment.
  const result = node(shard, `${"0".repeat(64)} /missing`);
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /Not using the test run's/);
  assert.match(result.stderr, /Could not share the US test data/);
  assert.match(result.stdout, /TX\.yaml: Map keys must be unique/);
  assert.deepEqual(leftovers(), []);
});

test("an interrupted shard deletes its snapshot, during the load and during the tests", async t => {
  for (const stage of ["load", "tests"]) {
    const { root, env, write, leftovers } = checkout(t);
    write("tests/us/a.test.ts", testFile("() => new Promise(resolve => setTimeout(resolve, 2000))"));
    if (stage === "load")
      write(
        "scripts/us/test-fixtures/year-snapshot.ts",
        "Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);",
      );
    const child = spawn(process.execPath, shard, { cwd: root, env, stdio: ["ignore", "pipe", "inherit"] });
    let output = "";
    child.stdout.on("data", chunk => {
      output += chunk;
    });
    const closed = new Promise(resolve => child.once("exit", (_code, signal) => resolve(signal)));
    const ready = () => (stage === "load" ? leftovers().length : output.includes("Loaded the US test data"));
    while (!ready() && child.exitCode === null) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(leftovers().length, 1, stage);
    child.kill("SIGTERM");
    assert.equal(await closed, "SIGTERM", stage);
    assert.deepEqual(leftovers(), [], stage);
  }
});

test("only the production fixture reads the snapshot", () => {
  const mentions = ["src", "scripts", "tests"].flatMap(folder =>
    fs
      .globSync(`${folder}/**/*.{ts,mts,js,mjs,py}`, { cwd: repo })
      .filter(file => /year-snapshot|US_YEAR_SNAPSHOT/.test(fs.readFileSync(path.join(repo, file), "utf8"))),
  );
  assert.deepEqual(mentions.sort(), [
    "scripts/test-shards.ts",
    "scripts/us/test-fixtures/production-year.ts",
    "scripts/us/test-fixtures/year-snapshot.ts",
    "tests/us/production-year.test.ts",
    "tests/us/year-snapshot.test.ts",
  ]);
});
