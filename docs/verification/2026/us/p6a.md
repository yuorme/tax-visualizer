# P6a: state/DC tax base and deductions

Issue [#423](https://github.com/yuorme/tax-visualizer/issues/423), **tax year 2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Implements the shared base shapes and CA, TX, NY and DC pilot requested by the split comment on #423.
All changes are within `src/us/engine/state/base/`, `tests/us/p6a/` and this note.
No contract, production data, schedule, credit, federal-deduction or UI files change.
P6b owns brackets, recapture and surcharges; P6c owns credits; P6d supplies the federal-tax subtraction.

## Imported inputs

`tests/us/p6a/inputs/imports.json` records source paths, full commits, original SHA-256 hashes,
selection descriptions and fixture hashes. CA/TX/NY and federal inputs come from pilot
`d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97` (`us/p4-pilot`). DC comes from #445 at
`e5c15f62c23d13b2a32b29edd7386f59c5392011` (`feat/417-us-data-south-atlantic`).
Regional fixtures retain `incomeTax.base` exactly as parsed, and mark unrelated contract sections missing.
The DC local-income inapplicability remains because the production schema requires it.
Federal YAML is byte-identical to the pilot; its full parameter set supports the real P5 calls in test inputs.
Only referenced source records are retained, including the DC source index from `tests/us/p4-sa/sources.json`.
Tests use production `loadYear`, assert fixture hashes, and verify the four-jurisdiction inventory.
The input directory disables formatting to preserve imported bytes and selection hashes.

CA standard deductions are published 2026 amounts. Its itemized thresholds are collector projections from
2025 using the published CCPI factor; they remain estimated. NY IT-196 and DC structural rules are carried
from final 2025 instructions, with their existing estimate flags. These are not final 2026 resident forms.
No policy amounts, thresholds or rates are introduced in engine code; numeric conversion factors and
whole-dollar arithmetic are representation operations.

## Interfaces and regional extension

`calculateStateBase(input, options?)` satisfies P3's `StateBaseCalculator`. It calculates exactly one
deduction pair and filing arrangement. The ordinary arrangement follows the federal filing unit.
`federalTaxSubtraction` is consumed once, separately from other subtractions. The preliminary pass requires
zero and reads only `linesBeforeIncomeTaxSalt`; the final pass reads the final federal lines.
The synthetic nonzero-subtraction case tests this interface, not a statutory California deduction.

The shared helpers support federal AGI, federal taxable income and gross-wage starting points; accepted
Section 125/traditional/Roth conformity changes; dependent/personal exemptions; protected itemized categories;
AGI reductions with a subject-deduction cap; named federal lines; and a zero taxable-income floor.
A federal-taxable starting point retains state AGI separately for later credits and schedule recapture.
Missing inputs, unknown/duplicate base rules, partial-year programs, wrong units, illegal elections and
mismatched worker IDs return explicit coverage gaps. An evidenced inapplicable base permits only
`no-deduction`, returning a zero base for the downstream verified-zero schedule.

The production entry point imports all five empty regional `rules` registries now. For #458–#462:

1. Add files only inside the owned `regions/<r>/` folder and export their program-ID mappings from `index.ts`.
2. A rule function receives `BaseRuleContext`: the input, options, selected program and applicable programs.
   Return the P3 bases, using `shared.ts` for common arithmetic. Register by `program`, never jurisdiction/year.
3. A companion consumed by a primary rule maps to `"component"`. A Calculation-J-style companion maps to
   `"separate-on-one-return"`. Exactly one primary rule must apply. Registration collisions fail immediately.
4. Keep new regional fixtures and independently calculated goldens in the regional issue's owned test folder.
   `createStateBaseCalculator(registry)` supports isolated regional testing; production registration requires
   no shared-file edits. Report required shared-rule changes to the orchestrator.

CA/NY allow either supported state deduction independently of federal election. DC must match the federal
deduction type. No calculator silently substitutes the larger deduction: P8b chooses the combined-tax result.

## DC Schedule S and integration conventions

`options.filing = "separate-on-one-return"` activates Calculation J for an eligible federal joint unit.
`deductionAllocation` gives whole-dollar shares in adult order. Shares must be nonnegative and sum to the
single combined D-40 deduction. An omitted allocation provides equal shares as a convenience, never as an
assertion of optimality. Spouse AGI uses each worker's accepted federal wages, after that worker's exclusions.

`stateBaseCandidates(input, options?)` returns a lazy iterable for one federal/state deduction pair.
It yields the ordinary arrangement, then every whole-dollar spouse allocation where permitted. A $30,000
deduction has 30,001 split allocations. P8b must score each group as one return, preserving the first-pass
SALT estimate, and select the lowest final combined tax. The iterator avoids assuming that equal taxable
incomes minimize a discontinuous published tax table. Larger itemized deductions increase enumeration cost;
integration may cache schedule lookups, but cannot drop allocations without proving equivalent outcomes.

Each split base has a unique `unitId`, its adult ID, separate filing status, `separateOnOneReturn = 1`,
`combinedAdjustedGrossIncome` and `combinedDeduction`. `creditOwner = 1` identifies the first unit and is zero
on the other. These are engine conventions for P8b/P6c: compute spouse schedule taxes separately, combine
them, and reconcile combined-return credits once using combined eligibility. Do not apply federal joint
credits or dependent claims twice, or treat the two units as two unrelated DC returns. P6a computes no credits.

## Contract gaps and assumptions

The issue has two scope comments and no additional numeric assumption decisions at implementation time.
Following the brief's common-case instruction, the following facts are explicit in `stateBaseCoverage`:

- Ordinary full-year private-sector wages only. No business/nonwage additions, special exclusions, blind
  allowance, dependent-taxpayer standard deduction, or other unrepresented eligibility facts.
- CTC or other-dependent flags attest to exemption eligibility; EITC qualification alone does not.
- Mortgage interest is already state-eligible acquisition-debt interest. Gifts are eligible current-year
  cash gifts without carryovers. NY gifts are assumed within its pre-TCJA AGI ceiling because that limit
  is absent from the collector's base parameters. CA's supplied cash-gift ceiling is enforced.
- NY IT-196 line 5 needs an uncapped income/general-sales-tax payment absent from P3's `StateBaseInput`.
  Optional `itemizedIncomeOrSalesTax` supplies it; omission assumes zero. P8b should provide the fixed
  preliminary payment estimate, or eligible general sales tax, even when federal deductions are standard.
  Capped `allowedSalt` cannot recover this fact. No income-tax payment is invented from federal liability.
- DC Calculation F uses the separate-filing threshold against combined D-40 AGI for separate filing on
  one return, followed by allocation of that one deduction in Calculation J. The source distinguishes
  separate filing but does not give a worked itemized same-return example; this interpretation is explicit.
- Whole-dollar form/worksheet amounts round half up before subtraction; specified NY ratios round to the
  supplied decimal count. Any one-dollar spouse wage-rounding reconciliation belongs to the first adult.

No entire rule was blocked. Regional coverage remains with #458–#462; schedule tax, recapture, credits,
local tax and combined-election selection remain with their assigned stages. Coverage does not extend to
older years or imply all 51 jurisdiction engines are implemented. The orchestrator owns any later backfill issue.

## Independent publications and calculations

Expectations were written from the publications and hand calculations below, not captured from engine output.

| Publication | Independent use |
| --- | --- |
| [FTB October 2026 Tax News](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html) | Published CA standards and CCPI; projected thresholds remain estimates |
| [Schedule CA instructions](https://www.ftb.ca.gov/forms/2025/2025-540-ca-instructions.html), Part II | Medical/gift rules and protected itemized reduction |
| [NY IT-2105 instructions](https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf), worksheet | NY standards and dependent exemptions |
| [Texas.gov taxes](https://www.texas.gov/business-taxes/taxes) | Verified absence of personal state income tax |
| [NY IT-196](https://www.tax.ny.gov/pdf/current_forms/it/it196_fill_in.pdf) and [instructions](https://www.tax.ny.gov/forms/current-forms/it/it196i.htm), lines 40–47 | Medical floor, reduction order, tax proration and high-income limitations |
| [DC 2026 notice](https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes) | DC standard deductions |
| [D-40 booklet](https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_D40_Book_082026_v1.pdf), pp. 20–21 | Calculation F, election matching and protected categories |
| [Schedule S](https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_Schedule_S_0002_030526.pdf), Calculation J | Spouse income ownership and free allocation of one combined deduction |

CA: $100,000 wages less $10,000 qualifying premium and $20,000 accepted traditional deferral gives $70,000
AGI; Roth payment changes neither AGI nor the $5,900 standard. With $45,000 property tax, $10,000 interest,
$8,000 gifts and $20,000 medical at $100,000 AGI, medical is $12,500 and deduction is $75,500.
At $260,878, the projected threshold excess is $100 and reduction $6. At $1 million, $10,000 medical is
protected and $20,000 property tax loses only its $16,000 cap, leaving $14,000. At threshold plus $25,
the $1.50 reduction rounds to $2 before subtracting, leaving $19,998.

NY: at $100,000, two eligible dependents subtract $2,000 after the $8,000 standard, leaving $90,000.
At $440,700 federal/NY AGI, medical $54,070 leaves $10,000. Add $20,000 property tax and $10,000 line-5
tax: total $40,000. Line 40 removes 3% of $100,000 = $3,000, below 80% of $30,000 subject deductions.
Worksheet 2 ratio is $3,000 / $30,000 = 0.1000; line 41 removes $9,000 tax, leaving line 45 $28,000.
The completed first phase removes $7,000, so deduction is $21,000 and taxable income $419,700.
At $500,000 with $100,000 property tax, line 40 removes $4,779; line 45 is $95,221. Worksheet 4 uses
0.5000 and a rounded quarter $23,805, adding $11,903 for a $35,708 adjustment and $59,513 deduction.
Above $1 million only half of eligible gifts remains; above $10 million only a quarter remains.

DC: two $70,000 wages and one $30,000 deduction yield joint taxable income $110,000. Allocate $15,000
each to get two $55,000 bases. The carried published table gives $3,177 each versus Calculation I's joint
$7,750; those $6,354/$7,750 amounts explain the issue comment, but P6a asserts bases only.
At $100,000 AGI, $50,000 property tax, $10,000 interest and $20,000 medical, remove federal allowed SALT,
restore uncapped property tax and retain $12,500 medical: DC deduction $72,500, taxable income $27,500.
At $400,000, $10,000 medical survives the reduction even when $5,000 property tax is fully eliminated.
At $200,010, the $0.50 reduction rounds to $1, leaving $19,999 from a $20,000 deduction.

Synthetic shape goldens isolate arithmetic, not any additional state's law: gross $100,000, accepted health
$10,000, traditional $20,000, Roth $4,000. Federal AGI is $70,000; adding health or traditional gives $80,000
or $90,000; adding both gives $100,000; a hypothetical Roth exclusion gives $66,000. A gross starting point
subtracts the accepted $30,000. A federal-taxable start retains $70,000 state AGI while starting taxable
income at $70,000 minus the published federal $16,100 standard = $53,900. The subtraction interface case
uses $100,000 minus $5,900 minus supplied $3,000 = $91,100; preliminary remains $94,100.

## Golden scope and verification mapping

All golden additions are new 2026 cases; existing golden files/inputs/assertions/tolerances are untouched.
`golden.json` adds 63 cases: CA 24 (61 asserted fields), TX 1 (5), NY 23 (65), DC 15 (54).
`shape-golden.json` adds eight synthetic cases and 32 asserted fields. These are selected expectations,
not engine snapshots. No before values exist for these new bases; no old results are changed.

| Rule path | Golden coverage |
| --- | --- |
| Standards, dependent exemptions, zero floor | All pilot statuses; CA below/at/above standard; NY dependents; TX no base |
| Wage conformity, additions, subtractions, taxable starting point | Pilot wage-conformity cases and eight synthetic shape cases |
| Independent CA/NY versus matched DC elections | Both CA election directions, NY state-only itemization, DC matched cases; illegal pairs rejected separately |
| Medical and gift boundaries, payroll-paid premiums | CA/NY medical floors; CA gift cap at/above; pre-tax versus after-tax premium cases |
| CA itemized reduction | Single threshold at/above, head/joint above, subject cap and protected medical, half-dollar rounding |
| NY IT-196 order and limits | Lines 40/41 proration including protected medical, subject cap, first-phase statuses, second-phase edges/midpoint, million/ten-million boundaries |
| DC Calculation F | Threshold at/above; uncapped property tax; protected medical; separate-return threshold; half-dollar rounding |
| DC Calculation J | Equal and unequal allocations, exact wage ownership, zero-income spouse and taxable floor, combined itemized deduction |
| P6d input and two-pass boundary | Synthetic final subtraction once; preliminary explicit zero |
| P6b handoff | CA/NY/DC taxable bases at a published bracket edge; no schedule or recapture calculation in this stage |

Several cases deliberately combine rules: the NY proration case combines medical protection, line 40,
line 41 and line 46, independently worked above; DC itemized combines federal components and uncapped property
tax, also worked above. Synthetic additions and final subtraction are isolated from statutory pilot rules.
Additional targeted tests cover unknown/missing data, registration collisions, illegal allocations and the
complete 30,001-allocation iterator without duplicating deductions, AGI or credit ownership.

Validation commands: `npm ci`, targeted P6a tests and full `npm run check`. The initial full run passed
13,261 tests, build and e2e inventory; Chromium launch required sandbox escalation for its macOS Mach port.
The final check runs after this note, including the added negative controls; its result is recorded in the PR.
