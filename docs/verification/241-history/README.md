# #241 / #182: historical claimant implementation and golden reconciliation

Class: Data. Data collector: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Implemented from the reviewed [SK](SK.md), [NS](NS.md), [NU](NU.md), [NB](NB.md), [NL](NL.md) and [PE](PE.md)
research. Those notes identify each annual guide, form line and cached publication; no new research was needed.

## Data and coverage

All 36 historical province files now copy the reviewed `claimants` mappings for 2019–2024. Their child amounts,
reduction programs, annual parameters and all other data fields are unchanged. Sources add the matching annual
guides and, for child programs, Schedule 2 publications from the cached source headers. No new estimates,
unsourced amounts, program ids, engine changes or senior-feature coverage are introduced.

Coverage is now 2019–2026: 2019–2025 is verified; 2026 remains an unchanged provisional continuation.
SK uses lower taxable income and Schedule 2 child transfers; NU uses lower net income and Schedule 2 transfers.
NS/PE use lower net income without child transfers. Family reductions permit either spouse; NB/NL/PE transfer
unused reductions, whereas NS does not. NS/NB/NL apply reductions after FTC; PE applies them before FTC.
SK/NU equal-income elections retain #92's documented interpretation; NS/PE ties are express guide elections.

The original brief expected only spouse cases to move. The orchestrator explicitly expanded scope to the
118 single-return foreign-dividend marginal cells below because each annual form requires the same after-FTC
ordering already enabled for 2025. This changes neither single-parent eligibility nor any household input.

## Golden audit and acceptance method

The comparison covers all 148 shared scenarios and all 13 provinces in each of 2019–2024. Inputs, assertions,
tolerances, scenario order and every other fixture are preserved. Captures were written to temporary files;
only verified changed numeric tokens were accepted into the six existing fixtures. Unchanged text was retained,
including a pre-existing Yukon `-0` token that JSON serialization otherwise normalizes to `0`.

Checks establishing the cause and scope:

- Removing only the six provinces' new claimant mappings reproduces every original 2019–2024 golden result.
- All substantive changed leaves belong to those six provinces. Non-spouse changes are exclusively the
  118 NB/NL/NS `margBy.fd` leaves below; every other non-spouse leaf is unchanged.
- For each of those 118 results, retaining the new mapping but changing only its reduction order back to
  `before-foreign-tax-credit` reproduces the entire original snapshot exactly. Thus every changed single cell
  is explained by ordering alone, without another allocation, parameter or engine correction.
- Current after-FTC rules reproduce all **1,924** locked 2025 province/scenario results exactly, including
  **246** non-spouse results in NB/NL/NS. All 2025 and 2026 fixtures remain untouched.
- For NS/PE, separate child-only and reduction-only runs identify **zero** changed leaves requiring both
  switches to reach their final value, in every year. Both programs are activated, but their changed leaves
  in these shared scenarios can be attributed separately. PE surtax changes are downstream effects of its
  child allocation, using the existing historical surtax data.

Counts below mean scalar numeric leaves, at the locked four-decimal precision. A case is one province/scenario
result, so a household changed in two provinces counts twice. `people[]` aggregates both spouses' corresponding
fields. No cell-by-cell list is committed.

### Changed cells (changed cases in parentheses)

| Year | SK | NS | NU | NB | NL | PE | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 263 (41) | 247 (30) | 122 (27) | 15 (15) | 7 (7) | 286 (27) | 940 (147) |
| 2020 | 268 (41) | 244 (30) | 122 (27) | 16 (16) | 7 (7) | 271 (27) | 928 (148) |
| 2021 | 268 (41) | 246 (30) | 122 (27) | 20 (20) | 7 (7) | 273 (27) | 936 (152) |
| 2022 | 255 (41) | 252 (30) | 122 (27) | 20 (20) | 7 (7) | 271 (27) | 927 (152) |
| 2023 | 246 (41) | 253 (30) | 122 (27) | 22 (22) | 7 (7) | 270 (27) | 920 (154) |
| 2024 | 247 (41) | 256 (30) | 122 (27) | 22 (22) | 7 (7) | 235 (27) | 889 (154) |

