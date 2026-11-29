# #310: Yukon seniors' property-tax relief, 2019–2024

Research only, checked **2026-11-28**. Role: data-collector. Class: **Data**.
Dispatch: **Codex Sol (`gpt-6.1-sol`), `xhigh` effort**. Refs #310; implementation remains blocked by #232.
Amounts are CAD. No production data, engine, tests or golden expectations change in this pass.

**All six years have the same Home Owners Grant rule shape and parameters as the researched 2025 program.**
Use `yukon-home-owners-grant` in every year, including its ordinary-owner schedule. No new program id, historical
election, missing survivor route or mid-year schedule is needed. The two seniors' tax-deferral routes finance
taxes rather than forgive them; neither gets relief YAML. There is no program-absence year in this interval.

## Program existence and legislative continuity

| Program | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | Form and implementation decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Yukon Home Owners Grant, ordinary and senior/survivor schedules | Exists | Exists | Exists | Exists | Exists | Exists | Annual grant against the current year's eligible residence tax; may be credited to the bill or paid by cheque. One program, not an ordinary grant plus a separate $500 senior grant. [Act][act], ss.1–5; [form][application], p.1. |
| Seniors Property Tax Deferment, territorial rural route | Exists | Exists | Exists | Exists | Exists | Exists | Deferral with interest and repayment, not a grant/credit/rebate. [Deferral Act][deferral], ss.6(2), 11–14, read with its [amendment history][deferral-history]. Exclude from tax savings. |
| Whitehorse seniors' property-tax deferment | Exists | Exists | Exists | Exists | Exists | Exists | Municipal deferral under [Bylaw 99-44][city-deferral], adopted July 12, 1999, ss.2–8 and Appendix A. No recurring forgiven tax; exclude from relief YAML. |

The [official statute history][history] says RSY 2002 Acts came into force **January 1, 2003** and lists only
one subsequent Home Owners Grant Act amendment: **SY 2009 c.21 s.6**, affecting s.3. The
[amending Act][amendment], PDF p.3, changes the receiving department's name. It does **not** amend the
February 15 deadline or the grant formula. The consolidation's footer has a confusing citation; use the
amending Act's actual s.6 and the history table. The earlier #22 cache calls this a deadline amendment;
that description should not be copied into the implementation brief.

The [regulation history][reg-history] lists **OIC 2013/13, effective January 18, 2013**, with no amending
orders through its September 30, 2026 currency date. The [archived regulation][regulation], PDF pp.1–2,
prescribes an application and supporting information; it creates no different dollar schedule.
Its image-only form on PDF p.3, question 5, already allows age 65 **during the calendar year** and an
under-65 surviving spouse. The [visual reading supplement][reg-form] records those fields. These options
were not introduced by the December 2019 revision of the [administrative form][application].

The Act and these amendment histories establish legal continuity for every date from January 1, 2019
through December 31, 2024, and into 2025. This is an application of published law, not an inflation estimate
or an assumption that a current webpage always described the past.

## Each calendar year

Each row covers **January 1–December 31 of the named tax/bill year**. All rows also use the complete
parameter and claimant-rule tables below; only the tax year and its application deadline change.

| Tax year | Ordinary rate / cap | Senior rate / cap; age | Residence-day route | Official program page cached in that year; figure location | Deadline and difference from 2025 |
| --- | --- | --- | --- | --- | --- |
| 2019 | 50% / $450 | 75% / $500; 65 during year | 184 days, or January-1 route | [June 18, 2019 capture][page2019], modified April 10, 2019: opening amount paragraph and Eligibility list. | February 15, 2020. None; use existing id and unchanged data. |
| 2020 | 50% / $450 | 75% / $500; 65 during year | 184 days, or January-1 route | [June 6, 2020 capture][page2020], modified May 15, 2020: What is the Home Owners Grant? amount paragraph and Eligibility list. | February 15, 2021. No entitlement change; COVID front-counter restrictions are administrative. |
| 2021 | 50% / $450 | 75% / $500; 65 during year | 184 days, or January-1 route | [June 3, 2021 capture][page2021], modified April 20, 2021: What is the Home Owners Grant? amount paragraph and Eligibility list. | February 15, 2022. None; age and survivor options also appear on the form. |
| 2022 | 50% / $450 | 75% / $500; 65 during year | 184 days, or January-1 route | [July 2, 2022 capture][page2022], modified March 22, 2022: What is the Home Owners Grant? amount paragraph and Eligibility list. | February 15, 2023 under Act s.3. Its introductory 2021 banner is stale; it is not a 2022 deadline notice. No rule change in the Act/history. |
| 2023 | 50% / $450 | 75% / $500; 65 during year | 184 days, or January-1 route | [August 28, 2023 capture][page2023], modified May 15, 2023: tax-year banner, amount paragraph and Eligibility list. | February 15, 2024. None; use existing id and unchanged data. |
| 2024 | 50% / $450 | 75% / $500; 65 during year | 184 days, or January-1 route | [May 16, 2024 capture][page2024], modified May 14, 2024: tax-year banner, amount paragraph and Eligibility list. Also [April 15 release][release2024], second paragraph. | February 15, 2025. None; matches researched 2025 amounts exactly. |

