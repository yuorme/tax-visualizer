# Whole-dollar US money inputs, 2026

The user authorized removing golden cases whose sole purpose was a rounding boundary requiring fractional
dollars of entered money. The original cases passed. This change aligns coverage with the input scope while
preserving the whole-dollar boundaries and the rounding of calculated amounts. [Decision #509][decision] ·
[Cleanup #510][cleanup].

The inventory exceeded the 40-case split point. For example, P8a alone supplies 18 wages one cent below an IRS
table cutoff for each of CA, NY and TX. This first change covers the federal P5 and NJ Worksheet H directories.

## Federal earned income tax credit

In `tests/us/p5/golden.json`, all three cases enter the listed wage directly for a single filer with three
qualifying children. No whole-dollar wage falls between $0 and $1 or between $1 and $2. The first published row
covers $1 through $49 and gives this family $11. At $0 there are no earnings and the credit is $0.
[Pinned IRS table, first row](../../../../tests/us/p5/inputs/reference-tables.txt#L508).

| Original case | Entered wage | Disposition and whole-dollar coverage |
| --- | ---: | --- |
| `EITC quarter dollar below first row` | $0.25 | Removed. `EITC zero wages below first row` covers the only whole dollar below the row. |
| `EITC immediately below first row` | $0.999 | Converted to `EITC zero wages below first row` at $0, retaining the $0 credit assertion. |
| `EITC immediately above first row` | $1.001 | Removed. `EITC first row inclusive` checks $1. The publisher-row test also checks $49. |

P5's three fractional payroll fixtures exercise accepted compensation, combined mandatory and elected Roth payments,
and exact decimal arithmetic with exponent-form inputs. They assert the wage calculator's outputs directly and
do not select a rounded table or return line. They retain their original inputs. [Payroll derivations][payroll].

## New Jersey property tax deduction or credit

Worksheet H rounds an owner's tax bill or 18% of a tenant's qualifying rent, then caps the deduction at $15,000.
Positive rent can qualify for the $50 credit even when the deduction rounds to zero. The following cases are in
`tests/us/p6-nj-housing/golden.json`. [Worksheet H and rounding sources][nj].

| Original case | Entered payment | Disposition and whole-dollar coverage |
| --- | ---: | --- |
| `owner-below-cap` | $14,999.49 bill | Restored the original bill and its $14,999 deduction. `owner-estimate-below-cap` reaches the same deduction from a whole-dollar home value. |
| `owner-rounds-to-cap` | $14,999.50 bill | Restored the exact tie and its $15,000 deduction. `owner-estimate-rounds-to-cap` reaches it from the next whole-dollar home value. |
| `renter-below-half` | $4,024.99 rent | Converted to $4,024. Its $724.32 equivalent rounds to $724, beside `renter-at-half` at $4,025 × 18% = $724.50 → $725. |
| `renter-rounded-zero` | $2.77 rent | Removed. `renter-whole-dollar-rounded-zero` checks that $2 × 18% = $0.36 gives a $0 deduction and the credit column still pays $50. |
| `renter-first-dollar` | $2.78 rent | Converted to $3, the first whole-dollar rent yielding a $1 deduction ($0.54 rounded). |

`renter-credit-wins-with-tax` and `head-child-credit-band` retain $2,777.78 of rent. Their $500 deduction tests
which election wins and whether the child credit is recalculated in each column. [Worked examples][nj].

The resolver multiplies the entered home value by the NJ effective tax rate, 23,015,962,900 / 1,436,187,203,700.
The two closest homes around the rounding threshold produce different raw bills from the original fixtures,
so the suite keeps the originals and adds the pair below. [Collector rate][nj-rate] · [Bill resolver][resolver].

| Whole-dollar home value | Estimated bill (4 decimals) | Deduction | Taxable income | Child credit |
| ---: | ---: | ---: | ---: | ---: |
| $935,963 | $14,999.4998 | $14,999 | $30,001 | $1,000 |
| $935,964 | $14,999.5158 | $15,000 | $30,000 | $1,250 |

Both heads of household earn $47,500 and claim a newborn. The $1,000 adult and $1,500 dependent exemptions
leave $45,000 before the housing deduction. In the credit column both retain $45,000 taxable income, a $750
child credit and a $50 property credit. Both columns run in the preliminary and final passes. [NJ sources][nj].

## Reachable rounding in the deferred inventory

The same owner-bill calculation applies across states. These consecutive home values bracket the listed
bill boundary using the collector rates. Preserve coverage for the computed owner bill in each worksheet.
[Midwest collector][mw-rates] · [West collector][west-rates].

| Worksheet | Whole-dollar home values | Bill boundary |
| --- | ---: | ---: |
| IN owner deduction | $56,418 / $56,419 | $432.50 |
| MO itemized tax share | $2,398,407 / $2,398,408 | $19,750.50 |
| OR itemized categories | $113,807 / $113,808 | $909.50 |
| ID SALT payment | $7,245,437 / $7,245,438 | $30,400.50 |
| AZ itemized categories | $209,039 / $209,040 | $909.50 |
| CO / MT tax addbacks | $1,899,076 / $1,899,077 (CO), $1,629,211 / $1,629,212 (MT) | $10,000.50 |
| NM county rebate | $55,899 / $55,900 | $334.50 |
| UT Schedule A | $645,662 / $645,663 | $3,000.50 |

Several other calculations can produce fractions from whole-dollar inputs:

- OR and CO already test $150,000 wages × 0.071% = $106.50 of local income tax. Keep SALT payments, ratios,
  federal deduction and signed taxable-income rounding, including MO's 60.5% share and NM's four-place ratio.
  [Integrated election cases][elections].
- MD requires an entered gross bill for the homeowner credit. At a $700,000 assessment the eligible share is 3/7.
  With $8,125 wages and a $14 bill the excess is $6 − $5 = $1. With $12,100 wages and a $392 bill it is
  $168 − ($4,000 × 4% + $100 × 6.5%) = $1.50. Keep both the minimum and half-up award. Whole-dollar rent
  likewise produces a fractional deemed tax before the renter contribution. [MD credit rules][md].
- Preserve MI's taxable-value tie ($339,601 × 50% = $169,800.50), AR's rounded spouse deduction shares,
  percentage floors for medical expenses and gifts, and NY's per-worker payroll cap. Each can arise with
  whole-dollar amounts. The fraction in an entered spouse wage, gift, or rent requires a separate decision
  from the fraction calculated on that entry. [MI housing rules][mi] · [AR allocation][ar] · [NY payroll][ny].

## Mutation results

Each named whole-dollar test passed against the original code and failed an assertion when run against its
individual mutation in a temporary copy.

| Deliberate change | Whole-dollar test detecting it |
| --- | --- |
| Admit $0 to the first EITC row | `EITC zero wages below first row` |
| Round earnings down to a full $50 band before the EITC eligibility check | `EITC first row inclusive` |
| Floor the computed owner bill | `owner-estimate-rounds-to-cap` (deduction falls from $15,000 to $14,999) |
| Ceil the computed owner bill | `owner-estimate-below-cap` (deduction rises from $14,999 to $15,000) |
| Omit the property deduction cap | `joint-owner-over-cap` |
| Round the rent equivalent upward | `renter-below-half` |
| Truncate the rent equivalent | `renter-at-half` and `renter-first-dollar` |
| Test the rounded equivalent for positive payment | `renter-whole-dollar-rounded-zero` |

## Part 2 — state income bases

The first five directories in the [deferred case inventory][inventory] contain 43 goldens. Of those, 26 were
removed, 13 converted and four kept verbatim. The five suites passed 874 tests on the base and 848 after the
edits. All surviving expected values match the base, including every spouse column and filing candidate.
Paths below are relative to `tests/us/`.

For these wage-only returns, accepted Section 125 premiums are capped at gross wages. Traditional deferrals
are capped at the remaining pay and the year's integer dollar limits, including catch-up and mandatory Roth.
The pinned default annual premiums are also whole dollars. Subtracting these accepted amounts leaves
whole-dollar wages for each spouse and for the household. PA subtracts Section 125 premiums and keeps
traditional deferrals in compensation. Deductions, FICA and housing payments enter later lines.
[Wage calculations][payroll] · [PA filing calculations](p6a-ne.md#round-2-review-corrections).

### Pilot and Northeast

Each row required a discrepancy between rounding two wage entries separately and rounding their sum.
With whole-dollar accepted wages, the entries sum exactly. DC allocates the deduction after computing
spouse income. PA's two individual returns can still have different compensation and a shared joint AGI.

| File | Removed ID | Original spouse wages | Surviving whole-dollar case |
| --- | --- | --- | --- |
| `p6a/golden.json` | `dc-schedule-s-fractional-wages-round-up` | $10,000.49 / $20,000.49 | `dc-schedule-s-second-spouse-exclusions` checks wage ownership and deduction allocation. |
| `p6a/golden.json` | `dc-schedule-s-fractional-wages-round-down` | $10,000.51 / $20,000.51 | `dc-schedule-s-zero-floor` and the asymmetric Schedule S enumeration check both spouse columns. |
| `p6a-ne/filing-golden.json` | `pa-rounding-add-dollar-to-first` | $10,000.49 / $20,000.49 | `pa-own-wages-and-premiums` checks separate compensation. The original columns totaled $30,000 beside joint AGI of $30,001. |
| `p6a-ne/filing-golden.json` | `pa-rounding-remove-dollar-from-first` | $10,000.51 / $20,000.51 | Same control. The original columns totaled $30,002 beside $30,001. |
| `p6a-ne/golden.json` | `pa-rounding-10000.49`, `pa-rounding-10000.51` | $10,000.49 / $20,000.49 and $10,000.51 / $20,000.51, respectively | `pa-joint-ownership` checks joint compensation of $90,000 + $60,000 − $10,000 = $140,000. |

### Midwest

IL tests federal AGI. OH subtracts a whole-dollar medical allowance before testing its tiers. WI subtracts
100% of accepted after-tax premiums, capped at wage income. Each resulting band input is integral. KS combines
entered expenses and accepted after-tax premiums. OH enters them on separate lines. Neither payment can acquire
cents from its wage cap. The AGI percentage floors in both worksheets can still produce fractions.
[Midwest worksheets and derivations](p6a-mw.md).

| File in `p6a-mw/` | Original ID | Original input | Disposition and surviving whole-dollar case |
| --- | --- | --- | --- |
| `golden.json` | `il-rounded-cutoff`, `il-rounded-above` | Wages $250,000.49 / $250,000.50 | Removed. `il-cutoff-250000` and `il-cutoff-250001` bracket the exemption. |
| `golden.json` | `ks-combined-medical-rounding` | $7,500.49 expense + $0.49 premium | Converted to `ks-combined-medical-above-floor`. $7,500 + $1 exceeds 7.5% of $100,000 by $1. |
| `golden.json` | `oh-rounded-band` | Wages $40,000.50 | Removed. `oh-tier-40000` and `oh-tier-40001` check the adjacent exemption tiers. |
| `golden.json` | `mo-round-income` | Wages $10,000.49 / $20,000.49 | Converted to `mo-spouse-deductions-at-zero-taxable` with $10,001 / $20,000. Only the wage reconciliation needs cents. $10,001 / $30,001 rounds to 33%, giving $10,626 / $21,574 of the $32,200 deduction. |
| `golden.json` | `wi-band-50000.49`, `wi-band-49999.5` | Wages $50,000.49 / $49,999.50 | Removed. `wi-band-49999` and `wi-band-50000` keep the table transition. |
| `round2-golden.json` | `oh-separate-medical-lines-5000.49-32500.49` | $5,000.49 premium / $32,500.49 expense | Removed. `oh-medical-7500` checks equality at the floor and `oh-tier-500000` checks the resulting exemption cutoff. |
| `round2-golden.json` | `oh-separate-medical-lines-5000.5-32500.49` | $5,000.50 / $32,500.49 | Converted to `oh-premium-and-expenses-cross-tier`. $5,001 + $32,500 − 7.5% × $500,000 = $1, taking MAGI to $499,999. |
| `round2-golden.json` | `oh-separate-medical-lines-5000.49-32500.5` | $5,000.49 / $32,500.50 | Removed. `oh-medical-crosses-tier-500000` enters $37,501 of expenses and checks the same $1 subtraction. |
| `round6-golden.json` | `mo-worksheet-magi-rounds-to-threshold` | Wages $505,000.49 | Removed. Wage-only MAGI is integral. `mo-salt-at-magi-phase-down-start` already checks $505,000 and direct removal of $10,040. |
| `round6-golden.json` | `mo-worksheet-magi-rounds-above-threshold` | Wages $505,000.50 | Converted to `mo-worksheet-first-dollar-above-threshold` at $505,001. The worksheet removes 50% of $20,040, leaving a $61,527 deduction and $443,474 taxable. |

Four Midwest fixtures retain their original inputs and expectations. IN's `round4-golden.json` keeps
`in-owner-payment-half-dollar`. The adjacent whole-dollar homes above give bills of $432.4965 and $432.5042.
MO's `mo-worksheet-rounding-golden.json` keeps `mo-worksheet-line1-rounds-total-down-at-share-tie` and
`mo-worksheet-line2-rounds-income-tax-up-at-share-tie`. Its `round7-golden.json` keeps
`mo-worksheet-line1-rounds-total`. A home value times the collector rate gives a fractional property bill,
and percentage-based local taxes can give fractional income-tax payments. MO rounds the sum and the income-tax
line separately. The first two fixtures produce $30,250 / $50,000 = 60.5% → 61%. The third produces
$30,250 / $50,001 → 60%. The Social Security wage cap and Medicare lines affect the deduction after this
allocation. [Collector rates][mw-rates] · [MO worksheet calculations](p6a-mw.md#round-7-worksheet-entries).

### South Atlantic

DE allocates itemized deductions after computing each spouse's accepted wages. GA caps the eligible spouse's
own wages, and MD caps the lesser spouse's wages at $1,200. NC, MD and WV use wage-only federal AGI for the
listed thresholds. None of those wage or cap operations can create fractional dollars. DE's subsequent
deduction share can. [South Atlantic calculations](p6a-sa.md).

| File in `p6a-sa/` | Original ID | Original wages | Disposition and surviving whole-dollar case |
| --- | --- | --- | --- |
| `filing-golden.json` | `de-spouse-owned-accepted-wages` | $70,000.40 / $30,000.40 | Converted in place. $70,001 − $10,000 premium and $30,000 − $5,000 deferral give the original $60,001 / $25,000. |
| `filing-golden.json` | `de-itemized-rounding-reconciliation` | $70,000.40 / $30,000.40 | Converted to `de-itemized-rounded-spouse-share` with the same whole-dollar wages as above. $20,000 × $60,001 / $85,001 = $14,117.716… → $14,118, leaving $5,882. |
| `golden.json` | `ga-fractional-wage-exclusion` | $4,000.40 / $8,000.40 | Removed. `ga-spouse-own-exclusion` retains the age test and the eligible worker's own wage cap. |
| `golden.json` | `md-fractional-spouse-subtraction` | $50,000.40 / $1,199.40 | Removed. `md-lesser-spouse-1199` and `md-lesser-spouse-1200` cover the lesser wage and cap. |
| `golden.json` | `wv-fractional-exclusion` | $9,999.40 | Removed. `wv-single-9999` covers the full exclusion below the cliff. |
| `golden.json` | `nc-rounded-band-20000.49`, `nc-rounded-band-20000.5` | $20,000.49 / $20,000.50 | Removed. `nc-child-20000` and `nc-child-20001` retain the child deduction step. |
| `golden.json` | `md-rounded-band-100000.49`, `md-rounded-band-100000.5` | $100,000.49 / $100,000.50 | Removed. `md-single-100000` and `md-single-100001` retain the exemption step. |
| `golden.json` | `wv-rounded-cliff-10000.49`, `wv-rounded-cliff-10000.5` | $10,000.49 / $10,000.50 | Removed. `wv-single-10000` and `wv-single-10001` keep both sides of the exclusion cliff. |

In `round2.test.ts`, the direct NC/MD/WV band test now enters $20,000/$100,000/$10,000 in place of
$20,000.49/$100,000.49/$10,000.49. Its WV case includes a dependent. The reversed-worker DE test uses
$70,001/$30,000 in place of $70,000.40/$30,000.40 with the same fixed shares and adult identities.

### South Central

KY requires two positive accepted wage amounts for split filing. Each is then at least $1, so their sum
cannot round to zero. AR permits zero columns, but two nonnegative whole-dollar columns sum to zero only
when both are zero. With a positive denominator, AR rounds the first spouse's percentage, then rounds the
deduction share and assigns the remainder to the second spouse. [South Central calculations](p6a-sc.md).

| Original ID in `p6a-sc/golden.json` | Original input | Disposition and surviving whole-dollar case |
| --- | --- | --- |
| `ky-spouse-rounding-up`, `ky-spouse-rounding-down` | Wages $10,000.49 / $20,000.49 and $10,000.51 / $20,000.51 | Removed. Whole-dollar wages need no reconciliation. `ky-split-two-standards` checks separate income and deductions. `ky-independent-half-dollar-shares` keeps both calculated ties. |
| `ar-independent-column-proration` | Wages $28,500.51 / $71,500.51 | Converted in place to $28,501 / $71,501. $28,501 / $100,002 = 28.50043…% → 29%, giving $8,700 of $30,000 to the first spouse. |
| `ar-medical-floor-from-split-columns` | Wages $28,500.51 / $71,503.51 and $15,000.50 expense | Converted in place to $28,501 / $71,504 and $15,001. The 10% floor on $100,005 is exactly $10,000.50 → $10,001. The $5,000 excess splits $1,400 / $3,600 at 28%. |
| `al-medical-whole-dollar-lines` | $20,000.36 expense | Converted in place to $20,000. The expense is entered. The 4% floor on $100,015 gives $4,000.60 → $4,001 and leaves $15,999. |
| `ar-medical-whole-dollar-lines` | $15,200.40 expense | Converted in place to $15,200. The 10% floor on $83,427 gives $8,342.70 → $8,343 and leaves $6,857. |
| `ms-medical-whole-dollar-lines` | $20,000.40 expense | Converted in place to $20,000. The 7.5% floor on $100,024 gives $7,501.80 → $7,502 and leaves $12,498. |
| `ky-joint-zero-split-denominator` | Wages $0.10 / $0.20 | Converted to `ky-joint-zero-wages` at $0 / $0. The joint $1 interest deduction and $0 taxable income survive. Whole-dollar split ineligibility is checked by the one-earner test. |
| `ar-joint-zero-split-denominator` | Wages $0.10 / $0.20 | Converted in place to $0 / $0. AR3 still has a zero denominator. The direct test checks both positive and zero deductions. |
| `ar-positive-joint-agi-zero-ar3-denominator` | Wages $0.30 / $0.30 | Removed. $1 joint AGI with two $0 wage columns is unreachable. `ar-joint-zero-split-denominator` covers zero and `ar-zero-spouse` covers a positive denominator with a zero column. |

The undefined-spouse-ratio test in `p6a-sc/base.test.ts` converts its AR $0.10/$0.20 row to $0/$0 and
removes the KY $0.10/$0.20 and AR $0.30/$0.30 rows for the same reasons. Both passes, both calculators and
both candidate APIs still check the AR result. The LA/OK federal medical transfer in the same file keeps
its worked example. Whole-dollar expenses of $40,001 and wages of $100,032 also give the example's transfer
line of $40,001 − 7.5% × $100,032 = $32,498.60 → $32,499.

### Part 2 mutation results

Each of 35 mutations ran separately in a temporary source copy. Each named test passed on the original
implementation and failed an assertion under the mutation. On integer-only wage and expense lines,
floor, nearest and ceiling coincide. The mutations there test the unit, wage ownership, accepted payment,
or inclusive band edge. For reachable fractional lines they change the rounding itself.

| Mutation (each change applied separately) | Failing control |
| --- | --- |
| Round shared wage AGI to tens or exclude the IL upper endpoint | `il-cutoff-250001` / `il-cutoff-250000` respectively |
| Use gross spouse wages in DC, DE or KY | `dc-schedule-s-second-spouse-exclusions`, `de-spouse-owned-accepted-wages`, `ky-split-itemized` |
| Deduct traditional contributions from PA compensation on the joint or individual line | `pa-joint-ownership` / `pa-own-wages-and-premiums` |
| Drop KS premiums or ceil the medical floor | `ks-combined-medical-above-floor` / `ks-medical-floor-rounds-down` |
| Drop the OH premium or expense line | `oh-premium-and-expenses-cross-tier` fails each omission |
| Floor the OH medical threshold or exclude its exemption-tier upper endpoint | `oh-medical-floor-rounds-up` / `oh-tier-40000` |
| Exclude the WI row's lower endpoint | `wi-band-50000` |
| Floor the IN owner payment | `in-owner-payment-half-dollar` |
| Ceil the MO first-spouse percentage | `mo-spouse-deductions-at-zero-taxable` |
| Invoke the MO worksheet at the MAGI threshold or round MAGI to tens | `mo-salt-at-magi-phase-down-start` / `mo-worksheet-first-dollar-above-threshold` |
| Carry raw MO total taxes or raw income tax into the share | `mo-worksheet-line1-rounds-total-down-at-share-tie` / `mo-worksheet-line2-rounds-income-tax-up-at-share-tie` |
| Floor the MO worksheet percentage or the allowed SALT line | `mo-salt-share-at-half-percent` / `mo-worksheet-line6-half-dollar` |
| Floor the DE deduction share | `de-itemized-rounded-spouse-share` |
| Exclude the first eligible GA age or take the greater MD two-income amount | `ga-spouse-own-exclusion` / `md-lesser-spouse-1199` |
| Advance NC/MD to the next band at equality or exclude the WV cutoff | `nc-child-20000` and `md-single-100000` (shared lookup) / `wv-single-10000` |
| Floor the KY deduction share | `ky-independent-half-dollar-shares` |
| Floor the AR spouse percentage or the resulting deduction share | `ar-independent-column-proration` and `ar-spouse-exact-half-percent` / `ar-spouse-whole-dollar-tie` |
| Floor the shared AL/AR/MS medical threshold | All three `*-medical-whole-dollar-lines` cases and `ar-medical-floor-from-split-columns` |
| Round net medical after subtracting the raw floor | `ar-medical-floor-from-split-columns` changes from $5,000 to $5,001 |
| Reject a zero AR deduction at zero AGI | Direct and candidate test beginning `at zero Arkansas AGI` |
| Admit $0 as positive income in the shared spouse gate or bypass the KY gate alone | `MS/KY one-earner units` |

### Remaining inventory

Part 3 starts with `p6a-w` (31 named cases, including OR's separate charity fixture), then `p6b` (12).
The remaining directories in inventory order are `p6c` (17), `p6c-ar` (6), `p6c-mw` (8), `p6c-ne` (28),
`p6c-sa` (14), `p6c-sc` (6), `p6c-w` (12), `p6d` (5), `p7` (3), and the P8a spending, wage-cutoff and
accepted-deduction groups. These are counts for review, including computed boundaries to keep.
The earlier inventory lists their files, IDs and P8a groups. [Deferred inventory][inventory].

[inventory]: https://github.com/yuorme/tax-visualizer/pull/536
[decision]: https://github.com/yuorme/tax-visualizer/issues/509
[cleanup]: https://github.com/yuorme/tax-visualizer/issues/510
[payroll]: exact-payroll-arithmetic.md#federal-wages-and-accepted-contributions
[nj]: p6-nj-housing.md#independent-calculations
[nj-rate]: https://github.com/yuorme/tax-visualizer/blob/d6f9e0bbd0a8decc6c670a737664cc1d5de655f5/data/us/2026/northeast/NJ.yaml#L3756-L3767
[resolver]: ../../../../src/us/engine/defaults/resolve.ts#L256-L272
[mw-rates]: https://github.com/yuorme/tax-visualizer/tree/7e6fc99f451811a43a971f822c390856815755e0/data/us/2026/midwest
[west-rates]: https://github.com/yuorme/tax-visualizer/tree/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/data/us/2026/west
[elections]: ../../../../tests/us/p8b/core-elections.json
[md]: ../../../../src/us/engine/state/credits/regions/sa/maryland.ts
[mi]: ../../../../src/us/engine/state/credits/regions/mw/housing.ts
[ar]: ../../../../src/us/engine/state/base/regions/sc/spouse-elections.ts
[ny]: p7.md
