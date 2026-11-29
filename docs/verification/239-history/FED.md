# #239 research: employee retirement CPP outside Quebec, 2019–2024

Research only. Class: Data. Author: Codex Sol `gpt-6.1-sol`, effort `xhigh`. Researched 2026-11-28.
Refs #239. No data, engine, tests or golden results are changed by this pass.

All six years can use **`cpp-employee-retirement` with the five 2025 timing parameters unchanged**.
The first additional contribution rate phases in during 2019–2023; CPP2 starts January 1, 2024.
The existing `payroll.cpp` fields express both differences. No new **CPP** program id is needed.
This conclusion concerns employee contributions outside Quebec, not the QPP portion of #239.

## Contract and source coverage

The reference implementation is `payroll.employeeRetirement.cpp` and `payroll.cpp` in
`data/years/2025/federal.yaml`, read by `retirementContributions` and `employeeElection` in
`src/engine/payroll.ts`. It reads five timing parameters and six contribution parameters; all eleven
are covered below. No pension amount, PRB amount, benefit-start age, CPI factor or employer share is
an additional input to this employee calculation.

Retain the [#146 input contract](../146-retirement-payroll.md): age at December 31 plus birth month;
continuous receipt of either a CPP or QPP **retirement** pension; an employee CPT30 delivery month;
optional revocation in a later calendar year; actual pay allocated using monthly earnings weights.
Pension receipt alone, or turning 65 alone, does not stop contributions. Default contributions
continue through the 70th birthday month, including for an employee who has not started a pension.

Every source used is an official CRA or ESDC publication. Existing T4127 and 2025 caches were reused.
New publications were cached with `npm run fetch-source`; each cache header and its year's `INDEX.md`
record the original URL, retrieval date and SHA-256. Page references below are one-based PDF pages,
as marked in the text extracts. The listed T4127 page numbers also match their printed page numbers.

| Year / effective period | Final Schedule 8: eligibility, months, parameters and employee settlement | T4127: payroll timing and published annual amounts |
| --- | --- | --- |
| 2019-01-01 through 2019-12-31 | [S19](../2019/sources/239-fed-s8.txt): Part 1 p.1; Part 2 p.2; Part 3 p.3 | [T19](../2019/sources/federal-t4127.txt): effective-date cover p.1; CPP changes p.5; chapter 7 pp.32–34; summary p.35 |
| 2020-01-01 through 2020-12-31 | [S20](../2020/sources/239-fed-s8.txt): Part 1 pp.1–2; Part 2 p.2; Part 3 p.3 | [T20](../2020/sources/federal-t4127.txt): effective-date cover p.1; chapter 7 pp.25–27; table 9.3 p.29 |
| 2021-01-01 through 2021-12-31 | [S21](../2021/sources/239-fed-s8.txt): Part 1 pp.1–2; Part 2 pp.2–3; Part 3 p.3 | [T21](../2021/sources/federal-t4127.txt): effective-date cover p.1; chapter 7 pp.22–24; table 9.3 p.26 |
| 2022-01-01 through 2022-12-31 | [S22](../2022/sources/239-fed-s8.txt): Part 1 pp.1–2; Part 2 pp.2–3; Part 3 p.3 | [T22](../2022/sources/federal-t4127.txt): effective-date cover p.1; chapter 6 pp.22–24; table 8.3 p.26 |
| 2023-01-01 through 2023-12-31 | [S23](../2023/sources/239-fed-s8.txt): Part 1 pp.1–2; Part 2 pp.2–3; Part 3 p.3 | [T23](../2023/sources/federal-t4127.txt): effective-date cover p.1; chapter 6 pp.26–28; tables 8.3–8.5 pp.30–31 |
| 2024-01-01 through 2024-12-31 | [S24](../2024/sources/239-fed-s8.txt): Part 1 p.2; Part 2 p.3; Part 3 pp.4–6 | [T24](../2024/sources/federal-t4127-24.txt): 119th edition effective January 1; chapter 6, Special CPP situations; chapter 8 tables 8.3–8.6 |

Common election and working-beneficiary sources:

- [CRA webinar on the rules effective January 1, 2012](../2019/sources/239-fed-cpp-2012-rules.txt),
  slides 3–7 and 10: pension-recipient eligibility, employee delivery, next-month effect and
  prohibition on stop and revocation in the same calendar year. The example on slides 23–24 confirms that
  an earlier election remains valid when the employee changes employers.
- [CPT30 E (22)](../2022/sources/239-fed-cpt30.txt),
  [CPT30 E (23)](../2023/sources/239-fed-cpt30.txt), and
  [CPT30 E (24)](../2024/sources/239-fed-cpt30.txt): p.1 Part B, and p.2 sections on frequency,
  stopping, election duration, restarting and revocation effect. Each states the same CPP rules.
  The 2024 form's QPP-election referral changes no CPP eligibility or timing.
- [ESDC CPP annual report 2019–2020](../2019/sources/239-fed-cpp-annual-2020.txt),
  section Benefits / Retirement benefits / Post-retirement benefits: working recipients contribute
  toward a PRB; ages 60–64 are mandatory, ages 65–69 can stop, and no contributions follow age 70.
  Each year's contributions earn a PRB payable the following year, including for someone already
  receiving the maximum retirement pension.
- [ESDC CPP annual report 2023–2024](../2024/sources/239-fed-cpp-annual-2024.txt),
  sections CPP enhancement and Post-retirement benefits: enhancement phase-in and continued PRB
  accrual; table 1 gives 2024 contribution ceilings. This is a fiscal report, not a July-to-June
  contribution schedule; the contribution parameters are expressly for calendar 2024.

The pre-2022 CPT30 standard/fillable URLs tried for 2019–2021 returned HTTP 404. No mirror or secondary
source supplies a parameter here. Their annual Schedules 8 directly state the eligibility, timing,
prior-year persistence and revocation rules; CRA's archived 2012 explanation independently supplies
their introduction and one-change-per-calendar-year restriction. The available 2022–2024 CPT30 forms
corroborate continuity. An earlier CPT30 edition was not recovered from an official host.

## Timing parameters: identical in every requested year

The following values apply for **all of each calendar year 2019, 2020, 2021, 2022, 2023 and 2024**.
The employee-election framework took effect January 1, 2012 (CRA webinar slides 3–7); it was already
in force at the start of this research interval. Eighteen and 70 are pre-existing contribution-age
boundaries, confirmed by each annual publication; this note does not assign them a new 2012 start date.
There is no CPP election-introduction year to add within 2019–2024.

| Exact `params` key | Value | Source file plus section / figure location |
| --- | --- | --- |
| `contributionStartAge` | `18` | Every S19–S24 Part 2: first condition counts months after the 18th birthday month. Every T19–T24 Special CPP situations: first pay dated in the following month. |
| `electionFromAge` | `65` | Every S19–S24 Part 1: working-beneficiary eligibility paragraph permits election at least 65 but under 70, receiving CPP or QPP retirement pension. CPT30 (22)/(23)/(24) p.1 Part B questions 1–2. |
| `mandatoryStopAge` | `70` | Every S19–S24 Part 2: include birthday month when turning 70; enter zero if 70 or older all year. Every T19–T24 Special CPP situations: deduct through the last pay dated in the birthday month. |
| `electionEffectiveMonthOffset` | `1` | Every S19–S24 Part 1 employment-and-self-employment paragraph: CPT30 takes effect next month; Part 2 includes the employee stop-delivery month and excludes the revocation-delivery month. CPT30 (22)/(23)/(24) p.2, election/revocation effective-date sections; CRA webinar slides 6 and 10. Applies to both stop and restart. |
| `restartAfterCalendarYears` | `1` | Every S19–S24 Part 1 employment paragraph and Part 2 prior-election revocation condition refer to an election made in a previous year. CPT30 (22)/(23)/(24) p.2 frequency section; CRA webinar slides 4 and 7. This means next calendar year, not a twelve-month waiting period. |

Claimant and date details that are part of the existing program shape:

- An employee must actually receive either a CPP or QPP retirement pension to elect to stop.
  A QPP pension qualifies a CPP employee; a QPP stop election does not substitute for CPT30.
  All six Schedules 8 Part 1 make this distinction. Pension receipt before 65 does not permit a stop.
- A valid stop persists across years until revoked or the mandatory age stop intervenes.
  Every year's Part 2 explicitly assigns zero months for a prior-year election still in effect.
  Revocation resumes contributions in the month **after employer delivery** and can occur only in a
  later calendar year. A December stop followed by a January revocation therefore leaves January
  stopped and resumes February. An election is not renewed annually.
- CPT30 (22)/(23)/(24) p.1 Part B and p.2 stopping instructions require signing **the day after** the
  65th birthday at the earliest. This applies to CPP as well as the QPP attestation discussed in #146.
  With month-only inputs, a valid same-birthday-month delivery must attest that the birthday has
  passed; a December 31 birthday requires January delivery. No new program or numerical parameter
  is needed. These retrieved forms do not establish the original date this day-level wording appeared.
- Receiving a maximum retirement pension does not exempt working recipients from PRB contributions;
  there is no separate PRB payroll rate or ceiling. Use the same base and enhanced rates below.
  Calculating the following year's PRB income is outside #146 and this research.

## Contribution parameters and effective dates

Rates below are **employee** rates expressed as fractions. All amounts are Canadian dollars.
Each row's published values take effect January 1 of that year and apply through December 31.
The 2025 row is the continuity control, not a proposed historical value.

| Effective date | `exempt` | `ympe` | `yampe` | `base` | `enh1` | `enh2` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019-01-01 | 3500 | 57400 | 57400* | 0.0495 | 0.0015 | 0* |
| 2020-01-01 | 3500 | 58700 | 58700* | 0.0495 | 0.003 | 0* |
| 2021-01-01 | 3500 | 61600 | 61600* | 0.0495 | 0.005 | 0* |
| 2022-01-01 | 3500 | 64900 | 64900* | 0.0495 | 0.0075 | 0* |
| 2023-01-01 | 3500 | 66600 | 66600* | 0.0495 | 0.01 | 0* |
| 2024-01-01 | 3500 | 68500 | 73200 | 0.0495 | 0.01 | 0.04 |
| 2025-01-01 | 3500 | 71300 | 81200 | 0.0495 | 0.01 | 0.04 |

Figure locations for **each published value** in the rows:

- 2019: S19 Part 2 p.2, twelve-month row: YMPE $57,400 and exemption $3,500. Part 3 p.3,
  lines 9–10: base 4.95%, enhanced 0.15%. T19 p.5 independently gives first-tier total rate 5.1%.
- 2020: S20 Part 2 p.2, twelve-month row: $58,700 and $3,500. Part 3 p.3, lines 9–10:
  base 4.95%, enhanced 0.3%. T20 table 9.3 p.29 gives first-tier total rate 5.25%.
- 2021: S21 monthly proration table p.3, twelve-month row: $61,600 and $3,500. Part 3 p.3,
  lines 9–10: base 4.95%, enhanced 0.5%. T21 table 9.3 p.26 gives first-tier total rate 5.45%.
- 2022: S22 monthly proration table p.3, twelve-month row: $64,900 and $3,500. Part 3 p.3,
  lines 9–10: base 4.95%, enhanced 0.75%. T22 table 8.3 p.26 gives first-tier total rate 5.7%.
- 2023: S23 monthly proration table p.3, twelve-month row: $66,600 and $3,500. Part 3 p.3,
  lines 9–10: base 4.95%, enhanced 1%. T23 tables 8.3–8.5 pp.30–31 explicitly split total/base/additional.
- 2024: S24 Part 2 p.3, twelve-month row: YAMPE $73,200, YMPE $68,500, exemption $3,500.
  Part 3 p.4, lines 11, 12 and 15: base 4.95%, first additional 1%, second additional 4%.
  T24 tables 8.3–8.6 independently publish all six parameters.
- 2025: [cached S25](../138-senior-credit-rules/sources/federal-s8-2025.txt) Part 2 p.3,
  twelve-month row: YAMPE $81,200, YMPE $71,300, exemption $3,500. Part 3 p.4, lines 11, 12 and 15:
  base 4.95%, first additional 1%, second additional 4%. These match `data/years/2025/federal.yaml`.

\* **There was no statutory YAMPE or second-additional contribution in 2019–2023.** S24 p.1 dates
CPP2's introduction to January 2024; S19–S23 require only base and first-additional contributions.
`yampe: <same as ympe>` is the existing schema's representation of an absent second band, not a
published historical YAMPE or an estimated ceiling. `enh2: 0` expresses the absent charge. Their
combination makes the second-band earnings and contribution exactly zero for every month fraction.
Keep these representation choices explicit in comments; do not claim that an official source printed
a pre-2024 YAMPE. No estimated economic or tax parameter is being substituted.

## Rule differences from 2025 and program decisions

| Year | Exact difference from 2025 | Data or new program? |
| --- | --- | --- |
| 2019 | First additional CPP begins January 1 at 0.15%; no CPP2/YAMPE. YMPE is $57,400. Base/first-additional employee credit and deduction are already separate in final Schedule 8. | Data: existing `enh1`, `ympe`, absent-band representation. Retain `cpp-employee-retirement`. |
| 2020 | First additional rate rises to 0.3%; no CPP2/YAMPE. YMPE is $58,700. | Data only; same program. |
| 2021 | First additional rate rises to 0.5%; no CPP2/YAMPE. YMPE is $61,600. | Data only; same program. |
| 2022 | First additional rate rises to 0.75%; no CPP2/YAMPE. YMPE is $64,900. | Data only; same program. |
| 2023 | First additional rate reaches 1%; no CPP2/YAMPE. YMPE is $66,600. | Data only; same program. |
| 2024 | CPP2 begins January 1 at 4% between $68,500 and $73,200. Its band is $4,700, versus $9,900 in 2025. CPP employee election rules stay unchanged. | Data only: the 2025 formula already has the second tier and prorates both ceilings. Same program. |

No mid-year CPP rate, age boundary, pension-recipient restriction or employee-election change was
identified in these years. Annual rates and ceilings are confirmed by the final annual Schedules 8;
this is not an inference from merely carrying 2025 backwards. T24's introduction section and the ESDC
2023–2024 report's CPP enhancement section independently date the new tier to January 1, 2024.

The early T19 guide supplies payroll deductions; use **final S19 Part 3** for the 2019 annual base
credit versus enhanced deduction. The introduction of enhanced CPP does not make all 2019 employee
contributions creditable, and it does not require inventing a retirement-specific enhanced rate.
S19–S23 Part 3 send base contributions to line 30800 and enhanced contributions to line 22215.
S24 Part 3 extends the deduction to first plus second additional contributions. Overpayments are
reconciled separately on line 44800; the existing model reports net annual contributions once.

For `m` eligible months and actual wages `E` paid in those months, S19–S23 Part 2 / Part 3 give:

```text
fraction = m / 12
first = max(0, min(E, ympe * fraction) - exempt * fraction)
base contribution = first * base
enhanced contribution = first * enh1
```

S24 Part 2 / Part 3 add the second tier already present in the 2025 implementation:

```text
second = max(0, min(E, yampe * fraction) - ympe * fraction)
enhanced contribution = first * enh1 + second * enh2
```

Use the intersection of age and election windows. Include the 70th birthday month, include stop
delivery month, exclude restart delivery month, and exclude wages outside the contributory window.
Do not prorate `E` again after selecting actual contributing-month pay. Zero-pay eligible months still
count in `m`. In 2024, CPT30 stops/restarts **both** tiers; there is no independent CPP2 election,
age test, pension test or second $3,500 exemption. S24 Part 2 uses one month count for both ceilings
and the exemption; Part 3 lines 2–7 and 11–15 implement that shared calculation.

## Ready-to-paste YAML

These are CPP-only fragments in the exact 2025 hierarchy. Merge into the existing `payroll` mapping;
replace its existing `cpp` value rather than creating a duplicate YAML key. Existing CPP values agree
with every row below. Attach the source URLs from the relevant cached headers to the year's existing
top-level `sources` list when implementing. Do not add an `estimated: true` flag.

The current schema requires **both** `employeeRetirement.cpp` and `employeeRetirement.qpp` when the
parent object is present. These fragments deliberately supply no QPP placeholder. Integrate the
separately researched QPP rules/schema before enabling a historical year; copying the 2025 QPP
program unchanged into pre-2024 data would not resolve #239 correctly.

### 2019

```yaml
payroll:
  employeeRetirement:
    cpp:
      program: cpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 70
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
  # CPP2 did not exist; equal ceilings represent no second band, not a historical YAMPE.
  cpp: {exempt: 3500, ympe: 57400, yampe: 57400, base: 0.0495, enh1: 0.0015, enh2: 0}
```

### 2020

```yaml
payroll:
  employeeRetirement:
    cpp:
      program: cpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 70
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
  # CPP2 did not exist; equal ceilings represent no second band, not a historical YAMPE.
  cpp: {exempt: 3500, ympe: 58700, yampe: 58700, base: 0.0495, enh1: 0.003, enh2: 0}
```

### 2021

```yaml
payroll:
  employeeRetirement:
    cpp:
      program: cpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 70
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
  # CPP2 did not exist; equal ceilings represent no second band, not a historical YAMPE.
  cpp: {exempt: 3500, ympe: 61600, yampe: 61600, base: 0.0495, enh1: 0.005, enh2: 0}
```

### 2022

```yaml
payroll:
  employeeRetirement:
    cpp:
      program: cpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 70
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
  # CPP2 did not exist; equal ceilings represent no second band, not a historical YAMPE.
  cpp: {exempt: 3500, ympe: 64900, yampe: 64900, base: 0.0495, enh1: 0.0075, enh2: 0}
```

### 2023

```yaml
payroll:
  employeeRetirement:
    cpp:
      program: cpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 70
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
  # CPP2 did not exist; equal ceilings represent no second band, not a historical YAMPE.
  cpp: {exempt: 3500, ympe: 66600, yampe: 66600, base: 0.0495, enh1: 0.01, enh2: 0}
```

### 2024

```yaml
payroll:
  employeeRetirement:
    cpp:
      program: cpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 70
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
  cpp: {exempt: 3500, ympe: 68500, yampe: 73200, base: 0.0495, enh1: 0.01, enh2: 0.04}
```

## 2024 → 2025 continuity and independent calculation

S24 and S25 Part 1 / Part 2 have the same retirement eligibility and month-count conditions.
The five timing parameters remain `18`, `65`, `70`, `1`, `1`. Exemption stays $3,500 and employee
rates stay 4.95%, 1% and 4%. Only YMPE ($68,500 → $71,300) and YAMPE ($73,200 → $81,200) change.
The second-band width increases from $4,700 to $9,900. The 2025 YAML matches S25 exactly.

For a valid June stop with enough pensionable wages paid in January–June to reach both caps,
S24's six-month table row gives YMPE $34,250, YAMPE $36,600 and exemption $1,750. Independently:

```text
2024 base   = (34,250 - 1,750) * 0.0495 = 1,608.75
2024 enh1   = (34,250 - 1,750) * 0.01   =   325.00
2024 CPP2   = (36,600 - 34,250) * 0.04  =    94.00
2024 total                              = 2,027.75

2025 base   = (35,650 - 1,750) * 0.0495 = 1,678.05
2025 enh1   = (35,650 - 1,750) * 0.01   =   339.00
2025 CPP2   = (40,600 - 35,650) * 0.04  =   198.00
2025 total                              = 2,215.05
```

These calculations transcribe the two official tables and rates, without calling the engine or
reading YAML. They verify common proration across both tiers. They are not captured golden values.
The S24 full-year required maxima are $3,217.50 base + $650 first additional + $188 second additional;
S25 publishes $3,356.10 + $678 + $396. Half-year calculations above equal half those published maxima.

## Estimates, limitations and implementer handoff

**No estimated parameter is needed.** Every operative amount, rate, age and timing rule is stated
in an official publication. The pre-2024 equal-ceiling representation is a structural encoding of
an absent charge, explicitly identified above, not an inferred economic value. There is no missing
CPP numerical parameter or unresolved CPP program-shape question in the supported employee contract.
The unrecovered pre-2022 CPT30 editions are the source-provenance limitation described above.

Keep #146's existing limitations visible when implementing historical coverage:

- Each S19–S25 monthly proration table includes a note that CRA may adjust the basic exemption in
  the year CPP retirement benefits start. `retirementPensionSince` currently establishes election
  eligibility only; the engine does not implement that separate adjustment. Do not interpret these
  fragments as resolving it or as a reason to mark directly published parameters estimated.
- The annual forms use rounded cents in monthly tables and actual T4 deductions for settlement.
  The existing engine retains full precision and models a monthly employee rather than reproducing
  weekly/biweekly withholding, slip rounding or under-withholding choices. Those are existing limits.
- Preserve one continuing employment, no disability/death/pension cancellation, no Quebec transfer,
  and the one-election-cycle contract. Historical support does not extend those scenarios.
- Add separate retirement goldens and targeted independent correctness cases, preserving existing
  baselines. Cover eligible/ineligible age-65 stops, January/December age-70 birthdays, carryover
  stops, next-year revocations, nonuniform pay and 2024 CPP2 proration. QPP's pre-2024 program and
  its age-72 boundaries belong to the companion research and implementation, not this FED finding.

Validation results will be recorded in the research pull request after the required checks.
