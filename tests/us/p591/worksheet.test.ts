import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { worksheetEic } from "../../../src/us/engine/state/credits/regions/sc/oklahoma.ts";
import golden from "./golden.json" with { type: "json" };

const supplement = new URL("../../../data/us/2026/credit-parameters/OK.yaml", import.meta.url);
const params = parse(fs.readFileSync(supplement, "utf8"))["ok-eitc"];
for (const { joint, children, earned, agi, credit } of golden.worksheet) {
  test(`511-EIC line 20, ${joint ? "joint" : "nonjoint"}, ${children} children, earned ${earned}, AGI ${agi}`, () => {
    assert.equal(worksheetEic(params, joint, children, earned, agi), credit);
  });
}

for (const { joint, children, from, below, preceding, credit } of golden.partialRows) {
  test(`511-EIC footnote for ${joint ? "joint" : "nonjoint"} filers with ${children} children`, () => {
    const amount = (income: number) => worksheetEic(params, joint, children, income, income);
    assert.equal(amount(from - 1), preceding);
    assert.equal(amount(from), credit);
    assert.equal(amount(below - 1), credit);
    assert.equal(amount(below), 0);
  });
}
