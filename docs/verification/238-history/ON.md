# #238 research: Ontario CARE childcare credit, 2019–2024

Research date: 2026-11-28. Role: data-collector. Class: Data. Dispatched model: Codex Sol
(`gpt-6.1-sol`), effort `xhigh`. Research only; no data, engine, tests or goldens changed.

For an otherwise eligible household, **2019, 2020 and 2022–2024 can use the 2025 CARE numeric parameters
unchanged**. CARE first applies to 2019. The **2021 enhancement changes the published formula** and needs a
distinct program under this repository's rule-shape policy. A separate eligibility change removes the bankruptcy
discharge exception from January 1, 2022. The current model does not automate bankruptcy eligibility.

## Sources and locations

Each cache below contains the official URL, retrieval date and original-file SHA-256. `ON479-A` means CRA
publication `5006-TCA`; `ON479` means `5006-TC`; guide means `5006-PC`. Schedule page numbers below are both
PDF and printed page numbers. The guides are the official archived HTML editions, identified by section.
No secondary sources were needed. All 18 annual publications were absent from the existing caches.

| Tax year | ON479-A, pages 1–2 | ON479, page 1 | 5006-PC guide |
|---|---|---|---|
| 2019 | [238-on-on479-a.txt](../2019/sources/238-on-on479-a.txt) | [238-on-on479.txt](../2019/sources/238-on-on479.txt) | [238-on-guide.txt](../2019/sources/238-on-guide.txt) |
| 2020 | [238-on-on479-a.txt](../2020/sources/238-on-on479-a.txt) | [238-on-on479.txt](../2020/sources/238-on-on479.txt) | [238-on-guide.txt](../2020/sources/238-on-guide.txt) |
| 2021 | [238-on-on479-a.txt](../2021/sources/238-on-on479-a.txt) | [238-on-on479.txt](../2021/sources/238-on-on479.txt) | [238-on-guide.txt](../2021/sources/238-on-guide.txt) |
| 2022 | [238-on-on479-a.txt](../2022/sources/238-on-on479-a.txt) | [238-on-on479.txt](../2022/sources/238-on-on479.txt) | [238-on-guide.txt](../2022/sources/238-on-guide.txt) |
| 2023 | [238-on-on479-a.txt](../2023/sources/238-on-on479-a.txt) | [238-on-on479.txt](../2023/sources/238-on-on479.txt) | [238-on-guide.txt](../2023/sources/238-on-guide.txt) |
| 2024 | [238-on-on479-a.txt](../2024/sources/238-on-on479-a.txt) | [238-on-on479.txt](../2024/sources/238-on-on479.txt) | [238-on-guide.txt](../2024/sources/238-on-guide.txt) |
| 2025 continuity | [ontario-care.txt](../2025/sources/ontario-care.txt), existing cache | Not needed for numeric comparison | [238-on-guide.txt](../2025/sources/238-on-guide.txt) |

Additional legislation:

- [2019 Bill 100, Royal Assent](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2019/2019-05/b100ra_e.pdf),
  Schedule 57, sections 1, 3 and 5; printed pages 167–168, PDF pages 183–184.
  Reuse the existing [legislation cache](../2026/sources/ontario-care-legislation.txt).
  This enacts Taxation Act, 2007, section 103.0.2, including the step formula, and deems commencement
  January 1, 2019; the credit applies to taxation years ending after December 31, 2018.
- [2021 Bill 269, Royal Assent](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2021/2021-04/b269ra_e.pdf),
  Schedule 10, section 3(2); printed page 32, PDF page 38, in
  [238-on-enhancement-law.txt](../2021/sources/238-on-enhancement-law.txt).
  It inserts section 103.0.2(2.1), with the explicit formula `1.2 × A × B` for the 2021 tax year.
