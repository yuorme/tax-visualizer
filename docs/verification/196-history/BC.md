# BC age and pension credits (#196) and seniors' supplements (#220), 2019–2024

Research only; checked **2026-11-28**. Class: **Data**. Collector: **Codex Sol (`gpt-6.1-sol`), `xhigh`**.
Production YAML, engine, tests and goldens are unchanged. This note supplies the implementing coder's inputs;
it does not complete either issue. All money is CAD. Page numbers below count PDF sheets unless stated otherwise.
Each linked extract records the official URL, retrieval date and original-document SHA-256 in its header and
that year's `sources/INDEX.md`. Existing cached BC428s and worksheets are reused.

**Findings:** all six years' non-refundable credits fit the 2025 programs with published annual parameters.
The ordinary Senior's Supplement existed throughout 2019–2024, but its maxima rose on **April 1, 2021**.
Temporary recipient-based payments in 2020–2021 and the 2021 rate change cannot be represented by one
2025-style constant set of monthly maxima. Earlier nonmaximum rules and some reporting details remain qualified
below; published maxima must not be mistaken for proof of the whole historical formula.

## #196 — provincial age and pension credits

### Annual parameters and primary evidence

Every row applies to the **January 1–December 31 tax year named**. `minimumAge` is **65 at December 31**;
the birth-year condition is printed beside BC428 line 58080 and in the worksheet heading. `maximum` and
`threshold` below are credit bases and individual federal **net income, line 23600**. Each worksheet's page 1,
line 58080 calculation, prints **15%** and floors the result at zero. The pension maximum is **$1,000** in every
BC428 and every guide's line 58360 section. All are directly published, with no indexed estimates.

| Tax year / effective date | Age maximum | Age threshold | Birth year or earlier | Worksheet, page 1, line 58080 | BC428 figure locations | CRA provincial guide, pension section |
| --- | ---: | ---: | ---: | --- | --- | --- |
| 2019-01-01 | 4,791 | 35,660 | 1954 | [2019 worksheet](../2019/sources/provincial-5010-d.txt) | [2019 BC428](../2019/sources/provincial-5010-c.txt), pp.1–2 lines 2/18/33: age / pension / 5.06% | [2019 guide](../2019/sources/196-bc-guide.txt), p.4 (printed 60), line 58360 |
| 2020-01-01 | 4,910 | 36,552 | 1955 | [2020 worksheet](../2020/sources/provincial-5010-d.txt) | [2020 BC428](../2020/sources/provincial-5010-c.txt), pp.1–2 lines 10/29/45 | [2020 guide](../2020/sources/196-bc-guide.txt), p.4 (printed 40), line 58360 |
| 2021-01-01 | 4,964 | 36,954 | 1956 | [2021 worksheet](../2021/sources/provincial-5010-d.txt) | [2021 BC428](../2021/sources/provincial-5010-c.txt), pp.1–2 lines 10/29/48 | [2021 guide](../2021/sources/196-bc-guide.txt), p.4 (printed 36), line 58360 |
| 2022-01-01 | 5,069 | 37,730 | 1957 | [2022 worksheet](../2022/sources/provincial-5010-d.txt) | [2022 BC428](../2022/sources/provincial-5010-c.txt), pp.1–2 lines 17/36/55 | [2022 guide](../2022/sources/196-bc-guide.txt), p.4 (printed 36), line 58360 |
| 2023-01-01 | 5,373 | 39,994 | 1958 | [2023 worksheet](../2023/sources/provincial-5010-d.txt) | [2023 BC428](../2023/sources/provincial-5010-c.txt), pp.1–2 lines 17/36/55 | [2023 guide](../2023/sources/196-bc-guide.txt), p.4 (printed 4), line 58360 |
| 2024-01-01 | 5,641 | 41,993 | 1959 | [2024 worksheet](../2024/sources/provincial-5010-worksheet.txt) | [2024 BC428](../2024/sources/provincial-5010-c.txt), pp.1–2 lines 17/36/55 | [2024 guide](../2024/sources/196-bc-guide.txt), p.4 (printed 4), line 58360 |

