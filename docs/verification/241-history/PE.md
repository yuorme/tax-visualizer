# #241 / #182 research: PE spouse claimants, 2019–2024

Data-collector research only. Class: Data. Dispatch model: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Scope: `claimants`, `childAmount` and `lowIncomeReduction` in PE's 2019–2024 data, compared with 2025.
No application data, formulas, tests or goldens change in this pass.

All six years support **2025's existing rule shape**: the lower-net-income spouse claims the young-child
amount, spouses choose at equal net incomes, unused child amounts do not transfer, either spouse may claim
the family low-income reduction, and its unused balance transfers before the provincial foreign tax credit
(FTC). Use the existing `family-low-income-reduction` program and claimant keys below; no new program ID is
needed. The missing historical claimant keys are a coverage gap, not a change in tax law at 2025.

## Evidence and effective dates

Sources are official CRA annual 5002-PC guides, PE428 forms and PE(S2) schedules. Existing PE428 extracts are
reused. Each new extract is named `241-pe-*`; its URL, retrieval date and original-file hash are in the
year's source index. PDF page numbers below count from the first sheet. Parentheses identify printed guide
page numbers when different. These are calendar-year return rules, not July-to-June benefit amounts.

| Year; annual applicability | Guide: child / reduction election / unused transfer | PE428 | PE(S2) |
| --- | --- | --- | --- |
| 2019; Jan 1–Dec 31 | [G19][g19]: PDF p. 4 (60), line 58230 / pp. 7–8 (63–64), reduction section / p. 8 (64), unused-reduction section ([cache][gc19]) | [F19][f19], pp. 1–4 ([cache][fc19]) | [S19][s19], p. 1, lines 1–5 ([cache][sc19]) |
| 2020; Jan 1–Dec 31 | [G20][g20]: PDF p. 4 (40), line 58230 / p. 7 (43), reduction and unused-reduction sections ([cache][gc20]) | [F20][f20], pp. 1–4 ([cache][fc20]) | [S20][s20], p. 1, lines 1–5 ([cache][sc20]) |
| 2021; Jan 1–Dec 31 | [G21][g21]: PDF p. 4 (36), line 58230 / p. 7 (39), reduction and unused-reduction sections ([cache][gc21]) | [F21][f21], pp. 1–4 ([cache][fc21]) | [S21][s21], p. 1, lines 1–5 ([cache][sc21]) |
| 2022; Jan 1–Dec 31 | [G22][g22]: PDF p. 4 (36), line 58230 / p. 7 (39), reduction and unused-reduction sections ([cache][gc22]) | [F22][f22], pp. 1–4 ([cache][fc22]) | [S22][s22], p. 1, lines 1–5 ([cache][sc22]) |
| 2023; Jan 1–Dec 31 | [G23][g23]: PDF p. 4, line 58230 / p. 6, reduction election / p. 7, unused-reduction section ([cache][gc23]) | [F23][f23], pp. 1–4 ([cache][fc23]) | [S23][s23], p. 1, lines 1–5 ([cache][sc23]) |
| 2024; Jan 1–Dec 31 | [G24][g24]: PDF p. 4, line 58230 / p. 7, reduction election / p. 8, unused-reduction section ([cache][gc24]) | [F24][f24], pp. 1–4 ([cache][fc24]) | [S24][s24], p. 1, lines 1–5 ([cache][sc24]) |

Annual applicability does not assert that every rule was newly enacted on January 1. Each guide verifies the
rule for that year's return. Both spouse claimant rules use marital status at the end of that calendar year;
the young-child entitlement separately counts eligible months. No within-year claimant-rule change appears
in any of these annual guides or forms.

### Parameters common to every year, 2019–2024

The guide and form IDs in this section refer to **each** year's row above, not an extrapolation from 2025.

