# 2025–2026 year-diff audit (#343)

Five data collectors used Codex Sol (`gpt-6.2-sol`) at `xhigh` effort for the federal, West, Ontario and Québec,
Atlantic, and territories audits. The federal collector integrated the work at the same model and effort.

The collectors ran `npm run year-diff -- 2025 2026` with the comparison rules from PR #388. They checked equal
amounts against legislation or official tables, cited fixed values beside the affected keys, and verified the large
and structural changes against published schedules. Existing exemptions from #77 were retained. Source index entries
for all 48 new extracts were checked against the cached URL, fetch date and SHA-256 before insertion.

Review follow-up confirmed the four B.C. Senior's Supplement exemptions through the administering ministry's
rates and the Seniors Advocate's report on indexation. It also cached the Manitoba, Yukon and QPP provisions
and corrected the federal GIS statutory references. [West audit](west.md#british-columbia),
[Territorial audit](territories.md#yukon), [Federal audit](federal.md#fixed-amounts).

| Region | Explained by comment | Corrected | Still open in unchanged report |
| --- | ---: | ---: | ---: |
| [Federal](federal.md) | 21 | 0 | 8 |
| [West](west.md) | 523 | 0 | 1 |
| [Ontario and Québec](on-qc.md) | 27 | 0 | 0 |
| [Atlantic](atlantic.md) | 55 | 1 | 10 |
| [Territories](territories.md) | 12 | 0 | 2 |
| **Total** | **638** | **1** | **21** |

Each equal parameter is counted once across the year pair, including each numeric cell in a table. Compare both
runs using the merged #388 script. Two PEI metadata additions become the two removals of the full credit fields.

| Year-diff section | Before | After |
| --- | ---: | ---: |
| Suspiciously unchanged values | 660 | 21 |
| Large changes | 29 | 29 |
| Added, removed and replaced rows | 48 | 48 |

## PEI young-child credit repeal

PEI Bill 23 s. 2 repeals Income Tax Act s. 9(5). Section 10(1) makes the repeal effective January 1, 2026.
The prior subsection and 2025 PE428 line 58230 establish the $100 monthly base, commonly $1,200 for a child
eligible all year. The July 2026 consolidation includes the repeal. The 2026 PEI data remove the amount and
the associated claimant setting. [Bill 23](../2026/sources/343-pe-bill-23.txt),
[2025 Act](../2025/sources/343-pe-income-tax-act.txt), [2026 Act](../2026/sources/343-pe-income-tax-act.txt),
[2025 PE428](../138-senior-credit-rules/sources/pe-428-2025.txt).

In `2026-size-check` two adults each have $30,000 of taxable income and one young child. Each adult's first-bracket
tax after the $15,000 basic personal amount is `(30,000 − 15,000) × 9.5% = $1,425`. The previously modelled
child credit saved `1,200 × 9.5% = $114`, so household PEI income tax rises from $2,736 to $2,850.
The `2026-multiple-young` case covers a $342 increase for three children. In `2026-foreign-tax-order`,
the $1,900 gross tax less the $700
family reduction is $1,200. Half of taxable income is foreign and the remaining foreign tax covers the PEI cap,
so the provincial FTC and final PEI tax each rise from $543 to $600. In `2026-single-parent-low-reduction`, the
family reduction absorbs the lost credit, so final provincial tax stays at zero.

| Golden file | Changed PEI 2026 cases | Changed numeric cells | Verification |
| --- | ---: | ---: | --- |
| `tests/golden/2026.json` | 56 | 440 | Recaptured the annual engine snapshot. Checked both sides against the independent PE428 worksheet. |
| `tests/golden/other-income-original.json` | 3 | 36 | Recomputed the affected PEI fields independently in cases 153–155. |
| `tests/golden/features/pei-young-children.json` | 26 | 89 | Recalculated the hand-calculated fixture with the PE428 worksheet at its existing precision. |

The side-by-side fixture comparison found only PEI 2026 numeric differences. Every original case and input was
preserved. The annual reconciliation evaluated the original inputs, each $100 marginal-income increment and the
investment-free cases with and without the child amount. Repeal changes marginal and investment tax only when the
change in provincial tax differs between the two compared scenarios. In original case 153, income tax rises from
$14,419.8333 to $14,533.8333. At the $100 foreign-dividend increment, the PEI foreign tax credit absorbs $0.2548 of the
otherwise $114 repeal effect, so the marginal rate moves from 34.06% to 33.81%. This computation includes the federal
tax and FTC, 15% withholding, and the applicable CCB taper. The two original single-parent cases also include the
applicable CGEB and Workers Benefit tapers.

The four failing non-fixture tests now verify the repeal while retaining the historical case checks and the
independent return-line comparisons. The worksheet applies a zero PEI young-child credit base in 2026 using the
actual under-six count. The 2019–2025 footers state the Bill 23 repeal date, and the 2026 footer omits the credit.

## Still open

- **Federal Canada Workers Benefit, eight flags.** Alberta's two $2,760 floors, Nunavut's two $6,000 floors, and
  Québec's four $2,400/$3,600 entries still lack verified 2026 regional agreement terms or Schedule 6 forms. The
  retry found the 2025 forms, and direct requests for the three 2026 PDFs returned HTTP 404.
  [Federal findings](federal.md#open-unchanged-amounts).
- **B.C. Senior's Supplement, one flag.** Equal-income table rows support the modelled $100 mixed-couple Allowance
  offset. The underlying rule and indexation treatment are still unverified. [West findings](west.md#british-columbia).
- **Nova Scotia, ten flags.** Halifax's 2026/27 guide repeats the five minimum-payable amounts $170, $350, $390,
  $430 and $470 despite new AO10 midpoint-derived floors. Confirm administration at low bills. The guides also
  repeat the $2,500/$3,500 tax-band limits and $1,200/$1,300/$1,400 maxima. AO10 derives the bands from average bills,
  so repeated publication establishes equal values in these two years without establishing a freeze.
  [Atlantic findings](atlantic.md#nova-scotia).
- **Nunavut, two unchanged flags.** CRA confirms the $22,065 child-benefit threshold in both periods. Bill 4
  starts indexing it in the July 2027 benefit year. Family Services and the annual report give a $300 monthly
  senior supplement, while the governing regulation still gives $200. The instrument authorizing $300 and its
  indexation treatment need verification. [Territorial findings](territories.md#still-flagged).
- **Nunavut taper-rate source metadata.** The 2025 Act already sets the 3% and 5% tapers. The 2025 YAML still marks
  them estimated and cites Bill 4, so the report still shows a removal of `childBenefit.estimated`. Correcting the
  provenance also needs an update to the exact footer assertion in `tests/notes.test.ts`.
  [Territorial findings](territories.md#still-flagged).
- **PEI Child Benefit endpoint.** Section 36.3.1(2) includes exactly $80,000 in its second band. The engine uses a
  strict upper bound, so the endpoint needs an engine change. The cutoff itself is sourced.
  [Atlantic findings](atlantic.md#prince-edward-island).
