# Milestone 12 retro, part 10 · December 27, 2026

**Eleven counted merges.** The last launch fixes are live and every test audit is done. Three PRs took
14 of the 30 review rounds. Two of them guessed a fact that the page doesn't know.

Session end triggered this retro. It covers merges after [part 9](milestone-12-part-9.md) up to #1265 at
23:39 UTC on December 27. Markdown-only #1256 is excluded.

## Dispatch and approval

Every job ran on Codex `gpt-6.3-astra`. Effort is high unless marked M (medium). RC means request changes,
OK means approval. A blind pair gives two verdicts in one round. Tokens are the known counts of this session's
job logs for coding, fixes and reviews.

| Issue / PR | Class | Rounds and outcome | Known tokens | What changed during review |
| --- | --- | --- | ---: | --- |
| #1258 / #1260 | Normal | 5 · RC ×5, OK | 2,747,396 | Removed the inferred Oregon custody release. |
| #1259 / #1261 | Normal | 5 · RC ×5, OK | 2,940,004 | Dropped the New Jersey taxable share estimate. |
| #1219 / #1264 | Normal | 4 · RC ×3, OK M | 2,514,214 | Named assumptions without a control. |
| #1184 / #1265 | Normal | 4 · RC ×3, OK M | 1,607,574 | Limited the county grant to federal eligibility. |
| #1062, #1063, #1066 / #1263 | Normal | 2 · RC, OK | 436,355 | Fixed Manitoba's fractional-cent cutoff. |
| #946 / #1262 | Normal | 2 · RC, OK M | 399,409 | Restored two browser waits. |
| #946 / #1267 | Normal | 3 · RC, RC M, OK M | 529,137 | Isolated Hawaii and Kansas test data. |
| #946 / #1269 | Normal | 2 · RC, OK M | 353,097 | Fixed the same leak in nine files. |
| #946 / #1270 | Normal | 1 · OK | 261,609 | None. Skipped 150,280 exact repeats with the owner's approval. |
| #946 / #1271 | Normal | 1 · OK | 241,836 | None. |
| #946 / #1272 | Simple, M | 1 · OK | 103,484 | None. |

Medium effort also applied to coding and fixes on #1263, both fixes on #1267 and the final fixes on #1264
and #1265.

The 72 jobs used 12,134,115 known tokens. The four test audits used 715,243 more.

## CI

| PR | Final CI through `check` | Longest job |
| --- | ---: | ---: |
| #1260 | [31m04s](https://github.com/yuorme/tax-visualizer/actions/runs/52127711506) | F5 13m27s |
| #1262 | [19m59s](https://github.com/yuorme/tax-visualizer/actions/runs/52133465930) | F4 10m39s |
| #1263 | [28m04s](https://github.com/yuorme/tax-visualizer/actions/runs/52136238437) | F3 10m45s |
| #1269 | [12m43s](https://github.com/yuorme/tax-visualizer/actions/runs/52141319741) | F5 10m09s |
| #1267 | [17m28s](https://github.com/yuorme/tax-visualizer/actions/runs/52145185272) | responsive 9m59s |
| #1270 | [18m18s](https://github.com/yuorme/tax-visualizer/actions/runs/52147558366) | desktop 11m21s |
| #1271 | [13m53s](https://github.com/yuorme/tax-visualizer/actions/runs/52150549363) | desktop 10m57s |
| #1272 | [11m26s](https://github.com/yuorme/tax-visualizer/actions/runs/52154419454) | responsive 10m12s |
| #1261 | [11m02s](https://github.com/yuorme/tax-visualizer/actions/runs/52160878513) | F2 9m40s |
| #1264 | [17m02s](https://github.com/yuorme/tax-visualizer/actions/runs/52180307051) | node-tests-6 16m35s |
| #1265 | [15m45s](https://github.com/yuorme/tax-visualizer/actions/runs/52187364968) | node-tests-4 15m14s |

F means `e2e-features-`. Times use the final green head, first job start through required `check`.

| Median | Part 9, 18 runs | Part 10, 11 runs | Change |
| --- | ---: | ---: | ---: |
| Through `check` | 21m33.5s | 17m02s | −4m31.5s |
| Longest job per run | 12m32s | 10m45s | −1m47s |
| From scope finishing to the last parallel job starting | 9m33s | 2m47s | −6m46s |

F4 was the slowest recurring job by median at 9m33s across all 11 runs. Retired F7 took 13m03s in its only run.
Runner time fell from 168.07 minutes on #1260 to 111.62 on #1261. On #1264, no review flagged the
16m35s Node job. An older New Jersey test there tries assumed answers in every order, and #1264 gave it more
answers (#1278).

## Test audits

The owner asked for four audits, US and Canada, engine and page. They found little bloat. The waste was the same
tax year loaded again and again. One local set of 2,977 tests fell from 509.9 to 134.2 seconds in #1267's first
version, before each case got its own copy. The only checks removed were exact repeats.

## What changed for a visitor

- A family with children aged 4 and 9 and $10,000 of care for one of them now sees $26,239 in California, down $1,050.
  Checked on the live page.
- In #1261's sample, typing the displayed property bill changed totals by at most $0.50. In #1277, the same
  edit moved tax by $5.59 for a North Carolina homeowner aged 39.
- In #1264's sample, each total listed its assumed answers. The longest list had 60 entries.

## What we learned

- Both PRs dropped a faulty inference. New Jersey disclosed a $0 taxable share (#1273). For the affected
  Oregon households, the page showed no total and had no question to resolve it (#1266).
- Sweeps test cases, not the property. 32,657 matching home values missed two New Jersey mismatches.
- A completeness proof that edits only the boxes on the page can't find a fact without a box. #1264's first
  round missed facts worth $133 to $1,536.
- A brief must not trade correctness for speed. The #1267 fix brief let slow files keep shared data, and one leaked.

## Verdict on part 9's changes

1. **Keep sending CI failures with findings.** #1261's failing digest test and #1275's Texas tooltip went out with
   the review findings. No failure visible at dispatch was left out.
2. **Revise the rule on blanks.** Two readings were corrected later, the orchestrator's first design for #1261 and
   the New Jersey share. Change 1 below adds how to build it.
3. **Keep trying the form in round one.** On #1275 the reviewer typed the shown $59.90 and tax rose from $2,862 to
   $18,592. The author's replays had passed.

## Proposed process changes

1. **Resolve US assumptions once.** #1260 and #1261 took 10 rounds and 5.7 million tokens. The
   [coder guide](../agents/coder.md) keeps raw entries separate and drops an inference after one ordinary
   counterexample. Count rounds spent on inferred facts at the next retro.
2. **Avoid accidental repeats and isolate mutable data.** #1270 removed 150,280 repeats. Leaks caused all
   three RC rounds on #1267 and #1269. Track both in review under the [coder guide](../agents/coder.md).
3. **Report the slowest CI job.** Four reviews missed #1264's 16m35s job. The
   [reviewer guide](../agents/reviewer.md) requires comparable runs before blaming a PR's tests.
   Count merges with unreported jobs over eight minutes.

## Open at the end

- The launch decision (#640, #1257) is with the owner.
- #1276, #1278 and #1266 are in progress.
- Known gaps are #1113, #1273 and #1277.

Written by Claude Code (`claude-opus-5-6`, Simple).
