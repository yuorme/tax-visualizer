import assert from "node:assert/strict";
import { hash } from "node:crypto";
import test from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { packUsYear } from "../../../scripts/build.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { restoreUsYear } from "../../../src/us/ui/wages/restore-year.ts";

const year = productionYear(2026);
const encoded = packUsYear(year);
const [digest, payload] = encoded.split(".");
const unpack = () => JSON.parse(gunzipSync(Buffer.from(payload, "base64")).toString());

test("the entire US year round trips in JSON order without sharing any objects or arrays", async () => {
  const restored = await restoreUsYear(encoded);
  // Avoid printing two 60 MB strings if a key, value or position changes.
  assert.ok(JSON.stringify(restored) === JSON.stringify(year));
  const seen = new WeakSet<object>();
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    assert.ok(!seen.has(value), "shared object or array in restored year");
    seen.add(value);
    for (const child of Object.values(value)) visit(child);
  }
  visit(restored);
});

test("the pack stores each source and evidence record once", () => {
  const { data, sources, notes } = unpack();
  for (const table of [sources, notes]) {
    assert.ok(table.length > 0);
    assert.equal(new Set(table.map((row: unknown) => JSON.stringify(row))).size, table.length);
  }
  assert.ok(Object.values(data.sources).every(Number.isInteger));
  let references = 0;
  JSON.stringify(data, (key, value) => {
    if (key === "evidence") {
      assert.ok(Number.isInteger(value));
      references++;
    }
    return value;
  });
  assert.ok(references > notes.length);
});

test("new nested fields must not silently become shared", () => {
  const source = Object.values(year.sources)[0];
  const sources = { unexpected: { ...source, alternate: [] } };
  assert.throws(() => packUsYear({ ...year, sources }), /unexpected sources shape/);
  const federal = { ...year.federal, evidence: { sources: [["unexpected"]] } };
  assert.throws(() => packUsYear({ ...year, federal }), /unexpected evidence shape/);
});

test("even valid gzip with a changed reference fails before calculation", async () => {
  const pack = unpack();
  const first = Object.keys(pack.data.sources)[0];
  pack.data.sources[first] = 1;
  const bytes = gzipSync(JSON.stringify(pack));
  await assert.rejects(restoreUsYear(`${digest}.${bytes.toString("base64")}`), /Damaged US year/);
});

test("out-of-range references are rejected even in a freshly compressed pack", async () => {
  const pack = unpack();
  function without(table: "sources" | "notes") {
    const bytes = gzipSync(JSON.stringify({ ...pack, [table]: [] }));
    return `${hash("sha256", bytes, "base64")}.${bytes.toString("base64")}`;
  }
  await assert.rejects(restoreUsYear(without("notes")), /Invalid US evidence reference/);
  await assert.rejects(restoreUsYear(without("sources")), /Invalid US source reference/);
});
