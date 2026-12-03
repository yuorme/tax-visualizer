# P6a Northeast: state tax bases and deductions

Issue [#460](https://github.com/yuorme/tax-visualizer/issues/460), parent
[#423](https://github.com/yuorme/tax-visualizer/issues/423). **Tax year 2026 only.**
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Changes are confined to `src/us/engine/state/base/regions/ne/`, `tests/us/p6a-ne/` and this note.
Production `data/us/`, shared formulas, P3 contracts, schedules, credits and the UI are unchanged.
NY remains the pilot's responsibility. Every other Northeast base formula ID is registered, including
the shared NH zero and VT's consumed medical component. This is ordinary resident wage coverage,
subject to the explicit limits below; it is not a claim of complete state resident-return coverage.

## Imported inputs and evidence

Collector [PR #444](https://github.com/yuorme/tax-visualizer/pull/444), commit
`b1733b40d325f2fa014f07a9046c434ed817e248`, supplies
`data/us/2026/northeast/{CT,ME,MA,NH,RI,VT,NJ,PA}.yaml`.
Each fixture retains the parsed `incomeTax.base` unchanged. Other sections are explicit missing values;
no unrelated rates, credits, defaults or housing-election parameters are imported. Referenced source
records come from that commit's `tests/us/p4-ne/sources.json`.

The complete federal fixture and its source records come from pilot commit
`d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`, `data/us/2026/{federal,sources}.yaml`.
The federal YAML is byte-identical. Real P5 wage bases and federal returns supply all test inputs;
MA also reuses P5's payroll calculator for each worker's own employee payments.

`tests/us/p6a-ne/inputs/imports.json` records the full commits, source paths, selection descriptions,
original file hashes, fixture hashes and joined source-index hash. Tests check the fixture hashes,
load all eight states with production `loadYear`, and assert the complete 15-entry/nine-formula inventory.
The input directory disables formatting to preserve imported bytes. Existing estimate envelopes remain:
MA's static-Code cash-gift cap is interpretive, RI resident instructions are draft, and carried resident
rules are provisional where the collector says so. No numeric policy value is introduced in engine code.

## Program coverage and elections

| Formula ID | Implemented paths | Golden mapping |
| --- | --- | --- |
| `ct-agi-exemption` | Federal wage conformity; three accepted filing statuses; ceiling-step exemption; zero floor | `ct-*` |
| `me-agi-deduction-exemption` | Standard/adjusted federal itemized; SALT removal/property restoration; medical cap exception; both phase-outs | `me-*` |
| `ma-wage-base` | Gross-wage conformity; own FICA caps; qualifying rent; cash gifts; personal/dependent and federally itemized medical exemptions | `ma-*` |
| `verified-zero` (NH) | Sourced untaxed wage base through shared dispatch and candidate API | `nh-*` |
| `ri-federal-agi-base` | Standard and personal/dependent allowances; every ceiling-step edge and strict upper endpoint | `ri-*` |
| `vt-federal-agi-base` | Standard and personal/dependent allowances; no general state itemization | `vt-*` |
| `vt-medical-deduction` | Federal-itemization condition; subtract standard plus all exemptions; positive excess only | `vt-medical-*`, `vt-published-*` |
| `nj-gross-income-wage-base` | Section 125 inclusion; traditional deferral exclusion; exemptions; medical floor; filing-threshold facts | `nj-*` |
| `pa-gross-compensation` | Section 125 exclusion; retirement inclusion; head maps to single; joint/separate state returns | `pa-*`, filing goldens |

CT, MA, NJ, PA and NH accept `no-deduction`: the name means no general standard/itemized election,
not loss of specifically permitted medical, rent or other deductions. RI and VT accept `standard`
under either federal election. Maine accepts state standard under either federal election;
state itemization requires federal itemization and Schedule 2 line 7 at least equal to the standard.
An ineligible Maine itemized pair returns a coverage gap before candidate scoring; the caller can
request standard separately. No rule silently changes the requested election to maximize a deduction.
Combined-tax selection remains P8b's responsibility.

The independent election test checks every federal/state pair for every state. Both public production
dispatch and an isolated regional registry run each golden in preliminary and final passes. The
candidate iterable is checked for completeness, reusability and equivalence to direct filing.
Missing MA payroll evidence or required federal medical lines, a missing VT component, unsupported
programs and wrong datum units produce eager coverage gaps. Rules do not mutate inputs.

## Filing and integration conventions

Ordinary filing follows the federal unit. PA maps federal head of household to its single route.
For a joint federal household, PA supplies exactly two groups: one joint return, or two separate
state returns with each worker's own wages and accepted Section 125 exclusion. The P6a API calls
the latter `filing: "separate-on-one-return"`; **PA actually has two returns**, identified by
`returnLines.separateStateReturns = 1`, not the DC `separateOnOneReturn` marker.
Only the prescribed zero deduction allocation is permitted. No allocation search is needed.

Separate bases have distinct unit IDs, one adult each, and separate filing status. They retain
combined AGI and a single `creditOwner` marker for downstream household reconciliation. P6c/P8b
must keep PA Tax Forgiveness's combined-spouse eligibility; these bases do not assert that the
spouses are unrelated households or that dependents/household credits can be awarded twice.
Each separate PA-40 rounds its own wage amount, independently of the joint return. Combined AGI
remains a distinct `returnLines` fact; it need not equal the sum of separately rounded wage lines.
Federal-tax subtraction is consumed once; none of these states introduces a statutory federal-income-tax deduction.

NJ reports `belowFilingThreshold` and `grossIncomeFilingThreshold` from **gross** NJ income.
It preserves actual taxable income; P6b must apply the no-regular-tax rule at/below the threshold.
An exemption or medical deduction cannot change the gross-income threshold test.
The inspected pending #471 head (`0810a6dd6409fc918c1262ea216f47d360acf057`) currently runs NJ's
bracket calculation without consuming that gross-income threshold. Report this integration gap to
the schedule owner; this branch does not change the taxable base to disguise a schedule exemption.
MA requires the same year's `options.federalData` for its per-worker FICA deduction, under every
federal election and both passes. Missing data yield a coverage gap rather than an invented payment.

Shared AMT forwarding remains with [#472](https://github.com/yuorme/tax-visualizer/issues/472):
CT AMT needs P5's named federal AMT lines in `returnLines`. This branch does not edit `makeBase`.
No new shared arithmetic change is needed for the implemented base formulas.

## Coverage limits and common-case assumptions

The parent issue has the split and DC filing comments, with no further numeric assumption decisions.
Following the brief's instruction, unrepresented individual facts use these explicit assumptions:

- Ordinary full-year, under-65, non-disabled private-sector wage households, without dependent taxpayers,
  nonwage modifications, business expenses, special retirement plans or special deductions.
  No older-year coverage is asserted. Age/blind allowances and nonwage additions/subtractions are outside this slice.
- P3 accepts single, head and joint federal units only. The collector's CT/ME separate-status program entries,
  (`ct-base-married-filing-separately`, `me-base-married-filing-separately`), and separate-status fields in
  other programs, remain sourced but cannot be selected by a direct P3 input.
  PA's joint-to-separate state alternative is covered. Cross-return spouse elections, civil-union recomputations,
  different residency are not represented; ordinary filing follows the federal unit. MA's low-earner
  separate-filing exception is tracked in [#478](https://github.com/yuorme/tax-visualizer/issues/478).
  The $100,000/$1,000 household may legally file separately; its current MA candidate set omits that route.
  Both wages and own FICA are available. Collector #444 at the pinned commit has no sourced filing-threshold
  parameter; its separate $8,000 `ma-low-income` / `nts-single` credit value is not that parameter.
  Completion also needs spouse ownership of cash gifts and rent, separate-rent-cap transfer consent,
  dependent-exemption assignment, and separate-return medical eligibility/pro-forma facts where applicable.
  Joint federal medical relief requires joint MA filing; its joint amount must not simply be split.
- CTC or other-dependent eligibility attests dependent exemption qualification; EITC qualification alone does not.
  NJ's extra college exemption requires tuition/maintenance support and attendance-duration facts absent from P3.
  A student age/full-time flag alone does not award it; assume no extra college exemption.
- Mortgage interest is already eligible acquisition-debt interest; gifts are current-year eligible cash gifts
  to public charities, without carryovers or special donees. MA uses the collector's estimated 50% cap,
  independently of federal itemization, without the federal 0.5% floor. Noncash gifts are outside coverage.
- Medical amounts exclude reimbursements and pre-tax premiums. Federal after-tax premiums enter P5 once;
  NJ additionally admits the accepted Section 125 amount because it remains in NJ wages. No CCRC fees are assumed
  in VT. Spouse-specific medical payment ownership is unnecessary for supported joint units.
- Qualifying rent means an ordinary eligible in-state principal residence. MA ignores owner-side rent input.
  Separate-spouse rental allocation/consent cannot be represented by the accepted federal filing statuses.
- NJ's property-tax deduction versus credit is **uncovered**. Its numeric rule is a separate
  `housingCredits` program, not an `incomeTax.base` program; P3/P6a has no property-election selector or
  binding P6c reconciliation convention. This branch computes the base before that election and does not
  silently grant both routes. P6c/P8b need an explicit election interface before NJ housing coverage is complete.
  ANCHOR, owner-bill relief and credits elsewhere also remain their assigned stages' responsibility.
- Maine separate-filer spouse coordination is unavailable with P3's federal statuses. For the supported
  statuses, Schedule 2 line 7 below standard makes the itemized pair ineligible. Equality is permitted;
  this eligibility guard is separate from P8b's choice among legal candidate groups.

No whole regional wage-base rule was blocked. Limits are documented rather than inferred as complete coverage.

## Independent publications and calculations

Expectations were authored from publications and worksheet arithmetic, never captured from this engine.
The collector's retained official extracts at the pinned commit provide the dated publication contents;
publisher URLs below identify the independent authority. New hypothetical calculations are not labelled
publisher-worked cases. The published VT medical example is adapted explicitly to 2026 allowances.

| Publication | Independent use |
| --- | --- |
| [CT 2026 CT-1040ES](https://portal.ct.gov/-/media/drs/forms/2025/income/ct1040es-flat0126.pdf), Table A | Status-specific exemption step-down tables |
| [ME 2026 amounts](https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/2026-05/ind_tax_rate_sched_2026_rev.pdf), [deduction worksheet](https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/26_item_stand_%20ded_phaseout_wksht_0.pdf), [exemption worksheet](https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/26_1040es_pers_exempt_phaseout_wksht.pdf) | Allowances, medical cap exception, four-decimal ratios and reduction order |
| [ME Schedule 2](https://www.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/25_1040me_sch_2_fillable.pdf), [36 MRS 5125](https://legislature.maine.gov/statutes/36/title36sec5125.html) | Federal itemization condition, SALT removal and property restoration |
| [MA exemptions](https://www.mass.gov/info-details/massachusetts-personal-income-tax-exemptions), [FICA deduction](https://www.mass.gov/info-details/social-security-fica-and-medicare-deduction), [rent](https://www.mass.gov/info-details/deductions-on-rent-paid-in-massachusetts) | Exemptions, Schedule A medical condition and own-spouse payment limits |
| [MA charitable regulation](https://www.mass.gov/regulations/830-CMR-6232-charitable-contribution-deduction), [TIR 26-4](https://www.mass.gov/technical-information-release/tir-26-4-massachusetts-conformity-to-certain-provisions-in-public-law-no-119-21) | Collector's static-Code cash-gift interpretation and federal decoupling |
| [RI ADV 2025-22](https://tax.ri.gov/sites/g/files/xkgbur541/files/2025-11/ADV_2025_22_Inflation_Adjustments.pdf), [2026 estimated worksheet](https://tax.ri.gov/sites/g/files/xkgbur541/files/2026-01/2026%20RI-1040ES_w.pdf) | Standard/exemption amounts, phase-out increments and endpoint |
| [VT medical deduction](https://tax.vermont.gov/medical-deduction), [2026 symposium](https://tax.vermont.gov/sites/tax/files/documents/2026%20Fall%20Symposium%20-%20All%20Slides%20w%20alt%20text.pdf) | Published medical example and current standard/exemptions |
| [NJ 2026 estimated instructions](https://www.nj.gov/treasury/taxation/pdf/current/1040esi.pdf), [wage base](https://www.nj.gov/treasury/taxation/njit5.shtml), [cafeteria bulletin](https://www.nj.gov/treasury/taxation/pdf/pubs/tb/tb39r.pdf) | Gross-income conformity, medical deduction, exemptions and filing thresholds |
| [PA compensation guide](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation), [PA preparation guide](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/dfo-02.pdf), pp. 18–19 | Compensation conformity, no head status, separate-return option |
| [NH 2024 ACFR](https://www.gc.nh.gov/lba/Budget/FiscalItems/2025-04-18_Agenda_Items/SONH_FY24_ACFR_SECURED.pdf) | Official absence of wage tax, collector's estimated legal carry-forward |

CT: Table A gives single exemption $15,000 through $30,000 AGI. At $30,001 it is $14,000,
unchanged through $31,000, then $13,000 at $31,001. At $44,000 it is $1,000; at $44,001 it is zero.
Joint uses $24,000 through $48,000; head uses $19,000 through $38,000. The analogous first/last
step controls are in `ct-joint-*` and `ct-head-*`. At $60,000 gross less $10,000 qualifying premiums
and $20,000 traditional deferral, AGI is $30,000 and taxable income is $15,000; Roth changes neither.

ME: single standard $15,700 starts phasing out above $102,250 over $75,000. At $102,254,
the ratio $4 / $75,000 rounds to 0.0001; reduction rounds from $1.57 to $2, leaving $15,698.
At $139,750 the ratio is 0.5000 and deduction $7,850. At $177,246 the rounded ratio is 0.9999,
leaving $2, while at $177,250 nothing remains. At $102,625, ratio 0.0050 produces $78.50,
rounded reduction $79, leaving $15,621; rounding the remaining product instead would wrongly give $15,622.
The exemption has a separate $341,000 start and $125,000 width: at $341,007, ratio 0.0001
reduces $5,300 by $1 to $5,299; the midpoint leaves $2,650 and the endpoint zero.
Head and joint cases independently use their published widths/starts; joint exemption is $10,600.

ME itemization at $100,000 AGI: $20,000 medical less $7,500 federal floor gives $12,500.
Property $45,000 plus mortgage $10,000 would give $67,500 after removing federal SALT and restoring
property. The cap is $37,100 plus $12,500 medical, allowing $49,600; taxable income after $5,300
exemption is $45,100. With property $20,000 the uncapped $42,500 is allowed. Both income-tax and
sales-tax federal elections remove their SALT entirely. At AGI $139,750, medical $30,481.25 less
$10,481.25 floor gives $20,000; the $57,100 cap-plus-medical amount is halved to $28,550.
Medical escapes the nonmedical cap, but not the deduction phase-out.

MA: $100,000 gross less $30,000 accepted exclusions gives $70,000 state income. The worker's
employee FICA exceeds the $2,000 limit, so after $4,400 exemption taxable income is $63,600.
At wages $30,000/$20,000, own FICA payments are $2,295/$1,530; capped deductions total $3,530,
not $4,000. At $100,000/$1,000 the second worker pays $76.50, rounded to $77 on that worker's
deduction line, so combined deduction is $2,077, not a transferred $4,000 allowance.
For $100,000 AGI the estimated MA cash-gift cap is $50,000: gifts $49,999/$50,000/$50,001
allow $49,999/$50,000/$50,000 with either federal election and no federal charitable floor.
Rent $7,998/$8,000/$8,002 gives $3,999/$4,000/$4,000 before adding FICA.
Medical $20,000 at $100,000 federal AGI gives $12,500 exemption only under federal itemization.
An after-tax $10,000 premium plus $10,000 medical gives the same result. A pre-tax $10,000 premium
instead reduces AGI to $90,000, leaving only $10,000 medical minus $6,750 floor = $3,250 exemption.

RI: single standard/exemption $11,200/$5,250 remain whole through $261,000. At $261,001,
one ceiling step leaves 80%, or $8,960/$4,200. Exactly $268,450 stays at 80%; $268,451 gives 60%.
The same equality/next-dollar controls cover the 40% and 20% steps. Exactly $290,800 retains
$2,240/$1,050; only $290,801 loses both. Joint/dependent allowances are reduced together.

VT: single standard/exemption total $7,850 + $5,400 = $13,250. At $100,000 AGI,
medical $20,749/$20,750/$20,751 gives federal medical $13,249/$13,250/$13,251 and additional VT
medical $0/$0/$1. The published 2025 joint example starts with $50,000 federal deductible medical.
Adapting it to 2026 uses $15,700 standard plus $10,800 exemptions: extra medical $23,500.
Total deduction is $39,200, exemptions $10,800, taxable income $50,000 at $100,000 AGI.
One dependent raises exemptions to $16,200 and lowers extra medical to $18,100, preserving that
$50,000 taxable result. A federal standard election allows no extra VT medical deduction.

NJ: $100,000 gross less $20,000 traditional deferral gives $80,000 NJ income. The $10,000
Section 125 premium stays in wages but enters medical once; $10,000 minus 2% of $80,000 gives
$8,400 deduction. After $1,000 personal exemption taxable income is $70,600. The after-tax version
gives the same numbers. Medical $2,000/$2,001 at $100,000 allows $0/$1. Gross filing thresholds
are $10,000 single and $20,000 joint/head, inclusive; golden taxable income remains positive
at those thresholds so downstream schedules must use gross threshold eligibility separately.

PA: $100,000 gross less $10,000 Section 125 premium gives $90,000 compensation; traditional/Roth
payments and general medical/gift/mortgage amounts give no deduction. In the joint $90,000/$60,000
case, a $10,000 premium and $20,000 traditional deferral on spouse two yield state income
$90,000/$50,000, joint $140,000. Separate state returns preserve that ownership, rather than
apportioning federal wages or deductions. Wages $10,000.49/$20,000.49 round jointly to $30,001
but separately to $10,000/$20,000. Wages $10,000.51/$20,000.51 round jointly to $30,001,
but separately to $10,001/$20,001. Neither pair is reconciled to joint AGI. The one-earner case
preserves a zero second base.
NH's sourced wage tax is zero regardless of wage exclusions or marital status.

## Round 2 review corrections

Responds to the [Astra/high verdict on `9b694cd`](https://github.com/yuorme/tax-visualizer/pull/475#issuecomment-7363115871).
Coder remains Codex Sol (`gpt-6.1-sol`), effort `xhigh`. No finding is disputed.

Maine election legality: [Schedule 2, line 7](https://www.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/25_1040me_sch_2_fillable.pdf#page=2)
directs the supported filer to standard when the adjusted itemized amount is smaller. With $100,000 wages
and $20,000 federally itemized income tax only, federal SALT is removed, leaving $0 Maine itemization.
The previously accepted $94,700 taxable result is now an ineligible pair through both `calculateStateBase`
and `stateBaseCandidates`. Requested standard gives $100,000 − $15,700 − $5,300 = **$79,000**.
The new standard golden records this exact case. Another records line 7 of $15,699: itemization is rejected
and standard again gives $79,000. At line 7 exactly $15,700 itemization is legal and taxable is $79,000;
at $15,701 it is legal and taxable is $78,999. Those two new itemized goldens pin equality and the next dollar.
The targeted test covers below/equal/above, both federal itemized elections and both passes, including eager
candidate rejection and the independently requested standard route. The comparison precedes phase-out.

PA spouse rounding: the [PA-40 instructions, p. 4](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf#page=4)
round each return's money amounts to whole dollars, with half dollars rounding up. The two existing split
case inputs and IDs are preserved; their historical names describe the removed reconciliation behavior.
`pa-rounding-add-dollar-to-first` now has first-spouse AGI/taxable **$10,000/$10,000**, previously
$10,001/$10,001; second spouse remains $20,000/$20,000. `pa-rounding-remove-dollar-from-first`
now has first-spouse AGI/taxable **$10,001/$10,001**, previously $10,000/$10,000; second spouse
remains $20,001/$20,001. Both explicitly preserve joint AGI **$30,001** separately on each base.
This changes four numeric expectations in two 2026 PA cases and adds four joint-AGI assertions.
No deduction, exemption, input or unrelated expectation changes; no field combines multiple corrections.

MA filing coverage: [c. 62C, §6(a)(2)](https://malegislature.gov/Laws/GeneralLaws/Parti/Titleix/Chapter62c/Section6)
provides the low-earner exception. The collector head remains `b1733b40d325f2fa014f07a9046c434ed817e248`;
inspection of the complete `data/us/2026/northeast/MA.yaml` found no sourced exception threshold.
The same-valued no-tax-status credit datum is not reused as filing data. No fixture is invented or recopied.
[#478](https://github.com/yuorme/tax-visualizer/issues/478) tracks the omitted legal candidate, the missing
parameter and spouse-specific expense/eligibility facts listed above. The current joint calculation remains
valid, but its candidate set is not complete for eligible low-earner couples.

MA below-cap premium control: the new `ma-section125-fica-below-cap` golden has $20,000 gross wages
less $10,000 Section 125 premium = $10,000 MA income and FICA wages. Social Security $620 plus
Medicare $145 gives **$765** own FICA deduction, below the $2,000 cap. After $4,400 personal exemption,
taxable income is **$4,835**. Gross wages wrongly used for FICA would give $1,530 deduction and
$4,070 taxable; the new golden fails that mutation. The production payroll delegation was already correct.

Maine half-dollar tie: at $362,869 single AGI, exemption excess is $21,869. Divide by $125,000:
0.174952 rounds to 0.1750. The worksheet reduction is $5,300 × 1750 / 10000 = $927.50,
which rounds to $928, leaving **$4,372**, rather than the previous function's $4,373.
Deduction is zero at that income, so taxable is **$358,497**, rather than $358,496.
The new `me-exemption-half-dollar-ratio-tie` golden follows the published exemption worksheet.
Multiplying by the scaled integer ratio before dividing prevents the binary product below $927.50.

## Round 3 regression controls

Responds to the [round-2 review](https://github.com/yuorme/tax-visualizer/pull/475#issuecomment-7363872723).
Coder: Codex Sol (`gpt-6.1-sol`), effort `medium`. This round adds two targeted tests only;
all existing expectations and golden files remain unchanged. Both tests exercise direct calculation
and candidate enumeration through production and isolated regional calculators, in both passes.

Maine: single AGI $139,750, property tax $15,000 and federally itemized income/sales tax $10,000
give federal SALT $25,000. Schedule 2 removes that SALT and restores property tax, leaving $15,000
on line 7. Under the Schedule 2 authority linked above, $15,000 is below the unreduced $15,700
standard, so itemization is rejected eagerly by both APIs under either federal itemized election.
The legal standard route uses ($139,750 − $102,250) / $75,000 = 0.5000, reducing $15,700 to $7,850.
The $5,300 exemption remains whole: $139,750 − $7,850 − $5,300 = **$126,600 taxable**.
Comparing line 7 with the already-reduced $7,850 standard would wrongly admit itemization;
its halved $15,000 deduction would produce $139,750 − $7,500 − $5,300 = **$126,950**.

Massachusetts: $100,000 wages less $10,000 Section 125 premiums and $20,000 traditional 401(k)
deferral gives $70,000 AGI. Under the collector's estimated 50% cap and charitable authority above,
the $50,000 gift allows min($50,000, 50% × $70,000) = **$35,000**. Own employee FICA on $90,000
payroll wages exceeds the $2,000 deduction cap. Total deductions are $37,000, and taxable income is
$70,000 − $37,000 − $4,400 exemption = **$28,600**, under all three federal elections.
Using gross wages for the gift cap would allow $50,000, producing total deductions of $52,000
and **$13,600 taxable**. This control does not change the collector's estimated cap interpretation.

Each faulty formula was tested separately in a temporary copy of the branch with the new tests.
Replacing Maine's unreduced comparison with the phased-out standard failed only its new test:
itemization returned `complete` instead of `incomplete` (132 passed, one failed).
Replacing MA AGI with gross wages in the gift cap failed only its new test: deduction $52,000
instead of $37,000 (132 passed, one failed). Scratch formulas were restored afterward;
the worktree's `src/` was never edited. The correct formulas pass all **133 regional tests**.

## Validation and baseline impact

The final golden files contain 118 ordinary cases and four PA split cases. Numeric expected fields,
including selected return lines, total 799: CT 102 (17 cases), ME 236 (35), MA 128 (20),
RI 100 (15), VT 71 (11), NJ 82 (12), PA 68 (ten including four split cases), NH 12 (two).
Round 2 adds six ordinary cases with 39 numeric fields and four PA joint-AGI assertions. Its only
changes to existing expected values are the four PA fields explained above. All 114 other original
cases retain every input and expectation. No assertions or tolerances are removed or weakened.
All expectations are independent arithmetic above. The rule-to-case mapping and boundary groups
cover every implemented program path; unavailable household facts are itemized as coverage limits.

Round 1: exact `npm ci` pins were installed under Node 26, including again after updating to `origin/main`
at `deb2109`. The complete **`npm run check` passed**: lint, typecheck, **13,677 tests**, build,
browser inventory and smoke. All **124 regional tests** pass. Browser coverage was **40 pages,
323 states, 28 contrast scans and four full accessibility scans**, including 375/430 px, desktop,
light and dark. Chromium needed the macOS process permission described in the repository instructions;
the initial sandboxed launch was denied, then the complete check succeeded with that permission.

All eight parsed base selections were also compared directly with the pinned collector git objects.
The final ownership check contains only the 20 files inside the brief's three allowed paths.
After recording these results, lint/documentation validation and `git diff --check` were rerun.

Round 2: **`npm run check` passed**, including **13,684 tests**, lint, typecheck, build, inventory and
browser smoke (**40 pages, 323 states, 28 contrast scans and four full accessibility scans**).
All **131 regional tests** pass, including the new cases in both passes through production and
isolated calculators. An initial browser run timed out in the unchanged Canadian public-pension
sequence; an unmodified desktop retry passed all 21 pages/131 states, then the complete check passed.
No browser timeout, assertion, known-failure list or Canadian application file changed. The final note
update was followed by lint/docs and whitespace validation before committing the six owned files.

Round 3: `npm run check` passed lint, typecheck, **13,686 tests**, build and browser inventory.
The first run's Chromium launch was blocked by macOS sandbox process permissions. The permitted
rerun passed those stages again, then browser smoke timed out filling the unchanged Atlantic
property-tax input. An unmodified `npm run e2e` retry passed in 391.3 seconds: **40 pages, 323 states,
28 contrast scans and four full accessibility scans**, covering 375/430 px, desktop, light and dark.
No application code, timeout, known-failure list or existing expectation changed. All **133 regional
tests** pass. Final note edits were followed by lint/docs and whitespace validation.
