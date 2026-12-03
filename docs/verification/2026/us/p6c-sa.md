# P6c South Atlantic state credits

Issue: [#466](https://github.com/yuorme/tax-visualizer/issues/466), parent
[#425](https://github.com/yuorme/tax-visualizer/issues/425).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, class Normal.
Assigned independent reviewer: Codex `gpt-6.2-astra`, effort `high`; review belongs to the orchestrator.

## Coverage and integration

Coverage is **2026 only**, for DE, FL, GA, MD, NC, SC, VA and WV. DC remains the existing pilot.
All 23 active collector program IDs are registered, with 75 explicitly deferred credit/housing entries retained
and accounted for below. Files are confined to the assigned regional module, test fixtures and this note.
There are no production `data/us/` files, shared-rule edits, Canadian result changes or UI changes.
`docs/SCOPE.md` describes the Canadian application; its existing scope is unchanged by this isolated US stage.

The existing credit pipeline orders and caps the components and allocates filing-unit awards once. DE uses
state-unit components for its separate columns: personal credits precede the EITC election; the joint federal
EITC belongs to the column with greater tax after personal credits. The formula reconstructs the other column
from P6a's combined income/deduction lines and calls P6b. A tie goes to the first adult. P6a currently limits
this separate-column arrangement to childless households. The ordinary joint return includes dependents.

MD applies nonrefundable EITC, poverty credit, refundable EITC, child credit and housing relief in that order.
Its EITC refund subtracts **pre-credit** state tax. GA low-income credit precedes its child credit; SC two-earner
credit precedes its EITC; VA spouse adjustment precedes its mutually exclusive low-income/EITC election.
WV family credit is nonrefundable; its property credit is refundable. Formula order does not depend on YAML order.
Shared numeric/evidence helpers, federal EITC tables and whole-income property excess are reused. None of the
collected EITC shapes exactly matches a shared standalone percentage program without an election or special rule.
Use `createStateCreditCalculator({ federalData })`: MD's complete eligibility calculation requires national data,
including cases where the federal credit is zero because of an age or SSN rule that Maryland waives.

MD homeowner relief reduces the property bill. It is represented as an uncapped housing benefit in this stage,
so it can reduce total tax even with no income-tax liability; it is not an income-tax refund on Form 502.
When `propertyReliefAlreadyIncluded` is true, no extra homeowner award is subtracted. WV HEPTC is a separate
income-tax refund and still applies to an already-net property bill; no deferred senior/veteran credit is fabricated.

## Pinned test inputs and supplements

`tests/us/p6c-sa/inputs/imports.json` pins PR #445 commit
`e5c15f62c23d13b2a32b29edd7386f59c5392011`, each original
`data/us/2026/south-atlantic/{DE,FL,GA,MD,NC,SC,VA,WV}.yaml` path, original file hash and selected semantic hash.
Only income/housing credit collections, DE/VA schedules and VA's personal-exemption base datum are projected.
Deferred inventories exercise the production launch-scope gate. Unused contract fields are explicit missing
scaffolding. Federal wage/EITC inputs reuse the pilot's entire federal fixture, pinned to original
`data/us/2026/federal.yaml` at `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`.
The 100 referenced source records come from the pinned regional index, pilot sources and one RTC-1 addition.
The production `loadYear` validates the assembled year; tests verify projection hashes without upstream git refs.

Original selected values are unchanged. These **collector supplements are required before production integration**:

- GA child credit: numeric `custody-months-must-exceed`, from the DOR's more-than-six-month custody rule.
- MD renter credit: numeric age, dependent-age, rental-month and claim-age lookback bounds from 2026 RTC-1;
  its Chart 2 income progression; and marginal income-contribution bands from SDAT. The derived increment
  `26650 - 21150 = 5500` and first-person intercept `21150 - 5500 = 15650` are marked estimated/derived;
  the intercept never creates one-person under-60 eligibility.
  RTC-1 explicitly uses 2025 age, income and rent for the 2026 application. End-of-year age is reduced by the
  data's one-year lookback; income/rent/history use the stable-household assumption below. The source is not HHS's
  current-year poverty guideline: SDAT's published Chart 2 controls this award.

## Assumptions and genuine limits

The region exports `assumptions` for the future integrator's coverage/tooltip copy. Adults are not dependents,
inmates, blind or disabled; no occupational service, special project, donation, adoption, care expense, prior
disallowance or carryover is assumed. Dependent flags attest to otherwise unrepresented dependency facts.
GA also checks supplied age, relationship, qualification and custody months; no noncustodial assignment is assumed.
MD's under-six credit uses IRC 152 dependency, including an otherwise eligible dependent without federal CTC.
Its Education Article disability-assessment route stays deferred: permanent-disability status is a different test.

MD EITC treats false SSN flags as timely ITINs, including qualifying children, under the statutory waiver of
IRC 32(m). For a childless filer below the federal minimum age, the hypothetical federal calculation uses the
published federal minimum age solely to bypass that waived gate; the upper-age rule remains intact.
Supplied federal EITC is otherwise reused. No local MD EITC or poverty credit is added to state income tax.

Per the brief's ordinary-household policy, MD housing assumes assets below the program limit, a taxable ordinary
principal residence and a valid lease/application. Current gross wages proxy prior-year household income before
salary deductions; current qualifying rent and residence months proxy the prior year. No other income or residents
are assumed. Common home value proxies assessed value, with eligible tax prorated for the assessment cap.
These are estimates, not a factual assertion of assets or assessment; the awards carry derived/estimated evidence.
They supersede the collector's conservative unknown-asset/subsidy zero defaults without changing copied values.

For MD renters, unknown subsidy status assumes ordinary unsubsidized housing; qualifying rent excludes utilities.
A supplied subsidy disqualifies the under-60 family route. For an older subsidized renter, the actual subsidy and
taxable-property details cannot be recovered: the result is **incomplete**, with a specific coverage reason.
The disabled-adult rental route is outside the launch household contract. A supplied zero/nonpositive owner value
also reports incomplete when an assessment share is needed; it is not converted to a guessed assessment.

WV assumes timely paid Class 2 tax on one principal home, all owners income-eligible and no senior/veteran award.
Supplied federal AMT disqualifies HEPTC. Household residence counts for property eligibility use supplied months,
including resident dependents who do not qualify for federal credits. WV separate-return family tests halve the
poverty threshold and step, retaining family size; these are isolated state-unit tests because federal MFS is not
an accepted launch scenario. No new federal filing status or spouse-income input is introduced.

## Independent sources and calculation map

Official sources checked on 2026-12-02. Carried prior-form rules and estimated 2026 poverty values retain their
collector evidence; they are not described as final 2026 returns. Inputs to isolated tests deliberately supply
P6a/P6b/federal lines to exercise P6c; a synthetic EITC amount is not asserted to follow from the fixture's wages.
Wage-base construction still uses the production federal function.

- **DE:** [30 Del. C. §§1110, 1117](https://delcode.delaware.gov/title30/c011/sc02/index.html) and
  [§1102 rates](https://delcode.delaware.gov/title30/c011/sc01/index.html). `de-*` goldens cover age 59/60,
  dependents, caps, elections, rounding and both separate columns. At tax 500, personal 110 and federal EITC 1000,
  offset 200 beats refund 45: net 190. At tax 130, refund 45 beats offset 20: net -25.
  Separate taxable amounts 6750/16750 use table midpoints 6775/16775:
  `round(66 + 1775×.039)=135`, `round(261 + 6775×.048)=586`.
  Personal credits leave 25/476; only the second spouse gets EITC 200, leaving net 25/276.
- **GA:** [Form 500/IT-511](https://dor.georgia.gov/document/document/2025-it-511-individual-income-tax-booklet/download)
  low-income worksheet and [2026 child-credit guidance](https://dor.georgia.gov/qualifying-child-credit).
  `ga-band-*` covers every band boundary: a three-person return gets per-person amounts 26/20/14/8/5/0.
  Income 5999.50 rounds to 6000 before selection. `ga-child-*`, custody and qualification goldens cover under-six
  eligibility, six versus seven months, relationship, ITIN and no carryforward. At income 5000 with one young child,
  low-income credit 52 uses the first 52 of tax 100; child entitlement 250 uses only the remaining 48.
- **MD EITC/poverty:** [§10-704](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtg/10-704.pdf) and
  [Form 502 instructions, worksheets 18A/18A.1/18B/21A](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf).
  `md-married-*`, `md-between-matches`, `md-unmarried-*`, `md-young-*`, `md-itin-*` and `md-poverty-*` distinguish
  the offset/refund rates, age/ITIN exceptions and strict poverty boundary. Federal 1000 and tax 100 give offset
  100 and refund `450-100=350`; tax 475 gives offset 475 and no refund. Federal 664 for a childless individual
  gives a 564 refund after tax 100. At wages 10000 and joint tax 750, offset 500 precedes capped poverty credit 250.
  Income 15959 gives `round(.05×15959)=798`; at 15960 the strict poverty test fails. State additions are tested.
  Hypothetical federal plateaus 664/4427 use
  [IRS 2026 inflation adjustments](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf), not captured engine outputs.
- **MD child:** [§10-751](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtg/10-751.pdf).
  `md-child-*` covers rounded income before each commenced-thousand step and full phase-out; dependency tests
  distinguish CTC eligibility from state dependency. Two young dependents receive 1000 at income 15000,
  900 at 15001 and 16000, 800 at 16001, 100 at 24000 and zero at 24001. A third dependent age six adds nothing.
- **MD owners:** [SDAT program/formula](https://dat.maryland.gov/realproperty/Pages/Homeowners'-Property-Tax-Credit-Program.aspx)
  and [2026 HTC-1](https://dat.maryland.gov/Documents/2026%20-%20HTC%201%20-%20LONG%20form.pdf).
  `md-owner-*` covers marginal contributions, assessment/income caps and already-included relief.
  At income 25000, contribution is `4000×.04 + 4000×.065 + 9000×.09 = 1230`;
  eligible tax 2000 gives 770. At income 16000, home value 600000 and tax 2000, the assessment cap admits tax
  1000, less contribution 420 = 580. At income 60000, contribution 4380 leaves 1620 from tax 6000;
  income 60001 disqualifies. A targeted test keeps gross wages fixed while changing federal AGI.
- **MD renters:** [SDAT worked example/formula](https://dat.maryland.gov/realproperty/Pages/Renters'-Tax-Credits.aspx)
  and [2026 RTC-1](https://dat.maryland.gov/SDAT%20Forms/2026%20Renters%E2%80%99%20Tax%20Credit%20Application%20RTC-1%20Form.pdf).
  `md-renter-*` reproduces the published `3600×.15 - 265 = 275` example at income 11000, with an eligible household.
  It covers six/five rental months, prior-year ages, child presence, Chart 2's strict income limit, subsidy status
  and maximum. Income 21149 gives contribution `100 + 13149×.055`, rounded 823; rent 12000 gives credit 977.
  At 21150 the two-person under-60 route is ineligible. Current age 61 satisfies prior-year age 60.
- **SC:** [2026 reform, Act 110/IL26-20](https://www.dor.sc.gov/sites/dor/files/policies/IL26-20.pdf) and
  [SC1040 instructions](https://www.dor.sc.gov/sites/dor/files/forms/IITPacket_2025.pdf).
  `sc-eitc-*` tests federal EITC 100/160/161: `min(200,1.25×EITC)` is 125/200/200, then capped by tax.
  `sc-two-earner-*` reproduces the published qualified-income arithmetic `16000×.007=112`, using already-adjusted
  wage income, plus the 350 maximum and zero-income spouse. `sc-order-cap` applies 140 before the last 60 of EITC.
- **VA:** [Form 760 spouse worksheet](https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf)
  and [§58.1-339.8](https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-339.8/).
  `va-spouse-*` reproduces the published 47000 taxable/12000 lower-spouse example: joint tax 2445 less split
  taxes `470 + 1755` gives 220. Tests include the 259 shortcut and taxable/net-income gates.
  `va-cli-*` and `va-refundable-*` choose the larger allowed benefit: tax 250, CLI entitlement 300 and federal EITC
  1000 choose offset 250; tax 100 chooses refund 200. The equally sized nonrefundable EITC is dominated by the
  refundable option. Poverty equality qualifies; the next dollar does not. Salary deductions precede spouse tax.
- **WV:** [§11-21-22b](https://code.wvlegislature.gov/11-21-22b/) and
  [IT-140 HEPTC-1](https://tax.wv.gov/Documents/PIT/2025/it140.PersonalIncomeTaxFormsAndInstructions.2025.pdf).
  `wv-family-*` tests every 300-dollar step and its adjoining dollar, the zero tail and eight-person cap.
  Poverty 15960 gives all 500 tax; 15961–16260 gives 450; the next band gives 400; 18660 gives 50;
  18661 gives zero. `wv-separate-*` tests poverty 10820 and 150-dollar steps for a two-person family.
  `wv-property-*` independently gives `1800 - .04×25000 = 800`, checks the 1000 maximum, inclusive 300%-poverty
  gate, AMT and tenure, and counts a resident who is not a federal credit qualifier.

## Golden and validation summary

Only the new regional `golden.json` is added: **123 cases, 259 asserted result values** (named applied credits
plus net tax). Existing golden files, expected values, inputs and tolerances are unchanged. Counts are for 2026:

| State | New cases | New result values |
| --- | ---: | ---: |
| DE | 10 | 29 |
| FL | 2 | 2 |
| GA | 19 | 39 |
| MD | 38 | 82 |
| NC | 2 | 2 |
| SC | 8 | 17 |
| VA | 10 | 20 |
| WV | 34 | 68 |

Combined-rule cases are DE's personal/EITC elections, GA's low-income/child cap, MD's EITC/poverty reconciliation,
SC's two-earner/EITC cap and VA's spouse adjustment/election. The calculations above independently explain their
combined result. The targeted tests also reverse inventory order, check missing companions/supplements, assert
default/source evidence, reject missing federal eligibility data, and verify once-only household allocation.

The regional suite passed **136 tests**. Required final validation is `npm run check`: lint/docs, typecheck,
all tests, single-file build, browser inventory and smoke. The final execution result is reported in the PR.

## Deferred program inventory

The following collected IDs are coverage limits, never active zero-credit formulas. Each preserves the collector's
official parameters and `modelled-at-launch: false`. Dependent-care expenses are assumed absent; narrow-population
facts remain outside launch scope under parent #425's recorded user decision. Verified repeals/no-tax inventories
are distinguished in their reasons. Ordinary wage/housing defaults remain active and sourced.

### DE

- `de-dependent-care-v1`:
  No qualifying care-expense/provider/subsidy inputs at launch; retain statutory rules for later modelling.
- `de-volunteer-service-credit-v1`:
  Volunteer service and membership not supplied.
- `de-organ-bone-marrow-donation-credit-v1`:
  Organ donation and unreimbursed costs not supplied.
- `de-land-conservation-credit-v1`:
  Certified conservation donation and carryover not supplied.
- `de-historic-home-credit-v1`:
  Rehabilitation certification, project expenses and low-income classification not supplied.

### FL

- `fl-dependent-care-no-personal-tax-v1`:
  No Florida individual income-tax program.
- `fl-homestead-exemptions-v1`:
  Bill-level exemptions need assessment, millages, locality and qualifying facts; ACS net owner-tax
  estimate already reflects bill relief.
- `fl-blind-widow-disabled-exemption-v1`:
  Bill-level exemptions need assessment, millages, locality and qualifying facts; ACS net owner-tax
  estimate already reflects bill relief.
- `fl-disabled-veteran-exemption-v1`:
  Bill-level exemptions need assessment, millages, locality and qualifying facts; ACS net owner-tax
  estimate already reflects bill relief.
- `fl-disabled-person-first-responder-exemption-v1`:
  Bill-level exemptions need assessment, millages, locality and qualifying facts; ACS net owner-tax
  estimate already reflects bill relief.
- `fl-optional-senior-homestead-exemption-v1`:
  Bill-level exemptions need assessment, millages, locality and qualifying facts; ACS net owner-tax
  estimate already reflects bill relief.
- `fl-deployed-service-member-exemption-v1`:
  Bill-level exemptions need assessment, millages, locality and qualifying facts; ACS net owner-tax
  estimate already reflects bill relief.

### GA

- `ga-dependent-care-v1`:
  No qualifying care-expense/provider/subsidy inputs at launch; retain statutory rules for later modelling.
- `ga-qualified-caregiving-credit-v1`:
  Caregiving expenses and disability/provider facts not supplied.
- `ga-foster-adoption-credit-v1`:
  Foster/adoption status and date not supplied.
- `ga-disabled-home-credit-v1`:
  Disability certification and accessible-home expenses not supplied.
- `ga-national-guard-life-insurance-credit-v1`:
  Guard service and SGLI premiums not supplied.
- `ga-rural-health-professional-credit-v1`:
  Profession, county and certification not supplied.
- `ga-teacher-recruitment-retention-credit-v1`:
  Designated teaching employment and participation not supplied.
- `ga-rural-physician-legacy-credit-v1`:
  Preexisting rural-physician qualification not supplied.
- `ga-disaster-assistance-credit-v1`:
  Special expenses, occupational certification, preapproval or donation category not supplied by launch
  household contract.
- `ga-foster-adoption-pre2021-credit-v1`:
  Special expenses, occupational certification, preapproval or donation category not supplied by launch
  household contract.
- `ga-community-faculty-preceptor-credit-v1`:
  Special expenses, occupational certification, preapproval or donation category not supplied by launch
  household contract.
- `ga-qualified-education-expense-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.
- `ga-qualified-rural-hospital-donation-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.
- `ga-qualified-law-enforcement-donation-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.
- `ga-qualified-foster-child-donation-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.
- `ga-qualified-education-donation-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.
- `ga-historic-home-rehabilitation-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.
- `ga-land-conservation-credit-v1`:
  Special donation/project qualification, preapproval and cost facts are not supplied by launch inputs.

### MD

- `md-dependent-care-default-v1`:
  No qualifying care-expense/provider/subsidy inputs at launch; retain statutory rules for later modelling.
- `md-quality-teacher-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-oyster-float-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-long-term-care-insurance-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-preservation-easement-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-venison-donation-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-community-investment-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-endow-maryland-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-preceptor-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-independent-living-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-hbcu-endowment-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-senior-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-student-loan-debt-relief-credit-v1`:
  Specific expenses, certification, occupation, assets or senior facts not supplied by launch contract.
- `md-historic-home-rehabilitation-credit-v1`:
  Certified rehabilitation and costs not supplied.
- `md-disabled-child-credit-deferred-v1`:
  Child disability assessment and special-education eligibility facts are not supplied by launch inputs.

### NC

- `nc-dependent-care-repealed-v1`:
  Repealed statutory program, retained to distinguish verified absence from assumed zero.
- `nc-historic-home-rehabilitation-credit-v1`:
  Historic certification and rehabilitation expenses not supplied.
- `nc-elderly-disabled-homestead-exclusion-v1`:
  Bill-level relief requires assessed value, disability/veteran status and application; not additional
  refund against ACS net tax.
- `nc-disabled-veteran-homestead-exclusion-v1`:
  Bill-level relief requires assessed value, disability/veteran status and application; not additional
  refund against ACS net tax.
- `nc-property-tax-circuit-breaker-deferral-v1`:
  Bill-level relief requires assessed value, disability/veteran status and application; not additional
  refund against ACS net tax.

### SC

- `sc-dependent-care-v1`:
  No qualifying care-expense/provider/subsidy inputs at launch; retain statutory rules for later modelling.
- `sc-college-tuition-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-classroom-teacher-expense-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-exceptional-needs-tuition-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-residential-renewable-energy-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-residential-retrofit-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-residential-insurance-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-exceptional-needs-donation-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-conservation-easement-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-historic-home-rehabilitation-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-premarital-preparation-credit-v1`:
  Qualifying education, medical, property, donation or certification facts absent at launch.
- `sc-nursing-care-credit-v1`:
  Qualifying care expenses, physician certification or approved donation facts absent at launch.
- `sc-pregnancy-resource-credit-v1`:
  Qualifying care expenses, physician certification or approved donation facts absent at launch.

### VA

- `va-livable-home-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.
- `va-historic-rehabilitation-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.
- `va-land-preservation-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.
- `va-riparian-buffer-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.
- `va-education-scholarship-donation-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.
- `va-firearm-safety-device-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.
- `va-neighborhood-assistance-credit-v1`:
  Certified project, donation, specialized purchase or disability facts absent at launch.

### WV

- `wv-dependent-care-default-v1`:
  No qualifying care-expense/provider/subsidy inputs at launch; retain statutory rules for later modelling.
- `wv-nonfamily-adoption-credit-v1`:
  Adoption facts not supplied.
- `wv-motor-vehicle-property-tax-credit-v1`:
  Vehicle assessed value, personal property tax and timely payment facts not supplied.
- `wv-disabled-veteran-property-tax-credit-v1`:
  Disability/veteran certification absent at launch.
- `wv-senior-citizens-property-tax-credit-v1`:
  Senior/disability exemption-program enrollment and SCTC-A amount absent at launch.
