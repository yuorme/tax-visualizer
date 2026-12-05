# P6a-sa: South Atlantic state bases and deductions

Issue [#461](https://github.com/yuorme/tax-visualizer/issues/461), parent #423, **2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.
Changes stay in the South Atlantic registry, `tests/us/p6a-sa/` and this note.
DC stays with the merged pilot. No shared rules, contracts, production data or existing goldens change.

## Inputs and program inventory

The eight jurisdiction inputs select `incomeTax.base` from collector PR #445 at
`e5c15f62c23d13b2a32b29edd7386f59c5392011`. Required identity fields and evidenced local-income
inapplicability remain; unrelated sections explicitly report missing. The full federal input comes from
`d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`, matching the pilot's P5 input.
`tests/us/p6a-sa/inputs/imports.json` records paths, commits, original and selected SHA-256 hashes and source indexes.
The production `loadYear` validates these fixtures. Base program objects retain the collector's parsed contents
except the explicit review supplements in the manifest: GA's SALT cap/election correction and SC's age cutoff.
Their original collector hashes remain recorded separately from the corrected fixture hashes.
Only source records referenced by the selected files remain. Formatting is disabled inside the input directory.

| Collected program ID | Implemented behavior or coverage limit |
| --- | --- |
| `de-resident-base-v1` | Conforming wages, independent deductions, income-tax removal; childless standard/itemized combined-separate candidates |
| `fl-no-income-base-v1` | Sourced zero base, only `no-deduction`; no split or federal subtraction |
| `ga-resident-base-v1` | Federal deduction-type match, standard/itemized deductions, dependent exemption |
| `ga-retirement-earned-income-exclusion-v1` | Per-adult qualifying wage exclusion, including cap and age boundary |
| `md-resident-base-v1` | Standard/itemized elections, exemption bands, lesser-spouse subtraction, uncapped itemized phaseout |
| `md-dependent-care-subtraction-v1` | Coverage limit: qualifying care expenses and federal care eligibility absent |
| `nc-resident-base-v1` | Independent standard/itemized election, housing cap, CTC-child deduction bands |
| `sc-agi-sciad-base-v1` | SCIAD phaseout and rounding; dependent and additional under-six deductions |
| `sc-special-needs-adoption-deduction-v1` | Coverage limit: agency certification and special-needs adoption facts absent |
| `va-resident-base-v1` | Federal deduction-type match, exemptions, medical floor, uncapped property and proportional Pease worksheet |
| `va-dependent-care-deduction-v1` | Coverage limit: qualifying care expenses and provider facts absent |
| `va-foster-care-deduction-v1` | Coverage limit: permanent foster-care eligibility absent |
| `wv-resident-base-v1` | Conforming wages and personal/dependent exemptions; `no-deduction` only |
| `wv-low-income-earned-income-exclusion-v1` | Federal-AGI eligibility cliff and earned-income/AGI cap |

Four deferred programs remain explicit in exported `coverageLimits`, with their collected
`modelled-at-launch: false` flags verified in tests. Treating them as components assumes no special eligibility;
it does not claim their statutory benefit is zero. Ten of fourteen collected IDs have implemented launch behavior.

## Contract assumptions and limits

- Follow the pilot's ordinary, full-year private-sector wage scope and accepted Section 125/traditional/Roth treatment.
  Mortgage entries are already eligible acquisition-debt interest. Gifts are current-year eligible cash gifts.
  CTC/other-dependent flags attest to ordinary exemption eligibility. NC also enforces P5's filer/child SSN and
  sourced CTC age conditions; an ITIN child receiving only ODC does not qualify for the NC child deduction.
- DE childless federal-joint households get joint and combined-separate candidates under either state deduction.
  Each spouse owns accepted federal wages and the separate standard. Unknown itemized expense ownership uses
  the PIT-RES line 13 income ratio; explicit direct-filing shares attest separately owned eligible expenses.
  Rounding reconciliation of wages belongs to the first adult; deduction shares total the one combined deduction.
  With zero combined income, the default uses equal shares, an explicit convention immaterial to the zero taxable
  bases. DE dependent-claim allocations were a coverage limit until #587/#629 added them. VA's two independent
  returns are tracked in [#480](https://github.com/yuorme/tax-visualizer/issues/480), explicitly including the
  financially expressible childless standard case. Other independent spouse choices, federal married-separate
  households and dependent-taxpayer deductions remain outside scope. P8b must preserve these limits.
- DE §1106(b)(2)'s low-income age/disability subtraction is a coverage limit: its eligibility thresholds and
  amount are not collected in #445. A qualifying age-62 single worker with $2,400 wages should subtract $2,000;
  this implementation omits it. The zero taxable result from the ordinary standard deduction does not establish
  correct AGI. Collector and engine follow-up must add the sourced parameters and boundary cases.
- All state itemization needs `options.federalData`. The region reads already sourced federal medical, charity,
  SALT and section 68 parameters, including when DE/NC itemize under a federal standard election.
  NC also needs this data when a possible CTC child could receive a positive standard-election child deduction.
  Current federal cash-gift ceiling/floor rules are the common-case conformity assumption for these fixtures;
  carried 2025 state descriptions are not treated as a separately sourced 2026 federal parameter set.
- `options.itemizedIncomeOrSalesTax` supplies the fixed uncapped payment estimate, or eligible sales tax when
  the federal candidate elects sales tax. Omission assumes zero, as in the pilot. Under a federal standard
  election DE assumes income tax, since there is no separate hypothetical tax-category election in the contract.
- DE/MD use federal-category itemization. Allocate capped SALT to property first; remove only income tax
  surviving that allocation and its proportional section 68 limitation. This is an explicit common-case allocation
  convention where the contract lacks the underlying tax-payment worksheet. Sales tax remains deductible.
- GA uses its sourced $10,000 SALT cap and retains Georgia income taxes. In this full-year same-jurisdiction
  wage model, the supplied income-tax estimate is Georgia income tax; foreign/other-state payments are outside
  scope. NC caps property taxes under §164, including MAGI phase-down, before its combined housing cap.
- No disability, blindness, other business/nonwage modifications, special adoption/foster status or care costs
  are inferred. GA's age-based wage exclusion is supported through the launch adult-age range, including ages 62–64;
  disability-based eligibility is absent. SC reads `additional-dependent-age-exclusive` from the fixture data.
  Collector #445 needs that published age-six field and GA's cap/election correction; neither belongs in code.
- SC uses the state `standard` election label for mandatory SCIAD, independently of federal deduction type.
  There is no state itemized alternative. WV and FL use `no-deduction` under either federal deduction type.
- Form amounts round half up to whole dollars; SC floors the reduction to its sourced increment. VA rounds its
  worksheet ratio to the prescribed three decimal places before removing proportional income tax.
- NC/MD band comparisons and WV exclusion eligibility use rounded form AGI. WV preserves line 4 AGI before
  the line 5 exclusion; the exclusion enters taxable income once through the separate taxable starting amount.
- VA preserves statutory taxable income and reports `filingThreshold` and `belowFilingThreshold` return lines.
  P6b must zero schedule tax below this AGI threshold, even when taxable income is positive; #476 tracks it. PR #471 at
  `0810a6dd6409fc918c1262ea216f47d360acf057` did not yet consume that flag. This is an integration requirement
  for its owner, not an edit to shared files here. At $11,949 AGI, taxable income is $2,269 but tax must be zero;
  at $11,950 the ordinary schedule applies. No change to the existing shared base helpers is required.

Prior-form carry-forwards and projected amounts retain their estimates. In particular, MD's $3,400/$6,850
standards are the collector's indexed projection, and VA's 2026 Schedule A is a draft. SC's $5,040 dependent
and under-six amounts are published. This work does not extend age coverage or tax-year coverage beyond launch.

## Independent evidence and golden mapping

Expectations were written from these publications and the arithmetic below, never captured from engine output.
Cached collector extracts at the commit above preserve publications that a live endpoint cannot return.

| Independent source | Golden rule paths |
| --- | --- |
| [DE Code §§1105–1109](https://delcode.delaware.gov/title30/c011/sc02/index.html), [PIT-RES instructions](https://revenuefiles.delaware.gov/2025/PITForms_Instructions/Instructions/PIT-RES_Instructions_2025-01.pdf), filing status 4 | Wage base, standards, hypothetical itemization and combined-separate returns |
| [FL DOR resident brochure](https://floridarevenue.com/Forms_library/current/brochure/gt800025.pdf) | Sourced no-income-tax base |
| [GA 2026 enacted changes](https://gov.georgia.gov/press-releases/2026-05-11/gov-kemp-signs-legislation-lowering-taxes-and-supporting-economic-growth), [GA DOR exclusion](https://dor.georgia.gov/retirement-income-exclusion) | Standard/dependent amounts and separately capped spouse wages |
| [GA Code §48-7-27(b)(3)](https://www.legis.ga.gov/api/document/docs/default-source/joint-features-document-library/t48-ch7-8-%28v37%29-2024-pdf.pdf), [IT-511](https://dor.georgia.gov/document/document/2025-it-511-individual-income-tax-booklet/download), line 12b | GA SALT cap and retention of Georgia income tax |
| [MD resident booklet](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf), instructions 10, 13D, 14A | Exemption-band boundaries and lesser-spouse subtraction |
| [MD deduction alert](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/legal-publications/alerts/tax-alert-changes-to-standard-and-itemized-deductions-and-to-state-and-local-income-tax-rates-from-the-2025-legislative-session.pdf), examples 1–2 | Official $6,250/$2,250/$35,000 itemized results |
| [NC deductions](https://www.ncdor.gov/taxes-forms/individual-income-tax/filing-topics/north-carolina-standard-deduction-or-north-carolina-itemized-deductions), [child deduction](https://www.ncdor.gov/taxes-forms/individual-income-tax/filing-topics/north-carolina-child-deduction) | Housing cap and each child-band boundary, status multipliers |
| [SC IL26-23](https://dor.sc.gov/sites/dor/files/policies/IL26-23.pdf), pp. 8–10; collector `p4-sa-fix-sc-instructions.txt` | SCIAD starts/ends, $10 rounding and dependent age boundary |
| Collector `p4-sa-fix-va-schedule-a.txt`, `p4-sa-fix-va-a-form.txt`, `p4-sa-fix-va-resident.txt` | Draft VA worksheet, medical/protected categories, SALT and filing thresholds |
| [WV IT-140](https://tax.wv.gov/Documents/PIT/2025/it140.PersonalIncomeTaxFormsAndInstructions.2025.pdf), line 5 worksheet | Inclusive low-income limit, complete loss above it, personal/dependent exemptions |
| [IRS Pub. 505](https://www.irs.gov/publications/p505), [IRC §170](https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section170&num=0&edition=prelim), [IRC §68](https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section68&num=0&edition=prelim) | Shared charitable boundaries, MAGI SALT reduction and federal itemized limitation |

Conformity examples begin with $50,000 wages minus $10,000 qualifying premiums and $20,000 accepted traditional
deferrals: $20,000 AGI. The $4,000 Roth payment does not reduce it. The respective state standard/exemption
then determines the base, including its zero floor. FL's sourced program produces a wholly zero base.

DE: at $100,000 AGI, $20,000 medical permits $12,500, and $5,000 gifts permits $4,500 after the federal floor.
With $50,000 property, $10,000 mortgage and $20,000 tax payments, capped SALT is $40,400 and the convention
allocates it wholly to property: deduction $67,400. With $10,000 property and no mortgage the deduction is
$27,000 after removing $20,000 income tax; a sales-tax election instead retains $47,000.

GA: age 61 permits no retirement wage exclusion; ages 62/64 permit $5,000. A qualifying spouse with only
$2,000 accepted wages excludes $2,000, while an ineligible spouse excludes nothing. Two eligible spouses
with $7,000/$8,000 wages exclude $10,000 total. Accepted pre-tax deductions reduce each person's eligible wages.

MD: one adult and one dependent receive $6,400 exemptions at $100,000 single federal AGI, $3,200 at $100,001,
$1,600 at $125,001 and zero at $150,001; the higher band boundaries themselves retain the preceding amount.
HOH thresholds shift to $150,000/$175,000/$200,000. Joint subtraction is the lesser accepted spouse wage,
capped at $1,200; cases use $0/$1,199/$1,200/$1,201. Official alert example 1 subtracts $3,750 from
$10,000/$6,000 itemization to produce $6,250/$2,250. Example 2 subtracts $15,000 from $50,000 to leave
$35,000. The $400,000/$10,000 case floors itemization at zero; an 80% cap would incorrectly leave $2,000.

NC: $20,000 single AGI permits $3,000 per CTC child; $20,001 permits $2,500, continuing through the six
documented steps to zero above $70,000. Joint and HOH multiply thresholds by 2 and 1.5. Housing of
$19,999/$20,000/$20,001 allows $19,999/$20,000/$20,000. At $100,000, capped housing $20,000 plus
medical $12,500 plus charity $4,500 gives $37,000 independently of federal election. Gifts at $499/$500/$501
allow $0/$0/$1; gifts at $59,999/$60,000/$60,001 allow $59,499/$59,500/$59,500.

SC: $40,036 single AGI reduces $15,000 by $9.818..., floored to $0; $40,037 reduces it by $10.090...,
floored to $10. At midpoint $67,500 the deduction is $7,500. At $94,999 it is $10; at $95,000 it is zero.
Joint $135,000 gets $15,000 SCIAD. Dependents aged five and six give $10,080 ordinary exemptions plus
$5,040 extra, leaving $104,880 taxable income. HOH's deduction is zero at $142,500.

VA: $100,000 AGI/$20,000 medical allows $10,000, unlike the federal $12,500. Actual $50,000 property stays
uncapped. At $440,750 AGI, $54,075 medical allows $10,000; with property $20,000 and income tax $10,000,
worksheet total is $40,000. The $100,000 threshold excess gives $3,000 reduction; ratio $3,000/$30,000 = .100
makes income-tax removal $9,000. Deduction is $28,000 and taxable income $411,820 after the $930 exemption.
At $1 million, $10,000 protected medical plus $20,000 property loses only $16,000, leaving $14,000.
At $600,000 AGI, elected sales tax is capped to $40,400 − .30 × $95,000 = $11,900; the $7,777.50
reduction rounds to $7,778, leaving $4,122. Threshold and small-reduction cases verify worksheet entry and rounding.

WV: line 4 AGI remains $10,000, with $10,000 excluded on line 5; $10,001 loses the exclusion entirely.
Joint $80,000 with two dependent children subtracts four $2,000 exemptions, leaving $72,000.
DE/GA/MD high-income cases use $1 million AGI, $1,000 property and $200,000 mortgage: $201,000 itemization
less $201,000 × 2/37 gives $190,135 after rounding. MD additionally removes $60,000, leaving $130,135.
With another $1,000 income-tax payment, total itemization becomes $202,000; removing only $945.946…
remaining income tax after section 68 still permits $190,135. Fractional-wage cases verify whole-dollar
subtractions reconcile with the rounded AGI.

## Round-2 corrections and new evidence

Reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`, verdict on `d436d6e`.
The original run reproduced six failing regression tests; the corrected rules pass them through the public
calculator and candidate entry points. No reviewer finding is disputed.

Exactly five existing expected fields change, all 2026 WV AGI. Single and joint inputs at $9,999/$10,000
now retain those amounts on IT-140 line 4 rather than zero. The $9,999.40 single case retains $9,999 after
rounding. Line 5 still excludes the same amount, so all five taxable-income expectations remain zero.
All other original cases and expected fields are preserved. This corrects the return-line interpretation;
no golden is recaptured from the engine. At $10,000.49, rounded AGI is $10,000 and the exclusion applies;
at $10,000.50, rounded AGI is $10,001, exclusion is zero and taxable income is $8,001 after the exemption.

GA's official cap gives $10,000 deduction for $30,000 property taxes, hence $90,000 taxable on $100,000 AGI.
With $20,000 mortgage and $5,000 Georgia income tax, all $5,000 is retained: deduction $25,000, taxable $75,000.
These two new cases distinguish the state's cap and income-tax treatment from DE/MD's federal itemization.
The cap is a sourced carry-forward in the fixture; the collector must integrate the correction before activation.

NC §105-153.5(a)(2)(b) requires §164 eligibility first: at $600,000 MAGI, the cap is
$40,400 − .30 × ($600,000 − $505,000) = $11,900. Property tax $20,000 with no mortgage therefore permits
$11,900, below the NC housing cap, leaving $588,100 taxable. An ITIN child, an age-17 child, or a household
without a qualifying filer SSN receives no NC child deduction in the new $40,000 cases: taxable $27,250.
At $20,000.49/$20,000.50 with one eligible child, rounded NC income is $20,000/$20,001, allowing $3,000/$2,500
and leaving $4,250/$4,751. MD's corresponding $100,000.49/$100,000.50 one-child examples allow
$6,400/$3,200 total exemptions and leave $90,200/$93,401 after its $3,400 standard.

DE filing status 4 owns income by spouse and gives each the $3,250 separate standard. Thus $70,000/$30,000
wages yield $66,750/$26,750 separately alongside the original $93,500 joint base. The zero-wage spouse case
retains a zero floor; accepted $10,000 health and $5,000 traditional deductions on fractional wages leave
$60,001/$25,000 spouse AGI after reconciliation, then $56,751/$21,750 taxable. Round 3 below adds itemized
proration when ownership is unknown; dependent allocations remain limited. VA's independent returns
are tracked in #480; its childless $70,000/$30,000 standard case should yield $60,320/$20,320.

SC's exact HOH reduction at $62,970 is $22,500 × $2,970 / $82,500 = $810, leaving $21,690 SCIAD and
$41,280 taxable. Integer multiplication before division avoids the previous $800 reduction from binary
floating-point flooring. A BigInt rational oracle checks every whole-dollar HOH income from $60,000 through
$142,500 (82,501 incomes) through both public entry points, including all 45 affected incomes. The sourced
age-six cutoff is tested at ages five/six and by changing the fixture parameter, with missing data rejected.

The surviving §68 mutation is covered at $641,600 AGI/$20,000 mortgage: the income excess is $1,000,
so reduction is min($20,000, $1,000) × 2/37 = $54.054..., rounded $54; deduction $19,946 and taxable
$621,654. The second mutation is caught by explicitly rejecting a final nonzero federal subtraction for FL
through both public entry points. Neither test weakens an existing expectation.
Both formerly surviving mutations were temporarily applied and killed by these tests; the source files were
then restored byte-for-byte before the final validation.

## Round-3 itemized filing and regression coverage

Reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`, verdict on `e50b0a2`.
No existing golden case or expectation changes in this round. Add three DE filing cases with 26 numeric
expectations and two NC joint cases with eight numeric expectations, all independently calculated for 2026.

[Delaware PIT-RES instructions](https://revenuefiles.delaware.gov/2025/PITForms_Instructions/Instructions/PIT-RES_Instructions_2025-01.pdf),
page 7, Section C line 13, direct spouses unable to identify expense ownership to prorate itemized deductions
by separate income divided by total joint income. The ratio uses full precision; unlike the Arkansas example,
the source does not prescribe rounding the ratio to a whole percent. Whole-dollar deduction shares reconcile
to the single combined deduction. Direct filing also accepts whole-dollar, nonnegative ownership allocations
that total that deduction. Standard shares stay fixed per spouse. Dependent allocations were outside coverage here;
#587/#629 added them.

At accepted wages $70,000/$30,000 and eligible mortgage interest $20,000, combined itemization is $20,000:
no supported medical, charity or SALT expense is entered, and the federal limitation is inactive. The 70%/30%
shares are $14,000/$6,000; separate taxable incomes are $56,000/$24,000. Joint taxable income remains $80,000.
Both public entry points produce the prorated pair, and direct filing accepts the explicit $14,000/$6,000 pair.
An explicit known-ownership $6,000/$14,000 pair produces $64,000/$16,000. Invalid counts, fractional/negative
shares, nonfinite shares and totals inconsistent with the combined deduction return incomplete coverage.

The wage-rounding case starts from $70,000.40/$30,000.40 gross wages, $10,000 first-spouse health exclusion
and $5,000 second-spouse traditional deferral. Combined accepted wages round to $85,001; separate amounts
reconcile to $60,001/$25,000. Exact rational arithmetic gives $20,000 × $60,001 / $85,001 = $14,117.716...,
rounded $14,118; the second share is $5,882. Separate taxable incomes are $45,883/$19,118, totaling the joint
$65,001. For zero wages and $20,001 mortgage, both taxable bases are zero under any allocation; the documented
equal-share convention assigns $10,001/$10,000 after whole-dollar reconciliation.

The [IRS CTC eligibility rule](https://www.irs.gov/credits-deductions/individuals/child-tax-credit-and-credit-for-other-dependents)
accepts either spouse's valid SSN for a joint return. The
[NC child-deduction table](https://www.ncdor.gov/taxes-forms/individual-income-tax/filing-topics/north-carolina-child-deduction)
allows $3,000 per qualifying child through $40,000 joint AGI. Thus $20,000/$20,000 wages with one qualifying
child, one SSN spouse and one ITIN spouse give $40,000 − $25,500 standard − $3,000 child deduction = $11,500
taxable, in either spouse order. The existing `some` eligibility rule already handles both; the new tests
protect it against a both-spouses requirement.

Direct and enumerated DE standard/itemized results assert distinct `state-unit:<adult-id>` identifiers and
matching singleton adult IDs, including reversed worker order. Both formerly surviving review mutations
(NC `some` to `every`, and duplicate DE spouse unit IDs) are killed by the new tests. Source is restored
byte-for-byte before final validation. No finding is disputed.

## Round-4 direct allocation validation

The round-3 review found that array iteration skipped a missing first spouse share. Direct filing now
validates each adult's indexed share before accepting an explicit allocation. A two-slot sparse array with
only $20,000 in the second slot returns incomplete coverage; an explicit $0/$20,000 allocation remains valid.
For $70,000/$30,000 wages and $20,000 eligible mortgage interest, that explicit allocation leaves independently
calculated taxable incomes of $70,000/$10,000. The sparse-array regression failed before the validation fix.

The existing fixed-standard test now also rejects $3,000/$3,500: although the sum is $6,500, each spouse must
receive the sourced $3,250 separate standard described above. Temporarily removing only the per-spouse equality
guard made this test fail; the guard was restored before final validation. All 149 regional tests pass.
No existing expectation or golden fixture changes, and no tax amount is added to engine code.

## Validation

Goldens cover 116 ordinary cases and six independent filing cases across eight jurisdictions. Targeted tests
also check legal election pairs,
provisional/final passes, after-tax medical premiums, worker-order independence, dependent definitions,
missing facts, parameter-driven dispatch, fixture hashes and the complete program inventory.
`npm ci` uses the exact pins under Node 26. Required final check results are reported in the PR.

## Virginia independent resident returns (#480)

For 2026 a jointly filing federal couple can choose two Virginia Forms 760, each using status 3.
Line 1 follows the spouse who earned the wages after accepted pre-tax deductions. Lines 11 and 12 allow
each spouse an $8,750 standard deduction and a $930 personal exemption. Line 15 floors at zero on each form.
Line 9 VAGI determines the filing threshold independently of line 15. The first spouse's rounded wages and the
second spouse's remainder reconcile to joint FAGI. [Form 760][va480-form] · [Resident instructions][va480-resident]

The six [base goldens][va480-base] exercise direct filing and candidate enumeration in both passes.

| Wages or expense | Independent worksheet |
| --- | --- |
| $70,000 and $30,000 | Subtract $9,680 each for $60,320 and $20,320 taxable. Joint taxable is $100,000 − $17,500 − $1,860 = $80,640. |
| $72,000 and $35,000 | The first spouse's $2,000 Section 125 premium and the second's $5,000 traditional deferral give the same $70,000 and $30,000, even with worker records reversed. |
| $70,000 and $0 | The two bases are $60,320 and $0. On a joint return both deductions and exemptions apply, leaving $50,640. |
| $11,949 and $11,950 | Bases are $2,269 and $2,270. Only the second meets the $11,950 filing threshold. Joint taxable is $4,539, with joint VAGI $1 below $23,900. |
| $70,000 and $30,000, second spouse pays $14,000 after tax | Schedule A lines 1–4 give $14,000 − 10% × $100,000 = $4,000. The identified payer claims it. After personal exemptions, taxable incomes are $69,070 and $25,070. Joint taxable is $94,140. |

At $70,015/$29,990 with the same $14,000 premium, Schedule A line 2 is $100,005. Line 3 is
round(10% × $100,005) = $10,001. Line 4 is $14,000 − $10,001 = $3,999, all on the payer's return.
Subtracting each $930 exemption gives taxable incomes of $69,085 and $25,061. At $720 plus 5.75% of the
excess over $17,000, their schedule taxes are round($3,714.8875) = $3,715 and round($1,183.5075) = $1,184.
Joint taxable is $100,005 − $3,999 − $1,860 = $94,146. [Schedule A lines 1–4][va480-sch-form]
· [Form 760 instructions, pp. 10 and 36][va480-resident]

Both spouses follow the federal deduction type. Income tax alone gives zero on Form 760 line 10.
Separately accounted expenses follow their owner. Expenses that cannot be accounted for separately use each
spouse's share of joint FAGI. A household total alone cannot establish which treatment applies. At the same
$70,000/$30,000 incomes, $20,000 of mortgage interest gives $78,140 of joint taxable income. With wholly
untraceable payments the deduction split would be $14,000/$6,000, while a documented sole payer could claim all
$20,000. The independent route reports the missing allocation. [Schedule A instructions][va480-sch-a]

Spouses claim each dependent exemption once and in whole units. The instructions direct status 3 filers to
determine their exemptions as on separate federal returns and describe income-based allocation for exemptions
that cannot be accounted for separately. The household records joint dependent eligibility but lacks the
separate-return claim or spouses' allocation agreement. One dependent gives $2,790 of joint exemptions and
$79,710 of joint taxable income. The engine reports a separate-return claimant gap, including for an attested
newborn with one month in the home or an ITIN child claimed for the federal other-dependent credit.
[Resident instructions, p. 10][va480-resident] · [Code of Virginia §58.1-324(C)–(D)][va480-statute]

[va480-base]: ../../../../tests/us/p6a-sa/virginia-independent.json
[va480-sch-form]: https://github.com/yuorme/tax-visualizer/blob/e5c15f62c23d13b2a32b29edd7386f59c5392011/docs/verification/2026/sources/p4-sa-fix-va-a-form.txt
[va480-form]: https://www.tax.virginia.gov/sites/default/files/taxforms/early-release/2026-individual/draft-2026-760-early-release.pdf
[va480-resident]: https://github.com/yuorme/tax-visualizer/blob/e5c15f62c23d13b2a32b29edd7386f59c5392011/docs/verification/2026/sources/p4-sa-fix-va-resident.txt
[va480-sch-a]: https://github.com/yuorme/tax-visualizer/blob/e5c15f62c23d13b2a32b29edd7386f59c5392011/docs/verification/2026/sources/p4-sa-fix-va-schedule-a.txt
[va480-statute]: https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-324/
