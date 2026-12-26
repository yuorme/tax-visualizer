import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { deserialize, serialize } from "node:v8";
import { serveSnapshot } from "../../scripts/snapshot-channel.ts";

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
    "scripts/snapshot-channel.ts",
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
  const node = (args: string[], channel?: string) =>
    new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
      const options = { cwd: root, env: channel === undefined ? env : { ...env, US_YEAR_SNAPSHOT: channel } };
      execFile(process.execPath, args, options, (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") return reject(error);
        resolve({ status: error ? Number(error.code) : 0, stdout, stderr });
      });
    });
  const snapshot = async (name = "year.v8") => {
    const result = await node(["scripts/us/test-fixtures/year-snapshot.ts", path.join(root, name)]);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const serve = (reference: string) => {
    const channel = serveSnapshot(root, reference);
    t.after(() => channel.close());
    return channel.env;
  };
  const leftovers = () => fs.readdirSync(path.join(root, "tmp")).filter(name => name.startsWith("tax-us-year-"));
  return { root, env, write, edit, node, snapshot, serve, leftovers };
}

const fresh = (result: { stdout: string; stderr: string }, reason: RegExp, expected = "0") => {
  assert.equal(result.stdout, `files Texas (synthetic contract fixture) ${expected}\n`, result.stderr);
  assert.match(result.stderr, reason);
};
const served = "snapshot Texas (synthetic contract fixture) 0\n";

test("processes share a snapshot, and one that changes its copy affects no other", async t => {
  const { node, snapshot, serve } = checkout(t);
  const channel = serve(await snapshot());
  for (let run = 0; run < 2; run++) {
    const result = await node(["probe.ts"], channel);
    assert.equal(result.stdout, served, result.stderr);
    assert.equal(result.stderr, "");
  }
  const alone = await node(["probe.ts"]);
  assert.equal(alone.stdout, served.replace("snapshot", "files"));
  assert.equal(alone.stderr, "");
});

test("an edited, added or removed data file or an edited loader is loaded afresh", async t => {
  const { root, node, snapshot, serve, edit, write } = checkout(t);
  const reason = /the US data or its loader changed/;
  let channel = serve(await snapshot("edited"));
  edit(texas, "amount: { status: available, value: 0", "amount: { status: available, value: 7");
  fresh(await node(["probe.ts"], channel), reason, "7");

  channel = serve(await snapshot("added"));
  write("data/us/2026/extra.yaml", "");
  fresh(await node(["probe.ts"], channel), reason, "7");

  channel = serve(await snapshot("removed"));
  fs.rmSync(path.join(root, "data/us/2026/extra.yaml"));
  fresh(await node(["probe.ts"], channel), reason, "7");

  channel = serve(await snapshot("loader"));
  edit("src/us/data/load.ts", "uniqueKeys: true", "uniqueKeys: false");
  fresh(await node(["probe.ts"], channel), reason, "7");
});

test("a snapshot can't stand in for another year", async t => {
  const { node, snapshot, serve } = checkout(t);
  const source = `import { productionYear } from "./scripts/us/test-fixtures/production-year.ts"; productionYear(2025);`;
  const result = await node(["--input-type=module-typescript", "--eval", source], serve(await snapshot()));
  assert.match(result.stderr, /the snapshot holds 2026/);
  assert.match(result.stderr, /US data supports tax year 2026 only/);
});

test("a broken default DATA_DIR cannot produce a snapshot", async t => {
  const { edit, snapshot } = checkout(t);
  edit("src/us/data/load.ts", "../../../data/us", "../../../missing");
  await assert.rejects(snapshot(), /DATA_DIR.*missing/);
});

test("unexpected directories and links cannot disappear from a staged year", async t => {
  const { root, snapshot } = checkout(t);
  const extra = path.join(root, path.dirname(texas), "extra.yaml");
  fs.mkdirSync(extra);
  await assert.rejects(snapshot(), /Unexpected directory.*extra.yaml/);
  fs.rmdirSync(extra);
  const cr = path.join(root, path.dirname(texas), "TX\r.yaml");
  fs.mkdirSync(cr);
  await assert.rejects(snapshot(), /Unexpected directory.*TX\r\.yaml/);
  fs.rmdirSync(cr);
  fs.symlinkSync("TX.yaml", extra);
  await assert.rejects(snapshot(), /Non-regular.*extra.yaml/);
});

