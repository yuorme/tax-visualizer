# 2026 Midwest production integration

## Batch 1 · Illinois, Kansas and South Dakota

Collector [PR #452][collector] pins commit `efff0289f6e0ef995427ae7349f2783f4ba0cbca`. The [import manifest][imports]
records the collector paths for the packets and SHA-256 for all 54 imported files. The nine default-input packets
and 42 extracts retain their bytes. The three column files have both digests and the `#596 review` change label.
The packet outputs, embedded in the columns, are regenerated in the production tests. The P6a and P6c test fixtures
already resolve their frozen inputs. [PR #596 review][review]

### Moved P8b households

The [P8b owner and renting family][p8b] keep their wages, premiums, deferrals and spending when they move.
The owner has $100,000 AGI, $18,000 interest, $20,000 taxable purchases, a $400,000 home and about 340.114966 US
gallons. The family has $95,000 AGI, $12,000 taxable purchases and an eight-year-old, with no miles. Both pay $7,650
FICA and no additional employee payroll, county or city income tax in these states. The owner pays $62.581154 in
federal fuel tax. The renter's federal standard deduction leaves $62,800 taxable, and $7,043 from the $62,800
federal table row less $2,200 CTC gives $4,843. Each owner's property bill multiplies $400,000 by the ratio of
ACS B25090 aggregate taxes to B25082 aggregate value. [Shared inputs and federal calculation][p8b]
· [ACS housing source][acs]

**Illinois owner.** $100,000 less $2,925 gives $97,075. At 4.95% that is $4,805.2125, rounded to $4,805 on
line 14. Subtract the $354 property credit (5% of $7,079.772724, rounded). The $4,451 Illinois payment beats
$1,792 sales on Schedule A. Federal taxable income is $100,000 − $18,000 − $7,079.772724 − $4,451 =
$70,469.227276. The $70,450 federal row midpoint gives $5,800 + 22% × $20,075, or $10,217 rounded.
Fuel at 49.4¢ gives $168.016793. The whole-dollar adjustment moves yearly tax from $31,420.58 to **$31,420.37**.
[Illinois exemption][il-exemption] · [IL-1040 instructions][il-return] · [Property credit][il-property]

**Illinois renting family.** $95,000 less three $2,925 exemptions gives $86,225 taxable. The $4,268.1375 tax
rounds to $4,268. Income is above the federal EITC range, so both Illinois refundable credits are zero.
Sales are $1,075.20. The whole-dollar adjustment moves yearly tax from $17,836.34 to **$17,836.20**.
[Illinois exemption][il-exemption] · [Illinois EITC][il-eitc]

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
| NY owner | $31,420.37 | $29,022.75 | $24,624.72 |
| TX renting family | $17,836.20 | $17,050.80 | $13,226.20 |

The [new household goldens][goldens] pin both elections, preliminary state payment, taxable incomes, combined
income tax, individual ledger lines, net and known yearly totals, ranking eligibility and separate health cost.

### Illinois probes and supplements

- At wages $2,924, $2,925 and $2,926, subtract $2,925 and floor taxable income at $0, $0 and $1. Line 14 is
  $0 in all three cases. At $2,935 and $2,936 wages, $10 and $11 taxable give $0.495 and $0.5445 before rounding,
  so line 14 steps from $0 to $1. A 17-year-old has no childless EITC in these probes. [IL-1040][il-return]
- At $250,000 single, one exemption leaves $247,075 × 4.95% = $12,230.2125. A head of household with one child
  has $244,150 taxable and $12,085.425. At $500,000 joint with one child, $491,225 × 4.95% = $24,315.6375.
  Line 14 rounds these amounts to $12,230, $12,085 and $24,316. The $2,000 bill gives a $100 credit at the caps.
  One more dollar removes the full allowance
  and credit. Married separate has the same $250,000 ceiling in data. The household contract offers single,
  head of household and joint filing statuses.
- A $3,000 owner bill gives $150 of potential credit on $103 of rounded liability at $5,000 single, so the credit
  reduces state liability to zero. A renter has no property credit.
- The review owner earns $100,000 and pays $18,295 interest and $2,000 property tax. Round $97,075 × 4.95%
  to $4,805, then subtract $100 property credit. Schedule A takes the $4,705 payment, yielding $75,000
  federally taxable. The $75,025 midpoint gives $11,218 federal tax and $25,573 yearly. Before rounding, the
  $4,705.2125 payment left $74,999.7875 taxable and the $74,975 midpoint gave $11,207 federal tax. That put
  yearly tax $10.7875 low. The IL schedule now uses the engine's generic whole-dollar calculation. [IL-1040][il-return]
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

The [2026 senior worksheet](p852.md) adds the following signed full returns. It checks the final
K-40 table against the earlier supplement. Owner amounts include the largest separate claim once.

| Kansas household | Renter | Owner | Claim |
| --- | ---: | ---: | --- |
| Single retired | $1,544.04 | $4,144.04 | K-40SVR $400 |
| Joint retired | $1,980.94 | $4,580.94 | K-40SVR $400 |
| Single working with pension | $36,676.21 | $39,676.21 | $0 |
| Joint working | $11,974.62 | $14,574.62 | K-40SVR $400 |

- The K-40 line 8 table uses inclusive upper bounds. The nonjoint rows at $22,999/$23,000/$23,001 give
  $1,195/$1,195/$1,197. The joint rows at $45,999/$46,000/$46,001 give $2,391/$2,391/$2,393.
  At $100,000 the last table row gives $5,491 nonjoint and $5,404 joint. At $100,001 the brackets give
  $5,492.6558 and $5,405.2558. K-40's worksheet subtracts printed amounts of $87 and $175 from
  5.58% of taxable income, then rounds. The K-40ES nonjoint computation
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
- The K-40SVR refund uses a $59,436 household KAGI limit and $350,000 base-year homestead value limit.
  It pays claim-year property tax minus base-year property tax, rounded to the nearest dollar. The program covers
  qualifying seniors, disabled veterans and surviving spouses and is exclusive with K-40H and SAFESR.
  [2026 KDOR presentation][ks-presentation] · [K-40SVR][ks-svr] · [K.S.A. 79-4508a][ks-svr-law]

#### Kansas engine follow-up · K-40 above $100,000

The generic marginal schedule can select the published table, but above the cutoff it returns unrounded statutory
bracket arithmetic. The K-40 annual worksheet uses 5.58% less $87 nonjoint or $175 joint, then rounds to a whole
dollar. At $100,010 nonjoint, $5,580.558 − $87 = $5,493.558, or **$5,494**. The current schedule derives a
$87.40 subtraction and returns **$5,493.158**. Rounding the current result yields $5,493. The engine needs a rule
shape that combines the published table through $100,000 with the rounded, printed worksheet above it.
[K-40 worksheet][ks-return]

The review owner earns $150,000 and pays $36,276 interest, a $4,000 property bill and $6,000 county tax from an
explicit 4% override. Kansas itemizes $40,276 and exempts $9,160, leaving $100,564. The published worksheet is
$100,564 × 5.58% − $87 = $5,524.4712, rounded to **$5,524**. The $11,524 combined state and county payment
leaves **$98,200** federally taxable. The $98,225 federal row midpoint gives $16,322 federal tax. Adding state
and county tax, $11,475 FICA and $4,000 property gives **$43,321** yearly.

The engine returns $5,524.0712 Kansas tax, $11,524.0712 payment and $98,199.9288 federally taxable. That selects
the $98,175 midpoint and **$16,311** federal tax. Yearly tax is **$43,310.0712**, $10.9288 low. The tests pin both
results. The moved P8b households use published table rows below this cutoff.

### South Dakota probes

- South Dakota's guide establishes zero personal income tax and a 4.2% state sales tax. The January 1 weighted
  local component is 1.91%, so taxable purchases of $0, $1 and $10,000 at 6.11% give $0, $0.0611 and $611.
  Wages of $500,001 still give zero state and local income taxes. [SD sales and use guide][sd-guide]
  · [Combined-rate snapshot][sales]
- The default owner bill is home value × $872,352,000 ÷ $87,561,302,100 at $399,999/$400,000/$400,001.
  Entered bills of $0, $1 and $2,000 each take precedence over the estimate. Renters carry zero direct property
  tax. The 2026 assessment changes affect 2027 bills, and SB 96 and SB 245 likewise start affecting collections
  in 2027. [ACS housing source][acs] · [SD property tax changes][sd-property]
- The deferred senior and disabled retail sales and service tax refund uses the enacted $17,215 single-person and
  $23,265 multiperson limits. The former CPI projections were $17,668 and $23,877. The prorated refund caps are $500
  and $1,000. SB 21 also repealed the separate 10-18A real property tax refund. [SDCL 10-45A][sd-codified]
  · [SB 21][sd-act]

### Isolated mutations

Each mutation starts from a fresh copy. The test first runs a passing production assertion or verifies that the
baseline household is complete, then checks the precise assertion or coverage gap after changing one input.

| State | Changes checked |
| --- | --- |
| IL | Flat rate, personal and dependent allowances, exemption AGI cap, property rate and AGI cap, EITC and child credit match rates, child credit age limit, childless EITC age. Remove each of the six supplement keys individually. |
| KS | Single standard deduction and personal exemption, dependent and newborn exemptions, medical floor, both rates and the marginal threshold, table cutoff and last nonjoint value, EITC rate and whole-return SSN requirement. |
| SD | State, weighted local and combined sales rates, owner effective rate, gasoline excise, and missing wage schedule in place of a verified zero. |

### Scope and estimates

The ordinary wage-household paths have a complete ledger. The Kansas worksheet gap remains visible in both
above-table regression probes. Its estimated $0–$25 first band differs from direct rate arithmetic by at most $1.30.
The imported deferred credits keep their amounts and eligibility for future modeling. Illinois dependent care,
education and volunteer credit inventory, Kansas care, adoption, stillbirth, disabled veteran and housing refunds,
and South Dakota's senior and disability refund remain in the collector columns. IRS spending cells, ACS housing,
FHWA driving and population-weighted sales are estimates in each state. [Collector note][collector-note]

[collector]: https://github.com/yuorme/tax-visualizer/pull/452
[review]: https://github.com/yuorme/tax-visualizer/pull/596#issuecomment-7432297801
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
[ks-presentation]: ../sources/p4-mw-r1-ks-2026-presentation.txt
[ks-svr]: ../sources/p596-ks-svr-form.txt
[ks-svr-law]: https://www.kslegislature.gov/b2025_26/laws/079_000_0000_chapter/079_045_0000_article/079_045_0008a_section/079_045_0008a_k/
[sd-guide]: ../sources/p4-mw-sd-guide.txt
[sales]: ../sources/p4-mw-sales-2026.txt
[sd-property]: ../sources/p414-sd-property-2027.txt
[sd-codified]: ../sources/p596-sdcl-10-45a.txt
[sd-act]: ../sources/p596-sd-sb21.txt

## Batch 2 · Iowa, Indiana and North Dakota

The [collector import manifest][imports-batch2] pins 74 SHA-256 digests for three columns, eleven input
packets, the certified Iowa rate transcription and 59 extracts. The three columns and the Indiana local-income
packet have separate production hashes for the [PR #600 review][batch2-review]. The other 70 retain the collector
bytes. The Midwest registry reuses shared IDs, and twelve supplemental extracts support the production
rules. The frozen P6 inputs resolve their own source records.

### Moved P8b households

The owner and renting family keep the inputs described in batch 1. Gross wages are $101,000 and $104,000,
respectively. The owner itemizes for all three states' federal comparisons and buys 340.114966 gallons.
The renter takes the $32,200 federal standard deduction and pays $4,843 federal income tax after CTC.
FICA adds $7,650 per household. The owner adds $62.581154 in federal fuel tax, and both households have
zero other employee payroll. The three owner bills use the published aggregate property taxes divided by
aggregate property values, multiplied by $400,000. [P8b inputs and federal calculation][p8b] · [ACS inputs][acs]

**Iowa owner.** Property costs $400,000 × $3,352,387,000 ÷ $273,154,403,800 = $4,909.145821.
The $101,000 gross-wage benchmark gives $0.578824 county EMS and $97.367100 school tax using the collector
rates of 0.000573092807% and 0.096403068862%. The preliminary deduction of $18,000 interest plus property
rounds to $22,909 for Iowa. Gross state tax on $77,091 at 3.8% rounds from $2,929.458 to $2,929. Deduct the
$40 credit and add $97.945923 local tax to get $2,986.945923 of preliminary payment. That amount exceeds $1,388
sales. Subtract it, the mortgage interest and property bill from federal AGI to get $74,103.908255 taxable.
The federal table uses $74,125, giving $5,800 + 22% × $23,725, rounded to $11,020. Iowa's final taxable income
of $74,104 gives $2,816 rounded, less $40, or $2,776. Iowa fuel adds $102.034490 at 30¢. The yearly total is
**$28,005.71**.
[Iowa rate][ia-rate] · [Iowa exemption credits][ia-exemptions] · [Iowa surtax instructions][ia-surtax]

**Iowa renting family.** Iowa follows federal taxable income of $62,800. The $2,386.40 gross tax rounds to
$2,386 and is below the alternate tax of ($95,000 − $13,500) × 4.3%. The $80 joint credit and $40 dependent
credit leave $2,266. There is no EITC at this income. Local tax on $104,000 gross is $0.596017 EMS and
$100.259192 school tax. Sales at 6.94% add $832.80. The yearly total is **$15,692.66**.
[Iowa credits and alternate tax][ia-return]

**Indiana owner.** The owner bill is $400,000 × $4,574,359,600 ÷ $596,712,828,900 = $3,066.372552.
The $2,500 property deduction and $1,000 personal exemption leave $96,500. The 2.95% state tax of $2,846.75
rounds to $2,847. County tax is $101,000 × 1.730335048486% = $1,747.638399, with zero city tax. The
$4,594.638399 state and county payment exceeds $1,400 sales. Federal taxable income after payment, property
and interest is $74,338.989049. The midpoint $74,325 gives $5,800 + 22% × $23,925, rounded to $11,064.
The weighted fuel rate is (125 × $0.37 + 213 × $0.01 + 27 × $0.38) ÷ 365, giving $54.642032.
The yearly total is **$27,892.23**. [Indiana return][in-return] · [Indiana county form][in-ct40]
· [Fuel notice][in-fuel]

**Indiana renting family.** Federal AGI is $95,000. Deduct $3,000 rent and $4,500 exemptions for two adults
and the qualifying child, leaving $87,500 × 2.95% = $2,581.25, rounded to $2,581. County tax on $104,000 gross
is $1,799.548450. Sales cost $840 at 7%. The yearly total is **$17,713.55**. [Indiana return][in-return]

**North Dakota owner.** The proxy bill is $400,000 × $611,825,400 ÷ $69,589,272,800 = $3,516.779960.
Take $1,418 sales for federal SALT because it exceeds $536 of state tax and North Dakota has zero local
income tax. Federal taxable income is $100,000 − $18,000 − $3,516.779960 − $1,418 = $77,065.220040.
The $77,075 midpoint gives $5,800 + 22% × $26,675, rounded to $11,669. The projected North Dakota
resident row uses the same midpoint. Tax is ($77,075 − $49,575) × 1.95% = $536.25, rounded to $536.
The 23.025¢ fuel rate adds $78.311471. The yearly total is **$24,930.67** including the full proxy bill.
[2026 ND-1ES][nd-estimated] · [Resident table layout][nd-table]
· [North Dakota property credit][nd-prc]

**North Dakota renting family.** Federal taxable income of $62,800 falls inside the $82,800 joint zero band.
The marriage worksheet does not apply. Local tax and direct property tax are both zero. Sales at 7.09% are
$850.80, giving yearly tax of **$13,343.80**. [2026 ND-1ES][nd-estimated] · [North Dakota sales][nd-sales]

| 2026 yearly tax | IA | IN | ND |
| --- | ---: | ---: | ---: |
| NY owner | $28,005.71 | $27,892.23 | $24,930.67 |
| TX renting family | $15,692.66 | $17,713.55 | $13,343.80 |

The [household goldens][goldens-batch2] pin both elections, preliminary payment, taxable incomes, income score
including local tax, each ledger line, yearly totals, ranking eligibility and separate health cost.

### Iowa probes and supplements

- A single filer at $16,099/$16,100/$16,101 has taxable income $0/$0/$1. The first whole dollar of tax appears
  at $16,114 of wages, after $16,113 rounds to zero. The $40 credit keeps net tax at zero until $17,166,
  when gross tax rounds from $40.508 to $41. A nonsingle filer with one qualifying child receives $80 + $40.
  At $20,000 single with one child, $4,427 federal EITC × 15% rounds to $664, giving a $596 refund after $68
  of remaining tax.
  The $9,000 single reduction and $13,500 alternate exclusion are tested at and one dollar either side.
  The federal standard deduction already leaves zero taxable income at those cutoffs. Married separate filers
  who are unclaimed as dependents on other returns must meet both the $9,000 individual and $13,500 combined
  inclusive limits. [Iowa line 4][ia-line4] The Iowa withholding
  example calculates ($2,100 − $500) × 26 × 3.8% − $40, divided by 26, or $59.26. [Iowa return][ia-return]
  · [Withholding example][ia-withholding]
- The credit supplement supplies the nonrefundable status used by P6c. Removing it triggers the Iowa
  single-filer coverage gap. The schedule supplement preserves the age-55 test and full qualifying
  distribution exclusion. With $50,000 wages and $10,000 of federally taxable qualified pension income,
  age 54 leaves $43,900 taxable and $1,628 after rounding and the ordinary $40 credit. Ages 55 and 56 exclude
  the pension and owe $1,248 on $33,900. The wage-only control at age 55 owes $1,248. For the current
  recipient disability and survivor rules, see the [Iowa resident verification](p608-ia-nd.md).
  [Iowa retirement guidance][ia-retirement]
- The 99-county packet replays the 324 certified school rates and six EMS levies. The 185 mapped dissolution
  blocks contain 1,171 people assigned to Nodaway Valley and 82 to Winterset. The engine charges $8.73 in
  combined modeled local tax at $9,000 gross despite a zero Iowa line-18 base. Iowa computes both surtaxes
  from line 18, after applicable nonrefundable credits and before EITC. The Basic estimate uses the benchmark
  effective rates on gross wages and has no school-district or county selector. [Iowa surtax instructions][ia-surtax]
  · [Iowa certified rates][ia-certified] · [Dissolution crosswalk][ia-crosswalk]

### Indiana probes and supplements

The [2026 senior worksheet](p882.md) verifies the four senior profiles in both tenures, statewide and
in Adams County. All 30 Indiana comparisons pass. The owner example uses the DLGF $1,905.30 net bill.
The [December decision](https://github.com/yuorme/tax-visualizer/issues/696) permits assumed launch facts.

- With zero rent, $999/$1,000/$1,001 of wages leave $0/$0/$1 taxable, all with zero rounded tax.
  At $1,016 and $1,017, tax rounds to $0 and $1. Eligible rent of $2,999/$3,000/$3,001
  deducts $2,999/$3,000/$3,000. Owner bills at $2,499/$2,500/$2,501 deduct $2,499/$2,500/$2,500. For a joint
  couple the ordinary child yields $4,500 exemptions. The newborn yields $6,000. Ages 19 through 23 need
  student status for the additional amount. Federal EITC of $4,427 gives Indiana $443. The supplement records
  the final IT-40 income limit of $70,244, which federal 2026 eligibility already enforces. [Indiana return][in-return]
- Round each of the 92 county liabilities on $74,000 taxable, then weight by population. The statewide
  benchmark is $1,297.751286 on $75,000 gross, or 1.730335048486%. Boone's annual CT-40 rate of 1.7025%
  produces $28 on $1,674 taxable. The 1.70% and 1.71% withholding rates prorated for 273 and 92 days
  would give $29. Hamilton (1.1%), Boone (1.7025%) and Pulaski (2.85%) charge $726, $1,124 and $1,881 on
  $66,000 taxable. The statewide default gives $1,211.23 on $70,000 gross. Entering Hamilton's nominal
  rate as a gross override gives $770, $44 above CT-40 after the $1,000 exemption and $3,000 rent deduction.
  The [filed path](p608-in.md) selects the January 1 county and applies the CT-40 rate to line 7.
  [County form][in-ct40]
  · [Withholding notice][in-withholding] · [Indiana return][in-return]
- At age 65, IT-40 Schedule 5 pays $100/$50/$40 with one eligible senior or $140/$90/$80 with both eligible
  through its exclusive $1,000/$3,000/$10,000 boundaries. At 64, or at $10,000 and above, it pays zero.
  SC-40's separate filing limits are $2,500/$3,500/$5,000, with no other credits. The supplement captures
  those limits, six months' residence and the 180-day incarceration exclusion. Schedule 5 is now priced
  on the household return. Otherwise eligible dependents can claim it, so a 65-year-old
  single dependent with $900 of income qualifies for $100. [Indiana return][in-return] · [SC-40][in-sc40]
- Lake County's Worksheets A–D allow up to $300 of paid property tax ($150 separate) below
  $18,000 modified Indiana AGI ($9,000 separate). Starting at those thresholds the award is the smaller
  of paid tax and half the remaining headroom to the exclusive $18,600/$9,300 ceiling, rounded to dollars.
  At $18,300 and a $300 bill that gives $150. A $100 bill limits it to $100. The return cannot also claim the
  homeowner deduction. The engine prices both elections on a confirmed Lake claim. [Indiana return][in-return]
- Fuel retains the collector's three rates and the 1¢ inspection fee during the excise suspension. DOR confirmed
  collection resumed December 5, so the 38¢ rate is sourced to the resumption and the posted fee and excise amounts.
  [Suspension notice][in-fuel] · [Resumption notice][in-resumption]

### North Dakota probes and supplements

- The published estimated brackets have 0%, 1.95% and 2.5% rates. Single thresholds are $49,575 and $250,400.
  Head-of-household thresholds are $66,400 and $277,600. Joint thresholds are $82,800 and $304,850.
  Each supported status is tested below, at and above both transitions. Married separate is present in data
  at $41,400 and $152,425. The final 2025 resident table uses $50 bands below $100,000. Midpoint calculations
  reproduce the four printed columns. The engine projects these bands with the 2026 rates. At $49,599/$49,600
  the projected table gives $0/$1. At $99,999/$100,000/$100,001 it gives $983, using actual taxable income
  from $100,000 and the published cent-denominated top-bracket base amounts where applicable. Return amounts
  round to dollars. The final 2026 resident table is pending. [2026 ND-1ES][nd-estimated] · [2025 table][nd-table]
  · [ND-1 line 20 format][nd-rounding]
- The joint marriage credit is tested around $82,875 and at the projected $319 cap. At $70,000 per spouse,
  the single hypothetical bases are $53,900 each. Their individual rounded taxes total $168. The joint
  $487.50 rounds to $488 and the $320 difference is capped at $319. The projected spouse cutoff is
  $48,629, and the separate standard-deduction offset is $16,100. Replace the projected threshold,
  spouse cutoff and cap together once the final worksheet is available. [2025 ND-1 booklet][nd-return]
- The housing supplement records the primary-residence credit of up to $1,600, the senior/disability
  assessment credit and renter refund. An approved primary-residence credit takes a pre-relief bill of
  $1,599/$1,600/$1,601 to $0/$0/$1. The ledger currently retains the full user-entered pre-relief bill.
  An entered $1 bill with relief already included stays $1. The homestead assessment credit is capped at
  $9,000 of taxable value through $40,000 of prior-year income, and at $4,500 of taxable value at the
  50% tier through $70,000. For an eligible renter, 20% × $9,600 rent less 4% × $35,000 income gives the
  publisher's $520 example. Tests check the age-65 boundary, $70,000 inclusive limit, and $5 minimum and
  $600 cap. These property benefits are separate from the ND-1 return. [Primary residence credit][nd-prc]
  · [Homestead and renter guideline][nd-homestead]

### Isolated mutations

The probes run their baseline assertion before changing one input in a copy. Iowa covers the flat rate,
personal and dependent credits, EITC share, retirement age, and removal of the P6c refundability key.
Indiana covers the flat rate, personal and first-year exemptions, rent cap, elderly award cutoff, and Boone's
annual county return liability. North Dakota covers the zero-band start, each positive rate, marriage-credit maximum,
primary-residence cap and renter-refund maximum. [Batch 2 probes][batch2-tests]

### Review round · state payments on federal Schedule A

The four single-owner whole-dollar probes use zero premiums, spending and miles. They pin both the preliminary
state/local payment and its federal tax-table effect. Each earlier result fell just below a $50 federal table
boundary, reducing federal tax by $11.

| State | Wages / interest / property bill | Preliminary price, before local | Federal taxable | Federal tax, old → new |
| --- | --- | --- | ---: | ---: |
| IA | $105,000 / $20,921 / $2,000 | $82,079 × 3.8%, rounded, less $40 = $3,079 | $79,000 | $12,087 → $12,098 |
| IN | $100,000 / $18,674 / $1,500 | $97,500 × 2.95% = $2,876.25 → $2,876 | $75,000 | $11,207 → $11,218 |
| ND | $100,000 / $23,362 / $2,000 | Midpoint $74,625 minus $49,575, at 1.95% = $488.475 → $488 | $74,150 | $11,020 → $11,031 |
| ND | $150,000 / $45,553 / $4,000 | Actual $100,447 minus $49,575, at 1.95% = $992.004 → $992 | $97,850 | $16,234 → $16,245 |

The Indiana owner's 1.95% gross override represents Clark's $1,950 on $97,500 taxable. The above-table North
Dakota sensitivity uses a $1,605 local override to land at the federal boundary. Both other probes set local
tax to zero. Iowa uses its permitted whole-dollar election, Indiana follows mandatory return rounding, and North
Dakota follows the resident table and whole-dollar ND-1 return format. [Iowa return][ia-return]
· [Indiana rounding][in-rounding] · [North Dakota table][nd-table] · [PR #600 review][batch2-review]

| Yearly golden | IA | IN | ND |
| --- | ---: | ---: | ---: |
| NY owner | $28,005.62 → $28,005.71 | $27,891.90 → $27,892.23 | $24,930.73 → $24,930.67 |
| TX renting family | $15,693.06 → $15,692.66 | $17,713.71 → $17,713.55 | $13,343.80 |

Iowa's final tax changes by +$0.086 and −$0.40. Indiana's state tax changes by +$0.25 and −$0.25, and CT-40
reweighting adds about $0.086 and $0.089 in county tax. The North Dakota owner's resident table removes
$0.055 of state tax and the renter stays in the zero band. The federal tax amounts and election pairs in
the six moved households stay the same.

### Review round 2 · deferred college credits

- Indiana Schedule CC-40 gives a single filer with a $200 qualifying gift and $80 of IT-40 line 8 tax
  `min($200 × 50%, $100, $80) = $80`. The previous data applied 50% to the tax as well and gave $40.
  If $30 of credits specified in Bulletin 14 apply first, $50 remains and the college credit is $50.
  The $100 single/separate and $200 joint caps apply to the gift match. Final Schedule IN-ABLE confirms the
  separate ABLE credit's 20% rate and $500 cap. [CC-40][in-cc40] · [Bulletin 14][in-bulletin14] · [IN-ABLE][in-able]
- North Dakota's credit is the least of 50% of the gift, 50% of income tax before credits and the $2,500
  individual cap. A $5,000 qualified gift and $5,000 of pre-credit tax give `min($2,500, $2,500, $2,500) = $2,500`,
  up from the recorded $2,000. At $6,000 for both inputs, the same cap constrains both $3,000 half amounts.
  [NDCC §57-38-01.7(1)][nd-credit-law] · [North Dakota credit guidance][nd-school-contribution]
- Indiana's final booklet p. 26 confirms the under-19 and full-time student under-24 age tests and the full-year
  foster-child residence requirement. At 11 months the joint household probe gets two $1,000 personal exemptions
  and the $1,000 dependent exemption. At 12 months it also gets the $1,500 additional exemption, for $4,500 total.
  Legal guardianship qualifies in law but is absent from the household inputs. At $70,000 of wages with no housing
  deduction, a single filer with one otherwise eligible dependent pays `round($68,000 × 2.95%) = $2,006` in the
  engine. A legal guardian who qualifies for the extra $1,500 would pay `round($66,500 × 2.95%) = $1,962`.
  [2026 IT-40 p. 26][in-exemptions-credits]

The donation credits remain deferred. The six household goldens and federal rounding probes keep their round-one
values. [Round-two review][batch2-review-r2]

### Scope and estimates

The wage households have complete ledgers. Iowa's district and EMS gross-wage proxies, Indiana's county proxy
and North Dakota's pre-relief property bills can differ materially from filed returns.
The [Iowa retirement](p813.md) and [Indiana elderly credit](p882.md) worksheets cover the later household programs.
Iowa's 2025 low-income rules and EITC, and North Dakota's indexed marriage worksheet inputs, retain their carry-forward
or derived evidence. The states' dependent-care and other narrow-population entries remain available for later modeling.
The IRS spending, ACS housing, FHWA driving and population-weighted local defaults retain their collector
estimates. [Collector evidence][collector-note]

[imports-batch2]: ../../../../tests/us/p414-midwest/imports-batch2.json
[goldens-batch2]: ../../../../tests/us/p414-midwest/golden-batch2.json
[batch2-tests]: ../../../../tests/us/p414-midwest/batch2.test.ts
[ia-rate]: ../sources/p4-mw-ia-rate.txt
[ia-exemptions]: ../sources/p4-mw-ia-credit-law.txt
[ia-return]: ../sources/p4-mw-ia-book.txt
[ia-withholding]: ../sources/p4-mw-ia-withholding.txt
[ia-surtax]: ../sources/p4-mw-ia-local-instructions.txt
[ia-retirement]: ../sources/p414-ia-retirement.txt
[ia-certified]: ../sources/p4-mw-r1-ia-certified-schools.txt
[ia-crosswalk]: ../sources/p4-mw-r1-ia-boundary-crosswalk.txt
[in-return]: ../sources/p414-in-2026-return.txt
[in-ct40]: ../sources/p414-in-ct40.txt
[in-sc40]: ../sources/p414-in-sc40.txt
[in-withholding]: ../sources/p4-mw-in-withholding.txt
[in-fuel]: ../sources/p4-mw-in-gas-notice.txt
[nd-estimated]: ../sources/p4-mw-nd-estimated.txt
[nd-return]: ../sources/p4-mw-nd-book.txt
[nd-sales]: ../sources/p4-mw-nd-sales.txt
[nd-prc]: ../sources/p414-nd-primary-residence.txt
[nd-homestead]: ../sources/p414-nd-homestead.txt

[batch2-review]: https://github.com/yuorme/tax-visualizer/pull/600#issuecomment-7432804472
[ia-line4]: ../sources/p600-ia-taxable-income.txt
[in-resumption]: ../sources/p600-in-gas-resumption.txt
[in-rounding]: ../sources/p600-in-return-rounding.txt
[nd-table]: ../sources/p600-nd-resident-table.txt
[nd-rounding]: ../sources/p600-nd-return-rounding.txt
[batch2-review-r2]: https://github.com/yuorme/tax-visualizer/pull/600#issuecomment-7434270480
[in-cc40]: ../sources/p600-r2-in-cc40.txt
[in-bulletin14]: ../sources/p600-r2-in-college-credit-bulletin.txt
[in-able]: ../sources/p600-r2-in-able.txt
[in-exemptions-credits]: ../sources/p600-r2-in-resident-exemptions-credits.txt
[nd-credit-law]: ../sources/p4-mw-r1-nd-personal-law.txt
[nd-school-contribution]: ../sources/p600-r2-nd-school-contribution.txt

## Batch 3 · Michigan, Missouri and Nebraska

The [collector import manifest][imports-batch3] pins 85 SHA-256 digests from [collector PR #452][collector].
Ten packets and 71 extracts retain the collector bytes. The manifest retains collector hashes and adds reviewed
production hashes for the three columns and Michigan's city packet. The supplements record additional published
parameters and P6c's Nebraska liability cap classification. The frozen P6 fixtures use their own source records.
[Astra review][batch3-review]

### Moved P8b households

The [P8b owner and renter][p8b] have federal AGIs of $100,000 and $95,000 and each pays $7,650 of FICA.
The owner pays $18,000 mortgage interest and buys 340.114966 gallons, adding $62.581154 in federal fuel tax.
The renter's $32,200 federal standard deduction leaves $62,800 taxable. The $62,825 midpoint gives $7,043 gross
federal income tax and $4,843 after the $2,200 CTC. The owner bills use ACS aggregate taxes divided by aggregate
value times $400,000. Housing, fuel, spending and locality assumptions follow the collector. [ACS inputs][acs]

**Michigan owner.** The bill is $400,000 × $11,236,493,100 ÷ $989,025,120,500 = $4,544.472276. State taxable
income is $100,000 − $5,900 = $94,100. Tax is $3,999.25 at 4.25%, or $3,999 on MI-1040 line 17. The
population-weighted city rate of 0.246449407991% on $101,000 gross adds $248.913902. The $4,247.913902
payment beats $1,200 sales for Schedule A. After interest, property and income taxes, federal taxable income
is $73,207.613822. The $73,225 midpoint gives $5,800 + 22% × $22,825 = $10,821.50, rounded to $10,822.
The owner receives zero homestead credit. State fuel at 53.4¢ adds $181.621392. Yearly tax moves from
**$28,708.55 to $28,708.59**. [MI-1040 rounding][mi-rounding] · [Michigan rates and exemption][mi-withholding]

**Michigan renting family.** The two adults and one dependent exempt $17,700. At 4.25%, $77,300 taxable
gives $3,285.25, rounded to $3,285. Income is above the homestead and EITC ranges. Local tax on $104,000
gross is $256.307384. Sales at 6% add $720. Yearly tax moves from **$16,754.27 to $16,754.31**.
[Michigan rates and exemption][mi-withholding]

**Missouri owner.** The bill is $400,000 × $4,786,695,300 ÷ $581,273,749,900 = $3,293.935294. Preliminary
MO-A deduction is $18,000 plus property rounded together to $21,294, plus $7,650 of FICA. On $71,056 taxable,
the chart gives $263 + 4.7% × ($71,056 − $9,436) = $3,159.14, rounded to $3,159. The weighted city rate of
0.127479271725% gives $128.754064 on gross wages. The $3,287.754064 payment beats $1,688 sales for Schedule A.
Federal taxable income is $75,418.310642 and the $75,425 midpoint gives $11,306 rounded. The final MO-A deduction
keeps the $129 rounded city earnings tax alongside mortgage interest, property and FICA, for $29,073 after
removing the state payment. The 15% federal deduction is $1,696 rounded, leaving $69,231 taxable and $3,073
state tax. Fuel at 29.99¢ adds $102.000478. Yearly tax is **$27,304.27**. [MO return][mo-book] · [2026 chart][mo-es]

**Missouri renting family.** Combined AGI of $95,000 is $55,000 plus $40,000. The whole-percent shares are
58% and 42%. Apply these to the $62,800 subtotal after the $32,200 standard deduction, giving preliminary bases
of $36,424 and $26,376. Round each chart tax separately to $1,531 and $1,059. Add $132.578443 city tax to get
$2,722.578443 in preliminary payments. The 15% deduction on $4,843 federal tax rounds to $726. Its reported
shares are $421 and $305. Apply 58% and 42% to the $62,074 final taxable subtotal and round each to $36,003
and $26,071. Chart taxes round to $1,512 and $1,045, or $2,557 combined. Family sales are $1,012.80. Yearly tax
is **$16,195.38**. [Missouri deduction and spouse worksheets][mo-book] · [2026 chart][mo-es]

**Nebraska owner.** The bill is $400,000 × $2,240,566,000 ÷ $176,913,024,300 = $5,065.915319. Nebraska
retains interest and property on its itemized return and removes Schedule A income taxes. The $23,066 rounded
deduction leaves $76,934 taxable. The electronic schedule gives $1,514.58 + 4.55% × ($76,934 − $39,900) =
$3,199.627, rounded to $3,200. The $176 exemption credit leaves $3,024. No eligible community college payment
is supplied. The $3,024 payment beats $1,396 sales for Schedule A. Federal taxable income is $73,910.084681 and
the $73,925 midpoint gives $10,976 federal tax. At 32.7¢, state fuel adds $111.217594. Yearly tax is
**$28,285.71**. [1040N][ne-return] · [Electronic schedule][ne-schedule] · [Form PTC][ne-ptc]

**Nebraska renting family.** The $17,700 joint standard deduction leaves $77,300. The schedule gives
$1,651.88 + 4.55% × ($77,300 − $49,530) = $2,915.415, rounded to $2,915. Three $176 credits leave $2,387.
Neither household hits the federal liability cap or receives an EITC. Nebraska city and county income taxes
are zero. Sales add $837.60, yielding **$15,717.60** yearly. [1040N][ne-return] · [Electronic schedule][ne-schedule]

| 2026 yearly tax | MI | MO | NE |
| --- | ---: | ---: | ---: |
| NY owner | $28,708.59 | $27,304.27 | $28,285.71 |
| TX renting family | $16,754.31 | $16,195.38 | $15,717.60 |

The [household goldens][goldens-batch3] pin elections, preliminary payments, all state bases and federal
subtractions, combined income tax, ledger amounts, yearly totals, ranking eligibility and health costs.

### Michigan probes and supplements

The [2026 senior and blind worksheet](p870.md#michigan) adds eight signed returns. The four workers pass
the pinned comparison. [Four retiree differences](p870.md#evidence-and-limits) remain under
[#736](https://github.com/yuorme/tax-visualizer/issues/736).

- The exemption floor is $5,900 single and $17,700 for two adults and one dependent. Single wages $5,911
  and $5,912 give tax of $0 and $1. The 30% EITC share gives $1,328 on $4,427 federal EITC at $20,000 with one
  qualifying child. On $349 of state tax, the refund brings the state line to −$979. [Michigan return][mi-rounding]
- The indexed homestead estimate carries $169,800 taxable value, $64,100 resources before phase-out and a $1,900
  cap from the 2025 amounts of $165,400, $62,500 and $1,900 using CPI-U 321.943 ÷ 313.689, rounded to $100.
  Half of market value proxies for taxable value. At $30,000 of resources, the $960 contribution is 3.2%.
  A $961 bill gives $1 after rounding 60% of the excess. Bills of $4,125, $4,126 and $4,127 give $1,899,
  $1,900 and $1,900. Market value $339,600 gives $169,800 taxable and $339,601 rounds to $169,801, above the cap.
  At $1,000 monthly rent, 23% of $12,000 is $2,760 and the credit is 60% of $1,800, or $1,080.
  A capped claim falls from $1,900 to $1,710 at $64,101 and from $190 to zero at $73,101. The test exercises
  every intervening step. [MCL 206.520][mi-homestead] · [MI-1040CR worksheet][mi-rounding] · [CPI-U][mi-cpi]
- The 24 city levies use the same-residence/work $75,000 benchmark. Round Detroit's $1,785.60 to $1,786,
  Saginaw's $1,113.75 to $1,114, and Battle Creek, Benton Harbor and Springfield from $742.50 to $743 each.
  The other 19 liabilities already land on whole dollars. Weight the filed amounts by Census population
  including untaxed areas. The resulting uniform proxy gives $184.837056 at benchmark (formerly $184.807100).
  A 2.4% gross rate override gives $1,800 for a $75,000 Detroit taxpayer who owes $1,786. Intercity credit needs
  residence and work cities. For example a $75,000 Battle Creek resident working in Detroit can credit about
  $371 of Detroit nonresident tax against Battle Creek tax.
  [City inventory][mi-cities] · [Detroit return][mi-city-round]
  · [Saginaw return][mi-saginaw-round] · [Battle Creek instructions][mi-bc-round] · [Benton Harbor return][mi-bh-round]
  · [Springfield return][mi-sf-round] · [Battle Creek intercity credit][mi-bc-intercity]
- MI-1040 line 9b's estimated $3,500 special personal exemption comes from $1,800 × 319.997 ÷ 165.500,
  rounded to the nearest $100. A $75,000 head of household with a qualifying permanently disabled dependent
  would multiply $59,700 by 4.25%, or $2,537 rounded. The engine only applies the two ordinary exemptions
  and produces $2,686, an estimated $149 overstatement. [MCL 206.30][mi-special-exemption]
  · [CPI-U][batch3-cpi-all] · [CPI-U base fiscal year][batch3-cpi-base]
- The farmland worksheet limits the sum of the farmland and homestead credits to eligible tax on and off
  the agreement. On $10,000 resources and $3,000 qualifying property tax all under agreement, tentative
  farmland relief is $3,000 − 3.5% × $10,000 = $2,650. The $1,608 homestead award leaves $1,392 of farmland
  credit, a $1,258 reduction from the uncapped worksheet. The engine pays the homestead award and lacks
  the farmland credit. [MI-1040CR-5 lines 7 and 15–20][mi-guide]
- The heating fuel cap estimates $3,765 × 290.175 ÷ 272.774 = $4,005. Table B income ceilings use
  329.656 ÷ 319.205, giving $19,201, $25,837, $32,479 and $35,348. Both ratios use August-ending windows,
  omit unavailable October 2025 and cap growth at 10%. Table A estimates a minimum $1 credit at 110% of
  the HHS poverty guideline before proration, giving a one-exemption allowance of $615. At $10,000
  resources with separately billed heat, the standard credit estimates ($615 − $350) × 60% = $159.
  With $5,000 of qualifying fuel costs, the alternative estimates ($4,005 − $1,100) × 70% × 60% = $1,220
  rounded, so it wins. The 60% proration carries forward from 2025. The engine lacks the heating credit
  and expense input. [MCL 206.527a][mi-heating-law] · [2025 worksheet][mi-guide]
  · [HHS poverty guidelines][batch3-poverty] · [Household energy CPI-U][batch3-cpi-energy]
  · [All-items CPI-U][batch3-cpi-all]
- The supplement records the 40% senior alternate rent threshold, the 10% service-charge rent share and
  six-month residency. The engine uses ordinary private housing and does not support the alternate computation
  or actual cap-assessed property value. PA 24 allows the federal qualified-tip and qualified-overtime
  deductions in 2026–2028. The contract supplies generic wages and does not carry those deductions into Michigan
  taxable income. A $10,000 deduction would save $425. At $30,000 resources and $1,000 monthly rent,
  the 23% ordinary rent share gives $1,080 of homestead credit, while the 10% service-charge share gives $144.
  For a $6,000 property bill at the same resources, an actual taxable assessment at the $339,600 limit allows
  $1,900, while one dollar above it allows zero. [MCL 206.520][mi-homestead] · [Treasury PA 24 update][mi-tips]
- An owner earns $65,000, pays $6,000 in property tax and $15,000 in mortgage interest, and enters zero local
  income tax. Line 17 gives $2,512, and the $1,900 capped homestead credit falls to $1,710 after phase-out.
  The engine subtracts this credit from current-year income-tax payments and passes $802 into federal Schedule A.
  It gives $43,198 federal taxable and $4,933 federal tax. If the owner pays both taxes in 2026 and receives
  the 2026 homestead credit in 2027, current-year Schedule A includes all $2,512 of income tax and $6,000 of
  property tax. Federal taxable income is $41,488 and tax is $4,729, a $204 difference. The next-year property
  tax recovery is subject to the federal tax benefit rule. [Michigan booklet, page 3][mi-rounding]
  · [Schedule A line 5b][mi-salt]

### Missouri probes and supplements

- MO-1040ES uses the zero band through $1,348, six subsequent cutoffs through $9,436, and a 4.7% top rate.
  Its $4,000 and $12,300 cases round to $60 and $398. The tests check $1 below, at, and $1 above every cutoff.
  The standard amounts are $16,100 single/separate, $24,150 head of household and $32,200 joint, with the
  carried $1,400 head-of-household exemption. The federal deduction changes rates above $25,000, $50,000,
  $100,000 and $125,000 of Missouri AGI. At $20,000 with a child, $885 of potential Working Family Tax Credit
  is limited to $57 of state tax. The joint probe uses $42,000 and $5,000 wages with two qualifying children.
  Whole-percent shares of 89% and 11% allocate the $14,800 taxable subtotal to $13,172 and $1,628. The two
  schedule taxes round to $439 and $6. The combined credit is 20% of $3,975 federal EITC, or $795, capped at
  $445, leaving zero state tax and a rankable household. The engine reports a combined-spouse gap and
  leaves the household unranked. [2026 chart][mo-es] · [WFTC][mo-wftc] · [Worked return][mo-joint-wftc]
- MO-1040 allocates the combined taxable subtotal by rounded AGI shares. Allocating deductions against each
  spouse's original AGI would have shifted $100 between the P8b renter taxable bases. The federal subtraction
  uses federal line 29, the refundable American Opportunity Credit. The engine rejects a nonzero aggregate
  other refundable credit. At $75,000 AGI, $8,000 federal line 22 and $1,000 on line 29, the required deduction
  is $1,050 rather than the $1,200 obtained when line 29 is zero. The P8b wage households have no line 29 amount.
  [MO-1040 lines 9, 10, 26 and 27][mo-book]
- A new $2,500 accessibility renovation in 2026 earns zero. The statute preserves redemption of authorizations
  issued through December 31, 2025. The adoption limit estimates $10,903, using $10,616 × July 2025 CPI-U
  323.048 ÷ July 2024 CPI-U 314.540. Both credit programs remain deferred. [RSMo 135.562(9)][mo-accessibility]
  · [DOR adoption rule][mo-adoption-rule] · [DOR 2025 amount][mo-adoption] · [CPI-U][batch3-cpi-all]
- Kansas City and St. Louis use 1% of covered earnings. The $75,000 wage benchmark gives $750 in either city
  and $95.609454 after weighting the two cities and untaxed areas. Both cities' packet rows reproduce production.
  Kansas City's return has cents columns and St. Louis E-1 gives no whole-dollar instruction. The 1% city
  override on gross wages cannot account for taxable-pay adjustments. A $5,000 qualifying deferral would
  lower Kansas City tax by $50. [Kansas City][mo-kc] · [Kansas City form][mo-kc-form] · [St. Louis form][mo-stl-form]
- RSMo 135.030 gives inclusive income ceilings of $42,200 single owner, $38,200 single other, $48,000 joint
  owner and $41,000 joint other. Property tax and rent equivalents cap at $1,550 and $1,055. At $14,300 the
  contribution rate is zero, then the rate accumulates 0.0625 percentage points per $495 to 2%. The state
  table uses income midpoints and $25 tax bands. RSMo 135.010 adds a 20% rent equivalent, spouse income
  adjustments of $5,800 or $2,800, and the claimant tests starting at age 65 or age 60 with qualifying
  survivor benefits. The veteran pathway requires a 100% service-connected disability. The household contract
  caps adults at 64 and lacks the qualifying disability and survivor facts.
  A $14,000 wage claimant with $1,550 eligible property tax would qualify up to the statutory maximum if
  eligible. The ordinary age-64 household produces zero, and the age-65 scenario is rejected. The final 2026
  credit chart is pending. [Claimant definitions][mo-ptc-eligibility] · [Qualified taxes][mo-ptc-qualified]
  · [Statutory table][mo-ptc-law]

### Nebraska probes and supplements

The [2026 senior worksheet](p852.md) uses a 2025 Lincoln bill paid in 2026. The school credit reduces the
bill. All four owners claim $52 on Form PTC. The federal liability limit clears both retirees’ resident tax.

| Nebraska household | Renter | Owner |
| --- | ---: | ---: |
| Single retired | $1,015.50 | $4,483.51 |
| Joint retired | $1,577.93 | $5,045.94 |
| Single working with pension | $35,046.59 | $38,514.61 |
| Joint working | $11,033.46 | $14,501.47 |

- The tests cover all four published schedule columns at each cutoff, the standard deduction floors and the
  $176 credit per taxpayer, spouse and dependent. Form 1040N line 15 uses the schedule for electronic filing.
  The optional paper table counts in $100 bands through $79,860, with early bands published separately.
  The last single row gives $3,330 versus $3,333 electronically at $79,860. The printed paper overflow
  worksheet starts at $3,333 and adds 4.55% of income above $79,860. This filing method is outside the
  household election contract. [Form 1040N][ne-return] · [Electronic schedule][ne-schedule] · [Paper table][ne-paper]
- The $5,000 exclusive additions threshold for the federal liability cap is applied after the personal credit
  and before the 10% refundable EITC match. At $1,000 gross state tax, $176 personal credit, $300 federal tax
  before credits and $100 Nebraska EITC, result is $200 at $4,999 net additions and $724 at $5,000 and $5,001.
  The P6c supplement classifies the $524 adjustment as nonrefundable and the $100 EITC as refundable.
  An isolated refundability mutation fails the classification check even when net tax stays $200.
  The production household contract supplies wage-only AGI.
  [Federal liability cap law][ne-cap] · [Form 1040N][ne-return]
- Nebraska's deferred School Readiness staff credit publishes $2,436, $2,754, $3,072, $3,389 and $3,707
  across levels 1–5. The retired projections exceeded those amounts by $6, $7, $7, $9 and $9.
  [Nebraska Level 1–5 classification table][ne-staff-2026]
- Form PTC credits 100% of qualifying community college taxes actually paid. The publisher's example has
  $259 + $275 + $119 + $247 = $900 eligible across parcels and years. The total-bill input cannot identify
  that component. A bill of $4,500 produces zero under the conservative proxy and $900 if 20% were
  separately identified as eligible. Renter property tax and this credit both stay zero. [Form PTC][ne-ptc]
- The 2026 elderly/blind standard-deduction additions of $2,050 single/head and $1,700 per married person and
  condition are collected for future coverage. Form 2441N adds expense caps of $3,000 and $6,000 and an age-19
  threshold for a child providing care. The refundable credit and other narrower Nebraska credits remain
  deferred. [2026 1040N-ES][ne-es] · [2026 Form 2441N][ne-care]

### State payments on federal Schedule A

Each homeowner earns $100,000, pays a $2,000 property bill and enters zero local earnings tax. The tests move
mortgage interest by one dollar and disable state rounding independently. The federal results use the 2026
bracket schedule evaluated at the $50 row midpoint. [Federal tax evidence][irs]

| State | Mortgage interest | State payment after rounding | Federal taxable | Federal tax | Yearly tax |
| --- | ---: | ---: | ---: | ---: | ---: |
| MI | $19,001 | $3,999 | $75,000 | $11,218 | $24,867 |
| MO | $19,868 | $3,132 | $75,000 | $11,218 | $23,921 |
| NE | $19,977 | $3,073 | $74,950 | $11,207 | $23,930 |

- Michigan's unrounded $3,999.25 leaves $74,999.75 taxable and $11,207 federal tax. The rounded payment uses
  $75,025 as the federal midpoint. One more dollar of interest gives $74,999 taxable and $11,207.
- Missouri's preliminary taxable income is $100,000 − $19,868 − $2,000 − $7,650 = $70,482. On that amount the
  chart gives $3,132.162. Without state rounding, federal taxable is $74,999.838, leaving $11,207 federal
  tax. Correct rounding leaves $75,000 taxable, so the final Missouri federal deduction is $1,683,
  with $68,799 taxable and $3,053 state tax. One more dollar of interest gives $74,999 taxable.
- Nebraska's preliminary $78,023 taxable gives $3,249.1765 under the electronic schedule. After the $176 credit,
  the unrounded $3,073.1765 leaves $74,949.8235 taxable and $11,196 federal tax. Rounding brings federal taxable
  income to $74,950 and the midpoint to $74,975. One more dollar of interest gives $74,949 taxable.

The Michigan city-rounding probe uses $99,012 wages, $17,811 interest, $2,000 property tax and the default city
rate. Michigan line 17 rounds $93,112 × 4.25% to $3,957. Before rounding the five city benchmarks, Schedule A
included $243.974941 of weighted city tax, leaving $75,000.025059 taxable. It now includes $244.014488,
leaving $74,999.985512. The federal midpoint falls from $75,025 to $74,975 and federal tax moves from
$11,218 to $11,207. The weighted proxy can retain fractions after weighting the filed liabilities.
[City rounding][mi-city-round] · [Federal tax evidence][irs]

### Isolated mutations and coverage

The [production tests][batch3-tests] mutate each rounding path independently. Other mutations change the MI
schedule, exemption, EITC and homestead parameters, an MI and an MO city levy, MO chart base and standard deduction,
the deferred MO circuit-breaker ceiling and rent share, and NE brackets, standard deduction, personal exemption,
federal liability cap and eligible property share. The tests first establish the expectation against production,
then require the altered data to fail that assertion.

The 2025 state return procedures used for Michigan and Missouri remain carry-forwards where final 2026 guidance
was unavailable. Michigan's homestead and home-heating inputs retain their documented inflation estimates.
Population-weighted taxes, ACS housing, FHWA driving, IRS spending and projected rates retain their collector
evidence. The ordinary wage-household scope excludes the special claimant and paper-filing cases above.

[imports-batch3]: ../../../../tests/us/p414-midwest/imports-batch3.json
[goldens-batch3]: ../../../../tests/us/p414-midwest/golden-batch3.json
[batch3-tests]: ../../../../tests/us/p414-midwest/batch3.test.ts
[mi-rounding]: ../sources/p414-mi-return-rounding.txt
[mi-withholding]: ../sources/p4-mw-mi-withholding.txt
[mi-homestead]: ../sources/p4-mw-mi-homestead-law.txt
[mi-cpi]: ../sources/p4-mw-mi-cpi.txt
[mi-cities]: ../sources/p4-mw-mi-city-comparison.txt
[mi-detroit]: ../sources/p414-mi-detroit.txt
[mi-tips]: ../sources/p414-mi-tips-overtime.txt
[mi-salt]: ../sources/p414-mi-federal-salt.txt
[mo-book]: ../sources/p4-mw-mo-book.txt
[mo-es]: ../sources/p4-mw-mo-estimated.txt
[mo-wftc]: ../sources/p4-mw-mo-eitc.txt
[mo-kc]: ../sources/p4-mw-mo-kc.txt
[mo-stl]: ../sources/p4-mw-mo-stl.txt
[mo-ptc-eligibility]: ../sources/p414-mo-ptc-eligibility.txt
[mo-ptc-qualified]: ../sources/p414-mo-ptc-qualified-tax.txt
[mo-ptc-law]: ../sources/p4-mw-r1-mo-property-law.txt
[ne-return]: ../sources/p4-mw-ne-return.txt
[ne-schedule]: ../sources/p4-mw-ne-schedule.txt
[ne-ptc]: ../sources/p4-mw-ne-ptc.txt
[ne-paper]: ../sources/p414-ne-paper-table.txt
[ne-cap]: ../sources/p4-mw-ne-liability-cap.txt
[ne-es]: ../sources/p4-mw-ne-estimated.txt
[ne-care]: ../sources/p414-ne-2441n.txt

[batch3-review]: https://github.com/yuorme/tax-visualizer/pull/607#issuecomment-7435195312
[mi-city-round]: ../sources/p607-mi-detroit-return.txt
[mi-saginaw-round]: ../sources/p4-mw-mi-city-saginaw.txt
[mi-bc-round]: ../sources/p607-mi-battle-creek-whole-dollars.txt
[mi-bc-intercity]: ../sources/p4-mw-mi-city-battle-creek.txt
[mi-bh-round]: ../sources/p607-mi-benton-harbor-return.txt
[mi-sf-round]: ../sources/p607-mi-springfield-return.txt
[mi-special-exemption]: ../sources/p607-mi-special-exemption.txt
[mi-heating-law]: ../sources/p607-mi-heating-law.txt
[mi-guide]: ../sources/p4-mw-mi-guide.txt
[batch3-cpi-all]: ../sources/p607-bls-all-items.txt
[batch3-cpi-base]: ../sources/p607-bls-all-items-base.txt
[batch3-cpi-energy]: ../sources/p607-bls-household-energy.txt
[batch3-poverty]: ../sources/p607-hhs-poverty.txt
[mo-joint-wftc]: p6c-mw.md#missouri-joint-wftc
[mo-accessibility]: ../sources/p607-mo-accessibility-law.txt
[mo-adoption-rule]: ../sources/p607-mo-adoption-rule.txt
[mo-adoption]: ../sources/p4-mw-r1-mo-adoption.txt
[mo-kc-form]: https://www.kcmo.gov/home/showpublisheddocument/12244/638429804274070000#page=1
[mo-stl-form]: https://www.stlouis-mo.gov/government/departments/collector/earnings-tax/documents/e-1-form.cfm
[ne-staff-2026]: ../sources/p607-ne-readiness.txt

## Batch 4 · Minnesota and Wisconsin

Both 2026 columns start with collector commit `efff0289f6e0ef995427ae7349f2783f4ba0cbca`.
The batch manifest covers 70 collector files, including the two original columns, six derivation packets
and the shared or state-specific extracts. The two columns have separate production digests. The schedule
supplements use P6b's transcriptions of the resident tax tables. The credit supplements supply the P6c
worksheet parameters and Wisconsin's two school credit tables. Minnesota's November M1 resident booklet
is a final draft. The Wisconsin Form 1 booklet and Schedule H instructions are final. An independent read of the cached
tables matched 3,604 Minnesota and 4,008 Wisconsin resident tax cells and all 294 Wisconsin sliding
deduction rows. Both Schedule H tables matched the printed bands, including the separate zero row
and open-ended terminal rows.
[Import manifest][mw4-imports] · [MN resident booklet][mw4-m1] · [WI Form 1 booklet][mw4-wi]

### Moved P8b households

The [P8b fixtures][p8b] carry the owner's $100,000 federal AGI and the renter's $95,000 AGI across columns.
The two households each owe $6,200 Social Security and $1,450 Medicare. The owner uses $18,000 mortgage
interest and the ACS aggregate owner-tax to aggregate owner-value ratio times $400,000. The owner's
10,000 miles at 8 L/100 km come to 340.114966 US gallons after multiplying by 1.609344 km/mile and
dividing by 3.785411784 L/gallon. Federal fuel tax is $62.581154. The renter uses the $32,200 federal
standard deduction. The $62,825 midpoint yields $7,043 federal tax before the $2,200 child credit,
for $4,843 net. [ACS inputs][acs]

**Minnesota owner.** Property tax is $400,000 × $6,995,781,900 ÷ $692,218,894,900 = $4,042.525826.
M1SA includes $4,043 and $18,000 mortgage interest, leaving $77,957 taxable. The $77,900–$77,999
single tax-table row gives $4,818. M1MT tentative tax rounds to $1,816 after the $73,100 exemption
on $100,000 alternative taxable income, so the addition is zero. Schedule A line 5a carries $4,818
plus 0.44% of $101,000 ($444.40). Federal taxable income is $72,695.074174 using the full-precision
property estimate. The $72,675 midpoint gives $5,800 + 22% × $22,275 = $10,700.50, rounded to $10,701.
Sales are $1,628. Fuel is $113.509876, with $0.327 per gallon for 242 days and $0.347 for 123 days.
The modeled yearly total is **$29,460.02**, including the full property bill. The M1PR gap is below.
[M1 instructions][mw4-m1] · [Paid Leave rates][mw4-leave] · [Federal paid-leave treatment][mw4-leave-salt]

**Minnesota renter.** Combined AGI less the $30,600 standard deduction and $5,300 dependent exemption
leaves $59,100 taxable. M1's joint cell gives $3,316. M1MA selects the $40,000–$40,999 lesser-earner
row and $59,000–$68,999 joint-taxable column, for $142 of credit and $3,174 tax. The $2,188 M1CWFC
amount is fully phased out. Renter income after the $7,420 dependent subtraction is $87,580, above
$79,330. Paid Leave on $64,000 and $40,000 gross is $457.60, including Section 125 premiums and the
traditional deferral in the wage base. Sales are $976.80. Yearly tax is **$17,101.40**.
[M1MA][mw4-m1ma] · [M1CWFC][mw4-m1cwfc] · [Rent worksheet][mw4-rent]

**Wisconsin owner.** The bill is $400,000 × $7,411,078,800 ÷ $647,179,027,200 = $4,580.543243.
The $4,344 sliding deduction and $700 exemption leave $94,956 taxable. The Form 1 single cell is
$4,429. Schedule 1 gives 5% of ($18,000 − $4,344), or $683. School property credit reaches $300.
The $3,446 net payment exceeds sales tax of $1,144. Federal taxable income is $73,973.456757.
The $73,975 midpoint gives $5,800 + 22% × $23,575 = $10,986.50, rounded to $10,987. State fuel is
$111.897824 at 32.9¢. Yearly tax is **$27,982.02**. [Form 1 tables and schedules][mw4-wi]

**Wisconsin renter.** At $95,000 joint AGI, the standard deduction is $12,745 and three exemptions
total $2,100, leaving $80,155 taxable. The joint cell gives $3,443. The school credit reaches $300
on $18,000 rent using the heat-included column. Schedule 2 gives $480 on the $16,000 capped lesser
earnings. Income is above the homestead and EITC ranges, and the couple owes $2,663. Sales are
$686.40. Yearly tax is **$15,842.40**. [Form 1 and school credit tables][mw4-wi]

### Minnesota probes

- The published rate floors are checked for each filing status. M1 uses 901 rows through $89,999.
  At $89,999 the single cell is $5,634. At $90,000, $1,782.09 + 6.8% × ($90,000 − $33,310) rounds
  to $5,637. The November draft's MFS excess label says $96,470. Its bracket and the final inflation
  bulletin both use $96,740. The published base amounts and whole-dollar step govern M1 line 10.
  The standard-deduction probes check the $15,300 single, $23,000 head and $30,600 joint taxable
  floors with the $5,300 exemption. At $244,416 the 3% deduction reduction rounds to zero.
  At $244,417 it rounds to $1. Above $337,800, the first $93,400 reduces the deduction by $2,802
  and the 10% step adds $1 from $337,805. The single dependent exemption first drops from $5,300
  to $5,194 at $244,501 AGI. [2026 brackets][mw4-mn-brackets] · [M1 instructions][mw4-m1]
- M1CWFC starts at 4% of up to $9,690, or $388 once rounded. Each young child adds $1,800.
  The one-child credit starts to decline in whole dollars at $32,685 nonjoint and $38,775 joint.
  The older-only phase-out uses 9%, moving the first rounded reduction to $32,686. The young-child
  credit falls to $1 at $50,909 and $0 at $50,910. Ages 18 and 19 probe the older-child and student
  rules. [M1CWFC][mw4-m1cwfc]
- An M1MA publisher example gives $9 at $47,500 lesser earnings and $164,000 joint taxable income.
  At $124,999 lesser wages and $125,000 higher wages, joint taxable is $219,567 and the last M1MA
  table row gives $524. At $125,000 each, the $30,600 joint deduction is reduced by $168, leaving
  $219,568 taxable and $14,498 joint tax. The direct schedule rounds the two single taxes on $109,700
  and $109,868 to $6,979 and $6,993, giving a $526 credit. The single schedule supplement carries
  the brackets and printed base amounts for M1MA lines 12 and 16. The top direct bracket is probed at
  $238,189 and $125,000 wages: AGI $363,189, deduction $30,600 − $5,341 = $25,259, joint taxable $337,930.
  Line 11 is $109,700, tax $6,958.25 + 7.85% × $270 = $6,979. Line 15 is $228,230, tax
  $14,315.27 + 9.85% × $25,080 = $16,786. Line 17 is $23,789.82, or $23,790. Line 19 is
  $23,790 − $6,979 − $16,786 = $25 (page 39 single schedule). The renter probe on the second 0.014 row gives
  $1,786 at $22,749 and $1,785 at $22,750 wages with $1,250 monthly rent.
  [M1MA][mw4-m1ma] · [M1MA example][mw4-m1ma-example] · [M1 instructions p. 39][mw4-m1]
- M1RENT uses 17% of annual rent. At $36,000 adjusted household income, $14,700 rent gives $2,499
  in rent tax and the table cell of $1,391. $14,706 rent rounds to $2,500 rent tax. The worksheet
  subtracts $648 and applies 75%, yielding $1,389. $14,712 gives $2,501 and a $1,390 award.
  At $20,750 wages and $1,250 monthly rent, 17% of $15,000 gives $2,550. Step 4 uses the exact
  0.014 factor to round $290.50 to $291. After the threshold and 15% copay, the credit rounds to
  $1,920. The seven worksheet threshold entries with conversion artifacts now use the printed decimals.
  At high rent, $74,809 gives $1,250 and $74,810 gives $690. The final band gives $270 through
  $79,329, then $0. The statute allows dependent subtractions for the first five, totaling $31,800.
  A sixth dependent adds zero. At $111,129 with five or six dependents, adjusted income is $79,329.
  The $5,300 senior or disability subtraction is retained as data. The household contract currently
  covers ordinary workers through age 64 without an adult disability field. [M1RENT][mw4-m1rent] ·
  [Rent worksheet][mw4-rent] · [Statute][mw4-rent-law]
- Paid Leave uses the maximum employee share of 0.44% of gross covered wages, capped at $185,000
  independently for each worker. At $184,999, $185,000 and $185,001, the annual contribution is
  $813.9956, $814 and $814. A second worker with $10,000 adds $44 after the first worker reaches
  the cap. Employer-paid shares and private plans are outside the default. [DEED rate and cap][mw4-leave]
- Combined sales at 8.14% and the weighted 1.26% local component retain estimate flags. The statutory
  rate is 6.875%. Motor gasoline adds $0.326 excise and debt surcharge plus $0.001 inspection, and
  the $0.02 cleanup fee applies July 1 through October 31. Uniform annual driving weights the fee
  by 123 of 365 days. [Weighted sales][mw4-sales] · [Minnesota fuel updates][mw4-fuel] · [EIA][mw4-eia]

### Wisconsin probes

- The four filing statuses use the published brackets. Form 1 line 12 takes 1,002 resident table rows
  below $100,000 and rounds the computation worksheet to whole dollars from $100,000. The schedule
  uses the existing table-then-rounded-brackets program. The table supplements name each status's
  published amount `tax`, the column that program reads. Thirty-six worksheet probes cover all four
  statuses, including the first worksheet dollars and the top-rate boundaries. For joint $28,653 taxable,
  the Smiths example gives $1,079, versus $1,075 on the prior row.
  The sliding single deduction is $13,960 at $19,999 and $13,944 at $20,000. At $94,999
  it is $5,004, and at $95,000 it is $4,944. The credits use the household's actual Wisconsin
  deduction under the existing federal elections. [Form 1 instructions][mw4-wi]
- Form 1 line 31 multiplies federal EITC by 0%, 4%, 11% or 34% for zero, one, two or at least three
  qualifying children. At $20,000 of wages the federal amounts for one through three children are
  $4,427, $7,316 and $8,231. The Wisconsin refundable amounts are $177, $805 and $2,799.
  [Form 1 line 31][mw4-wi]
- Schedule H Table A gives zero through $8,059, then $5 through $8,174 and $15 starting at $8,175.
  With a $500 bill those bands yield $404, $396 and $388 from Table B. At $8,000 household income,
  property-tax pairs $259/$260, $499/$500 and $749/$750 give $204/$212, $396/$404 and $596/$604.
  At $24,679 income with a $1,600 bill, the $1,460 eligible maximum less the $1,457 contribution
  leaves $3 and a $10 award. At $24,680 the award is zero. With a $500 bill, age 18 is the first eligible
  age for a wage earner. A claimant with no earned income qualifies from age 62 under the ordinary facts.
  [Schedule H instructions][mw4-wi-h]
- Form 1 line 17b gives $11 at $99 paid and $14 at $100. The last row gives $299 through $2,499,
  then $300 from $2,500. The heat-included renter column gives $143 at $5,999, $145 at $6,000
  and $300 from $12,500. On the $15,000 wage owner, only $12 of the $300 school entitlement
  fits the Wisconsin liability. The refundable $676 homestead credit still pays in full.
  [Form 1 school credit tables][mw4-wi]
- The 5% statutory sales rate is exact. The 0.72% local and 5.72% combined values use the population-weighted
  January snapshot. The 32.9¢ gasoline default adds the 30.9¢ excise and 2¢ inspection fee from both EIA
  snapshots. The gas default carries the matching snapshots across 2026 as an estimate.
  [Weighted sales][mw4-sales] · [EIA January][mw4-eia] · [EIA July][mw4-eia-july]

### Federal row edges and engine follow-ups

At $100,000 wages, a $2,000 bill and $39,034 mortgage interest, the Minnesota M1 base is $58,966
and the table gives $3,526. Adding $440 Paid Leave gives a $3,966 Schedule A line 5a payment.
The Wisconsin owner at $80,000 wages, a $2,000 bill and $20,698 interest has $72,556 Wisconsin
taxable after the $6,744 deduction and $700 exemption. Form 1 gives $3,242. Schedule 1 subtracts
$698 and the school credit subtracts $242, leaving a $2,302 payment. Each federal return has
$55,000 taxable and $6,818 tax. Increasing each mortgage interest input by $1 keeps the state payments
and reduces federal taxable income to $54,999 and federal tax to $6,807. Both local wage taxes are
verified zero in the ordinary resident case. The shared tests also exercise both states' federal row edges.
[M1 instructions][mw4-m1] · [Form 1 instructions][mw4-wi] · [Shared row-edge tests][mw4-shared-edge]

**Minnesota Paid Leave on Schedule A.** At $100,001 wages, a $2,000 bill and $39,035 interest, the
M1 base remains $58,966 and state tax remains $3,526. If the employer withholds $17.60 on each of
23 checks of $4,000 and $35.20 on one check of $8,001, the total withheld is $440.00. Schedule A
line 5a is $3,966, federal taxable is $55,000, and federal tax is $6,818. The engine transfers the
raw annual premium of $440.0044. Line 5a becomes $3,966.0044, placing federal taxable at $54,999.9956
and federal tax at $6,807. The payroll program reads only the statutory rate and cap and Schedule A
sums its raw output. The data has no field for cent precision at the transfer.
[DEED rate and cap][mw4-leave] · [IRS Rev. Rul. 2025-4][mw4-leave-salt] · [Engine issue #627][mw4-627]

**Minnesota homeowner refund.** The 2025 M1PR uses prior-year household income and property tax
payable in 2026. The maximum qualifying income is exclusive at $142,490. The 2026 draft uses property
taxes payable in 2027, with a $147,110 exclusive limit. Only the earlier return adds a one-time 14.88%
to the regular award. With $100,000 prior-year household income and a $4,000 qualifying bill, the
2025 worksheet gives ($4,000 − 2.2% × $100,000) × 63% = $1,134. Line 17a adds $169, giving $1,303.
Assume stable income and the same owner across years, no special increase, and receipt in 2026.
With $18,000 interest, the model applies no refund and prices $27,626 yearly. M1SA line 5 and federal
Schedule A reduce the bill to $2,697 after same-year receipt. Minnesota taxable rises from $78,000
to $79,303 and state tax rises from $4,824 to $4,913. With $440 Paid Leave, federal taxable is $73,950
and federal tax is $10,987 instead of $10,712. With the $1,303 refund, yearly tax would be $26,687.
The production credit registry lacks the M1PR formula and the itemization path lacks a current-year
refund input. Schedule M1PR-SR requires at least a $100 increase and subtracts the greater of $100 or
12% of the adjusted prior bill. It then awards 60% of the positive remainder, capped at $1,000.
For a bill that rises from $500 to $700 on the same home with no adjustments, line 8 is $200,
line 10 is $100, and the special refund is $60. [Schedule M1PR-SR lines 8–13][mw4-m1pr-special]
[2025 M1PR pp. 9 and 23][mw4-m1pr-payable] · [2026 M1PR][mw4-m1pr-27] · [M1SA line 5][mw4-m1sa] ·
[IRS refund treatment][mi-salt] · [Engine issue #627][mw4-627]

**Wisconsin computation worksheet.** At $104,515 wages, the $3,804 standard deduction and $700
exemption leave $100,011 taxable. The worksheet gives 5.3% × $100,011 − $603.54 = $4,697.043,
which rounds to $4,697 on Form 1 line 12. With $24,073 interest and a $2,000 bill, the $1,013
itemized credit and $242 school credit leave $3,442 for Schedule A line 5a. The resulting $75,000
federal taxable income gives $11,218 federal tax and $24,655.3975 yearly.
The shared row-edge test independently computes the Schedule 1 credit as 5% of the positive
mortgage-interest excess over the Wisconsin standard deduction. It takes line 17b from the printed
school credit owner table. Both credits reduce the expected payment before the federal comparison.
Reverting the Wisconsin schedule to unrounded tax leaves the expected payment at $3,442, but the
actual payment rises to $3,442.043. The shared payment assertion fails and federal tax drops to $11,207.
[Form 1 instructions pp. 13, 16–17, 20 and 44][mw4-wi] · [Shared row-edge tests][mw4-shared-edge]

### Isolated mutations and estimates

Mutations run the same production behavior assertions with one cloned column changed. Minnesota covers
the deduction, resident table and cutoff, working earnings cap, family phase-out, direct marriage credit
bases, renter worksheet transition and half-dollar tie, income limit, sixth dependent, Paid Leave rate
and cap, and the special refund worksheet floor. Wisconsin covers the sliding deduction, the last
resident table dollar, whole-dollar worksheet rounding on the federal edge, the EITC tier, both
independent Schedule H tables and the school credit. Both have reduced sales and gasoline rate
variants. The four moved-household goldens use the hand calculations above. [Batch tests][mw4-tests]

Property, rent, spending and driving defaults keep their matched ACS, IRS and FHWA vintages and
estimate flags. The weighted local sales figures and annualized gasoline defaults retain their
derivations. Minnesota's resident and credit draft inputs remain provisional where used, while the
final inflation bulletin supplies the indexed dollar amounts. Wisconsin's supplemental itemized
credit thresholds carry the indexed pre-TCJA figures from Virginia's 2026 worksheet and the four-place
retained ratio from Wisconsin's prior worksheet until the supplemental Schedule I instructions appear.
[Wisconsin rule and evidence][mw4-wi-itemize]

[mw4-imports]: ../../../../tests/us/p414-midwest/imports-batch4.json
[mw4-tests]: ../../../../tests/us/p414-midwest/batch4.test.ts
[mw4-m1]: ../sources/p4-mw-mn-book.txt
[mw4-m1sa]: ../sources/p4-mw-mn-itemized.txt
[mw4-m1ma]: ../sources/p4-mw-mn-marriage.txt
[mw4-m1ma-example]: ../sources/p4-mw-mn-marriage-algorithm.txt
[mw4-m1cwfc]: ../sources/p4-mw-mn-family.txt
[mw4-m1pr-payable]: ../sources/p414-mn-m1pr-payable-2026.txt
[mw4-m1pr-special]: ../sources/p414-mn-m1pr-special.txt
[mw4-m1pr-27]: ../sources/p414-mn-m1pr-instructions.txt
[mw4-m1rent]: ../sources/p4-mw-mn-rent.txt
[mw4-mn-brackets]: ../sources/p4-mw-mn-schedule.txt
[mw4-rent]: ../sources/p4-mw-r1-mn-renter-instructions.txt
[mw4-rent-law]: ../sources/p4-mw-mn-rent-law.txt
[mw4-leave]: ../sources/p4-mw-mn-leave.txt
[mw4-leave-salt]: ../sources/p414-mn-paid-leave-federal.txt
[mw4-fuel]: ../sources/p4-mw-mn-fuel-updates.txt
[mw4-wi]: ../sources/p4-mw-wi-instructions.txt
[mw4-wi-h]: ../sources/p4-mw-wi-homestead-instructions.txt
[mw4-wi-itemize]: p6c-wi.md#itemized-deduction-credit
[mw4-sales]: ../sources/p4-mw-sales-2026.txt
[mw4-eia]: ../sources/p4-mw-eia-2026-1.txt
[mw4-eia-july]: ../sources/p4-mw-eia-2026-2.txt
[mw4-shared-edge]: ../../../../tests/us/salt-row-edge.test.ts
[mw4-627]: https://github.com/yuorme/tax-visualizer/issues/627

## Batch 5 · Ohio

This section records the historical batch-5 import and its engine findings at the time.
For current Ohio behavior and verified corrections, see the [#633 Ohio follow-up](p633-oh.md).
The [2026 senior and blind worksheet](p870.md#ohio) adds eight returns with entered zero local rates.
Default municipal and district comparisons remain incomplete under
[#420](https://github.com/yuorme/tax-visualizer/issues/420), including pension-only households.

The 2026 import pins 25 collector files at `efff0289f6e0ef995427ae7349f2783f4ba0cbca`. Twelve Ohio extracts,
three Ohio packets and nine shared extracts match the collector bytes. The Ohio column records both original
and reviewed hashes. Its packets reproduce the ACS housing, FHWA driving and IRS spending inputs.
[Import manifest][oh-imports]

### Filed state income tax

- R.C. 5747.02(A)(3) establishes zero through $26,050 of nonbusiness taxable income and $332 plus 2.75% of
  the excess above it. The 2026 draft IT 1040 agrees with the statute and the final 2025 whole-dollar instructions.
  The existing table and worksheet program gives $0 at $26,050, $332 at $26,051 and $338 on $337.50 at $26,250.
  The published $68,050 example gives $1,487. At $100,000, $2,365.625 rounds to $2,366, and the 2.75% rate
  continues above that point. [Rate law][oh-rate] · [2026 draft][oh-return] · [Final 2025 instructions][oh-book]
- Enacted H.B. 96 suspends exemption indexing in 2025 and 2026. The final 2025 amounts therefore apply in 2026,
  at $2,400 through $40,000 MAGI, $2,150 through $80,000 and $1,900 below the separate $500,000 cutoff.
  Three exemptions drop from $7,200 to $6,450 to $5,700 to zero. At $41,000 of wages, $4,075 of medical expense less the
  $3,075 floor leaves $40,000 of Ohio MAGI and a $2,400 exemption. The $20-per-exemption credit ends at
  $30,000 of MAGI less exemptions. Single wages of $32,399 and $32,400 give credits of $20 and $0.
  [H.B. 96 as enacted][oh-exemption-freeze] · [Final 2025 table][oh-book] · [Exemption law][oh-exemption-law] ·
  [Exemption credit law][oh-exemption-credit]
- Joint filers need $500 of qualifying income each, and the credit stops at $500,000 MAGI. Rates of 20%,
  15%, 10% and 5% apply to remaining liability, with tiers at $25,000, $50,000 and $75,000 of MAGI less
  exemptions and a $650 cap. At $33,000 wages, $391 of tax less two $20 exemption credits leaves $351.
  A second spouse earning $500 qualifies for 15% × $351, rounded to $53. At $499 the household gets zero.
  The 20% tier lies in the zero band. In isolation, $1,000 of supplied pre-credit liability and $40 of
  exemption credits give $192 and $144 at bases of $25,000 and $25,001. [Joint filing statute][oh-joint]
- The 30% federal EITC match is nonrefundable. At $34,000 joint wages with one qualifying child, the
  federal row gives $3,969 and the Ohio match rounds to $1,191. There is $353 of liability before the
  $60 exemption and $44 joint credits, so only $249 applies. At $50,000 joint wages with one child,
  the federal row gives $1,412 and the full $424 matches after the $122 joint credit, leaving $267.
  [Ohio EITC law][oh-eitc] · [Federal table method][p8b]
- R.C. 5747.055 gives one $50 senior credit per return at age 65 or older. Senior and retirement credits
  require MAGI less exemptions below $100,000. The retirement table gives $0, $25, $50, $80, $130 and $200
  across the $500, $1,500, $3,000, $5,000 and $8,000 inclusive endpoints. The draft explains the lump-sum
  alternatives and how electing them affects annual credits. It also lists the repealed adoption credit
  exclusively as a five-year carryforward of unused prior awards. The reviewed deferred descriptions follow
  the draft training, home education and scholarship rules. [Retirement and senior statute][oh-retirement] ·
  [Draft credit instructions][oh-credits] · [Draft credit worksheets][oh-credit-tables]

### Local income, sales and gasoline

The collector leaves both municipal and school-district income defaults missing under [#420][oh-local-issue].
The P8b goldens enter two explicit zero local payments. The batch probes enter whole-dollar payments as
equivalent percentages of gross wages. The shared test also probes an actual district rate directly.

- SD 100 lines 23–29 use resident-period Ohio MAGI less exemptions for the traditional base. The published
  example gives $65,000 × 0.3342 = $21,723. Lines 30–39 use resident-period compensation and net self-employment
  income to the extent included in MAGI, with no exemption subtraction. The earned-income example gives
  $58,000 of wages plus $52,181 ($89,000 × 0.5863) of net self-employment income. Deduct $5,277
  ($9,000 × 0.5863) for resident MAGI of $104,904, which limits the earned base. Both examples round each
  return entry. The draft lists a $50 senior credit per district on either base. [SDIT statute][oh-sdit] ·
  [Draft SD 100][oh-return]
- At $100,003 of wages, the filed state payment is $2,313 on $98,103 taxable. A 1% traditional district levy
  rounds $981.03 to $981 and a 1% earned-income district levy rounds $1,000.03 to $1,000. The illustrative
  1.5% municipal levy rounds $1,500.045 to $1,500. Schedule A line 5a is $4,794 or $4,813. With a $2,000 property
  bill and mortgage interest of $18,209 or $18,190 respectively, federal taxable income is $75,000 and tax
  is $11,218. Another dollar of interest gives $74,999 and $11,207. Using the unrounded $2,313.4575 state tax
  also drops the upper case to that lower federal row. [Ohio return precision][oh-return] · [Batch probes][oh-tests]
- The shared row-edge test calculates Arcadia LSD's filed traditional payment as 1% × ($100,000 − $1,900) =
  $981. It reads the exemption from the Ohio column and checks the payment separately from the rate entered
  in the override. A $1,000 payment fails the Schedule A assertion. [District rates][oh-district-rates] ·
  [Shared row-edge test][oh-shared-edge]
- The Athens CSD owner has $100,003 of wages, zero municipal tax, a $2,000 property bill and $19,690 of
  mortgage interest. With no other income or adjustments, the district's 1% earned-income rate applies to
  all $100,003, giving $1,000.03 and a filed payment of $1,000. Add the filed $2,313 state tax to get
  $3,313 on Schedule A line 5a, $75,000 of federal taxable income and $11,218 of federal tax. The direct
  rate override passes $3,313.03, giving $74,999.97 taxable and $11,207 of federal tax. The override
  multiplies gross wages by the entered rate and passes the result to Schedule A without any return
  precision parameter. Ohio data cannot change the handling of this user-entered rate.
  [District rates][oh-district-rates] · [SD 100][oh-return] · [Shared row-edge test][oh-shared-edge] ·
  [Gross-rate calculation][oh-local-calculation] · [Engine follow-up #633][oh-engine-issue]
- The statutory state sales rate is 5.75%. Hamilton County's October worksheet lists 7.80% combined, an
  additional 2.05 percentage points. January's population-weighted local rate is 1.54%, giving a 7.29% Basic
  estimate held constant across quarter-specific rate changes. The 2025 IRS spending cells and their 5.75%
  heading rate are carried together. [Sales statute][oh-sales] · [County worksheet][oh-return] ·
  [Population-weighted sales table][oh-sales-weighted]
- Gasoline costs 38.5¢ of state tax per U.S. gallon for 276 days through October 3 and $0.0001 per gallon for
  89 days from October 4 through December 31. The holiday continues through January 2, 2027. The department's
  published conversion resolves a unit typo in the announcement. The annual model assumes uniform driving and
  excludes gasoline from general sales tax. [Department guidance][oh-gas]

### Moved P8b households

The [P8b inputs and federal method][p8b] supply the original wages, deferrals, premiums, spending, mileage
and home value. Gross wages are $101,000 for the single owner and $104,000 for the joint renter. Both have
$100,000 of FICA wages and pay $7,650 of FICA. The owner has $100,000 AGI after a $1,000 pretax premium. The renter
has $95,000 AGI after $4,000 of pretax premiums and a $5,000 deferral. Ohio has no deduction election for either.

| Annual calculation | NY owner | TX renting family |
| --- | ---: | ---: |
| Ohio exemption | $1,900 | $5,700 |
| Ohio taxable income | $98,100 | $89,300 |
| Ohio line 8a, $332 + 2.75% of excess | $2,313 rounded | $2,071 rounded |
| Ohio joint credit | $0 | $104 |
| State income tax and estimated Schedule A payment | $2,313 | $1,967 |
| Federal taxable income | $74,703.07651352645 | $62,800 |
| Federal net income tax | $11,152 | $4,843 |
| FICA | $7,650 | $7,650 |
| Property | $4,983.92348647355 | $0 |
| Sales | $1,458 | $874.80 |
| Federal gasoline | $62.58115373373604 | $0 |
| Ohio gasoline | $99.02368028610813 | $0 |
| Net yearly tax with zero local payments entered | **$27,718.53** | **$15,334.80** |

Multiply the owner's $400,000 home value by $12,713,631,600 of ACS tax divided by $1,020,371,330,700 of
aggregate home value. The owner itemizes $18,000 of interest, the Ohio property estimate and $2,313 of
state income tax. Federal tax at the $74,725 midpoint is $5,800 + 22% × ($74,725 − $50,400) = $11,151.50,
rounded to $11,152. The owner drives 10,000 miles at 8 L/100 km, yielding 340.1149659442 U.S. gallons.
Multiply by $0.184 federally and by (276 × $0.385 + 89 × $0.0001) ÷ 365 in Ohio. The renter's joint credit
is 5% of $2,071, rounded to $104. The federal $32,200 standard deduction leaves $62,800. Its $62,825 midpoint
gives $7,043 before the $2,200 child tax credit. Ohio sales tax applies at 7.29% to $20,000 or $12,000.
[Ohio housing packet][oh-housing] · [Household goldens][oh-goldens]

### Mutations and remaining coverage

Nineteen isolated mutations run on fresh production data clones. Behavior assertions reject changes to the
zero-band tax, base tax, top rate, rounding rule, three exemption amounts, exemption credit cutoff, joint
earnings floor, cap, MAGI cutoff, four joint rates, EITC share, weighted sales and both gasoline rates.
[Ohio batch tests][oh-tests]

- **Local taxes at import.** #420 owns the municipal and district data. The household's generic overrides apply
  percentages of gross wages. Applying the actual district tax bases would require resident income and
  exemption facts. The two 1% owner examples differ by $19, and the $50 SDIT senior credit requires age
  and district eligibility. Using the two illustrative earned and municipal percentages directly produces
  $1,000.03 and $1,500.045 and would move the upper example $0.075 below the federal table edge.
  [Local data issue #420][oh-local-issue] · [Engine follow-up #633][oh-engine-issue] ·
  [SDIT statute][oh-sdit] · [Draft SD 100][oh-return]
- **State exemptions and health premiums.** The batch-5 engine counted each filer and had no fact for a filer claimable
  by someone else. A filer whose exemption another Ohio taxpayer can take loses the exemption and $20 credit
  where the exemption credit would otherwise apply. At $41,000 wages the ordinary exemption gives
  $684 of tax, and withdrawing it gives $743.
  The medical worksheet deducts qualifying lines 1 and 2 premiums outside the 7.5% floor. At the same wages,
  $1,000 of qualifying line 1 premiums gives $40,000 Ohio AGI and $650 tax. The batch-5 engine put all after-tax
  premiums under the floor and gave $684. Handling both cases needs an exemption eligibility fact and a way to
  distinguish the worksheet's premium categories. [Exemption law][oh-exemption-law] ·
  [Exemption credit law][oh-exemption-credit] · [Draft worksheet][oh-return] · [Engine follow-up #633][oh-engine-issue]
- **State senior and retirement.** A 65-year-old with $99,999 MAGI less exemptions and $8,001 of qualifying
  retirement income has $50 and $200 of entitlements before other limits. The contract caps adult ages at 64
  and the batch-5 registry skipped both deferred entries. The retirement credits need qualifying distribution and
  prior-election facts. Ohio's joint credit can also count qualifying retirement income toward the $500
  threshold, which the batch-5 engine checked using wages.
  [Retirement statute][oh-retirement] · [Joint credit statute][oh-joint] · [Deferred credit handling][oh-deferred] ·
  [Engine follow-up #633][oh-engine-issue]
- **Other deferred credits.** The training, home education, scholarship and nonchartered tuition credits
  require separate household facts and registered formulas. The care worksheet now uses the federal return.
  [Form 2441](p661-federal-care.md)
  At $25,000 MAGI and $400 of allowed Form 2441 credit, the worksheet entitlement is $100. A wage filer at that
  income has $0 of Ohio tax before credits, so $0 applies. [Draft credit instructions][oh-credits] ·
  [Draft worksheets][oh-credit-tables] · [Deferred credit handling][oh-deferred] ·
  [Engine follow-up #633][oh-engine-issue]

[oh-imports]: ../../../../tests/us/p414-midwest/imports-batch5.json
[oh-tests]: ../../../../tests/us/p414-midwest/batch5.test.ts
[oh-goldens]: ../../../../tests/us/p414-midwest/golden-batch5.json
[oh-rate]: ../sources/p4-mw-oh-law.txt
[oh-return]: ../sources/p414-oh-return-method.txt
[oh-book]: ../sources/p4-mw-oh-book.txt
[oh-exemption-freeze]: ../sources/p414-oh-hb96-exemptions.txt
[oh-exemption-law]: ../sources/p4-mw-oh-exemption-law.txt
[oh-exemption-credit]: ../sources/p4-mw-oh-credit-law.txt
[oh-joint]: ../sources/p4-mw-oh-joint-credit.txt
[oh-eitc]: ../sources/p4-mw-oh-eitc.txt
[oh-retirement]: ../sources/p414-oh-retirement-law.txt
[oh-credits]: ../sources/p4-mw-r1-oh-credits.txt
[oh-credit-tables]: ../sources/p4-mw-r1-oh-credit-tables.txt
[oh-sdit]: ../sources/p414-oh-sdit-law.txt
[oh-district-rates]: ../sources/p414-oh-sdit-rates.txt
[oh-sales]: ../sources/p4-mw-oh-sales.txt
[oh-sales-weighted]: ../sources/p4-mw-sales-2026.txt
[oh-gas]: ../sources/p4-mw-oh-gas-holiday.txt
[oh-housing]: ../../../../tests/us/p4-mw/inputs/OH-housing.json
[oh-local-issue]: https://github.com/yuorme/tax-visualizer/issues/420
[oh-engine-issue]: https://github.com/yuorme/tax-visualizer/issues/633
[oh-deferred]: ../../../../src/us/engine/state/credits/shared.ts
[oh-local-calculation]: ../../../../src/us/engine/defaults/taxes.ts#L121-L137
[oh-shared-edge]: ../../../../tests/us/salt-row-edge.test.ts