The non-refundable credit rate is **5.06% in every year**, printed at the BC428 locations above; the existing
first provincial bracket already supplies it. Do not add a second rate under `seniorCredits`.
`provisionalRules: false` describes final filing documents, not a further monetary parameter.

For every year, the pension guide section says to use federal line 31400 or $1,000, whichever is less.
This supports `federal-pension-capped`: eligible pension income follows federal eligibility, including age and
survivor conditions, rather than a separate BC age test. The provincial guide also requires BC residence at
year-end. The separately dispatched federal history note (`docs/verification/196-history/FED.md`) owns federal
pension classification and elections; it was not yet on `origin/main` when checked. This research found no
additional BC election, claimant option or mid-year credit change in the six provincial packages.
Ordinary full-year, same-province spouses are the supported case; special returns are not implied complete.

The arithmetic is the same in every year:

```text
ageBase = ageAtDecember31 >= 65
  ? max(0, maximum - 0.15 * max(0, ownLine23600 - threshold)) : 0
pensionBase = min(1000, ownFederalLine31400)
creditDollars = 0.0506 * allowedCreditBase, limited by available provincial tax
```

Rounded worksheet zero-income cutoffs are explanatory endpoints, not extra parameters. For example, 2024's
printed $79,600 cutoff rounds the continuous zero at `41993 + 5641 / 0.15 = 79599.666…`.
This calculation is a check of the published formula, not an estimated YAML value.

### Unused amounts transferred from a spouse

All years use **`schedule2-unused-base`**, effective for the named full tax year. Each BC(S2), page 1, starts
with the spouse's age amount on line 1 and pension amount (maximum $1,000) on line 2, subtracts adjusted donor
tax capacity once, floors at zero, and transfers the result to BC428 line 58640. These are transfers of unused
credit bases; they are distinct from a pension-splitting election. BC(S2) requires eligibility for the equivalent
federal Schedule 2 claim and identifies special rules for spouses outside BC.

| Tax year | Official source / figure location | First-bracket ceiling used in donor capacity | Prior non-transferable bases subtracted |
| --- | --- | ---: | --- |
| 2019 | [2019 BC(S2)](../2019/sources/196-bc-s2.txt), lines 1–9 | 40,707 | Line 7: BPA and listed contribution/employment-related bases, plus BC(S11) line 10 |
| 2020 | [2020 BC(S2)](../2020/sources/196-bc-s2.txt), lines 1–12 | 41,725 | Lines 7–10: BC428 line 58040 + line 26 + line 58560 |
| 2021 | [2021 BC(S2)](../2021/sources/196-bc-s2.txt), lines 1–12 | 42,184 | Lines 7–10: BC428 line 58040 + line 25 + line 58560 |
| 2022 | [2022 BC(S2)](../2022/sources/196-bc-s2.txt), lines 1–12 | 43,070 | Lines 7–10: BC428 line 58040 + line 33 + line 58560 |
| 2023 | [2023 BC(S2)](../2023/sources/196-bc-s2.txt), lines 1–12 | 45,654 | Lines 7–10: BC428 line 58040 + line 33 + line 58560 |
| 2024 | [2024 BC(S2)](../2024/sources/196-bc-s2.txt), lines 1–12 | 47,937 | Lines 7–10: BC428 line 58040 + line 33 + line 58560 |

Below the ceiling, donor capacity begins with taxable income; above it, use provincial bracket tax divided
by **5.06%**, then subtract the listed prior bases. The existing annual brackets and personal/contribution
data provide these inputs; no new `seniorCredits` field is needed. Tuition/disability are outside the current
modeled credit pool. The 2019 schedule's explicit full age amount below $35,660 is algebraically identical to
the age calculation. Later line renumbering and reorganized subtotals do not require a new `program` id.

### Ready-to-paste credit YAML

Append the appropriate block to that year's BC file. Keep its existing sources and add the corresponding
guide and BC(S2) URLs from the linked cache headers. All six blocks use 2025's exact key structure.

