# A US state comparison in Provincial Tax Compare

Decision proposal for [issue #35][issue], 2 December 2026. Cover the 50 states, including Alaska and Hawaii.
Exclude DC and the territories. Start with tax years **2025 and 2026**, the latest two in the Canadian app.

**Keep one repo and one offline page. Give each country its own tax engine, data and editor.** A US household
can then enter wages once and compare states in a region. Use PolicyEngine US offline to check calculations.
Ship a small TypeScript evaluator for the inputs people can edit. First prove this with Texas, California and
New York City. They exercise a state without a wage income tax, state payroll contributions and city income tax.
The expensive commitment is maintaining two years of verified rules for 50 states. Decide after the pilot.
[Texas][tx] · [California SDI][sdi] · [New York local tax][ny]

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
and one reference suite per year. Add a distinct US fixture namespace. [Test conventions][readme]

## What runs in the browser

**Hand-written rules.** Use the repo's data/formula split. Store official year-specific amounts in US YAML and
name the formula when its shape differs. Reuse US programs for common cases such as a state credit based on the
federal earned income tax credit (EITC). Give exceptional rules their own programs. Compute at the entered wages,
earner split, child ages and spending, including phase-outs. The cost is reading and testing each state's adjustments,
credit ordering and local rules each year. “Exact” here means exact for the supported model and its inputs.
The model can still estimate a property bill or omit an itemized deduction.

**PolicyEngine US.** Its Python model covers federal income tax and reports state income tax coverage for all
50 states plus DC. It published an all-state 2025 update. Local rules include NYC, Yonkers and Philadelphia.
Coverage varies by year and program. Pin a release and record the year,
tax unit, locality and output variables used for each comparison. Verify each state-year against its own forms.
[Python package][pe] · [Nationwide coverage][pe-states] · [2025 update][pe-2025] · [Local rules][pe-local]

This repo licenses code and data under MIT. PolicyEngine US uses GNU AGPL v3. Section 2 distinguishes running
the program from conveying a covered work and addresses coverage of output based on its contents. Use numerical
comparisons in a development tool. Source shipped parameters and formulas independently from official publications.
Redistributing upstream code, a translated formula library or copied parameter files would require a separate
licence and source-distribution decision. [Repo licence][mit] · [PolicyEngine licence][agpl]

- **Precomputed households.** Build rows keyed by every supported input and serve them locally. A small menu of
  named examples gives exact upstream results at those points. Two independent pay fields make a general lookup
  expensive. Even one joint status × 101 pay levels per adult × 4 child profiles × 50 states × 2 years gives
  4,080,400 rows. Eight 4-byte amounts per row take about 131 MB before compression, keys or other inputs.
  Interpolation across an EITC table step or payroll ceiling can change both the tax and the ordering. Snapping pay
  to a row changes the household. Reserve tables for a preset-only product or regression fixtures. [IRS tables][1040]
- **Reduced parameters plus executable rules (recommended).** Inline the rules and parameters needed for the
  supported household. Brackets alone cannot represent credit eligibility, recapture or refundability. Use a
  pinned PolicyEngine run to probe the US evaluator on and between thresholds and with unequal wages.
  A build-time exporter would also need to preserve effective dates, rounding and provenance and meet the licence
  terms. Resolve discrepancies against the published form.
- **Full engine or live service.** A hosted Python call loses offline use. A browser port would have to embed
  the runtime, dependencies, rules and data and demonstrate acceptable startup from a local file. The ordinary
  Python package needs a different runtime from the current worker.
  Tax-Calculator provides a federal income/payroll cross-check.
  NBER's TAXSIM beta documents law through 2024, short of either launch year. [PolicyEngine][pe] ·
  [Tax-Calculator][taxcalc] · [NBER TAXSIM beta][taxsim]

In the pilot, compare raw and compressed HTML bytes, cold local-file startup and edit-to-chart time against the
Canadian build on the same phone or throttled browser. Disconnect the network and change one spouse's pay by $1
at a credit boundary. Verify the ledger against the worksheet. Record the effort per state-year, browser timings and tax
discrepancies before funding the remaining states. The lower-maintenance fallback is a labelled preset explorer.

## What the US estimate includes

Canada currently adds individual federal and provincial income taxes, employee contributions and health levies,
sales tax on adjustable taxable spending, owner property tax, gasoline levies and applicable carbon charges.
It nets modelled refundable credits and benefits, including child benefits. It supports additional income types
and retirement scenarios. The scope test is a 0.1 percentage point change in a household's effective rate or
the gap between jurisdictions. Apply that test to US omissions using worked households. [Canadian scope][scope]

Call the first release **estimated yearly tax on a wage household**. Assume full-year residents who live and
work in the named place, one ordinary private-sector covered job per earner, adults under 65, one US tax unit
and the federal standard deduction. Enter each earner's annual wages separately, assumed equal across income
and payroll tax bases. Ask for adult and dependent ages and qualifying-child eligibility, plus owner/renter,
taxable spending and home value or bill. Show these assumptions with the result. A household outside the
supported filing or income profile needs an explicit coverage message before it can compare totals.

- **Federal income tax.** Single, qualifying head of household or married filing jointly. Apply the deduction, tax
  schedule/table and applicable minimum tax. Include earned income credit (EITC), child tax credit (CTC) and
  refundable additional CTC. Reconcile refundable amounts once even when net tax is negative. [IRS
  instructions][1040] · [Minimum tax][amt]
- **State income tax and credits.** Derive the state's base, deductions, exemptions and filing-unit treatment from
  its resident form. Include material wage-household credits, including state EITC and child credits with their
  own eligibility and refundability. Record a verified zero where wage income is untaxed. [California credit
  booklet][ftb] · [State rate survey][tf]
- **Employee FICA.** Apply the Social Security wage cap per worker, Medicare on covered wages and Additional
  Medicare on the filing unit's excess wages. Annual liability can differ from employer withholding. Exclude
  employer contributions. [SSA wage bases][ssa] · [IRS Medicare rules][fica]
- **Other employee payroll taxes.** Inventory mandatory worker-paid contributions by state, including disability
  (SDI), paid family and medical leave (PFML), unemployment or transit contributions where applicable. Use the
  worker share, wage base, caps and effective dates. [California SDI][sdi] · [Washington PFML][pfml] · [Oregon
  transit][transit]
- **Local income tax.** Include applicable city, county and school-district liabilities for the reference
  residence and workplace. Source the local base, resident rule and credits between overlapping levies. Display
  the city and county beside the state result.
- **Sales tax.** Apply the reference location's combined general retail rate to user-entered **pre-tax taxable
  spending**. Weight midyear rate changes by days assuming even spending. Allow local levies in states with zero
  state rate. Exclude general business taxes embedded in prices and document separately charged gross-receipts
  pass-throughs as an omission. [New York sales rates][sales] · [Hawaii GET][get]
- **Property tax.** Owners can enter the location's annual bill, taking precedence over an estimate. Otherwise use
  home market value and a documented effective residential rate for the reference location, including overlapping
  districts. Distinguish assessed value, assessment ratios and standard homestead relief. Mark the estimate and
  its vintage. Renters incur zero direct owner tax. [NYC assessment and bill][property]

**One place per state.** Follow Canada's largest-city convention. Freeze the place list to a stated Census vintage
and document the county, school district and a representative address wherever a city crosses tax boundaries.
Use the same location for residence, work, spending and housing. Name it in the chart tooltip and detail ledger.
A New York bar would represent NYC. Yonkers has a separate resident surcharge and nonresident earnings tax.
Maryland's county or Baltimore City matters, Ohio can have municipal and school-district taxes, Pennsylvania
uses residence and work locations, and Michigan lists the cities that tax income. A statewide zero or an average
local income rate would answer the wrong question for these households. A location with an unresolved material
charge gets an incomplete subtotal and stays out of rankings. [Census places][places] · [NY][ny] · [MD][md] ·
[OH municipal][oh-city] · [OH schools][oh-school] · [PA][pa] · [MI][mi]

**Outside the first cut.** Other municipalities, commuting across jurisdictions, moves, reciprocity, separate
federal returns, multiple tax units, itemization (including the federal state and local tax deduction),
self-employment, investments, pensions and special deductions for tips or overtime need more inputs.
Defer gasoline excise, sales exemptions by spending category, individualized property relief, non-tax transfers
such as SNAP and Medicaid, and insurance premiums. Keep a per-state/year coverage inventory. Estimate the impact
of material exclusions in pilot households and identify them in the ledger. [IRS filing instructions][1040]

## Comparing countries

**Launch with a country toggle.** Canada opens its current province chart in CAD. The US opens the region containing
the selected home state in USD. Switching restores each country's last household and selections. A combined
63-column chart exceeds the mobile budget and implies that a difference in the two modelled totals is a tax saving.

**Then add one state versus one province.** Model two alternative full-year residences for the same household.
Use only a profile both sides can represent. Enter common gross wages per adult and spending in a chosen currency,
convert the inputs before tax, then show native results, a converted difference and the common gross-wage denominator.
For Canada, file individually and apply spouse/family rules. For the US, require explicit eligible filing status.
Canadian common-law status alone cannot select US married filing jointly. Exclude dual residence, US expatriate
filing, treaties and foreign tax credits from this relocation example. [CRA marital status][cra] · [IRS filings][1040]

Use the Bank of Canada's calendar-year average CAD per USD. For 2025, USD 1 = CAD 1.3978, so USD 100,000 of
wages maps to CAD 139,780 before either engine runs. Store year, quotation direction, source and publication
date with the build. On 2 December 2026 the full-year 2026 rate is pending. Offer domestic comparisons for
2026 and enable the converted pair when the Bank publishes on the year's last business day. PPP measures
relative purchasing power and would answer a cost-of-living question. [Bank of Canada][fx] · [OECD PPP][ppp]

Show the net tax difference only on **matched coverage**. Include direct income, payroll, shopper and owner
taxes and the agreed refundable family credits or cash child benefits on each side. Show Canadian-only modelled
items such as gasoline excise on separate rows outside the matched subtotal. Distinguish a jurisdiction with
no applicable tax from a missing calculation. Suppress the difference if a required row is incomplete. Display
the reference cities and allow different actual property bills. Label the result as tax for this wage household.

Canada funds public health coverage through taxes. Its model already counts explicit levies such as the Ontario
Health Premium. US Medicare payroll tax belongs in the tax total. Employer insurance and household premiums,
deductibles and copays require a plan and cannot be inferred from tax residence. Explain that distinction in
the pair view. A future optional out-of-pocket budget could use the user's annual premiums and expenses below
the tax comparison. [Health Canada][health-ca] · [HealthCare.gov][health-us] · [Canadian scope][scope]

## Choosing states at 375 px

Use the Census regions, splitting its 16-state South along division lines. Keep the user's “South” label for
the two South Central divisions and spell that out in the selector. Excluding DC leaves eight South Atlantic
states. Each group fits within the 13 columns already exercised by the Canadian phone chart. This is a count
check. Verify touch, focus, negative labels and no sideways scroll at 375 and 430 px in both themes in the pilot.
[Census regions and divisions][regions] · [Current chart-label test][chart-test]

| Picker group | Census divisions | State postal abbreviations | Count | 375 px fit |
| --- | --- | --- | ---: | --- |
| Northeast | New England, Middle Atlantic | CT MA ME NH NJ NY PA RI VT | 9 | Yes |
| Midwest | East and West North Central | IA IL IN KS MI MN MO ND NE OH SD WI | 12 | Yes |
| South Atlantic | South Atlantic, excluding DC | DE FL GA MD NC SC VA WV | 8 | Yes |
| South | East and West South Central | AL AR KY LA MS OK TN TX | 8 | Yes |
| West | Mountain, Pacific | AK AZ CA CO HI ID MT NM NV OR UT WA WY | 13 | Yes, same as Canada |

Put a labelled region selector beside the US chart. Changing it filters displayed bars and preserves the
household. Home and destination remain selectable nationally in the detail ledger. Keep two-letter axis labels
and full names in the state selector, accessible names and tap/focus detail. Comparing the USPS state abbreviations
with Canada Post's 13 province/territory symbols gives zero collisions (Nebraska is NE, New Brunswick is NB).
California's CA is also Canada's country code, so store qualified IDs such as `US-CA` and `CA-ON`.
[USPS Appendix B][usps] · [Canada Post symbols][post]

After launch, offer **Chosen states**, a shortlist of up to 13 from any region, saved with the household.
It answers “Texas, Florida or Washington?” directly. Defer “best of each region”. A five-bar winner chart
can hide near ties, and a change in the assumed property bill can change the winner. If revisited, label the
metric and locality, compute across all eligible states, disclose missing coverage and show ties.

## Yearly evidence and proposed issues

Use 2025 final resident forms as the pilot baseline. For 2026 distinguish enacted parameters from projected
ones and verify effective dates. Record any provisional continuity assumption with its derivation and
`estimated: true`. Reconcile it when final forms appear. Add a US reference suite per year with each state's
published top **wage** income tax rate (including verified zeros), measured apart from payroll, local tax and
credit withdrawal. Cross-check against Tax Foundation's annual compilation. Use the IRS tax and EITC tables,
the 2026 revenue procedure, SSA wage bases and state resident schedules/worksheets as independent expectations.
For example, the Social Security wage base moves from $176,100 in 2025 to $184,500 in 2026. Test both earners
around the cap as well as credit phase-outs, refundable balances and city boundaries. Each new program needs
targeted tests, separate goldens and an independently derived example in its PR. [2025 Form 1040][1040] ·
[2026 IRS adjustments][rp] · [SSA][ssa] · [California][ftb] · [Tax Foundation 2026][tf]

The following are proposed issue titles and dependencies. P4 expands into six data issues per year.

### M1. Establish feasibility

- **P1. Prove the offline wage model** (Complex). Compare TX, CA and NYC against official examples and pinned
  PolicyEngine in both years. Measure the maintenance effort, file size, mobile latency and coverage gaps.

### M2. Build and verify the two country engines

- **P2. Isolate Canadian results** (Complex, after P1). Add the Canadian adapter and shared build boundary,
  preserve legacy links and compare the rendered Canadian results against the base branch.
- **P3. Define the US data contract** (Normal, after P1, parallel with P2). Define filing unit, dated
  programs, location, supported inputs and coverage states.
- **P4. Collect one US tax year** (Data, after P3). Collect federal and regional parameters and official cases.
- **P5. Implement federal wage liability** (Normal, after P3 and federal pilot data). Compute income tax,
  credits and employee FICA, testing filing status, refundability and the per-worker cap.
- **P6. Implement state income taxes and credits** (Normal, after P4 regional inputs and P5 outputs).
  Split by distinct state rule families, including base adjustments and credit ordering.
- **P7. Implement local and payroll programs** (Normal, after P3 and P4 local inputs). Handle local tax bases,
  district overlaps and worker-paid contributions. Can run alongside P6 and P8.
- **P8. Estimate sales and owner tax** (Normal, after P3 and P4 local inputs). Apply combined shopper rates
  and calculate property tax from the reference home or user bill.

For **each tax year**, create one “US [year] federal and integration” issue and five “US [year] [region]” issues
using the chart groups. Each regional collector owns that region's
state data and source extracts for that year. Collect national and regional inputs concurrently in separate
worktrees. The federal collector merges the five branches, owns the year's source index and reference suite,
and assembles the new yearly goldens after its programs land. Open one integrated data PR per year for cold
review. Regional collectors flag unfamiliar formulas for P6–P8 and provide official worked cases before
integration, so engine issues can proceed against regional branches. Use additive fixtures in each rule PR.

Dispatch independent rule families with disjoint files. Give the common engine entry point one integrator.
Stack UI branches on the engine they consume. Keep existing golden edits under one owner and apply cross-model
review and human layout review at the usual gates. History before 2025 belongs in a separate History back-fill issue at
feature merge. [Data splits and stacked branches][orchestrator] · [Classes and verification rules][agents]

### M3. Release the regional comparison

- **P9. Build the US editor and regional chart** (Complex, after P2 and integrated P5–P8). Add the toggle,
  US inputs, region selector, saved links and accessible mobile tests.
- **P10. Release both US years** (Normal, after P4–P9). Audit all 100 state-years, independent references,
  negative totals, coverage gaps and offline size and latency.

### M4. Compare across borders and regions

- **P11. Compare a state with a province** (Normal, after P10 and the pair decision). Map paired household
  inputs, dated FX and matched subtotals in an engine adapter.
- **P12. Display a cross-border pair** (Complex, after P11). Show two locations and their tax ledger with
  currency, filing assumptions and coverage.
- **P13. Choose states across regions** (Normal, after P10, parallel with P11–P12). Save a capped shortlist
  and verify both phone widths.

## Open questions for the user

1. Should both countries ship in one offline page with editable wages? If the pilot costs too much to maintain,
   would a smaller menu of verified households still be worth publishing?
2. Is one explicitly named residence and workplace per state, with the wage-household exclusions above, enough
   for launch? The alternative with the biggest scope impact is choosing addresses or commuting between cities.
3. Should the country toggle be followed by a matched state–province pair at annual market FX, or is a domestic
   shortlist more valuable first? Recommend the pair first and keep private health spending outside its tax total.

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
[jobs]: ../src/ui/calculation-jobs.ts
[links]: ../src/ui/scenario-url.ts
[build]: ../scripts/build.ts
[chart-test]: ../tests/e2e/chart-labels.mjs
[tx]: https://gov.texas.gov/initiatives/more-prosperous-texas
[mit]: ../LICENSE
[pe]: https://github.com/PolicyEngine/policyengine-us
[pe-states]: https://www.policyengine.org/us/research/state-tax-model-beta
[pe-2025]: https://www.policyengine.org/us/research/state-income-tax-2025-update
[pe-local]: https://github.com/PolicyEngine/policyengine-us/tree/main/policyengine_us/variables/gov/local
[agpl]: https://github.com/PolicyEngine/policyengine-us/blob/main/LICENSE
[taxcalc]: https://github.com/PSLmodels/Tax-Calculator
[taxsim]: https://taxsim.nber.org/taxsimtest/
[1040]: https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf
[amt]: https://www.irs.gov/instructions/i6251
[rp]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[ssa]: https://www.ssa.gov/oact/cola/cbb.html
[fica]: https://www.irs.gov/businesses/small-businesses-self-employed/questions-and-answers-for-the-additional-medicare-tax
[ftb]: https://www.ftb.ca.gov/forms/2025/2025-3514-booklet.html
[tf]: https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/
[sdi]: https://edd.ca.gov/en/Payroll_Taxes/Rates_and_Withholding/
[pfml]: https://paidleave.wa.gov/employer-roles-responsibilities/
[transit]: https://www.oregon.gov/dor/programs/businesses/Pages/statewide-transit-tax.aspx
[ny]: https://www.tax.ny.gov/pit/file/nyc_yonkers_residents.htm
[md]: https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf
[oh-city]: https://tax.ohio.gov/home/forms/other-form-resources/08municipal-income-tax-forms
[oh-school]: https://tax.ohio.gov/individual/file-now/school-district-income-tax-page
[pa]: https://dced.pa.gov/local-government/local-income-tax-information/local-withholding-tax-faqs/
[mi]: https://www.michigan.gov/taxes/citytax/what-cities-impose-an-income-tax
[sales]: https://www.tax.ny.gov/bus/st/rates.htm
[get]: https://tax.hawaii.gov/get/FAQ/
[property]: https://www.nyc.gov/site/finance/property/property-calculating-your-annual-tax-blll.page
[places]: https://www.census.gov/data/tables/time-series/demo/popest/2020s-total-cities-and-towns.html
[cra]: https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/about-your-tax-return/tax-return/completing-a-tax-return/personal-address-information/marital-status.html
[fx]: https://www.bankofcanada.ca/rates/exchange/annual-average-exchange-rates/
[ppp]: https://www.oecd.org/en/data/indicators/purchasing-power-parities-ppp.html
[health-ca]: https://www.canada.ca/en/health-canada/services/canada-health-care-system.html
[health-us]: https://www.healthcare.gov/glossary/total-cost-estimate/
[regions]: https://www2.census.gov/geo/pdfs/maps-data/maps/reference/us_regdiv.pdf
[usps]: https://pe.usps.com/text/pub28/28apb.htm
[post]: https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/symbols-and-abbreviations.page
