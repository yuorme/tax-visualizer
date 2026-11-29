# #196 federal research: age, pension and spouse transfers, 2019–2024

Research only, checked **2026-11-28**. Dispatch: **Data; Codex Sol (`gpt-6.1-sol`); effort `xhigh`**.
This note supplies the federal portion of #196 for an implementing coder and an independent reviewer.
It changes no parameters, engine behavior, tests or goldens. Pension splitting (#258) and OAS (#199) remain
separate work; the source pages sometimes mention them, but their rules are not researched here.

**Finding:** all six years fit the 2025 `seniorCredits` key structure and existing program IDs for the four
supported domestic receipt types. There is no missing age/pension program, new claimant election, or mid-year
change to these credits in the annual filing instructions checked. The indexed age maximum/threshold and the
existing federal tax inputs vary by year. All proposed input values below are published official figures;
**none requires `estimated: true`**. These are final filing rules, so `provisionalRules: false` applies.

Scope follows [#17](../17-senior-credits.md) and the federal sections of
[#138](../138-senior-credit-rules.md): ordinary full-year residents, year-end ages, retained taxable domestic
receipts and eligible spouses resident together in the jurisdiction being compared. The four receipt types are
`rppLifetime`, `rrif`, `rrspAnnuity` and `rrspWithdrawal`. Special slips, foreign pensions and special returns
are outside that input contract. Eligibility conclusions here cover those four types.

## Source map and exact locations

Every linked extract records its official CRA URL, retrieval date, original-document SHA-256 and retained PDF
pages. Page numbers below count PDF sheets from one; the relevant guide page numbers also match the printed
numbers. Existing `237-fed-t1-*` extracts were checked first and are reused where they contain the needed text.
New guide extracts fill their missing senior-credit sections; no existing extract was overwritten.

CRA's 2019 and 2020 guides explicitly leave lines 30100, 31400 and 32600 to the return instructions.
The shorter 2021–2023 guides supply the general credit rules and a retirement-income table; use the matching
T1, worksheet and S2 for the individual claims. The 2024 guide has explicit sections for all three lines.

| Year | Federal guide: claim instructions / pension eligibility | Worksheet: age / pension calculation | T1: age gate and tax inputs | Federal S2: ordinary / Quebec-resident variant | Quebec federal T1: prior-credit subtotal |
| --- | --- | --- | --- | --- | --- |
| 2019 | [196-fed-guide.txt](../2019/sources/196-fed-guide.txt), p.33 (omitted-line instruction), p.17 retirement table | [196-fed-worksheet.txt](../2019/sources/196-fed-worksheet.txt), pp.2 / 3 | [237-fed-t1-return.txt](../2019/sources/237-fed-t1-return.txt), pp.6–7 | [196-fed-s2.txt](../2019/sources/196-fed-s2.txt) / [196-fed-qc-s2.txt](../2019/sources/196-fed-qc-s2.txt), p.1 each | [196-fed-qc-t1.txt](../2019/sources/196-fed-qc-t1.txt), pp.6–7 |
| 2020 | [196-fed-guide.txt](../2020/sources/196-fed-guide.txt), p.23 (omitted-line instruction), p.13 retirement table | [196-fed-worksheet.txt](../2020/sources/196-fed-worksheet.txt), pp.3 / 4 | [196-fed-t1.txt](../2020/sources/196-fed-t1.txt), p.5; [237-fed-t1-return.txt](../2020/sources/237-fed-t1-return.txt), pp.6–7 | [196-fed-s2.txt](../2020/sources/196-fed-s2.txt) / [196-fed-qc-s2.txt](../2020/sources/196-fed-qc-s2.txt), p.1 each | [196-fed-qc-t1.txt](../2020/sources/196-fed-qc-t1.txt), p.6 |
| 2021 | [196-fed-guide.txt](../2021/sources/196-fed-guide.txt), p.22 Part B, p.32 retirement table | [196-fed-worksheet.txt](../2021/sources/196-fed-worksheet.txt), pp.4 / 5 | [196-fed-t1.txt](../2021/sources/196-fed-t1.txt), p.5; [237-fed-t1-return.txt](../2021/sources/237-fed-t1-return.txt), pp.6–7 | [196-fed-s2.txt](../2021/sources/196-fed-s2.txt) / [196-fed-qc-s2.txt](../2021/sources/196-fed-qc-s2.txt), p.1 each | [196-fed-qc-t1.txt](../2021/sources/196-fed-qc-t1.txt), p.6 |
| 2022 | [196-fed-guide.txt](../2022/sources/196-fed-guide.txt), p.22 Part B, p.32 retirement table | [196-fed-worksheet.txt](../2022/sources/196-fed-worksheet.txt), pp.3 / 4 | [196-fed-t1.txt](../2022/sources/196-fed-t1.txt), p.5; [237-fed-t1-return.txt](../2022/sources/237-fed-t1-return.txt), pp.6–7 | [196-fed-s2.txt](../2022/sources/196-fed-s2.txt) / [196-fed-qc-s2.txt](../2022/sources/196-fed-qc-s2.txt), p.1 each | [196-fed-qc-t1.txt](../2022/sources/196-fed-qc-t1.txt), p.6 |
| 2023 | [196-fed-guide.txt](../2023/sources/196-fed-guide.txt), p.21 Part B, p.32 retirement table | [196-fed-worksheet.txt](../2023/sources/196-fed-worksheet.txt), pp.3 / 4 | [196-fed-t1.txt](../2023/sources/196-fed-t1.txt), p.5; [237-fed-t1-return.txt](../2023/sources/237-fed-t1-return.txt), pp.6–7 | [196-fed-s2.txt](../2023/sources/196-fed-s2.txt) / [196-fed-qc-s2.txt](../2023/sources/196-fed-qc-s2.txt), p.1 each | [196-fed-qc-t1.txt](../2023/sources/196-fed-qc-t1.txt), p.6 |
| 2024 | [196-fed-guide.txt](../2024/sources/196-fed-guide.txt), p.30 line 30100, pp.40–41 line 31400, p.43 line 32600, p.57 retirement table | [196-fed-worksheet.txt](../2024/sources/196-fed-worksheet.txt), pp.4 / 5 | [196-fed-t1.txt](../2024/sources/196-fed-t1.txt), p.5; [237-fed-t1-return.txt](../2024/sources/237-fed-t1-return.txt), pp.6–7 | [196-fed-s2.txt](../2024/sources/196-fed-s2.txt) / [196-fed-qc-s2.txt](../2024/sources/196-fed-qc-s2.txt), p.1 each | [196-fed-qc-t1.txt](../2024/sources/196-fed-qc-t1.txt), p.6 |

For example, direct official originals are the
[2019 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-19e.pdf),
[2024 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-24e.pdf),
[2024 worksheet](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-d1/5000-d1-24e.pdf),
[2024 Schedule 2](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s2/5000-s2-24e.pdf) and
[2024 Quebec-resident Schedule 2](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5005-s2/5005-s2-24e.pdf).
Each other year's exact original is linked in its source index and extract header.

## Complete `seniorCredits` parameter inventory

The effective periods in this table apply to **every key** in the corresponding YAML block, including the
unchanged age gates, reduction rate, pension maximum and transfer method. They are calendar tax years;
turning 65 by December 31 qualifies for the full annual age entitlement, subject to income and tax capacity.
No month-by-month credit proration is indicated for the ordinary full-year case.

| Effective period | `age.params.maximum` | `age.params.threshold` | `age.params.minimumAge` | `age.params.reductionRate` | `pension.params.minimumRrifAge` | `pension.params.maximum` | Published age zero-claim cutoff | Figure locations |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2019-01-01–2019-12-31 | 7,494 | 37,790 | 65 | 0.15 | 65 | 2,000 | 87,750 | 2019 worksheet p.2, line 30100 opening instructions and calculation line 5; p.3, line 31400 calculation line 7 and final cap; T1 p.6 born-in-1954 gate; guide p.17 RRIF row |
| 2020-01-01–2020-12-31 | 7,637 | 38,508 | 65 | 0.15 | 65 | 2,000 | 89,422 | 2020 worksheet p.3, line 30100 opening instructions and calculation line 5; p.4, line 31400 calculation line 7 and final cap; T1 p.5 born-in-1955 gate; guide p.13 RRIF row |
| 2021-01-01–2021-12-31 | 7,713 | 38,893 | 65 | 0.15 | 65 | 2,000 | 90,313 | 2021 worksheet p.4, line 30100 opening bullets and calculation lines 1/3/5; p.5, line 31400 calculation line 7 and final cap; T1 p.5 born-in-1956 gate; guide p.32 RRIF row |
| 2022-01-01–2022-12-31 | 7,898 | 39,826 | 65 | 0.15 | 65 | 2,000 | 92,480 | 2022 worksheet p.3, line 30100 opening bullets and calculation lines 1/3/5; p.4, line 31400 calculation line 7 and final cap; T1 p.5 born-in-1957 gate; guide p.32 RRIF row |
| 2023-01-01–2023-12-31 | 8,396 | 42,335 | 65 | 0.15 | 65 | 2,000 | 98,309 | 2023 worksheet p.3, line 30100 opening bullets and calculation lines 1/3/5; p.4, line 31400 calculation line 7 and final cap; T1 p.5 born-in-1958 gate; guide p.32 RRIF row |
| 2024-01-01–2024-12-31 | 8,790 | 44,325 | 65 | 0.15 | 65 | 2,000 | 102,925 | 2024 worksheet p.4, line 30100 opening bullets and calculation lines 1/3/5; p.5, line 31400 calculation line 7 and final cap; guide p.30 year-end age gate and p.57 RRIF row |

All amounts are CAD **credit bases**, before multiplication by the credit rate. The 2019/2020 worksheets say
“Multiply the amount on line 4 by 15%”; the 2021–2024 worksheets show 15% at calculation line 5.
The same year's line 23600 is the age taper's individual net-income base. The formula is:

```text
ageBase = age >= 65 ? max(0, maximum - 0.15 * max(0, ownNetIncome - threshold)) : 0
pensionBase = min(2000, ownEligibleRetainedPensionIncome)
```

Use the published maximum, threshold and 15% coefficient directly. The whole-dollar published zero-claim
cutoffs are reference figures, not extra YAML parameters. For continuous inputs, `threshold + maximum / 0.15`
is the exact zero: 2020, 2022 and 2023 give respectively 89,421⅓, 92,479⅓ and 98,308⅓. These are arithmetic
checks of the published formula, not estimated input values. Do not interpolate between rounded endpoints.

The remaining keys are evidence-backed rule selections, not dollar parameters:

| Key and value, every year 2019–2024 | Evidence location and meaning |
| --- | --- |
| `provisionalRules: false` | Final annual T1, worksheet and S2 publications above; no future-year carry-forward assumption is used. |
| `age.program: age-net-income` | Each year's worksheet line 30100 computes maximum less 15% of net income above its threshold, floored at zero. |
| `pension.program: federal-pension-eligible` | Each year's retirement table plus worksheet line 31400 implements the receipt classifications below and a $2,000 cap. |
| `transfer: schedule2-unused-base` | Each year's ordinary and Quebec-resident S2, lines 1/3/6/7 and the final adjusted-income subtraction; details below. |

### Pension eligibility, each calendar year 2019–2024

The same-year guide retirement tables and worksheet line 31400 locations above independently establish the
following classifications. The 2019/2020 tables include explicit eligibility columns; the 2021–2024 tables
route qualifying RRIF receipts to line 11500, which enters the line 31400 worksheet. Their T4RSP box-16
footnotes and the worksheet's calculation line 7 supply the annuity rule.

| Supported input | Under 65 at December 31 | At least 65 at December 31 | Figure location in every year's sources |
| --- | --- | --- | --- |
| `rppLifetime` | Eligible | Eligible | Guide retirement table, T3 box 31 / T4A box 016, no age condition; retained lifetime RPP benefits are the supported category. |
| `rrif` | Eligible only for a qualifying receipt because of the spouse's/common-law partner's death (`survivorEligible`) | Eligible | Guide retirement table, T4RIF boxes 16/22; age-or-death conditions. The 2019/2020 tables also mention box 20. |
| `rrspAnnuity` | Eligible only for the same qualifying survivor condition | Eligible | Guide T4RSP box 16 row; worksheet line 31400 calculation line 7 expressly tests December 31 age or spouse/partner death. |
| `rrspWithdrawal` | Ineligible | Ineligible | Guide T4RSP box 22 row: 2019/2020 show no eligibility; 2021–2024 give it no annuity eligibility footnote. Worksheet calculation line 7 includes box 16 only. |

For all six years, worksheet line 31400 calculation line 4 excludes amounts transferred from RRIF/PRPP
receipts into another registered plan or annuity. Inputs must be the retained receipts after these rollovers,
as in #17. The worksheet also removes treaty-exempt foreign pension amounts and US IRA amounts; those are
outside the supported domestic inputs. No new survivor election is required for the supported credit
classification: the flag attests to the source of the receipt. Claimant age is the recipient of that receipt's
own year-end age. The historical slip tables contain additional categories; these blocks do not expand the
engine's receipt vocabulary.

## Spouse transfer: exact formula and annual mappings

Each year's S2 permits unused **credit bases** to transfer. Donor age and pension amounts appear at S2
lines 1 and 3; line 6 pools transferable amounts. For the supported age/pension pool:

```text
pool = donorAgeBase + donorPensionBase
equivalentIncome = donorTaxableIncome                  if within the first federal bracket
                 = donorFederalBracketTax / creditRate otherwise
capacity = max(0, equivalentIncome - donorBPA - designatedPriorCreditBases - donorTuitionUsed)
transferBase = max(0, pool - capacity)
recipientRelief = creditRate * transferBase, limited by recipient federal tax capacity
```

S2's wider pool also lists the infirm-child caregiver, disability and designated current-year tuition amounts.
Those entries are not new senior parameters. The current senior input contract has no tuition/disability
claim fields; their terms are zero in the examples here. Preserve any separately supported transferable bases
when integrating a shared pool.

The effective periods match the six calendar-year rows above. These are existing tax inputs read by the
transfer stage, outside the `seniorCredits` block:

| Year | First-bracket limit / credit rate | S2 line 7: bracket-tax T1 line, ordinary / QC | S2 subtraction of BPA, prior bases and tuition, ordinary / QC | Source locations |
| --- | --- | --- | --- | --- |
| 2019 | 47,630 / 15% | 43 / 46 | S2 line 8 explicitly lists return lines; Schedule 11 line 11 supplies tuition used | Ordinary/QC S2 p.1 lines 7–9; ordinary/QC T1 pp.6–7 |
| 2020 | 48,535 / 15% | 70 / 71 | S2 line 8 explicitly lists return lines; Schedule 11 line 16 supplies tuition used | Ordinary/QC S2 p.1 lines 7–9; ordinary T1 pp.5–6; QC T1 p.6 |
| 2021 | 49,020 / 15% | 73 / 74 | BPA line 30000 + T1 subtotal 94 / 98 + tuition line 32300 | Ordinary/QC S2 p.1 lines 7–12; ordinary/QC T1 p.6 |
| 2022 | 50,197 / 15% | 73 / 74 | BPA line 30000 + T1 subtotal 94 / 98 + tuition line 32300 | Ordinary/QC S2 p.1 lines 7–12; ordinary/QC T1 p.6 |
| 2023 | 53,359 / 15% | 75 / 76 | BPA line 30000 + T1 subtotal 96 / 100 + tuition line 32300 | Ordinary/QC S2 p.1 lines 7–12; ordinary/QC T1 p.6 |
| 2024 | 55,867 / 15% | 81 / 82 | BPA line 30000 + T1 subtotal 102 / 106 + tuition line 32300 | Ordinary/QC S2 p.1 lines 7–12; ordinary/QC T1 p.6 |

For 2019, ordinary S2 line 8 lists 30000, 30800, 31000, 31200, 31217, 31220, 31240, 31260, 31270,
31285 and 31300. The Quebec-resident variant additionally lists 31205, 31210 and 31215 (QPIP).
For 2020 both lists add 31350 (digital news subscription expenses). For 2021–2024 those components are
represented by the designated T1 subtotal above. In the current engine, the relevant supported prior bases
are base CPP/QPP, EI, QPIP and the Canada employment amount, represented by `fEmpFull / creditRate`.
The pension-income credit is outside that prior subtotal. Use uncapped prior credit bases; taking only the
credit dollars personally used would change donor capacity. The S2 instructions also do not subtract the
spouse amount, incoming spouse transfers or dividend credits at this step.

For completeness, the donor BPA is read from the year's existing `basicPersonalAmount`. Its published
parameters are below; these are dependency checks, not additions to the senior block. Sources are each
year's T1 line 30000 and worksheet line 30000 at the pages in the source map.

| Year | Maximum | Minimum | Net-income taper starts | Taper ends | Canada employment maximum, T1 line 31260 p.6 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2019 | 12,069 | 12,069 | None: fixed amount | None | 1,222 |
| 2020 | 13,229 | 12,298 | 150,473 | 214,368 | 1,245 |
| 2021 | 13,808 | 12,421 | 151,978 | 216,511 | 1,257 |
| 2022 | 14,398 | 12,719 | 155,625 | 221,708 | 1,287 |
| 2023 | 15,000 | 13,520 | 165,430 | 235,675 | 1,368 |
| 2024 | 15,705 | 14,156 | 173,205 | 246,752 | 1,433 |

**Existing dependency discrepancy:** `data/years/2023/federal.yaml` currently has BPA `min: 13521`.
The [official 2023 worksheet](../2023/sources/196-fed-worksheet.txt), p.3 line 30000, states **13,520**.
No data is changed in this research pass. This needs a separate correction decision with independent review;
do not copy the existing minimum into an independent expected-value calculation.

All twelve historical S2s retain the same relationship condition: a separation due to relationship breakdown
lasting at least 90 days and including December 31 prevents a transfer. They allow using the donor's filed
figures or figures calculated as if the donor filed. No recipient age-65 or own-pension requirement is added
by S2. Determine the donor's age entitlement from the donor's income; do not taper it again using the
recipient's income or cap an incoming pension base at the recipient's own $2,000 limit. These conclusions
follow the S2 line 1/3 pool and its final subtraction. Federal Quebec-resident S2 is still a base transfer;
it is separate from Quebec provincial credit transfers. Keep the existing federal abatement ordering.

## Rule-shape differences by year and program decision

| Year | Difference from the 2025 implementation's inputs or paper presentation | Implementation decision |
| --- | --- | --- |
| 2019 | Lower age maximum/threshold; 15% credit rate. S2 combines BPA/prior credits/tuition in one line and repeats the full age amount for low net income. BPA is fixed, rather than income-phased. | Same three senior program IDs. Age numbers and tax rate are data; existing BPA schema accepts a scalar. S2's explicit subtraction is algebraically the same unused-base formula. |
| 2020 | Lower indexed age values; 15% credit rate. S2 still uses the combined subtraction; digital-news expenses join its prior-credit list. BPA is phased. | Same IDs and YAML structure. Existing engine has no digital-news input; adding that credit later must honor each year's S2 prior-credit list. No new senior formula is needed. |
| 2021 | Lower indexed age values; 15% credit rate. S2 separates BPA, the designated prior subtotal and tuition into lines 8–10, with adjusted income at line 12. | Same IDs. This is a presentation change to the same calculation; the age condition expressed by birth year still means 65 at December 31. |
| 2022 | Lower indexed age values; 15% credit rate; same S2 shape as 2021. | Same IDs; data-only senior back-fill. |
| 2023 | Lower indexed age values; 15% credit rate; T1 subtotal line numbers change. | Same IDs; data-only senior back-fill. Resolve the separate existing BPA-minimum discrepancy above. |
| 2024 | Lower indexed age values; 15% credit rate; T1 subtotal line numbers change again. | Same IDs; data-only senior back-fill. |

There is no year within 2019–2024 requiring a new `program` ID for these supported age, pension or transfer
paths. The 2025 annual credit rate of 14.5% belongs to the existing federal tax data; historical credits and
the S2 tax-to-base conversion use 15%. The age **reduction** remains 15% even when the credit rate changes.
The 2025 key `minimumRrifAge` also controls `rrspAnnuity`; keep its name unchanged in the historical blocks.

## Ready-to-paste blocks

These reproduce the exact key names, nesting and transfer scalar in
[`data/years/2025/federal.yaml`](../../../data/years/2025/federal.yaml). The implementing coder must add the
corresponding official URLs to each year's `sources` list. No estimated marker or provisional assumption is
needed for any block.

### 2019

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7494, threshold: 37790, reductionRate: 0.15}
  pension: {program: federal-pension-eligible, params: {minimumRrifAge: 65, maximum: 2000}}
  transfer: schedule2-unused-base
```

### 2020

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7637, threshold: 38508, reductionRate: 0.15}
  pension: {program: federal-pension-eligible, params: {minimumRrifAge: 65, maximum: 2000}}
  transfer: schedule2-unused-base
```

### 2021

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7713, threshold: 38893, reductionRate: 0.15}
  pension: {program: federal-pension-eligible, params: {minimumRrifAge: 65, maximum: 2000}}
  transfer: schedule2-unused-base
```

### 2022

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7898, threshold: 39826, reductionRate: 0.15}
  pension: {program: federal-pension-eligible, params: {minimumRrifAge: 65, maximum: 2000}}
  transfer: schedule2-unused-base
```

### 2023

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 8396, threshold: 42335, reductionRate: 0.15}
  pension: {program: federal-pension-eligible, params: {minimumRrifAge: 65, maximum: 2000}}
  transfer: schedule2-unused-base
