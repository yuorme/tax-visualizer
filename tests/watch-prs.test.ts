import assert from "node:assert/strict";
import test from "node:test";
import { confirmDepartures, diffSnapshots } from "../scripts/watch-prs.ts";

const pr = (number: number, isDraft = false, ...labels: string[]) => ({
  number,
  isDraft,
  labels: labels.map(name => ({ name })),
});

test("ignores PR order and label order", () => {
  const before = [pr(3), pr(7, true, "review", "needs-human")];
  const after = [pr(7, true, "needs-human", "review"), pr(3)];
  assert.deepEqual(diffSnapshots(before, after), { changed: false, left: [] });
  assert.deepEqual(diffSnapshots([], []), { changed: false, left: [] });
});

test("new PRs alone do not trigger a wake", () => {
  assert.deepEqual(diffSnapshots([], [pr(7)]), { changed: false, left: [] });
  assert.deepEqual(diffSnapshots([pr(3)], [pr(3), pr(7)]), { changed: false, left: [] });
});

test("reports every previously seen PR that left the open list", () => {
  assert.deepEqual(diffSnapshots([pr(7)], []), { changed: true, left: [7] });
  assert.deepEqual(diffSnapshots([pr(3), pr(7)], [pr(8), pr(9)]), { changed: true, left: [3, 7] });
});

test("detects draft status and label changes without reporting departures", () => {
  assert.deepEqual(diffSnapshots([pr(7, true)], [pr(7)]), { changed: true, left: [] });
  assert.deepEqual(diffSnapshots([pr(7)], [pr(7, false, "needs-human")]), { changed: true, left: [] });
  assert.deepEqual(diffSnapshots([pr(7, false, "needs-human")], [pr(7)]), { changed: true, left: [] });
});

test("rejects an apparent departure when its state is still OPEN", () => {
  const merged = { number: 3, state: "MERGED" } as const;
  const closed = { number: 7, state: "CLOSED" } as const;
  assert.throws(() => confirmDepartures([merged, { number: 8, state: "OPEN" }]), /PR #8 is still open/);
  assert.doesNotThrow(() => confirmDepartures([merged, closed]));
});
