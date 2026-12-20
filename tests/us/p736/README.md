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
import assert from "node:assert/strict";
import { context } from "../../../../../scripts/us/acceptance/batch.ts";
import { guardCell, guardedPreview } from "../../../../../scripts/us/acceptance/guard.ts";

const { result, cases, raw, verify } = guardedPreview("ME", context());
guardCell("ME/homes", cases.length, 30, "count");
for (const { id } of result.runs) {
  assert.ok(raw.find(r => r.id === id)?.complete, id);
  const cell = result.tables.hand.get(id)?.["me-other-worker"];
  assert.ok(cell?.trim(), id);
  guardCell(`${id}/me-other-worker`, Number(cell), 0);
}
verify();
```

Call `verify()` after the assertions. It checks the capture rows, raw and staged scores,
household results, views, findings and blockers against the verified replay. Check original
inputs with `guardInput` and the pinned oracle row before applying claims. Use
`guardLiveHolds(ctx, result)` for an unmodified live preview, including unresolved renter cases.
The 30 homes, comparison columns and offered edits have separate identities. A failed
raw comparison still needs all its observations and applicable worksheets.

## Precision and mutation checks

Pass the full `STATE/profile/tenure/field` label. The committed comparison for that
cell takes precedence over the four-decimal default. Preserve tighter assertions and
record any existing bound in `precision` before wiring a new comparison. For example,
[Midwest](midwest.test.ts) checks live Iowa city income within a strict cent. The
captured worksheet cell itself must still match exactly.

| Cell                               | Comparison                                                                                              | Mutation in each direction                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Flag or count                      | Pass `"flag"` or `"count"` as the fourth argument. Require exact integers and restrict flags to 0 or 1. | 1                                                      |
| Whole-dollar live amount           | Allow only binary representation noise, `abs(actual - expected) <= 1e-9 * max(1, abs(actual))`.         | $0.01                                                  |
| Committed cent or four-place bound | Preserve the open interval around the expected amount.                                                  | $0.01 or 0.0001                                        |
| Other fractional amount            | Compare both values rounded to four places.                                                             | 0.0001                                                 |
| Previously exact value             | Pass `"exact"`. All captured rows and replayed scores retain exact checks.                              | $0.01 for whole dollars, 0.0001 for fractional amounts |

The same comparison must reject both probes around the pinned value, even when the
live value already differs slightly. Check presence before numeric conversion and
credit membership before summing. Keep independent calculations, the signed household
limit and comparisons between different methods (such as a continuous estimate and a
filed table) separate.

Run the shared checks and the state test together from the repository root.

```sh
fnm exec --using=26 node --import tsx --test tests/us/p736/guard.test.ts tests/us/p736/batch.test.ts tests/us/p736/states/ME/state.test.ts
```
