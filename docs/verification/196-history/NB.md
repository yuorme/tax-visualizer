# New Brunswick senior credits (#196) and supplements (#220), 2019–2024

Research only, 2026-11-28. Class: Data. Collector: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
No application data, engine code, tests or golden expectations change in this pass.

**Implementation findings:** all six years use the 2025 age, pension and unused-credit-transfer programs.
The regular seniors' benefit existed throughout, at $400 through 2024 before its temporary supplement.
The temporary $200 payments associated with the 2023 and 2024 benefit rounds were both paid in **2024**.
The first needs a different eligibility history from the ordinary 2024 payment; a single annual parameter
cannot describe the complete 2024 calendar-year benefit. Also, new CRA-authored evidence contradicts the
2025 data's estimated T5007 classification of the regular benefit. See #220 below before copying that field.

Scope is the existing 2025 ordinary full-year-resident household and supported domestic pension receipts.
Year-end ages apply to the tax credits. Actual prior-year federal-benefit receipt applies to the supplement.
The [federal research](FED.md) supplies pension classification and federal transfer eligibility; this note
does not reproduce federal credit amounts. Relevant earlier work is
[#17](../17-senior-credits.md), [#138](../138-senior-credit-rules.md) and
[#21, NB section](../21-provincial-supplements.md#new-brunswick).

## #196: provincial age and pension credits

### Sources and exact figure locations

Existing CRA guide, NB428 and worksheet caches were checked and reused. Each extract's header gives the
official original URL, retrieval date and original SHA-256. New Schedule NB(S2) caches complete the evidence.
PDF page numbers below count sheets from one; printed guide page numbers appear in parentheses.

| Tax year | CRA provincial guide: general credit rules / line 58360 pension rule | NB428: age / pension / credit rate | Worksheet: age formula | Schedule NB(S2): transfer formula |
| --- | --- | --- | --- | --- |
| 2019 | [241-nb-guide.txt](../2019/sources/241-nb-guide.txt), pp.3 (59) / 4 (60) | [provincial-5004-c.txt](../2019/sources/provincial-5004-c.txt), p.1 lines 2/15; p.2 line 31 | [provincial-5004-d.txt](../2019/sources/provincial-5004-d.txt), p.1, line 58080 and calculation lines 1–7 | [196-nb-s2.txt](../2019/sources/196-nb-s2.txt), p.1 lines 1–9 |
| 2020 | [241-nb-guide.txt](../2020/sources/241-nb-guide.txt), pp.3 (39) / 4 (40) | [provincial-5004-c.txt](../2020/sources/provincial-5004-c.txt), p.1 lines 10/25; p.2 line 43 | [provincial-5004-d.txt](../2020/sources/provincial-5004-d.txt), p.1, line 58080 and calculation lines 1–7 | [196-nb-s2.txt](../2020/sources/196-nb-s2.txt), p.1 lines 1–12 |
| 2021 | [241-nb-guide.txt](../2021/sources/241-nb-guide.txt), pp.3 (35) / 4 (36) | [provincial-5004-c.txt](../2021/sources/provincial-5004-c.txt), p.1 lines 10/25; p.2 line 46 | [provincial-5004-d.txt](../2021/sources/provincial-5004-d.txt), p.1, line 58080 and calculation lines 1–7 | [196-nb-s2.txt](../2021/sources/196-nb-s2.txt), p.1 lines 1–12 |
| 2022 | [241-nb-guide.txt](../2022/sources/241-nb-guide.txt), pp.3 (35) / 4 (36) | [provincial-5004-c.txt](../2022/sources/provincial-5004-c.txt), p.1 lines 10/25; p.2 line 46 | [provincial-5004-d.txt](../2022/sources/provincial-5004-d.txt), p.1, line 58080 and calculation lines 1–7 | [196-nb-s2.txt](../2022/sources/196-nb-s2.txt), p.1 lines 1–12 |
| 2023 | [241-nb-guide.txt](../2023/sources/241-nb-guide.txt), pp.3 / 4 | [provincial-5004-c.txt](../2023/sources/provincial-5004-c.txt), p.1 lines 10/25; p.2 line 46 | [provincial-5004-d.txt](../2023/sources/provincial-5004-d.txt), p.1, line 58080 and calculation lines 1–7 | [196-nb-s2.txt](../2023/sources/196-nb-s2.txt), p.1 lines 1–12 |
| 2024 | [241-nb-guide.txt](../2024/sources/241-nb-guide.txt), pp.3 / 4 | [provincial-5004-c.txt](../2024/sources/provincial-5004-c.txt), p.1 line 10; p.2 lines 28/48 | [provincial-5004-worksheet.txt](../2024/sources/provincial-5004-worksheet.txt), p.1, line 58080 and calculation lines 1–7 | [196-nb-s2.txt](../2024/sources/196-nb-s2.txt), p.1 lines 1–12 |

For direct original examples, see CRA's
[2019 NB428](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-c/5004-c-19e.pdf),
[2024 guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5004-pc/5004-pc-24e.pdf),
[2024 worksheet](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-d/5004-d-24e.pdf) and
[2024 NB(S2)](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5004-s2/5004-s2-24e.pdf).

### Complete parameter inventory and effective dates

Every key in each YAML block below applies from January 1 through December 31 of its named tax year.
These are final annual filing publications, supporting `provisionalRules: false` throughout.
All dollar amounts here are **credit bases**, not tax-dollar refunds. No numeric credit parameter is estimated.

| Effective tax year | `minimumAge` | `maximum` age base | `threshold` own net income | `reductionRate` | Pension `maximum` | Published age zero-claim income | Source figure location |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2019-01-01–2019-12-31 | 65 | 5,012 | 37,311 | 0.15 | 1,000 | Over 70,725 | Worksheet p.1 opening bullets, age line 5; NB428 p.1 born-in-1954 gate; guide p.4 line 58360 |
| 2020-01-01–2020-12-31 | 65 | 5,107 | 38,019 | 0.15 | 1,000 | 72,066 or more | Worksheet p.1 opening bullets, age line 5; NB428 p.1 born-in-1955 gate; guide p.4 line 58360 |
| 2021-01-01–2021-12-31 | 65 | 5,158 | 38,400 | 0.15 | 1,000 | 72,787 or more | Worksheet p.1 opening bullets, age line 5; NB428 p.1 born-in-1956 gate; guide p.4 line 58360 |
| 2022-01-01–2022-12-31 | 65 | 5,282 | 39,321 | 0.15 | 1,000 | 74,535 or more | Worksheet p.1 opening bullets, age line 5; NB428 p.1 born-in-1957 gate; guide p.4 line 58360 |
| 2023-01-01–2023-12-31 | 65 | 5,615 | 41,799 | 0.15 | 1,000 | 79,233 or more | Worksheet p.1 opening bullets, age line 5; NB428 p.1 born-in-1958 gate; guide p.4 line 58360 |
| 2024-01-01–2024-12-31 | 65 | 5,878 | 43,763 | 0.15 | 1,000 | 82,950 or more | Worksheet p.1 opening bullets, age line 5; NB428 p.1 born-in-1959 gate; guide p.4 line 58360 |

The age formula uses the claimant's line 23600 income, not family income or taxable income:

```text
ageBase = age >= 65 ? max(0, maximum - .15 * max(0, ownNetIncome - threshold)) : 0
pensionBase = min(1000, same-year federal line 31400 pension credit base)
```

For example, the 2019 worksheet says “$37,311 or less, enter $5,012”; its calculation line 5 shows 15%.
The other five worksheets print their corresponding figures in the same locations. The published whole-dollar
cutoffs are reference figures, not extra YAML parameters. The continuous formula reaches zero at
`threshold + maximum / .15`: 70,724⅓; 72,065⅔; 72,786⅔; 74,534⅓; 79,232⅓; 82,949⅔, respectively.
These independently calculated boundaries are not estimates of any input.

The guide's line 58360 instructions in **each** year cap the federal line 31400 base at $1,000 and restrict
the provincial pension credit to NB residents at year-end. Thus `pension.program: federal-pension-capped`
matches 2025. RPP lifetime income qualifies at any age; RRIF and RRSP annuity receipts require age 65 at
year-end or the qualifying survivor condition; ordinary RRSP withdrawals do not qualify. These classifications
are inherited from the same-year federal calculation documented in
[FED.md](FED.md#pension-eligibility-each-calendar-year-20192024).
OAS, GIS and CPP/QPP are not eligible pension-credit receipts. There is no new provincial election or extra
age gate on the already eligible federal base.

### Unused spouse transfers and existing tax inputs

All six NB(S2)s permit unused age and pension bases at lines 1/2, and require eligibility for the corresponding
federal S2 transfer. They include disability and tuition at lines 3/4; those remain separate existing claims.
Do not transfer the donor's cash pension or net income. Use the donor's own age and tapered age base, and
the recipient's tax capacity. There is no recipient pension-cap limit on the transferred pool.
For the ordinary supported household with no disability/tuition claims:

```text
pool = donorAgeBase + donorPensionBase
equivalentIncome = donorTaxableIncome                         if <= firstBracketLimit
                 = donorProvincialBracketTax / creditRate    otherwise
capacity = max(0, equivalentIncome - donorBPA - designatedPriorBases - donorTuitionUsed)
unusedBase = max(0, pool - capacity)
recipientRelief = creditRate * unusedBase, limited by recipient non-refundable tax capacity
```

| Effective tax year | Existing first bracket / credit rate | BPA, NB428 line 58040 | S2 equivalent-income input | S2 prior-base and tuition subtraction |
| --- | --- | ---: | --- | --- |
| 2019 | 42,592 / 9.68% | 10,264 | Line 6: taxable income, or NB428 line 45 ÷ 9.68% | Line 7: NB428 lines 58040, 58240, 58280, 58300, 58305 plus NB(S11) line 12; subtract at line 8 |
| 2020 | 43,401 / 9.68% | 10,459 | Line 6: taxable income, or NB428 line 8 ÷ 9.68% | Lines 7–10: NB428 line 58040 + subtotal 23 + line 58560; subtract at line 11 |
| 2021 | 43,835 / 9.4% | 10,564 | Line 6: taxable income, or NB428 line 8 ÷ 9.4% | Lines 7–10: NB428 line 58040 + subtotal 23 + line 58560; subtract at line 11 |
| 2022 | 44,887 / 9.4% | 11,720 | Line 6: taxable income, or NB428 line 8 ÷ 9.4% | Lines 7–10: NB428 line 58040 + subtotal 23 + line 58560; subtract at line 11 |
| 2023 | 47,715 / 9.4% | 12,458 | Line 6: taxable income, or NB428 line 8 ÷ 9.4% | Lines 7–10: NB428 line 58040 + subtotal 23 + line 58560; subtract at line 11 |
| 2024 | 49,958 / 9.4% | 13,044 | Line 6: taxable income, or NB428 line 8 ÷ 9.4% | Lines 7–10: NB428 line 58040 + subtotal 25 + line 58560; subtract at line 11 |

Sources are the same-year NB(S2) p.1 and NB428 pp.1–2 linked above. The 2020–2023 subtotal 23 comprises
CPP/QPP and EI credit bases, NB428 lines 19–22. The 2019 list identifies the same contribution categories.
In 2024 subtotal 25 adds volunteer-firefighter and search-and-rescue bases at lines 23/24.
The existing senior input contract has no volunteer/tuition/disability claims, but any later support must use
the appropriate annual subtotal. Spouse claims, incoming transfers, medical credits and the low-income tax
reduction are not part of this subtraction. Credit transfers enter before the low-income tax reduction.

The 2021 rate change is a **data change**, not a new senior formula. The 2019 form layout and the 2024
subtotal expansion also do not require new senior program ids. The existing historical NB data already
holds the rates, bracket limits and BPA shown here; the implementing coder should preserve those values.
The federal S2's relationship-breakdown exclusion and NB(S2)'s cross-province-spouse caveat apply every year;
neither is a newly introduced historical election. The existing ordinary co-resident-couple scope remains valid.

### Ready-to-paste credits, exact 2025 key structure

2019:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5012, threshold: 37311, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2020:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5107, threshold: 38019, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2021:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5158, threshold: 38400, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2022:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5282, threshold: 39321, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2023:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5615, threshold: 41799, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2024:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5878, threshold: 43763, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

### Independent calculation checks and continuity into 2025

At each year's threshold the age base is its full maximum; $10,000 above it the base is $1,500 lower.
At age 64 it is zero. An eligible pension base of $900/$1,000/$1,100 yields $900/$1,000/$1,000 provincially.
The $1,000 pension base saves up to $96.80 in 2019/2020 and $94 from 2021 onward, subject to tax capacity.

For a senior donor with $16,000 taxable/net income including $1,000 eligible pension, and no contribution,
tuition or other prior-credit bases, 2019's unused pool is
`5,012 + 1,000 - (16,000 - 10,264) = 276`, worth at most $26.7168 to the recipient.
In 2024 it is `5,878 + 1,000 - (16,000 - 13,044) = 3,922`, worth at most $368.668.
These are paper calculations from the forms, before final rounding, rather than engine snapshots.

The [2025 worksheet](../138-senior-credit-rules/sources/nb-worksheet-2025.txt), p.1 line 58080, and
[2025 NB(S2)](../138-senior-credit-rules/sources/nb-s2-2025.txt), p.1, confirm continuity:
2024's $5,878/$43,763 age maximum/threshold becomes $6,037/$44,945; age 65, 15% taper, $1,000 pension cap
and the transfer method remain unchanged. The 2025 S2 still uses subtotal 25 and 9.4%, with first bracket
$51,306. These match `data/years/2025/provinces/NB.yaml` without a rule-shape exception.

## #220: provincial seniors' supplements

### Evidence, legal dates and source limitations

The regular **Low-Income Seniors' Benefit (LISB)** existed in all six requested years. It is a flat annual
household benefit, not a percentage reduction of NB net income. There is no independent NB dollar income
threshold: the test is receipt of a qualifying federal benefit during the preceding calendar year.

| Source file | Exact location and established facts |
| --- | --- |
| [196-nb-benefit-section-52-history.txt](../2024/sources/196-nb-benefit-section-52-history.txt), [official section history](https://laws.gnb.ca/en/version/cs/N-6.001?code=se:52&history=20240607&langCont=en) | Versions in force 2015-02-01 and 2019-12-20: s.52(1)(a) NB residence on the preceding year's last day; (b) prior-year GIS/Allowance receipt; (c) application. Section 52(1.1) makes the annual amount $400 effective 2010-01-01. Section 52(4) permits only one spouse to apply, subject to regulatory exceptions. The 2019 amendment changes the minister's title, not these eligibility or payment rules. The next displayed substantive version starts 2025-01-01. |
| [2022 provincial application, original](https://www2.gnb.ca/content/dam/gnb/Departments/fin/pdf/Promos/low-income-seniors-benefit-application.pdf), p.1 | Opening eligibility paragraph: $400; NB resident 2021-12-31; GIS during 2021 at 65+, or federal Allowance/Allowance for the Survivor during 2021 at 60–64. Deadline 2022-12-31. Federal CPP alone is not a listed qualifying payment. CRA/web PDF retrieval still exposes the dated form; direct `fetch-source` returns 404, so there is no new cache of this form. The statute independently supplies the regular amount, reference year and household restriction. |
| [196-nb-affordability-announcement.txt](../2023/sources/196-nb-affordability-announcement.txt), [NB Hansard, 2023-11-30](https://www.legnb.ca/content/house_business/60/3/hansard/19%202023-11-30bil.pdf), PDF p.83, printed p.75 | The minister describes $400 LISB, a further $200 for the 2023 benefit round, and delivery in the new year. This distinguishes the benefit-round label from calendar-year cash. |
| [196-nb-benefit-transition-hansard.txt](../2024/sources/196-nb-benefit-transition-hansard.txt), [NB Hansard, 2024-05-07](https://www.legnb.ca/content/house_business/60/3/hansard/35%202024-05-07bil.pdf), PDF pp.72–73, printed pp.62–63 | Printed p.63: permanent increase/indexing starts with the 2025 round; interim $200 payments supplement $400 LISB for the 2023 and 2024 rounds. The former has already been paid; 2024 applications opened April 1 and its $200 is automatic for beneficiaries. |
| [196-nb-benefit-regulation.txt](../2024/sources/196-nb-benefit-regulation.txt), [Regulation 2024-80](https://laws.gnb.ca/en/pdf/cr/2024-80.pdf), PDF p.2, ss.3–4 | The prescribed regular base is $600 for 2025 onward; commencement is 2025-01-01. Filed 2024-09-19. The permanent statutory increase is not a mid-2024 change to the regular $400 entitlement. |
| [196-nb-affordability-cra-letter.txt](../2024/sources/196-nb-affordability-cra-letter.txt), [CRA memorandum 2023-0998801I7, 2023-12-29, reproduced by Tax Interpretations](https://taxinterpretations.com/cra/severed-letters/2023-0998801i7) | Facts paragraphs 1–2: $400 LISB since 2010; $200 for 2023 recipients paid January 2024, another $200 for 2024 recipients paid April–December 2024. Under “Our comments,” the paragraph distinguishing LISAS from LISB explicitly excludes the regular refundable credit from income. Final reporting paragraphs explain the temporary supplement's exclusion, conditional on ITR 233(2) exceptions. Only two short passages are retained in the cache. |
| [Existing CRA T5007 guide](../21-provincial-supplements/sources/atlantic-phase2-cra-t5007-guide.txt), Chapter 3, “Social assistance payments” | Official general reporting exceptions include a non-series payment and a series totalling no more than $500 in the tax year. This corroborates the memorandum's mechanism; it is not NB-specific proof of slip issuance. |

The memorandum is **CRA-authored primary evidence on a third-party host**. No public canada.ca copy was
located by its reference number or program name. It is the only non-government-hosted source relied on here,
for the precise January timing and NB-specific income treatment. Provincial Hansard independently confirms
the amounts, two beneficiary cohorts and transition. The section-history cache has encoding artifacts in
punctuation; its dates, subsection numbers and dollar figures remain readable at the linked official original.

### Annual amounts and eligibility histories

For regular round `Y`, the official test is NB residence on December 31 of `Y-1`, qualifying federal receipt
at some time during `Y-1`, and a successful application for round `Y`. It is not receipt of ordinary OAS
alone, CPP or a CPP survivor pension. Qualifying categories are GIS (65+), Allowance (60–64) and Allowance
for the Survivor (60–64). Do not replace them with a generic current-year income cutoff.

| Calendar year represented | Regular LISB / effective round | Temporary LISAS cash paid in that calendar year | Residence / receipt year for regular round | Total for an ordinary household receiving both applicable rounds |
| --- | --- | --- | --- | ---: |
| 2019-01-01–2019-12-31 | $400, 2019 round; statutory amount effective since 2010-01-01 | No such program yet; omit its YAML | 2018-12-31 / 2018 | 400 |
| 2020-01-01–2020-12-31 | $400, 2020 round | No such program yet; omit its YAML | 2019-12-31 / 2019 | 400 |
| 2021-01-01–2021-12-31 | $400, 2021 round | No such program yet; omit its YAML | 2020-12-31 / 2020 | 400 |
| 2022-01-01–2022-12-31 | $400, 2022 round | No such program yet; omit its YAML | 2021-12-31 / 2021 | 400 |
| 2023-01-01–2023-12-31 | $400, 2023 round | $200 announced for this round, paid January 2024; no 2023 cash entry | 2022-12-31 / 2022 | 400 |
| 2024-01-01–2024-12-31 | $400, 2024 round | $200 in January for actual 2023 LISB recipients, plus $200 April–December for 2024 LISB recipients | 2023-12-31 / 2023; January catch-up instead depends on the 2023 round and therefore 2022 history | 800 |

The $800 is the arithmetic total `$200 + $400 + $200`, not a universal entitlement or a new official annual
rate. A household receiving only the 2023 round gets $200 in 2024; one receiving only the 2024 round gets
$600. Do not set `annual: 800` with the existing one-reference-year claimant test. The fiscal/benefit-round
description “$600 in 2023” attributes the deferred $200 to its round; it does not make it 2023 cash.
Ordinary timely processing is assumed; the actual issue date of an individual late payment is not an input.

Section 52(4) supports one benefit for an eligible couple throughout 2019–2024, including mixed qualifying
federal-benefit categories. The older form's wording about two GIS recipients does not narrow that statute.
The [2025 application](../21-provincial-supplements/sources/atlantic-nb-benefit-2025.txt), pp.1–3, explicitly
permits two benefits for spouses living separately and has an April 1 issue start and December 31 deadline.
The 2022 form independently confirms its December 31 deadline, and the 2024 minister confirms April 1 opening.
Separate historical forms and the legal authority for the separate-residence exception were not located for
every year. Do not claim this research verifies two-payment institutional/separate-residence cases historically;
the 2025 engine already models a single ordinary co-resident household. No extra election is identified.

### Reporting correction and what can be expressed as data

The 2025 NB entry currently has `reporting: {kind: t5007, exemptThrough: 0}`, labelled estimated because the
earlier note inferred it from Statistics Canada's statistical grouping and general CRA social-assistance rules.
The CRA memorandum instead expressly describes **LISB as a refundable tax credit excluded from income**.
That is direct program-specific evidence, whereas the
[Statistics Canada glossary](../21-provincial-supplements/sources/atlantic-phase2-statcan-nb-reporting.txt),
“New Brunswick Low Income Seniors Benefit” and “Provincial refundable tax credits,” describes tabulation and
possible overlap with social assistance; it does not prescribe an NB T5007 slip.

Use `reporting: {kind: none, exemptThrough: 0}` for the regular historical LISB. Here zero is the schema's
unused sentinel for `kind: none`, not a published income exemption threshold. This correction is expressible
in existing data and needs **no new program id**. It should be reconciled with the 2025/2026 entries in the
implementation/review scope; this research-only branch does not change them.

For LISAS the CRA distinguishes it from a refundable tax credit, but concludes that a T5007 and recipient
income inclusion are unnecessary provided the applicable ITR 233(2) reporting exception is met. Its two
$200 payments total $400 in 2024, below the stated $500 series ceiling. On those documented facts both
temporary payments also use `kind: none`; do not add the unrelated LISB refundable credit to the LISAS series
and turn $400 into an apparent $800 reporting threshold breach. This is the memorandum's stated treatment,
not a claim that every benefit described as non-taxable stays out of net income.

The regular `nb-low-income-seniors-benefit` formula fits **2019–2023** with `annual: 400` and the reporting
correction. The **2024 current round** can be represented as `annual: 600`, combining its published $400
regular benefit and $200 automatic supplement because their claimant test and net-income treatment agree.
This aggregation describes cash only; the underlying legal LISB rate remains $400 for 2024.

The **January 2024 payment needs a new program id or a new generalized dated-payment program**, because
it requires actual 2023 LISB receipt rather than 2024 eligibility. Existing params contain only `annual` and
cannot encode a second reference year, prior application/receipt or a dated catch-up cohort. Suggested design
brief: separate $200 payment in calendar 2024, eligible only for actual 2023 LISB recipients, one per eligible
ordinary household, no income inclusion. Do not implement it with a year check inside the existing program.
Changing only `annual` loses either the new 2024 claimant or the former claimant who no longer qualifies.

### Ready-to-paste supplement blocks and the remaining 2024 work

The following use 2025's exact key structure, with the evidence-backed reporting correction above.
`estimated: true` applies **only to the existing eligibility approximation**: the engine subtracts one from
current age and recomputes GIS/Allowance with current-year income and federal rates to stand in for actual
prior-year receipt. No publication prescribes that proxy. The $400/$600 figures and income exclusion are
not derived estimates. An implementation with actual historical receipt/application inputs could remove
this approximation flag; a numeric amount update alone cannot do so.

2019:

```yaml
seniorSupplements:
  - program: nb-low-income-seniors-benefit
    name: New Brunswick Low-Income Seniors' Benefit
    params: {annual: 400}
    # Estimated eligibility only: prior receipt proxied with age minus one, current income and federal rates.
    estimated: true
    reporting: {kind: none, exemptThrough: 0}
```

2020:

```yaml
seniorSupplements:
  - program: nb-low-income-seniors-benefit
    name: New Brunswick Low-Income Seniors' Benefit
    params: {annual: 400}
    # Estimated eligibility only: prior receipt proxied with age minus one, current income and federal rates.
    estimated: true
    reporting: {kind: none, exemptThrough: 0}
```

2021:

```yaml
seniorSupplements:
  - program: nb-low-income-seniors-benefit
    name: New Brunswick Low-Income Seniors' Benefit
    params: {annual: 400}
    # Estimated eligibility only: prior receipt proxied with age minus one, current income and federal rates.
    estimated: true
    reporting: {kind: none, exemptThrough: 0}
```

2022:

```yaml
seniorSupplements:
  - program: nb-low-income-seniors-benefit
    name: New Brunswick Low-Income Seniors' Benefit
    params: {annual: 400}
    # Estimated eligibility only: prior receipt proxied with age minus one, current income and federal rates.
    estimated: true
    reporting: {kind: none, exemptThrough: 0}
```

2023, calendar cash only; the associated $200 belongs to the 2024 catch-up:

```yaml
seniorSupplements:
  - program: nb-low-income-seniors-benefit
    name: New Brunswick Low-Income Seniors' Benefit
    params: {annual: 400}
    # Estimated eligibility only: prior receipt proxied with age minus one, current income and federal rates.
    estimated: true
    reporting: {kind: none, exemptThrough: 0}
```

2024 **current round only**, not a complete 2024 implementation. Add the separate $200 catch-up program
described above before claiming full calendar-year coverage. There is no valid complete block using only
the existing 2025 program and params.

```yaml
seniorSupplements:
  - program: nb-low-income-seniors-benefit
    name: New Brunswick Low-Income Seniors' Benefit
    # Current-round cash: $400 regular LISB plus $200 automatic LISAS; excludes January's 2023-round catch-up.
    params: {annual: 600}
    # Estimated eligibility only: prior receipt proxied with age minus one, current income and federal rates.
    estimated: true
    reporting: {kind: none, exemptThrough: 0}
```

There is no LISAS entry for calendar 2019–2023; do not add a zero-valued dummy program. The 2024 catch-up
also disappears in 2025. The [2025 form](../21-provincial-supplements/sources/atlantic-nb-benefit-2025.txt),
p.1, publishes $616 and prior-2024 receipt. Regulation 2024-80 makes the permanent $600 base effective
2025-01-01, with annual indexing under the amended Act. The published $616, rather than a back-calculation
from inflation, is the continuity anchor. Ordinary 2024 current-round cash is $600; 2025 regular cash is $616.
A household in both earlier rounds can receive $800 in calendar 2024 and $616 in 2025 without a rate cut:
the extra $200 in 2024 is deferred prior-round cash.

## Handoff, estimates and open questions

- **#196 is fully sourced for 2019–2024.** No new senior-credit program id, claimant rule or election is needed.
  Use the six blocks and annual S2 mappings; preserve existing tax data and unrelated golden baselines.
- **#220 amounts and ordinary household rule are sourced.** Published rates require no estimates. Retaining
  the 2025 current-income/current-rate proxy requires `estimated: true` for every historical supplement entry.
- **2024 needs a separate catch-up rule.** Its $200 cohort is actual 2023 LISB recipients, whose regular
  qualifying history is 2022. The regular 2024 cohort uses 2023 history. Test recipients of both rounds,
  only either round, neither round, and a first-time GIS recipient when implementation is authorized.
- **Reconcile reporting with #21's 2025/2026 entries.** The CRA-authored interpretation supports excluding
  LISB from income and conditionally excluding 2024 LISAS, contradicting the current T5007 inference.
  Direct official hosting of that memorandum and NB administrative slip confirmation were not located.
- **Bounded source gaps:** historical application PDFs were not retrieved for each year; the 2022 original
  remains readable through web retrieval but returns 404 to the cache script. Historical legislation supplies
  the regular rate, receipt/residence year and one-spouse rule. Separate-residence exceptions, precise
  processing dates and historical survivor-only support remain outside the existing ordinary household model.

This note is a research handoff, not completion of either issue's engine, golden, scope-note or UI requirements.