The program pages abbreviate the residence rule to 184 days. Act s.1 expressly supplies the alternative
January-1-to-application route, so that abbreviation does not justify removing it in any historical year.
The dates above are archive captures and page metadata, not commencement dates for the monetary rules.
The page retained in 2022 corroborates the schedule but needs the statute to establish that year's deadline.

## Every parameter read by the existing handler

**Effective date for every row: January 1, 2003 under RSY 2002 c.110, continuing throughout 2019–2025.**
The 2013 prescribed form clarifies calendar-year age and the evidence route. No annual indexation applies.
The following are published parameters; none requires `estimated: true` as a historical value.
PDF page numbers below count from the first sheet; printed page numbers are given separately.

| Exact key under `params` | Value in each of 2019–2024 | Source file and section | Quote or figure location |
| --- | --- | --- | --- |
| `seniorAge` | `65` | [Act][act], s.2(3), PDF p.7 / printed p.3; [2013 form supplement][reg-form], PDF p.3, q.5 | Age condition immediately before senior dollar/rate clauses. The prescribed form says “I am, or will become, 65 years of age in the calendar year”. |
| `residenceDays` | `184` | [Act][act], s.1(1), PDF p.6 / printed p.2 | Required-period definition, paragraph (b); paragraph (a) independently permits residence from January 1 to application. |
| `ordinary.rate` | `0.5` | [Act][act], s.2(2)(b), PDF p.7 / printed p.3 | One-half of eligible residence taxes for the year. |
| `ordinary.maximum` | `450` | [Act][act], s.2(2)(a), PDF p.7 / printed p.3 | Dollar amount in paragraph (a). |
| `ordinary.lowBillBelow` | `200` | [Act][act], s.2(2)(c), PDF p.7 / printed p.3 | Strictly below $200; this is not a senior eligibility threshold. |
| `ordinary.minimumRemaining` | `100` | [Act][act], s.2(2)(c), PDF p.7 / printed p.3 | Below the threshold, compare with taxes payable less $100; do not pay a negative grant. |
| `senior.rate` | `0.75` | [Act][act], s.2(3)(b), PDF p.7 / printed p.3 | Three-quarters; subsection (3) overrides subsection (2), including its low-bill rule. |
| `senior.maximum` | `500` | [Act][act], s.2(3)(a), PDF p.7 / printed p.3 | Dollar amount in paragraph (a). |

## Claimant facts and formula behavior that must also continue

These are existing handler/input semantics, not extra YAML parameters or new historical program ids.
Unless otherwise indicated, the effective date is the same January 1, 2003 statutory continuation above.

