# Northeast dependent-care claim facts, 2026

## New York

For a full-year state resident earning $25,000, $3,000 of unreimbursed care for one three-year-old gives
$3,000 × (55% − $10,000 × 0.00025 percentage points) = **$1,575**. The city allocation is entirely under four.
A full-year city resident receives round($1,575 × 75%) = **$1,181**. A city nonresident receives **$0**.
On separate city computations for joint federal filers, enter the lower-taxable-income spouse's city status.
[Enacted Part A](../sources/p4-ne-fix-ny-budget-2026.txt) ·
[NYC Code §11-1706(e)](../sources/p669-nyc-care-phaseout.txt)

For a part-year city resident, Worksheet 2 first applies up to the city tax after prior credits. It then prorates
the excess by the resident-period income share, rounded to four decimal places. With $100 of city tax and a
50% share, $100 + round(($1,181 − $100) × 0.5) = **$641**. With at least $1,181 of city tax the share is immaterial.
At zero city tax, a 0.000449 share enters as 0.0004 and the $0.4724 refund rounds to **$0**.
[IT-216-I Worksheet 2, lines 8–13](../sources/p4-ne-fix-ny-care-form.txt)

For a released child aged 12 at service, December age 12 gives **$1,388** on $3,000 at $50,000 AGI.
December age 13 gives **$0**. A saved or standalone filer can supply the complete IT-216 count and net expenses,
including qualifying people without bills, plus payments for the filer's own under-four dependents. A saved
declaration of federal nonreceipt still allows the state credit. When all the qualifying people are known under-four
dependents, the city numerator equals the total. A missing numerator can matter when another recipient qualifies.
[State and city calculations](p669-northeast-care.md#new-york)

At joint wages of $24,000 and $1,000, the standalone state stage returns 52.5% × $1,000 = **$525** with the
federal earnings and basis omitted. The two fully specified month elections both give **−$5,796.43** yearly.
The shared federal election comparison still requests the months before reaching the state stage. Resolving that
comparison requires preserving unresolved federal lines while proving which election wins.
[Open production reproducer](https://github.com/yuorme/tax-visualizer/issues/700#issuecomment-7458547957)

## New Jersey

Enter the portion of the federal exclusion taxable under TB-39(R). Salary reductions and benefits taken in lieu
of a pay increase are taxable. The limited cafeteria-plan exception requires a federally excluded benefit under
a qualifying plan, an alternative cash option conditioned on comparable coverage elsewhere, employer funding,
and election of the benefit. The full dependent-care remuneration enters the employee payroll wage base, including
employer contributions that qualify for the income-tax exception.
[TB-39(R), pp. 1–2](../sources/p4-ne-nj-cafeteria.txt) ·
[NJDOL taxable remuneration](../sources/p4-ne-nj-payroll-base.txt)

With $62,000 of wages after a $1,000 federal exclusion, $3,000 of net expenses and one five-year-old,
federal line 11 is 35% × ($3,000 − $1,000) = **$700**. With $2,500 of exemptions, a $500 NJ taxable portion
puts line 42 at $60,000 and Worksheet J pays 40% × $700 = **$280**. A $501 taxable portion puts line 42 at
$60,001 and pays 30% × $700 = **$210**. Disability contributions use $63,000 × 0.19% = **$119.70** in both
cases. For saved nonreceipt the state wage addition still applies and Worksheet J pays **$0**.
[Worksheet J](../sources/p669-nj-worksheet-j.txt) · [Employee rates](../sources/p4-ne-nj-payroll-2026.txt)

On $171,100 and $40,000 of wages, the first worker has exhausted the disability cap. Allocating $250 of $1,000
to that worker gives disability contributions of ($171,100 + $40,750) × 0.19% = **$402.515** before display
rounding. Unemployment uses ($44,800 + $40,750) × 0.3825% = **$327.22875**. If both workers earn $44,500,
either worker alone can take only $300 more below the unemployment cap. Splitting $500 each makes $600 subject.
If both workers have room for the entire benefit, or both have exhausted the cap, allocation cannot change the charge.
[UI and workforce rates](../sources/p4-ne-nj-ui-2026.txt) · [Payroll handbook](../sources/p4-ne-nj-payroll-base.txt)

For a joint partial federal return, a lower earner with $1,001 of annual wages has five student months.
Four months report $1,000, $0, $0 and $0. The fifth can contain $0 or $1. Its $250 deemed allowance
gives a basis of $2,001 or $2,000, respectively. At 35%, both tentative amounts round to $700.
With enough federal liability, the 40% NJ band pays **$280** under either allocation.
[Federal worksheet and earned income](p661-federal-care.md) · [Worksheet J](../sources/p669-nj-worksheet-j.txt)

## Maine

Enter the regular and Star 5 columns of federal Form 2441 line 2(d). For $1,050 allowed federally and $1,500
in each column, the shares are 0.5000. The regular column gives round($525 × 25%) = $131. The Star 5 column
gives round($525 × 50%) = $263. Total **$394**. With $4 of expenses and $2 allowed, $3 regular and $1 Star 5
allocate round($1.50) = $2 and round($0.50) = $1. Both Maine columns round to $1, giving **$2**.
[Child worksheet, lines 1–6](../sources/p669-me-child-worksheet.txt) · [§5218](../sources/p4-ne-fix-me-care-law.txt)

For the separate adult worksheet, enter column C once per qualifying person, including a zero entry for a second
qualifying adult without bills. The entry attests the federal qualifying-person test, incapacity, December age
of at least 21 and qualifying day-care, hospice or respite services. Only enter expenses outside federal line 3.
This permits a state-only claim and a filed federal return with a zero credit. At $50,000 AGI, $1,000 of such
expenses give 25% × (35% × $1,000) = **$88** after rounding. A $5 entry gives round($1.75) × 25% = $0.50,
rounded to **$1**. An explicit empty statement gives **$0**.
[§5218-A](../sources/p4-ne-fix-me-adult-care-law.txt) ·
[Adult worksheet](../sources/p4-ne-r2-me-adult-care-worksheet.txt)

At $75,000, two children with $6,000 of Star 5 expenses give 35% × $6,000 = $2,100 federally and **$1,050**
on the child worksheet. Two qualifying adults with $7,000 outside line 3 give 25% × (35% × $6,000) = **$525**.
Each worksheet refunds **$500**. With enough liability, the other **$550** and **$25** offset tax in Schedule A
order. With $12 of tax left for the adult worksheet, only **$12** of its $25 excess applies.
[Adult worksheet, lines 6–8](../sources/p4-ne-r2-me-adult-care-worksheet.txt) ·
[Maine conformity](../sources/p669-me-code.txt)

## Final-form check, December 6, 2026

New York's 2026 e-file guide identifies a revised IT-216. The Department's current form and instructions still
identify tax year 2025. Maine's 2026 forms index lists Schedule A and the credit worksheets without download links.
The adult credit page links through tax year 2025. The 2026 statutes support the credit rates and refund limits.
The worksheet line sequence and ratio precision carry forward pending the final forms.
[NY e-file guide][ny-guide] · [Current IT-216][ny-form] · [Maine 2026 catalog][me-index] · [Open verification][issue]

New Jersey's current credit guidance still points to the 2025 resident instructions. The Division's May 2026
GIT-6 reproduces the same line 42 bands and Worksheet J sequence. Final annual line numbering remains to be checked.
[NJ Division of Taxation][nj-guidance] · [GIT-6, p. 18][nj-git6] · [Annual forms follow-up][issue]

The new fixtures exercise the production comparison, legacy receipt declarations and standalone federal lines.
All pre-existing golden expectations are preserved. The focused tests rejected 37 isolated mutations of eligibility,
NYC proration, NJ plan funding and payroll caps, federal-line reconstruction, Maine provider rounding, adult expense
caps and refundability. Two more mutations checked the final December-age guard against a missing or impossible
birthday. The tests passed in both restored scratch copies.
[Claim facts and awards][goldens] · [Regression tests][tests]

[issue]: https://github.com/yuorme/tax-visualizer/issues/700
[ny-guide]: https://www.tax.ny.gov/forms/publications/mef/pit/2026/pub93.htm
[ny-form]: https://www.tax.ny.gov/pdf/current_forms/it/it216_fill_in.pdf
[me-index]: https://www11.maine.gov/revenue/tax-return-forms/individual-income-tax-2026
[nj-guidance]: https://www.nj.gov/treasury/taxation/depcarecred.shtml
[nj-git6]: https://www.nj.gov/treasury/taxation/pdf/pubs/tgi-ee/git6.pdf#page=18
[goldens]: ../../../../tests/us/p669-northeast/claim-facts-golden.json
[tests]: ../../../../tests/us/p669-northeast/claim-facts.test.ts
