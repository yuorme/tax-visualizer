import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { assertPrivateDir } from "../../snapshot-channel.ts";
import type { PackedYear } from "./year-copies.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const folders = ["data/us", "src/us/data", "src/us/contracts", "scripts/us/test-fixtures"];
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const referencePattern = /^([0-9a-f]{64}) (.+)$/;
const channelPattern = /^(\d+) ([0-9a-f]{32}) (.+)$/;
const channelTimeoutMs = 2000;

interface Snapshot {
  year: number;
  inventory: string;
  packed: PackedYear;
}

// Only these directories belong in a US year. Empty or non-regular surprises must not vanish in staging.
const yearFolder =
  /^(?:northeast|midwest|south-atlantic|south-central|west|(?:base|credit|schedule|payroll)-parameters|publication|sources|local(?:\/(?:nh|nm|oh|pa))?)$/;

function inventory(stage?: string) {
  const files: string[] = [];
  for (const folder of folders) {
    const base = path.resolve(root, folder);
    for (const entry of fs.readdirSync(base, { recursive: true, withFileTypes: true })) {
      const file = path.join(entry.parentPath, entry.name);
      if (entry.isFile()) files.push(file);
      else if (!entry.isDirectory()) throw new Error(`Non-regular snapshot input: ${file}`);
      else if (folder === "data/us") {
        const [, subdir] = /^\d{4}\/(.+)$/s.exec(path.relative(base, file).split(path.sep).join("/")) ?? [];
        if (subdir && !yearFolder.test(subdir)) throw new Error(`Unexpected directory in US data: ${file}`);
      }
    }
  }
  return files
    .sort()
    .map(file => {
      const bytes = fs.readFileSync(file);
      if (stage) {
        const copy = path.join(stage, path.relative(root, file));
        fs.mkdirSync(path.dirname(copy), { recursive: true, mode: 0o700 });
        fs.writeFileSync(copy, bytes, { mode: 0o600 });
      }
      return `${sha256(bytes)} ${file}`;
    })
    .join("\n");
}

/** Load the year from its staged bytes, write it to a new file and return the reference that `openSnapshot` takes. */
export async function writeSnapshot(file: string, year: number) {
  const target = path.resolve(file);
  const stage = fs.mkdtempSync(path.join(path.dirname(target), ".stage-"));
  try {
    // We trust other processes under this account not to rewrite the private stage during parsing.
    const staged = inventory(stage);
    fs.writeFileSync(path.join(stage, "package.json"), '{"type":"module"}\n', { mode: 0o600 });
    fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(stage, "node_modules"), "dir");
    const fromStage = createRequire(path.join(stage, "package.json"));
    const { loadYear, DATA_DIR }: typeof import("../../../src/us/data/load.ts") = fromStage("./src/us/data/load.ts");
    const { packYear }: typeof import("./year-copies.ts") = fromStage("./scripts/us/test-fixtures/year-copies.ts");
    if (path.resolve(DATA_DIR) !== path.join(fs.realpathSync(stage), "data/us"))
      throw new Error(`Unexpected staged DATA_DIR: ${DATA_DIR}`);
    const packed = packYear(loadYear(year));
    if (inventory() !== staged) throw new Error("The US data or its loader changed during the load");
    const bytes = serialize({ year, inventory: staged, packed } satisfies Snapshot);
    fs.writeFileSync(target, bytes, { flag: "wx", mode: 0o600 });
    return `${sha256(bytes)} ${target}`;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

/** Open and verify a snapshot file against a digest supplied by a trusted caller. */
export function openSnapshot(year: number, reference: string): PackedYear {
  const match = referencePattern.exec(reference);
  if (!match) throw new Error("invalid snapshot reference");
  const [, digest, file] = match;
  if (!path.isAbsolute(file)) throw new Error("snapshot path is not absolute");
  assertPrivateDir(path.dirname(file), "snapshot folder");
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  let bytes: Buffer;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o777) !== 0o600) throw new Error("snapshot file is not private");
    if (process.getuid && stat.uid !== process.getuid()) throw new Error("snapshot file belongs to another user");
    bytes = fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  // The digest comes from the live parent process. Nothing inside the file can vouch for it.
  if (sha256(bytes) !== digest) throw new Error("the snapshot changed");
  const snapshot: Snapshot = deserialize(bytes);
  if (snapshot.year !== year) throw new Error(`the snapshot holds ${snapshot.year}`);
  if (snapshot.inventory !== inventory()) throw new Error("the US data or its loader changed");
  return snapshot.packed;
}

function requestFromParent(channel: string): string | "deny" {
  const match = channelPattern.exec(channel);
  if (!match) throw new Error("invalid snapshot channel");
  const [, pidText, token, dir] = match;
  const parentPid = Number(pidText);
  if (!Number.isSafeInteger(parentPid) || parentPid <= 0 || !path.isAbsolute(dir))
    throw new Error("invalid snapshot channel");
  if (process.ppid !== parentPid) throw new Error("no live parent process");
  assertPrivateDir(dir, "snapshot channel");
  const challenge = randomBytes(16).toString("hex");
  const prefix = path.join(dir, `${process.pid}.${challenge}`);
  const reqTmp = `${prefix}.req.tmp`;
  const req = `${prefix}.req`;
  const res = `${prefix}.res`;
  const sleep = new Int32Array(new SharedArrayBuffer(4));
  try {
    fs.writeFileSync(reqTmp, `${token}\n${process.argv[1] ?? ""}`, { flag: "wx", mode: 0o600 });
    fs.renameSync(reqTmp, req);
    const deadline = performance.now() + channelTimeoutMs;
    while (performance.now() < deadline) {
      try {
        const reply = fs.readFileSync(res, "utf8");
        if (reply === `deny ${challenge}`) return "deny";
        if (reply.startsWith(`ok ${challenge} `)) return reply.slice(`ok ${challenge} `.length);
        throw new Error("unexpected parent reply");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (process.ppid !== parentPid) throw new Error("parent process exited");
      Atomics.wait(sleep, 0, 0, 2);
    }
    throw new Error("parent did not answer");
  } finally {
    fs.rmSync(reqTmp, { force: true });
    fs.rmSync(req, { force: true });
    fs.rmSync(res, { force: true });
  }
}

/** The snapshot of this test run, or undefined if there is none, this test is excluded, or it can't be trusted. */
export function readSnapshot(year: number, channel = process.env.US_YEAR_SNAPSHOT): PackedYear | undefined {
  if (!channel) return;
  try {
    const reference = requestFromParent(channel);
    if (reference === "deny") return;
    return openSnapshot(year, reference);
  } catch (error) {
    console.warn(`Not using the test run's US data snapshot: ${(error as Error).message}`);
  }
}

if (import.meta.main) process.stdout.write(await writeSnapshot(process.argv[2], 2026));