There are **5,540 changed cells in 907 province/scenario results**: 789 spouse results and 118 non-spouse results.
All non-spouse results have exactly one changed cell.

Nine aggregate dollar leaves move by one `$0.0001` serialization quantum despite unchanged mathematical tax.
Their unrounded old/new differences are at most `1.4552e-11`, caused by the changed allocation's arithmetic
order. For example, 2019 SK scenario 89 has total child relief `4 × 6094 × .105 = $2,559.48` under either
allocation. With the $55,000 earner's EI capped at `53100 × .0162 = $860.22`, independent Decimal calculations
give federal tax `$8,734.52825` and provincial tax `$2,885.3339`, totaling **$11,619.86215**.
The old binary sum is `11619.862149999999`; the new sum is `11619.86215`, so the locked value moves
`11619.8621 → 11619.8622`. These unavoidable rounding ties are included in the counts; no tolerance changes.

### Single-return ordering changes

| Year | NB | NL | NS | Total |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 10 | 5 | 2 | 17 |
| 2020 | 11 | 5 | 2 | 18 |
| 2021 | 14 | 5 | 2 | 21 |
| 2022 | 14 | 5 | 2 | 21 |
| 2023 | 16 | 3 | 2 | 21 |
| 2024 | 15 | 3 | 2 | 20 |
| Total | 80 | 26 | 12 | 118 |

## Independent recalculations

The following arithmetic uses the reviewed notes' form lines, without reading engine outputs as expectations.
Other-income examples avoid contribution bases; the single-return samples separately calculate 2019 payroll.
Unrounded products are retained until the shared fixture's four-decimal serialization.

### Spouse child claims and transfers

- **SK, 2019:** one child, other income $20,000/$35,000, BPA $16,065. SK(S2) capacity is
  `20000 - 16065 = 3935`; unused base `6094 - 3935 = 2159`, giving receiver credit `2159 × .105 = 226.695`.
  Donor uses `$413.175`; receiver owes `(35000 - 16065) × .105 - 226.695 = 1761.48`; donor owes zero.
  The old higher-earner claim instead left `$413.175` on the donor and `$1,348.305` on the receiver: same total,
  different legal ownership. In shared scenario 11 (employment $120,000/zero, three children), the initial base
  moves from the higher earner to the zero-income spouse; all `$18,282 × .105 = $1,919.61` transfers back.
  Household provincial tax stays **$8,421.6654**.
- **NU, 2019:** other income $16,600/$35,000, one young child. NU(S2) capacity is `16600 - 16000 = 600`;
  unused base `1200 - 600 = 600`. Each spouse uses `$600 × .04 = $24`; donor tax is zero and receiver tax
  is `(35000 - 16000) × .04 - 24 = $736`. Scenario 11's two young children instead transfer the full
  `$2,400 × .04 = $96`, leaving household provincial tax unchanged at **$6,096.5927**.
- **NS, 2019 scenario 11:** the lower-net-income zero-income spouse owns the $2,400 young-child base and
  cannot use or transfer it. The legacy higher-earner claim saved `$2400 × .0879 = $210.96`.
  Provincial tax therefore moves **$15,361.2565 → $15,572.2165**; the family reduction is exhausted.
- **PE, 2019 scenario 11:** the same mandatory zero-income claim loses `$2400 × .098 = $235.20` of credit.
  The higher earner remains above the old surtax threshold, so the surtax increases `$23.52` as well.
  Provincial tax moves **$14,866.0412 → $15,124.7612**, a `$235.20 × 1.1 = $258.72` increase.
  In 2024 the existing surtax is absent; the corresponding two-child credit loss is `$2400 × .0965 = $231.60`.

### Spouse reductions, FTC order and unused balances

These independently frozen feature cases use two positive incomes, with personal credits switched off to isolate
the form lines. In NB/NL, the lower spouse has $12,000 other income and the higher has $8,000 other plus $8,000
foreign income. Withholding exceeds both FTC limits; T2036 removes half the higher spouse's provincial tax.

