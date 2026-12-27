# Milestone 12 retro, part 9 · December 27, 2026

**Eighteen counted merges.** The new US page shows all 1,500 published launch totals. Changing one answer
still exposed hundreds of blanks. Reviewers found two kinds of gaps by trying the controls themselves
and by entering the values the page had suggested.

Session end triggered this retro. It covers merges after [part 8](milestone-12-part-8.md) started on
December 26 at 02:50 UTC through the start of this retro on December 27. The last merge was #1252
at 23:38 UTC on December 26. Markdown-only #1234, #1236 and #1245 are excluded.

## Dispatch and approval

A is Codex `gpt-6.3-astra`, N is Gemini `gemini-4-neon`, O is Claude Code `claude-opus-5-6` and D is Dependabot.
Effort is high unless marked M (medium), X (xhigh) or ? (unknown). The table follows the original class
and lists coders, including takeovers. D has no model or effort. Rounds count distinct heads reviewed
by fresh reviewers, including earlier rounds. RC means request changes, OK means reviewer approval and
F means the orchestrator made the final decision. A blind pair gives two verdicts in one round.

| Issue / PR | Class | Coder | Rounds and outcome | What changed during review |
| --- | --- | --- | --- | --- |
| #1227 / #1233 | Complex | A | 3 · RC ×4, F | Filled partial benefit and care answers. Fixed the random test for gross benefits alone. |
| #1211 / #1235 | Complex | O X, A X | 3 · RC ×3, OK, F | Restored benefits on Undo and showed comparison assumptions. CI caught a phone jump and duplicate saves. |
| #1239 / #1240 | Normal | A | 5 · RC ×5, F | Preserved saved values, zeros and prior claims. Fixed double refunds on Yes, then bill wording and replay tests. |
| #946 / #1242 | Normal | A, A M | 1 · RC, F | Limited each browser command so a hang cannot hide later failures. Updated stale timings after CI failed. |
| #1238 / #1241 | Normal | A | 3 · RC ×3, F | Covered conditional edits, California care benefits above $5,000 and part-year Oklahoma households. |
| #946 / #1244 | Normal | A | 1 · OK | Split household browser cases across jobs. |
| #973, #965, #971, #967, #982 / #1247 | Normal | N M | 1 · RC, F | Kept #971 and #967 open for missing evidence. |
| #946 / #1248 | Normal | N M | 1 · RC, F | Corrected the old estimate for untimed tests from 34s to 26.1s in the PR. |
| #929, #930, #935, #941, #957 / #1246 | Simple | N M | 2 · RC ×2, F | Recalculated Iowa sums and corrected the Massachusetts citation and evidence digests. |
| Biome / #1225 | Simple | D, N M | 1 · OK | Verified the formatter’s CSS reorder against 414 computed styles. |
| #951 / #1250 | Simple | N M | 1 · RC, F | Moved Oregon comparisons into the shared test harness. |
| #1201, #1222 / #1243 | Normal | A | 3 · RC ×2, OK | Cleared stale Pennsylvania answers after a move and made New Jersey and Ohio removals visible. |
| npm / #1226 | Simple | D | 2 · OK ×2 | Rechecked the update when resolving the conflict changed unpdf from 3.0.0 to 3.1.0. |
| #1199 / #1204 | Normal | O ?, N, A M | 3 · RC ×3, F | Checked the data actually loaded and caught malformed state filenames, including a carriage return. |
| #1232 / #1249 | Normal | A | 3 · RC ×2, OK | Corrected Alabama exemptions and Arkansas income tests for siblings, then children and stepchildren. |
| #1176, #1152 / #1251 | Normal | A | 1 · RC, F | Documented the $7.43 Oregon calculation. CI later caught a stale New Jersey file digest. |
| #830 / #1253 | Normal | A | 1 · OK | Verified Idaho’s $100 credit for a supported older relative. |
| #1217 / #1252 | Normal | A | 3 · RC ×3, F | Fixed phone taps, silent losses and keyboard Undo. Restored a test for overwritten care fees. |

## Tokens and CI

Private job logs supply the job count, per-PR token counts, cutoff and exclusions below, plus the
wait times, time parked and watcher expiries under **Interruptions and post-merge findings**.
They record **11,992,614 known tokens** across 77 coding, fix and review jobs matched by role and time.
The full total is unknown. Counts start at 03:15 UTC on December 26, missing earlier work on #1233,
#1235 and #1204. Gemini counts are unknown, so #1246–#1248, #1225 and #1250 show reviews alone.
The log also contains audits, Markdown work, closed branches and open #1254. Those jobs are excluded.

