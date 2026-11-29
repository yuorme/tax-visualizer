# #241 research: Nova Scotia spouse claimants, 2019–2024

Research date: 2026-11-28. Role: data-collector, research only. Class: Data.
Dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.

## Finding and implementation decision

**All six years support the same child-amount and low-income-reduction claimant structure as 2025.**
The lower-net-income spouse claims the child amount, including when that income is zero; spouses choose on a
net-income tie. Either spouse may claim the family reduction. Neither program permits an unused spouse transfer.
The reduction follows the provincial foreign tax credit (FTC). No new `program` id or claimant rule is needed.

The annual child maximum and all five reduction parameters are also unchanged across 2019–2025. The six
2019–2024 YAML files already contain the verified amounts and `family-low-income-reduction` program; the missing
piece is `claimants`. The blocks below use 2025's exact structure. Add the `claimants` mapping and retain or replace
the existing amount/reduction mappings; do not append duplicate YAML keys.

This note supplies evidence for the later implementation of [#241](https://github.com/yuorme/tax-visualizer/issues/241).
It changes no data, engine, tests or golden results. Scope follows the NS rows and extension seams in
[the #92 verification note](../92-claimant-rules.md#coverage-and-evidence).

## Source catalogue and effective periods

Every source below is an official CRA annual publication. `G`, `F` and `S` in the evidence tables mean that
year's 5003-PC guide, NS428 form and NS(S2) schedule, respectively. Links labelled “cache” point to the exact
text checked. Existing NS428 caches were reused; only missing guides and schedules were fetched. Each cache
records the original URL, retrieval date and SHA-256; each year's `INDEX.md` records the same metadata.

| Year | Effective calendar period for every parameter below | G: 5003-PC | F: NS428 | S: NS(S2) |
| --- | --- | --- | --- | --- |
| 2019 | 2019-01-01–2019-12-31 | [official][g19], [cache](../2019/sources/241-ns-guide.txt) | [official][f19], [cache](../2019/sources/provincial-5003-c.txt) | [official][s19], [cache](../2019/sources/241-ns-s2.txt) |
| 2020 | 2020-01-01–2020-12-31 | [official][g20], [cache](../2020/sources/241-ns-guide.txt) | [official][f20], [cache](../2020/sources/provincial-5003-c.txt) | [official][s20], [cache](../2020/sources/241-ns-s2.txt) |
| 2021 | 2021-01-01–2021-12-31 | [official][g21], [cache](../2021/sources/241-ns-guide.txt) | [official][f21], [cache](../2021/sources/provincial-5003-c.txt) | [official][s21], [cache](../2021/sources/241-ns-s2.txt) |
| 2022 | 2022-01-01–2022-12-31 | [official][g22], [cache](../2022/sources/241-ns-guide.txt) | [official][f22], [cache](../2022/sources/provincial-5003-c.txt) | [official][s22], [cache](../2022/sources/241-ns-s2.txt) |
| 2023 | 2023-01-01–2023-12-31 | [official][g23], [cache](../2023/sources/241-ns-guide.txt) | [official][f23], [cache](../2023/sources/provincial-5003-c.txt) | [official][s23], [cache](../2023/sources/241-ns-s2.txt) |
| 2024 | 2024-01-01–2024-12-31 | [official][g24], [cache](../2024/sources/241-ns-guide.txt) | [official][f24], [cache](../2024/sources/provincial-5003-c.txt) | [official][s24], [cache](../2024/sources/241-ns-s2.txt) |

These are verified tax-year applicability dates, not claims about the original enactment date. Child eligibility
is assessed monthly; the spouse claimant rule uses marital status at year end. The reduction election uses
December 31 marital status, with a deceased-spouse exception described below. There is no benefit-year or
mid-year rate split for these two programs in the six annual publications.

## Complete parameter inventory

Each value in this table applies separately to **every** effective period above. The following annual locator
tables give the source file, page and exact line/section for each field; no year is inferred from another year.
These are all fields under the requested 2025 `claimants`, `childAmount` and `lowIncomeReduction` mappings.

| YAML field or associated behavior | Value in each of 2019–2024 | Evidence location, resolved by year below |
| --- | --- | --- |
| `claimants.childAmount.claimant` | `lower-net-income` | G child section: lower net income, including zero |
| Child tie behavior; no separate YAML key | Spouses choose one claimant on equal net incomes | G child section: sentence immediately following lower-income rule |
| `claimants.childAmount.transfer` | `none` | S p. 1, lines 1–5; no child amount in the transferable pool |
| `childAmount.perChild` | `1200` dollars of credit base per full eligible year | G child section, maximum annual claim; F line 58230: eligible months × $100 |
| `childAmount.ages` | `under6` | G child section: age under six and residing with claimant on the first day of each claimed month |
| `claimants.lowIncomeReduction.claimant` | `minimum-household-tax` | G reduction section and F p. 3 opening election paragraph: either spouse may claim |
| `claimants.lowIncomeReduction.transferUnused` | `false` | F complete Part C, pp. 2–4: reduction reduces only elected claimant's tax, with no transfer line; S lines 1–5 exclude it |
| `claimants.lowIncomeReduction.order` | `after-foreign-tax-credit` | F FTC → tax after FTC → reduction subtraction, numbered below |
| `lowIncomeReduction.program` | `family-low-income-reduction` | F p. 3 calculation: family base less income-related reduction, floored at zero |
| `lowIncomeReduction.params.individual` | `300` dollars of tax reduction | F p. 3 basic reduction |
| `lowIncomeReduction.params.spouse` | `300` dollars; same amount for eligible dependant instead of spouse | F p. 3 spouse and eligible-dependant lines; their combined base with individual is capped at $600 |
| `lowIncomeReduction.params.child` | `165` dollars for each qualifying child, excluding the eligible-dependant child | F p. 3 dependent-child line; G dependent-child section |
| `lowIncomeReduction.params.rate` | `0.05` | F p. 3 applicable rate, printed 5% |
| `lowIncomeReduction.params.threshold` | `15000` dollars of adjusted family income | F p. 3 base amount, printed $15,000.00 |

`minimum-household-tax` and the program id are implementation names, not wording used by CRA. The guide permits
an election; the implementation compares legal whole claims to select the lower final household tax. This does
not authorize moving the reduction's unused balance, splitting its family base, or giving the child amount to
the higher-income spouse when incomes differ. Joint child/reduction elections on tied incomes already exist in
the 2025 implementation. No additional estimate is introduced by using those permitted elections historically.

The non-refundable child base is converted to tax at the first provincial rate, **8.79% in every year here**.
NS428 shows that percentage on p. 2 in 2019 and p. 1 in 2020–2024, and on the non-refundable-credit calculation
on p. 2. Thus a fully usable $1,200 base saves $105.48. This existing `brackets[0][1]` input needs no change.

### Annual guide and child-transfer evidence

Page numbers before parentheses are PDF page numbers, counted from the first sheet; parentheses give the printed
page number when different. “Child section” means line 58230 and its following claim instructions. “Reduction
section” means the Nova Scotia low-income tax reduction heading through its dependent-child instructions.

| Year | G child section: amount, age, income basis and tie election | G reduction section: election and family eligibility | S evidence for no child/reduction transfer |
| --- | --- | --- | --- |
| 2019 | pp. 4–5 (60–61); lower-income and tie sentences on p. 4, $1,200 annual maximum on p. 5 | pp. 8–9 (64–65); election on p. 8; dependent children born in 2001 or later on p. 9 | p. 1, lines 1–4 list age, pension, disability, tuition/education; line 5 adds only those lines |
| 2020 | p. 4 (40); lower-income/tie paragraph and $1,200 annual maximum | p. 7 (43); election and dependent children born in 2002 or later | p. 1, lines 1–5, same exhaustive pool |
| 2021 | p. 4 (36); lower-income/tie paragraph and $1,200 annual maximum | pp. 6–7 (38–39); election on p. 6; dependent children born in 2003 or later on p. 7 | p. 1, lines 1–5, same exhaustive pool |
| 2022 | p. 4 (36); lower-income/tie paragraph and $1,200 annual maximum | pp. 6–7 (38–39); election on p. 6; dependent children born in 2004 or later on p. 7 | p. 1, lines 1–5, same exhaustive pool |
| 2023 | p. 4; lower-income/tie paragraph and $1,200 annual maximum | pp. 6–7; election on p. 6; dependent children born in 2005 or later on p. 7 | p. 1, lines 1–5, same exhaustive pool |
| 2024 | p. 4; lower-income/tie paragraph and $1,200 annual maximum | p. 6; election and dependent children born in 2006 or later | p. 1, lines 1–5, same exhaustive pool |

All six G child sections state: “only the person with the lower net income (including zero income) can claim this
amount.” The next sentence explicitly lets spouses decide on equal net incomes. Every G reduction section
independently directs spouses to choose a claimant, without a lower- or higher-income priority. Each F p. 3 repeats
that election. S p. 1 is the complete transferable-amount schedule, so the exclusion evidence is its full pool,
read together with the guide's exclusive child claimant and F's complete reduction calculation.

### Annual form figures and calculation order

Every F has four pages. The child line is on p. 1, the monthly detail chart on p. 4, FTC on p. 2, and the complete
reduction calculation on p. 3. The 2019 form places taxable-income brackets on p. 2; later forms put them on p. 1.
Dollar figures and percentage labels can appear after the calculation text in the plain-text extraction.

| Year | Child base, p. 1 | Basic / spouse / eligible-dependant amounts, p. 3 | $165 child line, p. 3 | $15,000 threshold / 5% rate, p. 3 | FTC and reduction order; no unused transfer |
| --- | --- | --- | --- | --- | --- |
| 2019 | line 6, 58229 × $100 → 58230 | lines 59/60/61: $300 each; line 62 maximum $600 | line 63, born 2001 or later; excludes line 61 child | lines 66/68 | FTC 50 → balance 51 → carry 58 → reduction 70 → nonnegative balance 71 |
| 2020 | line 14, 58229 × $100 → 58230 | lines 65/66/67: $300 each; line 68 maximum $600 | line 69, born 2002 or later; excludes line 67 child | lines 72/74 | FTC 56 → balance 57 → carry 64 → reduction 76 → nonnegative balance 77 |
| 2021 | line 14, 58229 × $100 → 58230 | lines 68/69/70: $300 each; line 71 maximum $600 | line 72, born 2003 or later; excludes line 70 child | lines 75/77 | FTC 59 → balance 60 → carry 67 → reduction 79 → nonnegative balance 80 |
| 2022 | line 14, 58229 × $100 → 58230 | lines 68/69/70: $300 each; line 71 maximum $600 | line 72, born 2004 or later; excludes line 70 child | lines 75/77 | FTC 59 → balance 60 → carry 67 → reduction 79 → nonnegative balance 80 |
| 2023 | line 14, 58229 × $100 → 58230 | lines 68/69/70: $300 each; line 71 maximum $600 | line 72, born 2005 or later; excludes line 70 child | lines 75/77 | FTC 59 → balance 60 → carry 67 → reduction 79 → nonnegative balance 80 |
| 2024 | line 14, 58229 × $100 → 58230 | lines 68/69/70: $300 each; line 71 maximum $600 | line 72, born 2006 or later; excludes line 70 child | lines 75/77 | FTC 59 → balance 60 → carry 67 → reduction 79 → nonnegative balance 80 |

For spouses with `k` qualifying dependent children, the form calculation in each year is:

```text
family reduction = max(0, 300 + 300 + 165*k - 0.05*max(0, adjusted family income - 15000))
amount used = min(family reduction, elected claimant's provincial tax after FTC)
unused balance cannot reduce the other spouse's tax
```

For a single person, omit the spouse $300 unless an eligible-dependant amount is claimed; a child counted for
that $300 cannot also attract $165. This is existing `family-low-income-reduction` behavior. The formula's zero
floors are expressly printed on the form; no fitted formula or indexed amount is used.

## Ready-to-paste blocks by year

### 2019

Effective 2019-01-01–2019-12-31; evidence: 2019 rows above. Same shape as 2025; no new id.

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: false, order: after-foreign-tax-credit}
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 300, spouse: 300, child: 165, rate: 0.05, threshold: 15000}
```

### 2020

Effective 2020-01-01–2020-12-31; evidence: 2020 rows above. Same shape as 2025; no new id.

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: false, order: after-foreign-tax-credit}
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 300, spouse: 300, child: 165, rate: 0.05, threshold: 15000}
```

