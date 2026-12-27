# Visitor estimates for partly answered 2026 US returns

[Issue 669](https://github.com/yuorme/tax-visualizer/issues/669) ·
[Independent cases](../../../../tests/us/p669-last-blanks/golden.json) ·
[Targeted tests](../../../../tests/us/p669-last-blanks/visitor.test.ts)

These are assumptions for the 2026 comparison. The year data includes a typical plan retirement age.
The calculation tries the existing answers first. An incomplete visitor column can use the assumptions below.
A known zero, No, complete month list or state-specific classification takes precedence. The original answers
remain available to the filed calculation. For the dollar checks below, hold each disclosed assumption fixed.

## Care

- **Oregon.** [OR-WFHDC instructions, line 14](https://www.oregon.gov/obtp/Documents/2025%20OR-WFHDC%20Instructions.pdf#page=6)
  and [OAR 150-315-0121](../sources/p669-or-rule.txt) count household members separately from federal
  qualifying people. Six months meets the household test. Assume a claimed relative is related and a foster
  placement is unrelated. Count newborns for the time since birth. An unclaimed resident child
  outside the care roster needs [membership confirmation](p1258.md#oregon-custody-and-form-2441)
  unless the release direction is given.
  An explicit household answer controls for someone outside the qualifying care roster. At $21,640 of wages,
  a parent and five-year-old use row J, so $1,000 × 73% = $730. A third member makes the guideline $27,320
  and the share 79.2%, row H, so $1,000 × 63% = $630. Five months excludes the relative and seven includes
  them. Assume no duplication with a medical deduction. With $4,000 reimbursed, one eligible child and an
  unclaimed older child explicitly excluded from the household, min($1,000 + $4,000, $12,000 − $4,000) × 73% = $3,650.
  After removal of the last care row, assign remaining reimbursements to an only child on the Oregon
  worksheet. At $48,000 of wages, a five-year-old is usually four on January 1. For two people,
  $48,000 ÷ $21,640 is between 220% and 230%. Row S gives min($2,500, $12,000 − $2,500) × 33% = $825.
  Clearing the exclusion removes the $825. With no eligible recipient there is no credit.
  [Matrix and worksheets](p669-west-care.md)
- **Massachusetts.** Assume no unlisted qualifying people. A capable 17-year-old produces zero people
  × $440 even with a care exclusion. [Chapter 62 §6(x), Form 1 and Schedule DI](p669-ma-care.md)
- **Spouse needing care.** Under [IRC §21(d)(2) and Pub. 503](https://www.irs.gov/publications/p503), a
  month belongs to only one spouse. Assume the full year and even earnings, with the lower earner using
  the months if both need care. Use actual earnings where higher. For $21,640 and $0, one incapable
  spouse and $3,000 fully reimbursed, Oregon allows 12 × $250 × 55% = $1,650. March alone gives
  $137.50 rounded to $138. At $127,543 and $0 with $10,000 net paid, [South Carolina](p765.md) allows
  7% × min($10,000, $3,000, 12 × $250) = $210. With both spouses needing care the cap and monthly
  minimum double, giving $420. With one spouse and a seven-year-old, $22,000 net paid and $5,000 excluded,
  federal line 6 is capped at $1,000 but [Idaho Form 39R](p767.md) allows min($22,000, $12,000 − $5,000,
  12 × $500) = $6,000. With $7,500 excluded [Hawaii Schedule X](p766.md) instead allows
  min($22,000, $20,000 − $7,500, 12 × $400) × 15% = $720.
- **Children and spouse.** At $15,000 joint wages all earned by one worker, pay $6,000 for a five-year-old,
  $0 for an eight-year-old and $500 for the incapable spouse. Form 2441 line 6 uses the lesser of $6,500,
  $6,000 and 12 × $500. [Maryland](p669-dc-md.md) subtracts $6,000. The tentative credit of $6,000 × 50%
  is $3,000 even with zero federal tax. [CO](p669-west-care.md) refunds 70% or $2,100,
  [IA](p669-midwest-care.md) 75% or $2,250, [NE](p669-ne-ks-nm-care.md) 100% or $3,000.
  [LA](p763.md) has $6,000 eligible child expenses alone and refunds 50% of $3,000 or $1,500.
  For [Virginia Schedule ADJ code 101](p767.md), a child and spouse receiving $10,839 and $1,130
  in net care with $5,000 excluded and $28,480 wages leave min($11,969, $6,000 − $5,000, 12 × $500)
  = $1,000 to deduct.
- **New York City.** Use service age in December for a person outside the roster when no later age was given.
  Wages of $3,000 cap state expenses at $3,000 with either one or two eligible people. The state credit is
  $3,000 × 55% = $1,650. With $4,000 each for a three-year-old dependent and another recipient aged 12,
  the full-year city amount is round($1,650 × 0.5000 × 75%) = $619. Turning 13 removes the older person's
  expenses from the denominator, giving round($1,650 × 75%) = $1,238. [IT-216 and city law](p669-northeast-care.md)
- **Arkansas and Wisconsin.** Assign the $7,500 − $5,000 = $2,500 W-2 addition to the higher wage unless
  supplied. With two children, $10,000 and $45,000, [Arkansas status 4](p763.md) gives
  $39 + $1,300 − $116 − $40 − $60 = $1,123. Assigning it to the first spouse gives
  $89 + $1,207 − $116 − $40 − $60 = $1,080. With $100,000 and $7,000, [Wisconsin](p669-midwest-care.md)
  gives 3% × $7,000 = $210. An explicit first share of $0 gives 3% × $9,500 = $285.
  [WI-2441 pp. 1 and 3](https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleWI-2441-Inst.pdf)
  counts a qualifying child under 13 during any part of the year even without expenses. Assume a birthday
  after January 1 if unknown. At $110,000 of wages with $22,000 net paid for a five-year-old, a second
  child turning 13 on January 1 leaves $10,000 × 20% = $2,000. A later birthday gives $20,000 × 20% = $4,000.
  The same child increases the [federal expense ceiling](https://www.irs.gov/publications/p503) from
  $3,000 to $6,000, increasing the credit at 20% from $600 to $1,200 when nothing was excluded.
  For a head of household aged 41 with children aged 4 and 13, wages $140,000, no premiums, rent $1,350
  monthly and a July birthday, $14,000 + $6,000 excluded − $5,000 allowed = $15,000. The credit is $3,000.
  The exclusion exhausts the federal care ceiling. [Federal tax](p4-fed.md) is $16,155 + 24% ×
  ($140,000 − $24,150 − $105,700) − $4,400 = $14,191. Payroll is 7.65% × $140,000 = $10,710.
  [Form 1](../sources/p4-mw-wi-instructions.txt#L3958) gives round(5.3% × ($141,000 − $2,100) − $603.54)
  − $300 school credit − $3,000 = $3,458. Add [sales and fuel](p736-ct-wi.md) of $1,119 × 5.72/5 and
  13,715.103546 × 1.609344 × 0.09 ÷ 3.785411784 × $0.513 for **$29,908.35**, $1,000 less than on January 1.
- **Nebraska.** Keep the existing no-claim default without a reservation or named child. With evidence of
  approval, assume qualifying enrollment and guardianship for otherwise eligible children. Apply reserved
  dollars to eligible children first. [Form 7203](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/f_7203_instruction_only.pdf)
  and the [statutory tiers](p669-ne-ks-nm-care.md) give min($1, $2,000) = $1 at $75,000 with one child aged
  five. For a named child with an unknown reservation use the full $2,000. At $75,001 use $1,000. A denied
  claim or no qualifying enrollment above the poverty exception gives $0. The [browser replays](p1153.md)
  now assume the eligible child is on the certificate. $4,968 − $1,000 = $3,968 and −$5,193 − $737 =
  −$5,930. An explicit Yes keeps both totals. Clearing the reservation restores the original totals.
- **Pennsylvania.** Assume an employee payroll contribution. [Schedule SP and Philadelphia](p1154-pa-care.md)
  use $24,000 + $5,000 = $29,000. For two children the last band ends at $6,500 + 2 × $9,500 + $2,250 =
  $27,750. Forgiveness on the $737 liability and the related petition refund are both zero.

## Property, benefits and pensions

- **Pennsylvania.** [PA-1000](p1173-pa.md) lines 14 and 16 take dollars and cents. Round the estimated
  payment once before validation. $333.335 becomes $333.34 and $422.224 becomes $422.22. For a joint
  [disability claim](p1170.md), assume the older applicant. At ages 17 and 40 with zero income and
  $12,000 rent, min(20% × $12,000, $1,000) = $1,000. Naming the 17-year-old gives zero.
- **Rhode Island.** [RI-1040H lines 1f and 2](p859.md) count a partial-month resident when confirmed.
  For a dependent with zero whole months assume no stay. At $15,000 wages and $6,000 rent,
  20% × $6,000 less 6% × $15,000 = $300. With a short stay the rate falls to 5%, giving $450.
  A $15,200 line 2 with $1,000 land rent establishes a minimum owner payment of $15,200 − $200 =
  $15,000. Use this if the typical bill is too low. $15,200 − $900 exceeds the $715 credit cap.
  An entered bill, even zero, cannot be replaced to reconcile contradictory entries.
- **Kansas.** [K-40PT line 11](p1008-ks-parcel.md) limits the timely payment to the paid bill
  before advances and the general assessment. At age 66 with $25,968 wages and no other receipts,
  75% × min($2,002, $3,000) = $1,501.50 rounds to $1,502. With zero timely payment K-40H wins
  at 10% × $700 = $70.
- **Louisiana.** [Schedule E 49E and R.S. 47:59.1](p849.md) limit home adaptations by family income.
  With two $25,000 wages, $5,000 of certified work and no additional receipts, tax rounds to
  3% × ($50,000 − $25,676 − $5,000) = $580. An extra dollar ends eligibility and raises tax to $730.
- **Michigan.** Keep a reported move and assume the former monthly payment matched the current one.
  [MI-1040CR Worksheet 5 line B and MCL 206.522](p870.md) limit annual rent to the lesser amount.
  At 65 with $40,000 wages and $1,500 monthly rent, 60% × (23% × $18,000 − 3.2% × $40,000) = $1,716.
  Worksheet 5 gives $18,000 − 40% × $40,000 = $2,000, capped at $1,900. With former rent $1,200
  or zero the alternate amount is zero and $1,716 wins.
- **Nebraska premiums.** For a confirmed retired officer assume the after-tax premium is fully available
  after federal exclusions. [Schedule A, Pub. 575 and Neb. Rev. Stat. §77-2716(19)](p852.md) give
  $30,000 medical + $2,000 premium − 7.5% × $100,000 = $24,500. An entered eligible amount of zero leaves
  $22,500. At 59 on December 31, even with a January 1 birthday, Schedule I line 39 gives $0. At 60
  the same $2,000 premium qualifies. For a joint $140,000 return with $50,000 other medical expenses,
  the 60-year-old's $2,000 gives $50,000 + $2,000 − $10,500 = $41,500. Preserve this settled return
  when the younger officer has only $50 outstanding. When the younger premium is $2,000, the unresolved
  federal deduction becomes $43,500, while the state subtraction remains $2,000.
- **New Jersey.** A disabled owner with $1,900 wages and a $5,000 bill has $5,000 payable when municipal
  relief is already reflected. Use the larger of any reported taxable recovery and embedded relief as the
  minimum combined prior payment. For $1,200 embedded and no other known payment the outstanding benefit
  is $1,200 − $1,200 = $0. Keep an existing senior example first. At age 66 the prior
  ANCHOR award of $1,550 plus $500 Freeze less $1,200 embedded leaves $850. The owner was 64 in
  2024 and gets no Stay NJ payment. [PAS-1 and Worksheet H](p860.md)
- **West Virginia.** Positive SCTC-A tax indicates enrollment under [§11-6B-3](../sources/p857-wv-home.txt).
  Where no age or known disability explains it, assume the lower-wage owner with a blank answer qualifies
  (older first if tied). Under [§11-21-12(c)(9)](../sources/p857-wv-mod.txt) and [Schedule M](p857.md),
  $50,000 wages less $8,000 certified disability and $2,000 exemption leaves $40,000. For joint owners
  under 65 earning $30,000 and $0, the nonworker has no modification to use. After $4,000 exemptions the
  table gives $664. If only the worker can qualify, $18,000 taxable gives $437. With no federal income
  tax or HEPTC, $2,295 payroll + $900 bill − $300 SCTC-A + state tax gives $3,559 or $3,332 respectively.
  With both answering No, neither qualifies. Without the $300 credit the total is $3,859.
  The [existing two-order test](../../../../tests/us/p1153/answers.test.ts) keeps the nonvisitor
  case open. Only the published visitor comparison uses these estimates.
- **Wisconsin.** At age 67 with $18,000 wages, $1,000 gross benefits and $15,000 rent, assume no prior
  Schedule H repayment. [Tables A and B](p790.md) give $1,460 − $965 = $495 and $396 credit.
  With $130.51 repaid, income rounds to $18,869, leaving $1,460 − $945 = $515 and $412 credit.
- **Ohio.** A past retirement election alone establishes no unused award. Against sufficient tax apply
  $0, or $25 if entered. A current election with no prior distribution claim leaves the $50 annual senior
  credit at 65. At 50 with $60,000 wages and $20,000 pension, use the full taxable pension unless specified.
  $20,000 ÷ 33.1 is between $501 and $1,500. Round($25 × 33.1) = $828.
  On joint returns assume the older spouse made a reported prior election if no recipient was named.
  With $60,000 wages and two $15,000 pensions, repeating a distribution election at 66 gives $0 on
  line 5. Naming the 65-year-old as prior recipient allows the older spouse $50 × 19.2 = $960.
  [Schedule of Credits, Tables 1 and 2](../sources/p870-oh-lump.txt) · [Prior claims](p664-oh.md)
- **New York disability.** At 59 with $14,000 pension ineligible for IT-201 line 29 and no wages,
  assume no unreported IT-221 disability claim. With care and an unknown federal wage split, compare
  the payroll endpoints before trying each deduction dollar. If they do not resolve the question,
  retain the first return and run the full search. Entered payments remain unchanged.
  With $215 wages, $12,500 of care and $7,500 excluded, NY AGI remains $215 + $14,000 = $14,215.
  With a $10 pension the original $225 AGI stands without a material split. In the no-wage example
  the $8,000 standard deduction leaves $6,000 taxable.
  A reported $5,200 on IT-221 lines 1 and 5 is below the $15,000 income threshold, leaving $800 taxable.
  At 59, assume payments after minimum retirement age unless Form 1040 line 1h is given. Entering $5,200 there
  raises earned income from zero to $5,200 without adding it again to AGI. Assume those payments followed
  six full calendar months away from work. An explicit No still needs the payroll details under
  [#669](https://github.com/yuorme/tax-visualizer/issues/669).
  [IT-221, Pub. 596 and Pub. 15-A](p858.md)
  [IRS Publication 596, Disability Benefits](https://www.irs.gov/publications/p596) treats employer
  disability pay as earned through minimum retirement age. Use the [BLS table 4](https://www.bls.gov/opub/btn/volume-12/how-do-retirement-plans-for-private-industry-and-state-and-local-government-workers-compare.htm)
  median early retirement age of 55 for both sectors as the usual plan minimum. For $9,400, age 54 gives
  $9,400 earned, turning 55 gives six of twelve monthly payments ($4,700) and a January 1 birthday at 55
  or age 56 gives zero. Use IT-221 line 1, or the nonexempt pension when only positive line 5 is supplied.
  At 35, $9,400 on line 1 with $5,200 on line 5 leaves zero taxable income after deductions. The [EIC and
  IT-215 calculation](p858.md#disability-retirement-and-earned-income) gives −$664 − (round($664 × 30%)
  − $45) − ($199 + $63) × 8,584,629 ÷ 20,002,427 = **−$930.44**. Entering zero on 1h leaves just
  −$63 × 8,584,629 ÷ 20,002,427 = −$27.04. Florida with zero on line 5 still has the federal −$664 or $0.
- **New York City school credit.** [IT-201 line 69](https://www.tax.ny.gov/forms/html-instructions/2026/it/it201i-2026.htm)
  uses federal AGI less line 9. At age 67, $243,000 wages + $19,000 pension − $0 IRA distributions =
  $262,000, above $250,000. A $12,000 IRA share would qualify for $63. Disclose the zero share separately
  from pension type. At $231,000 wages the full pension fits and no split is needed.
  For the unclassified pension with care at 54, try payroll endpoints first as for a classified pension.
  Ordinary pension treatment leaves $3,049 + $11,011 = $14,060 NY AGI.
- **Mixed pensions.** Retain the mixed selection and disclose [ordinary private treatment](p1227-answers.md)
  of the unallocated amount only if the existing classification bounds leave a gap. At age 40 with no
  special status, $60,000 wages + $10,000 pension gives $70,000 adjusted income in
  [GA and NC](p843.md), [IN](p672-seniors.md), [MD](p856.md), [NY](p858.md), [RI](p859.md) and
  [VA and WV](p857.md). No military, disability, railroad or age exclusion applies.
  [DE](p856.md) subtracts $2,000 before age 60, giving $68,000. [SC](p843.md) subtracts $3,000 before
  age 65, giving $67,000. [CT](p859.md) at $70,000 is below the $75,000 phaseout, so subtract
  100% × $10,000 for $60,000. [PA](p858.md) excludes the $10,000 qualified distribution, leaving $60,000.

## Replay

A partially answered benefit statement can span multiple [IRS sales table cells](p790.md).
Preparing the original inputs for the chart used to reprice all states with the unanswered split, including
New York's per-dollar disability trials. Keep the original parsed answers and home defaults. On an inputs
request, compute the fixed-cell returns for that column alone. Compare both home and away inputs with
a separate explicit calculation after editing the source scenario. The visitor totals use the same
elections as before. The fixed-seed wage comparison also checks all 50 totals, withheld DC, chart notes
and unchanged saved answers.

## Round 2 · Form 2441 and the Nevada bill

The [additional cases](../../../../tests/us/p669-last-blanks/roster-home.json) cover 2026 visitor returns.
[Form 2441 line 2(d)](https://www.irs.gov/instructions/i2441) and
[Publication 503, Dollar Limit](https://www.irs.gov/publications/p503) count a second qualifying child even
when only the first incurs expenses. Use one list for the federal and state worksheets. The third child
also counts, with the same ceiling. For a child turning 13, a January 1 birthday leaves no qualifying
period. Five months at home or providing over half of one's own support also excludes the child in the test.

The renters pay $1,350 monthly, with zero premiums, spending and miles. Both children, ages four and nine,
live at home all year. Only the four-year-old has costs, $6,000 net. Each case compares the omitted child
with an explicit $0 row. Payroll on $140,000 is $10,710. See the
[federal schedule](../../../../data/us/2026/federal.yaml) for the 2026 brackets and credit rates.

- **Wisconsin.** Joint wages $130,000 and $10,000. Assign the $500 excess of $5,500 over $5,000 to the
  higher earner. The federal basis is $6,000 − $5,500 = $500. Federal tax is $11,600 + 22% ×
  ($140,000 − $32,200 − $100,800) − $4,400 − 35% × $500 = $8,565.
  [Form 1](https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf) gives
  round(($140,500 − $3,746 − $2,800) × 5.3% − $804.69) = $6,295.
  [WI-2441](https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleWI-2441f.pdf) uses $6,500 × 35%.
  Subtract that $2,275 and $300 each for school and married couple credits to get $3,420.
  Total $8,565 + $3,420 + $10,710 = $22,695.
- **Nebraska.** Head of household, $140,000 wages. The [Form 7203](p693-ne-nm-care.md) certificate
  covers the enrolled child. Federal tax is $16,155 + 24% × ($140,000 − $24,150 − $105,700)
  − $4,400 − 20% × $6,000 = $12,991. The [state schedule](p414-midwest.md) gives
  round($2,198.88 + 4.55% × ($140,000 − $12,950 − $59,160)) = $5,288.
  Subtract 3 × $176, [25% of $1,200](https://nebraskalegislature.gov/laws/statutes.php?statute=77-2715.07)
  and the $1,000 reservation. Total $12,991 + $3,460 + $10,710 = $27,161.
- **Oregon and Florida.** Same wages and filing status. Oregon counts a claimed 62-year-old relative
  at home all year. Federal tax falls to $12,991 − $500 = $12,491. Florida adds $9,400 of disability
  pension at age 54, included once in AGI and exempt from payroll under the assumed answer.
  Total $12,991 + 24% × $9,400 + $10,710 = $25,957. In each case the extra federal credit is
  20% × ($6,000 − $3,000) = $600.
- **Existing returns on 5a1ee719.** Without a pension the Florida family originally paid $24,301
  with one row and $23,701 with two. [Issue #1258](p1258.md) gives $23,701 in both cases.
  Similarly, the NYC school credit disclosure leaves the $2,500 exclusion unchanged. That leaves
  $500 for one child and $3,500 for three, even with a single payment.

For both **Nevada** comparisons, ages 56 and 68, the first spouse reports disability pay outside NY line 29
with IT-221 line 5 zero. Resolve federal line 1h at $0 before selecting a parcel. The standard joint deduction
plus both senior amounts is $32,200 + $1,650 + $6,000 = $39,850. Use the
[Nevada ACS owner rate and spending defaults](../../../../data/us/2026/west/NV.yaml) and the home state's
median value. Neither household needs a senior parcel once the income answer is known.

- At home, $50,000 wages plus $9,400 pension leaves $19,550 taxable. At the $19,575 table midpoint
  federal tax rounds to $1,958. Add $3,825 payroll and $459,400 × 2,142,957,400 ÷ 412,043,853,100
  = $2,389.25 property tax. The total is $8,172.25 with either answer.
- From [Kentucky](../../../../data/us/2026/south-central/KY.yaml), $73,205 + $19,970 wages plus $22,143
  pension leaves $75,468 taxable. The $75,475 midpoint gives $2,480 + 12% × ($75,475 − $24,800)
  − $2,200 for one child = $6,361. Add $93,175 × 7.65% payroll, $24,122 × 8.24% sales,
  9,708 × 1.609344 × 0.09 ÷ 3.785411784 × ($0.184 + $0.23805) fuel and the same owner rate on
  $242,000. The Nevada bill is $1,258.59 and the total rounds to $16,891.91. Kentucky's entered $802
  applies only at home.

### Kansas exception

A [Kansas senior parcel](../../../../data/us/2026/publication/senior-residences.json) can depend on the
pension type being blank. Joint Wisconsin owners aged 58 and 72 have $61,879 and $79,478 wages, $1,193
and $0 premiums, $25,684 disability pension for the first worker, 10,946 miles and $11,872 spending.
With line 1h at $0, a blank Kansas pension type selects $25,000 × 120 mills = $3,000. Entering the
displayed ordinary pension uses the [Wisconsin median](../../../../data/us/2026/midwest/WI.yaml)
× the [Kansas rate](../../../../data/us/2026/midwest/KS.yaml), or
$316,500 × 3,018,555,000 ÷ 244,960,807,700 = $3,900.10. The standard deduction leaves the full
$900.10 difference. Both explicit-line totals exist on main. Keep the disability gap when the missing
pension type selects the example. With an explicit pension type, the assumed $0 matches an entered $0.

Only withhold the new amount if the two bills give different totals. With ages 54 and 68, $32,388 and
$0 wages and $26,854 disability pay for the worker, both paths use the $25,000 × 120 mills = $3,000
parcel. The full pension is earned on line 1h and exempt from payroll under the disclosed assumptions.
