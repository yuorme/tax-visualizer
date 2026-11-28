# NS age and pension credits (#196) and seniors' supplements (#220), 2019–2024

Research only; checked **2026-11-28**. Class: **Data**. Requested collector assignment:
**Codex Sol (`gpt-6.1-sol`), `xhigh`**. The session does not expose its actual model ID.
Production YAML, engine, tests and goldens are unchanged. This note supplies implementation inputs and does
not complete either issue. Amounts are CAD; page numbers count PDF sheets unless identified as printed pages.
Source-cache headers and their annual `INDEX.md` rows contain official URLs, retrieval dates and original hashes.
Existing annual NS428s, worksheets, guides and NS(S2)s are reused rather than duplicated.

**Implementation finding:** every year from 2019 through 2024 needs a **new age program**, because the age
amount has two separately floored reductions using different income measures. The 2025 `age-net-income`
program cannot express it. The pension cap, unused-credit transfer, separate $1,000 age tax credit and GIS
tax-refund formula retain their 2025 shapes throughout this period. No mid-year parameter change was found.

## #196 — provincial age and pension credits

### Annual official evidence and effective dates

Each row applies for the full **January 1–December 31 tax year** beginning on its stated date. The worksheet's
line 58080 calculation supplies the age parameters, NS428 supplies the age gate and credit conversion, the
guide supplies the pension/residence and separate age-credit conditions, and NS(S2) supplies transfers.
The age worksheet's numeric boxes were checked against the original layout for 2019 and 2024; all six cached
worksheets were read. Final annual filing documents support `provisionalRules: false` in every year.

| Effective date | Age birth year or earlier | Worksheet: p.1, line 58080 | NS428: p.1 age / pension; p.4 separate age credit | Guide: pension / age tax credit sections |
| --- | ---: | --- | --- | --- |
| 2019-01-01 | 1954 | [2019 worksheet](../2019/sources/provincial-5003-d.txt), calculation lines 1–15 | [2019 NS428](../2019/sources/provincial-5003-c.txt), lines 2 / 11 / 85 | [2019 guide](../2019/sources/241-ns-guide.txt), pp.5 / 10, lines 58360 / 85 |
| 2020-01-01 | 1955 | [2020 worksheet](../2020/sources/provincial-5003-d.txt), calculation lines 1–15 | [2020 NS428](../2020/sources/provincial-5003-c.txt), lines 10 / 22 / 91 | [2020 guide](../2020/sources/241-ns-guide.txt), pp.4 / 8, lines 58360 / 91 |
| 2021-01-01 | 1956 | [2021 worksheet](../2021/sources/provincial-5003-d.txt), calculation lines 1–15 | [2021 NS428](../2021/sources/provincial-5003-c.txt), lines 10 / 22 / 94 | [2021 guide](../2021/sources/241-ns-guide.txt), pp.4 / 8, lines 58360 / 94 |
| 2022-01-01 | 1957 | [2022 worksheet](../2022/sources/provincial-5003-d.txt), calculation lines 1–15 | [2022 NS428](../2022/sources/provincial-5003-c.txt), lines 10 / 22 / 94 | [2022 guide](../2022/sources/241-ns-guide.txt), pp.4 / 8, lines 58360 / 94 |
| 2023-01-01 | 1958 | [2023 worksheet](../2023/sources/provincial-5003-d.txt), calculation lines 1–15 | [2023 NS428](../2023/sources/provincial-5003-c.txt), lines 10 / 22 / 94 | [2023 guide](../2023/sources/241-ns-guide.txt), pp.4 / 8, lines 58360 / 94 |
| 2024-01-01 | 1959 | [2024 worksheet](../2024/sources/rule-ns-worksheet-2024.txt), calculation lines 1–15 | [2024 NS428](../2024/sources/provincial-5003-c.txt), lines 10 / 22 / 94 | [2024 guide](../2024/sources/241-ns-guide.txt), pp.4 / 8, lines 58360 / 94 |

### Every age and pension parameter

