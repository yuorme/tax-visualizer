# Nunavut monthly supplement, 2019–2026

Checked December 27, 2026 for [#1063](https://github.com/yuorme/tax-visualizer/issues/1063).

[Senior Citizens Benefits Act](https://www.nunavutlegislation.ca/en/file-download/download/public/176)
s. 3(1) authorizes a benefit “in the prescribed amount”. Section 3(2) ties payment to each month of
federal receipt. [S.Nu. 2019, c. 12](https://www.nunavutlegislation.ca/en/file-download/download/public/2561),
assented to June 6, s. 4 replaces “spouse’s allowance” with “allowance” in both provisions.
[The 2020 Legislation Act](2020/sources/196-nu-legislation-act.txt) s. 142(3), (70) affects regulation
making and agreements in ss. 9 and 7. Neither changes the amount.

[R-006-2015](https://www.nunavutlegislation.ca/en/file-download/download/public/3669), registered
March 27, published March 31, 2015, Part II p. 27, amends s. 1 “by striking out "$175" and by
substituting "$200"” ([extract](2026/sources/1063-nu-gazette.txt)). The [current entry](https://www.nunavutlegislation.ca/en/consolidated-law/amount-benefit-regulations-consolidation)
links the [March 27 consolidation](https://www.nunavutlegislation.ca/en/file-download/download/public/657).
Section 1 says “The amount payable as a benefit under section 3 of the Act is $200 a month.”
I found no subsequent rate amendment in the annual regulation titles from
[2016](https://www.nunavutlegislation.ca/en/regulations-of-nunavut/2016) through
[2026](https://www.nunavutlegislation.ca/en/regulations-of-nunavut/2026) (through R-021-2026),
including [2021](https://www.nunavutlegislation.ca/en/regulations-of-nunavut/2021).
This conclusion concerns the published law. It does not establish why actual payments differ.

The [program](https://www.gov.nu.ca/en/social-supports/senior-citizen-supplementary-benefit-scsb)
and [2023–24 report, p. 31](21-provincial-supplements/sources/territories-phase2-nu-report-2024.txt)
confirm the administrative $300. The [earlier research](196-history/NU.md) documents the increase
reported September 16, 2021. Its first payment date does not change the prescribed rate.
The August 2023 Family Services Grants and Contributions Policy, Schedule A-11, remains behind a
bot check. I found no matching official copy in the Assembly or Government publication searches.
The report is separate evidence.

## Independent calculations

Count each eligible adult's positive GIS or Allowance months once. Multiply by $200.
The territorial amount is reportable but excluded from taxable income. For the zero-income
examples the federal amounts stay fixed, so tax moves opposite to the transfer.

| Full-year recipients | Years | Former model | Corrected | Signed tax change |
| --- | --- | ---: | ---: | ---: |
| One | 2019–20 | $2,400 | $2,400 | $0 |
| One | 2021 | omitted | $2,400 | −$2,400 |
| Two | 2021 | omitted | $4,800 | −$4,800 |
| One | 2022–26 | $3,600 | $2,400 | +$1,200 |
| Two | 2022–26 | $7,200 | $4,800 | +$2,400 |

The [history calculation](220-history/calculate.mjs) uses the independent federal ledger for
each month. For example the 2023 $50,000 cases with a younger partner qualify for nine months,
so $2,700 becomes $1,800. A November 65th birthday gives one December payment, $300 to $200.
For the historical GIS cases add $2,400 per qualifying adult to the unchanged annual federal
benefit. In 2021 the single maximum becomes $11,182.11 + $2,400 = $13,582.11.
For 2025 the single total is −($13,130.82 + $2,400) = −$15,530.82. Both remaining cash and
family net income equal $8,791.14 + $15,530.82 = $24,321.96. In 2026 the Allowance pair gets
$25,182.33 + $4,800 = $29,982.33, leaving $8,999.49 + $29,982.33 = $38,981.82.
The [recent calculation](21-provincial-supplements/calculate.mjs) also covers reporting by recipient.
