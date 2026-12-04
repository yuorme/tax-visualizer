import assert from "node:assert/strict";
import test from "node:test";
import { countryModules } from "../../../scripts/build.ts";

test("country data cannot replace the generated worker module", async () => {
  await assert.rejects(
    countryModules({ id: "fixture", latestYear: 2026, workerEntry: "unused", modules: { worker: "null" } }),
    /country module key "worker" is reserved/,
  );
});
