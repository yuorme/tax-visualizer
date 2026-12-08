# North Dakota retirement returns, 2026

This note covers 2026 North Dakota resident returns with Social Security (`socialSecurityBenefits`),
Railroad Retirement Tier 1 Social Security equivalent benefits (`railroadEquivalentBenefits`), and
older saved pensions without an ND exclusion classification. Coverage is 2026 only; older tax years
remain outside this change, and the legacy `federal-taxable-income-with-modifications` base continues
to raise a linked coverage gap (`#703`) on taxable benefits.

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
  When a positive pension is unclassified, raise the linked `#703` gap only when remaining ND taxable
  income after known subtractions exceeds the filing status's guaranteed zero-tax band
  (`firstPositiveBracketFrom - ceil(bandWidth / 2)` from `data/us/2026/midwest/ND.yaml`, i.e. $49,550
  single / $82,775 joint). Within the zero-tax band, ND income tax and the marriage penalty credit are
  provably $0 under every possible pension classification.
  [2026 ND brackets](../sources/p4-mw-nd-estimated.txt) ·
  [ND resident table layout](../sources/p600-nd-resident-table.txt)
- **Marriage penalty credit worksheet (Form ND-1, line 22):** Under both the printed instructions
  (add Form 1040 lines 4b, 5b, and 6b; subtract ND-1 lines 8 and 15) and NDCC §57-38-01.28(4)(a)
  (qualifying income included in ND taxable income), Social Security and Railroad Tier 1 equivalent
  benefits contribute $0 to each spouse's qualified income. The existing linked `#703` coverage gap is
  retained for exempt military (line 14) and licensed peace-officer (line 9) pensions whenever the
  printed worksheet and statutory readings produce different applied credits, pending final 2026 ND-1
  forms.
  [Marriage worksheet, printed pp. 14–15](../sources/p4-mw-nd-book.txt) ·
  [NDCC §57-38-01.28](../sources/p4-mw-r1-nd-credit-law.txt) ·
  [Open issue][issue703]

## Hand-computed 2026 households

All households are full-year ND renters with zero health premiums, taxable spending, and mileage.
Federal tax uses the 2026 IRS tax table ($50 midpoint) below $100,000 taxable income and the rate
schedule at or above $100,000; ND tax uses the carried $50 midpoint table below $100,000 and the
2026 rate schedule at or above $100,000.

- **Single Social Security recipient (positive ND tax).** Age 65, $80,000 wages, SSA-1099 gross
  $20,000 / taxable $17,000 / nontaxable $3,000. Federal AGI is $97,000; standard deduction is
  $16,100 + $2,050 = $18,150; Schedule 1-A Part V enhanced deduction is
  $6,000 − 6% × ($97,000 − $75,000) = $4,680; federal taxable income is $74,170. Federal table row
  $74,150–$74,200 (midpoint $74,175) gives round($5,800 + 22% × ($74,175 − $50,400)) = **$11,031**.
  ND-1 line 1b is $74,170, line 15 is $17,000, and line 18 is $57,170. ND table midpoint $57,175
  gives round(($57,175 − $49,575) × 1.95%) = **$148** (versus $480 without line 15). Employee FICA
  is $80,000 × 7.65% = $6,120, for **$17,299** yearly tax. Verified in both household and filed-lines
  paths.
- **Single Social Security recipient where line 15 takes ND tax to $0 (zero-rate bracket).** Age 65,
  $65,000 wages, SSA-1099 gross $20,000 / taxable $17,000 / nontaxable $3,000. Federal AGI is
  $82,000; standard deduction is $18,150; enhanced deduction is $6,000 − 6% × $7,000 = $5,580;
  federal taxable income is $58,270. Federal table midpoint $58,275 gives
  round($5,800 + 22% × $7,875) = **$7,533**. ND-1 line 1b is $58,270 (which would owe $170 without
  line 15); subtracting $17,000 on line 15 leaves $41,270 (below the $49,575 zero-rate bracket), so
  ND tax is **$0**. FICA is $4,972.50, for **$12,505.50** yearly tax.
