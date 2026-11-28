# #310 Nunavut seniors' property tax relief, 2019–2024

Research only, checked **2026-11-28**. Class: **Data**. Dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Amounts, if discussed, are CAD. No production data, engine, tests or golden files change in this pass.

## Implementer decision

**Both routes existed before 2019 and continued through 2024:** a territorial exemption in the general
taxation area outside Iqaluit, and separate municipal relief in Iqaluit. These reduce tax liability;
they are not senior tax-deferral loans. No target year is established as a no-program year.
Keep the existing explicit **Not modelled** disposition for all six years until the missing award rules
are settled. Do not convert missing amounts into zero, import Yellowknife's cap, or omit an existing program.

The important new evidence is the GN application describing relief equal to the current-year levy and
184 days' residence. It narrows the general-area gap in #22. It does **not** establish Iqaluit's award,
the original effective date of that administrative schedule, or the treatment of every partial claim.
The official **2024** strategy describes an individually assessed award of up to a full exemption.
Record both publications rather than silently resolving their different levels of specificity.

The [2025–2026 inventory](../22-property-tax-relief.md) and
[territorial research](../22-property-tax-relief/territories.md) leave both amounts unresolved.
At this checkout, the live declaration is in [2026 NU.yaml](../../../data/years/2026/provinces/NU.yaml);
2025 is the #232 back-fill baseline described in that inventory, not an independently available numeric schedule.
Its entire parameter object is `params: {reason: string}`. There is no 2025 NU rate/cap/threshold to copy.

## Sources and locations

Reuse the already cached #22 sources below; do not fetch a second copy just for each year.
New sources have `310-nu-` names in the year directories. Each successful download has its original hash.
GN and legislation downloads that returned HTTP 403 have explicitly labelled factual web-reader evidence
instead of an invented original hash. Section references are used where the reader supplied no page numbers.

