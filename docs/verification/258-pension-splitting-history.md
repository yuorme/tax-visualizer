# Pension income splitting, 2019–2024 (#258)

Coverage is now **2019–2026**, all thirteen jurisdictions, for the domestic receipts already supported by
[#20](20-pension-splitting.md). Research checked 2026-11-28. Class: Normal; coder: Codex Sol
(`gpt-6.1-sol`), effort `xhigh`. This branch is stacked on #335, the OAS/CPP history implementation.

## Annual filing evidence

Every T1032 and Schedule Q below was downloaded with `npm run fetch-source`. The extracts preserve the URL,
retrieval date, publication metadata and original PDF SHA-256. The existing #196 guide extracts supply the
retirement-income eligibility charts and Quebec line 122 instructions; no current-year page substitutes for
an older year's form.

| Year | CRA joint election | Quebec separate election | Quebec donor born before January 1 | Eligibility evidence |
| --- | --- | --- | ---: | --- |
| 2019 | [T1032](2019/sources/258-t1032.txt), steps 2–4 | [Schedule Q](2019/sources/258-schedule-q.txt), part A | 1955 | [CRA guide p.17](2019/sources/196-fed-guide.txt), [Quebec guide p.30](2019/sources/196-qc-guide.txt) |
| 2020 | [T1032](2020/sources/258-t1032.txt), steps 2–4 | [Schedule Q](2020/sources/258-schedule-q.txt), part A | 1956 | [CRA guide p.13](2020/sources/196-fed-guide.txt), [Quebec guide p.31](2020/sources/196-qc-guide.txt) |
| 2021 | [T1032](2021/sources/258-t1032.txt), steps 2–4 | [Schedule Q](2021/sources/258-schedule-q.txt), part A | 1957 | [CRA guide p.32](2021/sources/196-fed-guide.txt), [Quebec guide p.31](2021/sources/196-qc-guide.txt) |
| 2022 | [T1032](2022/sources/258-t1032.txt), steps 2–4 | [Schedule Q](2022/sources/258-schedule-q.txt), part A | 1958 | [CRA guide p.32](2022/sources/196-fed-guide.txt), [Quebec guide p.21](2022/sources/196-qc-guide.txt) |
| 2023 | [T1032](2023/sources/258-t1032.txt), steps 2–4 | [Schedule Q](2023/sources/258-schedule-q.txt), part A | 1959 | [CRA guide p.32](2023/sources/196-fed-guide.txt), [Quebec guide pp.21–22](2023/sources/196-qc-guide.txt) |
| 2024 | [T1032](2024/sources/258-t1032.txt), steps 2–4 | [Schedule Q](2024/sources/258-schedule-q.txt), part A | 1960 | [CRA guide p.57](2024/sources/196-fed-guide.txt), [Quebec guide p.21](2024/sources/196-qc-guide.txt) |

All six years permit one federal election, in either direction, of at most **50%** of eligible pension income.
Both spouses must satisfy the form's residence and relationship conditions. A full-year, same-province couple
is the existing model contract; separation, death-year, part-year marriage and cross-province spouses remain
outside it. The recipient's age does not prevent an election. RPP lifetime pensions qualify at any donor age;
RRIF/LIF and RRSP annuities qualify at 65 or with eligible survivor status. Ordinary RRSP withdrawals, OAS and
CPP/QPP do not qualify federally. The federal pension-credit maximum stays $2,000 in every annual T1032.

Schedule Q's birth-date tests all mean **65 by December 31**, including for RPP lifetime pensions. The recipient
may be any age. Its line 20 base is line 122 less the specified rollovers, refunds and deductions; its line 22
maximum is 50%. Quebec line 122 includes the supported ordinary RRSP withdrawal. Elections independently
adjust federal lines 11600/21000 and Quebec lines 123/245. Pension cash stays with its payee. T1032 step 5 and
Schedule Q part B move withholding, which does not change this model's annual final liability; foreign dividend
withholding stays with the dividend recipient.

The younger recipient's pension-credit subset needs care. The 2019–2021 forms use longer recalculation notes;
the 2022–2024 forms explicitly spell out the survivor exception. This is a clarification for the supported
receipts, not a new statutory rule: archived [ITA 60.03(2)](2019/sources/258-ita-split.txt) preserves the donor's
pension/qualified-pension character, and [ITA 118(7)](2019/sources/258-ita-credit.txt) already includes survivor
RRIF/annuity receipts in qualified pension income. The subset has its own 50% cap. For $1,000 RPP plus $9,000
ordinary RRIF on the older donor's return, a $2,000 election gives a younger recipient a $500 qualifying incoming
base, rather than $200 pro rata or the full $2,000. Eligible survivor receipts retain their qualification.

There is no changed rule shape within these supported inputs. All six years use `t1032-pension-election` and
`quebec-schedule-q-election`. Annual pension-credit caps and Quebec's 15%/14% conversion were already verified
in [#196](196-history/README.md). No new program id or engine year branch is needed. The previous coverage gate
was the absence of annual `pensionSplitting` entries; adding the sourced entries enables the existing search.

## Search and input coverage

The search retains the one-dollar objective contract and the no-election fallback. Quebec uses its existing
joint bounds, including the older ordinal-child allowance and 2019 Schedule F line-248 deduction shape.
Historical inventory tests now recognize those configured programs and the absence of later senior supplements.
The bound must enclose the unrounded ledger at every tested point and rectangle. A singleton widened across
a childcare table cutoff can contain both credit branches, so its midpoint is not an exact ledger oracle.
The original 2025–2026 center assertions and raw enclosure assertions remain in place.

There are no new household income terms. #335 already registered the tax-free OAS payment in
`HouseholdTaxTerms`; both evaluators retain that entry. The one-time-payment bound tests now run the actual
2020 and 2021 data. Twelve historical brute-force domains add **11,532 cent pairs**, with OAS, foreign credits,
dividends, payroll, deductions and childcare, checking both the bound and the automatic one-dollar result.
The existing eligibility, recipient-credit and all-province no-worse/cash-conservation tests also run all six years.

The cache already serializes the complete federal/provincial rules and search input. Its isolated household-key
checks now run 2019–2026. Additional edits cover age, birth month, OAS, CPP/QPP, RRSP/other deductions, receipt
classification/survivor status, historical one-time-payment rules, the splitting cap and provincial rules.
Spending/driving remain outside the search key because they do not change an election's objective.

The 2021 `ontario-care-enhanced` path is exercised directly in the household's benefit-coordinate builder,
which the production search calls. It must register $22,500, $45,000 and $63,600 among the expanded CARE edges.
Two separate goldens verify the first edge: $8,000 allowed expenses at family CARE income $22,500 gives
`8,000 × .73 × 1.2 = $7,008`; transferring one cent from the negative-net donor gives $22,500.01 and
`8,000 × .71 × 1.2 = $6,816`. Removing enhanced CARE from household dispatch fails the coordinate test;
the mutation was run and killed, then the original source restored.

## Existing golden changes

Only six `features/senior-credits-history/<year>.json` files change: **222 cases, 432 numeric assertions**.
Every changed case is a couple with eligible RPP income. Inputs, assertion paths/counts and tolerances remain
locked. Broad `tests/golden/2019.json`–`2024.json` contain no typed eligible couple pensions and stay identical,
as do OAS-history and all 2025–2026 fixtures. All provinces absent from this table have zero changed cells.

| Year | AB cases / cells | SK cases / cells | MB cases / cells | ON cases / cells | QC cases / cells | Total cases / cells |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 0 / 0 | 2 / 4 | 4 / 4 | 0 / 0 | 12 / 36 | 18 / 44 |
| 2020 | 0 / 0 | 2 / 4 | 4 / 4 | 0 / 0 | 12 / 36 | 18 / 44 |
| 2021 | 0 / 0 | 2 / 4 | 4 / 4 | 0 / 0 | 12 / 36 | 18 / 44 |
| 2022 | 12 / 20 | 24 / 34 | 4 / 4 | 6 / 6 | 12 / 36 | 58 / 100 |
| 2023 | 12 / 20 | 24 / 34 | 4 / 4 | 0 / 0 | 12 / 36 | 52 / 94 |
| 2024 | 12 / 20 | 24 / 34 | 4 / 4 | 6 / 12 | 12 / 36 | 58 / 106 |

[check-existing.py](258-pension-splitting-history/check-existing.py) independently checks **every changed
assertion before and after**, using constants transcribed from the linked annual T1, worksheets, S2 and
Schedule B in the #196 notes. It imports neither production engine nor YAML. Observed elections are inputs to
this arithmetic, not proof of tax correctness. [audit-existing.ts](258-pension-splitting-history/audit-existing.ts)
collects the input/election/diff evidence against the parent into a temporary file; no cell list is committed.

The complete changed-rule groups and independent samples are:

- **S2 capacity and incoming pension credits, AB/SK/ON.** For a low-income RPP donor with elected amount `s`,
  capacity is `max(0, taxableAfterSplit − BPA)`, own pension is capped after subtracting `s`, and unused senior
  bases transfer after child bases consume capacity. The recipient also gets its own pension credit on `s`.
  In 2019 SK, the donor starts $1 above the $16,065 BPA. A $1 election exhausts capacity, increasing unused
  senior base $7,185 → $7,186. Together with $1 of recipient pension, applied relief rises
  `$754.425 → $754.635`. In 2022 AB, a $392 election leaves the donor's $1,526 provincial pension cap intact;
  `$5,521 + $1,526 = $7,047` still transfers, and the new recipient pension adds `$392 × .10 = $39.20`,
  so applied relief rises `$704.70 → $743.90`. The increased spouse base is a second consequence of that
  election; it explains why that complete-household choice saves money despite the federal bracket cost.
  In the 2022 Ontario federal-capacity case, unused federal base stays $1, while the $392 incoming pension
  changes recipient federal relief from `$1 × .15 = $.15` to `$393 × .15 = $58.95`.
- **Saskatchewan's shared child/senior pool, 2022–2024.** With child base `c`, senior bases `a` and capacity `k`,
  the child transfer is `max(0, c−k)` and senior transfer is `max(0, c+a−k)−max(0, c−k)`. This partitions one
  pool. In 2022, $6,303 of child base and the donor's initial $6,302 capacity leave $1 of unused child base.
  A $392 election reduces capacity to $5,910, so child transfer rises $1 → $393. Adjacent cases allocate the
  same reduction across both child and senior fields. The independent checker evaluates both together.
- **Manitoba's strict spouse-age condition, all six years.** At the old boundary, donor capacity equals the
  $3,728 age base, so no spouse-age base is allowed. Splitting reduces capacity below $3,728 and leaves a
  positive unused senior transfer. The younger spouse's family-age base becomes $2,065. The two adjacent
  capacities and both adult orders are retained. These changes are to that base assertion only.
- **Quebec's pool and unused spouse credit, all six years.** A $4,000 RPP initially supplies one retirement
  maximum. Splitting so both portions are below their individual caps supplies a combined `$4,000 × 1.25
  = $5,000` retirement base. The gain over the original cap is $2,147/$2,098/$2,061/$1,983/$1,789/$1,626
  in 2019–2024. Household income and age bases stay fixed, so the pool rises by that gain, with a floor at
  zero. For 2019's just-below-zero-pool case, `.1875 → 2,147.1875`, and usable credit becomes
  `2,147.1875 × .15 = $322.078125`. At the chosen $1,718.75 Schedule Q election, unused donor BPA credit is
  `(15,269 − 4,000 + 1,718.75) × .15 = $1,948.1625`, up from $1,690.35. These cases combine the retirement
  pool change and the line-431 transfer change; both are calculated independently at the same election.
  Exact selected amounts can differ by a cent with adult order while respecting the one-dollar optimum contract.

## New golden map and independent optima

[calculate.py](258-pension-splitting-history/calculate.py) writes the new **110-case** fixture from independently
transcribed annual brackets and Schedule F thresholds. It imports neither engine nor production data and
never rewrites existing fixtures. Eighteen cases run per historical year, plus the two 2021 CARE edge cases.

| Rule path / year group | Golden suffixes, repeated 2019–2024 unless stated |
| --- | --- |
| RPP before 65; RRIF/annuity at 65; survivor receipts before 65; binding half cap | `cap-*` |
| Non-survivor RRIF/annuity before 65 and ordinary withdrawal excluded federally | `excluded-*` |
| Both spouses eligible, reverse direction; zero tie retained | `both-reverse`, `zero-tie` |
| Quebec donor 64/65, independent election and ordinary withdrawal | `age-64-rppLifetime`, `age-65-rppLifetime`, `age-65-rrspWithdrawal` |
| Recipient 64/65 and the qualifying subset with existing own pension | `recipient-64-subset`, `recipient-65-subset` |
| Annual OAS recovery, 2021 taxable grant, independent provincial election | `oas-recovery` |
| Joint foreign-credit optimum; Quebec 15% through 2022 and 14% afterwards | `joint-ftc-explicit`, `joint-ftc-automatic` |
| Enhanced CARE credit cliff and household boundary registration, 2021 | `enhanced-care-0`, `enhanced-care-0.01` |

For the joint FTC example, the donor has $62,000 RPP, $10,000 foreign dividends and a $43,000 RRSP deduction;
the spouse has $10,000 other income and a $38,144.57 RRSP deduction. Personal/refundable credits are off.
Signed starting incomes are $29,000 and −$28,144.57; pension cash and $1,500 withholding are unchanged.
The first federal rate after Quebec abatement is `.15 × .835 = .12525`. Choosing federal $28,144.57 leaves
donor federal tax `$855.43 × .12525 = $107.1426075` with zero spouse federal tax.

Let `r` be Quebec's first rate. Schedule Q must reach
`q = 29,000 − (1,500 − 107.1426075) / r` for combined donor credit capacities to cover withholding.
For 2019, moving farther reaches the two-person $300 Schedule F plateau. For 2020–2024, donor Schedule F is
already capped and spouse Schedule F increases by one cent per dollar of `q`, making the first cent above the
credit crossover optimal. Moving federal income above $28,144.57 creates spouse tax faster than it can reduce
Schedule F; moving Schedule Q below the crossover creates uncovered donor tax faster than Schedule F falls.

| Year | Explicit federal | Explicit Schedule Q | Withholding plus Schedule F: independent minimum |
| --- | ---: | ---: | ---: |
| 2019 | 28,144.57 | 20,145.00 | 1,800.0000 |
| 2020 | 28,144.57 | 19,714.29 | 1,795.4429 |
| 2021 | 28,144.57 | 19,714.29 | 1,793.5429 |
| 2022 | 28,144.57 | 19,714.29 | 1,789.4929 |
| 2023 | 28,144.57 | 19,051.02 | 1,772.7102 |
| 2024 | 28,144.57 | 19,051.02 | 1,764.2102 |

Explicit goldens pin these amounts to the existing arithmetic precision. Automatic cases assert the independent
minimum through minimum + $1 and never worse than zero. Other tests retain the legal cap's cent floor,
recipient-age boundary, survivor exception, excluded public pensions and spouse requirement.

## Reproduce verification

```sh
python3 -B docs/verification/258-pension-splitting-history/calculate.py
fnm exec --using=26 node --import tsx docs/verification/258-pension-splitting-history/audit-existing.ts \
  origin/feat/199-oas-history > /tmp/258-elections.json
python3 -B docs/verification/258-pension-splitting-history/check-existing.py /tmp/258-elections.json
fnm exec --using=26 npm run check
fnm exec --using=26 npm run compare -- origin/feat/199-oas-history
```

Run `npm run year-diff -- <year>` under Node 26 for each year 2019–2024 as well. The annual election caps and
Quebec age threshold are intentionally unchanged/not indexed. Page coverage uses the configured 2019–2026
range, including the ledger tooltip; the browser exercises a 2019 pension couple at both mobile widths and
desktop, in light and dark mode. #335's history/notice implementation is left to its owning branch.
