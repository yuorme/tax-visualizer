# Iowa and North Dakota resident calculations for 2026

## Iowa school and emergency medical services surtaxes

IA 1040 line 19 multiplies line 18 by the combined school and EMS rate at the year-end residence. Line 18
already includes the low-income reduction and nonrefundable credits. Refundable EITC comes later.
At $9,000 of wages the return gives zero on line 18, so every district gives zero on line 19.
With $20,000 of wages and one qualifying child, $148 of ordinary tax less $80 of exemption credits leaves $68.
The $664 Iowa EITC makes the state income line negative, but the surtax still applies to $68.
[IA 1040 lines 16–20, pp. 41–42](../sources/p608-ia-return.txt)

The state estimate represents a resident drawn from the collector's 3,238,387-person population. Group the
area counts by the certified school rate and the carried EMS rate. For each pair, round the tax on the combined
rate to whole dollars before weighting. Attribute the rounded school-only amount to school and the difference
to EMS. For example, $50 on line 18 at a 1% rate gives $1. Entered effective gross rates keep their units.
With an entered school payment, price the remaining EMS component at its standalone rate.
[IA rounding instructions, p. 1](../sources/p4-mw-ia-book.txt) ·
[Certified school rates](../sources/p4-mw-r1-ia-certified-schools.txt) ·
[EMS table](../sources/p4-mw-ia-local-columns.txt)

The independent calculation joined each collector levy ID to its statutory percentage and worked area by area.
The $75,000 single worker has $58,900 taxable, $2,238 gross tax and a $40 personal credit. Weighting the filed
tax on $2,198 gives $72.3615065 school and $0.4301716 EMS. For the owner golden, $100,000 of federal income
less $18,000 interest and $4,909 of property tax gives preliminary line 18 of $2,889 after the $40 credit.
Line 19 averages $95.60162575, giving a Schedule A income-tax payment of $2,984.60162575. Federal taxable
income is $74,106.25 and federal tax remains $11,020. Final Iowa line 18 is $2,776, so the final local lines
total $91.92407918. Yearly tax moves from $28,005.71 to $27,999.69. The joint renter uses the standard
deduction in both passes. Its $2,266 base gives $75.00488330 local tax and $15,666.80 yearly, formerly $15,692.66.

### Schedule A payment after the Iowa EITC

