# Milestone 10 retro: US foundations and data

Milestone 10 covers the US plan (#407) and its first phase: the pilot (#410), the Canadian adapter (#411), the US
data contract (#412), the derivation scripts (#413) and 2026 data collection (#414–#421). The work ran
December 2, 2026, overnight, with one Claude Opus orchestrator session. On the user's request the 28-issue US plan
was split into this milestone, 11 · US engine (#422–#429, #434) and 12 · US views (#430–#433, #435–#437), and this
retro was written at the end of data collection. The eight data issues stay open: by the plan, their combined data
pull request follows the integration issue (#429).

Codex tokens are each session's `tokens used`, including cached input; a resumed session reports a running total,
so each figure below is the session's final total plus any fresh sessions on the same issue. Claude figures are the
harness's subagent totals. Everything comes from the dispatch log.

## How the work ran

- **Plan (#407).** Codex Astra wrote `docs/us-scoping.md`; the user then made eight decisions in conversation (DC
  in scope, 2026 only, user-entered local rates, Tax Foundation sales default with an Advanced override, six Basic
  defaults from public sources, region names, California–province pair first, no preset households). Each became a
  revision round, so the plan took 9 Codex rounds and 6 review verdicts.
- **Foundations.** #410, #411, #412 and #413 each merged after 2–3 review rounds. CI stayed fast (below).
- **Data.** Four regional collectors and the federal collector ran in parallel at the 5-session cap; the Midwest,
  Ohio and Pennsylvania collectors followed (the user allowed 7 sessions briefly). Regional work landed as draft
  pull requests for review only; the federal collector assembled the CA/TX/NY pilot branch `us/p4-pilot`
  (`d91273f`), which #422, #427 and #428 now build against.
- **User decisions during collection.** Collectors store parameters for credits the engine won't model yet
  (dependent care and narrow credits), so no back-fill is needed. Recorded on #425.

## Per issue

| Work | Class | Coder (model, effort) | Coder tokens | Reviews (model, effort) | Review tokens | Rounds |
| --- | --- | --- | ---: | --- | ---: | --- |
| #407 plan | Simple (Strong by choice) | Codex Astra `high`/`medium` | 0.47M | Claude Sonnet `high` ×2, Opus `high` ×4 | ~0.3M | 6 verdicts |
| #410 pilot (#438) | Complex | Codex Astra `xhigh` | 0.42M | Claude Opus `high` ×2 | 0.14M | 2 |
| #411 adapter (#440) | Complex | Codex Astra `xhigh` | 0.21M | Claude Opus `high` ×2 | 0.13M | 2 |
| #412 contract (#439) | Normal | Codex Sol `xhigh` | 0.44M | Codex Astra `high` ×3 | 0.19M | 3 |
| #413 scripts (#441) | Normal | Codex Sol `xhigh`, `medium` | 0.29M | Codex Astra `high` ×3 | 0.19M | 3 |
| #414 federal (#446) + pilot | Data | Codex Sol `xhigh`, `medium` | 0.78M | Codex Astra `high` ×4 | 0.32M | 4, then carried |
| #415 Northeast (#444) | Data | Codex Sol `xhigh` | 1.33M | Codex Astra `high` ×3 | 0.44M | 3, approved for pilot |
| #416 Midwest (#452) | Data | Codex Sol `xhigh` | 1.48M | Codex Astra `high` ×1 | 0.18M | 1 + fixes |
| #417 South Atlantic (#445) | Data | Codex Sol `xhigh`, `medium` | ≥1.49M | Codex Astra `high` ×2 | 0.40M | 2 + fixes |
| #418 South Central (#443) | Data | Codex Sol `xhigh` | 1.54M | Codex Astra `high` ×2 | 0.33M | 2 + fixes |
| #419 West (#442) | Data | Codex Sol `xhigh` | 2.22M | Codex Astra `high` ×3 | 0.43M | 3, approved for pilot |
| #420 Ohio local (#451) | Data | Codex Sol `xhigh` | 0.57M | Codex Astra `high` ×1 | 0.11M | 1 + fixes |
| #421 Pennsylvania local (#450) | Data | Codex Sol `xhigh` | 0.49M | Codex Astra `high` ×1 | 0.16M | 1 + fixes |

**What the extra rounds fixed.** #407: user decisions, then issue sizing and ownership (P6 stage interfaces, P8 split,
golden files per issue). #410: the itemizing check used spending instead of tax, plus boundary tests. #411: three
untested adapter fields, added after its first approval. #412: three interface gaps (state itemizable amounts, gallons,
per-line payroll coverage), then local-levy validation. #413: current place populations and signed BLS refunds, then a
lost tie-break test. #446: ITIN/SSN rules, then the deadline wording, then stored dependent-care rules. #444: NY medical
floor and child credit, ME indexing, MA/RI payroll, VT; then NY line 41 and stored credits. #442: CA rounding, OR/WA
payroll and relief, AZ/ID/UT; then CalEITC figures and King County. #443: AL itemization and tables, KY local rates,
AR/LA/OK; then AL married-separate property tax and KY levies. #445: DC Calculation J, GA/DE credits, VA, WV and
resident tables; then DC's launch flag and GA's foster-adoption age cutoff.

Data collection used about 9.9M Codex coder tokens and 2.4M review tokens. One South Atlantic round's total wasn't
recorded, so its figure is a lower bound. The two Sonnet reviews of #407 ran after #406 had already made Codex
Astra the Simple reviewer: the orchestrator worked from the AGENTS.md it loaded at session start. The user then
ruled out Sonnet for reviews.

"+ fixes" means the fix round went to the combined data pull request's full review instead of another regional
re-review. CA, TX and NY were re-checked before the pilot was pinned.

**What reviews found.** Every first regional review found real errors in modelled rules: 1 (PA local) to 6 (NE, W,
MW) per region. Examples: NY's medical floor at 7.5% instead of 10%, Iowa school surtaxes stale in 105 of 324
districts, CalEITC figures differing from FTB's published 2026 manual, Pennsbury residents charged the non-resident
rate. Of the 9 follow-up regional and federal rounds, 2 requested changes only in entries the engine won't use at
launch (#446 rounds 3 and 4); together with their fix rounds they added two review cycles to the federal data. Of
the other seven, five found modelled errors or a launch flag (#445's DC Calculation J saved $1,396 in the reviewed
example) and two approved pilot integration (#444, #442).

**Post-merge defects:** none found yet for #438–#441.

## Time lost

- **Stops on contract gaps: 6 of 6.** All five first-wave collectors (four regional plus federal: #414, #415, #417,
  #418, #419) and the federal engine (#422) stopped on one value or fact the contract couldn't hold (New Jersey's −0.02%
  sales component, CA renter-credit facts, Delaware's employer-size rule, Mississippi's care credit, saver's-credit and
  TIN facts). Each needed an orchestrator decision and a resume. The collector role file and my briefs both said to stop
  on any gap.
- **Regional sessions grew large.** Fix rounds on resumed collector sessions added 0.5–1.2M tokens each (#419 round
  3 took the West session from 1.29M to 2.04M). The same kind of round in a fresh session cost 0.12–0.18M
  (#418, #419 and #417 final rounds).
- **Orchestrator misread.** I briefed NY IT-196 line 42 as $25,200; the reviewer meant $26,400, which the coder
  implemented. One extra review (0.08M) settled it.

## CI

The four merged non-docs pull requests (#438–#441) had a median `check` time of 5m18s and a slowest of 5m38s,
down from 5m35s in Milestone 9. The longest job by median was `e2e-desktop` (4m58s). US data branches ran 3.8–5.9
minutes. GitHub shows 14 runs on the eight data branches that day cancelled by collectors pushing after each
jurisdiction; harmless, but it spends CI minutes. #451 failed lint on one 128-character Markdown line the
collector's local check missed.

## Proposed process changes

1. **Estimate and continue on single-value gaps** (6 of 6 first runs stopped). `docs/agents/data-collector.md` now
   says to apply the common-case assumption or a conservative estimate, flag it and continue, and to stop only when
   a whole rule can't be expressed. It also records the user's rule to collect, for the assigned year and
   jurisdictions, parameters for dependent-care and narrow-population credits the engine doesn't model yet. This
   replaces the old "stop and report" sentence.
2. **Smaller collector sessions: one per jurisdiction, fresh past 400k tokens** (regional issues reached 1.3–2.2M tokens
   in total across their sessions, and each resumed fix round reloaded that context for 0.5–1.2M; fresh rounds cost
   0.12–0.18M). Neighbouring jurisdictions share little tax structure, so a regional session mostly carried unrelated
   context; the user's existing preference for one collector per province (back-fills) already pointed this way, and the
   orchestrator didn't apply it to the US. `docs/agents/orchestrator.md` now splits collection one collector per
   jurisdiction, each reviewed on its own, with one milestone per region for large sets, replacing the region-group
   split; it also sends findings to the author's session only until it passes 400k tokens. The trade-off is more
   sessions, briefs and reviews, each re-reading the contract (about 70k tokens before work starts, from #422's first
   run), and Ohio's and Pennsylvania's single-jurisdiction local-income issues still took 0.5–0.6M.
3. **Stored-only data never blocks** (2 of 9 follow-up rounds were driven only by it).
   `docs/agents/reviewer.md` now lists findings in not-yet-modelled entries as deferred unless a value is plainly
   wrong: they don't block approval, and the pull request that first uses that data must resolve them.
