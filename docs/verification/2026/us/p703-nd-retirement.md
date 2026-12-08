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
  `data/us/2026/midwest/ND.yaml`, with carried table and credit thresholds tracked under [#434][issue434])
  and credits across all admissible classifications (ordinary, railroad, peace-officer, military). Raise
  the linked `#703` gap only when any admissible classification is incomplete or changes the applied ND
  tax or credits.
  [2026 ND brackets](../sources/p4-mw-nd-estimated.txt) ·
  [ND resident table layout](../sources/p600-nd-resident-table.txt) ·
  [Carried table and credit thresholds][issue434]
- **Marriage penalty credit worksheet (Form ND-1, line 22):** Under the printed instructions (add Form
  1040 lines 4b, 5b, and 6b; subtract ND-1 lines 8 and 15), allocate ND-1 line 15 by SSA gross share and
  line 8's Tier 1 portion by RRB gross share. Under NDCC §57-38-01.28(4)(a) (qualifying income included
  in ND taxable income), exempt Social Security, Tier 1, railroad, military, and licensed peace-officer
  pensions contribute $0. When the printed worksheet and statutory readings produce different credits,
  retain the linked `#703` coverage gap; election selection replays both readings through both passes
  (even without an initial winner) and accepts the result when both readings choose the same elections
  and final applied tax.
  [Marriage worksheet, printed pp. 14–15](../sources/p4-mw-nd-book.txt) ·
  [NDCC §57-38-01.28](../sources/p4-mw-r1-nd-credit-law.txt) ·
  [Open issue][issue703]

## Hand-computed 2026 households

All households are full-year ND renters with zero health premiums, taxable spending, and mileage unless
noted. Federal tax uses the 2026 IRS tax table ($50 midpoint) below $100,000 taxable income and the rate
schedule at or above $100,000; ND tax uses the carried $50 midpoint table below $100,000 and the 2026
rate schedule at or above $100,000 ([#434][issue434]).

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
- **Marriage-credit benefit split and election replay.**
  - Joint age 64, wages $90,000/$50,000, spouse 1 $10,000/$8,000 SSA, spouse 2 $10,000/$2,000 Tier 1:
    lines 8 and 15 are $5,000 each and ND taxable income is $107,800 ($488 tax). Printed worksheet leaves
    $47,000 ($0 credit) while NDCC §57-38-01.28(4)(a) leaves $50,000 ($14 credit) -> `#703` gap fires.
  - Joint age 66 ND owners, wages $85,900/$50,400, spouse 2 $10,000 military pension and $1,000/$850 SSA,
    $40,399 net property tax: preliminary credits of $21/$20 leave $1/$2 payments that both hit the
    $40,400 SALT cap; both replays select `itemized-income-tax` with **$21** final credit, **$1** ND tax,
    and **$61,703.95** yearly tax.
  - Joint age 64, wages $59,058/$48,751, SSA $5,000/$4,250 each, spouse 1 Tier 1 $10,000/$3,502, no
    itemizable expenses: losing itemized hits the marriage gap, while `standard` wins under both readings
    at $75,609 ND taxable income, **$0** ND tax, and **$18,266.39** yearly tax.

## Mutation sweep

Fourteen single-rule mutations in scratch space outside the repository were tested against
`tests/us/p703/north-dakota.test.ts` with passing positive controls before and after: **14/14 caught**.
The mutations dropped `nd-resident-income-v3` from the taxable-benefits guard, reversed SSA/RRB gross
shares, dropped line 9 when SSA is present, skipped the marriage gap when Tier 1 is present, made the
statutory marriage reading inherit printed benefit adjustments, removed printed benefit adjustments,
required an initial winner in election replay, disabled election replay, unconditionally gapped or never
gapped on unclassified pensions, skipped line 15 for enhanced-senior-deduction recipients, rounded
railroad pension and Tier 1 separately on line 8, gated statutory peace-officer exclusions on taxable
benefits, and rounded lines 8 and 15 together.

[issue434]: https://github.com/yuorme/tax-visualizer/issues/434
[issue703]: https://github.com/yuorme/tax-visualizer/issues/703
