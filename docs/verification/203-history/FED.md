# #203 research: federal GIS and the Allowance, 2019–2024

Role: data-collector; class: Data; dispatched model: Codex Sol (`gpt-6.1-sol`); effort: `xhigh`.
Research only, prepared 2026-11-28. Refs #203; implementation also depends on #199's historical OAS data.
No application data, schema, engine, tests or goldens are changed by this note.

## Implementation findings

The **payment-band arithmetic is unchanged throughout 2019–2024**. All four GIS marital categories, the
Allowance pension/GIS portions, separate top-up tapers, and protection of the older pensioner's GIS match
the 2025 program. The important differences are in the income definition and exceptional payments:

| Payment year | Difference from the supported 2025 contract | Implementation consequence |
| --- | --- | --- |
| 2019 | Employment-only $3,500 exemption all year; no earnings exemption for business income. | New income-rule program id required; changing the existing scalar alone is wrong. |
| 2020 | Old exemption January–June; combined employment/business $5,000 plus 50% of next $10,000 from July 1. Separate July pandemic payment. | New program id must select the income rule by payment month; quarterly rates themselves remain data. |
| 2021 | Modern earnings exemption all year. Pandemic benefits still count as income. Separate August OAS payment is expressly excluded from GIS income. | Existing program fits the supported recurring-income inputs. Do not treat pandemic receipts as exempt earnings. |
| 2022 | Modern earnings exemption all year. Pandemic-benefit exclusion starts July 1. Separate GIS replacement grant; OAS age-75 increase also starts July. | Existing program fits ordinary supported inputs; typed pandemic receipts would require a new income-rule path. OAS equivalent remains the 65–74 rate. |
| 2023 | Same supported recurring rules as 2025. | Data only; full YAML block below. Pandemic receipts remain outside the generic-income contract. |
| 2024 | Same supported recurring rules as 2025. | Data only; full YAML block below. Q4 amounts equal 2025 Q1 exactly. |

**Every quarterly maximum and top-up is directly published. No researched value needs `estimated: true`.**
The stats books' historical rate tables explicitly print the top-ups; deriving them from income-band rows
is useful as a cross-check, but is unnecessary as a source. Do not copy the 2025 block's `estimated: true`.

The YAML blocks retain the existing #19 scope: full qualifying resident entitlement, timely application,
stable marital status, and current-year income standing in for both historical income years. They do not
add pandemic receipts, one-time transfers, residence/sponsorship exceptions, or administrative extensions.

## Sources and precise locations

All sources are official ESDC/Service Canada or Justice Canada publications. No secondary source is used.
Page numbers below count PDF sheets from 1, as in the cached text's `--- PDF page N ---` markers.
Each linked cache records its original URL, retrieval date, original-byte SHA-256 and retained pages.
The Publications archive initially returned its notice page. Supplying that notice as the HTTP Referer
allowed the original PDFs to be fetched through `npm run fetch-source` with a temporary header preload;
repository fetch tooling was unchanged.

### Published rates and calculation guides

In each historical rates table, read the calendar year's **Jan., April, July and Oct. rows**. The GIS
single column also covers a pensioner whose spouse receives neither OAS nor an Allowance; the couple column
covers spouse-OAS and spouse-Allowance. Its adjacent **Top-Up** and **Maximum amount** columns give the exact
four keys in `params.quarterly`. The Allowance has its own top-up column, equal to `coupleTopUp`.

| Year | Direct rate source and figure location | Formula source and location |
| --- | --- | --- |
| 2019 | [203-fed-monthly-rates](../2019/sources/203-fed-monthly-rates.txt), stats book Table 26.G, PDF p. 79, 2019 rows. | [203-fed-calculations](../2019/sources/203-fed-calculations.txt), Appendix E.1–E.5, PDF pp. 167–171. |
| 2020 | [203-fed-monthly-rates](../2020/sources/203-fed-monthly-rates.txt), Table 26.G, PDF p. 80, 2020 rows. | [203-fed-calculations](../2020/sources/203-fed-calculations.txt), E.1–E.5, PDF pp. 169–173. |
| 2021 | [203-fed-monthly-rates](../2021/sources/203-fed-monthly-rates.txt), Table 26.G, PDF p. 81, 2021 rows. | [203-fed-calculations](../2021/sources/203-fed-calculations.txt), E.1–E.5, PDF pp. 166–170. |
| 2022 | [203-fed-monthly-rates](../2022/sources/203-fed-monthly-rates.txt), Table 26.G p. 83 (Jan./April), Table 26.H p. 84 (July/Oct.). | [203-fed-calculations](../2022/sources/203-fed-calculations.txt), E.1–E.5, PDF pp. 153–157. |
| 2023 | [203-fed-monthly-rates](../2023/sources/203-fed-monthly-rates.txt), Table 26.H, PDF p. 87, 2023 rows. | [203-fed-calculations](../2023/sources/203-fed-calculations.txt), E.1–E.5, PDF pp. 156–160. |
| 2024 | [203-fed-monthly-rates](../2024/sources/203-fed-monthly-rates.txt), Table 17.H, PDF p. 76, 2024 rows. | [203-fed-calculations](../2024/sources/203-fed-calculations.txt), E.1–E.5, PDF pp. 150–154. |

