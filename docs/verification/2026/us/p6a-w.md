# P6a-W: West state tax bases and deductions

Issue [#458](https://github.com/yuorme/tax-visualizer/issues/458), parent
[#423](https://github.com/yuorme/tax-visualizer/issues/423), **tax year 2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Changes stay within `src/us/engine/state/base/regions/w/`, `tests/us/p6a-w/` and this note.
CA remains the shared pilot's responsibility. No production data, shared engine files, pre-P6a-W golden,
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
| HI | `hi-resident-base` | Independent elections; reject below-standard itemization; exemptions; tax cutoff; medical and Pease |
| ID | `id-resident-base`, `id-aftertax-health-deduction` | Independent elections; remove income/sales SALT; premium subtraction without duplication |
| MT | `mt-federal-taxable-base` | Federal taxable start and election; tax addback limited by SALT and standard benefit |
| NM | `nm-resident-base` | Federal deduction match; prorated income-tax addback; extra dependents and low/middle exemption |
| OR | `or-resident-base` | Larger state deduction required; Oregon income/sales taxes excluded; property retained; prorated §68 |
| UT | `ut-resident-agi-base` | AGI base; matched election for downstream credit; qualified-exempt threshold forwarded |

The supported West filing units follow the federal single, head-of-household or joint unit.
Separate-on-one-return and deduction allocations are rejected. This is a coverage statement, not a claim
that every state forbids separate returns: [Arizona permits separate state returns after a federal joint
return](https://azdor.gov/individuals), with community-property income, deduction and dependent allocation.
Those separate returns are outside P3's supported filing arrangements and this implementation.
Each supported public candidate iterable is reusable and has one group for a permitted deduction pair.
Oregon's smaller deduction pair and Hawaii's below-standard itemization return coverage gaps through both APIs.
Tests compare isolated West registration with production dispatch without mutating inputs.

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

Activating a disabled inventory returns an explicit coverage gap, guarded by its program ID even if
`model-status` is removed or changed. A missing `model-enabled: false` also fails. The health component is required;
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
  Oregon excludes supplied sales tax under ORS 316.821, including when elected federally.
- CO/MT need state versus local tax separation that P3 does not supply. Treat the input income payment
  as state tax, with no local component or payroll deductions supplied as SALT. This can overstate an
  addback when a caller instead supplies local occupational/income taxes. Do not infer payments from liabilities.
- [Schedule OR-A, pages 2–3](https://www.oregon.gov/dor/forms/FormsPubs/schedule-or-a-inst_101-007-1_2025.pdf)
  permits local income taxes paid within Oregon, including Portland Arts Tax, while excluding Oregon state tax.
  P3 supplies a combined state/local payment without its breakdown. Assume its local portion is zero and
  the whole income payment is Oregon state tax. This can understate itemization for local-tax payers;
  it does not mean local income tax is legally nondeductible. Sales elections permit neither sales tax
  nor a substituted income-tax payment. No new local/state split or payroll-tax payment is invented.
- Pass the same year's `options.federalData` for AZ/ID itemization, every OR deduction comparison and
  CO/MT deduction limits. P5 constructs hypothetical Schedule A even when federal standard is elected.
  AZ applies section 68 to its modified total; ID and OR with active §68 prorate removed tax, using rounded federal
  dollar lines and four-/three-place ratios, respectively, before rounding the removed tax.
  All dollar lines round to nearest whole dollar. CO reconstructs the signed
  federal AGI-minus-deductions amount before state adjustments and the final taxable-income floor.
- OR's nonitemizer allowance requires both federal and state standard elections, following
  [OR-17 (2021), code 363, page 70](https://www.oregon.gov/dor/forms/FormsPubs/publication-or-17_101-431_2021.pdf#page=70).
  Oregon itemization uses the current cash ceiling/floor under either federal election, with no second allowance.
  The [LRO analysis, page 5](https://www.oregonlegislature.gov/lro/Documents/The%20Impact%20of%20Title%20VII%20%28of%20H.R.%201%29%20on%20General%20Fund%20Revenue%20RR3_25.pdf#page=6)
  describes the 2026 provision as reinstating the earlier nonitemizer deduction with higher limits.
  This carries the published eligibility procedure forward; no superseding final 2026 instruction was located.
- [HI Announcement 2026-06, Act 35, pages 2–3](https://files.hawaii.gov/tax/news/announce/ann26-06.pdf)
  expressly confirms section 170 nonitemizer deductions and the itemizer floor for 2026. The substantive
  conformity is published, not merely inferred. Imported collector estimate metadata is preserved byte-for-byte;
  carried form procedures and projections still await final forms.
  UT instructions remain draft.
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
For §68, [Idaho Rule 121.02](https://files.dfm.idaho.gov/dfm-admin-website/rules/current/35/350101.pdf#page=20)
scales the removed tax by allowed federal itemization divided by itemization before §68.
The [last Form 40 worksheet under §68, page 8](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_10-30-2017.pdf#page=9)
rounds that ratio to four decimal places; the dollar lines and tax removal also round to whole dollars.
Form 40 line 14 first branches on the uncapped tax total: at/below the ceiling, remove line 5a;
above it, remove the positive difference between allowed SALT and property tax. At AGI $620,000,
$15,000 property + $10,000 state tax is below the adopted 2026 $40,400 ceiling, while MAGI
reduces allowed SALT to $10,000. A $30,000 mortgage gives $40,000 federal itemization, less the
full $10,000 line-5a tax = $30,000 state deduction. At property $30,400 the same branch applies;
at $30,401 the above-ceiling branch removes zero and retains $40,000. These discontinuities follow
the cited Form 40 worksheet; no superseding final 2026 instruction was located. Its structural procedure
is carried to 2026 with the current IRC ceiling, explicitly pending final forms.

Idaho's [conformity statute](https://legislature.idaho.gov/statutesrules/idstat/Title63/T63CH30/SECT63-3004/)
and [earlier nonitemizer instructions](https://tax.idaho.gov/taxes/income-tax/individual-income/instruction-2021/)
support carrying the actual federal nonitemizer gift allowance to the state standard line. With $100,000
AGI, $1,000 gifts and federal/state standard elections, $16,100 + $1,000 gives $82,900 taxable.
When federal itemization is elected, its nonitemizer allowance is absent: state standard remains $16,100,
giving $83,900. With a $30,000 mortgage and state itemization, either federal election gives
$30,000 + $500 allowed gifts = $30,500 deduction and $69,500 taxable, without a second $1,000 allowance.
This evidence supports carrying the actual federal allowance; it does not establish that every federal
itemizer must lose all Idaho standard-line charity. The
[2021 Form 40 standard worksheet, line 6](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_11-15-2021.pdf#page=10)
also accepts Schedule A cash gifts for worksheet filers (aged, blind or claimable dependents).
Those eligibility facts are outside this ordinary under-65, nonblind, nondependent slice. Their historical
worksheet is not proof of a universal prohibition, nor a final 2026 worksheet.
The added beneficial-election example has $2,000 mortgage, $15,000 state tax and $1,000 gifts at $100,000 AGI.
Federal itemization is $17,500, exceeding federal standard plus charity of $17,100. Removing state tax leaves
$2,500 Idaho itemization, below $16,100 state standard; the modeled deduction is $16,100 and taxable $83,900.

**HI:** [2026 official outline](https://files.hawaii.gov/tax/news/pubs/26outline.pdf) supplies
$8,000/$12,000/$16,000 standards and $1,144 per person.
[N-11 instructions](https://files.hawaii.gov/tax/forms/current/n11ins.pdf), lines 21–26 and the
total-itemized worksheet, supply the carried tax cutoff and Pease procedure. Single AGI
$99,999/$100,000/$100,001 with $5,000 income tax, $1,000 property and $10,000 mortgage gives deductions
$16,000/$11,000/$11,000. The cutoff is strict; property survives. Pease at $166,799/$166,800/$166,801
rounds to zero on $10,000 subject deductions; at $166,850, $50 × 3% = $1.50 rounds to $2.
At AGI $1 million, $85,000 medical gives $10,000 protected deduction; $1,000 property is
reduced by the $800 subject cap, leaving $10,200 and taxable $988,656 after the exemption.
The confirmed current gift ceiling/floor gives $59,500 from $100,000 gifts at $100,000 AGI.
N-11 page 15 directs ordinary filers to standard when itemized expenses are smaller. The nine old
below-standard worksheet probes now include $10,000 qualifying mortgage interest so the examples
also support normal itemized filing. Both APIs reject the original smaller-expense facts; an added standard
case with $7,501 medical expenses gives $8,000 deduction and $90,856 taxable after the $1,144 exemption.

**OR:** [OR-40 instructions](https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf),
deduction section, [ORS 316.695 and 316.821](https://www.oregonlegislature.gov/bills_laws/ors/ors316.html),
and the collector's 2026 LRO standards supply the independent state deduction calculation.
At $100,000 AGI, $2,000 property + $10,000 mortgage gives $12,000 itemization; $7,000 income tax
adds nothing, and the sales election also gives $12,000. Smaller itemized candidates are rejected;
standard is also rejected if supported itemization is larger. Equality permits either pair.
Gifts $499/$500/$501 give $0/$0/$1 before adding $5,000 eligible mortgage interest, leaving legal
$5,000/$5,000/$5,001 itemized deductions. Gifts $60,000/$60,001 both give $59,500 under the cash ceiling.
The same gift/medical boundaries are isolated for HI with its $10,000 mortgage control.
Single standard plus $2,000 gifts gives $2,910 + $1,000 = $3,910 only with federal standard too.
Federal itemization leaves only $2,910 and taxable $97,090. At $2,910 mortgage interest, both state
elections give $97,090 taxable; calculation and candidate enumeration cover each side of equality.
The supplied $8,000 final P6d subtraction gives $100,000 − $2,910 − $8,000 = $89,090;
preliminary zero gives $97,090. P6a does not calculate the subtraction.

**Federal high-income limitation:** P5's pinned official federal parameters supply 2/37 and current
thresholds. At AGI $1 million and modified itemized total $40,000, the reduction is
$40,000 × 2/37 = $2,162.162162. AZ/OR final deduction rounds to $37,838; taxable is $962,162.
ID with only $10,000 income tax has rounded federal deduction $9,459; the four-place ratio is 0.9459,
removing $9,459 and leaving zero. These cases isolate ordering rather than snapshot federal output.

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
[The Rivera ruling](https://www.tax.newmexico.gov/governments/2020/11/12/floyd-anna-rivera/) and the
[legislature's §7-2-2(N) presentation, pages 21–22](https://www.nmlegis.gov/handouts/ZFFSS%20073125%20Item%202%20NMTRI-MTC%20Tax%20impacts.pdf)
also require elected sales-tax addback and distinguish the §63 standard from the separate §170(p)
gift allowance. Thus the $20,000 itemization/$16,100 standard witness has a $3,900 addback under
either income or sales election; taxable is $83,900. On $60,000 wages with standard and gifts,
NM deducts $16,100, not P5's $17,100 combined amount, leaving $43,900 taxable.

**UT:** [2026 TC-40 draft](https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf), lines 7–19,
keeps taxable income at AGI and places deductions/dependents in the credit calculation. Goldens cover
one dollar below, at and above all three qualified-exempt thresholds. They assert the unaltered base
and forwarded threshold, without taking over P6b/P6c's liability calculation.

Across states, the asymmetric spouse control uses $20,000/$100,000 wages, with $10,000 health
and $20,000 traditional deferral on the second worker. AGI is $90,000, never $120,000; Roth
contributions stay wages. Joint exemptions are counted once. All four verified-zero jurisdictions
have separately sourced single, head and joint goldens and reject a federal subtraction.

## Golden mapping and validation

The final file has **211 cases / 914 asserted numeric fields**, all introduced by this PR.
Counts by 2026 jurisdiction, as cases/fields: AK 3/12, AZ 17/68, CO 22/119, HI 40/166,
ID 29/126, MT 7/33, NM 29/123, NV 3/12, OR 45/182, UT 10/49, WA 3/12 and WY 3/12.
The regional suite has 220 tests, including source hashes, inventory and rejection controls.
Relative to reviewed head `f166812`, round 2 corrects 18 cases / 37 numeric fields, changes inputs
in 16 cases, and adds 34 cases / 146 numeric fields. No case or assertion is deleted or weakened.
Every unmentioned old input, expectation and tolerance is unchanged; no pre-P6a-W golden changes.
Relative to `0cc983f`, round 3 corrects three cases / six numeric fields and adds six cases / 24 fields.
All 193 prior cases and every assertion survive; 190 prior cases are unchanged as parsed, with no input changes.
Relative to `a8bd623`, round 4 adds twelve cases / 48 numeric fields and changes no prior case, input or expectation.

| Paths | Golden families |
| --- | --- |
| Conformity, standards, exemptions, zero floor | Each state's status cases, second-spouse exclusions, zero-income cases |
| Verified-zero and filing | AK/NV/WA/WY status cases; every golden's full candidate and adult-ID assertions |
| AZ SALT, medical, cash and section 68 | `AZ-salt-*`, `AZ-full-medical-*`, `AZ-charity-*`, `AZ-gift-ceiling`, `AZ-section68` |
| CO double addback, strict threshold and charity | `CO-high-income-*`, `CO-no-double-addback`, `CO-charity-*`, published net example |
| CO/MT SALT and standard benefit limits | Income/sales, capped-property and below-standard itemization cases |
| ID health-first ordering and SALT | Premium allocation, independent standard, pre-tax, property-cap and section-68 cases |
| HI cutoff, protected limitation and election | Cutoff/Pease boundaries, protected medical, below-standard rejection and three status equalities |
| HI/OR current charitable and medical limits | Gift boundaries, standard-gift caps, medical-floor cases |
| OR pass, deduction legality and P6d handoff | Final subtraction once, preliminary zero, income/sales exclusion, equality and smaller-election rejections |
| NM ratios, exemptions and dependents | Prorated SALT, four-decimal witness, status/phase/count cases |
| UT base/credit seam | All threshold/status boundaries and itemized credit-only case |

Combined-rule witnesses are independently worked above: AZ full medical plus cash floor, CO tax and
high-income addbacks, HI protected medical plus reduction/exemption, ID medical/premium allocation,
and NM deduction/exemption/addback ordering. No result is captured by running the engine.

Targeted tests, typecheck and scoped formatting pass. Six original deliberate wrong readings are caught by
the relevant goldens: skipping NM four-decimal ratio rounding, removing HI medical protection,
deducting ID premiums twice, retaining OR income taxes, ignoring AZ's SALT cap, and applying CO's
high-income addback at the threshold. All mutations are restored before final validation.
Round-2 mutation checks also catch all five previously surviving groups: HI status cutoffs,
OR binding SALT cap, NM zero denominator, HI/OR nonitemizer AGI ceiling, and partial §68.
All eleven mutations are restored before final validation. `npm run check` runs after the final note edit;
the final result is recorded in the round-4 PR comment. Round 3 also checked targeted precision, eligibility
and equality mutations, restored before the final full check.

## Round-2 independent audit and corrected expectations

Before changing any project file, recomputed **all 113** reviewed OR/ID/CO/NM/HI goldens using
the official sources above and Python `Fraction` arithmetic. No project code, production formula or
engine output was imported. The audited input file SHA-256 was
`c5333e06cf89602f4c46028e06335c8da95f18fe02bd4a9083a723a4c1b93e32`.
Coverage was OR 24, ID 16, CO 19, NM 27 and HI 27, including every asserted return-line intermediate.
The three numerical contradictions and election/example problems were identified before implementation.
That round's arithmetic checked all 147 cases in those states at `0cc983f`, including new mixed-category
and signed-income cases. Round 3 below supersedes the three expectations that used an incorrect eligibility
interpretation or omitted state worksheet rounding. Detailed scratch calculations are not committed as a cell list.

These are the complete corrected families relative to `f166812`:

- `OR-sales-tax-preserved` is renamed `OR-sales-tax-excluded`, preserving its facts. Deduction
  $19,000 → $12,000 and taxable $81,000 → $88,000: only property plus mortgage survives.
- `NM-sales-no-addback` is renamed `NM-sales-tax-addback`, preserving its facts. Additions
  $0 → $3,900, adjusted income $100,000 → $103,900 and taxable $80,000 → $83,900; deduction stays $20,000.
- `NM-nonitemizer-charity`: deduction $17,100 → $16,100 and taxable $42,900 → $43,900, because
  §170(p) is separate from the §63 deduction NM adopts.
- The three OR gift-floor cases ($499/$500/$501) and three medical-floor cases ($7,499/$7,500/$7,501)
  retain their boundary facts and add $5,000 eligible mortgage interest. Deductions
  $0/$0/$1 → $5,000/$5,000/$5,001; taxable $100,000/$100,000/$99,999 → $95,000/$95,000/$94,999.
  Their original smaller-expense facts remain rejection regressions through both public APIs.
- The three HI gift-floor and three HI medical-floor cases retain those same boundary facts and
  add $10,000 eligible mortgage interest. Deductions $0/$0/$1 → $10,000/$10,000/$10,001;
  taxable $98,856/$98,856/$98,855 → $88,856/$88,856/$88,855. The $1,144 exemption is unchanged.
- The three HI single tax-cutoff cases add $10,000 eligible mortgage interest, preserving all cutoff
  facts. Deductions $6,000/$1,000/$1,000 → $16,000/$11,000/$11,000; taxable
  $92,855/$97,856/$97,857 → $82,855/$87,856/$87,857. This aligns the examples with N-11 page 15.
- `OR-standard-after-federal-itemized` changes only mortgage $25,000 → $2,000, so Oregon standard
  is actually the larger deduction. Its $2,910 deduction and $97,090 taxable expectation do not change.
  The former $25,000 fact is retained in a rejected-standard regression. No other input changes.

New rule witnesses independently establish the previously untested corrections:

- **ID/OR §68:** $10,000 tax plus $30,000 mortgage is $40,000 federal itemization before §68.
  Round 2 corrected the proration but still used full precision, producing $28,378 at $1 million
  and $29,595 at $650,600. Round 3 below supplies the missing worksheet rounding and replaces the
  latter expectation in each state. Full and partial mixed-category cases remain, along with OR's
  no-tax controls below/at/above the $640,600 limitation start.
- **CO signed amount:** wages $19,000/$20,000/$21,000 minus $25,000 federal itemization give
  −$6,000/−$5,000/−$4,000. Add back $5,000, then floor at zero: taxable $0/$0/$1,000.
  The reviewer's $20,000 case formerly returned $5,000. These are new cases, not changed baselines.
- **HI status limits:** HOH $149,999/$150,000/$150,001 with $20,000 mortgage, $1,000 property,
  $5,000 income tax and one dependent gives deductions $26,000/$21,000/$21,000 and taxable
  $121,711/$126,712/$126,713 after $2,288 exemptions. Joint $199,999/$200,000/$200,001
  with $30,000 mortgage gives $35,004/$30,004/$30,004 after rounded Pease reduction $996;
  taxable is $162,707/$167,708/$167,709 after $2,288 exemptions.
- **Remaining mutation witnesses:** OR property $60,000 at AGI $100,000/$620,000 permits only
  $40,400/$10,000, respectively; NM's zero tax denominator gives zero addback and $70,000 taxable
  with a $30,000 mortgage; HI/OR gifts $5,000 at AGI $1,000 permit only $600 nonitemizer charity.
  Those standards become $8,600/$3,510 and final taxable is zero; asserting the deductions catches
  a missing cash AGI ceiling despite the identical final zero. NM's sales/capped-tax mix also has
  the independently derived $20,200 addback and $69,800 taxable from the existing income-tax calculation.

## Round-3 worksheet corrections and regression evidence

Recomputed every affected case and added expectation from the official sources linked here, before
changing the formulas, using Python `Fraction` arithmetic without project formulas or engine output.
The revised suite first failed four tests against `0cc983f`: both partial §68 goldens, OR's mismatched
charity golden and HI's rejected-smaller-election test. After correction, all 207 regional tests pass.

**Oregon charity:** OR-17 code 363 expressly requires federal nonitemization and excludes the separate
allowance when Oregon itemizes. The LRO reinstatement description supports carrying that procedure to 2026.
The preserved $100,000-wage/$2,000-gift federal-itemizer case therefore has deduction
$3,910 → $2,910 and taxable $96,090 → $97,090. Its $1,500 state itemization remains below standard.
The existing paired-standard gift and state-itemized/federal-standard cases keep their expectations.

**§68 rounding:** The Idaho worksheet cited above uses four decimal places. Oregon's
[2017 OR-17, page 88](https://www.oregon.gov/obtp/Documents/Oregon%20Pub%2017%20-%202017%20Tax%20Year.pdf#page=88)
uses three places and demonstrates subtracting the rounded tax removal from the allowed federal total.
These are carried worksheet procedures; the former Pease rate/threshold and protected-category structure
are not imported into the new §68 calculation. No superseding 2026 ratio procedure was located.
For $650,600 AGI, $10,000 state tax and $30,000 mortgage, the current federal reduction is
min($40,000, $650,600 − $640,600) × 2/37 = $540.540541. Allowed federal itemization is
$39,459 after whole-dollar rounding; $39,459 / $40,000 = 0.986475.
Idaho's 0.9865 removes $9,865: deduction $29,595 → $29,594 and taxable $621,005 → $621,006.
Oregon's 0.986 removes $9,860: deduction $29,595 → $29,599 and taxable $621,005 → $621,001.
At $1 million, allowed federal itemization rounds to $37,838 and the ratio is 0.94595.
Both procedures give 0.946, removing $9,460 and preserving the $28,378 deduction / $971,622 taxable.
No-tax controls preserve the whole allowed federal deduction; removed tax cannot make the state line negative.

**Hawaii election:** N-11 page 15 directs ordinary filers with smaller itemization to standard.
The $7,501 medical-only case has $1 eligible medical expense against an $8,000 standard.
The added standard golden gives $100,000 − $8,000 − $1,144 = $90,856 taxable; both APIs reject its
itemized counterpart, which formerly returned $98,855. All nine former smaller gift/medical/cutoff facts
also assert rejection without removing the valid mortgage-controlled boundary cases.
One-dollar-below-standard rejections and equal-standard itemization cover single/head/joint statuses.
At $100,000 AGI, equality deductions $8,000/$12,000/$16,000 and exemptions $1,144/$2,288/$2,288
give taxable $90,856/$85,712/$81,712. The comparison uses itemization after Pease: $10,000 mortgage
at $1 million is reduced by $8,000 to $2,000 and is rejected despite exceeding standard before reduction.
Standard remains an allowed election when itemization is larger, as N-11 permits choosing not to itemize.

**Oregon equality:** The new standard-election counterpart preserves $2,910 mortgage and $100,000 wages,
giving $2,910 deduction and $97,090 taxable. Every golden checks direct calculation and the complete
candidate iterable, so changing the standard comparison from `>` to `>=` must fail this regression.

**Idaho evidence:** The added beneficial mismatched-election golden and the qualification in the Idaho
section distinguish this supported ordinary-filer convention from the historical worksheet's broader
eligibility. No Idaho charity expectation changes in this round.

Round-3 diff by 2026 jurisdiction: ID corrects one case / two numeric fields and adds one / four;
OR corrects two / four and adds one / four; HI adds four / sixteen. No cell combines two corrected rules;
each partial §68 case includes the new federal-line, ratio and removed-tax rounding stages worked above.
All other jurisdictions and imported fixture bytes remain unchanged. No finding is disputed.
Remaining limits include the six disabled inventories, AZ separate state arrangements, OR's missing
state/local payment split, ID's ordinary-filer charity scope and carried procedures awaiting final forms.

## Round-4 rounding audit and exact elections

Precision policy: this is a whole-dollar estimate, not a cent-accurate return preparer. Rounding that changes
whether an election is legal is material and gets exact, zero-tolerance tests through direct calculation and
candidate enumeration. No existing expectation, assertion, input or tolerance changes in this round.
All 199 cases at `a8bd623` remain identical as parsed. Eight new OR cases add 32 numeric fields, two HI cases
add eight, and two ID cases add eight. No new golden combines unrelated rule corrections.

### Oregon: exclude tax before rounding eligible lines

[Schedule OR-A](https://www.oregon.gov/dor/forms/FormsPubs/schedule-or-a_101-007_2025.pdf)
has whole-dollar entries. Line 5 excludes Oregon income tax; medical lines 1 and 3 round separately before
line 4 subtracts them; property tax enters line 6 and the cap at line 9; mortgage enters line 12; eligible
cash gifts enter line 18. Line 23 adds the eligible category lines. The
[OR-40 instructions, page 14](https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=14)
require whole dollars. The carried form structure uses current 2026 limits and gift definitions from the data.

When §68 is inactive, compute those Oregon-eligible lines directly. Do not round federal itemization and then
remove rounded Oregon tax: rounding does not distribute over subtraction. With $100,000 wages, $500 gifts,
$2,910.75 mortgage and $1,000.60 Oregon tax, eligible gifts are zero and mortgage rounds to $2,911.
Itemization gives $97,089 taxable. Both APIs must reject standard; the former false tie allowed standard
plus $500 gifts and incorrectly returned $96,590. The case with $600,005 wages, $47,911 medical and $15,000
Oregon tax also requires $2,911 itemization and $597,094 taxable. Its federal SALT cap is $11,898.50;
rounding federal total $14,809.125 to $14,809 and removing $11,899 falsely left $2,910.

Separate line-rounding witnesses prevent replacing this with a rounded net total. At $100,000 AGI,
$2,000.60 mortgage plus $909.60 property gives $2,001 + $910 = $2,911, not rounded total $2,910.
Medical $10,410.60 at $100,006 AGI gives line 1 $10,411 minus line 3 $7,500 = $2,911 and taxable $97,095.
At $100,007 AGI, medical $10,411.40 gives $10,411 minus rounded floor $7,501 = $2,910;
both state elections give $97,097 taxable. The latter rejects a rounded-net-expense implementation that
would instead produce $2,911 and reject standard. Each larger-itemized case rejects standard through both APIs.

With active §68, retain the separate historical tax-removal worksheet procedure from round 3. At $650,600
AGI, mortgage $3,077 and Oregon tax $750 give federal itemization $3,827 before limitation.
$3,827 × 35/37 = $3,620.135135, entered as $3,620; $3,620 / $3,827 rounds to 0.946.
Removed tax $750 × 0.946 = $709.50 rounds to $710 **before** subtraction, leaving exactly $2,910.
Both standard and itemized goldens give $647,690 taxable. Rounding the final difference instead gives $2,911
and wrongly rejects standard; the new mutation check catches that precise error.

### Complete West rounding inventory

The following inventory covers every explicit regional round, the shared rounds those formulas consume,
and the raw intermediate calculations intentionally retained for estimation. Form references identify the
entry being modeled, rather than treating every arithmetic operator as a separate dollar entry.

- **Common inputs and outputs:** `scheduleA` reuses P5's unrounded supported-category calculations;
  it does not add a rounding stage. `electedTax` validates the uncapped input without rounding it.
  `conformWages` rounds state AGI and any federal-taxable starting line. `makeBase` rounds the return's
  deduction, exemptions and supplied federal-tax subtraction independently, then subtracts these integer
  entries and floors taxable income at zero. There is no second rounding of the final taxable total.
  These are the ordinary AGI/deduction/exemption entries on each state's return, not a new federal calculation.
- **AZ:** [Form 140 instructions](https://azdor.gov/sites/default/files/document/FORMS_INDIVIDUAL_2025_140i.pdf),
  preparation instructions and lines 43–44, require nearest-dollar return entries. Standard and its capped
  gift increase remain raw until their final combined deduction is rounded; the standard itself is integer.
  Modified itemization keeps medical, mortgage, SALT, gifts and the current §68 calculation at input precision,
  then rounds the deduction at line 43. No hidden ratio rounding occurs. This remains an estimate of the final
  deduction, rather than rounding every internal federal/Arizona Schedule A worksheet entry.
- **CO:** [DR 0104 and DR 0104AD](https://tax.colorado.gov/sites/tax/files/documents/Book104_2025.pdf)
  require nearest-dollar entries. Round signed federal AGI minus deductions at DR 0104 line 1; round the
  state-tax addback at line 2; use that rounded addback before rounding the high-income addback at line 4.
  Round the net qualifying-gift subtraction at DR 0104AD line 12 after its AGI and fixed floors.
  The [tax-addback worksheet](https://tax.colorado.gov/income-tax-topics-state-income-tax-addback) limits
  the amount before the final line-2 round; no ratio is involved. The signed starting line uses JavaScript's
  nearest-integer operation; negative half-dollar ties can differ by one dollar from rounding the magnitude.
- **HI:** [N-11 instructions](https://files.hawaii.gov/tax/forms/current/n11ins.pdf), page 11 and
  Worksheet A-1, require whole-dollar entries and permit adding source amounts before rounding their line total.
  Round the aggregate medical expense at A-1 line 1 and AGI floor at line 3, then subtract at line 4/return 21a.
  This round corrects the former rounded-net-medical shortcut. Round eligible tax and property separately
  at A-2 lines 5 and 6; mortgage at A-3 line 10; eligible cash gifts at A-4 line 15/return 21d.
  The Pease helper rounds the smaller subject-cap/AGI reduction at total-itemized worksheet line 10 and
  subtracts it at line 11/return 22. Rounding the minimum equals taking the minimum of its rounded operands,
  so this matches the dollar entries at worksheet lines 5 and 9. Total and protected medical are already
  integers. Compare this final deduction with standard exactly. Standard plus capped nonitemizer gifts
  rounds at its return deduction entry; person-count exemptions are already integer at line 25.
- **ID:** [Form 40/39R booklet](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf),
  general rounding and Form 40 lines 13–16, require whole-dollar return amounts. Round income/sales tax
  and property at Schedule A lines 5a/5b before summing line 5d and testing the Form 40 line-14 branch.
  This round fixes that material branch boundary. `itemizedAfterTaxRemoval` rounds federal before/after-§68
  dollar lines, rounds the ratio to four places, rounds tax before scaling and the scaled removal, and then
  subtracts it for line 15. The four-place rule comes from the last
  [§68 worksheet](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_10-30-2017.pdf#page=9).
  Standard plus the actual federal gift allowance rounds at line 16. Health allocation keeps raw premiums
  and medical excess through the health-first allocation and rounds the result at Form 39R line 18
  (health worksheet line 10); its reported medical allowance is separately rounded at worksheet line 6.
  This health calculation retains intermediate precision as an estimate, rather than rounding every
  worksheet entry. No new election comparison is made from those intermediate health amounts.
- **MT:** [Form 2 instructions, Worksheet B](https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2025_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf)
  carry the federal starting lines and compute the state-tax addition at Schedule I, Part I, line 4.
  The formula rounds its federal-taxable starting amount and rounds the minimum allowed addback once
  at that addition line. SALT/standard-benefit operands retain P5 precision until that round.
  The resulting base sums integer entries. No decimal allocation ratio applies to this full-year slice.
- **OR:** Inactive §68 rounds only the eligible OR-A lines described above, including medical lines 1 and 3
  before line 4, and sums them for line 23. Active §68 uses rounded federal dollar lines, a three-place ratio,
  and separately rounded removed tax under OR-17 page 88, before the exact election comparison.
  Standard plus eligible nonitemizer gifts rounds at the final deduction entry; the P6d subtraction rounds
  independently. The inactive path never reconstructs eligible expenses by subtracting rounded Oregon tax.
- **NM:** [PIT-1 instructions](https://realfile.tax.newmexico.gov/2025pit-1-ins.pdf), general instructions
  and the line-10 worksheet, prescribe whole-dollar entries and a four-decimal ratio at worksheet line 3.
  The formula rounds that ratio first, then the bounded tax addback at PIT-1 line 10. The final chosen
  deduction rounds at line 12. Extra-dependent amounts are integer; low/middle-income phase-down retains
  intermediate precision through worksheet lines 5–7 and rounds the multiplied total at line 8/PIT-1 line 14.
  This is an estimate of that return entry; it does not reproduce each interim worksheet dollar rounding.
  All deduction elections must match federal, independent of these rounding stages.
- **UT:** [TC-40 draft instructions](https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf),
  “Rounding Off to Whole Dollars,” require nearest-dollar entries. This base rounds AGI through
  `conformWages` for the line-7 state-income entry. Deduction/exemptions remain zero here; the qualified-exempt
  threshold is an integer data amount forwarded without rounding or subtraction. Credits belong downstream.
- **AK/NV/WA/WY:** The shared verified-zero rule returns integer zero bases. There are no expense, ratio,
  deduction or subtraction rounding steps to reproduce in these jurisdictions.

The retained AZ/ID-health/CO/MT/NM precision conventions can differ by small dollar amounts from a full
paper worksheet. They do not justify changing the locked goldens or adding filing-level cent precision here.
The Oregon and Hawaii legal-election boundaries and Idaho's large SALT-branch discontinuity receive exact
tests instead of a relaxed tolerance. The published/carryforward 2026 scope limits remain as recorded above.

### Other audit boundary evidence and validation

HI medical $15,500.40 at $100,007 AGI rounds to $15,500 − $7,501 = $7,999, below $8,000 standard.
Both APIs reject itemization; the new standard golden gives $100,007 − $8,000 − $1,144 = $90,863 taxable.
Medical $15,500.60 at $100,006 AGI instead gives $15,501 − $7,500 = $8,001 and $90,861 taxable.
ID at $620,000 AGI, $10,000 income tax and $30,000 mortgage uses rounded property $30,400.40 → $30,400
or $30,400.50 → $30,401 before the $40,400 branch. The former removes $10,000 and gives $30,000 deduction /
$590,000 taxable; the latter removes zero and gives $40,000 deduction / $580,000 taxable. Without rounding
the input lines first, the former incorrectly enters the latter branch and changes taxable income by $10,000.

All new arithmetic was independently recomputed with exact fractions, without importing engine functions.
The first revised Oregon suite failed seven tests at `a8bd623`; the subsequent audit regressions separately
failed the HI medical amount/rejection and ID branch tests before those fixes. All 220 regional tests now pass.
Six deliberate mutations are caught: federal reconstruction without §68, rounding only the final category sum,
rounding net medical instead of its lines, moving tax rounding after subtraction, HI's net-medical shortcut,
and ID's unrounded payment branch. Each source mutation is restored before final `npm run check`.
No finding is disputed; final full-check results are recorded in the round-4 PR comment.
