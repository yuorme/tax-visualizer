# Milestone 8 retro: Over time chart

Three issues, closed by PRs #395, #408 and #409. The issues were filed on December 2, 2026 (UTC), and the last PR
merged at 16:06 UTC the same day. The orchestrator was a single Claude Opus session. Codex tokens are each session's
`tokens used` total, including cached input; a resumed session reports a running total. Claude tokens are the
subagent totals the harness reported. Everything comes from the dispatch log kept during the milestone.

## How the work ran

- **Stacked, engine first.** #389 added a per-kind tax `breakdown` to each history year (engine, Normal). #390 drew
  the home province's stacked chart on it, reusing Nationwide's renderer (Complex UI). #391 added the destination
  as a second column per year (Complex UI). One UI agent ran at a time, because #390 and #391 share `src/ui/`
  with Milestone 9's #392 and the unmilestoned #393 and #397.
- **Carry-overs, not extra rounds.** Opus approved #408 in one round and put its four minor findings into #391's
  issue comment, and #391 did them.
- **Human merges.** #408 and #409 were layout changes, so the user merged them. #403's background watcher
  (`npm run watch:prs`) caught each merge within a minute.

## Per issue

| Issue, PR | Class | Coder | Coder tokens | Reviewer | Review tokens | Rounds |
| --- | --- | --- | ---: | --- | ---: | ---: |
| #389, #395 | Normal | Codex Sol `xhigh` | 0.20M | Codex Astra `high` | 0.07M | 1 |
| #390, #408 | Complex | Codex Astra `xhigh` | 0.16M | Claude Opus `high` | 0.13M | 1 |
| #391, #409 | Complex | Codex Astra `xhigh` | 0.67M | Claude Opus `high` | 0.31M | 2 + merge |

Review rounds:
- **#409, round 1** found that the plot scrolled inside the chart and hid the recent years. The cause was the
  orchestrator's brief: it said "13+ years" when history starts in 2019, which is 8 years. Astra had designed for
  13 years. The fix (about 52K tokens) sized the 8 year pairs to fit at 375 px, with no inner scroll.
- **#409, merge re-review.** Another session's #440 moved Canadian chart code from `src/ui/` into `src/canada/`
  while #409 waited for the user's merge. #409 then conflicted in four files. Astra's resolution used about 478K
  tokens, 71% of #391's coder tokens, and Opus re-reviewed it (101K) and approved.

## Required check times

Across 9 successful PR runs, the median `check` time was 5m35s and the slowest 7m14s (#395, before #396 split the
Node job). The median fell by 14m27s from Milestone 7's 20m02s (#348, before sharding). After #396, `e2e-desktop`
had the longest median job time, at about 5 minutes.

## Defects

- **After merge:** none so far.
- **Coverage gap:** `npm run compare` never opens Over Time, so it showed only that the other views were
  unchanged. Opus's own browser pass covered Over Time.

## Time lost

- **The #440 conflict:** 40 minutes from #440's merge (13:14) to Opus re-approving #409 (13:54), and 0.58M tokens.
  #409 had been approved and waiting for the user's merge since 10:07.
- **Branch updates:** the required check must run on a branch that is up to date with `main`. Other sessions merged
  #407, #438, #440, #439 and #441 while #409 waited, so it needed three `update-branch` runs and three CI reruns.
- **The wrong year count:** one extra review round on #409.

## Proposed process changes

1. **Check other sessions' open PRs before dispatching shared files.** #440's conflict cost 0.58M tokens and a
   third review. The rule against two agents on one file applied only to this session's agents. It now also covers
   any open PR, whichever session opened it. The orchestrator checks `gh pr list` and those PRs' files first. This
   extends the existing sentence in AGENTS.md's Running agents section.
2. **Take counts in briefs from the repo.** A wrong count from memory cost #409 a review round. Brief facts such as
   year ranges now come from `data/years/` or the issue, never from memory. This merges into the existing brief
   bullet in `docs/agents/orchestrator.md`.
