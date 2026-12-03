# US P6b: state and DC wage schedules

Issue #424; coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Tax year 2026 only.

`calculateStateSchedule` implements P3's `StateScheduleCalculator`. It consumes one P6a return unit and returns
ordinary schedule tax, bracket-benefit recapture, surcharges and their sum before credits. It preserves the
state filing status and unit ID, including state separate returns derived from a federal joint return.
It computes neither the tax base nor credits, payroll or local income tax. The Canadian build does not import it.

## Inputs and coverage

`tests/us/p6b/inputs/imports.json` records each copied source path, full commit, original file hash, selected
subtree hash, fixture destination and source-index path. Only `incomeTax.schedule` is copied as calculation
input. Other contract fields are unavailable scaffolding; DC local lines remain inapplicable as the schema
requires. The federal fixture is entirely unavailable scaffolding. The production `loadYear` loads these files.
No `data/us/` files are added or changed.

| Collection | Pinned revision | Selection |
| --- | --- | --- |
| Pilot `us/p4-pilot` | `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97` | CA, NY, TX, loaded separately |
| West #442 | `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4` | All 13 jurisdictions |
| South Central #443 | `89bcccffca9837c80d18a55f3b03a8ae8230ddb5` | All eight jurisdictions |
| Northeast #444 | `b1733b40d325f2fa014f07a9046c434ed817e248` | All nine jurisdictions |
| South Atlantic #445 | `e5c15f62c23d13b2a32b29edd7386f59c5392011` | All nine jurisdictions, including DC |
| Midwest #452 | `7e6fc99f451811a43a971f822c390856815755e0` | All 12 jurisdictions |

The source indexes retain the collectors' publication status, vintage, derivations and `estimated` flags.
These are draft collections, not a claim that every 2026 resident form is final. In particular, DC uses the
2025 D-40 table carried to 2026, and several indexed or annual-table parameters remain estimates. Round 2
supplements the pinned projections with publisher WI/MN resident tables, AR adjustment-band taxes, an explicit
HI table cutoff and derived ID filing thresholds. The manifest preserves the upstream subtree hashes and
records supplemental sources, PDF hashes, row counts and methods. No collector branch or production data changes.

Data integration must carry **all six fixture supplements** into collector data, then run the P6b cases through
the production loader against those integrated inputs before claiming parity. The pinned collector schedules
alone still return the superseded WI/MN estimates and incomplete AR/HI/ID coverage. This PR changes fixtures only.

| Collector / supplement | Inputs integration must retain |
| --- | --- |
| Midwest WI | 1,002 final resident rows, all filing columns and independent $100,000 cutoff |
| Midwest MN | 901 draft resident rows, all filing columns, $90,000 cutoff/descriptions and draft estimate evidence |
| South Central AR | 29 adjustment bands, two adjoining regular rows from $70,000 and independent range/handoff bounds |
| West HI | Explicit $100,000 table cutoff independent of surviving rows |
| West ID | Derived under-65 wage-only filing thresholds and ordinary nonexempt-filer assumption |
| Northeast MA | Form 1 line 22 table cutoff, zero band and band width for the wage schedule |

Every distinct schedule program ID in these six collections has a golden exercise or an explicit tested
coverage limit. The suite also compares the measured high-income wage slope against the collectors' independently
recorded publisher top rates for all 51 jurisdictions and every supported collected state filing status, with
the full supplemental program sets and explicit federal AMT inputs. Iowa separate filing is excluded as described
below. This is a schedule-rate check, separate from credits, deductions, payroll and local taxes. ME's 9.15%
retains the collector's derived 7.15% + 2%, and MA's 9% retains 5% + 4%; both keep `estimated: true` and the exact
collector derivations. The publication/integration PR still owns
the full annual reference suite and Tax Foundation reconciliation required by the US plan.

## Independent expectations

The five P6b golden files contain 258 cases: 251 numeric cases and seven missing-input guard cases, with 644
expected numeric fields including AMT and credit-order return lines. Expectations are handwritten publisher
cases and arithmetic, never a capture of this engine. The inventory contains 56 distinct program IDs across
110 pinned program records. Each case includes its calculation. Golden files outside P6b are unchanged.
Round 2 adds 50 cases / 191 fields in `round2-golden.json`; in the original P6b file it corrects four numeric
fields in two AR cases, adds 12 component assertions to four NY/CT cases, converts the ID gap to four numeric
assertions, narrows three gap cases to missing inputs and removes the impossible Iowa separate fixture.
No tolerance changes. The fixture tests additionally
lock the copied subtree hashes, reject missing table rows, distinguish explicit zero from missing data, and
check missing units, filing-status coverage, overlapping primary schedules and partial-year programs.

Round 3 adds ten cases / 49 numeric fields in `round3-golden.json` and four credit-protection assertions to the
existing positive CO/CT vectors. The only changed existing amounts in this round are the $94,700 AR case's
schedule and total: $3,139 → $3,134.86. The published upper regular bracket replaces its provisional midpoint;
the two round-2 corrections ($3,136 at $94,800 and $3,519 at $97,600) stand. No other expected amount changes.

Round 4 adds 17 cases / 100 numeric fields in `round4-golden.json`: five AR transition cases and twelve CO
cases, including two missing-input guards. **Every existing golden input, expectation and tolerance is unchanged
from `0810a6d`.** New expectations use published rows or independent calculations; no golden capture is used.

The following sources were checked directly, alongside the pinned collector source indexes:

- [FTB 2026 rate schedules and Smith example][ca]: joint taxable income $125,000 gives
  $4,109.92 + ($125,000 - $118,996) × 8% = $4,590.24, rounded to $4,590. The marginal portion is rounded to
  cents before adding the published base. At $100,000 the table applies; above it the schedule applies.
- [NY IT-2105-I 2026, pages 3–7 and 10][ny]: joint AGI $136,861 and taxable income $120,811 give schedule tax
  $6,191.194 and a benefit of $332.60. Round ($136,861 - $107,650) / $50,000 to .5842; total tax is
  $6,191.194 + $332.60 × .5842 = $6,385.49892, rounded to $6,385. Using the raw fraction produces $6,386.
  Later worksheets add their published recapture base and incremental benefit; fractions cap at one.
  AGI strictly above $25 million uses 10.9% of all taxable income, even when taxable income is much lower.
- [CT-1040ES 2026, Tables B–D][ct]: single taxable income $13,000 gives $200 + $3,000 × 4.5% = $335.
  Joint $22,500 gives $400 + $2,500 × 4.5% = $512.50, rounded to $513. Addback starts strictly above the
  status-specific AGI threshold, rounds steps upward and caps the step count. Table D recapture uses AGI,
  independently of taxable income. Single AGI $106,500 adds $250 plus $25; the separate initial tax remains $200.
- [DC OTR rate schedule][dc-rate] confirms 10.75% at the top. [D-40 instructions and table][dc-form] give
  $402 at taxable income $10,000–$10,049; $6,897 at $99,950–$99,999; and $6,901 at $100,000 itself.
  Calculation I applies above $100,000. At $125,000: $3,500 + $65,000 × 8.5% = $9,025. These are direct
  table lookups and hand applications of Calculation I, not invented 2026 publisher worked examples.
- [Delaware software-developer examples][de]: $12,345 uses the $12,325 midpoint and produces $373;
  $27,555 produces $1,144; $75,000 produces $3,934. At $80,106, round $20,106 × 6.6% to $1,327.00 before
  adding $2,943.50, giving $4,271. Rounding only the final total incorrectly gives $4,270.
- [Alabama Form 40, page 30][al]: preserve worksheet bases $4,958 single and $4,918 joint, rather than deriving
  continuous tax at $100,000 from marginal brackets. The first two table bands give $0 and $1; subsequent
  $100 bands use their midpoint. Exactly $100,000 is the booklet's ambiguous endpoint: the final table row
  says "less than" while the worksheet says "over". Use the published worksheet base at equality as the
  closest common-case interpretation; do not extend a table midpoint beyond its last published band.
- [Arkansas annual instructions][ar] establish the low-income table election and bracket-adjustment shape;
  the copied 2026 thresholds and estimate flags come from the collector's indexed inputs. Single low-income
  AGI $14,643 gives zero and $14,644 gives $29. Joint AGI $24,696 gives $77; joint with two dependents at
  $29,723 gives $111. These tables already embed the standard deduction and replace ordinary tax.
