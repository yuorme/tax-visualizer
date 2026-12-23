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

See the [golden-test requirements](../../AGENTS.md#rules-that-keep-the-numbers-trustworthy).

`needs-human` goes on when a human-merge pull request opens (by CI for human-merge paths, or by the opener for
`needs-human` issues and significant layout changes). Once the pull request is final (all required approvals posted
or approved by the pre-launch US delta check below, no open should-fix findings except under the pre-launch US rule,
no more commits planned), check [AGENTS.md's human-merge conditions](../../AGENTS.md#merging).
If any apply, confirm `needs-human` is on the pull request (adding it if missing), run `gh pr ready N`, and tell
the user.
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

Never run `gh pr update-branch N` on a PR carrying generated evidence, including a human-merge PR. If `main`
moves, follow the [generated evidence procedure](#generated-evidence) for fresh review and CI.
For other queued PRs, only `gh pr update-branch N` is allowed. Before adding commits, cancel auto-merge with
`gh pr merge N --disable-auto` to prevent unreviewed changes from merging. Keep the up-to-date requirement on
`main` to test every combination. While a human-merge PR is on auto-merge with CI running, hold every other merge.
If another merge must go first, immediately update the human-merge PR with `gh pr update-branch N` only if it
carries no generated evidence. Serialize branch updates across the ordinary auto-merge
queue. After each merge, recheck the queue and run `gh pr update-branch N` only for the next eligible PR behind
`main`. Wait until that PR merges or its refresh stalls, then reassess against current `main`. A refresh stalls if
the branch falls behind again, develops conflicts or its required `check` finishes without success. A queued or
running check alone does not count. On failure, stop updating that PR, send it to the author and move to the next.
Dependabot opens monthly update pull requests; each gets a reviewer pass and is then queued the same way, treated
like an upgrade branch (see Toolchain).

See [Toolchain](../toolchain.md) for upgrade branches.
