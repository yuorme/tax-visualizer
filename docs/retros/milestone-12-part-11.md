# Milestone 12 retro, part 11 · December 27, 2026

**Eleven counted merges.** The US launch (#1257) returned US pull requests to standard review rules, and CI
median time fell by over six minutes to 10m45s. Three PRs (#1281, #1282, #1287) took 14 of the 30 review rounds
(11 RC rounds and three approvals), with display-rule findings driving repeated rounds on #1281 and #1287, while
#1288 started from a written design and had no wrong totals in round 1.

Session end triggered this retro. It covers merges after [part 10](milestone-12-part-10.md) up to #1292 at
07:10 UTC on December 28. Owner-merged #1257 (launch) and Markdown-only #1279 (part 10) are excluded.
Closed without merge: #1115 and #1120 (superseded by #1288).

## Dispatch and approval

Every job ran on Codex `gpt-6.3-astra`. Effort is high unless marked M (medium). RC means request changes,
OK means approval. A blind pair gives two verdicts in one round. Tokens are the known counts from this
session's job logs for coding, fixes and reviews.

| Issue / PR | Class | Rounds and outcome | Known tokens | What changed during review |
| --- | --- | --- | ---: | --- |
| #1274 / #1275 | Normal | 3 · RC, RC M, OK M | 558,658 | Restored `%` unit labels and Texas tooltip copy. |
| #1268 / #1283 | Normal | 2 · RC, OK | 397,465 | Dropped Web Crypto so HTTP and offline files load. |
| #1278 / #1280 | Normal | 2 · RC, OK M | 564,218 | Removed order-test cache that hid three injected $100 errors. |
| #1276 / #1282 | Normal | 4 · RC ×4, OK | 1,921,249 | Limited hiding to MO and MT bounds; tested blank pairs. |
| #1266 / #1281 | Normal | 6 · RC ×5, OK | 2,091,514 | Kept Oregon totals; always showed saved answers. |
| #1284, #1285 / #1287 | Normal | 4 · RC ×3, OK | 1,401,898 | Showed MO, MT and PA notes when facts leave them open. |
| #1113 / #1288 | Complex | 3 · RC ×3, OK M | 1,058,697 | Fixed inventory tests and error focus on collapse. |
| #1286 / #1289 | Normal | 1 · OK | 301,165 | None. |
| #1273, #1274, #1277 / #1291 | Normal | 2 · RC, OK M | 574,905 | Fixed CI replay after pre-review whole-dollar rework. |
| #1195 / #1290 | Normal | 2 · RC, OK | 553,214 | Recorded approved Kentucky digest and fixed wording. |
| #1255 / #1292 | Normal | 1 · OK | 453,910 | None. Reworked DOM placement before review. |

Round 1 on #1282 and #1288 was a blind pair. Extra-high effort applied to initial coding on #1288. Medium
effort also applied to both fixes on #1275, initial data coding on #1290, and the final fixes on #1288 and
#1291.

The 64 coding, fix and review jobs used 9,876,893 known tokens. The #1113 design (216,270) and the #1273
feasibility check (130,302) used 346,572 more, for 10,223,465 total across 66 jobs. Every job had a log.

Interruptions: #1282 waited for a test file, #1287 waited for a performance decision, and #1290 waited for a rerun
of `main` after an unrelated browser check failed; time lost was not recorded.

## CI

| PR | Final CI through `check` | Longest job |
| --- | ---: | ---: |
| #1275 | [22m56s](https://github.com/yuorme/tax-visualizer/actions/runs/52192966998) | node-tests-4 22m23s |
| #1283 | [16m12s](https://github.com/yuorme/tax-visualizer/actions/runs/52203566105) | node-tests-7 11m22s |
| #1280 | [9m46s](https://github.com/yuorme/tax-visualizer/actions/runs/52207093587) | node-tests-6 8m14s |
| #1282 | [10m27s](https://github.com/yuorme/tax-visualizer/actions/runs/52210271285) | node-tests-1 8m17s |
| #1281 | [10m36s](https://github.com/yuorme/tax-visualizer/actions/runs/52215069528) | responsive 9m10s |
| #1287 | [11m12s](https://github.com/yuorme/tax-visualizer/actions/runs/52222544938) | F4 9m43s |
| #1288 | [10m23s](https://github.com/yuorme/tax-visualizer/actions/runs/52228874003) | node-tests-6 9m19s |
| #1289 | [15m48s](https://github.com/yuorme/tax-visualizer/actions/runs/52230485527) | F3 9m16s |
| #1291 | [10m12s](https://github.com/yuorme/tax-visualizer/actions/runs/52238572597) | F3 8m40s |
| #1290 | [10m45s](https://github.com/yuorme/tax-visualizer/actions/runs/52241224017) | F4 9m07s |
| #1292 | [11m23s](https://github.com/yuorme/tax-visualizer/actions/runs/52243861087) | F4 9m25s |

F means `e2e-features-`. Times use the final green head, first job start through required `check`.

| Median | Part 10, 11 runs | Part 11, 11 runs | Change |
| --- | ---: | ---: | ---: |
| Through `check` | 17m02s | 10m45s | −6m17s |
| Longest job per run | 10m45s | 9m16s | −1m29s |
| From scope finishing to the last parallel job starting | 2m47s | 2m03s | −0m44s |

F4 was the slowest recurring job by median at 8m28s across all 11 runs. After #1280 sped up the property
order tests, every run except #1289 (7m10s queue wait) finished in 9m46s to 11m23s.

## What changed for a visitor

- Michigan shows the calculated city tax in whole dollars beside an empty override box, Indiana lets a rate
  replace a county charge, and New Jersey's note is clearer (#1275, #1291).
- Oregon families can answer who counts in the care-credit household, and a missing child birthday no longer
  blanks out the total (#1281, #1289).
- Maine and Illinois homeowners can enter the qualifying part of a property tax bill (#1288).
- Missouri, Montana and Pennsylvania assumed-answer notes show whenever entered facts leave a credit open
  (#1282, #1287). For a dependent, #1292 shows one note when a manual claim remains possible and all three credits
  are untouched and off; an explicit No suppresses it.
- Kentucky local wage taxes were checked against current official sources: 26 schedules agreed, one changed
  (Flemingsburg rose from 1% to 1.5%), and 38 could not be confirmed (#1290).
- Deduplicating repeated US source and evidence notes made the US file smaller without changing totals (#1283).

## What we learned

- Display rules that try to compute exact relevance failed repeatedly: #1281 had display findings in round 1 and
  rounds 2, 4 and 5 (round 3 also found a wrong award, an ignored December age and a lost total), and #1287 had
  display findings in rounds 1 to 3. Showing a question or note whenever entered facts don't rule it out needs no
  fragile filter.
- Rewriting working tax logic to add a question broke a known total (#1281). Starting from a written design
  (#1288) produced zero wrong totals in round 1.
- Testing one blank at a time missed pairs (#1282). Expanding a two-note fix into a 20-state sweep added
  rounds.
- Missing brief rules caused extra work: whole-dollar inputs (#1291), inventory tests `p1177` and `p1238`
  (#1288), and working around another PR's held file (#1292).
- Digest-gated data PRs (#1290) stay red in CI until an independent review approves the digest.

## Verdict on part 10's changes

1. **Resolve US assumptions once.** Mostly kept to. #1289 resolved a child's birthday once on the care roster
   without inferring residence or ID; #1281 round 3 caught one inferred January age.
2. **Avoid accidental repeats and isolate mutable data.** Caught in review. #1280 cached results in an order
   test and hid three injected $100 errors; round 1 caught and removed it. No mutable-data leaks occurred.
3. **Report the slowest CI job.** Kept to. Zero of the 10 merges after #1279 had an unreported job over eight
   minutes; every review named the slowest job.

## Proposed process changes

1. **Show more after two failed display-rule rounds.** Display findings recurred across #1281 (rounds 1, 2, 4 and
   5) and #1287 (rounds 1 to 3). The [orchestrator guide](../agents/orchestrator.md) now requires showing a
   question or note whenever entered facts don't rule it out after two failed review rounds (a blind pair is one).
2. **Fill missing results without breaking working ones, and design interacting changes first.** #1288 started from
   a written design and had zero wrong totals in round 1, versus 14 total rounds (11 RC, three approvals) on #1281,
   #1282 and #1287. The [dispatch guide](../agents/dispatch.md) scopes the branch rule to missing results (keeping
   documented-error rules) and requires a design for interacting multi-field or multi-file changes.
3. **Carry whole-dollar, inventory-test and file-ownership rules in briefs.** #1291 needed pre-review rework for
   whole-dollar inputs, #1288 missed `p1177` and `p1238`, and #1292 worked around a held file. The
   [dispatch guide](../agents/dispatch.md) scopes the whole-dollar rule to US money inputs (rates can be
   fractional), names `p1177` and `p1238` for new US fields or notes, and requires waiting or stacking on held
   files while keeping `AGENTS.md` exemptions.

## Open at the end

- Main CI rerun for #1290 (flaky tooltip test, #1294) before live checks of #1290 and #1292.
- Random-edits test (#1293) is in progress; tooltip test (#1294) is ready next.
- Open, not started: #1286 part C (not visible on the page), #1195 (38 unconfirmed Kentucky schedules),
  #1108, and parked drafts #1149, #1179 and #1197.

Written by Gemini 4 Neon (medium effort, Simple).
