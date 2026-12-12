# Milestone 11 retro: US engine

41 pull requests closed 41 issues between December 2, 21:44 UTC (#456) and December 3, 21:50 UTC (#534). The
parent integration issue #429 closed through its three split issues. #434, #478 and #533 moved to Milestone 12.
Per-issue tables, CI runs, reviewer comparisons and defect origins are in [the data appendix](milestone-11-data.md).
Token figures sum the orchestrator's dispatch log. Resumed sessions count their last cumulative reading. 14 PRs lack
a full coder total and 8 lack a full review total.

## How the work ran

- **Phases P5–P8 came first, as seven Normal PRs** (#455–#457, #468–#471). Codex Sol 6.1 coded them at `xhigh`. Astra
  `high` reviewed them, taking 3–6 verdicts each.
- **The regional base and credit PRs copied Canada's region groups.** P6a and P6c covered 7–12 states per PR. They
  took the most rounds: #474 (7 states) had 11 verdicts, #481 (12) had 8, #473 (12) had 7 and #486 (7) had 7. One
  stuck state held up the rest. The orchestrator split AR (#485), VT (#488), PA (#489), WI (#494) and MN AMT (#495)
  out and merged the remainder.
- **Astra `high` was trialled on stalled PRs.** It took over when a Sol session passed 400k tokens or a PR passed two
  rounds, fixing the stall in one round each time. After that it coded everything. Sol 6.1 coded 11.57M tokens across
  17 PRs; Astra 5.50M across 24.
- **Review moved from Astra `high` to Sol 6.2 `max`.** From midway, Sol 6.2 `max` reviewed most PRs. Opus `high`
  reviewed while Claude's usage allowed it, under the rule the user set on December 3: Opus while the five-hour window
  is below 60% and the seven-day window below 90%, Sol `max` otherwise.
- **P8b was split into three issues:** #520 elections, #521 the federal deduction and #522 fixtures. Each found real
  engine bugs:
  - Mississippi spouse splits;
  - Nebraska legality;
  - DC election runtime, 7.9 s down to 0.2 s;
  - verified-zero subtractions;
  - Schedule A payroll payments;
  - New York child-credit residence.

  The household files then forced #528, #529, #527 and #480 to run one at a time.
- **Test partitioning by country (#515)** cut the local US check from 10–11.5 minutes to about 1m20s.
  The user merged it.

## Per issue (summary)

| Group | PRs | Coder | Reviewers | Median verdicts | Range |
| --- | ---: | --- | --- | ---: | --- |
| Phases P5–P8 (#455–#457, #468–#471) | 7 | Sol 6.1 `xhigh` | Astra `high` | 4 | 3–6 |
| Regional base P6a (#473–#475, #479, #481) | 5 | Sol 6.1 `xhigh` → Astra `high` | Astra, Opus, Sol 6.2 | 7 | 3–11 |
| Credits P6c (#483, #484, #486, #487, #490) | 5 | Sol 6.1 `xhigh` → Astra `high` | Astra, Opus, Sol 6.2 | 5 | 2–7 |
| Split-outs and follow-ups (#482–#534 rest) | 24 | Astra `high` (3 Sol `high`) | Sol 6.2 `max`, Opus `high` | 2 | 1–4 |

Across all 41: 142 verdicts, median 3, maximum 11 (#474). Classes were Normal except #472, #476, #491, #492 and
#502 (Simple), #520 (Complex) and #501, which was coded as Normal and reviewed as Complex. Recorded tokens:
17.06M coder and 17.07M review. By model:

| Model | Coder | Review |
| --- | ---: | ---: |
| Sol 6.1 | 11.57M | — |
| Astra | 5.50M | 7.77M |
| Sol 6.2 | — | 6.33M |
| Opus | — | 2.97M |

### What extra rounds fixed

- **Wrong goldens in round 1** on every regional PR. Expectations came from the engine, not the forms, even though
  the briefs said to recompute from sources.
- **The same five credit errors in every region:**
  - the form's income measure;
  - newborn or birth-year residence;
  - ITIN versus SSN dependents;
  - spouses' combined liability;
  - a coverage gap versus a definite zero.

  Exact-half float rounding was a sixth.
- **Test gaps found one per round.** On #462, #465 and #466, each re-review found one new surviving mutation.
- **Orchestrator instructions.** Four of them cost rounds:
  - an Alabama head-of-family over-correction (1–2 rounds);
  - an over-broad "lessons" line (KS/MN/MO elections);
  - an over-broad stop clause that wasted a South Central credits round;
  - dispatching #501 before its blocker merged.

### Rounds against jurisdictions per PR

| States per PR | PRs | Median verdicts |
| --- | ---: | ---: |
| 1 | 12 | 2 |
| 2 | 5 | 2 |
| 3–4 | 7 | 3 |
| 7 | 2 | 9 |
| 8–12 | 8 | 5 |

## Reviewer comparison

Seven PRs had reviews from more than one model on the same head. The full comparison is in the appendix.

| Reviewer | Tokens per review | Mutations caught |
| --- | --- | --- |
| Opus `high` | 33–136k | 6/9, 11/13, 10/14 |
| Sol 6.2 `max` | 141–398k | 9/10, 9/10, 10/10 |
| Astra `high` | 59–328k | — |

- **Sol** found the most wrong values. Example: #507's crossed candidate IDs, which allowed both property benefits.
- **Astra** found unique errors on #474 after merge. Four of seven reproduced on `main` and led to #500 and #512.
- **Opus** was the cheapest and the best at judgement calls on assumptions. But it rated #507's payment-eligibility
  error minor, while Sol and Astra both blocked on it.

## Required check times

- **Median `check` workflow:** 4m33s across 41 final heads, down 45s from Milestone 10's 5m18s.
- **Before #515:** median 5m11s. The slowest run was #507 at 6m01s, and `e2e-desktop` had the longest median job
  (4m31s).
- **After #515:** median 2m17s. US PRs now skip the browser jobs, and the slowest run was #530 at 2m47s.

## Defects

- **Found after merge:** ten defects in code merged earlier in this milestone, all fixed within it: #489, #495, #498,
  #500, #501, #506, #512, #516, #521 and #527.
  - Three were $1 rounding errors: #516, #495 and #489.
  - Four were eligibility or election rules: #498, #500, #506 and #512.
  - One was binary wage aggregation at an EITC boundary (#501).
  - None was found by a user.
- **Still open:** #533, an exact local-tax subtotal for long-precision rate overrides (Milestone 12, low priority).

## Time lost

- **Dec 3, ~04:00–04:50 PST.** Claude's five-hour limit stopped the orchestrator for about 50 minutes with no
  resume wake. It wasn't watching `rate-limits.json` and had started four Opus reviews at once. About $20 of
  extra-usage credit was spent overnight without avoiding the stall.
- **Dec 2, 20:20–23:21 and Dec 3, 07:34–09:41 PST.** New Claude work was held while Codex continued.
  About 43 minutes of the 07:34 hold had nothing finishing.
- **About one hour.** The orchestrator read a stale Codex weekly figure of 8% while usage rose from 9% to 14%.

## Precision

- **Whole-dollar money inputs (#509):** the user ruled that money inputs are whole dollars. That dropped eight review
  findings that needed cent inputs.
- **Computed rounding:** rounding of computed amounts that moves a result by $1 or more on a reachable input still
  blocks. It caught real errors on #532 and #534.
- **Unreachable inputs:** #532's 16-digit rate case was overruled as unreachable and filed as #533.

## Proposed process changes

The user lifted the three-change limit for this retro and approved all ten proposals.

1. **Size engine issues at 1–3 jurisdictions.** One-state and two-state PRs had a median of 2 verdicts; PRs with seven
   or more states had a median of 5–9. State the principle in `orchestrator.md`, with a hard state on its own and
   stuck states split out, and drop the region-group example.
2. **Astra `high` codes Normal and Complex engine work.** It fixed stalled PRs in one round at 70–150k tokens, against
   200–590k for Sol rounds. Update the tier table's coder column and drop the session's escalation-trial rule.
3. **Reviewer by usage, not class:**
   - Opus `high` while Claude's five-hour window is below 60% and the seven-day window below 90%;
   - Sol `max` otherwise;
   - pair both on one complex class per milestone.

   Sol caught the most wrong values and Opus cost a third as much. This replaces the reviewer column's fixed Astra
   `high`.
4. **One US engine checklist that coder briefs link to.** It covers the five recurring credit errors, exact-half
   rounding and hand-computed goldens with a sample per state in the note before the PR opens. Ten after-merge
   defects and round-1 golden errors on every regional PR come from these patterns. Reviewer briefs already carry it;
   moving it to `coder.md` lets briefs shrink.
5. **A precision rule in `reviewer.md`:**
   - whole-dollar money inputs;
   - cent-input findings are out of scope;
   - computed rounding blocks at $1 or more on a reachable input.

   This replaces the scattered tolerance lines (8 findings dropped, about 3 rounds).
6. **Delta-only re-reviews.** A re-review covers the fix and what it touches. New test gaps elsewhere become a
   follow-up unless they hide a wrong value. Ties to #474's 11 verdicts and the one-gap-per-round loops.
7. **A usage ladder and one script.** `npm run limits` printed both Claude windows and Codex's newest weekly record
   (by modification time). `npm run wait:limits` exited 60 s after the reset. The ladder:

   | Claude five-hour window | What the orchestrator did |
   | --- | --- |
   | Under 60% | Normal work |
   | 60–85% | No new Opus reviews |
   | 85% and over | Merges and finished results only |
   | 100% | Nothing new on extra-usage credits |

   The ladder addressed the 50 idle minutes, $20 of credits and the stale reading. It replaced CLAUDE.md's separate
   90% wait rule. Issue #759 later replaced the ladder with `quota-router`.
8. **Plan file ownership before splitting integration work.** P8b's split serialized four PRs on two household files.
   The split issue should name each child's files.
9. **Dispatch hygiene:**
   - print the newest `-sol` and `-astra` slugs before dispatch (all Sol coding used 6.1 while 6.2 was available);
   - give each review its own scratch directory (two reviewers once collided);
   - check Blocked-by before dispatch (#501);
   - recommend orchestrator effort `high` for milestones with many agents.
10. **Keep handoff notes current before auto-compaction.** Set the window to 420,000 tokens. After each merge, split
    or decision, append to the retro draft and dispatch log. Refresh handoff notes after each dispatch round.

## Changes made

- `orchestrator.md` replaces regional engine batches with 1–3 jurisdictions, single hard states and stuck-state splits.
- `AGENTS.md` replaces Sol coding and case-by-case escalation for Normal engine work with Astra `high` for Normal
  and Complex engine work. Reviewer selection now uses Claude's two windows and a paired Complex review each milestone.
- `us-engine.md` replaces repeated brief text with one credit checklist, hand-computed goldens, one worked example
  per state and a coder mutation sweep. Coder briefs and both role files point to it.
- `reviewer.md` replaces scattered tolerances with whole-dollar inputs and a reachable $1 rounding threshold.
  It and `orchestrator.md` limit re-reviews to the fix and its effects, with unrelated test gaps filed separately.
- `CLAUDE.md` replaced the 90% wait rule with a usage ladder. The limits and wait scripts reported current usage.
  The PreToolUse guard in `.claude/settings.json` enforced the Agent and Codex Bash cutoffs.
- `orchestrator.md` moves split file ownership into the parent issue before dispatch and adds model ID output,
  blocker checks, per-review scratch space and multi-agent effort guidance to the dispatch steps.
- `.claude/settings.json` sets auto-compaction at 420,000 tokens. The orchestrator now updates the retro and dispatch
  log after merges, splits and decisions, and refreshes handoff notes after dispatch rounds.
