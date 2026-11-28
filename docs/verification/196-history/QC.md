# QC age and pension credits (#196) and seniors' supplements (#220), 2019–2024

Research only; checked **2026-11-28**. Class: **Data**. Collector: **Codex Sol (`gpt-6.1-sol`), `xhigh`**.
Only this note and new source extracts/index rows change. Production YAML, engine, tests and goldens are unchanged.
All money is CAD; PDF page numbers count sheets from the start of the document.
The source headers and annual indexes retain official URLs, retrieval dates and original-document SHA-256 hashes.

**Result:** the supported ordinary resident cases in all six years fit the two 2025 program ids.
The non-refundable credit rate is **15% through 2022, then 14% from tax year 2023**.
Senior assistance existed throughout: its final per-senior maximum is **203 / 206 / 400 / 2,000 / 2,000 / 2,000**.
The 2021 and 2022 increases apply to whole tax years; do not prorate them from their announcement dates.
No parameter below is estimated. Special-return and receipt-category limits are stated separately below.

## Source map and the requested CRA guide/QC428 check

Quebec has **no QC428**. CRA's annual Quebec packages direct provincial calculations to Revenu Québec;
Schedule B and the TP-1 return are the provincial calculation documents. In the table below, CRA 2019 uses
“Provincial information and forms”; 2020–2022 use “Quebec tax”; 2023–2024 use “Completing your forms.”
The 2019–2022 CRA information-guide links now resolve to **2025**, even with the old year in the query string.
Those redirected pages are not historical parameter evidence; the dated package landing pages and final
Revenu Québec guides are used instead. The archived 2023 and 2024 CRA information pages retain their years.

| Year | CRA package/information | Schedule B, p.1 | TP-1 return | TP-1 guide: line 122; line 361; line 463 | Separate line 431 guide extract |
| --- | --- | --- | --- | --- | --- |
| 2019 | [CRA][C19] | [Schedule B][B19] | [Return][R19], p.3 | [Guide][G19], pp.30; 57–58; 104 | [Transfer][T19], p.75 |
| 2020 | [CRA][C20] | [Schedule B][B20] | [Return][R20], p.3 | [Guide][G20], pp.31; 55–56; 99 | [Transfer][T20], p.72 |
| 2021 | [CRA][C21] | [Schedule B][B21] | [Return][R21], p.3 | [Guide][G21], pp.31; 55–56; 99 | [Transfer][T21], p.72 |
| 2022 | [CRA][C22] | [Schedule B][B22] | [Return][R22], p.3 | [Guide][G22], pp.21; 45–46; 83 | [Transfer][T22], p.58 |
| 2023 | [CRA][C23] | [Schedule B][B23] | [Return][R23], p.3 | [Guide][G23], pp.21–22; 46–47; 79–80 | [Transfer][T23], pp.58–59 |
| 2024 | [CRA][C24] | [Schedule B][B24] | [Return][R24], pp.4–5 | [Guide][G24], pp.21; 45–46; 78–79 | [Transfer][T24], pp.57–58 |

Existing Schedule B, return and line 431 caches are reused. The new guide extracts preserve the additional
sections needed here; the old payroll/childcare extracts did not contain all of them.

## #196 — provincial age and pension credits

### Every parameter read by the 2025 program

Each row is effective **January 1–December 31 of the stated tax year**, using age at December 31.
These are **credit bases**, not refundable dollars. In each year's Schedule B, page 1:
line 16 prints `familyThreshold`; line 20 prints `livingAlone`; lines 22–23 print `ageAmount` and the birth-date
test; the retirement work chart's line 9 prints `retirementMultiplier` and `retirementMaximum`;
line 31 prints `reductionRate`. TP-1 line **377.1**, at the return pages in the source map, prints `creditRate`.
`provisionalRules: false` denotes final filing evidence and is not a financial parameter.

