# #300: New Brunswick regular LISB income reporting, 2025–2026

Class: Data (data correction). Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Verified 2026-11-28.

## Evidence and correction

The [CRA memorandum 2023-0998801I7, dated December 29, 2023][memo], under **Our comments**, in the
paragraph distinguishing the temporary Low Income Seniors' Affordability Supplement (LISAS) from the
regular Low-Income Seniors' Benefit (LISB), identifies regular LISB as a refundable tax credit excluded
from income. Its opening facts also describe the permanent increase and indexing beginning in 2025.
This is CRA-authored primary evidence reproduced by Tax Interpretations; the research did not locate
a public official-hosted copy. The [cached passage][cache] was fetched with `npm run fetch-source`;
its header and the source index retain the URL, retrieval date and original response hash. Only the
short passage needed for regular LISB reporting is retained from the publisher reproduction.

The supporting research is the **Reporting correction and what can be expressed as data** section of
[the #196 NB handoff at its reviewed commit][research] and the [PR #298 review verdict][review].
The old inference from Statistics Canada's statistical grouping and general CRA social-assistance
rules is superseded by the program-specific memorandum. Its discussion of the temporary LISAS and
the $500 reporting exception is separate from the regular refundable LISB credit.

Both NB YAML entries now use `reporting: {kind: none, exemptThrough: 0}`. Zero is an unused schema
sentinel for `none`, not an income exemption threshold. The existing schema and engine already support
this setting. The annual household payments remain $616 in 2025 and $629 in 2026; eligibility and
payment attribution do not change. `estimated: true` remains for the existing prior-receipt proxy:
age minus one, current income and current federal rates stand in for actual historical receipt.
The comments now identify only that eligibility estimate, and the source lists cite the memorandum.
Coverage stays limited to the existing 2025–2026 supplement implementation.

## Independent couple calculation

Both spouses are 70 at year-end, have June birthdays and receive full OAS and GIS throughout the year.
One has $5,000 other income; the other has none. There are no payroll contributions, deductions,
children, housing costs or pension elections. Refundable credits are enabled. Reversing which spouse
has the $5,000 must give the same household result and zero LISB reporting for both spouses.

For GIS, $5,000 lies in Table 2's **$4,992.00–$5,039.99 combined-income band**. The monthly GIS
amounts below come directly from the published rows, independently of the engine's formula.
OAS uses each quarter's published age-65–74 amount. Each quarterly amount applies for three months.

| Year | Quarterly monthly OAS per spouse, Q1/Q2/Q3/Q4 | Quarterly monthly GIS per spouse, Q1/Q2/Q3/Q4 | Annual OAS per spouse | Annual GIS per spouse |
| --- | --- | --- | ---: | ---: |
| 2025 | 727.67 / 727.67 / 734.95 / 740.09 | 540.23 / 540.23 / 546.78 / 551.41 | 8,791.14 | 6,535.95 |
| 2026 | 742.31 / 743.05 / 751.97 / 762.50 | 553.41 / 554.08 / 562.09 / 571.56 | 8,999.49 | 6,723.42 |

The annual columns are three times the sum of their four quarterly monthly amounts. Sources:
[2025 Q1][25q1], [Q2][25q2], [Q3][25q3], [Q4][25q4] and
[2026 Q1][26q1], [Q2][26q2], [Q3][26q3], [Q4][26q4], Table 2; OAS is also printed in each table's
combined-payment columns. The source headers link to the official ESDC publications.

[CRA RC4210, page 8][hst] provides $300 per adult and a 2% reduction of family net income above $35,000.
Using that existing annual model in both years:

```text
2025 family net income = 5,000 + 2 × (8,791.14 + 6,535.95) = 35,654.18
Correct HST credit     = 600 − .02 × (35,654.18 − 35,000) = 586.9164
Old HST credit         = 600 − .02 × (35,654.18 + 616 − 35,000) = 574.5964
Credit restored        = .02 × 616 = 12.32

2026 family net income = 5,000 + 2 × (8,999.49 + 6,723.42) = 36,445.82
Correct HST credit     = 600 − .02 × (36,445.82 − 35,000) = 571.0836
Old HST credit         = 600 − .02 × (36,445.82 + 629 − 35,000) = 558.5036
Credit restored        = .02 × 629 = 12.58
```

At cents, the HST credit goes **$574.60 → $586.92** in 2025 and **$558.50 → $571.08** in 2026.
Neither example hits the HST maximum or zero floor. Regular LISB contributes zero to line 14500 and
line 23600. GIS remains in net income and is deducted at line 25000. The former erroneous LISB
inclusion had a matching taxable-income deduction, so removing both leaves taxable incomes unchanged:
$13,791.14/$8,791.14 in 2025 and $13,999.49/$8,999.49 in 2026.

The existing zero-other-income GIS golden cases also require net-income corrections. Published
maximum monthly GIS is 1,086.88/1,086.88/1,097.75/1,105.43 for a single in 2025, and
1,108.74/1,109.85/1,123.17/1,138.90 in 2026 (Table 1, zero-income band). Three times each quarterly
sum gives annual GIS of $13,130.82/$13,441.98. Adding annual OAS gives family net income of
$21,921.96/$22,441.47, excluding LISB. For two OAS pensioners, the published maximum monthly GIS
is 654.23/654.23/660.78/665.41 in 2025 and 667.41/668.08/676.09/685.56 in 2026 (Table 2,
zero-income band). Annual GIS per spouse is $7,903.95/$8,091.42; twice the sum of annual OAS and GIS gives
family net income of $33,390.18/$34,181.82. At zero income, the younger spouse's Allowance equals
OAS plus couple-rate GIS (Table 4), so the mixed OAS/Allowance household has the same family net
income. All six former expectations included one extra annual LISB. Their cash, federal supplement,
taxable income, tax total and disposable cash expectations stay unchanged; refundable credits are off.

## Golden audit and regression coverage

A temporary script compared both annual golden files with `HEAD` and recalculated all 148 scenarios
across all 13 provinces for each year: **1,924 unchanged results per year**. None of those legacy
scenarios has senior opt-ins or receives LISB, so both annual files remain byte-for-byte untouched.
No baseline was recaptured. The necessary corrections are in the existing supplement and GIS/Allowance
feature fixtures, which explicitly assert the former erroneous reporting amounts or family net incomes.
The first full test run identified the six GIS/Allowance net-income failures; the independent sums
above establish why each changes before updating its expectation.

| Fixture | Year | Province | Changed cases | Changed numeric cells | Field counts |
| --- | ---: | --- | ---: | ---: | --- |
| Annual `2025.json` | 2025 | All | 0 | 0 | None |
| Annual `2026.json` | 2026 | All | 0 | 0 | None |
| `features/senior-supplements.json` | 2025 | NB | 3 | 3 | `reported`: 3 |
| `features/senior-supplements.json` | 2026 | NB | 3 | 3 | `reported`: 3 |
| `features/gis-allowance.json` | 2025 | NB | 3 | 3 | `famNet`: 3 |
| `features/gis-allowance.json` | 2026 | NB | 3 | 3 | `famNet`: 3 |

The script checks that every changed feature case is NB with positive LISB cash, every changed leaf
is either a `reported` amount becoming zero or `famNet` losing exactly one annual LISB payment,
all inputs/cash expectations stay identical, all other cases stay identical, and all non-case fixture
metadata stays identical. Totals are **6 cases / 6 numeric cells per year**, with `reported`: 3 and
`famNet`: 3, all NB; **12 cases / 12 cells overall**. No cell combines multiple changes. Reporting
expectations follow directly from excluding the entire refundable credit; net incomes follow from
published federal payments summed above. Neither depends on an engine snapshot.

Rule-to-golden mapping: the existing NB maximum-single, maximum-two-pensioners and first-positive
prior-receipt cases cover positive LISB excluded from income in both years. The two prior-receipt
ineligible boundary cases per year retain zero cash and zero reporting. No eligibility path changes.
The GIS fixture's NB single, two-OAS-pensioner and OAS/Allowance cases cover the corresponding net-income
exclusion in both years while retaining their existing federal-payment and taxable-income checks.

The added regression test in `tests/senior-supplements.test.ts` exercises the couple above for both
years and both higher-income-spouse orders. It asserts independently calculated annual OAS, GIS,
individual net income, taxable income, line 25000 deduction, household LISB cash, zero reporting and
the full NB HST credit. Reinstating `t5007` fails the regression. The temporary audit also computes
the former classification and checks the exact before/after HST credits against the paper arithmetic.
This is one reporting correction; engine code, unrelated tax parameters and historical coverage stay unchanged.

Validation commands: `npm ci`, `npm run format`, the scripted golden audit, the targeted supplement
tests, the old-classification regression check, and `npm run check` (lint, typecheck, tests, build and
browser smoke test). Command outcomes are recorded in the pull request body.

[memo]: https://taxinterpretations.com/cra/severed-letters/2023-0998801i7
[cache]: 2025/sources/300-nb-lisb-cra-memorandum.txt
[research]: https://github.com/yuorme/tax-visualizer/blob/4654b297e37282550c30067192b2b90f405cd1b4/docs/verification/196-history/NB.md
[review]: https://github.com/yuorme/tax-visualizer/pull/298#issuecomment-7242735634
[hst]: 2025/sources/rc4210-25.txt
[25q1]: 2025/sources/gis-table-q1.txt
[25q2]: 2025/sources/gis-table-q2.txt
[25q3]: 2025/sources/gis-table-q3.txt
[25q4]: 2025/sources/gis-table-q4.txt
[26q1]: 2026/sources/gis-table-q1.txt
[26q2]: 2026/sources/gis-table-q2.txt
[26q3]: 2026/sources/gis-table-q3.txt
[26q4]: 2026/sources/gis-table-q4.txt
