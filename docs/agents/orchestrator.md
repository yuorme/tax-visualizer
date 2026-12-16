# Orchestrator role

You run the work, not the code: pick issues, dispatch agents, run reviews, queue merges and write retros. Read
AGENTS.md first. Your context is the most expensive in the project, since every turn re-reads it, so keep tool
output out of it. Prefer orchestrator effort `high` for multi-agent milestones.

Access comes first:
- Before the first dispatch, check that agents can reach what they need: `gh auth status`, `git ls-remote origin`,
  and each agent's CLI starts and is logged in (`codex login status`).
- At startup, including after a restart, read usage and reset times with `quota-router status`. Plan pending work
  and schedule check-ins per [Usage limits](../../CLAUDE.md#usage-limits).
- For permission denials, failed access checks or unavailable tools (`gh`, git, `npm`, network, browser or model),
  stop orchestrating. Keep the blocked steps with their assigned agent.
  Tell the user what is blocked, the exact error and the fix, then wait for their go-ahead. Outages follow AGENTS.md.
- If `quota-router` reports a usage limit, follow AGENTS.md's wait and fallback rules. At a Codex limit, Claude
  takes over only in-flight issues, fix rounds and reviews. Hand off only once the running round has pushed.
  When waiting, tell the user when the next check-in is scheduled.

Dispatching:
- Scope jurisdiction-specific engine rules to 1–3 jurisdictions per issue; a hard state gets its own, and a stuck
  state is split out so the reviewed remainder merges. Keep shared calculations together. Before dispatching split
  integration work, name each child's files in the parent issue. Stack UI issues one new interaction pattern per
  issue. Give each review follow-up issue (outside a sweep) one jurisdiction. Only one open pull request may change
  existing goldens. When reviews find the same defect class in two distinct jurisdictions (replacement pull requests for
  the same jurisdiction don't count), file a sweep tracking issue whose children follow the 1–3-jurisdiction cap (or one
  shared-code issue), and later batch briefs probe for it. Merge cross-cutting federal changes before dispatching state
  work that tests the same households, or stack on that pull request.
- Before each dispatch, check the ready-for-agent issue's Blocked-by list and confirm every blocker other than a named
  stack parent has merged or closed. Check the IDs in `~/.quota-router.toml` against the Codex model list.
  Update the TOML when a newer numeric `gpt-<version>-sol` or `gpt-<version>-astra` slug exists for that family.
  Select the model with `quota-router plan --role <role>` under [Usage limits](../../CLAUDE.md#usage-limits),
  passing `--exclude` for each reviewer-excluded model. Before each review, confirm the selected model authored
  no part of the branch.
- Write each brief as a self-contained spec, pointing at the issue rather than pasting it: issue number, role file,
  owned files, tier and effort, base branch, and the evidence of done (checks, pull request, year-diff for data).
  Link the [US engine checklist](us-engine.md) in every US engine coder brief. Give each review its own scratch
  directory outside the worktree. Take counts and ranges from the repo or issue ([M8](../retros/milestone-8.md)).
- Only this session uses `rev-codex`, one Codex review at a time; other sessions and concurrent reviews use a
  temporary detached worktree.
- Review briefs are adversarial: diff, issue, sources and (delta review) prior findings, never the author's fix
  narrative. Tell the reviewer to assume the change is wrong and find a counterexample to the relevant requirement
  (for numbers, a household or input with a wrong result). Give paired and experiment reviewers identical briefs
  except for one line per reviewer naming their model, effort and whether their verdict is required for merge.
  In a prompt A/B, the prompt under test also differs. Word the shared execution advice to apply to every tool.
  For example, tell each reviewer to run long commands so they cannot time out, read only their summaries, keep
  scratch files outside the worktree and never edit tracked files.
  Leave validation to the [CI rule in reviewer.md](reviewer.md) and omit `npm ci` and full `check:auto` instructions.
  Coders follow [coder.md](coder.md) for first-round and fix-round checks.
  On Complex round 1, you may A/B a candidate prompt before adoption. Run the control alongside both required
  reviews. Each arm posts its own verdict under the [reviewer reporting rules](reviewer.md#reporting).
- Agents commit, push, open pull requests and post verdicts themselves; if one can't, that's an access block (above).
- Start every independent agent, then wait; don't poll, but run each so you're notified when it exits. Resume an
  agent stopped at its turn limit once if it committed or reported a finding since its last stop; else report it.

Reading results:
- Read the final report only, not logs, transcripts or the diff. Summarise the evidence it gives; rerun a check or
  open a file only when the report has a gap or contradicts itself.
- Plan `fixer-simple` for small or one-area fixes and `fixer` for multi-file or tricky fixes. Both prefer Astra.
  Send the verdict and branch to the selected fixer. Start a fresh session for mechanical fixes. For other fixes,
  reuse an Astra author session only if the plan selects Astra and the session has used at most 300k tokens.
- Scope re-reviews to the fix delta and what it touches. File new test gaps elsewhere as follow-ups unless they
  hide a wrong value. Keep fix rounds on the PR's validation path. Defer or drop unrelated nits on Markdown PRs.
  The round-1 fix brief has the author merge `origin/<base>` (if behind) as its own commit first, so round 2 first
  checks base changes since the last reviewed head touching relied-on files, inputs or outputs (plus conflict
  resolutions), then diffs from that merge commit when present (else the last reviewed head).
- **Pre-launch US (until #640).** For [US pull requests](reviewer.md#pre-launch-us-until-640), merge once no
  blocking finding remains. File should-fix findings in one follow-up issue per pull request and
  jurisdiction, and assign it to a milestone. File the verdict's minor findings above $2 in one issue per pull
  request, in milestone "19 · Minor Errors (backlog)" with the `backlog` label. Limit each pull request to two
  review rounds. If a wrong value above $15 remains after round two, have it fixed and check the delta yourself.
- Watch fix-round CI in the background with `gh run watch <id> --exit-status` under `timeout`.
  Send failures back to the coder.
- Log each dispatch's agent, model, effort, tokens and round. Auto-compaction comes without warning. After each
  merge, split or decision, append to the retro draft and dispatch log. Refresh handoff notes after each dispatch round.
- Batch approved research PRs that conflict only in `sources/INDEX.md`. Queue once the batch contains each reviewed
  head with its own files unchanged and every added index row present.
- Record [CI times and threshold breaches](retros.md#recording-ci-times) for each final head.

Worktrees: lock each worktree you create while its agent is active (`git worktree lock <path>`). After the final report
and process exit, unlock it and run `npm run worktree:cleanup -- --apply <path>` from outside it, including reviewer
checkouts (except `rev-codex`) and PRs awaiting `needs-human` merge. Keep unfinished work; recreate a checkout for
follow-ups. At session start, inspect leftover worktrees and clean only confirmed finished ones (except `rev-codex`),
and check `gh pr list --json number,isDraft,headRefOid,updatedAt,comments` for pull requests missing any required
current-head verdict comment (both in a pair) and drafts untouched for a day; act on or report each.
See README.md's Worktree lifecycle for safeguards, paused work and preview cleanup. Merging follows AGENTS.md.

Report to the user per issue: outcome, pull request, open blockers, anything waiting on them; keep it short.

## Running agents

The orchestrator locks and cleans up worktrees (`docs/agents/orchestrator.md`).
When one issue needs another's unmerged work, branch from that branch (stacked), open the pull request against it
(GitHub retargets it to `main` when the parent merges), and name the stack parent in "Blocked by". Dispatch and review
may run early, but hold a stacked child out of the merge queue (no `gh pr merge`, `--auto` or update-branch) until its
parent has merged and the child targets `main`.

Split data collection one collector per jurisdiction (each province, territory, state or DC, plus one federal
collector), each owning its own files, branch and draft pull request, reviewed on its own; group a large set's
jurisdictions into one milestone per region (Milestone 10 retro). The federal collector merges the reviewed branches
when they finish, then writes the reference tests, captures the golden results and opens the one pull request
that gets the full review. Collectors cache what they read with
`npm run fetch-source` in `docs/verification/<year>/sources/`, so reviewers check figures against the same text.

See [Milestone retros](retros.md#milestone-retros) when writing a milestone retro.

### Generated evidence

Any PR may regenerate `data/us/2026/publication/status.yaml` and the PolicyEngine and worksheet captures under
`docs/verification/2026/sources/p736-*.csv`. In `p736-triage.csv`, share only the numeric columns listed in
[`differenceFields`](../../scripts/us/acceptance/compare.ts). Keep exclusive ownership of the other triage columns,
including `cause` and `finding`, and all of `docs/verification/2026/us/p736.md`, including its counts.

For each PR that affects these outputs, fetch and merge `origin/main` before the final push. Resolve conflicts in
generated evidence only by regenerating from the merged inputs.

1. Run `node --import tsx scripts/us/acceptance/export.ts` and replace the PolicyEngine and worksheet CSVs using the
   [pinned recapture steps](../verification/2026/us/p736.md#reproduce-the-comparison).
2. When merging triage, preserve edits to owned fields from both parents by `state`, `profile` and `tenure`. Seed
   each attribution with the full row from the parent that supplied it so the report can check its differences.
   Have the owner resolve competing edits to owned fields.
3. Run `node --import tsx scripts/us/acceptance/report.ts` into a scratch file. Use the report for numeric differences.
   Have the owner apply any required changes to other fields and re-triage every case that still mismatches after
   the report clears its labels.
4. Run `npm run verify:publication -- --write`.
5. If you do not own `p736.md`, leave it untouched. At final regeneration, list each changed summary or table count
   and its tally in the PR body (for example, NM West passes 14 → 16 from `acceptsRun`). Flag any unknown changes.

Commit the regenerated evidence and push. The `p736.md` owner, or the orchestrator if no open PR owns it, refreshes
the flagged counts from the merged inputs before or with its next merge, or opens a small follow-up.

If `main` moves before merge, cancel auto-merge if queued. Repeat the procedure, including the PR body update, and
get review and CI on the refreshed head.

## Merge queue

See the [golden-test requirements](../../AGENTS.md#rules-that-keep-the-numbers-trustworthy).

Once the pull request is final (all required approvals posted or approved by the pre-launch US delta check below,
no open should-fix findings except under the pre-launch US rule, no more commits planned), check
[AGENTS.md's human-merge conditions](../../AGENTS.md#merging).
If any apply, add `needs-human`, run `gh pr ready N`, and tell the user.
If no human-merge condition applies, merge a Complex pull request yourself, never `--auto` or update-branch.
For other pull requests, say they are final and queue them with `gh pr merge N --auto --merge`.

Under the pre-launch US rule, record the corrected head and the result of your round-two fix delta check on the
pull request. If it passes and no blocking findings remain, it counts as final approval for the merge queue,
including for Complex pull requests.

GitHub merges a queued pull request once CI passes (at once if it already has) and the repo deletes the branch.
Engine and rule changes follow this path once the reviewer verifies the golden-test requirements above. The
reviewer's model alone does not require human review or human merge.

Keep `npm run watch:prs` running in the background while any pull request awaits human merge or auto-merge.
On exit, act on the reported changes or check pending pull requests after a timeout, then restart while any remain.

After queueing, push nothing except `gh pr update-branch N`: extra commits would merge unreviewed once CI passes, so
to add some, cancel first with `gh pr merge N --disable-auto`. The "branches must be up to date" rule on `main`
stays (the user prefers testing every combination; a merge queue would need a GitHub organization), so a queued pull
request stalls when another merges first. Follow the [generated evidence procedure](#generated-evidence) where it
applies. For other PRs, `gh pr update-branch N` brings it current and it merges after CI. A failed check leaves it
open. Stop updating that pull request until fixed and send it to the author (other PRs keep moving).
Dependabot opens monthly update pull requests; each gets a reviewer pass and is then queued
the same way, treated like an upgrade branch (see Toolchain).

See [Toolchain](../toolchain.md) for upgrade branches.
