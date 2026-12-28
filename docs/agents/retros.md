## Milestone retros

A full retro is due at [session end](../../CLAUDE.md#session-length), when a milestone's last PR merges, or at
25 counted merges, whichever comes first ([M12](../retros/milestone-12-part-3.md)). At the cap, start the retro
immediately and hold new issues until its PR is open.
Count PRs merged in this repo after the previous retro started, excluding all Markdown-only PRs.
Each retro covers merges through its start. PRs merged while it awaits approval count toward the next retro.
If session end is the only trigger and the session had fewer than five counted merges, you can carry its work
forward to the next retro. Record the work in the handoff.
Write `docs/retros/<milestone>.md` or the next part for an in-progress milestone, such as `milestone-13-part-2.md`.

Per issue, record the agent, task class, model ID, effort, tokens, rounds to approval and what extra rounds fixed, plus
post-merge defects and time lost to blockers or interruptions. For non-docs PRs, report median and slowest
required `check` times, the change from the last retro's median when available, and the slowest job by median.

The orchestrator writes the retro and a fresh reviewer always reviews it before the user merges it. Process changes
get the closest check because they steer every later session. For each one the reviewer recomputes the evidence, asks
whether the rule would have prevented the cost and follows [step 8](reviewer.md).

Propose only the process changes the evidence justifies, usually one to five and none if nothing does. Put them in one
PR for the user, each tied to a number in the retro. Be parsimonious: edit or merge an existing rule before adding one,
and remove or merge a rule with each change where you can. The user can lift the cap.
Drop a rule that a later retro shows had no effect.

Aim for 200 lines across `AGENTS.md` and `CLAUDE.md` and under about 100 per `docs/agents/` role file.
If adding a rule would exceed a budget, move a section to its role file, skill or `docs/` and preserve its wording.
Rules can cite their retro for reasoning. See [Claude Code's guidance](https://code.claude.com/docs/en/memory.md).

## Recording CI times

- After every non-docs merge, find the latest successful full `CI` run on the final PR head with
  `gh run list --workflow ci.yml --commit <sha> --json databaseId,conclusion`. Skip cancelled runs and heads
  superseded by branch updates. Use `gh run view <id> --json jobs` for the latest attempt.
- In the dispatch log alongside tokens, record the run ID, elapsed time from first job start through required
  `check` completion (including waits between jobs), each job's name and duration, and the slowest job.
  Flag any job over eight minutes even if the full run stays under ten. Track late starts separately from runtime.
- At each dispatch round compare the median of the last five full runs with the ten-minute soft cap.
  On the first breach, tell the user, file or reopen a CI-speed issue with a milestone and give it the next
  free coder slot ahead of feature work. A slowdown affects every PR.
- Also tell the user and track any single run more than 25% above the last retro's median, when available,
  in a new or existing issue. Either threshold breach can support a retro process change.
- For test-infrastructure PRs, compare the candidate and each performance-sensitive fix with the median of
  recent successful full runs of the same scope and comparable test inventory. Report run IDs, sample size,
  total runner-minutes for the affected jobs and elapsed time through `check` separately. Explain queue delays
  and any coverage differences. If no comparable sample exists, say so before claiming a saving.
