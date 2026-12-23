# Maryland care payer, 2026

[Issue #984](https://github.com/yuorme/tax-visualizer/issues/984). Form 502 line 14 depends on which spouse paid for
care. The total was withheld whenever that could change line 14 at all. It is now withheld only when the payer,
priced together with every other open fact, can move signed annual tax by more than $15.
The [tests](../../../../tests/us/p984/payer.test.ts) use [hand totals](../../../../tests/us/p984/golden.json).

## Rule

[Worksheet 13D](../sources/p856-md-booklet.txt#L541-L551) line 4 takes the subtractions on Form 502 lines 8–13
"attributable to each spouse". Line 9 is care. Line 6 takes the smaller remaining column, not below zero, and line 7
caps it at $1,200. With lower and higher columns L and H before care C, a lower-earner payment of x leaves
min(L − x, H − C + x). The least is L − C, when the lower earner pays everything. The most is the smaller of
L and (L + H − C) / 2. Every whole dollar between them is possible.

## What is compared

- **Every split, not two endpoints.** Tax before credits decides the state poverty credit, which in turn opens the
  local one. Less income can therefore raise local tax. Split points are halved until both sides agree on tax before
  credits, state tax and local tax (and the federal election and tax for a household).
- **Household.** Repeat the existing pension and gross-bill comparison with each split, each possible line 6 for
  unlisted student or incapacity months, and the largest unconfirmed renters' claim. An unknown payroll exemption
  for disability pay adds the payer range to its own.
- **Filed lines.** Federal tax is fixed. Combine each split with each inferred line 6, pension bound and, with
  gross income missing, both readings of the filing requirement.

Within $15 the return uses the higher total: the lower earner paid. The state income tooltip says so. Below the
filing floor nothing changes, because line 14 cannot affect either refund.

## Worked returns

Payroll is 7.65% of wages. There is no spending, driving or property bill unless stated. State tax is from the
[2025 table](../sources/p4-sa-fix-md-complete-tables.txt), carried forward. The joint deduction is $6,850 and each
of three exemptions $3,200. A spouse over 65 has another $1,000.

### Issue family, Montgomery

Ages 70 and 40, wages $31,850 and $2,000, $7,572.50 of taxable benefits, one five-year-old. As in
[#954](p954-md-filing.md#montgomery-joint-owners-with-a-five-year-old), federal tax is −$4,487, the state EIC $1,254
and the county match 56%. Income after benefits is $33,850, less $17,450 of deduction and exemptions.

| Care | Line 14 | Taxable | Schedule | State refund | Match | Annual | Before | Now |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| $801 | $1,199 | $14,400 | $633 | $621 | $348 | −$2,866.475 | withheld | reported |
| $801 | $1,200 | $14,399 | $630 | $624 | $349 | −$2,870.475 | | $4 apart |
| $2,000 | $0 | $14,400 | $633 | $621 | $348 | −$2,866.475 | withheld | withheld |
| $2,000 | $1,200 | $13,200 | $576 | $678 | $380 | −$2,955.475 | | $89 apart |

### Boundary, Allegany

Both 40, wages $60,000 and $2,000. Federal taxable income of $29,800 gives $3,083 at the table midpoint. Care at 35%
gives $347 for both $990 and $991. With the $2,200 child credit federal tax is $536. The state care credit is
round($347 × .32 × .96) = $107. County tax is 3.2%. Payroll is $4,743.

| Care | Line 14 | Taxable | Schedule | County | Annual | Result |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| $990 | $1,010 | $43,550 | $2,017 | $1,394 | $8,583 | reported, $15 apart |
| $990 | $1,200 | $43,360 | $2,008 | $1,388 | $8,568 | |
| $991 | $1,009 | $43,550 | $2,017 | $1,394 | $8,583 | withheld, $16 apart |
| $991 | $1,200 | $43,359 | $2,008 | $1,387 | $8,567 | |

### Combinations

The same couple, with the first spouse aged 66 except for the last two rows.

| Other open fact | Alone | Payer alone | Together | Result |
| --- | ---: | ---: | ---: | --- |
| $100 unclassified pension, $850 care | $8 | $5 | $13 | reported |
| $100 unclassified pension, $900 care | $8 | $9 | $17 | withheld |
| $10 gross property bill, $850 care | $10 | $5 | $15 | reported |
| $10 gross property bill, $900 care | $10 | $9 | $19 | withheld |
| $60 of rent for RTC-1, $850 care | $9 | $5 | $14 | reported |
| $96 of rent for RTC-1, $900 care | $14 | $9 | $23 | withheld |
| Payroll exemption for $100, $850 care | $7.65 | $5 | $12.65 | reported |
| Payroll exemption for $100, $900 care | $7.65 | $9 | $16.65 | withheld |
| Filed line 9a of $340: line 6 of $970–$972 | $0 | $15 | $15 | reported |
| Filed line 9a of $347: line 6 of $990–$992 | $0 | $15 | $16 | withheld |

For the pension at $900 of care, taxable income is $42,550 with line 14 at $1,100, $42,450 at $1,200 and $42,650 with
no exclusion. Schedule tax is $1,970, $1,965 and $1,975. County tax is $1,362, $1,358 and $1,365. That is $9 below and
$8 above the reported total.

### Interior split, Worcester

Filed lines: wages $40,000 and $2,000, $2,000 of care, six dependents and a $600 federal EIC. Taxable income is
$42,000 − $2,000 − $6,850 − 8 × $3,200 = $7,550 less line 14. Both ends look immaterial, but a split between them is not.

| Line 14 | Schedule | State | County | Total |
| ---: | ---: | --- | --- | ---: |
| $0 | $307 | $300 EIC and $7 poverty credit leave $0 | cleared by the poverty credit | $0 |
| $125 | $300 | $300 EIC leaves $0, with no poverty credit | $167 − $135 = $32 | $32 |
| $1,200 | $250 | $270 − $250 = $20 refund | $143 − $135 = $8 | −$12 |

## Changed expectation

One assertion in the [#669 tests](../../../../tests/us/p669-dc-md/care.test.ts) required a gap for wages of $55,000 and
$4,199 with $3,000 of care. Line 14 is $1,199 or $1,200 there, so the gap contradicted this issue. The assertion now
expects the $1,199 return, and the gap is asserted at $3,200 of wages, where line 14 ranges from $200 to $1,200.
No golden file, tolerance, saved link or publication status changed.
