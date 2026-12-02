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
A user-entered effective local rate can approximate a graduated levy, and itemized deductions remain outside scope.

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
  × 4 child profiles × 51 jurisdictions gives 2,081,004 rows for 2026. Eight 4-byte amounts per row take about
  66.6 MB before compression, keys or other inputs.
  Interpolation across an EITC table step or payroll ceiling can change both the tax and the ordering. Snapping pay
  to a row changes the household. Use precomputed households only as regression fixtures. [IRS tables][1040]
- **Reduced parameters plus executable rules (recommended).** Inline the rules and parameters needed for the
  supported household. Brackets alone cannot represent credit eligibility, recapture or refundability. Use a
  pinned PolicyEngine run to probe the US evaluator on and between thresholds and with unequal wages.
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

Call the first release **estimated yearly tax on a wage household**. Assume full-year residents who live and
work in the same jurisdiction, one ordinary private-sector covered job per earner, adults under 65, one US tax unit
and the federal standard deduction. Enter each earner's annual wages separately, assumed equal across income
and payroll tax bases. Ask for adult and dependent ages and qualifying-child eligibility, plus owner/renter,
taxable spending before sales tax and the owner's annual property tax bill. Show these assumptions with the result.
Explain which filing or income profiles the model supports before comparing totals.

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
- **Local income tax.** At Basic, assume no county or city income tax unless an Advanced rate is set. Multiply
  each effective rate by the sum of the earners' annual gross wages before deductions. Show both amounts.
  DC has no separate county or city income tax. Mark both lines inapplicable and omit those inputs for DC.
  [Census of Governments][dc-gov]
- **Sales tax.** Household at Basic uses the jurisdiction's Tax Foundation combined rate on annual taxable spending
  before sales tax (monthly spending × 12). The 2026 edition, published January 20, reports rates as of January 1.
  Pin that table for all 50 states and DC. Collect its state or District rate, population-weighted average local rate
  and published combined rate in the year data. Verify the statutory component against the revenue agency. Mark a
  weighted local component `estimated: true` and document the weighting. A combined rate that includes this average
  is an estimate for the household. DC's 6% District rate has no local add-on. Spending and rate inputs can only
  approximate special rates and exemptions.
  Before the edition is available, bundle the latest published table, label its vintage and mark carried-forward
  defaults estimated. The 2026 launch build can use the published January table. [Tax Foundation 2026][tf-sales] ·
  [DC OTR sales tax][dc-sales]
- **Property tax.** Owners enter an annual USD property-tax bill for the jurisdiction being compared, after any relief
  already on the bill. The engine includes it once. Renters have zero direct owner tax. An owner's blank bill is
  missing. This approach needs no property assessment, municipal rate or reference city.

**Basic and Advanced.** Keep the US sales rate beside taxable spending in the Household topic. Advanced accepts
one combined rate that replaces the default for the selected jurisdiction. Clearing it restores the sourced default.
Propose separate county and city effective income rates in Household Advanced as well. Clearing either restores the
assumed zero for that line. Switching back to Basic keeps every configured Advanced rate active and names it under
**Set in Advanced** with a **Show** action. [Topic levels][topics] · [Household spending editor][editor]

Save the optional rates by jurisdiction and year in the scenario and shared link. Accept finite decimal percentages
from 0 through 100 inclusive (`1.25` means 1.25%). Reject invalid entries on edit and restore. Preserve an explicit
zero as a user-entered rate. A blank owner's bill still leaves the owner line and full total incomplete. Show the
subtotal and exclude it from full-total rankings. Accept finite, nonnegative USD for the bill.

In the ledger and chart detail, label the sales rate **Default** or **User-entered**. Show the jurisdiction, year,
rate and base, plus the source and vintage for a default. Label assumed local income rates as zero by assumption
and identify entered rates and bills as user-entered. On $80,000 of wages a 1.25% county rate contributes $1,000.
On $12,000 of taxable spending, DC's 6% default gives $720. A 7.5% override gives $900 at either level.
The engine returns the amounts, provenance and completeness. The UI edits and formats them. [Tax Foundation][tf-sales]

Launch collects statewide sales averages. County and city income tax fields approximate annual effective rates on wages.
New York City and Yonkers have distinct rules, Maryland taxes vary by county, Ohio has municipal and school
district levies, Pennsylvania distinguishes work and residence, and Michigan cities can tax income. Graduated
rates, surcharges on tax, school districts and credits for overlapping levies need the user's own effective-rate
estimate if they are to count. The page cannot infer those liabilities from the state. [NY][ny] · [MD][md] ·
[OH municipal][oh-city] · [OH schools][oh-school] · [PA][pa] · [MI][mi]

