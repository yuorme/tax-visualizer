# Ontario senior credits (#196) and supplements (#220), 2019–2024

Research only, checked **2026-11-28**. Class: **Data**; collector: **Codex Sol (`gpt-6.1-sol`), `xhigh`**.
The implementation baseline is `data/years/2025/provinces/ON.yaml`, `seniorCredits` and `seniorSupplements`.
No application data, engine, tests or golden results change in this pass.

**Implementation findings:** all six years' age/pension credits use the existing programs. GAINS exists
throughout the range. Its ordinary pre-July-2024 reduction is $1 per income band, rather than 2025's $0.50.
The whole benefit doubles in April–September 2020 and January–December 2023. July 2024 introduces indexing
and halves the reduction. **2020 and 2024 need a program supporting a reduction per quarter**; changing
only the maximum would pay incorrect amounts. The 2019 GAINS detailed tables remain a source gap;
its proposed reconstructed parameters are explicitly estimated below.

## #196 — provincial age and pension credits

### Annual figures and evidence locations

Each row applies to the **January 1–December 31 tax year shown**, not a July–June benefit year.
Amounts are non-refundable **credit bases**, in dollars, before the 5.05% Ontario credit rate.
The annual CRA guide, ON428, worksheet and ON(S2) are all official final filing publications.
Existing caches are reused; the newly collected ON(S2) files start with `196-on-`.

| Year / effective January 1 | Minimum age at December 31 | Age maximum | Individual net-income threshold | Age reduction | Pension maximum | Guide / ON428 / worksheet / ON(S2) |
|---|---:|---:|---:|---:|---:|---|
| 2019 | 65 | 5,166 | 38,463 | 15% | 1,463 | [Guide](../2019/sources/238-on-guide.txt), [ON428](../2019/sources/provincial-5006-c.txt), [worksheet](../2019/sources/provincial-5006-d.txt), [S2](../2019/sources/196-on-s2.txt) |
| 2020 | 65 | 5,265 | 39,193 | 15% | 1,491 | [Guide](../2020/sources/238-on-guide.txt), [ON428](../2020/sources/provincial-5006-c.txt), [worksheet](../2020/sources/provincial-5006-d.txt), [S2](../2020/sources/196-on-s2.txt) |
| 2021 | 65 | 5,312 | 39,546 | 15% | 1,504 | [Guide](../2021/sources/238-on-guide.txt), [ON428](../2021/sources/provincial-5006-c.txt), [worksheet](../2021/sources/provincial-5006-d.txt), [S2](../2021/sources/196-on-s2.txt) |
| 2022 | 65 | 5,440 | 40,495 | 15% | 1,541 | [Guide](../2022/sources/238-on-guide.txt), [ON428](../2022/sources/provincial-5006-c.txt), [worksheet](../2022/sources/provincial-5006-d.txt), [S2](../2022/sources/196-on-s2.txt) |
| 2023 | 65 | 5,793 | 43,127 | 15% | 1,641 | [Guide](../2023/sources/238-on-guide.txt), [ON428](../2023/sources/provincial-5006-c.txt), [worksheet](../2023/sources/provincial-5006-d.txt), [S2](../2023/sources/196-on-s2.txt) |
| 2024 | 65 | 6,054 | 45,068 | 15% | 1,714 | [Guide](../2024/sources/238-on-guide.txt), [ON428](../2024/sources/provincial-5006-c.txt), [worksheet](../2024/sources/provincial-5006-worksheet.txt), [S2](../2024/sources/196-on-s2.txt) |

Figure locations, identical in meaning across the six annual publications:

- **Age:** worksheet **PDF page 1, line 58080**, introductory income ranges and calculation lines 1, 3 and 5.
  The headings specify birth in 1954/1955/1956/1957/1958/1959 or earlier respectively: age 65 by year-end.
  Line 2 imports **own federal net income, line 23600**. The form prints **15%**, independently of the
  rounded upper cutoff. ON428 line 58080 confirms the maximum.
