# US visitor answers for 2026

[Issue #1227](https://github.com/yuorme/tax-visualizer/issues/1227) extends the
[typical bill](p1227.md) to other missing answers on the page. The
[question inventory](https://github.com/yuorme/tax-visualizer/issues/1227#issuecomment-8080758208)
counts the first blockers after #1229. Some columns asked multiple questions.

| Question | Usual answer when blank |
| --- | --- |
| Pension classification | Ordinary private pension. No special public, military or railroad exclusion. MI city employer plan, NJ federal taxable amount, HI fully employer funded. No NY disability pay or known payment after the qualifying birthday in a partial year. |
| Disability, veteran status, survivor benefits, special claims | No. Use the ordinary age route where available. |
| Residence and occupants | Full year, no move, no additional residents. Use a child's own months at home for HI. [Own-child credits](p1230.md) are unchanged. |
| Rental | Taxed private building, no subsidy unless indicated, full qualifying rent, heat included in WI. No rental period before buying a home when none is reported. |
| Owner | Use the resolved bill and shared property value for eligible charges and assessments. No NH relief without the town, assessment and share. |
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
