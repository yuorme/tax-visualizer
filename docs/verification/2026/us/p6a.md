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
3. A primary with filing alternatives registers `{ calculate, candidates }`. `calculate(context)` handles
   one explicitly requested arrangement and rejects illegal filing/allocation facts. `candidates(context)`
   supplies the complete legal iterable for that federal/state deduction pair, including ordinary filing.
   It may return two fixed groups, income-prorated groups, or a lazy allocation search, as its law requires.
   Validate eagerly before returning an iterable; coverage gaps must stay inside the public `Covered` result.
   No companion program or whole-dollar enumeration is required. A consumed companion maps to `"component"`.
   Exactly one primary must apply; duplicate registrations still fail immediately.
4. `createStateBaseCalculator(registry)` returns the ordinary calculator plus `.candidates(input, options?)`
   using that same registry. The production `stateBaseCandidates` is the production calculator's method.
   Test both direct filing and the complete candidate iterable with independently calculated expectations
   in the regional issue's owned test folder. Production registration requires no shared-file edits.
5. `verified-zero` is built into every calculator once. Regions leave it out of their exported mappings;
   they test each jurisdiction's sourced program through their own calculator and candidate iterator with
   `state: "no-deduction"`, expecting one zero base and no split filing or federal subtraction. Do not replace
   it or relax collision checks. P6a's six synthetic identity tests demonstrate shared dispatch, not validation
   of those jurisdictions' collector fixtures; the regional issues own that independent evidence.

Test-only modules in `tests/us/p6a/examples/` show Kentucky's fixed standard per spouse and Arkansas's
AGI-prorated itemization through this API. Neither module is imported by production. Each primary produces
exactly two groups without a companion. Their limited tax slices demonstrate extension mechanics; #459
still owns both complete regional rules, all supported elections and boundary cases.

CA/NY allow either supported state deduction independently of federal election. DC must match the federal
deduction type. No calculator silently substitutes the larger deduction: P8b chooses the combined-tax result.

## DC Schedule S and integration conventions

`options.filing = "separate-on-one-return"` activates Calculation J for an eligible federal joint unit.
`deductionAllocation` gives whole-dollar shares in adult order. Shares must be nonnegative and sum to the
single combined D-40 deduction. An omitted allocation provides equal shares as a convenience, never as an
assertion of optimality. Spouse AGI uses each worker's accepted federal wages, after that worker's exclusions.

