# Dispatching Codex

Codex uses `.codex/hooks.json` and the active sandbox and approvals. Files in `.claude/` do not configure
its tools, isolation or permissions. Request escalation when needed and resume the assigned work after approval.
Workers can go straight to [Local validation](#local-validation).

## Planning and waits

The [repo rules](../../CLAUDE.md#usage-limits) specify the task class and role. The planner’s table
(`~/.quota-router.toml`, replaced in full by a repo table if present) sets models, efforts and tiers.
The `model-selection-aa` skill derives the table from dated Artificial Analysis Intelligence Index scores,
API costs, effective costs on the owner’s plans and our measured results. The owner approves each table change.
Rerun the skill when a model or effort is released, a price, plan or temporary allowance changes or ends,
the benchmark version changes or our results disagree with it.

Run `quota-router plan --role <role> [--exclude <id>]... --json` with exact IDs from the active table.
Outside the repo pass `--project ~/.quota-router.toml`. Let the table’s tiers decide fallback order.
Until tiers exist, on the first pass exclude every candidate for this role whose provider the active table marks
as last resort. Pass `--exclude` once per distinct model ID, exactly as listed. If in doubt, pause and ask the owner.
Retry without those exclusions only if
the first pass returns no `run` and the work cannot wait. Keep role, review and usage restrictions on both
passes. Dispatch only on an eligible `run`. Wait for approval before substituting a model and replan.

Before accepting a plan or adding candidates, check pairing and availability. Wait for a usage-paused review
slot or when no reviewer qualifies. If a reset is only a few hours away and nothing depends on the work, wait.
Otherwise replan with unavailable models excluded if a service is down, its plugin fails or its limit will
outlast the deadline. Preserve the paired slots. Record the wait or fallback.

For `wait`, `hold` or `veto`, report the reasons. Inspect eligible candidates in `considered` across passes.
Keep paused slots open. Schedule the earliest applicable `wait_until` (the paused candidate’s for a reserved
slot). On Codex use a one-shot scheduler. On Claude Code reuse a matching `CronList` entry or call
`CronCreate` in local time with `recurring: false`.
For a concurrency wait with null `wait_until`, replan when a running job ends. Use whichever trigger comes first.
At check-ins run `quota-router advise` and replan suggested reroutes under the same restrictions.

Run `quota-router log-job start --provider P --model M --role R`. Record the ID, cumulative usage and cache
reads in the dispatch log.
Close completed, failed and cancelled jobs with `quota-router log-job end <id>`. Add `--tokens N` only for
this job’s known increment.

## Launching Claude Code from Codex

In the agent’s assigned worktree, run `claude -p --agent <role> --model <cli-id> --effort <level>` with the brief
on stdin. Use the active table’s CLI model ID and the planned effort. If the harness cannot honor the plan,
treat that route as unavailable and follow [Planning and waits](#planning-and-waits).

## Launching Codex

Create and lock the worktree (`git worktree add .claude/worktrees/<name> -b <branch> <base>`, `origin/main` or the
stack parent) and write the brief to `<scratchpad>/<name>.md`. For agents and merge watchers use background
process completion notifications on Codex or Bash with `run_in_background` on Claude Code. Never poll.
Launch Codex with the planned model and effort.
`fnm exec --using=26 codex exec --approve-for-me -m <id> -c model_reasoning_effort='"<level>"'
-c model_auto_compact_token_limit=350000 -c sandbox_workspace_write.network_access=true -C <worktree>
-o <scratchpad>/<name>.out - < <scratchpad>/<name>.md > <scratchpad>/<name>.log 2>&1`.
Codex runs `npm ci`, `gh`, `git push` and `fetch-source` and escalates commits and browser commands.
Assign it the git, pull request and verdict steps. Read only `<name>.out`;
`grep -m1 'session id'` and `grep -A1 'tokens used'` on `<name>.log` give the rest. That total runs across resumes:
close each resumed job with `--tokens` set to the new total minus that same session's total at its last close. If
either reading is missing, close without `--tokens` ([M12](../retros/milestone-12-part-2.md)).
For fix rounds, follow [orchestrator.md](orchestrator.md). When reusing a Codex author session,
run `codex exec resume <id>` inside its worktree with the planned `-m`, `-c`
and `-o` flags plus `-c approval_policy='"on-request"' -c approvals_reviewer='"auto_review"'` (omit `--approve-for-me`
and `-C`). Codex reviews start a fresh session with `docs/agents/reviewer.md` in the persistent detached worktree
`.claude/worktrees/rev-codex` (this session only, one at a time); any other Codex review uses a temporary detached
worktree; Claude reviews use the harness's. A UI review runs the browser steps itself. Don't use the plugin's `task`
command for issue work or reviews; `/codex:rescue` is for an ad-hoc second opinion in the current checkout.

When PRs await merge, start `npm run watch:prs` in the background.

## Naming background jobs

Name each background job (Bash `description`, subagent description) `<task> <ref> <model>-<effort> — <brief>`, e.g.
`watch PR#1011 - — merge queue`. Choose `code`, `fix`, `data`, `review`, `exp`, `report`, `research`, `watch` or `test`.
Use `PR#N` once a pull request exists, else `I#N`, else `-`. Use the short name of the planned model.
Effort is `lo`, `md`, `hi`, `xh` or `mx`. Watchers and scripts without a model use `-` for `<model>-<effort>`.
Keep the brief to five words or fewer.

## Local validation

All sessions on the host share two slots for `npm run check`, `check:us`, `check:ca` and `npm test`.
Count `check:auto` once when it selects any of these. Docs and targeted checks need no slot.
Before starting a suite, claim one slot by creating `/tmp/tax-visualizer-check-1` or `/tmp/tax-visualizer-check-2`
with atomic `mkdir` (no `-p`). Record the session and PID inside. If both are occupied, defer until a slot
is released. The holder removes its record and directory on exit, including failure. Only one designated session
per host may reclaim stale slots after rechecking that the recorded PID and its suite have stopped.

## Dispatching agy

Use `<model>-<effort>` for agy dispatch and the exact model ID alone for planner exclusions.
Set `--print-timeout 2h` or longer. Keep the [host slot](#local-validation) wait and checks in the foreground
within the agy session so it waits for their exit status. Include slot contention in the time allowance.

Give the agent a writable scratch directory and a focused diff or file list. Use single commands and inspect
denials when output is empty. Keep the original evidence accessible. After a denied tool call, confirm access
with a small probe after the [access block](orchestrator.md) is cleared and before retrying the job.

## Worktree lifecycle

Lock each worktree you create while its agent is active (`git worktree lock <path>`). After the final report
and process exit, unlock it and run `npm run worktree:cleanup -- --apply <path>` from outside it, including reviewer
checkouts (except `rev-codex`) and PRs awaiting `needs-human` merge. Keep unfinished work; recreate a checkout for
follow-ups. At session start, inspect leftover worktrees and clean only confirmed finished ones (except `rev-codex`),
and run `gh pr list --json number,isDraft,headRefOid,updatedAt,comments`. Check the initial verdict (both on
the same reviewed head for a pair). After fixes check the required delta verdict or permitted
[final approval](merge.md#merge-queue) on the current head.
Act on or report each missing decision and each draft untouched for a day.
See [Worktree lifecycle](../../README.md#worktree-lifecycle). Follow AGENTS.md and [merge procedures](merge.md).
