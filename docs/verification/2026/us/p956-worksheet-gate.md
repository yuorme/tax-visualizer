# Filed worksheet acceptance gate

[#956](https://github.com/yuorme/tax-visualizer/issues/956) covers the shared [#889](https://github.com/yuorme/tax-visualizer/issues/889)
preview and promotion path used by [#736](https://github.com/yuorme/tax-visualizer/issues/736). The
[#950 review](https://github.com/yuorme/tax-visualizer/pull/950#issuecomment-7793660590) found two worksheet changes that
passed the preview after the digest was refreshed.

The filed expected total adds the net state return, each worksheet employee contribution, the net parcel bill,
sales tax, fuel tax, local charges, federal net income tax and FICA. A separate local refund lowers the expected
total once. State refund and credit cells are checked against the return, where the net state amount already includes
them. The Rhode Island municipal credit is checked against the parcel assumption and appears in the total through
the net property bill. When the worksheet supplies both an aligned and a statewide return, each total must pass on
its own. The gate allows a signed app-minus-worksheet difference of up to $15 in absolute value for each return.
The existing PolicyEngine diagnostics, signed comparisons and worked probes still run independently.
Legacy Colorado and Missouri statewide manifests cite PolicyEngine net income without a filed state return column.
Those amounts stay in the existing supplemental comparison.

The preview shows `filedWorksheetWorst` alongside its existing `worst` metric. Exceptions identify both the worksheet
fields and the return view whose total failed. The promoted ledger also records the signed filed worksheet delta.

## Reproduction

The two mutations are exercised offline with the affected worksheet rows and the pinned federal capture. From the
fixed checkout, run the same mutation assertions against the original scorer in a disposable copy, then run the full
regression file against the fix.

```sh
scratch=$(mktemp -d)
git archive 4eeb52ffb899320710670d61d8412d2d12108bac | tar -x -C "$scratch"
mkdir -p "$scratch/tests/us/p956"
cp tests/us/p956/worksheet.test.ts "$scratch/tests/us/p956/"
(cd "$scratch" && fnm exec --using=26 npm ci && fnm exec --using=26 node --import tsx --test \
  --test-name-pattern 'rejects a changed worksheet' tests/us/p956/worksheet.test.ts)
fnm exec --using=26 node --import tsx --test tests/us/p956/worksheet.test.ts
```

The two assertions fail against the original scorer and pass with the fix. The full regression file also checks an
unchanged Massachusetts household with a refundable circuit breaker, a refund sign reversal, missing cells, and the
inclusive $15 limit versus $15.01 from individually passing differences. The shared batch test copies the committed
North Carolina worksheet to scratch and confirms that a refreshed digest for a changed state return still blocks
preview and promotion.

I also ran the full preview and attempted promotion with the [#950 candidate captures](https://github.com/yuorme/tax-visualizer/tree/e4739c99a65b69709e075f67feb47f9942b00dea/tests/us/p736/states)
in a disposable checkout. Both unchanged states passed 30 of 30 before and after the fix. Raw PolicyEngine
mismatches stayed at zero after each mutation. Before the fix, the mutated state passed 30 of 30 and reached the
independent review check during promotion. With the fix, each passed 29 of 30 and promotion stopped at the worksheet
gate.

| Mutation | Change in signed total | App minus mutated worksheet | Unchanged state's worst filed delta |
| --- | ---: | ---: | ---: |
| Massachusetts joint working senior owner net tax from $2,175 to $2,200 | −$25.00 | −$22.00 | +$3.00 |
| Rhode Island single working senior pensioner owner TDI/TCI from $1,100 to $0 | +$1,100.00 | +$1,100.13 | +$2.00 |

All 18 state manifests committed at the base passed all 30 cases. The checks used their existing digests and files.
