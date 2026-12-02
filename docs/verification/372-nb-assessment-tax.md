# Issue 372 — Moncton owner-occupied property tax, 2019–2024

Verified December 1, 2026 by Codex Sol (`gpt-6.2-sol`), effort `xhigh`. The City of Moncton's budget history matches all
six municipal rates in the data. The 2019 source label named 2022, so the citation now names the year it supports.
The model uses the City's standard residential rate. The City's 2024 budget distinguishes that rate from the separate
rate for the former Moncton Local Service District, which joined the City in 2023. [Budget history][moncton] ·
[2024 budget announcement][moncton-2024]

The Real Property Tax Act adds the cost-of-assessment tax under s. 5(2.01). Section 5(2.02) sets it at $0.0194 per
$100 from 2011 onward, covering every year here. The Residential Property Tax Relief Act s. 2.1(1) establishes the
credit for qualifying principal residences. Regulation 84-191 s. 6 ties its amount to the reduction under the Real
Property Tax Act s. 5(4), which fully offsets the provincial residential rate under s. 5(1). Service New Brunswick's
assessment evaluation (p. 18) shows the full residential credit and the separate cost of assessment on the tax notice.
[Real Property Tax Act][tax-act] · [Relief Act][relief-act] · [Regulation 84-191][regulation] · [SNB evaluation][snb]

## Rate and bill calculation

Add the two amounts per $100, then divide by 100 to get the data rate per dollar. Each combined rate is marked
`estimated: true` because it is derived from separately published components, following #368.

| Tax year | Municipal per $100 | Provincial residential per $100, fully credited | Cost of assessment per $100 | Combined rate |
|---|---:|---:|---:|---:|
| 2019–2021 | $1.6497 | $1.1233 | $0.0194 | 1.6691% |
| 2022 | $1.5472 | $0.9361 | $0.0194 | 1.5666% |
| 2023 | $1.4443 | $0.5617 | $0.0194 | 1.4637% |
| 2024 | $1.4231 | $0.5617 | $0.0194 | 1.4425% |

The $1,500,000 assessment in shared scenario 15 has 15,000 units of $100. The assessment tax adds $291
(`15,000 × $0.0194`) in each year. The residential levy and matching credit cancel in each calculation.

| Tax year | Independent calculation | Prior municipal bill | Corrected bill |
|---|---|---:|---:|
| 2019–2021 | `15,000 × ($1.6497 + $0.0194)` | $24,745.50 | $25,036.50 |
| 2022 | `15,000 × ($1.5472 + $0.0194)` | $23,208.00 | $23,499.00 |
| 2023 | `15,000 × ($1.4443 + $0.0194)` | $21,664.50 | $21,955.50 |
| 2024 | `15,000 × ($1.4231 + $0.0194)` | $21,346.50 | $21,637.50 |

## Snapshot verification

The structural diff against the original goldens shows 148 NB cases and 346 result fields moving in each file. Each
case stores the reference rate, including cases with a zero property bill. For the 40 owners per file, independent
arithmetic confirms the bill increase and the same increase in gross and net tax. When cash income is positive, the
average rates divide the adjusted totals by that income. No hand-calculated fixture uses these historical rates.
The 2023 capture serialized a pre-existing Yukon `-0` as `0`. The checked-in file preserves `-0`, and the diff confirms
every non-NB value matches the original.

`year-diff` against the original branch data changed only the NB property-tax rows and the associated estimate flag.
The municipal cuts explain the drops in 2022–2025. The same $0.0194 levy applies throughout, and the municipal rate is
flat in 2019–2021. The estimate flag now applies on both sides of the 2024-to-2025 comparison.

[moncton]: 372-nb-assessment-tax/sources/moncton-budget.txt
[moncton-2024]: 372-nb-assessment-tax/sources/moncton-budget-2024.txt
[tax-act]: 372-nb-assessment-tax/sources/nb-real-property-tax-act.txt
[relief-act]: 372-nb-assessment-tax/sources/nb-residential-property-tax-relief-act.txt
[regulation]: 372-nb-assessment-tax/sources/nb-residential-property-tax-relief-regulation.txt
[snb]: 372-nb-assessment-tax/sources/snb-assessment-methodology.txt
