# #310 research: NT seniors' property tax relief, 2019–2024

Research only, checked 2026-11-28. Class: Data. Collector dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Amounts are CAD. No data, engine, tests or golden files change in this pass.

## Finding for the implementer

The Yellowknife senior homeowner program existed throughout **2019–2024**, with the same four numeric inputs
as the 2025 schedule documented in [the territorial inventory](../22-property-tax-relief/territories.md).
Use the existing `nwt-yellowknife-senior-property-relief` id for all six years. No new formula, claimant
election, income test or senior eligibility change was identified within those years.

Legally, this is a municipal **tax exemption plus a territorial payment extinguishing further tax liability**.
City publications call the combined relief a rebate. It is annual tax relief, not an interest-bearing deferral
or an income-tax credit. Keep the two contributions in one program, as in 2025, to avoid duplicate relief.

This conclusion concerns the existing **Yellowknife reference-city calculation**, not a uniform NT award.
The Act also authorized general-taxation-area exemptions and other municipalities' programs throughout the
period. Their existence does not authorize Yellowknife's cap on an unidentified custom NT bill.

## Source register and locations

Reuse the existing #22 caches rather than making duplicate copies. PDF page numbers below count the cover.
Each cache header gives its official URL, retrieval date and original-file hash.

| ID | Official publication and cached source | Location used |
|---|---|---|
| A | [GNWT relief Act](../22-property-tax-relief/sources/territories-nt-act.txt), RSNWT 1988, c.50 (Supp.), consolidated through the amendment effective 2020-02-10 | PDF p.1 amendment dates; pp.4–5, s.1 definitions; pp.5–6, ss.2–5 eligibility, match and authority |
| B | [Yellowknife Tax Administration By-law 4207](../22-property-tax-relief/sources/territories-nt-bylaw4207.txt), adopted 2002-06-24, consolidated through 2023-07-24 | PDF p.3 / printed p.2, ss.8–11; PDF p.4 / printed p.3, ss.12–13; PDF p.6, s.15(J) |
| H | [2024 GNWT legislative-history table](../2024/sources/310-nt-legislative-history.txt) | PDF p.201 / printed p.291, heading for this Act; no post-2020 amendment through 2024 |
| W | [Certified Bill 25, SNWT 2019, c.32](../2020/sources/310-nt-workers-amendment.txt), assented 2019-08-21 | PDF p.13 / printed p.11, ss.36–37; consequential amendment and commencement |
| C21 | [Yellowknife Budget 2021](../2021/sources/310-nt-budget.txt) | PDF p.32 / printed p.25, Mayor & Council note (4); PDF p.33 / printed p.26, grants table, senior/disabled rebate row |
| C22 | [Yellowknife Budget 2022](../2022/sources/310-nt-budget.txt) | PDF p.33 / printed p.25, Mayor & Council note (4) |
| C23 | [Yellowknife Budget 2023](../2023/sources/310-nt-budget.txt) | PDF p.31 / printed p.25, Mayor & Council note (4) |
| C24 | [Yellowknife Budget 2024](../2024/sources/310-nt-budget.txt) | PDF p.33 / printed p.27, Mayor & Council note (4) |
| C25 | [Yellowknife 2025 property tax guide](../22-property-tax-relief/sources/territories-nt-guide-2025.txt) | PDF / printed p.5, section 4, Senior Citizens paragraph |
| F | [Yellowknife application form](../22-property-tax-relief/sources/territories-nt-form.txt), PDF modified 2021-07-16 | PDF p.1 renewal and documents; p.2 residence declaration and co-owner certification |
| P | [GNWT property tax relief poster](../22-property-tax-relief/sources/territories-nt-poster.txt), PDF modified 2023-01-26 | PDF p.1, age at December 31 and municipal/general-area application routes |

The new C21 and C24 extracts cover pages absent from the already cached fuel-research extracts of those same
budgets. Their original hashes match those existing caches. C21 also supplies retrospective evidence for
2019 and 2020; those years are not inferred merely from a present-day webpage.

## Every numeric parameter and its effective period

The effective period being established here is **January 1, 2019 through December 31, 2024**, inclusive.
Older amendment dates explain why these are enacted historical values rather than inflation estimates.

