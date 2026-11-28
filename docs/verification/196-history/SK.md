# SK age and pension credits (#196) and seniors' supplements (#220), 2019–2024

Research only; checked **2026-11-28**. Class: **Data**. Collector: **Codex Sol (`gpt-6.1-sol`), `xhigh`**.
Only this note, new `196-sk-` source extracts and their index rows change. Production data, engine, tests and
goldens are unchanged. This supplies implementation inputs, not completion of either issue. All amounts are CAD.
PDF pages below count sheets from the beginning; printed Gazette pages are identified separately. Cached
extract headers and each year's `sources/INDEX.md` retain the official URL, retrieval date and original SHA-256.
Existing CRA forms, guides and SK(S2)s are reused.

**Findings:** all six years' non-refundable credits fit the 2025 programs. SIP existed throughout the period.
Its monthly maxima and reduction coefficients changed on **July 1, 2021, 2022 and 2023**; its at-home positive
minimum rose from **$10 to $15 on July 1, 2021**. The current annual scalar SIP schema cannot describe those
three split calendar years. All numeric parameters are published; the basic-only GIS/Allowance interpretation
remains an explicitly qualified estimate, as in 2025.

## #196 — provincial age and pension credits

### Annual parameters and effective dates

Each row applies for the **January 1–December 31 tax year named**. Both age-based credits require age **65 by
December 31** in the ordinary living-person case. `maximum`, `threshold` and supplementary `amount` are credit
bases, not tax dollars. The ordinary age amount uses individual federal **net income, line 23600**, with a
**15%** reduction of the base above the threshold and a zero floor. Worksheet SK428, page 1, line 58080,
publishes the birth-year test, maximum, threshold and reduction rate in each year.

| Tax year / effective date | Birth year or earlier | Age maximum | Age threshold | Pension cap | Supplementary base | Worksheet, page 1, line 58080 | SK428 amount/rate locations |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 2019-01-01 | 1954 | 4,894 | 36,430 | 1,000 | 1,292 | [2019 worksheet](../2019/sources/provincial-5008-d.txt) | [2019 SK428](../2019/sources/provincial-5008-c.txt): p.1 lines 2/12/18; p.2 line 33 |
| 2020-01-01 | 1955 | 4,894 | 36,430 | 1,000 | 1,292 | [2020 worksheet](../2020/sources/provincial-5008-d.txt) | [2020 SK428](../2020/sources/provincial-5008-c.txt): p.1 lines 10/19; p.2 lines 32/48 |
| 2021-01-01 | 1956 | 4,942 | 36,794 | 1,000 | 1,305 | [2021 worksheet](../2021/sources/provincial-5008-d.txt) | [2021 SK428](../2021/sources/provincial-5008-c.txt): p.1 lines 10/19; p.2 lines 33/52 |
| 2022-01-01 | 1957 | 5,061 | 37,677 | 1,000 | 1,336 | [2022 worksheet](../2022/sources/provincial-5008-d.txt) | [2022 SK428](../2022/sources/provincial-5008-c.txt): p.1 lines 10/19; p.2 lines 33/52 |
| 2023-01-01 | 1958 | 5,380 | 40,051 | 1,000 | 1,421 | [2023 worksheet](../2023/sources/provincial-5008-d.txt) | [2023 SK428](../2023/sources/provincial-5008-c.txt): p.1 lines 10/19; p.2 lines 32/51 |
| 2024-01-01 | 1959 | 5,633 | 41,933 | 1,000 | 1,487 | [2024 worksheet](../2024/sources/provincial-5008-worksheet.txt) | [2024 SK428](../2024/sources/provincial-5008-c.txt): p.1 lines 10/19; p.2 lines 32/51 |

In the last column, the locations respectively identify age, supplementary, pension and the **10.5%**
non-refundable credit rate. The rate is unchanged throughout and
already comes from the first provincial bracket; do not add another rate under `seniorCredits`.

Each year's CRA guide supplies the claimant and pension rules at the following section headings:

