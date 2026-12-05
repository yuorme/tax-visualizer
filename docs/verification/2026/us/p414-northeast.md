# Northeast production batch 1

Connecticut, Maine and New Hampshire use 2026 collector commit
`d6f9e0bbd0a8decc6c670a737664cc1d5de655f5` from `feat/415-us-data-northeast`.
The [manifest][pins] pins 69 collector files by SHA-256, including 3 columns, 12 derivation packets and
54 extracts. The packets moved from the collector's `tests/us/p4-ne/packets/` to the commit-named evidence
directory. Each file retains its collector bytes, including the shared extracts already present on main.
Housing, driving, IRS spending and local income replay for all three states. The [reference blocks][references]
retain the collector's published examples and calculated bracket cases for these states, and add transcribed
publisher schedules and property-credit coordinates. The region registry reuses matching source IDs already
loaded by main. The frozen P6 fixtures already carry the records for their own inputs.

## Independent P8b household calculations

The move preserves the [P8b household entries][p8b] and drops destination-specific overrides. The owner has
$101,000 gross wages less a $1,000 Section 125 premium, $18,000 mortgage interest, a $400,000 home and $20,000
taxable spending. The joint renting family has $104,000 gross wages less $4,000 of Section 125 premiums and
a $5,000 traditional deferral, leaving $95,000 AGI, and has $12,000 taxable spending and an eight-year-old.
Both have $100,000 FICA wages, so Social Security is $6,200, Medicare is $1,450 and additional Medicare is zero.
At $62,800 taxable after the $32,200 standard deduction, the renter's federal tax-table midpoint of $62,825
gives $7,043 less the $2,200 federal child credit, or $4,843.

The owner uses 10,000 miles × 1.609344 km/mile × 8 L/100 km ÷ 3.785411784 L/US gal, or 340.114966 US gal.
Federal fuel tax is $62.581154 at $0.184/gal. Each state owner bill uses ACS aggregate taxes (B25090)
divided by aggregate value (B25082), multiplied by $400,000. The renter has no direct property or fuel tax.
The owner elects federal itemized deductions using property and income tax in all three states, while the
renter uses standard. The owner takes the $50-wide federal table row containing taxable income. Federal
AMT and local wage tax are zero for these cases. [IRS 2026 table instructions][irs] · [ACS packets][packets]

### Connecticut

- **Owner.** AGI and taxable income are both $100,000. Table B gives $4,750, Table C adds $225 (nine × $25),
  and Tables D and E are zero. Schedule 3 starts at $300 and reduces it 90% at this AGI, leaving $30 and
  $4,945 state tax. Paid Leave is $500. The preliminary state tax payment including mandatory leave is $5,445,
  above the $899 IRS optional sales-tax amount. Property is $400,000 × 7,449,597,500 ÷ 550,296,230,700 =
  $5,414.972580. Federal taxable income is $100,000 − $18,000 − $5,445 − $5,414.972580 = $71,140.027420.
  The $71,125 midpoint gives $10,360. Sales at 6.35% are $1,270. Gas at $0.5143/gal is $174.921127,
  including the collector's capped petroleum gross earnings proxy. Yearly tax is **$30,377.47**.
- **Renter.** $95,000 taxable gives $400 + 4.5% × $75,000 = $3,775. Add-back and recapture are zero. The
  10% personal credit rounds to $378, leaving $3,397 in state tax. Paid Leave is $500 on the household's
  $100,000 FICA wages. The preliminary estimate follows the joint standard election and is $3,397. Sales
  are $762, for **$17,152.00** yearly tax. [CT-1040ES tables A–E][ct-es] · [CT Schedule 3][ct-resident]

### Maine

- **Owner.** Property is $400,000 × 1,820,771,800 ÷ 202,596,679,600 = $3,594.869972. Maine itemizes the
  $18,000 mortgage interest and the owner property tax. The rounded $21,595 is below the $37,100
  nonmedical cap and above the $15,700 standard deduction. No phaseout applies. After the $5,300
  exemption, $73,105 taxable gives $4,117 + ($73,105 − $64,850) × 7.15% = $4,707.2325, rounded to
  $4,707. The $500 PFML premium brings the preliminary payment to $5,207, above $696 of optional IRS sales
  tax. Federal taxable is $100,000 − $18,000 − $5,207 − $3,594.869972 = $73,198.130028.
  The $73,175 midpoint gives $10,811. Sales at 5.5% are $1,100 and fuel at $0.31452/gal is $106.972959.
  Yearly tax is **$28,532.42**.
