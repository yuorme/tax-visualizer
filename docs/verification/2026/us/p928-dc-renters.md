# District of Columbia renters and one rental answer (2026)

[Issue 928][issue] tracks the DC rental question. The engine accepts
those facts once, for a DC home and for a DC comparison column. **DC stays withheld.** Until the question ships,
`restoreUsScenario` rejects both device drafts and links containing `dcRental`, as before this change.
[Publication requires][scope] that the editor can enter every launch input. The locked
[p736 rows](p736-dc.md) and `status.yaml` are unchanged. The live check finds the same six renter blockers.

## Can an unanswered renter get a total?

The six original renters get no total without an answer. At home, each could receive $0 in exempt housing or $1,475
in a taxable private rental without assistance ([law (b)(8), (n)][law], [Schedule H][h], [OTR tenancy FAQ][faq]).
Compare the lowest and highest signed annual totals. At most $15 apart permits an estimate.
Above the [2026 limits][notice], H is zero. A renter who reports assistance may still need to enter the amount
for sales.
With a partial lease, [law (e)(3)][law] annualizes the final rent for a qualifying year. An interruption
can instead give zero. A missing prior owner period can leave the former bill unbounded.

The ACS bound applies to the modeled working-age lease. It does not limit a different actual lease.
All adults must be within working-age coverage, which excludes legal blindness and counts a January 1 birthday
when checking age 65. Of the 50 other homes, it prices the DC column for the `single` renter in 20. The other
five launch renters earn more than $15 from every home.

## The question to ask

Ask renters whenever DC is the home or a compared state and the engine reports `quantities.housingSubsidyStatus`.
Keep it visible once answered:

> **Which describes the rent you or your spouse would pay in DC?**
>
> 1. We pay the full rent on a private home subject to property tax.
> 2. A program helps pay the rent on a private home subject to property tax.
> 3. The home is public housing or exempt from property tax.

| Answer | `filingUnit.dcRental.housing` | Result |
| --- | --- | --- |
| 1 | `taxable-unassisted` | Award on the entered or estimated rent |
| 2 | `taxable-assisted` | Also needs the rent the tenant pays and the yearly Title III supplement, zero for a voucher |
| 3 | `public-or-exempt` | $0 |

Answer 3 clears all six profiles everywhere. Answer 1 clears all six at home and five beside Connecticut. For a
couple, offer the individual payer names or a split within the same answer when the engine reports
`dcScheduleH.rentShare`. For a split, record both payers and one monthly share. A claimant can use only their own
rent ([law (b)(4)][law], [OTR shared housing FAQ][faq]). For the launch couple, equal shares give the smallest
award and a sole payer the largest. At a DC home the launch couple reaches the cap
either way. Beside Connecticut equal shares earn $1,399 and a sole payer $1,475. Across all 51 homes answer 1 prices
the DC column for every single and head-of-household launch renter. The launch couple needs the payer in 40.

The rental answer outranks the shared **Housing subsidy** status, which describes the current lease. It also replaces
the older taxable-rental and supplement entries on a DC home. An identical payment already used for shared
spending keeps that role. Explicit payers replace the old list and share. A saved claimant must match a payer
by ID and calendar age when supplied. The claim keeps its housing history.
Owners are unaffected. A senior keeps the [$1,200 example lease](p702.md) if answer 1 matches it, and any other answer
needs the actual lease.

## Rent estimate for working-age renters

Use [ACS median gross rent (B25064)][gross], $2,075 a month in DC, the estimate every state starts from. The
$1,200 lease is a senior example with its own stated facts. [Law (b)(8)(A)][law] counts utilities only when they
are paid to the landlord, so gross rent can be too high. [ACS contract rent][contract] excludes separate bills.

| Home | Gross rent | Contract rent | `single` award, gross | `single` award, contract |
| --- | ---: | ---: | ---: | ---: |
| DC | $2,075 | $1,970 | $1,475 | $1,475 |
| Connecticut | $1,679 | $1,461 | $1,114 | $590 |

