# #241 research: Nunavut child claimant and spouse transfers, 2019–2024

Research only; no data, engine, test or golden changes. Data class; Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Checked 2026-11-28 against each year's CRA 5014-PC guide, NU428 and NU(S2), using the caches below.

**All six years support 2025's existing child claimant/transfer structure.** When both spouses or common-law
partners qualify, the lower-net-income person makes the initial claim. The other person can receive the
unused base through NU(S2). Each eligible child contributes $1,200; the age condition is under 6 at any time
in the tax year. Add the same `claimants.childAmount` entry to each year; no new `program` id is needed.
No researched parameter needs `estimated: true`.

## Parameter values and effective periods

The four data fields read by the child allocation are listed explicitly for every year. These are calendar-year
income-tax rules, not July–June benefit rates. Effective periods below mean applicability to that year's return;
they do not assert the original legislative enactment date. Each guide's line 58230 section states the annual
age condition, initial claimant and transfer permission; each NU428 supplies the base, and each NU(S2) supplies
the transfer calculation. The source register gives their exact files and pages.

| Effective period (inclusive) | `claimants.childAmount.claimant` | `claimants.childAmount.transfer` | `childAmount.perChild` | `childAmount.ages` | Evidence |
| --- | --- | --- | --- | --- | --- |
| 2019-01-01–2019-12-31 | `lower-net-income` | `schedule-2` | `1200` | `under6` | [G19][g19], [N19][n19], [S19][s19] |
| 2020-01-01–2020-12-31 | `lower-net-income` | `schedule-2` | `1200` | `under6` | [G20][g20], [N20][n20], [S20][s20] |
| 2021-01-01–2021-12-31 | `lower-net-income` | `schedule-2` | `1200` | `under6` | [G21][g21], [N21][n21], [S21][s21] |
| 2022-01-01–2022-12-31 | `lower-net-income` | `schedule-2` | `1200` | `under6` | [G22][g22], [N22][n22], [S22][s22] |
| 2023-01-01–2023-12-31 | `lower-net-income` | `schedule-2` | `1200` | `under6` | [G23][g23], [N23][n23], [S23][s23] |
| 2024-01-01–2024-12-31 | `lower-net-income` | `schedule-2` | `1200` | `under6` | [G24][g24], [N24][n24], [S24][s24] |

The decisive wording in **each** guide's line 58230 section is: “person with the lower net income must make
the initial claim.” The paragraph then directs the other spouse to NU(S2) for the unused amount. NU(S2)
line 1, box 59000, takes the donor's NU428 line 58230 base; its final line transfers the unused base to
the recipient's NU428 line 58640. These locations establish `lower-net-income` and `schedule-2` directly.
NU428 line 58230 multiplies the child count at box 63710 by $1,200, establishing `perChild: 1200`.
The annual guide's first age condition establishes `ages: under6`.

All six guides also require the child to live with the claimant at year-end (or at death for a child who died
that year), exclude children receiving a Children's Special Allowances Act allowance, and prohibit this claim
if anyone claims that child at NU428 line 58160. The lower-income instruction applies when **both** partners
are eligible. These match the 2025 guide; this spouse-allocation back-fill does not expand the application's
existing child eligibility/counting model. See [#92's coverage and interpretation](../92-claimant-rules.md).

## Ready-to-paste data, in 2025's exact key structure

Use each block in its named year's `provinces/NU.yaml`. The `childAmount` line already exists and stays as
shown; insert `claimants` immediately above it. Merge the three official links from the corresponding source
register row into that file's existing `sources` list, reusing its NU428 link. No `program`, `params` or
estimate flag belongs in these entries.

2019:

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: schedule-2}
childAmount: {perChild: 1200, ages: under6}
```

2020:

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: schedule-2}
childAmount: {perChild: 1200, ages: under6}
```

2021:

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: schedule-2}
childAmount: {perChild: 1200, ages: under6}
```

2022:

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: schedule-2}
childAmount: {perChild: 1200, ages: under6}
```

2023:

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: schedule-2}
childAmount: {perChild: 1200, ages: under6}
```

2024:

```yaml
claimants:
  childAmount: {claimant: lower-net-income, transfer: schedule-2}
