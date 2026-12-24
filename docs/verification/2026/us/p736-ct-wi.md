# Connecticut and Wisconsin launch comparisons for 2026

**Connecticut and Wisconsin publish.** Connecticut entered in [wave 2](p736.md#wave-2-evidence).
[Wisconsin](p736.md#wisconsin-activation) follows the December 23 decision to accept only net bills on new entries.
The [state test](../../../../tests/us/p736/states/CT/state.test.ts) runs the same
[#889 selector](../../../../scripts/us/acceptance/batch.ts) on both states.

| Preview | Complete | Pass | Raw PE mismatches | Largest absolute error, signed USD | Key | Other blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| CT submitted | 30 | 30 | 4 | +3.0001 | `CT/mfj-senior-working/owner` | 0 |
| WI submitted | 30 | 30 | 2 | −6.0370 | `WI/single-eitc/renter` | 0 |

The [discovery test](../../../../tests/us/p736/batch.test.ts) requires zero other blockers
for both states. The [WI bundle](../../../../tests/us/p736/states/WI/evidence.json) retains the
digest from [the evidence review](https://github.com/yuorme/tax-visualizer/pull/997#issuecomment-7834477937),
`72cdf462e0c5474f1ab8e3b26ad0ba62271c3046b7df9743e35016113d558205`.
The original Midwest comparison still passes 28/30. Both mismatches remain in the raw control columns.
The [prior CT review](https://github.com/yuorme/tax-visualizer/pull/878#issuecomment-7767984256)
and [Midwest review](https://github.com/yuorme/tax-visualizer/pull/811#issuecomment-7670774037)
cover the underlying controls. The [wave 2 review](https://github.com/yuorme/tax-visualizer/pull/997#issuecomment-7834477937) covers the four CT replacements.

## Scope and common calculations

The 15 [households](../../../../data/us/2026/publication/profiles.yaml) use both tenures,
full-year residence and ordinary private employment. Neither state substitutes a county, so the
aligned and statewide returns coincide. Every input SHA-256 matches the original
[PE US 2.162.1 and core 3.39.0 capture](../sources/p736-policyengine.csv).
No new PE returns. Keep the raw diagnostics. Compare app minus reference on each component and
on the signed sum of federal and state net income taxes, payroll, locals, property, sales and fuel.
A refund reduces the total once. Keep the existing component and regional limits and require
absolute annual error at most $15 on each key. The tests delete a required zero and reverse
the replacement sign separately on each of the six disputed keys. Each mutation fails.

The [CT worksheet](../../../../tests/us/p736/states/CT/worksheet.py) adds 30 rows.
The [Midwest worksheet](../../../../tests/us/p736/midwest_worksheet.py) reproduces all WI
cells from the original [hand capture](../sources/p736-hand.csv). Only two WI rows gain a net
tax column in [the overlay](../../../../tests/us/p736/states/WI/hand.csv).
The [shared reader](../../../../scripts/us/acceptance/worksheet.py)
rebuilds the following 2026 estimates under [#736](https://github.com/yuorme/tax-visualizer/issues/736).

- Subtract the higher earner's [KFF contribution](../sources/p4-fed-kff.txt) of $1,672 single
  or $7,471 family under §125, capped at wages, unless overridden. Seniors pay zero. Add pensions
  and gross benefits to taxable wages for the [IRS family-size cell](../sources/p4-mw-irs-2025.txt).
  Multiply by the [combined rate](../sources/p4-mw-sales-2026.txt) divided by the IRS rate,
  6.35/6.35 CT or 5.72/5 WI.
- [ACS](../sources/p4-sc-acs-housing.txt) B25077 × B25090 / B25082 gives CT
  $423,900 × 7,449,597,500 / 550,296,230,700 = $5,738.5172 and WI
  $316,500 × 7,411,078,800 / 647,179,027,200 = $3,624.3548. These are ordinary final
  bills paid in full. Renters have zero direct property tax. B25064 × 12 gives $20,148 and $14,628.
- [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt) road miles weighted by rural and urban
  [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt) light-duty shares per
  [licensed driver](../sources/p4-mw-fhwa-drivers-2024.txt) give 10,820.753592 CT and
  13,715.103546 WI miles per adult. Multiply by 1.609344 × 0.09 / 3.785411784
  ([units](../sources/p4-fed-nist-units.txt), [efficiency proxy](p736.md#sales-property-and-gasoline)).
  [January and July EIA](../sources/p4-sa-eia-fuel.txt) E4, D15 and D58 give $0.184 federal,
  $0.25 CT and $0.309 + $0.02 WI per gallon. Assume uniform travel and full pass-through.
  CT adds the [November Harbor price](../sources/p414-ct-ny-harbor-spot-2026.txt) below the
  [$3 cap](../sources/p4-ne-ct-petroleum-cap-2026.txt) × [OP-161 line 11](../sources/p4-ne-ct-petroleum-2026.txt)
  grossed up for tax included in receipts. Round $0.25 + $2.393 × .081/.919 to $0.4609.
- Zero county, city and local refunds follow [CT OLR](../sources/p4-ne-ct-local-zero.txt#L21)
  carried forward and [Wis. Stat. 66.0611](../sources/p4-mw-wi-local.txt).
  [UI](../sources/p4-mw-ui-financing.txt), [disability](../sources/p4-w-dol-tdi.txt) and
  [leave](../sources/p4-mw-leave-inventory.txt) give zero other employee charges.
  [CT Paid Leave](../sources/p4-ne-ct-pfml-2026.txt#L57) takes 0.5% of each worker's FICA
  wages through [$184,500](../sources/p4-w-ssa-wage-base.txt#L128). A traditional deferral
  leaves those wages intact. Joint high pays ($184,500 + $170,000) × .005 = $1,772.50.
  PE already includes it. The separate worksheet check adds no dollars.

## Connecticut

[CT-1040ES tables A–E](../sources/p4-ne-ct-estimated-2026.txt#L323) give the exemption,
initial tax, add-back, recapture and personal credit. [Schedule 3](../sources/p859-ct-instructions.txt#L812)
takes up to $300 of final tax, reduced by 15% per started $10,000 above $49,500 single,
$54,500 head or $70,500 joint, limited by remaining liability. No vehicle payments.
The [line 20a](../sources/p4-ne-ct-resident-2025.txt#L310) carry-forward pays 40% of federal
EIC plus $250 once with qualifying children.
Use the [IRS midpoint calculation](../../../../tests/us/p736/states/RI/worksheet.py)
and [2026 bands](../sources/p4-fed-irs-inflation.txt). The care head at $34,529
has a $19,000 exemption, $311 tax, $78 personal credit and at most $233 of Schedule 3.
The $2,727 EIC gives $1,341 refundable on both tenures.

[Senior returns](p859.md#connecticut) remove taxable benefits and ordinary pensions on the
three lower returns. The single worker retains $6,000 of benefits and $20,000 pension.
Use [OPM's $23,300–31,200 rows](../sources/p4-ne-fix-ct-relief-opm-letter.txt) for $30,000
prior income and a timely new 2025 claim. Either spouse was 65 by year-end 2025.
Assume full occupancy, no aid, proration, local relief, renewal or budget reduction.
Owners pay $200,000 × 25 mills less 30% single or 40% joint, capped at $750 or $1,000.
The final bills are $4,250 and $4,000. Wage presets take no extra abatement.
[Personal facts and assumptions](https://github.com/yuorme/tax-visualizer/issues/794)

[§12-170d](../sources/p859-ct-renter.txt#L20) pays the prior claim separately.
[§12-170e](../sources/p4-ne-fix-ct-circuit-breaker-law.txt#L74) gives 35% of $12,000
rent and utilities less 5% of $30,000 = $2,700. Cap at $500 for each single senior renter
and $700 for each joint senior renter. Other fixtures received zero. PE
`state_property_tax_refunds.py` line 15 sums a registry without CT. Replace only that
zero with the grant on these four keys. Keep the income tax payment unchanged.
The [manifest](../../../../tests/us/p736/states/CT/evidence.json) binds the exact keys.

**Single retired renter.** Federal AGI $23,500 falls below $18,150 + $6,000 on Schedule 1-A
and CT AGI is zero. No wages. $647 sales + $76.1822 federal fuel + $190.8282 state fuel
− $500 grant = **$414.0104**. The largest residual comes from the joint worker's
[$40,650 federal table row](../sources/p672-tax-table.txt#L1350), $4,385 versus $4,382 continuous.

## Wisconsin

**High joint return.** The [2026 Schedule I instructions](../sources/p736-ct-wi-schedule-i.txt)
dated December 16 now supply Worksheets A–C. B line 6 gives **$408,750** joint.
Replacing the [earlier estimate](p6c-wi.md#itemized-deduction-credit) of $408,900 increases
the reduction by $4 but leaves both rounded launch credits, payments and annual totals
unchanged. [Larger gifts](#schedule-i-boundaries) expose a $20 difference.
No federal charity floor applies in Wisconsin.
Gifts below 50% of AGI and all stated principal-home interest qualify.

[Form 1 pp. 15–20 and 44](../sources/p4-mw-wi-instructions.txt#L3963) gives $442,529 AGI
after $7,471 premium, zero standard and four $700 exemptions. Round 5.3% of $439,729
less $804.69 to $22,501. The school credit is $300 and Schedule 2 takes 3% of $16,000
of the lower wage, $480. No EITC, disability, care or Schedule H. B lines 7–9 take the
smaller of 80% of the pool and 3% × ($442,529 − $408,750), rounded to $1,013.
C line 4 carries the retained ratio to four places. Round interest and gifts separately.

| Line | Owner | Renter |
| --- | ---: | ---: |
| Preliminary pool before income tax payment | 36,000 + 30,000 + 3,624 | 30,000 |
| Preliminary retained ratio | .9854 | .9662 |
| Preliminary Schedule 1 credit | 3,252 | 1,449 |
| Estimated payment, $21,721 less credit | 18,469 | 20,272 |
| A lines 9 + 15 + 19 including that payment | 88,093 | 50,272 |
| C line 4 | .9885 | .9798 |
| C lines 8 + 10 | 35,586 + 29,655 | 0 + 29,394 |
| Schedule 1 at 5% | 3,262 | 1,470 |
| Net income tax | 18,459 | 20,251 |

PE `wi_itemized_deduction_credit_potential.py` lines 37–53 sum qualifying expenses without
Worksheet B. Its $22,500.947 continuous tax less $780 and $3,300 / $1,500 gives
$18,420.9473 / $20,220.9473 at capture precision. Replace just `state_income_tax`
on those two keys. Preserve the estimated payments in federal SALT and all raw comparisons.
The single high filer is below $340,600 and receives 5% of $45,000 / $20,000.

**Signed joint owner.** Federal $68,541.5859 plus employee $21,979 + $6,416.6704 +
$1,732.7610, state $18,459, sales $2,077.5040, property $3,624.3548 and gasoline
$193.1191 + $345.3053 = **$123,369.3005**. The raw annual difference was +$38.0566.

**Other credits.** Use [Schedule H](../sources/p4-mw-wi-homestead.txt) and
[Tables A and B](../sources/p4-mw-wi-homestead-instructions.txt#L1258). Full-year private
taxable residence, heat included, no aid, repayments, extra receipts or veterans credit.
Both 20% of rent and the assessed tax exceed $1,460. Subtract $500 per resident dependent.

| Profile | Household income | Table A | Excess | Table B |
| --- | ---: | ---: | ---: | ---: |
| Single EITC | 13,328 | 460 | 1,000 | 804 |
| Head EITC | 16,529 − 1,000 | 652 | 808 | 644 |
| Joint EITC | 20,529 − 1,000 | 1,005 | 455 | 364 |

All other incomes exceed $24,679, including restored pensions and gross benefits.
PE `wi_homestead_credit.py` uses a continuous phaseout. For the worst key, $797.765
instead of $804 and federal EIC $475.198 instead of $475 give −$6.037 combined.
Keep both differences. [Form 1 line 31](p6c-wi.md#married-couple-credit-eitc-and-return-order)
gives no childless match. Round 4% of $650 and $2,727 to $26 and $109, and 11% of
$6,610 and $7,316 to $727 and $805. No blind workers.
[WI-2441 lines 9–14](../sources/p4-mw-r1-wi-care.txt#L86) give 40% of $6,000 and
35% of $12,000. Limit to the [table tax](../sources/p4-mw-wi-instructions.txt#L2824)
on $34,529 − $14,736 − $1,400 and $102,529 − $11,262 − $2,800 respectively,
$671 and $3,883. Care consumes all remaining tax before school and married credits.
The three EITC presets above have no tax left either. Other wage returns reach the
$300 school cap and dual earners reach $480 when liability permits.
[Senior elections](p834.md#wisconsin) use the assumed $3,000 net bill ($200,000 at
15 mills). School absorbs $180 and $86 on retired returns. The single working
pensioner takes SB line 16 and forfeits credits. The joint worker gets $300.

## Schedule I boundaries

[Schedule I Part II](https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleI.pdf#page=2)
uses Wisconsin deductions. [Instructions pp. 11, 15–16](https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleI-Inst.pdf#page=11)
direct filers above the limit to Worksheets A–C. A and B line 6 agree on $340,600 single,
$374,650 head of household, $408,750 joint and $204,375 separate. These replace provisional
figures higher by $150, $150, $150 and $75. Separate filing is a state parameter only.

The [production tests](../../../../tests/us/p794/schedule-i.test.ts) use $10,010 of gifts
and zero standard deduction. For each household status, AGI one dollar below, at and one
dollar over the limit gives a $500.50 credit rounded to $501. At $16 over, 3% gives $0.48,
still zero on B line 8. At $17 and $50 over, $0.51 and $1.50 become $1 and $2.
The final pool exceeds $20,000, so C line 4 carries .9999 in both cases. Line 10 rounds
to $10,009 and the credit falls to $500. Restoring each old threshold, rounding the
ratio to nearest or carrying five places failed the tests in separate scratch runs.

The two [owner goldens](../../../../tests/us/p794/schedule-i.json) use the high joint family,
$8,847,471 or $8,848,471 plus $170,000 wages, $7,471 pretax premiums, two children,
$4 million gifts, no interest and a $5,481 net assessment. The gifts are below half of AGI.
[Form 1 p. 44](../sources/p4-mw-wi-instructions.txt#L3963) gives 7.65% × (AGI − $2,800)
less $11,230. Subtract $300 school and $480 married credits. The first allocation uses
$4,005,481 before income tax paid. Both retain .9355, giving $187,100 of credit.

| Worksheet line | $9,010,000 AGI | $9,011,000 AGI |
| --- | ---: | ---: |
| Form 1 tax before credits | 677,821 | 677,897 |
| B line 9, 3% of excess below 80% cap | 258,037.50 → 258,038 | 258,067.50 → 258,068 |
| Payment after three credits | 489,941 | 490,017 |
| C line 1 including payment | 4,495,422 | 4,495,498 |
| C line 4, (pool − reduction) / pool | .942599827 → .9425 | .942594124 → .9425 |
| 5% × $4 million × carried ratio | 188,500 | 188,500 |
| Net Wisconsin tax | 488,541 | 488,617 |
| Signed annual total | 2,596,233.93 | 2,596,705.18 |

C line 4 says to carry four places. Preserve the existing four-digit truncation before
multiplication. At the first wage, the prior $258,033 reduction retained .9426 and awarded
$188,520, understating annual tax by $20. The second wage also distinguishes rounding to nearest.
For the [federal calculation](p5.md), regular tax is $218,164.50 + 37% × (AGI − $800,000)
less 35% × ($4,010,000 − 0.5% × AGI) after the $10,000 SALT cap and section 68 limit.
This gives $1,868,132 and $1,868,503.75. Add $21,979 Social Security, 1.45% of AGI,
0.9% over $250,000, Wisconsin net tax, the bill and the same $2,077.5040 sales and
$538.4244 fuel as the launch owner. No prior golden or acceptance amount changes.

### Filers reporting federal AMT

[Instructions p. 11](../sources/p736-ct-wi-schedule-i.txt#L40) lift the limitation for anyone reporting AMT on
federal Schedule 2, line 2. [Wis. Stat. 71.07(5)(a)](https://docs.legis.wisconsin.gov/statutes/statutes/71/i/07/5)
starts from the itemized deductions allowed under the Internal Revenue Code and has no separate AMT rule.
[IRC §56(b)(1)(E)](../sources/p4-fed-usc-56.txt#L134) turns section 68 off for AMT, consistent with the instructions.
The [IRS rounding instructions, p. 23](https://www.irs.gov/pub/irs-pdf/i1040gi.pdf#page=23)
allow cents or consistent whole dollars. [Form 6251 line 11](https://www.irs.gov/pub/irs-pdf/f6251.pdf#page=1)
subtracts line 10 from line 9. Rounding the same two amounts preserves their order, so a positive rounded
difference requires a positive unrounded difference. The converse fails. At $35,301.24 and $35,300.76,
the difference is $0.48 with cents and zero with whole dollars.

The household calculation uses any positive decimal difference before rounding, including fractions of a cent.
That convention does not predict every filed line. Earlier rounding can change the operands. For example, take a
head with $480,000 wages, $241,525 gifts and $684,403 spending at 5.72%. AMTI is $240,875. With $39,147.8516
sales tax, $39,201.50 tentative tax is below $39,201.515616 regular tax. With $39,148 on Schedule A,
regular tax becomes $39,201.48 and lines 9 and 10 give $39,202 − $39,201 = $1.
On a filed return the reported Schedule 2 amount controls, including an explicit zero.

The [goldens](../../../../tests/us/p794/schedule-i.json) use a head aged 40, one child aged 10,
no premium or miles and either the income or sales tax election. Owners have a $41,000 net bill
and zero spending unless specified. AMTI is wages less interest and gifts above 0.5% of wages.
Using the [2026 schedules](../sources/p4-fed-irs-inflation.txt), tentative tax is 26% × (AMTI − $90,100).
Regular tax at $201,750 and $256,200 of taxable income is $39,207 and
$56,631, with 24% below and 32% between. Wisconsin tax is 7.65% × (wages − $1,400) − $8,422.46.
Payroll is $11,439 + 1.45% of wages + 0.9% above $200,000. Subtract the credit and $300 for school.

| Wages | Gifts or interest | Regular | Tentative | AMT | Credit | State | Annual | Limited result |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 387,000 | 163,071 gifts | 35,298.36 | 35,298.64 | 0.28 | 8,154 | 12,622 | 107,054.14 | +16 |
| 388,200 | 148,000 gifts | 39,204.84 | 39,530.66 | 325.82 | 7,400 | 13,468 | 112,760.36 | +16 |
| 430,000 | 190,000 gifts | 39,207.00 | 39,533.00 | 326.00 | 9,500 | 14,565 | 114,842.00 | +65 |
| 480,160 | 244,558 gifts | 38,454.228 | 38,454.728 | 0.50 | 12,004 | 15,899 | 114,665.84 | +137 |
| 505,000 | 258,000 interest | 40,759.00 | 40,794.00 | 35.00 | 12,900 | 16,903 | 120,203.50 | +160 |
| 500,000 | 254,924 gifts | 40,943.32 | 40,943.76 | 0.44 | 12,500 | 16,920 | 120,252.76 | +154 |
| 500,000 | 254,925 gifts | 40,943.00 | 40,943.50 | 0.50 | 12,500 | 16,920 | 120,252.50 | +154 |
| 500,000 | 276,625 gifts | 35,301.00 | 35,301.50 | 0.50 | 12,500 | 16,920 | 114,610.50 | +154 |
| 500,000 | 276,626 gifts | 35,300.76 | 35,301.24 | 0.48 | 12,500 | 16,920 | 114,610.24 | +154 |

At $387,000, the $40,400 bill fills the SALT cap. AMTI is $225,864 and taxable income is $185,464.
The credit is 5% × $163,071 rounded to $8,154. Subtract it and $300 from $21,076.
Add $35,298.64 federal, $18,733.50 payroll and the bill to $12,622. Omitting the payment on the
filed return gives the same state tax. At $500,000 with $254,924 gifts, AMTI is $247,576 and taxable
income is $207,176. Add $40,943.76 federal, $21,389 payroll and the bill to $29,720 − $12,500 − $300.

The $480,160 renter elects $688,625 × 5.72% = $39,389.35 of sales tax. AMTI is $238,002.80
and taxable income is $198,613.45. Wisconsin allows half of wages in gifts. Subtract 5% × $240,080
and $300 school credit from $28,203. Add $38,454.728 federal, $20,922.76 payroll and sales tax.
Two other renters test exact ties at the 24% and 32% brackets. At $480,000 wages, $241,505 gifts
and $684,375 spending, both taxes equal $39,206.70. At $480,160, $241,626 and $684,500, both equal
$39,217.048. The pools of $279,146 and $279,233 lose $3,161 and $3,165. Both carry .9886, so credits
are $11,863 and $11,867. State taxes are $16,027 and $16,036. Add federal, payroll and sales
($39,146.25 and $39,153.40) for $115,298.95 and $115,329.21.

The owner at $254,916 of gifts has no AMT, a $12,346 credit and $120,408.88 of annual tax.
For $388,200, taxable income is $388,200 − $146,059 − $40,400 = $201,741. State tax is $21,168 − $7,400 − $300.
At $500,000, gifts are held to $250,000. The limited pool is $250,000 + $41,000 + $17,082 and loses
3% × $125,350 = $3,761 (half up), leaving .9877.

### Tax payment missing from a filed return

The household path supplies the payment. On a filed return, an uncapped itemized SALT total fixes the pool.
Otherwise, when Schedule I needs the missing payment, use the larger of paid property tax and the federal
SALT deduction as the minimum. At the other end, Worksheet C line 4 approaches .9999 for any positive
reduction. Price both ends with all other open facts and require identical net state tax across the combinations.
Any disagreement withholds the result and names the payment, even at $1. A zero reduction needs no payment.

With $10,010 of gifts, no premium and no bill unless shown, the two ends give these amounts.

| Return | Reduction | Initial ratio and credit | Limiting credit | Result |
| --- | ---: | ---: | ---: | --- |
| Single $340,601 | 0 | 1.0000, 501 | 501 | $17,580 − $501 = $17,079 |
| Head $374,666 | 0 | 1.0000, 501 | 501 | $20,132 − $501 = $19,631 |
| Joint $408,766 | 0 | 1.0000, 501 | 501 | $20,786 − $501 = $20,285 |
| Single $340,617 | 1 | .9999, 500 | 500 | $17,581 − $500 = $17,081 |
| Single $351,250 | 320 | .9680, 485 | 500 | Withheld, $17,910 to $17,895 |
| Single $351,300 | 321 | .9679, 484 | 500 | Withheld, $16 |
| Single $360,600, $20,000 bill | 600 | .9800, 491 | 500 | Withheld, $18,319 to $18,310 |

Joint tax is 5.3% × (AGI − $1,400) − $804.69. At $340,617 with $1,000 rent, heat changes the
school credit from $25 to $32. The itemized credit stays $500 at both ends. With heat included,
the result is $17,056. At $341,300 the $21 reduction leaves .9979 of $10,010, rounding to $9,989
and a $499 credit. The other end gives $500, so the return is withheld.

**Interior reversal.** The single renter with $352,600 wages, $398 gifts, $26,455 medical, zero rent
and federal standard has $10 above the medical floor and a $360 income-based reduction. At payments
of $0 and $3, Worksheet B rounds 80% of $398 and $401 to $318 and $321. Both leave $80, but
$80 / $398 and $80 / $401 carry .2010 and .1995. Allocated gifts round to $80 and $79.
The 5% credit on $90 or $89 gives $5 or $4. At $10,000, the $360 reduction leaves .9653,
$384 in gifts and a $20 credit. Subtracting from $18,498 gives $18,493, $18,494 and $18,478.
The full $16 range exceeds the $15 difference at the ends.

**Brute force.** A scratch sweep used the $340,601 and $352,600 single renters and a grid of 16 excess
incomes ($1–$200,000), 16 gifts ($1–$30,000), four medical amounts above the floor and four
interest and property combinations. Of 4,098 omitted returns, 1,893 completed and 2,205 withheld.
An independent integer worksheet tried every $1–$40,400 payment on every completion. Of 76,477,200
comparisons, 32 differed by $1 and none by more. The engine also priced $0 and $10 billion on each
return and every $1–$10,000 payment on both reproductions, 28,196 explicit checks in total.

The [80% cap](p6c-wi.md#itemized-deduction-credit) now also runs on production data. Gifts and sales tax of $10,000
each at $2 million of wages keep .2000 and earn $100. An 8% cap would give $460.

## Source hash corrections

The three headers below contain the SHA-256 of zero bytes. On December 23 I downloaded the
PDFs from the recorded publisher URLs, hashed the original bytes before extraction and used
the repository's `fetch-source` extractor on the recorded pages. The two payroll publications
reproduced every line and metadata field apart from the incorrect digest.

| Source | Verified original PDF SHA-256 |
| --- | --- |
| [IRS Publication 4268, p. 43](../sources/p777-irs-cafeteria.txt) | `1f49611826d6eaa219b4c2808f68c297f00ba4aa90a3e9b6c431a68d144a94e8` |
| [Oregon payroll instructions, pp. 19–20](../sources/p777-or-payroll.txt) | `3a06a60b0bc4413162f674405fe79b6009704adce7f80c1d66415d9d5e7b65e8` |

The [Wisconsin extract](../sources/p736-ct-wi-schedule-i.txt) dates to December 16.
The publisher now serves the December 21 revision, SHA-256
`2ff8658070eff1b1193eca11fc8c05683d49046ca02cd2e56ebe011eb71384af`.
Worksheet C line 16 now refers to line 15 in place of line 13 for S corporation gifts.
The thresholds and household lines agree. The original PDF remains unverified.

The [review pins](p736.md#serial-promotion-by-the-736-integrator) cover the entire extract,
including the header. These corrections supersede the two payroll headers pending independent
review. Changing just those headers in scratch and rerunning `evaluateState` reproduced all
90 comparisons identically. The candidate digests below need new review citations before
replacing the pinned files. Wisconsin retains its existing digest. The OR candidate includes the evidence
merged with [wave 8](p736.md#wave-8-evidence) and replays all 30 comparisons identically.

| State | Candidate evidence SHA-256 |
| --- | --- |
| NM | `e6ff68048623158e810445899189b7330252b90ab03050bc1108eef3a205cebe` |
| OK | `8541435ae35439c19928800531cd587c18d7505cee98ec424c49cbc8cc2425df` |
| OR | `64aca6f672422c017cd1b98e515b866dfa270cc9661cf4bf45352c3c49e72a84` |

## Columns and editor

All 60 destination columns keep their neighbour's spending and miles. Reprice Colorado
at CT rates and Washington at WI rates using their [hand rows](../sources/p736-hand.csv),
dividing sales by 7.89% or 9.51% and federal fuel by $0.184. Ordinary owners use
$567,600 or $605,600 with destination ACS ratios. Keep senior parcels and prior claims.
Both alternate rents still saturate WI housing limits. High owners deduct the change in
bill and estimated payment at 32% single or 24% joint. Recompute WI Schedule I twice
on the joint $6,934.94 column bill. All changes agree within a cent, and adding each
residual to the signed home difference stays within $15.

The editor check reconstructs each offered [scenario](../../../../data/us/2026/publication/profiles.yaml#L99).
All 58 CT and 56 offered WI totals agree within a cent. The [federal table](../sources/p672-tax-table.txt)
uses $50 midpoints in the 12% bracket after the larger of standard plus eligible gifts or
Schedule A with medical and gift floors, mortgage interest and the better SALT election.
The joint traditional edit gets a [$400 saver credit](../sources/p4-fed-irs-savers.txt)
and $4,400 child credits. FICA remains 7.65% of wages after §125. After-tax premiums
reduce WI income by $3,000 per worker. The WI lookup pairs in the test use
[standard rows](../sources/p4-mw-wi-instructions.txt#L2137) and
[tax rows](../sources/p4-mw-wi-instructions.txt#L3079) after $700 per person.
At exactly $100,000 CT joint AGI, Table E still gives 2% × $4,000 = $80.

[Final and gross bills](p887.md#wisconsin-assessment-and-payment) distinguish assessment
from payment. At $6,000 net the single and joint totals are $17,938.58 and $19,573.18
WI and $18,517.74 and $20,587.13 CT. The CT gross edits match. On each WI gross edit,
two Colburn district credits alone differ by $59.14, while both returns use standard
deductions and the school cap. The signed range exceeds $15. A payment cannot resolve
the ledger. The [statewide check](p794-wi.md) puts the range at $436. Both `annualPropertyBill`
and `property` stay blocked for these two owners on saved gross entries. The
[net-bill editor](p794-wi.md#clearing-the-blockers) removes just these two edits from publication.
The four personal senior-owner comparison gaps for a missing Wisconsin bill remain under
[#794](https://github.com/yuorme/tax-visualizer/issues/794). The launch comparisons use the stated senior parcel.

## Offline reproduction

The state test prints both preview summaries and verifies both digests. The WI worksheet
exceptions command prints nothing. The selector reports the two reviewed PE differences.

```sh
fnm exec --using=26 npm ci
scratch=$(mktemp -d)
acc=scripts/us/acceptance
ct=tests/us/p736/states/CT
fnm exec --using=26 node --import tsx "$acc/export.ts" CT WI > "$scratch/input"
python3.12 -B "$acc/worksheet.py" CT < "$scratch/input" > "$scratch/ct.csv"
cmp "$ct/hand.csv" "$scratch/ct.csv"
python3.12 -B "$acc/worksheet.py" WI --exceptions docs/verification/2026/sources/p736-hand.csv < "$scratch/input"
fnm exec --using=26 node --import tsx "$acc/batch.ts" --exceptions WI
fnm exec --using=26 node --import tsx --test tests/us/p736/batch.test.ts "$ct/state.test.ts"
fnm exec --using=26 npm run verify:publication
```