For example, 2019 Table 26.G's January row explicitly lists single top-up **139.14**, single maximum
**898.32**, couple top-up **39.43**, couple maximum **540.77**, and Allowance maximum **1,142.22**.
The 2024 October row explicitly lists **168.36**, **1,086.88**, **47.70**, **654.23**, and **1,381.90**.
These are transcriptions, not indexed estimates.

The quarterly SG3-3 tables independently verify payments throughout the income range. The next table links
every quarter and locates the zero-income rows in Tables 1–4. Table 1 supplies `singleMaximum`; Table 2
supplies `coupleMaximum` per pensioner; Table 3 confirms spouse-neither treatment; Table 4 supplies the
Allowance maximum and protected GIS. The OAS amount is in Table 1's heading.

| Quarter (effective period) | Cached quarterly publication | Table 1 / 2 / 3 / 4 first-row PDF pages |
| --- | --- | --- |
| 2019 Q1: Jan. 1–Mar. 31 | [203-fed-gis-q1](../2019/sources/203-fed-gis-q1.txt) | 3 / 13 / 20 / 31 |
| 2019 Q2: Apr. 1–June 30 | [203-fed-gis-q2](../2019/sources/203-fed-gis-q2.txt) | 3 / 13 / 20 / 31 |
| 2019 Q3: July 1–Sept. 30 | [203-fed-gis-q3](../2019/sources/203-fed-gis-q3.txt) | 3 / 13 / 20 / 31 |
| 2019 Q4: Oct. 1–Dec. 31 | [203-fed-gis-q4](../2019/sources/203-fed-gis-q4.txt) | 3 / 14 / 21 / 33 |
| 2020 Q1: Jan. 1–Mar. 31 | [203-fed-gis-q1](../2020/sources/203-fed-gis-q1.txt) | 3 / 14 / 21 / 33 |
| 2020 Q2: Apr. 1–June 30 | [203-fed-gis-q2](../2020/sources/203-fed-gis-q2.txt) | 3 / 14 / 21 / 33 |
| 2020 Q3: July 1–Sept. 30 | [203-fed-gis-q3](../2020/sources/203-fed-gis-q3.txt) | 3 / 14 / 21 / 33 |
| 2020 Q4: Oct. 1–Dec. 31 | [203-fed-gis-q4](../2020/sources/203-fed-gis-q4.txt) | 3 / 14 / 21 / 33 |
| 2021 Q1: Jan. 1–Mar. 31 | [203-fed-gis-q1](../2021/sources/203-fed-gis-q1.txt) | 3 / 14 / 21 / 33 |
| 2021 Q2: Apr. 1–June 30 | [203-fed-gis-q2](../2021/sources/203-fed-gis-q2.txt) | 3 / 14 / 22 / 34 |
| 2021 Q3: July 1–Sept. 30 | [203-fed-gis-q3](../2021/sources/203-fed-gis-q3.txt) | 3 / 14 / 22 / 34 |
| 2021 Q4: Oct. 1–Dec. 31 | [203-fed-gis-q4](../2021/sources/203-fed-gis-q4.txt) | 3 / 14 / 22 / 34 |
| 2022 Q1: Jan. 1–Mar. 31 | [203-fed-gis-q1](../2022/sources/203-fed-gis-q1.txt) | 3 / 14 / 22 / 34 |
| 2022 Q2: Apr. 1–June 30 | [203-fed-gis-q2](../2022/sources/203-fed-gis-q2.txt) | 3 / 14 / 22 / 34 |
| 2022 Q3: July 1–Sept. 30 | [203-fed-gis-q3](../2022/sources/203-fed-gis-q3.txt) | 3 / 25 / 39 / 61 |
| 2022 Q4: Oct. 1–Dec. 31 | [203-fed-gis-q4](../2022/sources/203-fed-gis-q4.txt) | 3 / 26 / 40 / 63 |
| 2023 Q1: Jan. 1–Mar. 31 | [203-fed-gis-q1](../2023/sources/203-fed-gis-q1.txt) | 3 / 26 / 40 / 63 |
| 2023 Q2: Apr. 1–June 30 | [203-fed-gis-q2](../2023/sources/203-fed-gis-q2.txt) | 3 / 26 / 40 / 63 |
| 2023 Q3: July 1–Sept. 30 | [203-fed-gis-q3](../2023/sources/203-fed-gis-q3.txt) | 3 / 26 / 40 / 63 |
| 2023 Q4: Oct. 1–Dec. 31 | [203-fed-gis-q4](../2023/sources/203-fed-gis-q4.txt) | 3 / 24 / 37 / 58 |
| 2024 Q1: Jan. 1–Mar. 31 | [203-fed-gis-q1](../2024/sources/203-fed-gis-q1.txt) | 3 / 24 / 37 / 58 |
| 2024 Q2: Apr. 1–June 30 | [203-fed-gis-q2](../2024/sources/203-fed-gis-q2.txt) | 3 / 24 / 37 / 58 |
| 2024 Q3: July 1–Sept. 30 | [203-fed-gis-q3](../2024/sources/203-fed-gis-q3.txt) | 3 / 24 / 38 / 60 |
| 2024 Q4: Oct. 1–Dec. 31 | [203-fed-gis-q4](../2024/sources/203-fed-gis-q4.txt) | 3 / 25 / 39 / 61 |

