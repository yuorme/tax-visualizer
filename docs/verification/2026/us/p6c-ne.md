# P6c Northeast state credits — issue #465

Coder: Codex `gpt-6.1-sol`, effort `xhigh`; Normal dispatch. Tax year **2026 only**.

This extension registers CT, MA, ME, NH, NJ, PA, RI and VT. NY remains in the pilot. Changes stay in
`src/us/engine/state/credits/regions/ne/`, `tests/us/p6c-ne/` and this note. No production data, shared
credit formula, contract, UI or existing golden is changed. Refunds can produce negative state income tax.
The coverage declarations include the explicit conditional gaps below; they do not promise every owner award.

## Inventory, eligibility and ordering

Each collected program ID is either implemented below or explicitly excluded in the second table.
The four CT personal entries share one formula and retain their collected filing-status suffixes.
Formula order is independent of the order of YAML entries. Filing-unit awards go to the first adult's
state unit once; CT personal/property credits, MA low-income credits, NJ property credits and PA forgiveness
operate on each applicable state return. PA forgiveness uses combined married eligibility income even on
separate state returns. Nonrefundable offsets are capped by the production credit pipeline.

| State | Implemented program IDs and statutory sequence |
| --- | --- |
| CT | `ct-personal-tax-credit` (four `ct-personal-credit-*` entries), `ct-property-tax-credit`, `ct-earned-income` |
| MA | `ma-low-income`, `ma-earned-income`, `ma-child-family` |
| ME | `me-earned-income`, `me-dependent-credit`, `me-sales-fairness` (three status entries), `me-property-fairness` |
| NH | `nh-low-moderate-property-relief`: known zero or explicit missing-town-facts result |
| NJ | `nj-earned-income`, `nj-child-credit`, `nj-property-tax-election`, `nj-anchor-prior-year-proxy` |
| PA | `pa-tax-forgiveness`, `pa-working-pennsylvanians` |
| RI | `ri-earned-income` |
| VT | `vt-general-charitable-credit`, `vt-earned-income`, `vt-child-credit`, owner/renter alternatives below |

MA, PA and RI reuse `federalEitcCredit`. ME/NJ/VT reuse P5's federal EITC lookup for their statutory
extensions rather than inventing federal amounts. ME expands adult ITIN and childless age eligibility;
NJ expands childless age eligibility without granting ITIN eligibility; VT permits adult and child ITINs.
ME retains children's supplied SSN facts. Childless eligibility can come from either joint adult.
CT adds its child supplement once only when eligible for federal EITC. State rules do not treat a zero
federal award as entitlement to CT's supplement. Shared percentage credits retain the shared precision policy.

| State | Excluded collected IDs; reason |
| --- | --- |
| CT | `ct-dependent-care-inventory`, `ct-stillbirth-credit`, `ct-prior-minimum-tax-credit`, `ct-family-child-care-home-owner`: no care expenses, qualifying stillbirth, prior AMT carryover or licensed business |
| CT | `ct-senior-disabled-homeowner`, `ct-senior-disabled-renter`: senior/disability/survivor relief outside ordinary working-adult scope |
| MA | `ma-dependent-care-replaced`: repealed predecessor; `ma-child-family-adult-extension`: senior/disability extension excluded at launch |
| MA | `ma-conservation-land-donation`, `ma-community-investment`, `ma-residential-improvement-credits`: no certified special donation, allocation or improvement facts |
| MA | `ma-senior-circuit-breaker`: senior relief outside working-adult scope |
| ME | `me-child-dependent-care`, `me-adult-dependent-care`: no care expenses; `me-student-loan-repayment`: no loan/degree inputs |
| ME | `me-fairness-age-disability-extension`: senior/disabled-veteran extension excluded at launch |
| NH | `nh-dependent-care-inventory`: no credit; `nh-veterans-property-relief`: municipal veteran/disability facts absent |
| NJ | `nj-child-dependent-care`, `nj-wounded-warrior-caregiver`, `nj-senior-property-programs`: no care or narrow-population facts |
| PA | `pa-child-dependent-care`: no care expenses; `pa-property-tax-rent-rebate`: age/disability/widow eligibility outside ordinary scope |
| RI | `ri-child-dependent-care`, `ri-elderly-disabled-property`, `ri-residential-lead-credit`: no care, age/disability or certified improvement facts |
| VT | `vt-dependent-care`, `vt-elderly-disabled`, `vt-veteran`, `vt-education-savings`, `vt-farm-income-averaging`: no care, special status, plan contributions or farm income |

