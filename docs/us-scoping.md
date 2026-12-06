# Comparing US states and DC in Provincial Tax Compare

Decision proposal for [issue #35][issue], 2 December 2026. Cover all 50 states, including Alaska and Hawaii, plus the
District of Columbia (DC), for 51 jurisdictions. Exclude US territories. Launch for **tax year 2026 only**.
By user decision, this US launch departs from the “latest two tax years” rule for new features in [AGENTS.md][agents].

**Keep one repo and one offline page. Give each country its own tax engine, data and editor.** A US household
can then enter wages once and compare jurisdictions in a region. Use PolicyEngine US offline to check calculations.
Pilot the editable model in California, Texas and New York. California supplies the first state–province pair.
The three states exercise employee disability contributions, untaxed wages at the state level and graduated
state income tax. Publish a jurisdiction only when its engine supports the editable household for the offered year.
[California SDI][sdi] · [Texas][tx] · [New York resident return][ny-return]

## Where the country boundary belongs

The current loader reads one federal file and a directory called `provinces`. The year schema requires exactly
13 entries and knows CPP, the Quebec system and named provincial benefit formulas. The engine already separates
bracket arithmetic from personal tax, payroll and household aggregation. The household result also carries
Canadian concepts such as dividend credits and pension splitting that a US renderer could never populate.
[Loader][loader] · [Schema][schema] · [Brackets][brackets] · [Household engine][household]

The reusable pieces are the bar layout, keyboard and touch selection, signed amounts, comparison ledger and
worker plumbing. They need extracting. Today the chart reads province flags and a Quebec marker, the worker
accepts a Canadian household, and saved links validate home and destination against province codes. The build
embeds validated years, CSS, icons, JavaScript and the calculation worker in one HTML file that opens from disk.
[Chart and ledger][app] · [Calculation jobs][jobs] · [Scenario links][links] · [Build][build]

- **A. Add country to the current model.** One release and a small first toggle. A pair can call both engines,
  but adding US filing units to the existing household, schema, worker jobs and ledger spreads country branches
  through Canadian code. Each new paired feature then carries a Canadian regression cost.
- **B. Monorepo with country modules and a shared shell.** Each country owns its rules and tests. A pair needs
  one household mapping, currency policy and ledger contract. The offline page calls both at the same revision.
- **C. Separate US repo.** Independent teams can release on different schedules or choose different licences.
  Linking two sites is cheap. To compute a pair offline, one host must bundle both engines. Without a shared
  package the teams duplicate the shell and synchronize inputs. With one they must publish versioned contracts
  and coordinate compatible releases.

Choose B as source directories inside the current build. Both countries can ship together without publishing
separate npm packages. Leave the existing Canadian files in place behind an adapter. Give the US its own
year loader, schema, engine and fixtures. Share a bracket helper only after both sets of tests establish that
the tax base, rounding and treatment of the last bracket agree.

Have each engine return country, jurisdiction, year, currency, gross wages, signed ledger entries, net tax and
coverage per entry (calculated, estimated, inapplicable or missing). The shell can select, sort and format
results. The engines own tax, credits, rates and subtotals. Keep country-specific drafts and version the scenario
link. Existing links without a country restore Canada. Keep the Canadian 148-household × 13-province goldens
and one reference suite per year. The separate 2026 US goldens cover 51 jurisdictions per shared US household.
[Test conventions][readme]

## What runs in the browser

**Hand-written rules.** Use the repo's data/formula split. Store official year-specific amounts in US YAML and
name the formula when its shape differs. Reuse US programs for common cases such as a state credit based on the
federal earned income tax credit (EITC). Give exceptional rules their own programs. Compute at the entered wages,
earner split, child ages and spending, including phase-outs. The cost is reading and testing each jurisdiction's
adjustments and credit ordering each year. “Exact” here means exact for the supported model and its inputs.
Statewide local rates and household spending, housing, mileage and premium defaults are estimates.

**PolicyEngine US.** Its Python model covers federal income tax and reports state income tax coverage for all
50 states plus DC. Local rules include NYC, Yonkers and Philadelphia.
Compare federal, state and DC outputs from a pinned release, using tax year 2026 and recording the tax unit.
Check default and user-entered rates separately. Verify each jurisdiction against its 2026 forms.
[Python package][pe] · [Nationwide coverage][pe-states] · [Local rules][pe-local]

This repo licenses code and data under MIT. PolicyEngine US uses GNU AGPL v3. Section 2 distinguishes running
the program from conveying a covered work and addresses coverage of output based on its contents. Use numerical
comparisons in a development tool. Source shipped tax rules independently from official publications and cite
Tax Foundation for the sales tax estimates.
Redistributing upstream code, a translated formula library or copied parameter files would require a separate
licence and source-distribution decision. [Repo licence][mit] · [PolicyEngine licence][agpl]

- **Precomputed households.** An upstream result table gives exact results only at the households it contains.
  Two independent pay fields make a general lookup expensive. Even one joint status × 101 pay levels per adult
  × 4 child profiles × 51 jurisdictions gives 2,081,004 rows for 2026. At 12 four-byte amounts per row,
  including rent credit, gasoline tax, employee premium and deduction, amounts alone would take 99.9 MB.
  Adding preset choices for insurance, tenure or driving would multiply the row count.
  Interpolation across an EITC table step or payroll ceiling can change both the tax and the ordering. Snapping pay
  to a row changes the household. Use precomputed households only as regression fixtures. [IRS tables][1040]
- **Reduced parameters plus executable rules (recommended).** Inline the rules and parameters needed for the
  supported household. Brackets alone cannot represent credit eligibility, recapture or refundability. Use a
  pinned PolicyEngine run to probe the US evaluator on and between thresholds and with unequal wages.
  Size the defaults separately. For illustration, 51 columns × 20 income bands × 6 family sizes × 4 bytes
  is 24,480 bytes for one dense spending grid. Another 20 four-byte scalars per column add 4,080 bytes.
  These are numeric payload estimates. Measure the actual inlined tables, schedules, metadata and compressed HTML in P1.
  A build-time exporter would also need to preserve effective dates, rounding and provenance and meet the licence
  terms. Resolve discrepancies against the published form.
- **Full engine or live service.** A hosted Python call loses offline use. A browser port would have to embed
  the runtime, dependencies, rules and data and demonstrate acceptable startup from a local file. The ordinary
  Python package needs a different runtime from the current worker.
  Tax-Calculator provides a federal income/payroll cross-check.
  NBER's TAXSIM beta documents law through 2024, short of the 2026 launch year. [PolicyEngine][pe] ·
  [Tax-Calculator][taxcalc] · [NBER TAXSIM beta][taxsim]

In the pilot, compare raw and compressed HTML bytes, cold local-file startup and edit-to-chart time against the
Canadian build on the same phone or throttled browser. Disconnect the network and change one spouse's pay by $1
at a credit boundary. Verify the ledger against the worksheet. Record the effort per jurisdiction and year, browser
timings and tax discrepancies before funding the remaining jurisdictions. Publish only those that pass
with editable inputs.

## What the US estimate includes

Canada currently adds individual federal and provincial income taxes, employee contributions and health levies,
sales tax on adjustable taxable spending, owner property tax, gasoline levies and applicable carbon charges.
It nets modelled refundable credits and benefits, including child benefits. It supports additional income types
and retirement scenarios. The scope test is a 0.1 percentage point change in a household's effective rate or
the gap between jurisdictions. Apply that test to US omissions using worked households. [Canadian scope][scope]

Call the first release **estimated yearly tax on a wage household**. Assume full-year residence and work in the
same jurisdiction, one ordinary private-sector covered job per earner and one US tax unit. Enter
each earner's gross pay before payroll deductions, filing status, ages, qualifying children and tenure. Show the
selected defaults alongside the result. The engine derives separate income, Social Security and Medicare wage bases.

For 2026, federal and Indiana returns accept senior and legally blind earners. Enter each adult's calendar age
on December 31, January 1 birthday and legal blindness. A low-income Indiana claim can also require each spouse's
Indiana residence months and prison days. Other destinations report incomplete senior coverage.
[Worked returns and state list](verification/2026/us/p672-seniors.md) · [Coverage tracker][senior-coverage]

**One household across every bar.** Resolve home value or rent, taxable spending, distance, fuel efficiency and
employee premiums once from the home jurisdiction's defaults or the household's entries. Hold those quantities
fixed across the chart. Each bar varies only the jurisdiction's rates and rules. Changing the destination or
region preserves the inputs. An actual property bill and overrides for the combined sales rate and county/city
effective income rates apply only to the home bar. Every other bar uses its own Basic rates. Changing home clears
those overrides and the bill, refreshes the defaults and keeps explicit household quantities such as spending.
[Canadian comparison scope][scope]

- **Health coverage and retirement.** At Basic assume one qualifying employer Section 125 plan for the household.
  KFF's 2026 national survey reports annual **worker** contributions of $1,672 for single and $7,471 for family
  coverage. Use single for one person, family for a covered household of two or more. Assign the premium once to
  the higher-paid earner by default. With no covered wages, assume no workplace contribution. Advanced can set
  each worker's actual contribution, including zero, and its pre-tax or after-tax treatment. Cap salary reductions
  at pay. Subtract a qualifying pre-tax premium before federal income tax, Social Security and Medicare, then
  apply each state's conformity rules. Record the employee payment separately for the pair view.
  [KFF 2026 Employer Health Benefits Survey][kff] · [IRS 2026 fringe benefit rules][fringe]
- **Deductions.** Default each worker's retirement contribution to zero. For an entered traditional 401(k)
  deferral, apply the 2026 limits and reduce income wages only. Roth deferrals use after-tax wages. Evaluate
  standard and supported itemized deductions for each jurisdiction. Choose the permitted election with the lowest
  combined federal, state and local income tax after credits and AMT. For Schedule A, first estimate state and local
  income tax paid from modelled liabilities with the state's deduction for federal income tax set to zero. For each
  candidate, use that estimate or the eligible general sales tax amount, plus deductible real property tax. Apply
  the 2026 SALT cap and MAGI phase-down. Compute federal tax, then apply the state's federal-tax deduction using
  that result. Keep the first-pass SALT input fixed. Label it estimated. Accept eligible mortgage interest,
  charitable gifts and unreimbursed medical expenses in Advanced, starting at zero. Apply the 2026 floors, caps,
  non-itemizer charitable allowance and high-income itemized limitation in the appropriate route. Exclude payroll-paid
  pre-tax premiums from medical deductions. [Schedule A][sch-a] · [IRS 2026 deductions][pub505] ·
  [IRS 2026 SALT correction][salt] · [IRS 401(k) wage treatment][retire] · [IRS deferral limits][limits]
- **Federal income tax.** Single, qualifying head of household or married filing jointly. Apply the deduction, tax
  schedule/table and applicable minimum tax. Include earned income credit (EITC), child tax credit (CTC) and
  refundable additional CTC. Reconcile refundable amounts once even when net tax is negative. [IRS
  instructions][1040] · [Minimum tax][amt]
- **State and DC income tax and credits.** Use each jurisdiction's resident form for its base, deductions,
  exemptions and filing-unit treatment. For DC, use the D-40 for individual income tax and refundable credits.
  Include material wage-household credits, including state EITC and child credits with their
  own eligibility and refundability. Record a verified zero where wage income is untaxed. [California earned
  income credit][ftb] · [DC Office of Tax and Revenue (OTR) D-40][dc-forms] · [State rate survey][tf]
- **Employee FICA.** Apply the Social Security wage cap per worker, Medicare on covered wages and Additional
  Medicare on the filing unit's excess wages. Annual liability can differ from employer withholding. Exclude
  employer contributions. [SSA wage bases][ssa] · [IRS Medicare rules][fica]
- **Other employee payroll taxes.** Inventory mandatory worker-paid contributions, including disability (SDI),
  paid family and medical leave (PFML), and unemployment or transit contributions where applicable. In Washington,
  include both PFML and the WA Cares long-term-care premium for covered workers. Apply each program's worker share,
  wage base, caps and effective dates. DC employers pay the full Paid Family Leave tax, so its contribution to the
  employee tax total is zero. [DC Department of Employment Services (DOES)][dc-pfl] · [California SDI][sdi] ·
  [Washington PFML][pfml] · [WA Cares][cares] · [Oregon transit][transit]
- **Local income tax.** Household Basic uses one estimated population-weighted effective rate for each state/DC.
  Join the revenue department's 2026 county, city and school schedules to Census resident populations. Obtain
  locally administered rates from the collecting authority. Use Vintage 2025 county/place populations until 2026
  counts arrive. For district overlaps, allocate residents to mutually exclusive areas using Census blocks and
  taxing boundaries. Count untaxed residents at zero and reconcile the denominator to the state population.
  [Census place populations][pop] · [County populations][counties] · [Census geographic relationships][geo]

  For flat wage levies, weight each area's net rate by its population share. Where bases differ, calculate local
  liability first for a documented benchmark (single worker, $75,000 gross, no dependents, lives and works in the
  same locality). Apply the actual state-tax base for surtaxes, local brackets, fixed fees and overlapping credits.
  Divide local dollars by benchmark gross wages, then weight. The engine applies the resulting average to household
  gross pay. Show the benchmark and flag levies that apply only above its income. In Household Advanced label both
  county and city fields **effective % of gross wages**. Prefill them with the respective contributions to the Basic
  figure, including any district contribution once in the documented component. Their sum must reproduce Basic.
  Opening Advanced leaves both as defaults. Editing a field replaces its component on the home bar only. Zero is
  valid. Clearing a field restores its prefill. Show both dollar amounts. Other bars retain their own Basic rates.

  The tooltip explains how to divide the annual local tax in dollars by household gross wages and multiply by 100.
  Yonkers' surcharge uses state tax, Maryland counties use taxable income, and Iowa's surtax uses state tax.
  First work out the local dollars on that base. Entering the statutory percentage as-is would apply it to gross
  wages. For example, $800 of local tax on $80,000 gross is an effective 1%. [NY][ny] · [MD][md] · [IA][ia-surtax]

  Cover MD and IN counties, OH municipalities and school districts, PA earned-income districts and Philadelphia,
  IA school/EMS surtaxes, KY occupational taxes, MI cities, Kansas City and St. Louis in MO, and NYC/Yonkers in NY.
  Review all 51 columns, including Birmingham (AL), Wilmington (DE) and Portland-area (OR) levies. Verify zero
  employee liability before recording zero. DC's county/city lines are inapplicable. Keep missing evidence distinct
  from zero. MD, IN and OH publish 2026 tables. Elsewhere record the ordinance or schedule in force for 2026.
  If a replacement table is pending, identify and flag any verified carry-forward assumption.
  [MD][md] · [IN][in-county] · [OH municipalities][oh-city] · [OH schools][oh-school] · [PA][pa] · [IA][ia-surtax] ·
  [KY][ky-local] · [MI][mi] · [MO][mo-local] · [NY][ny] · [AL][al-local] · [DE][de-local] · [OR][or-local] ·
  [DC government][dc-gov]
- **Sales tax and taxable spending.** Household Basic uses two independent inputs. The Tax Foundation published
  its January 1 combined rates on January 20, 2026. Collect the state or DC rate, population-weighted local
  component and published combined rate. Verify the statutory component and flag the weighted local estimate.
  Until the annual edition appears use the latest published vintage, marked estimated. DC's published default is 6%.
  [Tax Foundation 2026][tf-sales] · [DC OTR][dc-sales]

  For spending, select one IRS optional **state** sales tax cell using the home jurisdiction, Schedule A table income
  (AGI plus specified nontaxable income) and IRS family size. The cell is annual tax in dollars. Divide by the
  positive rate underlying that edition's cell, as a decimal, to estimate annual spending before sales tax.
  Respect uniform local taxes built into the cell rate. Each bar multiplies that shared spending by its combined rate.
  For example, a $600 cell at 5% implies $12,000 of spending. At 7.5% the engine returns $900. Advanced may
  replace spending across all bars or the combined rate on the home bar only. For itemization, calculate the allowable
  Schedule A deduction under IRS rules separately from the estimated shopper tax. [IRS optional tables][sch-a]

  As of December 2 the latest final IRS cells are for 2025. Carry forward those cells **and their 2025 heading
  rates** in the 2026 data with `estimated: true`. Replace both together when the final 2026 tables appear.
  For an Alaska home, use the BLS spending grid because Alaska has local sales taxes and no statewide table rate.
  Use the 2025 Consumer Expenditure Survey release (October 29, 2026), grouping weighted consumer units by income
  and family size. Sum Alaska-taxable categories and remove included sales tax at the source-period rate.
  Document pooled cells and mark the inferred spending estimated. For a home with neither a general sales tax nor
  an IRS cell, use an estimated population-weighted mean of IRS-implied spending for the same income and family
  size across jurisdictions with positive table rates. This keeps spending available for taxable destinations.
  A zero-rate bar always computes zero shopper tax. [IRS tables][sch-a] · [BLS release][ce] · [BLS tables][ce-tables]
- **Home.** Use the 2025 ACS one-year tables until 2026 ACS is published. For each state/DC, derive the
  effective owner rate from aggregate annual real estate taxes (B25090) divided by aggregate owner-occupied
  housing value (B25082), using totals for the same owner population. Initialize the household's value from its
  home jurisdiction's median (B25077). Each bar multiplies that same value by its own effective rate. In Home
  Advanced, an actual annual bill replaces the home bar's estimate only, including for credits. Blank restores the
  estimate and zero is valid. Changing home drops the previous home's bill.
  Apply credits once, accounting for relief already on a bill. [Census ACS housing tables][acs] · [Home inputs][home]

  Renters pay zero direct owner tax. Default monthly rent to the home jurisdiction's ACS median (B25064), annualize
  it for qualifying months and permit actual qualifying rent in Advanced. Gross rent can include utilities.
  Treat it as a proxy where qualifying rent is required. MN's credit uses qualifying rent from a Certificate
  of Rent Paid. VT usually uses county fair-market rent and family size, with actual rent relevant for subsidized
  households. Use the program's county/size schedule where known or a labelled, population-weighted estimate
  across counties. Apply the correct claim year and eligibility tests. Include only the credit in net tax.
  [Minnesota renter credit][mn-rent] · [Vermont renter credit][vt-rent] · [Vermont 2026 legislation][vt-law]
- **Driving.** Use EIA's January and July 2026 tables for each jurisdiction's gasoline taxes and fees per US gallon.
  Add the federal 18.4¢ per gallon (including the 0.1¢ storage tank fee). Separate federal and state components and
  reconcile dated changes against the state publisher, weighting by effective days for uniform annual driving.
  Use the workbook footnotes to remove any general sales tax already represented in the spending line.
  [EIA state rate workbook][fuel-book] · [EIA federal rate and definitions][eia]

  Until full-year 2026 mileage is available, use a common FHWA Highway Statistics vintage (2024 tables verified).
  Estimate light-duty miles by applying VM-4 car/light-truck shares to the corresponding VM-2 road-class miles,
  then divide by DL-201 licensed drivers. Default to one driver per adult and allow household miles to be edited.
  This resident proxy includes travel by visitors. As in Canada, initialize distance from the home jurisdiction
  and hold it fixed across comparison bars. Read the Canadian 2026 national Driving efficiency default, 9.0 L/100 km,
  a distance-weighted NRCan estimate used as a Canadian proxy for the US fleet. Advanced can replace it. The engine
  converts miles to km, computes litres at L/100 km, converts to US gallons and applies the per-gallon rates.
  Zero distance or consumption yields zero tax. [FHWA travel][vm2] · [Vehicle mix][vm4] · [Drivers][drivers] ·
  [Canadian year data][ca-year] · [NRCan passenger transport data][nrcan] · [Driving units][units]

**Defaults and overrides.** Label each input used in results **Default** or **User-entered**. For defaults, show
source, vintage, units and derivation. Mark every derived, survey-proxy or carried-forward value `estimated: true`.
Store earner and household entries separately from the home jurisdiction's bill and rate overrides in the
scenario and shared link. Restore those overrides only for their saved home and year. Switching home clears them,
including when the user later returns to that jurisdiction. Household owns sales and local income assumptions,
Home owns the bill and rent, Driving owns distance and efficiency, and Retirement owns deferrals.
Household Advanced also names the premium payer and amount.
Advanced entries still count at Basic and are named there with a **Show** action. Clearing an override restores
the applicable default. Accept finite override percentages from 0 through 100 inclusive and nonnegative monetary
inputs. Preserve explicit zero and reject invalid values on edit and restore. When a required input has neither
a source nor an override, show the subtotal and omit it from full-total rankings. The engine computes amounts,
selects deductions and returns provenance. The UI edits and formats them. [Topic levels][topics] · [Spending][editor]

**Outside the first cut.** Defer address-specific taxes, interstate commuting, moves, reciprocity, separate federal
returns, multiple tax units, self-employment, investments, pensions and special deductions for tips or overtime.
Keep individualized property relief outside the supported credit rules, item-specific purchase treatment, non-tax
transfers, copays and deductibles in the coverage inventory. Estimate material omissions for the pilot households.

## Comparing countries

**Launch with a country toggle.** Canada opens its current province chart in CAD. The US opens the region containing
the selected home jurisdiction in USD. Switching restores each country's last household and selections. A combined
64-column chart exceeds the mobile budget and implies that a difference in the two modelled totals is a tax saving.

**Start the pair view with California and a Canadian province.** Model two alternative full-year residences for
the same household. Use a profile both engines support. Enter gross wages per adult in a chosen currency. Apply the same
home value or rent, annual spending and driving inputs on both sides, expressed in the appropriate units.
The P11 engine adapter converts monetary inputs before tax, computes both matched subtotals, then converts the
results and calculates the signed difference (US minus Canada) in the display currency. P12 displays the native
results, the returned difference and the common gross-wage denominator.
For Canada, file individually and apply spouse/family rules. For the US, require explicit eligible filing status.
Canadian common-law status alone cannot select US married filing jointly. Exclude dual residence, US expatriate
filing, treaties and foreign tax credits from this relocation example. [CRA marital status][cra] · [IRS filings][1040]

The 2026 pair uses the Bank of Canada's 2026 calendar-year average, quoted in CAD per USD. As of 2 December
that rate is pending. The Bank publishes annual averages by 12:30 ET on the year's last business day
(31 December 2026). Domestic comparisons can ship earlier. Enable the pair once the published rate, year,
quotation direction, source and publication date are bundled in the offline build. PPP measures
relative purchasing power and would answer a cost-of-living question. [Bank of Canada][fx] · [OECD PPP][ppp]

Show the net tax difference only on **matched coverage**. Include income, employee payroll, shopper, gasoline
and owner taxes and agreed refundable family credits or benefits on both sides. State any unmatched levy separately.
Suppress the difference if a required row is incomplete. Show both jurisdictions' defaults, overrides and native
amounts. Apply each side's property rules to the shared home value, with any actual bill confined to the home side.
Use the common gross-wage denominator before payroll exclusions.

Show a separate **Health cost** line alongside the tax comparison, with the employee premium in native and display
currency and its Default or User-entered label. It contributes zero to tax totals, rankings, matched subtotals
and their difference. Its qualifying wage exclusion still changes US tax. Canadian public coverage has no assumed
employee insurance premium. Identify any unmodelled private coverage. Explicit Canadian health levies and employee
Medicare remain tax. [KFF][kff] · [IRS fringe benefits][fringe] · [Health Canada][health-ca] · [Canadian scope][scope]

## Choosing states and DC at 375 px

Split the Census South along division lines. South Atlantic contains eight states and DC, for nine jurisdictions.
South Central combines the East South Central and West South Central divisions. The largest group has 13 columns,
within the 15-column limit and the width already exercised by the Canadian phone chart. Verify touch, focus, negative
labels and no sideways scroll at 375 and 430 px in both themes in the pilot.
[Census regions and divisions][regions] · [Current chart-label test][chart-test]

| Picker group | Census divisions | US postal abbreviations | Count | 375 px fit |
| --- | --- | --- | ---: | --- |
| Northeast | New England, Middle Atlantic | CT MA ME NH NJ NY PA RI VT | 9 | Yes |
| Midwest | East and West North Central | IA IL IN KS MI MN MO ND NE OH SD WI | 12 | Yes |
| South Atlantic | South Atlantic | DC DE FL GA MD NC SC VA WV | 9 | Yes |
| South Central | East and West South Central | AL AR KY LA MS OK TN TX | 8 | Yes |
| West | Mountain, Pacific | AK AZ CA CO HI ID MT NM NV OR UT WA WY | 13 | Yes, same as Canada |

Put a labelled region selector beside the US chart. Changing it filters displayed bars and preserves the
household. Home and destination remain selectable nationally in the detail ledger. Keep two-letter axis labels
and full names in the jurisdiction selector, accessible names and tap/focus detail. All 51 USPS abbreviations,
including DC, are distinct from Canada Post's 13 province/territory symbols (Nebraska is NE, New Brunswick is NB).
California's CA is also Canada's country code, so store qualified IDs such as `US-CA` and `CA-ON`.
[USPS Appendix B][usps] · [Canada Post symbols][post]

After the California–province pair ships, offer **Chosen states and DC**. Save up to 13 jurisdictions across regions
per household. It answers “Texas, Florida or Washington?” directly. Defer “best of each region”. A five-bar winner
chart can hide near ties, and a change in the assumed property bill can change the winner. If revisited, label the
metric and user-supplied assumptions, compute across eligible jurisdictions, disclose missing coverage and show ties.

## 2026 evidence and proposed issues

All US pilot, data, engine and verification work below covers tax year 2026 only. Use official 2026 schedules
and worksheets. Distinguish enacted parameters from projected ones and verify effective dates. Mark provisional
assumptions `estimated: true`, document their derivation and reconcile them when final forms appear.
In the 2026 US reference suite, check the published top **wage** income tax rate for all 51 jurisdictions,
including verified zeros. Measure it apart from payroll, local tax and credit withdrawal. Cross-check against
Tax Foundation's annual compilation.
Use the 2026 IRS tax and EITC tables, revenue procedure, SSA wage base and state resident worksheets as independent
expectations.
For DC, check the top rate against OTR's rate schedule and derive worked cases from the D-40 for that tax year.
[OTR income tax rates][dc-rates] · [D-40 forms and instructions][dc-forms]

SSA's 2026 contribution and benefit base is **$184,500** per worker. Test that annual maximum for earnings
subject to Social Security tax. [SSA contribution and benefit bases][ssa]

Test both earners around each cap, credit phase-outs, refundable balances and the difference between an omitted
rate and an explicit zero. Capture each new program's additive golden cases in the PR introducing that behavior,
with targeted correctness tests and independent expectations. P8b supplies shared-household cases for the three
pilot jurisdictions. After P8b, the integrated data PR tests the production data against those cases and adds
the other 48 jurisdictions for the same households. It owns the source index and reference suite. Preserve all
existing cases and tolerances.
[IRS Form 1040 instructions][1040] · [2026 IRS adjustments][rp] · [California][ftb] · [Tax Foundation 2026][tf]

### M1. Establish feasibility

- **P1. Prove the offline wage model** (Complex). Compare TX, CA and NY state and federal tax against official examples
  and pinned PolicyEngine for 2026. Check a complete Basic household and Advanced overrides by hand. Measure maintenance
  effort, file size, mobile latency and coverage gaps.

### M2. Build and verify the two country engines

- **P2. Isolate Canadian results** (Complex, after P1). Add the Canadian adapter and shared build boundary,
  preserve legacy links and compare the rendered Canadian results against the base branch.
- **P3. Define the US data contract** (Normal, after P1, parallel with P2). Define filing unit, dated
  programs, default sources and vintages, units, override scope, wage bases and separate tax and health cost amounts.
  In `src/us/contracts/`, define how P6a takes the federal-tax subtraction as an input to the state tax base
  and returns taxable income, P6b maps taxable income to schedule tax, and P6c applies credits to that tax.
- **P3a. Script the default derivations** (Normal, coder, after P3). From pinned publisher extracts, allocate Census
  populations to taxing areas, apply benchmark levies and reconcile county/city components. Generate the Alaska BLS
  spending grid, IRS-derived spending estimates, ACS housing ratios and FHWA miles per driver. Output dated data,
  units, population checks and derivations. Test a small hand-worked fixture for each script and verify that a
  rerun produces identical output. P4 collectors use these scripts.
- **P4. Collect the 2026 data in eight issues** (Data, after P3a). One federal/integration issue and five regional
  issues cover the 51 columns, including DC in South Atlantic. Two additional Data issues own Ohio and Pennsylvania
  local income taxes respectively. Each regional column contains the following sourced inputs.

  - State/DC income tax brackets, deductions, exemptions and credits, plus employee payroll rates, bases and caps
    for programs such as SDI, PFML and WA Cares. Collect official worked cases, including DC D-40 cases, and
    published top wage income tax rates for the reference suite, including verified zeros.
  - Local income default, county/city contributions, tax bases, benchmark and Census weights.
  - Sales rate components and the published combined default.
  - Home spending cells, their source-year IRS rates, income bands and family sizes, with a BLS grid for Alaska only.
  - ACS median value, effective property rate with numerator/denominator, gross rent and renter-credit schedules.
  - State gasoline cents per gallon with effective dates, FHWA miles numerator, driver count and miles per driver.
  - References to the shared KFF single/family worker premiums, Section 125 treatment, federal gas rate, Canadian
    efficiency, zero retirement default, deferral limits and 2026 standard/itemized rules. Store national values
    once. Each column records units, source year, effective date, fallback, derivation and estimate flags.

  **P4 pilot inputs** are the 2026 federal parameters and the CA, TX and NY columns with their defaults and
  independent worked cases. The federal collector merges P4-w's CA, P4-sc's TX and P4-ne's NY commits with the
  federal parameters on the P4 pilot branch and pins the resulting revision of `data/us/2026/`. Each
  program PR copies the inputs it exercises under `tests/us/<issue>/inputs/` from that revision and records the
  source paths and commit. Use the production loader on these in-tree fixtures. P5 can start with the federal
  subset. For rules outside the pilot, copy the relevant sourced extract from the responsible collector's branch.
  Program PRs can merge before the full data PR.
- **P5. Implement federal wage liability and deduction elections** (Normal, after P3 and federal pilot data).
  Compute Section 125 and 401(k) wage bases, FICA, federal credits and AMT. Expose a function for one specified
  election (standard, itemized with income tax, or itemized with sales tax). Accept that candidate's estimated
  state/local income tax paid, eligible general sales tax and deductible property tax. Return its allowed SALT,
  federal liability and the federal return lines states consume. Test the SALT cap, phase-down and election
  boundaries against independent calculations. P8b calls this interface for each permitted candidate.
- **P6. Implement state/DC income tax in four coder issues** (Normal, after P5 and the relevant P4 inputs).
  P6a–P6d can run in parallel against P3's interfaces using P5's wage bases. Jurisdictions sharing a rule
  use the same tested implementation.

  - **P6a. State tax base and deductions.** Filing units, conformity, additions, subtractions, exemptions and
    permitted state standard/itemized elections, including any required match to the federal election.
  - **P6b. Wage tax schedules.** Verified zero, flat and graduated tax, bracket recapture and surcharges.
  - **P6c. State credits.** Refundable and nonrefundable wage, EITC, child, owner and renter credits, with
    eligibility and statutory ordering. Use the common housing inputs for property-based credits.
  - **P6d. Federal-tax deductions.** Return only the federal-tax subtraction amount. Return zero on the first
    pass. On the final pass, use P5's federal return lines and apply state-specific adjustments for credits,
    caps and phase-outs in AL, MO and OR. P8b runs both passes. Use the year-specific state
    form. [Alabama][al-fed] · [Missouri][mo-fed] · [Oregon OR-40 subtraction worksheet][or-fed]
- **P7. Implement state and DC payroll rules** (Normal, after P3 and P4 state inputs, parallel with P6 and P8a).
  Apply worker contributions and exemptions, including SDI, PFML and WA Cares. Verify DC's zero employee share.
- **P8a. Resolve household defaults** (Normal, after P3 and P4 pilot inputs, parallel with P6–P7). Use the P4
  tables to resolve quantities from home once. Apply each jurisdiction's rates, including effective local income
  components, and return spending, renter/owner bases, gasoline, premiums, and provenance for each override.
- **P8b. Integrate the tax and health results** (Normal, after P5, P6a–P6d, P7 and P8a). Connect the household inputs,
  payroll and deductions. Enumerate legal federal/state election pairs. For each, compute preliminary state/local
  income tax with the state's federal-tax deduction disabled. Where a state starts from federal taxable income,
  use a provisional federal base before the income-tax SALT allowance to keep this first pass independent.
  Use the eligible preliminary liabilities as the estimated income-tax payment for that candidate's P5 calculation.
  Then recompute state tax with the resulting federal liability and finish local tax on its applicable base.
  Score the final federal + state + local income tax, net of credits. Return the lowest legal total and its
  elections. Keep the preliminary estimate fixed throughout each candidate. Report health cost separately.
  Test a case where minimizing federal tax alone would pick a different election. Capture new pilot end-to-end
  cases in this PR, using a shared set of household inputs for CA, TX and NY.
  Add independent fixtures for taxed/untaxed localities, payroll-base differences, standard/itemized crossover
  and SALT phase-down, zero state/positive local sales tax, owner vs renter, US gallon conversion, EV and family
  premium counted once. Test defaults, overrides, clearing, missing source data and explicit zero.

The Ohio local-income collector owns municipal and school district inputs, boundaries and worked examples.
The Pennsylvania local-income collector owns earned-income districts, overlapping levies and Philadelphia.
Give each a separate source directory and output file. Midwest and Northeast collectors own all other fields for
OH and PA and can finish independently. The federal collector joins the five regional and two specialist outputs
by jurisdiction, owns shared federal data, the source index and the 2026 reference suite, and opens one integrated
data PR for cold review after P8b. P4-fed may first open a California production data PR with P4-w's California
commit, the shared federal inputs and California references so M4 can proceed before all 51 columns are ready.
South Atlantic supplies DC's OTR and DOES evidence. Regional branches deliver
official worked cases as inputs become available so the engine issues can proceed.

Dispatch independent rule families with disjoint files. Give the common engine entry point one integrator.
Stack UI branches on the engine they consume. Keep existing golden edits under one owner and apply cross-model
review and human layout review at the usual gates.
[Data splits and stacked branches][orchestrator] · [Classes and verification rules][agents]

### M3. Build the domestic views

Stack the four P9 issues in order. Each branch owns one new interaction pattern and its browser checks.

- **P9a. Switch countries** (Normal, after P2 and P8b). Add the country toggle and version
  scenario links. Test restoration of each draft and of older Canadian links.
- **P9b. Edit a US wage household** (Complex, stacked on P9a). Enter earner wages, filing status, ages and
  dependents. Verify that edits recalculate the selected jurisdiction.
- **P9c. Edit US defaults and overrides** (Complex, stacked on P9b, requires P8b). Wire Household, Home, Driving
  and Retirement controls to engine inputs. Test provenance, clearing, validation, switching levels, unit changes
  and saved links. Verify that hidden Advanced values still count, DC omits local overrides and rent/owner
  controls follow tenure. Check premium tier, payer and after-tax overrides. Compare local prefills and resets to Basic.
  Switch destinations and assert that home value, rent, spending, mileage and premiums stay fixed. Set distinct
  sales, county and city overrides and an actual property bill. Assert that only the home bar changes. Change
  home, then switch back. All four overrides must be clear, both bars must use their Basic rates and the entered
  household spending must survive.
- **P9d. Select a US region** (Normal, stacked on P9c). Filter the chart with the five agreed labels.
  Test keyboard and touch selection, focus and overflow at both phone widths.
- **P10. Verify each jurisdiction for publication** (Normal, after P4 California production data and P9a–P9c
  for California, and P4–P9d elsewhere).
  Check editable inputs, references, negative totals, missing inputs and offline performance for all 51
  jurisdictions in 2026. Publish only those that pass. Once verified, California can advance to M4 while P9d and
  verification elsewhere proceed.

### M4. Ship the first state–province comparison

- **P11. Compute the California–province pair** (Normal, after P10 verifies California and 2026 annual FX is available).
  Map inputs, apply dated FX and return native totals, matched tax difference and a separate converted health cost.
- **P12. Display the California–province pair** (Complex, stacked on P11). Pair California with a province chosen
  by the user. Display the engine's tax and health cost side by side. Test their separation, coverage, filing
  assumptions and FX.

### M5. Add the cross-region shortlist

- **P13. Choose states and DC across regions** (Normal, after P12 ships). Save a shortlist from any published region
  and verify both phone widths.

### Files to assign when filing issues

These are proposed repo-relative paths. Each issue also owns `tests/us/<issue>/` for its fixtures and tests,
and `docs/verification/2026/us/<issue>.md` for its verification note. Use the lowercase issue ID for `<issue>`.
P4 collectors own disjoint source extracts under `docs/verification/2026/sources/`, prefixed by their issue ID.
In the table, data paths beginning with `2026/` are relative to `data/us/`.
New regional batches add source records to their own `2026/sources/` file and cite existing ids in place.
The loader combines those files with `2026/sources.yaml` and rejects duplicate ids. Batches already in flight
can finish using `2026/sources.yaml`. The extracts index remains shared.

| Issue | Owned implementation or data paths |
| --- | --- |
| P1 | `scripts/us/pilot/` |
| P2 | `src/canada/`, `src/ui/` shell extraction, `scripts/build.ts` |
| P3 | `src/us/data/` (schema and loader), `src/us/contracts/` |
| P3a | `scripts/us/derive/` |
| P4-fed · federal and integration | `2026/federal.yaml`, `2026/sources.yaml`, `tests/reference/us/2026.test.ts` |
| P4-ne · Northeast | `2026/northeast/`, `2026/sources/northeast.yaml` |
| P4-mw · Midwest | `2026/midwest/`, `2026/sources/midwest.yaml` |
| P4-sa · South Atlantic incl. DC | `2026/south-atlantic/`, `2026/sources/south-atlantic.yaml` |
| P4-sc · South Central | `2026/south-central/`, `2026/sources/south-central.yaml` |
| P4-w · West | `2026/west/`, `2026/sources/west.yaml` |
| P4-oh · Ohio local income | `2026/local/oh/`, `2026/sources/local-oh.yaml` |
| P4-pa · Pennsylvania local income | `2026/local/pa/`, `2026/sources/local-pa.yaml` |
| P5 | `src/us/engine/federal/` |
| P6a | `src/us/engine/state/base/` |
| P6b | `src/us/engine/state/schedules/` |
| P6c | `src/us/engine/state/credits/` |
| P6d | `src/us/engine/state/federal-deduction/` |
| P7 | `src/us/engine/payroll/` |
| P8a | `src/us/engine/defaults/` |
| P8b | `src/us/engine/household.ts`, `tests/us/p8b/households.json` (shared comparison inputs) |
| P9a | `src/ui/country/`, `src/ui/scenario-url.ts`, `src/ui/calculation-{jobs,client,worker}.ts` |
| P9b | `src/us/ui/wages/` |
| P9c | `src/us/ui/topics/` |
| P9d | `src/us/ui/regions/` |
| P10 | `src/us/publication/`, `scripts/us/verify-publication/` |
| P11 | `src/us/engine/pair/`, `2026/fx.yaml` |
| P12 | `src/us/ui/pair/` |
| P13 | `src/us/ui/shortlist/` |

P2 owns the initial shell wiring. P9a–P9d, P12 and P13 each own their browser checks in `tests/e2e/us/<issue>/`.
Sequence edits to shared UI entry files (`src/ui/app.ts`, `index.html` and `styles.css` in that directory).
If P9d and P12 overlap, keep work in the listed feature directories and integrate their shell edits one at a time.

Each engine issue creates its own **new** `tests/us/<issue>/golden.json` so parallel authors never append to
the same file. The P8b file covers the pilot comparison. P4-fed adds the other 48 jurisdictions in its own new
`tests/us/p4-fed/golden.json`, using P8b's shared household inputs and independently verified expectations. Run both
against the shipped data to check all 51. Later corrections to any existing golden file follow the repository's
single-open-PR and independent verification rules. [Golden and ownership rules][agents]

### Deferred county selector

A later, unscheduled phase would use the selected county to set a more local sales tax default. Keep the Advanced
override. In CA, CO, AL, LA and AZ, city and special-district rates can vary within a county (parish in LA).
A county default there is still an estimate. [Tax Foundation sales rates and methodology][tf-sales]

County selection could also supply county income tax rates in MD and IN and identify applicable county EMS surtaxes
in IA. Apply each levy to its statutory base, including Iowa's surtax on income tax. For OH and PA, use the county
to narrow school district choices and confirm the resident district before setting a district rate.
[Maryland][md] · [Indiana][in-county] · [Iowa][ia-surtax] · [Ohio school districts][oh-school] · [Pennsylvania][pa]

### Deferred US back-fill

US tax years 2025 and earlier are a separate, unscheduled phase. If the user resumes US historical work, file a
back-fill issue in the History milestone then. The existing Canadian History milestone continues on its own schedule.

## Recorded product decisions

1. Editable household inputs are required for every published jurisdiction. Withhold any year it cannot support.
2. Basic uses sourced local tax, sales, housing, driving and premium defaults, zero retirement contributions and
   automatic deduction selection. Results identify default and user-entered values. Employee premiums are health costs.
3. Ship the state–province pair first, starting with California and a Canadian province. Add the cross-region
   shortlist afterward.
4. The region names are Northeast, Midwest, South Atlantic, South Central and West.
5. Target all 50 states plus DC, with DC in South Atlantic and US territories outside scope. The user chose
   2026 only as an exception to the latest-two-years rule. US historical work is deferred.
6. Set household quantities once from home defaults or user entries. Each bar applies its own rates and rules.
   Household Basic uses the jurisdiction's 2026 Tax Foundation combined sales rate. Advanced can override spending
   across all bars or the home sales rate independently. County and city rate overrides also apply only at home.
   Changing home clears rate overrides and the actual bill. Configured Advanced values still count at Basic.

[kff]: https://www.kff.org/health-costs/2026-employer-health-benefits-survey/
[fringe]: https://www.irs.gov/pub/irs-prior/p15b--2026.pdf
[retire]: https://www.irs.gov/taxtopics/tc424
[limits]: https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits
[sch-a]: https://www.irs.gov/instructions/i1040sca
[pub505]: https://www.irs.gov/publications/p505
[salt]: https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es
[pop]: https://www.census.gov/data/datasets/time-series/demo/popest/2020s-total-cities-and-towns.html
[counties]: https://www.census.gov/data/datasets/time-series/demo/popest/2020s-counties-total.html
[geo]: https://www.census.gov/geographies/reference-files/time-series/geo/relationship-files.2020.html
[ky-local]: https://web.sos.ky.gov/occupationaltax/
[mo-local]: https://dor.mo.gov/faq/taxation/individual/general.html
[al-local]: https://www.birminghamal.gov/government/city-departments/finance/tax-license-division
[de-local]: https://www.wilmingtonde.gov/home/showpublisheddocument/14040/639100488321630000#page=56
[or-local]: https://www.portland.gov/revenue/personal-tax
[ce]: https://www.bls.gov/news.release/cesan.htm
[ce-tables]: https://www.bls.gov/cex/tables.htm
[acs]: https://api.census.gov/data/2025/acs/acs1/groups.html
[home]: ../src/ui/index.html#panel-home
[mn-rent]: https://www.revenue.state.mn.us/sites/default/files/2026-10/m1rent-26-grid.pdf
[vt-rent]: https://tax.vermont.gov/renter-credit
[vt-law]: https://tax.vermont.gov/tax-law-and-guidance/tax-legislation/2026
[fuel-book]: https://www.eia.gov/petroleum/marketing/monthly/xls/fueltaxes.xlsx
[eia]: https://www.eia.gov/tools/faqs/faq.php?id=10&t=11
[vm2]: https://www.fhwa.dot.gov/policyinformation/statistics/2024/vm2.cfm
[vm4]: https://www.fhwa.dot.gov/policyinformation/statistics/2024/vm4.cfm
[drivers]: https://www.fhwa.dot.gov/policyinformation/statistics/2024/dl201.cfm
[ca-year]: ../data/years/2026/federal.yaml
[nrcan]: https://oee.nrcan.gc.ca/corporate/statistics/neud/dpa/showTable.cfm?type=HB&sector=tran&juris=00&rn=7&page=0
[units]: ../src/ui/driving-units.ts
[topics]: ../src/ui/topics.ts
[editor]: ../src/ui/index.html#panel-family
[tf-sales]: https://taxfoundation.org/data/all/state/sales-tax-rates/
[in-county]: https://www.in.gov/dor/files/dn01.pdf
[ia-surtax]: https://revenue.iowa.gov/taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/school-district-surtaxemergency
[issue]: https://github.com/yuorme/tax-visualizer/issues/35
[scope]: SCOPE.md
[readme]: ../README.md#how-the-numbers-are-checked
[agents]: ../AGENTS.md
[orchestrator]: agents/orchestrator.md#running-agents
[loader]: ../src/data/load.ts
[schema]: ../src/data/schema.ts
[brackets]: ../src/engine/brackets.ts
[household]: ../src/engine/household.ts
[app]: ../src/ui/app.ts
[jobs]: ../src/canada/calculation-jobs.ts
[links]: ../src/ui/scenario-url.ts
[build]: ../scripts/build.ts
[chart-test]: ../tests/e2e/chart-labels.mjs
[tx]: https://gov.texas.gov/initiatives/more-prosperous-texas
[mit]: ../LICENSE
[pe]: https://github.com/PolicyEngine/policyengine-us
[pe-states]: https://www.policyengine.org/us/research/state-tax-model-beta
[pe-local]: https://github.com/PolicyEngine/policyengine-us/tree/main/policyengine_us/variables/gov/local
[agpl]: https://github.com/PolicyEngine/policyengine-us/blob/main/LICENSE
[taxcalc]: https://github.com/PSLmodels/Tax-Calculator
[taxsim]: https://taxsim.nber.org/taxsimtest/
[1040]: https://www.irs.gov/forms-pubs/about-form-1040
[amt]: https://www.irs.gov/instructions/i6251
[rp]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[ssa]: https://www.ssa.gov/oact/cola/cbb.html
[fica]: https://www.irs.gov/businesses/small-businesses-self-employed/questions-and-answers-for-the-additional-medicare-tax
[ftb]: https://www.ftb.ca.gov/file/personal/credits/california-earned-income-tax-credit.html
[tf]: https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/
[sdi]: https://edd.ca.gov/en/Payroll_Taxes/Rates_and_Withholding/
[cares]: https://wacaresfund.wa.gov/employers
[pfml]: https://paidleave.wa.gov/employer-roles-responsibilities/
[transit]: https://www.oregon.gov/dor/programs/businesses/Pages/statewide-transit-tax.aspx
[dc-forms]: https://otr.cfo.dc.gov/page/individual-income-tax-forms
[dc-rates]: https://otr.cfo.dc.gov/page/dc-individual-and-fiduciary-income-tax-rates
[dc-sales]: https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes
[dc-pfl]: https://does.dc.gov/page/about-dc-office-paid-family-leave
[dc-gov]: https://www.census.gov/content/dam/Census/library/publications/2024/econ/2022ISD.pdf#page=69
[ny-return]: https://www.tax.ny.gov/forms/current-forms/it/it201i.htm
[ny]: https://www.tax.ny.gov/pit/file/nyc_yonkers_residents.htm
[md]: https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/legal-publications/facts/withholding-tax-facts-2026.pdf
[al-fed]: https://www.revenue.alabama.gov/individual-corporate/individual-income-tax-filing-information/
[mo-fed]: https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf#page=23
[or-fed]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=15
[oh-city]: https://thefinder.tax.ohio.gov/
[oh-school]: https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/employer_withholding/2025-2026%20NYP%20Updates/School_Districts_2026.pdf
[pa]: https://dced.pa.gov/local-government/local-income-tax-information/local-withholding-tax-faqs/
[mi]: https://www.michigan.gov/taxes/citytax/what-cities-impose-an-income-tax
[cra]: https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/about-your-tax-return/tax-return/completing-a-tax-return/personal-address-information/marital-status.html
[fx]: https://www.bankofcanada.ca/rates/exchange/annual-average-exchange-rates/
[ppp]: https://www.oecd.org/en/data/indicators/purchasing-power-parities-ppp.html
[health-ca]: https://www.canada.ca/en/health-canada/services/canada-health-care-system.html
[regions]: https://www2.census.gov/geo/pdfs/maps-data/maps/reference/us_regdiv.pdf
[usps]: https://pe.usps.com/text/pub28/28apb.htm
[post]: https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/symbols-and-abbreviations.page

[senior-coverage]: https://github.com/yuorme/tax-visualizer/issues/696
