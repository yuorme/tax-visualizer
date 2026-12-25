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
  $2,759 net tax. The preliminary payment stays $3,074. Income exceeds both fairness credit limits. Sales are $660 and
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
  DP-8 pays separately even when another credit reduces the property bill to zero.
  In the DRA's example, at $21,700 joint AGI the $220,000 assessed value is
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
- CT's [2026 instructions](../sources/p859-ct-instructions.txt) confirm one vehicle for nonjoint filers
  and two for joint filers. Schedule 3 combines eligible vehicle payments with any qualifying
  home bill. The engine-only vehicle input gives a renter who paid $300 at $40,000 single AGI a $300 credit.
  The [verification note](p597.md) explains the open question about yearly vehicle tax costs. The collector also retains
  data for stillbirth, licensed family child-care homes, minimum-tax carryforward and senior/disabled
  housing relief. [CT Schedule 3][ct-resident]
- NH validates the two-adult and age-18 definitions from P6c, and records the RSA 77 repeal as an
  explicit zero rate. The engine surfaces a coverage gap for otherwise eligible homeowners who omit parcel
  details. DP-8 uses the town's education mill rate, ratio and qualified portion
  of the local assessment. The ordinary household bill cannot supply these. The owner relief cutoffs and
  award fractions stay in data, along with veteran, blind and elderly programs and the lower 2026 ceiling
  for the optional surviving-spouse service-death credit. [RSA 198:56][nh-definitions] · [RSA 198:57][nh-property]
- The contract excludes independently filed married returns. Stage tests cover the separate schedules.
  [Batch 7](p838.md) enables ME seniors, blindness, the childless EITC age substitution (18 and older)
  and senior and disabled-veteran property fairness. [ME EIC worksheet][me-eic]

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

# Northeast production batch 2

Massachusetts, New Jersey and Rhode Island use the same collector commit
`d6f9e0bbd0a8decc6c670a737664cc1d5de655f5`. The [batch 2 manifest][pins-2] pins all 80 imports, including
three columns, twelve derivation packets and 65 state and shared extracts. The #599 review changed the
New Jersey column's child-credit evidence. P.L. 2026, c. 26 publishes the age limit, $80,000 cap and
all five band ceilings. The manifest records the collector and production hashes for that column.
The [reference blocks][references-2] retain the collector's reference rows and add transcribed
publisher brackets, credit bands and worked table entries. All four packets per state replay against
production. The region registry reuses existing source IDs and the frozen P6 fixture source registries
already cover their inputs.

## Independent P8b household calculations

Both households use the same federal wage, FICA, rent and owner inputs introduced in batch 1. The renter's
`$95,000 − $32,200` produces $62,800 federal taxable and $4,843 federal income tax after the $2,200 child
credit. Both have $6,200 Social Security and $1,450 Medicare. The owner uses 340.114966 gallons and owes
$62.581154 of federal fuel tax. For each state the owner's ACS bill is $400,000 multiplied by aggregate
owner tax divided by aggregate home value. Federal itemization uses the higher preliminary state tax
payment and the bill, plus the $18,000 mortgage interest. There is no local income tax in either scenario.
[P8b households][p8b] · [IRS 2026 table instructions][irs] · [EIA fuel rates][fuel]

### Massachusetts

- **Owner.** The ACS bill is `$400,000 × 12,879,992,300 ÷ 1,368,115,191,800 = $3,765.762526`.
  Subtract the $4,400 single exemption and $2,000 FICA deduction from $100,000 Massachusetts wages.
  Tax on $93,600 is $4,680 at 5%. PFML is $181.80 family and $282.80 medical on $101,000 gross at
  0.18% and 0.28%. Preliminary payment is $5,144.60. Federal taxable is $73,089.637474 and the
  $73,075 table midpoint gives $10,789. Sales tax is $1,250 at 6.25%, and fuel at $0.275593/gal is
  $93.733304. Yearly tax is **$28,755.68**.
- **Renter.** Subtract $4,000 FICA, $4,000 rent, $8,800 joint exemption and $1,000 dependent
  exemption from $95,000. Tax on $77,200 is $3,860. The age-eight child qualifies for the refundable
  $440 credit, leaving $3,420 net tax. The preliminary payment stays $3,860. PFML on $104,000 gross is
  $187.20 family and $291.20 medical. Sales tax is $750. Yearly tax is **$17,141.40**.
  [MA taxable base][ma-base] · [MA exemptions][ma-exemptions] · [MA rent][ma-rent] ·
  [MA rates][ma-rates] · [MA PFML][ma-pfml] · [MA child and family credit][ma-child]

### New Jersey

