# 2026 South Central production integration

## Batch 1 · Kentucky, Louisiana, Oklahoma and Tennessee

The four jurisdiction columns, 13 default-input packets and 149 publisher extracts came from
`origin/feat/418-us-data-south-central` at `89bcccffca9837c80d18a55f3b03a8ae8230ddb5`. Their bytes match that
commit, and `tests/us/p414-south-central/imports.json` pins each file's SHA-256. The columns cite 149 sources.
Seven were already in production from the Texas pilot and match the collector records exactly. The registry appends
the other 142 in collector order, plus the Kentucky withholding-formula record used by the reference test.
The collector's Kentucky, Louisiana, Oklahoma and Tennessee reference, worked-case and schedule blocks keep their
values in `tests/us/p4-sc/reference-values.json`. [Collector PR #443][collector] · [Collector note][collector-note]

The import covers wage bases, deduction elections, schedules, credits, employee payroll, local income, sales
and spending, property and housing credits, driving and dated fuel rates. All 13 packets reproduce the production
defaults, including Kentucky's 560-area local packet. Texas keeps its pilot tests.

### Parameters collected during engine review

The P6c-sc review added three qualifying-child facts to Kentucky's family size credit and Oklahoma's frozen EITC.
These facts are age under 19, student age under 24 and residence over six months. The collector column lacks them.
Without them, the moved renting family's eight-year-old produced a coverage gap in both states. The credit supplement
directory now carries them from Kentucky DOR's qualifying dependent definition and IRS Publication 596 (2020),
Rule 8. Both publications are cached. Removing any of the six fields from a consuming household gives an explicit gap,
a null yearly total and an unranked result. The student-age gaps use the probe students below. Replacing Tennessee's
verified zero with missing evidence does the same for the moved owner. [Kentucky definition][ky-child]
· [Pub. 596 Rule 8][p596] · [P6c-sc handoff][p6c-sc]

### Independent household calculations

The owner has $101,000 wages, a $1,000 Section 125 premium, $100,000 AGI and $18,000 mortgage interest. They also
have $20,000 of taxable spending, a $400,000 home and 10,000 miles at 8 L/100 km, or 340.114966 US gallons. The
renting family has $104,000 wages, $4,000 of Section 125 premiums and a $5,000 traditional deferral, for $95,000 AGI.
Their workers have $55,000 and $40,000 of state wages, $12,000 of spending, no miles and an eight-year-old. Federal
fuel is $62.581154 for the owner. FICA is $7,650 each. The renter's joint table tax on $62,800 is $7,043, less the
$2,200 child credit, giving **$4,843**. Each owner's property bill is ACS B25090 aggregate taxes divided by B25082
aggregate value, times $400,000. Federal table rows below $100,000 use the $50 row midpoint.
[P8b inputs][p8b] · [IRS tax table][irs-table] · [ACS packets][packets]

**Kentucky owner.** KY Schedule A allows the $18,000 principal-residence interest but no property or income tax.
It beats the $3,360 standard deduction, leaving $82,000 and $2,870 at 3.5%.
The [local schedules](p1182-ky.md) on $101,000 gross wages give
$1,124.147367 county and $492.368654 city. Kenton County's guide says
withholding applies before Section 125 and 401(k) reductions. Schedule A line 5a takes $4,486.516020 of income taxes
over $1,200 of sales tax at 6%. Property is $2,938.139582. Federal taxable income is $74,575.344398, which gives
$11,119 in the $74,550 row. Kentucky fuel was 26.4¢ for 314 days and 16.4¢ for May 11–June 10. For June 11–30,
the reduction applied only in 33 communities holding 1,081,666 of 4,606,864 residents, giving 24.052056¢. The
day-weighted rate is $0.254220, or $86.464130. The yearly total is **$27,542.70**.
[KY-1345][ky-efile] · [KY Schedule A][ky-schedule-a] · [Kenton guide][ky-kenton] · [Fuel order][ky-gas-order]

**Kentucky renting family.** Spouses filing separately on a combined return each take $3,360. Their $51,640 and
$36,640 give $1,807 and $1,282, or $3,089. That is less than $3,207 on one joint deduction. Family size three has a
$27,320 threshold, so $95,000 earns no family credit. Local tax on $104,000 is $1,166.219633 county and $507.482734
city. Federal standard holds. Sales are $720, and the yearly total is **$17,975.70**. [KY-1345][ky-efile]

**Louisiana owner.** Louisiana always takes its standard deduction, here $12,838 under RIB 26-019. It also deducts
federal medical above the federal standard deduction when itemizing. Taxable income is $87,162 and 3% rounds to
$2,615. Line 5a takes that over $2,022 of sales tax at 10.11%. With $2,212.494284 property, federal taxable
income is $77,172.505716 and the $77,150 row gives $11,691. Fuel is 20.925¢, or $71.169057. The yearly total
is **$26,324.24**. The joint renter's $25,676 deduction leaves $69,324 and $2,080. Sales are $1,213.20 and the
yearly total is **$15,786.20**.
[RIB 26-019][la-final] · [IT-540 instructions][la-return] · [Reform][la-reform]

**Oklahoma owner.** Oklahoma itemizes with the federal return and excludes state income and sales tax. The
remaining $18,000 interest and $3,173.062941 property are capped at $17,000. After the $1,000 exemption, $82,000 of
taxable income falls in the $82,000–$82,050 row. At the $82,025 midpoint, the 2.5%, 3.5% and 4.5% bands give
$28.75 + $80.50 + $3,367.125 = $3,476.375, rounded to $3,476. Line 5a takes it over $1,812 of sales at 9.06%.
Federal taxable income is $75,350.937059 and the $75,350 row gives $11,295. Fuel at 20¢ is $68.022993, and the
yearly total is **$27,536.67**. The renter has $79,300 after $12,700 and three exemptions. The $79,325 midpoint
gives $3,140.125 and $3,140. The child credit is 5% of $2,200, or $110, leaving $3,030. Sales are $1,087.20 and the
yearly total is **$16,610.20**. [Form 511 draft packet][ok-return] · [68 O.S. §2355][ok-rates]

**Tennessee owner.** Article II §28 and the Hall tax repeal leave no wage tax. Schedule A line 5a elects $1,922 of
sales tax at 9.61%. With $1,864.765433 property, federal taxable income is $78,213.234567 and the $78,200 row gives
$11,922. Fuel at 27.4¢ is $93.191501, and the yearly total is **$23,514.54**. The renter pays $1,153.20 sales, for
**$13,646.20**. [Tennessee constitution][tn-constitution] · [Hall tax manual][tn-hall]

| 2026 yearly tax | KY | LA | OK | TN |
| --- | ---: | ---: | ---: | ---: |
| NY owner | $27,542.70 | $26,324.24 | $27,536.67 | $23,514.54 |
| TX renting family | $17,975.70 | $15,786.20 | $16,610.20 | $13,646.20 |

The [batch goldens][goldens] pin both elections, the preliminary payment, federal and every state taxable income,
each ledger line, yearly total, ranking and separate health cost.

### Edge-case probes

All probes use whole-dollar wages, zero premiums and deferrals, no miles and the stated home overrides.

**Kentucky family size credit and a student.** A head of household has $22,506 wages and a 22-year-old full-time
student at home all year. The student counts under KRS 141.066, so the family-of-two threshold is $21,640.
The tax is round(($22,506 − $3,360) × 3.5%) = $670. The 104% ceiling is $22,505.60, and DOR's tables round
it to $22,506. DOR's 2025 cutoff of $42,760 is $32,150 × 133% = $42,759.50 rounded up. The credit is 90%, or $603,
leaving $67. At $22,507 it is 80%, or $536, leaving $134. A 24-year-old student no longer counts, so the
family-of-one 133% cutoff of $21,227 gives no credit and $670. Yearly tax adds [worker fees](p1182-ky.md), FICA and the
federal result. The two student cases have $4,427 EITC and the 24-year-old case has $143 after the $500 ODC.
The totals are **−$2,275.10**, **−$2,208.01** and **$2,897.90**. [KRS 141.066][ky-family] · [DOR credits][ky-credits]

**Kentucky itemizes alone.** A single $60,000 owner has $8,000 interest, a $2,000 property bill and no spending.
Federal itemizing totals $12,785.31, including $1,820 state and $965.313447 local tax. That is below $16,100, so the
federal return takes standard. Kentucky still itemizes the $8,000 and taxes $52,000 at 3.5% = $1,820. Federal tax
is $5,023 on $43,900, and the yearly total is **$14,398.31**.

**Louisiana filing gate.** R.S. 47:101(A)(1) taxes only residents required to file federally. The single
under-65 threshold is $16,100. At $16,099 the 3% schedule is zero. The federal EITC from the $16,050 row is $265,
and Louisiana's 5% match is $13. State tax is −$13 and yearly tax **$953.57**. At $16,100, taxable income $3,262
gives $98. The $16,100 row's $261 EITC still gives $13, so state tax is $85 and yearly tax **$1,055.65**.
[Filing law][la-filing] · [Pub. 4012 Chart A][irs-chart-a]

**Louisiana itemizer.** A single $100,000 owner has $20,000 interest, $30,000 unreimbursed medical and a $3,000
property bill. Federal medical is $30,000 − 7.5% × $100,000 = $22,500, so the federal return itemizes $47,923.
Louisiana deducts only $22,500 − $16,100 = $6,400. Its taxable income is $100,000 − $12,838 − $6,400 = $80,762,
taxed at $2,423. Federal taxable income is $52,077, taxed at $6,169. The yearly total is **$19,242**.

**Oklahoma sales tax relief.** A head of household earns $52,000 with an eight-year-old. A $3,000 traditional
401(k) leaves $49,000 of AGI. Federal EITC is $410, and frozen 2020 EITC is zero. Form 538-S household income is
$49,410, within the $50,000 dependent limit, giving 2 × $40 = $80. State tax is $1,266 at the $37,675 midpoint, less
$110 child credit and $80 relief, or $1,076. Yearly tax is **$4,875**. With a $3,000 Roth 401(k) instead, AGI and
household income are $52,000. There is no relief, and $1,401 − $110 leaves $1,291 and **$5,860**. The federal
Saver's Credit is $200 in both cases. [Form 538-S][ok-relief]

**Oklahoma frozen EITC and a student.** A head of household earns $20,000 with a 20-year-old full-time student.
The 2020 one-child row gives $3,584 − ($20,000 − $19,330) × 15.98% = $3,476.93. The $20,000–$20,050 table row gives
$3,473 at its midpoint, and 5% of either rounds to $174. Schedule tax is $29 on $8,650. Relief income of
$20,000 + $4,427 + $174 earns $80. State tax is −$225 and yearly tax **−$3,122**. An unclaimed 24-year-old student
gives a single return with one exemption and $356 of tax. Exactly $20,000 of household income meets the $20,000
no-dependent limit for $40. State tax is $316 and yearly tax **$2,239**. [Rev. Proc. 2019-44][ok-eitc]

**Oklahoma worksheet from $95,000.** The final 2026 Form 511 packet, page 35, replaces the table at $95,000 or more.
Single filers pay $4,060 plus 4.5% over $95,000. Joint, head-of-household and widow(er) filers pay $3,845 plus 4.5%.
The statutory brackets give $4,060.25 and $3,845.50 at $95,000. The $1 joint and 25¢ single differences change the
rounded tax. The collector's statutory reference stays as a separate check. The schedules add a published-base
row from $94,999 with base $4,059.955 or $3,844.955. The engine charges a bracket's upper bound in the lower
bracket, so this is the only way a row reaches exactly $95,000. Every income of $95,000 or more then equals the
worksheet to the cent, checked through $1,000,000 against exact integer arithmetic. Incomes below $95,000 use the
$50 midpoint and never reach the row. The midpoint method matches all 80 rows on page 35.
- Joint renters earn $60,000 and $49,700 with no dependents, spending or miles. Oklahoma taxable income is $109,700
  − $12,700 − $2,000 = $95,000, so tax is $3,845 (the statutory amount would be $3,846). Federal taxable is
  $77,500, and the $77,500 joint row gives $8,807. FICA is $8,392.05, for **$21,044.05** yearly.
- A single $102,356 earner has $95,006 of Oklahoma taxable income. The worksheet gives $4,060.27, or $4,060
  (statutory $4,061). Federal tax on $86,256 is $13,693 and FICA $7,830.234, for **$25,583.23** yearly.
[Form 511 worksheet][ok-511]

**Tennessee itemizer.** A single $150,000 owner has $20,000 interest, $40,000 spending at an override 9.75% and
a $3,000 bill. Line 5a elects $3,900 of sales tax. Taxable income is $123,100 and tax is $17,966 + 24% × $17,400 =
$22,142. The yearly total is **$40,517**. A single $600,000 owner has $200,000 spending and a $5,000 bill.
The SALT cap is $40,400 − 30% × ($600,000 − $505,000) = $11,900. Federal taxable is $558,100 and tax is
$58,448 + 35% × $301,875 = $164,104.25. Adding $19,220 sales, $5,000 property, $11,439 Social Security, $8,700
Medicare and $3,600 additional Medicare gives **$212,063.25**. [Schedule A instructions][irs-salt]

### Mutation checks

Each of 27 isolated data mutations failed its targeted household or probe assertion. The original bytes were restored.

| Rule | Mutation |
| --- | --- |
| KY schedule, deductions | 3.5% → 3.6%; per-return $3,360 → $3,300; per-spouse $3,360 → $3,300 |
| KY family size credit | 104% band → 105%; family-of-two threshold $21,640 → $21,600 |
| KY supplements | Student age 24 → 22; residence over 6 → 12 months |
| KY local and fuel | County rate → pre-correction 1.17717%; May–June reduced period 16.4¢ → 26.4¢ |
| LA schedule and base | 3% → 3.1%; single $12,838 → $12,800; joint $25,676 → $25,600 |
| LA gate and EITC | Single filing threshold $16,100 → $16,099; match 5% → 4% |
| OK schedule and base | Top rate 4.5% → 4.6%; itemized cap $17,000 → $18,000; exemption $1,000 → $1,100 |
| OK credits | Child 5% → 6%; relief limits $50,000 → $49,000 and $20,000 → $19,999; one-child maximum $3,584 → $3,600 |
| OK supplement | Student age 24 → 20 |
| OK worksheet | Joint and single published bases moved to the statutory $3,845.50 and $4,060.25 |
| TN | Combined sales 9.61% → 9.6%; fuel 27.4¢ → 27¢; owner effective rate → 0.47% |

### Known engine gaps

The batch goldens avoid these two cases.

**Kentucky self-supporting student (#572).** A single parent earns $20,000 with a 22-year-old full-time student
at home all year. The student pays over half their own support, which rules out a federal dependency claim.
KRS 141.066 uses §152(c), whose support test excludes this student. The family is one, and $20,000 is 125.3% of $15,960.
The credit is 30% of $582, or $175, so state tax is **$407**. Both yearly totals separately assume the student
is outside the federal EITC calculation. With that assumption, the corrected yearly total is **$2,652.92**.
With the same local fees and the former #572 treatment, the $582 credit would give $2,245.92.
[#572 resolved the gap](p572.md#hand-calculations) using the same support fact as Oregon's Kids Credit.
[Oregon follow-up][or-support]

**Oklahoma frozen EITC at the sales-relief cutoff.** A head of household earns $47,630 with two children and a $231
Section 125 premium, so federal AGI is $47,399. The 2020 table row gives a $1 Oklahoma credit. With the current-year
receipt proxy, Form 538-S household income is $50,001, so there is no relief. Oklahoma tax is **$926**, and the yearly
total is **$215.02**. The continuous frozen formula in `frozenEitc` (`src/us/engine/state/credits/regions/sc/rules.ts`)
gives $0 EITC. That lowers household income to $50,000 and triggers $120 of relief, so the engine gives $807 and
$96.02. [Form 511-EIC][ok-511-eic] · [Form 538-S][ok-relief]

### Open questions and limits

- Oklahoma's child credit includes the federal credit for other dependents. 68 O.S. §2357 allows 5% of the credit
  allowed by 26 U.S.C. §24, and §24(h)(4) adds the $500 ODC to that credit. A single renter claiming a dependent
  parent with a $500 federal ODC therefore gets $25 from Oklahoma. The engine already computes this.
  [26 U.S.C. §24][irc-24]
- Kentucky's [local default](p1182-ky.md) uses gross wages per worker. Kenton County supports that base.
  Ordinances that tax Medicare wages would exclude Section 125 premiums.
- The collector's estimates remain flagged. They include carried 2025 filing shapes, Oklahoma's draft packet,
  $50-midpoint table approximation and frozen-EITC formula, and Louisiana's federal filing thresholds. They also
  cover the population-weighted sales and local rates, fixed-rate Kentucky city carries, and IRS, ACS and FHWA proxies.
  Narrow-population and dependent-care programs stay stored with their model flags disabled.
  [Collector note][collector-note]

## Batch 2 · Alabama

The Alabama column, four default-input packets and 26 publisher extracts come from the same collector commit.
`tests/us/p414-south-central/imports-batch2.json` pins all 31 SHA-256 hashes and the test compares each byte.
The column cites 35 sources. Ten were already in production and match the collector records exactly, so the
registry appends the other 25 in collector order. Twenty-five extracts are cited by the column. The local packet
also pins `p4-sc-al-local-law.txt`, the 2020 occupational-tax bill, so it is imported too. `INDEX.md` gets the
collector's two matching rows. The reference block in `tests/us/p4-sc/reference-values.json` keeps the collector's
values and adds 16 Form 40 tax-table rows transcribed from the booklet. No credit supplement is needed: the column has
no child, earned-income or renter credit, and the engine's Head of Family test reads only scenario facts.

### Alabama rules checked against the publications

- **Rates.** 2%, 4% and 5% above $500 and $3,000, doubled for joint returns. Head of family and separate filers use
  the single column. [ALDOR rates][al-rates]
- **Tax table.** Form 40 taxes $100 bands at the midpoint, and the two $50 bands under $100 owe $0 and $1. At $100,000
  or more the worksheet adds 5% of the excess to $4,958, or $4,918 for joint filers. Brackets alone would give $4,960
  and $4,920. All 16 transcribed rows match the midpoint rule and the stored parameters. [Form 40 table][al-table]
  · [Worksheet][al-worksheet]
- **Standard deduction.** The chart allows $3,000 single, $5,200 head of family and $8,500 joint through $25,999 of
  Alabama AGI. Each $500 step from $26,000 removes $25, $135 or $175, down to $2,500, $2,500 or $5,000 from $35,500.
  The January 2026 withholding booklet prints the same tiers. [Withholding formula][al-withholding]
- **Exemptions.** Personal exemptions are $1,500 single and $3,000 joint or head of family. Each dependent adds
  $1,000 through $50,000 of Alabama AGI, $500 through $100,000 and $300 above. [Dependent chart][al-dependents]
- **Itemized deductions.** Schedule A allows withheld Social Security and Medicare, W-2 city, county and occupational
  tax, mortgage interest and medical above 4% of Alabama AGI. It excludes state income and sales tax. Real estate tax
  follows IRC §164 limits computed with Alabama AGI. Alabama's election is independent of the federal one.
  [Schedule A instructions][al-schedule-a] · [IRS 2026 limit][irs-salt-2026]
- **Federal income tax deduction.** The worksheet takes Form 1040 line 22 plus net investment income tax, less EIC,
  ACTC, refundable AOTC and adoption credits and Form 2439 credits, floored at zero. [Worksheet][al-federal]
- **Filing gate.** Alabama's filing thresholds are $4,500 single, $8,200 head of family, $11,500 joint and $5,750
  separate. Each equals the maximum standard deduction plus the personal exemption, so income below a threshold
  already has no taxable income. No gate is needed. [Who must file][al-filing]

The withholding booklet's M-2 example also checks the data. $44,200 less the $5,000 joint minimum, $1,830 federal
withholding, $3,000 and 2 × $1,000 leaves $32,370. The joint brackets give $1,538.50, or $29.59 weekly.

### Independent household calculations

The moved households, federal lines, fuel volume and FICA are as in batch 1. Local tax is 0.0015998188% county and
0.1057207195% city on gross wages. Schedule A takes their sum, rounded. Alabama property is ACS B25090 aggregate taxes
divided by B25082 aggregate value, times $400,000, which is $1,466.423885. Sales tax is 9.46% and gasoline is 31¢:
30¢ excise and the 1¢ storage-tank charge. [ACS packets][packets] · [EIA][al-eia]

**Alabama owner.** Itemizing beats the $2,500 floor. The deduction is $7,650 FICA, $108 occupational tax,
$1,466 property and $18,000 interest, or $27,224. The preliminary pass has no federal deduction, so taxable
income is $100,000 − $27,224 − $1,500 = $71,276. The $71,200 row gives $3,523, and the payment adds $108.393744 local
tax. Federal itemizing takes that $3,631.393744 payment, the property tax and the interest, for $23,097.82. Federal
taxable income is $76,902.182372 and the $76,900 row gives $11,636. No credit or refundable credit applies, so
Alabama deducts $11,636. Taxable income is $59,640 and the published $59,600 row gives **$2,943**. With $1,892
sales and $105.435639 state fuel, the yearly total is **$25,863.83**.

**Alabama renting family.** FICA is $7,650 on $100,000 of FICA wages and occupational tax rounds to $112. The $7,762
beats the $5,000 joint floor. Exemptions are $3,000 plus $500 for the child, because AGI is in the middle band. The
preliminary $83,738 gives $4,108 from the joint table and a $4,219.613360 payment, which does not change the federal
standard election. Alabama deducts the $4,843 federal tax: $7,043 less the $2,200 child credit. Taxable income is
$95,000 − $7,762 − $3,500 − $4,843 = $78,895. The published joint $78,800 row gives **$3,863**. Sales are $1,135.20
and the yearly total is **$17,602.81**.

| 2026 yearly tax | AL |
| --- | ---: |
| NY owner | $25,863.83 |
| TX renting family | $17,602.81 |

The [batch 2 goldens][goldens-2] pin the same fields as batch 1, plus the federal subtraction on each state base.

### Alabama edge-case probes

Probes use whole-dollar wages with no premiums, deferrals, spending or miles. Every state amount below is a
published table row or the published worksheet. Yearly totals add FICA, 0.1073205384% local tax and federal tax.

**Standard deduction steps.** A single $25,999 earner deducts $3,000. Federal tax is $988 from the $9,850 row, so
Alabama taxable income is $20,511. A $26,000 earner deducts $2,975, and the $9,900 row gives $993 federal, so taxable
income is $20,532. Both fall in the $20,500 row, at $988. Yearly totals are **$3,992.83** and **$3,997.90**. A joint
couple earning $20,000 and $15,499 deducts $5,175. Federal tax is $328 on $3,299, leaving $26,996 and **$1,268**. At
$35,500 the deduction falls to $5,000, federal tax is $333 and taxable income is $27,167, giving **$1,278**.

**Dependent exemption bands.** A joint couple has a 20-year-old child who is not a student. The child is an Alabama
dependent and earns the $500 federal ODC, but no EITC or CTC. At $50,000 the standard deduction is $5,000, exemptions
are $4,000 and federal tax is $1,783 − $500 = $1,283, so taxable income is $39,717 and tax **$1,908**. One more dollar
drops the dependent amount to $500. Taxable income becomes $40,218 and tax **$1,933**. At $100,000 Schedule A gives
$7,650 + $107 = $7,757 and federal tax is $7,643 − $500 = $7,143. Taxable income is $81,600, tax **$4,003**. At
$100,001 the dependent gives $300, so taxable income is $81,801 and tax **$4,013**.

**Federal deduction net of refundable credits.**
- A single $18,000 earner owes $191 federal from the $1,900 row. The no-child EITC at the $18,025 midpoint is
  $664 − 7.65% × $7,165 = $115.88, or $116. Alabama deducts $191 − $116 = $75, leaving $13,425 and **$633**.
- A head of household earns $48,000 with an eight-year-old. Federal tax is $2,511 less the $2,200 child credit, or
  $311. The EITC is $4,427 − 15.98% × $24,135 = $570. Alabama deducts nothing. Schedule A gives $3,672 + $52, and
  exemptions are $3,000 + $1,000. Taxable income is $40,276 and the single-column row gives **$1,973**.
- At $20,000 the same family owes no federal income tax and receives $4,427 EITC and $1,700 ACTC. Alabama deducts
  nothing. The $5,200 head-of-family standard deduction and $4,000 exemptions leave $10,800 and **$503**.

**First table bands.** Single earners at $4,549, $4,550 and $4,600 have $49, $50 and $100 of taxable income after
$3,000 and $1,500. The table gives **$0**, **$1** and **$3**. Their federal EITCs are $346, $350 and $354, and no
federal tax is deducted.

**High-income worksheet.** A single $150,000 renter deducts $11,475 FICA and $161 occupational tax. Federal tax is
$17,966 + 24% × $28,200 = $24,734. Taxable income is $112,130, and $4,958 + 5% × $12,130 = $5,564.50 rounds to
**$5,565**. A cent-exact return would show $5,564.50, a rounding-only difference.

**Property limit with Alabama AGI.** A single $600,000 owner has a $15,000 property bill and $30,000 interest. FICA
is $11,439 + $8,700 + $3,600 additional Medicare withheld = $23,739, and occupational tax is $644. The IRC §164 limit
is $40,400 − 30% × $95,000 = $11,900, so Alabama deducts $11,900 of property tax, for $66,283 in total. Federal
itemizing also uses the $11,900 limit, giving taxable income of $558,100 and federal tax of $164,104.25, as in
batch 1's Tennessee probe. Alabama deducts $164,104, leaving $368,113. The worksheet gives $4,958 + $13,405.65, or
**$18,364**.

**Medical floor.** A single $60,000 renter has $5,000 of unreimbursed medical expenses. Alabama deducts the amount
above 4% of AGI, $2,600, plus $4,590 FICA and $64 occupational tax. Federal tax is $5,023 on $43,900 under the
standard deduction. Alabama taxable income is $46,223, giving **$2,273**.

### Alabama mutation checks

Each of 29 isolated mutations of `AL.yaml` failed a targeted household, probe or reference assertion, besides the
byte check. The original bytes were restored.

| Rule | Mutation |
| --- | --- |
| Standard deduction | Single maximum $3,000 → $3,100; reduction start $26,000 → $26,001; joint minimum $5,000 → $4,900; joint step $175 → $170; head-of-family maximum $5,200 → $5,100 |
| Exemptions | Single $1,500 → $1,600; joint $3,000 → $3,100; head of family $3,000 → $2,900 |
| Dependent bands | $1,000 → $900; $500 → $600; $300 → $400; band ends $50,000 → $49,999 and $100,000 → $99,999 |
| Itemized limits | Medical floor 4% → 5%; property phase-out 30% → 25%; single limit $40,400 → $40,000 |
| Schedules | Single top rate 5% → 5.1%; joint 5% start $6,000 → $6,100; band width $100 → $50; second $50 band $1 → $2 |
| Worksheet bases | Single $4,958 → $4,960; joint $4,918 → $4,920 |
| Federal deduction | Program replaced by a verified zero |
| Other lines | County or city rate +1%, with the basic sum; sales 9.46% → 9.4%; fuel 31¢ → 30¢; owner rate → 0.37%; payroll zero → missing |

### Alabama limits

- Dependent bands are stored as whole-dollar ranges, so the gap between $50,000 and $50,001 holds no band. AGI is
  whole-dollar in every current scenario, because wages, premiums and deferrals are whole-dollar inputs.
- Schedule A deducts all Medicare withheld, including the 0.9% additional tax, as W-2 box 6 reports it.
- The federal payment uses the documented preliminary pass with no Alabama federal deduction. [P8b][p8b]
- The column's estimates stay flagged: the carried 2025 filing shapes and annual table, the population-weighted
  local occupational rates and sales rate, and the ACS, FHWA and IRS proxies. [Collector note][collector-note]

## Batch 3 · Arkansas

The Arkansas column, three default-input packets and 14 publisher extracts come from the same collector commit.
`imports-batch3.json` pins all 18 collector hashes and the reviewed #584 production hash for the Arkansas column.
Act 96 of 2023 bars local income taxes. The import registered the collector's missing sources, including the
legislative handbook and AEDC rate page, and indexed all 14 extracts from their headers.

Two supplements supply the remaining schedule and credit parameters.

- `schedule-parameters/AR.yaml` carries the annual table's band boundaries and AR1000ES page 3's 29 adjustment-band
  taxes, from $3,136 to $3,519. Those amounts independently match the projected annual calculation.
  [Annual brackets][ar-annual] · [AR1000ES][ar-es]
- `credit-parameters/AR.yaml` holds the joint multiplier of 2. Filing Status 2 doubles the additional-credit table
  amount on the 2025 AR1000F worksheet. It is carried to 2026 and marked estimated, like the $60 table it doubles.
  [AR1000F worksheet][ar-credit]

### Arkansas rules checked against the publications

- **Rates.** Act 2 of 2026 taxes net income up to $94,700 at 0% through $5,599, then 2%, 3%, 3.4% and 3.7% from
  $5,600, $11,200, $16,000 and $26,400. Above $94,700 the schedule is 2% through $4,700 and 3.7% above. From $94,701
  to $97,600 a bracket adjustment is subtracted: $290 in the first $100 band, falling $10 a band to $10. Every filing
  status uses the same tables. AEDC corroborates Act 2. The legislative handbook confirms the regular schedule and
  the 3.7% top rate. Its high schedule still uses an $89,600 threshold and starts the top bracket at $4,501.
  [Act 2][ar-act2] · [AEDC][ar-rates] · [Handbook][ar-handbook]
- **Tax table.** DFA lists only the estimated-payment voucher for 2026. The annual projection applies Act 2 to
  the 2025 annual table's $100 bands and rounds the result to whole dollars. Printed page 29 includes $75,000 in
  the $74,900 row. Subsequent rows start one dollar after the hundred, through $100,000 on printed page 30.
  DFA uses $75,950 as the midpoint for $75,901–$76,000. The test checks all 29 statutory adjustments against
  the published band taxes. [DFA forms][ar-forms] · [Annual brackets][ar-annual] · [Return table][ar-bands]
- **Deductions and credits.** The standard deduction is $2,470 per taxpayer, $4,940 joint. There are no exemptions.
  Personal credits are $29 single or separate, $58 joint or head of household and $29 per dependent. AR3 itemizes
  mortgage interest, real estate tax, charity and medical above 10% of AGI, but no income or sales tax. The state
  election is independent of the federal one. Federal income tax is not deductible. [AR1000ES][ar-es] ·
  [AR1000F][ar-return]
- **Low-income tables.** The 2025 tables are carried to 2026. Adjusted gross income selects the row; the standard
  deduction is built in, credits follow, and line 28 becomes AGI for the additional credit. Itemizers and status 4
  cannot use them. The test checks the first, last and a middle row of all five tables. [AR1000F tables][ar-tables]
- **Additional credit.** $60 through $26,500 of line 28, $5 less for each $100 or part above, and $0 above $27,600.
  Joint filers double it and status 4 sums each spouse's amount. It is nonrefundable. The test checks all 13 table
  rows at both ends. [AR1000F worksheet][ar-credit]
- **Married filing separately on one return.** Spouses may file status 4 on one return. The engine compares the
  joint return with the two separate columns and keeps the lower total, as the collector's spouse election states.
- **Employee UI, sales and homestead.** Arkansas employers fund UI. DOL's CY 2025 inventory lists employee UI taxes
  only in Alaska, New Jersey and Pennsylvania. DFA's general sales and use tax rate is 6.500%. Act 307 §2 places
  ordinary property tax payment in the year after levy. The unused homestead field projects payment in 2027 from
  the 2026 assessment and carries an estimate flag. [Employer handbook][ar-ui] · [DOL inventory][dol-ui] ·
  [DFA rates][ar-sales] · [Act 307][ar-payment] · [Homestead act][ar-homestead]
- **Filing gate.** Each filing threshold equals the first taxed row of its low-income table: $14,644 single, $20,821
  and $24,819 head of household, $24,696 joint. Below it the table gives $0. The joint two-dependent threshold
  prints $28,723, inside the table's $29,722 zero row. Separate filers below $9,470 owe at most $27, which the
  $29 credit removes. No gate is needed. [Who must file][ar-filing]

DFA's withholding example also checks the data. Gary's $2,127 monthly pay is $25,524 a year. Less $2,470, it leaves
$23,054 in the $23,000 band. The regular schedule at the $23,050 midpoint gives $495.70, or $496. Two $29 credits
leave $438, or $36.50 a month. [Withholding formula][ar-withholding]

### Arkansas household calculations

The moved households, federal lines, fuel volume and FICA are as in batch 1. Arkansas has no local income tax.
Property is ACS B25090 aggregate taxes divided by B25082 aggregate value, $1,262,968,800 ÷ $249,240,054,000, times
$400,000, which is $2,026.911453. Sales tax is 9.46% and gasoline is 25¢: the 24.7¢ excise and the 0.3¢
environmental fee. [ACS packets][packets] · [Fuel notice][ar-gas]

**Arkansas owner.** AR3 takes the $18,000 interest and $2,026.91 property tax, rounded to $20,027, over the $2,470
standard deduction. The lower regular brackets contribute $5,600 × 2% + $4,800 × 3% + $10,400 × 3.4% = $609.60.
Net taxable income of $79,973 uses the $79,950 midpoint. The schedule gives $609.60 + 3.7% × $53,550 = $2,590.95,
rounded to $2,591. The $29 credit leaves **$2,562**. Federal itemizing takes the $2,562 payment, the property tax
and the interest, for $22,588.911453. Federal taxable income is $77,411.088547 and the $77,400 row gives $11,746.
Combined income tax is $14,308. With $1,892 sales and $85.028742 state fuel, the yearly total is **$26,024.52**.

**Arkansas renting family.** Filing jointly, $95,000 − $4,940 leaves $90,060. The $90,050 midpoint gives
$609.60 + 3.7% × $63,650 = $2,964.65, rounded to $2,965, less $58 and $29 for the child, or $2,878. Filing status 4,
the spouses deduct $2,470 each and have $52,530 and $37,530. Their midpoints of $52,550 and $37,550 give
$1,577.15 and $1,022.15, which round to $1,577 and $1,022. The first column takes the $29 personal and $29
dependent credits, and the second $29, so separate filing gives **$2,512** and is chosen. Federal tax is $4,843 as
in batch 1. Sales are $1,135.20 and the yearly total is **$16,140.20**.

| 2026 yearly tax | AR |
| --- | ---: |
| NY owner | $26,024.52 |
| TX renting family | $16,140.20 |

The [batch 3 goldens][goldens-3] pin the same fields as batch 1.

### Arkansas edge-case probes

Probes use whole-dollar wages with no premiums, deferrals, spending or miles. Each pins the Arkansas base, line 28,
schedule tax, both credits' entitlement and applied amount, and the state tax. Federal tax does not enter Arkansas,
so the yearly total is checked as FICA plus federal tax plus the hand-calculated state tax.

**Low-income tables.** A single earner at $14,643 owes $0 and at $14,644 owes the $29 row, which the $29 credit
cancels. At $16,000 the $117 row less $29 and the $60 additional credit leaves **$28**. At $17,500 the last $222 row
leaves **$133**. One dollar more leaves the table: $15,031 of net income, taxed at the $15,050 midpoint, is $227.50,
or $228. The same credits leave **$139**. A head of household with one child owes $0 at $20,820. At $20,821 the $67
row is less than the $87 of credits. With two children the rows are $0 at $24,818 and $94 at $24,819, both cleared by
$116 of credits. At $29,000 the $603 row leaves **$487**. At $29,001 the ordinary $26,531 band gives $615.15, or $615.
Less $116 and a $55 additional credit, that leaves **$444**. A joint couple with two children and one earner owes
the $790 row at $36,100, or **$674**. At $36,101 the ordinary $31,161 band gives $785, or **$669**.

**Additional credit.** Single earners at $28,970, $28,971, $30,070 and $30,071 have line 28 of $26,500, $26,501,
$27,600 and $27,601. The credits are $60, $55, $5 and $0. Their bands give $615, $615, $656 and $656. After the $29
credit, Arkansas tax is **$526**, **$531**, **$622** and **$627**. A joint couple with one $31,440 earner has $26,500
of joint line 28, a $120 doubled credit and **$437**. Separate filing would give $28,970 to one spouse, $704 of tax
and $586 after credits, so joint is kept. Two $15,720 earners file separately: each $13,250 band gives $173.50,
rounded to $174, less $29 and $60, for **$170** in total.

**Regular schedule.** Above $26,400 the tax is $609.60 plus 3.7% of the excess at the midpoint, rounded once.
At $69,999 and $70,000 the midpoints are $69,950 and $70,050, giving $2,221 and $2,225. Both $74,900 and
$75,000 use $74,950 and give $2,406. At $75,001 the midpoint advances to $75,050 and gives $2,410.
A single filer earning $78,371 deducts $2,470, leaving $75,901. The $75,950 midpoint gives $609.60 +
3.7% × $49,550 = $2,442.95, or $2,443. The $29 credit leaves **$2,414**. Taxable income of $80,000 uses
$79,950 and gives $2,591. At $94,700 the $94,650 midpoint gives $3,134.85, rounded to $3,135.

**High schedule.** Tax is $94 plus 3.7% of the excess over $4,700. The first adjustment band gives $3,426
less $290 at $94,701. The final band gives $3,529 less $10 at $97,600. At $97,601 the $97,650 midpoint
gives $3,533.15, rounded to $3,533. The band ending at $98,000 uses $97,950 and gives $3,544.25, or $3,544.
One dollar more uses $98,050 and gives $3,548. At $99,900 the $99,850 midpoint gives $3,615. From $99,901
through $100,000 the $99,950 midpoint gives $3,618.25, or **$3,618**. The exact Act 2 formula at $100,000
would give $3,620.10. DFA starts exact calculation at $100,001, where $3,620.10 + 3.7% × $1 rounds to $3,620.
At $100,011 the exact tax first rounds to $3,621. At $100,200 the exact half of $3,627.50 rounds to $3,628.
Single-filer tax is each schedule amount less $29. [Act 2][ar-act2] · [Annual brackets][ar-annual] · [Return][ar-bands]

**Medical floor.** A single $60,000 renter with $10,000 of medical costs deducts $10,000 − $6,000 = $4,000 on AR3.
That beats $2,470, leaving $56,000. The $56,050 midpoint gives $1,706.65, or $1,707, and **$1,678** after the
credit. Federal medical above 7.5% is $5,500, so the federal return keeps its standard deduction.

### Arkansas mutation checks

The original batch-3 sweep caught 32 isolated mutations with household, probe or reference assertions.
The worksheet row describes the original import before #584.

| Rule | Mutation |
| --- | --- |
| Deductions and credits | Single standard $2,470 → $2,500; joint $4,940 → $5,000; personal $29 → $30; head of household $58 → $60; joint $58 → $60; dependent $29 → $30; medical floor 10% → 7.5% |
| Schedules | Top-rate field 3.7% → 3.9%; 2% start $5,600 → $5,700; 3.4% → 3.5%; 3.7% start $26,400 → $26,500; high-schedule 3.7% start $4,700 → $4,800; first adjustment $290 → $300 |
| Low-income tables | Single zero row through $14,643 → $14,600; single $29 row → $30; single last row $222 → $220; head two-plus last row $603 → $600; joint two-plus last row $790 → $800 |
| Additional credit | Maximum $60 → $65; full through $26,500 → $26,400; step $100 → $200; reduction $5 → $6; zero above $27,600 → $27,500; joint multiplier 2 → 1 |
| AR1000ES supplement | Rows start $70,000 → $80,001; second row base $2,591 → $2,595; first band tax $3,136 → $3,140; band table through $97,600.99 → $97,500.99; exact schedule from $100,000 → $99,000 |
| Other lines | Sales 9.46% → 9.4%; ACS aggregate owner taxes +1%; fuel 25¢ → 24.7¢ |

The #584 annual boundary goldens caught eight isolated mutations. Restoring the voucher rows failed at $70,000.
Advancing every hundred, shifting every band, or shifting the first band one dollar late failed at $70,000 or
$75,000. Switching to exact income one dollar early or late failed at $100,000 or $100,001. Continuing to use
midpoints above the cutoff failed at $100,001. Truncating tax failed at $70,000. Only Arkansas uses this worksheet
in production.

### Arkansas limits

- The annual schedule remains a projection pending DFA's 2026 return. Comparing whole-dollar taxable incomes below
  $70,000, the ordinary midpoint tax ranges from $0.98 below AR1000ES ($1 versus $1.98 at $5,699) to $4.10 above
  ($2,214 versus $2,209.90 at $69,700). AR1000ES also gives $3,621.73 at $99,999 and $3,618 at $100,000.
  [AR1000ES][ar-es] · [DFA forms][ar-forms]
- The low-income tables, the $60 additional credit and the joint multiplier are 2025 values carried to 2026 and stay
  marked estimated. DFA's 2026 low-income withholding tables keep the $14,643 single zero row.
- The column's other estimates stay flagged: the carried 2025 itemization shape, the Tax Foundation local sales
  rate and the ACS, FHWA and IRS proxies. [Collector note][collector-note]

## Batch 4 · Mississippi

The Mississippi column, three default-input packets and eight publisher extracts come from the same collector
commit. `tests/us/p414-south-central/imports-batch4.json` pins all 12 SHA-256 hashes and the test compares each byte.
The column and packets cite 16 sources. Nine were already in production and match the collector records exactly, so
the registry appends the other seven in collector order. The collector cached DOR's 2026 withholding guide (89-700-25,
revised January 13, 2026) without citing it. It prints the 2026 exemptions, deductions and rate, so the registry
gains a record for it and the reference test cites it. The collector's `INDEX.md` has one Mississippi row, for SB
3124, so eight rows are built from the extract headers.

No supplement is needed. The base parameters match the P6a fixture the engine was reviewed against. The schedule
is ordinary brackets and the only income-tax credit is a verified zero. Both moved households complete without one.

### Mississippi rules checked against the publications

- **Rate.** Taxable income above $10,000 is taxed at 4% in 2026, after 4.4% in 2025 and before 3.75% in 2027. Every
  filing status uses the same schedule. The withholding guide prints the same 2026 table.
  [General information][ms-general] · [Withholding guide][ms-guide] · [Instructions][ms-return]
- **Exemptions and standard deductions.** Exemptions are $6,000 single or separate, $8,000 head of family and $12,000
  married, plus $1,500 for each federal dependent. Standard deductions are $2,300, $3,400 and $4,600. The guide prints
  head of family as $8,000 plus the required dependent, $9,500. These statutory amounts are not indexed.
- **Head of family.** The taxpayer must keep a home for a dependent who lives there the whole year. A married
  taxpayer must also live apart from the spouse all year. A federal head of household whose dependent lived in the
  home part of the year files single but keeps the dependent's $1,500. [Instructions, p. 6][ms-return]
- **Married filing.** A joint return puts everything in one column. A combined return, for two earners, gives each
  spouse a column, divides the $4,600 and $12,000 in any way and applies the schedule to each column, so each spouse
  has a $10,000 zero band. One spouse's income cannot be moved to the other. DOR's John and Mary example shows the
  per-column schedule. The engine compares the joint return with every whole-dollar combined split and keeps the
  lowest tax. Separate returns are never cheaper than the best combined split, so the engine does not model them.
- **Itemized deductions.** Schedule A follows federal Schedule A with medical above 7.5% of federal AGI, but state
  income tax and taxes in lieu of it are removed from taxes paid. The instructions note the federal SALT limit. The
  state election is independent of the federal one. Federal income tax is not deductible. [Schedule A][ms-return]
- **Filing gate.** A return is required above $8,300 single or $16,600 married, plus $1,500 per dependent. Each
  threshold is the standard deduction plus the exemption, so income below it has no taxable income. The $10,000
  zero band then covers more, so no gate is needed. [General information][ms-general]
- **Credits.** No state earned-income, child or renter credit applies to the common case. The dependent-care credit
  (25% of the federal credit, federal AGI of $50,000 or less) and 15 other credits are stored as unmodelled programs.
  [FAQ][ms-faq] · [Incentives][ms-incentives]

DOR's 2025 example also checks the data. John's $23,000 at 4.4% above $10,000 is $572. With Mary's $40,000 in her
own column, the couple owes $1,892. At the stored 2026 rate the same incomes give $520 and $1,720.

### Mississippi household calculations

The moved households, federal lines, fuel volume and FICA are as in batch 1. The column has no local income tax.
Property is ACS B25090 aggregate taxes divided by B25082 aggregate value, $1,101,790,400 ÷ $210,343,587,700, times
$400,000, which is $2,095.220324. Sales tax is 7.06%. Gasoline is 21.4¢ through June 30 and 24.4¢ from July 1,
excise plus the 0.4¢ environmental fee, or 22.912329¢ weighted by 181 and 184 days. [ACS packets][packets] ·
[Fuel rates][ms-gas]

**Mississippi owner.** Schedule A takes the $18,000 interest and $2,095.22 property tax, rounded to $20,095, over the
$2,300 standard deduction. Taxable income is $100,000 − $20,095 − $6,000 = $73,905. Tax is 4% × $63,905 = $2,556.20,
or **$2,556**. Federal itemizing takes the $2,556 payment, the property tax and the interest, for $22,651.220324.
Federal taxable income is $77,348.779676 and the $77,300 row gives $5,800 + 22% × $26,925 = $11,723.50, or
$11,724. With $1,412 sales, $62.581154 federal and $77.928259 state fuel, the yearly total is **$25,577.73**.

**Mississippi renting family.** Mississippi wages are $55,000 and $40,000 after the cafeteria premium and the 401(k)
deferral. The deduction and exemptions are $4,600 + $12,000 + $1,500 = $18,100. Filing jointly, $76,900 is taxable and
the tax is $2,676. A combined return taxes each column above its own $10,000. Any split that leaves both columns at
$10,000 or more taxes $76,900 − $20,000 = $56,900 at 4%, or **$2,276**. The golden pins the first such split in the
engine's order, with all $18,100 in the second column: $55,000 and $21,900, taxed $1,800 and $476. Federal tax is
$4,843 as in batch 1. Sales are $847.20 and the yearly total is **$15,616.20**.

| 2026 yearly tax | MS |
| --- | ---: |
| NY owner | $25,577.73 |
| TX renting family | $15,616.20 |

The [batch 4 goldens][goldens-4] pin the same fields as batch 1.

### Mississippi edge-case probes

Probes use whole-dollar wages with no premiums, deferrals, spending or miles. Each pins the Mississippi base,
the schedule tax and the state tax. Combined-return probes pin the totals across both columns, because every split
that uses the same zero band gives the same tax. Federal tax does not enter Mississippi, so the yearly total is
checked as FICA plus federal tax plus the hand-calculated state tax and any entered property bill.

**Zero band and rounding.** A single $18,300 earner deducts $2,300 and $6,000 and has $10,000 taxable, owing $0. At
$18,312 the $12 above the band gives $0.48, or **$0**. At $18,313 it gives $0.52, or **$1**. A single $8,000 earner is
below the $8,300 filing threshold and has no taxable income.

**Joint, dependents and combined returns.**
- One $60,000 earner filing jointly has $43,400 taxable and owes 4% × $33,400 = **$1,336**. A combined return needs
  two earners.
- The same couple with an 8-year-old and a 20-year-old non-student dependent adds $3,000. Taxable income is $40,400
  and tax **$1,216**.
- Two $30,000 earners share $16,600 of deductions and exemptions. Total taxable income is $43,400. Both zero bands
  are used, so a combined return owes 4% × $23,400 = **$936**, against $1,336 jointly.
- With $50,000 and $5,000, total taxable income is $38,400. The second spouse's column can hold only its own $5,000,
  so the zero bands cover $15,000 and the tax is 4% × $23,400 = **$936**, against $1,136 jointly.
- With $40,000, $10,000 and a child, total taxable income is $50,000 − $18,100 = $31,900. The second column's $10,000
  fills its band, and the tax is 4% × $11,900 = **$476**, against $876 jointly.

**Head of family.** A federal head of household with a 10-year-old sibling who lived in the home all year deducts
$3,400, $8,000 and $1,500. Taxable income is $27,100 and tax **$684**. If the sibling lived there seven months, the
taxpayer files single: $40,000 − $2,300 − $6,000 − $1,500 = $30,200, and tax **$808**.

**Medical floor.** A single $60,000 renter deducts medical costs above $4,500. At $6,812 that is $2,312, which leaves
$51,688 and $1,667.52. The $2,300 standard deduction leaves $51,700 and $1,668, the same rounded tax, so the
standard deduction is kept at **$1,668**. At $6,813 Schedule A gives $2,313, $51,687 taxable and $1,667.48, or
**$1,667**. Federal medical above 7.5% is under the $16,100 standard deduction, so the federal return stays
standard.

**Property-tax limit.** A single owner has a $15,000 property bill and $30,000 interest. At $505,000 the federal
limit is still $40,400, so Schedule A takes $45,000. Taxable income is $454,000 and tax **$17,760**. Federal
itemizing takes $15,000 + $17,760 + $30,000, leaving $442,240 taxable. At $600,000 the limit is
$40,400 − 30% × $95,000 = $11,900. Schedule A takes $41,900, leaving $552,100 and tax **$21,684**. Federal taxable
income is $558,100, as in batch 2's Alabama probe.

**Coverage gaps kept visible.** A federal head of household with the taxpayer's own child returns the
`filingUnit.mississippiMaritalStatus` gap, because a married parent living apart could file federal head of household
but not Mississippi head of family. A federal single filer with a full-year resident child returns the
`filingUnit.headOfFamilyMaintenance` gap. Neither moved household reaches these checks. #578 tracks a related
predicate that ignores the new dependent support fact.

### Mississippi mutation checks

Each of 27 isolated mutations of `MS.yaml` failed a targeted household, probe or reference assertion, besides the
byte check. The original bytes were restored.

| Rule | Mutation |
| --- | --- |
| Deductions | Single $2,300 → $2,400; head of family $3,400 → $3,500; joint $4,600 → $4,700; separate $2,300 → $2,400; medical floor 7.5% → 10% |
| Exemptions | Single $6,000 → $6,100; head of family $8,000 → $8,100; joint $12,000 → $12,100; separate $6,000 → $6,100; dependent $1,500 → $1,600 |
| Schedule | Top-rate field 4% → 4.4%; zero-band rate 0% → 1%; band end $10,000 → $10,100; excess rate 4% → 4.4%; per-unit schedule true → false |
| Credits | Verified-zero amount $0 → $10; dependent-care percent 25% → 20% |
| Other lines | Payroll zero $0 → $10; sales 7.06% → 7%; first IRS spending cell $611 → $612; median owner value; ACS aggregate owner taxes +1%; gross rent; licensed drivers; January fuel 21.4¢ → 21¢; July fuel 24.4¢ → 24¢ |

A positive county rate, even with the basic sum, fails schema validation without benchmark inputs, so it is not
counted. The separate-return amounts, medical floor, per-unit flag, verified-zero amount and dependent-care fields are
caught only by reference assertions. The engine takes the medical floor from federal Schedule A, which also uses 7.5%.

### Mississippi limits

- The engine applies the federal SALT phase-down to Mississippi's taxes line. The 2025 instructions print only the
  $40,000 limit and say to enter federal Schedule A amounts. The $600,000 probe follows the federal line.
- Mississippi adopts federal itemized amounts and the federal income-based limit under 35 Miss. Admin. Code
  III.2.11.100 and .103. Federal §68 was suspended for 2025, so that year's Mississippi Schedule A adds its lines
  without applying the limit. In 2026, §68 applies when federal taxable income before itemized deductions exceeds
  the start of the federal 37% bracket for the taxpayer's filing status. For a single owner with $900,000 in income,
  the deduction falls from $40,000 to $37,838 and Mississippi tax increases by $86. The P6a Mississippi tests cover
  the reduction. [Mississippi regulation][ms-itemized-reg] · [26 U.S.C. §68][federal-section-68]
- Combined-return goldens and probes depend on the engine keeping the first lowest-tax split. Every tied split gives
  the same tax, so the probes pin totals only.
- Separate returns (two returns) are not modelled; they are never cheaper than the best combined split.
- See the [senior worksheet](p836.md) for the additional age and blind boxes in Form 80-105 line 8.
- The column's estimates stay flagged: the carried 2025 filing-unit and itemization instructions, the Tax Foundation
  local sales rate, the zero local-income inference, and the ACS, FHWA and IRS proxies. [Collector note][collector-note]

## Senior acceptance rows for batches 2–4

These 2026 signed annual amounts include all taxes in USD. They were previously incomplete.
The [independent calculations](p836.md) cover both tenures, elections and assumed parcel histories.
The [new tests](../../../../tests/us/p836/returns.test.ts) check the annual amounts and separate state returns.

| Home | Profile | Renter | Owner |
| --- | --- | ---: | ---: |
| AL | Single retired | 1924.33 | 3084.33 |
| AL | Joint retired | 2553.73 | 3713.73 |
| AL | Single working | 35369.55 | 36469.55 |
| AL | Joint working | 13078.84 | 14213.84 |
| AR | Single retired | 1257.81 | 2657.81 |
| AR | Joint retired | 1875.44 | 3275.44 |
| AR | Single working | 34957.39 | 36357.39 |
| AR | Joint working | 11911.17 | 13311.17 |
| MS | Single retired | 1283.11 | 2683.11 |
| MS | Joint retired | 1999.41 | 3399.41 |
| MS | Single working | 34089.19 | 35489.19 |
| MS | Joint working | 11730.44 | 13130.44 |

[collector]: https://github.com/yuorme/tax-visualizer/pull/443
[collector-note]: https://github.com/yuorme/tax-visualizer/blob/89bcccffca9837c80d18a55f3b03a8ae8230ddb5/docs/verification/2026/us/p4-sc.md
[goldens]: ../../../../tests/us/p414-south-central/golden-batch1.json
[packets]: ../../../../tests/us/p4-sc/packets/
[p8b]: p8b.md
[p6c-sc]: p6c-sc.md
[ky-child]: ../sources/p414-ky-qualifying-child.txt
[p596]: https://www.irs.gov/pub/irs-prior/p596--2020.pdf#page=10
[irs-table]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf
[irs-salt]: https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf
[irs-chart-a]: https://www.irs.gov/pub/irs-pdf/p4012.pdf
[ky-efile]: https://revenue.ky.gov/Software-Developer/Documents/TY2026%20E-File%20HandBook%20Publication%201345%20v1.0.pdf
[ky-schedule-a]: https://revenue.ky.gov/Forms/740%20Schedule%20A%20%282025%29.pdf
[ky-kenton]: ../sources/p4-sc-ky-kenton.txt
[ky-gas-order]: https://governor.ky.gov/attachments/20260505_Executive-Order_2026-235_State-of-Emergency-Relating-to-Gas-Prices_Gas-Taxes.pdf
[ky-family]: https://apps.legislature.ky.gov/law/Statutes/statute.aspx?id=49188
[ky-credits]: ../sources/p414-ky-tax-credits-page.txt
[la-final]: https://dam.ldr.la.gov/lawspolicies/RIB%2026-019.pdf
[la-return]: https://dam.ldr.la.gov/taxforms/IT540i-WEB-2025-Revised-7-26.pdf
[la-reform]: https://dam.ldr.la.gov/lawspolicies/RIB-25-012-Louisiana-Individual-Income-Tax-Reform-1.pdf
[la-filing]: https://www.legis.la.gov/legis/Law.aspx?d=101069
[ok-return]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/software-developers/Dev511-Pkt-26.pdf
[ok-rates]: https://www.oscn.net/applications/oscn/deliverdocument.asp?citeid=92565
[ok-relief]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/538-S.pdf
[ok-eitc]: https://www.irs.gov/pub/irs-drop/rp-19-44.pdf
[ok-511]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/511-Pkt.pdf#page=35
[ok-511-eic]: https://oklahoma.gov/content/dam/ok/en/tax/documents/forms/individuals/current/511-EIC.pdf#page=9
[irc-24]: https://uscode.house.gov/us/usc/t26/s24/
[tn-constitution]: https://publications.tnsosfiles.com/pub/2023%20TN%20Constitution.pdf
[tn-hall]: https://www.tn.gov/content/dam/tn/revenue/documents/tax_manuals/august-2022/Hall-Income-Tax.pdf
[or-support]: p414-west.md#dependent-eligibility-follow-up-for-565
[goldens-2]: ../../../../tests/us/p414-south-central/golden-batch2.json
[al-rates]: ../sources/p4-sc-al-rates.txt
[al-table]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=25
[al-worksheet]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=30
[al-federal]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=31
[al-filing]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=5
[al-dependents]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=10
[al-schedule-a]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf#page=19
[al-withholding]: https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf#page=8
[al-eia]: ../sources/p4-sc-eia-fuel-2026.txt
[irs-salt-2026]: ../sources/p4-sc-irs-salt-2026.txt
[goldens-3]: ../../../../tests/us/p414-south-central/golden-batch3.json
[ar-act2]: ../sources/p4-sc-ar-act2.txt
[ar-rates]: ../sources/p4-sc-ar-rates.txt
[ar-handbook]: ../sources/p4-sc-ar-handbook.txt
[ar-es]: https://www.dfa.arkansas.gov/wp-content/uploads/2026_Final_AR1000ES_2.pdf#page=2
[ar-return]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf
[ar-tables]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=28
[ar-credit]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=25
[ar-filing]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=10
[ar-withholding]: ../sources/p4-sc-ar-withholding.txt
[ar-gas]: ../sources/p4-sc-ar-gas-october.txt
[goldens-4]: ../../../../tests/us/p414-south-central/golden-batch4.json
[ms-general]: ../sources/p4-sc-ms-general.txt
[ms-guide]: ../sources/p4-sc-ms-guide.txt
[ms-return]: ../sources/p4-sc-ms-return.txt
[ms-faq]: ../sources/p4-sc-ms-faq.txt
[ms-incentives]: ../sources/p4-sc-ms-incentives-2026.txt
[ms-gas]: ../sources/p4-sc-ms-gas.txt
[ms-itemized-reg]: https://www.sos.ms.gov/adminsearch/ACCode/00000158c.pdf#page=20
[federal-section-68]: https://uscode.house.gov/us/usc/t26/s68/
[ar-annual]: ../sources/p584-ar-annual-brackets.txt
[ar-bands]: https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf#page=33
[ar-forms]: ../sources/p584-ar-forms.txt
[ar-ui]: ../sources/p584-ar-ui-handbook.txt
[dol-ui]: ../sources/p584-dol-ui.txt
[ar-sales]: ../sources/p584-ar-sales-rates.txt
[ar-payment]: ../sources/p584-ar-act307.txt
[ar-homestead]: ../sources/p4-sc-ar-homestead.txt

## Kentucky, Louisiana and Oklahoma senior acceptance

Each [2026 senior worksheet](p849.md) adds federal income, employee payroll, resident income after refunds,
local wages, general sales and gasoline tax. Owners add the approved parcel payment. The [new golden
returns](../../../../tests/us/p849/returns.json) use the statewide defaults. Amounts are signed USD.
The previous [#696](https://github.com/yuorme/tax-visualizer/issues/696) guard withheld all 24 totals.

| State | Profile | State tax | Renter before → after | Owner before → after |
| --- | --- | ---: | ---: | ---: |
| KY | Single retired | 0 | incomplete → 923.47 | incomplete → 2,523.47 |
| KY | Joint retired | 0 | incomplete → 1,434.94 | incomplete → 3,034.94 |
| KY | Single working | 3,342 | incomplete → 35,332.56 | incomplete → 36,932.56 |
| KY | Joint working | 1,767 | incomplete → 12,725.53 | incomplete → 14,325.53 |
| LA | Single retired | 0 | incomplete → 1,306.77 | incomplete → 2,806.77 |
| LA | Joint retired | 0 | incomplete → 1,942.23 | incomplete → 3,442.23 |
| LA | Single working | 2,845 | incomplete → 33,878.46 | incomplete → 35,378.46 |
| LA | Joint working | 880 | incomplete → 11,489.55 | incomplete → 12,989.55 |
| OK | Single retired | −40 | incomplete → 1,265.53 | incomplete → 2,865.53 |
| OK | Joint retired | 0 | incomplete → 2,007.06 | incomplete → 3,607.06 |
| OK | Single working | 4,404 | incomplete → 35,379.13 | incomplete → 36,979.13 |
| OK | Joint working | 1,385 | incomplete → 12,053.01 | incomplete → 13,653.01 |
