import test from "node:test";
import * as store from "../../../src/us/ui/answers/store.ts";
import { check } from "./random.ts";

test("50,000 more random steps, from another seed, agree with the simpler model", () => {
  check(store, 2_001_196, 50_000);
});
