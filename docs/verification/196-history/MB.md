# MB age and pension credits (#196) and seniors' supplements (#220), 2019–2024

Research only; checked **2026-11-28**. Class: **Data**. Collector: **Codex Sol (`gpt-6.1-sol`), `xhigh`**.
No production YAML, engine, tests or goldens change. This is an implementation handoff for **Refs #196** and
**Refs #220**, not completion of either issue. All amounts are CAD; pages count PDF sheets, not printed pages.
Existing caches are reused; new extracts begin `196-mb-` and have annual index rows and original-file hashes.

**Findings:** the recurring age/pension credits, family-benefit senior terms, 55 PLUS payment tables and
refundable personal-credit terms have the same monetary parameters throughout **2019–2024 and 2025**.
The 2019 spouse-age transfer condition uses different form line numbers, with the same calculation.
The junior 55 PLUS income definition gains a shelter-assistance exclusion on **July 5, 2024**.
Separate historical-only senior payments exist in **2020 ($200 per eligible adult)** and **2022 ($300 per
eligible household)**; neither fits the two 2025 supplement programs. Their scope decisions are explicit below.

## #196 — provincial age and pension credits

### Annual values, effective dates and figure locations

Each row applies to the named **January 1–December 31 tax year**. All six use individual federal net income,
**line 23600**, an age maximum of **$3,728**, threshold **$27,749**, reduction rate **15%**, and minimum age
**65 at year-end**. The pension maximum is **$1,000**. These are published values, with no estimated indexing.

| Effective tax year | Age maximum / threshold / rate | Eligible birth year or earlier | Worksheet, page 1, line 58080 | MB428 age / pension / family-benefit locations | CRA guide pension / spouse-age condition |
| --- | --- | ---: | --- | --- | --- |
| 2019-01-01 | 3,728 / 27,749 / 15% | 1954 | [2019 worksheet](../2019/sources/provincial-5007-d.txt) | [2019 MB428](../2019/sources/mb428.txt), p.1 lines 2 / 20 / 28 | [2019 guide](../2019/sources/196-mb-guide.txt), pp.6 / 8, line 58360 / MB428-A line 5 |
| 2020-01-01 | 3,728 / 27,749 / 15% | 1955 | [2020 worksheet](../2020/sources/provincial-5007-d.txt) | [2020 MB428](../2020/sources/mb428.txt), p.1 line 10, p.2 lines 31 / 41 | [2020 guide](../2020/sources/196-mb-guide.txt), pp.6 / 9, same sections |
| 2021-01-01 | 3,728 / 27,749 / 15% | 1956 | [2021 worksheet](../2021/sources/provincial-5007-d.txt) | [2021 MB428](../2021/sources/mb428.txt), p.1 line 10, p.2 lines 31 / 41 | [2021 guide](../2021/sources/196-mb-guide.txt), pp.6 / 9, same sections |
| 2022-01-01 | 3,728 / 27,749 / 15% | 1957 | [2022 worksheet](../2022/sources/provincial-5007-d.txt) | [2022 MB428](../2022/sources/mb428.txt), p.1 line 10, p.2 lines 31 / 41 | [2022 guide](../2022/sources/196-mb-guide.txt), pp.6 / 9, same sections |
| 2023-01-01 | 3,728 / 27,749 / 15% | 1958 | [2023 worksheet](../2023/sources/provincial-5007-d.txt) | [2023 MB428](../2023/sources/mb428.txt), p.1 line 10, p.2 lines 31 / 41 | [2023 guide](../2023/sources/196-mb-guide.txt), pp.6 / 9, same sections |
| 2024-01-01 | 3,728 / 27,749 / 15% | 1959 | [2024 worksheet](../2024/sources/196-mb-worksheet.txt) | [2024 MB428](../2024/sources/mb428.txt), p.1 line 10, p.2 lines 31 / 41 | [2024 guide](../2024/sources/196-mb-guide.txt), pp.6 / 9, same sections |

The MB428 non-refundable credit conversion is **10.8%** every year: 2019 p.2 line 37, and 2020–2024
p.2 line 50. The existing first provincial bracket supplies it; it is not another `seniorCredits` field.
The guides' line 58360 sections cap the federal line 31400 amount at $1,000, supporting
`federal-pension-capped`. They require Manitoba residence at year-end. Federal pension qualification,
survivor receipts and splitting elections belong to the separately dispatched federal history work
(`docs/verification/196-history/FED.md`, absent from this checkout at the research baseline).
No additional Manitoba pension election or new age/pension claimant option was found in these six guides.

