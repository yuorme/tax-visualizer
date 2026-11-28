# #238 research: federal childcare expense deduction, 2019–2024

Research only; prepared 2026-11-28 for the implementing coder. Class: Data. Collector: Codex Sol
(`gpt-6.1-sol`), effort `xhigh`. Refs #238. No application data, engine, tests or goldens change in this pass.

All nine parameters read from `federal.childcare.params` have the same published values in 2019–2024 as in
2025. The ordinary deduction and claimant calculation can use `program: federal-childcare` throughout.
**The legal eligibility rules are not identical throughout:** 2020–2021 temporarily include EI/QPIP in earned
income and waive the activity-purpose test for recipients entitled to specified benefits. From 2020, another
amendment changes the income test for the dependent-child category described below. Neither test is computed
by the existing nine parameters. Preserve the explicit eligible-earnings and verified-eligibility input contract;
do not describe copying the YAML as automating these tests.

## Sources and effective periods

Page numbers below count PDF sheets from one, matching the cache's page markers. T4114 is a booklet with
multiple printed pages per PDF sheet. Every linked extract retains its original official URL and SHA-256;
its year's `sources/INDEX.md` records the same provenance. Existing caches are reused where sufficient.

Each T778 applies to services rendered during the named calendar year, January 1 through December 31.
The guide's line 21400 confirms the deduction and the under-16-at-some-time/infirmity eligibility rule.
For every T778, page 1 states the claimant rules, page 2 defines eligibility and earned/net income, page 3
contains Parts A/B and the annual limits, and page 4 contains the higher-income/student exceptions.

| Year / deduction effective dates | Annual T778 source | T1 guide, line 21400 | T4114 source for benefit ages; PDF pages |
| --- | --- | --- | --- |
| 2019: 2019-01-01–2019-12-31 | [T19](../2019/sources/238-fed-t778.txt), pp. 1–4 | [G19](../2019/sources/238-fed-t1-line21400.txt), p. 26 | [B19](../2019/sources/provincial-t4114-19.txt), pp. 3, 7 |
| 2020: 2020-01-01–2020-12-31 | [T20](../2020/sources/238-fed-t778.txt), pp. 1–4 | [G20](../2020/sources/237-fed-t1-guide.txt), p. 20 | [B20](../2020/sources/provincial-t4114-20.txt), pp. 3, 7 |
| 2021: 2021-01-01–2021-12-31 | [T21](../2021/sources/238-fed-t778.txt), pp. 1–4 | [G21](../2021/sources/238-fed-t1-line21400.txt), p. 18, including the benefit-recipient note | [B21](../2021/sources/provincial-t4114-21.txt), pp. 3, 7 |
| 2022: 2022-01-01–2022-12-31 | [T22](../2022/sources/238-fed-t778.txt), pp. 1–4 | [G22](../2022/sources/237-fed-t1-guide.txt), p. 18 | [B22](../2022/sources/provincial-t4114-official.txt), pp. 3, 8 |
| 2023: 2023-01-01–2023-12-31 | [T23](../2023/sources/238-fed-t778.txt), pp. 1–4 | [G23](../2023/sources/238-fed-t1-line21400.txt), p. 17 | [B23](../2023/sources/provincial-t4114.txt), pp. 3, 8 |
| 2024: 2024-01-01–2024-12-31 | [T24](../2024/sources/238-fed-t778.txt), pp. 1–4 | [G24](../2024/sources/238-fed-t1-line21400.txt), p. 20 | [B24](../2024/sources/federal-t4114-24.txt), pp. 3, 8 |

In each B source, locate the federal sections describing the CCB and calculating its basic benefit: children
under 18, with separate amounts for under 6 and ages 6–17. These booklets cover July of the named year to June
of the next year. The age thresholds continue across the adjacent booklets; no benefit-dollar parameters are
being copied here. The engine uses year-end ages as its existing full-year approximation, rather than the
CRA's monthly CCB eligibility calculation.

Two common legal sources supplement the annual forms:

- [Folio S1-F3-C1](../2026/sources/childcare-folio.txt), already cached: paragraphs 1.3–1.12, 1.22–1.46.
  Paragraph 1.38.1 expressly applies the $8,000/$5,000/$11,000 limits to **2015 and subsequent tax years**.
  Its December 9, 2024 revision date is a publication date, not the effective date of those limits.