These entries retain the collector's disabled flags and parameters. Tests reconcile the entire inventory;
none becomes an unrecognized active program. This follows the decisions in
[#425](https://github.com/yuorme/tax-visualizer/issues/425), including its corrected collection-only scope.

## Pinned inputs and integration requirements

The eight credit/housing subtrees come from collector PR #444, commit
`b1733b40d325f2fa014f07a9046c434ed817e248`, paths `data/us/2026/northeast/{CT,MA,ME,NH,NJ,PA,RI,VT}.yaml`.
Only those collections are copied; unrelated required loader fields are explicitly missing scaffolding.
`inputs/imports.json` records each source path, full commit, original SHA-256 and semantic selection hash.
Source records come from that commit's `tests/us/p4-ne/sources.json`. The national fixture is the existing
P6c projection of `data/us/2026/federal.yaml` at `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`, selecting
only retirement deferrals, Section 125, EITC/table layout and the wage-default inputs used here.
Its semantic selection hash is also verified. All fixtures use production `loadYear`, including source references.
No upstream git refs are required to run the committed tests.

The projection makes these **declared supplements**, preserving every original selected field/value:

- Refundability: false for `ma-low-income`; true for NH relief, NJ election/ANCHOR and both VT housing programs.
  The official program descriptions/forms establish refundable payments or liability-only relief.
- ME sales dependent-column minima: single `[0]`, head `[0,2,3]`, joint `[0,1,2]`, exposing the table headings
  already collected as text. ME property's higher head-of-household base starts at two dependents.
- NJ election filing thresholds: single/separate 10,000; joint/head 20,000, from NJ-1040 line 29 and
  [property-credit eligibility](https://www.nj.gov/treasury/taxation/njit35.shtml).
- MA/VT ordinary resident-child tests use seven calendar months to express more than half a year;
  this derived approximation is marked estimated with its calculation. VT renter minimum is six months.
  The sources and limitations of these month tests are below.

Collectors must carry these numeric/boolean fields before production integration; formulas do not embed
amounts or ages and will report missing parameters instead of guessing. The manifest names every supplement;
the hash test removes only those fields before verifying the copied selections. No shared-rule change is needed.

**NJ #477 plug-in:** import `newJerseyPropertyCredit(input, program)` from the NE module for Worksheet H's
eligible credit amount. It returns the ordinary 50 (25 on a same-home separate return), or zero for insufficient
gross income/no qualifying tax paid. Compare the candidate tax savings after P6a/P6b, then set the selected
base's `returnLines.propertyTaxCreditElected` to `1` for credit or `0` for deduction. Apply the deduction only
in its candidate's base. The registry refuses an eligible return without that explicit decision; it never
automatically grants both. NJ child-credit bands read the candidate's resulting **taxable income**, so #477
must rerun credits for each candidate. That can change the optimal election too.

## Ordinary-household assumptions and genuine limits

Adults are not claimed dependents, blind or disabled. There are no other household members, prior disallowances,
credit carryovers, nonwage receipts, foreign income or business-use portions of the home. Federal qualification
flags supply unrepresented support, student/disability and relationship tests; `childTaxCreditQualifyingChild`
or `otherDependentCreditEligible` establishes a claimed dependent. PA excludes sibling/unrelated dependents
from its child allowance but includes federally claimed adult children, foster children and descendants.

MA households maintain the home and meet the cost/support conditions. MA/VT child tests honor supplied age
and residence months. Ordinary children must live there more than half the year. Birth/death, temporary absence,
noncustodial release and special custody exceptions cannot be identified and are outside this month-count
approximation. MA's official [TIR 24-4](https://www.mass.gov/technical-information-release/tir-24-4-provisions-in-the-2023-tax-relief-legislation)
allows the noncustodial release exception; no release is assumed. VT's
[child-credit law](https://legislature.vermont.gov/statutes/section/32/151/05830f) uses IRC 152(c) and permits
ITINs, so the SSN flag does not bar that state child award. NJ's deduction-based claimed-child test is broader
than federal CTC eligibility and therefore also accepts a qualifying other-dependent flag for an eligible child.

Homes are ordinary taxable principal residences, fully owned/occupied all year; renters occupy one qualifying
dwelling, without unrelated roommates. Common housing inputs supply paid qualifying tax/rent. A positive
user-entered ME rent is already net of utilities/furnishings; the Default ACS gross-rent proxy has unknown
included utilities, so the form's 15% reduction applies before its 15% tax equivalent. Subsidized ME rent
is ineligible; unknown subsidy status is a gap where the credit could be positive. VT uses supplied subsidy
status: subsidized claimants use paid rent and county income eligibility, without a second monthly proration.
Unknown subsidy is a genuine gap where an award remains possible.

NH relief requires the town education-tax rate and equalization ratio. VT owner relief requires education and
municipal bill components, housesite appraisal and town spending adjustment. Neither can be derived from a
common aggregate bill or home value. Both return an explicit gap for potentially eligible gross bills;
renters, zero-tax/over-income owners or bills already net of the same relief can establish zero.
Their collected `default-award: 0` is not used to disguise missing eligibility/calculation facts.

NJ ANCHOR deliberately uses the collector's estimated prior-year proxy: current NJ gross income, tenure and
tax stand in for the prior-year facts. No actual prior-year history is claimed. Its owner benefit is capped
by qualifying tax. NH, VT and NJ ANCHOR assume `propertyReliefAlreadyIncluded` means the bill already nets
that specific property-bill relief; they add no duplicate award. CT and ME income-tax credits and NJ's
return credit remain separate from bill relief and are not suppressed by that flag. ANCHOR renters assume
ordinary taxable unsubsidized housing; subsidies whose property-tax status is unknown produce a gap.

## Independent sources, calculations and golden mapping

Official sources were checked 2026-12-02, including the collector's retained publisher extracts. Unpublished
2026 form structures and indexed projections retain their copied `estimated` evidence. No engine snapshot
or golden capture supplies an expected value. Synthetic upstream tax/EITC lines isolate these credit rules;
they are not claims that the chosen schedule tax is an actual full return at those wages.

- CT [CT-1040 instructions](https://portal.ct.gov/-/media/drs/forms/2025/income/2025-ct-1040-instructions_1225.pdf),
  personal Table B and Schedule 3: the `ct-personal-*` groups check all three launch statuses, first/tail/zero
  rates and state-AGI selection. Income 18,800.49 rounds to 18,800, giving `1000×.75=750`;
  18,800.50 rounds to 18,801, giving 700. Personal relief cannot offset a surcharge. At regular tax 1,000,
  recapture 100 and surcharge 200, personal credit is `1100×.75=825`. Property tax 2,000 gives 300 at
  income 49,500, then `300×.85=255` at 49,501; paid tax 100 gives 85. The combined-order case uses
  regular tax 100 plus AMT 100: personal `100×.60=60`, property applied 140, EITC 650, net -650.
  [CT EITC](https://portal.ct.gov/drs/ct---eitc/ct-eitc-information/ct-earned-income-tax-credit) gives
  `1000×40%+250=650` for either one or two children; no federal eligibility means zero supplement.
- MA [NTS/LIC guidance](https://www.mass.gov/info-details/no-tax-status-and-limited-income-credit) and
  TIR 24-4 above: `ma-*` checks NTS, the LIC range/ceiling and dependent additions. Single AGI 9,000 with
  regular tax 400 gives `400-(9000-8000)×.10=300`. Joint two-dependent NTS is 18,400; AGI 20,400/tax 300
  gives 100. Child ages 3, 8 and 12 give `3×440=1320`; age 13 gives zero. Seven/six residence months,
  qualification flags, separate returns and the shared `1000×40%=400` EITC are checked.
- ME [EIC worksheet](https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/25_earned_income_cred_fillable.pdf),
  [dependent law](https://legislature.maine.gov/statutes/36/title36sec5219-SS.html) and
  [PTFC/STFC form](https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/25_1040me_sch_ptfc_fillable.pdf):
  `me-eitc-*` checks 25%/50% routes, age 17/18, spouse eligibility and adult ITIN. The shared 2026 federal
  maxima in [Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) give childless
  `664×.50=332`, NJ `round(664×.40)=266`, ME one-child `round(4427×.25)=1107` and VT
  `round(4427×.38)=1682` on their plateau cases. ME ages 5/6 give `630+315=945`. State AGI 102,351
  reduces one young child's 630 by 20 once; 102,850 still leaves 610, 102,851 leaves 590. The sales
  groups check all dependent columns, income steps and rounded lookup boundaries using the collected
  indexed 2026 tables. Property owner income 20,000/tax 2,000 gives `2000-800=1200`; tax 5,000/income
  10,000 hits 1,500. Rent 12,000 gives `1800-800=1000`; Default utilities give `1530-800=730`.
- NJ [2026 child-credit law](https://pub.njleg.state.nj.us/Bills/2026/PL26/26_.HTM), NJ-1040 Worksheet H,
  [EITC guidance](https://www.nj.gov/treasury/media/njeitc/index.shtml) and
  [ANCHOR calculation](https://www.nj.gov/treasury/taxation/anchor/calculated.shtml): `nj-child-band-*`
  checks both sides of every band. Taxable income 30,000 gives 1,250 per eligible child; federal AGI
  100,000 does not change that if NJ taxable income is 30,000. Age six gives zero. ANCHOR income 150,000
  gives 1,500, 150,001 gives 1,000, and 250,001 gives zero; owner tax 700 caps the benefit at 700.
  Tenant income 150,000 gives 450. Property-credit cases check zero rent, filing thresholds and election.
- PA [Schedule SP tables and published family examples](https://www.pa.gov/agencies/revenue/resources/tax-types-and-information/personal-income-tax/tax-forgiveness):
  `pa-forgiveness-*` checks 6,500 full relief through the last partial 8,750 and zero 8,751. The published
  married/two-child income 34,250 and single-parent/two-child 27,750 examples give 10% forgiveness,
  not full forgiveness. With supplied tax 1,000 each gives 100. Section 125 reductions are added to
  eligibility income; traditional 401(k) is restored once. Split-return tests use combined 13,001 and
  award 90% on both spouses' respective tax. PA/RI percentage cases give 100/160 for federal EITC 1,000.
- VT [EITC statute](https://legislature.vermont.gov/statutes/section/32/151/05828b), child law above and
  [charitable credit statute](https://legislature.vermont.gov/statutes/section/32/151/05830c):
  `vt-child-*` checks ages six/seven, per-child reduction, ITIN and residence. At AGI 125,001 two eligible
  children receive `2×(1000-20)=1960`; 126,001 reduces each by 40. Gifts 1,000 give 50; 25,000 hit the
  1,000 cap. Liability 10 limits the applied credit to 10. The full order case gives charity 100, EITC 380,
  child 1,000 and net -1,380 on tax 100, with no duplicate owner/renter award.
- VT [county awards](https://tax.vermont.gov/individuals/renter-credit/calculator-and-credit-amounts),
  [county limits](https://tax.vermont.gov/individuals/renter-credit/income-eligibility-limits) and
  [2026 legislation](https://tax.vermont.gov/tax-law-and-guidance/tax-legislation/2026) establish the
  copied 12.5% enhancement for 2026-income claims filed in 2027. Apply each county's own phase-out first,
  then weight by its residents/644,663. A separate rational-arithmetic calculation gives one-person
  income 30,000 award 1,361.094211461498 and income 50,000 award 177.22728177274482; two-person
  income 60,000 gives 159.5485813313476. Full one-person award is 1,739.3076809123527; six months
  gives 869.6538404561763 and five months is ineligible. Eight-person full award is 2,837.091393099961.
  At income 59,090 the ordinary single FMR award is zero. A subsidized renter paying 6,000 receives
  `6000×.125=750` only in eligible Chittenden County, including equality at its ceiling; weighting by
  `169115/644663` gives 196.74814593050942. No second six-month proration applies to paid annual rent.
  These last rules follow [32 VSA 6066(b)](https://legislature.vermont.gov/statutes/section/32/154/06066).

## Validation and baseline impact

The new golden file has **199 cases / 404 numeric expectations** (credit amounts plus signed nets):
CT 40/82, MA 18/36, ME 44/88, NH 3/6, NJ 38/76, PA 15/30, RI 1/2 and VT 40/84.
CT and VT order cases combine only the independently enumerated awards above. No existing golden input,
expected value, tolerance or assertion changes. Every new implemented program has a golden path; explicit
gaps, input provenance, disabled inventory, refundability and separate-state-return behavior have targeted tests.
Four separate-filer zero cases explicitly assert absence of the credit entry, as their collected filing-status
lists exclude separate returns. Their zero amounts and signed-net expectations remain asserted; no phantom
zero-valued return line is required. The initial authoring check caught that distinction before publication.

The 215 targeted tests pass. Five temporary mutations were caught: unrounded CT band lookup, NJ federal
instead of taxable income, omitted PA premium addback, ignored VT child ITINs and excluded subsidized renters
at a county income ceiling. Every scratch edit was restored. Fixture hashes pass after the final supplements.
The first full check passed lint/docs, typechecking, tests, build and browser inventory; macOS denied
Chromium's sandboxed process launch. The final full check uses the repository's browser process permission.
The direct comparison against original git objects also passes for all eight regional selections, four
national programs and 74 publisher source records. The original collector's selected values are unchanged.

**Final `npm run check` passed**: lint/docs, typecheck, all **14,550 tests**, build, inventory and browser smoke.
Browser coverage: **40 pages, 323 states, 28 contrast scans and four full accessibility scans**, including
375/430 px, desktop, light and dark; smoke completed in 459.3 seconds. The last test-only status assertions
also pass the final standalone lint, typecheck and 215-test regional run. No browser expectation or timeout
was changed. The final validation-note edit was followed by lint/docs and whitespace checks before commit.
