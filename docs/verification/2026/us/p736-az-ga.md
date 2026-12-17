# 2026 Arizona and Georgia launch acceptance

Arizona retains the West worksheet. Its four child-care rows add a Form 140 calculation, with
the original sales, property, fuel, local and payroll cells identical by key. Georgia adds all 30
Form 500 worksheets. Both states use 15 launch profiles in both tenures. Statewide and aligned
returns coincide because neither state needs a substitute locality. The PolicyEngine US 2.162.1
and Core 3.39.0 capture retains each original input digest and all eight raw differences.
[Arizona worksheet](../../../../tests/us/p736/states/AZ/worksheet.py)
[Georgia worksheet](../../../../tests/us/p736/states/GA/worksheet.py)
[Pinned capture](../sources/p736-policyengine.csv)

| State | Complete | Passing | Raw mismatches | Worst signed annual USD difference, app minus expected | Key | Other preview blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| AZ | 30/30 | 30/30 | 4 | +$3.50 | `AZ/mfj-senior-working/owner` | 0 |
| GA | 30/30 | 30/30 | 4 | +$3.00 | `GA/mfj-senior-working/owner` | 0 |

Both states ran 30 home calculations, 30 non-home columns and 58 offered editor entries. All
116 edited annual totals agree with the independent worksheet to the cent. The $3.00 common
baseline difference comes from the federal $40,650–$40,700 joint tax table row ($4,385) versus
the continuous bracket result ($4,382). Arizona adds a $0.50 whole-dollar Form 140 difference
on $14,700 of Arizona taxable income. The preview leaves publication withheld pending independent
review and the serial [#736](https://github.com/yuorme/tax-visualizer/issues/736) activation.
[IRS tax table](../sources/p672-tax-table.txt#L1350)
[Arizona senior return](p826.md#arizona)
[Georgia senior return](p843.md#georgia)

## Arizona care and net tax

Form 2441 line 6 caps the expense basis at $3,000 for the head of household and $6,000 for
the couple. Both have enough qualifying earned income and zero excluded benefits. Line 8
uses 40% at $34,529 head-of-household AGI and 35% at $102,529 joint AGI. The head of household
has only $1,038 of Form 1040 tax on $10,379 of taxable income, so the $1,200 tentative credit
falls to $1,038. The couple receives its full $2,100. Arizona adjustment X and A.R.S.
§43-1022(34) take net qualifying payments less the credit received. The final
2026 Form 140 instructions confirm the standard deductions used in the state return.
[Form 2441 instructions](https://www.irs.gov/instructions/i2441)
[Form 140 and Schedule A extracts](../sources/p736-az-ga-az140.txt)
[Arizona subtraction statute](../sources/p4-w-az-subtractions-law.txt)
[p767 care calculations](p767.md#launch-comparisons)

| Profile, both tenures | Net paid | Federal credit | Arizona subtraction | Arizona taxable | Form 140 tax less dependent credit | Raw PE state tax |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `hoh-child-care` | 6,000 | 1,038 | 4,962 | 5,417 | 135 − 125 = 10 | 85.4225 |
| `mfj-child-care` | 12,000 | 2,100 | 9,900 | 60,429 | 1,511 − 250 = 1,261 | 1,410.7250 |

The pinned `az_dependent_care_expense_subtraction` reads `cdcc_relevant_expenses` at line 24,
so it reduces the state expense base by $3,000 and $6,000 respectively before subtracting
the federal credit. Those differences alone add $75 and $150 at 2.5%. The reviewed
replacement is the whole state tax line computed above. The federal difference stays in
the signed comparison. Both care households exceed the excise credit ceiling and the 140PTC
income limit. The state component and total tests still apply after replacement.
[Pinned wheel](https://pypi.org/project/policyengine-us/2.162.1/)
[Excise credit](../sources/p4-w-az-excise-credit.txt)
[140PTC statute](../sources/p826-az-ptc.txt)

**Signed example · single retired owner.** The ordinary $20,000 pension and $3,500 taxable
Social Security produce $23,500 federal AGI, below the $18,150 age-adjusted standard
deduction plus $6,000 Schedule 1-A deduction. Arizona removes the $3,500 Social Security,
the $6,000 senior deduction and $2,100 age exemption, then takes its $16,100 standard
deduction. Federal and state income tax, FICA, local tax, payroll and credits are zero.
The $20,000 frozen assessment at 80 mills is $1,600. The $44,000 cash-income sales cell
gives $578 × 8.52 ÷ 5.60 = $879.3857. Add $74.0623 federal fuel and $76.4774 Arizona fuel
for **$2,629.9254**. Form 140PTC counts the $20,000 pension and pays zero.
[p826 signed reconciliation](p826.md#independent-signed-totals-in-usd)
[IRS Schedule A spending cells](../sources/p4-mw-irs-2025.txt#L1051)
[Arizona valuation protection](../sources/p826-az-freeze.txt)

## Georgia SALT, credits and net tax

Georgia follows the federal standard or itemized election. Form 500 uses the $15,000
single or head-of-household and $30,000 joint standard deduction, plus $5,000 per
dependent. For itemizers, §48-7-27(b)(3) adds back the portion of federal Schedule A
line 7 above $10,000. The federal line keeps all eligible taxes for these profiles,
which are below the $505,000 phase-down threshold. The preliminary Form 500 starts
with the property payment in Schedule A and subtracts the $300-per-taxpayer
nonrefundable itemizer credit. Its net tax becomes the estimated federal line 5a
payment. Federal Schedule A then combines property and the payment once. Apply the
Georgia cap on the final Form 500 and retain the itemizer credit there as well.
[HB 463](../sources/p586-ga-hb-463.txt)
[Georgia SALT statute](../sources/p414-ga-salt-addback.txt#L77)
[Itemizer credit](../sources/p6c-sa-ga-itemizer-law.txt)
[Federal SALT limit](../sources/p4-fed-irs-salt-correction.txt)

| Profile / tenure | Preliminary Georgia payment | Federal Schedule A SALT | Georgia addback | Federal net tax | Final Form 500 after credits | Raw PE Form 500 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `single-high-itemizing/owner` | 12,281 | 14,982.1158 | 4,982.1158 | 53,204.0078 | 11,917 | 11,667.8926 |
| `single-high-itemizing/renter` | 13,663 | 13,663.0000 | 3,663.0000 | 61,924.0740 | 13,164 | 12,981.2158 |
| `mfj-high-itemizing/owner` | 17,665 | 20,366.1158 | 10,366.1158 | 68,956.1270 | 17,301 | 16,783.9395 |
| `mfj-high-itemizing/renter` | 19,597 | 19,597.0000 | 9,597.0000 | 77,780.7148 | 19,098 | 18,618.7188 |

The high single has $298,328 AGI and $18,508.36 deductible charity. The joint AGI is
$442,529 with $27,787.355 deductible charity. These amounts reflect the federal
0.5%-of-AGI floor, which Georgia follows for itemizers. The owners deduct $25,000
and $36,000 in eligible interest. The joint return deducts $10,000 for dependents
on Form 500 and claims $2,250 of federal CTC after $50 × 43 phaseout. The state
itemizer credit is $300 single or $600 joint. PolicyEngine's `ga_deductions.py`
line 29 uses the unpopulated `ga_itemized_deductions_adjustment`, whose default is
zero. Multiplying the four addbacks by 4.99% gives approximately $248.61, $182.78,
$517.27 and $478.89 before whole-dollar state differences. Each comparison
replaces only the absolute state income tax with the independently calculated net
line and preserves the captured federal line, FICA and all raw differences.
[Georgia conformity](../sources/p765-ga-conformity.txt#L36)
[Federal §170 floor](../sources/p4-fed-usc-170.txt#L182)
[Federal rates](../sources/p4-fed-irs-inflation.txt#L286)
[2026 Schedule 8812 instructions](../sources/p4-fed-irs-8812-draft-instructions.txt)
[Pinned wheel](https://pypi.org/project/policyengine-us/2.162.1/)

**Signed example · high single owner.** Preliminary state taxable income is
$298,328 − round($25,000 + $18,508.36 + $2,701.1158) = $252,119. Apply 4.99%,
round, and subtract $300 to set the $12,281 payment. The final Georgia deduction
rounds $25,000 + $18,508.36 + $10,000 to $53,508, leaving $244,820. State tax is
round($244,820 × .0499) − $300 = $11,917. Federal Schedule A instead uses
$14,982.1158 of SALT. Its taxable income is $239,837.5242 and tax is
$41,024 + 32% × ($239,837.5242 − $201,775) = $53,204.0078. Payroll is $11,439
Social Security at the wage ceiling, $4,325.756 Medicare and $884.952 additional
Medicare. Add $1,512.98 sales, $2,701.1158 property, $98.0302 federal fuel and
$99.7504 Georgia fuel for **$86,182.5922**. County tax, city tax, state refunds
and other employee charges are zero in this fixture.
[Publication 15](../sources/p4-fed-irs-p15.txt)
[Form 8959](../sources/p736-irs-8959.txt)
[Georgia local and payroll sources](../sources/p736-az-ga-ga-local-payroll.txt)

For the head of household with paid care, Georgia's Code 202 award is
50% × $1,038 = $519. The under-six credit takes the remaining $206 of
liability. The joint care household claims $1,050 for care and $500 for its
two qualifying children. Other credit cells follow the documented ages and
custody. Low-income entitlement is capped by liability. The households have
no special refund claim. Taxable Social Security leaves the Georgia base,
and each eligible senior takes the $35,000 or $65,000 limit from their own
pension and up to $5,000 of their own wages. The 2025 IT-511 line procedure
and 2024 low-income table carry forward pending the Georgia 2026 booklet.
The carryforward and launch proxy estimates are marked in the manifests and
tracked under [#736](https://github.com/yuorme/tax-visualizer/issues/736).
[Georgia care credit](../sources/p4-sa-fix-ga-care.txt)
[Georgia qualifying-child credit](../sources/p4-sa-fix-ga-child-credit.txt)
[Georgia low-income worksheet](../sources/p4-sa-ga-low-table.txt)
[Georgia senior instructions](p843.md#georgia)
[IT-511 publisher index](https://dor.georgia.gov/it-511-individual-income-tax-instruction-booklet)

## Property, fuel and editor checks

Ordinary owners use the 2025 ACS median value times aggregate owner taxes over
aggregate owner value. Renters pay zero direct property tax. Assumed senior parcels
use an approved net bill of $1,600 in Arizona or $1,860 in Georgia. Georgia's
$250,000 parcel assesses at 40%. The county levy is ($100,000 − $4,000 − $18,000)
× .010 and the school levy is ($100,000 − $10,000 − $18,000) × .015, including the
2026 grant on both levies. There is no add-on, deferral or refund beyond the
documented parcel payment. Personal housing relief uses actual bills or documented
facts under [#794](https://github.com/yuorme/tax-visualizer/issues/794).
[2025 ACS](../sources/p4-sc-acs-housing.txt)
[Georgia parcel](p843.md#owner-assumptions-and-signed-totals)
[Georgia relief grant](../sources/p843-ga-grant.txt)

Use annual household cash income and size to select the 2025 IRS table cell.
Divide by the table heading rate and multiply by the January statewide combined
rate. The mileage proxy uses 2024 FHWA travel weighted by the light-duty
vehicle shares, divided by licensed drivers, with one driver per adult.
Apply the 9.0 L/100 km weighted Canadian fleet proxy and the federal $0.184 per
gallon. Arizona adds $0.18 excise plus the $0.01 tank fee. Georgia adds $0.3405
on 197 days and $0.0075 on 168 days (March 20 through June 2 and September 29
through December 30). The worksheet uses dated excise suspensions, uniform
travel and full pass-through. Arizona law preempts county and city income tax.
Georgia's authorized local regimes carry no county or city income tax for these
households. Employer-only UI and the private-worker program inventories support
the explicit zero for each separate employee-program line.
[IRS cells](../sources/p4-mw-irs-2025.txt)
[January sales rates](../sources/p4-mw-sales-2026.txt)
[EIA fuel](../sources/p4-sa-eia-fuel.txt)
[Georgia spring suspension](../sources/p4-sa-ga-spring-fuel.txt)
[Georgia fall suspension](../sources/p4-sa-ga-suspension.txt)
[Arizona local statute](../sources/p4-w-az-local.txt)
[Arizona employer UI](../sources/p4-w-az-payroll.txt)

The editor replay takes scenario facts only. Its federal worksheet uses the
IRS tax table, state/local and property elections, medical and charity limits,
FICA wage base, Schedule 8812 and Form 8880. It reasons from the cash and
property entries, including explicit zeros. With two $10,000 traditional 401(k)
deferrals the couple has $72,529 federal wages and $92,529 FICA wages. The $400
saver's credit and child credits make federal tax −$457. State tax is $758
Arizona and $1,623 Georgia. Add $7,078.4685 FICA and the independent indirect
taxes for $9,100.04 Arizona renter and $9,864.64 Georgia renter. Across all
edits, both states' maximum absolute differences are below $0.01.
[Form 8880](../sources/p4-fed-irs-savers.txt)
[Federal tax table](../sources/p672-tax-table.txt)
[Editor total assertions](../../../../tests/us/p736/states/AZ/state.test.ts)

The signed acceptance check retains every component bound. Federal and state
income and all credits enter net once, and the property bill includes owner
relief once. The Georgia state test also tests the signed total with independent
Form 500, remittance, four independent federal itemizer lines and individual
credit checks. Removing the Arizona employee-program zero fails the comparator
on each care row. Substituting Georgia's raw PE state line for the corrected
worksheet line is rejected. Activation also depends on the shared worksheet
enforcement tracked in [#956](https://github.com/yuorme/tax-visualizer/issues/956).

## Reproduce

```sh
fnm exec --using=26 npm ci
scratch=$(mktemp -d)
fnm exec --using=26 node --import tsx scripts/us/acceptance/export.ts --staged AZ GA > "$scratch/cases.jsonl"
python3.12 -B tests/us/p736/states/AZ/worksheet.py < "$scratch/cases.jsonl" > "$scratch/az.csv"
python3.12 -B scripts/us/acceptance/worksheet.py GA < "$scratch/cases.jsonl" > "$scratch/ga.csv"
cmp "$scratch/az.csv" tests/us/p736/states/AZ/hand.csv
cmp "$scratch/ga.csv" tests/us/p736/states/GA/hand.csv
fnm exec --using=26 node --import tsx tests/us/p736/states/AZ/state.test.ts --export-edits > "$scratch/edits.jsonl"
python3.12 -B tests/us/p736/states/AZ/worksheet.py --edits < "$scratch/edits.jsonl"
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions AZ GA
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p10/*.test.ts tests/us/p736/states/{AZ,GA}/state.test.ts
```