- [Folio chapter history](../2024/sources/238-fed-folio-history.txt), December 9, 2024, December 12, 2018 and
  November 24, 2015 updates: identifies the dependent-child amendment, nurse-practitioner certification and
  the 2015 limit increase. The folio does not describe the temporary 2020–2021 COVID rules; use the annual
  forms and enacted legislation for those years.

## Complete parameter inventory

All entries in this table apply for the full calendar-year intervals above. Annual T778 citations mean the
specific T19–T24 file in that year's row, not a projection from the current form. The dollar limits were already
effective from the 2015 tax year; there is no indexation or mid-year proration in these six years.

| Exact 2025 key | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | Official figure location in each year's source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `youngUnder` | 7 | 7 | 7 | 7 | 7 | 7 | T19–T24 p. 3, Part B line 1 birth-year band; folio 1.38.1, under seven at year-end |
| `eligibleThrough` | 16 | 16 | 16 | 16 | 16 | 16 | T19–T24 p. 2, Eligible child; p. 3, Part B line 3 includes the birth year turning 16 |
| `annualYoung` | 8000 | 8000 | 8000 | 8000 | 8000 | 8000 | T19–T24 p. 3, Part B line 1 multiplier, $8,000 |
| `annualOther` | 5000 | 5000 | 5000 | 5000 | 5000 | 5000 | T19–T24 p. 3, Part B line 3 multiplier, $5,000; older dependent infirm children included |
| `annualDisability` | 11000 | 11000 | 11000 | 11000 | 11000 | 11000 | T19–T24 p. 3, Part B line 2 multiplier, $11,000; DTC eligibility, not merely infirmity |
| `earnedNumerator` | 2 | 2 | 2 | 2 | 2 | 2 | T19–T24 p. 3, Part B line 6, two-thirds multiplier |
| `earnedDenominator` | 3 | 3 | 3 | 3 | 3 | 3 | Same line 6; folio 1.40–1.41 and ITA 63(1)(e)(i) |
| `benefitChildUnder` | 18 | 18 | 18 | 18 | 18 | 18 | B19–B24, CCB description, PDF p. 3 in each booklet |
| `benefitYoungUnder` | 6 | 6 | 6 | 6 | 6 | 6 | B19–B21 PDF p. 7; B22–B24 PDF p. 8, federal basic-benefit age rows |

`eligibleThrough: 16` translates the form's birth-year bands into the existing year-end-age interface. It is
not a new statutory test saying every child who is already 16 throughout the year qualifies. Dependence and
infirmity can remove the ordinary age ceiling; DTC eligibility gives the higher limit, including for older
eligible dependants. The caller must establish the underlying eligibility, as in 2025.

The following transcriptions make the rolling birth years independently checkable. All are Part B on PDF p. 3
of the year's T778; all dollar figures are printed on that same page, sometimes after the main text in the extract.

| Year | Line 1: $8,000, no DTC | Line 3: $5,000 ordinary birth years | Older infirm, no DTC | Line 2: $11,000, DTC |
| --- | --- | --- | --- | --- |
| 2019 | 2013 or later | 2003–2012 | 2002 or earlier | 2019 or earlier |
| 2020 | 2014 or later | 2004–2013 | 2003 or earlier | 2020 or earlier |
| 2021 | 2015 or later | 2005–2014 | 2004 or earlier | 2021 or earlier |
| 2022 | 2016 or later | 2006–2015 | 2005 or earlier | 2022 or earlier |
| 2023 | 2017 or later | 2007–2016 | 2006 or earlier | 2023 or earlier |
| 2024 | 2018 or later | 2008–2017 | 2007 or earlier | 2024 or earlier |

Part A asks for **every** eligible child, including children with no expenses. Part B line 4 pools their annual
limits; lines 5–7 take the least of eligible expenses, the pool and two-thirds of the claimant's earned income.
Do not cap each child's expense separately and then sum. Subtract a higher-income person's exceptional claim
under line 8 where applicable; that exceptional calculation belongs in verified manual mode.

## Claimants and exceptions: available in every year

T19–T24 pp. 1–2 and 4, and folio paragraphs 1.22–1.37 and 1.43–1.46, establish the same rules as in 2025:

- A sole supporting person claims eligible expenses incurred while the child lived with that person.
- Where another supporting person lived with the taxpayer during the year and within the first 60 days of the
  following year, the lower-net-income person claims, including a person with zero income. Supporting persons
  can include a parent, spouse/common-law partner or another person claiming a specified dependant amount.
- Compare line 23600 before line 21400 childcare and line 23500 social-benefit repayments. The folio's 1.24
  identifies EI repayments and OAS recovery; ordinary RRSP and other applicable deductions remain deducted.
  Marrying or becoming common-law during the year does not limit the comparison to income after that date.
- Equal-income supporting persons agree who claims; ITA 63(2.1) requires the election. Choosing the first adult
  is the calculator's deterministic election convention, available in all six years, not a new 2025 option.
- Part C permits a higher-income claim when the lower-income person studies full time or part time, is unable
  to care because of certified infirmity, is imprisoned for at least two weeks, or meets the separation and
  reconciliation conditions. The short-term infirmity route requires at least two weeks of the specified
  confinement; the alternative is incapacity expected to continue for an indefinite period.
- The separation route requires separation at year-end and at least 90 days beginning in the year, followed by
  reconciliation within 60 days after year-end. Earlier forms express that last window as a March deadline;
  the leap-year date changes are not a different claimant rule. Without reconciliation, the folio's separate
  shared-custody/payer rules can apply instead; do not automatically assign all expenses to one spouse.
- Part C uses 2.5% of the pooled annual limit per qualifying week, or per qualifying part-time-study month,
  without overlapping weeks/months. The higher-income claim is calculated first. The monthly and weekly
  lines are reordered in the 2021 form; the formula is unchanged.
- Part D provides additional student relief, potentially beyond the ordinary earned-income cap. It uses
  qualifying study periods, remaining expenses/annual limits, two-thirds of **net income** before the two
  deductions, and the additional Part C restriction where applicable. See the actual lines 15–25; do not
  apply the ordinary automatic formula to these cases.

The student program must last at least three consecutive weeks, with at least 10 hours/week for full-time
or 12 hours/month for part-time study (each T778 p. 2). The periodic amount is 1/40 of the annual limit:
$200 young, $125 other and $275 DTC. T778 p. 3, Part A note, also publishes these boarding-school/overnight-camp
weekly expense caps. They are eligible-input restrictions, not additional keys read by the 2025 program.

Although T19–T24 refer to an attending physician, the folio's paragraph 1.30 and its December 12, 2018 history
entry confirm that nurse practitioners can certify incapacity for certifications after September 7, 2017.
The 2025 form's explicit nurse-practitioner wording does not introduce a new exception.

Automatic mode continues to cover an ordinary lone parent or two spouses only. Verified manual claims remain
necessary for Part C/D and other exceptional supporting-person arrangements. No new program id is needed
to retain the existing manual interface for these already-existing exceptions.

## Differences and implementation decisions by year

| Year | Difference from the 2025 legal rules or wording | Data/program decision |
| --- | --- | --- |
| 2019 | Ordinary limits, claimant election and exceptions already exist. No pandemic benefits or temporary EI/QPIP expansion. Dependent-child income ceiling is $12,069. | Copy the ordinary block below. No new program for the supported calculation; eligibility remains attested. |
| 2020 | EI including special benefits and QPIP enter earned income; qualifying benefit entitlement waives the usual activity-purpose test. The dependent-child test changes to the unreduced maximum BPA ($13,229). | Nine constants unchanged. Explicit verified earnings/expenses can express the inputs; automating the temporary eligibility rules needs a distinct program/contract, not different cap values. |
| 2021 | Same temporary EI/QPIP and purpose-test provisions as 2020. Dependent-child ceiling $13,808. | Same decision as 2020. The temporary provision ends after this tax year. |
| 2022 | Temporary EI/QPIP inclusion and purpose waiver end. Listed COVID payments remain in T778 earned income. Dependent-child ceiling $14,398. | Copy ordinary block; do not continue the 2020–2021 EI/QPIP treatment. |
| 2023 | Same ordinary shape as 2025; dependent-child ceiling $15,000. | Copy ordinary block; no new program. |
| 2024 | Same ordinary shape and all nine parameters as 2025; dependent-child ceiling $15,705. Expanded explanatory earnings wording is not a new formula. | Copy ordinary block; no new program. |

