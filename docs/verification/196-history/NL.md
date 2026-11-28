# #196 / #220 Newfoundland and Labrador research, 2019–2024

Research only, checked **2026-11-28**. Dispatch: **Data; Codex Sol (`gpt-6.1-sol`); effort `xhigh`**.
This note supplies the historical NL parameters read by the 2025 implementation. It changes no data,
engine, tests or goldens. Federal pension eligibility is researched separately in [FED.md](FED.md).

**Finding:** the age/pension credits and Seniors' Benefit exist throughout 2019–2024 and retain the 2025
formula shapes. Credit amounts change annually; benefit schedules change on **July 1, 2022 and 2023**.
No new senior program ID, claimant election or age rule is needed for the supported full-year household.
However, the existing ordinary income supplement uses a whole-year annual schedule. Its interaction with
the two historical benefit schedules needs an implementation decision for 2022/2023; see below.

All dollar inputs and rates below are directly published official values. No indexed amount was invented.
The supplement blocks retain `estimated: true` only for the existing model's unverified cent-rounding
sequence and its use of current income in place of the two actual historical assessment years.

## #196: provincial age and pension credits

### Annual source map and effective periods

The existing cache was checked first. These are final annual CRA filing publications, reused without
overwriting them. Extract headers give official URL, retrieval date and original-file SHA-256.
Page references count PDF sheets from one. Guide printed pages are also given where different.
Each row's inputs apply **January 1–December 31 of that tax year**, including the unchanged rules below.

| Tax year | Provincial guide | NL428 | Worksheet NL428 | Schedule NL(S2) |
| --- | --- | --- | --- | --- |
| 2019 | [238-nl-guide](../2019/sources/238-nl-guide.txt), p.4/printed 60 Part A; p.5/61 line 58360 | [provincial-5001-c](../2019/sources/provincial-5001-c.txt), p.1 lines 58080/58360/58640; p.2 credit rate | [provincial-5001-d](../2019/sources/provincial-5001-d.txt), p.1 line 58080 | [238-nl-s2](../2019/sources/238-nl-s2.txt), p.1 |
| 2020 | [238-nl-guide](../2020/sources/238-nl-guide.txt), p.3/39 Part B; p.4/40 line 58360 | [provincial-5001-c](../2020/sources/provincial-5001-c.txt), p.1 age; p.2 pension/transfer/rate | [provincial-5001-d](../2020/sources/provincial-5001-d.txt), p.1 line 58080 | [238-nl-s2](../2020/sources/238-nl-s2.txt), p.1 |
| 2021 | [238-nl-guide](../2021/sources/238-nl-guide.txt), p.3/35 Part B; p.5/37 line 58360 | [provincial-5001-c](../2021/sources/provincial-5001-c.txt), p.1 age; p.2 pension/transfer/rate | [provincial-5001-d](../2021/sources/provincial-5001-d.txt), p.1 line 58080 | [238-nl-s2](../2021/sources/238-nl-s2.txt), p.1 |
| 2022 | [238-nl-guide](../2022/sources/238-nl-guide.txt), p.3/35 Part B; p.5/37 line 58360 | [provincial-5001-c](../2022/sources/provincial-5001-c.txt), p.1 age; p.2 pension/transfer/rate | [provincial-5001-d](../2022/sources/provincial-5001-d.txt), p.1 line 58080 | [238-nl-s2](../2022/sources/238-nl-s2.txt), p.1 |
| 2023 | [238-nl-guide](../2023/sources/238-nl-guide.txt), p.3 Part B; p.5 line 58360 | [provincial-5001-c](../2023/sources/provincial-5001-c.txt), p.1 age; p.2 pension/transfer/rate | [provincial-5001-d](../2023/sources/provincial-5001-d.txt), p.1 line 58080 | [238-nl-s2](../2023/sources/238-nl-s2.txt), p.1 |
| 2024 | [238-nl-guide](../2024/sources/238-nl-guide.txt), p.3 Part B; p.5 line 58360 | [provincial-5001-c](../2024/sources/provincial-5001-c.txt), p.1 age; p.2 pension/transfer/rate | [provincial-5001-worksheet](../2024/sources/provincial-5001-worksheet.txt), p.1 line 58080 | [238-nl-s2](../2024/sources/238-nl-s2.txt), p.1 |

