# 2026 West production integration

## Batch 1 · Arizona, Idaho, Nevada and Utah

The four jurisdiction columns, 16 default-input packets and 57 newly needed publisher extracts came from
`origin/feat/419-us-data-west` at `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4`. Their bytes match the collector
commit. The 64 required source records include seven already in production. The source index adds only the
57 new records, in collector order. The four reference blocks in `tests/us/p4-w/reference-values.json` retain
the collector's values and text. [Collector PR #442][collector] · [Production pilot #538][pilot]

The import includes tax bases, deductions, schedules and credits, employee payroll, local income, sales
and spending, property and housing credits, driving and dated fuel rates. All 16 packets reproduce production
defaults. California, Texas and New York still run their original pilot households and source checks. The
pilot inventory test selects its 117 original sources from the expanding production registry.

### Parameters collected during engine review

| State | Initial production result | Data added for the current engine |
| --- | --- | --- |
| AZ | The joint renter reported a missing dependent-count cap. | Family-credit table caps at four joint or five HOH dependents. |
| ID | Both households reported a missing required-filing threshold. | $16,100 single, $24,150 HOH and $32,200 joint for the $10 building-fund charge. |
| NV | Both households completed with the verified wage-tax zero. | Both ran directly on the collector inputs. |
| UT | Both households completed. | At-home-parent rule uses age zero to represent an eligible infant. |

Arizona's terminal table counts come from A.R.S. §43-1073(A)(4) and (8). Idaho Form 40 line 31 applies the
charge once per required return. The thresholds adopt the 2026 federal amounts for independent under-65
wage filers and carry estimated evidence pending Idaho's final instructions. Utah's age is a conservative
mapping from the TC-40 instructions because age in years cannot identify a child exactly 12 months old.
[Arizona family credit][az-family] · [Idaho Form 40][id-form] · [IRS Rev. Proc. 2025-32][irs-rp] · [Utah TC-40][ut-form]

The loader joins Idaho's schedule supplement through the same absent-key and unique-program checks used for
credit supplements. Arizona and Utah use the credit supplement directory. Removing each field in the table
that was supplied by a supplement, or removing Nevada's verified-zero amount, produced a coverage gap,
a null yearly total and an unranked result. Utah's gap test uses $49,000 of gross wages, a newborn and a parent
with zero wages. Before removing the age field, that household is entitled to the $100 at-home-parent credit.
[West credits verification][west-credits] · [Schedule verification][schedules]

### Independent household calculations

The two locked P8b households are moved using the scenario's normal home transition. The NY owner's $4,000
property bill and 1% city rate are home-only entries and the move clears them. The $400,000 home value,
$18,000 mortgage interest, $20,000 spending and 10,000 miles carry over. The owner has $100,000 AGI.
For the renting family, $104,000 wages less $4,000 Section 125 premiums and $5,000 traditional deferral gives
$95,000 AGI. The family takes the $32,200 federal standard deduction. The $62,800 tax-table row gives $7,043,
less $2,200 child credit, or **$4,843**. Each household has $100,000 in FICA wages, giving $6,200 Social Security
and $1,450 Medicare. Both have zero additional Medicare, state employee payroll and county or city tax on
these inputs. Health premiums of $1,000 and $4,000 are reported separately.
[P8b households][p8b] · [IRS draft 1040 tax tables][irs-table] · [IRS Rev. Proc. 2025-32][irs-rp]

For the owner, multiply $400,000 by ACS B25090 total property taxes divided by B25082 aggregate home value
from each housing packet. The corresponding estimates are $1,740.337465 (AZ), $1,678.325169 (ID),
$2,080.319737 (NV) and $1,858.865057 (UT). Shopper tax is spending times 8.52%, 6.03%, 8.24% and 7.42%,
respectively. Mileage converts to 340.114966 gallons. Add federal fuel at $0.184/gallon and state fuel at
$0.19, $0.33, $0.23805 or (181 × $0.3855 + 184 × $0.3255) / 365. The renter drives zero miles and has
zero direct property tax. [ACS packets][packets] · [West collector fuel and sales sources][collector-note]

**Arizona owner.** Form 140 line 42 starts at $100,000. Before income-tax SALT, line 43 deducts $18,000
mortgage interest and $1,740 rounded property tax. Line 46 on $80,260 is $2,006.50, rounded to $2,007.
Include that $2,007 in Schedule A line 5a for the final pass. Total SALT of $3,747 is below Arizona's
$10,000 cap. Line 45 is $78,253 and line 46 rounds to $1,956. Federal taxable income retains the
property estimate's cents, so $100,000 − $18,000 − $1,740.337465 − $2,007 = $78,252.662535.
The federal row starting at $78,250 gives $11,933. Add $7,650 FICA, $1,704 shopper tax, the property
bill and $127.202997 fuel tax for **$25,110.54**. For the joint renter, the $32,200 state deduction
leaves $62,800 and $1,570 gross tax. The enacted line 49 child credit of $125 leaves $1,445.
[Arizona Form 140, lines 42–49][az-form] · [Arizona 2026 Chapter 140][az-law] · [IRS tax table][irs-table]