| Exact YAML path | Value in every year | Official wording or figure location; interpretation |
| --- | --- | --- |
| `claimants.childAmount.claimant` | `lower-net-income` | G19–G24, line 58230: “lower net income (including zero income)”; the following equal-income sentence says “decide who will claim this amount”. This is net income, not gross or taxable income. A higher-income spouse cannot take the initial claim simply because the lower-income spouse has no tax. |
| `claimants.childAmount.transfer` | `none` | S19–S24, p. 1, lines 1–4 enumerate age, pension, disability and tuition/education amounts; line 5 totals only these. Line 58230 is absent. Together with the guide's exclusive lower-income claimant rule, this establishes no unused young-child transfer. This is an interpretation of the exhaustive transfer schedule, not an expressly quoted “no transfer” sentence. |
| `childAmount.perChild` | `1200` | G19–G24, line 58230, final maximum paragraph explicitly gives $1,200 per child annually. F19 p. 1, row 11; F20–F24 p. 1, row 18: line 58229 eligible months × $100 = line 58230. The $1,200 is a credit base, not $1,200 of tax savings. |
| `childAmount.ages` | `under6` | G19–G24, line 58230, monthly conditions: child under six and living with the claimant on the first day of the month. The guide also excludes duplicate monthly claims and months covered by a Children's Special Allowances Act allowance. |
| `claimants.lowIncomeReduction.claimant` | `minimum-household-tax` | G19–G24 reduction election sections; F19–F24 p. 3, paragraph immediately above the incoming-transfer line: spouses decide which one claims the family reduction. Neither spouse has income-based priority. The YAML value means the engine selects the legal election giving minimum final household tax; CRA permits the election but does not prescribe this optimization algorithm. |
| `claimants.lowIncomeReduction.transferUnused` | `true` | G19–G24 reduction sections expressly allow the other spouse to claim “any unused amount”. The PE428 outgoing-transfer calculation and incoming-transfer line are mapped below. Transfer this tax-dollar balance once; do not grant both spouses the original family entitlement. |
| `claimants.lowIncomeReduction.order` | `before-foreign-tax-credit` | F19–F24 pp. 3–4: both the incoming transferred reduction and the original claimant's reduction precede FTC. The unused balance subtracts tax before reduction/FTC, not tax after FTC. See exact line map below. |
| `lowIncomeReduction.program` | `family-low-income-reduction` | F19–F24 p. 4: add the family reductions, subtract 5% of positive adjusted family income above the year's base amount, floor at zero. Same formula shape as 2025. |
| `lowIncomeReduction.params.individual` | `350` | F19–F24 basic-reduction row, code 63370: $350; annual row numbers below. |
| `lowIncomeReduction.params.spouse` | `350` | F19–F24 spouse-reduction row, code 63390: $350. The alternative eligible-dependant row, code 63410, also gives $350, disallowing simultaneous spouse/eligible-dependant reductions. |
| `lowIncomeReduction.params.child` | `300` | F19–F24 dependent-child row: number at code 60999 × $300. G19–G24's corresponding section excludes a child already counted for the eligible-dependant reduction and permits one claimant per child. |
| `lowIncomeReduction.params.rate` | `0.05` | F19–F24 p. 4, applicable-rate row: 5%. The annual rate row and threshold are mapped below. |
| `lowIncomeReduction.params.threshold` | Varies; table below | F19–F24 p. 4, base-amount row, beside adjusted family income. All six amounts already agree with the current historical YAML. |

The lower-income child rule includes zero income, and the equal-income election is explicit in every guide.
The existing engine compares tied child elections jointly with legal family-reduction elections using final
household tax. This optimization and its deterministic tie convention are implementation choices within the
permitted elections, not estimated tax parameters. `transfer: none` concerns the child amount only; it does
not disable the distinct family-reduction transfer.

### Annual amounts and form locations

All values apply throughout the listed calendar tax year. Basic/spouse/child columns give PE428 row numbers;
the dollar values are $350/$350/$300 in every row. The credit-conversion rate is context for the child amount,
already supplied by that year's tax data, not another proposed claimant field.