| Tax year | CRA provincial guide | Rule locations |
| --- | --- | --- |
| 2019 | [2019 guide](../2019/sources/241-sk-guide.txt) | Lines 58210, 58220, 58360; Form SK428 / non-refundable credits |
| 2020 | [2020 guide](../2020/sources/241-sk-guide.txt) | Same sections |
| 2021 | [2021 guide](../2021/sources/241-sk-guide.txt) | Same sections |
| 2022 | [2022 guide](../2022/sources/241-sk-guide.txt) | Same sections |
| 2023 | [2023 guide](../2023/sources/241-sk-guide.txt) | Same sections |
| 2024 | [2024 guide](../2024/sources/241-sk-guide.txt) | Same sections |

Line 58360 takes federal line 31400, capped at $1,000. Thus `federal-pension-capped` applies in every year,
including the federal age/survivor eligibility distinctions. No additional SK election or pension-claimant
option was found. Federal pension classification and splitting elections belong to the separately dispatched
federal history work; provincial unused-credit transfers do not themselves split pension income.

Line 58220 allows the senior supplementary base regardless of net income, provided the claimant meets the
age and Saskatchewan residence conditions. It has **no income taper**, and can survive full exhaustion of the
ordinary age amount. For a deceased return the guides require age 65 before death and Saskatchewan residence
at death; the ordinary full-year model does not represent special deceased or emigrant returns. Pension relief
also requires Saskatchewan residence at year-end. Final filing documents support `provisionalRules: false`.

For ordinary residents, every year's credit formulas are:

```text
ageBase = ageAtDecember31 >= 65
  ? max(0, maximum - 0.15 * max(0, ownLine23600 - threshold)) : 0
pensionBase = min(1000, ownFederalLine31400)
supplementaryBase = ageAtDecember31 >= 65 ? amount : 0
creditDollars = 0.105 * allowedCreditBase, limited by provincial tax capacity
```

Do not use the worksheets' rounded upper-income cutoffs to interpolate the taper. For example, the 2024
continuous zero is `41933 + 5633 / 0.15 = 79486.333…`, while its worksheet prints $79,487.
This arithmetic check is not an estimated parameter.

### Transfers and the shared child-credit pool

All six years use **`schedule2-unused-base`**. Each SK(S2), page 1, pools dependent-child, age, senior
supplementary, pension and disability bases on lines 1–6. It subtracts the donor's adjusted tax capacity once,
floors the unused pool at zero and transfers it to SK428 line 58640. Do not calculate separate child and senior
unused pools that each deduct the donor's full capacity. Unsupported disability/tuition inputs do not become
supported merely because the complete form is described here.

| Tax year | Official SK(S2), page 1 | First-bracket ceiling | Donor equivalent tax base above ceiling | Prior bases deducted before testing unused pool |
| --- | --- | ---: | --- | --- |
| 2019 | [2019 SK(S2)](../2019/sources/241-sk-s2.txt), lines 7–10 | 45,225 | SK428 line 47 / 10.5% | S2 line 8: SK428 lines 58040, 58240, 58280, 58300, 58305, 58357, plus SK(S11) line 5 |
| 2020 | [2020 SK(S2)](../2020/sources/241-sk-s2.txt), lines 7–13 | 45,225 | SK428 line 8 / 10.5% | S2 lines 8–11: SK428 line 58040 + line 29 + line 58560 |
| 2021 | [2021 SK(S2)](../2021/sources/241-sk-s2.txt), lines 7–13 | 45,677 | SK428 line 8 / 10.5% | S2 lines 8–11: SK428 line 58040 + line 31 + line 58560 |
| 2022 | [2022 SK(S2)](../2022/sources/241-sk-s2.txt), lines 7–13 | 46,773 | SK428 line 8 / 10.5% | S2 lines 8–11: SK428 line 58040 + line 31 + line 58560 |
| 2023 | [2023 SK(S2)](../2023/sources/241-sk-s2.txt), lines 7–13 | 49,720 | SK428 line 8 / 10.5% | S2 lines 8–11: SK428 line 58040 + line 30 + line 58560 |
| 2024 | [2024 SK(S2)](../2024/sources/241-sk-s2.txt), lines 7–13 | 52,057 | SK428 line 8 / 10.5% | S2 lines 8–11: SK428 line 58040 + line 30 + line 58560 |