- **Single Social Security recipient where line 15 floors ND line 18 at $0.** Age 65, $15,000 wages,
  SSA-1099 gross $25,000 / taxable $15,000 / nontaxable $10,000. Federal AGI is $30,000; deductions
  are $18,150 + $6,000 = $24,150; federal taxable income is $5,850 (midpoint $5,875 -> **$588**
  federal tax). ND-1 line 1b is $5,850, line 15 is $15,000, line 18 floors at **$0**, and ND tax is
  **$0**. FICA is $1,147.50, for **$1,735.50** yearly tax.
- **Joint couple with Railroad Tier 1 benefits on one spouse.** Both age 65, wages $90,000 and
  $55,000, spouse 2 RRB-1099 Tier 1 gross $20,000 / taxable $17,000 / nontaxable $3,000. Federal AGI
  is $162,000; standard deduction is $35,500; enhanced deduction is
  2 × ($6,000 − 6% × $12,000) = $10,560; federal taxable income is $115,940. Federal schedule gives
  $11,600 + 22% × ($115,940 − $100,800) = **$14,930.80**. ND-1 line 1b is $115,940, line 8 is
  $17,000, line 15 is $0, and line 18 is $98,940. ND table midpoint $98,925 gives
  round(($98,925 − $82,800) × 1.95%) = $314 tax before credit. On the marriage worksheet, Tier 1
  cancels out (+$17,000 line 6b − $17,000 line 8), so lesser qualified income is $55,000; split is
  $55,000 − $16,100 = $38,900 (single tax $0) and $98,940 − $38,900 = $60,040 (single tax
  round($10,465 × 1.95%) = $204); joint schedule tax on $98,940 is round($16,140 × 1.95%) = $315;
  credit is $315 − $204 = **$111**, leaving **$203** ND tax. FICA is $11,092.50, for **$26,226.30**
  yearly tax. Identical when spouse order is reversed and in the filed-lines path.
- **Combined SSA-1099 + RRB-1099 gross-ratio split and railroad pension.** Both age 65, wages
  $100,000 and $60,000, spouse 1 SSA-1099 gross $10,000 / taxable $1,001 / nontaxable $0, spouse 2
  RRB-1099 gross $10,000 / taxable $0 / nontaxable $0 and $5,000 railroad pension. Federal AGI is
  $166,001; standard is $35,500; enhanced is 2 × ($6,000 − 6% × $16,001) = $10,079.88; federal
  taxable is $120,421.12 -> **$15,916.6464** federal tax. ND-1 line 1b is $120,421. Line 6b ($1,001)
  splits 50/50 by gross benefits ($500.50 each): line 8 is round($5,000 + $500.50) = **$5,501**,
  line 15 is round($500.50) = **$501**, total subtractions $6,002, and line 18 is $114,419. ND
  schedule tax is round(($114,419 − $82,800) × 1.95%) = $617. Marriage credit uses lesser qualified
  income $60,000 (split $43,900 -> $0; remainder $70,519 -> $408), giving $617 − $408 = **$209**
  credit and **$408** ND tax. FICA is $12,240, for **$28,564.6464** yearly tax.
- **Marriage-credit gap with exempt military pension and Social Security.** Joint age 65, wages
  $90,000 and $40,000, spouse 1 SSA-1099 gross $10,000 / taxable $8,500 / nontaxable $1,500, spouse
  2 $30,000 pension ($20,000 military). ND line 18 is $94,720; printed worksheet gives $148 credit
  and NDCC §57-38-01.28(4)(a) gives $13, so the linked `#703` gap fires. When both readings agree
  at the $319 cap or line 14 + line 15 push ND taxable income below $82,875 ($77,920 -> $0 credit),
  no gap fires.

## Mutation sweep

Twelve single-rule mutations in scratch space outside the repository were tested against
`tests/us/p703/north-dakota.test.ts` with passing positive controls before and after: **12/12 caught**.
The mutations dropped the ND base-guard entry, dropped line 15, dropped line 8 Tier 1, replaced the
gross-benefit ratio with raw per-statement taxable amounts, rounded lines 8 and 15 together, rounded
Social Security per spouse before combining, unconditionally gapped or never gapped on unclassified
pensions, shifted the zero-rate ceiling by $1, removed the marriage-worksheet early exit, added Tier 1
to marriage qualified income, and dropped the `#703` marriage-credit dispute gap.

[issue703]: https://github.com/yuorme/tax-visualizer/issues/703