**Outside the first cut.** Address-specific tax calculations, commuting across jurisdictions, moves, reciprocity,
separate federal returns, multiple tax units, itemization (including the federal state and local tax deduction),
self-employment, investments, pensions and special deductions for tips or overtime need more inputs.
Defer gasoline excise, sales exemptions by spending category, individualized property relief, non-tax transfers
such as SNAP and Medicaid, and insurance premiums. Keep a coverage inventory for each jurisdiction and year. Estimate
the impact of material exclusions in pilot households and identify them in the ledger. [IRS filing instructions][1040]

## Comparing countries

**Launch with a country toggle.** Canada opens its current province chart in CAD. The US opens the region containing
the selected home jurisdiction in USD. Switching restores each country's last household and selections. A combined
64-column chart exceeds the mobile budget and implies that a difference in the two modelled totals is a tax saving.

**Start the pair view with California and a Canadian province.** Model two alternative full-year residences for
the same household. Use a profile both engines support. Enter wages per adult and taxable spending in a chosen
currency. The P11 engine adapter converts inputs before tax, computes both matched subtotals, then converts the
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

Show the net tax difference only on **matched coverage**. Include direct income, payroll, shopper and owner
taxes and the agreed refundable family credits or cash child benefits on each side. Show Canadian-only modelled
items such as gasoline excise on separate rows outside the matched subtotal. Distinguish a jurisdiction with
no applicable tax from a missing calculation. Suppress the difference if a required row is incomplete. Display
the US rates, their sources or assumptions, and the owner's bill alongside the Canadian province's assumptions.
Allow different property bills. Label the result as tax for this wage household.

Canada funds public health coverage through taxes. Its model already counts explicit levies such as the Ontario
Health Premium. US Medicare payroll tax belongs in the tax total. Employer insurance and household premiums,
deductibles and copays require a plan and cannot be inferred from tax residence. Explain that distinction in
the pair view. A future optional out-of-pocket budget could use the user's annual premiums and expenses below
the tax comparison. [Health Canada][health-ca] · [HealthCare.gov][health-us] · [Canadian scope][scope]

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
rate and an explicit zero. Each new program needs targeted tests, separate goldens and an independently derived
example in its PR.
[IRS Form 1040 instructions][1040] · [2026 IRS adjustments][rp] · [California][ftb] · [Tax Foundation 2026][tf]

### M1. Establish feasibility

- **P1. Prove the offline wage model** (Complex). Compare TX, CA and NY state and federal tax against official examples
  and pinned PolicyEngine for 2026. Check default and overridden amounts by hand. Measure maintenance effort,
  file size, mobile latency and coverage gaps.

### M2. Build and verify the two country engines

- **P2. Isolate Canadian results** (Complex, after P1). Add the Canadian adapter and shared build boundary,
  preserve legacy links and compare the rendered Canadian results against the base branch.
- **P3. Define the US data contract** (Normal, after P1, parallel with P2). Define filing unit, dated
  programs, sourced sales defaults, jurisdiction-specific overrides and coverage states.
- **P4. Collect 2026 federal and regional data in six issues** (Data, after P3). Collect federal, state and DC income
  tax, wage credits and payroll parameters with official cases. Each regional issue also collects its jurisdictions’
  sales rate components, published combined defaults, source dates and estimate flags. South Atlantic includes DC.
- **P5. Implement federal wage liability** (Normal, after P3 and federal pilot data). Compute income tax,
  credits and employee FICA, testing filing status, refundability and the per-worker cap.
- **P6. Implement state and DC income taxes and credits** (Normal, after P4 regional inputs and P5 outputs).
  Split by distinct rule families, including base adjustments and credit ordering.
- **P7. Implement state and DC payroll rules** (Normal, after P3 and P4 regional inputs, parallel with P6 and P8).
  Apply worker contributions and exemptions, including SDI, PFML and WA Cares. Verify the zero employee share for
  DC paid leave.
- **P8. Apply rate defaults, overrides and owner bills** (Normal, after P3 and P4 pilot defaults, parallel with P6–P7).
  Compute local income tax on wages, sales tax on spending and owner tax from the bill. Test the sourced default,
  assumed local zeros, overrides including zero, clearing an override, invalid rates and a missing bill.