- **Owner.** The ACS bill is `$400,000 × 23,015,962,900 ÷ 1,436,187,203,700 = $6,410.296051`.
  NJ wages include the Section 125 premium and total $101,000. The $1,000 premium falls below the
  $2,020 medical floor. Subtract the $1,000 exemption and rounded $6,410 property deduction from
  wages, leaving $93,590. The resident table gives $3,834. The $1,500 ANCHOR payment leaves
  $2,334 on the state income line and enters federal income under the prior-year tax-benefit proxy.
  Worker premiums are $191.90 disability and $232.30 leave on $101,000,
  plus $171.36 unemployment and $19.04 workforce on capped $44,800. Eligible disability, leave
  and unemployment add $595.56, giving a $4,429.56 preliminary payment. Federal taxable is
  $72,660.143949 and the $72,675 table midpoint gives $10,701. Sales at 6.625% are $1,325. Fuel at
  $0.4915/gal is $167.166506. Yearly tax is **$29,264.64**. [Recovery calculation](p601-nj.md#household-goldens)
- **Renter.** NJ wages are $104,000 less the $5,000 traditional deferral. Qualifying premiums of
  $4,000 less 2% of $99,000 give $2,020 medical. Exemptions for two adults and one child are $3,500.
  On $18,000 rent, the 18% property equivalent is $3,240. The joint resident table on $90,240 gives $2,210.
  The child exceeds the age limit. The $450 ANCHOR proxy leaves $1,760 tax and $2,210 preliminary
  payment. Disability and leave on $104,000 are $197.60 and $239.20. UI and workforce on
  `$44,800 + $40,000` are $324.36 and $36.04. Sales are $795. Yearly tax is **$15,845.20**.
  [NJ estimated schedules][nj-schedules] · [NJ resident Worksheet H][nj-worksheet] ·
  [NJ Section 125][nj-wages] · [NJ withholding][nj-payroll] · [NJ ANCHOR][nj-anchor]

### Rhode Island

- **Owner.** The ACS bill is `$400,000 × 1,575,809,300 ÷ 171,314,046,700 = $3,679.346394`.
  Subtract $11,200 standard deduction and $5,250 exemption from $100,000 to get $83,550.
  The schedule gives `$3,076.88 + 4.75% × $1,500 = $3,148.13`. The draft resident table shows
  $3,149 for this taxable income. TDI/TCI at 1.1% of $100,000 adds $1,100 to the preliminary
  payment, giving $4,248.13. Federal taxable is $74,072.523606 and the $74,075 midpoint gives
  $11,009. Sales at 7% are $1,400. Fuel at $0.4112/gal is $139.855274. Yearly tax is **$28,188.91**.
- **Renter.** $95,000 minus the $22,400 joint standard deduction and three $5,250 exemptions
  gives $56,850. The schedule gives $2,131.875 and the draft resident table gives $2,133.
  That schedule amount is the preliminary payment. TDI/TCI excludes both the Section 125 premium
  and the traditional deferral. It is $1,045 on $95,000. UI is zero and sales are $840.
  Yearly tax is **$16,509.88**. [RI inflation advisory][ri-rates] · [RI draft table][ri-table] ·
  [RI payroll rates][ri-payroll] · [RI payroll wage exclusions][ri-wages]

| 2026 yearly tax | Massachusetts | New Jersey | Rhode Island |
| --- | ---: | ---: | ---: |
| NY owner | $28,755.68 | $29,264.64 | $28,188.91 |
| TX renting family | $17,141.40 | $15,845.20 | $16,509.88 |

The [six batch 2 goldens][goldens-2] pin both elections, preliminary payment, taxable bases, combined
income tax and all yearly lines.

## Whole-dollar probes and isolated mutations

- **MA.** The $10 zero-band exit and $24,000 Form 1 handoff use the table's upper-inclusive $50 bands.
  The 4% surtax begins above $1,107,750 and first rounds to a dollar at $13 of excess. Base probes cover
  the $4,400/$6,800/$8,800 exemptions, claimed dependents, per-worker $2,000 FICA cap, half-rent capped at
  $4,000, the federal itemized 7.5% medical floor, and the estimated 50% cash-charity cap. Single no-tax
  status applies through $8,000 and the limited-income credit through $14,000. The head and joint limits
  use their own thresholds and dependent add-ons. The latter computation leaves 10% of AGI above the
  no-tax limit when it reduces the ordinary liability. The $440 credit checks age 12/13, residence
  months six/seven, the birth-year exception and three children. The EITC is 40% of the federal award,
  rounded to a dollar. PFML uses gross wages to the $184,500 cap.
  [MA Form 1 table][ma-table] · [MA no-tax status][ma-no-tax] · [MA child and family credit][ma-child]
- **NJ.** All four filing statuses exercise the published A/B multiplication-minus-subtraction schedules
  on both sides of each floor. The working-adult filing gates are inclusive at $10,000 single/separate
  and $20,000 joint/head. Section 125 is taxable, qualifying traditional deferrals are excluded, and
  the medical deduction starts above 2% of NJ gross. Worksheet H candidates preserve distinct bases.
  They probe rounded 18% rent, the $15,000 cap, a $50 credit even with zero liability and election
  changes as property payments increase. The 2026 child credit is $1,250/$1,000/$750/$500/$250 at
  ceilings of $30,000/$40,000/$50,000/$60,000/$80,000, with a qualifying child age five or younger.
  The EITC uses 40% of the federal award, or $266 when age 18–24 alone disqualifies a worker from the
  federal childless award. Both NJ wage limits, $44,800 and $171,100, are probed.
  [NJ estimated schedules][nj-schedules] · [NJ resident Worksheet H][nj-worksheet] ·
  [NJ child credit statute][nj-child] · [NJ EITC][nj-eitc]
- **NJ property relief.** The ordinary ANCHOR owner proxy pays at most $1,500 through $150,000 and
  $1,000 through $250,000. The tenant proxy pays $450 through $150,000 if rent is positive. A gross
  owner bill limits the award and a bill marked net suppresses it. Stay NJ retains age 65, 12-month
  owner occupancy, the $500,000 2025 application threshold and a 50% original bill share. The
  published 2027 annualized cap is $6,500/$5,000/$4,000 through $100,000/$150,000/$200,000 for 2025
  facts. In 2026, three of the four original 2024-fact quarters imply 75% or up to $4,875.
  [NJ ANCHOR][nj-anchor] · [NJ Stay NJ][nj-stay]
- **RI.** Three brackets use floors $82,050 and $186,450 and published upper-band base tax. Whole-dollar
  AGI crosses each $7,450 phaseout step from $261,000, removing 20% of the deduction and exemption
  per step. Exactly $290,800 retains a fifth, and $290,801 retains zero. The 1% surtax starts in
  2027. The EITC is 16% of the federal award and combined TDI/TCI stops at $100,000 per worker.
  [RI inflation advisory][ri-rates] · [RI statute][ri-law] · [RI draft tax table][ri-table]
- **MA and RI property relief.** MA's Schedule CB retains age 65, $77,000/$96,000/$115,000 income limits,
  assessed value up to $1,371,000, $2,890 maximum and the 10% income share. A $4,500 bill plus
  50% of $1,000 utilities less 10% of $40,000 gives $1,000. The draft RI-1040H retains the age 65
  or disability rule and $41,425 income ceiling. The five brackets use two household-size columns.
  At $10,000 one-person income, a $1,000 owner bill less 4% of income gives $600. Rent of $6,000
  gives $1,200 at 20%, then subtracting $400 leaves $800 limited to $715. The test independently
  applies the published eligibility and award coordinates to these inventory rules.
  [MA Schedule CB][ma-senior] · [RI draft RI-1040H][ri-housing]

The tests change one loaded parameter at a time. Each original assertion passes and each mutant fails
with its field label. The 21 mutations cover MA flat tax, surtax, rent, exemption, limited-income limit,
residence, and senior maximum. NJ covers both schedule rates, deduction cap, election eligibility,
ANCHOR, Stay NJ, the child band and EITC. RI covers the top rate, both phaseouts, RI-1040H ceiling and
household column, and the TDI/TCI wage cap.

## Supplements and follow-ups

- **MA Form 1 and child credit.** The Form 1 table cutoff, zero band and width use the frozen 2025 Form 1
  instructions pending the final 2026 table. Child residence uses seven whole months, or age zero for
  the birth-year exception. The collector retains dependent-care replacement, adult-dependent extension,
  charitable and residential credits. Schedule CB needs senior age, taxable and nontaxable household
  income, subsidy, assessment and water/sewer facts. [Batch 7](p838.md) enables this worksheet.
  Draft/form carry-forwards and the estimated cash-charity interpretation remain open.
  [MA Form 1 table][ma-table] · [IRS residence definition][ma-residence] · [MA Schedule CB][ma-senior]
- **NJ property-tax election.** N.J.S.A. 54A:3A-20(a) permits eligible residents to elect the credit in place
  of the deduction. For a $33,000 head of household with a newborn, $2,500 of exemptions and $2,780 of
  qualifying rent, the $500 rent equivalent reduces taxable income from $30,500 to $30,000. The 2026
  Worksheet H compares $464 of table tax with $455 before other credits and points to the $50 credit.
  That election produces −$586 after the $1,000 child credit. The 2026 child credit depends on NJ taxable
  income, so the legal deduction raises it to $1,250 and produces −$795 on the same basis, before shared
  EITC and ANCHOR. The engine correctly selects the deduction, which is $209 better. The test pins both
  results. [N.J.S.A. 54A:3A-20(a)][nj-property-election] · [NJ resident Worksheet H][nj-worksheet] ·
  [NJ child credit law][nj-child]
- **NJ resident tax table.** NJ-1040 line 43 uses $50 table rows below $100,000 and the rate schedules
  beginning at $100,000. [NJ resident instructions][nj-worksheet] · [Verified midpoints](p601-nj.md#nj-1040-line-43)
- **NJ program timing and eligibility.** Working-age ANCHOR uses current household facts as a proxy for
  the prior claim year, including tenure and income. For example, a wage-only owner with current $150,000
  income and prior $250,001 income receives $1,500 in production and zero under the prior-year rules.
  [Batch 14c](p860.md) uses historical claims for senior examples and accepts personal payments for
  ANCHOR, Senior Freeze and Stay NJ. Use the taxable part of actual payments on Schedule 1.
  The 2027 payment bands remain outside the 2026 totals. [NJ ANCHOR][nj-anchor] ·
  [NJ Stay NJ][nj-stay] · [NJ Senior Freeze][nj-freeze]
- **RI resident table and housing.** The engine uses the continuous schedule below $100,000. At the
  draft table's $25,300 example it returns $948.75 on a published $950 entry. The draft cutoff and $50
  width are retained. RI-1040H requires age/disability, other household income and qualifying housing
  facts. [Batch 14b](p859.md) computes the $600 owner example and $715 renter cap.
  The final property and lead forms remain open under [#696](https://github.com/yuorme/tax-visualizer/issues/696).
  The collector
  also retains the nonrefundable dependent-care share and lead mitigation/abatement caps.
  [RI draft resident tax table][ri-table] · [RI draft RI-1040H][ri-housing]

[pins-2]: ../../../../tests/us/p414-northeast/imports-batch2.json
[references-2]: ../../../../tests/us/p4-ne/reference-values.json
[goldens-2]: ../../../../tests/us/p414-northeast/golden-batch2.json
[ma-base]: ../sources/p4-ne-ma-base.txt
[ma-exemptions]: ../sources/p4-ne-ma-exemptions.txt
[ma-rent]: ../sources/p4-ne-ma-rent.txt
[ma-rates]: ../sources/p4-ne-ma-rates-2026.txt
[ma-pfml]: ../sources/p4-ne-ma-pfml-2026.txt
[ma-child]: ../sources/p4-ne-ma-child.txt
[ma-no-tax]: ../sources/p4-ne-ma-no-tax.txt
[ma-table]: ../sources/ma-form-1-2025.txt
[ma-senior]: ../sources/p4-ne-fix-ma-senior-2026.txt
[ma-residence]: ../sources/p6c-ne-r1-irs-residence.txt
[nj-schedules]: ../sources/p4-ne-nj-estimated-2026.txt
[nj-worksheet]: ../sources/p860-nj-resident.txt
[nj-property-election]: ../sources/p414-nj-property-election-law.txt
[nj-wages]: ../sources/p4-ne-nj-cafeteria.txt
[nj-payroll]: ../sources/p4-ne-nj-ui-2026.txt
[nj-anchor]: ../sources/p4-ne-fix-nj-anchor.txt
[nj-stay]: ../sources/p4-ne-fix-nj-staynj.txt
[nj-freeze]: ../sources/p4-ne-fix-nj-freeze.txt
[nj-child]: ../sources/p4-ne-fix-nj-child-law-2026.txt
[nj-eitc]: ../sources/p4-ne-nj-eitc-current.txt
[ri-rates]: ../sources/p4-ne-ri-rates-2026.txt
[ri-law]: ../sources/p4-ne-ri-income-law.txt
[ri-table]: ../sources/p414-ri-tax-table-draft.txt
[ri-payroll]: ../sources/p4-ne-ri-payroll-2026.txt
[ri-wages]: ../sources/p4-ne-fix-ri-wages.txt
[ri-housing]: ../sources/p4-ne-ri-housing-2026.txt

## Northeast production batch 3 — Vermont

The [batch 3 manifest](../../../../tests/us/p414-northeast/imports-batch3.json) pins 44 files from collector
commit `d6f9e0bbd0a8decc6c670a737664cc1d5de655f5`. The four derivation packets, 38 source extracts and
dedicated renter-source test match the collector bytes. This includes three reused shared extracts. The manifest
keeps both hashes for the Vermont column reviewed in #602. The production tests replay the four packets and retain
the collector's corrected renter expectations. The existing renter residence parameter supplies the six-month minimum.

### Moved P8b households

Both cases retain $100,000 of FICA wages, with $6,200 Social Security, $1,450 Medicare and zero additional
Medicare. Vermont's state and weighted local sales rates total 6.39%. Local income tax is zero.

- **NY owner.** $101,000 gross less $1,000 Section 125 leaves $100,000 in box 1. Section 6061(5)(B) deducts
  employment taxes on included wages, so household income is $100,000 − $7,650 = $92,350. This is within the
  $109,100 limit and above the $90,000 higher-income threshold. The $400,000 home times
  $1,214,236,300 ÷ $87,714,311,700 gives
  $5,537.232301 as the ACS gross property estimate. The move drops the New York property override.
  Vermont requires the education/municipal split, equalized housesite value and town spending adjustment
  to compute the credit. The engine reports `vt-owner-property-credit` and a missing income-election line.
  The known subtotal is $5,537.232301 property + $1,278 sales + $7,650 FICA + $110 of Vermont Child Care
  Contribution (CCC) + $62.581154 federal fuel + $106.741588 Vermont fuel = **$14,744.56**.
  The fuel calculation uses 340.114966 US gallons and the Vermont rate
  `(181 × 0.3151 + 184 × 0.3126) ÷ 365`, reflecting the two effective periods. The owner remains unranked.
  [§ 6061(5)(B)](../sources/p4-ne-vt-renter-definitions.txt) ·
  [2027 limit and 2026 exemptions](../sources/p4-ne-vt-symposium-2026.txt) ·
  [§ 6066 owner calculation](../sources/p4-ne-vt-housing-law.txt)
- **TX renting family.** $104,000 wages less $4,000 Section 125 and $5,000 traditional deferral gives $95,000
  federal and state AGI. Federal standard deductions give $62,800 taxable. The $62,825 federal table midpoint
  gives $7,043 before the $2,200 federal child credit, leaving $4,843. Vermont deducts $15,700 plus three
  $5,400 exemptions to leave $63,100. The $63,100–$63,200 resident-table row uses the $63,150 midpoint.
  At 3.35%, $2,115.525 rounds to $2,116 for both preliminary payment and state tax, up from $2,113.85.
  Federal and state standard deductions win. The eight-year-old is over Vermont's age-six cutoff.
  AGI also exceeds the EITC and the highest three-person renter ceiling of $72,995. Income tax totals
  $6,959.00, up from $6,956.85. Sales are $766.80 and CCC is $95,000 × 0.11% = $104.50. With $7,650 FICA
  and zero direct property and fuel tax, the ranked yearly total moves from **$15,478.15 to $15,480.30**.
  [2025 IN-111 table](../sources/p4-ne-vt-income-2025.txt) · [2026 IN-114](../sources/p4-ne-vt-estimated-2026.txt) ·
  [CCC guide](../sources/p4-ne-vt-ccc-pdf.txt) · [IRS table instructions][irs]

### Schedule A review probes

Vermont IN-111 requires nearest-whole-dollar entries. For 2026 the schedule supplement carries forward the
prior resident-table cutoff and row widths. Applying the published 2025 bracket bases and rates at $100 row
midpoints, rounding once and keeping the zero first row reproduces all 750 rows across four filing statuses.
The estimate below uses that method with 2026 IN-114's preliminary rates and rounded bracket bases.
[2025 IN-111 instructions](../sources/p4-ne-vt-income-2025.txt) ·
[2026 IN-114 preliminary schedules](../sources/p4-ne-vt-estimated-2026.txt)

- **Single owner.** $120,002 wages less $7,850 and $5,400 gives $106,752 Vermont taxable income. The schedule
  gives $1,700 + 6.6% × ($106,752 − $50,750) = $5,396.132, rounded to $5,396. After $20,106 mortgage interest,
  a $5,000 net property bill and the state payment, federal taxable income moves from $89,499.868 to $89,500.
  The federal table midpoints of $89,475 and $89,525 give $14,397 and $14,408. With $7,440.124 Social Security,
  $1,740.029 Medicare, $132.0022 CCC and $5,000 property tax, yearly tax moves from **$34,105.2872 to $34,116.1552**.
  [2025 IN-111 line 8](../sources/p4-ne-vt-income-2025.txt) · [IRS table instructions][irs]
- **Joint owner.** $95,000 wages less $15,700 and three $5,400 exemptions gives $63,100 Vermont taxable income.
  The same row as the moved renting family raises the state payment from $2,113.85 to $2,116. With $28,385
  mortgage interest and a $5,000 net property bill, federal taxable income moves from $59,501.15 to $59,499.
  The federal table midpoints of $59,525 and $59,475 give $6,647 and $6,641. The $2,200 federal child credit
  leaves federal tax of $4,447 and $4,441. Add each Vermont payment, $5,890 Social Security, $1,377.50 Medicare,
  $104.50 CCC and $5,000 property tax. Yearly tax moves from **$18,932.85 to $18,929.00**.
  [2025 IN-111 table](../sources/p4-ne-vt-income-2025.txt) · [IRS table instructions][irs]

### Whole-dollar Vermont probes

- **Income tax.** IN-114 uses each lower bracket through its published upper endpoint and switches at the
  next dollar. Single at $50,749, $50,750 and $50,751 yields $1,700.0915, $1,700.125 and $1,700.066,
  respectively, before return rounding and $1,700 each afterward. The publisher's rounded base produces
  the small discontinuity. The schedule probes cover all twelve transitions and the 8.75% top rate.
  At $74,999 single taxable, the $74,950 midpoint gives $3,297.20, rounded to $3,297. At the $75,000
  cutoff and one dollar above, the schedule gives $3,300.50 and $3,300.566, each rounded up to $3,301.
  The minimum-tax comparison uses the schedule when federal AGI exceeds $150,000. With $10,000 taxable
  and $150,000 AGI, the table midpoint of $10,050 gives $336.675, rounded to $337 (previously $335).
  A dollar more AGI yields $4,500.03, rounded to $4,500. At $150,050 AGI, $4,501.50 rounds to $4,502.
  At $160,000 taxable and AGI, the regular amount wins and rounds from $9,282.40 to $9,282.
  [§ 5822](../sources/p4-ne-vt-income-law.txt) · [2025 IN-111 line 8](../sources/p4-ne-vt-income-2025.txt)
- **Allowances and medical.** The filing statuses map to $7,850 (single/separate), $11,800 (head) and
  $15,700 (joint). The $5,400 exemption applies separately to each filer, joint spouse and dependent.
  Probes straddle zero taxable income using those totals. At $100,000 AGI, federal itemizers clear the
  Vermont medical floor when unreimbursed expenses exceed $7,500 federal floor plus $13,250 Vermont
  allowances. At $37,500 in expenses the extra deduction is $16,750.
  [Fall Symposium](../sources/p4-ne-vt-symposium-2026.txt) ·
  [Medical deduction](../sources/p4-ne-fix-vt-medical.txt)
- **Family credits.** $75 federal EITC with a child yields $28.50, rounded to $29. The childless share is
  100%, so $664 remains $664. The qualifying ITIN one-child case gives $4,427 × 38% rounded to $1,682.
  A qualifying six-year-old gets $1,000 through $125,000 AGI, $980 at $125,001 and at the published
  $126,000 example, $960 at $126,001, $20 through $174,000 and zero at $174,001. A seven-year-old
  yields zero. The ordinary residence and newborn tests exercise the six-month rule and its exception.
  [§ 5828b](../sources/p4-ne-vt-eitc-law.txt) · [§ 5830f](../sources/p4-ne-vt-child-law.txt) ·
  [IN-112 instructions](../sources/p4-ne-vt-credit-instructions-2025.txt)
- **Charity and payroll.** For $20,000 AGI and ordinary cash gifts, the first $100 falls below the 0.5%
  floor. $109/$110 of gifts gives $0/$1 after rounding. The 60% federal limit gives
  ($12,000 − $100) × 5% = $595 before the Vermont liability limit. The Vermont $20,000 gift limit and
  $1,000 credit cap are also checked. CCC is uncapped and uses withholding wages, including across the
  federal Social Security cap. [Charitable credit derivation](p6c-vt.md#charitable-credit-and-liability) ·
  [CCC guide](../sources/p4-ne-vt-ccc-pdf.txt)
- **Renter credit.** The lower limit is HUD's extremely low-income limit. The upper limit is 130% of the
  very low-income limit. Addison's one-person award is $1,124 × 12 × 12.5% = $1,686 at and below
  $24,200. It declines by $1,686 ÷ ($52,455 − $24,200) for each additional dollar, to zero at $52,455.
  Chittenden's three-person FMR is $2,745 and the phaseout endpoints are $33,700 and $72,995.
  The uncapped $4,117.50 annual award scales first, so the $3,250 cap binds through whole-dollar
  income $41,978. At $53,348 the award is $4,117.50 × 19,647 ÷ 39,295 = $2,058.697608.
  The statewide full one-person award is $1,206,254,345 ÷ 644,663, or $1,871.14.
  For a one-person subsidized household with $6,000 tenant-paid rent, $56,745 still qualifies in
  Chittenden, giving $750 × 169,115 ÷ 644,663 statewide. At $56,746 or the stale $59,090 expectation
  the award is zero. The dedicated collector test checks the Franklin and Grand Isle averages across
  12 HUD areas. Occupancy probes cover five, six and seven months, the nondependent half-share, and
  tenant-paid rent versus the statewide ACS proxy for subsidized rent.
  [HUD income](../sources/p4-ne-vt-hud-limits-2026.txt) · [HUD rents](../sources/p4-ne-vt-hud-rents-2026.txt) ·
  [§ 6061 definitions](../sources/p4-ne-vt-renter-definitions.txt) · [§ 6066 award](../sources/p4-ne-vt-housing-law.txt)
- **Owner relief.** HI-144 subtracts rounded FICA on included wages. At $118,138 wages, $9,038 FICA
  gives $109,100 and the gross-bill coverage gap. One dollar more gives $109,101 and a zero award.
  Net and zero bills give zero additional relief. A hypothetical town with a 2% education rate and
  1.25 spending adjustment illustrates the legal value limits. At $500,000 of equalized value,
  household income $89,999 leaves $8,000 − $2,249.975, capped at $5,600. At $90,000 the value limit
  drops to $225,000, leaving $4,500 − $2,250 = $2,250. At $47,000 income and $50,000 of value, the
  $15,000 low-income route gives $300. The route ends at $47,001 for the 2027 claim. For $1,000 of
  reduced education tax, the circuit breaker pays $950.005 at $9,999 income and $850 at $10,000,
  then $625.015 at $24,999 and $500 at $25,000. The municipal route on $1,000 gives $850.015 at
  $9,999 and $700 at $10,000. The $5,600 education and $2,400 municipal caps remain in the data.
  The statutory calculations exercise the data separately from the current gross-bill coverage result.
  [§ 6066](../sources/p4-ne-vt-housing-law.txt) · [Credit caps](../sources/p4-ne-vt-property.txt) ·
  [2027 and 2028 claim dates](../sources/p4-ne-vt-legislation-pdf-2026.txt)

Each isolated mutation must fail its original probe with an assertion. The suite varies all four regular
schedules, the minimum-tax gate, the resident table width and cutoff, allowances, the medical exemption offset,
child age and phaseout, both EITC shares, charitable cap, renter FMR, thresholds, weights, cap and household share,
owner eligibility and two
homestead parameters, and CCC.

### Vermont coverage and publication follow-ups

- **Owner relief.** A potentially eligible owner requires prior homestead and HI-144 facts, eligible
  equalized housesite value, town rates/spending adjustment, education and municipal bill components.
  The ACS aggregate bill cannot supply them. As a comparison using hypothetical town data, the moved owner
  at $92,350 household income would receive $4,500 − ($92,350 × 2% × 1.25) = $2,191.25 in education
  relief at a 2% education rate and sufficient equalized value. The engine exposes the gap in the real case.
  Subsidized renters likewise need actual tenant-paid rent to use their separate route.
  [§ 6066](../sources/p4-ne-vt-housing-law.txt) · [§ 6061(5)(B)](../sources/p4-ne-vt-renter-definitions.txt)
- **Resident tax table.** The final 2026 resident return tables and rate schedules remain open. The engine uses
  the prior table's method with the preliminary 2026 schedules. This yields $672 at $20,000 single taxable
  (previously $670) and $2,116 at $63,100 joint taxable (previously $2,113.85), matching those two rows in the
  published 2025 table. Reconcile the final 2026 RCC-146 county schedules with the current HUD and Census estimate.
  [2025 IN-111 tax tables](../sources/p4-ne-vt-income-2025.txt) ·
  [IN-114 preliminary rates](../sources/p4-ne-vt-estimated-2026.txt)
- **Narrow-population rules.** [Batch 7](p838.md) covers the elderly/disabled credit and the $1,300
  senior/blind increment. The ordinary scenarios use neither these nor U.S. obligation interest for
  minimum tax. See the separate inventory for veteran, education savings and farm income rules.
  [Vermont credit inventory](../sources/p4-ne-fix-vt-credits-full.txt) ·
  [Fall Symposium](../sources/p4-ne-vt-symposium-2026.txt)

### Batch 1 follow-ups from #598

The original Connecticut owner golden used the $3.00 wholesale cap. The EIA New York Harbor regular
gasoline spot series gives $2.393/gal in November 2026, the latest complete month when verified.
Use that regional wholesale snapshot as the first-sale price proxy. Connecticut separately states the
8.1% gross earnings levy and includes it in first-sale gross earnings. The statutory $3.00 cap does not
bind at this proxy. $0.25 + $2.393 × 0.081 ÷ (1 − 0.081) = $0.460917, rounded to $0.4609/gal.
The owner's 340.114966 gallons give **$174.921127 → $156.758988** in state fuel tax.
The yearly total falls by $18.162139, from **$30,377.474861 → $30,359.312721**. The renting family
has zero miles. The batch 1 manifest preserves the collector hash and pins the reviewed CT hash.
[EIA monthly wholesale price](../sources/p414-ct-ny-harbor-spot-2026.txt) ·
[Excise snapshot](../sources/p4-ne-eia-fuel-2026.txt) · [OP-161](../sources/p4-ne-ct-petroleum-2026.txt) ·
[OP-161 Schedule A](../sources/p4-ne-ct-petroleum-cap-2026.txt)

Maine's head-of-household property fairness threshold of two qualifying children or dependents is a
published statutory rule under § 5219-KK(1)(A-1)(3). The three Connecticut registry labels and index rows
use the titles printed on Form CT-6251, Form CT-1040ES and Form OP-161. The cached original bytes are intact.
[Maine property fairness statute](../sources/p4-ne-me-property-law.txt) ·
[CT-6251](../sources/p4-ne-ct-amt-2025.txt) · [CT-1040ES](../sources/p4-ne-ct-estimated-2026.txt) ·
[OP-161](../sources/p4-ne-ct-petroleum-2026.txt)

## Northeast production batch 4 — Pennsylvania

The [batch 4 manifest](../../../../tests/us/p414-northeast/imports-batch4.json) pins 24 paths from
`d6f9e0bbd0a8decc6c670a737664cc1d5de655f5`. The three derivation packets and 20 extracts, including six reused
extracts, match the collector bytes. The production column has both hashes because the Pennsylvania Bulletin
published the 2026 rebate brackets. The PA-1000 instructions and Act 7 supply the unchanged eligibility rules.
[56 Pa.B. 4456](../sources/p414-pa-ptrr-2026.txt) · [PA-1000](../sources/p414-pa-1000.txt) ·
[Act 7](../sources/p414-pa-ptrr-law.txt)

### Moved P8b households

The [P8b move][p8b] keeps household entries and drops the New York bill and city override. Pennsylvania has
no local income default in the collector column. The engine reports missing city and county lines and stops
before the income election. Both bars show the known subtotal, with yearly tax and rank unavailable.
[#421](https://github.com/yuorme/tax-visualizer/issues/421)

Pennsylvania's eight classes of taxable income are compensation, interest, dividends, business/profession/farm profits,
property dispositions, rents/royalties/patents/copyrights, estate or trust income, and gambling/lottery winnings.
Losses stay in their own class. The wage comparison uses compensation. PA has no standard deduction or personal
exemption. Both households have $100,000 of taxable compensation and PA-40 line 12 of $3,070 at 3.07%.
Schedule SP includes the excluded health payments for eligibility. Both households exceed their eligibility limits
and the federal EITC limit. Both have $6,200 Social Security, $1,450 Medicare and zero additional Medicare.
[PA income classes](../sources/p414-pa-income-classes.txt) · [Gross compensation](../sources/p4-ne-pa-base.txt) ·
[2026 rate](../sources/p4-ne-pa-estimated-2026.txt) · [Schedule SP](../sources/p4-ne-pa-forgiveness.txt)

- **NY owner.** $101,000 gross less $1,000 of Section 125 premiums is $100,000 in PA and federal wages.
  The ACS bill is $400,000 × $14,778,233,600 ÷ $1,321,387,827,500 = $4,473.549186. Sales tax is
  $20,000 × 6.34% = $1,268. Fuel use is 10,000 × 1.609344 × 8 ÷ 100 ÷ 3.785411784 = 340.114966 gallons,
  generating $62.581154 federal and $199.647485 PA fuel tax. PA employee UC is $101,000 × 0.07% = $70.70.
  Adding property, sales, fuel, UC and $7,650 FICA gives **$13,724.48** in known taxes.
- **TX renting family.** $104,000 gross less $4,000 of Section 125 premiums is $100,000 in PA wages. For federal
  AGI the $5,000 traditional deferral also comes off. The federal standard route leaves $62,800 taxable and
  $4,843 of federal tax after the $2,200 child credit, from $7,043 at the $62,825 midpoint. The engine leaves
  the election pending while the local amounts are missing. Sales tax is $12,000 × 6.34% = $760.80. PA employee
  UC is $104,000 × 0.07% = $72.80. Direct property and fuel taxes are $0. Adding sales, UC and $7,650 FICA
  gives **$8,483.60** in known taxes.

The state sales rate is 6%. Allegheny adds one percentage point and Philadelphia two. The Tax Foundation
population-weighted locality estimate is 0.34 percentage points, giving the estimated 6.34% combined rate.
The PA fuel rate is $0.576 plus the $0.011 underground storage tank fee, giving $0.587 per gallon.
Employee UC applies to uncapped covered wages, including employee-financed Section 125 and traditional
deferrals. The published $10,000 wage base is for employers.
[PA sales](../sources/p4-ne-pa-sales.txt) · [Weighted rates](../sources/p4-ne-sales-2026.txt) ·
[Fuel](../sources/p4-ne-pa-fuel-2026.txt) · [UC rate](../sources/p4-ne-pa-payroll-2026.txt) ·
[UC wage chart](../sources/p4-ne-fix-pa-uc-wages.txt) · [ACS](../sources/p4-ne-pa-acs-2025.txt)

### Whole-dollar return and rebate probes

- **Schedule SP.** Unmarried full forgiveness starts through $6,500, married through $13,000, with $9,500
  for each eligible child. Each next $250 or fraction removes ten percentage points until the first zero,
  one dollar above the final partial ceiling. Probes cover one dollar below, at and above every ceiling
  on the unmarried zero-child, unmarried two-child and married two-child rows. The two-child final partial
  ceilings are $27,750 and $34,250. The eligibility-income probe adds $31 of Section 125 premiums back to
  $6,500 PA wages and uses $6,531 for 90% forgiveness. At $6,531 of taxable wages the PA-40 rounds
  $200.5017 to $201, then Schedule SP rounds 90% of $201 to $181. A married couple on separate state returns
  combines $7,000 and $6,251 of eligibility income, giving 80% forgiveness on each person's own liability.
  [Schedule SP tables](../sources/p4-ne-pa-forgiveness.txt) · [PA-40 instructions](../sources/p414-pa-40in.txt)
- **Working Pennsylvanians credit.** A same-year federal EITC of $8,231 yields $823 after rounding 10%.
  A federal credit of $4 or $5 yields $0 or $1. The state credit is refundable. The $805 shown on the
  department's 2025-based page is specific to that year's federal maximum.
  [Working Pennsylvanians credit](../sources/p4-ne-pa-working-credit.txt)
- **PA-1000 inventory.** The 2026 announcement gives inclusive maxima of $8,900, $16,700, $20,030 and $50,080
  for the $1,000, $770, $460 and $380 standard amounts. The next dollar enters the lower band or leaves
  eligibility. At $33,389 and $33,390, an otherwise qualifying owner in the $380 band can get a $190
  supplement. At $33,391 only the $380 standard amount remains. The probes read the production inventory
  into a test calculation for otherwise eligible claimants. Standard payments cap at qualifying taxes paid
  or 20% of qualifying rent. The base rebate can reach $1,000 and the supplement $500.
  [2026 Bulletin](../sources/p414-pa-ptrr-2026.txt) · [PA-1000](../sources/p414-pa-1000.txt) ·
  [Act 7](../sources/p414-pa-ptrr-law.txt)

### Federal row edge

A single homeowner earns $100,000. After $90 of qualifying premiums, both federal and PA wages are $99,910.
PA-40 line 12 rounds $99,910 × 3.07% = $3,067.237 to $3,067. The test supplies the Montgomery Township EIT
payment as a household override. The local return rounds $99,910 × 1% = $999.10 to $999, represented as 0.999%
of gross in the current input. PA employee UC contributes $70 to Schedule A line 5a, so line 5a is $4,136
and the $5,000 property bill brings allowable SALT to $9,136. Mortgage interest of $35,775 and $35,774 leaves
federal taxable income at $54,999 and $55,000. Federal row midpoints of $54,975 and $55,025 give $6,807 and
$6,818 of federal tax. With $7,643.115 FICA, yearly tax is **$23,586.115** and **$23,597.115**. Passing both
unrounded income taxes through would leave $54,999.663 at the upper probe and charge $11 less federal tax.
[PA-40 rounding](../sources/p414-pa-40in.txt) · [Township EIT](../sources/p414-pa-montgomery-eit.txt) ·
[Local rounding](../sources/p414-pa-eit-rounding.txt) · [IRS table instructions][irs]

The shared row-edge loop supplies explicit zero local payments in its PA fixture to isolate PA-40
rounding. The production local default remains missing under #421.
[Shared row-edge PR](https://github.com/yuorme/tax-visualizer/pull/623)

The isolated mutations exercise the flat rate, both zero allowances, five Schedule SP parameters, the Working
Pennsylvanians share, both rebate ceilings, the combined sales rate, the gasoline charge and the UC rate.

### Coverage

- **Local income taxes.** The collector has no EIT or Philadelphia default. Supplying rounded household
  payments lets the existing engine price the row-edge test. The default P8b moves require local coverage.
  [#421](https://github.com/yuorme/tax-visualizer/issues/421)
- **Schedule SP relationships.** The qualifying relationship list and optional descendant detail distinguish the
  $48 great-grandchild return from the −$443 grandchild return. An ambiguous saved dependent needs detail only
  when it changes forgiveness. [Calculations and regression tests](p628-pa.md#schedule-sp)
- **PA-1000 rebate.** Claimant and resident-spouse ages, widowhood, disability, household income and actual
  payments support the 2026 claim. Missing landlord or city eligibility can leave the award unknown.
  [Rebate amounts, assumptions and limits](p628-pa.md#pa-1000)
- **Schedule DC dependent-care credit.** Qualifying expenses from Form 2441 feed the PA computation at the frozen
  2022 percentages. Omitted expenses give zero credit. [Worksheet and evidence](p628-pa.md#schedule-dc)

## Batch 7 senior acceptance rows

[Independent worksheets and sources](p838.md) for [#838](https://github.com/yuorme/tax-visualizer/issues/838).
Signed annual USD including sales, driving and housing. SR and JR are single and joint retirees.
SW and JW are the working single with pension and working joint household. All 24 agree to cents.
The prior [#696](https://github.com/yuorme/tax-visualizer/issues/696) guard suppressed both tenures.

| State | Profile | Before both | Owner | Renter |
| --- | --- | --- | ---: | ---: |
| ME | SR | #696 gap | 2,507.89 | 474.89 |
| ME | JR | #696 gap | 3,969.78 | 1,169.78 |
| ME | SW | #696 gap | 38,769.65 | 35,769.65 |
| ME | JW | #696 gap | 13,726.28 | 10,726.28 |
| MA | SR | #696 gap | 5,810.36 | −275.64 |
| MA | JR | #696 gap | 7,123.71 | 1,923.71 |
| MA | SW | #696 gap | 41,215.12 | 36,015.12 |
| MA | JW | #696 gap | 17,188.21 | 11,988.21 |
| VT | SR | #696 gap | 4,940.14 | 86.76 |
| VT | JR | #696 gap | 5,203.35 | 1,152.83 |
| VT | SW | #696 gap | 40,922.93 | 36,922.93 |
| VT | JW | #696 gap | 15,623.30 | 11,623.30 |

## Batch 14a senior acceptance rows

[Independent worksheets](p858.md) for [#858](https://github.com/yuorme/tax-visualizer/issues/858).
SR and JR are the single and joint retirees. SW and JW are the working single and joint households.
The [#696](https://github.com/yuorme/tax-visualizer/issues/696) guard previously withheld both tenures.
All 16 signed annual USD totals agree to the cent, including Pennsylvania's $380 retired household rebates.
New York's rows include the [household's own city tax and school credits](p1180.md).

| State | Profile | Before both | Owner | Renter |
| --- | --- | --- | ---: | ---: |
| NY | SR | #696 gap | 3,774.08 | 1,024.08 |
| NY | JR | #696 gap | 4,211.47 | 1,461.47 |
| NY | SW | #696 gap | 40,080.82 | 37,330.82 |
| NY | JW | #696 gap | 15,437.18 | 12,687.18 |
| PA | SR | #696 gap | 3,508.45 | 508.45 |
| PA | JR | #696 gap | 3,995.38 | 995.38 |
| PA | SW | #696 gap | 38,029.42 | 35,029.42 |
| PA | JW | #696 gap | 15,606.85 | 12,606.85 |

## Batch 14b senior acceptance rows

[Hand calculations and assumed claims](p859.md) cover both tenures. Each signed annual total in USD was
incomplete under [#696](https://github.com/yuorme/tax-visualizer/issues/696). CT renters receive a separate
grant. RI household income exceeds the 1040H ceiling in every launch case.

| State | Profile | State AGI | Renter state | Owner state | Renter total | Owner total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| CT | Single retired | 0 | −500 | 0 | 414.01 | 5,164.01 |
| CT | Joint retired | 0 | −700 | 0 | 695.02 | 5,395.02 |
| CT | Single working | 126,000 | 6,185 | 6,685 | 37,050.77 | 41,800.77 |
| CT | Joint working | 55,000 | 389 | 789 | 10,692.52 | 15,092.52 |
| RI | Single retired | 0 | 0 | 0 | 842.13 | 4,612.93 |
| RI | Joint retired | 16,440 | 0 | 0 | 1,292.27 | 5,063.07 |
| RI | Single working | 140,400 | 5,067.13 | 5,067.13 | 36,447.02 | 40,217.82 |
| RI | Joint working | 55,000 | 828.75 | 828.75 | 11,359.52 | 15,130.32 |

## Batch 14c senior acceptance rows

[New Jersey hand calculations and assumptions](p860.md) cover both tenures. Each signed annual USD total
was incomplete under [#696](https://github.com/yuorme/tax-visualizer/issues/696). State figures include
the property election and prior payments. The owner total includes the separate $9,000 current bill.

| State | Profile | NJ line 29 | Renter state | Owner state | Renter total | Owner total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| NJ | Single retired | 0 | −750 | −3,787.50 | 216.93 | 6,179.43 |
| NJ | Joint retired | 0 | −750 | −3,787.50 | 740.20 | 6,702.70 |
| NJ | Single working | 112,500 | 3,953.21 | 665.50 | 35,016.01 | 40,728.29 |
| NJ | Joint working | 55,000 | 69 | −3,037.50 | 10,619.06 | 16,512.56 |
