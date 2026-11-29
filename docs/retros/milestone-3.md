# Milestone 3 retro: Seniors

Milestone 3 closed on November 27, 2026, when PR #242 merged #20. The work ran in two periods: November 4–6,
covering #17, #18, #19, #21, #205 and #206, and November 6–27, covering #22 (split into #222–#227) and #20. On
November 6 the user paused process changes. Codex was also out of quota, so #22's slices ran on Claude. Work resumed
on Codex on November 27. #16, #138, #145 and #147 closed before this orchestrator's records began: their agent, model,
effort, tokens and rounds are unknown here. #146 is in the milestone 2 retro.

## Per issue

Codex tokens through November 6 come from each session's rollout: uncached tokens, then the total including cached
input. Later Codex figures are each log's `tokens used`, which counts uncached tokens and leaves out spawned and
auto-review sessions. On a resumed session it is the running total, so a round's cost is the difference from the round
before. Claude tokens are the agent's reported total. Reviewers ran at `high` unless marked; Opus reviews before
November 6 ran at `medium`.

| Issue | Class, coder | Coder tokens | Reviewer, tokens | Rounds | What the extra rounds fixed |
|---|---|---|---|---|---|
| #17 engine (#195) | Normal, Astra `high` | 389k / 13.1M | Astra, 245k / 3.1M with spawned | 1 | |
| #17 page (#197) | Normal, Astra `high` | 182k / 13.1M | Astra, 205k / 4.7M with spawned | 2 | Two minors |
| #18 engine (#198) | Normal, Astra `high` | 321k / 12.9M | Astra, 319k / 7.6M with spawned | 2 | Surviving mutants in changed rule paths |
| #18 page (#201) | Normal, Astra `high` | 140k / 7.3M | Astra, 184k / 3.1M with spawned | 1 | |
| #19 engine (#202) | Normal, Astra `high` | 550k / 23.9M | Opus, 280k | 3 | Blocking finding, then 2 surviving mutants |
| #19 page (#204) | Normal, Astra `high` | 163k / 8.6M | Opus, 149k | 2 | One should-fix |
| #205 (#210) | Normal, Astra `high`, then Sol `xhigh` | 410k / 14.5M | Opus, 234k+ | 3 | 3 should-fix, then a 2-line test; 1,037 golden cells |
| #206 (#215) | Normal, Sol `xhigh` | 254k / 15.0M | Astra, 120k / 4.3M | 2 | Mutant C14 survived; BC cutoff text |
| #21 engine (#217) | Normal, Sol `xhigh` | 1,008k / 64.2M + 1,493k / 62.0M spawned | Astra, 250k / 17.4M; Opus, 187k | 3 | 2 blocking bugs, MB/NL child counts, 7 surviving mutants |
| #21 page (#219) | Normal, Sonnet `high` | 219k | Opus, 150k; Astra `medium`, 10k for the CI fix | 3 + CI fix | Phone overflow, misleading $0, layout regression, tooltip height |
| #22 research, no PR | Normal, Sol `xhigh` | 345k / 21.3M + 749k / 32.6M spawned | None | | Replaced by the regional split below |
| #222 shared shape (#229) | Normal, Sonnet `xhigh` | About 400k with review | Opus | 2 | Credits read the bill as entered, so gross and net bills gave different burdens |
| #223 BC, MB (#230) | Normal, Sonnet `xhigh` | About 520k with review | Opus | 3 | Manitoba custom bill lost its credit; BC supplement double counted on net bills |
| #227 BC, MB page (#231) | Simple UI, Sonnet `high` | About 241k with review | Sonnet `high`, same-agent review | 1 | |
| #224 ON, QC (#233) | Normal, Sonnet `xhigh`, two coder sessions | 303k + 217k | Astra, 144k | 2 | Toronto missing from bill-reflected programs; 3 surviving mutants |
| #225 Atlantic (#234) | Normal, Sol `xhigh` | 201k, 234k after fixes | Astra, 131k | 2 | 2 surviving mutants; 30 NS golden cells |
| #226 territories (#235) | Normal, Sol `xhigh` | 187k, 220k after fixes | Astra, 119k | 2 | 1 surviving mutant; 215 Yukon golden cells |
| #20 (#242) | Normal, Sol `xhigh` | 400k + 236k + 130k = 766k | Astra, 127k + 64k + 45k = 236k | 3 | Page blocked 2.75 s per input; 6 of 10 mutants survived; stale totals read as final |
| #208 policy | Simple, not recorded | Not recorded | Astra `medium`, 65k | 2 | User changed the rule |
| #211, #212 | Simple, not recorded | Not recorded | Astra `medium`, 18k and 22k | 1 each | |
| #214 | Simple, not recorded | Not recorded | Sol and Astra `medium`, 97k + 69k | 3 | Review resumed on the wrong model |
| #218 | Simple, Sonnet `medium` | 43k | Opus, 21k | 1 | User merged; backtick fix went to #221 |
| #228 regional rule | Simple, Claude, model not recorded | Not recorded | Sonnet `high`, same-agent review, tokens not recorded | 1 | |

Post-merge Opus audits, requested by the user to test Astra's reviews, cost 292k (#195) and 251k (#198). Both stopped at
the 60-turn limit. The #195 audit found the #205 defect; together they produced the #206 test gaps.