- [2021 Bill 43, Royal Assent](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2021/2021-12/b043ra_e_corr.pdf),
  Schedule 21, sections 9 and 15(3); printed pages 40 and 44, PDF pages 48 and 52, in
  [238-on-bankruptcy-law.txt](../2021/sources/238-on-bankruptcy-law.txt).
  It removes the discharge exception in section 103.0.2(4), effective January 1, 2022.

The 2019–2022 guide URLs end in `5006-pc/information-residents-ontario.html`; 2023–2024 use
`5006-pc.html` within the year's archived package. The package landing pages' query-string guide links can
resolve to today's guide, so use the archived URLs recorded in these caches.

## Complete parameter map

The existing implementation reads `childcareCredit` in
[2025 ON.yaml](../../../data/years/2025/provinces/ON.yaml), validates its structure in
[schema.ts](../../../src/data/schema.ts), and calculates the credit in
[childcare-credits.ts](../../../src/engine/childcare-credits.ts).
These are all the CARE numeric fields; federal childcare limits belong to the separate federal deduction.

The following values apply for **each full calendar tax year 2019, 2020, 2021, 2022, 2023 and 2024**.
In 2021 they describe the base credit before enhancement. Each year's ON479-A page 2 independently prints the
same 39-row rate schedule; the 2019 enacting statute also states the step widths and decrement explicitly.

| Exact key | Value in every researched year | Official figure location, in each year's ON479-A page 2 |
|---|---|---|
| `name` | `Ontario CARE tax credit` | Display label, matching 2025; the legal/form title is Childcare Access and Relief from Expenses tax credit. |
| `program` | `ontario-care`, except the 2021 enhanced formula below | Repository dispatch ID, not an official tax parameter. |
| `params.fullThrough` | `20000` | First rate-table row: income through $20,000; line 7 also handles zero income. |
| `params.maxRate` | `0.75` | First row and line 7: 75%. |
| `params.decrement` | `0.02` | Successive table rates fall two percentage points; statute section 103.0.2(3), rules 2–4, explicitly states 0.02 per step or part. |
| `params.steps[0]` | `[40000, 2500]` | Rows ending $22,500 through $40,000, rates 73% through 59%; statute section 103.0.2(3), rule 2. |
| `params.steps[1]` | `[60000, 5000]` | Rows ending $45,000 through $60,000, rates 57% through 51%; statute section 103.0.2(3), rule 3. |
| `params.steps[2]` | `[150000, 3600]` | Rows ending $63,600 through $150,000, rates 49% through 1%, then 0% above $150,000; statute section 103.0.2(3), rule 4, states the $3,600 width. |

The terminal $150,000 cutoff is printed directly in all seven forms, not extrapolated from 2025. Every upper
bound is inclusive. Income just above a boundary starts the next step; this is a staircase, not interpolation.

| Year | Effective period | Base parameters | Extra factor | Precise annual evidence |
|---|---|---|---|---|
| 2019 | January 1–December 31, 2019; first year | All values in the map above | None | ON479-A p. 2, lines 6–8 and rate table; guide “New for Ontario for 2019” introduces the refundable credit. |
| 2020 | January 1–December 31, 2020 | Same | None | ON479-A p. 2, lines 6–8 and rate table. |
| 2021 | January 1–December 31, 2021 only | Same | `1.2`, equivalently a 20% top-up of the base credit | ON479-A p. 2, lines 8–11, including “CARE enhancement for 2021” at line 9; Bill 269, Schedule 10, s. 3(2). |
| 2022 | January 1–December 31, 2022 | Same | None; 2021 enhancement has ended | ON479-A p. 2 returns to lines 6–8 without enhancement; guide “New for Ontario for 2022” flags changed CARE entitlements. |
| 2023 | January 1–December 31, 2023 | Same | None | ON479-A p. 2, lines 6–8 and rate table. |
| 2024 | January 1–December 31, 2024 | Same | None | ON479-A p. 2, lines 6–8 and rate table. |

