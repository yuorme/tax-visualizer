# Acceptance gate round-one review fixes

The [required Astra verdict](https://github.com/yuorme/tax-visualizer/pull/959#issuecomment-7795904028) and
[supplemental Sol verdict](https://github.com/yuorme/tax-visualizer/pull/959#issuecomment-7795997527) identified
worksheet components that could change while their net cells stayed fixed. The shared gate now checks those
components before allowing promotion. It still uses the net state return and net parcel bill once in the signed total.

- North Carolina's launch owner bill is $300,000 × 10 mills = $3,000 before the exclusion. The $1,500 base exclusion
  leaves $1,500 to pay. South Carolina starts at $12,000 assessed × 150 mills = $1,800. Its $300 base exclusion and
  $150 supplement leave $1,350. The gate checks both the individual relief amounts and the gross-to-net reconciliation.
  [Launch parcel assumptions](p843.md#owner-assumptions-and-signed-totals)
- Oregon checks the personal exemption and refundable credit lines, federal tax subtraction, and remittance in each
  return. Both high-itemizing profiles require their own worksheet federal net tax for each view. The signed total
  uses that value when required. Raw PolicyEngine diagnostics and the reviewed employee-leave correction still run.
  [Oregon worksheet](p736-or.md)
- Virginia checks the refundable EITC, nonrefundable low-income credit, and housing credit against the respective
  return credit buckets. The offline test uses the reviewed Virginia row, which had $1,322 of refundable EITC.
  [Virginia capture](https://github.com/yuorme/tax-visualizer/blob/1178b6dd/tests/us/p736/states/VA/hand.csv)
- Tests for the existing Rhode Island municipal, earned-income and dependent-care credit checks change one credit
  at a time. Companion tests change South Carolina's supplement and move North Carolina's exact state return by $1.

## Reproduction

The pre-fix archive includes the separate base merge that brought in the Oregon capture. Run these commands from the
fixed checkout. The first test run fails seven times because the scorer accepts the mutated evidence. The second run
includes the five tests for existing controls.

```sh
scratch=$(mktemp -d)
git archive dd264a386a461beb05d4c3cf2516f29a953a1aa0 | tar -x -C "$scratch"
cp tests/us/p956/round-one.test.ts "$scratch/tests/us/p956/"
(cd "$scratch" && fnm exec --using=26 npm ci && fnm exec --using=26 node --import tsx --test \
  --test-name-pattern 'review gap' tests/us/p956/round-one.test.ts)
fnm exec --using=26 node --import tsx --test tests/us/p956/round-one.test.ts
```

The scratch mutations to the committed worksheets regenerate their manifest digests, preserve the raw PolicyEngine
diagnostics, and test both the preview result and the promotion blocker. Virginia's affected row exercises the same
scorer with the independently captured values. A full scratch preview of the pinned Virginia capture passed 30 cases.
With the EITC zeroed and the digest refreshed, 29 cases passed and promotion stopped at the worksheet gate.
Removing Rhode Island's municipal and income-credit checks in scratch caused all three Rhode Island tests to fail.
