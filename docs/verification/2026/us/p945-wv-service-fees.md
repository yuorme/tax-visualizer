# West Virginia municipal service fees, 2026

[Issue #945](https://github.com/yuorme/tax-visualizer/issues/945) corrects the only US year in the repository.
The [collector assumption](../sources/p4-sa-local-assumptions.txt) prices a worker in the locality of residence
for 52 chargeable weeks. Its $75,000 wage converts the bill to a percentage for the benchmark only.
The [WV data](../../../../data/us/2026/south-atlantic/WV.yaml) now exposes the assumed weeks alongside
the existing annual amounts. The statewide estimate remains subject to
[#899](https://github.com/yuorme/tax-visualizer/issues/899).

## Worker and week calculation

Use [Census place counts](../sources/p4-sa-census-places.txt), summing county parts once. The weekly
numerator in resident-dollars is

- 3 × (46,117 [Charleston](../sources/p4-sa-wv-charleston-text.txt#L266) +
  2,678 [Madison](../sources/p4-sa-wv-madison.txt#L101) +
  30,293 [Morgantown](../sources/p4-sa-wv-morgantown-agenda.txt#L15))
- plus 5 × 44,815 [Huntington](../sources/p4-sa-wv-huntington.txt#L24)
- plus 2.50 × 28,593 [Parkersburg](../sources/p4-sa-wv-parkersburg-fee.txt#L129)
- plus 2 × 25,680 [Wheeling](../sources/p4-sa-wv-wheeling.txt#L13)
- plus 18,133 [Weirton](../sources/p4-sa-wv-weirton-2026.txt) × (2 × 136 + 5 × 229) ÷ 365.
  The change starts May 17. The two period amounts in the collector already include these day shares.

Multiply by 52 and divide $34,038,018.74520548 by [1,766,147 residents](../sources/p4-sa-census-counties.txt).
The annual amount F is $19.27247207916752. All other residents stay in the denominator. The engine sums
resident-weighted annual city dollars and multiplies by total covered worker-weeks ÷ 52. Carry precision
through the signed total. One and 26 covered weeks give $0.37062446 and $9.63623604. A second full-year
worker adds F. The rule accepts covered weeks after local eligibility has been determined and assumes
uniform timing. The household contract represents full-year residence and work and has no individual week
entry. Each positive gross wage supplies the full year, even when salary reductions exhaust taxable wages.
Zero wages, pensions and benefits alone supply zero. The existing entered city percentage can represent
the actual bill for different coverage. No birthday, dependent, filing election or filed tax line determines
the worker count.

Entered county and city percentages apply separately to gross wages, including explicit zero.
[Schedule A](p414-south-atlantic.md#L381) excludes the occupational charge. On $80,000, county 1% adds
$800 to the $2,776 remittance. With $18,000 interest and $4,224 property, taxable income is $54,200
whether the city line is F, zero or $1,200 at 1.5%.

## Independent launch and editor checks

Use the [launch inputs](../../../../data/us/2026/publication/profiles.yaml),
[IRS brackets](../sources/p4-fed-irs-inflation.txt),
[IT-140 rates](../sources/p4-sa-wv-law.txt), and [regional worksheet sources and assumptions](p736-va-wv.md).
The [new goldens](../../../../tests/us/p945/golden.json) give worker count, deductible income payment
and signed USD for each launch key. The ordinary owner bill B is $176,300 × 604,135,300 ÷ 128,952,517,900.
Fuel per adult G is 12,864.725644287233 × 1.609344 × 0.09 ÷ 3.785411784 × (0.184 + 0.357).

- Joint high owner wages less the $7,471 premium give $442,529. Round $1,950.50 + 4.58% ×
  ($442,529 − $8,000 − $60,000) to $19,104. Federal taxable income is $442,529 − $19,104 − B −
  $36,000 − ($30,000 − 0.005 × $442,529) = $358,811.6894. Federal income tax is $35,932 + 24% ×
  ($358,811.6894 − $211,400) − ($4,400 − 43 × $50) = $69,060.80546. Payroll is 6.2% ×
  ($184,500 + $170,000) + 1.45% × $442,529 + 0.9% × $192,529 = $30,128.4315.
  Add federal, state, payroll, B, $2,377 × 6.59 ÷ 6 sales, 2G and 2F to get **$122,301.08**.
  Renting removes B and interest, increasing federal tax by 24% of their sum.
- Single high AGI $298,328 less $2,000 gives state tax $12,774. Deduct that payment and
  $20,000 − 0.005 × $298,328, plus B and $25,000 interest for owners. Apply 32% above $201,775
  on $41,024 for owners or 35% above $256,225 on $58,448 for renters. Add $16,649.708 payroll,
  $1,441 × 6.59 ÷ 6 sales, G, F and the applicable bill.
- Single EITC has $13,328 wages after premium. The [federal table](p736-va-wv.md) gives −$475
  against pinned −$475.198. The state family credit clears the tax. Owners also receive $293
  HEPTC from B less the $533 contribution. Add 7.65% × $13,328, $375 × 6.59 ÷ 6, G, F and
  the applicable bill. The +$0.198 federal residual counts once.

| Signed annual USD | Owner before → after | Renter before → after |
| --- | ---: | ---: |
| Joint high | 122,378.17 → 122,301.08 | 130,390.45 → 130,313.36 |
| Single high | 85,822.05 → 85,764.24 | 93,585.02 → 93,527.21 |
| Single EITC | 1,759.58 → 1,775.00 | 1,226.62 → 1,242.04 |

For the 58 editor comparisons apply each offered change separately to single $60,000 or joint
$60,000 + $40,000. Rebuild spending, fuel and property with the
[publisher worksheet](../../../../scripts/us/acceptance/worksheet.py).
Reprice the [WV table](../sources/p4-sa-fix-wv-tables.txt) at the $50 midpoint after $2,000 per person.
The couple's $6,000 bill less 4% of $92,529 exceeds the $1,000 HEPTC cap in both bill edits.
Take the larger of federal standard plus eligible gifts or itemized interest, property, larger of sales and
income payment, gifts above 0.5% and medical above 7.5%. Use the
[federal table and credits](../../../../tests/us/p736/states/VA/worksheet.py)
on the resulting taxable income. Add 7.65% payroll before deferrals and the applicable local amounts.
For example, two $10,000 traditional deferrals leave $72,529. The $64,525 WV midpoint gives $2,158.
The federal $40,325 midpoint gives $4,343 − $400 − $4,400 = −$457. Add $7,078.4685 payroll,
$1,132 × 6.59 ÷ 6 sales, 2G and 2F. The renting total changes from $10,581.08 to **$10,593.93**.

## Existing expectations

Only WV city dollars and sums containing them change. The [South Atlantic returns](p414-south-atlantic.md#L381)
keep their federal and state liabilities, remittances and elections. Replace gross × F ÷ 75,000 by
one F on the $101,000 owner and two F on the $104,000 family. Owner score is $11,526 + $3,692 + F.
Add $7,650 payroll, $1,318 sales, $1,873.97752239 property and $184.00219658 fuel to change
$26,269.93 to $26,263.25. Family score is $4,843 + $3,280 + 2F. Add $7,650 and $790.80 to change
$16,590.52 to $16,602.34. All 14 WV bracket and credit probes have one positive wage, including the three
joint cases. Their city assertion changes from the gross conversion to F.

Both [working senior households](p857.md#L135) have one earner. Replace the $100,000 and $55,000
conversions with F. Single renters owe $29,089.76 + $4,607 + $1,105 × 6.59 ÷ 6 + G + F,
changing $35,202.42 to $35,195.99. Joint renters owe $8,592.50 + $1,572 + $1,021 × 6.59 ÷ 6 + 2G + F,
changing $11,832.64 to $11,837.78. Owners add $2,000. Retirees without wages are unchanged.

The [survivor and property checks](p857.md#L199) and [nonenrollment check](p857.md#L262) also
include the old gross conversion. Each affected example has one wage earner. Preserve the federal
and state worksheets, property amounts and credits, replacing only the municipal component with F.

- At $50,000 the federal table gives $3,823 and payroll $3,825. Add $1,445 or $1,043 of state
  tax depending on survivor status, then F. The two totals become $9,112.27 and $8,710.27.
- At $20,000 the eligible senior starts with $1,530 payroll + $212 state + F. A $2,000 bill
  less $200 SCTC-A and $1,000 HEPTC gives $2,561.27. Each extra $10,000 of other receipts reduces
  HEPTC by $400. A $10 net bill at the feasible upper endpoint instead gives $1,771.27. With
  no enrollment the $216 bill gives $1,977.27. The $1,200 bill still receives $400 HEPTC.
- The January birthday leaves $437 state, $1,530 payroll and a $2,000 bill less $1,000 HEPTC.
  Adding F gives $2,986.27 for both bill treatments. With $40,000 wages and $8,000 benefits,
  the minimum net benefit example gives $2,473 + $3,060 + $1,005 + $1,920 + F = $8,477.27.

## Acceptance handoff

Re-export WV using the [pinned oracle](p736.md#reproduce-the-comparison) with US 2.162.1 and Core 3.39.0.
Only 26 digests and 20 state/local remittance splits change. The split preserves the deductible total.
Triage is unchanged. Across all 30 launch keys, combine the pinned federal and payroll lines with
the [regional state reconstruction](p736-va-wv.md), sales, property, fuel and corrected fees. All
30 totals agree within $15. The largest difference is +$3 on the working senior couple in each tenure
from the federal table midpoint. All 58 editor totals agree to four decimals.
The preview below exits 1 with 30 complete returns, zero accepted, four raw credit
mismatches and no other blockers. [#899](https://github.com/yuorme/tax-visualizer/issues/899) owns keyed
worksheet submission and independent credit review before
[#736](https://github.com/yuorme/tax-visualizer/issues/736) activation.

```sh
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions WV
fnm exec --using=26 node --import tsx --test tests/us/p945/service-fees.test.ts
```