Below the ceiling the equivalent base is the donor's taxable income, line 26000. Above it, use bracket tax
before credits divided by 10.5%. Subtract the specified BPA and prior bases, floor capacity at zero, then
subtract capacity from the combined transferable pool. These ceilings already belong in yearly brackets;
the 2019 rearrangement of the form needs no new program id for supported age/pension/child behavior.
The 2021–2022 prior subtotal also includes the temporary home-renovation base at SK428 line 58340; retain
that ordering if this currently unsupported expense is added later. Do not substitute final tax payable for
the donor's bracket tax, or include incoming transfers in the donor's own capacity.

Every S2 requires eligibility for the equivalent federal Schedule 2 claim, permits a calculation for a spouse
who does not file and flags special rules for a spouse outside Saskatchewan. Every guide's line 58210 also
requires the lower-taxable-income spouse to claim the dependent-child base first, with unused amounts
transferred through SK(S2). This is unchanged from 2025; preserve the existing claimant allocation. Age and
supplementary entitlement belong to each eligible adult; the child claimant rule is not an age claimant rule.

### Ready-to-paste annual YAML

Use each block in the corresponding SK file. All keys and program ids match 2025 exactly. No credit parameter
is estimated, no credit needs a new program id, and no mid-year credit change was found in the six packages.

**2019**

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4894, threshold: 36430, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  supplementary: {program: senior-supplementary-base, params: {minimumAge: 65, amount: 1292}}
```

**2020**

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4894, threshold: 36430, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  supplementary: {program: senior-supplementary-base, params: {minimumAge: 65, amount: 1292}}
```

**2021**

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4942, threshold: 36794, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  supplementary: {program: senior-supplementary-base, params: {minimumAge: 65, amount: 1305}}
```

**2022**

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5061, threshold: 37677, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  supplementary: {program: senior-supplementary-base, params: {minimumAge: 65, amount: 1336}}
```

**2023**

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5380, threshold: 40051, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  supplementary: {program: senior-supplementary-base, params: {minimumAge: 65, amount: 1421}}
```

**2024**

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5633, threshold: 41933, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  supplementary: {program: senior-supplementary-base, params: {minimumAge: 65, amount: 1487}}
```

### 2024 → 2025 continuity

The [2025 worksheet](../138-senior-credit-rules/sources/sk-worksheet-2025.txt), p.1 line 58080, confirms
**5,785 / 43,066 / 15%**. [2025 SK428](../138-senior-credit-rules/sources/sk-428-2025.txt), p.1 line 19
and p.2 lines 33/52, confirms **2,028 supplementary / 1,000 pension / 10.5%**. These match
`data/years/2025/provinces/SK.yaml`. Relative to 2024, the age maximum rises 152, threshold 1,133 and
supplementary base 541; the other credit parameters and rule shapes continue. Use the published 2024
supplementary base, not the larger 2025 base carried backward. The
[2025 guide](../2025/sources/sk-guide-2025.txt), lines 58220/58360, and
[2025 SK(S2)](../138-senior-credit-rules/sources/sk-s2-2025.txt), lines 1–13, confirm continuing eligibility
and the shared transfer pool. The supplementary credit is separate from SIP cash below.

## #220 — Saskatchewan Seniors Income Plan (SIP)

### Source chain and all parameter periods

SIP was already operating before 2019; **none of the requested years is an absent-program year**.
The official [Table of Regulations](../2023/sources/196-sk-sip-amendment-history.txt), PDF pp.27–28
(printed S-27/S-28), lists amendments to sections 4–6 and their effective dates. It confirms no intervening
rate amendments between July 2015 and July 2021, then July 2022 and July 2023. Read the effective-date
column, not the Gazette publication date. The following publications establish the literal parameters:

