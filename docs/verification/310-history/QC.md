# #310 Quebec seniors' property tax relief, 2019–2024

Research only, 2026-11-28. Class: Data. Author: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Scope: the QC program implemented by #224 and documented for 2025 in
[the #22 QC appendix](../22-property-tax-relief/west-qc.md#quebec). No application data, engine or golden changes.

## Result and implementation decision

The **Grant for Seniors to Offset a Municipal Tax Increase** existed throughout 2019–2024. It is a provincial
grant administered through the preceding year's income tax return, legally treated as a tax refund; it is not a
deferral. The legislation took effect January 1, 2016. There is no absent-program year in this interval.
See 2017 chapter 1, s.44(2), and Municipal Taxation Act ss.210.5, 210.13 and 210.18 in the
[cached enactment](../22-property-tax-relief/sources/gap-quebec-grant-2017-amendment.txt), PDF pp.29, 33–34,
printed pp.307, 311–312. The Finance Ministry's
[program description](../22-property-tax-relief/sources/west-qc-qc-grant-finance.txt), headings
“Instauration”, “Type de mesure” and “Description”, independently confirms inception in 2016 and the grant/refund form.

**2020–2024 use the 2025 claim formula and existing program id.** The only changing YAML parameter is the
published family-income limit. **2019 needs an additional carryover rule for a preceding roll ending in 2016.**
Do not activate 2019 with the unchanged handler and raw prior awards: it can overpay that case. The historical
form also has a broader line-43 cap annotation; both pieces of evidence are preserved below.

The 2021 amendment is a retroactive technical correction, not a new grant or a mid-2021 benefit formula.
It does not justify splitting 2019–2021 into old-total-cap and new-increment-cap program ids.

## Annual official sources and effective dates

All six English claim forms were downloaded from Revenu Québec with `npm run fetch-source`; the 2019 French
form was also cached to check its carryover cap and an English date error. Each cache header and its year's
`INDEX.md` record the official URL, retrieval date, original SHA-256 and PDF page numbers. Existing Gazette,
Finance and 2025-form caches were checked first and reused.

| Bill/grant calendar year | Official form, linked cache | Official PDF | Qualification date and income year | Grant period, stated on p.2, line 41 |
| --- | --- | --- | --- | --- |
| 2019 | [TP-1029.TM-V (2018-10)](../2019/sources/310-qc-grant-form.txt) | [RQ PDF](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2018-10).pdf) | December 31, 2018; 2018 income | January 1–December 31, 2019 |
| 2020 | [TP-1029.TM-V (2019-11)](../2020/sources/310-qc-grant-form.txt) | [RQ PDF](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2019-11).pdf) | December 31, 2019; 2019 income | January 1–December 31, 2020 |
| 2021 | [TP-1029.TM-V (2020-11)](../2021/sources/310-qc-grant-form.txt) | [RQ PDF](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2020-11).pdf) | December 31, 2020; 2020 income | January 1–December 31, 2021 |
| 2022 | [TP-1029.TM-V (2021-11)](../2022/sources/310-qc-grant-form.txt) | [RQ PDF](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2021-11).pdf) | December 31, 2021; 2021 income | January 1–December 31, 2022 |
| 2023 | [TP-1029.TM-V (2022-12)](../2023/sources/310-qc-grant-form.txt) | [RQ PDF](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2022-12).pdf) | December 31, 2022; 2022 income | January 1–December 31, 2023 |
| 2024 | [TP-1029.TM-V (2023-11)](../2024/sources/310-qc-grant-form.txt) | [RQ PDF](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2023-11).pdf) | December 31, 2023; 2023 income | January 1–December 31, 2024 |

The year printed under “Taxation year” is the **return year**, one less than the grant/bill year. The engine's
province YAML is selected by the latter. For example, the 2024 grant uses the 2023 return and 2023 line-275 income.
Each form states that mapping in its opening paragraph. Do not shift all these amounts back one YAML year.

### Every parameter read by the existing handler

Each row's source is the annual form linked above. The date and grant period in the preceding table apply to
every parameter in that row; these are full calendar-year grant parameters, not July–June benefit amounts.

