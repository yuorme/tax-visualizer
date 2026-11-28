# #199 research: federal OAS, recovery tax and CPP/QPP income, 2019–2024

Research only, 2026-11-28. Class: **Data**. Collector: **Codex Sol (`gpt-6.1-sol`), effort `xhigh`**,
as dispatched. No application data, engine, schema, tests or goldens change in this pass.
The implementation remains a separate PR. GIS and the Allowance (#203) are outside this research.

## Implementation decision

**Regular monthly OAS, its recovery and entered CPP/QPP retirement receipts fit the current
`oas-current-year-recovery` program in every year, within the existing input contract.** July 2022 needs
different quarterly data, not an engine date check: duplicate the ordinary monthly amount in both age
columns before July, then use the two published amounts from July onward. There is no 75+ premium in
2019–2021 or January–June 2022. The current monthly lookup already expresses that distinction.

There are two qualifications an implementer must preserve:

- **2020 and 2021 had separate one-time payments.** Their eligibility and tax treatment cannot be encoded
  by increasing `quarterlyMonthly`. Automatic coverage needs separate program ids and output handling;
  the YAML below covers recurring pensions only. See the payment findings below before claiming full coverage.
- **2020 and 2021 line 23500 includes CRB repayment before OAS recovery.** The existing contract has no
  identified CRB input. The ordinary OAS formula is valid when that repayment is zero, as well as the other
  unsupported adjustments already excluded by #18. Supporting nonzero CRB repayment needs another program path.

The [#18 contract](../18-oas-cpp.md#contract-and-assumptions) remains the boundary: explicit full-resident OAS
opt-in, age and birth month, commencement at 65, no deferral, partial pensions, arrears or death adjustments.
CPP/QPP is entered annual gross retirement income; the engine does not calculate pension entitlement.

## Source map and locations

All new extracts were made with `npm run fetch-source`; their headers and each year's `INDEX.md` preserve
the official URL, retrieval date and original hash. Existing caches were checked first. The existing
`237-fed-t1-*` extracts omit the income pages, so new extracts retain those pages without altering that cache.
PDF page numbers below count from the first sheet. No secondary sources were needed.

For every quarterly amount below, the figure location is the **maximum monthly amount** column of the
**Old Age Security** table, on the row named **Old Age Security pension**. Before July 2022 there is one
row, labelled at age 65; from July there are separate 65–74 and 75-and-over rows. In 2024 this is **Table 5**.
The links in each row identify the exact source file, not a later table carried backward.

### Every quarterly monthly amount and its effective date

Amounts are Canadian dollars per month, before recovery. Each row applies through the end of that quarter.
Before July 2022, the same published pension applies to both structural age columns; the duplicate is not
a calculated 10% increase or an estimate.

| Year | Effective date | Through | 65–74 | 75+ | Official ESDC source extract |
| --- | --- | --- | ---: | ---: | --- |
| 2019 | 2019-01-01 | 2019-03-31 | 601.45 | 601.45 | [Q1](../2019/sources/199-fed-oas-q1.txt) |
| 2019 | 2019-04-01 | 2019-06-30 | 601.45 | 601.45 | [Q2](../2019/sources/199-fed-oas-q2.txt) |
| 2019 | 2019-07-01 | 2019-09-30 | 607.46 | 607.46 | [Q3](../2019/sources/199-fed-oas-q3.txt) |
| 2019 | 2019-10-01 | 2019-12-31 | 613.53 | 613.53 | [Q4](../2019/sources/199-fed-oas-q4.txt) |
| 2020 | 2020-01-01 | 2020-03-31 | 613.53 | 613.53 | [Q1](../2020/sources/199-fed-oas-q1.txt) |
| 2020 | 2020-04-01 | 2020-06-30 | 613.53 | 613.53 | [Q2](../2020/sources/199-fed-oas-q2.txt) |
| 2020 | 2020-07-01 | 2020-09-30 | 613.53 | 613.53 | [Q3](../2020/sources/199-fed-oas-q3.txt) |
| 2020 | 2020-10-01 | 2020-12-31 | 614.14 | 614.14 | [Q4](../2020/sources/199-fed-oas-q4.txt) |
| 2021 | 2021-01-01 | 2021-03-31 | 615.37 | 615.37 | [Q1](../2021/sources/199-fed-oas-q1.txt) |
| 2021 | 2021-04-01 | 2021-06-30 | 618.45 | 618.45 | [Q2](../2021/sources/199-fed-oas-q2.txt) |
| 2021 | 2021-07-01 | 2021-09-30 | 626.49 | 626.49 | [Q3](../2021/sources/199-fed-oas-q3.txt) |
| 2021 | 2021-10-01 | 2021-12-31 | 635.26 | 635.26 | [Q4](../2021/sources/199-fed-oas-q4.txt) |
| 2022 | 2022-01-01 | 2022-03-31 | 642.25 | 642.25 | [Q1](../2022/sources/199-fed-oas-q1.txt) |
| 2022 | 2022-04-01 | 2022-06-30 | 648.67 | 648.67 | [Q2](../2022/sources/199-fed-oas-q2.txt) |
| 2022 | 2022-07-01 | 2022-09-30 | 666.83 | 733.51 | [Q3](../2022/sources/199-fed-oas-q3.txt) |
| 2022 | 2022-10-01 | 2022-12-31 | 685.50 | 754.05 | [Q4](../2022/sources/199-fed-oas-q4.txt) |
| 2023 | 2023-01-01 | 2023-03-31 | 687.56 | 756.32 | [Q1](../2023/sources/199-fed-oas-q1.txt) |
| 2023 | 2023-04-01 | 2023-06-30 | 691.00 | 760.10 | [Q2](../2023/sources/199-fed-oas-q2.txt) |
| 2023 | 2023-07-01 | 2023-09-30 | 698.60 | 768.46 | [Q3](../2023/sources/199-fed-oas-q3.txt) |
| 2023 | 2023-10-01 | 2023-12-31 | 707.68 | 778.45 | [Q4](../2023/sources/199-fed-oas-q4.txt) |
| 2024 | 2024-01-01 | 2024-03-31 | 713.34 | 784.67 | [Q1](../2024/sources/199-fed-oas-q1.txt) |
| 2024 | 2024-04-01 | 2024-06-30 | 713.34 | 784.67 | [Q2](../2024/sources/199-fed-oas-q2.txt) |
| 2024 | 2024-07-01 | 2024-09-30 | 718.33 | 790.16 | [Q3](../2024/sources/199-fed-oas-q3.txt) |
| 2024 | 2024-10-01 | 2024-12-31 | 727.67 | 800.44 | [Q4](../2024/sources/199-fed-oas-q4.txt) |

### Remaining parameters read by the 2025 program

| Exact key | Value and applicability | Source file and figure/section location |
| --- | --- | --- |
| `program` | `oas-current-year-recovery`, all six years for the supported recurring-pension contract | Repository `src/engine/public-pensions.ts`: monthly lookup and recovery functions; this identifier is an implementation choice, not a statutory value. |
| `params.minimumAge` | `65`, throughout 2019–2024 | [OAS Act s. 3(1)(c)(ii)](../2019/sources/199-fed-eligibility-act.txt), age condition; all six years' quarterly OAS rows also identify age 65. |
| `params.increasedAge` | `75`, operative from 2022-07-01; dormant with equal columns before that date | [OAS Act s. 7.1(5)](../2022/sources/199-fed-age75-act.txt), full monthly pension for persons 75 or older; July 2022 Q3 publishes the first two age rows. Keeping `75` earlier does not assert an earlier premium. |
| `params.effectiveMonthOffset` | `1`, OAS commencement after the 65th birthday throughout; age-75 transition after that birthday from July 2022 | [OAS Act s. 8(1)–(2)](../2019/sources/199-fed-commencement-act.txt), commencement and earliest eligibility; [Service Canada first payment](../2026/sources/oas-receiving.txt), opening paragraph. For 75+, [s. 7.1(5)](../2022/sources/199-fed-age75-act.txt) expressly specifies the following month. |
| `params.quarterlyMonthly` | The four pairs for the selected year in the table above | Each linked quarterly source's OAS maximum-monthly column; chronological calendar quarters. |
| `params.recoveryThreshold` | Annual amounts in the next table, effective January 1 through December 31 of each tax year | The selected year's T1 worksheet line 23500 and T4155 calculation chart. |
| `params.recoveryRate` | `0.15`, throughout all six calendar years | Every linked worksheet's OAS multiplication line and T4155's recovery chart, multiplier `15%`. |
| `cppQpp` input, outside YAML | Actual annual gross retirement receipts, included once, no modelled entitlement limit, rate, election or age condition | Each year's T1 page 3, line 11400, and income guide line 11400; detailed locations below. |

The cached Act is the current consolidation, with explicit historical commencement in s. 7.1(5).
Section 8's amendment list ends in 2012. These sources support the existing no-deferral contract, not a claim
that application approval, residence and arrears can always be inferred from age alone.

### Recovery threshold, rate, deduction and liability

The following are **tax-year** thresholds, not the previous-income-year threshold used to withhold from
monthly cheques. They do not change in July. Each worksheet both deducts the repayment at line 23500 and
places it in tax payable at line 42200. T4155 corroborates the annual threshold and 15% but is a
**non-resident** guide; its treaty and non-resident-tax offsets must not replace the resident T1 worksheet.
In particular, its chart multiplies the capped recovery by **75%** at line 10 to account for non-resident
tax; the resident T1 calculation has no such multiplier.

| Tax year, effective Jan 1–Dec 31 | `recoveryThreshold` | Resident T1 worksheet location | T4155 independent location |
| --- | ---: | --- | --- |
| 2019 | 77580 | [Worksheet](../2019/sources/199-fed-worksheet.txt), PDF p. 2, line 23500 chart: lines 16–19 and 21 | [T4155](../2019/sources/199-fed-t4155.txt), PDF p. 9, printed p. 18, “Calculating OAS recovery tax,” lines 2, 4 and 9 |
| 2020 | 79054 | [Worksheet](../2020/sources/199-fed-worksheet.txt), PDF p. 2, line 23500 chart: lines 27–30 and 33 | [T4155](../2020/sources/199-fed-t4155.txt), PDF p. 10, printed p. 19, same chart, lines 2, 4 and 9 |
| 2021 | 79845 | [Worksheet](../2021/sources/199-fed-worksheet.txt), PDF pp. 2–3, line 23500 chart: lines 29–32 and 35 | [T4155](../2021/sources/199-fed-t4155.txt), PDF p. 10, printed p. 20, same chart, lines 2, 4 and 9 |
| 2022 | 81761 | [Worksheet](../2022/sources/199-fed-worksheet.txt), PDF p. 2, line 23500 chart: lines 16–19 and 21 | [T4155](../2022/sources/199-fed-t4155.txt), PDF p. 10, printed p. 20, same chart, lines 2, 4 and 9 |
| 2023 | 86912 | [Worksheet](../2023/sources/199-fed-worksheet.txt), PDF p. 2, line 23500 chart: lines 16–19 and 21 | [T4155](../2023/sources/199-fed-t4155.txt), PDF p. 10, printed p. 20, same chart, lines 2, 4 and 9 |
| 2024 | 90997 | [Worksheet](../2024/sources/199-fed-worksheet.txt), PDF p. 2, line 23500 chart: lines 16–19 and 21 | [T4155](../2024/sources/199-fed-t4155.txt), PDF p. 10, “Calculating OAS recovery tax,” lines 2, 4 and 9 |

Within the #18 contract, let `G` be actual regular OAS received during the calendar year and `N` be income
before the recovery deduction, including OAS and CPP/QPP. Every year's OAS component reduces to:

```text
R = min(G, 0.15 * max(0, N - recoveryThreshold))
net income includes the line 23500 deduction R
tax payable includes R once at line 42200
```

The full worksheets cap repayment at OAS plus net federal supplements, less recovered overpayments, and
adjust income for EI repayment, UCCB, RDSP and associated repayments. Those remain outside this research's
input contract. No additional tax is inferred from withholding. T4155's “What is the purpose of this return”
section distinguishes the current year's assessment from withholding for the following July–June period.

**Additional 2020–2021 path:** the 2020 worksheet lines 10–16 calculate CRB repayment; lines 23–26 subtract
it and EI repayment before applying the OAS threshold. The 2021 worksheet lines 10–18 calculate CRB
repayment; lines 25–28 subtract both repayments before OAS recovery. The 2021 calculation also removes
CRB amounts the recipient was not entitled to receive before calculating the CRB repayment. These are
real formula differences from 2025. They vanish for inputs with no CRB repayment. Do not guess CRB from
`oth`, or treat the combined line 23500 total as OAS recovery. If CRB is added to the supported contract,
use explicit inputs and a new recovery program id, with distinct 2020/2021 CRB calculation paths; replacing
only `recoveryThreshold` would be insufficient. The 2022 worksheet no longer has that CRB block.

For a future implementation, the exact extra arithmetic in those two cached worksheets is:

```text
A = line 23400 - UCCB income - RDSP income + UCCB repayment + RDSP repayment
2020: B = CRB received, box 202 of all T4A slips
2021: B = CRB received, box 202, minus included amounts not entitled to receive
C = min(B, 0.50 * max(0, A - B - 38000))
OAS recovery income = A - EI repayment - C
OAS recovery = min(receipt cap, 0.15 * max(0, OAS recovery income - OAS threshold))
line 23500 / line 42200 = OAS recovery + EI repayment + C
```

The **38000** CRB threshold and **0.50** rate are printed on 2020 worksheet p. 2 and 2021 worksheet p. 2.
They are not OAS thresholds or additional fields accepted by the present `publicPensions` schema.

The quarterly ESDC footnotes corroborate each starting threshold. Their upper recovery cutoffs vary across
quarters and age bands; they are not extra YAML parameters. For a current-year receipt model, full recovery
begins at `threshold + actual G / 0.15`, which also handles someone starting OAS partway through the year.

## CPP/QPP retirement receipts and net income, by year

All six T1 forms put OAS at line 11300, from T4A(OAS) box 18, and CPP/QPP at line 11400, from T4A(P) box 20.
Both feed total income at line 15000 and then net income at lines 23400/23600. Neither is excluded from
the OAS recovery base. There is no historical CPP/QPP dollar maximum to insert into `publicPensions`:
`cppQpp` represents actual entered receipts, not a pension calculated from maximum published entitlement.

| Calendar year | Official income-guide location | T1 route into net income |
| --- | --- | --- |
| 2019 | [Guide](../2019/sources/199-fed-income-guide.txt), PDF/printed p. 18, line 11400 | [T1](../2019/sources/199-fed-t1.txt), PDF p. 3 lines 11300/11400/15000; p. 4 lines 23400/23500/23600 |
| 2020 | [Guide](../2020/sources/199-fed-income-guide.txt), PDF/printed p. 14, line 11400 | [T1](../2020/sources/199-fed-t1.txt), PDF p. 3 lines 11300/11400/15000; p. 4 lines 23400/23500/23600 |
| 2021 | [Guide](../2021/sources/199-fed-income-guide.txt), PDF/printed p. 12, line 11400 | [T1](../2021/sources/199-fed-t1.txt), PDF p. 3 lines 11300/11400/15000; p. 4 lines 23400/23500/23600 |
| 2022 | [Guide](../2022/sources/199-fed-income-guide.txt), PDF/printed p. 12, line 11400 | [T1](../2022/sources/199-fed-t1.txt), PDF p. 3 lines 11300/11400/15000; p. 4 lines 23400/23500/23600 |
| 2023 | [Guide](../2023/sources/199-fed-income-guide.txt), PDF/printed p. 11, line 11400 | [T1](../2023/sources/199-fed-t1.txt), PDF p. 3 lines 11300/11400/15000; p. 4 lines 23400/23500/23600 |
| 2024 | [Guide](../2024/sources/199-fed-income-guide.txt), PDF/printed p. 12, line 11400 | [T1](../2024/sources/199-fed-t1.txt), PDF p. 3 lines 11300/11400/15000; p. 4 lines 23400/23500/23600 |

The forms identify the gross taxable benefit even if tax was withheld. Enter retirement benefits once,
additional to `oth`; do not add T4A(P) component boxes again to box 20. Payroll contribution elections remain
independent of receipt input. Nothing in these six years requires a new `cppQpp` rule id for ordinary
retirement income. OAS and CPP/QPP also remain outside the federal pension-income amount: the worksheets'
line 31400 calculations use eligible lines 11500/11600/12900, not lines 11300/11400.

The income guides describe lump-sum arrears: the full payment is reported in the receipt year, while CRA
may calculate tax on eligible prior-year portions separately when that is favourable. That treatment is
not an entitlement or tax calculation the existing annual retirement-receipts input can reconstruct.
Retain the contract's arrears limitation rather than implying historical back-allocation is implemented.

## Rule-shape differences and implementation consequences

### 2019: ordinary pension only

There is one OAS amount per quarter for all eligible ages. Both YAML columns must contain that published
amount. There is no 75+ enhancement and no need for a new program id under the recurring-pension contract.
The 2019 worksheet has the ordinary 15% current-year recovery structure.

### 2020: recurring pension plus a separate tax-free payment

[ESDC's official one-time-payment dataset description](../2020/sources/199-fed-oas-one-time.txt), introductory
description and payment-timing paragraphs, states the **$300** OAS payment, eligibility in **June 2020**,
initial payment in the **week of July 6, 2020**, and a retroactive-eligibility wave on **September 30, 2020**.
It identifies the payment as tax-free. Only the OAS component is considered here.

This differs from 2025 and cannot be represented as ordinary OAS income. For automatic inclusion, create a
separate program id for the one-time tax-free OAS payment: $300 cash, no addition to taxable/net income or
the OAS recovery cap. Under the existing full-year/no-deferral assumptions, June pension eligibility means
year-end age above 65, or age 65 with birth month January–May. A June 65th birthday starts OAS in July and
does not meet that June condition. This is an implementation interpretation of the existing month contract;
actual retroactive eligibility would need an input beyond it. Keep the separate CRB limitation above.

### 2021: no monthly 75+ premium; a separate taxable older-seniors grant

[ESDC's 2022–2023 transfer-payment report](../2021/sources/199-fed-older-seniors.txt), section
“One-time Payment for Older Seniors (formerly Additional Support for Canadian Seniors),” under
“Purpose and objectives,” states a **one-time taxable $500** payment issued in **August 2021**.
The claimant had to be eligible for OAS in **June 2021** and at least **75 by June 30, 2022**
(equivalently, born on or before June 30, 1947). It was not limited to people already 75 in 2021.
The same section's results describe later payments for retroactively eligible pensioners.

[CRA's T4A instructions](../2021/sources/199-fed-t4a.txt), **code 205**, direct this payment to **line 13000**.
This is separate from T4A(OAS) box 18 / line 11300. Consequently, under the resident worksheet, the grant
increases taxable income and the recovery-income base, but does not increase the OAS-receipts repayment cap.

For automatic coverage, use a separate taxable-grant program id and output amount. With 2021 year-end age
and month, the birth cutoff selects age at least 75, plus age 74 born January–June, subject to the June OAS
condition. Do not encode the $500 as three months of higher OAS or set `increasedAge: 74`: neither would
represent the claimant rule or the cap. Within the current interface, an explicitly entered $500 in `oth`
can model a grant actually received; it does not automatically award it. Avoid adding it twice when a
future grant input/program is introduced. Keep the separate CRB limitation above.

### 2022: the permanent 75+ increase starts July 1

[OAS Act s. 7.1(5)](../2022/sources/199-fed-age75-act.txt) makes the **10%** full-monthly-pension increase
effective with the payment quarter beginning **July 1, 2022**, for months after the month the person turns 75.
The corresponding Q3 and Q4 tables directly publish the higher amounts, including monthly-cent rounding.

**Exact required change to current-program data:** Q1 is `[642.25, 642.25]`; Q2 is `[648.67, 648.67]`;
Q3 is `[666.83, 733.51]`; Q4 is `[685.50, 754.05]`. Keep `increasedAge: 75` and
`effectiveMonthOffset: 1`. No new program id or engine date parameter is needed for this change because
the implementation selects both quarter and age band for each month. Do not apply a 10% annual multiplier.

For a person already over 75, or turning 75 in June, the first higher receipt is July. Someone turning 75
in July receives ordinary OAS for July and higher OAS from August. Someone turning 75 in December gets
no higher payment in 2022. Retroactive receipt of the 2021 grant is outside the existing arrears contract;
the grant is not a new recurring 2022 pension amount.

### 2023–2024: same recurring rule shape as 2025

Both age bands apply for every quarter, with the usual month-after-birthday transition and current-year
recovery. Only published amounts and the annual threshold change. There is no new program id needed.

## Ready-to-paste recurring-pension YAML

These blocks use **2025's exact `publicPensions` key structure**. Add the selected year's four ESDC quarterly
URLs, resident worksheet URL and income-guide URL from the linked cache headers to the existing top-level
`sources` list; retain the other sources. The Act/timing links above supply the shared timing rules.
Do not replace the file's existing `sources` list with only these references.

The 2020 and 2021 blocks are deliberately labelled recurring-only: they do not implement the separate
one-time grants or the unsupported CRB-repayment path. These are scope limitations, not uncertain amounts.

### 2019

```yaml
publicPensions:
  program: oas-current-year-recovery
  params:
    minimumAge: 65
    increasedAge: 75
    effectiveMonthOffset: 1
    quarterlyMonthly:
      - [601.45, 601.45]
      - [601.45, 601.45]
      - [607.46, 607.46]
      - [613.53, 613.53]
    recoveryThreshold: 77580
    recoveryRate: 0.15
```

### 2020, recurring only

```yaml
# Separate $300 tax-free OAS payment and any CRB repayment need their own handling.
publicPensions:
  program: oas-current-year-recovery
  params:
    minimumAge: 65
    increasedAge: 75
    effectiveMonthOffset: 1
    quarterlyMonthly:
      - [613.53, 613.53]
      - [613.53, 613.53]
      - [613.53, 613.53]
      - [614.14, 614.14]
    recoveryThreshold: 79054
    recoveryRate: 0.15
```

### 2021, recurring only

```yaml
# Separate $500 taxable older-seniors grant and any CRB repayment need their own handling.
publicPensions:
  program: oas-current-year-recovery
  params:
    minimumAge: 65
    increasedAge: 75
    effectiveMonthOffset: 1
    quarterlyMonthly:
      - [615.37, 615.37]
      - [618.45, 618.45]
      - [626.49, 626.49]
      - [635.26, 635.26]
    recoveryThreshold: 79845
    recoveryRate: 0.15
```

### 2022

```yaml
publicPensions:
  program: oas-current-year-recovery
  params:
    minimumAge: 65
    increasedAge: 75
    effectiveMonthOffset: 1
    quarterlyMonthly:
      - [642.25, 642.25]
      - [648.67, 648.67]
      - [666.83, 733.51]
      - [685.50, 754.05]
    recoveryThreshold: 81761
    recoveryRate: 0.15
```

### 2023

```yaml
publicPensions:
  program: oas-current-year-recovery
  params:
    minimumAge: 65
    increasedAge: 75
    effectiveMonthOffset: 1
    quarterlyMonthly:
      - [687.56, 756.32]
      - [691.00, 760.10]
      - [698.60, 768.46]
      - [707.68, 778.45]
    recoveryThreshold: 86912
    recoveryRate: 0.15
```

### 2024

```yaml
publicPensions:
  program: oas-current-year-recovery
  params:
    minimumAge: 65
    increasedAge: 75
    effectiveMonthOffset: 1
    quarterlyMonthly:
      - [713.34, 784.67]
      - [713.34, 784.67]
      - [718.33, 790.16]
      - [727.67, 800.44]
    recoveryThreshold: 90997
    recoveryRate: 0.15
```

## Continuity and independent arithmetic for the implementing tests

These are arithmetic checks on the publications, not engine snapshots or replacement golden baselines.
Annual sums are `3 * (Q1 + Q2 + Q3 + Q4)`, using published monthly cents. “Older” means eligible for
the higher column throughout the year wherever that premium exists.

| Year | Full-year ordinary OAS | Full-year older OAS | Separate one-time payment included? |
| --- | ---: | ---: | --- |
| 2019 | 7271.67 | 7271.67 | No |
| 2020 | 7364.19 | 7364.19 | No; separate $300 cash if eligible |
| 2021 | 7486.71 | 7486.71 | No; separate $500 taxable grant if eligible |
| 2022 | 7929.75 | 8335.44 | No |
| 2023 | 8354.52 | 9189.99 | No |
| 2024 | 8618.04 | 9479.82 | No |

- 2022, June 75th birthday: `3 * (642.25 + 648.67 + 733.51 + 754.05) = 8335.44`.
  July birthday: `3*642.25 + 3*648.67 + 666.83 + 2*733.51 + 3*754.05 = 8268.76`.
  December birthday: `7929.75`, all ordinary amounts. These discriminate a July start from a full-year premium.
- 2024 at pre-recovery net income 100000: `(100000 - 90997) * .15 = 1350.45`, below either full-year cap.
  Full recovery starts at `90997 + 8618.04/.15 = 148450.60` for ordinary full-year receipts and
  `90997 + 9479.82/.15 = 154195.80` for older full-year receipts. Part-year receipt caps differ.
- [2024 Q4 Table 5](../2024/sources/199-fed-oas-q4.txt) is `[727.67, 800.44]`, exactly the
  [2025 Q1](../2025/sources/oas-q1.txt) and [Q2](../2025/sources/oas-q2.txt) pair already in 2025 data.
  [2025 Q3](../2025/sources/oas-q3.txt) is `[734.95, 808.45]` and
  [Q4](../2025/sources/oas-q4.txt) is `[740.09, 814.10]`: the existing data retains quarter-specific values.
- The threshold rises from the published 2024 **90997** to the published 2025 **93454** in
  [2025's worksheet p. 2](../2025/sources/oas-federal-worksheet.txt). The difference is 2457;
  `round(90997 * 1.027) = 93454` checks continuity with 2025 indexation but is not the source of either value.
  Age boundaries, month offset, rate, receipt cap and CPP/QPP inclusion continue unchanged.

## Estimates, gaps and implementation questions

**No estimated parameter values.** Every monthly amount, threshold and rate is stated officially. The
uniform pre-July-2022 amounts are copied into both age columns, not extrapolated. Annual totals and boundary
examples above are explicitly independent arithmetic; none is substituted for a published YAML parameter.

All requested recurring parameters were sourced. The retired one-time-payment landing page returned 404;
ESDC's official dataset/report and CRA's T4A instructions supply the relevant facts instead. There is no
unsourced amount being filled by a secondary source.

The implementing issue needs a scope decision on automatic inclusion of the **2020 $300** payment and
**2021 $500** grant, and whether CRB repayment remains explicitly unsupported. These decisions affect
coverage claims, not the sourced quarterly values. Do not silently imply that adding the six YAML blocks
models those additional paths. Later retroactive grant receipts also require explicit receipt-year inputs
if the no-arrears assumption is expanded. No GIS or Allowance parameters are proposed here.

The implementation PR should add separate historical golden cases and targeted correctness tests for
the pre-premium years, July 2022 start, birthday boundaries, per-person recovery thresholds/caps and
CPP/QPP inclusion, following #199 and the existing baseline lock. This research pass changes none of them.
