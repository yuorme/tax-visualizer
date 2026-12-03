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
- `options.localIncomeTaxPaid` supplies the local income tax paid in either pass. Omission assumes zero.
  Colorado excludes the local share from its state-tax addback. Montana has no local wage income tax.
- Oregon includes the rounded local payment on OR-A line 5 under federal standard or income-tax itemization.
  A federal sales-tax election requires zero on line 5. Line 9 caps the sum of local and property tax.
  [Schedule OR-A instructions, pp. 2–3][or363-sales]
- Pass the same year's `options.federalData` for AZ/ID itemization, every OR deduction comparison and
  CO/MT deduction limits. P5 constructs hypothetical Schedule A even when federal standard is elected;
  the West wrapper enters each category and worksheet dollar line before state comparisons.
  AZ applies section 68 to its modified total; ID and OR with active §68 prorate removed tax, using rounded federal
  dollar lines and four-/three-place ratios, respectively, before rounding the removed tax.
  All dollar lines round to nearest whole dollar. CO reconstructs the signed
  federal AGI-minus-deductions amount before state adjustments and the final taxable-income floor.
- OR subtracts the eligible nonitemizer gift before OR-40 line 15 when both returns elect standard, following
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
subtract $2,500 AGI floor then $500, yielding its published $9,500 subtraction. The fixture enters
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
With both standard elections, a single filer's $2,000 gift reduces AGI to $99,000 before the $2,910 deduction.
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
line 5 enters $10 × 15% = $1.50 as $2; line 6 gives $2,500 − $2 = $2,498.
Cases retain maximum-AGI boundaries,
single exclusion from extra-dependent deductions, and joint dependent counts zero/one/two.
Round 5 corrects that single $20,010 expectation and taxable income to $1,412. The earlier arithmetic
rounded the net $2,498.50 instead of entering the worksheet reduction first.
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
Relative to `54f6329`, round 5 corrects one NM case / two numeric fields and adds 23 cases / 103 numeric fields.
All 210 other prior cases and every prior input remain identical as parsed; final total is 234 cases / 1,017 fields.
Relative to `f3e62e8`, round 6 corrects one CO case / two numeric fields and adds six cases / 28 numeric fields.
All 233 other prior cases and every prior input are identical as parsed; total is 240 cases / 1,045 fields.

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
  Hawaii's deduction becomes $8,600. Oregon's AGI falls to $400 before the $2,910 standard deduction.
  Both have zero taxable income. The intermediate lines detect a missing ceiling. NM's sales/capped-tax mix also has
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

## Complete West rounding inventory (updated in round 6)

The following inventory covers the regional entries and the shared rounds those formulas consume.
Form references identify the entry being modeled. Source amounts that share one form line are added before
rounding that entry; distinct form/worksheet dollar entries round before subtraction, allocation or comparison.

