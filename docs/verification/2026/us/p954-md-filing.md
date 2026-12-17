# Maryland 2026 filing income and refund-only returns

[Issue #954](https://github.com/yuorme/tax-visualizer/issues/954) affects 2026, the only Maryland year in the app.
The [cases](../../../../tests/us/p954/filing.test.ts) use [expectations](../../../../tests/us/p954/golden.json).
No existing golden inputs or expectations changed.

## Filing income

[Tax-General §10-805(a)](../sources/p606-md-filing-requirement.txt#L15-L24) and
[Form 502 Instruction 1](../sources/p612-md-filing.txt#L116-L155) exclude federally included Social Security
and railroad retirement benefits. Start with the current pass's filed federal gross income when supplied.
Otherwise use federal AGI, which includes all modeled household income before Maryland subtractions.
Remove the taxable Social Security and equivalent Tier 1 amounts for both recipients and any separately reported
railroad pension. Nontaxable benefits never entered AGI. Ordinary pension, care and two-income subtractions
come after this comparison. Keep federal AGI intact for other worksheets.

Use the [whole-dollar convention](../sources/p612-md-filing.txt#L35-L37) on the remaining income.
Filed AGI of $20,724.24 or $20,724.25 less $2,574.75 gives $18,149.49 or $18,149.50, on opposite sides
of the rounded threshold. Rounding the two operands separately would put both below it.
[Section 10-809](../sources/p606-md-no-liability.txt#L15-L21) removes liability below the floor and preserves refunds.

## Single owner, age 70

Start with the single working senior owner, zero premium, no pension, and $24,000 in Social Security or
equivalent railroad benefits. The [2026 filing floor](../sources/p4-fed-irs-inflation.txt#L578-L598) is
$16,100 + $2,050 = $18,150. The same increment covers a filer aged 64 with a January 1 birthday.
[Publication 915 Worksheet 1](../sources/p791-irs-915.txt) gives ($18,149 + $12,000 − $25,000) / 2 =
$2,574.50 taxable. Federal AGI is $20,723.50, leaving $18,149 for filing. At $18,150 wages the corresponding
amounts are $2,575 and $20,725. Filed tests deliberately put saved wages on the other side of the boundary.

Below the floor, state and local taxes and the preliminary payment are zero. At equality the
[deduction and exemptions](p736-md.md#independent-return-and-sensitivity-checks) leave
$18,150 − $3,400 − $3,200 − $1,000 = $10,550. The [state table](../sources/p4-sa-fix-md-complete-tables.txt#L276)
gives $450, absorbed by the [senior credit](../sources/p4-sa-md-return.txt#L873-L877). Federal income tax is zero
after the standard, age and senior deductions. No childless EIC applies at 70.

- [Allegany](../sources/p4-sa-md-withholding.txt) charges round($10,550 × 3.20%) = $338.
- The [statewide estimate](p736-md.md#local-refunds-and-the-statewide-estimate) multiplies wages by
  2.5636375521% county and 0.2655047270% city, giving $465.300216 + $48.189108 = $513.489324.
- Local tax also equals the preliminary payment. Count it once in annual tax. Using the
  [owner worksheet](p736-md.md#senior-filing-boundary), wages × 7.65% + $515 sales + $2,580 property
  + $305.5227 fuel gives $4,788.92 below the floor. At equality add local tax for $5,127.00 in Allegany
  or $5,302.49 statewide. Without benefits sales tax falls to $301, reducing all totals by $214.

## Other boundaries

- With $17,150 wages and a $1,000 ordinary pension, filing income reaches $18,150.
  [Worksheet 13A](../sources/p856-md-booklet.txt#L85-L106) then excludes $1,000. Taxable income of $9,550
  gives [state tax of $402](../sources/p4-sa-fix-md-complete-tables.txt#L255) before credits and
  round($9,550 × 3.20%) = $306 locally. A railroad pension leaves filing income at $17,150 and both taxes
  at zero. With $18,149 wages, classifying just $1 of pension can switch $338 of county tax on or off.
  An unclassified dollar therefore needs the existing [#696](https://github.com/yuorme/tax-visualizer/issues/696)
  coverage gap even when both pension exclusions are equal.
- Two seniors with $35,499 wages and $24,000 combined benefits have $47,499 provisional income.
  Taxable benefits are $6,000 + 85% × $3,499 = $8,974.15. Removing both shares from $44,473.15 leaves
  $1 below $32,200 + 2 × $1,650.
- With one senior spouse, $16,000 + $16,850 wages and a $1,000 ordinary pension meet the $33,850 floor.
  Subtract the pension, $1,000 care and [Worksheet 13D](../sources/p856-md-booklet.txt#L542-L551)'s $1,200
  to get $30,650. Less $6,850 and three $3,200 exemptions plus $1,000 leaves $13,200 for the
  [$576 state table entry](../sources/p4-sa-fix-md-complete-tables.txt#L342).
- The head of household with one child has $22,000 wages and ($22,000 + $7,300 − $25,000) / 2 =
  $2,150 taxable benefits. Filing income is below $24,150. At the $24,175 federal table midpoint the
  [one-child EIC](../sources/p4-fed-irs-inflation.txt#L486-L497) is round($4,427 − $285 ×
  [15.98%](../sources/p4-fed-usc-32.txt#L47)) = $4,381. With no state tax the
  [refundable credit](../sources/p4-sa-md-return.txt#L1243-L1262) is round($4,381 × 45%) = $1,971.
  The [Montgomery FY27 match](../sources/p612-montgomery-budget.txt) gives round($1,971 × 56%) = $1,104.
  Neither refund creates a preliminary payment.

The existing county assumptions, FY27 match and carried table estimates remain subject to
[#908](https://github.com/yuorme/tax-visualizer/issues/908) and [#736](https://github.com/yuorme/tax-visualizer/issues/736).

## Round 1 review households

The [review cases](../../../../tests/us/p954/review.test.ts) use
[independent totals](../../../../tests/us/p954/review.json) with no spending, property tax or miles.
All amounts below are signed annual USD. Payroll is 7.65% of wages.

### Allegany single senior with a deductible IRA contribution

Age 70, $19,000 wages and $24,000 Social Security. After a $2,000 IRA deduction,
[Publication 915 Worksheet 1](../sources/p791-irs-915.txt) gives ($17,000 + $12,000 − $25,000) / 2 =
$2,000 taxable benefits. Gross income is $21,000 and AGI is $19,000. Instruction 1(a–b) leaves
$21,000 − $2,000 = $19,000 for filing, above $18,150. Both federal and net state income tax are zero.
Maryland taxable income is $19,000 − $2,000 − $3,400 − $4,200 = $9,400. The senior credit absorbs the
[$395 schedule tax](../sources/p4-sa-fix-md-complete-tables.txt#L252). Allegany charges
round($9,400 × 3.20%) = $301. The corrected total is $1,453.50 payroll + $301 = **+$1,754.50**.
Previously the calculation stopped at +$1,453.50. At $17,000 wages with no IRA deduction, AGI stays
$19,000 but filing income is $17,000. Both passes still give only **+$1,300.50** payroll.

### Montgomery joint owners with a five-year-old

The spouses are 70 and 40. Wages are $31,849 + $2,000 = $33,849. With $24,000 Social Security, provisional
income is $45,849. Taxable benefits are $6,000 + 85% × $1,849 = $6,924.50. Federal AGI is $40,773.50.
Removing taxable benefits puts filing income $1 below $33,850. Charging all $2,000 care to the lower
earner leaves $0 on Worksheet 13D. Charging it to the higher earner allows $1,200. Both give zero
state and local liability before credits and zero preliminary payment. The base keeps the upper endpoint
for line 14. Neither refundable credit depends on that choice.

- [Federal deductions](p672-seniors.md) leave $40,773.50 − $32,200 − $1,650 − $6,000 = $923.50.
  The [tax table](../sources/p4-fed-irs-draft-tables.txt#L1007) gives $91. The
  [Form 2441](p661-federal-care.md) credit of $2,000 × 37% is limited to $91 and absorbs that tax.
  The [refundable child credit](../sources/p4-fed-irs-inflation.txt#L460-L463) reaches $1,700.
  The [joint EIC](../sources/p4-fed-irs-inflation.txt#L486-L490) is
  round($4,427 − ($40,775 − $31,160) × 15.98%) = $2,891. Net federal tax is −$4,591.
- The state EIC is round($2,891 × 45%) = $1,301. The
  [refundable care credit](../sources/p4-sa-fix-md-care-law.txt#L95-L102) is round($91 × 32%) = $29.
  Montgomery adds round($1,301 × 56%) = $729. The previously withheld total is
  $2,589.4485 − $4,591 − $1,301 − $29 − $729 = **−$4,060.55**.
- Adding $1 of filed gross while holding AGI fixed reaches the floor. Taxable income then ranges from
  $13,199 to $14,399. The [state table](../sources/p4-sa-fix-md-complete-tables.txt#L341-L366) gives
  $573 to $630 before credits. This changes the refundable EIC, so the payer question still matters.

### Allegany single senior with $1 of pension

At $18,149 wages, both a missing pension kind and an explicit unclassified answer leave the annual total
unknown. Railroad treatment gives **+$1,388.40** payroll alone. Ordinary treatment reaches the filing floor.
The pension exclusion leaves $10,549 taxable, so round($10,549 × 3.20%) adds $338 to give **+$1,726.40**.
Both outcomes and the $338 uncertainty are unchanged.

## Acceptance

`fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions MD` returned the same
report before and after the correction. All 30 cases completed, 22 raw comparisons differed and all 30 lacked
worksheets. The preview exited 1 with zero passes, publication withheld and no other blockers.
