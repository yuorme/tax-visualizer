# 2025–2026 year-diff verification (#77)

Data collector: Codex Sol (`gpt-6.2-sol`), effort `xhigh`.

The priority audit corrected the Newfoundland and Labrador child benefit in both years and annotated 19 fixed
values in the 2025–2026 comparison. Work stopped at the Yukon annual maximum because applying the correction
also requires changing a locked golden file outside the assigned files.

## Newfoundland and Labrador low-income tax reduction

Section 3 of NLR 18/26 sets the individual and spouse or dependant amounts at $997 and $557 for 2025, then
$842 and $563 for 2026. Form NL428 also shows the 2025 amounts and the 16% reduction over $23,928 for singles or
$40,460 for families. The $997 to $842 decrease is prescribed. The 2026 thresholds are provisional pending the
2026 return form. Applying the CRA's 1.1% provincial indexation gives `23,928 × 1.011 = 24,191.208` and
`40,460 × 1.011 = 40,905.06`. The existing whole-dollar values are $24,191 and $40,905. The YAML now states the
actual derivation. [NLR 18/26](../2026/sources/77-nl-low-income-reduction.txt),
[2025 NL428](../2025/sources/nl-childcare-credit.txt), [2026 T4032NL](../2026/sources/77-nl-2026-indexation.txt).

## Newfoundland and Labrador child benefit

Both years use the existing `nl-child-benefit-reduction` program. The July benefit-year schedule still applies
to current-year income in the calculator. The annual benefit is the positive remainder after subtracting the
applicable percentage of adjusted family net income above the published threshold from the annual maximum.

| Benefit year begins | Full benefit through | Rates for one, two and three children | Each child after the third |
| --- | ---: | --- | ---: |
| July 2025 | $17,397 | 16.10%, 33.18%, 51.51% | +19.71 pp |
| July 2026 | $20,397 | 10.61%, 21.86%, 33.94% | +12.98 pp |

NLR 9/24, s. 3 sets the 2025 rates. The unchanged 2025 annual maxima of $1,868, $1,980, $2,127 and $2,285
remain marked estimated because they were reconstructed from the CRA's rounded monthly amounts. NL's July 2025
policy manual separately places exhaustion around $28,990. NLR 16/26, ss. 1–2 raises the threshold by $3,000
and reduces the rates on July 1, 2026. The province publishes the exact 2026 cumulative annual maxima $1,888,
$3,890, $6,040 and $8,350. Subtracting adjacent totals yields the modelled additional amounts. The old $38,192
and $38,193 shared cutoffs are replaced by exhaustion at the income where each household's benefit reaches zero.
[2025 regulation](../2025/sources/77-nl-child-reduction-2025.txt), [T4114-25](../2025/sources/t4114-25.txt),
[2025 policy manual](../2025/sources/77-nl-child-maxima-2025.txt),
[2026 regulation](../2026/sources/77-nl-child-reduction-2026.txt),
[2026 annual maxima](../2026/sources/77-nl-child-maxima-2026.txt).

For a one-child household with $28,000 of wages, the $245 enhanced CPP deduction leaves $27,755 of net income.
The 2025 benefit is `1,868 − (27,755 − 17,397) × 0.161 = $200.3620`, down from $937.5483. In 2026 it is
`1,888 − (27,755 − 20,397) × 0.1061 = $1,107.3162`, down from $1,107.3805. With five children in 2025 the
maximum is $10,545 and the reduction is 90.93%, reaching zero at about $28,994. It is already zero throughout
the $37,000–$38,500 net-income range in the old invariant exception. The test reported the exception unused
before the entry was removed. [CRA 2025 CPP figures](../2025/sources/seniors-oas-q4.txt),
[CRA 2026 payroll guide](../2026/sources/77-nl-2026-indexation.txt).

### Locked results

An independent calculation used published benefit schedules and reconstructed net income from each scenario's
income components and the published CPP enhancement. It reproduced the old benefits and matched the new
benefits for the original inputs, each $100 marginal-income counterfactual and the investment-free inputs.
For a benefit change `d`, child and total benefits move by `d`, tax after benefits moves by `−d`, and the
marginal rate changes by `(d before the income increment − d after the increment) / 100`. The original snapshot
was reproduced first. The raw deltas were checked before the fixtures' four-decimal rounding.

