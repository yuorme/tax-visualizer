@AGENTS.md

# Claude Code notes
Shared rules are in `AGENTS.md` above. This file holds only what is specific to Claude Code.

## Your part
Fill the roles the Roles table gives Claude Code; as orchestrator, dispatch the rest to the agent it names, even
when the work looks quick enough to do yourself. Use the fallback column only when that agent is unavailable, and
say so in the dispatch.

## Claude subagents
`.claude/agents/` registers `coder`, `data-collector` and `reviewer`; the harness gives each its own worktree, so the
brief names the base branch and you don't create one. Their bodies and `.claude/skills/` only point at `docs/agents/`,
so rules go there. Use `coder` as the fallback for Codex's coder rows, `data-collector` for the data fallback and
`reviewer` for Claude's reviews. Pass `model` and `effort` on every Agent call under AGENTS.md's model rules.

## Dispatching Codex
_Orchestrator only; reviewers and coders skip this section._
Create and lock the worktree (`git worktree add .claude/worktrees/<name> -b <branch> <base>`, `origin/main` or the
stack parent), write the brief to `<scratchpad>/<name>.md`, and start Codex in a `run_in_background` Bash call so
you're notified on exit, never polling:
`fnm exec --using=26 codex exec --approve-for-me -m <id> -c model_reasoning_effort='"<level>"'
-c model_auto_compact_token_limit=350000 -c sandbox_workspace_write.network_access=true -C <worktree>
-o <scratchpad>/<name>.out - < <scratchpad>/<name>.md > <scratchpad>/<name>.log 2>&1`, with the model and effort
from AGENTS.md. With network on, Codex runs `npm ci`, `gh`, `git push` and `fetch-source` and escalates `git commit`
and browser commands, so its brief has it do its own git, pull request and verdict steps. Read only `<name>.out`;
`grep -m1 'session id'` and `grep -A1 'tokens used'` on `<name>.log` give the rest (a running total once resumed).
Send review fixes to the same session from inside the worktree: `codex exec resume <id>` with the same `-m`, `-c`
and `-o` flags plus `-c approval_policy='"on-request"' -c approvals_reviewer='"auto_review"'` (no `--approve-for-me`
or `-C`). Codex reviews start a fresh session with `docs/agents/reviewer.md` in the persistent detached worktree
`.claude/worktrees/rev-codex` (this session only, one at a time); any other Codex review uses a temporary detached
worktree; Claude reviews use the harness's. A UI review runs the browser steps itself. Don't use the plugin's `task`
command for issue work or reviews; `/codex:rescue` is for an ad-hoc second opinion in the current checkout.

When PRs await merge, start `npm run watch:prs` with a `run_in_background` Bash call so its exit wakes the session.

## Usage limits
_Orchestrator only; reviewers and coders skip this section._
`quota-router` decides each dispatch from `.quota-router.toml`. Before each dispatch or fix round, run
`quota-router plan --role <role> [--exclude <model>]... --json` (reviews exclude every model that authored the branch)
and follow `decision`:
- `run`: dispatch that `provider`/`model`/`effort` (the orchestrator may lower effort per AGENTS.md's class);
- `wait`: schedule a one-shot check-in at `wait_until` with `CronCreate` (`recurring: false`, local time), or after
  the running job ends when it is `null`; reuse a pending one found with `CronList`;
- `hold` or `veto`: dispatch nothing and report the `reasons`.

Log each job: `id=$(quota-router log-job start --provider P --model M --role R)`, then
`quota-router log-job end <id> --tokens N`; put the id in the dispatch log. At each check-in run
`quota-router advise` and act on its hot/cold reroute suggestions within AGENTS.md's rules.

`npm run limits` stays the orchestrator's own safety check and the fallback when `quota-router` exits 2 or is
missing; run it at the start of each orchestration run. If Claude's reset is unknown or stale, refresh it with
`npm run limits -- --refresh` once #610 merges; until then ask the user. If the Codex weekly reset is unknown or
stale, read the weekly `resets_at` from the newest rollout file under `~/.codex/sessions`, as `npm run limits` does.
When any check-in fires, run `npm run limits` and apply Claude's usage ladder below before handling results or
dispatching, and re-arm the one-shots for the next reset. Check-ins are reset-timed only; cron jobs are
session-only and fire when the session is idle, so schedule them again after a restart.

Follow Claude's five-hour usage:

- Below 95%, continue normally. Opus reviews also require seven-day usage below 90%.
- From 95% to below 100%, handle merges and finished results only. Save the handoff and wait for the reset.
- At 100% (extra-usage credits), pause all new tasks, including Codex dispatches and fix rounds. Wait for the reset.
  Acknowledge notifications in one line and handle them after reset.

Near the top, start only short jobs: a running subagent keeps going into credits.
Claude's five-hour ladder gates Claude agents and orchestrator dispatch; Codex and Gemini are gated by their own limits.

At 95% or higher Codex weekly usage, hold Codex dispatches and fix rounds.

For short Claude waits, use one background `npm run wait:limits` if the wake time fits Bash's two-hour cap.
The cron one-shot covers longer waits. Recheck both windows on wake before resuming.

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
