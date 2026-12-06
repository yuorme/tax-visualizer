# Massachusetts resident dependent care, 2026

Draft Form 1 line 46 and Schedule DI report one refundable child and family credit. Chapter 62 §6(x) fixes the
amount at $440 per qualifying person, with no income limit, spending requirement or count cap. The 2023 law replaced
the former household and expense credits. The 2026 form leaves the multiplier blank for the instructions.
The program marks the form mapping estimated until DOR releases the final instructions. [Forms index][index] ·
[Form 1, lines 3 and 46–48][form] · [Schedule DI][di] · [Statute][law] · [DOR explanation][tir] · [Final check][669]

## Independent household calculations

| Full-year household | Calculation | Expected result |
| --- | --- | --- |
| Head, no wages, age 12, no expenses | One qualifying dependent × $440, even with zero income tax | $440 refund |
| Head, age 12, $3,000 care | At $75,000, $75,001 and $1.2 million the count stays one | $440 at all three incomes |
| Head, $50,000 wages, age 12 during care and 13 in December | Federal $3,000 × 35% = $1,050. MA count is zero | $0 MA |
| Head, $50,000 wages, one capable claimed relative | Age 64 gives zero. At 65 in December, one × $440 | $0 and $440 |
| Joint, $50,000 and $0, no expenses | Newborn with ITIN, incapable dependent, senior and incapable spouse | $1,760 |

The last household counts the senior once even when also incapable. If the spouse fails residence, three × $440
gives $1,320. If the younger adult dependent can also care for themself, two × $440 gives $880. The newborn's
claimed status attests residence since birth. An EITC-only child does not establish dependency on this return.
A person providing more than half their own support cannot qualify as the household's dependent.
[DOR year-end and filing-status tests][credit] · [Custody clarification][custody] · [Shared care contract][federal]

**Fully reimbursed care.** A head with a five-year-old enters $50,000 wages after $7,500 was excluded and $0 net
expenses. Massachusetts retains the $5,000 exclusion. Form 1 wages are $50,000 + ($7,500 − $5,000) = **$52,500**.
The state FICA deduction is capped at $2,000. Personal and dependent exemptions are $6,800 + $1,000. With no
other deductions, taxable income is **$42,700** and schedule tax is 5% × $42,700 = **$2,135**. Line 46 is **$440**.
At exclusions of $4,999 and $5,000, taxable income is $40,200. At $5,001, taxable income is $40,201.
A joint couple with wages of $35,000 and $15,000 shares one ceiling and also adds $2,500. The base calculation
runs in both federal passes and accepts the household declaration or filed federal exclusion.
[DOR TIR 26-4, §70404][conformity] · [DOR §129 limits][fringe] · [Exemptions][exemptions] · [2026 rates][rates]

Form 1 uses the amount **already excluded** under §129. That amount has already passed the federal qualified-expense,
plan and earned-income tests. Applying the state dollar ceiling is sufficient. Federal Form 2441 continues to use
`careEarnedIncomeLimit` for its own expense basis. There is no Massachusetts expense worksheet to run through
those bounds a second time. The income-tax addback is separate from per-worker payroll elections, including
employee-funded versus employer-funded benefits for PFML. [Payroll benefits and wage bases][667] · [PFML wages][pfml]

## Deciding claim facts

The family calculation uses the existing ordinary household support assumptions for a full-year principal home.
A stated housing subsidy or claimable filer can require proof of upkeep for an otherwise positive single or joint
claim. Ordinary head-of-household status attests to paying over half of upkeep. The legacy household contract
cannot record a general upkeep declaration. [Ordinary household assumptions][ordinary] · [TIR 24-4, note 5][tir] ·
[Missing claim facts][707]

An explicit care residence determination supersedes the ordinary month count. A signed §152(e) declaration can
qualify a noncustodial parent with a child under 13, or an older child incapable of self-care. The federal custody
exception alone cannot establish the Massachusetts claim. Permanent disability and inability to care for oneself
are separate facts. A claimed senior can qualify through age alone. A short stay may need confirmation of
year-end household membership. [Statute][law] · [DOR eligibility][credit] · [TIR 24-13][custody] · [Claim facts][707]

Positive federal worksheet lines or a legacy list can identify care without identifying its recipients. A zero
federal credit alone supplies no constraint on the family award. Named recipients with established facts receive
their state calculation. Ambiguous recipient identity, a material conflict in excluded benefits, or a spouse known
only through incapacity months produces a linked coverage error. The draft has one disabled-spouse oval. A claim for
both filers needs confirmation. [Form 1][form] · [Schedule DI][di] · [Missing claim facts][707]

## Golden impact and mutation runs

The separate Massachusetts fixture adds seven income and age cases, four exclusion boundaries and one joint family.
One existing Massachusetts coverage expectation changes in the 51-state fully reimbursed probe. Its $2,500 wage
addition and $440 award are calculated above. No prior monetary expectations move. The original Northeast collector
digest remains pinned, with a separate production digest for the new Massachusetts programs. [Batch issue][669]

The scratch sweep runs the Massachusetts assertions against one changed expression at a time. The first pass
caught 31 of 33 errors. A seven-month case and a saved claim without federal lines exposed the two survivors. The
final sweep caught all 34 mutations, including short residence of a senior dependent. The mutations cover age and
residency comparisons, self-support and dependency, disability, deduplication, spouse and release eligibility,
filed lines, upkeep, refunding beyond tax, invented income or spending limits, and the state and federal
exclusion thresholds.
[Household tests](../../../../tests/us/p669-ma/care.test.ts) · [Golden inputs](../../../../tests/us/p669-ma/golden.json)

[index]: ../sources/p669-ma-form-index.txt
[form]: ../sources/p669-ma-form1.txt
[di]: ../sources/p669-ma-di.txt
[law]: ../sources/p4-ne-fix-ma-credit-law.txt
[tir]: ../sources/p4-ne-ma-child.txt
[credit]: ../sources/p669-ma-family.txt
[custody]: ../sources/p669-ma-custody.txt
[conformity]: ../sources/p4-ne-ma-conformity-2026.txt
[fringe]: ../sources/p669-ma-fringe.txt
[exemptions]: ../sources/p4-ne-ma-exemptions.txt
[rates]: ../sources/p4-ne-ma-rates-2026.txt
[pfml]: ../sources/p4-ne-fix-ma-pfml-wages.txt
[federal]: p661-federal-care.md
[ordinary]: p6c-ne.md#ordinary-assumptions-and-genuine-limits
[667]: https://github.com/yuorme/tax-visualizer/issues/667
[669]: https://github.com/yuorme/tax-visualizer/issues/669
[707]: https://github.com/yuorme/tax-visualizer/issues/707