| Grant year | `ageAtPriorYearEnd` | `ownershipYears` | `familyIncomeLimit` (CAD, inclusive) | `newRollMaximum` (CAD) | Figure locations in that year's form |
| --- | --- | --- | --- | --- | --- |
| 2019 | 65 | 15 | 51,700 | 500 | p.1 eligibility bullets; p.2 line 41; additional line-43 cap discussed below |
| 2020 | 65 | 15 | 52,600 | 500 | p.1 eligibility bullets; p.2 line 41 |
| 2021 | 65 | 15 | 53,300 | 500 | p.1 eligibility bullets; p.2 line 41 |
| 2022 | 65 | 15 | 54,700 | 500 | p.1 eligibility bullets; p.2 line 41 |
| 2023 | 65 | 15 | 58,200 | 500 | p.1 eligibility bullets; p.2 line 41 |
| 2024 | 65 | 15 | 61,200 | 500 | p.1 eligibility bullets; p.2 line 41 |

The common p.1 locations explicitly state age 65 or over and at least 15 consecutive years of ownership at
the prior December 31; the income bullet identifies both spouses' line 275 and says the stated ceiling is
“or less”. Page 2 places “maximum: $500” against the **current assessment roll**, line 41. These are published
amounts, not calculations from an index. The forms' figure locations suffice without reverse-indexing any year.

The existing caches of Finance's annual parameter publications also corroborate the changing ceilings:
[2019](../2019/sources/provincial-quebec-parameters.txt),
[2020](../2020/sources/provincial-quebec-parameters.txt),
[2021](../2021/sources/provincial-quebec-parameters.txt),
[2022](../2022/sources/provincial-quebec-parameters.txt),
[2023](../2023/sources/provincial-quebec-parameters.txt) and
[2024](../2024/sources/provincial-quebec-parameters.txt), each PDF p.14, the municipal-tax-increase-grant
family-income row. Use the claim forms to bind the ceiling to its grant year. The Finance
[2025 tax-expenditure description](../22-property-tax-relief/sources/west-qc-qc-grant-finance.txt),
“Description”, explicitly lists the 2020–2026 **grant-year** ceilings as a separate cross-check.

## Rule shape, claimants and inputs

### Common rules, 2019–2024 and 2025

Municipal Taxation Act ss.210.1–210.6 and 210.13–210.14 establish the rules. Section 210.1's definitions are in
[this added enactment extract](../2019/sources/310-qc-grant-definitions.txt), PDF p.27, printed p.305;
ss.210.2–210.6 and 210.13–210.14 are in the
[existing enactment extract](../22-property-tax-relief/sources/gap-quebec-grant-2017-amendment.txt),
PDF pp.28–29 and 33. The annual forms implement the same conditions on pp.1–3:

- The claimant resides in Quebec and meets age/ownership requirements at the preceding December 31.
  Because the app records age at the bill year's December 31, eligibility normally starts at app age **66**.
  A spouse merely being 65 does not waive the actual claimant's ownership and other legal conditions.
- The residence is an entirely residential assessment unit with one dwelling and is the claimant's principal
  residence. Exempt rectories are excluded. A municipal bill for the grant year must be issued or issuable to
  the claimant or another co-owner; ownership and principal-residence status must persist to the billing date.
- Ownership duration can include a qualifying transferor spouse's period. Section 210.6 also covers a former
  spouse's period where transfer follows the specified court order, judgment or written separation agreement.
  This deeming rule already existed; it is not a new election introduced after 2019. The form's p.3 explains
  spouse-to-spouse transfers and its p.2 lines 24–26 collect duration and transfer information.
- Family income is the claimant's and eligible spouse's Quebec line 275 for the preceding year. Each form's
  p.1 footnote requires worldwide income for a person who was not resident in Canada throughout that year.
  Page 3 defines the December 31 spouse, including the under-90-day separation and qualifying death cases.
- A current municipal potential grant **or** a prior-roll final-year award can support a claim. All co-owners
  share one property entitlement, can agree how to split it and file separate forms. The allocation is not
  automatically their legal ownership percentages. Section 210.14 allows the Minister to allocate if they
  cannot agree. Page 2 lines 44–46 add the two roll amounts and deduct other co-owners' claims.
- The grant is claimed at line 462 of the preceding year's return. It is not a municipal bill reduction.
  For the existing net-bill accounting, the amount already reflected for this program must therefore be zero.

These rules are unchanged historical eligibility conditions. They do not call for new program ids by year.
The existing household approximation does not separately identify each co-owner's eligibility, residence at
billing or the qualifying transfer document. Treat stated ownership duration as including only legally deemed
years; do not infer eligibility from a spouse's age alone when describing the legal program.

