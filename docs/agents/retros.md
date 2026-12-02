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
