# Quebec foreign tax credit and the spouse transfer (#213)

## Form order and year coverage

For modelled non-business income, TP-772 line 18 takes the positive part of TP-1 line 401 less line 399.
The form also specifies adjustments for split income, certain lump sums, recent graduates and minimum tax.
Line 59 takes the least of line 18, eligible foreign tax remaining after the federal credit (49), and
line 18 multiplied by the foreign share of income (58). Only the allowed credit goes on Schedule E.

Schedule E Part A deducts line 409 in arriving at line 413. TP-1 then deducts the dividend credit (415) in
arriving at line 430. A spouse may pass a negative line 430 to the other return on line 431. The guides
expressly include line 409 among the credits the filer could instead reduce. The model claims the allowed
credit and transfers the excess when the spouse can use it. Line 432 has a zero floor.

The following extracts were cached with `npm run fetch-source`. Each year's source index records the original URL,
retrieval date and hash. The historical return and guide links are collected in the [line 431 note][returns].

| Year | Schedule E | TP-772 version and evidence |
| --- | --- | --- |
| 2019 | [Part A][e19] | [2019-10][t19]. The non-business amount passes through lines 90–92 to line 409. |
| 2020 | [Part A][e20] | [2020-12][t20]. Line 59 goes directly to line 409. |
| 2021 | [Part A][e21] | [July 2022 filing catalog][v21] identifies the [2020-12 form][t20]. |
| 2022 | [Part A][e22] | [March 2023 filing catalog][v22] identifies the [2020-12 form][t20]. |
| 2023 | [Part A][e23] | [January 2024 filing catalog][v23] identifies the [2020-12 form][t20]. |
| 2024 | [Part A][e24] | [2024-12][t24], lines 18, 49, 58–59. |
| 2025 | [Part A][e25] | [2025-12][t25], lines 18, 49, 58–59. |
| 2026 | Provisional | [2026-10][t26] confirms the limit and directs line 59 to Schedule E line 409. |

As of November 30, 2026, Revenu Québec's [public return catalog][catalog] lists the 2025 package.
The 2026 Schedule E, TP-1 and line 431 sequence therefore follow the latest published return provisionally.
The supported order is common across all eight years and uses existing data. This correction addresses
credit order. The existing withholding and income-share assumptions are retained. In particular, the app's
withholding input can exceed the property-income limit described at TP-772 line 32. The independent new
examples all use withholding of 15% or less and have no employment or worker deduction.

[returns]: 205-qc-line-431.md#rule-confirmation
[e19]: 2019/sources/213-qc-schedule-e.txt
[e20]: 2020/sources/213-qc-schedule-e.txt
[e21]: 2021/sources/213-qc-schedule-e.txt
[e22]: 2022/sources/213-qc-schedule-e.txt
[e23]: 2023/sources/213-qc-schedule-e.txt
[e24]: 2024/sources/213-qc-schedule-e.txt
[e25]: 2025/sources/213-qc-schedule-e.txt
[t19]: 2019/sources/213-qc-tp772.txt
[t20]: 2020/sources/213-qc-tp772.txt
[v21]: 2021/sources/213-qc-tp772-version.txt
[v22]: 2022/sources/213-qc-tp772-version.txt
[v23]: 2023/sources/213-qc-tp772-version.txt
[t24]: 2024/sources/213-qc-tp772.txt
[t25]: 2025/sources/213-qc-tp772.txt
[t26]: 2026/sources/213-qc-tp772.txt
[catalog]: https://www.revenuquebec.ca/en/online-services/forms-and-publications/current-details/tp-1/

## Hand calculations and new goldens

The two annual examples each have one spouse with $40,000 other income and no dividend or foreign credit.
All incomes are in the first bracket in every year. The annual fixture holds 16 cases and 80 expectations.
Each runs in both adult orders. The 2026 computations below use the published BPA and dividend parameters.

**Income-share limit.** The filer receives $14,000 other income, $10,000 eligible dividends and $12,000
foreign dividends. Net income is $39,800 after the 1.38 gross-up. Federal basic tax is
`(39,800 − 16,452) × .14 − 13,800 × .150198`. Its foreign share is $360.5993. Of $1,800 withheld,
$1,439.4007 remains. TP-772 line 18 is `(39,800 − 18,952) × .14 = 2,918.72`. Line 58 is
`2,918.72 × 12,000 / 39,800 = 880.0161` and sets line 409. Applying the dividend credit first would
limit the credit to $393.2020. Both spouses together owe
`2,918.72 − 880.0161 − 1,614.60 + (40,000 − 18,952) × .14 = 3,370.8239` in Quebec income tax.

**Credit that makes line 430 negative.** Replace the filer's other income with $4,000 and eligible
dividends with $20,000. Net income is $43,600. The federal dividend credit exceeds federal tax after BPA,
so all $1,800 remains. Line 18 is $3,450.72. Line 409 is `3,450.72 × 12,000 / 43,600 = 949.7394`.
Line 413 leaves $2,500.9806 toward the $3,229.20 dividend credit. Line 430 is −$728.2194.
Line 431 reduces the spouse's $2,946.72 tax to **$2,218.5006**. In 2019 the same income produces
`(43,600 − 15,269) × .15 = 4,249.65` on line 18, $1,169.6284 on line 409, and a dividend credit of
`27,600 × .1178 = 3,251.28`. The transfer is $171.2584 and the couple owes **$3,538.3916**.

