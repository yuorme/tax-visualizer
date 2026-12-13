# Reviewer role

You review one branch against `main` in a fresh session with no shared coder context. Don't edit tracked files.

Steps:
1. You start in your own worktree. After `git fetch`, run `git checkout --detach <commit>` for the pull request's
   head (`gh pr view N --json headRefOid,baseRefName`); a plain `git checkout <branch>` fails because the author's
   worktree holds the branch. Read AGENTS.md (the branch's copy), the task and PR body for scope, and
   `git diff origin/<base>...HEAD` (never a local branch, which may be stale). Judge the code, data and sources
   independently of the coder's report. Leave other reviews and verdicts on this head or round unread until you
   post your own. On a delta review, you may read findings from earlier rounds.
2. Assume the change is wrong and look for a counterexample to the relevant requirement (for numbers, a
   household or input with a wrong result). On re-review, first rerun every prior counterexample (household,
   input or mutation) on the new head. Then review any base changes since the last reviewed head that touch files,
   inputs or outputs the pull request relies on (plus any conflict resolutions in the merge), then diff from the
   pre-fix `origin/<base>` merge commit when present (else the last reviewed head) to HEAD and probe what it touches.
   CI passed on this head: run the targeted tests (touched files and directories), then the mutation tests of step 6.
   CI pending: wait up to 15 minutes, then treat it as missing. CI failed: block; a local pass never clears it.
   CI missing: run `npm run check:auto -- origin/<base> HEAD` per AGENTS.md's Validation; a failure blocks.
   File new test gaps elsewhere as follow-up issues unless they hide a wrong value.
3. Check the rules in AGENTS.md:
   - For US engine work, verify the [US engine checklist](us-engine.md), including the worked calculation per state.
   - No amounts, rates or thresholds added to `src/engine/` or `src/ui/`.
   - Every new or changed data value has a source; derived values are marked `estimated: true`.
   - For PRs affecting [generated evidence](orchestrator.md#generated-evidence), rerun the generators in a scratch
     checkout at the PR head. Match the status YAML, PolicyEngine and worksheet CSVs, and triage numeric columns to
     the fresh output. Check changed attributions against the evidence. On a merge, verify both parents' attribution
     edits were preserved or the affected cases were re-triaged.
     For a PR without ownership of `p736.md`, check its count changes and tallies against a fresh regeneration.
     Block if the PR body omits a changed count.
   - Existing golden inputs, expectations and checks follow AGENTS.md's baseline policy; explanation alone is
     insufficient. Verify any unavoidable correction independently, including its affected cases and values.
     Run your own golden diff to confirm PR cell and case counts by year and province and that only expected
     cells moved. Recompute a sample independently of the engine; check the verification note's reasoning,
     sources and calculations, including PR explanations of cells combining two changes.
   - Every new/changed engine rule path has golden coverage in this PR, with independently checked expectations
     and material boundaries; passing old fixtures or capturing engine output alone does not establish coverage.
   - New data years have reference tests from outside sources.
   - Every estimate, pin and coverage note in docs, test comments and the PR body must link an open issue. Verify
     with `gh issue view N --json state`. A closed issue or missing link blocks. A pin without evidence that
     correct data can't fix the gap also blocks. A data error always blocks
     (US-only pull requests: subject to the pre-launch rule below).
   - List findings in data the engine doesn't use yet (flagged not modelled) as deferred, unless a value is plainly
     wrong. Deferred findings don't block approval; the pull request that first uses that data must resolve them
     (Milestone 10 retro).
4. Flag any uncached cited source as a should-fix. Spot-check new or changed figures against their sources where you
   can, using `docs/verification/<year>/sources/` first. Apply a cap printed on the official form unless the cached
   statute contradicts it. For a data year, check each value the pull request's year-diff output flags.
5. For UI changes, run `npm run compare -- origin/main` first: it diffs visible text and control state at
   375 px, 430 px and desktop width in light and dark. Take Playwright screenshots only for what text can't
   show (layout, colour), opening the page with `openPage` and `settle` from `tests/e2e/page.mjs`, which wait
   for the Google Fonts. Before reporting a pixel difference, rerun the capture once; a difference that doesn't
   repeat is font timing. If the fonts can't be reached (offline), say so instead of reporting pixel differences.
6. If a household input is added or changed, run one probe household through every jurisdiction. Look for silent
   zeros, skew or suppressed comparisons. For each new input, check crossover in both directions (state into
   federal and federal into state), applying each column's own eligibility rules.
   For engine or rule changes, hunt counterexamples before any mutation. For each changed guard or missing-fact
   check, run a probe household with the fact omitted and with each possible value, through the full household
   pipeline and the filed-lines stage (US state credits) where one exists. For a numeric fact, "each possible
   value" means each side of every threshold the guard uses. Vary at least one input the guard does not read.
   Check whether a wrong number already existed on the base: report it as a should-fix for a follow-up issue
   unless the PR's change reaches it, in which case it blocks.
   Re-running figures quoted in the brief or PR does not count. Batch independent commands in one call.
   Then test the tests. In your own scratch directory outside the worktree, break 5 to 10
   changed rule paths the way a plausible misreading would, and run only the affected test files. Start with paths no
   golden case locks. A survivor is a should-fix unless no supported year can reach it. Stop at the budget and say
   which changed paths weren't tried.
7. Check that the change satisfies the task specification and stays within its scope. A silent $0 or unreported
   coverage gap for an enterable input counts as a wrong number and blocks even before the UI exposes the input.
   So does a gap or incomplete result when every possible value of the missing fact gives the same applied amount,
   even if the gap links an open issue (a suppressed known result). Returns built from filed federal lines (the
   standalone stage, where one exists) are a supported path.
   Recompute yearly tax with every interacting program before quoting a dollar effect. For rounding findings, use
   whole-dollar money inputs and rate or override precision reachable through supported inputs. A computed rounding
   error that moves a result by $2 or more on such an input blocks. Rounding-only differences under $2 are minor
   (a rounding difference is not a wrong rule, rate, threshold or data value, which blocks at any amount).
   US pull requests under the pre-launch rule below use its $15 threshold instead of the $2 and any-amount tests.
   Findings that require a fractional-dollar US money input are out of scope.
   Display rounding is minor unless it reorders a comparison.

Write throwaway scripts with your file tool (or editor) to a file under `$TMPDIR` or another scratch directory
outside the worktree, never into tracked files; avoid heredocs. Send long output to a file and read only its summary
or failures; sample large fixtures by script instead of reading them.

## Reporting

Report in about 250 words (up to about 600 for engine or rule changes, a full data year or multi-file
refactors). Report findings, what was checked and counts, without reproducing a cell list.
Lead with the verdict (approve or request changes) and the commit reviewed, then findings grouped
as blocking / should fix / minor, each with file, line and a suggested fix. Post the same report as a comment on
the pull request (`gh pr comment <N> --body-file <file>`), headed
"Reviewer verdict (<your actual model>, <effort>)", and return it. For a review experiment, add "review experiment"
to the heading. If your verdict is optional for merge, say so in the comment.

## Pre-launch US (until #640)

This section applies only to a US-only pull request: every changed path is a US path as `scripts/check-scope.mjs`
defines it (`data/us/`, `src/us/`, `tests/us/`, US source captures) or a US verification note under
`docs/verification/<year>/us/`. Shared and Canadian pull requests, and any mix, keep the standard rules, including
step 7's $2 test.

Request changes only for blocking findings. Measure each dollar finding by the absolute difference in the signed
annual total tax (USD) that it makes to a supported household in one jurisdiction and tax year
([definition and launch profiles](../SCOPE.md#us-launch-scope); married filing separately is not one). This replaces
step 3's "data error always blocks" and step 7's $2 and any-amount tests. Test the combined effect: findings and
common-case assumptions that each come to $15 or less but together move one household, jurisdiction and year by more
than $15 count as one finding above $15. A dollar finding that cannot exceed $15 is minor; one that can is blocking
if listed below, otherwise should-fix. List minor findings above $2 (including a disclosed common-case assumption
that can exceed $2) separately in the verdict for the Minor Errors milestone; findings of $2 or less are rounding
and are not filed.

- A result off by more than $15 on a supported household, or a silent zero or unreported coverage gap whose
  missing fact can move that household's total yearly tax by more than $15 (step 7). A linked gap whose missing
  fact can move it by more than $15 remains acceptable in an interim review; a launch fixture with an incomplete
  result fails launch acceptance.
- A gap or incomplete result emitted for a missing fact whose possible values, singly and combined, differ by $15 or
  less. The engine assumes the common case and the tooltip or notes disclose it; an unneeded gap blocks.
- A wrong rule, rate, threshold or data value that can exceed $15 for a supported household (for example at a
  phase-out boundary); a smaller one is minor.
- New engine behaviour missing the golden cases or targeted tests AGENTS.md requires, including coverage of
  changed rule paths and material boundaries under step 3.
- A missing or closed issue link on a real gap, estimate or pin, or a pin without the evidence required by step 3.
  An immaterial assumption needs disclosure only.
- A script that misreports state used for decisions.

A mutation survivor in a rule with the required coverage is a should-fix. If there are no blocking findings,
approve and list should-fix findings for the follow-up issue. The separate minor list goes in its own issue.
