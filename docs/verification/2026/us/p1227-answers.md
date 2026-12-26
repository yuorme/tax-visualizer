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
The [seed 1233 generator](../../../../tests/us/p1227/ordinary.ts) spans ages 18–90, zero to three children,
$0–$250,000 and all three housing cases. The quick regression checks eight households in every published state.
