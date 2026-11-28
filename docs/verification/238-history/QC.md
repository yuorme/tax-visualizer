# #238 research: Quebec refundable childcare expense credit, 2019–2024

Researcher: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Class: Data. Research date: 2026-11-28.

This is the Quebec research handoff for [issue #238](https://github.com/yuorme/tax-visualizer/issues/238).
It changes no application data, engine, tests or golden results. The YAML below matches the exact key structure
of `childcareCredit` in `data/years/2025/provinces/QC.yaml`.

All six years have the refundable credit. The existing `quebec-childcare` calculation can express every year's
annual limits, age bands and income/rate table as data. **No new program id is needed for that calculation.**
Historical expense eligibility differs: 2019 has stricter remote-study requirements; 2020–2021 have temporary
EI/COVID purpose-test relief; and evidence requirements change in 2022. These differences must be reflected in
the caller's attestation of `qcEligibleExpenses`. They cannot be represented by changing an annual limit or rate.
The present engine receives that qualifying amount rather than deciding the underlying activity or provider
eligibility. Automating those decisions in future would require an explicit eligibility model and program
variants where rule shapes differ, rather than year checks inside the existing formula.

## Official sources and effective periods

`Cyy` means that year's Revenu Québec TP-1.D.C-V, Schedule C. `Gyy` means that year's TP-1.G-V guide.
The source files retain the original URLs, fetch dates and PDF hashes. PDF page numbers below count from the
first sheet; for the selected guide pages they also match the printed page numbers. Each annual parameter set
applies to expenses for the full calendar tax year shown, not a July–June benefit year.

| Year | Effective period for all YAML values | Schedule C cache / original | Guide cache / original; line 455 pages |
| --- | --- | --- | --- |
| 2019 | 2019-01-01 through 2019-12-31 | [C19][c19] / [PDF][oc19] | [G19][g19] / [PDF][og19]; pp. 83–85 |
| 2020 | 2020-01-01 through 2020-12-31 | [C20][c20] / [PDF][oc20] | [G20][g20] / [PDF][og20]; pp. 79–81; read later relief below |
| 2021 | 2021-01-01 through 2021-12-31 | [C21][c21] / [PDF][oc21] | [G21][g21] / [PDF][og21]; pp. 7, 79–81 |
| 2022 | 2022-01-01 through 2022-12-31 | [C22][c22] / [PDF][oc22] | [G22][g22] / [PDF][og22]; pp. 65–67 |
| 2023 | 2023-01-01 through 2023-12-31 | [C23][c23] / [PDF][oc23] | [G23][g23] / [PDF][og23]; pp. 65–67 |
| 2024 | 2024-01-01 through 2024-12-31 | [C24][c24] / [PDF][oc24] | [G24][g24] / [PDF][og24]; pp. 64–66 |
| 2025 continuity only | 2025-01-01 through 2025-12-31 | Existing [C25][c25] / [PDF][oc25] | [G25][g25] / [PDF][og25]; pp. 66–68 |

Additional official publications:

- [Information bulletin 2021-1][covid], February 26, 2021, pp. 1–2 ([original PDF][ocovid]):
  temporary purpose-test relief for the **2020 and 2021** taxation years; p. 2 footnote 3 also confirms that
  EI, parental insurance and other benefits already enter the Quebec credit's income base.
- [Fall 2021 economic update][enhancement], section E.1.1, printed pp. E.6–E.8, PDF pp. 137–139
  ([original PDF][oenhancement]): full-year 2021 enhancement; table E.3 gives the replaced and final limits,
  and chart E.1 and its preceding text explain the rate changes.
- Existing [2024 Finance parameters][p24], table 3, printed p. 10 / PDF p. 14, and table 5,
  printed p. 13 / PDF p. 17 ([original PDF][op24]): independent 2023–2024 limit/rate cross-check.
- Existing [2026 Finance parameters][p26], table 3, printed p. 10 / PDF p. 14, and table 5,
  printed p. 13 / PDF p. 17 ([original PDF][op26]): published 2025 values for continuity.

The old guide caches were checked first. Their selected pages did not include the full childcare section;
the new `238-qc-guide` extracts fill that gap. Existing full 2025 Schedule C and Finance extracts are reused.
All publications used for figures are official; no secondary source or indexed reconstruction is used.

## Parameter evidence and interpretation

Every YAML parameter is covered by the following mapping. Exact rate/upper-bound pairs are in the annual
blocks below and are direct transcriptions of Schedule C p. 2's rate table.

| YAML parameter | Figure location in every C19–C25 | Meaning |
| --- | --- | --- |
| `youngUnder` | p. 2, Part B, lines 44–45; birth cutoff in the age table below | `7`: year-end ages 0–6, except children already in the severe category |
| `eligibleThrough` | p. 2, Part B, line 46; G19–G22 eligible-child definitions and C23–C25 p. 1 | `16`: includes a child turning 16 in the year; older infirm dependants can also qualify |
| `annualSevere` | p. 2, Part B, lines 42–43 | Annual pooled-limit contribution for severe and prolonged impairment, regardless of age |
| `annualYoung` | p. 2, Part B, lines 44–45 | Annual pooled-limit contribution for a young child outside the severe category |
| `annualOther` | p. 2, Part B, lines 46–47 | Annual pooled-limit contribution for other eligible children, including older infirm dependants |
| `rates` | p. 2, Part D, line 92 and complete rate table | `[inclusive family-income upper bound, rate as fraction]`; final unbounded band uses `.inf` |

The age numbers are exact translations of the published birth-year bands into the engine's year-end age
representation, not estimates. Do not use `eligibleThrough: 15`: under 16 **at some time during the year**
includes children whose sixteenth birthday occurs during that year. The younger limit uses year-end age,
so a child turning seven during the year uses the older limit. Severe impairment takes precedence over age.

| Year | Young: born after December 31 of | Ordinary eligible: born after December 31 of | Definition / figure location |
| --- | --- | --- | --- |
| 2019 | 2012 | 2002 | C19 p. 2, lines 44 and 46; G19 p. 84, eligible-child definition |
| 2020 | 2013 | 2003 | C20 p. 2, lines 44 and 46; G20 p. 80, eligible-child definition |
| 2021 | 2014 | 2004 | C21 p. 2, lines 44 and 46; G21 p. 80, eligible-child definition |
| 2022 | 2015 | 2005 | C22 p. 2, lines 44 and 46; G22 p. 66, eligible-child definition |
| 2023 | 2016 | 2006 | C23 p. 2, lines 44 and 46; p. 1, eligible-child definition |
| 2024 | 2017 | 2007 | C24 p. 2, lines 44 and 46; p. 1, eligible-child definition |
| 2025 | 2018 | 2008 | C25 p. 2, lines 44 and 46; p. 1, eligible-child definition |

### Family income, expense pool and claimant

For **each** of 2019–2025, Schedule C p. 2 gives the same sequence:

1. Part B counts all eligible children listed in Part A and adds the three category limits at line 50.
   It does not cap each child's own expenditure separately before pooling. A listed eligible child without
   expenses still contributes their limit.
2. Part C, lines 76 + 78 = 80, adds the claimant's Quebec return line 275 and the December 31 spouse's line 275.
   Use the Quebec net-income base, including the worker deduction already reflected in that line, and do not
   subtract or add back the federal childcare deduction as if this were Ontario CARE. There is no separate
   earnings parameter in the Quebec credit.
3. Part D, line 85, takes the smaller of qualifying expense line 41 and pooled limit line 50; line 94
   multiplies this by the line 92 family-income rate. **There is no two-thirds-of-earned-income cap.**
   The complete official worksheet has only these two expense limits, and Schedule C p. 1 includes qualifying
   activities such as job seeking, study and parental benefits without requiring positive earned income.
4. Part D subtracts the spouse's credit at line 96 to obtain the claimant's line 98 / return line 455.
   This prevents duplicate household credit; it is not a lower-income-spouse-only claimant rule.

G19 p. 85, G20 p. 81, G21 p. 81 and G22 p. 67 explicitly permit splitting between spouses, and recommend
that the advance-payment recipient claim the credit. G23 p. 66, G24 p. 65 and G25 p. 67 explicitly describe
the spouses' joint choice of allocation and warn of possible advance-payment repayment. The election already
existed in 2019; there is no newly introduced 2023 claimant election to back-port. Advances are reconciled
through return line 441, not deducted from eligible expenses. The current household-total calculation needs
no new program id for this wording or allocation difference.

This handoff applies to the existing automated case: a full-year Quebec resident lone adult or two spouses
with attested eligible expenses. The guides also describe part-year residence, tax-exempt individuals and
outside-Quebec business cases. They require special verification and must not be advertised as automated
by these YAML blocks. For example, G19 p. 85 gives a special 25.75% rate for a specified outside-Quebec case;
that is not the rate table for the ordinary Quebec-resident household covered here.

## Annual YAML blocks

For each block, the effective period and source are in the source table above. `name` and `program` preserve
the 2025 application's identifiers; they are not new tax parameters. All amounts are annual Canadian dollars.
Use the published upper limits literally: each earlier band includes its stated upper endpoint, and the next
band applies above it. Zero family income has the first rate, expressly stated above each table. Percentage
conversion to fractions and the `.inf` sentinel are exact encodings, so no block needs `estimated: true`.

### 2019

[C19][c19] p. 2, Part B, lines 42–47: severe $13,220, young $9,660, other $5,085.
The rate table has four side-by-side groups of eight rows. Read each group top to bottom, then move right;
the following is all 32 bands in increasing income order, including the 57% plateau and 26% terminal rate.

```yaml
childcareCredit:
  name: Quebec childcare expenses tax credit
  program: quebec-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 9660
    annualOther: 5085
    annualSevere: 13220
    rates:
      - [35950, 0.75]
      - [37280, 0.74]
      - [38620, 0.73]
      - [39940, 0.72]
      - [41275, 0.71]
      - [42600, 0.70]
      - [43950, 0.69]
      - [45275, 0.68]
      - [46605, 0.67]
      - [47925, 0.66]
      - [49275, 0.65]
      - [50600, 0.64]
      - [51930, 0.63]
      - [53255, 0.62]
      - [54595, 0.61]
      - [98530, 0.60]
      - [141450, 0.57]
      - [142795, 0.54]
      - [144135, 0.52]
      - [145470, 0.50]
      - [146815, 0.48]
      - [148155, 0.46]
      - [149490, 0.44]
      - [150835, 0.42]
      - [152175, 0.40]
      - [153500, 0.38]
      - [154855, 0.36]
      - [156190, 0.34]
      - [157545, 0.32]
      - [158880, 0.30]
      - [160220, 0.28]
      - [.inf, 0.26]
```

### 2020

[C20][c20] p. 2, Part B, lines 42–47: severe $13,445, young $9,825, other $5,170.
Its rate table uses the same four-group layout and 32-rate pattern as 2019, with newly published thresholds.
Apply the later temporary eligibility relief described below even though this original form lacks box 18.

```yaml
childcareCredit:
  name: Quebec childcare expenses tax credit
  program: quebec-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 9825
    annualOther: 5170
    annualSevere: 13445
    rates:
      - [36570, 0.75]
      - [37920, 0.74]
      - [39285, 0.73]
      - [40625, 0.72]
      - [41985, 0.71]
      - [43335, 0.70]
      - [44705, 0.69]
      - [46055, 0.68]
      - [47405, 0.67]
      - [48750, 0.66]
      - [50125, 0.65]
      - [51470, 0.64]
      - [52825, 0.63]
      - [54170, 0.62]
      - [55535, 0.61]
      - [100225, 0.60]
      - [143885, 0.57]
      - [145250, 0.54]
      - [146615, 0.52]
      - [147970, 0.50]
      - [149340, 0.48]
      - [150705, 0.46]
      - [152060, 0.44]
      - [153430, 0.42]
      - [154790, 0.40]
      - [156140, 0.38]
      - [157520, 0.36]
      - [158875, 0.34]
      - [160255, 0.32]
      - [161615, 0.30]
      - [162975, 0.28]
      - [.inf, 0.26]
```

### 2021

[C21][c21] p. 2, Part B, lines 42–47 and final eight-row rate table. These are the enhanced values for the
**whole** 2021 tax year. The [November 2021 update][enhancement] p. E.7, table E.3, replaces the previously
announced $9,950 young and $13,615 severe limits with $10,400 and $14,230; the $5,235 other limit is unchanged.
Do not use the superseded limits or prorate the enhancement from its November announcement date.

```yaml
childcareCredit:
  name: Quebec childcare expenses tax credit
  program: quebec-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 10400
    annualOther: 5235
    annualSevere: 14230
    rates:
      - [21000, 0.78]
      - [37030, 0.75]
      - [38400, 0.74]
      - [39780, 0.73]
      - [41135, 0.72]
      - [42515, 0.71]
      - [101490, 0.70]
      - [.inf, 0.67]
```

### 2022

[C22][c22] p. 2, Part B, lines 42–47 and eight-row rate table: severe $14,605, young $10,675, other $5,375.
The ordinary activity list returns; the special 2020–2021 benefit-recipient relief does not continue.

```yaml
childcareCredit:
  name: Quebec childcare expenses tax credit
  program: quebec-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 10675
    annualOther: 5375
    annualSevere: 14605
    rates:
      - [21555, 0.78]
      - [38010, 0.75]
      - [39415, 0.74]
      - [40830, 0.73]
      - [42220, 0.72]
      - [43635, 0.71]
      - [104170, 0.70]
      - [.inf, 0.67]
```

### 2023

[C23][c23] p. 2, Part B, lines 42–47 and eight-row rate table: severe $15,545, young $11,360, other $5,720.
The [2024 Finance parameters][p24], tables 3 and 5, independently reproduce these 2023 figures.

```yaml
childcareCredit:
  name: Quebec childcare expenses tax credit
  program: quebec-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 11360
    annualOther: 5720
    annualSevere: 15545
    rates:
      - [22945, 0.78]
      - [40460, 0.75]
      - [41955, 0.74]
      - [43460, 0.73]
      - [44940, 0.72]
      - [46445, 0.71]
      - [110880, 0.70]
      - [.inf, 0.67]
```

### 2024

[C24][c24] p. 2, Part B, lines 42–47 and eight-row rate table: severe $16,335, young $11,935, other $6,010.
The [2024 Finance parameters][p24], tables 3 and 5, independently reproduce these 2024 figures.

```yaml
childcareCredit:
  name: Quebec childcare expenses tax credit
  program: quebec-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 11935
    annualOther: 6010
    annualSevere: 16335
    rates:
      - [24110, 0.78]
      - [42515, 0.75]
      - [44085, 0.74]
      - [45670, 0.73]
      - [47225, 0.72]
      - [48805, 0.71]
      - [116515, 0.70]
      - [.inf, 0.67]
```

## Historical eligibility differences the implementer must preserve

### 2019: remote attendance has a stricter test

[G19][g19] pp. 83–85 requires at least three consecutive weeks of study, with at least ten hours per week
for full-time study or twelve hours per month for part-time study. Its p. 84 online-course note also requires
scheduled interactive participation; ordinary noninteractive correspondence courses generally do not qualify.
The 2025 rule permits remote courses at qualified institutions without fixed-time presence or interaction.

**Implementation:** rates and caps are data. The stricter 2019 attendance test belongs in verification of the
supplied qualifying expenses. Do not apply 2025's broader remote-course attestation to 2019. No new id is needed
for the existing calculation; a future automatic activity test would need a distinct rule variant.

### 2020: remote-study relaxation and later retroactive COVID relief

[G20][g20] p. 80 expressly dates the remote-study relaxation to **January 1, 2020**. Qualified-institution
courses can be taken without fixed-time virtual presence or interaction; physical or virtual presence remains
necessary for secondary-school courses. The minimum study durations/hours remain as in 2019.

The original [C20][c20] p. 1 and G20 pp. 79–80 show the ordinary activity list, including QPIP and birth/adoption
EI benefits, but omit the later EI/COVID exception. [Bulletin 2021-1][covid] pp. 1–2 announces suspension of the
purpose test for **2020 and 2021**, where a person received EI, parental insurance or the government assistance
amounts covered by the harmonized measure during the year. [G21][g21] p. 7 subsequently confirms that the relief
applies to both years. Do not infer from the old 2020 form's missing box that benefit recipients are excluded.
For 2020 the covered COVID support includes CERB and the applicable recovery benefits; the bulletin's p. 1
expressly discusses CERB and other emergency income benefits. It is a suspension of the purpose test, not a
new earned-income cap or a replacement family-income table.

**Implementation:** existing data represents the old 32-band calculation. Both activity changes affect the
attested expense input, not its multiplication formula. No new id is needed while that input is externally
verified. An automatic activity model would need explicit temporary-relief rules for 2020–2021.

### 2021: full-year enhancement and temporary benefit-recipient eligibility

[C21][c21] p. 1, box 18, expressly adds EI, CRB, CRSB, CRCB and CWLB to the activity list; [G21][g21]
pp. 7 and 79–80 confirms the temporary measure. Parental benefits already qualified under the ordinary rule
and were not first introduced in 2021: [bulletin 2021-1][covid] p. 2 dates that Quebec provision to 2009.

The November 25 enhancement applies from the **2021 taxation year**, not just to expenses incurred after the
announcement. The [economic update][enhancement] pp. E.6–E.8 and C21 p. 2 agree: new 78% low-income band,
70% middle band, 67% floor, and increased young/severe limits. There is no within-year blend of old and new
rates, and no separate childcare credit to add to the final Schedule C credit.

**Implementation:** the enhanced limits and eight-band schedule are fully expressible in the existing data.
The table's reduction from 32 bands to eight does not change the lookup algorithm or require a new program id.
Verify temporary purpose-test eligibility upstream as for 2020.

### 2022: temporary relief ends; RL-24 proof becomes the ordinary requirement

[C22][c22] p. 1 and [G22][g22] pp. 65–66 return to ordinary qualifying activities without the 2021 box 18.
Together with G21 p. 7's restriction to 2020–2021, this establishes that receipt of ordinary EI/COVID benefits
alone is not a continuing qualifying activity in 2022. The unchanged QPIP/birth/adoption rule still applies.

G22 p. 66 expressly makes RL-24 the normal evidence requirement beginning in 2022, with exceptions such as
an outside-Quebec provider. G19 p. 84, G20 p. 80 and G21 p. 80 permit specified receipts for providers not
required to issue RL-24. This is a documentation change, not a formula change. The annual parameters remain
data under the same program id; attestation must cover the correct year's provider documentation.

### 2023–2024: same core rules as 2025, with published annual values

C23–C25 show the same age eligibility, pooling, provincial family-income sum and multiplication formula.
The dependent-child income ceiling changes, but is part of the existing eligibility attestation rather than
a parameter currently read by the engine. The guides' spouse-splitting wording becomes more explicit in 2023;
the election is already present in the earlier guides and schedules. No new claimant rule or program id is
required for the household-total calculation. There is no mid-year rate or annual-limit change identified
in these years' final forms.

### Other eligibility figures to carry in the attestation

The annual limits above do not establish dependency or provider eligibility by themselves. For a child who
is not the claimant's or spouse's child, the published maximum child line-275 income is:

| Tax year / effective full calendar year | Maximum child income | Figure location |
| --- | --- | --- |
| 2019 | $10,482 | G19 p. 84, eligible-child note |
| 2020 | $10,662 | G20 p. 80, eligible-child note |
| 2021 | $10,796 | G21 p. 80, eligible-child note |
| 2022 | $11,081 | G22 p. 66, eligible-child note |
| 2023 | $12,638 | C23 p. 1, eligible-child definition; Finance 2024 table 3 |
| 2024 | $13,280 | C24 p. 1, eligible-child definition; Finance 2024 table 3 |
| 2025 continuity | $13,658 | C25 p. 1, eligible-child definition; Finance 2026 table 3 |

This ceiling applies to the specified other-dependant category, not automatically to one's own child.
No ceiling key should be invented in the ready-to-paste blocks: the current schema has no such field.

For all 2019–2024 years, camp/boarding-school expenses with lodging have weekly limits of **$275 severe,
$200 young, $125 other eligible child**, before entering qualifying expenses. See C19–C22 p. 1 notes,
G23 p. 66 and G24 p. 65; G25 p. 67 confirms continuity. These are not additional annual-limit parameters.
For an older infirm child, verify the appropriate eligibility category rather than treating ordinary age
as the only test; G24 p. 65 explicitly includes that case in the $125 category.

The government-set reduced childcare contribution is excluded throughout; qualifying additional fees must be
verified separately. Schedule C Part A, lines 39–41, removes the stated allowance/reimbursement from the
qualifying pool. Severe impairment is a Quebec eligibility finding, not inferred solely from the federal DTC
flag: see the severe-impairment headings in G19 p. 84–85, G20 p. 80, G21 p. 80, G22 p. 66, G23 p. 66 and
G24 p. 65. Earlier certification details differ, including restrictions on using T2201 for certain life-support
therapy cases in G19–G20. Preserve the separately attested `qcSevereImpairment` input.

## 2024 → 2025 continuity check

Compared C24 with the existing 2025 QC YAML, C25 and Finance 2026's published 2025 column.
The annual limits and every rate threshold agree. The age rules and eight percentage rates are unchanged.

| Parameter / rate band | 2024 | 2025 already in data | Evidence |
| --- | --- | --- | --- |
| `youngUnder` | 7 | 7 | C24/C25 Part B, lines 44–45 |
| `eligibleThrough` | 16 | 16 | C24/C25 p. 1 definition and Part B line 46 |
| `annualYoung` | 11,935 | 12,275 | C24/C25 line 45; Finance tables 3 |
| `annualOther` | 6,010 | 6,180 | C24/C25 line 47; Finance tables 3 |
| `annualSevere` | 16,335 | 16,800 | C24/C25 line 43; Finance tables 3 |
| Upper income at 78% | 24,110 | 24,795 | C24/C25 p. 2; Finance tables 5 |
| Upper income at 75% | 42,515 | 43,725 | Same |
| Upper income at 74% | 44,085 | 45,340 | Same |
| Upper income at 73% | 45,670 | 46,970 | Same |
| Upper income at 72% | 47,225 | 48,570 | Same |
| Upper income at 71% | 48,805 | 50,195 | Same |
| Upper income at 70% | 116,515 | 119,835 | Same |
| Terminal rate above preceding upper bound | 67% | 67% | Same |

Do not copy the 2026 lower age cutoff into these years: C24/C25 both retain the under-16-during-year test.

## Independent calculation checks for the implementation handoff

These are hand calculations from the published schedules, not engine snapshots or changed golden cells.
They identify useful future targeted tests without modifying any tests in this research pass.
Research validation checked all 18 annual-limit values and all 96 rate/upper-bound pairs against the cached
Schedule C extracts, parsed all six YAML blocks with the current province schema, and checked the 2019–2020
four-column rate tables visually against the original PDFs. All note source links resolve.

- With family income $100,000 and $10,000 qualifying expenses for one young child, 2019 gives
  `min(10000, 9660) × 0.57 = $5,506.20`; 2020 gives `min(10000, 9825) × 0.60 = $5,895.00`.
  In 2021–2024 the same expense amount is below each young limit and income is in the 70% band:
  the credit is `$10,000 × 0.70 = $7,000`. This distinguishes the older and enhanced tables.
- In 2019, $98,530 family income selects 60%; $98,531 selects 57%; $141,450 selects 57%;
  $141,451 selects 54%. In 2020 the corresponding boundaries are $100,225/$100,226 and
  $143,885/$143,886. Test the long 57% plateau, not just the first and final table rows.
- In 2021, $21,000 selects 78%, $21,001 selects 75%, $101,490 selects 70%, and $101,491 selects 67%.
  Each later year's seven finite upper bounds should have an exact-boundary and just-above test.
- For 2024, one ordinary child age six and one age seven give a pooled limit of
  `$11,935 + $6,010 = $17,945`. With $15,000 qualifying expenses only for the younger child and family
  income $50,000, the household credit is `$15,000 × 0.70 = $10,500`; the older zero-expense child
  still contributes to the limit. This verifies pooling rather than a separate cap per expense-bearing child.
- For 2019 and 2024, respectively, $4,000 of attested qualifying expenses and zero family income give
  `$4,000 × 0.75 = $3,000` and `$4,000 × 0.78 = $3,120`, even with zero earned income, if an eligible
  activity such as job seeking establishes eligibility. Keep Quebec calculation independent of a zero
  federal earnings-limited claim.
- Cover ages six/seven and sixteen/seventeen, the older-infirm exception, and severe-limit precedence
  in every activated year. Verify all 32 bands in each of 2019–2020, not an interpolated decrement formula.

## Estimates, missing sources and remaining work

**Estimates: none.** All requested numerical inputs are published in the final official schedules.
There are no unsourced annual limits, rate thresholds, percentages or age cutoffs, and no unresolved question
about which 2021 limits to use. Effective dates are the stated tax years; the 2021 announcement is not a
mid-year proration trigger. The 2020 guide's omission of later relief is resolved by the official bulletin
and the 2021 guide, not filled with an estimate.

Open implementation work is outside this research-only branch: activate the data with these blocks, update
year-aware expense-attestation wording where needed, and add independently verified targeted/golden coverage.
The existing model does not itself validate other-dependant income, activity, residence, provider documents
or weeks at a camp; this note records the figures and historical differences needed to verify those inputs.
Detailed exceptional residence or tax-exempt calculations remain outside the existing automated scope.

[c19]: ../2019/sources/238-qc-schedule-c.txt
[c20]: ../2020/sources/238-qc-schedule-c.txt
[c21]: ../2021/sources/238-qc-schedule-c.txt
[c22]: ../2022/sources/238-qc-schedule-c.txt
[c23]: ../2023/sources/238-qc-schedule-c.txt
[c24]: ../2024/sources/238-qc-schedule-c.txt
[c25]: ../2025/sources/quebec-childcare-schedule.txt
[g19]: ../2019/sources/238-qc-guide.txt
[g20]: ../2020/sources/238-qc-guide.txt
[g21]: ../2021/sources/238-qc-guide.txt
[g22]: ../2022/sources/238-qc-guide.txt
[g23]: ../2023/sources/238-qc-guide.txt
[g24]: ../2024/sources/238-qc-guide.txt
[g25]: ../2025/sources/238-qc-guide.txt
[covid]: ../2020/sources/238-qc-covid-bulletin.txt
[enhancement]: ../2021/sources/238-qc-enhancement.txt
[p24]: ../2024/sources/provincial-quebec-parameters.txt
[p26]: ../2026/sources/quebec-childcare-parameters.txt
[oc19]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2019-12/TP-1.D.C-V%282019-12%29.pdf
[oc20]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2020-12/TP-1.D.C-V%282020-12%29.pdf
[oc21]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2021-12/TP-1.D.C-V%282021-12%29.pdf
[oc22]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2022-12/TP-1.D.C-V%282022-12%29.pdf
[oc23]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2023-12/TP-1.D.C-V%282023-12%29.pdf
[oc24]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2024-12/TP-1.D.C-V%282024-12%29.pdf
[oc25]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2025-12/TP-1.D.C-V%282025-12%29.pdf
[og19]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2019-12/TP-1.G-V%282019-12%29.pdf
[og20]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2020-12/TP-1.G-V%282020-12%29.pdf
[og21]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2021-12/TP-1.G-V%282021-12%29.pdf
[og22]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2022-12/TP-1.G-V%282022-12%29.pdf
[og23]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2023-12/TP-1.G-V%282023-12%29.pdf
[og24]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2024-12/TP-1.G-V%282024-12%29.pdf
[og25]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2025-12/TP-1.G-V%282025-12%29.pdf
[ocovid]: https://www.finances.gouv.qc.ca/documents/Bulletins/en/BULEN_2021-1-a-b.pdf
[oenhancement]: https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/mise-a-jour/AUTEN_updateNov2021.pdf
[op24]: https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTEN_IncomeTax2024.pdf
[op26]: https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTEN_IncomeTax2026.pdf
