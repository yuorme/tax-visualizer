# 2026 federal child and dependent care credit

For a head of household with $50,000 of wages, one qualifying child and $3,000 of net expenses,
Form 2441 allows $1,050. Pennsylvania applies its frozen percentage and allows $600. US coverage is 2026 only.

## Qualifying persons and payments

Each `filingUnit.dependentCare.persons` entry identifies one person and attests work-related services,
provider eligibility, dependency or a statutory exception, and identification. An entry may identify an
incapable spouse or a custodial parent's qualifying child claimed by the other parent. The ordinary child test
uses age during care. For a child turning 13, include only expenses incurred before the birthday unless
the child was incapable of self-care. Incapacity is a separate fact from permanent disability for other credits.
A timely ITIN or ATIN qualifies. A child born and deceased during the year can qualify with birth/death evidence.
[2026 instructions, qualifying persons and Part II][instructions] · [IRC §21(b), (e)][law]

Ordinary residence means more than half the year. The shared monthly count distinguishes six and seven months.
An exact day count, custody, temporary absence, birth or death can establish the actual result with
`residenceTestMet`. Birth-year entries assume residence during the child's lifetime unless overridden.
[Exact residence and saved-payment follow-up][facts]

For a person outside the dependent list, the entry attests residence, as for a co-resident incapable spouse.
A newborn with zero payments counts toward the two-person ceiling. With $4,000 for a qualifying 12-year-old
and nothing for that newborn, the $50,000 household gets $1,400. After the birthday the older child's payments
yield zero unless the incapacity test applies. [2026 instructions, lines 2–3][instructions]

## Independent federal calculations

The [2026 Form 2441][form] and its [instructions][instructions] were available as drafts. The applicable percentages
are enacted in §21. Rev. Proc. 2025-32 covers the tax brackets, deduction and refundable child-credit limit used
below. Its inflation list has no §21 schedule or §129 plan limit. [IRC §21(a), (c), (d)][law] · [Rev. Proc.][rp]

| Form line | Inputs and expected result |
| --- | --- |
| 3 | Add $0.24 and $1.26 before rounding. The $2 basis times .35 rounds to $1. |
| 3 | One person, $2,999/$3,000/$3,001 paid gives $2,999/$3,000/$3,000. |
| 3 | Two people, only the first paid, $5,999/$6,000/$6,001 gives $5,999/$6,000/$6,000. |
| 4–6 | At $50,000 joint wages, either spouse earning $1,000 limits line 6 to $1,000 and line 9a to $350. |
| 4–6 | $2,000 gross less $1,000 traditional deferral gives $1,000 earned. A $1,000 pension adds to AGI alone. |
| 4–6 | With zero lower-earner wages and no deemed months, line 6 and the credit are zero. |
| 7–9a | The two line 8 columns supply all 30 inclusive upper bounds and their printed percentages. |
| 9a | $85,000.50 rounds to $85,001. At 29%, $50 × .29 = $14.50, rounded to $15. |
| 11 | The allowed credit is the lesser of line 9c and available regular tax plus AMT. |
| 27–31 | Three persons, $7,000 net paid, $2,000 excluded gives min($7,000, $6,000 − $2,000) × .35 = $1,400. |
| 27–31 | One person, $999 net paid, $2,000 excluded gives min($999, $1,000) × .35 = $349.65, rounded to $350. |
| 27–31 | Benefits of $3,000 for one or $7,500 for two exhaust the respective ceilings. |

For all three filing statuses start at 50% through $15,000. Each additional $2,000 or fraction costs one point
until 35% above $43,000. The second decline starts above $75,000 in $2,000 steps for single and head of household,
and above $150,000 in $4,000 steps jointly. It reaches 20% above $103,000 and $206,000 respectively.
The golden table transcribes the IRS schedule. On $100 of expenses, the dollar entitlement equals the printed
percent. The tests run one dollar below, at and above each upper bound, including low incomes with zero liability.
[Form 2441 instructions, printed page 5][instructions]

Deemed months attest that the spouse was incapable of self-care or met the full-time enrollment rule
(at least five calendar months of the year). Only one spouse can use a given month. At $50,000 joint AGI,
suppose the lower earner made $300 of which $100 fell in a deemed month. With one person the line is
$300 + ($250 − $100) = $450 and $450 × .35 = $157.50 rounds to $158. With two, the line is $700 and
the credit is $245. Actual monthly pay above the minimum stays in earnings at its full value.
With $1,000.50 of annual wages and no deemed months, the lower earner reports $1,001.
[Form 2441 instructions, lines 4–5][instructions]

