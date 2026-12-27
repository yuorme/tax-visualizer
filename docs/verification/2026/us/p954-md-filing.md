# Maryland 2026 filing income and refund-only returns

[Issue #954](https://github.com/yuorme/tax-visualizer/issues/954) affects 2026, the only Maryland year in the app.
The [cases](../../../../tests/us/p954/filing.test.ts) use [expectations](../../../../tests/us/p954/golden.json).
No golden from main changed. Round 2 corrects one new 2026 Maryland case (10 numeric fields) in
[review.json](../../../../tests/us/p954/review.json). The separate head-of-household refund case is unchanged.

## Filing income

[Tax-General §10-805(a)](../sources/p606-md-filing-requirement.txt#L15-L24) and
[Form 502 Instruction 1](../sources/p612-md-filing.txt#L116-L155) exclude federally included Social Security
and railroad retirement benefits. Start with the current pass's filed federal gross income when supplied.
The household calculation has no above-the-line adjustments, so federal AGI includes all modeled gross income.
Remove the taxable Social Security and equivalent Tier 1 amounts for both recipients and any separately reported
railroad pension. Nontaxable benefits never entered AGI. Ordinary pension, care and two-income subtractions
come after this comparison. Keep federal AGI intact for other worksheets.

For a standalone filed pass with no gross line, AGI after exclusions at or above the floor suffices.
Below the floor, check the receipts available in the wage and retirement model. Take the higher of the
filed wage line and the workers’ federal income wages, add nonrailroad taxable pensions and the reported
Schedule 1 line 8z recovery. Taxable benefits cancel from gross. Round only the combined amount.
If both measures are below the floor the supported receipts cannot change filing. A caller with additional
gross receipts outside these inputs must supply `additionalLines.federalGrossIncome`.

If the two measures straddle the floor, the difference might reflect stale wages or a deduction.
Compare the two settlements with fixed federal lines, including refundable credits and local tax.
An unresolved payer split on the filing-required alternative or a difference over $15 requires the gross
line first ([#696](https://github.com/yuorme/tax-visualizer/issues/696)). When the difference is immaterial
retain the AGI result. For example, with $20,000 wages and $17,000 AGI the state senior credit clears tax.
Under [#1184](p1184.md#eligibility-and-entries-below-the-filing-floor), entered county and city rates
of 0.05% and 0.025% give $10 + $5 on either return. Changing the city rate to 0.03% gives $10 + $6.
Neither needs gross. Add $20,000 × 7.65% payroll to get **$1,545** and **$1,546**. Previously the
first case gave $1,530 and the second stopped for gross because the below-floor pass erased both entries.

For the calculated boundary keep $20,000 wages and age 70. At $8,070 and $8,090 filed AGI subtract
$7,600 as below. The senior credit clears state tax and earned income exceeds the $15,960 poverty limit.
[Allegany](p736-md.md#allegany-18-keys) rounds 3.20% of $470 and $490 to $15 and $16 if filing is
required. Below the floor each calculated levy is zero. Only the second difference requires gross.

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
- The [statewide estimate](p736-md.md#local-refunds-and-the-statewide-estimate) weights the [24 bills](p1181.md),
  giving $292.614844 + $30.749931 = $323.364774.
- Local tax also equals the preliminary payment. Count it once in annual tax. Using the
  [owner worksheet](p736-md.md#senior-filing-boundary), wages × 7.65% + $515 sales + $2,580 property
  + $305.5227 fuel gives $4,788.92 below the floor. At equality add local tax for $5,127.00 in Allegany
  or $5,112.36 statewide. Without benefits sales tax falls to $301, reducing all totals by $214.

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

## Review households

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
With gross omitted, `e77e2b48` reported +$1,453.50. Now both passes request gross income because $17,000
from AGI and $19,000 from wages straddle the floor. At $17,000 wages with no IRA deduction, AGI stays
$19,000 but filing income is $17,000. Both passes still give only **+$1,300.50** payroll.

### Montgomery joint owners with a five-year-old

The spouses are 70 and 40. Wages are $31,849 + $2,000 = $33,849. On
[IRS Worksheet 1, lines 1–19](../sources/p791-irs-915.txt#L277-L314), half of $24,000 plus wages
gives $45,849. The excess over $32,000 is $13,849. Only the first $12,000 gets the 50% rate.
The remaining $1,849 gets 85%. The sum $6,000 + $1,571.65 = **$7,571.65** is below the $20,400 cap.
That leaves $16,428.35 nontaxable and $41,420.65 federal AGI. Round 1 mistakenly used 50% throughout,
giving $6,924.50 taxable. Correcting this input and its dependent amounts moves the golden from
−$4,060.55 to **−$3,903.55**, a +$157 change. The engine accepts the supplied taxable amount in both versions.

Removing taxable benefits leaves $33,849, one dollar below $33,850. Charging all $2,000 care to the lower
earner leaves $0 on Worksheet 13D. Charging it to the higher earner allows $1,200. Both give zero
state and local liability before credits and zero preliminary payment.

- [Federal deductions](p672-seniors.md) leave $41,420.65 − $32,200 − $1,650 − $6,000 = $1,570.65.
  The [tax table](../sources/p4-fed-irs-draft-tables.txt#L1054) gives $156. The
  [Form 2441](p661-federal-care.md) credit of $2,000 × 36% is limited to $156 and absorbs that tax.
  The [refundable child credit](../sources/p4-fed-irs-inflation.txt#L460-L463) reaches $1,700.
  The [joint EIC](../sources/p4-fed-irs-inflation.txt#L486-L490) is
  round($4,427 − ($41,425 − $31,160) × 15.98%) = $2,787. Net federal tax is −$4,487.
- The state EIC is round($2,787 × 45%) = $1,254. The
  [refundable care credit](../sources/p4-sa-fix-md-care-law.txt#L95-L102) is round($156 × 32%) = $50.
  Montgomery adds round($1,254 × 56%) = $702. At **both** endpoints the total is
  $2,589.4485 − $4,487 − $1,254 − $50 − $702 = **−$3,903.55**.

### Same family with $1 more wages and a $1 IRA deduction

Gross is $41,421.65. Worksheet 1 line 7 offsets the extra wage dollar, keeping taxable benefits,
AGI and federal tax fixed. Filing income is now $33,850. Omitting gross previously gave
$2,589.525 − $4,487 − $2,006 = **−$3,903.48**. Both passes now request gross. Supplying it
requires the payer split because the two possible refunds differ by $89.

Form 502 leaves $41,421 − $7,572 − $2,000 − $6,850 − $10,600 = $14,399 before line 14.
Use the [state table](../sources/p4-sa-fix-md-complete-tables.txt#L341-L367). The nonrefundable
EIC clears state tax. The local EIC clears county tax. The refundable EIC is $1,254 less the schedule
tax and the care refund is zero because that tax exceeds $50.

| Line 14 | Taxable | Schedule | State refund | County match | Signed annual USD | Prior excess refund |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| $0 | $14,399 | $630 | $624 | $349 | −$2,870.48 | $1,033 |
| $1,200 | $13,199 | $573 | $681 | $381 | −$2,959.48 | $944 |

The [endpoint helper](../../../../tests/us/p954/review.test.ts) supplies each line 14 to the schedule and
credit stages because the household input has no payer field. The tests independently assert the gap
on the unresolved return. In a second probe with $33,850 wages, no benefits and $13,400 deductions,
the larger subtraction alone would hide the risk. Taxable income ranges from zero to $1,000, changing
the EIC by the [$21 schedule tax](../sources/p4-sa-fix-md-complete-tables.txt#L119).

### Allegany single senior with $1 of pension

At $18,149 wages, both a missing pension kind and an explicit unclassified answer leave the annual total
unknown. Railroad treatment gives **+$1,388.40** payroll alone. Ordinary treatment reaches the filing floor.
The pension exclusion leaves $10,549 taxable, so round($10,549 × 3.20%) adds $338 to give **+$1,726.40**.
Both outcomes and the $338 uncertainty are unchanged.

## Reproduce the review rows

Run from the PR root after `fnm exec --using=26 npm ci`. Both runs use the same probe and corrected
inputs. The probe also runs the original benefit split separately and shows the unchanged above-floor
payer controls for [#669](https://github.com/yuorme/tax-visualizer/issues/669). Those controls use
$33,850 wages without the IRA deduction, $7,572.50 taxable benefits and $41,422.50 AGI.

```sh
set -eu
old=$(mktemp -d)
git archive e77e2b48 src scripts tests/us data package.json tsconfig.json | tar -x -C "$old"
ln -s "$PWD/node_modules" "$old/node_modules"
cp tests/us/p954/review.test.ts tests/us/p954/review.json "$old/tests/us/p954/"
replay_maryland_review() {
  MD_REPLAY=1 fnm exec --using=26 node --import tsx --test \
    --test-name-pattern='MD review replay' tests/us/p954/review.test.ts
}
echo e77e2b48
(cd "$old" && replay_maryland_review)
echo current
replay_maryland_review
fnm exec --using=26 node --import tsx --test --test-isolation=none tests/us/p954/*.test.ts
```

## Acceptance

`fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions MD` returned the same
report before and after the correction. All 30 cases completed, 22 raw comparisons differed and all 30 lacked
worksheets. The preview exited 1 with zero passes, publication withheld and no other blockers.
