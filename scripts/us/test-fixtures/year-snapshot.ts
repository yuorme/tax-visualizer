import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { deserialize, serialize } from "node:v8";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import type { PackedYear } from "./year-copies.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const folders = ["data/us", "src/us/data", "src/us/contracts", "scripts/us/test-fixtures"];
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const referencePattern = /^([0-9a-f]{64}) (.+)$/;
const channelPattern = /^(\d+) ([0-9a-f]{32}) (.+)$/;
const requestPattern = /^(\d+)\.([0-9a-f]{32})\.req$/;
const channelTimeoutMs = 2000;

interface Snapshot {
  year: number;
  inventory: string;
  packed: PackedYear;
}

export interface SnapshotChannel {
  env: string;
  close: () => void;
}

function walkFiles() {
  return folders
    .flatMap(folder => fs.readdirSync(path.resolve(root, folder), { recursive: true, withFileTypes: true }))
    .filter(entry => !entry.isDirectory())
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort();
}

// The absolute path and digest of every data file and of the code that turns them into a packed year. Absolute
// paths tie a snapshot to its checkout.
function inventory() {
  return walkFiles()
    .map(file => `${sha256(fs.readFileSync(file))} ${file}`)
    .join("\n");
}

// Read each inventoried file once, copy those exact bytes into a private staging tree, and import/parse only from it.
function stageInputs(stage: string) {
  const lines: string[] = [];
  for (const source of walkFiles()) {
    const bytes = fs.readFileSync(source);
    lines.push(`${sha256(bytes)} ${source}`);
    const copy = path.join(stage, path.relative(root, source));
    fs.mkdirSync(path.dirname(copy), { recursive: true, mode: 0o700 });
    fs.writeFileSync(copy, bytes, { mode: 0o600 });
  }
  fs.writeFileSync(path.join(stage, "package.json"), '{"type":"module"}\n', { mode: 0o600 });
  fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(stage, "node_modules"), "dir");
  return lines.join("\n");
}

function assertPrivateDir(dir: string, label: string) {
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700) throw new Error(`${label} is not private`);
  if (process.getuid && stat.uid !== process.getuid()) throw new Error(`${label} belongs to another user`);
}

function equalToken(actual: string, expected: string) {
  return actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

/** Load the year from its staged bytes, write it to a new file and return the reference that `openSnapshot` takes. */
export async function writeSnapshot(file: string, year: number) {
  const target = path.resolve(file);
  const stage = fs.mkdtempSync(path.join(path.dirname(target), ".stage-"));
  try {
    const staged = stageInputs(stage);
    const { loadYear } = (await import(pathToFileURL(path.join(stage, "src/us/data/load.ts")).href)) as {
      loadYear: (year: number, root?: string) => UsYearData;
    };
    const { packYear } = (await import(
      pathToFileURL(path.join(stage, "scripts/us/test-fixtures/year-copies.ts")).href
    )) as { packYear: (data: UsYearData) => PackedYear };
    const packed = packYear(loadYear(year, path.join(stage, "data/us")));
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

/** Serve a snapshot reference over a live parent channel in `folder`. Never exposes the digest in the environment. */
export function serveSnapshot(
  folder: string,
  reference: string,
  authorize?: (pid: number, argv1: string) => boolean,
): SnapshotChannel {
  assertPrivateDir(folder, "snapshot folder");
  const dir = fs.mkdtempSync(path.join(folder, "ch-"));
  const token = randomBytes(16).toString("hex");
  let closed = false;
  const handleRequests = () => {
    if (closed) return;
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const match = requestPattern.exec(name);
      if (!match) continue;
      const [, pidText, challenge] = match;
      const reqPath = path.join(dir, name);
      let body: string;
      try {
        body = fs.readFileSync(reqPath, "utf8");
        fs.rmSync(reqPath, { force: true });
      } catch {
        continue;
      }
      const newline = body.indexOf("\n");
      const sentToken = newline === -1 ? body : body.slice(0, newline);
      const argv1 = newline === -1 ? "" : body.slice(newline + 1);
      if (!equalToken(sentToken, token)) continue;
      const allowed = !authorize || authorize(Number(pidText), argv1);
      const reply = allowed ? `ok ${challenge} ${reference}` : `deny ${challenge}`;
      const tmp = path.join(dir, `${pidText}.${challenge}.res.tmp`);
      const res = path.join(dir, `${pidText}.${challenge}.res`);
      try {
        fs.writeFileSync(tmp, reply, { flag: "wx", mode: 0o600 });
        fs.renameSync(tmp, res);
      } catch {
        fs.rmSync(tmp, { force: true });
      }
    }
  };
  const watcher = fs.watch(dir, handleRequests);
  watcher.unref();
  const timer = setInterval(handleRequests, 10);
  timer.unref();
  const close = () => {
    if (closed) return;
    closed = true;
    watcher.close();
    clearInterval(timer);
  };
  return { env: `${process.pid} ${token} ${dir}`, close };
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
