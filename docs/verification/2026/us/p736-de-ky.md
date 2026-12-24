# Delaware and Kentucky launch returns for 2026

Both [#904][task] submissions publish in [wave 2](p736.md#wave-2-evidence) after
[independent review](https://github.com/yuorme/tax-visualizer/pull/1001#issuecomment-7835776265).
Neither state needs a modeled line replacement.

| State | Complete and accepted | Raw mismatches | Worst signed annual USD | Key | Worst filed worksheet | Other blockers |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| DE | 30/30 | 0 | +4.5000 | `DE/mfj-senior-working/owner` | +3.0000 statewide | 0 |
| KY | 30/30 | 0 | +2.6000 | `KY/mfj-senior-working/renter` | +3.0000 aligned | 0 |

Positive means higher app tax. Each key combines the modeled lines with the hand-only charges
once, including refunds with a negative sign. Both the aligned and statewide returns must pass
all component checks and the $15 absolute limit on the signed total. The
[filed worksheet](../../../../scripts/us/acceptance/filed-worksheet.ts) also replaces state income
and employee charges with independent amounts while retaining PE federal income and FICA.
Each maximum in that column occurs on the same key as the raw maximum. These are separate tests
of one liability. The joint worker's federal table tax exceeds continuous tax by $3. In Delaware
the state difference adds $1.50. Kentucky rounds $1,807.40 down before the $40 credit, offsetting
40 cents of the federal difference. Four-decimal captures explain the remaining fractions of a cent.

The [offline test](../../../../tests/us/p736/states/DE/state.test.ts) checks both states against
the full independent calculation, including every offered edit. All signed differences round to $0.00.

| State | Aligned | Statewide home | Comparison column | Editor |
| --- | ---: | ---: | --- | ---: |
| DE | 30/30 Kent County | 30/30 | 30/30 from DC | 58/58 |
| KY | 30/30 Lawrenceburg | 30/30 | 30/30 from KS | 58/58 |

## Senior deductions in both tenures and states

[PR #995](https://github.com/yuorme/tax-visualizer/pull/995) reconciles the statewide
`taxable_income_deductions` with the ordinary deduction plus
[Schedule 1-A lines 37–43](../sources/p672-schedule-1a.txt). PE US 2.162.1 includes the latter
in `parameters/gov/irs/deductions/deductions_if_not_itemizing.yaml`. The offline test checks
both parts and their sum independently in both views even when taxable income floors at zero.
The aligned capture supplies taxable income but lacks the separate deduction fields. The
[shared scorer](../../../../scripts/us/acceptance/compare.ts) uses the statewide Schedule 1-A
amount and, for two standard elections, the statewide ordinary deduction. For itemizers it
derives the aligned total from aligned AGI less positive taxable income.

| Profile | Ordinary | Schedule 1-A | Combined | Taxable |
| --- | ---: | ---: | ---: | ---: |
| Single retired | 18,150 | 6,000 | 24,150 | 0 |
| Joint retired | 35,500 | 12,000 | 47,500 | 0 |
| Single working | 18,150 | 2,076 | 20,226 | 120,174 |
| Joint working | 33,850 | 6,000 | 39,850 | 40,650 |

## Kentucky gifts and the annual effect

The [Kentucky correction](p972-ky-gifts.md) resolves all four former `ky-gifts` cases.
[KRS 141.010(21),
141.019(2)(a)–(m) and 141.0101](../sources/p736-de-ky-ky.txt) and
[2026 KY-1345 pp. 5–6](../sources/p4-sc-ky-efile.txt)
adopt the December 31, 2025 IRC for tax years beginning in 2026. The codification includes both
HB 757 and HB 869. Neither the exclusions nor the depreciation rules remove [§170(b)(1)(I)
and the effective date of PL 119-21 §70425](../sources/p4-fed-usc-170.txt#L182). Apply the
0.5% floor to cash gifts, even on a Kentucky-only itemization.
The prior [Schedule A line 7](../sources/p4-sc-ky-schedule-a.txt)
records the payment. It predates the new limit.

In the pinned wheel under `variables/gov/`, `states/ky/tax/income/deductions/ky_itemized_deductions_unit.py`
lines 20–37 start with `itemized_deductions_less_salt`, excluding medical and second-home interest.
`irs/income/taxable_income/deductions/itemizing/charitable_deduction.py` lines 198–202 apply the
floor. With no other adjustments, 3.5% × (AGI − principal interest − gift + 0.005 × AGI) reproduces
the raw state liability within one cent in each view.
Use the statutory payments from the current export for both views. The app and worksheet
reprice federal income after each change to local payments. The PE state column is common
to the two views. No replacement or exclusion applies.

| Profile | PE state | State payment | Federal aligned | Federal statewide |
| --- | ---: | ---: | ---: | ---: |
| Single high owner | 8,918.6875 | 8,919 | 54,575.38 | 53,052.99 |
| Single high renter | 9,793.6865 | 9,794 | 63,278.22 | 61,613.10 |
| Joint high owner | 13,255.9570 | 13,256 | 70,235.94 | 68,501.38 |
| Joint high renter | 14,515.9580 | 14,516 | 79,000.15 | 77,265.59 |

Single AGI $298,328 gives $20,000 − $1,491.64 of deductible gifts. The owner adds $25,000
interest. The $8,000 gift edit leaves $7,708 and $7,537 after rounding at $58,328 single
and $92,529 joint AGI. State tax is $1,772 and $2,975. Both retain the federal standard deduction.

**Worked KY joint high owner.** $280,000 + $170,000 − $7,471 = $442,529. Round $30,000 −
$2,212.645 to $27,787, add $36,000 interest and tax $378,742 at 3.5%, giving $13,256. Lawrenceburg
has $0 occupational charge. Add $5,085.249294 county and $2,142.087970 city for the statewide
[per-worker estimate](p1182-ky.md). Federal SALT rises from $15,033.574447 to $22,260.911711 including $1,777.574447
property. Deduct another $63,787.355. On $356,480.733289 taxable, $35,932 + 24% of the excess
over $211,400 less $2,250 child credit gives $68,501.3760. The statewide signed sum is

```text
68,501.3760 federal + 13,256 KY + 7,227.337264 local + 0 employee state
+ 21,979 Social Security + 6,416.6705 Medicare + 1,732.761 additional
+ 2,126 sales + 1,777.574447 property + 211.172935 federal fuel + 291.763303 KY fuel
= 123,519.6554 statewide
```

Lawrenceburg uses $70,235.9369 federal and totals $118,026.8791. Its aligned PE comparison
totals $118,026.8365 after adding the same sales, property and fuel, a +$0.04 difference.

## Local charges and state returns

- **DE.** [Wilmington's rate](../sources/p4-sa-fix-de-wilmington.txt) and the
  [authority limit](../sources/p4-sa-de-local-authority.txt) give zero county tax and zero in
  Kent County. Use 1.25% × [73,512 residents, place 77580](../sources/p4-sa-census-places.txt)
  / [1,059,952 statewide, 040/10](../sources/p4-sa-census-counties.txt) on gross wages for the
  city proxy. [19 Del. C. §§3701(24), 3705(b),(d)–(f)](../sources/p4-sa-de-leave.txt)
  and [1401 §§5.5, 6.4.5](../sources/p736-de-ky-de.txt) use each worker's capped FICA wages.
  Assume [25+ covered workers](../sources/p4-sa-de-labor.txt), no waiver or private plan and half of
  0.32% parental + 0.4% medical + 0.08% family withheld. Include the 0.4% once in payroll.
  [Rev. Rul. 2025-4 holding 1](p545.md) includes it in an itemizer's line 5a payment.
  For the joint high owner, ($184,500 + $170,000) × .004 = $1,418. Add that to $22,396
  state income tax and $1,935.3655 property to get $25,749.3655 SALT in Kent County.
  The statewide city charge of $390.1167 raises SALT to $26,139.4823 before rounding
  and reduces federal income tax by $93.6280 at 24%. Neither charge is a second payroll tax.
- [PIT-RES instructions lines 6–23, 26–34 and Schedule II](../sources/p587-de-pit-res-instructions.txt),
  [§§1106–1110](../sources/p4-sa-de-law-base.txt), [§§1114, 1117](../sources/p4-sa-fix-de-personal-credit.txt)
  and [line 31](../sources/p765-de-return.txt) govern.
  Follow [status 4](p414-south-atlantic.md#delaware-status-4-verification-587)
  and [p856](p856.md#delaware) for each
  pension, benefit, line 11 exclusion and age box. Compare joint with status 4, a common deduction
  method and proportional allocation of unassigned items. Retain property and remove income taxes.
  Use the [midpoint table](../sources/p4-sa-fix-de-table.txt) below $60,000 and
  [rate schedule](../sources/p4-sa-de-tax-rates.txt)
  above. Allocate $110 per person and extra age-60 box, then half of Form 2441 to the lower taxable
  column. Compare 20% nonrefundable EIC against 4.5% refundable on the higher column. For the head
  with two children, $418 − $330 − $297 = −$209 net. Never deduct that refund a second time.
- **KY.** [Anderson N/A](../sources/p4-sc-ky-county-rates.txt), the
  [city register](../sources/p4-sc-ky-city-register.txt)
  and [employer inventory](../sources/p4-sc-ky-university-payroll.txt) support the assumed ordinary
  zero at Lawrenceburg, place 44146. Statewide, rebuild the [$75,000 benchmark](p4-sc.md#kentucky)
  from the [107 pinned source extracts and normalized schedules](../../../../tests/us/p4-sc/packets/KY-local.json).
  Use [Census 050 county and 157 place parts](../sources/p4-sc-ky-population.txt), largest remainders
  for block splits, day-weighted levy periods and the county residuals. Include Boone $625, Campbell
  $775, [Clark credit](../sources/p4-sc-ky-clark-credit.txt),
  [Daviess exclusion](../sources/p4-sc-ky-owensboro-return.txt)
  and district charges once. Divide the population-weighted dollars across 560 areas by 4,606,864
  and $75,000. Replace the 15 limited contributions with the [fee per worker](p1182-ky.md) before
  [§125 and deferrals](../sources/p4-sc-ky-kenton.txt).
  The occupational charge is the same amount paid on line 5a. No separate wage tax or local refund.
  Older rates, absent-city zeros, school boundaries and the linear benchmark are estimates.
- [Form 740 lines 5–24](../sources/p4-sc-ky-return.txt), [Schedule M 9–10](../sources/p849-ky-m.txt),
  [P 1–4](../sources/p849-ky-p.txt) and [ITC B–C](../sources/p849-ky-itc.txt) remove taxable benefits,
  exempt up to $31,110 of each private pension and allow $40 per age-65 box. Compare one $3,360
  deduction to one per earning spouse and proportional itemization. Round columns before pooling.
  [KY-1345 pp. 6–7](../sources/p4-sc-ky-efile.txt) and [KRS 141.066](../sources/p4-sc-ky-family-law.txt)
  give full family credit below the size threshold and zero above 133%. All cases fall in these
  extremes using the greater AGI. [KRS 141.067](../sources/p763-ky-067.txt) then takes 20% of
  allowed federal care, $208 or $420. No other [special claims](../sources/p4-sc-ky-credit-inventory.txt).
  [Employee UI](../sources/p4-mw-ui-financing.txt), [disability](../sources/p4-w-dol-tdi.txt) and
  [leave inventory](../sources/p4-sc-leave-inventory.txt) support zero other worker charges in both states.

**Worked DE joint working senior owner.** [p856](p856.md) gives AGI $55,000 + $25,500 = $80,500.
Federal taxable is $80,500 − $33,850 − $6,000 = $40,650. Delaware removes benefits and $9,000.
The $46,025 midpoint yields $2,168 less $440 = $1,728. PE uses continuous tax of $1,726.50
and $4,382 federal. Standard holds in both views. The state payment is $1,728, plus $47.680933
city statewide. The app and worksheet agree on

```text
4,385 federal + 1,728 DE + 3,410 Social Security + 797.50 Medicare + 220 leave
+ 1,500 property + 134.984382 federal fuel + 168.730477 state fuel + 0 sales
= 12,344.2149 Kent County, or 12,391.8958 with the city estimate
```

## Shared worksheet and conditional facts

Use the [15 profile inputs](../../../../data/us/2026/publication/profiles.yaml) for ordinary full-year
residents and workers. Owner and renter differ only as specified, including interest. The DC and KS
home columns keep spending, value, premiums and miles from home. All survey, location, timing,
prior-form and household proxies here are **estimated: true** under [#904][task] and [#736][integration].
The [DE worksheet](../../../../tests/us/p736/states/DE/worksheet.py) supplies the shared federal
calculation. The [KY worksheet](../../../../tests/us/p736/states/KY/worksheet.py) supplies Form 740,
checks the local packet and all source pins, and reweights gasoline.
Both use the [common generator](../../../../scripts/us/acceptance/worksheet.py)
and adapt the [Vermont federal worksheet](p736-vt.md) to these facts.

- Read [KFF worker contributions](../sources/p4-fed-kff.txt) of $1,672 single or $7,471 family once
  from the higher earner unless overridden. [Section 125](../sources/p4-fed-irs-fringe.txt) reduces
  box 1 and FICA. [Traditional deferrals](../sources/p4-fed-irs-401k-treatment.txt) reduce only
  box 1. Roth reduces neither. [Pub. 15](../sources/p4-fed-irs-p15.txt) gives 6.2% per worker
  up to $184,500 and 1.45% on all FICA wages. [8959 lines 5–7](../sources/p736-irs-8959.txt)
  add 0.9% over $200,000 or $250,000 joint. Use [Pub. 915 worksheet 1](../sources/p791-irs-915.txt)
  for benefits. See [p849](p849.md#kentucky) and [p856](p856.md) for senior ages and private pensions.
- [IRS 2025 sales tables](../sources/p4-mw-irs-2025.txt#L1151) use box 1 plus gross pension and
  benefits, by household size. Divide by the heading rate and apply
  [2026 combined rates](../sources/p4-mw-sales-2026.txt)
  of [6% KY](../sources/p4-sc-ky-sales.txt) and [zero DE](../sources/p4-sa-de-sales.txt). For DE's
  sales-rate edit use the same income cell in all 46 donor tables weighted by 333,154,013 Census
  residents. Single spending $11,378.0169 × 9% gives $1,024.0215.
- [ACS 0400000US10, 21, 11 and 20](../sources/p4-sc-acs-housing.txt) supply B25064 monthly rent,
  B25077 value and B25090/B25082 tax per dollar. No direct renter property charge, additional relief
  or special claims. For the [assumed parcels](https://github.com/yuorme/tax-visualizer/issues/794),
  use [DE approval](../sources/p856-de-application.txt) and [school credit](../sources/p856-de-school.txt)
  on $200,000 × (6 + 4) mills less half the school portion capped at $500. Paid up, domiciled since
  2012, applied by April 30 and 65 by June 30. [KY qualification](../sources/p849-ky-relief.txt) and
  [2025–26 amount](../sources/p849-ky-home.txt) give ($249,100 − $49,100) × .008 = $1,600 once.
- Multiply [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt) rural and urban interstate, other arterial
  and remaining volumes by [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt) car plus light truck shares.
  Divide miles by [DL-201 drivers](../sources/p4-mw-fhwa-drivers-2024.txt) for each home, giving
  9,586.441746 DE and 14,997.268671 KY per adult.
  Weight [NRCan](../sources/nrcan-passenger-transportation-variables.txt)
  7.7 and 10 by 9.871 × 13,261 and 11.506 × 15,180, round to 9.0 L/100 km and multiply miles by
  [1.609344 × .09 / 3.785411784](../sources/p4-fed-nist-units.txt).
  [EIA January and July E4 and D16](../sources/p4-sa-eia-fuel.txt)
  give 18.4¢ federal and 23¢ DE. [KY 26.4¢](../sources/p4-sc-ky-gas.txt) includes 1.4¢ storage.
  Subtract [10¢ for 31 days](../sources/p4-sc-ky-gas-order.txt) and
  [20 more days in 33 places](../sources/p4-sc-ky-gas-extension.txt#L24)
  covering 1,081,666 residents, uniform purchases, for 25.4220¢. Count no second sales levy.
- [Rev. Proc. 2025-32](../sources/p4-fed-irs-inflation.txt) and the [1040 table](../sources/p672-tax-table.txt)
  supply age additions, deductions, brackets and tax. Compare standard plus §170(p) with Schedule A
  [principal interest](../sources/p4-fed-usc-163.txt), qualifying gifts,
  [medical over 7.5%](../sources/p4-fed-usc-213.txt)
  and [SALT](../sources/p4-fed-irs-salt-correction.txt) capped at $40,400. Property plus the larger of
  sales and remittances, with state remittance floored at zero before local tax. [AMT](../sources/p4-fed-usc-55.txt)
  does not bind here. Use [2441](../sources/p4-fed-usc-21.txt) before [Schedule 8812](../sources/p4-fed-irs-ctc.txt),
  $2,200 per qualifying child before phaseout, up to $1,700 refundable subject to 15% over $2,500.
  Use the [EIC table](../sources/p736-nm-eic.txt) and [alternate rows](../sources/p736-vt-eic.txt)
  for eligible SSNs and qualifying resident children. Count each refundable credit once.

### What the fixture choices cost

The figures below are alternative minus filed USD from the worksheet’s optional `compute` arguments.
The publication cases assume the stated facts. Keep the alternatives separate from the PE differences.
See [#904][task], [#794](https://github.com/yuorme/tax-visualizer/issues/794) and
[#696](https://github.com/yuorme/tax-visualizer/issues/696) for the fixture scope.

| Change to the assumed facts | DE | KY |
| --- | ---: | ---: |
| Head care ineligible, either tenure | +1,057 | +746 |
| Joint care ineligible, either tenure | +3,150 | +2,520 |
| Neither saver qualifies on the joint traditional edit | +400 | +400 |
| No approved senior parcel reduction | +500 | +392.80 |
| Working single loses pension domicile qualification | +825 | 0 |
| Employer pays full employee share, joint high owner | −1,077.68 | 0 |
| Premium after-tax, joint high statewide owner | +2,704.53 | +2,527.45 |
| No deductible gifts, joint high statewide owner | +8,063.57 | +7,408.45 |
| No eligible mortgage interest, same owner | +10,445.76 | +9,597.60 |
| Ineligible medical expenses on single owner edit | +516 | 0 |
| Local tax on box 1 instead of gross, joint high statewide owner | −4.92 | −86.03 |
| Zero local tax, same owner | −296.49 | −5,492.78 |
| All personal eligibility alternatives together, same owner | +20,297.05 | +18,682.93 |

Assume documented work-related expenses, eligible providers and no reimbursements or excluded benefits.
$6,000 for one and $7,000 + $5,000 for two give $3,000 × 40% capped at $1,038 and $6,000 × 35% =
$2,100. Ineligibility changes federal child-credit usage too. On the joint $10,000-per-worker
traditional edit, [Form 8880 lines 2–12](../sources/p4-fed-irs-savers.txt) gives 10% of $2,000 each
assuming no student, dependency or distribution disqualification. Roth alone gives no award.
The combined probe removes care, saver, parcel, pension domicile, interest, gift and medical eligibility,
sets premiums after-tax and removes employee leave withholding. The geography alternatives are separate.
Wilmington instead of the statewide city proxy adds $3,978.51 on the joint high owner. Replacing
Lawrenceburg with the statewide estimate illustrates geographic variation.

## Reproduce

From the repository root after `fnm exec --using=26 npm ci`, run the offline comparison with
Python 3 on PATH. [DE](../../../../tests/us/p736/states/DE/evidence.json) and
[KY](../../../../tests/us/p736/states/KY/evidence.json) each bind the keyed inputs, cached
publisher extracts, local worksheet, hand rows, PE observations and raw differences. Both use
the existing aligned capture by digest. Each new statewide digest also binds the county and city
charges and the local and state payments at four decimals.

```sh
a=scripts/us/acceptance
fnm exec --using=26 node --import tsx "$a/batch.ts" --exceptions DE KY
fnm exec --using=26 node --import tsx --test --test-concurrency=2 tests/us/p736/batch.test.ts tests/us/p736/states/DE/state.test.ts
```

After independent review of [#1182](p1182-ky.md), expect two empty exception lists.
The single-owner mutations in both states erase the aligned
county zero, replace the statewide city payment with zero and combine two $9 errors in state
income and property. Each fails independently, including the $18 combined error.

For byte reproduction in scratch, set `PE_PYTHON` to the absolute path of
[Python 3.12 with PE US 2.162.1 and core 3.39.0](p736.md#reproduce-the-comparison).
Only the 60 new hand and statewide rows need generation. The preview checks the original
aligned inputs and capture digests.

```sh
set -e
d=$(mktemp -d)
a=scripts/us/acceptance
for state in DE KY; do
  dir=tests/us/p736/states/$state
  fnm exec --using=26 node --import tsx "$a/export.ts" --staged "$state" > "$d/$state"
  python3.12 -B "$a/worksheet.py" "$state" < "$d/$state" > "$d/hand.csv"
  cmp "$d/hand.csv" "$dir/hand.csv"
  "$PE_PYTHON" -B "$a/oracle.py" --supplement "$d/hand.csv" < "$d/$state" > "$d/supplement.csv"
  cmp "$d/supplement.csv" "$dir/supplement.csv"
done
```

[task]: https://github.com/yuorme/tax-visualizer/issues/904
[integration]: https://github.com/yuorme/tax-visualizer/issues/736
