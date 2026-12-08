# North Dakota retirement returns, 2026

The 2026 estimate uses the published ND brackets and the prior resident form layout pending
[final instructions][forms]. Form 1040 line 6b is the sum of the taxable amounts on the filing adults' SSA and
equivalent Tier 1 statements. ND-1 separates that sum by benefit type. A return with both types multiplies
line 6b by each type's share of combined gross benefits. Add any taxable railroad pension to the railroad share
before rounding line 8. Round the Social Security share independently on line 15. The other pension lines are
9 for eligible peace-officer benefits and 14 for military retirement.
[ND instructions][book] · [Whole-dollar fields][round]

## Hand-computed returns

The examples elect the federal standard deduction, with no age or blindness adjustment. The single deduction is
$16,100 and the joint deduction is $32,200. ND uses the $50 table band's midpoint below $100,000 and the schedule
above it. The marriage worksheet uses the schedule throughout.
[Deductions][fed] · [Brackets][brackets] · [Table][table]

- **Single Social Security recipient.** At $80,000 wages and $12,000 gross Social Security, the entered taxable
  $10,200 gives federal taxable income of $74,100. Line 15 takes ND taxable income to $63,900. The $63,925
  midpoint gives round(($63,925 − $49,575) × 1.95%) = **$280**.
- **Line 15 eliminates state tax.** At $65,000 wages with the same benefits, federal taxable income is $59,100.
  Its $59,125 table midpoint would yield $186. Line 15 takes taxable income to $48,900, below $49,575.
  State tax is **$0**.
- **Joint Tier 1 recipient.** Spouses earn $90,000 and $50,000. The latter also receives $12,000 gross railroad
  equivalents, $10,200 taxable. Federal taxable income is $118,000. ND line 8 removes $10,200. Joint schedule
  tax on $107,800 is round(($107,800 − $82,800) × 1.95%) = $488. The recipient's qualified income adds and
  removes $10,200, leaving $50,000. Subtract $16,100 and split ND taxable into $33,900 and $73,900. Single taxes
  are $0 and $474. The marriage credit is **$14**, leaving **$474** due in either spouse order.
- **Mixed statements.** Gross Social Security of $300 and railroad of $100 have filed taxable portions of $160
  and $42. Split $202 in the gross ratio 3:1. Line 15 rounds $151.50 to $152. With a $10.50 railroad pension,
  line 8 rounds $50.50 + $10.50 to $61. The combined subtraction is **$213**. If the pension is ordinary,
  line 8 rounds to $51 and the combined subtraction is **$203**.
- **Different benefit types on different spouses.** Keep the joint wages above. Each receives $10,000 gross,
  Social Security for the higher earner ($8,000 taxable) and railroad for the lower ($2,000 taxable).
  Lines 8 and 15 are $5,000 each. The worksheet columns are $93,000 and $47,000. The latter is below the
  $48,629 qualified-income threshold, so the credit is **$0**.

## When the return needs another fact

A saved pension with no classification can represent an ordinary pension or any eligible mixture. Test all three
filed lines by putting the entire unclassified amount on each in turn. A $0.49 pension alone rounds to $0 on
all three. Alongside $0.01 taxable Tier 1, it can take line 8 to $1. Similarly a spouse's unclassified cent
can move the other spouse's $100.49 to $101 on any of lines 8, 9 and 14. The filed subtraction itself is a
reported result. An explicit empty classification attests an ordinary pension. [Pension coverage][issue]

With wages of $90,008 and $50,000.49 and a two-cent pension for the latter, no ND subtraction can round up.
ND taxable is $107,809. The lesser qualified income can round to $50,000 or $50,001. After subtracting $16,100,
the larger single split is $73,909 or $73,908, giving $475 or $474 tax. The $488 joint tax gives credits
of **$13 or $14**. At $90,000 first wages both give **$14**. [Marriage worksheet][book]

When both spouses share a whole-dollar filed benefit line, separately rounded shares can differ from its total.
For $90,009 and $50,000 wages with $0.50 taxable Social Security each, line 15 is $1. Assigning the dollar to
either recipient rounds the lower qualified income to $50,001 or $50,000. The same $107,809 joint base gives
the same $14 or $13 awards above. At $90,000 first wages both allocations again give $14. The model reports a
linked gap only if the unconfirmed allocation changes the applied credit. [Open verification][issue]

The printed worksheet removes lines 8 and 15. The statute also removes exempt military and peace-officer income.
Consider $90,000 and $40,000 wages, with the lower earner receiving $30,000 pension ($20,000 military) and
$10,200 taxable Tier 1. Federal taxable income is $170,200 − $32,200 = $138,000.
ND taxable is $107,800. Printed qualified income of $70,000 yields splits of $53,900 and $53,900, single taxes
of $84 each, and a $319 capped credit. Statutory qualified income of $50,000 yields the $14 credit above.
At $40,000 first wages the $57,800 joint base makes both awards $0. The material disagreement remains open
pending the final form or written guidance.
[Statute][law] · [Disputed awards and election bounds][prior] · [Issue][issue]

[book]: ../sources/p703-nd-retirement.txt
[round]: ../sources/p600-nd-return-rounding.txt
[fed]: ../sources/p672-standard-deduction.txt
[brackets]: ../sources/p4-mw-nd-estimated.txt
[table]: ../sources/p600-nd-resident-table.txt
[law]: ../sources/p4-mw-r1-nd-credit-law.txt
[prior]: p673-nd-seniors.md
[forms]: https://github.com/yuorme/tax-visualizer/issues/434
[issue]: https://github.com/yuorme/tax-visualizer/issues/703
