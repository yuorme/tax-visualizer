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
- **Three-year-old with itemized care.** The p661 household pays $600 and $100 to a qualified facility in
  August and September, plus $300 elsewhere. All $1,000 qualifies federally. At $50,000 of wages the federal
  credit is $350, so line 21 gives $112. Only the $600 August payment qualifies for Schedule ELC.
  The $22,500 DC deduction leaves $27,500 taxable, or $1,452 in the D-40 table. The federal one-child EITC
  is round($4,427 − .1598 × ($50,025 − $23,890)) = $251, and DC matches 85%, or $213.
  Net DC income tax is $1,452 − $112 − $600 − $213 = $527. The federal $24,150 deduction leaves $25,850
  taxable. Its table midpoint of $25,875 gives $1,770 + .12 × ($25,875 − $17,700) = $2,751.
  Federal net is $2,751 − $350 − $2,200 − $251 = −$50. With $3,825 payroll tax (7.65% of $50,000) and
  zero property bill, spending and miles, annual net tax is $527 − $50 + $3,825 = $4,302.
  [DC table][dctable] · [DC deduction and EITC][dcded] · [Schedule ELC][elc] · [Federal amounts][irsrates]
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

### Income ceilings

Maryland substitutes 2018 only in IRC §1(f)(3)(A). Subparagraph (B) retains the 2016 conversion ratio.
Subparagraph (C) specifies substitutions made by provisions of the federal title. For the state substitution,
the denominator is 2018 CPI-U × 2016 C-CPI-U / 2016 CPI-U, or 249.2801667 × 135.993 / 238.649 = 142.0511199.
Each index is the September–August mean. The numerator uses the release carrying the first August value.
The statutory bases are $92,000/$143,000 for Part B and $50,000/$75,000 for Worksheet 21B. Maryland floors each
increase to $50. [State statute][mdlaw] · [IRC §1(f)(3)–(6)][ircindex] · [CPI-U][cpiu] · [2016 C-CPI-U][chain16]

The $143,000 joint base gives the most precise observable factor after $50 rounding. For the estimate, compute
its indexed ceiling first, then use that ceiling divided by $143,000 as the common factor for the other bases.
For example, the 2025 release gives $143,000 × 173.1741667 / 142.0511199 = $174,330.94, floored to $174,300.
Multiplying the other three bases by $174,300 / $143,000 and flooring to $50 reproduces all three published limits.
The shared factor is an estimate of Comptroller practice. [2025 release inputs][chain24] · [2025 Form 502CR][mdcredit]

