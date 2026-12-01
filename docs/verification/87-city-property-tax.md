# Issue 87: reference-city property tax rates, 2025 and 2026

Checked December 1, 2026 (Claude Opus 5.5, medium). Each 2025 and 2026 reference-city rate was replaced with the
city's own published owner-occupied residential rate for that tax year, built the same way as the 2019–2024
data: the municipal rate plus every school, education or provincial rate an owner-occupier pays on the same bill.
Extracts are cached under `docs/verification/2025/sources/` and `docs/verification/2026/sources/` (names start
with `87-`).

## What nesto and WOWA count

nesto's 2026 guide, which the 2025 and 2026 data cited, gives one undated percentage per city and does not say
what it includes. Its figures match a mix of years and components:

- **Halifax 0.61%** matches no 2025/26 or 2026/27 component. It is closest to the 2023/24 suburban and rural
  general rate (0.616), which leaves out local transit, the climate rate and the provincial education rate.
- **Moncton 1.36%** is the city's own rate ($1.3614 per $100 in 2025 and 2026), which is the whole bill for an
  owner-occupied home: New Brunswick's residential property tax credit sets the provincial rate to zero.
- **Vancouver 0.30%** is the 2024 total ($2.96818 per $1,000), two years stale.
- **Montreal 0.90%** is above every borough's total municipal rate (0.62–0.75 per $100 in 2025), even with the
  school tax added.

WOWA's "cities near Charlottetown" table lists the final 2026 rate a property pays without separating classes:

- **Halifax 1.127%** is 2026/27's municipal 0.798 + provincial 0.300 + supplementary education 0.015 + hydrant
  0.014; it leaves out the 0.008 right-of-way rate.
- **Moncton 1.9231%** is the city's 1.3614 plus New Brunswick's 0.5617 provincial rate, which applies only to
  non-owner-occupied homes. The owner-occupied rate is 1.3614%.

Neither source is consistent enough to use, so neither is cited now.

## Rates by city

Rates are per dollar of home value. "Old" is the value both years carried from nesto (or the territorial 1%
placeholder).

| City | Old | 2025 | 2026 | Built from |
|---|---|---|---|---|
| Vancouver | 0.0030 | 0.00311827 | 0.00336394 | all Class 1 levies; 2026 from the May 5, 2026 council report, Appendix A |
| Calgary | 0.0066 | 0.0061803 | 0.0066499 | city + provincial education |
| Saskatoon* | 0.0134 | 0.0100103 | 0.0104668 | (city/library mills × residential factor + 4.27 school) × 80% |
| Winnipeg* | 0.0138 | 0.0123975 | 0.0132147 | (municipal + Winnipeg SD mills) × 45% portion |
| Toronto | 0.0076 | 0.00754087 | 0.00767311 | city + education + City Building Fund |
| Montreal | 0.0090 | 0.006590 | 0.006566 | municipal only; see below |
| Moncton | 0.0136 | 0.013614 | 0.013614 | city rate; provincial rate is zero for owner-occupiers |
| Halifax | 0.0061 | 0.01115 | 0.01135 | urban general + transit + climate + area and provincial rates |
| St. John's | 0.0091 | 0.0091 | 0.0091 | 9.1 mills with water and sewer (unchanged) |
| Charlottetown | 0.0167 | 0.0167 | 0.0167 | unchanged; 0.67 municipal + 1.00 net provincial |
| Yellowknife | 0.0100 | 0.01029 | 0.00955 | municipal + school levy by-laws |
| Iqaluit* | 0.0100 | 0.01573 | 0.01573 | By-laws 1008 and 1029, residential 7/8 |
| Whitehorse | 0.0100 | 0.01123 | 0.01097 | Bylaws 2025-02 and 2026-02; Yukon has no school levy |

\* Estimated, as in 2024: the formula applies a taxable share to the home value (Saskatoon, Winnipeg), or uses a
residential class as a proxy (Iqaluit).

**Halifax** uses the 2024 data's components. For 2025/26 the archived rates page gives 0.661 + 0.092 + 0.017 =
0.770 municipal, plus supplementary education 0.015, right of way 0.010, hydrants 0.015 and provincial 0.305:
1.115. The page prints the hydrant rate with the same residential/commercial pair as supplementary education
(0.015/0.039), which may be a copy error; the published value is used. For 2026/27: 0.798 (confirmed by the
budget-at-a-glance sheet) + 0.015 + 0.008 + 0.014 + 0.300 = 1.135.

**Montreal** uses the published citywide municipal residential average in the final “Ville de Montréal” row.
The 2025 budget gives $0.6590 per $100 of assessment and the 2026 budget gives $0.6566.
School tax is billed separately and is excluded, consistent with 2021–2024. A $500,000 assessment therefore
gives $3,295 and $3,283. The citywide figures replace the WIP borough average and assessment-growth projection.
Both tables were read on December 1, 2026. Direct PDF downloads with `fetch-source` returned HTTP 403 for both.

- [2025 budget, Table 56, council PDF page 160](https://ville.montreal.qc.ca/documents/Adi_Public/CG/CG_ODJ_LPP_EXTRA_2024-12-12_09h30_FR.pdf#page=160)
- [2026 budget, Table 60, council PDF page 161](https://ville.montreal.qc.ca/documents/Adi_Public/CG/CG_ODJ_LPP_EXTRA_2026-01-29_09h30_FR.pdf#page=161)

**Yellowknife** residential municipal and education mill rates sum to 6.99 + 3.30 = 10.29 in 2025 and
6.65 + 2.90 = 9.55 in 2026. Dividing each by 1,000 gives the rate per dollar of assessed value.

**Charlottetown** keeps the treatment in `86-charlottetown-owner-credit.md`. The city's budget releases say
residential rates did not increase for 2025-26 and did not change for 2026-27, so 2024's official 0.67 municipal
rate stands. Both releases are script-rendered, so the cached extracts are manual notes.

**Iqaluit's** by-laws are scanned; the extracts end with a manual transcription, as for 2024.

**Whitehorse 2026**: the cached council package shows Bylaw 2026-02 at 1.097% before its second and third
readings. The 2026 tax notice insert says bills use that bylaw's rates.

## Sample recalculation

A $500,000 Halifax home: 500,000 × 0.01135 = $5,675 in 2026, against $3,050 at nesto's 0.61%. A $500,000
Saskatoon home in 2025: 9.4485 × 0.8724 = 8.2429 mills, + 4.27 = 12.5129, × 0.8 = 10.0103 mills, so $5,005.

## 2019–2024

The 2019–2024 files do not share nesto's error. Each cites the city's own publication for that year (budget
books, rate pages, mill-rate by-laws) and builds the rate the same way as above. The only nesto citations in
`data/` were the 2025 and 2026 files.
