# #310: Newfoundland and Labrador senior property relief, 2019–2024

Research only, checked November 28, 2026. Class: **Data**. Author: Codex Sol `gpt-6.1-sol`, effort `xhigh`,
confirmed from session metadata. No data, engine, tests or goldens change.
Ownership is this note, new `310-nl-*` cached extracts and their annual source-index rows only.

## Implementation decision

**All six years have St. John's municipal property-tax reduction, at 25%, with the same numerical parameters
and two federal-benefit eligibility routes documented for 2025.** Reuse
`stjohns-senior-property-reduction`; no new program id is required for the existing annual-entitlement model.
This is forgiveness of part of the current year's property tax, applied as a municipal reduction, rather than
a repayable deferral, a provincial cash grant or an income-tax-return credit.

The city's official pages already admitted Allowance for the Survivor recipients aged 60–64 before 2019.
Do not infer a GIS-only historical program from the abbreviated 2019 resolution. That resolution does,
however, specify ownership on January 1; retain the qualification below rather than claiming the current
engine implements every historical claimant condition.

No separate province-wide **senior-specific** property-tax grant, rebate, renter increment or deferral was
identified in the official material checked. Do not add a provincial placeholder or reuse the general NL
Seniors' Benefit here. This is the #22 reference-city scope, not an inventory of every NL municipality.

## Evidence and legal framework

Existing extracts were checked before downloading. References below link the cached publication; its header
and annual `INDEX.md` record the retrieval URL, date and SHA-256. Wayback `id_` URLs preserve archived
**official city text**, not a secondary account. Their hashes identify the retrieved archived representation.
Snapshot dates establish when wording was published, not the enactment date of that wording.

| Ref | Official publication and exact location | Finding |
| --- | --- | --- |
| R | [City tax-rate table](../2019/sources/provincial-property-stjohns.txt), **Historic Mill Rates**, rows 2019–2025; also **Residential tax rates**, 2024/2025 columns | Each annual Seniors Discount cell is 25%; 2024 and 2025 residential rates are both 9.1 mills. |
| L1 | [Municipal Taxation Act, May 31, 2017–April 3, 2023](../2019/sources/fuel-nl-st-johns-municipal-taxation-2017-2023.txt), ss.3–4, 15–18, 20–21 | Annual municipal levy/rate setting; council reductions/remissions and payment arrangements; separate water tax. |
| L2 | [Act, April 4, 2023–December 3, 2024](../2023/sources/fuel-nl-st-johns-municipal-taxation-2023-2024.txt), same sections | Same relevant powers; the consolidation's added amendment concerns accommodation tax, not senior relief. |
| L3 | [SNL 2024 c.30](../2024/sources/fuel-nl-st-johns-december-2024-amendment.txt), ss.12–31, assented December 4, 2024 | Affordable-housing exemption and wording/court-name amendments; no change to the senior percentage or eligibility routes. |
| E0 | [City eligibility page, January 5, 2018 snapshot](../2019/sources/310-nl-eligibility-2018-archive.txt), **Senior Citizens Tax Reduction**, criteria a–b and following paragraph | Both age/receipt routes, registered ownership, principal residence, annual application and federal confirmation already published before the first research year. |
| E19 | [City eligibility page, July 18, 2019 snapshot](../2019/sources/310-nl-eligibility.txt), same criteria/paragraph | Same rules during 2019. |
| E20 | [City eligibility page, January 10, 2020 snapshot](../2020/sources/310-nl-eligibility.txt), same criteria/paragraph | Same rules during 2020. |
| E21 | [City eligibility page, October 20, 2021 snapshot](../2021/sources/310-nl-eligibility.txt), same criteria/paragraph | Same rules during 2021. |
| E22 | [City eligibility page, January 17, 2022 snapshot](../2022/sources/310-nl-eligibility.txt), same criteria/paragraph | Same rules during 2022. |
| F | [City application](../2022/sources/310-nl-application.txt), PDF pp.1–2, sections 3–4 | Footer says updated 2022-12-29; section 4 explicitly gives both age/receipt routes, assessed owner/joint owner and principal year-round residence. Section 3 requests receipt and effective-date confirmation for first-time/lapsed applicants. PDF metadata modification date is March 14, 2023, not a new legal effective date. |
| E25 | [Current official eligibility page, cached for #22](../22-property-tax-relief/sources/atlantic-nl-stjohns-eligibility.txt), **Seniors Tax Reductions** | The same 65+/GIS and 60–64/Survivor Allowance routes used by the 2025 research. |

L1 and L2 are Assembly-hosted point-in-time consolidations labelled “not an official version”; they are
government-hosted historical evidence. L3 is the official annual enactment. The percentage and benefit gates
come from municipal resolutions and program publications, not a separate provincial senior-relief regulation.
Sections 16–18 also permit individual payment arrangements; that discretionary process is not an automatic
additional senior award and supplies no further parameter to the 2025 handler.

## Every parameter, by year

The handler reads exactly `seniorAge`, `survivorAge` and `rate`. Each value below is published directly;
none is indexed, interpolated or inferred from another year's amount. The annual effective period is that
calendar year's property-tax bill, January 1–December 31, not July–June and not the previous year's tax.

| Year / effective annual bill | `seniorAge` | `survivorAge` | `rate` | Source file and figure/section location |
| --- | --- | --- | --- | --- |
| 2019, Jan 1–Dec 31 | 65 | 60, through age 64 | 0.25 | E0/E19 criteria a; R row 2019; [2019 resolutions](../2019/sources/310-nl-tax-resolutions.txt), PDF p.6, opening provision and (a)–(c). |
| 2020, Jan 1–Dec 31 | 65 | 60, through age 64 | 0.25 | E20 criteria a; R row 2020; [Dec 2, 2019 council minutes](../2020/sources/310-nl-budget-adoption.txt), item 5, motion SJMC-R-2019-12-02/536 and the named 2020 25% resolution. |
| 2021, Jan 1–Dec 31 | 65 | 60, through age 64 | 0.25 | E21 criteria a; R row 2021; [Dec 7, 2020 minutes](../2021/sources/310-nl-budget-adoption.txt), item 5, motion SJMC-R-2020-12-07/634 and the named 2021 25% resolution. |
| 2022, Jan 1–Dec 31 | 65 | 60, through age 64 | 0.25 | E22 criteria a; R row 2022; [Dec 13, 2021 minutes](../2022/sources/310-nl-budget-adoption.txt), item 5, motion SJMC-R-2021-12-13/589 and the named 2022 25% resolution. |
| 2023, Jan 1–Dec 31 | 65 | 60, through age 64 | 0.25 | F section 4; [2023 renewal notice](../2023/sources/310-nl-renewal.txt), eligibility bullets; R row 2023; [Dec 12, 2022 minutes](../2023/sources/310-nl-budget-adoption.txt), item 5, motion SJMC-R-2022-12-12/565 adopting the senior resolution. |
| 2024, Jan 1–Dec 31 | 65 | 60, through age 64 | 0.25 | F section 4; R row 2024; [Dec 12, 2023 minutes](../2024/sources/310-nl-budget-adoption.txt), item 5, motion SJMC-R-2023-12-12/555 and the named 2024 25% resolution. |

The city publishes the age ranges explicitly, so no new municipal income threshold belongs in `params`.
The ordinary route requires **receipt of GIS** at age 65 or older; the second requires **Allowance for the
Survivor** at ages 60–64. Ordinary spousal Allowance does not qualify for that second route. Federal benefit
parameters remain in each year's federal data and are not duplicated in NL's relief rule.

## Claimant rules and changes in administration

E0–E22 require the applicant to be the registered owner and the home to be the owner's principal residence.
F section 4 expressly accepts a joint owner and describes a principal **year-round** residence. Receipt must
be supported by federal confirmation; F section 3 additionally requests the receipt's effective date.
These are conditions on the claimant, not a choice to award a separate reduction to each adult. The existing
handler grants 25% once per eligible property bill and does not double the award for two eligible owners.

| Year | Difference or qualification compared with the 2025 model | Implementation consequence |
| --- | --- | --- |
| 2019 | Resolution p.6(a) requires assessed ownership **as of January 1, 2019**; (b) requires principal year-round residence. Clause (c) names GIS only, while E0/E19 explicitly publish the Survivor Allowance route too. | Both routes were administratively available; do not invent a GIS-only id. Preserve the January 1 ownership qualification. The current schema has no acquisition-date input; a continuous-owner assumption covers the ordinary case, not a mid-year purchaser. No evidence establishes when/if that condition was later removed. |
| 2020 | Same substantive gates and 25% amount. The October 15, 2020 notice announces renewal for **2021**, not a different 2020 percentage. | Same data shape; do not date the future-year renewal to the publication year's calculation. |
| 2021 | [Oct 15, 2020 notice](../2021/sources/310-nl-renewal.txt), main notice and eligibility bullets, automatically extends 2020 recipients into 2021 because of COVID-19. | Administrative reapplication exception; no rate or age change. |
| 2022 | [Sept 8, 2021 notice](../2022/sources/310-nl-renewal.txt), main notice and eligibility bullets, automatically extends 2021 recipients into 2022. | Same calculation; no annual-application checkbox should be made a new entitlement test. |
| 2023 | [July 14, 2022 notice](../2023/sources/310-nl-renewal.txt), main notice, extends 2022 recipients into 2023. First-time applicants still need an application and Service Canada confirmation. | Same calculation. F's section 3 distinguishes first-time/lapsed applicants from continuing recipients. |
| 2024 | F documents the same age/receipt/property gates; no different 2024 amount or formula identified. A separate 2024 renewal notice was not retrieved. | Reuse the annual formula; do not invent a new renewal rule or claim that annual reapplication was reinstated. |

The renewal notices repeat the substantive eligibility criteria. They do **not** establish a separately
calculable award for someone whose federal eligibility ceased, or explain all later changes of ownership,
death or receipt. Treat renewal as administration of the same program. If exact awards for former recipients
are later requested, obtain those rules and claimant history first; current `params` cannot encode a
grandfathered prior-recipient entitlement. A proven different entitlement path would need a new program id
or explicit claimant-rule extension, never a hidden year check.

No mid-year percentage change, separate municipal income taper, fixed-dollar cap, repayment obligation or
election between two formulas was found for 2019–2024. The material unresolved boundaries are the award
start/proration for birthdays, first federal receipt and ownership changes. A confirmation letter's effective
date is not proof of a particular municipal proration formula. The engine's December 31 age and annual GIS
proxy do not establish exact awards for those transition cases.

## Ready-to-paste data

Paste this **same block into each of 2019, 2020, 2021, 2022, 2023 and 2024**. Its key structure matches the
#22 planned 2025 block and the checked-in 2026 entry. At the research base, the 2025 NL YAML has no
`propertyRelief` entry yet; #232 is adding it. This note compares the documented 2025 rules, not an invented
checked-in 2025 entry.

```yaml
propertyRelief:
  - program: stjohns-senior-property-reduction
    name: St. John's seniors' property tax reduction
    scope: municipal
    # Principal residence/registered ownership assumed; GIS eligibility uses the current-income federal proxy.
    # Continuous ownership/eligibility assumed; see docs/verification/310-history/NL.md for transition limits.
    estimated: true
    params: {seniorAge: 65, survivorAge: 60, rate: 0.25}
```

`estimated: true` flags the modelled **claimant facts**, not an estimated age or percentage. No official
publication states that current-year calculated GIS is the city's confirmation of actual receipt, that any
represented qualifying adult is the registered owner, or that a December 31 age proves full-year eligibility.
The proxy carries those assumptions from the existing implementation. The Survivor Allowance fact remains
an explicit receipt attestation; do not infer it from low income, widowhood or ordinary Allowance.

Append source entries to each year's existing `sources` list; do not replace it. Use R's official live URL
for the historical percentage and that year's archived city eligibility URL from E19/E20/E21/E22 for ages.
For 2023 use the dated renewal notice plus F; for 2024 use F and its adopting council minutes. All exact
URLs are in the linked extracts/indexes. Keep `scope: municipal`: automatic relief applies only to the default
St. John's reference-city estimate. A custom NL bill/rate is not evidence of St. John's jurisdiction.
The shared gross/net-bill mechanism must continue to subtract the reduction only once.

## Provincial scope and continuity into 2025

The pre-existing annual CRA guides were checked for each year:
[2019](../2019/sources/238-nl-guide.txt), [2020](../2020/sources/238-nl-guide.txt),
[2021](../2021/sources/238-nl-guide.txt), [2022](../2022/sources/238-nl-guide.txt),
[2023](../2023/sources/238-nl-guide.txt), [2024](../2024/sources/238-nl-guide.txt).
Their NL428/NL479 descriptions do not identify a senior property-tax credit. The
[2024 provincial program guide](../2024/sources/310-nl-provincial-guide.txt), printed pp.1–13
(PDF pp.13–25), describes the general Seniors' Benefit at printed p.7/PDF p.19 and housing supports
separately. Its Income Support section at printed p.2/PDF p.14 lists **Municipal Taxes Assistance** among
special benefits: this is not presented as a senior-specific program or as the St. John's 25% reduction.
General income support and the income-tested Seniors' Benefit are outside this back-fill's property handler.
The [provincial tax-program directory](../22-property-tax-relief/sources/atlantic-nl-program-list.txt)
also treats the Seniors' Benefit separately. These are bounded no-additional-program findings; absence from
the guides is not proof that every municipal or discretionary assistance program is absent.

The purported `Guide-to-Programs-Services-2022.pdf` URL now also returns a **2024-cover** guide. It was
inspected but not retained as 2022 evidence; only the correctly identified 2024 publication was cached.

| Item | 2024 | Documented 2025 | Continuity finding |
| --- | --- | --- | --- |
| Senior GIS minimum age | 65 | 65 | Same published gate. |
| Survivor Allowance age range | 60–64 | 60–64 | Same published gate, not newly introduced in 2025. |
| Reduction of eligible property tax | 25% | 25% | Same R table and annual bill basis. |
| Default fully serviced residential levy | 9.1 mills | 9.1 mills | Same gross reference rate; the personalized discount is additional. |
| Separate residential water charge | $675 | $690 | R lists this separately; it is not in the engine's property levy and must not be added to the discount base without further evidence. |

Independent arithmetic for a continuously eligible owner and illustrative $300,000 assessed home, using R:

| Annual bill | Residential rate | Gross property levy | 25% reduction | Property levy remaining |
| --- | --- | --- | --- | --- |
| 2019–2021 | 7.7 mills | $2,310.00 | $577.50 | $1,732.50 |
| 2022–2023 | 8.3 mills | $2,490.00 | $622.50 | $1,867.50 |
| 2024–2025 | 9.1 mills | $2,730.00 | $682.50 | $2,047.50 |

Each row is `assessment × mills / 1,000`, then `levy × 0.25`; these are independent worked examples,
not published recipient averages, golden snapshots or parameters to add to the relief rule.
For a qualifying $1,000 gross levy, entitlement is $250 and the remaining levy is $750 in every year.
With $250 already reflected in a $750 net bill, no further relief is due. Two qualifying owners still receive
$250 total. A 60–64-year-old receiving ordinary spousal Allowance alone receives no award under this program.

## Remaining evidence limits and implementation hand-off

All three numeric parameters are officially sourced for all six years. **No numeric estimates or missing
amounts remain.** The estimation flag is retained only for the existing claimant/input approximations.
No evidence requires a new historical program id for the supported annual, continuously eligible profile.

The 2019 resolution's GIS-only wording and January 1 ownership condition must remain visible alongside
the contemporaneous program page. The latter establishes the published Survivor route, but the precise
instrument authorizing that route was not located. The 2022/2024 individual resolution PDF links returned
HTTP 403/Cloudflare challenges; their official council adoption minutes, dated eligibility publications and
the city's explicit annual discount table provide the retained evidence. No failed download was cached as
a valid publication. Exact transition-year proration, a separate 2024 renewal notice and reconciliation of
the resolution/program-page wording remain open questions, not invented amounts or omitted-program years.

The implementer should preserve unrelated baselines, add separate historical cases for the GIS and Survivor
routes, ordinary-Allowance rejection, two-owner single award and gross/net accounting, and independently
verify any changed golden expectations. Source-backed cases should use continuous ownership and receipt;
do not turn the unresolved transition cases into asserted exact expectations.
