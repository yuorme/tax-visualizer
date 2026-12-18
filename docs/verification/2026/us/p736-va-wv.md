# Virginia and West Virginia launch acceptance, 2026

[#899](https://github.com/yuorme/tax-visualizer/issues/899) covers 15 launch profiles in each tenure in Virginia
and West Virginia. Virginia publishes in [wave 1](p736.md). West Virginia publishes in
[wave 2](p736.md#wave-2-evidence) with [worker-week pricing](p945-wv-service-fees.md)
after [review](https://github.com/yuorme/tax-visualizer/pull/1004#issuecomment-7839420357).
Both states use the same geography statewide and in the aligned comparison.
Each test also compares the same household quantities in a non-home column.

| State | Complete | Preview passes | Worst signed annual app minus comparable | Key | Raw PE mismatches | Other blockers |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| VA | 30/30 | 30/30 | +$3.20 | `VA/mfj-senior-working/owner` | 0 | 0 |
| WV | 30/30 | 30/30 | +$4.30 | `WV/mfj-senior-working/owner` | 4 | 0 |

Both independent state worksheets pass 30/30 with a worst signed difference of +$3.00 on the same keys.
The [IRS table][tax-table] prices $40,650 at $4,385 against $4,382 in the pinned federal computation.
WV's $51,025 projected midpoint produces $1,572 against $1,570.70 in PE, adding $1.30 in the oracle comparison.
Both states check 58 offered edits each. Virginia's largest absolute editor difference is $2.00 and West
Virginia agrees within a cent throughout.

[integration]: https://github.com/yuorme/tax-visualizer/issues/736

## Household quantities and common assumptions

All wages are ordinary covered private-sector wages. Full-year residence and work are in the same state. The fixture
specifies child eligibility, private pensions, the taxable Social Security split and both tenures.
Only WV households with wages have revised payment inputs.

- For estimated spending, choose the income and family-size cell in the [2025 Schedule A sales tables][irs-sales]
  using taxable wages plus gross retirement receipts. Divide by the 4.30% Virginia or 6.00% West Virginia heading
  rate to infer taxable spending. Apply the [January 2026 resident-weighted rates][sales] of 5.77% and 6.59%.
  The [KFF worker contributions][kff] of $1,672 single or $7,471 family proxy a qualifying §125 plan unless
  overridden. The offered edits independently reprice the cell or the entered spending and rate.
- [ACS 2025][acs] B25090/B25082 is $9,422,815,200 ÷ $1,245,632,235,700 in Virginia and
  $604,135,300 ÷ $128,952,517,900 in West Virginia. Apply the ratios to the B25077 median values $422,600 and
  $176,300 for ordinary bills of $3,196.8358 and $825.9556. The valuation and statewide ratio are 2026 proxies.
  An entered bill supersedes the proxy. Private renters pay no direct property bill.
- Multiply rural and urban [VM-4][vm4] light-duty short- and long-wheelbase shares for interstate,
  other arterial and remaining roads by the matching [VM-2][vm2] class miles. Divide by the **2024**
  column of [FHWA DL-201][drivers] ([header line 145][driver-heading], [VA line 192][va-drivers]
  5,994,059 and [WV line 194][wv-drivers] 1,147,780). This gives 13,601.9490 Virginia or 12,864.7256
  West Virginia miles per adult. In the **2023** column of [NRCan][fuel-use] use [stock, lines 24–25][stock]
  of 9,871 and 11,506 thousand cars and light trucks, [annual km, lines 28–29][distance] of 13,261 and
  15,180 and [gasoline L/100 km, lines 33 and 36][efficiency] of 7.7 and 10.0. Weight each efficiency by
  stock × distance and round to 9.0 L/100 km. Virginia's approved manifest identifies the publisher rows
  by their first cells. The [column test][va-test] checks each selected year and value separately.
  Convert using 1.609344 km/mile and 3.785411784 L/US gal. [EIA][fuel] E4 gives $0.184/gallon federally.
  For Virginia weight January and July D55 ($0.416 and $0.424) by 181 and 184 days. WV D57 is $0.205
  excise plus $0.152 sales/service tax all year. Price the two levels separately.
- Virginia's [paid leave start][va-leave] is April 2028. West Virginia's [UI][wv-ui] is employer-paid.
  The [leave][leave] and [disability][tdi] inventories show no West Virginia employee charge for these households.
  The worksheets explicitly price zero separate employee charges. Virginia's ordinary county and city zeroes and
  West Virginia's county zero are common-case estimates using the [local levy inventory and assumptions][local].
  The West Virginia city line prices municipal service fees, outside the state and local income tax deduction.

## Virginia Form 760 and Schedule ADJ

Use Form 760 lines 9–18 for the filing threshold, exemptions and progressive schedule. Line 17 permits a spouse
adjustment up to $259. The worksheet takes the joint form and its adjustment. The app may choose separately
rounded spouse returns with a $1 or $2 lower bill, as in the middle-income couple. The comparison checks the
worksheet state line and includes the difference once in the combined total. Form 760 inherits the federal
standard or itemized election. The [final Schedule A][va-a] uses the 10% medical floor, excludes income-tax
payments, and applies the limited deduction worksheet at the filing-status threshold. For the two paid-care
profiles, Schedule ADJ code 101 uses the eligible $3,000 or $6,000 federal expense basis. [Form 760][va-form]
Senior deductions and pension treatment follow [p857][p857]. Separate-return allocation rules are in [p612][p612].

Schedule ADJ lines 11–17 compare the capped $300-per-exemption low-income credit against 20% of the federal
EITC. The single EITC applicant has $13,328 VAGI. After $8,750 and $930, $3,648 is taxable and the schedule
rounds to $79. The low-income credit can clear only $79. The [federal amount][eic] at the $13,325 table midpoint
is $475, so the $95 refund election leaves **−$16**. For the two-child head and joint applicants, federal EITC of
$6,610 and $7,316 gives $1,322 and $1,463, more than either pre-credit state bill. Age deductions and boxes rule
out the election for the age-qualified senior fixtures. The test checks the refundable and nonrefundable amounts
separately. [Schedule ADJ, lines 10–17][va-form]

**Worked owner total.** The single retiree receives $44,000 in pension and gross benefits. Federal tax and FICA
are zero. Virginia excludes taxable Social Security and deducts $12,000 for age, leaving $8,000 of VAGI below
$11,950. The approved Fairfax-style fixture assumes $75,000 qualifying prior income and $100,000 countable assets.
An illustrative $300,000 assessment at 10 mills gives $3,000 before [50% relief][fairfax] and $1,500 payable.
The $414 sales table cell gives $555.5302. Federal and Virginia fuel are $95.7629 and $218.6063.
The signed total is **$2,369.8994**. No separate housing refund is assumed. Renters have a private lease and no
approved local grant. The illustrative parcel facts are tracked under [#794][parcel-issue].

The +$3.20 worst preview difference is the senior working couple in both tenures. The [2026 IRS tax table][tax-table]
prices joint taxable income of $40,650 at $4,385, while the pinned continuous bracket computation gives $4,382.
Virginia rounds its $1,055.80 state tax to $1,056, adding $0.20 in the pinned comparison. The state's filed-dollar
worksheet agrees with the app, leaving +$3.00 against the independent state worksheet and pinned federal return.
The worksheet's tightest edited difference occurs on the middle-income couple. For example, the traditional 401(k)
owner edit gives $72,529 of Box 1 wages and $40,329 of taxable income. The federal table gives $4,343 before the
[Form 8880][saver] credit of $400 and $4,400 total child credit, or −$457. FICA remains $7,078.4685. The Virginia
joint worksheet gives $2,436, sales $889.6535, property $3,196.8358 and fuel $628.7384. The worksheet total
is $13,772.6962 and the app returns $13,770.6962 using $2,434 of Virginia tax.

## West Virginia IT-140 and municipal fees

Use the [IT-140][wv-instructions] line 5 earned-income exclusion, $2,000 exemptions, [enacted 2026 rates][wv-rates],
and [2025 published table bands][wv-table] at their midpoints for the 2026 estimated table. Line 9 includes the
[family credit][wv-family] on federal AGI and half the [allowed federal care credit][wv-care].
All profiles exceed $10,000 AGI. The
three EITC households are below [poverty][poverty] and the others exceed poverty plus $2,700.
Under [§21][care], head AGI $34,529 gives 40% × $3,000 limited to $1,038 on $10,379 federal taxable
income. Joint AGI $102,529 gives 35% × $6,000 = $2,100. WV takes $519 and $1,050 respectively.
No household reports a [nonfamily adoption][adopt], qualifying vehicle payment or disabled veteran claim
([IT-140][wv-instructions], property credit instructions). [Schedule M][wv-senior] removes
all taxable Social Security in 2026, with up to $8,000 per eligible recipient less their qualifying modifications.
The signed comparison combines the remaining pre-refund state tax, both eligible property credits, modeled
federal lines and independent worksheet charges once.

Under [§11-21-21][wv-sctc], SCTC-A is the **tax paid** on the first $20,000 of taxable assessed value after a
qualifying owner's homestead exemption. Under [§11-21-23][wv-heptc] and [HEPTC-1][wv-heptc-form] lines 1–9,
HEPTC computes the eligible net bill less SCTC-A and 4% of gross household income, subject to the 300% poverty
test and the $10 floor/$1,000 cap. The two programs use different income tests. The application of SCTC-A reduces
HEPTC's bill base once. Renters qualify for neither because they have no owner-occupied property tax paid.
The approved residence assumptions are documented in [p857][p857] and tracked in [#794][parcel-issue].

| Owner key | AGI | HEPTC household income | Tax paid before credits | Raw PE SCTC / HEPTC | Independent SCTC / HEPTC | Raw app−PE state net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `WV/single-eitc/owner` | $13,328 | $13,328 | $825.9556 | $20,000 / $0 | $0 / $293 | +$19,707.00 |
| `WV/hoh-eitc-two-children/owner` | $16,529 | $16,529 | $825.9556 | $20,000 / $0 | $0 / $165 | +$19,835.00 |
| `WV/mfj-eitc-two-children/owner` | $20,529 | $20,529 | $825.9556 | $20,000 / $0 | $0 / $0 | +$20,000.00 |
| `WV/single-senior-retired/owner` | $23,500 | $44,000 | $2,000 | $20,000 / $0 | $200 / $40 | +$19,761.65 |

The pinned wheel's `sctc/wv_sctc.py:13–17` returns the smaller of taxable assessed value and $20,000.
`tax/income/exemptions/homestead_exemption/wv_homestead_exemption.py:13–17` grants the underlying exemption by
assessed value alone, so `sctc/wv_sctc_eligible.py:16–36` reaches the three ineligible working-age owners.
`heptc/wv_homestead_excess_property_tax_credit.py:17–29` subtracts that amount from tax paid and suppresses the
credit. All listed credit paths are below `policyengine_us/variables/gov/states/wv/tax/income/credits/` unless
otherwise indicated. The wheel's `parameters/gov/states/wv/tax/income/credits/refundable.yaml:4–5` includes both
credits in the refundable aggregate. The [independent review][review] confirms the amounts.
For the four owner keys only, replace the $20,000 refundable aggregate (entirely SCTC) with the actual
SCTC-A amount. Then replace the zero HEPTC program line on the three nonzero claims. Both steps update
net state income tax, preserving pre-refund liability. The [manifest][wv-manifest] records each modeled
amount and formula. The raw SCTC variable and all four raw comparisons remain available. In the first three rows,
changing the 4% contributions to whole-dollar $533, $661 and $821 yields $293, $165 and $5, respectively. The
last amount is below the minimum. The independently corrected senior PE net is $309.3496 − $200 − $40 = $69.3496.
The projected IT-140 table gives $71, a residual of +$1.6504. [Pinned capture][pe-csv] · [Pinned wheel][wheel]

**Worked retired owner total.** One $20,000 homestead exemption reduces the $220,000 assessment to $200,000.
At 10 mills the bill is $2,000. SCTC-A pays $20,000 × .010 = $200. HEPTC pays $2,000 − $200 − .04 × $44,000 = $40.
The 2026 rate applied to the $13,550 table midpoint yields $311 of state tax before credits. Federal and FICA are
zero. The $677 sales cell × 6.59 / 6 gives $743.5717. Fuel is $90.5726 plus $175.7304. The signed sum is
**$3,080.8747**. There are no wages or employee service fees.

Weighting each
city's 52-week fee by its [2025 Census population][places] gives a statewide estimate of **$19.27247208 per
full-year worker**. The assumed 52 chargeable weeks and residence/work population weighting follow the
[collector record][local-assumptions]. The taxable base remains workers and weeks at every wage level.

| City | Census residents | Charge per week |
| --- | ---: | ---: |
| [Charleston][charleston] | 46,117 | $3 |
| [Huntington][huntington] | 44,815 | $5 |
| [Madison][madison] | 2,678 | $3 |
| [Morgantown][morgantown] | 30,293 | $3 |
| [Parkersburg][parkersburg] | 28,593 | $2.50 |
| [Weirton][weirton] | 18,133 | $2 for 136 days, $5 for 229 days |
| [Wheeling][wheeling] | 25,680 | $2 |

The sum of weighted annual fees is $34,038,018.7452 ÷ [1,766,147 statewide residents][counties].
The high-income joint owner pays $38.5449 for two workers. The wage detail shows a $39 municipal service
fee. An explicit 0.03% city override on $450,000 instead gives $135. In the staged oracle export the
$19,104 deductible payment is all state withholding. Local withholding is zero. The fee enters
`local_occupational_tax` separately. The signed comparison counts the hand fee once. The 26 wage rows
have new digests and occupational charges, with a state/local withholding transfer on 20. All other PE
fields and the four nonwage and 30 Virginia rows reproduce exactly. The original control export and CSV
remain available for historical comparisons.

For the two editor profiles use the [offered inputs][profiles] one at a time. Reprice IT-140, the
[Schedule A election and Form 8880][editor-example], [FICA][fica] before traditional deferrals, and
the charges above. City overrides replace the worker fees and stay outside deductible payments.
County overrides enter deductible payments. Neither rent nor a subsidy creates owner relief.
The joint $6,000 bill edits qualify for the $1,000 HEPTC cap after 4% of $92,529. For a renter making
two $10,000 traditional deferrals, $72,529 of wages gives $2,158 state tax and −$457 federal after
$400 saver and $4,400 child credits. Add $7,078.4685 payroll, $1,132 × 6.59 ÷ 6 sales, $532.6060 fuel
and $38.5449 municipal fees for **$10,593.93**.

## Reproduction

Use the [offline environment][environment] with PolicyEngine US 2.162.1 and Core 3.39.0.
Set `PE` to its Python executable. The commands below print worksheet differences only and compare
the 26 recaptured rows with the state supplement. The [WV tests][wv-test] compare all other fields
against the original capture, reject offsetting $14 entries and reject blank required zeros.
The preview prints four attributed WV exceptions and exits successfully.

```sh
fnm exec --using=26 npm ci
acc=scripts/us/acceptance
scratch=$(mktemp -d)
fnm exec --using=26 node --import tsx "$acc/export.ts" --staged VA WV > "$scratch/both.jsonl"
for state in VA WV; do
  python3.12 -B "$acc/worksheet.py" "$state" --exceptions "tests/us/p736/states/$state/hand.csv" < "$scratch/both.jsonl"
done
"$PE" -B "$acc/oracle.py" < "$scratch/both.jsonl" > "$scratch/pe.csv"
awk -F, 'NR==1 || ($1=="WV" && $18+0>0)' "$scratch/pe.csv" | cmp - tests/us/p736/states/WV/supplement.csv
fnm exec --using=26 node --import tsx "$acc/batch.ts" --exceptions VA WV
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p736/states/{VA,WV}/state.test.ts tests/us/p10/*.test.ts
python3.12 -B -m unittest discover -s tests/us/p736 -p 'test_*.py'
fnm exec --using=26 node scripts/check-scope.mjs origin/main HEAD
fnm exec --using=26 npm run check:auto -- origin/main HEAD
fnm exec --using=26 node tests/us/p9b/edit-household.mjs
```

[va-test]: ../../../../tests/us/p736/states/VA/state.test.ts
[wv-test]: ../../../../tests/us/p736/states/WV/state.test.ts
[wv-manifest]: ../../../../tests/us/p736/states/WV/evidence.json
[environment]: p736.md#reproduce-the-comparison
[profiles]: ../../../../data/us/2026/publication/profiles.yaml
[editor-example]: p945-wv-service-fees.md#independent-launch-and-editor-checks
[review]: https://github.com/yuorme/tax-visualizer/pull/953#issuecomment-7793818840
[driver-heading]: ../sources/p4-mw-fhwa-drivers-2024.txt#L145
[va-drivers]: ../sources/p4-mw-fhwa-drivers-2024.txt#L192
[wv-drivers]: ../sources/p4-mw-fhwa-drivers-2024.txt#L194
[stock]: ../sources/nrcan-passenger-transportation-variables.txt#L24
[distance]: ../sources/nrcan-passenger-transportation-variables.txt#L28
[efficiency]: ../sources/nrcan-passenger-transportation-variables.txt#L33
[poverty]: ../sources/p4-sa-poverty.txt
[care]: ../sources/p4-fed-usc-21.txt
[adopt]: ../sources/p4-sa-fix-wv-adoption.txt
[fica]: ../sources/p4-fed-irs-p15.txt
[p857]: p857.md
[p612]: p612-md-va-gaps.md#virginia
[parcel-issue]: https://github.com/yuorme/tax-visualizer/issues/794
[irs-sales]: ../sources/p4-mw-irs-2025.txt
[sales]: ../sources/p4-mw-sales-2026.txt
[kff]: ../sources/p4-fed-kff.txt
[acs]: ../sources/p4-sc-acs-housing.txt
[vm2]: ../sources/p4-mw-fhwa-vm2-2024.txt
[vm4]: ../sources/p4-mw-fhwa-vm4-2024.txt
[drivers]: ../sources/p4-mw-fhwa-drivers-2024.txt
[fuel-use]: ../sources/nrcan-passenger-transportation-variables.txt
[fuel]: ../sources/p4-sa-eia-fuel.txt
[va-leave]: ../sources/p4-sa-va-leave.txt
[wv-ui]: ../sources/p4-sa-wv-ui.txt
[leave]: ../sources/p4-mw-leave-inventory.txt
[tdi]: ../sources/p4-w-dol-tdi.txt
[local]: ../sources/p4-sa-collection-assumptions.txt
[va-form]: ../sources/p857-va-final.txt
[va-a]: ../sources/p736-va-wv-va-schedule-a.txt
[fairfax]: ../sources/p857-va-fairfax.txt
[eic]: ../sources/p4-fed-irs-inflation.txt
[tax-table]: ../sources/p672-tax-table.txt
[saver]: ../sources/p672-form-8880.txt
[wv-instructions]: ../sources/p4-sa-fix-wv-instructions.txt
[wv-table]: ../sources/p4-sa-fix-wv-tables.txt
[wv-rates]: ../sources/p4-sa-wv-law.txt
[wv-family]: ../sources/p4-sa-wv-family-law.txt
[wv-care]: ../sources/p4-sa-fix-wv-care.txt
[wv-senior]: ../sources/p857-wv-mod.txt
[wv-sctc]: ../sources/p736-wv-11-21-21.txt
[wv-heptc]: ../sources/p414-wv-heptc-law.txt
[wv-heptc-form]: ../sources/p857-wv-heptc.txt
[pe-csv]: ../sources/p736-policyengine.csv
[wheel]: https://pypi.org/project/policyengine-us/2.162.1/
[places]: ../sources/p4-sa-census-places.txt
[counties]: ../sources/p4-sa-census-counties.txt
[local-assumptions]: ../sources/p4-sa-local-assumptions.txt
[charleston]: ../sources/p4-sa-wv-charleston-text.txt
[huntington]: ../sources/p4-sa-wv-huntington.txt
[madison]: ../sources/p4-sa-wv-madison.txt
[morgantown]: ../sources/p4-sa-wv-morgantown-agenda.txt
[parkersburg]: ../sources/p4-sa-wv-parkersburg-fee.txt
[weirton]: ../sources/p4-sa-wv-weirton-2026.txt
[wheeling]: ../sources/p4-sa-wv-wheeling.txt