### Calculation and the retroactive 2021 correction

In the existing input-driven design, let `P` be the municipality's potential grant for this calendar year,
`E` the all-owner awards for the last year of the preceding roll, and `O` other co-owners' current claims.
For 2020–2024 the same calculation as 2025 is:

```text
wholePropertyGrant = roundToWholeDollar(min(500, P) + E)
claimantGrant = max(0, wholePropertyGrant - O)
```

The annual p.2 forms give `P` at line 41, `E` at line 43, sum at line 44, `O` at line 45 and the result at
line 46. Footnote 2 fixes `E` to the last year of the **preceding assessment roll**, not automatically last
calendar year. For example, the 2024 form uses 2023, 2022 or 2021 for rolls starting in 2024, 2023 or 2022.
Never invent a carryover from the previous simulated year's entitlement.

The 2017 enactment, s.210.7, initially placed $500 on the entire result. Read it with
[2021 chapter 14, s.13](../22-property-tax-relief/sources/gap-quebec-grant-2021-cap-amendment.txt),
Gazette PDF p.9, printed p.2953. That section removes the total cap and caps the current-roll product before
adding `E`. Its application clause covers grant applications filed after September 23, 2016. The official
[explanatory notes](../2021/sources/310-qc-cap-explanatory-notes.txt), PDF pp.13–14, printed pp.12–13,
call this a technical correction to reflect the applicable fiscal policy. Assent was June 2, 2021, shown on
PDF p.1. The 2019–2021 forms already separate the capped current-roll amount and the carryover.
**Use the corrected increment-cap shape for every target year; there is no mid-year 2021 prorating.**