- **Pension:** guide section **“Line 58360 – Pension income amount”** and ON428 line 58360.
  Each guide takes the lesser of federal **line 31400** and the provincial maximum above. Eligibility for
  the supported RPP, RRIF, RRSP-annuity and survivor categories therefore follows the federal credit;
  this does not make ordinary RRSP withdrawals, CPP/QPP, OAS or GIS eligible pension-credit income.
- **Credit rate and ordering:** ON428's non-refundable-credit subtotal multiplied by **5.05%** precedes
  Ontario surtax. The 2019 form places the credits before its taxable-income calculation; 2020–2024
  put taxable-income tax first. This is form reordering, not a different senior-credit formula.
- **Final rules:** `provisionalRules: false` records that final forms were checked; it is research status,
  not a numeric tax parameter. All amounts and rates above are directly published, with no estimates.

For example, the 2024 worksheet explicitly places **6,054.00**, **45,068.00**, and **15%** beside calculation
lines 1, 3 and 5. The cached extraction moves these filled-in fields below the surrounding text;
the original PDF page was visually checked. The original 2019 ON428 was also visually checked for alignment.

```text
ageBase = ageOnDecember31 >= 65
  ? max(0, maximum - .15 * max(0, ownLine23600 - threshold)) : 0
pensionBase = min(provincialPensionMaximum, eligibleFederalPensionIncome)
```

The worksheet's printed age zero cutoffs are 72,903 / 74,293 / 74,960 / 76,762 / 81,747 / 85,428.
Retain the formula; do not fit a slope to these rounded figures. In 2021 the mathematical zero is
`39546 + 5312 / .15 = 74959.333…`; in 2022 it is `40495 + 5440 / .15 = 76761.666…`.
Those are exact calculations from published inputs, not estimated policy parameters.

### Transfers and rule-shape comparison

All six **ON(S2), PDF page 1**, transfer the unused age and pension bases to an eligible spouse or
common-law partner and import federal Schedule 2 relationship eligibility. They flag cross-province
spouses for special treatment. There is no new provincial election or recipient-age restriction
within the implementation's supported same-province couple scope.

| Year | S2 line 5 first-bracket comparison | Tax equivalent above it | Prior bases subtracted |
|---|---:|---|---|
| 2019 | 43,906 | ON428 line 44 / 5.05% | Line 6: ON428 lines 58040, 58240, 58280, 58300, 58305, 58330, plus ON(S11) line 5 |
| 2020 | 44,740 | ON428 line 8 / 5.05% | Lines 6–9: BPA line 58040 + ON428 line 24 + tuition/education used at line 58560 |
| 2021 | 45,142 | ON428 line 8 / 5.05% | Same designated bases as 2020 |
| 2022 | 46,226 | ON428 line 8 / 5.05% | Same designated bases as 2020 |
| 2023 | 49,231 | ON428 line 8 / 5.05% | Same designated bases as 2020 |
| 2024 | 51,446 | ON428 line 8 / 5.05% | Same designated bases as 2020 |

In 2020–2024, ON428 line 24 is the subtotal of CPP/QPP, EI and adoption bases, equivalent to the
individual lines listed in the 2019 S2. The supported senior pool subtracts the donor's own capacity
once and transfers the remainder, subject to the recipient's non-refundable capacity. Adoption,
disability, tuition, special returns and pension-income splitting are outside the current senior input
contract; these blocks do not add them.

**No new program id is needed for #196 in any year.** The existing `age-net-income`,
`federal-pension-capped` and `schedule2-unused-base` use the year's own amounts, bracket and credit rate.
The first-bracket comparisons and 5.05% already belong to ordinary provincial data; they are not
additional `seniorCredits` keys.

### Ready-to-paste credit blocks

Use each block in the matching year's ON file, and add the annual official URLs listed in the source
indexes to its `sources`. The caches above retain each original URL, date and SHA-256.

#### 2019

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5166, threshold: 38463, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1463}}
  transfer: schedule2-unused-base
```

#### 2020

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5265, threshold: 39193, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1491}}
  transfer: schedule2-unused-base
```

#### 2021

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5312, threshold: 39546, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1504}}
  transfer: schedule2-unused-base
