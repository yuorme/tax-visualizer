# P6c: state/DC credit shapes and pilot

Issue: [#425](https://github.com/yuorme/tax-visualizer/issues/425).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal dispatch.
Assigned reviewer: Codex `gpt-6.2-astra`, effort `high`; independent review belongs to the orchestrator.

## Coverage and integration

Coverage is **2026 only**, for CA, TX, NY and DC. Regional follow-ups #463–#467 supply the other jurisdictions.
This branch changes only `src/us/engine/state/credits/`, `tests/us/p6c/` and this note. It does not install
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
Unknown active program IDs, inconsistent refundability, duplicate IDs, partial-year programs and mismatched units
also produce gaps. Only explicit collector inventory flags disable entries. Default housing evidence propagates
to the affected credit. Copied parameter estimate flags are retained even when the calculated amount is zero.

## Regional extension contract

Each follow-up owns its `regions/<r>/index.ts` and local helpers. All five empty exports are already imported by
`registry.ts`, so region work needs no edit to shared files. Export a `CreditRegistry` keyed by collected **program**
ID, with a `CreditDefinition` containing statutory `order`, `refundable`, `scope`, and a pure `calculate` function.
The definition consumes `CreditEnvironment` and the matched program's parameters. Return an entitlement, an
optional nonrefundable liability limit, and any extra input evidence. The pipeline caps nonrefundable amounts
and reconciles refunds. `combineCreditRegistries` rejects duplicate formula registrations instead of overwriting.

`shared.ts` exposes validated unit-aware parameter access, status amounts, income-table selection, federal EITC
percentages, whole-income property-tax excess, decimal truncation and resolved-input evidence. Reuse
`federalEitcCredit` with the region's refundability where that shape fits; exceptional rules get distinct IDs.
Cross-credit dependencies read `entitlements` or `applied` by formula ID and must fail when prerequisites are absent.
Use `state-unit` for credits separately eligible on each state return and `filing-unit` for once-per-household awards.
Every extension needs its own sourced inputs and independent golden cases, including eligibility and caps.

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
There are 78 referenced source records. No other region's numerical input was copied.

NY's collected `ny-empire-child` encodes ages in names/text (`under-four`, `age-four-through-sixteen`) but omits
numeric age datums. The projection adds published `younger-child-age-under: 4 years` and `child-age-under: 17 years`
with the existing official child-credit evidence. Original selected values are unchanged, and the projection hash
test excludes only these two declared supplements. **The NY collector must add these two numeric fields before
production integration**; a qualifying child with unsupplemented parameters reports a gap rather than a guessed
age threshold. This is a data-shape gap, not a change to the household or stage contracts.

## Independent sources and calculations

Official sources were checked on 2026-12-02. Earlier form structures are carried forward only as identified in
the copied evidence; they are not described as final 2026 forms.

- [FTB Form 540 instructions](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html), line 32 worksheet and renter
  qualification record: exemption reductions are separate for personal and dependent credits; the renter test
  permits six months and ordinary taxable property. With projected personal credit 158, federal AGI 260,779 is
  one dollar above the projected threshold: `ceil(1 / 2500) × 6 = 6`, leaving 152. At joint AGI 521,562 with one
  dependent, personal credit is `316 - 2×6 = 304`, dependent credit is `491 - 6 = 485`, total 789. With regular
  tax 200 and surcharge 50, personal 158 leaves only 42 available for the renter credit; net tax remains 50.
- [FTB 3514 instructions](https://www.ftb.ca.gov/forms/2025/2025-3514-booklet.html), EITC worksheet and young-child
  lines 26–28; [2026 volunteer manual](https://www.ftb.ca.gov/help/free-tax-help/5130.pdf) and
  [October indexing notice](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html): published 2026 maxima
  anchor the collector's estimates. The CalEITC table is **projected**, not a final 2026 table: source upper bounds
  scale by `34050 / 32900`, with contiguous integer rows; amounts scale by the applicable 2026/2025 maximum.
  The first 2025 row's one-child amount 7 remains `round(7×2088/2016) = 7`, with upper bound
  `round(50×34050/32900) = 52`. The next one-child amount is `round(22×2088/2016) = 23`.
  YCTC at wages 28,407: excess 50, quotient 0.50, truncated reduction 10.79, remaining 1,218.21 rounds to 1,218.
  At 34,050, truncated reduction 1,228.54 leaves 0.46, raised to the positive minimum 1. At 34,051 both credits
  are zero. Two eligible young children still receive one YCTC. A fractional case distinguishes truncation from
  rounding the quotient. CalEITC second lookup uses federal AGI even when state AGI differs.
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
CA has 55 cases / 127 values; NY 70 / 145; DC 25 / 52; TX one / one. Every prior golden file is unchanged.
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
rental months refer to the same principal residence. NY qualifying rent is already adjusted, out-of-pocket rent;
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

No whole rule was blocked by the contract. Integration follow-ups are the two NY age datums, binding federal data
through the factory, exposing coverage copy, and regional implementations #463–#467. New year back-fill is outside
this 2026-only US launch scope.