| Tax year / effective date | `minimumAge` | Birth before January 1 | `ageAmount` | `retirementMaximum` | `retirementMultiplier` | `livingAlone` | `familyThreshold` | `reductionRate` | `creditRate` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019-01-01 | 65 | 1955 | 3,212 | 2,853 | 1.25 | 1,750 | 34,610 | 0.1875 | 0.15 |
| 2020-01-01 | 65 | 1956 | 3,267 | 2,902 | 1.25 | 1,780 | 35,205 | 0.1875 | 0.15 |
| 2021-01-01 | 65 | 1957 | 3,308 | 2,939 | 1.25 | 1,802 | 35,650 | 0.1875 | 0.15 |
| 2022-01-01 | 65 | 1958 | 3,395 | 3,017 | 1.25 | 1,850 | 36,590 | 0.1875 | 0.15 |
| 2023-01-01 | 65 | 1959 | 3,614 | 3,211 | 1.25 | 1,969 | 38,945 | 0.1875 | 0.14 |
| 2024-01-01 | 65 | 1960 | 3,798 | 3,374 | 1.25 | 2,069 | 40,925 | 0.1875 | 0.14 |

The common formula is Schedule B lines 10–34, effective in every year above:

```text
familyIncome = ownLine275 + spouseLine275, if there is a spouse on December 31
retirementBase[i] = min(retirementMaximum, 1.25 * adjustedEligibleRetirement[i])
pool = max(0, livingAlone + sum(ageBase[i] + retirementBase[i])
              - 0.1875 * max(0, familyIncome - familyThreshold))
claimA + claimB <= pool
nonRefundableCredit[i] = creditRate * claim[i], subject to tax capacity
```

Use **Quebec line 275 after the worker deduction**, rather than federal net income or taxable income.
The annual returns put the worker deduction at line 201 before line 275. Do not subtract a federal childcare
deduction again. The household taper applies **once**, including both spouses' age and retirement bases;
do not retain a second standalone living-alone taper when enabling this program.

### Eligibility, allocation and transfers: same shape throughout

The guide's line 361 sections and Schedule B page 1 establish all of the following for **2019–2024**:

- Age credit: age **65 at December 31**; for a deceased person, 65 at death. A full annual age base applies
  when the ordinary claimant turns 65 during the year; there is no monthly age proration.
- Retirement credit: supported retained domestic RPP lifetime payments, RRIF/LIF receipts, RRSP annuities
  and ordinary RRSP withdrawals reported at line 122 qualify **without a general age-65 or survivor test**.
  The line 122 guide lists RRSP and RRIF payments; line 361 points to lines 122/123 and Schedule B.
  OAS at line 114 and CPP/QPP at line 119 do not qualify. Do not copy federal pension eligibility booleans.
- Schedule B's work chart starts with lines 122 + 123 and removes listed RRSP/RRIF/PRPP transfers or annuity
  purchases, unused PRPP refunds, line 293 deductions, relevant line 297 deductions and outgoing line 245
  pension income. Its note excludes transferred RCA life annuities from the relevant incoming/outgoing entries.
  The supplied blocks cover the same simple retained domestic receipts as 2025, without these special deductions.
- Ordinary living-alone eligibility requires the qualifying dwelling arrangement **throughout the year**,
  not merely no spouse at year-end: alone, with minors, or only with qualifying full-time student descendants aged 18+.
  An excluded alternative appears in the [2023 guide][G23], p.47: RL-5 box Q1 says “Oui” (yes), there is no
  December 31 spouse, and the specified Basic Income Program-related benefits included in income exceed line 359.
  The [2024 guide][G24], pp.45–46, continues this route with RL-5 Q1 codes **O/P** and their respective tests:
  Basic Income Program benefits for O; the listed program/disability-benefit total for P.
  This alternative and its benefit/slip facts are outside the modeled inputs; the dwelling requirement above
  describes the ordinary route only.
  Schedule B line 21's additional single-parent/adult-student amount remains outside the 2025 input contract;
  it existed in all six years and must not be enabled from an ordinary child-count flag.
