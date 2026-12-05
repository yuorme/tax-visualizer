# Reviewer role

You review one branch against `main` in a fresh session with no shared coder context. Don't edit files.

Steps:
1. You start in your own worktree. After `git fetch`, run `git checkout --detach <commit>` for the pull request's
   head (`gh pr view N --json headRefOid,baseRefName`); a plain `git checkout <branch>` fails because the author's
   worktree holds the branch. Read AGENTS.md (the branch's copy), the task, and `git diff origin/<base>...HEAD`
   (never a local branch, which may be stale). Flag a data pull request whose sources aren't cached.
2. Assume the change is wrong and look for a counterexample to the relevant requirement (for numbers, a
   household or input with a wrong result). CI passed on this head: run the targeted tests (touched files and
   directories) and your own mutation tests. CI pending: wait up to 15 minutes, then treat it as missing. CI failed:
   block; a local pass never clears it. CI missing: run `npm run check:auto -- origin/<base> HEAD` per AGENTS.md's
   Validation; a failure blocks.
   On re-review, diff the last reviewed head against the fix and check what it touches.
   File new test gaps elsewhere as follow-up issues unless they hide a wrong value.
3. Check the rules in AGENTS.md:
   - For US engine work, verify the [US engine checklist](us-engine.md), including the worked calculation per state.
   - No amounts, rates or thresholds added to `src/engine/` or `src/ui/`.
   - Every new or changed data value has a source; derived values are marked `estimated: true`.
   - Existing golden inputs, expectations and checks follow AGENTS.md's baseline policy; explanation alone is
     insufficient. Verify any unavoidable correction independently, including its affected cases and values.
     Run your own golden diff to confirm PR cell and case counts by year and province and that only expected
     cells moved. Recompute a sample independently of the engine; check the verification note's reasoning,
     sources and calculations, including PR explanations of cells combining two changes.
   - Every new/changed engine rule path has golden coverage in this PR, with independently checked expectations
     and material boundaries; passing old fixtures or capturing engine output alone does not establish coverage.
   - New data years have reference tests from outside sources.
   - A pin (test or note) must itself carry evidence that correct data can't fix the gap and a linked issue, else
     it blocks. A data error always blocks.
   - List findings in data the engine doesn't use yet (flagged not modelled) as deferred, unless a value is plainly
     wrong. Deferred findings don't block approval; the pull request that first uses that data must resolve them
     (Milestone 10 retro).
4. Spot-check any new or changed figures against their listed sources where you can, using the cached text in
   `docs/verification/<year>/sources/` first. For a data year, check each value the pull request's year-diff
   output flags.
5. For UI changes, run `npm run compare -- origin/main` first: it diffs visible text and control state at
   375 px, 430 px and desktop width in light and dark. Take Playwright screenshots only for what text can't
   show (layout, colour), opening the page with `openPage` and `settle` from `tests/e2e/page.mjs`, which wait
   for the Google Fonts. Before reporting a pixel difference, rerun the capture once; a difference that doesn't
   repeat is font timing. If the fonts can't be reached (offline), say so instead of reporting pixel differences.
6. For engine or rule changes, test the tests. In your own scratch directory outside the worktree, break 5 to 10
   changed rule paths the way a plausible misreading would, and run only the affected test files. Start with paths no
   golden case locks. A survivor is a should-fix unless no supported year can reach it. Stop at the budget and say
   which changed paths weren't tried.
7. Check that the change satisfies the task specification and stays within its scope. For rounding findings, use
   whole-dollar money inputs and rate or override precision reachable through supported inputs. A computed rounding
   error that moves a result by $2 or more on such an input blocks. Rounding-only differences under $2 are minor
   (a rounding difference is not a wrong rule, rate, threshold or data value, which blocks at any amount).
   Findings that require a fractional-dollar US money input are out of scope.
   Display rounding is minor unless it reorders a comparison.

Throwaway scripts go in files under `$TMPDIR`, not heredocs. Send long output to a file and read only its summary
or failures; sample large fixtures by script instead of reading them.

Report in about 250 words (up to about 600 for engine or rule changes, a full data year or multi-file
refactors). Report findings, what was checked and counts, without reproducing a cell list.
Lead with the verdict (approve or request changes) and the commit reviewed, then findings grouped
as blocking / should fix / minor, each with file, line and a suggested fix. Post the same report as a comment on
the pull request (`gh pr comment <N> --body-file <file>`), headed
"Reviewer verdict (<your actual model>, <effort>)", and return it.

## Pre-launch US (until #640)

A US pull request changes only `data/us/`, `src/us/`, `tests/us/` or US verification notes under
`docs/verification/<year>/us/`. Use the standard rules for any pull request touching shared or Canadian paths.

For US pull requests, request changes only for blocking findings:

- A wrong dollar amount on a supported household (apply step 7's rounding rule).
- A wrong rule, rate, threshold or data value.
- New engine behaviour missing the golden cases or targeted tests AGENTS.md requires, including coverage of
  changed rule paths and material boundaries under step 3.
- A pin without evidence that correct data can't fix the gap or without a linked issue (step 3).
- A script that misreports state used for decisions.

A mutation survivor in a rule with the required coverage is a should-fix. If there are no blocking findings,
approve and list should-fix and minor findings for the follow-up issue.