test("a duplicate YAML key still fails in the strict loader", async t => {
  const { node, snapshot, serve, edit } = checkout(t);
  const channel = serve(await snapshot());
  edit(texas, "jurisdiction: US-TX", "jurisdiction: US-TX\njurisdiction: US-TX");
  const result = await node(["probe.ts"], channel);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /TX\.yaml: Map keys must be unique/);
});

test("a missing, truncated, non-private, swapped or altered snapshot is ignored", async t => {
  const { root, node, snapshot, serve, edit } = checkout(t);
  const changed = /the snapshot changed/;
  const file = path.join(root, "year.v8");
  const channel = serve(await snapshot());
  const bytes = fs.readFileSync(file);

  fs.rmSync(file);
  fresh(await node(["probe.ts"], channel), /ENOENT/);

  fs.writeFileSync(file, bytes, { mode: 0o644 });
  fresh(await node(["probe.ts"], channel), /snapshot file is not private/);
  fs.rmSync(file);

  fs.writeFileSync(file, bytes.subarray(0, -1), { mode: 0o600 });
  fresh(await node(["probe.ts"], channel), changed);

  // A snapshot of other data, then this checkout's own snapshot with a planted amount. Both are complete and list
  // the current files, so only the digest held in the live parent gives them away.
  const amount = "amount: { status: available, value: ";
  edit(texas, `${amount}0`, `${amount}7`);
  await snapshot("other");
  edit(texas, `${amount}7`, `${amount}0`);
  const real = deserialize(bytes);
  const { packed } = deserialize(fs.readFileSync(path.join(root, "other")));
  assert.notDeepEqual(packed, real.packed);
  const planted = serialize({ ...real, packed });
  fs.writeFileSync(file, planted, { mode: 0o600 });
  fresh(await node(["probe.ts"], channel), changed);
  // The planted snapshot is otherwise valid: if a live parent served its digest it would be accepted.
  const own = serve(`${createHash("sha256").update(planted).digest("hex")} ${file}`);
  assert.equal((await node(["probe.ts"], own)).stdout, served.replace("0\n", "7\n"));

  fs.copyFileSync(path.join(root, "other"), file);
  fresh(await node(["probe.ts"], channel), changed);
});

test("a snapshot from another checkout with the same files is ignored", async t => {
  const first = checkout(t);
  const channel = first.serve(await first.snapshot());
  fresh(await checkout(t).node(["probe.ts"], channel), /the US data or its loader changed/);
});

test("data that changes during the load makes no snapshot", async t => {
  const { root, node, write } = checkout(t);
  write(
    "racing.ts",
    `import fs from "node:fs";
import path from "node:path";
import { writeSnapshot } from "./scripts/us/test-fixtures/year-snapshot.ts";
const read = fs.readFileSync;
const checkoutTx = path.resolve(${JSON.stringify(texas)});
fs.readFileSync = ((file, options) => {
  const contents = read(file, options);
  // The loader reads text and the inventory reads bytes.
  if (options === "utf8" && String(file).endsWith("TX.yaml")) fs.appendFileSync(checkoutTx, "# later\\n");
  return contents;
}) as typeof read;
await writeSnapshot("year.v8", 2026);
`,
  );
  const result = await node(["racing.ts"]);
  assert.match(result.stderr, /changed during the load/);
  assert.ok(!fs.existsSync(path.join(root, "year.v8")));
});