The common arithmetic is:

```text
ageBase = ageAtDecember31 >= 65
  ? max(0, 3728 - 0.15 * max(0, ownLine23600 - 27749)) : 0
pensionBase = min(1000, ownFederalLine31400)
creditDollars = 0.108 * allowedBase, limited by remaining provincial tax
```

**Printed endpoint qualification:** 2019's worksheet says to calculate through $52,602 and enter zero
above that; 2020–2024 say zero at $52,602 or more, as does the
[2025 worksheet](../138-senior-credit-rules/sources/mb-worksheet-2025.txt), p.1.
The displayed formula reaches zero at `27749 + 3728 / .15 = 52602.333…`; at $52,602 it gives a $0.05
base ($0.0054 tax). The current program implements that continuous formula, not the rounded shortcut.
This is an existing endpoint precision limitation, not evidence of a new historical rate or threshold.
The YAML below preserves the published formula and existing program. If exact shortcut behavior is required,
the current schema cannot encode a separate zero cutoff; resolve that explicitly rather than changing
`maximum`, `threshold` or a locked golden to hide the difference.

### Transfers and the family-benefit senior interaction

Every MB(S2), page 1, transfers the **unused base**, not tax dollars. Lines 1/2 contain the donor age and
pension bases, with one subtraction of adjusted donor capacity from their combined transferable pool.
Above the first-bracket ceiling, capacity starts with bracket tax divided by **10.8%**; at or below it,
capacity starts with taxable income. Subtract BPA and the designated prior non-transferable subtotal,
floor at zero, and subtract that capacity once. Disability and tuition fields exist on the forms but are
outside the currently supported senior-only pool. Both spouses must satisfy the equivalent federal
Schedule 2 eligibility; cross-province and special-return rules are not implied covered here.

| Tax year | Sourced MB(S2), p.1 | First-bracket ceiling | BPA from that year's MB428 | Capacity / transferred-base lines |
| --- | --- | ---: | ---: | --- |
| 2019 | [2019 MB(S2)](../2019/sources/196-mb-s2.txt) | 32,670 | 9,626 | Lines 6–8 / 9; line 7 lists BPA and contribution bases plus MB(S11) line 13 |
| 2020 | [2020 MB(S2)](../2020/sources/196-mb-s2.txt) | 33,389 | 9,838 | Lines 6–11 / 12; lines 7–10 add BPA, MB428 line 28 and line 58560 |
| 2021 | [2021 MB(S2)](../2021/sources/196-mb-s2.txt) | 33,723 | 9,936 | Same as 2020 |
| 2022 | [2022 MB(S2)](../2022/sources/196-mb-s2.txt) | 34,431 | 10,145 | Same as 2020 |
| 2023 | [2023 MB(S2)](../2023/sources/196-mb-s2.txt) | 36,842 | 15,000 | Same as 2020 |
| 2024 | [2024 MB(S2)](../2024/sources/196-mb-s2.txt) | 47,000 | 15,780 | Same as 2020 |

These annual bracket/BPA values already live in provincial data. The 2019 arrangement and its full-age
shortcut at net income at or below $27,749 are algebraically equivalent to `schedule2-unused-base`.
No new `program` id is needed for the form reorganization in 2020.

MB428-A adds **$2,065 for the claimant aged 65+**, plus **$2,065 for the spouse** only when an age
transfer is claimed and the donor's age base is **strictly greater than** adjusted donor capacity.
The comparison is MB(S2) **line 1 > line 8 in 2019**, and **line 1 > line 11 in 2020–2024**.
The guides in the annual evidence table state that condition; spouse age alone or a pension-only transfer
does not qualify. Equality gives no spouse-age family term. This fits `mb-family-senior-terms` unchanged.

| Effective tax year | MB428-A, p.1, figure locations |
| --- | --- |
| 2019 | [2019 family benefit](../2019/sources/mb-family-benefit.txt), lines 4/5: 2,065 each; line 11: 9% of claimant net income |
| 2020 | [2020 family benefit](../2020/sources/mb-family-benefit.txt), same lines and values |
| 2021 | [2021 family benefit](../2021/sources/mb-family-benefit.txt), same lines and values |
| 2022 | [2022 family benefit](../2022/sources/mb-family-benefit.txt), same lines and values |
| 2023 | [2023 family benefit](../2023/sources/mb-family-benefit.txt), same lines and values |
| 2024 | [2024 family benefit](../2024/sources/mb-family-benefit.txt), same lines and values |

