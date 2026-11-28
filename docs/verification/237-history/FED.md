# #237 research: self-employed CPP, federal outside Quebec, 2019–2024

Research only, 2026-11-28. Class: **Data**. Collector: **Codex Sol (`gpt-6.1-sol`), effort `xhigh`**.
Refs #237. No application data, engine, tests or golden expectations are changed by this pass.

## Implementation conclusion and scope

The existing `self-employment-payroll` contribution-band calculation can represent ordinary CPP business
profit for all six years using data. The first enhancement exists throughout 2019–2024, with changing rates.
The second enhancement does not exist before January 2024; the existing zero second rate and collapsed
second band express that absence. No new program id is needed for these contribution obligations.

Keep the [#14 input contract](../14-self-employment.md#person-input-contract): nonnegative profit after
business expenses and before personal payroll deductions, per adult; wages stay in `ord`. This note covers
CPP income wholly outside Quebec, ordinary required employee contributions, and the supported retirement
timing. RC381 transfers, losses, CPT20 elections, placement-agency T4 box 81 income, disability and death
remain outside that contract. Neither this note nor adding its CPP fields establishes Quebec support.

All six existing `payroll.cpp` mappings agree with the official forms. **Every CPP amount/rate is already
present.** New activation data are the CPP-relevant fields of `payroll.selfEmployment`; supporting
`payroll.employeeRetirement.cpp` is also absent in every historical year and is needed for age/election
inputs. The existing federal lowest bracket already supplies the correct 15% credit rate for every year.

The 2019–2023 paper forms use rounded contribution-apportionment factors rather than calculating each
business component directly. Those factors and their precision implications are recorded below; they are
not additional parameters read by the 2025 engine. Do not silently substitute paper factors into
`baseCreditShare`, or treat the total contribution as the credit base.

## Official sources and exact locations

All evidence is CRA. No secondary sources were needed. Cached extracts include the original URL, retrieval
date, original-file SHA-256 and original PDF page markers. Page numbers below count PDF sheets from one.
The CRA archived HTML guide route now redirects to the current guide with a year query; use these dated
PDFs to avoid accidentally reading 2025 guidance for a historical year.

`S19`–`S24` mean the year-specific Schedule 8 below. For 2019–2020, Part 1 is on p. 1 (continuing on p. 2
in 2020), the monthly table on p. 2, Part 3 on p. 3, Part 4 on p. 4, and Part 5 on pp. 5–6.
For 2021–2023, Part 1 is on pp. 1–2,
Part 2 on p. 2, the monthly table/Part 3 on p. 3, Part 4 on p. 4, and Part 5 on pp. 4–6. S24 is the
**11-page edition**: Part 1 p. 2, Part 2 p. 3, Part 3 pp. 4–6, Part 4 p. 7, Part 5 pp. 8–11.

| ID | Original source | Cached source |
| --- | --- | --- |
| S19 | [2019 Schedule 8, 5000-S8](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-19e.pdf) | [237-fed-schedule-8.txt](../2019/sources/237-fed-schedule-8.txt) |
| S20 | [2020 Schedule 8, 5000-S8](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-20e.pdf) | [237-fed-schedule-8.txt](../2020/sources/237-fed-schedule-8.txt) |
| S21 | [2021 Schedule 8, 5000-S8](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-21e.pdf) | [237-fed-schedule-8.txt](../2021/sources/237-fed-schedule-8.txt) |
| S22 | [2022 Schedule 8, 5000-S8](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-22e.pdf) | [237-fed-schedule-8.txt](../2022/sources/237-fed-schedule-8.txt) |
| S23 | [2023 Schedule 8, 5000-S8](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-23e.pdf) | [237-fed-schedule-8.txt](../2023/sources/237-fed-schedule-8.txt) |
| S24 | [2024 Schedule 8, 5000-S8](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-24e.pdf) | [237-fed-schedule-8.txt](../2024/sources/237-fed-schedule-8.txt) |

The guides' line 22200 sections establish pensionable business/partnership income, prior employment
contributions and proration; their line 31000 sections direct the claimant to the base contribution amount
calculated on Schedule 8. The schedule supplies the precise deductible/creditable split.

| Year | Original T1 guide, 5000-G | Cached extract | Line 22200 pages | Line 31000 page |
| --- | --- | --- | --- | --- |
| 2019 | [2019 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-19e.pdf) | [237-fed-t1-guide.txt](../2019/sources/237-fed-t1-guide.txt) | 27–28 | 38 |
| 2020 | [2020 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-20e.pdf) | [237-fed-t1-guide.txt](../2020/sources/237-fed-t1-guide.txt) | 20–21 | 26 |
| 2021 | [2021 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-21e.pdf) | [237-fed-t1-guide.txt](../2021/sources/237-fed-t1-guide.txt) | 19 | 23 |
| 2022 | [2022 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-22e.pdf) | [237-fed-t1-guide.txt](../2022/sources/237-fed-t1-guide.txt) | 18–19 | 23 |
| 2023 | [2023 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-23e.pdf) | [237-fed-t1-guide.txt](../2023/sources/237-fed-t1-guide.txt) | 18 | 22 |
| 2024 | [2024 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5000-g/5000-g-24e.pdf) | [237-fed-t1-guide.txt](../2024/sources/237-fed-t1-guide.txt) | 22; related line 22215 on 23 | 35 |

The federal non-refundable credit multiplier is separately printed on the Ontario T1 return. Ontario is
used only as the carrier of the federal return; no Ontario tax rule is being researched here.

| Year | Original return | Cached extract | Figure location: federal credit rate, 15% |
| --- | --- | --- | --- |
| 2019 | [5006-R, 2019](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5006-r/5006-r-19e.pdf) | [237-fed-t1-return.txt](../2019/sources/237-fed-t1-return.txt) | p. 6, Step 5 Part A, internal line 31 |
| 2020 | [5006-R, 2020](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5006-r/5006-r-20e.pdf) | [237-fed-t1-return.txt](../2020/sources/237-fed-t1-return.txt) | p. 6, Step 5 Part B, internal line 104 |
| 2021 | [5006-R, 2021](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5006-r/5006-r-21e.pdf) | [237-fed-t1-return.txt](../2021/sources/237-fed-t1-return.txt) | p. 6, Step 5 Part B, internal line 112 |
| 2022 | [5006-R, 2022](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5006-r/5006-r-22e.pdf) | [237-fed-t1-return.txt](../2022/sources/237-fed-t1-return.txt) | p. 6, Step 5 Part B, internal line 112 |
| 2023 | [5006-R, 2023](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5006-r/5006-r-23e.pdf) | [237-fed-t1-return.txt](../2023/sources/237-fed-t1-return.txt) | p. 6, Step 5 Part B, internal line 114 |
| 2024 | [5006-R, 2024](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5006-r/5006-r-24e.pdf) | [237-fed-t1-return.txt](../2024/sources/237-fed-t1-return.txt) | p. 6, Step 5 Part B, internal line 120 |

Cross-check: CRA's [CPP contribution rates, maximums and exemptions](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html),
[cached in 2024](../2024/sources/237-fed-cpp-rates.txt), table rows 2019–2025 and the contribution-rate
definition. The table explicitly says a self-employed worker pays both employer and employee contributions.
Its self-employed maximum column covers the first band; add CPP2 separately from 2024 onward.

## Parameter inventory and effective dates

Annual values below apply **January 1 through December 31 of the named calendar year**. The constant
rules were already in force at the beginning of 2019; listing January 1 does not imply a new enactment then.
The first additional contribution began in January 2019 (S19 p. 1); the second began in January 2024
(S24 p. 1). No within-year CPP rate change is shown in any of these annual forms.

`base`, `enh1`, `enh2` below are **one share**, as required by the 2025 key structure. Business payroll
multiplies by `contributionShares: 2`; do not paste the doubled business rates into `payroll.cpp`.

| Year/effective January 1 | `cpp.exempt` | `cpp.ympe` | `cpp.yampe` encoding | `cpp.base` | `cpp.enh1` | `cpp.enh2` | Official figure locations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2019 | 3500 | 57400 | 57400; no YAMPE | 0.0495 | 0.0015 | 0 | S19 p. 2, 12-month row; p. 3 Part 3 lines 9–10; p. 4 Part 4 line 6: 10.2% business total |
| 2020 | 3500 | 58700 | 58700; no YAMPE | 0.0495 | 0.003 | 0 | S20 p. 2, 12-month row; p. 3 Part 3 lines 9–10; p. 4 Part 4 line 6: 10.5% business total |
| 2021 | 3500 | 61600 | 61600; no YAMPE | 0.0495 | 0.005 | 0 | S21 p. 3, 12-month row and Part 3 lines 9–10; p. 4 Part 4 line 6: 10.9% business total |
| 2022 | 3500 | 64900 | 64900; no YAMPE | 0.0495 | 0.0075 | 0 | S22 p. 3, 12-month row and Part 3 lines 9–10; p. 4 Part 4 line 6: 11.4% business total |
| 2023 | 3500 | 66600 | 66600; no YAMPE | 0.0495 | 0.01 | 0 | S23 p. 3, 12-month row and Part 3 lines 9–10; p. 4 Part 4 line 6: 11.9% business total |
| 2024 | 3500 | 68500 | 73200 | 0.0495 | 0.01 | 0.04 | S24 p. 3, 12-month row; p. 4 Part 3 lines 11–12, 15; p. 7 Part 4 lines 10–12: 9.9%, 2%, 8% business rates |

For 2019–2023, `yampe: ympe` and `enh2: 0` are the existing **inactive-band representation**, not a claim
that the government published a YAMPE before 2024. They require no estimate: no second band existed.
All other amounts/rates in this table are directly printed in the cited forms.

These shared parameter values apply in **each** of 2019, 2020, 2021, 2022, 2023 and 2024:

| 2025 key read for CPP | Value in each historical year | Evidence/figure location |
| --- | --- | --- |
| `selfEmployment.program` | `self-employment-payroll` | Repository dispatch id for the verified contribution-band rule; not an official tax label |
| `selfEmployment.params.contributionShares` | 2 | Both-share obligation in the CRA rates-table definition; S19–S23 Part 4 line 6 is twice the Part 3 total rate; S24 Part 4 lines 10–12 versus Part 3 lines 11–12, 15 |
| `selfEmployment.params.baseCreditShare` | 0.5 | S19–S23 p. 4 Part 4 line 10 explicitly multiplies base by 50%; S24 p. 7 Part 4 line 15 does the same |
| `selfEmployment.params.contributionStartAge` | 18 | Each year's Part 2, first condition: contributions start after the 18th birthday month |
| `selfEmployment.params.cppStopAge` | 70 | Each year's Part 2: include the 70th birthday month, zero if 70 or older throughout the year |
| `employeeRetirement.cpp.program` | `cpp-employee-retirement` | Existing engine dispatch id; same CPP month/election rule |
| `employeeRetirement.cpp.params.contributionStartAge` | 18 | Same Part 2 entry-age condition |
| `employeeRetirement.cpp.params.electionFromAge` | 65 | Each year's Part 1: CPP/QPP retirement pension recipient at least 65 and under 70 |
| `employeeRetirement.cpp.params.mandatoryStopAge` | 70 | Same Part 2 stop-age condition |
| `employeeRetirement.cpp.params.electionEffectiveMonthOffset` | 1 | Each year's Part 1, mixed employment/business paragraph: CPT30 applies from the following month |
| `employeeRetirement.cpp.params.restartAfterCalendarYears` | 1 | Each year's Part 1 and Part 2 only allow revoking an election made in a previous year; not a 12-month waiting period |
| `employeeRetirement.cpp.params.electionsFromYear` | omit | No new CPP election start year in this period; do not copy QPP's 2024 restriction to CPP |
| `brackets[0][1]`, used as federal credit multiplier | 0.15 | Each year's T1 federal non-refundable credit rate, located in the return table above |

`selfEmployment.params.qppStopAge`, `selfEmployment.params.qpip` and `employeeRetirement.qpp` are schema
requirements shared with Quebec and are **not FED findings**. They do not affect CPP results: QPIP earnings
are zero outside Quebec, although the code still multiplies that zero by QPIP's rate and deduction share.
The outer implementation also reads the person's input, the selected pension system and the tax year for
election dates; those are not additional dollar/rate parameters. No spouse/dependant claimant can take
another person's CPP contribution deduction or credit in the scoped Schedule 8 calculation.

## Deduction, credit and shared-band formulas

For full-year eligible contributions, let `E` be pensionable wages and `S` nonnegative net business profit.
Let `X`, `Y`, `Z` be exemption, YMPE and YAMPE. All earnings and caps below are nonnegative.
This is independent algebra from the form's shared exemption/ceiling instructions, not an engine snapshot:

```text
employee first-band earnings = max(0, min(E, Y) - X)
business first-band earnings F = max(0, min(E + S, Y) - X - employee first-band earnings)
business second-band earnings H = max(0, min(E + S, Z) - Y - max(0, min(E, Z) - Y))

business base = F × base × 2
business enhancement = (F × enh1 + H × enh2) × 2
line 42100 liability = business base + business enhancement
line 31000 credit basis = business base × 50%
line 22200 deduction = business base × 50% + business enhancement
federal credit dollars = line 31000 basis × 15%, limited by federal tax otherwise payable
```

S19–S23 Part 4 lines 7–11 and the positive-liability portion of Part 5 establish that allocation.
S24 Part 4 lines 10–17 and Part 5 lines 45–51, 82–101 explicitly separate all three components.
Employee base remains line 30800; employee enhancement remains line 22215. The business deduction includes
**both** enhancement shares. There is no additional deduction-share parameter to research for CPP.

With `M` eligible months, multiply business profit and the CPP exemption/ceilings by `M / 12` before
applying the bands. Wages use their pensionable months, not the business-profit proration. See each Part 2,
S19/S20 Part 4 footnote and Part 5 footnote, S21/S22 Part 4 notes (3)–(4), S23 notes (3)–(4), and S24
Part 4 note (1)/Part 5 note (2). The forms print monthly caps to cents; the engine uses continuous
fractions. This pre-existing rounding distinction also exists in 2025, not a historical rule change.

Employment and business share one exemption and one ceiling for each band. In particular, wages below
3500 consume only part of the exemption; wages exhausting YMPE leave no first-band business liability;
wages exhausting YAMPE leave no CPP2 business liability. Do not separately exempt the business by 3500.
Schedule 8 Part 5 handles actual T4 contribution excess/shortfall and CPT20 elections too; that machinery
is outside the existing ordinary-required-contributions input contract.

### Historical paper factors and precision

The following are **published form coefficients**, not estimates. They explain why a literal paper-form
calculation can differ at sub-cent precision from the direct component rates above.

| Year | Part 4 line 8, base proportion of total business CPP | Part 5 conversion of employee CPP to used earnings | Exact figure location |
| --- | --- | --- | --- |
| 2019 | 97.0588% | 19.60784 | S19 p. 4 line 8; p. 5 line 10 |
| 2020 | 94.2857% | 19.04762 | S20 p. 4 line 8; p. 5 line 8 |
| 2021 | 90.8257% | 18.34862 | S21 p. 4 lines 8 and Part 5 line 8 |
| 2022 | 86.8421% | 17.54386 | S22 p. 4 lines 8 and Part 5 line 8 |
| 2023 | 83.1933% | 16.80672 | S23 p. 4 lines 8 and Part 5 line 8 |
| 2024 | Part 4 uses separate 9.9%, 2%, 8% rates | 16.80672 for the first band; divide by 4% for CPP2 | S24 p. 7 lines 10–12; p. 8 lines 11 and 18 |

For example, S19's maximum total 5497.80 × 97.0588% is 5336.09870640, whereas the two base shares
calculated from the published 4.95% rate total 5336.10. The difference is 0.00129360 before cent rounding.
The engine's direct component rates retain the existing approach; do not weaken four-decimal assertions
to make rounded paper factors agree. Expected results must state which arithmetic they use.

Decision for the implementer: **data suffices for the current contribution-obligation model**. If the task
is expanded to literal historical return-line reproduction, the current schema has no fields for these
rounded factors or actual-slip settlement. That would need an explicit program/schema design, with a
distinct program id for a different formula, not hidden year checks or a changed `baseCreditShare`.

## Rule differences by year and election boundaries

| Year | Difference from 2025 | Representation/program decision |
| --- | --- | --- |
| 2019 | First enhancement starts January 1 at 0.15% per share; no CPP2. Paper Part 4 uses a total-rate/apportionment calculation. | Existing `enh1: 0.0015`, `enh2: 0`, `yampe: ympe`; existing program for ordinary obligations, with precision caveat above |
| 2020 | First enhancement rises January 1 to 0.30% per share; no CPP2. | Data only; `enh1: 0.003`, inactive second band |
| 2021 | First enhancement rises January 1 to 0.50% per share; no CPP2. | Data only; `enh1: 0.005`, inactive second band |
| 2022 | First enhancement rises January 1 to 0.75% per share; no CPP2. | Data only; `enh1: 0.0075`, inactive second band |
| 2023 | First enhancement reaches 1% per share January 1; no CPP2. | Data only; `enh1: 0.01`, inactive second band |
| 2024 | CPP2 starts January 1 at 4% per share between 68500 and 73200. Unlike 2025, the second band is only 4700 wide. | Data only; activate existing `enh2: 0.04`, `yampe: 73200`; same three-component formula as 2025 |

For **every** year, Part 1 already allows a CPP/QPP retirement pension recipient aged at least 65 and
under 70 to elect to stop CPP. A mixed earner's CPT30 stop/restart takes effect on the first of the month
after delivery to the employer and covers business income as well. There is no historical claimant or
election availability change to encode. Pension receipt alone does not stop contributions at 60 or 65.

The self-employed-only election instead chooses an effective month on Schedule 8 line 50372; revocation
uses 50374. The chosen stop month cannot precede eligibility at 65 with a pension, and is excluded from
contributory months. A restart includes its chosen effective month. An election persists until revoked
or age 70. Starting employment in a later year requires CPT30 to retain the election. An earlier business
effective month before employment begins has separate Schedule 8 instructions. These rights existed in
2019–2024 just as in 2025, but the #14 contract deliberately defers them: **do not translate their chosen
effective months into the employee form-delivery-month input**. A future input extension is needed,
not a history-specific program id merely because the year is older.

Each Part 1 also publishes a filing deadline for a business election/revocation: June 15 of 2021, 2022,
2023, 2024, 2025 and 2026 for tax years 2019, 2020, 2021, 2022, 2023 and 2024 respectively. These are
filing-validity deadlines, not contribution-rate effective dates or fields in the present calculator.

The entry year at age 18, disability and death exceptions exist in every historical form, as in 2025.
The present contract rejects the entry year and does not model disability/death; retaining those limits
does not imply those taxpayers legally owe full-year contributions. No new historical program is needed
to preserve the limits. Extending coverage would require independently specified inputs and tests.

## YAML handoff in the 2025 key structure

These are **CPP-owned merge fragments**, one for each year, using the exact 2025 key names. Merge their
keys into that year's single `payroll` mapping; do not append duplicate YAML keys. They are ready to paste
alongside the separately verified Quebec fields. They are intentionally not standalone schema-complete
activation blocks: the current schema also requires `qppStopAge` and `qpip`, and historical retirement
configuration requires the sibling QPP program. Do not copy 2025 Quebec values or invent zero placeholders.
Integrate the QC research before enabling a year's combined `selfEmployment` block.

### 2019

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      # Merge qppStopAge and qpip from the QC research.
  cpp: {exempt: 3500, ympe: 57400, yampe: 57400, base: 0.0495, enh1: 0.0015, enh2: 0}
```

### 2020

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      # Merge qppStopAge and qpip from the QC research.
  cpp: {exempt: 3500, ympe: 58700, yampe: 58700, base: 0.0495, enh1: 0.003, enh2: 0}
```

### 2021

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      # Merge qppStopAge and qpip from the QC research.
  cpp: {exempt: 3500, ympe: 61600, yampe: 61600, base: 0.0495, enh1: 0.005, enh2: 0}
```

### 2022

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      # Merge qppStopAge and qpip from the QC research.
  cpp: {exempt: 3500, ympe: 64900, yampe: 64900, base: 0.0495, enh1: 0.0075, enh2: 0}
```

### 2023

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      # Merge qppStopAge and qpip from the QC research.
  cpp: {exempt: 3500, ympe: 66600, yampe: 66600, base: 0.0495, enh1: 0.01, enh2: 0}
```

### 2024

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      # Merge qppStopAge and qpip from the QC research.
  cpp: {exempt: 3500, ympe: 68500, yampe: 73200, base: 0.0495, enh1: 0.01, enh2: 0.04}
```

For each of 2019–2024, also merge this identical CPP retirement mapping under `payroll` if activating
the existing age/election input path. Merge the QPP sibling from the Quebec research.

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
```

Each future data file's `sources` should include its dated Schedule 8, guide and federal return URLs above.
No FED parameter in these fragments needs `estimated: true`: rates, ceilings, shares and month rules
are officially published. The inactive second-band encoding is structural, not a derived historical cap.

## Independent arithmetic and 2024 → 2025 continuity

For an ordinary full-year person with no wages and profit at or above all applicable ceilings, the
following are independent calculations from the published component rates, before tax-credit utilization.
These are not captured engine outputs or golden-cell expectations. For 2019–2023, cent-rounded results
also agree with Part 4's paper apportionment; retain the precision distinction when using more decimals.

| Year | Both-share base | Both-share enhancement, including CPP2 | Total business CPP | Line 31000 basis | Line 22200 deduction |
| --- | --- | --- | --- | --- | --- |
| 2019 | 5336.10 | 161.70 | 5497.80 | 2668.05 | 2829.75 |
| 2020 | 5464.80 | 331.20 | 5796.00 | 2732.40 | 3063.60 |
| 2021 | 5751.90 | 581.00 | 6332.90 | 2875.95 | 3456.95 |
| 2022 | 6078.60 | 921.00 | 6999.60 | 3039.30 | 3960.30 |
| 2023 | 6246.90 | 1262.00 | 7508.90 | 3123.45 | 4385.45 |
| 2024 | 6435.00 | 1300.00 + 376.00 | 8111.00 | 3217.50 | 4893.50 |
| 2025 continuity | 6712.20 | 1356.00 + 792.00 | 8860.20 | 3356.10 | 5504.10 |

For example, 2024 base is `(68500 - 3500) × 9.9% = 6435`; first additional is
`65000 × 2% = 1300`; CPP2 is `(73200 - 68500) × 8% = 376`. The deduction is
`6435 / 2 + 1300 + 376 = 4893.50`; the credit **basis** is 3217.50, not 8111.

Other useful independent boundary calculations for the implementation's new tests:

- 2019, wages 1000 and profit 3000: remaining exemption is 2500, so only 500 of business earnings
  contributes. Base 49.50, enhancement 1.50, total 51.00, credit basis 24.75, deduction 26.25.
- 2024, wages 70000 and profit 10000: wages already exhaust the first band and consume 1500 of CPP2
  earnings. Business CPP2 is `(73200 - 70000) × 8% = 256`; all 256 is deductible, with zero business
  base credit. Employment CPP2 is a separate 60.
- 2024, no wages, annual profit 75000, 70th birthday in June: six eligible months give profit 37500,
  exemption 1750, YMPE 34250, YAMPE 36600. Base 3217.50; enhancement 650 + 188 = 838;
  total CPP 4055.50; credit basis 1608.75; deduction 2446.75. Above age 70 throughout: all zero.

Continuity was checked against `data/years/2025/federal.yaml` and the already cached
[2025 Schedule 8](../138-senior-credit-rules/sources/federal-s8-2025.txt), especially Part 2 p. 3 and
Part 4 p. 7. The exempt amount 3500, base 4.95%, first additional 1%, second additional 4%, two-share
business obligation, 50% base credit share, age limits and CPT30 timing are unchanged. YMPE rises from
68500 to 71300, and YAMPE from 73200 to 81200; the CPP2 band grows from 4700 to 9900.
The annual federal credit multiplier is separately 15% in 2024 versus the existing blended 14.5% in
2025 data. That change does not alter the pension deduction/credit-basis split; use each year's brackets.

## Estimates, gaps and implementation questions

**Estimates: none. Unsourced in-scope parameters: none.** The arithmetic above is explicitly calculated
from official inputs and does not introduce inferred data parameters. Cache reuse: the 2025 Schedule 8
was read in place; no dated historical Schedule 8, T1 guide or T1 return was already cached.

The implementation handoff needs the QC-owned required fields before the shared federal activation
block validates. The remaining design choice is whether future scope should reproduce the historical
paper forms' rounded factors and actual-slip settlements; the present 2025 contract does neither.
Self-employed-only effective-month elections are another existing coverage limit, not a newly discovered
historical exclusion. No unresolved official-source question prevents the scoped CPP back-fill.
