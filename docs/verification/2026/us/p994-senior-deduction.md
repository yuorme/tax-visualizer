# Statewide deduction checks for 2026

[PolicyEngine US 2.162.1](https://pypi.org/project/policyengine-us/2.162.1/) includes
`additional_senior_deduction` in both `parameters/gov/irs/deductions/deductions_if_not_itemizing.yaml`
and `deductions_if_itemizing.yaml` for 2026. The app includes the age addition in the standard deduction
and reports [Schedule 1-A lines 37–43](../sources/p672-schedule-1a.txt#L261-L270) separately.
The [scorer](../../../../scripts/us/acceptance/compare.ts) checks ordinary against PE total less PE senior,
senior against PE senior, and their sum against PE total. Taxable income retains its own check.
Each limit is $15 inclusive. None of these differences enters annual tax.

For the [four senior profiles](p736-ny.md#eight-senior-deduction-checks), both tenures give the same split.
The single retiree has $18,150 ordinary plus $6,000, exceeding $23,500 AGI. The retired couple has
$35,500 plus twice $6,000, exceeding $41,100 AGI. Both taxable incomes floor at zero.
The single worker gets $6,000 − 6% × ($140,400 − $75,000) = $2,076 on top of $18,150.
The working couple has one eligible spouse and $80,500 AGI below $150,000, giving $33,850 plus $6,000.

## Scratch replay

Use the [pinned environment](p736.md#reproduce-the-comparison) and the worksheets linked below.
Export current inputs with `export.ts` (`--staged OR` for Oregon). Use
[Kentucky's corrected payments](p972-ky-gifts.md#acceptance-replay) in both views.
Regenerate each full statewide CSV with `oracle.py --supplement hand.csv` on the corresponding export.
The new senior column is required even for zero. Historical full captures and their hashes predate it.
The aligned and regional capture formats are unchanged.

Run `scoreCase` and `acceptsRun` from `3fee8820` and this change on the same 30 keys per state,
using the pinned aligned rows, scratch hand rows and fresh full supplement. Use the state notes' trial
findings where indicated. Count a key only when it changes from failing to passing all checks.

| Worksheet scenario | Before | After | Newly passing |
| --- | ---: | ---: | ---: |
| [DE](p736-de-ky.md#reproduce) | 22 | 30 | 8 |
| [KY](p736-de-ky.md#reproduce) | 22 | 30 | 8 |
| [MD](p736-md.md#reproduce-from-the-repository-root), occupancy proxy, raw | 4 | 8 | 4 |
| MD with 26 proposed line changes | 22 | 30 | 8 |
| [NY](p736-ny.md#reproduce) | 21 | 29 | 8 |
| [OR](p736-or.md#reproduce), matching payments, raw | 8 | 16 | 8 |
| OR with leave findings in both views | 22 | 30 | 8 |

The deduction check cleared all 40 senior keys. In the worksheet trials, increasing only the app's
statewide senior deduction by $1,000 rejected all 40 again.
The [regression test](../../../../tests/us/p736/batch.test.ts) also rejects a compensating $1,000
ordinary error and two $8 errors in the same direction.
All signed results were unchanged. NY's joint high itemizing renter still fails at −$15.2783 statewide.

These are conditional comparisons. State review remains with
[#904](https://github.com/yuorme/tax-visualizer/issues/904),
[#908](https://github.com/yuorme/tax-visualizer/issues/908),
[#907](https://github.com/yuorme/tax-visualizer/issues/907) and
[#906](https://github.com/yuorme/tax-visualizer/issues/906).
Publication remains with [#736](https://github.com/yuorme/tax-visualizer/issues/736).