- **Renter.** $95,000 less $31,400 and two $5,300 exemptions yields $53,000 taxable. This is below
  $54,850, so the tax is 5.8% × $53,000 = $3,074. The age-eight dependent qualifies for $315, giving
  $2,759 tax and preliminary payment. Income exceeds both fairness credit limits. Sales are $660 and
  PFML is $500, making yearly tax **$16,412.00**. [MRS schedules][me-rates] · [Dependent statute][me-child]

### New Hampshire

- **Owner.** Wage, general sales and mandatory state employee payroll taxes are zero. Property is
  $400,000 × 3,070,737,400 ÷ 224,819,817,900 = $5,463.463904. AGI exceeds the DP-8 limit. Federal
  taxable income is $100,000 − $18,000 − $5,463.463904 = $76,536.536096. The $76,525 midpoint gives
  $11,548. The published fuel rate including applicable fees is $0.23746/gal, or $80.763700. Yearly
  tax is **$24,804.81**.
- **Renter.** All state and local lines are zero in this case. Federal income tax and FICA give yearly tax of
  **$12,493.00**. RSA 77's interest and dividends tax was repealed effective January 1, 2025. The repeal
  is a data and statutory reference because the household contract accepts wages only.
  [NH ACFR][nh-acfr] · [RSA 77 repeal][nh-repeal] · [EIA fuels][fuel]

| 2026 yearly tax | Connecticut | Maine | New Hampshire |
| --- | ---: | ---: | ---: |
| NY owner | $30,377.47 | $28,532.42 | $24,804.81 |
| TX renting family | $17,152.00 | $16,412.00 | $12,493.00 |

The [goldens][goldens] pin each election, preliminary payment, taxable base, tax line and complete yearly total.

## Whole-dollar probes and isolated mutations

- **CT.** Each Table B floor is probed below, at and above the boundary. The DRS initial-tax examples
  include $335 at $13,000 single, $513 at $22,500 joint and $500 at $20,000 head. Tables C and D are
  separate transcriptions and their sum is checked at every cutoff. Table A loses $1,000 per $1,000
  or fraction over the relevant limit. Table E's decimal is applied to tax at both ends of each band.
  Schedule 3 checks liability and maximum caps, all 15-point phaseout steps and the zero award. The
  $20 liability case first uses $2 of personal credit, leaving $18 for Schedule 3. Paid Leave checks
  $184,499, $184,500 and $184,501. At $184,499, unrounded annual withholding is $922.495. EITC gets
  $250 once with a qualifying child. The alternative minimum tax is zero for both moved wage households.
- **ME.** Revised schedule floors use the published rounded bracket bases. The 2% surcharge uses four
  status limits and probes the first whole dollar after rounding ($25 of excess). Deduction and
  exemption worksheets round the phaseout ratio to four decimals and the reduction to dollars before
  subtracting. Probes check start, first dollar, midpoint and end. Itemized medical above the $7,500
  federal floor adds $2,500 to the $37,100 state nonmedical limit. For dependents under six, $315 doubles
  to $630. Starting at the applicable AGI step, $20 of credit drops per $500 or part. The EITC test checks
  the age-18 expansion and the 50% and 25% shares. The two official PFML examples give $250 and $922.50.
- **ME fairness.** Indexed sales-tax credit starts at $155 single and $220 joint or head. The latter two
  have indexed $30 and $60 additions in their larger dependent columns. The drop is $10 per $500 over
  $26,050 single, $15 per $750 over $39,050 head and $20 per $1,000 over $52,100 joint. The property
  calculation subtracts rounded 4% of income from the smaller of the property payment and the indexed
  $2,600, $3,350 or $4,150 base, then floors at zero and caps at $1,500. At $20,000 income,
  $12,000 qualifying rent × 15% less $800 gives $1,000. For unknown utilities in the ACS rent proxy,
  first reduce the rent by 15%, leaving $730 after the $800 income share.
  [ME sales law][me-sales-fairness] · [ME property law][me-property] · [ME prior form][me-fairness]
