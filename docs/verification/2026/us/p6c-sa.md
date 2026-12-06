# P6c South Atlantic state credits

Issue: [#466](https://github.com/yuorme/tax-visualizer/issues/466), parent
[#425](https://github.com/yuorme/tax-visualizer/issues/425).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, class Normal.
Assigned independent reviewer: Codex `gpt-6.2-astra`, effort `high`; review belongs to the orchestrator.
Round 2 coder: Codex `gpt-6.2-astra`, effort `high`, following review by `gpt-6.2-sol`.

## Coverage and integration

Coverage is **2026 only**, for DE, FL, GA, MD, NC, SC, VA and WV. DC remains the existing pilot.
The registry covers the 23 active programs from the collector pin and the additional GA eligible-itemizer credit.
The 75 deferred income and housing entries are accounted for below.
There are no production `data/us/` files, shared-rule edits, Canadian result changes or UI changes.
`docs/SCOPE.md` describes the Canadian application; its existing scope is unchanged by this isolated US stage.

The existing credit pipeline orders and caps the components and allocates filing-unit awards once. DE uses
state-unit components for its separate columns: personal credits precede the EITC election; the joint federal
EITC belongs to the column with greater tax after personal credits. The formula reconstructs the other column
from P6a's combined income/deduction lines and calls P6b. A tie goes to the first adult. P6a currently limits
this separate-column arrangement to childless households. The ordinary joint return includes dependents.

MD applies nonrefundable EITC, poverty credit, refundable EITC, child credit and housing relief in that order.
Its EITC refund subtracts **pre-credit** state tax. GA applies low-income, itemizer and child credits in order.
SC two-earner credit precedes its EITC; VA spouse adjustment precedes its mutually exclusive low-income/EITC election.
WV family credit is nonrefundable; its property credit is refundable. Formula order does not depend on YAML order.
Shared numeric/evidence helpers, federal EITC tables and whole-income property excess are reused. None of the
collected EITC shapes exactly matches a shared standalone percentage program without an election or special rule.
Use `createStateCreditCalculator({ federalData })`: MD's complete eligibility calculation requires national data,
including cases where the federal credit is zero because of an age or SSN rule that Maryland waives.

MD homeowner relief reduces an explicitly gross entered property bill. Default ACS bills already include relief.
It is represented as an uncapped housing benefit in this stage,
so it can reduce total tax even with no income-tax liability; it is not an income-tax refund on Form 502.
When `propertyReliefAlreadyIncluded` is true, no extra homeowner award is subtracted. WV HEPTC is a separate
income-tax refund and still applies to an already-net property bill; no deferred senior/veteran credit is fabricated.

## Pinned test inputs and supplements

`tests/us/p6c-sa/inputs/imports.json` pins PR #445 commit
`e5c15f62c23d13b2a32b29edd7386f59c5392011`, each original
`data/us/2026/south-atlantic/{DE,FL,GA,MD,NC,SC,VA,WV}.yaml` path, original file hash and selected semantic hash.
The projection includes income/housing credits, DE/VA schedules, VA base data and MD's owner rate and monthly rent.
Deferred inventories exercise the production launch-scope gate. Unused contract fields are explicit missing
scaffolding. Federal wage/EITC inputs reuse the pilot's entire federal fixture, pinned to original
`data/us/2026/federal.yaml` at `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`.
The source index includes the collector and pilot sources, the housing forms and statutes, and Georgia SB 56.
The production `loadYear` validates the assembled year; tests verify projection hashes without upstream git refs.

Original selected values are unchanged. These **collector supplements are required before production integration**:

- GA child credit: numeric `custody-months-must-exceed`, from the DOR's more-than-six-month custody rule.
- GA eligible itemizers need the complete `ga-eligible-itemizer-v1` entry, including the published
  `per-taxpayer` amount, refundability, carryforward treatment and source records.
- MD homeowners and renters each need their own `minimum-credit` of $1 under Tax-Property §§9-104(j) and 9-102(i).
- WV family credit needs `separate-threshold-percent` of 50% from FTC-1 Table 2. WV homestead credit needs
  `minimum-refund` of $10 from §11-21-23(b).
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
GA checks age, relationship and federal qualification. It checks custody months for parents filing apart.
The launch household assumes no written or court-ordered assignment to a noncustodial parent.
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

For MD renters, unknown subsidy status assumes ordinary unsubsidized housing.
Entered qualifying rent excludes utilities.
ACS gross rent is an estimated proxy that may include utilities; the contract cannot resolve utility adjustments.
Current-year newborns are excluded from the prior-year household; children born in that prior year are included.
An under-60 positive award relying only on ITIN child documentation is incomplete pending verification of RTC-1's
Social Security card requirement. A qualifying SSN child or an older applicant does not need that uncertain route.
A supplied subsidy disqualifies the under-60 family route. For an older subsidized renter, the actual subsidy and
taxable-property details cannot be recovered: a positive result is **incomplete**, with a specific coverage reason.
Actual qualifying rent can establish a zero. An ACS estimate alone cannot resolve a subsidized older applicant's claim.
For an ordinary unsubsidized household, a zero from the ACS rent estimate is complete and carries its survey evidence.
The disabled-adult rental route is outside the launch household contract. A supplied zero/nonpositive owner value
also reports incomplete when an assessment share is needed; it is not converted to a guessed assessment.

WV assumes timely paid Class 2 tax on one principal home and no senior/veteran award.
Supplied income controls eligibility; federal AMT disqualifies both credits.
Household residence counts use supplied months,
including resident dependents who do not qualify for federal credits. WV separate-return family tests halve the
poverty threshold and step, counting exemptions on the return without an absent spouse. These are isolated tests:
federal MFS is not an accepted launch scenario. No new federal filing status or spouse-income input is introduced.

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
  the offset/refund rates, age/ITIN exceptions and inclusive poverty boundary. Federal 1000 and tax 100 give offset
  100 and refund `450-100=350`; tax 475 gives offset 475 and no refund. Federal 664 for a childless individual
  gives a 564 refund after tax 100. At wages 10000 and joint tax 750, offset 500 precedes capped poverty credit 250.
  Income 15959 gives `round(.05×15959)=798`. At 15960, §10-709 also gives a 798 credit on the 1000 assumed tax,
  leaving 202. State additions are tested. [2026 Maryland boundary verification](p612-md-va-gaps.md#maryland)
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
  18661 gives zero. Corrected `wv-separate-*` tests use one exemption: poverty 7980 and 150-dollar steps.
  `wv-property-*` independently gives `1800 - .04×25000 = 800`, checks the 1000 maximum, inclusive 300%-poverty
  gate, AMT and tenure, and counts a resident who is not a federal credit qualifier.

## Golden and validation summary

The initial regional `golden.json` contains **123 cases, 259 asserted result values** (named applied credits
plus net tax). Round 1 corrects six cases below and adds `round1-golden.json` with 54 cases and 118 values.
Goldens outside this PR, cases unrelated to findings and all tolerances are unchanged. Initial counts for 2026:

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

The regional suite has **193 tests** after round 1. Required final validation is `npm run check`: lint/docs, typecheck,
all tests, single-file build, browser inventory and smoke. The final execution result is reported in the PR.

## Round-1 corrections and independent recalculation

Addresses [review 7367565010](https://github.com/yuorme/tax-visualizer/pull/487#issuecomment-7367565010).
All blocking, should-fix and minor findings are addressed inside the owned region, tests and note.
No finding is skipped and no shared-rule change is required. The existing P6b VA schedule already rounds its tax.
Before changing formulas, the minimized review regressions reproduced 31 failures and 17 controls passed.
Six initially malformed new MFS scenarios were then corrected to isolated state returns, matching the launch contract.
Expected amounts below were written from official instructions and arithmetic, never captured from this engine.

### Eligibility, income, allocation and rounding

- **GA joint newborns:** [DOR](https://dor.georgia.gov/qualifying-child-credit) limits the extra custody rule to
  parents filing apart; [Publication 501](https://www.irs.gov/publications/p501) permits birth-year residency
  based on the child's lifetime. A joint qualifying November newborn receives 250 even with two residence months;
  an otherwise identical nonjoint claim fails the more-than-six-month test. Round 2 extends the joint-return
  treatment to all federally qualifying children under six, including children placed for adoption during the year.
- **GA low income:** IT-511 worksheet line 2 counts self, spouse and natural/adopted children, represented by
  relationship `child`; a sibling, stepchild, foster child or descendant does not add an exemption on this worksheet.
  At federal AGI 19500, self alone gives 5; self plus a natural/adopted child gives 10. Gross wages 22000 less 1000
  Section 125 premiums and 1500 traditional 401(k) gives federal AGI 19500 and credit 5. The worksheet's age-65 extra
  exemption cannot arise in the current shared contract, which limits adults to age 64; no senior coverage is claimed.
- **MD owner bills:** the original collector's owner rate is now copied from the same pinned commit as the credits,
  with its source path, selected field and semantic hash in `inputs/imports.json`. Production resolution at value
  200000 gives 1824.8653896920268, or 1825 on a whole-dollar form, with origin `Default` and relief flag false.
  That ACS net bill receives no further owner benefit. An explicitly gross entered bill of 1825 instead gives
  `1825 - (160 + 260 + 810) = 595`; an entered bill marked relief-included gives zero.
- **MD prior-year residents:** [RTC-1](https://dat.maryland.gov/SDAT%20Forms/2026%20Renters%E2%80%99%20Tax%20Credit%20Application%20RTC-1%20Form.pdf)
  asks for the prior year's residents. A parent, current six-year-old and current newborn form a two-person prior
  household, so income 23000 exceeds Chart 2's strict 21150 limit: zero. If the younger child is currently one,
  the prior household has three people, the limit is 26650 and the award is
  `12000×.15 - (100 + (23000-8000)×.055) = 875`. Supplied ages override the stable-household proxy.
- **MD documentation and zeros:** RTC-1's child Social Security card requirement does not establish acceptance of
  ITIN-only child documents. A positive under-60 claim dependent on that route reports a named coverage gap;
  another qualifying SSN child resolves it. Older applicants need no child, and a calculated zero needs no uncertain
  documentation. At income 11000, subsidized older applicants with actual annual rent 0 or 1000 have zero excess
  over the 265 contribution, so they receive complete zero results. Positive subsidized older claims retain the
  occupancy/property coverage gap. [COMAR](https://regs.maryland.gov/us/md/exec/comar/18.07.02.02) distinguishes
  utilities; ACS gross rent is explicitly labelled an estimate that can include them. No utility facts are invented.
- **MD minimum awards:** [owner §9-104](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtp/9-104.pdf) and
  [renter §9-102](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtp/9-102.pdf) prohibit credits below 1.
  At owner income 16005, contribution is `160 + 260 + 5×.09 = 420.45`: bills 421/421.45/422 leave .55/1/1.55,
  producing 0/1/2 after testing the minimum before whole-dollar rounding. At renter income 11010, contribution is
  `100 + 3010×.055 = 265.55`: rents 1774/1777 produce excess .55/1 and awards 0/1. Currency subtraction retains
  cents before comparing the sourced minimum; rounding each contribution first would create the prohibited award.
- **WV return exemptions:** [FTC-1/Table 2](https://tax.wv.gov/Documents/PIT/2025/it140.PersonalIncomeTaxFormsAndInstructions.2025.pdf)
  uses exemptions on the return. One separate-return exemption gives `15960×50% = 7980`; the absent spouse adds
  none. Credit on tax 500 is 500 at 7980, 450 at 7981–8130, 400 at 8131, 50 at 9330 and zero at 9331.
  The sourced separate-threshold percent is now a parameter. The five prior expectations at 10820 through 12170
  must all become zero credit and tax 500; their former two-person threshold was the review's identified error.
- **WV income/AMT/refund:** FTC-1 and HEPTC contribution include supplied increasing modifications. Federal AGI
  15900 plus additions 100 moves FTC-1 to the 90% band, giving 450 on tax 500; AMT disqualifies FTC-1 as well.
  Property AGI 25000 plus additions 1000 yields `1800 - .04×26000 = 760`. HEPTC eligibility still uses federal AGI:
  AGI 47880 qualifies at three times 15960 even with 1000 additions; bill 4000 gives the capped credit 1000.
  [§11-21-23(b)](https://code.wvlegislature.gov/11-21-23/) prohibits an excess refund below 10, without removing
  the offset against remaining tax. At AGI 10000, contribution 400, bill 405 and no liability give zero; bill 410
  gives refund 10. With tax 5, bill 405 offsets 5. With tax 10 and bill 415, offset 10 survives but refund 5 does
  not. FTC-1 reducing tax 5 to zero also removes the offset room, so the same bill 405 pays no property refund.
- **Prescribed tax lines:** [SC instructions](https://dor.sc.gov/sites/dor/files/SoftwareDeveloperForms/SC1040Inst.pdf)
  give lower qualified wage `15500×.007 = 108.50`, rounded 109. Gross lower wage 20000 less 1000 Section 125 and
  3500 traditional 401(k) gives the same 109; after-tax premiums and Roth contributions leave qualified wages 20000
  and credit 140. [VA worksheet](https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf)
  with wages 6000/30000, taxable 16640 and tax 702 splits at `6000-930 = 5070`: taxes
  rounded separately at the worksheet tax lines, as calculated immediately below.

VA's bands are 2% through 3000, 3% on 3000–5000, 5% on 5000–17000, and 5.75% above 17000.
Thus tax at 5070 is `60 + 60 + 70×.05 = 123.50`, rounded 124; tax at 11570 is
`60 + 60 + 6570×.05 = 448.50`, rounded 449; adjustment is `702-124-449 = 129`.
The original pretax fixture also produced a 129 adjustment using gross wages. Round 2 replaces that wage split.
At taxable 60000, primary tax is `720 + 43000×.0575 = 3192.50`, rounded 3193; the maximum adjustment remains 259,
so net tax is 2934. For WV's 30% band on tax 375, `375×.30 = 112.50`, rounded 113. Existing decimal-safe `round`
is reused on these prescribed lines. Round 2 also corrects the subtraction of FTC-1 percentage points.

- **DE election and columns:** [PIT-RSS](https://revenuefiles.delaware.gov/2025/PITForms_Instructions/PIT-RSS_2025-01_PaperInteractiveIPM.pdf)
  chooses refundable when 4.5% is at least remaining liability. At tax 155 less personal 110, refundable EITC 45
  wins the exact tie with offset 45; net remains zero. Two separate columns with wages 10000 each, deductions 3250
  and taxable 6750 use midpoint 6775: `round(66 + 1775×.039) = 135` each. Personal credits leave 25/25; only the
  first gets refund 45, leaving -20/25. The audit also found dependent personal credits omitted from that column
  comparison. Adding a newborn dependent to the first column makes its personal entitlement 220, capped at 135;
  remaining taxes become 0/25, so only the second column gets refund 45, giving 0/-20. The shared P6a launch
  currently restricts separate columns to childless households; this additional isolated case verifies the formula.

### Cross-state audit and golden changes

Every active state was checked for birth-year children, SSN/ITIN distinctions, the form's income measure,
combined spouse liability, and incomplete coverage versus known zeros. DE personal, GA child, MD child and WV
family cases cover ITIN newborns under their own dependency rules; federal EITC matching in DE/SC/VA retains the
supplied federal eligibility result. MD's statutory ITIN EITC waiver remains separate from RTC-1 child paperwork.
FL and NC retain ordinary zero results with a supplied ITIN newborn. The form-specific measures are federal AGI
for GA, state AGI for VA CLI, federal wage bases for SC/VA spouses, gross wages before salary reductions for MD
housing, and WV's separate federal-AGI eligibility/modified-income contribution. Joint credits use combined
liability once; DE compares its two remaining columns, and WV's refund minimum uses liability after FTC-1.
Supplied facts take precedence over ordinary assumptions; existing narrow-population exclusions remain unchanged.

Only six existing PR cases change: WV's five mistaken separate-return cases change ten result values, and VA's
maximum-spouse case changes one net-tax value and one starting-tax input. No case combines those corrections.
All other 117 original cases and their expected results remain unchanged. No original MD golden asserted an
ITIN-only renter award; the review's 275 example is now explicitly covered by the documentation-gap regression.

The separate round-1 file adds these 2026 cases/result values:

| State | Added cases | Added values | Rule paths |
| --- | ---: | ---: | --- |
| DE | 5 | 20 | Tied columns, dependent allocation, refundable election tie |
| FL | 1 | 1 | Ordinary zero with newborn/ITIN facts |
| GA | 10 | 20 | Joint birth-year residency, relationships, federal AGI after deductions |
| MD | 12 | 24 | Bill relief, minimums, prior-year household, known zeros, newborn dependency |
| NC | 1 | 1 | Ordinary zero with newborn/ITIN facts |
| SC | 4 | 8 | Decimal rounding, actual wage reductions, federal SSN eligibility result |
| VA | 3 | 7 | Worksheet tax rounding, actual wage reductions, federal SSN eligibility result |
| WV | 18 | 37 | Return exemptions, additions, AMT, rounding, refund/offset limits, newborns |
| Total | 54 | 118 | Separate independent expectations |

Combined-rule new values include DE personal/EITC elections and WV FTC-1/property refund ordering, calculated
above from each statute's sequence. Targeted tests additionally exercise production default bill resolution,
positive ITIN documentation gaps versus complete zeros, and the estimated ACS utility disclosure.
All new numeric thresholds have official source evidence and declared supplement entries in `imports.json`.
The collector must carry those supplements before integration, alongside the original GA custody/MD renter data.

## Round-2 corrections

Addresses [review 7368682823](https://github.com/yuorme/tax-visualizer/pull/487#issuecomment-7368682823).
Two round-1 cases required replacement expectations. The other 175 existing regional cases retain their inputs
and expectations. The new `round2-golden.json` adds 13 independently calculated cases and 28 results for 2026.

| State | Previous cases corrected | Previous results corrected | Added cases | Added results |
| --- | ---: | ---: | ---: | ---: |
| GA | 1 | 2 | 5 | 12 |
| MD | 0 | 0 | 6 | 12 |
| VA | 1 | 2 | 0 | 0 |
| WV | 0 | 0 | 2 | 4 |

**Georgia child.** The joint-return case supplies a federally qualifying one-year-old who lived with the filers
for two months. A November adoption placement can satisfy federal residency for that year. Georgia limits its
additional custody test to filers who file apart, so a $500 liability now receives $250 and leaves $250.
The former zero credit and $500 net both depended on the erroneous six-month screen. A joint placement without
federal qualification still yields zero. The joint rule needs no birth-year parameter.
[Georgia DOR](https://dor.georgia.gov/qualifying-child-credit), [IRS Publication 501](https://www.irs.gov/publications/p501)

**Georgia itemizers.** Section 48-7-27.1 grants $300 per resident taxpayer electing itemized deductions, up to tax
liability for the year. With $95,000 AGI and $25,000 of eligible mortgage interest, the 2026 tax is
`(95,000 − 25,000) × 4.99% = 3,493`. Form 500 line 19 leaves $3,193. The single standard deduction of $15,000
gives $3,992 and zero itemizer credit. A joint itemized return has two taxpayers and a $600 entitlement.
On a synthetic $100 liability, a parent and child at $19,500 AGI take $10 of low-income credit at line 17.
The itemizer credit uses the remaining $90 at line 19, leaving zero for the child's Schedule 2 credit (code 215).
An integration test passes the mortgage through the existing federal, state-base, schedule and credit calculators.
[SB 56 §2-5](https://gov.georgia.gov/document/2023-signed-legislation/sb-56/download#page=10),
[Form 500 instructions](https://dor.georgia.gov/document/document/2025-it-511-individual-income-tax-booklet/download#page=18),
[2026 rates and deductions](https://dor.georgia.gov/taxes/important-tax-updates)

**Maryland.** A zero gross owner bill proves zero relief even with a zero assessed-value proxy. An under-60
applicant receiving housing subsidies is ineligible even if rent and months are missing. For an older subsidized
applicant, $1,000 of actual rent at $11,000 income gives $150 of assumed tax against a $265 contribution.
The same ACS gross-rent estimate leaves actual occupancy rent and exempt-property eligibility unresolved.
[RTC-1, p. 3](https://dat.maryland.gov/SDAT%20Forms/2026%20Renters%E2%80%99%20Tax%20Credit%20Application%20RTC-1%20Form.pdf#page=3),
[COMAR 18.07.02.02](https://regs.maryland.gov/us/md/exec/comar/18.07.02.02)

The owner and renter statutes apply their minimum to the unrounded excess. At renter income $11,010, the
contribution is `4,000 × 2.5% + 3,010 × 5.5% = 265.55`. Annual rent $1,776.72 gives
`1,776.72 × 15% − 265.55 = 0.958`, below $1. Moving one cent either side of $1,777 gives an excess of
$0.9985 or $1.0015 and awards of $0 or $1. The owner formula had the same premature cents rounding.
At $16,000 income, contribution is $420. With a $600,000 assessment, half the bill qualifies.
A bill of $841.99 leaves $0.995 and no award. A bill of $842 leaves exactly $1.
[Owner §9-104](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtp/9-104.pdf),
[renter §9-102](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtp/9-102.pdf)

**Virginia.** The earlier pretax fixture gave $129 with either adjusted or gross wages. Moving $3,000 of gross
wages from the lower earner to the other spouse preserves joint wages, deductions, taxable income and $702 tax.
The lower spouse now has `5,000 − 1,000 − 1,000 − 930 = 2,070` after salary reductions and the exemption.
The other worksheet share is $14,570. Their rounded taxes are `round(2,070 × 2%) = 41` and
`round(120 + 9,570 × 5%) = 599`. The adjustment changes from $129 to $62 and net tax from $573 to $640.
Substituting gross wages splits at $4,070 and $12,570 and yields $111. The revised test rejected that mutation.
[Form 760 spouse worksheet](https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf#page=18)

**West Virginia.** With one exemption and a $15,960 threshold, incomes of $18,000 and $18,500 are seven
and nine $300 steps above the threshold, counting partial steps. Subtracting ten percentage points per step
leaves 30% and 10%. On $5 and $15 liabilities both credits are exactly $1.50, rounded to $2.
The two net liabilities are $3 and $13.
[FTC-1](https://tax.wv.gov/Documents/PIT/2025/it140.PersonalIncomeTaxFormsAndInstructions.2025.pdf#page=13),
[§11-21-22b](https://code.wvlegislature.gov/11-21-22b/)

The audit covered residency and filing status, wage definitions, fractional rates and award minima, housing
evidence, and the active and deferred inventories across the eight states. The SC reduced-wage test also
rejected a gross-wage substitution ($140 versus $109). MD owner proration and the renter documentation check
had related rounding and proxy issues, now covered. The collector checklist above includes the GA program and
each required MD and WV threshold. All changes fit within #466's regional ownership.

## Round-3 corrections

All three findings concern Maryland's 2026 housing credits. Seven new cases in `round3-golden.json` assert the award
and net tax, adding 14 results. Each case isolates one refundable credit against zero starting liability.
The 190 earlier cases retain their original inputs and 405 results because none exercised the reported errors.
One targeted test had asserted incomplete coverage for an unsubsidized renter with a zero ACS estimate. It now
requires a complete zero. [Round-3 review](https://github.com/yuorme/tax-visualizer/pull/487#issuecomment-7370315480)

**Unsubsidized rent estimate.** Two adults and three prior-year resident children with $37,500 of wages fall below
the five-person Chart 2 limit of $37,650. Maryland's 2025 ACS median monthly gross rent is $1,822
(B25064, geography 0400000US24). Six qualifying months give $10,932 rent and $1,639.80 assumed property tax.
The contribution is `4,000 × 2.5% + 29,500 × 5.5% = 1,722.50`. The award is zero even if all three ITIN-only
children could document eligibility. The test resolves the collector's monthly default through both production
resolvers and checks its source on the credit. An older subsidized renter still needs actual rent for a rent-based zero.
[RTC-1, p. 3](https://dat.maryland.gov/SDAT%20Forms/2026%20Renters%E2%80%99%20Tax%20Credit%20Application%20RTC-1%20Form.pdf#page=3),
[ACS B25064](https://www2.census.gov/programs-surveys/acs/summary_file/2025/table-based-SF/data/1YRData/acsdt1y2025-b25064.dat)

**Owner assessment and income.** The eligible share of a $700,000 assessment is $300,000 / $700,000, or 3/7.
A $68.60 gross bill therefore yields $29.40 of eligible tax. At $8,710 income, the contribution is
`710 × 4% = 28.40`, leaving exactly the $1 minimum. Joint wages of $4,300.11 and $4,409.90 raise the contribution
to $28.4004 and put the excess below the minimum. At $8,708.75 income and a $69.65 bill, the excess is
`29.85 − 28.35 = 1.50`. The regional whole-dollar convention gives `md-owner-three-sevenths-half-dollar` its $2
award. The form calculation ends at $1.50. The owner income gate also uses combined gross wages, so $60,000.01
exceeds the $60,000 cap. [Tax–Property §9-104(a)(14), (g), (j)](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtp/9-104.pdf)

**Renter income.** At $11,010.49 income and $1,777.01 annual qualifying rent, the exact excess is
`266.5515 − (100 + 3,010.49 × 5.5%) = 0.97455`. Section 9-102(i) therefore gives zero. The same wage precision
applies to Chart 2. A parent and child with $21,149.99 of wages fall below its $21,150 limit. On $12,000 rent,
their excess is `1,800 − (100 + 13,149.99 × 5.5%) = 976.75055`, giving $977.
[Tax–Property §9-102(a), (h), (i)](https://mgaleg.maryland.gov/2026RS/Statute_Web/gtp/9-102.pdf),
[RTC-1, Chart 2](https://dat.maryland.gov/SDAT%20Forms/2026%20Renters%E2%80%99%20Tax%20Credit%20Application%20RTC-1%20Form.pdf#page=3)

The regional audit traced gross-wage rounding, assessment proration, minimum comparisons and eligibility gaps.
Only Maryland uses these household housing worksheets or ACS rent for a credit. WV HEPTC uses whole-dollar
return lines and tests the refund after the liability offset. The other states' credits use return amounts or
verified ordinary zeros. No collector policy values changed. The monthly rent and evidence come from the existing pin.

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
