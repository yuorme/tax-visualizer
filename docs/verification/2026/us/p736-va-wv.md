# Virginia and West Virginia launch acceptance, 2026

[#899](https://github.com/yuorme/tax-visualizer/issues/899) covers 15 launch profiles in each tenure in Virginia
and West Virginia. Virginia publishes in [wave 1](p736.md). The West Virginia calculations below
describe the pre-fix benchmark. [Worker-week pricing](p945-wv-service-fees.md) resolves #945.
West Virginia still needs a runnable worksheet, review of the four credit corrections and the
payment split [#991](https://github.com/yuorme/tax-visualizer/issues/991).
Both states have complete returns in the app. Neither selects distinct aligned geography, so one return per key
covers both views. Each state was exercised at home, in a non-home column, and with all 58 offered editor entries.

| State | Complete keyed returns | Shared preview pass | Independent totals within $15 | Worst signed annual app minus expected | Key | Raw PE mismatches | Other preview blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| VA | 30/30 | 30/30 | 30/30 | +$3.20 | `VA/mfj-senior-working/owner` | 0 | 0 |
| WV | 30/30 | 0/30 | 24/30 | +$77.09 | `WV/mfj-high-itemizing/owner` | 4 | 0 |

The West Virginia preview has no submitted worksheet bundle. The shared offline assertion requires every submitted
bundle to pass 30/30, and six West Virginia cases fail an independent totals comparison. The independent West Virginia
comparison uses the pinned federal income and FICA rows, the IT-140 reconstruction, and the publisher-derived sales,
property, fuel and municipal fees. The largest differences in the offered editor totals were −$2.00 in Virginia
and −$12.85 in West Virginia. The six West Virginia failures are on the unedited launch profiles.

## Household quantities and common assumptions

All wages are ordinary covered private-sector wages. Full-year residence and work are in the same state. The fixture
specifies child eligibility, private pensions, the taxable Social Security split and both tenures. The original case
digests continue to match the pinned captures.

- For estimated spending, choose the income and family-size cell in the [2025 Schedule A sales tables][irs-sales]
  using taxable wages plus gross retirement receipts. Divide by the 4.30% Virginia or 6.00% West Virginia heading
  rate to infer taxable spending. Apply the [January 2026 resident-weighted rates][sales] of 5.77% and 6.59%.
  The [KFF worker contributions][kff] of $1,672 single or $7,471 family proxy a qualifying §125 plan unless
  overridden. The offered edits independently reprice the cell or the entered spending and rate.
- [ACS 2025][acs] B25090/B25082 is $9,422,815,200 ÷ $1,245,632,235,700 in Virginia and
  $604,135,300 ÷ $128,952,517,900 in West Virginia. Apply the ratios to the B25077 median values $422,600 and
  $176,300 for ordinary bills of $3,196.8358 and $825.9556. The valuation and statewide ratio are 2026 proxies.
  An entered bill supersedes the proxy. Private renters pay no direct property bill.
- Multiply rural and urban light-duty [VM-4 shares][vm4] by the corresponding [VM-2 miles][vm2] and divide by
  [licensed drivers][drivers]. The 2024 estimate gives 13,601.9490 Virginia or 12,864.7256 West Virginia miles per
  adult. Apply the travel-weighted [NRCan car and truck proxy][fuel-use] rounded to 9.0 L/100 km and convert miles
  and gallons using 1.609344 km/mile and 3.785411784 L/US gal. The [EIA federal line][fuel] is $0.184/gallon.
  Virginia's January and July EIA column D totals include motor fuel, wholesale tax and storage fees. Weight
  $0.416 and $0.424 by 181 and 184 days. West Virginia uses $0.205 excise plus $0.152 sales/service tax per gallon
  all year. The priced amounts are separate federal and state lines.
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
[family credit][wv-family] on federal AGI and half the [allowed federal care credit][wv-care]. The federal tax
limit reduces the head-of-household credit to $1,038 before the state takes $519. [Schedule M][wv-senior] removes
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
credits in the refundable aggregate. A future reviewed bridge needs the aggregate SCTC-only replacement first,
then the HEPTC program replacement when nonzero, so each updates net state income tax and the state refundable
aggregate once. Keep the four raw rows and their diagnostics alongside those comparables. In the first three rows,
changing the 4% contributions to whole-dollar $533, $661 and $821 yields $293, $165 and $5, respectively. The
last amount is below the minimum. The independently corrected senior PE net is $309.3496 − $200 − $40 = $69.3496.
The projected IT-140 table gives $71, a residual of +$1.6504. [Pinned capture][pe-csv] · [Pinned wheel][wheel]

**Worked retired owner total.** One $20,000 homestead exemption reduces the $220,000 assessment to $200,000.
At 10 mills the bill is $2,000. SCTC-A pays $20,000 × .010 = $200. HEPTC pays $2,000 − $200 − .04 × $44,000 = $40.
The 2026 rate applied to the $13,550 table midpoint yields $311 of state tax before credits. Federal and FICA are
zero. The $677 sales cell × 6.59 / 6 gives $743.5717. Fuel is $90.5726 plus $175.7304. The signed sum is
**$3,080.8747**. There are no wages or employee service fees.

The current default extrapolates the one-worker $75,000 benchmark as a percentage of wages. Weighting each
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

The sum of weighted annual fees is $34,038,018.7452 ÷ [1,766,147 statewide residents][counties]. On the high-income
joint owner the correct estimate is $38.5449 for two workers. The $450,000 gross-wage proxy charges $115.6348.
The independently calculated annual total is $122,301.08 and the app returns $122,378.17. Both high-income
single tenures are about +$57.82. The $15,000 single-worker profile works out −$15.22 in each tenure once its
federal EITC rounding is included. The first editor probe with the same fee assumption on the $100,000 couple
has $25.6966 in the app against $38.5449 in the worksheet, −$12.85. With the traditional 401(k) renter edit,
the independent signed total is $10,593.9328 and the app returns $10,581.0845. The combined differences remain
within $15 across those editor fixtures. [Engine prerequisite #945](https://github.com/yuorme/tax-visualizer/issues/945)

## Reproduction

```sh
fnm exec --using=26 npm ci
acc=scripts/us/acceptance
scratch=$(mktemp -d)
fnm exec --using=26 node --import tsx "$acc/export.ts" --staged VA > "$scratch/va.jsonl"
python3.12 -B "$acc/worksheet.py" VA --exceptions tests/us/p736/states/VA/hand.csv < "$scratch/va.jsonl"
fnm exec --using=26 node --import tsx "$acc/batch.ts" --exceptions VA WV
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p736/states/VA/state.test.ts tests/us/p10/*.test.ts
python3.12 -B -m unittest discover -s tests/us/p736 -p 'test_*.py'
fnm exec --using=26 node scripts/check-scope.mjs origin/main HEAD
fnm exec --using=26 npm run check:auto -- origin/main HEAD
```

The 60 raw rows reproduced field for field on PolicyEngine US 2.162.1 and Core 3.39.0. The two-state preview
exits 1 while West Virginia is withheld. The Virginia test deletes the explicit zero on
`VA/single-eitc/owner` for the employee program and requires the existing scorer to reject the row. It also
compares each offered edit's signed annual total to the independently regenerated four-decimal worksheet.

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