- Schedule B line 33 subtracts the other spouse's line 361 claim. Sharing this base was available in all six
  years. It is not a federal Schedule 2 transfer and does not require a separate age-credit transfer key.
- The separate line 431 guide sections in the source map transfer a **negative line 430 balance in dollars**
  to the spouse. The donor enters zero at line 432; the recipient's line 432 cannot become negative.
  This general transfer includes other unused credits and must not duplicate the allocated Schedule B pool.
- Line 361's nonresident paragraph uses worldwide family income without prorating Schedule B line 34.
  Death, part-year residence and special returns require their actual facts; ordinary year-end inputs do not
  establish eligibility for every special return.

The annual line 122 “IMPORTANT” paragraphs also show that the separate **up-to-50% retirement-income election**
already existed throughout this period, with a transferor aged 65+ and a spouse of any age. This is income
splitting, owned by the separate pension-splitting work, not a new claimant option to invent for #196.
The four modeled receipt categories have no historical classification change in the inspected sections.
Changes to other listed income categories, such as Veterans benefits or ALDAs, are outside those four inputs.

**Program decision:** retain `quebec-age-living-alone-retirement-pool` in every year. The 2023 change is a
published `creditRate` change, expressible as data. No different taper, allocation formula or new election
is required for the supported cases. No year test or new `program` id is needed.

### Ready-to-paste credit YAML

Add the appropriate block and the annual Schedule B, return and guide URLs to the implementer's `sources`.
These use exactly the 2025 keys, with final historical rules and no estimates.

2019:

```yaml
seniorCredits:
  program: quebec-age-living-alone-retirement-pool
  # Domestic retained line 122 receipts only; no additional adult-student single-parent amount.
  provisionalRules: false
  params: {minimumAge: 65, ageAmount: 3212, retirementMaximum: 2853, retirementMultiplier: 1.25, livingAlone: 1750, familyThreshold: 34610, reductionRate: 0.1875, creditRate: 0.15}
```

2020:

```yaml
seniorCredits:
  program: quebec-age-living-alone-retirement-pool
  # Domestic retained line 122 receipts only; no additional adult-student single-parent amount.
  provisionalRules: false
  params: {minimumAge: 65, ageAmount: 3267, retirementMaximum: 2902, retirementMultiplier: 1.25, livingAlone: 1780, familyThreshold: 35205, reductionRate: 0.1875, creditRate: 0.15}
```

2021:

```yaml
seniorCredits:
  program: quebec-age-living-alone-retirement-pool
  # Domestic retained line 122 receipts only; no additional adult-student single-parent amount.
  provisionalRules: false
  params: {minimumAge: 65, ageAmount: 3308, retirementMaximum: 2939, retirementMultiplier: 1.25, livingAlone: 1802, familyThreshold: 35650, reductionRate: 0.1875, creditRate: 0.15}
```

2022:

```yaml
seniorCredits:
  program: quebec-age-living-alone-retirement-pool
  # Domestic retained line 122 receipts only; no additional adult-student single-parent amount.
  provisionalRules: false
  params: {minimumAge: 65, ageAmount: 3395, retirementMaximum: 3017, retirementMultiplier: 1.25, livingAlone: 1850, familyThreshold: 36590, reductionRate: 0.1875, creditRate: 0.15}
```

2023:

```yaml
seniorCredits:
  program: quebec-age-living-alone-retirement-pool
  # Domestic retained line 122 receipts only; no additional adult-student single-parent amount.
  provisionalRules: false
  params: {minimumAge: 65, ageAmount: 3614, retirementMaximum: 3211, retirementMultiplier: 1.25, livingAlone: 1969, familyThreshold: 38945, reductionRate: 0.1875, creditRate: 0.14}
```

2024:

```yaml
seniorCredits:
  program: quebec-age-living-alone-retirement-pool
  # Domestic retained line 122 receipts only; no additional adult-student single-parent amount.
  provisionalRules: false
  params: {minimumAge: 65, ageAmount: 3798, retirementMaximum: 3374, retirementMultiplier: 1.25, livingAlone: 2069, familyThreshold: 40925, reductionRate: 0.1875, creditRate: 0.14}
```

