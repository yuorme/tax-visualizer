# Ohio resident-weighted local returns, 2026

[Engine #1050](https://github.com/yuorme/tax-visualizer/issues/1050) uses the
[Ohio collection](p4-oh.md) on both home and comparison bars. Its standalone schedule has a separate
schema from the optional gross-wage percentages. An entered percentage, including zero, replaces only
that home's line. Entered statutory returns still use the [resident worksheet](p633-oh.md).
Existing golden files retain their inputs and amounts. Assertions that depended on missing local lines change below.
[Acceptance #918](https://github.com/yuorme/tax-visualizer/issues/918)
and [publication #736](https://github.com/yuorme/tax-visualizer/issues/736) remain separate.

## Independent method

I read the [annual schedules](../../../../data/us/2026/local/oh/schedules.json) as rational numbers in Python.
I grouped residents by school class and rate, then separately by place and workplace IDs. Each group contributes
its population times a whole-dollar return. Divide the sum by 11,900,510 exactly once per line. Preserve
fractions of a cent through Schedule A and round only for display. Untaxed residents stay in the denominator.

### School district return

Use [R.C. 5748.01(E)](https://codes.ohio.gov/ohio-revised-code/section-5748.01),
[SD 100](../sources/p414-oh-return-method.txt), the [2026 levy list](../sources/p420-school-list.txt),
[exemptions](../sources/p4-mw-oh-exemption-law.txt) and [R.C. 5748.06](../sources/p633-oh-district-senior.txt).
Subtract taxable Social Security, railroad equivalents, qualifying disability benefits and the Ohio medical
deduction from federal AGI to obtain Ohio MAGI. Keep ordinary private pensions. Traditional districts use MAGI less
exemptions. Earned districts use the smaller of federal compensation and MAGI. Both floors are zero.

| Rate | Traditional residents | Earned residents |
| ---: | ---: | ---: |
| 0.25% | 0 | 10,450 |
| 0.50% | 291,342 | 38,470 |
| 0.75% | 183,008 | 244,535 |
| 1.00% | 534,116 | 379,907 |
| 1.25% | 191,549 | 90,553 |
| 1.50% | 109,668 | 143,441 |
| 1.75% | 86,765 | 23,420 |
| 2.00% | 31,647 | 24,306 |

The remaining 9,517,333 have no levy. Round each district tax half up. If either filer reached 65 during the
year, subtract $50 once, limited to that tax. Neither the state credit income limit nor a distribution election
cancels this school credit. With $5,049 or $5,050 of earned income in Athens at 1%, $50.49 and $50.50 become
$50 and $51, leaving $0 and $1. In the $5,000 senior wage case even the maximum traditional rate leaves
only $2 on $2,600. The earned side at 2% leaves $50 on $5,000. Netting the credit after averaging would lose both.

**Retired single.** Of $23,500 AGI remove $3,500 taxable benefits and $2,400 exemption. With $17,600 taxable,
the seven positive traditional rows above give $38, $82, $126, $170, $214, $258 and $302 after credit.
Their dot product with population is 181,351,314. Earned income is zero. The default is **$15.24**.

**Retired joint.** Remove $11,100 benefits from $41,100 AGI, then two $2,400 exemptions. On $25,200 the same
rows give $76, $139, $202, $265, $328, $391 and $454 after one credit. The weighted sum is 290,495,978,
or **$24.41** statewide. Neither household has wage tax. See the [benefit worksheets](p870.md).

For Arcadia at 1%, $40,000 and $40,001 of MAGI give $376 and $379 after the exemption falls from $2,400
to $2,150. At $80,000 and $80,001 the results are $779 and $781 as the exemption falls to $1,900.
At $499,999 and $500,000 they are $4,981 and $5,000 as it disappears. On $100,000 a qualifying parent with
an ITIN brings the total exemption to $3,800, yielding $962 versus $981 without the parent. With neither
parent nor personal exemption, tax is $1,000. Athens at 1% takes $1,000 in each case.

At actual age 64 on December 31, even with a January 1 birthday, $40,000 wages leave $37,600 single
or $35,200 joint in traditional districts. The weighted school sums are 941,221,064 and 906,754,328.
Both have $40,000 of municipal pay, yielding 6,142,377,834 weighted dollars. At actual age 65, Arcadia's
$376 or $352 becomes $326 or $302, even if both spouses qualify. Athens drops from $400 to $350.

The four-resident probe deliberately combines different schedules. At 65 with $6,000 of wages the two
Arcadia weights each give zero after the $36 levy, the Athens weight gives $10, and the last has no levy.
The school mean is $2.50. Two Cincinnati weights at $108 and one Norton overlap at $150, plus the untaxed
resident, give ($216 + $150) / 4 = $91.50.

## Municipal and workplace returns

[R.C. 718.01](https://codes.ohio.gov/ohio-revised-code/section-718.01) uses Medicare wages here.
Traditional deferrals remain taxable, Section 125 premiums and pensions drop out. Exclude pre-18 earnings.
In Cincinnati at 1.8%, a worker with $5,250 gets zero at 17. At 18 a blank birthday allocation is unknown,
an explicit zero is zero and $1,000 gives $18. A January 1 birthday includes all wages.
The exact $94.50 rounds to $95 even though binary multiplication can undershoot the half.
Use [whole dollars](../sources/p633-oh-municipal-rounding.txt) consistently.

Uniform $73,328 pay gives $370 in Woodville (1% × 184/365 from July 1) and $984 for a May 1 start
(2% × 245/365, isolated schedule 9158). See [rates and allocation](p4-oh.md).
Under [R.C. 718.16](https://codes.ohio.gov/ohio-revised-code/section-718.16), add the workplace charge once
and give the resident municipality's credit up to its bill. On [RITA Form 37, page 2][form37], worksheet
column E and line 5c take the smaller of tax paid and wages times the credit rate. Apply the factor on
line 6. Other [rosters](p4-oh.md#municipal-and-workplace-checks) report a limit on the resulting credit,
so multiply the workplace tax by the factor first. Round each entered amount to whole dollars.
The following checks use $100,000 in qualifying wages.

| Place and workplace | City + workplace − credit | Total |
| --- | ---: | ---: |
| Hamilton 9018 | 2,000 + 2,000 − 2,000 | 2,000 |
| Beachwood 9051 | 2,000 + 2,500 − 2,000 | 2,500 |
| Columbus 9045 | 2,500 + 2,000 − 2,000 | 2,500 |
| Norton 9126 | 2,000 + 2,000 − 1,500 | 2,500 |
| Minerva Park 9045 | 2,000 + 2,000 − 0 | 4,000 |
| Perrysburg 9054 | 1,500 + 1,500 − 750 | 2,250 |

### Credit order checks

The following isolated pairs exercise the two calculation orders without changing the population map.
Use [Form 37][form37] with the [2026 credit rates](../sources/p420-rita-credits.txt).

- Cleveland Heights on $73,328 with workplace 9018 owes $1,650 at 2.25% and $1,467 at 2%.
  Column C is 1% × $73,328 → $733. Line 6 gives 50% × $733 → $367. The combined bill is $2,750.
  Capping after multiplication would credit $733 and charge $2,384. At $73,250 the exact $732.50 cap
  rounds to $733, then $366.50 to $367. The bill is $1,648 + $1,465 − $367 = $2,746.
  With $73,328 and workplace 9057 at 0.75%, the $550 paid controls. The bill is $1,650 + $550 − $275 = $1,925.
- Napoleon on $3,000 with workplace 9018 owes $45 and $60. The 1.5% cap gives $45, then 70% gives
  exactly $31.50, which rounds up despite binary multiplication undershooting. The combined bill is $73.
- The prior Beachwood probe sets a hypothetical 50% factor on $73,328 with workplace 9054. Form 37
  resolves its former missing result. The $1,100 paid is below the $1,467 cap, giving $1,467 + $1,100
  − $550 = $2,017. The separate unknown-credit probe still stops under [#420][local].
- Perrysburg on the Columbus roster with 9018 owes $1,500 + $2,000 on $100,000. Limit 50% of $2,000
  to 0.75% of wages. The $750 credit leaves $2,750. Applying RITA's order would give only $375 credit.

After [#1077](https://github.com/yuorme/tax-visualizer/pull/1077), all 2,265 populated areas and their
weights match the previous collection. District 9136 adds a zero-resident area. Neither updated Oakwood
has a workplace overlap. No mapped RITA overlap has a partial factor. Repeating the rational sums preserved
all 12 pairs of household numerators and the p791 endpoints below.

[form37]: ../sources/p420-rita-form-37.txt
[local]: https://github.com/yuorme/tax-visualizer/issues/420

The [collector's limits](p4-oh.md) remain under [#420](https://github.com/yuorme/tax-visualizer/issues/420).
Retain the same-workplace assumption, estimated zero and carry-forward rows, and only mapped active levies.
Of the unmatched boundary IDs, only 9069 has residents (584). Its [Finder row](../sources/p420-jedd-rates.txt)
ends in 2017. Its old 1.5% on even $450,000 × 584 / 11,900,510 would change the estimate by at most $0.34.
None of the unresolved credit pairs occurs in a taxable overlap.

### Indian Hill

The [village instructions](../sources/p420-indian-hill-instructions.txt) carry forward for 2026 under
[#420](https://github.com/yuorme/tax-visualizer/issues/420).
Apply the [enacted 0.5%](../sources/p420-indian-hill-2026.txt).
Line 3 of $5,000 or less owes zero, $5,001 gives $25. The model has no business addback or line 4a
public system pension. For line 4b use ordinary private payments on account of retirement eligible for the
[Ohio annual retirement credit](https://codes.ohio.gov/ohio-revised-code/section-5747.055).
Check eligibility before the state liability cap. With $5,000 wages, $500 pension gives no credit and $28
village tax, $501 or $4,000 gives $25, and $4,100 leaves $5,100 taxable or $26. At $101,899 less $1,900
exemption and a $4,000 qualifying pension, the income test passes and $97,899 × 0.5% gives $489.
One more dollar fails the test and $101,900 × 0.5% gives $510.

Assume ordinary retirement and no prior election for an unspecified senior split on this local line.
Honor explicit zero, split and election answers. Even a full $4,000 difference in the annual deduction affects
the average by only $20 × 6,114 / 11,900,510, about one cent. The retired examples deduct $4,000 once,
giving $80 single and $130 joint. Weighting by 6,114 residents adds $0.04 and $0.07 respectively.

## Disability pensions and the retirement election

[R.C. 5747.01(A)(4)](../sources/p633-oh-medical-law.txt) removes federally included disability benefits.
[Ohio Adm. Code 5703-7-08](../sources/p1050-oh-disability.txt),
[2025 line 42](../sources/p4-mw-oh-book.txt) and [draft 2026 line 45](../sources/p4-mw-oh-draft.txt)
require a disability-conditioned plan. In this employer pension model, Form 1040 line 1h identifies
payments before conversion to retirement. They are included in the pension once. Neither temporary sick
pay nor a pension already converted to retirement belongs in that entry. Do not infer disability from age,
blindness, payroll exemption or the retirement credit answer. Keep the medical floor on federal AGI.
Only the pension left in Ohio AGI can qualify for the joint credit (booklet line 12) or the retirement credit.

For both reviews the single renter has no wages, payroll tax, other charges or prior elections. The payment
is payroll exempt. Use the [federal tables](p8b.md) and [senior deductions](p870.md). At home and beside
Indiana the Ohio subtraction equals federal AGI, leaving zero state, school and Indian Hill tax.

- At 65 the $25,000 pension less $16,100 standard, $2,050 additional and $6,000 enhanced deductions leaves
  $850. The $862.50 midpoint at 10% gives **$86**. Previously $22,600 after one exemption produced district
  bills of $63, $120, $176, $233, $289, $346 and $402 after the credit. The population dot product is
  253,387,675. The village charged 0.5% × ($25,000 − $4,000) = $105. Removing
  (253,387,675 + 6,114 × 105) / 11,900,510 = $21.35 corrects $107.35.
- At 50 the blind filer's $24,000 less $16,100 and $2,050 leaves $5,850. The $5,875 midpoint at 10%
  gives **$588**. The old $21,600 traditional base gave $108, $162, $216, $270, $324, $378 and $432.
  Their weighted sum is 310,200,624. The village charged $100 on $20,000. Removing
  (310,200,624 + 6,114 × 100) / 11,900,510 = $26.12 corrects $614.12.
- With $50,000 wages and $25,000 pension, leaving $500 or $501 taxable gives Arcadia $484 either way
  after a $2,150 exemption. Indian Hill taxes $50,500 or $50,000, giving $253 or $250 even with a saved
  $25,000 retirement answer. At age 40, zero wages and explicit zero line 1h, ordinary $25,000 retirement
  gives $226 and $105. On a joint return the spouse receiving only disability has no qualifying income.
- With prior election No, $10,000 wages and $4,000 taxable pension, a distribution-only election preserves
  line 4b. The village gets 0.5% × $10,000 = $50. A current retirement election, alone or with distribution,
  displaces the annual retirement credit under [R.C. 5747.055](../sources/p414-oh-retirement-law.txt).
  Line 4b is zero and 0.5% × $14,000 = $70.

## Missing Ohio answers

Compare the combined signed annual range before rounding for display. Within $15, assume half of Box 5
from the birthday onward, payroll premiums on line 3, other medical costs on line 4, and no unconfirmed
dependent exemptions. Keep explicit answers. Larger ranges retain the [local coverage gap][local] and
[Ohio acceptance work](https://github.com/yuorme/tax-visualizer/issues/918).

- For one 18-year-old born after January 1, only the municipal line varies with pay allocation.
  Repeating the credit and date calculation above for every whole dollar through $1,200 gave a
  nondecreasing weighted charge. At $500 and $1,000, all post-birthday pay yields numerators 78,483,770
  and 154,069,326, or $6.59 and $12.95. The half-year numerators are 38,635,375 and 78,483,770.
  At $1,166 and $1,167, 177,698,204 and 178,631,784 straddle 15 × 11,900,510 = 178,507,650.
  At $1,200 the spread is $15.49.
- For a 40-year-old with $500 wages and a 75-year-old other dependent with neither SSN nor ODC,
  either exemption count leaves zero traditional base. Payroll $38.25 less $40 federal EITC plus
  (5,148,221 earned school + 78,483,770 city) / 11,900,510 gives **$5.28**. At $3,949 and $3,950 wages
  in a 1% traditional district, subtracting one $2,400 exemption gives $15.49 or $15.50 before rounding.
  A second exemption eliminates both. The first $15 spread is allowed, the second $16 spread is material.
- At $50,000, payroll is $3,825 and federal tax $3,823 on the $33,925 midpoint. Ordinary $1 medical
  is under the $3,750 floor. State tax is $332 + 2.75% × ($50,000 − $2,150 − $26,050) = $931.50 → $932.
  Local numerators 1,188,921,334 and 7,677,973,469 give **$9,325.09** total. A fully deductible dollar
  drops state tax to $931 and school to 1,188,387,218, giving **$9,324.04**. Blank answers vary over whole dollars.
  At $483 paid the maximum is $483. The first material whole-dollar payment is $484. An explicitly
  entered $482.50 and $0.50 split still rounds to $484. The previous blank $483 test incorrectly
  required a gap from that fractional possibility. Its assumed ordinary total is now $9,325.09.
  Both deductions give $918 state and 7,677,961,241 municipal. School numerators 1,177,065,588 and
  1,176,955,920 give $9,310.09 and $9,310.08. The unrounded spreads are $14.9973 and $15.0065.
- A $100,000 owner with $19,988 mortgage interest, $2,000 property tax, zero local rates and $650
  medical can cross a federal tax-table row. Classifying $0, $50 or $650 as line 1 changes Ohio tax
  to round($332 + 2.75% × ($72,050 − line 1)) = $2,313, $2,312 or $2,296. Federal taxable income
  is $78,012 less that tax. The $75,675 and $75,725 table midpoints give $11,361 and $11,372.
  Adding $7,650 payroll yields $23,324, $23,334 and $23,318. The endpoints differ by $6, but the
  middle case proves a $16 range. Reprice intermediate allocations when federal tax changes.
- Combine $1,000 birthday wages at 1.4% with $100 medical and a 2% earned school rate. The municipal
  range is $14. Ordinary costs deduct $25 after the $75 floor, giving $19.50 → $20 school tax.
  Fully deductible premiums give $18. Together the $16 spread requires the missing answers.

### Filed returns and joint uncertainty

**Filed income controls the subtraction.** Apply the [statutory inclusion limit](../sources/p633-oh-medical-law.txt)
before using a saved payment. In the supported model, subtract wages, taxable benefits and property-tax
recovery from filed AGI to find the pension receipts available. The disability portion also cannot exceed
filed earned income less W-2 wages. On a joint return reserve that portion before assigning ordinary pensions.

For the single 40-year-old with $50,000 on all three federal lines, neither calculation leaves room for
the saved $25,000. Taxable income is $50,000 − $2,150 = $47,850. Ohio charges $332 + 2.75% × $21,800
= $931.50 → $932. With zero local rates, $3,823 federal and $3,825 payroll, the annual total is **$8,580**.
The stale subtraction had left $22,600 taxable, $0 state and $7,648 total. Higher reported earnings alone
cannot increase the deduction when AGI still equals wages. At $75,000 AGI with the same wages and earned
income of $50,000, $60,000 or $75,000, subtract $0, $10,000 or $25,000 respectively before the same
exemption. With $75,000 AGI and earnings on a joint return, the $25,000 disability payment and two
$2,150 exemptions leave $45,700, regardless of which spouse has the stale ordinary pension.

**Retirement and medical answers interact.** Re-elect with each combination. For a blind owner aged 50
with $99,000 wages, $1,000 private pension, both prior elections No and zero local rates, federal AGI
is $100,000. The $200 cost is below the $7,500 floor, so ordinary costs give no adjustment while eligible
line 1 premiums reduce Ohio AGI dollar for dollar. Ohio tax before the retirement credit is
round($332 + 2.75% × ($100,000 − premium − $1,900 − $26,050)). The [retirement tiers][retirement]
give $0 or $25. Federal taxable income is $100,000 − $19,998 mortgage interest − $2,000 property
tax − the state payment. The $75,675 and $75,725 midpoints give $11,361 and $11,372. Add $7,573.50
payroll and the property bill to each return.

| Premium | Retirement credit | Ohio | Federal taxable | Federal tax | Annual |
| ---: | ---: | ---: | ---: | ---: | ---: |
| $0 | $0 | $2,313 | $75,689 | $11,361 | $23,247.50 |
| $0 | $25 | $2,288 | $75,714 | $11,372 | $23,233.50 |
| $200 | $0 | $2,308 | $75,694 | $11,361 | $23,242.50 |
| $200 | $25 | $2,283 | $75,719 | $11,372 | $23,228.50 |

Varying one answer gives $14 or $5. Together the **$19** range keeps the return incomplete and unranked
under [#664](https://github.com/yuorme/tax-visualizer/issues/664) and [#420][local].
Another combined check uses $500 wages at age 18 and $100 disability pay. Unknown payroll treatment
moves payroll by $7.65. With all $600 of possible Box 5 pay after the birthday, municipal tax reaches
92,627,517 / 11,900,510 = $7.7835. Together they can move tax by $15.4335.

**Disability pension remainder.** At $50,000 wages, $25,000 pension and $24,999 payroll-exempt line 1h,
Ohio AGI is $50,001 if the remainder is taxable and $50,000 if exempt. Assume taxable private retirement
within tolerance. Neither $0 nor $1 earns a retirement credit. Both bases produce $932 state tax.
At $47,850 or $47,851 traditional, $50,000 earned and $50,000 municipal wages, the local sum is
(1,188,921,334 + 7,677,973,469) / 11,900,510. Federal taxable income remains $75,000 − $16,100 = $58,900.
The midpoint gives $5,800 + 22% × ($58,925 − $50,400) = $7,675.50 → $7,676. Add $3,825 payroll for
**$13,178.09**. At $28,450 wages a one-dollar remainder can cross the Ohio zero band. At $50,000 wages
a $501 remainder can earn a $25 credit. Both still need classification.

**Whole-dollar medical answers.** At $28,452 wages a $1 cost on line 1 or 2 deducts $1. On line 3
or 4 the floor absorbs it. Subtract $2,400 to reach $26,051 or $26,052. Either gives $332 tax less
the $20 exemption credit. Federal taxable income of $12,352 gives $1,238 at the $12,375 midpoint.
Adding $2,176.578 payroll and (659,886,974 + 4,368,588,517) / 11,900,510 gives **$4,149.12**.
At $28,451 the same choices straddle $26,050, so $0 versus $312 state tax requires the answer.

[retirement]: ../sources/p414-oh-retirement-law.txt

## Household checks and previously missing expectations

The table gives inputs to the two independent sums. T and E are the district bases, W is municipal pay and
H is taxable Indian Hill income. School and city are the resulting estimates in dollars, rounded here only.

| Case | T | E | W | H | School | City |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| p10 single | 56,178 | 58,328 | 58,328 | 58,328 | 116.95 | 752.64 |
| p414 ny-owner | 98,100 | 100,000 | 100,000 | 100,000 | 202.69 | 1,290.36 |
| p414 tx-renting-family | 89,300 | 95,000 | 100,000 | 95,000 | 187.87 | 1,290.35 |
| p608-in January 1 single | 37,600 | 40,000 | 40,000 | 40,000 | 79.09 | 516.14 |
| p608-in January 1 joint | 35,200 | 40,000 | 40,000 | 40,000 | 76.19 | 516.14 |
| p870 retired single | 17,600 | 0 | 0 | 16,000 | 15.24 | 0.04 |
| p870 retired joint | 25,200 | 0 | 0 | 26,000 | 24.41 | 0.07 |
| p870 working single | 118,100 | 100,000 | 100,000 | 120,000 | 216.82 | 1,290.41 |
| p870 working joint | 50,700 | 55,000 | 55,000 | 55,000 | 97.56 | 709.74 |
| Premium, deferral, pension | 95,150 | 94,050 | 99,050 | 94,050 | 194.14 | 1,278.09 |
| Medical | 36,200 | 38,600 | 41,000 | 38,600 | 76.26 | 529.09 |
| Small senior wage | 2,600 | 5,000 | 5,000 | 0 | 0.58 | 64.55 |

- p10 deducts the $1,672 Section 125 default from $60,000 and one $2,150 exemption on the traditional side.
  With unknown prior retirement carryforward, [#664](https://github.com/yuorme/tax-visualizer/issues/664)
  still prevents a signed total. The local lines are known at home and beside New York.
- p414 removes $1,000 from $101,000 for the owner. For the family remove $4,000 from $104,000 and a further
  $5,000 traditional deferral from federal wages. Allow three $1,900 exemptions. The two original zero-rate
  goldens remain locked. With no prior-election answer, both moved households now have both local lines.
  The [p414 assertion](../../../../tests/us/p414-midwest/batch5.test.ts) therefore replaces the two
  [#420][local] gaps with the single unanswered retirement carryforward
  [#664](https://github.com/yuorme/tax-visualizer/issues/664). Both remain incomplete and unranked.
  With the same explicit no-prior-election answer as the zero-rate cases, the owner pays
  $2,313 state plus $1,493.053323 local. The local sum is (2,412,153,395 + 15,281,439,059 + 79,615,050
  − 5,111,500) / 11,900,510. Taxable income drops from $74,703.076514 to $73,210.023190.
  The [federal table](p8b.md) gives $5,800 + 22% × ($73,225 − $50,400) = $10,821.50, rounded to $10,822,
  down $330. Annual tax becomes $27,718.528320 + $1,493.053323 − $330 = $28,881.58. The renter pays $1,967
  plus $1,478.221885 and keeps the standard deduction. Annual tax becomes $15,334.80 + $1,478.221885 = $16,813.02.
- Both p608-in Ohio comparisons previously stopped at the missing local returns
  [#420](https://github.com/yuorme/tax-visualizer/issues/420).
  The single worker earns $40,000 and the joint workers earn $20,000 each. Neither case has a
  filer aged 65 on December 31. One versus two $2,400 exemptions gives the school sums above. Dividing by
  11,900,510 gives $79.09 single and $76.19 joint, plus $516.14 municipal in either case. With the local
  schedules now applied, the only remaining gap is the unanswered prior retirement election
  [#664](https://github.com/yuorme/tax-visualizer/issues/664). Both totals remain incomplete and unranked.
- Later, a blank prior retirement credit came to [mean No](p664-oh.md#blank-prior-credit), so the p10, p414 and
  p608-in totals above now complete.
- p870 tests both tenures at home and beside Texas. The working single adds $20,000 pension to $100,000
  wages, subtracts $1,900 for traditional districts and exceeds the village retirement limit. Joint workers
  subtract two $2,150 exemptions. Both keep one district senior credit. Explicit zero-rate totals are unchanged.
- The [mixed and medical examples](p633-oh.md) use $100,050 − $1,000 − $5,000 plus $3,000 pension,
  and $41,000 less $2,400 medical respectively. Arcadia and Athens at 1% give $952 and $941 in the first
  case, $362 and $386 in the second. The medical deduction caps the earned base below W-2 wages.

### p791 New Jersey recovery endpoints

The [New Jersey owner](p791.md#new-jersey-recovery-and-washington-filed-credit) has $26,800 wages,
$1,600 taxable Social Security and no Ohio senior credit at 62. Ohio removes the benefits. The traditional
base is $24,400 after one exemption and the earned, municipal and village bases are $26,800. The school
numerator is 350,411,816 + 268,832,274. The municipal numerator is 4,095,266,992 + 21,336,770 − 1,369,882.
Dividing by 11,900,510 gives $52.035088 and $345.803153. The [state tax](p414-midwest.md) is zero
below $26,050. Both local charges together are less than either choice of deductible sales tax.

The $1,599 and $1,600 nontaxable answers select New Jersey cells $556 and $631 after the home election.
Multiply by [Ohio's 7.29%](../sources/p4-mw-sales-2026.txt) divided by 6.63% to get $611.348416 and
$693.814480. The [property estimate](../sources/p4-sc-acs-housing.txt) is $530,800 × 12,713,631,600 /
1,020,371,330,700 = $6,613.666467. Subtract property, $15,470 mortgage interest and each sales amount
from $28,400 AGI. The [federal table](p8b.md) taxes the $5,725 and $5,625 midpoints at 10%, giving $573
and $563. Add $2,050.20 FICA and [fuel](p414-midwest.md) on 10,579.904025 New Jersey miles × 1.609344
× 0.09 / 3.785411784 gallons per mile at $0.184 plus (276 × $0.385 + 89 × $0.0001) / 365 per gallon.
The annual totals are $10,438.40 and $10,510.87. The $72.47 spread exceeds $15, so Ohio joins the
affected columns when the split is omitted. Only that membership changes.

## Ohio launch evidence

The [Midwest worksheet](../../../../tests/us/p736/midwest_worksheet.py) previously forced both Ohio
charges and their statewide copies to blank pending [#420](https://github.com/yuorme/tax-visualizer/issues/420).
It now uses the annual schedules and the grouping method above. It reconstructs wages from the
[households](../../../../data/us/2026/publication/profiles.yaml) and [worker contributions](../sources/p4-fed-kff.txt),
ignoring exported payments. All 15 unedited households have adult filers, one exemption per person, no
medical adjustment and no traditional deferrals. Only the two retired households and the single working
senior have pensions. Neither tenure changes the local bases. Each of the 30 worksheet rows therefore gains
two amounts twice, with no change to any other charge. Refreshing the single checksum for the 870-row
[hand capture](../sources/p736-hand.csv) binds those 120 entries. The other 840 rows match byte for byte.

The [pinned comparison](p736.md#reproduce-the-comparison) includes local remittance in every household
digest. The three EITC profiles earn $15,000 − $1,672, $24,000 − $7,471 and $28,000 − $7,471.
All fall below the state zero band ceiling even before exemptions. For example, the single's $13,328
less $2,400 gives $10,928 traditional and $13,328 earned. The two averages are $24.4225 and $172.0107.
The $196.4332 payment is less than $471.6313 sales tax. Sales also wins for the other two and both
retired profiles. On the working senior returns, combine the [state liabilities](p870.md#ohio) with the
unrounded local sums. The single pays $2,863 + 17,936,771,354 / 11,900,510 = $4,370.2271 and the couple
pays $960 + 9,607,344,561 / 11,900,510 = $1,767.3053. Both exceed sales. These four returns change the
state remittance and Schedule A payment in addition to the local payment. No PE liability changes.

At this stage, seven profiles × two tenures passed. The largest signed discrepancy is about +$3.12 for the working
joint owner. Federal tax on the $40,675 table midpoint is $4,385 versus PE's $4,382 on $40,650, and
$960 − $959.877 adds $0.123 before worksheet precision. The other eight profiles in both tenures still
lack the prior election under [#664](https://github.com/yuorme/tax-visualizer/issues/664). Their combined
payment stays unknown. All 30 lose both local gaps. The ledger records no new raw mismatch or attribution.
The medical-expense and after-tax premium edits still need Ohio worksheet lines 1–4 for the single
and joint two-child households in both tenures. Those edits account for the remaining city and district
blockers. [Ohio later published](p736-oh.md) after the independent checks.
[The #664 note](p664-oh.md) later clears the election for all 16 cases and both medical edits on the examples.

## Counterexamples

A scratch copy of the two Ohio modules passed the control and the probes rejected 28 individual mutations.
They covered school classification, exemptions, the MAGI cap, pensions, credit amount, age, liability floor,
Box 5, birthday pay, half dollars, period length, overlap sign, cap, factor, both credit orders, the tax
paid limit, whole-dollar rounding on Form 37, Indian Hill's cutoff, first tier, income ceiling, deduction
cap, explicit zero, and resident weighting.