**Idaho renter.** Form 40 line 16 deducts $32,200 from $95,000, leaving $62,800 on line 19.
The IRS amounts carry through Idaho's conformity rule. Form 40 line 20 uses the projected joint zero
band of $9,876, giving round(($62,800 − $9,876) × 5.3%) = $2,805. Line 31 adds the $10 building-fund
charge, and the food credit subtracts 3 × $155. State tax is $2,350. Add $4,843 federal, $7,650 FICA
and $723.60 shopper tax for **$15,566.60**. For the owner, line 14 removes income tax from the
itemized deduction, leaving $18,000 interest and $1,678 property. Line 19 is $80,322 and line 20 is
round(($80,322 − $4,938) × 5.3%) = $3,995. With the charge and one food credit the result is $3,850.
Federal taxable income is $76,471.674831 and the table gives $11,537.
[Idaho Form 40, lines 14–20 and 31][id-form] · [Idaho rate and indexing][id-rate] · [Idaho food credit][id-food]

**Nevada owner.** Article 10 §1(9) bars a natural-person wage income tax, so there is no Nevada
income-tax return. Federal Schedule A line 5a elects $20,000 × 8.24% = $1,648 of general sales tax.
With $2,080.319737 on line 5b and $18,000 mortgage interest, federal taxable income is $78,271.680263.
The $78,250 single row gives $11,933. Adding $7,650 FICA, $1,648 sales, the property bill and $143.545521
fuel tax gives **$23,454.87**. The renter pays $988.80 sales and has no state income or direct property tax.
[Nevada Constitution][nv-constitution] · [IRS Schedule A instructions][irs-salt] · [IRS tax table][irs-table]

**Utah renter.** TC-40 line 7 is $95,000, so line 8 computes $4,227.50 at 4.45%. Line 9 adds one $2,167
exemption. The $32,200 federal standard deduction on line 10 gives a line 14 credit of
round(($32,200 + $2,167) × 6%) = $2,062. Line 17 phases out round(($95,000 − $37,392) × 1.3%) = $749.
The $1,313 credit leaves $2,914.50 state income tax. The eight-year-old is outside the under-six state
child credit, and AGI exceeds the EITC and at-home-parent limits. Including $4,843 federal, $7,650 FICA
and $890.40 sales gives **$16,297.90**. The ledger retains computed cents on line 8. The paper return's
whole-dollar convention would give $2,915 after credit. The owner's line 14 rounds to $1,192 after removing
state income tax under line 12. Line 17 rounds to $1,057, leaving $135 credit and $4,315 tax. This payment
leaves $75,826.134943 federally taxable, for $11,394 federal. [Draft TC-40, lines 7–20][ut-form] · [Utah SB 60][ut-rate]

| 2026 yearly tax | AZ | ID | NV | UT |
| --- | ---: | ---: | ---: | ---: |
| NY owner | $25,110.54 | $26,096.14 | $23,454.87 | $26,885.27 |
| TX renting family | $14,960.40 | $15,566.60 | $13,481.80 | $16,297.90 |

The eight new cases pin deduction elections, preliminary payments, taxable income, signed ledger lines,
yearly total, ranking and separate premiums. In every owner state the elected itemization beats the federal
standard deduction. Arizona and Idaho remove or limit their own tax as prescribed by their state forms.
Utah credits its share of the deduction and Nevada uses federal sales-tax itemization. The reference
suite also checks the four published top wage rates, Arizona's $50 withholding example and the Utah
Legislature's $2,799 joint example with its stated $31,500 deduction.
[Batch goldens][goldens] · [Utah example][ut-review]

### Mutation checks and limits

| Production value changed in isolation | Failing household assertion |
| --- | --- |
| AZ flat rate 2.5% → 2.6% | Owner preliminary payment $2,007 → $2,087 |
| ID flat rate 5.3% → 5.4% | Owner preliminary payment $3,850 → $3,926 |
| NV federal joint deduction $32,200 → $32,300 | Renters' federal taxable income $62,800 → $62,700 |
| NV verified state wage tax $0 → $1 | Owner receives a schedule coverage gap |
| UT flat rate 4.45% → 4.55% | Owner preliminary payment $4,315 → $4,415 |

The four state inputs use the collector's estimates, including Arizona's indexed standard deduction, Idaho's
indexed zero band and Form 39R health rules, Utah's draft procedures, and the inferred local or other-employee
program zeros where documented. The typical housing, driving and sales proxies use 2025 ACS, 2024 FHWA, 2025 IRS
cells and population-weighted rates. The narrow-population credits remain stored with their model flags disabled.
The tested ordinary-wage households have complete ledgers through the existing engine.
[Collector estimates and exclusions][collector-note]

### Handoff for later batches

- Later batches cover HI/NM/WA, AK and OR, plus Colorado after #545. Append the sources and reference blocks,
  reusing shared IDs after comparing their records. The collector's per-state packets pin the extracts.
- Compare each collector column with the P6a base, P6b schedules, P6c credits and P7 payroll projections.
  Several parameters were collected during engine review and live only in the stage fixtures.
