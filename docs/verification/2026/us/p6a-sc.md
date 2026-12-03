# P6a-sc: South Central state bases and deductions

Issue [#459](https://github.com/yuorme/tax-visualizer/issues/459), **2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Implements AL, AR, KY, LA, MS and OK, plus TN's evidenced inapplicable base. TX remains with the pilot.
Only `regions/sc/`, `tests/us/p6a-sc/` and this note change. No production data, shared formulas, historical
goldens, schedules, credits, federal-subtraction rules or UI change. P6d supplies AL's subtraction separately.
The repository's existing Canadian scope remains unchanged; US launch limits remain in `docs/us-scoping.md`.

## Inputs and inventory

`inputs/imports.json` records original paths, full commits, original/fixture hashes and parsed-base hashes.
The seven state bases come from collector #443 at `89bcccffca9837c80d18a55f3b03a8ae8230ddb5`.
Their `incomeTax.base` values are retained exactly as parsed; unrelated sections explicitly report missing.
Federal data is byte-identical to the exercised P5 pilot at `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`.
Only referenced source records from that pilot and `tests/us/p4-sc/sources.yaml` at the collector commit remain.
Production `loadYear` validates the fixtures. Tests check hashes, all seven jurisdictions and the exact program
inventory, then exercise the regional calculator and production dispatch in preliminary and final passes.
Collector estimate flags remain intact: carried 2025 resident-form shapes do not become final 2026 rules here.

| Collector program | Implemented launch slice and limits |
| --- | --- |
| `al-sliding-standard-or-itemized` | Stepped standard, exemptions excluding foster children, 4% medical floor, property cap/phaseout, FICA and occupational taxes; ordinary Head of Family applicants use explicit household assumptions, with narrow unsettled-fact gaps |
| `ar-deduction-election` | Standards capped at each filer's AGI, 10% medical floor, property/mortgage/gifts, joint or combined separate filing, AR3 whole-percent AGI proration |
| `ky-deduction-election` | One joint standard or one per spouse, mortgage/gifts itemization, combined Schedule A income shares; both spouses must have income for combined separate filing |
| `la-standard-plus-excess-medical` | State standard always, plus federal Schedule A medical exceeding the federal standard only under federal itemization |
| `ms-resident-base` | State status from residence facts, standards/exemptions and dependents, independent itemization with high-income limitation, joint or combined separate calculations with signed-column reconciliation |
| `ok-resident-base` | Mandatory federal/state election match, personal/dependent exemptions, excluded income/sales taxes, capped ordinary itemization with protected medical/gifts |
| TN inapplicable base | Built-in verified zero, no deduction election, split filing or federal subtraction; supported by the collector's Hall-tax repeal and constitution sources |

No whole program is blocked. Special adjustments, investment interest, casualty/gambling deductions, business
income, blind/dependent-taxpayer facts, special school, tip/overtime/vehicle-loan and other narrow entitlements
remain outside the represented wage-household facts. AL/AR/KY charitable ceilings, floors, special gift types
and carryovers are not parameterized by the collector: gifts supplied to these rules must already be allowable
state contributions. This is a coverage limit, not a claim that their full charitable rules are implemented.
P3 has no standalone federal married-separate unit; the state separate statuses are used by combined filings.
An AR standalone itemized call is rejected because AR3 needs the absent spouse's AGI and deductions.

## Contract assumptions and filing handoff

Following #423's scope and the brief's common-case instruction:

- Accepted Section 125/traditional deferrals reduce wages, Roth payments do not. No special nonwage adjustments.
- Mortgage interest is already eligible principal-residence acquisition interest. CTC/other-dependent flags
  attest to unrepresented state dependent requirements, including Alabama support. They do not override explicit
  foster-child, residence or unresolved `other` relationship facts. EITC qualification alone does not create
  a dependent exemption. AL excludes
  foster children from exemptions and Head of Family qualification. AL tests its qualifying person separately:
  a resident child need not earn a dependent exemption, while a resident sibling must be a dependent.
  Round 5 restores the ordinary applicant assumptions: the sole adult is unmarried or legally separated,
  is not a surviving spouse, and paid over half the cost of the shared home. Dependent children qualify
  whether married or unmarried. Assume an ordinary minor child is unmarried. For an unclaimed adult child,
  the ordinary unmarried/other-parent attestation needs that child's own EITC flag on the eligible head
  application. Another person's federal qualification cannot establish it. Alabama relationship/residence facts still
  decide qualification. An applicant without supplied people retains the common-case head attestation,
  without an extra dependent exemption. Ordinary federal-single elections retain single filing, except that
  a resident nondependent child may establish state-only eligibility and reports an unsettled-fact gap.
  Assume an ordinary full year of life, including for full-year residents, absent birth/death evidence;
  short/zero residence of an older person is not evidence of death. A newborn's unknown lifetime residence
  still reports a gap. An `other` dependent needs its precise relationship before any exemption or filing-status
  return, including federal single/joint units and full-year residence;
  a parent's separately maintained home also needs upkeep facts outside the shared-home assumption.
  MS requires a dependent in the home for the full calendar year; zero or eleven months does not qualify.
  A federal single unit with a full-year resident dependent reports unknown household maintenance rather than
  assuming state single or head status. State status is passed downstream without changing the federal filing unit.
- AL FICA paid equals employee liability after refunded excess; additional Medicare withheld equals liability.
  Reuse P5's payroll calculator with `options.federalData`, including its per-worker Social Security ceiling.
  Local occupational payments equal gross wages times the supplied county/city percentages. Actual W-2 amounts,
  withholding differences and unequal refund timing are absent from P3. Missing required inputs report gaps.
- KY uses its permitted combined Schedule A income-share method; payment ownership is unavailable.
  Calculate each income ratio at full precision and round each spouse's multiplication line to dollars.
  Actual-payment alternatives
  require new ownership facts and are a coverage limit, not arbitrary reallocations the optimizer may invent.
- MS carries its Schedule A worksheet using current sourced federal component limits and the corresponding
  federal section 68 limitation, as regulation 35.III.2.11.103 requires. Income/sales payments are excluded before
  the property cap. State itemization works under either federal election and requires `options.federalData`.
- OK starts with the supplied federal Schedule A deduction, removes included income/sales tax using
  `min(itemizedIncomeOrSalesTax, allowedSalt)`, separates the supplied medical/gift components and caps the
  nonnegative remainder. If that remainder exceeds the cap, line 11 restores protected components after the cap.
  Otherwise line 11 carries line 3, preserving federal section 68's reduction of the deduction.
  The payment option defaults to zero, as in the shared NY API. P8b must supply its fixed preliminary payment
  estimate. The preliminary income-tax election includes zero income tax, so excludes none; the sales-tax
  election still excludes its included sales tax in either pass. Under a binding SALT cap, this convention assigns the
  excluded income/sales tax first; exact alternative attribution is not represented by P3.
- Form amounts round to whole dollars, half up. Spouse AGI belongs to the actual worker after accepted
  exclusions. KY and MS allocate the joint AGI rounding difference to the first adult. AR uses separate state columns.

AR and KY expose their ordinary group and one prescribed split group. KY's split standard totals two standards;
AR's reported standard is capped at each filer's AGI, including each split column. Invalid direct allocations
fail; neither uses free deduction enumeration.
KY/MS combined separate filing requires positive wage income for both spouses. AR permits a zero spouse;
negative income is outside the launch wage model. Each split base has a unique unit/adult ID, separate status,
`separateOnOneReturn`, combined AGI/deduction/exemptions, and one `creditOwner`, following the pilot convention.
Combined credits must be reconciled once by P6c/P8b. These rules perform no tax/credit optimization.

MS candidates include the joint group, then every whole-dollar first-spouse combined offset from zero through
`D + E`. For a first offset `x`, assign first deduction `min(x, D)` and first exemption `x - min(x, D)`;
the second receives both remainders. All shares are legal, nonnegative and conserved. Any lawful decomposition
has the same taxable bases as the canonical decomposition with the same `x`, because taxable income depends
only on the sum of deduction and exemption. MS line 17 combines signed columns if either is negative before
flooring, placing any positive combined net in Column A and zero in Column B. This applies to direct calculations
and every candidate. Thus every taxable-income vector is represented without the equivalent Cartesian product.
Schedule scoring must treat each group as one combined return. Credit eligibility
must use the combined facts, not reinterpret the canonical exemption share as dependent ownership.
The iterable is reusable and validates eagerly. One-earner MS units expose only joint filing.

A direct MS split defaults to equal exemptions and equal deductions unless deduction shares are supplied.
P8b consumes the returned candidate bases directly; no additional exemption-allocation option is needed.

## Independent sources and calculations

Expectations were written from official publications and hand arithmetic, never captured from engine output.
No matching complete 2026 worked base examples were identified; published tables/form line instructions supply
the independent parameters and operations. These primary sources were checked directly:

- [AL January 2026 withholding booklet](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf),
  annual standard tables, and [Form 40 booklet](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf),
  exemptions and Schedule A. The IRS SALT worksheet/law records in the fixture source index supply 2026 limits.
  Round 2 also checks [AL dependent eligibility](https://www.revenue.alabama.gov/individual-corporate/alabama-dependents/)
  and the [Head of Family FAQ](https://www.revenue.alabama.gov/faqs/is-the-head-of-family-filing-status-in-alabama-the-same-as-the-head-of-household-filing-status-for-federal-purposes/).
  Round 3 checks the full [filing-status tests](https://www.revenue.alabama.gov/individual-corporate/filing-statuses-for-individual-tax-returns/),
  including the child/dependent distinction and the separate parent-home test.
- [AR 2026 estimated-tax worksheet](https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf)
  and [2025 resident instructions](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf),
  filing statuses and AR3 lines 31–35, including explicit whole-percent rounding at line 33.
- [KY-1345 for 2026](https://revenue.ky.gov/Software-Developer/Documents/TY2026%20E-File%20HandBook%20Publication%201345%20v1.0.pdf),
  [Form 740](https://revenue.ky.gov/Forms/740%20%282025%29.pdf), and
  [KY Schedule A](https://revenue.ky.gov/Forms/740%20Schedule%20A%20%282025%29.pdf), lines 16–20 and spouse instructions.
- [LA RIB 26-019](https://dam.ldr.la.gov/lawspolicies/RIB%2026-019.pdf), published 2026 standards, and
  [IT-540 instructions](https://dam.ldr.la.gov/taxforms/IT540i-WEB-2025-Revised-7-26.pdf), lines 8–10.
- [MS resident instructions](https://www.dor.ms.gov/sites/default/files/tax-forms/individual/80100251%202.pdf),
  pp. 5–7 and Schedule A pp. 15–16: free spouse allocation and component worksheet, even after federal standard.
  [Regulation 35.III.2.11.103](https://www.sos.ms.gov/adminsearch/ACCode/00000158c.pdf#page=20)
  requires the corresponding federal AGI itemized limitation.
- [OK 2026 Form 511 instructions](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-Pkt-26.pdf),
  lines 10–11, and [Schedule 511-D](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-26Grid.pdf#page=5),
  lines 1–11. TN and IRS primary publications are retained in `inputs/2026/sources.yaml`.

AL standard: below $26,000, a single taxpayer gets $3,000; at $26,000–$26,499 the first $25 reduction gives
$2,975; at $26,500 the second gives $2,950. At $35,499 it is $2,525; at $35,500 the $2,500 floor applies.
Head/joint at $26,000 get $5,200 − $135 = $5,065 and $8,500 − $175 = $8,325. Personal exemptions are
$1,500 single and $3,000 head/joint. One dependent adds $1,000 through $50,000 AGI, $500 through $100,000,
then $300. For example $50,001 − $2,500 − ($1,500 + $500) = $45,501 taxable.

AL itemization at $100,000: FICA = $6,200 + $1,450 = $7,650; local 1.5% = $1,500; property capped at
$40,400; medical $20,000 − 4% × $100,000 = $16,000; mortgage $10,000; gifts $5,000. Total $80,550;
taxable $100,000 − $80,550 − $1,500 = $17,950. At $505,000, FICA is $184,500 × 6.2% + $505,000 ×
1.45% + $305,000 × 0.9% = $21,506.50, rounded $21,507. Property remains $40,400. At $505,100 it
falls $30 to $40,370; FICA rounds $21,509. At $606,333/$606,334 the property result rounds/floors to
$10,000. At the latter FICA rounds $23,888, giving deduction $33,888 and taxable $570,946.
Medical $4,000/$4,001 at $100,000 AGI allows $0/$1. Supplied final federal subtraction $3,000 reduces
$100,000 − $2,500 − $1,500 once to $93,000; the preliminary counterpart remains $96,000.

AR standards: $2,470 single/head, $4,940 joint, or $2,470 per combined spouse. With $100,000 AGI,
$20,000 medical allows $10,000; add property $20,000, mortgage $10,000 and gifts $5,000 to get $45,000.
At medical $10,000/$10,001 the deduction is $0/$1. With spouse AGIs $80,000/$30,000 after second-worker
health $10,000 and deferral $20,000, AR3 rounds 72.727…% to 73% before multiplying $30,000 deductions.
The shares $21,900/$8,100 produce taxable $58,100/$21,900. No whole-percent rounding would wrongly give
$21,818/$8,182. A $1,000/$0 spouse pair reports capped separate standards of $1,000/$0, leaving zero taxable.

KY standards: $120,000 joint AGI less one $3,360 gives $116,640. Separate $90,000/$30,000 spouses
each deduct $3,360, leaving $86,640/$26,640. Itemized mortgage $10,000 plus gifts $5,000 gives $15,000;
property/medical are excluded. For $80,000/$30,000 spouse AGIs the income-share method gives
round($15,000 × 80/110) = $10,909 and round($15,000 × 30/110) = $4,091, giving taxable $69,091/$25,909.
Fractional wages $10,000.49/$20,000.49 round combined to $30,001; first spouse gets the $1 reconciliation.
Wages $10,000.51/$20,000.51 round combined to $30,001; first spouse loses $1. Both directions have goldens.

LA standards are $12,838 single and $25,676 head/joint. At $100,000 AGI, federal medical expenses
$23,599/$23,600/$23,601 allow $16,099/$16,100/$16,101 after the 7.5% floor. Subtract the federal single
standard $16,100: excess $0/$0/$1, added to the state standard. Federal standard election permits no
excess-medical deduction. For head status, $40,000 medical less $7,500 less federal standard $24,150
gives $8,350 excess; deduction $34,026 and taxable $65,974. Mortgage/gifts never increase the LA standard.

MS standards/exemptions: single $2,300/$6,000; head $3,400/$8,000; joint $4,600/$12,000; dependents add
$1,500 each. Joint $120,000 with one dependent leaves $101,900. Default split halves the $18,100 total
offset: $9,050 each. Canonical first offsets $0/$4,600/$4,601/$18,100 give first taxable
$90,000/$85,400/$85,399/$71,900 and second $11,900/$16,500/$16,501/$30,000. The iterator has 18,102
groups: one joint plus 18,101 split offsets. Tests check every offset independently, including low-income floors.
For itemization at $120,000 AGI, $30,000 medical allows $21,000; gifts $6,000 allow $5,400; property
$5,000 and mortgage $10,000 give deduction $41,400 and exemption $12,000. First offset $40,000 gives
deduction/exemption $40,000/$0; the second gets $1,400/$12,000. Taxable incomes are $50,000/$16,600.
At $100,000 AGI, property $45,000 caps to $40,400; mortgage $10,000, medical $20,000 − $7,500 = $12,500,
and gifts $5,000 − $500 = $4,500 give itemization $67,400. Gift floor $500/$501 allows $0/$1; gifts at
or above the $60,000 cash ceiling allow $59,500. Property at/above $40,400 caps there; $505,100 AGI
reduces the cap to $40,370. These are component calculations, independent of the elected federal deduction.

OK standards: single/head/joint $6,350/$9,350/$12,700. Each adult and eligible dependent exempts $1,000.
At $100,000 AGI, ordinary mortgage deductions $16,999/$17,000/$17,001 test the $17,000 cap boundary.
With mortgage $20,000, property $10,000, medical $20,000 and gifts $5,000, federal medical/gift components
are $12,500/$4,500. Remove the separate $2,000 income tax payment; ordinary itemization $30,000 caps to
$17,000, then protected amounts give $34,000. Taxable is $100,000 − $34,000 − $1,000 = $65,000.
With property $3,000, mortgage $10,000 and sales tax $4,000, remove sales tax to get deduction $13,000.
An income-tax-only Schedule A removes all included capped tax and leaves zero deduction. Preliminary income-tax
cases exclude zero income tax; the protected-cap case still deducts $34,000 in both passes.

All six taxable-state conformity goldens start with wages $100,000, accepted health $10,000, traditional
deferral $20,000 and Roth $4,000: AGI $70,000, additions/subtractions zero. Subtract each sourced state
standard/exemption to get the recorded taxable amount. After-tax premiums enter medical expenses once;
pre-tax premiums reduce wages and never also enter medical. Targeted AR calculations distinguish the two.

## Round-2 independent corrections and mutation cases

Review [7363111657](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7363111657) found six blocking
issues and two should-fix items at `fa205e2`. All are accepted; there is no dispute.

MS signed columns: at $30,000/$1,000 wages the standard/exemption offset totals $4,600 + $12,000 = $16,600.
The first canonical split allocates all offsets to the second spouse: signed amounts $30,000/−$15,600.
Line 17 combines them to $14,400, taxed in Column A; Column B is zero. A direct $0/$4,600 deduction split
with equal $6,000 exemptions has signed $24,000/−$9,600 and the same $14,400/$0 result. Reversing the
income/offset ownership still puts $14,400 in Column A, as instructed. Both-negative columns give zero.
The exhaustive iterator assertions now test this reconciliation, including both negative-column directions.

MS/OK high income: $1 million AGI and $42,000 cash gifts allow $42,000 − $5,000 = $37,000 before section 68.
The 2026 federal single threshold is $640,600. The reduction is min($37,000, $359,400) × 2/37 = $2,000;
deduction is $35,000. MS exempts $6,000, leaving $959,000; OK exempts $1,000, leaving $964,000.
MS gives the same result after federal standard or itemized elections. OK Schedule D line 6 is −$2,000,
so its cap does not bind and line 11 copies line 3's $35,000, rather than restoring $37,000 of gifts.
At exactly $640,600, gifts after the floor are $38,797 and reduction zero. At $640,637 the rounded gift
allowance remains $38,797; the $37 threshold excess limits reduction to $2, giving $38,795. These threshold
cases leave MS taxable $595,803/$595,842 and OK taxable $600,803/$600,842. The new MS joint/split test
also verifies the limited $35,000 deduction under all three federal elections in both passes.

OK preliminary property: property $3,000 plus interest $10,000 gives $13,000 before any income-tax estimate.
In the preliminary income-tax election, line 2 removes $0. In the final pass, federal itemization includes the
$4,000 payment estimate and line 2 removes that $4,000: state deduction remains $13,000, taxable $86,000.
Sales-tax elections still include and remove sales tax in both passes. The existing protected-cap golden keeps
its final expectations; its explicit preliminary expectations change excluded tax $2,000 → $0, retaining deduction
$34,000, taxable $65,000, medical $12,500, charity $4,500 and capped itemization $17,000.

AR exact-half tie: whole-dollar first AGI $57,000 × 100 / $200,000 = 28.5 exactly. AR3 rounds to 29% before
multiplying $30,000 deductions, yielding $8,700/$21,300 and taxable $48,300/$121,700. Multiplication before
division avoids binary floating-point conversion of 0.285 to 28.499999… . The below-half mutation control
uses $56,800/$143,200: 28.4% rounds to 28%, deductions $8,400/$21,600 and taxable $48,400/$121,600.
Always rounding up would wrongly give $8,700/$21,300 in that control. AR instructions line 27 cap each
standard at column AGI: the existing $1,000/$0 case changes reported deductions $2,470/$2,470 → $1,000/$0;
taxable values stay zero. New single cases below/at/above $2,470 independently test the same cap.

AL foster children: at $50,000, the sole foster child adds no exemption and cannot establish Head of Family.
Use single standard $2,500 and personal exemption $1,500: taxable $46,000. The previous federal-head result
would exempt $4,000 and leave $43,500. A mixed foster/qualifying-child household still qualifies for Head of
Family, exempts $3,000 + $1,000 = $4,000 and leaves $43,500. At $26,000, the foster-only federal-head case
uses the single standard $2,975, exemption $1,500 and taxable $21,525, testing status-sensitive standard lookup.

MS residence: a dependent parent elsewhere (zero months), or only eleven months in the household, does not
establish Head of Family. At $50,000, single standard $2,300 plus exemption $6,000 + $1,500 leaves $40,200,
instead of the former $37,100. Twelve months preserves head standard $3,400 and exemptions $8,000 + $1,500,
leaving $37,100. These cases retain the federal head election and assert the distinct downstream state status.

Other surviving-mutation controls: AL gross wages $100,000 with health $10,000/traditional $20,000 gives
AGI $70,000, but occupational payments remain $100,000 × 1.5% = $1,500. FICA uses $90,000 × 7.65% = $6,885;
deduction $8,385 and personal exemption $1,500 leave $60,115. MS at $1 million with property paid $20,000
uses the $10,000 SALT minimum. Section 68 reduces $10,000 by round($10,000 × 2/37) = $541: deduction $9,459
and taxable $984,541 after $6,000 exemption. OK's tax-first estimate with property/income payments $30,000 each
caps federal SALT at $40,400, attributes $30,000 to excluded income tax, and leaves $10,400 deduction, taxable
$88,600. Preliminary income tax is zero, so property $30,000 hits the ordinary state cap: deduction $17,000,
taxable $82,000. Property-first attribution would wrongly give $17,000 in the final pass.

## Round-3 qualifying persons, threshold and dollar rounding

Review [7363871905](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7363871905) found one blocking,
two should-fix and one minor issue at `11edd40`. All are accepted; there is no disputed finding.

At round 3, AL's ordinary Head of Family Test 2 residence check required more than six months.
An unmarried child need not be the taxpayer's dependent; other qualifying relatives must be dependents.
Thus the custodial parent at $26,000 whose resident child is claimed by the other parent has no dependent
exemption but receives head standard $5,065 and personal exemption $3,000: taxable $17,935.
The former exemption-based status test incorrectly gave single taxable $21,525. A resident foster child cannot
qualify; a dependent sibling living elsewhere earns the $1,000 exemption but cannot supply Test 2 residence.
Single standard $2,975 and exemptions $1,500 + $1,000 leave $20,525, rather than head taxable $16,935.
Companion controls put the unclaimed child in the home for six months (single taxable $21,525) and seven
months (head taxable $17,935). Moving the dependent sibling into the home gives head exemptions $4,000
and taxable $16,935. Test 1 can cover a dependent parent's separately maintained home, but P3's `other`
relationship does not identify a parent or that maintenance: a separate golden asserts the explicit coverage gap.
Round 4 temporarily replaced these numeric results with gaps; round 5 restores them under corrected assumptions.

MS instructions allow a federally dependent unrelated adult to qualify for state Head of Family when the
taxpayer maintains their full-year shared home. [IRS Publication 501](https://www.irs.gov/publications/p501)
Table 4 and Example 3 explain why that person need not qualify the taxpayer for federal head status.
If maintenance were known, $50,000 − $3,400 − ($8,000 + $1,500) would give $37,100 state taxable.
P3 has no household-maintenance fact; dependent support is not the same test. The permitted gap alternative
therefore reports `filingUnit.headOfFamilyMaintenance` for the federal-single/full-year-dependent case.
Direct and candidate calculations, regional and production dispatch, assert that gap in both passes.
Zero- and eleven-month controls remain single: $50,000 − $2,300 − $7,500 = $40,200.

MS joint threshold: $700,000 wages and $42,000 gifts allow $42,000 − (0.5% × $700,000) = $38,500.
The joint 37% bracket begins at $768,700, per [Revenue Procedure 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf).
There is no threshold excess, hence no [section 68](https://uscode.house.gov/us/usc/119-118/t26/s68/) reduction.
Joint exemptions $12,000 leave $700,000 − $38,500 − $12,000 = $649,500 taxable. The existing formula is correct;
the new control kills the single-threshold substitution ($640,600), which would incorrectly reduce $38,500 by
round($38,500 × 2/37) = $2,081, giving deduction $36,419 and taxable $651,581.

AR3 first rounds $57,000 × 100 / $200,000 = 28.5 to integer 29, then multiplies the deduction amount.
With $5,750 itemization, round($5,750 × 29 / 100) = round($1,667.50) = $1,668; the remainder is $4,082.
Taxable columns are $57,000 − $1,668 = $55,332 and $143,000 − $4,082 = $138,918.
Converting 29% to a floating fraction before multiplication instead gave $1,667/$4,083; keeping integer
percentage multiplication first removes that error without changing the existing $8,700/$21,300 case.

## Round-4 Alabama source recalculation

Review [7364563140](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7364563140) identifies the
birth-year regression, the federal-single adult-child shortcut and missing relationship controls at `693450d`.
The round-4 orchestrator required Alabama's published tests without the ordinary applicant attestation.
Round 5 supersedes that coverage decision, restoring the documented assumptions below.
[ALDOR's filing-status rules](https://www.revenue.alabama.gov/individual-corporate/filing-statuses-for-individual-tax-returns/)
require an unmarried or legally separated filer who is not a surviving spouse. Test 1 requires a dependent
parent and maintenance of that parent's main home throughout the year. Test 2 requires maintenance of the
shared home and either an unmarried child/descendant/stepchild, a dependent married child (including the stated
other-parent exception), or a dependent relative. Foster children are excluded. Birth or death during the year
replaces ordinary residence duration with residence for the entire part of the year the person was alive.
Household support and home-maintenance costs are distinct tests; federal eligibility does not establish these
Alabama facts for a particular person. The contract has no birth/death dates, maintenance or child marital facts.

Independent arithmetic uses the [January 2026 booklet, printed p. 8](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf#page=9)
and [ALDOR's dependent rules](https://www.revenue.alabama.gov/individual-corporate/alabama-dependents/).
At $26,000 AGI the head standard is $5,200 − $135 = $5,065; the single standard is $3,000 − $25 = $2,975.
The head personal exemption is $3,000 versus $1,500 for single, and each supported dependent adds $1,000.
Thus a qualifying newborn, stepchild or grandchild gives $26,000 − $5,065 − ($3,000 + $1,000) = $16,935.
The newborn's two months in the home do not prove or disprove residence for the child's entire lifetime.
For the adult-child case both dependent-credit flags are false: conditional head taxable is
$26,000 − $5,065 − $3,000 = $17,935, rather than single taxable $26,000 − $2,975 − $1,500 = $21,525.
[IRS Publication 501, Qualifying Person Example 2](https://www.irs.gov/publications/p501#en_US_2025_publink1000220823)
explains why the unmarried adult child's age and income can prevent federal head status. Alabama's unmarried
child path has no dependency requirement, so those federal facts cannot reject state eligibility.
A federally qualifying foster child plus a resident nondependent sibling supplies neither an Alabama
qualifying person nor a dependent exemption: $26,000 − $2,975 − $1,500 = $21,525.

At `c393aee`, the round-4 implementation turned every potential Head of Family case into a gap.
It replaced 35 numeric/status assertions in eleven existing AL cases, preserved their inputs, and added
ten cases. The reviewer found that this over-corrected ordinary-household coverage. This history explains
the prior expectation changes; it is not the current coverage policy.

## Round-5 ordinary-household assumptions and restored results

Review [7365235446](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7365235446) blocks the
unconditional gap and requests ordinary residence for older relatives and a full-year `other` control.
The corrected orchestrator decision applies these explicit assumptions, also recorded in regional coverage:

- An ordinary head applicant is an eligible federal-head unit with a sole adult. Assume that adult is unmarried
  or legally separated, is not a surviving spouse, and paid more than half the cost of the shared home.
- A dependent child, adopted child, stepchild or descendant satisfies Test 2's relationship requirement whether
  married or unmarried. No child-marital gap is necessary for that dependent. For an unclaimed resident child,
  round 6 requires that child's own EITC qualifying-child flag for the ordinary unmarried/other-parent
  attestation on the head application. Federal household status alone cannot attribute qualification to the child.
  Supplied foster-child exclusions, dependent-sibling requirements and residence still control separately.
- Assume an ordinary full year of life absent birth/death evidence, including dependents present all year.
  Short or zero residence of an older person does not imply death. Zero completed years is a factual indication
  of birth during this calendar year, not a statutory eligibility age cutoff. The newborn's whole-month input
  does not establish how long the child was alive or whether the home covered that entire time.
- An eligible head applicant with no supplied qualifying person keeps the original common-case attestation,
  without adding a dependent exemption. Ordinary federal-single elections retain single filing. The federal-single
  nondependent adult-child case still needs child-marital and household-upkeep facts to decide state-only head
  eligibility; the applicant assumptions do not settle that separate case.
- The shared-home upkeep assumption does not establish maintenance of a parent's separate main home.
  The `other` relationship cannot identify that parent, another eligible relative, or an unrelated person.
  Both nonresident and full-year resident `other` dependents retain the specific-relationship coverage gap.

These are coverage assumptions about the ordinary household, not new Alabama statutory conditions.
They do not make foster children or nondependent siblings eligible. A known qualifying child can establish head
status even when a second newborn has unsettled lifetime residence; one qualifying person suffices.

At $26,000 wages, the ordinary child's head standard remains $5,065 and exemptions are $3,000 + $1,000 = $4,000:
taxable is $16,935. The matching itemized fixture explicitly supplies $3,076 eligible mortgage interest.
[Form 40 Schedule A, printed pp. 18–19](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=19)
allows employee FICA and eligible mortgage interest. The [IRS employee rates](https://www.irs.gov/taxtopics/tc751)
give FICA $26,000 × (6.2% + 1.45%) = $1,989; adding $3,076
gives $5,065 and the same $16,935 taxable. With FICA alone, itemized taxable is $26,000 − $1,989 − $4,000 =
$20,011. That separate control prevents silently substituting the standard deduction under an itemized election.
Child, stepchild and grandchild direct/candidate calls are checked under both elections and both passes;
the original federal input remains unchanged. A known child plus a newborn exempts $5,000 and gives $15,935.
The joint two-child control is unchanged: $50,000 − $5,000 standard − ($3,000 + $2,000 exemptions) = $40,000.

All eleven cases replaced in round 4 regain their exact round-3 numeric assertions. None differs from `693450d`:
head/no supplied exemption and unclaimed full-/seven-month children give $17,935; the mixed foster/child at
$50,000 gives $43,500; the resident dependent sibling gives $16,935; the nonresident dependent sibling gives
$20,525; the six-month unclaimed child gives $21,525. The four federal-single tier cases again exempt
$2,500/$2,000/$2,000/$1,800 and give $45,000/$45,501/$95,500/$95,701 taxable at the recorded incomes.
The additional joint tier controls remain unchanged: standard $5,000, total exemptions
$4,000/$3,500/$3,500/$3,300 and taxable $41,000/$41,501/$91,500/$91,701.

Three further round-4 cases replace gaps with numeric assertions: stepchild and grandchild each get head standard
$5,065, exemptions $4,000 and taxable $16,935; the older two-month dependent sibling gets single standard $2,975,
exemptions $2,500 and taxable $20,525. Their legacy `…unknown` fixture IDs are retained for comparison; the
restored expectations no longer claim an unsettled fact. Newborn and adult-child gap objects remain identical.

Every published qualifying-person path is mapped here under the corrected ordinary-household assumptions.
Adopted children use `child`; grandchildren and great-grandchildren use `descendant`. The source's remaining
dependent relatives (parents, grandparents, step- and in-law relatives, blood aunts/uncles/nieces/nephews) use
`other`, which cannot distinguish them from an ineligible unrelated person. Siblings have their own input value.

| Alabama qualifying-person path | Golden and result/coverage gap |
| --- | --- |
| Test 1: dependent parent's separately maintained main home | `al-head-unspecified-relative-maintenance` → `alabamaHeadOfFamilyQualifyingPerson` |
| Test 2: unmarried dependent child | `al-ordinary-head-dependent-child-standard` and `…-itemized` → head, taxable $16,935 |
| Test 2: unmarried nondependent child | `al-custodial-child-claimed-by-other-parent` → head, taxable $17,935 under child-specific attestation; federal-single and foster/adult-child cases → `alabamaHeadOfFamilyEligibility` |
| Test 2: unmarried adopted child | Represented by `child`; ordinary/custodial-child goldens → head, taxable $16,935/$17,935 |
| Test 2: unmarried stepchild | `al-stepchild-qualifying-relationship-eligibility-unknown` → head, taxable $16,935 |
| Test 2: unmarried grandchild or great-grandchild | `al-grandchild-qualifying-relationship-eligibility-unknown` → head, taxable $16,935 |
| Test 2: married child, adopted child, stepchild, grandchild or great-grandchild who is a dependent | Ordinary child, stepchild/grandchild goldens → head, taxable $16,935; dependency settles the child-marital alternatives |
| Test 2: married child/descendant/stepchild claimed by the other parent under the stated federal exception | `al-custodial-child-claimed-by-other-parent` → head, taxable $17,935 under child-specific attestation; unresolved adult-child circumstances retain eligibility gap |
| Test 2: dependent sibling in shared home | `al-foster-and-resident-dependent-sibling` → head, taxable $16,935 |
| Test 2: other dependent relative in shared home, including a parent | `al-head-resident-unspecified-relative` and `al-single-resident-unspecified-relative` (12 months) → `alabamaHeadOfFamilyQualifyingPerson` before awarding any dependent exemption |
| Birth during year: home for the entire part of year alive | `al-newborn-lifetime-residence-unknown` → `alabamaHeadOfFamilyResidence`; conditional taxable $16,935 |
| Death during year: home for the entire part of year alive | No explicit death input; outside the ordinary full-year-life assumption. The older two-month sibling control is single, taxable $20,525; a hypothetical death does not create a gap |
| Ordinary six/seven-month boundary | `al-custodial-child-six-months` → single, taxable $21,525; `al-custodial-child-seven-months` → head, taxable $17,935 |
| Federal-single nondependent adult child at six/seven months | `al-nondependent-adult-child-six-months` → single, taxable $21,525; `…-seven-months` → `alabamaHeadOfFamilyEligibility` |
| Foster child excluded; resident nondependent sibling rejected | `al-foster-and-resident-nondependent-sibling` → single, taxable $21,525 |
| Applicant with no supplied qualifying person | `al-head` → original common-case head attestation, taxable $17,935 without a dependent exemption |
| Known qualifying person plus newborn with unsettled residence | `al-head-known-child-and-newborn` → head, taxable $15,935 |
| Foster child plus adult child with unknown marital facts | `al-foster-and-nondependent-adult-child-eligibility-unknown` → `alabamaHeadOfFamilyEligibility` |
| Known Alabama qualifier plus foster/adult-child combination | `al-foster-adult-child-and-known-qualifying-child` → head, itemized taxable $16,935 |

Eligibility gaps cover nondependent adult-child circumstances not established by that child's own facts,
including federal-single and mixed foster-child households without another known Alabama qualifier.
The newborn residence gap and the distinct `other` relationship gap at zero/twelve months remain.
The EITC-only targeted test still uses a nondependent sibling and retains its original numeric assertions.

## Round-6 mixed qualification, dependent relationships and residence boundary

Review [7365875784](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7365875784) has no blocking
findings and three should-fix findings. Five new goldens and a targeted filing-status matrix address them.
Every object and expectation already present at `7199f6f` is preserved exactly.

Federal head status may be explained by a resident foster child, whom Alabama excludes. It therefore cannot
establish an accompanying nondependent adult child's marital or other-parent facts. The ordinary unclaimed-child
attestation is now specific to a child with their own EITC qualifying-child flag on the head application;
that flag still never creates a dependent exemption. A resident child without dependency or their own
qualifying-child attestation leaves eligibility unsettled unless another known Alabama qualifier settles head
status. The mixed foster/nondependent adult-child golden asserts `filingUnit.alabamaHeadOfFamilyEligibility`.
If the adult is unmarried and qualifies under Test 2, $26,000 − $5,065 − $3,000 gives $17,935 taxable; if married,
self-supporting and unclaimed by either parent, neither person qualifies and $26,000 − $2,975 − $1,500 gives
$21,525. Those are distinct possible outcomes under [ALDOR's filing-status tests](https://www.revenue.alabama.gov/individual-corporate/filing-statuses-for-individual-tax-returns/),
so the inputs cannot select either one.

An `other` dependent's relationship is checked before any filing-status return or dependent exemption, even
when a known head qualifier exists. The new federal-single/full-year variant preserves the existing named
`filingUnit.alabamaHeadOfFamilyQualifyingPerson` gap. [IRS Publication 501](https://www.irs.gov/publications/p501)
allows some unrelated full-year housemates to be federal dependents, but [Alabama excludes friends and other
unlisted relationships](https://www.revenue.alabama.gov/individual-corporate/alabama-dependents/).
An eligible relative would add $1,000 and yield $26,000 − $2,975 − $2,500 = $20,525 under single filing;
an unrelated housemate adds no exemption and gives $21,525. The federal credit flag cannot distinguish them.
The targeted test exercises this validation before single, head and joint returns, under both deduction
elections and both passes, through regional/production direct/candidate APIs, preserving the entire input.

For the federal-single nondependent adult child, Test 2 requires more than six months of residence under the
ordinary full-year-life assumption. Six months therefore gives single standard $2,975, personal exemption
$1,500 and taxable $21,525. Seven months opens the same unsettled marital/upkeep eligibility gap as twelve
months. The pair catches both an inclusive six-month comparison and a comparison that excludes seven months.

The additional positive control adds a known dependent child to the foster/adult-child combination. That child
independently establishes head status, so the adult's marital facts do not affect the filing status. Only the
known child earns an exemption: $3,000 personal + $1,000 dependent = $4,000. In the itemized control, mortgage
$3,076 + FICA $1,989 = $5,065 deduction; taxable is $26,000 − $5,065 − $4,000 = $16,935. This independently
checked control prevents turning every mixed household into a gap. The same sourced tables and payroll rates
used in round 5 apply; no policy amounts, rates or age thresholds were added to code.

## Round 7 Alabama dependent exemption after head status is settled

In `al-head-known-child-and-other-child-tax-credit`, the first resident child qualifies the taxpayer for Head
of Family. The second resident child has relationship `other` and only the child tax credit flag. Alabama needs
the precise relationship to decide whether to allow a second dependent exemption.
[ALDOR filing-status tests](https://www.revenue.alabama.gov/individual-corporate/filing-statuses-for-individual-tax-returns/)
and [dependent rules](https://www.revenue.alabama.gov/individual-corporate/alabama-dependents/).

At $26,000 AGI, subtracting the $5,065 standard deduction, $3,000 head exemption and $1,000 for the known
child leaves $16,935. A second eligible relationship would reduce this by $1,000 to $15,935. The golden
therefore expects `filingUnit.alabamaHeadOfFamilyQualifyingPerson` in both passes.
[2026 standard deduction table, printed p. 8](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf#page=9)

Skipping relationship validation once head status was settled and checking only the other-dependent credit flag
each produced $15,935 in both passes and failed the new golden. The mixed foster/adult-child gap now asks about
the child's marital status and the other parent's claim if the child is married. The exemption gap asks how the
dependent is related to the taxpayer, including on a joint return.

## Round 8 filing status, spouse columns and medical worksheets

**Arkansas filing status.** Box 3 requires a foster child to qualify as an Arkansas dependent. The round-8
placements concern older children alive all year. With $20,000 wages, seven and eleven months give the single
parent's Box 1.
Regular taxable income is $20,000 − $2,470 = $17,530. At twelve months the dependent foster child qualifies for
Box 3. A full-year foster child with only an EITC flag cannot establish dependency. A second dependent child in the
home seven months qualifies independently. A dependent sibling present for six months does not. In mixed households,
an unclaimed resident child's marital facts or a possible separately housed parent's relationship and upkeep can
remain unresolved. The status change matters even when the deduction matches. The pinned regular-table estimate
uses the $17,550 band midpoint, giving $112 + $144 + 3.4% × $1,550 = $308.70, rounded to $309 before credits.
[AR1000F pp. 9, 11–12](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf)
and [2026 AR1000ES](https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf).

**Arkansas split filing.** AR3 lines 31–35 take columns $28,501 and $71,501 from line 25. Their sum is $100,002.
The first percentage is 28.50043…%, rounded to 29%. Of $30,000 mortgage interest, $8,700 goes to the first
spouse and the remaining $21,300 to the second. Taxable incomes are $19,801 and $50,201.
The split medical control uses $28,501 + $71,504 = $100,005. The $10,000.50 floor and $15,000.50 expense
round to $10,001 and $15,001. The $5,000 difference splits at 28% into $1,400/$3,600, leaving $27,101/$67,904.
This case covers both line 2's AGI source and line 3's rounding.
[AR3 instructions pp. 21–22](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=21).

**Medical worksheets.** Each state enters a whole-dollar expense, enters a whole-dollar AGI floor, then
subtracts. The three single-filer controls use zero federal-tax subtraction in each pass.

| State and form | Independent expense and floor | Taxable income |
| --- | --- | --- |
| [AL Schedule A, lines 1–4](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40.pdf#page=3) | $20,000.36 → $20,000, 4% × $100,015 = $4,000.60 → $4,001 | $100,015 − $15,999 − $7,651 FICA − $1,500 exemption = **$74,865** |
| [AR3, lines 1–4](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=21) | $15,200.40 → $15,200, 10% × $83,427 = $8,342.70 → $8,343 | $83,427 − $6,857 = **$76,570** |
| [MS 80-108, lines 2a–c](https://www.dor.ms.gov/sites/default/files/tax-forms/individual/80108258%201.pdf) | $20,000.40 → $20,000, 7.5% × $100,024 = $7,501.80 → $7,502 | $100,024 − $12,498 − $6,000 exemption = **$81,526** |

Alabama's FICA above is $100,015 × (6.2% + 1.45%) = $7,651.1475. Its Head of Family assumptions still apply.
LA IT-540 line 9B and OK 511-D line 4 transfer the filed federal medical amount. Both use the federal head status
for the ordinary resident foster household. The transfer control starts with federal figures in cents and carries
$40,000.40 − $7,501.80 = $32,498.60 to the state as $32,499. LA deducts $25,676 + ($32,499 − $24,150)
and OK deducts $32,499 with $2,000 exemptions. TN and pilot TX have zero individual wage-tax bases.
[LA IT-540 p. 3](https://dam.ldr.la.gov/taxforms/IT540i-WEB-2025-Revised-7-26.pdf#page=3),
[OK filing instructions p. 8](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-Pkt-26.pdf#page=8)
and [OK 511-D](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-26Grid.pdf#page=5).

**Mississippi filing facts.** A federal head with a qualifying child may still be married and have shared a home
with the spouse through June. MS requires married spouses to have lived apart the entire year. With $50,000 wages
and a full-year dependent child, $50,000 − $3,400 − $8,000 − $1,500 = $37,100 requires state head eligibility.
The filing unit cannot distinguish a July 1 move-out, so the calculator reports a marital-status gap. A shorter
foster placement also leaves the taxpayer's eligibility for Single unresolved. Ordinary parent-only federal heads
cannot use the federal married-living-apart child test. Those controls assume a complete list of qualifying
people and domestic spouses. The state still requires full-year dependent residence for Head of Family.
[MS resident instructions p. 6](https://www.dor.ms.gov/sites/default/files/tax-forms/individual/80100251%202.pdf#page=6)
and [IRS Publication 501, considered unmarried](https://www.irs.gov/publications/p501#en_US_2025_publink1000220778).

**Mississippi spouse shares.** With $80,000/$40,000 wages, each spouse gets a $6,000 exemption on the default
split. A supplied $0/$4,600 deduction gives $74,000/$29,400 taxable. Omission of either indexed amount is an
invalid allocation, including when the remaining share is the entire deduction. A direct test constructs both
sparse arrays in JavaScript because JSON has no representation for a missing array slot.

**Kentucky.** Schedule A lines 19 and 20 each multiply the combined deduction by the corresponding income
share. $15,002 × 75% = $11,251.50 and $15,002 × 25% = $3,750.50. Rounded separately they give $11,252/$3,751,
leaving $78,748/$26,249 taxable. If positive sub-dollar wages round to zero in both columns, allocating a
positive deduction requires actual payment ownership. A zero deduction gives zero in each column.
Form 740 has one Single box for federal single and head filers. A seven-month
foster placement gives the federal head Kentucky Single with $20,000 − $3,360 = $16,640 taxable. Medical expenses
have no entry on the Kentucky schedule.
[KY Schedule A](https://revenue.ky.gov/Forms/740%20Schedule%20A%20%282025%29.pdf)
and [KY Form 740](https://revenue.ky.gov/Forms/740%20%282025%29.pdf).

**Golden audit against `27e0acd4`.** One of 147 prior cases changes. The two full-year children in
`ms-head-dependent` establish dependent residence. Its $85,600 result assumed the $3,400 head deduction
and $11,000 in exemptions without the spouse facts needed for head status. Those three expectations become
one named gap. All 147 inputs retain their order, and the other 146 objects match exactly.
The 17 additions cover AR foster eligibility, AR3 columns and medical rounding (11), the AL medical worksheet
(1), MS medical and spouse facts (3), and KY deduction rounding and filing status (2). They add 48 numeric or
status fields and four gaps. The final inventory is 164 cases, 543 fields including 12 preliminary fields, and 14 gaps.

## Round 9 filing eligibility and spouse candidates

**Arkansas marital status.** For the state status test, assume an ordinary federal Head of Household is unmarried
or considered unmarried and pays over half the shared home's upkeep. Only this federal head falls back to Single
when the supplied people cannot establish Box 3. A married joint unit keeps Box 2. Its separate-on-one-return
election uses Box 4. A federal head who is actually married and wants Box 5 is outside the assumed household.
The shared input has no standalone Box 5 election. [Arkansas filing guidance](https://www.dfa.arkansas.gov/wp-content/uploads/103-WhichFilingStatus.pdf)
and [AR1000F Box 3](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=11).

With $14,000 wages and a seven-month placement of an older foster child, the ordinary head gets Single.
The regular base is $14,000 − $2,470 = $11,530. The carried Single low-income row gives $0 before credits.
With the same household income on a joint return, $14,000 − $4,940 = $9,060. With separate columns of $14,000
and $0, the taxable amounts are $11,530 and $0. Separate filing uses the regular schedule. The pinned midpoint
estimate gives $112 + 3% × ($11,550 − $11,200) = $122.50, rounded to $123 for the earning spouse. These
schedule comparisons use the collector's provisional annual tables. [2026 AR1000ES, p. 2](https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf#page=2)
and [AR1000F low-income tables](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=28).

**Arkansas qualifying people.** Subject 104 permits a newborn to meet the household-membership requirement by
living with the filer throughout life. At age zero and seven months in the home, a dependent foster infant
placed at birth can qualify. The same recorded facts allow an earlier home, so a decisive infant needs a
lifetime-residence gap. At $20,000 both statuses yield a $17,530 regular base. The pinned estimate is $309
for Single and $0 for head. A full-year dependent infant qualifies. Six months for a foster infant or two
months for a newborn child can cover their entire life. A foster child needs dependency as well. Another qualifying
resident dependent settles head status even when the infant's lifetime residence is unknown.
[Arkansas dependency guidance](https://www.dfa.arkansas.gov/wp-content/uploads/104-DependentsDefined.pdf)
and [AR1000F, pp. 9, 11–12](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=9).
Arkansas's head-of-household rule uses the federal principal-home regulation, which addresses birth during the year.
[26 CAR, p. 124](https://webftp.blr.arkansas.gov/Home/FTPDocument?path=CAR%2FParts%2F26CARpt100.pdf#page=124)
and [26 CFR § 1.2-2(c)(1)](https://www.govinfo.gov/content/pkg/CFR-2025-title26-vol1/xhtml/CFR-2025-title26-vol1-sec1-2-2.html).

Round 9 treated a seven-month `other` dependent's kinship as unresolved and accepted twelve-month household
membership for Box 3. Round 10 corrects both readings below. A federal Single filer with
a self-supporting resident adult child can qualify through an unmarried child if the filer maintains the home.
The new gap asks about the child's marital status and shared-home upkeep. Six months excludes this route.
For a known resident dependent only upkeep is missing. The same relationship check covers stepchildren and
descendants. [AR1000F Box 3](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=11).

**Mississippi.** With a full-year dependent parent and $50,000 wages, the Head of Family calculation is
$50,000 − $3,400 − $8,000 − $1,500 = $37,100. Adding a nondependent 35-year-old child who lived elsewhere
all year preserves that amount. A self-supporting resident adult child without any qualifying-child flags
also preserves it. Round 9 assigned $35,600 with a six-month dependent stepchild. Round 10 corrects that result.
The federal married-living-apart rule requires a child, stepchild or foster child who meets its residence and
dependency tests. A qualifying child whose exemption could have gone to the other parent can still satisfy
the federal rule. Seven-month qualifying children, a newborn or a recent foster placement can therefore leave
the state spouse facts unresolved. The short-stay controls use the federal birth and placement exceptions.
These cases retain the complete-person-list and domestic-spouse assumptions from round 8.
[MS instructions, pp. 5–6](https://www.dor.ms.gov/sites/default/files/tax-forms/individual/80100251%202.pdf#page=5)
and [IRS Publication 501](https://www.irs.gov/publications/p501#en_US_2025_publink1000220778).

**Spouse candidates.** Kentucky wages of $0.10 and $0.20 give $0 rounded joint AGI. The $1 eligible interest
deduction leaves $0 taxable. Schedule A lines 17–18 cannot allocate a positive deduction by a zero denominator,
and the input lacks payment ownership for separate schedules. The joint candidate survives. Arkansas AR3 line 32
also gives $0 from the two rounded columns. Line 33 cannot produce a share of the $1, so an explicit split
reports a gap there too. A zero itemized deduction permits two zero shares in both states. Mississippi enumerates
legal dollar allocations without dividing by AGI. The remaining regional programs have a single filing group.
[KY Schedule A, pp. 1–2](https://revenue.ky.gov/Forms/740%20Schedule%20A%20%282025%29.pdf)
and [AR3, lines 31–35](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=22).

The other regional filing rules retain their existing controls. Alabama excludes foster children and checks
eligibility separately for an unclaimed resident child. Kentucky uses Single for federal heads. Louisiana and
Oklahoma use federal status, and Tennessee has a zero wage-tax base.

**Golden audit against `ee81b6ec`.** All 164 reviewed objects match in order. Each finding needed a new
household or candidate assertion. The 23 additional 2026 cases add 47 numeric/status fields and ten gaps.
Arkansas adds 15 cases, 31 fields and six gaps. Mississippi adds seven cases, 12 fields and four gaps.
Kentucky adds one case and four fields. The total is 187 cases, 590 fields including 12 explicit preliminary
fields, and 24 gaps. Both passes exercise the regional and production dispatch.

**Shared schedule handoff.** At $20,850 with one qualifying child and a seven-month older foster placement,
the Arkansas head's one-dependent row gives $67. P6b counts two household entries and gives $0. Its lookup needs
the Arkansas-eligible dependent count, including an unresolved count when it affects the row.
[AR low-income tables](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=28).

## Round 10 Arkansas Box 3 and Mississippi spouse residence

**Arkansas relationships.** Box 3(2)(c) accepts a dependent relative in the home more than six months.
Federal dependency through household membership requires the whole year, subject to the birth/death rules.
For an ordinary person alive all year, a federal dependency claim at seven through eleven months therefore
establishes kinship. At twelve months, an unrelated housemate could also be claimed federally.
Arkansas incorporates a federal head-of-household rule that excludes dependency based solely on household
membership. At six months or less, a parent in a separately maintained home can still qualify. The contract's
`other` relationship leaves those facts open. For a newborn, even seven months can be the whole lifetime,
so a federal claim alone cannot establish kinship. [AR1000F, pp. 9, 11–12][ar-box-r10],
[Arkansas filing rule, p. 124][ar-rule-r10], [26 CFR § 1.2-2(b)(3)(ii)][cfr-r10] and [IRS Pub. 501][irs-r10].

At $20,000, the seven-month `other` golden changes from a relationship gap to Head of Household.
The twelve-month `other` golden changes from Head of Household to the relationship gap. The seven-month
foster placement in both households cannot independently establish Box 3. New cases cover six, eight and
eleven months, a full-year dependent sibling who qualifies, and a full-year unclaimed adult who leaves the
filer Single. Both state statuses use $20,000 − $2,470 = **$17,530** regular taxable income. Filing status
matters to the subsequent schedule. [2026 AR1000ES worksheet, lines 1–3][ar-es-r10].

**Arkansas children.** Under Box 3(2)(a), an unmarried child can qualify even when the other parent claims
the child. Assume ordinary minor children are unmarried. The regional household data records Arkansas's
age of majority, 18. The seven-month unclaimed ten-year-old alongside a foster placement changes from a marital
gap to Head of Household and $17,530. The same result applies to the full-year ten-year-old with a released
claim. At ages 17 and 18 the new controls respectively establish head status and require the unclaimed adult
child's marital status. A federal Single filer with a qualifying minor needs only shared-home upkeep facts.
A known minor also settles head status alongside an ambiguous `other`, in either order. With $1,000 of eligible
interest, the itemized base is $20,000 − $1,000 = $19,000. [AR1000F, pp. 11–12][ar-box-r10] and
[Arkansas age of majority, 9 CAR § 40-905(a)(1)][ar-majority-r10].

A claimed newborn child at six months and an unclaimed newborn child at two months each need the child's
principal-home history since birth. Exactly six months does not meet the ordinary more-than-six-month rule.
The unclaimed infant can qualify through the unmarried-child provision. [26 CFR § 1.2-2(c)(1)][cfr-r10].

**Arkansas spouse deductions.** With wages of $0.30 and $0.30, joint AGI rounds from $0.60 to $1.
Deducting $1 of eligible interest leaves $0 taxable on the joint return. AR3's separate lines 31A and 31B
each round to $0. Line 32 adds to $0, leaving line 33's ratio undefined. Both passes retain the joint candidate
and report `deductionAllocation` for a requested split. [AR3 instructions, lines 31–35][ar3-r10].

**Mississippi.** Form 80-100 line 4 requires a married Head of Family applicant to live apart from their
spouse all year. The federal rule can allow a married head whose spouse lived in the home through June.
Line 5 also distinguishes legal separation at year end. The federal election alone therefore cannot
settle state filing status when a qualifying child could satisfy the federal married-living-apart rule.
The model retains the complete-person-list and domestic-spouse assumptions.
[MS Form 80-100, lines 4–6][ms-r10], [MS DOR filing FAQ][ms-faq-r10] and [IRS Pub. 501][irs-r10].

The six-month stepchild golden changes from $35,600 to a marital-status gap. July through December 2026
contains 184 nights. Even five completed months can include 183 nights, from July 1 through December 30
inclusive. An adopted or foster child can meet the federal test based on residence since placement.
An October adoption and late-December adoption or foster placement therefore leave the state spouse facts
open, including at zero completed months. A ten-year-old stepchild with four completed months
and a dependency claim cannot establish that federal residence route. The resident parent establishes head
status, and the second dependent gives $50,000 − $3,400 − $8,000 − 2 × $1,500 = **$35,600**. With only the
parent claimed, the existing control remains $37,100. [MS Form 80-100, pp. 5–7][ms-r10] and
[Form 1040 instructions, Head of Household][form1040-r10].

**Golden audit against `187174cd`.** All 187 prior inputs retain their order and 183 complete objects match.
The three Arkansas changes above replace two gaps with six status/dollar assertions and three assertions with
one gap. The one Mississippi change replaces four assertions with a gap. Each change follows one filing rule.
Arkansas adds 13 cases with 22 status/dollar assertions and six gaps. Mississippi adds five cases with four
assertions and four gaps. The 2026 regional total is 205 cases, 615 assertions including explicit preliminary
fields, and 34 gaps. The shared P6b mixed-dependent schedule handoff above still applies.

[ar-box-r10]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=11
[ar-rule-r10]: https://webftp.blr.arkansas.gov/Home/FTPDocument?path=CAR%2FParts%2F26CARpt100.pdf#page=124
[cfr-r10]: https://www.govinfo.gov/content/pkg/CFR-2025-title26-vol1/xhtml/CFR-2025-title26-vol1-sec1-2-2.html
[irs-r10]: https://www.irs.gov/publications/p501
[ar-es-r10]: https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf#page=2
[ar-majority-r10]: https://codeofarrules.arkansas.gov/Rules/Rule?chapterID=241&levelType=section&partID=1119&sectionID=60210&subChapterID=298&subPartID=9035&titleID=9
[ar3-r10]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=22
[ms-r10]: https://www.dor.ms.gov/sites/default/files/tax-forms/individual/80100251%202.pdf#page=6
[ms-faq-r10]: https://www.dor.ms.gov/individual/individual-income-tax-frequently-asked-questions
[form1040-r10]: https://www.irs.gov/pub/irs-pdf/i1040gi.pdf#page=15

## Issue 512. Mississippi custodial releases and Alabama minor children

**Mississippi.** For a married taxpayer to be considered unmarried federally, the child must meet the
dependency test or qualify for the custodial-parent release exception. A biological or adoptive parent can
release a claim. An EITC-only stepchild or foster child cannot establish this route for an unadopted
stepparent or foster parent. With the full-year dependent parent and the ordinary household assumptions,
the filer qualifies for state Head of Family. At $50,000 wages, the standard deduction is $3,400, the
personal exemption is $8,000 and one dependent adds $1,500. Taxable income is
$50,000 − $3,400 − ($8,000 + $1,500) = **$37,100**. This corrects the existing seven-month stepchild golden
and supplies the expectation for the foster-child test. [IRS Pub. 501, considered unmarried and custodial
parents][irs-r10] and [MS Form 80-100, pp. 5–7][ms-r10].

The new control changes only the stepchild relationship to a biological or adopted child. Seven months and the
child's EITC flag allow a possible released claim. A spouse who moved out in June could satisfy the federal test.
Mississippi requires the spouses to have lived apart all year. Eligibility for the $37,100 head result therefore
depends on missing marital and separation facts. [IRS Pub. 501][irs-r10] and [MS Form 80-100, line 4][ms-r10].

**Alabama.** Test 2 accepts an unmarried child, stepchild or descendant who shared the home for more than
six months. The project assumes that ordinary minor children are unmarried. Alabama sets majority at age 19.
A federal head who maintains the home therefore qualifies through an unclaimed 18-year-old child resident for
seven months. The foster child is excluded. Neither child adds a dependent exemption. At $26,000 the first
standard deduction reduction gives $5,200 − $135 = $5,065. Subtracting the $3,000 personal exemption leaves
$26,000 − $5,065 − $3,000 = **$17,935**. [ALDOR filing statuses][al-status-512],
[Ala. Code § 26-1-1(a), quoted by DHR][al-age-512], [2026 deduction table][al-table-512] and
[Form 40, line 13][al-form-512].

At age 19, the same unclaimed child's marital status and possible other-parent claim determine eligibility.
If the child qualifies, taxable income is $17,935. Otherwise the Single deduction is $3,000 − $25 = $2,975,
and taxable income is $26,000 − $2,975 − $1,500 = **$21,525**. A federal Single filer with the resident minor
also needs the taxpayer's own eligibility and home-upkeep facts to choose between those amounts. In the
relationship test, six months falls short for every child. At seven months a ten-year-old child, stepchild
or descendant gives $17,935. An unclaimed sibling or foster child leaves $21,525.
[ALDOR filing statuses][al-status-512], [2026 deduction table][al-table-512] and [Form 40, line 13][al-form-512].

**Golden audit and mutations.** Against `0c33eb62`, all 205 prior inputs are preserved. One Mississippi gap
becomes four status/dollar assertions. Mississippi adds one separation gap. Alabama adds four status/dollar
assertions in one case and two eligibility gaps. Removing the Mississippi release relationship check failed the
stepchild golden and the foster-child test. Removing the Alabama minor-unmarried assumption failed the age-18
golden, the federal Single gap-reason control and the relationship/residence test.

### Review controls for issue 512

**Mississippi.** The filer pays more than half the cost of the dependent parent's separate home for the year.
The federal Head of Household election attests to that upkeep. The parent spent zero months in the filer's home,
so Mississippi's full-year shared-home test fails. The seven-month EITC-only stepchild adds no exemption, and
the unadopted stepparent cannot release a claim. For state Single, subtract the $2,300 standard deduction, the
$6,000 personal exemption and $1,500 for the dependent parent. Taxable income is
$50,000 − $2,300 − ($6,000 + $1,500) = **$40,200**. [IRS Pub. 501, special rule for parent][irs-r10] and
[MS Form 80-100, pp. 5–7][ms-r10].

**Alabama.** Both returns have a federally qualifying foster child and an unclaimed 20-year-old full-time
student who lived with the filer for seven months and has their own EITC qualifying-child flag. Alabama excludes
the foster child. Test 2 permits a resident unmarried child or a married child who meets its dependency rules.
On the federal head application, the student's own EITC flag supplies the project's child-specific attestation.
The filer qualifies for Alabama Head of Family. Neither child adds a state dependent exemption. At $26,000 the
first deduction reduction gives $5,200 − $135 = $5,065. Taxable income is $26,000 − $5,065 − $3,000 = **$17,935**.
[ALDOR Test 2][al-status-512], [2026 deduction table][al-table-512] and [Form 40, line 13][al-form-512].

Changing only the federal election to Single leaves taxpayer eligibility, shared-home upkeep and the adult
child's marital circumstances unresolved. If Head of Family applies, taxable income is $17,935. Otherwise the
Single standard deduction is $3,000 − $25 = $2,975, and taxable income is $26,000 − $2,975 − $1,500 = **$21,525**.
The golden checks that the gap requests all three facts. [ALDOR filing statuses][al-status-512] and
[2026 deduction and exemption instructions][al-table-512].

These three goldens append eight status/dollar assertions and one gap to the 209 cases at `389fac3e`.
Each control caught its corresponding mutation. Allowing an EITC-only stepchild release when there was no
full-year resident dependent restored the Mississippi marital gap. Dropping the adult EITC attestation gave
the Alabama head a child-marital gap. Extending it to federal Single omitted the child's marital facts from
that filer's gap.

[al-age-512]: https://dhr.alabama.gov/wp-content/uploads/2026/01/OHC-02-Placement-of-Children-.pdf#page=62
[al-status-512]: https://www.revenue.alabama.gov/individual-corporate/filing-statuses-for-individual-tax-returns/
[al-table-512]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf#page=9
[al-form-512]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=6

## Golden scope, mapping and validation

All regional cases are new relative to the pre-P6a baseline. Round 2 preserved all 87 inputs at `fa205e2` and all
unrelated expectations, correcting two AR deduction fields and the OK preliminary excluded-tax field.
Round 3 added eleven cases and preserved all 114 prior objects at `11edd40` exactly.
Round 4 preserved all 125 inputs at `693450d` but replaced eleven numeric expectations with gaps.
Round 5 restored all 125 round-3 case objects exactly. It preserved all 135 round-4 inputs and their relative
order; 121 complete objects remained unchanged. Fourteen existing AL gaps became 47 numeric/status assertions
(the eleven restored cases plus stepchild, grandchild and older two-month sibling). Six new AL cases add
22 fields and one relationship gap. Round 6 preserves all 141 round-5 objects and their order exactly, including
every input, numeric assertion and gap object. Five additional AL cases add eight numeric/status fields and
three gaps. Round 7 appends one Alabama gap to the 146 existing golden objects. Four existing cases assert
revised message text in the regional test. Round 7 contained 486 fields plus 12 explicit OK preliminary fields
and nine gap cases. Round 8 cases/fields including preliminary fields are AL 55/163, AR 29/93, KY 14/47,
LA 10/27, MS 40/150, OK 15/59, TN 1/4.
Expectations are independently derived, not engine snapshots. Imported fixtures remain unchanged.

| Changed path | Independent golden/test controls |
| --- | --- |
| Standards, exemptions, conformity, zero floor | All six states' statuses and conformity; AL dependent tier edges; KY below/at/above standard; AR zero spouse |
| AL itemization/status | All supported components, occupational base, standard/tier/property/medical edges, foster exclusion, independent qualifying-person/residence tests, subtraction once |
| AR/KY spouse filing | AGI-capped AR standards, exact-half/below-half percent and dollar rounding, accepted exclusions, prescribed income ratios, KY wage reconciliation |
| LA excess medical | Below/at/above federal standard, head status, federal election gate, excluded mortgage/gifts |
| MS worksheet/status/split | Federal limitation under all elections, joint/single threshold controls, residence status, SALT minimum, signed-column directions, every candidate's reconciliation/conservation |
| OK election/itemization | Both illegal election directions, per-pass income versus sales exclusions, tax-first capped attribution, protected-cap and federal-limitation branches |
| TN and public dispatch | Sourced zero base, exactly one candidate, illegal elections/subtraction rejected, production registry equality |
| Coverage failures | Missing federal parameters/component lines/medical quantity, AL ambiguous relationship, MS unknown maintenance, illegal spouse allocations, one-earner restrictions |

Round-2 regional tests and TypeScript checks pass. Its four formerly surviving scratch mutations fail their
new golden controls: occupational taxable wages, missing SALT minimum, always-round-up AR ratio, property-first
OK attribution. Each failure was an assertion failure; all mutations were restored. A throwaway audit compares
against `fa205e2`, preserving every original input and all expectations except the three verified corrections.
Round 3 adds mutation controls for exemption-based AL head eligibility, ignored AL residence, the MS single
threshold used for a joint unit, and fraction-first AR dollar multiplication. All four fail their new golden
assertions and were restored. The round-3 audit confirmed all 114 cases at `11edd40` remained unchanged then.
Round 4 killed eight mutations: rejecting lifetime residence, restoring the federal-single shortcut, accepting
nondependent siblings, dropping stepchildren, dropping descendants, accepting head without state facts,
retaining the empty-person federal-head fallback and removing the ambiguous-relative gap. Each failed an
assertion; the engine was restored. Its audit preserved all 125 original inputs and 114 unrelated case objects.
Round 5 killed twelve mutations: blanket applicant gap, newborn rejection, hypothetical death for older relatives,
ignored residence, nondependent-sibling acceptance, dropped stepchildren/descendants, `other` gap restricted to
zero months, federal-single shortcut, omitted empty-person attestation, newborn uncertainty overriding a known
qualifier, and forced head status for an ordinary single election. Each failed an assertion; the engine was
restored. Its independent audit proved the round-5 counts and preservation. Round 6 kills eight mutations:
blanket child attribution of federal status, a single-only eligibility gap, skipped `other` validation for
single or joint units, inclusion of six months, exclusion of seven months, an unknown adult overriding a known
qualifier, and discarded child-specific unclaimed-child attestation. Each failed an assertion; the engine was
restored. Regional tests pass (160); the independent audit preserves all 141 previous objects. The full
`npm run check` result after the final edits is recorded in the PR fix comment.
No shared-rule change or exemption-allocation option is needed. Historical backfill remains an orchestrator follow-up.
