# Milestone 11 retro, part 2: US engine gaps, care and seniors

Covers December 3, 21:50 UTC (after [part 1](milestone-11.md)) to December 7, 2026, about 01:00 UTC. The work was
filed under milestones 10, 11 and 12, but it was one stream: engine gaps found by data-batch reviews, the #669 state
dependent-care batches, the senior inputs and their follow-ups. One Claude Opus orchestrator ran it across several
sessions, with Codex coders and mixed reviewers. 97 pull requests merged.

**The milestone was too large.** It spanned four days, three GitHub milestones and every US region, and it still has
regional issues open across milestones 10, 11 and 12. On December 7 the remaining 24 regional issues moved into
milestones 13–17, one per region plus one for federal and cross-state work, so each retro covers a reviewable unit.

## How the work ran

- **Data-batch reviews kept finding engine gaps in households the batch didn't test.** These were the West's FAMLI
  ($99), PTAP ($119), student credits ($220–$686) and WA WFTC ($675). Each became a 1–3-state engine issue. One bug
  class, student dependent counting, took four PRs (#556, #561, #564, #566) across eight states before a brief
  grepped every state for it.
- **The same rounding bug hit five batches.** State tax fed federal SALT unrounded, giving $10–11 federal errors in
  IL, KS, IA, IN, ND and VT. It went into the batch brief only after the third occurrence.
- **#669 care batches and senior inputs** (#685, #689, #691, #698, #699, #701, #704, #706, #708) mostly took two review
  rounds, often with an orchestrator check of the last fix (#708 was approved in round 1). None needed a third
  round under the pre-launch rule (#641).
- **Follow-ups #709–#711** (Midwest, NE/NM, NY/NJ/ME care) cost Astra `high` about 600k tokens each (35–46M with
  cache) over two or three sessions.

## Reviews

| Comparison | Result |
| --- | --- |
| Exp 2, round 1: Sol `xhigh` vs Opus `high` | Sol found 8 of 8 confirmed blockers, Opus 2 |
| Round 2: Sol `high` vs Opus `high` (#709, #710) | Sol 3.8 blockers per dollar ($1.60), Opus 0.13 ($7.66) |
| Round 1: Sol `xhigh` vs Sol `high` (#709–#711) | 12 of 14 blockers ($2.75) vs 10 of 14 ($2.06) |
| Opus `xhigh`, round 1 (#709) | $9.81, approved, no finding ranked blocking |

Over nine paired reviews, Opus `high` approved or found no blockers on seven where Sol then found wrong-dollar or
silent-$0 results. Opus added test gaps, estimate labels, stale docs and one correct over-call check (#704).

On #709 and #710, round-2 reviews found six new blockers that round-1 fixes had introduced or left. Fix rounds
created new errors elsewhere too: a coverage gate keyed on the federal result (#668), and a round-2 student fix
that made every saver's-credit household incomplete (#699). The two-round cap held only because the orchestrator
checked the final fixes itself.

The reviewer harness lost about 30 turns on #709's round 1 to 59 refused calls (no Write tool, worktree guard).
#712 fixed it.

## CI

The required `check` on the final heads of #709, #710 and #711 took 14m33s, 15m11s and 11m58s. The median of 14m33s
is 220% above part 1's 4m33s median and over the 10-minute threshold. The longest job was `node-tests-3` (median 853s),
while `node-tests-1` took 78s. Filed as #713.

## Time lost

- Sibling merges forced three update-branch cycles, about 15 minutes each, and three merge-main conflict rounds of
  about 80k tokens each (#685, #689, #706).
- A stale usage reading (16% shown, 74–93% real) led to Opus reviews and a collector started near the limit. Fixed
  by #594 and #610.
- Process slips: a reviewer of the author's own model twice (#663), a human-merge draft left un-readied (#675), a
  merge loop that ignored a red check for an hour (#676), a PR unreviewed for 15 hours (#590), and 102 worktrees
  (28 GB) before cleanup.
- Codex weekly usage hit 95% on December 7, pausing Codex coding until the December 12 reset.
  Issue #759 later replaced this policy with `quota-router`.

## Process changes

The milestone was long, so the user asked for up to ten changes instead of the usual three:

1. **Sol is the first reviewer, then Opus `high`, then Astra `high`** (8/8 vs 2/8 blockers; 3.8 vs 0.13 per dollar).
   Replaces the Opus-first order in AGENTS.md.
2. **Coders try to break engine, rule or calculation fixes before pushing a fix round** (six round-2 blockers came
   from round-1 fixes). Merged into `coder.md`'s fix-round checks line.
3. **The round-1 fix merges `origin/<base>` (if behind) as its own commit first**, so round 2 checks relied-on base
   changes and conflicts, then diffs from that merge or the last reviewed head (three ~80k conflict rounds).
4. **Before each review, confirm the reviewer didn't author the branch; at session start, list PRs missing any required
   current-head verdict and stale drafts** (#663 twice, #590 for 15 hours, drafts #444, #445 and #450–#452 untouched
   since December 3). Merged into the existing dispatch and worktree lines.
5. **One jurisdiction per review follow-up issue outside a sweep** (about 600k Astra tokens per multi-state follow-up).
6. **The same defect class in two distinct jurisdictions gets a sweep tracking issue (1–3-jurisdiction children or
   one shared-code issue), and later batch briefs probe for it.** Student dependents took four PRs over eight states;
   the SALT rounding bug hit five batches before the brief named it.
7. **Merge cross-cutting federal changes before state work that tests the same households**, or stack on the in-flight
   PR. #668's care gate conflicted with #676, and #678's January-1 senior gap broke #676's tests after merge.
8. **Prefer the simplest rule that is never wrong; apply "confirm X" gates only to UI-collectible facts** (in
   `us-engine.md`; uncollected amount-changing facts still need a linked gap). Round-1 inference created round-2
   blockers on #668, #676 and #685; #699's round-2 fix made every saver's-credit household incomplete.
9. **Stop updating a pull request on its first failed check** and send it to the author while other PRs keep moving.
   #676 sat on a red check for about an hour.
10. **Fix rounds move to a fresh session past 300k tokens, not 400k.** Fresh late-round sessions cost 102–105k and came
    back clean (#678, #685); reused sessions grew past 950k.

Tracked elsewhere: shard rebalancing in #713 (drop if the next median is under 10 minutes) and the instruction budget
in #621 (after this PR, `AGENTS.md` plus `CLAUDE.md` is 230 lines against 200, and `orchestrator.md` is 125
against about 100).
