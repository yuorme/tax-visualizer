# Pennsylvania statewide local tax, 2026

The $75,000 Basic benchmark is one full-year employee with no dependents, working where they live. The
statewide estimate is **1.5899796493390326% of gross wages**, or **$1,192.48** at the benchmark. City contains
resident municipal and school earned income tax (EIT), Philadelphia Wage Tax and the Local Services Tax (LST).
County is zero. Schedule A uses the earned-income portion.
[US scope](../../../us-scoping.md#what-the-us-estimate-includes)

## Source pins and population

The source is draft [#450 at `3f72e1e`](https://github.com/yuorme/tax-visualizer/tree/3f72e1eb2631f6a670c5b023e9d92e8e2d113460).
The June 15 DCED register has 2,627 rows for 2,619 PSD schedules. Its original workbook SHA-256 is
`cbdeec52fdd9c7c35ae1ac85be792007609619d07a3005a4fb8efe56a5390e10`. The original Census estimate SHA-256 is
`fa8c769b8d892d73685f056dda066b15a067745081d1a355d99ee51032c75c1a`.
The [import manifest](../../../../tests/us/p4-pa/imports.json) has both original and extract hashes where the
source provides both, plus the hashes of the collector's local input, independent calculations and this PR's
compact weights. The pinned workbook and Census projections preserve the data fields used here.
[DCED workbook](https://apps.dced.pa.gov/munstats-public/ReportToPdf.aspx?report=EitWithCollector_Dyn_Excel&paramList=O;2026)
· [Census estimates](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_42.csv)

`fetch-source` refreshed the Philadelphia, Act 32, LST, Lancaster and Pennsbury newsletter extracts in scratch.
The committed copies preserve the draft's source snapshot. The helper exceeded its 250 KB limit for both the
workbook and Census file. A direct Census redownload matched the pinned original. The current workbook
download had SHA-256 `cc353dd2a148ed89239e3b4cea649b1b187e04b98c35a121ea9a8b50329957b5`. All 2,627
county/PSD pairs, rate and fee fields, exemptions and effective-date fields matched the cached workbook.
Pennsbury's ordinance and Keystone's consolidation guidance use the pinned draft's paraphrased extracts.

The independent allocation starts from Vintage 2025 counts for each county and county-specific municipal
subdivision, with Philadelphia as a coextensive city/county. Where districts overlap, scale the pinned 2020
block-population weights to the municipal totals using integer largest remainders and break ties by area ID.
For example, Benner's 8,995 residents divide into 8,853 in Bellefonte and 142 in State College. The corrected
parcel/boundary allocation assigns 331 residents to Lower Allen Annex, 29 to Young's River Valley portion,
54 to Black Lick's Apollo-Ridge portion and 19 from Landisburg to Tyrone. The compact county/PSD file
retains just the resulting resident weights. Its 2,631 pairs add to all 67 county totals and **13,059,432**
state residents. Of these, 546,844 owe zero EIT, 2,676,930 owe zero LST, and 94,667 owe neither at the benchmark.
[Collector allocation and assumptions](https://github.com/yuorme/tax-visualizer/blob/3f72e1eb2631f6a670c5b023e9d92e8e2d113460/docs/verification/2026/us/p4-pa.md#population-and-boundaries)

## Independent local calculations

Municipal and school EIT use local taxable compensation, which equals gross at this benchmark. Philadelphia
uses covered wages. Pennsbury's resident rate is 0.312%, and its 1% nonresident worksite rate applies to
nonresidents. LST is the annual municipal and school worksite charge for one eligible employee. All published
low-income thresholds in the workbook are below the benchmark. Lancaster PSD 360999 uses the confirmed $47 city
plus $5 school. DuBois PSD 170303 covers both the former city and Sandy Township beginning January 1.
[Act 32](../sources/p4-pa-act32-faq.txt) · [Pennsbury ordinance](../sources/p4-pa-pennsbury-resident-code.txt) ·
[LST](../sources/p4-pa-lst.txt) · [Lancaster](../sources/p4-pa-lancaster-lst.txt) ·
[DuBois/Sandy](../sources/p4-pa-dubois-sandy-guidance.txt)

Allocate wages evenly by day, with 181 days before July 1 and 184 days from July 1 through December 31.
Collingdale, Springfield in Delaware County and Liberty in Susquehanna County each begin 1% municipal EIT
on July 1. McKeesport school entries keep 0.5% on both sides. The Kennett changes in the real-time register
begin January 1, 2027. [Prior register](../sources/p4-pa-register-2025-prior.txt) ·
[Real-time register](../sources/p4-pa-register-realtime.txt) ·
[Philadelphia rates](../sources/p4-pa-philadelphia-rate-history.txt)

Section 502(c)(1) requires each Act 32 annual return to report whole dollars. Sum the municipal and school
income tax across the effective periods, round the combined annual liability to the nearest dollar, then
weight it using the district's residents. For Penn Hills, $75,000 × (1.25% + 0.50%) is $1,312.50 and files as
$1,313. Philadelphia continues to use its separate Wage Tax schedule.
[Act 32 annual return](../sources/p4-pa-act32-rounding.txt) ·
[Penn Hills register](../sources/p4-pa-register-2026-2.txt#L819)

| Reference locality | Wage-tax calculation at $75,000 | LST | Total |
| --- | --- | ---: | ---: |
| Philadelphia | $75,000 × (3.74% × 181 + 3.735% × 184) ÷ 365 = $2,803.109589… | $0 | $2,803.109589… |
| Pittsburgh / Pittsburgh SD | $75,000 × (1% + 2%) = $2,250 | $52 | $2,302 |
| Pittsburgh / Baldwin-Whitehall SD | $75,000 × (1% + 0.5%) = $1,125 | $52 | $1,177 |
| Pennsbury | $75,000 × 0.312% = $234 | $52 | $286 |
| Yardley | $0 | $0 | $0 |

Philadelphia's nonresident check gives $75,000 × (3.43% × 181 + 3.425% × 184) ÷ 365 = $2,570.609589…
of Wage Tax. The sum of filed Act 32 liabilities multiplied by residents is 10,647,320,913 resident-dollars.
Philadelphia contributes 1,574,281 × (204627 ÷ 73) = 322140398187 ÷ 73 resident-dollars. Add those amounts
and divide by 13,059,432 for the statewide EIT and Wage Tax estimate. For LST, separately divide 512,970,254
resident-dollars by 13,059,432. Divide each weighted dollar amount by $750 to get percentage points of gross.

| Component | Exact benchmark dollars | Benchmark dollars | Effective percent |
| --- | ---: | ---: | ---: |
| Resident EIT and Philadelphia Wage Tax | 91616235403 / 79444878 | $1,153.2050612879 | 1.537606748384% |
| LST | 256485127 / 6529716 | $39.2796757164 | 0.052372900955% |
| Basic | 568420826689 / 476669268 | $1,192.4847370043 | 1.589979649339% |

The statewide estimate uses resident population as a proxy for workers and applies the combined effective
percentage to gross wages. LST therefore scales with wages in Basic. Actual fees depend on individual
workers, worksite, exemptions and payroll frequency. The collector documents further
uncertainty from older blocks, parcels and boundaries, including zero-weight assumptions and the eight-person
Jenkins discrepancy. [Collector limitations](https://github.com/yuorme/tax-visualizer/blob/3f72e1eb2631f6a670c5b023e9d92e8e2d113460/docs/verification/2026/us/p4-pa.md#estimates-and-unresolved-portions)

## Ranked household goldens

The moved P8b households retain the published state, property, sales and payroll inputs independently worked
in the Northeast integration. PA taxable compensation is $100,000 for each household after Section 125
premiums. PA taxes the renter's traditional deferral and has no standard deduction. PA-40 line 12 is
$100,000 × 3.07% = $3,070, with no Schedule SP forgiveness or Working Pennsylvanians credit at this income.
Federal Schedule A line 5a uses the state liability, EIT, Wage Tax and mandatory PA employee unemployment
contributions when itemizing income tax. The gross-wage city bill also includes the LST benchmark share.
[Northeast PA calculations](p414-northeast.md#northeast-production-batch-4--pennsylvania) ·
[2026 federal rates and deductions](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) · [Schedule A](https://www.irs.gov/instructions/i1040sca)

- **NY owner.** Gross wages are $101,000 and federal AGI is $100,000. The city bill is $1,605.879446, including
  $52.896630 of LST. Schedule A line 5a is $3,070 + $1,552.982816 + $70.70 of employee UC = $4,693.682816.
  Adding the ACS property estimate of $4,473.549186 gives total SALT of $9,167.232002. With $18,000 of
  mortgage interest, the deduction is $27,167.232002 and federal taxable income is $72,832.767998.
  Income-tax itemization wins over the $16,100 standard deduction and sales-tax itemization. At the $72,825
  tax-table midpoint, the 10%, 12% and 22% brackets give $1,240 + $4,560 + $4,933.50, rounded to $10,734.
  Adding state and city tax plus the independently verified $13,724.477825 of other taxes gives **$29,134.36**.
- **TX renting family.** Gross wages are $104,000 and AGI is $95,000 after $4,000 Section 125 premiums and a
  $5,000 traditional deferral. The city bill is $1,653.578835, including $54.467817 of LST. The estimated
  deductible payment is $3,070 + $1,599.111018 = $4,669.111018. With no owner deductions, the $32,200
  joint standard deduction wins, leaving $62,800 taxable and $0 allowed SALT. At the $62,825 midpoint,
  $2,480 + $4,563 = $7,043 before the $2,200 child tax credit, leaving $4,843. Adding state and city tax
  plus $8,483.60 of other taxes gives **$18,050.18**.

The shared Schedule A test adds the independent $1,230.285288 of PA local income tax on $80,013 to the
rounded $2,456 state tax. It excludes $41.905129 in LST. With a $2,000 property bill, $19,327 and $19,326
of interest straddle $55,000 of federal taxable income and give $6,807 and $6,818 of federal tax.

The single owner earning $80,060 bills $1,272.937707 of Basic local tax. Schedule A line 5a adds the
rounded PA-40 tax of $2,458, employee UC of $56.042, and weighted EIT and Wage Tax of $1,231.007963.
From $80,060 AGI, subtract $3,745.049963 on line 5a, $2,000 in property tax and $19,315 in interest.
Taxable income falls from $55,000.001460 under the fractional-return benchmark to $54,999.950037 after
the rounding correction. The midpoints of the applicable federal rows give $6,818 and $6,807 respectively.

## Home city override

An entered PA city rate represents income tax by default. If the total includes LST, the separate city
income-tax rate supplies the deductible portion and the total still determines the city tax bill.
Abbott Township has 1% combined EIT and zero LST. With $100,000 wages, the 1% city override puts the
full $1,000 of EIT on Schedule A. State tax of $3,070 and employee UC of $70 bring line 5a to $4,140.
With $5,000 property tax and $35,861 mortgage interest, taxable income is $54,999 and federal tax is
$6,807. Applying the Basic EIT share to the override would reduce line 5a to $4,107.06 and move the
owner to the $6,818 row. [Abbott register](../sources/p4-pa-register-2026-1.txt#L9) ·
[Schedule A](https://www.irs.gov/instructions/i1040sca)

The two override goldens use $100,000 in wages and AGI, $5,000 in property tax, $3,070 in PA income tax,
$70 in employee UC and $7,650 in FICA. They enter zero taxable spending and miles. The city bills below each
include a $52 LST. Federal taxable income is $55,050 in each case. The federal table uses the $55,075
midpoint, yielding $1,240 + $4,560 + $1,028.50 = $6,828.50, rounded to $6,829.

| Owner's city override | City bill | Schedule A 5a | Total SALT | Interest | Yearly tax |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.052% total, 1% EIT | $1,052 | $3,070 + $70 + $1,000 = $4,140 | $9,140 | $35,810 | $23,671 |
| Bristol Borough, 0.052% total, 0% EIT | $52 | $3,070 + $70 = $3,140 | $8,140 | $36,810 | $22,671 |

Deducting the $52 fee would move either return to $54,998 taxable and $6,807 of federal tax. Retyping
Bristol's total passes through zero. The editor preserves the explicit zero EIT at that intermediate value,
so the $52 remains a fee and the federal tax stays at $6,829.
[Bristol register](../sources/p4-pa-register-2026-1.txt#L235)

The override tests cover a total of $2,272.50 with $2,020 of EIT, a fee-only total with zero EIT,
clearing a city override while retaining a county override, and moving home. The incomplete fixture
retains the earlier known subtotals and unranked status.