| Exact `params` key | Value in every researched year | Effective-date evidence | Source and quote or figure location |
|---|---|---|---|
| `seniorAge` | `65` | Already operative before 2019; municipal s.10 amendment dated 2003-02-10. No senior-age amendment in H during 2019–2024. | B s.10 / PDF p.3 gives age 65; A s.1 / PDF p.5 makes reaching that age at any time in the taxation period sufficient. P p.1 confirms December 31. |
| `municipalRate` | `0.5` | B identifies the operative s.8 amendment as By-law 4447, 2007-04-23; unchanged throughout the six years. | B s.8 / PDF p.3: “50% of the taxes to a maximum of $1,000” (also establishes the next parameter). |
| `municipalMaximum` | `1000` | Same s.8 amendment and effective period as `municipalRate`. | B s.8 / PDF p.3, dollar figure in the quoted exemption sentence. This is the municipal maximum, not the combined maximum. |
| `territorialMatch` | `1` | A s.3 predates 2019; H lists its last amendment in 2010 and no change through 2024. C21–C24 confirm actual equal cost sharing. | A s.3(1) / PDF p.6: “an amount equal to the amount of the exemption”; C24 note (4) confirms equal GNWT/city funding and a combined $2,000 maximum. |

The statute and bylaw publish all four inputs. `0.5` and `1` are exact representations of half and an equal
match, not derived estimates. The earliest enactment date of every statutory definition is not needed to
establish the researched period; no new 2019 commencement is being asserted.

## Year-by-year existence, amounts and rule-shape checks

In the table, **E+P** means the exemption and matching payment described above. Each row covers the entire
calendar property-tax year; this is not a July–June benefit or the following year's income-tax return.

| Bill year / effective dates | Form | Age | City rate | City cap | GNWT match | Evidence establishing operation and difference from 2025 |
|---|---|---:|---:|---:|---:|---|
| 2019-01-01–2019-12-31 | E+P | 65 | 50% | $1,000 | 100% of city exemption | A/B historical rules; C21 p.33 records $243,000 in 2019 actual senior/disabled rebates. Same senior calculation as 2025; the 2019 statute amendment was not yet in force. |
| 2020-01-01–2020-12-31 | E+P | 65 | 50% | $1,000 | 100% of city exemption | A/B and C21 pp.32–33, including the 2020 rebate budget/forecast. W/H identify a disability-definition amendment effective February 10, with no senior formula change. |
| 2021-01-01–2021-12-31 | E+P | 65 | 50% | $1,000 | 100% of city exemption | C21 p.32 explicitly describes equal GNWT cost sharing and a $2,000 combined maximum. Same shape as 2025. |
| 2022-01-01–2022-12-31 | E+P | 65 | 50% | $1,000 | 100% of city exemption | C22 p.33, note (4), confirms the same maximum and sharing. Same shape as 2025. |
| 2023-01-01–2023-12-31 | E+P | 65 | 50% | $1,000 | 100% of city exemption | C23 p.31, note (4), confirms continuity. The July 24 bylaw amendment concerns Makerspace YK under s.15(J), not senior relief. Same shape as 2025. |
| 2024-01-01–2024-12-31 | E+P | 65 | 50% | $1,000 | 100% of city exemption | C24 p.33, note (4), independently states equal sharing and the $2,000 total. H closes the statutory amendment history through this year. Same shape as 2025. |

**The mid-year 2020 amendment:** W s.36 changes only the workers' compensation branch of the statutory
disabled-person definition, adding impairment terminology to total/partial disability. H gives commencement
as **2020-02-10**. It does not amend age, dependency, residence, the municipal exemption or matching payment.
No split-year senior schedule or new senior program id is needed. A future disability-claimant implementation
must distinguish the wording before/after that date and reconcile B s.11's older local wording; the existing
senior handler does not decide disability eligibility itself. Its co-owner attestation must mean eligibility
under the law applicable to that year, not an automatic application of today's disability definition.

No year in this six-year interval lacks the Yellowknife program, so **none requires omitting the YAML**.

## Claimant rules and scope retained from 2025

These are stable conditions, not extra monetary parameters:

- A ss.1–2 and B ss.8, 12–13 require an eligible owner-occupied home and qualifying co-owners. Preserve the
  existing `nwtOwnership` eligible/ineligible/unknown handling; a spouse is not automatically a dependant.
- A s.1 excludes arrears, local improvements and interest from eligible tax. B s.13 permits one residence
  election when a person maintains several homes. That election already existed before 2019; it is not a
  historical rule-shape difference or another independently claimable award.
- Neither A nor B states a general senior income ceiling or income reduction formula. F requests prior-year
  notices of assessment for co-owners who do not independently qualify, supporting dependency verification.
- B s.8 requires an application. F distinguishes initial applications from renewals needed for co-owners who
  are not all seniors/disabled; C25 rejects retroactive applications. A computed historical entitlement is
  not a statement that a resident can apply now for an old bill. No earlier form-specific renewal procedure
  is assumed for 2019–2020: these administrative details are not read by the handler.

