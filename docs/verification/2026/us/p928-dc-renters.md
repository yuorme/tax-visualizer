# District of Columbia renters and one rental answer (2026)

[Issue 928][issue] tracks six working-age renters whose DC totals need Schedule H rental facts. The engine accepts
those facts once, for a DC home and for a DC comparison column. **DC stays withheld.** Until the question ships,
`restoreUsScenario` rejects both device drafts and links containing `dcRental`, as before this change.
[Publication requires][scope] that the editor can enter every launch input. The six
blockers in `status.yaml` and the locked [p736 rows](p736-dc.md) are unchanged.

## Can an unanswered renter get a total?

The six held renters get no total without an answer. At home, each could receive $0 in exempt housing or $1,475
in a taxable private rental without assistance ([law (b)(8), (n)][law], [Schedule H][h], [OTR tenancy FAQ][faq]).
No assumption about their eligibility fits inside $15. For working-age renters with no other gaps, the engine can
still show a total in either of these cases.

- Federal AGI exceeds the $67,600 limit ([2026 notice][notice]).
- At the same full-year lease amount, even a taxable unassisted rental earns $15 or less and combined uncertainty
  stays within $15. The total assumes no credit. The bound applies to the modeled lease. It does not limit what
  someone could pay on a different lease.

The second case is new for estimated rent. PR #931 already applied it to entered rent. A positive estimate needs
twelve rental months. A zero can also follow from annualizing the last lease under [law (e)(3)][law].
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

The [additional cases](../../../../tests/us/p928/rental-bounds.json) use zero premiums and mileage. The
[IRS worksheet][worksheet] counts public assistance. A missing Title III amount on an assisted DC lease can
reach every [sales cell][sales] above the minimum table income, even above the Schedule H income limit.
The payment has no upper bound in the contract. Price the sales deduction and H together. Within the combined
$15 limit assume zero supplement for spending and no uncertain credit. Entered spending fixes the sales amount.

- At $19,900 wages and $255 monthly rent, H is 20% × $3,060 − 3% × $19,900 = $15 before assistance.
  [Federal tax][fed] $383 + payroll $1,522.35 + [DC tax][table] $197 − [childless EITC](p683-dc-schedule-h.md)
  $664 = $1,438.35. Add $363 sales and subtract $15 for **$1,786.35**. With $100 assistance add $493
  and subtract zero for **$1,931.35**. At zero sales rate the spread is exactly $15. Any positive sales
  increase across those rows pushes it over. At $1,000 monthly rent the same $100 payment leaves $1,375
  of H and **$556.35** total. Connecticut keeps the previous $493 × 6.35 / 6 sales amount on re-entry,
  avoiding a change of ($493 − $363) × 6.35 / 6 = $137.5833.
- At $69,900 wages H is zero. $6,554 federal + $5,347.35 payroll + $3,170 DC + $695 or $731 sales gives
  **$15,766.35** or **$15,802.35**. In the last table row an omitted payment cannot change sales.
- At age 70, $28,900 wages plus $1,200 assistance already exceed $30,000, with or without the $1,200
  gross benefit. The $500 taxable portion gives $29,400 AGI. [Senior deductions](p683-dc-schedule-h.md)
  leave $5,250 federally and $5,850 in DC after removing taxable benefits. H on $12,000 rent equals
  min($1,475, $2,400 − $882) − $1,200 = $275. $528 + $2,210.85 + $235 − $275 + $557 = **$3,255.85**.
- With $20,000 joint wages the sole tenant's $1,500 monthly rent gives $3,600 − $600, capped at **$1,475**.
  At $60,000 single wages, annualized Michigan rent gives $2,928 against $3,000, hence zero even with only
  eleven months known. $5,023 federal + $4,590 payroll + $2,527 DC = **$12,140** at zero spending.

## Verification

[Tests](../../../../tests/us/p928/dc-rental.test.ts) and [golden cases](../../../../tests/us/p928/dc-rental.json)
cover these figures, saved links, the filed-return path, the senior lease and owners. Adding answer 1 to a scratch
copy of the launch profiles, with one payer for the couple, leaves the DC publication check with no findings.

The scratch mutation tests cover errors that ignore the answer, treat a building as taxable, drop the
assistance, supplement or payer facts, assume a payer nobody stated, skip the estimated-rent bound or its limits,
apply the answer to owners, miscount assistance in sales, accept invalid payers or mishandle the senior lease.
Comparing every launch household's columns
before and after, only the `single` renter's DC column changed, from blank to a total in 20 homes. Those totals are at
most $12 above the full award's.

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
