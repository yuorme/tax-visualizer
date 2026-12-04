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
It beats the $3,360 standard deduction, leaving $82,000 and $2,870 at 3.5%. The local default is 1.1575983249% county
and 0.4880447641% city on $101,000 gross wages, or $1,169.174308 and $492.925212. Kenton County's guide says
withholding applies before Section 125 and 401(k) reductions. Schedule A line 5a takes $4,532.099520 of income taxes
over $1,200 of sales tax at 6%. Property is $2,938.139582. Federal taxable income is $74,529.760898, which gives
$11,108 in the $74,500 row. Kentucky fuel was 26.4¢ for 314 days and 16.4¢ for May 11–June 10. For June 11–30,
the reduction applied only in 33 communities holding 1,081,666 of 4,606,864 residents, giving 24.052056¢. The
day-weighted rate is $0.254220, or $86.464130. The yearly total is **$27,577.28**.
[KY-1345][ky-efile] · [KY Schedule A][ky-schedule-a] · [Kenton guide][ky-kenton] · [Fuel order][ky-gas-order]

**Kentucky renting family.** Spouses filing separately on a combined return each take $3,360. Their $51,640 and
$36,640 give $1,807 and $1,282, or $3,089. That is less than $3,207 on one joint deduction. Family size three has a
$27,320 threshold, so $95,000 earns no family credit. Local tax on $104,000 is $1,203.902258 county and $507.566555
city. Federal standard holds. Sales are $720, and the yearly total is **$18,013.47**. [KY-1345][ky-efile]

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
| NY owner | $27,577.28 | $26,324.24 | $27,536.67 | $23,514.54 |
| TX renting family | $18,013.47 | $15,786.20 | $16,610.20 | $13,646.20 |

The [batch goldens][goldens] pin both elections, the preliminary payment, federal and every state taxable income,
each ledger line, yearly total, ranking and separate health cost.

### Edge-case probes

All probes use whole-dollar wages, zero premiums and deferrals, no miles and the stated home overrides.

**Kentucky family size credit and a student.** A head of household has $22,506 wages and a 22-year-old full-time
student at home all year. The student counts under KRS 141.066, so the family-of-two threshold is $21,640.
The tax is round(($22,506 − $3,360) × 3.5%) = $670. The 104% ceiling is $22,505.60, and DOR's tables round
it to $22,506. DOR's 2025 cutoff of $42,760 is $32,150 × 133% = $42,759.50 rounded up. The credit is 90%, or $603,
leaving $67. At $22,507 it is 80%, or $536, leaving $134. A 24-year-old student no longer counts, so the
family-of-one 133% cutoff of $21,227 gives no credit and $670. Yearly tax adds 1.6456430891% local tax, FICA and the
federal result. The two student cases have $4,427 EITC and the 24-year-old case has $143 after the $500 ODC.
The totals are **−$2,267.92**, **−$2,200.83** and **$2,905.08**. [KRS 141.066][ky-family] · [DOR credits][ky-credits]

**Kentucky itemizes alone.** A single $60,000 owner has $8,000 interest, a $2,000 property bill and no spending.
Federal itemizing totals $12,807.39, including $1,820 state and $987.385853 local tax. That is below $16,100, so the
federal return takes standard. Kentucky still itemizes the $8,000 and taxes $52,000 at 3.5% = $1,820. Federal tax
is $5,023 on $43,900, and the yearly total is **$14,420.39**.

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

The orchestrator tracks both gaps separately. The batch goldens avoid them.

**Kentucky self-supporting student (#572).** A single parent earns $20,000 with a 22-year-old full-time student
at home all year. The student pays over half their own support, so no federal claim flag is set.
KRS 141.066 uses §152(c), whose support test excludes this student. The family is one, and $20,000 is 125.3% of $15,960.
The credit is 30% of $582, or $175, so state tax is **$407**. The yearly total is **$2,659.13**. `residentChild` in
`src/us/engine/state/credits/regions/sc/rules.ts` counts the student, awards $582 and returns $2,252.13. Its inputs
can't separate this case from a custodial child released to the other parent, who does count. This needs the same
support fact identified for Oregon's Kids Credit in `src/us/contracts/household.ts`. [Oregon follow-up][or-support]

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
- Kentucky's local default is an effective rate on gross wages. Kenton County supports that base.
  Ordinances that tax Medicare wages would exclude Section 125 premiums.
- The collector's estimates remain flagged. They include carried 2025 filing shapes, Oklahoma's draft packet,
  $50-midpoint table approximation and frozen-EITC formula, and Louisiana's federal filing thresholds. They also
  cover the population-weighted sales and local rates, fixed-rate Kentucky city carries, and IRS, ACS and FHWA proxies.
  Narrow-population and dependent-care programs stay stored with their model flags disabled.
  [Collector note][collector-note]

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
