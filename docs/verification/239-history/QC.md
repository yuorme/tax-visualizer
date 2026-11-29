# #239 research: retirement-age employee QPP, Quebec, 2019–2024

Research only; no data, engine, tests or goldens changed. Class: Data. Collector: Codex Sol
(`gpt-6.1-sol`), effort `xhigh`, as dispatched. This note supplies the Quebec employee portion of
[#239](https://github.com/yuorme/tax-visualizer/issues/239); it does not close the implementation issue.

**Implementation finding:** 2019–2023 require a historical QPP employee program with compulsory
contributions at every adult age and no retirement-pension stop election. 2024 has the 2025 contribution
formula, age cessation and election timing for the restricted
[#146 input contract](../146-retirement-payroll.md#input-contract-for-the-stacked-ui-branch).
Its YAML fragment is below. R-9 section 9's deemed-age rule confirms the existing monthly age boundary:
a June birthday permits June delivery with July effect. A separate statutory pension-entitlement
allowance falls outside #146's current-receipt contract and is recorded below as a follow-up.

## Scope and source map

The supported employee is past the age-18 contribution-entry year, has one continuing monthly-pay
job wholly in Quebec, and has no disability, death, pension cancellation, phased-retirement deemed
wages or interprovincial transfer. Age is age on December 31; election dates are actual form-delivery
months, not effective months. Pension receipt means a **QPP or CPP retirement pension**; it is not
employment income and is not itself an instruction to stop deductions. Self-employment elections
remain separate. These are the existing #146 exclusions, not newly verified claimant coverage.

Inspected implementation: `src/engine/payroll.ts` (`employeeElection`, `retirementContributions`),
`src/data/schema.ts` (`employeeRetirementParams`), and the 2019–2025 federal YAML files. The QPP branch
reads `employeeRetirement.qpp.program`, all six `params` fields listed below, and all six
`payroll.qpp` amounts/rates. It does not read the CPP retirement parameters. EI and QPIP continue on
all wages regardless of QPP age/election; their historical figures are outside this QPP-only pass.

All numeric values and rules below come from official publications. Existing #237 Schedule 8,
TP-1 guides, Work Chart 248 and Schedule U caches are reused. In particular, the
[no-upper-age finding in #237](../237-history/QC.md#common-self-employment-fields-and-retirement)
is not re-derived here; contemporary employer instructions supply its explicit employee counterpart.
The new caches are the six TP-1015.G-V extracts, the enacted election provision, section 9 and the
government's explanatory notes. Their headers and yearly source indexes record the original URLs,
retrieval dates and original-file SHA-256 where available. Section 9 is a manual official-PDF extract:
the direct `fetch-source` download returned HTTP 403, while the official web reader exposed the text.

Retraite Québec's already cached
[contributor rules](../138-senior-credit-rules/sources/qpp-retirement-contributions.txt), introduction,
“Would you like to stop contributing?” and “You are an employee”, corroborate the January 2024
introduction, automatic January cessation after the year turning 72, either-plan pension condition
and next-month employee stop/restart. The dated annual employer guides establish historical coverage.

Page numbers below count from the first PDF sheet; the cited employer-guide pages have the same
printed page numbers. Some 2021–2024 employer PDF fonts extract decimal punctuation imperfectly;
the already cached CRA Schedule 8 rates and maxima independently provide legible numerical checks.
The [Bill 49 explanatory notes](../2024/sources/239-qc-election-explanatory-notes.txt), printed
pp. 278–279, are PDF pages 279–280. They expressly apply
[R-9 section 9](../2024/sources/239-qc-deemed-age.txt), PDF p. 9, to employee elections.

| Year | TP-1015.G-V edition and new cache | Rates/exemption | Monthly exemption and withholding | Contribution-entry age | Older employee / pension recipient |
| --- | --- | --- | --- | --- | --- |
| 2019 | [2019-01](../2019/sources/239-qc-employer-guide.txt) | §6.1, p. 47 | §§6.4–6.5, pp. 50–52 | §6.6.1, p. 52 | §6.6.4, p. 53; chapter 6, p. 46 |
| 2020 | [2020-01](../2020/sources/239-qc-employer-guide.txt) | §6.1, p. 41, footnote 2 | §§6.4–6.5, pp. 44–46 | §6.6.1, p. 46 | §6.6.4, p. 47; chapter 6, p. 40 |
| 2021 | [2021-01](../2021/sources/239-qc-employer-guide.txt) | §4.1, p. 39, footnote 2 | §4.4, pp. 42–43 | §4.5.1, p. 44 | §4.5.4, p. 45; chapter 4, p. 38 |
| 2022 | [2022-01](../2022/sources/239-qc-employer-guide.txt) | §4.1, p. 38, footnote 3 | §4.4, pp. 41–42 | §4.5.1, p. 43 | §4.5.4, p. 44; chapter 4, p. 37 |
| 2023 | [2023-01](../2023/sources/239-qc-employer-guide.txt) | §4.1, p. 39, footnote 3 | §4.4, pp. 42–43 | §4.5.1, p. 44 | §4.5.4, p. 45; chapter 4, p. 38 |
| 2024 | [2024-01](../2024/sources/239-qc-employer-guide.txt) | §4.1, p. 42 | §4.4, pp. 47–48 | §4.5.1, p. 49 | §§4.5.3–4.5.6, pp. 50–51; new rules, pp. 11–12 |

The guides' annual tables apply January 1–December 31 of the named year, not a July–June benefit
year. There is no mid-year change to these contribution rates, ceilings or retirement-age rules.
The first additional contribution starts January 2019 (2019 guide, p. 46). The second additional
contribution, employee election and upper-age cessation start January 1, 2024 (2024 guide, pp. 11–12).
The election legislation was assented to May 7, 2024 but expressly has effect from January 1, 2024;
this is not a May commencement or a second contribution regime within 2024.
See [2024 chapter 11](../2024/sources/239-qc-election-law.txt), cover and §162(2), p. 132.

## Every retirement-program parameter

The following names are the exact 2025 `payroll.employeeRetirement.qpp` structure. Program ids are
repository dispatch names, not official tax parameters. “Not applicable” is not a zero or a value
to insert into the current positive-integer schema.

| Field | 2019–2023, each full calendar year | 2024, effective January 1 | Source file, section and figure location |
| --- | --- | --- | --- |
| `program` | New historical variant required; suggested name `qpp-employee-retirement-compulsory` | `qpp-employee-retirement`, for the #146 contract | Each employer guide's older-employee section in the map above versus 2024 §§4.5.3–4.5.4. Naming the historical id remains the implementer's decision. |
| `params.contributionStartAge` | `18` | `18` | Each guide's contribution-entry section in the map: first deduction month follows the eighteenth birthday month. Each year's CRA S8 Part 1 confirms the same entry rule. The #146 contract rejects this partial entry year. |
| `params.electionFromAge` | Not applicable: there is no employee stop election | `65`: delivery in the actual birthday month can take effect the next month, when age 65 is deemed reached | 2024 guide §4.5.3, p. 50; [2024 TP-1 guide](../2024/sources/237-qc-tp1-guide.txt), p. 5; [R-9 §9](../2024/sources/239-qc-deemed-age.txt), p. 9, read with §50.0.2(a); [explanatory notes](../2024/sources/239-qc-election-explanatory-notes.txt), printed pp. 278–279. |
| `params.mandatoryStopAge` | No upper age; no finite value is correct | `72`: contribute throughout the year turning 72; zero from January 1 of the year turning 73 | Each 2019–2023 guide's older-employee section explicitly includes age 70 and older. 2024 guide §4.5.4, p. 51; [2024 S8](../2024/sources/237-qc-federal-s8.txt), p. 2, Part 1(c), assigns zero months at year-end age 73+. |
| `params.electionEffectiveMonthOffset` | Not applicable | `1`, for both a stop and a revocation | 2024 guide §4.5.3, p. 50, stop and revocation paragraphs: first pay in the month after employer receipt. [Enacted R-9 §§50.0.2–50.0.3](../2024/sources/239-qc-election-law.txt), p. 132, specifies the first day of that month. |
| `params.restartAfterCalendarYears` | Not applicable | `1`: a later calendar year, not twelve elapsed months | 2024 guide §4.5.3, p. 50, revocation conditions; enacted R-9 §50.0.3, p. 132. A December stop delivery can be revoked in January of the following year, effective February. |
| `params.electionsFromYear` | No election can remove wages paid before 2024; do not use this alone to activate the 2025 program | `2024` is the existing program's **delivery-year** gate; law specifies an **effective-date** floor of January 1, 2024 | 2024 guide §4.5.3, p. 50; enacted R-9 §50.0.2, final sentence, p. 132. The difference at December 2023 delivery is an open boundary question below, not evidence that a 2023 wage stop was allowed. |

Each 2019–2023 older-employee section uses the same express condition, “even if the employee is 70
or older”. Retirement pension receipt also leaves deductions compulsory. Thus the brief's “under
70” and the issue's “under 72” must not become upper bounds: ages 70, 72, 73 and older all remain
contributory in those years, absent an excluded disability/death condition.

In 2024 a recipient can keep contributing without an election. The guide requires RR-50-V to reach
the employer and identifies receipt of **either plan's retirement pension**, not OAS, GIS or a
disability pension, as the relevant pension condition. There is one election/revocation action per
job per calendar year; a prior election persists until revoked or the mandatory age cessation.
The employee cannot revoke and re-elect for the same job in one year. These conditions are published
in 2024 §4.5.3, p. 50, and enacted R-9 §§50.0.2(c)–(d), 50.0.3, pp. 131–132. The
[cached RR-50-V, 2025-04](../138-senior-credit-rules/sources/qpp-election-form.txt), p. 2,
confirms continuity of the administrative instructions, including the day-after-65 attestation.

## Contribution amounts and rates read alongside the retirement program

The existing `payroll.qpp` values for 2019–2024 all agree with the official publications. All rates
here are **employee** rates, not the combined employee/employer percentage. The first-band base is
earnings above the annual exemption up to YMPE. The second band begins above the full YMPE and
ends at YAMPE; it has no additional basic exemption.

Each annual employer-guide rates table in the source map prints `exempt`, `ympe`, `base`, `enh1`
and the combined first-band maximum; the 2024 table also prints `yampe`, `enh2` and its maximum.
For an independent figure location, each 2019–2023 S8 p. 1, Part 1 table, has the 12-month exemption
and YMPE; p. 2, Part 2 lines 9–10, prints the two employee rates and their separate maxima.
2024 S8 p. 2, Part 1, has the 12-month ceilings; p. 3, Part 2 lines 11, 12 and 15, prints the rates
and maxima. These locations identify every figure in the next two tables without inferring rates
from a combined total.

| Effective calendar year | `exempt` | `ympe` | `base` | `enh1` | `yampe` in existing YAML | `enh2` | Independent CRA source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2019 | 3500 | 57400 | 0.054 | 0.0015 | 57400, inactive placeholder | 0, no second band | [S8](../2019/sources/237-qc-federal-s8.txt), pp. 1–2 |
| 2020 | 3500 | 58700 | 0.054 | 0.003 | 58700, inactive placeholder | 0, no second band | [S8](../2020/sources/237-qc-federal-s8.txt), pp. 1–2 |
| 2021 | 3500 | 61600 | 0.054 | 0.005 | 61600, inactive placeholder | 0, no second band | [S8](../2021/sources/237-qc-federal-s8.txt), pp. 1–2 |
| 2022 | 3500 | 64900 | 0.054 | 0.0075 | 64900, inactive placeholder | 0, no second band | [S8](../2022/sources/237-qc-federal-s8.txt), pp. 1–2 |
| 2023 | 3500 | 66600 | 0.054 | 0.01 | 66600, inactive placeholder | 0, no second band | [S8](../2023/sources/237-qc-federal-s8.txt), pp. 1–2 |
| 2024 | 3500 | 68500 | 0.054 | 0.01 | 73200 | 0.04 | [S8](../2024/sources/237-qc-federal-s8.txt), pp. 2–3 |

Before 2024 there was no statutory YAMPE or second contribution. The existing `yampe: ympe` and
`enh2: 0` encode that absence; the placeholder is not an estimated legal ceiling. Retain it rather
than inventing a second band or back-projecting 2024's 107% ceiling. The 2019 guide, p. 46, expressly
separates the 2019 first stage and 2024 second stage; each annual S8 supplies the applicable formula.

These published annual employee maxima are useful independent implementation checks; the engine
computes them from the six values above and does not need additional maximum fields:

| Year | Base maximum | First additional maximum | Second additional maximum | Total employee maximum | Figure location |
| --- | --- | --- | --- | --- | --- |
| 2019 | 2910.60 | 80.85 | Not applicable | 2991.45 | S8 p. 2, lines 9–10; employer §6.1 |
| 2020 | 2980.80 | 165.60 | Not applicable | 3146.40 | S8 p. 2, lines 9–10; employer §6.1 |
| 2021 | 3137.40 | 290.50 | Not applicable | 3427.90 | S8 p. 2, lines 9–10; employer §4.1 |
| 2022 | 3315.60 | 460.50 | Not applicable | 3776.10 | S8 p. 2, lines 9–10; employer §4.1 |
| 2023 | 3407.40 | 631.00 | Not applicable | 4038.40 | S8 p. 2, lines 9–10; employer §4.1 |
| 2024 | 3510.00 | 650.00 | 188.00 | 4348.00 | S8 p. 3, lines 11–15; employer §4.1 gives 4160 plus 188 |

The 2024 total is addition of the two printed maxima, not an estimated input. All six maxima also
follow directly from the published component rates and earnings bands.

## Annual settlement, withholding and rule changes

For 2019–2023, use all twelve months' actual pensionable wages in the supported adult scenario.
No amount is removed because of age 65, 70, 72, retirement-pension receipt or a purported QPP stop
election. S8 Part 1 starts from twelve months and adjusts only for entry age, disability and death;
there is no retirement-age or pension-recipient election adjustment. S8 Part 2 applies the full
annual exemption and ceiling and separates base credit (line 30800) from enhanced deduction
(line 22215), referring excess withholding to Quebec line 452. The published 2019–2023 Work Chart
248 supplies the Quebec enhanced deduction; see the
[#237 deduction discussion](../237-history/QC.md#deductions-credits-and-printed-conversion-coefficients).
Those worksheets' rounded conversion factors are not new retirement parameters.

For 2024, remove wages paid during an effective employee stop, but retain the **full annual**
exemption, YMPE and YAMPE. [Schedule U](../2024/sources/237-qc-schedule-u.txt), p. 2, Part B
lines 12–23, and p. 6, instructions for lines 13 and 19, specify those annual amounts. Table 1,
p. 7, includes business elections but no employee-election proration. S8 Part 1, p. 2, likewise
does not prorate for an employee election or for turning 72. S8 Part 2, pp. 3–4, separates required
base, first/second additional amounts and excess actual deductions. The annual net payroll burden
therefore excludes the refunded excess once, while preserving required base for the federal credit
and required enhanced contributions for the federal/Quebec deductions.

Withholding uses each contributing pay period's wages less its pay-period exemption, capped at the
full annual maximum. All six employer-guide exemption sections show monthly exemption **291.66**
for twelve regular pays. The current engine estimates withholding using unrounded `3500 / 12`
and does not reproduce payroll-slip cent rounding; this inherited approximation is not an estimate
of the annual 3500 input. Keep withholding estimates distinct from annual settled liability.

| Year | Difference from 2025 | Data or new program? |
| --- | --- | --- |
| 2019 | Compulsory at all adult ages; no stop/restart election; first enhancement starts at 0.15%; no second band | New historical employee program for eligibility/age; existing QPP rates/ceilings encode the amounts. |
| 2020 | Same compulsory/no-upper-age shape; first enhancement 0.30%; no second band | Same historical program as 2019; annual amounts are data. |
| 2021 | Same compulsory/no-upper-age shape; first enhancement 0.50%; no second band | Same historical program; annual amounts are data. |
| 2022 | Same compulsory/no-upper-age shape; first enhancement 0.75%; no second band | Same historical program; annual amounts are data. |
| 2023 | Same compulsory/no-upper-age shape; first enhancement reaches 1%; no second band; 2023 wages cannot be stopped by election | Same historical program; annual amounts are data. Review December delivery affecting 2024 separately below. |
| 2024 | Election and year-turning-73 cessation now exist; second band begins at 4%; lower annual ceilings than 2025 | Existing 2025 program and annual data for the #146 contract. R-9 §9 confirms its monthly age boundary; the separate pension-entitlement follow-up is outside that contract. |

The historical program must explicitly have **no upper age** and no operative retirement election.
Setting only `electionsFromYear: 2024` still leaves the current program's mandatory-stop-at-72
calculation active and is incorrect. Neither `Infinity` nor an invented large integer is a valid
`mandatoryStopAge` in the present schema. Use a new program id and appropriate schema/dispatch;
do not branch on a year inside the existing formula. An attempted stop covering pre-2024 wages
should have no effect and report the existing `ineligible-stop` status. Test that behavior and
unlimited ages independently of whether an input election date lies in an earlier or later year.
Also distinguish an invalid pre-introduction stop from a valid future-dated election: a 2025
delivery cannot remove 2023 wages, but that absence of historical effect does not make the 2025
election legally invalid. Review the historical program's status against #146's rule that status
describes election validity, not whether it has taken effect; preserve the original calendar dates.

The 2024 guide also introduces contributions for some workers 60+ receiving both disability and
retirement pensions (§4.5.2, p. 50). Disability is excluded by #146, so this back-fill must not claim
to support that changed claimant path. It does not call for another program within this contract.

## 2024 YAML fragment and 2025 continuity

This is ready to paste **for the existing #146 contract**, retaining its current-pension-receipt
condition. Merge it into `payroll`; it is a subtree fragment, not a complete federal
file. The schema also requires the CPP sibling under `employeeRetirement`, which the separate CPP
research must supply. `qpp` repeats the already correct 2024 values. No `estimated: true` is needed
for any of these published values or the published annual settlement.

```yaml
payroll:
  employeeRetirement:
    qpp:
      program: qpp-employee-retirement
      params:
        contributionStartAge: 18
        electionFromAge: 65
        mandatoryStopAge: 72
        electionEffectiveMonthOffset: 1
        restartAfterCalendarYears: 1
        electionsFromYear: 2024
  qpp: {exempt: 3500, ympe: 68500, yampe: 73200, base: 0.054, enh1: 0.01, enh2: 0.04}
```

There is no complete correct 2019–2023 retirement block in 2025's exact current schema. The earlier
tables fully specify their historical behavior and amounts; supplying a syntactically valid finite
age would conceal the rule change rather than provide a usable hand-off.

2024 and 2025 [CRA Schedule 8](../2025/sources/qc-federal-s8-2025.txt), pp. 2–4, and
[2025 Schedule U](../2025/sources/qc-schedule-u-2025.txt), Part B/Table 1, confirm continuity:

| Input or result | 2024 | 2025 installed data / published form | Finding |
| --- | --- | --- | --- |
| Retirement program and six params | Fragment above | Identical | No annual change within #146's restricted contract |
| Annual exemption | 3500 | 3500 | Unchanged |
| YMPE | 68500 | 71300 | Annual data change |
| YAMPE | 73200 | 81200 | Annual data change; 107% in 2024 becomes 114% in 2025, rounded as published |
| Employee base / first / second rates | 5.4% / 1% / 4% | 5.4% / 1% / 4% | Unchanged |
| Base maximum | 3510.00 | 3661.20 | S8 Part 2 line 11 in both years |
| First additional maximum | 650.00 | 678.00 | S8 Part 2 line 12 in both years |
| Second additional maximum | 188.00 | 396.00 | 2024 S8 line 15; 2025 S8 line 22 |
| Annual employee maximum, calculated sum | 4348.00 | 4735.20 | Sum of the three published maxima |
| Annual thresholds after employee stop | Full, not monthly prorated | Full, not monthly prorated | Both S8 Part 1 and Schedule U Part B/Table 1 |

Independent examples for the implementing tests, calculated from publications rather than YAML or
engine output:

- In any 2019–2023 year, an otherwise covered employee aged 65, 70, 72 or 73 with wages above YMPE
  owes the full published annual maximum in the table. Pension receipt and a claimed stop do not
  change it. Age 73 is necessary to catch an erroneous finite upper age, beyond the issue's named
  age-65/70/72 boundaries.
- In 2024, wages of 100000 evenly paid with a valid June delivery produce 50000 contributory wages.
  Required base is `(50000 - 3500) × 5.4% = 2511`, first additional is `46500 × 1% = 465`, and
  second additional is zero. The annual total is **2976**, using full exemption and ceilings.
- With 160000 evenly paid and the same delivery, contributory wages are 80000. Required base is
  `65000 × 5.4% = 3510`, first additional is `65000 × 1% = 650`, and second additional is
  `4700 × 4% = 188`: **4348**, the full maximum despite only six contributing months.
- Without an election, a 2024 employee turning 72 contributes for the entire year; one turning 73
  has no contributing months even with a December birthday. A valid December 2024 stop delivery
  takes effect in January 2025 and removes no 2024 wages. Pension receipt alone removes no wages.

## Deemed age, pension-entitlement follow-up and open questions

[R-9 section 9](../2024/sources/239-qc-deemed-age.txt), p. 9, deems a specified age to be reached
on the first day of the month following the actual birthday month; that day is also the deemed
birthday. Read [enacted section 50.0.2(a)](../2024/sources/239-qc-election-law.txt), p. 131,
and its third paragraph, p. 132, together with this rule. The government's
[explanatory notes](../2024/sources/239-qc-election-explanatory-notes.txt), printed pp. 278–279,
expressly require that reading and illustrate December and January birthdays. They show December
delivery with January effect, and January delivery with February effect, respectively.

For a June 2024 birthday, age 65 is therefore deemed reached July 1. June delivery can produce
July 1 effect; May delivery cannot produce June 1 effect on the basis of that birthday. The earlier
May/June example in this note omitted section 9 and was incorrect. The existing 2024–2025 program's
monthly age boundary and one-month offset are correct for this example. Neither those values nor
the program id needs changing for age timing. The administrative day-after-birthday instructions
and #146's day-level attestation remain distinct from this monthly calculation.

**Separate follow-up outside #146:** enacted section 50.0.2(b), p. 131, also allows a retirement
pension to become payable in the month following submission. Section 9 does not remove this
pension-entitlement allowance. Retraite Québec's guidance, RR-50 and #146's expressly restricted
contract instead require current receipt. This is a statutory-coverage gap to assess separately,
not a defect in the 2019–2024 research or a reason to alter its ready-to-paste parameters.

The reviewer's independent 2025 example uses an employee already aged 66, 60000 evenly paid wages,
pension payable from June and May delivery. A statutory June stop leaves 25000 contributory wages:
`(25000 - 3500) × 6.4% = 1376`. The existing current-receipt contract reports `ineligible-stop`
and annual QPP of `(60000 - 3500) × 6.4% = 3616`. Age is not the issue in this example. A follow-up
should assess pension-payable versus receipt timing and how to describe excluded statutory cases;
the contract's status must not be presented as a universal legal conclusion. This research pass
retains #146's contract and makes no engine or schema change.

The statute's January 1, 2024 floor governs the **effective date**, while the existing
`electionsFromYear` tests the **delivery year**. The source text therefore raises December 2023
delivery with January 2024 effect. The obtained official material does not explicitly resolve
administrative acceptance of that transitional delivery. Do not silently infer that the two gates
are equivalent, or categorically assert that an employee revocation could never occur in 2024
without settling that boundary. A 2023 wage stop remains impossible in either interpretation.
Requests for RR-50-V editions 2023-10, 2023-12 and 2024-01 returned HTTP 410; the contemporary
2024 employer guide supplies the rules, but those original form editions were not obtained.

No contribution input requires `estimated: true`; none was taken from a secondary source. All
requested annual values were sourced. Remaining questions are the documented program representation
for 2019–2023 and transitional employee elections, with the pension-entitlement allowance recorded
as a separate follow-up outside #146. There is no unresolved one-month age error or missing annual value.
This note is ready for independent review and does not itself assert approval or authorize golden
changes. No implementation, baseline capture or reference-test change belongs in this research PR.
