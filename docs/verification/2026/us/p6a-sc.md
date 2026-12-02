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
| `al-sliding-standard-or-itemized` | Stepped standard, status/dependent exemptions, 4% medical floor, property cap/phaseout, FICA and occupational taxes; state election independent of federal |
| `ar-deduction-election` | Standards, 10% medical floor, property/mortgage/gifts, joint or combined separate filing, AR3 whole-percent AGI proration |
| `ky-deduction-election` | One joint standard or one per spouse, mortgage/gifts itemization, combined Schedule A income shares; both spouses must have income for combined separate filing |
| `la-standard-plus-excess-medical` | State standard always, plus federal Schedule A medical exceeding the federal standard only under federal itemization |
| `ms-resident-base` | Status standards/exemptions and dependents, independent itemization, joint or combined separate calculations, freely divided deductions/exemptions |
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
  attest to state dependent eligibility, including Alabama's support requirement. EITC qualification alone does not.
- AL FICA paid equals employee liability after refunded excess; additional Medicare withheld equals liability.
  Reuse P5's payroll calculator with `options.federalData`, including its per-worker Social Security ceiling.
  Local occupational payments equal gross wages times the supplied county/city percentages. Actual W-2 amounts,
  withholding differences and unequal refund timing are absent from P3. Missing required inputs report gaps.
- KY uses its permitted combined Schedule A income-share method; payment ownership is unavailable.
  Unlike AR3, its instructions do not prescribe whole-percent rounding: calculate the ratio without that rounding,
  round the first deduction to dollars and give the remainder to the second spouse. Actual-payment alternatives
  require new ownership facts and are a coverage limit, not arbitrary reallocations the optimizer may invent.
- MS carries its Schedule A component worksheet using current sourced federal medical/charity/property limits.
  Exclude income/sales payments before the property cap; sum components before federal section 68 because MS
  Schedule A sums its individual lines. This is an explicit 2026 common-case interpretation of carried instructions.
  State itemization works under either federal election and therefore requires `options.federalData`.
- OK starts with the supplied federal Schedule A deduction, removes included income/sales tax using
  `min(itemizedIncomeOrSalesTax, allowedSalt)`, separates the supplied medical/gift components and caps the
  nonnegative remainder. The protected components are restored after the cap. This also defines the common-case
  treatment if federal section 68 leaves a smaller residual; no uncapped deduction is invented from liability.
  The payment option defaults to zero, as in the shared NY API. P8b must supply its fixed preliminary payment
  estimate under either federal itemized election. Under a binding SALT cap, this convention assigns the
  excluded income/sales tax first; exact alternative attribution is not represented by P3.
- Form amounts round to whole dollars, half up. Spouse AGI belongs to the actual worker after accepted
  exclusions; any combined-versus-separate rounding difference goes to the first adult.

AR and KY expose their ordinary group and one prescribed split group. KY's split standard totals two standards;
AR's standard total is unchanged. Invalid direct allocations fail; neither uses free deduction enumeration.
KY/MS combined separate filing requires positive wage income for both spouses. AR permits a zero spouse;
negative income is outside the launch wage model. Each split base has a unique unit/adult ID, separate status,
`separateOnOneReturn`, combined AGI/deduction/exemptions, and one `creditOwner`, following the pilot convention.
Combined credits must be reconciled once by P6c/P8b. These rules perform no tax/credit optimization.

MS candidates include the joint group, then every whole-dollar first-spouse combined offset from zero through
`D + E`. For a first offset `x`, assign first deduction `min(x, D)` and first exemption `x - min(x, D)`;
the second receives both remainders. All shares are legal, nonnegative and conserved. Any lawful decomposition
has the same taxable bases as the canonical decomposition with the same `x`, because taxable income depends
only on the sum of deduction and exemption. Thus every taxable-income vector is represented without the
equivalent Cartesian product. Schedule scoring must treat each group as one combined return. Credit eligibility
must use the combined facts, not reinterpret the canonical exemption share as dependent ownership.
The iterable is reusable and validates eagerly. One-earner MS units expose only joint filing.

