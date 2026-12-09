# North Dakota retirement returns, 2026

This note covers 2026 North Dakota resident returns with Social Security (`socialSecurityBenefits`),
Railroad Retirement Tier 1 Social Security equivalent benefits (`railroadEquivalentBenefits`), and
older saved pensions without an ND exclusion classification. Coverage is 2026 only via versioned
programs `nd-resident-income-v3` and `nd-marriage-penalty-worksheet-v3`; older tax years and the
archived `federal-taxable-income-with-modifications`, `nd-resident-income-v2`, and
`nd-marriage-penalty-worksheet-v2` formulas preserve their prior behavior.

## Rules and sources

- **Form ND-1, line 8 (U.S. Railroad Retirement Board benefits):** Subtract federally taxable railroad
  retirement benefits from Forms RRB-1099 and RRB-1099-R (both the classified railroad pension portion
  and Tier 1 Social Security equivalent benefits), combined across spouses and rounded to whole dollars.
  [ND-1 instructions, printed p. 12](../sources/p4-mw-nd-book.txt) ·
  [ND-1 whole-dollar reporting](../sources/p600-nd-return-rounding.txt)
- **Form ND-1, line 15 (Social Security benefit exclusion):** Subtract the federally taxable portion of
  Social Security benefits from Form 1040 or 1040-SR, line 6b, combined across spouses and rounded to
  whole dollars. Do not include Tier 1 RRB-1099 benefits on line 15; enter them on line 8. When a return
  receives both SSA-1099 and RRB-1099 Tier 1 benefits, allocate Form 1040 line 6b between ND-1 lines 8
  and 15 by multiplying line 6b by each benefit type's share of combined gross benefits, using exact
  rational arithmetic before rounding each line separately to whole dollars.
  [ND-1 instructions, printed p. 13](../sources/p4-mw-nd-book.txt)
