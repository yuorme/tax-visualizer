# P8a: US household defaults, 2026

Issue #428. Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`; Normal class.
Scope follows `docs/us-scoping.md` M2 P8a and its shared rules. The issue had no comments at dispatch.
This is a 2026-only launch exception to the normal two-year feature rule, as recorded in that plan.

## Inputs and interfaces

The only imported inputs are the federal file, source index and CA/TX/NY jurisdiction files from
`us/p4-pilot` at `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`. The manifest in
`tests/us/p8a/inputs/imports.json` records original paths and SHA-256 hashes of uncompressed bytes.
All five YAML files are stored with deterministic gzip compression. Tests expand them in a temporary directory,
check every original hash, then call the unchanged production `loadYear`. This preserves the pinned data through
formatting and keeps the large California local-area packet below the formatter's per-file limit.
There are no production `data/us/` additions and no contract changes.

**Source-registry dependency:** P8a requires the P4 launch-assumption source `p4-fed-model-defaults` in the
consumer's source lookup. Both the default qualifying-rent months and renter owner-tax zero cite it, including
when unrelated numeric defaults are missing. The pinned P4 source index supplies this record, whose publication
is `docs/us-scoping.md`. Schema validation alone does not enforce this P8a dependency: the valid P3 fixture has
only `fixture` and cannot resolve these citations on its own. An integrator using other schema-valid data must
also provide the P4 record in its source lookup; neither resolver registers sources or rewrites that lookup.

`createHouseholdDefaultsResolver(calculateWageBases)` implements `HouseholdDefaultsResolver` by injecting P5's
`WageBaseCalculator`. It calls P5 once and preserves its `Covered<WorkerWageBases[]>`, including premium amounts,
treatment, retirement entries, provenance and gaps. P5 owns premium caps, Section 125 and 401(k) wage arithmetic.
Hand-specified worker outputs isolate this boundary in these tests; they do not validate the concurrent P5 code.
The payer metadata follows higher gross pay, with the first adult winning a tie, or the explicitly named payer.
Without any gross wages it returns no default payer. The national premium tier is single for one person, family
for two or more; P5 supplies the payment once. Named payer/amount/treatment entries survive home changes.

The resolver uses home data once for spending, owner value, monthly rent and miles per adult, plus national
efficiency and deduction defaults. `resolveJurisdictionInputs` varies rates and the home-only bill.
`calculateDefaultTaxes` returns six signed-ledger-compatible lines: sales, county income, city income, property,
federal gasoline and state gasoline. P8b must include them once per comparison result.
Premiums are health costs, not another tax line. Schedule A eligible sales tax is a separate P5/P8b input.

## Independent sources and calculations

Expectations in the new `tests/us/p8a/golden.json` were written from the following inputs and hand calculations.
A separate Python Decimal calculator checked the arithmetic without importing or invoking this engine.
No snapshot capture ran and no existing golden files or expectations changed.

