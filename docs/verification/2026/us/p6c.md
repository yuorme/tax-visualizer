# P6c: state/DC credit shapes and pilot

Issue: [#425](https://github.com/yuorme/tax-visualizer/issues/425).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal dispatch.
Assigned reviewer: Codex `gpt-6.2-astra`, effort `high`; independent review belongs to the orchestrator.

## Coverage and integration

Coverage is **2026 only**, for CA, TX, NY and DC. Regional follow-ups #463–#467 supply the other jurisdictions.
The P6c implementation changes only `src/us/engine/state/credits/`, `tests/us/p6c/` and this note. It does not install
production `data/us/` files, change contracts, compute schedules, elect deductions, or change Canadian results.

`createStateCreditCalculator({ federalData })` returns the existing `StateCreditCalculator` contract. P8b should
bind the loaded year's federal data once, then pass each P6a base and P6b schedule with the matching provisional
or final federal return. The unbound `calculateStateCredits` convenience export reports a gap when DC requires
national parameters. The contract has no federal parameter slot: the factory supplies DC's childless federal
maximum and the hypothetical federal EITC for ITIN households without copying national amounts into state code.

Implemented formulas:

- CA: personal/dependent exemption credits and stepped recapture; CalEITC lookup and second lookup; young-child
  credit including the zero-income extension, decimal truncation and positive minimum; nonrefundable renter credit.
- NY: household table credit; EITC net of the household credit actually allowed against tax; Empire State child
  credit with age bands and whole-thousand phase-out; refundable real-property credit for owners and renters.
- DC: refundable EITC with children, the separately phased childless EITC and timely-ITIN eligibility; collected
  estimated child-credit default; Schedule H for owners and unsubsidized renters.
- TX: the explicitly disabled credit inventory contributes no credit. P6a/P6b supply the verified zero income tax.

Income and housing program lists are reconciled together. Formula-defined order controls application, independent
of list order. CA exemptions precede renter credit, and their combined offset is limited to schedule tax plus
recapture, protecting P6b's surcharges/AMT additions. NY household credit precedes EITC: IT-215 Worksheet B and
lines 14–16 subtract only the smaller of available tax and household entitlement. Refundable credits may make
`netIncomeTax` negative; consumers must not subtract them again as separate housing/refundable tax lines.
Existing schedule return lines survive. `credit:<program-id>:entitlement` and `:applied` expose reconciliation.

Filing-unit credits are allocated once, to the state unit containing the first federal adult. DC Calculation J
can split schedule tax between spouses while Schedule H still uses combined federal filing-unit AGI. The other
unit gets zero refundable credits, so summing unit liabilities preserves the household refund. Full-year same-state
NY households retain their ordinary joint filing status; this branch does not introduce a separate NY election.

Missing collections, required numeric inputs, national reference data or prerequisite credits produce `incomplete`.
Unknown active program IDs, missing refundability metadata, duplicate IDs, partial-year programs and mismatched units
also produce gaps. Only explicit collector inventory flags disable entries. Default housing evidence propagates
to the affected credit. Evidence follows the parameters and inputs actually read, including zero-credit exits.

## Regional extension contract

Each follow-up owns its `regions/<r>/index.ts` and local helpers. All five modules are imported by `registry.ts`;
region work needs no shared-file edits. Export `credits: CreditRegistry`, keyed by collected **program** ID, and
`jurisdictions`, the verified coverage codes. The registry combines both exports; the public
`stateCreditCoverage.jurisdictions` automatically includes those codes. Add a code only after all of its in-scope
credits have been verified. Tests assert that exported definitions and coverage codes reached the registry/list;
they do not require regions to remain empty.

A single component has statutory `order`, `scope`, and pure `calculate`. Refundability defaults to the matched
entry's `params.refundable`; one formula can therefore serve both refundable MI and nonrefundable OH data.
For example, a Midwest module exports `{ "federal-eitc-match": federalEitcMatch }` and its verified jurisdiction
codes. Both entries use the same implementation, while their collected flags select their own treatment.
`verified-zero` is registered centrally once; regions must not register duplicate copies. All other duplicate
formula registrations are rejected by `combineCreditRegistries`.

A composite definition instead supplies `components`, each with a unique `id` and its own `order`, `scope` and
`calculate`. An optional `refundability(program)` resolves component-specific metadata; it is needed when the
data names separate nonrefundable/refundable percentage fields rather than a single boolean. All components
are sorted together with other programs before calculation, so a later component can consume an earlier
component's allowed offset and can be separated by another program. The pipeline caps nonrefundable entitlements
and reconciles refunds. `tests/us/p6c/examples/` contains test-only MD and MI/OH examples; it does not implement
the regional issues' complete eligibility rules or add their jurisdictions to production coverage.

`shared.ts` exposes validated unit-aware parameter access, status amounts, income-table selection, federal EITC
percentages, whole-income property-tax excess, decimal truncation and resolved-input evidence. Reuse
`federalEitcCredit` or `federalEitcMatch` where the collected percentage/rate shape fits; exceptional rules get IDs.
Cross-credit dependencies read `entitlements` or `applied` by formula ID and must fail when prerequisites are absent.
Use `state-unit` for credits separately eligible on each state return and `filing-unit` for once-per-household awards.
Every extension needs its own sourced inputs and independent golden cases, including eligibility and caps.
Composite keys are `<formula-id>:<component-id>` in `entitlements`/`applied`, and their formula key is the running
sum. Result and return-line IDs use `<program-id>:<component-id>`; aggregate program return lines remain available.
Evidence follows numeric reads automatically, including the federal data used by a component and earlier credit
lines it reads. Return extra `evidence` only for consumed inputs/calculations outside those tracked objects.

## Pinned inputs and the numeric-age gap

`tests/us/p6c/inputs/imports.json` records original paths, full commits, file hashes, selection hashes and source
indexes. Production `loadYear` validates these fixtures. The test independently verifies the projections without
requiring upstream git refs at test time. Income-credit and housing-credit subtrees include disabled inventory
entries to test the scope gate; unrelated state fields are missing scaffolding. Federal rules are exercised by
the production wage-base function, national credit references and an actual P5-to-DC integration test.

| Source | Commit | Selected input |
| --- | --- | --- |
| `us/p4-pilot` | `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97` | `data/us/2026/federal.yaml` |
| Same pilot | Same commit | `data/us/2026/west/CA.yaml`: both credit collections |
| Same pilot | Same commit | `data/us/2026/northeast/NY.yaml`: both credit collections |
| Same pilot | Same commit | `data/us/2026/south-central/TX.yaml`: both credit collections |
| South Atlantic #445 | `e5c15f62c23d13b2a32b29edd7386f59c5392011` | `data/us/2026/south-atlantic/DC.yaml`: both collections |

Source records come from the pilot `data/us/2026/sources.yaml` and DC's `tests/us/p4-sa/sources.json`.
There are 78 referenced source records in the pilot year fixture. Round 2 additionally copies four single-program
projections for test-only MD, MI, OH and SD examples, with five source records, into `inputs/regional-examples.json`.
Each records its full commit, original path, source index and semantic hash. Production year validation checks
the assembled example column and references. No other regional program or production data file is copied.

NY's collected `ny-empire-child` encodes ages in names/text (`under-four`, `age-four-through-sixteen`) but omits
numeric age datums. The projection adds published `younger-child-age-under: 4 years` and `child-age-under: 17 years`
with the existing official child-credit evidence. Original selected values are unchanged, and the projection hash
test excludes the declared supplements. **The NY collector must add these two numeric fields before
production integration**; a qualifying child with unsupplemented parameters reports a gap rather than a guessed
age threshold. This is a data-shape gap, not a change to the household or stage contracts.
Round 2 separately supplements `ny-real-property-credit` with its explicit published refundability flag,
`senior-age-from` and the official IT-214 Table A as `senior-credit-table`. These use the original IT-214 evidence
and its 2025-to-2026 carry-forward status. Their source values and provenance are described below; original
parameters and the two pre-existing child-age datums are unchanged. Collectors must carry the IT-214 metadata too.

## Independent sources and calculations

Official sources were checked on 2026-12-02. Earlier form structures are carried forward only as identified in
the copied evidence; they are not described as final 2026 forms.

- [FTB Form 540 instructions](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html), line 32 worksheet and renter
  qualification record: exemption reductions are separate for personal and dependent credits; the renter test
  permits six months and ordinary taxable property. With projected personal credit 158, federal AGI 260,779 is
  one dollar above the projected threshold: `ceil(1 / 2500) × 6 = 6`, leaving 152. At joint AGI 521,562 with one
  dependent, personal credit is `316 - 2×6 = 304`, dependent credit is `491 - 6 = 485`, total 789. With regular
  tax 200 and surcharge 50, personal 158 leaves only 42 for a renter credit **if rent was actually paid**;
  that paid-rent example has net tax 50.
- [FTB 3514 instructions](https://www.ftb.ca.gov/forms/2025/2025-3514-booklet.html), EITC worksheet and young-child
  lines 26–28; [2026 volunteer manual](https://www.ftb.ca.gov/help/free-tax-help/5130.pdf) and
  [October indexing notice](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html): published 2026 maxima
  anchor the collector's estimates. The CalEITC table is **projected**, not a final 2026 table: source upper bounds
  scale by `34050 / 32900`, with contiguous integer rows; amounts scale by the applicable 2026/2025 maximum.
  The first 2025 row's one-child amount 7 remains `round(7×2088/2016) = 7`, with upper bound
  `round(50×34050/32900) = 52`. The next one-child amount is `round(22×2088/2016) = 23`.
  YCTC at wages 28,407: excess 50, quotient 0.50, truncated reduction 10.79, remaining 1,218.21 rounds to 1,218.
  At 34,050, truncated reduction 1,228.54 leaves 0.46, raised to the positive minimum 1. At 34,051 both credits
  are zero. Two eligible young children still receive one YCTC. Round 3 below corrects a fractional case to use
  rounded return lines before the phase-out. CalEITC second lookup uses federal AGI even when state AGI differs.
- [NY IT-201 instructions](https://www.tax.ny.gov/forms/current-forms/it/it201i.htm), household tables and whole-dollar
  entry rules; [IT-215](https://www.tax.ny.gov/pdf/current_forms/it/it215_fill_in.pdf), lines 12–16 and Worksheet B:
  a single filer at 10,000 has household entitlement 45. With tax 20 and hypothetical federal EITC 1,000,
  household credit allowed is 20 and refundable NY EITC is `300 - 20 = 280`, rather than 255.
- [NY Empire State child credit](https://www.tax.ny.gov/pit/credits/empire_state_child_credit.htm) publishes 2026
  child amounts; [IT-213](https://www.tax.ny.gov/pdf/current_forms/it/it213_fill_in.pdf), lines 6–9, supplies the
  worksheet shape. One child under four at AGI 75,999 receives 1,000. At 76,000, line 8's reduction 16.50 is
  entered as 17 before subtraction, leaving 983. This differs from rounding the final subtraction to 984.
  The reduction applies once to the combined child award, not once per child. Timely ITINs qualify.
- [NY IT-214 form](https://www.tax.ny.gov/pdf/current_forms/it/it214_fill_in.pdf) and
  [instructions](https://www.tax.ny.gov/pdf/2025/inc/it214i_2025.pdf): compare rounded property taxes or 25% of
  adjusted rent with the rounded whole-income contribution. If strictly greater, take the fixed Table B award;
  there is no half-excess formula. At income 18,000, contribution is 1,170: tax 1,170 gives zero, tax 1,171 gives
  50. Rent 5,400 over 12 months gives monthly 450, equivalent tax 1,350 and award 50. Annual rent 5,405 still
  rounds to monthly 450; 5,406 rounds to 451 and fails. Value 85,000 is eligible; 85,001 is not.
- [DC credit law](https://code.dccouncil.gov/us/dc/council/code/sections/47-1806.04), subsection (f), and
  [2026 tax notice](https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes): the qualifying-child percentage
  is 85%. Childless EITC is capped by the federal childless maximum and has its own phase-out; it can remain
  payable with federal EITC zero. Timely ITINs qualify under (f)(1)(D)(ii), so SSN-only federal eligibility cannot
  simply be copied. The ITIN child path reuses P5's table with the permitted identification condition, rather
  than duplicating a federal formula.
- [IRS Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf), EITC parameters: childless maximum 664,
  one-child maximum 4,427. DC childless income 30,000 gives `664 - (30000-23839)×0.0848 = 141.5472`, rounded to
  142 on the return. At 31,669 the raw balance 0.016 rounds to zero. The ITIN one-child plateau at 20,000 gives
  `4427×0.85 = 3762.95`, entered as 3,763, even though federal EITC itself is zero for that ITIN filing unit.
- [DC property-credit law](https://code.dccouncil.gov/us/dc/council/code/sections/47-1806.06) and
  [D-40 booklet](https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_D40_Book_082026_v1.pdf),
  Schedule H and whole-dollar entry instructions: contribution rates apply to all income in the selected band.
  Owner tax 2,000 at income 24,999 leaves `2000-round(24999×0.03) = 1250`; income 25,000 leaves 1,000.
  Owner tax 3,000 at income 51,999 leaves 920; at 52,000 it leaves 400. The 2026 collected cap is 1,475 and
  income limit is 67,600. Unsubsidized rent 10,000 at income 30,000 gives `2000-1200 = 800`.

No independent expected value is a snapshot of this engine. Synthetic federal EITC and schedule-tax inputs in
most cases isolate P6c's rules; they do not assert a whole-return result for those wages. The integration case
uses actual P5 results at single wages 20,000: federal EITC zero, DC childless EITC 664.

## Golden mapping and validation

`tests/us/p6c/golden.json` adds 151 cases and 325 numeric expectations: 174 credit amounts and 151 signed nets.
CA has 55 cases / 127 values; NY 70 / 145; DC 25 / 52; TX one / one. Round 2 corrects four zero-rent CA cases in
this file as explained below; round 3 corrects one YCTC case. Every unrelated case and all pre-P6c goldens
are unchanged.
The net values combine only the explicitly enumerated independent credit amounts and synthetic schedule inputs.

| Rule paths | New golden case families |
| --- | --- |
| CA exemption steps, joint count, independent floors | `ca-personal-*`, `ca-joint-dependent-*`, `ca-dependent-floor` |
| CA renter AGI, tenure, months, ordering, surcharge and recapture | `ca-renter-*`, `ca-*-renter-*`, `ca-order-*`, `ca-recapture-*` |
| CalEITC zero, ages, ITIN, child columns/cap, table edges, AGI lookup | `ca-eitc-*`, `ca-qualification-flags` |
| CA YCTC zero income, age, one award, truncation, floor and phase-out | `ca-yctc-*` |
| NY household rows, joint exemptions, EITC ordering/floor/rounding | `ny-household-*`, `ny-joint-household-*`, `ny-eitc-*` |
| NY child ages, eligibility/ITIN, status thresholds, complete phase-out | `ny-child-*` |
| NY owner/renter limits, whole-income rates, strict excess, fixed table | `ny-property-*`, `ny-rent-*` |
| DC childless age, phase-in/cap/phase-out, AGI, ITIN and child route | `dc-childless-*`, `dc-children-*` |
| DC Schedule H bands, cap, income limit, rent; child default; TX inventory | `dc-housing-*`, `dc-rent-*`, `dc-repealed-*`, `tx-*` |

Targeted tests additionally cover actual P5 integration, preliminary/final references, split DC units, bill-relief
reconciliation, missing subsidy/input/parameter coverage, disabled inventories, duplicate/unsupported programs,
registry extension with both refundabilities, provenance and input immutability. No capture command was used.
Validation: `npm ci`; targeted tests; `npm run check` (lint, typecheck, all tests, build, inventory and browser smoke).

## Assumptions, limits and follow-ups

The issue's recorded CA rental assumption applies: ordinary taxable property, no homeowner exemption claimed,
and no possessory-interest tax. Dependent-care expenses are assumed absent; foster-youth and other narrow-population
credits are outside launch calculations. Their official collector parameters remain inventory, as the corrected
issue decision requires. `stateCreditCoverage` exports the assumptions/exclusions for future integration tooltips.

Adults are not another taxpayer's dependents, blind or disabled, and have no prior credit disallowance or carryover.
False `eligibleSsn` means a timely ITIN where allowed, consistently with P5. Qualifying-child flags attest to
unrepresented relationship, residency, support and student/disability facts. NY uses the CTC qualification flag
for the child relationship tests but permits ITINs and tests the state's ages independently.

The household consists only of the filing unit and ordinary wages; no outside co-resident income, additional
property, special assessments or exempt housing is assumed. Owners occupy one principal residence all year;
rental months refer to the same principal residence. DC renters need full-year qualifying months; fewer months
report incomplete tenure history rather than a refund, because the remainder could involve other ownership/tenancy
that the contract cannot identify. NY qualifying rent is already adjusted, out-of-pocket rent;
the ACS gross-rent fallback remains an estimated proxy because utility/board breakdowns are absent. Owner taxes
are already net of bill relief/STAR. No extra Basic STAR amount can be inferred from the shared property inputs.
Schedule H is a separate income-tax credit and is applied once even if bill relief is already included.

DC subsidy status `unknown` reports a gap; `subsidized` also reports a gap because the contract has no supplement
amount or public-housing fact. It is not converted to the collector's numerical unknown-supplement default.
This is required by the P8a contract. Other known credits remain independently available to their calculators,
but P6c's aggregate `Covered<StateIncomeTax>` has no partial-value slot, so P8b must suppress the full state total.

The DC child-credit zero is the collector's **estimated conservative 2026 default**, with repeal/disapproval and
temporary-law reasoning retained in evidence. Final 2026 forms must be checked before publication. CA projected
tables, thresholds and YCTC slope likewise remain estimated. No broader coverage or finality is implied.

No whole rule was blocked by the contract. Integration follow-ups are the NY data supplements, binding federal data
through the factory, exposing coverage copy, and regional implementations #463–#467. New year back-fill is outside
this 2026-only US launch scope.

## Round 2: review corrections and independent checks

Coder: Codex `gpt-6.1-sol`, effort `xhigh`.
Addresses the [Astra high review of 04033c3](https://github.com/yuorme/tax-visualizer/pull/470#issuecomment-7360924323).
No finding is disputed. The deferred federal-data binding and existing two NY child-age datums are unchanged.

The registry now supports a program with independently ordered nonrefundable and refundable components.
The test-only married MD example consumes the original `md-eitc-reconciliation-v1` percentage fields:
federal EITC 1,000 and pre-credit tax 100 give entitlement `1000×50% = 500`, an allowed offset of 100,
and refund `max(0,1000×45%-100) = 350`. Net tax is `100-100-350 = -350`.
It uses **pre-credit** tax in the refund subtraction. Another test inserts a separate program between the two
components and verifies their order and the earlier applied offset. The
[MD resident booklet](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf),
instructions 18/21 and refund worksheet, supplies the reconciliation shape. This interface example does not
claim to implement complete MD eligibility, the unmarried-childless route, elections or local EITC.

MI and OH use the identical collected `federal-eitc-match` ID and 30% rate, with opposite `refundable` flags.
At federal EITC 1,000 and tax 100, MI refunds 300 (net -200); OH offsets only 100 (net zero).
The test also swaps the flags without replacing the implementation. The MI/OH/SD single-program projections are
pinned to `7e6fc99f451811a43a971f822c390856815755e0`; MD is pinned to
`e5c15f62c23d13b2a32b29edd7386f59c5392011`. File paths, selected IDs, hashes and publisher records are in
`inputs/regional-examples.json`. These fixtures validate through the production year validator and do not
register real regional coverage. The centrally registered `verified-zero` uses the pinned SD absence record.

CA's [2026 manual, renter qualification](https://www.ftb.ca.gov/help/free-tax-help/5130.pdf#page=37) and
[Form 540 renter record](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html) require rent **paid**, not merely
rental-month eligibility. Four original CA cases had explicit zero annual rent and therefore cannot receive
their old awards. Their inputs remain locked; only four credit expectations and four signed nets change.
For example, the original six-month single case changes from credit 60/net 940 to credit zero/net 1,000.
The ordering example changes from net 50 to 92: regular tax 200 plus surcharge 50 minus exemption 158,
with no renter offset. Its recapture counterpart changes from net 52 to 112. The head-of-household zero-rent
case also loses its award. New positive-rent cases preserve the intended six-month, five-month, ordering and
recapture boundaries independently; paid-rent ordering still gives exemption 158, renter offset 42 and net 50.
State-AGI/federal-AGI crossing cases verify that CA rent uses the rounded **state** AGI. A joint CalEITC case
with adults aged 17 and 18 verifies spouse-only age eligibility.

[DC Code 47-1806.06(b)(4)](https://code.dccouncil.gov/us/dc/council/code/sections/47-1806.06) requires ownership
or rent-paying tenancy during the entire calendar year. At income 10,000, six qualifying months at 1,000/month
must not produce the old `6000×20%-10000×3% = 900` award. The stage now reports incomplete tenure history:
the contract cannot identify ownership/tenancy during the other six months. Eleven qualifying months also
report a gap; twelve establish the rental-year condition. Owners retain the documented full-year ownership
assumption. An otherwise ineligible over-income return can still establish zero without unknown housing facts.

Whole-dollar form lines precede threshold tests. The
[FTB exemption worksheet](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html) rounds AGI 260,778.49 to
260,778, allowing 158; at 260,778.50 it rounds to 260,779, allowing 152. Both sides of the next step are covered.
[IT-201 whole-dollar instructions](https://www.tax.ny.gov/forms/current-forms/it/it201i.htm) round line 19 first;
the [IT-213 worksheet](https://www.tax.ny.gov/pdf/2025/inc/it213i_2025.pdf) then rounds down to whole thousands.
AGI 75,999.49 becomes 75,999 and retains 1,000 for a three-year-old. AGI 75,999.50 becomes 76,000;
the rounded reduction 17 leaves 983. These cases cannot be satisfied by rounding only after threshold lookup.

The numeric-read evidence tracker replaces the old recursive walk of all parameters. Unused rent-subsidy
defaults no longer mark a DC owner's Schedule H estimated. Used default housing values are retained even on
an eligibility exit, and unused later inputs are excluded. A DC child-only ITIN case triggers the hypothetical
federal calculation; its result now carries the estimated federal table evidence actually consumed. Dependency
map reads also carry prior credit evidence. The accompanying tests check both positive and zero-credit paths.

[IT-214 line 7 and Tables A/B](https://www.tax.ny.gov/pdf/current_forms/it/it214_fill_in.pdf) select Table A when
the claimant, spouse or any claimed dependent is at least 65. A 40-year-old with a claimed 65-year-old dependent,
AGI 18,000 and qualifying owner tax 1,171 receives 150; a 64-year-old dependent leaves the Table B award 50.
The Table A maximum is 375 at income through 3,000, with subsequent awards 330, 300, 260, 230, 200 and 150
through the source's respective income bands. Every band has a separate independent case; income above 18,000
still receives zero. This corrects the existing property-credit rule without adding senior-filer inputs.
The unsupported NY separate-filer household-credit branch now reports a gap; no half-credit constant remains.

Both pinned D-40 credit cases are copied unchanged into `inputs/d40-examples.json`, with original commit, path
and selection hash. The child example uses the **supplied** federal EITC 2,000, giving `2000×85% = 1700` refund.
The twelve-month renter example uses AGI 20,000 and rent 18,000:
`18000×20%-20000×3% = 3000`, capped at 1,475. Neither example manufactures a full federal/state return.
The child-only ITIN, spouse-only age, CA state-AGI and filing-status-filter tests cover all four surviving
mutations identified by the reviewer.

Round 2 adds 28 pilot cases / 59 numeric expectations in `round2-golden.json`, two explicit coverage-gap cases,
and four registry examples / 12 numeric expectations in `registry-golden.json`. Together with the original file,
there are 183 calculation cases / 396 numeric expectations. New pilot counts/values are CA 11/24, NY 12/24,
DC 5/11. Each registry example adds one case and three expected totals. The only changed baseline expectations
are the four CA zero-rent cases / eight values above; no input, assertion or tolerance was weakened and no capture ran.
Validation: 206 targeted P6c tests, typechecking and `npm run check` with browser permission.
Both full runs passed lint, typechecking, all 13,390 tests, build and inventory. Their browser runs timed out
in existing Canadian checks: first the GIS ledger (`gis-allowance.mjs:48`), then a visible pension checkbox's
bounding-box lookup (`senior-income.mjs:412`). The retry passed GIS. Browser validation uses all three supported
shards (`features`, `desktop`, `responsive`) with a fresh browser per shard. No Canadian/UI file changed and no
browser check or expectation was weakened.
All three shards passed: 40 pages, 323 states, 28 contrast scans and four full accessibility scans.

## Round 3: Form 3514, registry isolation and prior-credit evidence

Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal dispatch.
Addresses the
[Astra high review of a99553b](https://github.com/yuorme/tax-visualizer/pull/470#issuecomment-7362454298).
No finding is disputed. Current `origin/main` (`deb2109`, including P6a and P6d) merged without conflicts first;
all fix edits remain in the three owned paths. Production regional stubs and all deferred integration work
remain unchanged.

[Form 3514](https://www.ftb.ca.gov/forms/2025/2025-3514.pdf#page=2) carries whole-dollar earned income from
line 19 to line 23; federal AGI is line 2. These return lines must be rounded **before** eligibility and
phase-out, including the zero-earned-income YCTC route. Lines 26 and 27 still truncate their intermediate
decimals. The [2026 FTB manual](https://www.ftb.ca.gov/help/free-tax-help/5130.pdf#page=36) supplies the
published maxima and limits; the copied CalEITC table and YCTC slope retain their documented estimated status.

The new `ca-form3514-*` goldens distinguish .49 from .50 at zero income, the upper income limit and a phase-out
step. With wages/AGI 0.49, both return lines become zero: CalEITC is zero and YCTC is 1,229, leaving
`1000-0-1229 = -229`. At 0.50 the lines become one: the first projected one-child table award is 7 and net
is `1000-7-1229 = -236`. Wages and AGI 34,050.49 round to 34,050: CalEITC is 1, and YCTC reduction
`truncate(56.93×21.58,2) = 1228.54` leaves 0.46, raised to 1; net is 998. Earnings 34,050.50 round to
34,051 and both credits become zero. Separate AGI-only boundaries hold earnings at 28,357: AGI 34,050.49
retains second-lookup CalEITC 1 and full YCTC 1,229 (net -230); AGI 34,050.50 eliminates both (net 1,000).

At wages 28,359.49 the earned-income line is 28,359: excess 2, quotient 0.02, truncated reduction 0.43 and
YCTC `round(1229-0.43) = 1229`. At 28,359.50 it is 28,360: excess 3, quotient 0.03, truncated reduction
0.64 and YCTC `round(1229-0.64) = 1228`. Both use the projected one-child CalEITC row 28,359–28,409, award 171.
The existing `ca-yctc-truncate-not-round` input 28,359.99 also rounds to 28,360; its old YCTC 1,229 and net -400
were wrong. Only those **two** existing expectations change this round: YCTC 1,228 and
`1000-171-1228 = -399`. Its name and every original input remain intact. No other expectation changes.

`ca-paid-renter-head-111660` restores the positive head-of-household path using paid rent for six months.
The [FTB renter table](https://www.ftb.ca.gov/help/free-tax-help/5130.pdf#page=37) permits AGI 111,660 and
awards 120, so liability 1,000 leaves 880 owed. Forcing the single-filer amount now fails this case.

The example registry now combines only the two example modules and central `verifiedZeroCredit`.
A separate assertion still checks every production region's definitions and jurisdiction exports against
the live registry and coverage list. A disposable copy installed the MD and Midwest example exports into
`regions/sa/index.ts` and `regions/mw/index.ts` simultaneously. Before the fix the suite threw
`Duplicate state credit formula: federal-eitc-match`; after isolation all 219 P6c tests passed with both
installed. The copy was deleted, reverting both scratch installations; production stubs were never edited.
The existing MD 100 offset/350 refund, MI 300 refund and OH 100 offset expectations remain unchanged.

For evidence, the pipeline retains prior positive nonrefundable offsets when they reduce a later award below
its own liability cap. CA regular liability 200 less exemption 158 leaves only 42 of rent entitlement 60;
the applied renter credit must inherit the exemption's source and vintage. Recapture 20 instead leaves 62,
so the full 60 renter award does not inherit unused prior-offset evidence. Tests add a distinct marker to the
exemption and assert both outcomes. NY's explicit dependency is separately checked: with tax 20 and household
entitlement 45, the applied household offset is 20, and EITC is `1000×30%-20 = 280`, following
[IT-215 lines 12–16 and Worksheet B](https://www.tax.ny.gov/pdf/current_forms/it/it215_fill_in.pdf).
The EITC retains the household source, vintage and estimate evidence. Scratch mutations removing either
cap evidence or explicit dependency inheritance now fail their respective assertions; all mutations were reverted.

Round 3 adds nine CA calculation cases / 26 numeric expectations in `round3-golden.json`, plus three evidence
tests and one isolated-registry assertion. Totals are 192 calculation cases / 422 numeric expectations and two
tenure-gap cases. Against a99553b, exactly one original 2026 CA case / two values change. Across both fix rounds
against 04033c3, five original CA cases / ten values change; no case combines the two corrections.
All older golden files, original inputs and round-2/registry expectations remain intact; no capture command ran.
Validation: `npm ci`; 219 targeted P6c tests; the scratch regional-install and three caught mutation checks;
`npm run check` (lint/docs, typecheck, all tests, build, inventory and browser smoke).
