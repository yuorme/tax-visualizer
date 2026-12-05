# District of Columbia credit claims for 2026 (#622)

The batch-3 probes exercise the refundable amounts on the D-40 through the production household calculation.
The age-24 January 1 childless-EITC probe still gives $0 versus $664 at tax age 25. It awaits the shared
birth-date input from #612. [Probes][tests] · [Goldens][goldens] · [Original estimates][prior]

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

The 2025 form prints 183 days on page 1 and a 1.00 multiplier on page 2. For 2026, half of 365 days requires
183 days. The 85% rate follows the statutory cross-reference to subsection (f) and the 2026 OTR with-child
notice. The multiplier remains estimated pending the final 2026 Schedule N. The archived PDF text has font
encoding errors. The printed lines and the readable D-40 instructions support the carry-forward.
[Original Schedule N][n-pdf] · [Statute][n-law] · [OTR notice][notice]

## Schedule ELC

The claimant must claim the child as a dependent. Each child's entries identify the birth month, qualified DC
facility payments by service month, District child-care subsidy and competing claim. A qualified DC facility is
licensed by OSSE or meets the federal-property exception. Schedule ELC defines TIN to include an ITIN.
The taxpayer must retain the provider and child identification records. With no care entries the credit is $0.
Full-year DC residents can receive the credit in excess of their tax. [Statute][elc-law] · [Schedule ELC][elc-form]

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
$92,100 the excess is $4,000 − $2,763 = $1,237. At $92,101 the award is $0. At $80,050, the contribution of
$2,401.50 rounds to $2,402 and a $2,550 bill yields $148. The optional Schedule H claimant age applies only
to this credit. Other federal and state age-dependent calculations retain their existing working-age scope.
[DC Code §47-1806.06(a)(2A), (b)(9)][h-law] · [OTR notice][notice]

For renters, D-40 Schedule H section A, line 2 annualizes the rent under the last agreement when the claimant
rented more than one DC home during the year. At $1,500 for 11 months and one prior DC rental month, use
($16,500 ÷ 11) × 12 = $18,000. Subtract 4% × $50,000 = $2,000 from 20% × $18,000 = $3,600.
The $1,600 excess caps at **$1,475**. With seven months at $1,200 and five prior DC months, the same calculation
gives $2,880 − $2,000 = $880. A known break in full-year tenancy yields $0. Unknown prior tenure retains the gap.
[D-40 instructions, PDF p. 58][d40] · [Schedule H][h-form]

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

[tests]: ../../../../tests/us/p414-south-atlantic/batch3.test.ts
[goldens]: ../../../../tests/us/p414-south-atlantic/golden-batch3.json
[prior]: p414-south-atlantic.md#batch-3-known-engine-gaps
[n-law]: ../sources/p4-sa-dc-credit-law.txt
[n-form]: ../sources/p414-dc-schedule-n.txt
[n-pdf]: https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_Schedule_N_021226.pdf
[d40]: ../sources/p4-sa-dc-return.txt
[irs]: https://www.irs.gov/irb/2025-45_IRB#REV-PROC-2025-32
[notice]: ../sources/p4-sa-dc-notice.txt
[elc-law]: ../sources/p4-sa-fix-dc-care-dates.txt
[elc-form]: ../sources/p622-dc-schedule-elc.txt
[faq]: ../sources/p622-dc-filing-faq.txt
[h-law]: ../sources/p4-sa-dc-housing-law.txt
[h-form]: ../sources/p414-dc-schedule-h.txt
