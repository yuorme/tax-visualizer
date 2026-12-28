import test from "node:test";
import { check } from "./faults.ts";

test("the random test catches each deliberate fault, part 1", t => check(t, 1));
