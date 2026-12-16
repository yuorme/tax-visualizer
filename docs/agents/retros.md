## Milestone retros

A full retro is due when a milestone's last PR merges or 10–15 PRs have merged since the previous retro.
Count merged PRs in this repo after the previous retro's merge commit, excluding docs-only retro PRs.
The orchestrator starts the retro at 10 and gets it merged before a 16th counted PR merges.
Write `docs/retros/<milestone>.md` or the next part for an in-progress milestone, such as `milestone-13-part-2.md`.

Per issue, record the agent, model, effort, tokens, rounds to approval and what extra rounds fixed, plus
post-merge defects and time lost to blockers or interruptions. For non-docs PRs, report median and slowest
required `check` times, the change from the last retro's median when available, and the slowest job by median.

Propose up to three process changes in one PR for the user, each tied to a number in the retro. The user can lift
the cap. Remove or merge a rule where possible and drop rules a later retro shows had no effect.

Aim for 200 lines across `AGENTS.md` and `CLAUDE.md` and under about 100 per `docs/agents/` role file. At the limit,
move a section unchanged to its role file, skill or `docs/`. Rules can cite their retro for reasoning.
See [Claude Code's guidance](https://code.claude.com/docs/en/memory.md).

## Recording CI times

- Log each non-docs PR's final-head required `check` time with token totals in the dispatch log. Find the latest
  successful `CI` run with `gh run list --workflow ci.yml --commit <sha> --json databaseId,conclusion`.
  Use `gh run view <id> --json jobs` for the latest attempt. Measure from the first job's start to `check` completion
  and record each job's name and duration so the retro can compare job medians.
- Tell the user and file an issue if the required `check` time exceeds 10 minutes or is more than 25% above the
  last retro's median when available. Either threshold breach can support a retro process change.
