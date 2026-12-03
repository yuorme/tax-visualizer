# Arkansas resident credits for 2026

[Issue #485] restores the Arkansas part of [#483] from `18e7b3b`. The 25 original Arkansas cases retain
all 79 expected values. Five new credit cases and nine returns through the schedule and credit stages bring
the total to 39 numeric cases with 164 expected values. Both cross-stage coverage gaps also have an itemized
return expectation. A separate calculation checked all 166 numbers using printed table rows, worksheet bands,
integer mills for ordinary bracket tax and half-up whole-dollar entries.

## Inputs and coverage

The credit fixture is the original Arkansas projection from `18e7b3b:tests/us/p6c-sc/inputs/2026/south-central/AR.yaml`.
It retains the income and housing programs from [collector #443], commit `89bcccff`,
`data/us/2026/south-central/AR.yaml`. The additional worksheet supplies its one supplement,
`joint-multiplier = 2`. The collector will need that field for production integration. The tests validate the
projection together with the existing P6b Arkansas schedule, and reuse the P6c-sc federal wage inputs.

P6c uses the state filing status and adult IDs selected by P6a. The cross-stage tests supply those bases directly.
For status 4 the caller binds the actual P6a/P6b objects for both columns, from one candidate on one return, before
calculating either column. The factory snapshots the selected pairs, checks their identities, deduction election and
partition of adults, and propagates supplied upstream evidence to components reading the group. Federal joint status
and each selected state status remain available independently. A missing spouse column or missing line 28 yields a gap.

The [resident instructions], pp. 9 and 12, set the dependent rules. For the ordinary wage household, CTC or
other-dependent qualification attests to a claimed dependent, including otherwise unrepresented support and income
facts. EITC alone cannot establish the claim. A claimed child or stepchild born during the year counts without a
minimum number of months. A foster child must be a full-year household member. Short residence for a foster newborn
leaves birth-year eligibility unresolved. For a partial-year household member coded `other`, the actual relationship
could independently qualify. Both unresolved cases give a gap.

P6b uses the number of listed dependents to choose between the low-income tables. When it selects a two-plus
table for a standard-deduction joint or head return but line 7B has fewer claims, P6c reports a schedule gap.
For example, adding a released EITC-only child to the $28,000 one-child return selects the two-plus table's
zero-tax row. The applicable zero-or-one table still gives $420 before credits. A $22,000 head return with one
claimed child and one EITC-only child also gets a gap until P6b selects the table from state-qualified dependents
in [#500]. With $6,000 itemized, the same two households owe $255 and $111, respectively. Ordinary schedule tax
is $462 at the $22,050 midpoint for the couple and $258 at the $16,050 midpoint for the head. Both claim $87 on
line 34. Line 36 gives the couple $120 and the head $60.

Line 7B requests an SSN and p. 9 imposes a foreign-dependent rule. The household's ITIN flag cannot establish
those facts. A claimed ITIN dependent gives a gap even when a sibling has an eligible SSN. For the ordinary SSN
household the qualification flags attest to the unrepresented facts. Adults are under 65 in the household contract.
Dependent-care expenses and the narrow credits flagged in the collector inventory are outside launch coverage.

## Recalculation

- **Personal credit.** [AR1000F], lines 7A–C and 34, and the [2026 estimated worksheet] give $29 per adult and
  claimed dependent, with an extra box for a head of household. A joint couple with two dependents has four boxes,
  or $116. Starting dependent credits on the primary column is a bookkeeping convention for the single return.
- **Additional credit.** On printed p. 21 of the [resident instructions], the whole-dollar line 28 amount earns $60
  through $26,500. Each successive $100 band reduces the award by $5, through $27,600, then the award is zero.
  Status 2 doubles the joint lookup. Status 4 adds the spouses' individual lookups. The cases cover every band and
  the $26,500.49/$26,500.50 boundary ($60/$55). The lookup compares whole dollars and transfers use integer cents.
- **Low-income table.** For status 2, one dependent and $28,000 wages, the standard-deduction base is $23,060.
  The table already includes the deduction, so line 27 is zero and line 28 is $28,000. The $27,901–$28,000 row
  on printed p. 25 gives $420. Three boxes give $87 and the additional worksheet gives zero. Line 38 is **$333**.
  With two claimed SSN children and $30,000 wages, the two-plus row for $29,901–$30,000 gives $132. Four boxes
  give $116 and line 36 gives zero, leaving **$16**. For a head with one claimed child and $22,000 wages, the row
  for $21,901–$22,000 on printed p. 24 gives $171. Three boxes give $87 and line 36 gives $60, leaving **$24**.
- **Itemized ordinary schedule.** A joint household earning $33,000 can elect $6,000 of itemized deductions
  over its $4,940 standard deduction. Line 28 is $27,000. The $27,050 midpoint gives
  $112 + $144 + $353.60 + $24.05 = $633.65, rounded to $634. Three boxes give $87. The additional worksheet
  doubles $35 to $70, leaving **$477**.
- **Combined cap.** For wages $3,470/$42,470, the standard deduction of $2,470 each gives taxable incomes
  $1,000/$40,000. [Act 2] and P6b's carried [midpoint convention] give zero and
  $112 + $144 + $353.60 + $505.05 = $1,114.65, rounded to $1,115. Lines 30–38 combine the taxes before
  the credits. Four boxes give $116 and the two worksheet entries give $60 + $0. The return owes **$939**
  whichever spouse earned the higher wage. With $89/$1,115 in taxes, the personal entries of $87/$29 leave
  $2/$1,086. The lower earner uses $2 of the $60 worksheet credit and transfers $58. The return owes $1,028.
- **Exhausted liability.** With $89 of tax each, four boxes leave $62 of combined liability.
  Only $62 of the $120 worksheet entitlement is usable. With $39/$1,115 in taxes, $48 of the primary's $87
  personal credit moves first. All $60 of the additional credit then moves, leaving $978.

The annual low-income table and additional-credit bands carry 2025 evidence into the 2026 projection.
The 2026 standard deduction and personal credits use published 2026 amounts. Ordinary midpoints below the
published P6b transition remain an annual-table estimate. Calculation details and sources are also in the
[P6b verification](p6b.md).

## Mutation checks

All 22 isolated mutations failed the Arkansas tests. They changed the selected income on either schedule path,
substituted the base for line 28, dropped or over-transferred a spouse's entitlement, ignored the preceding personal
offset, changed filing status or credit order, removed the joint multiplier, and shifted rounding or band boundaries.
Dependent mutations duplicated claims, dropped the other-dependent flag, rejected a newborn, accepted a part-year
foster child, or treated the unresolved ITIN claim as zero. The remaining checks caught missing-line fallback,
mutable group data, lost evidence, a mixed deduction election and acceptance of the wrong dependent table.

The round-one regressions exercise both sides of the two-claim guard and the head-of-household gap. Direct
group tests cover distinct unit IDs, nonnegative finite spouse liabilities, nonempty columns and overlapping
adult assignments. Both columns must find the other spouse and both must use separate filing status.
The household contract guarantees unique adult IDs. Matching the total number of assignments and covering
every household adult therefore proves each appears once. Two nonempty columns in that partition require two
adults, which the same contract permits only on a federal joint return.

[Issue #485]: https://github.com/yuorme/tax-visualizer/issues/485
[#483]: https://github.com/yuorme/tax-visualizer/pull/483#issuecomment-7366638291
[#500]: https://github.com/yuorme/tax-visualizer/issues/500
[collector #443]: https://github.com/yuorme/tax-visualizer/pull/443
[AR1000F]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_FullYearResidentIndividualIncomeTaxReturn_1.pdf
[resident instructions]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf
[2026 estimated worksheet]: https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf
[Act 2]: https://www.arkleg.state.ar.us/Home/FTPDocument?path=%2FACTS%2F2026S1%2FPublic%2FACT2.pdf
[midpoint convention]: https://www.dfa.arkansas.gov/wp-content/uploads/Withholding-Tax-Formula.pdf