The 2019 Q1 extract retains the complete 49-page booklet; other extracts retain the cover and Tables 1–4,
stopping before Table 5 (Allowance for the Survivor, outside this task). From July 2022, the extra combined
OAS/GIS age-75 column does not change the GIS-only column. The 2024 Q4 booklet uses French-style numeric
separators in its tables (`1 086,88` = 1,086.88); its headings and figures remain bilingual.

### Legislation and income/claimant sources

- **L19**: [203-fed-oas-act-before-20190621](../2019/sources/203-fed-oas-act-before-20190621.txt),
  OAS Act version 2017-11-27–2019-06-20. Section 2, definition of income, contains the employment-only
  $3,500 exemption and separate CPP/QPP/EI deductions. Sections 10, 12, 12.1, 19, 22, 22.1 and 23 supply
  the stable benefit-period, payment-band, age and commencement rules.
- **L20**: [203-fed-oas-act-20190621](../2020/sources/203-fed-oas-act-20190621.txt),
  version 2019-06-21–2021-06-28. Section 2(a)(i)(B) limits the old exemption to payments before July 2020;
  section 2(b.1)(i)–(ii) applies the new exemption to payments after June 2020. This is operative legislation,
  not the Budget 2019 proposal. The amendment being enacted in 2019 does not make it apply to 2019 payments.
- **L21**: [203-fed-oas-act-20210629](../2021/sources/203-fed-oas-act-20210629.txt),
  version 2021-06-29–2022-03-02. Section 2(c)(i.1) excludes the special 2021 seniors payment. Section 22(1),
  definition of pension equivalent, excludes the age-75 increase under section 7(5).
- **L22**: [203-fed-oas-act-20220623](../2022/sources/203-fed-oas-act-20220623.txt),
  version 2022-06-23–2025-09-30. Section 2(c.1) excludes the listed pandemic benefits for payments after
  June 2022. All other cited recurring formulas continue unchanged through 2024.
- [ISP3008A](../2024/sources/203-fed-allowance-information.txt), PDF p. 1, **When to apply**:
  earliest Allowance payment is the month after the 60th birthday. The retrieved form is dated 2025-06-16;
  this corroborates the unchanged historical Act, rather than serving as a contemporaneous 2024 publication.
- Existing [ISP3026](../2025/sources/gis-income-statement.txt), income blocks 1–9, is the modern income
  worksheet used by #19. Use the historical Acts above for the earlier exemption; do not apply this modern
  worksheet's combined exemption retroactively.

## Parameter ledger: every key read by the 2025 program

The stable values in this table apply from **2019-01-01 through 2024-12-31**, unless a narrower payment
period is stated. This is the effective coverage being researched, not a claim that these rules began in 2019.
L19 already contains the stable formulas before the start of this task; L20/L21/L22 confirm their continuity.
All values below are published constants or exact unit conversions of published statutory formulas.

| Exact key under `gisAllowance.params` | Value and effective payment period | Source section / figure location |
| --- | --- | --- |
| `allowanceMinimumAge` | `60`, all six years. | L19/L22 s.19(1)(b), age condition. |
| `allowanceEndAge` | `65`, all six years; payment continues through the birthday month. | L19/L22 s.19(1)(b), s.19(5), cessation at expiration of the month. |
| `effectiveMonthOffset` | `1`, all six years, retaining #19's month-after-birthday contract. | L19/L22 s.23(1)–(2); ISP3008A p.1, When to apply; timing-source discrepancy below. |
| `earningsExemption` | `3500` employment only for 2019 and 2020 January–June; `5000` combined employment/business for 2020 July–December and 2021–2024. | L19 s.2 income (a)(i)(B); L20/L22 s.2 income (a)(i)(B), (b.1)(i). A scalar does not encode the old income base. |
| `partialExemptionRange` | No partial exemption before July 2020; `10000` of combined earnings from 2020-07-01. | L20/L22 s.2 income (b.1)(ii): half the excess over $5,000, capped at a further $5,000 exemption, hence a $10,000 range. |
| `partialExemptionRate` | No partial exemption before July 2020; `0.5` from 2020-07-01. | L20/L22 s.2 income (b.1)(ii), one-half. |
| `excessDividendCreditMultiplier` | `3`, all six years. | L19/L22 s.2 income (d), three times the unused federal DTC excess over the specified pre-DTC federal tax. |
| `singleIncomeStep` | `24` annual dollars, all six years. | L19/L22 s.12(1)/(2), $1 reduction per full $2 monthly base income; s.12(6)(a), annual income / 12. E.1 gives $24 directly. |
| `coupleIncomeStep` | `48` annual dollars, all six years. | L19/L22 s.12(6)(c)(ii), combined income / 24, then $1 per full $2; E.2–E.5. |
| `singleTopUpThreshold` | `2000` annual dollars, all six years. | L19/L22 s.12.1(1), C(a); E.1, additional amount. |
| `coupleTopUpThreshold` | `4000` annual dollars, all six years; also spouse-neither's single-rate top-up. | L19/L22 s.12.1(1), C(b), s.12.1(2), C; s.22.1(1)–(2); E.2–E.5. |
| `singleTopUpStep` | `48` annual dollars, all six years. | L19/L22 s.12.1(1), C(a): annual excess / 12, rounded down to $4, divided by 4; E.1. |
| `coupleTopUpStep` | `96` combined annual dollars, all six years. | L19/L22 s.12.1(1), C(b), s.12.1(2), C: annual excess / 24, $4 monthly steps; E.2–E.5. |
| `monthlyReduction` | `1` dollar, all six years. | L19/L22 s.12(1)/(2), and the top-up formulas s.12.1/22.1; E.1–E.5. |
| `pensionRounding` | `4` monthly dollars, all six years. | L19/L22 s.12(6)(b), B(ii), pension rounded up to a multiple of four; E.3. |
| `allowancePensionRounding` | `3` monthly dollars, all six years. | L19/L22 s.22(1), rounded pension equivalent; E.4/E.5, OAS / 3 rounded up. |
| `allowanceReduction` | `3` monthly dollars per $48 annual-income step, all six years. | L19/L22 s.22(3)(b), `3/4 E`, E rounded down to $4 monthly; E.5. |
| `quarterly[].singleMaximum` | All 24 published monthly values in the ledger below, including top-up. | Annual rate tables' single Maximum amount column; each quarter's Table 1 zero-income row. |
| `quarterly[].coupleMaximum` | All 24 published monthly values below, per pensioner, including top-up. | Annual rate tables' couple Maximum amount column; each quarter's Table 2 zero-income row. |
| `quarterly[].singleTopUp` | All 24 published monthly values below. | Annual rate tables' adjacent single Top-Up column; not derived or estimated. |
| `quarterly[].coupleTopUp` | All 24 published monthly values below; also the Allowance top-up. | Annual rate tables' couple and Allowance Top-Up columns; not derived or estimated. |