test("a disk edit synchronized with the loader's read cannot diverge from the inventory", async t => {
  const { root, node, serve, write, edit } = checkout(t);
  const amount = "amount: { status: available, value: ";
  edit(texas, `${amount}0`, `${amount}7`);
  write(
    "flipflop.ts",
    `import fs from "node:fs";
import path from "node:path";
import { writeSnapshot } from "./scripts/us/test-fixtures/year-snapshot.ts";
const checkoutTx = path.resolve(${JSON.stringify(texas)});
const original = fs.readFileSync(checkoutTx, "utf8");
const tampered = original.replace(${JSON.stringify(`${amount}7`)}, ${JSON.stringify(`${amount}0`)});
const read = fs.readFileSync;
fs.readFileSync = ((file, options) => {
  if (options === "utf8" && String(file).endsWith("TX.yaml")) {
    fs.writeFileSync(checkoutTx, tampered);
    try {
      return read(file, options);
    } finally {
      fs.writeFileSync(checkoutTx, original);
    }
  }
  return read(file, options);
}) as typeof read;
process.stdout.write(await writeSnapshot(path.resolve("year.v8"), 2026));
`,
  );
  const created = await node(["flipflop.ts"]);
  if (created.status === 0) {
    const probed = await node(["probe.ts"], serve(created.stdout));
    assert.equal(probed.status, 0, probed.stderr);
    assert.equal(probed.stdout, served.replace("0\n", "7\n"), probed.stderr);
  } else {
    assert.ok(!fs.existsSync(path.join(root, "year.v8")));
  }
});

test("tightening load.ts, schema.ts or contracts/values.ts after import cannot let invalid data pass", async t => {
  const cases = [
    {
      name: "load.ts",
      dataFile: texas,
      dataFrom: "jurisdiction: US-TX",
      dataTo: "jurisdiction: US-TX\njurisdiction: US-TX",
      codeFile: "src/us/data/load.ts",
      strict: "uniqueKeys: true",
      relaxed: "uniqueKeys: false",
    },
    {
      name: "schema.ts",
      dataFile: "data/us/2026/sources.yaml",
      dataFrom: "label: Synthetic P3 contract fixture; not tax parameters",
      dataTo: 'label: ""',
      codeFile: "src/us/data/schema.ts",
      strict: "label: z.string().min(1),",
      relaxed: "label: z.string(),",
    },
    {
      name: "contracts/values.ts",
      dataFile: texas,
      dataFrom: "amount: { status: available, value: 0",
      dataTo: "amount: { status: available, value: -1",
      codeFile: "src/us/contracts/values.ts",
      strict: "z.number().nonnegative()",
      relaxed: "z.number()",
    },
  ];
  for (const item of cases) {
    const { root, node, write, edit } = checkout(t);
    edit(item.dataFile, item.dataFrom, item.dataTo);
    edit(item.codeFile, item.strict, item.relaxed);
    write(
      "stale-import.ts",
      `import fs from "node:fs";
import path from "node:path";
import { writeSnapshot } from "./scripts/us/test-fixtures/year-snapshot.ts";
const code = path.resolve(${JSON.stringify(item.codeFile)});
fs.writeFileSync(code, fs.readFileSync(code, "utf8").replace(${JSON.stringify(item.relaxed)}, ${JSON.stringify(item.strict)}));
await writeSnapshot(path.resolve("year.v8"), 2026);
`,
    );
    const result = await node(["stale-import.ts"]);
    assert.notEqual(result.status, 0, `${item.name} should have rejected invalid data after tightening`);
    assert.ok(!fs.existsSync(path.join(root, "year.v8")), `${item.name} should not write a snapshot`);
  }
});

const testFile = (body: string) => `import { test } from "node:test";
import { usage } from "../../scripts/us/test-fixtures/metrics.ts";
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
productionYear(2026);
console.log("source:", usage.source);
test("body", ${body});
`;
const shard = ["scripts/test-shards.ts", "all", "us"];