- **Older saved pensions (`annualQualifyingPension` without `ndPensionExclusions`):** Validate any
  supplied `ndPensionExclusions` unconditionally (rejecting exclusions exceeding the taxable pension).
  When a positive pension is unclassified, evaluate the real ND schedule (using the carried $50 table
  band width from `data/us/2026/schedule-parameters/ND.yaml` and published 2026 brackets from
  `data/us/2026/midwest/ND.yaml`, with carried table and credit thresholds tracked under [#737][issue737])
  and credits across all admissible classifications, including corners (ordinary, railroad, peace-officer,
  military) and partial exclusions at marriage-credit award boundaries, via one shared helper
  (`invariantAcrossNdPensionClassifications`). Each classification is scored on its own ND taxable income
  and applied (tax-capped) credits. Raise the linked `#703` gap only when any admissible classification
  is incomplete or changes the applied ND tax or credits; in `selectElection` (v3 only), replay
  `bestElection` across admissible classifications when a losing election hits a pension gap and accept
  when all classifications agree on elections and final applied taxes and credits.
  [2026 ND brackets](../sources/p4-mw-nd-estimated.txt) ·
  [ND resident table layout](../sources/p600-nd-resident-table.txt) ·
  [Carried table and credit thresholds][issue737]
- **Marriage penalty credit worksheet (Form ND-1, line 22):** Under the printed instructions (add Form
  1040 lines 4b, 5b, and 6b; subtract ND-1 lines 8 and 15), when only one benefit type (SSA-only or
  RRB Tier 1-only) is present, each recipient's own taxable benefit cancels with their own subtraction.
  When both SSA-1099 and RRB-1099 Tier 1 are present, allocate ND-1 line 15 by SSA gross share and
  line 8's Tier 1 portion by RRB gross share. Under NDCC §57-38-01.28(4)(a) (qualifying income included
  in ND taxable income), exempt Social Security, Tier 1, railroad, military, and licensed peace-officer
  pensions contribute $0. When the printed worksheet and statutory readings produce different applied
  credits, retain the linked `#703` coverage gap; v3 election selection replays both readings through
  both passes (even without an initial winner) and accepts the result only when both readings choose
  the same elections, score, federal tax, and state taxes and credits. Archived v2 preserves its prior
  election replay requiring an initial winner.
  [Marriage worksheet, printed pp. 14–15](../sources/p4-mw-nd-book.txt) ·
  [NDCC §57-38-01.28](../sources/p4-mw-r1-nd-credit-law.txt) ·
  [Open issue][issue703]

## Hand-computed 2026 households

All households are full-year ND renters with zero health premiums, taxable spending, and mileage unless
noted. Federal tax uses the 2026 IRS tax table ($50 midpoint) below $100,000 taxable income and the rate
schedule at or above $100,000; ND tax uses the carried $50 midpoint table below $100,000 and the 2026
rate schedule at or above $100,000 ([#737][issue737]).

- **Single Social Security recipients with enhanced senior deduction.**
  - Age 65, $80,000 wages, SSA-1099 gross $20,000 / taxable $17,000 / nontaxable $3,000. Federal AGI is
    $97,000; standard deduction is $18,150; enhanced deduction is $4,680; federal taxable income is
    $74,170 (**$11,031** federal tax). ND-1 line 1b is $74,170, line 15 is $17,000, and line 18 is
    $57,170. ND table midpoint $57,175 gives round(($57,175 − $49,575) × 1.95%) = **$148**. FICA is
    $6,120, for **$17,299** yearly tax.
  - Age 67, $100,000 wages, SSA-1099 gross $12,000 / taxable $10,200 / nontaxable $1,800. Federal AGI is
    $110,200; standard deduction is $18,150; enhanced deduction is $6,000 − 6% × ($110,200 − $75,000) =
    $3,888; line 1b is $88,162; line 15 leaves $77,962 (midpoint $77,975 -> **$554** ND tax).
- **Single Social Security recipients at zero ND tax.**
  - Age 65, $65,000 wages, SSA-1099 $20,000/$17,000: line 1b $58,270 less $17,000 leaves $41,270 ->
    **$0** ND tax, **$7,533** federal, **$12,505.50** yearly.
  - Age 65, $15,000 wages, SSA-1099 $25,000/$15,000: line 1b $5,850 less $15,000 floors at **$0** ->
    **$0** ND tax, **$588** federal, **$1,735.50** yearly.
- **Joint couple with Railroad Tier 1 benefits on one spouse.** Both age 65, wages $90,000 and $55,000,
  spouse 2 RRB-1099 Tier 1 $20,000/$17,000. Federal taxable is $115,940 (**$14,930.80** federal tax).
  ND-1 line 8 is $17,000, line 18 is $98,940 ($314 table tax before credit). Lesser qualified income is
  $55,000 under both readings, giving **$111** marriage credit, **$203** ND tax, and **$26,226.30**
  yearly tax.
- **Unequal SSA-1099 + RRB-1099 gross-ratio split and railroad pension.** Both age 65, wages $100,000
  and $60,000, spouse 1 SSA-1099 gross $30,000 / taxable $751.50, spouse 2 RRB-1099 gross $10,000 /
  taxable $250.50 and $5,000 railroad pension. Line 6b ($1,002) splits 75%/25% by gross benefits: line 15
  is round($751.50) = **$752** and line 8 is round($5,000 + $250.50) = **$5,251** (total $6,003). Line
  1b is $120,422; line 18 is $114,419; marriage credit is **$209**, ND tax is **$408**, and yearly tax is
  **$28,564.8928**.
- **Unclassified saved pension evaluated under the real ND table.** Single age 64, $1 unclassified
  pension, SSA $10,000/$8,500:
  - At $65,679 wages, every classification gives $49,579–$49,580 (midpoint $49,575 -> **$0** ND tax,
    **$12,513.44** yearly).
  - At $66,124 wages, every classification gives $50,024–$50,025 (midpoint $50,025 -> **$9** ND tax,
    **$12,655.49** yearly).
  - At $66,099 wages, $50,000 ($9) vs $49,999 ($8) crosses a table row -> linked `#703` gap fires.
  - At $65,649 wages, losing itemized straddles a table row while `standard` wins across every
    classification at **$0** ND tax, **$7,489** federal tax, and **$12,511.15** yearly tax.
- **Unclassified pensions on joint returns (partial exclusions, losing elections, and own-base scoring).**
  - Joint age 64, wages $68,880/$49,373, $4 pension on higher earner: table midpoint $86,075 gives $64
    tax throughout, while rounded worksheet joint/single totals give $63/$62 fully exempt ($1 credit,
    **$63** ND, **$18,942.35** yearly), $64/$63 ordinary ($1 credit, **$63** ND), and $63/$63 at a $3
    partial exclusion ($0 credit, **$64** ND, **$18,943.35** yearly) -> unclassified `$4` pension gaps.
  - Joint age 64, wages $60,000/$30,049, $1 unclassified pension on spouse 1: losing itemized straddles
    two table rows while `standard` wins across every classification at **$0** ND tax, **$0** credit,
    and **$13,337.75** yearly tax.
  - Joint age 64, wages $66,828/$49,373, $1 unclassified pension on lower earner: scored on each
    classification's own base ($84,002 vs $84,001), every classification gives **$1** credit, **$23**
    ND tax, and **$18,499.38** yearly tax in both paths.
  - Joint age 64, wages $65,700/$49,848, $1 unclassified pension on lower earner: every classification
    gives $11 credit capped at $10 table tax (**$10** applied credit, **$0** ND tax, **$18,342.42**
    yearly tax) in both paths.
- **Marriage-credit benefit split and election replay.**
  - Joint age 64, wages $90,000/$50,000, SSA-only ($10,000 gross each, $8,500/$1,700 taxable): each
    recipient's taxable SSA cancels with their own line 15 subtraction, giving $50,000 lesser qualified
    income, **$14** credit on $488 tax, **$474** ND tax, and **$26,568** yearly tax in both paths.
  - Joint age 64, wages $90,000/$50,000, spouse 1 $10,000/$8,000 SSA, spouse 2 $10,000/$2,000 Tier 1:
    lines 8 and 15 are $5,000 each and ND taxable income is $107,800 ($488 tax). Printed worksheet leaves
    $47,000 ($0 credit) while NDCC §57-38-01.28(4)(a) leaves $50,000 ($14 credit) -> `#703` gap fires.
  - Joint age 66 ND owners, wages $85,900/$50,400, spouse 2 $10,000 military pension and $1,000/$850 SSA,
    $40,399 net property tax: preliminary credits of $21/$20 leave $1/$2 payments that both hit the
    $40,400 SALT cap; both replays select `itemized-income-tax` with **$21** final credit, **$1** ND tax,
    and **$61,703.95** yearly tax. Without benefits, v3 resolves to `itemized-income-tax` (**$21** credit,
    **$1** ND tax, **$61,601.95** yearly) while archived v2 preserves main's `#703` gap.
  - Joint age 64, wages $59,058/$48,751, SSA $5,000/$4,250 each, spouse 1 Tier 1 $10,000/$3,502, no
    itemizable expenses: losing itemized hits the marriage gap, while `standard` wins under both readings
    at $75,609 ND taxable income, **$0** ND tax, and **$18,266.39** yearly tax.

## Mutation sweep

Twenty-five single-rule mutations in scratch space outside the repository were tested against
`tests/us/p703/north-dakota.test.ts` with passing positive controls before and after: **25/25 caught**.
Covered mutations include archived v2 credit zeroing, replacing v2 credit with v3, letting v2 use v3
replay or drop its winner guard, dropping military and/or peace-officer classifications, schedule-only
base comparison, skipping election or tax equality in `selectElection`, skipping the worksheet
unclassified branch, skipping partial exclusions, disabling pension election replay, freezing worksheet
taxable income, ignoring the worksheet tax cap, reallocating single-benefit-type SSA or RRB returns,
always zeroing worksheet benefit adjustments, dropping `nd-resident-income-v3` from the benefits guard,
swapping gross shares, dropping lines 9/14/15, rounding line 8 separately, and skipping excess-exclusion
validation.

[issue737]: https://github.com/yuorme/tax-visualizer/issues/737
[issue703]: https://github.com/yuorme/tax-visualizer/issues/703