| Year / form | Basic / spouse / dependent-child rows | Child born in or after (reduction) | Threshold / base row | 5% rate row | Child base / conversion-rate rows; rate |
| --- | --- | --- | --- | --- | --- |
| 2019 / F19 | 69 / 71 / 74 | 2001 | $17,000 / 79 | 81 | 11 (line 58230) / 33; 9.8% |
| 2020 / F20 | 73 / 75 / 78 | 2002 | $18,000 / 81 | 83 | 18 (line 58230) / 45; 9.8% |
| 2021 / F21 | 77 / 79 / 82 | 2003 | $19,000 / 85 | 87 | 18 (line 58230) / 49; 9.8% |
| 2022 / F22 | 77 / 79 / 82 | 2004 | $20,000 / 85 | 87 | 18 (line 58230) / 49; 9.8% |
| 2023 / F23 | 77 / 79 / 82 | 2005 | $20,750 / 85 | 87 | 18 (line 58230) / 49; 9.8% |
| 2024 / F24 | 75 / 77 / 80 | 2006 | $21,500 / 83 | 85 | 18 (line 58230) / 49; 9.65% |

The dependent-child reduction is for children aged 18 or younger on December 31, subject to the guide's
dependency conditions; its rolling birth-year cutoff does not create a new program shape. It is distinct
from the monthly under-six child credit. The guide also requires a dependent child to be unmarried/not in a
common-law partnership, not a parent, and resident with or claimed only by the taxpayer/their spouse.

### Transfer balance and calculation order

Every row below is read directly from that year's F19–F24 pp. 3–4. `T` means the original claimant's provincial
tax after non-refundable credits, dividend credit and applicable surtax/minimum-tax adjustments, before
either family reduction or FTC. `R` means the calculated family reduction, already floored at zero.

| Year | `T` row | Incoming spouse transfer | `R` row | Outgoing unused calculation | FTC row |
| --- | --- | --- | --- | --- | --- |
| 2019 | 60 | 61 receives spouse's 97 | 83 | 95–97: `max(0, line 83 - line 60)` | 85 |
| 2020 | 63 | 64 receives spouse's 99 | 85 | 97–99: `max(0, line 85 - line 63)` | 87 |
| 2021 | 67 | 68 receives spouse's 103 | 89 | 101–103: `max(0, line 89 - line 67)` | 91 |
| 2022 | 67 | 68 receives spouse's 103 | 89 | 101–103: `max(0, line 89 - line 67)` | 91 |
| 2023 | 67 | 68 receives spouse's 103 | 89 | 101–103: `max(0, line 89 - line 67)` | 91 |
| 2024 | 65 | 66 receives spouse's 101 | 87 | 99–101: `max(0, line 87 - line 65)` | 89 |

The original claimant uses `min(T, R)`; their unused balance is `max(0, R - T)`. The receiving spouse subtracts
the balance at the incoming-transfer row, floors their tax at zero, and sets their own `R` row to zero as
instructed immediately below that line. Both spouses then apply FTC later. Measuring unused reduction after
FTC would incorrectly manufacture transferable reduction; the form calculations rule this out in every year.

Adjusted family income in all six forms sums `max(0, net income + UCCB repayment - UCCB income)` for each
spouse: F19 lines 63–68; F20 lines 66–71; F21–F23 lines 70–75; F24 lines 68–73. These legacy UCCB
adjustments are unchanged in the 2025 form and are not a new claimant-rule difference. None of these blocks
adds household inputs for adjustments outside the app's existing income model.

The forms also contain $250 age reductions for each qualifying spouse aged 65 or older: F19 rows 70/72;
F20 rows 74/76; F21–F23 rows 78/80; F24 rows 76/78. These match 2025's separate
`seniorCredits.lowIncomeSenior` amount and age threshold. Historical senior-feature coverage is outside this
claimant back-fill; do not silently enable the broader senior feature by copying that separate object.

## Ready-to-paste blocks

Replace/merge the existing top-level keys; do not append duplicate `childAmount` or `lowIncomeReduction` keys.
Add the year's guide and PE(S2) source URLs from the evidence table to its existing `sources` list; keep its
PE428 source. These use 2025's exact key structure and preserve each historical amount. No `estimated` flags
are needed: the annual maximum, rates, amounts, elections and transfers are verified for each year.

