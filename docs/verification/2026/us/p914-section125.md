# New Mexico 2026 PIT-RC line 4

The [December 21, 2026 project ruling](../../../published-vs-law.md#ambiguities-in-the-law)
adopts wages after the employee §125 health election for [#914][issue].
[PR #1054 and its review][review] found no explicit answer from TRD. The project has
not yet asked TRD. The [source review](p736-nm.md#what-can-go-on-line-4) distinguishes
an election from a payment of medical expenses.

The only US year in the data tree is 2026. NM was withheld and the alternative was
an unresolved sensitivity test. No published year intentionally used another schedule.
This corrects the existing programs in place. Add each worker's gross cents less the
accepted §125 reduction, then round the sum to dollars. This follows the W-2 box 1
treatment of the health election. After-tax premiums do not reduce wages. Treatment
of retirement deferrals, gross pensions, the filed AGI floor and excluded care benefits
is unchanged. A trial can change missing receipts or housing facts but cannot reverse
the election.

## Independent award calculations

Read the inclusive MGI band and exemption count in [TRD FYI-109, page 2][fyi].
Use the [form, lines 4–18c][form] and [Tables 2 and 3 and child care worksheet][rc].
The $15 test is applied to combined annual exposure. A single missing quarter count
spans four dates at [$2.25 each][fee], or $9.

### Launch households

Each row covers both tenures, with no other receipts. The final column gives the
statewide owner estimate. Renters get zero on line 18c.

| Profile | Pay less §125 = line 4 | Exemptions | Line 14 before → after | Line 18c before → after |
| --- | --- | ---: | ---: | ---: |
| single-eitc | $15,000 − $1,672 = $13,328 | 1 | $124 → $136 | $176.6890 → $176.6890 |
| hoh-eitc-two-children | $24,000 − $7,471 = $16,529 | 3 | $142 → $195 | $176.6890 → $176.6890 |
| hoh-child-care | $42,000 − $7,471 = $34,529 | 2 | $0 → $41 | $0 → $0 |
| mfj-eitc-two-children | $28,000 − $7,471 = $20,529 | 4 | $136 → $195 | $0 → $176.6890 |

For the last owner, $1,756 × 40% = $702.40, rounded to $702 and capped at $350.
Weight once by [1,073,006 / 2,125,498][population]. The change is $59 + $176.6890 =
$235.6890 less annual tax. The former app-minus-comparison difference was +$235.6886
including other rounding. A personal Yes pays the whole $350, No pays zero and a missing
county withholds the material claim. The [worked return](p736-nm.md#head-of-household-with-one-child-in-paid-care)
gives −$4,428 federal and −$1,025 − $41 = −$1,066 state. Annual totals fall to
$158.5354 owner and −$1,597.1489 renter. The West test rejects a zero, requires $41
and tests the same $10 excess with $51. Replacing the PE award by zero moves each
signed worksheet difference by −$41 exactly once.

In the original control ledger the single pair's raw delta drops from +$12.00 to
−$0.00 at two decimals. State net goes from +$11.80 to −$0.20 and refunds from
−$11.80 to +$0.20. For both paid-care heads the state difference falls from +$40.45
to −$0.55 and refunds rise from −$40.72 to +$0.28. The raw difference falls from
+$39.34 to −$1.66, clearing both `nm-rebate` findings. The other four original controls
lack PIT-CG statements. Only the staged cases explicitly assume no qualifying days
or fees. Missing federal expenses alone cannot establish that fact. The separate
joint work and disability assumptions and estimated ceiling remain under [#669][care].

### Personal returns and exposure

- In [the owner fixtures](../../../../tests/us/p1017/pit-rc.json), $16,501 − $1 = $16,500.
  One exemption pays $124 instead of $118, age 65 gives three and $219 instead of $195,
  and blindness or a dependent including the ITIN child gives two and $183 instead of $153.
  With a zero bill the former $15, $33 and $39 spreads all become $9. Age 64 stays at
  one exemption for either January birthday answer. The $2 unknown-county bill gives
  round($2 × 50%) = $1, so the three-way spread falls from $16 to $10.
- $36,001 − $1 = $36,000 pays $17 instead of zero. The range falls from $26 to $9.
  A dollar more still pays zero. For $15,000 − $1,672 = $13,328 the former $21 range
  falls to $9, so both tenures use the $9 assessment. Confirmed zero dates still pay zero.
- $24,001 − $1 = $24,000 leaves the senior's $142 unchanged and pays $40 × 35% = $14
  in a participating county. $16,001 − $1 = $16,000 leaves $219 and pays the senior
  $360 − $180 = $180 on line 17. $30,161 − $1 = $30,160 leaves $65 and pays
  100 days × $8 × 40% − $0 federal offset = $320. The three awards are now certain,
  so spreads of $23, $189 and $329 each become $9.
- In [the personal county tests](../../../../tests/us/p1022/county-rebate.test.ts)
  $15,000 − $1,672 = $13,328. Adding $7,001 gives $20,329, so $800 × 40% = $320
  replaces $280. Adding $9,001 gives $22,329, so $800 × 35% = $280 replaces zero.
  The actual 40% and 35% upper limits now require additions of $8,672 and $10,672.
- The same $13,328 plus $0 or $1,000 pension receipts stays in the $136 band.
  $575.25 sales + $216.9051501751 fuel + $13,328 × 7.65% + $9 − $475 − $119 − $136
  gives $1,090.7472 before property. Both renter answers fall by $12. A $1,756 bill
  gives $2,846.7472 outside the counties or $2,496.7472 inside, also $12 lower.
  Taxable pension reduces EIC and the state match by $76 + $19, giving $2,941.7472
  and $2,591.7472. Retained untaxed basis with the $1,755.6843 default bill instead
  gives $2,846.4315 and $2,496.4315. Unknown material county answers still block.

### Additional boundary tests

[Joint and care cases](../../../../tests/us/p1022/section125.json) cover household and filed
returns. Two $12,001 earners each electing $1 give $24,000 and $90 × 35% = $31.50,
rounded to $32. With the second premium zero or after tax, or filed AGI of $24,001,
line 18c pays zero. A stale saved premium cannot replace resolved wages.

At the $30,160 care boundary, an unknown December age permits two $8 days worth
round($16 × 40%) = $6 or three worth round($24 × 40%) = $10. Use the supported minimum
for an uncertain small statement and price the maximum together with other unknowns.
With one missing count the ranges are $15 and $19. With confirmed dates, $24,001 − $1
= $24,000 and an unknown county, round($26 × 35%) = $9 gives the same two ranges.
Only $19 withholds. This preserves the existing two-day and three-day tests after
the ordinary return first becomes eligible.

### Missing and partial PIT-CG statements

The [care cases](../../../../tests/us/p1022/section125.json) use a head of household,
one child, four covered dates, a zero owner bill, county No and no additional receipts
unless stated. Under the [worksheet][rc] and [care rules](p669-ne-ks-nm-care.md#new-mexico),
use only confirmed days when the combined range is at most $15. A blank statement
supports a minimum of zero. An explicit payment list can still support a positive minimum.
The four live $960 gaps remain under [#914][issue] and [#669][care].

- **Base return.** $30,161 − $1 §125 gives $30,160 on line 4 and in AGI.
  Use the [2026 limits][irs], [tax table][tax] and
  [state calculation](p736-nm.md#head-of-household-with-one-child-in-paid-care).
  Federal taxable income is $30,160 − $24,150 = $6,010, giving $603 tax.
  One-child EIC is round($4,427 − 15.98% × ($30,175 − $23,890)) = $3,423.
  With no federal care credit, $603 − $2,200 − $3,423 = −$5,020.
  [PIT-1][pit] taxable income is $6,010 − 2 × ($2,500 − 10% × $160) = $1,042.
  [PIT-TRT][trt] gives $16. Subtract $856 (25% of EIC rounded), $437 child credit
  and $65 on line 14 for **−$1,342** filed. Add the federal result, $30,160 × 7.65%
  and $9 assessment for **−$4,045.76** annually.
- **Partial statement.** The 14-year-old has 100 confirmed days × $8 × 40% = $320.
  For a second custodial recipient, December age 15 adds zero. Age 14 adds
  37 or 39 days × $1 × 40%, so the two rounded totals are $335 and $336.
  The $15 spread retains $320, giving **−$1,662** filed and **−$4,365.76** annually.
  The $16 spread withholds both totals pending the age.
- **Blank statement.** With all payments recorded for the 14-year-old, $16, $38
  and $39 × 40% round to $6, $15 and $16. The first two retain the base result.
  With a five-year-old and possible additional state-only payments, 150 days × $8
  reach the $480 cap. Form 2441 at 42% of $1,106 or $1,105 gives $465 or $464.
  Either leaves enough unused child credit for the $1,700 refundable limit, so federal
  net is −$1,700 − $3,423 = −$5,123. The first range is $15, from −$4,148.76
  to −$4,163.76 annually and −$1,342 to −$1,357 filed. The second is $16 and blocks.
- **Combined unknowns.** $16 or $17 at 40% gives $6 or $7. Add $9 for missing
  quarter dates, or at $24,001 − $1 on line 4, round($26 × 35%) = $9 for a missing
  county. Only $16 blocks. A senior with the $15 care range and a gross property
  bill of $0.01 can pay zero or one cent with both property rebates zero.
  The resulting $15.01 blocks even with known dates.
  In a participating county at $16,501 − $1 = $16,500, a $0.50 bill rounds to $1
  and the 50% rebate rounds to $1. A $0.49 payment gets no rebate. The highest
  signed tax uses $0.49 and zero care. The lowest uses $0.50 and maximum care.
  For $36 and $38 of expenses the $14 and $15 awards give spreads of $14.99
  and $15.99. Testing only the gross bill at minimum care misses the latter gap.
- **Pension type.** $29,661 − $1 gives $29,660 on line 4. Add $500 on line 5
  for the same $30,160 MGI and federal AGI. Payroll falls $38.25, giving
  −$4,084.01 before care. Railroad treatment takes NM taxable income to $542
  and tax to $8. The possible care amounts are round(40% × $18, $20 or $32)
  = $7, $8 or $13. Compare both pension treatments at both ages. The lowest
  signed totals are −$4,099.01, −$4,100.01 and −$4,105.01. Only the first
  range ($15) permits ranking. With the ordinary base already filed, the age alone
  moves at most $13 and each filed return keeps −$1,342.

### Pension and county with zero wages

The [zero-wage cases](../../../../tests/us/p1022/section125.json) use a single
62-year-old owner with no dependents, a $19,500 pension, zero basis, other income,
spending and miles, and a bill excluding relief. Leave county, pension type, dates
and PIT-CG blank. With no wages, neither the assessment nor care can change tax.
An empty custodial payment list gives the same result.

The [single standard deduction][irs] leaves $19,500 − $16,100 = $3,400 taxable.
The [federal table][tax] gives $343 in the $3,400–$3,449 row. [PIT-1 line 14][pit]
exempts another $2,500, leaving $900 taxed at $13 in the [PIT-TRT][trt] row
over $800 through $900. [PIT-ADJ lines 10 and 24][adj] remove the pension for
railroad or qualifying military retirement, reducing state tax to zero. All three
classifications retain $19,500 on [PIT-RC line 5][form]. One exemption gives
$106 on line 14 at the inclusive [FYI-109][fyi] ceiling for this band.

With county No, ordinary tax is $343 + bill + $13 − $106. Exemption removes $13.
County Yes subtracts another 45% of the bill rounded to dollars ([Table 3][rc]).

| Bill | County rebate | Ordinary No / Yes | Exempt No / Yes | Spread | Annual result |
| ---: | ---: | ---: | ---: | ---: | ---: |
| $4 | $2 | $254 / $252 | $241 / $239 | $15 | $254 |
| $6 | $3 | $256 / $253 | $243 / $240 | $16 | Withhold |
| $26 | $12 | $276 / $264 | $263 / $251 | $25 | Withhold |

With an ordinary base already filed, only the county rebate varies. Each spread
is at most $12, so the filed NM result stays $13 − $106 = **−$93**.
For the two withheld households, confirm the county or pension classification
under [#914][issue]. The same question applies with four dates, $23,701 wages
less $1 §125, a $300 pension, the $26 bill and explicitly zero care.

## Reproduction

Use Node 26 after `npm ci`. The [NM bundle](../../../../tests/us/p736/states/NM/)
overlays only eight regional rows. The original gross and after-election columns remain
pinned. The [pinned PE replay][review] was rerun for the four explicit statements with
US 2.162.1 and core 3.39.0. Both aligned and West capture hashes matched the
[archived reproduction](https://github.com/yuorme/tax-visualizer/blob/6085bd22df3f8e35f1a88c6e03e463ae50ab1a95/docs/verification/2026/us/p736-nm.md#reproduce-the-unsigned-preview).
The 26 unchanged keys retain their original digests. No adjustment was made to PE.

```sh
fnm exec --using=26 node --import tsx scripts/us/acceptance/export.ts --staged NM |
  python3.12 -B scripts/us/acceptance/worksheet.py NM --exceptions docs/verification/2026/sources/p736-hand.csv
fnm exec --using=26 node --import tsx scripts/us/acceptance/generate-lines.ts
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions NM
fnm exec --using=26 node --import tsx --test tests/us/p736/states/NM/state.test.ts
```

All 30 cases passed the shared guard. Worst signed app minus comparison was +$3.2000
for `NM/mfj-senior-working/owner`. The independent replay checked 30 homes, 30 columns,
58 edits, 24 personal county variants and 16 missing-date variants. Publication awaits
[#736][integration]. The submission digest is separate from integrator approval.

The [independent script](p736-nm.md#scratch-state-test) uses the original control hand
cells to check both readings. For this replay, use the staged supplement and facts, substitute
`low(reduced)` and `relief(reduced)` in the return and use `net14` and `net18` for live awards.
PE already includes line 14, so compare state tax to the return plus line 18c alone.
For one missing worker count the total now equals the four-date return. Two missing counts
still withhold the total. The personal county and pension variants use the totals above.

In scratch, restoring gross wages failed 23 focused tests and subtracting the premium twice
failed five. Dropping the care upper bound failed two. Skipping combined care and county
exposure with known dates failed one. The state test independently rejects a substituted
zero on either of the joint owner's two rebate lines.

In the round-one rerun, making the $15 limit exclusive failed the 37-day partial
claim and both $15 blank statements. Dropping the confirmed award when another
recipient's age was unknown overstated both partial-claim totals by $320.
Skipping the pension comparison failed the $16 and $21 household ranges.
Restoring the wage requirement for the joint pension and county comparison
incorrectly ranked $256 and $276 on the $6 and $26 bills. The $4 bill stayed
at the inclusive $15 limit and the filed results stayed at −$93.

[issue]: https://github.com/yuorme/tax-visualizer/issues/914
[review]: https://github.com/yuorme/tax-visualizer/pull/1054#issuecomment-7902701081
[care]: https://github.com/yuorme/tax-visualizer/issues/669
[integration]: https://github.com/yuorme/tax-visualizer/issues/736
[fyi]: ../sources/p736-nm-catalog.txt
[form]: ../sources/p4-w-nm-rc-form.txt
[rc]: ../sources/p4-w-nm-rc.txt
[fee]: ../sources/p4-w-nm-payroll.txt
[population]: ../sources/p4-w-population-west.txt
[irs]: ../sources/p4-fed-irs-inflation.txt
[tax]: ../sources/p672-tax-table.txt
[pit]: ../sources/p4-w-nm-2025.txt
[adj]: ../sources/p826-nm-adj.txt
[trt]: ../sources/p624-nm-pit-trt.txt