The outer `program` remains `gis-allowance-income-bands` for the 2021–2024 supported recurring paths.
It cannot truthfully describe the 2019/early-2020 earnings calculation. `estimated: false` below records direct
publication of all parameters; the annual income proxy is an input limitation, not an estimated rate.

### Quarterly parameter values and OAS dependency

Each row takes effect on the stated date and continues through the day before the following quarter.
The final row ends 2024-12-31. Amounts are **monthly dollars**, not annualized December rates.
The historical rate source and exact year/month row above apply to every number in that quarter's row.
`OAS equivalent` and `Allowance max` are dependency/check columns, not additional GIS schema fields.

| Effective from | `singleMaximum` | `coupleMaximum` | `singleTopUp` | `coupleTopUp` | OAS equivalent | Allowance max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019-01-01 | 898.32 | 540.77 | 139.14 | 39.43 | 601.45 | 1,142.22 |
| 2019-04-01 | 898.32 | 540.77 | 139.14 | 39.43 | 601.45 | 1,142.22 |
| 2019-07-01 | 907.30 | 546.17 | 140.53 | 39.82 | 607.46 | 1,153.63 |
| 2019-10-01 | 916.38 | 551.63 | 141.94 | 40.22 | 613.53 | 1,165.16 |
| 2020-01-01 | 916.38 | 551.63 | 141.94 | 40.22 | 613.53 | 1,165.16 |
| 2020-04-01 | 916.38 | 551.63 | 141.94 | 40.22 | 613.53 | 1,165.16 |
| 2020-07-01 | 916.38 | 551.63 | 141.94 | 40.22 | 613.53 | 1,165.16 |
| 2020-10-01 | 917.29 | 552.18 | 142.08 | 40.26 | 614.14 | 1,166.32 |
| 2021-01-01 | 919.12 | 553.28 | 142.36 | 40.34 | 615.37 | 1,168.65 |
| 2021-04-01 | 923.71 | 556.04 | 143.07 | 40.54 | 618.45 | 1,174.49 |
| 2021-07-01 | 935.72 | 563.27 | 144.93 | 41.07 | 626.49 | 1,189.76 |
| 2021-10-01 | 948.82 | 571.15 | 146.96 | 41.64 | 635.26 | 1,206.41 |
| 2022-01-01 | 959.26 | 577.43 | 148.58 | 42.10 | 642.25 | 1,219.68 |
| 2022-04-01 | 968.86 | 583.20 | 150.07 | 42.52 | 648.67 | 1,231.87 |
| 2022-07-01 | 995.99 | 599.53 | 154.27 | 43.71 | 666.83 | 1,266.36 |
| 2022-10-01 | 1,023.88 | 616.31 | 158.59 | 44.93 | 685.50 | 1,301.81 |
| 2023-01-01 | 1,026.96 | 618.15 | 159.07 | 45.06 | 687.56 | 1,305.71 |
| 2023-04-01 | 1,032.10 | 621.25 | 159.87 | 45.29 | 691.00 | 1,312.25 |
| 2023-07-01 | 1,043.45 | 628.09 | 161.63 | 45.79 | 698.60 | 1,326.69 |
| 2023-10-01 | 1,057.01 | 636.26 | 163.73 | 46.39 | 707.68 | 1,343.94 |
| 2024-01-01 | 1,065.47 | 641.35 | 165.04 | 46.76 | 713.34 | 1,354.69 |
| 2024-04-01 | 1,065.47 | 641.35 | 165.04 | 46.76 | 713.34 | 1,354.69 |
| 2024-07-01 | 1,072.93 | 645.84 | 166.20 | 47.09 | 718.33 | 1,364.17 |
| 2024-10-01 | 1,086.88 | 654.23 | 168.36 | 47.70 | 727.67 | 1,381.90 |

