# US visitor answers for 2026

[Issue #1227](https://github.com/yuorme/tax-visualizer/issues/1227) extends the
[typical bill](p1227.md) to other missing answers on the page. The
[question inventory](https://github.com/yuorme/tax-visualizer/issues/1227#issuecomment-8080758208)
counts the first blockers after #1229. Some columns asked multiple questions.

| Question | Usual answer when blank |
| --- | --- |
| Pension classification | Ordinary private pension. No special public, military or railroad exclusion. MI city employer plan, NJ federal taxable amount, HI fully employer funded. No NY disability pay. For monthly payments, count half the year at year-end age 60 and none at 59 unless the birthday is known. |
| Disability, veteran status, survivor benefits, special claims | No. Use the ordinary age route where available. |
| Residence and occupants | Full year, no move, no additional residents. Use a child's own months at home for HI. [Own-child credits](p1230.md) are unchanged. |
| Rental | Taxed private building, no subsidy unless indicated, full qualifying rent, heat included in WI. No rental period before buying a home when none is reported. |
| Owner | Use the resolved bill and shared property value, applying Michigan’s assessment fraction. No NH relief without the town, assessment and share. |
| Prior income and other income | MD uses current wages, pensions and benefits as the prior-income proxy. AZ, PA and OR use the existing worksheet amounts. Additional household receipts are zero. |
| Receipts, payments, advances, certificates and past refunds | Zero or none. No certified care expenses, enhanced provider rating or undocumented local rebate. |

The visitor copy is local to a column. Repricing can expose the next question. Each answer is supplied once.
A state can still need actual information that contradicts the ordinary case. For example, declared Michigan city
investment income needs taxable amounts and exclusions. Eight months at home cannot establish an Oklahoma
child's full-year domicile. Both were incomplete before this change.

## Independent checks

The [visitor tests](../../../../tests/us/p1227/visitor-answers.test.ts) use differences so unrelated levies cancel.

- A single 70-year-old renter earning $20,000 with no rent has no rental award. The
  [food-credit worksheets](p1227.md#claim-payments-and-disclosures) give Idaho $155 for twelve months and Hawaii
  $200 for full-year presence. Entering zero months raises the respective totals by $155 and $200.
- A single 35-year-old Oklahoma renter earns $15,000 with zero other receipts, one exemption and no dependents.
  [Form 538-S](p736-ok.md) gives one × $40 below $20,000. A reported $7,152 federal EITC payment makes receipts
  $22,152. The award falls to zero and tax rises by $40. A partial entry of $1 instead stays below the limit.
  Only the missing Oklahoma receipt gets a zero assumption.
- For the 70-year-old Oklahoma owner with a saved example and an entered $0 bill, no property payment exceeds the
  income share. Form 538-H pays zero. Its eligibility assumption still belongs beside the result.
- A Missouri ordinary pension has zero public, military and railroad allocations. Entering those amounts for
  each earner must reproduce the private-plan estimate. This also checks large joint pensions without running
  the full range of possible allocations.

The launch test removes case answers and example residence, uses Florida as home and Washington for Florida,
and keeps DC withheld. The 256 previously blank published comparisons now have totals. The random test uses
seed 1227 and includes both $0 and $400,000. Editor bindings are exercised by entering and clearing answers,
including zero and negative choices. Publication inputs, evidence, review pins and the launch digests stay fixed.


## Round one checks

The [federal worksheet](https://www.irs.gov/publications/p915) runs before spending and state estimates.
With no repayment, the missing nontaxable amount is gross less the reported or calculated taxable amount.
The draft retains only entered amounts, including zero. For $20,000 pension and $24,000 gross benefits,
half of ($32,000 − $25,000) is $3,500 taxable, leaving $20,500. Joint pension of $30,000 and benefits of
$24,000 and $16,000 give $6,000 + 85% × ($50,000 − $44,000) = $11,100. Allocation by gross gives $6,660 and
$4,440. A filed $7,000 leaves $4,100 for the other recipient.

- [Michigan](p736-mi-mn.md) uses the MI.yaml fraction of 50%. The $180,000 home gives $90,000 under
  the $169,800 ceiling. At age 66 with $20,000 wages, $3,500 − 3.2% × $20,000 exceeds the $1,900 cap.
  The state line falls from $599 to −$1,301 and the total to $3,775.64.
- [New York](https://www.tax.ny.gov/pit/file/information_for_seniors.htm) excludes up to $20,000.
  Six monthly payments at year-end age 60 give $24,000 on a $48,000 annual pension.
  [IT-201](p736-ny.md) falls from $1,997 to $917 and weighted cities from $554.62 to $245.84.
  The $6,134.62 total falls by $1,388.78 to $4,745.84. An entered zero still excludes nothing.
- [Mississippi](p736-ms-la.md) excludes the ordinary pension. An early distribution instead costs
  4% × ($50,000 − $2,300 − $6,000 − $1,500 − $10,000) = $1,208.
  [Oregon](p736-or.md) gives 9% × ($7,500 − ($20,000 − $15,000)) = $225, falling to zero at $22,500.
- [Oklahoma](p736-ok.md) pays $40 on 538-S at zero income plus the $200 cap on 538-H for a $3,000
  bill starting at 65. [Massachusetts](p736-ma-ri.md) caps 25% × $14,400 rent at $2,890 at zero income.
  Subsidized rentals receive zero.
- [Maryland](p736-md.md) at 55 without disability costs round($90 + 4.75% × ($23,425 − $3,000)) = $1,060.
  A qualifying disability excludes the $30,000 pension. At 70, the [RTC-1](https://dat.maryland.gov/realproperty/Pages/Renters%27-Tax-Credits.aspx)
  uses the tenant's $900 monthly payment and $15,000 prior income proxy. The $1,620 rent equivalent less
  $355 exceeds the $1,000 cap. Subsidy status stays entered.
- [North Dakota](p703-nd-retirement.md) in the browser uses the same no-exclusions case as an explicit
  selection. AGI $140,400 less $18,150 and $2,076 leaves $120,174. Federal tax is $17,966 plus 24% of
  $14,474, rounded to $21,440. Subtracting $20,400 benefits leaves $99,774 in ND. The $99,775 midpoint
  gives round(1.95% × ($99,775 − $49,575)) = $979. Add $7,650 payroll for $30,069.
  The [gross-only case](p730.md) gives $11,300 taxable and $1,813 total. The New Mexico child-care
  example uses the same −$5,849 as entering zero other income and no qualifying days.

For property trials with benefits, Montana uses taxable income components from the current federal AGI
as the PTAP income proxy. [Washington](https://app.leg.wa.gov/RCW/default.aspx?cite=84.36.383) adds back
excluded benefits. Each estimate uses the same income in the deduction and credit calculations.
The [seed 1233 generator](../../../../tests/us/p1227/visitor-answers.test.ts) spans ages 18–90, zero to three children,
$0–$250,000 and all three housing cases. The quick regression checks eight households in every published state.

## Round two checks

The visitor enters yearly Social Security separately from a filed statement. The latter still requires a
taxable amount, including an explicit zero. The [joint worksheet](https://www.irs.gov/publications/p915)
combines both earners before rounding. Keep filed shares, reserve the portion left by each reported
nontaxable amount, then split any balance by gross benefits. Stable recipient order breaks ties at a cent.
If reported nontaxable benefits imply repayments, the cap on taxable benefits T with exempt amount E
is T ≤ 0.85 × (T + E), or T ≤ 0.85 × E / 0.15 before rounding. A fractional filed line gets no whole-dollar
rounding allowance. For example, on $0.99 combined benefits, the cap is $0.8415, or at most $0.84 in cents.

- Florida joint renters aged 70 and 71 receive $40,000 pension and $22,000 each in benefits.
  Provisional income is $62,000. Line 6b is $6,000 + 85% × $18,000 = $21,300. Entering $20,000
  nontaxable for one earner leaves $2,000 taxable for that earner and $19,300 for the other.
  Taxable income is $61,300 − $35,500 − $12,000 = $13,800. The
  [joint tax table](https://www.irs.gov/publications/p1040) uses the $13,825 midpoint for **$1,383**.
- With $80,000 pension and $27,624 + $8,292 benefits, the cap is round(85% × $35,916) = $30,529.
  Subtracting $1,244 from $8,292 leaves $7,048, so the other spouse gets $23,481. Taxable income
  is $63,029. The $63,025 midpoint gives $2,480 + 12% × $38,225 = **$7,067**.
  Both orders are tested against these totals and 500 additional seeded worksheet calculations.
- For the 63-year-old owner with a $240,000 home, $25,000 pension and $30,000 benefits, taxable
  benefits are $4,500 + 85% × ($40,000 − $34,000) = $9,600. MT uses $34,600 and WA adds back
  $20,400 for $55,000. The MD subsidized lease test checks the prior income on the first pass.
- A January 1 birthday at year-end age 59 makes July through December eligible for
  [IT-201 line 29](https://www.tax.ny.gov/forms/html-instructions/2026/it/it201i-2026.htm).
  Six monthly payments of $4,000 exceed the $20,000 cap and reproduce the $4,745.84 example above.

### Care estimates

The following examples use renters with no premiums. Entered care facts take precedence. The first
four households pay $850 rent per month and $5,000 for one child.

- [New York](p669-northeast-care.md) at $25,000 wages and age two gives $3,000 × 52.5% = $1,575.
  The NYC credit is round(75% × $1,575) = $1,181. With unknown residence, deduct it within the NYC
  return, including it in the IT-270 calculation. With no remaining city tax, the difference from a known
  nonresident is $1,181 × [8,584,629 / 20,002,427](../sources/p4-ne-ny-population-2025.txt) = **$506.86**.
  A custom city rate replaces the weighted calculation and assumes no NYC claim absent an entry.
- [Arkansas](p763.md#arkansas) at $11,000 wages and age two gives $3,000 × 35% × 20% = $210.
  Ordinary care has no refundable share and the parent owes no state income tax. Certifying all days
  reduces the signed total by **$210**. Louisiana likewise assumes no rating on a missing certificate.
- [Oregon](p669-west-care.md) at $35,000 wages for two people falls between 160% and 170% of $21,640.
  A three-year-old is ordinarily two on January 1. The credit is 47% × $5,000 = **$2,350**.
  An entered January 1 birthday gives 45% × $5,000 = **$2,250**. A newborn's January age is zero.
- [Maryland](p669-dc-md.md) with $50,000 and $4,000 wages and age five deducts $3,000 on line 9.
  With the higher earner paying, the smaller column is min($47,000, $4,000) = $4,000.
  Worksheet 13D therefore allows the **$1,200** cap in either order.
- [Maine](p1052.md) with $11,375 and $37,508 wages, $650 monthly rent and children aged 11, 5, 2 and 0
  has $7,623 + $3,543 of care. The $6,000 federal ceiling at 35% gives $2,100 before the tax limit.
  The $48,883 − $32,200 = $16,683 taxable income row limits the credit to $1,668.
  Regular care gives **$417** at 25% and all Star 5 gives **$834** at 50%. The visitor uses regular care
  directly. A filed claim with no provider statement retains the split search.

The Maine timing case leaves premiums, spending and driving blank. With those inputs the missing
provider split used to trigger the long election search. Restoring that search in a scratch copy
took 5.65 seconds and failed the 150 ms regression. The direct estimate matched entering $0 Star 5.

Seed `0x1233cafe` covered 300 households across the 50 published states, including 65 with care
expenses, 43 with a January 1 birthday and 87 couples with partly blank benefit statements.
All 15,000 estimates had totals. Against `5008fd5b`, all 1,244 previously complete published totals
matched and all 1,530 launch digests, explicit results and default results matched.
