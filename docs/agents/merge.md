# Merge procedures

## Generated evidence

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

Every branch needs cold review and posted verdicts. For engine or rule changes the reviewer must verify the
[golden requirements](../../AGENTS.md#rules-that-keep-the-numbers-trustworthy). A reviewer’s model alone
never requires owner approval.

**Final fixes.** A fresh reviewer must approve any change to tax logic, even after round two. For a pre-launch
US-only PR after round two, the orchestrator may approve alone only for an exact replay on the unchanged
reviewed head or a tests-only change that weakens no case, assertion, tolerance or coverage. Record the reviewed
and final SHAs, what changed, the replay results and the decision on the PR. A checker supplies evidence only.
All other fixes need a fresh review of the changes. No exception waives initial reviews, blockers, CI or owner merge.

A final PR has all required approvals posted and no planned commits. No blockers or open should-fixes
remain except should-fixes deferred under the [pre-launch US-only rule](us-engine.md#pre-launch-us-until-640).
Check [owner merge conditions](../../AGENTS.md#merging) first.

1. For owner merges, CI labels process paths. The opener adds `--label needs-human` for labelled issues and
   significant layouts requiring owner merge. Confirm the label when opening the draft and add it if missing.
   When final, confirm it again, run `gh pr ready N` and notify the owner.
2. Under the [25 December 2026 decision](../us-ui-plan.md#launch), queue all other US page PRs for automatic
   merge until the US launch, including Complex ones.
3. For other Complex PRs, the orchestrator merges after green CI. Never use `--auto` or `update-branch` for them.
4. Queue all remaining PRs for automatic merge.

For automatic merges, announce that the PR is final and run `gh pr merge N --auto --merge`.
GitHub merges when CI passes and the repo deletes the branch.

Keep `npm run watch:prs` running in the background while any pull request awaits human merge or auto-merge.
On exit, act on the reported changes or check pending pull requests after a timeout, then restart while any remain.

Never run `gh pr update-branch N` on a PR carrying generated evidence, including a human-merge PR. If `main`
moves, follow the [generated evidence procedure](#generated-evidence) for fresh review and CI.
For eligible queued PRs, only `gh pr update-branch N` is allowed. Before adding commits, cancel auto-merge with
`gh pr merge N --disable-auto` to prevent unreviewed changes from merging. Keep the up-to-date requirement on
`main` to test every combination. While a human-merge PR is on auto-merge with CI running, hold every other merge.
If another merge must go first, immediately update the human-merge PR with `gh pr update-branch N` only if it
carries no generated evidence and is eligible for updates. Serialize branch updates across the ordinary auto-merge
queue. After each merge, recheck the queue and run `gh pr update-branch N` only for the next eligible PR behind
`main`. Wait until that PR merges or its refresh stalls, then reassess against current `main`. A refresh stalls if
the branch falls behind again, develops conflicts or its required `check` finishes without success. A queued or
running check alone does not count. On failure, stop updating that PR, send it to the author and move to the next.
Dependabot opens monthly update pull requests; each gets a reviewer pass and is then queued the same way, treated
like an upgrade branch (see Toolchain).

See [Toolchain](../toolchain.md) for upgrade branches.