| Tax year | Direct statutory calculation, individual/joint for Part B then Worksheet 21B | Form 502CR |
| --- | --- | --- |
| 2024 | $109,100 / $169,600 / $59,300 / $88,950 | $109,300 / $169,900 / $59,400 / $89,100 |
| 2025 | $112,150 / $174,300 / $60,950 / $91,400 | $112,100 / $174,300 / $60,900 / $91,400 |
| 2026 | $114,700 / $178,250 / $62,300 / $93,500 | Pending [#669][batch] |

In 2024 the release mean of 168.4746667 understates the joint ceiling by $300. Using the published joint
ceiling as the anchor reproduces the other three 2024 amounts. For 2026 the mean of 177.11375 yields $178,296.84
before rounding, or $178,250 jointly. Applying $178,250 / $143,000 to the statutory bases gives the provisional
**$114,650 / $178,250 / $62,300 / $93,450**. An independent one-year check multiplies each published 2025 ceiling
by 177.11375 / 173.1741667 (1.02274926) and floors to $50. It gives $114,650 / $178,250 / $62,250 / $93,450.
Both cross-checks place each estimate within one $50 increment. Recheck the four ceilings and the 2025 Form 502
line 9 carry-forward against the final 2026 forms. [2024 release inputs][chain23] · [2024 Form 502CR][md2024]
· [2026 release inputs][cpi] · [2025 booklet][mdform] · [Final-form check][batch]

### Worked returns

- **$50,000 head of household.** Form 502 line 9 subtracts the $3,000 line 6 expense basis. Part B uses ten steps,
  so $1,050 × .32 × .90 = $302.40, rounded to $302. The $2,000 exclusion example gives a $1,000 subtraction and
  round($350 × .288) = $101. At $24,000 the same $3,000 remains deductible even with $0 federal line 11.
  [§10-208(e)][mdsub] · [Form 502 instructions, lines 9 and 14][mdform]
- **$50,000 joint, equal wages.** Part B gives $336. At $50,001 jointly the first step gives
  round($1,050 × .3168) = $333. The $3,000 line 9 subtraction leaves either spouse above the $1,200 cap on
  worksheet 13D.
- **Part B ceilings.** At $114,650 individually, federal line 11 is $3,000 × .20 = $600. The 43 commenced
  $2,000 steps above $30,000 give round($600 × .32 × .57) = $109. At $178,250 jointly, eight federal
  $4,000 steps above $150,000 give $3,000 × .27 = $810. The 43 Maryland $3,000 steps above $50,000 give
  round($810 × .32 × .57) = $148. One dollar above either ceiling, Part B pays $0 and line 9 still subtracts $3,000.
- **Refund.** At $50,000, 13 dependents and one eligible care payment of $3,000, $47,000 of Maryland AGI minus
  14 × $3,200 of exemptions and the head-of-household deduction leaves zero state taxable income.
  Part B still gives $302. Worksheet 21B refunds all $302. With $1,000 federal line 11 and $100 of state tax
  already consumed by earlier credits, $62,300 individual FAGI gives 17 steps and
  round($1,000 × .32 × .83) − $100 = $166. At $93,450 jointly, 15 steps give $1,000 × .32 × .85 − $100 = $172.
  Each refund is $0 one dollar above its ceiling. The $100 nonrefundable entitlement still applies $0 in all four cases.
  [Form 502CR worksheet 21B][mdcredit] · [Maryland exemption and deduction inputs][mddata]
- **Payer attribution.** With $55,000 and $4,200 of wages and $3,000 on line 9, either allocation leaves at least
  $1,200 for the two-income subtraction. At $4,199, paying all care from the lower earner gives $1,199 while the
  other spouse could pay it and leave $1,200. The shared household claim lacks payer shares. This case returns a
  linked coverage error before ranking. [Worksheet 13D, lines 4–7][mdform] · [Payer input follow-up][batch]

## Golden changes and mutation results

The new 2026 fixture has ten DC households and four spouse-allocation cases, and thirteen Maryland households
and four refund-ceiling cases. Round 1 moved the eight Maryland cutoff inputs. Only the last eligible joint
Part B award changed, from $145 to $148. The p661 ELC example now checks line 21 and both net totals alongside its
existing $350 federal and $600 ELC awards. In the 51-jurisdiction probe two coverage statuses became complete.
It now asserts both dollar awards as well as the existing $0 ELC award. All pre-PR dollar expectations stand.
[New fixtures](../../../../tests/us/p669-dc-md/golden.json) · [51-jurisdiction probe](../../../../tests/us/p661)

The mutation runs used a scratch copy of the code and the focused tests with the two production data columns.
Each run started from the correct code and introduced one change. The original 26 focused tests rejected all
29 initial mutations. After adding exact-half cases and the joint household, the 29 tests rejected four of five
further mutations. Counting refundable excess twice in the entitlement ledger initially survived while cash
awards stayed correct. Asserting the $100 nonrefundable entitlement caught it on rerun. A final change that
ignored combined net income on 13D also failed. The tests caught all 35 distinct mutations.

For round 1, restoring each old Maryland ceiling separately made the corresponding first-dollar-above test fail.
Suppressing DC line 21 when Schedule ELC facts were present failed the existing p661 household. The mutation gave
$0 on line 21, $639 net DC income tax and $4,414 annual net tax. The two-child ELC cap is tracked in
[#690](https://github.com/yuorme/tax-visualizer/issues/690).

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
[chain16]: ../sources/p669-chained-2016.txt
[chain23]: ../sources/p669-chained-2023.txt
[chain24]: ../sources/p669-chained-2024.txt
[cpiu]: ../sources/p669-cpi-u.txt
[ircindex]: ../sources/p669-irc-index.txt
[md2024]: ../sources/p669-md-2024-502cr.txt
[elc]: ../sources/p622-dc-schedule-elc.txt
[irsrates]: ../sources/p4-fed-irs-inflation.txt
[mddata]: ../../../../data/us/2026/south-atlantic/MD.yaml