The Allowance maximum is exactly `OAS equivalent + coupleMaximum`, including the couple top-up once.
The implementing coder must supply #199's same-quarter full OAS 65–74 value in
`publicPensions.params.quarterlyMonthly[quarter][0]`; GIS reads that value directly. Before July 2022,
there is no age-75 OAS increase. From July 2022, the higher actual OAS paid at 75 still does not increase
the GIS maximum, spouse-neither offset, or Allowance pension equivalent (L21/L22 s.22(1)).

## Income rules and boundaries the implementation must preserve

### Benefit year and current-income proxy

L19/L22 s.2, payment period, and s.10, base calendar year, define July–June benefit years. Quarterly price
adjustments occur January 1, April 1, July 1 and October 1; the July income reassessment is a separate boundary.

| Calendar payment year | January–June uses income from | July–December uses income from |
| --- | ---: | ---: |
| 2019 | 2017 | 2018 |
| 2020 | 2018 | 2019 |
| 2021 | 2019 | 2020 |
| 2022 | 2020 | 2021 |
| 2023 | 2021 | 2022 |
| 2024 | 2022 | 2023 |

The #19 contract substitutes the selected calendar year's entered income, payroll, ordinary deductions,
childcare claim and pre-supplement federal tax for both base years. Keep that limitation explicit when
extending coverage. In 2020, the **same proxy receipts must be processed twice under different income rules**,
once for January–June and once for July–December. Do not blend the exemptions or use the tax-return year as
the switch: the legislation selects by benefit payment month, even for earnings earned in an earlier base year.

### 2019 and January–June 2020: employment-only exemption

L19 s.2 income (a)(i)(B), and L20's explicit end date, give a deduction of the lesser of $3,500 and income
from office/employment. Employee CPP/QPP and EI remain separate deductions under (a)(ii)–(iii).
Business CPP/QPP contributions remain deductible under (b); **business earnings themselves receive no $3,500
earnings exemption**. There is no partial exemption. Each adult has their own employment exemption.

The old deduction is measured against office/employment income, not combined earnings after payroll. Thus
even setting `earningsExemption: 3500`, `partialExemptionRange: 0` and `partialExemptionRate: 0` would apply
the exemption to the wrong income base in the current implementation. Preserve the statutory separate
deductions rather than introducing an intermediate zero floor that discards them.

Use a new income-rule program id for this shape. One reasonable implementation is a new historical program
with dated income-rule entries, using the existing payment-band helper. A proposed name is
`gis-allowance-historical-income-bands`; this name is **not an existing schema/program id**. The implementing
coder chooses the interface and adds independent employment-only, business-only and mixed-income cases.

### From July 2020: combined earnings exemption

L20 s.2 income (b.1) defines combined employment and positive self-employment earnings after their permitted
CPP/QPP/EI deductions. Deduct the first $5,000 and half the next $10,000, maximum total exemption $10,000,
separately per adult. The ordinary business-loss and self-employed-EI exclusions in #19 remain applicable.
CPP/QPP retirement benefits and private pensions are ordinary tested income, not eligible earnings.

Independent income example: a 62-year-old outside Quebec earns $10,000 business profit in 2020, with no
employment income, EI or other deductions. The year's published CPP self-employed rate is 10.50%, with a
$3,500 basic exemption ([existing 2020 report](../2020/sources/federal-pension-components.txt), contribution
table). CPP is `(10000 − 3500) × .105 = 682.50`, leaving 9,317.50. For January–June the GIS/Allowance
test includes **9,317.50**. For July–December it includes
`9317.50 − 5000 − .5 × (9317.50 − 5000) = 2158.75`.
The difference is a rule change even though the Q2 and Q3 payment maxima happen to be identical.

The 2020 new program must pass the appropriate tested income to each month's payment calculation. The
current program computes one tested income before its monthly loop; annual scalar changes and a different
`quarterly` array alone cannot implement this. The same new historical program can handle 2019 with its old
income profile throughout the year and 2020 with a July boundary, without a year check inside a formula.

### Other income and deductions

Across all six years, L19/L20/L21/L22 s.2 starts from Income Tax Act income, then modifies it for GIS.
OAS, GIS, Allowance and similar provincial payments are excluded. The modern supported receipt types
(CPP/QPP, private retirement receipts, taxable investment income and ordinary other income) remain tested;
ordinary supported tax deductions remain deductions. The excess federal dividend-credit adjustment is
three times the specified excess in every version of s.2(d). Do not replace grossed-up Canadian dividends
with cash dividends as a shortcut. Use each base/proxy year's tax and payroll parameters, not 2025's rates.

The existing #19 proxy childcare and federal tax calculations are modelling choices, not an additional
GIS election introduced in 2025. No new age, claimant, couple-category or opt-in rule for the supported
full-resident cases was found within 2019–2024. The `gis` and `allowance` flags model an application choice;
they are not names of statutory elections. Do not infer opt-in from age alone.

### July 2016 single top-up already applies throughout this task

L19/L22 s.12.1(2.1) expressly adds **$78.92 per month** in the July 1, 2016 quarter to the single-rate
top-up, including the pensioner with a spouse receiving neither OAS nor Allowance. It does not add that
increase to the ordinary couple top-up. Subsequent quarters index the resulting amount under s.12.1(3),
with no decrease under (4)–(5). The same statute had introduced top-ups after June 2011.

