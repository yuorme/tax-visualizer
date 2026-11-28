# #241 research: Saskatchewan child claimant and spouse transfer, 2019–2024

Research only; checked 2026-11-28. Class: Data. Dispatched model: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Refs #241. No application data, engine, tests or goldens change in this pass.

## Implementation conclusion

Every year from 2019 through 2024 supports the 2025 child-only rule shape: the eligible spouse with lower
**taxable income** makes the initial whole claim; the other spouse can claim the unused base through SK(S2).
Use `claimant: lower-taxable-income` and `transfer: schedule-2` in every year. No new rule/program ID is needed
for the currently modeled child-only inputs. Annual amounts are published directly; none needs `estimated: true`.
The claimant selectors are schema keys, not entries in the refundable `credits` program list.

The guides do not expressly settle equal taxable incomes. #92's existing convention compares the two whole
claims and selects the lower final household tax; it is an interpretation, not a published tie election.
Keep that qualification when back-filling. The dates below mean annual return applicability, not the original
enactment date of the long-standing credit. No guide or form examined introduces a mid-year child-rule change.

## Sources and annual applicability

`G`, `F` and `S` below identify the year's official CRA 5008-PC guide, SK428 and SK(S2). All guide citations mean
the **body** section for line 58210, including its claimant paragraph and “How to claim this amount” subsection,
rather than a table-of-contents entry. PDF pages count from the first sheet. Each cached extract's header gives
the original official URL, retrieval date and SHA-256; the year's source index contains its matching row.
The SK428 extracts were already cached and are reused.

| Tax year; effective interval | G: 5008-PC body section | F: SK428 figure locations | S: SK(S2) figure locations |
| --- | --- | --- | --- |
| 2019; 2019-01-01–2019-12-31 | [G19](../2019/sources/241-sk-guide.txt), line 58210, born 2001 or later | [F19](../2019/sources/provincial-5008-c.txt), p. 1 lines 58040/58209/58210/58640; p. 2 line 33 and Part B | [S19](../2019/sources/241-sk-s2.txt), p. 1 lines 1, 6–10 |
| 2020; 2020-01-01–2020-12-31 | [G20](../2020/sources/241-sk-guide.txt), line 58210, born 2002 or later | [F20](../2020/sources/provincial-5008-c.txt), p. 1 Part A and lines 58040/58209/58210; p. 2 lines 58640/48 | [S20](../2020/sources/241-sk-s2.txt), p. 1 lines 1, 6–13 |
| 2021; 2021-01-01–2021-12-31 | [G21](../2021/sources/241-sk-guide.txt), line 58210, born 2003 or later | [F21](../2021/sources/provincial-5008-c.txt), p. 1 Part A and lines 58040/58209/58210; p. 2 lines 58640/52 | [S21](../2021/sources/241-sk-s2.txt), p. 1 lines 1, 6–13 |
| 2022; 2022-01-01–2022-12-31 | [G22](../2022/sources/241-sk-guide.txt), line 58210, born 2004 or later | [F22](../2022/sources/provincial-5008-c.txt), p. 1 Part A and lines 58040/58209/58210; p. 2 lines 58640/52 | [S22](../2022/sources/241-sk-s2.txt), p. 1 lines 1, 6–13 |
| 2023; 2023-01-01–2023-12-31 | [G23](../2023/sources/241-sk-guide.txt), line 58210, born 2005 or later | [F23](../2023/sources/provincial-5008-c.txt), p. 1 Part A and lines 58040/58209/58210; p. 2 lines 58640/51 | [S23](../2023/sources/241-sk-s2.txt), p. 1 lines 1, 6–13 |
| 2024; 2024-01-01–2024-12-31 | [G24](../2024/sources/241-sk-guide.txt), line 58210, born 2006 or later | [F24](../2024/sources/provincial-5008-c.txt), p. 1 Part A and lines 58040/58209/58210; p. 2 lines 58640/51 | [S24](../2024/sources/241-sk-s2.txt), p. 1 lines 1, 6–13 |

These are historical pages with the correct tax year in their contents. For 2019–2022, use the longer archived
`5008-pc/information-residents-saskatchewan.html` URL in each extract. In particular, the shorter 2021/2022
`5008-pc.html` routes redirected to the current 2025 guide when checked, despite retaining a `yr` query parameter.
Those redirects were not accepted as historical evidence.