- [SR 53/2015](../2019/sources/196-sk-sip-amendment-2015.txt), PDF p.23, printed p.599, sections 3–5:
  $270/$235 maxima and 1.422/1.518/4.262 coefficients, effective **July 1, 2015**.
- [Archived July 2013 regulations](../2020/sources/196-sk-sip-regulations-2013.txt), p.5 section 6:
  positive monthly minimum $10 at home and $5 in a facility. Annotation: SR 42/2012 section 7;
  the amendment-history table dates the rule to **July 1, 2012**, continuing until June 30, 2021.
- [SR 74/2021](../2021/sources/196-sk-sip-amendment-2021.txt), PDF pp.27–28, printed pp.455–456,
  sections 3–6: $300/$265; 1.58/1.715/4.688; at-home minimum $15, facility minimum $5;
  effective **July 1, 2021**. The [July 2021 release](../2021/sources/196-sk-sip-increase-2021.txt),
  paragraphs 1 and 3, independently confirms maxima and the $10 → $15 minimum change.
- [SR 53/2022](../2022/sources/196-sk-sip-amendment-2022.txt), PDF p.13, printed p.389, sections 3–5:
  $330/$295; 1.74/1.91/5.50; effective **July 1, 2022** (filed June 30, before commencement).
- [Regulations consolidated through SR 39/2023](../2023/sources/196-sk-sip-regulations-2023.txt), pp.4–5,
  sections 4–6: $360/$325; 1.90/2.10/6.55; at-home minimum $15. The amendment-history table supplies
  **July 1, 2023** commencement. The [SIP-1 07/23 factsheet](../2024/sources/196-sk-sip-factsheet-2023.txt),
  p.2, independently dates the $360/$325 maxima and $15 minimum to July 1, 2023.

Every amount and coefficient below is directly published. `couple` means **per pensioner**, not the couple's
combined maximum. A pensioner whose spouse is not a pensioner uses `single`, with the appropriate separate
federal category. `allowanceDivisor` is **3 in every period**, printed in section 5(2)(a)(iv)(A) of each
coefficient amendment; subclause (B) also charges one coefficient for a nonzero remainder below $3.

| Applicable calendar months | Parameter-rule effective date | `single` / month | `couple` / person / month | `minimum` / month, at home | `singleMultiplier` | `coupleMultiplier` | `neitherMultiplier` | `allowanceDivisor` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 Jan–Dec | 2015-07-01; minimum 2012-07-01 | 270 | 235 | 10 | 1.422 | 1.518 | 4.262 | 3 |
| 2020 Jan–Dec | Same | 270 | 235 | 10 | 1.422 | 1.518 | 4.262 | 3 |
| 2021 Jan–Jun | Same | 270 | 235 | 10 | 1.422 | 1.518 | 4.262 | 3 |
| 2021 Jul–Dec | 2021-07-01 | 300 | 265 | 15 | 1.58 | 1.715 | 4.688 | 3 |
| 2022 Jan–Jun | 2021-07-01 | 300 | 265 | 15 | 1.58 | 1.715 | 4.688 | 3 |
| 2022 Jul–Dec | 2022-07-01 | 330 | 295 | 15 | 1.74 | 1.91 | 5.50 | 3 |
| 2023 Jan–Jun | 2022-07-01 | 330 | 295 | 15 | 1.74 | 1.91 | 5.50 | 3 |
| 2023 Jul–Dec | 2023-07-01 | 360 | 325 | 15 | 1.90 | 2.10 | 6.55 | 3 |
| 2024 Jan–Dec | 2023-07-01 | 360 | 325 | 15 | 1.90 | 2.10 | 6.55 | 3 |

### Income, eligibility, minimums and reporting

