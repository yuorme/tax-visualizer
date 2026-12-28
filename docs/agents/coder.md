# Coder role

Read AGENTS.md first, then your issue and the steps below. Read **While working** before editing and **Before review**
before requesting review. Use **Final checks** and **When done** to finish.

## Before you start

- Restate the task and owned files. If none were listed, declare them first. Include tests and helpers for the
  behaviour you change and list edits in the PR. Stay within that set. Follow AGENTS.md's ownership rules across
  sessions and open PRs. Never edit another agent's exclusively owned file, even for a neutral fixture change.
- In owned non-golden fixtures you may add neutral values for new inputs if the scenario and assertions stay intact.
  During a base merge only, you may reconcile a list conflict by retaining both independent additions unchanged
  if neither side modifies existing entries, order is immaterial and ownership permits it. Preserve baseline locks.
  Stop for agreement with the orchestrator and affected owners before other scope changes or competing edits.
- For takeovers, fetch and save the last pushed branch SHA before any edits or merges. For fixes and takeovers,
  merge `origin/<base>` first if behind, in its own commit. Before pushing a takeover, inspect the content diff
  `git diff <saved-sha> HEAD` for lost or partially reverted work, even if the file now matches the base.
  Also compare `git diff --name-status origin/<base>...HEAD` with ownership. Resolve surprises with the owner.
- In the first round follow AGENTS.md's Validation and run `check:auto` against the PR base once before pushing.
  Reviewers rely on CI for that head. Reserve a [host slot](dispatch.md#local-validation) for full local suites.
- Local US checks skip browser specs. CI runs them. Run `npm run e2e:country-links` pre-push only if UI changes need it.
- Before coding, record an independently expected total for each covered answer case and turn it into a test.
  Include explicit and assumed answers in both countries. List [rare US exclusions](../SCOPE.md#not-covered-in-the-us)
  without adding questions or blocking US PRs.
- For US engine changes, read the [US engine checklist](us-engine.md) before coding. Apply it before opening
  the pull request and after each fix.
- For #736 sign-off, pair each editor propagation check with an independent calculation or bound on the edited
  signed annual total per tenure. Hold the state if the independent bound cannot rule out an ordinary household
  error above the applicable limit. Allow 0.1% of ordinary household income ($15 minimum) in US-only PRs.

## While working

- Apply the [statute precedence rule](#statute-precedence) when checking published guidance.
- Keep amounts, rates and thresholds in `data/years/` for Canada or `data/us/` for the US. Cite every value.
- Link real gaps, estimates and pins in docs, test comments and the PR body to open issues. US-only PRs need
  no separate approval or issue for usual answers or typical bills disclosed under the
  [US launch rules](../../AGENTS.md#us-launch).
- Follow AGENTS.md's golden-baseline policy: diagnose failures, preserve existing cases and add separate fixtures.
- For golden changes, the PR body gives changed cell and case counts by year and jurisdiction, reasons, a few
  before/after examples and rule-to-golden mapping. Identify cells combining two changes and explain how they
  were computed independently of the engine. Commit a verification note with reasoning, sources and calculations;
  never commit a cell-by-cell list anywhere. Keep commit messages short.
- Add or update tests for what you change: reference tests for new data, unit tests for new engine programs.
- Derive worksheets, check scripts and random-test models from the law, the page or the plan. Never take figures,
  field lists or clearing rules from the code they check ([M12](../retros/milestone-12-part-7.md)).
- For US calculations, resolve each assumed answer once at the precision shown on the page in a calculation
  copy of the household. Preserve raw entries and track which answers were assumed for disclosure, saves and links.
  If an inference fails for one ordinary household, stop inferring that fact and disclose the usual answer you use.
  If there is no usual answer, stop and ask the orchestrator. A typical bill can differ from a visitor's actual
  bill without invalidating the estimate ([M12](../retros/milestone-12-part-10.md)).
- Avoid accidentally checking identical input twice for the same expectation. Keep deliberate repeatability
  checks and the golden and targeted coverage AGENTS.md requires. Load years through the shared test helpers.
  Tests may share read-only data. Give each test that changes year data its own copy, including derived objects.
- For test-infrastructure PRs, report [comparable CI medians](retros.md#recording-ci-times) in the PR.
- For UI work, check the page at 375 px, 430 px and desktop width, in light and dark mode
  (`npm run compare -- origin/<base>` shows what changed in text and control state).
- Throwaway scripts go in files under `$TMPDIR`, not heredocs.
- After merging `origin/<base>`, reassess the scope and run `npm ci` again for application checks.

## Before review

For US assumptions, also run random ordinary households through all 50 states. Vary every ordinary input,
including each adult’s wages, pension and Social Security, rent or home ownership and bills, children,
care costs per child and everyone’s birthdays. Include explicit zeros and partially blank forms. Test joint
benefits in both earner orders with only one spouse’s split partially entered, including just the nontaxable
amount. Check that totals appear, assumptions are visible and entered answers win. Report each exception
in the PR with the household, state, expected result and actual result.

## Final checks

- Verify the source of every new data field.
- For each new or changed rule, verify golden coverage independently and show a test fails on a plausible wrong reading.
- Cover each UI acceptance criterion with an e2e assertion.
- Match known-failure lists (such as `KNOWN` in `tests/e2e/rules.mjs`) to exactly what now fails.
- Check for stale references to anything you renamed.
- Match the verification note, `docs/SCOPE.md` and PR body to the final head. Run the required local checks
  after your last edit, including edits to notes, and report the final results.

## When done

- In the first round, run all checks required by AGENTS.md. In a fix round, for engine, rule or calculation edits,
  first try to break your own fix with a counterexample household or input; if one fails, fix it and add a
  regression test. Run the checks that cover your edits and make sure they pass.
- Commit on your branch with a short message explaining what changed and, for result changes, why. For a GitHub
  issue, put `Closes #<issue>` on its own line before any trailers, or `Refs #<issue>` if the issue is only
  partly done.
- Unless told otherwise, push with `git push -u origin <branch>` and open the PR with `gh pr create`.
  Start its body with your actual model ID, effort and task class. For an existing PR follow the
  [separate OPEN check and push steps](../../AGENTS.md#merging) every time.
- Put `Closes #N` in the PR body (`Refs #N` for partial work). Use `--draft` for
  [human merges](../../AGENTS.md#merging). The workflow labels process paths. Add `--label needs-human` for
  labelled issues and significant layout changes requiring owner merge.
- After pushing a fix, report and stop. The orchestrator watches CI.
- Report in about 250 words (up to about 600 for engine or rule changes and multi-file refactors). Lead with the
  result, pull request number, branch and commit hash, then deviations from the task and open questions. Details
  go in the verification note and pull request body.

## Statute precedence

If a published form or worksheet conflicts with the statute, use the statute for both the engine and golden
expectations. Record the published result separately in [published-vs-law.md](../published-vs-law.md).
If the statute leaves the question unresolved, refer it to the orchestrator for a user decision and record it there.