- [IRS 2025 Schedule A instructions](https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf): optional state cells,
  source-edition heading rates, IRS family size and table income. The pinned collector extracts preserve these
  rows. The current [IRS instructions](https://www.irs.gov/instructions/i1040sca) also confirm AGI plus specified
  nontaxable income and dependents plus the filer/joint spouse as family size.
- [ACS 2025 one-year housing tables](https://www2.census.gov/programs-surveys/acs/summary_file/2025/table-based-SF/data/1YRData/):
  B25077 median owner value, B25064 gross rent and B25090/B25082 aggregate owner taxes/value. The pinned
  evidence records common vintage and owner universe. These survey proxies are estimates, not actual bills.
- FHWA 2024 [VM-2](https://www.fhwa.dot.gov/policyinformation/statistics/2024/vm2.cfm),
  [VM-4](https://www.fhwa.dot.gov/policyinformation/statistics/2024/vm4.cfm) and
  [DL-201](https://www.fhwa.dot.gov/policyinformation/statistics/2024/dl201.cfm): light-duty miles per licensed driver.
- [NIST Handbook 44 Appendix C](https://www.nist.gov/system/files/documents/2023/01/30/appc-23-HB44.pdf):
  1.609344 km per international mile and 3.785411784 litres per US liquid gallon.
- [EIA federal fuel tax](https://www.eia.gov/tools/faqs/faq.php?id=10&t=10),
  [Texas gasoline tax](https://comptroller.texas.gov/taxes/fuels/gasoline.php) and
  [California dated fuel rates](https://www.cdtfa.ca.gov/taxes-and-fees/sales-tax-rates-for-fuels.htm):
  federal $0.184/gallon; Texas $0.20; California excise $0.612 before July and $0.634 thereafter.
  The pinned California evidence adds UST and spill fees and excludes sales tax/prepayments.
- [KFF national worker premiums](https://files.kff.org/attachment/Employer-Health-Benefits-Survey-2026-Annual-Survey-Summary-of-Findings.pdf)
  and [Tax Foundation sales rates](https://taxfoundation.org/data/all/state/sales-tax-rates/): the pinned pilot
  supplies the $1,672/$7,471 employee premium proxies and combined CA 8.99%, TX 8.20%, NY 8.54% estimates.
- New York's pinned [resident instructions](https://www.tax.ny.gov/forms/current-forms/it/it201i.htm),
  [2026 estimated-tax instructions](https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf) and Census resident weights
  supply county zero and city 1.267477119518213 effective percent of gross. This module applies that collected
  estimate; it does not recalculate the NYC/Yonkers statutory liability or population allocation.

For the CA single $100,000 gross household, P5's fixture returns $98,328 income wages and a $1,672 premium.
The $90,000–$99,999 one-person IRS cell is $915 at 7.25%: spending is 915 / .0725 = 12,620.689655172414.
Multiplying by .0899 gives $1,134.60 shopper tax. The same table's $412 cell applies below $20,000, and its
$564 cell starts at $20,000. The open $300,000-plus, over-five-person cell is $2,423, implying
$33,420.689655172414 spending for both six and seven people. These checks reject substituting the combined rate,
using gross/FICA instead of income wages, an incorrect inclusive bound, or clipping the largest family size.

For NY joint wages $40,000/$60,000 with two dependents, the worker fixtures return $40,000/$52,529 income wages
and one $7,471 family payment. The four-person $703 cell / .04 = $17,575 shared spending, and .0854 gives
$1,500.905 sales tax. Local city tax is $100,000 × 1.267477119518213 / 100 = $1,267.477119518213, using gross
before premiums. County is zero. TX single uses the $885 cell / .0625 = $14,160; × .082 = $1,161.12.

Owner estimates multiply the shared home value by each state's collected aggregate ratio. CA's own default is
770,700 × (54,829,879,700 / 7,787,652,183,800) = $5,426.2038529011995. NY uses
470,900 × (33,388,878,200 / 2,737,130,199,700) = $5,744.272868752565. TX uses
318,100 × (36,455,740,200 / 2,927,719,252,700) = $3,960.9573038553527.
Renter direct owner tax is zero. Actual rent $1,000 for six qualifying months yields a $6,000 credit base;
default annual rents are CA $25,920, NY $20,448, TX $18,180. Rent itself is never added to tax.

Home driving defaults are CA 282,029,548,900 / 27,815,343, TX 270,378,272,500 / 19,543,658 and
NY 109,758,881,200 / 12,439,380 miles per adult; the NY joint household uses two drivers.
For a common entered 10,000 miles at 9 L/100 km, gallons = 10,000 × 1.609344 × 9 / 100 / 3.785411784
= 382.6293366872448. Federal tax is $70.40379795045304, Texas $76.52586733744896. CA's annual rate is
(181 × (.612 + .020 + .096/42) + 184 × (.634 + .020 + .099/42)) / 365, giving $246.95361636739488.
NY's (.08 + .158 + .0005 + .1375/42) gives $92.50975236644351. This rejects equal half-year weighting,
imperial gallons and double-counted general fuel sales tax.

The entered comparison fixes spending at $12,000 and home value at $500,000. Home CA alone has 7.5% sales,
1% county, 2% city and a $1,000 actual bill, so those amounts are $900/$1,000/$2,000/$1,000.
NY keeps its defaults: $1,024.80 sales and $6,099.249170474161 property. TX keeps $984 and
$6,225.9624392570775. Clearing one component restores its own default without clearing another entry.
The accepted upper override boundary, 100%, gives $12,000 shopper tax and $100,000 per local component.
Zero entries give zero and retain User-entered provenance; omitted entries restore defaults.

## Rule coverage and limits

New golden groups cover three default households (one per pilot jurisdiction), the entered comparison's three
bars, six IRS income/family boundaries, renter and explicit-zero bases, two fallback-method contract cases,
the maximum-percent override boundary and the no-wages payer case. These original groups contain 18 cases and
83 numeric expectations, all for 2026; round two adds the cases below without changing those expectations.
The targeted suite additionally maps home transitions,
component clearing, missing home/worker/rate/cell/conversion data, dated fuel gaps and DC inapplicability.

The model assumes full-year residence/work, adults under 65, and only ordinary covered wages. IRS table income
uses P5's accepted gross wages less its accepted Section 125 and traditional 401(k) reductions. Each component
is rounded to integer cents before addition/subtraction; the reported floating wage subtotal stays unchanged.
There is no other AGI adjustment or specified nontaxable income in this launch household. Cutoffs are compared
in cents, without an epsilon or interpolation; a printed inclusive whole-dollar upper bound includes all cents
up to the next dollar. Money inputs are in cents as a coverage assumption. Schema-valid sub-cent components
are rounded individually to the nearest cent, with an exact half cent rounded upward; they are not preserved
as fractional cents or rounded only after netting. Alaska instead sums individually rounded saved gross wages,
independently of P5 availability. Family size counts all listed dependents plus the adults. Missing cells stay
missing; an entered spending amount can supply the missing base.

Rent defaults to all 12 calendar months under full-year residence and uses the ACS gross-rent proxy unless
actual qualifying rent is entered. Subsidy status remains unknown unless supplied. This module does not evaluate
housing-credit eligibility or program-specific rent schedules: P6c owns that step. An entered owner bill is
assumed to include relief unless its explicit flag says false; P6c receives that flag to avoid a second award.
Changing home uses the merged contract's `changeHome`, permanently discarding home-only rates and bill even
when returning home. Household entries survive and omitted defaults are resolved again from the new home.

Required missing inputs remain missing TaxLines for P8b to suppress full-total ranking. A proven zero quantity
or zero sales rate determines a zero product without inventing a missing nonzero input; DC county/city remain
inapplicable even with zero wages. Nonzero fuel with a missing period stays missing for that component, while
the other federal/state line survives. Explicit zero mileage or consumption requires no conversion/rate data.

Fallback BLS/weighted-IRS and DC tests are synthetic contract-shape probes, not collected AK/NH/DC tax evidence.
They do not establish publication coverage outside CA/TX/NY. The pinned estimates retain earlier IRS, ACS,
FHWA and Canadian fleet-proxy vintages; no refreshed or independently projected 2026 data is invented here.
P8b integration, P5 wage correctness, P6 income/credits, P7 payroll and UI/scenario editor wiring remain separate.
`docs/SCOPE.md` is unchanged because this module does not publish a new household tax result or extend that scope.

## Review fix round two

Addresses every finding in the [Codex gpt-6.2-astra/high verdict on 437b855](https://github.com/yuorme/tax-visualizer/pull/455#issuecomment-7357390239).
Coder remains Codex Sol (`gpt-6.1-sol`), effort `xhigh`. No finding is disputed or deferred.

**Alaska spending bands.** The collector's `scripts/us/derive/alaska-spending.ts` selects
`incomeBeforeTaxes` and floors it into inclusive whole-dollar bands. The
[BLS CE glossary](https://www.bls.gov/cex/csxgloss.htm) defines household income before taxes and wages before
deductions. Under the wage-only launch this is the sum of entered gross wages, not P5 income wages after
Section 125/retirement reductions. Alaska now resolves from gross even when the P5 result is incomplete;
IRS-state-cell and population-weighted-IRS methods still require P5's income wages.

The new synthetic two-band grid has $6,000 spending below $20,000 and $12,000 at or above it. Two adults
earning $10,000 and $9,999.99 total $19,999.99, so the whole-dollar row is $19,999 and spending is $6,000.
At $10,000 each the sum reaches $20,000; their $500-each entered pre-tax premiums leave P5 income wages
of $9,500 each, but BLS selects $12,000. One cent more gross remains in that band. The same gross household
with P5 unavailable still selects $12,000 and retains the worker coverage gap. A weighted-IRS grid instead
selects the lower $6,000 row from $19,000 income wages and stays missing if P5 is incomplete. These are
contract boundary probes, not newly collected Alaska or New Hampshire spending estimates.

**Fuel applicability by period.** Applicable rate-times-duration products are divided by all days in the
validated year, including exempt periods. Inapplicable periods contribute no tax without making another
period inapplicable. Any missing period keeps the component missing, even after an inapplicable period.
A wholly inapplicable year remains inapplicable with no amount; a proven zero distance/consumption retains
the existing zero behavior. Federal and state components remain separate.

Independent Decimal arithmetic uses the unchanged NIST conversion and pinned CA rates above. At 10,000 miles
and 9 L/100 km, 382.6293366872448 gallons × (.612 + .020 + .096/42) × 181/365
= $120.35077891794028 when July–December is inapplicable. With January–June inapplicable instead,
382.6293366872448 × (.634 + .020 + .099/42) × 184/365 = $126.6028374494546.
The two contributions sum to the unchanged full-year $246.95361636739488 golden. New goldens test both
orders; targeted tests cover missing/available and missing/inapplicable in both orders and all-inapplicable.
This also rejects renormalizing over applicable days alone.

**Rent months and renter zero.** Twelve calendar months derive from the validated
`residenceAndWork=full-year-same-jurisdiction` assumption; $1,000 entered monthly rent × 12 is a known
$12,000 annual rent base even if the mortgage-interest default is missing or inapplicable. The renter's
direct owner-tax base is always zero from `tenure=renter`, with Default origin and derived/estimated evidence,
across available, missing and inapplicable owner rates. Neither result reads those unrelated numeric data.
Both cite the already registered `p4-fed-model-defaults` source, whose publication is the approved launch
plan, and name the actual scenario assumption in their derivation. No source-index or contract change is needed.

**Surviving mutations and unread zeros.** A new independent entry fixture distinguishes $1,123 mortgage
interest, $2,345 charitable gifts and $4,567 eligible medical expenses. Each is returned unchanged in USD/year
with User-entered provenance; no tax-deduction arithmetic is asserted here. Every `bar` assertion now compares
all six ledger identities along with amounts: federal gasoline belongs to `US`, state gasoline to the bar.
Invalid edited spending must raise a Zod issue at `household.annualTaxableSpending` before a nonthrowing P5
spy runs; a valid control calls the same spy once. The zero-input test now compares every field in
`zeroHome`, including the six formerly unread quantity expectations.

The strengthened suite killed all three previously surviving mutations in isolated temporary copies:
cross-wiring gifts to medical, assigning federal fuel tax to the state and bypassing resolver validation.
The first regression run against the uncorrected engine had 11 failures out of 38 tests, matching the reported
symptoms; the completed suite has 42 passing tests. No debug instrumentation or mutated source remains.

`round2` adds nine golden cases with 12 numeric expected outputs: AK three boundary cases, NH one weighted-IRS
case, and CA two mixed-period fuel cases, full-year rent, renter zero and distinct deductions. Together with
the original groups this is 27 cases and 95 numeric expected fields (CA 14, NY 4, TX 3, AK 4, NH 2 cases).
An independent structural comparison against `437b855` confirms every original golden value is unchanged.
No existing expectation required a change.
The corrected outcomes were absent from the old goldens, so separate new cases express the corrections.
Pinned input bytes, other years, Canadian baselines, production data and files outside ownership are unchanged.

## Review fix round three

Addresses every finding in the [Codex gpt-6.2-astra/high verdict on 4b3ce8d](https://github.com/yuorme/tax-visualizer/pull/455#issuecomment-7358084843).
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. No finding is disputed or deferred.
The diagnosis was already isolated by the review; the regression command below reproduced both reported
symptoms before the fix, so broader hypothesis generation and instrumentation were unnecessary.

**IRS cutoff after subtraction.** The independently checked
[2025 IRS Schedule A instructions, page 13](https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf#page=13)
show California's one-person $564 cell for income at least $20,000 but below $30,000, and $637 for income at
least $30,000 but below $40,000, with a 7.25% heading rate. These match the extract pinned at `d91273f`.
Subtracting an entered $2,768.02 Section 125 premium from gross wages of $32,768.01, $32,768.02 and $32,768.03
gives exact decimal table incomes of $29,999.99, $30,000.00 and $30,000.01. The tests perform the subtraction
before passing P5-seam worker outputs to the resolver, rather than substituting a clean integer wage base.
The middle case arrives as `29999.999999999996` in binary arithmetic and previously selected the lower row.
Normalizing the household total to cents before whole-dollar flooring restores the correct row while preserving
both neighboring cent cases. P5 wage quantities themselves are unchanged.

Independent Python Decimal arithmetic, without importing the engine, gives $564 / .0725
= $7,779.31034482758620689655 spending and, at the pinned .0899 combined rate, exactly $699.36 sales tax.
For the latter two incomes, $637 / .0725 = $8,786.20689655172413793103 spending and exactly $789.88 sales tax.
Thus the reviewer's middle case increases shopper tax by $90.52. These are three new goldens, each asserting
the independently subtracted income, spending and shopper tax; no previous expectation changes.

**Full-year fuel exemption and evidence.** A validated full-year state schedule with every period marked
inapplicable determines state inapplicability without knowing gallons. Unknown mileage still leaves the
federal taxable schedule missing: no federal amount can be determined. The new status golden records this
independent implication of the applicability contract. The exemption decision now precedes requiring gallons;
the explicit-zero branch remains first. Tests retain an inapplicable state line without an amount for positive
and unknown mileage, and calculated zero on both fuel lines for explicitly entered zero miles.

Mixed-year tests now register distinct `synthetic-taxable-period` and `synthetic-exempt-period` evidence and
require both on the line, in either exemption order. An exemption's evidence establishes why those days
contribute no tax and remain in the full-year denominator; the taxable-period evidence supports the rate for
the remaining days. The independent amounts remain $120.35077891794028 and $126.6028374494546 from round two.
Wholly exempt schedules register a distinct source per period and require each on the inapplicable line, even
with unknown mileage. These synthetic citations test evidence retention, not newly collected exemptions.

**Assumption citation.** The source-registry requirement is explicitly documented under Inputs and interfaces.
The independent expectation is that both calendar-month and renter-tenure derivations cite the approved launch
plan and that the required P4 lookup resolves that ID. A targeted test checks both returned citations against
the pinned registry. Arbitrary schema-valid data, including the P3 fixture alone, does not satisfy that lookup
requirement; this round uses the review's permitted documentation remedy without changing contracts.

The regression command `fnm exec --using=26 node --import tsx --test tests/us/p8a/defaults.test.ts` initially
reported 46 passes and two failures: $7,779.310344827587 spending instead of $8,786.206896551725 at $30,000,
and state `missing` instead of `inapplicable` with unknown mileage. After the fixes all 48 targeted tests pass.
The original 27 goldens remain unchanged; `round3` adds four CA cases and nine numeric expected outputs,
bringing totals to 31 cases and 104 numeric expectations (CA 18, NY 4, TX 3, AK 4, NH 2).
Distinct evidence assertions also reject dropping exempt-period citations in an isolated mutation check.

## Review fix round four

Addresses the should-fix finding in the [round-three review](https://github.com/yuorme/tax-visualizer/pull/455#issuecomment-7358723427).
Coder: Codex Sol (`gpt-6.1-sol`), effort `medium`.

Cent rounding moved the $30,000 cutoff half a cent early. Selection now adds
`Number.EPSILON * max(1, abs(tableIncome))` before whole-dollar flooring. Near $30,000 that tolerance is about
$0.00000000000666, enough to correct the existing `29999.999999999996` subtraction result while preserving
the reviewer's $29,999.996 wage, which is $0.004 below the boundary. The three prior cutoff goldens are unchanged.

The added CA single-filer golden has $29,999.996 gross wages and zero premium deductions. Its income stays in
the IRS $20,000–$29,999 band described above, so the independent calculation is $564 / .0725
= $7,779.31034482758620689655 taxable spending; multiplying by .0899 gives exactly $699.36 sales tax.
This adds one CA case and three numeric expectations: 32 total cases and 107 numeric expectations
(CA 19, NY 4, TX 3, AK 4, NH 2). No existing golden input or expected value changes.

Before the resolver change, the new regression failed with $8,786.206896551725 spending while the other
48 targeted tests passed. Full validation runs after the final edits; the round-four PR comment records the result.

## Review fix round five

Addresses the [round-four review at 7567567](https://github.com/yuorme/tax-visualizer/pull/455#issuecomment-7359509468)
and the orchestrator's decision to replace float tolerances. Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
This rule supersedes the aggregate cent rounding and epsilon described in the historical sections above.

**Exact component arithmetic.** Define `Q(x) = round-half-up(100 × decimal(x))` in cents for each accepted
nonnegative money component. Table income is the sum over workers of
`Q(grossAnnualWages) - Q(section125Reduction) - Q(traditional401kReduction)`. Components come from P5's
returned payroll results, after its caps and treatment decisions; requested contributions and the already-netted
floating `federalIncomeWages` do not determine the band. Decimal digits are converted to `bigint` cents before
arithmetic, so neither multiplication by 100 in binary floating point nor an epsilon determines rounding.
Money inputs are in cents as a coverage assumption; sub-cent inputs are rounded per component as stated above.
P5's returned workers, subtotal, accepted payments and deductions are passed through unchanged.

The row's lower cutoff is converted to cents; its printed inclusive whole-dollar upper bound becomes the
exclusive cutoff one dollar later. The resolver compares these integers directly. IRS-state-cell and weighted-IRS
methods share this accepted-component rule. BLS retains its gross-income basis and P5 independence while
rounding each adult's gross component before summation. No tax amounts, rates or collected data change.

**Independent expectations.** Python Decimal calculations use the published one-person cells in the pinned
[2025 IRS tables](https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf), pages 13 (CA), 15 (NY) and 16 (TX),
not engine outputs. The heading rates are .0725, .04 and .0625 respectively; unchanged pilot combined rates
are .0899, .0854 and .082. For every case, spending is the selected published cell divided by its heading rate;
sales tax is that unrounded quotient times the pilot combined rate. All new expectations and the existing
$30,000 cases were independently recomputed with these equations.

- Two deductions: 3,500,002 gross cents - 500,001 Section 125 cents - 1,000,001 retirement cents
  = exactly 2,000,000 cents. The selected cells are CA $564, NY $339 and TX $535. Spending/tax are respectively
  $7,779.310344827586/$699.36, $8,475/$723.765 and $8,560/$701.92. CA previously selected $412 and $510.88
  tax, a $188.48 understatement. Three new goldens cover the same accepted components across all pilots.
- Retirement only: 3,276,802 gross cents - 276,802 accepted retirement cents = 3,000,000 cents. The upper-row
  cells CA $637, NY $386 and TX $607 give spending/tax of $8,786.206896551724/$789.88,
  $9,650/$824.11 and $9,712/$796.384. Three new goldens prevent a Section-125-only correction.
- Prior $30,000 probes: rounding $32,768.01/.02/.03 gross and the $2,768.02 Section 125 component separately
  gives 2,999,999 / 3,000,000 / 3,000,001 cents. CA selects $564 / $637 / $637, retaining the prior
  $7,779.310344827586 / $8,786.206896551724 / $8,786.206896551724 spending and $699.36 / $789.88 / $789.88
  tax expectations. The older $19,999.99/$20,000 and Alaska/weighted-IRS expectations also remain unchanged.
- Direct wages: for each of the 18 positive published cutoffs in each pilot, from $20,000 through $300,000,
  the entered wage is exactly one cent below the cutoff with zero deductions. Its integer income is exactly
  one cent below the cutoff, selecting the preceding published row. The 54 new goldens independently use that
  row's one-person cell and the same quotient/product above; none derives its expectation from resolver output.
- Per-component rounding: $30,000.004 rounds to 3,000,000 cents and $.006 to 1 cent, leaving 2,999,999 cents.
  Also, $30,001.004 rounds to 3,000,100 cents and $1.005 to 101 cents, again leaving 2,999,999 cents. Both select
  CA's $564 cell and the $7,779.310344827586/$699.36 result. Rounding the net subtotal or multiplying $1.005
  by 100 in binary before rounding can incorrectly select the upper row; these two new goldens distinguish them.
- Per-adult rounding: two $14,999.996 wages become 1,500,000 cents apiece, totaling 3,000,000. The two-person
  CA cell is $734, giving $10,124.137931034483 spending and $910.16 tax. A direct $29,999.9996 wage also rounds
  to 3,000,000 cents and selects the single-person $637 cell. These are two separate new goldens.
- Fallbacks: synthetic AK gross wages $14,999.996 and $4,999.996 round to $15,000 and $5,000, reaching the
  existing synthetic $20,000 cutoff and $12,000 spending even without P5. The synthetic weighted-IRS grid reaches
  the same cutoff using the two accepted deductions above and also selects $12,000. These two new goldens
  preserve the different income definitions; they do not establish new AK/NH publication coverage.

**Required expectation change.** The existing $29,999.996 direct-wage case now rounds its sole gross component
to 3,000,000 cents before band selection. It therefore selects CA's $637 upper-row cell: spending changes
from $7,779.310344827586 to $8,786.206896551725 and tax from $699.36 to $789.88. The raw input and raw P5
subtotal expectation remain $29,999.996. Those are the only two changed numeric expectations, in one 2026 CA
case. They follow the newly mandated per-component cents assumption, rather than an assertion that fractional
cents retain separate tax meaning. All other existing golden values and pinned publisher bytes are preserved.

The targeted accepted-request test holds the returned retirement reduction at $10,000.01 while changing the
scenario's requested contribution to $20,000.01; table spending remains the two-deduction golden. This is a
synthetic P5 contract test, not a validation of P5's cap calculations. The preexisting gross/FICA distinction
fixture now explicitly has zero Section 125 reduction alongside its $10,001 accepted retirement reduction,
removing its duplicated deduction while preserving its $19,999 wage base and every assertion/expectation.

`round5` adds 66 golden cases and 140 numeric expected outputs: 54 direct cutoff cases, ten component cases,
and two synthetic fallback cases. Totals are 98 cases and 247 numeric expectations: CA 43, NY 24, TX 23,
AK 5 and NH 3. The targeted suite grows from 49 to 116 tests. Its initial run against the epsilon engine
reported 102 passes and 14 failures, including the reported $20,000 error in every pilot. With integer cents,
all 116 pass. The suite killed five isolated mutations: subtotal rounding, omitted retirement, requested rather
than accepted retirement, binary multiply-then-round conversion and an inclusive next-band cutoff. Each failed
an assertion rather than setup or compilation. No debug instrumentation or mutated production source remains.

## Review fix round six

Adds the [round-five review's regression](https://github.com/yuorme/tax-visualizer/pull/455#issuecomment-7360134451)
to the component-test loop: CA, $30,000 gross, $0.0000001 accepted Section 125 reduction and zero retirement.
The reduction rounds to zero cents, leaving 3,000,000 cents of table income. The previously documented CA
$637 cell gives $637 / .0725 = $8,786.206896551725 spending and $789.88 sales tax at .0899.
No existing expectation or production source changes.

An isolated temporary copy with the converter's exponent term removed fails this new case's spending assertion:
$7,779.310344827587 instead of $8,786.206896551725. The unmodified converter passes all 117 targeted tests.
The round-six PR comment records the full check result and commit.

## Validation

Dependencies installed with `fnm exec --using=26 npm ci`. All 24 targeted P8a tests pass. The first full
`npm run check` passed lint, typecheck, all 12,856 tests, build and browser inventory; Chromium launch then hit
the macOS sandbox Mach-port restriction. The final full check runs with the repository's required browser
process permission. The pull request records that final result and reviewer handoff.

Round two: all 42 targeted P8a tests and typecheck pass; all three isolated mutation checks fail as intended.
The required full `npm run check` runs after the final round-two edits with the macOS browser process permission.
The round-two PR comment records its final result, head and the finding-to-fix mapping.

Round three: `node_modules` was already present, so no dependency installation was required. The full
`fnm exec --using=26 npm run check` runs after the final edits; the round-three PR comment records its final
result, commit and finding-to-fix mapping. Pinned-input hashes and every preexisting golden expectation are preserved.

Round five: dependencies were already installed. The required full `fnm exec --using=26 npm run check` runs
after the final edits; the round-five PR comment records the final result, commit and finding-to-fix mapping.
The independent baseline diff permits only the two documented sub-cent expectations to change.