2019:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4791, threshold: 35660, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2020:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4910, threshold: 36552, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2021:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4964, threshold: 36954, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2022:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5069, threshold: 37730, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2023:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5373, threshold: 39994, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2024:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5641, threshold: 41993, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

### 2024 → 2025 continuity

The [2025 worksheet](../2025/sources/seniors-bc-worksheet.txt), page 1, changes age maximum **5,641 → 5,799**
and threshold **41,993 → 43,169**. Age 65 and the 15% taper remain. The
[2025 BC428](../2025/sources/seniors-bc428.txt), pages 1–2, retains the **$1,000 pension cap** and **5.06%**
credit rate. These match `data/years/2025/provinces/BC.yaml`; none of 2026's later rate change belongs here.
No new credit program id is required for 2019–2024.

## #220 — provincial seniors' supplements

### Published monthly maxima and effective dates

The ordinary **Senior's Supplement existed in all six years**. `single` includes a pensioner whose spouse
receives neither OAS nor Allowance. `couple` means **per pensioner**, not the household total; it also supplies
the older spouse's maximum in a GIS/Allowance couple. `allowance` is the younger Allowance spouse's maximum.
Every linked one-page rate sheet places these figures in its **Seniors Supplement** row, in that column order.
The OAS/GIS rows and combined guaranteed totals are separate federal amounts and must not be copied as BC cash.

| Calendar period | `single` | `couple` per adult | `allowance` | Official source and figure location |
| --- | ---: | ---: | ---: | --- |
| 2019-01-01–2019-12-31 | 49.30 | 60.25 | 49.83 | [January 2019 rate sheet](../2019/sources/196-bc-supplement-january.txt), p.1, effective January 1 |
| 2020-01-01–2020-12-31, ordinary amount | 49.30 | 60.25 | 49.83 | [October 2020 rate sheet](../2020/sources/196-bc-supplement-october.txt), p.1, effective October 1; January 2021 sheet confirms continuation into 2021 |
| 2021-01-01–2021-03-31, ordinary amount | 49.30 | 60.25 | 49.83 | [January 2021 rate sheet](../2021/sources/196-bc-supplement-january.txt), p.1, effective January 1 |
| 2021-04-01–2021-12-31 | 99.30 | 110.25 | 99.83 | [April 2021 rate sheet](../2021/sources/196-bc-supplement-april.txt), p.1, **effective April 1**, updated May 26 |
| 2022-01-01–2022-12-31 | 99.30 | 110.25 | 99.83 | [January 2022 rate sheet](../2022/sources/196-bc-supplement-january.txt), p.1, effective January 1 |
| 2023-01-01–2023-12-31 | 99.30 | 110.25 | 99.83 | [April 2023 rate sheet](../2023/sources/196-bc-supplement-april.txt), p.1, effective April 1 |
| 2024-01-01–2024-12-31 | 99.30 | 110.25 | 99.83 | [July 2024 rate sheet](../2024/sources/196-bc-supplement-july.txt), p.1, effective July 1, including its 75+ table |

The period labels combine the dated sheets and continuity between them; they do not claim an October/April/July
sheet itself prints January's effective date. The province's [2021 audit](../2020/sources/196-bc-covid-review.txt),
PDF page 10 (printed 8), footnote 2, independently identifies April 2021 as the permanent increase.
No other ordinary maximum change was found in 2019–2024. The sheet dates are quarterly federal-rate updates,
not annual indexation of the BC maxima. The 2024 sheet explicitly retains the same BC cash for age 75+.

### Income, claimant and payment rules

The [July 29, 2020 official FAQ](../2021/sources/196-bc-supplement-faq.txt), pages 1–3, establishes automatic
payment based on federal OAS/GIS or spousal Allowance; no separate application; prior-year income with certain
current-year income-loss adjustments through Service Canada; BC residence and a six-month permitted absence.
Pages 2–3 also cover confirmation before retroactive reassessment and partial-OAS applicants. Federal benefit
eligibility is a prerequisite, not proof that everyone with positive GIS receives positive provincial cash.

