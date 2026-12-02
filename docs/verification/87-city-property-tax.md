# Issue 87: reference-city property tax rates, 2025 and 2026

Checked December 1, 2026 (Claude Opus 5.5, medium). Each 2025 and 2026 reference-city rate was replaced with the
city's own published owner-occupied residential rate for that tax year, built the same way as the 2019–2024
data: the municipal rate plus every school, education or provincial rate an owner-occupier pays on the same bill.
The `87-*` extracts are in `docs/verification/2025/sources/` and `docs/verification/2026/sources/`.
The two Montreal budget tables are linked below.

## What nesto and WOWA count

nesto's 2026 guide, which the 2025 and 2026 data cited, gives one undated percentage per city and does not say
what it includes. Its figures match a mix of years and components:

- **Halifax 0.61%** matches no 2025/26 or 2026/27 component. It is closest to the 2023/24 suburban and rural
  general rate (0.616), which leaves out local transit, the climate rate and the provincial education rate.
- **Moncton 1.36%** is the city's own rate ($1.3614 per $100 in 2025 and 2026). It leaves out New Brunswick's
  $0.0194 cost-of-assessment tax, which owner-occupiers also pay (see Moncton below).
- **Vancouver 0.30%** is the 2024 total ($2.96818 per $1,000), two years stale.
- **Montreal 0.90%** is above every borough's total municipal rate (0.62–0.75 per $100 in 2025), even with the
  school tax added.

WOWA's "cities near Charlottetown" table lists the final 2026 rate a property pays without separating classes:

- **Halifax 1.127%** is 2026/27's municipal 0.798 + provincial 0.300 + supplementary education 0.015 + hydrant
  0.014; it leaves out the 0.008 right-of-way rate.
- **Moncton 1.9231%** is the city's 1.3614 plus New Brunswick's 0.5617 provincial rate, which applies only to
  non-owner-occupied homes; it too leaves out the $0.0194 assessment tax. The owner-occupied rate is 1.3808%.

Neither source is consistent enough to use. nesto is no longer cited, and PEI's WOWA citation, kept in the
first round as secondary corroboration for Charlottetown, has been dropped: the city's releases and the 2024
official rate carry the figure.

## Rates by city

Rates are per dollar of home value. "Old" is the value both years carried from nesto (or the territorial 1%
placeholder).

| City | Old | 2025 | 2026 | Built from |
|---|---|---|---|---|
| Vancouver | 0.0030 | 0.00311827 | 0.00336394 | flat Class 1 levies (see below); 2026 from the May 5, 2026 council report |
| Calgary | 0.0066 | 0.0061803 | 0.0066499 | city + provincial education |
| Saskatoon* | 0.0134 | 0.0100103 | 0.0104668 | (city/library mills × residential factor + 4.27 school) × 80% |
| Winnipeg* | 0.0138 | 0.0123975 | 0.0132147 | (municipal + Winnipeg SD mills) × 45% portion |
| Toronto | 0.0076 | 0.00754087 | 0.00767311 | city + education + City Building Fund |
| Montreal | 0.0090 | 0.006590 | 0.006566 | municipal only; see below |
| Moncton* | 0.0136 | 0.013808 | 0.013808 | city 1.3614 + provincial assessment tax 0.0194 per $100 |
| Halifax† | 0.0061 | 0.01115 | 0.01135 | urban general + transit + climate + area and provincial rates |
| St. John's | 0.0091 | 0.0091 | 0.0091 | 9.1 mills with water and sewer (unchanged) |
| Charlottetown | 0.0167 | 0.0167 | 0.0167 | unchanged; 0.67 municipal + 1.00 net provincial |
| Yellowknife* | 0.0100 | 0.01029 | 0.00955 | municipal + school levy by-laws |
| Iqaluit* | 0.0100 | 0.01573 | 0.01573 | By-laws 1008 and 1029, residential 7/8 |
| Whitehorse | 0.0100 | 0.01123 | 0.01097 | Bylaws 2025-02 and 2026-02; Yukon has no school levy |

