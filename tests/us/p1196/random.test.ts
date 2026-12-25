import assert from "node:assert/strict";
import test from "node:test";
import * as store from "../../../src/us/ui/answers/store.ts";
import { leaves } from "./contract.ts";
import { places } from "./model.ts";
import { run } from "./random.ts";

/**
 * The random test of docs/us-ui-plan.md, appendix E: 100,000 steps in CI. For a longer run, or another one:
 *
 *   ANSWER_STEPS=1000000 ANSWER_SEED=2 node --import tsx --test tests/us/p1196/random.test.ts
 *
 * A failure prints a shorter sequence of steps that still goes wrong, in the names of model.ts.
 */
const seed = Number(process.env.ANSWER_SEED ?? 1196);
const steps = Number(process.env.ANSWER_STEPS ?? 100_000);

test(`${steps.toLocaleString("en-US")} random edits, reloads and link opens agree with the simpler model`, () => {
  const { failure, taken, missing } = run(store, seed, steps);
  assert.equal(failure, undefined, `\n${failure}`);
  for (const [step, count] of Object.entries(taken)) assert.ok(count > steps / 1000, `${step} was hardly tried`);
  assert.equal(Object.keys(taken).length, 23);
  // Every question of facts.ts was answered, and that answer ended for each of its reasons.
  assert.deepEqual(missing, []);
});

test("facts.ts knows every answer that the contract can save", () => {
  assert.deepEqual(
    [...leaves.keys()].filter(place => !places.includes(place)),
    [],
  );
});
