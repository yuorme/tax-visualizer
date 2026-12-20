# Kansas senior example and filed claim lines, 2026

For [#1008](https://github.com/yuorme/tax-visualizer/issues/1008), start with the
[senior example](p852.md#kansas) and [receipt control](p978-k40h.md#review-controls).
The single Kansas owner is 66, earns $41,430 and has no premiums, dependents or retirement
income. The [example parcel](https://github.com/yuorme/tax-visualizer/issues/794) has
$25,000 taxable value at 120 mills, so its general tax is $3,000. Assume timely payment,
no advance, $200,000 base appraisal and $2,600 base tax unless replaced by personal facts.

An advance, eligible general tax, deductible payment or base-year answer identifies a
personal claim, even at zero or false. As before, entering a bill or home value also
displaces the example. Income, certifications, form choice and timely payment apply to
the resolved property. A filed answer can replace a saved answer or example default.
Only the [EITC receipt](p978-k40h.md) follows a comparison away from Kansas.

## Signed annual total before refunds

- [Federal deductions and rates](../sources/p4-fed-irs-estimated-tax.txt) give
  $41,430 − $16,100 − $2,050 − $6,000 = $17,280. At the $17,275 table midpoint,
  $1,240 + 12% × ($17,275 − $12,400) = $1,825. Employee
  [FICA](p852.md#federal-return-and-household-assumptions) is 7.65% × $41,430 = $3,169.395.
- [Kansas](p852.md#kansas) taxable income is $41,430 − $4,455 − $9,160 = $27,815.
  The [single $27,801–27,850 row](../sources/p852-ks-table.txt) gives $1,465.
- Using the [Midwest consumption worksheet](p736-ks-ne.md), sales tax is
  [$710](../sources/p4-mw-irs-2025.txt#L1135) × 8.69 / 6.50 = $949.215385.
  Fuel tax is 15,816.084996 miles × 1.609344 × 0.09 / 3.785411784 ×
  ($0.184 + $0.2503) = $262.825249. Local income tax is zero.

Adding the $3,000 bill gives **+$10,671.44** after rounding the sum. The old gate substituted
the ordinary $252,600 × 3,018,555,000 / 244,960,807,700 = $3,112.689741 bill. With no
refund, that gave +$10,784.13, a $112.69 increase. Some answers also lost the known base
year or qualification and withheld the total.

## Claim checks

The [original claim cases](../../../../tests/us/p1008/golden.json) vary claim lines only.
Filed income lines leave wages for payroll and the federal and Kansas income tax returns unchanged.
The additional controls below change the household explicitly.

- [K-40H lines 4–15](../sources/p810-ks-claim.txt) and the
  [percentage table](../sources/p810-ks-book.txt#L129) give 5% × min($700, $3,000) = $35
  at $41,430 + $3,001 = $44,431. Another dollar of receipts or line 5, 7, 8 or 9 income
  takes the award to zero. Line 6 counts half of $6,002 or $6,003, rounding $3,001.50
  up to $3,002. With a blank receipt and both awards possible, the $35 range still
  requires an answer. A K-40H disability answer alone does not certify a K-40SVR claim.
- [K-40PT lines 4–12](../sources/p852-ks-pt.txt) require birth before 1961. At a filed
  $25,968 and zero receipts, $2,002 paid timely gives 75% × $2,002 = $1,501.50,
  rounded to $1,502. At $25,969 or zero timely payment, K-40H wins at 10% × $700 = $70.
- [K-40SVR lines 1–9](../sources/p852-ks-svr.txt) require birth before 1960 for age
  eligibility. A veteran or survivor certification qualifies separately. Kansas AGI
  of $41,430 plus $18,006 reaches $59,436 exactly, independent of receipts. The $400
  difference between current and base tax wins even without a known receipt. One more
  dollar of other Kansas AGI eliminates it. Filing either alternative excludes K-40H
  even when the chosen form pays zero.

## Where the example stops

The [first review](https://github.com/yuorme/tax-visualizer/pull/1018#issuecomment-7879392122)
identified three cases where an example answer contradicted or filled in a personal claim.
Run each through both saved and current-year filed lines. A null total means a material
answer is missing. The [personal property inputs](https://github.com/yuorme/tax-visualizer/issues/794)
remain separate from the launch example.

### Timely payment and the property bill

At $25,968 wages, age 66 and no receipts, federal taxable income is $25,968 − $24,150 = $1,818.
The [federal $1,800–1,825 row](../sources/p4-fed-irs-draft-tables.txt#L1064) gives $181.
Kansas taxable income of $12,353 gives [$644](../sources/p852-ks-table.txt#L71).
Before the property bill and refund, add $181 + $644 + 7.65% × $25,968 +
[$572](../sources/p4-mw-irs-2025.txt#L1133) × 8.69 / 6.50 + $262.825249 = $3,839.097249.

[K-40PT lines 11–12](../sources/p852-ks-pt.txt#L93) count timely general taxes excluding specials.
The example supports $3,000 and pays $2,250, giving +$4,589.10. Even $3,001 paid rules out
that parcel. A $3,100 payment establishes a $2,325 award but only a lower bound on the bill.
Bills of $3,100 and $3,200 give +$4,614.10 and +$4,714.10. Withhold until the bill is compatible.
A $3,000 net bill with $100 advanced also gives $3,000 − ($2,325 − $100) = $775 net cost.
A confirmed zero advance cannot reconcile that net bill. Nor can a larger bill reconcile
an explicit general assessment of just $3,000 with $3,100 paid timely.

### Filed K-40SVR

The original SVR-only case in this PR treated an unanswered certification as an explicit
negative. It now expects an incomplete result. [Lines 1–3](../sources/p852-ks-svr.txt#L74)
ask for qualification independently of the form choice. At age 66, the $3,000 bill and
$2,600 base tax leave a $400 range from +$10,271.44 to +$10,671.44 with either zero or
$3,002 received. At $59,436 combined AGI the distinction still matters. At $59,437 the
award is zero whichever route applies. At age 67 the age route alone establishes eligibility.

### Unclassified Social Security

Use $19,000 wages, $12,000 gross Social Security with zero taxable, and zero receipts.
Federal taxable income is zero. Kansas taxable income of $5,385 gives
[$280](../sources/p852-ks-table.txt#L63). Including nontaxable benefits for the
[sales table](../sources/p4-mw-irs-2025.txt#L1134), the pre-refund total is $280 +
7.65% × $19,000 + $647 × 8.69 / 6.50 + $262.825249 + $3,000 = $5,861.314480.

[K-40PT line 6](../sources/p852-ks-pt.txt#L173) excludes disability benefits, including
converted payments. [K-40H line 6](../sources/p810-ks-claim.txt#L99) counts half of eligible benefits.
The [refund table](../sources/p810-ks-book.txt#L125) gives 15% × $700 = $105 at $25,000 if
all benefits count, leaving +$5,756.31. If none count, K-40PT pays $2,250, leaving +$3,611.31.
Eligible benefits of $6,968 still allow K-40PT. At $6,969, K-40H income is $19,000 + $3,485,
paying 25% × $700 = $175 and leaving +$5,686.31.

For a personal claim, leave a blank classification to the existing refund comparison.
An explicit veteran or survivor route can win $400 ahead of $105 but lose to $2,250.
A filed, qualified SVR fixes the winner at $400 and +$5,461.31 regardless of classification.
Receipt or refund history alone still uses the original example assumptions.

## Personal claims and unused lines

The [second review](https://github.com/yuorme/tax-visualizer/pull/1018#issuecomment-7880131977)
separates the example assessment from the claimant's answers. First identify the forms still in play.
An entry specific to one of those forms leaves its missing payment or certification open.
The refund comparison tests whether the range of awards exceeds $15. A filed alternative fixes the
form. A line unique to the other alternative cannot supply a missing fact or disqualify the filing.

### Filed PT payment

[K-40PT lines 10–12](../sources/p852-ks-pt.txt#L92) distinguish the assessed tax from the
timely portion. At $25,968 wages and zero receipts the $3,000 example bill gives $6,839.097249
before refunds. A blank line 11 on a filed PT leaves $0 to $2,250 possible. At $2,000 timely
the award is 75% × $2,000 = $1,500, giving +$5,339.10. At zero it gives +$6,839.10.
One dollar received puts income over the limit and fixes the award at zero even with a blank.
For a $20 general bill the maximum is $15, so assume timely payment and report
$3,839.097249 + $20 − $15 = +$3,844.10. At $21 the maximum rounds from $15.75 to $16.
The missing payment then matters.

The [standalone controls](../../../../tests/us/p1008/standalone.json) apply the same payment
test to a filed line against the supplied assessment and net bill. At $3,100 paid, a $3,000
example cannot support an award. A confirmed $3,100 bill supports $2,325. With $100 already
advanced, $3,000 cash plus the advance supports the same gross tax and $2,225 net award.
Both compatible bills give +$4,614.10 using the calculation above.

### SVR qualification and the filed assessment

[K-40SVR lines 1–6](../sources/p852-ks-svr.txt#L74) count other residents' Kansas AGI on line 5.
Entering that line, including zero, raises the qualification question even without an elected form.
At $41,430 wages with $3,002 received, $18,006 on line 5 leaves a $400 range at the ceiling.
Another dollar fixes the total at +$10,671.44. At $25,968 wages, no receipts and no filed form,
the example PT award of $2,250 wins over any $400 SVR award, so +$4,589.10 remains available.

The [K-40H special qualification](../sources/p810-ks-claim.txt#L83) includes disability and
surviving-spouse routes. A yes can signal a possible SVR claim without establishing lines 2–3.
The earlier case in this PR assumed no SVR route. At $41,430 wages and zero receipts the
ordinary $35 award gives +$10,636.44, while a qualifying survivor gets $400 and +$10,271.44.
That $365 range requires a blank result until resolved. Explicit none preserves the original total.
The isolated zero line 5 test likewise keeps the parcel but now checks for missing certification.

[SVR lines 7–9](../sources/p852-ks-svr.txt#L93) subtract $2,600 base tax from $3,000 current
general tax. A saved PT payment of $3,100 has no effect on the $400 award or the +$10,271.44
total for a filed survivor with $3,002 received. It also cannot establish a missing line 7.
