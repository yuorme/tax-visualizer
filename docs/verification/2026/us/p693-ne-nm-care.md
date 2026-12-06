# Nebraska and New Mexico care claims, 2026

## Nebraska

Final 2026 Form 1040N line 48 asks for the certificate number. Form 7203 instructs the parent or legal guardian
to claim the amount reserved by DOR. The application may use estimated income. The return applies the actual
income tier and dependent count, limited by the reservation after any appropriation proration.
[1040N page 2][1040n] · [7203 instructions][7203] · [DOR eligibility and reservation FAQ][faq]

At $18,000 of household MAGI, a parent and a claimed five-year-old are below the 2026 two-person poverty
guideline of $15,960 + $5,680 = $21,640. No enrollment or paid care is required on this route.
One child × $2,000 with $2,000 reserved gives a **$2,000 refund**. A $737 reservation gives $737.
An explicit zero records denial or nonclaim. A $2,000 reservation with actual MAGI of $75,001 and one
enrolled child gives $1,000. Eligibility uses age on December 31, including newborns. DOR accepts ITINs and
recognizes foster parents. A sibling relationship alone does not establish guardianship. One confirmed eligible
child in the lower tier can exhaust a $900 reservation even when another child's status is unknown.
[Statute][law] · [Poverty guidelines][poverty] · [DOR FAQ][faq]

For the separate refundable expense credit, final 2026 Form 2441N uses the filed current-year expense basis on
line 6. At $15,000 of AGI, lines 8 and 9 are 50% and 100%. A $0 basis gives $0 and a $3,000 basis gives
$3,000 × 50% × 100% = **$1,500**, irrespective of federal tax liability. At $15,001 the first rate becomes 49%.
At $25,000 with a $5 basis, line 10 rounds $2.25 to $2 before line 11 rounds $2 × 70% to $1.
[2441N lines 6–11][2441n]

## New Mexico

On December 6, 2026 the department's **Income Taxes → Personal Income Tax (PIT)** folder listed the
2025 PIT-RC and instructions alongside the tax-year-neutral PIT-CG and Child Day Care Credit Worksheet.
The latter two forms have a blank tax year. Their signed statements and columns A–G agree with §7-2-18.1.
Verification of the annual 2026 instructions, including the carried $30,160 ceiling and line 11 treatment of
nonmedical plan benefits, remains open in [#693][issue]. [Department forms catalog][catalog]

Enter the complete qualifying days for each child, grouped by net daily fee. A group attests eligible
in-state services by a qualifying provider, under 24 hours per day. Individual providers must be at least
18 and cannot be the claimant's or spouse's dependent. Include only periods when the household provided
over half the cost of maintaining the home, met the gainful employment test (both spouses working, or one
working and the other qualifying as disabled) and received no disqualifying assistance. Reimbursed fees and
nonworking periods are excluded. An empty statement records zero qualifying days, including when a provider,
location or household fails these tests. Federal payments are entered independently. Each statement identifies
a qualifying dependent under 15 on December 31, including the custodial-parent exception. The shared federal
residence flag and service-age test do not decide this state claim.
[PIT-CG][cg] · [Worksheet][worksheet] · [§7-2-18.1 and 3.3.13.9 NMAC][nm-law]

At $25,000 of wages with a 14-year-old, 100 qualifying $8 days give $800 × 40% = **$320 refundable**.
There is no federal credit for this child's care. For 100 days at $7 and 50 days at $10 the worksheet allows
(100 × $7 + 50 × $8) × 40% = $440. Multiple providers or rates share the $480 child cap. Three children at
200 days and $10 each reach $480 apiece, then $1,200 for the return. One day at $6.25 yields $2.50, entered
as $3. For an eight-year-old with $800 also paid for federally qualifying care, federal liability of $86
limits the federal credit. The refundable state balance is $320 − $86 = **$234**. With 43 qualifying
$5 days, $215 × 40% = $86 and the federal offset establishes zero even with household income unconfirmed.
[PIT-RC lines 19–22][rc] · [Worksheet][worksheet]

Line 12 includes gross wages, pensions, nonmedical employee-plan distributions and remaining PIT-RC income
of all household members, including dependent income and child support. Enter zero additional income to
confirm those wages, pensions and benefits are the entire amount. $25,000 + $5,160 is at the carried ceiling.
An additional $1 of excluded care benefits brings line 12 to $30,161 and establishes zero. All rebates using
line 12 receive the same additional income, including the county property rebate in the property-bill calculation.
The federal wage base is unchanged. [PIT-RC lines 4–12][rc] · [2026 confirmation][issue]

## Regression coverage

The new [goldens][goldens] cover Nebraska reservations and filed expense bases and New Mexico caregiver
statements, including income boundaries, rounding, the child and return caps, and the federal offset.
The [production and standalone tests][tests] retain the conditional worksheet fixtures and check material gaps,
the refundable ledger, and eligibility for ranking. No existing golden input or expected value changed.

The isolated mutation sweep tested the reservation, actual-year cap, possible and confirmed guardianship and
enrollment, line 6, the line 8 income step and line 10 rounding. New Mexico mutations changed the state-only
claim entry point, fee grouping, caps, age, support, identified recipients, available days, household income,
standalone federal references and offset equality. Each produced a failing assertion.

The omitted-months federal liability bound and the Kansas standalone match remain in the
[federal follow-up][months] and [standalone follow-up][basis]. Those comments also describe the Nebraska
refundable cases now covered here.

[1040n]: ../sources/p4-mw-ne-return.txt
[7203]: ../sources/p669-ne-7203-instructions.txt
[law]: ../sources/p669-ne-7203-law.txt
[faq]: https://revenue.nebraska.gov/about/frequently-asked-questions/child-care-tax-credit-faqs
[poverty]: ../sources/p607-hhs-poverty.txt
[2441n]: ../sources/p414-ne-2441n.txt
[catalog]: https://www.tax.newmexico.gov/forms-publications/
[cg]: ../sources/p693-nm-caregiver.txt
[worksheet]: ../sources/p693-nm-childcare.txt
[nm-law]: ../sources/p669-nm-day-care-law.txt
[rc]: ../sources/p4-w-nm-rc.txt
[goldens]: ../../../../tests/us/p669-ne-ks-nm/claim-facts-golden.json
[tests]: ../../../../tests/us/p669-ne-ks-nm/care.test.ts
[issue]: https://github.com/yuorme/tax-visualizer/issues/693
[months]: https://github.com/yuorme/tax-visualizer/issues/693#issuecomment-7456420650
[basis]: https://github.com/yuorme/tax-visualizer/issues/693#issuecomment-7456878604
