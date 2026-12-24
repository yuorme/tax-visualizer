# P4 Northeast: 2026 collection

Issue [#415](https://github.com/yuorme/tax-visualizer/issues/415). Tax year **2026 only**.
Data class; dispatched Codex `gpt-6.1-sol`, effort `xhigh`. Review: Codex Astra, `high`.
Base `b5f5c67`; data-only review branch, for integration by #414. No Canadian baselines change.

## Layout and reproduction

Production jurisdiction YAML is under `data/us/2026/northeast/`. The region-owned source registry is
`tests/us/p4-ne/sources.json`; #414 merges its IDs into the shared `sources.yaml`. National defaults remain
the federal collector's responsibility. KFF appears here only as evidence for the local benchmark worksheet.

Packets under `tests/us/p4-ne/packets/` pin SHA-256 of retained source extracts. Run the unchanged P3a scripts:

```sh
fnm exec --using=26 node --import tsx scripts/us/derive/housing.ts tests/us/p4-ne/packets/NY-housing.json
fnm exec --using=26 node --import tsx scripts/us/derive/driving.ts tests/us/p4-ne/packets/NY-driving.json
fnm exec --using=26 node --import tsx scripts/us/derive/irs-spending.ts tests/us/p4-ne/packets/NY-irs-spending.json
fnm exec --using=26 node --import tsx scripts/us/derive/local-income.ts tests/us/p4-ne/packets/NY-local-income.json
fnm exec --using=26 node --import tsx --test tests/us/p4-ne/*.test.ts
```

Tests stage the production regional YAML and registry with P3's explicitly synthetic federal fixture in a temporary
directory and call the production loader. No synthetic federal value is proposed for production. P3a's cached IRS
and FHWA publications are reused. New publications use `fetch-source`; its generated shared index rows are excluded
to preserve ownership. Census API returned a Missing Key HTML page. Instead, selected state E001 rows from the
2025 ACS1 downloadable summary files and state/county/NYC/Yonkers rows from Vintage 2025 population CSV are retained
with original-file hashes. Full source files exceed the CLI's extract limit. Failed downloads are not evidence.
For the RI wage FAQ, `fetch-source` returned403; a direct primary-page web read succeeded. Its verbatim body is
retained with that retrieval method and no invented original-response hash. CT's oversized stillbirth chapter
and VT's collapsed credit panels use selected primary text with original-file hashes.

## New York pilot

Official [IT-2105-I 2026](https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf) supplies enacted standard deductions,
dependent exemptions, all filing-status brackets and recapture worksheet parameters, including four-decimal fraction
rounding and the flat 10.9% tax above $25 million AGI. Its schedule is an estimated fallback below $65,000 until
the final resident tax table is available. Final 2025 IT-196 itemized rules and IT-201 household credits are carried
forward, explicitly estimated. State EITC is 30% of federal EITC less household credit, refundable for full-year
residents. The enacted 2026 Empire State child credit is $1,000 under four and $500 at ages four through sixteen;
the earlier $330 amount is not used. Round federal AGI **down to whole thousands** before its phaseout: a head of
household with one three-year-old retains $1,000 at $75,001 and $75,999, then receives $983.50 at $76,000.
Private-sector wage exclusions follow the retained official cafeteria-plan memo.

IT-196's medical floor is **10%**: $20,000 expenses at $80,000 AGI gives $12,000. Its separate line40 limitation
precedes line46: thresholds are $340,700 single, $374,800 head, $408,850 joint and $204,400 separate, with a 3%
reduction capped at 80% of subject deductions. Medical, investment interest, casualty/theft, gambling losses and
the other deductions identified by lines4,14,16a,20,29,30,37 are excluded from that limitation. These final2025
parameters remain estimated carry-forwards until final2026 IT-196 appears.

Line41 Worksheet2 then prorates subtraction adjustment A and the other designated adjustments by the fraction
remaining after line40. Divide the line40 reduction by **subject** deductions, round to four decimal places,
and reduce the prorated subtraction pool by that fraction. Adjustments D, the specified part of E and the
long-term-care adjustment remain unprorated. At $500,700 federal AGI, $40,000 subject deductions and $10,000
state income tax, the reduction is $4,800 and line40 is $35,200. The ratio is0.1200, line41 is $8,800 and
**line42 is $26,400**. The dispatch's $25,200 is the unprorated counterexample; the actual round-two PR verdict
and cached official worksheet use $26,400. Continue the intervening adjustments before applying line46.

The [official PFL examples](https://paidfamilyleave.ny.gov/2026) give $2.24 weekly at $519 wages and $4.32 at $1,000.
The rate is 0.432% of gross pay per worker, annual cap $411.91. Disability is estimated employer incidence: assume
the permitted 0.5% employee charge, capped at $0.60 weekly, for 52 equal weeks. Employers may fund it instead.

The revised final 2025 IT-214 property-credit shape is carried forward. It requires taxes or rent equivalent to
exceed the FAGI share, then awards a **fixed credit table**; the older half-excess formula is not used. Retained
eligibility includes the $18,000 FAGI limit, $85,000 property limit, six months in the same residence, $450 adjusted
monthly rent limit, utility adjustments, excluded subsidies and net-of-STAR owner tax. Basic STAR itself needs a
school district and prior-year income; no extra statewide amount is asserted. Unknown facts remain coverage gaps.

The engine now files [both city returns for each household](p1180.md) and keeps this percentage as the shown benchmark.
NYC/Yonkers use the required single $75,000 gross benchmark. Subtract the shared $1,672 Section 125 premium and
$8,000 NY standard deduction: taxable income is $65,328. NY tax is
`round(586 + .054 × (65328 − 13900)) = 3363`. NYC tax is
`round(1813 + .03876 × (65328 − 50000)) − 63 − round(21 + .00228 × (65328 − 12000)) = 2201`.
Yonkers is `round(3363 × .1675) = 563`. Both school credits cite **2026 IT-2105-I page8**, without a2025 carry.
The 62 county populations
reconcile to 20,002,427. The five NYC counties total 8,584,629; Yonkers has 212,603; all other residents contribute
zero. Thus Basic is `100 × (8584629 × 2201 + 212603 × 563) / (20002427 × 75000)` percent, entirely city.
There are no overlapping taxing districts requiring older block allocation.

All 114 IRS state cells retain their **2025** 4% heading rate as an estimated pair. ACS1 2025 defaults are uninflated
survey proxies: median $470,900, annual owner taxes $33,388,878,200, owner value $2,737,130,199,700 and monthly gross
rent $1,704. The owner rate is the aggregate ratio. FHWA 2024 matches six rural/urban road classes and divides
derived light-duty miles by 12,439,380 licensed drivers; the unrounded result is retained.

Gasoline excludes general sales tax: 2026 PT-101 has 8¢ excise, 15.8¢ PBT and 0.05¢ testing, plus the carried spill
charge of 13.75¢ per barrel divided by 42. The resulting 24.17738095…¢ per gallon is estimated for the fee carry
and conversion, effective all year; federal fuel tax belongs only in `federal.yaml`. Tax Foundation's January
default is 4% state plus 4.54% weighted local = 8.54% combined; weighted values are estimated.

## Authorized New Jersey approximation

The orchestrator directs a zero local component and 6.625% combined default, both estimated. Tax Foundation's
January publication has −0.02% local and 6.60% combined, reflecting reduced-rate Urban Enterprise Zones. The model
does not apply those zones; its combined default is 0.025 percentage points higher. The shared contract is unchanged.

## Connecticut

2026 CT-1040ES supplies the AGI exemption step-down, seven brackets, 2% add-back, all recapture rows and the
personal tax-credit fractions for four filing statuses. Official initial-tax examples are $335 at $13,000 single
taxable income and $513 at $22,500 joint taxable income. The published top rate is 6.99%. Final 2025 resident
credit rules are carried forward: refundable 40% federal EITC plus $250 once for a return with a qualifying child,
and the nonrefundable $300 owner property credit with its AGI phaseout. CT-6251's 19% of adjusted federal tentative
minimum tax / 5.5% of adjusted federal AMTI cap is retained, using current federal context rather than old federal
exemption amounts. CT Paid Leave is 0.5% of FICA wages up to the shared federal Social Security base per employee.

Local zero carries the General Assembly's historical finding that municipalities lack income-tax authority.
The full primary2004 report is now cached with its original-file hash; the legal carry-forward remains estimated.
EIA's 25¢ gasoline excise omits the petroleum gross earnings tax. OP161 and Schedule A
supply its 8.1% gross-receipts rate and $3 wholesale-price cap. A conservative annual proxy includes the capped
levy: `0.25 + 3 × 0.0881 = 0.5143` dollars per gallon. The rounded effective 8.81% is `8.1% / (1 − 8.1%)`, since
separately invoiced product tax is in first-sale gross earnings. This estimated upper-bound proxy can overstate
tax at lower wholesale prices; it excludes general sales and federal tax. Other defaults follow the NY methods.

## Maine

Revised 2026 schedules and both official phaseout worksheets provide all filing-status brackets, deductions,
personal exemptions and the new 2% surcharge. The top wage rate is 7.15% plus 2% = 9.15%. Current amended
36 MRS 5219-SS and5403 override the stale revenue summary. The indexed dependent amount is **$315**, doubled
under age six, using $300 times the BLS twelve-month C-CPI-U mean ending June2025 divided by the June2023 mean,
rounded down to $5. The indexed phaseout thresholds are $102,350 single, $127,950 head, $153,500 joint and $76,750
separate, rounded down to $50, with $20 reductions for each $500 or fraction. The published2026 indexing factors
and cached BLS monthly observations support the calculations; all calculated amounts are **estimated** because
the assessor's final worksheet and its particular BLS revision vintage may differ.

Both fairness credits now use statutory indexing and downward rounding. Under65 property benefit bases are
**$2,600/$3,350/$4,150**, from $2,050/$2,650/$3,250 times1.279 rounded down to $50. The indexed senior base is
$4,200. Sales fairness bases are $155 single and $220 joint/head, plus indexed dependent additions; its income
thresholds are $26,050/$39,050/$52,100. The $500/$750/$1,000 phaseout steps and $10/$15/$20 decrements are
unindexed. Calculated tables are estimated; the enacted2026 under65 property-credit maximum is $1,500.
Rent-equivalent, income-share, utility-exclusion and separate-filer rules remain. Final2025 EITC shape is carried
forward:25% with children,50% without, including ITIN and age18 modifications.

PFML worker share assumes full permitted0.5% withholding on eligible wages up to **$184,500 per worker**. The
operative cap is collected numerically, derived from the official $922.50 capped example divided by0.005; the
SSA page was inaccessible. Official examples give $250 annual at $50,000 wages and $922.50 at $200,000 wages.
OPLA's official2022 municipal-powers analysis expressly excludes local sales/income taxes; the estimated legal
carry-forward is replayed through the local-income derivation script.

## Massachusetts

Enacted 2026 wages are taxed at 5%, plus 4% over $1,107,750 taxable income. Ordinary exemptions, the per-worker
$2,000 FICA deduction, rent deduction, federal-itemization condition for medical relief, no-tax status, low-income
credit, refundable 40% EITC and $440 child/family credit are retained. TIR 24-4 supplies the child credit; the
under13 child age test differs from the federal CTC. Employee PFML assumes full permitted 0.18% family plus 0.28%
medical withholding up to the shared Social Security base of $184,500 per worker. **Employee-funded Section125
and401(k) amounts stay in both wage bases**; employer contributions are excluded. At $75,000 gross, full employee
withholding is **$345.00** even with a $1,672 employee health premium. The shared numeric cap is supported by the
official ME capped-premium example as well as MA's Social Security cap rule.

The final 2025 charitable deduction shape is carried forward, with TIR 26-4's enacted nonconformity to the federal
nonitemizer allowance and 0.5% floor. The current MA statute adopts January2024 IRC170, whose 60% cash exception
expires before2026. Use the baseline **50%** contribution-base cap for ordinary cash gifts to public charities as
a conservative interpretive estimate, with the regulation, statute and archived IRC retained. Recheck explicit
final MA guidance; no federal0.5% floor or federal-itemization requirement is imported. Noncash gifts/special donees
need lower limits. The ordinary under65 household cannot claim the age65 circuit breaker; its official2026
parameters are nevertheless retained as unmodelled. Methuen's official FY2027 budget states that local income
taxes are prohibited; Census2024 state/local income-tax receipts reconcile to zero local collections. The
statewide legal inference and carry-forward are estimated.

## New Hampshire

The primary2024 state ACFR explicitly verifies zero tax on wages and zero general sales tax; carry-forward to2026
is estimated. RSA282-A:69 prohibits deducting employer UI contributions from employee pay. RSA21-I:100 supplies
the voluntary private-sector FMLI classification. These cached primary extracts replace all four search-index
paraphrases, which are removed. The zero mandatory worker-premium classification remains estimated; voluntary
policy premiums are excluded. Allenstown's official tax inventory and the ACFR support the estimated statewide
local-zero inference, replayed through the unchanged derivation script.

RSA 198:57 supplies the homeowner education-tax relief formula, $37,000/$47,000 income limits, $220,000 equalized
value cap and stepped award fractions. Town education rates and equalization ratios are unavailable in the
household inputs. A conservative zero award is therefore estimated; the known positive-award rule is preserved
for later support. This can overstate low-income owner burden. NH's spending fallback runs the unchanged IRS
script over all 46 positive-rate donor jurisdictions, using each 2025 IRS cell divided by its own heading rate,
weighted by Vintage 2025 Census population. It averages implied spending, not tax amounts, over 114 matching cells.

## Rhode Island

Final inflation advisory ADV 2025-22 supplies 2026 standard deductions, $5,250 exemptions, the $261,000–$290,800
phaseout in $7,450 steps and all three uniform brackets (top 5.99%). Each phaseout step removes **20%**. Exactly
$290,800 AGI retains20% of a single filer's $11,200 deduction plus $5,250 exemption, or **$3,290**; zero applies
strictly above that endpoint. The enacted high-income surtax starts in
2027 and is excluded. Current statute supplies refundable 16% federal EITC. The resident instructions and RI1040H
posted in November are visibly **draft**, and registry/evidence preserve that status. Their housing-eligibility
descriptions are estimated pending final forms; the care-credit percentage now cites current statute. Ordinary
under65 non-disabled adults
cannot claim RI1040H. Schedule use below the tax-table cutoff is an estimated fallback.

DLT's 2026 quick reference gives combined TDI/TCI at 1.1% on $100,000 per worker, derived $1,100 cap, and explicitly
zero employee UI. TCI is not charged a second time. The primary DLT FAQ excludes employee Section125 premiums
and traditional401(k) deferrals **before** applying the cap. At $75,000 gross less $1,672 and $10,000, TDI is
**$696.61**. The2026 House Fiscal Local Aid report, page62, explicitly verifies that municipalities have no
income/sales-tax authority. Its primary PDF is cached and the local zero is replayed through the derivation script.

## Vermont

IN114 explicitly labels its 2026 brackets preliminary: all four schedules are estimated, preserving published
rounded base taxes. The fall symposium supplies current standard deductions and $5,400 exemptions. Final 2025
ordinary base, 3% minimum-tax comparison above $150,000 AGI, charitable credit and 72% care-credit shape are carried
forward. Current statutes supply refundable $1,000 child credit through age six, its $20-per-$1,000-or-fraction
phaseout over $125,000 per child, and refundable EITC at 38% with children or 100% without.

The medical deduction is collected for **federal itemizers**: allowed federal medical deductions less Vermont
standard deduction and all personal exemptions, floored at zero. A single taxpayer with $30,000 allowed medical
deductions receives **$16,750** after the $7,850 standard deduction and $5,400 exemption.

The CCC guide defines the employee wage base by IRC3401 withholding wages, uncapped. Assume the employer withholds
the maximum 0.11%; mark incidence and the carry-forward estimated. JFO explicitly verifies local-income zero in
2025, carried forward. Housing statute and 2026 legislative highlights retain owner education/municipal components
and the one-time **12.5% / $3,250** renter expansion for claims filed in 2027 on 2026 income. The later $50,000 owner
circuit-breaker ceiling starts claims filed in2028; retain $47,000. The renter program now retains all14 published
county tables, eight family-size columns, and full/partial eligibility limits. Published2025 awards and limits
are carried to2026 as estimates; multiply awards by1.25 for the enacted expansion, capped at $3,250. Cells clipped
at the old $2,500 maximum become a conservative $3,125, since the original unclipped amount is unknown.

Use Census Vintage2025 county populations (total644,663), calculate each county's income phaseout, then weight
the resulting awards. The one-bedroom full-award default is **$1,739.31**, and $40,000 income yields **$737.29**;
Addison's full award is $1,655. This replaces the blanket zero renter award. Town spending/valuation and owner
bill components remain unavailable; the conservative owner default remains estimated zero. The positive owner
rule and its limits are retained for later support.

## New Jersey

2026 NJ1040ES supplies the two schedules (top 10.75%), $10,000/$20,000 gross-income filing thresholds, $1,000 adult
and $1,500 dependent exemptions, optional college-dependent exemption, and **2%**, not federal 7.5%, medical floor.
The multiply-minus schedule offsets are preserved when converting to tax at bracket floor, including published
half-dollar differences. **Every converted tax-at-floor amount in both schedules is marked estimated/derived**;
for example,$20,000×1.75%−$70=$280. Schedule use below $100,000 is an estimated tax-table fallback.
No general standard or
itemized deduction applies. TB39 confirms Section125 salary reductions are taxable NJ wages while qualifying
traditional401k deferrals are excluded. Medical deductions can include qualifying premiums taxed in NJ.

Current Treasury guidance supplies refundable 40% EITC with childless age18 eligibility. The final 2025 refundable
child credit was increased by **P.L.2026,c.26**, effective tax-year2026, to $1,250/$1,000/$750/$500/$250 in the
existing taxable-income bands. The two published-table reference expectations therefore change from $1,000/$800
to $1,250/$1,000; this is an independently verified enacted data correction, not a golden recapture.
Payroll is collected per worker: TDI 0.19% / $171,100 / $325.09, FLI 0.23% / $171,100 / $393.53, UI 0.3825% and
workforce 0.0425%, both on $44,800. The employer handbook includes elected125 and401k reductions in remuneration.

The $15,000 property deduction versus $50 credit and 18% rent equivalent are carried forward and counted once.
ANCHOR's current published payment schedule relies on2025 facts and confirms the $1,500/$1,000 owner and $450
tenant amounts. Only the same-year income/residence proxy is estimated; payment-year figures are distinguished
from tax-year2026 entitlement. The sales approximation follows the orchestrator's direction above. Census2024
state/local income-tax receipts reconcile to zero local collections. P.L.2018,c.68 authorizes an **employer**
payroll levy, not employee withholding. The inferred statewide employee-local zero is estimated and replayed.

## Pennsylvania

2026 estimated instructions verify 3.07% wages. PA includes traditional401k deferrals and excludes qualifying125
health reductions; no general standard/itemized deduction or personal exemption. Schedule SP forgiveness uses
combined spouse eligibility income where required, $6,500 unmarried / $13,000 married plus $9,500 per child, and
10-point phaseout steps per $250 or fraction. Nontaxable withholding-plan health payments are added back for
eligibility. Official published examples allow partial forgiveness through $34,250 for married/two children and
$27,750 for unmarried/two children.

The new Working Pennsylvanians refundable credit is **10% of same-year federal EITC**; the current webpage's $805
maximum is based on 2025 federal parameters and is not imposed as a 2026 cap. Employee UI is 0.07% uncapped;
the employer's $10,000 wage base does not apply. The2026 UCP36 handbook page9 chart explicitly includes
**employee-financed** cafeteria benefits in UC remuneration; traditional401(k) deferrals also remain included.
The chart is an image, so its relevant rows are visually transcribed alongside the original PDF hash. At $75,000,
employee UC is $52.50 even with those salary reductions. Ordinary under65 non-disabled non-widowed households
cannot claim PTRR; its widow/disability parameters are nevertheless retained as unmodelled. All PA local income
remains explicitly missing for its
separate collector. Sales state rate is verified against Revenue; weighted local/combined defaults use TF.

The final fuel reconciliation uses Revenue's explicit 2026 statement that the 57.6¢ gasoline rate has an additional
1.1¢ storage-tank fee. Total **58.7¢/gallon** includes ordinary gasoline. The ambiguous EIA farm-tank wording is
not used to exclude this fee. The cents total is derived and marked estimated, with full-year 2026 effective dates.

## Collection status

All nine jurisdiction files are collected. NY pilot `2b031a7` was committed/pushed first and announced in
[draft PR #444](https://github.com/yuorme/tax-visualizer/pull/444). Each subsequent state has
its own pushed `WIP #415` checkpoint. This remains a review-only draft for #414 integration, with `Refs #415`.

`tests/us/p4-ne/references.json` supplies all nine external state top wage rates (including verified NH zero) and
eleven published worksheet/table cases: CT initial tax, NY PFL, ME PFML, NJ child steps, VT child phaseout and PA
forgiveness. The tests calculate those cases independently from retained parameters. They also replay 28 pinned
P3a packets in the original review; the fix round expands this to **35**: housing, driving and spending for every
state, plus local-income defaults for all eight states owned here. All nine YAML files validate
through the production loader. The real federal file/source integration and executable engine reference suite
belong to later issues; these checks do not certify unimplemented engine formulas.

The fix-round tests include every Astra dollar example and phaseout endpoint. An independent2026 schedule
fixture supplies **202 initial-tax calculations**, two inside every operative bracket row across filing statuses,
before recapture/credits. Separate checks exercise high brackets, surtaxes, payroll exclusions and all
payroll caps at high wages. Expectations come from retained publisher schedules and documented arithmetic,
not engine captures. Fifteen scratch mutations were all killed: ME top rate, wage cap and premium rate; MA surtax
and125 inclusion; RI phaseout fraction and401(k) exclusion; NY medical floor, premature child phaseout, PFL cap
and NYC benchmark; VT medical exemption and middle threshold; CT and NJ middle rates. Each mutated file was restored.

## Unmodelled credit inventory

The [user decision on #425](https://github.com/yuorme/tax-visualizer/issues/425#issuecomment-7351952312) supersedes
the previous collection exclusion. All nine states retain 47 dependent-care and narrow-population program entries
with `modelled-at-launch: false`, `not-yet-modelled: true`, sources and a launch assumption.
These flags mean **no launch computation**; they do not imply a zero statutory award. CT and NH explicitly
inventory the absence of a general2026 dependent-care income-tax credit; MA records its replacement by the
child/family credit. Care expenses and special eligibility are assumed absent. Employer/business investment
programs, pass-through credits and other-state/part-year reconciliation remain outside this wage-household
collection; an employee's NY ECEP wage credit and CT's licensed-home-owner credit are nevertheless retained.

- **CT:** nonrefundable $2,500 stillbirth credit; enacted2026 refundable $500 per licensed family child-care home;
  prior minimum-tax credit and carryforward; senior/disabled homeowner and renter income bands and award tables.
  The OPM letter's2025-benefit limits used in2026 applications are carried as estimated2026-benefit parameters
  for2027 applications. The new family-caregiver credit begins2027 and is excluded from2026; see the cached
  [2026 legislative summary](../sources/p4-ne-fix-ct-developments.txt).
- **ME:** child-care credit at25% of federal, doubled for qualified quality child care, refundable up to $500;
  adult-dependent-care parameters and separate $500 refundable limit; $2,500 annual/$25,000 lifetime student-loan
  repayment credit with earned-income eligibility; age65/disabled-veteran property-fairness extensions, including
  the indexed $4,200 base and $2,000 maximum. Indexed dollar values remain estimated.
- **MA:** replaced dependent-care-credit inventory; $440 child/family adult-dependent extension, counted once;
  official2026 senior circuit breaker, $2,890 maximum and $77,000/$96,000/$115,000 income caps; lead, septic and
  solar residential credits;50% conservation-land donation capped at $75,000 under current statute, overriding
  the old regulation's $50,000;50% certified community investments of at least $1,000, refundable or five-year
  carryforward. Current law makes that program permanent with a $15million annual allocation from2025, overriding
  the regulation's printed2025 sunset and old allocation.
- **NH:** veterans, disabled veterans, blind and elderly property relief, including statutory minima and local
  options. The2027 increase in the standard veteran credit is explicitly excluded. No statewide award is invented
  for optional municipal choices; elderly income/asset and assessed-value conditions are preserved.
- **NY:** enacted2026 child/dependent-care expense caps of $3,000/$6,000/$7,500/$8,500/$9,000 by person count,
  earned-income limits, AGI rate formula and high-income reduction; noncustodial EITC; $200/$400 volunteer credit;
  college tuition;20% long-term-care insurance up to $1,500 with AGI below $250,000; nursing-home assessment;
  NYC dependent care and enhanced STAR. Also retained are25% solar up to $5,000;25% geothermal up to $10,000 with
  enacted2026 refundability at FAGI≤$180,000 joint or≤$90,000 other;20% historic-home rehabilitation up to $25,000
  **per taxpayer annually**, with eligible spouses allowed to allocate the credit on a joint or separate return;
  refundable lifetime $10,000 organ donation; actual nonbusiness CBD tolls for zone
  residents with NYAGI<$60,000;25% conservation-easement property taxes up to $5,000; biodiesel heating fuel up to
  20¢ per gallon; and the employee ECEP wage-credit dependency. FY2027 tax-expenditure publications supply2026
  law. Final2025 tuition/NYC care table details remain estimated carry-forwards, including published midpoint
  NYC percentage bands; actual expenses and special eligibility are never assumed.
- **NJ:** refundable dependent-care fractions50/40/30/20/10% through the five income bands, using same-year
  federal credit, with no obsolete2025 federal-dollar cap; wounded-warrior caregiver100% of qualifying disability
  compensation up to $675; senior ANCHOR supplement, Senior Freeze and StayNJ. Published payment-year2026
  benefits use2025 facts. StayNJ's2026 payment reduction and published2027 claim-year changes are distinguished
  from unpublished2026-income indexed Freeze limits. Carrying the2025 care table is estimated.
- **PA:** refundable100% of the care credit recomputed using the **2022 federal percentages** under the current
  PA conformity guidance:35% through $15,000 AGI, reduced one percentage point per $2,000 or fraction, minimum20%.
  The expense limits remain $3,000/$6,000; the federal2026 percentage increase does not flow through. Federal
  eligibility, earned-income and tax-liability requirements still apply. This is enacted static conformity,
  not an estimated carry-forward. Also retained are
  PTRR age65, widow50 and disability18 eligibility, base awards and50% supplement. Published2025 income bands,
  including the $48,110 maximum, are conservatively carried to2026 income claimed2027 and marked estimated.
- **RI:**25% of federal dependent-care credit under current statute;2026 draft age65/disabled property relief,
  maximum $715 and income cap $41,425, plus its income-share table; lead mitigation/abatement amounts $1,500/$5,000.
  The $60,350 lead-income figure is a priority criterion, not a universal eligibility ceiling. Draft2026 source
  status remains visible and related values estimated.
- **VT:**72% of federal dependent-care credit;24% of federal elderly/disabled credit; $250 veteran credit with
  its $25,000–$30,000 phaseout;10% qualified VSAC529 contributions with $2,500 per-taxpayer/beneficiary base;
  and24% of the federal ScheduleJ farm-income-averaging reduction. Current statutes and Taxes guidance are cached.

## Round-two corrections at12bcf37

The [Astra high verdict](https://github.com/yuorme/tax-visualizer/pull/444#issuecomment-7353821104) identifies
seven further data corrections. Every example now has a targeted test; all seven new tests fail on the old data.

- NY line41 uses the prorated subtraction described above. Tests independently calculate lines40/41/42 as
  $35,200/$8,800/$26,400, exercise the four-decimal rounding and use subject deductions as the denominator.
- PA's frozen2022 percentages give **$600** at $60,000 AGI, $3,000 eligible expenses and one qualifying child
  with sufficient federal liability. Boundary checks cover $15,000/$15,001 and $43,000/$43,001. The cached
  PA OBBBA conformity guidance overrides an assumption that the actual2026 federal credit flows through;
  the2022 IRS Form2441 rate table is retained as the incorporated parameter source.
- NH RSA72:29-a II gives an optional municipal surviving-spouse service-death credit of $701–$2,000 for2026.
  The $2,500 maximum starts **April1,2027**, and is explicitly excluded from this tax-year2026 file.
- ME adult dependent care first removes bills included in federal Form2441 line3, **then** caps the remaining
  expense base at $3,000/$6,000. One adult with $6,000 bills and $3,000 used federally retains **$3,000**.
  Current36MRS5218-A supplies the rule; the final2025 worksheet confirms the order. Its old federal percentage
  table is not imported as a2026 parameter. The official www3 host supplied the PDF after www returned403.
- NY IT237's $25,000 annual limit is **per taxpayer**, excluding prior-year carryover, rather than per home or
  joint return. The published $200,000 rehabilitation example produces $40,000 credit, which eligible spouses
  may split into **$24,000 and $16,000**. Specific final2025 IT237 instructions supersede the report's shorthand
  per-residence wording; carrying these allocation details to2026 is explicitly estimated.
- NYC Worksheet2 allocates the state care credit by under-four qualifying expenses over total qualifying
  expenses, rounds to four decimals and caps the fraction at1 before applying the city percentage. At $20,000
  AGI with equal care expenses for children aged two and eight, the city award is **75% of half the state credit**,
  or37.5% overall. Age four, zero-expense and all-under-four cases are covered. This worksheet is a2025 carry.
- Remove married-filing-separately from `ma-child-family-adult-extension`, `ma-senior-circuit-breaker` and
  `me-fairness-age-disability-extension`. MA circuit-breaker eligibility includes full-year and **part-year**
  residents. These metadata corrections preserve the existing unmodelled flags and launch exclusions.

No contract, derivation script, engine or existing golden changes are needed. The 47 credit inventory entries
and35 pinned derivation packets remain intact; these corrections do not activate additional launch behavior.

Every derived default is estimated: ACS1 2025 survey proxies and owner aggregate ratios, FHWA 2024 light-duty
travel per licensed driver, 2025 IRS cells/heading pairs and NH's weighted fallback, TF January local/combined
sales snapshots, and NYC/Yonkers benchmark/population weighting. Additional estimates are the carried resident
deduction/credit/AMT rules described by state above; tax-schedule fallbacks below table cutoffs; VT preliminary
brackets; RI draft descriptions; full permitted employer-to-worker premium incidence; ME statutory indexing and
shared SS-cap derivation; dated EIA fuel snapshot timing; CT capped petroleum levy; MA cash-charity interpretation;
NJ converted bracket floors, UEZ and ANCHOR household-year approximations; inferred/carried local zeros; the
unmodelled-credit carry-forwards above; VT's county renter weighting and NH/VT conservative zero owner awards.
Their derivations are in each evidence envelope. RI/PA payroll exclusions are now sourced, without gross-base proxies.

Unresolved sources/inputs:

- PA local income is intentionally specialist-owned and missing here. Every other owned state has a reproduced
  local default; legal sources, inferred statewide coverage and carry-forwards are distinguished in evidence.
- NH town education-tax rate/equalization ratio and VT owner town/bill components. Known rules
  are retained, with estimated zero owner awards until those inputs are supplied. NY STAR district/prior-income amount
  is not asserted; unknown prior residence, utility/subsidy and net-bill facts remain limitations.
- Final VT rate schedule, final RI resident forms, and final resident tables/2026 confirmations for marked
  carry-forwards. MA's static-Code cash-gift cap needs explicit final guidance. VT county2026 final eligibility
  tables and unclipped old maximum-award cells remain estimated from the last published tables.
- No standalone official worked wage-tax case was located for MA, NH or RI. Their published top rates (including
  NH zero) are retained; do not describe independent hypothetical calculations as publisher-worked examples.
- Final2026 confirmations/indexed thresholds for unmodelled credits flagged as carry-forwards; no future indexed
  amount is silently labelled enacted. The original NH HTTP403 gaps are resolved with primary ACFR/statute extracts.

No whole tax rule needs a contract change. Program parameters preserve the known shapes, and authorized estimates
handle scalar/geographic defaults. Missing household facts limit application; they are not labelled exact coverage.
Do not publish PA local income or unresolved owner relief as verified complete estimates.

## Validation and year diff

`npm ci` used the exact lockfile under Node26. The round-two **`npm run check` passed**: lint, typecheck,
**12,859 tests**, build and browser checks. All **27 regional tests** pass, including all 35 derivation packets,
202 operative bracket calculations and seven new tests that fail on the previous data and pass after correction.
The browser run covered 38 pages and 321 states, 28 contrast scans and 4 full accessibility scans, using the
required macOS process permission. Existing checks, launch exclusions and locked goldens are unchanged.

`npm run year-diff -- 2026` completed successfully, reporting:

```text
387 values changed from 2025 to 2026 (29 over 15%), 21 amounts suspiciously unchanged,
27 added, 17 removed, 4 replaced. 788 unchanged values opted out.
```

That script reads **Canadian** `data/years/2025` and `data/years/2026`; every flagged value is an existing Canadian
baseline outside this branch. The ownership diff confirms none changed. There is no 2025 US production year to
compare. Regional loader validation, source-pinned derivation replays and independent publisher cases are the US
checks here. Existing golden inputs, expectations, tolerances and files are untouched.
