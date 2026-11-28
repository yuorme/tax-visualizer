# #240 research: Quebec Health Services Fund, 2019–2024

Research only, collected 2026-11-28. Class: Data. Model: Codex Sol (`gpt-6.1-sol`), effort: `xhigh`.
This handoff does not enable a year, change the engine, or change golden expectations.

## Implementation decision

The contribution exists in **all six years**. All five Part B parameters are published directly by Revenu Québec.
The two-column calculation is unchanged, but **2019's allowable payroll deduction differs from 2025**:

- **2019:** Schedule F line 43 takes TP-1 **line 248**, including the deductible employee enhanced QPP/CPP
  contribution. The current program excludes that employee deduction. Implementing 2019 correctly requires a
  **new program id** for this base rule; changing thresholds alone is insufficient.
- **2020–2023:** Schedule F lines 43/43.1 take Schedule R line 26 and Work Chart 445 lines 37 + 41.
  These correspond to the current program's ordinary self-employment deductions, excluding employee enhanced QPP.
  Annual payroll rates/shares change as data; the Health Services Fund formula can retain
  `qc-health-services-fund` for the supported input contract.
- **2024:** Schedule F uses exactly 2025's Schedule R/U references, including the second additional QPP deduction.
  Use `qc-health-services-fund` with the published 2024 thresholds.

The recommended new 2019 id is a design recommendation, not an official parameter. Do not add a year check to
the existing formula. The five existing numeric fields cannot express the changed deduction rule.

## Sources and effective periods

All links below resolve to cached official publications; their headers record original URLs, PDF hashes and
fetch dates. Page numbers are **PDF pages, counted from 1**; the cited guide pages also have the same printed
number. Every Schedule F is a complete one-page form, edition `<year>-12`.

Each annual parameter set applies to **January 1–December 31 of its tax year**, rather than a July–June benefit
year. This is the annual return's application period, not the PDF's publication or modification date.
The annual forms prescribe one set of thresholds/rates/caps; none prescribes a mid-year split.
Guide line 446 applies to the individual resident in Quebec on December 31, or on departure from Canada.
The app's ordinary full-year resident assumption continues to apply.

| Year / effective period | Primary numerical authority | Guide authority for liability and special cases |
| --- | --- | --- |
| 2019-01-01–2019-12-31 | [2019 Schedule F](../2019/sources/240-qc-schedule-f.txt), p. 1, Parts A/B | [2019 guide](../2019/sources/240-qc-guide-446.txt), p. 79, line 446; pp. 46–47, line 248 |
| 2020-01-01–2020-12-31 | [2020 Schedule F](../2020/sources/240-qc-schedule-f.txt), p. 1, Parts A/B | [2020 guide](../2020/sources/240-qc-guide-446.txt), p. 75, line 446 |
| 2021-01-01–2021-12-31 | [2021 Schedule F](../2021/sources/240-qc-schedule-f.txt), p. 1, Parts A/B | [2021 guide](../2021/sources/240-qc-guide-446.txt), p. 75, line 446 |
| 2022-01-01–2022-12-31 | [2022 Schedule F](../2022/sources/240-qc-schedule-f.txt), p. 1, Parts A/B | [2022 guide](../2022/sources/240-qc-guide-446.txt), p. 61, line 446 |
| 2023-01-01–2023-12-31 | [2023 Schedule F](../2023/sources/240-qc-schedule-f.txt), p. 1, Parts A/B | [2023 guide](../2023/sources/240-qc-guide-446.txt), p. 62, line 446; pp. 38–39, line 250 point 13 |
| 2024-01-01–2024-12-31 | [2024 Schedule F](../2024/sources/240-qc-schedule-f.txt), p. 1, Parts A/B | [2024 guide](../2024/sources/240-qc-guide-446.txt), p. 60, line 446 |

### Every parameter read by the 2025 contribution formula

The source in each row is the matching Schedule F above, p. 1, Part B. These figure locations identify each
parameter without relying on text extraction's ordering of the left/right columns:

- `threshold`: **left column line 77**; also repeated in Part A's stopping instructions.
- `upperThreshold`: **Part B column headings and right column line 77**.
- `rate`: **both columns between lines 78 and 80**, expressly 1%.
- `firstCap`: **left column maximum at line 82**, $150. The same $150 is separately printed at right line 81;
  the implementation uses `firstCap` for both the first-column ceiling and the second-column additive amount.
- `max`: **right column maximum at line 82**, $1,000. Left line 81 is zero in every year.

| Tax year | `threshold` ($) | `upperThreshold` ($) | `rate` | `firstCap` ($) | Right line 81 ($) | `max` ($) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 14,915 | 51,855 | 0.01 | 150 | 150 | 1,000 |
| 2020 | 15,170 | 52,745 | 0.01 | 150 | 150 | 1,000 |
| 2021 | 15,360 | 53,410 | 0.01 | 150 | 150 | 1,000 |
| 2022 | 15,765 | 54,820 | 0.01 | 150 | 150 | 1,000 |
| 2023 | 16,780 | 58,350 | 0.01 | 150 | 150 | 1,000 |
| 2024 | 17,630 | 61,315 | 0.01 | 150 | 150 | 1,000 |

No value in this table is indexed, interpolated or carried forward. **No `estimated: true` is needed.**

For independently classified income `I` after Part A deductions, the published instructions are:

```text
I <= upperThreshold: min(150, max(0, I - threshold) * 0.01)
I >  upperThreshold: min(1000, 150 + (I - upperThreshold) * 0.01)
```

The upper threshold is a column boundary, not the end of the first rising band. The first $150 plateau begins
at `threshold + 15,000`; the second rising band ends at `upperThreshold + 85,000`.

## Ready-to-paste YAML for the unchanged supported rule

These blocks reproduce 2025's exact key structure. Add each year's Schedule F URL from its cache header to
that province file's top-level `sources` list; also retain the relevant guide/companion sources when documenting
the classified income and deductions. Annual payroll parameters belong in their existing payroll data.

### 2020

```yaml
healthServicesFund:
  name: Quebec Health Services Fund
  program: qc-health-services-fund
  # 2020 Schedule F Part B, lines 77–82, both columns and maxima.
  params: {threshold: 15170, upperThreshold: 52745, rate: 0.01, firstCap: 150, max: 1000}
```

### 2021

```yaml
healthServicesFund:
  name: Quebec Health Services Fund
  program: qc-health-services-fund
  # 2021 Schedule F Part B, lines 77–82, both columns and maxima.
  params: {threshold: 15360, upperThreshold: 53410, rate: 0.01, firstCap: 150, max: 1000}
```

### 2022

```yaml
healthServicesFund:
  name: Quebec Health Services Fund
  program: qc-health-services-fund
  # 2022 Schedule F Part B, lines 77–82, both columns and maxima.
  params: {threshold: 15765, upperThreshold: 54820, rate: 0.01, firstCap: 150, max: 1000}
```

### 2023

```yaml
healthServicesFund:
  name: Quebec Health Services Fund
  program: qc-health-services-fund
  # 2023 Schedule F Part B, lines 77–82, both columns and maxima.
  params: {threshold: 16780, upperThreshold: 58350, rate: 0.01, firstCap: 150, max: 1000}
```

### 2024

```yaml
healthServicesFund:
  name: Quebec Health Services Fund
  program: qc-health-services-fund
  # 2024 Schedule F Part B, lines 77–82, both columns and maxima.
  params: {threshold: 17630, upperThreshold: 61315, rate: 0.01, firstCap: 150, max: 1000}
```

### 2019 requires implementation first

Its verified numerical payload is
`{threshold: 14915, upperThreshold: 51855, rate: 0.01, firstCap: 150, max: 1000}`.
It is deliberately not presented as a ready-to-paste block using `qc-health-services-fund`: that would silently
retain the wrong employee-deduction rule. A new base-rule program id must be implemented and tested first.

