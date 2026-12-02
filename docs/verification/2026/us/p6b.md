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
2025 D-40 table carried to 2026, and several indexed or annual-table parameters remain estimates.

Every distinct schedule program ID in these six collections has a golden exercise or an explicit tested
coverage limit. The suite also compares the measured high-income wage slope against the collectors' independently
recorded publisher top rates for all 51 jurisdictions, for every collected state filing status. It removes only
the explicitly blocked supplemental programs when measuring the ordinary schedule. This is a schedule-rate
check, separate from credits, deductions, payroll and local taxes. The publication/integration PR still owns
the full annual reference suite and Tax Foundation reconciliation required by the US plan.

## Independent expectations

The new `golden.json` contains 158 cases: 153 numeric cases and five coverage-limit cases, with 188 expected
numeric fields including AMT and credit-order return lines. It is handwritten publisher cases and arithmetic,
never a capture of this engine. The inventory contains 56 distinct program IDs across 110 pinned program records.
Each case includes its calculation. Existing Canadian and US golden files are unchanged. The fixture tests additionally
lock the copied subtree hashes, reject missing table rows, distinguish explicit zero from missing data, and
check missing units, filing-status coverage, overlapping primary schedules and partial-year programs.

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
| Published resident tables | CA/HI/DC boundary cases; missing-row tests also cover MD/SC/WV |
| Midpoint annual tables | AL first/last bands, DE publisher examples, OK cutoff and AR adjustment cases |
| Filing-status selection | CA/HI/MT/NM/OR/VT status cases; NJ B, MD joint, WV separate and MS split unit |
| NY recapture | First worksheet all three statuses; four-place rounding, later start/cap and flat-AGI case |
| CT addback/recapture | Threshold, first step, step edge, maximum, final open interval and joint initial tax |
| AR schedules/adjustments | Regular ceiling; first/next/final adjustment rows; no adjustment above final row |
| AR low-income election | Single, both HOH groups, both joint groups; itemized cases bypass the table |
| Idaho zero band | Below, at and above single band, plus independent top-rate check of regular tax |
| Louisiana filing gate | Below/at federal mandatory threshold; state separate unit keeps federal joint status |
| CA behavioral-health surcharge | At/above $1 million; separate whole-dollar surcharge and credit-order line |
| MA/ME surtax | MA exact threshold and first dollar above; ME $1.1 million calculation |
| Vermont minimum | AGI exactly $150,000 versus $150,001 with the same taxable income |
| Iowa alternate tax | Exclusion floor, alternate wins and ordinary wins; MFS pooling explicitly blocked |
| CA standard-deduction AMT | Smith case; phaseout start, first reduction, exhaustion and first dollar beyond |
| Unsupported contract inputs | CO/CT AMT, ID charge, Iowa MFS pooling and CA itemized AMT gap cases |

CA AMT reconstructs ordinary wage AMTI before the standard deduction from P6a AGI and its additions/subtractions.
At AMTI $359,633 the single exemption remains $95,902; at $359,634 it is $95,901.75; at $743,241 it is zero.
The note's cases verify the exemption and tentative minimum tax through named return lines even when regular
tax exceeds tentative minimum tax. The comparison uses regular tax before credits and excludes the behavioral
health surcharge. This avoids inventing AMT from a credit-reduced regular liability.

## Assumptions and coverage limits

Issue #424 had no orchestrator comments when read. The following are the closest common-case interpretations
where the current data or stage interface omits a fact. They must remain visible during P8b integration.

1. P6a supplies nonnegative taxable income with the return's input-line rounding already applied. P6b preserves
   published cents, table boundaries and explicit whole-dollar calculation rules. NY rounds the completed
   worksheet, then reports rounded schedule tax and the remaining recapture so ordinary rounding is not recapture.
2. Below-table substitutes remain estimates. NY uses its 2026 estimated-payment schedule below the resident
   cutoff; OR, ME and RI use the collector's documented schedule fallback. Midwest KS/MN/ND/WI fixtures contain
   bracket schedules and a textual resident-table requirement, but no resident-table cells; apply the supplied
   schedule as a provisional common-case result. It is not an exact resident lookup at low incomes. NM's final
   annual table rounding is likewise unavailable. Do not label these results as final resident-table amounts.