### 2021

Effective 2021-01-01–2021-12-31; evidence: 2021 rows above. Same shape as 2025; no new id.

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: false, order: after-foreign-tax-credit}
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 300, spouse: 300, child: 165, rate: 0.05, threshold: 15000}
```

### 2022

Effective 2022-01-01–2022-12-31; evidence: 2022 rows above. Same shape as 2025; no new id.

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: false, order: after-foreign-tax-credit}
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 300, spouse: 300, child: 165, rate: 0.05, threshold: 15000}
```

### 2023

Effective 2023-01-01–2023-12-31; evidence: 2023 rows above. Same shape as 2025; no new id.

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: false, order: after-foreign-tax-credit}
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 300, spouse: 300, child: 165, rate: 0.05, threshold: 15000}
```

### 2024

Effective 2024-01-01–2024-12-31; evidence: 2024 rows above. Same shape as 2025; no new id.

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: false, order: after-foreign-tax-credit}
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 300, spouse: 300, child: 165, rate: 0.05, threshold: 15000}
```

## Continuity with 2025 and scope limits

Compared with [2025 NS.yaml](../../../data/years/2025/provinces/NS.yaml), all fields in the inventory match exactly.
The 2025 official evidence is already cached:

- [5003-PC guide](../2025/sources/ns-guide-2025.txt), sections line 58230 and Nova Scotia low-income tax reduction.
- [NS428](../138-senior-credit-rules/sources/ns-428-2025.txt), child line 58230 on p. 1; FTC line 63 and family
  base lines 71–76 on p. 3; threshold/rate lines 80/82 and reduction lines 84–85 on p. 4.