- [AR1000ES 2026, page 3][ar-es] supplies 29 explicit adjustment-band taxes. The first band is
  $94,701–$94,800.99, tax $3,136 throughout; the last is $97,501–$97,600.99, tax $3,519. The old midpoint
  calculation moved forward at an exact hundred: the $94,800 golden changes $3,140 → $3,136, and $97,600
  changes $3,523 → $3,519. Retain the collector's adjustment components of -$290 and -$10; the pre-adjustment
  schedule components are therefore $3,426 and $3,529. The exact raw bounds are checked before input rounding.
  Round 3 also uses page 2's upper regular bracket: $80,001–$94,700.99 has base $2,591 plus 3.7% of excess
  over $80,000.99. At $94,700.99 this is $2,591 + $14,700 × 3.7% = **$3,134.90**, with no adjustment;
  one cent higher the first adjustment band gives $3,136. At $94,700 the calculation is $3,134.86337,
  rounded to cents $3,134.86; this explains the additional baseline correction. At the upper bracket's entry,
  $80,001 gives $2,591.00037 → $2,591.00. Amounts and raw bounds come from the fixture's sourced
  `regular-published-rows`; the provisional midpoint remains outside the supplemented published bands.
  An itemized AGI $14,644 / taxable $12,144 case must bypass low-income tax $29: ordinary midpoint $12,150
  gives $5,600 × 2% + $950 × 3% = $140.50, rounded to $141.
- **Round-4 AR transition audit:** the adjoining [AR1000ES page 2][ar-es] row begins at $70,000 and gives
  $2,221 + 3.7% of excess over $69,999.99. At $80,000, tax is $2,591.00037 → **$2,591.00**, matching the
  existing $80,001 case. At $80,000.99 the preceding row gives $2,591.037 → $2,591.04; the source itself
  resets to $2,591.00 at $80,001. Preserve that published four-cent difference rather than invent continuity.
  The prior single-row supplement is replaced by two complete adjoining rows, with an independent $70,000
  lower bound so deleting either row returns incomplete instead of restoring the provisional midpoint.
  Raw income now selects provisional $100 bands: $69,999.99 uses $69,950, not $70,050. Its independently
  summed tax is $112 + $144 + $353.60 + $43,550 × 3.7% = $2,220.95 → $2,221, matching the new $70,000 row.
  All other ordinary bracket entries ($5,600, $11,200, $16,000, $26,400), published worksheet splits
  ($30,000, $40,000, $50,000, $60,000), and $94,701/$97,601 were checked on both sides. The remaining lower
  estimates step upward; $94,701 and $97,601 reproduce the published adjustment transition amounts.
  The source switches to its exact schedule at **$100,000**, so the retained provisional high schedule now
  does likewise: $4,700 × 2% + $95,300 × 3.7% = $3,620.10 → $3,620. This removes the old $3,622 midpoint
  at equality and its $2 fall at $100,001; the existing $100,001 expectation stays $3,620.
  A full ES replacement remains outside this fix under the instruction to preserve other expectations:
  the published $100,000 base is $3,618 and its $100,001 result is $3,618.04, versus the retained estimated
  $3,620; at $12,144 the ES row gives $139.32 versus the retained provisional $141 midpoint. The estimates
  remain explicitly provisional. Integration must reconcile them before claiming final resident-table accuracy.
  All five low-income eligibility exits were checked using the sourced $2,470 per-person standard deduction.
  Four rise to ordinary tax. The carried joint/two-dependent table instead ends at AGI $36,100 with $790;
  at $36,101, taxable $31,161 uses midpoint $31,150 and gives $112 + $144 + $353.60 + $4,750 × 3.7%
  = $785.35 → $785. This separate **$5 carried-data estimate gap** also requires collector reconciliation;
  the table and its existing golden expectations remain unchanged. It is not a published-row selection error.
- [WI final 2026 Form 1, pages 38–43][wi] supplies 1,002 contiguous table rows and four filing-status columns.
  Taxable $1,000 gives $37 for each status; the publisher's joint Smith $28,653 example gives $1,079.
  The same $28,600–$28,700 row gives **$1,125 for HOH**, which uses the single column, versus joint $1,079
  and separate $1,170. The new HOH case distinguishes a mistaken joint-column selection.
  Single $99,999 uses the last cell, $4,694. At the $100,000 cutoff the supplied marginal schedule gives
  $4,696.46; $100,001 gives $4,696.513. The table is mandatory strictly below $100,000.
- [MN 2026 M1 final draft dated November 13, pages 32–39][mn] supplies 901 contiguous rows, a $90,000
  cutoff and four status columns. At $51,300, single tax is $3,009, HOH $2,897, joint $2,786 and separate
  $3,139. Single $89,999 uses $5,634; $90,000 uses the supplied marginal schedule sum $5,637.005 and
  $90,001 gives $5,637.073. These upper calculations preserve the collector's existing marginal-schedule
  precision. All newly extracted MN numeric inputs remain estimated because the publication is a draft.
