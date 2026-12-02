# P4-MW: 2026 Midwest data

Issue [#416](https://github.com/yuorme/tax-visualizer/issues/416). Regional review collection for #414 integration.
Collector: Codex `gpt-6.1-sol`, effort `xhigh`; class Data. Assigned review: Codex Astra, effort `high`.
Owned paths: `data/us/2026/midwest/`, `tests/us/p4-mw/`, this note, and `p4-mw-` source extracts.
Tax year 2026 only. No engine formulas, existing goldens, contract, or derivation scripts are changed.

The regional source registry is `tests/us/p4-mw/sources.yaml`; #414 must merge it into the national registry.
Tests use the production loader with the existing synthetic federal fixture solely to validate this region.
Passing this validation does not establish implemented engine coverage.

## Iowa

Enacted flat rate 3.8%; federal taxable income and its standard/itemized deduction election are the starting point.
The $13,000/$19,500/$26,000 deductions in the 2026 withholding publication are payroll allowances, not annual-return
deductions. Iowa's $40 single/separate and $80 joint/HOH personal credits, plus $40 per dependent, are verified in
2026 statute. Final 2025 instructions supply carried annual rules: refundable 15% federal-EITC match; nonsingle
alternate tax at 4.3% of net income above $13,500; single after-credit tax capped at net income above $9,000.
Separate returns combine spouses for alternate tax, then allocate by net-income shares rounded to 0.1 percentage
point. Ordinary wage net income reconstructs federal deductions; Section 125 premiums are not deducted twice.
Dependent-care credits are not computed at launch; their parameters and other deferred personal credits are
retained below. No education, adoption or volunteer expenses are assumed in the launch estimate.

The 2025 DOR surtax PDF has 738 county/district rows. Column-position reconstruction separates the six 1% county
EMS taxes from school surtaxes, whose rates reconcile across county lines. Carry only the county EMS rates to
2026, estimated. School rates now use the certified FY2027 Aid and Levy workbook for calendar tax year 2026
under Iowa Code 257.21: instructional-support, educational-improvement and voted-PPEL percentages are summed.
All 324 districts match; 105 rates differ from the reviewed carry-forward packet.
The school component belongs only to the contract's city line, EMS only to county. Benchmark state tax is
($75,000 - $16,100) × 3.8% - $40 = $2,198.20 before refundable EITC. Verified zero school rates remain explicit.
All 99 counties and current county-specific incorporated-place populations use Census Vintage 2025 controls.
Actual 2020 Census blocks split school overlaps within each current place and county remainder. NCES administrative
IDs and DOR tax IDs are joined by district name; documented 2023 Algona/Lu Verne and Southeast Valley mergers are
crosswalked. Decatur City's changed place code is joined by name. Nashua's two current Floyd County residents use
its actual zero-population 2020 blocks to identify its single school district. No artificial block IDs are used.
The compact source extract retains county/place/school totals and the original archive hash; inputs retain actual
block IDs and populations. Boundary changes after this crosswalk, including later district reorganizations, remain
an estimated older-geography proxy, not a claim of complete 2026 boundary coverage. The dissolved Orient–Macksburg
district is removed. Its 185 nonzero 2020 blocks are assigned using actual block internal points and the official
2026–27 DOE boundary layer: 168 blocks/1,171 older residents to Nodaway Valley and 17 blocks/82 to Winterset.
Current county/place population controls remain unchanged; county EMS remains separate. The regenerated Basic
local default is 0.09697616166896253% of gross. The block-as-unit successor join is explicitly estimated.

No additional ordinary employee payroll charge is identified by the sourced inventories. No general annual-return
housing credit applies in the ordinary under-65 nondisabled scope; property-bill homestead relief is already in ACS.
EIA's gasoline column is 30 cents per gallon in both snapshots, held through 2026; distinct E15+ rates are not used.

## Shared defaults and evidence

IRS final 2025 annual tax cells and their printed heading rates are carried together to 2026, estimated.
Every state has the complete income/family grid. Inclusive upper bounds subtract one from the printed exclusive
endpoint; family size six includes larger families. Spending is not inferred using 2026 combined sales rates.

Tax Foundation January 1, 2026 state, weighted local, and combined rates retain their printed precision.
The local component and annual combined-rate default are estimated. Rounding means the published combined rate
can differ from the sum of the printed components. Statutory state rates are checked against state publications.

ACS 2025 one-year housing uses B25077 median value, B25064 gross rent, and B25090/B25082 aggregate owner taxes/value.
All are 2026 proxies without inflation adjustments. Public Census summary files replace the key-protected API.
Four source extracts retain original headers, state rows, URLs and original-download hashes. Their composite is
pinned in housing derivation inputs. FHWA 2024 VM-2, VM-4 and DL-201 share one vintage. VM-2 other arterials sum
freeways, other principal arterials and minor arterials; other roads sum collectors and local roads.
VM-4 passenger-car plus light-truck shares are applied separately to each of six classes before dividing by drivers.
These are resident proxies, including visitors' travel. The unmodified P3a CLIs generate all three defaults.

EIA January and July 2026 sheets retain cell coordinates and footnotes in extracts from the original XLSX.
The general sales/use-tax portion is removed. State effective dates override a conflicting EIA snapshot.
Federal fuel tax, premiums, fuel efficiency, and unit conversions belong to the federal collector.

Worker payroll zeros combine DOL unemployment financing and the CRS mandatory leave/disability inventory.
The latter is a 2025 publication carried forward, explicitly estimated, rather than a claim of a 2026 law census.
Employer UI and voluntary benefits are excluded. Minnesota paid leave is separately sourced for 2026.

## Illinois

Published 2026 4.95% rate and $2,925 personal/dependent exemptions; entire exemption is disallowed above
$250,000 federal AGI ($500,000 joint). Federal AGI is the wage-household starting point, without standard/itemized
deductions. The 20% federal EITC match and 40% Illinois-EITC child credit are carried from final 2025 guidance;
2026 tentative final vendor instructions confirm continuing eligibility, including childless filers age 18+
and qualifying children under 12. Draft evidence is estimated. Valid tax identification, US residence and no
credit disallowance are common-case assumptions. Property credit is nonrefundable, 5% of eligible principal-home
tax paid, with the same AGI ceiling. The annual owner bill is a steady-state paid-tax proxy for this credit.
Education expenses are not household inputs; assume no eligible out-of-pocket school expenses.

Verified local income zero: 2026 legislative Tax Handbook, personal income tax chapter, printed page 76/PDF 84.
Direct downloads were blocked; the short publisher excerpt was retrieved through web search, without a fabricated hash.
Gasoline is 48.3 cents excise plus 0.3 cents storage tank and 0.8 cents environmental fee: 49.4 cents per gallon.
The state's suspension of its scheduled July indexation supersedes EIA's stale 49.6-cent July excise entry.
Local fuel taxes are excluded as in the EIA state schedule. The general prepaid sales tax is removed.

The IL-700-T webpage's Mary example says $8.38 weekly withholding at $300 wages and allowances 2+1.
Its printed 2026 formula instead gives $8.33. This is retained as a publisher inconsistency, not used as proof
of annual resident liability. Reference tests will distinguish independently calculated annual cases from
publisher withholding examples; no engine snapshot is represented as independent verification.

## Indiana

Published 2026 state rate 2.95%; $1,000 personal/dependent allowance and $1,500 additional qualifying-child
allowance. Final 2025 resident instructions supply the carried 10% refundable federal-EITC match and principal-home
deductions: eligible rent capped at $3,000 and owner tax at $2,500 (half for separate returns).
Assume ordinary taxable private housing. A qualifying age-zero dependent establishes birth in 2026 and receives
the $3,000 first-year additional child exemption instead of $1,500, plus the basic $1,000 dependent exemption.
For older children, do not infer first-time claiming or adoption; honor the supplied full-time-student status.
Adoption and Lake County credits are retained as deferred entries because their extra eligibility facts are absent.
Annual housing payments are steady-state proxies for the paid amounts required by the resident form.

The local script joins all 92 DOR county schedules to Census Vintage 2025 counties, including every resident.
Benchmark base: $75,000 gross minus $1,000 exemption, with no other elective adjustments. Each county is a single
area; no city levy is duplicated. Boone alone is marked changed since January in October's DOR notice.
The official CY2026 certified local-income report supplies Boone's 1.7000% earlier rate; DOR supplies 1.71%
from October 1. Separate periods prorate benchmark wages by days.
Other rates are unmarked in the October table and therefore unchanged since January.
Gasoline excluding its general-sales-equivalent use tax is 37 cents January 1–May 5, then 1 cent May 6–December 4.
DOR Notice 45 overrides EIA snapshots: excise is suspended while the 1-cent inspection fee remains. December 5–31
uses scheduled resumption at 38 cents, explicitly projected as of December 2; an extension would require an update.

## Ohio

Enacted 2026 schedule: zero through $26,050 taxable nonbusiness income; above that, $332 plus 2.75% of excess.
Exemption amounts are $2,400/$2,150/$1,900 by MAGI tier, disallowed at $500,000 MAGI; 2026 draft table evidence
is estimated. Credits include $20 per exemption below $30,000 taxable income; the two-earner joint credit
(20%/15%/10%/5% tiers, $650 cap, each earner at least $500, MAGI below $500,000); and nonrefundable EITC at
30% of federal credit. Ordering follows the cited statutes. Eligible unreimbursed medical expenses retain the
7.5% federal-AGI floor; pre-tax payroll premiums are excluded. Local income stays explicitly missing for #420.
Gasoline is 38.5 cents through October 3, then $0.0001 per gallon under enacted HB 519's holiday through year-end.
The department's October 2 release prints an inconsistent cent unit; its consumer page and legislative analysis
specify 0.01 cent, equal to $0.0001. Direct page retrieval failed; an indexed publisher transcription accompanies
the normally fetched official release. This unit resolution is marked estimated, with the source limitation.
The draft publisher's worked exemption case is $75,000 MAGI, joint couple plus one dependent: $6,450 exemptions.

## South Dakota

The official July 2026 sales/use guide verifies no personal income tax and inventories municipal sales taxes.
State wage income and local income are available zero. Individualized elderly/disability property relief is
outside the under-65 nondisabled wage-household scope. State sales rate is 4.2%; gasoline is 28-cent excise
plus 2-cent tank inspection fee, or 30 cents per gallon. Both EIA snapshots agree.

## Kansas

Official 2026 estimated-tax schedules retain 5.2%/5.58% brackets at $23,000 nonjoint/$46,000 joint and
standard deductions of $3,605 single, $6,180 head of household, $8,240 joint, and $4,120 separate.
Exemptions: $9,160 nonjoint/$18,320 joint plus $2,320 per dependent; head of household also gets the
additional $2,320 in Notice 25-07. The $11,480 head-of-household total is explicitly derived as $9,160 + $2,320.
A qualifying age-zero dependent receives both the ordinary $2,320 and the additional newborn $2,320 exemption.
State itemization can be chosen independently of federal and includes
supported mortgage interest, charity, property tax without the federal SALT dollar cap, and medical above 7.5% AGI.
The final 2025 nonindexed deduction rules and 17% refundable EITC match are estimated carry-forwards.
The resident form requires its 50-dollar tax table through $100,000 inclusive. At $100,000 single, the printed
$99,951–$100,000 row gives $5,491; bracket arithmetic alone would give $5,492.60 and is not the return result.
The bracket-only reference moves to $100,050 ($5,495.39). One listed ITIN dependent disqualifies the entire Kansas
EITC even when another child qualifies federally; checking only the federally counted EITC children is insufficient.
Kansas DOR explicitly says local jurisdictions cannot impose income tax. Gasoline: 25.03 cents per gallon,
including environmental assurance and inspection fees, excluding local tax. Individualized K-40H property-refund
programs remain outside the first-release property-relief scope, rather than being presented as generic renter credits.

## North Dakota

Published 2026 ND-1ES brackets: 0%, 1.95%, 2.5%, with filing-status-specific thresholds. Federal taxable income
is the starting point, preserving federal deduction elections. No state EITC is invented.
The 2026 marriage-credit worksheet was not located: the 2025 worksheet's $81,036 joint-income threshold,
$47,550 lower-earner eligibility cutoff, and $312 maximum are projected by the ratio 49,575/48,475 of the published
2026/2025 single zero-band thresholds, rounded to dollars. This is explicitly an index proxy, not a published
official factor or enacted 2026 credit amount. Replace the three projected values together with the final worksheet.
The worksheet deduction is separately stored as half the federal joint standard deduction: $32,200 / 2 = $16,100.
The eligibility cutoff is not a deduction. At $70,000 wages per spouse, taxable income is $107,800; $487.50 joint
tax less $168.675 combined single tax rounds to the projected $319 maximum credit. A joint return alone is
insufficient; the income eligibility thresholds still apply.
Local income zero is an estimated inference from the state's comprehensive January 2026 local-tax inventory.
Gasoline is 23 cents plus 0.025-cent inspection fee, or 23.025 cents per gallon. Individualized property-bill
credits are not reapplied through the income return.

## Nebraska

Final 2026 schedule has a 4.55% top rate; retain each published base tax rather than recomputing its cent rounding.
Standard deductions are $8,850 single/separate, $12,950 head of household, and $17,700 joint.
Final 2026 Form 1040N verifies the $176 nonrefundable personal/dependent credit and 10% refundable federal-EITC match.
Final 2025 deduction-election instructions are carried forward: federal standard requires Nebraska standard;
federal itemizers can choose Nebraska standard or federal itemized less state/local income taxes.
When state AGI additions are below $5,000, the statutory cap limits state tax after nonrefundable credits to
federal tax before credits. Local income zero is explicitly an estimated inventory inference.
Form PTC refunds 100% of eligible community-college property taxes paid. The total-bill household input lacks
that component; default its eligible share to zero, conservatively estimated, pending a parcel-specific amount.
The positive statutory rule is retained. Gasoline is 31.8-cent excise plus 0.9-cent petroleum-release fee.

## Wisconsin

Final 2026 resident instructions and estimated-tax schedules provide brackets, $700 personal/dependent exemptions,
and the sliding standard deduction. The complete published standard-deduction table is transcribed as numeric inputs;
do not substitute the continuous estimated-payment formula for the final return's lookup amounts. Subtract
qualifying after-tax employee medical premiums before the sliding-standard-deduction lookup, excluding pretax,
employer-paid, federally deducted and otherwise reimbursed amounts. At $50,000 AGI and $5,000 eligible premiums,
single standard deduction is $10,944 and taxable income after the $700 exemption is $33,356.
The 5% itemized-deduction credit excludes state/local taxes and applies only to eligible expenses above the state
standard deduction. The joint two-earner credit is 3% of the lesser qualified earnings, limited to $16,000/$480.
Refundable EITC matches are 4%/11%/34% with one/two/three-or-more children; there is no childless match.
School property credit uses the published owner/renter tables and a combined $300 cap ($150 for separate returns).
Refundable homestead credit is available to working adults, with household income below $24,680 after the $500
dependent deduction. Its complete income-reduction and credit tables are numeric inputs, including low-dollar bands.
The two finite upper sentinels are derived `Number.MAX_SAFE_INTEGER` values, explicitly estimated; they are not
published eligibility limits. Statutory income and tax maxima govern eligibility.
Traditional 401(k) contributions are added back to homestead household resources. Assume taxable private housing,
no assistance or veterans credit, and heat included in rent (conservative 20% rent equivalent), all estimated.
Local income is prohibited by Wisconsin statute. Gasoline is 30.9-cent excise plus 2-cent inspection fee.

## Minnesota

The final inflation bulletin supplies 2026 brackets, standard deductions, $5,300 dependent exemption and phaseout
thresholds, and child/working-credit amounts. Resident forms and their algorithms remain vendor final drafts;
their rules are marked estimated. State itemization is independent of federal, excludes income/sales tax, caps
property tax at $10,000 ($5,000 separate), uses a 10% medical floor and reduces itemized charitable gifts by 1% of
AGI, floored at zero. Thus $5,000 gifts at $100,000 AGI contribute $4,000. Standard and ordinary itemized deductions
have the 3%/10% AGI reduction, capped at 80%; protected medical expenses are treated by the itemized worksheet.
Nonitemizers' charitable subtraction applies the draft worksheet's 1% AGI reduction, then $500, then 50%.
State AMT is 6.75%, with its own exemptions and phaseout; mortgage interest is not an M1MT subtraction.
Child credit is $1,800 per qualifying child under 18, not the federal under-17 definition. Working credit is 4%
of earnings capped at $9,690, with additional amounts for qualifying older children. They phase out together.
Assume no prior-year advances/minimum-credit base and ordinary eligibility. Use the supplied full-time-student
field: age 18 qualifies for the older-child credit without enrollment; ages 19–23 require student status.
Otherwise qualifying older children may have an ITIN; one child can add $1,020. Identification is independent
of federal EITC eligibility. Marriage credit is joint-only and retains the lookup-cell midpoint rule below
$125,000 lesser-spouse earnings and direct formula above.
The publisher's worked example produces a $9 credit; the final inflation bulletin supersedes a draft MFS bracket typo.

Renter credit uses 17% of qualifying rent, its income/copay/cap rows and dependent subtraction. Household annual rent
proxies a CRP; no assistance, special housing or CRP line-A adjustment is assumed. The dependent subtractions derive
from $5,300 times the statutory cumulative multipliers. When rent constituting tax is at least $2,500, use actual
household income and rent-tax in the worksheet, rather than income-band midpoints. At $50,000 income and $18,000
annual rent, rent-tax is $3,060 and the refund is ($3,060 - 2% × $50,000) × 65% = $1,339; midpoint income would
incorrectly give $1,326. Individualized homeowner refunds remain outside launch scope.
Paid Leave charges the maximum 0.44% employee share on covered wages up to $185,000 per worker ($814 maximum).
The cap is the rounded Social Security limit. Covered wages include both cafeteria contributions and 401(k) deferrals,
as the statute and DEED reportable-wages guidance specify. Small-employer classification does not alter that maximum
employee share. Local income is zero under the statute and official inventory. Gasoline is 32.7 cents including
inspection, plus the 2-cent cleanup fee specifically activated July–October by DOR. That notice overrides EIA's
snapshot omission; November–December reverts to 32.7 cents. Special-fuel dealer payment lags do not apply to gasoline.

## Michigan

Treasury's published 2026 rate/exemption are 4.25%/$5,900, independently checked against USDA's official payroll
formula; those annual parameters are not applied only from USDA's withholding-system implementation date.
Federal AGI starts the wage base, with no ordinary standard/itemized deduction. Final 2025 resident guidance
supplies the carried 30% refundable federal-EITC match. No special deduction facts are assumed.
The 2026 homestead worksheet was not located. Index 2025 taxable-value ceiling $165,400, phaseout start $62,500
and maximum $1,900 by BLS annual CPI-U 321.943/313.689, rounding each to nearest $100 under MCL 206.520.
Results are $169,800/$64,100/$1,900, explicitly projections. The $1,000 phaseout step remains nonindexed.
The ordinary credit is 60% of eligible owner tax or 23% rent less 3.2% household resources, with cap and phaseout.
Qualified retirement deferrals remain excluded under MCL 206.508(4); premiums are not subtracted twice.
Taxable/capped property value is absent, so estimate it conservatively as 50% of market value (new-owner case).
Existing owners' capped values can be lower. Qualifying rent uses the annual-rent proxy.

Local derivation includes all 24 cities and all untaxed residents, with Vintage 2025 county-specific city parts.
Grand Rapids' official comparison gives rates and distinct exemptions; its Saginaw row is stale.
Saginaw's own final 2025 instructions override it with 1.5% and $750, carried forward estimated.
The benchmark lives/works in the same city, with one exemption and no elective adjustments or intercity credit.
Current inventory rates are carried across the year, explicitly estimated. Gasoline is 52.4-cent excise plus
1-cent environmental fee, with fuel sales tax removed effective January 1, 2026.

## Missouri

The official 2026 estimated return gives the 0% through $1,348 schedule and 4.7% top rate above $9,436.
Retain published integer base taxes, rather than summing unrounded marginal slices. Its published examples
give $60 at $4,000 taxable income and $398 at $12,300, after whole-dollar form rounding.
2026 standard deductions are $16,100 single/separate, $24,150 head of household, and $32,200 combined.
Final 2025 annual instructions provide the carried $1,400 head-of-household exemption and deduction elections.
A combined return splits spouses' AGI, allocates total deductions by whole-percent AGI shares, taxes each spouse
separately, then sums. It does not simply divide the joint standard deduction equally.
Itemizers add employee Social Security and Medicare to federal itemized deductions and remove net state income
tax while retaining eligible city earnings tax; the MO-A proportional SALT worksheet governs capped deductions.
The federal-income-tax deduction uses combined Missouri AGI bands and 35%/25%/15%/5%/0%, capped at $5,000
($10,000 combined). Eligible federal tax is after credits and subtracts EITC/ACTC, not withholding or FICA.
The nonrefundable working-family credit is 20% of federal EITC, after other credits, excluding married filing
separately. The unpublished 2026 investment
ceiling does not affect the supported wage-only, zero-investment assumption; no amount is invented.
Age/disability/veteran property credits remain outside ordinary working-age coverage.

Kansas City and St. Louis each publish a 1% resident earnings levy. County-specific Vintage 2025 city parts
and all remaining county residents feed the unmodified local script. Live/work location is the same at the benchmark;
no intercity credit applies. Current city rates are annual carry-forward estimates. Gasoline totals 29.99 cents,
including 0.49-cent fees. Kansas City direct downloads were blocked; a short publisher web extract is retained.
Every untaxed area now cites the statewide DOR inventory, rather than Kansas City's own schedule. Regeneration
preserves Missouri's 0.1274792717247204% Basic local default.

## Deferred credit collection: user decision on #425

The user decision on [#425](https://github.com/yuorme/tax-visualizer/issues/425) supersedes the earlier instruction
to omit dependent-care/narrow-population credit data. All twelve files retain sourced program entries with
`program: deferred-credit-parameters` and `params.not-yet-modelled: true`. These entries do not expand launch
engine coverage. Direct household dependent-care inventory zeros exclude employer/provider business credits.
The inventory concerns personal household income/return credits; corporate, investment and business pass-through
awards in the agency catalogs are not wage-household credits. A program requiring agency certification records
that condition rather than assuming approval or awarding a launch benefit.

| State | Deferred personal-credit parameters retained |
| --- | --- |
| IL | Direct-care zero; K–12 education; emergency volunteer |
| IN | Direct-care zero; adoption; Indiana529; ABLE; elderly; college gifts; Lake County residence |
| MI | Direct-care zero; home heating; farmland-preservation agreement |
| OH | Dependent care; senior; retirement; displaced-worker training; home school; scholarship gifts; tuition |
| WI | Dependent care; 2026 stillbirth; blind-worker transport; veteran/survivor property tax; historic personal home |
| IA | Dependent care; early development; tuition/textbooks; volunteers; elderly/blind; adoption |
| KS | Dependent care; adoption; homestead; SAFESR; stillbirth and disabled-veteran exemptions |
| MN | Dependent care; long-term care; past military; combat service; stillbirth; student loan; K–12; teacher; 529 |
| MO | Direct-care zero; 2026 property relief; shared care; accessibility; survivor; adoption; donations; disaster |
| NE | Dependent care; elderly/disabled; stillbirth; blighted home; support worker; water filter; child care; adoption |
| ND | Direct-care zero; family care; endowment/planned gift; education gifts; adoption; pregnancy-help gifts |
| SD | Direct-care zero; elderly/disabled refund |

Nebraska also retains contributor, caregiver, staff/provider readiness and emergency-volunteer entries. Missouri
donation entries distinguish the new 2026 zero-cost-adoption donor credit from adoptive-parent expenses, and retain
Champion for Children and food-pantry limits. Enacted Missouri 2026 property relief is $1,550 owner/$1,055 renter
with new household-income ceilings; the older DOR property page is superseded by current section 135.030.
Wisconsin's 2026 dependent-care form has $10,000/$20,000 expense caps and a 50%–20% rate with a second phaseout
above $150,000 joint/$75,000 others. Minnesota's M1CD retains its own 35%–20% table and $65,610 phaseout start;
the PDF title metadata says 2025, but its body, year identifier and dated final-draft watermark specify 2026.
Nebraska's refundable direct-care match is 100% through $22,000, declining ten percentage points per $1,000 or
fraction to $29,000; above that threshold the nonrefundable match is 25%. The state statute controls these rates.

New deferred estimates/gaps are recorded in their datum evidence: final-2025 Indiana nonindexed credits; Michigan
heating dollar cells indexed by official BLS annual CPI-U 321.943/313.689, nearest dollar, and a carried 60% funding
factor pending the 2026 appropriation/form; Missouri adoption maximum indexed from $10,616 by that same ratio;
Nebraska readiness staff amounts indexed by statutory August CPI-U 323.976/314.796, nearest dollar, pending final
certification; South Dakota 2026 refund income ceilings projected from the prior-tax-year limits by annual CPI-U,
with the final refund schedule/appropriation not located. None is represented as an enacted 2026 amount.
Minnesota vendor final-draft credit rules remain explicitly estimated. Kansas's DOR-authored November 2026
conference presentation supplies final $44,431 homestead and $25,968 SAFESR ceilings; hosting by KSCPA does not
change its Department of Revenue authorship. The final 2026 Kansas refund booklet URL still returns 404.

Michigan's 6% state sales rate now cites Treasury RAB 2026-11. Treasury HTML and BLS August CPI downloads returned
403, so short official search-index extracts identify those access limitations without asserting download hashes.
Cached publisher whitespace remains intact. The earlier clean-whitespace statement concerned the then-uncommitted
diff; `git diff --check origin/main...37ec705` reports 42 warnings in retained publisher extracts. It is not a clean
whole-branch whitespace check, and source bytes are not normalized to manufacture that result.

## Verification and integration handoff

The production loader validates all 12 state files with this region's registry. The federal P3 fixture is used
only as a schema harness; national federal figures and KFF premiums remain #414's responsibility. Forty pinned
inputs replay the unmodified IRS spending, ACS housing, FHWA driving and local-income CLIs. Iowa's large block
input uses `.json.fixture` to preserve the existing Biome file-size policy without changing repository configuration;
it remains ordinary JSON accepted directly by the CLI. Equal evidence objects are shared with bounded YAML anchors;
round-trip parsing verifies that this changes representation only.

References check published top state wage rates for every state, including South Dakota's zero, apart from federal,
payroll, local and credit withdrawal. Tax Foundation's annual compilation independently agrees on all twelve top
rates. Its North Dakota thresholds still show the older $48,475/$244,825 single bands; the official 2026 ND-1ES
schedule supplies $49,575/$250,400 and controls. The suite also checks independent arithmetic against each schedule,
Missouri's $60/$398 examples, Wisconsin's $1,079 tax-table example, Minnesota's $9 marriage-credit example,
Ohio's $6,450 exemption example, and Iowa's $59.26 withholding example. Withholding examples are not annual taxes.
Illinois's inconsistent Mary example remains a documented publisher discrepancy rather than a locked expectation.
Engine behavior goldens belong to the later P6/P7 implementations; no existing golden expectations are changed.

`npm run year-diff -- 2026` succeeds, but the script reads only Canadian `data/years/`, not this new US collection.
Its existing comparison reports 387 changes, 21 suspicious unchanged amounts, 27 additions, 17 removals and four
replacements. None comes from this branch: no Canadian data changed and there is no 2025 US collection to compare.
These existing Canadian flags are outside this issue's ownership, so they are not edited or presented as US checks.

Outstanding evidence assumptions are explicit in each datum: final-2025 annual rules carried forward; OH draft
exemptions and IL tentative credit instructions; projected MI homestead and ND marriage amounts; older demographic,
spending and driving proxies; local population weighting and IA boundaries; NE community-college share defaulting
to zero; and the scheduled IN December 5 fuel resumption. Source-fetch gaps are the Ohio holiday consumer page and
Kansas City direct forms, both with retained publisher extracts. No whole core rule is blocked by the contract.
Parcel-specific NE credit allocation, MI taxable-value ratio, eligibility facts absent from the household contract,
and future locality/rate updates remain estimates for review. Ohio local income remains exclusively #420's work.

Fix round against Astra's verdict on `37ec705`: `npm run check` passed with 12,859 tests and the complete browser
smoke (40 pages, 323 states, 28 contrast scans, four full axe scans). The 27 regional tests include 15 review
regressions, the production loader, all 40 pinned derivations and the 77 deferred entries across twelve states.
The staged fix-round whitespace check passes. No existing golden expectation or other region changed.