- [NS(S2)](../138-senior-credit-rules/sources/ns-s2-2025.txt), p. 1, lines 1–5, the same transferable pool.

In 2025 the reduction's printed child birth-year cutoff advances to 2007, preserving age 18 or younger, and the
form layout changes. These are not program-shape changes. Changes to 2025's basic personal amount, spouse amount,
bracket thresholds and dividend credit affect how much tax a claimant can absorb, but they are separate data;
the implementer must retain each historical year's own values rather than copying the rest of 2025 NS.yaml.

The following eligibility details apply in every annual G source at the locations above. They are not additional
year-specific claimant parameters, and enabling `claimants` does not expand the existing household model:

- Child amount: NS residence at year end; qualifying child under six and living with claimant at the start of
  each claimed month; no duplicate monthly claim, line 58160 claim for that child, or children's special allowance
  for the claimed month. `perChild: 1200` represents a full eligible year; the guide states that maximum directly.
- Reduction: NS residence on December 31 and age at least 19, a spouse/common-law partner, or parenthood.
  The guides exclude a person confined to prison or a similar institution for over six months during the year
  who remains confined on December 31. They permit the claim on a deceased person's final return or their
  surviving spouse's return, and permit the spouse amount when the spouse died during the year.
- Reduction children: age 18 or younger at December 31, no spouse/common-law partner, not a parent, and living
  with the claimant or claimed as a dependant only by the claimant or spouse. Only one person claims each child;
  the eligible-dependant $300 and child $165 cannot both be claimed for the same child.

