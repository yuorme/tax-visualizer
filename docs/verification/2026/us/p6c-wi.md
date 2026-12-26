# Wisconsin resident credits, 2026

The five active entries on Form 1 and Schedule H cover ordinary full-year wage households. The Wisconsin
fixture uses the three income credits and two housing credits from Midwest collector commit
`efff0289f6e0ef995427ae7349f2783f4ba0cbca`. It includes both corrected Schedule H tables.
Form 1 school tables, age tests, medical ratio precision and the cash-gift ceiling come from the Wisconsin
projection at `5280cc7e`. Residence and Pease parameters have individual sources in the fixture. Production
data integration needs these worksheet supplements alongside the collector's programs.

The 61 Wisconsin goldens contain 133 independent monetary expectations. The 59 worksheet cases reuse P5
wage calculations and the Wisconsin P6a base. Each supplies its stated Form 1 standard deduction, pre-credit
liability and federal EITC reference to isolate the credit. An omitted reference line in these examples is zero.
Two complete returns also run the federal election, Wisconsin standard deduction, tax schedule and all
applicable credits using the household's wages, gifts and tax payments.

## Homestead credit

- Lines 7 through 12c start with Wisconsin income after the allowed medical insurance subtraction. Add
  traditional 401(k) deferrals, combine both spouses and subtract $500 per eligible resident dependent.
  With $5,100 and $4,960 in wages and $2,000 after-tax premiums, income is $8,060. A worker with $8,060
  gross and a $500 deferral also has $8,060 of household income after adding the deferral back.
- The claimant must be at least 18. At ages 18 through 61 a nondisabled household needs earned income.
  Age 17 with wages and age 40 without earnings both give zero. At age 62 with zero earnings, $1,460 of
  property tax earns the full $1,168. Assume the eligible spouse claims for the household.
- Line 12b requires federal dependency eligibility and **more than six months** in the homestead.
  Temporary absences count toward occupancy. A short-stay five-year-old, a six-month child and a
  three-month established stepchild leave income at $8,560. Table A gives $45. With $1,460 of tax,
  $1,415 selects $1,132. At seven months, $8,560 less $500 selects $5 in Table A, leaving $1,455
  and a $1,164 credit. A full-year dependent gives the same result.
- A newborn who lived with the filer throughout life meets line 12b, including a birth late enough for
  zero completed months of residence. At three months since birth the award is also $1,164.
  The same rule covers a dependent who died in the year and lived with the claimant throughout life.
  Adoption, placement for adoption or becoming a stepchild qualifies with occupancy from the event
  through year-end. The input has age, relationship and months, but lacks event dates and histories.
  Assume lifetime residence for a qualifying newborn and no such event for an older child. An established
  relationship alone supplies no event date. A timely-ITIN other dependent qualifies on occupancy.
  An EITC-only child without either dependency flag leaves the award at $1,132.
- At income $8,000 the Table A amount is zero. For property taxes of $259, $260, $499, $500, $749 and
  $750, the Table B awards in order are $204, $212, $396, **$404**, $596 and $604. The smallest positive
  whole-dollar excess, $1, gives $10. Zero excess gives zero. At $1,460 the award reaches $1,168.
  At income $24,679, tax of $1,600 is capped at $1,460. Table A subtracts $1,457 and the $3 excess gives
  $10. Income of $24,680 rules out the claim before a housing payment is needed.
- With heat included, $7,300 rent yields $1,460 equivalent tax. At income $8,060 the credit is $1,164.
  A subsidized private renter paying $6,000 personally has $1,200 equivalent tax. At income $8,000
  that row gives $964. The certificate excludes payments from the agency to the landlord. An otherwise
  eligible subsidized renter with only a gross-rent proxy needs the actual tenant payment.

See [Schedule H instructions, pp. 4, 10–17 and 25–26][h] and the [2026 rent certificate][rent].

## School property credit

