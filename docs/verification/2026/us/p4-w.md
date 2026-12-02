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
or paid care expenses are not entered. Eligible ordinary mortgage interest is assumed to concern acquisition debt.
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

FTB says the remaining indexed amounts arrive in late December. Project each applicable 2025 dollar amount
using its official **3.4% CCPI** factor: nearest whole dollar of amount × 1.034. These are projections, not final
2026 enacted amounts. Single exemption/itemization phaseout starts at round(252,203 × 1.034) = **260,778**;
joint at round(504,411 × 1.034) = **521,561**. AMT exemptions and phaseout starts are projected likewise.
The complete 658-row CalEITC table is projected by indexing upper income bounds and credit amounts; each next
lower bound is the previous upper plus one. Zero wages receive zero CalEITC. Young-child/FYTC maxima and
thresholds are indexed; the $100 phaseout step and $21.71 step reduction are retained as the closest estimate
pending final instructions. Nonindexed rule shapes are carried explicitly from 2025 with estimated evidence.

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

Targeted loader, derivation and publisher-reference tests and type checking are run before the California push.
Full `npm run check` results will be recorded in PR #442 after the regional collection is complete.
The prior evidence-only checkpoint passed all 12,832 tests and browser smoke after the permitted browser rerun.
US year-diff has no prior-year pair: these are 2026-only inputs, while the existing command compares Canadian data.
AZ, CO, ID, MT, NV, NM, UT, WY, AK, HI, OR and WA remain to be collected in that order or as source availability fits.

## Arizona

Enacted 2026 Chapter 140 raises the under-17 dependent credit to $125 (other dependents $25),
allows full non-itemizer charitable gifts up to $1,000/$2,000 and keeps the $10,000 SALT cap.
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
Local zero is estimated from delegated tax powers/state administration; no official exhaustive inventory found.
Employee UI is explicitly zero; other ordinary employee-program absence is estimated from official inventory.
Fuel is 32¢ excise plus 1¢ transfer fee. No official annual worked example located.

## Montana

Final 2026 ordinary brackets: 4.7% through $47,500 single/$71,250 HOH/$95,000 joint, then 5.65%;
2027 changes excluded. Federal taxable base and election apply; state-income-tax addback cannot reduce the
remaining deduction below federal standard. No personal exemptions or federal-income-tax deduction. EITC is20%.
Age62–64 households remain in scope: retain full nonindexed Schedule2EC formula, 15% rent equivalent and $1,150 cap.
Prior-year cash refundable credits are proxied by current modeled income credits; prior housing refund/other
co-resident income assumed zero. PTAP uses final2026 bands, current-AGI proxy for required2024AGI, timely
enrollment and first$418,000 value share of effective owner tax; all assumptions estimated. Current PDFfilename
serves2027, so a retained official indexed2026 extract pins the actual2026 bands pending archive confirmation.
2026 assessment/homestead classification changes are documented but ACS2025 effective rate remains a proxy.
No general sales tax; IRS spending fallback uses all46 positive-heading table jurisdictions and Census2025 weights.
No city income tax is carried from explicit official2022 statement. Fuel is33¢ +0.75¢ cleanup. Publication1
worked case is only an installment illustration ($675+$175=$850), not independent schedule liability.

## Nevada

Constitution Article10 section1(9) and Department verify zero natural-person wage income tax, including
local income tax. Employer UI/CEP and Modified Business Tax are excluded from worker contributions; absence of
other ordinary employee programs is a documented continuity estimate. Ordinary special housing relief is absent;
historical owner abatements remain embedded in the ACS proxy. Statewide sales minimum6.85% comprises2% state,
2.6% school,0.5% basic and1.75% supplemental county relief. Carry officialFY2025 components into2026, corroborated
by January2026 TaxFoundation; retain discretionary weightedlocal1.39% and publishedcombined8.24% separately.
Gasoline is23¢ +0.75¢ cleanup +0.055¢ inspection=23.805¢ throughout2026, state-only consistent with EIA;
county fuel options/index charges are outside that state component. No nonzero wage-liability example applies.

## New Mexico