- **NB, 2019:** family reduction `1330 - .03 × (28000 - 17130) = 1003.90` (NB428 line 77).
  Higher-spouse tax after FTC is `16000 × .0968 / 2 = 774.40` (line 58). They use $774.40 and transfer
  `$229.50` through lines 79–81/59. The lower spouse owes `12000 × .0968 - 229.50 = $932.10`.
  The old before-FTC/non-transfer calculation instead left `$1,434.05` combined tax.
- **NL, 2019:** family income is below $34,417, so line 91 reduction is `$850 + $474 = $1,324`.
  Higher-spouse post-FTC capacity is `16000 × .087 / 2 = $696`; lines 95–97 transfer `$628`.
  The lower spouse owes `12000 × .087 - 628 = $416`, versus `$1,078` under the old calculation.
- **NS, 2019:** with $12,000 other/$16,000 foreign and two older children, family entitlement is
  `300 + 300 + 2 × 165 - .05 × (28000 - 15000) = $280` (NS428 line 70).
  FTC eliminates the higher earner's tax, so elect the domestic spouse: `12000 × .0879 - 280 = $774.80`,
  versus $1,054.80 under the old higher-earner election. No unused reduction can transfer.
- **PE, 2019:** with $12,000 other/$16,000 foreign and no children, entitlement is
  `700 - .05 × (28000 - 17000) = $150` (PE428 line 83). Elect the domestic spouse before FTC:
  `12000 × .098 - 150 = $1,026`, versus $1,176 under the old higher-earner election.
  The foreign spouse still claims their full `$16000 × .098 = $1,568` FTC later, at line 85.

An existing NL investment-tax golden also checks transfer saturation independently. In 2019 scenario 143,
removing investment income leaves net incomes $16,972.25/$14,982.75 and the full $1,324 family reduction.
Provincial taxes before reduction are `(16972.25 - 9414 - 915.75 - 356.40) × .087 = $546.8907` and
`(14982.75 - 9414 - 569.25 - 243) × .087 = $413.8155`. The old claim exhausted the first tax only.
The unused `$777.1093` now clears the second tax too. The actual investment-income household has no reduction,
so `invTax` rises **$10,790.8257 → $11,204.6412**, exactly `$413.8155`.

### Changed single-return marginal cells: full form calculations

NB/NL use 2019 shared scenario 3: employment $25,000, no children, 15% foreign withholding. NS uses scenario 23:
employment $30,000, two older children, eligible-dependant claim, refundable credits off. The counterfactual adds
$100 foreign dividends, without changing employment. The marginal rate is the tax change divided by $100.

2019 payroll: base CPP `(wage - 3500) × .0495`; enhanced deduction `(wage - 3500) × .0015`; EI `wage × .0162`.
At $25,000 these are `$1,064.25 / $32.25 / $405`; at $30,000, `$1,311.75 / $39.75 / $486`.
Net incomes are therefore $24,967.75/$29,960.25 before the bump and $25,067.75/$30,060.25 after it.

Federal pre-FTC tax at $25,000 is `(24967.75 - 12069 - 1222 - 1064.25 - 405) × .15 = $1,531.125`;
after the bump it is $1,546.125. The NS parent claims a second $12,069 dependant base, giving
`(29960.25 - 2 × 12069 - 1222 - 1311.75 - 486) × .15 = $420.375`, then $435.375 after the bump.
Federal FTC is the bumped federal tax times `100 / bumped net income`: $6.167785302 for NB/NL and
$1.448341248 for NS. Each provincial share cap is below the remaining withholding, so it controls T2036.

| Form quantity | NB | NL | NS |
| --- | ---: | ---: | ---: |
| Provincial tax before FTC/reduction, base | 1281.099600 | 1225.351500 | 532.252067 |
| Provincial tax before FTC/reduction, +$100 | 1290.779600 | 1234.051500 | 548.256867 |
| Reduction, base | 429.867500 | 111.800000 | 16.987500 |
| Reduction, +$100 | 426.867500 | 95.800000 | 11.987500 |
| Correct bumped FTC: pre-reduction tax × share | 5.149164165 | 4.922865036 | 1.823859971 |
| Old bumped FTC: post-reduction tax × share | 3.446308903 | 4.540700701 | 1.783981727 |
| Independent old marginal | .330659057953 | .439915139971 | .477724770253 |
| Independent corrected marginal | .313630505331 | .436093496624 | .477325987808 |
| Locked old → corrected | .3307 → .3136 | .4399 → .4361 | .4777 → .4773 |