At $34,000 HOH AGI, the standard deduction of $24,150 leaves $9,850. The midpoint of the $9,850–$9,900 tax row
gives $987.50, rounded to $988. Care of $1,500 × .40 takes $600. A $350 education credit leaves $38 for a
$50 saver credit on a $100 Roth contribution. No liability remains for CTC. Schedule 8812 gives $1,700 ACTC.
With $1,000 of education credit entered, $388 fits after care. With $6,000 of expenses for one person the
tentative credit is $1,200, capped at $988. Refundable credits do not consume this limit.
[Form 2441, line 10 worksheet][instructions] · [Schedule 3][schedule3] · [Rev. Proc. §4][rp]

## State calculations

- **Pennsylvania.** Line 11 must be positive. At $50,000 and $3,000 for one child, federal line 9a is $1,050.
  PA applies its frozen 20% and the $600 chart cap. The same saved expenses still reproduce all prior PA goldens.
  A legacy negative receipt declaration preserves the unclaimed PA award. The expenses still enter Form 2441.
  New claims take receipt from the candidate's federal calculation. [Schedule DC worksheets](p628-pa.md#schedule-dc)
- **Ohio.** Below $20,000 MAGI line 6 uses federal line 9c. From $20,000 to $39,999 it takes 25% of line 11,
  then stops at $40,000. A $600 tentative and $202 allowed federal credit gives $600 or round($50.50) = $51.
  On $500 state liability the low-tier award stops at $500. At $33,000 MAGI the joint worksheet takes 15%
  of $500 − $51 − $40 = $409, rounded to $61. On the $39,000 joint wage return with one child, federal line 9a
  is $3,000 × .38 = $1,140. The $6,800 taxable-income row gives $683. Ohio takes round($683 × .25) = $171.
  [Schedule of Credits worksheet, line 6][oh] · [Ohio credit order][oh-order]
- **District of Columbia.** With $50,000 of wages and a child aged three in September, $600 of qualifying August
  care, $100 of September care and $300 at another facility total $1,000 for federal purposes. Federal line 9a
  is $350. Only the qualified August payment counts toward the $600 Schedule ELC award.
  Legacy Schedule ELC payments do not establish federal work eligibility.
  A positive saved payment requires the shared declaration. An explicit empty list confirms a District-only claim.
  [Schedule ELC lines 1–12](../sources/p622-dc-schedule-elc.txt)

### Review probe across all 51 jurisdictions

The probe uses a head of household with $50,000 of wages, a five-year-old child and $3,000 of eligible care.
Federal line 11 is $3,000 × 35% = $1,050. Pennsylvania pays $600. Ohio is above its $40,000 ceiling and pays $0.
A five-year-old at year end is at least four on the District's September test date, so Schedule ELC pays $0.
The separate DC default would use 32% × $1,050 = $336 before its liability cap. The District total stays incomplete.
[DC credit data](../../../../data/us/2026/south-atlantic/DC.yaml) · [Deferred programs][states-gap]

There are 29 jurisdictions with deferred household care programs. At $50,000, 28 program gaps apply.
New Mexico exceeds its $30,160 PIT-RC modified-gross-income limit. This corrects one coverage status in the
original probe. All 51 omitted and empty claims still match in that household. Illinois, Indiana, Michigan,
Missouri, North Dakota and South Dakota record a verified zero for the ordinary household expense credit.
[Coverage probe](../../../../tests/us/p661/golden.json) · [PIT-RC income limit and section 5][nm]

The extended probe runs each of the following households in all 51 jurisdictions. It checks federal tax,
the issue linked from each care gap, and whether the jurisdiction can be ranked. Unrelated pre-existing gaps
remain visible, including the Mississippi head-of-household marital-status question.

| Entered household facts | Independent state calculation | Coverage result |
| --- | --- | --- |
| $25,000 wages, age 14 in December, 100 days at $8 | NM: 100 × $8 × 40% − $0 federal = $320 | NM care gap |
| $50,000 post-exclusion wages, age 5, $7,500 excluded, $0 net | WI: ($7,500 − $5,000) × 35% = $875 before tax cap | WI care and wage gap |
| $18,000 wages, age 5, two household members, empty claim | NE: $18,000 ≤ $21,640 poverty line, $2,000 potential award | NE parent-credit gap |
| Saved $600 DC August payment, age 2, legacy PA payment of $0 or $600 | Work purpose unknown until declared | Federal gap in all 51 |

**New Mexico.** Apply the existing PIT-RC gross wage measure and year-end age under 15, including on itemized payments.
The daily and per-child limits and subtracting credit actually claimed give the amount in the table.
With $30,161 of income, or a child who has turned 15 by December 31, these examples have no PIT-RC credit.
[PIT-RC sections 1 and 5, carried from the 2025 instructions][nm]

**Wisconsin.** Line 2 includes the reimbursed expenses. Line 4 removes up to $5,000. The excess federal exclusion
can also affect state wages even with an empty person list. California and Massachusetts likewise retain the
$5,000 limit. New Jersey needs plan-funding facts for any positive exclusion because a salary-reduction FSA is taxable.
These states report coverage gaps in the fully reimbursed probe. The same probe also reports Nebraska's separate
parent-credit gap because care was entered for a five-year-old and qualifying enrollment is unresolved.
[WI-2441 lines 2 and 4][wi] · [California §70404][ca] · [Massachusetts TIR 26-4][ma] · [NJ TB-39(R)][nj]

