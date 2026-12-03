# P6c-w: West state credits

Issue [#463](https://github.com/yuorme/tax-visualizer/issues/463), parent #425. Coverage: **2026 only**.
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal dispatch.
Assigned reviewer: Codex `gpt-6.2-astra`, effort `high`; the orchestrator runs the independent review.

## Coverage and integration

Only `src/us/engine/state/credits/regions/w/`, `tests/us/p6c-w/` and this note change. CA remains the pilot's
responsibility. No production `data/us/`, shared credit formula, contract, UI, pilot or Canadian golden changes.
Every active collected formula is registered; the shared `verified-zero` implementation remains registered once.
HI/MT ordinary federal matches adapt the collector's fraction datum to the existing shared match implementation.
Other EITCs reuse the federal table only for state identification-number or childless-age exceptions.

| Jurisdiction | Active programs implemented |
| --- | --- |
| AK, NV | Verified zero ordinary wage and housing credits |
| AZ | `az-dependent-credit`, `az-family-income-credit`, `az-increased-excise-credit`; zero ordinary housing |
| CO | `co-earned-income-credit`, `co-child-credit`; verified zero Family Affordability, TABOR and ordinary housing |
| HI | `hi-earned-income-credit`, `hi-refundable-food-excise`, `hi-low-income-renter-credit` |
| ID | `id-food-credit`; verified zero expired child credit and ordinary housing |
| MT | `mt-earned-income-credit`, `mt-property-tax-assistance`, `mt-elderly-homeowner-renter-credit` |
| NM | `nm-working-families-credit`, `nm-child-income-credit`, `nm-low-income-comprehensive-rebate` |
| NM housing | `nm-county-low-income-property-rebate` |
| OR | `or-personal-exemption-credit`, `or-earned-income-credit`, `or-kids-credit`; zero ordinary housing |
| UT | `ut-taxpayer-credit`, `ut-earned-income-credit`, `ut-child-credit`, `ut-at-home-parent`; zero ordinary housing |
| WA | `wa-working-families-credit`, `wa-senior-property-exemption`; zero ordinary wage-income tax credit inventory |
| WY | `wy-property-tax-refund`; verified zero ordinary wage credit |

All awards are filing-unit scoped, allocated once to the first adult's state unit. AZ dependent credit precedes
family credit; refundable excise credit follows both. UT taxpayer credit precedes EITC and child credit, followed
by the nonapportionable at-home-parent credit. Other refundable awards follow ordinary offsets. MT bill assistance
precedes its separately refundable elderly credit; that credit uses the bill **after** assistance. Collection
ordering never controls statutory ordering. Nonrefundable entitlement and the offset actually allowed are separate.

P8b must bind federal data with `createStateCreditCalculator({ federalData })`. Standard UT deductions use the
collected deduction, excluding the separate federal nonitemizer charitable deduction; itemization uses the federal
deduction and removes only allowed income-tax SALT net of property tax. Sales-tax itemization is retained.

Property programs consume the common resolved bill, home value and qualifying rent inputs. MT PTAP and WA
exemption are bill relief represented as refundable benefit components for the existing credit contract. NM/WY
also honor the collector's already-included rule. A user-entered bill marked as including relief suppresses those
awards; ACS defaults still receive estimated relief. The separate MT elderly refund remains eligible on a net bill.
Consumers must count these benefits once: do not both subtract the returned credit from property tax and subtract
it again from `netIncomeTax`. Net owner tax for downstream deductions requires P8b's existing reconciliation work.
No shared-rule change is required by this branch. Missing consumed inputs or parameters still produce a gap.

## Pins and collector supplements

All twelve credit projections are from PR #442, commit
`bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4`, original paths `data/us/2026/west/<code>.yaml`.
Only `incomeTax.credits` and `housingCredits` are copied, including disabled inventory to exercise the scope gate.
Source records come from that commit's `tests/us/p4-w/sources.yaml`. The national fixture is the pilot's federal
file from `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`, original `data/us/2026/federal.yaml`, with its referenced
source records from `data/us/2026/sources.yaml`. `inputs/imports.json` records individual paths, commits, original
file hashes and semantic projection hashes. Tests strip only declared supplements before checking each hash.
The production `loadYear` validates all projections and source references; tests do not need collector git refs.

The collector needs these additive fields before production integration; original selected values are preserved:

- CO EITC: numeric ordinary childless minimum age 19 from DR0104TN, rather than an age embedded in prose.
- OR EITC: numeric young-dependent age bound 3 from SB1507 and the collected rule.
- HI food/renter: presence over 9 months; food-only birth-year age 0; renter extra adult exemption age 65.
- MT elderly: six-month minimum occupancy from Schedule 2EC.
- UT at-home-parent: integer infant age 0 from the collected rule.
- MT PTAP round 1: graduated taxable-value tiers and effective-rate rounding increment from ARM42.19.206 and
  the published 2026 homestead rates. These supersede the collector's preserved market-value-proration prose.
- MT PTAP, NM county rebate, WA exemption and WY refund: explicit `refundable: true`, meaning that housing relief
  does not depend on income-tax liability. This metadata is an accounting classification, not a claim that PTAP
  or the WA exemption is legally an income-tax refund.

These additions carry the program's existing official source evidence and existing continuity/estimate status.
Final 2026 publication gaps remain marked estimated: NM indexed child/LICTR amounts, WA WFTC amounts and county
property proxies, retained MT PTAP thresholds, and carried prior-form structures are not final 2026 form claims.

## Independent sources and calculations

Official sources checked on 2026-12-02; prior-form carry-forwards retain their collector evidence. Expected amounts
were written from these formulas and tables without capturing engine outputs. Upstream source extracts remain
available at the pinned collector commit under `docs/verification/2026/sources/`.

- [AZ dependent statute](https://www.azleg.gov/ars/43/01073-01.htm),
  [family statute](https://www.azleg.gov/ars/43/01073.htm),
  [excise statute](https://www.azleg.gov/ars/43/01072-01.htm), and
  [Form 140 instructions](https://azdor.gov/sites/default/files/document/FORMS_INDIVIDUAL_2025_140i.pdf):
  carry the 2025 worksheet structure with the enacted 2026 young-dependent amount 125. At AGI 201,001, two
  thousand-dollar steps give multiplier .90: `round(125 × .90) = 113`. Rounding the reduction first would
  incorrectly give 112. At 200,001, `round(125 × .95) = 119`. The threshold itself leaves 125. Ages 16/17
  produce 125/25. A single household at income 10,000 with tax 100 and one child has dependent entitlement 125,
  offset 100; family entitlement 80, offset zero; refundable excise 50; net tax -50. Form lines 49/50 establish
  dependent-before-family order. Joint income 23,600 with two dependents gets family credit `4 × 40 = 160`.
  Excise income uses **federal** AGI; family income uses **Arizona** AGI. Claimant needs an employment-valid SSN;
  spouse/dependent timely ITINs are permitted. Exactly 12,500 is eligible for the single excise credit.
- [CO EITC guidance](https://tax.colorado.gov/income-tax-topics-earned-income-tax-credit),
  [DR0104TN](https://tax.colorado.gov/sites/tax/files/documents/DR0104TN_2025.pdf), and
  [2026 child tables](https://tax.colorado.gov/income-tax-topics-child-tax-credit): ordinary 2026 match is 25%.
  Hypothetical federal EITC 1,001 gives 250. A childless worker aged 19–24 at wages 10,000 gets
  `round(664 × .25) = 166`; an ordinary 18-year-old gets zero. The young-child single table awards 1,200 at
  AGI 27,000; 600 from 27,001 through 52,000; 200 through 79,000; zero above. The joint first threshold is
  37,000. Children aged 0/5 qualify; age 6 does not. State child credit permits ITIN children.
- [IRS 2026 parameters](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) and the pilot's independently verified
  federal table convention: childless wages 10,000 lie on the 664 plateau. One child at wages/AGI 20,000 lies on
  the 4,427 plateau. Thus CO/NM ITIN credits are `round(4427 × .25) = 1107`, and OR's young-child match is
  `round(4427 × .17) = 753`. SSN and age exceptions change eligibility, not the federal dollar schedule.
- [HI N-311](https://files.hawaii.gov/tax/forms/current/n311_i.pdf),
  [Schedule X](https://files.hawaii.gov/tax/forms/current/schx_i.pdf), and
  [N-356](https://files.hawaii.gov/tax/forms/current/n356_i.pdf): food credit single income bands give
  220/200/170/140/110/0 at 14,999/15,000/20,000/25,000/30,000/40,000. Joint AGI 50,000 with three qualified
  people gives `3 × 70 = 210`. A dependent present only nine months is excluded, ten months is included.
  At renter AGI 29,999 and qualifying rent 1,001, one person's credit is 50; rent 1,000 or AGI 30,000 gives zero.
  EITC `round(1001 × .40) = 400`. At income 10,000, one adult/one child and tax zero, independent synthetic
  federal EITC 664 gives state EITC 266, food 440, renter 100, net -806.
- [ID food statute](https://legislature.idaho.gov/statutesrules/idstat/Title63/T63CH30/SECT63-3024A/) and
  [2026 tax notice](https://tax.idaho.gov/pressrelease/withholding-tables-updated-for-2026/): standard election
  gives `5 × 155 = 775` for two adults/three dependents; zero wages still permit the refundable 155 credit.
  Receipts-based elections are not inferred. The child credit is expired in 2026.
- [MT Schedule 2EC](https://revenue.mt.gov/files/Forms/Montana-Individual-Income-Tax-Return-Form-2/Form_2_2025_Schedule_2EC.pdf),
  [elderly credit guidance](https://revenue.mt.gov/property/property-tax-help/montana-elderly-homeowner-renter-credit),
  [PTAP application](https://revenue.mt.gov/files/Forms/Property_Tax_Assistance_Program_PTAP_Application_Form_PTAP.pdf),
  and [2026 guide](https://revenuefiles.mt.gov/files/Forms/Publication-1/Publication-1-2026.pdf):
  retained 2026 single PTAP bands end at 14,286/19,532/29,037 with reductions 80%/50%/30%; later live editions
  must not replace these year-specific inputs. At value 836,000, graduated rounded taxable values give
  `1000 × (7190 - 4556) / 7190 = 366.34214186369957` after the county's whole-dollar assessment step.
  At age 62 and income 20,000, 2EC net income is 7,400, reduction
  `round(7400 × .035) = 259`; net property bill 600 gives credit 341. At income 10,000 and gross bill 1,000,
  PTAP gives 802.6315789473684, leaving a rounded net bill of 197 for 2EC. At 34,000 W-2 wages plus federal
  EITC 1,000 and state EITC 200, gross
  household income is 35,200: `min(1150, 3000 - round(22600 × .05)) × .4 = 460`. Income 40,000/42,500/42,501
  with ample tax gives 345/230/115. Full eligibility ends strictly before 45,000. Adults aged 61 are ineligible;
  renters need at least six qualifying months and use 15% of rent. EITC `round(1001 × .20) = 200`.
- [NM PIT-RC instructions](https://realfile.tax.newmexico.gov/2025pit-rc-ins.pdf),
  [state child-credit overview](https://www.tax.newmexico.gov/new-mexico-child-tax-credit/), and the collector's
  linked statutes/indexing evidence: the 2026 child projection uses statutory amounts multiplied by
  `324.800 / 296.808`, rounded down: base 600 becomes 656, 400 becomes 437, and 25 becomes 27. Child awards
  use IRC152(c), including an eligible student aged 23, rather than federal CTC's under-17 test. LICTR indexes
  statutory amounts by `324.800 / 274.310`, rounded down: first-column base 195 becomes 230; base 220 becomes
  260; last-row base 15 becomes 17. Income ranges remain unindexed, so 1,000 gets 230, 1,001 gets 260, and
  36,000 gets 17 for one person. Seven household members use the six-person column, first-row base 520 gives
  615. County owner rebate at income 8,001 and bill 100 is `round(100 × .70) × .5048256926141544`, or
  35.33779848299081. The 350 cap precedes county weighting, giving 176.68899241495404. Working-families age
  18 is eligible; 17 is not. Other income is absent under the assumptions below.
- [OR 2026 legislation](https://www.oregon.gov/dor/Pages/2026-summary-of-legislation.aspx),
  [ORS315.273](https://www.oregonlegislature.gov/bills_laws/ors/ors315.html), and
  [resident instructions](https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf), and
  [published 2026 Kids figures][or-published-kids]:
  use collected 2026 exemption 263 and confirmed Kids Credit 1,050/full threshold 27,250. Ordinary/young-dependent
  EITC rates are 14%/17%. A joint household of three at AGI 200,000 gets exemption 789; single 100,001 gets zero.
  Kids phase-out uses OR-40 line 15 after the federal subtraction. Divide excess by 5,000 and round the ratio to
  two decimals. At line-15 income 27,275, reduction .01 gives `round(1050 - 1050 × .01) = 1040`; at 29,750
  the award is 525. Near the upper edge
  32,249, the rounded reduction ratio is 1, giving zero. At most five qualifying children aged through five count.
- [UT 2026 draft instructions](https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf),
  [child-credit law](https://le.utah.gov/~2026/bills/hbillenr/HB0290.pdf), and
  [at-home-parent law](https://le.utah.gov/xcode/Title59/Chapter10/59-10-S1005.html):
  at income 20,000, standard deduction credit `16100 × .06 = 966`; phase-out
  `round((20000 - 18696) × .013) = 17`; result 949. One newborn, a one-year-old and an eligible other dependent
  count as four exemptions: `round((16100 + 4 × 2167) × .06) - 17 = 1469`. Itemized deduction 20,000, SALT
  8,000 and property tax 3,000 removes 5,000 income tax: initial credit 900 minus 17 gives 883. Sales-tax
  election retains all 20,000: credit 1,183. With one child aged five and tax 1,100, taxpayer credit 1,079 leaves
  21 EITC offset, then zero child offset. A qualifying infant with parent W-2 wages 3,000 and family AGI 50,000
  gets at-home entitlement 100; parent wages 3,001 or age one gives zero. Utah's separate child credit includes
  children eligible for either federal IRC §24 classification.
- [WA WFTC statute](https://app.leg.wa.gov/rcw/default.aspx?cite=82.08.0206),
  [ETA3240](https://dor.wa.gov/sites/default/files/2026-07/ETA3240.2026.pdf),
  [property statute](https://app.leg.wa.gov/RCW/default.aspx?cite=84.36.381), and
  [county thresholds](https://dor.wa.gov/sites/default/files/2023-08/Income_ThreshTY24-26.pdf):
  collector's **estimated** WFTC maximum 345, ceiling 19,540 and width 2,500 give phase-out start 17,040.
  At earned income 18,040, refund is `345 - round(1000 × .138) = 207`; at 19,539 the minimum is 50; ceiling
  gives zero. Joint one-child wages 55,000: `675 - round((55000 - 53863) × .135) = 522`.
  King County property data at home value 100,000 has fully exempt component
  `(0.0008119179 + .00254 + .0002329) × 100000 = 358.48179` and remaining regular rate
  `.0015067096 + .00415 - .0002329 = .0054238096`. Lowest tier exempts 60,000 additional value:
  `358.48179 + 60000 × .0054238096 = 683.910366`; middle tier exempts 50,000, total 629.67227; upper tier
  gets 358.48179. Do not add the parks rate to the regular aggregate. Age 62 at tax-year end meets the preceding
  year-end age-61 test; age 61 does not. Each county award is capped by the bill **before** weighting.
  Independently summing decimal county weights at income 10,000, value 100,000 and bill 700 gives
  671.2392805179597. Each county term before its 700 cap is `81.19179 + 90.402576 + 100000 × local-excess-rate
  + 60000 × local-regular-rate + 40000 × fully-exempt-regular-rate`; the final term is zero outside King.
- [WY refund guidance](https://revenue.wyo.gov/admin-faqs) and
  [official application](https://drive.google.com/uc?export=download&id=1IxtADyKNUYWOPmFh7rh_dtQBkeMScgYm):
  Albany County income through 98,313 receives `min(.75 × 1000, 815.91) = 750`; through 114,043 the award
  becomes `750 × .65 = 487.50`; above that zero. A 5,000 bill reaches the county cap 815.91. County rows are
  population-weighted estimates, with the cap and income tier applied in each county first. Renter award is zero.
  At income 10,000 and bill 1,000, independent decimal summation of `weight × min(750, county-cap)` gives
  655.8856705443539. These aggregate WA/WY checks distinguish per-county caps from a cap on the final average.

The original draft's two King County expectations were corrected by the arithmetic above: the lowest-tier partial
exempt value is 60,000 and middle-tier value 50,000. No existing baseline was changed to resolve a failure.

## Assumptions and exclusions

Ordinary household assumptions follow #425's recorded decisions: adults are not dependents, students, blind,
disabled, incarcerated, homeless or former foster youth; timely identification numbers and applications; one
filing household with no unentered income, assistance, special expenses, carryovers or competing claimant.
Dependent eligibility flags attest to federal relationship, age/student/disability and residence exceptions;
state age and extra presence tests remain separate. NM/OR IRC152(c) child qualification uses the EITC child flag
without requiring federal CTC age or SSN eligibility. HI dependent presence uses supplied months in home as the
ordinary presence proxy; food credit alone assumes ordinary maternal presence/pregnancy under N-311 for newborns.
The renter credit requires each dependent's own presence over nine months, including newborns.
Rent inputs are out-of-pocket qualifying rent, in ordinary taxable housing. Subsidy exclusions are assumed already
removed from an actual qualifying-rent entry; ACS gross rent remains an estimated proxy, not a precise net-rent bill.

Owners occupy one principal home for the full year, including MT's seven-month and WY's nine-month tests. MT
elderly coverage includes ages 62–64; WA includes ages 62–64 under its preceding-year age test. Other special-status
housing programs remain excluded. MT PTAP uses current federal wage AGI as the collector's 2024-income proxy;
2EC uses federal W-2 wages plus modeled refundable federal/state income credits as the proxy for prior cash receipts,
with no previous housing refund. NM MGI uses gross cash wages before elective payroll deductions, no other cash;
county absence uses the collector's eligible-population weight. WA/WY county calculations use the collected
population weights and proxies. WA starts with federal AGI. WY total income is modeled W-2 wages plus no other
specified additions; it assumes five-year residence and assets below its per-adult limit. The home
and retirement savings are not invented as disqualifying assets. UT infant age one can include an exactly
12-month-old child, but integer ages cannot identify that day: conservatively award only age zero. Full-time
home care is assumed when an infant's parent meets the W-2 wage and household-income tests.

Every collected disabled program ID is retained below. They are coverage exclusions, not unknown active formulas.
`ordinary-wage-coverage-assumptions` in AZ/CO/HI/ID/MT/NM/OR/UT is metadata rather than an award.
Under #425, dependent-care expenses and narrow-population facts are assumed absent:

| State | Excluded program IDs (shared prefix/suffix expanded as described) |
| --- | --- |
| AK | `ak-dependent-care-income-credit-unmodelled`, `ak-narrow-population-income-credit-unmodelled` |
| AZ | `az-qco-credit-unmodelled`, `az-foster-charity-credit-unmodelled`, `az-public-school-credit-unmodelled` |
| AZ schools | `az-original-school-tuition-credit-unmodelled`, `az-switcher-school-tuition-credit-unmodelled` |
| CO care | `co-dependent-care-credit-unmodelled`, `co-qualified-care-worker-credit-unmodelled` |
| CO other | `co-long-term-care-insurance-credit-unmodelled`, `co-child-care-contribution-credit-unmodelled` |
| CO other | `co-disability-assistance-credit-unmodelled`, `co-health-care-preceptor-credit-unmodelled` |
| CO housing | `co-senior-housing-credit-unmodelled` |
| HI | `hi-dependent-care-credit-unmodelled` |
| ID care | `id-aged-disabled-family-care-credit-unmodelled`, `id-live-organ-credit-unmodelled` |
| ID other | `id-parental-choice-credit-unmodelled`, `id-educational-charities-credit-unmodelled` |
| ID other | `id-youth-rehabilitation-credit-unmodelled` |
| MT | `mt-dependent-care-credit-unmodelled`, `mt-adoption-credit-unmodelled` |
| NM | `nm-child-day-care-credit-unmodelled`, `nm-special-needs-adoption-credit-unmodelled` |
| NM medical | `nm-senior-medical-credit-unmodelled` |
| NV | `nv-dependent-care-income-credit-unmodelled`, `nv-narrow-population-income-credit-unmodelled` |
| OR care | `or-working-family-dependent-care-credit-unmodelled` |
| OR disability | `or-severe-disability-credit-unmodelled`, `or-disabled-child-credit-unmodelled` |
| OR other | `or-veterans-home-physician-credit-unmodelled`, `or-political-contribution-credit-unmodelled` |
| OR other | `or-cultural-trust-credit-unmodelled`, `or-rural-health-practitioner-credit-unmodelled` |
| OR other | `or-rural-ems-credit-unmodelled`, `or-retirement-income-credit-unmodelled` |
| UT care | `ut-dependent-care-income-credit-unmodelled`, `ut-health-benefit-plan-credit-unmodelled` |
| UT adoption | `ut-adoption-nonrefundable-credit-unmodelled`, `ut-adoption-refundable-credit-unmodelled` |
| UT retirement | `ut-social-security-credit-unmodelled`, `ut-military-retirement-credit-unmodelled` |
| UT other | `ut-retirement-credit-unmodelled`, `ut-military-survivor-credit-unmodelled` |
| WA | `wa-dependent-care-income-credit-unmodelled`, `wa-narrow-population-income-credit-unmodelled` |
| WY | `wy-dependent-care-income-credit-unmodelled`, `wy-narrow-population-income-credit-unmodelled` |

No care-expense, donation-recipient, insurance-policy, disability, adoption, school-choice, military, retirement,
occupation or special housing claim is manufactured from general wage, charitable-gift or housing inputs.
AK PFD, repayable deferrals, separate optional local relief and future WA eligibility expansions remain outside scope.
The launch coverage display should carry these regional assumptions alongside `stateCreditCoverage`'s common copy.

## Golden mapping and validation

`tests/us/p6c-w/golden.json` originally added 165 cases and 357 asserted credit/net values in 2026. Counts by
jurisdiction: AK 1, AZ 18, CO 17, HI 16, ID 2, MT 21, NM 31, NV 1, OR 14, UT 19, WA 17, WY 8.
Round-1 corrections to this file are justified below; pilot and Canadian baselines are unchanged.

Case prefixes identify their rules: AZ dependent ages/stepped recapture, family status/count limits, excise SSN
and caps, and ordering/refund combination; CO age/ITIN exceptions and child bands; HI food bands/presence,
renter limits and combined refunds; ID family/zero-income food; MT EITC, PTAP bands/value cap/included bills,
elderly age/income/rent/multipliers and PTAP-before-2EC; NM EITC exceptions, IRC152(c) child bands, LICTR bands/
column cap and county cap/rate/included bills; OR exemption cutoff, enhanced/ITIN EITC and rounded Kids taper/
age/count cap; UT deduction/phase-out/newborn/SALT elections, wage cap, child §24 eligibility/age/taper, infant tests
and limited-liability order; WA maximum/taper/minimum/ceiling, ITIN and property age/tiers/bill cap; WY full/reduced/
zero/capped/included/renter paths. AK/NV zero cases exercise inventories. MT combined cases and HI/UT/AZ stacks
have independent component calculations above; their net is supplied schedule tax minus allowed offsets/refunds.
Single-county property cases use an actual collected county row with weight one to isolate its published formula;
all-county mixed caps have independent decimal expectations above. Distinct federal/state AGI cases verify AZ
family, HI renter and OR Kids bases; NM LICTR uses gross cash wages even when federal AGI is lower. Purity,
collection-order invariance and registry coverage are tested separately.

Targeted tests also verify source projection hashes, every active program's golden coverage, explicit exclusions,
national-data gaps, prerequisite credit evidence, missing housing inputs, and once-per-household allocation.
Validation commands: `npm ci`, `npm run check`, and the focused regional test file. The PR reports final outcomes.

## Round 1: form bases, taxable values and boundary regressions

Responds to [review comment 7366695296](https://github.com/yuorme/tax-visualizer/pull/484#issuecomment-7366695296).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`. Ordinary-household and prior-year proxies above are retained.
The feedback loop was the regional test file with new, independently calculated review cases: it reproduced
the reported wrong amounts before changing formulas. Source calculations, not engine output, set expectations.

Income definitions now follow each housing form:

- [MT instructions, Schedule 2EC line 1][mt-2ec-income] take Form 1040 line 1z wage income, after Section125 and
  traditional deferrals. Refundable federal/state income credits are still the documented prior-cash-receipt
  proxy. At gross wages 36,000 less a 3,000 traditional deferral, income is 33,000, net income 20,400 and
  reduction 1,020. A 3,000 bill leaves 1,980 before the 1,150 cap; the income multiplier is 1. Credit is 1,150.
- [WA Form63-0036][wa-income] starts from federal AGI. Ordinary households have none of its specified extra
  income or deductions; current AGI remains the prior-income proxy. King income 80,000 after a 6,000 deferral
  from 86,000 gross remains below 84,000. Its upper-tier exemption on value 100,000 is 358.48179, not zero.
- [WY application][wy-income] starts with federal total income and specified nontaxable additions. In covered
  wage-only households, total income is W-2 box1 and other additions are absent. Gross wages 100,000 less a
  4,000 deferral give 96,000: Albany's full tier pays 750 on a 1,000 bill, instead of the reduced-tier 487.50.
  This retains the collector's prior-income/bill timing proxies. NM's separate MGI definition is unchanged.

[ARM42.19.206(8)(c)][mt-etr] replaces PTAP market-value proration with graduated taxable values and effective
rates rounded to two decimal percentage places. [Published homestead rates][mt-tiers] are .76% on the first
378,000, .90% through 756,000, 1.10% through the next boundary 1,512,000, and 1.90% above. PTAP affects the
first 418,000. Reduce and round each eligible tier's rate first; sum rounded tier taxable amounts; calculate and
round separate effective rates for eligible and excess value. Apply those effective rates to their market values.
Infer parcel millage from the supplied bill and the unreduced taxable value, retaining the bill estimate's evidence.

For the published 618,000 example, unreduced tier values are 2,873 and 2,160, giving rounded effective rate .81%.
The baseline taxable value is `round(618000 × .0081) = 5006`. With 80% PTAP, eligible tier rates become .15%/.18%,
tier values 567/72, and eligible effective rate .15%. Eligible taxable value is 627; excess 200,000 at .90% is
1,800. Reduced taxable value is 2,427. At 600 mills the bill is 3,003.60 and relief is
`(5006 - 2427) × .600 = 1547.40`. A separate two-million-dollar case exercises all four taxable-value tiers:
unreduced .0119 gives 23,800, eligible value gives 627 and excess .0130 gives 20,566; relief at .600 is 1,564.20.
No rates, values or ages were added to source code; new parameters and source records are test-input supplements.

Across both reviews, nine original cases change numerically, totaling **19 credit/net values** (MT17, OR2).

- The five `MT-ptap-<income>` cases at 14,286, 14,287, 19,532, 19,533 and 29,037 all have value 418,000 and
  bill 1,000. The rounded unreduced rate is .77%. PTAP rates are .15%/.39%/.54% in the 80/50/30% bands.
  The county rounds the baseline to 3,219 and the reduced values to 627, 1,630 and 2,257.
  Relief is the 1,000 bill times the difference divided by 3,219. At cent precision the results are 805.22,
  493.63 (twice) and 298.85 (twice). Each net moves by the opposite credit difference.
- `MT-ptap-value-cap` has value 836,000. The baseline rounds from 7,189.60 to 7,190, and the excess
  rounds from 3,929.20 to 3,929. The eligible value is 627. Relief is `1000 × (7190 - 627 - 3929) / 7190`.
- `MT-ptap-joint` has value 80,000: ordinary .76% and PTAP .15% give `1000 × 61/76 = 802.6315789473684`,
  replacing 800. `MT-ptap-before-elder` uses the same PTAP calculation, then rounds its net bill
  `1000 - 802.6315789473684` to 197 for 2EC, replacing 200. The combined net independently subtracts both
  allowed benefits; this is the sole original case combining a corrected PTAP award with a downstream refund.
- Round 1 rounded the $10.50 reduction to $11 in `OR-kids-27275`, reducing the award to $1,039.
  [Issue #516](#oregon-kids-credit-rounding-516) supersedes that interpretation.

The two original `HI-presence` IDs become `HI-food-presence` and `HI-renter-presence`; inputs and expected amounts
are unchanged. A uniqueness assertion now covers both golden files. All other original inputs, values and
tolerances remain fixed. The default-bill targeted assertion uses the same independently calculated `1000 × 61/76`.

Additional independent review cases cover:

- OR income after subtractions: 29,750 less federal tax subtraction 1,000 gives line15 income 28,750. Excess
  1,500/5,000 is .30; credit is `1050 - 315 = 735`. At income 27,975, exact ratio .145 rounds to .15;
  line 9 is $157.50, leaving $892.50, which rounds to $893 on the return under the #516 correction.
  The [2026 expenditure report][or-published-kids], section1.412, confirms the unchanged 1,050 amount and
  27,250–32,250 range. Those copied values were projected by the collector but are now independently published;
  final-form procedures retain their estimate status. This source and the PTAP supplements are collector handoff items.
- UT [TC-40 line1][ut-dependents] counts federal CTC **or ODC** dependents, including a timely-ITIN child
  reassigned to ODC by [Schedule8812][irs-odc]. At income 40,000 with one child, initial credit is
  `round((16100 + 2167) × .06) = 1096`; reduction `round(21304 × .013) = 277`; credit 819, replacing the
  erroneous 689 in the review probe. A newborn included on TC-40 line1a is also on line1c; two exemptions
  produce `round((16100 + 2 × 2167) × .06) - 277 = 949`, including an otherwise eligible ITIN newborn.
- UT [at-home-parent statute][ut-w2] uses W-2 compensation. A parent's 3,500 gross less traditional deferral
  750 gives box1 2,750. With the other parent's 47,000, AGI is 49,750 and infant entitlement is 100. AGI
  50,001 separately rejects the award even with a nonworking parent. The full-time-care assumption remains.
- HI [ScheduleX line8][hi-renter-presence] requires each renter exemption's own presence over nine months.
  A six-month-old supplied with six presence months does not count: single renter credit is 50. Ten supplied
  months gives 100. N-311's gestation provision remains food-only and is not imported into the renter formula.
- WA King large-home cases exercise the lowest-tier percentage and middle-tier maximum: at value 200,000,
  income 50,000, exempt value is 120,000 and relief 1,367.820732; at value 300,000, income 65,000, the 35%
  value is capped at 70,000 and relief is `1075.44537 + 379.666672 = 1455.112042`.
  WY Albany at income 100,000/bill 5,000 caps first at 815.91, then multiplies .65: refund 530.3415.
- AZ income 213,500 has 14 stepped reductions: decimal multiplier .30 times 125 is 37.50, rounded to 38.
  Compute the decimal complement exactly before rounding; binary `1 - 14 × .05` must not lower the result.

`round1-golden.json` adds **17 cases / 36 credit-net values**: AZ1, HI2, MT3, OR2, UT4, WA3 and WY2 cases.
At the round-1 head the files had 182 cases / 393 values and the regional suite had 190 tests. A scratch mutation run
independently restored each reported bad reading: WA lowest-tier fraction, WA middle-tier cap, WY cap order,
UT family AGI limit and HI newborn presence. All five were killed by monetary assertions in the new cases.
The scratch runner restored each source file after its probe; no mutation machinery is shipped.

## Round 2 review fixes

Codex `gpt-6.2-astra`, effort `high`. [Review 7367763566][round2-review].

Montana first rounds each tier's rate and taxable dollars, then rounds each effective rate to .01 percentage
points under ARM 42.19.206. Yellowstone County's next step applies the rate to market value and rounds the result
to the nearest dollar before applying millage. Its 2026 example records 121,000 at .15% as 182. Using the review's
600 mills, the unreduced .76% gives 920, the bill is 552 and relief is `(920 - 182) × .600 = 442.80`.
[Montana rule][mt-etr] and [county statement, calculation steps 1–2][mt-county].

An independent decimal worksheet recalculated all 24 previous MT fixtures including the EITC match, 2EC income,
housing expense, cap and multipliers. Relative to the reviewed head, six original cases change (12 credit/net
values). The five 418,000 homes and the 836,000 capped home use the rounded values calculated above. The 80,000
joint and combined cases already had whole-dollar values of 608 and 120. Their PTAP remains 802.63 to the cent
and the combined case still enters 197 on 2EC. The two-million-dollar fourth-tier case also had integral values.
The only revised round-1 case is the 618,000 home (two credit/net values). Its 600-mill input bill changes from
3,003.48 to 3,003.60 because its baseline rounds from 5,005.80 to 5,006. Relief rises from 1,547.28 to 1,547.40.

Two additional Montana cases distinguish the individual rounding steps:

- At income 22,000 and value 398,000, the 30% reduction gives tier rates .53% and .63%. The tier amounts
  round to 2,003 and 126. Their sum of 2,129 gives an effective rate of .53%. The baseline .77% gives 3,065
  and the reduced .53% gives 2,109. Relief is `3000 × (3065 - 2109) / 3065 = 935.725938…`.
  Removing either tier-rate or tier-dollar rounding independently produced 896.57 and failed this golden.
- At income 22,000 and value 618,050, the eligible 418,000 at .54% gives 2,257.20, and the excess 200,050
  at .90% gives 1,800.45. Separately rounded, the two sum to 4,057. Rounding their sum would give 4,058.
  With a baseline of 5,006 and a 600-mill bill, relief is `(5006 - 4057) × .600 = 569.40`.

Washington's Working Families reduction also has a dollar-rounding step. In the two-child test, earned income of
54,254 exceeds the phaseout start of 53,629 by 625. Using the pinned 2026 projection, `625 × .204 = 127.50`
rounds to 128 and the 1,020 maximum gives 892. Binary multiplication paid 893. The positive federal EITC input
isolates this reduction. WA's property exemption and WY's refund apply the county caps before weighting.
Neither has Montana's tiered assessment step. [WA statute][wa-wftc] and [WY application][wy-income].

West credits that use adjusted wages, AGI or derived return lines carry the resolved traditional deferral and
Section 125 premium evidence. After-tax premiums and Roth payments do not reduce W-2 income. Tests distinguish
income-based eligibility exits from tenure and age exits and from the NM gross-wage rebates. In Albany County
the default 1,672 premium reduces 99,000 to 97,328, within the 98,313 full tier. The 1,000 bill pays 750
and cites `p4-fed-kff`. With an explicit zero premium, the reduced tier pays `750 × .65 = 487.50`.
[Regional evidence contract](p6c.md#regional-extension-contract) and [WY application][wy-income].

`round2-golden.json` adds six cases and 12 credit/net values (MT 3/6, WA 1/2, WY 2/4).
At the round-2 head the three files covered 188 cases and 405 values, with 198 tests in the focused suite.

## Round 3 review fixes

Codex `gpt-6.2-astra`, effort `high`. [Review of 86dd8e5][round3-review].

**Utah dependents.** TC-150 counts each child under six eligible for a federal §24 credit. Section 24(h)(4)
includes the credit for other dependents (ODC). A timely-ITIN child can qualify through ODC. For a four-year-old
at single AGI $49,000, tax is $2,181. The TC-40 taxpayer credit is
`round((16100 + 2167) × .06) − round((49000 − 18696) × .013) = 1096 − 394 = 702`. The $1,000 child credit
leaves $479 due. Both §24 flags false gives zero child credit. The at-home-parent statute uses claimed dependency,
age, relationship, care and compensation. A claimed ODC-only infant with parent wages $3,000 and $47,000 qualifies
for $100 at the $50,000 household limit. [Utah child statute][ut-section24], [TC-150][ut-tc150],
[IRC §24(h)(4)][section24], [at-home-parent statute][ut-w2].

**Existing golden correction.** Only one prior case changes this round (2026 UT, two credit/net values).
The original five-year-old ITIN dependent qualifies through §24(h)(4)(C). At $20,000 income there is no taper,
so the credit increases from $0 to $1,000 and the fixture's $5,000 starting liability falls to $4,000.
The case ID now describes the corrected result. Its inputs and tolerance are preserved.

**Whole-dollar form entries.** At $9,000 of modified gross income, New Mexico's line 18a is $335 for either
a $335 bill or a $334.51 bill. Line 18c rounds `335 × .70 = 234.50` to $235, below the $350 cap.
The four eligible counties' 2025 Census populations total 1,073,006 of 2,125,498 residents, giving a modeled
refund of $118.6340377643263. Montana Schedule 2EC enters $6,003.48 as $6,003 on line 24, then rounds
`6003 × .15 = 900.45` to $900. At $10,000 income the reduction is zero and the full amount is payable.
Utah TC-40 line 10 enters $20,008.49 as $20,008. Lines 14 and 17 round separately, giving
`round(20008 × .06) − round((28000 − 18696) × .013) = 1200 − 121 = 1079`. In the income-tax election,
Schedule A entries $8,000 and $3,001 leave $4,999 to remove from $25,008. Line 13 is $20,009 and line 18 is
$1,080. The regional percentage worksheets use decimal products at their whole-dollar lines.
[PIT-RC][nm-pit-rc], [PIT-1 rounding][nm-pit-1], [Census county totals][county-pop], [Schedule 2EC][mt-2ec],
[TC-40 lines 9–18][ut-lines].

**Housing eligibility and evidence.** NM's last gross-income band ends at $24,000. Gross wages of $25,000 with a
$2,000 traditional deferral yield no rebate despite $23,000 AGI. King County's third threshold is $84,000.
Albany uses the higher statewide income limits of $98,313 and $114,043. At each final dollar the bill can affect
the refund. One dollar above it the refund is zero even with a missing bill or, in Washington, missing home value.
The same county selection operates on all rows for a weighted statewide award. Wyoming requires the applicant's SSN.
An ITIN-only owner at $97,328 gets zero. A mixed-ID household with an otherwise eligible bill has an eligibility
gap because the contract does not identify which adult owns and applies for the refund. Two SSN spouses earning
$60,000 and $39,000 with a $1,000 bill get `min(750, 815.91) × .65 = 487.50`. An explicit $0 premium for
the payer and the nonpayer's automatic zero reduce neither wage. KFF is cited only for a positive default
Section 125 reduction. [NM instructions][nm-pit-rc], [WA thresholds][wa-thresholds], [WY application][wy-income],
[WY DOR FAQ][wy-faq], [WY income limits][wy-limits] and [county caps][wy-caps].

**Table lookups and EITC.** Hawaii N-311 gives a joint household $0 at $60,000. King County uses the third tier
at $80,000, worth $358.48179 on a $100,000 home and $1,000 bill as derived above. Removing either selected
table entry reports the missing slot. AZ and NM retain their terminal household-count columns. Washington uses
one child-count category across its award, ceiling and phaseout rows. [N-311][hi-food], [WA thresholds][wa-thresholds].

At $20,000 of wages and AGI, an SSN filer with one two-year-old ITIN child reaches the notional one-child
federal plateau of $4,427. Colorado and New Mexico each round 25% to $1,107. Oregon rounds 17% to $753.
Washington's one-child maximum projects to $675 (2025 $660 × 1.0260636392677709, nearest $5) with no phaseout.
Four children use the three-or-more column, projecting $1,330 to $1,365 at the same income. Both Washington
figures retain the collector's CPI estimate described above. Substituting federal AGI for NM county income
fails the new gross-wage case. Considering adult ITINs alone fails the new monetary case in each of the four states.
[IRS 2026 EITC table][irs-eitc], [CO DOR][co-eitc], [NM PIT-1][nm-pit-1], [Oregon legislation][or-eitc],
[Oregon ITIN guidance][or-itin], [Washington ETA][wa-eta] and [WFTC statute][wa-wftc].

**Oregon shared-base handoff.** The Oregon base on main adds the eligible nonitemizer gift to the standard
deduction. The credit has no separate code 363 amount. Under the base's carried-forward OR-17 procedure, the
smallest correction is to move its already-computed gift from the deduction to state subtractions and reduce
adjusted gross income by that amount in `src/us/engine/state/base/regions/w/agi.ts`. Taxable income then counts
the gift once. Verify the classification against the final 2026 OR-40 and add a stacked base/credit case.
At $29,750, a $1,000 eligible gift would put line 15 at $28,750. One child's worksheet gives
`1050 − 1050 × ((28750 − 27250) / 5000) = 735`. Without the subtraction it gives $525. Oregon's forms
library lists the 2025 resident form at this review. This finding remains with the state-base owner.
[OR-17 code 363][or-gift], [Kids worksheet errata][or-errata], [2026 credit figures][or-published-kids],
[Oregon forms library][or-forms].

`round3-golden.json` adds 19 cases and 40 credit/net values. The four files cover 207 cases and 445 values.

## Round 4 review fixes

**Published table categories.** Hawaii N-311 line 7 has eight income rows in the combined schedule.
Single filers reach zero at $40,000. For joint filers the last positive row pays $70 per person below $60,000.
At $60,000 two adults receive $0. Deleting all three terminal entries used to extend the $140 award.
Washington's WFTC has four columns, ending with three or more qualifying children. At $20,000 of earnings the
four-child case gets the full projected maximum. The published 2025 maximum of $1,330 times the collector's
CPI factor of 1.0260636392677709 gives $1,364.66, or $1,365 to the nearest $5. Truncating the ceiling,
maximum, width and rate arrays together previously selected the two-child $1,020 maximum. Both truncations
now identify the missing entry. [Hawaii N-311][hi-food], [Washington statute][wa-wftc], [Washington ETA][wa-eta].

The other count-indexed West tables are Arizona's family credit and New Mexico's comprehensive rebate.
Arizona's joint terminal category starts at four dependents with a $31,000 ceiling. The head-of-household terminal
category starts at five with a $26,575 ceiling. Each new seven-person case gets the $240 cap on seven times $40.
New Mexico Table 1 ends at six or more exemptions. Its seven-person first-band case still receives the projected
`floor(520 × 324.800 / 274.310) = 615`. A missing exemption column or income row within the covered range reports
a gap. The projection manifest records the independently sourced dimensions used for all four programs.
[Arizona statute](https://www.azleg.gov/ars/43/01073.htm), [PIT-RC Table 1][nm-pit-rc].

**Zero housing amounts.** Each Washington county caps exempt tax at the bill, and each levy applies to assessed
value. Either a $0 bill or a $0 home value therefore fixes the benefit at $0. Montana PTAP likewise needs a
taxable assessment and tax paid to give relief. For both states, the fixtures omit the other housing input and
still expect zero. Montana Schedule 2EC line 24 also gives zero rent-equivalent tax on $0 rent for any month count.
[Washington exemption statute](https://app.leg.wa.gov/RCW/default.aspx?cite=84.36.381),
[Montana PTAP rule][mt-etr], [Montana Schedule 2EC][mt-2ec].

**County income cutoffs.** King threshold 3 is $84,000. After a $10.02 Section 125 premium and $20.02 deferral,
gross wages of $84,030.53 give $84,000.49, reported as $84,000. The upper-tier levy on a $100,000 home is
$358.48179 as derived above, so the fixture's $100 bill caps relief at $100. One more cent gives $84,000.50,
reported as $84,001, and zero relief. The joint test reaches the same half dollar by adding two $42,000.25 wages.
A separately supplied $84,000 federal AGI still controls the Washington worksheet.
Albany's applicable statewide ceiling is $114,043. With the same deductions, $114,073.53 gross gives $114,043.49.
The reduced-tier refund is `min(1000 × .75, 815.91) × .65 = 487.50`. One more cent gives $114,043.50, reported as
$114,044, and a zero refund. Accepted payroll components are converted to cents before summing across workers.
[WA income worksheet][wa-income], [WA thresholds][wa-thresholds], [WY application][wy-income],
[WY income limits][wy-limits], [WY county caps][wy-caps].

**Utah reporting convention.** The Schedule A fixture supplies cents before federal line entry. It elects the
IRS whole-dollar convention for the federal return and schedules. Amounts on the same line are added before rounding.
Schedule A lines 5e and 5b report $8,000 and $3,001. TC-40 line 12 takes their $4,999 difference. With the $25,008
deduction, line 14 is `round(20009 × .06) = 1201`. Line 17 is `round((28000 − 18696) × .013) = 121`, leaving
$1,080 and $166 net. A federal return retaining cents instead carries $8,000.49 less $3,000.51 to TC-40 line 12.
That $4,999.98 rounds to $5,000 in Utah. Line 14 becomes $1,200, the credit $1,079 and net tax $167.
[TC-40 lines 10–18][ut-lines], [IRS whole-dollar reporting](https://www.irs.gov/instructions/i1040gi#en_US_2025_publink24811vd0e4579).

**Golden delta.** All prior expectations are preserved. The 11 additions in `round4-golden.json` cover Arizona
(2 cases), Hawaii (1), Montana (2), Washington (4) and Wyoming (2), with one award and one net per case.
The regional total is 218 cases and 467 credit/net values for 2026.

## Oregon Kids Credit rounding (#516)

The corrected 2025 OR-40 instructions (revised January 29, 2026) round the phaseout ratio to two decimal
places on worksheet line 7. Line 9 multiplies that ratio by the full award. Line 10 subtracts the product
and carries the result to OR-40 line 38. The instruction to round half dollars up appears under the OR-40
line instructions on p. 14. Together these steps round the final credit and retain cents in the reduction.
The latest full-year instructions in the DOR catalog were for 2025 on December 3, 2026. The 2026 calculations
use that procedure with DOR's published $1,050 per child and $27,250–$32,250 phaseout band.
[Worksheet, p. 23, lines 7–10][or516-worksheet] · [OR-40 rounding, p. 14][or516-rounding] ·
[2026 figures, §1.412][or-published-kids] · [DOR forms catalog][or-forms]

**Existing goldens.** Three 2026 Oregon cases use a half-dollar reduction. Each has one eligible child.

- `OR-kids-27275` has $25 of excess income. Line 7 rounds $25 / $5,000 to 0.01. Line 9 gives $10.50,
  so the $1,039.50 award rounds to $1,040 (previously $1,039). Net tax is $5,000 − $1,040 = $3,960.
- `OR-review-decimal-ratio-tie` has $725 of excess. Line 7 rounds 0.145 to 0.15. Subtracting $157.50
  from $1,050 gives $892.50. The award rises from $892 to $893 and net tax falls from $4,108 to $4,107.
- `OR-kids-code-363-election` applies the same calculation to the standard election in #516. Of $28,975 in wages,
  $1,000 is subtracted on the return, leaving $27,975 on OR-40 line 15. Taxable income is $25,065. Worksheet
  line 1 takes line 15, and lines 2 and 3 have zero addbacks for this household. The $725 excess divided by $5,000
  rounds to 0.15. The credit is $1,050 − (0.15 × $1,050) = $892.50, rounded to $893 (previously $892).
  [Base calculations for both elections](p6a-w.md#oregon-deduction-election-with-code-363-506)

**New goldens.** The itemized comparison uses the alternative return's $28,975 on line 15 and $25,620 taxable.
The $1,725 excess gives 0.345 → 0.35 on line 7. Line 9 gives $367.50, and $1,050 − $367.50 rounds to **$683**.
At the credit stage, zero tax before credits yields a $683 refund. Choosing standard therefore adds **$210**.

The joint case uses $15,000 + $12,600 of wages and a newborn with an ITIN who lived with the parents for the
one month the child was alive during the tax year. The qualifying-child flag attests to residency. Oregon
accepts eligible SSN and ITIN dependents. The $350 excess gives 0.07, so $1,050 − $73.50 rounds to **$977**.
The credit applies once on the joint return. With $100 combined liability the net is −$877. At the $32,250
cutoff the award is definitively zero. Removing the required phaseout width for a child inside the band instead
reports missing coverage. [DOR family credits][or-itin] · [Birth-year residency, Pub. 501][or516-residency] ·
[Refundability and 2026 limits][or-published-kids]

**Mutation sweep.** On the eight focused Oregon goldens, rounding line 9 first failed four, including $682
itemized and $892 at the standard election's income. Omitting line 7 rounding failed three. Computing the
final share as a binary floating-point complement paid $976 in the joint case. The exact result is $976.50.
The engine uses the integer percentage remaining and rounds its share of the full credit once.

**Three-child phaseout.** In `OR-kids-three-child-phaseout`, OR-40 line 15 is $30,000 and worksheet lines 2
and 3 are zero. Line 7 gives ($30,000 − $27,250) / $5,000 = 0.55. Line 8 totals 3 × $1,050 = $3,150.
Line 9 gives $3,150 × 0.55 = $1,732.50. Line 10 gives $3,150 − $1,732.50 = $1,417.50, which rounds to
**$1,418** on OR-40 line 38. Net tax is $5,000 − $1,418 = $3,582. Rounding each child's $472.50 award
separately paid 3 × $473 = $1,419. Subtracting the binary floating-point product put the combined award just
below $1,417.50 and paid $1,417. Both mutations failed this golden.
[Worksheet, p. 23, lines 7–10][or516-worksheet] · [OR-40 rounding, p. 14][or516-rounding]

[or516-worksheet]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=23
[or516-rounding]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=14
[or516-residency]: https://www.irs.gov/publications/p501#en_US_2025_publink1000220900

[round3-review]: https://github.com/yuorme/tax-visualizer/pull/484#issuecomment-7368716868
[ut-section24]: https://le.utah.gov/xcode/Title59/Chapter10/C59-10-S1047_2026050620260506.pdf
[ut-tc150]: https://files.tax.utah.gov/tax/forms/drafts/tc-150.pdf
[section24]: https://uscode.house.gov/us/usc/119-120/t26/s24/#usc24_h_4
[nm-pit-rc]: https://realfile.tax.newmexico.gov/2025pit-rc-ins.pdf#page=7
[nm-pit-1]: https://realfile.tax.newmexico.gov/2025pit-1-ins.pdf#page=21
[county-pop]: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/co-est2025-alldata.csv
[mt-2ec]:
  https://revenue.mt.gov/files/Forms/Montana-Individual-Income-Tax-Return-Form-2/Form_2_2025_Schedule_2EC.pdf
[ut-lines]: https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf#page=11
[wa-thresholds]: https://dor.wa.gov/sites/default/files/2023-08/Income_ThreshTY24-26.pdf
[wy-faq]: https://revenue.wyo.gov/admin-faqs
[wy-limits]: https://docs.google.com/spreadsheets/d/1FCL_b_L-b1GpCWam-MYbv9UivzfH_SG6/export?format=csv
[wy-caps]: https://docs.google.com/spreadsheets/d/1KAC6v387jYnAzeAqCEH70zxL8vpo0DUw/export?format=csv
[hi-food]: https://files.hawaii.gov/tax/forms/current/n311_i.pdf
[irs-eitc]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf#page=15
[co-eitc]: https://tax.colorado.gov/income-tax-topics-earned-income-tax-credit
[or-eitc]: https://www.oregon.gov/dor/Pages/2026-summary-of-legislation.aspx
[or-itin]: https://www.oregon.gov/dor/programs/individuals/Pages/credits.aspx
[wa-eta]: https://dor.wa.gov/sites/default/files/2026-07/ETA3240.2026.pdf
[or-gift]: https://www.oregon.gov/dor/forms/FormsPubs/publication-or-17_101-431_2021.pdf#page=70
[or-errata]:
  https://www.oregon.gov/dor/programs/individuals/Documents/Errata%20for%20Full-Year%20Printed%20Booklet%2001-29-2026%20accessible.pdf
[or-forms]: https://www.oregon.gov/dor/forms/pages/default.aspx

[round2-review]: https://github.com/yuorme/tax-visualizer/pull/484#issuecomment-7367763566
[mt-county]: https://www.yellowstonecountymt.gov/treasurer/PropertySearch/csaprop.asp?propid=275361
[wa-wftc]: https://app.leg.wa.gov/rcw/default.aspx?cite=82.08.0206

[or-published-kids]:
  https://www.oregon.gov/dor/programs/gov-research/Documents/2027-29%20Tax%20Expenditure%20Report.pdf#page=154
[mt-2ec-income]:
  https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2025_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf#page=45
[wa-income]: https://dor.wa.gov/sites/default/files/2022-02/63-0036.pdf
[wy-income]: https://drive.google.com/uc?export=download&id=1IxtADyKNUYWOPmFh7rh_dtQBkeMScgYm
[mt-etr]: https://revenuefiles.mt.gov/files/Posts/rules-hearings/MAR%20Notice%20No.%202025-430.2.pdf#page=3
[mt-tiers]: https://revenue.mt.gov/property/property-tax-changes/homesteads-and-long-term-rentals
[ut-dependents]: https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf#page=10
[irs-odc]: https://www.irs.gov/instructions/i1040s8
[ut-w2]: https://le.utah.gov/xcode/Title59/Chapter10/C59-10-S1005_2026050620260506.pdf
[hi-renter-presence]: https://files.hawaii.gov/tax/forms/current/schx_i.pdf
