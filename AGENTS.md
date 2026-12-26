# Provincial Tax Compare

This static household tax comparison app builds to `index.html` (Canada) and one US script. See README.md for layout,
[commands](docs/agents/commands.md) for common tasks, GitHub Issues for work, `docs/SCOPE.md` for decisions
and `docs/verification/` for evidence. Claude Code loads these rules via `CLAUDE.md`. Roles live in `docs/agents/`.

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
- **Materiality.** Until #640, US-only PRs allow 0.1% of ordinary household income, with a $15 floor
  ($75 on $75,000). Combine errors in signed annual tax per jurisdiction and year. Shared and Canadian PRs keep $2.
  Show assumptions beside totals. List rare cases as [not covered](docs/SCOPE.md#not-covered-in-the-us).
  They never block US PRs or get new questions. See [scope](docs/SCOPE.md#us-launch-scope),
  [reviewer](docs/agents/reviewer.md#pre-launch-us-until-640), [US engine checklist](docs/agents/us-engine.md).
- **New years need reference tests** from figures published outside this project (top marginal rates at minimum).
- **The engine never touches the DOM**, and the UI never computes tax.

## UI conventions
- Must work at 375 px and 430 px wide with no sideways scrolling, in light and dark mode.
- Explanations go in info tooltips, not visible hint text. Chart columns use two-letter codes.
- Keep the page to two files that work offline from a folder and as an artifact: `index.html` with Canada, and one US
  script that loads only when the US view opens (#1218). Stay under CI's size limit for each (`npm run size`).

## Roles
The **orchestrator** (the main session) scopes issues, dispatches, runs reviews, queues merges and writes retros.
A **coder** or **data-collector** implements one issue on its own branch; a **reviewer** judges a finished branch cold.
Role files live in `docs/agents/<role>.md`. Codex can stand in as orchestrator.
For dispatched work, `~/.quota-router.toml` orders the fallbacks, with non-Claude models first and Claude Code last.

| Work | Role | Primary agent |
| --- | --- | --- |
| Planning, dispatch, merge decisions, retros | orchestrator | Claude Code |
| Engine, rules, schema, scripts, tests, UI, debugging | coder | Codex |
| A year's or a program's figures | data-collector | Codex |
| Local experiments and records (never commit results) | [experimenter](docs/agents/experimenter.md) | Planned `reporter` |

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

**Review models.** Any review slot may use a model that authored the branch. Plan `reviewer-simple` (Astra medium)
for single reviews of Simple PRs and narrow delta reviews with no tax-rule change. Otherwise plan `reviewer-r1`
for round 1 and `reviewer-r2` for later rounds, both at high. Wait if no reviewer qualifies.
Orchestrator replays use `checker` and do not count as reviews. The orchestrator decides approval.

Every dispatch requires a `run` decision from `quota-router plan`. If the binary is missing or the planner exits 2,
follow the diagnostic and reporting steps in [Usage limits](CLAUDE.md#usage-limits).

Every review is adversarial. Pair round 1 for Complex PRs and Normal engine PRs that change four or more independent
rule paths or add a household input shared across jurisdictions. Other PRs and every round 2 use the planner's
single reviewer for best price-to-performance. A pair is two blind Astra high sessions with fresh context.
Wait for a usage-paused slot. Require both posted verdicts and rule on ranking disagreements in the fix brief.

### When an agent or model is out
An agent or model is unavailable when it is down, its plugin fails, or a usage limit won't reset before the work is
needed. If a limit resets within a few hours and nothing is waiting on the work, wait instead. Apply outage rules
after selecting an eligible model by class or usage. Re-plan with unavailable models excluded and apply the
paired-slot rules for reviews. Record the fallback or wait.

## Running agents
The orchestrator gives each agent one issue, its role file and an explicit list of files it owns; never run two agents
on the same file at once, counting every session's open pull requests (`gh pr list`). `tests/golden/*.json` count as one
file across provinces, so only one open pull request changes existing goldens. New fields or program entries in
`src/data/schema.ts` and [generated evidence](docs/agents/merge.md#generated-evidence) need no exclusive
ownership. Each agent works in its own git worktree under `.claude/worktrees/`, branched from `origin/main` (or the
stack parent). Every branch gets a reviewer pass before it merges. Give the reviewer the PR number from the coder's
report.

See [Running agents](docs/agents/orchestrator.md#running-agents) for worktrees, stacked branches, and data splits.

## Milestone retros
See [Milestone retros](docs/agents/retros.md#milestone-retros) for retro procedures and documentation budgets.

## Merging
`main` requires a PR and a passing `check` job (admin bypass for emergencies). The finishing agent pushes and runs
`gh pr create`. Put `Closes #N` in the PR body (`Refs #N` for partial work). Use `--draft` for human merges.
The workflow labels process paths. Add `--label needs-human` for labelled issues and significant layout changes
requiring owner merge.
The orchestrator dispatches reviewers and sends findings to the fixer. Each reviewer posts a PR comment with their
verdict, including both in a pair and every experiment arm. State model and effort in every PR body, comment and review.
Use merge commits to preserve hashes for `.git-blame-ignore-revs`. Never squash or rebase.
See [Merge queue](docs/agents/merge.md#merge-queue) for draft handoff, queueing and updates.

The user merges a pull request when any of these conditions apply:
- its issue is labelled `needs-human`, or
- it makes significant layout changes (until US launch, US layout PRs merge after review and green CI), or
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
