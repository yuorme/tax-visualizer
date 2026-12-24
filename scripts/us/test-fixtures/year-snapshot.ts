import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { DATA_DIR, loadYear } from "../../../src/us/data/load.ts";
import { type PackedYear, packYear } from "./year-copies.ts";

// `scripts/test-shards.ts` loads the year once per run, keeps the snapshot's digest and passes both to its test
// processes in this variable. Only `production-year.ts` reads it: everything else loads the YAML files.
const variable = "US_YEAR_SNAPSHOT";
const checkout = path.resolve(import.meta.dirname, "../../..");
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

interface Snapshot {
  checkout: string;
  year: number;
  inventory: string;
  packed: PackedYear;
}

// The path and digest of every data file, and of the code that turns them into a packed year.
function inventory(year: number) {
  const folders = [path.join(DATA_DIR, String(year)), "src/us/data", "src/us/contracts", "scripts/us/test-fixtures"];
  return folders
    .flatMap(folder =>
      fs
        .readdirSync(path.resolve(checkout, folder), { recursive: true, withFileTypes: true })
        .filter(entry => !entry.isDirectory()),
    )
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort()
    .map(file => `${sha256(fs.readFileSync(file))} ${path.relative(checkout, file)}`)
    .join("\n");
}

export function writeSnapshot(file: string, year: number) {
  const before = inventory(year);
  const packed = packYear(loadYear(year));
  if (inventory(year) !== before) throw new Error("The US data or its loader changed while it was being loaded");
  const bytes = serialize({ checkout, year, inventory: before, packed } satisfies Snapshot);
  fs.writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
  return `${sha256(bytes)} ${file}`;
}

/** This run's snapshot, or undefined to load the files afresh when there is none or anything about it is in doubt. */
export function readSnapshot(year: number): PackedYear | undefined {
  const reference = process.env[variable];
  if (!reference) return;
  try {
    const bytes = fs.readFileSync(reference.slice(65));
    // Check the bytes against the parent's digest first. Nothing inside the file can vouch for it.
    if (sha256(bytes) !== reference.slice(0, 64)) throw new Error("its bytes don't match this run's digest");
    const snapshot: Snapshot = deserialize(bytes);
    if (snapshot.checkout !== checkout) throw new Error(`it belongs to ${snapshot.checkout}`);
    if (snapshot.year !== year) throw new Error(`it holds ${snapshot.year}, not ${year}`);
    if (snapshot.inventory !== inventory(year)) throw new Error("the data files or their loader changed");
    return snapshot.packed;
  } catch (error) {
    console.warn(`Loading the US data files, not the test run's snapshot: ${(error as Error).message}`);
  }
}

if (import.meta.main) process.stdout.write(writeSnapshot(process.argv[2], 2026));