### 2024 → 2025 continuity and independent checks

The [2025 Schedule B][B25], page 1, and [2025 TP-1][R25], line 377.1, match the checked-in 2025 QC YAML:

| Key | 2024 | 2025 |
| --- | ---: | ---: |
| `minimumAge` | 65 | 65 |
| `ageAmount` | 3,798 | 3,906 |
| `retirementMaximum` | 3,374 | 3,470 |
| `retirementMultiplier` | 1.25 | 1.25 |
| `livingAlone` | 2,069 | 2,128 |
| `familyThreshold` | 40,925 | 42,090 |
| `reductionRate` | 0.1875 | 0.1875 |
| `creditRate` | 0.14 | 0.14 |

Paper-form checks, before non-refundable tax-capacity limits and return rounding:

- **2019:** single, age 65, living alone, eligible retirement cash 2,000 and line 275 income 34,610:
  retirement base `2,000 × 1.25 = 2,500`; pool `3,212 + 1,750 + 2,500 = 7,462`; credit **1,119.30**.
  At income 35,610, the pool loses 187.50 and credit becomes **1,091.175**.
- **2024:** same categories with enough retirement cash to reach the cap and income 41,925:
  pool `3,798 + 2,069 + 3,374 − 187.50 = 9,053.50`; credit **1,267.49**.
  Two eligible spouses with capped retirement income and family income 41,925 instead have
  pool `2 × (3,798 + 3,374) − 187.50 = 14,156.50`, household credit capacity **1,981.91**.

These calculations independently check published formulas; they are not engine snapshots or estimated parameters.

## #220 — provincial seniors' supplements

### Senior Assistance Tax Credit: every 2025 parameter

This is an **annual refundable tax credit**, not a monthly GIS-linked payment. It was introduced for tax year
**2018**, so it exists in **all six requested years**. The [original Finance bulletin][Aorigin], section 1.2,
pages 5–8, establishes age, claimant, sharing, family-income and automatic-payment rules.
No separate general Quebec monthly GIS supplement was identified in the reviewed #21 inventory;
this note back-fills its modeled `qc-senior-assistance` program, not housing/care/expense credits.

Each row applies to the **entire January 1–December 31 tax year** shown. Each annual TP-1029.SA-V source below
prints `minimumAge: 70` on page 1. Page 2, sections **3.1.1 / 3.1.2 / 3.2**, prints the household maximum for
two seniors / one senior with a spouse / no spouse, the appropriate threshold and rate. In particular:
`maximum` is **per eligible age-70+ adult**, `coupleThreshold` applies with either one or two eligible seniors,
and a single household reduction is applied before any sharing. Page 1, Part 2, defines family income as
the sum of the spouses' **current-tax-year Quebec line 275** amounts.

| Effective tax year | `minimumAge` | `maximum` | Two-senior household maximum | `singleThreshold` | `coupleThreshold` | `rate` | Official final filing source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2019-01-01 | 70 | 203 | 406 | 22,885 | 37,225 | 0.05 | [2019 form][A19], version 2019-10, pp.1–2; [guide][G19], p.104 |
| 2020-01-01 | 70 | 206 | 412 | 23,280 | 37,865 | 0.05 | [2020 form][A20], version 2020-10, pp.1–2; [guide][G20], p.99 |
| 2021-01-01 | 70 | 400 | 800 | 23,575 | 38,340 | 0.05 | [2021 form][A21], **revised 2021-11**, pp.1–2; [guide][G21], p.99 |
| 2022-01-01 | 70 | 2,000 | 4,000 | 24,195 | 39,350 | 0.05 | [2022 form][A22], **revised 2022-12**, pp.1–2; [Finance bulletin][Achange22], pp.3–4 |
| 2023-01-01 | 70 | 2,000 | 4,000 | 25,755 | 41,885 | 0.0516 | [2023 form][A23], version 2023-10, pp.1–2; [guide][G23], pp.79–80 |
| 2024-01-01 | 70 | 2,000 | 4,000 | 27,065 | 44,015 | 0.0531 | [2024 form][A24], version 2024-10, pp.1–2; [guide][G24], pp.78–79 |

### Changes, claimant rules, reporting and program decision

- **2019–2020:** ordinary indexed maxima and thresholds; the same annual formula and spouse sharing as 2025.
- **2021:** the [November 25, 2021 bulletin][Achange21], section 2, page 8, increases the per-senior amount
  from the initially indexed **209 to 400 for tax year 2021**. Use 400, not 209 or a blend based on November.
  Its revised 2021-11 form and final return guide agree. The retired 2021-10 form URL returns HTTP 410.
- **2022:** the [December 8, 2022 bulletin][Achange22], section 1, pages 3–4, raises the annual maximum
  from the initially indexed **411 to 2,000 for tax year 2022**, and stops indexing the maximum from 2022.
  The existing 2022 parameter bulletin predates this enhancement and still prints 411; it is superseded for
  this maximum by the revised 2022-12 form. The retired 2022-10 form URL returns HTTP 410.
- **From 2023:** the same bulletin, page 4, introduces annual rate revaluation:
  `100 × 4000 / (119350 − coupleThreshold)`, rounded **down** to 0.01 percentage point.
  **Unresolved derivation discrepancy for 2024:** substituting its 44,015 couple threshold gives
  `100 × 4000 / (119350 − 44015) = 5.309617…%`; rounding down yields **5.30%**.
  However, the later [2024 parameters][P24], Table 3, PDF p.14 (printed p.10), and the
  [final 2024 form][A24], p.2, both publish **5.31%**; the [2024 guide][G24], p.78, agrees.
  The cited evidence does not reconcile the earlier rounding instruction with that final rate.
  **The YAML relies on the final published filing rates: 5.16% for 2023 and 5.31% for 2024.**
  Keep those published decimals, rather than recalculating them from the earlier bulletin or marking them
  estimated. The annual rate's derivation remains unresolved; the published household entitlement formula
  is still expressible through the existing program and annual data.
- **All six years:** no GIS receipt is required. The forms' page 1 requires both spouses to file returns;
  Revenu Québec calculates automatically even without an explicit claim. A younger eligible spouse may
  share the credit but does not create a second age entitlement. Sharing requires one prescribed form,
  signed by both spouses, and was already available in 2019; it is not a newly available 2025 election.
- **Eligibility exceptions:** each form's page 3 requires recognized citizenship/immigration status of self
  or spouse, including the 18-month Canadian-residence requirement for temporary residents. It excludes
  year-end confinement with more than 183 days confined during the year. Death uses conditions at death;
  the spouse definition includes the specified deceased spouse and relationship-breakdown/90-day rules.
  Nonresident-period income is included in full-year family income. The deemed-resident-spouse exception
  is explicit in 2020–2024 forms but absent from the 2019 form's abbreviated residence paragraph:
  **it is already present in the original 2018 bulletin, p.5**, so that wording difference does not establish
  a new 2020 eligibility rule. Do not infer eligibility expansion from the form edit.
- **Reporting:** `reporting.kind: none` means this refundable tax credit is claimed at **line 463**, outside
  the income calculation; it creates no modeled T5007 income. The annual forms' page 2 and the returns'
  refund sections support that treatment. `exemptThrough: 0` is the existing schema's neutral value for
  this reporting kind, not a statutory zero-dollar reporting exemption. The credit itself must not be added
  to line 275 as pension or social-assistance income.