| Year | NL cases changed | Numeric cells changed | Other provinces with changes |
| --- | ---: | ---: | ---: |
| 2025 | 17 | 172 | 0 |
| 2026 | 17 | 81 | 0 |

The two years change the same 17 scenario IDs. Scenario 4 exercises the one-child taper in each year. Scenario
36 exercises the excess-child rate in 2026 and the exhaustion floor in 2025. The yearly reference tests also
exercise the published one-, two-, three- and five-child schedules. The two-year golden diff contains only the
related benefit, net tax, average rate, marginal rate and investment-tax fields under NL.

## Fixed amounts in the priority audit

| Jurisdiction | Count | Evidence |
| --- | ---: | --- |
| AB | 2 | Section 44.2(2) excludes the $2,760 working floor from indexation. Section 30.2(4) fixes the $10 positive minimum. [Alberta Personal Income Tax Act](../2026/sources/ab-pita-act.txt) |
| NS | 4 | Section 35(4) sets $300 for the individual, $300 for a spouse or eligible dependant, $165 per other dependant and $15,000 as the reduction threshold. Section 22A excludes s. 35 from annual indexation. [Income Tax Act](../2026/sources/77-ns-income-tax-act.txt), [NS Finance](../2026/sources/77-ns-indexation.txt) |
| NT | 12 | The two T4114 editions publish identical tables and $30,000/$80,000 thresholds. NWT Finance gives the exact annual amounts. [NWT Finance](../2026/sources/77-nt-child-benefit.txt), [T4114-25](../2025/sources/t4114-25.txt), [T4114-26](../2026/sources/t4114-26.txt) |
| YT | 1 | Section 2 fixes the $35,000 threshold. Section 1 indexes the maximum benefit. [O.I.C. 2023/90](https://laws.yukon.ca/cms/images/LEGISLATION/SUBORDINATE/2023/2023-0090/2023-0090.pdf), [T4114-25](../2025/sources/t4114-25.txt), [T4114-26](../2026/sources/t4114-26.txt) |

The two T4114 editions confirm Nunavut's $22,065 threshold and the increase from $348 to $696 per child. The
threshold stays flagged because Nunavut Bill 4 indexes it for base taxation years after 2025. The same bill
removes the territorial workers' supplement from July 2026. T4114-25 and the pre-amendment formula confirm
that the 2025 schedule included it. Modelling the 2025 supplement would require its own program to apply an
earned-income phase-in and a child-count maximum before the combined benefit's income reduction.
[T4114-25](../2025/sources/t4114-25.txt), [T4114-26](../2026/sources/t4114-26.txt),
[Nunavut Bill 4](../2026/sources/77-nu-bill-4.txt).

## Scope blocker and remaining audit

Yukon Finance publishes $937 annually per child for July 2025 to June 2026. The model uses $936.96, twelve
times the rounded monthly payment. Correcting it changes the locked 2025 Yukon result for original other-income
scenario 154. At $46,815 family net income and two children, the published annual maximum gives
`2 × 937 − 0.05 × (46,815 − 35,000) = $1,283.25`, up from $1,283.17. The original other-income golden is
`tests/golden/other-income-original.json`, outside the allowed files. The exploratory edit was reverted after
that test failed. `fetch-source` received HTTP 403 from Yukon Finance and the King's Printer. The CRA editions
in the cache corroborate the threshold and the rounded monthly amount.
[Yukon Finance](https://yukon.ca/yukon-income-tax).

The current default `year-diff -- 2025` compares 2025 with 2024. Passing `2026` as the second argument compares
the two years named in the issue. The outputs below show the verified partial result. The remaining flags
outside the priority audit still need source verification.

- [2025 versus 2026](2025-vs-2026.txt) has 757 suspiciously unchanged amounts, down from 776, and 29 large changes.
  Six of the large changes are the verified NL individual tax reduction, child threshold and four taper rates.
- [Default 2025 versus 2024](2024-vs-2025.txt) has 683 suspiciously unchanged amounts and 86 large changes.
