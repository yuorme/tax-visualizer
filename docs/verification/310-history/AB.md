# #310 Alberta seniors' property tax relief, 2019–2024

Research only, checked 2026-11-28. Class: Data; dispatched model: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
All amounts are CAD. No application data, engine, tests or golden expectations change in this pass.

## Implementer disposition

**Leave `propertyRelief` absent in AB for every year 2019–2024. No program YAML or new program id is needed.**
The provincial Seniors Property Tax Deferral Program existed throughout, but financed the tax through a
repayable home equity loan. The former Education Property Tax Assistance for Seniors rebate ended before
this period. Calgary's Property Tax Assistance Program was available regardless of age in every year checked;
it has no identified senior increment and remains outside #22/#310's age-related scope.

This continues the [AB inventory](../22-property-tax-relief/west-qc.md#alberta) and
[implemented Slice 2 disposition](../22-property-tax-relief.md#slice-2-223-bc-and-manitoba-built).
Contrary to #310's introductory list, AB has **no `propertyRelief` entry** in either
[`data/years/2025/provinces/AB.yaml`](../../../data/years/2025/provinces/AB.yaml) or
[`data/years/2026/provinces/AB.yaml`](../../../data/years/2026/provinces/AB.yaml) at this research baseline.
There is consequently no 2025 AB key structure or parameter list to copy. The ready-to-apply result for each
historical YAML file is the same absent key. Do not manufacture a zero-valued grant or an unresolved-program
placeholder for an intentionally excluded loan. AB's existing `seniorSupplements` describe a different program.

This is a bounded conclusion about provincial programs and the app's Calgary reference city. It does not assert
that every Alberta municipality lacked senior assistance; other cities' grants cannot be applied province-wide.

## Legal form and continuity

The [Seniors' Property Tax Deferral Act](../2019/sources/310-ab-deferral-act.txt), SA 2012 c S-7.2,
was proclaimed in force **May 31, 2013**: section 8, printed p. 5 / PDF p. 7.
The consolidation is current as of that date; section 4's amendment history ends in 2013.
Section 4(2)–(4), printed p. 3 / PDF p. 5, makes the province's payment to the municipality a loan and makes
principal plus interest a debt to Alberta. Sections 5–6 provide security and repayment, rather than a grant.
This is positive evidence of the program's form, not an inference from its name.

The [Seniors' Property Tax Deferral Regulation](../2019/sources/310-ab-deferral-regulation.txt), AR 85/2013,
commenced with the Act: section 10, printed p. 5 / PDF p. 7. Its only listed amendment through the research
period is AR 249/2022. The [original amendment](../2022/sources/310-ab-regulation-amendment.txt),
Alberta Gazette, December 31, 2022, printed p. 1423 / PDF p. 13, was made and filed **December 14, 2022**.
Its entire operative change replaces the regulation's March 31, 2023 expiry with **March 31, 2028**.
It changes neither eligibility nor the loan formula, and creates no interruption in 2023 or new relief entitlement.

The former **Education Property Tax Assistance for Seniors** was a rebate, unlike this loan.
In [March 14, 2013 Hansard](../2019/sources/310-ab-education-rebate-closure.txt),
printed pp. 1589–1590 / PDF pp. 9–10, the minister confirms that the program will end in the next year and
describes deferral as the replacement option. The statement appears under the program's own heading;
the subsequent dated inventories below list the deferral and do not list a continuing education-tax rebate.
No evidence of a revival in 2019–2024 was found. Do not back-fill that old rebate into these years.

## Year-by-year decision and source locations

The date ranges below are the calendar years being researched, not a July–June grant entitlement.
Booklet editions on either side of January 1, the unchanged legislation and the dated loan guides establish
continuity; a July booklet publication is not a July program start. PDF and printed page numbers are distinguished.
In the booklet rows, inspect the table of contents and the named deferral section, including its loan,
repayment, eligibility and interest subsections. They provide a figure location for each common rule below.

| Calendar period | Provincial evidence and exact location | Form / difference from 2025 / implementation |
| --- | --- | --- |
| 2019-01-01–2019-12-31 | [July 2018–June 2019 booklet](../2019/sources/196-ab-booklet-july-2018.txt), printed p. 8 / PDF p. 10; [July 2019](../2019/sources/196-ab-booklet-july.txt) and [November 2019](../2019/sources/196-ab-booklet-november.txt) booklets, printed/PDF p. 10; [catalogued 2019 loan guide](../2019/sources/310-ab-deferral-guide.txt), printed pp. 1/5–3/5 / PDF pp. 1–3. | Repayable deferral; no retained provincial grant found. Same exclusion as 2025; omit key. |
| 2020-01-01–2020-12-31 | November 2019 booklet above and [July 2020 booklet](../2020/sources/196-ab-booklet-july.txt), printed/PDF p. 10. | Repayable deferral; no retained provincial grant found. Same exclusion as 2025; omit key. |
| 2021-01-01–2021-12-31 | July 2020 booklet above and [July 2021 booklet](../2021/sources/196-ab-booklet-july.txt), printed/PDF p. 10. | Repayable deferral; no retained provincial grant found. Same exclusion as 2025; omit key. |
| 2022-01-01–2022-12-31 | July 2021 booklet above; [July 2022 booklet](../2022/sources/196-ab-booklet-july.txt), printed/PDF p. 10; [July 2022 loan guide](../2022/sources/310-ab-deferral-guide-july.txt), printed pp. 1/5–3/5 / PDF pp. 1–3; AR 249/2022 above. | Repayable deferral. December 14 expiry extension only; no new rule path or id. Omit key. |
| 2023-01-01–2023-12-31 | [January 2023](../2023/sources/196-ab-booklet-january.txt) and [July 2023](../2023/sources/196-ab-booklet-july.txt) booklets, printed/PDF p. 10; [July 2023 loan guide](../2023/sources/310-ab-deferral-guide-july.txt), printed pp. 1/5–3/5 / PDF pp. 1–3. | Repayable deferral; no lapse at the superseded March 31 expiry. Same exclusion as 2025; omit key. |
| 2024-01-01–2024-12-31 | [January 2024 booklet](../2024/sources/196-ab-booklet-january.txt), printed/PDF p. 10; [April 1, 2024 loan guide](../2024/sources/310-ab-deferral-guide-april.txt), printed/PDF pp. 1–3; July 2024 extraction caveat below. | Repayable deferral; no retained provincial grant found. Same exclusion as 2025; omit key. |

## Parameters audited, but not inputs to the 2025 property-relief engine

There are **zero AB grant parameters read by the 2025 implementation**. For review and to prevent accidental
conversion of the loan into a credit, this table records its verified rules. All apply throughout 2019–2024
under the May 31, 2013 legislation above; dated annual evidence is in the preceding table.

| Rule | Official value or condition | Source file, section / figure location |
| --- | --- | --- |
| Ordinary claimant age | 65; only one spouse/adult interdependent partner needs to be 65. | AR 85/2013 s. 4(1), PDF p. 4; 2019, July 2022, July 2023 and April 2024 guides, PDF p. 1, Loan eligibility. |
| Residence / status | Alberta residence on application and for the immediately preceding 3 months; Canadian citizen or permanent resident. | AR 85/2013 s. 4(2)(a)–(b), PDF p. 4; each annual booklet's eligibility bullets. |
| Eligible home | Owned Alberta primary residence; residential classification. | Act s. 1(b), PDF p. 3; regulation ss. 2(b), 4(2)(c)–(d), PDF p. 4. Guide p. 1 excludes second homes and rental/commercial property, with the residential portion potentially eligible. |
| Equity | At least 25% of the assessed value; registered charges no more than 75% in the guides. | Regulation s. 6(4)(a), PDF p. 5, and s. 6(5), PDF p. 6; each dated guide, PDF p. 1, Minimum equity. These are published figures, not estimated thresholds. |
| Eligible bill and election | All or part of residential taxes; possible outstanding arrears/penalties. Current-year full payment, multiple-year full payment or current-year partial payment are application choices. | Each dated guide, PDF p. 1, What can be deferred, and PDF p. 2, Loan options. These options already appear in the catalogued 2019 guide. |
| Owner agreement | Each applicant and every other registered owner signs/agrees to the loan. | Regulation s. 6(2), (4)(b), PDF p. 5; each dated guide p. 1, Registered owners. |
| Income / pension election | No income threshold in the deferral's statutory eligibility conditions; no OAS/GIS receipt or OAS-deferral election condition in those conditions. | Regulation ss. 4–6, PDF pp. 4–6; dated guides, Loan eligibility. Do not import the separate Alberta Seniors Benefit eligibility rules. |
| Survivor route | Spouse/adult interdependent partner aged 55+, qualifying owner/status/residence, living there immediately before death and continuing there; deceased borrower had an outstanding loan in the death year. | Act s. 2(b), PDF p. 4; regulation s. 5, PDF p. 5; dated guides PDF p. 2, Survivorship. This route predates 2019 and preserves debt; it is not a survivor grant. |
| Interest / repayment | Simple interest from payment to the municipality until repayment; semiannual rate setting; no mandatory monthly repayments. Repayment on sale, loss of ownership/primary residence, or death subject to survivor provisions. | Act ss. 4(4), 6, PDF pp. 5–6; regulation s. 8, PDF p. 7; dated guides PDF pp. 2–3. |

The 2019 guide is catalogued as a 2019 edition in Alberta's
[official publication series](https://open.alberta.ca/publications/scs0010).
Its PDF metadata was updated in 2022; metadata is not an effective date. The unchanged Act/regulation and
contemporaneous 2018–2019 booklets separately establish the historical rules.

**Mid-year interest changes are financing changes only.** The province publishes their exact effective dates in
the [official interest history](../2024/sources/310-ab-loan-interest-history.txt), PDF p. 1, Period / Interest Rate
table. Splitting those published intervals at calendar-year boundaries gives:

| Calendar year | Applicable simple loan interest rates; dates inclusive |
| --- | --- |
| 2019 | January 1–March 31: 3.70%; April 1–December 31: 3.95%. |
| 2020 | January 1–March 31: 3.95%; April 1–December 31: 2.45%. |
| 2021 | January 1–December 31: 2.45%. |
| 2022 | January 1–March 31: 2.45%; April 1–September 30: 2.70%; October 1–December 31: 5.45%. |
| 2023 | January 1–March 31: 5.45%; April 1–September 30: 6.70%; October 1–December 31: 7.20%. |
| 2024 | January 1–September 30: 7.20%; October 1–December 31: 6.45%. |

None is an annual tax-relief rate or an `estimated: true` grant parameter. The dated loan guides' worked example
uses hypothetical 3% interest and 5% annual tax growth; those example assumptions are not actual historical rates.
Illustrative independent accounting: financing a $4,000 bill creates $4,000 principal owed, plus interest;
it does not forgive $4,000 tax. No loan subsidy/net-present-value benefit is calculated by the existing engine.
Modelling financing later would require a separately scoped loan feature; no new grant `program` id is warranted here.

## Calgary: dated exclusion in every year

These official publications establish the age-neutral nature of the default city's assistance independently of
today's live page. It is a credit/grant, rather than a deferral, but remains outside the existing senior feature.
Annual Fair Entry income thresholds are therefore not missing senior-program parameters.

| Year | Source file and exact location | Finding |
| --- | --- | --- |
| 2019 | [April 8, 2019 tax-rate release](../2019/sources/310-ab-calgary-assistance-2019.txt), paragraph beginning Programs are available. | Describes a credit/grant for property owners of any age. |
| 2020 | [April 6, 2020 relief release](../2020/sources/310-ab-calgary-assistance-2020.txt), Other assistance programs, first bullet. | Again available to owners of any age. Pandemic deadline/fee relief is also age-neutral, not a senior grant. |
| 2021 | [2021 tax brochure](../2021/sources/310-ab-calgary-tax-brochure.txt), PDF p. 11, Help is available / Property Tax Assistance Program. | Credit/grant for the tax increase, regardless of age. The adjacent provincial program is explicitly a loan. |
| 2022 | [May 25, 2022 tax-bill release](../2022/sources/310-ab-calgary-assistance-2022.txt), paragraph beginning Help is available. | Eligibility regardless of age. |
| 2023 | [2023 tax brochure](../2023/sources/310-ab-calgary-tax-brochure.txt), PDF p. 7, Help is available / Property Tax Assistance Program. | Credit/grant for the tax increase, regardless of age. The adjacent provincial program is explicitly a loan. |
| 2024 | [May 27, 2024 tax-bill release](../2024/sources/310-ab-calgary-assistance-2024.txt), paragraph beginning Help is available. | Eligibility regardless of age. |

## 2024 → 2025 check, evidence quality and remaining scope

The [January 2025 booklet already cached for #21](../21-provincial-supplements/sources/phase2-ab-booklet-2025.txt),
printed/PDF p. 10, independently repeats the loan, repayment, 65-year age, 3-month residence and 25% equity rules
from January 2024. Its contents list no provincial senior property-tax grant. The law is unchanged across the
boundary. The loan-interest history explicitly carries **6.45% through March 31, 2025**, then gives 4.95% from
April 1 and 4.70% from October 1; these do not create a 2025 grant. This agrees with the 2025 AB inventory's
exclusion and the absent AB `propertyRelief` structure, rather than supplying an invented 2025 amount.

All substantive evidence is official provincial legislation/publications or City of Calgary publications.
Existing cached booklets and the 2025 source were reused. New caches start `310-ab-`; their annual index rows
record official URLs, retrieval dates and original-document SHA-256 hashes.

The normal `npm run fetch-source` command returned no text for the four Calgary newsroom pages because their
share widgets contain script-tag strings. A temporary helper removed complete script elements before calling the
repository's exported extraction/index helpers; the recorded hash is of the **unmodified downloaded HTML**.
Each affected cache header records that fallback. No repository extraction script was changed.

The existing [July 2024 booklet extract](../2024/sources/196-ab-booklet-july.txt), PDF p. 10, loses much of the
deferral section's text. It is not used to reconstruct amounts or missing conditions. January 2024, the April 1
loan guide, unchanged legislation, the dated interest history and January 2025 booklet support continuity.
No new benefit, claimant route or grant formula was identified within 2019–2024.

**Estimates:** none. No YAML values are proposed. **Unresolved in-scope parameters:** none identified.
The only scope question for the orchestrator is reconciling #310's introductory AB count with #22's explicit
AB exclusion. Any expansion to age-neutral Calgary relief, financing, or other municipalities needs its own
scope and historical research; this note does not establish those programs' complete award schedules.
