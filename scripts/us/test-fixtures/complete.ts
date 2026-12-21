import assert from "node:assert/strict";
import type { Covered } from "../../../src/us/contracts/values.ts";

export function complete<T>(result: Covered<T>): T {
  assert.equal(result.status, "complete", JSON.stringify(result));
  if (result.status !== "complete") throw new Error("Incomplete coverage");
  return result.value;
}
