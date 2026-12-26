# Milestone 12 retro, part 8 · December 25, 2026

**Ten counted merges.** The owner put a usable prototype ahead of more rare cases and chose a page after
comparing two prototypes. The US page now estimates property bills for retired homeowners and applies the
usual credits for a filer’s own children.

The window starts after part 7 (December 25 at 00:34 UTC) and ends at retro start (December 26 at 02:50 UTC).
It excludes Markdown-only #1207, #1224 and #1228. Session end triggered this retro.

## Dispatch and approval

The coder and effort come from each PR. A means Codex `gpt-6.3-astra`, O means Claude Code `claude-opus-5-6`
and N means Gemini `gemini-4-neon`. All ten coders used high effort. Rounds count reviewed heads, so a blind
pair counts as one round with two verdicts. RC means request changes and OK means reviewer approval.

| Issue / merged PR | Class | Coder | Rounds and outcome | What changed during review |
| --- | --- | --- | --- | --- |
| #1190 / #1200 | Normal | O | 3 · RC ×2, OK | Fixed the lower bound for New Jersey renters. The owner accepted an extra question over $11.31 (#1208). |
| #1193 / #1205 | Normal | N | 3 · RC ×3, then a [checker replay](https://github.com/yuorme/tax-visualizer/pull/1205#issuecomment-8058765649) | Rebuilt the flat wage share test and tightened the rounding check. |
| #1202 / #1209 | Normal | N | 2 · RC, OK | Restored a dropped Colorado city fee and corrected acceptance edits outside the brief. |
| #1177 / #1206 | Complex | O | 4 · 5 reviewer requests and 1 [design rejection](https://github.com/yuorme/tax-visualizer/pull/1206#issuecomment-8062827511) | Traced 20 references to keep answers with the right person. The last fix corrected the browser test for an explicit No. |
| #1210 / #1214 | Normal | O | 4 · RC ×3, OK | Added missing applied credits and assumptions required by #1210. Stopped showing a gross bill as final while the net bill was unknown. |
| #1153 / #1164 | Complex | A | 4 · RC ×4, OK | Cleared a departing spouse’s California renter answer when the adults changed. |
| #1203 / #1215 | Normal | N | 4 · RC ×3, OK | A 2.5 s search missed cases. Unfinished Oregon subtotals now keep Eugene payroll tax and disclose pending Portland tax. |
| #1218 / #1223 | Normal | O | 3 · RC ×2, OK | Removed an extra restore step that overwrote a newer Canadian save. |
| #1227 / #1229 | Normal | A | 3 · RC ×2, OK | Disclosed assumptions that changed the retired homeowner’s result. |
| #1230 / #1231 | unknown | A | 4 · RC ×3, OK | Limited automatic claims to the filer’s own children and restored a complete total for a household with another dependent. |

Tokens are the reported Codex totals for coding, fixes and reviews. Unknowns indicate missing evidence.
For #1164 the [hold](https://github.com/yuorme/tax-visualizer/pull/1164#issuecomment-8039436694) lasted from
December 24 at 16:26:40 UTC until #1206 merged on December 25 at 15:31:09 UTC.

| PR | Tokens | Post-merge defects | Time lost | Final CI through `check` |
| --- | ---: | --- | --- | ---: |
| #1200 | unknown | unknown | unknown | [9m55s](https://github.com/yuorme/tax-visualizer/actions/runs/51734823576) |
| #1205 | unknown | unknown | unknown | [13m40s](https://github.com/yuorme/tax-visualizer/actions/runs/51741371020) |
| #1209 | unknown | unknown | unknown | [14m54s](https://github.com/yuorme/tax-visualizer/actions/runs/51748671764) |
| #1206 | unknown | unknown | unknown | [15m12s](https://github.com/yuorme/tax-visualizer/actions/runs/51805566223) |
| #1214 | unknown | unknown | unknown | [17m00s](https://github.com/yuorme/tax-visualizer/actions/runs/51814724215) |
| #1164 | unknown | unknown | 23h04m29s on hold | [14m31s](https://github.com/yuorme/tax-visualizer/actions/runs/51819781845) |
| #1215 | unknown | unknown | unknown | [13m57s](https://github.com/yuorme/tax-visualizer/actions/runs/51837804067) |
| #1223 | unknown | unknown | unknown | [13m40s](https://github.com/yuorme/tax-visualizer/actions/runs/51853342029) |
| #1229 | 1.17M | unknown | unknown | [12m50s](https://github.com/yuorme/tax-visualizer/actions/runs/51872780005) |
| #1231 | 1.20M | unknown | unknown | [12m16s](https://github.com/yuorme/tax-visualizer/actions/runs/51875871532) |

