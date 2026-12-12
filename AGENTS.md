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
cold. Role files live in `docs/agents/<role>.md`. This table names the primary agent. Codex can stand in as
orchestrator. For dispatched work, `~/.quota-router.toml` orders the fallbacks, with non-Claude models first and
Claude Code last.

| Work | Role | Primary agent |
| --- | --- | --- |
| Planning, dispatch, merge decisions, retros | orchestrator | Claude Code |
| Engine, rules, schema, scripts, tests, UI, debugging | coder | Codex |
| A year's or a program's figures | data-collector | Codex |

Split mixed UI and engine issues into stacked branches (engine first), or assign the issue to whoever owns most of it.

### Models and effort
Class the issue here and pick the higher class if unsure. The orchestrator uses the roles, candidates and efforts
in `~/.quota-router.toml`. Follow [Usage limits](CLAUDE.md#usage-limits) to plan each dispatch with `quota-router`.
Record the class, exact model ID and effort in the brief and retro.

| Class | Tax-visualizer work | Planner role |
| --- | --- | --- |
| Simple | Mechanical work, Markdown, one-area fixes, small UI tweaks | `coder-simple` |
| Normal | Schema, scripts, tests, ordinary UI | `coder-normal` |
| Normal | Engine rules | `coder-engine` |
| Complex | Engine refactors, complicated UI changes | `coder-complex` |
| Data | A year's or a program's figures | `data-collector` |

**Reviews cross models.** Exclude every model that authored any part of the branch from single, paired and fallback
reviews, including models used for fixes. Sol and Astra are distinct models. Use `reviewer-r1` for round 1 and
`reviewer-r2` for later deltas. Wait if no reviewer qualifies.

For manual selection when the planner is unavailable, use Astra `high` for engine refactors and `xhigh` for
complicated UI. For Sol reviews use `max` for Complex round 1, `xhigh` for Normal engine round 1 and `high` otherwise.

Every review is adversarial. Pair round 1 for Complex PRs and Normal engine PRs that change four or more independent
rule paths or add a household input shared across jurisdictions. Other PRs and every round 2 get one reviewer.
Use distinct models in a pair, preferably one Codex and one Gemini. For either slot, prefer a fallback in that slot's
family, excluding the other reviewer's model even for a same-family pair. Wait for a usage-paused slot. Require both
posted verdicts. The orchestrator rules on ranking disagreements and records the ruling in the fix brief. After a paired
round 1, prefer the reviewer whose findings drove the fix for round 2 if still eligible. Otherwise plan with the
remaining eligible reviewers.

### When an agent or model is out
An agent or model is unavailable when it is down, its plugin fails, or a usage limit won't reset before the work is
needed. If a limit resets within a few hours and nothing is waiting on the work, wait instead. Apply outage rules
after selecting an eligible model by class or usage. Re-plan with unavailable models excluded and apply the
paired-slot rules for reviews. Record the fallback or wait.

## Running agents
The orchestrator gives each agent one issue, its role file and an explicit list of files it owns; never run two agents
on the same file at once, counting every session's open pull requests (`gh pr list`). `tests/golden/*.json` count as one
file across provinces, so only one open pull request changes existing goldens. Exception: new fields or program entries
in `src/data/schema.ts` need no exclusive ownership (editing existing ones does). Each agent, whatever the tool, works
in its own git worktree under `.claude/worktrees/`, branched from `origin/main` (or the stack parent), never in the main
checkout another session may be using. Every branch gets a reviewer pass before it merges; give it the PR number from
the coder's report.

See [Running agents](docs/agents/orchestrator.md#running-agents) for worktrees, stacked branches, and data splits.

## Milestone retros
See [Milestone retros](docs/agents/retros.md#milestone-retros) for retro procedures and documentation budgets.

## Merging
`main` only changes through pull requests, and the `check` CI job must pass first (an admin can bypass in an
emergency). The agent that finishes a branch pushes it and opens the pull request with `gh pr create`, using
`--draft` when a human-merge condition below applies. The body says `Closes #N`. The orchestrator dispatches reviewers
and sends findings to the fixer. Every reviewer posts their own verdict as a pull request comment, including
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
permissions); `.codex/hooks.json` does. Map the task class to a role here and find its models in `~/.quota-router.toml`.
Create worktrees explicitly, follow the active sandbox and approvals, and put your actual model and effort in review
headers. Dispatched with network on, do your own `npm ci`, `gh` and push steps; `.git` stays read-only, so request
escalation for `git commit`, the browser and the like; a sandbox denial is never a reason to stop.