childAmount: {perChild: 1200, ages: under6}
```

## Transfer calculation and the annual inputs it reads

The claimant comparison uses **net** income. Separately, NU(S2) line 7 starts with the donor's **taxable**
income, line 26000, up to the year's first bracket ceiling. Above that ceiling it uses the donor's NU428
tax on taxable income divided by 4%. It does not simply subtract the basic personal amount from taxable
income above the first bracket. Every year's schedule explicitly states that division.

| Input | 2019 location | 2020–2024 location | Meaning for the child-only path |
| --- | --- | --- | --- |
| Transferable pool | NU(S2) lines 1–6 | NU(S2) lines 1–6 | Child base is line 1; sum the eligible transfer bases once at line 6 |
| Tax-equivalent base | NU(S2) line 7; NU428 line 46, p. 3 | NU(S2) line 7; NU428 line 8, p. 1 | Taxable income through the first ceiling; above it, bracket tax ÷ `0.04` |
| Basic personal base | NU(S2) line 8 includes NU428 box 58040 | NU(S2) line 8, NU428 box 58040 | Deduct the full applicable basic personal base |
| Contribution bases | NU(S2) line 8 includes NU428 boxes 58240, 58280, 58300, 58305 | NU(S2) line 9 takes NU428 line 24 (sum of those four boxes) | CPP/QPP credits from federal lines 30800 and 31000, and EI credits from lines 31200 and 31217 |
| Own tuition base | NU(S2) line 8 includes NU(S11) line 17 | NU(S2) line 10 takes NU428 box 58560 | Same claimed tuition base: 2019 NU(S11) line 17 explicitly goes to NU428 box 58560 |
| Donor capacity | NU(S2) line 9 | NU(S2) line 12 | Tax-equivalent base less the preceding deductions, floored at zero |
| Transferable remainder | NU(S2) line 10 → recipient NU428 box 58640, p. 1 | NU(S2) line 13 → recipient NU428 box 58640, p. 2 | Pool less donor capacity, floored at zero |
| Conversion to tax credit | NU428 line 32, p. 2 | NU428 p. 2: 2020 line 44; 2021–2024 line 47 | `0.04` times the ordinary non-refundable base, including received transfers |

Sources: [S19][s19]–[S24][s24], p. 1; [N19][n19]–[N24][n24], pages in the table; and
[2019 NU(S11), p. 2][s1119] ([cache](../2019/sources/241-nu-s11.txt)), line 17. The tuition cross-reference
is a form-layout change, not a different formula. The contribution entries are return amounts already
computed under each year's federal rules, not new NU contribution rates or maxima.

The following existing annual data feed the donor's bracket tax, basic credit and transfer conversion. They
are officially published figures, not amounts indexed or inferred for this note. Each row applies throughout
the same calendar-year period listed above. Bracket ceilings and marginal rates come from NU428's tax chart;
the first ceiling and 4% divisor also appear on NU(S2) line 7. Basic personal amounts are NU428 box 58040.

| Year | `brackets` ceilings in dollars, final ceiling infinite | Rates in the same order | `basicPersonalAmount` | Source and figure location |
| --- | --- | --- | --- | --- |
| 2019 | 45,414; 90,829; 147,667; ∞ | .04; .07; .09; .115 | 16,000 | [N19][n19] p. 2 Part B tax chart; p. 1 line 1; [S19][s19] line 7 |
| 2020 | 46,277; 92,555; 150,473; ∞ | .04; .07; .09; .115 | 16,304 | [N20][n20] p. 1 Part A tax chart and line 9; [S20][s20] line 7 |
| 2021 | 46,740; 93,480; 151,978; ∞ | .04; .07; .09; .115 | 16,467 | [N21][n21] p. 1 Part A tax chart and line 9; [S21][s21] line 7 |
| 2022 | 47,862; 95,724; 155,625; ∞ | .04; .07; .09; .115 | 16,862 | [N22][n22] p. 1 Part A tax chart and line 9; [S22][s22] line 7 |
| 2023 | 50,877; 101,754; 165,429; ∞ | .04; .07; .09; .115 | 17,925 | [N23][n23] p. 1 Part A tax chart and line 9; [S23][s23] line 7 |
| 2024 | 53,268; 106,537; 173,205; ∞ | .04; .07; .09; .115 | 18,767 | [N24][n24] p. 1 Part A tax chart and line 9; [S24][s24] line 7 |

For the currently modeled child-only scenarios, with no own tuition or other transferable bases, the
schedule reduces to the existing `unusedSpouseTransferBase` calculation in `src/engine/household.ts`:

```text
B = 1200 × eligible child count
r = 0.04
capacity = max(0, (donor bracket tax - full basic personal credit - contribution credits) / r)
unused child base = max(0, B - capacity)
recipient child transfer credit = unused child base × r, limited by recipient tax
```

Spouse/dependant, dividend and foreign tax credits are absent from NU(S2)'s capacity deductions. Do not use
the donor's final tax after those credits to decide the transfer. The child base belongs to one NU(S2) pool
with any applicable age, pension, disability and designated tuition bases (lines 1–6), not a separate capacity
calculation per base. The present senior path already shares capacity; this note does not back-fill senior,
disability or tuition features. See [the 2025 schedule][s25] for the same structure.

## Year differences, continuity and implementation cautions

| Year | Difference from 2025 relevant to this task | Implementation consequence |
| --- | --- | --- |
| 2019 | Same claimant, child amount and unused-base formula. NU428 places tax after credits; NU(S2) has 10 lines and consolidates capacity deductions on line 8. Its tuition reference is NU(S11) line 17. | Use the existing child claimant/`schedule-2` data. No new child program id. Translate form line references as above. |
| 2020 | Same claimant and formula. NU(S2) has the 2025 13-line layout. Annual bracket ceilings and basic amount differ. | Existing data express the differences; no new child program id. |
| 2021 | Same claimant, formula and 13-line layout; annual bracket ceilings and basic amount differ. | Existing data express the differences; no new child program id. |
| 2022 | Same claimant, formula and 13-line layout; annual bracket ceilings and basic amount differ. | Existing data express the differences; no new child program id. |
| 2023 | Same claimant, formula and 13-line layout; annual bracket ceilings and basic amount differ. | Existing data express the differences; no new child program id. |
| 2024 | Same claimant, formula and 13-line layout; annual bracket ceilings and basic amount differ. | Existing data express the differences; no new child program id. |

**2019/2020 tax-chart rounding:** the printed NU428 fixed tax additions above the first bracket are whole
dollars: 2019 p. 2 shows 1,817 / 4,996 / 10,111; 2020 p. 1 shows 1,851 / 5,091 / 10,303. Later forms print
cents. These are upstream bracket-tax presentation differences, not a change to the child claimant or NU(S2)
formula. The existing engine integrates the bracket rates continuously. For example, 45,414 × .04 = 1,816.56,
whereas the 2019 second-column addition is 1,817. An independent above-first-bracket form calculation should
state which convention it uses; do not silently change unrelated bracket-tax goldens in this back-fill.
Reproducing those printed additions exactly would require an additional bracket-tax representation, outside
these child claimant fields, rather than a new child `program` id. Sources: [N19][n19] p. 2 and [N20][n20] p. 1.

**Equal net incomes:** none of the six line 58230 sections supplies an express tie election or tie-breaker.
Continue to describe #92's comparison of the two whole claims by final household tax as the project's
interpretation of that silence, not an official quoted election. There is no newly unavailable historical
election and no year-specific tie parameter to add. The official `lower-net-income` value is sourced;
the interpretation is recorded here rather than labeling that sourced field an estimate.

**2024 → 2025 continuity:** [G24][g24] line 58230 agrees with the cached
[2025 guide](../2025/sources/nu-guide-2025.txt), the [official 2025 guide][g25] line 58230, and
`data/years/2025/provinces/NU.yaml`: lower net income initially, `schedule-2`, $1,200 and `under6`.
[S24][s24] and [S25][s25] retain lines 1 and 6–13 with the same deductions and floor-at-zero formula.
The first ceiling changes from 53,268 to 54,707 and the basic personal amount from 18,767 to 19,274;
4% stays unchanged. The remaining 2025 ceilings are 109,413 and 177,881, with marginal rates 7%, 9%, 11.5%.
Those 2025 values agree with [NU428 2025][n25] p. 1 and its
[existing cache](../138-senior-credit-rules/sources/nu-428-2025.txt). No mid-year claimant, base or transfer
change is stated in any of the six annual guides/forms; each supplies one rule for its calendar year.

For independent implementation checks, take one eligible child, zero contribution/tuition bases and a
recipient with enough remaining tax. A donor at basic personal amount + $600 has capacity $600 and unused
base $600: $24 of child credit is used by each spouse. The donor incomes are 16,600 / 16,904 / 17,067 /
17,462 / 18,525 / 19,367 for 2019–2024 respectively. At basic amount + $1,199, the unused base is $1;
at +$1,200 it is zero. These are documented arithmetic examples from the schedules, not estimated parameters
or engine snapshots. Implementation tests should also cover a full transfer, an above-first-bracket donor,
net versus taxable income ordering, equal net incomes, and donor dividend/foreign credits.

## Source register

All sources are CRA publications. Existing NU428 caches were reused; new extracts were fetched with
`npm run fetch-source -- <year> <url> 241-nu-<guide|s2|s11>`. Each year's `sources/INDEX.md` records the
original URL, fetch date and SHA-256. Page numbers below count PDF sheets; printed guide pages are also given.
The guide locator for all four data fields is its line 58230 section, including the eligibility bullets and
the paragraph after the eligible-dependant note.

| Year | 5014-PC guide: official file, cache, locator | NU428: official file, existing cache, locator | NU(S2): official file, cache, locator |
| --- | --- | --- | --- |
| 2019 | [5014-pc-19e.pdf][g19]; [241-nu-guide.txt](../2019/sources/241-nu-guide.txt); PDF p. 4, printed p. 60 | [5014-c-19e.pdf][n19]; [provincial-5014-c.txt](../2019/sources/provincial-5014-c.txt); p. 1 line 11/box 58230, transfer line 23; pp. 2–3 tax/credit calculation | [5014-s2-19e.pdf][s19]; [241-nu-s2.txt](../2019/sources/241-nu-s2.txt); p. 1 lines 1, 6–10 |
| 2020 | [5014-pc-20e.pdf][g20]; [241-nu-guide.txt](../2020/sources/241-nu-guide.txt); PDF p. 4, printed p. 40 | [5014-c-20e.pdf][n20]; [provincial-5014-c.txt](../2020/sources/provincial-5014-c.txt); p. 1 line 18/box 58230, p. 2 transfer line 36 | [5014-s2-20e.pdf][s20]; [241-nu-s2.txt](../2020/sources/241-nu-s2.txt); p. 1 lines 1, 6–13 |
| 2021 | [5014-pc-21e.pdf][g21]; [241-nu-guide.txt](../2021/sources/241-nu-guide.txt); PDF p. 4, printed p. 36 | [5014-c-21e.pdf][n21]; [provincial-5014-c.txt](../2021/sources/provincial-5014-c.txt); p. 1 line 18/box 58230, p. 2 transfer line 36 | [5014-s2-21e.pdf][s21]; [241-nu-s2.txt](../2021/sources/241-nu-s2.txt); p. 1 lines 1, 6–13 |
| 2022 | [5014-pc-22e.pdf][g22]; [241-nu-guide.txt](../2022/sources/241-nu-guide.txt); PDF p. 4, printed p. 36 | [5014-c-22e.pdf][n22]; [provincial-5014-c.txt](../2022/sources/provincial-5014-c.txt); p. 1 line 18/box 58230, p. 2 transfer line 36 | [5014-s2-22e.pdf][s22]; [241-nu-s2.txt](../2022/sources/241-nu-s2.txt); p. 1 lines 1, 6–13 |
| 2023 | [5014-pc-23e.pdf][g23]; [241-nu-guide.txt](../2023/sources/241-nu-guide.txt); PDF/printed p. 4 | [5014-c-23e.pdf][n23]; [provincial-5014-c.txt](../2023/sources/provincial-5014-c.txt); p. 1 line 18/box 58230, p. 2 transfer line 36 | [5014-s2-23e.pdf][s23]; [241-nu-s2.txt](../2023/sources/241-nu-s2.txt); p. 1 lines 1, 6–13 |
| 2024 | [5014-pc-24e.pdf][g24]; [241-nu-guide.txt](../2024/sources/241-nu-guide.txt); PDF/printed p. 4 | [5014-c-24e.pdf][n24]; [provincial-5014-c.txt](../2024/sources/provincial-5014-c.txt); p. 1 line 18/box 58230, p. 2 transfer line 36 | [5014-s2-24e.pdf][s24]; [241-nu-s2.txt](../2024/sources/241-nu-s2.txt); p. 1 lines 1, 6–13 |

No secondary sources or estimated inputs were needed. No requested amount, claimant or transfer parameter
remains unsourced. The interpretive limitation is the absence of an explicit equal-income rule; the printed
2019/2020 bracket additions are the separate calculation caution identified above. Independent review of this
research remains required before the implementing coder relies on it.

[g19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5014-pc/5014-pc-19e.pdf
[g20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5014-pc/5014-pc-20e.pdf
[g21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5014-pc/5014-pc-21e.pdf
[g22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5014-pc/5014-pc-22e.pdf
[g23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5014-pc/5014-pc-23e.pdf
[g24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5014-pc/5014-pc-24e.pdf
[n19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-19e.pdf
[n20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-20e.pdf
[n21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-21e.pdf
[n22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-22e.pdf
[n23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-23e.pdf
[n24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-24e.pdf
[s19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-19e.pdf
[s20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-20e.pdf
[s21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-21e.pdf
[s22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-22e.pdf
[s23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-23e.pdf
[s24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-24e.pdf
[s1119]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s11/5014-s11-19e.pdf
[g25]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/general-income-tax-benefit-package/nunavut/5014-pc.html
[n25]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-c/5014-c-25e.pdf
[s25]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s2/5014-s2-25e.pdf
