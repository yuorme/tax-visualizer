# Massachusetts and Rhode Island launch acceptance for 2026

[Issue #898](https://github.com/yuorme/tax-visualizer/issues/898) supplies the 60 missing hand rows for
[#736](https://github.com/yuorme/tax-visualizer/issues/736). The
[MA bundle](../../../../tests/us/p736/states/MA/evidence.json) and
[RI bundle](../../../../tests/us/p736/states/RI/evidence.json) bind the worksheets and publisher text to the
existing PolicyEngine US 2.162.1 and Core 3.39.0 captures. Each jurisdiction has 15 profiles in both tenures.
Neither launch calculation substitutes a county, city or payment. The statewide and aligned inputs and
returns coincide for all 60 keys.

| State | Complete and passing | Incomplete | Raw mismatches | PE-based preview worst | Key | Full hand worst | Hand key | Other publication blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: | --- | ---: |
| MA | 30/30 | 0 | 0 | +$3.00 | `MA/mfj-senior-working/owner` | +$3.00 | `MA/mfj-senior-working/owner` | 0 |
| RI | 30/30 | 0 | 0 | +$3.00 | `RI/mfj-senior-working/owner` | +$2.00 | `RI/hoh-eitc-two-children/renter` | 0 |

Both renter cases for the joint working senior also round to +$3.00 in the PE-based preview. Federal tax
on $40,650 of joint taxable income is $4,385 in the printed table and $4,382 at exact bracket rates.
Summing the RI worksheet charge lines with matching PE federal tax and FICA gives RI's worst full-hand
signed delta of +$2.00 at `RI/hoh-eitc-two-children/renter` (`RI/mfj-senior-working/owner` is +$1.75
using the $830 worksheet state return). Each state preview exercised 30 home results, 30 comparison
columns and 58 offered editor entries. Both states publish in [wave 1](p736.md).
[Federal tax table](../sources/p672-tax-table.txt)

## Common inputs

- **Sales.** Both state rates equal their IRS optional sales-tax column headings, 6.25% for MA and 7% for
  RI. Use the household-size and income cells with the launch receipts reconstructed from wages,
  KFF Section 125 contributions, plan deferrals, pensions and gross Social Security. Motor fuel taxed
  by the excise is exempt from general sales tax in both states. The IRS cells are a 2025 spending
  proxy and KFF supplies estimated average worker premiums. [IRS cells](../sources/p4-mw-irs-2025.txt),
  [KFF](../sources/p4-fed-kff.txt), [MA sales and fuel treatment](../sources/p736-ma-ri-ma-fuel-ui.txt),
  [RI sales and fuel treatment](../sources/p736-ma-ri-ri-resident-fuel.txt).
- **Property and rent.** For ordinary owners use ACS B25077 times B25090 divided by B25082. This yields
  $5,901.8913 in MA and $4,403.2578 in RI. ACS B25064 gives estimated gross rent of $1,962/month
  in MA and $1,531/month in RI. The full-year qualifying rent assumption treats the rent as
  occupancy alone with current payments and no subsidy. Renters have zero direct property tax.
  [ACS rows for state FIPS 25 and 44](../sources/p4-sc-acs-housing.txt).
- **Gasoline.** FHWA VM-2 travel times the passenger car and light-truck shares in VM-4, divided by
  DL-201 licensed drivers, gives 11,620.8465 miles per MA adult and 9,270.7667 per RI adult. Convert
  to gallons at the NRCan distance-weighted 9.0 L/100 km proxy. Both dated EIA gasoline snapshots
  give $0.184 federal, $0.275593 MA ($0.24 plus fees), and $0.4112 RI ($0.40 plus fees) per gallon.
  The MA 2026 delivery fee of $343.93 per 10,000 gallons rises in January 2027. Governor Healey's
  September 23, 2026 two-month gas tax suspension proposal (H.5679) was reported only in part as H.5699
  on October 21, 2026; the House rejected Amendment 160 (Gas Tax Holiday, 30–122, RC #271),
  and the amended closeout bill (H.5700) went to a committee of conference on November 16, 2026 without
  enacting any suspension, leaving the $0.24/gal excise unchanged. RI's next indexing date is July 2027.
  [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt), [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt),
  [DL-201](../sources/p4-mw-fhwa-drivers-2024.txt), [NRCan](../sources/nrcan-passenger-transportation-variables.txt),
  [EIA columns D and E](../sources/p4-sa-eia-fuel.txt), [MA DOR](../sources/p736-ma-ri-ma-fuel-ui.txt),
  [RI Division of Taxation](../sources/p736-ma-ri-ri-resident-fuel.txt),
  [MA DOR Motor Fuel Excise](../sources/p736-ma-dor-motor-fuel-excise.txt),
  [MA H.5679 filing letter](../sources/p736-ma-h5679-letter.txt),
  [MA H.5679 history](../sources/p736-ma-h5679-gas-tax.txt),
  [MA H.5699 Amendment 160](../sources/p736-ma-h5699-amendment-160.txt),
  [MA H.5699 House vote](../sources/p736-ma-h5699-gas-tax.txt),
  [MA H.5700 conference history](../sources/p736-ma-h5700-enacted.txt).
- **Local income.** County and city income are explicit zeros. MA uses Methuen's statement on taxing
  authority and a zero 2024 Census reconciliation, carried into 2026. RI's House Fiscal report
  states that municipalities have no income tax authority. [MA FY2027 report](../sources/p4-ne-fix-ma-local-report.txt),
  [Census T40](../sources/p4-ne-fix-census-local-tax.txt), [RI report, page 62](../sources/p4-ne-fix-ri-local-zero.txt).

## Massachusetts

Form 1 lines 2–4, 11 and 14 apply the personal, senior and dependent exemptions, ordinary pensions,
per-worker $2,000 FICA deduction and half of qualifying rent up to $4,000. Social Security stays off
the Form 1 tax base and goes into Schedule CB line 4. The worksheet uses the upper-inclusive Form 1
table bands through $24,000, then 5%. It applies no-tax status and the limited-income credit using
the separate AGI thresholds. The $20,000 and $30,000 high-income gifts are ordinary cash gifts below
the estimated 50% contribution-base ceiling. TIR 26-4 leaves the federal 0.5% floor out of MA. The
launch facts supply no certified land donation, community investment or qualifying residential work.
[Form 1](../sources/p838-ma-form.txt),
[MA AGI and tax table](p414-northeast.md#whole-dollar-probes-and-isolated-mutations),
[NTS and LIC](../sources/p4-ne-ma-no-tax.txt), [TIR 26-4](../sources/p4-ne-ma-conformity-2026.txt).

The worksheet calculates family leave at 0.18% and medical leave at 0.28% separately on each
worker's gross pay up to $184,500, including employee Section 125 and traditional deferrals.
The estimate assumes maximum employee withholding. MA unemployment insurance is employer-funded.
The raw PE return checks the two leave charges combined. The state test checks the separate lines
and the independently rebuilt total. [DFML rates](../sources/p4-ne-ma-pfml-2026.txt),
[DFML wages](../sources/p4-ne-fix-ma-pfml-wages.txt), [UI statute](../sources/p736-ma-ri-ma-fuel-ui.txt).

The p838 senior parcel has a $500,000 January assessment at ten mills, one acre, no local exemption
or abatement, and zero water and sewer charges. Schedule CB lines 3–9 include the ordinary
pensions and Box 5 benefits, then subtract the senior and dependent exemptions. Lines 10–21
compare the $5,000 tax or one quarter of qualified rent with 10% of that income. Apply the
$77,000/$96,000/$115,000 limits, $1,371,000 parcel limit and $2,890 maximum. The refundable
child and family credit is $440 per qualifying child under 13 in these fixtures. State EITC is
40% of the federal award derived from IRC §32 and the IRS 2026 parameters. [p838](p838.md#massachusetts),
[Schedule CB](../sources/p838-ma-cb.txt), [2026 senior limits](../sources/p4-ne-fix-ma-senior-2026.txt),
[child credit](../sources/p4-ne-ma-child.txt), [EITC](../sources/p4-ne-ma-eitc.txt).

For `MA/single-senior-retired/renter`, Form 1 taxable income is $20,000 − $4,400 − $700 − $4,000 =
$10,900. The table midpoint is $10,875 and its rounded 5% tax is $544. CB income is $20,000 +
$24,000 − $700 = $43,300. Line 18 admits $23,544 ÷ 4 = $5,886, and line 21 refunds $5,886 −
$4,330 = $1,556. Add $532 sales and $81.8152 + $122.5418 fuel to the signed state tax of −$1,012
for **−$275.6430**. Federal tax, payroll, direct property and local income taxes are zero.
The owner gets $670 of CB on the $5,000 parcel. PE uses $545 of rental Form 1 tax at exact
rates, so its raw signed-income comparison retains the $1 difference.

The manifest's working-senior renter probe has $100,000 wages, $20,000 ordinary pension and
$24,000 Box 5 Social Security. Form 1 taxes $108,900 at 5% for $5,445. CB income is $143,300,
above the limit. Federal income tax is $21,439.7598 in the matching capture and FICA is $7,650.
Add $180 family leave, $280 medical leave, $816 sales and $204.3570 fuel for **$36,015.1168**.

## Rhode Island

Use RI-1040 lines 3–8 for the state AGI, deduction and exemption phaseout, and the uniform tax
schedule. The December 11 final instructions confirm the Social Security and pension modifications
in Schedule M lines 1q and 1r. The 66-year-old joint retiree's birthday does not meet the January 1
cutoff. Use both spouses' net Box 5 benefits to compute the eligible fraction for line 1q. Include
ordinary pensions subject to the separate per-person cap and eligibility test. The independent worksheet
uses the October draft resident tax table below $100,000 and rounds return entries to dollars. The app
and PE compare the continuous schedule. The 16% refundable EITC uses the independently derived federal
award. Schedule I credits 25% of the federal Form 2441 result, limited by state liability.
[Final RI instructions](../sources/p736-ma-ri-ri-resident-fuel.txt),
[inflation advisory](../sources/p4-ne-ri-rates-2026.txt), [resident tax table](../sources/p414-ri-tax-table-draft.txt),
[RI credit law](../sources/p4-ne-ri-income-law.txt),
[Form 2441 instructions](../sources/p4-fed-irs-2441-draft-instructions.txt).

DLT's 1.1% TDI/TCI is one worker charge. Exclude premiums and traditional deferrals before
limiting each employee's covered wages to $100,000. UI deducts zero from the worker. The
senior parcel uses $400,000 at ten mills and one $229.20 flat municipal credit, leaving
$3,770.80 paid. The state RI-1040H claim requires age 65 or qualifying Social Security disability,
taxable housing and current payments, with all household receipts up to $41,425. In the senior profiles
the receipts are $44,000, $70,000, $144,000 and $85,000. The remaining households have neither a senior
nor qualifying disability. There are no other residents, assistance, land rent or lead-abatement
claims. For a qualifying claim the owner uses eligible tax paid and the renter uses 20% of occupancy
rent, both less the household-size income share and capped at $715. The locked p859 tests also
exercise the disability alternative and the renter and owner payment lines.
[DLT guide](../sources/p4-ne-ri-payroll-2026.txt), [wage exclusions](../sources/p4-ne-fix-ri-wages.txt),
[municipal credit](../sources/p859-ri-local.txt), [RI-1040H](../sources/p4-ne-ri-housing-2026.txt),
[p859](p859.md#rhode-island).

For `RI/single-senior-working-pension/owner`, $100,000 wages + $20,000 pension + $20,400 taxable
Social Security = $140,400 federal AGI. It exceeds the Schedule M cutoffs. Deduct $11,200 and
$5,250 to get $123,950 taxable. At $3,076.88 + 4.75% × ($123,950 − $82,050), the state schedule
gives $5,067.125 before form rounding. Household receipts of $144,000 make the separate RI-1040H
refund zero. Add $21,439.7598 federal income tax, $7,650 FICA, $1,100 TDI, $3,770.80 property,
$979 sales and $65.2697 + $145.8636 fuel for **$40,217.8181**, or **$40,217.6931** with the
worksheet's $5,067 whole-dollar state line. The federal amount follows the single schedule on
$120,174 after $16,100 standard, $2,050 age and $2,076 phased senior deductions.
[Federal senior deduction evidence](p859.md), [RI schedule](../sources/p4-ne-ri-rates-2026.txt).

## Reproduction and checks

The preview retains PE's raw differences and tests its existing component limits. The per-state
tests also compare publisher-derived employee charges, credits and taxes individually and price
the signed annual total with the worksheet state line. PE supplies the federal return and FICA
on the identical digest. A state refund enters the total through signed state income, the RI
municipal award enters the net property bill, and worksheet payroll replaces the PE aggregate
for that total. The MA missing county-income zero and the RI substitution of the $4,000 gross
parcel bill both fail the same acceptance scorer. Published prior-year household proxies and
2026 draft assumptions are marked in the manifests under [#736](https://github.com/yuorme/tax-visualizer/issues/736)
or [#696](https://github.com/yuorme/tax-visualizer/issues/696).

```sh
fnm exec --using=26 node scripts/check-scope.mjs origin/main HEAD
fnm exec --using=26 npm ci
acc=scripts/us/acceptance
scratch=$(mktemp -d)
for state in MA RI; do
  fnm exec --using=26 node --import tsx "$acc/export.ts" "$state" > "$scratch/original.jsonl"
  fnm exec --using=26 node --import tsx "$acc/export.ts" --staged "$state" > "$scratch/staged.jsonl"
  cmp "$scratch/original.jsonl" "$scratch/staged.jsonl"
  python3.12 "$acc/worksheet.py" "$state" < "$scratch/staged.jsonl" > "$scratch/$state.csv"
  cmp "$scratch/$state.csv" "tests/us/p736/states/$state/hand.csv"
done
fnm exec --using=26 node --import tsx "$acc/batch.ts" --exceptions MA RI
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p10/*.test.ts \
  tests/us/p736/states/{MA,RI}/state.test.ts tests/us/{p838,p859}/returns.test.ts
python3.12 -m unittest discover -s tests/us/p736 -p 'test_*.py'
fnm exec --using=26 npm run check:auto -- origin/main HEAD
```