There is no mid-year proration in any researched CARE schedule. The 2021 statute applies to a taxation year
beginning after December 31, 2020 and ending before January 1, 2022; the enhancement is not limited to expenses
after its announcement or enactment. Ordinary calendar-year households receive it for the whole 2021 tax year.

## Income base, claimant and refundability

For **every year 2019–2024**, ON479-A page 2, lines 1–5, uses each person's raw line 23600 net income,
adds back their line 21400 childcare deduction and line 23500 social-benefits repayment, and then applies the
zero floor to that person's adjusted income. Add those adjusted incomes to obtain family adjusted income.
The older forms' note below the calculation requires the negative net income before the return's zero floor;
2024 moves that instruction into line 1. This is a wording/layout change with the same calculation.

ON479-A page 2, line 6, uses the claimant's **allowed federal deduction**, not total receipts or a separate
Ontario expense cap. Ontario multiplies that deduction by the line 7 rate. Each claimant's deduction is used
on their own schedule; a household total is equivalent when both claimants have the same family-income rate.
The federal research must establish the deduction separately for each year, including any federal exceptions.

ON479-A page 1 in each year establishes the same supporting-person rule as 2025: an Ontario resident at the
end of that tax year who lived with the claimant sometime in the tax year and sometime in the first 60 days
of the next year, and has one of the listed parent, spouse/partner or dependant-credit relationships.
There is no new CARE claimant election in these forms. For multiple supporting-person configurations,
sum the relevant supporting persons for each child and use the highest child-specific sum, as instructed in
the final page-1 section. Preserve the existing restriction to automated lone-parent/two-spouse cases;
manual federal claims alone cannot supply a missing Ontario supporting-person income base.

For every year, the guide's CARE section requires Ontario residence at year end and a line 21400 claim.
Its deceased-person paragraph allows CARE on the resident's final return. The guide's “Form ON479” opening
paragraph establishes refundability, including households whose credits exceed their tax. ON479 page 1,
line 1 / field 63050, receives the CARE amount in all six years. ON479-A transfers line 8 there in ordinary
years and line 11 in 2021. No Ontario tax-payable cap applies to CARE. The engine's `useCredits` toggle is a
calculator option rather than an eligibility rule.

Existing limitations remain: the model has no separate social-benefits-repayment input, assumes those
repayments are zero, and does not automate all supporting-person, residency, bankruptcy or dependency facts.
The YAML below enables the currently supported household calculation; it does not establish those facts.

## Rule differences and implementation decisions

### 2021: enhancement needs a distinct formula program

ON479-A page 2 computes `base = line 21400 × base rate` on line 8, `enhancement = base × 20%` on line 10,
then adds them on line 11. The standalone `20%` is extracted at the end of the cached PDF text; inspection of
the original page confirms it is the printed percentage on line 9. Bill 269 directly states `1.2 × A × B`.
This is a 20% increase of the credit, not 20 percentage points added to its rate. Income bands, the income
base, claimant rules and refundability are unchanged. The enhancement ends before 2022.

**Implementation decision:** under AGENTS.md's formula-change rule, add a separate program ID such as
`ontario-care-enhanced` for 2021, retaining the published base parameters and adding a data field such as
`multiplier: 1.2`. That field and ID do not exist in the present schema, so this note deliberately supplies
no ready-to-paste 2021 block. No year check belongs in `ontario-care`.

Algebraically, the current engine could reproduce the amount with `maxRate: 0.90` and `decrement: 0.024`,
but those are derived effective rates, not the published line 7 schedule. Their derivations are
`0.75 × 1.2` and `0.02 × 1.2`; that encoding would need `estimated: true` under the repository's sourcing rule.
It would also change the meaning of the reported rate. This note recommends preserving the official
base-rate/top-up distinction in a new program. No such derived values are used in the blocks.

The implementing coder should also extend the Ontario CARE dispatches in the household boundary sampler and
pension-splitting code to recognize the enhanced program. Those currently select `ontario-care` explicitly.

### 2019–2021: bankruptcy discharge exception