3. AL/AR/OK midpoint rules and AR indexed thresholds retain the collectors' derivations. OK's enacted joint
   bands give $3,845.50 at $95,000, rounded to $3,846, one dollar above the draft worksheet. No fixture is silently
   replaced with a withholding formula. AL equality at $100,000 is resolved as described above.
4. LA uses the collector's independent, under-65, wage-only mandatory-filing thresholds. It tests combined federal
   income wages using the federal filing status, even for a state separate return. Voluntary federal filing does
   not establish a liability. Adults 65 or older return a gap; other federal filing triggers are outside this
   approximation. Vermont's minimum uses state AGI as federal AGI for ordinary conforming wages; special federal
   versus state AGI differences and US-obligation interest are outside these wage-only cases.
5. `brackets-with-published-base-tax` carries MO's whole-dollar instruction in the `calculation` text, while NE
   explicitly preserves published cents. The reader recognizes that whole-dollar wording; a future data revision
   should provide a structured rounding field or distinct rule ID rather than change that wording silently.
6. **CO `co-alternative-minimum-tax` and CT `ct-alternative-minimum` are blocked.** P3 passes neither federal
   AMTI, the federal exemption nor tentative minimum tax into P6b. They return incomplete coverage, including
   when regular tax is known. Their regular-only golden and rate tests explicitly omit these supplemental
   programs; default full program sets have separate gap tests. They are never treated as a verified zero.
7. **ID `id-permanent-building-fund` is blocked.** The $10 charge depends on a mandatory return and follows
   nonrefundable credits. Neither the filing-required fact nor an ordered post-credit charge seam exists here.
   A positive taxable amount is not a substitute for that fact. The ordinary zero-band schedule is tested in
   isolation, and the unmodified program set returns incomplete coverage.
8. **Iowa separate-return alternate tax is blocked.** P3 supplies one state unit, not both spouses' state net
   incomes and their rounded allocation share. Joint and HOH alternate tax are implemented. Separate units
   return a gap instead of applying the household exclusion twice.
9. **CA itemized AMT is blocked.** Aggregate P6a deductions cannot identify allowed property/medical addbacks
   and the Schedule P high-income itemized adjustment. Standard-deduction, ordinary self-supporting wage adults
   are covered under the collector's young-adult assumption. Do not use this path for dependent-student limits.

`returnLines.creditsCannotOffsetSurcharges` identifies the CA behavioral-health and additional minimum-tax
amounts for P6c ordering. CA AMT also returns program-ID-suffixed income, exemption and tentative-tax lines.
P6c must preserve the credit restrictions; P6b alone does not establish the final credit-adjusted liability.
`Covered` describes availability, not publication finality: integration must retain the input evidence and the
estimated schedule assumptions above. These limitations require source or interface follow-up before claiming
complete state income-tax coverage for all households.

## Validation

`npm ci` used the exact lockfile under Node 26. The targeted P6b suite passes all 165 tests. The initial full
check passed lint, typecheck, all 13,349 tests, build and browser inventory; Chromium's launch was blocked by the
macOS sandbox. The browser step passed with the required permission, followed by a successful complete
`npm run check` with that permission: 13,349 tests, lint, typecheck, build, browser inventory and smoke.
Smoke covered 40 pages, 323 states, 28 contrast scans and four full accessibility scans. Documentation lint
also passed after the final note edit. No existing golden cases, expectations or tolerances were changed.

[ca]: https://www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf
[ny]: https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf
[ct]: https://portal.ct.gov/-/media/drs/forms/2025/income/ct1040es-flat0126.pdf
[dc-rate]: https://otr.cfo.dc.gov/page/dc-individual-and-fiduciary-income-tax-rates
[dc-form]: https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments/2025_D40_Book_082026_v1.pdf
[de]: https://revenue.delaware.gov/software-developer/tax-rate-changes/
[al]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf
[ar]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf
