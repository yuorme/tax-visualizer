# 2026 West production integration

## Batch 1 · Arizona, Idaho, Nevada and Utah

The four jurisdiction columns, 16 default-input packets and 57 newly needed publisher extracts came from
`origin/feat/419-us-data-west` at `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4`. Their bytes match the collector
commit. The 64 required source records include seven already in production. The source index adds only the
57 new records, in collector order. The four reference blocks in `tests/us/p4-w/reference-values.json` retain
the collector's values and text. [Collector PR #442][collector] · [Production pilot #538][pilot]

The import includes tax bases, deductions, schedules and credits, employee payroll, local income, sales
and spending, property and housing credits, driving and dated fuel rates. All 16 packets reproduce production
defaults. California, Texas and New York still run their original pilot households and source checks. The
pilot inventory test selects its 117 original sources from the expanding production registry.

### Parameters collected during engine review

| State | Initial production result | Data added for the current engine |
| --- | --- | --- |
| AZ | The joint renter reported a missing dependent-count cap. | Family-credit table caps at four joint or five HOH dependents. |
| ID | Both households reported a missing required-filing threshold. | $16,100 single, $24,150 HOH and $32,200 joint for the $10 building-fund charge. |
| NV | Both households completed with the verified wage-tax zero. | Both ran directly on the collector inputs. |
| UT | Both households completed. | At-home-parent rule uses age zero to represent an eligible infant. |

Arizona's terminal table counts come from A.R.S. §43-1073(A)(4) and (8). Idaho Form 40 line 31 applies the
charge once per required return. The thresholds adopt the 2026 federal amounts for independent under-65
wage filers and carry estimated evidence pending Idaho's final instructions. Utah's age is a conservative
mapping from the TC-40 instructions because age in years cannot identify a child exactly 12 months old.
[Arizona family credit][az-family] · [Idaho Form 40][id-form] · [IRS Rev. Proc. 2025-32][irs-rp] · [Utah TC-40][ut-form]

The loader joins Idaho's schedule supplement through the same absent-key and unique-program checks used for
credit supplements. Arizona and Utah use the credit supplement directory. Removing each field in the table
that was supplied by a supplement, or removing Nevada's verified-zero amount, produced a coverage gap,
a null yearly total and an unranked result. Utah's gap test uses $49,000 of gross wages, a newborn and a parent
with zero wages. Before removing the age field, that household is entitled to the $100 at-home-parent credit.
[West credits verification][west-credits] · [Schedule verification][schedules]

### Independent household calculations

The two locked P8b households are moved using the scenario's normal home transition. The NY owner's $4,000
property bill and 1% city rate are home-only entries and the move clears them. The $400,000 home value,
$18,000 mortgage interest, $20,000 spending and 10,000 miles carry over. The owner has $100,000 AGI.
For the renting family, $104,000 wages less $4,000 Section 125 premiums and $5,000 traditional deferral gives
$95,000 AGI. The family takes the $32,200 federal standard deduction. The $62,800 tax-table row gives $7,043,
less $2,200 child credit, or **$4,843**. Each household has $100,000 in FICA wages, giving $6,200 Social Security
and $1,450 Medicare. Both have zero additional Medicare, state employee payroll and county or city tax on
these inputs. Health premiums of $1,000 and $4,000 are reported separately.
[P8b households][p8b] · [IRS draft 1040 tax tables][irs-table] · [IRS Rev. Proc. 2025-32][irs-rp]

For the owner, multiply $400,000 by ACS B25090 total property taxes divided by B25082 aggregate home value
from each housing packet. The corresponding estimates are $1,740.337465 (AZ), $1,678.325169 (ID),
$2,080.319737 (NV) and $1,858.865057 (UT). Shopper tax is spending times 8.52%, 6.03%, 8.24% and 7.42%,
respectively. Mileage converts to 340.114966 gallons. Add federal fuel at $0.184/gallon and state fuel at
$0.19, $0.33, $0.23805 or (181 × $0.3855 + 184 × $0.3255) / 365. The renter drives zero miles and has
zero direct property tax. [ACS packets][packets] · [West collector fuel and sales sources][collector-note]

**Arizona owner.** Form 140 line 42 starts at $100,000. Before income-tax SALT, line 43 deducts $18,000
mortgage interest and $1,740 rounded property tax. Line 46 on $80,260 is $2,006.50, rounded to $2,007.
Include that $2,007 in Schedule A line 5a for the final pass. Total SALT of $3,747 is below Arizona's
$10,000 cap. Line 45 is $78,253 and line 46 rounds to $1,956. Federal taxable income retains the
property estimate's cents, so $100,000 − $18,000 − $1,740.337465 − $2,007 = $78,252.662535.
The federal row starting at $78,250 gives $11,933. Add $7,650 FICA, $1,704 shopper tax, the property
bill and $127.202997 fuel tax for **$25,110.54**. For the joint renter, the $32,200 state deduction
leaves $62,800 and $1,570 gross tax. The enacted line 49 child credit of $125 leaves $1,445.
[Arizona Form 140, lines 42–49][az-form] · [Arizona 2026 Chapter 140][az-law] · [IRS tax table][irs-table]

**Idaho renter.** Form 40 line 16 deducts $32,200 from $95,000, leaving $62,800 on line 19.
The IRS amounts carry through Idaho's conformity rule. Form 40 line 20 uses the projected joint zero
band of $9,876, giving round(($62,800 − $9,876) × 5.3%) = $2,805. Line 31 adds the $10 building-fund
charge, and the food credit subtracts 3 × $155. State tax is $2,350. Add $4,843 federal, $7,650 FICA
and $723.60 shopper tax for **$15,566.60**. For the owner, line 14 removes income tax from the
itemized deduction, leaving $18,000 interest and $1,678 property. Line 19 is $80,322 and line 20 is
round(($80,322 − $4,938) × 5.3%) = $3,995. With the charge and one food credit the result is $3,850.
Federal taxable income is $76,471.674831 and the table gives $11,537.
[Idaho Form 40, lines 14–20 and 31][id-form] · [Idaho rate and indexing][id-rate] · [Idaho food credit][id-food]

**Nevada owner.** Article 10 §1(9) bars a natural-person wage income tax, so there is no Nevada
income-tax return. Federal Schedule A line 5a elects $20,000 × 8.24% = $1,648 of general sales tax.
With $2,080.319737 on line 5b and $18,000 mortgage interest, federal taxable income is $78,271.680263.
The $78,250 single row gives $11,933. Adding $7,650 FICA, $1,648 sales, the property bill and $143.545521
fuel tax gives **$23,454.87**. The renter pays $988.80 sales and has no state income or direct property tax.
[Nevada Constitution][nv-constitution] · [IRS Schedule A instructions][irs-salt] · [IRS tax table][irs-table]

**Utah renter.** TC-40 line 7 is $95,000, so line 8 computes $4,227.50 at 4.45%. Line 9 adds one $2,167
exemption. The $32,200 federal standard deduction on line 10 gives a line 14 credit of
round(($32,200 + $2,167) × 6%) = $2,062. Line 17 phases out round(($95,000 − $37,392) × 1.3%) = $749.
The $1,313 credit leaves $2,914.50 state income tax. The eight-year-old is outside the under-six state
child credit, and AGI exceeds the EITC and at-home-parent limits. Including $4,843 federal, $7,650 FICA
and $890.40 sales gives **$16,297.90**. The ledger retains computed cents on line 8. The paper return's
whole-dollar convention would give $2,915 after credit. The owner's line 14 rounds to $1,192 after removing
state income tax under line 12. Line 17 rounds to $1,057, leaving $135 credit and $4,315 tax. This payment
leaves $75,826.134943 federally taxable, for $11,394 federal. [Draft TC-40, lines 7–20][ut-form] · [Utah SB 60][ut-rate]

| 2026 yearly tax | AZ | ID | NV | UT |
| --- | ---: | ---: | ---: | ---: |
| NY owner | $25,110.54 | $26,096.14 | $23,454.87 | $26,885.27 |
| TX renting family | $14,960.40 | $15,566.60 | $13,481.80 | $16,297.90 |

The eight new cases pin deduction elections, preliminary payments, taxable income, signed ledger lines,
yearly total, ranking and separate premiums. In every owner state the elected itemization beats the federal
standard deduction. Arizona and Idaho remove or limit their own tax as prescribed by their state forms.
Utah credits its share of the deduction and Nevada uses federal sales-tax itemization. The reference
suite also checks the four published top wage rates, Arizona's $50 withholding example and the Utah
Legislature's $2,799 joint example with its stated $31,500 deduction.
[Batch goldens][goldens] · [Utah example][ut-review]

### Mutation checks and limits

| Production value changed in isolation | Failing household assertion |
| --- | --- |
| AZ flat rate 2.5% → 2.6% | Owner preliminary payment $2,007 → $2,087 |
| ID flat rate 5.3% → 5.4% | Owner preliminary payment $3,850 → $3,926 |
| NV federal joint deduction $32,200 → $32,300 | Renters' federal taxable income $62,800 → $62,700 |
| NV verified state wage tax $0 → $1 | Owner receives a schedule coverage gap |
| UT flat rate 4.45% → 4.55% | Owner preliminary payment $4,315 → $4,415 |

The four state inputs use the collector's estimates, including Arizona's indexed standard deduction, Idaho's
indexed zero band and Form 39R health rules, Utah's draft procedures, and the inferred local or other-employee
program zeros where documented. The typical housing, driving and sales proxies use 2025 ACS, 2024 FHWA, 2025 IRS
cells and population-weighted rates. The narrow-population credits remain stored with their model flags disabled.
The tested ordinary-wage households have complete ledgers through the existing engine.
[Collector estimates and exclusions][collector-note]

### Handoff for later batches

- Import the next four batches in order: CO/MT/WY, HI/NM/WA, AK, OR. Append the sources and reference blocks,
  reusing shared IDs only after comparing their records. The collector's per-state packets pin the extracts.
- Compare each collector column with the P6a base, P6b schedules, P6c credits and P7 payroll projections.
  Several parameters were collected during engine review and live only in the stage fixtures.
- The last handoff on #442 identifies Montana's taxable-value tiers and rounded effective rates from #484,
  plus Oregon's official confirmation of its 2026 Kids Credit amounts. Carry those sources into their batches.
- Use each moved P8b household for the production comparison. Use an additional reachable input for a
  supplemental parameter outside both pilot households' qualifying range. [Collector handoff][collector]

## Batch 2 preflight · Colorado, Montana and Wyoming

A scratch import from the same collector pin used six parameters from the reviewed P6c fixtures. Colorado
needed the ordinary childless EITC age of 19. Montana needed the elderly credit's housing-month threshold,
the property tax assistance refundability flag, graduated homestead tiers and the effective-rate rounding
increment. Wyoming needed the property refund's refundability flag. Missing Colorado age and Montana and
Wyoming refundability produced explicit gaps in the initial runs. With those supplements, all six pilot
households ranked, including a Colorado owner whose tax was too high. [West credit parameters][west-credits]

### Colorado itemized FAMLI premium

The moved owner has $101,000 gross wages. FAMLI payroll is $101,000 × 0.44% = $444.40. The engine includes
that line in the ledger. Its Schedule A state-plan lookup covers CA and NY, so the Colorado federal preliminary
payment is only $3,515 state tax + $11.636323 city tax = $3,526.636323. The payer's mandatory FAMLI premium
belongs on federal Schedule A line 5a, and Colorado includes that premium in the DR 0104 line 2 addback.
[IRS Rev. Rul. 2025-4][pfml-ruling] · [Colorado addback worksheet][co-addback] · [Colorado FAMLI rate][co-famli]