## Parameter inventory and evidence

All four direct child-rule fields are covered by the following matrix. Each row applies independently to
**2019, 2020, 2021, 2022, 2023 and 2024**, for the effective interval listed above, with its own G/F/S evidence.

| Field or rule | Value in every covered year | Quote or figure location in each year's official source |
| --- | --- | --- |
| `claimants.childAmount.claimant` | `lower-taxable-income` | G19–G24, line 58210 claimant paragraph: “the person with the lower taxable income must make the initial claim” |
| `claimants.childAmount.transfer` | `schedule-2` | G19–G24, next sentence authorizes the other spouse's unused claim through SK(S2); S19–S24 line 1 imports donor line 58210; final line exports to receiver line 58640 |
| `childAmount.perChild` | Annual published amount in the next table | G19–G24, line 58210 final instruction; F19–F24 line 58209 count multiplied by the printed dollar amount gives line 58210 |
| `childAmount.ages` | `all` in the existing model | G19–G24, line 58210 conditions and birth-year heading: all eligible dependent children, without an under-six subset; F19–F24 line 58210 repeats that birth-year cutoff |
| `estimated` on either child object | Omit | The amount, initial claimant and transfer permission are stated by the year's official publications; no annual continuation or indexed estimate is used |

`ages: all` refers to all children in the existing modeled child count, not adult dependants without an age limit.
The official conditions in every G are: under 18 at some time in the tax year; living with the claimant at year-end
(or at the child's death); no Children's Special Allowances Act allowance; and no claim for that child on
line 58160 (eligible dependant) or line 58120 (spouse/partner). The claimant must live in SK at year-end.
Only one spouse may make the initial claim. These eligibility conditions match 2025; do not broaden the existing
child-count or single-parent model as part of this spouse-allocation back-fill.

The child-only transfer also reads the existing year's `brackets` and `basicPersonalAmount`, plus the donor's
calculated creditable CPP/QPP and EI amounts. These supporting provincial parameters are already in the YAML.
The table records their independently published values so the implementer need not borrow 2025 amounts.
Rates are decimal fractions; the last bracket has no upper limit.

| Year (same effective interval as above) | `perChild` | Birth year or later | `basicPersonalAmount` | `brackets` upper limits and rates | Supporting figure locations |
| --- | ---: | ---: | ---: | --- | --- |
| 2019 | 6094 | 2001 | 16065 | `[45225, .105]`, `[129214, .125]`, `[.inf, .145]` | G19 line 58210; F19 p. 1 lines 1/11, p. 2 Part B and line 33; S19 line 7 |
| 2020 | 6094 | 2002 | 16065 | `[45225, .105]`, `[129214, .125]`, `[.inf, .145]` | G20 line 58210; F20 p. 1 lines 9/18 and Part A, p. 2 line 48; S20 lines 7/8 |
| 2021 | 6155 | 2003 | 16225 | `[45677, .105]`, `[130506, .125]`, `[.inf, .145]` | G21 line 58210; F21 p. 1 lines 9/18 and Part A, p. 2 line 52; S21 lines 7/8 |
| 2022 | 6303 | 2004 | 16615 | `[46773, .105]`, `[133638, .125]`, `[.inf, .145]` | G22 line 58210; F22 p. 1 lines 9/18 and Part A, p. 2 line 52; S22 lines 7/8 |
| 2023 | 6700 | 2005 | 17661 | `[49720, .105]`, `[142058, .125]`, `[.inf, .145]` | G23 line 58210; F23 p. 1 lines 9/18 and Part A, p. 2 line 51; S23 lines 7/8 |
| 2024 | 7015 | 2006 | 18491 | `[52057, .105]`, `[148734, .125]`, `[.inf, .145]` | G24 line 58210; F24 p. 1 lines 9/18 and Part A, p. 2 line 51; S24 lines 7/8 |

CPP/QPP and EI here are the donor's credit bases on SK428 lines 58240, 58280, 58300 and 58305, copied from
the return. They are not new SK child-program dollar constants. The existing federal/payroll data supplies their
calculation. Spouse/eligible-dependant, dividend and foreign tax credits are absent from the S2 capacity
subtraction in all six years; a donor's final zero tax after those credits does not establish an unused child base.

## Transfer calculation and precise historical differences

S19–S24 all sum the child's base and other listed transferable bases at line 6. For the child-only case, that
pool is simply `perChild × eligible children`. Use the donor's bracket tax and the year's first rate (10.5%)
to measure how much base the donor needs; do not subtract taxable income directly above the first bracket.
In the currently modeled case, the official calculation reduces to:

```text
equivalent income = donor taxable income, if at or below the first SK bracket ceiling
                  = donor SK bracket tax / .105, otherwise
capacity = max(0, equivalent income - donor BPA - creditable CPP/QPP - EI)
unused child base = max(0, child base - capacity)
receiver's non-refundable child transfer = unused child base × .105, limited by receiver's remaining SK tax
```

S19 calculates capacity at line 9 and transfer at line 10. S20–S24 calculate them at lines 12 and 13.
The receiver enters the base on SK428 line 58640, inside the non-refundable credit sum, before dividend and
foreign tax credits. The schedules refer to eligibility for the equivalent federal Schedule 2 amounts and warn
that special rules may apply when the spouse was not a Saskatchewan resident at year-end. This note covers the
existing ordinary-resident household model; it does not verify cross-province or part-year-resident extensions.

The following differences matter when comparing the **whole forms** with 2025. None changes the child-only
claimant/transfer algorithm, but the full prior-credit subtotal must not be treated as identical across years.

| Year | Official Schedule 2 capacity inputs and differences from 2025 | Implementation consequence |
| --- | --- | --- |
| 2019 | S19 line 7 uses SK428 line 47 above $45,225; line 8 sums 58040, 58240, 58280, 58300, 58305, 58357, plus SK(S11) line 5. There are no volunteer or home-renovation entries in that subtotal. | Existing `schedule-2` works for modeled inputs; amounts are annual data. The SK(S11) reference is equivalent to line 58560, as confirmed below; no new formula is needed for that renumbering. |
| 2020 | S20 line 7 instead uses SK428 line 8 above $45,225. Lines 8–11 add BPA, SK428 line 29 and line 58560. F20 line 29 includes CPP/QPP, EI, the three volunteer amounts and first-time homebuyers, without home renovation. | Existing `schedule-2`; volunteer credits first appear for 2020 (G20, “New for Saskatchewan for 2020”, effective January 1). They are outside current modeled inputs. |
| 2021 | S21 uses $45,677 and SK428 line 31 as its prior-credit subtotal; F21 p. 2 line 31 includes home renovation as well as the 2020 categories. | Existing `schedule-2`; annual values are data. Home renovation is a separate credit, not a different child claimant rule. |
| 2022 | S22 uses $46,773 and SK428 line 31, with the same categories as 2021. | Existing `schedule-2`; annual values are data. No child election, formula or mid-year change appears. |
| 2023 | S23 uses $49,720 and SK428 line 30. F23 p. 2 line 30 omits home renovation; G23's “New for 2023” says that credit was eliminated. | Existing `schedule-2`; no child-program change. A future full-form prior-credit pool must omit home renovation for this year. |
| 2024 | S24 uses $52,057 and SK428 line 30, with the same categories as 2023. The 2025 SK428 line 31 includes home renovation again; F24/F25 p. 2 also show first-time homebuyers maxima of $10,000/$15,000 respectively. | Existing `schedule-2`; do not copy unsupported 2025 prior-credit categories into historical data. The child claimant and transfer keys are unchanged. |

The apparent 2019 tuition difference is a reference change, not a balance-versus-claim formula change:
[2019 SK(S11)](../2019/sources/241-sk-s11.txt), p. 1 line 5, tells the student to put that amount on
SK428 line 58560. [2020 SK(S11)](../2020/sources/241-sk-s11.txt), p. 1 line 5, does the same. Both are the
amount actually claimed from prior unused tuition/education, not the entire carryforward balance.

The current child-only helper subtracts BPA and contribution credits, without inputs for volunteer, homebuyer,
home-renovation or unused-tuition credits. Those omissions also exist in the 2025 modeled case. If those inputs
are later supported, supply the correct year's prior-credit pool through data/context; neither a hard-coded year
check nor a new child claimant ID is warranted merely by a form's subtotal renumbering or an absent credit.
A genuinely different future formula would need a new program ID. Likewise, all six S2 forms contain age,
senior-supplementary, pension and disability bases in the same pool: this pass does not add historical support
for those inputs. When supported, subtract capacity once from the combined pool, as in 2025.

## Ready-to-paste YAML

These are complete child blocks in the exact 2025 key structure. Add `claimants` before the existing
`childAmount`, retaining that year's already correct child amount. Append that year's official guide and S2 URLs
from the cached headers to its existing `sources` list. Supporting BPA/brackets above are verification, not
instructions to overwrite unrelated baseline data.

### 2019

```yaml
claimants:
  childAmount: {claimant: lower-taxable-income, transfer: schedule-2}
childAmount: {perChild: 6094, ages: all}
```

### 2020

```yaml
claimants:
  childAmount: {claimant: lower-taxable-income, transfer: schedule-2}
childAmount: {perChild: 6094, ages: all}
```

### 2021

```yaml
claimants:
  childAmount: {claimant: lower-taxable-income, transfer: schedule-2}
childAmount: {perChild: 6155, ages: all}
```

### 2022

```yaml
claimants:
  childAmount: {claimant: lower-taxable-income, transfer: schedule-2}
childAmount: {perChild: 6303, ages: all}
```

### 2023

```yaml
claimants:
  childAmount: {claimant: lower-taxable-income, transfer: schedule-2}
childAmount: {perChild: 6700, ages: all}
```

### 2024

```yaml
claimants:
  childAmount: {claimant: lower-taxable-income, transfer: schedule-2}
childAmount: {perChild: 7015, ages: all}
```

## Continuity with 2025 and verification handoff

The current [2025 SK data](../../../data/years/2025/provinces/SK.yaml) uses the same two claimant keys and
`ages: all`. [G25](../2025/sources/sk-guide-2025.txt), line 58210, confirms the same initial claimant,
unused-transfer permission and eligibility conditions. [F25](../138-senior-credit-rules/sources/sk-428-2025.txt)
and [S25](../138-senior-credit-rules/sources/sk-s2-2025.txt), p. 1 lines 1 and 6–13, confirm the numerical
continuity below. F25's non-refundable rate and received-transfer line are on p. 2.

| Parameter | 2024 official value | 2025 official value | Treatment |
| --- | --- | --- | --- |
| Initial claimant / unused transfer | Lower taxable income / SK(S2) | Same | Same rule shape |
| Per-child base; birth-year cutoff | 7015; 2006 or later | 7704; 2007 or later | Annual data; base rises 689 |
| BPA used in capacity | 18491 | 19491 | Annual data; rises 1000 |
| First bracket ceiling / S2 divisor | 52057 / .105 | 53463 / .105 | Annual ceiling; unchanged divisor |
| Second bracket ceiling / rates | 148734 / .125, then .145 | 152750 / .125, then .145 | Annual ceiling; unchanged rates |
| S2 prior-credit subtotal | SK428 line 30 | SK428 line 31 | Home renovation reappears in 2025; full subtotal caveat above |

No values were inferred by reversing 2025 indexation, and no secondary source was necessary. Every direct
parameter requested was sourced. The unresolved point is the absence of an explicit official tie-breaker;
the implementer/reviewer should preserve #92's documented interpretation without calling it a CRA election.

Independent child-only arithmetic for future targeted tests (one eligible child, other income only, all standard
personal credits enabled, no contribution or other prior-credit bases, recipient with sufficient remaining tax):

| Year | Lower-taxable-income donor | Capacity | Unused base to spouse | Receiver credit before final currency rounding |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 20000 | `20000 - 16065 = 3935` | `6094 - 3935 = 2159` | `2159 × .105 = 226.695` |
| 2024 | 20000 | `20000 - 18491 = 1509` | `7015 - 1509 = 5506` | `5506 × .105 = 578.13` |

These are independent applications of S2, not engine snapshots or estimated tax parameters. In any covered year,
donor taxable income equal to BPA yields a full child transfer; BPA plus one child base yields zero; one dollar
below that boundary yields a one-dollar base transfer. The implementer still needs separate golden cases and
targeted tests for each activated year/path, including partial/full/zero transfer, tied incomes, reversed spouse
ordering, no children, non-spouses and an upper-bracket donor. Preserve unrelated baselines and use the form's
bracket-tax equivalent above the first threshold. This research pass claims no behavioral verification of an
implementation that has not yet been made.
