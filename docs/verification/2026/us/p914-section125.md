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

[issue]: https://github.com/yuorme/tax-visualizer/issues/914
[review]: https://github.com/yuorme/tax-visualizer/pull/1054#issuecomment-7902701081
[care]: https://github.com/yuorme/tax-visualizer/issues/669
[integration]: https://github.com/yuorme/tax-visualizer/issues/736
[fyi]: ../sources/p736-nm-catalog.txt
[form]: ../sources/p4-w-nm-rc-form.txt
[rc]: ../sources/p4-w-nm-rc.txt
[fee]: ../sources/p4-w-nm-payroll.txt
[population]: ../sources/p4-w-population-west.txt