Every 2019–2024 rate above already incorporates the 2016 enhancement and later indexation. **Do not add
$78.92 or $947 again**, and do not substitute the couple top-up for a spouse-neither pensioner. There is no
2016 boundary inside this back-fill and no new program id needed for this enhancement.

### Pandemic benefits, exceptional payments and claimant exceptions

| Effective date / period | Exact difference and official evidence | Data or new behavior? |
| --- | --- | --- |
| Week of July 6, 2020 | [ESDC announcement](../2020/sources/203-fed-one-time-payment.txt), opening paragraphs and Quick facts: one-time tax-free $300 for eligible OAS pensioners, an additional $200 for GIS, or $500 for Allowance recipients. It also documents temporarily extending GIS/Allowance when 2019 income information was missing. | Separate transfer/administrative behavior, not a quarterly maximum. Current opt-ins and proxy income cannot determine every historical eligibility fact. Decide explicitly whether this cash transfer is outside #203; implementing it needs a separate program/path and historical facts. |
| 2021 payment year and 2022 January–June | L21 s.2 has no pandemic-benefit exclusion; the [ESDC GIS grant section](../2022/sources/203-fed-gis-pandemic-grant.txt), Purpose and objectives, confirms pandemic income in 2020 reduced payments during July 2021–June 2022. | These are tested benefits, not employment/business earnings. Generic `oth` must not receive an earnings exemption. |
| 2021 special seniors payment | L21 s.2(c)(i.1) expressly excludes the payment authorized by Budget Implementation Act 2021 s.275, even if included in tax-return income. | Keep distinct from recurring OAS and ordinary `oth`. Receipt/eligibility belongs with #199 or a separate transfer program; no new recurring GIS-band arithmetic. |
| 2022-07-01 onward | L22 s.2(c.1)(i)–(iv) excludes payments under the CERB Act, EI Act Part VIII.4, Canada Recovery Benefits Act, and Canada Worker Lockdown Benefit Act. The Recovery Benefits Act covers CRB, CRCB and CRSB. This does not exempt all ordinary EI. | The generic `oth` input cannot distinguish these payments. If typed pandemic receipts enter scope, add explicit income-rule behavior (and a new program id for the change), with a July 2022 boundary and a separate input. Ordinary-income-only YAML below does not claim that coverage. |
| March/April 2022 | [ESDC GIS grant section](../2022/sources/203-fed-gis-pandemic-grant.txt), Start date and Purpose/results: a separate replacement grant compensated pandemic-related GIS/Allowance losses; urgent payments started March, remaining automatic payments in April; program ended March 31, 2023. | Needs previous awards/pandemic receipts; cannot be inferred from the one-income-year model or added to every recipient's quarterly maximum. Separate program/path if included. |
| 2022-07-01 onward | L21/L22 s.22(1), pension equivalent, excludes the s.7(5) age-75 OAS increase; the 2022 rates table's footnote dates that increase. | OAS's actual age-specific receipt changes; GIS/Allowance still uses the ordinary 65–74 pension equivalent. Data from #199 supplies it. |
| Before 2025-10-01, including all 2019–2024 | L19/L22 s.19(6)(d) and s.11(7)(e) limit the sponsorship restriction to a specially qualified individual. ISP3008A pp.2–3 distinguishes the broader October 2025 restriction from the earlier rules. | #19 already excludes sponsorship/residence cases. Retain that limit; do not describe the 2025 blanket sponsorship bar as a historical rule. Modelling these cases needs additional facts and a distinct eligibility rule. |

For the 2020 transfer, ESDC's [beneficiary statistics](../2020/sources/203-fed-one-time-eligibility.txt),
opening description, fixes eligibility at **June 2020**, rather than at the July payment date. It records
the initial payments in the week of July 6 and a September 30 wave for retroactively eligible recipients.

For the 2022 grant, the [ESDC question-period note](../2022/sources/203-fed-gis-pandemic-grant-criteria.txt),
Background, lists all four eligibility conditions: a pandemic benefit received in 2020; GIS/Allowance in
June 2021; reduction/loss in July 2021; and eligibility for GIS/Allowance in March 2022. Its calculation is
the monthly reduction multiplied by 12, with an example of a $200 monthly reduction producing $2,400.
The same section dates the prospective pandemic-income exclusion's Royal Assent to March 3, 2022 and
its payment effect to July 2022. Neither extraordinary transfer belongs in the recurring maxima.

## Ready-to-paste YAML for the existing supported program

These are complete `gisAllowance` blocks for **2021–2024** in 2025's exact key structure. The numbers are
direct transcriptions of the rate ledger. Copy the official URLs from each year's linked source index into
the implementing data file's existing `sources` list as well; the verification note does not replace that list.
The pandemic and one-time-payment scope limits above still apply.

### 2021

```yaml
gisAllowance:
  program: gis-allowance-income-bands
  estimated: false
  params:
    allowanceMinimumAge: 60
    allowanceEndAge: 65
    effectiveMonthOffset: 1
    earningsExemption: 5000
    partialExemptionRange: 10000
    partialExemptionRate: 0.5
    excessDividendCreditMultiplier: 3
    singleIncomeStep: 24
    coupleIncomeStep: 48
    singleTopUpThreshold: 2000
    coupleTopUpThreshold: 4000
    singleTopUpStep: 48
    coupleTopUpStep: 96
    monthlyReduction: 1
    pensionRounding: 4
    allowancePensionRounding: 3
    allowanceReduction: 3
    quarterly:
      - {singleMaximum: 919.12, coupleMaximum: 553.28, singleTopUp: 142.36, coupleTopUp: 40.34}
      - {singleMaximum: 923.71, coupleMaximum: 556.04, singleTopUp: 143.07, coupleTopUp: 40.54}
      - {singleMaximum: 935.72, coupleMaximum: 563.27, singleTopUp: 144.93, coupleTopUp: 41.07}
      - {singleMaximum: 948.82, coupleMaximum: 571.15, singleTopUp: 146.96, coupleTopUp: 41.64}
```

