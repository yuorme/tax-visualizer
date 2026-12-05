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
Create and lock the worktree (`git worktree add .claude/worktrees/<name> -b <branch> origin/main`), write the brief to
`<scratchpad>/<name>.md`, and start Codex in a `run_in_background` Bash call so you're notified on exit, never polling:
`fnm exec --using=26 codex exec --approve-for-me -m <id> -c model_reasoning_effort='"<level>"'
-c model_auto_compact_token_limit=350000 -c sandbox_workspace_write.network_access=true -C <worktree>
-o <scratchpad>/<name>.out - < <scratchpad>/<name>.md > <scratchpad>/<name>.log 2>&1`, with the model and effort
from AGENTS.md. With network on, Codex runs `npm ci`, `gh`, `git push` and `fetch-source` and escalates `git commit`
and browser commands, so its brief has it do its own git, pull request and verdict steps. Read only `<name>.out`;
`grep -m1 'session id'` and `grep -A1 'tokens used'` on `<name>.log` give the rest (a running total once resumed).
Send review fixes to the same session from inside the worktree: `codex exec resume <id>` with the same `-m`, `-c`
and `-o` flags plus `-c approval_policy='"on-request"' -c approvals_reviewer='"auto_review"'` (no `--approve-for-me`
or `-C`). Codex reviews start a fresh session with `docs/agents/reviewer.md` in one persistent detached review
worktree, checking out each head so `node_modules` survives; Claude reviews get no pre-made worktree, since the
harness gives the reviewer agent its own. A UI review must run the browser steps itself. Don't use the plugin's `task` command (approvals off) for issue work or
reviews; `/codex:rescue` is for an ad-hoc second opinion in the current checkout.

When PRs await merge, start `npm run watch:prs` with a `run_in_background` Bash call so its exit wakes the session.

## Usage limits
Run `npm run limits` before each dispatch and fix round. Follow Claude's five-hour usage:

- Below 95%, continue normally. Opus reviews also require seven-day usage below 90%.
- From 95% to below 100%, handle merges and finished results only. Save the handoff and start one background
  `npm run wait:limits`.
- At 100% (extra-usage credits), pause all new tasks, including Codex dispatches and fix rounds. Run only the wait.
  Acknowledge notifications in one line and handle them after reset.

Near the top, start only short jobs: a running subagent keeps going into credits.

At 95% or higher Codex weekly usage, hold Codex dispatches and fix rounds. If the Claude wait is idle, start a
background Bash call that sleeps until the Codex weekly reset plus 60 seconds, then runs `npm run limits`.
Either wait replaces the hourly check-in. Recheck both windows on wake before resuming.

## Permissions
`.claude/settings.json` allows `gh pr merge *`. If auto mode denies a merge, the rule is missing: tell the user rather
than working around it; you may not edit your own permissions. Committing that file on a branch and switching back
to `main` drops the rule from the working copy until that pull request merges.
