# #241 research: NB low-income reduction spouse rules, 2019–2024

Research date: 2026-11-28. Role: data-collector; class: Data; model: Codex Sol (`gpt-6.1-sol`);
effort: `xhigh`. Research only: no data, engine, tests or goldens changed.

## Implementation finding

**Every year 2019–2024 has the 2025 spouse claimant and transfer rule shape.** Either spouse or common-law
partner may make the initial family claim. The other may claim the unused reduction, measured against the
initial claimant's provincial tax **after the provincial foreign tax credit (FTC)**. No lower-income or
higher-income claimant restriction, separate tie election, partial-year amount or mid-year switch appears
in these annual rules. Keep `nb-low-income-reduction`; all requested fields fit existing data.

The annual guides and NB428 forms below independently confirm that result. The existing 2019–2024 amounts,
rates and thresholds already match the forms. The implementation work is to add each year's `claimants`
entry and independently verify the newly enabled paths in the implementing PR.

## Sources and exact locations

`G<year>` means that year's official CRA **5004-PC guide**; `F<year>` means its official **Form NB428**.
Guide caches are new; all six form caches already existed and were reused. Page numbers below count PDF
sheets from the beginning, matching the cache markers; printed guide pagination is also supplied.

| Year | Guide source and cache | Guide location | Form source and cache |
| --- | --- | --- | --- |
| 2019 | [G2019 official][g19]; [cache](../2019/sources/241-nb-guide.txt) | PDF pp. 7–8, printed pp. 63–64 | [F2019 official][f19]; [cache](../2019/sources/provincial-5004-c.txt), pp. 3–4 |
| 2020 | [G2020 official][g20]; [cache](../2020/sources/241-nb-guide.txt) | PDF p. 6, printed p. 42 | [F2020 official][f20]; [cache](../2020/sources/provincial-5004-c.txt), pp. 3–4 |
| 2021 | [G2021 official][g21]; [cache](../2021/sources/241-nb-guide.txt) | PDF p. 6, printed p. 38 | [F2021 official][f21]; [cache](../2021/sources/provincial-5004-c.txt), pp. 3–4 |
| 2022 | [G2022 official][g22]; [cache](../2022/sources/241-nb-guide.txt) | PDF p. 6, printed p. 38 | [F2022 official][f22]; [cache](../2022/sources/provincial-5004-c.txt), pp. 3–4 |
| 2023 | [G2023 official][g23]; [cache](../2023/sources/241-nb-guide.txt) | PDF/printed p. 6 | [F2023 official][f23]; [cache](../2023/sources/provincial-5004-c.txt), pp. 3–4 |
| 2024 | [G2024 official][g24]; [cache](../2024/sources/241-nb-guide.txt) | PDF/printed p. 6 | [F2024 official][f24]; [cache](../2024/sources/provincial-5004-c.txt), pp. 3–4 |