All values below are identical in **each of 2019, 2020, 2021, 2022, 2023 and 2024**. Their effective dates and
annual source files are the six rows above. These are directly printed figures, not estimates or back-indexing.

| Parameter or rule | Value for every year 2019–2024 | Figure location in each annual source |
| --- | --- | --- |
| Age minimum | 65 at December 31 | NS428 line 58080 birth-year condition; worksheet heading |
| Ordinary age maximum | 4,141 credit base | Worksheet, line 58080 calculation, line 1 |
| Ordinary age income | Own federal net income, line 23600 | Worksheet, calculation line 2 |
| Ordinary age threshold | 30,828 | Worksheet, calculation line 3 |
| Ordinary age reduction | 15% of positive excess net income | Worksheet, calculation lines 4–7; line 7 floors at zero |
| Enhanced age maximum | 1,465 credit base | Worksheet, calculation line 8 |
| Enhanced age income | Own taxable income, line 26000 | Worksheet, calculation line 9 |
| Enhanced age threshold | 25,000 | Worksheet, calculation line 10 |
| Enhanced age reduction | 2.93% of positive excess taxable income | Worksheet, calculation lines 11–14; line 14 floors at zero |
| Combined age maximum | 5,606 = 4,141 + 1,465 | Worksheet, calculation line 15; NS428 line 58080 |
| Pension program / maximum | `federal-pension-capped` / 1,173 | Guide line 58360; NS428 line 58360 |
| Pension eligible base | Lesser of federal line 31400 and 1,173 | Guide line 58360, in every year |
| Non-refundable conversion rate | 8.79% | NS428 p.1 line 25 in 2019; p.2 line 40 in 2020, line 43 in 2021–2024 |
| Separate age-credit program | `age-taxable-income-credit` | Guide's age tax credit section; NS428 p.4 |
| Separate age-credit minimum age | 65 at December 31 | Guide's residence and age conditions; NS428 birth-year condition |
| Separate age-credit income / threshold | Own taxable income, line 26000, **strictly less than 24,000** | Guide's age tax credit section; NS428 p.4 |
| Separate age-credit amount | 1,000 tax dollars, capped by remaining tax | NS428 p.4 subtraction immediately before provincial tax payable |
| Provisional status | `provisionalRules: false` | Final annual filing packages listed above |

The provincial pension amount has no independent age-65 gate: it follows the federal eligible amount, including
the federal age/survivor rules. The guide requires NS residence at year-end. The federal history note
[`FED.md`](FED.md) owns those federal parameters and pension classification. No additional NS-specific
pension election or different claimant rule was identified in these provincial packages.

The separate age tax credit is **not** multiplied by 8.79%, included in the transferable age base, or refundable.
Each year's guide also allows it on a deceased resident's final return if they were at least 65 on death and
their taxable income was below 24,000. This differs from the GIS refund's death exclusion below. The current
ordinary full-year household model does not represent final returns or part-year residence.

### Required historical age program

For age 65 or over, apply the paper worksheet as follows; below 65 both components are zero:

```text
ordinary = max(0, 4141 - 0.15 * max(0, ownLine23600 - 30828))
enhanced = max(0, 1465 - 0.0293 * max(0, ownLine26000 - 25000))
ageBase = ordinary + enhanced
```

The [Income Tax Act](../2019/sources/196-ns-income-tax-act.txt), PDF pp.22–23 (printed pp.20–21),
sections **10G(1A), 10G(2)**, explicitly preserves these amounts for years after 2017 and before 2025.
Section 10G(1) changes the ordinary maximum to 5,734 after December 31, 2024. The annual worksheets are the
filing instructions for the independently floored components. Section 10H confirms the pension cap.
The Act's special net-income adjustments for federal section 79 gains and paragraph 20(1)(ww) deductions are
outside the current receipt model; this note does not imply those exceptional returns are implemented.

