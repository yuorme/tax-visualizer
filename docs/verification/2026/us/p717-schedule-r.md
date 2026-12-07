# 2026 federal Schedule R benefits

[Issue #717](https://github.com/yuorme/tax-visualizer/issues/717) covers line 13a for age-qualified filers.
The [2026 form, page 2][form] and [line 13a instructions][instructions] include both spouses on a joint return.
The source cache already contains the [form][cached-form], [instructions][cached-instructions],
[tax table][cached-table], [Schedule 1-A][cached-s1a] and [Publication 505 worksheets][cached-p505].

Each filing adult can enter their own Social Security and social-security-equivalent tier 1 railroad benefits.
`gross` is before Medicare premiums and repayments and includes workers' compensation offsets, so SSA-1099/RRB-1099
Box 5 (net benefits after repayments and before Medicare premiums) cannot exceed `gross`. Exclude lump-sum death
benefits and benefits received as guardian for a child. `taxable` is required and holds the filed Form 1040 line 6b
portion allocated to this statement, separate from wages and taxable pensions. `nontaxable` is the Schedule R line 13a
amount (generally Box 5 minus `taxable`, so repayments can reduce it below `gross - taxable`). Omitted statements
retain the existing wage-only assumption. Line 13b is zero in the covered returns.

## Independent return calculations

Each case elects itemized deductions of zero to exercise the credit on a return with tax liability. Each qualifying
senior has an eligible SSN and the full $6,000 [Schedule 1-A][cached-s1a] deduction. Liability limits come from the
[cached 2026 tax table][cached-table]. Line 14 uses AGI before deductions.

| Return | Lines 12, 13a and 17 | Lines 18–20 | Lines 21–22 |
| --- | --- | --- | --- |
| Single, 65, $15,000 wages | $5,000, $500, ($15,000 − $7,500) ÷ 2 = $3,750 | $4,250, $750, $112.50 | $903, $112.50 |
| Joint, 65 + 62, $14,000 | $5,000, $1,000, ($14,000 − $10,000) ÷ 2 = $2,000 | $3,000, $2,000, $300 | $803, $300 |
| Both spouses 65, $14,000 | $7,500, $1,000, $2,000 | $3,000, $4,500, $675 | $201, $201 |
| Both spouses 65, $20,000 | $7,500, $2,000, ($20,000 − $10,000) ÷ 2 = $5,000 | $7,000, $500, $75 | $803, $75 |
| Single, 65, $15,000 wages | $5,000, $1,250, $3,750 | $5,000, $0, stop | $0 credit |

The first filer received $900 gross and repaid $400. The $14,000 joint filers received $120 and $300 in Social
Security plus $80 and $500 in equivalent railroad benefits respectively; the $20,000 joint filers received $1,200 and
$800 in Social Security. All these benefits are nontaxable. For the joint returns, taxable income of $8,000 ($14,000 −
$6,000 or $20,000 − $12,000) or $2,000 ($14,000 − $12,000) puts the 10% tax table midpoint at $8,025 or $2,012.50,
giving whole-dollar limits of $803 and $201. With $1,600 care expenses for one child on the first return, Form 2441
takes $800 of the $903 regular tax, binding Schedule R line 21 at $103.

## When an unknown amount matters

For the single filer with a mortgage deduction of $8,500, taxable income is $500. The $500–$525 tax table row gives
$51 after rounding. The line 19 base before benefits is $1,250. A statement with $910 gross and zero taxable can
reduce line 20 to ($1,250 − $910) × 15% = $51, so every possible line 22 result is $51. At $911 gross (or two unknown
$500 statements totaling $1,000), line 20 can drop to $50.85 (or $37.50), so the engine requests the missing portion.

For positive filed taxable benefits, let `T` be the lowest amount consistent with Form 1040 line 6b. A whole-dollar
entry can represent an amount $0.50 below the filed dollars under the [Form 1040 rounding instructions][rounding].
A cents entry uses the stated amount. The [§86(a)(2) ceiling][section-86] requires Box 5 of at least `T / 0.85`.
If the modeled return can reach `T`, [Publication 505 Worksheet 2-2][cached-p505] and §86(c) also bound Box 5 using
provisional income. The base and adjusted base amounts are $25,000 and $34,000 for single and head-of-household
filers and $32,000 and $44,000 jointly. Gross benefits bound Box 5 from above because repayments only reduce it.

- At $15,600 wages, $24,800 gross and $1,500 taxable, AGI is $17,100 and line 17 leaves $200 after the $5,000
  initial amount. The 85% ceiling alone guarantees at least `$1,499.50 ÷ 0.85 − $1,500`, about $264.12 on
  line 13a. The credit is $0.
- At $15,400 wages and $25,198 gross, provisional income can reach $27,999. Half of the $2,999 above the
  $25,000 base is $1,499.50, which can be filed as $1,500. Inversion requires Box 5 of at least $25,198, so
  `$25,198 − $1,500 = $23,698` on line 13a exceeds the $300 left after line 17. The credit is $0. At $25,197
  gross the modeled maximum is $1,499.25, so the 85% ceiling alone applies and the result has a [#717][issue717] gap.
- For a Texas renter with $17,200 wages, $200 filed taxable and $18,565 medical expenses, AGI is $17,400 and the
  medical deduction is $17,260 after the 7.5% floor. Itemized taxable income is $140 and regular tax is $14.
  With $300 gross, modeled provisional income cannot explain the filed split and the 85% ceiling guarantees about
  $34.71 on line 13a. At most `($50 − $34.71) × 15%`, about $2.29, can offset the $14 itemized tax. A zero
  endpoint would give a $7.50 credit and price itemized at $6.50. The tested itemized bounds are about $11.71 to $14.
  Both exceed the $7 standard cost in the reviewed DC example. The Texas replay confirms the complete $0 standard
  federal return at the election stage, independent of Texas senior comparison coverage under [#696][issue696].

## State coverage

Federal AGI includes the taxable portions, so the shared state-base stage gaps on positive taxable benefits for
income-tax routes that need state treatment. [#724][issue724] tracks those returns and [#703][issue703] tracks
North Dakota. Zero-income-tax bases and the gross-wage bases in Massachusetts, New Jersey and Pennsylvania
retain their prior behavior.

A positive credit whose household-income test counts these benefits requires coverage under [#724][issue724].
DC Schedule H retains [#702][issue702]. For [Oklahoma Form 538-S][ok538], $19,000 of wages and zero EITC
receipts would otherwise yield $40. Lines 4 and 14 count $3,000 of Social Security, bringing income to $22,000
against the $20,000 limit. The engine gaps pending the state rule. At $25,000 wages the existing award is already
$0. [New York IT-214][ny214] uses federal AGI on line 8. For a 64-year-old with $7,000 AGI, $400 monthly rent
gives $1,200 of rent-equivalent tax against a $315 income-based share. The $70 credit still applies when the
benefits are wholly nontaxable.

[form]: https://www.irs.gov/pub/irs-prior/f1040sr--2026.pdf#page=2
[instructions]: https://www.irs.gov/instructions/i1040sr
[cached-form]: ../sources/p672-schedule-r.txt
[cached-instructions]: ../sources/p672-schedule-r-instructions.txt
[cached-table]: ../sources/p672-tax-table.txt
[cached-s1a]: ../sources/p672-schedule-1a.txt
[cached-p505]: ../sources/p717-p505-worksheet-2-2.txt
[section-86]: https://uscode.house.gov/us/usc/119-118/t26/s86/
[rounding]: https://www.irs.gov/instructions/i1040gi
[issue717]: https://github.com/yuorme/tax-visualizer/issues/717
[issue724]: https://github.com/yuorme/tax-visualizer/issues/724
[issue703]: https://github.com/yuorme/tax-visualizer/issues/703
[issue702]: https://github.com/yuorme/tax-visualizer/issues/702
[issue696]: https://github.com/yuorme/tax-visualizer/issues/696
[ok538]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/538-S.pdf#page=3
[ny214]: ../sources/p4-ne-ny-it214-form-2025.txt