The fixture locks federal FTC, line 409, own dividend credit used, transferable amount and household
Quebec tax. Each expected value comes from these first-bracket calculations with its year's two BPAs,
two first-bracket rates and eligible dividend credit rates. The test also checks the recipient's applied amount.

**Recipient's own credits before line 431.** A separate 2025 golden uses a zero-income donor. The recipient
has $18,000 other income, $4,000 eligible dividends and $12,000 foreign dividends with 15% withheld.
Net income is `18,000 + 4,000 × 1.38 + 12,000 = 35,520`. Line 18 is `(35,520 − 18,571) × .14 = 2,372.86`.
The recipient's own BPA, federal spouse amount and dividend credit exhaust federal basic tax, leaving the
full $1,800 withholding for TP-772. Line 409 is limited to `2,372.86 × 12,000 / 35,520 = 801.6419`.
Line 415 uses `5,520 × .117 = 645.84`. Of the donor's `18,571 × .14 = 2,599.94` available,
the recipient applies `2,372.86 − 801.6419 − 645.84 = 925.3781` on line 431. Quebec tax is zero.
Including federal spouse relief gives `925.3781 + 16,129 × .145 × .835 = 2,878.1968` in spouse savings.
The golden checks these six amounts with either adult as the recipient.

**Boundaries.** Before the foreign credit the second 2026 filer's signed balance is $221.52.
With withholding of $200, $221.52, $222.52 and $400, the potential transfer is respectively $0, $0, $1
and $178.48. A spouse with $19,052 income can use at most $14. An unrelated adult uses zero.
For a filer with $30,000 foreign income, $13,800 grossed-up dividends and a $21,800 deduction,
line 18 caps the credit at $426.72 even though foreign income exceeds net income. At a $24,848
deduction, line 18 is zero. In both cases the full $1,614.60 dividend credit transfers.

## Existing golden audit

Four households per year have lower current tax. The review identified the three couples; a single filer
with both domestic dividends and foreign withholding also gains credit capacity. For example, in 2026
the two filers in scenario 39 gain $1,226.1990 and $511.8837 in provincial credit. Household Quebec
tax falls from $16,252.9326 to $14,514.8500. In single-filer scenario 114 the capacity increase is
`1,502.82 × 3,000 / 99,325 = 45.3910`. Quebec tax falls from $11,368.8230 to $11,323.4320.

| Year | Changed Quebec cases | Changed numeric values |
| --- | ---: | ---: |
| 2019 | 13 | 80 |
| 2020 | 13 | 79 |
| 2021 | 13 | 80 |
| 2022 | 13 | 80 |
| 2023 | 13 | 80 |
| 2024 | 13 | 80 |
| 2025 | 14 | 81 |
| 2026 | 14 | 81 |
| Total | 106 | 641 |

The other 74 cases change only marginal rates. A $100 foreign-income increment can use tax capacity
previously allocated to dividends or an incoming transfer. Adding domestic dividends to a foreign-income
filer also changes the foreign share and how much dividend credit the filer can use. The last two years each include one
foreign-income marginal rate in the separate original other-income fixture.

An independent calculation read the annual YAML and locked inputs, without importing engine code.
For each ordinary return it rebuilt payroll deductions, taxable income, bracket tax, credits and both FTC limits.
It recomputed each adult's provincial tax and applied credits in both orders and checked the snapshots
to four decimals. For combined measures it differenced the two household results, divided by cash income
for average rates, removed all investment income for investment tax, and added $100 to the selected
adult for marginal rates. Every changed numeric value agreed with its predicted movement within one unit
of the fourth decimal when subtracting two separately rounded values. Every movement had a nonzero tax
or counterfactual explanation. All other provinces and original inputs were checked for exact equality.
The recapture's serialization of a Yukon negative zero and a Quebec arithmetic rounding tie were both
diagnosed and the locked baselines preserved.

## Pension election

The Quebec election search also evaluates the two returns for ranges of pension elections. Its TP-772 limit
uses the taxpayer's allocated Schedule B credit before dividends. With transfers enabled it combines both signed
balances after the allowed foreign credits. With transfers disabled it floors each spouse's balance separately.
The search checks adjacent cents where the remaining withholding meets usable tax, including at the limits of the
federal election. The existing exact joint optimum of **$23,000 federally and $15,292.90 provincially** still
yields **$10,123.5734223**. Its derivation is in the [pension audit][pension].

In the existing nanodollar regression the $1 of foreign income has a provincial capacity of $.14 throughout
the $0.60 election. Previously its capacity also varied with the Quebec dividend credit in the numerator.
The remaining gain comes from the federal dividend credit, approximately
`27.6 × .150198 × .60 / (45,028.6 × 45,029.2) = 1.227 × 10⁻⁹` dollars. The prior extra Quebec term
used .117 in place of .150198. The exhaustive 3,721-pair test still selects zero at dollar precision.

[pension]: 20-pension-splitting.md#independent-expectations-and-mutation-replay