### 2019

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: before-foreign-tax-credit}
# PE428 line 58230: $100 per eligible month; annual full-year under-6 approximation.
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 350, spouse: 350, child: 300, rate: 0.05, threshold: 17000}
```

### 2020

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: before-foreign-tax-credit}
# PE428 line 58230: $100 per eligible month; annual full-year under-6 approximation.
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 350, spouse: 350, child: 300, rate: 0.05, threshold: 18000}
```

### 2021

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: before-foreign-tax-credit}
# PE428 line 58230: $100 per eligible month; annual full-year under-6 approximation.
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 350, spouse: 350, child: 300, rate: 0.05, threshold: 19000}
```

### 2022

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: before-foreign-tax-credit}
# PE428 line 58230: $100 per eligible month; annual full-year under-6 approximation.
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 350, spouse: 350, child: 300, rate: 0.05, threshold: 20000}
```

### 2023

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: before-foreign-tax-credit}
# PE428 line 58230: $100 per eligible month; annual full-year under-6 approximation.
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 350, spouse: 350, child: 300, rate: 0.05, threshold: 20750}
```

### 2024

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: none}
  lowIncomeReduction: {claimant: minimum-household-tax, transferUnused: true, order: before-foreign-tax-credit}
# PE428 line 58230: $100 per eligible month; annual full-year under-6 approximation.
childAmount: {perChild: 1200, ages: under6}
lowIncomeReduction:
  program: family-low-income-reduction
  params: {individual: 350, spouse: 350, child: 300, rate: 0.05, threshold: 21500}
```

## Start date, continuity and implementation boundaries

The credit began **July 1, 2006**, not in 2019 or 2025. PEI's [Income Tax Act, subsection 9(5)][act], pp. 16–17,
defines the monthly base as starting “beginning with July of 2006” ([cached pages][act-cache]). It also defines
the lower-income eligible individual and an equal-income spouse's renunciation. This consolidated law is
used for the express start date; the six annual CRA guides establish the historical return rules separately.
No secondary source is relied on. The initial July-to-December limit is outside the six years in this brief.

For 2019–2023, the child conversion rate is 9.8% and the 10% surtax applies after dividends and before the
family reduction (F19 row 59; F20 row 62; F21–F23 row 66). For 2024 the rate is 9.65% and that surtax is absent
(F24 p. 3). Existing yearly `brackets` and `postDividendSurtax` data already express this. Preserve them;
neither difference calls for a new claimant or low-income-reduction program. A full-year child's maximum
credit before surtax is $117.60 in 2019–2023 and $115.80 in 2024, calculated as $1,200 times the annual rate.
These illustrative products are calculations, not additional YAML values or estimated parameters.

The [2025 guide][g25] ([cache][gc25]), [PE428][f25] ([cache][fc25]) and [PE(S2)][s25] ([cache][sc25]) confirm
continuity with 2024. PE428 incoming transfer remains line 66, original reduction line 87, FTC line 89, and
unused balance lines 99–101. The child base remains $100 per eligible month/$1,200 annually, lower-net-income
claimant with an election at equality, and no child transfer. Basic/spouse/child reductions remain
$350/$350/$300 and the phase-out remains 5%. Only the reduction threshold among the proposed block's values
changes: **$21,500 (2024) → $22,650 (2025)**. The child conversion rate separately changes 9.65% → 9.5%.
These match the current 2025 YAML exactly.

All six historical files already have the verified child base and reduction parameters but omit `claimants`.
Implement both claimant entries together and preserve the distinction between the child and reduction
elections. Useful independent cases include zero-income lower spouse/no child transfer; a lower spouse with
partial credit capacity; equal net incomes with different dividend/foreign credits; and a transferable
reduction with FTC that distinguishes pre-FTC capacity from final tax. Do not infer the child claimant from
the family-reduction claimant. This note does not authorize recapturing unrelated golden baselines.