From first job start through required `check` completion on the ten final heads, CI ranged from 9m55s (#1200)
to 17m00s (#1214). The median of 13m48.5s was up 1m54.5s from [part 7](milestone-12-part-7.md) and above the
ten-minute cap (#946). The slowest job by median was `e2e-features-1` at 11m16.5s.

## What changed for a visitor

| Launch comparisons without a total, of 1,500 outside DC | Count |
| --- | --- |
| Before #1229 | 447 |
| After #1229 | 256 |
| #1233, still open at cutoff | 0 |

Earlier, #1164 took the count from 541 to 463 of 1,530 including DC.

A retired couple with a $30,000 pension and a California home went from 2 totals to 47. A couple earning $100,000
with children aged 4 and 8 had been shown $4,400 too much tax in Texas and $5,382 too much in California (#1230).
The compressed download for a Canadian visit fell from 2.41 MB to 0.47 MB.

## What we learned

- **Try ordinary households on the page.** A prototype screenshot exposed the missing child credits.
  Each prototype review also found faults on the other page, including two households’ totals shown together.
- **Disclose assumptions where the calculator uses them.** #1229 copied the conditions into separate notes
  and missed a case in each round.
- **Test partial answers.** On #1233 the [first generator](https://github.com/yuorme/tax-visualizer/blob/a934970d22aa35a6cbd79fc01c6155f7819fcac5/tests/us/p1227/ordinary.ts)
  included joint benefits but missed the nontaxable-only split on one spouse and care. Its
  [30,050 comparisons](https://github.com/yuorme/tax-visualizer/pull/1233#issuecomment-8082635498) all had totals.
  [After cutoff at 02:53:54 UTC](https://github.com/yuorme/tax-visualizer/pull/1233#issuecomment-8082906353)
  on December 26, a reviewer reported 50 benefit and 15 care failures in 15,000 comparisons.

## Proposed process changes

This PR includes all three changes. At the next retro, evaluate each separately.

1. **Read instructions in stages.** The two root files fell from 15,124 to 10,749 characters. Compare characters
   required through first dispatch for the same task against `5008fd5b`, including the required role sections.
   Revert staging if that count does not fall or if even one required check or handoff is missed.
2. **Sweep all 50 states for US assumptions.** The [coder](../agents/coder.md#before-review) varies ordinary
   inputs and reports exceptions alongside independent tests. Track failures like the 65 above that existing
   tests miss. Drop the extra sweep if it runs and finds zero additional failures.
3. **Keep blind verdicts and reserve tags for experiments.** On #1233 the
   [first reviewer](https://github.com/yuorme/tax-visualizer/pull/1233#issuecomment-8081681773) and the
   [second reviewer](https://github.com/yuorme/tax-visualizer/pull/1233#issuecomment-8081686244) both found gaps.
   For each routine pair, reconstruct the reviewed head, both verdicts and the decision from the PR and job log.
   Restore tagging if even one decision cannot be reconstructed. After narrowing #1231,
   [Mississippi still failed](https://github.com/yuorme/tax-visualizer/pull/1231#issuecomment-8080946547),
   so tax logic fixes need fresh review. The [final fix exception](../agents/merge.md#merge-queue) covers
   only exact replays on an unchanged head and tests-only changes that weaken nothing, as in
   [#1229’s test check](https://github.com/yuorme/tax-visualizer/pull/1229#issuecomment-8080472369).

## Open at the end

- #1233 awaited a second review after the first pair’s fixes.
- #1211, the new page, on branch `us/1211-new-page`.
- Deferred until after launch were #1192, #1198, #1201, #1213, #1217, #1219, #1222, #1232 and the parked PRs
  #1197, #1204, #1216 and #1220.

Written by the orchestrator (`claude-opus-5-6`). Review corrections by Codex (`gpt-6.3-astra`, high).
