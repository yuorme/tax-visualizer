# Milestone 9 retro: Detailed comparison view

One issue, #392, closed by PR #398. It was filed and merged on December 2, 2026 (UTC). The same request also brought
two unmilestoned issues, reported here: #393 (rename "Across provinces" to "Nationwide", PR #394) and #397 (a
"$ after tax" display mode, PR #404). Token figures are measured as in [Milestone 8](milestone-8.md).

## How the work ran

- **Ordered on shared files.** #393, #392, #397 and Milestone 8's UI issues all edit `src/ui/index.html`.
  They ran one at a time: #393, #392, #397, then #390 and #391. None of them conflicted with another.
- **#392 was a human merge** (a layout change). The user merged it at 07:21 UTC and had to tell the orchestrator,
  which had only been waking on agent and CI events. #402 and #403 then added the background merge watcher.

## Per issue

| Issue, PR | Class | Coder | Coder tokens | Reviewer | Review tokens | Rounds |
| --- | --- | --- | ---: | --- | ---: | ---: |
| #392, #398 | Complex | Codex Astra `xhigh` | 0.34M | Claude Opus `high` | 0.22M | 2 |
| #393, #394 | Simple | Codex Sol `high` | 0.08M | Claude Sonnet `high` | 0.03M | 1 |
| #397, #404 | Normal | Codex Sol `xhigh` | 0.20M | Codex Astra `high` | 0.15M | 2 |

Review rounds:
- **#398, round 2** approved the ledger's two-letter headers at narrow widths. A nit fix after approval stopped
  signed amounts wrapping.
- **#404, round 2** fixed negative values in "$ after tax": the axis ticks and the column labels.
- #394 was reviewed by Sonnet, the Simple-tier reviewer at the time. #406 has since moved Simple reviews to Codex
  Astra `medium`.

## Required check times

#398's 4 successful runs had a median `check` time of 5m35s, the same as Milestone 8, and a slowest of 7m23s (a run
before #396's Node split). Milestone 7's median was 20m02s. `node-tests` had the longest median job time (4m46s),
since three of the four runs predate the split; on the run after it, `e2e-desktop` was slowest.

## Defects

- **After merge:** none so far.
- **Open question:** on phones, the Detailed Comparison ledger is long and sits above the inputs. No follow-up has
  been filed.

## Time lost

- **Unnoticed human merge:** the orchestrator found #398's merge only when the user mentioned it. Since #403, the
  watcher catches merges within about a minute; in Milestone 8 it caught #408 and #409.

## Proposed process changes

None beyond Milestone 8's. The watcher, this milestone's main fix, is already in `docs/agents/orchestrator.md`
(#403), and Milestone 8's retro proposes the other changes.