The 2019–2021 guides' CARE sections allow the post-bankruptcy claim if an absolute discharge occurs before
year end. The original section 103.0.2(4) in Bill 100 supports that exception. Bill 43, Schedule 21, section 9,
removes it; section 15(3) expressly makes the amendment effective **January 1, 2022**. The 2022–2024 guides
accordingly disallow CARE on any return for a year in which the taxpayer was bankrupt, matching the 2025 guide.

The current numeric parameters cannot express this eligibility change. It does not change the calculation
for the model's supported, otherwise eligible household. Keep bankruptcy cases outside automatic coverage.
If later implementing bankruptcy eligibility, use a historical eligibility program/variant for 2019–2021,
rather than silently applying the 2025 exclusion or inserting year checks. The existing ordinary-year YAML
below is therefore reusable for the present supported scope, not a claim that every legal eligibility rule
was identical to 2025.

### Annual dependent-child income ceiling

Each year's ON479-A page 1, second eligible-child bullet, directly publishes the following net-income limit
for a dependent child other than the claimant's or spouse/partner's own child. These are full-year values,
not CARE family-income thresholds. The own-child alternative is a separate bullet.

| Tax year and effective period | Dependent child's net-income ceiling | Source figure location |
|---|---|---|
| January 1–December 31, 2019 | $12,069 | 2019 ON479-A p. 1, second eligible-child bullet |
| January 1–December 31, 2020 | $13,229 | 2020 ON479-A p. 1, same bullet |
| January 1–December 31, 2021 | $13,808 | 2021 ON479-A p. 1, same bullet |
| January 1–December 31, 2022 | $14,398 | 2022 ON479-A p. 1, same bullet |
| January 1–December 31, 2023 | $15,000 | 2023 ON479-A p. 1, same bullet |
| January 1–December 31, 2024 | $15,705 | 2024 ON479-A p. 1, same bullet |
| January 1–December 31, 2025, comparison | $16,129 | 2025 ON479-A p. 1, same bullet |

These ceilings are not read by the existing CARE formula or represented in `childcareCredit.params`.
They are eligibility facts under the current caller attestation. Automating this annual numeric condition
could use data; it does not require a new rate-formula program. Do not put the 2025 ceiling in every year.
All years retain the under-16-at-some-time-in-year test and the dependent child's impairment exception to
the age limit, on ON479-A page 1. The 2021 addition of explicit “at any time during the year” wording does
not create a new rate calculation or claimant election.

## Ready-to-paste blocks

These match 2025's exact `childcareCredit` key structure for the supported ordinary-household calculation.
There are no estimates. Add the relevant annual ON479-A, ON479 and guide URLs from their cache headers to
the province's `sources` list when implementing. The 2021 configuration needs the new program described above.

### 2019

Source: [2019 ON479-A](../2019/sources/238-on-on479-a.txt), page 2, lines 6–8 and rate table.
Effective January 1–December 31, 2019; subject to the historical bankruptcy distinction above.

```yaml
childcareCredit:
  name: Ontario CARE tax credit
  program: ontario-care
  # ON479-A: each income step or part thereof reduces the credit rate.
  params: {fullThrough: 20000, maxRate: 0.75, decrement: 0.02, steps: [[40000, 2500], [60000, 5000], [150000, 3600]]}
```

### 2020

Source: [2020 ON479-A](../2020/sources/238-on-on479-a.txt), page 2, lines 6–8 and rate table.
Effective January 1–December 31, 2020; subject to the historical bankruptcy distinction above.

```yaml
childcareCredit:
  name: Ontario CARE tax credit
  program: ontario-care
  # ON479-A: each income step or part thereof reduces the credit rate.
  params: {fullThrough: 20000, maxRate: 0.75, decrement: 0.02, steps: [[40000, 2500], [60000, 5000], [150000, 3600]]}
```

### 2022