- **Common inputs and outputs:** `scheduleA` reuses P5's supported categories, with a West wrapper for dollar
  entries. Schedule A medical lines 1 and 3 round before line 4 subtracts; tax lines 5a and 5b round before
  line 5d adds. The carried SALT worksheet rounds its phase-down at line 7 before subtracting at line 8,
  applying the minimum-cap floor and bounding the tax sum. Mortgage and cash gifts enter as dollar lines.
  [Publication 526 Worksheet 2, lines 12–13](https://www.irs.gov/publications/p526) enters the cash ceiling.
  [Publication 505 Worksheet 2-5, lines 3–6](https://www.irs.gov/publications/p505) enters gifts and the AGI floor;
  subtract those dollar entries after applying the ceiling;
  the resulting categories sum before the rounded §68 reduction is subtracted. AGI enters rounded first.
  `electedTax` only validates the uncapped source amount; each consuming form rounds its payment entry.
  `conformWages` rounds state AGI and any federal-taxable starting line. `makeBase` rounds the return's
  deduction, exemptions and supplied federal-tax subtraction independently, then subtracts these integer
  entries and floors taxable income at zero. There is no second rounding of the final taxable total.
  These are the ordinary AGI/deduction/exemption entries on each state's return, not a new federal calculation.
- **AZ:** [Form 140 instructions](https://azdor.gov/sites/default/files/document/FORMS_INDIVIDUAL_2025_140i.pdf),
  preparation instructions and lines 43–44, require nearest-dollar return entries. Standard and its capped
  gift increase round at the final combined deduction; because standard is integer, this equals adding the
  rounded capped gift increase. Modified itemization uses the rounded Schedule A SALT, mortgage and cash-gift
  lines. Arizona medical expenses and their state floor enter separately before subtraction. Sum those dollar
  entries before subtracting the rounded current §68 reduction at line 43. No allocation ratio applies.
- **CO:** [DR 0104 and DR 0104AD](https://tax.colorado.gov/sites/tax/files/documents/Book104_2025.pdf)
  require nearest-dollar entries. Import supplied positive federal taxable income as a single dollar entry
  at DR 0104 line 1. Reconstruct only losses hidden by P5's taxable-income zero floor, rounding that signed
  AGI-minus-deductions difference once. Round the
  state-tax addback at line 2; use that rounded addback before rounding the high-income addback at line 4.
  Enter qualifying gifts, cash ceiling and AGI floor separately before subtraction; subtract the integer
  fixed floor for DR 0104AD line 12. The federal itemized deduction also enters rounded before the high-income
  limit. Both CO and MT import rounded federal SALT, property and deduction entries before the addback bounds.
  The [tax-addback worksheet](https://tax.colorado.gov/income-tax-topics-state-income-tax-addback) limits
  the amount before the final line-2 round; no allocation ratio is involved.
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
  Standard plus the actual federal gift allowance rounds at line 16; integer standard makes this equivalent
  to rounding the allowance separately. The health worksheet rounds premiums and other medical at lines 1
  and 3 before summing line 4; round the AGI floor at line 5 before the line-6 subtraction. Lines 7–10 allocate
  those integer entries health-first. Standard deducts the rounded premium without an itemized allocation.
- **MT:** [Form 2 instructions, Worksheet B](https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2025_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf)
  carry the federal starting lines and compute the state-tax addition at Schedule I, Part I, line 4.
  The formula rounds its federal-taxable starting amount and imports federal SALT, property and deduction
  as individual dollar entries before subtracting and bounding Worksheet B's addback.
  The resulting base sums integer entries. No decimal allocation ratio applies to this full-year slice.
- **OR:** Inactive §68 rounds only the eligible OR-A lines described above, including medical lines 1 and 3
  before line 4, and sums them for line 23. Cash gifts and their floor also round before subtraction.
  Active §68 builds the federal total from individually rounded Schedule A entries, then the rounded
  reduction and allowed federal total, a three-place ratio,
  and separately rounded removed tax under OR-17 page 88, before the exact election comparison.
  The eligible nonitemizer gift rounds on OR-ASC. The P6d federal tax subtraction rounds on its own line.
  The inactive path never reconstructs eligible expenses by subtracting rounded Oregon tax.
- **NM:** [PIT-1 instructions](https://realfile.tax.newmexico.gov/2025pit-1-ins.pdf), general instructions
  and the line-10 worksheet, prescribe whole-dollar entries and a four-decimal ratio at worksheet line 3.
  Enter elected tax and property separately as dollar lines before summing the denominator. Round the ratio,
  import allowed SALT as a dollar entry, then round the product at worksheet line 5 before bounding it by the
  rounded federal deduction's standard benefit. The final chosen deduction rounds at PIT-1 line 12.
  NM's ratio stays as an integer in ten-thousandths through the dollar product; OR/ID do the same in
  thousandths/ten-thousandths. All three use BigInt quotient/remainder half-up rounding before comparison.
  Extra-dependent amounts are integer; round the low/middle-income reduction at worksheet line 5 before
  subtracting it at line 6 and multiplying the integer per-person allowance at line 8/PIT-1 line 14.
  All deduction elections must match federal, independent of these rounding stages.
- **UT:** [TC-40 draft instructions](https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf),
  “Rounding Off to Whole Dollars,” require nearest-dollar entries. This base rounds AGI through
  `conformWages` for the line-7 state-income entry. Deduction/exemptions remain zero here; the qualified-exempt
  threshold is an integer data amount forwarded without rounding or subtraction. Credits belong downstream.
- **AK/NV/WA/WY:** The shared verified-zero rule returns integer zero bases. There are no expense, ratio,
  deduction or subtraction rounding steps to reproduce in these jurisdictions.

CO/MT/NM consume the supplied P5 federal lines as whole-dollar entries; they do not reconstruct a different
federal return. P5's internal precision is outside this region's ownership. No specified West worksheet round
is deferred merely because this is an estimate. The published/carryforward 2026 scope limits remain as above.

## Round-4 boundary evidence and validation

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

## Round-5 fixes and verification

Precision policy: the goal is a solid whole-dollar estimate, not cent accuracy. Implement every rounding step
the forms specify before a comparison; do not defer a known worksheet round as an estimation shortcut.
A residual difference that appears only in a constructed case within $1 of an exact election tie is **minor,
not blocking**. This qualification does not relax any golden assertion or tolerance. The reported Oregon and
Hawaii cases have exact tests for both accepted and rejected elections through direct calculation and reusable
candidate enumeration. Idaho's $10,000 discontinuity remains material.

### Blocking findings

**Oregon with active §68:** The regional Schedule A wrapper now rounds individual entries before summing
the federal worksheet, applying the rounded reduction and calculating Oregon's three-place removal ratio.
The [2026 draft Schedule A, lines 1–5 and 8](https://www.irs.gov/pub/irs-dft/f1040sa--dft.pdf#page=2),
[IRS Publication 505 Worksheet 2-5](https://www.irs.gov/publications/p505),
[Publication 526 Worksheet 2](https://www.irs.gov/publications/p526) and the
[carried Oregon removal worksheet, page 88](https://www.oregon.gov/obtp/Documents/Oregon%20Pub%2017%20-%202017%20Tax%20Year.pdf#page=88)
identify the separate entries. Rates and thresholds still come exclusively from the pinned data.

At $640,610 wages, medical $50,957, Oregon tax $1,000 and gifts $500, medical line 3 is
$48,045.75 → $48,046. Eligible medical is $2,911; gifts are below their floor. Federal itemization before
§68 is $3,911. The $10 threshold excess gives $10 × 2/37 = $0.540540… → $1 reduction, leaving $3,910.
$3,910 / $3,911 → 1.000; remove $1,000, leaving $2,910. Both elections qualify. Code 363 subtracts $500
before the $2,910 standard deduction, giving **$637,200 taxable**. Itemization gives **$637,700**.
The former implementation rejected standard and gave $637,699 itemized. Two separate goldens preserve both choices.

**Cash-gift floor:** Round the gift and floor entries before subtraction, following Publication 505
Worksheet 2-5, lines 3–6. Publication 526 Worksheet 2, lines 12–13 supplies the separate cash ceiling.
The states use these federal gift definitions. At $100,100 AGI, $500.50 enters as $501.
Oregon gifts of $3,411 leave $2,910 on OR-A, tying standard. Under standard, code 363 reduces line 15 to
$99,100. Subtracting $2,910 on line 18 gives **$96,190 taxable**. Itemization gives **$97,190**,
replacing the erroneous $97,189. Both elections have goldens. Hawaii gifts
$8,500 leave **$7,999**, so itemization is rejected through both APIs. Its standard counterpart deducts
$8,000 plus the $1,000 nonitemizer allowance and $1,144 exemption, giving **$89,956 taxable**.
These calculations follow the confirmed [Hawaii §170 conformity](https://files.hawaii.gov/tax/news/announce/ann26-06.pdf#page=3).
Fractional-gift controls use Oregon $3,410.60 → $3,411 and Hawaii $8,500.60 → $8,501 before the same $501 floor.
Oregon still permits both elections; Hawaii's $8,000 itemization now qualifies. Both choices have goldens.

### Should-fix and the complete audit

**Idaho fractional SALT:** The new golden uses $620,000 wages, $30,000 mortgage, $10,000.40 elected tax
and $30,400.40 property. Individually rounded payments total $40,400, so Form 40 removes $10,000 and leaves
$30,000 deduction / **$590,000 taxable**. Summing raw payments before rounding incorrectly exceeds the ceiling
and gives $580,000. The new case catches both that mutation and removing the elected-tax round alone.

The updated inventory above audits every West calculation, including amounts feeding candidate comparisons,
and removes the previously retained intermediate-precision shortcuts. Additional independent witnesses are:

- **SALT phase-down:** The [carried IRS SALT worksheet, lines 6–10](https://www.irs.gov/pub/irs-pdf/i1040sca.pdf)
  enters the phase-down separately. At $600,005, $95,005 × 30% = $28,501.50 → $28,502;
  $40,400 − $28,502 = $11,898. Oregon property $20,000 gives $588,107 taxable. Rounding only the cap gives
  $11,899 and fails. At active §68, mortgage $3,076.60 → $3,077 and tax $750.60 → $751 sum to $3,828;
  reduction $206.918918… → $207 leaves $3,621. Ratio 0.946 removes $710, leaving $2,911 and $647,689 taxable.
  Standard is rejected; the old combined-total rounding falsely produced a $2,910 tie.
- **AZ/ID gifts and AZ categories:** The same $3,411 − $501 gives $2,910 itemization under both states'
  federal definitions. Arizona's $2,000.40 mortgage, $909.40 property and $500.40 fully deductible medical
  enter as $2,000 + $909 + $500 = $3,409, giving $96,691 taxable. A rounded aggregate gives $3,410 instead.
- **CO/MT imported entries:** Their worksheets import the supplied P5 federal lines as dollar entries.
  Tax and property of $10,000.40 each supply P5 SALT $20,000.80 → $20,001; property enters $10,000.
  With $30,000 mortgage, supplied federal deduction $50,000.80 → $50,001 and signed/floored federal start
  $49,999.20 → $49,999 give a $10,001 addback and $60,000 taxable in each state. Reconstructing a different
  federal return is outside this region. The CO taxable-start control imports the supplied federal taxable
  income $83,500.20 → $83,500; round 6 corrects its former $83,501 expectation from rounding the AGI and
  deduction separately. Its charity control gives
  $1,001 − $501 − $500 = $0 subtraction, not a rounded $0.50 → $1.
- **ID health:** The health worksheet separately enters premiums $10,000.60 → $10,001 and other medical
  $4,999.60 → $5,000. At $100,006 AGI, its $7,500.45 floor enters as $7,500; line 6 is $7,501 and the
  itemized health subtraction is $2,500. Schedule A instead aggregates the expenses on one line:
  $15,000.20 → $15,000, giving $7,500 itemization. State AGI is $97,506 and taxable is $90,006.
  Standard takes the full $10,001 premium: AGI $90,005 and taxable $73,905. Both allocations have goldens.
- **NM ratio and exemption:** Tax $10,004.60 → $10,005 and property $89,995.40 → $89,995 give ratio
  0.10005 → 0.1001. Allowed SALT $40,400 × 0.1001 = $4,044.04 → $4,044 addback; with $50,400 federal
  deduction, taxable is $53,644. Raw payments instead give 0.1000 and a $4,040 addback. At joint AGI $30,005,
  the exemption worksheet enters $0.50 reduction as $1 before subtraction: $2,499 × four people = $9,996,
  plus the $4,000 extra-dependent deduction gives $13,996. Multiplying the raw per-person net gives $13,998.

**The only changed existing expectation** is `NM-single-phase-20010`: exemption **$2,499 → $2,498** and
taxable **$1,411 → $1,412**. [PIT-1 instructions, pages 20 and 25](https://realfile.tax.newmexico.gov/2025pit-1-ins.pdf#page=26)
require whole-dollar entries; low/middle-income worksheet line 5 rounds $10 × 15% = $1.50 to $2 before
line 6 subtracts from $2,500. This independently verified audit correction changes two fields in one case.
No existing input, assertion, tolerance or unrelated expectation changes, and no cell combines two corrections.

| 2026 jurisdiction | Existing cases / fields changed | Added cases / fields | Final cases / fields |
| --- | --- | --- | --- |
| AZ | 0 / 0 | 2 / 8 | 19 / 76 |
| CO | 0 / 0 | 3 / 16 | 25 / 135 |
| HI | 0 / 0 | 3 / 12 | 43 / 178 |
| ID | 0 / 0 | 4 / 20 | 33 / 146 |
| MT | 0 / 0 | 1 / 5 | 8 / 38 |
| NM | 1 / 2 | 2 / 10 | 31 / 133 |
| OR | 0 / 0 | 8 / 32 | 53 / 214 |

The other five jurisdictions are unchanged. Total: **234 goldens / 1,017 numeric expectations** and
**243 regional tests**. A parsed comparison against `54f6329` preserves all 211 prior cases and every input,
with exactly the one correction above. Exact-fraction arithmetic independently verifies all 23 additions
and that correction without importing engine code. The final regressions fail 20 tests against `54f6329`.
Twelve deliberate source mutations are caught: raw Schedule A totals; raw gift floor; raw gift entry;
raw SALT phase-down; late Oregon tax round; raw Idaho elected tax; combined Idaho payment round;
raw Idaho health floor; raw CO/MT addback operands; rounded-net CO start; raw NM ratio payments;
and rounded-net NM exemption. Every mutation is restored byte-for-byte before full validation.
Final full-check results are recorded in the round-5 PR comment. No finding is disputed.

## Round-6 ratio arithmetic, federal import and regression coverage

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`; class Normal.
The round-5 review identified binary floating-point rounding below an exact ratio half, an incorrectly
reconstructed positive Colorado starting line, three missing mutation witnesses and a source attribution error.
All changes remain within the owned regional engine, tests and this note. No data or shared formula changes.
The round-5 precision policy remains: a residual constructed difference within $1 of an exact election tie is
minor, not blocking. These fixes preserve exact assertions and every other existing expectation.

### New Mexico ratio and product

The [PIT-1 line-10 worksheet, lines 3–5](https://realfile.tax.newmexico.gov/2025pit-1-ins.pdf#page=24)
rounds the payment ratio to four decimals, then imports the SALT entry and multiplies by that ratio.
`roundedRatio` scales the nonnegative integer numerator with BigInt before division, compares twice the
remainder with the divisor for half-up rounding, and returns an integer number of ratio units. Keep those
units through the dollar product; no intermediate decimal ratio is formed. This also avoids multiplying
JavaScript numbers before conversion when the scaled product would exceed the safe integer range.

For $100,000 wages, $10,000 mortgage, $9,015.40 elected tax and $90,984.60 property, the rounded entries are
$9,015 and $90,985. The exact ratio is $9,015 / $100,000 = 0.09015, rounded to 902 ten-thousandths (0.0902).
$40,400 × 902 / 10,000 = $3,644.08 → $3,644. The $50,400 federal deduction exceeds standard by $34,300,
so the addback is not benefit-limited: **$100,000 + $3,644 − $50,400 = $53,244 taxable**.
The old divide-before-scale expression produced 901.4999999999999 and $53,240 taxable.
The golden checks direct calculation and reusable candidate enumeration, including the $3,644 return line.

A separate audit witness catches converting the ratio back to a float for the dollar product. At $556,333
wages, $30,000 mortgage, $30 elected tax and $99,970 property, the ratio is 3 ten-thousandths (0.0003).
P5 supplies SALT $40,400 − ($556,333 − $505,000) × 30% = $25,000.10, imported as $25,000.
The supplied deduction $55,000.10 enters as $55,000. The product is exactly $25,000 × 3 / 10,000 = $7.50,
which rounds to $8. **$556,333 + $8 − $55,000 = $501,341 taxable**. Multiplying by the binary decimal
0.0003 instead gives 7.499999999999999 and an incorrect $7 addback. This new golden also checks both APIs.

### Colorado federal starting entry

[DR 0104 instructions, line 1, page 8](https://tax.colorado.gov/sites/default/files/documents/Book104_2025.pdf#page=8)
imports federal taxable income. Positive supplied taxable income now rounds directly; only a loss hidden by
P5's zero floor is reconstructed from the signed AGI-minus-deductions difference before rounding.
The existing $100,100.60 wage / $500.40 gift control supplies $83,500.20 federal taxable income, so its
**taxable and signedFederalTaxableIncome expectations both change $83,501 → $83,500**.
Its other expectations and all inputs remain unchanged. This is the only corrected existing case in round 6.
A new loss control uses $10,000.40 wages and a supplied $16,600.60 deduction: −$6,600.20 enters as −$6,600,
while final taxable income is zero. It guards against losing signed losses or independently rounding operands.

### Three requested round-removal witnesses

- **Oregon cash ceiling:** At $1,620,086 AGI and $1 million gifts, Publication 526 Worksheet 2 enters
  $972,051.60 as $972,052; Publication 505's floor is $8,100.43 → $8,100. Eligible gifts total $963,952.
  §68 reduces this by $963,952 × 2/37 = $52,105.513513… → $52,106, leaving $911,846 deducted and
  **$708,240 taxable**. Leaving the ceiling unrounded produces $708,239 instead.
- **Idaho Schedule A medical floor:** At $100,020 AGI and $20,000 medical, line 3 enters
  $7,501.50 as $7,502. Line 4 is $12,498; **taxable is $87,522**. Without that floor round, federal
  itemization rounds up to $12,499 and incorrectly gives $87,521.
- **New Mexico imported SALT:** $1,000.25 each of elected tax and property enter the state ratio as
  $1,000 / $2,000 = 0.5. P5 supplies SALT $2,000.50, imported as $2,001; its half allocation is
  $1,000.50 → $1,001. With $30,000 mortgage and $32,001 rounded federal deduction,
  **$100,000 + $1,001 − $32,001 = $69,000 taxable**. Scaling the unrounded SALT entry instead gives $68,999.

These are separate goldens and preserve the prior fixtures. The helper comment and inventory now cite
Publication 505 for the floor and Publication 526 Worksheet 2, lines 12–13 for the cash ceiling.

### Other ratio and percentage audit

Oregon's three-place and Idaho's four-place tax-removal ratios had the same divide-before-scale structure;
both now use `roundedRatio`, retain integer ratio units and use it again for the removed-tax dollar product.
Existing partial/full §68, ratio-rounding and separately rounded removal goldens remain unchanged.
Zero-denominator branches keep their prior behavior. CO/MT have no allocation ratio, and UT/zero-base states
have no percentage-based deduction calculation in this slice.

The other percentage operations were checked against the pinned decimal data: AZ standard charity (1) and
medical (0); the 0.6 gift ceiling and 0.005 floor; SALT phase-down (0.3); Schedule A/state/health medical (0.075);
HI's protected-category Pease AGI reduction (0.03) and subject cap (0.8); and NM exemption reductions (0.15/0.1).
An independent exact-integer midpoint scan checks every whole-dollar operand from zero through $2 million
for all eight nontrivial rates, covering the fixture range. No float-down was found. The negatively represented
pinned rates have representation error smaller than half an output ULP at an exact half-dollar product;
multiplication rounds back to that representable half. The other pinned rates are exact or represented above
their decimal values. §68 multiplies integer entries by the data's integer numerator and divides by the odd
denominator 37, so its exact result cannot be a half dollar. Count multiplications use integer dollar entries.
No additional percentage formula or existing expectation needs a correction for this finding.

The new utility test cancels the common factor 450,359,962,720 from
811,999,012,784,160 / 9,007,199,254,400,000 × 10,000, leaving exactly 901.5 → 902. Both input integers are
safe, but their scaled product is not; ordinary number multiplication/division instead gives
901.4999999999999. This test specifically rejects scaling with unsafe floating-point integer multiplication.

| 2026 jurisdiction | Existing cases / fields changed | Added cases / fields | Final cases / fields |
| --- | --- | --- | --- |
| CO | 1 / 2 | 1 / 5 | 26 / 140 |
| ID | 0 / 0 | 1 / 4 | 34 / 150 |
| NM | 0 / 0 | 3 / 15 | 34 / 148 |
| OR | 0 / 0 | 1 / 4 | 54 / 218 |

The other eight jurisdictions' goldens are unchanged. Total: **240 goldens / 1,045 numeric expectations**
and **250 regional tests**, including the new integer-scaling unit test. An independent exact-fraction script
checks all six additions and the Colorado correction without importing engine code. A parsed diff against
`f3e62e8` preserves all 234 prior cases and every input; only the two authorized Colorado fields change.
No changed cell combines two corrected rules: the ratio-midpoint and dollar-product regressions are separate.

With the prior source and original test runner, the final goldens fail four tests at `f3e62e8`.
Ten independent mutations are caught: divide-before-scale; convert the dollar-product ratio back to decimal;
remove the gift-ceiling round; remove Schedule A's medical-floor round; remove imported SALT rounding;
defer imported SALT rounding until after allocation; round exact halves down; scale with unsafe integer
multiplication; reconstruct positive Colorado income from separately rounded operands; drop Colorado's losses.
The literal SALT-round removal violates the integer helper's input contract; the separate deferred-round
mutation returns $68,999 and fails the expected $69,000. All mutated sources are restored byte-for-byte before
full validation. Full-check results are recorded in the round-6 PR comment. No finding is disputed.

## Round 7 — Colorado half-dollar losses and Idaho tax removal

Coder Codex Astra (`gpt-6.2-astra`), effort `high`.

Colorado DR 0104 line 1 carries a federal loss as a negative amount. The whole-dollar convention rounds
a magnitude of 50 cents up to the next dollar. A single filer with $30,000 wages, $21,500.50 mortgage
interest and $9,000 deductible state income tax has a $30,500.50 deduction. The $500.50 loss enters
line 1 as **−$501**. The deduction exceeds the $16,100 standard deduction by $14,400.50, so the full $9,000
enters line 2. With no other adjustments, **Colorado taxable income is $8,499**.
[DR 0104, page 8](https://tax.colorado.gov/sites/default/files/documents/Book104_2025.pdf#page=8) ·
[Colorado addback worksheet](https://tax.colorado.gov/income-tax-topics-state-income-tax-addback) ·
[IRS Publication 17, rounding off dollars](https://www.irs.gov/publications/p17#en_US_2025_publink1000170585)

The second golden uses $32,767.06 wages and $24,267.56 mortgage interest. In cents, the loss magnitude
is 3,326,756 − 3,276,706 = 50,050. The same $9,000 addback gives the same $8,499 taxable income.
Subtracting the binary dollar amounts yields 500.49999999999636, which rounds down even with the sign fixed.
The targeted test varies mortgage interest by one cent on either side. Losses of $500.49, $500.50 and $500.51
give line 1 entries of −$500, −$501 and −$501. Both goldens and the boundary test fail at `091eba4`.

The shared Oregon/Idaho helper has a separate regression for Idaho's four-place ratio. For the synthetic
worksheet, 378,940,013,531 × 10,000 / 400,000,014,283 equals exactly 9,473.5 − 1/800,000,028,566.
The rounded ratio is 0.9473, so the tax removed from the allowed deduction is $10,000 × 0.9473 = **$9,473**.
Restoring the earlier divide-before-scale calculation makes the test fail with $9,474.
[Idaho Form 40 worksheet, lines 1–5](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_10-30-2017.pdf#page=9)

The two new 2026 Colorado goldens add 12 numeric expectations, bringing Colorado to 28 cases and 152
expectations. Both public APIs exercise both goldens. All 240 prior West goldens match `091eba4` in full.
West now has **242 goldens, 1,057 numeric expectations and 254 tests**.

## Issue #492 — five itemized deduction cases for 2026

Each case uses a single filer with wages as the only income and itemizes on both returns. For 2026,
the federal SALT cap is the greater of $10,000 and $40,400 less 30% of MAGI over $505,000. The
§68 reduction is 2/37 of the smaller of eligible deductions and income above $640,600 before itemizing.
[IRS Publication 505, worksheets 2-5 and 2-6](https://www.irs.gov/publications/p505) ·
[26 USC §164(b)(7)](https://uscode.house.gov/us/usc/119-120/t26/s164/) ·
[26 USC §68](https://uscode.house.gov/us/usc/119-120/t26/s68/)

- **Colorado.** At $100,000 AGI, the federal cash gift deduction is $2,000 − (0.5% × $100,000) = $1,500.
  With $20,000 mortgage interest, federal taxable income is $78,500. The federal itemizer receives **$0** on
  DR 0104AD for the same gifts, leaving **$78,500 taxable** on the Colorado return.
  [Colorado DOR, charitable contributions](https://tax.colorado.gov/income-tax-topics-charitable-contributions)
- **Oregon.** At $1 million AGI, only $10,000 of the $30,000 Oregon income tax enters federal SALT. With
  $30,000 mortgage interest, the §68 reduction of $40,000 × 2/37 rounds to $2,162, leaving $37,838.
  OR-A excludes Oregon income tax. Applying the three-place ratio from the 2017 OR-17 worksheet gives
  $37,838 / $40,000 → 0.946. Remove $10,000 × 0.946 = $9,460 for a **$28,378 deduction** and **$971,622 taxable**.
  [Schedule OR-A, line 5](https://www.oregon.gov/dor/forms/FormsPubs/schedule-or-a_101-007_2025.pdf) ·
  [OR-17, page 88](https://www.oregon.gov/obtp/Documents/Oregon%20Pub%2017%20-%202017%20Tax%20Year.pdf#page=88)
- **Idaho.** At $620,000 AGI, $40,400 − 30% × ($620,000 − $505,000) = $5,900, so the $10,000 SALT minimum applies.
  Adding $30,000 mortgage interest gives $40,000 of federal deductions. Schedule A line 5d is $20,000 income tax
  plus $5,000 property tax, below both the 2025 worksheet ceiling and its indexed 2026 value. In this branch,
  Form 40 line 14 removes the full $20,000 from line 5a. That gives a **$20,000 deduction** and **$600,000 taxable**.
  [2025 Form 40 instructions, lines 13–16](https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf#page=10)
- **Arizona.** At $1 million AGI, the $50,000 medical expense falls below the $75,000 federal floor.
  Arizona allows the full $50,000. Of the $20,000 property tax, $10,000 is deductible. With $30,000 mortgage
  interest, Arizona applies §68 to $90,000. The reduction rounds to $4,865, giving an **$85,135 deduction**
  and **$914,865 taxable**.
  [Arizona Schedule A](https://azdor.gov/forms/individual/itemized-deduction-adjustments-form) ·
  [ARS §43-1042(A), (B) and (D)](https://www.azleg.gov/ars/43/01042.htm)
- **Montana.** With $20,000 wages, $20,000 mortgage interest and $5,000 state income tax, Form 2 line 3 floors
  $20,000 − $25,000 at zero. Worksheet B takes the smaller of $5,000 state tax and the $8,900 itemized excess
  over the $16,100 standard deduction. Line 4 adds $5,000 to line 3, giving **$5,000 taxable** on line 7.
  [Montana Form 2, lines 1–7](https://revenue.mt.gov/files/Forms/Montana-Individual-Income-Tax-Return-Form-2/2025_Montana_Individual_Income_Tax_Return_Form_2.pdf#page=1) ·
  [Form 2 instructions, Worksheet B](https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2025_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf#page=22)

Each row below is a separate run of the West suite against a temporary engine copy. In each run, only the
matching new case failed. All 259 West tests passed on the production source.

| State | Rule mutation | Observed | Expected |
| --- | --- | ---: | ---: |
| CO | Allow the state charity subtraction for a federal itemizer | $1,000 subtraction | $0 |
| OR | Prorate the entire Oregon tax payment | $9,458 deduction | $28,378 |
| ID | Limit the below-ceiling line 5a removal to allowed SALT | $30,000 deduction | $20,000 |
| AZ | Use the federal §68 reduction on the Arizona return | $87,838 deduction | $85,135 |
| MT | Carry the signed federal loss into the addback | $0 taxable | $5,000 |

## Oregon code 363 and the Kids Credit (#498)

The 2021 OR-17 assigns eligible cash gifts to subtraction code 363 when both returns use the standard deduction.
Oregon's Legislative Revenue Office describes the 2026 provision as reinstating the deduction with caps of
$1,000 per return and $2,000 for joint filers. On December 3, 2026, the DOR forms catalog listed 2025 as the
newest full-year OR-40. Applying code 363 to 2026 therefore carries the published procedure forward.
[OR-17, p. 70][or363-guide] · [LRO, p. 5][or363-lro] · [DOR forms catalog][or363-library]

Round the eligible gift on Schedule OR-ASC. It enters OR-40 line 13 and reduces income on line 15.
The federal tax subtraction enters separately on line 10. Oregon takes the larger of the standard and itemized
deductions on line 18 and floors taxable income at zero on line 19. The corrected Kids Credit worksheet starts
at line 15. Its addbacks do not include code 363. The published 2026 credit is $1,050 per eligible child and
phases out between $27,250 and $32,250.
[OR-ASC instructions][or363-asc] · [OR-40, p. 3][or363-return] · [Kids worksheet, p. 2][or363-kids] ·
[2026 credit figures, §1.412][or363-report]

**Existing goldens.** Eight single-filer Oregon cases change two expectations each. Each gift moves from the
deduction to AGI. Line 17 is $2,910 in all eight. At $100,000 wages, the $999 gift leaves $99,001, and the
$1,000, $1,001 and $2,000 gifts each leave $99,000 after the filing-status cap. At $1,000 wages, the 60% cash
ceiling limits the $5,000 gift to $600, leaving $400. At the §68 election tie, $640,610 less the $500 gift
leaves $640,110. At both cash-floor ties, the $3,411 and $3,410.60 gifts each reach the $1,000 cap, leaving
$99,100 of $100,100. Subtracting $2,910 from each result and flooring at zero reproduces every original
taxable-income expectation. The existing mixed-election cases cover itemizers on either return.
[2026 standard deductions][or363-standards] · [IRS cash contribution ceiling][or363-cash]

**New goldens.** Four base-to-credit cases each assert state subtractions, AGI, deduction, taxable income and
the refundable award. Each household has $29,750 of wages, one four-year-old and zero federal tax subtraction.
The single filer's $1,000 gift gives $28,750 on line 15 and $25,840 taxable. The reduction is
($28,750 − $27,250) / $5,000 = 30%, yielding $1,050 − $315 = **$735**. With no gift the reduction is 50%
and the award is $525. A $499.50 gift enters as $500, giving a 40% reduction and $630. On a joint return,
a $2,001 gift enters as $2,000. The $5,820 standard deduction leaves $21,930 taxable, and the 10% reduction
gives $945. The test passes the calculated base through the Oregon schedule and credit calculators.

All nine single-rule mutations failed monetary assertions. They omitted the AGI reduction, omitted the reported
subtraction, also deducted the gift on line 18, rounded down, bypassed either election, ignored either cap,
or applied the single cap to the joint return. The original engine reproduced $525 in the $735 regression.

### PR #504 review cases

These seven 2026 Oregon cases add 29 numeric expectations to the reviewed head. Six exercise the base directly.
The head-of-household case also exercises the refundable Kids Credit.

- **Gift below the half dollar.** On $100,000 of wages, the $999.49 gift enters line 13 as $999.
  Line 15 is $99,001. The $2,910 single standard deduction leaves $96,091 taxable. [OR-ASC rounding][or363-asc]
- **Preliminary return.** The preliminary pass supplies zero for the federal tax subtraction on line 10.
  Code 363 on line 13 still gives $1,000. Line 15 is $29,750 − $1,000 = $28,750. Line 19 is
  $28,750 − $2,910 = $25,840, as on a final pass with the same line 10. [OR-40 lines 10–19][or363-return]
- **Ceiling after a payroll deferral.** A $4,000 traditional 401(k) deferral reduces $5,000 of gross wages
  to $1,000 of federal AGI. For a $1,000 cash gift, the 60% ceiling gives $600 on line 13 and $400 on
  line 15. Subtracting $2,910 floors taxable income at zero. [IRS wage treatment][or363-wages] ·
  [IRS cash ceiling][or363-cash]
- **Rounding at the ceiling.** The Oregon base assumes federal whole-dollar reporting. With $1,000.80 of
  wages, the AGI entry is $1,001. For a $1,500 gift, 60% × $1,001 = $600.60, so line 13 is $601 and
  line 15 is $400. The standard deduction reduces taxable income to zero. Carrying cents through the federal
  calculation would give $600.48 and a $600 OR-ASC entry. [IRS rounding convention][or363-federal-rounding] ·
  [OR-ASC rounding][or363-asc]
- **Federal sales-tax itemizer.** The filer itemizes $20,000 of sales tax federally. OR-A line 5 excludes
  that payment. The $1,000 gift less the 0.5% floor on $100,000 leaves only $500 of Oregon itemization,
  below the $2,910 standard deduction. Code 363 requires both returns to use standard. Either federal
  itemization election disqualifies the gift, so line 13 is zero, line 15 is $100,000 and line 19 is
  $97,090. [OR-17 code 363][or363-guide] · [OR-40 instructions, lines 13–17][or363-instructions] ·
  [OR-A sales-tax instructions][or363-sales]
- **Two subtractions.** The supplied federal tax subtraction of $8,000.50 enters line 10 as $8,001.
  The $999.50 gift enters line 13 as $1,000, leaving $99,000 after the gift alone. Line 14 totals $9,001.
  From $100,000 of wages, line 15 is $90,999 and line 19 is $90,999 − $2,910 = $88,089.
  [OR-ASC rounding][or363-asc] · [OR-40 lines 10–19][or363-return]
- **Head of household.** The $2,001 gift reaches the $1,000 nonjoint cap. Line 15 is $29,750 − $1,000 =
  $28,750. The $4,685 standard deduction leaves $24,065 taxable. The four-year-old dependent has an eligible SSN
  and lived with the sole filer all year. There are no Kids worksheet addbacks. Line 7 gives
  ($28,750 − $27,250) / $5,000 = 0.30 exactly. Line 9 gives $315 and the refundable award is $735,
  independent of tax liability. [2026 standard deductions][or363-standards] · [Kids worksheet][or363-kids] ·
  [2026 credit figures][or363-report]

All eight review mutations failed a new monetary assertion. They rounded the gift up unconditionally, dropped
it from the preliminary pass, used gross wages or unrounded AGI for the ceiling, used the joint cap for a
head of household, allowed a federal sales-tax itemizer, counted line 10 twice, or rounded lines 10 and 13 together.

[or363-wages]: https://www.irs.gov/taxtopics/tc424
[or363-federal-rounding]: https://www.irs.gov/instructions/i1040gi#en_US_2025_publink24811vd0e4579
[or363-instructions]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=15
[or363-sales]: https://www.oregon.gov/dor/forms/FormsPubs/schedule-or-a-inst_101-007-1_2025.pdf#page=3
[or363-guide]: https://www.oregon.gov/dor/forms/FormsPubs/publication-or-17_101-431_2021.pdf#page=70
[or363-lro]: https://www.oregonlegislature.gov/lro/Documents/The%20Impact%20of%20Title%20VII%20%28of%20H.R.%201%29%20on%20General%20Fund%20Revenue%20RR3_25.pdf#page=6
[or363-library]: https://www.oregon.gov/dor/forms/pages/default.aspx
[or363-asc]: https://www.oregon.gov/dor/forms/FormsPubs/sch_or-asc_or-asc-np-inst_101-063-1_2025.pdf#page=1
[or363-return]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40_101-040_2025.pdf#page=3
[or363-kids]: https://www.oregon.gov/dor/programs/individuals/Documents/Errata%20for%20Full-Year%20Printed%20Booklet%2001-29-2026%20accessible.pdf#page=2
[or363-report]: https://www.oregon.gov/dor/programs/gov-research/Documents/2027-29%20Tax%20Expenditure%20Report.pdf#page=154
[or363-standards]: https://www.oregonlegislature.gov/lro/Documents/Basic%20Facts%202026.pdf#page=21
[or363-cash]: https://www.irs.gov/publications/p526

## Oregon deduction election with code 363 (#506)

For each fixed federal election, first reject Oregon itemization if OR-A gives less than the standard
deduction required by OR-40 line 18. Then compare the eligible returns at line 19. Code 363 enters OR-ASC
section B and OR-40 line 13 only on the standard path when the federal return also uses standard. This changes
the income available on line 15 before the deduction on line 18. Each path includes the supplied line 10
federal tax subtraction and applies the zero floor on line 19. The base calculator accepts the caller's
election when both paths qualify and their line 19 amounts tie.
The 2026 calculations use the carried OR-17 procedure and OR-40 line numbers from #498, with the published
2026 amounts. [OR-17, p. 70][or363-guide] · [OR-ASC instructions][or363-asc] · [OR-40, p. 3][or363-return] ·
[LRO charity provisions][or363-lro] · [2026 standard deductions][or363-standards]

### New hand calculations

The single filers in the table have a $1,000 eligible cash gift, deductible mortgage interest and zero on line 10.
At $100,000 wages the gift is below the 60% ceiling. Standard gives a $1,000 subtraction, $99,000 on line 15
and $99,000 − $2,910 = **$96,090** on line 19. Itemizing gives zero on line 13, $100,000 on line 15 and
$1,000 − (0.5% × $100,000) = $500 of deductible gifts on OR-A.
[Schedule OR-A][or506-a] · [2026 gift floor][or363-lro]

| Mortgage interest | OR-A deduction | Itemized line 19 | Standard line 19 | Accepted Oregon election |
| ---: | ---: | ---: | ---: | --- |
| $2,500 | $2,500 + $500 = $3,000 | $97,000 | $96,090 | Standard |
| $3,410 | $3,410 + $500 = $3,910 | $96,090 | $96,090 | Both, as requested |
| $3,411 | $3,411 + $500 = $3,911 | $96,089 | $96,090 | Itemized |

With $2,500 interest and $20,000 of Oregon income tax itemized federally, OR-A excludes the income tax.
Code 363 is unavailable on either Oregon path. Standard now gives $100,000 − $2,910 = $97,090. Itemizing
still gives $100,000 − $3,000 = **$97,000**. [OR-17][or363-guide] · [OR-A instructions][or363-sales]

At $3,000 wages with $3,000 interest, the $1,000 gift is below the $1,800 cash ceiling.
Standard gives $2,000 on line 15 and floors $2,000 − $2,910 to **$0**. Itemizing gives $3,000 on line 15,
a $3,000 + ($1,000 − $15) = $3,985 deduction and **$0** on line 19. The two different deductions and
negative intermediate amounts lead to the same taxable income. Both elections have goldens.
[OR-40 lines 15–19][or363-return]

**Line 18 before the zero floor.** At $2,800 wages with $2,850 mortgage interest and no gift, line 15 is
$2,800. OR-A gives $2,850 on line 16. Line 17 gives $2,910, so line 18 must be $2,910. Standard gives
max(0, $2,800 − $2,910) = **$0**. Itemization would also reach zero, but fails line 18.
The `OR-line18-below-standard` pair checks both requests. [OR-40 lines 16–19][or363-return]

**Preliminary and final passes.** The `OR-code-363-preliminary-election` pair uses the issue household.
Preliminary line 10 is zero. Standard gives $100,000 − $1,000 − $2,910 = **$96,090**.
Itemization would give $100,000 − ($2,500 + $500) = $97,000, so that request is rejected.
The `OR-code-363-line10-tie` pair supplies $520 on final line 10 as a base-stage input. At $4,000 wages,
the $1,000 gift is below the $2,400 cash ceiling. Standard has $3,000 after code 363 alone and $2,480
on line 15 after line 10. Line 19 floors $2,480 − $2,910 to **$0**. Itemization has $3,480 on line 15.
OR-A allows $2,500 interest plus $1,000 − $20 in gifts, or $3,480, so line 19 is exactly **$0**.
Omitting line 10 from the comparison gives $90 standard and $520 itemized and wrongly rejects itemization.
[OR-17 code 363][or363-guide] · [OR-A][or506-a] · [OR-40 lines 10–19][or363-return]

**Kids Credit.** A single filer with $28,975 wages, $1,000 in gifts and $2,500 interest has $27,975 after
code 363 and **$25,065 taxable** on standard. Itemizing allows $1,000 − round($144.875) = $855 in gifts
and $3,355 total, giving $25,620 taxable. The previously selected itemized path gave $28,975 of qualifying
income on the Kids worksheet. With standard, worksheet line 1 takes $27,975 from OR-40 line 15. There are
no addbacks. Line 7 rounds $725 / $5,000 = 0.145 to 0.15 on standard and $1,725 / $5,000 = 0.345 to 0.35
on itemized. At $1,050 per child, line 9 gives $157.50 and $367.50 respectively.
[Corrected Kids worksheet][or363-kids] · [2026 credit figures][or363-report]

Worksheet line 10 subtracts the line 9 reduction with cents intact. On the itemized path,
$1,050 − $367.50 = $682.50 rounds to **$683** on OR-40 line 38. On standard, $1,050 − $157.50 = $892.50
rounds to **$893**, increasing the refundable credit by $210.
[Corrected worksheet, p. 2, lines 7–10][or363-kids] · [OR-40 rounding, p. 14][or506-round] ·
[Issue #516 golden calculations](p6c-w.md#oregon-kids-credit-rounding-516)

The four-year-old lived with the filer all year and has an eligible SSN. Birth-year residency does not arise
for this child. Oregon also accepts qualifying dependents with ITINs. The worksheet establishes a positive
award with complete inputs. The credit is refundable, so neither an individual nor a joint liability caps it.
[Oregon DOR family credits][or506-credits]

### Existing rounding cases

Six previously accepted federal-standard/Oregon-itemized fixtures now expect an election rejection for their
original inputs. Each has a separate control with `-federal-itemized` appended to its ID. Those controls
carry the original 24 monetary assertions. All six households have zero additions, exemptions and line 10
subtraction, a $2,910 single standard deduction and zero code 363 on the itemized path.

- `OR-tax-exclusion-fractional-election` excludes Oregon tax, rounds $2,910.75 interest to $2,911 and allows
  zero itemized gifts after the $500 floor. Itemization gave $97,089 taxable. Code 363 reduces $100,000
  by $500 to $99,500, leaving **$96,590** after the standard deduction.
- `OR-category-lines-round-independently` excludes Oregon tax and has the same $500 gift at the floor.
  Interest of $2,000.60 and property tax of $909.60 round separately to $2,001 + $910 = $2,911.
  Itemization gave $97,089. Standard gives $100,000 − $500 − $2,910 = **$96,590**.
- `OR-medical-whole-dollar-election` rounds the 7.5% floor on $600,005 to $45,000. Subtracting the floor
  from $47,911 gives $2,911. The $500 gift falls below the itemized floor. Itemization gave $597,094. Code 363
  leaves $599,505 on line 15, giving **$596,595** on standard.
- `OR-section68-medical-rounded-lines-itemized` rounds the 7.5% floor on $640,610 to $48,046,
  leaving $50,957 − $48,046 = $2,911. Adding $1,000 of Oregon tax gives $3,911 before the $10 × 2/37
  limitation, which rounds to $1.
  The $3,910 / $3,911 ratio rounds to 1.000, so OR-A removes $1,000. Itemization gave $637,700 taxable.
  Its existing standard counterpart gives $640,610 − $500 − $2,910 = **$637,200**.
- `OR-charity-rounded-floor-itemized` deducts a $3,411 gift less the $501 rounded floor (0.5% × $100,100). OR-A gives
  $2,910 and $97,190 taxable. Its existing standard counterpart gives $100,100 − $1,000 − $2,910 = **$96,190**.
- `OR-charity-rounded-gift-itemized` rounds its $3,410.60 gift to $3,411 before subtracting the $501 floor.
  Itemization gave $97,190 taxable. Its existing standard counterpart applies the same $1,000 code 363 cap
  and gives $99,100 − $2,910 = **$96,190**.

The first three cases have new full winning-base fixtures with `-standard` appended to their IDs.
The last three reuse the existing `-standard` counterparts for the corresponding `-itemized` IDs.
The election variants reference their original household inputs, including legacy rounding probes.
All newly specified money inputs are whole dollars. [OR-A][or506-a] · [OR-40][or363-return]

### Mutation sweep

Each run changed only the election comparison and ran the eight new goldens. Omitting code 363 from the
comparison and comparing bare deductions each failed four cases, including the issue example. Comparing
deductions **with** the gift, before the line 19 floor, failed the zero-income standard tie. Forcing either
tie direction failed two cases each, at positive and zero taxable income.

The review sweep ran the six line 18, preliminary and line 10 cases above. Removing the line 18 guard
admitted `OR-line18-below-standard-itemized`. Omitting line 10 from the comparison rejected
`OR-code-363-line10-tie-itemized`. Skipping the preliminary comparison admitted
`OR-code-363-preliminary-election-itemized`. Each mutation failed exactly its named test.

[or506-a]: https://www.oregon.gov/dor/forms/FormsPubs/schedule-or-a_101-007_2025.pdf
[or506-credits]: https://www.oregon.gov/dor/programs/individuals/pages/credits.aspx
[or506-round]: https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf#page=14

## Oregon local deduction and Colorado addback (#527)

The [two household goldens](p8b.md#oregon-homeowner) exercise both state passes. The West base cases also
cover a $1,500 local payment with $5,000 property tax and $15,000 interest. Federal standard gives a $21,500
Oregon deduction. Federal sales-tax itemization gives $20,000. Raising property tax to $40,000 on the income-tax
election gives $15,000 + min($40,400, $41,500) = $55,400. [OR-A lines 5–11][or363-sales]

At $700,000 AGI, $10,000 interest, $1,000 property tax and $2,000 local tax give $13,000 before §68.
The preliminary Oregon worksheet reduces that by round($13,000 × 2/37) = $703. With a final combined payment
of $7,000, the federal total is $18,000. The $973 reduction leaves $17,027. The OR-17 ratio rounds to 0.946,
so the state portion removed is $5,000 × 0.946 = $4,730. Both passes give $12,297 after the limitation.
[OR-17 worksheet procedure](#oregon-exclude-tax-before-rounding-eligible-lines) ·
[IRC §68](https://uscode.house.gov/us/usc/119-124/t26/s68/)

Colorado's worksheet subtracts local tax and property tax from allowed federal SALT. At $129,999 wages, the
collector's 0.011521111885600828% effective rate gives $14.98, or $15 on line 2. With $5,000 property tax,
$15,000 interest and $4,015 combined income tax paid, federal taxable income is $105,984. The state adds back
$4,000, giving $109,984. The former $15 overstatement costs $0.66 before whole-dollar tax rounding at 4.4%.
[Colorado addback worksheet, lines 1–9][co527-addback] · [2026 rate][co527-rate] · [Collector rates][w527-rates]

At $150,000 wages with a $5,500 combined payment ($1,500 local) and $15,000 interest, $38,000 property tax
gives an addback of $40,400 − $38,000 − $1,500 = $900. With $39,500 property tax the addback floors at zero.
With $1,000 property tax and $11,000 interest, the $17,500 itemized total exceeds standard by only $1,400.
That benefit limits the $4,000 state-tax component to a $1,400 addback. [Colorado worksheet][co527-addback]

[co527-addback]: https://tax.colorado.gov/income-tax-topics-state-income-tax-addback
[co527-rate]: https://content.leg.colorado.gov/sites/default/files/2026-bluebook-english-accessible_1.pdf
[w527-rates]: https://github.com/yuorme/tax-visualizer/tree/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/data/us/2026/west