NB provincial tax is `(net - 10264 - CPP - EI) × .0968`; reduction is
`665 - .03 × (net - 17130)`. NB428 FTC line 57 precedes balance 58 and reduction 77.
NL provincial tax is `(net - 9414 - CPP - EI) × .087`; reduction is
`850 - .16 × (net - 20354)`. NL428 FTC line 60 precedes balances 61/72 and reduction 91.
NS uses the 29,590 first-band ceiling and rates .0879/.1495, less CPP/EI credits and two personal bases.
Each personal/dependant base is `11481 - .06 × (net - 25000)`: $11,183.385 before/$11,177.385 after the bump.
Its reduction is `300 + 300 + 165 - .05 × (net - 15000)`, excluding the eligible-dependant child once.
NS428 FTC line 50 precedes balances 51/58 and reduction 70.

For each sample, sum federal tax less federal FTC, provincial tax less provincial FTC less the reduction,
and foreign withholding ($15 after the bump). Subtract the base sum, then divide by 100. Payroll is constant.
Refundable-benefit changes are zero over these intervals: NB/NL workers benefits are exhausted, other relevant
benefit amounts are flat here, and the NS sample disables refundable credits while child benefits are flat here.
These calculations use Decimal arithmetic and import no engine or runtime data. The new tests lock the full
unrounded marginal values and verify that deliberately wrong before-FTC ordering reproduces the old values.

## Rule-to-golden and targeted-test map

`tests/claimants-history.test.ts` contains **201** independent feature tests with frozen annual constants and
form arithmetic; there is no capture mode. The main cases use two earners in every province/year. Material
boundaries test child capacity zero, partial, one dollar below full use, full use and one dollar above full use.

| Activated rule path | Independent feature tests / shared golden coverage |
| --- | --- |
| SK/NU lower-income initial child claim and S2 | Annual full/partial/zero capacity and upper-bracket tests; 41 SK / 27 NU changed results per year |
| S2 excludes donor FTC and uses tax-equivalent base | Annual upper-bracket foreign-donor cases; tied-claim cases; donor/receiver breakdown assertions |
| NS/PE child has no unused transfer | Annual capacity boundaries and tied foreign/domestic cases; scenario 11 recomputations above |
| NS whole-family election without unused transfer | Annual foreign-tax election and both-returns-insufficient cases; NS `lowRed` and marginal fields |
| NB/NL post-FTC election and unused transfer once | Annual mixed foreign-income couples; NL scenario 143 investment counterfactual; NB/NL marginal fields |
| PE election/unused transfer before FTC | Annual domestic/foreign election and both-returns-insufficient cases; PE `lowRed` fields |
| NB/NL/NS single-return order | Annual single mixed-income cases plus three full 2019 marginal recalculations; all 118 cells isolated above |
| Spouse ordering and tied claims | Every two-spouse feature case reverses spouses and verifies the same total; annual ties for all child programs |

Existing `tests/notes.test.ts` now requires program-specific claimant wording for 2019–2024, retaining the
unrelated Manitoba assertions. Existing `tests/pei-young-children.test.ts` replaces only the obsolete historical
omission assertion with the exact reviewed lower-net-income/non-transfer mapping. Its other assertions remain.
`tests/e2e/ledger-order.mjs` changes only the 2024 NB expectation to FTC before reduction and corrects its
obsolete no-claimant-data comment. The orchestrator authorized this additional browser-test scope explicitly.

The general claimant wording switches automatically from the data. The separate PE footer still contains its
pre-existing sentence describing a 2025 coverage step; `src/` is outside this implementation's authorized scope.
This is a remaining prose limitation, not a remaining historical tax-rule gap.

## Changed cells by year, province and field