```

#### 2022

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5440, threshold: 40495, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1541}}
  transfer: schedule2-unused-base
```

#### 2023

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5793, threshold: 43127, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1641}}
  transfer: schedule2-unused-base
```

#### 2024

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6054, threshold: 45068, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1714}}
  transfer: schedule2-unused-base
```

### 2024 → 2025 continuity

2024's age maximum **6,054** becomes **6,223**, threshold **45,068** becomes **46,330**, and pension cap
**1,714** becomes **1,762** in the existing 2025 YAML. Minimum age 65, individual line-23600 income,
15% taper, 5.05% credit rate, transfer method and pre-surtax ordering continue unchanged.
The [2025 worksheet](../138-senior-credit-rules/sources/on-worksheet-2025.txt) independently confirms the
2025 age figures; the [2025 ON428](../138-senior-credit-rules/sources/on-428-2025.txt) confirms the pension cap.

## #220 — provincial seniors' supplement: Ontario GAINS

### Scope, income definition, eligibility and reporting

**GAINS existed in every year 2019–2024**; none of these years should omit it on non-existence grounds.
The [Ontario Guaranteed Annual Income Act](../21-provincial-supplements/sources/phase2-on-act.txt),
sections 1–3, supplies age-65 eligibility, residence requirements, GIS linkage and the July–June fiscal
year. Its qualifying-date definition reaches back to July 1974. Sections 1 and 6 use prior base-year
income as defined under the federal OAS Act, with specified retirement/income-loss estimate provisions.
The [provincial benefit page](../21-provincial-supplements/sources/on-current.txt),
sections “Eligibility” and “How to apply”,
confirms OAS/GIS receipt, ordinary residence, automatic determination and private-income examples.
Its current dollar limits are **not** evidence for the older years' amounts.

For ordinary cases, January–June use income from two calendar years earlier, and July–December use
the previous calendar year. For example, 2024's halves use 2022 and 2023 private income respectively.
The implementation instead uses its documented **current-year income proxy**. Preserve that scope
disclosure; these figures do not create actual prior-income inputs or a retirement election.
Use the historical federal GIS calculation's adjusted private-income result, not line 23600 or gross cash.
CPP/QPP, workplace pensions and interest can count; OAS/GIS do not count as private income.
The Act's definition imports federal income rules, so historical earnings exemptions must follow the
correct federal benefit period. The [2019 ESDC report](../2019/sources/federal-pension-components.txt),
footnote 6, expressly excludes the first $3,500 of employment income. Do not copy 2025's federal earnings
exemption backward. Historical federal GIS/OAS schedules are a prerequisite to activating these ON blocks.

`olderAge: 75` selects the older pensioner's table, rather than a higher GAINS maximum. There was no
separate age-75 OAS rate before July 2022, so set older and younger offsets equal in those quarters.
The [ESDC July 2022 announcement](../2022/sources/196-on-oas-75.txt) dates the age-75 OAS increase to that month;
Ontario publishes distinct older tables from that quarter. At a 75th birthday, retain the federal
effective-month convention used by the existing implementation, rather than using age on December 31
to apply older offsets to the whole year.

For **all six years**, use `reporting: {kind: t5007, exemptThrough: 0}`. The
[Ontario 2020 tax-provisions report](../2024/sources/196-on-reporting.txt), “Social Assistance Benefits and
Provincial Supplements”, expressly includes GAINS in income with an offsetting taxable-income deduction.
The [2019 CRA T5007 guide](../2019/sources/196-on-t5007-guide.txt), “Social assistance payments” and
“Box 11”, explains reporting of income-tested assistance. Its small-payment slip-issuance exception is
not a GAINS income exclusion. The [2019 T1 guide, page 24](../2019/sources/196-ab-social-assistance-reporting.txt)
and [2024 CRA instructions](../2024/sources/196-ab-social-assistance-reporting.txt) support attribution to
the higher-income spouse, reversing the specified deductions for that comparison, and named-recipient ties.
The doubling statutes increase the same payment, rather than creating a separately exempt grant.