The IA 1040 adds line 19 to line 18, then applies the refundable credits, including the Iowa EITC on line 25.
For each rate pair, the payment is the positive balance after credits, or zero. Weight those payments by residents.
At $20,000 of wages, the $664 credit covers the $68 base and the surtax in every district. The estimated payment
falls from $2.22 to $0. The $75,000 worker and the two household examples above have no Iowa EITC.
[IA 1040 lines 18–34](https://revenue.iowa.gov/media/4400/download#page=3) ·
[Iowa instructions for lines 19 and 25](../sources/p4-mw-ia-book.txt)

The head-of-household owner has one 17-year-old dependent, $19,700 mortgage interest and $4,500 property tax.
At $35,500 wages, line 18 is round(($35,500 − $24,200) × 3.8%) − $120 = $309. The Iowa EITC is
round($2,568 × 15%) = $385. Even the highest combined rate, 20%, adds only $62, so the payment falls from
$10.17 to $0. Federal taxable income rises from $11,289.83 to $11,300, crossing a tax-table boundary.
Regular federal tax rises from $1,128 to $1,133. After the $500 dependent credit and $2,568 federal EITC,
federal tax is −$1,935. Add $2,715.75 FICA, $4,500 property tax, −$76 Iowa tax and $10.17 average surtax
to get **$5,214.92** yearly, up from **$5,209.92**.

At $36,000 wages, line 18 is round($11,800 × 3.8%) − $120 = $328. The $373 Iowa EITC
(15% of $2,488, rounded) leaves $45 to offset surtax. Only districts with rounded surtax above $45 collect
a payment. Summing their positive balances times residents gives $432,717 / 3,238,387 = $0.133621 per resident,
down from $10.837840. Flooring only after averaging would give $0. Federal taxable income is $11,799.866379,
and regular tax is $1,178. Yearly tax is $1,178 − $500 − $2,488 + $2,754 + $4,500 − $45 + $10.837840 = $5,409.84.

### Schedule A payments at federal tax-table boundaries

For a single 40-year-old owner with $36,864 wages, the medical deduction is
$2,766 − 7.5% × $36,864 = $1.20. Subtract $9,364 mortgage interest, $7,500 property tax and the $1.20 from
wages to get $19,998.80 before deducting Iowa income tax. Preliminary line 18 is
round($19,998.80 × 3.8%) − $40 = $720. Both local rates are entered, so every resident owes the same payment.
The school override is $36,864 × 0.078125% = $28.80 and the county override is zero. Schedule A line 5a is
$748.80. Federal taxable income is exactly $19,250. The single column charges $2,065 at that lower endpoint
and $2,059 in the preceding row. Final Iowa tax is round($19,250 × 3.8%) − $40 = $692.
Yearly tax is $2,065 + $692 + $28.80 + $7,500 + 7.65% × $36,864 = **$13,105.90** to cents.
[2026 IRS tax table, p. 4](https://www.irs.gov/pub/irs-prior/p1040--2026.pdf#page=4) ·
[Schedule A instructions, lines 4 and 5a](https://www.irs.gov/instructions/i1040sca)

At $45,600 wages with $20,350 interest and $4,500 property tax, preliminary taxable income is $20,750.
Line 18 is round($20,750 × 3.8%) − $40 = $749. For the default school rate, summing each district's
whole-dollar school tax on $749 times its residents gives $79,392,113 / 3,238,387. Add the entered county
tax of $45,600 × 0.058079071084446175% = $26.4840564145074558 and the $749. The payment is
$800.000000000002333… and taxable income is just below $19,950. The single column charges $2,143 there and
$2,149 at $19,950. Final Iowa tax is $718, giving $76,460,372 / 3,238,387 of school tax.
Adding federal, Iowa, school and county tax, $4,500 property tax and $3,488.40 FICA gives **$10,899.49**.
[2026 IRS tax table, p. 4](https://www.irs.gov/pub/irs-prior/p1040--2026.pdf#page=4)

The $36,000 head-of-household example also tests a partial refund with a county override of 0.00625% ($2.25).
The $45 credit left after line 18 covers the first $2 of county tax and up to $43 of school tax. Districts
charging at least $43 of school tax have 39,073 residents, including 4,108 at exactly $43. All 39,073 still
owe the $0.25. Their whole-dollar balances sum to $502,638, giving ($502,638 + 39,073 × $0.25) / 3,238,387
= $0.15822885 per resident. This keeps the per-district refund floor and the precision of the entered rate.

## Iowa retirement income and separate filing

The pension entry is per recipient and represents a fully federally taxable periodic qualified-plan payment
without an early-distribution penalty. At $50,000 wages plus $10,000 pension, federal AGI is $60,000 and
earned income is $50,000. At age 54, Iowa tax is round(($60,000 − $16,100) × 3.8%) − $40 = $1,628.
At age 55 by December 31, Iowa subtracts $10,000 before applying the same deduction and rate, yielding $1,248.
On a joint return with ages 54 and 55, each receiving $30,000 wages, only the older recipient's $10,000
qualifying pension is excluded. The younger recipient's $6,000 stays in Iowa income. Tax is
round(($66,000 − $32,200) × 3.8%) − $80 = $1,204.
[Schedule 1 line 7](../sources/p414-ia-schedule1.txt) · [Retirement guidance](../sources/p414-ia-retirement.txt)

When both spouses qualify (ages 55 and 56), the full $10,000 + $6,000 leaves Iowa income.
Joint Iowa tax is round(($76,000 − $16,000 − $32,200) × 3.8%) − $80 = **$976**.
The obsolete $12,000 cap would leave $31,800 taxable and charge $1,128.
[Iowa retirement guidance](../sources/p414-ia-retirement.txt)

Iowa Code §422.7(19)(a), (c) also covers disabled recipients and survivors. For a recipient under 55 who
does not qualify by disability, classify each taxable periodic survivor payment already included in federal
pension income. A surviving spouse or a survivor with an insurable interest can exclude the portion received
because of the death if the decedent would have qualified by age or disability in the tax year. A surviving
spouse receiving a pension under §97B.49B, §97B.49C or chapters 97A, 410 or 411 can also qualify when the
decedent did not meet either condition. Omitted facts describe an ordinary personal pension.
[2026 Iowa Code §422.7(19), pp. 6–7](../sources/p4-mw-r1-ia-health-law.txt)

At age 54 with $50,000 wages and a $10,000 taxable pension from a qualifying deceased spouse, federal AGI
is $60,000. Iowa tax is round(($60,000 − $10,000 − $16,100) × 3.8%) − $40 = **$1,248**, down from $1,628.
If $4,000 of the $10,000 qualifies, taxable income is $39,900 and tax is round($1,516.20) − $40 = **$1,476**.
If neither the decedent nor the survivor qualifies, the $10,000 stays in income and tax is $1,628.
A disabled recipient excludes the full $10,000 once even when $4,000 is also eligible as a survivor payment.
At the same wages and age, disability alone also excludes a $10,000 personal pension. With no survivor
payments the state still charges round($33,900 × 3.8%) − $40 = **$1,248**.
Two eligible amounts of $6,000.25 and $3,999.25 give $9,999.50, rounded once to $10,000 on Schedule 1.
The eligibility changes cover the existing periodic qualified-plan pension input for 2026.
[Schedule 1 line 7](../sources/p414-ia-schedule1.txt)

A single 55-year-old with $19,000 wages and $999.99 of pension has $19,999.99 of spending-table income.
For a family of one, the IRS cell is $401. At exactly $20,000 the cell is $551. Divide each by the table's 6%
heading rate to recover spending, then multiply by Iowa's 6.94% combined rate. Sales tax to cents goes from
$463.82 to **$637.32** with the last cent of pension.
[Iowa spending cells and sales rates](../../../../data/us/2026/midwest/IA.yaml)

Pensions count for AGI, including the spending-table income lookup. Earned-income credits and FICA use wages.
With $1,800 deferrals per spouse and one $1,000 distribution, Form 8880 reduces both contributions to $800.
At $57,400 joint AGI, 10% gives $160. With only a $10,000 pension, both EITC and the earned-income ACTC are zero.
Federal senior income returns remain outside the shared working-age model.
[Form 8880, lines 3–6](../sources/p608-federal-8880.txt) ·
[Schedule 8812](../sources/p4-fed-irs-8812-instructions.txt)

#### Taxable survivor payments and Form 8880

For a single 54-year-old, $24,000 wages less a $2,000 traditional 401(k) deferral plus $2,000 of taxable
periodic payments gives $24,000 federal AGI. The $16,100 standard deduction leaves $7,900. The federal tax
table row starting at $7,900 gives $793. A nonspouse beneficiary excludes distributions from an inherited IRA
(including an individual retirement annuity) from Form 8880 line 4. The $2,000 deferral earns 50%, limited
to $793 of liability, leaving **$0 federal income tax**. A spouse's inherited IRA or a nonspouse's ordinary
employer-plan pension enters line 4, leaving **$793 federal tax**. With $1,000 inherited from the parent and
$1,000 of personal pension, the credit is $500 and federal tax is **$293**. Joint filers with $1,800 deferrals
each, $57,400 AGI, $600 from a parent's IRA and $400 of ordinary pension get 10% × 2 × ($1,800 − $400) = **$280**.
A legacy nonspouse payment of unknown account type needs classification only if it changes the limited credit.
[Form 8880, lines 4–12](../sources/p608-federal-8880.txt) · [Missing account type](https://github.com/yuorme/tax-visualizer/issues/682)

The full taxable payment stays in federal AGI, AMT and the spending-table income measure. FICA uses covered wages
($24,000 × 6.2% = $1,488 employee Social Security), and EITC and the earned-income ACTC use $22,000 of income
wages. Form 8880's contribution cap, rate, joint columns and liability limit use the existing federal schedule.
Iowa independently tests the recipient and decedent for Schedule 1. A parent's ineligible age and disability
can reduce Iowa's exclusion to zero while leaving the $793 federal credit intact.
[Iowa Code §422.7(19)](../sources/p4-mw-r1-ia-health-law.txt) ·
[Form 8880 instructions](../sources/p608-federal-8880.txt)

Ohio requires its own attestation that the entire pension is ordinary taxable private income. Ohio plan terms
govern any survivor deduction. An Iowa survivor designation alone supplies neither that attestation nor an Ohio
retirement-credit amount. With the ordinary-income attestation and zero received on account of retirement,
the single Ohio case retains $24,000 in Ohio AGI. Ohio uses taxable pension income for joint-credit eligibility,
traditional school districts and municipalities that use Ohio AGI, subject to their own deductions. The
earned-income school and municipal wage bases use wages. Other states retain their pension coverage gaps.
Iowa's annual-return estimate awaits the final 2026 instructions.
[Ohio plan classification](https://codes.ohio.gov/ohio-administrative-code/rule-5703-7-08) ·
[Iowa final-return verification](https://github.com/yuorme/tax-visualizer/issues/681)

Iowa requires the federal filing status. The filing-unit contract allows single, head of household and married joint.
It cannot represent a separate filer and the other spouse's income. The source and rejection probe therefore pin
the inclusive $9,000 filer and $13,500 combined ceilings and the dependent disqualification. At $9,000 + $4,500
both ceilings pass. One additional dollar on either side can break eligibility.
[IA 1040 line 4, filing status 3](../sources/p600-ia-taxable-income.txt) ·
[Separate-filing coverage](https://github.com/yuorme/tax-visualizer/issues/677)

## North Dakota property relief

The optional claim carries the separate property application's facts. Adjusted household income includes the
applicable spouse and dependents for the income period on the application, after allowable medical deductions.
The applicant's claim-year age or permanent and total disability establishes the demographic test. The claim
can describe a senior's property worksheet while the income-return model still covers working-age filers.
Owner cases assume a full-year eligible homestead held by the applicant or jointly with their spouse, without
competing veterans relief. Enter the actual property bill before these credits and mark it as pre-relief.
An already-relieved bill is used as paid. An omitted application preserves the existing default estimate.
[Homestead instructions, pp. 1–4](../sources/p414-nd-homestead.txt)

At income of $40,000 and $20,000 taxable assessed value, the 100% reduction stops at $9,000.
At 200 mills the tax saving is $9,000 × 200 / 1,000 = $1,800. The approved primary-residence credit reduces
the remaining $2,200 on a $4,000 bill by $1,600. Schedule A therefore uses $600. At $40,001 income the 50%
tier stops at $4,500, saving $900 before the primary-residence credit. The partial tier includes $70,000.
For $8,001 of taxable value, round half of that value to $4,001 before applying the mills, yielding $800.20.
The primary credit alone can cover the full tax on a $1,500 bill. Credit amounts reduce the property line.
Only net property tax paid reaches the federal deduction.
[Assessment examples, pp. 4–6](../sources/p414-nd-homestead.txt) · [Mill conversion](../sources/p608-nd-mills.txt) ·
[Primary-residence approval and priority](../sources/p414-nd-primary-residence.txt)

For renters, enter annual eligible rent on taxable housing after removing utilities, furniture and federal
subsidies. The Commissioner's example gives $9,600 × 20% − $35,000 × 4% = $520. A $7,000 rent gives zero,
$7,001 gives a positive excess of $0.20 and a $5 award, and $10,000 reaches $600. The model keeps fractional
refunds to cents. This separate payment reduces yearly burden and leaves the ND-1 payment for Schedule A intact.
[Renter instructions and worked example, p. 7](../sources/p414-nd-homestead.txt)

### Early payment, leased lots and the ND-1 breakdown

For a pre-relief bill, enter the eligible annual tax before homestead relief, the early-payment discount and
the primary-residence credit (PRC). Exclude special assessments. Set `paidInFullByDiscountDeadline` when the
full payment qualifies for the county discount. The ordinary real estate deadline is February 15, subject
to the applicable extensions. Mobile homes can also qualify within 30 days of purchase or moving into the state.
For a bill entered as already relieved, enter the amount actually paid after all credits and discounts.
[Real estate, §57-20-09](../sources/p649-nd-early-payment.txt) ·
[Mobile homes, §57-55-03](../sources/p649-nd-mobile-home.txt)

The mobile home's $20,000 taxable valuation at 200 mills gives a $4,000 gross bill. Homestead relief
is capped at $9,000 of valuation, saving $1,800 and leaving $2,200 of general tax. Early payment saves
$2,200 × 5% = $110 before the $1,600 PRC. The owner pays **$490**, or $600 without the discount.
At 200.1 mills a $19,990 taxable valuation gives $3,999.999, billed as $4,000. Homestead relief saves
$1,800.90. The $109.955 discount rounds to $109.96 at bill precision,
leaving $489.14. With only the PRC and discount, bills of $1,684.21 and $1,684.22 both earn $84.21 off.
The PRC covers all the first bill's balance and leaves one cent on the second.

Guideline item 42 lets a mobile-home owner apply separately for the home and for qualifying rented land.
Enter the PRC approved for the bill year. The regular 2026 application for a mobile home on leased land
applies to 2027, while the earlier special application could cover 2026. Enter the lot applicant's own rent,
income and eligibility facts. At $9,600 eligible lot rent and $35,000 income, the separate $520 refund
brings the $490 payment to **−$30** on the property line. Schedule A still uses $490 and ND-1 still owes $0
on $30,000 wages. Entering the $490 as already paid gives the same result. With only a $1,500 bill and an
approved PRC, both property and state income tax are $0. The old breakdown showed $1,500 and −$1,500.
[Guideline items 42, 45–46](../sources/p414-nd-homestead.txt) · [PRC timing](../sources/p414-nd-primary-residence.txt)

An applicant aged 65 on a property worksheet can belong to a household with a working-age income filer.
An income filer who has attained 65 needs federal senior deductions before ND-1 can use federal taxable income.
The 2026 federal instructions include those born January 1, 1962. For either spouse with calendar age 64
and a January 1 birthday, the provisional federal return reports #672 at `filingUnit.adults.age`.
Every deduction election stops there, before ND-1 receives federal taxable income.
[Federal 1040-ES, pp. 1–3](../sources/p4-fed-irs-estimated-tax.txt) ·
[Federal senior deductions #672](https://github.com/yuorme/tax-visualizer/issues/672) ·
[Senior ND-1 follow-up #673](https://github.com/yuorme/tax-visualizer/issues/673)

Property applications are priced independently of ND-1. In the joint $30,000 wage household the ordinary
age-64 spouse is within income-return coverage. A January 1 birthday at calendar age 64 gives attained age 65,
so income coverage is incomplete. The $1,500 approved PRC still clears the property bill. With zero spending
and miles the known subtotal is $30,000 × (6.2% + 1.45%) = **$2,295**. For the leased-lot example it is
$2,295 + $490 − $520 = **$2,265**. Calendar age 65 already exceeds the shared filing-input limit, so the
North Dakota age check raises #673 at the individual spouse's age field on entry.
The property applicant's age is independent of the filing adults' ages.

Without PRC approval, a $4,000 bill with no homestead reduction earns a $200 discount and costs **$3,800**.
With $1,800 of homestead relief the discount is $110, leaving **$2,090** paid. The separate $520 lot refund
brings the property line to **$1,570**. With the PRC approved, a nondisabled lot applicant aged 64 receives
no refund, leaving **$490** on that line. A permanently and totally disabled lot applicant of the same age
qualifies for the $520 refund, leaving **−$30**. Without other relief, 5% of a $0.70 bill is exactly
$0.035. The county discount rounds to $0.04, leaving **$0.66** paid. A qualifying applicant with $40,000 income receives
$9,600 × 20% − $40,000 × 4% = $320 even when the homestead applicant's income is $35,000.
The original program accepts its original applications. A claim for either new benefit requires v2.
[Discount ordering](../sources/p649-nd-early-payment.txt) · [Separate applications](../sources/p414-nd-homestead.txt)

### Mutation runs for #649

Each mutation ran alone against the production household tests with the Iowa and North Dakota columns.
Omitting pension from the spending lookup gave $463.82 at the $20,000 boundary. Restoring the joint cap
excluded $12,000 on the two-recipient return. Both failed their new Iowa assertions.

The North Dakota tests failed independently when the discount was omitted or applied after the PRC, the
lot refund was dropped or deducted on Schedule A, the old income-tax breakdown was restored, or the senior
coverage check was removed. All eight mutations failed assertions. The restored rules passed the same file.

The review-fix sweep killed 17 further mutations. The senior fixtures caught restoring the gross bill
and removing either age gate. The separate owner and lot applications caught conditioning either benefit
on PRC approval, bypassing lot eligibility, and borrowing either the homestead applicant or just their
income. The legacy-program fixture caught routing the original ID to v2.

The Iowa fixtures caught dropping survivor or disability eligibility, widening or removing the public-safety
spouse exception, excluding an entire mixed pension, accepting excessive survivor payments and rounding
each payment separately. Restoring the closed tracker link failed the separate-filing pin. All 51 focused
household tests and the separate-filing pin passed with the production rules.

In round two, seven Form 8880 mutations failed assertions. The tests caught counting the parent's inherited
IRA, exempting a spouse's IRA or an employer plan, exempting a whole mixed pension, using Iowa eligibility on
line 4, reducing only one joint column, and silently counting an unclassified account. Requiring a survivor
payment for Iowa disability failed at $1,628 versus $1,248. Removing the Iowa estimate's tracker failed its
evidence test. Ignoring disability on the leased lot lost $520. Binary half-cent rounding left $0.67 due
versus $0.66. Restoring the $10,000 valuation failed the gross-levy assertion independently for the ordinary
and senior mobile-home cases. All 13 mutations failed. Restoring production passed all 62 household tests
and the carry-forward evidence test.