Enacted2024 HB252 schedule applies2025 onward: six rates1.5–5.9%; joint/HOH thresholds differ from single.
2026 proposed HB93 standard-deduction doubling, HB264 replacement EITC and HB296 50% match all died. Chapter31
reviewed; ordinary wage schedule/credits retained. Deduction follows federal election and federal2026 standard.
Income-tax addback is proportional to cappedSALT and cannot exceed itemized advantage over standard.
HOH/joint dependent deduction is$4,000 for each dependent AFTER the first; low-middle exemption is$2,500/person
with published AGI taper. WFTC remains25%, including notional federal credit for qualifyingITIN/age18–24 workers.
2026 child amounts 656/437/218/109/82/54/27 are projected with324.800/296.808 and statutory floor; LICTR table uses
324.800/274.310, also floored. Original statutory bases avoid compounding2025 rounding; final2026 tables pending.
MGI uses gross cash wages conservatively; no outside assistance/gifts/co-resident income assumed.
Four-county owner rebate is population-weighted because household county is absent; max$350 and income bands
carried2025. Published case:$800×45%=$360, capped$350 before statewide weighting. No duplicate property relief.
Employee workers-comp fee is$2.25/quarter (not older$2/$2.30 employer figure); assume all4quarters=$9/earner.
Local income zero is inferred, not an exhaustive official2026 certification. GRTstate4.875%, TaxFoundation
combined default retained. Fuel17¢+1.875¢loading. Narrow care/adoption/foster/certification credits assumed absent.

## Utah

Enacted SB60 supplies4.45% for2026. Official September2026 legislative review publishes dependent
exemption2167 and taxpayer-credit phaseouts18696/28045/37392 at6%, reduced1.3% of excess income. Its
examples retain a stale31500 federal deduction: preserve those as explicit publisher scenarios and use final
IRS2026 deductions16100/24150/32200 in model data. December1 TC40 instructions are drafts, registered as
such and procedures estimated. Standard/itemized deduction reduces the credit, not the AGI tax base;
AGI at/below federal standard deduction is exempt. HB290 child credit1000 age0–5,10% phaseout above
49000single/HOH or61000joint. EITC20% nonrefundable. At-home-parent100/infant uses income caps3000/50000;
assume full-time care for qualifying low-wage parent and conservatively include integer age0 only. Health-plan
and narrow credits assumed absent. Pub36 under65 housing relief requires uncarried special status, assumed
absent. UI explicitly employer-funded; other-program absence and local-income zero are estimates, the latter
not independently certified. Sales minimum6.10% includes uniform1.25% local/county components; weighted
discretionary1.32% gives TFcombined7.42%. Bulletin12-26 overrides stale EIAJuly: fuel38.55¢ JanJune,32.55¢
JulyDecember including.65¢ environmental fee. Final instructions and local-zero certification remain open.

## Wyoming

Auditor verifies no income or earnings tax; local absence is an inferred continuation, not exhaustive
2026 municipal certification. UI published employer rate inventory and federal TDI list support estimated
other-employee-program zero. Gasoline23¢license+1¢additional=24¢ throughout2026. State sales4%,
TF weightedlocal/combined retained. Property refund uses official2026 application covering2025 tax bills:
asset169866/adult overrides stale156900 overview. Official county income and median-tax tables plus Census
county populations produce separate per-county rules weighted after calculation: min(75%bill,half median
county tax) through greater of county/state125%median income, then65% of that refund through145%, else0.
Use published rounded thresholds/caps, current gross cash wages for total household income, and assume
ordinary established residency5years, ownership9months, assets below limit, timely payment/application.
No unentered county supplement; no renter credit. This housing proxy is estimated and uses2025 bills/tables
until2026 bill tables are available. No nonzero annual wage-liability worked example applies.

## Hawaii

