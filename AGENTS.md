# Provincial Tax Compare

Static single-page app comparing a household's full yearly tax burden across Canada's 13 provinces and
territories. No server, no database: tax parameters are YAML files in `data/years/<year>/`, the engine is pure
TypeScript, and the build inlines everything into `dist/index.html`. See README.md for the layout and the full
command table.

These are the shared instructions for every coding agent; Claude Code reads them through `CLAUDE.md`. They name
roles, not tools: the table under Roles says which agent fills each one. Role instructions are in `docs/agents/`;
tool-specific notes are at the end. Work is tracked in GitHub Issues, scope decisions in `docs/SCOPE.md`, and past
verification work in `docs/verification/`.

## Commands
- `npm run check:auto` — selects the PR's check as described under Validation.
- `npm run check:us` and `npm run check:ca` — full lint, typecheck, build and inventory with country-specific
  Node tests. Both run cross-country tests. Canada also runs browser smoke.
- `npm run check` — full suite for shared changes.
- `npm run format` — apply Biome's formatting and safe lint fixes. `npm run lint` also fails Markdown prose lines
  over 120 characters.
- `npm test` — data validation, golden results, published reference values (Node's built-in test runner). Runs
  every `tests/**/*.test.ts`; reference tests are one file per year in `tests/reference/<year>.test.ts`.
- `npm run golden:capture -- <year>` — capture one year's `tests/golden/<year>.json` from the engine. Refuses to
  overwrite without `--force`; never touches other years.
- `npm run compare -- <git-ref>` — build the page at a ref and at the working tree, walk both through the smoke
  steps at 375, 430 and desktop width in light and dark, and diff visible text and control state.
- `npm run preview [-- <PR#|branch>]` — build a PR, ref or this checkout; open it at 375, 430, desktop, dark and light.
- `year-diff`, `fetch-source`, `worktree:cleanup`, `golden:capture-legacy` and the rest: README.md's table.

## Validation
Run `node scripts/check-scope.mjs origin/<base> HEAD` to include committed, staged, unstaged and untracked changes.
Install with `npm ci` for every scope except `docs`. Run `npm run check:auto -- origin/<base> HEAD` for the PR.
The default base is `origin/main` and the default head is `HEAD`.

Markdown in root `*.md`, `docs/**/*.md` and `.claude/agents/*.md` alone runs the dependency-free Markdown check.
It can accompany either country's paths. Mixed countries, unlisted paths, and empty or unavailable diffs run
the full suite. CI requires `check` for every scope and skips deployment for docs-only pushes.

## Toolchain
Agent shells use `fnm exec --using=26 <cmd>` (system Node v16). Install exact pins (`npm ci`). [Docs](docs/toolchain.md)

## Rules that keep the numbers trustworthy
- **Numbers live in data, formulas in code.** No amounts, rates or thresholds in `src/engine/` or `src/ui/`.
  Read the year's data; rule-shape changes need a new `program` id, never year checks in an existing formula.
- **Every data value is sourced.** Keep `sources` lists current. Anything not taken directly from an official
  publication gets `estimated: true` and a comment saying how it was derived.
- **Golden inputs, expected values, assertions and tolerances are locked:** never re-capture, delete, skip or weaken.
  Change only unavoidable cases for independently verified data/rule corrections or task-required behavior changes.
  Preserve unrelated baselines; commit reasoning, sources and calculations in `docs/verification/` notes; no cell lists.
  Diagnose unexpected failures before changing expectations; intention is insufficient.
- **Golden changes:** coder/reviewer roles define PR summaries, independent diff checks and sample recalculations.
- **New engine behavior needs separate golden cases and targeted correctness tests in the same PR.** Preserve baselines.
  Verify expectations against published examples or documented independent calculations; engine snapshots aren't proof.
  Review maps every changed rule path, including material boundaries, to golden cases.
- **New engine features (e.g. seniors) cover only the latest two tax years.** State coverage; don't imply older years
  are complete. At merge, the coder or orchestrator files a separate back-fill issue in the History milestone as fits.
  Corrections to existing rules are not new features and may span affected years.
- **Materiality: $15** (US-only pull requests, until #640): the absolute difference in a household's signed annual
  total tax in USD, for one jurisdiction and tax year with identical inputs, combined across findings. It governs
  acceptance, review findings, coverage gaps and follow-ups; never a silently wrong result above it. Shared and
  Canadian pull requests keep $2. Scope: [docs/SCOPE.md](docs/SCOPE.md#us-launch-scope); rules:
  [reviewer](docs/agents/reviewer.md#pre-launch-us-until-640), [US engine checklist](docs/agents/us-engine.md).
- **New years need reference tests** from figures published outside this project (top marginal rates at minimum).
- **The engine never touches the DOM**, and the UI never computes tax.

## UI conventions
- Must work at 375 px and 430 px wide with no sideways scrolling, in light and dark mode.
- Explanations go in info tooltips, not visible hint text. Chart columns use two-letter codes.
- Keep the page a single self-contained file (it's also published as an artifact).

## Roles
The **orchestrator** (the main session) scopes issues, dispatches, runs reviews, queues merges and writes retros.
A **coder** or **data-collector** implements one issue on its own branch; a **reviewer** judges a finished branch
cold; a **planner** assigns models and pacing ([planner](docs/agents/planner.md)). Role files: `docs/agents/<role>.md`.
This table sets each role's default tool; edit it to change defaults. The planner may shift work between eligible
agents by quota: Codex and agy's Gemini form one worker pool, and Claude Code orchestrates first. The user may
restrict a pool per session.

| Work | Role | Agent | Fallback |
| --- | --- | --- | --- |
| Planning, dispatch, merge decisions, retros | orchestrator | Claude Code | Codex |
| Code: engine, rules, schema, scripts, tests, UI, debugging | coder | Codex | Claude Code |
| A year's or a program's figures | data-collector | Codex | Claude Code |
| Usage planning: model and effort per task, pacing | planner | Claude Code (Haiku; Sonnet if Haiku is out) | `direct` (no model) |

Split mixed UI and engine issues into stacked branches (engine first), or assign the issue to whoever owns most of it.

### Models and effort
The orchestrator classes each issue (pick the higher class if unsure), selects models by class and usage, and records
the exact model and effort in the brief; frontmatter and tool defaults are only fallbacks. Simple: mechanical work,
Markdown, one-area fixes, small UI tweaks; Complex: engine refactors, complicated UI. For `codex -m`, take the slug in
`~/.codex/models_cache.json` matching exactly `gpt-<version>-sol` (or `-astra`) with the highest version, compared
numerically (6.10 > 6.9); Claude aliases resolve to the newest. Standard is Sol and Strong is Astra: distinct models.
Model choices: Artificial Analysis leaderboard and project review-pair data, 2026-12-09.

| Role / class | Primary | Gemini (agy) when Codex is out or vetoed |
| --- | --- | --- |
| Coder Simple | Sol `high` | Neon `medium` (trial) |
| Coder Normal engine rules | Astra `high` | Neon `high` |
| Coder Normal schema/scripts/tests/UI | Sol `xhigh` | Neon `high` |
| Coder Complex | Astra `xhigh` | Neon `high` |
| Data collector | Sol `high` | Neon `high`; every value must trace to a quoted source |
| Review round 1 | Sol `xhigh`; pair with Neon `high` (or `medium`, trial) on Normal/Complex code | Neon `high`, never the sole approval on Normal/Complex code |
| Review round 2 | Sol `high` | Neon `medium` |
| Planner | Claude Haiku `medium` (Sonnet if Haiku is out); `direct`, the limits script's plan, needs no model | — |

Claude Opus orchestrates and takes worker jobs (delta reviews, docs) only from quota that would otherwise expire; no
Sonnet reviews. No new Opus job at Claude 65% five-hour or 90% seven-day; CLAUDE.md's 95%/100% stops and the
planner's Claude floor still apply. Hydrogen is no longer a default: Neon dominates it at equal cost. Effort defaults
to `high` and is capped there except where listed; use `medium` only for Markdown or mechanical work.

**Reviews cross models.** Exclude every model that authored any part of the branch from single, paired and fallback
reviews. Every review is adversarial. Round 2 and other single reviews get one reviewer. If a pair slot's model is
excluded, take it from the same family: Astra `high` for Codex, Opus `high` for Claude, Neon `high` for Gemini; Opus
may still review Gemini-authored PRs from spare quota. Wait only when no family has an eligible model, or for a
usage-paused slot. A pair uses distinct models; require both posted verdicts. The orchestrator rules on ranking
disagreements in the fix brief. Round 2 prefers the reviewer whose findings drove the fix if still eligible, else the
next eligible model in the table. Retros report class, model and effort per issue.

### When an agent or model is out
An agent or model is unavailable when it is down, its plugin fails, or a usage limit won't reset before the work is
needed. If a limit resets within a few hours and nothing is waiting on the work, wait instead. Apply outage rules
after selecting an eligible model by class or usage. Record any fallback; for coding, stay on the same agent where
possible:
- Standard coding moves up to Strong, and Strong coding may step down to Standard;
- if the selected reviewer is out, reselect from the review rows above among available eligible models
  (subject to paired-slot rules), or wait.

## Running agents
The orchestrator gives each agent working on a branch one issue, its role file and an explicit list of files it owns;
never run two agents on the same file at once, counting every session's open pull requests (`gh pr list`).
`tests/golden/*.json` count as one file across provinces, so only one open pull request changes existing goldens.
Exception: new fields or program entries in `src/data/schema.ts` need no exclusive ownership (editing existing ones
does). Each branch-writing agent, whatever the tool, works in its own git worktree under `.claude/worktrees/`, branched
from `origin/main` (or the stack parent), never in the main checkout another session may be using (read-only agents
such as the planner need no worktree and may handle a batch). Every branch gets a reviewer pass before it merges; give
it the PR number from the coder's report.

See [Running agents](docs/agents/orchestrator.md#running-agents) for worktrees, stacked branches, and data splits.

## Milestone retros
See [Milestone retros](docs/agents/retros.md#milestone-retros) for retro procedures and documentation budgets.

## Merging
`main` only changes through pull requests, and the `check` CI job must pass first (an admin can bypass in an
emergency). The agent that finishes a branch pushes it and opens the pull request with `gh pr create`, using
`--draft` when a human-merge condition below applies. The body says `Closes #N`. The orchestrator dispatches reviewers
and sends findings back to the author. Every reviewer posts their own verdict as a pull request comment, including
both reviewers in a pair and every experiment arm.
Use merge commits, not squash or rebase, so commit hashes survive (`.git-blame-ignore-revs` lists formatting commits
by hash).
Every pull request body, comment and review states the writer's model and effort.

For draft handoff, queueing and updates, see [Merge queue](docs/agents/orchestrator.md#merge-queue).

The user merges a pull request when any of these conditions apply:
- its issue is labelled `needs-human`, or
- it makes significant layout changes, or
- it changes this merge process, `AGENTS.md`, `CLAUDE.md`, `docs/agents/`, `.claude/` or `.codex/`.

The user may merge while an agent is still working. Before every push, check that
`gh pr view N --json state --jq .state` prints `OPEN`, then run `git push` as a separate command; pass the same
steps to any agent sent review fixes. Wrap every CI wait in `timeout` or a fixed number of polls.

## Tool notes
**Claude Code:** see `CLAUDE.md`. **Codex:** `.claude/` files don't configure Codex (tools, isolation,
permissions); `.codex/hooks.json` does, and models come from "Models and effort". Create worktrees explicitly, follow
the active sandbox and approvals, and put your actual model and effort in review headers. Dispatched with network
on, do your own `npm ci`, `gh` and push steps; `.git` stays read-only, so request escalation for `git commit`, the
browser and the like; a sandbox denial is never a reason to stop.
