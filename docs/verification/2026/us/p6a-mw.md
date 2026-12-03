# P6a Midwest: state base and deductions

Issue [#462](https://github.com/yuorme/tax-visualizer/issues/462), parent
[#423](https://github.com/yuorme/tax-visualizer/issues/423). **2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Normal.
Assigned reviewer: Codex Astra (`gpt-6.2-astra`), effort `high`.

Implements the twelve collected Midwest base programs through the existing regional registry. Regional edits stay
in `src/us/engine/state/base/regions/mw/`, `tests/us/p6a-mw/` and this note. The orchestrator additionally authorized
one minimal P6d extraction/export and one P6d-side parity test in round 2. Shared conformity, exemption,
medical-payment, base construction and coverage helpers are reused. Production data, contracts, schedules,
credits and UI files are unchanged. The round-specific golden corrections are explained below.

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
| MO | `mo-combined-return-proportional-deductions` | Standards, qualified premiums, adjusted federal itemization/FICA/city earnings, head exemption, combined taxable-subtotal allocation |
| ND | `federal-taxable-income-with-modifications` | Matching federal deduction/election and zero taxable floor |
| NE | `ne-adjusted-gross-income-deductions` | State standard; federal itemizers use greater state standard/adjusted federal deduction |
| OH | `agi-less-income-tiered-exemptions-and-medical` | Income-tiered exemptions with cutoff and medical subtraction |
| SD | `verified-zero` | Shared built-in zero base; exactly one candidate with `no-deduction` |
| WI | `wi-agi-sliding-standard-deduction` | Premium subtraction before published standard-table lookup; personal/dependent exemptions |

Use `no-deduction` for IL/IN/MI/OH/SD and `standard` for WI. IA/ND match the federal standard/itemized type.
KS/MN permit state itemization under either federal election. NE/MO require federal itemization before state
itemization. KS/MN/MO return the elected amount even if it is smaller. KS/MN standard elections do not read
irrelevant property-tax or other itemized amounts. Nebraska requires the greater permitted deduction and rejects
a smaller standard or itemized election. No formula silently changes the requested election.

NE removes the uncapped income-tax payment, even when federal SALT was capped. MO's required worksheet rounds
the net income-tax share of uncapped SALT to a whole percent, then multiplies whole-dollar allowed SALT by that share.
Without a required worksheet, MO directly removes net income tax. This retains property taxes, elected sales
taxes and Kansas City/St Louis earnings taxes. The city payment uses P7's gross-wages times resolved city-percent
model, preserving the decimal percent through exact dollar rounding. Subtract that payment from the income-tax
numerator before SALT proration; keep total uncapped SALT in the denominator.
Both start with the actual
P5 deduction, after SALT phase-down and federal §68. `options.itemizedIncomeOrSalesTax` supplies the payment;
omission assumes zero, as in the pilot. No payment is inferred from federal tax liability.
In the preliminary pass, removal is zero regardless of that option: P5 excludes income-tax SALT from its
preliminary deduction. Sales/property SALT remains present. The final pass consumes the supplied payment.

Positive KS itemized gifts and MN gifts require same-year `options.federalData` in both passes and under either
federal election. Kansas standard does not depend on its gifts.
KS applies the current IRC §170 cash ceiling and floor; MN uses the same supported cash ceiling and its own
1% floor. Missing data return a coverage gap. MO itemization requires that dataset for employee Social Security,
Medicare and Additional Medicare. Source amounts/rates/ages remain in the imported data, never formulas.

MO's ordinary `federal-unit` candidate already contains two spouse bases for a federal joint return. There is no
alternative joint schedule. The direct `separate-on-one-return` option accepts only that same prescribed allocation.
Adult-ordered accepted federal wages, less that adult's Form 5695 premium adjustment, determine whole-percent
Missouri AGI shares. MO-1040 lines 25–27 subtract combined deductions from combined AGI and then allocate that
taxable subtotal. Reported deduction/federal-subtraction shares do not determine each spouse's taxable income.
Exact decimal rounding helpers from P6d handle whole-percent ties and dollar products. Each base has a unique ID,
one adult,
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
- MO assumes the resolved city-percent model proxies deductible Kansas City/St Louis earnings taxes paid and
  included in the supplied income-tax payment. It retains only the portion included in that payment. Qualified
  after-tax workplace premiums use P6d's Form 5695 worksheet, including the federal-itemizer offset and federal
  taxable-income cap. No other Missouri modifications or premium subsidies/reimbursements are assumed.
- OH assumes supported workplace health premiums were paid during eligibility for an employer-paid plan,
  including eligibility through the spouse. Thus after-tax premiums enter worksheet line 3 and face the medical
  floor, while other medical expenses enter line 4. The contract cannot distinguish premiums paid during periods
  without employer/Medicare eligibility, which would instead enter line 1 without that floor. Lines 3 and 4 round
  separately before line 5 adds them. No eligible long-term-care premiums are supplied.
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
| [MO-1040 instructions](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf), [calculating return](https://dor.mo.gov/forms/MO-1040%20Fillable%20Calculating_2025.pdf#page=7), [2026 MO-A draft](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2), [2026 standards](https://dor.mo.gov/forms/Withholding%20Formula_2026.pdf) | MO-A FICA/SALT adjustments, whole-percent SALT share and spouse allocation |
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
The first share rounds 72.727…% to 73%. Combined AGI less the $32,200 standard is $77,800; multiplying by
73%/27% gives $56,794/$21,006 taxable. With supplied federal subtraction $3,000, the subtotal is $74,800 and
taxable bases are $54,604/$20,196. With $40,000/$35,000 income the shares are 53%/47% and the $42,800 subtotal
gives $22,684/$20,116. Reported deductions remain $17,066/$15,134. Asymmetric and zero-income cases preserve totals;
$10,000.49/$20,000.49 wages reconcile to $10,001/$20,000 before allocating $10,626/$21,574 deductions.

MO itemization at $100,000 adds $6,200 Social Security and $1,450 Medicare to federal $50,000, then removes
$10,000 income tax, leaving $47,650. At $605,000, round $20,000/$65,000 = 30.769…% to 31%, then remove
31% × $10,400 = $3,224. Add $11,439 SS + $8,773 Medicare + $3,645 Additional Medicare = $23,857:
$110,400 + $23,857 − $3,224 = $131,033 deduction, $473,967 taxable.
At $1 million with sales election, federal deduction $104,054 plus $11,439 + $14,500 + $7,200 leaves $137,193.
Separate rounding controls use $10,008/$20,008 wages: SS rounds to $620/$1,240 separately, Medicare to $435,
so $40,000 federal itemization becomes $42,295, allocated $13,957/$28,338. At $200,022, Medicare plus Additional
Medicare is $2,900.319 + $0.198, rounding to $2,901 together; with $11,439 SS the deduction becomes $54,340.
The $605,000 preliminary income-tax case removes zero, so $110,400 + $23,857 = $134,257. Its final counterpart
removes $3,224 as worked above. This catches removal of a payment absent from the preliminary federal deduction.

WI $50,000 minus $5,000 after-tax premiums reaches the $45,000 table row: standard $10,944 and exemption
$700 leave $33,356 taxable. The federal itemized election produces the same state result. In `wi-premium-limit`,
the wage stage already limits the $5,000 premium to $1,000 of gross wages. Round 4 exercises Wisconsin's
separate income limit by deferring wages before the subtraction.
The $49,999/$50,000 rows use $10,404/$10,344; $49,999.50 rounds to the second row.
Single $136,000 gives $24 and $136,500 gives zero standard. Joint $159,500 gives $19; $159,690 is above-table zero.

## Golden mapping and validation

All 154 original cases in `tests/us/p6a-mw/golden.json` were new 2026 expectations. Round 2 corrected six
taxable-income fields across three Missouri cases and added 25 separate cases with 246 asserted fields in
`round2-golden.json`. Round 3 changes only deduction/taxable income in one original case and one round-2 case,
and adds nine separate cases with 63 asserted fields in `round3-golden.json`. All original inputs and other
expectations are preserved. Round 4 adds 11 cases with 90 fields in `round4-golden.json`. Round 5 adds three
cases with 21 fields in `round5-golden.json`. Round 6 adds five Missouri cases with 35 fields in
`round6-golden.json`. Round 7 adds five cases with 35 fields in `round7-golden.json`,
bringing the total to 212 cases and 1,659 fields. Issue #502 adds two Missouri cases with four fields in
`mo-worksheet-rounding-golden.json`, bringing the total to 214 cases and 1,663 fields.
Counts by jurisdiction are in the PR.
Multi-rule cases above independently
combine federal SALT/§68, MO FICA/allocation, KS/MN itemized components, or WI premium/table order.

| Changed rule path | Golden/test evidence |
| --- | --- |
| Conformity and launch filing units | Single/head/joint and worker-specific health/traditional/Roth cases across the region |
| Federal taxable and matching elections | IA/ND standard/cash/itemized/zero floor; illegal pairs rejected eagerly |
| Personal/dependent rules | IL thresholds/rounding; IN relation/student/newborn; KS newborn/head; MI family; EITC-only flags rejected |
| Housing caps and Ohio tiers | Below/at/above owner/rent and tier/floor limits; OH published worked case |
| KS itemization | Independent federal election; medical/gift floors, cash ceiling, tie and legally smaller elections |
| MN limits | First/second band, rounding, 80% cap, mandatory switch, protected medical, exemption steps, charitable floors/ceiling |
| Federal-adjusted itemization | NE/MO income versus sales election, SALT phase-down and §68; missing payroll/charity data rejected |
| MO SALT worksheet | Whole-percent share, whole-dollar line 6 and MAGI, cap and phase-down triggers, direct subtraction, minimum-cap exception and city-dollar tie |
| MO combined return | Taxable-subtotal allocation, exact whole-percent ties, spouse-specific premiums, zero wages, unique IDs and candidate completeness |
| WI and SD | Published table boundaries, premium limit/order and both federal elections; sourced zero through direct/candidate APIs |
| Two passes and gaps | NE/MO preliminary income-tax removal is zero; other goldens rerun provisionally where SALT is unchanged; missing/illegal facts fail within Covered results |

Round 3 passed all 343 scoped Midwest/P6d tests, typecheck, formatting and documentation checks using exact
`npm ci` pins. All five scratch mutations from the earlier review failed their targeted assertions.
The PR records the required full `npm run check` after final edits. No existing expected value was recaptured.

## Round 2: review corrections and independent controls

Review: [Astra high on 90db727](https://github.com/yuorme/tax-visualizer/pull/481#issuecomment-7365439414).
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Regional ownership is unchanged. After P6d merged, the orchestrator
authorized exporting its existing per-worker premium adjustments and adding one parity test, without new P6d logic.

Missouri allocation follows [MO-1040 lines 25–27](https://dor.mo.gov/forms/MO-1040%20Print%20Only_2025.pdf).
The collector's `filing-unit` prose on [#452](https://github.com/yuorme/tax-visualizer/pull/452) incorrectly suggests
subtracting prorated deductions from each spouse's actual AGI. The form instead subtracts total deductions from
combined AGI, floors the subtotal, then multiplies it by the whole-percent AGI shares. That collector prose needs
correction by its owner; its pinned input bytes stay intact here.

The three old-case corrections are independently determined as follows. `mo-combined` has $75,000 AGI and
$32,200 deductions: $42,800 × 53%/47% = $22,684/$20,116, replacing $22,934/$19,866. `mo-73-percent` has
$110,000 AGI less $32,200: $77,800 × 73%/27% = $56,794/$21,006, replacing $56,494/$21,306.
`mo-fed-subtraction` further subtracts the supplied $3,000 once: $74,800 × 73%/27% = $54,604/$20,196,
replacing $54,304/$20,496. Only those six existing expectations change; the last case combines the allocation
correction with an unchanged supplied federal subtraction. No data, input or tolerance changes justify a recapture.
The new $14,500/$85,500 case rounds the exact 14.5% tie to 15%, leaving 85% for the spouse. Its $67,800 subtotal
gives $10,170/$57,630. Binary ratio multiplication that rounds the share to 14% fails this new golden.

[Kansas KSA 79-32,120](https://www.kslegislature.gov/b2025_26/laws/079_000_0000_chapter/079_032_0000_article/079_032_0120_section/079_032_0120_k/),
[Minnesota §290.0132(19)](https://www.revisor.mn.gov/statutes/cite/290.0132#stat.290.0132.19), and
[Missouri §143.141](https://revisor.mo.gov/main/OneSection.aspx?section=143.141) permit the elected smaller
deduction. At $100,000 wages with no itemized expenses, KS itemization is $0, exemptions $9,160 and taxable
income $90,840; MN itemization is $0 and taxable income $100,000. MO's federal itemizer with no Schedule A
expenses adds $7,650 employee FICA, leaving $92,350 taxable. Opposite-election controls use $40,000 mortgage
interest: KS standard still gives $3,605/$87,235 deduction/taxable, MN $15,300/$84,700, and MO $16,100/$83,900.
Tests exercise direct and candidate APIs and retain MO's federal-itemizer prerequisite. KS/MN standard tests
also make owner-tax data explicitly missing. Nebraska's larger-deduction rule stays in place and has an explicit
smaller-standard negative test through both APIs.

Missouri qualified premiums follow [Form 5695](https://dor.mo.gov/forms/5695.pdf), through the existing P6d
worksheet. `missouriPremiumAdjustments` exports the existing line-17 amounts in worker order; P6d's private
`missouriAgi` sums that vector exactly as before. No policy or arithmetic changes are made in P6d. One new P6d-side
test verifies the existing goldens' $251/$251 and $32/$59 adjustments, and checks that subtracting those exact
amounts from AGI instead of using premiums preserves the original P6d results. Existing P6d goldens are unchanged.
At $75,000 federal AGI and $5,000 after-tax premiums with federal
standard, federal taxable income is $58,900; all $5,000 qualifies. Missouri AGI is $70,000, less $16,100 standard
gives $53,900 taxable. With $15,000 other medical expenses and federal itemization, Schedule A medical is
$20,000 − $5,625 = $14,375. Form 5695 line 12 rounds $14,375/$20,000 = 71.875% to 72%; the premium offset is
$3,600 and remaining adjustment $1,400. Missouri AGI is $73,600. State standard leaves $57,500; state itemization
adds $4,650 Social Security and rounded $1,088 Medicare to $14,375, giving $20,113 and $53,487 taxable.
At $20,000 wages and $10,000 premiums, federal taxable income caps the adjustment at $3,900; Missouri taxable
income is zero. These tests distinguish federal and state elections and prevent duplicate premium deductions.

Spouse-specific premium controls use $80,000/$30,000 wages. A $5,000 payment on the second spouse gives
Missouri AGIs $80,000/$25,000, combined $105,000 and 76%/24% shares. Subtotal $72,800 gives $55,328/$17,472.
Moving the payment to the first spouse gives $75,000/$30,000 and 71%/29%, producing $51,688/$21,112.
The adjustment belongs to its paying adult before the AGI share is computed.
Two further controls exercise MO-1040 line 7's negative-income note. Wages $20,000/$60,000 with the first adult's
$1,000 traditional deferral and $20,000 after-tax premiums give Missouri AGIs −$1,000/$60,000. The combined
$59,000 less $32,200 standard leaves $26,800, allocated 0%/100%. Reversing the spouses gives 100%/0%.
These cases prevent negative or above-100% allocation shares after a premium adjustment.

[MO-A Part 2, lines 9–11 and its worksheet](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf) retain
deductible city earnings taxes. The fixture's 1% effective rate on $100,000 gross wages gives a $1,000 city payment.
With $10,000 total income-tax payments, $10,000 property and $30,000 interest, federal deduction is $50,000.
Add $7,650 FICA and remove $9,000 net income tax: $48,650 deduction, $51,350 taxable. At $605,000 wages,
the city payment is $6,050. Net tax is $20,000 − $6,050 = $13,950; divide by unchanged $65,000 uncapped SALT
to obtain 21.4615…%, round to 21%, then multiply $10,400 allowed SALT to remove $2,184.
Add unchanged FICA $23,857 to federal deduction $110,400: $132,073 deduction and $472,927 taxable after
round 3's whole-percent correction below. Preliminary income-tax removal stays zero: $134,257 deduction.
A positive sales-tax payment control uses $6,000 sales, $10,000 property, $30,000 interest and $7,650 FICA:
$53,650 deduction/$46,350 taxable. Neither sales tax nor city tax is removed from a sales-election deduction.

[Ohio's worksheet, page 50](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/it1040-booklet-draft.pdf#page=50)
enters employer-plan premiums and other medical expenses on separate lines. At $500,000 AGI, $5,000.49
premiums round to $5,000 and $32,500.49 other expenses to $32,500. Their $37,500 sum equals the 7.5% floor:
no subtraction or exemption, $500,000 taxable. Increasing either entry to its half-dollar tie gives a $1 medical
subtraction, Ohio MAGI $499,999, a $1,900 exemption and $498,099 taxable. Aggregating unrounded lines would
incorrectly give the latter result even in the first case. Employer eligibility is an explicit assumption above.

[Indiana Bulletin 117](https://secure.in.gov/dor/files/reference/ib117.pdf) and the IT-40 additional-child
instructions require a foster child to reside with the taxpayer for the entire year for the additional child
exemption. An otherwise eligible ten-year-old with eleven months receives the basic dependent exemption only:
$2,000 including the adult, $73,000 taxable on $75,000 wages. Twelve months permits the additional $1,500:
$3,500 exemptions, $71,500 taxable. Twelve is the calendar conversion from one full year to months.

The five previously surviving mutations are covered by WI's distinct head column at $30,000 (standard $15,749,
one-dependent total exemptions $1,400, taxable $12,851), MO's positive sales payment, unique MO spouse IDs,
NE's smaller-standard rejection, and IN's eleven-month foster case. Re-running each scratch mutation makes its
targeted assertion fail; every source file is restored byte-for-byte afterward. This is additional verification,
not weakening or replacing the existing golden assertions.

## Round 3: SALT share rounding

Review: [Astra high on e610c35](https://github.com/yuorme/tax-visualizer/pull/481#issuecomment-7366226824).
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Only Midwest paths change in this round.

The [2026 draft MO-A, page 2](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2)
requires the Part 2 worksheet when total SALT exceeds $40,400 or the federal SALT worksheet is required.
The [IRS Schedule A instructions, line 5e](https://www.irs.gov/instructions/i1040sca#en_US_2025_publink100053408)
require that worksheet above the MAGI threshold, except when SALT is at most the minimum cap. Their 2025 rule
shape is carried into the 2026 MO-A draft, using the imported 2026 amounts: $505,000 MAGI and $10,000 minimum.
Thus phase-down can require MO's worksheet even when all paid SALT is deductible. Otherwise lines 9–11 directly
subtract net income tax; no percentage rounding applies.

I independently inspected the JavaScript embedded in the
[official calculating return, page 7](https://dor.mo.gov/forms/MO-1040%20Fillable%20Calculating_2025.pdf#page=7).
`moa_wks5` assigns `Math.round(d.value/a*100)` and `moa_wks7` uses that entered percentage. The old regional
calculation instead carried the exact ratio into the dollar product. The regression command
`fnm exec --using=26 node --import tsx --test --test-name-pattern='rounds the capped-SALT' tests/us/p6a-mw/base.test.ts`
failed before the fix with $132,025 versus $132,073. Exact decimal helpers round the share and its dollar product.

Both corrected cases have $605,000 wages, $20,000 income taxes, $45,000 property taxes and $100,000 interest.
The [IRS 2026 SALT correction](https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es)
and §164 give $40,400 − 30% × ($605,000 − $505,000) = $10,400 allowed SALT, above the $10,000 floor.
Federal itemization is $110,400; §68 does not reduce it at this income. Under
[2026 Publication 15](https://www.irs.gov/pub/irs-prior/p15--2026.pdf) and the imported Additional Medicare rule,
employee Social Security is $184,500 × 6.2% = $11,439, Medicare is $605,000 × 1.45% = $8,772.50 → $8,773,
and Additional Medicare is ($605,000 − $200,000) × 0.9% = $3,645. FICA totals $23,857, so the MO-A subtotal
before income-tax removal is $134,257. These calculations use publications and decimal arithmetic, not engine output.

With an effective rate of 1% on gross wages, $6,050 earnings tax is retained. The worksheet share is
($20,000 − $6,050)/$65,000 = 21.4615…% → 21%. Removal is $10,400 × 21% = $2,184.
Deduction is $134,257 − $2,184 = $132,073, and taxable
income is $605,000 − $132,073 = $472,927. `mo-city-tax-before-salt-proration` formerly expected $132,025/$472,975;
the corrected deduction increases $48. Without city tax, $20,000/$65,000 = 30.7692…% → 31%, removal is $3,224,
deduction is $131,033 and taxable income is $473,967. `mo-salt-phase` formerly expected $131,057/$473,943;
the corrected deduction decreases $24. Only these two cases' deduction/taxable fields change relative to e610c35.
Their inputs and all other expectations, including P6d's golden files, remain byte-identical.

Nine new separate golden cases have 63 asserted fields:

- Three $605,000 controls hold total SALT at $100,000 and vary income tax through $21,490/$21,500/$21,510.
  Shares 21.49%/21.50%/21.51% enter as 21%/22%/22%. Removals are $2,184/$2,288/$2,288, deductions
  $132,073/$131,969/$131,969 and taxable income $472,927/$473,031/$473,031. The targeted test independently
  asserts each removal through direct and candidate APIs, distinguishing percentage rounding from dollar rounding.
- At $100,000 wages, $10,040 income tax, $10,000 property and $30,000 interest, no worksheet is required.
  Direct removal gives $50,040 + $7,650 FICA − $10,040 = $47,650 deduction and $52,350 taxable. Raising property
  to $40,000 requires the worksheet even without phase-down: $10,040/$50,040 → 20%; $40,400 × 20% = $8,080
  removal. Deduction is $70,400 + $7,650 − $8,080 = $69,970; taxable income is $30,030.
- At $506,000 wages, $10,040 income tax and $10,000 property, federal cap $40,100 exceeds all $20,040 SALT.
  A required federal worksheet still invokes MO's worksheet: 50.0998…% → 50%, removal $10,020. With $30,000
  interest and FICA $11,439 + $7,337 + $2,754 = $21,530, deduction is $61,550 and taxable income $444,450.
- At the same wages with $4,040 income tax and $5,960 property, total SALT is exactly $10,000. The minimum-cap
  exception permits direct removal: $40,000 + $21,530 − $4,040 = $57,490 deduction, $448,510 taxable. Increasing
  property by $1 requires the worksheet: $4,040/$10,001 → 40%, removal $4,000. Deduction is
  $40,001 + $21,530 − $4,000 = $57,531; taxable income is $448,469.
- At $100,500 wages with a 0.7% city override, $703.50 rounds to $704. With $10,000 income tax, $10,000 property
  and $30,000 interest, direct removal is $9,296. FICA is $6,231 + $1,457 = $7,688; deduction is
  $50,000 + $7,688 − $9,296 = $48,392 and taxable income $52,108. Dividing the percent before the exact
  product previously lost $1 at this tie. Both APIs now retain $704. The existing illegal-election test also
  checks the candidate API's rejection of MO itemization under a federal standard election.

The diff audit compares parsed old and new goldens against e610c35, requires identical IDs and inputs, and
permits exactly four changed expectations in two MO cases. No existing golden was recaptured. There are no
new policy amounts, rates or thresholds in `src/`; worksheet triggers read the federal data.

## Round 4 regression cases

Codex Astra (`gpt-6.2-astra`), high effort. All 11 cases run through the direct and candidate APIs.
Each of the 12 mutations below was applied separately in a scratch copy and failed its new case.

### Missouri worksheet and wage bases

At both exact thresholds, MO-A Part 2 lines 9–12 remove the income-tax payment directly. Each filer has
$30,000 of qualifying mortgage interest. The worksheet requires SALT above $40,400 or a required federal
line 5e worksheet. The federal phase-down starts above $505,000 MAGI.
[Draft MO-A, Part 2](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2)
and [IRS 2026 SALT correction](https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es).

- At $100,000 wages, $10,050 income tax plus $30,350 property tax totals exactly $40,400. The deduction is
  $40,400 + $30,000 + $6,200 Social Security + $1,450 Medicare − $10,050 = $68,000, leaving $32,000 taxable.
  An inclusive SALT trigger removes 25% × $40,400 = $10,100 and returns $67,950.
- At $505,000 wages, Social Security is 6.2% × $184,500 = $11,439. MO-A line 6 rounds Medicare of
  $7,322.50 plus 0.9% × $305,000 to $10,068, giving $21,507 FICA. The deduction is $20,040 SALT + $30,000
  interest + $21,507 − $10,040 = $61,507, leaving $443,493 taxable. An inclusive MAGI trigger removes
  50% × $20,040 = $10,020 and returns $61,527.
- At $100,000 wages, a $20,000 traditional deferral leaves $80,000 in box 1. MO-A uses $6,200 Social Security
  and $1,450 Medicare. The fixture's 1% effective rate on gross wages supplies $1,000 to MO-A Part 2 line 10
  under the P7 model. Kansas City excludes qualifying traditional deferrals from its statutory earnings-tax base.
  With $10,000 property tax, the deduction is $50,000 + $7,650 − $9,000 = $48,650, leaving $31,350 taxable.
  Using box 1 for Social Security gives $47,410. Using it for the city payment gives $48,450.
  [Kansas City earnings tax guidance](https://www.kcmo.gov/city-hall/departments/finance/tax-home/tax-faqs)
- Each $150,000 spouse owes $9,300 Social Security. Joint Medicare is $4,350 + 0.9% × ($300,000 − $250,000)
  = $4,800. The deduction is $55,000 federal itemized + $18,600 + $4,800 − $15,000 = $63,400. MO-1040
  lines 25–27 allocate the $236,600 subtotal equally, giving each spouse $118,300 taxable. A shared cap yields
  $11,439 Social Security and a $56,239 combined deduction ($28,120 and $28,119 after allocation).
  The partial review quoted $56,240 for this mutation. Both reviews' expected tax results agree with the forms.

Payroll sources are [IRS Publication 15](https://www.irs.gov/pub/irs-prior/p15--2026.pdf) and the
[Form 8959 instructions](https://www.irs.gov/instructions/i8959).

### Medical floors after a traditional deferral

Each single filer earns $100,000, defers $20,000, and pays $10,000 in unreimbursed medical expenses.
The three worksheets start from $80,000 AGI. Each gross-wages mutation fails independently.

- Kansas Schedule A allows $10,000 − 7.5% × $80,000 = $4,000 medical. Another $4,000 in mortgage interest
  gives an $8,000 deduction and $80,000 − $8,000 − $9,160 = $62,840 taxable. Gross wages give a $6,500 deduction.
  [Kansas Schedule A instructions](https://www.ksrevenue.gov/pdf/ip25.pdf)
- Minnesota M1SA lines 1–4 allow $10,000 − 10% × $80,000 = $2,000 medical. Adding $4,000 interest gives
  a $6,000 elected deduction and $74,000 taxable. Gross wages eliminate the medical deduction.
  [Minnesota M1SA](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1sa-26.pdf)
- Ohio subtracts $10,000 − 7.5% × $80,000 = $4,000 from AGI. The $76,000 Ohio AGI qualifies for a $2,150
  exemption, leaving $73,850 taxable. Gross wages give a $2,500 subtraction and $77,500 Ohio AGI.
  [Ohio IT 1040 draft instructions](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/it1040-booklet-draft.pdf)

### Housing payments, premiums and dependent eligibility

- Indiana IT-40 Schedule 2 line 2 caps the joint owners' $3,000 property tax at $2,500. Their $40,000 and
  $35,000 wages less housing and two $1,000 exemptions leave $70,500 taxable. Halving the cap gives $71,750.
  A single $40,000 owner paying $432.50 uses the booklet's page 6 rounding example. The $433 subtraction and
  $1,000 exemption leave $38,567 taxable. Rounding down adds $1 to taxable income.
  [Indiana IT-40 booklet](https://forms.in.gov/Download.aspx?id=16915)
- Wisconsin income before Schedule SB line 6 is $10,000 wages − $8,000 deferral = $2,000, which limits
  the $5,000 after-tax premium subtraction to $2,000. The zero-income row gives a $13,960 standard deduction.
  With the $700 exemption, taxable income floors at zero. Removing the limit sends −$3,000 to the table and
  returns incomplete coverage. [Wisconsin premium FAQ](https://www.revenue.wi.gov/Pages/faqs/pcs-medins.aspx)
  and [Form 1 instructions](https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf).
- Kansas requires a qualifying dependent for the $2,320 newborn addition. With both dependent-credit flags
  false, a single filer on $75,000 gets the $3,605 standard and $9,160 personal exemption, leaving $62,235 taxable.
  Checking age alone raises the exemption to $11,480. [Notice 25-07](https://www.ksrevenue.gov/taxnotices/notice25-07.pdf)
  and [K-40ES](https://www.ksrevenue.gov/pdf/k-40es26.pdf).

## Round 5 regression cases

Each new case is a single filer with wages as the only income, zero dependents and no income adjustments or federal
tax subtraction. Round 5 preserves all 199 earlier cases and adds the following worksheet and election coverage.

- **Minnesota.** At $1,200,000 AGI, M1SA line 4 allows $150,000 − 10% × $1,200,000 = $30,000 medical.
  With $50,001 mortgage interest, line 27 totals $80,001. Worksheet B step 2 protects the $30,000.
  Step 4 rounds 80% × $50,001 = $40,000.80 to $40,001. Subtracting that reduction leaves a $40,000
  deduction and $1,160,000 taxable. The existing Worksheet A medical case exercises the protection below
  the $1,107,750 threshold. [2026 M1SA, lines 1–4 and Worksheet B](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1sa-26_0.pdf#page=9)
- **Federal starting point for Nebraska and Missouri.** Both filers earn $700,000 and elect to deduct income tax.
  Income tax of $30,000 and property tax of $20,000 total $50,000 on Schedule A line 5d. The $40,400 cap less
  30% × ($700,000 − $505,000) reaches the $10,000 minimum on line 5e. Adding $70,000 mortgage interest gives
  $80,000 before §68. The smaller of $80,000 and $700,000 − $640,600 is $59,400. The §68 reduction is
  $59,400 × 2/37 = $3,210.81 to the cent, leaving $76,789 in whole dollars. The existing sales-election cases
  also apply §68 and have no state income-tax payment to remove.
  [IRC §164(b)(7)](https://uscode.house.gov/us/usc/t26/s164/),
  [2026 single-filer brackets](https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill)
  and [IRC §68](https://uscode.house.gov/us/usc/119-118/t26/s68/).
- **Nebraska.** Form 1040N lines 7–10 subtract the full $30,000 from Schedule A line 5a. The $46,789 result
  exceeds the $8,850 single standard deduction, leaving $700,000 − $46,789 = $653,211 taxable.
  [2026 draft Form 1040N, page 1](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/drafts/f_1040n.pdf#page=1)
- **Missouri.** MO-A Part 2 adds $11,439 Social Security (6.2% × $184,500) and $14,650 Medicare
  (1.45% × $700,000 plus 0.9% × $500,000). With zero city earnings tax, worksheet lines 5–7 remove
  ($30,000 / $50,000) × $10,000 = $6,000 using the full Schedule A line 5e amount. The deduction is
  $76,789 + $26,089 − $6,000 = $96,878, leaving $603,122 taxable.
  [2026 draft MO-A, Part 2](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2)
  and [IRS payroll rates](https://www.irs.gov/taxtopics/tc751).

## Round 6 Missouri worksheet rounding

MO-A Part 2 uses Schedule A line 5e as a whole-dollar entry on worksheet line 6. Line 7 multiplies that entry by
the whole percent on line 5 and rounds the product. The same whole-dollar convention applies when comparing MAGI
with the federal worksheet threshold. The other trigger compares the whole-dollar Schedule A line 5d total with
the SALT cap. Round 7 below covers the transfer when both payments include cents.
[2026 draft MO-A, page 2](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2)
and [MO-1040 rounding instructions, page 4](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf#page=4).

Each filer is single, with wages as the only income and zero additions, subtractions, exemptions and federal
tax subtraction. Social Security is 6.2% × $184,500 = $11,439. The Medicare entry combines 1.45% of wages
with 0.9% of wages above $200,000, then rounds the sum. Taxable income is whole-dollar wages less the deduction.
[IRS Publication 15, section 7](https://www.irs.gov/publications/p15).

The first three filers pay $30,000 income tax, $20,000 property tax and $70,000 mortgage interest. Their
worksheet share is 60%. Allowed SALT is $40,400 less 30% of MAGI over $505,000. The state deduction adds
the interest, Social Security and Medicare to whole-dollar SALT and subtracts line 7.
[IRC §164(b)(7)](https://uscode.house.gov/us/usc/t26/s164/).

| Wages | Allowed SALT → line 6 | 60% of line 6 → line 7 | Medicare | Deduction | Taxable income |
| ---: | ---: | ---: | ---: | ---: | ---: |
| $550,002 | $26,899.40 → $26,899 | $16,139.40 → $16,139 | $11,125 | $103,324 | $446,678 |
| $560,002 | $23,899.40 → $23,899 | $14,339.40 → $14,339 | $11,360 | $102,359 | $457,643 |
| $550,015 | $26,895.50 → $26,896 | $16,137.60 → $16,138 | $11,125 | $103,322 | $446,693 |

At $505,000.49 and $505,000.50 wages, both filers pay $10,040 income tax, $10,000 property tax and $30,000
interest. Both have $50,040 federal itemized deductions and $21,507 FICA. The first enters $505,000 MAGI,
so direct removal of $10,040 gives a $61,507 deduction and $443,493 taxable. The second enters $505,001 MAGI.
The worksheet removes 50% of $20,040 = $10,020, giving a $61,527 deduction and $443,474 taxable.

All five cases run through the direct and candidate APIs. The prior code failed the three fractional line 6
cases and the $505,000.49 trigger case. The 202 earlier cases required no expectation changes.

## Round 7 worksheet entries

Each case uses a single filer with wages as the only income. The five cases add 35 assertions across the
direct and candidate APIs. The 207 earlier cases and their 1,624 asserted fields match `dad11104` byte for byte.

- **Missouri Social Security.** MO-A Part 2 lines 2 and 3 take each spouse's Social Security separately.
  At $100,010 wages the filer's entry is 6.2% × $100,010 = $6,200.62 → $6,201. Medicare is
  1.45% × $100,010 = $1,450.145 → $1,450. Federal itemization totals $5,000 income tax, $10,000 property tax
  and $20,000 interest. Removing the $5,000 directly gives $35,000 + $6,201 + $1,450 − $5,000 = $37,651,
  leaving $62,359 taxable. Rounding Social Security down gives $37,650.
  [2026 draft MO-A, Part 2](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2)
  and [IRS Publication 15, section 7](https://www.irs.gov/publications/p15).
- **Ohio medical subtraction.** On the page 50 worksheet, line 7 is 7.5% × $100,010 = $7,500.75 → $7,501.
  Line 8 allows $10,000 − $7,501 = $2,499. Ohio AGI is $97,511, so the page 20 exemption of $1,900
  leaves $95,611 taxable. Rounding line 7 down increases the subtraction to $2,500.
  [2026 draft Ohio IT 1040 instructions](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/it1040-booklet-draft.pdf#page=50).
- **Kansas and Minnesota medical deductions.** Both filers have $100,004 AGI, $20,000 medical expenses,
  $10,000 interest and $5,000 property tax. Kansas Schedule A line 3 is 7.5% × $100,004 = $7,500.30 → $7,500.
  The $12,500 eligible medical expense brings the deduction to $27,500. The $9,160 single exemption leaves
  $63,344 taxable. Minnesota M1SA line 3 is 10% × $100,004 = $10,000.40 → $10,000. The $10,000 eligible
  medical expense brings the deduction to $25,000, leaving $75,004 taxable. Rounding the shared floor upward
  reduces each deduction by $1.
  [Kansas Schedule A](https://www.ksrevenue.gov/pdf/scha25.pdf),
  [Kansas exemption notice](https://www.ksrevenue.gov/taxnotices/notice24-08.pdf#page=2)
  and [2026 Minnesota M1SA](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1sa-26_0.pdf#page=1).
- **Missouri income-tax worksheet.** At $500,000 wages, worksheet line 1 transfers Schedule A line 5d as
  $30,250.40 + $19,750.40 = $50,000.80 → $50,001. Line 2 transfers $30,250 and city earnings tax is zero.
  The share on line 5 is 100 × 30,250 / 50,001 = 60.4988% → 60%. Line 7 removes 60% × $40,400 = $24,240.
  Federal itemization is $70,000 interest + $40,400 SALT = $110,400. Social Security is 6.2% × $184,500 =
  $11,439. Medicare is 1.45% × $500,000 + 0.9% × $300,000 = $9,950. The Missouri deduction is
  $110,400 + $11,439 + $9,950 − $24,240 = $107,549, leaving $392,451 taxable. Rounding each payment first
  makes line 1 $50,000, raises the share to 61% at the exact 60.5% tie and lowers the deduction to $107,145.
  [2026 draft MO-A worksheet](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2),
  [IRS whole-dollar rounding](https://www.irs.gov/instructions/i1040gi#en_US_2025_publink1000201066)
  and [IRS 2026 SALT correction](https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es).

## Issue #502 Missouri worksheet lines 1 and 2

Both single filers have $500,000 in wages, $70,000 in deductible mortgage interest, $19,750.40 in property tax
and no city earnings tax. Their total taxes exceed the $40,400 SALT cap, so both complete the MO-A worksheet.
Line 1 takes the total taxes from Schedule A line 5d. Line 2 takes income tax from Schedule A line 5a. Each
transfer rounds to a whole dollar.
[2026 draft MO-A, Part 2 worksheet](https://dor.mo.gov/software-vendors/early-release-forms/documents/EarlyReleaseMO-A.pdf#page=2)
and [MO-1040 rounding instructions, page 4](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf#page=4).

- **Line 1.** With $30,250.00 income tax, total taxes are $50,000.40. Line 1 rounds down to $50,000 and
  line 2 is already $30,250. Carrying the extra 40 cents into the denominator would give 60.499516…%.
- **Line 2.** With $30,249.60 income tax, total taxes are exactly $50,000. Line 2 rounds up to $30,250.
  Carrying the cents into the numerator would give 60.4992%.

In both cases the line 5 share is $30,250 / $50,000 = 60.5%, rounded to 61%. Wages are below the $505,000
phase-down threshold, so line 6 takes the full $40,400 cap. Line 7 removes 61% × $40,400 = $24,644.
[Missouri calculating return, page 7](https://dor.mo.gov/forms/MO-1040%20Fillable%20Calculating_2025.pdf#page=7)
and [IRS 2026 SALT correction](https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es).

Federal itemized deductions total $70,000 + $40,400 = $110,400. Employee Social Security is
6.2% × $184,500 = $11,439. Medicare is 1.45% × $500,000 + 0.9% × $300,000 = $9,950. The Missouri
deduction is $110,400 + $11,439 + $9,950 − $24,644 = $107,145. Wages are the only income and there are
no other adjustments, so taxable income is $500,000 − $107,145 = $392,855.
[2026 IRS Publication 15, section 9](https://www.irs.gov/pub/irs-prior/p15--2026.pdf#page=29).

Removing either rounding operation in isolation failed only its corresponding new case. Each mutant used
60%, removed $24,240 and returned a $107,549 deduction. Both cases passed on the production implementation.
