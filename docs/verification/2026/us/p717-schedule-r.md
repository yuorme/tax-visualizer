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

When `taxable > 0` and `nontaxable` is omitted, the engine applies statutory lower bounds from IRC §86 and
[Publication 505][cached-p505]: net Box 5 benefits are at least `taxable / 0.85` unconditionally, and when the modeled
return's non-benefit income can produce `taxable` under the §86 provisional-income thresholds ($25,000/$34,000 single
and head of household; $32,000/$44,000 joint), Box 5 also meets the inverted §86 lower bound. For a single 65-year-old
with $15,600 wages, $24,800 gross and $1,500 taxable, line 17 is $4,800 (leaving $200) while the 85% cap guarantees
at least $1,500 × 15 ÷ 85 = $264.71 nontaxable, so the credit is determinately $0. On household elections, a missing
`nontaxable` amount on a losing itemized candidate does not block a complete standard return when replaying both
endpoints yields the same optimal election and score.

## State base and credit interactions

Verified full subtractions for federally taxable Social Security and Tier 1 railroad benefits are applied in:
- **North Dakota**: ND-1 line 15 (Social Security) and line 8 (railroad, combined with railroad pensions before
  rounding). For a single 65-year-old renter with $70,000 wages and $10,200 taxable Social Security, ND-1 line 1b is
  $56,362 and line 15 reduces ND-1 line 18 to $46,162 ($0 state tax; $12,470 yearly tax). Tracked in
  [#703](https://github.com/yuorme/tax-visualizer/issues/703).
- **Indiana**: IT-40 Schedule 2 line 5 (IC 6-3-2-3.7), while keeping Federal AGI for Schedule 3 line 5's $40,000
  additional age-65 exemption test.
- **California**: Schedule CA (540) Part I, Section A, line 6b column B.
- **District of Columbia**: D-40 Schedule I, Calculation B.

Massachusetts, New Jersey and Pennsylvania start from gross wages (fully exempting Social Security and Tier 1
railroad), and the nine no-income-tax states have zero income tax base. All other income-tax states raise a linked
coverage gap ([#717](https://github.com/yuorme/tax-visualizer/issues/717)) when `taxable > 0`.

For state credits counting nontaxable benefits in household income, **Oklahoma Form 538-S** (`ok-sales-tax-relief*`)
includes Social Security and Tier 1 railroad benefits (e.g. $19,000 wages + $3,000 nontaxable SSA = $22,000 > $20,000
cap -> $0 relief, state net tax $311 instead of $271) and gaps only if an omitted `nontaxable` crosses the cap. Other
household-income state credits (DC Schedule H, MI-1040CR/CR-7, NY IT-214, MN M1PR, WI Schedule H, ME/NH/PA/VT/MD/MT/
NM/WA/WY relief credits) raise a linked coverage gap ([#702](https://github.com/yuorme/tax-visualizer/issues/702) for
DC Schedule H; [#717](https://github.com/yuorme/tax-visualizer/issues/717) otherwise) when benefits are present and the
credit would otherwise award a positive amount.

[form]: https://www.irs.gov/pub/irs-prior/f1040sr--2026.pdf#page=2
[instructions]: https://www.irs.gov/instructions/i1040sr
[cached-form]: ../sources/p672-schedule-r.txt
[cached-instructions]: ../sources/p672-schedule-r-instructions.txt
[cached-table]: ../sources/p672-tax-table.txt
[cached-s1a]: ../sources/p672-schedule-1a.txt
[cached-p505]: ../sources/p4-fed-irs-p505-worksheets.txt