The 2025 Ontario implementation models **GAINS only** under `seniorSupplements`. Property/rent relief
belongs to #22; the medical-spending-dependent Seniors Care at Home Tax Credit and transit/home-safety
expense credits are outside the unconditional #21/#220 program scope. This note does not add them.

### How to read the quarterly parameters

For the existing program, the category order is
**single, spouse receiving OAS, spouse receiving neither OAS nor Allowance, spouse receiving Allowance**.
For each month with GIS eligibility:

```text
step = category == single ? 24 : 48
bands = floor(max(0, adjustedPrivateIncome - categoryOffset) / step)
monthlyGAINS = max(0, quarterlyMaximum - bands * reduction)
```

Every table below uses `singleStep: 24`, `coupleStep: 48`, `olderAge: 75`.
An offset pair `Y / O` means `youngerOffsets: [0, 0, Y, Y]` and
`olderOffsets: [0, 0, O, O]`. Single and both-pensioner offsets are zero, as their published tables start
tapering at $24 and $48 respectively. Amounts are monthly **per eligible pensioner**; a two-pensioner
couple receives twice the per-person amount. A younger spouse receiving Allowance does not receive GAINS.

In Ontario's workbooks, **Table 1** is single, **Table 2** both pensioners, **Table 3** one pensioner,
and **Table 4** pensioner with Allowance spouse. All have income in columns **A/B** and GAINS in **C**.
Maximum is C3; the first two rows in Tables 1/2 give the band step and reduction. Mixed-family offset is
the **first reduced row's column A minus $48**, also a published band boundary in Table 4.
This converts a published table into the existing program's origin; it does not estimate a policy amount.

The new XLSX caches preserve worksheet names and cell coordinates, including the last full-benefit,
first reduced, last positive and first zero rows. `npm run fetch-source` was used for HTML/PDF sources.
It does not decode XLSX: those official workbooks were downloaded unchanged and their stored cell values
extracted with Python's ZIP/XML standard library. Each extract records the original URL and workbook SHA-256;
no workbook formula was recomputed. The selected text is sufficient to inspect every parameter below.

### Effective quarterly values, 2020–2024

Q1/Q2/Q3/Q4 mean **January 1 / April 1 / July 1 / October 1** through the end of that calendar quarter.
All values in this table are published table boundaries or exact implementation of the enacted multiplier;
there are no estimates in 2020–2024. The 2020 and 2023 workbooks show the **ordinary $83/$1 schedule**.
Apply the doubling law below to the whole amount; their unadjusted C cells are not the final cash payment.

