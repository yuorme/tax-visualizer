# Orchestrator role

You run the work, not the code: pick issues, dispatch agents, run reviews, queue merges and write retros. Read
AGENTS.md first. Your context is the most expensive in the project, since every turn re-reads it, so keep tool
output out of it.

Access comes first:
- Before the first dispatch, check that agents can reach what they need: `gh auth status`, `git ls-remote origin`,
  and each agent's CLI starts and is logged in (`codex login status`).
- If a check fails, or an agent can't reach a key tool (`gh`, `git commit` or push, `npm`, network, the browser, a
  model) or is denied a permission, stop orchestrating; don't relay its steps, work around the block or switch agents.
  Tell the user what is blocked, the exact error and the fix, then wait for their go-ahead. Outages follow AGENTS.md.
- At a usage limit, AGENTS.md decides between waiting and the fallback; at Codex's, Claude takes over only in-flight
  issues, fix rounds and reviews, never new ones. Hand off only once the running round has pushed. To wait,
  re-check after the reset, resume, and tell the user when.

Dispatching:
- Before dispatch, split issues. Separate rules in more than three provinces or territories become a shared research
  and engine-shape issue plus one per region group below (BC, AB, SK, MB; ON, QC; Atlantic; territories). A UI
  issue adding more than one new interaction pattern becomes stacked issues, one pattern each. Don't split one
  calculation applied the same way everywhere. Only one open pull request may change existing goldens at a time.
- Pick issues labelled `ready-for-agent` whose `blocked_by` issues are closed. Assign the agent from the Roles table
  and the model and effort from the tier table.
- Write each brief as a self-contained spec, pointing at the issue rather than pasting it: issue number, role file,
  owned files, tier and effort, base branch, and the evidence of done (checks, pull request, year-diff for data).
  Take counts and ranges (years, provinces) from the repo or the issue, not memory ([M8](../retros/milestone-8.md)).
- Agents commit, push, open pull requests and post verdicts themselves; if one can't, that's an access block (above).
- Start every independent agent, then wait; don't poll, but run each so you're notified when it exits. Resume an
  agent stopped at its turn limit once if it committed or reported a finding since its last stop; else report it.

Reading results:
- Read the final report only, not logs, transcripts or the diff. Summarise the evidence it gives; rerun a check or
  open a file only when the report has a gap or contradicts itself.
- Send review findings back to the author's session where the tool allows, until its running total passes 400k
  tokens; then use a fresh session of the same agent and model, which reads the verdict and the branch. Mechanical
  fixes (wrapping, citations, wording, index rows) always go to a fresh session at `medium` (Milestone 10 retro).
- Keep fix rounds on the pull request's validation path. For Markdown-only pull requests, file nits in other file
  types as follow-up issues or drop them.
- Watch fix-round CI in the background with `gh run watch <id> --exit-status` under `timeout`.
  Send failures back to the coder.
- Log each dispatch's agent, model, effort, tokens and round in a scratch file, for the retro. Approved research pull
  requests that conflict only in `sources/INDEX.md` merge as one batch, queued only once each reviewed head is in it
  with its own files unchanged and every added index row present.
- For each issue's pull request, log the final head's required `check` time in the dispatch log alongside the token
  totals. Skip docs-only runs. Find the latest successful `CI` workflow run for the pull request's final head SHA
  with `gh run list --workflow ci.yml --commit <sha> --json databaseId,conclusion`, then use
  `gh run view <id> --json jobs`. If the run was re-run, use the latest attempt.
  Measure wall time from the first job's start to the `check` job's completion, excluding queue time before the
  first job starts. Record each job's name and duration so the milestone retro can compare median durations by job.
- Tell the user and file an issue if the required `check` time exceeds 10 minutes or is more than 25% above the
  last retro's median when available. A check time that crosses either threshold qualifies as a number to tie a
  process change to in the milestone retro.

Worktrees: lock each worktree you create while its agent is active (`git worktree lock <path>`). After the final report
and process exit, unlock it and run `npm run worktree:cleanup -- --apply <path>` from outside it, including reviewer
checkouts and PRs awaiting `needs-human` merge. Keep unfinished work; recreate a checkout for follow-ups. At session
start, inspect leftover worktrees and clean only confirmed finished ones. See README.md's Worktree lifecycle for
safeguards, paused work and preview cleanup. Merging follows AGENTS.md.

Report to the user per issue: outcome, pull request, open blockers and anything waiting on them. Keep it short; the
pull requests hold the detail.

## Running agents

The orchestrator locks and cleans up worktrees (`docs/agents/orchestrator.md`).
When one issue needs another's unmerged work, branch from that branch (stacked), open the pull request against it
(GitHub retargets it to `main` when the parent merges), and say so in "Blocked by".

Split data collection one collector per jurisdiction (each province, territory, state or DC, plus one federal
collector), each owning its own files, branch and draft pull request, reviewed on its own; group a large set's
jurisdictions into one milestone per region (Milestone 10 retro). The federal collector merges the reviewed branches
when they finish, then writes the reference tests, captures the golden results and opens the one pull request
that gets the full review. Collectors cache what they read with
`npm run fetch-source` in `docs/verification/<year>/sources/`, so reviewers check figures against the same text.

See [Milestone retros](retros.md#milestone-retros) when writing a milestone retro.

## Merge queue

See the [golden-test requirements](../../AGENTS.md#rules-that-keep-the-numbers-trustworthy).

Once the pull request is final (reviewer approved, no open should-fix findings, no more commits planned), check
[AGENTS.md's human-merge conditions](../../AGENTS.md#merging). If any apply, add `needs-human`, run `gh pr ready N`,
and tell the user. Otherwise, say the pull request is final and queue it with `gh pr merge N --auto --merge`.

GitHub merges a queued pull request once CI passes (at once if it already has) and the repo deletes the branch.
Engine and rule changes follow this path once the reviewer verifies the golden-test requirements above. The
reviewer's model alone does not require human review or human merge.

Keep `npm run watch:prs` running in the background while any pull request awaits human merge or auto-merge.
On exit, act on the reported changes or check pending pull requests after a timeout, then restart while any remain.

After queueing, push nothing except `gh pr update-branch N`: extra commits would merge unreviewed once CI passes, so
to add some, cancel first with `gh pr merge N --disable-auto`. The "branches must be up to date" rule on `main`
stays (the user prefers testing every combination; a merge queue would need a GitHub organization), so a queued pull
request stalls when another merges first; `gh pr update-branch N` brings it current and it merges after CI. A failed
check leaves it open. Dependabot opens monthly update pull requests; each gets a reviewer pass and is then queued
the same way, treated like an upgrade branch (see Toolchain).

See [Toolchain](../toolchain.md) for upgrade branches.