The [July 2024 detailed table](../2024/sources/196-bc-income-tables.txt), page 1, specifies **income for GIS
purposes**, as determined by Service Canada. The rate is based on the federal GIS/Allowance received, not
directly on tax-return net income. Accordingly, use that year's federal GIS income definitions, earnings
exemptions, deductions, benefit periods and payment bands; do not introduce a BC taper on line 23600.
No new BC earnings exemption or independent age threshold appears in the 2025 BC parameter structure.
The 2025 model's use of current income to proxy historical entitlement remains an estimated modeling convention.

There are material timing qualifications:

- **2019–April 2021:** [Employment and Assistance Regulation s.64](../2019/sources/196-bc-supplement-law.txt),
  PDF pages 60–61 (printed 54–55), makes eligibility begin the month **after** GIS eligibility. It permits
  delayed first payments to cover the shorter of the elapsed eligible period and **12 calendar months**.
  The archived consolidation is February 1–April 30, 2021; the official
  [point-in-time section history](https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/263_2002_pit#section64)
  shows s.64 unchanged until repeal. The July 2020 FAQ, page 2, independently says payment starts the month
  following the first federal benefit payment.
- **May 1, 2021:** [B.C. Reg. 108/2021](../2021/sources/196-bc-supplement-repeal.txt), commencement and
  Appendix 1 s.3, repeals s.64. This is a change of administrative/legal basis; the supplement continues under
  provincial policy. It is not program abolition, and the higher maxima already took effect April 1.
- **From the policy's August 24, 2021 effective date:** the
  [Eligibility section](../2021/sources/196-bc-supplement-policy.txt) starts entitlement the month following
  receipt of federal notification. Do not assume that date is identical to federal entitlement or cash receipt.
  An intervening May–August first-claim transition is not fully specified in the located historical evidence.
- **July 1, 2023:** the same policy's Retroactive Payments and Adjustments section documents reassessment
  and adding underpayments to the following regular payment. This does not establish a new maximum or taper.

The 2025 engine starts ordinary BC cash in the first positive GIS month and has no notification/arrears inputs.
That is an explicit estimate in the existing implementation, not the historical statutory start rule. For ongoing
full-year recipients, timing is immaterial. Exact new-claim/retroactive modeling requires a distinct timing-capable
program/schema shape; do not insert historical year checks into `bc-senior-supplement`.

### Minimum, mixed-couple protection and reporting: published versus inferred

| 2025 key | Historical value / status | Effective date and official figure location |
| --- | --- | --- |
| `minimum` | **1** directly published for July 2024; **1 estimated** when carried back to 2019–2023 or earlier 2024 months | [July 2024 detailed table](../2024/sources/196-bc-income-tables.txt), pp.3/5/7/9–10, last positive rows; no earlier detailed table located |
| `allowanceProtection` | **100 estimated**, including 2024; derived offset, not a published parameter | Same table, pp.5/9: at income $4,576–$4,607.99, both-pensioner amount is $9.25 and older mixed-couple amount $109.25; difference $100. The older amount stays $110.25 through $4,575.99. Historical carry-back remains unverified |
| `reporting.kind` | **t5007**, official policy | [Individual Case Administration](../2019/sources/196-bc-t5007-policy.txt), T5007 Tax Slips, effective **February 25, 2019**; explicitly includes Senior's Supplement, says non-taxable but relevant to credit eligibility |
| `reporting.exemptThrough` | **500**, directly published as a slip-issuance threshold; historical recipient non-reporting treatment is an **estimated carry-back** | Same 2019-effective section says slips issued above $500. [Later client guidance](../21-provincial-supplements/sources/bc-tax-slip.txt), pp.1–2, questions 4/7, explicitly exempts reporting at $500 or less, but concerns **2025** receipts |

The $100 derivation reproduces the 2025 model's mixed-couple offset; it must retain `estimated: true`.
It is not a newly published $100 income exemption. The 2024 $1 floor is a printed payment, so that observation
itself is not estimated. Extending it to unobserved earlier periods is an assumption and must be labeled.
The detailed table's earlier row endpoints have band-specific widths: do not replace them with an annual
straight-line taper or transplant July 2024 income cutoffs into earlier federal GIS years.

The distinction between issuance and recipient reporting matters: the 2019 policy alone does **not** prove
the full `exemptThrough` behavior. Do not present the historic $500 non-reporting exception as independently
verified. Above the threshold, the later client guidance specifies lines **14500 and 25000**; this is social
assistance affecting net-income-tested amounts, not taxable pension income. Receipt-year arrears are included
in that year's reporting. The dated historical recipient instructions remain unlocated.

### 2020–2021 temporary payments and required rule shapes

These were additional payments to Senior's Supplement recipients; none should be folded into `single`,
`couple` or `allowance` before applying the ordinary GIS reduction.

| Calendar months | Additional cash per qualifying recipient per month | Official publication / section | Implementation consequence |
| --- | ---: | --- | --- |
| 2020 April–December | 300 | [April 2 announcement](../2020/sources/196-bc-covid-start.txt), emergency supplement paragraph; [August 17 extension](../2020/sources/196-bc-covid-extension.txt), payment dates through December; [official audit](../2020/sources/196-bc-covid-review.txt), PDF p.10 / printed p.8 | Separate recipient-triggered temporary cash; annual maximum $2,700 is `9 × 300`, not a higher ordinary maximum |
| 2021 January–March | 150 | [December 8, 2020 announcement](../2021/sources/196-bc-recovery.txt), backgrounder headed **$150-monthly B.C. Recovery Supplement**, automatic addition to January–March cheques | Separate recipient-triggered temporary cash; maximum $450 is `3 × 150` |

The temporary crisis/recovery components do not exist in 2019 or 2022–2024: **omit their YAML in those years**.
The ordinary supplement continues throughout. The broad BC Recovery Benefit is a separate general-population
benefit, not this $150 recipient supplement.

Current `bc-senior-supplement` has one set of constant monthly parameters and no effective-month periods,
temporary recipient addition or timing parameter. Consequently:

- **2019:** the lower ordinary maxima are expressible as data under the existing id, subject to the explicitly
  estimated historical floor/offset/reporting and first-claim limitations.
- **2020:** ordinary maxima alone fit the id, but complete calendar-year cash needs a **new temporary-payment
  program id** with active months 4–12 and eligibility linked to actual provincial supplement receipt.
- **2021:** use a **new period-aware ordinary program id** (or another distinct schema/program shape), with
  old maxima in months 1–3 and new maxima in months 4–12. Add a separate temporary-payment id for months 1–3.
  An annual weighted maximum is invalid for recipients who qualify for only part of the year or lose an amount
  to the monthly GIS reduction. Do not add two existing-id entries: both would pay twelve months.
- **2022–2024:** ordinary steady-state cash fits the 2025 shape; no monetary rule change was identified.
  2023's retroactive processing instruction needs no new id for an ongoing full-year entitlement approximation.

The public temporary-payment announcements establish amounts and recipient linkage, but the located sources
do not fully resolve their T5007 treatment, eligibility cutoffs for new/retroactive recipients or interaction
with other emergency benefits in mixed households. A complete 2020–2021 implementation must resolve these or
state a narrower supported case. There is deliberately no misleading complete annual supplement YAML for them.

### Ready-to-paste ordinary supplement YAML, with explicit estimates

These blocks preserve 2025's exact keys and its disclosed approximation. They are copyable for ongoing recipients
if the historical assumptions below are accepted; earlier nonmaximum rules are **not independently verified**.
Add source URLs from the linked annual rate-sheet headers, plus the relevant detailed-table/policy headers.
No published maximum is marked as an invented estimate; the entry-level flag covers derived/assumed behavior.

2019:

```yaml
seniorSupplements:
  - program: bc-senior-supplement
    name: BC Senior's Supplement
    params:
      single: 49.3
      couple: 60.25
      allowance: 49.83
      allowanceProtection: 100
      minimum: 1
    # Estimated: $100 inferred from July 2024 mixed-couple rows; $1 floor carried backward.
    # $500 recipient exemption carried backward from 2025; current income proxies prior GIS income.
    # First-positive-GIS-month timing omits the historical one-month wait and arrears.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 500
```

2022, 2023 and 2024 each use this block. For January–March 2021 the published ordinary maxima are the 2019
values; from April 2021 they are the values below, but existing keys cannot select between those periods.
For 2020 the 2019 block describes only the ordinary component; it omits the additional temporary payments.

```yaml
seniorSupplements:
  - program: bc-senior-supplement
    name: BC Senior's Supplement
    params:
      single: 99.3
      couple: 110.25
      allowance: 99.83
      allowanceProtection: 100
      minimum: 1
    # Estimated: $100 inferred from July 2024 mixed-couple rows; $1 floor assumed before that table.
    # $500 recipient exemption carried backward from 2025; current income proxies prior GIS income.
    # First-positive-GIS-month timing omits federal notification and arrears processing.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 500
```

### Independent arithmetic and 2024 → 2025 continuity

For a recipient eligible throughout the calendar year with zero GIS-assessable income, the published ordinary
maxima imply these checks. These are transparent arithmetic, not engine snapshots or new estimated parameters:

| Year | Single ordinary | Both-pensioner couple ordinary | Mixed GIS/Allowance couple ordinary | Additional temporary cash, if qualifying throughout its active months |
| --- | ---: | ---: | ---: | --- |
| 2019 | `12 × 49.30 = 591.60` | `24 × 60.25 = 1,446.00` | `12 × (60.25 + 49.83) = 1,320.96` | None |
| 2020 | 591.60 | 1,446.00 | 1,320.96 | `9 × 300 = 2,700` per qualifying recipient |
| 2021 | `3 × 49.30 + 9 × 99.30 = 1,041.60` | `2 × (3 × 60.25 + 9 × 110.25) = 2,346.00` | `3 × 110.08 + 9 × 210.08 = 2,220.96` | `3 × 150 = 450` per qualifying recipient |
| 2022–2024 | `12 × 99.30 = 1,191.60` | `24 × 110.25 = 2,646.00` | `12 × (110.25 + 99.83) = 2,520.96` | None |

At July 2024's $984–$1,007.99 single income band, the official detailed table page 2 gives **$58.30/month**;
twelve identical eligible months would be **$699.60**. Near zero, page 3 gives **$1** at $2,256–$2,279.99.
Page 9 gives the mixed-couple plateau and $100 offset calculation recorded above. These are useful independent
correctness/boundary cases; use the historical federal tables before applying the observations across quarters.

The [July 2025 sheet](../2025/sources/seniors-bc-supplement.txt), page 1, retains **99.30 / 110.25 / 99.83**.
Those equal 2024's amounts and the 2025 production YAML. The 2024 detailed table supports the same $1 floor
and inferred $100 offset as the 2025 implementation. Reporting is still `t5007` with the later documented $500
exception; the caveat is verification of the earlier recipient exception, not a found 2024–2025 change.

### Outstanding implementation questions

1. Obtain earlier detailed supplement tables or official calculation instructions to verify the historical
   $1 floor, mixed-couple offset and nonmaximum bands. No official publication located explicitly names a
   $100 protection parameter; this remains an inference even in 2024/2025.
2. Decide whether #220 covers the temporary recipient supplements. Omitting them must be an explicit scope
   decision; complete 2020–2021 provincial senior cash cannot silently omit $2,700/$450 per eligible recipient.
   Confirm their reporting and new/retroactive-recipient details before implementing that path.
3. Verify the historical recipient-side $500 reporting exception and resolve exact start/arrears timing if the
   implementation promises first-year cash. The 2025 approximation may be retained only with its estimate label.

No secondary figures were used. Credit parameters and ordinary supplement maxima are fully sourced.
The unresolved items concern formula/administrative details; no values were fabricated to fill those gaps.
