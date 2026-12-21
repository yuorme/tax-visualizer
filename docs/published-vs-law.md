# When published tax guidance differs from the law

On December 20, 2026, the project adopted a policy for conflicts between statutes and official worksheets,
instructions, calculators or examples. The engine follows the statute. We document the difference here because
incorrect worksheets should be corrected. Copying the error into the calculator would make it harder to spot.

## Ambiguities in the law

### New Mexico, 2026 — PIT-RC line 4 and employee health premiums

When a worker exchanges $7,471 of a $42,000 salary for health coverage under §125, should
line 4 include $42,000 or $34,529? The following sources leave that question open.

- [NMSA §7-2-2(C), (L)(1) and (M)(1)](verification/2026/sources/p669-nm-day-care-law.txt)
  counts compensation for services and excludes payments for medical expenses. It does
  not classify salary exchanged for coverage.
- [3.3.1.10 NMAC](verification/2026/sources/p777-nm-nmac.txt) disallows tax deductions
  against modified gross income and gives an example of an insurer paying a medical bill.
  Neither provision says whether the worker received the exchanged salary.
- [PIT-RC instructions, RC-4](https://realfile.tax.newmexico.gov/2025pit-rc-ins.pdf#page=4)
  count taxable and exempt compensation, restore wages removed on PIT-ADJ and except medical
  benefits on line 11. They give no §125 health premium addback.
- The [TRD search of 15 published rulings](verification/2026/sources/p736-nm-rulings.txt)
  found no decision on this election.

**Project decision, December 21, 2026.** Use wages after the election, consistent with W-2
box 1 for this premium. Enter $34,529 and do not add the election back on line 11.
With two exemptions, line 14 pays $41. Using gross salary would pay zero.

Across the [eight launch comparisons](verification/2026/us/p914-section125.md), using wages
before §125 would raise annual tax by up to **+$235.69**. A joint owner would lose $59
on line 14 and $176.69 in estimated county relief on line 18c.

**Status** — The project has not yet asked the New Mexico Taxation and Revenue Department (TRD)
for a ruling. [#914](https://github.com/yuorme/tax-visualizer/issues/914) records the investigation.

## New York City, 2026 — child and dependent care credit

At $30,000 of federal adjusted gross income (AGI), the statutory city credit reaches zero. The
[2026 instructions for Form IT-216][instructions] still give the household below a $23 credit.
The difference can also go the other way. At $29,801, the same table gives the family $23 less than the law allows.

**The law.** [NYC Administrative Code §11-1706(b)(3) and (e)(1)][code] bases the city credit on the portion of
the New York State credit attributable to qualifying dependents under four at year-end. The city pays 75% of
that amount through $25,000 of household federal AGI. Under §11-1706(e)(1)(B), the percentage then falls with
each dollar of income until it reaches zero at $30,000. The engine applies this formula throughout that range
and rounds the city credit to the nearest dollar.

> City credit = eligible state credit × 75% × ($30,000 − household federal AGI) ÷ $5,000

**The published calculation.** The [IT-216-I table for line 20][instructions] assigns a single percentage to
each $200 income band. Full-year residents take the refundable city credit on line 21. Moving from $25,200
to $25,201 drops the published rate from 73.5% to 70.5%. The final band pays 1.5% through $30,000.

**Household examples.** The [test household][test] has one wage earner, one three-year-old dependent and
$3,000 in qualifying care expenses. Assume full-year city residence and equal state and federal AGI.
The last column includes both state and city credits.

| Federal AGI | Statutory city credit (engine) | Worksheet city credit (line 21) | Annual tax change using the statute |
| ---: | ---: | ---: | ---: |
| $25,001 | $1,181 | $1,158 | −$23 |
| $25,200 | $1,133 | $1,157 | +$24 |
| $25,201 | $1,132 | $1,110 | −$21 |
| $29,801 | $46 | $23 | −$23 |
| $29,997 | $1 | $23 | +$22 |
| $29,998–$30,000 | $0 | $23 | +$23 |

The last column is annual household tax under the statute minus tax under the worksheet. A negative amount
means less tax or a larger refund.

At $25,201, applying the published city rate alone to the [engine’s $1,573 state credit][calculations]
would give $1,109. But [Form IT-216, line 9][form] rounds 0.0255025 to 0.0255. The worksheet’s state credit
is therefore $3,000 × 0.5245 = $1,573.50, rounded to $1,574. Line 21 gives $1,574 × 70.5% = $1,109.67,
rounded to **$1,110**. The engine gives $22 more in city credit and $1 less in state credit, so the
household pays **$21 less**.

**Status as of December 20, 2026.** All eight statutory results match the [golden cases][goldens] in
`nyc` and `nycPhaseout`. No agency report is recorded in [#669][issue].

## Template for future entries

- **Jurisdiction and tax year** — name the program, form and line in the heading.
- **Law** — cite the governing section and explain the calculation.
- **Published guidance** — link the dated instructions, worksheet, calculator or example and identify the difference.
- **Household examples** — state the assumptions and cite the inputs. Include a small table with income,
  statutory result, published result and signed annual household tax change (statute minus published).
- **Engine** — describe the rule implemented and link the tests or verification notes.
- **Status** — record the date, tracking issue, whether the agency was notified and any response or correction.

[code]: verification/2026/sources/p669-nyc-care-phaseout.txt
[form]: https://www.tax.ny.gov/pdf/2026/inc/it216_2026_fill_in.pdf#page=2
[instructions]: https://www.tax.ny.gov/forms/html-instructions/2026/it/it216i-2026.htm
[test]: ../tests/us/p669-northeast/care.test.ts#L104-L108
[calculations]: verification/2026/us/p669-northeast-care.md
[goldens]: ../tests/us/p669-northeast/golden.json#L14-L15
[issue]: https://github.com/yuorme/tax-visualizer/issues/669
