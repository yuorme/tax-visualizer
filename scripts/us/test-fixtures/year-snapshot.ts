import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { DATA_DIR, loadYear } from "../../../src/us/data/load.ts";
import { type PackedYear, packYear } from "./year-copies.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

interface Snapshot {
  year: number;
  inventory: string;
  packed: PackedYear;
}

// The absolute path and digest of every data file and of the code that turns them into a packed year. Absolute
// paths tie a snapshot to its checkout.
function inventory() {
  return [DATA_DIR, "src/us/data", "src/us/contracts", "scripts/us/test-fixtures"]
    .flatMap(folder => fs.readdirSync(path.resolve(root, folder), { recursive: true, withFileTypes: true }))
    .filter(entry => !entry.isDirectory())
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort()
    .map(file => `${sha256(fs.readFileSync(file))} ${file}`)
    .join("\n");
}

/** Load the year from its files, write it to a new file and return the reference that `readSnapshot` takes. */
export function writeSnapshot(file: string, year: number) {
  const before = inventory();
  const packed = packYear(loadYear(year));
  if (inventory() !== before) throw new Error("The US data or its loader changed during the load");
  const bytes = serialize({ year, inventory: before, packed } satisfies Snapshot);
  fs.writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
  return `${sha256(bytes)} ${file}`;
}

/** The snapshot of this test run, or undefined if there is none or it can't be trusted. */
export function readSnapshot(year: number, reference = process.env.US_YEAR_SNAPSHOT): PackedYear | undefined {
  if (!reference) return;
  try {
    const bytes = fs.readFileSync(reference.slice(65));
    // The digest comes from the process that made the snapshot. Nothing inside the file can vouch for it.
    if (sha256(bytes) !== reference.slice(0, 64)) throw new Error("the snapshot changed");
    const snapshot: Snapshot = deserialize(bytes);
    if (snapshot.year !== year) throw new Error(`the snapshot holds ${snapshot.year}`);
    if (snapshot.inventory !== inventory()) throw new Error("the US data or its loader changed");
    return snapshot.packed;
  } catch (error) {
    console.warn(`Not using the test run's US data snapshot: ${(error as Error).message}`);
  }
}

if (import.meta.main) process.stdout.write(writeSnapshot(process.argv[2], 2026));