The homeowner table gives $2 for $1 paid, $14 for $100 and the $300 maximum at $2,500.
Zero rent gives zero. The renter table at $6,000 gives **$145** in the heat-included column and **$182**
when the tenant pays for heat separately. Assume heat included for both Wisconsin housing credits, with
one private taxable principal home and qualifying owner tax paid equal to the annual bill. The $145
also applies to a private subsidized tenant who supplies $6,000 of actual qualifying rent. At $12,500
the table awards $300, of which $100 applies against a $100 liability. Full-year joint filers use the
spouses' combined payments. The $150 separate-return cap applies to the separate state filing status.
The household contract's head-of-household cases assume an unmarried filer. [Form 1 instructions, pp. 18–20][f]

The four table checks use a separate transcription of the ranges and awards on those pages and Schedule H
pp. 25–26. Sort the numeric triples by lower endpoint, omit printed column labels, and retain the terminal
homestead row with the collector's open-ended sentinel. The 100 owner, 125 heat-included renter, 147 Table A
and 148 Table B rows all matched. The tests pin the resulting four hashes and pass overlapping versions of
both homestead tables to the calculator.

## Itemized deduction credit

Form 1 Schedule 1 uses eligible Wisconsin deductions even if the federal return took its standard deduction.
Subtract the actual Wisconsin standard deduction and multiply the positive remainder by 5%. The medical
and gift floors use Form 1 line 3 before the Schedule SB insurance subtraction. For the ordinary wage cases
there is no Part I IRC adjustment. [Form 1, Schedule 1][form] and [instructions, pp. 16–17][f]

- Mortgage interest of $10,000 plus $2,000 gifts less a $5,000 standard deduction gives $350.
  Interest of $4,000 against that standard deduction gives zero. At $40,000 AGI, the 50% cash-gift ceiling
  allows $20,000 of $30,000 gifts, producing $1,000. Wisconsin uses the pre-OBBBA gift rules. [DOR slide 8][update]
- At $40,000 AGI, $6,000 other medical and $2,000 premiums give $5,000 above the 7.5% floor. The
  premium ratio of .2500 removes $1,250 already covered by Schedule SB. The eligible $3,750 gives
  $187.50, rounded to $188. At $2,000 AGI, $464 premiums and $1,136 other medical give $1,450 above
  the $150 floor. The .2900 premium share is exactly $420.50, rounded to $421, leaving $1,029 and a $51
  credit. Binary multiplication rounded down at that intermediate half would incorrectly award $52.
- Schedule I Part II applies the lesser of 3% of excess AGI and 80% of deductions subject to the Pease
  limitation. Medical deductions are protected. Interest and charity retain the same proportion as the
  whole affected pool, which includes deductible property and elected income or sales taxes.
  The taxes themselves earn no Wisconsin credit. [Schedule I, p. 2][i] and [DOR slides 9 and 35][update]
- At $2 million in wages, $10,000 in gifts and $10,000 in deductible sales tax, the 80% limit removes
  $16,000 from $20,000. Only $2,000 of the gifts survives, giving **$100**. At the same AGI, $170,000
  of medical expenses alone exceeds the $150,000 floor by $20,000, giving $1,000.
- At the estimated single threshold the full $10,000 gift earns $500. At $360,750, the $20,000 AGI
  excess cuts the $20,000 pool by $600. The pool comprises $6,000 gifts, $4,000 interest, $7,000 sales
  tax and $3,000 property tax. The retained .9700 gives $5,820 and $3,880 on the two creditable lines,
  for $485. For head-of-household AGI of $384,800 or joint AGI of $418,900 with $10,000 gifts and zero
  tax paid, $10,000 excess AGI removes $300 and yields the same $485.

