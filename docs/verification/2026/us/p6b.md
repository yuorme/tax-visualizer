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

Data integration must carry **all five fixture supplements** into collector data, then run the P6b cases through
the production loader against those integrated inputs before claiming parity. The pinned collector schedules
alone still return the superseded WI/MN estimates and incomplete AR/HI/ID coverage. This PR changes fixtures only.

| Collector / supplement | Inputs integration must retain |
| --- | --- |
| Midwest WI | 1,002 final resident rows, all filing columns and independent $100,000 cutoff |
| Midwest MN | 901 draft resident rows, all filing columns, $90,000 cutoff/descriptions and draft estimate evidence |
| South Central AR | 29 adjustment-band rows/bounds and round-3 published upper regular bracket, with source evidence |
| West HI | Explicit $100,000 table cutoff independent of surviving rows |
| West ID | Derived under-65 wage-only filing thresholds and ordinary nonexempt-filer assumption |

Every distinct schedule program ID in these six collections has a golden exercise or an explicit tested
coverage limit. The suite also compares the measured high-income wage slope against the collectors' independently
recorded publisher top rates for all 51 jurisdictions and every supported collected state filing status, with
the full supplemental program sets and explicit federal AMT inputs. Iowa separate filing is excluded as described
below. This is a schedule-rate check, separate from credits, deductions, payroll and local taxes. ME's 9.15%
retains the collector's derived 7.15% + 2%, and MA's 9% retains 5% + 4%; both keep `estimated: true` and the exact
collector derivations. The publication/integration PR still owns
the full annual reference suite and Tax Foundation reconciliation required by the US plan.

## Independent expectations

The three P6b golden files contain 217 cases: 212 numeric cases and five missing-input guard cases, with 448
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
  `regular-upper-bracket`; the provisional midpoint remains only outside the supplemented published bands.
  An itemized AGI $14,644 / taxable $12,144 case must bypass low-income tax $29: ordinary midpoint $12,150
  gives $5,600 × 2% + $950 × 3% = $140.50, rounded to $141.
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
`standardDeductionAddback` whenever standard-election state additions are nonzero, explicitly zero when all
additions are unrelated. A missing/nonfinite component is incomplete, just like `stateIncomeTaxAddback` for
itemized-income-tax additions. These are state-base components, separate from the federal forwarding in #472.

Two isolated worksheet regressions retain a nonzero net state modification. The itemized case is $141,100
less $90,100 exemption, plus $3,000 additions, less $500 duplicate state-tax addback and $1,000 subtraction:
$52,500. The standard case is $141,100 less $90,100 exemption, plus $12,000 additions, less $10,000 duplicate
standard addback and $500 subtraction: also $52,500. Each gives $1,821.75 → $1,822
tentative, less provisional $440 regular = **$1,382** additional. Dropping net adjustments fails these cases.
The retained **sub-$50,000 CO regular formula is provisional**: the [latest published resident table][co-table],
page 34, gives **$438 at $10,000**, versus the formula's $440. The isolated positive vectors preserve existing
expectations under that explicitly provisional regular-tax assumption; they do not claim resident-table accuracy.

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

The CA deduction lines and conditional CO state-tax/standard-deduction components above are state-base facts,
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
[ct-return]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct-1040_1225.pdf
[ct-amt]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct-6251_1225.pdf
[id]: https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf
[ia]: https://revenue.iowa.gov/taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/filing-status