```

### 2024

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 8790, threshold: 44325, reductionRate: 0.15}
  pension: {program: federal-pension-eligible, params: {minimumRrifAge: 65, maximum: 2000}}
  transfer: schedule2-unused-base
```

## 2024-to-2025 continuity check

The checked 2025 baseline is the production block linked above, supported by the cached
[2025 worksheet](../138-senior-credit-rules/sources/federal-worksheet-2025.txt),
[2025 T1](../138-senior-credit-rules/sources/federal-t1-2025.txt),
[2025 S2](../138-senior-credit-rules/sources/federal-s2-2025.txt),
[Quebec-resident 2025 S2](../138-senior-credit-rules/sources/federal-qc-s2-2025.txt) and
[2025 pension eligibility chart](../2025/sources/seniors-pension.txt).

| Input | 2024 official filing value | 2025 production value | Check |
| --- | ---: | ---: | --- |
| Age maximum | 8,790 | 9,028 | Increase of 238; use the published amounts. |
| Age threshold | 44,325 | 45,522 | Increase of 1,197; use the published thresholds. |
| Age gate / RRIF-annuity gate | 65 / 65 | 65 / 65 | Unchanged; survivor exception unchanged for supported receipts. |
| Age reduction rate | 15% | 15% | Unchanged. |
| Pension maximum | 2,000 | 2,000 | Unchanged. |
| First-bracket limit / credit rate | 55,867 / 15% | 57,375 / 14.5% | Existing tax-data dependency; S2 line 7 uses the year's own limit and divisor. |
| S2 prior subtotal, ordinary / QC | T1 102 / 106 | T1 96 / 100 | Same supported components; line numbers changed. |
| Senior program IDs / provisional status | As above / false | Same / false | No new program or provisional rules needed. |