### 2022

```yaml
gisAllowance:
  program: gis-allowance-income-bands
  estimated: false
  params:
    allowanceMinimumAge: 60
    allowanceEndAge: 65
    effectiveMonthOffset: 1
    earningsExemption: 5000
    partialExemptionRange: 10000
    partialExemptionRate: 0.5
    excessDividendCreditMultiplier: 3
    singleIncomeStep: 24
    coupleIncomeStep: 48
    singleTopUpThreshold: 2000
    coupleTopUpThreshold: 4000
    singleTopUpStep: 48
    coupleTopUpStep: 96
    monthlyReduction: 1
    pensionRounding: 4
    allowancePensionRounding: 3
    allowanceReduction: 3
    quarterly:
      - {singleMaximum: 959.26, coupleMaximum: 577.43, singleTopUp: 148.58, coupleTopUp: 42.10}
      - {singleMaximum: 968.86, coupleMaximum: 583.20, singleTopUp: 150.07, coupleTopUp: 42.52}
      - {singleMaximum: 995.99, coupleMaximum: 599.53, singleTopUp: 154.27, coupleTopUp: 43.71}
      - {singleMaximum: 1023.88, coupleMaximum: 616.31, singleTopUp: 158.59, coupleTopUp: 44.93}
```

### 2023

```yaml
gisAllowance:
  program: gis-allowance-income-bands
  estimated: false
  params:
    allowanceMinimumAge: 60
    allowanceEndAge: 65
    effectiveMonthOffset: 1
    earningsExemption: 5000
    partialExemptionRange: 10000
    partialExemptionRate: 0.5
    excessDividendCreditMultiplier: 3
    singleIncomeStep: 24
    coupleIncomeStep: 48
    singleTopUpThreshold: 2000
    coupleTopUpThreshold: 4000
    singleTopUpStep: 48
    coupleTopUpStep: 96
    monthlyReduction: 1
    pensionRounding: 4
    allowancePensionRounding: 3
    allowanceReduction: 3
    quarterly:
      - {singleMaximum: 1026.96, coupleMaximum: 618.15, singleTopUp: 159.07, coupleTopUp: 45.06}
      - {singleMaximum: 1032.10, coupleMaximum: 621.25, singleTopUp: 159.87, coupleTopUp: 45.29}
      - {singleMaximum: 1043.45, coupleMaximum: 628.09, singleTopUp: 161.63, coupleTopUp: 45.79}
      - {singleMaximum: 1057.01, coupleMaximum: 636.26, singleTopUp: 163.73, coupleTopUp: 46.39}
```

### 2024

```yaml
gisAllowance:
  program: gis-allowance-income-bands
  estimated: false
  params:
    allowanceMinimumAge: 60
    allowanceEndAge: 65
    effectiveMonthOffset: 1
    earningsExemption: 5000
    partialExemptionRange: 10000
    partialExemptionRate: 0.5
    excessDividendCreditMultiplier: 3
    singleIncomeStep: 24
    coupleIncomeStep: 48
    singleTopUpThreshold: 2000
    coupleTopUpThreshold: 4000
    singleTopUpStep: 48
    coupleTopUpStep: 96
    monthlyReduction: 1
    pensionRounding: 4
    allowancePensionRounding: 3
    allowanceReduction: 3
    quarterly:
      - {singleMaximum: 1065.47, coupleMaximum: 641.35, singleTopUp: 165.04, coupleTopUp: 46.76}
      - {singleMaximum: 1065.47, coupleMaximum: 641.35, singleTopUp: 165.04, coupleTopUp: 46.76}
      - {singleMaximum: 1072.93, coupleMaximum: 645.84, singleTopUp: 166.20, coupleTopUp: 47.09}
      - {singleMaximum: 1086.88, coupleMaximum: 654.23, singleTopUp: 168.36, coupleTopUp: 47.70}
```

### 2019 and 2020 rate fragments for the new program

The following fragments preserve the existing `params.quarterly` key structure. They are **not complete
program declarations**: pair them with the historical income rules described above, rather than attaching
them to `gis-allowance-income-bands`. All other stable scalar parameters are in the parameter ledger.

**2019, rate values only:**

```yaml
params:
  quarterly:
    - {singleMaximum: 898.32, coupleMaximum: 540.77, singleTopUp: 139.14, coupleTopUp: 39.43}
    - {singleMaximum: 898.32, coupleMaximum: 540.77, singleTopUp: 139.14, coupleTopUp: 39.43}
    - {singleMaximum: 907.30, coupleMaximum: 546.17, singleTopUp: 140.53, coupleTopUp: 39.82}
    - {singleMaximum: 916.38, coupleMaximum: 551.63, singleTopUp: 141.94, coupleTopUp: 40.22}
```

**2020, rate values only:**

