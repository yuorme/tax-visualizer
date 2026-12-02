# Milestone 6 retro: Correctness and polish

20 issues, November 29 to December 2, 2026, run by one Claude Opus orchestrator session. Codex tokens are each
session's `tokens used`, including cached input; resumed sessions are split per round. Claude tokens are the subagent
totals the harness reported. Figures come from the dispatch log kept during the milestone; "n/r" means the run was
stopped before its total was reported.

## How the work ran

- **Repo tiers at the start:** Codex coded and Codex Astra reviewed most work; Claude Sonnet reviewed Simple work.
- **Usage switch, November 30 to December 1:** at the user's request Claude Opus `medium` coded and Astra `high`
  reviewed while Claude usage allowed. Six issues started on Opus and were handed to Codex mid-flight: #87, #89,
  #185, #186, #213 and #361.
- **From December 1:** coding went back to Codex for every tier (PR #375); Claude reviews Simple and Complex work.
- **#343** ran as five parallel Codex Sol collectors, one per region, after #387 cut `year-diff` noise first.

## Per issue

| Issue (PR) | Coder: model, effort | Coder tokens | Reviewer | Review tokens | Rounds |
| --- | --- | ---: | --- | ---: | ---: |
| #77 (#341) | Sol `xhigh` | 0.55M | Astra `high` | 0.23M | 2 |
| #207 (#342) | Sol `xhigh` | 0.16M | Astra `high` | 0.06M | 1 |
| #85 (#344) | Sol `high` | 0.13M | Sonnet, then Astra `high` | 0.15M | 1 |
| #200 (#345) | Sol `high` | 0.12M | Sonnet `high` | 0.08M | 1 |
| #209 (#346) | Sol `xhigh` | 0.19M | Astra `high` | 0.08M | 1 |
| #89 (#351) | Opus `medium` → Astra `medium` | 0.15M+ | Astra `high` | 0.06M | 1 |
| #185 (#349) | Opus `medium` → Astra `high` | 0.09M+ | Sol `high` | 0.23M | 2 |
| #213 (#352) | Opus `medium` → Astra `high` | 0.18M+ | Astra `high` | 0.20M | 2 |
| #186 (#350) | Opus `medium` → Astra `high` | 0.07M+ | Sol `high` | 0.18M | 2 |
| #270 (#356) | Astra `high`, then Opus `medium` | 0.17M | Astra `high` | 0.14M | 2 |
| #176 (#363) | Opus `medium` | 0.11M | Astra `high` | 0.13M | 2 |
| #353 (#371) | Opus `medium` | 0.08M | Sol `high` | 0.12M | 1 |
| #361 (#373) | Opus `medium` → Sol `xhigh` | 0.30M | Astra `high` | 0.08M+ | 2 |
| #87 (#368) | Opus `medium` → Astra `high` → Sol `xhigh` | 0.95M+ | Astra `high` | 0.55M | 5 |
| #372 (#382) | Sol `xhigh` | 0.33M | Astra `high` | 0.16M | 2 |
| #387 (#388) | Sol `xhigh` | 0.20M | Astra `high` | 0.20M | 3 |
| #343 (#399) | 5 × Sol `xhigh` | 1.93M | Astra `high` | 0.19M | 2 |
| #354, #357, #359 | Sol `medium` (one Opus round) | 0.39M | Sonnet / Astra `medium` | 0.13M | 1–3 |

What the extra rounds fixed:
- **#87, 5 rounds.** Round 1 found Moncton's missing provincial assessment tax. Round 2 marked Moncton derived and
  asked for decimal-safe rate rounding. Rounds 3 and 4 were about how a rate like 1.2345% or a saved 1.005% displays
  at three decimals.
- **#387, 3 rounds.** The first rules skipped four dollar increments named "rounding" and "divisor". Suffix matching
  would also skip future monetary keys. One Quebec age was missed.
- **#343, 2 rounds.** Two weakly cited exemptions, two wrong GIS citations, and a test worksheet still applying the
  repealed PEI credit.
- **Other 2-round PRs:** mostly test strength (mutations that survived) and wording.

## Defects

- **After merge, from this milestone:** none so far.
- **Older data defects found by this milestone's audits:**
  - Moncton 2019–2026 was missing NB's $0.0194 assessment tax (#87, #372).
  - PEI's young-child credit was still applied in 2026 after its repeal, up to $114 per child (#343).
  - 13 reference-city rates were wrong in 2025 and 2026, e.g. Halifax 0.61% instead of 1.115% (#87).
- **Merged before review:** the user merged #344, #345 and #346 before #344's review finished. Astra approved it
  afterwards.
- **Flaky e2e:** one CI-only `openHome` timeout in property-relief on #350, which passed on rerun.

## Time lost

- **Mid-issue handoffs:** six issues changed model mid-flight, and each new agent re-read the issue and PR. The #87
  Opus agent hit Claude's 5-hour limit after committing round 3 but before pushing. The orchestrator found the
  commits after the reset and pushed them.
- **Codex sandbox stops:** three Codex sessions stopped on Chromium's `Permission denied (1100)` instead of
  requesting escalation. One stopped on an unrelated `ls` denial. Each waited for a resume.
- **Brief gaps:** #77 and #87 needed files outside their owned list. #77's flag count was about ten times the issue's
  estimate (776 against 77), so it was narrowed and #343 was split out.
- **Up-to-date rule:** #373 fell behind `main` twice after a green 25-minute run (#375 and #377 merged in between).
- **CI:** the required `check` run for non-docs PRs had a median of **18m29s** (slowest 25m18s, #350) across 12 PRs
  before PR #377's sharding. Across the 5 PRs after it, the median was **5m13s** (slowest 7m03s, #373). The longest
  job was `node-tests`, with a median of 4m51s before it was split into shards on #399. Milestone 7 reported
  19–26 minutes per run.

## Proposed process changes

1. **Escalate sandbox denials; never stop on one.** There were 4 stops, 3 of them on Chromium. Every brief had to
   repeat "request escalation for the browser step". The Codex tool note in AGENTS.md now names the browser and says
   a sandbox denial is never a reason to stop, so briefs can drop the sentence. One clause, no new line.
2. **Hand off only at a pushed round boundary.** 6 issues were handed off mid-flight, and #87 used 3 coder models
   over 9 coder runs. In one handoff, finished commits were left unpushed at the cutoff. The usage-limit bullet in
   `docs/agents/orchestrator.md` now says to let the running round finish and push before handing off. Merged into
   that bullet.
3. **Precision findings are minor.** #87 spent rounds 3–4 (about 0.27M tokens) on how a rate like 1.2345% displays
   at the third decimal. The project aims for solid estimates, not cent accuracy. `docs/agents/reviewer.md` step 7
   now says display rounding past the shown precision and differences under $1 are minor unless they change a
   comparison's order. One sentence merged into step 7.