The annual under-six child count remains the approximation documented in
[the original young-children note](../162-pei-young-children.md): it does not prorate births, sixth birthdays,
residence/custody changes or ineligible months. $1,200 is an officially published full-year maximum, so it is
not flagged as an estimated amount. Exact monthly eligibility would require additional inputs and behavior
in every year, including 2025, rather than a year-specific workaround here. Likewise, the guides' residency,
death, incarceration and detailed dependency eligibility conditions are not newly implemented by these keys.

**Estimates: none. Unsourced requested values: none. Open research questions: none within this brief.**
Independent review and the implementation's correctness tests/golden reconciliation remain separate work.

## Validation

`fnm exec --using=26 node scripts/check-docs.mjs`, `npm ci`, `npm run format` and `git diff --check` pass.
`npm run check` passed lint, typecheck, all **4,703 tests** (zero failures/skips) and the build. Its initial
Chromium launch was denied by the macOS sandbox; rerunning `npm run e2e` with escalation passed:
**62 pages, 391 states, 60 contrast scans**, including 375 px, 430 px and desktop in light and dark mode.

All six pasted YAML blocks parse, use the same claimant settings as 2025 and preserve the existing historical
child/reduction amounts. Every local evidence link resolves. Fresh downloads of all six PE428 PDFs match
their existing cached SHA-256 hashes; page-four figures were checked visually. The only index changes add
the 13 new source rows; all pre-existing index content is preserved. Merged current `origin/main` before
pushing, retaining the concurrent QC research/cache rows. That merge changed documentation only; the
application files tested above are unchanged. Documentation validation and `npm ci` were repeated after
the merge. Scope classification is `docs_only=false` because of the new `.txt` source extracts.

[g19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5002-pc/5002-pc-19e.pdf
[g20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5002-pc/5002-pc-20e.pdf
[g21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5002-pc/5002-pc-21e.pdf
[g22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5002-pc/5002-pc-22e.pdf
[g23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5002-pc/5002-pc-23e.pdf
[g24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5002-pc/5002-pc-24e.pdf
[f19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-19e.pdf
[f20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-20e.pdf
[f21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-21e.pdf
[f22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-22e.pdf
[f23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-23e.pdf
[f24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-24e.pdf
[s19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-19e.pdf
[s20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-20e.pdf
[s21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-21e.pdf
[s22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-22e.pdf
[s23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-23e.pdf
[s24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-24e.pdf
[gc19]: ../2019/sources/241-pe-guide.txt
[gc20]: ../2020/sources/241-pe-guide.txt
[gc21]: ../2021/sources/241-pe-guide.txt
[gc22]: ../2022/sources/241-pe-guide.txt
[gc23]: ../2023/sources/241-pe-guide.txt
[gc24]: ../2024/sources/241-pe-guide.txt
[fc19]: ../2019/sources/provincial-5002-c.txt
[fc20]: ../2020/sources/provincial-5002-c.txt
[fc21]: ../2021/sources/provincial-5002-c.txt
[fc22]: ../2022/sources/provincial-5002-c.txt
[fc23]: ../2023/sources/provincial-5002-c.txt
[fc24]: ../2024/sources/provincial-5002-c.txt
[sc19]: ../2019/sources/241-pe-s2.txt
[sc20]: ../2020/sources/241-pe-s2.txt
[sc21]: ../2021/sources/241-pe-s2.txt
[sc22]: ../2022/sources/241-pe-s2.txt
[sc23]: ../2023/sources/241-pe-s2.txt
[sc24]: ../2024/sources/241-pe-s2.txt
[act]: https://www.princeedwardisland.ca/sites/default/files/legislation/i-01-income_tax_act.pdf
[act-cache]: ../2019/sources/241-pe-act-young-child.txt
[g25]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/general-income-tax-benefit-package/prince-edward-island/5002-pc.html
[f25]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-c/5002-c-25e.pdf
[s25]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5002-s2/5002-s2-25e.pdf
[gc25]: ../2025/sources/pe-guide-2025.txt
[fc25]: ../138-senior-credit-rules/sources/pe-428-2025.txt
[sc25]: ../138-senior-credit-rules/sources/pe-s2-2025.txt
