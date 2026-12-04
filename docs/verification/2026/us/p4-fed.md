# P4-fed: shared 2026 US federal collection

Issue [#414](https://github.com/yuorme/tax-visualizer/issues/414), **2026 only**.
Collector dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Data. Reviewer assigned: Codex Astra, `high`.
Base: `b5f5c67`, including contract #439 and derivation scripts #441.

The initial round supplies the national file, federal source registry, federal references and independent
parameter worksheets. The [pilot assembly](p4-pilot.md) adds approved CA/TX/NY inputs and their source records.
The integrated data PR and engine liability goldens remain later work. No production US formula or publication
gate is activated. Existing Canadian and P1 goldens are unchanged.

## Contract and parameter conventions

The production `loadYear(2026)` validates the federal collection together with the three pilot jurisdictions.
Every numeric parameter has an available/missing envelope, units and evidence referring to `sources.yaml`.
All collected numbers are available; absence of an implemented formula must still produce a coverage gap in the
future engine.

The open P3 program contract can represent the collected parameters without changes. P5 owns the launch formula
implementations, parameter validation and behavior tests. Entries marked `modelled: false` retain official
parameters under the [user decision on #425](https://github.com/yuorme/tax-visualizer/issues/425), outside launch:

- `us-federal-ordinary-income-v1`: three filing-status schedules and standard deductions. Each bracket has a
  marginal lower bound, rate and published cumulative tax at that bound; the final row has no upper bound.
- `us-federal-eitc-v1`, `us-federal-child-credits-v1`, `us-federal-savers-credit-v1`: federal credits with separate
  refundability, income definitions, eligibility, boundaries and caps. EITC categories are zero, one, two, three-plus.
  Separate CTC/ACTC, ODC and EITC identification groups prevent one credit's SSN test from denying another credit.
- `us-federal-amt-v1`: exemption, phaseout and taxable-excess rates. No standard deduction or SALT deduction;
  section 68 does not apply to AMT. The rate breakpoint applies after the exemption.
- `us-federal-itemized-deductions-v1`: income/sales SALT election, property taxes, MAGI cap phase-down, medical and
  charitable floors, nonitemizer cash charity and the exact section 68 limitation. Entered mortgage interest is
  already eligible interest; acquisition-debt caps describe qualification, never a cap on interest dollars.
  Charity inputs mean eligible current-year cash gifts to qualifying public charities, without carryovers.
- `us-federal-table-layout-v1`: provisional draft lookup layout and selected examples, **not a full table copy**.
  P5 must verify lookup generation or use actual cells, especially bracket crossings and final partial EITC rows.
- `us-federal-retirement-deferrals-v1`, `us-federal-section125-v1`: combined traditional/Roth deferral limits,
  catch-up rules and separate wage-base treatment. The health FSA limit does not cap health-insurance premiums.
- `us-federal-child-dependent-care-credit-v1`, `us-federal-dependent-care-fsa-v1`: official 2026 care-credit rates,
  AGI steps, expense limits and dependent-care exclusion, both **not yet modelled**. The contract has no care-expense
  input or dependent-care FSA election; assume neither at launch. Storing parameters does not activate a formula.
- `us-federal-social-security-v1`, `us-federal-medicare-v1`: employee liability only. Social Security caps each
  worker; Additional Medicare tests combined filing-unit covered wages, distinct from employer withholding.

Amounts use USD/year unless a stock amount, such as mortgage principal, calls for USD. Rates use fractions.
Filing status groups contain single, head of household and married filing jointly; federal separate returns
remain excluded. Effective dates cover January 1 through December 31, 2026.

## Source decisions

All publisher extracts are cached and SHA-256 pinned by `tests/us/p4-fed/sources.json`. Registry IDs and new
extracts use `p4-fed-`. `fetch-source` ran unchanged in an isolated temporary mirror so its automatic `INDEX.md`
updates did not edit the shared, unowned index. This collection's index is `data/us/2026/sources.yaml`.

| Publication | Use |
| --- | --- |
| IRS Rev. Proc. 2025-32, section 4.01, .05, .06, .10, .14, .15 | Enacted 2026 brackets, CTC/EITC/AMT, deductions, FSA |
| IRS Notice 2025-67, pages 1–2 | Deferral/catch-up limits, including the $150,000 prior-year Roth test |
| Final 2026 Schedule 8812, parts I–II | Child/other-dependent credits, phaseout rounding, ACTC and payroll alternative |
| Final 2025 Schedule 8812 instructions, page 1; 2026 draft, printed page 1 | Distinct CTC/ACTC and ODC TIN rules |
| 26 USC 21(a)(2), (c), (d); 2026 draft Form 2441 instructions, line 8 | Care-credit expense limits and two stepped AGI reductions |
| 26 USC 129(a), (b); final 2026 Publication 15-B, What's New and Table 2-1 | Dependent-care FSA exclusion and earned-income limits |
| IRS EITC eligibility, Valid Social Security number | Both joint filers and each child counted need qualifying SSNs |
| Final 2026 Form 8880 and instructions | Saver credit percentages, inclusive AGI bands, eligibility, distribution reduction |
| IRS 2026 Publication 15, pages 1–2; Additional Medicare Q&A | $184,500 wage base, 6.2%, 1.45%, 0.9%, filing-unit thresholds |
| IRS 2026 Publication 15-B, pages 1–9; Topic 424 | Qualifying health exclusions and traditional versus Roth wage treatment |
| 26 USC 24, 32, 55, 56, 68, 163, 164, 170, 213 | Current statutory rule shapes and unindexed parameters |
| IRS SALT correction to 2026 Form 1040-ES | Correct $40,400 cap, $505,000 MAGI start and $10,000 floor |
| IRS 2026 Publication 505, pages 2, 35–37 | Charity routes and itemized worksheet comparison |
| November 24, 2026 draft Form 1040 instructions | Provisional lookup layout and selected examples; status is draft |
| Draft 2026 Schedule 3-A, parts I–II | Refunded-credit portion and citizenship/qualified-alien eligibility for P5 |
| KFF 2026 survey, Summary of Findings, page 3 | Annual employee premiums: $1,672 single and $7,471 family |
| EIA gasoline-tax FAQ, January 2026 table and footnote | 18.40 cents per US gallon, including 0.1-cent LUST fee |
| NIST Handbook 44 (2023), Appendix C | Exact 1.609344 km/mile and 3.785411784 L/US gallon |
| NRCan passenger transportation variables, 2023 column | Canadian stock/distance-weighted efficiency proxy |

The current Code extracts are authoritative OLRC text through Public Law 119-134 (October 20, 2026), including
OBBBA amendments; no old expiring TCJA rule or pre-enactment 2026 projection is substituted. Fixed statutory
rates remain published, not carried-forward guesses. Monetary unit conversions (cents to dollars) and percent
to fraction normalization are exact and do not create estimates.

The final Schedule 8812 instructions explain the identification rules enacted in 2025, still applicable in 2026
under current 26 USC 24(e), (h)(7); the 2026 draft independently confirms them. The final instructions are indexed
as vintage 2025, not represented as a final 2026 publication. These are confirmed statutory rules, not projected
or guessed carry-forward amounts. Draft instructions corroborate the rules but do not supply their final evidence.

For **ODC**, each filer may use a timely SSN or ITIN, including two ITINs on a joint return; the dependent may
use a timely SSN, ITIN or ATIN. For **CTC/ACTC**, a single filer needs a qualifying SSN; at least one joint filer
needs a qualifying SSN and the other needs a timely SSN or ITIN. The child counted needs a qualifying SSN.
For CTC/ACTC, the qualifying filer's and child's employment-valid SSNs must be issued **before** the filing deadline,
including extensions; an SSN first issued on the deadline fails. The other joint filer's SSN or ITIN may be issued
**on or before** that deadline. The reference test asserts both definitions independently, so changing either
deadline fails. See [final Schedule 8812 instructions, page 1, Valid SSN and joint filers](https://www.irs.gov/pub/irs-prior/i1040s8--2025.pdf)
and the [2026 draft, printed page 1](https://www.irs.gov/pub/irs-dft/i1040s8--dft.pdf).
Temporary mutations allowing the qualifying SSN on or after the deadline, and requiring the other joint filer's
TIN strictly before the deadline, each failed the new reference test. The original bytes were restored afterward.
For **EITC**, both joint filers and every child counted need employment-valid, timely SSNs under its separate rule.
A timely ITIN/ATIN application resulting in issuance counts as timely under the ODC instructions. These distinct
rules are sourced in the child-credit and EITC program evidence and reference tests.

**Dependent care, retained for later modelling:** [26 USC 21(a)(2), (c)](https://uscode.house.gov/us/usc/119-134/t26/s21/)
supplies the enacted 2026 credit parameters. Qualified expense ceilings are $3,000 for one qualifying person and
$6,000 for two or more. The maximum rate is 50%; reduce it one percentage point per $2,000 or fraction of AGI
above $15,000, stopping at 35%. A second reduction subtracts one percentage point per $2,000 above $75,000 for
single/HOH, or per $4,000 above $150,000 jointly, stopping at 20%. Each reduction rounds positive excess AGI upward
to the next step. Excluded section 129 benefits reduce the expense ceiling, and earned-income limits also apply.
The 2025 amendment's effective-date note confirms application after December 31, 2025; no 2025 rate is carried
forward. The [draft 2026 Form 2441 instructions, line 8 schedule](https://www.irs.gov/pub/irs-dft/i2441--dft.pdf)
corroborate every band and retain `publicationStatus: draft`; they are not the final evidence for these amounts.

[26 USC 21(b)(1)(A), (d)(2)](https://uscode.house.gov/us/usc/119-134/t26/s21/) sets the qualifying-child cutoff
at under 13 and the deemed-earned-income monthly minimum at $250 for one qualifying person or $500 for two or more.
For each month a spouse is a full-time student or incapable of self-care, that spouse is treated as gainfully
employed with at least this earned income; only one spouse may use the rule in any month.
Student status under section 21(e)(7) requires full-time enrollment at an educational organization during at least
five calendar months of the tax year. For an incapable spouse, sections 21(d)(2) and 21(b)(1)(C) require the same
principal residence as the taxpayer for more than half the tax year. A spouse studying only in September does not
qualify as a student; sharing a residence for exactly half the year does not satisfy the incapable-spouse rule.
[26 USC 129(b)(2), (e)(1)](https://uscode.house.gov/us/usc/119-134/t26/s129/) applies the same deemed-income rule
and section 21 employment-related expense definition to the FSA exclusion. Both retained programs now store the
exclusive age cutoff and monthly minima directly, and both descriptions retain the student and residence
conditions. Reference assertions protect the two conditions separately in each program; both remain `modelled: false`.

[Final 2026 Publication 15-B](https://www.irs.gov/pub/irs-prior/p15b--2026.pdf), What's New and Table 2-1, and
[26 USC 129(a), (b)](https://uscode.house.gov/us/usc/119-134/t26/s129/) establish the dependent-care assistance/FSA
exclusion at $7,500 per filing unit, shared across joint spouses; $3,750 applies to married filing separately.
The latter is retained as a parameter only, without adding separate returns to launch support. The health FSA's
$3,400 salary-reduction limit and $680 carryover remain separate. The care amounts are published, not estimated;
the launch assumption is no care expenses or dependent-care FSA election, not a statutory zero entitlement.

SSA's wage-base table independently confirms $184,500 for 2026:
[SSA contribution and benefit base](https://www.ssa.gov/oact/cola/cbb.html).
SSA blocked the collector's HTTP downloads with 403, so the cached primary publication for that same figure is
IRS Publication 15 (2026), not an invented SSA extract. No required numerical parameter remains unsourced.

The source registry additionally includes the approved repository US plan for model starting values. That source
is explicitly a product assumption, not a government claim that households contribute or spend zero.

## Estimates and P5 assumptions

- **KFF premiums:** use the published national employee means as a household proxy. Select single for one
  person and family for two or more; assign once to the higher-paid earner and limit salary reductions to pay.
  Employer contributions and total plan premiums are not substituted for worker payments.
- **Driving efficiency:** reuse Canadian 2026's 9.0 L/100 km. The existing cached NRCan 2023 extract gives gasoline
  cars at 7.7 and light trucks at 10.0 L/100 km; stocks are 9.871 and 11.506 million and annual distances 13,261
  and 15,180 km. `(7.7 × 9.871 × 13261 + 10 × 11.506 × 15180) / (9.871 × 13261 + 11.506 × 15180)`
  is 9.014700692688884, rounding to 9.0. This preserves the Canadian default while identifying the 2023 vintage
  and its use as a US proxy. No US fleet adjustment or 2026 inflation projection is applied.
- **Zero defaults:** traditional/Roth deferrals and entered eligible mortgage interest, charitable gifts and
  unreimbursed medical expenses initialize at zero by the approved plan, not by statistical inference.
- **Draft lookup layout:** all numbers in the table-layout program are estimated with a derivation, and its
  source is marked draft. The $100,000 tax-table ceiling, low-income rows, $25/$50 tax bands and $50 EITC bands
  are transcribed from the draft, alongside the joint $2,543 example and final three-child joint EITC partial row.
  Published enacted bracket/credit amounts retain independent final evidence.

The orchestrator resolved the missing retirement eligibility/history inputs without a contract change in
[P5 issue #422](https://github.com/yuorme/tax-visualizer/issues/422#issuecomment-7350028979): assume adults are not
full-time students or claimed dependents, and have no qualifying saver-credit distributions. For the mandatory
Roth catch-up test, use current-year wages from that employer as a proxy for prior-year employer FICA wages.
The test is strictly **greater than $150,000**, not greater than or equal. The published threshold and rates
are not estimates; the runtime wage-history substitution is. P5 owns implementation, verification and tooltip
coverage for both assumptions. No other contract extension is requested in this collection.

**Schedule 3-A refund eligibility:** the draft separates credits used against tax from the portion refunded as
a federal public benefit. Its line 8 asks whether the taxpayer or spouse is a U.S. citizen, U.S. national or
qualified alien; this status is distinct from having an SSN or ITIN and is absent from the household contract.
The orchestrator's fix-round decision for #422 is to assume adults are **U.S. citizens or qualified aliens**
(the common case). P5 must document this assumption and verify final Schedule 3-A and Form 1040 refund lines
before treating the refunded portion as available. Keep liability offsets and cash refunds distinct and reconcile
each credit once. The common-case assumption resolves this collection's status-input question without a contract
change; it is not a claim that a qualifying SSN proves refund-status eligibility. Schedule 3-A remains draft,
and no refund-status assumption or proxy is labelled published in the parameter data.

## Independent checks

The federal reference suite transcribes published schedule breakpoints, cumulative taxes, credit bands, rates,
deductions and limits. `tests/us/p4-fed/golden.json` contains independently worked parameter examples. These
fixtures do not claim engine coverage or publication eligibility, and no snapshot capture ran.

- All 21 bracket starting taxes reconcile by interval width times the preceding rate. In the top brackets,
  single taxable income $700,000 gives $192,979.25 + $59,400 × 37% = $214,957.25; HOH gives $213,149.
  Joint taxable income $800,000 gives $206,583.50 + $31,300 × 37% = $218,164.50.
- SALT remains $40,400 through MAGI $505,000, falls to $40,399.70 at $505,001 and $11,900 at $600,000,
  and reaches its $10,000 floor above $606,333.33. This tests both sides of phase-down and the floor.
- One single-filer CTC falls from $2,200 to $2,150 on the first dollar above $200,000, stays there through
  $201,000 and drops to $2,100 at $201,001. Saver checks straddle every inclusive AGI ceiling for all three statuses.
- Single AMTI $600,000 leaves an exemption of $90,100 − 50% × $100,000 = $40,100. Taxable excess is
  $559,900; tentative minimum tax is $244,500 × 26% + $315,400 × 28% = $151,882, before comparison/credits.
- Two workers at $200,000 covered wages each owe $22,878 Social Security, $5,800 Medicare and $1,350
  Additional Medicare on a joint return. One worker's Social Security maximum is $184,500 × 6.2% = $11,439.
  Published ordinary and higher catch-ups produce combined elective ceilings of $32,500 and $35,750.
- At AGI $100,000, $10,000 medical expenses deduct $2,500 and $10,000 eligible cash gifts deduct $9,500 on
  the itemized route; the single nonitemizer cash limit is $1,000. For $700,000 pre-deduction income and
  $100,000 otherwise allowed itemized deductions, section 68 reduces by $59,400 × 2/37 = $3,210.8108108.
  The statute's exact ratio is used, not Publication 505's estimated-tax worksheet approximation of 5.4%.
- 10,000 miles at 9 L/100 km gives 382.6293366872448 US gallons and federal gasoline tax of $70.40 rounded.
- Identification fixtures cover one/two ITIN filers, either joint filer supplying the qualifying SSN, two joint
  qualifying SSNs, non-employment SSNs, dependent ITIN/ATIN and late/missing TINs. A single ITIN filer and eligible
  older dependent retain ODC eligibility; two joint ITIN filers retain ODC but cannot satisfy CTC/ACTC or EITC.
- Care-credit parameter checks cover all three statuses at $15,000/$15,001, $17,000/$17,001 and $43,000/$43,001;
  the intermediate 35% plateau; both sides of the $75,000 or $150,000 second reduction; each status's next step;
  and $103,000/$103,001 or $206,000/$206,001 before and at the 20% floor. At maximum rate, the expense ceilings
  yield $1,500 for one person and $3,000 for two or more, before liability and earned-income limits. These are
  independent statutory parameter calculations, not engine results. Exact reference assertions also protect the
  $7,500/$3,750 exclusion and both not-yet-modelled flags. Existing worksheet/golden expectations are unchanged.
- Draft published tax lookup rows preserve $0/$1/$2 low rows, $25 bands below $3,000 and $50 bands thereafter,
  with examples on both sides of their boundaries. Joint taxable income $25,300–$25,349 has $2,543 tax.
  The printed page 64 EITC footnote pays $5 on joint three-child income $70,200–$70,243 and zero at $70,244.
  These values are publisher transcriptions, not values inferred from a continuous EITC formula. Tests assert
  stored boundaries and sample row amounts, retaining the lookup examples for P5.
  A temporary $25-to-$250 band-width mutation fails the new boundary assertion; original bytes were restored
  before the complete validation run. Existing worksheet expectations remain unchanged.

The existing P3a suite was run unchanged: all five derivation CLIs rerun identically across timezones and
validate merged fixture fragments, with all 29 tests passing. Those regional synthetic examples were not copied
into federal production data; no federal default requires the local, ACS, FHWA or spending derivation tools.

## Validation and remaining work

Validation commands use `fnm exec --using=26`. Exact dependencies were installed with `npm ci`.
The 26 federal reference/data tests pass, and the production loader accepts the federal-only collection.
Full `npm run check` results are recorded in the draft pull request after the final edits.

`npm run year-diff -- 2026 --data data/us` reports `no other year to compare 2026 with` (exit 1), as expected:
the US contract deliberately permits only 2026. There are no unchanged/indexation flags to explain. Comparing
the Canadian year directory would audit unrelated data and would not validate this collection.

Final 2026 Form 1040 tax/EITC lookup tables are not yet final in the checked IRS publications. Refresh or
verify the draft layout against the final edition in P5; full lookup cells are outside this parameter-only
round. P5 also verifies final Schedule 3-A refund eligibility under the documented common-case assumption.
Regional source indexes and references, pilot assembly, integrated goldens and cold review remain
with the orchestrator's later #414 rounds. No jurisdiction data, Canadian baselines or contract files changed.