**Program decision:** all six ordinary full-year resident cases use **`qc-senior-assistance` unchanged**,
with the annual data above. No program-absence year, mid-year entitlement schedule or new `program` id is needed.
The age/status/residence/death/prison exceptions require claimant facts the 2025 model does not collect;
the blocks retain its ordinary-eligibility assumption. If those exceptions are added later, they require
explicit eligibility inputs and rules, not a fabricated amount, an `estimated` official parameter or year checks.
Cash is normally received after the tax year when the return is processed; these blocks model tax-year
entitlement, as 2025 does. There is no need to proxy prior-year income for this particular credit.

### Ready-to-paste supplement YAML

2019:

```yaml
seniorSupplements:
  - program: qc-senior-assistance
    name: Quebec Senior Assistance
    params:
      minimumAge: 70
      maximum: 203
      singleThreshold: 22885
      coupleThreshold: 37225
      rate: 0.05
    reporting:
      kind: none
      exemptThrough: 0
```

2020:

```yaml
seniorSupplements:
  - program: qc-senior-assistance
    name: Quebec Senior Assistance
    params:
      minimumAge: 70
      maximum: 206
      singleThreshold: 23280
      coupleThreshold: 37865
      rate: 0.05
    reporting:
      kind: none
      exemptThrough: 0
```

2021:

```yaml
seniorSupplements:
  - program: qc-senior-assistance
    name: Quebec Senior Assistance
    params:
      minimumAge: 70
      maximum: 400
      singleThreshold: 23575
      coupleThreshold: 38340
      rate: 0.05
    reporting:
      kind: none
      exemptThrough: 0
```

2022:

```yaml
seniorSupplements:
  - program: qc-senior-assistance
    name: Quebec Senior Assistance
    params:
      minimumAge: 70
      maximum: 2000
      singleThreshold: 24195
      coupleThreshold: 39350
      rate: 0.05
    reporting:
      kind: none
      exemptThrough: 0
```

2023:

```yaml
seniorSupplements:
  - program: qc-senior-assistance
    name: Quebec Senior Assistance
    params:
      minimumAge: 70
      maximum: 2000
      singleThreshold: 25755
      coupleThreshold: 41885
      rate: 0.0516
    reporting:
      kind: none
      exemptThrough: 0
```

2024:

```yaml
seniorSupplements:
  - program: qc-senior-assistance
    name: Quebec Senior Assistance
    params:
      minimumAge: 70
      maximum: 2000
      singleThreshold: 27065
      coupleThreshold: 44015
      rate: 0.0531
    reporting:
      kind: none
      exemptThrough: 0
```

### 2024 → 2025 continuity and independent checks

The [2025 assistance form][A25], pages 1–2, agrees with checked-in 2025 QC data:
age **70**, maximum **2,000**, single threshold **27,065 → 27,835**, couple threshold **44,015 → 45,270**,
rate **5.31% → 5.40%**; one household taper, optional spouse allocation and reporting remain unchanged.

Independent arithmetic from the forms, before return rounding:

- **2019:** one eligible senior, no spouse, line 275 income 25,000:
  `203 − 0.05 × (25,000 − 22,885) = 97.25`.
- **2021:** two eligible seniors, family line 275 income 40,000:
  `800 − 0.05 × (40,000 − 38,340) = 717` for the household, not for each spouse.
- **2022:** single eligible senior at 35,000:
  `2,000 − 0.05 × (35,000 − 24,195) = 1,459.75`.
- **2023 / 2024:** single eligible senior at 35,000:
  `2,000 − 0.0516 × (35,000 − 25,755) = 1,522.958` /
  `2,000 − 0.0531 × (35,000 − 27,065) = 1,578.6515`.
  In 2024, a couple at 60,000 receives **1,151.1965** with one eligible senior or **3,151.1965** with two.

The forms' displayed maximum-family-income cutoffs are rounded explanatory endpoints, not extra YAML keys.
For example, the 2024 continuous single zero is `27,065 + 2,000 / 0.0531 = 64,729.783…`;
the form displays **64,730**. Follow the published formula for analytical amounts and avoid treating rounded
cutoff tables as a different taper or a new statutory maximum.