For example, the official originals are the
[2019 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-19e.pdf),
[2024 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-24e.pdf),
[2024 NL428](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-24e.pdf),
[2024 worksheet](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-d/5001-d-24e.pdf) and
[2024 NL(S2)](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-s2/5001-s2-24e.pdf).
Each other year's exact original URL is retained in its linked extract.

### Complete parameter inventory and eligibility

| Effective tax year | `age.params.maximum` | `age.params.threshold` | Published zero-claim cutoff | NL428 birth-year gate | Figure location |
| --- | ---: | ---: | ---: | --- | --- |
| 2019 | 6,009 | 32,930 | 72,990 | 1954 or earlier | Same-year worksheet p.1, line 58080 opening bullets and calculation lines 1/3/5; NL428 p.1 |
| 2020 | 6,063 | 33,226 | 73,646 | 1955 or earlier | Same locations |
| 2021 | 6,087 | 33,359 | 73,939 | 1956 or earlier | Same locations |
| 2022 | 6,258 | 34,293 | 76,013 | 1957 or earlier | Same locations |
| 2023 | 6,627 | 36,316 | 80,496 | 1958 or earlier | Same locations |
| 2024 | 6,905 | 37,842 | 83,876 | 1959 or earlier | Same locations |

Amounts are CAD credit **bases**. These remaining values apply in every tax year 2019–2024:

| Key / value | Source section or figure location and meaning |
| --- | --- |
| `provisionalRules: false` | Final annual filing documents in the source map, rather than a projected payroll form. |
| `age.program: age-net-income` | Worksheet p.1, line 58080 calculation: maximum less the income reduction, floored at zero. |
| `age.params.minimumAge: 65` | NL428 p.1 birth-year gate above; full credit in the year of turning 65, without birthday-month proration. |
| `age.params.reductionRate: 0.15` | Worksheet p.1, line 58080 calculation line 5, labelled applicable rate, prints 15%. |
| `pension.program: federal-pension-capped` | Each provincial guide's line 58360 uses federal return line 31400, capped provincially. |
| `pension.params.maximum: 1000` | Guide line 58360; NL428 line 58360; NL(S2) line 2 all explicitly print $1,000. |
| `transfer: schedule2-unused-base` | Each NL(S2) p.1 pools unused bases and subtracts the donor's adjusted taxable income. |

The age taper uses **individual federal net income, line 23600**, rather than taxable income or family
income. The pension base is the smaller of federal line 31400 and $1,000. Consequently, the four supported
domestic receipt classifications in [FED.md](FED.md) carry through unchanged: RPP lifetime pension at any
age; RRIF and RRSP annuity at age 65+ or with the qualifying survivor receipt; ordinary RRSP withdrawal
ineligible. CPP/QPP, OAS and GIS do not become eligible provincial pension income. No new election is stated.

The guides require year-end NL residence for the pension credit, even for a non-resident with NL-source
income. Their general credit sections and NL(S2) retain federal-equivalent eligibility and special rules
for cross-province spouses. These blocks cover ordinary full-year residents and eligible co-resident
spouses, matching 2025's scope. They do not add special-return or split-residence handling.

For continuous inputs, calculate `max(0, maximum - 0.15 * max(0, netIncome - threshold))` directly.
The 2024 exact zero is $83,875⅓; $83,876 is the published whole-dollar cutoff, not a second taper parameter.

### Transfers and other tax inputs the calculation reads

For the supported senior pool, NL(S2) starts with donor age plus pension bases, then subtracts capacity
after BPA, the designated prior credit bases and tuition used. Above the first bracket, equivalent income
is provincial bracket tax divided by **8.7%**; otherwise it is taxable income. Floor capacity and the final
unused pool at zero. The recipient's relief is non-refundable. The $1,000 cap applies to the donor's
own pension base, without imposing a second $1,000 limit on the recipient's incoming transfer.

