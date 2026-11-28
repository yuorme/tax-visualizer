# #241 research: NL reduction spouse claimants and transfers, 2019–2024

Research date: 2026-11-28. Role: data-collector, research only. Class: Data.
Dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.

## Finding and implementation decision

**All six years have the same spouse claimant, unused-transfer and FTC-order rules as 2025.** Either spouse
may elect to claim the family reduction; the other spouse may use the unused balance. Both the original and
transferred reduction follow the provincial foreign tax credit (FTC). Use the existing
`nl-low-income-reduction` program and the exact 2025 claimant mapping. No new program id or claimant rule is needed.

The five annual reduction parameters already in each 2019–2024 `NL.yaml` match that year's official NL428.
The implementation therefore adds `claimants` and retains those parameters. The blocks below include both mappings
for copying; replace or retain the existing `lowIncomeReduction`, rather than appending a duplicate YAML key.
Do not copy 2025's dollar amounts into earlier years.

This note supplies evidence for [#241](https://github.com/yuorme/tax-visualizer/issues/241), following the
[NL coverage and extension seams in #92](../92-claimant-rules.md#coverage-and-evidence).
It changes no data, engine, tests or golden results.

**2025 citation correction for the implementer:** the brief and #92 coverage table mention NL428 line 103.
In the [official 2025 NL428][f25], p. 4, line **103 is the income-related phaseout**; line **104 is the resulting
low-income reduction**. Lines 106–108 transfer the excess of line 104 over line 85, and the recipient uses line 86.
The existing [2025 form cache](../2025/sources/nl-childcare-credit.txt) confirms this. This is a locator correction,
not a different rule; update the #92 table during implementation.

## Source catalogue and effective periods

`G` means the year's official CRA 5001-PC guide; `F` means its NL428 form. All six forms were already cached and
were reused. Only missing guides were fetched, as `241-nl-guide.txt`. Each cache and its year's `INDEX.md` record
the original URL, retrieval date and SHA-256. The guides are archived HTML, so section names and cache text lines
are used instead of PDF pages. Form pages below count from the first PDF sheet.

| Year | Effective calendar period for every parameter below | G: 5001-PC guide | F: NL428 form |
| --- | --- | --- | --- |
| 2019 | 2019-01-01–2019-12-31 | [official][g19], [cache](../2019/sources/241-nl-guide.txt) | [official][f19], [cache](../2019/sources/provincial-5001-c.txt) |
| 2020 | 2020-01-01–2020-12-31 | [official][g20], [cache](../2020/sources/241-nl-guide.txt) | [official][f20], [cache](../2020/sources/provincial-5001-c.txt) |
| 2021 | 2021-01-01–2021-12-31 | [official][g21], [cache](../2021/sources/241-nl-guide.txt) | [official][f21], [cache](../2021/sources/provincial-5001-c.txt) |
| 2022 | 2022-01-01–2022-12-31 | [official][g22], [cache](../2022/sources/241-nl-guide.txt) | [official][f22], [cache](../2022/sources/provincial-5001-c.txt) |
| 2023 | 2023-01-01–2023-12-31 | [official][g23], [cache](../2023/sources/241-nl-guide.txt) | [official][f23], [cache](../2023/sources/provincial-5001-c.txt) |
| 2024 | 2024-01-01–2024-12-31 | [official][g24], [cache](../2024/sources/241-nl-guide.txt) | [official][f24], [cache](../2024/sources/provincial-5001-c.txt) |

These dates describe verified tax-year applicability, not the original enactment dates of the program or election.
Each annual guide uses December 31 residence and spouse status for this reduction, with the death exception below.
There is no benefit-year split or mid-year rate change in the requested rules in these annual publications.

## Complete parameter inventory

These are all fields read under the requested 2025 `claimants.lowIncomeReduction` and `lowIncomeReduction`
mappings. Every row applies separately in each effective period above; the annual tables locate the evidence
for each field. A dollar reduction is applied directly against tax, without multiplying it by the first bracket rate.

| YAML field | Value in 2019–2024 | Official evidence, located by year below |
| --- | --- | --- |
| `claimants.lowIncomeReduction.claimant` | `minimum-household-tax` | G reduction opening election paragraph; F p. 3 election paragraph |
| `claimants.lowIncomeReduction.transferUnused` | `true` | G unused-reduction sections; F p. 3 receipt line and p. 4 unused calculation |
| `claimants.lowIncomeReduction.order` | `after-foreign-tax-credit` | F p. 3 FTC precedes the receipt line and the original reduction on p. 4 |
| `lowIncomeReduction.program` | `nl-low-income-reduction` | F p. 4: individual/family base minus 16% of adjusted income over the applicable threshold |
| `lowIncomeReduction.params.individual` | Annual basic reduction in dollars, table below | F p. 4 basic reduction line, field 61870 |
| `lowIncomeReduction.params.family` | Annual spouse **or** eligible-dependant addition in dollars, table below | F p. 4 fields 61880/61890; G disallows claiming both additions |
| `lowIncomeReduction.params.rate` | `0.16` in every year | F p. 4 applicable rate, printed 16% |
| `lowIncomeReduction.params.thresholdIndividual` | Annual individual threshold in dollars, table below | F p. 4 threshold instruction when neither family addition is claimed |
| `lowIncomeReduction.params.thresholdFamily` | Annual family threshold in dollars, table below | F p. 4 threshold instruction when either family addition is claimed |

`minimum-household-tax` and the program id are implementation names. CRA permits spouses to elect one whole
initial claim; the existing implementation evaluates the permitted elections and selects the lower final household
tax. The rule does not require a lower-income or higher-income initial claimant, and needs no separate tie rule.
The recipient uses only the unused balance and enters zero for their own newly calculated family reduction.

### Annual guide evidence: election, transfer and eligibility

In every G, the named section is **Newfoundland and Labrador low-income tax reduction**. Each year's opening
election paragraph says spouses “need to decide who will claim this tax reduction”. The following sentence permits
the other spouse to claim the unused amount. The numbered receipt subsection and final unused-reduction subsection
then identify the form lines. These are direct annual statements, not continuations inferred from 2025.

| Year | G cache text: opening election and residence/death paragraphs | G receipt subsection | G spouse / eligible-dependant subsections | G final unused-reduction subsection |
| --- | --- | --- | --- | --- |
| 2019 | lines 503–509 | Line 73, lines 511–513 | Lines 83/84, lines 523–529: $474 instead of both additions | lines 531–535: calculate F lines 95–97; recipient line 73 |
| 2020 | lines 507–513 | Line 76, lines 515–517 | Lines 86/87, lines 523–529: $479 instead of both additions | lines 531–535: calculate F lines 96–98; recipient line 76 |
| 2021 | lines 508–514 | Line 79, lines 516–518 | Lines 89/90, lines 524–530: $481 instead of both additions | lines 532–536: calculate F lines 99–101; recipient line 79 |
| 2022 | lines 512–518 | Line 86, lines 520–522 | Lines 96/97, lines 528–534: $494 instead of both additions | lines 536–540: calculate F lines 106–108; recipient line 86 |
| 2023 | lines 401–407 | Line 86, lines 409–411 | Lines 96/97, lines 417–423: $523 instead of both additions | lines 425–429: calculate F lines 106–108; recipient line 86 |
| 2024 | lines 397–403 | Line 86, lines 405–407 | Lines 96/97, lines 413–419: $544 instead of both additions | lines 421–425: calculate F lines 106–108; recipient line 86 |

The spouse addition is available for a spouse/common-law partner on December 31, including a spouse who died
during that year. The alternative eligible-dependant addition requires a claim on NL428 line 58160 and no spouse
addition. A deceased resident's reduction may be claimed on their final return or their surviving spouse's return.
These provisions exist in all six G sources at the sections above, as they do in 2025. They are not new annual
claimant parameters, and these YAML blocks do not expand the app's existing household or final-return coverage.

### Annual form figures

Every entry below is printed on F p. 4. The maximum confirms that `family` is one addition, not one per child or
one for each spouse's return. The threshold line prints the family threshold first and the individual threshold
second. The 16% label can appear at the end of the page in the text extraction.

| Year | `individual`: basic line | `family`: spouse / eligible-dependant lines | `thresholdIndividual` / `thresholdFamily`: threshold line | `rate`: applicable-rate line | Printed maximum base |
| --- | --- | --- | --- | --- | --- |
| 2019 | $850: 82 | $474: 83 / 84 | $20,354 / $34,417: 87 | 16%: 89 | $1,324: 85 |
| 2020 | $859: 85 | $479: 86 / 87 | $20,537 / $34,727: 90 | 16%: 92 | $1,338: 88 |
| 2021 | $862: 88 | $481: 89 / 90 | $20,619 / $34,866: 93 | 16%: 95 | $1,343: 91 |
| 2022 | $886: 95 | $494: 96 / 97 | $21,196 / $35,842: 100 | 16%: 102 | $1,380: 98 |
| 2023 | $936: 95 | $523: 96 / 97 | $22,447 / $37,957: 100 | 16%: 102 | $1,459: 98 |
| 2024 | $974: 95 | $544: 96 / 97 | $23,390 / $39,551: 100 | 16%: 102 | $1,518: 98 |

### Annual form transfer and FTC order

F p. 3 contains the FTC, tax balance before reductions, election paragraph, incoming transfer and instruction to
zero the recipient's own reduction. F p. 4 contains the original reduction and outgoing unused calculation.
The following paths establish both `transferUnused: true` and `order: after-foreign-tax-credit` independently
for each year.

| Year | FTC → nonnegative balance after FTC → balance before reduction (p. 3) | Incoming unused transfer → remaining balance (p. 3) | Original reduction (p. 4); recipient must enter zero here | Outgoing unused calculation (p. 4) |
| --- | --- | --- | --- | --- |
| 2019 | 60 → 61 → 72 | 73 → 74 | 91 | 95 = 91; 96 = 72; 97 = max(0, 95 − 96) |
| 2020 | 63 → 64 → 75 | 76 → 77 | 94 | 96 = 94; 97 = 75; 98 = max(0, 96 − 97) |
| 2021 | 66 → 67 → 78 | 79 → 80 | 97 | 99 = 97; 100 = 78; 101 = max(0, 99 − 100) |
| 2022 | 73 → 74 → 85 | 86 → 87 | 104 | 106 = 104; 107 = 85; 108 = max(0, 106 − 107) |
| 2023 | 73 → 74 → 85 | 86 → 87 | 104 | 106 = 104; 107 = 85; 108 = max(0, 106 − 107) |
| 2024 | 73 → 74 → 85 | 86 → 87 | 104 | 106 = 104; 107 = 85; 108 = max(0, 106 − 107) |

For a couple, or a single person claiming the eligible-dependant addition, the formula is:

```text
R = max(0, individual + family - rate * max(0, adjusted family income - thresholdFamily))
```

For a single person without that addition, omit `family` and use `thresholdIndividual`. The original claimant
uses at most their tax balance after FTC and the intervening credits. Transfer `max(0, R - that balance)` once
to the other spouse; the recipient can reduce their own remaining tax only to zero. Do not transfer the entire
family maximum, claim two initial reductions, or count tax already removed by FTC as capacity to use the reduction.

As an independent arithmetic example for future tests, in 2024 adjusted family income of $40,000 gives
`1518 - 0.16 * (40000 - 39551) = 1446.16`. If the elected claimant's tax balance after FTC is $500 and the other
spouse's is $1,000, the claimant uses $500, transfers $946.16, and the recipient owes $53.84. The calculation uses
published parameters; these illustrative income/tax balances are not published examples or estimated data values.

## Ready-to-paste blocks by year

Each block uses 2025's exact key structure and the verified annual values. The effective dates and source
locations are the corresponding year rows above. All six retain the existing program id.

### 2019

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nl-low-income-reduction
  params: {individual: 850, family: 474, rate: 0.16, thresholdIndividual: 20354, thresholdFamily: 34417}
```

### 2020

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nl-low-income-reduction
  params: {individual: 859, family: 479, rate: 0.16, thresholdIndividual: 20537, thresholdFamily: 34727}
```

### 2021

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nl-low-income-reduction
  params: {individual: 862, family: 481, rate: 0.16, thresholdIndividual: 20619, thresholdFamily: 34866}
```

### 2022

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nl-low-income-reduction
  params: {individual: 886, family: 494, rate: 0.16, thresholdIndividual: 21196, thresholdFamily: 35842}
```

### 2023

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nl-low-income-reduction
  params: {individual: 936, family: 523, rate: 0.16, thresholdIndividual: 22447, thresholdFamily: 37957}
```

### 2024

```yaml
claimants:
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: after-foreign-tax-credit}
lowIncomeReduction:
  program: nl-low-income-reduction
  params: {individual: 974, family: 544, rate: 0.16, thresholdIndividual: 23390, thresholdFamily: 39551}
```

The implementing coder should add the corresponding official G URLs to each year's `sources`; the F URLs are
already present. These are verified rules and amounts, so none of these mappings needs `estimated: true`.

## Continuity with 2025 and differences by year

The [2025 data](../../../data/years/2025/provinces/NL.yaml) agrees with its
[cached guide](../2025/sources/nl-guide-2025.txt), reduction section and lines 86/96/97, and
[cached form](../2025/sources/nl-childcare-credit.txt), pp. 3–4. Its claim/transfer calculation has the same
numbered lines as 2022–2024. All nine fields in the inventory continue with only four annual dollar changes:

| Field | Verified 2024 | Verified 2025 | Continuity evidence on 2025 NL428 |
| --- | --- | --- | --- |
| `claimant` | `minimum-household-tax` | same | p. 3 election paragraph; 5001-PC reduction opening paragraph |
| `transferUnused` | `true` | same | pp. 3–4, lines 86 and 106–108 |
| `order` | `after-foreign-tax-credit` | same | p. 3 line 73 precedes 85/86; p. 4 line 104 |
| `program` | `nl-low-income-reduction` | same | p. 4 calculation at lines 95–104 |
| `individual` | $974 | $997 | p. 4 line 95 |
| `family` | $544 | $557 | p. 4 lines 96/97; line 98 maximum $1,554 |
| `rate` | 0.16 | same | p. 4 line 102, 16% |
| `thresholdIndividual` | $23,390 | $23,928 | p. 4 line 100 |
| `thresholdFamily` | $39,551 | $40,460 | p. 4 line 100 |

There is no missing program, unavailable election, different spouse priority or mid-year split in 2019, 2020,
2021, 2022, 2023 or 2024. Each year's amount changes are expressible as data. Renumbering across 2019–2022 does
not change the formula or transfer direction. Two adjacent differences need care, but no new claimant program id:

- **2019:** F p. 4 lines 92–94 add the temporary deficit reduction levy **after** the reduction. Its unused
  transfer still subtracts line 72, the balance before the reduction and levy, not final tax at line 94. The
  [2019 G levy section](../2019/sources/241-nl-guide.txt) requires taxable income over $50,000; the
  [2020 G “New for Newfoundland and Labrador for 2020” section](../2020/sources/241-nl-guide.txt) confirms the
  levy ended December 31, 2019. Keep the existing separate `additionalTax` program; this is not a reason to
  disable 2019's otherwise identical claimant election or transfer.
- **2019–2023 versus 2024/2025:** F p. 4 starts with net income from line 23600, adds UCCB/RDSP repayments,
  subtracts UCCB/RDSP income, floors each adjusted column at zero, and sums the columns. The input-to-total
  lines are 75–80 in 2019, 78–83 in 2020, 81–86 in 2021, and 88–93 in 2022–2025. The 2024/2025 starting
  line 88 adds an explicit instruction to retain a negative starting net income; 2019–2023 lack that
  parenthetical. This wording difference does not change the requested claimant or transfer fields.

The existing 2025 implementation supplies modeled family net income and has no UCCB/RDSP adjustment inputs.
These blocks preserve that coverage. A future extension for those adjustments or negative starting net income
must verify historical treatment separately; this note does not establish full adjusted-income support.
Other annual credits and tax rates affect a spouse's capacity to use the reduction but are separate parameters;
retain each year's own data.

**Estimates:** none. **Required parameters without an official source:** none. **Blocking open questions:** none.
No secondary sources were needed. This research supports the later implementation's independent tests and golden
verification; it does not itself activate historical claimant behavior.

[g19]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/archived-general-income-tax-benefit-package-2019/newfoundland-labrador/5001-pc/information-residents-newfoundland-labrador.html
[g20]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/archived-general-income-tax-benefit-package-2020/newfoundland-labrador/5001-pc/information-residents-newfoundland-labrador.html
[g21]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/archived-general-income-tax-benefit-package-2021/newfoundland-labrador/5001-pc/information-residents-newfoundland-labrador.html
[g22]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/archived-general-income-tax-benefit-package-2022/newfoundland-labrador/5001-pc/information-residents-newfoundland-labrador.html
[g23]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/archived-general-income-tax-benefit-package-2023/newfoundland-labrador/5001-pc.html
[g24]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/archived-general-income-tax-benefit-package-2024/newfoundland-labrador/5001-pc.html
[f19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-19e.pdf
[f20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-20e.pdf
[f21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-21e.pdf
[f22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-22e.pdf
[f23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-23e.pdf
[f24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-24e.pdf
[f25]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-25e.pdf
