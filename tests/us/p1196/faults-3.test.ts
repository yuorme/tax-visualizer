import test from "node:test";
import { check } from "./faults.ts";

test("the random test catches each deliberate fault, part 3", t => check(t, 3));