**New `program` id required for every year 2019–2024.** Give it both income measures and the seven parameters
above: minimum age, ordinary maximum/threshold/reduction, enhanced maximum/threshold/reduction. It may sit at
the existing `seniorCredits.age` location, but its schema and handler must be added by the implementing coder.
Do not put 5,606 into the existing single-taper program, silently add keys that the schema drops, use an
unconditional `senior-supplementary-base`, or add a year check to `age-net-income`.

The enhanced amount survives the ordinary component reaching zero. For example, net income 60,000 and taxable
income 60,000 give ordinary zero and enhanced 439.50. Net income and taxable income can differ materially
because of deductions; the two income bases must not be collapsed. The enhanced component ends at taxable
income **75,000**; the ordinary component reaches zero at net income **58,434.666…**, calculated as
`30828 + 4141 / 0.15`. Those are independent boundaries, not another published parameter to estimate.

### Unused amounts transferred from a spouse

The 2025 **`schedule2-unused-base`** transfer shape works for all six years. Each NS(S2), p.1, lines 1–2,
uses the donor's actual line 58080 age amount, including both components, and line 58360 pension amount,
maximum 1,173. It subtracts donor capacity once and transfers the unused base to recipient NS428 line 58640.
The introductory conditions require eligibility for equivalent federal Schedule 2 amounts. Cross-province
spouses have special rules; the supported contract assumes eligible spouses living in the same province.

| Effective tax year | NS(S2) official source / figure locations | Donor capacity inputs |
| --- | --- | --- |
| 2019 | [2019 NS(S2)](../2019/sources/241-ns-s2.txt), lines 1–9 | Line 6: taxable income up to 29,590; otherwise NS428 line 40 / 8.79%. Line 7: 58040 + 58240 + 58280 + 58300 + 58305 + NS(S11) line 13. Capacity at line 8. |
| 2020 | [2020 NS(S2)](../2020/sources/241-ns-s2.txt), lines 1–12 | Line 6: taxable income up to 29,590; otherwise NS428 line 8 / 8.79%. Lines 7–10: 58040 + NS428 line 20 + 58560. Capacity at line 11. |
| 2021 | [2021 NS(S2)](../2021/sources/241-ns-s2.txt), lines 1–12 | Same income ceiling/divisor and prior-base fields as 2020. |
| 2022 | [2022 NS(S2)](../2022/sources/241-ns-s2.txt), lines 1–12 | Same income ceiling/divisor and prior-base fields as 2020. |
| 2023 | [2023 NS(S2)](../2023/sources/241-ns-s2.txt), lines 1–12 | Same income ceiling/divisor and prior-base fields as 2020. |
| 2024 | [2024 NS(S2)](../2024/sources/241-ns-s2.txt), lines 1–12 | Same income ceiling/divisor and prior-base fields as 2020. |

The 2019 schedule groups the same prior bases into one line; 2020 onward separates BPA, contribution subtotal
and tuition. This presentation change needs no new transfer program. Prior bases exclude the young-child
amount and the separate 1,000 age tax credit. The donor's **historical phased BPA**, rather than 2025's flat
BPA, matters. Disability/tuition transfers remain outside the modeled senior-only pool.

In the NS428 ordering, age/pension bases and incoming unused amounts are converted before the foreign tax
credit and low-income tax reduction. The separate 1,000 age tax credit is later, at the line identified in the
annual table. The GIS refund then uses the final assessed tax after that subtraction. Form renumbering does
not change these rule shapes.

### YAML for the unchanged credit fields

**Identical merge fragment for 2019, 2020, 2021, 2022, 2023 and 2024.** It preserves the exact 2025 key
structure for these supported paths. Merge these fields into the completed historical `seniorCredits` block
after adding the new age program; this fragment alone is intentionally not a schema-valid complete block.
No full 2025-shaped age block is safe to paste for any of these six years.

```yaml
seniorCredits:
  provisionalRules: false
  # age: requires the new two-income historical program described above
  pension: {program: federal-pension-capped, params: {maximum: 1173}}
  transfer: schedule2-unused-base
  ageTaxCredit: {program: age-taxable-income-credit, params: {minimumAge: 65, threshold: 24000, amount: 1000}}
```