The 2013 and 2023 regulations, p.3 section 2, define a pensioner as receiving OAS and GIS and define the
payment period as **July 1–June 30**. Their p.4 section 3 bases entitlement on that month's federal GIS
entitlement. Section 5 uses the federal rate tables then in force: Table 1 single, Table 2 spouse pensioner,
Table 3 spouse neither pensioner nor Allowance recipient, Table 4 spouse receiving Allowance. There is no
independent SK taxable-income taper threshold to copy into YAML. Federal GIS employment exemptions,
income bands and quarterly OAS-linked offsets must come from the appropriate historical federal data.

The 2023 factsheet, p.1 headings “Who is eligible?” and “How do I apply”, confirms age 65+, permanent SK
residence, full or partial OAS plus GIS, annual reassessment in July and no separate SIP application. Its income
description lists CPP, interest, dividends, private pensions and wages, excludes OAS/GIS and excludes assets.
The older regulations establish the continuing GIS link; the 2023 factsheet is not proof that an arbitrary
2023 income cutoff applies to 2019. The 2025 implementation's current-income proxy for lagged federal benefit
assessment is still a modelling assumption, not a historical statutory change.

For each month's category, calculate the federal reduction and then:

```text
ordinary GIS categories: raw = max(0, applicableMaximum - multiplier * GISReduction)
Allowance spouse: raw = max(0, single - singleMultiplier * ceil(AllowanceReduction / 3))
payment = raw > 0 ? max(applicablePositiveMinimum, raw) : 0
annualSIP = sum(the twelve monthly payments)
```

