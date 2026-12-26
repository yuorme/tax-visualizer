# 2026 US visitor totals for #1176 and #1152

## Oregon

A 70-year-old couple rents. Only spouse two has income, a $260,000 private pension.
Zero premiums, miles and taxable spending. OR-40 line 19 is $260,000 less the
$7,820 standard deduction and $5,250 federal subtraction, or $246,930.
Federal taxable income $224,500 costs $35,932 + 24% × $13,100 = $39,076.
Oregon costs round($1,357 + 8.75% × $224,130) = $20,968.
[MET-40 lines 1–6](../sources/p1157-or-met40.txt) and
[MC-40 lines 1–8](../sources/p1157-or-mc40.txt) start with line 19.
Federal and Oregon PERS pensions are exempt only to the extent Oregon taxed them.
Private pension income stays in. The [2026 thresholds and population weights](p1172-or.md)
give $419 × 1,833,379 × (1,670,601 / 1,837,201) / 4,273,586 for Metro and
$704 × 795,391 / 4,273,586 for Multnomah. [Portland](p1203-or.md) adds
$100 × 635,109 / 4,273,586. Eugene has no wages. Neither standard deduction
changes. Total $60,044 + $309.340162 = **$60,353.34**.

The pinned #736 worksheet is historical. Its wage-only shortcut gives the same
answers for the four retirement profiles. Single $20,000 and joint $30,000
pensions are below the Arts thresholds. The single launch profile ($100,000 wages plus
$20,000 pension) and joint profile ($55,000 wages) already owe Arts tax and stay below both
county thresholds. See [launch inputs](../../../../data/us/2026/publication/profiles.yaml).
Use the new pension cases below for households outside that sample.

### Local tax checks