[g19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-19e.pdf
[g20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-20e.pdf
[g21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-21e.pdf
[g22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-22e.pdf
[g23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-23e.pdf
[g24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-24e.pdf
[f19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-19e.pdf
[f20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-20e.pdf
[f21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-21e.pdf
[f22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-22e.pdf
[f23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-23e.pdf
[f24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-24e.pdf

Use the year-specific PDFs, rather than treating a historical HTML address as proof of its year. During this
research, the 2020 and 2021 guide landing URLs redirected to a page headed 2025 despite retaining a year
query parameter. The cached PDFs identify their own year and annual amounts.

## Complete field inventory and effective dates

These are all fields read by the 2025 reduction formula and spouse allocation path:
[NB data](../../../data/years/2025/provinces/NB.yaml),
[formula](../../../src/engine/personal.ts), [allocation](../../../src/engine/household.ts) and
[schema](../../../src/data/schema.ts). `program` and the claimant/order strings are repository identifiers,
not names or identifiers printed by CRA.

| Field | Value for each of 2019–2024 | Official evidence / meaning |
| --- | --- | --- |
| `lowIncomeReduction.program` | `nb-low-income-reduction` | Each F-year p. 4 uses the same basic-plus-spouse reduction less 3% of excess adjusted family income |
| `lowIncomeReduction.params.amount` | Annual amounts in the next table | Each F-year p. 4 basic and spouse reduction figures; each G-year spouse-reduction section |
| `lowIncomeReduction.params.rate` | `0.03` | Each F-year p. 4 applicable rate, at the line listed below |
| `lowIncomeReduction.params.threshold` | Annual base amounts in the next table | Each F-year p. 4 base amount, at the line listed below |
| `claimants.lowIncomeReduction.claimant` | `minimum-household-tax` | Each G-year's low-income reduction opening paragraphs permit a spouse election; each F-year p. 3 repeats it |
| `claimants.lowIncomeReduction.transferUnused` | `true` | Each G-year's unused-reduction sections and each F-year's donor/recipient lines listed below |
| `claimants.lowIncomeReduction.order` | `after-foreign-tax-credit` | Each F-year p. 3 subtracts FTC first; p. 4 measures the unused reduction against that post-FTC balance |

Each row below is effective for the **entire named calendar tax year, January 1 through December 31**;
it is not a July–June benefit-year rate. For the spouse claim and transfer, the annual guide tests whether
there was a spouse/common-law partner on **December 31 of that year**. This states verified application in
each year, not the original enactment date of the program.

| Tax year / effective period | `amount` basic and spouse, each | Maximum basic + spouse | `rate` | `threshold` | Claimant | Transfer | Order | Sources |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| 2019: Jan. 1–Dec. 31 | 665 | 1,330 | 0.03 | 17,130 | Either spouse | Yes | After FTC | G2019 pp. 7–8; F2019 pp. 3–4 |
| 2020: Jan. 1–Dec. 31 | 678 | 1,356 | 0.03 | 17,455 | Either spouse | Yes | After FTC | G2020 p. 6; F2020 pp. 3–4 |
| 2021: Jan. 1–Dec. 31 | 684 | 1,368 | 0.03 | 17,840 | Either spouse | Yes | After FTC | G2021 p. 6; F2021 pp. 3–4 |
| 2022: Jan. 1–Dec. 31 | 701 | 1,402 | 0.03 | 19,177 | Either spouse | Yes | After FTC | G2022 p. 6; F2022 pp. 3–4 |
| 2023: Jan. 1–Dec. 31 | 746 | 1,492 | 0.03 | 20,385 | Either spouse | Yes | After FTC | G2023 p. 6; F2023 pp. 3–4 |
| 2024: Jan. 1–Dec. 31 | 781 | 1,562 | 0.03 | 21,343 | Either spouse | Yes | After FTC | G2024 p. 6; F2024 pp. 3–4 |

In every G-year's **New Brunswick low-income tax reduction** section, the operative election wording is
“decide who will claim this reduction for your family”; the other spouse may claim “any unused amount”.
These short excerpts apply to each annual guide at the page identified above (line wrapping normalized).
The mapping to `minimum-household-tax` means the engine chooses the better of the two legal whole-family
elections. CRA permits that choice; it does not prescribe a household-tax optimization algorithm.

For all six years, the guide also allows a deceased NB resident's reduction on either their final return
or their surviving spouse's return, and permits the spouse supplement when the spouse died during that
year. These match the 2025 guide; they do not imply that death-year returns are modeled by this application.

## Per-year figure and transfer line map

The following lines are printed on **p. 4 of that year's NB428**. The `amount` appears at both the basic
and spouse lines; the eligible-dependant alternative has the same amount and cannot be added to a spouse
supplement. The cap is printed explicitly. Base-amount and applicable-rate figures sometimes extract at
the bottom of the cached page; their printed form locations are the lines in this table.

| Year / form | Basic | Spouse | Eligible dependant | Family cap | `threshold` base | `rate` | Calculated reduction |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2019 / F2019 | 68: $665 | 69: $665 | 70: $665 | 71: $1,330 | 73: $17,130 | 75: 3% | 77 |
| 2020 / F2020 | 72: $678 | 73: $678 | 74: $678 | 75: $1,356 | 77: $17,455 | 79: 3% | 81 |
| 2021 / F2021 | 75: $684 | 76: $684 | 77: $684 | 78: $1,368 | 80: $17,840 | 82: 3% | 84 |
| 2022 / F2022 | 75: $701 | 76: $701 | 77: $701 | 78: $1,402 | 80: $19,177 | 82: 3% | 84 |
| 2023 / F2023 | 75: $746 | 76: $746 | 77: $746 | 78: $1,492 | 80: $20,385 | 82: 3% | 84 |
| 2024 / F2024 | 77: $781 | 78: $781 | 79: $781 | 80: $1,562 | 82: $21,343 | 84: 3% | 86 |

The guide's spouse and eligible-dependant subsections are headed by the same line numbers. Its incoming
unused-reduction heading and closing unused-reduction calculation identify the following transfer lines.
FTC, post-FTC balance, incoming transfer and recipient skip instructions are on **NB428 p. 3**;
the reduction application and unused calculation are on **p. 4**.

| Year / form | FTC | Tax after FTC | Incoming spouse transfer | Tax after incoming transfer | Tax after own reduction | Donor unused calculation |
| --- | --- | --- | --- | --- | --- | --- |
| 2019 / F2019 | 57 | 58 | 59, from spouse's 81 | 60 | 78 | 79–81: max(0, line 77 − line 58) |
| 2020 / F2020 | 61 | 62 | 63, from spouse's 85 | 64 | 82 | 83–85: max(0, line 81 − line 62) |
| 2021 / F2021 | 64 | 65 | 66, from spouse's 88 | 67 | 85 | 86–88: max(0, line 84 − line 65) |
| 2022 / F2022 | 64 | 65 | 66, from spouse's 88 | 67 | 85 | 86–88: max(0, line 84 − line 65) |
| 2023 / F2023 | 64 | 65 | 66, from spouse's 88 | 67 | 85 | 86–88: max(0, line 84 − line 65) |
| 2024 / F2024 | 66 | 67 | 68, from spouse's 90 | 69 | 87 | 88–90: max(0, line 86 − line 67) |

With `A = amount`, `B = threshold`, `F = adjusted family income`, and `n = 2` for a couple (otherwise
`n = 1`, or 2 with an eligible dependant), each form implements:

```text
R = max(0, n × A − 0.03 × max(0, F − B))
T = initial claimant's provincial tax after FTC, before the reduction
initial claimant uses min(T, R)
unused = max(0, R − T)
other spouse uses min(their own provincial tax after FTC, unused)
```

The recipient follows the p. 3 skip instruction and does not calculate another family reduction. In 2019
the instruction explicitly excludes a zero incoming transfer; later forms say that a transfer was claimed.
This wording does not create an additional entitlement or change positive transfers. Any excess after
both spouses' tax reaches zero is not refunded. The reduction precedes the political contribution,
labour-sponsored fund and small-business investor credits shown later on p. 4; those later credits do not
increase the transferable balance.

## Ready-to-paste YAML

Each block uses 2025's exact key structure. Add `claimants` and retain/replace the existing reduction block
once, without duplicating either key. Keep the existing NB428 source and add the matching G-year URL from
the source table to the year's `sources` list. None of these fields requires `estimated: true`.

### 2019

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nb-low-income-reduction
  params: {amount: 665, rate: 0.03, threshold: 17130}
```

### 2020

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nb-low-income-reduction
  params: {amount: 678, rate: 0.03, threshold: 17455}
```

### 2021

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nb-low-income-reduction
  params: {amount: 684, rate: 0.03, threshold: 17840}
```

### 2022

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nb-low-income-reduction
  params: {amount: 701, rate: 0.03, threshold: 19177}
```

### 2023

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nb-low-income-reduction
  params: {amount: 746, rate: 0.03, threshold: 20385}
```

### 2024

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nb-low-income-reduction
  params: {amount: 781, rate: 0.03, threshold: 21343}
```

## Differences, continuity and limits

| Year | Difference from 2025 | Implementation consequence |
| --- | --- | --- |
| 2019 | Amount $665, threshold $17,130; FTC 57, reduction 77, transfer 59/81 | Annual data only; same claimant/transfer rule, same program id |
| 2020 | Amount $678, threshold $17,455; FTC 61, reduction 81, transfer 63/85 | Annual data only; same claimant/transfer rule, same program id |
| 2021 | Amount $684, threshold $17,840; FTC 64, reduction 84, transfer 66/88 | Annual data only; same claimant/transfer rule, same program id |
| 2022 | Amount $701, threshold $19,177; FTC 64, reduction 84, transfer 66/88 | Annual data only; same claimant/transfer rule, same program id; use the published threshold, not an indexed guess |
| 2023 | Amount $746, threshold $20,385; FTC 64, reduction 84, transfer 66/88 | Annual data only; same claimant/transfer rule, same program id |
| 2024 | Amount $781, threshold $21,343; FTC 66, reduction 86, transfer 68/90 | Annual data only; even these line numbers match 2025 |

There is one additional **income-input wording difference**, outside the seven requested data fields.
F2019 lines 61–66, F2020 lines 65–70 and F2021–2023 lines 68–73 start with net income on return line 23600.
F2024 lines 70–75 and F2025 lines 70–75 explicitly also refer to net income before the return's zero floor
(the hypothetical instruction “if negative, show in brackets”). All versions then add UCCB/RDSP repayments,
subtract UCCB/RDSP income, floor each person's result at zero and sum the two columns. The guides direct
filers to these charts. This wording comparison does not establish when a legislative definition changed.

For current inputs without those UCCB/RDSP adjustments, the per-person floor makes the negative-net-income
wording immaterial. Do not silently extend the simple household-net-income proxy to returns with those
adjustments. Full historical adjusted-family-income support cannot be encoded by changing `amount`, `rate`
or `threshold`: it would need explicit income inputs and a data-selected income-definition rule (a new
program id if implemented as a different formula). No such engine expansion is needed for this spouse
claimant/transfer back-fill.

For continuity, [2025 NB data](../../../data/years/2025/provinces/NB.yaml) contains amount **802**,
rate **0.03**, threshold **21920** and the same three claimant fields. Those agree with
[2025 NB428][f25], pp. 3–4, lines 66–90, and the
[cached 2025 guide](../2025/sources/nb-guide-2025.txt), low-income reduction section. The form cache is
[here](../138-senior-credit-rules/sources/nb-428-2025.txt).

| Continuity check | 2024 official | 2025 official / repository |
| --- | --- | --- |
| Basic / spouse reduction, each | $781 | $802: increase $21 |
| Family maximum | $1,562 | $1,604: increase $42 |
| Base threshold | $21,343 | $21,920: increase $577 |
| Phase-out rate | 3% | 3% |
| Election / unused transfer / order | Either spouse / yes / after FTC | Identical |
| Published single / family eligibility ceilings, p. 3 | $47,376 / $73,410 | $48,653 / $75,387 |

The ceilings are form eligibility instructions, not additional parameters consumed by the 2025 formula.
At cents-level precision they are rounded whole-dollar descriptions: the formula's exact zeros are
`21343 + 781 / .03 = 47376.333…` and `21343 + 1562 / .03 = 73409.666…` for 2024;
`21920 + 802 / .03 = 48653.333…` and `21920 + 1604 / .03 = 75386.666…` for 2025.
These are independent arithmetic checks of published values, not estimates of data. Keep formula-boundary
tests separate from the printed rounded ceilings; this research does not introduce a new rounding rule.

[f25]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-25e.pdf

## Estimates, unresolved points and implementation hand-off

No researched field is estimated, no secondary source was needed, and no requested value is unsourced.
There is no open question blocking the spouse-rule implementation and no new program id is required.
Original enactment dates and a legislative explanation of the income-chart wording change were not
established; neither is used to infer an annual claimant/transfer parameter.

The implementing PR still needs separate feature goldens and targeted independently calculated cases for
both initial spouse choices (including a tie), partial/whole/zero unused transfers, insufficient receiver
tax, FTC order on both returns and phase-out boundaries. The note supplies annual constants and official
line maps; it does not replace those checks or the independent reviewer pass.
