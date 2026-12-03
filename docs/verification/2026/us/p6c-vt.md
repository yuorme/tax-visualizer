# Vermont state credits for 2026

Issue [#488](https://github.com/yuorme/tax-visualizer/issues/488) restores five full-year resident credit rules
from [71db29c](https://github.com/yuorme/tax-visualizer/pull/486#issuecomment-7367264932).
The fixture selects the parameters used by these rules from
[collector c8098837](https://github.com/yuorme/tax-visualizer/blob/c8098837297b9a674caca6c35014fecad4e5742e/data/us/2026/northeast/VT.yaml).
The tests validate the selection and its publisher records alongside P5's federal data. The five disabled collector
entries cover dependent care, elderly/disabled taxpayers, veterans, education savings and farm income averaging.

Vermont's October 2026 symposium previews the 2026 return, explains HI-144 and gives the 2027 owner income limit.
The department's published income booklet and renter instructions available at verification still cover 2025 income.
I used those forms for line order and rounding, the statutes in force for 2026 for eligibility and amounts, and the
June 2026 HUD figures for claims filed in 2027. The collector flags its county estimates and carried form evidence.
[2026 symposium][symposium] · [Income booklet][booklet] · [RCC-146 instructions][rcc]

## Renter credit

RCC-146 starts with federal AGI. The additions in §6061(18) are zero for the project's ordinary wage household.
No HI-144 payroll subtraction enters RCC-146. Count exemptions for the filer, joint spouse and claimed dependents.
Ordinary renters occupy one home with no business use. Unspecified subsidy status assumes ordinary unsubsidized rent.
A person in the home who is neither a dependent nor a joint spouse halves the award. An explicitly subsidized
renter needs actual tenant-paid rent. An ACS gross-rent proxy cannot determine that payment.
[Definitions][definitions] · [Computation, §6066(b)][housing] · [Act 169, §§8–9][act]

I independently used HUD's income and rent tables and the Census population rows to calculate the golden amounts
with rational arithmetic. For each of the 12 HUD areas, select the extremely low-income limit for the household size,
and multiply the very low-income limit by 1.3. Use Burlington for Chittenden. Franklin and Grand Isle each take
the arithmetic mean of the 12 areas for the selected rent and both limits. Above four exemptions use the published
four-bedroom rent convention. Use the eighth income column for households of eight or more. Weight the resulting
14 county awards by their 2025 residents and divide by 644,663. Retain precision until display.
[HUD limits, p. 230][hud-limits] · [HUD rents, pp. 49–50][hud-rents] · [Census weights][census] · [Bedrooms][columns]

- **Chittenden.** Three exemptions give $2,745 monthly rent, a $33,700 full-credit limit and a $72,995 ceiling.
  The uncapped annual base is `2,745 × 12 × 0.125 = 4,117.50`. At $33,700 the annual award is $3,250. At $53,348,
  multiply $4,117.50 by `19,647 / 39,295` before capping, giving $2,058.697607838147. The county test gives
  Chittenden its own population as the denominator. The ordinary public scenario uses the statewide weighting.
- **Six exemptions in Chittenden.** The four-bedroom monthly rent is $2,833. The six-person limits are $44,360
  and $72,350 × 1.3 = $94,055. At $60,925 income, the fraction is (94,055 − 60,925) / (94,055 − 44,360) = 2/3.
  The full-year partial credit is $2,833 × 12 × 12.5% × 2/3 = **$2,833**.
- **Ten exemptions in Essex.** The four-bedroom monthly rent is $1,640. The eighth income column gives $55,720
  and $69,150 × 1.3 = $89,895. At $69,390 income, the fraction is (89,895 − 69,390) / (89,895 − 55,720) = 3/5.
  The full-year partial credit is $1,640 × 12 × 12.5% × 3/5 = **$1,476**.
- **Full and partial awards.** At $10,000 income, the one-person weighted numerator is 1,206,254,345, giving
  $1,871.139409272752. Two exemptions give 1,509,466,418 / 644,663. The full four-bedroom numerator is
  1,938,264,421.5, which also applies to the eight-person household at $20,000. For income between the limits,
  multiply the uncapped annual base by `(upper − income) / (upper − lower)` separately in each county.
  The one-person awards at $30,000, $40,000 and $50,000 are $1,452.16, $777.48 and $162.60 to cents.
  At $60,000 the two-person award is $117.44. The size-three through size-eight cases at the same income
  distinguish advancing income limits from the four-bedroom rent ceiling.
- **Occupancy and subsidy.** Five rental months or zero rent paid gives zero. Six months gives half the annual
  unsubsidized award, including $1,625 in the full-credit Chittenden example. A resident nondependent halves the
  one-person award. Zero months in the home for that person leaves the full amount. At full income eligibility,
  subsidized rent of $6,000 for six months gives $750. Rent of $30,000 reaches $3,250. At $56,745, only Chittenden
  qualifies the one-person household for the rent-paid route, so $750 × 169,115 / 644,663 gives $196.74814593050942.
  At $56,746 and $59,090 every county gives zero. FMR relief at or above the top ceiling is also zero.
  [Department's occupancy and shared-home examples][renter]

## Owner relief

For 2027 claims, HI-144 line d includes each worker's W-2 box 1 wages, combined in column 1 for a joint return.
Line p subtracts employee Social Security and Medicare tax attributable to those included wages. Deferred pay
excluded from box 1 cannot generate an extra subtraction. Line z goes to HS-122. The symposium gives a $109,100
inclusive limit. For a potentially eligible gross bill, the aggregate tax alone cannot determine the education
and municipal amounts, town adjustment and equalized housesite value. The calculator reports that coverage gap.
[HI-144, lines d and p][hi] · [2026 symposium][symposium] · [Town calculation, §6066(a)][housing]

- $109,101 × 7.65% = $8,346.2265. Whole-dollar line p is $8,346, giving $100,755 and the town-facts gap.
  At $118,138 of wages, line p is $9,038 and line z is $109,100. One dollar more gives $109,101 and zero relief.
  Splitting those wages across the spouses yields the same cutoff.
- $128,139 gross less $10,000 deferred gives $118,139 of included wages and the over-limit zero. A $5,000
  Section 125 reduction from $123,138 leaves $118,138 and the town-facts gap. A net bill, zero bill or renter
  tenure gives zero additional owner credit. A missing bill matters only when the household can qualify.

## Child and earned income credits

Section 5830f pays $1,000 per claimed qualifying child through age six. Joint spouses use combined federal AGI.
Count each $1,000 or fraction above $125,000 and subtract $20 per child, stopping at zero. Thus $125,001 and
$126,000 give $980 for one child, $126,001 gives $960, and two qualifying children at $125,001 give $1,960.
$174,000 gives $20 and $174,001 gives zero. State AGI and incoming liability do not change these refunds.
[Child credit statute][child] · [Department identification guidance][identification]

Seven months meets ordinary residence and six does not. An October newborn living at home since birth satisfies
the lifetime test. For a child placed in foster care during the year, the qualifying-child attestation supplies
the missing placement-period facts. The contract has no adoption date. For older children recorded simply as
children, assume ordinary residence without a recent adoption. An otherwise qualifying ITIN child claimed on the
federal other-dependent line gets $1,000. A filer lacking an SSN can likewise claim an otherwise eligible SSN
child. An unrelated dependent, a seven-year-old and an unclaimed child each contribute zero.
[IRS Pub. 501, residency test][residence] · [IRS foster-placement example][placement]

Section 5828b pays 38% with a qualifying child and 100% without one. It permits the federal table to be recomputed
for an otherwise qualifying family with a missing eligible SSN. The tests assume timely ITINs. The 2026 one-child
plateau at $20,000 wages gives `round(4,427 × 0.38) = 1,682` for the adult-and-child and child-only exceptions.
A childless 18-year-old fails the federal age test. A childless $664 federal award passes through. Synthetic federal
awards of $1,000 and $75 with a child give $380 and $29, respectively. The latter is an exact $28.50 tie.
[Vermont EITC statute][eitc] · [2026 federal EITC, §4.06][irs-inflation]

## Charitable credit and liability

Section 5822(d)(3) uses allowable current-year contributions irrespective of the federal deduction election.
Section 5824 incorporates federal law as of December 31, 2025. For ordinary cash gifts to public charities,
IRC §170(b)(1)(G) limits the contribution to 60% of AGI, then §170(b)(1)(I) applies the 2026 0.5% floor. Use the
federal cash worksheet before IN-111's 5% rate, $20,000 gift limit and $1,000 nonrefundable cap.
[Vermont credit][charity] · [Vermont conformity][conformity] · [IRC §170][irc] · [IRS Pub. 505, worksheet 2-5][pub505]

- At $20,000 federal AGI, $20,000 or $25,000 donated gives `(12,000 − 100) × 5% = 595` under either election.
  $1,000 donated gives $45. Liability of $10 limits the applied amount to $10. On a joint return with all wages
  earned by the second spouse, $175 of joint liability absorbs $175 of the $595 entitlement.
- Zero gifts or $99 gives zero. Gifts of $109 and $110 leave $9 and $10 after the floor. The resulting $0.45
  and $0.50 round to $0 and $1. At $50,000 AGI and $30,000 donated, $29,750 clears the federal limits, so the
  Vermont gift limit gives a single $1,000 credit on either a single or joint return.
- The joint ordering case uses $100 of tax, $20,000 wages, $10,000 donated, one six-year-old, and a synthetic
  federal EITC of $1,000. Charity absorbs $100 of tax. EITC refunds $380 and the child credit refunds $1,000.
  A net owner bill produces zero additional relief. The resulting net income tax is −$1,380.

## Mutation checks

Independent cases rejected each requested mutation. Capping FMR before income scaling failed the Chittenden
partial-credit case. Omitting FICA turned the $109,101 wage case into a false zero. Excluding a newborn lost
the October credit, and ignoring the federal other-dependent line lost the ITIN child's credit. Skipping §170
gave $1,000 in the $20,000 AGI example. Two additional trials dropped the gift floor and truncated the exact
half-dollar credit. Both failed. Each trial ran the Vermont file against one temporary change, then restored it.

Two additional mutations targeted the large-household cases. Falling back to three-bedroom rent for six exemptions
gave $2,745 in Chittenden. Removing the eight-person income-column limit made the ten-exemption Essex claim report
a missing parameter. Each new golden failed under its respective mutation and passed with the original rules.

The Vermont file passes 78 golden cases (17 child, 6 EITC, 12 charitable, 10 owner and 33 renter) and three
additional tests for joint ordering, income and bill coverage, and source propagation. A direct comparison to
the collector git object matched every selected parameter, including all 14 county rows.

## Additional dependent and co-resident cases

The 2026 Vermont suite now includes 82 goldens and three additional tests. Collector commit `d6f9e0bb` has the
same Vermont data file as `c8098837`. Each of the four new goldens failed under the indicated temporary mutation.

- **Subsidized renter.** At $10,000 income the renter qualifies in all 14 counties. Six months satisfies the
  rental minimum. The $6,000 tenant-paid rent already covers those six months, giving $6,000 × 12.5% = $750.
  The unclaimed 21-year-old living in the home halves the award to **$375**. Omitting that reduction on the
  subsidized branch paid $750. [32 V.S.A. §6066(b)][housing] · [RCC-146 instructions][rcc]
- **Renter with a claimed 17-year-old.** The single filer and the dependent claimed through the federal
  other-dependent credit count as two exemptions. At $10,000 income and $12,000 annual rent, the unsubsidized
  renter receives the full two-bedroom award in every county. Weighting those awards gives
  1,509,466,418 / 644,663 = **$2,341.48** to the cent. Ignoring the other-dependent claim treated the teen as
  an unclaimed co-resident and halved the one-exemption result to $935.57.
  [RCC-146 instructions][rcc] · [HUD rents][hud-rents] · [Census weights][census]
- **EITC with a claimed adult dependent.** The 20-year-old is claimed as an other dependent and does not qualify
  as an EITC child. The childless percentage gives $664 × 100% = **$664**. Counting every dependent as an EITC
  child applied 38% and rounded $252.32 to $252. [32 V.S.A. §5828b][eitc]
- **Short foster placement.** The four-year-old lived in the home for three months and was claimed through the
  other-dependent credit. Three months falls short of ordinary residence. Without the placement-period residence
  attestation, the child contributes **$0**. Dropping the attestation condition paid $1,000.
  [32 V.S.A. §5830f][child] · [IRS residency test][residence] · [IRS foster-placement example][placement]

[symposium]: https://tax.vermont.gov/sites/tax/files/documents/2026%20Fall%20Symposium%20-%20All%20Slides%20w%20alt%20text.pdf
[booklet]: https://tax.vermont.gov/sites/tax/files/documents/IN-111-Instr-2025.pdf
[rcc]: https://tax.vermont.gov/instructions/form-RCC-146
[definitions]: https://legislature.vermont.gov/statutes/section/32/154/06061
[housing]: https://legislature.vermont.gov/statutes/section/32/154/06066
[act]: https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT169/ACT169%20As%20Enacted.pdf
[hud-limits]: https://www.huduser.gov/portal/datasets/il/il26/Section8-IncomeLimits-FY26.pdf#page=230
[hud-rents]: https://www.huduser.gov/portal/datasets/fmr/fmr2026/FY2026_FMR_Schedule.pdf#page=49
[census]: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/co-est2025-alldata.csv
[columns]: https://tax.vermont.gov/individuals/renter-credit/calculator-and-credit-amounts
[renter]: https://tax.vermont.gov/renter-credit
[hi]: https://tax.vermont.gov/instructions/form-HI-144
[child]: https://legislature.vermont.gov/statutes/section/32/151/05830f
[identification]: https://tax.vermont.gov/individuals/personal-income-tax/tax-credits/no-ssn-itin
[residence]: https://www.irs.gov/publications/p501
[placement]: https://www.irs.gov/irm/part4/irm_04-019-014r
[eitc]: https://legislature.vermont.gov/statutes/section/32/151/05828b
[irs-inflation]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[charity]: https://legislature.vermont.gov/statutes/section/32/151/05822
[conformity]: https://legislature.vermont.gov/statutes/section/32/151/05824
[irc]: https://uscode.house.gov/us/usc/t26/s170/
[pub505]: https://www.irs.gov/pub/irs-pdf/p505.pdf