At a DC home all six profiles reach the cap under both, so the choice cannot change a result there. In a comparison it
can: $524 for the Connecticut `single` renter. This limit of the shared rent estimate already applied to anyone who
chose Unsubsidized, and entering a rent removes it. In DC 160,664 of 206,244 renting households pay some utilities
separately. [#736][accept] keeps the housing estimates under review.

## Independent totals

The [p736 worksheet](p736-dc.md) computes these from publisher tables in Python and never reads engine output. The
engine matches all 24 to $0.0001. Signed annual USD.

| Renter | AGI | Home, answer 1 | Home, answer 3 | From CT, answer 1 | From CT, answer 3 |
| --- | ---: | ---: | ---: | ---: | ---: |
| single | 58,328 | 11,044.89 | 12,519.89 | 11,466.82 | 12,580.82 |
| single-eitc | 13,328 | −1,063.61 | 411.39 | −1,013.04 | 461.96 |
| hoh-one-child | 47,529 | 3,347.77 | 4,822.77 | 3,407.93 | 4,882.93 |
| hoh-eitc-two-children | 16,529 | −13,955.08 | −12,480.08 | −13,902.99 | −12,427.99 |
| hoh-child-care | 34,529 | −5,888.73 | −4,413.73 | −5,830.10 | −4,355.10 |
| mfj-eitc-two-children, one payer | 20,529 | −15,212.29 | −13,737.29 | −15,099.26 | −13,624.26 |

By hand, with the [federal][fed] and [DC][table] tables:

- **`single` from Connecticut.** 20% × $1,679 × 12 = $4,029.60, rounded to $4,030. Less 5% × $58,328 = $2,916.40
  gives $1,113.60, or **$1,114**. Federal $4,819 + payroll $4,462.092 + DC ($2,416 − $1,114) + sales $698 × 6 / 6.35
  + fuel $224.201 = **$11,466.82**.
- **Assisted, $1,700 paid each month.** 20% × $20,400 − $2,916.40 = $1,163.60, or **$1,164** with a voucher. A $500
  Title III supplement leaves **$664**. The home totals are $12,519.89 less each award.
- **Assistance at a sales table boundary.** A single DC renter pays $1,000 monthly out of pocket. At $19,900 AGI,
  20% × $12,000 − 3% × $19,900 = $1,803. Cap at $1,475 and subtract $100 of Title III payments to get **$1,375**.
  The [IRS worksheet][worksheet] counts that public assistance once. The [DC sales table][sales] at 6% moves
  from $363 to **$493** at $20,000. Use this row for the DC home only. The other columns retain their shared
  spending estimate, and a hypothetical DC payment never changes a different home's spending. Entered spending
  takes priority. [Table year and estimates](p783.md) · [Launch estimates][accept]
- **Couple at $15.** Wages of $20,000 each and $2,550 rent. A sole payer has $6,120 − 4% × $40,000 = $4,520, capped
  at $1,475. Equal shares give $3,060 − $1,600 = **$1,460**. Federal tax on $7,800 is $783 and payroll is $3,060. DC
  taxable income splits as $9,999 and $1, for $399 and $0. The total is $783 + $3,060 + $399 − $1,460 = **$2,782**.
  Rent of $2,549 lowers the equal share to $1,459, so the payer is needed.
- **Estimated rent at $15.** Michigan's $1,220 gives $2,928. At $58,260 wages the award is $2,928 − $2,913 = $15. The
  total without it is $4,813 + $4,456.89 + $2,413 = **$11,682.89**. At $58,240 the award is $16 and stays blank.

## Combined sales and credit checks

Except for launch profiles, the [additional cases](../../../../tests/us/p928/rental-bounds.json) use zero
premiums and mileage. The [IRS worksheet][worksheet] counts public assistance. The [sales estimate](p783.md)
uses zero for unreported assistance. This is a modeling default, disclosed under Taxable spending.
With blank or unknown subsidy status and no payment entered, first bound H across all eligible answers.
If the award varies by at most $15, keep the shared sales rows, including any uncertainty about benefits.
Always compare the combined signed totals with the $15 limit.

If the award can vary by more than $15, price each rental answer with its own sales effect. A renter who
reports assistance but omits the amount always needs this calculation, even if H is zero. The contract
places no upper bound on payments, so every [sales cell][sales] above minimum table income is possible.
Entered spending fixes the sales amount.

For a sales row from L through U cents and possible income A through B cents before assistance, the payment
can run from max(0, L − B) through U − A. Use every intersecting row, including the open last row.
Cross the taxable, exempt, voucher and assisted alternatives with lease history, payer shares and eligible
claimants. For two payers, the lowest better claim occurs where their awards cross. Check both sides and
the sole-payer extremes, with and without the January birthday rule. Subtract the payment after rounding and
capping. The [DC election](p888.md) prices the possible whole dollars of H and ELC for each row, across
care bases, payroll, Schedule I and former bills. Fixed filed lines retain their own liability limit.
Only the part of the signed total that varies enters the comparison.

- At $19,900 wages and $255 monthly rent, H is 20% × $3,060 − 3% × $19,900 = $15 before assistance.
  [Federal tax][fed] $383 + payroll $1,522.35 + [DC tax][table] $197 − [childless EITC](p683-dc-schedule-h.md)
  $664 = $1,438.35. Add $363 sales and subtract $15 for **$1,786.35**. With $100 assistance add $493
  and subtract zero for **$1,931.35**. The assisted renter must resolve this $145 range. With neither answer,
  keep $363 sales and assume zero H for **$1,801.35**. At zero sales rate the spread is exactly $15. Any positive sales
  increase across those rows pushes it over. At $1,000 monthly rent the same $100 payment leaves $1,375
  of H and **$556.35** total. Connecticut keeps the previous $493 × 6.35 / 6 sales amount on re-entry,
  avoiding a change of ($493 − $363) × 6.35 / 6 = $137.5833.
- At $69,900 wages H is zero. $6,554 federal + $5,347.35 payroll + $3,170 DC + $695 or $731 sales gives
  **$15,766.35** or **$15,802.35**. A blank answer uses the first total. Confirmed assistance with no amount
  leaves at least $36 open. In the last table row an omitted payment cannot change sales.
- At age 70, $28,900 wages plus $1,200 assistance already exceed $30,000, with or without the $1,200
  gross benefit. The $500 taxable portion gives $29,400 AGI. [Senior deductions](p683-dc-schedule-h.md)
  leave $5,250 federally and $5,850 in DC after removing taxable benefits. H on $12,000 rent equals
  min($1,475, $2,400 − $882) − $1,200 = $275. $528 + $2,210.85 + $235 − $275 + $557 = **$3,255.85**.
- With $20,000 joint wages the sole tenant's $1,500 monthly rent gives $3,600 − $600, capped at **$1,475**.
  At $60,000 single wages, annualized Michigan rent gives $2,928 against $3,000, hence zero H.
  With eleven months and no prior ownership, $5,023 federal + $4,590 payroll + $2,527 DC = **$12,140**.
  A $100 former bill would give **$12,240**. The old partial-year assertion now requires confirmation
  of that history. A DC comparison cannot collect it yet [under #928][issue].
- At $25,000 and $34,900 wages the $1,037 and $1,038 shares give at most round(20% × $1,038 × 12)
  = $2,491 against $2,995. With twelve months, or eleven and a verified prior month, H is zero.
  Federal $2,831 + payroll $4,582.35 + Calculation J ($399 + $996) + two-person sales of $719 or $764
  gives **$9,527.35** or **$9,572.35**. Unreported assistance uses the first total. A $100 payment crosses $60,000.
  Without the earlier history the
  eleven-month case already needs a question.
- At $50,000 wages and $21,013 gifts, the 0.5% [charity floor](p702.md) leaves $20,763 deductible.
  DC taxes $29,237 at $1,554. Rent of $840.83 gives round(20% × $10,090) − $2,000 = $18 H.
  Assistance of $0, $2 and $18 leaves $1,536, $1,538 and $1,554 in signed DC tax.
  Deduct the same [$1,554 payment](p1151.md) each time. Federal tax on $27,683 is $3,073,
  so with $3,825 payroll the first total moves **8,440 → 8,434**. The others remain $8,436 and $8,452.
  With gifts of $20,994 or $20,993 the DC base is $29,256 or $29,257. The
  [D-40 table](../sources/p4-sa-dc-tax-table.txt#L167) gives $1,557 before H on both returns.
  Federal taxable income of $27,699 or $27,700 gives $3,073 or $3,079 and totals
  with full H of $8,437 or $8,443.
- Lower the original gifts by $1 to $21,012. DC tax stays $1,554. Previously H reduced the
  estimated payment. At $16 H federal taxable income reached $27,700 and federal tax rose $6,
  limiting the overall range to $15. Now $27,684 always gives $3,073 federal. The exempt
  and ordinary renter totals are $8,452 and $8,434. Their $18 difference means **8,452 → withheld**
  if rental status is unanswered, even with spending fixed at zero. Adding $655 sales
  at $3 assistance gives **$9,092**. At $10,000 assistance H is zero and sales are $695, giving **$9,147**.
  The $55 range requires an answer.
- At $20,000 wages with $1 monthly rent, H is zero. Medical expenses of $21,441 less 7.5% of wages
  leave $19,941 deductible. DC taxes $59 at $3, less $664 EITC. Add $1,530 payroll for $869 before
  federal tax and sales. At 0.1% the first sales cell gives $493 / 60. Federal taxable income
  rounds to at least $51 and the [tax table][fed] gives $6, for **$883.2167**. At $10,000 assistance,
  deduct $557 / 60 instead. Taxable income falls below $50 and stays above $25 through the last row
  at $280,000 assistance ($1,398 / 60 sales). Federal tax is $4 throughout those rows. The lowest
  and highest totals are **$882.2833** and **$896.30**. Sales alone span $15.08, the joint range $14.02.

### Unanswered subsidy and the sales default

The [railroad example](p888.md) leaves assistance unanswered. At $19,000 wages, federal tax is $291 less
round($664 − 7.65% × ($19,025 − $10,860)) = $39 of EITC. Add $1,453.50 payroll and $161 DC less
$664 DC EITC for $1,202.50 before H and sales. With no net benefits or assistance, subtract $2 H
and add $36.30 sales for **$1,236.80**. With $1,000 net benefits and $10,000 assistance, $30,000
reaches $557 × 0.6 / 6 = $55.70 sales and H is zero, giving **$1,258.20**. This $21.40 difference
applies to confirmed assistance. Otherwise the higher sales row gives $493 × 0.6 / 6 = $49.30.
With zero H the total is **$1,251.80**, exactly $15 above the low end. Raising monthly rent to $238.75
raises possible H to $3 and the joint range to $16, so the benefit split or spending is needed.

At a DC home, $0 and $20,000 assistance put four [launch profiles](p736-dc.md) in different sales rows.
All exceed the ordinary H limit. Federal, payroll and District income tax are fixed in each pair.
For the high itemizing single the sales difference is $1,398 − $1,181 = **$217**. For joint filers
without children it is $976 − $919 = **$57**, with two children $1,012 − $963 = **$49**, and with
child care $1,074 − $1,012 = **$62**. All four use the first row without an answer. Each needs the
payment if the renter reports assistance.

## Verification

[Tests](../../../../tests/us/p928/dc-rental.test.ts) and [golden cases](../../../../tests/us/p928/dc-rental.json)
cover these figures, saved links, filed returns, the senior lease and owners. Giving the six affected profiles
answer 1 in a test copy, with one payer for the couple on the EITC, clears the DC calculation findings.
Raw answers must name current adults. Only the editor knows who left when removing a spouse.

A separate seeded sweep starts with an exempt, zero-spending wage return and calculates the changing
amounts independently. It enumerates whole-dollar annual rent partitions, the H bands and ceilings,
age readings, sales table boundaries and care eligibility. It checks both sides of the $15 limit for DC,
Connecticut and Michigan homes, including all 0–12 month durations. The itemizer sweep separately
checks $50,000, $60,000 and $67,000 wages across 50 neighboring gift amounts.

[issue]: https://github.com/yuorme/tax-visualizer/issues/928
[accept]: https://github.com/yuorme/tax-visualizer/issues/736
[scope]: ../../../SCOPE.md#us-launch-scope
[law]: ../sources/p4-sa-dc-housing-law.txt
[h]: ../sources/p414-dc-schedule-h.txt
[faq]: ../sources/p683-dc-schedule-h-faq.txt
[notice]: ../sources/p4-sa-dc-notice.txt
[contract]: ../sources/p928-acs-contract-rent.txt
[gross]: ../sources/p4-sc-acs-housing.txt
[worksheet]: ../sources/p4-sc-irs-salt-worksheet.txt
[sales]: ../sources/p4-w-irs-2025.txt
[fed]: ../sources/p672-tax-table.txt
[table]: ../sources/p4-sa-dc-tax-table.txt