- **NH.** RSA 198:57 awards 100%, 60%, 40% or 20% of the eligible state education tax. Both sides of
  every income cutoff are probed. Above $37,000 single or $47,000 joint/head there is zero relief.
  A zero bill or a bill already net of relief yields no additional award. Apply the DRA's published
  DP-8 example to show the missing computation. At $21,700 joint AGI, the $220,000 assessed value is
  limited to $187,220, then $187.22 × $1.15 × 100% rounds to $215.30. Wage tax also stays zero around
  the former I&D exemptions and at $1 million. [RSA 198:57][nh-property] · [DRA worked example][nh-dp8]

The tests independently alter one loaded data field at a time. Each unmodified assertion passes and
each mutated assertion fails with the expected field label. The 21 mutations cover CT's bracket rate,
add-back, recapture, exemption, personal credit, owner reduction, EITC and Paid Leave. ME mutations
cover the top rate, surcharge, two phaseouts, dependent credit, sales step, sales/dependent columns,
two-dependent property threshold, refundable property maximum and PFML cap. NH mutations cover the
repealed I&D rate, property relief cap and ACS owner rate.

## Supplements and follow-ups

- ME's sales fairness dependent-column maps and head-of-household property threshold use the frozen P6c
  parameters and their prior-form carry-forward or statutory indexing evidence. The prior form and
  2026 law support the estimated indexed amounts. The final 2026 fairness worksheet is still needed
  to confirm them. The child-care expense percentages and limits, adult-care order of operations,
  student-loan credit and senior/disabled-veteran fairness provisions are retained in the import.
- CT's prior resident form supplies the one-vehicle limit for nonjoint filers and the two-vehicle limit
  for joint filers, carried forward to 2026. The engine credits a qualifying home bill only. A renter
  with $300 of eligible vehicle property tax at $40,000 single AGI can claim it under Schedule 3,
  subject to liability, but the scenario has no motor-vehicle tax input. The collector also retains
  data for stillbirth, licensed family child-care homes, minimum-tax carryforward and senior/disabled
  housing relief. [CT Schedule 3][ct-resident]
- NH validates the two-adult and age-18 definitions from P6c, and records the RSA 77 repeal as an
  explicit zero rate. The engine surfaces a coverage gap for otherwise eligible homeowners with positive
  property bills. DP-8 needs the town's education mill rate, equalization ratio and the qualified portion
  of the local assessment. The ordinary household bill cannot supply these. The owner relief cutoffs and
  award fractions stay in data, along with veteran, blind and elderly programs and the lower 2026 ceiling
  for the optional surviving-spouse service-death credit. [RSA 198:56][nh-definitions] · [RSA 198:57][nh-property]
- The wage-household contract excludes ages 65 and up and independently filed married returns. The reference
  tests still check the separate schedules and credit parameters at their stage inputs. The ME childless
  EITC worksheet substitutes age 18 or older for the federal age check, which matters when older workers
  enter scope. The senior and disabled-veteran property branches remain inventory only. [ME EIC worksheet][me-eic]

[pins]: ../../../../tests/us/p414-northeast/imports-batch1.json
[references]: ../../../../tests/us/d6f9e0bbd0a8decc6c670a737664cc1d5de655f5/reference-values.json
[p8b]: ../../../../tests/us/p8b/households.json
[packets]: ../../../../tests/us/d6f9e0bbd0a8decc6c670a737664cc1d5de655f5/packets/
[goldens]: ../../../../tests/us/p414-northeast/golden-batch1.json
[irs]: ../sources/p4-fed-irs-draft-tables.txt
[ct-es]: ../sources/p4-ne-ct-estimated-2026.txt
[ct-resident]: ../sources/p4-ne-ct-resident-2025.txt
[me-rates]: ../sources/p4-ne-me-rates-2026.txt
[me-child]: ../sources/p4-ne-me-dependent-law.txt
[me-eic]: ../sources/p4-ne-me-eitc-2025.txt
[me-property]: ../sources/p4-ne-me-property-law.txt
[me-sales-fairness]: ../sources/p4-ne-fix-me-sales-credit-law.txt
[me-fairness]: ../sources/p4-ne-me-fairness-2025.txt
[nh-acfr]: ../sources/p4-ne-fix-nh-acfr.txt
[nh-repeal]: ../sources/p414-nh-id-repeal.txt
[nh-property]: ../sources/p4-ne-nh-property-law.txt
[nh-definitions]: ../sources/p6c-ne-r1-nh-household.txt
[nh-dp8]: ../sources/p414-nh-dp8-example.txt
[fuel]: ../sources/p4-ne-eia-fuel-2026.txt
