@AGENTS.md

# Claude Code notes
Shared rules are in `AGENTS.md` above. This file holds only what is specific to Claude Code.

## Your part
Fill the roles the Roles table gives Claude Code; as orchestrator, dispatch the rest to the agent it names, even
when the work looks quick enough to do yourself, except Codex jobs (coding, reviews, fix rounds) start only when the
user explicitly asks. Use the fallback column (or planner-shifted eligible pools) when an agent is unavailable or
unauthorized, and say so in the dispatch.

## Claude subagents
`.claude/agents/` registers `coder`, `data-collector` and `reviewer` (each gets its own worktree, so the brief names the
base branch and you don't create one) plus `planner` (read-only fallback, no worktree). Their bodies and
`.claude/skills/` only point at `docs/agents/`, so rules go there. Use `coder` as the fallback for Codex's coder rows,
`data-collector` for the data fallback, `reviewer` for Claude's reviews, and `planner` only if `agy` is unavailable or
Gemini lacks capacity (within Claude's reserve). Pass `model` and `effort` on every Agent call under AGENTS.md's model
rules.

## Dispatching Codex
_Orchestrator only; reviewers and coders skip this section._
Codex jobs (coding, reviews, fix rounds) start only when the user explicitly asks; never run `codex exec` or
`codex exec resume` without explicit user authorization for that scope, and tell the planner whether Codex is
authorized and for what scope.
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
Before launching the planner or any new job, run `npm run limits -- --json` (use `--refresh` if Claude is stale) and
check Claude's 95%/100% safety limit and Gemini's capacity first:
- At 100% Claude five-hour (extra-usage credits), pause all new tasks, including Codex and `agy` dispatches; wait for
  reset and acknowledge notifications in one line.
- From 95% to below 100% Claude five-hour, handle merges and finished results only; save the handoff and wait for the
  reset.
- Below 95% Claude five-hour, ask the `planner` (`docs/agents/planner.md`) before startup dispatch, each new batch, or
  each fix round (passing items, classes, excluded authors, any explicit Codex authorization scope, and the
  measured-costs log path), then follow its table (near 95%, start only short jobs: a running subagent enters credits).
  Dispatch the planner via `agy -p --model gemini-4-hydrogen-medium` when `agy` is available and Gemini has capacity
  (`< 100%` on both windows); when Gemini lacks capacity or `agy` is unavailable, fall back to Claude Code's `planner`
  subagent (`haiku`/`medium`) only while Claude Code remains within its reserve (`< 65%` 5h and `< 85%` 7d), otherwise
  wait for the earliest reset.

Schedule `CronCreate` one-shots (`recurring: false`, local time, +1 min after `resets_at`) for Claude five-hour and
any blocking reset; reuse pending jobs in `CronList`, re-arm on wake, and re-schedule after a restart. For short
Claude waits (`<= 2h`), one background `npm run wait:limits` may replace cron. On wake, recheck `npm run limits`
(use `--refresh` if Claude is stale; ask the user only if a reset stays unknown) before resuming.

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