\* Estimated, as in 2024: the formula applies a taxable share to the home value (Saskatoon, Winnipeg), or uses a
residential class as a proxy (Iqaluit). Yellowknife is also marked estimated: the city publishes only the two
by-law rates, never their sum. † Halifax 2025 is Nova Scotia's published total; 2026 is a sum of the city's
component rates, with no published total yet, so it is marked estimated.

**Vancouver**'s flat rate leaves out the province's additional school tax (0.2% of the residential value
between $3 million and $4 million and 0.4% above $4 million in 2026; council report, page 4), which only
applies to high-value homes and is not a flat rate.

**Moncton** (corrected after review): Real Property Tax Act s. 5(2.01)–(2.02) levies $0.0194 per $100 on all
residential and non-residential property every year from 2011. The residential tax credit offsets only the
$0.5617 provincial residential rate (Service New Brunswick's assessment report, p. 18, lists both on the tax
notice). An owner-occupier therefore pays $1.3614 + $0.0194 = $1.3808 per $100 in both years. No publication
states that combined rate, so both years are marked estimated (derived), like Yellowknife's sum.

**Halifax** uses the 2024 data's components. For 2025/26 the archived rates page gives 0.661 + 0.092 + 0.017 =
0.770 municipal, plus supplementary education 0.015, right of way 0.010, hydrants 0.015 and provincial 0.305:
1.115. The page prints the hydrant rate with the same residential/commercial pair as supplementary education
(0.015/0.039), which may be a copy error; the published value is used. For 2026/27: 0.798 (confirmed by the
budget-at-a-glance sheet) + 0.015 + 0.008 + 0.014 + 0.300 = 1.135. Nova Scotia's municipal rate table
publishes Halifax's 2025/2026 residential total as 1.115, so 2025 cites it directly; it has no 2026/27 row.

**Montreal** uses the published citywide municipal residential average in the final “Ville de Montréal” row.
The 2025 budget gives $0.6590 per $100 of assessment and the 2026 budget gives $0.6566.
School tax is billed separately and is excluded, consistent with 2021–2024. A $500,000 assessment therefore
gives $3,295 and $3,283. The citywide figures replace the WIP borough average and assessment-growth projection.
Both tables were read on December 1, 2026. Direct PDF downloads with `fetch-source` returned HTTP 403 for both.