A direct MS split defaults to equal exemptions and equal deductions unless deduction shares are supplied.
For exact replay of a candidate's *decomposition*, P3 would need an `exemptionAllocation` option. No shared edit
is required to score the complete candidate bases; P8b can retain/re-enumerate their stable combined offset.
This optional shared-interface request is reported for the shared owner; it does not block regional calculation.

## Independent sources and calculations

Expectations were written from official publications and hand arithmetic, never captured from engine output.
No matching complete 2026 worked base examples were identified; published tables/form line instructions supply
the independent parameters and operations. These primary sources were checked directly:

- [AL January 2026 withholding booklet](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf),
  annual standard tables, and [Form 40 booklet](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf),
  exemptions and Schedule A. The IRS SALT worksheet/law records in the fixture source index supply 2026 limits.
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
- [OK 2026 Form 511 instructions](https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-Pkt-26.pdf),
  lines 10–11 and Schedule 511-D. TN and IRS primary publications are retained in `inputs/2026/sources.yaml`.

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
$21,818/$8,182. A $1,000/$0 spouse pair with separate standards floors both taxable bases to zero.

KY standards: $120,000 joint AGI less one $3,360 gives $116,640. Separate $90,000/$30,000 spouses
each deduct $3,360, leaving $86,640/$26,640. Itemized mortgage $10,000 plus gifts $5,000 gives $15,000;
property/medical are excluded. For $80,000/$30,000 spouse AGIs the income-share method gives
round($15,000 × 80/110) = $10,909 and remainder $4,091; taxable $69,091/$25,909.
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
An income-tax-only Schedule A removes all included capped tax and leaves zero deduction.

All six taxable-state conformity goldens start with wages $100,000, accepted health $10,000, traditional
deferral $20,000 and Roth $4,000: AGI $70,000, additions/subtractions zero. Subtract each sourced state
standard/exemption to get the recorded taxable amount. After-tax premiums enter medical expenses once;
pre-tax premiums reduce wages and never also enter medical. Targeted AR calculations distinguish the two.

## Golden scope, mapping and validation

All 87 cases/278 asserted fields in `golden.json` are new for 2026. No previous golden file or expectation changes.
Counts by jurisdiction: AL 21/56, AR 12/41, KY 12/40, LA 10/27, MS 21/78, OK 10/32, TN 1/4
(cases/fields). Selected expectations include combined rule paths; their component arithmetic is worked above.

| Changed path | Independent golden/test controls |
| --- | --- |
| Standards, exemptions, conformity, zero floor | All six states' statuses and conformity; AL dependent tier edges; KY below/at/above standard; AR zero spouse |
| AL itemization | All supported components, standard step boundaries, property cap/phase/floor, medical floor, federal subtraction once |
| AR/KY spouse filing | Joint/split standards, accepted second-spouse exclusions, distinct prescribed income ratios, KY rounding reconciliation |
| LA excess medical | Below/at/above federal standard, head status, federal election gate, excluded mortgage/gifts |
| MS worksheet and split | Medical/gift/property boundaries, independent election, canonical endpoints and deduction/exemption transition, every candidate's conservation |
| OK election/itemization | Both illegal election directions, income/sales exclusions, cap edge and protected categories |
| TN and public dispatch | Sourced zero base, exactly one candidate, illegal elections/subtraction rejected, production registry equality |
| Coverage failures | Missing federal parameters/component lines/medical quantity, illegal spouse allocations and one-earner restrictions |

Regional tests and TypeScript checks pass. The required full `npm run check` is run after this note and the final
result is recorded in the pull request. No shared-rule change is needed; exact MS exemption-share replay is the
optional interface request described above. Historical backfill remains an orchestrator-owned follow-up.
