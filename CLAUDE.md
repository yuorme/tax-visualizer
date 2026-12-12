@AGENTS.md

# Claude Code notes
Shared rules are in `AGENTS.md` above. This file holds only what is specific to Claude Code.

## Your part
As orchestrator, delegate even quick jobs. The Roles table names the primary agent. Follow
[Usage limits](#usage-limits) to dispatch the provider, model and effort selected by `quota-router plan`.

## Claude subagents
`.claude/agents/` registers `coder`, `data-collector` and `reviewer`; the harness gives each its own worktree, so the
brief names the base branch and you don't create one. Their bodies and `.claude/skills/` only point at `docs/agents/`,
so rules go there. When the plan selects Claude Code, use the subagent for the role and pass the planned `model`
and `effort` on every Agent call. Frontmatter and tool settings supply defaults.

## Dispatching Codex
_Orchestrator only; reviewers and coders skip this section._
Create and lock the worktree (`git worktree add .claude/worktrees/<name> -b <branch> <base>`, `origin/main` or the
stack parent), write the brief to `<scratchpad>/<name>.md`, and start Codex in a `run_in_background` Bash call so
you're notified on exit, never polling:
`fnm exec --using=26 codex exec --approve-for-me -m <id> -c model_reasoning_effort='"<level>"'
-c model_auto_compact_token_limit=350000 -c sandbox_workspace_write.network_access=true -C <worktree>
-o <scratchpad>/<name>.out - < <scratchpad>/<name>.md > <scratchpad>/<name>.log 2>&1`, with the model and effort
from the plan. Codex runs `npm ci`, `gh`, `git push` and `fetch-source` and escalates commits and browser commands.
Assign it the git, pull request and verdict steps. Read only `<name>.out`;
`grep -m1 'session id'` and `grep -A1 'tokens used'` on `<name>.log` give the rest (a running total once resumed).
For fix rounds, follow [orchestrator.md](docs/agents/orchestrator.md). When reusing an Astra author session,
run `codex exec resume <id>` inside its worktree with the planned `-m`, `-c`
and `-o` flags plus `-c approval_policy='"on-request"' -c approvals_reviewer='"auto_review"'` (omit `--approve-for-me`
and `-C`). Codex reviews start a fresh session with `docs/agents/reviewer.md` in the persistent detached worktree
`.claude/worktrees/rev-codex` (this session only, one at a time); any other Codex review uses a temporary detached
worktree; Claude reviews use the harness's. A UI review runs the browser steps itself. Don't use the plugin's `task`
command for issue work or reviews; `/codex:rescue` is for an ad-hoc second opinion in the current checkout.

When PRs await merge, start `npm run watch:prs` with a `run_in_background` Bash call so its exit wakes the session.

## Usage limits
_Orchestrator only; reviewers and coders skip this section._
Use `quota-router status` for usage and reset times at startup, after restarts and at check-ins.
`quota-router` enforces `stop_at`, the orchestrator floor and concurrency in `~/.config/quota-router/config.toml`.

1. Plan each dispatch or fix round among eligible models for the job or paired slot. From the repo, run
   `quota-router plan --role <role> [--exclude <model>]... --json`. Elsewhere, pass `--project ~/.quota-router.toml`.
   Until [strict tiers](https://github.com/yuorme/quota-router/issues/23) land,
   start with `--exclude opus --exclude sonnet --exclude claude-opus-5-5` (keep agy's Opus for `reporter`).
   Use exact configured IDs.
   For reviews, exclude every author model and the other paired reviewer under all their configured IDs on every pass.
2. Plan each paired slot separately. Before acting on any `run` or expanding eligibility, apply AGENTS.md's pairing
   and [usage-wait rules](AGENTS.md#when-an-agent-or-model-is-out). Whenever they pause dispatch, keep the slot open
   and schedule a recheck at the paused candidate's `wait_until` in `considered`, or on job completion for a
   concurrency wait. Otherwise, on `run`, dispatch the selected provider, model and effort, e.g.
   `agy --model gemini-4-neon-medium --effort medium`. Include eligible Claude Code models only if the first pass
   yields no `run` and the work cannot wait. Keep usage and review exclusions in force.
3. On `hold`, `veto` or `wait`, report the reasons and inspect eligible candidates in `considered` across passes.
   Schedule a one-shot check-in at the earliest dated `wait_until`. Reuse a matching `CronList` entry or use
   `CronCreate` in local time with `recurring: false`. Also re-plan when a running job ends if any candidate waits
   on concurrency (`wait` with null `wait_until`). When both triggers exist, re-plan on whichever fires first.

If the binary is missing or the planner exits 2, pause dispatch and run `quota-router doctor`. Report its output
or the exact error to the user and ask how to proceed. Dispatch requires a `run` decision from the planner.

Record the ID from `quota-router log-job start --provider P --model M --role R` in the dispatch log. Close completed,
failed and cancelled jobs with `quota-router log-job end <id>` (add `--tokens N` when known). At check-ins run
`quota-router advise` and re-plan hot/cold reroutes with the same limits and review exclusions.

## Permissions
`.claude/settings.json` allows `gh pr merge *`. If auto mode denies a merge, the rule is missing: tell the user rather
than working around it; you may not edit your own permissions. Committing that file on a branch and switching back
to `main` drops the rule from the working copy until that pull request merges.

## Session length
_Orchestrator only; reviewers and coders skip this section._
Count every compaction, auto or manual, including each "This session is being continued…" summary, and update the
count in your handoff notes as soon as one appears. A fresh user-started session counts from 0 (old counts: history).
After the third, start nothing new: no issues, coders, fix rounds or reviews (round 2 included). Agent jobs already
running finish, but their results (a new PR, a verdict) get no follow-up dispatch. Collect them, merge or queue PRs
already approved with green CI, and clean finished worktrees. Put the rest in the handoff (unstarted fix rounds and
reviews, `needs-human` PRs awaiting merge, the `watch:prs` watcher), each PR with its current head and next action,
then tell the user to start a fresh session. Coder fix-round sessions keep the 300k rule in
`docs/agents/orchestrator.md`; reviewer sessions always start fresh.