Add the corresponding annual worksheet, NS428, guide and NS(S2) official URLs to the target file's `sources`.
No `estimated: true` is needed for these credit parameters.

## #220 — provincial seniors' supplements

### Program existence, dates and official evidence

The modeled program is the **Seniors Provincial Income Tax Refund**, program id **`ns-gis-tax-refund`**.
It existed in **every year 2019–2024**; none of these years should omit its YAML on grounds of non-existence.
The original [N.S. Reg. 263/2011](../2019/sources/196-ns-refund-original.txt), Royal Gazette August 26, 2011,
PDF pp.28–30 (printed pp.746–748), applies from **January 1, 2010** and to subsequent taxation years (section 2).
The [official regulations index](../2019/sources/196-ns-regulations-index.txt), Income Tax Act section,
still lists 263/2011 without an amendment suffix. The existing
[consolidation](../21-provincial-supplements/sources/atlantic-ns-tax-refund.txt) matches the operative provisions.

Section **6(2)** attributes the refund to January 1–December 31 of its tax year regardless of payment date.
Thus a 2024 refund paid in 2025 is a 2024 tax-year entitlement, not a 2025 parameter change. Provincial news
releases provide additional historical confirmation:

| Covered tax years | Official publication / section | What it confirms |
| --- | --- | --- |
| 2019–2021, 2022 | [August 29, 2023 release](../2022/sources/196-ns-refund-tax-free.txt), payment-year paragraph and Quick Facts | Payments for 2022 and late/reassessed 2016–2021 returns; 50 minimum / 10,000 maximum; tax-free and no reporting on the next return. |
| 2023 | [January 24, 2025 release](../2023/sources/196-ns-refund-2023.txt), eligibility and payment-year paragraphs | 2023 and earlier cheques; 65+, line 14600 GIS, line 42800 tax, 50 / 10,000, no ordinary application. |
| 2024 | [September 9, 2025 release](../2024/sources/196-ns-refund-2024.txt), tax-return paragraph and Quick Facts | Explicitly identifies 2024 returns and the program's 2010 introduction. |

### Every parameter and eligibility condition

| Effective tax year | `minimumAge` | `minimum` | `maximum` | Reporting |
| --- | ---: | ---: | ---: | --- |
| 2019-01-01 through 2019-12-31 | 65 | 50 | 10,000 | `kind: none`, `exemptThrough: 0` |
| 2020-01-01 through 2020-12-31 | 65 | 50 | 10,000 | `kind: none`, `exemptThrough: 0` |
| 2021-01-01 through 2021-12-31 | 65 | 50 | 10,000 | `kind: none`, `exemptThrough: 0` |
| 2022-01-01 through 2022-12-31 | 65 | 50 | 10,000 | `kind: none`, `exemptThrough: 0` |
| 2023-01-01 through 2023-12-31 | 65 | 50 | 10,000 | `kind: none`, `exemptThrough: 0` |
| 2024-01-01 through 2024-12-31 | 65 | 50 | 10,000 | `kind: none`, `exemptThrough: 0` |

The numeric source for every row is the original regulation: **4(1)(a)** gives 65; **6(3)** gives 50 for
positive tax below 50; **6(4)** refunds tax from 50 to below 10,000; **6(5)** gives 10,000 at and above that
liability. There is no separate provincial income threshold, taper rate, family maximum or monthly rate.
Section **4(1)(b)–(d)** requires actual GIS receipt during the tax year, reporting it on the return, and
positive assessed/reassessed NS Part II tax. The refund is per eligible individual, not one amount per couple.

For an otherwise eligible individual and final assessed provincial tax `T`, the ordinary payment is:

```text
T <= 0       -> 0
0 < T < 50   -> 50
50 <= T      -> min(T, 10000)
```

The tax-free reporting source is the 2023 release's Quick Facts: **“people who receive the refund do not have
to claim it on their taxes next year; it is tax-free”**. Together with statutory overpayment treatment in
section **5**, this directly supports `reporting.kind: none`; there is no benefit amount to add to line 14500.
`exemptThrough: 0` is the existing schema's unused field for `kind: none`, not a zero-dollar exemption limit.
The release covers historical returns including 2019–2022; unchanged legislation supports continuity through 2024.

