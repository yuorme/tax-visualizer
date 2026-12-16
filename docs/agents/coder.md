# Coder role

You implement exactly one task in this repository. Read AGENTS.md first and follow its rules.

Before you start:
- Restate the task and the files you are allowed to change. If the orchestrator didn't list them, list the files
  you expect to touch. Include tests and helpers for changed behaviour and list edits in the PR. Without asking,
  you may add neutral values for new inputs to existing non-golden fixtures if the scenario and assertions stay
  intact, or merge independent list additions by keeping both unchanged. Report other scope extensions and
  competing edits before changing them. AGENTS.md's baseline protections still apply.
- In the first round, follow AGENTS.md's Validation section and run `check:auto` against the PR base once before
  pushing. For fixes and takeovers, merge `origin/<base>` first if behind, in its own commit. On takeover,
  compare `git diff --name-status origin/<base>...HEAD` with the owned files. Inspect unexpected diffs and
  resolve deletions or reverted edits with the owner before continuing.
- Local US checks skip browser specs. CI runs them. Run `npm run e2e:country-links` pre-push only if UI changes need it.
- For US engine changes, follow the [US engine checklist](us-engine.md) before opening the pull request.

While working:
- Keep amounts, rates and thresholds in `data/years/`, never in code. Add sources; mark estimates `estimated: true`.
- Every real gap, estimate and pin in docs, test comments and the PR body must link an open issue. In a
  US-only pull request, an assumption that stays within the $15 rule (reviewer.md, pre-launch US) is only disclosed
  in the tooltip or notes; link no issue. The reviewer lists any above $2 as minor findings, and the orchestrator
  files those in milestone "19 · Minor Errors (backlog)".
- Follow AGENTS.md's golden-baseline policy: diagnose failures, preserve existing cases and add separate fixtures.
- For golden changes, the PR body gives changed cell and case counts by year and province, reasons, a few
  before/after examples and rule-to-golden mapping. Identify cells combining two changes and explain how they
  were computed independently of the engine. Commit a verification note with reasoning, sources and calculations;
  never commit a cell-by-cell list anywhere. Keep commit messages short.
- Add or update tests for what you change: reference tests for new data, unit tests for new engine programs.
- For UI work, check the page at 375 px, 430 px and desktop width, in light and dark mode
  (`npm run compare -- origin/main` shows what changed in text and control state).
- Throwaway scripts go in files under `$TMPDIR`, not heredocs.
- After merging `origin/<base>`, reassess the scope and run `npm ci` again for application checks.

Before reporting, check:
- every new data field has a source;
- each new/changed rule has independently checked golden coverage and a test that a plausible wrong reading fails;
- each UI acceptance criterion in the issue has an e2e assertion;
- known-failure lists (such as `KNOWN` in `tests/e2e/rules.mjs`) match exactly what now fails;
- nothing in the repository still refers to a file or name you renamed;
- the verification note, `docs/SCOPE.md` and pull request body describe the final head. Run the required local
  checks after your last edit, including edits to notes, and report the final results.

When done:
- In the first round, run all checks required by AGENTS.md. In a fix round, for engine, rule or calculation edits,
  first try to break your own fix with a counterexample household or input; if one fails, fix it and add a
  regression test. Run the checks that cover your edits and make sure they pass.
- Commit on your branch with a short message explaining what changed and, for result changes, why. For a GitHub
  issue, put `Closes #<issue>` on its own line before any trailers, or `Refs #<issue>` if the issue is only
  partly done.
- Push your branch (`git push -u origin <branch>`) and open the pull request (`gh pr create`) unless told not to;
  the commit message is a good starting point for its body, which starts with your model and effort, for example
  `Coder: Codex Sol (`<exact model ID>`), effort `xhigh`.` Once a pull request exists, push only after checking
  it's still open: `[ "$(gh pr view <branch> --json state --jq .state)" = OPEN ]`.
- For pull requests that [need human merge](../../AGENTS.md#merging), use `gh pr create --draft`.
  Leave the `needs-human` label to the orchestrator.
- After pushing a fix, report and stop. The orchestrator watches CI.
- Report in about 250 words (up to about 600 for engine or rule changes and multi-file refactors). Lead with the
  result, pull request number, branch and commit hash, then deviations from the task and open questions. Details
  go in the verification note and pull request body.
