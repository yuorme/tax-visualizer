# Milestone 12 retro, part 10 · December 27, 2026

**Eleven counted merges.** The last launch fixes are live and every test audit is done. Three PRs took
15 of the 31 review rounds. Two of them guessed a fact that the page doesn't know.

Session end triggered this retro. It covers merges after [part 9](milestone-12-part-9.md) up to #1265 at
23:39 UTC on December 27. Markdown-only #1256 is excluded.

## Dispatch and approval

Every job ran on Codex `gpt-6.3-astra`. Effort is high unless marked M (medium). RC means request changes,
OK means approval. A blind pair gives two verdicts in one round. Tokens are the known counts of this session's
job logs for coding, fixes and reviews.

| Issue / PR | Class | Rounds and outcome | Known tokens | What changed during review |
| --- | --- | --- | ---: | --- |
| #1258 / #1260 | Normal | 6 · RC ×6, OK | 2,747,396 | Counted every qualifying child. An assumed Oregon custody release failed three times and was removed. |
| #1259 / #1261 | Normal | 5 · RC ×5, OK | 2,940,004 | Made a blank equal the displayed bill. The New Jersey taxable share failed three times and was removed. |
| #1219 / #1264 | Normal | 4 · RC ×3, OK M | 2,514,214 | Named facts without a control, then paid leave, heating and per-child answers. |
| #1184 / #1265 | Normal | 4 · RC ×3, OK M | 1,607,574 | Limited the county grant to federal eligibility, named it beside the total, restored an evidence digest. |
| #1062, #1063, #1066 / #1263 | Normal | 2 · RC, OK | 436,355 | Corrected Manitoba's cutoff for fractional cents. Kept Nunavut's paid $300 on the owner's ruling. |
| #946 / #1262 | Normal | 2 · RC, OK | 399,409 | Restored two browser waits that had become weaker. |
| #946 / #1267 | Normal | 3 · RC ×2, OK M | 529,137 | Gave every case its own data after changes leaked between cases in Hawaii, then Kansas. |
| #946 / #1269 | Normal | 2 · RC, OK M | 353,097 | The same leak in nine files. |
| #946 / #1270 | Normal | 1 · OK | 261,609 | None. Skipped 150,280 exact repeats with the owner's approval. |
| #946 / #1271 | Normal | 1 · OK | 241,836 | None. |
| #946 / #1272 | Simple, M | 1 · OK | 103,484 | None. |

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

Runner time fell from 168 minutes on #1260 to 111 on #1261. Then #1264's new completeness tests added one
Node job of 14 to 17 minutes (#1278). No review compared it with the ten-minute cap.

## Test audits

The owner asked for four audits, US and Canada, engine and page. They found little bloat. The waste was the same
tax year loaded again and again. One local set of 2,977 tests fell from 509.9 to 134.2 seconds in #1267's first
version, before each case got its own copy. The only checks removed were exact repeats.

## What changed for a visitor

- A family with children aged 4 and 9 and $10,000 of care for one of them now sees $26,239 in California, down $1,050.
  Checked on the live page.
- A senior's blank property tax bill gives the same total as typing the amount shown, within $0.50.
- Every total lists the answers it assumed. The longest tested list has 60 entries.

## What we learned

- An inferred fact that fails once fails again. Oregon and New Jersey each cost three more rounds of fixes before
  the estimate was taken out. The replacement, the usual answer with a note, passed at once.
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

1. **Resolve assumed answers once, and drop a guess that fails.** #1260 and #1261 took 11 rounds and 5.7 million
   tokens. Write each assumed answer into the household as if typed, before any calculation. After the first
   ordinary household that an inferred fact gets wrong, use the disclosed usual answer. In the
   [coder guide](../agents/coder.md). Count rounds spent on inferred facts at the next retro.
2. **No exact repeats, no shared test data.** The owner calls repeats "the exact type of issue we should avoid".
   Leaks between cases caused all three RC rounds on #1267 and #1269. In the [coder guide](../agents/coder.md).
   Count repeats and leaks found in review.
3. **Reviewers report the slowest CI job.** #1264 merged with a 16m35s job after four reviews. In the
   [reviewer guide](../agents/reviewer.md). Count merges with an unreported job above the cap.

## Open at the end

- The launch decision (#640, #1257) is with the owner.
- #1275 and #1278 are in progress.
- Known gaps are #1113, #1266, #1273, #1276 and #1277.

Written by Claude Code (`claude-opus-5-6`, Simple).
