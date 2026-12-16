# 2026 North Carolina and South Carolina acceptance worksheets

Both states pass all 15 launch profiles in both tenures. Signed difference is app tax minus the
combined PolicyEngine and worksheet expectation, in annual USD. The maximum uses absolute magnitude
and retains the sign. Both tenures tie at the displayed precision for each worst profile.

| State | Complete | Pass | Raw mismatches | Worst signed difference | Key | Other publication blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| NC | 30 | 30 | 0 | +$2.95 | `NC/mfj-senior-working/owner` | 0 |
| SC | 30 | 30 | 0 | +$3.41 | `SC/mfj-senior-working/owner` | 0 |

The publication preview ran 30 home, 30 comparison-column and 58 offered editor checks per state,
with zero findings. NC and SC use the statewide wage-tax geography in the original export, so their
aligned and statewide tax returns coincide. Each passes the raw component checks and the combined
$15 signed-total bound. The [records](../../../../tests/us/p736/states/) retain all 60 original PolicyEngine
US 2.162.1/core 3.39.0 rows and input digests. The only new rows are the 60 missing hand rows.
Both publications remain withheld for independent review and activation by the [#736 integrator][integration].

## Sales, property and fuel

- **Sales.** Use the 2025 IRS Schedule A table for each state. Count all household members and income
  after qualifying Section 125 premiums and traditional contributions. Include gross Social Security
  and pension receipts in table income. Normalize the cell by the table header rate (NC 4.75%, SC 6%)
  and multiply by the January 2026 population-weighted general rate (NC 7.00%, SC 7.49%). This is a
  statewide spending estimate for the launch inputs. A county-specific rate, including Mecklenburg's
  July increase, would describe a different sales-tax input. Worker premiums use the KFF national
  benchmark ($1,672 single, $7,471 family) and the launch override where supplied.
  [IRS tables](../sources/p4-mw-irs-2025.txt) ·
  [IRS income instructions](../sources/p4-sa-irs-cells.txt) · [KFF Figure D](../sources/p4-fed-kff.txt) ·
  [January rates](../sources/p4-mw-sales-2026.txt) · [NC county rates](../sources/p4-sa-nc-sales.txt)
- **Ordinary owner property.** Use the 2025 ACS median owner value multiplied by aggregate owner
  property tax divided by aggregate owner value (B25077 × B25090 ÷ B25082). For NC (FIPS 37) this is
  $342,800 × $8,106,726,600 ÷ $1,277,507,891,600 = $2,175.3180. For SC (FIPS 45) it is
  $306,200 × $3,044,687,600 ÷ $677,545,626,500 = $1,375.9713. These are estimates of annual direct
  bills. The renter fixtures have zero direct property tax. [ACS tables](../sources/p4-sc-acs-housing.txt)
- **NC senior parcel.** The approved full-year principal residence is worth $300,000, held six years,
  with $30,000 prior-year qualifying income and a 10-mill levy. AV-9 Part 2 qualifies at $38,800 and
  excludes the greater of $25,000 or half the value. Tax falls from $3,000 to $1,500. Part 4 would
  instead cap cash tax at $30,000 × 4% = $1,200 and defer $1,800 as a lien. Its upper income band
  through $58,200 uses 5%. The fixture elects Part 2 exclusively. The deferred amount and separate
  refund are both zero. [2026 AV-9 Parts 2 and 4](../sources/p4-sa-fix-nc-housing-relief.txt) · [Parcel facts](p843.md)
- **SC senior parcel.** The approved $300,000 legal residence qualifies at 4% assessment and 150
  mills outside school operations. The $50,000 homestead exemption reduces the $1,800 bill by $300.
  All four senior owner profiles already qualified in property tax year 2025. Proviso 117.220(A)(1),
  (B) and (D) subtracts another $25,000 of value from the same levies, reducing the bill by $150 to
  $1,350. First eligibility in 2026 would leave $1,500. The reimbursement is paid to jurisdictions,
  so the household gets the reduction through its bill once. [SCDOR property guide](../sources/p843-sc-home.txt) ·
  [Appropriation language](../sources/p736-nc-sc-sc-law.txt) · [Parcel facts](p843.md)
- **Gallons.** Estimate 2026 mileage using 2024 FHWA VM-2 travel weighted by the VM-4 passenger car and
  light-truck shares of the same six road groups. Divide by DL-201 licensed drivers to get
  120,403,936,800 ÷ 8,151,045 = 14,771.595151 miles in NC and 56,096,647,000 ÷ 4,151,939 =
  13,510.951630 miles in SC per adult. Multiply by 1.609344 to convert miles to kilometres. Apply the
  NRCan distance-weighted estimate of 9.0 L/100 km and divide by 3.785411784 L/US gallon. This gives
  565.2046 NC gallons and 516.9686 SC gallons per adult before scaling by adult count.
  [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt) ·
  [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt) · [DL-201](../sources/p4-mw-fhwa-drivers-2024.txt) ·
  [NRCan passenger transport table](../sources/nrcan-passenger-transportation-variables.txt)
- **Gasoline levies.** Federal is $0.183 plus the $0.001 tank fee per gallon (EIA E4). For NC, charge
  $0.41 excise over 313 days and the statutory $0.0025 inspection rate over all 365 days. The excise was
  suspended October 10 through November 30 inclusive, with sales-tax treatment and inspection unchanged.
  For SC, apply $0.2800 user fee + $0.0025 inspection + $0.0050 environmental per gallon throughout
  2026. Gasoline bearing the user fee is sales-tax exempt. Fuel is spread uniformly over the year for
  the NC day weighting. [EIA workbook](../sources/p4-sa-eia-fuel.txt) · [NC rate](../sources/p4-sa-nc-fuel.txt) ·
  [NC inspection statute](../sources/p736-nc-sc-nc-law.txt) ·
  [NC suspension notice](../sources/p4-sa-nc-suspension.txt) ·
  [SC fee schedule](../sources/p4-sa-sc-fuel.txt) · [SC sales treatment](../sources/p736-nc-sc-sc-law.txt)

## Annual returns and explicit zeros

All households file as full-year residents with private-sector employment where wages are present. County
and city household wage taxes are $0 under the published local tax inventory and enabling laws. Employer
UI contributions cannot be withheld from employees in either state. Private employment here has no
separate mandatory employee leave, disability or transit contribution. The worksheets keep the two
local lines and the state employee-program line explicit.
[NC §§153A-146, 160A-206 and 96-9.2](../sources/p736-nc-sc-nc-law.txt) ·
[SC §§6-1-310, 6-1-315 and 41-31-310](../sources/p736-nc-sc-sc-law.txt) ·
[CRS leave inventory](../sources/p4-mw-leave-inventory.txt) · [DOL disability inventory](../sources/p4-w-dol-tdi.txt)

NC's D-400 starts with qualifying net wages and ordinary pensions after the Schedule S line 19 Social
Security subtraction. Deduct the amount from the child table and take the larger of the state standard
or permissible itemized deductions. For the high-wage itemizers, cap qualifying mortgage interest plus
paid property tax jointly at $20,000 and apply the §170 deduction floor to the reported gifts. Multiply
by 3.99% and round the liability. The launch profiles have no historic rehabilitation or state refund
claim. The dependent care credit was repealed, and the child benefit is a deduction. The income worksheet
uses the 2026 rate and carries forward the surviving D-400 mechanics pending final January 2027 forms.
[D-400 deductions](../sources/p4-sa-nc-deductions.txt) · [Child bands](../sources/p4-sa-nc-child.txt) ·
[Schedule S](../sources/p843-nc-benefits.txt) · [§170 floor](../sources/p4-fed-usc-170.txt) ·
[NC estimator](../sources/p4-sa-nc-estimates.txt) · [Care repeal](../sources/p4-sa-fix-nc-care-repeal.txt) ·
[Historic claim](../sources/p4-sa-fix-nc-historic.txt)

SC's SCIAD is based on federal AGI, with the reduction rounded down to $10. Schedule ADJ removes
taxable Social Security, takes the ordinary retirement and age deductions, and deducts $5,040 per
dependent plus another $5,040 per dependent under six. SC1040 line 8a applies SC1040TT below
$100,000 and the published schedule from $100,000 onward. Line 10 caps the resident EITC at $200
before the available-liability cap. The federal EITC bounds in the worksheet establish zero or a
federal award of at least $160 in every launch case. Line 11 allows 7% of qualifying expenses,
limited by Form 2441 and remaining state tax. The two care profiles have zero employer care
benefits, so no SC §129 addback is due. Line 12 uses 0.7% of the lower spouse's taxable earnings
up to $50,000, limited by remaining tax. For the joint care household, AGI $102,529 less SCIAD
$23,860 and four $5,040 dependent units gives $58,509 taxable. The $58,500 table row gives $2,084.
Subtract $420 for $6,000 of qualifying care and $315 for $45,000 lower-spouse earnings to get
$1,349. The head-with-care profile applies $38 of EITC and has no remaining liability for care.
The fixtures have no special credit facts such as qualifying tuition, a teacher purchase, certified
donation or prior-year repayment. SC1040 lines 21–22 and the other nonrefundable credits are zero
for these profiles. [SC1040 and Schedule ADJ](../sources/p4-sa-fix-sc-instructions.txt) ·
[SC1040TT](../sources/p4-sa-fix-sc-table.txt) · [Federal EITC amounts](../sources/p4-fed-irs-inflation.txt) ·
[Care conformity](../sources/p765-sc-conformity.txt) · [#800 care worksheet](p800.md) ·
[SC credit inventory](../sources/p4-sa-fix-sc-credit-inventory.txt)

The manifests flag sales, mileage, fuel efficiency, ACS and wage-premium estimates and the form
vintages being carried forward. The parcel and claim facts are the fixed launch inputs recorded in
[p843](p843.md). Approval and those assumptions are tracked under [#736][integration].

## Signed examples and raw comparison

- **NC single retired owner.** $20,000 ordinary pension plus $3,500 taxable Social Security gives
  $23,500 AGI and zero federal tax after the senior deductions. Schedule S excludes $3,500. D-400
  tax is ($20,000 − $12,750) × 3.99% = $289.275, or $289 on the filed-dollar basis. IRS table
  income is $44,000 including the whole $24,000 Social Security payment. Add $570 × 7 ÷ 4.75 =
  $840 sales, the $1,500 direct bill, $103.9976 federal fuel and $200.1327 NC fuel. No wages, payroll,
  local tax or refundable award. The filed comparison is $2,933.13 and the unrounded PE-income
  comparison is $2,933.41, a −$0.28 difference. [Federal and NC worksheets](p843.md#north-carolina) ·
  [IRS cells](../sources/p4-mw-irs-2025.txt#L1231)
- **SC single retired owner.** The same $23,500 AGI gives zero federal income tax. SC subtracts
  $3,500 Social Security and $10,000 + $5,000 for retirement and age. The $15,000 SCIAD reduces
  taxable income to zero. There are zero income, payroll, local and refundable lines. The size-one
  $44,000 band gives $604 × 7.49 ÷ 6 = $753.9933 sales. Add $1,350 property, $95.1222 federal
  fuel and $148.6285 state fuel for **$2,347.74**. [Federal and SC worksheets](p843.md#south-carolina) ·
  [IRS cells](../sources/p4-mw-irs-2025.txt#L1271)

The worst key in both states is the working senior couple. Federal taxable income is $40,650 and
the joint table row gives $4,385 versus $2,480 + 12% × ($40,650 − $24,800) = $4,382 in the
wheel's bracket calculation. The NC D-400 tax on $29,500 is $1,177 versus $1,177.05 before
whole-dollar rounding. SC taxable income is $55,000 − $15,000 − $29,870 = $10,130. SC1040TT
gives $202 while the PE rate calculation gives $201.587. These are +$3 − $0.05 = +$2.95
and +$3 + $0.413 = +$3.413 with the worksheet taxes held fixed. SC's joint no-children case
also uses an SC1040TT midpoint, yielding $3,443 after its wage credit versus $3,445.8879 when
applying the rate schedule to the exact taxable income. [IRS joint table row](../sources/p672-tax-table.txt#L1350) ·
[SC1040TT](../sources/p4-sa-fix-sc-table.txt) · [Raw captures](../sources/p736-policyengine.csv) ·
[PE US wheel](https://pypi.org/project/policyengine-us/2.162.1/)

The relevant wheel calculations are `variables/gov/irs/tax/federal_income/before_credits/income_tax_main_rates.py`,
`variables/gov/states/nc/tax/income/nc_income_tax_before_credits.py:12–15`, and
`variables/gov/states/sc/tax/income/sc_income_tax_before_non_refundable_credits.py:13–16`.
The preview keeps their raw return lines. Both worksheets independently replay their state
liability to the filed dollar across all 60 keys. Sales, property, fuel and employee/local
amounts contribute once. SC nonrefundable credits are already in the state net income tax,
and property relief reduces the direct bill once.

## Reproduction

Use Node 26 and Python 3.12. This run uses the committed PE capture offline and regenerates only
the two independent worksheets. The state tests reject a blank NC employee-program zero and
an SC owner bill using only the base homestead exemption.

```sh
fnm exec --using=26 npm ci
scratch=$(mktemp -d)
acc=scripts/us/acceptance
fnm exec --using=26 node --import tsx "$acc/export.ts" --staged NC SC > "$scratch/inputs.jsonl"
for state in NC SC; do
  python3.12 -B "$acc/worksheet.py" "$state" < "$scratch/inputs.jsonl" > "$scratch/$state.csv"
  cmp "$scratch/$state.csv" "tests/us/p736/states/$state/hand.csv"
done
fnm exec --using=26 node --import tsx "$acc/batch.ts" --exceptions NC SC
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p736/states/{NC,SC}/state.test.ts tests/us/p10/*.test.ts
```

[integration]: https://github.com/yuorme/tax-visualizer/issues/736