| Effective quarter | Monthly maximum paid | Reduction per band paid | Mixed origin 65–74 / 75+ | Official younger / older workbook; first-reduced rows, Tables 3 / 4 |
|---|---:|---:|---:|---|
| 2020 Q1 | 83 | 1 | 7,392 / 7,392 | [Q1](../2020/sources/196-on-gains-q1.txt): 39 / 193; same table for both ages |
| 2020 Q2 | 166 | 2 | 7,392 / 7,392 | [Q2](../2020/sources/196-on-gains-q2.txt): 39 / 193; same table for both ages |
| 2020 Q3 | 166 | 2 | 7,392 / 7,392 | [Q3](../2020/sources/196-on-gains-q3.txt): 39 / 193; same table for both ages |
| 2020 Q4 | 83 | 1 | 7,392 / 7,392 | [Q4](../2020/sources/196-on-gains-q4.txt): 39 / 193; same table for both ages |
| 2021 Q1 | 83 | 1 | 7,392 / 7,392 | [Q1](../2021/sources/196-on-gains-q1.txt): 39 / 193; same table for both ages |
| 2021 Q2 | 83 | 1 | 7,440 / 7,440 | [Q2](../2021/sources/196-on-gains-q2.txt): 40 / 195; same table for both ages |
| 2021 Q3 | 83 | 1 | 7,536 / 7,536 | [Q3](../2021/sources/196-on-gains-q3.txt): 41 / 198; same table for both ages |
| 2021 Q4 | 83 | 1 | 7,632 / 7,632 | [Q4](../2021/sources/196-on-gains-q4.txt): 42 / 201; same table for both ages |
| 2022 Q1 | 83 | 1 | 7,728 / 7,728 | [Q1](../2022/sources/196-on-gains-q1.txt): 43 / 204; same table for both ages |
| 2022 Q2 | 83 | 1 | 7,824 / 7,824 | [Q2](../2022/sources/196-on-gains-q2.txt): 44 / 207; same table for both ages |
| 2022 Q3 | 83 | 1 | 8,016 / 8,832 | [Q3](../2022/sources/196-on-gains-q3.txt): 46 / 213; [75+](../2022/sources/196-on-gains-q3-75.txt): 71 / 232 |
| 2022 Q4 | 83 | 1 | 8,256 / 9,072 | [Q4](../2022/sources/196-on-gains-q4.txt): 48 / 220; [75+](../2022/sources/196-on-gains-q4-75.txt): 74 / 238 |
| 2023 Q1 | 166 | 2 | 8,256 / 9,120 | [Q1](../2023/sources/196-on-gains-q1.txt): 48 / 220; [75+](../2023/sources/196-on-gains-q1-75.txt): 75 / 240 |
| 2023 Q2 | 166 | 2 | 8,304 / 9,168 | [Q2](../2023/sources/196-on-gains-q2.txt): 49 / 222; [75+](../2023/sources/196-on-gains-q2-75.txt): 76 / 241 |
| 2023 Q3 | 166 | 2 | 8,400 / 9,264 | [Q3](../2023/sources/196-on-gains-q3.txt): 50 / 225; [75+](../2023/sources/196-on-gains-q3-75.txt): 77 / 243 |
| 2023 Q4 | 166 | 2 | 8,496 / 9,360 | [Q4](../2023/sources/196-on-gains-q4.txt): 51 / 228; [75+](../2023/sources/196-on-gains-q4-75.txt): 78 / 246 |
| 2024 Q1 | 83 | 1 | 8,592 / 9,456 | [Q1](../2024/sources/196-on-gains-q1.txt): 52 / 230; [75+](../2024/sources/196-on-gains-q1-75.txt): 79 / 248 |
| 2024 Q2 | 83 | 1 | 8,592 / 9,456 | [Q2](../2024/sources/196-on-gains-q2.txt): 52 / 230; [75+](../2024/sources/196-on-gains-q2-75.txt): 79 / 248 |
| 2024 Q3 | 87 | 0.5 | 8,640 / 9,504 | [Q3](../2024/sources/196-on-gains-q3.txt): 52 / 232; [75+](../2024/sources/196-on-gains-q3-75.txt): 79 / 250 |
| 2024 Q4 | 87 | 0.5 | 8,736 / 9,648 | [Q4](../2024/sources/196-on-gains-q4.txt): 53 / 234; [75+](../2024/sources/196-on-gains-q4-75.txt): 82 / 253 |

The named Table 3/4 rows above locate the **first reduced** income band. Table 1/2 C3/C4 locate ordinary
maximum and reduction; their first-zero rows locate the single/couple cutoff. The older-workbook rows
give the age-75 mixed-family origins; single and both-pensioner schedules remain the same across ages.

### Enacted differences and required program choice

- **2019, 2021:** ordinary maximum $83, reduction **$1 per band**. Same formula as 2025, different data.
  No 75+ distinction; copy younger offsets into older offsets. 2019's estimated reconstruction is separate below.
- **2020:** the [Economic and Fiscal Update Act, 2020, Schedule 4, section 1](../2020/sources/196-on-double-act.txt)
  adds section 5.1, effective **April 1–September 30**, making the section-2 amount **“multiplied by 2”**.
  Thus quarterly maxima are **83 / 166 / 166 / 83**, and reductions **1 / 2 / 2 / 1**.
  The single/couple eligibility cutoffs stay **1,992 / 3,984** in every quarter; doubling only the maximum
  would incorrectly expand them. This needs a new quarterly-reduction program id for one annual entry.
