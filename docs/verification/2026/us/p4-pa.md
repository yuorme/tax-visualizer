# Pennsylvania statewide local tax, 2026

The $75,000 Basic benchmark is one full-year employee with no dependents, working where they live. The
statewide estimate is **1.5899154186411348% of gross wages**, or **$1,192.44** at the benchmark. City contains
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

| Reference locality | Wage-tax calculation at $75,000 | LST | Total |
| --- | --- | ---: | ---: |
| Philadelphia | $75,000 × (3.74% × 181 + 3.735% × 184) ÷ 365 = $2,803.109589… | $0 | $2,803.109589… |
| Pittsburgh / Pittsburgh SD | $75,000 × (1% + 2%) = $2,250 | $52 | $2,302 |
| Pittsburgh / Baldwin-Whitehall SD | $75,000 × (1% + 0.5%) = $1,125 | $52 | $1,177 |
| Pennsbury | $75,000 × 0.312% = $234 | $52 | $286 |
| Yardley | $0 | $0 | $0 |

Philadelphia's nonresident check gives $75,000 × (3.43% × 181 + 3.425% × 184) ÷ 365 = $2,570.609589…
of Wage Tax. The statewide EIT numerator is 73,289,926,642,425 resident-days of ten-thousandths of a
percentage point. The LST numerator is 512,970,254 resident-dollars. Multiply the EIT numerator by $750
and divide by 10,000, 365 and 13,059,432 to get dollars. Divide each weighted dollar amount by $750 to
get the corresponding percentage of benchmark wages.

| Component | Exact benchmark dollars | Benchmark dollars | Effective percent |
| --- | ---: | ---: | ---: |
| Resident EIT and Philadelphia Wage Tax | 977199021899 / 847412032 | $1,153.1568882645 | 1.537542517686% |
| LST | 256485127 / 6529716 | $39.2796757164 | 0.052372900955% |
| Basic | 9094365825427 / 7626708288 | $1,192.4365639809 | 1.589915418641% |

The statewide estimate uses resident population as a proxy for workers and applies the combined effective
percentage to gross wages. LST therefore scales with wages in Basic. Actual fees depend on individual
workers, worksite, exemptions and payroll frequency. The same benchmark income-tax share is used for the
Schedule A estimate when a city effective-rate override is supplied. The collector documents further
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

- **NY owner.** Gross wages are $101,000 and federal AGI is $100,000. The city bill is $1,605.814573, including
  $52.896630 of LST. Schedule A line 5a is $3,070 + $1,552.917943 + $70.70 of employee UC = $4,693.617943.
  Adding the ACS property estimate of $4,473.549186 gives total SALT of $9,167.167129. With $18,000 of
  mortgage interest, the deduction is $27,167.167129 and federal taxable income is $72,832.832871.
  Income-tax itemization wins over the $16,100 standard deduction and sales-tax itemization. At the $72,825
  tax-table midpoint, the 10%, 12% and 22% brackets give $1,240 + $4,560 + $4,933.50, rounded to $10,734.
  Adding state and city tax plus the independently verified $13,724.477825 of other taxes gives **$29,134.29**.
- **TX renting family.** Gross wages are $104,000 and AGI is $95,000 after $4,000 Section 125 premiums and a
  $5,000 traditional deferral. The city bill is $1,653.512035, including $54.467817 of LST. The estimated
  deductible payment is $3,070 + $1,599.044218 = $4,669.044218. With no owner deductions, the $32,200
  joint standard deduction wins, leaving $62,800 taxable and $0 allowed SALT. At the $62,825 midpoint,
  $2,480 + $4,563 = $7,043 before the $2,200 child tax credit, leaving $4,843. Adding state and city tax
  plus $8,483.60 of other taxes gives **$18,050.11**.

The shared Schedule A test adds the independent $1,230.233895 of PA local income tax on $80,013 to the
rounded $2,456 state tax. It excludes $41.905129 in LST. With a $2,000 property bill, $19,327 and $19,326
of interest straddle $55,000 of federal taxable income and give $6,807 and $6,818 of federal tax.

The new household goldens also check explicit zero, clearing a city override while keeping a county
override, and moving home. The incomplete fixture retains the earlier known subtotals and unranked status.