Important claimant and modeling qualifications, unchanged from 2025:

- Section **4(1)(a)** says **“before December 31 of the taxation year”**. Its literal age boundary excludes
  turning 65 on December 31; this is different from the age credits' inclusive year-end birth-year test.
  Provincial summaries use the looser age-65-in-year wording. Use the legal condition for exact eligibility.
  An integer year-end age alone cannot distinguish that birthday; do not substitute a minimum age of 66.
- Sections **4(1), 4(2)** require NS residence and exclude trusts, death during the tax year, imprisonment
  for at least 90 days, and specified federal section 149 exempt individuals. Section **12** permits payment
  to the estate if death occurs after an otherwise eligible tax year. These circumstances need additional
  inputs if the full statutory eligibility is to be modeled.
- **Actual GIS receipt**, rather than merely a current-income-based computed GIS entitlement, is required.
  There is no Allowance-only alternative. The 2025 implementation uses computed GIS as a proxy; preserving it
  is an explicit modeling assumption, not an officially published equivalence. Accurate historical receipts
  require historical benefit inputs; do not invent a provincial income cutoff or change the official amounts.
- Section **7** allows a discretionary additional refund above 10,000 on written application within
  24 months after year-end. The deterministic program models the ordinary capped payment, not this exception.

These are common eligibility/input limitations, not historical changes requiring separate year-specific
programs. The existing `ns-gis-tax-refund` formula and data are suitable for all six ordinary modeled years.
If exact birthdays/receipt history/special returns are added, refine eligibility explicitly across all affected
years rather than hide the difference in annual parameter values.

### Ready-to-paste supplement YAML

**Identical complete block for each of 2019, 2020, 2021, 2022, 2023 and 2024**, using 2025's exact key structure:

```yaml
seniorSupplements:
  - program: ns-gis-tax-refund
    name: Nova Scotia GIS tax refund
    params:
      minimumAge: 65
      minimum: 50
      maximum: 10000
    # Tax-free, no return reporting: NS Finance release, August 29, 2023, Quick Facts.
    reporting:
      kind: none
      exemptThrough: 0
```

Add the original regulation and reporting-release URLs from the cache headers to each year's `sources`.
The published values and reporting treatment need **no `estimated: true`**. Keep the current-income GIS proxy
documented as a model assumption if the implementation preserves it. The old 2025 entry's marker described an
inference about reporting; the new direct official evidence removes that reason for an estimate. This research
does not edit that entry. Expense-conditioned Seniors Care Grant, heating and property programs remain outside
this modeled supplement as scoped in [`21-provincial-supplements.md`](../21-provincial-supplements.md).

## 2024-to-2025 continuity and implementation checks

The production comparison is [`2025/provinces/NS.yaml`](../../../data/years/2025/provinces/NS.yaml), checked
against the [2025 worksheet](../138-senior-credit-rules/sources/ns-worksheet-2025.txt), p.1, line 58080,
[2025 NS428](../138-senior-credit-rules/sources/ns-428-2025.txt), age-credit line 98, and
[2025 guide](../2025/sources/ns-guide-2025.txt), pension/age-credit sections. The statute above expressly
dates the transition to tax years after December 31, 2024; an early payroll TD1 is not the final filing rule.

