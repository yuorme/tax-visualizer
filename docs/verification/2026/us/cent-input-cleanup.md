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

## Part 3 — West deductions and state schedules

The next 43 IDs in the [inventory][inventory] cover 31 West base cases and 12 schedule cases. All 22 converted
cases retain their complete expected blocks. Eight SALT cases retain their original fixtures. Thirteen cases
required fractional entries for the discrepancy they tested. One additional OR election variant inherited
a removed input. Two new payroll cases use whole-dollar reductions and assert the resulting federal wages.
Paths below are relative to `tests/us/`.

### West deductions

Mortgage interest, cash gifts and medical expenses are annual household entries. Accepted after-tax premiums
are the lesser of the entry and the worker's gross wages. These amounts and their sums are integral. Medical
and charitable AGI floors, cash ceilings, home-value estimates and percentage-based local taxes can all produce
cents. The West fixtures supply the resulting tax payments to the state worksheet. Where the table gives a
home value, both P5 and the state receive the same bill from the production resolver using the pinned ACS rate.
[West collector][west-rates] · [Resolver][resolver] · [Original worksheet derivations][west-worksheets].

| Original ID in `p6a-w/golden.json` | Original cent inputs | Disposition and whole-dollar coverage |
| --- | --- | --- |
| `OR-tax-exclusion-fractional-election` | $2,910.75 interest, $1,000.60 tax | Converted. $2,000 interest and a $113,964 home give $910.7503 of property tax, so eligible lines total $2,911. The state tax payment stays on the excluded line. Federal-itemized and state-standard variants check both elections. |
| `OR-category-lines-round-independently` | $2,000.60 interest, $909.60 bill | Converted. The fixture's $2,000.60 tax payment includes $1,000.60 local income tax (1.0006% of $100,000 wages) and $1,000 excluded state tax. With $1,000 interest and a $113,820 home ($909.5995 bill), the eligible lines give $1,000 + $910 + $1,001 = $2,911. Adding raw eligible amounts first gives $2,910. |
| `OR-medical-lines-round-independently` | $10,410.60 medical | Converted to $10,411. At $100,006 wages the 7.5% floor rounds from $7,500.45 to $7,500, leaving $2,911. |
| `OR-medical-rounded-floor-standard-equality`, `OR-medical-rounded-floor-itemized-equality` | $10,411.40 medical in each | Converted to $10,411 in both. The floor on $100,007 is $7,500.525 → $7,501. Both elections still give $2,910. |
| `HI-medical-rounded-floor-standard` | $15,500.40 medical | Converted to $15,500. The $7,501 rounded floor leaves $7,999, one dollar below standard. The corresponding rejection in `base.test.ts` uses the same whole-dollar expense. |
| `HI-medical-lines-round-independently` | $15,500.60 medical | Converted to $15,501. At $100,006 the floor rounds down to $7,500, giving $8,001 itemized. |
| `OR-charity-rounded-gift-standard`, `OR-charity-rounded-gift-itemized` | $3,410.60 gift in each | Removed. The $3,411 controls `OR-charity-rounded-floor-standard` and `OR-charity-rounded-floor-itemized` already test both results, including the $500.50 floor → $501. |
| `HI-charity-rounded-gift-itemized`, `HI-charity-rounded-gift-standard` | $8,500.60 gift in each | Converted to `HI-charity-floor-equality-itemized` and `HI-charity-floor-equality-standard` at $8,501. Subtracting the $501 floor gives $8,000, making itemization eligible at equality. The standard path retains its $1,000 gift allowance. |
| `OR-section68-fractional-category-lines` | $3,076.60 interest, $750.60 payment | Converted. $2,000 interest plus a $134,717 home ($1,076.5992 bill) retains fractional eligible and excluded lines. The $3,828 total less the $207 reduction gives $3,621. The three-place ratio removes $710 and leaves $2,911. |
| `AZ-itemized-category-lines-round-independently` | $2,000.40 interest, $909.40 bill, $500.40 medical | Converted. $1,000 interest, $500 medical, a $209,017 home ($909.4003 bill) and $1,000.40 elected sales tax give $3,409. Sales tax of $1,000.40 can arise from $20,008 spending at 5%. Rounding the combined payments instead gives $3,410. |
| `CO-signed-start-imports-rounded-federal-lines` | $100,100.60 wages, $500.40 gift | Converted. $100,101 wages less $16,100 interest and the bill on a $95,101 home ($500.79995) give $83,500.20005 → $83,500. The positive-line test below retains the exact tie. |
| `ID-health-worksheet-rounds-separate-entries-itemized` | $10,000.60 premium, $4,999.60 medical | Removed. Separate rounded expenses summed to $15,001 while the rounded aggregate was $15,000. With whole entries both sums agree. `ID-premium-allocation-5000` checks the $2,500 itemized health subtraction and $7,500 deduction. `ID-schedule-a-medical-rounded-floor` checks the calculated floor. |
| `ID-health-worksheet-rounds-separate-entries-standard` | $10,000.60 premium, $4,999.60 medical | Converted to `ID-standard-premium-and-medical-floor`. $10,001 + $5,000 − round($7,500.45) = $7,501. Standard still subtracts all $10,001 of accepted premiums. |
| `CO-signed-loss-rounds-net-reconstruction` | $10,000.40 wages, $500.60 gift | Converted to `CO-signed-standard-loss-with-gift`. $10,000 − $16,100 − $500 = −$6,600. The neighboring itemized cases retain fractional loss reconstruction. |
| `CO-half-dollar-loss-before-state-tax-addback` | $21,500.50 interest | Converted. $19,500 interest, $9,000 tax and the bill on a $379,892 home ($2,000.50362) give a federal deduction of $30,500.50 to cents. Against $30,000 wages the loss rounds to $501. |
| `CO-half-dollar-loss-from-fractional-wages-and-deduction` | $32,767.06 wages, $24,267.56 interest | Converted to `CO-owner-estimate-rounds-to-half-dollar-loss`. $32,767 wages, $22,267 interest, $9,000 tax and a $379,891 home give a raw loss of $500.49836. Rounding the federal deduction to cents first gives $500.50 → $501. Both home cases retain the $9,000 addback and $8,499 taxable. |
| `OR-code-363-below-half-dollar` | $999.49 gift | Converted to `OR-code-363-last-dollar-below-cap` at $999. The gift itself is the binding entry. |
| `OR-code-363-whole-dollar-agi-ceiling` | $1,000.80 wages | Converted to $1,001. The $1,500 gift is limited by 60% × $1,001 = $600.60 → $601, leaving $400 of AGI. |
| `OR-code-363-separate-federal-subtraction` | $999.50 gift, $8,000.50 federal subtraction | Converted to $1,000 and $8,001. The Oregon federal-subtraction calculator rounds the capped net liability before passing it to the base. Code 363 and the separate line 10 subtraction still give $88,089 taxable. |