Act46 enacts2026 standard8000/12000/16000 and unchanged2025 brackets (top11%);
2026outline13% applies2027 and is excluded. Preserve2000 published50dollar tax rows below100000 and
rounded base taxes above; Brown joint taxable23275 ->399. Exemption1144/person. Act35signedMay26
conforms IRC throughDec2025 while preserving Hawaii SALT/Pease exceptions: state independent deduction
election, no SALT dollar cap, income/sales-tax deduction only below100k/150k/200k,3%itemized reduction
over166800 capped80%nonprotected deductions, medical7.5%floor. Infer2026 charity60%cap/.5%floor and
nonitemizer1000/2000 under Act35; final return implementation remains estimated. EITC40%refundable;2022
carryover expires. Food credit220/200/170/140/110/90/70 perqualifiedperson at AGI thresholds15k/20k/25k/
30k/40k/50k/60k (single stops40k), carriednonindexed. Renter50/person,AGI<30k,rent>1000; ordinary
taxable property assumed. Other narrow credits/paidcare0 assumed; owner special relief inside ACS or absent.
TDImaximum.5%weeklywages,base1500.21,cap7.50; actualemployee cost also cappedhalfplanpremium. Default
upperbound390/year assumes52uniformpaidweeks, explicitlyestimated. Official300/week+2.40premiumexample
requires1.20employee. PHCrecord caps existing healthpremium atmin(halfplanpremium,1.5%wages); it must
not become an additional tax. Infer fulltime from annualwage>=16644; KFFpremium comes from#414. Local
wage-tax absence inferred from officialoutline, not certified. SalesGET4%+TF.5%=4.5% default. Fuel
16¢+1.05/42=18.5¢stateonly; countyfuel/GETexcluded. FinalN11 and actualTDIplanpremium remain open.

## Oregon

LRO2026 annualparameters2910/4685/5820 standard,263exemption and bracketbase679/10619 override
earlier OR-ESTIMATE260/2900/4650/5800 and withholding678/10618. Top9.9%; finalbelow50000tax-table
unavailable, published schedule is an estimated proxy.8750federal tax subtraction with AGIphaseout
caps7000/5250/3500/1750/0; bandstarts125/130/135/140/145k single,250/260/270/280/290k jointHOH.
Deductionelection independent; remove stateincome tax itemization. SB1507enacted2026 increasesEIC
to14%/17%youngestdependent<3; no old9/12%. KidsstatutoryCPI12monthsSep24–Aug25 overQ2_2022
factor1.091030583924641: credit1050,fullthrough27250,fixed5000phaseout,age0–5,max5children.
Projection estimated pendingfinalcard. Kicker0taxyear2026;2025refund paid2026 excluded. Narrowcontribution,
paidcare anddisability credits absent. Noordinary housingcredit; seniorpropertydeferral is repayableloan.
PaidLeaveemployee.6%gross beforepretax deductions,cap184500,max1107; statewide transit.1% afterpretax
wages, Measure120failed so proposed.2%excluded. WBF.9¢employee/hour,2080hoursperactiveworker=18.72
estimated. LocalCLIruns2025Census county/placepart counts: Portland635109, Eugene178618. Arts2026
50single/100joint,20k/40ktaxablethreshold; benchmark50. Eugeneemployee.44%=330benchmark, employer
locatedcity/common residence=workplace. PFA1.5%+1.5% retained with2028increaseexcluded; Metro1%above
128k/205k has explicitwholethreecounty geographicproxy, harmless tozero-at75000basicdefault but
requiresborderreplacement before interpretingcoverage. Otherslocalzero inferred. ORIRSfallback46donors
uses unchangedCLI; sales0computes0. Fuel40¢all2026; proposed46¢neveroperative.10USDperloadfee omitted
withoutloadvolume (conservative), countyfueloutsideEIAstatecomponent. PublisherAllanLouise68000taxable
case5312less1300less100=3912 retained withits earlierestimatedparameters, not a final263case.

## Washington

DOR verifies2026 ordinary wage tax0; the new9.9% millionaire tax begins2028. RCW1.90.100
prohibits local personal-income tax. PFML1.13% ×71.43% employee share =.807159%, cap184500,
annual maximum 1489.208355; WA Cares.58% unlimited, both before health/401(k).
Assume no exemption or employer pickup. Workers compensation includes the employee share: class4904
2026 published .10070/hour =half(.0099 medical+.0003 Stay-at-Work+.1912 pension), excluding accident
fund. Unknown job/hours/experience use clerical1.0×2080hours=209.456/active worker, estimated.