Create one “US 2026 federal and integration” issue and five “US 2026 [region]” issues
using the chart groups. South Atlantic owns DC's inputs, OTR reference cases and DOES payroll evidence.
P6–P8 divide engine work by rule family because multiple jurisdictions use the same formulas. Each collector owns
its region's data and source extracts for that year. Collect national and regional inputs concurrently in separate
worktrees. The federal collector merges the five branches, owns the 2026 source index and reference suite,
and assembles the 2026 goldens after the programs land. Open one integrated data PR for cold
review. Regional collectors flag unfamiliar state formulas for P6–P7 and provide official worked cases before
integration, so engine issues can proceed against regional branches. Use additive fixtures in each rule PR.

Dispatch independent rule families with disjoint files. Give the common engine entry point one integrator.
Stack UI branches on the engine they consume. Keep existing golden edits under one owner and apply cross-model
review and human layout review at the usual gates.
[Data splits and stacked branches][orchestrator] · [Classes and verification rules][agents]

### M3. Build the domestic views

Stack the four P9 issues in order. Each branch owns one new interaction pattern and its browser checks.

- **P9a. Switch countries** (Normal, after P2 and P5–P8). Add the country toggle and version
  scenario links. Test restoration of each draft and of older Canadian links.
- **P9b. Edit a US wage household** (Complex, stacked on P9a). Enter earner wages, filing status, ages and
  dependents. Verify that edits recalculate the selected jurisdiction.
- **P9c. Edit tax assumptions for a state or DC** (Normal, stacked on P9b, requires P8). Add taxable spending,
  tenure, owner bill and Household rate controls. Test Basic defaults, Advanced overrides, level switching, labels,
  validation and save/restore including zero. DC offers only the sales override among the three rates.
- **P9d. Select a US region** (Normal, stacked on P9c). Filter the chart with the five agreed labels.
  Test keyboard and touch selection, focus and overflow at both phone widths.
- **P10. Verify each jurisdiction for publication** (Normal, after P9a–P9c for California and P4–P9d elsewhere).
  Check editable inputs, references, negative totals, missing inputs and offline performance for all 51
  jurisdictions in 2026. Publish only those that pass. Once verified, California can advance to M4 while P9d and
  verification elsewhere proceed.

### M4. Ship the first state–province comparison

- **P11. Compute the California–province pair** (Normal, after P10 verifies California and 2026 annual FX is available).
  Map household inputs, apply dated FX and return native totals, matched subtotals and their converted difference.
- **P12. Display the California–province pair** (Complex, stacked on P11). Pair California with a province chosen
  by the user. Display the engine's amounts, coverage and filing assumptions. Test missing US inputs and FX.

### M5. Add the cross-region shortlist

- **P13. Choose states and DC across regions** (Normal, after P12 ships). Save a shortlist from any published region
  and verify both phone widths.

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
2. Household Basic defaults to the sourced combined sales rate. Household Advanced can override it. Owners supply
   their property tax bill.
3. Ship the state–province pair first, starting with California and a Canadian province. Add the cross-region
   shortlist afterward.
4. The region names are Northeast, Midwest, South Atlantic, South Central and West.

## Open question

Should county and city income tax rates live in Household Advanced, with Basic assuming zero for each until the
user sets a rate? The proposed placement keeps configured rates visible by name and active at Basic.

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
[jobs]: ../src/ui/calculation-jobs.ts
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
[oh-city]: https://tax.ohio.gov/home/forms/other-form-resources/08municipal-income-tax-forms
[oh-school]: https://tax.ohio.gov/individual/file-now/school-district-income-tax-page
[pa]: https://dced.pa.gov/local-government/local-income-tax-information/local-withholding-tax-faqs/
[mi]: https://www.michigan.gov/taxes/citytax/what-cities-impose-an-income-tax
[cra]: https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/about-your-tax-return/tax-return/completing-a-tax-return/personal-address-information/marital-status.html
[fx]: https://www.bankofcanada.ca/rates/exchange/annual-average-exchange-rates/
[ppp]: https://www.oecd.org/en/data/indicators/purchasing-power-parities-ppp.html
[health-ca]: https://www.canada.ca/en/health-canada/services/canada-health-care-system.html
[health-us]: https://www.healthcare.gov/glossary/total-cost-estimate/
[regions]: https://www2.census.gov/geo/pdfs/maps-data/maps/reference/us_regdiv.pdf
[usps]: https://pe.usps.com/text/pub28/28apb.htm
[post]: https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/symbols-and-abbreviations.page
