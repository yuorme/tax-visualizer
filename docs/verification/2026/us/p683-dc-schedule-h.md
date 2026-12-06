# 2026 District Schedule H and senior wage households

Schedule H uses the selected claimant’s age during the tax year and the filing unit’s federal AGI. D-40 starts from
federal AGI. For 2026 it allows the federal enhanced senior deduction and adds the federal age and blindness amounts
to the District’s own basic standard deduction. The D-40ES worksheet predates the October change to the basic amount.
Its lines 2c–h show how to count the additional amounts. Schedule S Calculation G-1 counts both spouses and treats a
January 1 birthday as attaining age 65 on December 31. Federal Schedule 1-A Part V applies to either deduction election.
[OTR’s 2026 notice][notice] · [D-40ES][es] · [Schedule S][s] · [DC definition][standard]
· [DC deductions][deductions]

## Independent household calculations

These owners are independent full-year DC residents with eligible SSNs. Their bills are actual amounts after relief.
They have no children, other receipts, health premiums, taxable spending or mileage. The calculations use the
published federal table and the District table carried forward for 2026. [Federal table][fed] · [D-40 table][table]
· [Final DC forms][gap] · [Federal table verification][publication]

- **Single, ages 69 and 70.** On $80,050 wages, Part V allows $6,000 − 6% × $5,050 = $5,697. Federal taxable income
  is $80,050 − $16,100 − $2,050 − $5,697 = $56,203. The $56,200 table row gives $7,082. DC taxable income is
  $80,050 − $15,000 − $2,050 − $5,697 = $57,303. The $57,300 row gives $3,326. At 69, AGI exceeds the ordinary
  ceiling of $67,600. At 70, line 3 gives 3% × $80,050 = $2,401.50. Subtract from the $2,550 bill and round
  $148.50 to **$149** on line 6. Add payroll of $6,123.825 and the bill. Yearly tax is **$19,081.825** at 69 and
  **$18,932.825** at 70. A $1,000 traditional deferral out of $81,050 gross preserves the AGI and adds $76.50 FICA.
- **Single, age 70, $15,000 wages.** The $18,150 federal standard deduction plus $6,000 Part V leaves zero taxable.
  Federal Schedule R has zero remaining liability. Neither childless EITC allows a 70-year-old. The $17,050 DC
  standard deduction plus Part V leaves zero DC taxable. A $1,000 property bill gives $1,000 − 3% × $15,000 =
  **$550** refundable. FICA of $1,147.50 + $1,000 − $550 gives **$1,597.50**. A saved claimant age of 70 paired
  with a worker aged 40 leaves claimant identity unresolved. Payroll and the bill still account for $2,147.50.
- **Senior ceiling.** At $92,100, Part V gives $4,974. Federal taxable is $68,976 and DC taxable is $70,076.
  Table taxes are $9,887 and $4,355. A $4,000 bill earns $4,000 − $2,763 = **$1,237**. With $7,045.65 FICA,
  yearly tax is **$24,050.65**. At $92,101, the same table rows apply and Schedule H is zero. The total is
  **$25,287.7265**.
- **Joint, ages 69 and 70, $40,025 wages each.** Both qualify for federal senior deductions. Deduct $32,200 +
  $3,300 + $12,000. The $32,550 joint federal row gives **$3,413**. DC has $34,750 taxable between both
  earners after $30,000 + $3,300 + $12,000 of deductions. The least combined tax from the two D-40 table lookups
  is **$1,686** ($843 each with $17,375 taxable per spouse). With $6,123.825 payroll and a $2,550 bill, totals are
  **$13,772.825** for the younger claimant and **$13,623.825** for the older. The couple files one Schedule H.
  Either spouse can claim it. When the bill is $150, both claims give zero and the total is **$11,372.825**.

[Schedule H worksheet, p. 3][h] · [Schedule H statute][law] · [Schedule 1-A][one-a] · [Schedule R][r]
· [Childless EIC ages][eic] · [DC childless worksheet projection][dc-eitc]

## Claimant evidence

An entered age must agree with a current filing adult. When spouses straddle 70, compare the actual refundable
awards after the cap, rounding and supplement. The claimant matters only if the two awards differ. Above $92,100
or in a tax-exempt rental, the worksheet already establishes zero. At $50,000 with a $4,000 bill, the 4%
ordinary contribution leaves $2,000 and the 3% senior contribution leaves $2,500. Both awards cap at $1,475.
A saved contradictory age otherwise needs correction at $15,000, where a working-age stand-in could change both EITCs.
[Saved claim facts][gap]

Section 47–1806.06(b)(9) defines a senior claimant by age during the tax year. Neither the published Schedule H nor
the October notice specifies whether DC advances a January 1 seventieth birthday by a day. Schedule S’s explicit
age-65 instruction applies to the standard deduction. At $80,000 AGI and a $4,000 bill the two Schedule H results
would be $0 and $1,475, so this claim needs a ruling. At $15,000 both rates are 3% and the birthday cannot change
the award. [Schedule H][h] · [Outstanding OTR confirmation and owner-bill facts][gap]

## Guard-only probe

In a scratch copy, bypassing just the DC senior guard gave the $80,050 owner the correct $149 Schedule H credit
and $7,082 federal tax. The D-40 base allowed only $15,000 of deductions. Its $65,050 taxable row gave $3,930,
overstating District tax and yearly tax by $604. At $15,000 wages, the same omission left tax at zero but still
understated the District deductions. Both probes used the actual 70-year-old adult.

## Worksheet mutation runs

The clean targeted run passed 13 Schedule H and claimant tests. Eight separate scratch runs each failed their
intended assertion. The mutations made age 70 exclusive, chose spouse one for every claim, ignored the saved
age, used calendar age for the disputed birthday, guessed the senior award, suppressed an equal award, made
$92,100 exclusive, or rounded the contribution before subtracting it. File loading in the sweep reused serialized
copies of the validated data. Refetching the six-page Schedule H with `fetch-source` reproduced the cached PDF hash.

[h]: ../sources/p414-dc-schedule-h.txt
[law]: ../sources/p4-sa-dc-housing-law.txt
[notice]: ../sources/p4-sa-dc-notice.txt
[es]: ../sources/p4-sa-dc-estimates.txt
[s]: ../sources/p4-sa-fix-dc-schedule-s.txt
[fed]: ../sources/p672-tax-table.txt
[table]: ../sources/p4-sa-dc-tax-table.txt
[one-a]: ../sources/p672-schedule-1a.txt
[r]: ../sources/p672-schedule-r.txt
[eic]: ../sources/p672-eic-age.txt
[standard]: https://code.dccouncil.gov/us/dc/council/code/sections/47-1801.04
[deductions]: https://code.dccouncil.gov/us/dc/council/code/sections/47-1803.04
[gap]: https://github.com/yuorme/tax-visualizer/issues/702
[dc-eitc]: https://github.com/yuorme/tax-visualizer/issues/686
[publication]: https://github.com/yuorme/tax-visualizer/issues/434