Source: [2022 ON479-A](../2022/sources/238-on-on479-a.txt), page 2, lines 6–8 and rate table.
Effective January 1–December 31, 2022. The 2021 enhancement is absent; the new bankruptcy exclusion applies.

```yaml
childcareCredit:
  name: Ontario CARE tax credit
  program: ontario-care
  # ON479-A: each income step or part thereof reduces the credit rate.
  params: {fullThrough: 20000, maxRate: 0.75, decrement: 0.02, steps: [[40000, 2500], [60000, 5000], [150000, 3600]]}
```

### 2023

Source: [2023 ON479-A](../2023/sources/238-on-on479-a.txt), page 2, lines 6–8 and rate table.
Effective January 1–December 31, 2023.

```yaml
childcareCredit:
  name: Ontario CARE tax credit
  program: ontario-care
  # ON479-A: each income step or part thereof reduces the credit rate.
  params: {fullThrough: 20000, maxRate: 0.75, decrement: 0.02, steps: [[40000, 2500], [60000, 5000], [150000, 3600]]}
```

### 2024

Source: [2024 ON479-A](../2024/sources/238-on-on479-a.txt), page 2, lines 6–8 and rate table.
Effective January 1–December 31, 2024.

```yaml
childcareCredit:
  name: Ontario CARE tax credit
  program: ontario-care
  # ON479-A: each income step or part thereof reduces the credit rate.
  params: {fullThrough: 20000, maxRate: 0.75, decrement: 0.02, steps: [[40000, 2500], [60000, 5000], [150000, 3600]]}
```

## Continuity, independent checks and implementation handoff

The 2024 and 2025 ON479-A schedules have identical 39-row base-rate tables, income add-backs, per-person
zero floors, line 21400 expense bases and supporting-person structures. All 2024 numeric parameters
match [2025's data](../../../data/years/2025/provinces/ON.yaml) exactly. The dependent-child ceiling changes
from $15,705 to $16,129; the current CARE parameter block has no such field. Both guides exclude taxpayers
bankrupt at any time in the calendar year. There is no continuing 2021 enhancement.

An independent scratch calculation compared all 39 published bands in each of 2019–2025 and checked each
positive band's upper endpoint and an amount one cent above its lower endpoint, plus zero income and one
cent above $150,000: 546 checks, all matching. The 2021 PDF was also inspected visually to locate the 20%
line-9 enhancement, which the text extraction places after the rate table.

Useful independent arithmetic for the implementing coder's separate correctness/golden cases:

- With an independently established $8,000 federal claim and family adjusted income $20,000, the ordinary
  credit is `$8,000 × 75% = $6,000`; in 2021 it is `$6,000 + 20% × $6,000 = $7,200`.
- At income $20,000.01 the published base rate is 73%; the same claim gives $5,840, or $7,008 in 2021.
- At $40,000 the base rate is 59%; immediately above it is 57%. At $60,000 it is 51%; immediately above
  it is 49%. At $146,400 it is 3%; immediately above it through $150,000 it is 1%; above $150,000 it is zero.
- For income-base ordering, raw line 23600 of `-$5,000`, deduction $2,000 and repayment $1,000 yield an
  adjusted income of zero. With another supporting person's adjusted income $20,000, family income is
  $20,000. Flooring net income first would incorrectly select the $23,000 band instead.

These are arithmetic checks against the official forms, not captured engine outputs or changes to locked
baselines. They do not estimate a tax-data value. The implementation must establish the federal deduction
and eligibility separately, preserve existing goldens, and cover enhancement, boundaries and add-back order.

**Estimates and missing evidence:** none in the recommended data. Every numeric parameter and the 2021
factor are explicitly published. Nothing required for the supported CARE calculation remains unsourced.
The only implementation decisions left are the new 2021 program's final ID/field name and whether to keep
the existing eligibility-attestation scope; bankruptcy automation would need a historical variant.
No engine/schema change is attempted in this research branch. Independent reviewer approval remains the
orchestrator's next step after the research PR is opened.