The [production thresholds and boundary cases](p736-ct-wi.md#schedule-i-boundaries) now use
Wisconsin's 2026 Worksheets A–C. The figures in this section document the frozen December 3
worksheet fixtures only. As of December 3 the 2026 forms index did
not list its supplemental instructions, and the link in Form 1 p. 13 returned HTTP 404. The fixture
therefore marks the indexed thresholds as estimates. Virginia's 2026 draft worksheet publishes the same
pre-TCJA IRC §68 index by status, $340,750 single, $374,800 head, $408,900 joint and $204,450 separate.
The allocation carries forward Wisconsin's four-place retained ratio and rounds mortgage and gifts on
their respective lines.
[2026 forms index][index], [2026 indexed amounts, p. 3][va] and [Wisconsin allocation worksheet, p. 31][prior]

Wisconsin P6a forwards the candidate's uncapped income or sales tax payment to Schedule I, including an
explicit zero. P6c adds the qualifying owner bill once. For older base results without the payment line,
an uncapped federal Schedule A total can supply both taxes. If the cap binds or the federal election is
standard, a missing payment withholds the result only when it can move annual tax by
[more than $15](p736-ct-wi.md#tax-payment-missing-from-a-filed-return).

Both complete returns below are single filers with a $700 exemption and a zero Wisconsin standard deduction.
Form 1 line 12 uses 7.65% of taxable income less $8,422.46. Neither household qualifies for EITC or homestead.
[Form 1 instructions, pp. 15–16 and 44][f]

- **Federal itemizer.** Wages are $640,340. Of $25,000 income tax and $5,000 property tax paid, federal
  Schedule A allows $10,000 after the income phase-down. Wisconsin includes all $30,000 in the pool along
  with $20,000 of gifts. The $299,590 excess over $340,750 gives an $8,988 reduction at 3%, below the
  $40,000 ceiling. Retain .8202 of the gifts ($16,404). Five percent rounds to an **$820** itemized credit.
  Tax on $639,640 is $40,510. After the itemized credit and $300 school credit, net tax is **$39,390**.
  [IRS 2026 SALT correction][salt] and [Wisconsin Schedule I][i]
- **Federal standard deduction.** Wages are $360,340. The filer paid $3,500 income tax and $2,500 property tax
  and gave $4,000 to charity.
  Federal SALT is zero. The $19,590 excess over $340,750 gives a $588 reduction on the $10,000 Wisconsin
  pool. Retain .9412 of the gifts, or $3,765 after rounding. Five percent gives an **$188** credit.
  Tax on $359,640 is $19,090. After the itemized credit and $300 school credit, net tax is **$18,602**.
  [Form 1 instructions, p. 16][f]

## Married couple credit, EITC and return order

Schedule 2 takes 3% of the lesser spouse's qualified taxable earnings, limited to $16,000 of earnings
and a $480 award. With $30,000 and $20,000 the credit is $480. With $40,000 and $10,000 it is $300.
A spouse earning $11,050 gross with a $1,000 deferral has $10,050 of qualified wages. The credit
rounds from $301.50 to $302. On the combined $400 liability example, Schedule 1 first applies $300
on $6,000 of gifts, then the $100 property bill earns $14. Only $86 of the $302 spouse credit fits.
Reversing the input program order yields the same zero net. [Form 1, Schedule 2][form]

Form 1 line 31 uses the supplied federal EITC and its eligible-SSN qualifying children. For zero,
one, two, three and four children, a $1,000 reference yields $0, $40, $110, $340 and $340.
A child with only an ITIN gives zero in the single-child case. One SSN child plus one ITIN child
selects the 4% tier. Two qualifying children and $1,050 of federal credit yield $115.50, rounded to
$116. These are refundable even at zero regular liability. The $100,000 single wage case with
no expenses, tax payments or federal EITC leaves the full $6,000 supplied liability.
[Form 1 instructions, pp. 26–27][f]

## Mutation sweep

Each variant ran through the Wisconsin test file with whole-dollar household inputs. Replacing the
$260–749 bands with a single $1,168 band failed the $500 case. Bypassing Pease failed the $2 million
case. Counting every dependent failed the three-month five-year-old case. Requiring more than six
months for everyone failed the three-month newborn case. Each variant was restored after its run.

[f]: https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf
[form]: https://www.revenue.wi.gov/TaxForms2026/2026-Form1.pdf
[h]: https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleH-Inst.pdf
[i]: https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleI.pdf
[rent]: https://www.revenue.wi.gov/TaxForms2026/2026-RentCertificate.pdf
[update]: https://www.revenue.wi.gov/Documents/2026-Fall-Tax-Update-Practitioners.pdf
[salt]: https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es
[index]: https://www.revenue.wi.gov/Pages/Form/2026Individual.aspx
[va]: https://www.tax.virginia.gov/sites/default/files/taxforms/early-release/2026-individual/instructions/draft-2026-sch-a-instructions-early-release.pdf
[prior]: https://www.revenue.wi.gov/TaxForms2017through2019/2017-Form1-Inst.pdf
