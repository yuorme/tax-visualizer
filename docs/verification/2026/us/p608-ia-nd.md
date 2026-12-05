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

## Iowa retirement income and separate filing

The pension entry is per recipient and represents a fully federally taxable periodic qualified-plan payment
without an early-distribution penalty. At $50,000 wages plus $10,000 pension, federal AGI is $60,000 and
earned income is $50,000. At age 54, Iowa tax is round(($60,000 − $16,100) × 3.8%) − $40 = $1,628.
At age 55 by December 31, Iowa subtracts $10,000 before applying the same deduction and rate, yielding $1,248.
On a joint return with ages 54 and 55, each receiving $30,000 wages, only the older recipient's $10,000
qualifying pension is excluded. The younger recipient's $6,000 stays in Iowa income. Tax is
round(($66,000 − $32,200) × 3.8%) − $80 = $1,204.
[Schedule 1 line 7](../sources/p414-ia-schedule1.txt) · [Retirement guidance](../sources/p414-ia-retirement.txt)

Pensions count for AGI, including the spending-table income lookup. Earned-income credits and FICA use wages.
With $1,800 deferrals per spouse and one $1,000 distribution, Form 8880 reduces both contributions to $800.
At $57,400 joint AGI, 10% gives $160. With only a $10,000 pension, both EITC and the earned-income ACTC are zero.
Other states' pension treatment, disability/survivor exclusions and federal senior returns remain outside this pass.
[Form 8880, lines 3–6](../sources/p608-federal-8880.txt) ·
[Schedule 8812](../sources/p4-fed-irs-8812-instructions.txt)

Iowa requires the federal filing status. The filing-unit contract allows single, head of household and married joint.
It cannot represent a separate filer and the other spouse's income. The source and rejection probe therefore pin
the inclusive $9,000 filer and $13,500 combined ceilings and the dependent disqualification. At $9,000 + $4,500
both ceilings pass. One additional dollar on either side can break eligibility.
[IA 1040 line 4, filing status 3](../sources/p600-ia-taxable-income.txt) ·
[Separate-filing coverage tracked in #608](https://github.com/yuorme/tax-visualizer/issues/608)

## North Dakota property relief

The optional claim carries the separate property application's facts. Adjusted household income includes the
applicable spouse and dependents for the income period on the application, after allowable medical deductions.
The applicant's claim-year age or permanent and total disability establishes the demographic test. The claim
can describe a senior's property worksheet while the income-return model still covers working-age filers.
Owner cases assume a full-year eligible homestead held by the applicant or jointly with their spouse, without
competing veterans relief. Enter the actual property bill before these credits and mark it as pre-relief.
An already-relieved bill is used as paid. An omitted application preserves the existing default estimate.
[Homestead instructions, pp. 1–4](../sources/p414-nd-homestead.txt)

At income of $40,000 and $10,000 taxable assessed value, the 100% reduction stops at $9,000.
At 200 mills the tax saving is $9,000 × 200 / 1,000 = $1,800. The approved primary-residence credit reduces
the remaining $2,200 on a $4,000 bill by $1,600. Schedule A therefore uses $600. At $40,001 income the 50%
tier stops at $4,500, saving $900 before the primary-residence credit. The partial tier includes $70,000.
For $8,001 of taxable value, round half of that value to $4,001 before applying the mills, yielding $800.20.
The primary credit alone can cover the full tax on a $1,500 bill. Credit amounts appear once in the household
ledger as separate benefits against the gross bill. Only net property tax reaches the federal deduction.
[Assessment examples, pp. 4–6](../sources/p414-nd-homestead.txt) · [Mill conversion](../sources/p608-nd-mills.txt) ·
[Primary-residence approval and priority](../sources/p414-nd-primary-residence.txt)

For renters, enter annual eligible rent on taxable housing after removing utilities, furniture and federal
subsidies. The Commissioner's example gives $9,600 × 20% − $35,000 × 4% = $520. A $7,000 rent gives zero,
$7,001 gives a positive excess of $0.20 and a $5 award, and $10,000 reaches $600. The model keeps fractional
refunds to cents. This separate payment reduces yearly burden and leaves the ND-1 payment for Schedule A intact.
[Renter instructions and worked example, p. 7](../sources/p414-nd-homestead.txt)