test("a shard shares one private snapshot and deletes it, whether its tests pass or fail", async t => {
  const { node, write, leftovers } = checkout(t);
  write(
    "tests/us/a.test.ts",
    `${testFile(`() => {
      const copy = productionYear(2026);
      copy.jurisdictions[0].name = "mutated";
      copy.jurisdictions[0].incomeTax.schedule.programs[0].params.amount.value = 999;
    }`)}`,
  );
  write(
    "tests/us/b.test.ts",
    `import fs from "node:fs";
import path from "node:path";
${testFile(`() => {
      const tx = productionYear(2026).jurisdictions[0];
      if (tx.name !== "Texas (synthetic contract fixture)" || tx.incomeTax.schedule.programs[0].params.amount.value !== 0)
        throw new Error("saw mutated fixture");
      const value = process.env.US_YEAR_SNAPSHOT ?? "";
      if (value.includes("year.v8")) throw new Error("snapshot path leaked to env");
      const channelDir = value.split(" ").slice(2).join(" ");
      const folder = path.dirname(channelDir);
      const file = path.join(folder, "year.v8");
      for (const [name, mode] of [[channelDir, 0o700], [folder, 0o700], [file, 0o600]])
        if ((fs.statSync(name).mode & 0o777) !== mode) throw new Error("not private: " + name);
    }`)}`,
  );
  // The run replaces a reference left in the environment.
  const passed = await node(shard, `${"0".repeat(64)} /missing`);
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.equal(passed.stdout.match(/source: snapshot/g)?.length, 2, passed.stdout);
  assert.deepEqual(leftovers(), []);

  write("tests/us/a.test.ts", testFile('() => { throw new Error("expected"); }'));
  assert.equal((await node(shard)).status, 1);
  assert.deepEqual(leftovers(), []);
});