- Table-column assertions use CA taxable $45,700: joint and HOH $685 versus single $1,227; HI $50,000:
  joint $1,856 and HOH $2,243 versus single $2,693. [MD's carried resident table][md] gives $2,324 at $50,000;
  [SC's 2026 table][sc] gives $1,642. WV retains the collector's projected 2026 table and estimate flag:
  $211 + $421.50 + $474 + $10,025 × 4.22% = $1,529.555, rounded to $1,530. The [2025 WV booklet][wv]
  supports the bin convention, not a claim that this projected value is a published final 2026 cell.

NY component assertions now distinguish $6,191 schedule + $194 recapture = $6,385, and the joint first case
$6,188 + $194 = $6,382. CT AGI $106,500 distinguishes $200 initial tax + $275 recapture = $475. NY citations
are corrected to worksheet 7 for the single first band and worksheet 8 for the later band. New boundary cases
cover the first recapture AGI gate and exactly/above $25 million. ME adds exact/first-dollar surtax threshold
cases; its two-cent first-dollar surcharge separately rounds to zero.

For the remaining jurisdictions, the independently recorded rates, bases and source IDs in
`inputs/top-rates.json` and the selected YAML parameters support the hand calculations in each golden case.
Examples include Missouri's published $12,300 taxable / $398 tax case; Nebraska's $1,514.58 base plus 4.55%
of the excess over $39,900; and Ohio's discontinuous $332 base tax immediately above $26,050.

## Rule-to-golden mapping

| Rule path | Golden groups and independent check |
| --- | --- |
| Verified zero | AK/NV/WA/WY/NH/TN/TX/SD references and FL zero bracket |
| Flat tax, unit conversion | AZ/CO/UT/PA/KY/LA/IL/IN/IA/MI/GA/NC references; percent and fraction units |
| Graduated marginal brackets | MT/NM/KS/MN/ND/WI references and all-status top-rate checks |
| Published bracket base amounts | CA/HI/OR/CT/NY/NJ/ME/RI/VT/MO/NE references; NE cent discontinuity test |
| Published resident tables | CA/HI status columns; DC/WI/MN cutoffs; MD/SC cells; projected WV cell |
| Midpoint annual tables | AL first/last bands, DE publisher examples, OK cutoff and AR adjustment cases |
| Filing-status selection | CA/HI/MT/NM/OR/VT status cases; NJ B, MD joint, WV separate and MS split unit |
| P6a filing exclusions | NJ inclusive gross-income gate and VA exclusive VAGI gate, all four statuses, below/at/above |
| NY recapture | First worksheet all three statuses; four-place rounding, later start/cap and flat-AGI case |
| CT addback/recapture | Threshold, first step, step edge, maximum, final open interval and joint initial tax |
| AR schedules/adjustments | Regular ceiling; exact published first/final endpoints and cents; outside final row |
| AR low-income election | Single, both HOH groups, both joint groups; itemized cases bypass the table |
| Idaho zero band and charge | Regular band edges; all launch filing thresholds below/at; protected once per return |
| Louisiana filing gate | Below/at federal mandatory threshold; state separate unit keeps federal joint status |
| CA behavioral-health surcharge | At/above $1 million; separate whole-dollar surcharge and credit-order line |
| MA/ME surtax | MA exact threshold and first dollar above; ME $1.1 million calculation |
| Vermont minimum | Federal AGI exactly $150,000 versus $150,001; distinct federal/state AGI |
| Iowa alternate tax | Exclusion floor, alternate wins and ordinary wins; federal/state MFS outside launch |
| CA AMT | Standard phaseout boundaries; positive property itemization; medical cap and itemized limitation |
| CO/CT AMT | Full-program zeros; positive comparison vectors; CO adjustment exclusion; both CT minimum branches |
| Missing required inputs | Explicit AK zero; independent HI/WI/MN cutoffs; federal AMT and CA medical lines |

## Minimum tax calculations and producer inputs

CA AMT reconstructs the unfloored ordinary taxable line from P6a AGI, additions, subtractions, federal-tax
subtraction, deductions and exemptions, before adding Schedule P adjustments and flooring at zero.
The standard deduction is added back. For itemization, [Schedule P lines 2, 3 and 18][ca-p] and its
[instructions][ca-p-instructions] add property tax and the smaller of the medical deduction or 2.5% of federal
AGI, then subtract the previously applied high-income itemized reduction. P3 supplies property tax; P6a already
supplies `medicalDeduction` and `itemizedReduction`. Whole-dollar input-line rounding follows P6a.

The reviewer's single AGI $240,000 less property deduction $110,000 gives taxable $130,000 and regular tax
$8,408. AMTI is $240,000; ($240,000 - $95,902) × 7% = $10,086.86 → $10,087 tentative tax, so additional AMT
is **$1,679**. A second case has AGI $300,000, medical $10,000, property $106,000 and charity $8,000.
P6a's itemized reduction is round(($300,000 - $260,778) × 6%) = $2,353, giving deduction $121,647 and taxable
$178,353. AMTI is $178,353 + $106,000 + min($10,000, $7,500) - $2,353 = $289,500. Tentative tax is $13,552;
regular tax $12,904 leaves **$648** additional AMT. These cases verify the cap and the reduction's sign.

The round-3 flooring regression uses $240,000 wages and $250,000 property tax deduction. Schedule P carries
the negative taxable line before restoring property tax: -$10,000 + $250,000 = $240,000 AMTI, so tentative
tax is again **$10,087**. Regular tax is zero and the entire tentative amount is additional AMT. Flooring the
taxable line before the addback instead yields $250,000 AMTI and an incorrect $10,787 tentative tax.

At AMTI $359,633 the single exemption remains $95,902; at $359,634 it is $95,901.75; at $743,241 it is zero.
The note's cases verify the exemption and tentative minimum tax through named return lines even when regular
tax exceeds tentative minimum tax. The comparison uses regular tax before credits and excludes the behavioral
health surcharge. This avoids inventing AMT from a credit-reduced regular liability.

[Colorado's guide][co] applies 3.47% to federal AMTI less the federal exemption, adjusted for state additions
and subtractions except the state-income-tax addback and state-income-tax refund subtraction, then compares
against regular tax. At wages $141,100, taxable $125,000, forwarded AMTI $141,100 and exemption $90,100:
$51,000 × 3.47% = $1,769.70 → $1,770, below regular $5,500, so additional tax is zero. Isolated worksheet
vectors independently exercise a positive comparison ($1,770 - $440 = $1,330) and exclusion of a $500
state-income-tax addback ($50,500 × 3.47% → $1,752; less $440 = $1,312). They test the stage calculation,
not complete legal P6a wage returns. Ordinary launch wages have no state-income-tax refunds. If itemized
income-tax elections have positive state additions, P6a must identify `stateIncomeTaxAddback`; absence is a gap.

[DR 0104AMT's instructions, page 1][co-amt] exclude adjustments already made in arriving at federal AMTI.
Federal AMTI already restores the standard deduction. At $400,000 single wages, federal taxable income is
$383,900 after the $16,100 standard deduction. The [2026 CO deduction limit][co] is $1,000, so the regular
addback is $15,100 and the regular base is $399,000; 4.4% gives **$17,556**. For AMT exclude that duplicate
addback: $400,000 - $90,100 = **$309,900**, times 3.47% = $10,753.53 → **$10,754** tentative, additional zero.
Both returned AMT income and tentative-tax lines are asserted. P6a/integration must supply
the existing state-base components `highIncomeDeductionAddback` and `stateIncomeTaxAddback`, explicitly zero
when absent. The earlier isolated vectors retain `standardDeductionAddback` as an explicit legacy component.
A missing/nonfinite required component remains incomplete. These state facts are separate from #472 forwarding.

Two isolated worksheet regressions retain a nonzero net state modification. The itemized case is $141,100
less $90,100 exemption, plus $3,000 additions, less $500 duplicate state-tax addback and $1,000 subtraction:
$52,500. The standard case is $141,100 less $90,100 exemption, plus $12,000 additions, less $10,000 duplicate
standard addback and $500 subtraction: also $52,500. Each gives $1,821.75 → $1,822
tentative, less provisional $440 regular = **$1,382** additional. Dropping net adjustments fails these cases.
The retained **sub-$50,000 CO regular formula is provisional**: the [latest published resident table][co-table],
page 34, gives **$438 at $10,000**, versus the formula's $440. The isolated positive vectors preserve existing
expectations under that explicitly provisional regular-tax assumption; they do not claim resident-table accuracy.

### Round-4 Colorado overlap audit

The ordinary CO producer was inspected at West P6a commit `f1668121da133718febe295479824385ad189025`
(`src/us/engine/state/base/regions/w/taxable.ts`). It separates state-income-tax addback, high-income deduction
addback and charitable subtraction. P6b leaves their base computation with P6a. For ordinary wage returns,
undo state additions/subtractions to recover positive federal taxable income, then compare it with forwarded
federal AMTI. After excluding the separately counted state-tax component, cap the remaining duplicate at the
identified high-income deduction addback. This retains unrelated additions and state subtractions.

The reviewer's **$400,000 wages / $25,000 property-only deduction** gives federal taxable $375,000 and AMTI
$400,000 ([Form 6251 line 2a][irs-6251]). The state high-income deduction addback is $24,000, regular taxable
$399,000 and regular tax $17,556. Federal restoration $25,000 covers the entire $24,000 state component:
AMT base **$400,000 - $90,100 = $309,900**; tentative **$10,753.53 → $10,754**. New goldens assert both returned
lines under income-tax and sales-tax itemized elections, with explicit zero elected state income tax.

| Adjustment checked | Federal AMTI treatment and P6b consequence |
| --- | --- |
| Standard deduction | Restored federally; exclude overlapping high-income addback, preserving cash charity |
| State/local income, sales and real-property taxes | Restored by line 2a; exclude only their overlap with state addbacks |
| Eligible mortgage, medical, cash charitable deductions | Retained in P5 AMTI; their state deduction-limit addback remains |
| Section 68 limitation | Ignored for AMT under [26 USC 56(b)(1)(E)][usc-56]; use the net federal restoration |
| Nonitemizer cash charity / state charitable subtraction | P5 retains cash charity; keep the separately supplied state subtraction |
| State-income-tax refunds | Federally removed by line 2b; exclude duplicate state subtraction |
| Government interest | Keep state subtraction if still in AMTI; omit any component already federally removed |
| Private-activity bond interest | A line-2g federal preference can duplicate a state addition; use an explicit complete total |
| Overtime / tips / senior deduction | Line 1a removes the senior line only; see the year-specific references below |
| QBI, NOL, business expenses/depreciation and other preferences | Require their own AMT facts; absent from ordinary wage scope |

[IRS Form 6251 and its instructions][irs-6251-instructions] identify the refund, interest and other federal
adjustments. Overtime deductions, if separately modeled, remain in AMTI and their CO addback therefore remains;
tips have no CO addback. Form 6251 line 1a references **2025 Schedule 1-A line 37**; the
[2026 draft Form 6251][irs-6251-draft] references **2026 draft Schedule 1-A line 43**. The enhanced senior
deduction is restored federally but is outside this under-65 path.
Other statutory CO additions (including savings-account recaptures) and subtractions remain as supplied unless
the producer identifies a duplicate. This audit does not add nonwage income or eligibility formulas to P6b.

Independent distinguishing calculations:

- With $25,000 property and $10,000 eligible mortgage, federal taxable is $365,000 and AMTI $390,000.
  Exclude $25,000 of the $34,000 high-income addback, retaining $9,000: AMT income $308,900 and tentative
  $10,718.83 → **$10,719**. If all $35,000 deductions are retained mortgage/medical/charity instead, AMTI is
  $365,000 and no addback overlaps; $365,000 - $90,100 + $34,000 again gives $308,900. Removing all itemized
  additions would fail both the retention and partial-overlap assertions.
- Add $10,000 state income tax to the property/mortgage vector. Federal taxable becomes $355,000, AMTI stays
  $390,000, and CO identifies $10,000 state-tax plus $34,000 high-income additions. Exclude $10,000 once,
  then min($34,000, $35,000 - $10,000) = $25,000. Total duplicate is $35,000; AMT income remains $308,900.
- A worksheet-only limitation vector uses $35,000 pre-limitation deductions less a supplied $1,000 section-68
  reduction. Regular deduction $34,000 / high-income addback $33,000 and AMTI $390,000 give net restoration
  $24,000. Retaining the other $9,000 again yields $308,900. It tests the state seam, not a complete P5 return.
- An unrelated $2,000 addition and $500 subtraction must survive: $390,000 - $90,100 + $36,000 - $25,000
  - $500 = $310,400; tentative **$10,770.88 → $10,771**. A standard-election stage vector retains $1,000 federal
  cash charity and a separate $500 state subtraction: $399,000 - $90,100 - $500 = $308,400; tentative $10,701.
  That isolated vector tests supplied components, not eligibility for a combined charitable claim.
- A refund-only stage vector has $1,500 state subtractions, including $1,000 already removed federally:
  $141,100 - $90,100 - $1,500 + $1,000 = $50,500, tentative **$1,752**, additional $1,312 over provisional $440.

For other or ambiguous adjustments, optional `federalAmtDuplicateAdditions` and
`federalAmtDuplicateSubtractions` specify **complete, nonoverlapping totals** already reflected federally.
An additions total includes state-tax/standard/high-income overlap and replaces the component calculation;
it is never added to those components again. Each total must be finite and between zero and its state total.
The refund case locks the subtraction sign. Ordinary wage returns have no refund/bond/preference components;
future producers must identify them before extending coverage. State-itemized returns with additions remaining
after the known state-tax component require either the high-income component (explicitly zero if unrelated)
or a complete duplicate total under both federal itemized elections.

If the recovered federal taxable line is zero, it may hide a negative raw line. Require
`federalUnflooredTaxableIncome` or a complete duplicate total rather than assuming the floor is the raw amount.
The isolated negative-line vector has raw -$50,000, federal AMTI $100,000 and $449,000 state additions:
overlap $150,000, AMT income $308,900 and tentative $10,719. It does not validate P6a's own clipping arithmetic.
All these state-base facts remain with P6a/integration; no producer, contract or federal-forwarding edit is made.

[CT-6251][ct-amt] requires positive federal AMT; explicit zero therefore proves zero CT AMT without AMTI/TMT.
For modeled wages without CT AMTI modifications, tentative CT tax is the smaller of 19% of federal tentative
minimum tax and 5.5% of federal AMTI, rounded, less regular CT tax including addback/recapture. The P5 HOH case
provides federal AMT $283, AMTI $240,000 and TMT $38,974: min($7,405.06, $13,200) → $7,405, below CT regular
$12,400 + $760 = $13,160. Isolated worksheet vectors use regular $335 to exercise additional tax $7,070;
the other branch uses AMTI $100,000 / TMT $40,000, giving min($5,500, $7,600) - $335 = $5,165.

The new positive recapture vector has state taxable $10,000 and AGI $106,500: $200 initial tax plus $250 addback
and $25 recapture = $475 regular. The same $7,405 tentative amount leaves **$6,930** AMT, rather than $7,205
if recapture is omitted from the comparison. This isolated vector tests the stage; its supplied federal figures
do not purport to be an integrated wage return.

Credit protection is program-specific. [CO DR 0104, lines 13–17][co-return] adds AMT into the subtotal available
to nonrefundable credits. [CT-1040, lines 9–12][ct-return] adds AMT before the property tax credit. All positive
CO/CT golden vectors assert `creditsCannotOffsetSurcharges: 0`. CA's protected AMT and behavioral-health tax,
and Idaho's once-per-return charge, retain their existing protection.

P6a's producer must forward these five federal facts through `StateTaxBase.returnLines`; no contract change
or P6a edit is made here. P5 already produces all five. Tests explicitly provide them as needed and preserve
missing versus zero. The first is already forwarded by P6a and now also drives VT's federal-AGI minimum directly.

| `base.returnLines` key | P5 `FederalReturnLines` source | Consumer |
| --- | --- | --- |
| `federalAdjustedGrossIncome` | `adjustedGrossIncome` | CA itemized AMT, VT minimum |
| `federalAlternativeMinimumTax` | `alternativeMinimumTax` | CT filing gate |
| `federalAlternativeMinimumTaxableIncome` | `additionalLines.alternativeMinimumTaxableIncome` | CO, CT |
| `federalAmtExemption` | `additionalLines.amtExemption` | CO |
| `federalTentativeMinimumTax` | `additionalLines.tentativeMinimumTax` | CT |

The CA deduction lines and conditional CO adjustment/overlap components above are state-base facts,
not additional federal forwarding fields. Issue #472 owns forwarding the missing federal facts through P6a;
that producer is unchanged here.

## Assumptions and coverage limits

Issue #424 had no orchestrator comments when read. The following are the closest common-case interpretations
where the current data or stage interface omits a fact. They must remain visible during P8b integration.

1. P6a supplies nonnegative taxable income with the return's input-line rounding already applied. P6b preserves
   published cents, table boundaries and explicit whole-dollar calculation rules. NY rounds the completed
   worksheet, then reports rounded schedule tax and the remaining recapture so ordinary rounding is not recapture.
2. Below-table substitutes remain estimates only where no table is available. NY uses its 2026 estimated-payment
   schedule below the resident cutoff; OR, ME and RI use the collector's documented schedule fallback. Midwest
   KS/ND retain supplied provisional schedules pending resident tables. WI now uses its published final table;
   MN uses the published draft table with its actual $90,000 cutoff. NM's final
   annual table rounding is likewise unavailable. Do not label these results as final resident-table amounts.
   CO's formula below $50,000 is also provisional, as the $440 versus published-table $438 example above shows.
3. AL/AR/OK midpoint rules and AR indexed thresholds retain the collectors' derivations. OK's enacted joint
   bands give $3,845.50 at $95,000, rounded to $3,846, one dollar above the draft worksheet. No fixture is silently
   replaced with a withholding formula. AL equality at $100,000 is resolved as described above.
4. LA uses the collector's independent, under-65, wage-only mandatory-filing thresholds. It tests combined federal
   income wages using the federal filing status, even for a state separate return. Voluntary federal filing does
   not establish a liability. Adults 65 or older return a gap; other federal filing triggers are outside this
   approximation. Vermont reads the already forwarded federal AGI directly; US-obligation interest is outside
   these wage-only cases.
5. `brackets-with-published-base-tax` carries MO's whole-dollar instruction in the `calculation` text, while NE
   explicitly preserves published cents. The reader recognizes that whole-dollar wording; a future data revision
   should provide a structured rounding field or distinct rule ID rather than change that wording silently.
6. CO/CT AMT and CA itemized AMT are implemented with the inputs above. Missing required producer lines return
   incomplete coverage. Some original regular-only cases remain isolated for baseline continuity; full-program
   golden cases and top-rate tests cover the supplemental programs. CT assumes no state AMTI modifications for
   modeled ordinary wages, as recorded by the collector. CA retains the ordinary self-supporting adult assumption;
   dependent-student limits are outside this path.
7. [Idaho's resident instructions][id] charge $10 once per required return, after nonrefundable credits. Use
   the common case of an independent, under-65, ordinary wage filer with no public-assistance/blindness exemption.
   The sourced 2026 filing thresholds are $16,100 single, $24,150 HOH and $32,200 joint, derived from the pinned
   collector's federal standard deduction amounts and marked estimated. Compare combined federal-income wages
   with the federal filing status, not taxable income or voluntary filing. Below/equality cases for all three
   statuses and a two-worker joint return test the once-per-return charge. Other filing triggers and exemptions
   remain outside this approximation; amounts and thresholds live entirely in fixture data.
8. **Iowa separate filing is outside launch scope**, rather than a missing-input case for a supported household.
   [Iowa requires matching state and federal statuses][ia]; P3 excludes federal married-filing-separately.
   The impossible joint-federal / separate-Iowa fixture is removed, and the top-rate loop excludes that status.
   Future federal MFS support would need the other spouse's figures for the alternate calculation.

`returnLines.creditsCannotOffsetSurcharges` identifies CA behavioral-health tax, CA additional minimum tax and
Idaho's $10 charge for P6c ordering; CO/CT AMT is available to the credits above. AMT calculations also return
program-ID-suffixed income, exemption and tentative-tax lines.
P6c must preserve the credit restrictions; P6b alone does not establish the final credit-adjusted liability.
`Covered` describes availability, not publication finality: integration must retain the input evidence and the
estimated schedule assumptions above. These limitations require source or interface follow-up before claiming
complete state income-tax coverage for all households.

## Validation

`npm ci` used the exact lockfile under Node 26 in the initial round. The initial complete check passed 13,349
tests, lint, typecheck, build and browser smoke with the required browser permission. Round 2 first reproduced
five failures for AR, WI/MN, CA itemized AMT, CO/CT/ID and missing-zero/cutoff handling, then passed all 223
targeted P6b tests. Fix-round validation uses `npm run check` under Node 26 with browser permission, covering
lint, typecheck, the entire test suite, build, browser inventory and smoke. No golden outside P6b changes.

Round 3 first reproduced five failing regression tests: AR raw selection, CO duplicate standard addback,
CO/CT credit protection, missing WI/MN cutoff and missing CO duplicate component. The targeted invocation is
`fnm exec --using=26 node --import tsx --test 'tests/us/p6b/*.test.ts'`.
All 238 targeted tests pass. Each reported surviving mutation was applied separately and caught by its named
round-3 golden: WI HOH routed to joint, CA taxable line floored before addbacks, CO net modifications dropped,
missing CO state-tax addback accepted as zero, and CT recapture omitted from the AMT comparison. Each mutation
failed the intended assertion; source was restored after every run. Existing installed dependencies match all
exact lockfile pins (`npm ls --depth=0`); no dependency reinstall or golden capture was needed in this round.

Round 4 reproduced both requested failures before the fix: CO AMT income $333,900 instead of $309,900 and
AR tax $2,595 instead of $2,591 at $80,000. The nine new targeted tests and seventeen new goldens cover both
reported cases, other CO adjustment classes, missing/invalid overlap facts, raw AR bands, remaining schedule
transitions and missing adjoining rows. No earlier input, expected amount, assertion or tolerance is changed.
Final validation uses Node 26 `npm run check` after all edits, including this note.

Round 5 removes only `highIncomeDeductionAddback` from the existing property-only income-tax-election input,
retaining `stateIncomeTaxAddback: 0`. The missing component must report incomplete coverage instead of the
incorrect $333,900 AMT base / $11,586 tentative tax. Three new regressions cover both itemized elections,
the complete-total alternative, explicit zero and the boundary where known state tax exhausts additions.
All four golden files, including every existing input, expectation and tolerance, remain unchanged.
The senior-deduction line citation is qualified by publication year; its tax treatment is unchanged.

Round 6 reuses `co-state-tax-and-deduction-overlap` ($44,000 additions, $10,000 known state tax), removing only
`highIncomeDeductionAddback`. The new regression requires incomplete coverage with that field named in the gap.
In a temporary copy, weakening the guard to accept any positive state-tax component fails this assertion:
it returns complete with a $333,900 AMT base and $11,586 tentative tax. The temporary source was restored and
removed; working-tree source and all existing expectations remain unchanged. All four round-5 tests pass with
the original guard. Final validation uses Node 26 `npm run check` after this note.

## Issue #476: NJ and VA filing thresholds

Coder: Codex Sol (`gpt-6.1-sol`), effort `high`, class Simple. Tax year 2026 only.

P6b now consumes P6a's `belowFilingThreshold` return line when calculating ordinary primary schedule liability.
The generic flag avoids jurisdiction checks and policy amounts in source. P6a retains ownership of income
conformity, filing-status selection and boundary comparison. The schedule still validates its parameters;
only its regular tax amount becomes zero. Taxable income, base return lines and the unit ID survive for P6c.
An absent flag retains the existing schedule-only behavior. No credit or housing election is implemented here.

Virginia is included: merged #461 / #479 already emits the flag from VAGI with a strict `<` comparison.
New Jersey emits it from gross income with inclusive `<=`. Both producers were previously ignored by P6b.
No P6a source, copied data, prior golden input, expectation, assertion or tolerance changes in this follow-up.
The existing NJ and VA P6b cases all exceed their thresholds; existing corrected cases/cells are **0/0**.

`filing-threshold-golden.json` adds **24 cases / 96 expected schedule amounts**, split as **12/48 for NJ**
and **12/48 for VA**, all in 2026. Each state covers single, head of household, joint and separate schedule
statuses one dollar below, at and one dollar above its threshold. HOH has one qualifying dependent;
joint has two adults, one earning all wages. Direct federal MFS remains outside P3: its six cases exercise
the schedule seam only, not a newly supported federal election. The other eighteen cases also run through
the production P6a registry into P6b in both preliminary and final passes, independently asserting AGI,
taxable income, threshold and flag. Every case checks zero recapture/surcharges, the schedule program line,
and input preservation. A premium control checks NJ gross income versus federal wages and VA VAGI versus
gross wages, so neither taxable income nor the wrong wage measure can substitute for the supplied flag.

### Publisher evidence and independent arithmetic

- [2025 NJ-1040 instructions][nj-return], printed pages 3 and 20, place single/separate gross income of
  $10,000 and joint/HOH gross income of $20,000 within the exemption. Refund claims remain permitted.
  Pages 6–7 give $1,000 per adult and $1,500 per qualifying dependent. Thus the first taxable dollar above
  the threshold is $9,001 single/separate, $18,001 joint and $17,501 HOH. The published schedule on page 63
  and [2026 NJ-1040-ES instructions][nj-es] apply 1.4% in this first band: independently calculated
  $126.014, $252.014 and $245.014 respectively. At/below the gross threshold regular liability is exactly zero,
  even though these exemptions leave positive taxable income. The retained P6b collector schedule is explicitly
  estimated below $100,000; these positive amounts test that fallback, not the final resident-table amounts
  prescribed on page 54. This issue does not replace the collector's estimated fallback or its precision.
- [2025 Virginia Form 760 instructions][va-return], printed page 11, line 9, direct zero tax when VAGI is
  strictly below $11,950 single/separate or $23,900 joint. HOH uses Virginia's single category.
  Page 13, lines 15–16, permits either the table or page 35's rate schedule. The 2026 P6a fixture supplies
  standard deductions of $8,750 single/HOH/separate and $17,500 joint, with $930 per-person exemptions.
  Single/separate taxable income is therefore $2,269/$2,270/$2,271, HOH $1,339/$1,340/$1,341 and joint
  $4,539/$4,540/$4,541. Below-threshold tax is zero. At/above, single/separate gives $45.40/$45.42 -> $45;
  HOH $26.80/$26.82 -> $27; joint gives $60 + $1,540/$1,541 x 3% = $106.20/$106.23 -> $106.
  The threshold/per-person parameters retain P6a's documented 2025 carry-forward estimate status for 2026.
- With $10,001 NJ gross wages and a $2 Section 125 premium, federal wages are $9,999 but NJ gross income
  stays $10,001. The premium does not exceed the medical floor; taxable income remains $9,001 and regular
  schedule tax $126.014. With $11,951 VA gross wages and the same premium, VAGI is $11,949 and regular
  tax is zero despite positive taxable income. Both controls run in both passes.

Rule mapping: NJ schedules A/B consume the inclusive flag in all twelve NJ cases; VA's resident schedule
consumes the exclusive flag in all twelve VA cases. The first-dollar cases also prevent substituting taxable
income for the P6a flag. No expectation combines unrelated rule corrections or comes from an engine capture.

### Mutation and validation evidence

All 25 new tests pass. In an isolated temporary copy, ignoring the P6a flag fails thirteen tests: eight NJ
below/equality cases, four VA below-threshold cases and the income-measure control. Changing only NJ's
producer comparison from `<=` to `<` fails its three launch-status equality cases (22 pass, three fail).
Changing only VA's producer from `<` to `<=` similarly fails its three launch-status equality cases.
Each mutation was restored before the next, and the temporary tree was removed. Working-tree P6a is unchanged.

Exact-lockfile `npm ci`, lint and typecheck pass under Node 26. The required final command, run after this
note, is `fnm exec --using=26 npm run check`; its full-suite and browser results are reported in the PR.

## Issue 489 · 2026 return-line rounding

The 51-jurisdiction schedule inventory has one PA flat-wage program and one MA wage schedule. Utah shares
the former unrounded flat-rate calculation and retains its original treatment. The only existing schedule goldens
affected by the PA and MA corrections are three MA totals.

**Pennsylvania.** Schedule SP line 12 takes the PA-40 line 12 liability. At $6,531 of single wages,
3.07% gives $200.5017, entered as $201. With no dependents, Table 1 gives 90% forgiveness. Line 16 rounds
$180.90 to $181, leaving $20 before other credits. At $5,000, the exact $153.50 liability rounds to $154.
The existing $100,000 reference still gives $3,070. [PA Schedule SP, pp. 2–3][pa-sp]
and [PA Department of Revenue forgiveness tables][pa-forgiveness].

**Massachusetts.** On $9,006 single wages, employee FICA rounds to $689. The $4,400 personal exemption leaves
$3,917 on line 21. The printed line 22 row covers income **over $3,900 through $3,950 inclusive** and gives $196.
Line 28 carries $196. On the line 29 worksheet, 10% of ($9,006 − $8,000) rounds to $101, so the limited income
credit is $95. The first taxable dollar in the same row, $3,901, would give only $195 by rounding the flat product.
[Form 1 worksheets and tax table][ma-form-1].

The 2026 draft Form 1 retains the $24,000 cutoff. The fixture carries forward the 2025 table pending final 2026
instructions. I compared all 480 printed rows with the rounded 5% tax on the band midpoint. The zero entry covers
income below $10. The $50 bands include their upper dollar, and exactly $24,000 uses the last printed tax of $1,199.
At $24,001 line 22 switches to the rate calculation and gives $1,200. The manifest records the source PDF hash.
[2026 draft Form 1][ma-2026-form] and [Form 1 tax table, p. 38][ma-form-1-table].

Above the table, line 28 adds the whole-dollar regular tax and the separately entered whole-dollar surtax.
This changes one total per existing MA case. At $1,207,750 the regular tax of $60,387.50 rounds up and
the $4,000 surtax brings the total to $64,388. At the $1,107,750 threshold, rounding $55,387.50 gives $55,388.
One dollar above it, $55,387.55 rounds up and the four-cent surtax rounds down, again giving $55,388.
The last case combines the regular and surtax rounding corrections. [2026 rates][ma-rates] and [Form 1][ma-form-1].

**Filing thresholds moved to #501.** Shared wage arithmetic can put an exact half-dollar below the rounding tie
before NJ or VA tests its filing threshold. [Issue #501 owns the fix and both regression cases][wage-ties].
A single NJ worker's $16,384.01 gross less a $6,383.51 traditional deferral leaves
$10,000.50, entered as $10,001. After the $1,000 exemption the estimated schedule gives $9,001 × 1.4% = $126.014.
VA wages of $16,384.01 less a $4,434.51 Section 125 premium leave $11,949.50, entered as $11,950.
The $8,750 standard deduction and $930 exemption leave $2,270. At 2% the $45.40 tax rounds to $45.
At one cent below either tie the filer is exempt. One cent above gives the same liability as the tie.
[NJ-1040 instructions][nj-return], [NJ estimated schedule][nj-es] and [2026 draft VA instructions][va-2026].

I compared the complete schedule result for each of the 258 existing schedule and filing-threshold fixtures
across 51 jurisdictions. Only the three MA cases above differed. The new schedule goldens cover PA's liability
and half-dollar tie, MA's first and adjacent table rows, the $24,000 handoff and both sides of surtax rounding.

Six single-change mutations failed their targeted tests. Removing PA liability rounding produced $200.5017.
Using the MA flat product at $3,901 produced $195. Making table upper bounds exclusive gave $199 at $3,950.
Extending the zero band through $10 gave zero there. Removing regular-tax rounding passed $196.25 to line 28.
Removing surtax rounding left $0.48 and $0.52 on line 28b. The default test suite now exercises the base,
schedule and credit stages together for the $181 PA and $95 MA awards and their $20 and $101 balances.

### Review checks with whole-dollar inputs

- PA line 12 rounds each return's tax. At $65,000, multiplying by 307 and dividing by 10,000 gives exactly
  $1,995.50, which rounds up to $1,996. On a joint return, ($6,500 + $6,531) × 3.07% = $400.0517, or $400.
  On separate returns, $6,500 × 3.07% = $199.55 and $6,531 × 3.07% = $200.5017, or $200 and $201 respectively.
  [PA-40 rounding instructions, p. 4][pa-rounding] and [2026 PA rate][pa-rate].
- Utah's 2026 rate gives $100 × 4.45% = $4.45 at the schedule stage. The new golden checks that amount before
  credits. [Utah S.B. 60, §3][ut-rate-law].
- MA's printed zero band gives $0 on $9, and the row over $3,900 through $3,950 gives $196 on $3,917.
  The schedule needs a positive table width to interpret these bands. With the width missing or zero, the tested
  result for either income is a coverage gap. [Cached Form 1 instructions, pp. 14 and 38][ma-cached].

The review adds one PA golden and one UT golden, each checking schedule tax and tax before credits.
The joint/separate, missing-width and zero-width checks exercise the production stages directly.
The PA mutations remove rounding, use bare binary rounding at the $65,000 tie, sum rounded spouse taxes on
a joint return, or allocate a rounded joint liability across separate returns. The UT mutation rounds $4.45
to $4. The MA mutations substitute zero tax for a missing or zero width. Each has a targeted regression above.
The upstream wage-subtraction examples from the reviews require cent inputs and fall outside the whole-dollar
input scope. The shared payroll work is tracked in [PR #508][exact-wages].

## Arkansas low-income tables and line 7B (#500)

The 2026 projection carries the 2025 resident low-income tables. For these wage-only households the table takes
line 25 AGI. The table includes the standard deduction, so line 27 is zero and line 28 equals line 25. On the
ordinary schedule, line 28 instead takes income after the deduction. The 2026 deduction is $2,470 per filer.
[AR1000F instructions, printed pp. 23–25][ar-tables-500] and [2026 AR1000ES, p. 2][ar-es].

Line 7B lists claimed Arkansas dependents. CTC or other-dependent eligibility supplies the claim and the
ordinary support and income assumptions. EITC alone can remain with a parent who released the dependency claim.
A qualifying relative can meet line 7B through kinship. An unrelated household member can qualify through
full-year residence. An older foster child needs full-year residence. A foster newborn can have lived in the
home since birth with fewer months, so the date of placement can matter. The form requests an SSN, and a claimed
ITIN leaves identification and foreign-dependent eligibility unresolved. [Resident instructions, pp. 9, 11–12][ar],
[AR1000F, line 7B][ar-form-500] and [DFA Subject 104][ar-dependents-500].

- **Federal head with a foster child.** At age ten, an agency-placed qualifying child who shares the home for
  seven months satisfies the federal head test adopted by Act 483 §6. Arkansas Box 3 requires the foster child
  to be a state dependent. The ordinary return is Single with $20,000 − $2,470 = $17,530 regular taxable.
  The projected regular $17,550 midpoint gave $112 + $144 + $52.70 = $308.70, rounded to $309. The low-income
  head row for zero or one claim gives $0 through $20,820. Line 28 is $20,000 and tax is **$0**. The ordinary
  Single box gives a $29 personal entitlement. Neither it nor the $60 additional credit can offset any tax.
  [Act 483 §6][ar-act483-500], [2010 IRC §§2(b) and 152(c), (f)][irc-2010-500] and [head table][ar-tables-500].
- **Unclaimed adult.** A head earning $20,850 with one claimed child has regular taxable income of $18,380.
  An unclaimed 30-year-old adds no line 7B entry. The $20,821–$20,900 one-dependent row gives **$67**.
  Three $29 boxes give $87, of which $67 is usable. Line 36 has no remaining liability and net tax is $0.
  Counting the adult would give the two-plus table’s $0 through $24,818. [Head table][ar-tables-500].
- **Joint return, `low-table-counts-unclaimed-child`.** At $28,000, regular taxable is $23,060.
  An older seven-month foster placement or an EITC-only child leaves one Arkansas claim. The joint
  $27,901–$28,000 row gives **$420**. Two adults and one dependent give $87. Line 36 uses line 28 of $28,000,
  above $27,600, so both spouses together owe **$333**. With $0 wages, one claim and one release, the capped
  deduction, line 28 and tax are zero. The $87 personal and doubled $120 worksheet entitlements both apply
  against zero combined liability. [Joint table, printed p. 25][ar-joint-500] and [line 36 worksheet][ar-credit-500].
- **Head return, `head-low-table-counts-unclaimed-child`.** At $22,000 the $21,901–$22,000 row gives **$171**.
  Head and child give $87, the additional worksheet gives $60, and $171 − $87 − $60 = **$24**.
  Both original goldens expected a gap because the two-plus schedule conflicted with the one line 7B claim.
  The corrected schedule uses that claim directly. Each golden now requires both the table tax and the net tax.
  Their $6,000 itemized controls give $255 joint ($462 − $87 − $120) and $111 head ($258 − $87 − $60).
  [Head table][ar-tables-500], [line 36 worksheet][ar-credit-500] and [prior calculations](p6c-ar.md).
- **Relative or household member.** Alongside a claimed child, a claimed 30-year-old relative resident seven
  months gives two claims, $116 of personal entitlement and zero table tax at $20,850. As the only possible
  head qualifier, a full-year dependent coded `other` may qualify by household membership alone. The ordinary
  Box 3 relationship gap remains. [Arkansas Box 3 verification](p6a-sc.md).
- **Uncertain second claim.** At $20,850, an ITIN claim or a foster newborn with two months in the home can
  change schedule tax between $67 and $0. Both head rows give $0 at $20,000 and both end before $30,000.
  At $30,000 the regular base is $27,530 and the $27,550 midpoint gives $112 + $144 + $353.60 + $42.55 =
  $652.15, rounded to **$652**. Two confirmed claims settle the table even with a third uncertain child.
  The personal credit still requires the exact number of claims. [Head table][ar-tables-500].

All new money inputs are whole dollars. The printed low-income rows and whole-dollar credit bands require no
floating-point tie calculation. The ordinary midpoint examples use the existing rounding convention.

Three isolated mutations each failed its base-to-schedule assertion. Counting every listed person gave
$0 instead of $420 on the joint foster return. Reusing ordinary Single status gave $309 instead of $0 for
the federal head. Counting just the unclaimed adult as a second dependent gave $0 instead of $67.

### Review cases for uncertain claims

- **Joint, $28,000, one possible ITIN claim.** Either zero or one claim uses the same $27,901–$28,000 row.
  Regular taxable income is $28,000 − 2 × $2,470 = $23,060. The low-income return uses line 28 of $28,000
  and gives **$420** before credits. Line 7B still needs identification and foreign-dependent eligibility.
  The personal credit could be $58 or $87, so the gap arises at the credit stage.
  [Joint table][ar-joint-500], [AR1000F line 7B][ar-form-500] and [2026 credits][ar-es].
- **Joint, $30,000, one confirmed and one possible ITIN claim.** With one claim, AGI exceeds the $29,000
  table ceiling. The regular return deducts $4,940, giving line 28 of $25,060. At the projected $25,050
  midpoint, $5,600 × 2% + $4,800 × 3% + $9,050 × 3.4% = $563.70, rounded to **$564**. The one-claim control
  owes $564 − $87 − 2 × $60 = **$357**. With two claims, line 28 is $30,000 and the $29,901–$30,000 row gives
  **$132**, as in the existing two-claim joint golden. The unresolved claim therefore blocks the schedule itself.
  [Joint table][ar-joint-500], [2026 worksheet][ar-es] and [line 36 worksheet][ar-credit-500].
- **Head, $20,850, three confirmed children.** Regular taxable income is $20,850 − $2,470 = $18,380.
  The two-or-more head table takes line 28 of $20,850 and gives **$0** through $24,818. Two head boxes and
  three child boxes give a $145 personal entitlement. The $60 additional entitlement also faces zero liability.
  [Head table][ar-tables-500], [2026 personal credits][ar-es] and [line 36 worksheet][ar-credit-500].
- **Head, $20,850, one confirmed child and a claimed adult coded `other` at six months.** The child establishes
  head status. The adult's recorded residence falls outside the 7–11 month kinship assumption. The specific
  relationship could establish a second claim. The one-claim row gives **$67** and the two-plus row gives **$0**.
  [Dependent definition, printed p. 9][ar] and [head table][ar-tables-500].
- **Head, $20,850, one confirmed child and a claimed newborn coded `other` at seven months.** Residence for
  seven months can cover a newborn's whole life. The input establishes neither a qualifying relationship nor
  residence since birth. One or two claims again give **$67 or $0**, so the schedule needs more information.
  [DFA Subject 104][ar-dependents-500] and [head table][ar-tables-500].

For a claimed, non-newborn `other` resident 7–11 months, the model assumes an Arkansas-qualifying relationship.
The specific kinship can matter. A known grandniece fails the state's relationship test, and seven months falls
short of full-year household membership for someone alive all year. At $28,000 joint with one confirmed child,
that leaves one claim, $420 before credits and $333 net. Entering the same person as generic `other` yields two
claims and $0 in the joint table's $0–$29,722 band. [26 CAR § 100-143][ar-kinship-500] and [joint table][ar-joint-500].

Each of the five review mutations failed its matching case. Treating any uncertain claim as a possible second
claim blocked the $28,000 schedule. Skipping the comparison above the first table's ceiling selected the regular
schedule at $30,000. Requiring exactly two confirmed claims blocked the three-child return. Moving the six-month
cutoff or dropping the newborn check resolved the corresponding `other` case to a definitive $0.

[ar-kinship-500]: https://codeofarrules.arkansas.gov/Rules/Rule?chapterID=33&levelType=section&partID=941&sectionID=40250&subChapterID=261&subPartID=6195&titleID=26
[ar-tables-500]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=28
[ar-joint-500]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=29
[ar-credit-500]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=25
[ar-form-500]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_FullYearResidentIndividualIncomeTaxReturn_1.pdf
[ar-dependents-500]: https://www.dfa.arkansas.gov/wp-content/uploads/104-DependentsDefined.pdf
[ar-act483-500]: https://www.arkleg.state.ar.us/Home/FTPDocument?path=%2FACTS%2F2021R%2FPublic%2FACT483.pdf#page=3
[irc-2010-500]: https://www.govinfo.gov/content/pkg/USCODE-2010-title26/html/USCODE-2010-title26-subtitleA-chap1.htm

[pa-rounding]: https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf#page=4
[pa-rate]: https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2026/2026_rev-413i.pdf#page=3
[ut-rate-law]: https://le.utah.gov/~2026/bills/sbillenr/SB0060.pdf#page=2
[ma-cached]: ../sources/ma-form-1-2025.txt
[exact-wages]: https://github.com/yuorme/tax-visualizer/pull/508

[pa-sp]: https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40sp.pdf
[pa-forgiveness]: https://www.pa.gov/agencies/revenue/resources/tax-types-and-information/personal-income-tax/tax-forgiveness
[ma-form-1]: https://www.mass.gov/doc/2025-form-1-instructions/download#page=14
[ma-form-1-table]: https://www.mass.gov/doc/2025-form-1-instructions/download#page=38
[ma-2026-form]: https://www.mass.gov/doc/draft-2026-form-1-massachusetts-resident-income-tax-return/download
[ma-rates]: https://www.mass.gov/info-details/tax-rates
[va-2026]: https://www.tax.virginia.gov/sites/default/files/taxforms/early-release/2026-individual/instructions/draft-2026-760-instructions-early-release.pdf

[nj-return]: https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf
[nj-es]: https://www.nj.gov/treasury/taxation/pdf/current/1040esi.pdf
[va-return]: https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf

[ca]: https://www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf
[ny]: https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf
[ct]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct1040es-flat0126.pdf
[dc-rate]: https://otr.cfo.dc.gov/page/dc-individual-and-fiduciary-income-tax-rates
[dc-form]: https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_D40_Book_082026_v1.pdf
[de]: https://revenue.delaware.gov/software-developer/tax-rate-changes/
[al]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf
[ar]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf
[ar-es]: https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf
[wi]: https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf
[mn]: https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf
[md]: https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf
[sc]: https://dor.sc.gov/sites/dor/files/SoftwareDeveloperForms/SC1040TT.pdf
[wv]: https://tax.wv.gov/Documents/PIT/2025/it140.PersonalIncomeTaxFormsAndInstructions.2025.pdf
[ca-p]: https://www.ftb.ca.gov/forms/2025/2025-540-p.pdf
[ca-p-instructions]: https://www.ftb.ca.gov/forms/2025/2025-540-p-instructions.html
[co]: https://tax.colorado.gov/individual-income-tax-guide
[co-amt]: https://tax.colorado.gov/sites/default/files/documents/DR0104AMT_2025.pdf
[co-return]: https://tax.colorado.gov/sites/default/files/documents/DR0104_2025.pdf
[co-table]: https://tax.colorado.gov/sites/default/files/documents/Book104_2025.pdf
[irs-6251]: https://www.irs.gov/pub/irs-pdf/f6251.pdf
[irs-6251-draft]: https://www.irs.gov/pub/irs-dft/f6251--dft.pdf
[irs-6251-instructions]: https://www.irs.gov/instructions/i6251
[usc-56]: https://uscode.house.gov/us/usc/t26/subtitleA-chapter1-subchapterA-partVI.html
[ct-return]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct-1040_1225.pdf
[ct-amt]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct-6251_1225.pdf
[id]: https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf
[ia]: https://revenue.iowa.gov/taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/filing-status
[wage-ties]: https://github.com/yuorme/tax-visualizer/issues/501#issuecomment-7378931251

## Minnesota alternative minimum tax (2026 only, #495)

Minnesota's final inflation bulletin sets the 2026 AMT exemptions at $97,470 for joint returns, $48,740 for
separate returns and $73,100 for single and head-of-household returns. It also publishes the ordinary bracket
thresholds, standard deductions and dependent exemption. The 6.75% AMT rate is enacted in section 290.091,
subdivision 1(a). [Final inflation bulletin, pp. 1–3][mn-inflation-495] and [Minnesota statute][mn-law-495].

The 2026 M1MT and M1MA worksheets, M1 tax table and printed bracket bases used here come from draft forms.
Their draft-derived data already carry `estimated: true`. The engine follows draft M1MT line 28, which takes
regular tax from M1 line 10 before credits. Subdivision 2(d) defines regular tax after nonrefundable credits.
The joint calculation below shows how that difference affects net tax. Recheck line 28 against subdivision 2(d)
when the department publishes the final 2026 M1MT. [Draft M1MT][mn-amt-495] and [statutory definition][mn-law-495].

For a full-year resident wage return, M1MT starts with federal AGI. The wage model has no federal 6251
lines 2c–3 preferences, business adjustments or bond interest. It carries the standard filer's M1M line 13
charitable subtraction to M1MT line 18. An itemizer instead carries M1SA medical and charitable deductions to
lines 9 and 11. Property tax, mortgage interest, the standard deduction and dependent exemptions reduce only
regular income. Unidentified additions or an itemizer's unidentified M1M subtractions require more information.
The projections assume eligible current-year cash gifts and no prior-year AMT credit.
[M1MT and instructions][mn-amt-495], [M1M][mn-m1m-495] and [M1SA][mn-m1sa-495].

Line 24 rounds 25% of positive income over the filing-status threshold. Line 25 subtracts that reduction from
the exemption, down to zero. Tentative liability is 6.75% of positive income after the remaining exemption.
Line 29 charges only tentative tax above whole-dollar regular tax on M1 line 10. Both taxes are rounded before
the comparison. Net tax before credits is M1 lines 10 and 11 added together. [M1MT, lines 20–29][mn-amt-495].

The following calculations use the department's 2026 final-draft forms and M1 instructions. The Midwest credit
projection supplies the sourced M1MT parameters, including its M1SA floors and ceiling. P6b accepts the original
credit inventory location and the schedule location. Integration must retain the credit projection's supplements
and the printed joint bracket bases from page 39. M1MA's direct calculation also uses the existing printed
single bases. [M1 instructions, pp. 11–13, 32–39][mn] and [M1MA][mn-m1ma-495].

- **Head, four dependents, $203,000 wages and $5,000 gifts.** M1M line 13 gives
  ($5,000 − $2,030 − $500) × 50% = $1,235. M1 taxable income is $201,765 − $23,000 − 4 × $5,300 = $157,565.
  Line 10 is $2,194.04 + ($157,565 − $41,010) × 6.8% = $10,119.78, rounded to $10,120.
  AMT income is $201,765. The $89,265 excess reduces the $73,100 exemption by $22,316 to $50,784.
  Tentative tax is $150,981 × 6.75% = $10,191.2175, rounded to $10,191. **Additional tax is $71.**
  The existing Midwest credit-stage gap now yields $10,191 net with its AMT credit entry at zero.
- **Single phaseout boundary.** At $112,499, $112,500 and $112,502 of wages, the $15,300 standard deduction
  leaves $97,199, $97,200 and $97,202 taxable. The printed base of $1,782.09 plus 6.8% of income over $33,310
  gives $6,126.542, $6,126.610 and $6,126.746. Each rounds to $6,127. AMT income equals wages. The first two
  keep the $73,100 exemption. The last loses round($2 × 25%) = $1. Applying 6.75% to $39,399, $39,400 and
  $39,403 gives tentative tax of $2,659, $2,660 and $2,660. Line 29 is zero for all three.
- **Joint at $150,000.** Taxable income is $150,000 − $30,600 = $119,400. Regular tax is
  $2,605.45 + $70,700 × 6.8% = $7,413.05, rounded to $7,413. AMT income is exactly the joint threshold.
  The full $97,470 exemption leaves $52,530 × 6.75% = $3,546 rounded. Additional tax is zero.
- **Joint at $300,000, eight dependents.** The standard deduction loses ($300,000 − $244,400) × 3% = $1,668.
  Taxable income is $300,000 − $28,932 − $42,400 = $228,668. Regular tax is $12,450.49 + $35,188 × 7.85%
  = $15,213 rounded. AMT income of $300,000 reduces the joint exemption by $37,500 to $59,970.
  $240,030 × 6.75% rounds to $16,202. The $989 difference brings tax before credits to $16,202.
- **Single, exhausted exemption.** At $405,000 the standard deduction loses $93,400 × 3% + $67,200 × 10% =
  $9,522. Taxable income is $405,000 − $5,778 = $399,222. The printed $14,315.27 plus $196,072 × 9.85%
  rounds to $33,628. The AMT exemption floors at zero because $292,500 × 25% exceeds $73,100.
  $405,000 × 6.75% rounds to $27,338, leaving zero additional tax.
- **Single itemizer at $200,000.** Medical expenses of $28,000 and $4,000 of after-tax premiums exceed the
  $20,000 floor by $12,000. Gifts of $6,000 exceed the $2,000 floor by $4,000. Regular deductions also include
  $60,000 mortgage interest and $10,000 property tax. The resulting $114,000 taxable income gives
  $6,958.25 + $4,570 × 7.85% = $7,316.995, rounded to $7,317. Only $16,000 carries to M1MT. On $184,000
  of AMT income the exemption is $73,100 − $71,500 × 25% = $55,225. Tentative tax on $128,775 is $8,692
  rounded, giving $1,375 additional tax.
- **Itemized cash ceiling and pretax premiums.** $104,000 gross less $4,000 in section 125 premiums gives
  $100,000 AGI. The $10,000 medical expense equals the floor. The $80,000 cash gift is capped at $60,000,
  then reduced by $1,000. Both income measures are $41,000. The M1 single table cell is $2,308, and the
  full $73,100 exemption leaves zero tentative and additional tax.
  The exported `mn-minimum-tax-tentative` is a normalized liability. Raw M1MT line 27 is
  ($41,000 − $73,100) × 6.75% = −$2,166.75, rounded to −$2,167. Normalization gives $0, and line 29 stays $0.
- **Joint marriage-credit tie.** Wages of $213,041 and $150,948 total $363,989. The standard deduction loses
  $2,802 + round($26,189 × 10%) = $5,421. Joint taxable income is $363,989 − $25,179 = $338,810.
  The printed joint base of $23,789.82 plus $880 × 9.85% is $23,876.50, rounded to $23,877.
  AMT income of $363,989 reduces the exemption by round($213,989 × 25%) = $53,497 to $43,973.
  Tentative tax on $320,016 rounds to $21,601, leaving zero additional tax. M1MA splits taxable income at
  $150,948 − $15,300 = $135,648. The two single taxes are $6,958.25 + $26,218 × 7.85% = $9,016 rounded
  and $14,315.27 + $12 × 9.85% = $14,316 rounded. The credit is $23,877 − $23,332 = **$545**.
  The credit brings the test return to $23,332 net. [M1MA, lines 9–19][mn-m1ma-495].
- **Standard medical-expense credit-stage fixture.** Its supplied regular tax is $871. The standard election
  leaves AMT income at $100,000 despite $18,000 of medical costs and $2,000 of after-tax premiums. The
  $73,100 exemption leaves $26,900 × 6.75% = $1,815.75, rounded to $1,816. The second existing Midwest
  gap therefore becomes $945 of additional tax and $1,816 net, with zero AMT credit. At a supplied $1,816 of
  regular tax, the same worksheet yields zero additional tax.
- **Separate state-unit schedule.** The isolated MFS input supplies $150,000 AGI and a regular taxable base of
  $135,534. The regular tax is $6,225.25 + ($135,534 − $96,740) × 7.85% = $9,271 rounded. The $75,000
  AMT phaseout threshold leaves an exemption of $48,740 − $18,750 = $29,990. Tentative tax on $120,010
  rounds to $8,101 and line 29 is zero. Federal separate-return filing remains outside launch coverage.

Seven isolated mutations each failed an M1MT assertion. Dropping the phaseout, changing 6.75% to 6.5%,
allowing the regular deduction, charging all tentative tax, and omitting the standard charitable subtraction
each failed the $71 head case. Omitting medical expenses raised the itemizer’s additional tax from $1,375
to $2,388. Removing the cash ceiling changed the $41,000 AMT income in the pretax-premium case.

### Review cases for bracket rounding and the marriage credit

- **Single, $105,469 wages.** The $15,300 standard deduction leaves $90,169 taxable. M1 line 10 is
  $1,782.09 + ($90,169 − $33,310) × 6.8% = $5,648.502, rounded to **$5,649**. Carrying the unrounded
  first-bracket tax of $1,782.085 would give $5,648.497 and round down. AMT income is $105,469, below the
  $112,500 phaseout threshold. ($105,469 − $73,100) × 6.75% = $2,184.9075, rounded to $2,185. Line 29 is
  zero and net tax is $5,649. [M1 instructions, p. 39][mn] and [M1MT][mn-amt-495].
- **Joint, $175,000 and $125,000 wages, eight dependents and M1MA enabled.** The eight-dependent calculation
  above gives $228,668 taxable, $15,213 regular tax, $16,202 tentative tax and $989 additional AMT. M1MA
  splits income at $125,000 − $15,300 = $109,700, leaving $118,968. Single tax on the two portions is
  $6,958.25 + ($109,700 − $109,430) × 7.85% = $6,979.445 and
  $6,958.25 + ($118,968 − $109,430) × 7.85% = $7,706.983. M1MA line 17 uses $15,213. The credit is
  $15,213 − $6,979 − $7,707 = **$527**. The draft forms give $15,213 + $989 − $527 = **$15,675 net**.
  [M1MA, lines 9–19][mn-m1ma-495] and [M1MT, lines 27–29][mn-amt-495].

A literal reading of subdivision 2(d) gives regular tax after the marriage credit of $15,213 − $527 = $14,686.
That comparison gives $16,202 − $14,686 = $1,516 of AMT and $14,686 + $1,516 = **$16,202 net**.
[Minn. Stat. § 290.091, subd. 2(d)][mn-law-495].

Each review case caught its targeted mutation. Skipping the bracket-base cent rounding gave $5,648 on the single
return. Using regular tax plus AMT on M1MA line 17 gave a $1,516 marriage credit and $14,686 net on the joint return.

[mn-inflation-495]: https://www.revenue.state.mn.us/sites/default/files/2025-12/inflation-adjusted-amounts-2026.pdf#page=3
[mn-law-495]: https://www.revisor.mn.gov/statutes/2026/cite/290.091#stat.290.091.2
[mn-amt-495]: https://www.revenue.state.mn.us/sites/default/files/2026-11/m1mt-26.pdf
[mn-m1m-495]: https://www.revenue.state.mn.us/sites/default/files/2026-11/m1m-26.pdf
[mn-m1sa-495]: https://www.revenue.state.mn.us/sites/default/files/2026-11/m1sa-26.pdf
[mn-m1ma-495]: https://www.revenue.state.mn.us/sites/default/files/2026-10/m1ma-26.pdf
