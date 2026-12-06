# DC and Maryland dependent care, 2026

At $50,000 of wages, a head of household with one five-year-old and $3,000 of work-related care gets $336 on
DC D-40 line 21. Maryland allows a $3,000 subtraction and a $302 credit. These replace two incomplete results
in the 51-jurisdiction probe. The US data loader currently publishes 2026 only. [Batch issue][batch]

## Which federal amount reaches each return

| Return | Starting amount | State limitation |
| --- | --- | --- |
| DC D-40 line 21 | Form 2441 line 9c, before federal liability | 32%, limited to combined District tax |
| MD Form 502 line 9 | Form 2441 line 6, after expense and earnings limits | Subtract from federal AGI |
| MD Form 502CR Part B | Form 2441 line 11, the federal credit claimed | FAGI chart, then remaining state liability |
| MD Worksheet 21B | Part B line 4 | Refund its excess over state tax before credits, subject to a separate FAGI ceiling |

Both states use the §21 qualifying person. The shared claim identifies age during care, incapacity, work purpose,
eligible provider, residence and identification. It accepts a timely ITIN and the residence rule for a newborn.
One qualifying person has a $3,000 expense ceiling, two or more have $6,000. Lower-spouse earnings or deemed
earnings can further limit line 6. [IRC §21][sec21] · [2026 Form 2441 instructions][irs] · [Federal cases][federal]

Wages and payments are entered after the filed §129 exclusion. Federal Part III also reduces the expense ceiling by
the excluded benefits. A $7,500 exclusion can exhaust the ceiling even for two people. DC incorporates federal gross
income with specified adjustments. Maryland starts at FAGI, and §10-716(g) preserves the exclusion and subtraction.
Neither makes a wage addition for the higher 2026 exclusion. Recovering a filed exclusion from raw plan benefits and
prior-year expenses remains federal work. [IRC §129][sec129] · [DC gross income][dcgross]
· [MD conformity][mdconform] · [MD statute][mdlaw] · [Federal Part III follow-up][benefits]

## District of Columbia

D-40 line 21 uses the federal tentative amount even when federal liability is zero. Calculation J filers may divide
the award between spouses in any proportion. The engine uses the first spouse's available tax, then the second's.
The total equals the lesser of the rounded award and combined tax. The separate Schedule ELC keeps its facility,
month, age and subsidy tests. [DC statute §47-1806.04(c)][dclaw] · [D-40 instructions, printed page 21][dcform]
· [ELC payment facts][facts]

- **$50,000 head of household.** Line 9c is $3,000 × .35 = $1,050. DC line 21 is $1,050 × .32 = $336.
  With $2,000 excluded and $3,000 still paid out of pocket, line 6 is min($3,000, $3,000 − $2,000) = $1,000.
  Line 9c falls to $350 and DC allows $112. With $7,500 excluded and zero net expenses the award is $0.
- **$24,000 head of household.** Line 9c is $3,000 × .45 = $1,350. Federal liability is zero.
  DC's $22,500 deduction leaves $1,500. The $1,500–$1,549 row gives $61, so only $61 of the $432 fits.
  [Deduction][dcded] · [D-40 table][dctable] · [2026 final-form check][batch]
- **Age and phase-down boundary.** A child turning 13 can use $3,000 paid at age 12. At $75,000 FAGI the DC
  amount is $336. At $75,001 it is round($3,000 × .34 × .32) = $326. Care at 13 gives $0 unless incapacity
  qualifies the person. A federal exact half at $85,001 gives round($50 × .29) = $15, then round($4.80) = $5.
- **Calculation J.** A joint $1,050 tentative federal credit gives one $336 award. With spouse taxes of $50 and
  $400, apply $50 and $286. With taxes of $50 and $80, apply $130 total. Reversing the stage input order preserves
  the household result. [D-40 line 21][dcform]

## Maryland

Part B starts at .32 of the federal credit claimed. Each commenced $2,000 over $30,000 for an individual or
$3,000 over $50,000 jointly reduces that multiplier by .0032. Use rounded federal AGI. Multiply once at the
chart rate and round the product. At these rates neither state multiplication of an integer federal credit can
land exactly on a half dollar (the reduced denominators are odd). The federal multiplication can land on a half.
[Tax-General §10-716][mdlaw] · [Form 502CR Part B and Worksheet 21B][mdcredit]

The provisional 2026 individual/joint eligibility ceilings are $115,550/$179,600 and refund ceilings are
$62,800/$94,200. Under §10-716(f) the September–August average is 177.11375 for 2025 and 140.9919167 for 2018.
Multiply each statutory base by the ratio and round the increase down to $50. For the $92,000 base, the increase
is about $23,570, rounded down to $23,550. The 2025 forms supply worksheet order. Check the caps and worksheet
lines against final 2026 forms. [C-CPI-U release vintage][cpi] · [Indexation statute][mdlaw]
· [Final-form check][batch]

- **$50,000 head of household.** Form 502 line 9 subtracts the $3,000 line 6 expense basis. Part B uses ten steps,
  so $1,050 × .32 × .90 = $302.40, rounded to $302. The $2,000 exclusion example gives a $1,000 subtraction and
  round($350 × .288) = $101. At $24,000 the same $3,000 remains deductible even with $0 federal line 11.
  [§10-208(e)][mdsub] · [Form 502 instructions, lines 9 and 14][mdform]
