# Kentucky itemized cash gifts in 2026

[Issue #972](https://github.com/yuorme/tax-visualizer/issues/972) corrects the only Kentucky year in
the data. This supersedes the gift treatment in [p6a-sc](p6a-sc.md), [p849](p849.md) and the December
2024 conformity explanation for `ky-gifts` in [p736](p736.md).

## Authority and order

[2026 Kentucky Acts ch. 161 §§6–7, pp. 9, 12–13](https://apps.legislature.ky.gov/law/acts/26RS/documents/0161.pdf#page=9),
the [cached enacted text](../sources/p972-ky-acts-ch161.txt),
the [codified KRS 141.010(21), 141.019(2) and 141.0101](../sources/p736-de-ky-ky.txt) and
[KY-1345 pp. 5–6](../sources/p4-sc-ky-efile.txt) apply the December 31, 2025 IRC for tax years
beginning January 1, 2026. The July effective date of the amendments does not split the tax year.
The exceptions leave §§170 and 68 intact. [IRC §170(b)(1)(G)–(I)](../sources/p4-fed-usc-170.txt#L154)
limits qualifying cash to 60% of the contribution base, then applies the 0.5% floor to gifts otherwise
allowed. PL 119-21 §70425 applies after 2025. The
[Kentucky parameters](../../../../data/us/2026/south-central/ky-itemized.json) provide both limits
and the §68 terms to standalone filed calls. A test compares them with the
adopted federal parameters for every supported filing status.

The carried [Schedule A, pp. 1–4](../sources/p4-sc-ky-schedule-a.txt) allows Kentucky-only itemization.
Its contribution instructions use Kentucky AGI before any Kentucky NOL deduction. For supported
current-year public charity cash gifts with no NOL or carryovers, use [740 line 9](../sources/p4-sc-ky-return.txt)
after Schedule M. Sum the two separately rounded line 9 amounts on a combined separate return.
At nonpositive AGI the gift deduction is zero. Otherwise subtract the floor from the smaller of cash and
ceiling, clamp at zero and round the result once to whole dollars, half up. The 2025 form predates the
floor. This carries its whole-dollar contribution line convention into 2026.

Lines 6, 11 and 14 feed line 15. [IRC §68(a)–(b)](../sources/p4-fed-usc-68.txt#L22) applies last.
Take the smaller of the otherwise allowable total and the positive excess of income before those
deductions over the [top bracket threshold](../sources/p4-fed-irs-inflation.txt#L311). Subtract
2/37 of that smaller amount, rounded to whole dollars. For the modeled Kentucky return the income
measure is line 9 after Schedule M. Use $640,600 single or head of household and $768,700 joint.

For married filers both spouses must itemize together. [103 KAR 17:020 §§2–3](https://apps.legislature.ky.gov/law/kar/titles/103/017/020/)
computes deductions jointly on a joint return and separately on a combined return. On the combined
return, Schedule A lines 16–20 divide the line 15 total by line 9 income shares. Round each product
independently, then apply §68 to each share using that spouse's line 9 and the
[$384,350 separate threshold](../sources/p4-fed-irs-inflation.txt#L408). The
[2017 Kentucky limitation worksheet, PDF p. 40](../sources/p972-ky-columns.txt) establishes this order
in Part II lines 1, 5–7 and 10. Only the order carries over to the 2026 formula.
If neither column has positive income, use zero deductible
shares. No allocation can reduce either tax. The two-income eligibility test still precedes this step.
Compare the joint result with separate columns and the $3,360 standard deduction per eligible return
or separate column. The tax rate is 3.5% on each column, rounded to dollars.

## Independent checks and affected expectations

The two [p6a-sc cases](../../../../tests/us/p6a-sc/golden.json) and one
[p849 case](../../../../tests/us/p849/returns.json) all previously allowed the gross gift. Only eight
expected amounts change across those three cases. Inputs, assertions and tolerances stay fixed.

The [collector manifest](../../../../tests/us/p414-south-central/imports.json) retains its original
source hash. Recomputed only the Kentucky production hash with `shasum -a 256 data/us/2026/south-central/KY.yaml`
after checking that the YAML diff adds the §§170 and 68 sources and describes the calculation.
The YAML's numeric parameters are unchanged.

- `ky-itemized-categories` has $100,000 AGI. Interest $10,000 plus $5,000 less $500 gives $14,500
  and $85,500 taxable. The medical and property expenses remain excluded.
- `ky-split-itemized` has $80,000 and $60,000 − $10,000 premium − $20,000 deferral.
  Apply the $550 floor once. Divide $14,450 in the ratio 8 to 3, giving $10,509 and $3,941
  after rounding. Subtracting those shares leaves $69,491 and $26,059.
- `KY combined` has $30,000 wages and $45,110 pension less $4,000 exempt and
  [Schedule P's $31,110 exclusion](../sources/p849-ky-p.txt). The floor is $200 on $40,000.
  Divide $7,800 in the ratio 3 to 1 for $5,850 and $1,950.

The [p849 combined filing test](../../../../tests/us/p849/returns.test.ts) also had two assertions
for a sub-dollar case. Each spouse earns $0.10 and qualifies for a separate column, but each
line 9 rounds to zero. The $100 gift has a zero ceiling. Both columns have zero deduction,
taxable income and tax. Requiring payment ownership had incorrectly suppressed the separate
candidate. The filed result now completes and both candidates remain. Even $10,000 of mortgage
interest cannot reduce either spouse's zero tax in the separate interest probe.

The [new fixtures](../../../../tests/us/p972/golden.json) straddle $500 and $60,000 at $100,000
AGI. For $8,000 at $100,100 AGI the net is $7,499.50, moving by half a cent per dollar of AGI.
At that same AGI a capped gift gives $60,060 − $500.50 = $59,559.50. At $100,006,
$4,400.53 − $500.03 is exactly $3,900.50. At $100,014, $4,400.57 − $500.07 gives the same result
but binary subtraction alone can lose the half. At $100,004, $500.52 − $500.02 rounds to $1.
Binary multiplication alone can inflate the floor to $500.02000000000004. At $120,000 AGI
the maximum is $71,400. A $10,602 gift leaves $10,002, yielding two half-dollar shares at 75% and 25%.
Two $50,050.49 wages give joint AGI $100,101 versus combined $100,100. The $8,001 gift therefore
gives $7,500 joint versus $7,501 split into two $3,751 lines. Filed AGI $70,000 less an excluded
$20,000 pension limits $40,000 cash to $30,000 − $250. A $3,800 gift at $100,000 AGI leaves
$3,300 below the standard deduction, while $4,000 leaves $3,500 above it.

## Signed annual checks

Use the independent [#904 worksheet, publisher lines and fixture assumptions](p736-de-ky.md)
with the floor active for both liability and payment. For the single high owner,
$300,000 − $1,672 = $298,328. Gifts are $20,000 − $1,491.64, rounded to $18,508.
With $25,000 interest, $254,820 × 3.5% gives $8,919 instead of $8,866. Lawrenceburg has no
occupational payment. Federal Schedule A uses unrounded gifts plus interest and $8,919 + $1,777.574447
SALT, leaving $244,123.065553 taxable. [Federal brackets](../sources/p4-fed-irs-inflation.txt)
give $17,966 + 24% of the excess over $105,700 + 8% of the excess over $201,775 = $54,575.380977.
Add Kentucky tax, FICA $11,439 + $4,325.756 + $884.952, sales $1,355, property $1,777.574447
and fuel $105.586467 + $145.881652 for **$83,528.13**. Statewide occupational payments add
$4,936.929267 and reduce federal tax by 32% of that, giving **$86,885.24**.

The single renter loses the interest deduction and pays $9,794. The $53 increase saves 32% for
the owner and 35% for the renter, giving net increases of $36.04 and $34.45. Joint high AGI
$442,529 gives $30,000 − $2,212.645 rounded to $27,787. With $36,000 or zero interest, state tax
is $13,256 or $14,516. The $77 increase saves 24% federally, leaving $58.52. The $8,000 edits
give $7,708 at $58,328 and $7,537 at $92,529. State taxes rise from $1,761 to $1,772 and
$2,959 to $2,975. Federal standard stays selected, so the full $11 and $16 reach both tenures.

## Round 1 signed annual checks

These households have zero spending and miles. Use the [#904 local and property worksheet](p736-de-ky.md),
the [2026 brackets](../sources/p4-fed-irs-inflation.txt) and the [federal tax table](../sources/p672-tax-table.txt).
Lawrenceburg charges no occupational tax. The statewide view adds 1.15759832494% county and
0.48804476415% city on wages.

- Single renter, $900,000 wages and $100,000 gifts. The $4,500 floor leaves $95,500, below
  the $259,400 excess. Subtract $95,500 × 2/37 rounded to $5,162. The $90,338 deduction leaves
  $809,662 taxable. At 3.5%, tax rises from $28,157.50 rounded to $28,158 to $28,338.17 rounded to
  $28,338. [Federal SALT](../sources/p4-fed-usc-164.txt) stays capped at $10,000 because 30% of
  $395,000 exceeds the $30,400 reduction needed to reach the minimum from $40,400. Federal taxable income
  is $900,000 − $105,500 × 35/37 = $800,202.7027. Tax is $192,979.25 + 37% of the excess over
  $640,600 = $252,032.25. Add $11,439 Social Security, $13,050 Medicare and $6,300 additional
  Medicare plus Kentucky tax. Lawrenceburg moves from +$310,979.25 to **+$311,159.25**.
  Add $14,810.787802 for statewide, moving from +$325,790.04 to **+$325,970.04**.
- Single owner, $97,100 wages. The $4,375 gift less $485.50 rounds to $3,890. Add $4,510
  interest for $8,400. Kentucky tax is $88,700 × 3.5% = $3,104.50 rounded to $3,105.
  The federal standard deduction and nonitemizer gift leave $97,100 − $16,100 − $1,000 =
  $80,000 taxable. Add $12,318 table tax, $7,428.15 FICA, $1,777.574447 property tax and
  Kentucky tax for **+$24,628.72**, or **+$26,226.64** with $1,597.919440 local tax.
  The household totals hold. The one-argument filed call formerly stopped for missing federal data.
- Joint renters, $20,000 ordinary pension per spouse, no wages and $2,000 gifts. Both pensions
  fall below the $31,110 per-person Kentucky exclusion. Both gift shares and taxes are zero.
  Federal taxable income is $40,000 − $32,200 − $2,000 = $5,800, giving **+$583.00** table
  tax in both views. The household totals hold. Both filed passes now complete without ownership.

With $10,000 interest, excesses of $0, $9 and $10 produce reductions of $0, $0 and $1.
At $650,600 a gift of $8,253 less $3,253 gives $5,000. The $10,000 excess limits the reduction
to $541, leaving $14,459. At $660,600 federal AGI, removing a $20,000 pension leaves no excess.
For spouses earning $400,000 each, a $4,000 gift meets the floor exactly. Jointly, the $37,000
interest is reduced by $31,300 × 2/37 rounded to $1,692, leaving $35,308. Separately, each
$18,500 share loses $15,650 × 2/37 rounded to $846, leaving $17,654.

## Round 2 combined return

The [round 2 household](https://github.com/yuorme/tax-visualizer/pull/987#issuecomment-7820398202)
has $750,000 and $250,000 wages, $160,000 gifts, no other income, zero spending and miles, and rents.
The $5,000 floor leaves $155,000. Jointly, $231,300 of excess covers that amount, so subtract
$8,378 for a $146,622 deduction. Tax is $853,378 × 3.5% rounded to $29,868. The previous combined
calculation divided that reduced deduction and tied the joint tax, leaving joint filing selected.

On the combined return the 75% and 25% shares are $116,250 and $38,750. The first spouse exceeds
$384,350 by $365,650. Subtract $116,250 × 2/37 rounded to $6,284, leaving $109,966.
The second spouse keeps $38,750. Apply 3.5% to $640,034 and $211,250 separately, giving
$22,401 + $7,394 = **$29,795**. Combined filing wins by $73.

Federal SALT remains capped at $10,000 in both views. The federal deduction is
($155,000 + $10,000) × 35/37. Tax on $843,918.9189 is $206,583.50 + 37% of the excess
over $768,700 = $234,414.50. Add two $11,439 Social Security charges, $14,500 Medicare,
$6,750 additional Medicare and Kentucky tax. Lawrenceburg falls from +$308,410.50 to
**+$308,337.50**. Statewide adds $16,456.430891, falling from +$324,866.93 to **+$324,793.93**.

Reverse wages and add $2 of gifts. Both shares round up from $38,750.50 and $116,251.50.
The second loses $6,284, leaving $109,968. For the threshold probe, hold the first column at
$200,000 and remove the second spouse's $20,000 excluded pension from filed AGI. With line 9
from $384,349 through $384,360, $58,435 interest always divides into $20,000 and $38,435
after rounding. Excess of $9 still gives zero reduction, while $10 gives $1 in the second column.

After `npm ci`, run `fnm exec --using=26 bash tests/us/p972/replay.sh` at the repository root.
It runs the four reviewer households against archived copies of `842e53ee` and `HEAD`, printing
each election, signed annual USD total and forced itemized deductions for both filed passes.

## Acceptance replay

Run `fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions KY`.
For the independent comparison, use the [scratch replay](p736-de-ky.md#reproduce) restricted to KY.
Use the statutory result for both payment columns in `prices.py`, export the corrected cases and run
`oracle.py` with and without `--supplement` on that export. Use those aligned and statewide rows
with the original scorer, without exclusions. Compare observations directly to `compute(s,v)`.
The old `floor_ky=False` control reproduces the annual differences above.

Only four aligned input digests changed. Checked both sets of payments and digests against
PolicyEngine US 2.162.1 and core 3.39.0. The fresh raw comparison has zero mismatches.
The [full export and recapture](p736.md#reproduce-the-comparison) reproduced every other PE row
and all 870 hand rows byte for byte. With the corrected payments, the raw annual differences
for single high owners and renters are +$0.31 and +$0.32. Both joint high differences are +$0.04.
These are within $15. For example, the single owner's $8,919 state tax exceeds the raw
PolicyEngine liability of $8,918.6875 by $0.3125. Both calculations apply the same charitable floor.
The [report](../../../../scripts/us/acceptance/report.ts) therefore returns `within` and empty
`cause` and `finding` for all four rows. Remove the obsolete `b` / `ky-gifts` attribution.
The stock preview still lacks all 30 Kentucky hand rows and reports no other blockers.
The separate `acceptance` field remains `fail` pending [#736](https://github.com/yuorme/tax-visualizer/issues/736).

All 30 aligned, 30 statewide, 30 Kansas-home comparison columns and 58 editor results match
the independent return to cents. The scratch scorer accepts 22 of 30, worst signed difference
+$2.60 on joint working seniors, with a separate filed worksheet maximum of +$3.00 on the renter.
Eight senior ordinary-versus-enhanced deduction comparisons remain with
[#736](https://github.com/yuorme/tax-visualizer/issues/736) and
[#904](https://github.com/yuorme/tax-visualizer/issues/904). Publication remains withheld.