| Tax year | First bracket / credit rate | BPA | NL(S2) p.1: bracket-tax reference | NL(S2) prior-base subtraction / output |
| --- | --- | ---: | --- | --- |
| 2019 | 37,591 / 8.7% | 9,414 | Line 6 → NL428 line 49 | Line 7 explicitly lists 58040, 58240, 58280, 58300, 58305, 58315, 58316, 58320, 58330, plus NL(S11) line 13; final line 9 → 58640 |
| 2020 | 37,929 / 8.7% | 9,498 | Line 6 → NL428 line 8 | Lines 7–10: BPA + NL428 line 27 + tuition 58560; final line 12 → 58640 |
| 2021 | 38,081 / 8.7% | 9,536 | Line 6 → NL428 line 8 | Same as 2020 |
| 2022 | 39,147 / 8.7% | 9,803 | Line 6 → NL428 line 8 or 15 | Lines 7–10: BPA + NL428 line 35 + tuition 58560; final line 12 → 58640 |
| 2023 | 41,457 / 8.7% | 10,382 | Line 6 → NL428 line 8 or 15 | Same as 2022 |
| 2024 | 43,198 / 8.7% | 10,818 | Line 6 → NL428 line 8 or 15 | Same as 2022 |

These are existing annual tax inputs, outside `seniorCredits`. Values and line mappings come from each
year's linked NL(S2) p.1 and NL428 Part A / BPA line 58040. Prior bases include CPP/QPP, EI and **NL child
care line 58320**, as in 2025; there is no provincial employment-amount base. Other listed expense/tuition
claims are zero within the present supported inputs. The 2020/2022 layout changes do not change the
senior transfer formula and do not require a new program ID.

### Ready-to-paste credit blocks

2019:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6009, threshold: 32930, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2020:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6063, threshold: 33226, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2021:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6087, threshold: 33359, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2022:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6258, threshold: 34293, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2023:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6627, threshold: 36316, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2024:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6905, threshold: 37842, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

## #220: provincial seniors' supplements

### Legal sources, dates and complete parameter inventory

The modelled program is **Newfoundland and Labrador Seniors' Benefit**, one amount per household even if
both spouses are seniors. It is not conditional on GIS receipt. Existing evidence is reused; new caches
fill the original-law and continuity gaps:

| Source / official publication | Exact section and application |
| --- | --- |
| [Original NLR 32/16](../2019/sources/196-nl-supplement-original.txt), [official](https://www.assembly.nl.ca/legislation/sr/annualregs/2016/nr160032.htm) | Sections 2, 3(1)(a)/(c), 3(2), 4: original income definition, ordinary/senior formulas, household restriction; effective July 1, 2016, unchanged through June 30, 2022. |
| [2016 c18](../2019/sources/196-nl-supplement-act-2016.txt), [official](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2016/1618.chp.htm) | Section 2 replacing Act s.34: subsections (1), (3), (6), (10)–(12) establish income, 25% quarterly payment, one claimant, small-payment timing and base-year lag. |
| [NLR 26/22](../2022/sources/rule-nl-supplement-2022.txt), [official](https://www.assembly.nl.ca/legislation/sr/annualregs/2022/nr220026.htm) | Section 1 replacing regulation 3(1)(a)/(c); section 2 commencement **July 1, 2022**. |
| [2022 c10](../2022/sources/196-nl-act-amendment-2022.txt), [official](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2022/2210.chp.htm) | Section 12 changes pronouns in Act s.34(3)/(9)/(11); no amount, timing, income or claimant change. |
| [NLR 34/23](../2022/sources/rule-nl-supplement-2023.txt), [official](https://www.assembly.nl.ca/legislation/sr/annualregs/2023/nr230034.htm) | Section 1 replacing regulation 3(1)(a)/(c); section 2 commencement **July 1, 2023**. Existing cache is filed under 2022; its text explicitly states 2023 commencement. |
| [CRA RC4210-22](../2022/sources/provincial-rc4210.txt), [RC4210-23](../2023/sources/provincial-rc4210.txt), [RC4210-24](../2024/sources/provincial-rc4210.txt) | Each p.8, named NL income-supplement and seniors'-benefit headings: July–June maxima, non-taxability, quarterly combination with GST/HST credit. Check the 2023 cutoff discrepancy below. |
| [Seniors' Advocate, November 2023](../2023/sources/196-nl-seniors-advocate.txt), [official](https://www.seniorsadvocatenl.ca/pdfs/OSARecommendationsReportNov2023.pdf) | PDF p.11 / printed p.8, benefit table and text: $1,516, $29,402, 11.66%, and $35,000 income → approximately $863.27. This is the province's independent statutory advocate. |
| [NLR 36/25](../2024/sources/196-nl-indexation-2025.txt), [official](https://www.assembly.nl.ca/legislation/sr/annualregs/2025/nr250036.htm) | Sections 1–2 add dollar indexation of paragraph 3(c), effective **July 1, 2025**, for the 2024→2025 continuity check. No retrospective indexation in 2019–2024. |

The annual provincial guides linked under #196 also cover this benefit at **p.2** each year. The 2019/2020
guides describe age 65 during the following year; 2021–2024 describe age 64 in the return year. These are
equivalent descriptions of the enacted base-year test, not a changed eligibility rule.

For each schedule row below, **every** listed amount/rate applies from the first date through the last,
including the unchanged $15,000/$40,000 ordinary thresholds. The first row supplies January/April 2019
using the schedule already in force; it does not start the program in 2019.

| Effective payment period | `maximum` | `threshold` | `ordinaryBase` | `ordinaryExtra` | `ordinaryExtraRate` | `ordinaryExtraFrom` | `ordinarySpouse` | `ordinaryChild` | `ordinaryThreshold` | `ordinaryRate` | Figure location |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2016-07-01–2022-06-30 | 1,313 | 29,402 | 220 | 230 | 0.046 | 15,000 | 60 | 200 | 40,000 | 0.09 | Original 32/16, s.3(1)(a)(i)–(v), (c)(i)–(iii) |
| 2022-07-01–2023-06-30 | 1,444 | 29,402 | 242 | 253 | 0.0506 | 15,000 | 66 | 220 | 40,000 | 0.09 | 26/22 s.1, substituted 3(1)(a)(i)–(v), (c)(i)–(iii) |
| 2023-07-01–2024-12-31 (continues to 2025-06-30) | 1,516 | 29,402 | 254 | 266 | 0.0532 | 15,000 | 69 | 231 | 40,000 | 0.09 | 34/23 s.1, substituted 3(1)(a)(i)–(v), (c)(i)–(iii) |

The ordinary parameters reproduce paragraph 3(a) solely to determine **combined** small-payment timing.
They must not cause the ordinary benefit to be paid twice. Paragraph 3(b)'s disability component is outside
the 2025 input contract; these blocks do not claim to model disability-related timing or entitlement.

| Remaining 2025 key / value, every calendar year 2019–2024 | Source and interpretation |
| --- | --- |
| `program: nl-seniors-benefit` | Regulation s.3(c): positive maximum less 11.66% of excess adjusted income. |
| `name: Newfoundland and Labrador Seniors' Benefit` | Program heading in the annual provincial guides and CRA RC4210. Display label only. |
| `firstHalfAge: 66`, `secondHalfAge: 65` | Regulation s.3(c) age **64 in the assessment year**; Act s.34(12) specifies payment months. With age measured at December 31 of calendar year Y, Jan/Apr use Y−2 and Jul/Oct use Y−1. Hence 64+2 and 64+1. These are exact age mappings, not estimated eligibility. |
| `rate: 0.1166` | Each version of s.3(c)(iii) prints **11.66%**. |
| `smallPayment: 10` | Act s.34(10)–(11), already enacted by 2016 c18 s.2: when each remaining quarterly combined payment is strictly below $10, accelerate the remaining payments into the first such specified month. Under stable circumstances that month is July. |
| `schedules: [first, second]` | Act s.34(3)/(12): Jan/Apr take the previous July's annual schedule, Jul/Oct the current July's; each ordinary quarterly amount is 25% of the annual formula. |
| `reporting.kind: none` | Act s.34(3) deems the payment a tax overpayment; each annual guide p.2 and RC4210 p.8 describe a non-taxable tax-benefit payment. Preserve the 2025 treatment, with no T5007/line-14500 assistance added. |
| `reporting.exemptThrough: 0` | Unused sentinel when reporting is `none`; not a statutory $0 exemption threshold. |
| `estimated: true` | Current-year income proxies Y−2/Y−1 assessments; calendar formula totals round once to cents without verified administrator installment rounding. Published schedule inputs themselves are not estimates. |

The legal assessment base is federal GST/HST-credit **adjusted family net income**: both spouses' net
incomes with UCCB/RDSP income and repayment adjustments, incorporated through Act s.34(1)(a) and federal
s.122.5(1). It is not GIS income after an OAS/GIS exclusion. See RC4210-24 pp.4–5, the adjusted-family-net-
income definition. The implementation's current-income proxy cannot reproduce an actual household's
2019 payment from 2017/2018 income changes. Province residence in the payment month and return filing are
required; ordinary continuous eligibility is assumed, as in 2025.

### Calendar schedules and rule differences

| Calendar year | Jan/Apr annual maximum; income-reference year | Jul/Oct annual maximum; income-reference year | Full-year cash maximum, continuously eligible | Difference / program implication |
| --- | --- | --- | ---: | --- |
| 2019 | 1,313; 2017 | 1,313; 2018 | 1,313 | Same formula and schedule throughout; existing senior program ID, data only. |
| 2020 | 1,313; 2018 | 1,313; 2019 | 1,313 | Same. |
| 2021 | 1,313; 2019 | 1,313; 2020 | 1,313 | Same; guide's age wording is equivalent. |
| 2022 | 1,313; 2020 | 1,444; 2021 | 1,378.50 | July increase is representable by existing two schedules; ordinary-benefit integration prerequisite below. |
| 2023 | 1,444; 2021 | 1,516; 2022 | 1,480 | Same two-schedule shape; ordinary-benefit integration prerequisite below. |
| 2024 | 1,516; 2022 | 1,516; 2023 | 1,516 | Same formula and schedule throughout; existing senior program ID, data only. |

There is no unsupported/nonexistent benefit year to omit. No senior claimant election, GIS prerequisite,
per-senior doubling or mid-quarter change was found. The 2016 household restriction and Act s.34(6)
already allow only one household claimant; a CRA designation resolves competing claims without changing
the amount. Spousal separation, death, shared custody and changed residence require the statutory
month-specific rules and remain outside the stable-household input contract in every year.

**Important integration prerequisite for 2022/2023.** `credits: nl-income-supplement` currently pays the
new July schedule for the entire calendar year. The 2025 `nl-seniors-benefit` helper computes each half's
combined ordinary/senior payment, then subtracts **that half's** ordinary annual amount divided by two.
It therefore assumes the existing ordinary baseline equals the two schedules' average. That assumption
holds in 2019–2021, 2024 and 2025, but fails in 2022/2023 when ordinary rates also change in July.

For a continuously eligible single senior with constant AFNI **$35,000**, all payments are above the
small-payment boundary. Independent substitution into the enacted formulas gives:

| Calendar year | Ordinary cash: half old + half new | Senior cash before cent rounding | Combined cash before cent rounding | Result if only the senior block below is added to today's ordinary entry |
| --- | ---: | ---: | ---: | --- |
| 2022 | `(450 + 495) / 2 = 472.50` | `(1313 + 1444) / 2 − .1166 × 5598 = 725.7732` | 1,198.2732 | Existing ordinary 495 + senior 725.77 = 1,220.77; **$22.50 too much** |
| 2023 | `(495 + 520) / 2 = 507.50` | `(1444 + 1516) / 2 − .1166 × 5598 = 827.2732` | 1,334.7732 | Existing ordinary 520 + senior 827.27 = 1,347.27; **$12.50 too much** |

The senior parameters fit the existing ID. Correct combined cash additionally needs a dated ordinary
calendar-payment calculation (including its baseline subtraction), or a joint ordinary/senior calendar
program. The existing annual ordinary formula cannot express this difference by changing its scalar
parameters; give a new formula shape a **new `program` ID**, with schedule data rather than year checks.
The blocks below are ready parameter records, but **not a sufficient stand-alone implementation** for
2022/2023. Scope the ordinary correction and its baseline effects explicitly with the implementing coder.

**Source discrepancy.** RC4210-23 p.8 prints the new $1,516 maximum alongside the former **$41,787**
upper cutoff. Regulation 34/23 expressly retains 11.66% and $29,402. Their exact zero is
`29402 + 1516 / .1166 = 42403.715265…`, consistent with the **$42,404** whole-dollar cutoff in
RC4210-24 and the November 2023 Seniors' Advocate report. Use the enacted maximum/threshold/rate;
do not interpolate to the stale 2023 guide endpoint. This is not an estimated parameter.

### Ready-to-paste supplement blocks

2019, 2020 and 2021: paste this identical block into each year. The two explicit schedule entries are
required by the 2025 structure even when their numeric parameters are identical.

```yaml
seniorSupplements:
  - program: nl-seniors-benefit
    name: Newfoundland and Labrador Seniors' Benefit
    params:
      firstHalfAge: 66
      secondHalfAge: 65
      rate: 0.1166
      smallPayment: 10
      schedules:
        - maximum: 1313
          threshold: 29402
          ordinaryBase: 220
          ordinaryExtra: 230
          ordinaryExtraRate: 0.046
          ordinaryExtraFrom: 15000
          ordinarySpouse: 60
          ordinaryChild: 200
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
        - maximum: 1313
          threshold: 29402
          ordinaryBase: 220
          ordinaryExtra: 230
          ordinaryExtraRate: 0.046
          ordinaryExtraFrom: 15000
          ordinarySpouse: 60
          ordinaryChild: 200
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
    # Current income proxies prior-year AFNI; administrator installment cent rounding is unverified.
    estimated: true
    reporting:
      kind: none
      exemptThrough: 0
```

2022 (ordinary-calendar integration prerequisite above):

```yaml
seniorSupplements:
  - program: nl-seniors-benefit
    name: Newfoundland and Labrador Seniors' Benefit
    params:
      firstHalfAge: 66
      secondHalfAge: 65
      rate: 0.1166
      smallPayment: 10
      schedules:
        - maximum: 1313
          threshold: 29402
          ordinaryBase: 220
          ordinaryExtra: 230
          ordinaryExtraRate: 0.046
          ordinaryExtraFrom: 15000
          ordinarySpouse: 60
          ordinaryChild: 200
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
        - maximum: 1444
          threshold: 29402
          ordinaryBase: 242
          ordinaryExtra: 253
          ordinaryExtraRate: 0.0506
          ordinaryExtraFrom: 15000
          ordinarySpouse: 66
          ordinaryChild: 220
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
    # Current income proxies prior-year AFNI; administrator installment cent rounding is unverified.
    estimated: true
    reporting:
      kind: none
      exemptThrough: 0
```

2023 (ordinary-calendar integration prerequisite above):

```yaml
seniorSupplements:
  - program: nl-seniors-benefit
    name: Newfoundland and Labrador Seniors' Benefit
    params:
      firstHalfAge: 66
      secondHalfAge: 65
      rate: 0.1166
      smallPayment: 10
      schedules:
        - maximum: 1444
          threshold: 29402
          ordinaryBase: 242
          ordinaryExtra: 253
          ordinaryExtraRate: 0.0506
          ordinaryExtraFrom: 15000
          ordinarySpouse: 66
          ordinaryChild: 220
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
        - maximum: 1516
          threshold: 29402
          ordinaryBase: 254
          ordinaryExtra: 266
          ordinaryExtraRate: 0.0532
          ordinaryExtraFrom: 15000
          ordinarySpouse: 69
          ordinaryChild: 231
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
    # Current income proxies prior-year AFNI; administrator installment cent rounding is unverified.
    estimated: true
    reporting:
      kind: none
      exemptThrough: 0
```

2024:

```yaml
seniorSupplements:
  - program: nl-seniors-benefit
    name: Newfoundland and Labrador Seniors' Benefit
    params:
      firstHalfAge: 66
      secondHalfAge: 65
      rate: 0.1166
      smallPayment: 10
      schedules:
        - maximum: 1516
          threshold: 29402
          ordinaryBase: 254
          ordinaryExtra: 266
          ordinaryExtraRate: 0.0532
          ordinaryExtraFrom: 15000
          ordinarySpouse: 69
          ordinaryChild: 231
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
        - maximum: 1516
          threshold: 29402
          ordinaryBase: 254
          ordinaryExtra: 266
          ordinaryExtraRate: 0.0532
          ordinaryExtraFrom: 15000
          ordinarySpouse: 69
          ordinaryChild: 231
          ordinaryThreshold: 40000
          ordinaryRate: 0.09
    # Current income proxies prior-year AFNI; administrator installment cent rounding is unverified.
    estimated: true
    reporting:
      kind: none
      exemptThrough: 0
```

When implementing, append the official sources to the year's existing `sources` list; do not replace it.
The source tables above identify the original URLs for each parameter set.

## Continuity with 2025 and verification hand-off

Checked against [2025 NL.yaml](../../../data/years/2025/provinces/NL.yaml) and the existing #17/#138/#21
notes, without using their golden cell tables:

| Path | 2024 | 2025 data | Conclusion |
| --- | --- | --- | --- |
| Age maximum / threshold | 6,905 / 37,842 | 7,064 / 38,712 | Final [2025 worksheet](../138-senior-credit-rules/sources/nl-worksheet-2025.txt) p.1 publishes both new figures. Same 65+ / 15% shape. |
| Pension / transfer | 1,000 / `schedule2-unused-base` | Same | [2025 NL(S2)](../138-senior-credit-rules/sources/nl-s2-2025.txt) p.1 retains the formula. |
| Senior Jan/Apr schedule | 1,516 / 29,402 | 1,516 / 29,402 | Exact carry-through of July 2024–June 2025 entitlement. |
| Senior Jul/Oct schedule | 1,516 / 29,402 | 1,551 / 30,078 | [RC4210-25](../2025/sources/rc4210-25.txt), PAGE 8 seniors'-benefit heading, publishes the indexed values. NLR 36/25 adds indexation on July 1, 2025. |
| Ordinary schedule / age mappings / taper / small payment / reporting | 254, 266, .0532, 15,000, 69, 231, 40,000, .09; 66/65; .1166; 10; none | Same | No missing ordinary transition at this boundary; the unverified rounding convention remains explicit. |

Continuously eligible maximum calendar senior cash is **$1,516 in 2024** and **$1,533.50 in 2025**.
At constant AFNI $35,000, the 2024 senior formula is `1516 − .1166 × 5598 = $863.2732`, matching the
Advocate's published approximate $863.27 schedule row. In 2025, the two halves are $863.2732 and
`1551 − .1166 × (35000 − 30078) = $977.0948`, producing $920.184 before the model's cent rounding.
These calculations use published inputs directly, not engine snapshots.

The implementation should independently cover age 64/65, supplement year-end ages 65/66, one/two seniors,
the age-credit threshold/exact zero, eligible and ineligible pension categories, unused transfers in both
directions and donors above the first bracket. Supplement cases need both July transitions, AFNI at
$29,402 and the exact formula zeros, and combined ordinary/senior installments just below and at $10.
Preserve unrelated historical golden baselines; the ordinary-calendar correction needs its own evidence
and cases, including households without senior inputs if the ordinary program itself changes.

**Remaining evidence limits / open implementation questions:** no required numerical input is unsourced,
and no secondary source is used. Administrator installment cent rounding remains unverified. The current
provincial [calculator](https://www.gov.nl.ca/fin/tax-programs-incentives/personal/calculator/) and the
[previously cached script](../21-provincial-supplements/sources/atlantic-phase2-nl-calculator-script.txt)
also describe tiny-payment suppression, but they disagree about the $2 comparison's annual/quarterly
basis. Neither establishes a dated 2019–2024 rule; s.34's enacted less-than-$10 acceleration supplies
the blocks above. Do not introduce a guessed historical $2 cutoff. Resolve any finer administrative
rounding/payment floor separately before claiming exact penny-level benefit reproduction.

The **Coastal Labrador Seniors' Food and Heating Supplement** is a separate geographic path inventoried
under #21 but absent from 2025's implemented `seniorSupplements`.
Its [NLR 80/24](../21-provincial-supplements/sources/atlantic-nl-coastal.txt)
specifies $500 per eligible senior and district/residence/filing conditions. Historical coverage for that
unsupported path is not established by this parameter back-fill; the 2024 regulation alone does not show
that no earlier program existed. It needs explicit geographic eligibility and a separate program ID if
implemented. Service/expense-linked Aging Well at Home and heating/repair assistance remain outside
this 2025-program back-fill. There is no YAML omission here based on a claim that those programs did not exist.
