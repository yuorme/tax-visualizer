# P4-sc: South Central 2026 inputs

Issue [#418](https://github.com/yuorme/tax-visualizer/issues/418). Data collection, 2026 only. Dispatch: Codex
`gpt-6.1-sol`, effort `xhigh`; reviewer assigned Codex Astra, `high`. All eight jurisdictions are collected, with
estimates and remaining publication gaps recorded below. Texas was delivered first as a separately committed pilot.
The #425 launch assumption is no care expenses. The subsequent standing rule retains unused credits as sourced
program entries in every jurisdiction.

The regional YAML files use the merged P3 contract without changing formulas or schema. Source records live in
`tests/us/p4-sc/sources.yaml` for #414 to merge into its owned national registry. The regional test copies the
production collection into a temporary year, supplies the existing synthetic national fixture strictly as loader
scaffolding, merges the registries, and calls the production `loadYear`. It does not claim the synthetic national
fixture is production data.

## Texas pilot

The [Texas government](https://www.texas.gov/business-taxes/taxes) verifies no personal state income tax. The
[Comptroller field guide](https://comptroller.texas.gov/transparency/revenue/docs/96-1774.pdf) explicitly confirms
both state and local income taxes are absent. The schedule therefore uses `verified-zero`; base and federal-tax
subtraction are inapplicable; unused credit records retain absence/eligibility evidence. Single $75,000 and joint
$200,000 wage cases each owe $0 state/local income tax. These are independent applications of a published zero, not
official worked return examples: Texas has no individual income-tax return or positive official return example. The
guide's publication vintage is December 2025, corrected in the registry and evidence after checking its cover and
PDF metadata. Its legal descriptions are read together with the current Texas government tax page; the source's
publication year is not relabelled as 2026.

TWC's handbook says employers pay unemployment contributions; workers do not. Its current leave guidance confirms no
mandatory private-sector paid leave. Voluntary group family leave insurance is outside the mandatory employee
contribution scope. The payroll zero retains the earlier UI handbook with an explicit estimate flag. No separate
under-65 statewide income-tax owner/renter circuit-breaker is applied. Local property exemptions are reflected in
ACS paid taxes and are not claimed again as a credit.

The statutory sales component is 6.25%. The Tax Foundation January 1 publication gives local 1.95% and combined
8.20%; both population-weighted components are estimates. The Comptroller gasoline levy is $0.20/US gallon for the
full year. EIA January and July sheets agree on $0.20 and no additional per-gallon tax. The workbook lists a
separate delivery charge varying by load; it supplies no per-gallon consumer amount, so none is invented.

## Shared default derivations and estimates

Each jurisdiction retains the complete 19 income bands by six IRS family groups (114 cells). The 2025 IRS cells and
their own positive heading rate are carried forward together, marked estimated. For Texas, the first cell is $388 at
6.25%. At $75,000 single, $809 / 0.0625 = $12,944 annual pretax spending. No current combined rate is substituted
for the IRS heading rate.

ACS 2025 one-year totals use E001, not M001 or mortgage-only subsets. Texas's median value is $318,100, monthly
gross rent $1,515, aggregate owner taxes $36,455,740,200 and aggregate value $2,927,719,252,700. The effective rate
is 36,455,740,200 / 2,927,719,252,700 = 0.012451924878514155. All housing inputs are 2026 survey proxies marked
estimated, with no inflation adjustment. The public API requires a key. Public table-based summary files supply
identical published estimates. `fetch-source` was used where possible; the two aggregate files exceed its 250 KB
limit, so the cached extracts select state rows and retain each original response's SHA-256. The combined housing
extract pins all four tables. The EIA XLSX is decoded as ZIP/XML because `fetch-source` does not parse spreadsheets;
original response hash, worksheet names, cells, dates and footnotes are retained.

FHWA uses the existing 2024 VM-2, VM-4 and DL-201 cached publications. Group the displayed VM-2 cells into six
rural/urban classes and multiply each by its own passenger-car plus light-truck share. Texas's six million-mile
inputs are 20,267; 40,398; 22,032; 58,820; 120,779; 46,164. Shares are 64.40%, 79.45%, 85.19%, 87.89%, 92.29%,
93.79%. The resulting light-duty numerator divided by 19,543,658 licensed drivers gives 13,834.578588102595 miles
per driver per year. The unrounded result is retained. This estimate includes visitor travel; it is a
resident-driver proxy rather than observed resident household mileage.

Run the supplied scripts on each retained packet, without editing the scripts:

```sh
fnm exec --using=26 node --import tsx scripts/us/derive/housing.ts tests/us/p4-sc/packets/TX-housing.json
fnm exec --using=26 node --import tsx scripts/us/derive/driving.ts tests/us/p4-sc/packets/TX-driving.json
fnm exec --using=26 node --import tsx scripts/us/derive/irs-spending.ts tests/us/p4-sc/packets/TX-spending.json
```

National premiums, Section 125 treatment, retirement defaults and limits, conversion factors, driving efficiency,
federal gasoline and federal deduction rules remain owned by #414. Regional files do not duplicate them.

## Validation and remaining work

### Launch coverage: dependent-care credits

The [Mississippi DOR FAQ](https://www.dor.ms.gov/individual/individual-income-tax-frequently-asked-questions)
publishes individual Dependent Care Credit code 44. Federal AGI must be no more than $50,000; the credit is 25% of
the federal dependent-care credit actually claimed, limited to Mississippi income-tax liability. The source is
cached as `p4-sc-ms-faq.txt`, paragraphs around lines 340–344.

The [orchestrator decision on #425](https://github.com/yuorme/tax-visualizer/issues/425) explicitly excludes
federal/state dependent-care credits from launch scope: assume no qualifying care expenses. Mississippi's parameters
are retained as unused; the common-case zero credit and its assumptions are marked estimated. All eight
jurisdictions now retain dependent-care and narrow-population credit records with `not-yet-modelled: true`, `unused:
true`, sources and a launch exclusion. AL/TN/TX record the absence of an individual care income-tax credit. Other
narrow eligibility facts use documented common-case assumptions. The collector does not alter the household
contract. Only an unexpressible whole core rule requires stopping.

Published Mississippi 2025 cases are preserved in `p4-sc-ms-general.txt`, including the $572 single and $1,892
combined examples; they must not be relabelled as 2026 results. The 2026 rate is 4% above $10,000. Louisiana's 2026
withholding multiplier is 3.09%, while its statutory liability rate is 3%; the withholding multiplier must not
become a tax schedule. Arkansas's legislative handbook reports a retroactive 2026 3.7% top rate; the earlier 3.9%
withholding formula must not be used as enacted annual liability.

### Mississippi

The current DOR table enacts 4% above $10,000 taxable income in 2026. Standard deductions are $2,300 single, $3,400
head of family and $4,600 joint; personal exemptions are $6,000, $8,000 and $12,000, plus $1,500 per dependent.
Combined returns can allocate deductions/exemptions and compute each spouse's schedule separately. Itemization
follows the federal Schedule A worksheet with state income/in-lieu taxes removed; the 7.5% medical floor and filing
instructions are carried forward from 2025, flagged estimated. Fixed statutory amounts are not inflated. No
qualifying care, specialized adoption, allocated charitable-credit or disabled/veteran facts are assumed. Local
wage-tax default is an estimated zero based on the DOR inventory; no statutory statewide prohibition is claimed.
Existing homestead relief remains in the ACS paid-tax proxy, with no second credit. Gasoline has contiguous periods:
January–June $0.214 and July–December $0.244 per gallon, each including the $0.004 environmental fee. The coastal
three-county seawall levy is outside this statewide component. The statutory general sales rate is 7%; January Tax
Foundation combined default is 7.06%.

### Oklahoma

Enacted 68 OS 2355(D) has four marginal rates: 0%, 2.5%, 3.5%, 4.5%. Single/separate thresholds are $3,750, $4,900
and $7,200; joint/head-of-household thresholds double. The final FY 2026 OTC report confirms the top rate,
$6,350/$9,350/$12,700 standard deductions and $1,000 per exemption. Federal/state deduction elections must match.
Itemization removes state/local income or sales taxes and caps the remaining amount at $17,000, except medical and
charitable amounts. Developer-edition filing instructions are marked draft; their otherwise unconfirmed filing
parameters are estimates pending the final resident packet.

The nonrefundable child credit is 5% of federal CTC plus ACTC at federal AGI no more than $100,000. The competing
20% care credit is retained unused under #425. The refundable EITC is 5% of a federal EITC computed using frozen
2020 rules, not 5% of the 2026 federal result. IRS Revenue Procedure 2019-44 supplies the 2020 maxima, phaseout
thresholds and investment-income ceiling. The formula approximation is flagged estimated because it does not
reproduce the archived federal $50-band EITC table dollar for dollar. The $40-per-qualified-exemption refundable
sales credit uses current Form 538-S, with $20,000 household income limit or $50,000 with a dependent. Assume no
TANF, incarceration, disability or income outside the filing unit. Traditional 401(k) and IRA deferrals are excluded
from the household-income base; $21,000 wages less $2,000 traditional 401(k) is $19,000, qualifying for $40. Current
federal/OK EITC is a conservative proxy for EITC received in the claim year, which the contract does not record. The
wage-tax county/city zero is an estimated inventory inference. Gasoline is 19 cents excise plus a one-cent storage
fee throughout 2026; general sales is 4.5%, combined 9.06%.

### Louisiana

The enacted flat tax is 3%, with no dependent exemption after the 2025 reform. DOR's 2026 estimated-tax worksheet is
superseded by final [RIB26-019](https://dam.ldr.la.gov/lawspolicies/RIB%2026-019.pdf): $12,838 single/separate and
$25,676 joint/head-of-household. These are published, not estimated. At $75,000 single, taxable income is $62,162
and rounded tax before credits is $1,865. [RS47:101(A)(1)](https://www.legis.la.gov/legis/Law.aspx?d=101069) exempts
individuals not required to file a federal return from state tax. Apply that gate before refundable credits. The
under-65 independent wage-only federal filing thresholds are a sourced common-case approximation: $16,100 single,
$24,150 head, $32,200 joint, $5 separate; other federal filing triggers are not inferred. A $15,000 single wage
earner owes zero before refundable credits. IRS Revenue Procedure 2025-32 supplies the 2026 basic standard amounts;
Publication 4012 (October 2026), Chart A, independently confirms all four filing thresholds. At $28,000 wages a
head of household is above the filing threshold and owes round(($28,000 - $25,676) × 3%) = $70 before credits;
a jointly filing couple below $32,200 owes zero. The joint case at exactly $32,200 owes $196 before credits.
The 3.09% withholding multiplier is not used as an annual tax rate. The resident base starts with federal AGI and
allows the state standard deduction plus excess federal medical deduction over the federal standard amount, only
when federal itemization is elected. It does not deduct ordinary mortgage interest or charity. The medical shape is
carried forward from the revised 2025 instructions and marked estimated.

The refundable EITC is 5% of the current allowed federal EITC, confirmed by the IRS 2026 state-credit listing.
Assume no dependent-care expenses, school-readiness employment, specialized tuition/homeschool expenses, certified
fortified-roof spending or narrow investment/occupation credit facts. These are explicit coverage assumptions; no
new contract input is invented. The constitutional political-subdivision prohibition verifies zero local income tax.
Homestead relief remains in ACS paid taxes without a second deduction. Gasoline is 20 cents excise + 0.125 cent
inspection + 0.8 cent storage fee = 20.925 cents per gallon all year. General sales is 5%; the January 1 combined
estimate is 10.11%, rather than the later midyear 10.13%.

### Tennessee

Tennessee's wage schedule and county/city income components are verified zero under Article II, section 28 of the
current constitution and DOR's Hall tax guidance. The constitutional source is the current consolidated text, not
merely a proposal. Direct PDF downloads returned 403; the cached selected passage comes from the official PDF's web
extraction and claims no response hash. SJR0001 separately preserves the legislative text. Payroll uses DOL's 2023
employee UI inventory carried forward and CRS's September 2026 disability/PFML inventory. The CRS report is an
official publication retrieved through EveryCRSReport because Congress.gov direct downloads returned 403. There is
no TN mandatory employee contribution. Housing relief requires elderly/disability/veteran facts outside the launch
model. Gasoline is $0.26 excise + $0.01 special privilege + $0.004 environmental assurance = $0.274 per gallon. Both
EIA 2026 dates agree. Sales is 7% state + 2.61% weighted local = 9.61% January 1 default. As with Texas, there is no
positive official wage-tax worked return; published zero supplies the reference.

The required Canadian `year-diff` reports 387 changes, 21 suspiciously unchanged, 27 additions, 17 removals and four
replacements in existing Canadian data. It never reads US files; no Canadian data changed here.

The reference packet records published top wage rates separately from independent worked applications. Default tests
check pinned extracts, all 114 IRS cells through regeneration, selected external values and loader source
resolution. No existing golden is recaptured or changed; no engine behavior is added in this data issue. The initial
Texas/Tennessee checkpoint passed its full check. The final eight-jurisdiction validation below supersedes that
pilot checkpoint. No national fixture is presented as production federal data.

### Arkansas

Act 2 enacts a 3.7% top rate retroactive to January 1, 2026. Preserve the ordinary five brackets through $94,700,
the separate two-bracket high-income schedule, and all 29 $100 transition adjustment bands through $97,600. The 2026
estimated-tax worksheet supplies $2,470 standard deduction per taxpayer and $29 personal credits; head of household
receives $58 before dependent credits. Compare joint and separately computed spouses. State itemization is
independent of federal election; carry the 2025 resident filing shape as estimated.

The five complete 2025 annual low-income tables and the $60 additional credit are carried forward as estimates. The
2026 withholding low-income tables retain the single $14,643 zero threshold and $17,500 ceiling: the implicit
carry-forward indexing is zero. No final 2026 annual low-income table or separate official inflation factor was
located. This is a publication gap, not a claim that the 2025 tables are enacted 2026 parameters. The ordinary
annual tax-table approximation uses the published withholding $100 midpoint convention and is estimated. The
official Gary withholding example is $496 gross annual tax, $438 after two $29 exemptions, and $36.50 monthly; it is
retained as a withholding reference, not an annual-return example.

Act 96 verifies zero local income tax. Homestead relief is already present in ACS paid taxes; retain the 2026
assessment credit increase to $675 in the source inventory without subtracting the full credit again. Assume no care
expenses, political contributions, adoption or certified disability entitlements. Gasoline is 24.7 cents plus 0.3
cent environmental fee; the statewide non-border rate is used, and the October1 continuation is confirmed by the
July31 DFA fuel-rate announcement, cached as `p4-sc-ar-gas-october.txt`; the 24.7-cent excise plus 0.3-cent fee
remains 25 cents. AR3 line3 has a 10% AGI medical floor. At $80,000 AGI and $12,000 medical expenses, $4,000 is
deductible; the prior $6,000 deduction understated liability by $74 at 3.7%. The filing-shape carry remains
estimated. General sales is 6.5%, January combined default 9.46%. The three derivation CLIs and production loader
passed at this jurisdiction checkpoint.

### Alabama

The 2026 estimated-tax worksheet confirms 2%, 4%, 5% brackets. Joint thresholds double; head of family uses single
thresholds. The January 2026 employer booklet corroborates sliding standard deductions and exemptions; the
separate-filer deduction falls by $88 per $250 income band, not $87.50. Annual state itemization and the
federal-liability deduction are carried from 2025 and estimated. Federal subtraction uses net liability after the
listed refundable credits, floors at zero, and excludes withholding and payroll tax. Medical itemization has a 4%
state-AGI floor. Employee Social Security and Medicare withheld and W-2 occupational taxes are itemized deductions.
At $100,000 FICA wages, $7,650 FICA exceeds the $2,500 standard deduction by $5,150, worth $257.50 at 5%; another
$1,000 W-2 occupational tax saves $50. Property taxes alone use IRC164 limits and Alabama AGI. The IRS Schedule A
worksheet lines 7–10 apply the 30% reduction to the full $40,400 cap above $505,000 ($252,500 separate), floor the
result at $10,000, then multiply by 0.5 for separate filers (1 for other statuses) and limit it to property tax paid.
At $300,000 separate AGI and $50,000 property tax, ($40,400 - 30% × ($300,000 - $252,500)) / 2 = $13,075.
At $350,000 AGI the separate deduction is $5,575, reaching the $5,000 floor only above $353,833.33. Halving the cap
before the reduction incorrectly gave $5,950 at $300,000, overstating tax by ($13,075 - $5,950) × 5% = $356.25.
Sources include the cached worksheet, IRS corrected 2026 limits and enacted IRC164. The carried annual table has
two $50 initial bands (tax $0 and $1), then $100 bands. At $16,000 taxable single the table gives $763. Above $100,000
use published worksheet bases $4,958 single/head/separate and $4,918 joint plus 5% of excess. These annual-table
conventions are estimated 2026 carries, distinct from enacted marginal brackets. Assume no qualified overtime,
vehicle-loan interest or narrow credit entitlement. The enacted 2026–2028 overtime deduction cap is retained as
unused; ordinary gross wage input does not identify it.

The local script uses all 67 Census counties and current place parts. The League's uncertified survey is a secondary
fallback because no official comprehensive rate inventory was found. Official Opelika 1% and Irondale 0.5% supersede
old survey information. The scan of Irondale ordinance 2024-12 was visually checked; its source extract contains a
manual transcription. The appointed collector's October 2026 return confirms Beaverton 1% and Tarrant 0.5%;
Notasulga's town-hosted withholding form confirms 1%. Scanned clauses were visually checked and transcribed. Tarrant
contributes $0.41 to the statewide $75,000 benchmark. These published rates replace the two town imputations. The
remainder is inferred untaxed, not legally verified zero. Macon's 1% county tax applies outside the already taxed
municipalities; assume current Tuskegee, Shorter and Notasulga boundaries approximate the 2019 exclusion. Annexation
overlaps are a documented geographic estimate. Official SB418 text was obtained through a Bama Politics PDF mirror
after the legislature's old URLs failed. The 2026 state audit corroborates that Macon still collects this levy.
Countywide income-tax zeros elsewhere are inventory assumptions. These estimates require local review before
treating the default as comprehensive.

General sales is 4%, January combined default 9.46%. Gasoline is 30 cents excise plus a one-cent storage fee; the
two-cent inspection fee only applies to excise-exempt sales and is not added a second time. The four derivation CLIs
and production loader passed. No Canadian golden changed.

### Kentucky

Final TY 2026 KY-1345 publishes 3.5%, $3,360 standard deduction and family-credit thresholds of $15,960, $21,640,
$27,320 and $33,000. KRS 141.066 supplies the credit bands, including 124–127%, 127–130% and 130–133% intervals.
Threshold ratios above 100% use the contract's multiplier unit. Carry 2025 deduction elections as estimated; jointly
filed spouses have one standard deduction, while separately computed spouses can each claim one. State itemization
is independent of federal election. Medical and property taxes are not deductible; the final 2026 conformity update
restricts mortgage interest to the principal residence. Care credit is retained unused at 20%; assume no tuition,
narrow investment or occupational credit entitlement.

The local packet reconciles all 120 counties to Census 2025 population 4,606,864. KACo's complete county survey is a
secondary fallback; USDA NFC and official Kenton/Campbell schedules supply major-city rates, county caps, Boone's
capped $25 fee and Campbell's three fees. Ashland's 2026 increase is 2.375%. Fayette's 2.25% and resident
Jefferson's 2.2% consolidated levies appear once, under county. Official exclusions apply in Madison, McCracken,
Hardin and Warren. Boyle explicitly stacks with Danville. The KDE school schedules list eight occupational-tax
districts: Anchorage 0.75%, Jefferson 0.75%, Boone 0.5%, Cumberland 0.5%, Fayette 0.5%, Marshall 0.5%, Scott 0.5%,
Warren 0.5%. The 2026–27 release is incomplete, so missing rows do not establish zero; the 2025–26 full inventory
supplies the remaining fixed-rate carries, marked estimated. Jefferson/Anchorage school portions substitute for the
same 0.75% already in the resident 2.2%, never add another levy. The other six are county components. Boone and
Warren apply only within the named unified school district. Published 2020 PL94-171 Census blocks provide population
and SDUNI codes 00510/05730. Their shares split current 2025 place/count totals without changing those totals; the
geography and equal-purchase weighting remain estimates. The cached subset retains the ZIP response hash, field
positions and selected positive-population rows.

Collecting-authority regressions now give Georgetown 1% city +1% county +0.5% school = $1,875 at $75,000; Fayette's
school adds $375 per benchmark and $26.84 statewide; Jeffersontown city adds $750; Elsmere 1.25% January–June /1.75%
July–December gives $1,126.541095890411 city tax with uniform daily wages. Somerset's official notice sets 1.2% from
January1; Falmouth's new 1.5% starts July1. The current city FAQ/code still state La Grange 1%; an unsigned agenda
proposal for 0.75% is not treated as enacted. West Buechel's 2026 ordinance caps employee TAX LIABILITY at $50,000,
not wages at $50,000; its 1.5% gives $1,125 at the benchmark. The Simpsonville registry payroll link contains a Todd
County form; the actual Simpsonville ordinance supplies 0.5%. These scan clauses were checked visually.

`city-rate-audit.json` retains 177 named published-rate/ordinary-zero overlays and their exact publications; current
2026 county/city guides take precedence. The University of Kentucky's 2023 employer payroll list supplies 98 named
fixed-rate carries where a current municipal wage publication was unavailable. It is an official public employer
publication, not a 2026 municipal certification. Stale registered forms conflicting with that later payroll
inventory are superseded. Other places absent from both official inventories use estimated zero; Lynnview's
business-only gross-receipts licensing is not converted into a wage tax. `local-proxies.json` has no remaining 2%
imputed cities. A published 2% rate is still 2%, with its actual source. Interlocal credits and current
school/annexation geography remain assumptions; do not claim fully certified municipal coverage. All 177 audit rows
now resolve to explicit Census place IDs; the publisher's Middlesboro is Census Middlesborough, place 51924.
Its 2% levy yields $1,500 on $75,000. Clark County section 110.04 credits Winchester's $1,612.50 city fee against
the $1,125 county fee, leaving $0 county tax for wages earned wholly within the city. Form E-1 excludes Owensboro
wages from Daviess County's base, leaving only $1,335 city tax there. County remainders still owe $1,125/$750.
The Clark code extract came from the official publisher's web extraction after `fetch-source` returned HTTP 403;
it explicitly claims no original response hash. Both local components were regenerated with the unmodified script.
The independent statewide change is ($1,500 × 8,776 - $1,125 × 19,514 - $750 × 60,892) / 4,606,864 =
−$11.82111084677 at the benchmark. County falls from 1.1771697731110216% to 1.1575983249415076%; city rises from
0.48423479710763456% to 0.4880447641481202%; combined falls from 1.6614045702186562% to 1.6456430890896279%.
The 560 areas and full population 4,606,864 are retained. No OH/PA local data is included.

Gasoline is normally 25 cents plus 1.4-cent storage fee, reduced to 16.4 cents statewide May 11–June 10. The
governor's June 9 notice extends the reduction only in 33 named communities through June 30. Their mutually
exclusive county/place parts contain 1,081,666 of 4,606,864 residents. For June 11–30 use 26.4 minus 10 times that
population share = 24.052055715124215 cents, estimated equal purchases per resident. The operative May order
paragraph is now transcribed in `p4-sc-ky-gas-order.txt` with the original binary hash. This corrects the EIA note's
compressed statewide description. July resumes the frozen 26.4-cent total. General sales and the January combined
default are both 6%. All four derivation CLIs and the loader passed.

### Reference review and integration handoff

The regional tests validate all eight files with the production loader and independently check the official 2026
AL, AR and KY withholding cases. Withholding examples are labelled; federal withholding in Alabama's worked example
does not replace net federal liability in its annual-return subtraction. Mississippi's 2025 published cases are
retained with separately calculated 2026 adaptations, never relabelled as publisher results. Louisiana's $75,000
single application is explicitly independent. Published top state wage rates are checked for all eight, including
TX/TN zeros. Operative bracket arrays for every positive-tax state are separately compared with transcribed official
schedules; changing Arkansas's actual upper 3.7% bracket to 3.9% now fails both the bracket fixture and
$100,000/$1,000 liability assertions. The controlled mutation was restored. Combined federal/state marginal
references belong to #414's integration.

Two publisher discrepancies remain visible. Kentucky's monthly example correctly gives $104.65; its separate
biweekly example prints $47 although $1,247.40 / 26 = $47.976923..., so that inconsistent result is not adopted.
Oklahoma's draft joint worksheet starts $95,000 taxable income at $3,845, while enacted brackets give $3,845.50. Use
conservative nearest-dollar $3,846 and flag the discrepancy as estimated pending the final packet. Oklahoma's
below-$95,000 annual table uses a flagged $50-midpoint approximation pending the final table.

## Unused credit parameter inventory

There are 71 explicitly unused program records across the eight jurisdictions, including housing relief. Launch tax
calculations assume no qualifying expenses, donations, special employment, disability, certificate or cross-state
income. The entries preserve parameters and sources for later modelling; a stored credit is not authorization to
award it. Certificate-specific business inventories retain their forms and eligibility descriptions rather than
inventing a universal wage-household amount.

- AL: Rural physician; adoption; storm shelter; preceptor; volunteer responder; SGO donation; school transfer;
  veteran startup/employer; irrigation; other-state/certified credits; individual care absence.
- KY: Care 20% federal credit; education 25%; age65/blind $40 and Guard $20; other-state and certified credits.
- MS: Care 25% federal, AGI≤$50,000; adoption; LTC; charity/foster; pre-K; reforestation; historic; endowment;
  wildlife; transitional housing/healthcare/pregnancy/food-bank contributions; other-state/certified credits.
- AR: Frozen 2013 care 20% federal and approved early-childhood alternative;
  political/adoption/stillborn/developmental/PKU; special personal; other-state/business; $675 homestead
  assessment 2026 paid 2027.
- LA: Care; parent/director/provider/business workforce-care credits; stillborn/funeral/adoption/maternal wellness;
  firearm safety; fortified roof; other-state/certified credits.
- OK: Care 20% vs active child-credit branch; homeschool/private-school parental choice; adoption/caregiver;
  property/disaster relief; other-state/certified credits.
- TN: Elderly/disabled and veteran property-tax relief; individual care absence.
- TX: Age/disability/veteran/survivor homestead relief; individual care absence.

Fixed 2025 credit amounts carried into 2026 are estimated, with original publication vintages retained. Current
official publications override carries. Louisiana Pathways publishes the final 2026 director/teacher levels
$2,249/$2,997/$3,748/$4,495, replacing the prior CPI proxy; the program and all four amounts are published and no
longer estimated. Alabama Act 2023-418 permits scholarship donations up to 100% of liability, capped at $100,000
per individual or joint return. Louisiana RS47:297.24 requires a Louisiana sales transaction from a dealer required
to collect sales/use tax, with purchase receipts submitted with the return; it has no DPS approval condition. The
nonrefundable firearm credit has a five-year carryforward. RS47:6044 makes the fortified-roof credit nonrefundable
with a three-year carryforward. Mississippi SB3124 removes the pregnancy-resource business-only condition after
2025, including nonbusiness individual taxpayers for 2026. Each of these five records has a targeted regression;
all retain both `unused` and `not-yet-modelled` and remain excluded from launch calculations.
Alabama's school-transfer cap retains the statutory 80% annual state-average-cost formula; the final
2026 cost amount was not located. Oklahoma caregiver relief retains the annual allocation requirement rather than
assuming the full award.

## Review-fix validation and remaining questions

The earlier fix on 8398eae passed 37 regional tests, all 26 derivation CLI invocations and full `npm run check`
(12,869 tests, build, inventory, and browser smoke: 38 pages, 321 states, 28 contrast scans and four axe scans).
The controlled Arkansas 3.7%→3.9% mutation failed as intended and the original file was restored. This final fix
round adds 12 tests for the separate-filer worksheet, all four Louisiana filing thresholds, the three Kentucky
intersections and weighted change, audit resolution, and the five unused credit records. All 49 regional tests and
26 unmodified derivation CLIs pass. Eleven deliberate mutations each fail the intended assertion, including the
previously surviving joint-for-head threshold substitution; all files were restored. A semantic diff confirms
only the three intended Kentucky areas change county/city liabilities; all 560 area IDs and populations and all
other Kentucky components are preserved. No existing golden changes. Full check results are in the PR handoff comment.

No whole core rule is unexpressible in P3. The #425 common-case assumptions cover individual facts absent from the
contract. Publication gaps remain the final Arkansas annual low-income table/inflation factor, Oklahoma final
resident packet/annual tax table, Alabama school-transfer annual average-cost
cap and local 2026 confirmation for the fixed-rate carries. Kentucky 2026–27 school inventory completion, current
overlap geography and unverified interlocal credits beyond the corrected Clark/Daviess rules remain integration
questions. IRS 2025 spending, ACS 2025 housing, FHWA
2024 miles, population-weighted sales and local defaults, carried filing shapes, Oklahoma frozen 2020 EITC-table
approximation and claim-year receipts proxy remain estimates. These limitations are explicit in the data evidence.
No national registry, contract, derivation script or existing Canadian golden is changed. The Canadian year-diff
remains informational: it does not read US data.

Draft PR [#443](https://github.com/yuorme/tax-visualizer/pull/443) uses `Refs #418` and remains review-only;
#414 owns regional/national integration. Texas remains the first separate pilot commit. This round addresses
the Codex Astra (`gpt-6.2-astra`, high) request-changes verdicts on 8398eae and 9b7dd60. The integrated data PR
receives the next full review; no additional regional review round is requested for this fix.