The already-installed ordinary `familyTaxBenefit` supplies the **$2,065 basic/dependant bases**, **$2,752
child base**, **9%** reduction on claimant income, and through-age-18 child convention. Combine the senior
terms with that pool before its single reduction and 10.8% conversion. Preserve the existing higher-income
child claimant rule and documented equal-income household-minimum interpretation; do not add a second taper
or treat the family benefit as refundable.

### Ready-to-paste credit YAML — identical for each of 2019, 2020, 2021, 2022, 2023 and 2024

Append this complete block to each named year's Manitoba YAML, retaining its annual brackets, BPA and
ordinary family benefit. Add the corresponding annual MB(S2), guide, worksheet and MB428-A source URLs
from the linked cache headers to that file's `sources`. `provisionalRules: false` reflects final forms.

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 3728, threshold: 27749, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  familyBenefit: {program: mb-family-senior-terms, params: {minimumAge: 65, own: 2065, spouse: 2065}}
```

## #220 — provincial seniors' supplements

### 55 PLUS: effective dates and every recurring parameter

Both components existed in **all six years**. The authoritative payment schedules are
[M.R. 128/2008](../21-provincial-supplements/sources/mbqc-phase2-senior-original-128-2008.txt) and
[M.R. 129/2008](../21-provincial-supplements/sources/mbqc-phase2-junior-original-129-2008.txt).
Their final sections make benefits effective **April 1, 2008**, rather than the August registration date.
The [archived senior consolidation](../21-provincial-supplements/sources/mbqc-mb-senior-pre-dec2025.txt)
was current **August 15, 2008–December 11, 2025**. The
[archived official junior PDF](../2019/sources/196-mb-junior-regulation-before-july-2024.txt) was current
**November 22, 2011–July 4, 2024**. Its monetary tables persist in the
[post-July-2024 official PDF](../21-provincial-supplements/sources/mbqc-mb-junior-official-pdf.txt).
These dated versions establish continuity; no CPI-derived historical amounts are needed.

| 2025 key / rule | Value, unit and exact official location, applying to 2019–2024 |
| --- | --- |
| `minimumAge` | 55; junior regulation s.2(1)(b), archived PDF p.4; [provincial overview](../21-provincial-supplements/sources/mbqc-mb-overview.txt), eligibility section. Senior categories still require their federal pension/Allowance status. |
| `single` | Every quarterly income/payment pair from M.R.128/2008, s.2(1), pp.1–2: 35 positive rows, maximum 161.80; final positive band 816–839.99 pays 13.90. |
| `couple` | Every quarterly per-adult pair from s.2(2), pp.2–3: 38 positive rows, maximum 173.90; final positive band 1,776–1,823.99 pays 13.00. Section 2(5), pp.6–7, uses the same 38 rows for an Allowance-for-the-Survivor recipient. |
| `neither` | Section 2(3), pp.3–4: 12 positive quarterly rows for the pensioner whose spouse receives neither pension nor Allowance; maximum 161.80, final adjusted-income band 528–575.99 pays 18.30. |
| `allowance` | Section 2(4), pp.4–6: 76 positive quarterly per-adult rows for pensioner/Allowance couples; maximum 173.90, final band 3,600–3,647.99 pays 10.70. |
| `offsetRounding`, `offsetExtra` | 4 and 47.99; s.2(3), p.4, subtraction of the basic monthly OAS pension rounded upward to a multiple of 4, multiplied by 12, plus 47.99. Use that calendar quarter's federal basic OAS; do not copy 2025 OAS backward. |
| `juniorSingle` | All 35 positive annual rows from M.R.129/2008, s.4(1), p.2: 647.20 through 8,930.40; final published band 9,722.41–9,746.40 pays 55.60. Same table in archived junior PDF pp.6–7. |
| `juniorCouple` | All 38 positive annual per-eligible-adult rows from s.4(2), p.3: 695.60 through combined 14,479.20; final published band 16,207.21–16,255.20 pays 52.00. Archived junior PDF pp.7–8. |
| `employmentExpenseRate`, `employmentExpenseMax` | 0.2 and 500; archived junior PDF s.3(b), p.5, employment expenses of 20% of gross employment earnings to a maximum of 500.00. No annual indexation. |
| `reporting.kind`, `reporting.exemptThrough` | Existing implementation uses `t5007`, 0. This is the carried modelling classification described below, not a newly verified historical Manitoba slip instruction. |
| `estimated` | `true` for the existing interpretations, synthetic zero rows and timing assumption below; the positive payment rows and published dollar parameters are not estimates. |

The full YAML below preserves every positive row, rather than reconstructing a slope. An independent comparison
against the enacted tables checked **272 published rows**: 35 single, 38 both-pensioner, 12 neither-spouse,
76 Allowance-couple, 38 survivor, 35 junior single and 38 junior couple. The survivor table equals `couple`,
so the YAML correctly stores it once. Original enactments supply the **six both-pensioner tail rows at
$1,536–$1,823.99** omitted from the later consolidation; do not truncate the implemented `couple` table.
The 2008 enactment remains controlling evidence for those values.

Senior income is the income declared and accepted for the federal supplement application, per
[Social Services Administration Act s.18(2)](../21-provincial-supplements/sources/mbqc-mb-act.txt).
It is not T1 net income. Junior income is the preceding tax year's program-defined family income less
s.3 deductions, not the senior private-income test: gross employment/business/private-pension/CPP receipts,
total capital gains/losses and the specified other receipts and exclusions, with CPP/EI and the employment
expense deduction. The [2014 policy manual](../21-provincial-supplements/sources/mbqc-phase2-policy-manual-2014.txt),
PDF pp.40–42, independently explains the employment deduction and program-specific income calculation.
Junior s.1.1 freezes included family-member OAS benefits at **April 1, 2011 levels** in every researched year.
The current engine explicitly excludes mixed OAS/junior families because that frozen-income calculation
is unsupported; the historical back-fill must keep that limitation visible.
Also, the regulation's junior eligibility is 55+ and ineligible for OAS benefits, without a blanket upper
age of 65; the current engine limits its junior calculation to people below federal OAS minimum age.
An older adult who is ineligible for OAS therefore remains outside that implemented path. This is a
pre-existing coverage limit shared with 2025, not a historical parameter change that the YAML fixes.

The benefit year is **April 1–March 31**, with quarters starting January/April/July/October. Junior ss.4(3)
and 5(3), archived PDF pp.8–9, prescribe quarterly instalments beginning in the application quarter.
For each calendar year Y, January falls in benefit year Y−1/Y, whose prior tax year is Y−2; the remaining
three quarters fall in benefit year Y/Y+1, whose prior tax year is Y−1. The current engine substitutes
scenario income for historical reference income. Four quarterly maxima are run rates, not verified receipt
histories. Birth-month boundaries, OAS transition and actual application timing remain relevant.

**The July 5, 2024 change is an income-definition change, not a payment-table change.**
[M.R.60/2024](../2024/sources/196-mb-junior-amendment.txt), s.2(c), p.2, adds income-definition
clause (w.1), excluding shelter assistance under Part 3 of M.R.404/88 R. Section 3 also updates the assistance
Act's name in the exclusion for assistance recipients. Before July 5, the explicit (w.1) exclusion is absent;
do not infer that any earlier assistance was countable where another exclusion already covered it.
The six years can reuse `mb-55-plus` **for the presently supported inputs**, which do not identify this
shelter assistance. If assistance recipients are brought into scope, a **new program id is needed** for the
different income-definition path: the existing keys cannot express the dated exclusion. Verify which
assessments the amendment changes before choosing the 2024 payment-period treatment. Do not apply a blanket
2025 income definition backward or guess retroactive cash.

### MB479 refundable personal credit: annual evidence

All six tax years use the same **January 1–December 31** parameters. They are **tax dollars**, without a
10.8% multiplier. MB479 page 1 prints the basic credit on line 7, self/spouse senior credits on lines 8/10,
spouse basic credit on line 9, eligible-dependant credit on line 13, child credit on line 16, and reduction
on line 18. The age test is 65 at year-end. The annual forms below source every `mb-senior-personal-credit`
amount and rate, including the ordinary base which the 2025 engine includes only in a senior household.

| Effective tax year | Source and figure location | `adult` / `senior` / `dependant` / `child` | `rate` / `minimumAge` / `childThrough` |
| --- | --- | --- | --- |
| 2019-01-01 | [2019 MB479](../2019/sources/provincial-5007-tc.txt), p.1 lines 7–19 | 195 / 113 / 195 / 26 | .01 / 65 / 18; child born 2001 or later |
| 2020-01-01 | [2020 MB479](../2020/sources/provincial-5007-tc.txt), p.1 same lines | 195 / 113 / 195 / 26 | .01 / 65 / 18; child born 2002 or later |
| 2021-01-01 | [2021 MB479](../2021/sources/provincial-5007-tc.txt), p.1 same lines | 195 / 113 / 195 / 26 | .01 / 65 / 18; child born 2003 or later |
| 2022-01-01 | [2022 MB479](../2022/sources/provincial-mb479.txt), p.1 same lines | 195 / 113 / 195 / 26 | .01 / 65 / 18; child born 2004 or later |
| 2023-01-01 | [2023 MB479](../2023/sources/provincial-mb479.txt), p.1 same lines | 195 / 113 / 195 / 26 | .01 / 65 / 18; child born 2005 or later |
| 2024-01-01 | [2024 MB479](../2024/sources/rule-mb479-2024.txt), p.1 same lines | 195 / 113 / 195 / 26 | .01 / 65 / 18; child born 2006 or later |

The through-age-18 convention follows the printed birth-year bands and dependent-child eligibility during
the year; it does not authorize an adult-child claim without qualifying dependency. Exclude a child already
counted as the eligible dependant from the ordinary $26 term. Disability terms on the forms are outside this
implemented program's inputs.

Family income is lines 1–6: each adult's line 23600 plus UCCB/RDSP repayments, minus UCCB/RDSP receipts,
floor each adult at zero, then sum. GIS/Allowance and reportable provincial assistance enter this income
measure; it differs from 55 PLUS tested income. The ordinary supported single-senior calculation is
`max(0, 195 + 113 - .01 * familyIncome)`. A qualifying couple has one household claim with both adult
and senior terms. The spouse's $113 age term does **not** require an unused-age transfer.

The annual guides, under **Form MB479 / Personal tax credit**, require spouses to choose one claimant;
if a spouse is claimed as a dependant, that claimant claims for both. A donor of a transferred age/disability
amount cannot separately claim the personal credit. The medical-separate-residence and death rules have
their own income exclusions; prison/dependant exclusions and EIA/MSPD fractions also apply. These are
already outside the 2025 engine's ordinary co-resident, non-assistance household contract; they are not
new historical elections or grounds for adding a second personal-credit refund. `reporting: {kind: none,
exemptThrough: 0}` preserves the refundable-tax-credit classification, not social-assistance reporting.

### Estimates carried with 55 PLUS; no estimated published dollar amounts

Keep `estimated: true` on **55 PLUS only** in the common YAML. The official publications do not state the
following implementation conventions, which are the reasons for that flag:

- Append zero-payment rows immediately after the final positive band: 840, 1,824, 576 and 3,648 for the
  four senior tables, and 9,746.41/16,255.21 for junior single/couple. These are derived by adding one cent
  to the published last upper endpoint, not additional enacted rows.
- Floor a negative non-pensioner spouse offset to zero so it maps to the maximum row. The offset constants
  and upward-$4 rounding are published; that negative-income treatment is an interpretation.
- Use the final junior payment bands even though s.2(1) eligibility limits stop at **9,722.40/16,207.20**,
  one band earlier than s.4's tables. The conflict exists in the pre-2024 official PDF too. The current
  [administered program page](../21-provincial-supplements/sources/mbqc-phase2-junior-current-overview.txt)
  supports the longer bands; historical administration of that conflict remains unconfirmed.
- Assume the first age-eligible quarter is the application quarter, and use scenario income as a proxy
  for prior-year income. These estimate timing/reference inputs, not the published rates.

The existing `t5007` classification follows the general
[CRA T5007 guide](../21-provincial-supplements/sources/atlantic-phase2-cra-t5007-guide.txt), chapter 3,
income-tested assistance, and the provincial policy context. A program-specific historical Manitoba slip
instruction was **not located**. `exemptThrough: 0` carries the model's inclusion in net income, not a claim
that the payer must issue a slip below $500: CRA's payer reporting exception is not a taxpayer exemption.
Do not present current generic CRA guidance as direct proof of 2019–2024 Manitoba slip practice.

### Ready-to-paste recurring supplement YAML — same block for each of 2019–2024

This is the exact 2025 key structure and all payment rows, with the estimates just described retained.
It covers the supported recurring-rule paths only. Keep any historical one-off program separate, and add
the cited legislation/annual MB479 URLs to `sources`. Federal historical OAS/GIS data are prerequisites for
senior 55 PLUS calculations; provincial constant tables alone cannot make those federal paths complete.

```yaml
seniorSupplements:
  - program: mb-55-plus
    name: Manitoba 55 PLUS
    params:
      minimumAge: 55
      single:
        - [0, 161.8]
        - [24, 157.5]
        - [48, 153.1]
        - [72, 148.8]
        - [96, 144.4]
        - [120, 140.1]
        - [144, 135.7]
        - [168, 131.4]
        - [192, 127]
        - [216, 122.7]
        - [240, 118.3]
        - [264, 114]
        - [288, 109.6]
        - [312, 105.3]
        - [336, 100.9]
        - [360, 96.6]
        - [384, 92.2]
        - [408, 87.9]
        - [432, 83.5]
        - [456, 79.2]
        - [480, 74.8]
        - [504, 70.5]
        - [528, 66.1]
        - [552, 61.8]
        - [576, 57.4]
        - [600, 53.1]
        - [624, 48.7]
        - [648, 44.4]
        - [672, 40]
        - [696, 35.7]
        - [720, 31.3]
        - [744, 27]
        - [768, 22.6]
        - [792, 18.3]
        - [816, 13.9]
        - [840, 0]
      couple:
        - [0, 173.9]
        - [48, 169.6]
        - [96, 165.2]
        - [144, 160.9]
        - [192, 156.5]
        - [240, 152.2]
        - [288, 147.8]
        - [336, 143.5]
        - [384, 139.1]
        - [432, 134.8]
        - [480, 130.4]
        - [528, 126.1]
        - [576, 121.7]
        - [624, 117.4]
        - [672, 113]
        - [720, 108.7]
        - [768, 104.3]
        - [816, 100]
        - [864, 95.6]
        - [912, 91.3]
        - [960, 86.9]
        - [1008, 82.6]
        - [1056, 78.2]
        - [1104, 73.9]
        - [1152, 69.5]
        - [1200, 65.2]
        - [1248, 60.8]
        - [1296, 56.5]
        - [1344, 52.1]
        - [1392, 47.8]
        - [1440, 43.4]
        - [1488, 39.1]
        - [1536, 34.7]
        - [1584, 30.4]
        - [1632, 26]
        - [1680, 21.7]
        - [1728, 17.3]
        - [1776, 13]
        - [1824, 0]
      neither:
        - [0, 161.8]
        - [48, 148.8]
        - [96, 135.7]
        - [144, 122.7]
        - [192, 109.6]
        - [240, 96.6]
        - [288, 83.5]
        - [336, 70.5]
        - [384, 57.4]
        - [432, 44.4]
        - [480, 31.3]
        - [528, 18.3]
        - [576, 0]
      allowance:
        - [0, 173.9]
        - [48, 171.7]
        - [96, 169.5]
        - [144, 167.3]
        - [192, 165.2]
        - [240, 163]
        - [288, 160.8]
        - [336, 158.6]
        - [384, 156.5]
        - [432, 154.3]
        - [480, 152.1]
        - [528, 149.9]
        - [576, 147.8]
        - [624, 145.6]
        - [672, 143.4]
        - [720, 141.2]
        - [768, 139.1]
        - [816, 136.9]
        - [864, 134.7]
        - [912, 132.5]
        - [960, 130.4]
        - [1008, 128.2]
        - [1056, 126]
        - [1104, 123.8]
        - [1152, 121.7]
        - [1200, 119.5]
        - [1248, 117.3]
        - [1296, 115.1]
        - [1344, 113]
        - [1392, 110.8]
        - [1440, 108.6]
        - [1488, 106.4]
        - [1536, 104.3]
        - [1584, 102.1]
        - [1632, 99.9]
        - [1680, 97.7]
        - [1728, 95.6]
        - [1776, 93.4]
        - [1824, 91.2]
        - [1872, 89]
        - [1920, 86.9]
        - [1968, 84.7]
        - [2016, 82.5]
        - [2064, 80.3]
        - [2112, 78.2]
        - [2160, 76]
        - [2208, 73.8]
        - [2256, 71.6]
        - [2304, 69.5]
        - [2352, 67.3]
        - [2400, 65.1]
        - [2448, 62.9]
        - [2496, 60.8]
        - [2544, 58.6]
        - [2592, 56.4]
        - [2640, 54.2]
        - [2688, 52.1]
        - [2736, 49.9]
        - [2784, 47.7]
        - [2832, 45.5]
        - [2880, 43.4]
        - [2928, 41.2]
        - [2976, 39]
        - [3024, 36.8]
        - [3072, 34.7]
        - [3120, 32.5]
        - [3168, 30.3]
        - [3216, 28.1]
        - [3264, 26]
        - [3312, 23.8]
        - [3360, 21.6]
        - [3408, 19.4]
        - [3456, 17.3]
        - [3504, 15.1]
        - [3552, 12.9]
        - [3600, 10.7]
        - [3648, 0]
      offsetRounding: 4
      offsetExtra: 47.99
      juniorSingle:
        - [0, 647.2]
        - [8930.41, 630]
        - [8954.41, 612.4]
        - [8978.41, 595.2]
        - [9002.41, 577.6]
        - [9026.41, 560.4]
        - [9050.41, 542.8]
        - [9074.41, 525.6]
        - [9098.41, 508]
        - [9122.41, 490.8]
        - [9146.41, 473.2]
        - [9170.41, 456]
        - [9194.41, 438.4]
        - [9218.41, 421.2]
        - [9242.41, 403.6]
        - [9266.41, 386.4]
        - [9290.41, 368.8]
        - [9314.41, 351.6]
        - [9338.41, 334]
        - [9362.41, 316.8]
        - [9386.41, 299.2]
        - [9410.41, 282]
        - [9434.41, 264.4]
        - [9458.41, 247.2]
        - [9482.41, 229.6]
        - [9506.41, 212.4]
        - [9530.41, 194.8]
        - [9554.41, 177.6]
        - [9578.41, 160]
        - [9602.41, 142.8]
        - [9626.41, 125.2]
        - [9650.41, 108]
        - [9674.41, 90.4]
        - [9698.41, 73.2]
        - [9722.41, 55.6]
        - [9746.41, 0]
      juniorCouple:
        - [0, 695.6]
        - [14479.21, 678.4]
        - [14527.21, 660.8]
        - [14575.21, 643.6]
        - [14623.21, 626]
        - [14671.21, 608.8]
        - [14719.21, 591.2]
        - [14767.21, 574]
        - [14815.21, 556.4]
        - [14863.21, 539.2]
        - [14911.21, 521.6]
        - [14959.21, 504.4]
        - [15007.21, 486.8]
        - [15055.21, 469.6]
        - [15103.21, 452]
        - [15151.21, 434.8]
        - [15199.21, 417.2]
        - [15247.21, 400]
        - [15295.21, 382.4]
        - [15343.21, 365.2]
        - [15391.21, 347.6]
        - [15439.21, 330.4]
        - [15487.21, 312.8]
        - [15535.21, 295.6]
        - [15583.21, 278]
        - [15631.21, 260.8]
        - [15679.21, 243.2]
        - [15727.21, 226]
        - [15775.21, 208.4]
        - [15823.21, 191.2]
        - [15871.21, 173.6]
        - [15919.21, 156.4]
        - [15967.21, 138.8]
        - [16015.21, 121.6]
        - [16063.21, 104]
        - [16111.21, 86.8]
        - [16159.21, 69.2]
        - [16207.21, 52]
        - [16255.21, 0]
      employmentExpenseRate: 0.2
      employmentExpenseMax: 500
    # Original enacted tables; floor negative offsets and pay zero outside tables. Use administered junior terminal band; assume first eligible quarter.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
  - program: mb-senior-personal-credit
    name: Manitoba personal tax credit (senior household)
    params:
      minimumAge: 65
      adult: 195
      senior: 113
      dependant: 195
      child: 26
      childThrough: 18
      rate: 0.01
    reporting:
      kind: none
      exemptThrough: 0