| PR | Known tokens | Final CI through `check` | Longest job |
| --- | ---: | ---: | ---: |
| #1233 | 476,513 | [15m56s](https://github.com/yuorme/tax-visualizer/actions/runs/51896280260) | F1 14m17s |
| #1235 | 1,634,585 | [16m26s](https://github.com/yuorme/tax-visualizer/actions/runs/51912969901) | F8 16m00s |
| #1240 | 2,153,630 | [20m36s](https://github.com/yuorme/tax-visualizer/actions/runs/51929603355) | F1 19m27s |
| #1242 | 437,074 | [30m04s](https://github.com/yuorme/tax-visualizer/actions/runs/51931937234) | F1 19m43s |
| #1241 | 1,869,570 | [14m57s](https://github.com/yuorme/tax-visualizer/actions/runs/51947948596) | F7 14m25s |
| #1244 | 277,454 | [12m16s](https://github.com/yuorme/tax-visualizer/actions/runs/51951341881) | node-tests-6 11m44s |
| #1247 | 91,611 | [21m44s](https://github.com/yuorme/tax-visualizer/actions/runs/51958841126) | F8 11m37s |
| #1248 | 40,478 | [40m45s](https://github.com/yuorme/tax-visualizer/actions/runs/51962768252) | F6 12m49s |
| #1246 | 107,742 | [24m12s](https://github.com/yuorme/tax-visualizer/actions/runs/51967784578) | F3 11m16s |
| #1225 | 51,257 | [32m59s](https://github.com/yuorme/tax-visualizer/actions/runs/51971716464) | F5 12m32s |
| #1250 | 45,671 | [28m17s](https://github.com/yuorme/tax-visualizer/actions/runs/51975962962) | F4 11m58s |
| #1243 | 1,238,287 | [37m26s](https://github.com/yuorme/tax-visualizer/actions/runs/51979471220) | desktop 11m57s |
| #1226 | 74,506 | [37m27s](https://github.com/yuorme/tax-visualizer/actions/runs/51984527549) | F6 12m30s |
| #1204 | 262,154 | [30m02s](https://github.com/yuorme/tax-visualizer/actions/runs/51990008276) | F3 12m41s |
| #1249 | 1,276,600 | [18m15s](https://github.com/yuorme/tax-visualizer/actions/runs/51994409234) | responsive 11m47s |
| #1251 | 526,896 | [13m07s](https://github.com/yuorme/tax-visualizer/actions/runs/51998997753) | F8 12m32s |
| #1253 | 363,930 | [14m57s](https://github.com/yuorme/tax-visualizer/actions/runs/52001928406) | F6 10m40s |
| #1252 | 1,064,656 | [21m23s](https://github.com/yuorme/tax-visualizer/actions/runs/52023355982) | F8 12m44s |

F in the job column means `e2e-features-`. Desktop and responsive are browser jobs.
Times use the first job start and required `check` completion on each final green head.

| Median | Part 8, 10 runs | Part 9, 18 runs | Change |
| --- | ---: | ---: | ---: |
| Through `check` | 13m48.5s | 21m33.5s | +7m45s |
| Longest job per run | 12m35.5s | 12m32s | −3.5s |
| From scope finishing to the last parallel job starting | 21.5s | 9m33s | +9m11.5s |

