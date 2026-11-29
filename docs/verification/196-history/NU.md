# Nunavut senior credits and supplement, 2019–2024

Research for **#196** and **#220**, checked **2026-11-28**. Class: **Data**; collector: **Codex Sol
(`gpt-6.1-sol`), `xhigh` effort**. This is a research handoff; no production data, code or goldens change.
The comparison baseline is [`2025/provinces/NU.yaml`](../../../data/years/2025/provinces/NU.yaml).
Federal credit eligibility and historical federal amounts are covered separately in [FED.md](FED.md).

**#196 is ready for all six years using the existing program IDs. #220 has published $200 and $300
monthly rates, but the exact commencement of the increase remains unverified.** Do not turn the latter
gap into a fabricated calendar-year rate or omit the existing benefit as though it had not existed.

Amounts are CAD. Credit amounts below are non-refundable **bases**, multiplied by Nunavut's 4% credit rate.
The supported contract is the ordinary resident household in [#17](../17-senior-credits.md): whole age on
December 31, retained domestic pension receipts, eligible co-resident spouses and no pension-income splitting.
Part-year residence, special returns and survivor Allowance remain separate implementation questions.

## #196 — provincial age and pension credits

### Official annual source set and figure locations

All 24 CRA publications below were already cached; no duplicate downloads were added. Each extract header
contains its official CRA PDF URL and original SHA-256. Page references count PDF sheets; the guide's
printed page is also supplied. Each year's figures apply to its **January 1–December 31 tax year**, with
the age test at December 31; publication/download dates are not effective dates.

| Tax year | Nunavut guide | NU428 | Worksheet NU428 | Schedule NU(S2) |
| --- | --- | --- | --- | --- |
| 2019 | [5014-PC](../2019/sources/241-nu-guide.txt), PDF pp. 3–4, printed pp. 59–60 | [5014-C](../2019/sources/provincial-5014-c.txt), pp. 1–3 | [5014-D](../2019/sources/provincial-5014-d.txt), p. 1 | [5014-S2](../2019/sources/241-nu-s2.txt), p. 1 |
| 2020 | [5014-PC](../2020/sources/241-nu-guide.txt), PDF p. 3, printed p. 39 | [5014-C](../2020/sources/provincial-5014-c.txt), pp. 1–2 | [5014-D](../2020/sources/provincial-5014-d.txt), p. 1 | [5014-S2](../2020/sources/241-nu-s2.txt), p. 1 |
| 2021 | [5014-PC](../2021/sources/241-nu-guide.txt), PDF p. 3, printed p. 35 | [5014-C](../2021/sources/provincial-5014-c.txt), pp. 1–2 | [5014-D](../2021/sources/provincial-5014-d.txt), p. 1 | [5014-S2](../2021/sources/241-nu-s2.txt), p. 1 |
| 2022 | [5014-PC](../2022/sources/241-nu-guide.txt), PDF p. 3, printed p. 35 | [5014-C](../2022/sources/provincial-5014-c.txt), pp. 1–2 | [5014-D](../2022/sources/provincial-5014-d.txt), p. 1 | [5014-S2](../2022/sources/241-nu-s2.txt), p. 1 |
| 2023 | [5014-PC](../2023/sources/241-nu-guide.txt), PDF p. 3, printed p. 3 | [5014-C](../2023/sources/provincial-5014-c.txt), pp. 1–2 | [5014-D](../2023/sources/provincial-5014-d.txt), p. 1 | [5014-S2](../2023/sources/241-nu-s2.txt), p. 1 |
| 2024 | [5014-PC](../2024/sources/241-nu-guide.txt), PDF p. 3, printed p. 3 | [5014-C](../2024/sources/provincial-5014-c.txt), pp. 1–2 | [5014-D](../2024/sources/provincial-5014-worksheet.txt), p. 1 | [5014-S2](../2024/sources/241-nu-s2.txt), p. 1 |

For every year, Worksheet NU428's **line 58080** heading states the birth-year gate, the first bullet states
the maximum and income threshold, and calculation lines 1–7 give the maximum less **15%** of excess
**own line 23600 net income**, floored at zero. The printed upper-income bullets are rounded filing
cutoffs; the continuous formula's zero is `threshold + maximum / 0.15`, not a new reduction rate.

| Tax year / effective period | Latest birth year / `minimumAge` | `age.maximum` | `age.threshold` | `age.reductionRate` | `pension.maximum` | Credit rate |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2019 calendar year | 1954 / 65 | 10,214 | 37,790 | 0.15 | 2,000 | 4% |
| 2020 calendar year | 1955 / 65 | 10,408 | 38,508 | 0.15 | 2,000 | 4% |
| 2021 calendar year | 1956 / 65 | 10,512 | 38,893 | 0.15 | 2,000 | 4% |
| 2022 calendar year | 1957 / 65 | 10,764 | 39,826 | 0.15 | 2,000 | 4% |
| 2023 calendar year | 1958 / 65 | 11,442 | 42,335 | 0.15 | 2,000 | 4% |
| 2024 calendar year | 1959 / 65 | 11,980 | 44,325 | 0.15 | 2,000 | 4% |

**Pension source location:** NU428 line **58360**, numbered line 16 on p. 1 in 2019 and line 27 on p. 2
in 2020–2024, copies federal line 31400 with a printed **$2,000** maximum. Nunavut therefore uses
`federal-pension-capped`, including the federal eligibility distinctions, rather than a new NU age test.
The 2019 guide's line 58360 section expressly directs the filer to copy their federal pension amount;
the later guides' Part B eligibility conditions and the forms continue the same linkage.
The 4% non-refundable rate is NU428 line 32 on p. 2 in 2019, line 44 on p. 2 in 2020 and line 47 on
p. 2 in 2021–2024. It is distinct from the 15% age-base reduction.

No official form in this set introduces a different election, claimant rule or mid-year credit formula
for the supported receipt types. Final historical forms support `provisionalRules: false` in every year.
No credit parameter is estimated.

### Unused transfers and the 2019 form redesign

Every year's NU(S2), p. 1, has one pool: line 1 young-child amount, line 2 age, line 3 pension, line 4
disability and line 5 designated tuition; line 6 totals them. The senior back-fill must preserve the
existing young-child claimant/transfer behavior and subtract donor capacity **once**. Disability and tuition
are paper-form dependencies, not newly supported inputs in this research task.

All six schedules condition the transfer on equivalent federal Schedule 2 eligibility and require the
spouse's actual NU428 amounts, or the amounts they would enter if not filing. Their cross-territory note
does not authorize applying the ordinary resident calculation to spouses resident in different provinces.
The federal relationship-breakdown exclusion and retained-pension eligibility remain as documented in
[FED.md](FED.md). This transfer moves a credit base, not cash or pension income.

| Tax year | NU(S2) line 7 first-bracket limit | Above that limit | Donor deductions before subtracting capacity from the pool |
| --- | ---: | --- | --- |
| 2019 | 45,414 | NU428 line 46 ÷ 4% | S2 line 8: NU428 58040, 58240, 58280, 58300, 58305, plus NU(S11) line 17 |
| 2020 | 46,277 | NU428 line 8 ÷ 4% | S2 lines 8–11: NU428 58040, numbered line 24 and 58560 |
| 2021 | 46,740 | NU428 line 8 ÷ 4% | Same as 2020 |
| 2022 | 47,862 | NU428 line 8 ÷ 4% | Same as 2020 |
| 2023 | 50,877 | NU428 line 8 ÷ 4% | Same as 2020 |
| 2024 | 53,268 | NU428 line 8 ÷ 4% | Same as 2020 |

In 2019 the adjusted-income/result lines are S2 **9/10**; from 2020 they are **12/13**. NU428's tax
calculation moved from Part B to Part A. These are layout/line-number changes, not a new transfer rule.
The supported deductions are the year's BPA plus the CPP/QPP and EI/eligible QPIP credit bases. In
2020–2024 numbered NU428 line 24 explicitly totals lines 20–23, the same four contribution bases that
2019 S2 lists individually. The [2019 NU(S11)](../2019/sources/241-nu-s11.txt), p. 2, line 17, copies
tuition used to NU428 line 58560. Do not treat every credit, spouse claim or incoming transfer as a deduction.

Thus `schedule2-unused-base` fits **2019–2024**. No new `program` ID or year check is needed. The year's
ordinary bracket/BPA data supply the indexed dependencies; the table is a paper-form mapping checklist,
not an instruction to change unrelated tax data. Unused relief remains limited by the recipient's tax.

### Ready-to-paste credit blocks

These use 2025's exact keys and nesting. Add the year's guide, NU428, worksheet and NU(S2) URLs from the
linked extract headers to that year's `sources`; do not copy the 2025 URLs as historical evidence.

#### 2019

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 10214, threshold: 37790, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2020

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 10408, threshold: 38508, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2021

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 10512, threshold: 38893, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2022

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 10764, threshold: 39826, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2023

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 11442, threshold: 42335, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2024

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 11980, threshold: 44325, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

### Independent arithmetic and 2024-to-2025 continuity

At each year's threshold plus $1,000, the paper worksheet subtracts $150 from the maximum. The resulting
bases, in year order, are **10,064; 10,258; 10,362; 10,614; 11,292; 11,830**. Gross age relief is 4% of
those bases. An eligible pension base of $2,000 produces **$80** gross territorial relief in every year;
$1,600 produces $64. Apply non-refundable limits after this arithmetic.

For a separate transfer example, take a 65-year-old donor with net and taxable income both $20,000,
including $2,000 of eligible pension receipts, no contribution/tuition deductions and no young-child claim.
The donor receives the full age maximum. S2 capacity is `20,000 - BPA`; the eligible recipient has enough tax.

| Year | Published BPA on NU428 line 58040 | Donor capacity | Unused age-plus-pension base | Recipient relief at 4% |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 16,000 | 4,000 | 8,214 | 328.56 |
| 2020 | 16,304 | 3,696 | 8,712 | 348.48 |
| 2021 | 16,467 | 3,533 | 8,979 | 359.16 |
| 2022 | 16,862 | 3,138 | 9,626 | 385.04 |
| 2023 | 17,925 | 2,075 | 11,367 | 454.68 |
| 2024 | 18,767 | 1,233 | 12,747 | 509.88 |

These are independent paper calculations, not engine snapshots or changed golden expectations. Future tests
must also exercise the shared child pool, contribution deductions, both transfer directions, the first-bracket
branch, age 64/65, age-taper boundaries and federal pension classification boundaries.

| Parameter | 2024 final forms | 2025 production data / final form | Result |
| --- | ---: | ---: | --- |
| Age maximum | 11,980 | 12,303 | +323, published values |
| Age threshold | 44,325 | 45,522 | +1,197, published values |
| Minimum age / age reduction | 65 / 15% | 65 / 15% | Unchanged |
| Pension maximum / credit rate | 2,000 / 4% | 2,000 / 4% | Unchanged |
| S2 bracket limit / BPA | 53,268 / 18,767 | 54,707 / 19,274 | Year's ordinary tax data |
| Program IDs / provisional flag | Blocks above / false | Same / false | No rule-shape change |

The 2025 comparators are supported by the cached [worksheet](../138-senior-credit-rules/sources/nu-worksheet-2025.txt),
[NU428](../138-senior-credit-rules/sources/nu-428-2025.txt),
[NU(S2)](../138-senior-credit-rules/sources/nu-s2-2025.txt) and
[guide](../2025/sources/nu-guide-2025.txt), consistent with [#138](../138-senior-credit-rules.md).

## #220 — provincial seniors' supplement: NU SCSB

### Scope, eligibility, income definition and reporting

The Senior Citizen Supplementary Benefit existed throughout 2019–2024. It is a flat payment **per eligible
adult per month**, conditional on federal GIS or qualifying Allowance receipt and ordinary Nunavut residence;
it is not a second Nunavut net-income taper. The [Act](../21-provincial-supplements/sources/territories-nu-act.txt),
ss. 1, 3–4 and 7, PDF pp. 4–5 (printed pp. 1–2), establishes monthly federal-benefit receipt, ordinary
residence excluding visitors/transients, payment through the month of death and payment through Canada.
It does not impose an independent age-65 gate on the Allowance spouse.

Use the relevant year's federal GIS/Allowance income rules and monthly eligibility. There is no NU-specific
income threshold, earnings exemption, household taper or separate July–June NU rate in the sources reviewed.
Prior-year federal assessment periods can change entitlement in July; they do not change a flat NU rate
unless NU separately changes it. The existing implementation's current-income proxy is an acknowledged model
assumption, not a historical statutory income definition. Federal back-fill must be available for these years.

**2019 wording change:** [S.Nu. 2019, c. 12](../21-provincial-supplements/sources/territories-nu-amend-2019.txt),
assented **June 6, 2019**, ss. 2 and 4, PDF p. 1, replaces the old spouse's-allowance terminology with
Allowance under the federal Old Age Security Act. It does not change the amount or the supported married
GIS/Allowance path. It is not evidence that survivors first became eligible that day. Survivor interpretation
and commencement verification for any claimed expansion remain open; the engine supports the spouse's
Allowance only. No new program is needed merely for this terminology change within supported households.

The [2020 Legislation Act extract](../2020/sources/196-nu-legislation-act.txt), s. 142(3) and (70), PDF/printed
pp. 65–66 and 74, changes regulation-making/agreement administration. It supplies no new benefit rate,
claimant test or taper; do not mistake the Act-index amendment warning for a second cash formula.

**Reporting:** retain `reporting: {kind: t5007, exemptThrough: 0}`. Nunavut's
[February 11, 2019 notice](../2019/sources/196-nu-t5007.txt), paragraphs 1–3, distinguishes the $500
slip-issuance threshold from the obligation to report smaller benefits. The source covers 2018 receipts and
establishes that treatment already existed before this back-fill period; the current program also confirms
annual T5007 reporting. Zero here means no exclusion of receipts from reportable income, not a promise that
every small payment produces a slip. The
[CRA T5007 instructions](../21-provincial-supplements/sources/territories-t5007.txt), Box 11, send the amount
to lines **14500 and 25000**. Co-resident spouses use the higher-net-income reporter
(the named recipient at a tie). Cash entitlement and tax reporting must remain separate; the equal deduction
does not remove the receipt from net-income-tested age credits. Do not feed it back into GIS entitlement.

### Rates, effective dates and unresolved transition

| Evidence | Official value and exact location | Effective-date conclusion |
| --- | --- | --- |
| [Amount of Benefit Regulations](../21-provincial-supplements/sources/territories-nu-regulation.txt), PDF pp. 1 and 3, s. 1 | **$200 a month**; consolidation lists R-006-2015 in force March 27, 2015 | Legal text supports $200 entering 2019; the administrative [April 8, 2015 notice](../2019/sources/196-nu-rate-increase-2015.txt), effective-date paragraph, instead dates payment of the increase to April 1, 2015. Both predate this task. |
| [March 4, 2020 Hansard](../2020/sources/196-nu-hansard-march4.txt), PDF p. 86, printed p. 5300, Minister Sheutiapik's final reply to Towtongie | Current payment **$200 per month** | Direct dated confirmation on March 4, 2020; no later 2020 effective-date instrument was located. |
| [March 5, 2021 Hansard](../2021/sources/196-nu-hansard-march5.txt), PDF p. 76, printed p. 7520, proposed 2021–22 budget | Additional **$660,000** for senior supports | Supports the timing of a planned increase, but a budget allocation is not a published $300 commencement date. |
| [Turaaqtavut accomplishments](../2021/sources/196-nu-mandate-accomplishments.txt), PDF p. 22, printed p. 18, Year Three accomplishments | Explicit increase of SCSB to **$300 per month** | Tabled September 16, 2021; states an accomplished increase, but not its first payable month. The file's modification date is not commencement. |
| [2021–22 poverty report](../2021/sources/196-nu-poverty-report-2021-22.txt), PDF/printed p. 23, Outcome 7, SCSB row | **$300/month**, automatic monthly federal administration | Confirms the administrative rate for the report period; does not identify the changeover month. |
| [2022–23 poverty report](../2022/sources/196-nu-poverty-report-2022-23.txt), PDF/printed p. 24, Outcome 7, SCSB row | **$300/month** | Same rate in the next fiscal period. |
| [2023–24 poverty report](../21-provincial-supplements/sources/territories-phase2-nu-report-2024.txt), PDF/printed p. 31, Outcome 7, SCSB row | **$300/month**, also describes recipients January–April 2024 | Confirms continuation into calendar 2024. |

The reports' loose reference to Old Age Supplement is not authority for paying SCSB on **OAS alone**.
The Act requires GIS/Allowance, and the [current official program](../2024/sources/196-nu-scsb-program.txt)
agrees. Similarly, the prior [territorial inventory](../21-provincial-supplements/territories.md) flags a
policy age-range typo; never implement a 60–84 Allowance category.

The [September 16, 2021 Hansard](../2021/sources/196-nu-hansard-september16.txt), PDF p. 58, printed p. 8758,
records the tabling of document 428–5(2), establishing that the accomplishments report was public in 2021.
It does not identify the first $300 payment date.

The official legislative index still links the $200 consolidation. This pass inspected the **2020 and 2021
Gazette Part II issues** without locating the later SCSB amount amendment. That is a bounded unsuccessful
search, not proof that no authorizing instrument exists. The administrative increase is published; its legal
authority and precise payment commencement are unresolved. In particular, **April 1, 2021 is not established
by the fiscal-year budget evidence**.

| Calendar year | Implementation finding against 2025 | Data/program decision |
| --- | --- | --- |
| 2019 | $200, rather than 2025's $300; supported GIS/spouse path has the same flat monthly shape | Existing ID, `monthly: 200`; do not add a separate taper. 2019 legal terminology caveat above. |
| 2020 | $200 is directly confirmed in March; exact end date of this rate not located | Same ID if $200 continued all year. Confirm transition before claiming a final whole-calendar result. |
| 2021 | Increase to $300 accomplished in the dated 2021 report; start month unknown | No final annual YAML supplied. If the increase is mid-year, current one-rate schema cannot express it. |
| 2022 | Published $300 continued after the dated 2021 increase | Existing ID, `monthly: 300`, with unresolved authorizing-instrument caveat. |
| 2023 | Published $300; same supported monthly eligibility | Existing ID, `monthly: 300`, same authority caveat. |
| 2024 | Published $300; continuous administrative evidence into 2024 | Existing ID, `monthly: 300`, same authority caveat; matches 2025's amount. |

If the transition proves mid-2021 (or late 2020), introduce a period-aware **new program ID**, for example
`territorial-senior-supplement-periods`, with effective-month/rate entries. Multiply each eligible month by
its rate; do not average the year's rates, since birthdays or months without federal receipt change the
answer. A rate change between calendar years alone is data under the existing ID. This research establishes
neither a new claimant election nor an absence year that should have no supplement YAML.

### Supplement YAML and its evidence limits

The following blocks reproduce 2025's key structure. The rates themselves are officially published, so no
`estimated: true` is attached. The 2025 estimate comment concerns unresolved authority/continuation; it is
not evidence that $300 was derived. Keep the authority/timing limitations visible in the implementation note
and resolve them before claiming full historical precision.

#### 2019; 2020 only after confirming full-year continuity

```yaml
seniorSupplements:
  - program: territorial-senior-supplement
    name: Nunavut Senior Citizen Supplementary Benefit
    params:
      monthly: 200
    reporting:
      kind: t5007
      exemptThrough: 0
```

#### 2021

No ready-to-paste block: the first $300 month and any retroactivity are not sourced. Do not paste either a
flat $200 or flat $300 for the full year, infer a payment date from a budget year, or assign zero.

#### 2022, 2023 and 2024 — published administrative rate

Paste this separately into each year if implementing the published administrative rate with the authority
gap disclosed; it is not a reconciliation of the stale regulation.

```yaml
seniorSupplements:
  - program: territorial-senior-supplement
    name: Nunavut Senior Citizen Supplementary Benefit
    params:
      monthly: 300
    reporting:
      kind: t5007
      exemptThrough: 0
```

For a continuously qualifying adult, independent arithmetic gives **$2,400/year** at $200/month or
**$3,600/year** at $300/month; two eligible adults receive $4,800 or $7,200. One month at the respective
rates gives $200 or $300, and reporting still includes it despite no required slip at that small total.
These are rate illustrations, not a resolved 2021 total. In 2024-to-2025 continuity, the administrative
monthly rate remains **300**, the eligibility dispatch remains federal receipt, and reporting remains
`t5007`/`0`; the existing legal-rate evidence gap also carries into 2025.

### Estimates, missing evidence and implementation handoff

- **Estimates proposed: none.** The six credit blocks and the $200/$300 monthly amounts are published
  official figures. No indexed reconstruction, averaged transition rate or guessed start date is proposed.
- **Missing:** the $300 authorizing instrument, its first payable month and any retroactivity. The evidence
  narrows the change from $200 confirmed March 2020 to an accomplished increase reported in 2021, but does
  not certify every month of 2020/2021. Resolve before final calendar-year supplement fixtures.
- **Claimant gap:** verify the survivor Allowance interpretation, including pre/post-2019 wording, if that
  federal path enters scope. It remains outside the 2025 implementation too; do not silently expand coverage.
- **Source access:** government web/PDF requests returned HTTP 403 for several NU pages. The two notices
  and current program are preserved as labelled official browser/search evidence notes, without invented hashes;
  newly downloaded Assembly/legislation PDFs have normal `fetch-source` headers. Existing CRA and legal
  caches were reused. No secondary source supplies a proposed parameter.
- **Scope:** the #21 inventory routes home fuel/property assistance elsewhere; this pass covers only the
  SCSB that 2025's `seniorSupplements` reads. It does not add funeral, housing, fuel or Inuit trust programs.
- **Coder work remaining:** implement separately, preserve existing goldens, add historical rule/boundary
  cases and independent calculations, and update coverage disclosures. This PR closes neither issue.
