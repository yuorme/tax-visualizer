import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { DATA_DIR, loadYear } from "../../../src/us/data/load.ts";
import { type PackedYear, packYear } from "./year-copies.ts";

const ENV = "US_YEAR_SNAPSHOT";
const root = path.resolve(import.meta.dirname, "../../..");
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

export function inventory(year: number, base = root) {
  const files = [`data/us/${year}/**/*`, "src/us/{data,contracts}/*.ts", "scripts/us/test-fixtures/*.ts"]
    .flatMap(pattern => fs.globSync(pattern, { cwd: base, withFileTypes: true }))
    .filter(entry => !entry.isDirectory())
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort();
  return files.map(file => `${sha256(fs.readFileSync(file))} ${path.relative(base, file)}`).join("\n");
}

export function writeSnapshot(year: number) {
  const before = inventory(year);
  const packed = packYear(loadYear(year));
  if (inventory(year) !== before) throw new Error("changed");
  const bytes = serialize({ root: DATA_DIR, year, files: before, packed });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tax-us-year-"));
  const file = path.join(dir, "year.v8");
  fs.writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
  return { dir, env: { [ENV]: `${sha256(bytes)}:${file}` } };
}

export function readSnapshot(year: number): PackedYear | undefined {
  const value = process.env[ENV];
  if (!value) return;
  const [digest, file] = [value.slice(0, 64), value.slice(65)];
  const bytes = fs.readFileSync(file);
  if (sha256(bytes) !== digest) throw new Error("digest");
  const s = deserialize(bytes);
  if (s.root !== DATA_DIR || s.year !== year || s.files !== inventory(year)) throw new Error("source");
  return s.packed;
}