```

### Historical-only payments: do not force these into the 2025 programs

**2020 — Seniors Economic Recovery Credit.** The
[2020 guide](../2020/sources/196-mb-guide.txt), p.15 (printed 51), lines 65/66, and
[2020 MB479](../2020/sources/provincial-5007-tc.txt), p.5, provide **$200 per eligible adult**, only for
the **2020 tax year**, with no income taper. Eligibility is age **64+ on December 31, 2019** and Manitoba
residence at the end of 2020 or on death in 2020. May/June 2020 advance recipients cannot claim another $200
on filing. The [provincial benefit publication](../2020/sources/196-mb-recovery-credit.txt), pp.1–2,
describes the advance and remaining return claim. The
[Income Tax Act s.5.14](../2020/sources/196-mb-recovery-credit-act.txt), PDF pp.104–106, confirms the
amount, eligibility, spouse claim, advance offset and recovery of ineligible advances. Spouse claims
require the relationship/residence conditions in s.5.14(3) and no duplicate individual claim or advance.
This needs a **new program id**, for example `mb-seniors-economic-recovery-2020`, and an advance/claim
contract if implemented. It cannot be represented by raising MB479's $113 term or a 55 PLUS maximum.
There is **no corresponding YAML for 2019 or 2021–2024**. This research flags the separate program for
the orchestrator; it does not invent a schema or assume the 2025-program back-fill already includes it.

**2022 — Seniors Affordability Payment.** The
[provincial program page](../2022/sources/196-mb-affordability-seniors.txt), eligibility/available-assistance
sections, and [S.M.2022 c.45 s.17](../2022/sources/196-mb-affordability-credit-act.txt), PDF pp.24–26,
enacting Income Tax Act ss.6.3/6.4, provide **$300 once per eligible household for tax year 2022**.
The individual or cohabiting spouse had to be **65+ on December 31, 2021**; **2021 family income must be
strictly below $40,000**. The statute requires 2021 education-property-credit/school-tax-reduction
eligibility, including its relief for shelter-assistance/social-assistance reductions, Manitoba residence
on December 31, 2022, timely 2021 returns for both spouses, and no duplicate spouse payment.
The benefit page also addresses EIA/Rent Assist and low housing-cost cases; merely assuming all 65+
households below $40,000 qualify would be wrong. Administration is outside the tax return; an advance and
the underlying credit are the same entitlement. It is a refundable tax credit, not taxable assistance.
This needs a **new program id**, for example `mb-seniors-affordability-2022`, with historical housing
eligibility/reference-income inputs; it cannot fit `mb-senior-personal-credit` or `mb-55-plus` as data.
There is **no corresponding annual program YAML for 2019–2021 or 2023–2024**. Delayed receipt in 2023 is
not a fresh 2023 entitlement. Route the housing-linked scope boundary with #22 explicitly.
The original Act's claim deadline and the later page's extended deadline differ; actual late-payment
timing needs the applicable amendment/administrative record if cash-history modelling is requested.

These are specific historical findings, not permission to add unrelated pandemic or general affordability
credits. Ordinary school-tax/renter relief and senior housing top-ups remain the separate #22 inventory.

## Continuity check against 2025 and implementation decisions

Compared with [2025 MB YAML](../../../data/years/2025/provinces/MB.yaml) at research baseline `b8efa1a`:

| Path | 2024 → 2025 finding | Implementation consequence |
| --- | --- | --- |
| Age / pension / transfer / family senior terms | 65, 3,728, 27,749, .15, 1,000, 2,065/2,065 unchanged | Reuse the four current programs and annual ordinary tax data. |
| MB428-A ordinary pool | 2,065/2,065/2,752 and .09 unchanged | Preserve installed pool and claimant rules; combine senior terms once. |
| S2 donor capacity | First ceiling 47,000 and ordinary BPA 15,780 in 2024 | The 2025 high-income BPA taper is in 2025's ordinary data; never copy that shape into 2024. |
| 55 PLUS tables / deductions / offsets | Every positive row and 55/.2/500/4/47.99 unchanged | One common recurring YAML block; use the appropriate historical federal OAS/GIS parameters. |
| Junior income definition | July 5, 2024 shelter exclusion already applies in 2025 | Data-only for existing supported inputs; a dated rule is needed if that assistance is modelled. |
| Senior regulation in December 2025 | M.R.115/2025 updates assistance terminology and the French rounding wording, not the English payment tables | Use the dated historical sources and original enacted tables; no historical dollar change. |
| MB479 personal credit | 195/113/195/26, .01 and age/dependency conventions unchanged | Reuse `mb-senior-personal-credit`, without a 55 PLUS income test or age-transfer gate on the spouse term. |
| 2020 / 2022 one-offs | Absent from the 2025 recurring-program implementation | Separate new program ids and explicit scope decisions; no YAML in years without entitlement. |

No new estimates of published rates, amounts or thresholds were needed, and no secondary sources were used.
Before implementation, resolve the scope of the 2020/2022 one-offs, retain the stated junior terminal-band
and historical reporting qualifications, and reconcile any required sub-cent worksheet endpoint behavior.
The same known unsupported mixed OAS/junior, assistance, special-return and actual-receipt-history paths must
not silently become claimed historical coverage. The golden-changing implementation remains separate.

## Validation

After merging `origin/main` (`c97348b`), Node 26 validation passed: `node scripts/check-docs.mjs`,
`npm ci`, and `npm run check` (lint, typecheck, **4,765 tests**, build, browser smoke).
The browser suite covered **62 pages, 391 states and 60 contrast scans**, including 375/430 px and
light/dark mode. Chromium initially could not register its macOS process port inside the workspace sandbox;
the complete check passed when rerun with the required process permissions.
All **55 local evidence links** resolve, every pre-existing annual source-index row survives the merge,
and the independent enacted-table comparison matched all **272 positive payment rows**.
`main` then advanced with #241; its `d42772b` update was merged before pushing. Dependencies and
documentation validation were rerun after that final merge. The full browser result above is from the
preceding `c97348b` integration; the final PR's CI validates the updated upstream combination.
