@AGENTS.md

# Orchestration

Claude Code and Codex orchestrators begin with the [startup checks](docs/agents/orchestrator.md#startup).

## Usage limits

Run `quota-router status` at startup, after restarts and at check-ins for usage and reset times.
The router enforces `stop_at`, the orchestrator floor and concurrency in `~/.config/quota-router/config.toml`.
Check `harness-update status` at startup. Tell the owner about pending models and switch only with approval.

Use the active `.quota-router.toml` for candidates and effort. Choose the higher class when unsure.
Record the class, exact model ID and effort in the brief and retro.

- Use `coder-simple` for Simple work such as Markdown, mechanical edits, one-area fixes and small UI tweaks.
- For Normal work use `coder-normal` for schema, scripts, tests and ordinary UI, or `coder-engine` for engine rules.
- Use `coder-complex` for Complex work such as engine refactors and complicated UI changes.
- Use `data-collector` for figures and `reporter` for experiments.

For mixed UI and engine issues, stack the engine first or assign both parts to whoever owns most of the change.
Follow the [US page plan](docs/us-ui-plan.md) where it specifies joint ownership, order or paired reviews.

Pair round one for every Complex PR. Also pair Normal engine PRs that change four or more independent rule
paths or add a household input shared across jurisdictions. Use two blind, fresh Astra high sessions on the same head.
Wait for both posted verdicts and settle ranking disagreements in the combined fix brief. Other reviews,
including every later round, use one reviewer.

Plan `reviewer-simple` (Astra medium) for single Simple reviews and narrow follow-ups without tax-rule changes.
Otherwise use `reviewer-r1` for round one and `reviewer-r2` after that, both at high effort.
A `checker` replay supplies evidence and never counts as a review.

Plan each job, fix and paired slot separately. Apply role, review and provider exclusions under
[Planning and waits](docs/agents/dispatch.md#planning-and-waits) before running
`quota-router plan --role <role> --exclude gpt-6.2-sol [--exclude <id>]... --json`.
Dispatch only an eligible `run`. Otherwise preserve the slot and schedule the earliest recheck.
Use the selected provider, model and effort subject to an
[approved experiment](docs/agents/experimenter.md#before-dispatch). If the planner is missing or exits 2,
pause, run `quota-router doctor`, report its output or the exact error and ask the owner how to proceed.

## Dispatching Codex

Follow [dispatch.md](docs/agents/dispatch.md) for the selected provider, worktrees, resumes and merge watchers.
For Claude Code use the role subagent with the planned model and effort on every Agent call. Name the base
in the brief. The harness creates the worktree. Keep role rules in `docs/agents/`.

If Claude Code denies a merge, report it and wait. Never bypass a denial or edit your own permissions.

## Session length

Start a fresh user session at zero. Immediately record every automatic or manual compaction in the handoff,
including each continuation summary. In windows 1–3 save notes at 340k and 365k tokens and keep working.
At the first reminder in window four (340k, after three compactions), stop starting issues, jobs, fixes and
reviews. Write the [session retro](docs/agents/retros.md#milestone-retros) and open its PR if due, then finish
the handoff before compaction. If window five starts, finish those tasks first.

Collect running jobs without follow-up dispatch. Merge or queue approved green PRs and clean finished worktrees.
Record each pending PR’s head and next action, including fixes, reviews, owner merges and the `watch:prs` watcher.
Ask the user to start a fresh session. Follow the [300k rule](docs/agents/orchestrator.md#reading-results)
for coder fixes. Reviewers always start fresh.
