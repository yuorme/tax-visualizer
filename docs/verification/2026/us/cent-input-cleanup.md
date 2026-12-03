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

In `tests/us/p6-nj-housing/golden.json`, the inputs below are entered annual bills or rent. Whole-dollar bills
cannot sit 49 or 50 cents below the next dollar. Rent increases by $1, so its calculated 18% equivalent moves
in $0.18 steps. Worksheet H rounds that equivalent to a dollar and caps the deduction at $15,000. Positive rent
can still qualify for the $50 credit when the deduction rounds to zero. [Worksheet H and rounding sources][nj].

| Original case | Entered payment | Disposition and whole-dollar coverage |
| --- | ---: | --- |
| `owner-below-cap` | $14,999.49 bill | Converted to $14,999, the last uncapped dollar. Line 39 of $99,000 less $14,999 gives $84,001. |
| `owner-rounds-to-cap` | $14,999.50 bill | Removed. `joint-owner-over-cap` checks that a $33,000 bill gives a $15,000 deduction. |
| `renter-below-half` | $4,024.99 rent | Converted to $4,024. Its $724.32 equivalent rounds to $724, beside `renter-at-half` at $4,025 × 18% = $724.50 → $725. |
| `renter-rounded-zero` | $2.77 rent | Removed. `renter-whole-dollar-rounded-zero` checks that $2 × 18% = $0.36 gives a $0 deduction and the credit column still pays $50. |
| `renter-first-dollar` | $2.78 rent | Converted to $3, the first whole-dollar rent yielding a $1 deduction ($0.54 rounded). |

`renter-credit-wins-with-tax` and `head-child-credit-band` retain $2,777.78 of rent. Their $500 deduction tests
which election wins and whether the child credit is recalculated in each column. [Worked examples][nj].

## Mutation results

Each named whole-dollar test passed against the original code and failed an assertion when run against its
individual mutation in a temporary copy. Rounding an already integral owner bill down or up gives the same
result, so the owner precision check used the wrong rounding unit.

| Deliberate change | Whole-dollar test detecting it |
| --- | --- |
| Admit $0 to the first EITC row | `EITC zero wages below first row` |
| Round earnings down to a full $50 band before the EITC eligibility check | `EITC first row inclusive` |
| Round an owner bill to the nearest $10 | `owner-below-cap` |
| Omit the property deduction cap | `joint-owner-over-cap` |
| Round the rent equivalent upward | `renter-below-half` |
| Truncate the rent equivalent | `renter-at-half` and `renter-first-dollar` |
| Test the rounded equivalent for positive payment | `renter-whole-dollar-rounded-zero` |

[decision]: https://github.com/yuorme/tax-visualizer/issues/509
[cleanup]: https://github.com/yuorme/tax-visualizer/issues/510
[payroll]: exact-payroll-arithmetic.md#federal-wages-and-accepted-contributions
[nj]: p6-nj-housing.md#independent-calculations
