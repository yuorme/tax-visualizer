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
The production `loadYear` validates these fixtures. Base program objects retain the collector's parsed contents.
Only source records referenced by the selected files remain. Formatting is disabled inside the input directory.

| Collected program ID | Implemented behavior or coverage limit |
| --- | --- |
| `de-resident-base-v1` | Conforming wages, independent standard/itemized election, income-tax removal; ordinary federal unit |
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
  CTC/other-dependent flags attest to ordinary exemption eligibility; NC counts only CTC children.
- DE's federal-joint/state-separate returns and VA's corresponding separate-return allocation are coverage limits.
  The contract lacks separately owned household expenses and a dependent-claim allocation. Other independent
  spouse filing choices, married-separate federal households and dependent-taxpayer deductions are also outside
  this implementation. The candidate iterable contains the ordinary federal unit only. A direct split request
  reports incomplete coverage, rather than silently reusing a joint base. P8b must preserve this limit when
  describing election optimization; it cannot claim a complete legal optimum for these joint households.
- All state itemization needs `options.federalData`. The region reads already sourced federal medical, charity,
  SALT and section 68 parameters, including when DE/NC itemize under a federal standard election.
  Current federal cash-gift ceiling/floor rules are the common-case conformity assumption for these fixtures;
  carried 2025 state descriptions are not treated as a separately sourced 2026 federal parameter set.
- `options.itemizedIncomeOrSalesTax` supplies the fixed uncapped payment estimate, or eligible sales tax when
  the federal candidate elects sales tax. Omission assumes zero, as in the pilot. Under a federal standard
  election DE assumes income tax, since there is no separate hypothetical tax-category election in the contract.
- DE/GA/MD use federal-category itemization. Allocate capped SALT to property first; remove only income tax
  surviving that allocation and its proportional section 68 limitation. This is an explicit common-case allocation
  convention where the contract lacks the underlying tax-payment worksheet. Sales tax remains deductible.
- No disability, blindness, other business/nonwage modifications, special adoption/foster status or care costs
  are inferred. GA's age-based wage exclusion is supported through the launch adult-age range, including ages 62–64;
  disability-based eligibility is absent. SC's fixed under-six condition is encoded by that collected rule's name.
- SC uses the state `standard` election label for mandatory SCIAD, independently of federal deduction type.
  There is no state itemized alternative. WV and FL use `no-deduction` under either federal deduction type.
- Form amounts round half up to whole dollars; SC floors the reduction to its sourced increment. VA rounds its
  worksheet ratio to the prescribed three decimal places before removing proportional income tax.
- VA preserves statutory taxable income and reports `filingThreshold` and `belowFilingThreshold` return lines.
  P6b must zero schedule tax below this AGI threshold, even when taxable income is positive. PR #471 at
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
| [DE Code §§1105–1109](https://delcode.delaware.gov/title30/c011/sc02/index.html) | Wage base, standards, hypothetical federal itemization and tax removal |
| [FL DOR resident brochure](https://floridarevenue.com/Forms_library/current/brochure/gt800025.pdf) | Sourced no-income-tax base |
| [GA 2026 enacted changes](https://gov.georgia.gov/press-releases/2026-05-11/gov-kemp-signs-legislation-lowering-taxes-and-supporting-economic-growth), [GA DOR exclusion](https://dor.georgia.gov/retirement-income-exclusion) | Standard/dependent amounts and separately capped spouse wages |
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

WV: federal AGI $10,000 is wholly excluded; $10,001 loses the exclusion entirely and subtracts only exemptions.
Joint $80,000 with two dependent children subtracts four $2,000 exemptions, leaving $72,000.
DE/GA/MD high-income cases use $1 million AGI, $1,000 property and $200,000 mortgage: $201,000 itemization
less $201,000 × 2/37 gives $190,135 after rounding. MD additionally removes $60,000, leaving $130,135.
With another $1,000 income-tax payment, total itemization becomes $202,000; removing only $945.946…
remaining income tax after section 68 still permits $190,135. Fractional-wage cases verify whole-dollar
subtractions reconcile with the rounded AGI. No existing expected result was changed.

## Validation

New goldens cover 100 cases across eight jurisdictions. Targeted tests also check legal election pairs,
provisional/final passes, after-tax medical premiums, worker-order independence, dependent definitions,
missing facts, parameter-driven dispatch, fixture hashes and the complete program inventory.
`npm ci` uses the exact pins under Node 26. Required final check results are reported in the PR.
