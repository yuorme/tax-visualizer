import assert from "node:assert/strict";
import test from "node:test";
import * as store from "../../../src/us/ui/answers/store.ts";
import { leaves } from "./contract.ts";
import { places } from "./model.ts";
import { check } from "./random.ts";

/**
 * The random test of docs/us-ui-plan.md, appendix E: 100,000 steps in CI, a quarter of them and of the page's cards in
 * each of the four files. For a longer run, or another one:
 *
 *   ANSWER_STEPS=1000000 ANSWER_SEED=2 node --import tsx --test 'tests/us/p1196/random-*.test.ts'
 *
 * A failure prints a shorter sequence of steps that still goes wrong, in the names of model.ts.
 */
test("random edits, reloads and link opens agree with the simpler model, part 1", () => {
  check(store, 1);
});

test("facts.ts knows every answer that the contract can save", () => {
  assert.deepEqual(
    [...leaves.keys()].filter(place => !places.includes(place)),
    [],
  );
});