Adjusted family income is not always the sum of unadjusted line 23600 amounts. Each F adds UCCB/RDSP repayments,
subtracts UCCB/RDSP income, floors each person's adjusted amount at zero, then adds the two columns. The lines are
52–57 in 2019, 58–63 in 2020, 61–66 in 2021–2024, and 65–70 in 2025. The 2024 form adds an explicit parenthetical
instruction to retain a negative starting net income; 2025 retains it, while 2019–2023 do not print that
parenthetical. This does not change any claimant field above. The existing 2025 implementation passes modeled
family net income into this reduction and has no UCCB/RDSP inputs; these blocks preserve that existing coverage.
A future extension to those income adjustments must verify the historical treatment rather than treating this
spouse-claimant research as verification of every possible adjusted-income case.

**Estimates:** none. Every amount, age boundary, claimant rule and transfer/order conclusion above is supported by
the relevant annual official guide and completed form structure. No secondary sources were needed.
**Unsourced required parameters:** none. **Open questions blocking the claimant back-fill:** none.
There is no evidence of a missing program, unavailable election, different spouse claimant, or mid-year change
among 2019–2024 for the requested rules; existing ids and data express all six years.

[g19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5003-pc/5003-pc-19e.pdf
[g20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5003-pc/5003-pc-20e.pdf
[g21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5003-pc/5003-pc-21e.pdf
[g22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5003-pc/5003-pc-22e.pdf
[g23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5003-pc/5003-pc-23e.pdf
[g24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5003-pc/5003-pc-24e.pdf
[f19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-c/5003-c-19e.pdf
[f20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-c/5003-c-20e.pdf
[f21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-c/5003-c-21e.pdf
[f22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-c/5003-c-22e.pdf
[f23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-c/5003-c-23e.pdf
[f24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-c/5003-c-24e.pdf
[s19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-s2/5003-s2-19e.pdf
[s20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-s2/5003-s2-20e.pdf
[s21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-s2/5003-s2-21e.pdf
[s22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-s2/5003-s2-22e.pdf
[s23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-s2/5003-s2-23e.pdf
[s24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5003-s2/5003-s2-24e.pdf
