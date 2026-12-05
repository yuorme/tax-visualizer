# Minnesota property refunds and Wisconsin line 12, 2026

## Minnesota homeowner refund

The 2025 M1PR prices property taxes payable in 2026. Entering `mnHomesteadRefundReceived` attests to an eligible
refund received in the bill year. Its income is prior-year M1PR line 13, including the filing household's additions,
dependent, retirement and other subtractions. A negative line 13 uses the zero income band. The signed amount covers
joint income, co-occupants and prior-year dependents without inferring their facts from this year's wages or ages.
An eligible claimant lived in the approved homestead on January 2 and paid or arranged to pay delinquent taxes.
A claimant can use an SSN or ITIN. The refund is independent of income tax liability. Omit the input for no
same-year receipt. An actual gross bill uses `propertyReliefAlreadyIncluded: false`; an already-net bill stands.
These home overrides expire on a move. The 2026 M1PR draft concerns bills payable in 2027.
[2025 instructions, pp. 2, 4–9][mn] · [2025 M1PR lines 13–20][form] · [Following-year draft][next]

For a $4,000 bill and $100,000 prior-year household income, the worksheet rounds the $2,200 contribution.
The $1,800 excess times 63% gives $1,134, below the $1,830 cap. Line 17a adds $169 after rounding
$1,134 × 14.88%. With a $1,303 receipt, M1SA and federal Schedule A both use $2,697 in property taxes.
On $100,000 current wages and $18,000 interest, M1 taxable income rises from $78,000 to $79,303.
The single table tax rises from $4,824 to $4,913. Add $440 of Paid Leave to that payment for Schedule A line 5a.
Federal taxable income is $100,000 − $18,000 − $2,697 − $5,353 = $73,950. The $73,975 row midpoint gives
$5,800 + ($73,975 − $50,400) × 22% = $10,986.50, filed as $10,987. Yearly tax is $10,987 + $4,913 − $1,303
+ $7,650 FICA + $4,000 gross property + $440 leave = **$26,687**, previously $27,626 without the receipt.
The state ledger includes the refund once. Both deduction elections retain the gross property line for settlement.
[Refund worksheet, p. 23][mn] · [M1 table][m1] · [M1SA line 5][m1sa] · [Federal Schedule A line 5b][salt]

Below $3,500 on line 16, the 65 income bands and $25 bill bands reproduce the printed table at their midpoints.
The production test checks all 5,524 printed numeric cells below the worksheet column in eligible income rows.
A separate comparison also checked the omitted higher-income rows of each panel for zero. On $100,000 income,
a $3,499 bill gives $812 regular plus $121. A $3,500 bill uses the actual amounts and gives $819 plus $122.
At $100,750 income, $2,216.50 rounds to $2,217 on worksheet step 4. On a $4,019 bill, $1,802 × 63% gives
$1,135 after rounding, plus $169. At $100,000 income, $4,050 gives $1,165.50, or $1,166 plus $174.
A $10,000 bill reaches the $1,830 cap at $100,000 and the $680 cap at $142,489. At $142,490 regular relief ends.
[Printed tables and worksheet, pp. 14–23][mn]

For M1PR-SR the optional history attests to occupancy of the same homestead on both January 2 dates.
Enter line 7 after the prior special refund and, if applicable, the worksheet 3 whole-percent exclusion for
improvements or expired exclusions. With $1,000 current tax, 30% excluded and $500 adjusted prior tax,
the increase is $200. Subtract the greater of $100 and $60, then pay 60% of $100, or $60.
The special has no income ceiling and is capped at $1,000. A $4,000 bill and $2,500 prior tax give
60% × ($1,500 − $300) = $720. With $100,000 prior income, line 16 falls to $3,280. The table gives
$686 regular plus $102, for **$1,508** including the special. The one-time increase applies to line 17 alone.
[Special schedule lines 1–13][special] · [M1PR lines 14–18][form]

## Minnesota Paid Leave

Actual calendar-year employee withholding can be entered in cents for both the employee payroll line and
Schedule A line 5a. At $100,001 wages, 23 checks of $4,000 and one of $8,001 give 23 × $17.60 + $35.20 = $440.
With $2,000 property tax, $39,035 interest and $3,526 state tax, federal taxable is $55,000 and tax is $6,818.
The annual-wages estimate of $440.0044 gives $54,999.9956 and $6,807 when withholding is omitted.
[IRS Rev. Rul. 2025-4, situation 1][leave] · [Minnesota maximum employee share][rate]

## Wisconsin resident worksheet

The base already passes the shared federal edge with whole-dollar Wisconsin tax. The Wisconsin program reads
the resident table below $100,000 and applies the selected printed multiplier and subtraction from $100,000.
It retains the full product until rounding line 12. On the $104,515 wage owner, subtract the $3,804 deduction
and $700 exemption. The worksheet gives $100,011 × 5.3% − $603.54 = $4,697.043, filed as **$4,697**.
Interest of $24,073 gives a $1,013 Schedule 1 credit, and $2,000 property gives a $242 school credit.
The $3,442 payment leaves $75,000 federally taxable and $11,218 federal tax, for **$24,655.3975** yearly.
At $24,075 interest the credit rises to $1,014 and federal taxable falls to $74,999, giving $11,207 federal tax.
[Form 1 instructions, pp. 13, 16–17, 20 and 44][wi]

Single or head at $100,680 gives $5,336.04 − $603.54 = $4,732.50, rounded to $4,733.
The upper-band single example gives $334,640 × 7.65% − $8,422.46 = $17,177.50, rounded to $17,178.
Joint at $100,230 and separate at $100,130 also land on half dollars after their respective $804.69 and $402.39
subtractions. At $445,000 joint or $222,440 separate, the upper subtractions give $22,812.50 and $11,401.50.
All four original moved-household goldens keep their inputs and expected values.
[Wisconsin worksheet, p. 44][wi] · [Separate production probes][gold]

[mn]: ../sources/p414-mn-m1pr-payable-2026.txt
[form]: ../sources/p627-mn-m1pr.txt
[next]: ../sources/p414-mn-m1pr-instructions.txt
[special]: ../sources/p414-mn-m1pr-special.txt
[m1]: ../sources/p4-mw-mn-book.txt
[m1sa]: ../sources/p4-mw-mn-itemized.txt
[salt]: ../sources/p414-mi-federal-salt.txt
[leave]: ../sources/p414-mn-paid-leave-federal.txt
[rate]: ../sources/p4-mw-mn-leave.txt
[wi]: ../sources/p4-mw-wi-instructions.txt
[gold]: ../../../../tests/us/p414-midwest/golden-batch4.json
