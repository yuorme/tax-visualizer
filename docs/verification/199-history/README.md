# #199: historical OAS, recovery and CPP/QPP retirement receipts

Class: **Normal**. Coder: **Codex Sol (`gpt-6.1-sol`), effort `xhigh`**, as dispatched.
Coverage: **2019–2024, all thirteen jurisdictions**, extending #18's 2025–2026 coverage.
The [issue's scope decision](https://github.com/yuorme/tax-visualizer/issues/199#issuecomment-7249220587)
selects separate one-time-payment programs. #199 implements the OAS payments; #203 owns GIS/Allowance.

## Sources and contract

[FED.md](FED.md) transcribes all 24 quarterly monthly pairs and the six resident recovery thresholds, with
official source locations, cached extracts and hashes. Each federal YAML retains its existing sources and adds
the relevant quarterly tables, payment publications and OAS Act timing/eligibility references. Existing resident
worksheets, T1 and income guides already cited in the files supply the tax-year recovery and receipt treatment.
There are no estimated OAS parameters. Equal age columns before July 2022 are the published ordinary amounts.

The existing contract remains explicit full-resident OAS opt-in, commencement after the 65th birthday,
month precision, no deferral, partial pensions, arrears, death or overpayment adjustments. CPP/QPP is entered
annual gross retirement income, with no age requirement or entitlement calculation. No amount is inferred
from Other income. Remove matching pensions and grants from that field when using the explicit pension inputs.

## Program paths and accounting

| Program | Eligibility and result | Golden coverage |
| --- | --- | --- |
| `oas-current-year-recovery` | Quarter and month-after-birthday lookup; 15% recovery capped at regular receipts | Every year: `ordinary`, `older`, `recovery`, `birthday-*`, `threshold-*`, `cap-*`, `couple` |
| `oas-june-tax-free-payment` | June OAS pensioner; $300 cash benefit, outside net/taxable income and recovery cap | 2020 `ordinary`, `older`, `birthday-65-5`, `birthday-65-6`, `opt-out`, `couple` |
| `oas-older-seniors-taxable-grant` | June OAS pensioner; 75 by June 2022; $500 taxable grant outside repayment cap | 2021 `grant-edge-*`, `recovery`, `cap-*`, `opt-out`, `couple` |
| Entered CPP/QPP | Gross retirement receipts included once in cash, taxable and recovery income | Every year: `ordinary`, `recovery`, `cpp-only`, `opt-out`, `couple` |

The July 2022 increase uses the existing quarterly lookup, with no new date branch or program id.
The 2020 program checks the June monthly receipt: at year-end age 65, May qualifies and June does not.
The 2021 program additionally selects year-end age above 74, or age 74 with January–June birthdays.
Age 73 and age 74 with July–December birthdays do not qualify. Both programs require the existing OAS opt-in.

`publicPensionReceipts` reports `oneTimeTaxable` and `oneTimeTaxFree` separately from regular `oas`.
The former enters `oasOneTimeTaxable` in net-income parts, cash income and recovery income. The recovery cap
continues to use regular OAS plus any separately enabled federal supplements. It never includes either grant.
The tax-free payment enters the registered household benefit term `publicPensionTaxFreePayments`, lowering
net tax and increasing money left once. It is outside the income denominator, as with other cash benefits.
The personal pension ledger and household comparison identify the payment; neither is guessed from withholding.

Quebec imports the federal recovery deduction. The taxable grant enters Schedule F as other income, while
regular OAS remains excluded. [2021 Schedule F](../2021/sources/240-qc-schedule-f.txt), Part A, starts with
total income and excludes regular OAS on line 22; its line-154 exclusions do not include this taxable grant.
CPP/QPP remains included. New golden cases assert this separate HSF income base in every historical year.

The Quebec pension-election bounds register the tax-free benefit and use the taxable grant in their existing
raw income and HSF bases. The search cache serializes the entire federal data, province and household input;
no new person input is required. Tests isolate changes to every new parameter, age, birthday month, OAS and
CPP/QPP, checking invalidation. Existing memo inheritance remains valid because elections change no receipt input.
Synthetic tests apply each one-time program to supported 2025 search data and compare bound scores with
full ledgers across federal and provincial election amounts, including taxable-grant HSF and tax-free cash.
Historical splitting remains disabled pending #258; this PR does not enable unverified historical search rules.

## Independent expectations and baseline preservation

Six additive files under `tests/golden/features/oas-history/` contain **450 cases and 7,344 numeric assertions**.
The preparation used Python Decimal arithmetic with literal transcriptions from the publications and this note;
it imported neither engine code nor production YAML and captured no engine output. The preparation script was
temporary. Expected numbers retain four decimal places, tested within 0.0001 dollar; this is stricter than $1.
All original golden fixture files, inputs, expected values and tolerances remain unchanged, including the six
`tests/golden/2019.json`–`2024.json` baselines. None was recaptured. Existing cases have no public-pension opt-in.

| Year | New cases in each of ON and QC | New cases in each other jurisdiction | Total cases | Numeric assertions |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 20 | 3 | 73 | 1,192 |
| 2020 | 20 | 3 | 73 | 1,192 |
| 2021 | 26 | 3 | 85 | 1,384 |
| 2022 | 20 | 3 | 73 | 1,192 |
| 2023 | 20 | 3 | 73 | 1,192 |
| 2024 | 20 | 3 | 73 | 1,192 |

Changed existing cases/cells: **zero in every year and province**. The table describes additions, not updates.
Each jurisdiction gets ordinary, older and partial-recovery cases in every year. ON and QC additionally cover
ages 64/65/75, January/May/June/July/December birthdays, recovery onset and exhaustion at -$1/$0/+$1, CPP-only
without age, OAS opt-out, and two adults with separate repayment caps. 2021 adds the grant's age/month edges.
Source assertions independently pin every quarterly pair and threshold. Monthly assertions distinguish the
July 2022 start from annual multiplication, and August commencement after a July 75th birthday.

The new fixtures disable personal/refundable credits to isolate federal income and recovery arithmetic.
Federal bracket limits are the published T1 limits already cached for each year; rates are 15%, 20.5%, 26%,
29% and 33%. Apply the 16.5% Quebec abatement to basic tax, then add recovery. HSF assertions classify gross
other income plus CPP/QPP plus the taxable grant, excluding regular OAS. Separate targeted tests enable credits
and compare the taxable grant with the same explicit amount in Other income, including Quebec HSF and net tax.
The tax-free control checks unchanged taxable income/tax and exactly $300 more money left.

### Sample calculations and combined changes

- Full-year ordinary OAS is $7,271.67 / $7,364.19 / $7,486.71 / $7,929.75 / $8,354.52 / $8,618.04
  in 2019–2024. These are twelve published monthly receipts, not December's rate times twelve.
- 2020, 65th birthday in May: June–December receipts are `4 × 613.53 + 3 × 614.14 = 4,296.54`,
  plus the separate $300 cash payment. June birthday: `3 × 613.53 + 3 × 614.14 = 3,683.01`, with no payment.
- 2021, year-end age 74, June birth, CPP/QPP $12,000 and other income $80,013.29: regular OAS $7,486.71
  plus the $500 taxable grant gives gross/recovery income $100,000. Recovery is
  `(100,000 - 79,845) × .15 = 3,023.25`; net/taxable income is $96,976.75. This combines recurring income,
  grant eligibility, CPP/QPP inclusion and recovery. Basic federal tax is
  `49,020 × .15 + 47,956.75 × .205 = 17,184.13375`, then recovery is added, after Quebec abatement if applicable.
  At high income, repayment stops at $7,486.71, leaving the $500 taxable even after all regular OAS is repaid.
  Moving the birth month to July removes the grant without changing the ordinary monthly pension.
- 2022, 75th birthday in June: `3 × (642.25 + 648.67 + 733.51 + 754.05) = 8,335.44`.
  July birthday gives `8,268.76`; December gives ordinary `7,929.75`. No earlier quarter has a premium.
- 2024 at recovery income $100,000: `(100,000 - 90,997) × .15 = 1,350.45`.
  Full recovery of ordinary receipts begins at `90,997 + 8,618.04 / .15 = 148,450.60`.
  Other years' repeating-decimal exhaustion inputs are retained to four decimal places, within $0.0001 of the seam.

Before this change the 2024 engine explicitly rejected OAS/CPP inputs and the page removed them. Afterwards,
age 74 with June birthday receives $8,618.04 regular OAS, and entered CPP/QPP applies once. For 2020/2021,
the new programs additionally produce the separately identified $300/$500 amounts described above.

## Page coverage and limitations

Selected-year results and nominal/real history now accept OAS and CPP/QPP for every installed year, subject to
other inputs' separate coverage. Real history scales entered CPP/QPP, never OAS or one-time awards. Birth dates
remain calendar dates. Tooltips state the July 2022 start and one-time treatment; incomplete dates still gate OAS.
Browser tests cover every historical year, all thirteen chart results, both payment cutoffs, July 2022/birthday
transitions, ON/QC ledgers, persisted inputs, both history modes and responsive light/dark layouts.
The dependent GIS browser checks retain OAS/CPP in 2024 while still excluding unsupported GIS/Allowance;
their old expectations removed both sets of inputs together. This changes no GIS rule or coverage.

CRB repayments in 2020–2021 remain unsupported: the resident worksheets subtract them before OAS recovery,
and the app cannot identify them from Other income. The displayed 2020–2023 notice also identifies excluded
temporary senior payments and provincial top-ups. GIS/Allowance one-time support belongs to #203; the 2022 GIS
replacement grant and provincial affordability payments remain excluded. This branch adds no GIS, Allowance,
provincial supplements or historical splitting coverage, and makes no claim of complete historical senior support.

## Validation

PR #335 review found that History kept the exclusion notice only in its info tooltip while hiding the
selected-year status. A browser regression reproduced the missing visible notice for June 1947 birth,
OAS enabled and 2021 selected. History now renders its own `ret-gate` status from the actual displayed rows
and their OAS inputs, sharing the selected-year exclusion wording. It works in nominal and real modes even
when the selected year is 2026, and disappears when coverage filters remove all affected rows or OAS is off.
Browser assertions cover both modes at 375, 430 and desktop widths in both themes, including overflow and
the result-notice role/class; responsive contrast scans leave the notice visible. No tax or golden values change.

Required commands are Node 26 `npm ci`, `npm run format`, `npm run check`, `npm run compare -- origin/main`
and `npm run year-diff -- <year>` for each of 2019–2024. Final command outcomes are recorded in the PR.
Year-diff is an adjacent-year parameter comparison; unchanged statutory ages/month offsets and duplicated
pre-premium amounts are expected. The extra 2021 grant appears only in 2021; the permanent premium starts
only in the third quarter of 2022. Every pre-existing golden file is checked for an unchanged git diff.
