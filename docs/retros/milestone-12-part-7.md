# Milestone 12 retro, part 7 · December 24, 2026

**Twelve counted merges. Four states' local wage taxes are now worked out for each household, and page rework step 1
is live.** The main lesson is that checks which reused the code's own shortcuts passed wrong amounts.

The window starts after part 6 (December 24, 03:54 UTC) and ends at retro start, December 25 at 00:34 UTC. It
excludes the Markdown-only #1163, #1122 and #1194. Session end triggered this retro.

## Dispatch and approval

A = `gpt-6.3-astra`, O = `claude-opus-5-6`, N = `gemini-4-neon`. M/H = medium/high. RC = request changes, OK = approve.
Reviews are the verdicts posted on each PR, in order, and include short checks of a fix. The coder column comes from
the PR bodies. Tokens, time lost and post-merge defects per PR are unknown unless noted.

| Issue / merged PR | Coder | Reviews | What the extra rounds fixed |
| --- | --- | --- | --- |
| #1154 / #1158 | O M | A H RC, A H RC, A M OK | See part 6 |
| #1155 / #1160 | A H | A H RC, A H RC, A M OK | A missing New York City household credit ($21.46) and a dropped school-credit case ($25.76), then a filed-return case worth $486.69 |
| #1151 / #1161 | A H | A H RC, O H RC, A H RC, A H RC, A H OK | Stale expectations, then three Arkansas care cases ($25.80, $25.04, $22). Arkansas was split out |
| #1170 / #1171 | A H | A H RC, A M OK | The saved spouse age already identified the claimant |
| #1157 / #1168 | O H | A H RC, O H OK, A H RC, A H RC, A M OK | An $87 Oregon error, then page wording. Oregon was split out |
| #1173 / #1185 | N H | A H RC, A H RC, A M OK, A M OK | A joint return was taken as proof of remarriage, and a rounding step was not disclosed |
| #789, #1162 / #1175 | A H | A H RC ×4, then the owner's exception | Four versions of the blank-answer rule. One $16.14 case remains (#1192) |
| #1181 / #1186 | A H | A H RC ×4, A M OK | Combined blanks ($15.96), a false statement, a stale test and a conflict with #1175 |
| #1182 / #1188 | N H, A H | A H RC ×2, A H OK, A M OK | Missing employee limits, an outdated Warsaw rate and six county charges $177.54 too high |
| #1172 / #1187 | N H | A H RC, A H OK, A M OK | Two doubled tolerances and a widened acceptance check were undone |
| #1165 / #1169 | O H | A H RC, O H RC, A H RC, A H RC, A H OK | Clear removed the wrong row ($478), a typed number joined the old one, then more click sequences |
| #1180 / #1191 | O H | A H RC ×4, A H OK | A Schedule A payment that changed annual tax by $75.67, hidden blanks and stale counts |

The 48 verdicts give a median of 4 per PR, against a US limit of two full rounds plus fix checks.

## What happened

- **Four states shared one flaw.** New York, Maryland, Kentucky and Oregon turned local wage taxes into one
  percentage measured at $75,000. Launch cases passed because their hand worksheets repeated the shortcut. #812
  (Michigan) and #961 (Pennsylvania) had fixed the same flaw one state at a time. The existing rule to search every
  state after a second case was not applied then.
- **A mechanical sweep beat reading.** Oregon's gap surfaced during #1157, and an audit then found the other three.
  The test for #1193 then found Colorado (#1202, $26 at $300,000) and two more Oregon city taxes (#1203, $83 at $1
  million), which the audit had missed.
- **Checks borrowed from the code they checked.** On #1168 one reviewer's script took Oregon taxable income from the
  engine and approved past an $87 error. On #1197 the random test and the store shared an omission: 19 of 21
  reviewer mutations survived, leaving out two controls. Review separately found a stale answer worth $2,890. The
  page doesn't use that PR yet.
- **Blank answers took the most rounds.** #1175 needed four versions. The orchestrator put a similar rule in #1186's
  fix brief, and review rejected it on a $12.96 case. Budget one design and one review, then take the trade-off to
  the owner.
- **Paired reviews on page work found different problems.** Neither blocker on #1169 was found by both reviewers.
  The coder's 5,000 random edits missed both, because they never dragged the mouse across text or clicked a control
  that moved.
- **Reproducing first saved work.** Coders stopped on New Jersey and Oregon before writing code, because the real
  effect differed from the issue.
- **Too many jobs slowed everything.** Seven agents reached a load of 64 on ten cores. With five agents and one
  heavy process each, load was 5 to 8.
- **The orchestrator missed its own stop rule.** After the fourth compaction it started one fix round and restarted
  two jobs before winding down.

## Open at the end

Selected work; #1164 (waits for page step 2) and #1179 (DC, waits for step 20) are also open.

#1197 (page step 9, being fixed), #1200 (New Jersey renters, second review), #1204 (test speed-up, changes requested),
#1205 (flat-share test, changes requested) and #1206 (page step 2, first of two reviews asked for changes). Live errors
filed: #1201 (old bill amounts, Pennsylvania $1,200), #1202 and #1203.

## Required CI

Across the 12 final heads, median time from first job start through `check` was 11m54s, down from part 6's 16m01s but
above the ten-minute cap. The slowest was #1158 at 24m24s, the only run more than 25% above part 6's median. The
slowest job by median was `e2e-features-1` at 7m47s, and its 13m03s on #1187 was the longest single job.

The trial in #1204 cut Node jobs from 73.0 to 36.4 runner minutes. Total time did not improve, because browser jobs
now finish last. #946 tracks that next step.

## Process changes

1. Coders derive worksheets, check scripts and random-test models from the law, the page or the plan, never from the
   code being checked. Four states and #1197's 19 surviving mutations support this. #1168's $87 is the same mistake
   by a reviewer.
2. Check for conflicts with the PR's base before starting a review. #1175 merged before #1186's fourth review, which
   asked for changes for the conflict and one stale test. The check would have caught the conflict, not the test.

The owner already approved a third rule during the window: test every household that could truthfully give the same
answer (#1194).