## Estimates, remaining gaps and implementation handoff

**No estimates, secondary sources or unsourced financial parameters.** Every number in the pasteable blocks
is directly printed in official annual documents, apart from `exemptThrough: 0`, which is a schema placeholder
explained above. The official original/updated Finance bulletins resolve the form-version and residence wording
questions. Historical CRA information-guide redirects remain an availability limitation, not a parameter gap.

The final published filing parameters support the same ordinary cases modeled in 2025, but the **2024 rate
derivation discrepancy remains unresolved** as described above. The historical revaluation formula must not
be presented as independently reproducing every annual filing rate; use the published annual rates for back-fill.
Do not present the unmodeled special-return/receipt categories as complete historical coverage.
The implementing coder still needs separate golden cases and targeted correctness tests, independent expectations
at age 64/65 and 69/70, retirement cap, family-income taper/zero, one/two eligible seniors, both spouse allocation
directions and line 431 tax-capacity boundaries. This research supplies inputs and arithmetic, not those tests.

[C19]: ../2019/sources/196-qc-cra-guide.txt
[C20]: ../2020/sources/196-qc-cra-guide.txt
[C21]: ../2021/sources/196-qc-cra-guide.txt
[C22]: ../2022/sources/196-qc-cra-guide.txt
[C23]: ../2023/sources/196-qc-cra-guide.txt
[C24]: ../2024/sources/196-qc-cra-guide.txt
[B19]: ../2019/sources/provincial-quebec-living-alone.txt
[B20]: ../2020/sources/provincial-quebec-living-alone.txt
[B21]: ../2021/sources/provincial-quebec-living-alone.txt
[B22]: ../2022/sources/provincial-quebec-living-alone.txt
[B23]: ../2023/sources/provincial-quebec-living-alone.txt
[B24]: ../2024/sources/provincial-quebec-living-alone.txt
[R19]: ../2019/sources/provincial-quebec-return.txt
[R20]: ../2020/sources/provincial-quebec-return.txt
[R21]: ../2021/sources/provincial-quebec-return.txt
[R22]: ../2022/sources/provincial-quebec-return.txt
[R23]: ../2023/sources/provincial-quebec-return.txt
[R24]: ../2024/sources/provincial-quebec-return.txt
[G19]: ../2019/sources/196-qc-guide.txt
[G20]: ../2020/sources/196-qc-guide.txt
[G21]: ../2021/sources/196-qc-guide.txt
[G22]: ../2022/sources/196-qc-guide.txt
[G23]: ../2023/sources/196-qc-guide.txt
[G24]: ../2024/sources/196-qc-guide.txt
[T19]: ../2019/sources/qc-guide-line-431.txt
[T20]: ../2020/sources/qc-guide-line-431.txt
[T21]: ../2021/sources/qc-guide-line-431.txt
[T22]: ../2022/sources/qc-guide-line-431.txt
[T23]: ../2023/sources/qc-guide-line-431.txt
[T24]: ../2024/sources/qc-guide-line-431.txt
[A19]: ../2019/sources/196-qc-assistance.txt
[A20]: ../2020/sources/196-qc-assistance.txt
[A21]: ../2021/sources/196-qc-assistance.txt
[A22]: ../2022/sources/196-qc-assistance.txt
[A23]: ../2023/sources/196-qc-assistance.txt
[A24]: ../2024/sources/196-qc-assistance.txt
[Aorigin]: ../2019/sources/196-qc-assistance-origin.txt
[Achange21]: ../2021/sources/196-qc-assistance-enhancement.txt
[Achange22]: ../2022/sources/196-qc-assistance-enhancement.txt
[P24]: ../2024/sources/provincial-quebec-parameters.txt
[B25]: ../138-senior-credit-rules/sources/qc-schedule-b-2025.txt
[R25]: ../138-senior-credit-rules/sources/qc-return-2025.txt
[A25]: ../21-provincial-supplements/sources/mbqc-qc-assistance-form-2025.txt