### Temporary rules, effective 2020-01-01 through 2021-12-31

The [enacted Budget Implementation Act 2021, No. 1](../2020/sources/238-fed-2021-budget-act.txt), section 10(2)
and (4), adds ITA 63(3.1) with effect deemed January 1, 2020, expressly for the **2020 or 2021** taxation year.
Royal assent was June 29, 2021: this is retroactive annual treatment, not a June-to-December rate change.
The [consolidated ITA section 63](../2020/sources/238-fed-ita-section63.txt), subsection (3.1), retains the
enacted rule. [Finance Canada's January 19, 2021 notes](../2020/sources/238-fed-covid-explanatory.txt), clause 1,
explain the purpose-test waiver and income-limit expansion.

Specifically, subsection 63(3.1)(b) adds amounts included under 56(1)(a)(iv) and (vii), covering EI and QPIP,
to the ordinary earned-income definition. Subsection 63(3.1)(a) waives the activity-purpose paragraph when the
taxpayer was entitled at any time in the year to an amount under those provisions or 56(1)(r). T20 and T21
p. 2 describe EI, EI special benefits, QPIP and federal/provincial/territorial COVID payments reported on T4A/T4E.
This does **not** waive every other condition, change the lower-income claimant, raise the annual caps or
remove the two-thirds cap. T20 calls the change proposed; the enacted Act and T21 resolve its final status.
The pre-change G20 guide is consequently insufficient on its own. G21 p. 18 explicitly records the waiver.

For the **existing input contract**, `earnedIncome` is already a supplied eligible total and `expenses` are
already verified eligible amounts. Supplying the year-correct totals therefore uses the same arithmetic and
same program id; manual mode can also accept a fully verified T778 claim. No year branch belongs in the
current formula. The identical YAML block is not evidence that ordinary EI qualifies in 2022–2025.

If the implementation instead promises to infer earnings eligibility or the purpose waiver from typed benefit
receipts, these nine parameters cannot express that rule change. It needs explicit receipt/entitlement inputs
and a distinct program id, for example `federal-childcare-covid`, for 2020–2021, with independent coverage.
The proposed id is a design recommendation, not an existing schema entry. Retaining the current verified-input
scope does not require implementing that extension as part of the history back-fill.

### Dependent-child income test, effective from tax year 2020

This is the second limb of Eligible child on each T778 p. 2. It concerns a child dependent on the taxpayer or
spouse for support outside the first limb covering their own child; do not apply this income ceiling to every
own-child entry. Published annual ceilings are $12,069 (2019), $13,229 (2020), $13,808 (2021), $14,398 (2022),
$15,000 (2023), $15,705 (2024), versus $16,129 in [T25](../2025/sources/t778-childcare.txt), p. 2.

Section 10(1) and (3) of the enacted 2021 Act changes the reference to the unreduced maximum basic personal
amount, F in ITA 118(1.1), for **2020 and subsequent** tax years. It is not the claimant's income-tested reduced
BPA. The folio history's December 9, 2024 entry confirms this effective period. The annual figures above are
printed amounts, not inferred indexation estimates.

The current childcare input has no child-income or relationship test; eligibility is confirmed by the caller.
Keep that limitation explicit. If automated later, the annual ceiling can be stored as year-specific data
under a newly supported eligibility interface, without a year check in the formula. Do not pretend one of
the existing nine keys already enforces it.

### Earnings default and older-form wording

The UI's current default is employment plus self-employment plus Other income; explicit overrides are the
authoritative eligible totals. Neither T19 nor any later T778 says all Other income qualifies. T19–T24 p. 2
and folio 1.41 include employment remuneration/benefits, positive active-business income (excluding losses),
taxable scholarships and research grants, specified governmental financial assistance, CPP/QPP disability
pensions and apprenticeship grants. Ordinary retirement pensions, investment income and ordinary EI/QPIP
outside 2020–2021 must not enter merely because entered as Other income. Exempt amounts specified by statute
can count as earned income even when excluded from the net-income claimant comparison (folio 1.25 and 1.41).

T24 explicitly adds employment-benefit/security-option and statutory-exemption explanations; T25 additionally
mentions emergency-services volunteers in the final bullet. These are not new 2024/2025 eligibility formulas:
folio 1.41 already describes sections 6/7 and the exemptions, and the section 63 amendment history identifies
no corresponding new rule. Conversely, the COVID-payment bullet in T22–T25 does not extend the temporary
ordinary-EI/QPIP inclusion or the purpose waiver beyond 2021.

T19 p. 1 still mentions Quebec's additional Schedule I contribution. The
[official Canada–Quebec agreement](../2019/sources/238-fed-quebec-fee-abolition.txt), Annex 1, Current situation,
states that the additional contribution was abolished January 1, 2019. Do not generate an additional fee from
that older T778 wording. The remaining subsidized basic contribution is eligible federally, subject to the
usual rules; user-entered expenses after fee subsidies keep this outside the federal deduction formula.

## Ready-to-paste YAML

The block below is the exact 2025 key structure and values. Paste it separately into **2019, 2022, 2023 and
2024**. It is also the correct numeric block for **2020 and 2021 when preserving the existing verified-input
contract**, subject to the temporary earnings/expense eligibility instructions above. There are no numeric
substitutions between these six years. Add the relevant year's T778 and the common legal sources to the
file's existing `sources` list when implementing; the cache headers contain the original URLs.

```yaml
childcare:
  program: federal-childcare
  params:
    youngUnder: 7
    eligibleThrough: 16
    annualYoung: 8000
    annualOther: 5000
    annualDisability: 11000
    earnedNumerator: 2
    earnedDenominator: 3
    benefitChildUnder: 18
    benefitYoungUnder: 6
```

No `estimated: true` is needed: every parameter and additional annual ceiling above is stated in an official
publication. Translating published age bands and a published fraction into the existing keys adds no estimated
amount. The UI's broad earnings default and year-end benefit-age approximation remain modelling assumptions;
they do not turn the published limits into estimates.

## Continuity: 2024 against 2025

Compared T24 pp. 1–4 directly with T25 pp. 1–4 and `data/years/2025/federal.yaml`'s childcare block:

- All nine YAML values match exactly; the younger/older/DTC limits remain $8,000/$5,000/$11,000 and the cap 2/3.
- Birth bands roll forward from 2018-or-later / 2008–2017 to 2019-or-later / 2009–2018; the age tests do not change.
- Lower-income selection, equal-income agreement, pooled limits and Part C/D remain the same.
- The dependent-child income ceiling increases from $15,705 to $16,129; neither is an existing childcare key.
- Nurse-practitioner and exempt-volunteer wording changes clarify pre-existing law, as documented above.

There is no missing federal deduction year, annual limit change, new claimant election or mid-year federal
formula change within 2019–2024. The temporary 2020–2021 provisions are the eligibility exception to continuity.

## Independent calculation anchors for the implementing coder

These are arithmetic checks from the cited rules, not engine snapshots or requests to change existing goldens.

- Folio 1.42: three young eligible children, $19,000 expenses and $30,000 earned income give
  `min(19000, 3 × 8000, 30000 × 2/3) = 19000` in every year, subject to ordinary eligibility.
- Pooling boundary: eligible children aged 6 and 7, expenses $13,000 all paid for the younger child, and
  claimant earnings $30,000 give `min(13000, 8000 + 5000, 20000) = 13000`. The zero-expense child contributes.
- Age/disability boundary: a non-infirm non-DTC child turning 16 uses $5,000; one aged 17 throughout the year
  does not qualify. An eligible older infirm dependant without DTC uses $5,000, with DTC $11,000.
- Temporary-rule contrast: a lone parent with no employment/business income, $12,000 ordinary EI included in
  income and $8,000 otherwise eligible childcare for one young child can claim $8,000 in 2020/2021 under the
  expanded cap and purpose waiver. With only that ordinary EI in 2019 or 2022–2025, the ordinary earned-income
  cap is zero. This contrast requires year-correct explicit earnings/eligibility, or the future typed-input rule.
- Claimant boundary: if the other supporting spouse has both zero net income and zero eligible earnings, the
  ordinary claim is zero even when the working spouse could use the deduction. Check equal-income election
  and Part C/D through their separate paths, rather than changing the ordinary claimant to maximize tax savings.

No required parameter remains unsourced, and no secondary source was needed. The implementation choice to
preserve verified totals versus automate benefit eligibility is identified above; the evidence does not require
changing the existing input contract. Independent reviewer approval remains for the research PR's review pass.
