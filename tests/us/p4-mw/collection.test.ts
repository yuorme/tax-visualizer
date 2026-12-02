import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { loadYear } from "../../../src/us/data/load.ts";
import { sourcesSchema } from "../../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const directory = path.join(root, "data/us/2026/midwest");

test("Midwest collection validates through the production loader with its regional source registry", () => {
  const sources = sourcesSchema.parse(parse(fs.readFileSync(path.join(import.meta.dirname, "sources.yaml"), "utf8")));
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "p4-mw-loader-"));
  try {
    fs.mkdirSync(path.join(temporary, "2026"));
    fs.cpSync(directory, path.join(temporary, "2026/midwest"), { recursive: true });
    const fixture = path.join(root, "tests/us/p3/inputs/2026");
    fs.copyFileSync(path.join(fixture, "federal.yaml"), path.join(temporary, "2026/federal.yaml"));
    const fixtureSources = parse(fs.readFileSync(path.join(fixture, "sources.yaml"), "utf8"));
    fs.writeFileSync(path.join(temporary, "2026/sources.yaml"), JSON.stringify({ ...fixtureSources, ...sources }));
    const data = loadYear(2026, temporary);
    assert.equal(data.jurisdictions.length, 12);
    for (const column of data.jurisdictions) {
      assert.equal(column.sales.spending.method, "irs-state-cell");
      assert.equal(column.localIncome.status, column.jurisdiction === "US-OH" ? "missing" : "available");
      if (column.sales.spending.method === "irs-state-cell") {
        assert.equal(column.sales.spending.rows.length, 114);
        assert.equal(column.sales.spending.evidence.estimated, true);
      }
    }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