- The last handoff on #442 identifies Oregon's official confirmation of its 2026 Kids Credit amounts.
  Carry that source into the Oregon batch. [Collector handoff][collector]
- Use each moved P8b household for the production comparison. Use an additional reachable input for a
  supplemental parameter outside both pilot households' qualifying range. [Collector handoff][collector]

## Batch 2 · Montana and Wyoming

Two jurisdiction columns, eight default-input packets and 23 publisher extracts match collector commit
`bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4` byte for byte. The source index appends the 23 new
collector records and reuses eight matching records. The two new Montana sources for assessment tiers
and effective-rate rounding are from the P6c handoff. The collector reference blocks retain their
publisher values and text. The tests replay all eight packets and check the published top wage rates.
[Collector pin][collector-note] · [West credit parameters][west-credits]

Colorado is deferred until #545 resolves its mandatory FAMLI deduction. Its ordinary childless EITC age
of 19 is sourced in the reviewed fixture for that batch.
[Engine issue #545][famli-issue] · [Colorado fixture][co-fixture]

### Housing supplements

Montana's Schedule 2EC uses six qualifying housing months. The published 2025 form supplies that threshold
for the carried 2026 procedure. Montana PTAP uses homestead rates of 0.76%, 0.90%, 1.10% and 1.90% starting
at $0, $378,000, $756,000 and $1,512,000. ARM 42.19.206 uses separate effective rates for the eligible and excess
value, rounded to 0.01 percentage points. The supplement carries this tiered rule in the reviewed engine
parameters. The collector prose records the original market-value proration.
[Schedule 2EC][mt-2ec] · [Montana administrative rule][mt-etr] · [Homestead rates][mt-tiers]

Montana PTAP and Wyoming's property tax refund reduce the household's yearly tax even when there is zero
state income-tax liability. The loader fills the refundability flags for that treatment. Wyoming uses the
application's federal total income, which is W-2 box 1 in these wage-only cases. The county limits and caps
continue to use the 2025 bill and income proxies. The eligibility and timing assumptions retain their estimate flags.
[Montana PTAP][mt-ptap] · [Wyoming application][wy-application] · [West credit verification][west-credits]

The initial production run reported gaps for the two refundability flags. Removing any supplemental field
on a qualifying household also gives an explicit coverage gap and a null yearly tax total. The targeted
Montana tests use six months at $1,000 rent and $20,000 income. Schedule 2EC applies 15% to $6,000 and
subtracts 3.5% of $7,400 of net income, giving $641. Five qualifying months give $0.

For the PTAP owner at $14,000 AGI and $618,000 market value, the rounded baseline rate of 0.81% gives
$5,006 taxable value. At 80% reduction the first $418,000 uses rates of 0.15% and 0.18% on its two tiers,
producing $567 and $72. The rounded eligible rate of 0.15% gives taxable value $627. The remaining
$200,000 at 0.90% gives $1,800, so the reduced taxable value is $2,427. The entered $3,004 gross bill
implies the millage. Relief is $3,004 × ($5,006 − $2,427) / $5,006 = **$1,547.61**.
[ARM 42.19.206(8)(c)][mt-etr] · [Rounding verification][west-credits]

### Independent household calculations

The same home transition and federal inputs apply as in batch 1. The owner retains $100,000 AGI and $18,000
interest, and the renter keeps $95,000 AGI, the $32,200 federal standard deduction and the $2,200 child
credit. FICA is $7,650 each. The owner's travel uses 340.114966 gallons, the renter's zero. The ACS bills below
use B25090 total taxes divided by B25082 aggregate value, times $400,000. [P8b inputs][p8b] · [ACS packets][packets]

**Montana owner.** The ACS ratio gives property tax of $2,455.297495. The preliminary Form 2 taxable
income rounds to $79,545. The published single schedule charges 4.7% on $47,500 and 5.65% on $32,045,
totaling $4,043.0425. Including this payment on federal Schedule A gives $75,501.660005 taxable and the
$75,500 federal table row gives $11,328. Montana Worksheet B adds $4,043 back to the rounded $75,502.
The remaining itemized deduction still exceeds $16,100. Form 2 line 7 is $79,545, and state tax remains
$4,043.0425. Add FICA, property, $62.581154 federal fuel and $114.788801 state fuel at $0.3375 per gallon.
Montana has no shopper tax, and the owner is above PTAP income limits and below the Schedule 2EC age.
The yearly total is **$25,653.71**. The joint renter's $62,800 is entirely in the 4.7% band, giving
$2,951.60 Montana tax and **$15,444.60** yearly. [MT Form 2 instructions][mt-form] · [MT rates][mt-rates]

**Wyoming owner.** The property estimate is $2,120.206688 and Schedule A elects $1,112 of sales tax
($20,000 × 5.56%). Federal taxable income is $78,767.793312 and the table gives $12,043. The property
refund application takes $100,000 in federal total income. For each county, multiply the lesser of
$1,590.155016 (75% of the bill) and its published cap by the applicable tier multiplier. Albany uses the
statewide $98,313/$114,043 thresholds and pays $815.91 × 65% = $530.3415. Campbell's full threshold of
$116,775 gives its full $645.91 cap. Weight all 23 county amounts by Census residents divided by 588,753.
The statewide refund is **$587.544614**, entered as a negative state income-tax line. Add FICA, sales,
the property bill, $62.581154 federal fuel and $81.627592 state fuel at $0.24 per gallon. The yearly total
is **$22,481.87**. The renter has no property refund and pays $667.20 sales, giving **$13,160.20** yearly.
[Wyoming application][wy-application] · [Income thresholds][wy-income-table] · [County caps][wy-caps]
· [Census weights][west-pop] · [IRS table][irs-table]

The four [batch 2 goldens][batch2-goldens] pin both deduction elections, preliminary payments, taxable incomes,
each ledger line, ranking and separate health cost. Changing Montana's single upper rate from 5.65% to 5.75%
failed the owner payment check ($4,043.0425 to $4,075.0875). Changing Wyoming's reduced refund multiplier
from 65% to 60% failed the owner combined income-tax check ($11,455.46 to $11,474.82).

### Batch 1 review follow-up

Idaho's printed page 2 confirms the resident filing requirement follows federal filing. Form 40 line 31 charges
$10 per required return. The production cases pin $0 one dollar below each threshold and $10 at equality
($16,100 single, $24,150 HOH and $32,200 joint). The joint cases split wages between the two workers.
[Cached Who Must File page][id-filing-cache] · [Idaho instructions][id-form] · [2026 federal amounts][irs-rp]

The Utah tests put an otherwise eligible family below the AGI and parent wage limits. Age zero gives a $100
at-home-parent entitlement and age one gives $0, reflecting the conservative age-in-years mapping.
[Utah draft instructions][ut-form] · [Batch 1 review][batch1-review]

One-dollar changes to each Idaho threshold failed its boundary test. Changing Utah's infant age from zero
to one failed both age tests.

## Batch 3 · Colorado, Hawaii, New Mexico and Washington

Four jurisdiction columns, 16 default-input packets, 79 new extracts and four reference blocks match
collector commit `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4` byte for byte. The production source index appends
79 matching collector records and reuses nine previously imported records. Washington's WAC extract and
source record are also added. [Collector pin][collector-note] · [Default-input packets][packets]

The four columns need the Colorado childless EITC age of 19, Hawaii's
$100,000 schedule/table switch and food and renter credit fields, New Mexico's LICTR count cap and county
rebate refundability, and Washington's Working Families count cap and senior exemption refundability.
The loader can now supplement employee payroll parameters as well, using the same duplicate-key checks.
Washington uses this to add the WAC employee supplemental pension rate of $0.0956 an hour.
Removing any one of the 15 supplemental entries on a consuming household gives a coverage gap,
an unranked result and a null yearly total. [Credit projections][west-credits]
· [Schedule projections][schedule-projections] · [Schedule A state plans][state-plans] · [WAC rate][wa-pension]

### Independent household calculations

The owner carries $100,000 AGI, $18,000 interest and 340.114966 gallons of fuel. The renter has $95,000 AGI,
$32,200 federal standard deduction and $2,200 child credit, for $4,843 of federal income tax. Each pays
$7,650 FICA. Each property estimate is the ACS B25090 annual tax divided by B25082 aggregate value, times
$400,000. The eight [batch 3 goldens][batch3-goldens] pin each complete ledger and its deduction elections.
[P8b inputs][p8b] · [Default-input packets][packets] · [Federal table][irs-table]

**Colorado owner.** FAMLI is $101,000 × 0.44% = $444.40. The estimated $2,106.391946 property bill gives
preliminary DR 0104 taxable income of $79,894 and tax of $3,515 at 4.4%. Schedule A line 5a is $3,515 plus
$444.40 FAMLI, yielding **$3,959.40**. Federal taxable income is $75,934.208054 and the $75,900 table row
gives $11,416. The $11.636323 occupational privilege levy belongs in the yearly ledger. FICA, both income
taxes, the levy, FAMLI, property, $1,578 sales and both fuel lines give **$26,884.68** yearly. The joint
renter's $62,800 gives $2,763 state income tax and **$16,672.38** yearly. Both goldens pin the totals and
every tax line. The occupational-tax follow-up covers both payment assertions and the owner's taxable incomes.
[Colorado Blue Book][co-bluebook] · [FAMLI rate][co-famli] · [Occupational-tax classification][irs-occupation]

**Hawaii owner.** N-11 removes property of $1,196 and interest of $18,000 plus the $1,144 personal exemption.
This gives $79,660 taxable. The mandatory $79,650–$79,700 single row charges $4,946. Federal Schedule A
also deducts the $4,946 and uses the unrounded property estimate of $1,196.342471. Federal taxable is
$75,857.657529 and the $75,850 table row gives $11,405. Add FICA, $390 capped temporary disability, property,
$900 sales and $125.502422 fuel for **$26,612.84**. The renter's $16,000 deduction and three exemptions give
$75,568 taxable and $3,607 state income tax. The workers pay $320 and $200 in temporary disability. With
sales of $540, the yearly total is **$17,160.00**. Prepaid health is a separate cost.
[N-11 instructions][hi-form] · [Hawaii table][hi-table] · [Temporary disability][hi-tdi] · [Federal table][irs-table]

**New Mexico owner.** The $2,393.570969 property bill leaves preliminary taxable income of $79,606.
The single rate clause gives $2,716.50 plus 4.9% of $13,106, or $3,358.694. Federal Schedule A deducts that
payment, property and interest. The $76,247.735031 federal taxable amount gives $11,482 in the $76,200 row.
For PIT-1 line 17, $76,248 plus the $3,359 rounded income-tax addback gives $79,607 taxable, so line 18 is
$3,358.743. FICA, $9 workers' compensation, property, $1,534 sales and $126.777854 fuel give **$26,554.09**
yearly. The renter's $62,800 gives $2,340.60 before the projected $109 child credit (floor of $100 ×
324.800 / 296.808). The renter pays **$15,663.00** including $18 workers' compensation and $920.40 sales.
[PIT-1 instructions][nm-form] · [NM rate law][nm-rates] · [Child credit][nm-child] · [Federal table][irs-table]

