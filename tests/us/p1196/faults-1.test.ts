import test from "node:test";
import { check } from "./faults.ts";

test("the random test catches each deliberate fault, half 1", t => check(t, 0));
