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

The [separate cases](../../../../tests/us/p1008/golden.json) vary claim lines only.
They leave wages for payroll and the federal and Kansas income tax returns unchanged.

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