- **2022:** ordinary $83/$1 throughout. **July 1** introduces different 75+ mixed-family offsets because
  OAS rises for those pensioners. Existing `olderAge`, younger/older arrays and quarterly data express this;
  no new ON program id is needed. Q1/Q2 older offsets equal younger offsets.
- **2023:** the [Progress on the Plan to Build Act, 2022, Schedule 6, section 1](../2023/sources/196-on-double-act.txt)
  replaces section 5.1 for **January 1–December 31, 2023**, again multiplying section-2 payments by 2.
  `maximum: 166` and **`reduction: 2`** apply all year. This is exactly the existing formula with new data;
  a new id is unnecessary. The $2 coefficient is algebraic encoding of the published $1 rule and enacted
  multiplier, not a guessed or indexed amount. Single/couple cutoffs remain **1,992 / 3,984**.
- **2024:** ordinary $83/$1 resumes **January 1**. The
  [Building a Strong Ontario Act, 2023, Schedule 8, sections 2–4](../2024/sources/196-on-gains-expansion-act.txt)
  introduces annual July indexing and changes the reduction to **$0.50 from July 2024**.
  [Budget 2024, “Providing Financial Support to More Seniors”](../2024/sources/196-on-budget.txt)
  publishes **$87 from July 1**, and single/couple private-income cutoffs **4,176 / 8,352**, previously
  **1,992 / 3,984**. Quarterly maxima are **83 / 83 / 87 / 87**; reductions **1 / 1 / .5 / .5**.
  This also needs the quarterly-reduction program. Published $87 supersedes any reconstruction from CPI;
  do not mark it estimated or annualize it over all twelve months.

The current schema puts `reduction` once above `quarterly`; maxima and offsets alone cannot encode the
2020 or 2024 transition. Add a **new program id**, for example `on-gains-quarterly-reduction`, with a
reduction inside each quarterly record and the same category/eligibility/reporting semantics.
The complete numeric inputs are in the table above. Do not put year checks in `on-gains` or change its
2025/2026 meaning. Two repeated `on-gains` entries could add the cash arithmetically, but the existing
household boundary lookup identifies payments by program and takes the first match. Such duplication
is not supplied here as a verified, ready-to-paste workaround.

No supported historical provincial age/pension claimant election was found. GAINS' estimate-of-income
provisions already appear in the Act and are outside the existing current-income-proxy interface;
the changes above do not introduce a new estimate election to this model.

### 2019: documented reconstruction, not a fully sourced table

The Ontario catalogue's available detailed workbooks begin in 2020. No official 2019 detailed GAINS
table was found. [York Region Program Instruction 2019-05, PDF page 1](../2019/sources/196-on-gains-q4-maximum.txt),
effective **October 1, 2019**, directly states **$83 per pensioner / $166 per qualified couple**.
It is an official municipal housing-administration publication, rather than a provincial GAINS rate table;
the original table was visually checked. It does not establish the full-year maximum or mixed-income bands.

The [Act, section 2(4)(c)](../21-provincial-supplements/sources/phase2-on-act.txt) uses twelve times the
applicable monthly OAS maximum for the mixed-family income offset. To match the table-origin convention
observed in all collected 2020–2024 workbooks, the proposed 2019 offsets round that amount **up to $48**:

| Effective quarter | Published OAS monthly amount | Exact 12 × OAS | Proposed band origin `48 × ceil(12 × OAS / 48)` | Official OAS evidence location |
|---|---:|---:|---:|---|
| Jan 1–Mar 31, 2019 | 601.45 | 7,217.40 | 7,248 | [ESDC Q1, Old Age Security table, OAS pension row](../2019/sources/196-on-oas-q1.txt) |
| Apr 1–Jun 30, 2019 | 601.45 | 7,217.40 | 7,248 | [ESDC Q2, same table/row](../2019/sources/196-on-oas-q2.txt) |
| Jul 1–Sep 30, 2019 | 607.46 | 7,289.52 | 7,296 | [ESDC Q3, same table/row](../2019/sources/196-on-oas-q3.txt) |
| Oct 1–Dec 31, 2019 | 613.53 | 7,362.36 | 7,392 | [ESDC Q4, same table/row](../2019/sources/federal-pension-components.txt) |