**Washington owner.** The state has zero wage tax. Schedule A's $1,902 sales election exceeds the
$1,014.07859 income-tax election from paid leave and the supplemental pension. The sales election plus
$2,960.098817 property and $18,000 interest gives federal taxable income of $77,137.901183. The $77,100
table row gives $11,680. Add FICA, $815.23059 paid leave, $585.80 WA Cares, $209.456 workers' compensation,
property, sales, and $268.515257 fuel for **$26,071.10**. The renter uses the federal standard deduction,
pays $1,861.55736 combined employee state contributions and $1,141.20 sales, and owes **$15,495.76** yearly.
[WA DOR wage-tax reference][wa-wage-tax] · [WA payroll sources][payroll-note] · [Federal table][irs-table]

A separate Washington itemizer with $100,000 wages, $20,000 interest and zero property and sales has
line 5a of $807.159 paid leave plus $198.848 supplemental pension. This gives $78,993.993 federal taxable,
$12,087 federal tax and $21,333.615 yearly tax. The full employee workers' compensation contribution
is $209.456, including the supplemental pension. [Schedule A calculation][state-plans] · [WAC rate][wa-pension]

### Washington property exemption dependency

A single 63-year-old worker with $35,000 wages, $16,000 mortgage interest and a $100,000 home enters a
$1,000 gross property bill. Use zero premium, deferrals, taxable spending and mileage. The 39 county relief
amounts, weighted by Census population, reduce the bill by $688.591447 to $311.408553. Schedule A line 5a
is $282.50565 for paid leave plus $198.848 for supplemental pension. With the exemption, taxable income
is $35,000 − $16,000 − $481.35365 − $311.408553 = $18,207.237797. The $18,200 federal table row charges
$1,939, and the correct yearly tax is **$5,622.87**.
[2026 exemption tiers][wa-property-tiers] · [WA property and weights][west-credits] · [Federal table][irs-table]