The $3,410.60 inherited gift in `p6a-w/oregon-election-variants.json`,
`OR-charity-rounded-gift-itemized-federal-itemized`, had the same calculation and expectations as
`OR-charity-rounded-floor-itemized-federal-itemized` at $3,411. The duplicate was removed. In
`p6a-w/oregon-charity-golden.json`, `OR-kids-code-363-half-dollar` became `OR-kids-code-363-500-gift`.
A $500 gift replaces $499.50. Line 15 is $29,750 − $500 = $29,250 and the Kids Credit remains
$1,050 × (1 − $2,000 / $5,000) = $630. [Oregon calculations](p6a-w.md#oregon-code-363-and-the-kids-credit-498).

The eight retained cases in `p6a-w/golden.json` exercise computed payments. ID's
`ID-salt-rounded-payment-below-ceiling`, `ID-salt-rounded-payment-above-ceiling` and
`ID-salt-both-payment-lines-round-independently` compare separately rounded lines to $40,400 before the SALT
phase-down. CO and MT's `CO-addback-imports-rounded-worksheet-lines` and `MT-addback-imports-rounded-worksheet-lines`
import $20,000.80 of federal SALT as $20,001 and the property share as $10,000. For NM,
`NM-salt-ratio-uses-rounded-payment-lines` and `NM-salt-ratio-exact-midpoint-rounds-up` preserve exact
four-place ratio ties after the payments round. `NM-salt-imported-entry-rounds-before-allocation` imports
$2,000.50 as $2,001 before allocating half. Home value times the effective rate and spending or gross wages
times a tax rate supply fractional payments. The listed West households are owners with one filer. There is
no rent-month, assessment-share or spouse apportionment in these lines. [SALT calculations][west-salt].

In `p6a-w/base.test.ts`, the Colorado loss test formerly used $32,767.06 wages and $24,267.55/.56/.57 interest.
It now uses $1,000 gifts with wages of $32,702/$32,700/$32,698 and interest of $23,366/$23,364/$23,362.
The 0.5% charitable floors are $163.51/$163.50/$163.49. With $9,000 tax paid the losses are exactly
$500.49/$500.50/$500.51, retaining both sides and the exact half. The positive control uses $100,020 wages,
$15,000 interest and $10,000 medical. The $7,501.50 medical floor leaves $82,521.50 taxable → $82,522.
Rounding the deduction first would give $82,521. [Colorado line 1](p6a-w.md#colorado-federal-starting-entry).

### Schedule and payroll boundaries

AR's wage-only base rounds the AGI columns, mortgage, property bill, gifts and medical allowance before
they reach taxable income. The split rounds the first spouse's share of the deduction and assigns the remainder
to the other spouse. Even when a bill or medical percentage yields cents, the schedule receives whole dollars.
The official regular brackets still compute tax to cents and the adjustment table still supplies its fixed tax
and recapture. [AR3 allocation][ar] · [2026 AR1000ES, pages 2–3](https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf#page=2).

| File in `p6b/` | Original ID | Original taxable input | Disposition and whole-dollar coverage |
| --- | --- | ---: | --- |
| `round2-golden.json` | `ar-first-published-band-94800.99` | $94,800.99 | Removed. `ar-first-published-band-94800` already checks the same $3,136 fixed tax with −$290 recapture. `ar-adjustment-94801` enters the next row. |
| `round2-golden.json` | `ar-last-published-band` | $97,600.99 | Converted to $97,600. The last published fixed tax stays $3,519 with −$10 recapture. |
| `round3-golden.json` | `ar-raw-income-before-adjustment` | $94,700.99 | Removed. `ar-adjustment-94700` checks $2,591 + ($94,700 − $80,000.99) × 3.7% → $3,134.86. The next dollar enters the fixed-tax row. |
| `round4-golden.json` | `ar-raw-before-published-regular-start` | $69,999.99 | Converted to `ar-last-dollar-before-published-regular-start` at $69,999. The provisional $69,950 midpoint still gives $2,221. `ar-published-lower-regular-start` checks the transition. |
| `round4-golden.json` | `ar-published-lower-regular-last-cent` | $80,000.99 | Removed. The former $2,591.04 was calculated at the fractional upper endpoint. `ar-published-before-80001` and `ar-published-upper-regular-start` check $2,591.00 on either side at $80,000/$80,001 using the two published formulas. |

The matching direct tests use the same whole-dollar controls. `review-round2.test.ts` drops the duplicate
$94,800.99 row. In `review-round3.test.ts` and `review-round4.test.ts`, $94,700 and the original
`ar-adjustment-94700` expectation replace the $94,700.99 calculation. Round 4 also drops the $80,000.99
row and tests the missing upper regular row at $94,700. Its transition audit replaces the .99 entries at
$5,599, $11,199, $15,999, $26,399, $29,999, $39,999, $49,999, $59,999, $69,999, $97,600 and $99,999
with the last whole dollar in each band. Those eleven retain the same tax.

For `p6b/payroll-filing-golden.json`, federal W-2 wages are gross less accepted Section 125 premiums and
traditional deferrals. The wage cap, retirement limits and catch-up limits all compare integer dollar amounts.
NJ includes Section 125 in state gross income and excludes traditional deferrals. VA uses federal wage income.
Every old row asserted a fractional federal W-2 total, so all seven were removed. Whole-dollar threshold goldens
already check the last exempt and first taxable dollar, including their schedule taxes in both passes.
[Accepted payroll amounts][payroll] · [Schedule controls](../../../../tests/us/p6b/filing-threshold-golden.json).

| Original IDs | Original wage(s) | Original reduction(s), in ID order | Surviving coverage |
| --- | --- | --- | --- |
| `nj-below`, `nj-tie`, `nj-above` | $16,384.01 | $6,383.52 / $6,383.51 / $6,383.50 | `nj-single-threshold-at` and `nj-single-threshold-above` check $10,000/$10,001. |
| `va-below`, `va-tie`, `va-above` | $16,384.01 | $4,434.52 / $4,434.51 / $4,434.50 | `va-single-threshold-below` and `va-premium-at-filing-threshold` check $11,949/$11,950. |
| `nj-joint-tie` | $10,000.01 / $16,819.98 | $1,000.10 / $5,819.39 | `nj-joint-deferrals-first-taxable-dollar` and `nj-married-filing-jointly-threshold-at` check both sides of $20,000. |

The two new payroll fixtures keep a nonzero reduction on the path from federal wages through the state
schedule. NJ wages of $10,000/$16,820 less $1,000/$5,819 give $20,001 joint income. After two $1,000 exemptions,
$18,001 × 1.4% = $252.014. In VA, $16,384 less a $4,434 premium gives $11,950. The $8,750 standard deduction and
$930 exemption leave $2,270. The 2% schedule tax rounds from $45.40 to $45. Both cases assert the upstream wages,
state subtractions, filing flag, state income, taxable income and tax in both passes.

### Part 3 mutation checks

Each of the 38 independent changes below produced an assertion failure in a surviving test.
All source mutations ran in temporary copies. IDs refer to the fixtures above unless stated otherwise.

| Rule | Mutations | Tests that failed |
| --- | ---: | --- |
| OR itemized taxes and medical | 4 | Retaining excluded taxes or rounding the combined local and property lines failed the federal-itemized exclusion and category variants. Rounding the medical floor down or up failed itemized equality and the $2,911 medical case respectively. |
| HI medical and charitable elections | 4 | Rounding the medical floor down admitted a rejected election. Rounding it up failed the $8,001 case. Truncating the shared charitable floor failed OR and HI itemized cases. Rejecting equality failed the HI $8,000 control. |
| OR section 68 and separate subtractions | 5 | Truncating the removal ratio failed the federal-itemized medical variant. Truncating the section 68 reduction failed the fractional-category case. Truncating the code 363 ceiling, omitting the gift, or omitting the federal subtraction failed the $601, Kids Credit and separate-subtraction controls respectively. |
| OR federal subtraction before transfer to the base | 2 | Rounding the capped federal liability down or up failed the surviving P6d cases `or-final-round-up` ($1,234.50 → $1,235) and `or-final-round-down` ($1,234.49 → $1,234) respectively. |
| AZ and ID itemized lines | 5 | Combining AZ payments before rounding failed the $3,409 case. Truncating ID property, retaining unrounded elected tax, rounding the medical floor upward, or subtracting the full itemized premium failed the ID ceiling, separate-payment, medical-floor and premium-allocation controls respectively. |
| CO signed income and CO/MT addbacks | 6 | Rounding positive operands separately or rounding positive income upward failed the direct midpoint and the $83,500 golden. Rounding a signed negative or omitting cent normalization failed the loss triplet and owner-estimate case. Zeroing the standard loss failed the gift case. Truncating imported SALT failed both states' addback cases. |
| NM ratio and imported SALT | 3 | Truncating elected tax, rounding exact midpoints down, or truncating the imported federal amount failed the three NM cases respectively. |
| NJ and VA filing and payroll | 4 | Flipping threshold equality failed NJ single and VA single. Omitting the NJ deferral or VA Section 125 treatment failed the new payroll goldens. |
| AR regular brackets, provisional midpoint and adjustment rows | 5 | Moving the regular start, advancing the midpoint by a dollar, rounding regular tax to dollars, or dropping the first or last whole adjustment dollar failed the $70,000, $69,999, $94,700, $94,701 and $97,600 controls respectively. |

The part 3 reviewer also tried three changes whose effects require fractional household entries.
[Review verdict](https://github.com/yuorme/tax-visualizer/pull/544#issuecomment-7397519856).

- In `base/regions/w/common.ts`, omitting rounding on the entered gift in `cashGiftDeduction` preserves every
  whole-dollar gift. The AGI ceiling and floor still round independently.
- In `base/regions/w/agi.ts`, combining Idaho's premium and medical entries before rounding gives the same
  total as rounding each separately. Both entries are whole dollars, including premiums capped at pay.
- In `schedules/worksheets.ts`, changing the Arkansas upper bound from `<=` to `<` at $97,600.99 affects
  only equality. The schedule receives whole-dollar taxable income, including after AR3 spouse allocation.

### Deferred to part 4

In inventory order, 99 named cases remain across `p6c` (17), `p6c-ar` (6), `p6c-mw` (8), `p6c-ne` (28),
`p6c-sa` (14), `p6c-sc` (6), `p6c-w` (12), `p6d` (5) and `p7` (3). The remaining `p8a/golden.json`
groups cover California and Alaska spending, California subtracted income, component cases, direct wage cutoffs,
Alaska rounded gross and weighted IRS accepted deductions. [File and case inventory][inventory].

## Part 4 — state credit boundaries

This part covers the first 50 outstanding IDs in the [inventory][inventory]. It removes 31 cases, converts 19
with their complete expected results from `origin/main`, and adds three whole-dollar controls. Paths in the
tables are relative to `tests/us/`. Separate expected income lines count as results in the payroll file.

### California and New York

Form 3514 uses earned income and federal AGI. For the supported wage household, both sum workers' W-2 wages.
Section 125 premiums are capped at pay and traditional deferrals at remaining pay and integer retirement limits.
Roth catch-up changes which dollars are deductible. These operations preserve whole dollars. SALT, medical floors,
housing, and percentage-based payroll taxes enter elsewhere on the return. The isolated credit-stage fixtures can
set AGI and earnings independently to test which line controls eligibility.
[Payroll derivation][payroll] · [Form 3514 and projected table][form3514].

| File in `p6c/` | Original IDs | Original entries | Disposition and whole-dollar control |
| --- | --- | --- | --- |
| `golden.json` | `ca-eitc-52.49-0`, `ca-eitc-52.5-0` | $52.49 / $52.50 wages | Removed. `ca-eitc-52-0` and `ca-eitc-53-0` cover the last and first dollars in adjacent childless rows ($2 / $5). |
| `golden.json` | `ca-yctc-truncate-not-round` | $28,359.99 wages | Removed. `ca-form3514-phaseout-28360` has the same $171 / $1,228 credits. The separate $28,503 control below detects rounding the computed reduction to cents. |
| `round2-golden.json` | `ca-rounded-exemption-260778.49`, `ca-rounded-exemption-260778.5`, `ca-rounded-exemption-263278.49`, `ca-rounded-exemption-263278.5` | Wages $260,778.49 / .50 and $263,278.49 / .50 | Removed. `ca-personal-260778`, `ca-personal-260779`, `ca-personal-263278` and `ca-personal-263279` retain the full exemption and successive $6 reductions for each started $2,500 interval. |
| `round2-golden.json` | `ny-rounded-child-75999.49`, `ny-rounded-child-75999.5` | $75,999.49 / $75,999.50 wages | Removed. `ny-child-75999-3` and `ny-child-76000-3` cover the $1,000 band change and the reachable $16.50 reduction rounded to $17. |
| `round3-golden.json` | `ca-form3514-zero-0.49`, `ca-form3514-zero-0.5` | $0.49 / $0.50 wages | Removed the first case beside `ca-yctc-0`. Converted the second to `ca-form3514-first-dollar` at $1. The young child credit stays $1,229 and CalEITC rises from $0 to $7. |
| `round3-golden.json` | `ca-form3514-earned-limit-34050.49`, `ca-form3514-earned-limit-34050.5` | AGI $34,050.49 in both, earnings $34,050.49 / $34,050.50 | Removed the first beside `ca-yctc-34050` ($1 each). Converted the second to `ca-form3514-earned-over-limit` with earnings $34,051 and AGI $34,050. Earnings alone bar both awards. `ca-yctc-34051` checks a household with both lines over the limit. |
| `round3-golden.json` | `ca-form3514-agi-limit-34050.49`, `ca-form3514-agi-limit-34050.5` | AGI $34,050.49 / $34,050.50 at $28,357 earnings | Converted the first to `ca-form3514-agi-at-limit` at $34,050. The second lookup limits CalEITC to $1 and YCTC pays $1,229. Removed the second beside `ca-yctc-federal-agi-limit`, which already checks $34,051 at the same earnings. |
| `round3-golden.json` | `ca-form3514-phaseout-28359.49`, `ca-form3514-phaseout-28359.5` | $28,359.49 / $28,359.50 wages | Converted to `ca-form3514-phaseout-28359` / `ca-form3514-phaseout-28360`. Both earn $171 CalEITC. The truncated reductions are $0.43 and $0.64, giving $1,229 and $1,228 YCTC. |

The new `ca-yctc-truncated-reduction-half-dollar` enters $28,503. The $146 excess over $28,357 gives
1.46 × $21.58 = $31.5068. Truncating to $31.50 leaves an exact $1,197.50 credit, which rounds up to $1,198.
Rounding the reduction to $31.51 instead gives $1,197. The one-child CalEITC row pays $168, so the signed
net is $1,000 − $168 − $1,198 = −$366. [Pinned CalEITC row](../../../../tests/us/p6c/inputs/2026/west/CA.yaml#L19561).

### Arkansas

The ordinary schedule supplies rounded taxable income as AR1000F line 28. The low-income schedule substitutes
rounded AGI. A home-value estimate, the medical floor and an AR3 spouse share can all produce fractions,
but the itemized deductions and allocated dollars are rounded upstream. The selected line is integral on both
routes. Each started $100 above $26,500 removes $5 from the $60 additional credit. The $29 personal credit
is separate. [AR3 allocation][ar] · [Line 28 worked returns](p6c-ar.md).

| Original IDs in `p6c-ar/golden.json` | Entered line 28 | Disposition and whole-dollar control |
| --- | --- | --- |
| `AR-band-26500.49`, `AR-band-26500.5` | $26,500.49 / $26,500.50 | Converted to `AR-band-26500` / `AR-band-26501`. The additional credit is $60 / $55. |
| `AR-band-26600.49`, `AR-band-26600.5` | $26,600.49 / $26,600.50 | Converted to `AR-band-26600` / `AR-band-26601`. The additional credit is $55 / $50. |
| `AR-band-27600.49`, `AR-band-27600.5` | $27,600.49 / $27,600.50 | Removed the first beside `AR-through-27600` ($5). Converted the second to `AR-band-27601`, the first dollar with zero additional credit. |

### Midwest

IL tests federal wage AGI before applying 5% to the rounded owner bill. OH compares each spouse's W-2 wages
with $500. Its medical allowance subtracts a rounded AGI percentage floor from whole-dollar expense lines,
and the per-person exemptions are whole dollars. Neither taxable income nor the joint credit's tier income can
inherit a fraction from those lines. MI tests assessed home value before using the bill in the award.
[Midwest credit worksheets](p6c-mw.md) · [OH medical allowance](p6a-mw.md).

| Original IDs in `p6c-mw/golden.json` | Original entries | Disposition and whole-dollar control |
| --- | --- | --- |
| `IL-property-ceiling-rounds-first` | $250,000.49 wages | Removed. `IL-property-ceiling-inclusive` admits $250,000 and pays $200 on a $4,000 bill. `IL-property-above-ceiling` rejects $250,001. A fractional estimated bill does not change this AGI test. |
| `OH-lesser-earned-minimum-rounds-first` | Spouse wages $24,500.50 / $499.50 | Converted to `OH-lesser-earned-at-minimum` at $24,500 / $500. The joint award is 20% × ($1,000 − $40) = $192. `OH-lesser-earned-ineligible` checks $499. |
| `OH-exemption-below-limit`, `OH-exemption-rounds-to-limit` | Wages $29,999.49 / $29,999.50 | Converted to $29,999 (same ID) and $30,000 (`OH-exemption-at-limit`). The exclusive cutoff gives $20 / $0. |
| `OH-tier-edge-25001`, `OH-tier-edge-50001`, `OH-tier-edge-75001` | Two wages each of $12,500.50, $25,000.50 or $37,500.50 | Converted in place. The first spouse earns the next whole dollar, the other earns $12,500, $25,000 or $37,500. The totals still select 15% of $960, 10% of $1,000 and 5% of $1,000. |
| `MI-owner-taxable-value-rounds-down` | $339,600.50 market value | Removed. At 50%, a whole-dollar home gives an integer or a half, never the original $169,800.25. `MI-value-inclusive` awards $1,900 at $339,600. `MI-owner-taxable-value-rounds-up` retains the exact $169,800.50 tie at $339,601 and pays $0. |

### Northeast

CT, MA and ME derive the relevant AGI from accepted wages. MA's per-worker payroll cap, rent share and gifts
affect deductions after this AGI. In CT a computed owner bill can change the Schedule 3 reduction, independently
of the AGI band. ME sales fairness uses federal AGI. NJ includes Section 125 premiums in gross income and
subtracts traditional deferrals. Its medical allowance rounds after the percentage floor, and Worksheet H
rounds either the estimated owner bill or 18% of monthly rent × qualifying months. With whole-dollar exemptions
and deductions, only whole dollars reach the NJ child-credit band. PA Schedule SP adds back accepted premiums to
taxable compensation and retains traditional deferrals. Its credit percentage can still produce fractional tax.
[Northeast credits and worked examples](p6c-ne.md) · [Northeast bases](p6a-ne.md) · [NJ Worksheet H][nj].

| Original IDs in `p6c-ne/golden.json` | Entered wage / stage income | Disposition and whole-dollar control |
| --- | --- | --- |
| `ct-personal-round-down`, `ct-personal-round-up` | $18,800.49 / $18,800.50 | Removed. `ct-personal-single-first` / `ct-personal-single-next` cover $18,800 / $18,801 and $750 / $700. `ct-personal-credit-exact-half` retains the calculated $59.50 tie. |
| `ct-property-round-down`, `ct-property-round-up` | $49,500.49 / $49,500.50 | Removed. `ct-property-full` / `ct-property-step` cover $49,500 / $49,501 with the same $2,000 bill and $300 / $255 awards. `ct-schedule-3-exact-half` retains the computed bill reduction tie. |
| `ma-nts-round-down`, `ma-nts-round-up` | $8,000.49 / $8,000.50 | Removed the first beside `ma-nts` at $8,000. Converted the second to `ma-lic-first-dollar` at $8,001. The limited-income worksheet enters 10% × $1 = $0.10 → $0 and offsets the full $100. |
| `me-dependent-round-down`, `me-dependent-round-up` | $102,350.49 / $102,350.50 | Removed. `me-dependent-start` / `me-dependent-next` cover $102,350 / $102,351 and the first $20 reduction for the child under six. |
| `nj-child-band-30000.49`, `nj-child-band-30000.5` | $30,000.49 / $30,000.50 taxable | Removed. `nj-child-band-30000` / `nj-child-band-30001` expect $1,250 / $1,000. The whole-dollar NJ home pair above crosses this same boundary through Worksheet H. |
| `pa-forgiveness-round-down`, `pa-forgiveness-round-up` | $6,500.49 / $6,500.50 | Removed. `pa-forgiveness-full` / `pa-forgiveness-partial` cover $6,500 / $6,501 and 100% / 90%. The published family examples and `pa-sp-line-16-exact-half` keep forgiveness on computed liabilities. |
| `me-sales-round-down`, `me-sales-round-up` | $26,050.49 / $26,050.50 | Removed. `me-sales-single-26050-0` / `me-sales-single-26051-0` retain both federal income rows ($155 / $145). |

The five `p6c-ne/payroll-eitc-golden.json` cases also assert federal AGI, federal earned income and the state
earned-income handoff. A fractional expected W-2 total requires a fractional wage or accepted reduction.
The two new last-dollar cases retain the ME and NJ credit expectations and check the independently calculated
whole-dollar payroll lines. At age 18, the federal credit is zero. Maine's last single IRS reference credit is
$2 × 50% = $1. Its last joint reference credit is $1 × 50% = $0.50 → $1. NJ pays 40% of $664 = $265.60 → $266.
Eligibility ends at $19,540 single and $26,820 joint.
[IRS rows and payroll derivation](p6c-ne.md#round-five-verification-against-9b7f62f4).

| Original ID | Original gross wages and premium | Disposition and whole-dollar control |
| --- | --- | --- |
| `single-last-cent` | $32,768.01 less $13,228.02 | Removed the $19,539.99 expectation. New `single-last-dollar` checks $32,767 − $13,228 = $19,539. |
| `single-cutoff` | $32,768.02 less $13,228.02 | Converted in place. $32,768 − $13,228 = $19,540, retaining both $0 state credits. |
| `single-over` | $32,768.03 less $13,228.02 | Removed the $19,540.01 expectation. `single-cutoff` checks the first ineligible dollar with the same payroll reduction. |
| `joint-last-cent` | $10,000.01 + $16,819.98, zero premium | Removed the $26,819.99 expectation. New `joint-last-dollar` checks $10,000 + $16,819 = $26,819. |
| `joint-cutoff` | $10,000.01 + $16,819.99, zero premium | Converted in place. $10,000 + $16,820 = $26,820, retaining both $0 state credits. |

### Part 4 mutation checks

Each of 52 single-source mutations failed a surviving assertion in a temporary checkout copy. For lines that
receive only integer inputs, rounding to tens tests the unit and moving an inclusive endpoint tests the band.
For calculated fractions, the mutations change the operation on the fraction itself.

| Rule | Mutations | Detecting controls |
| --- | ---: | --- |
| CA exemption and CalEITC | 8 | Rounding exemption AGI to tens or flooring the phaseout step failed `ca-personal-260778` / `ca-personal-260779`. Excluding the table's upper endpoint failed `ca-eitc-52-0`. Rounding earnings to tens or rejecting the first dollar failed `ca-form3514-first-dollar`. Rounding lookup AGI to tens, ignoring the earned limit, or excluding equality at the limit failed `ca-yctc-federal-agi-limit`, `ca-form3514-earned-over-limit` and `ca-form3514-agi-at-limit`, respectively. |
| CA young child credit | 5 | Rounding wages to tens failed `ca-form3514-phaseout-28359`. Rounding AGI to hundreds failed `ca-yctc-34050`. Truncating the quotient to one decimal failed `ca-form3514-phaseout-28360`. Both rounding the reduction to cents and flooring the final credit failed `ca-yctc-truncated-reduction-half-dollar`. |
| NY child credit | 3 | Rounding AGI to tens or rounding to the nearest $1,000 band failed `ny-child-75999-3`. Flooring the $16.50 reduction failed `ny-child-76000-3`. |
| AR line 28 | 3 | Rounding the selected line to tens, flooring the step, or excluding the last eligible dollar failed `AR-band-26601`, `AR-band-26501` and `AR-through-27600`, respectively. |
| IL property and OH joint/exemption credits | 8 | The inclusive and above-ceiling IL controls caught an exclusive ceiling and AGI rounded to tens. In OH, changing the lesser wage to gross, rounding it to tens or rejecting $500 failed `OH-lesser-w2-below-minimum`, `OH-lesser-earned-ineligible` and `OH-lesser-earned-at-minimum`. Rounding taxable income to tens or including $30,000 failed the below-limit and at-limit exemptions. Rounding tier income to tens failed all three converted odd-dollar tier cases. |
| MI assessment | 1 | Flooring the 50% assessment admitted the $339,601 home in `MI-owner-taxable-value-rounds-up`. |
| CT personal and property credits | 6 | Rounding personal-credit AGI to tens, excluding the upper endpoint, or flooring the award failed `ct-personal-single-next`, `ct-personal-single-first` and `ct-personal-credit-exact-half`. Rounding property-credit AGI to tens or flooring the phaseout steps failed `ct-property-step`. Flooring the bill reduction failed `ct-schedule-3-exact-half`. |
| MA limited income | 3 | Truncating AGI to tens or flooring the percentage of excess income failed `ma-limited-income-round-worksheet-line-5`. Ceiling the percentage failed `ma-lic-first-dollar`. |
| ME dependent and sales credits | 4 | Rounding dependent-credit AGI to tens or flooring the phaseout step failed `me-dependent-next`. Rounding federal AGI to tens or excluding the sales band's upper endpoint failed `me-sales-single-26051-0` and `me-sales-single-26050-0`, respectively. |
| NJ child credit and PA forgiveness | 5 | Rounding NJ taxable income to tens failed `nj-child-band-30001`. Excluding the endpoint failed `nj-child-band-30000`. Rounding PA eligibility entries to tens or flooring the phaseout step failed `pa-forgiveness-partial`. Flooring the award failed `pa-sp-line-16-exact-half`. |
| ME and NJ payroll-to-credit handoff | 6 | Omitting the premium or the second worker failed the single or joint cutoff. Ending ME eligibility a dollar early failed both last-dollar cases. Using a full final IRS band for its midpoint failed the joint last-dollar case. Including the NJ cutoff failed both cutoff cases. Flooring NJ's 40% award failed both last-dollar cases. |

### Remaining inventory for part 5

The next nine `p6c-ne` goldens are the three PA Schedule SP cases in `round2-golden.json`, five ME/NJ
EITC extension cases in `round3-golden.json`, and the joint NJ last-cent case in `round4-golden.json`.
The direct PA payroll-cent test in `p6c-ne/credits.test.ts` accompanies the Schedule SP rows.
Then come `p6c-sa` (14), `p6c-sc` (6), `p6c-w` (12), `p6d` (5) and `p7` (3), making 49 named cases.
P8a then covers CA spending, Alaska spending, CA subtracted income, component cases, direct wage cutoffs,
Alaska rounded gross, and weighted IRS accepted deductions. [Files, IDs and group names][inventory].

## Part 5 — credit worksheets, federal subtractions and New York payroll

The last 49 named cases through P7 cover 18 removals, 26 conversions and five retained fixtures. Comparing each
surviving expected block with `0bdf0653` gives zero differences. Seven additional goldens exercise results from
whole-dollar inputs. Across the six directories, 36 numeric expectations were removed and 16 added.

### Northeast credits

In these wage-only returns, gross wages, accepted Section 125 premiums and accepted traditional deferrals are
integers. Each acceptance takes the lesser of integer amounts, including remaining pay and the annual payroll
limits. Sums across spouses stay integral. PA includes traditional deferrals in compensation and adds Section 125
premiums back on Schedule SP. On a split return each spouse's column is rounded before addition. With integer
wages and premiums, summing the columns gives the same eligibility income as the joint column. The award is
still calculated and rounded on each return's tax. The EITC extensions use earned income and AGI before itemized
deductions. Property bills, SALT shares and percentage floors cannot feed cents back into either wage line.
[Payroll calculation][payroll] · [Northeast forms and IRS table rows](p6c-ne.md).

| File in `tests/us/p6c-ne` | Original ID | Original cent input | Disposition and surviving control |
| --- | --- | --- | --- |
| `round2-golden.json` | `pa-sp-lines-1-and-10-round-separately` | $6,500.49 gross less $1,000.50 = $5,499.99 | Converted to `pa-sp-premium-crosses-first-band`. $6,501 less $1,001 gives $5,500 compensation. Adding back $1,001 takes eligibility to $6,501, paying 90% of $169 → $152. |
| `round2-golden.json` | `pa-sp-joint-eligibility-columns` | $6,500.49 per spouse | Converted in place. $6,500 + $6,501 selects the first partial joint band and pays $90. |
| `round2-golden.json` | `pa-sp-split-eligibility-columns` | $6,500.49 per spouse | Converted in place. Two $6,500 columns total $13,000, paying $100 on the second spouse's return. `pa-sp-line-16-exact-half` keeps the split-return award tie ($460.50 → $461). |
| `credits.test.ts` | `PA Schedule SP retains exact payroll cents until each entry is rounded` | $6,500.57 less $2,405.07 = $4,095.50 | Removed this companion assertion. `pa-sp-premium-crosses-first-band` still requires the separate compensation and premium entries to select 90%. |
| `round3-golden.json` | `nj-age-only-below-first-eic-row` | $0.75 wages | Removed. `r1-nj-age18-no-earnings` and `nj-age-only-first-eligible-dollar` check $0 and $1. |
| `round3-golden.json` | `nj-age-only-within-final-eic-row` | $19,539.75 wages | Removed. `payroll-eitc-golden.json` checks $19,539 / $19,540 in `single-last-dollar` / `single-cutoff`, paying $266 / $0. |
| `round3-golden.json` | `me-age-extension-below-first-eic-row` | $0.75 wages | Converted in place to $0. The age extension still pays $0 before the first eligible dollar. |
| `round3-golden.json` | `me-itin-extension-within-first-eic-row` | $49.75 wages | Converted in place to $49, the last integer in the first IRS band. The ITIN extension pays 50% of $2 = $1. |
| `round3-golden.json` | `me-age-extension-within-final-eic-row` | $19,539.75 wages | Removed. `single-last-dollar` / `single-cutoff` in the payroll golden pay $1 / $0 on the Maine age extension. |
| `round4-golden.json` | `nj-age-only-joint-last-cent-before-childless-income-limit` | $26,819.99 wages | Removed. `joint-last-dollar` / `joint-cutoff` in the payroll golden pay $266 / $0 on $26,819 / $26,820. |

### South Atlantic credits

GA low-income and MD child credit bands use federal wage AGI. MD housing uses the sum of gross wages before
reductions. Its owner credit requires an entered bill, since the default home-value estimate already includes
relief. It multiplies the bill by the eligible assessment share, up to $300,000 divided by home value. Rent
is monthly rent times qualifying months. The credit uses 15% of that product. Both credits subtract the exact
income-based contribution, compare the result to $1, then round the payable excess. In the renter bands below,
whole-dollar rents and wages yield excesses in multiples of $0.005. [Housing worksheets](p6c-sa.md) ·
[Assessment, contribution and minimum calculations][md].

| File in `tests/us/p6c-sa` | Original ID | Original cent input | Disposition and surviving control |
| --- | --- | --- | --- |
| `golden.json` | `ga-rounded-band` | $5,999.50 wages | Removed. `ga-band-5999` and `ga-band-6000` retain both AGI bands. |
| `golden.json` | `md-child-15000.49`, `md-child-15000.5` | $15,000.49 / $15,000.50 wages | Removed. `md-child-15000` and `md-child-15001` pay $1,000 / $900 at the start of the phaseout. |
| `round1-golden.json` | `md-owner-minimum-exact` | $421.45 bill on $16,005 income | Converted in place. The entire $421 bill qualifies at $16,000 income. $421 − $420 = $1. |
| `round2-golden.json` | `md-owner-prorated-subminimum` | $841.99 bill at ½ share | Converted in place. $332 × ½ − ($160 + $77 × 6.5%) = $0.995 at $12,077 income. The exact excess still falls below $1. |
| `round2-golden.json` | `md-renter-fractional-rent` | $1,776.72 annual rent, $0.958 excess | Converted to `md-renter-fractional-deemed-tax`. $148 × 12 × 15% − $265.44 on $11,008 income = $0.96, paying $0. |
| `round2-golden.json` | `md-renter-just-below-minimum` | $1,776.99 annual rent, $0.9985 excess | Converted in place. $153 × 12 × 15% − $274.405 on $11,171 income = $0.995, paying $0. |
| `round2-golden.json` | `md-renter-just-above-minimum` | $1,777.01 annual rent, $1.0015 excess | Converted in place. $156 × 12 × 15% − $279.795 on $11,269 income = $1.005, paying $1. |
| `round3-golden.json` | `md-owner-three-sevenths-minimum` | $68.60 bill | Converted in place. $14 × 3/7 − $5 on $8,125 income = $1 exactly. |
| `round3-golden.json` | `md-owner-three-sevenths-fractional-wages` | $4,300.11 + $4,409.90 wages, $68.60 bill | Converted to `md-owner-three-sevenths-joint-subminimum`. Gross wages of $6,205 + $6,206 give $12,411. $438 × 3/7 − ($160 + $411 × 6.5%) = $1,399/1,400, paying $0. |
| `round3-golden.json` | `md-owner-three-sevenths-half-dollar` | $8,708.75 wages, $69.65 bill | Converted in place. $392 × 3/7 − $166.50 on $12,100 income = $1.50 → $2. All three rows use the $300,000 / $700,000 assessment share. |
| `round3-golden.json` | `md-owner-one-cent-over-income-cap` | $60,000.01 wages | Removed. `md-owner-income-cap` and `md-owner-over-cap` bracket the inclusive $60,000 ceiling with $60,000 / $60,001. |
| `round3-golden.json` | `md-renter-fractional-wages-below-minimum` | $11,010.49 wages, $1,777.01 annual rent | Converted to `md-renter-next-wage-below-minimum`. At $11,270 wages the same $156 × 12 rent as the just-above case leaves $280.80 − $279.85 = $0.95. |
| `round3-golden.json` | `md-renter-just-under-chart-two-limit` | $21,149.99 wages | Removed. `md-renter-under-income-cap` pays $977 with $21,149 wages, a child and $1,000 monthly rent. `md-renter-at-income-cap` rejects $21,150. |

Three new controls in `round3-golden.json` catch early rounding or loss of precision at an exact minimum or tie.
On a $625,000 home, a $4 bill × 48% − $0.92 on $8,023 income gives exactly $1. Monthly rents of $116 and $101
over 12 months give $208.80 − $207.80 = $1 on $9,960 and $181.80 − $180.30 = $1.50 → $2 on $9,460.

### South Central credits

KY compares the greater of federal and state AGI to rounded multiples of the family poverty threshold.
The whole-dollar wage AGIs precede the spouse allocation of deductions. OK compares federal wage AGI to the
child-credit limit before applying the state AGI share. Its sales-relief income adds gross wages less accepted
traditional deferrals (including Section 125 wages) to the rounded federal EITC and the applied state EITC.
The two sales fixtures claim neither EITC. [KY and OK form derivations](p6c-sc.md).

| File in `tests/us/p6c-sc` | Original ID | Original cent input | Disposition and surviving control |
| --- | --- | --- | --- |
| `golden.json` | `KY-round-before-band`, `KY-round-up-before-band` | $15,960.49 / $15,960.50 wages | Removed. `KY-single-15960` and `KY-single-15961` pay $500 / $450. `KY-single-17237` still requires rounding a computed tier endpoint. |
| `golden.json` | `OK-child-threshold-round-down`, `OK-child-threshold-round-up` | $100,000.49 / $100,000.50 wages | Converted to `OK-child-threshold-at` / `OK-child-threshold-over`. $100,000 admits 5% of $2,200 = $110. $100,001 excludes it. |
| `golden.json` | `OK-sales-gross-round-down`, `OK-sales-gross-round-up` | $20,000.49 / $20,000.50 wages | Removed. `OK-sales-limit20000` pays $40 at $20,000. `OK-sales-over20000` rejects $20,001. |

### West credits

AZ and CO use federal wage AGI, NM uses gross wages, WA uses the federal AGI line and WY uses taxable W-2
wages after accepted Section 125 and traditional reductions. Housing payments can change awards on eligible
returns. They do not enter these income limits. In MT the form enters annual qualifying rent before applying
15%. In NM and UT, a whole-dollar home value times the [pinned effective property tax rate][west-rates] can
put the computed bill on either side of a rounding boundary. [West form lines and county limits](p6c-w.md).

| File in `tests/us/p6c-w` | Original ID | Original cent input | Disposition and surviving control |
| --- | --- | --- | --- |
| `golden.json` | `AZ-rounded-over` | $12,500.50 wages | Converted to `AZ-excise-over-limit`, $12,501. `AZ-inclusive-limit` retains $12,500. |
| `golden.json` | `CO-child-band-27000.49`, `CO-child-band-27000.5` | $27,000.49 / $27,000.50 wages | Removed the lower case alongside `CO-child-band-27000` ($1,200). Converted the upper case to `CO-child-band-27001` ($600). |
| `golden.json` | `NM-lictr-36000.5` | $36,000.50 gross wages | Converted to `NM-lictr-36001`, which pays $0 above the last gross-income band. `NM-lictr-36000` retains the endpoint. |
| `round3-golden.json` | `MT-schedule-2ec-rent-line` | $6,003.48 over six months ($1,000.58/month) | Converted in place. $667 × 9 = $6,003. The 15% rent equivalent is $900.45 → $900 with zero income reduction. |
| `round3-golden.json` | `NM-county-line-18a-cents` | $334.51 bill | Kept. A $55,900 home produces a bill of $334.50154… → $335. The rebate rounds $335 × 70% = $234.50 → $235 before county weighting by 1,073,006 / 2,125,498. |
| `round3-golden.json` | `UT-tc40-line10-cents` | $20,008.49 Schedule A deduction | Kept. On the sales-tax election, a $645,661 home's bill of $3,000.49168… plus $17,008 interest rounds down to $20,008. The 6% credit rounds to $1,200. |
| `round3-golden.json` | `UT-tc40-schedule-a-lines` | $8,000.49 SALT and $3,000.51 property | Kept. On the income-tax election, a $645,665 home's bill is $3,000.51027… → $3,001. Adding a $299.96 income-tax payment gives SALT of $3,300.47027… → $3,300. The difference of the entered lines is $299. |
| `round4-golden.json` | `WA-county-payroll-49-cents`, `WA-county-payroll-50-cents` | $84,030.53 / $84,030.54 gross, $20.02 deferred, $10.02 premium | Converted to `WA-county-payroll-at-limit` / `WA-county-payroll-over-limit`. $84,030 / $84,031 less $20 and $10 give $84,000 / $84,001 federal AGI. King's $100 bill caps the first award, and the second is zero. |
| `round4-golden.json` | `WY-county-payroll-49-cents`, `WY-county-payroll-50-cents` | $114,073.53 / $114,073.54 gross, $20.02 deferred, $10.02 premium | Converted to `WY-county-payroll-at-limit` / `WY-county-payroll-over-limit`. $114,073 / $114,074 less $20 and $10 yield $114,043 / $114,044 taxable wages. Albany's reduced benefit is min($1,000 × 75%, $815.91) × 65% = $487.50 at the ceiling, then $0. |
| `credits.test.ts` | `King uses the federal AGI line and rounds joint payroll after adding both workers` | $42,030.29 + $42,000.25 gross less $20.02 and $10.02 | Converted the two-worker assertion. $42,031 + $42,000 − $20 − $10 gives $84,001, paying $0. Supplying $84,000 independently on the federal AGI line still pays $100. |

The two additional MT goldens use the same $667 monthly rent. Ten months × 15% gives $1,000.50 → $1,001.
Seven months × 15% gives $700.35 → $700. Rounding $4,669 annual rent to tens first would pay $701.

Three companion assertions in `credits.test.ts` calculate the NM and UT bills using the pinned ACS aggregate tax
and home value pairs. They check the original golden awards and net tax on the credit worksheet. The UT
income-tax case stages the $299.96 local payment (1% of $29,996 gross) as its entire Schedule A income-tax
payment. The $1,996 premium leaves $28,000 AGI. A household calculation also includes $166 of Utah tax.
The $17,008 interest plus SALT gives a $20,308 federal deduction. Subtracting $299 leaves $20,009, whose 6%
credit rounds to $1,201. Both UT cases subtract round(($28,000 − $18,696) × 1.3%) = $121, giving $1,080 on
the income-tax election and $1,079 on the sales-tax election. [TC-40 entry convention](p6c-w.md).

### Federal subtractions and payroll

| File in `tests/us` | Original ID | Original cent input | Disposition and surviving control |
| --- | --- | --- | --- |
| `p6d/golden.json` | `mo-agi-round-down`, `mo-agi-round-up` | $25,000.49 / $25,000.50 federal AGI | Removed. MO subtracts separately rounded premium adjustments from integral federal wages before selecting a band. `mo-band-25000` / `mo-band-25001` retain the $3,500 / $2,500 results. |
| `p6d/golden.json` | `or-agi-round-down`, `or-agi-round-up` | $124,999.49 / $124,999.50 federal AGI | Removed. Federal wage AGI precedes deductions and liability rounding. `or-single-before-125000` / `or-single-at-125000` retain $8,750 / $7,000. `or-final-round-up` keeps the $1,234.50 final liability tie. |
| `p6d/review-round3.json` | `mo-line6-spouse-premiums-round-before-sum` | $500.50 per spouse, $500.50 federal medical deduction | Converted to `mo-line17-equal-spouse-shares`. Whole-dollar accepted after-tax premiums cannot end in 50 cents. The computed medical floor and both spouse allocations can, as shown below. |
| `p7/golden.json` | `ny-pfl-below-cap` | $95,349.53 wages | Kept the exact $411.9099696 expectation. New `ny-pfl-last-whole-wage-below-cap` checks $95,349 × 0.432% = $411.90768. |
| `p7/golden.json` | `ny-pfl-above-cap` | $95,349.54 wages | Converted in place. $95,350 × 0.432% = $411.912, capped at the original $411.91. |
| `p7/golden.json` | `ny-joint-straddles-cap` | $95,349.53 / $95,349.54 wages | Kept the exact $823.8199696 expectation. New `ny-joint-whole-wages-straddle-cap` checks $411.90768 + $411.91 = $823.81768. |

On MO Form 5695, two $50,250 wages give $100,500 AGI. Two $501 premiums plus $13,923 medical expenses yield
$14,925. The 7.5% federal floor is $7,537.50. The supplied Schedule A line therefore rounds $7,387.50 to $7,388.
Dividing by $14,925 and rounding gives 50%. Of $1,002 in premiums, $501 remain. Each spouse gets $250.50 → $251.
Missouri AGI falls to $99,998. The subtraction remains 15% of the fixture's $10,000 federal liability = $1,500.
The direct exported-adjustments test checks both $251 entries. The unequal-share golden still checks $32 and
$59 on its two half-dollar ties. [Form 5695 and federal subtraction calculations](p6d.md).

NY's PFL cap applies to each worker's gross pay before payroll reductions. Dividing $411.91 by 0.432% puts
the cutoff between $95,349 and $95,350. Each retained total includes an uncapped amount requiring a fractional
wage. The new whole-dollar cases exercise the same cap and retain fractional contributions. Disability remains
52 weeks × $0.60 per worker at these wages. The published $519 and $1,000 weekly examples remain. [P7 sources][ny].

### Mutation checks

Each of the 61 single-rule mutations below failed an assertion in a surviving test in an isolated checkout.

| Rule | Mutations | Failing controls |
| --- | ---: | --- |
| PA Schedule SP | 6 | Rounding entries to tens and omitting the premium addback both failed `pa-sp-premium-crosses-first-band`. Dropping the joint spouse or flooring phaseout steps failed `pa-sp-joint-eligibility-columns`. Dropping the split spouse or flooring the award failed `pa-sp-line-16-exact-half`. |
| NJ and ME EITC | 6 | Changing NJ's first or last eligible dollar failed `r1-nj-age18-no-earnings` or `single-last-dollar`. ME's zero-wage guard, first-band lookup, truncated last IRS band and half-up award failed the age extension, ITIN extension or joint last-dollar controls. |
| GA and MD child income bands | 4 | An exclusive GA band start or AGI rounded to tens failed the $6,000 or $5,999 case. Flooring the MD child phaseout step or rounding AGI to tens failed `md-child-15001`. |
| MD housing | 11 | Removing the assessment share, rounding excess to cents or rounding the contribution failed `md-owner-prorated-subminimum`. An exclusive minimum failed `md-owner-minimum-exact`. Floating subtraction and floating multiplication failed the new owner and renter exact minima. Truncating the award failed the three-sevenths half-dollar. Rounding deemed rent or dropping a spouse failed the next-wage renter or joint owner. Changing either income-cap endpoint failed the corresponding at-cap case. |
| KY and OK | 7 | Coarsening KY AGI, excluding the endpoint or flooring the poverty multiple failed the $15,961, $15,960 and $17,237 cases. Coarsening income or reversing inclusivity on the OK child and sales limits failed their above-limit or at-limit cases. |
| AZ, CO, NM and MT | 9 | Coarsening federal AGI, excluding the AZ limit or excluding the CO band endpoint failed the adjacent wage controls. Coarsening NM gross wages failed `NM-lictr-36001`. Flooring the NM owner bill or rebate failed the $55,900 home. Rounding MT annual rent to tens, flooring the 15% result or taking its ceiling failed the seven-, ten- or nine-month rent controls respectively. |
| UT, WA and WY | 9 | Rounding deduction or SALT upward, or the owner bill downward, failed the UT home cases. Ignoring the independent federal line failed the King joint test. Exclusive WA/WY ceilings failed the at-limit cases. Coarsening W-2 income or omitting either accepted reduction failed the WY payroll cases. |
| MO and OR | 6 | Coarsening MO or OR AGI failed the $25,001 or $124,999 band. Coarsening MO premium entries or flooring the federal medical line, medical percentage or spouse share failed the exported Form 5695 amounts. |
| NY payroll | 3 | Removing the worker cap failed `ny-pfl-above-cap`. Rounding contributions to cents failed the last whole wage below the cap. Capping the household sum failed the new whole-wage joint case. |

### Remaining inventory for part 6

Seven groups in `tests/us/p8a/golden.json` account for 73 inventory entries. They exceed the remaining room
in part 5. The table follows the [inventory order][inventory].

| P8a group | Entries to audit |
| --- | ---: |
| `caSpendingBoundaries` ($19,999.99 row) | 1 |
| `round2.alaskaSpendingBoundaries` (fractional rows) | 2 |
| `round3.caSubtractedIncomeBoundaries` | 4 |
| `round5.componentCases` | 10 |
| `round5.directWageCutoffs` | 54 |
| `round5.alaskaRoundedGross` | 1 |
| `round5.weightedIrsAcceptedDeductions` | 1 |

## Part 6 — P8a spending defaults

Part 6 completes the [inventory][inventory]. Of the final 73 cases, six were removed and 67 converted. Three
new CA cases protect reachable boundaries. All surviving expectations match `eda92d5a`. The six retirements
remove 16 numeric expectations and the three additions introduce seven. The inline sub-cent premium assertion
in `tests/us/p8a/defaults.test.ts` is counted separately from the goldens.

### What reaches a spending band

Alaska's BLS spending grid takes the sum of the household's gross wages, even if payroll is unavailable.
Both IRS methods take each worker's gross wages less accepted Section 125 and traditional 401(k) reductions.
The health premium is capped at gross pay. Traditional deferrals are capped at remaining wages and the
whole-dollar retirement limits, including catch-up rules. Roth payments do not reduce table income.
The pinned annual default premiums are $1,672 single and $7,471 family. Their allocation to the payer and the
sum across workers preserve whole dollars. Thus IRS table income in cents is a multiple of 100. No choice
of these inputs produces a cent or sub-cent wage, accepted premium, or deferral at the spending lookup.
[Payroll limits and wage bases][payroll] · [Pinned P8a methods and tables](p8a.md#review-fix-round-five).

After lookup, an IRS state cell divided by its published heading rate gives annual spending. Applying the
combined shopper rate to that unrounded quotient can produce fractions of a cent. The Alaska and weighted IRS
grids supply spending directly. The direct-wage and component expectations below were independently compared
with the pinned table cells using their published heading rates and the pilot combined rates.
[2025 Schedule A tables, pp. 13, 15–16](https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf) ·
[P8a input manifest](../../../../tests/us/p8a/inputs/imports.json).

### Household and payroll cases

All rows below are in `tests/us/p8a/golden.json`, except the two companion assertions identified afterward.
Income keys and component names identify cases within their original groups.

| Group and original case | Original input | Disposition and whole-dollar control |
| --- | --- | --- |
| `caSpendingBoundaries`, $19,999.99 | $19,999.99 gross | Removed the duplicate. The adjacent $19,999 case reads the same $412 cell, giving $5,682.758620689655. At $20,000 the $564 cell applies. |
| `round2.alaskaSpendingBoundaries`, below / above $20,000 | $10,000 plus $9,999.99 / $10,000.01 | Converted both. The second worker now earns $9,999 / $10,001. Two $500 premiums give household income wages of $18,999 / $19,001. BLS reads gross $19,999 / $20,001 and selects the original $6,000 / $12,000 spending amounts. Two $10,000 wages still check equality. |
| `round3.caSubtractedIncomeBoundaries`, $29,999.996 | $29,999.996 gross, zero premium | Removed. Its asserted raw subtotal cannot come from integer pay. The converted `direct wage at 30000` checks the same $637 cell with zero reductions. |
| Same group, $29,999.99 | $32,768.01 gross less $2,768.02 | Removed the fractional subtotal. The new $32,767 less $2,768 case checks $29,999 plus the same $7,779.310344827586 spending and $699.36 tax. |
| Same group, $30,000 | $32,768.02 gross less $2,768.02 | Converted in place to $32,768 less $2,768. All three expected amounts match, including the $30,000 subtotal. |
| Same group, $30,000.01 | $32,768.03 gross less $2,768.02 | Removed the fractional subtotal. The new $32,769 less $2,768 case checks $30,001 plus the same $8,786.206896551725 spending and $789.88 tax. |
| `round5.componentCases`, `two accepted deductions at 20000` (CA, NY, TX) | $35,000.02 gross less $5,000.01 premium and $10,000.01 retirement | Converted all three. $49,500 − $5,000 − $24,500 = $20,000. The one-person cells remain $564 / $339 / $535. NY's $339 / 4% × 8.54% = $723.765 retains the exact half-cent. |
| Same group, `retirement only at 30000` (CA, NY, TX) | $32,768.02 gross less $2,768.02 retirement | Converted all three to $32,768 − $2,768. The cells remain $637 / $386 / $607 at exactly $30,000. |
| Same group, `components round below 30000` and `half-cent deduction rounds upward` (CA) | $30,000.004 less $0.006 and $30,001.004 less $1.005 | Removed both. Their 2,999,999-cent intermediate requires fractional payroll. The new $29,999 post-premium case retains their $564 cell. The $30,000 premium-only, retirement-only and direct cases retain the upper cell. |
| Same group, `each adult rounds before household sum` (CA) | Two $14,999.996 wages | Converted to `two adults at 30000`. $14,999 + $15,001 gives 3,000,000 cents. The two-person $734 cell gives $10,124.137931034482 spending and $910.16 tax. |
| Same group, `direct sub-cent wage rounds upward` (CA) | $29,999.9996 wage | Converted to `direct wage at 30000`. $30,000 gross with both deductions zero gives the original 3,000,000 cents, spending and tax. |
| `round5.alaskaRoundedGross` | $14,999.996 + $4,999.996 | Converted to `alaskaGrossWithoutPayroll`. $15,001 + $4,999 reaches $20,000 even with missing payroll, preserving $12,000 spending. |
| `round5.weightedIrsAcceptedDeductions` (synthetic NH) | $35,000.02 gross less $5,000.01 premium and $10,000.01 retirement | Converted the driving test. On $49,500 gross, payroll accepts the $5,000 premium and $24,500 of the $24,501 request. Exactly $20,000 selects the original $12,000. A $5,001 premium gives $19,999 and checks the existing $6,000 lower row. |

The CA accepted-versus-requested assertion formerly staged a $20,000.01 retirement request. It now uses the
production payroll calculator with the $24,501 request above. At age 40 the accepted amount is $24,500. Treating
the entire request as deductible would select the preceding row. The component cases also use production payroll.

The inline `exponent-form Section 125 reduction rounds to zero cents` supplied a $0.0000001 premium.
`direct wage at 30000` checks the same zero-reduction result. A separate number-format control uses
`1e21`, a whole number the contract accepts and JavaScript prints in scientific notation. It checks the
existing six-person open-band spending result from $2,423 / 7.25%. Dropping the exponent selects the first band.

### Direct wage cutoffs

Each row below identifies three original cases by the state key (US-CA, US-NY and US-TX) and `cutoff` in
`round5.directWageCutoffs` in the same golden file. All 54 convert the direct wage with zero payroll reductions.
The original input was one cent below the cutoff. Its replacement is the last whole wage in the same published
row. Each case keeps both stored expectations. For example, immediately below $100,000, NY's $563 cell gives
$14,075 spending and $1,202.005 sales tax. The CA/NY/TX heading rates are 7.25% / 4% / 6.25%. The combined
shopper rates are 8.99% / 8.54% / 8.20%.

| Cutoff in each state | Original wage | Surviving wage |
| ---: | ---: | ---: |
| $20,000 | $19,999.99 | $19,999 |
| $30,000 | $29,999.99 | $29,999 |
| $40,000 | $39,999.99 | $39,999 |
| $50,000 | $49,999.99 | $49,999 |
| $60,000 | $59,999.99 | $59,999 |
| $70,000 | $69,999.99 | $69,999 |
| $80,000 | $79,999.99 | $79,999 |
| $90,000 | $89,999.99 | $89,999 |
| $100,000 | $99,999.99 | $99,999 |
| $120,000 | $119,999.99 | $119,999 |
| $140,000 | $139,999.99 | $139,999 |
| $160,000 | $159,999.99 | $159,999 |
| $180,000 | $179,999.99 | $179,999 |
| $200,000 | $199,999.99 | $199,999 |
| $225,000 | $224,999.99 | $224,999 |
| $250,000 | $249,999.99 | $249,999 |
| $275,000 | $274,999.99 | $274,999 |
| $300,000 | $299,999.99 | $299,999 |

### Checks on computed amounts

The default, entered-home and renter goldens retain their fractional outputs. For 10,000 miles at 9 L/100 km,
the gallon conversion gives 382.6293366872448 US gallons. Applying $0.184 per gallon gives $70.40379795045304
federal tax. CA's two applicable fuel rates are weighted over 181 and 184 days. The annual default rent is
the ACS monthly value times 12 ($2,160 × 12 in CA). Actual rent of $1,000 × 6 gives $6,000. The homeowner
bill uses home value times the destination's effective rate. These products and the spending-rate calculations
are downstream or independent of the wage lookup. [P8a independent calculations](p8a.md).

Twenty-one isolated mutations each failed a surviving assertion. An additional mutation truncated sub-cent
payroll inputs in `moneyCents`. All 113 P8a tests passed that mutation because for integer-dollar components,
cent conversion is exact before the rounding branch. Computed spending, sales tax and fuel amounts never pass
through that input converter.

| Changed rule | Mutations caught | Failing controls |
| --- | ---: | --- |
| Band endpoints and gross rounding | 4 | Excluding the last whole dollar or rounding gross to tens failed all 54 direct cutoffs. Including the next band's first dollar in the prior band failed the component cases. An exclusive lower bound failed the $30,000 post-premium case. |
| Accepted payroll reductions | 4 | Omitting either the premium or retirement failed the weighted IRS lower row. Subtracting the requested deferral or reducing the payroll limit by $1 failed the CA accepted-deferral assertion. |
| Worker and family counts | 2 | Dropping the second IRS worker or selecting the single-person cell failed `two adults at 30000`. |
| BLS and weighted IRS income definitions | 4 | Dropping the second gross wage or requiring payroll failed `alaskaGrossWithoutPayroll`. Using wages after deductions failed the BLS equality case. Using gross for weighted IRS failed the $19,999 control. |
| Derived spending, tax and numeric notation | 3 | Rounding the IRS spending quotient failed CA direct cutoffs. Rounding shopper tax to cents failed NY direct cutoffs, including $29,999. Ignoring a numeric exponent failed the new open-band case. |
| Fuel and rent | 4 | Rounding gallons or the annual fuel rate failed the entered-home or dated-period cases. Ignoring qualifying months failed the six-month renter. Defaulting to eleven months failed all three home-default cases. |

All seven deferred P8a groups have now been audited. This completes the [issue #510 inventory][inventory].

[inventory]: https://github.com/yuorme/tax-visualizer/pull/536
[form3514]: p6c.md#round-3-form-3514-registry-isolation-and-prior-credit-evidence
[decision]: https://github.com/yuorme/tax-visualizer/issues/509
[cleanup]: https://github.com/yuorme/tax-visualizer/issues/510
[payroll]: exact-payroll-arithmetic.md#federal-wages-and-accepted-contributions
[nj]: p6-nj-housing.md#independent-calculations
[nj-rate]: https://github.com/yuorme/tax-visualizer/blob/d6f9e0bbd0a8decc6c670a737664cc1d5de655f5/data/us/2026/northeast/NJ.yaml#L3756-L3767
[resolver]: ../../../../src/us/engine/defaults/resolve.ts#L256-L272
[mw-rates]: https://github.com/yuorme/tax-visualizer/tree/7e6fc99f451811a43a971f822c390856815755e0/data/us/2026/midwest
[west-rates]: https://github.com/yuorme/tax-visualizer/tree/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/data/us/2026/west
[west-worksheets]: p6a-w.md#round-5-fixes-and-verification
[west-salt]: p6a-w.md#round-6-ratio-arithmetic-federal-import-and-regression-coverage
[elections]: ../../../../tests/us/p8b/core-elections.json
[md]: ../../../../src/us/engine/state/credits/regions/sa/maryland.ts
[mi]: ../../../../src/us/engine/state/credits/regions/mw/housing.ts
[ar]: ../../../../src/us/engine/state/base/regions/sc/spouse-elections.ts
[ny]: p7.md
