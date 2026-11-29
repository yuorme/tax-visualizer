# #196 / #220 Yukon research, 2019–2024

Research only, checked **2026-11-28**. Dispatch: **Data; Codex Sol (`gpt-6.1-sol`); effort `xhigh`**.
This note changes no data, engine, tests or goldens. The implementing coder can use the credit blocks below;
the supplement findings identify both newly retrieved law and evidence still needed before implementation.

**#196 is data-only for all six years:** the exact 2025 Yukon `seniorCredits` block applies unchanged.
**#220 is not a copy-and-paste back-fill:** the 2025 Yukon file has no `seniorSupplements` entry and the schema
has no YSIS program. YSIS existed throughout 2019–2024; omission from YAML must mean unsupported, not nonexistent.
The 2017 regulation establishes the modern formula, but early indexed amounts, some operational details and
temporary-payment rules remain incomplete. No estimated parameter or supplement YAML is proposed here.

Scope follows the Yukon portions of [#17](../17-senior-credits.md),
[#138](../138-senior-credit-rules.md) and [#21](../21-provincial-supplements.md).
Credit conclusions cover ordinary full-year residents, the four supported domestic pension receipt types,
and eligible spouses resident together in Yukon. Special returns, foreign pensions, cross-province spouses,
Pioneer Utility Grant and social-assistance-only benefits are outside this research pass's implementation scope.
Federal credit research is in [FED.md](FED.md); pension splitting is separate work under #258.

## #196 — provincial age and pension credits

### Official sources and locations

The existing `provincial-5011-c` extracts contain every page of each year's CRA YT428 and are reused.
New `196-yt-guide` and `196-yt-s2` extracts were downloaded with `npm run fetch-source` after checking the cache.
Their headers/index rows retain the original CRA URL, retrieval date and PDF SHA-256 where applicable.
PDF page numbers below count sheets from one. The 2023/2024 guide locations also match printed pages.

| Tax year / effective period for all credit fields | CRA Yukon guide: general credit conditions | YT428: age / pension / transfer / credit rate | YT(S2): donor eligibility and capacity |
| --- | --- | --- | --- |
| 2019-01-01–2019-12-31 | [196-yt-guide.txt](../2019/sources/196-yt-guide.txt), Form YT428, Part A introductory paragraph | [provincial-5011-c.txt](../2019/sources/provincial-5011-c.txt), p.1 lines 2 / 15 / 21; p.2 line 30 | [196-yt-s2.txt](../2019/sources/196-yt-s2.txt), p.1 introduction and lines 1, 3, 7–10 |
| 2020-01-01–2020-12-31 | [196-yt-guide.txt](../2020/sources/196-yt-guide.txt), Form YT428, Part B introductory paragraph | [provincial-5011-c.txt](../2020/sources/provincial-5011-c.txt), p.1 lines 10 / 25; p.2 lines 33 / 41 | [196-yt-s2.txt](../2020/sources/196-yt-s2.txt), p.1 introduction and lines 1, 3, 7–13 |
| 2021-01-01–2021-12-31 | [196-yt-guide.txt](../2021/sources/196-yt-guide.txt), Form YT428, Part B introductory paragraph | [provincial-5011-c.txt](../2021/sources/provincial-5011-c.txt), p.1 lines 10 / 25; p.2 lines 33 / 44 | [196-yt-s2.txt](../2021/sources/196-yt-s2.txt), p.1 introduction and lines 1, 3, 7–13 |
| 2022-01-01–2022-12-31 | [196-yt-guide.txt](../2022/sources/196-yt-guide.txt), Form YT428, Part B introductory paragraph | [provincial-5011-c.txt](../2022/sources/provincial-5011-c.txt), p.1 lines 10 / 25; p.2 lines 33 / 44 | [196-yt-s2.txt](../2022/sources/196-yt-s2.txt), p.1 introduction and lines 1, 3, 7–13 |
| 2023-01-01–2023-12-31 | [196-yt-guide.txt](../2023/sources/196-yt-guide.txt), p.3, Part B introductory paragraph | [provincial-5011-c.txt](../2023/sources/provincial-5011-c.txt), p.1 lines 10 / 25; p.2 lines 33 / 44 | [196-yt-s2.txt](../2023/sources/196-yt-s2.txt), p.1 introduction and lines 1, 3, 7–13 |
| 2024-01-01–2024-12-31 | [196-yt-guide.txt](../2024/sources/196-yt-guide.txt), p.3, Part B introductory paragraph | [provincial-5011-c.txt](../2024/sources/provincial-5011-c.txt), p.1 lines 10 / 25; p.2 lines 33 / 44 | [196-yt-s2.txt](../2024/sources/196-yt-s2.txt), p.1 introduction and lines 1, 3, 7–13 |

The guides refer the general conditions to the equivalent federal credits. Every YT428 explicitly copies
federal **line 30100** for age (territorial line 58080) and **line 31400**, capped at **$2,000**, for pension
(territorial line 58360). For example, the 2024 age line says “amount from line 30100 of your return”.
These are credit bases, multiplied by Yukon's **6.4%** non-refundable credit rate, not cash supplements.

### Complete parameter inventory and federal dependencies

| Exact 2025 key | Value, every year 2019–2024 | Source location / reason |
| --- | --- | --- |
| `seniorCredits.provisionalRules` | `false` | Final annual filing guides, YT428 and YT(S2), rather than provisional payroll forms. |
| `seniorCredits.age.program` | `federal-age-copy` | YT428 line 58080 explicitly takes federal line 30100. |
| `seniorCredits.age.params` | `{}` | No separate Yukon age parameters; use the selected year's federal amount. |
| `seniorCredits.pension.program` | `federal-pension-capped` | YT428 line 58360 explicitly takes federal line 31400. |
| `seniorCredits.pension.params.maximum` | `2000` | Every YT428 line 58360 and YT(S2) line 3 publishes the $2,000 cap. |
| `seniorCredits.transfer` | `schedule2-unused-base` | YT428 line 58640 and YT(S2)'s unused territorial amount calculation. |

The following are **dependencies**, not additional keys to insert into Yukon's empty `age.params`.
The federal age/eligibility figures are sourced and located in [FED.md](FED.md), its parameter inventory and
annual worksheet/T1/guide source map. Each YT428 independently confirms the age maximum below.
The first-bracket limits and 6.4% divisor are also printed on each year's YT(S2), line 7.

| Tax year | Age at December 31 | Federal/YT age maximum | Own federal net-income threshold | Age reduction | RRIF / RRSP-annuity age gate | Pension cap | YT rate / S2 divisor | S2 first-bracket limit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 65 | 7,494 | 37,790 | 15% | 65 | 2,000 | 6.4% | 47,630 |
| 2020 | 65 | 7,637 | 38,508 | 15% | 65 | 2,000 | 6.4% | 48,535 |
| 2021 | 65 | 7,713 | 38,893 | 15% | 65 | 2,000 | 6.4% | 49,020 |
| 2022 | 65 | 7,898 | 39,826 | 15% | 65 | 2,000 | 6.4% | 50,197 |
| 2023 | 65 | 8,396 | 42,335 | 15% | 65 | 2,000 | 6.4% | 53,359 |
| 2024 | 65 | 8,790 | 44,325 | 15% | 65 | 2,000 | 6.4% | 55,867 |

Federal line 23600 is the age income base; taxable income and household income cannot replace it.
The RRIF/annuity gate has the supported qualifying-survivor exception. Lifetime RPP receipts are eligible at
any age; ordinary RRSP withdrawals are ineligible. Copying the federal pension amount preserves that
classification and the federal cap. There is no separate Yukon pension election in these claims.
The existing federal research covers the receipt rules; these Yukon publications do not introduce a new one.

### Spouse transfers and historical differences

All six YT(S2) introductions require eligibility for the equivalent federal Schedule 2 transfer, use the
donor's actual or hypothetical YT428, and flag cross-province/territory spouses for special rules.
The age gate belongs to the donor. A recipient can be under 65, and an unused pension transfer does not
consume the recipient's own $2,000 pension cap. Transfer the unused base, then apply recipient tax capacity.

Within the supported inputs, the paper calculation is:

```text
equivalentIncome = donorTaxableIncome, if within that year's first YT bracket
                 = donorYTBracketTax / 0.064, otherwise
capacity = max(0, equivalentIncome - donorBPA - designatedPriorCreditBases)
unusedSeniorBase = max(0, donorAgeBase + donorPensionBase - capacity)
```

The designated prior subtotal includes CPP/QPP, EI/QPIP and the Yukon Canada employment amount.
Do not use the federal tax rate as the Yukon S2 divisor, or subtract all non-refundable credits indiscriminately.
The full forms also contain children's arts/adoption, caregiver, disability and tuition fields, outside the
supported senior-only input contract; the following transcription preserves their ordering for future work.

| Year | Difference from the 2025 forms | Implementation decision |
| --- | --- | --- |
| 2019 | S2 line 1 prints the full age amount below $37,790; otherwise copies 58080. Line 8 subtracts 58040, 58240, 58280, 58300, 58305, 58310, 58326, 58330 and YT(S11) line 10 together. YT428 puts credits before tax brackets. BPA is fixed. | Same age/pension/unused-base calculation. Existing scalar BPA and annual tax data express the differences; no new senior program. |
| 2020 | S2 separates BPA, YT428 line 24 and tuition line 58560 at lines 8–10. YT428 now puts brackets before credits; BPA follows the federal phased amount. | The same prior components are regrouped. Existing federal BPA reference and unused-base program suffice. |
| 2021 | S2 age eligibility becomes born in 1956 or earlier; indexed amounts and bracket limits change. | Equivalent to age 65 at year end; data-only. |
| 2022 | Born in 1957 or earlier; indexed federal age values and YT tax limits change. | Data-only. |
| 2023 | Born in 1958 or earlier; indexed federal age values and YT tax limits change. | Data-only. |
| 2024 | Born in 1959 or earlier; indexed federal age values and YT tax limits change. | Data-only. |

No credit has a mid-year transition, new claimant choice or missing-program year within this six-year range.
All are final annual rules. This conclusion does not turn the unmodelled special-return cases into supported cases.

### Ready-to-paste YAML, exact 2025 structure

Add the corresponding year's official guide, YT428 and YT(S2) URLs to its existing `sources` list.
The URLs are in the linked source headers and annual indexes. No `estimated: true` marker is needed.
Each block's effective period is the matching full calendar tax year in the source map above.

#### 2019

```yaml
seniorCredits:
  provisionalRules: false
  age: {program: federal-age-copy, params: {}}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2020

```yaml
seniorCredits:
  provisionalRules: false
  age: {program: federal-age-copy, params: {}}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2021

```yaml
seniorCredits:
  provisionalRules: false
  age: {program: federal-age-copy, params: {}}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2022

```yaml
seniorCredits:
  provisionalRules: false
  age: {program: federal-age-copy, params: {}}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2023

```yaml
seniorCredits:
  provisionalRules: false
  age: {program: federal-age-copy, params: {}}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

#### 2024

```yaml
seniorCredits:
  provisionalRules: false
  age: {program: federal-age-copy, params: {}}
  pension: {program: federal-pension-capped, params: {maximum: 2000}}
  transfer: schedule2-unused-base
```

### 2024-to-2025 continuity and independent checks

Compared with [2025 Yukon data](../../../data/years/2025/provinces/YT.yaml), every key/value in the 2024
block is identical. The [2025 YT428](../138-senior-credit-rules/sources/yt-428-2025.txt), lines 58080/58360,
continues copying the federal amounts. The [2025 YT(S2)](../138-senior-credit-rules/sources/yt-s2-2025.txt)
retains the 6.4% divisor and the same prior subtotal, with first-bracket limit **57,375** versus **55,867**.
The federal age maximum rises **8,790 → 9,028**, its threshold **44,325 → 45,522**; age 65 and the 15% age
reduction remain unchanged. Federal 2025's 14.5% credit rate does not change Yukon's 6.4% rate.

For independent future tests, a full $2,000 pension base gives **$128** gross Yukon relief in every year.
At federal net income `threshold + 1,000`, the age base loses `1,000 × 15% = 150` in each year.
For a 65-year-old donor with taxable/net income **20,000**, at least **2,000** eligible pension receipts,
no employment/payroll or other prior credits and an eligible spouse with sufficient tax capacity:

| Year | Age base at threshold + 1,000 (separate taper case) | Full BPA | S2 capacity: 20,000 − BPA | Unused age+pension base | Recipient relief × 6.4%, rounded to cents |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2019 | 7,344 | 12,069 | 7,931 | 1,563 | 100.03 |
| 2020 | 7,487 | 13,229 | 6,771 | 2,866 | 183.42 |
| 2021 | 7,563 | 13,808 | 6,192 | 3,521 | 225.34 |
| 2022 | 7,748 | 14,398 | 5,602 | 4,296 | 274.94 |
| 2023 | 8,246 | 15,000 | 5,000 | 5,396 | 345.34 |
| 2024 | 8,640 | 15,705 | 4,295 | 6,495 | 415.68 |

These apply the forms directly, not the engine. BPA is from the annual YT428/federal BPA calculation at 20,000.
Future targeted tests/goldens must still cover age 64/65, taper start/exact zero, pension cap and receipt types,
qualifying survivors, both transfer directions, zero/partial/full unused bases, donor employment-credit ordering
and the above-first-bracket S2 branch. Existing unrelated golden expectations remain locked.

## #220 — provincial seniors' supplements

### Implementation status and evidence map

`data/years/2025/provinces/YT.yaml` has **no** `seniorSupplements` key. The generic
`territorial-senior-supplement` schema program pays a flat amount and cannot represent YSIS's taper.
The earlier [territorial inventory](../21-provincial-supplements/territories.md) correctly left YSIS unsupported
pending modern law. This pass retrieved the official **O.I.C. 2017/121** through browsing and resolves that
specific legal-formula gap. It does not establish a complete historical payment table.

Yukon publication downloads returned **HTTP 403** to `npm run fetch-source`, including the regulation,
Act/amendment, program page, announcements and new briefings. Their new `196-yt-*` caches are explicitly
**manual figure/location records**, not full text extracts; original-file hashes are unavailable.
The browser displayed the official publications. The existing full 2025 briefing extract is reused.
All evidence used below is governmental primary material; no secondary rate table is adopted.

| Source | Cache and precise location | What it establishes |
| --- | --- | --- |
| Seniors Income Supplement Act, RSY 2002 c.202 | [196-yt-ysis-act.txt](../2019/sources/196-yt-ysis-act.txt), PDF/printed pp.1–2, ss.1–2 | Residence, federal receipt, beginning/end of eligibility. Read with the amendment below. |
| SY 2008 c.21 | [196-yt-ysis-amendment.txt](../2019/sources/196-yt-ysis-amendment.txt), p.1, ss.2–5 | Old Act s.3 repealed January 1, 2009; amount/indexation delegated to regulation. |
| Seniors Benefit Regulation, O.I.C. 2017/121 | [196-yt-ysis-regulation.txt](../2019/sources/196-yt-ysis-regulation.txt), PDF sheets 2–5, order s.2; regulation ss.1–3, printed pp.1–3 | Modern formula, federal top-up exclusions, positive-payment minimum and October indexation; operative July 1, 2017. |
| Official regulation index | [196-yt-ysis-regulation-index.txt](../2019/sources/196-yt-ysis-regulation-index.txt), Seniors Income Supplement Act, TAB 166 | Lists 2017/121 effective July 1, 2017; no amending order listed through September 30, 2026. |
| September 27, 2022 release 22-314 | [196-yt-ysis-one-time.txt](../2022/sources/196-yt-ysis-one-time.txt), measures and following payment-timing paragraph | $150 one-time YSIS payment, announced for November benefits, separately from CPI adjustment. |
| April 11, 2023 release 23-106 | [196-yt-ysis-inflation-announcement.txt](../2023/sources/196-yt-ysis-inflation-announcement.txt), opening paragraphs; Quick facts | October 2022 maximum $288.61 after 5.7%; temporary relief April 2023–March 2024; automatic federal information exchange. |
| HSS Spring 2023 briefing, updated April 14 | [196-yt-ysis-briefing.txt](../2023/sources/196-yt-ysis-briefing.txt), PDF sheets 238–240/285, TAB 58 printed pp.4–6/8 | Distinguishes November social-assistance and October YSIS adjustments; approximately 38.75% relief; November $150 receipt. |
| October 17, 2023 release 23-436 | [196-yt-ysis-october.txt](../2023/sources/196-yt-ysis-october.txt), opening paragraph; Quick facts | October 6.4% increase, payments October 10/18; includes 60–64 spouse/survivor Allowance categories. |
| August 29, 2023 release 23-347 | [196-yt-ysis-affordability.txt](../2023/sources/196-yt-ysis-affordability.txt), vulnerable-Yukoners section, nested top-ups list | Conflicting October 2022 timing and 37.5% monthly-extra descriptions; preserve for reconciliation. |
| HSS Spring 2024 briefing, updated March 28 | [196-yt-ysis-briefing.txt](../2024/sources/196-yt-ysis-briefing.txt), PDF sheets 299–301/366, TAB 62 printed pp.5–7/9 | $307.08 after October 2023; earlier $267.96 described only as in 2021; 38.75% relief, maximum $119, ending March 2024. |
| HSS Spring 2025 briefing, updated March 28 | [Existing full extract](../21-provincial-supplements/sources/territories-yt-briefing-2025.txt), PDF pp.407–409/540, TAB 55 printed pp.10–12/13 | October 2024 maximum $314.46 after 2.4%; corrective payments November 1; temporary relief not renewed. |
| Current program page, updated May 20, 2026 | [196-yt-ysis-current.txt](../2024/sources/196-yt-ysis-current.txt), introduction; Eligibility; After you receive | Current $323.26 and T5007 reporting above $500/year; no dated historical rate commencement. |

Each manual record's header links directly to its official original. The 2017 order's cover date is June 23,
but order s.2 expressly commences the attached regulation **July 1, 2017**, agreeing with the index.
Neither the stale Act's **$100** formula nor the regulation's unindexed **$249.51** is a 2019 payment parameter.

### Modern rule and parameters established for all six years

These legal provisions predate January 1, 2019 and the checked index lists no later amendment to 2017/121.
They describe the common base rule throughout 2019–2024, subject to indexation and temporary extras below.

| Parameter / rule | Value or definition | Effective date / exact location |
| --- | --- | --- |
| Territorial residence | Home and ordinary presence in Yukon; qualifying federal receipt in Yukon, not elsewhere | Act s.2(1)(a)–(c), printed p.1; applicable throughout the researched period. |
| Qualifying federal categories | GIS or spouse's allowance; federal confirmation proves receipt | Regulation s.1, printed p.1, July 1, 2017 onward. Dated October 2023 release explicitly also names survivor Allowance. |
| Monthly GIS branch | `A - (B - C) / 2` | Regulation s.2(1), printed pp.1–2, July 1, 2017 onward. |
| Monthly Allowance branch | `A - (B - C) / 3` | Regulation s.2(2), printed p.2, July 1, 2017 onward. |
| `A` | Statutory initial $249.51, adjusted by s.3; historical indexed schedule partly missing | Regulation s.2(1)/(2); initial rate operative July 1, 2017, **not** a full historical-year rate. |
| `B` / `C` | Maximum federal benefit payable to any person that month / actual beneficiary amount; exclude OAS Act s.12.1 GIS or s.22.1 Allowance additions from both | Regulation s.2(1)/(2), printed p.2; July 1, 2017 onward. |
| Positive-payment minimum | Raise a result strictly between 0 and $10 to $10; zero is not raised | Regulation s.2(3), printed p.2; July 1, 2017 onward. |
| Indexation date | October 1, only for a positive CPI increase | Regulation s.3(2), printed p.3; annual within the researched period. |
| CPI reference | Whitehorse All-Items; average of 12 months ending August 31 compared with preceding equivalent 12 months | Regulation s.3(1)/(3), printed p.3. |
| Start/end timing | Start after expiration of month immediately following the month conditions are met; final payment in month of death/cessation | Act s.2(2)/(3), printed pp.1–2, unchanged by 2008 amendment; applicable throughout the researched period. |

This is a federal-benefit shortfall formula, not a proportional share of GIS or a flat territorial payment.
The statute says a maximum payable to **any person**; it does not explicitly say to substitute the claimant's
own household-category maximum. Obtain an administrative table/worked example for couples and Allowance/survivors
before choosing that interpretation. Do not add federal top-up reductions into `B - C`.
The new-eligibility timing also needs an explicit implementation decision; same-month positive GIS alone does
not reproduce the Act's start wording. The established full-year case avoids that commencement boundary.

Income is inherited through the relevant month's federal GIS/Allowance entitlement, not a new Yukon line-23600
threshold. Federal changes, income reassessments and eligibility months can therefore change YSIS even when `A`
is unchanged. The prior-year income/federal reassessment dependencies require the separate federal historical
GIS/Allowance data; this note does not invent a territorial income cutoff or carry 2025 federal rates backward.

### Calendar-year findings, differences and readiness

| Calendar year | Published indexed base maximum / effective period | Temporary changes and outstanding evidence | Existing data or new program? |
| --- | --- | --- | --- |
| 2019 | No directly dated YSIS maximum located for Jan–Sep or Oct–Dec. October 1 is the legal index date. | No YSIS-specific temporary change found in the checked sources. This is not proof that no extra payment existed. | New YSIS program needed; annual indexed amounts still missing. |
| 2020 | No directly dated YSIS maximum located for either October-index period. | No YSIS-specific COVID/temporary change established here; federal one-time payments are separate. | Same base program; missing indexed values and any temporary-payment confirmation prevent a complete block. |
| 2021 | Official 2024 briefing says $267.96 in 2021, without the months. Cannot assign it to both periods. | Spring 2023's nearby historical November increases concern social-assistance rates; they do not date this YSIS maximum. | Same base program; rate transition remains unresolved. |
| 2022 | **$288.61/month from October 1, 2022**, after published 5.7%; Jan–Sep maximum not established. | **$150 one-time** payment. Contemporaneous release and Spring 2023 briefing say November; later descriptions call it October. Same calendar year, but exact receipt/eligibility month needs confirmation. | Same base program with dated rates, plus explicit one-time payment support. Cannot use a flat monthly program. |
| 2023 | **$288.61 Jan–Sep; $307.08 Oct–Dec**, October 1 indexation, published 6.4%. | **38.75% monthly extra April–December**, continuing through March 2024; maximum published $119/month. October regular/CPI and temporary-extra payments issued in two instalments, not two full benefits. | Same base program with October rate schedule and dated proportional extra; requires new YSIS program/schema support. |
| 2024 | **$307.08 Jan–Sep; $314.46 Oct–Dec**, October 1 adjustment, published 2.4%. | **38.75% extra January–March only**, maximum published $119/month; ended March. October calculation error corrected by payments November 1; use corrected entitlement, not the erroneous lower amount. | Same base program; dated end of extra and correct October rate. No new base formula is established by the correction. |

The October 2022/2023 periods combine the dated government statements with the regulation's October 1 date.
The October 2024 period combines the 2025 briefing's dated adjustment with that same legal date.
Published maxima **288.61, 307.08 and 314.46** are official figures, not indexed estimates made by this project.
No unsupported rate is filled by reversing rounded CPI percentages. The isolated **267.96** is a published
figure with an unresolved period, not permission to use a guessed transition.

There is no 2025 Yukon supplement key structure to reproduce. **Do not add `seniorSupplements` YAML for any of
these years from this note yet.** A future `yukon-seniors-income-supplement` program should express the two
shortfall divisors, federal top-up exclusions, positive-payment minimum, monthly eligibility and dated October
rates. Those common rules need one program across the years, not year checks. The 2022 one-time payment and
2023–March 2024 extra need explicitly dated payment/formula support, either in that program or a distinct
temporary-benefit program; current schema data alone cannot express them. Resolve their detailed rules first.

### Continuity with 2025, estimates and open questions

The **2024 credit block matches 2025 exactly**, as checked above. YSIS's October 2024 **$314.46** maximum is
still documented in the March 2025 briefing, consistent with the annual October cycle. The briefing says the
temporary extra ended in March 2024, so it must not be continued into 2025. The current **$323.26** page gives
no commencement date and cannot establish the October 2025 transition. Production 2025 has no supplement value
against which to claim full numeric continuity; this remains the earlier inventory's unsupported program.

- **Estimates:** none proposed. Credit values and dated supplement figures above are directly published.
  Early rates remain missing instead of being represented by undocumented calculations.
- **Credit gaps:** none within the supported resident/receipt/spouse contract; no new #196 program is needed.
- **Supplement rate gaps:** exact Jan–Sep/Oct–Dec indexed schedules for 2019–2021, placement of the published
  2021 amount, and Jan–Sep 2022. An official historical payment schedule is preferable to backward CPI inference.
- **Supplement operational gaps:** administrative treatment of the federal maximum for couples and each
  Allowance category, survivor path, first eligibility/payment month, cent rounding and any indexed minimum.
  The regulation states $10 but does not give a separate minimum-indexation or rounding procedure.
- **Temporary-payment gaps:** confirm the 2022 receipt/eligibility month and detailed 38.75% calculation,
  rounding, any $119 cap and any small-payment minimum. The April announcement rounds to 39%; a later 2023
  [affordability release](../2023/sources/196-yt-ysis-affordability.txt) says 37.5%. The 2024/2025 departmental
  briefings repeatedly give 38.75%, but a payment
  directive/table is still needed before treating the conflicting descriptions as resolved implementation data.
- **Reporting:** the current page says T5007 above $500 annually. Historical thresholds and temporary extras'
  reporting treatment were not verified. Do not infer six years' reporting parameters from the current page.
- **Next handoff:** implement #196 with federal back-fill and separate targeted/golden cases; keep #220 Yukon
  explicitly unsupported until the remaining payment evidence is supplied. Do not treat lack of YAML as absence
  of the historical program, or reuse NT/NU's flat supplement formula.