## Income contract and material changes by year

### Common supported base, 2019–2024

Each Schedule F's Part A starts with total income, adds the forest-producer averaging amount, removes employment
income/corrections at lines 12–18, and removes the dividend gross-up at lines 23–25. Thus actual Canadian
dividends enter the base, as do foreign dividends, taxable net capital gains and subject other income.
Business profit and ordinary taxable pension/withdrawal receipts are in total income and have no general
exclusion. Include separately typed business/retirement inputs only when that year's underlying feature is
supported. Do not activate unrelated historical input support through this back-fill.

Lines 22 and 29 exclude OAS and net federal supplements in every year. Lines 20, 26 and 28–33 exclude the same
other categories described in [#91's input contract](../91-qc-health-fund.md), subject to the 2020-only line 32
addition below. Generic `oth` still cannot identify excluded receipts. Negative ordinary capital gains cannot
offset other income; net rental expenses are already reflected in net rental income.

Ordinary RRSP contributions (TP-1 line 214), worker deductions (201), and federal childcare deductions are absent
from the Part A deduction list throughout. FHSA contributions (215) are also absent once that account exists.
Part A does allow specifically listed deductions, including support paid (54), carrying charges (56), business
investment losses (58), and retirement income transferred to a spouse (46, from TP-1 line 245).
Generic `ded` cannot classify those claims; do not deduct it wholesale. The provincial pension transfer changes
each person's Quebec base through its existing classified path, wherever that year supports the election.
Schedule F does not substitute the federal pension election or a household claimant selection.

### 2019: full line 248 deduction changes supported employment cases

[2019 Schedule F](../2019/sources/240-qc-schedule-f.txt), p. 1, line 43, explicitly reads
“Deduction for QPP and CPP contributions and QPIP premiums (line 248)”. There is no line 43.1.
[The guide](../2019/sources/240-qc-guide-446.txt), p. 46, line 248, explicitly includes both employment and
self-employment deductions. It directs employment-only Quebec contributors to Work Chart 248, and mixed earners
to Work Chart 445. This is broader than the current Health Services Fund caller's self-employment-only deduction.

[2019 work charts](../2019/sources/240-qc-work-charts.txt) independently establish the amounts:

- **PDF p. 2, Work Chart 248, lines 1–7:** employee deduction is the lesser of QPP contributions × 0.027027
  and pensionable salaries less the personal exemption × 0.15%, carried to TP-1 line 248.
- **PDF p. 5, Work Chart 445, lines 37, 41, 46 and 50:** line 50 sums the employer base share, additional
  self-employment contribution and employee additional contribution. Line 46 is included in 2019, whereas
  Schedule F in 2020–2023 selects only lines 37 + 41.
- **[Schedule R](../2019/sources/240-qc-schedule-r.txt), p. 1, line 26:** the deductible self-employment QPIP
  share also reaches TP-1 line 248. Ordinary employee QPIP premiums do not become deductible merely because
  line 43's description mentions QPIP.

Independent counterexample: a full-year ordinary employee with $57,400 pensionable Quebec salary has an enhanced
QPP deduction of $80.85, calculated as `(57,400 - 3,500) × 0.15%` (Work Chart 248, amounts rounded to cents).
With another $20,000 of subject interest income and no other claims, 2019 Schedule F line 70 is $19,919.15.
Part B gives `(19,919.15 - 14,915) × 1% = 50.0415`, or **$50.04** rounded to cents. Reusing the 2025 exclusion
of employee enhanced QPP would give **$50.85**. This difference is reachable with existing historical employment
inputs, independently of the business back-fill.

**Disposition:** new program id for deduction selection. Keep the same Part B parameter structure and arithmetic.
Support the ordinary Quebec QPP case first; do not claim to have verified LE-35's internal cross-plan calculation.

### 2020: narrower payroll selection and temporary income/repayment categories

[2020 Schedule F](../2020/sources/240-qc-schedule-f.txt), p. 1:

- Line 43 becomes **Schedule R line 26**; new line 43.1 is **Work Chart 445 lines 37 + 41**, or LE-35 lines
  **107 + 112**. Work Chart 445 line 46 is not included. Employee enhanced QPP therefore no longer reduces
  the contribution base. The numerical effect of this restriction cannot be encoded by changing a threshold.
- New line 32 excludes **Incentive Program to Retain Essential Workers** receipts reported on TP-1 line 151.
  This exclusion is absent from 2019 and 2021–2025 forms.
- Line 44 expressly permits repayment of **EI and Canada Recovery Benefit** payments. CRB is absent from
  the 2019 and 2022–2025 line 44 descriptions.

**Disposition:** current id works for supported inputs. IPREW and CRB repayments have no typed input in the
2025 contract. If those are later introduced, their historical inclusion/exclusion must be selected by data or
an explicit program variant; do not identify them inside generic other income/deductions by assumption.

### 2021

[2021 Schedule F](../2021/sources/240-qc-schedule-f.txt), p. 1, retains 2020's lines 43/43.1 and the EI/CRB
repayment deduction at line 44, but has **no IPREW line 32**. No other change to the supported base or Part B
shape relative to 2025 was found. **Disposition:** current id, annual data; unclassified CRB repayment remains
outside the supported input contract.

### 2022

[2022 Schedule F](../2022/sources/240-qc-schedule-f.txt), p. 1, retains Schedule R/Work Chart 445 deduction
selection. Line 44 now names **EI only**, matching 2025. Line 45 lists TP-1 line 250 points
**4, 5, 6, 11, 14 and 15**, as in 2019–2021; it does not yet include point 13.
**Disposition:** current id, annual data, for supported inputs.

### 2023: first FHSA-specific corrective deduction

[2023 Schedule F](../2023/sources/240-qc-schedule-f.txt), p. 1, line 45 adds TP-1 line 250 **point 13**,
matching 2025. [The 2023 guide](../2023/sources/240-qc-guide-446.txt), pp. 38–39, identifies this as the
deduction for an amount already included in income when FHSA trust property was used as security for a loan
(RL-32 box E). It is **not** the ordinary FHSA contribution deduction at TP-1 line 215.
Lines 43/43.1 still use Schedule R/Work Chart 445, rather than Schedule U.
**Disposition:** current id for supported inputs. An ordinary `fhsa` contribution must not reduce this base;
the newly listed corrective deduction would need a separately classified input if implemented later.

### 2024: Schedule U and second additional QPP

[2024 Schedule F](../2024/sources/240-qc-schedule-f.txt), p. 1, lines 43/43.1 specify **Schedule R line 26**
and **Schedule U lines 101 + 103 + 115**, or LE-35 lines **112 + 113 + 116**. This is the same selection as 2025.
[2024 Schedule U](../2024/sources/240-qc-schedule-u.txt), PDF p. 5, shows lines 101/103 as the base/employer
and first additional self-employment deductions, and line 115 as the lesser of lines 93/99 for the second
additional contribution. Employee lines 113/123 are excluded from Schedule F, although they enter U line 124.
Do not deduct all of U line 124 or TP-1 line 248.

The same Schedule U, p. 6, Part A section 2, permits eligible pension recipients aged 65–72 to elect to stop
self-employment QPP contributions. It also states that contributions cease in the year a worker turns 73.
These are companion payroll rules, not a new Health Services Fund claimant or contribution election. The current
engine's separately documented unsupported business-election cases do not become supported through this data block.
The second additional QPP amount belongs in that year's payroll calculation; its existing classified deduction
then flows into the contribution base. **Disposition:** current Health Services Fund id, annual data.

## Companion deduction values for the business back-fill

These are published companion-form coefficients, not extra `healthServicesFund.params` keys. They prevent the
implementer from carrying 2025 payroll values backward. Every value applies to the annual period stated above.

| Year | QPIP maximum insurable earnings ($), R line 13 | Self-employed QPIP rate, R line 24 | Deductible QPIP share, R line 26 | Source (p. 1, Part A) |
| --- | ---: | ---: | ---: | --- |
| 2019 | 76,500 | 0.934% | 43.683% | [2019 R](../2019/sources/240-qc-schedule-r.txt) |
| 2020 | 78,500 | 0.878% | 43.736% | [2020 R](../2020/sources/240-qc-schedule-r.txt) |
| 2021 | 83,500 | 0.878% | 43.736% | [2021 R](../2021/sources/240-qc-schedule-r.txt) |
| 2022 | 88,000 | 0.878% | 43.736% | [2022 R](../2022/sources/240-qc-schedule-r.txt) |
| 2023 | 91,000 | 0.878% | 43.736% | [2023 R](../2023/sources/240-qc-schedule-r.txt) |
| 2024 | 94,000 | 0.878% | 43.736% | [2024 R](../2024/sources/240-qc-schedule-r.txt) |

All six Schedule R forms exempt combined net business income, employment subject to QPIP and specified resource
earnings **below $2,000** (p. 1, opening instruction). The premium uses the remaining insurable ceiling after
employment; the deductible share applies to R line 24, not employee QPIP. Special resource/exempt-business cases
remain outside the ordinary business contract.

| Year | Base/employer coefficient | First additional coefficient | Location |
| --- | ---: | ---: | --- |
| 2019 | 0.486486 | 0.027027 | [Work Chart 445](../2019/sources/240-qc-work-charts.txt), PDF p. 5, lines 37/41; F also takes employee line 46 through TP-1 248 |
| 2020 | 0.473684 | 0.052632 | [Work Chart 445](../2020/sources/240-qc-work-charts.txt), PDF p. 4, lines 37/41 |
| 2021 | 0.457627 | 0.084746 | [Work Chart 445](../2021/sources/240-qc-work-charts.txt), PDF p. 4, lines 37/41 |
| 2022 | 0.439024 | 0.121951 | [Work Chart 445](../2022/sources/240-qc-work-charts.txt), PDF p. 4, lines 37/41 |
| 2023 | 0.421875 | 0.156250 | [Work Chart 445](../2023/sources/240-qc-work-charts.txt), PDF p. 4, lines 37/41 |
| 2024 | 0.421875 | 0.156250 | [Schedule U](../2024/sources/240-qc-schedule-u.txt), PDF p. 5, lines 101/103; add line 115 separately |

For 2019–2023 these coefficients multiply Work Chart 445 line 21. For 2024 they multiply U line 48.
The printed decimal coefficients describe the deduction split; payroll's base/additional rates and its ceilings
must also be correct. Use the cited forms to verify cent rounding in targeted business tests rather than replacing
the existing payroll formula with these multipliers. No inferred payroll value is supplied here.

## Special cases, elections and claimant continuity

Every historical guide's line 446, cited above, includes:

- A **TP-22 line 35 allocation** for business carried on elsewhere in Canada: multiply F line 82 by the allocation
  percentage. The app assumes business wholly in the compared province; this is a contribution allocation after
  Part B, not a deduction from income.
- A restriction on F line 62 for line 297 deductions relating to employment/support income already excluded.
  The 2019 guide names points **9, 12 or 14** and separately excludes employment/support portions for other
  points; 2020–2024 name **9, 12, 14 or 21**, matching 2025's wording. These are unclassified claims in the app.
- A **requested retroactive-payment/support-repayment averaging calculation**: box 404 plus TP-766.2-V.
  For retroactive receipts on lines 107/110/111/119/122/154, or interest on retroactive receipts at line 130,
  the previous-year portion must be at least **$300**. Revenu Québec determines whether the adjustment is
  advantageous. A support repayment on line 142 has its separately described adjustment route.

**Correction needed in the later implementation documentation:** #91 says 2025 guide line 446 has exactly two
special-case bullets. Its cached pages stop at p. 61. The **third bullet continues on p. 62**, and retains the
same averaging option. See the newly cached [2025 guide, pp. 61–62](../2024/sources/240-qc-guide-2025-continuity.txt),
stored with the 2024 continuity evidence. This is not an election newly introduced or abolished in a historical
year, and does not by itself justify a historical program variant. The app has no retroactive-period input or
RQ reassessment calculation; disclose the shared omission rather than implementing averaging from generic `oth`.

The contribution is calculated for each individual return throughout. The cited annual forms introduce no
household claimant election for Schedule F. The spouse prescription-drug-premium election discussed at **line 447**
is a different contribution; do not apply it to the Health Services Fund at **line 446**.
Supporting full allocation, averaging, or exempt-income cases later would require additional classified inputs
and rule work, not another value in the five-field parameter block.

## 2024 → 2025 continuity check

Compared directly with [2025 Schedule F](../2025/sources/qc-schedule-f-2025.txt) and the committed
[2025 QC data](../../../data/years/2025/provinces/QC.yaml):

| Item | 2024 official | 2025 official / data | Finding |
| --- | ---: | ---: | --- |
| Lower threshold | 17,630 | 18,130 | +500, expressly published in each form |
| Upper threshold | 61,315 | 63,060 | +1,745, expressly published in each form |
| Both rates | 1% | 1% | Unchanged |
| First-column cap / second-column additive amount | 150 / 150 | 150 / 150 | Unchanged |
| Overall cap | 1,000 | 1,000 | Unchanged |
| F lines 43/43.1 | R 26; U 101/103/115 | R 26; U 101/103/115 | Unchanged |
| F line 45 | TP-1 250 points 4/5/6/11/13/14/15 | Same | Unchanged |
| Remaining supported Part A categories | As described above | Same | No new base-rule shape |

Do not copy 2026's `estimated: true` status backward. Its provisional continuation status in
[2026 QC data](../../../data/years/2026/provinces/QC.yaml) concerns unpublished 2026 form details; all historical
values above are directly verified against their own published forms.

## Independent arithmetic and implementation handoff

The following are derived **test input boundaries**, not estimated tax parameters or engine snapshots.
They follow from the published 1%, $150 and $1,000 constants:

| Year | First plateau begins: lower + 15,000 ($) | Upper column starts above ($) | Overall cap reached: upper + 85,000 ($) |
| --- | ---: | ---: | ---: |
| 2019 | 29,915 | 51,855 | 136,855 |
| 2020 | 30,170 | 52,745 | 137,745 |
| 2021 | 30,360 | 53,410 | 138,410 |
| 2022 | 30,765 | 54,820 | 139,820 |
| 2023 | 31,780 | 58,350 | 143,350 |
| 2024 | 32,630 | 61,315 | 146,315 |

For a clean interest-only case with no allowed deductions, the contribution is zero at the lower threshold,
$1 at lower + $100, $150 at the first plateau and upper threshold, $151 at upper + $100, and $1,000 at/above
the final cap boundary. At $20,000 subject interest it is respectively **$50.85, $48.30, $46.40, $42.35, $32.20,
$23.70** for 2019–2024. The 2019 employment counterexample above separately tests the changed deduction rule.
These hand calculations give the implementer independent expectations without changing existing golden cases.

No numerical parameter remains unsourced and no secondary source is used. No estimates are proposed.
Remaining implementation decisions are the new 2019 id/interface, independent coverage of its employee and mixed
employment/business paths, and how the later PR updates #91/SCOPE to disclose the shared averaging omission.
LE-35's internal cross-plan/optional-contribution calculations and RQ's multi-year averaging assessment are not
verified by this pass; their form references and availability are verified, and they remain outside the current
input contract. Underlying self-employment/retirement back-fills retain their own validation responsibilities.
