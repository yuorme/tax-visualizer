# Ontario seniors' property tax relief, 2019–2024 (#310 research)

Checked **2026-11-28**. Research only; no data, engine, tests or goldens change.
Class: **Data**. Dispatch: **Codex Sol (`gpt-6.1-sol`), `xhigh`**. The session does not expose its runtime model ID.
This note implements the Ontario research portion of [#310](https://github.com/yuorme/tax-visualizer/issues/310).

## Result and scope

All six years have OSHPTG, senior OEPTC and Toronto's property-tax-increase cancellation.
OSHPTG is a provincial grant; OEPTC is a refundable credit paid through OTB; Toronto cancellation forgives
eligible increases on the tax account. Toronto's parallel deferral is repayable financing, not tax forgiveness,
and gets no relief YAML. These findings concern the three Ontario paths retained by
[the #22 inventory](../22-property-tax-relief.md), not every municipal assistance scheme across Ontario.

The provincial formulas for the supported no-child single and married/common-law senior households have
the same shape throughout 2019–2024 and in the documented 2025 design. Annual OEPTC amounts change as data.
Toronto's ordinary cancellation formula also continues, but **2019 ownership eligibility differs from 2020+**.
Provincial legislation also expressly extends the mobile-home site-tax method to land-lease homes from
**January 1, 2020**, through a retroactive 2025 amendment; that date splits the 2019 OEPTC benefit period.
There is also a **separate $50 Toronto co-operative housing grant effective January 1, 2024**, enacted in 2025.
It has no entry for 2019–2023 and cannot use the cancellation formula.

Two existing implementation omissions must travel with this research: OSHPTG's statutory small-award rule
and OEPTC's senior single-parent/custody paths. They are not historical introductions or permission to
change locked goldens in this research PR. The YAML below reproduces the existing handler's supported paths;
it does not resolve those omissions or claim complete statutory coverage.

## Year convention and source handling

For benefit year `b`, OSHPTG uses income, paid property tax, Ontario residence and age at December 31 of `b−1`.
OEPTC means the annual entitlement for **July `b` through June `b+1`**, using `b−1` income and occupancy costs.
Toronto cancellation concerns calendar-year `b` levies and the applicable household-income documentation.
Do not label a July–June entitlement as actual cash received in calendar year `b`.

| Benefit / bill year | Provincial income, costs and age reference | OEPTC entitlement period | Application |
|---|---|---|---|
| 2019 | 2018; December 31, 2018 | July 2019–June 2020 | [2018 ON-BEN](../2019/sources/310-on-onben.txt), PDF pp.1–2 |
| 2020 | 2019; December 31, 2019 | July 2020–June 2021 | [2019 ON-BEN](../2020/sources/310-on-onben.txt), PDF pp.1–3 |
| 2021 | 2020; December 31, 2020 | July 2021–June 2022 | [2020 ON-BEN](../2021/sources/310-on-onben.txt), PDF pp.1–2 |
| 2022 | 2021; December 31, 2021 | July 2022–June 2023 | [2021 ON-BEN](../2022/sources/310-on-onben.txt), PDF pp.1–2 |
| 2023 | 2022; December 31, 2022 | July 2023–June 2024 | [2022 ON-BEN](../2023/sources/310-on-onben.txt), PDF pp.1–2 |
| 2024 | 2023; December 31, 2023 | July 2024–June 2025 | [2023 ON-BEN](../2024/sources/310-on-onben.txt), PDF pp.1–2 |

ON-BEN's opening instructions identify the one spouse who applies for both credits and the grant; its OSHPTG
application identifies prior-year ownership, occupancy, tax paid and age 64. The 2019 form uses four-digit
line numbers; later forms use five-digit numbers. That administrative change needs no new `program` id.

Existing caches were reused for the 2019, 2020 and 2021 provincial tax-provision pages, #22's 2025 sheets,
the 2019 Toronto form and Code 767. New PDF/HTML caches were made with `npm run fetch-source`.
The public e-Laws pages now return a JavaScript shell, which the fetch command could not extract.
The `310-on-taxation-act`, `310-on-general-regulation` and `310-on-2025-retroactive-amendments` caches
therefore use the same script's exported
HTML extraction, provenance and index helpers on the government's official document API. Their headers
explicitly identify this fallback; each SHA-256 covers the **entire original API JSON**, before extracting
the named sections. The full statutes are not silently represented as fully cached documents.

## Legislation and continuity checked

Read Taxation Act, 2007, **ss.23, 98, 103.2–103.11, 103.13 and 104.1**, in these historical versions:

| Year | Historical consolidation and effective interval containing January 1 | Cached sections |
|---|---|---|
| 2019 | [v44](https://www.ontario.ca/laws/statute/07t11/v44), December 6, 2018–March 25, 2019 | [Act](../2019/sources/310-on-taxation-act.txt) |
| 2020 | [v48](https://www.ontario.ca/laws/statute/07t11/v48), January 1–March 24, 2020 | [Act](../2020/sources/310-on-taxation-act.txt) |
| 2021 | [v51](https://www.ontario.ca/laws/statute/07t11/v51), January 1–April 18, 2021 | [Act](../2021/sources/310-on-taxation-act.txt) |
| 2022 | [v56](https://www.ontario.ca/laws/statute/07t11/v56), January 1–September 7, 2022 | [Act](../2022/sources/310-on-taxation-act.txt) |
| 2023 | [v58](https://www.ontario.ca/laws/statute/07t11/v58), December 8, 2022–May 17, 2023 | [Act](../2023/sources/310-on-taxation-act.txt) |
| 2024 | [v60](https://www.ontario.ca/laws/statute/07t11/v60), December 4, 2023–March 31, 2024 | [Act](../2024/sources/310-on-taxation-act.txt) |

The extracted text of s.103.4, ss.103.10–103.11 and s.104.1 is identical across these six versions.
Section 23 indexes the applicable OEPTC dollar amounts; it does not index OSHPTG's $500 or income thresholds.
The annual official publications below establish the year's indexed values, rather than an inferred CPI series.
The consolidations carry warnings about later retroactive amendments. Those warnings are preserved in the
caches; the year-specific CRA forms and annual Finance publications independently confirm the ordinary
owner/renter amounts here. The consequential retroactive site-tax change is documented below; the unamended
historical consolidations alone are insufficient for that path.

O. Reg. 37/09, General, **s.3(1)–(2)** requires the designated principal-residence address(es) on the return.
Read the applicable [v6 extract](../2019/sources/310-on-general-regulation.txt), effective May 15, 2017–
February 11, 2021; [v7 extract](../2021/sources/310-on-general-regulation.txt), February 12, 2021–August 23,
2023; and [current extract](../2024/sources/310-on-general-regulation.txt), from August 24, 2023.
The s.3 rule is unchanged. Section 4 was already revoked in 2017; it is not a missing historical benefit.

### Retroactive provincial site-tax extension: January 1, 2020

[S.O. 2025, c.15, Schedule 17](../2024/sources/310-on-2025-retroactive-amendments.txt), **ss.1, 8, 9(1),
12–13 and 18(6)**, expressly extends the mobile-home treatment to **land lease homes and prescribed
specified homes**, deemed effective January 1, 2020. Section 8 changes the s.98 residence/occupancy-cost
rules; s.9(1) changes the monthly OEPTC residence definition; s.12 changes co-owner cost allocation;
s.13 changes OSHPTG's tax and ownership rules. The relevant cost is home tax plus the amount paid to the
site owner reasonably attributable to tax on the site. It is not the whole site rent or an assumed 20%
of every site payment. A new prescribed-home category cannot be inferred without the prescription.

This is an **eligible-cost/claimant distinction**, not a change to the dollar thresholds or taper formulas:

| Entitlement | Consequence of the enacted date |
|---|---|
| 2019 OSHPTG | The new express site-tax extension is not yet in force. Existing mobile-home, beneficial-ownership and qualifying paid-up-lease rules still apply; do not describe every land-lease owner as having no program. |
| 2020–2024 OSHPTG | The express extension is in force for these annual grants. Their preceding-year costs are still the grant's cost reference; the commencement date does not convert them to current-year costs. |
| July–December 2019 OEPTC months | Before the extension's effective date. Apply the older eligible-cost rules to the 2018 reference-year costs. |
| January–June 2020 OEPTC months, within **2019** benefit year | After the effective date, with the same 2018 reference-year costs. A land-lease/site-tax case may need a different eligible occupancy amount for these six months. |
| July 2020 onward: 2020–2024 OEPTC benefit years | Entire periods follow the extended rule; their own preceding-year costs/income still apply. |

The split-period conclusion is a **legal-timing inference** from the explicit commencement and the monthly
credit, not a retrieved CRA split-year example. No administrative example for this transition was found.
Do not simply halve a whole family's credit: only the affected eligible-cost path changes, and income,
occupancy caps and the grant overlap must be computed for each applicable month. Ordinary owners/renters
in the supplied YAML have no change from this extension.

The current scalar parameters cannot select residence types, isolate the tax component of a site payment,
or select different rules for six months. Exact support needs those inputs and a new rule-shape id, for
example `ontario-energy-property-tax-credit-senior-site-tax-overlap`, with data-driven eligible periods;
OSHPTG likewise needs an eligibility-aware revision if site-tax allocation is introduced. Preserve one
award per program rather than adding a second grant on top of the same tax. No year checks or invented
flat deductions can encode this distinction. Keep the published annual values below for ordinary cases.

The same Schedule's **ss.3(5), 9(2), 10–11 and 18(3)** makes monthly indexing/senior-threshold wording
retroactive to July 1, 2011. Those amendments reinforce the benefit-month convention; the official annual
Finance/CRA amounts below remain the direct source for the indexed amounts, rather than recalculating them
from an unamended historical consolidation.

## OSHPTG: every existing parameter, all six years

These parameters apply to each benefit year **2019, 2020, 2021, 2022, 2023 and 2024** without indexing.
The grant began in 2009; the $500 / 3.33% schedule applies from 2010. None of these six years is absent.

| Existing YAML key | 2019–2024 value | Effective rule / precise figure location |
|---|---:|---|
| `ageAtPriorYearEnd` | 64 | Each year's ON-BEN OSHPTG application; Act s.104.1(2), condition 1: "at least 64 years old" |
| `maximum` | 500 | Act s.104.1(3), A(b)(ii), years after December 31, 2009; annual Finance page, Property Tax → OSHPTG |
| `rate` | 0.0333 | Act s.104.1(3), B(b), years after December 31, 2009; annual Finance page prints 3.33% |
| `threshold.single` | 35000 | Act s.104.1(3), C(a); annual Finance page, Property Tax → OSHPTG |
| `threshold.couple` | 45000 | Act s.104.1(3), C(b); same location |
| `cutoff.single` | 50000 | [Official OSHPTG Q&A](../22-property-tax-relief/sources/on-grant-2026.txt), Q9; unchanged Act formula and s.104.1(8): $500 − 0.0333 × $15,000 = $0.50, not payable |
| `cutoff.couple` | 60000 | Same Q9 and statutory calculation using the $45,000 threshold |

Annual Finance sources for the $500, 3.33%, $35,000 and $45,000 figures are:
[2019](../2019/sources/provincial-ontario-benefits.txt),
[2020](../2020/sources/provincial-ontario-benefits.txt),
[2021](../2021/sources/provincial-ontario-benefits.txt),
[2022](../2022/sources/310-on-tax-provisions.txt),
[2023](../2023/sources/310-on-tax-provisions.txt), and
[2024](../2024/sources/310-on-tax-provisions.txt).
In each, find **Property Tax → Ontario Senior Homeowners' Property Tax Grant**; the figure sentence starts
"The maximum grant is $500". These official annual sources also establish that the program remains a grant.

The base is **eligible prior-year property tax actually paid**, capped at $500 before the income reduction.
It is not assessed value or a flat $500 payment. Only one spouse applies, the same claimant as OEPTC;
where only one spouse meets the senior age test, that spouse applies. Act s.104.1(1.1)–(2), (5) and (5.1)
also covers qualifying paid-up life/10-year leases, beneficial ownership/trusts and mobile-home tax shares.
Non-spouse co-owners use their own eligible shares, not a second claim on the entire bill.

The archived [Ontario guide](../2019/sources/238-on-guide.txt), **Completing Form ON-BEN** and
**Involuntary separation**, explicitly permits separate or couple applications for spouses occupying separate
principal residences for medical reasons. That option predates this research period; it is not a new election
introduced during 2019–2024. The single stationary household in the current engine does not represent that case.
Use adjusted family net income under the cited Act definitions, with the relevant UCCB/RDSP adjustments;
do not substitute taxable income or remove GIS merely because it is non-taxable.

**Existing-handler gap, all years including 2025:** s.104.1(7)–(8), effective from 2011, pays $25 when the
calculated grant is greater than $0.50 but less than $25; $0.50 or less pays nothing. The current handler's
continuous taper plus the endpoint cutoff does not implement that rule. At tax of at least $500 and single
AFNI $49,900, the calculation is $3.83 and the statutory award is **$25**, not $3.83. At $50,000 it is zero.
No existing parameter can express this floor. The correction is now tracked separately in
[#317](https://github.com/yuorme/tax-visualizer/issues/317), including its data parameter and independently
verified tests; this research PR records the evidence and leaves that implementation to #317. This is a shared
implementation correction, not a historical formula change. Do not invent a 2019-specific formula or change
the taper rate to approximate the minimum.

## Senior OEPTC: annual parameters and figure locations

The following table gives **every changing parameter**. Effective date is July 1 of the named year;
the income/cost year is the preceding calendar year. `propertyMax` means the cap on the **10% increment**,
not the total property component. The last two columns are cross-checks, not extra YAML keys.

| Benefit year | `energyMax` | `propertyBase` | `propertyMax` | `thresholdSingle` | `thresholdFamily` | Total property maximum | Total OEPTC maximum |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2019 | 237 | 503 | 473 | 29581 | 35497 | 976 | 1213 |
| 2020 | 241 | 512 | 483, derived | 30143 | 36172 | 995 | 1236 |
| 2021 | 243 | 517 | 487 | 30415 | 36497 | 1004 | 1247 |
| 2022 | 249 | 529 | 499 | 31144 | 37373 | 1028 | 1277 |
| 2023 | 265 | 564 | 531 | 33169 | 39803 | 1095 | 1360 |
| 2024 | 277 | 589 | 555 | 34661 | 41594 | 1144 | 1421 |

| Year | Source file and page/section | Quote or figure location |
|---|---|---|
| 2019 | [Single senior sheet](../2019/sources/310-on-oeptc-single.txt), PDF p.1 lines 1, 11–16; p.2 lines 17–29. [Finance](../2019/sources/provincial-ontario-benefits.txt), Sales Tax → Other Ontario Measures → OEPTC, senior paragraph. | Sheet prints 20%, 237, 10%, 473, 503, 29,581, 2%; Finance prints family 35,497 and full property maximum 976. |
| 2020 | [Finance](../2020/sources/provincial-ontario-benefits.txt), same OEPTC heading, opening and senior paragraphs. [Act](../2020/sources/310-on-taxation-act.txt), ss.103.9–103.10. | Energy 241; senior base 512; full property maximum 995; income thresholds 30,143 / 36,172; reduction 2%. Increment cap **483 = 995 − 512**, not separately retrieved on a CRA sheet. |
| 2021 | [Finance](../2021/sources/provincial-ontario-benefits.txt), same heading and paragraphs. [Indexed CRA sheet evidence](../2021/sources/310-on-oeptc-single-indexed.txt), worksheet lines 11–16; raw PDF returns 404. [Act](../2021/sources/310-on-taxation-act.txt), ss.103.9–103.10. | CRA indexed text explicitly prints incremental cap 487 on line 13, base 517 on line 14 and energy 243 on line 11. Finance supplies full property maximum 1,004, thresholds 30,415 / 36,497 and reduction 2%. Arithmetic cross-check: 1,004 − 517 = 487. |
| 2022 | [Single senior sheet](../2022/sources/310-on-oeptc-single.txt), PDF p.1 lines 1, 11–16; p.2 lines 17–29. [Finance](../2022/sources/310-on-tax-provisions.txt), same OEPTC heading. | Sheet prints 249, 499, 529, 31,144 and 2%; Finance prints family 37,373 and full property maximum 1,028. |
| 2023 | [Single senior sheet](../2023/sources/310-on-oeptc-single.txt), PDF pp.1–2, same lines; [couple sheet](../2023/sources/310-on-oeptc-couple.txt), Steps 1–5; [Finance](../2023/sources/310-on-tax-provisions.txt), OEPTC. | Single sheet: 265, 531, 564, 33,169; couple Step 4: 39,803. Step 5 explicitly overlaps the **2023** OSHPTG. |
| 2024 | [Single senior sheet](../2024/sources/310-on-oeptc-single.txt), PDF pp.1–2, same lines; [couple sheet](../2024/sources/310-on-oeptc-couple.txt), Steps 1–5; [Finance](../2024/sources/310-on-tax-provisions.txt), OEPTC. | Single sheet: 277, 555, 589, 34,661; couple Step 4: 41,594. Step 5 explicitly overlaps the **2024** OSHPTG. |

Every year's fixed parameters are `ageAtPriorYearEnd: 64`, `rentShare: 0.2`, `propertyRate: 0.10`,
and `rate: 0.02`. Age is on the dated ON-BEN forms and the worksheet opening paragraph; rent share is
worksheet line 1 / Step 1 and each annual Finance OEPTC opening paragraph; the 10% and 2% rates are
worksheet lines 12 and 21 / Steps 3–4 and the annual senior paragraph. The Act defines senior at s.103.4,
the energy calculation at s.103.9(3), and the senior property calculation at s.103.10(3).

For ordinary full-year owner/renter accommodation, the same computation works for all six years:

```text
O = eligible prior-year property tax + 0.20 × eligible prior-year rent
E = min(O, energyMax)
P = min(O, propertyBase + min(0.10 × O, propertyMax))
raw = max(0, E + P − 0.02 × max(0, priorYearAFNI − applicableThreshold))
overlap = max(0, max(0, raw + benefitYearOSHPTG − E) − O)
OEPTC = max(0, raw − overlap)
```

The senior schedule **replaces** the ordinary OEPTC; it is not an additive senior bonus. The same-benefit-year
grant belongs in the overlap, even though both use prior-year costs. At low income and $600 eligible tax,
the property component `P` is $563, $572, $577 and $589 in 2019–2022, respectively, and $600 in 2023–2024.
The grant is $500 and raw credit is `P + E`; overlap is `P + $500 − $600`, leaving final OEPTC `$100 + E`
in every year. Thus grant plus credit is `$600 + E`, preserving the energy component above the property tax.

**Existing-handler gap, not a historical change:** s.103.10(3) gives the family threshold to a senior with
a qualified dependent; subsection (4) has a distinct shared-custody calculation. The official
[2024 sheet index](../2024/sources/310-on-oeptc-sheet-index.txt)
lists separate no-child, sole-care and shared-care senior sheets. The current `usesSeniorOeptc` route excludes
single seniors with children. That exclusion is an implementation limit, not evidence that they receive
the ordinary under-64 schedule. The family/custody rules are already in all six historical Act extracts.
An expanded handler needs claimant/custody support, not different annual dollars. If adding a distinct path,
use a new id such as `ontario-energy-property-tax-credit-senior-family-overlap`; no year test is justified.
Student residences, reserves, long-term-care amounts, monthly residence changes and OTB payment aggregation
also remain outside these ordinary full-year owner/renter blocks, as in the 2025 implementation. Act s.103.3
and each retrieved sheet's ending describe the existing monthly versus deferred June single-payment choice,
the $360 single-payment threshold and the $2 / $10 small-payment rules. These are unchanged payment rules,
not a new 2019–2024 election or scalar parameters of the current property-relief handler.

## Toronto: annual parameters, legal changes and boundaries

Fixed parameters for all six years: `seniorAge: 65`, `allowanceAge: 60`, `assessmentLimit: 975000`,
and `minimum: 10`. Ages are reached during the bill year, not at its preceding year end. Limits are inclusive.
The 60–64 route is an OAS Allowance route; it does not open cancellation to every age-50 pension recipient.
The 2019 and 2021 forms print the correct Allowance description; some budget summaries use imprecise GIS wording.

| Bill year | `incomeLimit` | `firstTimeIncreaseRate` | Effective date / source file and precise location |
|---|---:|---:|---|
| 2019 | 41228 | 0.0358 | Annual 2019 award. [2019 application](../22-property-tax-relief/sources/gap-municipal-toronto-application-2019.txt), PDF p.2, cancellation requirements: 41,228; 975,000; 65 / 60–64; $10. [Budget](../2019/sources/310-on-toronto-budget.txt), PDF p.97, Table 3: 3.58% total residential impact. |
| 2020 | 45000 | 0.0424 | [Bylaw 525-2020](../2020/sources/310-on-toronto-bylaw-525.txt), s.1(3), PDF p.2, explicitly applies 45,000 to **2020 and 2021**; enacted June 30, 2020. [2020 finance report](../2020/sources/310-on-toronto-covid-finance-report.txt), PDF p.4: 4.24% already approved, comprising 2%, 1.5% and 0.74%. |
| 2021 | 45000 | 0.022 | Same bylaw; [2021 form](../2021/sources/310-on-toronto-application.txt), PDF p.2. [Budget](../2021/sources/310-on-toronto-budget.txt), PDF p.11: 0.7% residential plus 1.5% City Building Fund; sum 2.2%. |
| 2022 | 46305 | 0.044 | [Bylaw 123-2022](../2022/sources/310-on-toronto-bylaw-123.txt), s.1(1)(a), PDF p.1, enacted February 17, 2022. [Budget](../2022/sources/310-on-toronto-budget.txt), PDF p.5: 2.9% and 1.5%; sum 4.4%. Assessment/age continuation at PDF p.67. |
| 2023 | 55000 | 0.070 | [Bylaw 170-2023](../2023/sources/310-on-toronto-bylaw-170.txt), s.1, PDF p.1, enacted February 15, 2023. [Budget](../2023/sources/310-on-toronto-budget.txt), PDF p.5: 5.5% and 1.5%; sum 7.0%; eligibility at PDF p.39. |
| 2024 | 57112 | 0.095 | [Adopted council decision CC15.1](https://secure.toronto.ca/council/agenda-item.do?item=2024.CC15.1), part 10, and [implementation report](../2024/sources/310-on-toronto-budget-implementation.txt), PDF pp.6–7: effective **January 1, 2024**. [Bylaw 819-2024](../2024/sources/310-on-toronto-bylaw-819.txt), s.2, enacted July 25, confirms 57,112. [Budget](../2024/sources/310-on-toronto-budget.txt), PDF p.9: 8% plus 1.5% = 9.5%. |

The common legal source is [Code 767](../22-property-tax-relief/sources/gap-municipal-toronto-code767.txt),
**767-5.1 through 767-5.4**, PDF pp.12–18. Section 5.4A gives the ages and assessment ceiling; 5.4B gives
the $10 minimum, current qualifying increase plus prior cancelled increases still payable, and the loss of
carryover after two consecutive years without an approved application. Section 5.1 defines gross annual
levies before cancellation/deferral and excludes construction/improvement-driven increases. The cached
consolidation is dated May 2023; the dated amending bylaws override its stale income limits.

Several tempting historical figures are **not final annual values**. The June 2020 report's $42,052 is the
pre-amendment CPI result; bylaw 525 replaces it with $45,000 for the 2020 annual program. The proposed 2023
$49,361 CPI limit is superseded by enacted $55,000. The budget summaries have stale year labels in some
eligibility paragraphs; enacted bylaws and the year-specific forms control. None of these annual changes
calls for prorating a year's grant between two income thresholds.

**Claimants and income:** household income is combined **gross income**, not AFNI. The 2019 form, PDF p.1,
requires line 150 for each owner and spouse; PDF p.2 accepts **2018 or 2017** NOAs. That is a documented
older-income option absent from the documented 2025 prior-year-only form. The 2021 form, PDF pp.1–2,
requires **2020** NOAs and line **15000** only for resident owners and their spouses, with proof of residence
elsewhere for excluded owners. The existing indexed
[2023 form evidence](../22-property-tax-relief/sources/gap-municipal-toronto-application-2023-web.txt)
supports line 15000; its indexed official form also specifies 2022 NOAs. The indexed official
[2024 form](https://www.toronto.ca/wp-content/uploads/2024/05/8db0-2024-Tax-and-Water-Relief-Application.pdf),
PDF p.2, specifies 2023 NOAs, but raw download returned 404. Do not claim that annual final forms were
retrieved for 2020 or 2022; the accepted income-document year(s) in those years remain unverified.

**2019 versus 2020+ ownership:** bylaw 525-2020, s.1(1)–(2), adds ownership jointly with people who do not
reside at the property. The [June 2020 report](../2020/sources/310-on-toronto-eligibility-report.txt), PDF pp.1–5,
explains the prior disqualification; the 2021 form confirms the resident-owner income test after the change.
Before that amendment, the additional non-resident owner's presence could disqualify the property.
The 2019 block below therefore applies only to households satisfying the old ownership test.
The current single/couple handler cannot express this ownership distinction, an alternate NOA-year election,
or ownership-duration dates. If those cases are modelled, use a separate ownership-aware historical id
(for example `toronto-property-tax-increase-cancellation-pre2020-ownership`) and corresponding inputs;
income/assessment amounts alone cannot encode them. No new id is needed for the common eligible household
whose only changes are the annual limits and rate. Bylaw 107-2025 changes the ownership reference date from
August 31 to October 31 **for deferral only**: s.1C amends **767-5.3A**, not cancellation's **767-5.4A**.
It does not establish an ownership-date change for cancellation.

**Unresolved cancellation eligibility discrepancy:**
[bylaw 170-2023](../2023/sources/310-on-toronto-bylaw-170.txt), s.1(2), PDF p.1, replaces cancellation's
ELIGIBLE PROPERTY definition with residential classification and assessment limits only. The cached
2023 Code's **767-5.4A**, PDF p.17, has the same wording; it does not repeat deferral's ownership-duration
or principal-residence conditions. Yet the indexed **2024 application**, PDF p.2, cited above requires the
principal residence to have been owned and occupied for at least one year. The statutory and administrative
sources are not reconciled here. Retain the form's requirement as administrative evidence, while flagging
its cancellation-specific legal basis and ownership reference date as unresolved. Do not import deferral's
August 31/October 31 dates into cancellation or infer that cancellation's ownership requirements were abolished.
Cancellation-specific authority or municipal clarification is needed before asserting an exact duration/date rule.

**Amount and estimates:** supply the actual eligible prior levy and approved carryover when known.
The existing fallback is `currentLevy × r / (1 + r)` with no carryover. The published `r` describes the City's
municipal increase including City Building Fund, not a guaranteed percentage increase in every combined
municipal-plus-education bill. Assessment changes also affect individual bills, especially in 2019–2020.
Using that rate on the engine's gross bill and market value for assessed value is an explicit estimate.
Do not call the result a published flat rebate, omit the construction exclusion from an exact calculation,
or automatically apply Toronto relief to a custom province-wide bill.

## Separate Toronto grant from 2024: new program required

The adopted 2024 budget decision proposed $50 flat cancellation/deferral paths for co-operatives and
co-ownership buildings. The decisive later enactment is
[bylaw 107-2025](../2024/sources/310-on-toronto-bylaw-107-2025.txt), **s.1D, new Article 13**, PDF pp.2–5,
and **s.3E**, PDF p.15. Section 3E deems Article 13 effective **January 1, 2024**; Article 13D permits
2024 applications by October 31, 2025. This is 2024 benefit entitlement even if paid later.

| Parameter / eligibility fact | 2024 value | Precise enacted location |
|---|---|---|
| Benefit type and annual award | Separate property-tax **grant**, $50 | New 767-13B, PDF p.3 |
| Household-income ceiling | 57112 inclusive | 767-13A, ELIGIBLE PERSON(1), PDF p.2; 2025 is 60000 |
| Income definition | Gross income of occupants named in the co-operative occupancy agreement and their spouses | 767-13A, HOUSEHOLD INCOME, PDF p.2 |
| Senior age / Allowance route | 65+, or 60–64 with the specified OAS Allowance / widow route | 767-13A, LOW-INCOME SENIOR, PDF p.3 |
| Residence type | Unit owned/operated by a qualifying non-profit housing co-operative | 767-13A, ELIGIBLE PROPERTY, PDF p.2 |
| Occupancy test | Signed occupancy agreement; principal residence for at least one year immediately before October 31 of the award year | 767-13C(2)–(3), PDF p.4 |
| Claimant and account tests | One applicant per unit; co-operative's prior taxes and utilities paid in full | 767-13D opening and 13C(7), PDF p.4 |
| Assessment cap / increase / minimum | No $975,000 cap, levy-increase formula or $10 cancellation minimum in this grant | Article 13A–D, PDF pp.2–5 |

There is **no YAML for this new grant in 2019–2023**. For 2024 use a new id such as
`toronto-co-operative-housing-property-tax-grant`, with agreement/residence inputs and a flat award;
the present cancellation program requires ownership and pays increases plus carryover, so it cannot express
this grant through different parameter values. Preserve the reference-city limitation and avoid treating a
grant paid to a member as cancellation already included in that person's municipal tax account.
The same omission exists in the documented 2025 scope. The final enacted Article 13 explicitly covers
non-profit **co-operatives**; it does not justify extending this $50 grant to all co-ownership buildings.
The 2024 proposal's separate co-ownership treatment remains an open implementation question unless an
additional enacted provision is supplied. Do not invent that extension from the proposal alone.

## Continuity with 2025

The working tree still has no Ontario 2025 `propertyRelief` entries; #232 is adding them. The comparison is
therefore against the 2025 design and official sources already cached in #22, not a fabricated YAML baseline.

| Parameter set | 2024 | Documented 2025 | Finding |
|---|---|---|---|
| OSHPTG | Age 64 prior-year end; max 500; rate 0.0333; thresholds 35000/45000; cutoffs 50000/60000 | Same | Data continuity; statutory $25 minimum remains a shared handler gap. |
| Senior OEPTC | Energy 277; base 589; incremental cap 555; thresholds 34661/41594 | Energy 285; base 606; incremental cap 570; thresholds 35632/42758 | Annual indexed data; same rates, age, occupancy and overlap shape. |
| Toronto ordinary cancellation | Income 57112; rate 0.095 | Income 60000; rate 0.069 | Data changes; assessment 975000, ages 65/60 and minimum 10 continue. |
| Toronto co-operative grant | 50; income 57112; entitlement from January 1, 2024 | 50; income 60000 | Same separately enacted grant; absent from documented handler coverage. |

2025 sources: [single senior sheet](../22-property-tax-relief/sources/on-senior-2025.txt), Steps 2–5;
[couple sheet](../22-property-tax-relief/sources/on-couple-2025.txt), Step 4;
[ON-BEN](../22-property-tax-relief/sources/on-2024-ben.txt), PDF pp.1–2;
[Toronto budget](../22-property-tax-relief/sources/on-toronto-2025.txt), PDF pp.12 and 50;
and bylaw 107-2025, s.1A and Article 13, for the enacted $60,000 limits and co-operative grant.

## Estimates, source limits and implementation handoff

The derived provincial amount is **2020 `propertyMax: 483`**: the official annual Finance page
gives full property cap $995 and base $512; subtraction gives the exact equivalent incremental cap $483.
Mark its program `estimated: true` and retain the derivation comment. For 2021 the official CRA worksheet's
indexed text explicitly states $487, so that value is **not** marked as a derived estimate. Its bounded
indexed evidence is cached separately, with the original hash explicitly unavailable. The legacy 2020/2021
CRA single/couple HTML paths and single/sole-care PDFs tried returned 404; no original PDF is claimed for
those years. Other listed scalar parameters have official figure locations; no secondary-source values or
CPI interpolation are used.

Toronto's 2021, 2022 and 2023 fallback rates are the exact sums of the separately published budgetary and
City Building Fund components: 0.7% + 1.5% = 2.2%, 2.9% + 1.5% = 4.4%, and 5.5% + 1.5% = 7.0%.
Their derivations are retained in the table and YAML comments, under the program's `estimated: true` flag.

The blocks also retain the established `estimated: true` program flags for current-income/current-bill
proxies for prior-year provincial bases and for Toronto's assessment/first-time-increase approximation.
Those flags describe modelled inputs, not uncertainty about a published $500 maximum or age 65 rule.
If a future implementation accepts the actual historical inputs, those proxy reasons can be removed.

Before claiming full coverage, resolve the minimum-grant and single-parent/custody handler gaps, handle the
retroactive site-tax extension and its January 2020 OEPTC transition, add the
co-operative grant as a separate program or state its exclusion, and decide whether to support the older
Toronto ownership/NOA-year cases. The missing 2020/2022 municipal income-document-year instructions and
the proposed co-ownership extension are explicit gaps, not assumptions silently filled with 2025 rules.
Independent reference checks should include the $0.50/$25 grant boundaries, both OEPTC occupancy caps,
mixed-age couples, the single-parent/custody paths, the overlap, Toronto's inclusive limits and $10 minimum,
carryover, 2019 non-resident ownership, the June 2020 amendment, the January 2020 provincial site-tax
transition and the 2024 co-operative introduction.
No application change or golden recapture belongs in this research PR.

## Ready-to-paste blocks for the existing supported paths

These use the documented 2025 key structure and the order required for the OEPTC overlap. Read the
eligibility limitations above before copying. The new co-operative grant and omitted statutory paths
are deliberately not forced into these three handlers. Add the cited official URLs to the implementer's
`sources` list when activating each year.

### 2019

```yaml
propertyRelief:
  - name: Ontario senior homeowners' property tax grant
    program: ontario-senior-homeowners-property-grant
    scope: provincial
    estimated: true   # current income/tax stand in for 2018 income and eligible tax paid
    params:
      ageAtPriorYearEnd: 64
      maximum: 500
      rate: 0.0333
      threshold: {single: 35000, couple: 45000}
      cutoff: {single: 50000, couple: 60000}
  - name: Ontario energy and property tax credit
    program: ontario-energy-property-tax-credit-senior-overlap
    scope: provincial
    estimated: true   # same 2018 proxies; existing no-child single / couple coverage
    params:
      ageAtPriorYearEnd: 64
      rentShare: 0.2
      energyMax: 237
      propertyBase: 503
      propertyRate: 0.10
      propertyMax: 473
      rate: 0.02
      thresholdSingle: 29581
      thresholdFamily: 35497
  - name: Toronto property tax increase cancellation
    program: toronto-property-tax-increase-cancellation
    scope: municipal
    estimated: true   # market-value assessment proxy; first-time increase = levy x r/(1+r)
    params:
      seniorAge: 65
      allowanceAge: 60
      incomeLimit: 41228
      assessmentLimit: 975000
      minimum: 10
      firstTimeIncreaseRate: 0.0358
```

### 2020

```yaml
propertyRelief:
  - name: Ontario senior homeowners' property tax grant
    program: ontario-senior-homeowners-property-grant
    scope: provincial
    estimated: true   # current income/tax stand in for 2019 income and eligible tax paid
    params:
      ageAtPriorYearEnd: 64
      maximum: 500
      rate: 0.0333
      threshold: {single: 35000, couple: 45000}
      cutoff: {single: 50000, couple: 60000}
  - name: Ontario energy and property tax credit
    program: ontario-energy-property-tax-credit-senior-overlap
    scope: provincial
    estimated: true   # same 2019 proxies; existing no-child single / couple coverage
    params:
      ageAtPriorYearEnd: 64
      rentShare: 0.2
      energyMax: 241
      propertyBase: 512
      propertyRate: 0.10
      propertyMax: 483  # derived: official full cap 995 minus official base 512; estimated: true
      rate: 0.02
      thresholdSingle: 30143
      thresholdFamily: 36172
  - name: Toronto property tax increase cancellation
    program: toronto-property-tax-increase-cancellation
    scope: municipal
    estimated: true   # market-value assessment proxy; first-time increase = levy x r/(1+r)
    params:
      seniorAge: 65
      allowanceAge: 60
      incomeLimit: 45000
      assessmentLimit: 975000
      minimum: 10
      firstTimeIncreaseRate: 0.0424
```

### 2021

```yaml
propertyRelief:
  - name: Ontario senior homeowners' property tax grant
    program: ontario-senior-homeowners-property-grant
    scope: provincial
    estimated: true   # current income/tax stand in for 2020 income and eligible tax paid
    params:
      ageAtPriorYearEnd: 64
      maximum: 500
      rate: 0.0333
      threshold: {single: 35000, couple: 45000}
      cutoff: {single: 50000, couple: 60000}
  - name: Ontario energy and property tax credit
    program: ontario-energy-property-tax-credit-senior-overlap
    scope: provincial
    estimated: true   # same 2020 proxies; existing no-child single / couple coverage
    params:
      ageAtPriorYearEnd: 64
      rentShare: 0.2
      energyMax: 243
      propertyBase: 517
      propertyRate: 0.10
      propertyMax: 487  # stated on indexed official CRA worksheet line 13; raw PDF unavailable
      rate: 0.02
      thresholdSingle: 30415
      thresholdFamily: 36497
  - name: Toronto property tax increase cancellation
    program: toronto-property-tax-increase-cancellation
    scope: municipal
    estimated: true   # market-value assessment proxy; first-time increase = levy x r/(1+r)
    params:
      seniorAge: 65
      allowanceAge: 60
      incomeLimit: 45000
      assessmentLimit: 975000
      minimum: 10
      firstTimeIncreaseRate: 0.022   # derived: published 0.7% + 1.5% components
```

### 2022

```yaml
propertyRelief:
  - name: Ontario senior homeowners' property tax grant
    program: ontario-senior-homeowners-property-grant
    scope: provincial
    estimated: true   # current income/tax stand in for 2021 income and eligible tax paid
    params:
      ageAtPriorYearEnd: 64
      maximum: 500
      rate: 0.0333
      threshold: {single: 35000, couple: 45000}
      cutoff: {single: 50000, couple: 60000}
  - name: Ontario energy and property tax credit
    program: ontario-energy-property-tax-credit-senior-overlap
    scope: provincial
    estimated: true   # same 2021 proxies; existing no-child single / couple coverage
    params:
      ageAtPriorYearEnd: 64
      rentShare: 0.2
      energyMax: 249
      propertyBase: 529
      propertyRate: 0.10
      propertyMax: 499
      rate: 0.02
      thresholdSingle: 31144
      thresholdFamily: 37373
  - name: Toronto property tax increase cancellation
    program: toronto-property-tax-increase-cancellation
    scope: municipal
    estimated: true   # market-value assessment proxy; first-time increase = levy x r/(1+r)
    params:
      seniorAge: 65
      allowanceAge: 60
      incomeLimit: 46305
      assessmentLimit: 975000
      minimum: 10
      firstTimeIncreaseRate: 0.044   # derived: published 2.9% + 1.5% components
```

### 2023

```yaml
propertyRelief:
  - name: Ontario senior homeowners' property tax grant
    program: ontario-senior-homeowners-property-grant
    scope: provincial
    estimated: true   # current income/tax stand in for 2022 income and eligible tax paid
    params:
      ageAtPriorYearEnd: 64
      maximum: 500
      rate: 0.0333
      threshold: {single: 35000, couple: 45000}
      cutoff: {single: 50000, couple: 60000}
  - name: Ontario energy and property tax credit
    program: ontario-energy-property-tax-credit-senior-overlap
    scope: provincial
    estimated: true   # same 2022 proxies; existing no-child single / couple coverage
    params:
      ageAtPriorYearEnd: 64
      rentShare: 0.2
      energyMax: 265
      propertyBase: 564
      propertyRate: 0.10
      propertyMax: 531
      rate: 0.02
      thresholdSingle: 33169
      thresholdFamily: 39803
  - name: Toronto property tax increase cancellation
    program: toronto-property-tax-increase-cancellation
    scope: municipal
    estimated: true   # market-value assessment proxy; first-time increase = levy x r/(1+r)
    params:
      seniorAge: 65
      allowanceAge: 60
      incomeLimit: 55000
      assessmentLimit: 975000
      minimum: 10
      firstTimeIncreaseRate: 0.070   # derived: published 5.5% + 1.5% components
```

### 2024

```yaml
propertyRelief:
  - name: Ontario senior homeowners' property tax grant
    program: ontario-senior-homeowners-property-grant
    scope: provincial
    estimated: true   # current income/tax stand in for 2023 income and eligible tax paid
    params:
      ageAtPriorYearEnd: 64
      maximum: 500
      rate: 0.0333
      threshold: {single: 35000, couple: 45000}
      cutoff: {single: 50000, couple: 60000}
  - name: Ontario energy and property tax credit
    program: ontario-energy-property-tax-credit-senior-overlap
    scope: provincial
    estimated: true   # same 2023 proxies; existing no-child single / couple coverage
    params:
      ageAtPriorYearEnd: 64
      rentShare: 0.2
      energyMax: 277
      propertyBase: 589
      propertyRate: 0.10
      propertyMax: 555
      rate: 0.02
      thresholdSingle: 34661
      thresholdFamily: 41594
  - name: Toronto property tax increase cancellation
    program: toronto-property-tax-increase-cancellation
    scope: municipal
    estimated: true   # market-value assessment proxy; first-time increase = levy x r/(1+r)
    params:
      seniorAge: 65
      allowanceAge: 60
      incomeLimit: 57112
      assessmentLimit: 975000
      minimum: 10
      firstTimeIncreaseRate: 0.095
```
