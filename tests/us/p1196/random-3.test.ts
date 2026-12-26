import test from "node:test";
import * as store from "../../../src/us/ui/answers/store.ts";
import { check } from "./random.ts";

test("random edits, reloads and link opens agree with the simpler model, part 3", () => {
  check(store, 3);
});