### SK

| Field | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `avg` | 4 | 5 | 5 | 5 | 5 | 5 |
| `gross` | 4 | 5 | 5 | 5 | 5 | 5 |
| `grossAvg` | 4 | 5 | 5 | 5 | 5 | 5 |
| `incomeTax` | 5 | 5 | 5 | 5 | 5 | 5 |
| `invTax` | 2 | 2 | 2 | 2 | 2 | 2 |
| `marg` | 4 | 4 | 4 | 2 | 1 | 1 |
| `margBy.cg` | 4 | 4 | 4 | 2 | 1 | 1 |
| `margBy.ed` | 6 | 6 | 6 | 4 | 3 | 3 |
| `margBy.fd` | 7 | 7 | 7 | 5 | 4 | 4 |
| `margBy.nd` | 6 | 6 | 6 | 4 | 3 | 3 |
| `margBy.ord` | 4 | 4 | 4 | 2 | 1 | 1 |
| `netTotal` | 5 | 5 | 5 | 6 | 5 | 7 |
| `people[].kidAmt` | 80 | 80 | 80 | 80 | 80 | 80 |
| `people[].pDtc` | 1 | 1 | 1 | 1 | 1 | 1 |
| `people[].pFtc` | 2 | 2 | 2 | 2 | 2 | 2 |
| `people[].pKid` | 39 | 39 | 39 | 39 | 38 | 38 |
| `people[].prov` | 39 | 39 | 39 | 38 | 37 | 37 |
| `people[].total` | 39 | 39 | 39 | 38 | 37 | 37 |
| `prov` | 4 | 5 | 5 | 5 | 6 | 5 |
| `total` | 4 | 5 | 5 | 5 | 5 | 5 |

### NS

| Field | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `avg` | 9 | 9 | 9 | 10 | 10 | 10 |
| `gross` | 9 | 9 | 9 | 10 | 10 | 10 |
| `grossAvg` | 9 | 9 | 9 | 10 | 10 | 10 |
| `incomeTax` | 9 | 9 | 9 | 10 | 10 | 10 |
| `invTax` | 3 | 2 | 2 | 2 | 2 | 3 |
| `marg` | 1 | 1 | 1 | 1 | 1 | 1 |
| `margBy.cg` | 3 | 2 | 4 | 3 | 3 | 3 |
| `margBy.ed` | 1 | 1 | 1 | 1 | 1 | 1 |
| `margBy.fd` | 10 | 9 | 9 | 9 | 10 | 10 |
| `margBy.nd` | 1 | 1 | 1 | 1 | 1 | 2 |
| `margBy.ord` | 1 | 1 | 1 | 1 | 1 | 1 |
| `netTotal` | 9 | 9 | 9 | 10 | 10 | 10 |
| `people[].kidAmt` | 52 | 52 | 52 | 52 | 52 | 52 |
| `people[].lowRed` | 1 | 1 | 1 | 1 | 1 | 1 |
| `people[].pKid` | 37 | 37 | 37 | 37 | 37 | 37 |
| `people[].prov` | 37 | 37 | 37 | 37 | 37 | 37 |
| `people[].total` | 37 | 37 | 37 | 37 | 37 | 37 |
| `prov` | 9 | 9 | 9 | 10 | 10 | 11 |
| `total` | 9 | 9 | 9 | 10 | 10 | 10 |

### NU

| Field | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `margBy.fd` | 4 | 4 | 4 | 4 | 4 | 4 |
| `people[].kidAmt` | 52 | 52 | 52 | 52 | 52 | 52 |
| `people[].pKid` | 22 | 22 | 22 | 22 | 22 | 22 |
| `people[].prov` | 22 | 22 | 22 | 22 | 22 | 22 |
| `people[].total` | 22 | 22 | 22 | 22 | 22 | 22 |

### NB

| Field | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `invTax` | 1 | 1 | 1 | 1 | 1 | 1 |
| `margBy.fd` | 14 | 15 | 19 | 19 | 21 | 21 |

### NL

