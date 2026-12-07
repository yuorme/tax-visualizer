# US engine checklist

For each changed credit, check the published form and instructions for:

- The income measure used on the eligibility or phaseout line.
- How the birth year affects eligibility and how the residence test counts a newborn's time in the household.
- Which dependents qualify with an ITIN and which need an SSN.
- Whether the limit uses the spouses' combined liability.
- Whether the evidence establishes a zero. Record an unmodelled or unverified case as a coverage gap.
- Whether every possible value of the missing fact gives the same applied amount; if so, compute it instead of
  gapping. When a missing fact X can change the applied amount and the UI cannot collect X, a linked coverage gap is
  still required. Prefer the simplest rule that is never wrong over inference, and apply a "confirm X" gate only to
  facts the UI can collect; otherwise it suppresses every household that needs X.
- Where the form rounds. Test an exact half reachable with whole-dollar inputs, including floating-point intermediates.

Before opening the PR, hand-compute golden expectations from the forms. Put one worked calculation per affected
state in the verification note, with the source lines, inputs, arithmetic and expected result.
Run your own mutation sweep in scratch space. Introduce plausible errors in the changed rules one at a time and
run the affected tests. Add coverage for reachable survivors, restore the correct code and rerun the tests.