The last row measures late starts, including runner waits. It overlaps execution. On #1248, the slowest
run at 40m45s, the last browser job started 28m39s after scope finished while PRs shared runners.
Even the fastest run (#1244, 12m16s) exceeded the ten-minute cap. By median runtime the slowest job
was `e2e-features-8` at 11m34s, above the eight-minute flag (#946).

**Interruptions and post-merge findings.** #1240 waited about 35 minutes for #1235 and #1241 waited
3h17m for #1240, measured from when each next fix was ready. #1204 spent about 16 hours parked before
takeover. The 65-minute watcher expired in the four-PR queue for #1226 and #1204. Extra delay is unknown.
After #1233 merged, #1238 and #1239 exposed gaps in the estimates. After #1235, #1252 corrected chart
spacing and lost-answer notices. Other per-PR defects and time lost are unknown.

## What changed for a visitor

- The US page compares a household on one chart. #1233 took missing launch totals from 256 to zero
  out of 1,500. DC’s 30 columns remain withheld. The [wider edit test](../verification/2026/us/p1238.md)
  on #1241 preserved 84,358 totals, filled 458 blanks and identified 134 cases needing special facts.
- Confirming a displayed senior home estimate had moved annual tax by up to $3,762. On #1240 the
  largest confirmation difference in 8,400 calculations was $0.50. Visitors can still override the estimate.
- A renter earning $50,000 with a 68-year-old parent at home now sees $7,110.29 in Idaho, down $100.
  A Nevada worker who types a $62,100 premium against $40,200 in wages can see the $40,200 used
  without losing the original entry.

## What we learned

- Try confirming a suggested amount before changing it. Independent sums for 200 ordinary households
  missed the jump that this simple edit exposed.
- Recheck timings after a page change. A browser command recorded at 92 seconds took 336–468 seconds
  on the new page. The first timeout on #1242 killed a working test.

## Verdict on part 8’s changes

1. **Keep staged reading.** For a first ordinary Codex dispatch, required text fell from 32,122 characters
   at `5008fd5b` to 22,265 at #1234 (`818c112b`), then 22,727 at `132dbda2`. Count both roots and the
   orchestrator guide in full before staging. After staging count AGENTS Roles and Merging, CLAUDE in full
   and orchestrator Startup, Dispatching and Running agents. Include retros and Codex dispatch guidance
   on both sides, excluding other providers’ launch sections. No missed startup check or handoff traced to staging.
2. **Keep the 50-state sweep.** [#1253](https://github.com/yuorme/tax-visualizer/pull/1253) tested 24 joint
   households in both earner orders. Idaho passed, but Oregon unexpectedly left 15 households blank in
   both orders. That finding started #1254.
3. **Keep blind pairs without routine tags.** Both pairs launched in the window were reconstructible.
   On #1235, [one](https://github.com/yuorme/tax-visualizer/pull/1235#issuecomment-8084118642) and
   [two](https://github.com/yuorme/tax-visualizer/pull/1235#issuecomment-8084129515) requested changes
   at `d74ce720`, combined in `cc41eee8`. On #1254 at `0642ae71`, both requested changes for distinct
   errors, [$903.41](https://github.com/yuorme/tax-visualizer/pull/1254#issuecomment-8104762225) on disability
   pay and [$1,000](https://github.com/yuorme/tax-visualizer/pull/1254#issuecomment-8104767526) in Wisconsin.
   The combined fix was `8f97de81`. #1233’s pair preceded the window. The separate final-fix rule was missed
   on [#1241](https://github.com/yuorme/tax-visualizer/pull/1241#issuecomment-8092243175). The orchestrator
   approved Oklahoma tax logic at `f59c02b0` without the required fresh review.
   A [fresh review after merge](https://github.com/yuorme/tax-visualizer/pull/1241#issuecomment-8111288657)
   approved the change.

## Proposed process changes

All three are in the [orchestrator guide](../agents/orchestrator.md). Check each at the next retro.

1. **Send CI failures with review findings.** On #1235, `e2e-features-6` failed in four consecutive runs
   on [d74ce720](https://github.com/yuorme/tax-visualizer/actions/runs/51893116285),
   [cc41eee8](https://github.com/yuorme/tax-visualizer/actions/runs/51899316150),
   [e43f59fa](https://github.com/yuorme/tax-visualizer/actions/runs/51902646607) and
   [45c60657](https://github.com/yuorme/tax-visualizer/actions/runs/51905383148).
   The first three finished after their review verdicts. The same job can catch different problems,
   so a repeat alone does not prove anyone missed a report. Send known failures with the fix brief
   without waiting for CI. Watch pending runs on that head and forward later failures.
   Count failures already visible at dispatch but omitted from the brief.
2. **Define what a blank means.** #1240 took five rounds, including one to undo a change to explicit Yes.
   On #1249 the [first](https://github.com/yuorme/tax-visualizer/pull/1249#issuecomment-8097627055) and
   [second](https://github.com/yuorme/tax-visualizer/pull/1249#issuecomment-8100029246) reviews differed on
   an Arkansas child exception. If a statute governs the answer, quote its relevant words in the first
   brief. A typical bill may have no governing statute. Preserve the meaning of explicit answers unless
   correcting a documented error. Count later corrections to either interpretation.
3. **Exercise the actual form in round one.** After 30,050 random totals, the wider sweep for #1238
   showed that the fix [filled 394 blanks](https://github.com/yuorme/tax-visualizer/pull/1241#issuecomment-8085901124)
   across the 11 changed states plus home. On #1252 the
   [first fix](https://github.com/yuorme/tax-visualizer/pull/1252#issuecomment-8103248263) exposed 112 distinct
   parent and answer pairs with missing or incomplete notices. Try every parent choice and each available
   control in turn. Count gaps found before review and those reviewers still find after recalculation or paired resets.

## Open at the end

- #1254 remained in review for #669. Its work on partial answers across 26 states is outside the 18 merges.
- The US launch decision (#640) and CI time target (#946) remained open.

Written by Codex (`gpt-6.3-astra`, medium effort, Simple).
