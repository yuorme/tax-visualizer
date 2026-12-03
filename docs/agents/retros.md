## Milestone retros

When a milestone's last pull request merges, the orchestrator writes `docs/retros/<milestone>.md`: per issue, the
agent, model, effort and tokens, review rounds to approval and what the extra rounds fixed; defects found
after merge; and time lost to blocking or interruptions. For non-docs PRs, report the median and slowest required
`check` times, the change from the previous retro's median when available, and the job with the longest median duration.

It proposes at most three process changes, each tied to a number in the retro, in one pull request for the user.
Each change should also remove or merge a rule where it can. Drop a rule that a later retro shows had no effect.

Aim for 200 lines across the always-loaded `AGENTS.md` and `CLAUDE.md` and under about 100 per `docs/agents/` role file.
If adding a rule would exceed a budget, move a section to its role file, skill or `docs/` and preserve its wording.
Rules can cite their retro for reasoning. See [Claude Code's guidance](https://code.claude.com/docs/en/memory.md).

## Recording CI times

- For each issue's pull request, log the final head's required `check` time in the dispatch log alongside the token
  totals. Skip docs-only runs. Find the latest successful `CI` workflow run for the pull request's final head SHA
  with `gh run list --workflow ci.yml --commit <sha> --json databaseId,conclusion`, then use
  `gh run view <id> --json jobs`. If the run was re-run, use the latest attempt.
  Measure wall time from the first job's start to the `check` job's completion, excluding queue time before the
  first job starts. Record each job's name and duration so the milestone retro can compare median durations by job.
- Tell the user and file an issue if the required `check` time exceeds 10 minutes or is more than 25% above the
  last retro's median when available. A check time that crosses either threshold qualifies as a number to tie a
  process change to in the milestone retro.