Tax2026 WFTC card unavailable; tax2025 ETA3240.2026 is explicitly not a2026 tax-year table. Project
[335,660,995,1330] ×official Seattle CPI-W Sep2024-Aug2025 / Sep2023-Aug2024 =1.0260636392677709,
nearest5 ->[345,675,1020,1365], minimum50. October2025 CPI is missing because of the shutdown; use the
last complete twelve-month window of six bimonthly observations, flagged estimated. Reduction rates
are maximum divided by2500 childless or5000 with children, matching ETA2025, with50 minimum while
eligible and0 at federal2026 EITC ceiling. Retain age25-64 childless and ordinary EITC/ITIN eligibility;
2029 expanded rules excluded. WAC historical2022 John/Mary example independently verifies
600-(44700-44622)×.12=590.64 ->591; it is a method case, not a2026 amount.

Housing covers age61-64 owners: published2024-26 county thresholds and2025 Census weights apply
each county rule before averaging. Common new qualification, current gross cash wage income for
prior-year disposable income, timely filing and no historical freeze. Missing local levy composition
uses conservative omitted local relief; Mason2026 state Part1.0015067096/Part2.0008119179 are
component proxies. Exempt Part2 on whole value throughIT3; additionally Part1 on greater60%/60000
throughIT1, or greater35%/50000 capped70000 throughIT2. Refund capped by bill. This is explicitly
estimated and understates local relief. Expanded2027 rules, disability/survivor facts and loans excluded.

Fuel Jan-Jun55.4¢ +(1.48+.04+.01)/42; Jul-Dec56.5¢ +(1.49+.04+.01)/42. HST dates official;
spill fees EIA. Exclude general sales, bordercounty1¢ and unentered .3% wholesale Petroleum Products
Tax as conservative zero; the latter is an explicit unsourced per-gallon component, not verified zero.

## Alaska

Official DCRA November4,2026 Tax Facts verifies state income0 and sales0; local wage absence is an
inference from the municipal inventory, estimated. Employee UI is published.50% on54200, max271,
per earner. Current FAQ and official handbook exclude both qualifying401(k) and Section125 health
from UI wages; do not apply the ordinary federal FICA base. Other employee program absence inferred.
Mandatory owner exemption starts65; under65 disability/surviving spouse and optional local exemptions
assumed absent, estimated. PFD cash transfer is outside launch scope. Fuel8¢+.95¢ surcharge=8.95¢ all year.

BLS2025 ZIPs return403 and the official mirror has no2025 ZIP. Use official mirror2024 complete
Interview/Diary microdata as explicitly estimated nominal carryforward under the orchestrator fallback.
Do not claim the requested2025 vintage; refreshing it remains open. All original ZIP/source-selection
XLSX hashes and289 selected UCCs are retained in the manifest. The normalized packet has
21558 Interview and12507 Diary observations, explicit zeros for nonpurchasers, all signed costs,
and25 income/family cells (0-24999/25000-49999/50000-74999/75000-99999/100000+, family1/2/3/4/5+).
Every cell contains at least33 records from each survey; no pooling or invented observations.

Interview uses FINCBTXM/FAM_SIZE/FINLWT21 and MTBI REF_YR2024 from all five collection quarters.
MO_SCOPE first-year Jan0/Feb1/Mar2/rest3, fifth-quarter Jan3/Feb2/Mar1. Calendar weight=FINLWT21
×scope/3; annualization12/scope; exclude scope0. Diary uses FINCBEFM and all source-selected EXPD
costs in four2024 cohort quarters, retaining imputed rows whose expense dates are blank, weightFINLWT21
and factor52. Each survey has its own denominator; never join independent survey households.

Include ordinary groceries/local meals/alcohol, household/apparel/personal/recreation goods and
selected repair/personal services. Exclude rent/utilities, health/premiums, tuition/finance/cash,
mortgage/property bills, gasoline, registration/tolls and out-of-town spending. These are conservative
municipal-taxability assumptions, because Alaska local bases/caps vary. Remove source-period
general sales using uniform 0.07479120784589662, derived from unrounded TFJuly2024
combined rates and Census2024 populations for50states+DC. It over-removes tax on exempt purchases
including much food, conservatively reducing spending. No inflation or Alaska price-level adjustment.
No2025 shutdown weight correction applies to complete2024 reference data. The unchanged
alaska-spending.ts computes the grid; inputs pin the manifest, guide, taxability and rate evidence.