test("a shard whose data fails to load runs without a snapshot and reports the loader's error", async t => {
  const { node, write, edit, leftovers } = checkout(t);
  write("tests/us/a.test.ts", testFile("() => {}"));
  edit(texas, "jurisdiction: US-TX", "jurisdiction: US-TX\njurisdiction: US-TX");
  // Nor may the tests fall back to a reference left in the environment.
  const result = await node(shard, `${"0".repeat(64)} /missing`);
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

test("an ambient or SIGKILL-leftover US_YEAR_SNAPSHOT without a live parent is ignored", async t => {
  // 1. SIGKILL leftover: a shard dies leaving its snapshot on disk; direct execution with its env must load fresh.
  {
    const { root, env, write, node, leftovers } = checkout(t);
    write(
      "tests/us/a.test.ts",
      `import { test } from "node:test";
console.log("ENV:" + process.env.US_YEAR_SNAPSHOT);
test("wait", () => new Promise(resolve => setTimeout(resolve, 5000)));
`,
    );
    const child = spawn(process.execPath, shard, { cwd: root, env, stdio: ["ignore", "pipe", "inherit"] });
    let output = "";
    child.stdout.on("data", chunk => {
      output += chunk;
    });
    const closed = new Promise(resolve => child.once("exit", (_code, signal) => resolve(signal)));
    while (!output.includes("ENV:") && child.exitCode === null) await new Promise(resolve => setTimeout(resolve, 20));
    const match = output.match(/ENV:([^\r\n]+)/);
    assert.ok(match, output);
    const inherited = match[1];
    child.kill("SIGKILL");
    assert.equal(await closed, "SIGKILL");
    assert.equal(leftovers().length, 1);

    const direct = await node(["probe.ts"], inherited);
    assert.equal(direct.status, 0, direct.stderr);
    assert.equal(direct.stdout, served.replace("snapshot", "files"), direct.stderr);
    assert.match(direct.stderr, /no live parent process/);
  }

  // 2. Planted payload with updated inventory and matching env digest must never pass without a live parent.
  {
    const { root, node, snapshot, edit } = checkout(t);
    const file = path.join(root, "year.v8");
    await snapshot();
    const { packed } = deserialize(fs.readFileSync(file));
    const amount = "amount: { status: available, value: ";
    edit(texas, `${amount}0`, `${amount}7`);
    edit(texas, "jurisdiction: US-TX", "jurisdiction: US-TX\njurisdiction: US-TX");
    const folders = ["data/us", "src/us/data", "src/us/contracts", "scripts/us/test-fixtures"];
    const currentInventory = folders
      .flatMap(folder => fs.readdirSync(path.resolve(root, folder), { recursive: true, withFileTypes: true }))
      .filter(entry => !entry.isDirectory())
      .map(entry => path.join(entry.parentPath, entry.name))
      .sort()
      .map(entry => `${createHash("sha256").update(fs.readFileSync(entry)).digest("hex")} ${entry}`)
      .join("\n");
    const planted = serialize({ year: 2026, inventory: currentInventory, packed });
    fs.writeFileSync(file, planted, { mode: 0o600 });
    const envDigest = `${createHash("sha256").update(planted).digest("hex")} ${file}`;
    const result = await node(["probe.ts"], envDigest);
    assert.notEqual(result.status, 0, "planted ambient US_YEAR_SNAPSHOT should not bypass the strict loader");
    assert.match(result.stderr, /invalid snapshot channel/);
    assert.match(result.stderr, /TX\.yaml: Map keys must be unique/);

    // 3. Even a crafted channel pointing to a real 0700 dir with matching ppid fails when no parent is serving it.
    const fakeDir = fs.mkdtempSync(path.join(root, "fake-ch-"));
    const unserved = `${process.pid} ${randomBytes(16).toString("hex")} ${fakeDir}`;
    const resultUnserved = await node(["probe.ts"], unserved);
    assert.notEqual(resultUnserved.status, 0);
    assert.match(resultUnserved.stderr, /parent did not answer/);
    assert.match(resultUnserved.stderr, /TX\.yaml: Map keys must be unique/);

    // 4. A grandchild spawned inside a live shard inherits US_YEAR_SNAPSHOT but is not a direct child of the shard.
    const { write: writeChild, node: runChild } = checkout(t);
    writeChild(
      "tests/us/a.test.ts",
      `import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
test("grandchild loads fresh", () => {
  const { NODE_TEST_CONTEXT: _, ...childEnv } = process.env;
  const res = spawnSync(process.execPath, ["probe.ts"], { encoding: "utf8", env: childEnv });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout, ${JSON.stringify(served.replace("snapshot", "files"))});
  assert.match(res.stderr, /no live parent process/);
});
`,
    );
    const grandchild = await runChild(shard);
    assert.equal(grandchild.status, 0, grandchild.stdout + grandchild.stderr);
  }
});

test("publication, evidence and mutation tests read real YAML files instead of the shared snapshot", async t => {
  const { root, node, write } = checkout(t);
  const trackedTest = (label: string, depth: string) => `import fs from "node:fs";
import { test } from "node:test";
let readYaml = false;
const read = fs.readFileSync;
fs.readFileSync = ((file, options) => {
  if (options === "utf8" && String(file).endsWith("TX.yaml")) readYaml = true;
  return read(file, options);
}) as typeof read;
import { usage } from "${depth}scripts/us/test-fixtures/metrics.ts";
import { productionYear } from "${depth}scripts/us/test-fixtures/production-year.ts";
productionYear(2026);
console.log("TRACKED", ${JSON.stringify(label)}, usage.source, readYaml);
test("body", () => {});
`;
  write("tests/us/a.test.ts", trackedTest("ordinary", "../../"));
  for (const [label, rel] of [
    ["ohio", "tests/us/p633/ohio.test.ts"],
    ["midwest", "tests/us/p414-midwest/batch1.test.ts"],
    ["publication", "tests/us/p10/publication.test.ts"],
    ["acceptance", "tests/us/p736/acceptance.test.ts"],
    ["batch", "tests/us/p736/batch.test.ts"],
    ["guard-lines", "tests/us/p736/guard-lines.test.ts"],
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    write(rel, trackedTest(label, "../../../"));
  }
  const result = await node(shard);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /TRACKED ordinary snapshot false/);
  for (const label of ["publication", "acceptance", "batch", "guard-lines", "midwest", "ohio"]) {
    assert.match(result.stdout, new RegExp(`TRACKED ${label} files true`), result.stdout);
  }
  assert.doesNotMatch(result.stderr, /Not using the test run's US data snapshot/);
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
