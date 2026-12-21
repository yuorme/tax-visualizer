import assert from "node:assert/strict";
import { beforeEach } from "node:test";
import { parameterYear } from "../../../scripts/us/test-fixtures/parameter-year.ts";
import type { Parameter } from "../../../src/us/data/schema.ts";

export let year = parameterYear();
export let federal = year.federal;
beforeEach(() => {
  year = parameterYear();
  federal = year.federal;
});

export function parameter(id: string, ...keys: (string | number)[]): Parameter {
  const set = id === "federal-social-security" || id === "federal-medicare" ? federal.payroll : federal.incomeTax;
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("federal parameters missing");
  const program = set.programs.find(p => p.id === id);
  assert.ok(program, `missing program ${id}`);
  let node: Parameter = { fields: program.params };
  for (const key of keys) {
    if (typeof key === "number") {
      assert.ok(Array.isArray(node), `${id}: expected list before ${key}`);
      node = node[key];
    } else {
      assert.ok(node && typeof node === "object" && !Array.isArray(node) && "fields" in node);
      node = node.fields[key];
    }
    assert.notEqual(node, undefined, `missing ${id}.${keys.join(".")}`);
  }
  return node;
}

export function value(id: string, ...keys: (string | number)[]): number {
  const datum = parameter(id, ...keys);
  assert.ok(datum && typeof datum === "object" && !Array.isArray(datum) && "status" in datum);
  assert.equal(datum.status, "available");
  if (datum.status !== "available") throw new Error("unavailable parameter");
  return datum.value;
}
