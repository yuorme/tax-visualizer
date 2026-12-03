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
