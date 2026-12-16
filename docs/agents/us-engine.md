# US engine checklist

For each changed rule, check the published form and instructions for:

- The income measure used on the eligibility or phaseout line.
- Age cutoffs (probe January 1 and adjacent birthdays) and how residence counts a newborn's time at home.
- Which dependents qualify with an ITIN and which need an SSN.
- Whether the limit uses the spouses' combined liability.
- Whether the evidence establishes a zero. Before review and after fixes, compare blanks with explicit zero or No
  and a qualifying value. Run applicable cases through household and filed paths, including stale saved answers
  that contradict filed lines. Check which facts control and whether a known total was withheld.
- US-only pull requests: whether the missing facts, taken together, can move a launch-profile household's total
  yearly tax by more than $15 across their possible values (one household, jurisdiction and year; assumptions that
  are each $15 or less still count together). If not, assume the common case, compute it and disclose it in the
  tooltip or notes; emit no gap or incomplete result; an assumption that can exceed $2 is listed as a minor
  finding for filing (reviewer.md). If they can and the UI cannot collect X, a linked coverage gap is required.
  Prefer the simplest rule that is never wrong by more than $15 over inference, and apply a "confirm X" gate only
  to facts the UI can collect; otherwise it suppresses every household that needs X. Other pull requests record
  every unmodelled or unverified case as a gap.
  The [US-only definition and $15 rule](reviewer.md#pre-launch-us-until-640) govern.
- Where the form rounds. Test an exact half reachable with whole-dollar inputs, including floating-point intermediates.

Before opening the PR, hand-compute golden expectations from the forms. Put one worked calculation per affected
state in the verification note, with the source lines, inputs, arithmetic and expected result.
Run your own mutation sweep in scratch space. Introduce plausible errors in the changed rules one at a time and
run the affected tests. Add coverage for reachable survivors, restore the correct code and rerun the tests.