| Existing input or behavior | Rule for every target year | Source file / location |
| --- | --- | --- |
| `scope: provincial`; owner eligibility | Territory-wide, including municipal and rural eligible residences. Registered owner, purchaser under agreement for sale or Crown lessee; owner-occupied mobile homes can qualify. A qualifying separated spouse has the specific s.1(2) route; only the spouse paying tax is the qualified applicant there. | [Act][act], s.1, PDF pp.5–6; s.2(5)–(6), p.7. [2013 form][reg-form], q.1. |
| Eligible gross levy | Current-year residential land/improvement tax. Exclude licence fees, local-improvement tax, arrears, penalties, delinquent taxes and interest. Mobile-home park land tax paid by its operator is excluded. Mixed-use property needs the assessor's eligible-residence share. | [Act][act], s.1 taxes definition, PDF p.6; s.8, pp.8–9. |
| `yukonResidence`, `yukonResidenceDays` | Normal residence January 1 through application **or** at least 184 days in the tax year. Section 9 permits combining successive homes only under its qualification/payment conditions. It is not an unrestricted sum of time at any addresses. | [Act][act], s.1 required-period definition, PDF p.6; ss.4(2), 9, pp.8–9. |
| `yukonTaxStatus` | Paid taxes or an agreement under the Seniors Property Tax Deferment Act with no tax default satisfy qualified-applicant status. Unpaid without such an agreement does not. A deferral is not itself tax forgiveness. | [Act][act], qualified-applicant definition, PDF pp.5–6; [Deferral Act][deferral], ss.6(2), 11–14. |
| Age-based senior route | A qualified applicant reaching 65 in the calendar year uses the senior schedule. No OAS receipt/election, GIS condition or income taper appears. A household member's age alone does not establish that person is a qualified owner/applicant. | [Act][act], s.2(3), PDF p.7; [2013 form][reg-form], q.5; [2019-revision form][application], p.1 q.5. |
| `yukonSurvivor`, `yukonDeceasedReceivedSeniorGrant`, `yukonRemarried` | Under-65 qualified surviving spouse can use the senior formula if the deceased actually received the s.2(3) grant and the survivor has not remarried. OAS eligibility is unnecessary. At 65 the independent age route needs no survivor facts. | [Act][act], s.2(3)–(4), PDF p.7; [2013 form][reg-form], q.5. |
| One annual grant | One grant per applicant and per eligible residence, subject to the Act's change-of-residence provisions. Two represented seniors do not receive two grants for the same residence. Payment of a deceased eligible applicant's award under s.7 differs from the ongoing surviving-spouse route in s.2(4). | [Act][act], ss.4–5, 7, 9, PDF pp.8–9. |
| Bill basis / grant already applied | Credit on the tax account and a cheque are payment methods for the same grant. Apply only the remaining entitlement after the grant already reflected in a net bill. The mortgage-company June 10 date is for immediate bill deduction, not a different grant or the final statutory filing deadline. | [Act][act], s.2(5)–(6), PDF p.7; [2013 form][reg-form], PDF p.4 instructions; [administrative form][application], p.1 instructions. |

In each year, for eligible tax `T`, ordinary entitlement is `min(450, 0.5 × T)` and, if `T < 200`, is
additionally limited to `max(0, T − 100)`. Senior/survivor entitlement is `min(500, 0.75 × T)`.
There is no ordinary $100 minimum remaining tax on the senior calculation. These hand calculations are
independent implementation checks, not engine snapshots or instructions to change existing goldens:

| Eligible bill | Ordinary grant | Senior or qualifying survivor grant |
| --- | --- | --- |
| $100 | $0 | $75 |
| $150 | $50 | $112.50 |
| $200 | $100 | $150 |
| $600 | $300 | $450 |
| $900 | $450 | $500 |
| $3,000 | $450 | $500 |

On the $3,000 example, $450 already reflected in an ordinary-net bill leaves only $50 more for a senior;
$500 already reflected leaves $0 more. Residence days 183/184 fail/pass only on the day-count route;
a confirmed January-1 route qualifies independently. Preserve the established unknown/incomplete handling.

## Ready-to-paste YAML for 2019, 2020, 2021, 2022, 2023 and 2024

Paste this identical block into **each** named year's `provinces/YT.yaml`. It uses the exact existing
key structure in [2026 YT.yaml](../../../data/years/2026/provinces/YT.yaml). At this research baseline,
2025 has no `propertyRelief` entry yet; #232 is adding the 2025 schedule documented in the
[2025–2026 territorial research](../22-property-tax-relief/territories.md). No unpublished 2025 YAML is assumed.

```yaml
propertyRelief:
  - program: yukon-home-owners-grant
    name: Yukon home owners' grant
    scope: provincial
    # Default owner eligibility is assumed: Jan-1-to-application residence and paid eligible taxes.
    # estimated marks these household assumptions, not the published parameters below.
    estimated: true
    params:
      seniorAge: 65
      residenceDays: 184
      ordinary: {rate: 0.5, maximum: 450, lowBillBelow: 200, minimumRemaining: 100}
      senior: {rate: 0.75, maximum: 500}
```

The program-wide `estimated: true` preserves the existing app's eligibility assumption: it does not ask
every default owner to prove title, paid eligible tax and January-1 residence. Those household facts cannot
be supplied by an official rate publication. The schedule itself is entirely published: **no amount, rate,
age or day count is indexed, interpolated, inferred from spending, or carried backward as an estimate**.
Keep that distinction in implementation comments; do not mark individual parameters estimated.

Append these entries to each year's existing `sources` list; do not replace its other source entries:

```yaml
  - label: "Yukon Home Owners Grant Act, ss.1–9; unchanged 2019–2025"
    url: "https://laws.yukon.ca/cms/images/LEGISLATION/PRINCIPAL/2002/2002-0110/2002-0110.pdf"
  - label: "Yukon Home Owners Grant Regulation, OIC 2013/13; calendar-year age and survivor declarations"
    url: "https://laws.yukon.ca/cms/images/LEGISLATION/SUBORDINATE/2013/2013-0013/2013-0013.pdf"
  - label: "Yukon Home Owners Grant Act amendment history (RSY 2002 c.110)"
    url: "https://laws.yukon.ca/cms/index.php?catid=95&id=249%3Atable-of-public-statutes-h&view=article"
```