Fourteen of 17 merged feature pull requests needed more than one round. Every round after the first fixed something
real; none was a disagreement. Claude's weekly use was 78% on November 6, reached the user's 97% cap during #224, read
6% on November 27 and 14% at the close.

## The regional split

After #22's first attempt spent 1.09M uncached tokens on research with no pull request, the user approved splitting
issues by region (PR #228). #22 then ran as six slices: a shared engine shape, then one per region and one page. All six
merged, in at most 3 rounds each, for about 2.5M tokens across Claude and Codex. The two Codex regional slices cost
365k (#225) and 339k (#226) with review, against #21's 2.5M uncached for one 13-jurisdiction issue. The figures mix
Claude totals with Codex uncached tokens, so they are indicative only. Each slice also stayed small enough to review:
#230's and #233's blocking bugs were each in one region's rule. #229's was in the shared engine shape and showed in
both its test provinces, Ontario and Manitoba.

## What the session logs changed

- **Spawned subagents went unreported.** #21's coder spawned three Sol subagents and #22's six. They used 2.24M uncached
  tokens and 94.6M with cache. During the session I told the user #21's total was about 1.8M; with spawned sessions and
  the Claude page it is about 3.3M uncached.
- **Auto-review costs real tokens.** 52 `codex-auto-review` sessions used 1.38M uncached and 6.8M with cache, 15% of all
  uncached Codex tokens through November 6.
- **Resumed totals are cumulative.** I read #20's three coder rounds as 400k, 636k and 766k, about 1.8M. The session
  spent 766k. Earlier rows in my notes marked "cumulative" had the same effect.
- **Context size drives the total.** #21's main session sent 303 requests and re-read 64.2M, averaging about 212k of
  context. From November 27 every
  Codex session ran with `model_auto_compact_token_limit=350000`.

## Sol against Astra

Sol `xhigh` coded #206, #225, #226 and #20. Its regional slices cost about 200k each before review, and #20 cost 766k
over three rounds. #19, the closest Astra-coded engine issue, cost 550k. That is still not a like-for-like
comparison, and token counts aren't credits.

## Two reviewers on #217

Same commit, same checklist, no shared context. Each found a blocking bug the other missed: Opus `medium` found OAS
recovery excluding line 14500, and Astra `high` found a Saskatchewan cutoff that conflicted with its source. One pull
request isn't a trend, and no later issue was reviewed twice.

## Defects found after merge

- #205: Quebec line 431 transfers depended on whether an age was entered, from #195, found by the audit. Correcting it
  changed 1,037 golden cells.
- #206: test gaps in #195 and #198. No further rule defect appeared in 100 applicable mutants.
- #213 (Quebec foreign tax credit order) is suspected, not confirmed. #207 and #209 are UI bugs moved to the backlog.
- #259, filed at merge: since #242, results take about 2.85 s to appear after each input on an M1 Pro, hidden under
  "Calculating…". The reviewer accepted it as non-blocking once the page stopped freezing; it is in the backlog.

## Time lost

- **Golden gates I set:** #21 stopped twice. The second stop, from my 30-case cap, cost about 100k uncached for an audit
  that changed nothing.
- **Merged over a failed check:** I merged #219 into #217's branch in the same command that printed `check: fail`. The
  CI fix cost about 32k. No later merge was queued over a failing check.
- **Turn limits:** #223's coder hit 120 turns with nothing committed and was resumed with "commit first". #224's coder
  hit the limit again as Claude reached the 97% cap, and a second coder finished it.
- **Usage limits:** Claude's 5-hour limit stopped a #223 fix mid-round; it resumed cleanly after the reset. The 97% cap
  paused #224–#226 and #20 from November 7 to 27, during the user's vacation.
- **Push denied:** auto mode refused #224's `git push` as a destructive action, and refused the AGENTS.md form
  `[ "$(gh pr view N ...)" = OPEN ] && git push` even after the user added an allow rule. Two separate commands,
  checking the state and then pushing, worked for every later push on #224, #225, #226 and #20. The cause is unknown.
- **Wrong model on resume:** `codex exec resume` without `-m` dropped Sol to Astra on #214's review, costing 69k. Fixed
  in `CLAUDE.md`.
- **Push failures:** `remote: fatal error in commit_refs` recurred on several early pushes and cleared by itself.

## Proposed changes

The user put this retro's interim proposals on hold on November 6: counting spawned and auto-review tokens, one phase
per session on large research, and two reviews for large golden changes. They are not proposed again here. The regional
split, proposed during the milestone, merged as #228.

1. **Push gate as two commands.** Tied to the refused compound form on #224 and the two-command form working on all 4
   later issues. `AGENTS.md` now says to check that `gh pr view N --json state --jq .state` prints `OPEN`, then push, as
   two commands, in the same three lines as the rule it replaces.
2. **Record resumed Codex tokens as differences, and launch with the compaction limit.** Tied to #20's 766k, which I
   first reported as about 1.8M. `CLAUDE.md`'s dispatch command gains `-c model_auto_compact_token_limit=350000`, which
   the user set on November 27, and its `tokens used` line says resumed sessions report a running total.

Next retro: check whether regional slices keep their cost near 200k a region, and whether
a resumed coder keeps each round after the first below round 1's cost, as #20's did (236k and 130k against 400k).
