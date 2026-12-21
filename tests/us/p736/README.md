# Checking a state submission

The [batch test](batch.test.ts) discovers every directory in `states/` and runs the
[assertion guard](../../../scripts/us/acceptance/guard.ts) before the existing acceptance checks.
For a new submission,
retain the inspected evidence digest in `submittedDigests` until the integrator adds the
review pin. Preserve existing pins. Never compute the expected digest from a test input
or refresh it after a mutation. Stop and report the case, field and both values on a mismatch.

For a state test under `states/XX/`, start with a fresh context and use the guarded
objects for the entire replay. Keep mutations in separate copies.

```ts
import { context } from "../../../../../scripts/us/acceptance/batch.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";

const assert: StateAssertions = stateAssertions("ME");
const { result, raw, verify } = assert.preview(context());
for (const { id } of result.runs) {
  assert.check(id);
  assert.ok(raw.find(r => r.id === id)?.complete, id);
}
verify();
```

Call `assert.check(id)` once for each home. The harness selects the live lines,
credits and capture values for that home and reads the corresponding columns
from its own copy of the committed worksheet. Only the home key is accepted.
For example, Maine withholding comes from the run's oracle and its expectation
comes from the worksheet's `state-payment` column. A missing check leaves every
unverified field pending. A duplicate fails even when the value is zero.

The batch uses the same checks for every submission. `verify()` also compares
the capture rows, raw and staged scores, household results, views, findings and
blockers against the verified replay. The guard rebuilds raw and corrected
worksheet deltas before taking the snapshot. A failed raw comparison still needs
all its observations and applicable worksheets.

`scoreCase` checks the individual charges, FICA lines, declared credits and
income lines before `acceptsRun` applies the household limit. A required zero
must be numeric. For an applicable credit, require both the worksheet key
and the live award, including each part of a split election. The committed
[line manifest](../../../scripts/us/acceptance/worksheet-lines.json) specifies
the required columns, homes with sparse cells, coverage-only references,
payroll programs and credit identifiers for each state. Check
`lineFailures` on both views when diagnosing a failure.
The [mutation tests](guard-lines.test.ts) rescore copies of the rows directly
so that a digest mismatch cannot stand in for the component check.

The [generator](../../../scripts/us/acceptance/generate-lines.ts) reads the
regional worksheets, state overlays, coverage lists and program definitions.
It never reads calculated awards or amounts from a live return. After reviewing a
new submission, run `fnm exec --using=26 node --import tsx scripts/us/acceptance/generate-lines.ts`
from the repository root and inspect the manifest diff. The drift test regenerates
it in memory. The scorer and guard always use the committed copy.

Match program IDs literally after inserting the filing status for CT personal
and ME sales fairness credits. A split filing may have one award per return for
the same program. LA's care columns combine the explicitly named refundable
and nonrefundable parts. DE and MD price the parts separately. Empty program
lists mark inventory zeros. Required live awards must have finite numeric amounts.

PE uses continuous tax rates and interpolates the EIC. The federal check
compares tax before refundable credits in both elections. Full statewide
captures also check the raw federal net against the aligned net when taxable
income is unchanged. The two views share Schedule 1-A and, when both take
the standard deduction, the ordinary deduction. For itemizers use aligned
AGI less positive taxable income because the local payment can change SALT.
Check the standard and Schedule 1-A amounts exactly. The itemized bounds
are strict, $0.01 on the statewide amount and $0.04 on the aligned difference
of two float32 columns. Compare raw payroll and property refunds across views.
Legacy statewide supplements price only the federal and state nets. Check
each net against the regional capture and use aligned FICA for the same workers.
Across the West and Midwest legacy returns, the absolute state residual
reaches $2.3358 (OR), and the federal table difference reaches $3.00. Both use a
strict $3.01 bound. The four CO high itemizers use a different
[remittance calculation](../../../docs/verification/2026/us/p736.md#phase-2a-west-worksheets).
Their federal live-minus-capture differences are $10.4191 and $11.7471 for
single filers and $12.4403 and $12.4416 for joint filers. Require a positive
difference strictly between $10 and $13 for these four federal lines only.

Use `assert.cases(states)` for a state test that constructs its own tables.
It pins input digests, binds the live results and checks for mutations at teardown.
Use `guardInput` for original inputs before applying claims. A caller-supplied
digest must agree with the private original or staged capture even after rehashing.
Use `guardLiveHolds(ctx, result)` for unmodified live previews, including unresolved
renter cases.

Register direct comparisons in `homeChecks` and their selectors in `liveValue`.
For additional checks between methods, use `assert.equal`, strict `assert.within`
or inclusive `assert.atMost`. Assert the result of each bound. The file-level
minimums in `requiredCoverage` cover supplemental assertions. They cannot clear
a pending home or field. Run whole files so teardown checks both. The
[wiring test](guard-wiring.test.ts) also scans for direct comparisons.

## Precision and mutation checks

Pass the full `STATE/profile/tenure/field` label. The committed comparison for that
cell takes precedence over the four-decimal default. Preserve tighter assertions and
record any existing bound in [precision.ts](../../../scripts/us/acceptance/precision.ts)
for both direct scoring and the guard. For example,
[Midwest](midwest.test.ts) checks live Iowa city income within a strict cent and
Michigan city income within `1e-8` of the unrounded independent city worksheet. The
captured worksheet cell itself must still match exactly.

| Cell                               | Comparison                                                                                              | Mutation in each direction                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Flag or count                      | Pass `"flag"` or `"count"` as the fourth argument. Require exact integers and restrict flags to 0 or 1. | 1                                                      |
| Whole-dollar live amount           | Allow at most two units in the last place of the expected amount for binary representation noise.       | $0.01                                                  |
| Committed cent or four-place bound | Preserve the open interval around the expected amount.                                                  | $0.01 or 0.0001                                        |
| Other fractional amount            | Compare both values rounded to four places.                                                             | 0.0001                                                 |
| Previously exact value             | Pass `"exact"`. All captured rows and replayed scores retain exact checks.                              | $0.01 for whole dollars, 0.0001 for fractional amounts |

The self-test supports absolute expectations below `2 ** 24` dollars. At that
scale two ULPs remain below even the Michigan `1e-8` probe. The noise allowance
is also capped at half the applicable step. Larger magnitudes fail the self-test
explicitly, including `2 ** 44` where adding half a cent already rounds to
0.00390625. Exact equalities have no noise allowance.

The same comparison must reject both probes around the pinned value, even when the
live value already differs slightly. Check presence before numeric conversion and
credit membership before summing. Keep independent calculations, the signed household
limit and comparisons between different methods (such as a continuous estimate and a
filed table) separate.

Run the shared checks and the state test together from the repository root.

```sh
fnm exec --using=26 node --import tsx --test tests/us/p736/guard*.test.ts tests/us/p736/batch.test.ts tests/us/p736/states/ME/state.test.ts
```
