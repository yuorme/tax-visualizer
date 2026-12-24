# Household election scoring, 2026

[Issue #520](https://github.com/yuorme/tax-visualizer/issues/520) implements the calculation core in
[#429](https://github.com/yuorme/tax-visualizer/issues/429). The shared pilot and broader fixture suites belong
to #521 and #522. The [core goldens][golden] include two Oregon local-tax cases from #527.

## Interface and coverage

`calculateHousehold(scenario, data, options?)` resolves quantities at home once and returns one result per supplied
jurisdiction. Each result includes the tax ledger, coverage, separate worker health payments and resolved inputs.
`incomeTax.value` contains the winning score, federal lines, state return group, net state taxes and fixed estimated
payment. The group identifies the NJ Worksheet H route and any spouse deduction allocation. Federal and state income
lines are signed after credits. Payroll, shopper tax, owner tax and gasoline enter the yearly ledger once each.

By default, each destination's P8a shopper tax (state plus local) estimates Schedule A actual general sales taxes.
The resolved deduction has Default provenance, a derivation and an estimate flag, including when spending and rate
are both entered. Pass `options.salesTaxOverride = {home, year, eligibleGeneralSalesTax}` for actual eligible
whole dollars at home. An explicit zero survives. Omission restores the estimate. The override leaves the sales
tax bill and other destinations' deductions alone. The M12 optional-table follow-up can increase the deduction
when the IRS table allowance exceeds modeled spending. [IRS Schedule A, line 5a][schedule-a]

For each deduction pair, P5 supplies provisional return lines before income-tax SALT. P6d supplies zero federal
subtraction. P6a enumerates legal state return groups. P6b calculates each unit's schedule and P6c binds those
units and shared federal data before reconciling credits. [Ordinary withholding](p1151.md) covers preliminary
tax less applied nonrefundable credits. [Arkansas](p1151.md#arkansas-exception) keeps its net payment.
Floor independent returns separately and add eligible local income tax.
Refundable credits reduce the signed score. For federal income-tax itemization, each pilot
candidate also counts the mandatory CA SDI or NY family-leave and disability contributions paid through payroll.
P8a uses effective percentages of household gross wages, so the local amounts are identical in both passes.
P5 consumes the fixed payment. P6d uses the final federal lines. P6a–c check final state elections with the
same year's federal data and the uncapped elected payment. An election with a legal preliminary route keeps its
own estimate. An election unavailable on provisional lines can qualify on a legal route's final federal lines.
Spouse shares and NJ worksheet columns carry forward. Federal standard with state itemization uses the income
payment. The lowest sum of final federal, state and local income tax wins. Exact ties retain enumeration order,
including NJ column A. [State base conventions][p6a] · [P6c credits][p6c] · [Local and housing inputs][p8a]

An illegal state election is skipped. A coverage gap in a potentially winning route leaves the election and full
tax total incomplete. Known ledger amounts still contribute to the subtotal. Both state passes receive the local
income tax paid. Oregon includes it on eligible OR-A returns and Colorado excludes it from the addback.
Federal income-tax itemization uses the combined payment once. [West coverage assumptions][west]

## Independent calculations

### Oregon homeowner

A single Oregon owner earns $150,000, pays $5,000 property tax and $15,000 mortgage interest, and has zero
federal tax subtraction and personal exemption credit at this AGI. OR-A rounds local income tax on line 5,
adds property on line 6 and includes interest on line 23. OR-40 lines 16–19 carry the resulting deduction.
Omitting local tax gave $130,000 taxable and $10,619 + 9.9% × $5,000 = $11,114 of Oregon tax.
[OR-A instructions, pp. 2–3][or527-a] · [OR-40, pp. 15–17][or527-40] · [2026 LRO schedule, p. 21][or527-lro]

| Local rate | Local tax on OR-A | OR-A deduction | OR taxable income | OR tax after rounding |
| --- | ---: | ---: | ---: | ---: |
| Default 0.02829766851538731% | $42 | $20,042 | $129,958 | $10,619 + 9.9% × $4,958 → $11,110 |
| Entered 1% of wages | $1,500 | $21,500 | $128,500 | $10,619 + 9.9% × $3,500 → $10,966 |

The default test uses the West collector's Oregon local-income record and six referenced source entries
at `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4` in `core-oregon-local.yaml.gz`. The 1% case overrides the
city rate on the same record. Both use the P6d Oregon subtraction data. [Collector Oregon column][or527-column]

Federal income-tax itemization wins both elections. The fixed payments are $11,110 + $42.44650277308 and
$10,966 + $1,500. Subtracting each payment and $20,000 of interest and property from wages gives federal taxable
income of $118,847.55349722692 and $117,534. The single schedule charges $17,966 plus 24% of the excess over
$105,700. Adding the Oregon and local taxes gives combined scores of $32,273.86 and $33,272.16. [Federal rates][rp]

Omitting local tax from OR-A gave $20,000 in both household tests. Double-counting the combined payment on OR-A
gave $31,195 and $33,966. Omitting the preliminary local component alone raised the fixed federal payment by
$4 and $148. Both tests failed on each isolated mutation.

**Half-dollar local payments in Oregon and Colorado.** A single filer earns $150,000 and pays 0% to the county
and 0.071% to the city. The city payment is $150,000 × 71 / 100,000 = $106.50. The local ledger and federal
payment retain the cents. The state worksheet takes $107 on its local-tax line.

- Oregon adds $107 to $15,000 interest and $5,000 property tax on OR-A. OR-40 taxable income is
  $150,000 − $20,107 = $129,893. Tax of $10,619 + 9.9% × $4,893 = $11,103.407 rounds to **$11,103**.
  The $11,209.50 payment gives $118,790.50 federally taxable and $21,107.72 federal tax.
  [OR-A][or527-a] · [OR-40 rounding][or527-40] · [2026 Oregon rates][or527-lro] · [Federal rates][rp]
- Colorado uses $14,996 interest and $38,000 property tax. Preliminary taxable income is $97,004, with
  $4,268 state tax and a $4,374.50 combined payment. Final federal SALT reaches the $40,400 cap, giving
  $150,000 − $14,996 − $40,400 = $94,604 federally taxable. The $94,600–$94,650 federal table row gives
  $15,530. Colorado adds back $40,400 − $38,000 − $107 = $2,293, which is below the $39,296 benefit over
  standard. Tax on $96,897 at 4.4% is $4,263.468, or **$4,263**. [Addback worksheet][co527-worksheet] ·
  [2026 DR 0104EP, p. 3][co527-rate] · [Federal tax table][pilot-1040]

Two split-rate checks retain $53.2515 of county tax. Adding $53.247 or $53.2485 of city tax gives $106.4985
or $106.50. OR-A line 5 therefore changes from $106 to $107. Restoring floating-point multiplication failed both
household goldens. Oregon deducted $20,106 and Colorado added back $2,294, raising each state's tax by $1.

[or527-a]: https://www.oregon.gov/dor/forms/FormsPubs/schedule-or-a-inst_101-007-1_2025.pdf#page=3
[or527-40]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=15
[or527-lro]: https://www.oregonlegislature.gov/lro/Documents/Basic%20Facts%202026.pdf#page=21
[or527-column]: https://github.com/yuorme/tax-visualizer/blob/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/data/us/2026/west/OR.yaml
[co527-worksheet]: https://tax.colorado.gov/income-tax-topics-state-income-tax-addback
[co527-rate]: https://tax.colorado.gov/sites/default/files/documents/DR_0104EP_2026.pdf#page=3

### Core household inputs

All inputs are whole dollars. Decimals below are computed liabilities. Fixtures join the committed P5, P6a–d, P7
and P8a data projections and validate the joined year with the production schema and source index. A projected
region supplies its own base, schedule, credits and payroll. The regional cases explicitly set their home rates
and bills and specify federal-subtraction inapplicability where appropriate. The under-65 single filers have no
dependents. The two-adult households file jointly. The examples use the projected 2026 return rules, including
the sourced carried or estimated state schedules.

**Federal lookup.** Single filers have a $16,100 standard deduction. The relevant single rate segments start
at $50,400 with $5,800 of tax and at $105,700 with $17,966. Below $100,000 these examples use the $50 table band
midpoint and round to whole dollars. Above it they use the schedule. The itemized gift floor is 0.5% of AGI.
The NE example reaches the SALT floor after phase-down. The examples owe no additional AMT. [Federal tables][p5]
· [IRS Revenue Procedure 2025-32][rp]

**Texas, sales election and health.** A $151,000 worker pays $1,000 through Section 125, leaving $150,000 of income
and FICA wages. Mortgage interest is $15,000. Sales tax of $50,000 × 8% = $4,000 raises itemization to $19,000.
The income-tax route has no state/local payment. Federal taxable income is $131,000 and the winning score is
$17,966 + 24% × ($131,000 − $105,700) = $24,038. The full ledger adds $9,300 Social Security, $2,175 Medicare
and $4,000 sales tax, for $39,513. Health cost is $1,000. Entering a zero actual sales deduction makes federal
standard win while the sales liability stays $4,000. If the sales rate is missing, payroll still totals $11,475
and the election is unresolved. A missing city income rate also leaves election scoring incomplete. Both income
lines on the sales-default return carry estimated provenance. [P5 payroll][p5] · [Actual expenses][schedule-a]

**New Jersey, two property routes.** At $204,500, the $1,000 personal exemption and medical deduction of
$5,090 − 2% × $204,500 = $1,000 give line 39 of $202,500. With a $10,000 property bill, column A taxes $192,500
at $2,651.25 + 6.37% × ($192,500 − $75,000) = $10,136. Column B taxes $202,500 and refunds $50, net $10,723.
Each preliminary estimate belongs to its own route. Federal medical is zero. Column A deducts $20,136, leaving
$184,364 federally taxable and $36,845.36 federal tax. Column B deducts $20,723, leaving $183,777 and $36,704.48.
Federal alone favors B by $140.88. **A wins overall**, $46,981.36 versus $47,427.48. [Worksheet H][nj]

For the second owner at the same wages, the bill is $100, mortgage interest $20,000 and medical expenses zero.
Line 39 is $203,500. Column A saves $100 × 6.37% = $6.37, and column B saves $50. B's state liability is
$2,651.25 + 6.37% × ($203,500 − $75,000) − $50 = $10,786.70. The $10,836.70 before that credit and $889.98
of payroll contributions give $11,726.68 paid. Federal taxable income is $204,500 − $20,000 − $100 −
$11,726.68 = $172,673.32. Federal tax of $34,039.5968 brings the score to $44,826.2968.
The deduction route pays $43.63 more state tax and deducts $6.37 less federally. [NJ return and rate schedule][nj]

At $41,160 with a $1,336 property bill, the exemption leaves $40,160 before Worksheet H. Column A taxes $38,824
at $542.50 + 3.5% × $3,824 = $676.34. Column B gives $717.50 + 5.525% × $160 − $50 = $676.34. Federal standard
leaves $25,060 taxable. Federal tax is $1,240 + 12% × ($25,075 − $12,400) = $2,761. Both scores are $3,437.34.
The selected return uses column A, the first route in worksheet order. [Worksheet H][nj]

**New York, independent elections.** At $100,000, $5,000 cash gifts clear a $500 federal floor. Add $20,000
mortgage interest and $1,000 property tax. NY removes the line 5 income payment, leaving a $25,500 state deduction
in both passes. Tax on $74,500 is $586 + 5.4% × ($74,500 − $13,900), rounded to $3,858. City income tax at 1%
is $1,000. Including $411.91 paid leave and $31.20 disability gives a $5,301.11 payment and $69,198.89 federally
taxable. Federal tax is $9,931 and the score is **$14,789**. NY standard deducts $8,000 and taxes $92,000 at
$4,191 + 5.9% × ($92,000 − $80,650), rounded to $4,861. Its $6,304.11 payment leaves $68,195.89 federally
taxable. Federal tax falls to $9,711 but the combined score rises to $15,572.
[NY schedules][ny] · [IRS table][pilot-1040]

At the same wages with $10,000 gifts alone and zero local tax, NY deducts $9,500 and taxes $90,500 at
$4,191 + 5.9% × $9,850 = $4,772 rounded. Federal standard plus the $1,000 nonitemizer gift allowance exceeds
$9,500 + $4,772 + $443.11. Taxable income is $82,900, the midpoint is $82,925, and federal tax is
round($5,800 + 22% × $32,525) = $12,956. The score is $17,728. Both NY gift cases need federal data in both passes.

**Massachusetts.** The federal itemizer earns $150,000, gives $8,000 and pays $18,000 mortgage interest and
$1,000 property tax. MA's return uses the no-deduction election code and separately deducts $2,000 capped employee
FICA and $8,000 state-eligible gifts. After its $4,400 exemption, 5% × $135,600 = $6,780. Federal charity is
$8,000 − $750 = $7,250. Subtracting it, mortgage, property and $6,780 from wages leaves $116,970.
Federal tax of $20,670.80 gives $27,450.80 combined. [MA base and charity][ne] · [MA Form 1][ma]

**Iowa, provisional federal taxable base.** From $150,000 wages subtract $20,000 mortgage interest. Iowa's first
tax is 3.8% × $130,000 − $40 personal credit = $4,900. Add $1,500 local tax. P5 deducts the fixed $6,400 and
the mortgage, leaving $123,600 federally taxable and $22,262 federal tax. Final Iowa tax is
3.8% × $123,600 − $40 = $4,656.80. The score is $28,418.80. Feeding final state tax back would reduce the payment
to $6,156.80. [Iowa rate][ia-rate] · [Iowa credit, §422.12][ia-credit]

**Alabama, federal subtraction.** The $150,000 worker deducts $20,000 mortgage interest, $11,475 FICA and a
$1,500 exemption on the AL return. With no federal subtraction, $117,025 yields
round($4,958 + 5% × $17,025) = $5,809. Federal tax on $150,000 − $20,000 − $5,809 = $124,191 is $22,403.84.
AL now subtracts $22,404. The $94,621 state base uses the $94,650 band midpoint, giving
round($500 × 2% + $2,500 × 4% + $91,650 × 5%) = $4,693. The combined score is $27,096.84. [AL Form 40][al]

**District of Columbia, refunds and spouse allocations.** The childless $10,000 worker owes zero before credits.
Federal EITC is $664. The DC childless phase-in, $10,000 × 7.65%, exceeds the $664 federal maximum. The worker
is below the DC phaseout. Two refunds give a signed score of −$1,328 and zero estimated payment. The DC credit
requires federal parameters through the credit factory. [DC EITC worksheet][p6c]

For spouses earning $300,000 and $150,000, federal standard leaves $417,800 taxable. Joint schedule tax is
$82,048 + 32% × ($417,800 − $403,550) = $86,608. DC permits all 30,001 splits of the $30,000 standard deduction.
Giving it all to the higher earner yields state bases of $270,000 and $150,000. The DC brackets give
$19,650 + 9.25% × $20,000 = $21,500 and $3,500 + 8.5% × $90,000 = $11,150. Moving dollars to the lower earner
increases the unrounded tax by 0.75% of the transfer. Rounding either unit can tie this integer minimum.
The joint DC return taxes $420,000 at $35,375. The winning combined score is $119,258. [DC rates][dc]
· [Calculation J and filing candidates][p6a]

**Mississippi, combined return.** Joint filers share a $4,600 standard deduction and $12,000 personal exemption.
At $80,000/$20,000 wages, assign $6,600 of that pool to the first spouse and $10,000 to the second. After each
column's $10,000 zero band, MS taxes $63,400 × 4% = $2,536. At $60,000/$12,000, assign $14,600/$2,000. MS taxes
$35,400 × 4% = $1,416. The ordinary joint return gives 4% × ($72,000 − $16,600 − $10,000) = $1,816.
In both cases federal standard deducts $32,200. At the respective $67,825 and $39,825 table midpoints, joint tax
is $2,480 plus 12% of the excess over $24,800, giving $7,643 and $4,283. The scores are $10,179 and $5,699.
[MS spouse allocations][sc] · [State schedules][p6b] · [Federal tax table][p5]

With $39,875 mortgage interest on the $80,000/$20,000 return, the MS itemized deduction and exemptions total
$51,875. Assign $41,875/$10,000 to leave $38,125/$10,000 taxable. MS costs $1,125. Federal taxable income
is $59,000 and its $59,025 midpoint gives $6,587, or $7,712 combined. Move $25 of the pool to the second spouse.
MS now taxes ($38,150 − $10,000) × 4% = $1,126. Federal taxable income falls to $58,999, the midpoint to
$58,975 and tax to $6,581. The winning score is $7,707. The next $50 table step could save only another $6.
[MS spouse allocations][sc] · [Federal tax table][p5]

**Nebraska, final deduction changes.** At $650,000 wages, the excess over the single §68 threshold is $9,400.
The $15,000 mortgage exceeds that excess. The itemized reduction is $9,400 × 2/37 = $508.108108 in both passes.
Provisional NE itemization rounds to $14,492, above the $8,850 standard. Its fixed payment is
$1,514.58 + 4.55% × ($650,000 − $14,492 − $39,900) − $176 = $28,438.744. Federal SALT phases down to $10,000.
Final federal taxable income is $650,000 − ($15,000 + $10,000 − $508.108108) = $625,508.108108.
Federal tax is $58,448 + 35% × ($625,508.108108 − $256,225) = $187,697.087838. NE removes the uncapped payment,
leaving zero itemized deduction. Final standard yields $1,514.58 + 4.55% × ($641,150 − $39,900) − $176
= $28,695.455. The combined score rounds to **$216,392.54**. Federal standard costs $219,329.71 combined.
The review's $216,214.71 omits the §68 reduction. [26 USC §68][s68] · [NE base][mw] · [NE brackets][p6b]

**Oklahoma, Schedule 511-D.** At $150,000 wages, $100,000 spending × 10% gives $10,000 sales tax. Include
$11,000 mortgage interest for $21,000 federal itemization. Federal tax on $129,000 is $17,966 + 24% × $23,300
= $23,558. Both state passes exclude the $10,000 sales tax, leaving an $11,000 deduction. The $1,000 exemption
leaves $138,000 taxable. OK tax is round(2.5% × $1,150 + 3.5% × $2,300 + 4.5% × $130,800) = $5,995.
The test checks the preliminary payment, final excluded sales, final liability and $29,553 score.
[Schedule 511-D][sc] · [Oklahoma brackets and rounding][p6b]

**Split runtime in #524.** MS credits and DC household refunds are invariant across spouse shares. With a stable
state deduction pool, standard and sales-tax federal elections need only the lowest preliminary state liability.
PR #524 priced each distinct income-tax payment and retained individual DC routes when §68 could change the pool.
One Node 26 run per revision, excluding fixture loading, gave the following durations.

| Household | Reviewed head | Revised |
| --- | ---: | ---: |
| DC $300,000/$150,000 | 4.048 s | 0.063 s |
| MS $80,000/$20,000 | 6.245 s | 0.103 s |
| MS $60,000/$12,000 | 5.845 s | 0.114 s |

### DC spouse splits and §68 (#528)

**Ordinary returns.** An independent worksheet enumerated the joint return and every whole-dollar Calculation J
allocation under each federal election. It used the D-40 booklet's printed table entries through $100,000 and
Calculation I above it. The federal return used the 2026 joint schedule or the draft Form 1040 tax table.
All five households have zero local tax, sales tax and credits. [D-40, pp. 20–21 and 93–102][d40] ·
[Schedule S, Calculation J][schedule-s] · [IRS Table 1][rp] · [Draft Form 1040 instructions][federal-table]

- **$120,000/$40,000, $30,000 mortgage.** Calculation F leaves $30,000 − 5% × ($160,000 − $100,000) = $27,000.
  Shares of $26,951/$49 leave $93,049/$39,951 taxable. The printed rows charge $6,306 + $2,199 = $8,505.
  Both passes use that pool. Income-tax SALT leaves $160,000 − $30,000 − $8,505 = $121,495 federally taxable.
  Federal tax is $11,600 + 22% × ($121,495 − $100,800) = $16,152.90. The score is **$24,657.90**.
- **$60,000/$30,000, with and without a $25,000 mortgage.** DC standard shares of $19,801/$10,199 give bases
  of $40,199/$19,801 and table taxes of $2,211 + $990 = $3,201. Federal standard leaves $90,000 − $32,200 = $57,800.
  The $57,825 midpoint gives $2,480 + 12% × ($57,825 − $24,800) = $6,443. Both households score **$9,644**.
  Their best income-tax itemizations cost $10,382 and $14,792 respectively.
- **$150,000/$50,000, no mortgage.** DC standard shares of $29,995/$5 leave $120,005/$49,995.
  Calculation I gives round($3,500 + 8.5% × $60,005) = $8,600. The other spouse's printed row adds $2,848.
  Federal standard leaves $167,800 taxable. Federal tax is $11,600 + 22% × $67,000 = $26,340.
  Adding the $11,448 state liability gives **$37,788**. [DC 2026 standard deduction][dc-standard]

**$900,000/$300,000, $60,000 mortgage, $5,000 property.** AGI exceeds the joint 37% threshold by
$1,200,000 − $768,700 = $431,300. The full itemized amount therefore enters §68. Before income-tax SALT, the
reduction is $65,000 × 2/37. Calculation F gives round($65,000 × 35/37) − 5% × ($1,200,000 − $100,000) = $6,486.
Every split pays more than enough to reach the $10,000 federal SALT floor. Final federal taxable income is
$1,200,000 − $70,000 × 35/37 = $1,133,783.783784. Federal tax is $206,583.50 + 37% of the excess over $768,700
= $341,664.50. Tentative minimum tax on $1,140,000 AMTI less a $70,200 exemption is
26% × $244,500 + 28% × $825,300 = $294,654. [26 USC §68][s68] · [SALT limitation][s164] · [IRS Table 1][rp]

Final Calculation F gives round($70,000 × 35/37 − $10,000 + $5,000) − $55,000 = $6,216.
For first share x and second share y, Calculation I gives round($42,775 + 9.75% × ($400,000 − x))
and round($19,650 + 9.25% × ($50,000 − y)). Summing those rounded lines for x from $0 through $6,216,
the first minimum is x = $6,026. Preliminary y = $460 gives $81,187 + $24,232 = $105,419 paid.
Final y = $190 gives $81,187 + $24,257 = $105,444 owed and a combined **$447,108.50**.
Sales itemization retains the $6,486 pool and costs $343,414.50 + $105,417 = $448,831.50.
Federal standard costs $354,250.50 + $103,125 = $457,375.50. [D-40 Calculation I][d40] · [Schedule S][schedule-s]

**Pruning proof.** Within a stable pool, an extra d dollars of state liability increases the payment by at most d
after the refund floor and reduces federal taxable income by at most d after the SALT cap. AMT excludes SALT.
AGI-based credit entitlements stay fixed, and liability limits can only reduce the federal savings. On a continuous
schedule segment the saving is at most r × d for top federal rate r. Within one covered federal table band of width w,
the two lookup midpoints can differ by at most d + w. Rounding their taxes to dollars adds at most $1 to the saving.
A split with d > (r × w + 1) / (1 − r) thus loses to the minimum-cost split. The strict comparison retains ties.
The search prices the largest payment to check credit coverage at the lowest taxable income. Across brackets, bands
or gaps in the bounding data it prices every distinct payment. Calculation J reuses each spouse's P6b schedule only
inside a verified D-40 table row. A missing $59,950 DC row endpoint still makes the election incomplete.
For the $60,000/$30,000 mortgage case, shares $100/$24,900 give $3,495 + $205 = $3,700 paid. A missing federal row
at $90,000 − $25,000 − $3,700 = $61,300 also leaves the result incomplete. [D-40][d40] · [Federal table][federal-table]

**Differential check.** A temporary exhaustive build priced every legal spouse allocation through both passes.
For MS it indexed final bases by unit, deduction and exemption to avoid a quadratic replay of the same enumeration.
The final MS bases depend on fixed household facts and federal AGI across these splits. The complete result objects
matched for the four timed DC households, the §68 case and all 16 original core goldens, including tied shares.

Median time for one DC result across three fresh Node 26.13.0 processes per revision, excluding fixture loading.
Federal calls count reads of the AMT rate boundary in a separate run. The two households without a mortgage
spent most of their time repeatedly looking up DC rows even before #528.

| DC wages | Mortgage | Before #528 | After #528 | Federal calls, before → after |
| --- | ---: | ---: | ---: | ---: |
| $120,000/$40,000 | $30,000 | 7.158 s | 0.225 s | 692 → 17 |
| $60,000/$30,000 | $25,000 | 7.873 s | 0.176 s | 217 → 47 |
| $60,000/$30,000 | $0 | 2.745 s | 0.080 s | 15 → 15 |
| $150,000/$50,000 | $0 | 1.424 s | 0.063 s | 15 → 15 |

Five temporary mutations failed their targeted tests. Treating the §68 pool as stable selected sales SALT
at $448,831.50. Pricing every distinct payment hit the 50-call federal budget. Rescanning the DC table on
every split hit 5,000 table reads. Assuming uniform bins without checking the published endpoints hid the
$59,950 gap. Keeping only the minimum state payment lost the $1,126 MS federal table crossover.

### PR #530 review cases

The review adds two scored households to the 21 core goldens and two targeted coverage-gap cases.

**MS, $110,000/$40,000 and $47,167 mortgage.** Assigning the $12,000 exemption to the second spouse and splitting
the mortgage $29,163/$18,004 leaves $80,837/$9,996 taxable. The two columns owe round(4% × $70,837) + $0 = $2,833.
Federal taxable income is $150,000 − $47,167 − $2,833 = $100,000. The joint worksheet gives
12% × $100,000 − $496 = $11,504, for $14,337 combined. Moving $25 of the mortgage deduction to the second spouse
leaves $80,862/$9,971. The payment becomes round(4% × $70,862) = $2,834. At $99,999 the last joint table row
charges $11,501, giving **$14,335**. Reaching the next $6 federal saving would cost another $50 in state tax.
The continuous-cutoff mutation chose $2,833 and failed the payment assertion. [MS exemptions and rates][ms-rates] ·
[Draft 1040 tax table and worksheet, pp. 83–84][federal-table]

**DC, $130,000/$3,000 and no itemized expenses.** Of the $30,000 standard deduction, allocating $29,995/$5 leaves
$100,005/$2,995 taxable. Calculation I gives round($3,500 + 8.5% × $40,005) = $6,900 and the other spouse's
$2,950–$2,999 row adds $119. The $100,000 singleton itself charges $6,901. Moving one more dollar from the first
spouse to the second raises the first base to $100,006 and its rounded tax to $6,901. Federal standard leaves
$133,000 − $32,200 = $100,800, taxed at 12% × $100,800 − $496 = $11,600. The combined score is **$18,619**.
Extending the singleton's cache through $100,049 selected a $7,021 payment and scored $18,621.
[D-40 table and Calculation I][d40] · [Federal worksheet][federal-table]

**DC, missing $5,999 endpoint.** For the $60,000/$30,000 standard household, shares of $5,999/$24,001 leave
$54,001/$5,999. The published $5,950–$5,999 row charges $239. Shortening its upper endpoint to $5,998 leaves
the second spouse outside every row. The test requires the missing-row gap and an unranked result.
Skipping the upper-end check reused the $239 charge and reported complete income tax. [D-40 table][d40]

**DC, six children and missing payroll.** Wages are $70,400/$99, mortgage interest is $39,659, and all six
children qualify for the child tax credit with EITC flags off. Giving the mortgage deduction to the first spouse
leaves $30,741/$99, taxed at $1,644 + $3 = $1,647. Federal taxable income is $70,499 − $39,659 − $1,647 = $29,193.
The joint table charges $3,005. Unused child credit is 6 × $2,200 − $3,005 = $10,195, which the earned-income
calculation of 15% × ($70,499 − $2,500) = $10,199.85 covers.

Giving the deduction to the second spouse leaves $70,400/$0. The largest payment is $4,385. Federal taxable
income falls to $26,455, where the joint table charges $2,681. Unused credit is now $13,200 − $2,681 = $10,519.
Schedule 8812 line 17 caps that at 6 × $1,700 = $10,200. Line 20 falls $0.15 short, so Part II-B requires employee
Social Security and Medicare taxes. Missing federal payroll leaves a `federal-social-security` gap in income-tax
scoring. Inferring the endpoint without pricing the largest payment instead reported complete income tax.
[Schedule 8812, Parts II-A and II-B][form-8812] · [Federal table][federal-table] · [D-40 table][d40]

## Pilot comparison for #521

The two scenarios in [households.json][pilot-households] each run once through `calculateHousehold` for CA, TX and NY.
They use the whole pilot columns pinned at `d91273f` and the sourced IT-213 and IT-214 credit supplements from P6c.
CA and NY record a verified zero federal income tax subtraction. P6d now returns zero for that program before reading
federal credit details. The preliminary pass always disables the subtraction. Missing final inventory preserves the
collector's reason. A CA program ending November 30 still gives preliminary zero. The final pass reports the
partial-year gap and leaves yearly tax null. [Pilot data manifest][pilot-inputs] · [NY credit supplements][p6c]

### New York owner

The single worker earns $101,000 and pays a $1,000 Section 125 premium, leaving $100,000 of AGI and FICA wages.
Social Security is $6,200 and Medicare is $1,450. Additional Medicare is zero. CA SDI is 1.3% × $100,000 = $1,300.
NY paid leave is the smaller of 0.432% × $101,000 and $411.91. Disability is 52 × $0.60 = $31.20 under the pilot's
equal-week assumption. TX has zero employee state payroll. The $1,000 premium is reported separately.
[IRS Publication 15][pilot-fica] · [State payroll sources and wage bases][pilot-payroll]

Under the state-plan assumption, Schedule A line 5a includes mandatory contributions to the CA and NY disability
funds and to NY paid family leave. Revenue Ruling 2025-4 treats employee payments into a state PFML fund as state
income tax under §164(a)(3). Each federal income-tax itemizer includes the applicable P7 amounts in its fixed payment.
The yearly ledger charges payroll once. [Schedule A instructions, line 5a][schedule-a] · [Rev. Rul. 2025-4][pilot-pfml]
· [FTB 5130, p. 43][pilot-ca-manual]

- **NY.** IT-196 retains the $18,000 mortgage interest and $4,000 actual property bill. Tax on $78,000 is
  round($586 + 5.4% × ($78,000 − $13,900)) = $4,047. Entered city tax is 1% × $101,000 = $1,010.
  Line 5a is $4,047 + $1,010 + $411.91 + $31.20 = $5,500.11. Federal taxable income is
  $100,000 − $22,000 − $5,500.11 = $72,499.89. The single IRS row starting at $72,450 gives $10,657.
  **Itemizing on both returns costs $15,714.** Taking NY's $8,000 standard deduction instead gives
  round($4,191 + 5.9% × ($92,000 − $80,650)) = $4,861. The $6,314.11 payment leaves $71,685.89 federally taxable,
  reducing federal tax to $10,481. This saves $176 federally but costs $814 more at state level, or **$16,352**
  combined. [IT-196 instructions][pilot-it196] · [IT-2105-I p. 10][ny] · [Draft IRS tax table][pilot-1040]
- **CA.** The ACS estimate on the same home is $400,000 × 54,829,879,700 / 7,787,652,183,800 = $2,816.246972.
  The state itemizes $18,000 + $2,816, leaving $79,184. The single FTB row gives $3,683 before the $158 personal
  exemption credit, or $3,525 due. Adding SDI gives $4,825 on line 5a, above the $1,798 sales allowance.
  $100,000 − $18,000 − $2,816.246972 − $4,825 = $74,358.753028. Federal tax is $11,075 and the score is $14,600.
  [2026 FTB table][pilot-ca-table] · [FTB 5130, pp. 15 and 26][pilot-ca-manual] · [Draft IRS tax table][pilot-1040]
- **TX.** The owner bill is $400,000 × 36,455,740,200 / 2,927,719,252,700 = $4,980.769951.
  State and local income tax are zero. Schedule A sales tax of $1,640 brings the deduction to
  $18,000 + $4,980.769951 + $1,640. Federal taxable income of $75,379.230049 gives $11,295 combined.
  [Texas Comptroller tax guide][pilot-tx] · [Schedule A][schedule-a] · [Draft IRS tax table][pilot-1040]

Spending of $20,000 times the estimated combined rates of 8.99% (CA), 8.20% (TX) and 8.54% (NY) gives shopper tax
of $1,798, $1,640 and $1,708. County tax is zero throughout, as is city tax outside NY. Driving uses
10,000 miles × 1.609344 km/mile × 8 L/100 km ÷ 3.785411784 L/US gallon = 340.114966 US gallons.
The federal rate is $0.184/gallon. CA's day-weighted rate is
[181 × (.612 + .020 + .096/42) + 184 × (.634 + .020 + .099/42)] / 365.
TX charges $.20/gallon. NY uses $.08 + $.158 + $.0005 + $.1375/42, including the carried spill fee.
Federal fuel is $62.58. State fuel is $219.51, $68.02 and $82.23 respectively.
[ACS, sales, conversions and fuel sources][p8a]

Adding the income score, $7,650 FICA, state payroll, sales, property and both fuel charges gives yearly tax of
**$28,446.34 in CA, $25,696.37 in TX and $29,659.92 in NY**. The 2026 draft Form 1040 instructions permit
retaining cents. The pilot does so for computed federal payments and taxable income. The IRS also permits rounding
all federal return and schedule amounts to whole dollars, summing cents before rounding each line. Under that option
NY line 5a becomes $5,500 and taxable income becomes $72,500. The next IRS row charges $10,668, adding $11 to both
the income score ($15,725) and the yearly ledger ($29,670.92). [Form 1040 rounding and tax table][pilot-1040]

### Texas renting family

Spouses earn $64,000 and $40,000. The first spouse pays a $4,000 Section 125 family premium and defers $5,000
to a traditional 401(k). Joint AGI is $95,000. FICA wages total $100,000, again giving $6,200 Social Security
and $1,450 Medicare. All three federal returns take the $32,200 standard deduction. The $62,800 joint table row
gives $7,043. The eight-year-old's $2,200 child credit leaves $4,843 federal income tax. The premium is a separate
$4,000 family cost in each state. [Draft IRS tax table][pilot-1040] · [2026 federal adjustments][rp]

- **CA.** Subtract the $11,800 joint standard deduction. The $83,200 FTB table entry is $2,013. Subtract
  $316 for the spouses, $491 for the child and $120 for a qualifying year of paid rent at $1,500/month.
  State tax is $1,086. With $4,843 federal, $7,650 FICA, $1,300 SDI and $12,000 × 8.99% sales, yearly tax
  is **$15,957.80**. [FTB table][pilot-ca-table] · [FTB 5130, pp. 15 and 37][pilot-ca-manual]
- **TX.** There is no state, county or city wage tax or employee state payroll. The $4,843 federal return,
  $7,650 FICA and $12,000 × 8.20% sales give **$13,477**. [Texas Comptroller tax guide][pilot-tx]
- **NY.** Subtract the $16,050 standard deduction and $1,000 dependent exemption. On $77,950 the joint schedule
  gives round($1,174 + 5.4% × ($77,950 − $27,900)) = $3,877. Subtract the $500 Empire State child credit.
  City tax is this family's [own weighted return](p1180.md), $1,084.543689.
  The preliminary payment is $3,877 + $1,084.543689 + W(290, 0) = $5,086.005706 before school credits.
  The score uses $3,377 plus local and $4,843 federal.
  Both spouses are below the PFL cap, so contributions total $104,000 × 0.432% = $449.28.
  Disability is 2 × 52 × $0.60 = $62.40.
  Add $7,650 FICA and $12,000 × 8.54% sales for **$18,491.02** yearly. Both households are below the NY AGI
  recapture threshold. [IT-2105-I][ny] · [Empire State child credit][pilot-child] · [Local-rate estimate][p8a]

The renter pays zero direct property tax and drives zero miles. The original NY pilot lacks IT-214 refundability
for the owner and the IT-213 numeric child-age bound for the family. Separate tests use those original records and
require the specific gap, a null yearly total and exclusion from ranking. The owner’s entered city rate
keeps the known subtotal at $14,955.92. The family’s city bill needs the missing return. The subtotal is
$7,650 + $449.28 + $62.40 + $1,024.80 = $9,186.48. [P6c credit data provenance][p6c]

**Both parents after a Form 8332 release.** Use the same joint income and spending for each parent's return.
The release transfers the federal dependent claim and CTC to the noncustodial parent. NY's $1,000 dependent
exemption follows the federal claim. For IT-213, §606(c-1)(1-a)(B)–(D) separately tests the child's relationship,
residence and age, among other qualifications. The eight-year-old meets the support, joint-return and identification
conditions in these examples. Joint AGI of $95,000 is below the $110,000 phaseout. [NY §606][pilot-606] ·
[IT-201-I, item H and line 36][pilot-it201] · [IRS dependent instructions, p. 24][pilot-1040]

| Return | Federal income tax | NY income tax | City tax | Yearly tax with $9,186.48 payroll and sales |
| --- | ---: | ---: | ---: | ---: |
| Custodial parent, 11 months | $7,043 − $0 = $7,043 | $3,931 − $500 = $3,431 | $1,100.089806 | **$20,760.57** |
| Noncustodial parent, 1 month | $7,043 − $2,200 = $4,843 | $3,877 − $0 = $3,877 | $1,085.425885 | **$18,991.91** |

The custodial parent's NY taxable income is $95,000 − $16,050 = $78,950. The joint schedule gives
round($1,174 + 5.4% × ($78,950 − $27,900)) = $3,931. The noncustodial parent's exemption reduces taxable income
to $77,950, giving $3,877 as above. Both returns include $7,650 FICA, $449.28 paid leave,
$62.40 disability and $1,024.80 sales tax. [2026 NY joint schedule, p. 10][ny]

The custodial parent retains the EITC qualifying-child fact after the release even at incomes with zero federal EITC.
The pilot tests NY relationship, age and residence directly. Six months gives $0, seven months gives $500.
For a December newborn, the EITC qualifying-child fact attests to sharing the home for more than half the time
alive. The $1,000 NY credit gives $17,990.13 yearly, including $84 less Yonkers surcharge before weighting. [NY
§606][pilot-606] · [NY §607][pilot-607] · [IRS dependent instructions][pilot-1040]

**Child's share of support.** NY §606(c-1)(1-a)(D)(iv) allows a child to provide at most half of their own support.
Federal EITC eligibility does not test that share. The household input records no share of support, so the pilot
assumes an ordinary dependent child provides at most half. For a 16-year-old living with the joint filers for
11 months, only the EITC qualifying-child flag is set. At $95,000 AGI the modeled NY credit is $500. Yearly tax
is $7,043 federal + ($3,931 NY − $500) + $1,100.089806 city + $9,186.48 other taxes = **$20,760.57**. If the
child actually paid over half from savings, the NY credit would be $0 and yearly tax would be **$21,261.45**.
Both situations have identical household inputs. [NY §606][pilot-606] · [26 USC §32(c)(3)(A)][pilot-32]

### Pilot mutation results

Six isolated mutations each failed an assertion in the original pilot review. The amounts below describe that revision.

| Mutation | Observed failure |
| --- | --- |
| Remove verified-zero dispatch | The final subtraction reported unavailable federal credit detail. |
| Return zero for missing subtraction inventory | The final return lost the collector's coverage gap. |
| Choose the lowest federal tax | The NY owner scored $16,451. The CA owner scored $15,964. |
| Apply home overrides at every destination | The owner's TX income score rose from $11,295 to $12,525. |
| Add employee premiums to yearly tax | Each owner total rose by $1,000 and each family total by $4,000. |
| Omit the Empire State child credit | The NY family's combined income tax rose by $500. |

The follow-up sweep killed nine mutations. Omitting CA SDI gave a $14,886 owner score. Omitting NY paid leave gave
$15,813, and omitting NY disability gave $15,725. Rounding line 5a also selected the $15,725 row. Choosing by federal
tax alone gave $16,352 in NY and $15,678 in CA. Dispatching verified zero before the full-year check ranked the
November-ending CA return. Accepting the federal child flag alone paid $500 on the released claim. Accepting exactly
half a year paid $500 at six months. Removing the birth-year exception lost the December newborn's $1,000 credit.

Four second-review mutations failed. Requiring the federal CTC claim denied the custodial parent's $500 and
raised yearly tax to $21,478.66. Ignoring relationship gave an unrelated household member a $500 credit.
Skipping the missing payroll inventory guard incorrectly completed the NY owner's income tax. Skipping the
required-program check ranked the owner at $29,639.72 ($29,659.92 − $31.20 disability + $11 federal tax).
Each inventory regression requires its own income-tax gap, a null yearly total and exclusion from ranking.

Requiring federal CTC eligibility as evidence of support denied the 16-year-old's $500 NY credit and failed the
ordinary-support regression.

[pilot-households]: ../../../../tests/us/p8b/households.json
[pilot-inputs]: ../../../../tests/us/p8a/inputs/imports.json
[pilot-fica]: https://www.irs.gov/publications/p15
[pilot-payroll]: p7.md#independent-sources
[pilot-1040]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf
[pilot-ca-table]: https://www.ftb.ca.gov/forms/2026/2026-540-taxtable.pdf
[pilot-ca-manual]: https://www.ftb.ca.gov/help/free-tax-help/5130.pdf
[pilot-it196]: https://www.tax.ny.gov/forms/current-forms/it/it196i.htm
[pilot-tx]: https://comptroller.texas.gov/transparency/revenue/docs/96-1774.pdf
[pilot-child]: https://www.tax.ny.gov/pit/credits/empire_state_child_credit.htm
[pilot-pfml]: https://www.irs.gov/pub/irs-drop/rr-25-04.pdf
[pilot-606]: https://www.nysenate.gov/legislation/laws/TAX/606
[pilot-32]: https://www.govinfo.gov/link/uscode/26/32
[pilot-607]: https://www.nysenate.gov/legislation/laws/TAX/607
[pilot-it201]: https://www.tax.ny.gov/forms/current-forms/it/it201i.htm

## Integrated fixtures for #522

The 24 cases run through `calculateHousehold` with 2026 data. Cash inputs are whole dollars. Each scenario holds
unrelated costs at zero. The expectations below use published rates, form lines and independent arithmetic. The
New York cases use the pilot's verified-zero federal subtraction and P6c's sourced credit supplements. Before #529,
all three stopped at the unsupported subtraction program. [Household cases][integrated] · [Pilot inputs][pilot-inputs]

### New York local income and the Texas comparison

The renter earns $100,000. A $2,000 Section 125 premium leaves $98,000 of FICA wages. An $8,000 traditional
401(k) deferral leaves $90,000 of AGI. Both returns take their standard deductions. Federal taxable income is
$73,900, with single table tax of round($5,800 + 22% × ($73,925 − $50,400)) = $10,976. New York taxes $82,000 at
round($4,191 + 5.9% × ($82,000 − $80,650)) = $4,271. Employee FICA is $98,000 × 7.65% = $7,497. New York
also charges capped family leave of min($100,000 × 0.432%, $411.91) and disability of 52 × $0.60 = $31.20.
[IT-2105-I, pp. 8–10][ny] · [Federal tax table][pilot-1040] · [Payroll sources][pilot-payroll]

Yonkers worksheet line 22a gives round(16.75% × $4,271) = $715, or 0.715% of gross pay. Albany has zero local
income tax. Clearing the entry restores the population-weighted estimate. At the pilot's $75,000 benchmark, the
city dollars are ($2,201 × 8,584,629 NYC residents + $563 × 212,603 Yonkers residents) / 20,002,427 NY residents.
Scaling to $100,000 gives $1,267.477120. County tax is zero throughout. For each case, add city tax to $4,271 for
the preliminary payment, then add $10,976 for the income score. The Yonkers score is $15,962. Adding employee
payroll gives $23,902.11 in yearly tax. Texas uses its own zero local rate and totals $10,976 + $7,497 = $18,473.
[Yonkers surcharge][ny] · [Census population estimates][fixture-population] · [Local rate derivation][p8a]

### Texas itemization and SALT

At $150,000 single wages, the $16,100 standard deduction leaves $133,900 taxable. Federal tax is
$17,966 + 24% × ($133,900 − $105,700) = $24,734. The owner pays $15,000 mortgage interest and a zero property
bill. The $17,600 shopping basket at 6.25% costs $1,100 in tax. Actual eligible sales of $1,099 leave itemization
$1 below standard. At $1,101, itemization saves $0.24, bringing federal tax to $24,733.76. Entering zero restores
standard. Clearing the actual expense restores the $1,100 estimate and an exact tie, which selects standard.
Every yearly total includes $1,100 shopper tax and $11,475 FICA ($150,000 × 7.65%), regardless of the election.
[2026 draft Schedule A, lines 5a and 8][fixture-schedule-a] · [2026 rate schedules][rp]
· [Texas sales tax][fixture-tx-sales]

The high-income owner pays $45,000 property tax and $12,000 eligible mortgage interest. Allowed SALT is the larger
of $10,000 and $40,400 − 30% × max(0, MAGI − $505,000). At $505,000, the allowance is $40,400. At $505,010 it
falls to $40,397. At $550,000 it is $26,900, and $10 of added wages from $606,330 to $606,340 takes it from
$10,001 to the $10,000 floor. Mortgage plus SALT exceeds standard throughout. The income and sales routes tie
on property alone. The first itemized route uses income tax. [26 USC §164(b)(7)][s164] · [2026 limits][fixture-salt]

For each wage W, taxable income is W − $12,000 − allowed SALT. Apply $58,448 + 35% × (taxable − $256,225).
At $550,000 that gives $147,654.25. For AMT, start at W − $12,000 and subtract the $90,100 exemption reduced
by half of AMTI above $500,000. Apply 26% on the first $244,500 and 28% above. Tentative minimum tax at $550,000
is $125,842 and stays below regular tax at each tested wage. The ledger charges the full property bill plus
6.2% × $184,500, 1.45% × W and 0.9% × (W − $200,000). At $550,000 the total is $215,218.25.
[Federal and AMT schedules][rp] · [Form 6251][fixture-amt] · [Employee FICA][pilot-fica]

### Texas housing and driving

For the $150,000 worker, standard tax plus FICA is $36,209. An entered $20,000 owner bill makes itemization win.
Federal tax falls to $17,966 + 24% × ($130,000 − $105,700) = $23,798 and the total becomes $55,273. Entering zero
leaves $36,209. Clearing the bill restores the ACS estimate. Texas state row 48 in tables B25077, B25090 and
B25082 gives $318,100 × $36,455,740,200 / $2,927,719,252,700 = $3,960.957304. Standard still wins. For a renter,
$1,100 × 8 qualifying months = $8,800 of rent, direct property tax is zero and yearly tax is $36,209.
[ACS 2025 one-year estimates][fixture-acs] · [Schedule A, line 5b][schedule-a] · [Texas housing assumptions][p8a]

At 12,500 miles and 8 L/100 km, consumption is 12,500 × 1.609344 × 8 / 100 / 3.785411784 = 425.143707 US gallons.
Federal tax adds $78.226442 at $0.184/gallon and Texas tax adds $85.028741 at $0.20/gallon. Clearing efficiency
restores the 9 L/100 km proxy, multiplying gallons and both taxes by 9/8. With a missing state fuel rate the
gasoline vehicle has a known subtotal of $36,287.226442, null yearly tax and no ranking. The EV travels the same
distance at zero L/100 km. Its known zero gallons resolves both taxes to zero and the total to $36,209.
[NIST units][fixture-units] · [EIA federal rate][fixture-eia] · [Texas fuel rate][fixture-fuel] · [Fleet proxy][p8a]

### Joint payroll and health

Spouses earn $80,000 and $207,471. The higher earner pays the $7,471 KFF family default once through Section 125,
leaving $200,000 of FICA wages. A $10,000 traditional deferral reduces that worker's income wages to $190,000.
The first worker's $5,000 Roth deferral leaves both bases at $80,000. The Texas couple has $237,800 taxable after
the $32,200 joint standard deduction. Tax is $35,932 + 24% × ($237,800 − $211,400) = $42,268. Social Security is
6.2% × ($80,000 + $184,500) = $16,399. Medicare is 1.45% × $280,000 = $4,060 plus 0.9% × $30,000 = $270.
The ledger totals $62,997 and reports the $7,471 worker payment separately.
[KFF worker contributions][fixture-kff] · [Section 125][fixture-fringe] · [401(k) plans][fixture-retirement]
· [SSA taxable maximum][fixture-ssa] · [Additional Medicare][fixture-medicare] · [Joint tax schedule][rp]

Both an explicit zero premium and a $3,000 after-tax premium leave $287,471 of Medicare wages and $245,271 of
taxable income. The after-tax payment is below the 7.5% medical floor. Federal tax is $44,061.04. Social Security
remains capped per worker. Medicare is $4,168.3295 plus $337.239, giving yearly tax of $64,965.6085. The health
ledger distinguishes the two payments. [Schedule A medical expenses][schedule-a] · [Payroll rates][pilot-fica]

### Alaska local sales with incomplete coverage

A $50,000 Texas renter enters $20,000 taxable spending and a zero home sales rate. The Texas bar totals $3,823
federal income tax (the $33,925 table midpoint) plus $3,825 FICA. The same spending in Alaska produces
$20,000 × (0% state + 1.82% average local) = $364 in shopper tax and a $364 estimated sales deduction.
The three sales rates come from the [pinned Alaska collector][fixture-ak-input]. The P7 projection supplies
employee UI of 0.5% × $50,000 = $250. Its local-income inventory is missing. The known subtotal is
$3,825 + $250 + $364 = $4,439. Income scoring and ranking remain incomplete.
[Alaska Tax Facts][fixture-ak] · [Published sales averages][fixture-sales] · [2026 Alaska UI rates][fixture-ui]

### Fixture mutation results

All 24 cases passed on the merged engine. The suite rejected each of these 11 temporary changes in a separate
copy, and all 24 passed again after restoration.

| Changed behavior | Fixture that failed |
| --- | --- |
| Subtract the traditional deferral from local gross wages | Yonkers surcharge |
| Replace the winner on an equal income score | Cleared eligible sales at the $16,100 tie |
| Ignore entered eligible sales | $1,101 crossover |
| Disable the SALT phase-down | $505,010 MAGI |
| Remove the SALT floor | $606,340 MAGI |
| Charge owner tax to renters | Eight qualifying rent months |
| Convert litres to imperial gallons | 12,500-mile gasoline vehicle |
| Require a published gasoline rate for an EV | Zero consumption with missing state rate |
| Assign the default premium to both workers | Joint family default |
| Subtract the traditional deferral from Social Security wages | Joint worker wage bases |
| Use the statewide sales rate alone | Alaska's $364 local sales tax |

[integrated]: ../../../../tests/us/p8b/fixtures-integrated.json
[fixture-ak-input]: https://github.com/yuorme/tax-visualizer/blob/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/data/us/2026/west/AK.yaml
[fixture-population]: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_36.csv
[fixture-tx-sales]: https://comptroller.texas.gov/taxes/sales/
[fixture-schedule-a]: https://www.irs.gov/pub/irs-dft/f1040sa--dft.pdf#page=2
[fixture-salt]: https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es
[fixture-amt]: https://www.irs.gov/forms-pubs/about-form-6251
[fixture-acs]: https://www2.census.gov/programs-surveys/acs/summary_file/2025/table-based-SF/data/1YRData/
[fixture-units]: https://www.nist.gov/system/files/documents/2023/01/30/appc-23-HB44.pdf
[fixture-eia]: https://www.eia.gov/tools/faqs/faq.php?id=10&t=10
[fixture-fuel]: https://comptroller.texas.gov/taxes/fuels/gasoline.php
[fixture-kff]: https://www.kff.org/health-costs/2026-employer-health-benefits-survey/
[fixture-fringe]: https://www.irs.gov/pub/irs-prior/p15b--2026.pdf
[fixture-retirement]: https://www.irs.gov/taxtopics/tc424
[fixture-ssa]: https://www.ssa.gov/oact/cola/cbb.html
[fixture-medicare]: https://www.irs.gov/taxtopics/tc560
[fixture-ak]: https://www.commerce.alaska.gov/web/dcra/officeofthestateassessor/alaskataxfacts
[fixture-sales]: https://taxfoundation.org/data/all/state/sales-tax-rates/
[fixture-ui]: https://labor.alaska.gov/estax/2026-experience-rates.html

## Mutation sweep

Each temporary edit ran against the normal household entry point. The original implementation was restored.

| Mutation | Observed failure |
| --- | --- |
| Compare federal net tax alone | NY chose state standard. NJ selected the $10,723 credit route. |
| Feed final liabilities back through P5 and the final state pass | IA used $6,156.80, AL $4,693. |
| Omit federal data from the final state base | NY reported missing charitable parameters. MA reported missing FICA data. |
| Add worker premiums to the score | TX scored $25,038, exceeding the worksheet by $1,000. |

The review sweep repeated those four checks and caught ten more mutations:

| Mutation | Observed failure |
| --- | --- |
| Match MS unit IDs alone | The $80,000/$20,000 household paid $2,800 and the $60,000/$12,000 household paid $1,816. |
| Match MS deductions but ignore exemptions | The first household paid $2,616 and the second paid $1,816. |
| Limit final state elections to the provisional choice | NE reverted to federal standard. |
| Disable split pruning | DC exceeded the bound of 2,000 federal calculations. |
| Keep only the lowest state tax under income-tax SALT | MS chose the $1,125 payment at the federal table boundary. |
| Supply zero sales tax in the preliminary state pass | OK's payment fell from $5,995 to $5,725. |
| Supply the income payment for final sales itemization | OK's final state tax fell from $5,995 to $5,815. |
| Ignore missing local income tax | The TX return reported complete income tax. |
| Replace the winner on equal scores | NJ selected the column B credit on the tie. |
| Mark both income lines calculated | TX lost estimated provenance on its federal and state lines. |

[golden]: ../../../../tests/us/p8b/core-elections.json
[p5]: p5.md
[p6a]: p6a.md
[p6c]: p6c.md
[p8a]: p8a.md
[west]: p6a-w.md
[ne]: p6a-ne.md
[nj]: p6-nj-housing.md
[rp]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[schedule-a]: https://www.irs.gov/instructions/i1040sca
[ny]: https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf
[ma]: https://www.mass.gov/doc/2025-form-1-instructions/download
[al]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf
[ia-rate]: https://revenue.iowa.gov/press-release/2025-10-21/idr-announces-2026-individual-income-tax-and-interest-rates
[ia-credit]: https://www.legis.iowa.gov/docs/code/2026/422.12.pdf
[dc]: https://code.dccouncil.gov/us/dc/council/code/sections/47-1806.03
[dc-standard]: https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes
[d40]: https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_D40_Book_082026_v1.pdf
[schedule-s]: https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_Schedule_S_0002_030526.pdf
[s164]: https://uscode.house.gov/us/usc/119-124/t26/s164/
[federal-table]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf
[s68]: https://uscode.house.gov/us/usc/119-124/t26/s68/
[ms-rates]: https://www.dor.ms.gov/general-information
[form-8812]: https://www.irs.gov/pub/irs-prior/f1040s8--2026.pdf
[p6b]: p6b.md
[sc]: p6a-sc.md
[mw]: p6a-mw.md

## Virginia household filing and credits (#480)

The [2026 household cases][va480-households] run the joint and independent arrangements through both state passes.
Each separate return contributes its positive preliminary liability to estimated taxes paid. The score includes
both signed final balances. The fixture joins the regional projections and uses the core fixture's inapplicable
federal subtraction. The unmerged South Atlantic collector represents the same zero with a Virginia-specific
program ID that the current P6d dispatcher does not recognize. All pre-#480 golden expectations are preserved.

- **$70,000/$30,000.** The schedule above $17,000 is $720 + 5.75% of the excess. The separate bases
  $60,320/$20,320 therefore produce $3,211/$911, or $4,122 together. On $80,640 jointly, line 16 is $4,379.
  The lower spouse's VAGI less $930 exceeds $17,000, and joint taxable exceeds $34,000, giving the $259
  line 17 adjustment. Joint tax wins at $4,120. Federal taxable is $100,000 − $32,200 = $67,800, with joint
  table tax $7,643 and combined score $11,763. [Form 760, pp. 13–14, 36][va480-760] · [IRS tables][va480-irs]
- **$70,000/$0.** The separate balances are $3,211/$0. Joint tax on $50,640 is
  round($720 + 5.75% × $33,640) = $2,654. Worksheet line 3 bars a spouse adjustment. The federal table gives
  $4,043 at $37,800 taxable, making the joint score $6,697. [Form 760 instructions][va480-760] · [IRS tables][va480-irs]
- **$11,949/$11,951.** Joint VAGI reaches $23,900. Joint taxable is $4,540 and line 16 is
  round($60 + 3% × $1,540) = $106. The spouse worksheet taxes two $2,270 halves at $45 apiece, giving $90
  after the adjustment. The family exceeds the two-person $21,640 poverty guideline. The federal joint childless
  EIC table gives $221, so Virginia's refundable credit is round(20% × $221) = $44. Joint net is $46.
  Separately, the first spouse falls below the $11,950 filing threshold. The second owes round(2% × $2,271) = $45.
  Earned-income shares split the credit $22/$22. Net balances of −$22/+$23 produce $1 net Virginia tax and
  $45 estimated paid. Federal taxable is zero, so the separate arrangement wins with a score of −$220.
  [Form 760 instructions, Schedule ADJ lines 10–17][va480-760] · [IRS tables][va480-irs]

The [credit cases][va480-credits] also test the household choice between the low-income individuals credit (CLI)
and refundable EITC. The family uses combined VAGI. Only one separate return may use the CLI, limited to that
return's exemptions and tax. The refundable alternative uses each spouse's share of the federal earned income.
Each spouse multiplies 20% of the federal credit by their own share of earned income and rounds the result on
their return. The couple compares the sum of those rounded awards with the largest allowable single CLI claim.
[Code of Virginia §58.1-339.8][va480-cli] · [Schedule ADJ instructions][va480-760]

- **$0/$21,640.** At the family limit the second spouse's $11,960 taxable produces $120 + 5% × $6,960 = $468.
  One exemption allows $300 of CLI on that return. It beats round(20% × $397) = $79, giving net balances
  $0/$168. An adult without an eligible SSN reduces federal EITC to zero and leaves the same Virginia CLI.
  Even with both spouses eligible for the federal EITC, the first spouse has zero tax and a zero earned-income
  share, so either election gives that spouse $0 without needing the other schedule. At $2,000/$19,640,
  round($79.40 × 2,000 / 21,640) gives the first spouse a $7 share. Whether that spouse gets it depends on the CLI
  election on the higher earner's return, so a missing sibling schedule is material. [IRS tables][va480-irs]
- **$4,877/$23,769.** A $2,000 pre-tax premium and $5,000 traditional deferral leave earned incomes of
  $2,877/$18,769. At $21,646, family VAGI exceeds the limit by $6. The IRS table still gives $397.
  The Virginia amount before allocating is 20% × $397 = $79.40. The first spouse receives
  round($79.40 × 2,877 / 21,646) = round($10.553…) = $11. The second receives
  round($79.40 × 18,769 / 21,646) = round($68.846…) = $69. Separate schedule taxes are $0 and
  round($120 + 5% × ($9,089 − $5,000)) = $324, giving balances of −$11/+$255. This corrects two expectations
  in one #480 credit golden. The prior second return had a $68 refund and a +$256 balance.
  [IRS tables][va480-irs] · [Form 760 instructions][va480-760]
- **$12,125 each.** The joint childless EIC table gives $195 at $24,250. Each separate taxable base is
  $12,125 − $8,750 − $930 = $2,445, with tax of round(2% × $2,445) = $49. Each spouse's refundable share is
  20% × $195 × ½ = $19.50, rounded to $20. Both owe $29. The joint base is $4,890, with line 16 tax of
  round($60 + 3% × $1,890) = $117. The spouse adjustment reduces that to $49 + $49 = $98. The joint credit
  is $39, leaving $59. Federal net tax is −$195, so independent filing wins at −$137 versus −$136 jointly.
  [IRS tables][va480-irs] · [Form 760 instructions][va480-760]
- **$2,090/$14,930.** Family VAGI of $17,020 qualifies for CLI. The higher earner's $5,250 taxable gives
  round($120 + 5% × $250) = $133 of liability. The other spouse owes $0. The federal EITC is $664.
  Virginia's $132.80 before allocation gives round($132.80 × 2,090 / 17,020) = $16 and
  round($132.80 × 14,930 / 17,020) = $116. A single $133 CLI beats their $132 total and leaves both balances at $0.
  [IRS tables][va480-irs] · [Form 760 instructions][va480-760]

Six initial mutations each failed its targeted assertion. Marking the candidate as combined changed the filing
label. Duplicating the EITC gave the first spouse $44 instead of $22. Applying the threshold to joint VAGI
made the $11,949 spouse taxable. Losing the first spouse's premium changed VAGI from $70,000 to $72,000.
Netting separate refunds against payments reduced the $23 payment to $1. Premature division rounded the
$10.50 credit share to $10 under the original allocation formula. The review corrections above supersede that
formula. The review tests caught five further mutations. Keeping an unrounded spouse award gave $19.50 instead
of $20. Either rounding the $132.80 before allocation or comparing the CLI with a single rounded $133 refund
incorrectly awarded $16 to the lower earner. Keeping the unrounded medical floor dropped joint taxable income
to $94,145. Requiring the sibling schedule for a zero-wage spouse with a zero share returned a coverage gap.

[va480-households]: ../../../../tests/us/p8b/virginia-independent.json
[va480-credits]: ../../../../tests/us/p6c-sa/virginia-independent.json
[va480-760]: https://github.com/yuorme/tax-visualizer/blob/e5c15f62c23d13b2a32b29edd7386f59c5392011/docs/verification/2026/sources/p4-sa-fix-va-resident.txt
[va480-cli]: https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-339.8/
[va480-irs]: https://www.irs.gov/pub/irs-prior/p1040--2026.pdf