**Nebraska.** Form 7203 tests claimed dependents aged five or younger, household income and either poverty or
enrollment with an eligible provider. The poverty route needs no provider or expense. For ordinary wage households
use federal modified AGI and the filing household size. The 2026 contiguous-state guideline is $15,960 for one,
plus $5,680 per additional person. A family of three reaches $27,320. At higher incomes, an entered enrollment
or care for the child with unconfirmed provider status can qualify through $150,000. Without any entered care,
the ordinary assumption is no qualifying enrollment. Actual payment requires DOR approval and a reservation.
[Nebraska §77-7203][ne] · [DOR application][ne-dor] · [2026 HHS guidelines][poverty]

**Legacy DC payments.** An old Pennsylvania claim cannot attest which District payments qualified for federal
work-related care. Resolve that question in the shared claim. An explicit empty persons list allows the $600 ELC
award in the District-only example. [Saved payment declarations][facts]

At $42,000 of head-of-household wages and $2.40 of eligible expenses, federal line 3 rounds to $2.
Federal line 9a is round($2 × 36%) = $1. Pennsylvania uses round($2 × 21%) = $0.
A qualifying DC August payment for a four-year-old at year end needs the September birthday facts. At age three,
a qualifying September payment can count if the child was still two on September 30. A child with known facts
and zero shared expenses has an ELC award of $0. [Schedule ELC](../sources/p622-dc-schedule-elc.txt)

## Coverage and verification

Net work-related expenses exclude reimbursements. Enter wages after any filed dependent-care exclusion.
Part III payroll calculation needs each employer's benefit and plan limit, forfeitures, carryovers and expenses
incurred. The 2026 statutory ceiling is $7,500 per filing unit and an employer can keep a lower limit.
Prior-year services paid this year require Worksheet A. [Follow-up #667][gap] · [Publication 15-B][fringe]

[Golden cases](../../../../tests/us/p661/golden.json) add federal, PA, Ohio and DC expectations.
Existing golden inputs and expected amounts are preserved. At the original PR head the sweep rejected the 49
mutations selected for that run. The independent review found four additional survivors.
Federal probes covered the rate steps and floors, age, residence, earnings, excluded benefits, rounding and
credit order. The state probes covered federal receipt, the two Ohio federal lines and credit order, and
District itemization. Two added assertions distinguish assigning a deemed month to the higher earner and a
positive federal tax liability accompanied by zero allowed care credit.

Review-round tests rejected 14 isolated mutations, including the three ELC branches, the single-return
deemed-month guard, the Ohio no-claim ledger guard and the legacy DC payment guard. Other mutations removed
deferred credits or deductions, changed the expense trigger or rounded it early, changed Pennsylvania rounding,
or read ELC evidence for an empty claim.

Round two rejected 15 isolated mutations. Restoring the federal expense gate failed all three new state profiles.
Other tests distinguished the New Mexico age date and income ceiling, Wisconsin's exclusion threshold, Nebraska's
independent age, household size, income and enrollment tests, and the legacy Pennsylvania declaration bypass.

[law]: https://uscode.house.gov/us/usc/119-134/t26/s21/
[form]: https://www.irs.gov/pub/irs-dft/f2441--dft.pdf
[instructions]: https://www.irs.gov/pub/irs-dft/i2441--dft.pdf
[rp]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[schedule3]: https://www.irs.gov/pub/irs-dft/f1040s3--dft.pdf
[fringe]: https://www.irs.gov/pub/irs-prior/p15b--2026.pdf
[oh]: ../sources/p4-mw-r1-oh-credit-tables.txt
[oh-order]: ../sources/p4-mw-r1-oh-credits.txt
[nm]: https://realfile.tax.newmexico.gov/2025pit-rc-ins.pdf#page=8
[wi]: https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleWI-2441-Inst.pdf#page=3
[ne]: https://nebraskalegislature.gov/laws/statutes.php?statute=77-7203
[ne-dor]: https://revenue.nebraska.gov/tax-credits/child-care-tax-credit-act/child-care-refundable-tax-credit
[poverty]: https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines
[ca]: https://www.ftb.ca.gov/about-ftb/data-reports-plans/Summary-of-Federal-Income-Tax-Changes/index.html
[ma]: ../sources/p4-ne-ma-conformity-2026.txt
[nj]: https://www.nj.gov/treasury/taxation/pdf/pubs/tb/tb39r.pdf
[facts]: https://github.com/yuorme/tax-visualizer/issues/679
[states-gap]: https://github.com/yuorme/tax-visualizer/issues/669
[gap]: https://github.com/yuorme/tax-visualizer/issues/667
