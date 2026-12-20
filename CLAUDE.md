@AGENTS.md

# Claude Code notes

## Your part
As orchestrator, delegate even quick jobs. The Roles table names the primary agent. Follow
[Usage limits](#usage-limits) to dispatch the provider, model and effort selected by `quota-router plan`.

## Claude subagents
`.claude/agents/` registers `coder`, `data-collector`, `reviewer` and `experimenter`. The harness creates each
worktree, so name the base in the brief. Agent bodies and `.claude/skills/` only point at `docs/agents/`,
so rules go there. When the plan selects Claude Code, use the subagent for the role and pass the planned `model`
and `effort` on every Agent call. Frontmatter and tool settings supply defaults. Include the absolute
[local registry](docs/agents/experimenter.md#local-registry) path in each experimenter brief.

## Dispatching Codex
Follow [Codex dispatch](docs/agents/dispatch.md) for worktrees, launch, resume and merge watchers.

## Usage limits
_Orchestrator only; reviewers and coders skip this section._
Use `quota-router status` for usage and reset times at startup, after restarts and at check-ins.
`quota-router` enforces `stop_at`, the orchestrator floor and concurrency in `~/.config/quota-router/config.toml`.

1. Plan each dispatch or fix round among eligible models for the job or paired slot. From the repo, run
   `quota-router plan --role <role> [--exclude <model>]... --json`. Elsewhere, pass `--project ~/.quota-router.toml`.
   Until [strict tiers](https://github.com/yuorme/quota-router/issues/23) land,
   start with `--exclude opus --exclude sonnet --exclude claude-opus-5-5` (keep agy's Opus for `reporter`).
   Use exact configured IDs.
   For paired reviews, exclude the other slot's model under all its configured IDs on every planning pass.
2. Plan each paired slot separately. Before acting on any `run` or expanding eligibility, apply AGENTS.md's pairing
   and [usage-wait rules](AGENTS.md#when-an-agent-or-model-is-out). Whenever they pause dispatch, keep the slot open
   and schedule a recheck at the paused candidate's `wait_until` in `considered`, or on job completion for a
   concurrency wait. On `run`, use the selected provider, model and effort subject to the user-approved
   [experiment override](docs/agents/experimenter.md#before-dispatch). Add eligible Claude Code models only if pass one
   yields no `run` and the work cannot wait. Keep usage and review exclusions in force.
3. On `hold`, `veto` or `wait`, report the reasons and inspect eligible candidates in `considered` across passes.
   Schedule a one-shot check-in at the earliest dated `wait_until`. Reuse a matching `CronList` entry or use
   `CronCreate` in local time with `recurring: false`. Also re-plan when a running job ends if any candidate waits
   on concurrency (`wait` with null `wait_until`). When both triggers exist, re-plan on whichever fires first.

If the binary is missing or the planner exits 2, pause dispatch and run `quota-router doctor`. Report its output
or the exact error to the user and ask how to proceed. Dispatch requires a `run` decision from the planner.

Log the ID from `quota-router log-job start --provider P --model M --role R`, cumulative totals and cache reads
in the dispatch log. Close completed, failed and cancelled jobs with `quota-router log-job end <id>`. Add
`--tokens N` for this job's increment only when known. At check-ins run `quota-router advise` and re-plan hot/cold
reroutes with the same limits and review exclusions.

## Permissions
`.claude/settings.json` allows `gh pr merge *`. If auto mode denies a merge, the rule is missing: tell the user rather
than working around it; you may not edit your own permissions. Committing that file on a branch and switching back
to `main` drops the rule from the working copy until that pull request merges.

## Session length
_Orchestrator only; reviewers and coders skip this section._
Count every compaction, auto or manual, including each "This session is being continued…" summary, and update the
count in your handoff notes as soon as one appears. A fresh user-started session counts from 0 (old counts: history).
In windows 1–3, save the handoff notes at each context reminder (340k and 365k tokens) and keep working.
In the fourth window (after compaction #3), stop starting issues, coder jobs, fix rounds and reviews at the first
reminder (340k). While context is intact, write the full [session retro](docs/agents/retros.md#milestone-retros)
and open its PR when due, then write the final handoff and wind down. Leave room to finish before auto-compaction near
387k because compacting a session you're about to clear wastes the retro's context. If compaction #4 happens
anyway, use the saved notes to finish the retro and handoff first in the fifth window, then wind down.

Let running jobs finish and collect their results without follow-up dispatch. Merge or queue PRs
already approved with green CI, and clean finished worktrees. Put the rest in the handoff (unstarted fix rounds and
reviews, `needs-human` PRs awaiting merge, the `watch:prs` watcher), each PR with its current head and next action,
then tell the user to start a fresh session. Coder fix-round sessions keep the 300k rule in
`docs/agents/orchestrator.md`; reviewer sessions always start fresh.
