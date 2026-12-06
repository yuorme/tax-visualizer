# 2026 Midwest dependent care worksheets

These full-year resident examples use wages after the federal care exclusion. The production fixtures check both the
applied Wisconsin credits and the resulting refunds. Standalone tests also remove worksheet lines from filed returns.
[Golden households][golden] · [Issue and review reproductions][issue]

## Minnesota

M1CD rounds both the tentative credit and the AGI reduction before subtraction. At $100,000 of federal AGI,
5% × ($100,000 − $65,610) rounds to $1,720. Even two qualifying people could receive only $6,000 × 20% = $1,200.
The missing federal worksheet cannot change the $0 result. At $89,600, the reduction is $1,199.50, rounded to $1,200.
At $89,599, it rounds to $1,199 and a two-person $6,000 basis leaves $1. [§290.067, subds. 1–1b][mn-law]

The licensed-operator election applies to care for the parent's own child under six at year-end. A sole eight-year-old
with no payments gives $0. Paid care for a six-year-old qualifies under the ordinary worksheet. At $50,000 of
wages and $3,000 paid, that credit is $600. Comparable fees and hours remain material for a five-year-old unless the
earnings limit, exclusion or phaseout settles the award. [§290.067, subd. 2c][mn-law] · [Open claim facts][issue]

An affirmative operator claim identifies the enrollee when the only possible child is the parent's newborn. M1CD's
birth-year worksheet adds the parents' earned incomes on step 3. The newborn amount on step 4 can reach $3,000 even
when the other spouse had no wages. Step 5 limits an older child's actual expenses to the lower parent's earnings.
The fixtures include the following independent checks. [Birth-year worksheet, page 4][mn-form]

- At $50,000/$0 the newborn gives $3,000 × 20% = $600. At $601/$409 the basis is $1,010. The 35% award of
  $353.50 rounds to $354. With $2,000 excluded for one qualifying person, the statutory ceiling falls to $1,000.
- At $49,000/$1,000, a newborn and an eight-year-old with $2,500 in paid care give ($3,000 + $1,000) × 20% = $800.
  With $45,000/$5,000 and $1,800 paid for the older child the award is ($3,000 + $1,800) × 20% = $960.
- At $1,000/$0, five student months at $250 give $2,250 × 35% = $787.50, rounded to $788. With the months omitted,
  additional months could raise the credit. At $1,750/$0 even the five-month minimum already reaches the $3,000 cap.
- With two possible newborn enrollees and $50,000 of wages, enrollment can change the award from $600 to $1,200.
  An anonymous payment can also change step 5. Both cases retain the linked claim gap. [Claim facts][issue]

As of December 6, Minnesota lists the October 1 M1CD as a final draft. The birth-year worksheet carries estimated
evidence pending verification against the filed form. [Minnesota draft forms][mn-index] · [Final-form follow-up][issue]

## Wisconsin

For joint wages of $25,000/$8,000, net care of $10,000 for a child and $1,000 for an incapable spouse, federal
excluded benefits of $7,500 exhaust the federal expense ceiling. Wisconsin adds $2,500 back. The $13,500 of state
expenses exceeds the lower earner's $8,000. At $33,000 federal AGI, 41% gives at least $3,280, even before any
deemed earnings. Form 1 has $310 of tax available. Applying $310 leaves a $149 state refund and yearly tax of
−$3,453.50 whether zero, one or four months are entered or the month list is omitted. The missing-month return
leaves the entitlement unspecified. [WI-2441 lines 6–14][wi-form] · [Form 1, page 2][wi-return]

At $7,500/$7,500 with a five-year-old and fully reimbursed care, Form 1 tax before credits is $0. The applied
care and married couple credits must both be $0. The Wisconsin EIC is $177 and yearly tax is −$5,156.50, even
when the care recipient or spouse wage split is omitted. With positive available tax, the missing recipient can
change the credit. The existing Schedule 2 regressions cover $210 versus $285 under opposite wage allocations.
[WI-2441 instructions][wi-instructions] · [Remaining claim facts][issue]

## Iowa

The election covers both spouses. On $40,000/$10,000 of joint wages, Iowa taxable income of $17,800 is below the
$90,000 cutoff. If their only dependent is seven, no payment that year could have occurred at ages three through
five. The elected award is $0 even with $3,000 in ordinary care. A six-year-old could still have qualifying expenses
paid at five. Two possible dependents have a combined maximum of 2 × $1,000 × 25% = $500. The category and timing
of their expenses determine the actual refund. The shared care amounts do not establish those facts.
[§422.12C(2)][ia-law] · [Iowa rule 701—304.31][ia-rule] · [Outstanding expense classification][issue]

[golden]: ../../../../tests/us/p669-midwest/followup-golden.json
[issue]: https://github.com/yuorme/tax-visualizer/issues/692
[mn-law]: https://www.revisor.mn.gov/statutes/cite/290.067
[mn-form]: https://www.revenue.state.mn.us/sites/default/files/2026-10/m1cd-26.pdf#page=4
[mn-index]: https://www.revenue.state.mn.us/mndor-pp/10376?type=html
[wi-form]: https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleWI-2441f.pdf
[wi-return]: https://www.revenue.wi.gov/TaxForms2026/2026-Form1f.pdf#page=2
[wi-instructions]: https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleWI-2441-Inst.pdf
[ia-law]: https://www.legis.iowa.gov/docs/code/2026/422.12C.pdf
[ia-rule]: https://www.legis.iowa.gov/docs/iac/chapter/04-15-2026.701.304.pdf#page=52
