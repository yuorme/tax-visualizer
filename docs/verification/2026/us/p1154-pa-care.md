# Pennsylvania dependent care benefits, 2026

[#1154](https://github.com/yuorme/tax-visualizer/issues/1154) reported that Pennsylvania never taxed "Excluded
employer dependent care benefits". Wages on the page are entered after this exclusion. The sources support two of
the four additions it proposed.

## What each tax counts

| Tax | Counts the benefit | Authority |
| --- | --- | --- |
| State income tax | No | [Act 34 of 2023](../sources/p1154-pa-act34.txt), Fiscal Code §202.3 |
| Act 32 earned income tax and Local Services Tax floors | No | [Local Tax Enabling Act §501](../sources/p1154-pa-local-wages.txt) uses state compensation |
| Philadelphia Wage Tax | Yes | [City guidance](../sources/p1154-philadelphia-fsa.txt) lists employee section 125 and FSA contributions as taxable |
| Employee unemployment tax | Yes | [Employer handbook, p. 9](../sources/p4-ne-fix-pa-uc-wages.txt) and [section 4(x)](../sources/p1154-pa-uc-law.txt) |

The [Gross Compensation guide](../sources/p4-ne-pa-base.txt) cited by the issue predates Act 34 and conflicts with it.
See [published-vs-law.md](../../../published-vs-law.md). Act 34 names no dollar limit. It refers to 26 U.S.C. §129, and
1 Pa.C.S. §1937(a) reads such references with later amendments, so the 2026 federal limit of $7,500 applies.
The city page names FSAs without separating dependent care accounts. Its regulations list no exclusion for them.

## Schedule SP and Philadelphia

[Revenue's eligibility guide](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/tax-forgiveness)
includes employee payments for benefits excluded from PA taxable income. The listed cafeteria benefits are examples.
[Tax Reform Code §§301(o.2) and 304](https://www.legis.state.pa.us/WU01/LI/LI/US/HTM/1971/0/0002..HTM)
use a separate, broad income measure. Clause (v) excludes the subsequent reimbursement of actual expenses.
Clause (vi) covers employer or union payments for specified programs. Neither removes an employee's salary
reduction. The [SP instructions, page 7](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40sp.pdf#page=7)
do not name dependent care. Add the contribution once alongside premiums, including on a joint household's
separate returns. A supplied Form 2441 exclusion controls over a saved claim, including a filed zero.

[Philadelphia](../sources/p961-philadelphia-petition.txt) checks the approved SP. Even partial forgiveness
qualifies for the full reduction to 1.5% on the claimant's city pay. The petition follows the same eligibility
income. A dependent spouse cannot petition. Schedule DC already reduces its expense limit by the exclusion.
The Property Tax/Rent Rebate has its own income calculation.

## Calculation

Let c be the benefit. The Philadelphia share is 1,574,281 / 13,059,432 = 12.054743%. The day-weighted rate is
(3.74 × 181 + 3.735 × 184) / 36,500 = 3.7374795%. The unemployment rate is 0.07% without a wage cap.

- c = $5,000: 5,000 × 12.054743% × 3.7374795% = $22.5272, plus 5,000 × 0.07% = $3.50. The total is **$26.03**.
- c = $7,500: $33.7908 + $5.25 = **$39.04**.

Wages of $100,000 and $65,000 after a $5,000 exclusion give unemployment tax of 170,000 × 0.07% = $119.00 (was
$115.50). The review's replay of the issue household moves from $33,393.70 to $33,419.72. The unrounded
increase is $26.0271776. Rounding the two totals separately explains the cent. Both rates are flat.

For two children the full SP caps are $6,500 + 2 × $9,500 = $25,500 for a head and $13,000 + 2 × $9,500 =
$32,000 for a couple. Each started $250 above the cap costs ten percentage points. The last 10% band ends
$2,250 above the cap. Round PA tax at 3.07% of taxable pay, then round the award separately.

- At $24,000 plus $5,000, income is $29,000. PA tax is $737. City withholding is $130.66. The previous
  $737 award and $29,000 × (1,574,281 / 13,059,432) × (3.7374795% − 1.5%) = $78.22 refund both disappear.
- At $16,000 each plus $7,500, income is $39,500. PA tax is $982. The same calculation on $39,500
  removes $106.54 of city relief as well. The combined corrections are $815.22 and $1,088.54.
- With $5,000 set aside, $20,500 of wages keeps all $629. The next dollar leaves 90%, or $566.
  At $22,750 the $698 tax earns $70 and the petition still refunds $74.85. At $22,751 both awards vanish.
  At $27,750 only the employer reimbursement case can receive relief. At $27,751 neither can.

The [goldens](../../../../tests/us/p1154/golden.json) use the fractions above before cent rounding. The only
previous expectation corrected is this branch's $24,000 petition. No locked main case changed.
These signed annual totals use the review's renters, children aged two and four, $4,000 and $3,000 net care,
and zero premiums, retirement contributions, spending, miles and rent. The employee column isolates the rule
correction before applying the funding check.

| Wages | Exclusion | Reviewed head | Employee funded | Page |
| --- | ---: | ---: | ---: | --- |
| $24,000 | $5,000 | −$9,033.69 | −$8,218.47 | Withheld |
| $16,000 each | $7,500 | −$8,274.69 | −$7,186.15 | Withheld |
| $22,750 | $5,000 | −$8,989.27 | −$8,361.27 | Withheld |
| $22,751 | $5,000 | −$8,989.34 | −$8,216.49 | Withheld |
| $27,751 | $5,000 | −$7,341.36 | −$7,341.36 | Shown |

At $24,000 with zero or blank exclusion the total remains −$10,846.23.

## Assumption and limits

The page does not ask who paid ([#1154](https://github.com/yuorme/tax-visualizer/issues/1154)). Compare two
outcomes for the same wages and federal exclusion. An employee contribution enters SP income and petition pay.
An employer reimbursement of actual expenses enters neither. Net the two spouses' forgiveness and the city
refund together in each case. Withhold the PA total and ranking if the absolute difference exceeds $15.
An entered city rate has no modeled petition. At $18,000 both outcomes give full SP. The extra refund alone
is $14.999263 for $5,561 of contributions and $15.001960 for $5,562. Only the latter withholds.

The separate direct withholding and unemployment charges retain the visible employee assumption pending owner
approval. If the benefit instead qualifies for exemption from both, the direct statewide overstatement is at
most $26.03 at $5,000 or $39.04 at $7,500, before refunds and federal deductions.

An entered effective city rate uses entered wages as the denominator. Copying Philadelphia's statutory rate
without adjustment omits $186.87 at $5,000 or $280.31 at $7,500.
