# 2026 Midwest production integration

## Batch 1 · Illinois, Kansas and South Dakota

Collector [PR #452][collector] pins commit `efff0289f6e0ef995427ae7349f2783f4ba0cbca`. The three column files,
nine default-input packets and their publisher extracts retain their bytes. The [import manifest][imports]
records the collector paths for the packets and SHA-256 for all 54 imported files. The packet outputs, embedded
in the columns, are regenerated in the production tests. The Midwest source registry supplies the collector IDs
and the four additional publication records. The P6a and P6c test fixtures already resolve their frozen inputs.

### Moved P8b households

The [P8b owner and renting family][p8b] keep their wages, premiums, deferrals and spending when they move.
The owner has $100,000 AGI, $18,000 interest, $20,000 taxable purchases, a $400,000 home and about 340.114966 US
gallons. The family has $95,000 AGI, $12,000 taxable purchases and an eight-year-old, with no miles. Both pay $7,650
FICA and no additional employee payroll, county or city income tax in these states. The owner pays $62.581154 in
federal fuel tax. The renter's federal standard deduction leaves $62,800 taxable, and $7,043 from the $62,800
federal table row less $2,200 CTC gives $4,843. Each owner's property bill multiplies $400,000 by the ratio of
ACS B25090 aggregate taxes to B25082 aggregate value. [Shared inputs and federal calculation][p8b]
· [ACS housing source][acs]

**Illinois owner.** $100,000 less $2,925 gives $97,075. At 4.95% that is $4,805.2125 before the $354 property
credit (5% of $7,079.772724, rounded). The $4,451.2125 net Illinois liability beats $1,792 sales on Schedule A.
Federal taxable income is $100,000 − $18,000 − $7,079.772724 − $4,451.2125 = $70,469.014776. The $70,450 federal
row's midpoint of $70,475 gives $5,800 + 22% × $20,075, or $10,217 rounded. Fuel at 49.4¢ gives $168.016793.
The yearly total is **$31,420.58**. The Illinois return rounds line 14 to whole dollars.
[Illinois exemption][il-exemption] · [IL-1040 instructions][il-return] · [Property credit][il-property]

**Illinois renting family.** $95,000 less three $2,925 exemptions gives $86,225 taxable and $4,268.1375 tax.
Income is above the federal EITC range, so both Illinois refundable credits are zero. Sales are $1,075.20.
The yearly total is **$17,836.34**. [Illinois exemption][il-exemption] · [Illinois EITC][il-eitc]

**Kansas owner.** The ACS property bill is $4,929.041553. Kansas itemizes $18,000 plus $4,929 of property tax,
exempts $9,160, and taxes $67,911. The $67,901–$67,950 nonjoint K-40 row gives $3,703. That exceeds $1,738 of
sales for federal Schedule A. Federal taxable income is $100,000 − $18,000 − $4,929.041553 − $3,703 =
$73,367.958447. The $73,350 federal row midpoint gives $5,800 + 22% × $22,975 = $10,854.50, rounded to $10,855.
Fuel at 25.03¢ gives $85.130776. The yearly total is **$29,022.75**. [Kansas K-40 booklet][ks-return]

**Kansas renting family.** The $8,240 joint standard deduction and $20,640 of exemptions ($18,320 plus $2,320)
leave $66,120. The $66,101–$66,150 joint K-40 row gives $3,515, and neither the EITC nor the former food credit
reduces it. Sales are $1,042.80, for a yearly total of **$17,050.80**. [Kansas K-40ES][ks-estimated]
· [Kansas K-40 booklet][ks-return] · [Food credit sunset][ks-food]

**South Dakota owner.** The verified zero wage tax leaves $0 state payment. Schedule A takes $1,222 sales on
$20,000 at 6.11% and $3,985.102912 property. With $18,000 interest, $76,792.897088 is federally taxable.
The $76,750 row midpoint gives $5,800 + 22% × $26,375 = $11,602.50, rounded to $11,603. State fuel at 30¢ is
$102.034490. The yearly total is **$24,624.72**. [SD sales and use guide][sd-guide] · [ACS housing source][acs]

**South Dakota renting family.** State income and direct property tax are $0. Sales at 6.11% are $733.20.
The yearly total is **$13,226.20**. [SD sales and use guide][sd-guide]

| 2026 yearly tax | IL | KS | SD |
| --- | ---: | ---: | ---: |
| NY owner | $31,420.58 | $29,022.75 | $24,624.72 |
| TX renting family | $17,836.34 | $17,050.80 | $13,226.20 |

The [new household goldens][goldens] pin both elections, preliminary state payment, taxable incomes, combined
income tax, individual ledger lines, net and known yearly totals, ranking eligibility and separate health cost.

### Illinois probes and supplements

- At wages $2,924, $2,925 and $2,926, subtract $2,925 and floor taxable income at $0, $0 and $1. The computed tax
  is $0, $0 and $0.0495. A 17-year-old has no childless EITC in these probes.
- At $250,000 single, one exemption leaves $247,075 × 4.95% = $12,230.2125. A head of household with one child
  has $244,150 taxable and $12,085.425. At $500,000 joint with one child, $491,225 × 4.95% = $24,315.6375.
  The $2,000 home bill gives a $100 credit at the respective caps. One more dollar removes the full allowance
  and credit. Married separate has the same $250,000 ceiling in data. The household contract offers single,
  head of household and joint filing statuses.
- A $3,000 owner bill gives $150 of potential credit on $102.7125 of liability at $5,000 single, so the credit
  reduces state liability to zero. A renter has no property credit.
- At $10,000, the federal childless maximum is $664. It gives $133 in Illinois for ages 18 and 24 under the
  expansion, and at 25 through the ordinary federal match. Age 17 gives zero. At $20,000 with one qualifying
  child the federal maximum is $4,427. Illinois rounds 20% to $885, then 40% to $354 for a child aged 11.
  A child aged 12 gives $0 child credit. A qualifying 11-year-old with an ITIN still gives both Illinois credits
  while federal EITC is zero. For two children under 12 the federal maximum is $7,316, giving $1,463 Illinois
  EITC and one $585 child credit. Tests hold the supplied federal qualification flag fixed to isolate Illinois's
  separate residence (six versus seven months) and age tests (18/19 and student 23/24).
  [Illinois EITC][il-eitc] · [2026 IRS parameters][irs]
- The credit supplement carries P6c's child age under 19, student age under 24 and residence over six months.
  It also supplies the six-month test for a nondependent qualifying child for the child credit. For both credits,
  age zero invokes the birth-year residence assumption. The six quantities are flagged estimated for 2026.
  [P6c Midwest][p6c] · [Publication 501 extract][birth] · [Illinois child credit][il-child]
- IL-700-T gives $8.38 in its wage-band example for Mary. Its separate formula with $300 wages, two $2,925
  allowances and one $1,000 allowance gives $8.33 per week. The reference test preserves both figures.
  [IL-700-T][il-withholding]

### Kansas probes and schedule supplement

- The K-40 line 8 table uses inclusive upper bounds. The nonjoint rows at $22,999/$23,000/$23,001 give
  $1,195/$1,195/$1,197. The joint rows at $45,999/$46,000/$46,001 give $2,391/$2,391/$2,393.
  At $100,000 the last table row gives $5,491 nonjoint and $5,404 joint. At $100,001 the brackets give
  $5,492.6558 and $5,405.2558. K-40's worksheet subtracts printed amounts of $87 and $175 from
  5.58% of taxable income, which yields a rounding-only difference. The K-40ES nonjoint computation
  on $100,050 gives 5.2% × $23,000 + 5.58% × $77,050 = $5,495.39. [K-40 booklet][ks-return] · [K-40ES][ks-estimated]
- The schedule supplement transcribes 2,000 rows from final 2025 K-40 pages 27–34, estimated while the 2026
  resident return is pending. The 2026 K-40ES brackets are unchanged. The published table starts at $26,
  so the supplement estimates $0 for $0–$25. Applying the 5.2% bracket directly to $25 would give $1.30.
  The first published bands give $2 for $26–$50 and $4 for $51–$100. Tests compare every table cell to the
  cached extract, with independently transcribed references at the important edges. [K-40 booklet][ks-return]
- At $79,966 single, $3,604 or $3,605 of interest leaves the $3,605 standard deduction and $67,201 taxable,
  with $3,664 tax. At $3,606 interest, state itemizing gives $67,200 and $3,661 while federal stays standard.
  A $6,000 medical floor at $80,000 AGI gives $0 at $5,999 and $6,000 and $1 at $6,001. Adding $4,000
  mortgage interest yields deductions of $4,000, $4,000 and $4,001. [Kansas Schedule A][ks-return]
- At $80,000 head of household, the $6,180 standard deduction and $13,800 exemptions for one older child
  leave $60,020 with $3,262 tax. A qualifying newborn adds $2,320 of exemptions, leaving $57,700 with $3,131
  tax. Separate deductions and exemptions remain present in the published data. [Kansas K-40 booklet][ks-return]
  · [Kansas exemptions][ks-exemptions]
- An eight-year-old SSN child gives a parent earning $20,000 a $4,427 federal EITC. Kansas rounds 17% to $753
  with an SSN for every listed person. An additional listed 20-year-old dependent with an ITIN leaves the
  federal EITC at $4,427 and disqualifies the entire Kansas match. [Kansas FAQ][ks-faq]
- Notice 25-08 sunsets the K-40 food sales tax credit after 2024. The old $30,615 AGI ceiling is historical.
  A head of household with one child at $30,614, $30,615 or $30,616 gets $553 of gross tax from the
  $10,601–$10,650 row and $570 of Kansas EITC, for −$17 with zero food credit in each case. [Notice 25-08][ks-food]

### South Dakota probes

- South Dakota's guide establishes zero personal income tax and a 4.2% state sales tax. The January 1 weighted
  local component is 1.91%, so taxable purchases of $0, $1 and $10,000 at 6.11% give $0, $0.0611 and $611.
  Wages of $500,001 still give zero state and local income taxes. [SD sales and use guide][sd-guide]
  · [Combined-rate snapshot][sales]
- The default owner bill is home value × $872,352,000 ÷ $87,561,302,100 at $399,999/$400,000/$400,001.
  Entered bills of $0, $1 and $2,000 each take precedence over the estimate. Renters carry zero direct property
  tax. The 2026 assessment changes affect 2027 bills, and SB 96 and SB 245 likewise start affecting collections
  in 2027. [ACS housing source][acs] · [SD property tax changes][sd-property]
- The senior and disabled refund is deferred. The collector projects the official limits for prior-year 2025
  taxes, $17,215 single and $23,265 multiple-person, by 321.943 ÷ 313.689 to $17,668 and $23,877.
  The age-65 test or disability and further conditions apply. The estimates remain flagged and no benefit is
  included in either return. [SD refund program][sd-relief] · [CPI extract][sd-cpi]

### Isolated mutations

Each mutation starts from a fresh copy. The test first runs a passing production assertion or verifies that the
baseline household is complete, then checks the precise assertion or coverage gap after changing one input.

| State | Changes checked |
| --- | --- |
| IL | Flat rate, personal and dependent allowances, exemption AGI cap, property rate and AGI cap, EITC and child credit match rates, child credit age limit, childless EITC age. Remove each of the six supplement keys individually. |
| KS | Single standard deduction and personal exemption, dependent and newborn exemptions, medical floor, both rates and the marginal threshold, table cutoff and last nonjoint value, EITC rate and whole-return SSN requirement. |
| SD | State, weighted local and combined sales rates, owner effective rate, gasoline excise, and missing wage schedule in place of a verified zero. |

### Scope and estimates

The ordinary wage-household paths have a complete ledger. Illinois's cents-based flat calculation and Kansas's
above-table calculation differ from the whole-dollar returns by less than $2. Kansas's estimated $0–$25 first
band differs from direct rate arithmetic by at most $1.30. These cases are pinned in the probes.
The imported deferred credits keep their amounts and eligibility for future modeling. Illinois dependent care,
education and volunteer credit inventory, Kansas care, adoption, stillbirth, disabled veteran and housing refunds,
and South Dakota's senior and disability refund remain in the collector columns. IRS spending cells, ACS housing,
FHWA driving and population-weighted sales are estimates in each state. [Collector note][collector-note]

[collector]: https://github.com/yuorme/tax-visualizer/pull/452
[collector-note]: https://github.com/yuorme/tax-visualizer/blob/efff0289f6e0ef995427ae7349f2783f4ba0cbca/docs/verification/2026/us/p4-mw.md
[imports]: ../../../../tests/us/p414-midwest/imports-batch1.json
[goldens]: ../../../../tests/us/p414-midwest/golden-batch1.json
[p8b]: p8b.md
[p6c]: p6c-mw.md
[acs]: ../sources/p4-mw-acs-housing-2025.txt
[il-exemption]: ../sources/p4-mw-il-exemption.txt
[il-return]: ../sources/p4-mw-il-schedule-2026.txt
[il-property]: ../sources/p4-mw-il-property.txt
[il-eitc]: ../sources/p4-mw-il-eitc.txt
[il-child]: ../sources/p6c-mw-il-child-credit.txt
[birth]: ../sources/p6c-mw-child-birth.txt
[il-withholding]: ../sources/p4-mw-il-withholding.txt
[irs]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[ks-return]: ../sources/p4-mw-ks-instructions.txt
[ks-estimated]: ../sources/p4-mw-ks-estimated.txt
[ks-exemptions]: ../sources/p4-mw-ks-exemption.txt
[ks-faq]: ../sources/p4-mw-r1-ks-faq.txt
[ks-food]: ../sources/p414-ks-food-credit-sunset.txt
[sd-guide]: ../sources/p4-mw-sd-guide.txt
[sales]: ../sources/p4-mw-sales-2026.txt
[sd-property]: ../sources/p414-sd-property-2027.txt
[sd-relief]: ../sources/p4-mw-r1-sd-relief.txt
[sd-cpi]: ../sources/p4-mw-mi-cpi.txt