`stateBaseCandidates(input, options?)` returns the primary rule's iterable for one federal/state deduction pair.
DC's provider yields the ordinary arrangement, then every permitted whole-dollar spouse allocation. A $30,000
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
  cash gifts without carryovers. NY §615(g) uses the current IRC §170 cash ceiling and charitable floor
  at every income, before either NY limitation branch. `options.federalData` supplies those already sourced
  shared federal parameters. NY itemization with positive gifts without federal data returns an explicit
  coverage gap at every income. P8b ([#429](https://github.com/yuorme/tax-visualizer/issues/429)) must pass
  the same year's federal dataset in both passes, under either federal election. CA's supplied cash-gift
  ceiling is enforced.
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
| [NY Tax Law §615(a), (g)](https://www.nysenate.gov/legislation/laws/TAX/615), [NY advisory opinion TSB-A-24(5)I](https://www.tax.ny.gov/pubs_and_bulls/advisory_opinions/income/24-5i.htm), [IRS Publication 505, Worksheet 2-5](https://www.irs.gov/publications/p505) | Current IRC charitable allowance at every NY income, before either limitation branch |
| [DC 2026 notice](https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes) | DC standard deductions |
| [D-40 booklet](https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_D40_Book_082026_v1.pdf), pp. 20–21 | Calculation F, election matching and protected categories |
| [Schedule S](https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_Schedule_S_0002_030526.pdf), Calculation J | Spouse income ownership and free allocation of one combined deduction |
| [KY 2026 standard announcement](https://revenue.ky.gov/News/Pages/Kentucky-DOR-Announces-2026-Standard-Deduction.aspx), [KY-1345](https://revenue.ky.gov/Software-Developer/Documents/TY2026%20E-File%20HandBook%20Publication%201345%20v1.0.pdf), [2025 Form 740](https://revenue.ky.gov/Forms/740%20%282025%29.pdf) | Published $3,360 standard and carried joint/separate filing shape for the test-only example |
| [Arkansas 2025 instructions](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf), AR3 lines 31–35 | Test-only AGI proration and whole-percent rounding before spouse deduction multiplication |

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
Above $1 million only half of the current IRC charitable allowance remains; above $10 million only a quarter.

Round-2 NY correction: §615(a)'s pre-TCJA rule does not replace §615(g)'s current IRC §170 allowance.
The federal dataset already sources the 2026 0.5% AGI floor and 60% cash ceiling. With $20,000 gifts and
$1,000,001 AGI, the allowance is $20,000 − $5,000.005, rounded to $15,000, then halved to $7,500;
taxable income is $992,501. At $10 million AGI the floor is $50,000: the same gifts allow $0, hence
$10 million taxable. At $10,000,001 AGI they also allow $0. The three previous deduction expectations
were $10,000, $10,000 and $5,000 respectively. These six changed deduction/taxable fields are an
independently verified correction, not a recapture. New at/above-floor cases use $50,000/$50,002 gifts
at $10 million AGI, allowing $0/$1 after NY's
half. With $100,000 gifts at $10,000,001, the allowance rounds to $50,000, then quarters to $12,500.
At $2 million AGI, gifts at/above the $1.2 million current cash ceiling allow $1.19 million after the
$10,000 floor, then $595,000 after NY's half, leaving $1,405,000 taxable.
Both federal standard and itemized elections are tested; the federal nonitemizer gift deduction and
federal §68 reduction are not substitutes for the IRC §170 allowance. IT-196 line 46 is absent from
`returnLines` above $1 million and through $100,000, following the instruction to leave it blank.

Round-3 NY correction: round 2 wrongly gated the current charitable allowance on the $1 million
threshold. Section 615(g)'s opening clause applies it to the charitable component at every income;
the threshold starts the additional NY percentage limit. The tax department's advisory opinion
TSB-A-24(5)I explicitly describes the IRC §170 allowance for a taxpayer below $1 million. The same
0.5% floor and 60% cash ceiling therefore apply before the ordinary IT-196 reduction path as well.

At $100,000 AGI, $5,000 gifts less the $500 floor leave $4,500 charitable allowance. Medical is
$20,000 − 10% × $100,000 = $10,000. Add $45,000 property tax and $10,000 mortgage interest: the deduction
is $69,500 and taxable income $30,500, replacing $70,000/$30,000. At exactly $1 million, $20,000 gifts
less the $5,000 floor leave $15,000. Add $10,000 property tax: line 40 subtracts the smaller of
3% × ($1,000,000 − $340,700) = $19,779 or 80% × $25,000 = $20,000. Line 45 is $5,221; line 46 is
round($5,221 × 50%) = $2,611. The deduction is $2,610 and taxable income $997,390, replacing
$5,110/$994,890. These four changed fields are independently verified rule corrections.

All ten existing NY gift goldens at `2ee0209` were checked. Only those two cases change; the other
eight already applied the allowance above $1 million and retain every expectation. Their floor,
cash-ceiling and percentage calculations are worked above. Five new ordinary-branch goldens use
$100,000 AGI: gifts $499/$500/$502 allow $0/$0/$2; gifts at/above the $60,000 cash ceiling allow
$60,000 − $500 = $59,500. With no other deductions the respective taxable incomes are $100,000,
$100,000, $99,998 and $40,500 for each ceiling case. Targeted tests cover both passes and both federal
elections, including missing required data. Line-46 presence tests cover $99,999/$100,000/$100,001:
only the last reports the zero line. Deduction/taxable amounts are unchanged by this reporting fix.
That round used only the universal blank-through boundary; #472 below adds Worksheet 3's status boundary.

NY rounding control: $440,734 AGI and $50,000 deductions ($30,000 line-5 tax plus $20,000 property tax)
give a rounded line-40 reduction of 3% × $100,034 = $3,001. Line 40 is $46,999. The line-41 ratio
$3,001 / $50,000 = 0.06002 rounds to 0.0600; subtract $28,200 at line 41, leaving $18,799 at line 45.
The rounded quarter is $4,700, so the final deduction is $14,099 and taxable income $426,635.
Omitting fourth-decimal rounding instead gives a $14,100 deduction. NY standard after federal
itemization is independently $100,000 − $8,000 = $92,000.

DC: two $70,000 wages and one $30,000 deduction yield joint taxable income $110,000. Allocate $15,000
each to get two $55,000 bases. The carried published table gives $3,177 each versus Calculation I's joint
$7,750; those $6,354/$7,750 amounts explain the issue comment, but P6a asserts bases only.
At $100,000 AGI, $50,000 property tax, $10,000 interest and $20,000 medical, remove federal allowed SALT,
restore uncapped property tax and retain $12,500 medical: DC deduction $72,500, taxable income $27,500.
At $400,000, $10,000 medical survives the reduction even when $5,000 property tax is fully eliminated.
At $200,010, the $0.50 reduction rounds to $1, leaving $19,999 from a $20,000 deduction.

Round-2 DC correction: with two $500,000 earners and only $10,000 income tax, federal §68 removes
$10,000 × 2/37 = $540.540541, leaving $9,459.459459. Calculation F subtracts $10,000 SALT, leaving
rounded line f of −$541 and protected line g of $0. Line m floors the unprotected balance after the
phaseout; line n then adds protected expenses. The deduction is $0 and joint taxable income $1 million;
Calculation J permits the $0/$0 deduction and two $500,000 bases. Adding $150,000 medical expenses
gives federal medical $150,000 − 7.5% × $1 million = $75,000. Federal deduction is
$85,000 × 35/37 = $80,405.405405; DC line f is $70,405 and line h is −$4,595. Line m again gives $0,
then line n restores $75,000. Joint taxable is $925,000; $37,500/$37,500 allocations give $462,500 each.
Both joint and split goldens cover the no-medical and protected-medical cases, and the public iterator
must remain complete. The result-changing floor is local to Calculation F; CA/NY reduction behavior stays intact.

Additional spouse controls: moving the $10,000 health exclusion and $20,000 traditional deferral to the
second $100,000 earner leaves that spouse's AGI $70,000 and the first spouse's $20,000. A $0/$30,000
allocation gives taxable $20,000/$40,000. Fractional wages $10,000.49/$20,000.49 round combined AGI to
$30,001 but separate lines to $10,000/$20,000, so the first receives the $1 reconciliation. With
$10,000.51/$20,000.51, the first instead loses $1. The goldens assert both outcomes and taxable floors.
Every allocation is also checked independently for $90,000/$10,000 and $100,000/$0 wage pairs.

Regional API examples: Kentucky uses one $3,360 deduction on $120,000 joint AGI, giving $116,640 taxable;
the separate group uses $3,360 for each $90,000/$30,000 spouse, giving $86,640/$26,640 taxable.
Arkansas's example has gross wages $90,000/$60,000, with $30,000 accepted exclusions on the second:
AGI is $90,000/$30,000. Eligible mortgage/property deductions total $30,000. AR3's first spouse share is
75%, so deductions are $22,500/$7,500 and taxable bases $67,500/$22,500. Joint taxable is $90,000.
The additional round-3 AR3 case has $80,000/$30,000 AGIs after the same second-spouse exclusions.
Line 33 rounds $80,000 / $110,000 = 72.727272…% to 73% before multiplying $30,000 at line 34.
Deductions are $21,900/$8,100; taxable bases are $58,100/$21,900, and joint taxable is $80,000.
This is a separate case; the existing exact-75% example is preserved. Removing whole-percent rounding
gives $21,818/$8,182, and the new golden fails on the first spouse's deduction. The mutation was
restored before validation, and the new case passes with the prescribed rounding.
These examples use the South Central collector's filing shapes at `89bcccffca9837c80d18a55f3b03a8ae8230ddb5`,
checked against the official publications above. New example metadata marks carried structural rules estimated.

Synthetic shape goldens isolate arithmetic, not any additional state's law: gross $100,000, accepted health
$10,000, traditional $20,000, Roth $4,000. Federal AGI is $70,000; adding health or traditional gives $80,000
or $90,000; adding both gives $100,000; a hypothetical Roth exclusion gives $66,000. A gross starting point
subtracts the accepted $30,000. A federal-taxable start retains $70,000 state AGI while starting taxable
income at $70,000 minus the published federal $16,100 standard = $53,900. The subtraction interface case
uses $100,000 minus $5,900 minus supplied $3,000 = $91,100; preliminary remains $94,100.

## Golden scope and verification mapping

Relative to the project's pre-P6a baseline, all cases are new for 2026. Relative to round-1 head `fa7d62e`,
five existing NY cases change (ten asserted fields), as independently explained above. Round 3 relative
to `2ee0209` changes two existing NY cases/four fields and adds NY five cases/15 fields plus one AR
example/eight fields. Every previous input, other expectation and assertion strictness is preserved.
No historical baseline or imported fixture changes. `golden.json` now has 82 cases: CA 24 (61 asserted
fields), TX 1 (5), NY 35 (105), DC 22 (84). Round 2's additions remain NY seven cases/25 fields and
DC seven cases/30 fields. `shape-golden.json` remains eight synthetic cases/32 fields.
`regional-golden.json` now has three test-only examples with 24 fields across six candidate groups.
These are selected independent expectations, not engine snapshots.

| Rule path | Golden coverage |
| --- | --- |
| Standards, dependent exemptions, zero floor | All pilot statuses; CA below/at/above standard; NY dependents; TX no base |
| Wage conformity, additions, subtractions, taxable starting point | Pilot wage-conformity cases and eight synthetic shape cases |
| Independent CA/NY versus matched DC elections | Both CA/NY election directions; NY current charitable allowance under either federal election; DC matched cases and rejected illegal pairs |
| Medical and gift boundaries, payroll-paid premiums | CA/NY medical floors; CA gift cap; NY current floor/cash ceiling in ordinary and high-income paths; pre-tax versus after-tax premiums |
| CA itemized reduction | Single threshold at/above, head/joint above, subject cap and protected medical, half-dollar rounding |
| NY IT-196 order and limits | Lines 40/41 proration including a result-changing fourth-decimal ratio; charitable allowance before both branches, including exactly $1 million; line-46 omissions through $100,000, below each Worksheet 3 threshold and above $1 million |
| DC Calculation F | Existing thresholds and property/medical cases; federal §68 negative unprotected balances, with/without protected medical in joint and split goldens |
| DC Calculation J | Both spouses' exclusions, both directions of wage reconciliation, per-candidate asymmetric and zero taxable floors, combined itemized deduction |
| Regional filing/allocation API | Test-only KY fixed deductions and AR AGI-prorated deductions, including fractional-share rounding; two groups each, no companion; direct illegal shares rejected |
| P6d input and two-pass boundary | Synthetic final subtraction once; preliminary explicit zero |
| P6b handoff | CA/NY/DC taxable bases at a published bracket edge; no schedule or recapture calculation in this stage |

Several cases deliberately combine rules: the NY proration case combines medical protection, line 40,
line 41 and line 46, independently worked above; DC itemized combines federal components and uncapped property
tax, also worked above. Synthetic additions and final subtraction are isolated from statutory pilot rules.
Additional targeted tests cover unknown/missing data, registration collisions, illegal allocations and the
complete 30,001-allocation iterator without duplicating deductions, AGI or credit ownership.

Round-3 validation: dependencies retain the exact `npm ci` pins used in round 2. Targeted P6a tests,
typecheck and scoped Biome checks pass. The golden audit compares old cases against `2ee0209`, permits
exactly the two newly verified NY corrections, and confirms all old inputs and unrelated expectations
are unchanged. The AR whole-percent mutation is caught. Full `npm run check` runs after this note;
the result is recorded in the PR. Earlier browser checks required macOS Mach-port sandbox escalation.

## Issue #472: federal AMT handoff and NY Worksheet 3 reporting

P6a now forwards P5's `alternativeMinimumTax`, `additionalLines.alternativeMinimumTaxableIncome`,
`additionalLines.amtExemption` and `additionalLines.tentativeMinimumTax` under the four `federal*` keys
listed in #472. `makeBase` selects the named preliminary/final federal result once and forwards its values
without rounding. Four targeted tests each cover explicit zero and a distinct fractional sentinel in both
passes, through the direct calculator and candidate API. Sentinels test the interface, not statutory amounts.
No amounts, rates, thresholds, data files or federal calculations change.

The end-to-end golden loads the existing P6a Northeast and P6b stage projections with the production loader,
combines CT's base and schedule datasets in memory, and runs P5 → P6a → P6b. No federal return line or state
base is supplied to the schedule by the test. Both projections retain their original sources and estimates.

Independent federal calculation: head-of-household wages and AGI are $240,000, with $50,000 estimated
income-tax payments and no other deductions. [IRS Rev. Proc. 2025-32][p472-irs], §4.01 and §4.10, supplies
the 2026 ordinary brackets and $90,100 AMT exemption. The existing 2026 $40,400 SALT cap is unreduced
at this income ([IRS Publication 505][p472-salt]), so taxable income is $199,600. The ordinary bracket pieces are
$1,770 + $5,970 + $8,415 + $22,536 = $38,691. [IRC §55][p472-amt] applies 26% below the post-exemption
rate boundary: AMTI is $240,000 because SALT is disallowed, and tentative minimum tax is
($240,000 − $90,100) × 26% = $38,974. Federal AMT is therefore $283. The golden independently asserts
all four forwarded figures and the federal regular tax.

CT's [2026 estimated-payment instructions][p472-ct-es], Tax Calculation Schedule and Tables A–D, give no
remaining head-of-household exemption at this income. P6a therefore yields $240,000 taxable income.
Regular schedule tax is $7,600 + 6% × ($240,000 − $160,000) = $12,400. The maximum rate addback is $400;
Table D recapture at exactly $240,000 is $360, yielding $13,160 regular tax. With no CT AMTI modifications,
[CT-6251][p472-ct-amt], lines 12–21, uses the federal tentative amount: min(19% × $38,974,
5.5% × $240,000) = min($7,405.06, $13,200), rounded to $7,405. Additional CT AMT is $0, leaving total
$13,160. Positive federal AMT exercises CT's filing gate and both forwarded AMTI/TMT inputs; the CT
tentative line is asserted even though additional CT tax is zero. The CT AMT rule remains the existing
estimated carry-forward from 2025, rather than a newly verified final 2026 form.

NY's [IT-196 instructions][p472-ny], line 46 and Worksheet 3 lines 2–3, leave line 46 blank through
$100,000 for every status and also strictly below $150,000 head-of-household / $200,000 joint. Equality
at the latter two thresholds continues the worksheet and reports zero. The earlier universal-only rule
wrongly emitted zero at $149,999/$199,999; only presence changes, not deduction or taxable income.
The existing data supplies every threshold. The single-status $100,000 equality remains blank under the
universal instruction, as the existing targeted test asserts.

Eight new NY goldens use only $20,000 property tax: below, at, $1 above and $5 above each status threshold.
Line 40 has no reduction and line 41 has no income-tax deduction, so line 45 is $20,000. Below/at/$1 above,
the deduction is $20,000: at $1 above, 1/50,000 rounds to 0.0000. At $5 above, the ratio is 0.0001 and the
rounded quarter of line 45 is $5,000, giving line 46 round($0.50) = $1 and deduction $19,999.
Subtract these deductions from AGI for each taxable expectation; both passes are tested.

`followup-golden.json` adds nine independent cases: CT one case/14 base-and-schedule expectations and
NY eight cases/24 expectations, including absent-line sentinels. Existing golden files, inputs and
expectations are unchanged. The CT case maps to all four forwarding paths and the P6b handoff; the NY
cases map to both status boundaries, equality, and the first result-changing ratio step. The unchanged
single-status and high-income tests preserve the other omission paths. Against the original producer, the
four forwarding tests and both below-threshold NY tests fail; restored implementation passes all 123 P6a
tests. Full validation is reported in the PR.

[p472-irs]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[p472-salt]: https://www.irs.gov/publications/p505
[p472-amt]: https://uscode.house.gov/us/usc/119-134/t26/s55/
[p472-ct-es]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct1040es-flat0126.pdf
[p472-ct-amt]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct-6251_1225.pdf
[p472-ny]: https://www.tax.ny.gov/forms/current-forms/it/it196i.htm
