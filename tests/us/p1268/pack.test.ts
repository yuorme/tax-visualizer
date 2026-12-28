import assert from "node:assert/strict";
import test from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { packUsYear, verifyUsYear } from "../../../scripts/build.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { restoreUsYear } from "../../../src/us/ui/wages/restore-year.ts";

const year = productionYear(2026);
const encoded = packUsYear(year);
const unpack = () => JSON.parse(gunzipSync(Buffer.from(encoded, "base64")).toString());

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

test("the build rejects swapped in-range references even after recompression", async () => {
  const pack = unpack();
  const refs = pack.data.sources;
  const [first, second] = Object.keys(refs);
  assert.notEqual(refs[first], refs[second]);
  [refs[first], refs[second]] = [refs[second], refs[first]];
  const swapped = gzipSync(JSON.stringify(pack)).toString("base64");
  await assert.rejects(verifyUsYear(year, swapped), /Packed US year differs from the original/);
});

test("out-of-range references are rejected even in a freshly compressed pack", async () => {
  const pack = unpack();
  function without(table: "sources" | "notes") {
    return gzipSync(JSON.stringify({ ...pack, [table]: [] })).toString("base64");
  }
  await assert.rejects(restoreUsYear(without("notes")), /Invalid US evidence reference/);
  await assert.rejects(restoreUsYear(without("sources")), /Invalid US source reference/);
});