| Parameter/path | 2024 | 2025 production | Consequence |
| --- | --- | --- | --- |
| Ordinary age maximum | 4,141 | 5,734 | Published increase; 2025 is not merely the historical base with a different annual index. |
| Enhanced age component | Up to 1,465, 2.93% taxable-income taper above 25,000 | No separate component/taper | Historical age requires a new program; do not carry the enhanced taper into 2025. |
| Combined age maximum | 5,606 | 5,734 | Increase of 128, plus changed distribution at higher incomes. |
| Ordinary age minimum/threshold/reduction | 65 / 30,828 / 15% | Same | These three values alone do not establish the same rule shape. |
| Pension cap / transfer | 1,173 / NS(S2) unused base | Same | Existing program IDs retained. |
| NS(S2) first-bracket ceiling / divisor | 29,590 / 8.79% | 30,507 / 8.79% | Use each year's existing bracket data. |
| BPA used in transfer capacity | 8,481 + taxable-income-tested supplement up to 3,000 | Flat 11,744 | Historical capacity must use that year's BPA, not 2025's. |
| Separate age credit | 65+, taxable income <24,000, up to 1,000 tax dollars | Same | Existing program retained; line renumbering only. |
| GIS refund ordinary age/minimum/maximum | 65 / 50 / 10,000 | Same | Existing supplement program retained; no mid-year or July–June provincial schedule. |
| Refund reporting | Officially tax-free, no next-return reporting | `kind: none`, currently marked inferred/estimated | Same treatment; direct evidence now supports removing the reporting-only estimate in a future implementation. |

Independent paper calculations for future correctness tests, applicable to **each** of 2019–2024:

| Age 65+ example: net income / taxable income | Ordinary base | Enhanced base | Combined age base | Gross age relief at 8.79% |
| --- | ---: | ---: | ---: | ---: |
| 25,000 / 25,000 | 4,141 | 1,465 | 5,606 | 492.7674 |
| 30,828 / 30,828 | 4,141 | 1,294.2396 | 5,435.2396 | 477.75756084 |
| 40,000 / 40,000 | 2,765.20 | 1,025.50 | 3,790.70 | 333.20253 |
| 40,000 / 25,000 | 2,765.20 | 1,465 | 4,230.20 | 371.83458 |
| 60,000 / 60,000 | 0 | 439.50 | 439.50 | 38.63205 |
| 75,000 / 75,000 | 0 | 0 | 0 | 0 |

These are unrounded formula checks, not replacements for goldens. With eligible retained pension receipts of
at least 1,173, the gross pension relief is `1173 * 0.0879 = 103.1067`, before capacity limits.
For a donor with net/taxable income 15,000, no payroll/tuition/disability amounts, and full pension base,
the BPA is 11,481 and NS(S2) capacity is `15000 - 11481 = 3519`. The unused age/pension base is
`5606 + 1173 - 3519 = 3260`, worth `3260 * 0.0879 = 286.554` to a spouse with sufficient capacity.
The separate 1,000 age tax credit is not part of that pool or its prior-base deduction.

Future tests should distinguish ages 64/65; taxable-income 25,000 and 75,000 enhancement boundaries;
net-income 30,828 and the ordinary zero boundary; differing net/taxable incomes; pension cap/eligibility;
partial/full/zero unused transfers; and taxable income 23,999.99 versus 24,000 for the separate age credit.
For eligible GIS recipients, final NS tax of 0 / 25 / 50 / 500 / 10,000 / 10,001 produces ordinary refunds of
0 / 50 / 50 / 500 / 10,000 / 10,000. Include two independently eligible adults and actual-GIS versus
computed-entitlement distinctions when the input contract supports them. Use final tax after all age relief.

## Estimates, gaps and decisions for the implementer

- **Estimated parameter values:** none. The historical age components, pension cap, separate age credit,
  refund amounts and no-return-reporting treatment have official sources. No secondary source was needed.
- **Unsourced requested parameters:** none. Annual CRA forms and guides were available for every year.
- **Required rule work:** one historical two-income age program covers all six years. Pension, transfer,
  separate age-credit and ordinary supplement formulas retain their existing program IDs.
- **Open input/scope decisions:** explicitly preserve or refine the current-income GIS proxy and statutory
  eligibility limitations, especially the December 31 birthday and actual receipt. No missing numeric rate
  blocks implementation; these are shared 2025 limitations, not unknown historical parameters.
- **Continuity follow-up:** use the 2023 official reporting statement to replace the reporting-only inference
  in 2025/2026 when those data files are next edited. Nothing here changes their production blocks.