The correct payment is $3,971.036323. Deducting this, $18,000 interest and $2,106.391946 in property tax from
$100,000 AGI gives $75,922.571731 federal taxable income. The $75,900 table row gives $11,416 federal tax.
On the Colorado return, the rounded $6,077 of SALT less $2,106 property and $12 city tax adds back $3,959.
Adding that to $75,923 leaves $79,882 of Colorado taxable income, or $3,515 tax at 4.4%. The current engine
gives $76,366.971731 federally taxable and $11,515 federal tax. The yearly total is $26,983.68, **$99 above
the $26,884.68 result with the premium included**. The federal sales and standard elections remain costlier.
[Federal tax table][irs-table] · [Colorado addback worksheet][co-addback]

The Colorado production import is pending the engine's treatment of FAMLI in election scoring. The collector
YAML, packets and references for all three states can be brought in together after that fix.

### Batch 1 review follow-up

Idaho's printed page 2 confirms the resident filing requirement follows federal filing. Form 40 line 31 charges
$10 per required return. The production cases pin $0 one dollar below each threshold and $10 at equality
($16,100 single, $24,150 HOH and $32,200 joint). The joint cases split wages between the two workers.
[Cached Who Must File page][id-filing-cache] · [Idaho instructions][id-form] · [2026 federal amounts][irs-rp]

The Utah tests put an otherwise eligible family below the AGI and parent wage limits. Age zero gives a $100
at-home-parent entitlement and age one gives $0, reflecting the conservative age-in-years mapping.
[Utah draft instructions][ut-form] · [Batch 1 review][batch1-review]

One-dollar changes to each Idaho threshold failed its boundary test. Changing Utah's infant age from zero
to one failed both age tests.

[collector]: https://github.com/yuorme/tax-visualizer/pull/442
[collector-note]: https://github.com/yuorme/tax-visualizer/blob/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/docs/verification/2026/us/p4-w.md
[pilot]: https://github.com/yuorme/tax-visualizer/pull/538
[goldens]: ../../../../tests/us/p414-west/golden-batch1.json
[packets]: ../../../../tests/us/p4-w/inputs/
[p8b]: p8b.md
[west-credits]: p6c-w.md
[schedules]: p6b.md
[az-family]: https://www.azleg.gov/ars/43/01073.htm
[az-form]: https://azdor.gov/sites/default/files/document/FORMS_INDIVIDUAL_2025_140i.pdf#page=21
[az-law]: https://www.azleg.gov/legtext/57leg/2R/laws/0140.htm
[id-form]: https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf
[id-rate]: https://legislature.idaho.gov/statutesrules/idstat/Title63/T63CH30/SECT63-3024/
[id-food]: https://legislature.idaho.gov/statutesrules/idstat/Title63/T63CH30/SECT63-3024A/
[nv-constitution]: https://www.leg.state.nv.us/division/legal/lawlibrary/Const/NvConst.html
[ut-form]: https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf#page=10
[ut-rate]: https://le.utah.gov/~2026/bills/sbillenr/SB0060.pdf
[ut-review]: https://le.utah.gov/interim/2026/pdf/00003360.pdf
[irs-rp]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[irs-table]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf
[irs-salt]: https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf
[pfml-ruling]: https://www.irs.gov/pub/irs-drop/rr-25-04.pdf
[co-addback]: https://tax.colorado.gov/income-tax-topics-state-income-tax-addback
[co-famli]: https://content.govdelivery.com/accounts/CODLE/bulletins/42ffc1a
[id-filing-cache]: ../sources/p414-id-who-must-file.txt
[batch1-review]: https://github.com/yuorme/tax-visualizer/pull/542#issuecomment-7397292746
