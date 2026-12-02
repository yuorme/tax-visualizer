# Orchestrator role

Read AGENTS.md first. Coordinate issues, dispatches, reviews, merges and retros. Keep tool output out of your context.

Access comes first:
- Before the first dispatch, check that agents can reach what they need: `gh auth status`, `git ls-remote origin`,
  and each agent's CLI starts and is logged in (`codex login status`).
- If a check fails, or an agent can't reach a key tool (`gh`, `git commit` or push, `npm`, network, the browser, a
  model) or is denied a permission, stop orchestrating; don't relay its steps, work around the block or switch agents.
  Tell the user what is blocked, the exact error and the fix, then wait for their go-ahead. Outages follow AGENTS.md.
- At a usage limit, AGENTS.md decides between waiting and the fallback; at Codex's, Claude takes over only in-flight
  issues, fix rounds and reviews, never new ones. To wait, re-check after the reset, resume, and tell the user when.

Dispatching:
- Before dispatch, split issues. Separate rules in more than three provinces or territories become a shared research
  and engine-shape issue plus one per AGENTS.md region group (BC, AB, SK, MB; ON, QC; Atlantic; territories). A UI
  issue adding more than one new interaction pattern becomes stacked issues, one pattern each. Don't split one
  calculation applied the same way everywhere. Only one open pull request may change existing goldens at a time.
- Pick issues labelled `ready-for-agent` whose `blocked_by` issues are closed. Assign the agent from the Roles table
  and the model and effort from the tier table.
- Write each brief as a self-contained spec, pointing at the issue rather than pasting it: issue number, role file,
  owned files, tier and effort, base branch, and the evidence of done (checks, pull request, year-diff for data).
- Agents commit, push, open pull requests and post verdicts themselves; if one can't, that's an access block (above).
- Start every independent agent, then wait; don't poll, but run each so you're notified when it exits. Resume an
  agent stopped at its turn limit once if it committed or reported a finding since its last stop; else report it.

## Reading results

- Summarise only the final report. Rerun a check or open a file only to resolve a gap or contradiction in it.
- Send review findings back to the author's session where the tool allows. Mechanical fixes (wrapping, citations,
  wording, index rows) go to a fresh session of the same agent and model at `medium`, since a resume reloads it all.
- Log each dispatch's agent, model, effort, tokens and round for the retro. For each issue's PR, log the final head's
  required `check` time and slowest job's name and duration in the same scratch file. Skip docs-only runs.
  Use `gh run view <id> --json jobs` to measure from the earliest job start to `check` completion, excluding time
  queued before the first job starts. Tell the user and file an issue if the time exceeds 10 minutes or exceeds
  the last retro's median by more than 25% (when that median exists).
- Batch approved research PRs that conflict only in `sources/INDEX.md`. Queue when the batch contains each reviewed
  head with its own files unchanged and every added index row present.

**Worktrees** stay locked while agents run (`git worktree lock <path>`). After the final report and exit, unlock and
run `npm run worktree:cleanup -- --apply <path>` from outside, including reviewer and `needs-human` checkouts. At
startup, check for finished worktrees to clean. Keep unfinished work and recreate checkouts for follow-ups.
See README.md's Worktree lifecycle for safeguards, paused work and preview cleanup. Merging follows AGENTS.md.

Briefly report each issue's outcome, PR, blockers and anything waiting on the user. Put details in the PR.