| ID | Official publication and cache | Figure/section location and evidentiary use |
| --- | --- | --- |
| A | [Relief Act, 2012 consolidation](../22-property-tax-relief/sources/gap-territories-nu-act-consolidation.txt) | PDF pp.4–6, printed pp.1–3: s.1 definitions; ss.2–3 municipal route; operative s.4 general-area route. Read with B–D, not as a current standalone consolidation. |
| B | [Current amendment list](../2019/sources/310-nu-act-history.txt), [official landing page](https://www.nunavutlegislation.ca/en/consolidated-law/senior-citizens-and-disabled-persons-property-tax-relief-act-consolidation) | Warning below Download lists 2017, 2019, 2020 and 2025 amendments; none listed for 2021–2024. No inference about unchanged city bylaws follows. |
| C | [Acts Table C, updated January 31, 2018](../2019/sources/310-nu-acts-table-2018.txt), [official PDF](https://www.nunavutlegislation.ca/en/file-download/download/public/4632) | PDF/printed p.134, property-relief s.4 row: 2006 replacement never in force and repealed by 2010 c.27 s.4; operative replacement is 2010 c.27 s.3. |
| D1 | [2019 c.23, s.37](../2019/sources/310-nu-amendment-2019.txt), [official Act](https://www.nunavutlegislation.ca/in/file-download/download/public/2362) | Printed p.10, ss.37–38: workers-compensation disability/impairment terminology; deferred commencement. No senior award amendment. |
| D2 | [SI-001-2020](../2020/sources/310-nu-amendment-commencement-2020.txt), [official Gazette](https://www.nunavutlegislation.ca/en/file-download/download/public/3728) | PDF p.3, printed p.1: later of February 10, 2020 and registration on February 13, 2020, hence February 13 commencement. |
| D3 | [2020 c.15, s.142(69)](../2020/sources/310-nu-legislation-act-2020.txt), [official Act](https://www.nunavutlegislation.ca/en/file-download/download/public/5092) | PDF/printed p.73: replaces s.5 with separate municipal-minister and Finance-minister regulation powers. No award schedule; specific commencement not retrieved. |
| E | [November 28, 2018 city posting](../2019/sources/310-nu-city-general-form-2018.txt) and its [general-area application](../22-property-tax-relief/sources/territories-nu-general-application.txt) | Posting date; form PDF p.1: age 65 by December 31, owner/part-owner, residence, specified tax year. This is a **GN general-area** form hosted by the city, not the Iqaluit award bylaw. |
| F1 | [French GN application, revised June 2021](../2021/sources/310-nu-general-application-2021-fr.txt), [official PDF](https://www.gov.nu.ca/sites/default/files/documents/2022-11/final_application_form_-_senior_citizens_and_people_with_disabilities_property_tax_relief-FR.pdf) | Opening text and revision identifier FIN-PROPERTY-SCPDPTR-2021006: current-year-tax equivalent, owner/part-owner, at least 184 days, annual application. Only the opening indexed text was retrievable. |
| F2 | [English GN application](../2022/sources/310-nu-general-application-2022.txt), [official PDF](https://www.gov.nu.ca/sites/default/files/documents/2022-11/application_form_-_senior_citizens_people_with_disabilities_property_tax_relief_2.pdf) | Opening paragraph; Part I; Part II 2a(i)–(ii); Part III. Official media page /en/media/1680 says updated November 3, 2022. The retrieved English text supplies no revision date or page numbers. |
| F3 | [Renewal form, revised June 2021](../2021/sources/310-nu-general-renewal-2021.txt), [official PDF](https://www.gov.nu.ca/sites/default/files/documents/2025-11/senior_citizens_and_people_with_disabilities_property_tax_relief_scpdptr_renewal_application_1__3_.pdf) | Intro, Part I and instructions: simplified annual renewal, continuing ownership/residence; inconsistent wording at exactly 184 days. The current upload path is 2025, not an archived 2021 snapshot. |
| G | [Iqaluit Schedule A to By-law 656](../22-property-tax-relief/sources/territories-nu-iqaluit-656.txt) | PDF pp.1–2: owner/part-owner residence and age 65 by December 31. Neither page states the award percentage/cap or an income schedule. |
| H1 | [March 1, 2019 Hansard](../2019/sources/310-nu-hansard-20190301.txt) | PDF p.61, printed p.2481: minister says Iqaluit determines tax payable/relief. Contemporary evidence that city relief existed in 2019. |
| H2 | [March 1, 2021 Hansard](../2021/sources/310-nu-hansard-20210301.txt) | PDF pp.58–59, printed pp.7265–7266: CGS official describes principal-residence owners and approximately $225,000 expenditure in **fiscal 2019–2020**. An aggregate, not an individual maximum. |
| I1 | [CGS results 2022–2023](../2022/sources/310-nu-cgs-report-2022-23.txt) | PDF/printed p.16, Senior Citizens and Disabled Persons Tax Credit and Figure 7: Iqaluit applications supported by tax notices, expenditure bars for fiscal 2020/21–2022/23. |
| I2 | [CGS results 2023–2024](../2023/sources/310-nu-cgs-report-2023-24.txt) | PDF/printed p.16, same heading and Figure 7: continuing Iqaluit funding for fiscal 2021/22–2023/24. These fiscal bars establish operation, not calendar-year recipient formulas. |
| J | [January 2023 municipal policy](../22-property-tax-relief/sources/territories-nu-policy-web.txt), [policy dates](../2023/sources/310-nu-policy-dates.txt), [official directory](https://www.gov.nu.ca/en/policies?page=0) | Directory dates January 1, 2023–January 31, 2027. Cached three-page policy summary: bylaw can exempt part/all; municipal funding subject to accepted applications and appropriations. Not the program's start date. |
| K | [2024 Elders and Seniors Strategy](../2024/sources/310-nu-elders-strategy-2024.txt) | PDF p.22, printed p.18, Finance program bullets: up to full exemption; age 65+; individual assessment and application. Cover explicitly says 2024. |
| L | [Current Finance program page](../22-property-tax-relief/sources/territories-nu-program-web.txt), [official page](https://www.gov.nu.ca/en/taxation-and-insurance/property-tax) | General-area/Iqaluit distinction and senior-relief section. Used to identify today's administrative route, not as a dated 2019–2024 award notice. |

## Existence, form and effective-date evidence by calendar year

The statutory scheme predates the requested period. A ss.2–4 and E establish the two routes before 2019;
H–K corroborate continued administration. Legal continuity is supported by B's amendment list. Where a
fiscal report spans two calendar years, it does not by itself prove every calendar-day eligibility detail.

| Tax year | Territorial general taxation area, excluding Iqaluit | Iqaluit municipal route | Difference from the documented 2025 disposition |
| --- | --- | --- | --- |
| 2019 | Existing discretionary exemption under A s.4; E's 2018 form was available before the year. Age 65 during year, owner/part-owner, ordinary residence. No universal historical rate/cap located. | Existing bylaw exemption; H1 contemporaneously confirms city determines relief; H2 confirms fiscal 2019/20 operation. G supplies application eligibility, not amount. | Same two-route distinction and unresolved calculation. No evidence of absence; retain Not modelled. |
| 2020 | Same senior statutory route. D1's disability terminology takes effect **February 13, 2020** under D2; it does not change the senior path. | H2's fiscal 2019/20 and I1's fiscal 2020/21 evidence bracket continuing operation. Operative city award clause still missing. | No established senior formula/election change. Disability amendment does not require a senior history id. |
| 2021 | Same senior statutory route. F1 and F3 bear **June 2021 revision** dates. F1 describes current-year-tax-equivalent relief and 184-day residence; the publication date is not an effective-date amendment. | H2 describes the operating program in March; I1/I2 show continuing fiscal spending. No new city award formula located. | New evidence versus #22, not proof of a June start or mid-year formula change. Full-year numeric general-area implementation remains unverified. |
| 2022 | F2's official media publication is dated **November 3, 2022**. Its full-levy wording supports the administrative route; annual approval remains required. | I1/I2 confirm operation, but still no bylaw amount. | Same supported status; do not transplant the general-area full-levy wording into city calculations. |
| 2023 | Same s.4 authority and application evidence; no senior amendment listed in B. | J's policy period begins **January 1, 2023**, through January 31, 2027; I2 confirms operation. It funds an existing route, not a newly created exemption. | No established formula change. The policy renewal needs no new historical program id. |
| 2024 | K is a dated current-year publication: relief may reach full exemption after individual assessment. It does not publish the decision rule for a partial award. | J remains within its policy period; I2 includes January–March 2024 in fiscal 2023/24. No separate 2024 city award schedule located. | Continuity of existence/status into 2025; recipient rate/cap continuity is **not** established. |

There is no sourced senior election, survivor extension, spouse transfer, income phase-out or new senior
claimant option in these years. That is a bounded finding from these publications, not authority to invent
such options or declare that additional administrative conditions cannot exist.

## Parameter register

These are the legal/program facts an eventual numeric implementation would need, distinct from the one
`reason` parameter actually read by the 2025 Not modelled handler. The common statutory values apply
throughout **2019–2024** unless a narrower publication period is shown.

| Parameter/fact | Verified value and period | Source plus quote/figure location | Implementation treatment |
| --- | --- | --- | --- |
| Program type | Tax exemption; municipal funding/payment on the taxpayer's behalf can also remove liability. In existence before January 1, 2019. | A ss.2–4, printed pp.2–3; s.3(2) removes liability for the paid amount. | A tax reduction, not deferral debt; territorial reimbursement is not a second independently claimable award. |
| Senior age | **65 reached at any time in the relevant taxation year**, all target years. | A s.1 senior definition, printed p.2; E p.1 December 31 declaration; F2 Part II 2a(i). | Current-year age boundary, not 65 before January 1; no OAS/GIS prerequisite stated. |
| Owner/claimant | Owner or part-owner who ordinarily resides on the eligible property, all target years. | A ss.2(2), 4(2); short anchor: “owner or part owner”; E p.1, G pp.1–2. | Do not import NT's all-co-owners-must-qualify rule. NU's statute removed former s.2(4) in 2006; any additional Iqaluit bylaw condition remains unverified. |
| Eligible property/tax | Residential/mobile unit, including qualifying owned/leased land; current eligible-property tax excludes arrears, local improvements and interest. All target years. | A s.1 eligible-property and taxes definitions, printed pp.1–2. F2 opening paragraph separately retains pre-eligibility balances. | No arrears forgiveness; do not treat the entire account balance as current eligible tax. No municipal/education component split is published in these sources. |
| General-area residence days | **At least 184 per year** in F1's June 2021 revision and F2 Part I. Not established as a numeric 2019/2020 rule. | F1 opening; F2 opening/Part I; F3 Part I versus instructions. | F3 instructions say “more than 184 days per year”; exactly-184 treatment needs clarification. Do not infer a mid-2021 change from revision dates. |
| General-area award | A s.4 authorizes all/part. F1/F2 describe the current-year levy equivalent, i.e. a full-levy administrative award for an approved qualifying application. K in 2024 says up to full exemption. | A s.4(1); F2 opening: “equivalent to their current-year levy”; K printed p.18 Finance bullets. | **No verified universal 2019–2024 percentage/cap or partial-award rule.** Full levy is official wording, not an estimated 100% amount; its original effective date remains missing. |
| Iqaluit award | All/part authority; actual annual percentage/cap **unresolved for every target year**. | A s.2(1)/(3); H1 printed p.2481; G contains no amount; J is a funding policy. | Need operative By-law 656 award/conditions and any amendments. Aggregate fiscal spending is not a recipient ceiling. |
| Income/assets | No general senior income threshold, taper, GIS test or asset ceiling stated in A, E, F2 or G. | Entire eligibility sections above; F2 Part II 2a requests age ID, not income evidence. | Record “not stated”, not threshold 0 or unlimited-income entitlement. The individual-assessment rule is not a sourced income formula. |
| Application/renewal | Tax-year application; F1/F2 require it annually; F3 permits simplified renewal after prior approval. | E's tax-year field; F1/F2 opening; F3 intro and Part I. | Neither automatic lifetime approval nor a new June-2021 claimant election is established. Applicant may use a representative; that is not a transfer of entitlement. |
| Municipal policy dates | **January 1, 2023–January 31, 2027**, covers 2023, 2024 and 2025. Earlier route already operated. | J directory row and cached policy revision. | Policy-period data, not program inception or an annual award amount. No 2023 commencement proration supported. |

### Legislative and regulatory cautions

The future/deemed-full-exemption wording on A PDF p.6 is **not** an available 2019–2024 formula.
C records that the uncommenced 2006 replacement was repealed in 2010. This is more specific than #22's
description of it merely as future/unproclaimed text; it reinforces the decision not to use it.
The operative s.4 still permits a Finance exemption, subject to prescribed criteria.

D1/D2 change the disability route in February 2020. D3 reallocates regulation-making powers and supplies
no amount or senior election. The exact commencement of D3 s.142(69) was not retrieved, so this note
does not attach a senior formula change to its enactment year. B lists no additional 2021–2024 amendments.
The [2017 c.22 amendment](https://www.nunavutlegislation.ca/en/file-download/download/public/2676),
printed p.16, s.28, concerns French dependent-relative terminology, not a new senior age/award rule.

The [official regulation table](https://www.nunavutlegislation.ca/en/file-download/download/public/4000),
as of December 31, 2016, printed pp.68–69, has no property-relief regulation entry between Seizures and
Senior Citizens Benefits. Its separate Amount of Benefit Regulations concern the cash senior supplement.
Searches of the current consolidated-law index and official Act/program links did not locate a later
property-relief award regulation. The old table cannot prove none was made in 2019–2024. An operative
Finance directive/regulation and the city bylaw remain the authoritative evidence to obtain for amounts.

## Ready-to-paste declaration, all six years

Use this **same block in 2019, 2020, 2021, 2022, 2023 and 2024**. It preserves 2025's exact key structure,
with a historical reason reflecting this pass. `scope: provincial` intentionally keeps both unresolved
routes visible even when the household supplies a custom bill. This is a status declaration, not a $0 award.

```yaml
propertyRelief:
  - program: property-relief-not-modelled
    name: Nunavut senior property tax relief (Iqaluit and general area)
    scope: provincial
    params:
      reason: "Both the separate Iqaluit municipal route and the territorial general-area route excluding Iqaluit existed, but their complete historical award rules are not established."
```

Append these official references to each year's existing `sources` list; retain the other sources:

```yaml
  - label: "Nunavut senior property relief Act (read with subsequent amendments)"
    url: "https://www.nunavutlegislation.ca/en/consolidated-law/senior-citizens-and-disabled-persons-property-tax-relief-act-consolidation"
  - label: "Iqaluit senior application, Schedule A to By-law 656 (award unresolved)"
    url: "https://iqaluit.ca/sites/default/files/seniorcitizenapplicationtaxes.pdf"
```

No new `program` id is needed to preserve this status, and no history-specific senior formula difference
has been established. **Computing a dollar award requires a new handler/id**, not numbers in the existing
Not modelled object: propose `nunavut-general-area-senior-property-exemption` for the territorial route
and `iqaluit-senior-property-exemption` with municipal scope for the city route, once their rules are closed.
They need explicit locality, age, ownership/residence, approval and any partial-claim facts. If a later source
establishes a different historical formula or claimant rule, give that shape its own id; never add year checks.

## 2024 → 2025 continuity, estimates and remaining questions

K proves the Finance program operated in 2024; J's policy spans both years. Both routes were already
recorded as unresolved in the 2025 inventory, so the status declaration is continuous. No inflation indexing
or copied monetary cap is involved. F1/F2 are additional evidence for the general-area award; this research
does not silently revise the accepted #22/#232 disposition or turn it into a universally payable amount.

**No estimated numerical values are proposed**, and the declaration needs no `estimated: true`.
Unknown award amounts/dates are left unknown. In particular, do not estimate a personal cap by dividing
GN expenditure by recipients, by importing another territory's rules, or by treating “up to full” as
unconditional 100%. Only official sources support the findings; secondary pages were useful for finding
official links but supply no parameter or conclusion here.

Before enabling a numeric historical route, close these specific gaps:

1. Obtain Iqaluit's operative By-law 656 award clause, conditions, commencement and amendments for each
   year. The published application alone is insufficient. Do city and territorial payments together
   extinguish the same liability, or does the bylaw define separate amounts? No second award is assumed.
2. Establish when the GN full-levy/184-day administrative wording first applied, whether exactly 184 days
   qualifies, and how a part-year move, sale, mixed use or shared ownership affects an award. F1/F3 revision
   labels do not prove a mid-year rule change. K does not explain when a partial exemption is awarded.
3. Obtain dated 2019–2020 operating guidance and any 2021–2024 replacement directives/regulations.
   The 2019 GN news item is indexed with a December 3 date, but its full text was not retrievable;
   the cited 2022 news URL also failed. Do not treat search metadata as an effective-date notice.

The existing #22 follow-up ruled out Iqaluit's later organization/place-of-worship exemption as a
residential senior schedule. No separate senior renter property-tax credit or senior-specific deferral
was identified in the checked tax legislation, applications and strategy. This bounded search does not
cover general housing/fuel assistance, which belongs to other issues.

Once amounts are sourced, independent correctness cases should cover age 64/65 within the bill year,
residence 183/184/185 days, general-area versus Iqaluit locality, sole/part ownership, approval/refusal,
current eligible levy versus arrears, and gross/net bills. No dollar golden can be justified from the
unresolved award paths in this note.