The engine deducts the $1,000 gross amount even though the bill in the yearly ledger falls by $688.59.
It uses the $17,500 federal table row ($1,855) and returns $5,538.87, an $84 understatement. Washington's
exemption reduces the legal obligation for the same bill. This is tracked in #549. The batch 3 goldens use
households without senior-exemption relief.
[Engine issue #549][property-relief-issue] · [Schedule A line 5b][irs-real-estate]

New Mexico's county rebate uses the property tax paid for the filing year and is claimed on the PIT-RC
return. The regular receipt is after year-end. Schedule A's instructions distinguish a rebate received
in the payment year from a later recovery of a deduction. [PIT-RC Section 4][nm-property-rebate]
· [Schedule A line 5b][irs-real-estate]

### Known engine gaps from the batch 3 review

The published parameters already cover the five cases below. Each discrepancy arises in the calculation
that consumes them. The reproducers belong here until their calculation rules can be tested with the
correct expectations. [Batch 3 review][batch3-review]

**New Mexico child credit and LICTR.** Use a single $20,000 earner renting for $1,500 a month. The earner's
23-year-old full-time student lives with them all year and pays over half their own support from prior
savings. Use zero premiums, deferrals, taxable spending and miles. Set the student eligible for EITC only.
The child credit must apply IRC §152(c)'s support test, and LICTR must count only allowable exemptions.
In `src/us/engine/state/credits/regions/w/income.ts`, the calculators award $656 and $124. They should give
$0 and $94. The $1,107 Working Families credit still applies. Federal tax of −$4,034, $21 NM tax before
credits, $1,530 FICA and $9 payroll yield **−$3,675** yearly after state credits ($686 above the engine).
[PIT-RC instructions][nm-property-rebate] · [IRS dependent tests][irs-dependents]

**Washington Working Families credit.** Use a joint renter with $10,000 wages per spouse, one qualifying
child and zero premiums, deferrals, mileage and taxable purchases. A resident is generally presumed to
have paid Washington sales or use tax. This household explicitly paid none. The eligibility check in
`src/us/engine/state/credits/regions/w/income.ts` must give **$0** WFTC and **−$3,900.66** yearly.
The engine awards $675 and returns −$4,575.66. A positive-spending control still gets $675.
[RCW 82.08.0206][wa-wftc-law] · [WAC 458-20-285][wa-wftc-rule]

**Hawaii food and renter credits.** Use the same self-supporting student case as New Mexico. N-311 and
Schedule X count only the parent. The food and renter calculations in
`src/us/engine/state/credits/regions/w/income.ts` and `src/us/engine/state/credits/regions/w/housing.ts`
award $340 and $100. The correct amounts are **$170 and $50**. Add $175 Hawaii tax before credits, $1,530
FICA and $100 disability to −$4,034 federal tax, then subtract $1,771 Hawaii EITC and both credits.
Yearly tax is **−$4,220**, and the engine returns −$4,440. [N-311][hi-food] · [Schedule X][hi-renter]

**Hawaii independent sales election.** Use a single $35,000 earner with $5,500 mortgage interest, a
$2,000 property bill, $30,000 taxable spending, and zero premium, deferrals and miles.
`src/us/engine/household/elections.ts` ties the state tax category to the federal choice. Keep the
federal standard deduction and elect $1,350 of sales tax on Hawaii Worksheet A-2. After subtracting
$8,850 itemized deductions and $1,144 exemption, $25,006 taxable gives $929 in the table and $819 after
the $110 food credit. Yearly tax is **$9,044.50**, and the engine returns $9,074.50.
[N-11 Worksheet A-2][hi-form] · [Hawaii table][hi-table]

**Colorado occupational privilege tax.** Keep the $11.636323 weighted flat levy in the annual ledger
and exclude it from Schedule A line 5a. `src/us/engine/household/elections.ts` adds it to the income-tax
payment, and the Colorado addback in `src/us/engine/state/base/regions/w/taxable.ts` receives the aggregate
local amount. At $18,000 interest the correct line 5a is **$3,959.40**. The engine uses $3,971.036323.
At $17,980 interest line 5a is $3,516 plus $444.40 FAMLI = **$3,960.40**. Federal taxable income of
$75,953.208054 gives $11,427 in the $75,950 row. With $3,516 Colorado tax the yearly total is
**$26,896.68**. The engine uses the $75,900 row and returns $26,885.68. Restore the affected golden
intermediates after the payment and Colorado addback consume the deductible local amount.
[Denver levy][co-occupation] · [Occupational-tax classification][irs-occupation]
· [Current employee deduction rule][irs-employee-deductions] · [Federal table][irs-table]

### Review assertions

- Colorado's $10,000 childless earner gets $0 at age 18 and $166 at 19. The 2026 EITC table gives a $664
  notional federal amount and Colorado applies 25%. [Colorado EITC][co-eitc] · [Federal table][irs-table]
- Hawaii's $20,000 joint renter qualifies for $170 of food credit and $50 of renter credit per qualifying
  person. Nine months of child presence yields $340 and $100. Ten months yields $510 and $150. A newborn
  present one month adds $170 food credit while renter credit stays $100. [N-311][hi-food]
  · [Schedule X][hi-renter]
- New Mexico's seven-person household on $2,000 gross uses the six-or-more column. The statutory $705
  scaled by 324.800 / 274.310 and rounded down gives the projected $834. [NM rebate law][nm-rebate-law]
- Washington's $20,000 joint renter with $1,000 taxable purchases and four qualifying children uses the
  three-or-more column. The projected maximum rounds $1,330 × 1.026063639 to the nearest $5, giving $1,365.
  The one-child control projects $675. [WA WFTC projection][west-credits]

### Mutation checks

- Colorado 4.4% → 4.5% changed the owner's combined income tax from $14,942.64 to $15,000.64.
- Hawaii's joint standard deduction $16,000 → $16,100 changed the renter's state table tax from $3,607 to $3,600.
- New Mexico's single 4.9% → 5.0% changed the owner's preliminary payment from $3,358.694 to $3,371.80.
- Washington $0.0956 → $0.0856 per hour changed the itemizer's line 5a from $1,006.007 to $985.207.

Each change failed its case. The original values were restored before the full check.
The review assertions also failed after raising Colorado's age from 19 to 20, changing each Hawaii
presence threshold from 9 to 10, changing Hawaii's newborn age from 0 to 1, lowering New Mexico's cap
from six to five and lowering Washington's cap from three to two.

## Batch 4 · Alaska

The Alaska column, four derivation packets, 12 new extracts and the reference block match collector commit
`bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4` byte for byte. The source index appends 12 collector records and
reuses seven. Alaska's spending packet uses the BLS derivation. Its 2024 national CE cells carry forward in
nominal dollars, with separate household weights for the Interview and Diary surveys.
The 8.8 MiB packet has a path-specific Biome exclusion to preserve the collector file. The production test
replays it, verifies its publisher pins and reproduces the spending grid.
[Collector pin][collector-note] · [Alaska spending packet][ak-spending] · [CE manifest][ak-ce]

The state verifies zero personal income tax and zero statewide sales tax. The Basic comparison uses a
1.82% population-weighted local sales rate. Municipal rates and bases vary, and the home rate can be
overridden. The Permanent Fund Dividend is outside the wage-only contract. Alaska's 2026 $1,200 payment is
federally taxable for adult recipients and would require modeling receipt and nonwage income.
[Alaska Tax Facts][ak-income] · [Municipal sales authority][ak-local-sales] · [Published rate][ak-sales-rate]
· [PFD tax information][ak-pfd]

### Independent household calculations

**Owner.** The $101,000 gross wages less a $1,000 Section 125 premium give $100,000 AGI and $7,650 FICA.
Alaska employee unemployment insurance (UI) is 0.5% of the first $54,200 per worker, or $271 here.
The $20,000 spending input yields $364 local sales tax. Schedule A line 5a can deduct $271 UI. The sales
election is greater at $364 and uses line 5b. The ACS property estimate is $400,000 × 688,738,800 /
78,571,993,800 = $3,506.281395. Deducting that bill, $18,000 mortgage interest and $364 sales tax leaves
$78,129.718605 federal taxable income. The $78,100–$78,150 single table row charges $11,900. At 340.114966
gallons, fuel tax is $62.581154 federal and $30.440289 Alaska (8¢ plus a 0.95¢ surcharge per gallon).
Add federal tax, FICA, UI, property, sales and both fuel charges for **$23,784.30** yearly.
[ACS packet][ak-housing] · [Alaska UI table][ak-ui] · [Schedule A state plans][state-plans]
· [Federal tax table][irs-table] · [Alaska fuel statute][ak-fuel] · [EIA fuel rates][ak-eia]

**Renting family.** UI wages are $64,000 − $4,000 Section 125 − $5,000 traditional 401(k) = $55,000 for the
first worker and $40,000 for the second. UI is $271 + $200 = $471. The $32,200 federal standard deduction
leaves $62,800 taxable. The joint table gives $7,043 before the $2,200 child credit, or $4,843 net. Sales
are $12,000 × 1.82% = $218.40. Add $7,650 FICA and UI to give **$13,182.40** yearly.
[Alaska wage exclusions][ak-ui] · [Federal tax table][irs-table] · [Batch 4 goldens][batch4-goldens]

### Edge cases and mutations

**UI cap and Schedule A.** Joint owners earn $56,200 and $54,201, with $35,000 mortgage interest and no
property bill or sales. The first worker's qualified $1,000 after-tax employer-plan premium and $1,001
Roth 401(k) leave $54,199 in UI wages. The second worker reaches the $54,200 cap. Annual UI is
($54,199 + $54,200) × 0.5% = $541.995, including the half-cent in the annual accrual. Both wage reductions
leave federal income wages at $110,401. Schedule A line 5a deducts $541.995 and federal taxable is
$74,859.005. The joint table gives $8,489. Adding $8,445.6765 FICA and UI gives **$17,476.67** yearly.
[Alaska UI handbook, printed pp. 19–21][ak-handbook] · [Schedule A rules][state-plans] · [Federal table][irs-table]

**Spending cell and sales election.** Single owners with $15,890 mortgage interest and a zero property
bill use default spending. At $49,999 gross, the one-person BLS cell gives $11,365.859326 from 1,978
Interview and 1,172 Diary observations. Sales are $206.858640. UI itemization ties the $3,817 federal
standard result, so standard wins. At $50,000 gross, the next cell uses 1,040 Interview and 709 Diary
observations and gives $14,436.064955 spending and $262.736382 sales. Mortgage plus sales gives
$33,847.263618 federal taxable and $3,811 federal tax. With a 0% home sales override, the same $50,000
owner pays zero sales tax and elects the $250 UI deduction instead, giving $33,860 taxable and
$3,817 federal tax. [BLS spending packet][ak-spending] · [Alaska local sales rate][ak-sales-rate]
· [Federal table][irs-table]

Removing the verified wage-tax zero, the employee UI cap or the combined sales rate produces an explicit
coverage gap and a null yearly total. All in-scope cases run through the existing loader and engine.
Changing the UI cap from $54,200 to $53,000 gave $530 instead of $541.995. Changing the combined sales
rate to the statewide 0% gave $0 instead of $262.736382. Both mutations failed their assertions.

[collector]: https://github.com/yuorme/tax-visualizer/pull/442
[collector-note]: https://github.com/yuorme/tax-visualizer/blob/bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4/docs/verification/2026/us/p4-w.md
[pilot]: https://github.com/yuorme/tax-visualizer/pull/538
[goldens]: ../../../../tests/us/p414-west/golden-batch1.json
[packets]: ../../../../tests/us/p4-w/inputs/
[p8b]: p8b.md
[west-credits]: p6c-w.md
[schedules]: p6b.md
[az-family]: https://www.azleg.gov/ars/43/01073.htm
[az-form]: https://azdor.gov/sites/default/files/document/FORMS_INDIVIDUAL_2025_140i.pdf#page=21
[az-law]: https://www.azleg.gov/legtext/57leg/2R/laws/0140.htm
[id-form]: https://tax.idaho.gov/wp-content/uploads/forms/EIN00046/EIN00046_03-02-2026.pdf
[id-rate]: https://legislature.idaho.gov/statutesrules/idstat/Title63/T63CH30/SECT63-3024/
[id-food]: https://legislature.idaho.gov/statutesrules/idstat/Title63/T63CH30/SECT63-3024A/
[nv-constitution]: https://www.leg.state.nv.us/division/legal/lawlibrary/Const/NvConst.html
[ut-form]: https://files.tax.utah.gov/tax/forms/drafts/tc-40inst.pdf#page=10
[ut-rate]: https://le.utah.gov/~2026/bills/sbillenr/SB0060.pdf
[ut-review]: https://le.utah.gov/interim/2026/pdf/00003360.pdf
[irs-rp]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[irs-table]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf
[irs-salt]: https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf
[famli-issue]: https://github.com/yuorme/tax-visualizer/issues/545
[co-fixture]: ../../../../tests/us/p6c-w/inputs/2026/west/CO.yaml
[batch2-goldens]: ../../../../tests/us/p414-west/golden-batch2.json
[mt-form]: ../sources/p4-w-mt-2025.txt
[mt-rates]: https://revenue.mt.gov/news/recent-news/HB-337
[mt-2ec]: ../sources/p4-w-mt-2ec.txt
[mt-ptap]: ../sources/p4-w-mt-ptap-2026.txt
[mt-etr]: ../sources/p6cw-mt-etr-2026.txt
[mt-tiers]: ../sources/p6cw-mt-homestead-2026.txt
[wy-application]: ../sources/p4-w-wy-refund-form.txt
[wy-income-table]: ../sources/p4-w-wy-median-income.txt
[wy-caps]: ../sources/p4-w-wy-median-tax.txt
[west-pop]: ../sources/p4-w-population-west.txt
[id-filing-cache]: ../sources/p414-id-who-must-file.txt
[batch1-review]: https://github.com/yuorme/tax-visualizer/pull/542#issuecomment-7397292746
[schedule-projections]: p6b.md
[state-plans]: p545.md
[wa-pension]: ../sources/p545-wa-supplemental-pension.txt
[wa-property-tiers]: ../sources/p4-w-wa-property-2026.txt
[property-relief-issue]: https://github.com/yuorme/tax-visualizer/issues/549
[irs-real-estate]: https://www.irs.gov/instructions/i1040sca
[nm-property-rebate]: ../sources/p4-w-nm-rc.txt
[batch3-goldens]: ../../../../tests/us/p414-west/golden-batch3.json
[co-bluebook]: ../sources/p4-w-co-bluebook.txt
[co-famli]: ../sources/p4-w-co-famli-rate.txt
[hi-form]: ../sources/p4-w-hi-2025.txt
[hi-table]: ../sources/p4-w-hi-2025-tables.txt
[hi-tdi]: ../sources/p4-w-hi-tdi.txt
[nm-form]: ../sources/p4-w-nm-2025.txt
[nm-rates]: ../sources/p4-w-nm-rate-law.txt
[nm-child]: ../sources/p4-w-nm-child.txt
[wa-wage-tax]: ../sources/p4-w-wa-income.txt
[payroll-note]: p7.md
[batch3-review]: https://github.com/yuorme/tax-visualizer/pull/553#issuecomment-7399438518
[irs-dependents]: https://www.irs.gov/publications/p501
[wa-wftc-law]: ../sources/p4-w-wa-wftc-law.txt
[wa-wftc-rule]: ../sources/p4-w-wa-wftc-rule.txt
[hi-food]: ../sources/p4-w-hi-food.txt
[hi-renter]: ../sources/p4-w-hi-schedule-x.txt
[co-occupation]: https://www.denvergov.org/files/assets/public/v/2/finance/documents/treasury/tax-guides/taxguidetopic61_occupationalprivilegetaxes_1.pdf
[irs-occupation]: https://www.irs.gov/pub/irs-prior/p529--2017.pdf#page=5
[irs-employee-deductions]: https://www.irs.gov/publications/p529
[co-eitc]: ../sources/p4-w-co-eitc.txt
[nm-rebate-law]: ../sources/p4-w-nm-rebate-law.txt
[batch4-goldens]: ../../../../tests/us/p414-west/golden-batch4.json
[ak-spending]: ../../../../tests/us/p4-w/inputs/AK-alaska-spending.json
[ak-ce]: ../sources/p4-w-ak-bls-manifest.txt
[ak-income]: ../sources/p4-w-ak-income.txt
[ak-local-sales]: ../sources/p4-w-ak-sales.txt
[ak-sales-rate]: ../sources/p4-w-sales.txt
[ak-pfd]: https://pfd.alaska.gov/Payments/Tax-Information
[ak-housing]: ../../../../tests/us/p4-w/inputs/AK-housing.json
[ak-ui]: ../sources/p4-w-ak-ui-wages.txt
[ak-handbook]: https://labor.alaska.gov/estax/documents/taxbook.pdf#page=22
[ak-fuel]: ../sources/p4-w-ak-fuel.txt
[ak-eia]: ../sources/p4-w-eia-2026.txt
