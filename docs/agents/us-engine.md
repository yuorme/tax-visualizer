# US engine checklist

Before review and after each fix, run all applicable probes below for every changed rule. Check the published
form and instructions against each result.

- The income measure used on the eligibility or phaseout line.
- How the birth year affects eligibility and how the residence test counts a newborn's time in the household.
  Probe January 1 and adjacent birthdays at age cutoffs.
- Which dependents qualify with an ITIN and which need an SSN.
- Whether the limit uses the spouses' combined liability.
- Test blanks, explicit No or zero and qualifying values through household and filed paths, including stale saved
  answers that contradict filed lines. Verify which facts control and that known totals survive.
  Prove zeros. Never silently omit a tax. Outside US-only PRs, record every unverified or unmodelled case as a gap.
- For US-only PRs, use the usual answer or typical property bill for a blank. Show the assumption beside the total
  and link its control. Entries win. No separate approval or search over possible answers. If there's no control,
  mark the limitation as not covered. Only an uncomputable state income tax leaves a state blank. Explain why
  and list it in the PR. DC has no number.
- Where the form rounds. Test an exact half reachable with whole-dollar inputs, including floating-point intermediates.

Before opening the PR, hand-compute golden expectations from the forms, subject to the
[statute precedence rule](coder.md#statute-precedence). Put one worked calculation per affected state in the
verification note, with the source lines, inputs, arithmetic and expected result.
Run your own mutation sweep in scratch space. Introduce plausible errors in the changed rules one at a time and
run the affected tests. Add coverage for reachable survivors, restore the correct code and rerun the tests.

## Pre-launch US (until #640)

This section applies only to a US-only pull request: every changed path is a US path as `scripts/check-scope.mjs`
defines it (`data/us/`, `src/us/`, `tests/us/`, US source captures) or a US verification note under
`docs/verification/<year>/us/`. Shared and Canadian pull requests, and any mix, keep the standard rules, including
reviewer.md step 7's $2 test.

For ordinary [launch households](../SCOPE.md#us-launch-scope), allow 0.1% of household income with a $15 floor
($75 on $75,000). This replaces the dollar tests in [reviewer](reviewer.md) steps 3 and 7. Keep all source
and estimate checks. List [rare cases](../SCOPE.md#not-covered-in-the-us) as not covered.
They never block a PR or get a new question.

Use the answer true for most people who see the question. Hold disclosed usual answers and typical bills fixed
in the independent calculation. Never count or file the difference from a visitor’s actual circumstances.
Combine only errors in rules, rates, thresholds, data or calculations and assumptions that are atypical or
unmarked. Take the absolute difference in signed annual tax in USD for identical inputs, jurisdiction and year.
Report only errors over $2 through the limit as minor. File nothing at $2 or less.

In addition to the reviewer’s non-dollar blockers, request changes for the following.

- An ordinary household error above the limit.
- Silent zeros, undisclosed omissions or assumptions, ignored entries and blanks that stop totals always block.
- New engine behaviour missing the golden cases or targeted tests AGENTS.md requires, including coverage of
  changed rule paths and material boundaries under step 3.
- A missing or closed issue link on a real gap, estimate or pin, or a pin without the evidence required by step 3.
  Disclosed usual answers and typical bills need no issue.
- A script that misreports state used for decisions.

A mutation survivor in a rule with the required coverage is a should-fix. If there are no blocking findings,
approve and list should-fix findings for the follow-up issue. The separate minor list goes in its own issue.

## Editor inputs
- A field that depends on another, such as a credit's qualifying share of a bill, clears with it on removal, moves and
  tenure changes. Entering a bill must not drop or double-count a credit. Test both entry orders.
- For each published result affected by the change, verify reachability from `defaultUsScenario()` through
  questions the editor offers.
- Before publishing a state, use page controls only and leave optional answers blank. Try four working-age households
  with these wages ([#1153 baseline at `5cb4210e`](https://github.com/yuorme/tax-visualizer/issues/1153)) —
  single renter $70,000, single owner $70,000, joint owners $95,000 + $45,000, and joint renters $60,000 + $40,000
  with children aged 5 and 9. Verify each total and its assumptions.
- Compare random edit sequences with `main`. Include edits made while another field is blank or rejected, refused
  text typed key by key, and removal then re-entry ([M12](../retros/milestone-12-part-5.md)).
