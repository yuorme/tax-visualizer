# P6a-W: West state tax bases and deductions

Issue [#458](https://github.com/yuorme/tax-visualizer/issues/458), parent
[#423](https://github.com/yuorme/tax-visualizer/issues/423), **tax year 2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Changes stay within `src/us/engine/state/base/regions/w/`, `tests/us/p6a-w/` and this note.
CA remains the shared pilot's responsibility. No production data, shared engine files, existing golden,
schedule, credit or federal-subtraction rule changes. Older years are unsupported.

## Imported evidence and coverage

`inputs/imports.json` pins each source path, full commit, original SHA-256 and selected fixture SHA-256.
The twelve state base sets come from collector PR [#442](https://github.com/yuorme/tax-visualizer/pull/442),
commit `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4`, under `data/us/2026/west/`.
Each `incomeTax.base` is unchanged as parsed, including disabled inventories and evidence flags.
Unrelated sections are explicitly missing using the P6a fixture schema; no production data are activated.
Federal YAML is byte-identical to the P6a pilot, originally `data/us/2026/federal.yaml` at
`d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`. Only referenced source-index records are retained.
The production `loadYear` validates the complete fixture assembly. Tests pin every copied input and
assert the exact twelve-jurisdiction and sixteen-program inventory.

| Jurisdiction | Collector program | Implemented behavior |
| --- | --- | --- |
| AK, NV, WA, WY | `verified-zero` | Sourced zero base; only `no-deduction`; one ordinary candidate |
| AZ | `az-resident-base` | Federal wage AGI; independent elections; full medical; state SALT cap; standard charity |
| CO | `co-federal-taxable-base` | Federal taxable start; matched election; limited tax/high-income addbacks; charity |
| HI | `hi-resident-base` | Independent elections; per-person exemptions; tax cutoff; protected medical and Pease |
| ID | `id-resident-base`, `id-aftertax-health-deduction` | Independent elections; remove income/sales SALT; premium subtraction without duplication |
| MT | `mt-federal-taxable-base` | Federal taxable start and election; tax addback limited by SALT and standard benefit |
| NM | `nm-resident-base` | Federal deduction match; prorated income-tax addback; extra dependents and low/middle exemption |
| OR | `or-resident-base` | Independent elections; income tax excluded, sales/property retained; charity; P6d consumed once |
| UT | `ut-resident-agi-base` | AGI base; matched election for downstream credit; qualified-exempt threshold forwarded |

All West filing units follow the federal single, head-of-household or joint unit. Separate-on-one-return
and deduction allocations are illegal here. Each public candidate iterable is complete, reusable and has
one group. Tests compare isolated West registration with production dispatch without mutating inputs.

Six collector-disabled program IDs are registered as components under the ordinary-household assumption.
They remain **unimplemented coverage limits**, listed explicitly by `westBaseCoverage.limits`:

| Program ID | Missing eligibility/expense facts |
| --- | --- |
| `az-dependent-care-subtraction-unmodelled` | Care expenses and federal care credit |
| `az-adoption-subtraction-unmodelled` | Adoption costs and final order |
| `az-special-exemptions-unmodelled` | Blindness, aged care, stillbirth or qualifying ancestor support |
| `hi-disability-exemption-unmodelled` | Disability certification |
| `id-dependent-care-deduction-unmodelled` | Care expenses, benefits and federal care credit |
| `id-adoption-deduction-unmodelled` | Eligible adoption costs and finalization |

Activating a disabled inventory returns an explicit coverage gap. The Idaho health component is required;
missing parameters, wrong units, unknown IDs, invalid payment amounts and illegal elections also fail explicitly.

## Assumptions and integration

The parent has the DC filing and regional-split comments, with no additional numeric assumption decisions.
The brief authorizes closest reasonable common-case assumptions for individual missing facts.

- Ordinary full-year private-sector wages; no business/nonwage adjustments or separately entered tips,
  overtime, vehicle-loan interest, military, tribal or specially designated income/expenditures.
- Adults are under 65. CTC or other-dependent eligibility flags attest to ordinary exemption eligibility;
  EITC-only qualification does not. Mortgage interest is already state-eligible acquisition-debt interest.
  Gifts are current eligible cash gifts with no carryovers or state charitable-credit offsets.
- `options.itemizedIncomeOrSalesTax` supplies an uncapped elected payment; omission assumes zero.
  Federal standard plus independent state itemization treats the supplied payment as income tax.
  This preserves an explicit common-case route despite the absence of a separate state sales-tax election.
  Oregon can retain supplied sales tax when the federal election is `itemized-sales-tax`.
- CO/MT need state versus local tax separation that P3 does not supply. Treat the input income payment
  as state tax, with no local component or payroll deductions supplied as SALT. This can overstate an
  addback when a caller instead supplies local occupational/income taxes. Do not infer payments from liabilities.
- Pass the same year's `options.federalData` for AZ/ID/OR independent itemization and CO/MT deduction-limit
  calculations. P5's deduction helper constructs Schedule A under either federal election. AZ/OR apply
  current federal section 68 to their modified itemized totals; ID subtracts disallowed taxes from the
  federally limited deduction and floors the remainder. Dollar lines round to nearest whole dollar.
- HI/OR nonitemizer charity, carried structural rules and projected/adopted state values retain the
  collector's estimate flags. Final 2026 resident forms remain refresh work. UT instructions are draft.
- UT's threshold is returned as `qualifiedExemptThreshold`; deductions/exemptions reduce its taxpayer
  credit downstream rather than its taxable base. P6b/P6c must apply the qualified-exempt rule inclusively.
  CO/MT retain state AGI separately from their federal-taxable starting point for downstream calculations.

No shared formula change is needed. Federal AMT line forwarding remains the separately assigned
[#472](https://github.com/yuorme/tax-visualizer/issues/472), outside this ownership.
The shared coverage-description string still identifies regional work as pending and belongs to integration.

## Independent sources and calculations

Expectations are entered from the arithmetic below and official instructions, never captured from engine output.
Publisher worked examples are used where their facts fit; the Colorado charity example requires the explicitly
described net-gift adaptation. Other examples use the published worksheets with chosen ordinary-wage inputs.

**AZ:** [ARS 43-1041](https://www.azleg.gov/ars/43/01041.htm),
[43-1042](https://www.azleg.gov/ars/43/01042.htm), and
[Chapter 140](https://www.azleg.gov/legtext/57leg/2R/laws/0140.htm) establish the standard increase,
full medical allowance, federal limits and $10,000 SALT replacement. The fixture's indexed standards
are $16,100/$24,150/$32,200. Gifts $999/$1,000/$1,001 give single deductions
$17,099/$17,100/$17,100; joint gifts $3,000 give $34,200. At $100,000 AGI, $1,000 medical,
$3,000 after-tax premium, $2,000 property, $4,000 mortgage and $5,000 gifts give
$4,000 + $2,000 + $4,000 + ($5,000 − $500) = $14,500. Gifts $10,000 at AGI $10,000
give $6,000 − $50 = $5,950. SALT $9,999/$10,000/$10,001 gives $9,999/$10,000/$10,000.

**CO/MT:** The [Colorado addback worksheet](https://tax.colorado.gov/income-tax-topics-state-income-tax-addback)
and [Montana simplification guidance](https://revenue.mt.gov/montana-tax-simplification-resource-hub),
corroborated by [2026 Publication 1](https://revenuefiles.mt.gov/files/Forms/Publication-1/Publication-1-2026.pdf),
limit the addback by both the actual income-tax SALT benefit and itemized excess over standard.
At $100,000 AGI, $8,000 state tax + $2,000 property + $10,000 mortgage gives $20,000 itemization;
the $16,100 standard limits the addback to $3,900, producing taxable $83,900.
With $30,000 each of tax/property, SALT is $40,400: add back only $10,400, leaving taxable $60,000
after a $10,000 mortgage deduction. Sales-tax elections have no income-tax addback.
An intentionally smaller $10,000 federal itemization receives no addback; P6a preserves the chosen election.

The [Colorado guide](https://tax.colorado.gov/individual-income-tax-guide) applies the $1,000/$2,000
deduction limit strictly above $300,000. Single $299,999/$300,000/$300,001 gives taxable
$283,899/$283,900/$299,001. At $400,000 with $40,000 itemization and $10,000 state-tax addback,
the second addback is $29,000; total $39,000, taxable $399,000. The state tax is counted once.
The HOH limit uses the collector's single-status assumption.

The [Colorado charity publication](https://tax.colorado.gov/income-tax-topics-charitable-contributions)
works $20,000 gifts less $7,500 state credit offsets = $12,500 eligible gifts. At $500,000 AGI,
subtract $2,500 AGI floor then $500, yielding its published $9,500 subtraction. Our fixture enters
the net $12,500 because credit offsets are absent from P3. With federal $17,100 deduction and
$15,100 standard addback, taxable is $488,500. Gifts $999/$1,000/$1,001 at $100,000
give state subtractions $0/$0/$1, independently covering both floors. The federal nonitemizer
charity allowance remains separate. At $10,000 AGI with $10,000 gifts, the cash ceiling gives
$6,000 − $50 − $500 = $5,450 state subtraction; taxable is floored at zero.

**ID:** [2025 resident booklet, Form 40 and Form 39R](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf)
provides the tax-removal and health-first allocation worksheets. At federal AGI $100,000 and
$10,000 after-tax premium, other medical $0/$5,000/$7,500/$10,000 gives allowed medical
$2,500/$7,500/$10,000/$12,500 and additional premium subtraction $7,500/$2,500/$0/$0.
Taxable incomes are $90,000/$90,000/$90,000/$87,500. Under state standard, deduct the full
$10,000 premium even with federal itemization: $90,000 − $16,100 = $73,900.
Pre-tax premiums instead reduce wage AGI and produce no second subtraction.
Property $30,000 plus elected tax $30,000 retains $30,000 after the SALT adjustment; property
$50,000 retains the entire $40,400 cap. Federal section 68 cannot create a negative state deduction.

**HI:** [2026 official outline](https://files.hawaii.gov/tax/news/pubs/26outline.pdf) supplies
$8,000/$12,000/$16,000 standards and $1,144 per person.
[N-11 instructions](https://files.hawaii.gov/tax/forms/current/n11ins.pdf), lines 21–26 and the
total-itemized worksheet, supply the carried tax cutoff and Pease procedure. Single AGI
$99,999/$100,000/$100,001 with $5,000 income tax and $1,000 property gives deductions
$6,000/$1,000/$1,000. The cutoff is strict; property survives. Pease at $166,799/$166,800/$166,801
rounds to zero on $10,000 subject deductions; at $166,850, $50 × 3% = $1.50 rounds to $2.
At AGI $1 million, $85,000 medical gives $10,000 protected deduction; $1,000 property is
reduced by the $800 subject cap, leaving $10,200 and taxable $988,656 after the exemption.
The inferred current gift ceiling/floor gives $59,500 from $100,000 gifts at $100,000 AGI.

**OR:** [OR-40 instructions](https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf),
deduction section, and the collector's 2026 LRO standards supply the independent state election.
At $100,000 AGI, $2,000 property + $10,000 mortgage gives $12,000 itemization; $7,000 income tax
adds nothing, while the sales election gives $19,000. Gifts $499/$500/$501 give $0/$0/$1 under
the current floor; $60,000/$60,001 both give $59,500 under the cash ceiling. The same gift/medical
boundaries are isolated for HI. Single standard plus $2,000 gifts gives $2,910 + $1,000 = $3,910.
The supplied $8,000 final P6d subtraction gives $100,000 − $2,910 − $8,000 = $89,090;
preliminary zero gives $97,090. P6a does not calculate the subtraction.

**Federal high-income limitation:** P5's pinned official federal parameters supply 2/37 and current
thresholds. At AGI $1 million and modified itemized total $40,000, the reduction is
$40,000 × 2/37 = $2,162.162162. AZ/OR final deduction rounds to $37,838; taxable is $962,162.
ID with only $10,000 income tax has federal deduction $9,459.459459; removing $10,000
floors the state deduction at zero. These cases isolate ordering rather than snapshot federal output.

**NM:** [PIT-1 instructions](https://realfile.tax.newmexico.gov/2025pit-1-ins.pdf), pages PIT-1-23–26,
give the line-10 four-decimal ratio, extra-dependent rule and low/middle-income worksheet.
At AGI $100,000, equal $30,000 income/property tax gives addback $40,400 × 0.5 = $20,200;
with $10,000 mortgage, taxable is $100,000 + $20,200 − $50,400 = $69,800.
The rounding witness uses $22,125 income tax and $40,000 property: ratio
$22,125 / $62,125 = 0.3561368209, rounded to 0.3561; $40,400 × 0.3561 = $14,386.44,
rounded $14,386. Taxable is $63,986. Omitting ratio rounding yields $14,388 and fails the golden.
With two joint dependents and $30,000 AGI, exemption is four × $2,500 plus $4,000 for the
second dependent = $14,000. At $30,010, four × $2,499 + $4,000 = $13,996. At single $20,010,
$2,500 − $10 × 15% = $2,498.50, rounded $2,499. Cases retain maximum-AGI boundaries,
single exclusion from extra-dependent deductions, and joint dependent counts zero/one/two.

**UT:** [2026 TC-40 draft](https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf), lines 7–19,
keeps taxable income at AGI and places deductions/dependents in the credit calculation. Goldens cover
one dollar below, at and above all three qualified-exempt thresholds. They assert the unaltered base
and forwarded threshold, without taking over P6b/P6c's liability calculation.

Across states, the asymmetric spouse control uses $20,000/$100,000 wages, with $10,000 health
and $20,000 traditional deferral on the second worker. AGI is $90,000, never $120,000; Roth
contributions stay wages. Joint exemptions are counted once. All four verified-zero jurisdictions
have separately sourced single, head and joint goldens and reject a federal subtraction.

## Golden mapping and validation

All **159 cases / 696 asserted numeric fields** are new, under `tests/us/p6a-w/golden.json`.
No existing baseline changes. Counts by 2026 jurisdiction, as cases/fields: AK 3/12, AZ 17/68,
CO 19/100, HI 27/114, ID 16/74, MT 7/33, NM 27/112, NV 3/12, OR 24/98, UT 10/49,
WA 3/12 and WY 3/12. Prior values do not exist; representative new values and their derivations are above.
The regional suite has 164 tests, including source hashes, inventory and rejection controls.

| Paths | Golden families |
| --- | --- |
| Conformity, standards, exemptions, zero floor | Each state's status cases, second-spouse exclusions, zero-income cases |
| Verified-zero and filing | AK/NV/WA/WY status cases; every golden's full candidate and adult-ID assertions |
| AZ SALT, medical, cash and section 68 | `AZ-salt-*`, `AZ-full-medical-*`, `AZ-charity-*`, `AZ-gift-ceiling`, `AZ-section68` |
| CO double addback, strict threshold and charity | `CO-high-income-*`, `CO-no-double-addback`, `CO-charity-*`, published net example |
| CO/MT SALT and standard benefit limits | Income/sales, capped-property and below-standard itemization cases |
| ID health-first ordering and SALT | Premium allocation, independent standard, pre-tax, property-cap and section-68 cases |
| HI cutoff and protected limitation | Cutoff/Pease boundaries and protected-medical-cap case |
| HI/OR current charitable and medical limits | Gift boundaries, standard-gift caps, medical-floor cases |
| OR pass and P6d handoff | Final subtraction once, preliminary zero, excluded-income/preserved-sales and section-68 cases |
| NM ratios, exemptions and dependents | Prorated SALT, four-decimal witness, status/phase/count cases |
| UT base/credit seam | All threshold/status boundaries and itemized credit-only case |

Combined-rule witnesses are independently worked above: AZ full medical plus cash floor, CO tax and
high-income addbacks, HI protected medical plus reduction/exemption, ID medical/premium allocation,
and NM deduction/exemption/addback ordering. No result is captured by running the engine.

Targeted tests, typecheck and scoped formatting pass. Six deliberate wrong readings are caught by
the relevant goldens: skipping NM four-decimal ratio rounding, removing HI medical protection,
deducting ID premiums twice, retaining OR income taxes, ignoring AZ's SALT cap, and applying CO's
high-income addback at the threshold. All mutations are restored before final validation.
After incorporating merged P6d from `origin/main`, exact `npm ci` pins are reinstalled and full
`npm run check` runs on the final tree. Final results are recorded in the PR.