Section 210.8 rounds the whole-property result to dollars, with .5 rounding upward. Section 210.7 sets the
non-averaged municipality calculation from eligible first-roll-year municipal rates, assessment values and
average dwelling values; `D = round4(F/G + 0.075)`. Section 210.9 handles assessment averaging. These affect
the municipality's **year-specific** `P`; the engine consumes its notice, rather than reproducing them.
The [existing appendix](../22-property-tax-relief/west-qc.md#phase-1b-assessment-formula-and-claim-allocation--closed)
defines the assessment variables and rounding. They are not additional YAML parameters read by this handler.

The regulation cross-reference in s.210.7 concerns the prescribed assessment-roll summary used for `F/G`;
the relevant instrument is the
[Regulation respecting the real estate assessment roll, F-2.1, r.13](https://www.legisquebec.gouv.qc.ca/en/document/cr/F-2.1,%20r.%2013).
Its direct HTML/PDF retrieval failed (502/403), so no independently retrieved historical regulation text is
claimed here. No numerical parameter in the paste blocks depends on reconstructing that summary: the Act
and each year's official claim form state the age, ownership, ceiling and cap directly. Rebuilding the
municipality's assessment calculator would require a separate regulation/roll review.

### 2019: legacy carryover is a real additional rule

The final paragraph of s.210.7 in the
[2017 enactment](../22-property-tax-relief/sources/gap-quebec-grant-2017-amendment.txt), PDF p.31,
printed p.309, expressly deems `E` to be $500 when it exceeds $500 **and the preceding roll ends in 2016**.
The 2021 amendment does not repeal that paragraph. The
[current official French consolidation](https://www.legisquebec.gouv.qc.ca/fr/pdf/lc/F-2.1.pdf),
PDF pp.66–67, s.210.7 final paragraph, retains it; the provision's amendment history lists 2017 c.1 s.44 and
2021 c.14 s.13. The raw consolidation download returned 403, but its official indexed PDF was readable;
the hash-verifiable 2017 and 2021 enactments are the cached evidence.

The [2019 English form](../2019/sources/310-qc-grant-form.txt), p.2 line 43, actually prints a $500 maximum
against the preceding-roll award too. The
[French form](../2019/sources/310-qc-grant-form-fr.txt), p.2 line 43, confirms this annotation.
Their footnote 2 explicitly allows a 2017–2019 current roll, hence a preceding roll ending in 2016.
The 2020–2024 forms remove the line-43 maximum and their ordinary three-year-roll examples no longer reach 2016.

There is a **scope discrepancy**: the 2019 forms print the line-43 maximum without a roll-year qualification;
the Act limits the special deeming rule to `E` from a roll ending in 2016. Do not silently generalize it to
every later carryover, or infer that the 2021 correction removed the 2016 rule. For a statutory calculation:

```text
Eused = min(E, 500) if precedingRollFinalYear == 2016, otherwise E
wholePropertyGrant = roundToWholeDollar(min(500, P) + Eused)
claimantGrant = max(0, wholePropertyGrant - O)
```

**Implementation recommendation:** introduce a separate id, for example
`qc-senior-municipal-tax-increase-grant-legacy-carryover`, for the 2019 path. Keep the four existing parameters
at `65`, `15`, `51700` and `500`; add data parameters such as `legacyRollEnd: 2016` and
`legacyCarryoverMaximum: 500`, plus a household fact for the preceding roll's final year. Apply the condition
using those data parameters, not a hard-coded calendar-year check. Source both added parameters to s.210.7's
final paragraph. The existing schema and handler cannot express this condition with their four parameters.

An alternative is to accept an explicitly **already adjusted** form-line-43 amount rather than raw prior awards.
Then the ordinary addition can work, but the UI/input contract must explain that adjustment. The current
contract says actual preceding-roll awards, so simply pasting the four-parameter 2019 entry would leave a
material rule unimplemented. No complete ready-to-paste 2019 block is supplied for the existing schema.

The form/Act discrepancy for non-2016 carryovers exceeding $500 needs an explicit implementation/review
decision. Prefer the Act's conditional rule; retain the form annotation as evidence rather than imposing an
unsupported universal carryover cap. If an exceptional extended roll reaches a 2016 preceding year after
2019, the same statutory condition still applies; calendar year alone must not decide the cap.

The English 2019 form's p.1 cessation paragraph refers to a 2018 bill, although the opening paragraph, bill
eligibility bullet and line 41 all concern 2019. The French p.1 cessation paragraph correctly refers to the
2019 billing date, consistent with s.210.5. This is a document inconsistency, not a different eligibility year.

## Ready-to-paste YAML: unchanged shape, 2020–2024

These blocks use the 2025 documented entry's exact key structure. Add the corresponding official form URL
to the province file's existing top-level `sources` list; source entries are supplied after each block.
No statutory parameter is estimated. The entry-level `estimated: true` retains the existing implementation's
**unpublished proxy**: it substitutes the simulated year's Quebec family income for the required preceding
year's income. It does not mark the published ceiling, age, ownership period or cap as estimated.

### 2020

```yaml
propertyRelief:
  - name: Grant for seniors to offset a municipal tax increase
    program: qc-senior-municipal-tax-increase-grant
    scope: provincial
    estimated: true     # 2019 line-275 family income is required; the engine proxies it with this year's income
    params:
      ageAtPriorYearEnd: 65
      ownershipYears: 15
      familyIncomeLimit: 52600
      newRollMaximum: 500
```

```yaml
  - {label: "Revenu Quebec TP-1029.TM-V (2019-11): 2020 grant, 2019 return", url: "https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2019-11).pdf"}
```

### 2021

```yaml
propertyRelief:
  - name: Grant for seniors to offset a municipal tax increase
    program: qc-senior-municipal-tax-increase-grant
    scope: provincial
    estimated: true     # 2020 line-275 family income is required; the engine proxies it with this year's income
    params:
      ageAtPriorYearEnd: 65
      ownershipYears: 15
      familyIncomeLimit: 53300
      newRollMaximum: 500
```

```yaml
  - {label: "Revenu Quebec TP-1029.TM-V (2020-11): 2021 grant, 2020 return", url: "https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2020-11).pdf"}
```

### 2022

```yaml
propertyRelief:
  - name: Grant for seniors to offset a municipal tax increase
    program: qc-senior-municipal-tax-increase-grant
    scope: provincial
    estimated: true     # 2021 line-275 family income is required; the engine proxies it with this year's income
    params:
      ageAtPriorYearEnd: 65
      ownershipYears: 15
      familyIncomeLimit: 54700
      newRollMaximum: 500
```

```yaml
  - {label: "Revenu Quebec TP-1029.TM-V (2021-11): 2022 grant, 2021 return", url: "https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2021-11).pdf"}
```

### 2023

```yaml
propertyRelief:
  - name: Grant for seniors to offset a municipal tax increase
    program: qc-senior-municipal-tax-increase-grant
    scope: provincial
    estimated: true     # 2022 line-275 family income is required; the engine proxies it with this year's income
    params:
      ageAtPriorYearEnd: 65
      ownershipYears: 15
      familyIncomeLimit: 58200
      newRollMaximum: 500
```

```yaml
  - {label: "Revenu Quebec TP-1029.TM-V (2022-12): 2023 grant, 2022 return", url: "https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2022-12).pdf"}
```

### 2024

```yaml
propertyRelief:
  - name: Grant for seniors to offset a municipal tax increase
    program: qc-senior-municipal-tax-increase-grant
    scope: provincial
    estimated: true     # 2023 line-275 family income is required; the engine proxies it with this year's income
    params:
      ageAtPriorYearEnd: 65
      ownershipYears: 15
      familyIncomeLimit: 61200
      newRollMaximum: 500
```

```yaml
  - {label: "Revenu Quebec TP-1029.TM-V (2023-11): 2024 grant, 2023 return", url: "https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1029.TM-V(2023-11).pdf"}
```

## Continuity with 2025 and implementation checks

The [2025 claim form](../22-property-tax-relief/sources/gap-quebec-form-2025-grant.txt),
TP-1029.TM-V (2024-11), p.1 and p.2 lines 41–46, independently establishes the neighbouring values.

| Parameter or rule | 2024 | 2025 | Conclusion |
| --- | --- | --- | --- |
| Prior year-end age | 65 at December 31, 2023 | 65 at December 31, 2024 | Same age rule |
| Consecutive ownership | 15 years at that date | 15 years at that date | Same transfer/deeming rules |
| Prior-year family-income ceiling | 61,200 on 2023 line-275 income | 62,900 on 2024 line-275 income | Published increase of 1,700; data only |
| Current-roll maximum | 500 | 500 | Same cap before carryover |
| Prior-roll award | Line 43, all owners, fixed preceding-roll final year | Same | No general 500 carryover cap |
| Other co-owners' claims | Subtract line 45 from line 44 | Same | One property entitlement |
| Program form | Provincial grant/refund on previous return | Same | Same program id and accounting |

The 2026 YAML's ceiling of 64,200 continues that sequence, as documented in #22. There is no new claimant
election, age change or program conversion between 2020 and 2025 in the forms and enactments checked.

For the implementing coder's independent cases (arithmetic only, no engine output or changed baseline):

- For each year, prior-year family income exactly at the table's ceiling passes; one dollar above fails.
  Prior-year age 64 fails, 65 passes; ownership 14 fails, 15 passes, with the other legal conditions met.
- For 2020–2024 and a preceding roll after 2016: `P=500, E=620, O=0` gives **1,120**, not 500 or 1,000.
  With `O=320`, the claimant receives **800**, leaving the other claimant's 320 within the same 1,120 total.
- For 2019 with a preceding roll ending in 2016: `P=300, E=700, O=0` gives **800**, not the current
  handler's unadjusted 1,000. At `E=500` it also gives 800; at `E=499` it gives 799.
- To distinguish the statutory condition from a universal cap: in 2019 with preceding-roll final year 2018,
  `P=300, E=700, O=0` gives **1,000 under s.210.7**, while the form's unqualified line-43 annotation would
  give 800. This is the documented source discrepancy; do not hide it in an expectation.
- For rounding: `P=223.49, E=0, O=0` gives **223**; `P=223.50` gives **224**. A valid carryover can
  support relief with `P=0`; blank required facts must remain incomplete rather than becoming zero.

## Estimates, sourcing limits and handoff

All four statutory parameters were found in an official annual form for every year. There are no indexed,
interpolated or secondary-source values. The only retained estimate is the existing prior-income proxy
explained above. Municipality-issued potential grants and actual prior awards are household-specific inputs;
no province-wide average, property-tax percentage or assumed carryover was substituted.

The outstanding handoff decision is how to represent the 2019 statutory legacy condition and the broader
historical form annotation: a new program id with the preceding-roll final year is recommended. No new
schema or rule is implemented in this research PR. The blocked regulation retrieval affects only a future
assessment-roll reconstruction, not the four directly published parameters or this notice-input design.
Claimant-level legal conditions and prior-year income remain the existing model's limitations.

No claim is made to have retrieved a historical web snapshot for every year: the dated official forms are
the annual program publications. The 2017/2021 enactments and 2021 official explanatory notes establish
legal continuity. The live Montreal/Finance pages already cached under #22 provide contextual corroboration.
Shelter Allowance and the solidarity housing component remain separate from this #310 municipal-grant back-fill,
as scoped in the [QC appendix](../22-property-tax-relief/west-qc.md#quebec).
