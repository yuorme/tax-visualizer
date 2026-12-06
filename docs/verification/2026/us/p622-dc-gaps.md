# District of Columbia credit claims for 2026 (#622 and #643)

The batch-3 probes exercise the refundable D-40 credits through household comparison. The senior worksheets use
filed federal AGI because the shared household contract accepts calendar ages through 64.
[Probes][tests] · [Goldens][goldens] · [Original estimates][prior] · [Senior households, #683][senior]

## Childless EITC

The D-40 childless worksheet, question 1, prints an inclusive January 1 birth date at both ends. For 2026, a
filer turning 25 on January 1, 2027 qualifies. A filer turning 65 that day also qualifies, having been 64
through December 31. The shared January 1 flag advances age only for the lower bound. At $15,000, the phase-in
is $15,000 × 7.65% = $1,147.50, capped at $664, with no phase-out. The same 24-year-old with a later birthday
gets $0. The projected $23,839 phase-out start awaits the final 2026 worksheet.
[D-40 worksheet][d40] · [Federal maximum][irs-cache] · [Final-form check #686][final-forms]

At $21,000 of wages, the filer turning 65 still earns the $664 worksheet credit. The $6,000 enhanced senior
deduction alone covers the $6,000 remaining after DC's $15,000 standard deduction, and also covers the $4,900
remaining after the federal $16,100 standard deduction. With no other income or expenses, payroll tax of
$21,000 × 7.65% less $664 gives $942.50. The working-age calculation added $493 federal and $241 DC tax.
The household now reports a senior-deduction coverage gap and has no rankable total.
[OTR notice][notice] · [Federal standard deduction][irs-cache] · [IRS senior deduction][senior-irs]
· [Federal coverage #672][federal-senior] · [DC coverage #683][senior]

## Schedule N

The claimant identifies the filing adult and enters the count of minor children living apart covered by the
qualifying order, its duration, government collection, current support due and total paid by December 31.
The count is separate from the federal dependent list. The form accepts TINs. The statute requires a resident
aged 18 through 30 and excludes a claimant who otherwise qualifies for the ordinary DC childless or federal EITC.
The model checks the ordinary federal and DC awards before paying Schedule N once. An omitted claim gives $0.
[DC Code §47-1806.04(f)–(g)][n-law] · [Schedule N pp. 1–2][n-form] · [D-40 instructions][d40]

At age 24 with $15,000 wages, one minor child living apart, 183 days under the order and all $2,000 paid,
line 14 looks up D-40 line 4 in the federal one-child column. $15,000 lies on its $4,427 plateau.
The projected DC award is 85% × $4,427 = $3,762.95, rounded to **$3,763**, up from $0. The federal credit is $0.
With two children the $15,000–$15,050 row uses 40% × $15,025 = $6,010. Its 85% award is $5,108.50, or $5,109.
At $34,000, the one-child table gives $4,427 − 15.98% × ($34,025 − $23,890) = $2,807 rounded.
The $2,386 DC credit is available at age 30 and ends at 31. An order of 182 days, private collection or a
$1 shortfall on the $2,000 obligation each yields $0. At age 25 and $22,000 the ordinary DC $664 award bars
Schedule N even when federal EITC is $0. [IRS 2026 EITC parameters][irs] · [2026 OTR notice][notice]

The age-24 regression starts with $40,000 gross wages and a $6,000 traditional 401(k) contribution.
D-40 line 4 is $34,000. Schedule N line 14 uses the $34,000–$34,049 row above, giving 85% × $2,807 =
$2,385.95, rounded to **$2,386**. Gross wages would select the $40,025 midpoint and a $1,849 federal amount,
giving only $1,572. [Schedule N, p. 2][n-form] · [IRS parameters][irs-cache] · [Final-form check #686][final-forms]

The 2025 form prints 183 days on page 1 and a 1.00 multiplier on page 2. For 2026, half of 365 days requires
183 days. The 85% rate follows the statutory cross-reference to subsection (f) and the 2026 OTR with-child
notice. The multiplier remains estimated pending the final 2026 Schedule N. The archived PDF text has font
encoding errors. The printed lines and the readable D-40 instructions support the carry-forward.
[Original Schedule N][n-pdf] · [Statute][n-law] · [OTR notice][notice] · [Day count and multiplier #686][final-forms]

## Schedule ELC

The claimant must claim the child as a dependent. Each child's entries identify the birth month, qualified DC
facility payments by service month, District child-care subsidy and competing claim. A qualified DC facility is
licensed by OSSE or meets the federal-property exception. Schedule ELC defines TIN to include an ITIN.
The taxpayer must retain the provider and child identification records. With no care entries the credit is $0.
Full-year DC residents can receive the credit in excess of their tax. [Statute][elc-law] · [Schedule ELC][elc-form]

Enter net care expenses in each itemized payment's `amountPaid`. For $1,200 of eligible August care and a later
$300 reimbursement by a state social service agency, enter $900. This is below the $1,225 cap, so the refundable
credit is $900. Full reimbursement by the agency gives $0.
Receipt of the District child-care subsidy remains a separate eligibility question. [Schedule ELC, p. 2][elc-form]

Section 47-1806.15(a)(4) and (b)(1) base the credit on the taxpayer's payment to the facility. Schedule ELC
note 3 expressly excludes a later state social-service reimbursement. Neither text establishes that an employer
plan reimbursing the taxpayer disqualifies the original payment. Federal net expenses can therefore understate
the DC base. At $60,000 of wages, a parent paying $5,000 for a three-year-old's eligible August care and
receiving $5,000 from an employer plan has $0 federal net expenses and a possible $1,225 DC credit.
The aggregate employer benefit does not identify the eligible child, facility or service month. When those
payments could change the award, Schedule ELC reports a gap. A child receiving a District subsidy still yields
$0, and independently documented net care reaching the cap still yields $1,225.
[Statute][elc-law] · [Schedule ELC, note 3][elc-form] · [Payment declarations #679][care-inputs]

A saved Pennsylvania Schedule DC claim can also contain $0 net expenses and $5,000 of excluded employer
benefits. With the same $60,000 filer and three-year-old, those saved amounts leave the same possible $1,225
DC award. The comparison reports the employer-benefit gap and excludes the household from ranking.
[Schedule ELC, note 3][elc-form] · [Legacy payment declarations #679][care-inputs]

At $199,300 wages the single $15,000 deduction leaves D-40 line 19 at $184,300. One eligible three-year-old's
$2,000 of qualifying August services gives the lesser of $2,000 and $1,225, or **$1,225**, up from $0.
At $184,301 the credit is $0. The same-return spouses on $114,000 and $100,300 deduct $30,000 together and get
the same $1,225 once. One dollar more eliminates it. OTR distinguishes a separate return ($92,100 ceiling)
from two spouses filing separately on the same return (combined limit). [OTR notice][notice] · [OTR FAQ 20][faq]

A child turning four in October is three on September 30. Two qualified August payments of $450 and $600 give
$1,050. The September $300 falls after the August 31 pre-K cutoff and the unqualified provider's $900 adds zero.
A September fourth birthday gives $0. A child turning three in October can include September services, bringing
the $1,350 total down to $1,225. A second child born in September with $300 of September care brings the
household award to $1,525. Subsidy or another taxpayer's claim disqualifies that child. Legacy payments of
$24.25 twice give $48.50 on that child's line 10 and round to $49. [Schedule ELC lines 1–12][elc-form] · [FAQ][faq]

## Schedule H

At age 64 and $80,000 federal AGI the claimant exceeds $67,600 and gets $0. At 70, subtract 3% × $80,000 =
$2,400 from the $4,000 property bill. The $1,600 excess is capped at **$1,475**. At the senior ceiling of
$92,100 the excess is $4,000 − $2,763 = $1,237. At $92,101 the award is $0. Schedule H uses the selected
filing adult's calendar age. The statute tests whether the claimant was 70 during the tax year.
[DC Code §47-1806.06(a)(2A), (b)(9)][h-law] · [OTR notice][notice]

An older saved claimant age must match a filing adult. A claim naming a worker aged 40 as a 70-year-old
gives an incomplete household at $15,000 of wages. Spouses on opposite sides of 70 must identify the claimant.
The state worksheet covers both spouse orders using filed federal AGI. Full senior household returns depend on
the shared senior input and federal return work. A spouse removed from the filing unit leaves a DC claimant-ID
gap. Other jurisdictions can still complete the comparison. At age 69 with a January 1 birthday, the worksheet
uses calendar age. Confirm the day-before convention for the Schedule H age-70 test before enabling this
household. [DC follow-up #683][senior] · [Shared dependency #672][federal-senior] · [Schedule H statute][h-law]

At $92,100 AGI the missing spouse's identity can still affect eligibility. At $92,101, every claimant exceeds
the income ceiling. For the single owner earning $100,000 with a $3,000 bill, Schedule H is therefore $0 even
with a stale claimant ID. The $85,000 DC taxable row gives $5,626. The $83,900 federal taxable row gives
$5,800 + 22% × ($83,925 − $50,400) = $13,175.50, rounded to $13,176. Adding $7,650 payroll and the property
bill gives **$29,452**. The comparison with a valid claimant gives the same total.
[OTR income limits][notice] · [D-40 tax table](../sources/p4-sa-dc-tax-table.txt) · [Federal brackets][irs-cache]

Worksheet line 3 gives 3% × $80,050 = $2,401.50. Line 4 gives $2,550 − $2,401.50 = $148.50. The cap on line 5
does not bind, and line 6 rounds to **$149**. At $80,049 and $80,051 the excesses are $148.53 and $148.47,
giving $149 and $148. A working-age owner at $52,010 gets $2,750 − 5% × $52,010 = $149.50, rounded to $150.
The senior half-dollar case moves from $148 to $149, the only existing golden amount to change.
[Schedule H worksheet, p. 3][h-form]

For renters, D-40 Schedule H section A, line 2 annualizes the rent under the last agreement when the claimant
rented more than one DC home during the year. At $1,500 for 11 months and one prior DC rental month, use
($16,500 ÷ 11) × 12 = $18,000. Subtract 4% × $50,000 = $2,000 from 20% × $18,000 = $3,600.
The $1,600 excess caps at **$1,475**. With seven months at $1,200 and five prior DC months, the same calculation
gives $2,880 − $2,000 = $880. Ten final months and one prior month establish a break and yield $0.
Entering prior months requires an entered final lease term. The household's full-year residence default cannot
establish how those months split between leases. Both a missing final term and unknown prior tenure retain the gap.
[D-40 instructions, PDF p. 58][d40] · [Schedule H][h-form]

The final lease term belongs to DC's claim. The comparison still has 12 paid months at $1,500, or $18,000.
Michigan therefore gives 60% × (23% × $18,000 − 3.2% × $50,000) = **$1,524**. Using the 11-month final term
for Michigan would give $1,317. Older claims with prior leases require the DC term even when they contain a
shared month count. [MI-1040CR worksheet](../sources/p4-mw-mi-homestead-formula.txt) · [DC Schedule H][h-form]

A full 12-month DC lease at $1,500 also gives $1,475 on $50,000 AGI. If the shared qualifying period is
10 months, Michigan uses $15,000 of rent. Its credit is 60% × (23% × $15,000 − $1,600) = **$1,110**.
DC still uses $18,000, and its yearly tax is lower. Using the shared rent on the DC worksheet would give
20% × $15,000 − $2,000 = **$1,000** and reverse the ranking. With 12 shared months Michigan keeps $1,524.
The explicit DC lease and monthly rent give a credit calculated from entered facts. Omitting the shared term
does not change its evidence. Using the ACS monthly rent adds the housing proxy to the credit's sources.
[MI-1040CR worksheet](../sources/p4-mw-mi-homestead-formula.txt) · [DC Schedule H][h-form]

At $50,000 AGI the contribution is $2,000. For a $500,000 home, the ACS effective rate gives a bill of
$500,000 × (713,609,000 ÷ 113,340,836,600) = $3,148.07, rounded to $3,148. The **$1,148** award uses
the bill's ACS evidence. With default rent and months, 20% × $2,075 × 12 − $2,000 = $2,980, capped at
**$1,475**. The worksheet uses the ACS rent and full-year assumption. With an explicit DC term, only a
defaulted monthly rent contributes housing evidence. The tests check both the worksheet and applied credit.
[DC housing inputs](../../../../tests/us/p4-sa/derived/DC-housing.json) · [DC Schedule H][h-form]

For a taxable private rental with an $800 annual Title III supplement, subtract the supplement after the cap,
giving **$675**. A $1,476 supplement reduces the award to $0. Public or tax-exempt housing yields $0.
A subsidized tenant must establish the property's eligibility, the actual rent and the supplement. A missing
amount on a potentially eligible claim retains the coverage gap. The statute expressly directs subtraction
from the credit for a tenant receiving these supplements. [§47-1806.06(a)(4)][h-law] · [Schedule H][h-form]

## Verification

Eighteen isolated formula mutations failed the production assertions. They changed Schedule N duration,
collection, support paid, duplicate awards and rounding; ELC income, separate-column treatment, birthday,
service month, provider and subsidy; and Schedule H age, ceiling, contribution, lease annualization, prior
months, supplement and taxable-property eligibility. The two existing P8b households and SALT row-edge
expectations keep their original amounts. [Batch-3 probes][tests]

For #643, eleven additional scratch mutations each failed their targeted assertion against the production DC data.
Using gross wages for Schedule N gave $1,572. Rounding Schedule H line 3 early gave $148. Accepting default
final-lease months, including when zero prior months were entered, incorrectly completed the household.
Overriding the worker's age, ignoring claimant identity, advancing the senior birthday or assuming the first
spouse each failed the claimant tests. Using calendar age at the lower EITC limit or advancing the upper age
gave $0 at a qualifying January birthday. Paying the ELC cap for any positive expense gave $1,225 on $900 of
net care. Each mutation ran independently and the clean DC assertions passed. [Batch-3 probes][tests]

The round-one review run caught 15 independent mutations in scratch. Bypassing the federal senior guard
completed the $21,000 household. Copying the DC final term into shared months reduced Michigan rent to $16,500.
Reading shared months as the final lease or returning zero with a missing term failed the DC assertions.
Ignoring the named adult's saved-age conflict, paying zero on conflicting ages, rejecting the stale spouse
during parsing, advancing the Schedule H birthday, and advancing an ordinary 24-year-old's EITC age all failed.
Three employer-benefit mutations dropped the gap, missed an unallocated benefit, or imposed a gap at the cap.
Replacing each of the three final-form issue links with closed #622 also failed. The clean file passed all
63 tests. [Batch-3 probes][tests] · [Final-form check #686][final-forms]

The round-two run caught seven independent scratch mutations. Replacing the full-year DC lease with the
shared rent gave $1,000 and put DC above Michigan. Ignoring legacy employer benefits completed an unresolved
claim. Ignoring a removed spouse, checking the claimant before either definitive exclusion, making the senior
income ceiling exclusive, and adding unused shared rent evidence each failed its targeted assertion. All 68
clean DC tests passed. [Batch-3 probes][tests] · [Employer benefits #679][care-inputs]

At `44adb976` the worksheet returned no input evidence for the defaulted owner bill, shared rent or monthly
rent under an explicit DC lease. All three default-evidence assertions failed on that revision. The household
calculator also tracks numeric reads, so its applied-credit assertions alone did not detect the omission.
[Batch-3 probes][tests]

[tests]: ../../../../tests/us/p414-south-atlantic/batch3.test.ts
[goldens]: ../../../../tests/us/p414-south-atlantic/golden-batch3.json
[prior]: p414-south-atlantic.md#batch-3-known-engine-gaps
[n-law]: ../sources/p4-sa-dc-credit-law.txt
[n-form]: ../sources/p414-dc-schedule-n.txt
[n-pdf]: https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_Schedule_N_021226.pdf
[d40]: ../sources/p4-sa-dc-return.txt
[irs]: https://www.irs.gov/irb/2025-45_IRB#REV-PROC-2025-32
[irs-cache]: ../sources/p4-fed-irs-inflation.txt
[senior]: https://github.com/yuorme/tax-visualizer/issues/683
[federal-senior]: https://github.com/yuorme/tax-visualizer/issues/672
[final-forms]: https://github.com/yuorme/tax-visualizer/issues/686
[care-inputs]: https://github.com/yuorme/tax-visualizer/issues/679
[senior-irs]: ../sources/p6c-ne-r1-irs-residence.txt
[notice]: ../sources/p4-sa-dc-notice.txt
[elc-law]: ../sources/p4-sa-fix-dc-care-dates.txt
[elc-form]: ../sources/p622-dc-schedule-elc.txt
[faq]: ../sources/p622-dc-filing-faq.txt
[h-law]: ../sources/p4-sa-dc-housing-law.txt
[h-form]: ../sources/p414-dc-schedule-h.txt