**Mark the proposed 2019 GAINS rule `estimated: true`.** The mixed-family origins are derived from the
statute/OAS and an observed later table convention, not quoted from a 2019 Ontario table. Extending the
published Q4 $83 maximum into Q1–Q3 is also a continuity assumption. The $24/$48 steps and pre-July-2024
$1 reduction are directly in the Act. There is no age-75 distinction in 2019.
An implementer can use this explicitly estimated block if that limitation is accepted, or leave the
2019 supplement pending a historical table; do not describe it as fully table-verified.

### Ready-to-paste supplement blocks where the existing program fits

These retain the 2025 key structure exactly. **2020 and 2024 intentionally have no pasteable block**
under the old id: their full parameters and required new program are documented above.
Add each workbook's original official URL to the corresponding year's `sources`, plus the applicable
statute/reporting evidence. The sources indexes preserve those URLs and original hashes.

#### 2019

```yaml
seniorSupplements:
  - program: on-gains
    name: Ontario GAINS
    # 2019 detailed GAINS tables not found; see the derivation and limits above.
    # Q1-Q3 maximum assumes Q4 continuity; mixed origins = ceil(12 * OAS / 48) * 48.
    estimated: true
    params:
      reduction: 1
      singleStep: 24
      coupleStep: 48
      olderAge: 75
      quarterly:
        - maximum: 83
          youngerOffsets: [0, 0, 7248, 7248]
          olderOffsets: [0, 0, 7248, 7248]
        - maximum: 83
          youngerOffsets: [0, 0, 7248, 7248]
          olderOffsets: [0, 0, 7248, 7248]
        - maximum: 83
          youngerOffsets: [0, 0, 7296, 7296]
          olderOffsets: [0, 0, 7296, 7296]
        - maximum: 83
          youngerOffsets: [0, 0, 7392, 7392]
          olderOffsets: [0, 0, 7392, 7392]
    reporting:
      kind: t5007
      exemptThrough: 0
```

#### 2021

```yaml
seniorSupplements:
  - program: on-gains
    name: Ontario GAINS
    params:
      reduction: 1
      singleStep: 24
      coupleStep: 48
      olderAge: 75
      quarterly:
        - maximum: 83
          youngerOffsets: [0, 0, 7392, 7392]
          olderOffsets: [0, 0, 7392, 7392]
        - maximum: 83
          youngerOffsets: [0, 0, 7440, 7440]
          olderOffsets: [0, 0, 7440, 7440]
        - maximum: 83
          youngerOffsets: [0, 0, 7536, 7536]
          olderOffsets: [0, 0, 7536, 7536]
        - maximum: 83
          youngerOffsets: [0, 0, 7632, 7632]
          olderOffsets: [0, 0, 7632, 7632]
    reporting:
      kind: t5007
      exemptThrough: 0
```

#### 2022

```yaml
seniorSupplements:
  - program: on-gains
    name: Ontario GAINS
    params:
      reduction: 1
      singleStep: 24
      coupleStep: 48
      olderAge: 75
      quarterly:
        - maximum: 83
          youngerOffsets: [0, 0, 7728, 7728]
          olderOffsets: [0, 0, 7728, 7728]
        - maximum: 83
          youngerOffsets: [0, 0, 7824, 7824]
          olderOffsets: [0, 0, 7824, 7824]
        - maximum: 83
          youngerOffsets: [0, 0, 8016, 8016]
          olderOffsets: [0, 0, 8832, 8832]
        - maximum: 83
          youngerOffsets: [0, 0, 8256, 8256]
          olderOffsets: [0, 0, 9072, 9072]
    reporting:
      kind: t5007
      exemptThrough: 0
```

#### 2023