- [2025 budget, Table 56, council PDF page 160](https://ville.montreal.qc.ca/documents/Adi_Public/CG/CG_ODJ_LPP_EXTRA_2024-12-12_09h30_FR.pdf#page=160)
- [2026 budget, Table 60, council PDF page 161](https://ville.montreal.qc.ca/documents/Adi_Public/CG/CG_ODJ_LPP_EXTRA_2026-01-29_09h30_FR.pdf#page=161)

**Yellowknife** residential municipal and education mill rates sum to 6.99 + 3.30 = 10.29 in 2025 and
6.65 + 2.90 = 9.55 in 2026. Dividing each by 1,000 gives the rate per dollar of assessed value. Both years are
marked estimated because the sum is not published.

**Charlottetown** keeps the treatment in `86-charlottetown-owner-credit.md`. The city's budget releases say
residential rates did not increase for 2025-26 and did not change for 2026-27, so 2024's official 0.67 municipal
rate stands. Both releases are script-rendered, so the cached extracts are manual notes.

**Iqaluit's** by-laws are scanned; the extracts end with a manual transcription, as for 2024.

**Whitehorse 2026**: the cached council package shows Bylaw 2026-02 at 1.097% before its second and third
readings. The 2026 tax notice insert says bills use that bylaw's rates.

## Sample recalculation

A $500,000 Halifax home: 500,000 × 0.01135 = $5,675 in 2026, against $3,050 at nesto's 0.61%. A $500,000
Moncton home: 500,000 × 0.013808 = $6,904 in either year, against $6,807 at the city rate alone. A $500,000
Saskatoon home in 2025: 9.4485 × 0.8724 = 8.2429 mills, + 4.27 = 12.5129, × 0.8 = 10.0103 mills, so $5,005.

## How the rate corrections affect the tests

Codex Astra (`gpt-6.2-astra`, high) checked Halifax and Yellowknife against the cached levies, replaced both
Montreal estimates from the budgets above and reconciled the fixtures on December 1, 2026.

**Annual snapshots.** A case is one household in one jurisdiction. Renters can have a changed four-decimal rate
with a zero bill. Owners pay the full-precision rate times the assessment, except in their home jurisdiction when
they supply a rate. St. John's and Charlottetown keep their published rates. In this first round New Brunswick's
change (1.36% to 1.3614%) rounded away in the four-decimal rate field both years, as does Alberta's in 2026, but it
still changed owners' bills. The review round's 1.3808% moves the stored rate from 0.0136 to 0.0138 in both years.

- In 2025 a $300,000 Vancouver home goes from $900 to $935.481. After the $350 minimum remaining tax,
  the ordinary grant rises from $550 to its $570 maximum. The household pays $15.481 more after the grant.
- In 2026 a $600,000 Toronto home goes from $4,560 to $4,603.866. For the single worker earning $40,000,
  10% of the extra bill raises the Ontario energy and property tax credit by $4.3866. The net increase is $39.4794.
  On an extra $100 capital gain, the $50 taxable half incurs 14% federal tax, 5.05% Ontario tax,
  5% LIFT withdrawal and 2% property-credit withdrawal, or $13.025. Subtraction of the two floating-point
  household totals lands on opposite sides of the four-decimal rounding tie (0.1303 to 0.1302).
- Halifax's higher levy can also change the exemption's tax band. At $300,000 in 2026 the bill rises from
  $1,830 to $3,405. The maximum at the same income rises from $1,200 to $1,300. A 60% share gains $60.
  The $300,000 senior GIS case in 2025 uses a $3,345 bill and the preceding table's $1,300 exemption.
  Half of $2,045 exceeds the $800 provincial cap. In 2026 half of $3,405 less $1,300 also reaches the cap.
  The low-bill test uses a $93,000 assessment so the two published remaining-tax floors still disagree.

**Original other-income snapshots.** The annual capture command reads the 148 shared inputs. The separate
ten-household file uses its own inputs and pre-carbon context in both years, with ordinary fuel suppressed in
2025 only. It was refreshed in that context. Only one household owns a home. In Montreal its $750,000
assessment gives $4,942.50 in 2025 and $4,924.50 in 2026, previously $6,750. Its benefits are unaffected.

**Property bill fixture.** At $500,000 the default Toronto bill is $3,836.555. With an Ontario bill entered,
the Winnipeg comparison still uses $500,000 × 0.0132147 = $6,607.35. The JSON stores the binary products
at full precision for the existing strict assertions. Supplied bills, including zero, keep their original values.

**Ontario and Quebec relief fixture.** Toronto first-time cancellation uses the levy times 0.022 / 1.022.
For $500,000 it yields $82.587290, credited as $82.59. With a stated prior bill, use the increase plus carryover,
subject to the $10 minimum and the current levy cap. Keeping the original inputs moves several former boundary
examples. Separate cases retain the $9.99/$10 cutoff, a $5 increase plus $5 carryover, and the city's $4,252
example with and without $268 carryover. The other Ontario and Quebec programs in this fixture use fixed bills.

**Pension-splitting fixture.** In the Ontario property-cliff case the prior levy is zero. The cancellation rises
from $3,800 to $3,836.56. The senior property credit rises from $998.42 to $1,002.08 after rounding each line
(290 + 617 + 383.6555 − 2% × (58,000 − 43,571)). Benefits gain $40.22 to $5,217.34. Net tax falls to
$6,234.129. The $4,000 election and its $366 saving still hold because the credits rise on both sides.

**Territorial relief fixture.** All 86 cases pass a fixed levy, including the helper's $3,000 default.
For example, at $1,200 in Yellowknife the municipal half is $600 and the territorial match is $600.
The separate household comparison uses the actual 2026 rate. A $300,000 assessment gives $2,865.
Two $1,000 awards leave $865. A custom gross bill of $2,865 and a net bill of $865 exercise the same city gate.

**Browser comparisons.** For the $500,000 Toronto home, a $3,700 prior levy gives a $136.555 increase.
Adding $268 of carryover gives $404.555. The page displays $83 for a first-time claim, $137 with the prior
levy, and $405 with both. For Halifax the $300,000 assessment puts both years in the $1,300 exemption band.
At $35,000 income the 2025 exemption is 80% of that band ($1,040). Both years' senior rebates reach $800.
At $160,000 the rebates stay below the cap, so the tests can distinguish the preceding exemptions. The 2026
rebate is ($1,816 − $1,200) / 2 = $308 and the 2025 rebate is ($1,784 − $1,100) / 2 = $342. The low-bill
tooltip uses a $115,000 assessment. Its $1,305.25 levy leaves $1,135.25 or $1,105.25 after the two floors.

For the legacy comparison, apply each city's levy change to its prior net tax for the same $750,000 home,
then divide by $143,000 household income. The smoke test records the arithmetic for the nine chart labels
that move at one-decimal precision. The Vancouver bill is $2,522.955 and Montreal's is $4,924.50.
Vancouver's $570 grant still applies. Net household tax is $29,893.7328 versus $40,180.4323, a difference
of $10,286.6995 or 7.2 percentage points. Subtracting each net tax from income leaves $113,106 and
$102,820 to the nearest dollar. The page rounds differences after subtracting the full-precision amounts.

**Year comparison.** The only property-rate movement beyond the year-diff threshold is Iqaluit in 2025:
20.33 to 15.73 mills (−22.6%) for the representative residential class. The 2026 bylaw retains 15.73 mills.
The Montreal estimate flag drops in 2025 when the city's published municipal average is used.

## Review round: Moncton, estimate flags and wording

Claude Opus 5.5 (medium) addressed the Codex Astra review on December 1, 2026.

**Annual snapshots, Moncton only.** Both years were re-captured; only New Brunswick cells moved: 148 cases
(346 fields) in each year. Every case's display rate goes from 0.0136 to 0.0138; the 40 homeowner cases also
move `property`, `gross` and `total` (39 also move the averages). Sample: 2026 case 15 owns a $1,500,000 home;
1,500,000 × 0.013808 = $20,712, up $291 (= 1,500,000 × 0.000194) from $20,421, and gross and total rise by
the same $291. The original other-income file moved 20 NB cases (30 fields) across both years: every
display rate, and the one homeowner's $750,000 bill, which rises by $145.50 (750,000 × 0.000194) in each year.
No hand-calculated fixture uses the default Moncton rate. In the browser legacy comparison the $750,000 home's
Moncton levy rises $156 (750,000 × 0.000208 against the legacy 1.36%), moving the NB chart label from 31.1% to 31.2%.

**Estimate flags.** Halifax 2026 and Yellowknife in both years are now `estimated: true`; the reference tests
assert those levies separately from the published ones. Moncton's 1.3808 is also a sum of separately published
figures, so a second review round marked it estimated and moved it to the summed-component tests. NWT's
continuity test again asserts that its property rate is estimated.

**Notes wording.** Estimated rates now read "estimates derived from published <year> municipal rates" instead
of "not yet checked", which was true only of the carried-over nesto values. The notes tests assert the whole
rate list and caveat for each year, and a synthetic two-territory placeholder keeps the rough-estimate wording
covered. Percentages now round decimal halves up, so Yellowknife's 0.955% shows as 0.96% and Halifax's 1.115%
as 1.12% (binary floating point previously rounded both down). After the second review the rounding is a shared
`roundPercent` that shifts by a decimal exponent, so 1.005% also rounds to 1.01%. The comparison table, the
province card and the rate input label use it too (`propRateFmt` in app.ts), so every surface shows the same figure.
A notes test checks each year's city rates against it and that app.ts formats every property rate through it.

**Pension-splitting calculator.** `20-pension-splitting/calculate.py` now uses the $3,836.56 Toronto levy and
rounds the senior credit to cents (290 + 617 + 383.6555 − 288.58 = 1,002.08), giving benefits of $5,217.34 and
the fixture's $6,234.129.

## 2019–2024

The 2019–2024 files do not share nesto's error. Each cites the city's own publication for that year (budget
books, rate pages, mill-rate by-laws) and builds the rate the same way as above. The only nesto citations in
`data/` were the 2025 and 2026 files. One exception: the 2019–2024 Moncton rates also use the city rate alone
and leave out the $0.0194 assessment tax, in force since 2011. That needs a separate history correction.