This supersedes the wage-only limits in [#1172](p1172-or.md) and [#1203](p1203-or.md).
For [#1176](https://github.com/yuorme/tax-visualizer/issues/1176), use the existing
ordinary private pension default and disclose that it includes no exempt PERS benefits.
A PERS exception can move [Portland Arts tax](../sources/p1203-or-arts-exemptions.txt)
by $7.43 single or $14.86 joint and can remove both county taxes above the thresholds.
An entered rate, including zero, still replaces just that component on gross wages.
The older request to withhold when possible classifications differ by $15 conflicts
with the [current visitor policy](../../../SCOPE.md#us-launch-scope). This change
does not resolve the separate filed service-month bounds for credit 811.

The [new cases](../../../../tests/us/p1144/golden.json) use the
[OR-40 schedule and deductions](p841.md), [2026 federal brackets](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf)
and the same weighting as above. Round each county tier before weighting.

- At age 70, $24,110 less $4,110 gives exactly $20,000. Federal tax is zero and
  Oregon tax is round($679 + 8.75% × $8,600) − $263 = $1,169. One extra dollar
  leaves both amounts unchanged and crosses Portland’s strict threshold.
- At age 60, $165,000 less $2,910 leaves $162,090. Oregon tax is
  round($10,619 + 9.9% × $37,090) = $14,291. Federal tax is
  $17,966 + 24% × ($148,900 − $105,700) = $28,334. Private income adds
  $341 Metro, $556 Multnomah and $50 Portland before weighting, or $243.94.
  A federal pension with zero prior service keeps the state tax but has no local tax.
- Add $30,000 of federal pension to the joint example. With 60 of 120 prior months
  Oregon removes $15,000. The federal subtraction falls to zero. State taxable
  income $267,180 yields $21,237 + round(9.9% × $17,180) = $22,938.
  Federal tax is $39,076 + 24% × $30,000. The local return deducts the remaining
  $15,000, giving $252,180 and unweighted bills of $472, $783 and $100.
- At age 70 with $300,000, Oregon taxes $295,890 at $10,619 plus 9.9% of
  the excess over $125,000. That rounds to $27,537. The county levies are
  $1,679 and $2,563 + $688. Together with Portland that is $1,267.477815.
  Schedule A deducts this once, reducing $64,131.30 federal tax by 35% of it.
  The $40,000 Social Security in the older county and city cases stays outside
  Oregon income. Both still get the same 35% marginal deduction.
- The $165,000 owner with an $8,000 net bill starts at $157,000 taxable.
  Oregon tax is $13,787. Local bills of $290, $480 and $50 weight to $209.896221.
  [OR-A line 5](../sources/p414-or-a.txt) rounds this to $210. Final Oregon tax on
  $156,790 is $13,766. Final local bills of $288, $477 and $50 weight to $208.557667.
  Federal taxable income $165,000 − $8,000 − $13,787 − $209.896221 gives
  $26,918.744907 federal tax. Add property, state and final local tax for $48,893.30.

The [mixed-income test](../../../../tests/us/p1203/oregon-city.test.ts) reverses the single
launch profile’s wages and pension. At age 66, $20,000 wages less $1,672 premiums
plus $100,000 private pension gives $118,328 AGI. Subtract the Oregon standard
deduction ($2,910 + $1,200 for age) and the [maximum federal subtraction](p736-or.md)
to get $118,328 − $4,110 − $8,750 = $105,468. That exceeds Portland’s $20,000
threshold. Eugene wages of $18,328 fall below both annualized minimums ($31,304
and $32,344), so city tax is Portland alone, $50 × 635,109 / 4,273,586 = **$7.43**.

The earlier mixed-wage cases have $300,000 combined income less $1,672 premiums
and $4,110 standard deduction. On $294,218 Metro is $1,662 and Multnomah is
$2,538 + $663. Joint wages of $325,000 less $7,471 and $7,820 give $309,709.
Adding spouse two’s $100,000 brings the base to $409,709 and the bills to $2,047
and $3,146 + $146. The $33,000 wage case with $20,000 pension stays above the
Arts threshold even with $13,000 property, $12,210 county tax, $7 Eugene or less
and a federal subtraction under $4,000. All three bills now owe Portland.

## New Jersey

Head of household, $90,000 wages, children 19 and 21, full-time students, rent
$1,500 per month, no premiums, taxable spending or miles. [N.J.S.A. 54A:3-1.1](https://law.justia.com/codes/new-jersey/title-54a/section-54a-3-1-1/)
and [Division of Taxation](../sources/p4-ne-nj-exemptions.txt) include payment of
exactly half the tuition and maintenance. Each qualifying dependent adds $1,000.
$90,000 − $1,000 − 2 × $1,500 − 2 × $1,000 − 18% × $18,000 = $80,760.
The [NJ table, column 2/4/5](../sources/p601-nj-tax-table.txt) changes from $1,798 to $1,688.
After $450 renter relief, state tax is $1,238. Federal $6,551, FICA $6,885 and state payroll $568.40 make
**$15,242.40**, down from $15,352.40.

For [#1152](https://github.com/yuorme/tax-visualizer/issues/1152), use the student's
December 31 age, including for January 1 birthdays. The upper limit of 22 is law.
The lower age of 18 estimates the transition from high school to college. The
visitor sees the assumed school, attendance and support conditions. Early entrants,
continued high school, nonqualifying schools and lower parental payments can differ.
No answer is saved. The dependent must be claimed, including an eligible ITIN holder.
A full-time flag alone cannot turn an unclaimed person into a dependent.

The two boundaries (17/18 and 21/22) each give one exemption. The $81,750–$81,800
table row is $1,743, halfway between the two taxes above. Neither student attending
gives the original total. Worksheet H column B adds back $3,240 in all cases.
Federal taxable income $65,850 falls in the $65,850–$65,900 row. $1,770 +
12% × ($65,875 − $17,700) rounds to $7,551 before two $500 credits. FICA is
7.65% of pay. The [NJ wage deductions](../sources/p4-ne-nj-payroll-2026.txt)
are 0.42% × $90,000 plus 0.425% × $44,800, or $378 + $190.40.
