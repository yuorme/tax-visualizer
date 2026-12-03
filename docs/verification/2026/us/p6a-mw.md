# P6a Midwest: state base and deductions

Issue [#462](https://github.com/yuorme/tax-visualizer/issues/462), parent
[#423](https://github.com/yuorme/tax-visualizer/issues/423). **2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Implements the twelve collected Midwest base programs through the existing regional registry. All edits stay
in `src/us/engine/state/base/regions/mw/`, `tests/us/p6a-mw/` and this note. Shared conformity, exemption,
medical-payment, base construction and coverage helpers are reused. No shared rule, production data, existing
golden, contract, schedule, credit or UI file changes.

## Inputs and provenance

Regional inputs come from collector PR [#452](https://github.com/yuorme/tax-visualizer/pull/452), commit
`7e6fc99f451811a43a971f822c390856815755e0`, `data/us/2026/midwest/{IL,IN,MI,OH,WI,IA,KS,MN,MO,NE,ND,SD}.yaml`.
Only each `incomeTax.base` and identity are copied; unrelated contract sections are explicitly missing.
SD's sourced zero local-income section is retained because the production schema requires it.
The full WI standard table remains numeric input, including the narrow last interval.

Federal inputs are byte-identical to the existing P6a/P5 fixture, originally
`d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97:data/us/2026/federal.yaml`.
They exercise real P5 deductions/payroll and supply IRC charitable parameters, rather than synthetic return lines.
Only referenced records from that source registry and the collector's `tests/us/p4-mw/sources.yaml` are retained.
`inputs/imports.json` records source paths, full commits, source hashes, selections and fixture hashes.
Tests verify these hashes and use production `loadYear`; input formatting is disabled to preserve bytes.
Carried, projected and draft evidence flags are unchanged. No final-2026 claim replaces a collector estimate.

## Program coverage and integration

| Jurisdiction | Collector program | Implemented base behavior |
| --- | --- | --- |
| IA | `federal-taxable-income-with-iowa-adjustments` | Federal deduction, matching election, negative pre-floor reconstruction, conforming wages |
| IL | `agi-less-personal-exemptions` | No deduction; personal/dependent exemptions; entire allowance lost above federal-AGI threshold |
| IN | `agi-less-personal-dependent-and-housing-deductions` | Personal/dependent/child/newborn exemptions, capped principal-home owner/rent subtraction |
| KS | `agi-less-deductions-and-status-exemptions` | Status standard/exemptions, newborn addition, independent itemization and medical/charitable limits |
| MI | `agi-minus-personal-and-dependent-exemptions` | No deduction; personal/dependent exemptions |
| MN | `mn-agi-deductions-and-exemptions` | Independent standard/itemized election, two-band limitation, protected medical, dependent phaseout, nonitemizer charity |
| MO | `mo-combined-return-proportional-deductions` | Standards, adjusted federal itemization, employee FICA, head exemption, required combined-return spouse bases |
| ND | `federal-taxable-income-with-modifications` | Matching federal deduction/election and zero taxable floor |
| NE | `ne-adjusted-gross-income-deductions` | State standard; federal itemizers use greater state standard/adjusted federal deduction |
| OH | `agi-less-income-tiered-exemptions-and-medical` | Income-tiered exemptions with cutoff and medical subtraction |
| SD | `verified-zero` | Shared built-in zero base; exactly one candidate with `no-deduction` |
| WI | `wi-agi-sliding-standard-deduction` | Premium subtraction before published standard-table lookup; personal/dependent exemptions |

Use `no-deduction` for IL/IN/MI/OH/SD and `standard` for WI. IA/ND match the federal standard/itemized type.
KS/MN permit state itemization under either federal election. NE/MO require federal itemization before state
itemization. Smaller itemization is rejected; NE and KS also reject a standard smaller than permitted itemization.
Ties are accepted. No formula silently changes the requested election.

NE removes the uncapped income-tax payment, even when federal SALT was capped. MO prorates that removal by the
income-tax share of uncapped SALT, retaining property taxes and elected sales taxes. Both start with the actual
P5 deduction, after SALT phase-down and federal §68. `options.itemizedIncomeOrSalesTax` supplies the payment;
omission assumes zero, as in the pilot. No payment is inferred from federal tax liability.
In the preliminary pass, removal is zero regardless of that option: P5 excludes income-tax SALT from its
preliminary deduction. Sales/property SALT remains present. The final pass consumes the supplied payment.

Positive KS/MN gifts require same-year `options.federalData` in both passes and under either federal election.
KS applies the current IRC §170 cash ceiling and floor; MN uses the same supported cash ceiling and its own
1% floor. Missing data return a coverage gap. MO itemization requires that dataset for employee Social Security,
Medicare and Additional Medicare. Source amounts/rates/ages remain in the imported data, never formulas.

MO's ordinary `federal-unit` candidate already contains two spouse bases for a federal joint return. There is no
alternative joint schedule. The direct `separate-on-one-return` option accepts only that same prescribed allocation.
Adult-ordered accepted federal wages determine whole-percent AGI shares. Each base has a unique ID, one adult,
separate state status, combined AGI/deduction/federal subtraction, and one `creditOwner`. P8b must score the pair
together and P6c must reconcile combined-return credits once. The supplied P6d federal subtraction is allocated
once, separately from the ordinary deduction; the preliminary pass requires zero.

`adjustedGrossIncome` is the state base after supported state subtractions; `returnLines.federalAdjustedGrossIncome`
preserves original federal AGI for eligibility rules. For example, MN's charitable subtraction does not change
the federal AGI used to determine its standard limitation or dependent exemption phaseout.

## Limits and common-case assumptions

These follow the brief's direction to document missing individual facts and continue. No whole program is blocked.

- P3 accepts single, head of household and federal joint returns. Federal married-separate returns are excluded;
  their collected half housing/property caps, phaseout thresholds and spouse-election matching are consequently
  coverage limits. MO's state split of a federal joint return is implemented separately.
- Ordinary full-year private-sector wage households only. Special employment, pensions, business/nonwage
  additions/subtractions, blindness/disability and dependent-taxpayer allowances are outside this stage.
- CTC/ODC flags attest dependent eligibility; EITC alone does not. IN child relationship, age and supplied student
  status are checked. Age zero establishes birth this year. Older first-time claims/adoptions are not inferred.
- IN payments qualify for a principal taxable home; rent/owner bills proxy amounts paid. No Lake County credit
  is claimed. Housing subsidy and parcel-specific eligibility facts cannot be inferred from the base contract.
- Mortgage interest is already eligible acquisition-debt interest. Gifts are current-year cash gifts to eligible
  public charities. Noncash gifts, carryovers, special organizations and business contribution bases are excluded.
- MO assumes zero Kansas City/St Louis earnings-tax payments because their payment breakdown is absent.
  It also assumes no other MO modifications. In particular, the collector did not parameterize its qualified
  health-insurance subtraction in this base program; that separate modification remains uncovered here.
- WI premiums are employee after-tax medical/dental/vision payments, without above-line federal deductions,
  premium assistance, reimbursements or tax-free distributions. Federal Schedule A alone does not disallow this
  subtraction, as the DOR FAQ distinguishes above-line deductions. The itemized-deduction credit belongs to P6c
  and must exclude premiums already subtracted here. WI separate-return community-income allocation is excluded.
- Whole-dollar lines round half up before band/eligibility tests. MO's income-rounding remainder goes to the
  first adult; its deduction/federal-subtraction remainder goes to the second, preserving the combined totals.
  Zero combined wages assign all deductions to the first adult without creating negative taxable income.
- IA low-income eligibility, alternate tax and single-filer reduction belong to P6b/P6c, rather than changing
  line-2 taxable income. OH exemption credits and WI itemized credits also belong to downstream stages.
  Ohio/Pennsylvania local income taxes and all other local-tax computation are outside this issue.

The shared rules need no arithmetic change for this implementation. The shared coverage description still says
regions await implementation; its owner can refresh that text during integration. This PR's regional coverage
export and this note state the delivered scope. Historical backfill remains an orchestrator decision at merge.

## Independent publications and calculations

Expectations were authored from these publications and hand arithmetic, with no engine capture.
The collector's retained official extracts at its pinned commit provide the full worksheet text.

| Publication | Independent use |
| --- | --- |
| [Iowa expanded instructions](https://revenue.iowa.gov/media/4435/download?inline=), [ND income tax](https://www.tax.nd.gov/income-tax) and collector's final ND-1 instructions | Federal-taxable starting point and election matching |
| [Illinois exemption allowance](https://tax.illinois.gov/questionsandanswers/answer.851.html) | 2026 exemption and inclusive AGI ceiling |
| [Indiana IT-40](https://forms.in.gov/Download.aspx?id=16915), [deductions](https://www.in.gov/dor/i-am-a/individual/deductions/) | Child/student/newborn and housing rules |
| [Kansas K-40ES](https://www.ksrevenue.gov/pdf/k-40es26.pdf), [Notice 25-07](https://www.ksrevenue.gov/taxnotices/notice25-07.pdf), [instructions](https://www.ksrevenue.gov/pdf/ip25.pdf), [KSA 79-32,120](https://www.kslegislature.gov/b2025_26/laws/079_000_0000_chapter/079_032_0000_article/079_032_0120_section/079_032_0120_k/) | Standards/exemptions and current §170 allowance before state itemization |
| [Michigan calendar-year parameters](https://www.michigan.gov/taxes/business-taxes/withholding/calendar-year-tax-information) | 2026 exemption amounts |
| [MN inflation bulletin](https://www.revenue.state.mn.us/sites/default/files/2025-12/inflation-adjusted-amounts-2026.pdf), [M1 instructions](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf), [M1SA](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1sa-26.pdf), [M1M](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1m-26.pdf) | Standards, two-band/protected reductions, dependent phaseout, 1% charity floor and nonitemizer worksheet |
| [MO-1040 instructions](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf), [2026 standards](https://dor.mo.gov/forms/Withholding%20Formula_2026.pdf) | MO-A FICA/SALT adjustments and whole-percent spouse allocation |
| [Nebraska instructions](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2025/f_Individual_Income_Tax_Booklet.pdf), lines 6–10, and collector's 2026 ES table | Uncapped income-tax removal and larger permitted deduction |
| [Ohio draft instructions](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/it1040-booklet-draft.pdf), [exemption statute](https://codes.ohio.gov/ohio-revised-code/section-5747.025) | Published John/Mary/Patrick example, tier boundaries and medical floor |
| [SD sales/use guide](https://dor.sd.gov/media/avyep2sr/2026-7_sales-use-tax-guide.pdf) | Verified absence of personal income tax |
| [WI Form 1 instructions](https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf), [premium FAQ](https://www.revenue.wi.gov/Pages/faqs/pcs-medins.aspx) | Published lookup rows and premium subtraction order/eligibility |
| Imported IRS Revenue Procedure 2025-32, §§170/68 and Publication 15 source records | Federal standards, cash allowance, SALT phase-down, §68 and FICA arithmetic |

Basic wage examples use $75,000. Federal standard $16,100 leaves IA/ND/MO $58,900. IL subtracts $2,925,
IN $1,000, MI $5,900, OH $2,150; KS subtracts $3,605 plus $9,160, MN $15,300, NE $8,850.
WI's published $75,000–$75,500 row gives $7,344 plus $700 exemption, leaving $66,956. Head and joint cases
exercise all three launch statuses. Conformity cases start at $100,000 gross, exclude $10,000 Section 125
and $20,000 traditional deferral, and leave $70,000 AGI; $4,000 Roth changes no base.

IA/ND federal standard plus $1,000 nonitemizer cash allowance gives $17,100 deduction on $1,800 gifts.
At $100,000, itemized components are $40,400 capped property SALT, $10,000 interest, $4,500 charity after
the $500 floor, and $12,500 medical: $67,400 deduction. Low wages preserve the full deduction and floor taxable
income at zero. This avoids inventing Iowa's annual deduction from payroll withholding allowances.

IL at $250,000 with one dependent allows $5,850; $250,001 allows zero. The joint boundary is $500,000.
$250,000.49 rounds down before testing; $250,000.50 rounds up and loses the exemption.
IN owner payments $2,499/$2,500/$2,501 subtract $2,499/$2,500/$2,500; rental equivalents test the $3,000 cap.
One ordinary child gives $3,500 total exemptions including the adult, a newborn $5,000, and a nonstudent
age 19 or student age 24 $2,000. Supplied student ages 19 and 23 retain $3,500; a sibling only gets basic relief.

KS head with one newborn allows $11,480 + $2,320 + $2,320 = $16,120 exemptions. At $100,000, $45,000 property
tax + $10,000 interest + ($8,000 gifts − $500 current IRC floor) + ($20,000 medical − $7,500) = $75,000.
The initial uncommitted worksheet draft used $75,500, omitting the current floor. Independent §170 verification
corrected that draft deduction and taxable result by $500 before submission; no prior baseline changes.
Separate new gift cases below/at/above $500 yield $0/$0/$2 charitable allowance. Gifts $60,000/$60,001 both
allow $59,500. A $4,000 mortgage keeps these cases above the state standard. Medical $7,499/$7,500/$7,501
allows $0/$0/$1. After-tax $10,000 premiums alone allow $2,500; Section 125 premiums are not counted again.
The medical line combines expenses and after-tax premiums before rounding: $7,500.49 + $0.49 rounds to
$7,501, giving a $1 allowance. Rounding those two input components separately would incorrectly give zero.

MN standard reduction through $337,800 is 3% of excess over $244,400; thereafter add 10% of the second-band
excess, capped at 80% of the deduction. At $337,800 the $2,802 reduction leaves $12,498. At $337,805 the
next $0.50 rounds to $1, leaving $12,497. At $450,000 the cap leaves $3,060. With $1 million mortgage interest
at exactly $1,107,750, worksheet A removes $2,802 + $76,995 = $79,797, leaving $920,203; one dollar above
switches to worksheet B, leaving $200,000. This distinguishes the worksheets at a material boundary.
At $1 million AGI, $125,000 medical protects $25,000; $50,000 mortgage loses $40,000, leaving $35,000 total.

MN's $5,300 exemption starts falling immediately above $244,500: one $2,500 step removes $106; exactly
$247,000 still removes $106, and $247,001 removes $212. At $367,000, 49 steps leave $106; one dollar above
leaves zero. Joint $366,701 removes one step from its exemption and limits its $30,600 standard to $24,908.
At $100,000, $5,000 gifts yield nonitemizer subtraction ($5,000 − $1,000 − $500) × 50% = $1,750.
The $1,501 gift boundary rounds a $0.50 subtraction to $1. Itemization with $20,000 property, $10,000 interest,
$5,000 gifts and $15,000 medical gives $10,000 + $10,000 + $4,000 + $5,000 = $29,000. Gifts at/above the
$60,000 cash ceiling allow $59,000 itemized charity or $29,250 nonitemizer subtraction, each claimed once.

OH's published John/Mary/Patrick example has $75,000 joint MAGI and three $2,150 exemptions: $6,450.
Other cases exercise both inclusive $40,000/$80,000 tier edges, the disallowance at $500,000 and rounding
before the band test. Medical tests straddle the $7,500 floor at $100,000 AGI and distinguish after-tax premiums.
The medical subtraction precedes the MAGI tier test: the official definition is Ohio AGI plus the business
deduction, which is zero here. New cases use federal AGI $40,001/$80,001/$500,000 and medical $3,001/$6,001/$37,501.
Each deducts $1 after its rounded federal-AGI medical floor and moves into the $2,400/$2,150/$1,900 exemption tier.
These cases catch an incorrect federal-AGI eligibility test without changing unrelated draft expectations.

NE with $45,000 property, $10,400 income tax and $20,000 interest at $100,000 has federal deduction $60,400;
remove full $10,400, leaving $50,000. Electing sales tax leaves $60,400. At $605,000, federal SALT is
$40,400 − 30% × $100,000 = $10,400; add $100,000 interest and remove uncapped $20,000 income tax to get
$90,400. At $1 million, $10,000 SALT plus $100,000 interest is reduced by $110,000 × 2/37: round the remaining
$104,054.054054 to $104,054. Sales election retains it. Another case selects the state standard after federal
itemization when the adjusted itemized amount is smaller.
In the preliminary income-tax pass, no income-tax payment is included or removed: the $100,000 example keeps
$60,400, and the $605,000 example keeps $110,400. These are separate expectations, rather than assertions that
the two passes always have equal deductions.

MO $80,000/$60,000 wages with the second spouse's $10,000 premium and $20,000 deferral become $80,000/$30,000.
The first share rounds 72.727…% to 73%; $32,200 standard allocates $23,506/$8,694, leaving $56,494/$21,306.
Supplied federal subtraction $3,000 allocates $2,190/$810, leaving $54,304/$20,496. With $40,000/$35,000
income the shares are 53%/47%, deductions $17,066/$15,134. Asymmetric and zero-income cases preserve totals;
$10,000.49/$20,000.49 wages reconcile to $10,001/$20,000 before allocating $10,626/$21,574 deductions.

MO itemization at $100,000 adds $6,200 Social Security and $1,450 Medicare to federal $50,000, then removes
$10,000 income tax, leaving $47,650. At $605,000, remove $20,000/$65,000 × $10,400 = $3,200 and add
$11,439 SS + $8,773 Medicare + $3,645 Additional Medicare = $23,857: $110,400 + $23,857 − $3,200 = $131,057.
At $1 million with sales election, federal deduction $104,054 plus $11,439 + $14,500 + $7,200 leaves $137,193.
Separate rounding controls use $10,008/$20,008 wages: SS rounds to $620/$1,240 separately, Medicare to $435,
so $40,000 federal itemization becomes $42,295, allocated $13,957/$28,338. At $200,022, Medicare plus Additional
Medicare is $2,900.319 + $0.198, rounding to $2,901 together; with $11,439 SS the deduction becomes $54,340.
The $605,000 preliminary income-tax case removes zero, so $110,400 + $23,857 = $134,257. Its final counterpart
removes $3,200 as worked above. This catches removal of a payment absent from the preliminary federal deduction.

WI $50,000 minus $5,000 after-tax premiums reaches the $45,000 table row: standard $10,944 and exemption
$700 leave $33,356 taxable. The federal itemized election produces the same state result. Premiums cannot
subtract more than income. $49,999/$50,000 rows use $10,404/$10,344; $49,999.50 rounds to the second row.
Single $136,000 gives $24 and $136,500 gives zero standard. Joint $159,500 gives $19; $159,690 is above-table zero.

## Golden mapping and validation

All 154 cases in `tests/us/p6a-mw/golden.json` are new 2026 expectations; existing files are untouched.
Counts by jurisdiction and asserted numeric/identity fields are in the PR. Multi-rule cases above independently
combine federal SALT/§68, MO FICA/allocation, KS/MN itemized components, or WI premium/table order.

| Changed rule path | Golden/test evidence |
| --- | --- |
| Conformity and launch filing units | Single/head/joint and worker-specific health/traditional/Roth cases across the region |
| Federal taxable and matching elections | IA/ND standard/cash/itemized/zero floor; illegal pairs rejected eagerly |
| Personal/dependent rules | IL thresholds/rounding; IN relation/student/newborn; KS newborn/head; MI family; EITC-only flags rejected |
| Housing caps and Ohio tiers | Below/at/above owner/rent and tier/floor limits; OH published worked case |
| KS itemization | Independent federal election; medical/gift floors, cash ceiling and standard tie; smaller itemization rejected |
| MN limits | First/second band, rounding, 80% cap, mandatory switch, protected medical, exemption steps, charitable floors/ceiling |
| Federal-adjusted itemization | NE/MO income versus sales election, SALT phase-down and §68; missing payroll/charity data rejected |
| MO combined return | Whole-percent allocation, exclusions on second spouse, zero wages, rounding, prescribed allocation only, candidate completeness |
| WI and SD | Published table boundaries, premium limit/order and both federal elections; sourced zero through direct/candidate APIs |
| Two passes and gaps | NE/MO preliminary income-tax removal is zero; other goldens rerun provisionally where SALT is unchanged; missing/illegal facts fail within Covered results |

Validation uses exact `npm ci` pins. Run scoped tests, typecheck and formatting, followed by the required full
`npm run check` after final edits. The PR records the completed results. No existing expected value was recaptured.