## Deferrals, continuity to 2025 and remaining limits

The territorial [Deferral Act][deferral], ss.6(2), 11–14, provides interest, repayment at termination and
security for the debt. The original RSY 2002 PDF served at `seprtade.pdf` omits later administrative
amendments; the [history][deferral-history] identifies them, all before 2019. The unchanged debt provisions
support exclusion in all six years. The Whitehorse [1999 bylaw][city-deferral], ss.2–4 and Appendix A
Form 2, likewise requires repayment and interest. Its s.7 grants refunds of penalties applied **before the
bylaw's 1999 adoption**; that is not a recurring 2019–2024 senior grant. Do not copy deferral caps or its
surviving-spouse ages into Home Owners Grant YAML. Neither deferral requires a new relief program id.

For 2024→2025, the [dated April 2024 release][release2024] independently states ordinary 50%/$450,
$100 minimum tax, senior 75%/$500 and age 65. These equal the 2025 schedule in the #22 note and the current
handler's eight parameters. The same Act/regulation histories cover both years; there is no claimant-rule,
formula, election or mid-year break. The default eligibility approximation also matches the 2026 implementation.
**No required historical parameter remains unsourced, and no program-shape question remains open.**
No secondary sources were used. The implementer still owns separate historical golden cases, targeted correctness
tests and the necessary ordinary-owner baseline corrections; this note authorizes no recapture of unrelated goldens.

Source/retrieval limits are explicit: direct Yukon downloads returned HTTP 403, so dated official documents/pages
were fetched through Internet Archive with the normal fetch-source command and real original-byte hashes.
Three current legislative-history records are clearly labelled manual web-reader paraphrases with no invented hash.
The archived 2013 PDF's form is an image; its supplement comes from a visual reading of the hashed PDF.
The 2022 program page retains a stale prior-year banner. A standalone 2022 deadline announcement was not found;
Act s.3 supplies the answer without estimation. The current 2023 Whitehorse tax-insert URL returned HTTP 404;
the archived territorial page and legislation supply the required evidence instead.

## Cached primary sources

Each link below names the cache file used above. Its header contains the original or archive URL,
retrieval date and hash/provenance; the annual `INDEX.md` records the same information.

- [Home Owners Grant Act, official PDF archived October 11, 2021][act]: PDF pp.2, 5–9 retained.
- [Act amendment history][history]: current official table, Home Owners Grant entry and RSY commencement paragraph.
- [2009 administrative amendment][amendment]: PDF pp.1, 3; assent December 17, 2009, s.6.
- [Home Owners Grant Regulation, archived March 31, 2014][regulation]: all six PDF pages; [image supplement][reg-form].
- [Regulation amendment history][reg-history]: Home Owners Grant entry; effective January 18, 2013.
- Program pages: [2019][page2019], [2020][page2020], [2021][page2021], [2022][page2022],
  [2023][page2023], [2024][page2024].
- [Application, Rev.12/2019, archived August 3, 2023][application]: both pages, especially p.1 q.5 and instructions.
- [April 15, 2024 government release][release2024]: second paragraph prints both schedules.
- [Seniors Property Tax Deferment Act, original RSY text][deferral] and [later amendment history][deferral-history].
- [Whitehorse Bylaw 99-44 and agreement][city-deferral]: five pages; adoption and repayment clauses.

[act]: ../2019/sources/310-yt-hog-act.txt
[history]: ../2019/sources/310-yt-hog-history.txt
[amendment]: ../2019/sources/310-yt-hog-2009-amendment.txt
[regulation]: ../2019/sources/310-yt-hog-regulation.txt
[reg-form]: ../2019/sources/310-yt-hog-regulation-form.txt
[reg-history]: ../2020/sources/310-yt-regulations-index.txt
[page2019]: ../2019/sources/310-yt-hog-program.txt
[page2020]: ../2020/sources/310-yt-hog-program.txt
[page2021]: ../2021/sources/310-yt-hog-program.txt
[page2022]: ../2022/sources/310-yt-hog-program.txt
[page2023]: ../2023/sources/310-yt-hog-program.txt
[page2024]: ../2024/sources/310-yt-hog-program.txt
[application]: ../2021/sources/310-yt-hog-application.txt
[release2024]: ../2024/sources/310-yt-hog-2024-release.txt
[deferral]: ../2023/sources/310-yt-deferral-act.txt
[deferral-history]: ../2023/sources/310-yt-deferral-history.txt
[city-deferral]: ../2019/sources/310-yt-whitehorse-deferral.txt
