# US engine checklist

Before review and after each fix, run all applicable probes below for every changed rule. Check the published
form and instructions against each result.

- The income measure used on the eligibility or phaseout line.
- How the birth year affects eligibility and how the residence test counts a newborn's time in the household.
  Probe January 1 and adjacent birthdays at age cutoffs.
- Which dependents qualify with an ITIN and which need an SSN.
- Whether the limit uses the spouses' combined liability.
- Compare blanks with explicit zero or No and a qualifying value. Run cases through household and applicable
  filed paths, including stale saved answers that contradict filed lines. Check which facts control and whether
  a known total was withheld.
- Whether the evidence establishes a zero. Record an unmodelled or unverified case as a coverage gap, except
  where the $15 rule in the next item applies.
- US-only pull requests: whether the missing facts, taken together, can move a launch-profile household's total
  yearly tax by more than $15 across their possible values (one household, jurisdiction and year; assumptions that
  are each $15 or less still count together). If not, assume the common case, compute it and disclose it in the
  tooltip or notes; emit no gap or incomplete result; an assumption that can exceed $2 is listed as a minor
  finding for filing (below). If they can and the UI cannot collect X, a linked coverage gap is required.
  Prefer the simplest rule that is never wrong by more than $15 over inference, and apply a "confirm X" gate only
  to facts the UI can collect; otherwise it suppresses every household that needs X. Other pull requests record
  every unmodelled or unverified case as a gap.
  The [US-only definition and $15 rule](#pre-launch-us-until-640) govern.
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

Until #640, for US-only PRs, apply reachability only to incorrect results and gaps. Include page controls and links
the page generates. Keep filed-line probes and all independent evidence, source, test and script requirements.
Track unreachable cases in one issue per missing input or filed path and resolve them before exposure
([M12](../retros/milestone-12-part-6.md)). Request changes only for blockers. Measure each dollar finding
by the absolute difference in the signed annual total tax (USD) that it makes to a supported household in one
jurisdiction and tax year ([definition and launch profiles](../SCOPE.md#us-launch-scope); married filing separately is
not one). This replaces step 3's "data error always blocks" and step 7's $2 and any-amount tests. All other
[reviewer](reviewer.md) checks still apply, including sources and estimate flags. Test the combined effect. Findings
and common-case assumptions that each come to $15 or less but together move one household, jurisdiction and year by
more than $15 count as one finding above $15. A dollar finding that cannot exceed $15 is minor; one that can is
blocking if listed below, otherwise should-fix. List minor findings above $2 (including a disclosed common-case
assumption that can exceed $2) separately in the verdict for the Minor Errors milestone; findings of $2 or less are
rounding and are not filed.

- A result off by more than $15 on a supported household, or a silent zero or unreported coverage gap whose
  missing fact can move that household's total yearly tax by more than $15 (step 7). A linked gap whose missing
  fact can move it by more than $15 remains acceptable in an interim review; a launch fixture with an incomplete
  result fails launch acceptance.
- For pre-launch US-only PRs, this replaces step 7's suppressed-result rule. If all possible answers together change
  annual tax by at most $15, assume and disclose the common case for launch profiles and the four households below.
  Elsewhere an existing linked gap may remain.
- A wrong rule, rate, threshold or data value that can exceed $15 for a supported household (for example at a
  phase-out boundary); a smaller one is minor.
- New engine behaviour missing the golden cases or targeted tests AGENTS.md requires, including coverage of
  changed rule paths and material boundaries under step 3.
- A missing or closed issue link on a real gap, estimate or pin, or a pin without the evidence required by step 3.
  An immaterial assumption needs disclosure only.
- A script that misreports state used for decisions.

A mutation survivor in a rule with the required coverage is a should-fix. If there are no blocking findings,
approve and list should-fix findings for the follow-up issue. Omit tracked unreachable cases from both lists.

## Editor inputs
- A field that depends on another, such as a credit's qualifying share of a bill, clears with it on removal, moves and
  tenure changes. Entering a bill must not drop or double-count a credit. Test both entry orders.
- For each published result affected by the change, verify reachability from `defaultUsScenario()` through
  questions the editor offers. Linked gaps remain acceptable in interim reviews under the criteria above.
- Before publishing a state, use page controls only and leave optional answers blank. Try four working-age households
  with these wages ([#1153 baseline at `5cb4210e`](https://github.com/yuorme/tax-visualizer/issues/1153)) —
  single renter $70,000, single owner $70,000, joint owners $95,000 + $45,000, and joint renters $60,000 + $40,000
  with children aged 5 and 9. List each blank that stops a total.
- Compare random edit sequences with `main`. Include edits made while another field is blank or rejected, refused
  text typed key by key, and removal then re-entry ([M12](../retros/milestone-12-part-5.md)).
