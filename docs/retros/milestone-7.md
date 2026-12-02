# Milestone 7 retro: Usability

One issue, #347, closed by PR #348. Exploration started November 29, 2026, the issue was filed November 30, and the
user merged the PR on December 1. The orchestrator was a single Claude Opus session. Codex tokens are each session's
`tokens used` total, including cached input; a resumed session reports a running total. Claude tokens are the
subagent totals the harness reported. Everything comes from the dispatch log kept during the milestone.

## How the work ran

- **Exploration before the issue.** Claude Opus (`medium`) and Codex Astra (`high`) each built a working prototype on
  its own branch. Each then critiqued the other's and revised its own, over three rounds. The orchestrator combined
  the results into one design with six open decisions. The user picked Astra's design and its visual style, and
  took the orchestrator's recommendation on the other five decisions.
- **One Complex issue.** #347 was a single issue covering layout, topics, Basic/Advanced, the hidden-values notice,
  chart modes and a restyle. Claude Opus `high` coded from Astra's prototype branch; Codex Astra `high` reviewed.
- **Usage-based switching, set by the user on November 30.** Opus coded until Claude's 5-hour usage reached 90%.
  Astra then took over the coding. At 91%, the orchestrator stopped Opus just after it opened #348. Astra fixed CI
  and all four rounds of review findings. On December 1 the user dropped the usage rule and sent reviews to Claude
  from then on, so a Claude Opus review approved the final head.

## Per issue

| Work | Agent, model, effort | Runs | Tokens | Outcome |
| --- | --- | ---: | ---: | --- |
| Exploration | Claude Opus `medium` | 3 | ~0.25M | Prototype, critique, revision |
| Exploration | Codex Astra `high` | 3 | 0.35M | Prototype, critique, revision; chosen as the base |
| #347 coding to PR | Claude Opus `high` | 3 | ~0.8M+ | Stopped at turn limit twice; stopped at the usage cutoff |
| #348 CI and review fixes | Codex Astra `high` | 4 | 0.53M | One CI fix and three rounds of review fixes, one session |
| #348 reviews 1–3 | Codex Astra `high` | 3 | 0.31M | Changes requested each time |
| #348 review 4 | Claude Opus `high` | 2 | 0.12M | Approved with 2 nits; stopped at turn limit once |
| #348 PR body | Codex Astra `medium` | 1 | 0.02M | Nit fixed |

The third Opus coder run was stopped before the harness reported its tokens, so its figure is a lower bound.
Astra's stopped fourth review isn't counted.

Review rounds to approval: 4.
- **Round 1** (6 findings) fixed the hidden-values notice, the Show action, the Basic/Advanced split, desktop
  history and the comparison helper.
- **Rounds 2 and 3** (7 findings) fixed the "Saved" versus active status. Each field had guessed its own status;
  the fix was one shared rule: does the value change any jurisdiction's result? Round 3 also made the chart stop
  waiting on those checks.
- **Round 4** (Claude) found only a stale PR body, plus slow "Saved" labels, about 3 s on phones.

## Defects

- **After merge:** none so far.
- **Flaky e2e:** one CI-only click timeout in `property-relief.mjs`, and one smoke timeout during the #367
  checks. Neither reproduced locally.

## Time lost

- **Turn limits:** the Claude coder stopped twice at `maxTurns: 120` before opening the PR, after about 270 tool
  calls. The Claude reviewer stopped once at 60. Each stop waited for the orchestrator to notice it and resume.
  #362 raised the limits to 200 and 100.
- **Two worktrees per Claude agent:** the orchestrator created a worktree for each Claude subagent, as CLAUDE.md
  says to for Codex. The `isolation: worktree` setting then gave each agent a second one. The coder's work landed
  in the harness's worktree under another branch name, and the reviewer couldn't run commands in the orchestrator's.
- **Usage limits:** the orchestrator halted once at Claude's usage limit until the user returned. A session-only
  hourly check-in covered the rest of the milestone; CLAUDE.md now has an exact wait until the reset (see below).
- **CI:** each `check` run on #348 took 19–26 minutes, and every review round waited on it. Its end-to-end step
  grew from 4m51s on November 5 to 15m26s on December 1, before the refactor merged.

## Proposed process changes

1. **Resume an agent stopped at its turn limit.** There were 3 turn-limit stops, and each waited for the
   orchestrator. Resume an agent that hits its turn limit once, without asking, if it committed or reported a new
   finding since its last stop; otherwise report it. This is folded into the existing "start, then wait" bullet in
   `docs/agents/orchestrator.md`.
2. **Claude subagents take the harness's worktree.** The coder ended up with 2 worktrees and the reviewer was
   blocked from the one made for it. CLAUDE.md now says the brief names the base branch and the orchestrator
   doesn't create the worktree. This replaces the sentence there; it adds no line.
3. **Split by interaction pattern, not only by province.** #347 bundled several new patterns into one PR. That PR
   needed 270 coder tool calls, 4 review rounds and two turn-limit stops, and rounds 2–3 were about one pattern,
   the "Saved" status. The existing split rule in `docs/agents/orchestrator.md` now also covers UI issues that add
   more than one new interaction pattern: stack them, one pattern each. It merges into the existing bullet.

Also carried here: #357's usage-limit pause and resume, first drafted in PR #358 as 52 lines in the orchestrator skill.
The skill only points at `docs/agents/orchestrator.md`, so rules there would drift from what Codex reads. The policy
went to `docs/agents/orchestrator.md`, deferring to AGENTS.md's fallbacks. The readings and the wait went to CLAUDE.md,
which now also says the skill and agent files only point. Tighter wording elsewhere pays for the lines.