```yaml
seniorSupplements:
  - program: on-gains
    name: Ontario GAINS
    params:
      reduction: 2
      singleStep: 24
      coupleStep: 48
      olderAge: 75
      quarterly:
        - maximum: 166
          youngerOffsets: [0, 0, 8256, 8256]
          olderOffsets: [0, 0, 9120, 9120]
        - maximum: 166
          youngerOffsets: [0, 0, 8304, 8304]
          olderOffsets: [0, 0, 9168, 9168]
        - maximum: 166
          youngerOffsets: [0, 0, 8400, 8400]
          olderOffsets: [0, 0, 9264, 9264]
        - maximum: 166
          youngerOffsets: [0, 0, 8496, 8496]
          olderOffsets: [0, 0, 9360, 9360]
    reporting:
      kind: t5007
      exemptThrough: 0
```

### Independent calculations and 2024 → 2025 continuity

For a senior eligible all twelve months with no private income, the annual single / both-pensioner
couple maxima are **996 / 1,992** in 2019, 2021 and 2022; **1,494 / 2,988** in 2020;
**1,992 / 3,984** in 2023; and **1,020 / 2,040** in 2024. The 2019 full-year maximum inherits its
explicit continuity assumption. For 2020, `6 × 83 + 6 × 166 = 1494`; for 2024,
`6 × 83 + 6 × 87 = 1020`. These are calendar sums, not July-rate annualizations.

At **$1,200 single private income** in each reference year, there are `1200 / 24 = 50` bands.
Ordinary pre-July-2024 GAINS is `83 - 50 = $33/month`; doubled GAINS is `$66/month`.
July–December 2024 instead gives `87 - .5 × 50 = $62/month`, hence 2024 cash is
`6 × 33 + 6 × 62 = $570`. At **$2,400**, the first half of 2024 pays zero and its second half pays
`87 - .5 × 100 = $37/month`, or **$222 for the calendar year**.
At single income **$1,992**, the ordinary and doubled pre-July-2024 benefits both reach zero;
the doubled payment must not remain positive there.

For an age-65–74 mixed family in **2024 Q4**, the workbook first reduces GAINS at **8,784**:
origin `8784 - 48 = 8736`; income **8,783.99** pays **87**, **8,784** pays **86.50**,
and **17,088** pays zero. Its 75+ counterpart first reduces at **9,696**:
origin **9,648**, first reduced amount **86.50**, first zero **18,000**.
The 2025 January–June YAML has precisely those same **87 / .5 / 8,736 / 9,648** values.
The existing [2025 single](../21-provincial-supplements/sources/on-jan-1-to-mar-31-2025-single.txt)
and [2025 mixed-family table](../21-provincial-supplements/sources/on-jan-1-to-mar-31-2025-married-spouse.txt)
confirm continuity; the
[older table](../21-provincial-supplements/sources/phase2-on75-jan-1-to-mar-31-2025-married-spouse.txt)
confirms the 75+ origin. The rise to **90 in July 2025** is already in the 2025 data.

Across the thirty 2020–2024 workbooks, independent arithmetic checked the ordinary band formula at
**207,684 row endpoints**, across all four categories and both age sets where published, with no
disagreements. The check used stored workbook A/B/C cells, not engine output. The statutory doubling
was checked separately. This research adds no test code or golden expectations; implementation still
needs separate feature cases, boundary tests and its required independent review.

### Remaining limitations and implementation handoff

- **2019 source gap:** detailed Ontario rate tables and direct Q1–Q3 maximum confirmation were not found.
  The only proposed estimated data are in that year's GAINS block, with derivations above. All #196
  credit parameters and 2020–2024 GAINS inputs are sourced without inflation estimates.
- **2020/2024 engine seam:** implement a quarterly-reduction id before adding those supplements. Verify
  both ends of the doubling period and the July-2024 cutoff expansion, rather than testing maxima alone.
- **Federal prerequisite:** historical GIS/OAS parameters and period-specific earnings exclusions must
  exist before these supplements can pay. The completed federal #196 credit research does not by itself
  establish that separate benefit coverage. Keep the current-income proxy and ordinary-residence limits explicit.
- **Model scope:** partial OAS, special residence cases, actual prior-income elections and expense-based
  senior credits require their own input/rule work. No secondary tax-site figures were used.
