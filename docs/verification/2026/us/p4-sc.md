# P4-sc: South Central 2026 inputs

Issue [#418](https://github.com/yuorme/tax-visualizer/issues/418). Data collection, 2026 only.
Dispatch: Codex `gpt-6.1-sol`, effort `xhigh`; reviewer assigned Codex Astra, `high`.
All eight jurisdictions are collected, with estimates and remaining publication gaps recorded below.
Texas was delivered first as a separately committed pilot. The orchestrator resolved dependent-care scope on #425.

The regional YAML files use the merged P3 contract without changing formulas or schema.
Source records live in `tests/us/p4-sc/sources.yaml` for #414 to merge into its owned national registry.
The regional test copies the production collection into a temporary year, supplies the existing synthetic
national fixture strictly as loader scaffolding, merges the registries, and calls the production `loadYear`.
It does not claim the synthetic national fixture is production data.

## Texas pilot

The [Texas government](https://www.texas.gov/business-taxes/taxes) verifies no personal state income tax.
The [Comptroller field guide](https://comptroller.texas.gov/transparency/revenue/docs/96-1774.pdf)
explicitly confirms both state and local income taxes are absent. The schedule therefore uses `verified-zero`;
base, income credits and federal-tax subtraction are inapplicable. Single $75,000 and joint $200,000 wage
cases each owe $0 state/local income tax. These are independent applications of a published zero, not official
worked return examples: Texas has no individual income-tax return or positive official return example.
The guide's publication vintage is December 2025, corrected in the registry and evidence after checking its
cover and PDF metadata. Its legal descriptions are read together with the current Texas government tax page;
the source's publication year is not relabelled as 2026.

TWC's handbook says employers pay unemployment contributions; workers do not. Its current leave guidance
confirms no mandatory private-sector paid leave. Voluntary group family leave insurance is outside the mandatory
employee contribution scope. The payroll zero retains the earlier UI handbook with an explicit estimate flag.
No separate under-65 statewide income-tax owner/renter circuit-breaker is applied. Local property exemptions
are reflected in ACS paid taxes and are not claimed again as a credit.

The statutory sales component is 6.25%. The Tax Foundation January 1 publication gives local 1.95% and combined
8.20%; both population-weighted components are estimates. The Comptroller gasoline levy is $0.20/US gallon for
the full year. EIA January and July sheets agree on $0.20 and no additional per-gallon tax. The workbook lists
a separate delivery charge varying by load; it supplies no per-gallon consumer amount, so none is invented.

## Shared default derivations and estimates

Each jurisdiction retains the complete 19 income bands by six IRS family groups (114 cells). The 2025 IRS cells
and their own positive heading rate are carried forward together, marked estimated. For Texas, the first cell
is $388 at 6.25%. At $75,000 single, $809 / 0.0625 = $12,944 annual pretax spending.
No current combined rate is substituted for the IRS heading rate.

ACS 2025 one-year totals use E001, not M001 or mortgage-only subsets. Texas's median value is $318,100,
monthly gross rent $1,515, aggregate owner taxes $36,455,740,200 and aggregate value $2,927,719,252,700.
The effective rate is 36,455,740,200 / 2,927,719,252,700 = 0.012451924878514155.
All housing inputs are 2026 survey proxies marked estimated, with no inflation adjustment.
The public API requires a key. Public table-based summary files supply identical published estimates.
`fetch-source` was used where possible; the two aggregate files exceed its 250 KB limit, so the cached extracts
select state rows and retain each original response's SHA-256. The combined housing extract pins all four tables.
The EIA XLSX is decoded as ZIP/XML because `fetch-source` does not parse spreadsheets; original response hash,
worksheet names, cells, dates and footnotes are retained.

FHWA uses the existing 2024 VM-2, VM-4 and DL-201 cached publications. Group the displayed VM-2 cells into six
rural/urban classes and multiply each by its own passenger-car plus light-truck share. Texas's six million-mile
inputs are 20,267; 40,398; 22,032; 58,820; 120,779; 46,164. Shares are 64.40%, 79.45%, 85.19%, 87.89%,
92.29%, 93.79%. The resulting light-duty numerator divided by 19,543,658 licensed drivers gives
13,834.578588102595 miles per driver per year. The unrounded result is retained. This estimate includes visitor
travel; it is a resident-driver proxy rather than observed resident household mileage.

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
publishes individual Dependent Care Credit code 44. Federal AGI must be no more than $50,000; the credit is
25% of the federal dependent-care credit actually claimed, limited to Mississippi income-tax liability.
The source is cached as `p4-sc-ms-faq.txt`, paragraphs around lines 340–344.

The [orchestrator decision on #425](https://github.com/yuorme/tax-visualizer/issues/425) explicitly excludes
federal/state dependent-care credits from launch scope: assume no qualifying care expenses. Mississippi's
parameters are retained as unused; the common-case zero credit and its assumptions are marked estimated.
Other narrow eligibility facts absent from the contract use documented common-case assumptions. The collector
does not alter the household contract. Only an unexpressible whole core rule requires stopping.

Published Mississippi 2025 cases are preserved in `p4-sc-ms-general.txt`, including the $572 single
and $1,892 combined examples; they must not be relabelled as 2026 results. The 2026 rate is 4% above $10,000.
Louisiana's 2026 withholding multiplier is 3.09%, while its statutory liability rate is 3%; the withholding
multiplier must not become a tax schedule. Arkansas's legislative handbook reports a retroactive 2026 3.7%
top rate; the earlier 3.9% withholding formula must not be used as enacted annual liability.

### Mississippi

The current DOR table enacts 4% above $10,000 taxable income in 2026. Standard deductions are $2,300 single,
$3,400 head of family and $4,600 joint; personal exemptions are $6,000, $8,000 and $12,000, plus $1,500 per
dependent. Combined returns can allocate deductions/exemptions and compute each spouse's schedule separately.
Itemization follows the federal Schedule A worksheet with state income/in-lieu taxes removed; the 7.5% medical
floor and filing instructions are carried forward from 2025, flagged estimated. Fixed statutory amounts are
not inflated. No qualifying care, specialized adoption, allocated charitable-credit or disabled/veteran facts
are assumed. Local wage-tax default is an estimated zero based on the DOR inventory; no statutory statewide
prohibition is claimed. Existing homestead relief remains in the ACS paid-tax proxy, with no second credit.
Gasoline has contiguous periods: January–June $0.214 and July–December $0.244 per gallon, each including the
$0.004 environmental fee. The coastal three-county seawall levy is outside this statewide component.
The statutory general sales rate is 7%; January Tax Foundation combined default is 7.06%.

### Oklahoma

Enacted 68 OS 2355(D) has four marginal rates: 0%, 2.5%, 3.5%, 4.5%. Single/separate thresholds are
$3,750, $4,900 and $7,200; joint/head-of-household thresholds double. The final FY2026 OTC report confirms
the top rate, $6,350/$9,350/$12,700 standard deductions and $1,000 per exemption. Federal/state deduction
elections must match. Itemization removes state/local income or sales taxes and caps the remaining amount at
$17,000, except medical and charitable amounts. Developer-edition filing instructions are marked draft;
their otherwise unconfirmed filing parameters are estimates pending the final resident packet.

The nonrefundable child credit is 5% of federal CTC plus ACTC at federal AGI no more than $100,000.
The competing 20% care credit is retained unused under #425. The refundable EITC is 5% of a federal EITC
computed using frozen 2020 rules, not 5% of the 2026 federal result. IRS Revenue Procedure 2019-44 supplies
the 2020 maxima, phaseout thresholds and investment-income ceiling. The formula approximation is flagged
estimated because it does not reproduce the archived federal $50-band EITC table dollar for dollar.
The $40-per-qualified-exemption refundable sales credit uses current Form 538-S, with $20,000 household
income limit or $50,000 with a dependent. Assume no TANF, incarceration, disability or income outside the
filing unit. Current federal/OK EITC is a conservative proxy for EITC received in the claim year, which the
contract does not record. The wage-tax county/city zero is an estimated inventory inference.
Gasoline is 19 cents excise plus a one-cent storage fee throughout 2026; general sales is 4.5%, combined 9.06%.

### Louisiana

The enacted flat tax is 3%, with no dependent exemption after the 2025 reform. DOR's 2026 estimated-tax
worksheet supplies $12,875 single/separate and $25,750 joint/head-of-household standard deductions.
Those equal the 2025 amounts multiplied by 1.03; they remain explicitly estimated pending the annual return.
The 3.09% withholding multiplier is not used as an annual tax rate. The resident base starts with federal AGI
and allows the state standard deduction plus excess federal medical deduction over the federal standard
amount, only when federal itemization is elected. It does not deduct ordinary mortgage interest or charity.
The medical shape is carried forward from the revised 2025 instructions and marked estimated.

The refundable EITC is 5% of the current allowed federal EITC, confirmed by the IRS 2026 state-credit listing.
Assume no dependent-care expenses, school-readiness employment, specialized tuition/homeschool expenses,
certified fortified-roof spending or narrow investment/occupation credit facts. These are explicit coverage
assumptions; no new contract input is invented. The constitutional political-subdivision prohibition verifies
zero local income tax. Homestead relief remains in ACS paid taxes without a second deduction.
Gasoline is 20 cents excise + 0.125 cent inspection + 0.8 cent storage fee = 20.925 cents per gallon all year.
General sales is 5%; the January 1 combined estimate is 10.11%, rather than the later midyear 10.13%.

### Tennessee

Tennessee's wage schedule and county/city income components are
verified zero under Article II, section 28 of the current constitution and DOR's Hall tax guidance.
The constitutional source is the current consolidated text, not merely a proposal. Direct PDF downloads
returned 403; the cached selected passage comes from the official PDF's web extraction and claims no response
hash. SJR0001 separately preserves the legislative text. Payroll uses DOL's 2023 employee UI inventory
carried forward and CRS's September 2026 disability/PFML inventory. The CRS report is an official publication
retrieved through EveryCRSReport because Congress.gov direct downloads returned 403. There is no TN mandatory
employee contribution. Housing relief requires elderly/disability/veteran facts outside the launch model.
Gasoline is $0.26 excise + $0.01 special privilege + $0.004 environmental assurance = $0.274 per gallon.
Both EIA 2026 dates agree. Sales is 7% state + 2.61% weighted local = 9.61% January 1 default.
As with Texas, there is no positive official wage-tax worked return; published zero supplies the reference.

The required Canadian `year-diff` reports 387 changes, 21 suspiciously unchanged, 27 additions, 17 removals
and four replacements in existing Canadian data. It never reads US files; no Canadian data changed here.

The reference packet records published top wage rates separately from independent worked applications.
Default tests check pinned extracts, all 114 IRS cells through regeneration, selected external values and loader
source resolution. No existing golden is recaptured or changed; no engine behavior is added in this data issue.
The initial Texas/Tennessee checkpoint passed its full check. The final eight-jurisdiction validation below
supersedes that pilot checkpoint. No national fixture is presented as production federal data.

### Arkansas

Act 2 enacts a 3.7% top rate retroactive to January 1, 2026. Preserve the ordinary five brackets through
$94,700, the separate two-bracket high-income schedule, and all 29 $100 transition adjustment bands through
$97,600. The 2026 estimated-tax worksheet supplies $2,470 standard deduction per taxpayer and $29 personal
credits; head of household receives $58 before dependent credits. Compare joint and separately computed spouses.
State itemization is independent of federal election; carry the 2025 resident filing shape as estimated.

The five complete 2025 annual low-income tables and the $60 additional credit are carried forward as estimates.
The 2026 withholding low-income tables retain the single $14,643 zero threshold and $17,500 ceiling: the
implicit carry-forward indexing is zero. No final 2026 annual low-income table or separate official inflation
factor was located. This is a publication gap, not a claim that the 2025 tables are enacted 2026 parameters.
The ordinary annual tax-table approximation uses the published withholding $100 midpoint convention and is
estimated. The official Gary withholding example is $496 gross annual tax, $438 after two $29 exemptions,
and $36.50 monthly; it is retained as a withholding reference, not an annual-return example.

Act 96 verifies zero local income tax. Homestead relief is already present in ACS paid taxes; retain the
2026 assessment credit increase to $675 in the source inventory without subtracting the full credit again.
Assume no care expenses, political contributions, adoption or certified disability entitlements.
Gasoline is 24.7 cents plus 0.3 cent environmental fee; the statewide non-border rate is used, and the
October continuation is estimated. General sales is 6.5%, January combined default 9.46%.
The three derivation CLIs and production loader passed at this jurisdiction checkpoint.

### Alabama

The 2026 estimated-tax worksheet confirms 2%, 4%, 5% brackets. Joint thresholds double; head of family uses
single thresholds. The January 2026 employer booklet corroborates sliding standard deductions and exemptions;
the separate-filer deduction falls by $88 per $250 income band, not $87.50. Annual state itemization and the
federal-liability deduction are carried from 2025 and estimated. Federal subtraction uses net liability after
the listed refundable credits, floors at zero, and excludes withholding and payroll tax. Medical itemization
has a 4% state-AGI floor. Assume no qualified overtime, vehicle-loan interest or narrow credit entitlement.
The enacted 2026–2028 overtime deduction cap is retained as unused; ordinary gross wage input does not identify it.

The local script uses all 67 Census counties and current place parts. The League's uncertified survey is a
secondary fallback because no official comprehensive rate inventory was found. Official Opelika 1% and
Irondale 0.5% supersede old survey information. The scan of Irondale ordinance 2024-12 was visually checked;
its source extract contains a manual transcription. Beaverton/Notasulga rates could not be sourced: impute
the survey's common 1% rate, explicitly estimated. The remainder is inferred untaxed, not legally verified zero.
Macon's 1% county tax applies outside the already taxed municipalities; assume current Tuskegee, Shorter and
Notasulga boundaries approximate the 2019 exclusion. Annexation overlaps are a documented geographic estimate.
Official SB418 text was obtained through a Bama Politics PDF mirror after the legislature's old URLs failed.
The 2026 state audit corroborates that Macon still collects this levy. Countywide income-tax zeros elsewhere
are inventory assumptions. These estimates require local review before treating the default as comprehensive.

General sales is 4%, January combined default 9.46%. Gasoline is 30 cents excise plus a one-cent storage fee;
the two-cent inspection fee only applies to excise-exempt sales and is not added a second time.
The four derivation CLIs and production loader passed. No Canadian golden changed.

### Kentucky

Final TY2026 KY-1345 publishes 3.5%, $3,360 standard deduction and family-credit thresholds of $15,960,
$21,640, $27,320 and $33,000. KRS 141.066 supplies the credit bands, including 124–127%, 127–130% and
130–133% intervals. Threshold ratios above 100% use the contract's multiplier unit. Carry 2025 deduction
elections as estimated; jointly filed spouses have one standard deduction, while separately computed spouses
can each claim one. State itemization is independent of federal election. Medical and property taxes are not
deductible; the final 2026 conformity update restricts mortgage interest to the principal residence.
Care credit is retained unused at 20%; assume no tuition, narrow investment or occupational credit entitlement.

The local packet reconciles all 120 counties to Census 2025 population 4,606,864. KACo's complete county
survey is a secondary fallback; USDA NFC and official Kenton/Campbell schedules supply major-city rates,
county caps, Boone's capped $25 fee and Campbell's three fees. Ashland's 2026 increase is 2.375%.
Fayette's 2.25% and resident Jefferson's 2.2% consolidated levies appear once, under county.
Official exclusions apply in Madison, McCracken, Hardin and Warren. Boyle explicitly stacks with Danville.
Warren's 0.5% school levy is assigned once to the county component in both city and county areas;
assuming all residents lie in that school district is an estimate
because independent-school overlap blocks were not obtained.

Individual rates for the other incorporated places could not all be sourced. They use 2%, the median of
the nine published NFC city rates, as an explicitly conservative estimate, not a verified city rate.
Other interlocal credits, school boundaries and suburban Jefferson additions remain unverified; no additional
credit or levy is assumed. Elsmere's county-guide 1.25% is carried through the year; a reported July change
needs an official notice. The local defaults are review estimates, with the full population retained.
No OH/PA local data is included. These gaps do not require a contract change under the #425 decision.

Gasoline is normally 25 cents plus 1.4-cent storage fee, reduced to 16.4 cents statewide May 11–June 10.
The governor's June 9 notice extends the reduction only in 33 named communities through June 30.
Their mutually exclusive county/place parts contain 1,081,666 of 4,606,864 residents. For June 11–30 use
26.4 minus 10 times that population share = 24.052055715124215 cents, estimated equal purchases per resident.
This corrects the EIA note's compressed statewide description. July resumes the frozen 26.4-cent total.
General sales and the January combined default are both 6%. All four derivation CLIs and the loader passed.

### Reference review and integration handoff

The 17 regional tests validate all eight files with the production loader and independently check the official
2026 AL, AR and KY withholding cases. Withholding examples are labelled; federal withholding in Alabama's
worked example does not replace net federal liability in its annual-return subtraction. Mississippi's 2025
published cases are retained with separately calculated 2026 adaptations, never relabelled as publisher results.
Louisiana's $75,000 single application is explicitly independent. Published top state wage rates are checked for
all eight, including TX/TN zeros. Combined federal/state marginal references belong to #414's integration.

Two publisher discrepancies remain visible. Kentucky's monthly example correctly gives $104.65; its separate
biweekly example prints $47 although $1,247.40 / 26 = $47.976923..., so that inconsistent result is not adopted.
Oklahoma's draft joint worksheet starts $95,000 taxable income at $3,845, while enacted brackets give
$3,845.50. Use conservative nearest-dollar $3,846 and flag the discrepancy as estimated pending the final packet.
Oklahoma's below-$95,000 annual table uses a flagged $50-midpoint approximation pending the final table.

No whole core rule is unexpressible in P3. Missing individual eligibility facts use the #425 assumptions.
Final annual indexed/filing publications remain outstanding for LA and parts of AR/OK. AL/KY local inventory,
overlap and geography estimates above remain the principal review questions. The source registry stays in the
owned test directory for #414; no national registry, contract, derivation script or existing golden is changed.

The first final smoke run timed out while locating `table.cmp` after a 375 px tooltip interaction in unchanged
`tests/e2e/responsive.mjs:215`. The build uses only `loadCanadaBuild`; this branch does not change its UI,
build or smoke code. The unchanged responsive shard then passed: six pages, 145 states, 28 contrast scans
and four full axe scans. The complete check was rerun, without changing any assertion or tolerance.

Final `fnm exec --using=26 npm run check` passed: lint, typecheck, 12,849 tests, build, inventory and smoke.
Browser coverage was 38 pages, 321 states, 28 contrast scans and four full axe scans, including 375/430 px
and desktop, light/dark; smoke completed in 288.4 seconds. All 26 derivation CLI invocations passed.
The latest 17 regional tests, typecheck and Markdown checks passed again after assigning Warren's school
levy consistently to county; its combined local default remained 1.7295051166332094%.
Evidence compaction in AL/AR was checked to preserve identical parsed values while keeping YAML alias groups
below the loader's safety limit. The required Canadian year-diff was rerun with the same unchanged output.

Handoff: all eight jurisdiction checkpoints are pushed on `feat/418-us-data-south-central`, with Texas first.
Draft PR [#443](https://github.com/yuorme/tax-visualizer/pull/443) uses `Refs #418`, remains for review only,
and leaves national integration/source-registry consolidation to #414. Independent Astra `high` review is pending.
