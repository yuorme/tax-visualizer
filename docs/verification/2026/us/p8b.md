# Household election scoring, 2026

[Issue #520](https://github.com/yuorme/tax-visualizer/issues/520) implements the calculation core in
[#429](https://github.com/yuorme/tax-visualizer/issues/429). The shared pilot and broader fixture suites belong
to #521 and #522. The ten core households in [core-elections.json][golden] have independently calculated results.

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
units and shared federal data before reconciling credits. Estimated income tax paid is the positive part of that
group's signed state liability plus its county and city income tax. A state refund creates no state payment.
P8a uses effective percentages of household gross wages, so the local amounts are identical in both passes.
P5 consumes the fixed payment. P6d uses the final federal lines and P6a–c finish the same candidate, with the
same year's federal data and its uncapped elected payment. Federal standard with state itemization uses the income
payment. The lowest sum of final federal, state and local income tax wins. Exact ties retain enumeration order,
including NJ column A. [State base conventions][p6a] · [P6c credits][p6c] · [Local and housing inputs][p8a]

An illegal state election is skipped. A coverage gap in a potentially winning route leaves the election and full
tax total incomplete. Known ledger amounts still contribute to the subtotal. Under the P6a West contract, CO/MT
and OR currently treat the combined income payment as state tax where their forms distinguish local payments.
This existing approximation can affect itemizers with local taxes. [West coverage assumptions][west]

## Independent calculations

All inputs are whole dollars. Decimals below are computed liabilities. Fixtures join the committed P5, P6a–d, P7
and P8a data projections and validate the joined year with the production schema and source index. A projected
region supplies its own base, schedule, credits and payroll. The regional cases explicitly set their home rates
and bills and specify federal-subtraction inapplicability where appropriate. The under-65 single filers have no
dependents. The two-adult DC household files jointly. The examples use the projected 2026 return rules, including
the sourced carried or estimated state schedules.

**Federal lookup.** Single filers have a $16,100 standard deduction. The relevant single rate segments start
at $50,400 with $5,800 of tax and at $105,700 with $17,966. Below $100,000 these examples use the $50 table band
midpoint and round to whole dollars. Above it they use the schedule. The itemized gift floor is 0.5% of AGI.
The examples stay below the SALT cap and owe no additional AMT. [Federal parameters and table checks][p5]
· [IRS Revenue Procedure 2025-32][rp]

**Texas, sales election and health.** A $151,000 worker pays $1,000 through Section 125, leaving $150,000 of income
and FICA wages. Mortgage interest is $15,000. Sales tax of $50,000 × 8% = $4,000 raises itemization to $19,000.
The income-tax route has no state/local payment. Federal taxable income is $131,000 and the winning score is
$17,966 + 24% × ($131,000 − $105,700) = $24,038. The full ledger adds $9,300 Social Security, $2,175 Medicare
and $4,000 sales tax, for $39,513. Health cost is $1,000. Entering a zero actual sales deduction makes federal
standard win while the sales liability stays $4,000. If the sales rate is missing, payroll still totals $11,475
and the election is unresolved. [P5 wage bases and payroll][p5] · [Actual expenses][schedule-a]

**New Jersey, two property routes.** At $204,500, the $1,000 personal exemption and medical deduction of
$5,090 − 2% × $204,500 = $1,000 give line 39 of $202,500. With a $10,000 property bill, column A taxes $192,500
at $2,651.25 + 6.37% × ($192,500 − $75,000) = $10,136. Column B taxes $202,500 and refunds $50, net $10,723.
Each preliminary estimate belongs to its own route. Federal medical is zero. Column A deducts $20,136, leaving
$184,364 federally taxable and $36,845.36 federal tax. Column B deducts $20,723, leaving $183,777 and $36,704.48.
Federal alone favors B by $140.88. **A wins overall**, $46,981.36 versus $47,427.48. [Worksheet H][nj]

For the second owner at the same wages, the bill is $100, mortgage interest $20,000 and medical expenses zero.
Line 39 is $203,500. Column A saves $100 × 6.37% = $6.37, and column B saves $50. B's state liability is
$2,651.25 + 6.37% × ($203,500 − $75,000) − $50 = $10,786.70. Its federal taxable income is
$204,500 − $20,000 − $100 − $10,786.70 = $173,613.30. Federal tax of $34,265.192 brings the score to $45,051.892.
The losing route pays $43.63 more state tax and recovers only 24% of that federally. [NJ return and rate schedule][nj]

**New York, independent elections.** At $100,000, $5,000 cash gifts clear a $500 federal floor. Add $20,000
mortgage interest and $1,000 property tax. NY removes the line 5 income payment, leaving a $25,500 state deduction
in both passes. Tax on $74,500 is $586 + 5.4% × ($74,500 − $13,900), rounded to $3,858. City income tax at 1%
is $1,000. The fixed $4,858 payment gives $69,642 federally taxable, in the $69,625 midpoint band.
Federal tax is $10,030 and the score is **$14,888**. NY standard deducts $8,000 and taxes $92,000 at
$4,191 + 5.9% × ($92,000 − $80,650), rounded to $4,861. Its $5,861 payment lowers federal tax to $9,810
($68,625 midpoint), but raises the combined score to $15,671. [NY estimated-payment schedules][ny] · [IT-196][p6a]

At the same wages with $10,000 gifts alone and zero local tax, NY deducts $9,500 and taxes $90,500 at
$4,191 + 5.9% × $9,850 = $4,772 rounded. Federal standard plus the $1,000 nonitemizer gift allowance exceeds
$9,500 + $4,772. Taxable income is $82,900, the midpoint is $82,925, and federal tax is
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

## Mutation sweep

Each temporary edit ran against the normal household entry point. The original implementation was restored.

| Mutation | Observed failure |
| --- | --- |
| Compare federal net tax alone | NY chose state standard. NJ selected the $10,723 credit route. |
| Feed final liabilities back through P5 and the final state pass | IA used $6,156.80, AL $4,693. |
| Omit federal data from the final state base | NY reported missing charitable parameters. MA reported missing FICA data. |
| Add worker premiums to the score | TX scored $25,038, exceeding the worksheet by $1,000. |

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
