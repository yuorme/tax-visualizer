# P4-W: 2026 West inputs

Issue [#419](https://github.com/yuorme/tax-visualizer/issues/419), tax year **2026 only**.
Data-collector dispatch: Codex `gpt-6.1-sol`, effort `xhigh`; reviewer: Codex Astra, `high`.
Draft review branch: `feat/419-us-data-west`, PR [#442](https://github.com/yuorme/tax-visualizer/pull/442).
The federal collector integrates these files; this draft does not close #419.

## Scope and integration

California is collected first for the pilot. The other twelve West jurisdictions follow in separate commits.
Only `data/us/2026/west/`, `tests/us/p4-w/`, this note and `sources/p4-w-*` are changed.
Source IDs and final/draft metadata are in `tests/us/p4-w/sources.yaml`; merge those records into the shared
production `sources.yaml` during integration. National health, retirement, efficiency, conversion and federal
gasoline parameters remain references to the federal collection, not duplicated state values.

`tests/us/p4-w/inputs/` retains normalized publisher packets with SHA-256 pins. Run each through the corresponding
unchanged `scripts/us/derive/` CLI. The tests repeat those CLIs and compare the output to the production columns.
The loader test assembles a temporary year with the production West files, their source registry and an
explicitly synthetic P3 federal fixture. That validates the West contracts without claiming federal coverage.
No shared production registry, federal data, contract, engine, derivation script or existing golden is edited.

## Assumptions authorized by the orchestrator

The decision on [#425](https://github.com/yuorme/tax-visualizer/issues/425#issuecomment-7350352010)
resolves the initial collection stop without extending the contract. Unsupported individual eligibility facts
use the common case, with estimated program evidence and an explicit explanation. Isolated missing values use
the closest conservative estimate. Collection stops only for an unrepresentable whole core rule.

For California, renters occupy ordinary property subject to property tax, claim no homeowner exemption and pay
no possessory-interest tax. FYTC is unused: ordinary workers are assumed not to have qualifying California
foster-care history. Its indexed parameters are retained with `model-enabled: false`. Adoption, joint-custody,
dependent-parent, prior-year carryovers and child/dependent care credits are unused; the required special facts
or paid care expenses are not entered. Their parameters are now retained in disabled program entries under the
later [#425 inventory decision](https://github.com/yuorme/tax-visualizer/issues/425#issuecomment-7351952312).
Eligible ordinary mortgage interest is assumed to concern acquisition debt.
Adults are assumed self-supporting for the dependent-student AMT exception. These are model limits, not statutory
eligibility determinations. The eventual credit tooltip must disclose them, as required by #425.

## Shared defaults and source normalization

- IRS **2025** optional state tax cells and their same-edition heading rates are carried together, estimated.
  Each state table has 19 income bands by six family-size bands. Exclusive income endpoints become inclusive
  whole-dollar upper bounds; “over 5” becomes family size six through open. Spending is tax cell / heading rate,
  never cell / current combined sales rate. Alaska uses the separate BLS method.
- Tax Foundation January 1 **2026** state/local/combined components retain publisher rounding. Weighted local
  and combined defaults are estimates even when published; statutory state components have state evidence.
- ACS **2025 one-year** B25077 initializes owner value and B25064 monthly gross rent. The owner rate is total
  B25090_E001 / B25082_E001 for identical owner universes. All are estimated 2026 proxies, without inflation.
  The API requires a key, so use public table-based summary files. Selected West rows retain all original
  estimate/margin columns and source-response hashes; each housing packet pins all four tables together.
- FHWA **2024** VM-2 million-mile classes are grouped into rural/urban interstate, other arterials and other
  roads. Apply each matching VM-4 passenger-car plus light-truck percentage and divide their summed miles by
  DL-201 drivers, without rounding. These are estimated resident proxies including visitor travel.
- Local-income packets retain Census Vintage **2025** county counts and reconcile them to the state total.
  Untaxed populations are present with empty levy arrays and evidence. Derived zero rates remain estimates.
- EIA's revised January/July **2026** workbook is cached as coordinates, values and footnotes using XLSX ZIP/XML
  extraction; the text fetcher cannot decode XLSX. State publications resolve effective dates and conflicts.
  General sales taxes and sales prepayments are excluded. Non-sales upstream fuel fees are assumed passed through.

The unmodified `fetch-source` CLI runs in a temporary mirror so its automatic `INDEX.md` update does not touch
the unowned shared index. Only prefixed extracts are copied here. Large ACS/population and FTB publications use
the exported, unmodified extractor plus an explicitly described selection; every original response is hashed.

## California pilot

Final 2026 FTB publications supply all three nine-bracket schedules, **1,001** inclusive tax-table rows through
$100,000, standard deductions ($5,900 single; $11,800 joint/HOH), personal credits ($158/$316), dependent credit
($491), and renter AGI ceilings ($55,830/$111,660). Behavioral Health Services Tax adds 1% above $1 million.
The published maximum ordinary income rate is **13.3%**, including that surcharge.

FTB's October notice says remaining indexed amounts arrive in late December; its newer 2026 volunteer manual
publishes the credit amounts below. Project only the still-unpublished applicable 2025 dollar amounts
using its official **3.4% CCPI** factor: nearest whole dollar of amount × 1.034. These are projections, not final
2026 enacted amounts. Single exemption/itemization phaseout starts at round(252,203 × 1.034) = **260,778**;
joint at round(504,411 × 1.034) = **521,561**. AMT exemptions and phaseout starts are projected likewise.
The 2026 manual, pp. 36–37, publishes CalEITC's inclusive $34,050 income ceiling, $4,978 investment limit and
maxima **$313/$2,088/$3,447/$3,878** for zero/one/two/three-plus children. Those parameters have published,
unestimated evidence. The complete 658-row table remains estimated pending final 2026 Form 3514: scale each
2025 upper income endpoint by 34,050/32,900, nearest whole dollar, with each next lower endpoint the previous
upper plus one. Scale each credit column by its published 2026 maximum divided by the actual 2025 table
maximum ($302/$2,016/$3,339/$3,756), nearest whole dollar. Use the same income ratio for the second-lookup
thresholds ($4,824/$7,243/$10,166). The resulting table ends at $34,050 and attains every published maximum.
Zero wages receive zero CalEITC. The prior uniform 3.4% credit/table projection is superseded.

YCTC/FYTC's $1,229 maximum, $28,357 phaseout start and first zero **$34,051**, and YCTC's $36,852 wage/loss
cap, are published rather than projected. The manual does not publish an intermediate phaseout rate.
Estimate its per-$100 reduction from the published endpoints, truncating to cents:
floor(1,229 × 100 / (34,050 − 28,357) × 100) / 100 = **$21.58**, or **$43.16** for two FYTC adults.
The same derivation reproduces the 2025 form's $21.71 from its $1,189/$27,425/$32,900 endpoints.
The explicit published first-zero boundary controls eligibility. This slope remains estimated pending the
final 2026 form; retaining the 2025 $21.71 would incorrectly reach zero at $34,018.
Form 3514 lines 26–28 truncate the quotient and reduction separately to two decimals, then round the credit
to whole dollars (positive amounts below $1 become $1). At earnings $28,358 the reduction is $0.21
and the credit remains $1,229. At $34,050 the intermediate reduction is $1,228.54, so the credit is $1;
at $34,051 it is zero. FYTC uses the same endpoints and AGI phaseout, with $43.16 when both adults qualify.
Nonindexed rule shapes are carried explicitly from 2025 with estimated evidence.

Section 125 qualifying health reduces ordinary state income and SDI wages; traditional 401(k) reduces income
but remains in SDI wages. EDD publishes **1.3% SDI**, without a wage ceiling; PFL is already included.
UI and ETT are employer-only and contribute zero employee tax. No federal-income-tax subtraction is allowed.
California itemization is independent of the federal election; income/sales/SDI taxes are disallowed, property
tax has no federal SALT cap, medical has the 7.5% floor and charitable gifts the 50% AGI cap. High-income
itemization and exemption-credit phaseouts and Schedule P AMT are recorded with their ordering rules.

Local income is zero for ordinary employees. The legislature endpoint returned 403; official IRS memorandum
0634001 corroborates R&TC 17041.5. Its statutory continuation to 2026 is explicitly estimated, including the
distinction from business-license gross-receipts taxes. This is not an unsourced assertion of a current statute.

Fuel includes excise, UST and OSPA: January–June **0.612 + 0.020 + 0.096/42 = 0.6342857142857143** USD/gallon;
July–December **0.634 + 0.020 + 0.099/42 = 0.6563571428571429**. L-1029 verifies the old OSPA rate of
$0.096/barrel; EIA's January footnote still says $0.094. Exclude 7.5¢/8¢ sales prepayments and all general sales
tax. These P4 inputs include the small OSPA fee absent from P1; P1's locked goldens remain intact.

The official Smith example independently checks joint taxable income **125,000**:
(125,000 − 118,996) × 8% + 4,109.92 = **4,590.24**, rounded to **4,590** on Form 540 line 31.
Reference tests also check the final table row, published top rate, SDI, indexed thresholds and fuel periods.
There is no production engine change or engine snapshot recapture.

## Validation and remaining collection

All thirteen West jurisdictions are collected, each with a separate pushed checkpoint. California pilot
commit 435b8c2 was announced on PR #442 before collecting the other states. The earlier contract blocker is
resolved by the orchestrator's common-case decision; no whole core rule requires a contract change.

At 575327e, `fnm exec --using=26 npm run check` passed: lint, type checking, all **12,856 tests**, build,
inventory and browser smoke. Smoke passed in 329.9 seconds: **38 pages, 321 states, 28 contrast scans,
four full axe scans**. Browser execution used the permitted escalation for macOS IPC access.
The 24 regional tests validate all 13 production columns, replay all 52 SHA-256-pinned packets through
the unchanged derivation CLIs, check operative top rates including verified zeros, verify every reviewer
example and validate the disabled credit inventory. Regional tests and lint/typecheck were rerun against
the final 61-entry inventory after its last additions.
The isolated federal fixture is synthetic P3 data; this validates West contracts without claiming completed
federal collection or US-engine correctness. Markdown validation passed. The earlier blanket whitespace claim
was incorrect: the final staged branch diff also reports 711 warnings in 25 publisher extracts. Those raw
extracts preserve publisher whitespace; a clean check of hand-edited files does not imply a clean full diff.
Scope checks use the merge base with `origin/main`, which advanced during the concurrent regional work.
All 323 branch files at 575327e were within the assigned paths. That head's comparison against 545467f found three
changes to existing numeric leaves: OR's gasoline period and WA's two gasoline periods. Other fixes add
parameters or correct rule text, eligibility flags and evidence; no unrelated baseline amounts changed.

The input-local Biome configuration retains all formatting/lint rules and raises the size limit to 12 MB,
so the 8.8 MB BLS packet is checked rather than skipped. The provenance scan found no missing data envelopes
or unestimated nonpublished numeric envelopes; unavailable publication values use explicit estimates below.

Year-diff was run against the US root:

```text
npm run year-diff -- 2026 --data data/us
no other year to compare 2026 with
```

There is no prior US year; the launch intentionally covers 2026 only. No existing golden, source contract,
engine or derivation script is changed. All branch changes lie in the dispatched owned paths.
Independent Astra review and production source-registry integration remain with the orchestrator/#414.
Source gaps and model assumptions are listed per jurisdiction; Alaska's unavailable 2025 CE vintage is the
largest remaining source refresh. This draft remains review-only and does not close #419.

## Arizona

Enacted 2026 Chapter 140 raises the under-17 dependent credit to $125 (other dependents $25),
allows full non-itemizer charitable gifts up to $1,000/$2,000 and keeps the $10,000 SALT cap.
Ordinary state income tax is allowed inside that cap under section 43-1042. A further $4,000 otherwise
deductible state tax saves $100 at 2.5%; the cap still limits total allowed SALT to $10,000.
HOH charity cap uses the conservative single $1,000 assumption because the amendment omits HOH explicitly.
Medical itemization has no federal AGI floor. Standard amounts follow statutory federal indexing, estimated
from IRS 2026 amounts. Family credit and refundable increased-excise credit retain sourced statutory tables.
Local income is preempted by section 43-201; employee UI financing is prohibited by section 23-735.
Narrow SSI disability/parent/adoption/care/contribution cases are assumed absent. Fuel is 18¢ + 1¢ UST all year.
ADOR publishes a 2.5% rate and a $2,000 × 2.5% = $50 withholding example; that example is not annual liability.

## Colorado

The 2026 rate is 4.4%; 2027 graduated ballot parameters are excluded. Federal taxable base adds back
state income tax and, above $300,000 AGI, deduction excess over $1,000 single/$2,000 joint (HOH conservatively single).
AMT is 3.47% of adjusted federal AMTI after federal exemption, less regular Colorado tax. The November 2026 charity
publication applies the new 0.5% AGI floor plus $500, even when federal nonitemizer charity is deducted.
Child credit uses final 2026 bands; EITC is 25%, Family Affordability is zero. TABOR is estimated zero pending
final audited accounts. FAMLI is 0.44% employee gross wages before pretax deductions, capped at $184,500.
Local derivation uses 2025 Census county/place counts and four current monthly city levies; Aurora is repealed.
Other localities continue the sourced Boulder inventory, flagged estimated. Fuel is 29.175¢ Jan–Jun,
30.175¢ Jul–Sep and 29.8625¢ Oct–Dec. Worked references: $125,000 × 4.4% = $5,500 and charity $12,500
minus $2,500 AGI floor minus $500 = $9,500. Narrow care, senior/disability and contribution credits assumed absent.

## Idaho

Published rate is 5.3%, with an additional annual-return zero-tax band. Estimate 2026 thresholds as
round($4,811 × 321.943 / 313.689) = $4,938 single, doubled to $9,876 joint/HOH; official BLS CPI-U and
section 63-3024 specify the indexing measure. Final 2026 Tax Commission thresholds remain to be checked.
Standard deductions adopt IRS $16,100/$24,150/$32,200; the withholding HOH amount is not the annual return.
Retain the $10 Permanent Building Fund charge only for required filers. Child credit expires in 2026.
Refundable food credit uses $155/person; actual-receipt $250 alternative is unused, no SNAP/incarceration assumed.
State/local income and general sales taxes are excluded from itemization, federal limits still apply.
Form 39R line 18 additionally deducts eligible after-tax health premiums. Idaho standard filers do not reduce
that deduction for federal itemization. Idaho itemizers allocate allowed medical deductions to health premiums
first, then long-term care, and subtract only the remaining premium. Section 125 premiums cannot be deducted
again. A $4,000 eligible premium saves $212 at 5.3%; tests cover partial and full medical overlap.
Local zero is estimated from delegated tax powers/state administration; no official exhaustive inventory found.
Employee UI is explicitly zero; other ordinary employee-program absence is estimated from official inventory.
Fuel is 32¢ excise plus 1¢ transfer fee. No official annual worked example located.

## Montana

Final 2026 rates are 4.7% through $47,500 single/$71,250 HOH/$95,000 joint, then 5.65%.
Federal taxable income and deduction election apply. The state-income-tax addback cannot reduce the remaining
deduction below federal standard. EITC is 20%; no personal exemption or federal-income-tax deduction.

Age 62–64 owners/renters remain eligible for the recorded nonindexed Schedule 2EC formula, including 15% of
rent and the $1,150 cap. Current modeled credits proxy prior-year cash refundable credits; prior housing refunds
and other co-resident income are assumed zero. PTAP uses 2026 income bands, current AGI for required 2024 AGI,
timely enrollment and the first $418,000 of value's share of owner tax. These assumptions are estimated.
The live PDF now serves 2027; the retained official 2026 extract still needs archive confirmation.
ACS 2025 remains a proxy despite 2026 assessment/homestead changes.

No general sales tax. Spending uses all 46 positive IRS donors and Census 2025 weights. Local zero continues
the explicit official 2022 statement, estimated. Fuel is 33¢ + 0.75¢ cleanup. Publication 1's $675 + $175 = $850
case illustrates installments rather than independently establishing annual schedule liability.

## Nevada

Constitution Article 10 section 1(9) and the department verify zero natural-person wage income tax,
including local tax. Employer UI/CEP and Modified Business Tax are excluded; absence of other employee programs
is a continuity estimate. Special housing relief is assumed absent; historical abatements remain in ACS.

The 6.85% statewide sales minimum comprises 2% state, 2.6% school, 0.5% basic and 1.75% supplemental county
relief. Carry the official FY2025 composition into 2026, corroborated by January 2026 Tax Foundation rates.
Retain weighted discretionary local 1.39% and published combined 8.24% separately. Fuel is 23¢ + 0.75¢ cleanup
+ 0.055¢ inspection = 23.805¢ throughout 2026. County fuel options are outside the EIA state component.
No nonzero annual wage-liability case applies.

## New Mexico

Enacted 2024 HB 252 supplies the six-rate 1.5–5.9% schedule from 2025 onward. Joint/HOH thresholds differ
from single. Proposed 2026 HB 93 deduction doubling, HB 264 replacement EITC and HB 296's 50% match all died.
Chapter 31 was reviewed; ordinary wage rules remain. Federal deduction/election applies. State-income-tax
addback is proportional to capped SALT and limited to itemized advantage over standard.

Joint/HOH deduct $4,000 for each dependent after the first. The low/middle exemption is $2,500/person with
the published taper. WFTC is 25%, including qualifying ITIN/age 18–24 notional federal eligibility.
Project child amounts 656/437/218/109/82/54/27 using statutory bases × 324.800/296.808, floored to dollars;
LICTR uses 324.800/274.310, also floored. Original bases avoid compounding 2025 rounding. Final tables remain open.
Modified gross income conservatively uses gross cash wages; outside assistance/gifts/co-resident income are zero.

The four-county owner rebate is population-weighted after each county rule, with the prior-year $350 cap and
bands carried forward. Publisher case: $800 × 45% = $360, capped at $350 before statewide weighting.
Worker compensation is $2.25/quarter, estimated at four quarters = $9/earner. Local-income zero is inferred.
State GRT is 4.875%; retain the TF combined default. Fuel is 17¢ + 1.875¢ loading. Narrow paid-care,
adoption/foster and certification-dependent credits are assumed absent.

## Utah

Enacted SB 60 gives 4.45% for 2026. The September legislative review publishes dependent exemption $2,167
and taxpayer-credit phaseout starts $18,696/$28,045/$37,392. A qualifying newborn counts twice under
section 59-10-1018 and TC-40 lines 1a/1c, adding $2,167 and up to $130.02 credit before phaseout/rounding.
Integer dependent age zero denotes birth during 2026. Credit is 6% of supported deductions/exemptions,
reduced by 1.3% of excess income. The publisher's examples retain a stale $31,500 federal deduction; preserve
those explicit scenarios, but use final IRS 2026 $16,100/$24,150/$32,200 in defaults.

December 1 TC-40 instructions are draft and registered accordingly; procedures are estimated. Standard/itemized
deductions reduce the credit rather than the AGI base; AGI no greater than federal standard is exempt.
HB 290 child credit is $1,000 for ages 0–5, with 10% phaseout above $49,000 single/HOH or $61,000 joint.
EITC is 20% nonrefundable. At-home-parent $100/infant uses $3,000/$50,000 income limits; assume qualifying
full-time care and conservatively use integer age zero. Narrow health/care and special housing facts are absent.

UI is explicitly employer-funded. Other employee-program absence and local zero are inferred estimates.
Sales minimum 6.10% includes uniform 1.25% local/county components; TF local 1.32% gives combined 7.42%.
Bulletin 12-26 overrides stale July EIA: fuel 38.55¢ January–June, 32.55¢ July–December, including 0.65¢ fee.
Final instructions and exhaustive local-zero certification remain open.

## Wyoming

The auditor verifies no income/earnings tax. Local absence is inferred rather than exhaustively certified.
Employer UI and the federal TDI inventory support estimated other-employee-program zero. Sales is 4%, with
TF weighted local/combined defaults. Fuel is 23¢ license + 1¢ additional = 24¢ throughout 2026.

Housing uses the official 2026 application for 2025 tax bills: the $169,866/adult asset limit overrides the
stale $156,900 overview. Apply each official county rule before weighting by Census population:
min(75% of the resolved actual-or-default bill, half county median tax) through the greater county/state
125%-median-income threshold;
then 65% of that refund through the 145% threshold, otherwise zero. Use published rounded limits/caps.
Current gross cash wages proxy all household income. Assume five-year residency, nine-month ownership,
assets below the limit and timely filing/payment. Optional county supplements are absent; renters receive zero.
Prior-year tables and eligibility assumptions are estimated. An actual $100 bill caps relief at $75; an override
already including relief receives no second subtraction. The 2025 no-income-tax evidence is now explicitly
flagged as an estimated 2026 continuation. Final 2026 bill tables remain open.

## Hawaii

Act 46 enacts 2026 standard deductions $8,000/$12,000/$16,000 and keeps 2025 brackets (top 11%).
The outline's 13% top starts in 2027. Retain all 2,000 published $50 tax-table rows below $100,000 and rounded
schedule bases above. Brown joint taxable income $23,275 gives $399. Personal exemption is $1,144/person.

Act 35, signed May 26, connects through December 2025 IRC while preserving state SALT/Pease exceptions.
The deduction election is independent; no SALT dollar cap; income/sales-tax deduction only below
$100,000/$150,000/$200,000; 3% reduction above $166,800 capped at 80% of nonprotected deductions;
medical floor 7.5%. Infer 2026 charity's 60% cap/0.5% floor and $1,000/$2,000 nonitemizer allowance.
Final N-11 implementation remains estimated. EITC is 40% refundable; 2022 carryover expires.
Nonindexed food-credit bands and renter $50/person (AGI below $30,000, rent above $1,000) carry from 2025.
Assume ordinary taxable rental property; paid-care and narrow eligibility facts are absent.

TDI is at most 0.5% of weekly wages, wage base $1,500.21 and $7.50 weekly cap, also limited to half actual
plan premium. The estimated $390 annual maximum assumes 52 uniform weeks. Official example: $300 wages and
$2.40 premium require $1.20 employee payment. PHC caps only employee-only coverage at the lesser of half the
single-plan premium or 1.5% wages. Add the dependent coverage contribution separately, without that wage cap.
The federal single worker default identifies the employee-only component of a family default; for an unsplit
actual family override, its allocation is an explicit estimate using that single default, limited to the total.
When total plan cost is unknown, assume the worker default already satisfies the half-premium constraint.
DLIR distinguishes plan designations: a 7(b) employer must pay at least half the dependent coverage cost.
The resolved dependent worker contribution is assumed already net of that employer payment; neither plan
designation nor total dependent premium is entered, so compliance cannot be independently checked here.
For example, $5,799 paid by the worker implies at least $11,598 total dependent cost under a 7(b) plan.
This is an explicit estimated allocation/compliance assumption, not a claim that all dependent cost is paid
by the worker. Do not halve an already resolved worker contribution again.
PHC modifies the existing health payment. Full-time eligibility is inferred from annual wages
of at least $16,644. KFF premiums remain with #414. Local wage zero is inferred. GET 4% + TF 0.5% = 4.5%.
Fuel is 16¢ + $1.05/42 = 18.5¢, excluding county fuel and GET. Actual TDI premium/final N-11 remain open.

## Oregon

LRO final 2026 standard amounts $2,910/$4,685/$5,820, exemption $263 and bracket bases $679/$10,619
supersede earlier estimates/withholding values. Top rate is 9.9%. The final tax table below $50,000 was not
located; published schedule use there is explicitly estimated. Federal tax subtraction starts at $8,750 and
phases through $7,000/$5,250/$3,500/$1,750/zero at the published AGI bands. Deduction election is independent;
state income tax is excluded from itemization.

Enacted SB 1507 raises EITC to 14%, or 17% with a dependent under three; older 9%/12% pages are superseded.
Kids uses the statutory CPI ratio: mean September 2024–August 2025 / mean Q2 2022 = 1.091030583924641.
Add the increase to statutory $1,000/$25,000 bases, rounding each increase down to $50: $1,050 credit and
$27,250 full-credit ceiling. The fixed $5,000 phaseout, ages 0–5 and five-child cap remain. Final card is open.
Kicker is zero for tax year 2026; the 2025 refund paid in 2026 is excluded. Narrow paid-care/disability facts
are absent; senior property deferral is a loan rather than tax forgiveness.

Paid Leave employee 0.6% excludes employee Section 125 health premiums while retaining traditional 401(k)
deferrals, capped at $184,500 ($1,107 maximum). $75,000 gross less $5,000 health premiums gives $420.
Transit is 0.1% after pretax wages; Measure 120 failed, so the proposed 0.2% never applied. WBF employee
0.9¢/hour × assumed 2,080 hours = $18.72 per active worker, estimated.

Local CLI uses Census 2025 county/place portions: Portland 635,109 and Eugene 178,618. Arts Tax is $50 single/
$100 joint above $20,000/$40,000 state taxable income; benchmark is $50. Eugene 0.44% yields $330 at benchmark.
PFA's 1.5% + 1.5% is retained; the increase starts 2028. Metro 1% above $128,000/$205,000 uses all three
counties as an explicit footprint proxy; it contributes zero at $75,000, but its population coverage is approximate.
Other local zeros are inferred. IRS fallback uses all 46 donors. Sales zero has explicit DOR evidence.
Fuel is 40¢ all year plus ODOT's 2026 petroleum load-fee equivalent 0.1¢/gallon, for 40.1¢. The equivalent
and full upstream pass-through are estimated; the proposed 46¢ never applied. Publisher Allan/Louise:
$5,312 − $1,300 − $100 = $3,912 retains the older example's parameters.

## Washington

DOR verifies zero wage income tax in 2026; the new 9.9% millionaire tax begins in 2028. RCW 1.90.100
prohibits local personal-income tax. PFML 1.13% × 71.43% employee share = 0.807159%, capped at $184,500
($1,489.208355 before paycheck rounding). WA Cares is 0.58% without a cap. Both use wages before health/401(k).
Assume no exemption or employer pickup. Workers' compensation class 4904 publishes $0.10070/hour:
half of $0.0099 medical + $0.0003 Stay-at-Work + $0.1912 pension. Accident fund is employer-only.
Unknown occupation/hours/experience use clerical factor 1.0 and 2,080 hours = $209.456 per active worker, estimated.

Final tax-year 2026 WFTC card is unavailable. ETA 3240.2026 actually publishes tax-year 2025 amounts.
Project [335,660,995,1330] by official Seattle CPI-W September 2024–August 2025 / September 2023–August 2024
= 1.0260636392677709, nearest $5: [345,675,1020,1365], minimum $50. October 2025 CPI is missing due to
the shutdown; use the last complete twelve-month window's six bimonthly observations, explicitly estimated.
Reduction rates are maximum/2,500 childless or maximum/5,000 with children, matching the published method.
The $50 floor applies while eligible; zero at the federal 2026 EITC ceiling. Retain childless age 25–64;
2029 expansion is excluded. Historical WAC John/Mary verifies $600 − ($44,700 − $44,622) × 12% = $590.64 → $591.

Owner age must be at least 61 on the preceding December 31: subtract one from entered year-end age.
An owner turning 61 during 2026 first meets the age test in 2027. Use 2024–26 county thresholds and Census
2025 weights, applying each rule before averaging. Assume new qualification, timely filing and current gross
cash wages for prior disposable income. Carry DOR's 2025 local regular/special county rates into 2026 as
estimates for all 39 counties. Mason's special levy alone is 1.99/$1,000 × $500,000 = $995.
Mason's 2026 state Part 1 rate 0.0015067096 and Part 2 rate 0.0008119179 proxy state components. Through IT3
exempt Part 2 and all local excess levies on the full value. Through IT1 additionally exempt Part 1 and local
regular levies on greater 60%/$60,000; through IT2 use greater 35%/$50,000 capped $70,000, always limited
to home value. Cap by resolved bill before county weighting. No historical assessment freeze; 2027 changes
are excluded. King County's 2026 parks levy is a fully exempt regular levy for all qualifying income tiers:
$0.2329/$1,000 × $500,000 = **$116.45**, or **$34.13** with its 0.29308000729906936 county weight.
An eligible 62-year-old with $75,000 income receives this addition even above IT2 ($72,000), up to IT3
($84,000), subject to the bill cap. Subtract the fully exempt rate from the local regular aggregate before
partial relief; this prevents counting the same component twice at lower income tiers. The aggregate stays
an estimated 2025 carryforward, so treating the 2026 parks rate as its component is an explicit decomposition
estimate. The parks rate and exemption themselves are published. Stale omitted-local-levy evidence is replaced.
Fuel: January–June 55.4¢ + (1.48 + .04 + .01)/42; July–December 56.5¢ + (1.49 + .04 + .01)/42.
Add collected 0.3% Petroleum Products Tax × King County's official March 2026 $3.13 forecast, excluding
delivery/tax: $0.00939/gallon throughout 2026. DOR reports collection since October 2023; no 2026 suspension
notice was identified. Price forecast and pass-through are estimates. Exclude general sales and border fees.

## Alaska

DCRA's November 4, 2026 Tax Facts verifies state income and sales zero. Local wage zero is inferred from
the municipal inventory. Published employee UI is 0.50% on $54,200, maximum $271 per earner. The current FAQ/
handbook exclude both qualifying 401(k) and Section 125 health from UI wages. Other employee-program absence
is inferred. Mandatory owner exemption starts at 65; special under-65 disability/survivor/municipal relief is
assumed absent. PFD is outside launch scope. Fuel is 8¢ + 0.95¢ surcharge = 8.95¢ throughout 2026.

The 2025 CE ZIPs return HTTP 403; the official mirror has no 2025 ZIP. Use official 2024 national Interview/
Diary data as a nominal 2026 carryforward under the authorized fallback. Refreshing to the requested 2025 vintage
remains open. The manifest retains original ZIP/XLSX hashes and all 289 source-selected UCCs. The packet contains
21,558 Interview and 12,507 Diary observations, including explicit nonpurchaser zeros and signed costs.
There are 25 cells: five income bands ($0–24,999/$25,000–49,999/$50,000–74,999/$75,000–99,999/$100,000+)
by family size 1/2/3/4/5+. Every cell has at least 33 observations from each survey; no pooling.

Interview uses FINCBTXM/FAM_SIZE/FINLWT21 and MTBI REF_YR 2024 from five collection quarters.
MO_SCOPE in the reference year is January 0/February 1/March 2/rest 3; following year January 3/February 2/March 1.
Calendar weight = FINLWT21 × scope/3; annualization = 12/scope; exclude scope zero. Diary uses FINCBEFM and
source-selected EXPD costs in four 2024 cohort quarters, retaining imputed costs with blank expense dates;
weight FINLWT21 and factor 52. Surveys retain separate denominators and households.

Include ordinary goods, groceries/local meals and selected repair/personal services. Exclude rent/utilities,
health/premiums, tuition/finance/cash, mortgage/property bills, gasoline, registration/tolls and out-of-town costs.
Municipal taxability/caps vary, so these are conservative assumptions. Remove included sales at uniform
0.07479120784589662, derived from unrounded TF July 2024 combined rates weighted by Census 2024 populations
for all 50 states and DC. It over-removes tax on exempt source purchases, including much food. No inflation or
Alaska price-level adjustment; no 2025 shutdown correction applies to complete 2024 data. The unchanged Alaska
CLI computes the grid from pinned normalization, taxability and rate evidence.

## Astra fix round at 545467f

Addresses every blocking, should-fix and minor item in the
[Astra high verdict](https://github.com/yuorme/tax-visualizer/pull/442#issuecomment-7353431977).
The state sections above describe the corrected rules and remaining estimates. The new witness tests check
CA $28,358 → $1,229 and the $50,000 renter's $913 tax/$650 SDI; OR $420 Paid Leave and 40.1¢ fuel;
WA preceding-year age, all 39 county levy pairs, Mason's $995 excess levy and $0.00939 wholesale component;
AZ $100 saving; ID $212 saving and medical overlap; UT $2,167/$130.02 newborn increment; WY $100 → $75;
and HI employee-only versus dependent premium costs, including the half-premium constraint.
These are independent worksheet witnesses for the data contract, not claims of a completed production US engine.

Top-rate references now compare each of the three filing schedules' operative final bracket or flat rate
plus applicable surcharge against the publisher inventory. Fixed annual charges and alternative minimum taxes
are not additive marginal rates. A mutation regression changes each AZ/HI/ID/MT/NM/OR/UT schedule and CA's
surcharge individually for every filing status and confirms that the operative comparison detects it.

## Unmodelled credit inventory under #425

The standing decision requires stored parameters even when launch inputs omit the qualifying facts.
There are **61** categorized program entries across all thirteen states. Every such entry has
`model-enabled: false`, `model-status: not-yet-modelled`, source evidence and its launch assumption.
The inventory concerns personal household care and targeted eligibility, including relevant deductions;
business/investment/energy credits are outside the wage-household scope. Ordinary modeled credits remain active.
AK/NV/WA/WY retain explicit category zeros for personal income-tax credits, scoped to that tax system;
these zeros do not assert that municipal property relief or other refundable programs do not exist.

| State | Retained unused parameters |
| --- | --- |
| AK/NV/WA/WY | No personal income-tax care/targeted credits; existing housing rules remain separate. |
| CA | Care, foster youth, joint custody, dependent parent, senior HOH, adoption and blind credits. |
| AZ | Care/adoption subtractions, special exemptions, QCO/foster/school/public-school gifts. |
| CO | Care, care worker, LTC, gifts, disability, preceptors and verified expired senior credit. |
| ID | Care/adoption deductions, aged/disabled care, live organ, parental choice and gifts. |
| MT | Repealed care credit's legacy carry and current foster/other adoption credit. |
| NM | Child day care, special-needs adoption and senior medical credit. |
| UT | Care zero, health/adoption, Social Security, retirement and military/survivor credits. |
| HI | Care credit and substituted disability exemption. |
| OR | Full care matrix, disability, retirement, rural/EMS/veterans' providers and political/cultural gifts. |

Newly enacted/current 2026 parameters include AZ's care subtraction and $5,000/$10,000 adoption subtraction;
published AZ donation caps; CO's **70%** federal eligible-care-credit match with $60,000 AGI ceiling, ignoring
the federal liability limit, plus $1,200 care-worker credit after 720 qualifying hours; ID parental-choice
$5,000/$7,500 caps and statutory $12,000 care deduction; MT $7,500 foster/$5,000 other adoption; and UT health
credit at 4.45%, capped $300/$600/$900. Source extracts retain the operative law and eligibility requirements.

Where final 2026 forms are unavailable, nonindexed 2025 procedures/amounts are carried with estimated evidence.
CA's joint-custody $631 maximum and senior HOH $1,923 maximum/$102,006 income ceiling now have published
2026 manual evidence, replacing their previous 3.4% projections. Their disabled status is unchanged.
The CA care percentage table is retained explicitly rather than silently adopting the changed federal credit.
OR retains all 25 rows and five age/disability columns of the 2025 WFHDC matrix; its income intervals are
derived with the published 2026 HHS poverty guidelines ($21,640 for two people, adding $5,680 per person),
capped at household size eight. This remains estimated pending DOR's final 2026 tables. UT draft adoption
procedures and CO's conservative nonjoint care-worker limit for HOH are flagged. Prior credit balances and
required certification/expense/provider information are not supplied by the launch model.

CO's unmodelled disability-assistance table projects 2025 amounts with the officially published 2.3% Denver
annual inflation factor: credits round to $10 ($1,230/$1,020/$820/$610/$410), income boundaries to $100.
These are estimates pending the final DOR 2026 table. The care-preceptor credit retains $2,000 per placement,
three placements/$6,000 maximum, four weeks or 20 business days and five-year carryforward. Current law grants
the income-qualified senior housing credit for 2022/2024 only, so its 2026 amount is verified zero; this does
not assert that the separate property/rent/heat rebate is zero. UT's additional entries retain final statutory
rates, phaseouts and mutual exclusions. OR also retains the age-62 retirement credit's 9% rate, pension caps,
household/benefit reductions and ceilings. No retirement, Social Security or military benefit amounts are entered.

No contract, engine, derivation script or existing golden changed. Remaining refreshes include Alaska 2025 CE,
the detailed CA credit table/form, final indexed ID/NM/OR/WA credit publications, final UT/HI forms and county/default
proxies. The complete unmodified derivation packets still replay through the unchanged scripts.

## Astra fix round at 575327e

Addresses the [second Astra high verdict](https://github.com/yuorme/tax-visualizer/pull/442#issuecomment-7354532456).
The California and Washington sections above explain the corrected numeric results and remaining estimates.
The source registry adds six cached publications; New Mexico's existing PIT-RC extract already includes p. 8.
The shared source index remains outside this regional branch's ownership.

Oregon's disabled rural volunteer EMS entry now stores the **$1,000** annual credit for tax years beginning
January 1, 2026, under HB 3380, with the Office of Rural Health's published evidence and 2030 sunset.
Arizona's four QCO/foster-charity/original-school/switcher donation entries retain a five-succeeding-year
carryforward from Form 301 pp. 6–7, explicitly estimated as a 2025 procedure continued into 2026.
New Mexico's disabled care entry requires both joint filers to be gainfully employed during the claimed care
period, except when one spouse is disabled during that period, as PIT-RC p. 8 specifies.
Hawaii's 7(b) dependent-premium assumption is documented above and in the program evidence.

Regression witnesses cover each published CA maximum and evidence status, every projected CalEITC row,
CalEITC/YCTC/FYTC at $34,050/$34,051, YCTC $28,358 → $1,229, King's $116.45/$34.13, lower-tier overlap
and the bill cap alongside Mason, Oregon's $1,000, all four AZ carryforwards, NM employment/disability
alternatives and HI's net dependent worker premium. Existing goldens and all 52 derivation packets are unchanged.

Validation for this round: exact-pin `npm ci`; `npm run check` passed lint, type checking, **12,861 tests**,
build and browser inventory. Chromium startup then failed because the sandbox denied macOS IPC.
The permitted `npm run e2e` rerun passed in **331.4 seconds**: **38 pages, 321 states, 28 contrast scans,
four full axe scans**. All **29 regional tests** passed, including the **52** unchanged derivation replays.
Year-diff again reports `no other year to compare 2026 with` (expected exit 1 for this 2026-only US collection).
A semantic comparison with 575327e found changes only in the 14 requested programs across six states;
six new source records match their cached original URLs and hashes. Existing engine and golden baselines are intact.
