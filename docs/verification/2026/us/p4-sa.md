# P4-SA: South Atlantic 2026 data

Issue [#417](https://github.com/yuorme/tax-visualizer/issues/417); draft review PR
[#445](https://github.com/yuorme/tax-visualizer/pull/445). **Refs #417**, for integration by #414.
Dispatched role: data-collector; class: Data; model: Codex `gpt-6.1-sol`; effort: `xhigh`.
Reviewer assignment: Codex Astra, `high`; independent review remains with the orchestrator.
Base: `b5f5c67`, including P3 #439 and P3a #441. Tax year **2026 only**.

## Coverage and integration

The nine files in `data/us/2026/south-atlantic/` cover DE, FL, GA, MD, NC, SC, VA, WV and DC.
They contain resident wage bases, schedules and credits, employee payroll defaults, housing credits,
local defaults, sales components, IRS spending, ACS housing and dated gasoline/driving defaults.
These are data specifications for P6/P7; no engine or UI is activated here. Every numeric contract leaf
has units and evidence. Unknown eligibility and conservative zeros are marked estimated.

Source records are staged in `tests/us/p4-sa/sources.json` for #414 to merge into the shared registry.
The production loader uses the real regional YAML and those records. Its required federal file is copied
into a temporary directory from P3's **synthetic schema fixture**, solely for regional validation. It is
not a federal tax estimate. Shared KFF premiums, Section 125 treatment, federal FICA/gas, retirement limits,
Canadian fuel efficiency and federal deduction rules stay with #414. State programs consume the resolved
federal outputs without duplicating national constants. Contract, scripts, Canadian data, shared registry
and existing goldens are unchanged.

## Enacted rules and reference anchors

| State | Published top wage rate | Principal inputs |
| --- | ---: | --- |
| DE | 6.60% | Graduated schedule; $3,250/$6,500 deductions; $110 personal credit plus $110 at age 60+. |
| FL | 0.00% | DOR explicitly states no personal income tax; employer UI excluded. |
| GA | 4.99% | HB 463; $15,000/$30,000 standard; $5,000 dependent; $250 under-six credit; age 62+ wage exclusion. |
| MD | 6.50% | Upper brackets, filing-status thresholds, exemption phaseout and itemized phaseout. |
| NC | 3.99% | Published 2026 rate; separate child deduction and supported state itemization. |
| SC | 5.21% | New 1.99%/$30,000/5.21% schedule, AGI-based SCIAD; nonrefundable EITC cap $200. |
| VA | 5.75% | $8,750/$17,500 standard; 10% medical floor; property-tax and Pease adjustments; 20% EITC. |
| WV | 4.58% | Five brackets; MFS halves thresholds; $2,000 exemptions; low-income exclusion; HEPTC-1. |
| DC | 10.75% | New OTR deduction notice supersedes earlier D-40ES; child EITC is 85%. |

The source manifest gives exact primary URLs and cached extracts for every row. In particular,
[DC's current OTR notice](https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes) sets 2026 standard
deductions of $15,000 single/separate, $22,500 HOH and $30,000 joint; do not reuse earlier federal-linked figures.

`references.json` preserves four Delaware DOR worked examples; Maryland's $990 bill/$16,000 income/$570
homeowner-credit example; SC's $112 two-earner credit example; Virginia's $220 spouse adjustment; and DC's
published 71/365 rounding example.
The last is a publisher reference, not an extension of launch coverage to part-year residents. Other states
have independently calculated schedule cases; no publisher-worked wage return was located for each of them.
Those calculations are not labelled publisher examples.

Four independently worked DC D-40/Schedule H cases cover a $55,000 single AGI with $2,202 table tax;
a $140,000 joint AGI with $7,750 schedule tax; a supplied $2,000 federal EITC producing a $1,700 DC refund;
and eligible $18,000 rent/$20,000 AGI producing the $1,475 housing-credit cap. The isolated EITC case does
not assert that the supplied federal credit is the amount implied by that AGI.
The entire 2,001-entry 2025 D-40 table is carried forward, including $3,501 at $60,000–$60,049 and the
$6,901 singleton at $100,000. Actual entries do not all equal a rounded midpoint formula. The extraction
drops the dash in `5,050 5,099 203`; its three published numbers are preserved as one row.

Schedule S **Calculation J** is also collected: spouses filing separately on the same DC return allocate
their combined deduction, then compute a separate taxable income and table/schedule tax per spouse.
Two $70,000 earners allocating $15,000 each have $55,000 taxable each: $3,177 + $3,177 = **$6,354**,
versus $7,750 joint, saving $1,396. The federal return remains joint. The rule definition and parameters
are data only; **P6a owns implementing and comparing this election**. Its program is explicitly not yet modelled.
Schedule H selects the applicable 3%/4%/5% band rate and multiplies **whole income**; it is not a marginal sum.
A separate $8,000 rent/$30,000 income case gives $400, alongside the reviewer's capped $1,475 case.

Maryland's 2,001 resident state table rows below $100,000 are carried from 2025 because rates in that range
are unchanged. At $68,400 taxable, state tax is **$3,198**, rather than the $3,196.50 continuous calculation.
The source prints `35,950 21,000 1,656`; only that impossible upper bound is repaired to $36,000 using the
contiguous $50 rows. This repair is disclosed in estimated evidence. SC's 1,070 published 2026 table rows give
**$600 at $30,000**; its continuous schedule gives $597 and is tested separately, not substituted for the table.
WV's 1,703 variable-width bins use 2025 boundaries and enacted 2026 rates at the midpoint, rounded half-up;
all 2026 tax cells are **projected**, pending the final table. MFS always uses WV Schedule II.

Delaware's table applies strictly **below $60,000**. At exactly $60,000, $2,943.50 schedule tax rounds to
**$2,944**. Virginia permits its rate method at every income; the unsupported $3 table bins are removed.
Its draft 2026 Schedule A supplies the 10% medical floor, uncapped actual property taxes and the overall
limitation: 3% of excess AGI, capped at 80% of unprotected deductions. Federal-filing-status thresholds are
$340,750 single, $374,800 HOH, $408,900 joint and $204,450 MFS. Remove income SALT proportionately after
the limitation, as worksheet Parts A/B prescribe. At $100,000 AGI and $20,000 medical expenses, the VA deduction
is $10,000; using the federal $12,500 deduction understates VA tax by **$143.75**. These draft inputs are estimated.

WV HEPTC-1 does **not** require senior Homestead Exemption enrollment. For an eligible ordinary owner,
$1,800 property tax less 4% of $25,000 household income gives an **$800 refundable credit**. The $1,000 cap,
300%-of-poverty eligibility and exclusions are retained. The default assumes timely paid Class 2 taxes,
eligible co-owners, no AMT and no disabled-veteran claim. The separate earned-income exclusion is the minimum
of earned income, federal AGI and $10,000 ($5,000 MFS), only when AGI is at or below that same threshold.

## Reproducible defaults

Thirty pinned packets in `tests/us/p4-sa/inputs/derive/` feed unchanged P3a scripts: housing, driving and
IRS spending for nine states, plus local income for DE/MD/WV. Biome formats the checked-in `derived/` JSON.
Tests compare complete parsed outputs and require fresh CLI outputs to be byte-identical under UTC and
Pacific/Honolulu. Source pins validate cached bytes by SHA-256. The 21 distinct pinned sources were also
checked against their committed Git blobs. Census line endings/EOF and EIA extract trailing whitespace were
normalized without changing values; the Census pins were refreshed after normalization.

ACS 2025 one-year state cells use B25077 median value, B25090 aggregate owner taxes, B25082 aggregate owner
value and B25064 gross rent. Effective owner rate is aggregate taxes divided by aggregate owner value,
never a median ratio. All are estimated 2026 survey proxies without inflation. Official table-based summary
files replace the now-keyed Census API; selected rows preserve original URLs/hashes. The combined housing
extract retains the four component extracts. FHWA 2024 VM-2 road-class miles times matched VM-4 passenger-car
and light-truck shares give light-duty miles; DL-201 provides drivers. Match six rural/urban classes before
division. All are estimated 2026 proxies, retaining numerator and denominator.

IRS 2025 cells and their positive source-edition heading rates are carried forward together. Each table
has 114 cells: 19 income bands × 6 family sizes. Bounds are inclusive; null is open-ended. Delaware uses
the scripted population-weighted **spending**, not tax-dollar, average of all 46 positive-rate IRS donors.
Census Vintage 2025 populations include the whole donor denominator.

Tax Foundation's January 2026 combined defaults are DE 0%, FL 6.98%, GA 7.49%, MD 6%, NC 7%, SC 7.49%,
VA 5.77%, WV 6.59%, DC 6%. Local weighted components are estimated. Virginia's mandatory 1% local levy
is inside the publisher's 5.3% state component. These are the plan's published January defaults; later
changes such as Mecklenburg's July increase do not silently replace that combined default.

## Local benchmark

The benchmark is single, $75,000 gross, no dependents or salary reductions, residence and work in the same
area. Census Vintage 2025 county/place counts allocate mutually exclusive areas and reconcile to each state.
The scripts' generic phrase "verified untaxed" on remainder areas must be read with the pinned
`p4-sa-local-assumptions` source: **these remainders are assumed zero, not verified ordinance inventories**.
This limitation is explicit here and in that source, without modifying the scripts.

| State | Basic effective percent of gross | Derivation |
| --- | ---: | --- |
| DE | 0.0866926049481486 | Wilmington's city-published 1.25% rate, weighted; remainder assumed zero. |
| MD | 2.8291422791256946 | Resident local tax on $68,400 taxable, divided by $75,000 and weighted. |
| WV | 0.025696629438890027 | Seven cities' weekly fees × 52 weeks, weighted; remainder assumed zero. |

Wilmington City Council's 2026 budget presentation page 12 directly publishes gross resident earned income
and the 1.25% rate. The PDF is scanned: its cached extract includes Apple Vision OCR, visually checked against
the rendered original, preserving the original response hash. This replaces the state statutory-ceiling proxy.
Anne Arundel's carried resident table gives **$1,892** at $68,400 single taxable income, replacing $1,890.96
continuous marginal arithmetic. Frederick's entire-base rate remains **$2,024.64**. Baltimore City belongs
only to the city component. The DE/MD packets were rerun through the unchanged local-income CLI.
No benchmark EITC/poverty credit applies at $75,000.

WV fees are Charleston $3, Huntington $5, Morgantown $3, Parkersburg $2.50, Madison $3 and Wheeling $2 weekly.
Madison's old $1.25 ended in 2019; the ordinance's 2020-onward $3 applies. Weirton is $2 through May 16,
$5 from May 17: `52 × rate × inclusive days / 365`, with 136/229 days. This estimates uniform weeks,
not a particular employer's payroll calendar. Huntington, Weirton and Wheeling retain all county parts.
Other states' local zero defaults are estimated because complete official ordinance inventories were not
located. DC county/city fields are inapplicable. OH/PA local income is untouched.

## Other estimates and unresolved facts

- **Delaware payroll:** the orchestrator resolved the blocker on #427/P7. Assume 25+ employees, full state-plan
  coverage, maximum employee share, no private plans. Published parental/medical/family totals
  0.32%/0.40%/0.08% × 50% give estimated employee 0.16%/0.20%/0.04%, total 0.40%. Statutory OASDI wages
  are capped at $184,500 per worker, corroborated by the official Maryland FAMLI FAQ. Maximum charge $738;
  at $75,000 covered wages, $300. No employer contribution is charged to the household.
- **MD indexing:** official C-CPI September–August means 177.2058333333/173.0158333333 give factor
  1.0242174367. Floor each increase separately to $50: $3,350 becomes $3,400; $6,700 becomes $6,850.
  Do not double the single amount to $6,800. MW507 confirms single; joint/HOH remains derived.
- **SC deductions:** final 2026 instructions publish both the $5,040 dependent deduction and the additional
  $5,040 under-six deduction. Both now use published evidence and are **not estimates**.
- **DC childless EITC:** index 2025 $23,288 using the official metro CPI in the two July-ending twelve-month
  windows, giving estimated $23,839. Maximum references shared federal 2026 childless EITC; statutory
  phase-in/phaseout remain 7.65%/8.48%. Await the final worksheet. The whole D-40 table is also carried forward.
- **Prior forms:** structural deductions, exemptions and credits sourced to 2025 are flagged carry-forward.
  GA's low-income per-person amounts use the readable 2024 table, corroborated by 2025 eligibility text.
  Nonindexed statutory values are unchanged, without an invented inflation adjustment.
- **Missing household facts:** qualifying care payments default to zero; special disability/veteran/asset
  eligibility defaults conservatively false. MD owner/renter schedules preserve known caps and rules, but
  unknown asset/subsidy tests prevent an automatic credit. Relief already reflected in ACS/net property bills
  is not subtracted twice. DC Schedule H assumes an unsubsidized private tenant, zero rental supplements
  and gross rent as a qualifying-rent proxy. These assumptions can miss actual eligible benefits.
- **Other employee programs:** FL/GA/NC/SC/WV SDI/PFML/UI/transit zeros are estimated inventories, not universal
  verified-zero findings. Employer UI and voluntary/private premiums are excluded. MD contributions start
  Jan. 2027, VA paid leave starts Apr. 2028; DC PFL is legally employer-only, so their 2026 zeros are supported.
- **DC CTC:** permanent Law 26-55 §§7062–63 repealed §47-1806.17 effective Oct. 1, 2024. Temporary Law 26-89
  attempted a $1,000 under-18 credit, but §6(b) expires it after 225 days; Public Law 119-78 disapproved that
  temporary measure. Estimated zero for the full-year return now cites these controlling steps. Retained
  temporary parameters are explicitly superseded and inactive. Recheck the final 2026 D-40.

## Gasoline dates and sales-tax separation

Units are USD per US gallon; federal fuel tax is excluded. EIA's January/July 2026 workbook provides
excise/fee components; later official notices control changes. Additions and forecasts are estimated with
derivations. Fuel-specific wholesale or replacement sales levies remain; ordinary general sales tax is excluded.

| State | Cents per gallon, inclusive periods |
| --- | --- |
| DE | 23.000 all year. |
| FL | 40.096 all year; EIA minimum local levy; additional county options omitted. |
| GA | 34.050 baseline; 0.750 during suspensions; dates below. |
| MD | 46.210 Jan.–Jun.; 46.810 Jul.–Dec. |
| NC | 41.250 Jan. 1–Oct. 9; 0.250 Oct. 10–Nov. 30; 41.250 Dec. 1–31. |
| SC | 28.750 all year. |
| VA | 41.600 Jan.–Jun.; 42.400 Jul.–Dec. |
| WV | 35.700 all year. |
| DC | 35.700 Jan.–Sep.; 35.900 Oct.–Dec. |

GA's five periods are Jan. 1–Mar. 19 baseline, Mar. 20–Jun. 2 suspension, Jun. 3–Sep. 28 baseline,
Sep. 29–Dec. 30 suspension, Dec. 31 baseline. The May 19 bulletin explicitly ends the spring suspension
June 2 at 11:59 p.m. Dec. 31 projects the current expiry, which could be extended later. GUST remains 0.75 cents;
general prepaid local sales tax is excluded. NC Session Law 2026-62 retains the 0.25-cent inspection tax.
MD SUTE, FL's fuel-specific sales levy, VA's wholesale levy and WV's variable component are specific fuel taxes.
DC's new notice sets 12.4 cents from October but describes the former surcharge as 10.3 cents, conflicting
with EIA's 12.2-cent January/July figure. Use EIA Jan.–Sep. and the new 12.4 thereafter; disclose the conflict.

## Deferred personal-credit inventory: decision #425

Every jurisdiction now retains official dependent-care rules and personal narrow-population benefits as
open program entries with `modelled-at-launch: false`, a reason, sources and quantitative parameters.
These entries do not assert eligibility from ordinary wages, or turn a published credit into a zero benefit.
FL has no personal income-tax care credit; NC's care credit is repealed. Those verified zeros are distinguished
from missing expense inputs elsewhere. VA's benefit is a base deduction, not a care credit.

| Jurisdiction | Deferred entries | Personal programs retained beyond ordinary launch credits |
| --- | ---: | --- |
| DE | 5 | Care; volunteer service; organ donation; conservation; historic home/curator. |
| FL | 7 | No income-tax care program; homestead, blind/widow/disability, veteran, responder, senior, deployment. |
| GA | 18 | Care/caregiving; foster adoption; disabled home; Guard; rural clinicians; teachers; disasters; preceptors. |
| MD | 16 | Care/subtraction; teachers; oyster floats; LTC; easements/donations; preceptors; accessibility; seniors. |
| NC | 5 | Repealed care credit; historic home; elderly/disabled, veteran and circuit-breaker property programs. |
| SC | 14 | Care/nursing; college/teacher/exceptional-needs costs; energy/retrofit/insurance; donations; historic; premarital. |
| VA | 9 | Care/foster deductions; accessible/historic homes; conservation/buffers; scholarships; firearm safety; NAP. |
| WV | 5 | Care; nonfamily adoption; vehicle tax; disabled-veteran and senior property credits. |
| DC | 5 | Care/Keeping Care Affordable; charging equipment; noncustodial EITC; superseded CTC audit. |

GA also retains QEE/PEACH, rural-hospital, law-enforcement and foster-support donations, conservation and
historic-home rules. The two official Georgia extracts cover full selected household-credit regulations and
2026 PDF donation rules. Navigation-only responses were discarded. Current DOR guidance controls shortened
2025-onward carryforwards where the older regulation text still says five years. QEE's rule delegates the
single/joint ceilings to §48-7-29.16. DOR's January 22, 2026 QEE cap-status report, page 3, directly publishes
the $2,500 individual/$5,000 joint limits. Both are published 2026 figures, with no estimate flag.
All routes also require actual Commissioner preapproval.

MD's unpublished 2026 indexed care ceilings use the statutory 2018 bases under §10-716(f), without compounding
rounded 2025 limits. BLS series SUUR0000SA0 at the September 11, 2025 release, preserved through ALFRED,
averages **140.9919166667** for September 2017–August 2018 and **177.11375** for September 2024–August 2025.
Their ratio is **1.256197902598435**. For each statutory base B, apply B + floor(B × (ratio − 1) / 50) × 50:
$92,000 → **$115,550**, $143,000 → **$179,600**, $50,000 → **$62,800**, $75,000 → **$94,200**.
These remain estimates pending Comptroller figures; the release vintage matters because C-CPI is revised.
Fixed 32% initial credit, $30,000/$50,000 phaseout starts,
$2,000/$3,000 steps and 1% reduction of the tentative credit are statutory, not newly indexed guesses.
The disabled-child MD entry is an alternative eligibility route for the existing child credit, never a second credit.
It requires appropriate assessment of an impairment listed in Education Article §8-401(a)(2) and a resulting
need for special education and related services. Total/permanent disability is not an additional requirement.
The deferral explanation concerns missing disability assessment facts, not donations.
NC's circuit breaker is a deferral with a lien, not an income-tax refund. Bill-level property relief in FL/NC
and other states must not be subtracted a second time from ACS net tax bills. Corporate/employer incentives,
business-profit credits and cross-border tax coordination remain outside the resident wage-household collection.

## Final fix round: Astra verdict on 46b5b18

- Both Georgia foster-adoption periods retain an inclusive final accrual year at age 18. Ages 18/19 produce
  $2,000/$0 of new credit for a 2019 adoption and a 2021 adoption in 2026. Both programs remain inactive.
  DOR confirms unused pre-2021 credit carries forward until used; the 2021-onward credit has no carryforward.
- DC Calculation J is marked `modelled-at-launch: true`; P6a must compare it with joint filing under #423.
  The existing $6,354/$7,750 example and $1,396 saving remain unchanged.
- Florida's January 2026 senior-homestead publication supplies the $38,686 household-income ceiling,
  25-year permanent-residence minimum and initial just value strictly below $250,000 for the full-value route.
  Both local-option routes still require age 65 and local adoption; ACS bill relief is not counted twice.
- DC's childcare age test is September 30. Services after August 31 are excluded only for an otherwise
  eligible child who meets the statutory pre-K enrollment age requirement, not for every eligible child.
- SC nursing care retains 20% of physician-certified nursing-facility-level expenses, capped at $300,
  including eligible in-home/community care, with no carryforward. TC-68 retains approved cash contributions,
  the 50% tax-liability ceiling, $3.5 million statewide cap and five-year carryforward. Both remain inactive.
- Tests now assert both SC $5,040 deductions, all four independently indexed MD limits, both adoption age
  boundaries, launch flags, deferred eligibility facts and GA's published 2026 donation-ceiling evidence.

The deferred inventory now contains 84 programs: two SC additions and removal of Calculation J from deferral.
Eight new source records have cached extracts; the regional registry contains 154 records.

Final-round validation: `npm ci` and `npm run check` passed, including lint, typecheck, **12,852 tests**,
build, inventory and browser smoke (**38 pages, 321 states, 28 contrast scans, four full axe scans**, 314.5s).
The first run passed through inventory but Chromium startup was blocked by the macOS sandbox; the complete
rerun with browser permissions exited zero. All 20 regional tests pass, all 154 source extracts exist, and
Maryland's base and schedules compare identically to the previous head. `git diff --check` passes.
The repeated 2026 year-diff reports the same Canadian-only baseline described below; no Canadian data changed.

## Validation and handoff

At the preceding fix round (46b5b18), the production loader accepted all nine columns. Seventeen tests covered
every reviewer example,
published top rates/verified zero, tables and rounding, credits and age boundaries, itemization, the approved
payroll assumption, dated fuel floors and all thirty derivations. The three zero-rate mutations are rejected.
DC's whole-income Schedule H contribution is also checked away from the cap. Existing goldens are untouched.
`npm ci` installed exact pins with zero vulnerabilities. Full `npm run check` passed: lint, typecheck,
**12,849 tests**, build, inventory and browser smoke. The first fix-round smoke attempt timed out reloading
a final accessibility page; the complete check rerun exited zero on the final data. Smoke took **327.7 seconds**:
38 pages, 321 states, 28 contrast scans and four full axe scans. The final regional rerun also passed.
All 146 source records have cached extracts. All 21 distinct pins match staged Git blobs, retained by the commit.
The ownership audit covers all 71 changed files; `git diff --cached --check` is clean.

`npm run year-diff -- 2026` completed. Its Canadian baseline reports 387 changed values (29 over 15%),
21 suspiciously unchanged, 27 added, 17 removed, four replaced and 788 unchanged opted out. Every flag is
pre-existing: the tool reads `data/years/`, and that directory has no diff against the base. There is no
US year-diff route or 2025 US collection. Its warning/changed-value output is folded into the PR body;
the unrelated 788 opted-out unchanged values are omitted. No baseline was altered to clear these flags.

Jurisdiction checkpoints were committed and pushed individually: DE `775bf41` (plus source-pin correction
`5647903`), FL `5058387`, GA `6ab4c67`, MD `f6a21b4`, NC `4336a43`, SC `ca6a6ef`, VA `7426ba2`,
WV `ad06d9f`, DC `5a262fc`. The PR was confirmed OPEN before each push.

No whole core rule needs a contract change. P6/P7 must implement these open program IDs, including SC's
AGI/SCIAD base, DC's separate deduction/table shape and the approved DE employer assumption. Loader acceptance
does not establish that those later engines have been implemented or independently reviewed.
