# 2026 federal Schedule R benefits

[Issue #717](https://github.com/yuorme/tax-visualizer/issues/717) covers line 13a for age-qualified filers.
The [2026 form, page 2][form] and [line 13a instructions][instructions] include both spouses on a joint return.
The source cache already contains the [form][cached-form] and [instructions][cached-instructions].

Each filing adult can enter their own Social Security and social-security-equivalent tier 1 railroad benefits.
Enter gross before Medicare and repayments, including workers' compensation offsets. Exclude lump-sum death benefits
and benefits received as guardian for a child. Enter the actual taxable portion allocated to this statement from
Form 1040 line 6b, separate from wages and taxable pensions. Enter the applicable nontaxable portion for line 13a.
Omitted statements retain the existing wage-only assumption. An entered statement can have an unknown line 13a
amount. Repayments can make the gross less taxable difference an upper bound. Line 13b is zero in the covered returns.

## Independent return calculations

Each case elects itemized deductions of zero to exercise the credit on a return with tax liability. Each qualifying
senior has an eligible SSN and the full $6,000 Schedule 1-A deduction. Line 14 uses AGI before deductions.

| Return | Lines 12, 13a and 17 | Lines 18–20 | Lines 21–22 |
| --- | --- | --- | --- |
| Single, 65, $15,000 wages | $5,000, $500, ($15,000 − $7,500) ÷ 2 = $3,750 | $4,250, $750, $112.50 | $903, $112.50 |
| Joint, 65 + 62, $14,000 | $5,000, $1,000, ($14,000 − $10,000) ÷ 2 = $2,000 | $3,000, $2,000, $300 | $803, $300 |
| Both spouses 65, same income | $7,500, $1,000, $2,000 | $3,000, $4,500, $675 | $201, $201 |
| Single, 65, $15,000 wages | $5,000, $1,250, $3,750 | $5,000, $0, stop | $0 credit |

The first filer received $900 gross and repaid $400. The joint filers received $120 and $300 in Social Security,
plus $80 and $500 in equivalent railroad benefits respectively. All these benefits are nontaxable. For the two joint
returns, taxable income of $8,000 or $2,000 puts the 10% tax table midpoint at $8,025 or $2,012.50. The resulting
whole-dollar limits are $803 and $201. In the last case, reducing the benefit by $1 leaves a $0.15 credit. The first
case retains the exact half-dollar amount, following the existing engine convention for fractional credit lines.

## When an unknown amount matters

For the single filer with a mortgage deduction of $8,500, taxable income is $500. The $500–$525 tax table row gives
$51 after rounding. The line 19 base before benefits is $1,250. A statement with $910 gross and zero taxable can
reduce line 20 to ($1,250 − $910) × 15% = $51. Every possible line 22 result is therefore $51. At $911 gross, line 20
could be $50.85, so the engine requests the missing portion. It also returns a determinate zero when the AGI reduction
or known benefits exhaust line 12, or when a care credit exhausts the available liability.

State treatment of these new facts is outside this federal change. North Dakota integration is tracked in
[#703](https://github.com/yuorme/tax-visualizer/issues/703).

[form]: https://www.irs.gov/pub/irs-prior/f1040sr--2026.pdf#page=2
[instructions]: https://www.irs.gov/instructions/i1040sr
[cached-form]: ../sources/p672-schedule-r.txt
[cached-instructions]: ../sources/p672-schedule-r-instructions.txt