The shared evaluator's gross/net-bill reconciliation and municipal reference-city gate remain applicable.
Use the default Yellowknife bill only; a custom province bill supplies no municipality. A program-wide match
is not another grant to subtract independently. These are the existing engine conventions documented in
[the shared implementation note](../22-property-tax-relief.md#slice-1-222-shared-engine-shape-built).

## Ready-to-paste YAML: identical block for each of 2019, 2020, 2021, 2022, 2023 and 2024

This preserves the `program` / `name` / `scope` / `params` structure used by the 2025 research and 2026 data.
Append to an existing `propertyRelief` list if one exists; do not create two keys or replace another program.

```yaml
propertyRelief:
  - program: nwt-yellowknife-senior-property-relief
    name: Yellowknife seniors' property tax relief
    scope: municipal
    # Eligibility estimate only: assume an eligible principal residence and sole senior ownership.
    # The household co-ownership control overrides the ownership assumption; all four parameters are published.
    estimated: true
    params: {seniorAge: 65, municipalRate: 0.5, municipalMaximum: 1000, territorialMatch: 1}
```

The retained `estimated: true` marks the model's **unverified household residence/ownership assumption**,
as explained in #22's implementation note; it does not mark a rate, age, cap or historical carry-forward
estimate. Its derivation is the model's default sole senior owner living in the home when claimant facts
are absent. There are **no estimated historical numeric parameters** and no secondary-source values.

Add these official entries to each destination year's existing `sources` list, together with that year's
city budget where available (C21 supplies the retrospective 2019/2020 record):

```yaml
  - label: "Yellowknife By-law 4207, ss.8–13 (senior exemption and claimant rules)"
    url: "https://www.yellowknife.ca/sites/default/files/bylaws/6d2daf6e-ba0b-46ea-9077-ca152d7c1b47.pdf"
  - label: "NWT property tax relief Act, ss.1–3 (age, eligible tax, co-owners and equal match)"
    url: "https://gnwt.ca/sites/default/files/legacy_justice/files/legislation/senior-citizens-and-disabled-persons-property-tax-relief/senior-citizens-and-disabled-persons-property-tax-relief.a.pdf"
  - label: "GNWT 2024 legislative-history table, printed p.291 (historical applicability)"
    url: "https://gnwt.ca/sites/default/files/legacy_justice/files/annual-statutes/2024/tables_english.pdf"
```

## 2024 → 2025 continuity and independent arithmetic

C24's dated 2024 budget gives a combined maximum of $2,000 with equal city/GNWT sharing. C25's dated 2025
guide, section 4, again gives $2,000 annually to qualifying age-65 owner-residents. B supplies the unchanged
half-bill municipal formula and $1,000 cap behind those totals. This independently supports the 2025 schedule
in #22; it is not an assumption that the later amount also applied in 2024. At this checkout, #232's NT 2025
YAML has not yet landed, so compare its eventual block against these four inputs before implementation.

For eligible current-year tax `T`, independently apply:

```text
city exemption = min(0.5 × T, 1000)
GNWT payment  = city exemption
total relief  = min(T, 2 × city exemption)
```

Thus $1,200 / $2,000 / $3,000 bills yield $1,200 / $2,000 / $2,000 of combined relief, leaving
$0 / $0 / $1,000. An age-64 owner has no senior award; reaching 65 in the year satisfies the age condition.
These are independent calculations from A/B, not engine snapshots or replacement golden expectations.
Implementation should separately cover age, bill-cap and co-owner boundaries, municipal gating and net bills.

## Limits and remaining questions

- A s.4 establishes a general-taxation-area exemption route throughout 2019–2024. Other municipal routes
  also existed under A s.2; P names the six municipal taxation communities. None is represented by the
  2025 Yellowknife handler. This note does not supply their historical award schedules or assert absence.
  Extending coverage requires separately sourced locality/award data and a distinct program id for the
  general-area formula; changing only Yellowknife's parameters cannot select those different jurisdictions.
- A s.4 permits all or part of general-area tax to be exempted; that authority alone does not establish the
  percentage actually awarded each year. The historical general-area percentage remains unsourced here
  and must not become an estimated full-exemption default.
- No separate senior property-tax deferral or age-specific renter property-tax credit was identified in the
  checked Act, bylaw, poster, city budgets and #22 inventory. This is a bounded finding, not proof that no
  other NT housing assistance existed. No zero-valued placeholder program is proposed.
- Standalone dated 2019/2020 city program guides were not recovered. The old 2020 budget PDF URL now returns
  HTTP 404; it was not used for a parameter. The operative law plus C21's retrospective actuals/budget record
  establish continuity. The old Justice Bill 25 URL returned HTTP 504; the migrated lowercase GNWT URL in W
  was successfully cached instead. No cached source here is a reconstructed search snippet.
- The Justice legislation directory lists the relief Act without subordinate regulations. Section 5 is
  regulation-making authority, not itself an award regulation. No separate award regulation was identified;
  the Yellowknife rate/cap come from B and the territorial match from A.

There is no unresolved numeric or senior rule-shape question blocking the scoped Yellowknife back-fill.
Broader historical NT coverage and disability claimant rules remain outside the 2025 implementation's scope.