| Field | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `invTax` | 1 | 1 | 1 | 1 | 1 | 1 |
| `margBy.fd` | 6 | 6 | 6 | 6 | 6 | 6 |

### PE

| Field | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `avg` | 13 | 12 | 12 | 11 | 10 | 8 |
| `gross` | 15 | 14 | 14 | 14 | 14 | 8 |
| `grossAvg` | 12 | 11 | 12 | 11 | 11 | 8 |
| `incomeTax` | 15 | 14 | 14 | 14 | 14 | 8 |
| `invTax` | 2 | 2 | 2 | 3 | 3 | 2 |
| `marg` | 1 | 0 | 0 | 0 | 0 | 1 |
| `margBy.cg` | 1 | 0 | 1 | 0 | 1 | 8 |
| `margBy.ed` | 1 | 0 | 0 | 0 | 0 | 1 |
| `margBy.fd` | 5 | 4 | 4 | 6 | 5 | 5 |
| `margBy.nd` | 1 | 0 | 0 | 0 | 1 | 1 |
| `margBy.ord` | 1 | 0 | 0 | 0 | 0 | 1 |
| `netTotal` | 15 | 14 | 14 | 14 | 14 | 8 |
| `people[].kidAmt` | 52 | 52 | 52 | 52 | 52 | 52 |
| `people[].lowRed` | 2 | 2 | 2 | 1 | 2 | 2 |
| `people[].pDtc` | 1 | 1 | 1 | 1 | 1 | 1 |
| `people[].pKid` | 38 | 38 | 38 | 37 | 37 | 37 |
| `people[].prov` | 36 | 35 | 35 | 35 | 34 | 34 |
| `people[].surtax` | 9 | 9 | 9 | 9 | 9 | 0 |
| `people[].total` | 36 | 35 | 35 | 35 | 34 | 34 |
| `prov` | 15 | 14 | 14 | 14 | 14 | 8 |
| `total` | 15 | 14 | 14 | 14 | 14 | 8 |

## Year-diff and validation

All six requested `npm run year-diff -- <year>` commands completed. Their complete reports are byte-identical
with and without the added claimant mappings: **zero new warnings or changed report entries**. The new fields
are identical rule selectors in each year; sources are excluded by the reporter. Every flagged numeric value
is an untouched pre-existing annual parameter, not a new estimate or carried-forward amount in this PR.
The reviewed jurisdiction notes independently confirm the preserved child/reduction amounts, including frozen
NS amounts and the separate historical PE rate/surtax changes. Unrelated historical flags remain with the
existing annual verification work; this data-only back-fill does not change or re-research them.

| Requested year | Compared years | Changed | Over 15% | Unchanged flags | Added | Removed | Replaced |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 2019–2020 | 254 | 44 | 138 | 6 | 6 | 11 |
| 2020 | 2019–2020 | 254 | 44 | 138 | 6 | 6 | 11 |
| 2021 | 2020–2021 | 313 | 78 | 154 | 3 | 0 | 6 |
| 2022 | 2021–2022 | 310 | 60 | 129 | 10 | 3 | 6 |
| 2023 | 2022–2023 | 375 | 124 | 113 | 15 | 3 | 5 |
| 2024 | 2023–2024 | 442 | 122 | 143 | 15 | 3 | 2 |

Validation on the branch containing completed main performance work: `npm ci`, `npm run format` and
`npm run check` pass, including lint, typecheck, **4,966 tests** (zero failures/skips), build and browser smoke.
The 201 new targeted tests pass independently. Browser coverage is **62 pages, 391 states, 60 contrast scans**,
including desktop, 430 px and 375 px in light and dark mode.
The initial sandboxed run reached the build but macOS denied Chromium's Mach-port bootstrap registration.
The full check repeated with browser-launch permission then found an obsolete 2024 NB ledger-order expectation
in `tests/e2e/ledger-order.mjs`; the UI already renders the correct FTC-first order from data. After the approved
expectation/comment correction, the final full check passed. All six year-diff commands and
the report-isolation comparisons pass. `git diff --check` passes; the diff against main contains no `src/`
changes, and all unrelated golden inputs, values and tolerances are preserved.
