import assert from "node:assert/strict";
import test from "node:test";
import { acceptDraft, sameLink, startingDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";

test("a reordered link restores both 401(k) answers and still detects an edited amount", () => {
  const draft = startingDraft();
  const adult = draft.scenario.filingUnit.adults[0];
  adult.roth401kAnnual = 1250;
  adult.traditional401kAnnual = 4000;
  const saved = acceptDraft(draft);
  const params = new URLSearchParams(saved.hash.slice(1));
  const reordered = new URLSearchParams([...params].reverse());
  assert.ok(sameLink(saved.hash, `#${reordered}`));

  draft.scenario.filingUnit.adults[0] = {
    traditional401kAnnual: 4000,
    ...adult,
  };
  assert.deepEqual(acceptDraft(draft).draft, saved.draft);
  assert.ok(sameLink(saved.hash, wageHash(draft)));
  draft.scenario.filingUnit.adults[0].roth401kAnnual = 1251;
  assert.ok(!sameLink(saved.hash, wageHash(draft)));
});
