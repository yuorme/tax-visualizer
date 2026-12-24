# Milestone 12 retro, part 6 · December 23, 2026

**Eighteen counted merges, and 50 of 51 jurisdictions published, up from 47.** Oregon (#1125), Wisconsin (#1130) and
Ohio (#1148) were added. DC waits for a form question. The day's most useful work was a late check of ordinary
households: it showed that "published" didn't mean usable. This retro proposes three rule changes.

The window starts after #1118 and ends at retro start, December 24 at 03:54 UTC. Count both #1138 and #1139
despite their shared merge commit `43c763f3`. #1158 merged at 04:14:10 UTC and belongs to part 7.

## Dispatch and approval

A = `gpt-6.3-astra`, O = `claude-opus-5-6`, N = `gemini-4-neon`. L/M/H/X = low/medium/high/xhigh.
Each comma separates rounds in the review column. A plus joins paired reviewers. *Ruling* means the orchestrator
approved after the last review. A dash means no fix. ? means unknown, including unrecorded time lost.

The PR bodies and verdicts give the work and reviews. Local session 41e29509's handoff and retro draft supply
dispatches, interruptions and estimates. The local `quota-router jobs --json` entries lack PR IDs and token totals.
The seven Neon jobs in the window were all Simple. Other classes appear only where explicitly recorded.
Post-merge defects are unknown unless noted. Token figures below are partial local counts (k ≈ thousand).
The original retro's CLI and harness totals are unverified and may span jobs. For #1148 the original 154k
Opus attribution is unknown and excluded.

| Issue / merged PR | Class | Coder | Reviews | Fixes in order | Tokens by model | Time lost |
| --- | --- | --- | --- | --- | --- | --- |
| #794 / #1124 | ? | O H | A H + O H, A M + O M | O M corrected WI maximum from $398 to $436 | ? | ~2h15 quota pause |
| #906 / #1125 | Complex | O H | A H + O H, A H + O H, A M | O H and A H corrected launch evidence and defaulted hours, A M corrected manifest | ? | Same ~2h15 pause |
| #1113 / #1127 | Complex | A X | A H + O H, A H | A H fixed ME spouse repayment and link handling after #1120 split | A 760,141 | ? |
| #928 / #1128 | Normal engine | O H, A H | A H + O H, A H, A H + O H, *ruling* | A H rent gaps, A X joint range rebuild after $45 error, A H assistance default. DC withheld | A 339,239 / O 268k | ? |
| #664 / #1129 | Complex | O X, A H | A H + O H, A H, A M | A H fixed zero-range withholding, A M reverted $35 filed medical regression | A 252,016 | Ownership delay ? |
| #794 / #1130 | ? | A H | A H + O H, A H, A H, A H, A M | A H Schedule I and clearing, O H AMT exemption, A H rounding and range, A M digest | A 670,402 / O 369k | ? |
| #776, #1104 / #1131 | Simple | N M | A M | — | N ~186k / A ~40k | ? |
| #918 / #1132 | ? | O H | A H, A H | O M strengthened Ohio comparisons and citations, A M refreshed evidence pins | ? | Cancelled CI, duration ? |
| #967, #973 / #1133 | Simple | N M | A M | — | N ~364k | ? |
| #971, #962 / #1138 | Simple | N M | A M, A M | N M labelled the missing Roth result as a known defect | N ~237k | ? |
| #1113 / #1139 | Simple | N M | A M | — | ? | ? |
| #989 / #1142 | ? | O M | A H, A H, A M, *ruling* | A H withheld uncertain returns, A M separated workers' pay, A L added tests | ? | ? |
| #1141 / #1143 | ? | A H | A H, A H | A H combined two unknowns ($16) and removed a gap after #1129 left a base $35 error | ? | ? |
| #1140 / #1146 | ? | O M | A H, A H, *ruling* | A H fixed LA reimbursement checks. Deferred $12 and $14 gaps | ? | ? |
| #918 / #1148 | ? | A M | A H, A M | A M added the shared refund comparison | A 272,186 | Waited for WI, duration ? |
| #935, #936, #939 / #1150 | Simple | N M | A M, *ruling* | A M corrected UT and MT citations | A 60,505 | Pin delay ? |
| #664 / #1156 | Normal engine | O M | A H, A M | A M fixed disclosure and tests for Ohio's default | A 245,215 / O 248,902 | ? |
| #1153 / #1159 | Normal engine | A M | A M | — | A 183,394 | ? |

| Issue / open PR | Class | Coder | Reviews | Fixes and status at cutoff | Tokens by model | Time lost |
| --- | --- | --- | --- | --- | --- | --- |
| #732 / #1149 | Data | A M | A H | Parked pending NH ratios | A 337,012 | ? |
| #1154 / #1158 | Normal engine | O M | A H, A H, A M | A H corrected forgiveness, A M corrected funding range. Approved | A 540,139 / O 283,129 | ? |
| #1155 / #1160 | Normal engine | A H | A H, A H, A M | A H corrected NYC credit and combined range, A M fixed filed path. Approved 03:52:57 UTC | A 819,860 | ? |
| #1151 / #1161 | Complex | A H | A H + O H | A H fixing stale checks | A 959,099 / O 293,406 | ? |

## What happened

- **Ordinary households got no total.** [#1153](https://github.com/yuorme/tax-visualizer/issues/1153) recorded
  37 of 204 across 12 states at `5cb4210e`. A wider sweep excluding Ohio found 159 of 600 in 27 states.
  The 30 launch profiles supplied answers visitors could leave blank. Iowa and Utah lacked controls for theirs.
- **Two local sweeps covered 12 states.** The household count (previously reported as about 3,900) is unverified.
  They found state payments netted against refundable credits (#1151, later traced to 27 states, up to about
  $980 sampled), missing NYC retiree tax (#1155), Pennsylvania care benefits (#1154) and a NJ exemption (#1152).
- **Pennsylvania's reported $234 became $26 under the 2023 law.** Review of #1158 separately found $1,088.54
  too little tax, including $982 forgiveness and a $106.54 Philadelphia refund.
- **Hidden inputs drove repeat work.** For #989 the two trials (#1135 and #1137) preceded #1142's statute-based
  rebuild (`26a415fc`) and its replacement of estimates with withholding (`a2ede94f`). The dependent flag
  also affected #1144. Filed-line probes still caught a possible $1,576 missed refund on #1146 for #1140.
- **Removing gaps exposed errors.** #1128 round one called the zero-spread gap blocking. The fix introduced a
  $45 error. An optional change on #1129 added $35. A $1,576 example put #1126 on hold. Its closure cited
  80 newly completed returns wrong by more than $15, up to $1,350.
- **New Hampshire was parked.** The analysis had already found no source bounding 2026 town ratios within $15.
- **Local quota estimates.** The handoff records a pause from about 00:50 to 03:05 PST, a cutoff during #1126 review
  at 12:26 until the 13:00 reset, and 99% usage at 15:54 before the 18:00 reset. The local draft estimates
  that two jobs resending context 16 times used about 30% of that window. That attribution is unverified.

## Required CI

Across the 18 final heads, median time from first job start through `check` was 16m01s, up 4m11s from part 5's
11m50s. The slowest job by median was `node-tests-2` at 7m29s. Queueing stretched #1133 to 51m50s. The longest
individual job was `e2e-features-8` on #1150 at 9m56s. With serial merges, #1130 took 10m18s and #1148 took
11m05s. #946 tracks the delays.

## Process changes

1. Until #640, apply [US-only reachability](../agents/us-engine.md#pre-launch-us-until-640) only to incorrect
   results and gaps. Track hidden cases once before exposure. Keep filed probes and all evidence, source, test
   and script requirements. #989 took four versions, but #1140 shows why probes matter.
2. Replace step 7's suppressed-result rule for those PRs. At a combined spread of at most $15, assume and disclose
   the common case for launch profiles and the four households in rule 3. Elsewhere an existing linked gap may
   remain. Limit US-only fix rounds to blockers given the $45 and $35 regressions.
3. Before publication, run [the four #1153 households](../agents/us-engine.md#editor-inputs) with optional
   answers blank. The baseline missed 37 totals in 204 runs.