## Independent arithmetic for the implementing coder

These calculations apply the cited paper formulas directly; they are not engine snapshots or replacement
goldens. Separate future cases still need each year's boundaries, receipt classification and transfer paths.

For each year, consider a 65-year-old donor with net income and taxable income both **20,000**, including at
least **2,000** of eligible retained pension receipts. The remaining income is other taxable income, with no
employment/payroll credits, tuition, disability or other transferable amounts. The donor receives the full
age amount and full BPA. S2 capacity is `20,000 - BPA`; the receiving eligible spouse has sufficient tax
capacity and no own pension claim. The spouse may be under 65.

| Year | Age base at threshold + 1,000: `maximum - 150` | Donor S2 capacity | Transfer base: `maximum + 2,000 - capacity` | Recipient federal relief at 15%, before Quebec abatement |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 7,344 | 7,931 | 1,563 | 234.45 |
| 2020 | 7,487 | 6,771 | 2,866 | 429.90 |
| 2021 | 7,563 | 6,192 | 3,521 | 528.15 |
| 2022 | 7,748 | 5,602 | 4,296 | 644.40 |
| 2023 | 8,246 | 5,000 | 5,396 | 809.40 |
| 2024 | 8,640 | 4,295 | 6,495 | 974.25 |

The age-at-threshold-plus-1,000 column is a separate single-person taper check, not the donor's income in the
transfer example. At every year's pension cap, the gross federal pension credit is `2,000 × 15% = 300`.
An eligible 1,600 RRIF or RRSP annuity gives a base of 1,600 and gross credit 240 at 65; at 64 without the
qualifying survivor condition it gives zero. Ordinary RRSP withdrawals remain ineligible at either age;
retained lifetime RPP income remains eligible at either age. Recipient relief is always non-refundable.

Future targeted cases should cover ages 64/65, the net-income threshold and exact zero boundary, pension
receipts below/at/above the cap, both survivor classifications, zero/partial/full unused transfers, both
directions, donor payroll-credit capacity, the first-bracket S2 branch, and federal Quebec-resident ordering.
Use each year's own data; do not reuse 2025's 14.5% rate or its age thresholds.

## Estimates, gaps and questions

- **Estimates:** none. Every proposed parameter comes from the year's final CRA forms or guide.
- **Unsourced requested parameters:** none. Both federal S2 variants were checked for every year.
- **Rule-shape questions:** none within the supported receipt and household contract; all six blocks can use
  the existing IDs. Full historical application coverage still depends on the other jurisdictions' research
  and the implementation PR's independent tests and goldens.
- **Separate dependency decision:** confirm and route the pre-existing 2023 BPA-minimum discrepancy above.
  It is documented with official evidence and remains unchanged here.