```yaml
params:
  quarterly:
    - {singleMaximum: 916.38, coupleMaximum: 551.63, singleTopUp: 141.94, coupleTopUp: 40.22}
    - {singleMaximum: 916.38, coupleMaximum: 551.63, singleTopUp: 141.94, coupleTopUp: 40.22}
    - {singleMaximum: 916.38, coupleMaximum: 551.63, singleTopUp: 141.94, coupleTopUp: 40.22}
    - {singleMaximum: 917.29, coupleMaximum: 552.18, singleTopUp: 142.08, coupleTopUp: 40.26}
```

## Continuity and independent arithmetic checks

2024 Q4 Table 17.H and the October–December Tables 1/2/4 give the same amounts as the existing
[2025 Q1 table](../2025/sources/gis-table-q1.txt):

| Component | 2024 Q4 | 2025 Q1 | Difference |
| --- | ---: | ---: | ---: |
| `singleMaximum` | 1,086.88 | 1,086.88 | 0.00 |
| `coupleMaximum` | 654.23 | 654.23 | 0.00 |
| `singleTopUp` | 168.36 | 168.36 | 0.00 |
| `coupleTopUp` | 47.70 | 47.70 | 0.00 |
| OAS 65–74 equivalent | 727.67 | 727.67 | 0.00 |
| Allowance maximum | 1,381.90 | 1,381.90 | 0.00 |

The stable scalar parameters and modern earnings exemption also match the 2025 data. The 2024 stats book's
October **indexation-rate column prints 2.8**, despite the published amounts increasing by about 1.3% from
July. Use the published dollar amounts, corroborated by the quarterly tables; do not derive these values
by applying that percentage. The discrepancy does not create an estimate in this note.

An independent integer-cent calculation, with no engine imports or engine output, checked the start and end
of every numeric income band in Tables 1–4 for all 24 historical quarters, then all four 2025 quarters as a
continuity check. It agreed with every parsed published GIS and Allowance amount. The checks use the
published maxima and subtract their separately published top-ups, then apply the statutory floors:

- Single: base less `floor(I/24)`; top-up less `floor(max(0,I−2000)/48)`.
- Spouse-OAS: couple base less `floor(I/48)`; top-up less `floor(max(0,I−4000)/96)` per adult.
- Spouse-neither: single base less `floor(max(0,I−N)/48)`, with `N = 48 × ceil(OAS/4)`;
  single top-up less `floor(max(0,I−4000)/96)`.
- Spouse-Allowance: `A = 48 × ceil(OAS/3)`; pension portion `max(0,OAS−3×floor(I/48))`;
  couple GIS base less `floor(max(0,I−A)/48)` plus the couple top-up. Older GIS is increased where needed
  so older GIS plus Allowance is at least the spouse-neither entitlement (L19/L22 s.22(5)–(6)).

Clamp each benefit component at zero. Income `I` is the applicable annual individual/combined test after
deductions; quarterly amounts and reductions are monthly. Checking both endpoints catches the split bands
where the single top-up and base reductions occur on different income boundaries. This verifies the payment
formula shape, not the current engine's unimplemented historical earnings rules.

For a compact independently reproducible check, the published payments at tested income 12,000 recover the
same top-ups: `singleTopUp = singleMaximum − (Table1(12000) + 500)` and
`coupleTopUp = coupleMaximum − (Table2(12000) + 250)`. The relevant tables have exhausted their top-ups by
that income in every researched quarter. Two samples:

- 2019 Q1 Table 1 p.10 pays 259.18 and Table 2 p.16 pays 251.34:
  `898.32 − (259.18 + 500) = 139.14`; `540.77 − (251.34 + 250) = 39.43`.
- 2024 Q4 Table 1 p.16 pays 418.52 and Table 2 p.31 pays 356.53:
  `1086.88 − (418.52 + 500) = 168.36`; `654.23 − (356.53 + 250) = 47.70`.

These match the direct annual rate-table top-ups. They are verification calculations, not estimated inputs.

## Open questions and implementation hand-off

1. Decide whether #203 includes the 2020 one-time transfer and the 2022 replacement grant, or expressly
   documents them as excluded. Their existence and timing are sourced; the current inputs do not contain
   the historical awards/receipt facts needed to reproduce them. Do not silently fold them into monthly rates.
2. Resolve the commencement wording discrepancy before broadening birthday claims. ISP3008A p.1 says
   month after 60; the already cached [Service Canada page](../2025/sources/gis-allowance-timing.txt),
   opening paragraph, says the month one turns 60. The 2019–2024 legislation has no intervening age/timing
   change for the supported case. The blocks retain the explicitly requested 2025 contract (`offset: 1`),
   corroborated by the application information sheet; no historical-only correction is asserted here.
3. Keep pandemic receipts and sponsorship/residence exceptions outside the advertised supported inputs
   unless they receive dedicated fields and rule paths. A 2021–2024 ordinary-income block is not proof of
   complete historical eligibility or pandemic-case coverage.

No recurring parameter remains unsourced, and none is estimated. Implementation still needs the new
2019/2020 income rule, #199's OAS data, independently verified golden cases and targeted tests, and coverage
documentation required by #203. In particular, preserve separate cases at the July 2020 boundary, ordinary
earnings exemption boundaries, Allowance birthdays, top-up exhaustion, and protected-GIS transitions.
