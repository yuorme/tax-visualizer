# P6c-sc: South Central state credits

Issue: [#464](https://github.com/yuorme/tax-visualizer/issues/464), parent
[#425](https://github.com/yuorme/tax-visualizer/issues/425). Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal.
Assigned independent reviewer: Codex `gpt-6.2-astra`, effort `high`; review belongs to the orchestrator.

Coverage is **2026 only**: AL, AR, KY, LA, MS, OK and TN. TX remains in the P6c pilot. This adds regional
definitions through the existing registry, with no shared implementation, production data, UI, contract or
Canadian-result changes. `docs/SCOPE.md` is outside this dispatch; its existing P6c scope remains applicable.

## Inputs and integration

The seven credit projections come from collector PR
[#443](https://github.com/yuorme/tax-visualizer/pull/443), commit
`89bcccffca9837c80d18a55f3b03a8ae8230ddb5`, paths `data/us/2026/south-central/<CODE>.yaml`.
Only `incomeTax.credits` and `housingCredits` are copied, including the disabled inventories exercised by the
scope-gate tests. Other jurisdiction fields are missing scaffolding. Original file hashes and semantic hashes
of the selected subtrees are in `tests/us/p6c-sc/inputs/imports.json`. Tests remove only declared supplements
before checking those hashes. Every original collected value remains unchanged.

The source index is `tests/us/p4-sc/sources.yaml` at the same commit. The national projection selects only the
retirement-deferral and section-125 wage programs from `data/us/2026/federal.yaml` at pilot commit
`d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`. Unused national collections/defaults are missing scaffolding;
tests explicitly enter premiums and retirement contributions. Production `loadYear` validates the assembled
fixtures and their 51 source references. The production wage-base calculator supplies all worker inputs.
P6a/P6b/federal credit lines in these tests are explicit stage inputs, isolating the credit calculations.

Seven numeric supplements expose published facts absent from the collected numeric shape:

- AR `joint-multiplier = 2 multiplier`, from the AR1000TC additional-credit worksheet, joint filing status 2.
- KY and OK each add `qualifying-child-age-under = 19 years`, `qualifying-student-age-under = 24 years`, and
  `qualifying-child-residence-over = 6 months`. Sources are Kentucky DOR's qualifying-dependent definition
  and IRS Publication 596 (2020), Rule 8. These do not change the original collected fields.

**Collector integration requirement:** carry these seven numeric fields into the corresponding active program
entries before production integration. An eligible household with missing required parameters reports a gap.
The shared calculator and contracts need no change. Louisiana's `federal-percent` spelling is adapted locally
to the shared `federalEitc` function; the central `verified-zero` implementation serves AL and MS unchanged.

## Rules, sources and independent calculations

Official publications were checked on 2026-12-02. Earlier forms and the Oklahoma developer edition retain the
collector's estimate/draft evidence. No final 2026 AR annual credit worksheet is claimed.

### Arkansas

The [2026 estimated-tax worksheet](https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf)
publishes personal credits of $29 per adult/dependent and $58 for head-of-household or a joint return's adults.
The [resident instructions](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf)
explain personal credits at lines 7/34, additional credits at line 36, the nonrefundability cap at line 38,
whole-dollar entries, and the additional-credit worksheet on printed page 21. The carried additional credit
is $60 through taxable income $26,500, dropping $5 in each next $100 band, to $5 through $27,600; above that,
zero. A joint return doubles its worksheet amount; separate-on-combined returns calculate each spouse's column.

Independent examples: one adult with taxable income $26,000 and tax $500 gets $29 + $60, owing $411.
With tax $50, the personal offset uses $29 first and the additional offset uses the remaining $21; the
additional entitlement stays $60. A joint couple with two claimed children gets $58 + 2×$29 = $116 personal
and $120 additional, owing $264 from $500. Income $26,500.49 rounds to $26,500 before lookup and gets $60;
$26,500.50 rounds to $26,501 and gets $55. Every subsequent band, including the terminal band, has a golden.

Separate columns with two children assigned to the primary taxpayer, $26,500/$26,600 taxable incomes and
$500 tax each get personal credits $87/$29 and additional credits $60/$55, owing $353/$416, total $769.
Assigning dependent credits to the primary adult is the ordinary allocation assumption; P6c has no dependent
allocation election. A dependent counts when the household's CTC or other-dependent flag establishes a claimed
federal dependent. An EITC-only child does not establish a claimed dependent exemption.

### Kentucky

[KY-1345 for 2026, printed pages 6–7](https://revenue.ky.gov/Software-Developer/Documents/TY2026%20E-File%20HandBook%20Publication%201345%20v1.0.pdf)
publishes thresholds $15,960/$21,640/$27,320/$33,000 for family sizes one/two/three/four, capped at four.
[KRS 141.066](https://apps.legislature.ky.gov/law/Statutes/statute.aspx?id=49188) supplies percentages
100/90/80/70/60/50/40/30/20/10 through threshold multiples
1/1.04/1.08/1.12/1.16/1.20/1.24/1.27/1.30/1.33, then zero.
The [DOR definition](https://revenue.ky.gov/Individual/Individual-Income-Tax/Pages/Do-I-Need-to-File-a-Return.aspx)
requires section-152(c) children, residence over half the year, the age/student/disability test and the greater
of federal and Kentucky modified AGI. The [Form 740](https://revenue.ky.gov/Forms/740%20%282025%29.pdf)
applies the family percentage at line 21 after earlier certified/personal credits, before tuition/care credits.
Those other credits are disabled in this launch inventory, leaving the supplied schedule liability as its base.

Golden examples apply the independently listed percentages to $500 tax. A single taxpayer gets $500 at $15,960,
$450 at $15,961 and through the rounded 104% ceiling $16,598, then $400 at $16,599. The last 10% band ends
at $21,227, then zero at $21,228. Whole-dollar income rounding precedes lookup. Every band is covered on both
sides. A couple with $22,000 combined income is in the 90% band: separately computed taxes $200/$100 get
$180/$90 credits, total tax $30. Both units use the same combined family and income, with their own liability.

Kentucky's resident child can count even when federal claim flags are false or SSNs are ineligible, including a
custodial child released to the noncustodial parent. Age, relationship, residence months, student status,
disability and age relative to the adults are checked directly. Golden pairs cover residence six/seven months,
ages 18/19 and students 23/24, disabled adult children and unrelated dependents. Missing support, joint-return
and tie-breaker facts assume ordinary dependent children. A standalone separate filer has no represented spouse
and is assumed to have lived apart all year; a joint household's state split retains both adults and combined income.

### Louisiana

The [IRS state EITC inventory](https://www.irs.gov/credits-deductions/individuals/earned-income-tax-credit/states-and-local-governments-with-earned-income-tax-credit)
lists Louisiana's 2026 refundable match at 5%. The existing federal result determines eligibility. The shared
percentage function computes entitlement, and the local adapter rounds the return entry. Federal EITC $1,000
produces $50, so tax $20 becomes a $30 refund; $6,500 produces $325 and net tax −$305. A $1,010 federal credit
produces a rounded $51 state entry. Filing-unit scope allocates the refund once to the primary adult's state unit.

### Oklahoma

The [2026 developer resident packet](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-Pkt-26.pdf)
provides whole-dollar rounding on printed page 3, child credit instructions on pages 10/23, refundable EITC on
pages 13/23, and nonrefundable-before-refundable return order. The child branch is 5% of federal CTC **plus**
ACTC, subject to federal AGI no greater than $100,000 and available liability. Care expenses are assumed zero,
so the greater-of-care-or-child comparison selects this branch. State credits are prorated by state/federal AGI,
capped at 100%; ordinary full-year wages normally produce 100%.

Federal CTC/ACTC $1,200/$800 yield $100. A $2,200 credit against tax $50 has $110 entitlement and $50 applied.
Federal AGI $100,000.49 rounds to the eligible limit; $100,000.50 rounds above it. A $110 award at 75% state
share rounds to $83. These examples distinguish the combined federal credit from either federal line alone.

The EITC uses the frozen federal parameters in
[Revenue Procedure 2019-44, section 3.06](https://www.irs.gov/pub/irs-drop/rp-19-44.pdf), with eligibility from
[Publication 596 (2020)](https://www.irs.gov/pub/irs-prior/p596--2020.pdf), Rules 2, 3, 8 and 11. It does not
match the current federal EITC. Adults need eligible SSNs; children need the EITC flag, eligible SSN and the
supplied age/relationship/residence tests. A child failing those tests falls back to the childless rules, whose
age range is 25–64 for at least one spouse. Separate filing is excluded. Unrepresented citizenship, full-year
US residence, disallowance, investment-income and foreign-income facts use the ordinary wage-household assumption.

Frozen federal maxima $538/$3,584/$5,920/$6,660 yield rounded state amounts $27/$179/$296/$333.
At $5,000 earned income with one child, $5,000×34% = $1,700, then 5% = $85. At $30,000 AGI and $15,000 earned,
one child has $3,584 − ($30,000−$19,330)×15.98% = $1,878.934, rounded $1,879, then $94 state credit.
Swapping AGI and earnings preserves the phase-out base. Pub. 596's worked Greys example, printed page 23,
has two children, joint earnings $25,000, AGI $25,525 and published federal EIC $5,856: Oklahoma gets $293.
The golden matches that worked example. Child-category maxima, zero income, high-income exhaustion and each
eligibility alternative have separate goldens.

**Precision limit:** the collector's frozen credit uses continuous statutory rates, explicitly estimated against
the IRS $50-band EIC table. This implementation preserves that estimate and rounds the federal/state entries.
The worked Greys example matches exactly; other constructed band positions can differ by about $1 of state
credit. This is not presented as an exact table reproduction. No 2019 lookback election is assumed for a
current-year wage household. The current federal EITC is used separately only for the sales-relief receipt proxy.

[Form 538-S (2026), pages 1–3](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/538-S.pdf)
provides $40 per claimed exemption, gross-household-income limits $20,000/$50,000 with a dependent, and includes
nontaxable W-2 wages. Traditional retirement deferrals are excluded. Ordinary adults are under 65 and not disabled.
Dependents must be claimed for federal purposes; EITC-only qualification does not suffice. Assume all household
members are represented, full-year eligible residents, with no visa exclusion, TANF, incarceration or other income.
Prior-year EITC receipts are absent, so the collector's explicit **current federal plus applied Oklahoma EITC**
proxy is retained and estimated. State EITC is a required earlier credit; its evidence propagates to sales relief.

At wages $20,000 with no EITC, relief is $40; $20,001 gets zero. A parent plus child gets $80 through $50,000.
Wages $21,000 with $2,000 pretax health premium still exceed the ordinary $20,000 limit. Wages $22,000 less
$3,000 traditional retirement contribution yield $19,000 and $40 relief. At $19,000 wages plus $1,001 federal
EITC, the proxy is $20,001, so relief is zero. All limits round the form entries before comparison.
With $50 liability, a $110 child entitlement, $179 state EITC and $80 relief, the child offset uses $50 and the
two refunds produce net tax −$259. No refund is subtracted twice.

## Complete inventory and exclusions

All 78 collected entries reconcile: nine enabled entries (eight distinct program IDs) and 69 explicitly
disabled entries. Enabled IDs are `verified-zero` (AL/MS), `ar-personal-tax-credit`,
`ar-additional-low-income-credit`, `ky-family-size-tax-credit`, `us-federal-eitc-percentage`,
`ok-federal-child-credit`, `ok-frozen-federal-eitc`, and `ok-sales-tax-relief`. TN has no enabled entry.

The following lists identify **every disabled program ID**. All have the collector's `not-yet-modelled: true`
and `unused: true` flags. The common `unmodelled-` prefix is omitted below for readability. Dependent care has
no household expense input; specialized credits require a qualifying event, expense, certificate, occupation,
disability, prior-year information or cross-state income outside the ordinary household. The scope decisions
in #425 explicitly exclude those populations and assume no qualifying entitlement.

| State | Disabled program suffixes | Coverage reason |
| --- | --- | --- |
| AL | rural-physician, adoption, storm-shelter, preceptor, volunteer-responder, sgo-donation, school-transfer, veteran-business-startup, veteran-employer, agricultural-irrigation, other-state-tax, dependent-care-absence, certified-credit-inventory | Specialized occupation/event, certified expense/donation/business investment or other-state income; no general care credit. |
| AR | dependent-care, political-contribution, adoption, stillborn-child, developmental-disability, phenylketonuria, special-personal, other-state-tax, certified-business-inventory, homestead-increase | Unrepresented care/donation/event/disability/special investment; homestead enhancement is property-stage relief, not another income-tax refund. |
| KY | dependent-care, education-tuition, personal-special-populations, other-state-tax, certified-credit-inventory | No care/tuition input, special-population eligibility, other-state income or certification. |
| LA | dependent-care, school-readiness-parent, school-readiness-directors-staff, workforce-business-supported-care, workforce-provider, stillborn-child, pregnancy-related-funeral, unrelated-infant-adoption, maternal-wellness, firearm-safety, other-state-tax, certified-credit-inventory, fortified-roof | No care/school/occupational/event/qualifying expense or certificate; roof relief requires a qualifying project. |
| MS | dependent-care, adoption, long-term-care, qualifying-charity, foster-care-charity, prekindergarten, reforestation, historic-rehabilitation, endowment, other-state-tax, wildlife-land-use, transitional-home-charitable, low-income-healthcare-charitable, pregnancy-resource-charitable, food-bank-charitable, certified-credit-inventory | No qualifying care/adoption/policy/special project or preallocated charitable entitlement. General charitable giving does not establish a certified credit. |
| OK | dependent-care, homeschool, other-state-tax, private-school-parental-choice, adoption-expenses, family-caregiver, certified-credit-inventory, property-tax-relief, natural-disaster | No care/tuition/adoption/caregiver/certified entitlement; property relief requires senior/disability eligibility, and disaster relief needs event/prior-tax/rebuild facts. |
| TN | dependent-care-absence, elderly-disabled-property-relief, disabled-veteran-property-relief | No individual income tax/care credit; age/disability/veteran relief is outside the ordinary household and needs prior-year income/certification. |

There is no active general renter/owner circuit breaker in this region's collected credit inventory for the
launch population. Property-stage homestead relief already included in common housing inputs is not awarded
again. Tests exercise owner/renter tenure and both bill-relief flags without changing the credit result.
The shared coverage metadata already excludes care and narrow-population credits. P8b's eventual coverage
tooltips should also surface the SC-specific dependent allocation, Kentucky child assumptions, frozen EITC
precision and Oklahoma receipt proxy documented here; this branch owns no shared/UI metadata file.

## Golden accounting and validation

`tests/us/p6c-sc/golden.json` adds 113 cases and 340 numeric expectations: AL 1/2, AR 25/79, KY 38/76,
LA 5/10, MS 1/2, OK 42/170 and TN 1/1 (cases/expectations). Expectations count applied amounts, explicitly
checked entitlements and signed net liability. These are hand-entered calculations from the sources above;
no capture command or engine-output generator was used. Existing golden cases, inputs and expectations are
unchanged. New cases combining several rules are the AR caps/joint/split returns and OK child/EITC/sales
reconciliation; their independent arithmetic is shown above.

Rule-to-golden mapping: `AR-*` covers adult/head/joint/dependent amounts, ordering, all low-income bands,
rounding and per-spouse columns; `KY-*` covers all percentage bands, family sizes/cap, modified income and
the supplied child facts; `LA-*` covers zero/positive/rounded matches and allocation; `OK-child-*` covers
both federal child lines, eligibility/cap/proration; `OK-frozen-*`, `OK-IRS-*` and eligibility-named OK cases
cover frozen EITC amounts and childless/child eligibility; `OK-sales-*` covers household-income definitions
and limits; `OK-order-*` and secondary-unit cases cover reconciliation/allocation. AL/MS/TN zero cases cover
the remaining jurisdictions. Targeted tests separately check registry wiring, missing inputs, retained disabled
inventories, source/projection hashes, order independence, dependency evidence and absence of double property relief.

Validation: `npm ci`; 132 targeted tests; `npm run check` (lint/docs, typecheck, all tests, build, inventory
and browser smoke). Required full-check results are recorded in the PR handoff after execution.
