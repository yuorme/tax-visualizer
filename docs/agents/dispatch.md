# Dispatching Codex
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
For fix rounds, follow [orchestrator.md](orchestrator.md). When reusing an Astra author session,
run `codex exec resume <id>` inside its worktree with the planned `-m`, `-c`
and `-o` flags plus `-c approval_policy='"on-request"' -c approvals_reviewer='"auto_review"'` (omit `--approve-for-me`
and `-C`). Codex reviews start a fresh session with `docs/agents/reviewer.md` in the persistent detached worktree
`.claude/worktrees/rev-codex` (this session only, one at a time); any other Codex review uses a temporary detached
worktree; Claude reviews use the harness's. A UI review runs the browser steps itself. Don't use the plugin's `task`
command for issue work or reviews; `/codex:rescue` is for an ad-hoc second opinion in the current checkout.

When PRs await merge, start `npm run watch:prs` with a `run_in_background` Bash call so its exit wakes the session.

Name every background job (the Bash `description`, a subagent's description) `<task> <ref> <model>-<effort> — <brief>`,
e.g. `review PR#1011 sol-xh — wave-2 integration arm A`. Task: `code`, `fix`, `data`, `review`, `exp`, `report`,
`research`, `watch` or `test`. Ref: `I#N` for an issue, `PR#N` for a pull request, `-` for neither. Model: `sol`,
`astra`, `neon`, `hydrogen`, `opus`, `sonnet` or `haiku`; effort: `lo`, `md`, `hi`, `xh` or `mx`. Brief: five words
or fewer.

## Local validation

All sessions on the host share two slots for `npm run check`, `check:us`, `check:ca` and `npm test`.
Count `check:auto` once when it selects any of these. Docs and targeted checks need no slot.
Before starting a suite, claim one slot by creating `/tmp/tax-visualizer-check-1` or `/tmp/tax-visualizer-check-2`
with atomic `mkdir` (no `-p`). Record the session and PID inside. If both are occupied, defer until a slot
is released. The holder removes its record and directory on exit, including failure. Only one designated session
per host may reclaim stale slots after rechecking that the recorded PID and its suite have stopped.

## Dispatching agy

Give the agent a writable scratch directory and a focused diff or file list. Use single commands and inspect
denials when output is empty. Keep the original evidence accessible. After a denied tool call, confirm access
with a small probe after the [access block](orchestrator.md) is cleared and before retrying the job.
