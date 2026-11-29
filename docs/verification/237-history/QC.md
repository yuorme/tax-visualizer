# #237 research: Quebec self-employed QPP and QPIP, 2019–2024

Research only; no data, engine, tests or goldens changed. Class: Data. Collector: Codex Sol
(`gpt-6.1-sol`), effort `xhigh`, as dispatched. This covers ordinary nonnegative net business profit
earned wholly in Quebec, under the [#14 input contract](../14-self-employment.md#person-input-contract).
It does not expand that contract to losses, disability, death, exempt income, family-type resources,
interprovincial transfers, optional contributions on other earnings or separate business stop elections.

**Implementation finding:** 2024 fits the 2025 program for the supported contract. The 2019–2023
contribution bands and QPIP formulas are expressible as data, but their QPP age rule is not expressible
in the current schema: there was no upper-age cessation and no retirement-pension stop election.
Do not copy `qppStopAge: 72` into those years or invent a large substitute age. A historical program
variant is needed unless the program/schema contract is explicitly redesigned to represent no age limit.

All annual values below apply January 1 through December 31 of the named calendar year. They are
contribution/tax years, not July–June benefit years. The annual forms show no mid-year change to these
rates or ceilings. QPP enhancement starts January 2019; the second band and retirement changes start
January 1, 2024. The [2019 federal Schedule 8](../2019/sources/237-qc-federal-s8.txt), p. 1, and
[2024 TP-1 guide](../2024/sources/237-qc-tp1-guide.txt), p. 5, state those commencement dates.

## Source files and reading map

All sources are official Revenu Québec or CRA publications. Each cached file records its original URL,
retrieval date and original-file SHA-256; the source indexes contain the same information. Page numbers
below are PDF pages, counted from the first sheet; the selected TP-1 pages also carry those printed numbers.
The caches were checked before downloading: existing guide extracts covered other pages, so this pass
adds the pages needed here under the required `237-qc-` names.

The pre-2024 equivalent of Schedule U is **Work Chart 445** in TP-1.D.GR-V, with Work Chart 248 for
employee-only deductions. Requests for TP-1.D.U-V for 2019–2023 returned HTTP 410; the contemporary
guides expressly direct taxpayers to Work Chart 445. Those years are fully sourced through that chart,
not through an assumed continuation of a missing Schedule U.

| Year | Provincial QPP form, contribution and deduction | QPIP form | Federal QPIP form | Federal QPP form | TP-1 guide pages: line 97; line 248; line 350; line 439; line 445 |
| --- | --- | --- | --- | --- | --- |
| 2019 | [Work Chart 445](../2019/sources/237-qc-work-charts.txt), p. 5, lines 1–50 | [Schedule R](../2019/sources/237-qc-schedule-r.txt), p. 1 | [Schedule 10](../2019/sources/237-qc-schedule-10.txt), p. 1, Part A | [Schedule 8](../2019/sources/237-qc-federal-s8.txt), pp. 1–5 | [Guide](../2019/sources/237-qc-tp1-guide.txt): 27; 46–47; 57; 76; 78 |
| 2020 | [Work Chart 445](../2020/sources/237-qc-work-charts.txt), p. 4, lines 1–50 | [Schedule R](../2020/sources/237-qc-schedule-r.txt), p. 1 | [Schedule 10](../2020/sources/237-qc-schedule-10.txt), p. 1, Part A | [Schedule 8](../2020/sources/237-qc-federal-s8.txt), pp. 1–5 | [Guide](../2020/sources/237-qc-tp1-guide.txt): 28; 46–47; 55; 73; 75 |
| 2021 | [Work Chart 445](../2021/sources/237-qc-work-charts.txt), p. 4, lines 1–50 | [Schedule R](../2021/sources/237-qc-schedule-r.txt), p. 1 | [Schedule 10](../2021/sources/237-qc-schedule-10.txt), p. 1, Part A | [Schedule 8](../2021/sources/237-qc-federal-s8.txt), pp. 1–5 | [Guide](../2021/sources/237-qc-tp1-guide.txt): 28; 46–47; 55; 73; 75 |
| 2022 | [Work Chart 445](../2022/sources/237-qc-work-charts.txt), p. 4, lines 1–50 | [Schedule R](../2022/sources/237-qc-schedule-r.txt), p. 1 | [Schedule 10](../2022/sources/237-qc-schedule-10.txt), p. 1, Part A | [Schedule 8](../2022/sources/237-qc-federal-s8.txt), pp. 1–5 | [Guide](../2022/sources/237-qc-tp1-guide.txt): 19; 36–37; 45; 59; 61 |
| 2023 | [Work Chart 445](../2023/sources/237-qc-work-charts.txt), p. 4, lines 1–50 | [Schedule R](../2023/sources/237-qc-schedule-r.txt), p. 1 | [Schedule 10](../2023/sources/237-qc-schedule-10.txt), p. 1, Part A | [Schedule 8](../2023/sources/237-qc-federal-s8.txt), pp. 1–5 | [Guide](../2023/sources/237-qc-tp1-guide.txt): 19; 37–38; 46; 59; 61–62 |
| 2024 | [Schedule U](../2024/sources/237-qc-schedule-u.txt), pp. 3–5, Part C; pp. 6–8, instructions | [Schedule R](../2024/sources/237-qc-schedule-r.txt), p. 1 | [Schedule 10](../2024/sources/237-qc-schedule-10.txt), p. 1, Part A | [Schedule 8](../2024/sources/237-qc-federal-s8.txt), pp. 1–10 | [Guide](../2024/sources/237-qc-tp1-guide.txt): 19; 35; 45; 58; 60; also p. 5, new rules |

## Parameters read by the 2025 implementation

The inspected files are `data/years/2019/federal.yaml` through `data/years/2025/federal.yaml`,
`src/engine/self-employment.ts`, `src/engine/payroll.ts`, `src/engine/personal.ts` and the payroll schema.
The engine uses per-share pension rates and doubles them for business income. It shares the exemption
and annual ceilings with wages, deducts the employer-equivalent base plus both enhancement shares,
and retains only the employee-equivalent base for the federal contribution credit.

`payroll.qpp` and `payroll.qpip` already exist in every historical YAML, with the values shown below.
**Every `payroll.selfEmployment` field is new in 2019–2024**, including its nested `qpip` fields.
The existing payroll values require no numerical correction from this research.

### QPP annual amounts and per-share rates

Each row's federal Schedule 8, Part 1 table (p. 1 in 2019–2023; p. 2 in 2024), publishes the exemption
and maximum pensionable earnings. Part 2, lines 9–10 in 2019–2023 (p. 2), publishes base and first
enhancement rates; 2024 Part 2, lines 11–12 and 15 (p. 3), publishes all three rates. Work Chart 445,
lines 16–19, independently prints the annual ceiling and combined self-employed rate; Schedule U
lines 44, 48, 53 and 93 does so for 2024.

| Effective year | `qpp.exempt` | `qpp.ympe` | `qpp.base` | `qpp.enh1` | `qpp.yampe` | `qpp.enh2` | Published combined business rate and maximum | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2019 | 3,500 | 57,400 | 0.054 | 0.0015 | No second band | 0 | 11.10%; 5,982.90 | [S8](../2019/sources/237-qc-federal-s8.txt), pp. 1–3; [445](../2019/sources/237-qc-work-charts.txt), p. 5 |
| 2020 | 3,500 | 58,700 | 0.054 | 0.003 | No second band | 0 | 11.40%; 6,292.80 | [S8](../2020/sources/237-qc-federal-s8.txt), pp. 1–3; [445](../2020/sources/237-qc-work-charts.txt), p. 4 |
| 2021 | 3,500 | 61,600 | 0.054 | 0.005 | No second band | 0 | 11.80%; 6,855.80 | [S8](../2021/sources/237-qc-federal-s8.txt), pp. 1–3; [445](../2021/sources/237-qc-work-charts.txt), p. 4 |
| 2022 | 3,500 | 64,900 | 0.054 | 0.0075 | No second band | 0 | 12.30%; 7,552.20 | [S8](../2022/sources/237-qc-federal-s8.txt), pp. 1–3; [445](../2022/sources/237-qc-work-charts.txt), p. 4 |
| 2023 | 3,500 | 66,600 | 0.054 | 0.01 | No second band | 0 | 12.80%; 8,076.80 | [S8](../2023/sources/237-qc-federal-s8.txt), pp. 1–3; [445](../2023/sources/237-qc-work-charts.txt), p. 4 |
| 2024 | 3,500 | 68,500 | 0.054 | 0.01 | 73,200 | 0.04 | 12.80% first band; 8% second; total 8,696 | [S8](../2024/sources/237-qc-federal-s8.txt), pp. 2–3, 6; [U](../2024/sources/237-qc-schedule-u.txt), pp. 3–5, 8 |

For 2019–2023 the existing `yampe: ympe` is an inert schema placeholder, not an official additional
maximum or an estimate of one. The published forms have one earnings band; `enh2: 0` disables the
second band. Retain those existing placeholders when back-filling, and do not describe them as YAMPEs
that existed in law. The second contribution starts in 2024, as stated on p. 1 of 2024 Schedule 8.

### QPIP annual values

Every Schedule R, p. 1, has the same precise figure locations: the opening paragraph gives the combined
2,000 minimum; line 13 the shared ceiling; lines 14–22 subtract wages before limiting business earnings;
line 24 gives the self-employed rate; line 26 gives the deduction percentage; line 37 gives the employee
rate. Schedule 10, p. 1, Part A, independently prints the same ceiling, self-employed rate and deduction
percentage, and assigns the balance to federal line 31215. All values in this table are published.

| Effective year | Existing `payroll.qpip.maxInsurable` | Existing `payroll.qpip.rate` | New `selfEmployment.params.qpip.rate` | New `minimumIncome` | New `deductionShare` | Maximum business premium | Sources, p. 1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2019 | 76,500 | 0.00526 | 0.00934 | 2,000 | 0.43683 | 714.51 | [R](../2019/sources/237-qc-schedule-r.txt); [10](../2019/sources/237-qc-schedule-10.txt) |
| 2020 | 78,500 | 0.00494 | 0.00878 | 2,000 | 0.43736 | 689.23 | [R](../2020/sources/237-qc-schedule-r.txt); [10](../2020/sources/237-qc-schedule-10.txt) |
| 2021 | 83,500 | 0.00494 | 0.00878 | 2,000 | 0.43736 | 733.13 | [R](../2021/sources/237-qc-schedule-r.txt); [10](../2021/sources/237-qc-schedule-10.txt) |
| 2022 | 88,000 | 0.00494 | 0.00878 | 2,000 | 0.43736 | 772.64 | [R](../2022/sources/237-qc-schedule-r.txt); [10](../2022/sources/237-qc-schedule-10.txt) |
| 2023 | 91,000 | 0.00494 | 0.00878 | 2,000 | 0.43736 | 798.98 | [R](../2023/sources/237-qc-schedule-r.txt); [10](../2023/sources/237-qc-schedule-10.txt) |
| 2024 | 94,000 | 0.00494 | 0.00878 | 2,000 | 0.43736 | 825.32 | [R](../2024/sources/237-qc-schedule-r.txt); [10](../2024/sources/237-qc-schedule-10.txt) |

The 2,000 test concerns total employment plus business income, not profit alone. At exactly 2,000,
the business premium applies to the entire eligible profit, without a 2,000 exemption. Wages consume
the shared ceiling first. This is the same shape in every year. The guide's line 97 instructions
(pages in the reading map) also refund employee QPIP when combined income is below 2,000. Preserve
the #14 contract's distinction between omitted/zero profit and a positive-profit settlement.

### Common self-employment fields and retirement

| Key | 2019–2023 value | 2024 value | Official figure location and implementation consequence |
| --- | --- | --- | --- |
| `program` | Historical variant needed for unlimited QPP contribution age | `self-employment-payroll` | Program names are repository dispatch identifiers, not figures in an official source. |
| `params.contributionShares` | 2 | 2 | Every Work Chart 445, lines 19–21, doubles the employee contribution in the shared-cap settlement; S8 Part 3 prints 11.1/11.4/11.8/12.3/12.8%. 2024 S8 p. 6 prints 10.8% base, 2% first enhancement and 8% second enhancement; U p. 4, lines 97–98, explicitly multiplies by 2. |
| `params.baseCreditShare` | 0.5 | 0.5 | Each 2019–2023 S8 p. 3, Part 3 line 10: 50% of base to federal line 31000, remaining half plus enhanced amount to line 22200. 2024 S8 p. 6, Part 3 lines 13–15, does the same. |
| `params.contributionStartAge` | 18 | 18 | Each S8 Part 1 starts contribution months after the 18th birthday month; U 2024 pp. 6–7, instructions and Table 1, confirms age 18. The current contract rejects the entire entry year rather than implementing partial-year age-18 profit. |
| `params.qppStopAge` | No upper age limit; cannot encode in current positive-integer field | 72, inclusive of entire birthday year | S8 2019–2023 p. 1, Part 1, has only age-18/disability/death adjustments. TP-1 2024 p. 5 identifies cessation from January 1 of the year turning 73 as new; S8 2024 p. 2 condition (c) and U p. 6 agree. |
| `params.cppStopAge` | Not read on the Quebec branch | Not read on the Quebec branch; 2025 block has 70 | This is a CPP input, outside this Quebec research. The 2024 paste block retains 70 from 2025 so its structure is exact; do not treat this note as the evidence for CPP back-fill. |
| `params.qpip.{rate,minimumIncome,deductionShare}` | Annual QPIP table above | Annual QPIP table above | Each year's Schedule R p. 1, opening paragraph and lines 24–26; federal Schedule 10 p. 1, Part A. |

Retirement-pension receipt alone does **not** stop QPP contributions. Before 2024 there is no 65+
stop election; normal business contributions continue past age 72. From January 1, 2024, a person
65 or over but under 73 receiving a QPP **or CPP** retirement pension can elect to stop. The 2024
TP-1 guide, p. 5, and Schedule U, pp. 2 and 6–7, specify the claimant conditions. They also change
the disability-pension treatment for some people 60 or over; disability remains outside the #14 input
contract and must not be advertised as supported by this back-fill.

The business election is made in Schedule U Part A.2 and applies from the **first day of the elected
month**. It cannot precede January 1, 2024. The schedule requires a separate RR-50 for wages;
RR-50 alone does not stop business contributions. A business election cannot be revoked until the
following year; a later revocation applies from its elected month. Table 1 keeps annual exemption
and ceilings at 12 months for elections/revocations while prorating business profit. These are also
the 2025 rules, verified in [2025 U](../2025/sources/qc-schedule-u-2025.txt), pp. 8–10. A revocation
of a previous year's QPP election cannot actually arise in 2024 because the election began that year,
even though the 2024 form contains a revocation field. Separate business elections remain deferred;
the implementing coder must retain that limitation rather than reuse employee delivery dates.

## Deductions, credits and printed conversion coefficients

For ordinary full-year required contributions, the pre-2024 and later forms have these economic components:

```text
B = min(max(wages + profit, 0), YMPE) - exemption, floored at zero,
    less earnings already covered by the required employee first-band contribution
S = unused part of the second earnings band after wages (zero before 2024)
business base QPP = B × base × 2
business enhanced QPP = (B × enh1 + S × enh2) × 2
federal business QPP credit base = business base QPP × 0.5
federal and Quebec business QPP deduction = business base QPP × 0.5 + business enhanced QPP
business QPIP = eligible business earnings × self-employed QPIP rate
federal and Quebec QPIP deduction = business QPIP × deductionShare
federal business QPIP credit base = business QPIP - QPIP deduction
```

For mixed income below the QPP exemption, the unused part of the exemption reduces the profit base;
do not charge two independent exemptions or apply two independent maxima. S8 Part 4 in every year,
Work Chart 445 lines 4–21 and U Part C supply the shared settlement. The equations describe the
supported required-contribution case, not underwithholding, multiple-plan transfers or optional earnings.

The published deduction worksheets use rounded conversion constants rather than recomputing ratios.
Record them for independent form checks; they are **not extra parameters read by the 2025 engine**.
The per-share rates above are independently printed, so using them does not require an estimated rate.

| Year | Work Chart 445 multiplier converting employee contribution to covered earnings, line 5 | Quebec employer-base deduction multiplier, line 37 | Quebec enhancement multiplier, lines 41 and 43 | Federal S8 base fraction, Part 3 line 8 | Sources |
| --- | --- | --- | --- | --- | --- |
| 2019 | 18.018018 | 0.486486 | 0.027027 | 97.2973% | [445 p. 5](../2019/sources/237-qc-work-charts.txt); [S8 p. 3](../2019/sources/237-qc-federal-s8.txt) |
| 2020 | 17.543860 | 0.473684 | 0.052632 | 94.7368% | [445 p. 4](../2020/sources/237-qc-work-charts.txt); [S8 p. 3](../2020/sources/237-qc-federal-s8.txt) |
| 2021 | 16.949153 | 0.457627 | 0.084746 | 91.5254% | [445 p. 4](../2021/sources/237-qc-work-charts.txt); [S8 p. 3](../2021/sources/237-qc-federal-s8.txt) |
| 2022 | 16.260163 | 0.439024 | 0.121951 | 87.8049% | [445 p. 4](../2022/sources/237-qc-work-charts.txt); [S8 p. 3](../2022/sources/237-qc-federal-s8.txt) |
| 2023 | 15.6250 | 0.421875 | 0.156250 | 84.375% | [445 p. 4](../2023/sources/237-qc-work-charts.txt); [S8 p. 3](../2023/sources/237-qc-federal-s8.txt) |
| 2024 | U line 38 divides by 6.4% | U line 101: 0.421875 | U lines 103/105: 0.156250 | S8 calculates 10.8%, 2%, 8% directly | [U pp. 3, 5](../2024/sources/237-qc-schedule-u.txt); [S8 p. 6](../2024/sources/237-qc-federal-s8.txt) |

Federal line 22200 is the business QPP deduction; line 22215 is the employee enhancement deduction.
Business QPP's remaining base share goes to federal line 31000, with employee base on line 30800.
QPIP's deduction goes to federal line 22300 and Quebec line 248; its remaining business premium
goes to federal line 31215. S8 Part 3/4 and Schedule 10 Part A print those return-line instructions
for every year. Quebec line 248 includes the business QPP deduction and any employee enhancement
deduction; see each year's guide, line 248, and Work Chart 445 line 50 / U line 124.

There is no separate Quebec credit proportional to the actual base QPP or remaining QPIP contribution.
The guide's line 350 says the basic personal amount already takes these contributions/premiums into
account. That is true in all six guides (pages in the reading map). Do not add a second provincial
contribution credit when activating the new business deduction. Federal credit bases use the existing
first-bracket rate, 15% throughout 2019–2024; 2025 instead uses 14.5%. These existing rates are not new
self-employment parameters; the annual cached CRA payroll formulas corroborate the 15% credit factor:
[2019](../2019/sources/federal-t4127.txt), [2020](../2020/sources/federal-t4127.txt),
[2021](../2021/sources/federal-t4127.txt), [2022](../2022/sources/federal-t4127.txt),
[2023](../2023/sources/federal-t4127.txt), and
[2024](../2024/sources/rule-t4127-2024.txt), basic federal tax/K2Q sections.

## YAML hand-off

These are payroll **subtree fragments**: merge keys into each existing `payroll`, without replacing
CPP, EI or other siblings. The first five fragments reproduce the already installed QPP/QPIP values.
Their new self-employment parameters are completely specified in the tables, but a complete valid
2019–2023 `selfEmployment` block in the **current** 2025 schema is impossible because no finite
`qppStopAge` is correct. That is a program/schema implementation requirement, not missing research.

2019:

```yaml
payroll:
  qpp: {exempt: 3500, ympe: 57400, yampe: 57400, base: 0.054, enh1: 0.0015, enh2: 0}
  qpip: {maxInsurable: 76500, rate: 0.00526}
```

2020:

```yaml
payroll:
  qpp: {exempt: 3500, ympe: 58700, yampe: 58700, base: 0.054, enh1: 0.003, enh2: 0}
  qpip: {maxInsurable: 78500, rate: 0.00494}
```

2021:

```yaml
payroll:
  qpp: {exempt: 3500, ympe: 61600, yampe: 61600, base: 0.054, enh1: 0.005, enh2: 0}
  qpip: {maxInsurable: 83500, rate: 0.00494}
```

2022:

```yaml
payroll:
  qpp: {exempt: 3500, ympe: 64900, yampe: 64900, base: 0.054, enh1: 0.0075, enh2: 0}
  qpip: {maxInsurable: 88000, rate: 0.00494}
```

2023:

```yaml
payroll:
  qpp: {exempt: 3500, ympe: 66600, yampe: 66600, base: 0.054, enh1: 0.01, enh2: 0}
  qpip: {maxInsurable: 91000, rate: 0.00494}
```

2024: ready to paste in 2025's exact structure for the Quebec contract. Only `selfEmployment` is new;
`qpp` and `qpip` below repeat existing data for a complete comparison. The CPP field retained here
still needs the separate CPP research if this block is used to activate all provinces at once.

```yaml
payroll:
  selfEmployment:
    program: self-employment-payroll
    params:
      contributionShares: 2
      baseCreditShare: 0.5
      contributionStartAge: 18
      cppStopAge: 70
      qppStopAge: 72
      qpip: {rate: 0.00878, minimumIncome: 2000, deductionShare: 0.43736}
  qpp: {exempt: 3500, ympe: 68500, yampe: 73200, base: 0.054, enh1: 0.01, enh2: 0.04}
  qpip: {maxInsurable: 94000, rate: 0.00494}
```

### Rule-shape decisions by year

| Year | Difference from 2025 | Data or new program? |
| --- | --- | --- |
| 2019 | Enhancement is 0.15% per share; no second band; QPIP is 0.934% with 43.683% deductible; no age cap or stop election. | Rates, ceiling and absent second band are data. Unlimited QPP age needs a historical program variant/current-schema redesign. |
| 2020 | Enhancement 0.30%; QPIP becomes 0.878% with 43.736% deductible; no second band, age cap or stop election. | Rate changes are data; same historical age variant as 2019. |
| 2021 | Enhancement 0.50%; higher ceilings; no second band, age cap or stop election. | Rates/ceilings are data; same historical age variant. |
| 2022 | Enhancement 0.75%; higher ceilings; no second band, age cap or stop election. | Rates/ceilings are data; same historical age variant. |
| 2023 | Enhancement reaches 1%; higher ceilings; still no second band, age cap or stop election. | Rate/ceilings are data; same historical age variant. |
| 2024 | Second band begins at 68,500–73,200 at 4% per share; 73-year cessation and 65+ stop election begin; lower ceilings than 2025. | Same supported rule shape as 2025: data only. Separate business elections remain deferred in both years. |

If using a new historical identifier, a name such as `self-employment-payroll-qpp-no-age-ceiling`
should dispatch to the shared contribution arithmetic with no QPP age test. Do not branch on `fed.year`.
The identifier is a proposal for the implementing coder, not a claim that it is already accepted by Zod.
No new identifier is needed merely for the enhancement phase-in or the zero second band.

## Continuity and independent arithmetic checks

The [2025 U](../2025/sources/qc-schedule-u-2025.txt), Part C and instructions, and
[2025 R](../2025/sources/qc-schedule-r-2025.txt), p. 1, match the installed 2025 data:

| Parameter | 2024 | Installed 2025 | Finding |
| --- | --- | --- | --- |
| QPP exemption | 3,500 | 3,500 | Unchanged |
| QPP YMPE / YAMPE | 68,500 / 73,200 | 71,300 / 81,200 | Annual ceilings change; second-band width grows from 4,700 to 9,900 |
| QPP base / enhancement 1 / enhancement 2 per share | 5.4% / 1% / 4% | 5.4% / 1% / 4% | Unchanged; business pays both shares |
| QPP maximum business contribution | 8,696 | 9,470.40 | First band 8,320 → 8,678.40; second band 376 → 792 |
| Mandatory QPP cessation / election age floor | Year turning 73 / 65 | Year turning 73 / 65 | Same rule; independent business-election input still absent |
| QPIP ceiling | 94,000 | 98,000 | Annual change |
| Employee / business QPIP rates | 0.494% / 0.878% | 0.494% / 0.878% | Unchanged |
| QPIP minimum / deduction share | 2,000 / 43.736% | 2,000 / 43.736% | Unchanged |
| Maximum business QPIP | 825.32 | 860.44 | Matches both years' Schedule R line 24 |

For a full-year contributor with 75,000 profit and no wages in 2024, independent arithmetic from
the published rates gives first-band QPP `(68500 - 3500) × 12.8% = 8320`, second-band QPP
`(73200 - 68500) × 8% = 376`, total `8696`. The federal credit base is `3510`, and the federal
and Quebec QPP deduction is `3510 + 1300 + 376 = 5186`. QPIP is `75000 × 0.878% = 658.50`;
its deduction is `658.50 × 43.736% = 288.00156`, and its federal credit base is `370.49844`.
These are calculations from publications, not engine outputs or replacement golden expectations.

At 1,999 profit with no wages, QPIP is zero in every year. At 2,000 it is 18.68 in 2019 and 17.56
in 2020–2024. For a 2024 mixed earner with 60,000 wages and 15,000 profit, the remaining first-band
business base is 8,500 and second-band base is 4,700: business QPP is `1088 + 376 = 1464`,
with business credit base `459` and deduction `459 + 170 + 376 = 1005`. QPIP on the 15,000
profit is 131.70, with deduction 57.600312. An employee already at either annual ceiling leaves
only the unused band, if any, for business income; at the QPIP ceiling business QPIP is zero.

The pre-2024 worksheets' rounded multipliers can differ from direct rate arithmetic below a cent.
For example, 2019 maximum QPP is 5,982.90. The Work Chart 445 deduction is
`5982.90 × (0.486486 + 0.027027) = 3072.2969277`, while direct component rates give 3,072.30
and federal S8's 97.2973% split gives 3,072.29991915. All round to 3,072.30 here. Independent
tests should state which published calculation they reproduce; do not silently widen a locked
tolerance to erase a form/engine discrepancy. Literal form-coefficient replication would require
additional data fields beyond the current program, separately from the mandatory age-rule change.

## Estimates, gaps and implementation questions

No estimated contribution rates, ceilings, minimums or deduction shares are required. In particular,
43.683% and 43.736% are printed in the annual forms, not inferred by dividing rate differences.
The pre-2024 inactive `yampe` placeholders are existing model conventions, explicitly identified above.
All requested Quebec tax parameters were sourced; no secondary source was needed. Pre-2024 Schedule U
URLs were unavailable, but their applicable Work Chart 445 and TP-1 guides were obtained and cached.

The implementation must choose the historical program/schema representation of no upper QPP age,
and document whether independent checks use printed worksheet coefficients or direct statutory rates.
It must also preserve the existing business-election and exceptional-claimant exclusions. These are
implementation decisions, not unresolved tax values. This note is ready for an independent reviewer;
it does not itself claim that review or authorize golden changes.