**Estimate retained:** 2025 applies those coefficients to **basic** GIS/Allowance loss, excluding federal
additional/top-up loss. The regulations say GIS/Allowance reduction without explicitly separating the top-up.
The [existing #21 reconciliation](../21-provincial-supplements.md), “Review round 1” / Saskatchewan discussion,
derives basic-only treatment from all four current administered at-home cutoff rows; its underlying
[official table](../21-provincial-supplements/sources/sk-current.txt), Benefits, gives $4,560/$7,440/$11,808/$9,120
for October 2026. This is an inference, **not a published historical parameter**. No archived 2019–2022
administered cutoff table was located to independently validate carrying that interpretation backward.
Keep `estimated: true` for SIP; the coefficient values themselves are not estimated, rounded or indexed.
Do not reuse the October 2026 cutoffs as historical inputs. Obtain historical administered tables or ministry
confirmation before describing earlier nonmaximum awards as independently verified. A different treatment
of the federal top-up, if established, would need a distinct rule/program, not altered literal coefficients.

The 2023 factsheet, p.2 “Will I receive a T5007 slip”, says slips are issued for calendar-year benefits above
$500 and that SIP is non-taxable but reportable for GST-credit filing. This $500 is a **slip-issuance** rule,
not evidence of a recipient exemption. Preserve 2025's `reporting: {kind: t5007, exemptThrough: 0}`.
The federal recipient/reporting distinction is documented in
[#21's reporting review](../21-provincial-supplements.md), “Cash recipients are recorded separately from tax reporters”,
with [CRA/federal source text](../21-provincial-supplements/sources/mbqc-phase2-federal-social-assistance.txt).
Earlier-year SIP-specific tax-slip leaflets were not located; continuity of this classification for 2019–2022
is qualified, rather than a claim to have checked a leaflet for each year. SIP remains separate cash and is
not eligible pension-credit income. The production reporting model adds reportable assistance to line 14500
and deducts it at line 25000; do not add a second taxable pension receipt.

Facility cases remain outside the 2025 at-home implementation. The 2013 regulations, p.4 section 4(2),
already set a $50 monthly facility maximum; p.5 section 6 sets a $5 positive minimum. Both persist through
2024 in the 2023 consolidation. This is an existing unsupported residence category, not a newly introduced
historical program. The current schema has no facility selector, maximum or admissions/discharges adjustment.
Full facility support would require an explicit new program/rule shape and inputs, beyond scalar back-fill.

### Ready-to-paste YAML where the annual shape fits

**2019 and 2020:** paste this identical full-year block in each year. It also describes January–June 2021
parameters, but is **not** a complete 2021 block. All numeric values come from the publications above.

```yaml
seniorSupplements:
  - program: sk-seniors-income-plan
    name: Saskatchewan Seniors Income Plan
    params:
      single: 270
      couple: 235
      minimum: 10
      singleMultiplier: 1.422
      coupleMultiplier: 1.518
      neitherMultiplier: 4.262
      allowanceDivisor: 3
    # Basic-only GIS/Allowance loss inferred as in 2025; historical cutoff tables not located.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

**2024:** same full-year parameters as 2025, effective since July 1, 2023.

```yaml
seniorSupplements:
  - program: sk-seniors-income-plan
    name: Saskatchewan Seniors Income Plan
    params:
      single: 360
      couple: 325
      minimum: 15
      singleMultiplier: 1.9
      coupleMultiplier: 2.1
      neitherMultiplier: 6.55
      allowanceDivisor: 3
    # Basic-only GIS/Allowance loss inferred from administered cutoffs, as in 2025.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

**2021–2023:** no correct full-year YAML block exists in 2025's exact scalar structure. The monthly formula
continues, but maxima and multipliers change in July; 2021's minimum also changes then. Numeric substitutions
are data changes within each period. Representing both periods requires a **new program id with dated/monthly
parameter periods**, rather than a year check inside `sk-seniors-income-plan`. The implementing coder can
choose the new id; no new production schema is proposed by this research-only change. Use the exact rows
above for months 1–6 and 7–12, retaining the Allowance remainder rule and zero-versus-positive minimum.
Do not add two ordinary SIP entries: the current evaluator would pay both for all twelve months. Averaging
the maxima, coefficients or minimums is also wrong because income-dependent zero floors and positive minimums
apply before summing the months.

### Continuity and independent implementation checks

2024's single/couple maxima, positive minimum, three coefficients and Allowance divisor match every SIP
parameter in `data/years/2025/provinces/SK.yaml`. Reporting and the basic-only qualification are unchanged.
No extra Saskatchewan election, claimant change or program commencement was found within 2019–2024 for
the supported at-home categories. The July changes are benefit-payment changes, not January tax-credit changes.

For a pensioner eligible at the maximum for all twelve months, independent multiplication of the published
monthly maxima gives these **calendar-year** totals. These are arithmetic checks, not estimated YAML values:

| Calendar year | Single maximum | Both-pensioner couple maximum, combined | Calculation for single |
| --- | ---: | ---: | --- |
| 2019 | 3,240 | 5,640 | 12 × 270 |
| 2020 | 3,240 | 5,640 | 12 × 270 |
| 2021 | 3,420 | 6,000 | 6 × 270 + 6 × 300 |
| 2022 | 3,780 | 6,720 | 6 × 300 + 6 × 330 |
| 2023 | 4,140 | 7,440 | 6 × 330 + 6 × 360 |
| 2024 | 4,320 | 7,800 | 12 × 360 |

Implementation tests should separately exercise each July transition, all four federal categories, fractional
three-decimal coefficients, Allowance losses divisible by three and with a remainder, positive awards below
the minimum and exact zero. A maximum-only case cannot verify the historical basic/top-up interpretation.
Credit tests should cover age 64/65, the age threshold and continuous zero, the supplementary base after
ordinary age exhaustion, the pension cap and both transfer directions with the shared child pool. Expectations
must come from these forms and independent arithmetic; this note changes no golden baselines.

**Open evidence questions:** historical administered tables/ministry confirmation for basic-only reductions,
and historical SIP-specific reporting leaflets for 2019–2022. There are no unsourced numeric credit amounts,
SIP maxima, minima, multipliers or divisors in the tables. All cited evidence is official; no secondary
publication supplies a parameter. Federal historical GIS rules and back-fill validation remain prerequisites
for implementing SIP, owned by their separate workstream.