- **$50,000 joint, equal wages.** Part B gives $336. At $50,001 jointly the first step gives
  round($1,050 × .3168) = $333. The $3,000 line 9 subtraction leaves either spouse above the $1,200 cap on
  worksheet 13D. At $179,600, federal line 11 is $810 and 44 state steps give round($810 × .1792) = $145.
  One more dollar of income eliminates Part B while the line 9 subtraction still applies.
- **Refund.** At $50,000, 13 dependents and one eligible care payment of $3,000, $47,000 of Maryland AGI minus
  14 × $3,200 of exemptions and the head-of-household deduction leaves zero state taxable income.
  Part B still gives $302. Worksheet 21B refunds all $302. With $1,000 federal line 11 and $100 of state tax
  already consumed by earlier credits, $62,800 individual FAGI gives round($1,000 × .2656) − $100 = $166.
  At $94,200 jointly it gives $272 − $100 = $172. Each refund ends one dollar above its ceiling.
  [Form 502CR worksheet 21B][mdcredit] · [Maryland exemption and deduction inputs][mddata]
- **Payer attribution.** With $55,000 and $4,200 of wages and $3,000 on line 9, either allocation leaves at least
  $1,200 for the two-income subtraction. At $4,199, paying all care from the lower earner gives $1,199 while the
  other spouse could pay it and leave $1,200. The shared household claim lacks payer shares. This case returns a
  linked coverage error before ranking. [Worksheet 13D, lines 4–7][mdform] · [Payer input follow-up][batch]

## Golden changes and mutation results

The new 2026 fixture has ten DC households and four spouse-allocation cases, and thirteen Maryland households
and four refund-ceiling cases. DC also earns $112 on the existing ELC example's $1,000 of net expenses.
All prior dollar expectations stand. The only changed existing expected outcomes are the two coverage statuses
for the $50,000 probe. It now asserts both dollar awards as well as the existing $0 ELC award.
[New fixtures](../../../../tests/us/p669-dc-md/golden.json) · [51-jurisdiction probe](../../../../tests/us/p661)

The mutation runs used a scratch copy of the code and the focused tests with the two production data columns.
Each run started from the correct code and introduced one change. The original 26 focused tests rejected all
29 initial mutations. After adding exact-half cases and the joint household, the 29 tests rejected four of five
further mutations. Counting refundable excess twice in the entitlement ledger initially survived while cash
awards stayed correct. Asserting the $100 nonrefundable entitlement caught it on rerun. A final change that
ignored combined net income on 13D also failed. The tests caught all 35 distinct mutations.

| Mutated rule | Test that detected the change |
| --- | --- |
| DC line 11, wrong match, refundability or rounding up | Zero federal liability, $50,000 probe, first phase-down dollar |
| DC first spouse only or duplicate awards | Calculation J asymmetric and exhausted spouse taxes |
| MD tentative federal award or ignored negative receipt | Zero federal liability and saved PA receipt |
| MD state AGI, wrong filing status or completed steps only | $50,000 probe and joint first phase-out dollar |
| MD percentage points, early rounding or exclusive ceiling | Part B chart, $11 federal award, last eligible FAGI |
| Refund against remaining tax, no tax offset, wrong order, ceiling or refundability | Worksheet 21B and full refund |
| Uncapped nonrefundable entitlement | Worksheet 21B entitlement and applied amounts |
| Raw expenses, omitted line 9 or changed 13D payer tests | Partial FSA, positive subtraction and unequal wages |
| Add back excluded benefits in either jurisdiction | State AGI for partial and full reimbursement |
| Use year-end age, accept age 13, ignore incapacity, birth or residence, or require an SSN | Boundary and ITIN cases |
| Ignore the exclusion on line 6 or truncate a federal half dollar | Partial FSA and exact-half cases |

[batch]: https://github.com/yuorme/tax-visualizer/issues/669
[benefits]: https://github.com/yuorme/tax-visualizer/issues/667
[facts]: https://github.com/yuorme/tax-visualizer/issues/679
[federal]: p661-federal-care.md
[sec21]: ../sources/p4-fed-usc-21.txt
[sec129]: ../sources/p4-fed-usc-129.txt
[irs]: ../sources/p4-fed-irs-2441-draft-instructions.txt
[dclaw]: ../sources/p4-sa-fix-dc-care.txt
[dcgross]: ../sources/p669-dc-gross-income.txt
[dcform]: ../sources/p4-sa-dc-return.txt
[dcded]: ../sources/p4-sa-dc-notice.txt
[dctable]: ../sources/p4-sa-dc-tax-table.txt
[mdlaw]: ../sources/p4-sa-fix-md-care-law.txt
[mdsub]: ../sources/p669-md-care-subtraction.txt
[mdcredit]: ../sources/p4-sa-fix-md-credits.txt
[mdform]: ../sources/p669-md-care-worksheets.txt
[mdconform]: ../sources/p669-md-conformity.txt
[cpi]: ../sources/p4-sa-fix-md-care-cpi-vintage.txt
[mddata]: ../../../../data/us/2026/south-atlantic/MD.yaml
