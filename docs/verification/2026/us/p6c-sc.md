# P6c-sc: South Central state credits

Issue: [#464](https://github.com/yuorme/tax-visualizer/issues/464), parent
[#425](https://github.com/yuorme/tax-visualizer/issues/425). Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal.
Round 3 fixes by Codex `gpt-6.2-astra`, effort `high`.
Rounding follow-up [#491](https://github.com/yuorme/tax-visualizer/issues/491): Codex `gpt-6.1-sol`,
effort `high`, Simple.

Coverage is **2026 only** for AL, KY, LA, MS, OK and TN. TX remains in the P6c pilot. This adds regional
definitions through the existing registry, with no shared implementation, production data, UI, contract or
Canadian-result changes. `docs/SCOPE.md` is outside this dispatch; its existing P6c scope remains applicable.

## Inputs and integration

The six credit projections come from collector PR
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
fixtures and their 44 sources. The production wage-base calculator supplies all worker inputs.
P6a/P6b/federal credit lines in these tests are explicit stage inputs, isolating the credit calculations.

Six numeric supplements expose published facts absent from the collected numeric shape. KY and OK each add
`qualifying-child-age-under = 19 years`, `qualifying-student-age-under = 24 years`, and
`qualifying-child-residence-over = 6 months`. Sources are Kentucky DOR's qualifying-dependent definition
and IRS Publication 596 (2020), Rule 8. These do not change the original collected fields.

**Collector integration requirement:** carry these six numeric fields into the corresponding active program
entries before production integration. An eligible household with missing required parameters reports a gap.
The shared calculator and contracts need no change. Louisiana's `federal-percent` spelling is adapted locally
to the shared `federalEitc` function; the central `verified-zero` implementation serves AL and MS unchanged.

## Rules, sources and independent calculations

Official publications were checked on 2026-12-02. Earlier forms and the Oklahoma developer edition retain the
collector's estimate/draft evidence.

### Arkansas coverage limit

Arkansas moved to [#485](https://github.com/yuorme/tax-visualizer/issues/485). Its low-income credit needs
line 28 from the selected schedule, and combined returns need both spouses' liabilities before capping credits.
Those changes belong to the shared schedule and calculator. The split removes the Arkansas registrations, input
projection and all 25 Arkansas goldens (79 numeric expectations). The original work is recoverable from `18e7b3b`.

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

In the birth year, residence is measured over the child's lifetime. The newborn rule assumes `age` is the child's
age at year-end. The household supplies months in the home, but no birth or death date; the death-in-year half
of Pub. 596's rule is not modelled. For an infant under the usual month threshold, the EITC qualifying-child
flag attests that this was the child's home for over half the time alive. A released federal CTC claim alone
does not establish residence. An October newborn living with the parent since birth makes a family of two.
At $21,640 the credit is 100% of the fixture's $500 tax, leaving $0. [IRS Pub. 596, Rule 8, p. 11][p596]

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
[Revenue Procedure 2019-44, §3.07](https://www.irs.gov/pub/irs-drop/rp-19-44.pdf), with eligibility from
[Publication 596 (2020)][p596], Rules 2, 3, 8 and 11. It does not
match the current federal EITC. Adults need eligible SSNs; children need the EITC flag, eligible SSN and the
supplied age/relationship/residence tests. With no otherwise qualifying child, the childless age range is
25–64 for at least one spouse. Separate filing is excluded. Unrepresented citizenship, full-year
US residence, disallowance, investment-income and foreign-income facts use the ordinary wage-household assumption.

Frozen federal maxima $538/$3,584/$5,920/$6,660 yield rounded state amounts $27/$179/$296/$333.
At $5,000 earned income with one child, $5,000×34% = $1,700, then 5% = $85. At $30,000 AGI and $15,000 earned,
one child has $3,584 − ($30,000−$19,330)×15.98% = $1,878.934, rounded $1,879, then $94 state credit.
Swapping AGI and earnings preserves the phase-out base. Pub. 596's worked Greys example, printed page 23,
has two children, joint earnings $25,000, AGI $25,525 and published federal EIC $5,856: Oklahoma gets $293.
The golden matches that worked example. Child-category maxima, zero income, high-income exhaustion and each
eligibility alternative have separate goldens.

The October newborn qualifies under the same lifetime residence rule as in Kentucky. The one-child entry in
the $8,000–$8,049 worksheet row is $2,729. Its 5% state match rounds to $136, also the rounded result of the
continuous estimate. With two otherwise qualifying siblings and only one eligible SSN, the same one-child
row applies. Both cases isolate the EITC, leaving $364 of the supplied $500 tax.

When every otherwise qualifying child lacks an eligible SSN, the 2020 statute bars the credit. This corrects
the existing `OK-child-itin` case from a $27 childless credit to $0. Its other lines stay fixed, giving
$500 − $80 sales relief = $420 net, previously $393. [2020 IRC §32(c)(1)(F), (c)(3)(D) and (m)][irc32]

At $15,000 federal AGI and wages, the frozen one-child maximum of $3,584 gives $179 on Schedule 511-G line 2.
At $7,500 state AGI, line 3 is 50%, so line 4 rounds $89.50 to $90. At $18,000 state AGI, line 3 caps the
120% ratio at 100%, giving $179. After $80 sales relief, the corresponding net taxes are $330 and $241.
[2026 Form 511, Schedule 511-G, lines 1–4][ok511g]

**Rounding before proration (#491).** The packet's printed page 3 requires whole-dollar entries on schedules.
[Schedule 511-F, lines 3–7][ok511f] first takes 5% of CTC plus ACTC, then applies the state share.
`OK-child-round-before-prorate` supplies CTC $0, ACTC $1,170, federal AGI $10,300 and state AGI $5,150.
With no care credit, line 4 is $1,170 × 5% = $58.50 → $59, carried to line 5. Line 6 is 50%, so line 7
is $59 × 50% = $29.50 → $30. With $500 liability, net tax is $470. Rounding only at the end gives
$1,170 × 5% × 50% = $29.25 → $29.

`OK-frozen-round-before-prorate` supplies one qualifying child, wages and federal AGI $8,500, and state
AGI $4,250. The collector's continuous frozen estimate is $8,500 × 34% = $2,890, below the $3,584 cap
and before phase-out. [Schedule 511-G][ok511g] line 2 is $2,890 × 5% = $144.50 → $145; line 3 is 50%;
line 4 is $145 × 50% = $72.50 → $73. Net tax is $500 − $73 = $427. A single rounding instead gives
$2,890 × 5% × 50% = $72.25 → $72. Each golden enables only the credit being tested.

**Precision limit:** the collector's frozen credit uses continuous statutory rates, explicitly estimated against
the IRS $50-band EIC table. This implementation preserves that estimate and rounds the federal/state entries.
The worked Greys example matches exactly; other constructed band positions can differ by about $1 of state
credit.

**Prior-year worksheet limit.** Oklahoma's 2026 Form 511-EIC computes amounts for 2025 and 2026 and takes
the larger on line 20. Only current-year income is available here. With one child and wages and AGI falling
from $15,000 to $5,000, the prior-year column yields $3,584, or $179 for Oklahoma. The current-year estimate
yields $85, understating the credit by $94 at a 100% state share. [2026 Form 511-EIC, pp. 1–2][ok511eic]

[Form 538-S (2026), pages 1–3](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/538-S.pdf)
provides $40 per claimed exemption, gross-household-income limits $20,000/$50,000 with a dependent, and includes
nontaxable W-2 wages. Traditional retirement deferrals are excluded. Ordinary adults are under 65 and not disabled.
Dependents must be claimed for federal purposes; EITC-only qualification does not suffice. Assume all household
members are represented, full-year eligible residents, with no visa exclusion, TANF, incarceration or other income.

**Sales-relief receipt limit.** Form 538-S line 9 counts federal and Oklahoma EITC actually received in 2026.
The model uses current-year federal and applied Oklahoma credits as a proxy for those unavailable receipts.
Crossing the income limit can change relief by $40 per exemption. State EITC evidence propagates to sales relief.

At wages $20,000 with no EITC, relief is $40; $20,001 gets zero. A parent plus child gets $80 through $50,000.
Wages $21,000 with $2,000 pretax health premium still exceed the ordinary $20,000 limit. Wages $22,000 less
$3,000 traditional retirement contribution yield $19,000 and $40 relief. At $19,000 wages plus $1,001 federal
EITC, the proxy is $20,001, so relief is zero. All limits round the form entries before comparison.
An adult with $30,000 of wages and one claimed other dependent qualifies for the $50,000 limit and gets
2 × $40 = $80, leaving $420 of $500 tax. The dependent qualifies solely for the federal other-dependent credit.

In the state-EITC cutoff case, $19,336 gross wages less $10,586 in pretax health premiums leaves $8,750
of taxable wages. Both childless credits are on their plateaus. Federal EITC is $664, and the frozen $538
produces $27 for Oklahoma. Gross wages plus federal EITC reach exactly $20,000. The state credit alone
takes income to $20,027, ending sales relief and leaving $500 − $27 = $473.
[IRS Rev. Proc. 2025-32, §4.06](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf#page=15)

With $50 liability, a $110 child entitlement, $179 state EITC and $80 relief, the child offset uses $50 and the
two refunds produce net tax −$259. No refund is subtracted twice.

## Complete inventory and exclusions

The six jurisdictions have 66 collected entries, seven enabled (six distinct program IDs) and 59 explicitly
disabled. Enabled IDs are `verified-zero` (AL/MS), `ky-family-size-tax-credit`, `us-federal-eitc-percentage`,
`ok-federal-child-credit`, `ok-frozen-federal-eitc`, and `ok-sales-tax-relief`. TN has no enabled entry.

The following lists identify **every disabled program ID**. All have the collector's `not-yet-modelled: true`
and `unused: true` flags. The common `unmodelled-` prefix is omitted below for readability. Dependent care has
no household expense input; specialized credits require a qualifying event, expense, certificate, occupation,
disability, prior-year information or cross-state income outside the ordinary household. The scope decisions
in #425 explicitly exclude those populations and assume no qualifying entitlement.

| State | Disabled program suffixes | Coverage reason |
| --- | --- | --- |
| AL | rural-physician, adoption, storm-shelter, preceptor, volunteer-responder, sgo-donation, school-transfer, veteran-business-startup, veteran-employer, agricultural-irrigation, other-state-tax, dependent-care-absence, certified-credit-inventory | Specialized occupation/event, certified expense/donation/business investment or other-state income; no general care credit. |
| KY | dependent-care, education-tuition, personal-special-populations, other-state-tax, certified-credit-inventory | No care/tuition input, special-population eligibility, other-state income or certification. |
| LA | dependent-care, school-readiness-parent, school-readiness-directors-staff, workforce-business-supported-care, workforce-provider, stillborn-child, pregnancy-related-funeral, unrelated-infant-adoption, maternal-wellness, firearm-safety, other-state-tax, certified-credit-inventory, fortified-roof | No care/school/occupational/event/qualifying expense or certificate; roof relief requires a qualifying project. |
| MS | dependent-care, adoption, long-term-care, qualifying-charity, foster-care-charity, prekindergarten, reforestation, historic-rehabilitation, endowment, other-state-tax, wildlife-land-use, transitional-home-charitable, low-income-healthcare-charitable, pregnancy-resource-charitable, food-bank-charitable, certified-credit-inventory | No qualifying care/adoption/policy/special project or preallocated charitable entitlement. General charitable giving does not establish a certified credit. |
| OK | dependent-care, homeschool, other-state-tax, private-school-parental-choice, adoption-expenses, family-caregiver, certified-credit-inventory, property-tax-relief, natural-disaster | No care/tuition/adoption/caregiver/certified entitlement; property relief requires senior/disability eligibility, and disaster relief needs event/prior-tax/rebuild facts. |
| TN | dependent-care-absence, elderly-disabled-property-relief, disabled-veteran-property-relief | No individual income tax/care credit; age/disability/veteran relief is outside the ordinary household and needs prior-year income/certification. |

There is no active general renter/owner circuit breaker in this region's collected credit inventory for the
launch population. Property-stage homestead relief already included in common housing inputs is not awarded
again. Tests exercise owner/renter tenure and both bill-relief flags without changing the credit result.
The shared coverage metadata already excludes care and narrow-population credits. P8b's eventual coverage
tooltips should also surface the newborn residence assumption, frozen EITC precision, omitted 2025 worksheet
comparison and sales-relief receipt proxy.

## Golden accounting and validation

`tests/us/p6c-sc/golden.json` contains 97 cases with 287 numeric expectations. Counts of
cases/expectations are AL 1/2, KY 39/78, LA 5/10, MS 1/2, OK 50/194 and TN 1/1. Expectations count applied
amounts, explicitly checked entitlements and signed net liability. All expectations were entered from independent
calculations. Round 3 adds seven regressions (22 expectations) for newborns, mixed SSNs, an other-dependent-only
claim, proration below and above 100%, and a sales-relief cutoff crossed by the state EITC. The Arkansas split
and the two corrected amounts in `OK-child-itin` account for all changes to the earlier cases.
Follow-up #491 adds two Oklahoma cases with four expectations, preserving all 95 existing cases exactly.
They lock Schedule 511-F line 4 and 511-G line 2 rounding before proration, respectively.

Kentucky cases cover every percentage band, family size, combined modified income and the child tests.
Louisiana cases cover zero, positive and rounded matches and allocation across state units. Oklahoma cases cover
both federal child-credit lines, eligibility, caps and proration. Frozen EITC cases cover the IRS worked example,
each child category, SSNs and residence. Sales-relief cases cover household income, claimed exemptions and both
cutoffs. The combined-return and secondary-unit cases check credit order and allocation. AL/MS/TN cover zero.
Targeted tests also check registry wiring, missing inputs, disabled inventories, projection hashes, order,
dependency evidence and property relief.

Validation uses `npm ci`, the 116 regional tests and `npm run check` (lint/docs, typecheck, all tests, build,
inventory and browser smoke).
For #491, separate in-memory mutations removed only the inner rounding in each Oklahoma credit calculation.
Each mutated run passed 108 of the 109 credit tests: only its new golden failed, returning $29 instead of $30
for the child credit or $72 instead of $73 for the EITC. The source files were never edited by the mutations.

[p596]: https://www.irs.gov/pub/irs-prior/p596--2020.pdf#page=11
[irc32]: https://www.govinfo.gov/content/pkg/USCODE-2020-title26/html/USCODE-2020-title26-subtitleA-chap1-subchapA-partIV-subpartC-sec32.htm
[ok511f]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-26Grid.pdf#page=6
[ok511g]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-26Grid.pdf#page=7
[ok511eic]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/511-EIC.pdf
