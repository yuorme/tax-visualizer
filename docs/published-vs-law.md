# When published tax guidance differs from the law

On December 20, 2026, the project adopted a policy for conflicts between statutes and official worksheets,
instructions, calculators or examples. The engine follows the statute. We document the difference here because
incorrect worksheets should be corrected. Copying the error into the calculator would make it harder to spot.

## Arkansas and Indiana, 2026 — income of a supported relative

For [#1232](verification/2026/us/p1232.md#state-income-and-support-tests), the
[Arkansas instructions, p. 9](verification/2026/sources/p4-sc-ar-return.txt#L363)
give a $5,200 limit for 2025 and exempt children and stepchildren under 19 or
students under 24. [Ark. Code §26-51-501(a)(3)(A)–(B)](verification/2026/sources/p1232-ar-501.txt#L60)
requires gross income below $3,000 for each dependent, separately from the
[federal definition](verification/2026/sources/p1232-irc-152.txt#L44).
[Subsection (e)](https://law.justia.com/codes/arkansas/title-26/subtitle-5/chapter-51/subchapter-5/section-26-51-501/)
indexes the credit amounts only. At $3,000 of income for a 17-year-old stepchild,
the $26,000 couple owes $34 in Arkansas under the statute and $5 under the form.
At $28,000 with a younger child too, the same difference in eligibility changes
the table choice. The statute gives $289 and the form gives zero, also true for a
17-year-old sibling earning $3,000.

The [Indiana IT-40 booklet, p. 25](verification/2026/sources/p672-in-exemptions.txt#L37)
prints $4,400 for a qualifying relative. [IC 6-3-1-3.5(a)(4)(A)](verification/2026/sources/p672-in-code.txt#L64)
incorporates the January 2017 version of IRC §151(c).
[DOR Bulletin 117, p. 3](verification/2026/sources/p1232-in-ib117.txt#L19)
explains that the gross income limit is indexed, giving $4,700 already for 2023.
The [§152(d)(1)(B) cross-reference](verification/2026/sources/p669-irc-152-support.txt#L225)
uses the [2026 exemption amount of $5,300](verification/2026/sources/p4-fed-irs-inflation.txt#L653).
Retain that limit. At $5,000 of sibling income the printed step would deny the $1,000
basic exemption, adding $29.50 before rounding at 2.95% plus any county effect.

## Oklahoma, 2026 — Form 538-S health salary reductions

**User-ruled ambiguity, December 21, 2026.** The [decision on #913](https://github.com/yuorme/tax-visualizer/issues/913#issuecomment-7930492290)
excludes the employee’s §125 health salary reduction from Part 3 line 1, consistent with
the [New Mexico PIT-RC decision](https://github.com/yuorme/tax-visualizer/issues/914).
Do not add the reduction back on another line. After-tax premiums leave wages unchanged.
This decision applies only to 538-S.

[68 O.S. §5012](verification/2026/sources/p736-ok-relief.txt) counts taxable and nontaxable
income received. [Form 538-S, pp. 1–3](verification/2026/sources/p4-sc-ok-sales-relief.txt)
includes nontaxable W-2 income and gives a dependent care account as an example. It does
not specify how to treat the health election.
[OTC letters 01-138 and 02-156](verification/2026/sources/p736-ok-receipts.txt)
address §2353 income tax treatment without resolving the separate §5012 test.
[IRS Publication 4268, chapter 8](verification/2026/sources/p777-irs-cafeteria.txt) explains
that the employee never actually or constructively receives the reduction. The project
applies that distinction to the sales tax claim. No OTC determination is implied.

For the [one-child head](verification/2026/us/p736-ok.md), $55,000 − $7,471 = $47,529.
With zero EIC payments and no other income, the $50,000 limit allows two $40 exemptions.
Including the reduction would deny $80 in both tenures.

## Pennsylvania, 2026 — dependent care benefits

The Department of Revenue's [Gross Compensation guide](verification/2026/sources/p4-ne-pa-base.txt) still says
employee payments for dependent care "are not excludable" from taxable pay.
[Act 34 of 2023](verification/2026/sources/p1154-pa-act34.txt)
excludes amounts excludable under 26 U.S.C. §129 from every state income class. The department's own page on the
act covers pre-tax contributions to a dependent care account. The engine follows the act.

Following the guide would add $153.50 of state tax on $5,000 at 3.07%, plus local earned income tax.
See the [worked calculation](verification/2026/us/p1154-pa-care.md).

## New York City, 2026 — child and dependent care credit

At $30,000 of federal adjusted gross income (AGI), the statutory city credit reaches zero. The
[2026 instructions for Form IT-216][instructions] still give the household below a $23 credit.
The difference can also go the other way. At $29,801, the same table gives the family $23 less than the law allows.

**The law.** [NYC Administrative Code §11-1706(b)(3) and (e)(1)][code] bases the city credit on the portion of
the New York State credit attributable to qualifying dependents under four at year-end. The city pays 75% of
that amount through $25,000 of household federal AGI. Under §11-1706(e)(1)(B), the percentage then falls with
each dollar of income until it reaches zero at $30,000. The engine applies this formula throughout that range
and rounds the city credit to the nearest dollar.

> City credit = eligible state credit × 75% × ($30,000 − household federal AGI) ÷ $5,000

**The published calculation.** The [IT-216-I table for line 20][instructions] assigns a single percentage to
each $200 income band. Full-year residents take the refundable city credit on line 21. Moving from $25,200
to $25,201 drops the published rate from 73.5% to 70.5%. The final band pays 1.5% through $30,000.

**Household examples.** The [test household][test] has one wage earner, one three-year-old dependent and
$3,000 in qualifying care expenses. Assume full-year city residence and equal state and federal AGI.
The last column includes both state and city credits.

| Federal AGI | Statutory city credit (engine) | Worksheet city credit (line 21) | Annual tax change using the statute |
| ---: | ---: | ---: | ---: |
| $25,001 | $1,181 | $1,158 | −$23 |
| $25,200 | $1,133 | $1,157 | +$24 |
| $25,201 | $1,132 | $1,110 | −$21 |
| $29,801 | $46 | $23 | −$23 |
| $29,997 | $1 | $23 | +$22 |
| $29,998–$30,000 | $0 | $23 | +$23 |

The last column is annual household tax under the statute minus tax under the worksheet. A negative amount
means less tax or a larger refund.

At $25,201, applying the published city rate alone to the [engine’s $1,573 state credit][calculations]
would give $1,109. But [Form IT-216, line 9][form] rounds 0.0255025 to 0.0255. The worksheet’s state credit
is therefore $3,000 × 0.5245 = $1,573.50, rounded to $1,574. Line 21 gives $1,574 × 70.5% = $1,109.67,
rounded to **$1,110**. The engine gives $22 more in city credit and $1 less in state credit, so the
household pays **$21 less**.

**Status as of December 20, 2026.** All eight statutory results match the [golden cases][goldens] in
`nyc` and `nycPhaseout`. No agency report is recorded in [#669][issue].

## United States (Federal), 2026 — senior single filing threshold

[IRS Publication 4012 (Rev. 10-2026)][us-p4012], Tab A, Chart A ("Who Must File", p. A-2) prints a `$19,800`
filing threshold for single filers aged 65 or older — `$1,650` higher than the statutory sum.

**The law.** Under [Rev. Proc. 2025-32, §4.14][us-rp2532], the 2026 standard deduction for an unmarried
individual is `$16,100` and the additional standard deduction under IRC §63(f) for an unmarried individual aged
65 or older is `$2,050`, giving a filing threshold of **$18,150**.

**The published guidance.** For a nondependent single senior with wages only, [Chart A][us-p4012] adds
$3,700 to $16,100, overshooting the [IRC §6012][filing] ([original][filing-orig]) threshold by $1,650.
The [draft IRS filing instructions][chart] give $18,150.

**Household impact.** Such a filer with wages from `$18,150` through `$19,799` would appear exempt
from filing under Chart A. In states such as Maryland (Md. Code, Tax–General §§10-805 and 10-809) that eliminate
state and local income tax below the federal filing threshold, using `$19,800` would also zero state and local
tax for those filers.

**Engine and status.** The engine follows [Rev. Proc. 2025-32][us-rp2532] (`$18,150`), documented in
[p612-md-va-gaps.md][md-p612] ([#612][i612], [PR #636][pr636]).

## United States (Federal), 2026 — SALT deduction cap on Form 1040-ES

The Reminders section of [2026 Form 1040-ES][us-1040es] prints the unindexed 2025 state and local tax (SALT)
deduction cap (`$40,000`) and phase-down threshold (`$500,000`), and the IRS stated it will not revise the form.

**The law and IRS correction.** Under [IRC §164(b)(6)–(7)][salt-law] and the [IRS correction notice][us-saltcorr],
the 2026 SALT cap is **$40,400** (`$20,200` married filing separately) and phases down above **$505,000** modified AGI
($252,500 separate) to a $10,000 floor ($5,000 separate). The [IRS corrected the guidance][correction]
without revising the printed form.

**Household impact.** For a single filer itemizing at least $40,400 of SALT, applying the old limits would
reduce deductions by $400 at MAGI up to $500,000 or $1,900 at $505,000 ($38,500 versus $40,400 after the
30% phase-down).

**Engine and status.** The engine follows the statute and IRS correction (`$40,400` cap and `$505,000`
threshold), documented in [p4-fed.md][us-p4fed] ([#414][i414], [#422][i422], [PR #457][pr457], [PR #538][pr538]).

## Maryland, 2025–2026 — poverty level credit at the exact threshold

Maryland's poverty level credit statute includes taxpayers whose income *equals* the federal poverty guideline,
but the Form 502 worksheet excludes them at equality.

**The law.** [Md. Code, Tax–General §10-709(a)(3)(i)–(ii)][md-law] defines an eligible low-income taxpayer as one
whose modified federal AGI "does not exceed" and whose earned income "does not exceed" the applicable poverty
income level (`<=`).

**The published guidance.** The [2025 Resident Instruction Booklet][md-book], Instruction 18, State Poverty Level
Credit Worksheet (18B), line 4, directs: "If Line 4 is greater than or equal to Line 3, STOP HERE. You do not
qualify for this credit. If Line 3 is greater than Line 4, continue to Line 5" (strict `<`). Local Worksheet 19C
repeats "If the amount on Line 3 is greater than the amount on Line 4."

**Household impact.** This 2026 projection uses the 2025 instructions ([#741][i741]).
An Allegany County head of household with two adult dependents earns $27,320 in wages, exactly the
three-person guideline. Statutory eligibility clears $464 of state and $348 of county tax (**−$812**).
Separately, with one exemption, $15,960 of earnings and $1,000 of schedule tax, the isolated state credit
is $798 under the statute and $0 under the worksheet.

**Engine and status.** The engine follows the statute (`<=` on both income tests), documented in
[p612-md-va-gaps.md][md-p612] and [p671.md][md-p671] ([#612][i612], [#645][i645], [#671][i671], [PR #636][pr636],
[PR #670][pr670], [PR #740][pr740]).

## Minnesota, 2026 — alternative minimum tax regular-tax offset

The December 2026 Schedule M1MT subtracts regular tax *before* nonrefundable credits from tentative AMT, whereas the
statute defines regular tax *after* nonrefundable credits.

**The law.** [Minn. Stat. §290.091, subd. 2(d)][mn-amt-law] ([original][mn-amt-law-orig]) defines
regular tax for AMT purposes after subtracting nonrefundable credits (including the Schedule M1MA marriage
credit).

**The published guidance.** The [December 2026 Schedule M1MT][mn-m1mt] ([original][mn-m1mt-orig]) retains
the draft's line 28 entry, "Tax from the table (from line 10 of Form M1)" — regular tax before
nonrefundable credits — and line 29 charges `max(0, line 27 − line 28)`.

**Household impact.** For a joint couple earning `$175,000` and `$125,000` with eight dependents (`$228,668`
taxable, `$15,213` regular tax, `$16,202` tentative AMT, `$527` M1MA marriage credit), M1MT gives `$989`
AMT and `$15,675` net state tax (`$15,213 + $989 − $527`). Under §290.091 subd. 2(d), regular tax after the
marriage credit is `$14,686`, yielding `$1,516` AMT and `$16,202` net tax — **+$527** annual tax under the
statute.

**Engine and status.** The [engine][mn-engine] uses pre-credit tax on line 28 ([#1061][i1061]).
The [implementation notes][us-p6b] still cite the draft ([PR #519][pr519]).

## Minnesota, 2026 — child and dependent care credit for newborns

**The law.** In both this example and the qualifying-person example below, a parent operates a licensed
family day care home and the newborn is enrolled there. [Minn. Stat. §290.067, subd. 2c(b)][mn-care-law]
incorporates paragraph (a). For a child under one at year-end, the parent may elect deemed expenses equal
to the lesser of taxpayer earnings and the $3,000 one-person limit. IRC §21(d)'s earned income limit
does not apply to that amount.

**The published guidance.** The [December 2026 Schedule M1CD][mn-m1cd] ([original][mn-m1cd-orig], pp. 4–5)
requires actual expenses for nonoperators. It retains the draft's trigger for the birth-year worksheet.
Newborn expenses or either parent's earnings must be below $3,000.

**Household impact.** Joint filers earn $49,000 and $4,000 and pay $3,000 for the newborn and $2,500
for an older child. The ordinary lines cap expenses at the lower earner's $4,000 for an $800 credit.
Electing the deemed amount leaves only the older child's expenses subject to that limit. The credit
is ($3,000 + $2,500) × 20% = $1,100 (**−$300** annual tax under the statute).

**Engine and status.** The [engine][mn-operator] allows the operator election. The [implementation notes][mn-p692]
still cite the draft ([#692][i692], [PR #709][pr709]).

## Montana, 2025–2026 — elderly homeowner/renter credit cap ordering

Montana's 2025 Form 2 Schedule 2EC applies the `$1,150` maximum credit *before* multiplying by the income-band
percentage, reversing the order in the statute and cutting the credit for middle-income seniors.

**The law.** [MCA §15-30-2340(5)][mt-law] multiplies the credit calculated after the income reduction by the
gross-household-income percentage (`40%` for `$35,000–$37,500`, stepping down to `10%` for `$42,501–$44,999`).
[Subsection (6)][mt-law] then states: "The credit granted may not exceed $1,150." The Montana Legislature's
[February 2026 Revenue Interim Committee explanation][mt-ric] (pp. 1, 3–4) applies the percentage in Step 4 and
the `$1,150` cap in Step 5.

**The published form.** [2025 Montana Form 2 Schedule 2EC][mt-2ec] applies the cap first on line 28 ("Enter the
lesser of line 27 or $1,150") and then multiplies that capped figure by the line 29 percentage on line 30.

**Household impact.** In the Legislature's [February 2026 example][mt-ric] (p. 4) — age 70, `$36,000` gross
household income, `$2,500` property tax billed, `$1,170` reduction, `$1,330` pre-multiplier credit — the statute
gives `$1,330 × 40% = $532`, while 2025 Schedule 2EC gives `$1,150 × 40% = $460`, a **−$72** annual tax change
using the statute.

**Engine and status.** The 2026 engine follows the statute (retaining the archived 2025 form ordering under its
original program ID). Documented in [p801.md][mt-p801] ([#801][i801], [PR #802][pr802]).

## New Mexico, 2025–2026 — tax rate schedule base above $100,000

Above `$100,000` of taxable income, New Mexico's printed tax rate schedule starts `$2` below the statutory
cumulative bracket tax so it matches the final `$100` midpoint row of the tax table.

**The law.** Applying the marginal brackets enacted in [HB 252 (NMSA §7-2-7)][nm-law] at exactly `$100,000` of
taxable income yields **$4,358.00** for single filers and **$4,089.00** for joint and head-of-household filers.

**The published table.** The model carries [2025 PIT-TRT, page T-7][nm-trt] into 2026 ([#1064][i1064]).
The table sets the over-`$100,000` base tax
at **$4,356** (single) and **$4,087** (joint and head of household) plus `4.9%` of excess over `$100,000` — each
`$2` below statutory tax, matching the `$99,900–$100,000` midpoint row (`$99,950`).
The 4.9% rate runs through $210,000 single or $315,000 joint or head of household.

**Household impact.** At fixed New Mexico taxable income of $100,500 single, statutory schedule tax rises
**$2** ($4,383 versus $4,381) before credits or SALT interactions.

**Engine and status.** The engine currently uses PIT-TRT page T-7's printed bases (implemented December 5, 2026
before the statute-over-worksheets policy). Documented in [p624-resident-schedules.md][nm-p624] ([#624][i624],
[PR #630][pr630]).

## North Dakota, 2025–2026 — marriage penalty credit qualified income

The Form ND-1 Marriage Penalty Credit Worksheet counts North Dakota-exempt military and licensed peace-officer
pensions in qualified income, while the statute restricts qualified income to amounts included in North Dakota
taxable income.

**The law.** [NDCC §57-38-01.28(4)(a)][nd-law] defines "qualifying income" as earned income and retirement
pension/annuity income **"to the extent included in North Dakota taxable income."** Exempt Social Security,
railroad retirement, military, and peace-officer pensions therefore contribute `$0`.

**The published worksheet.** The [2025 Form ND-1 Marriage Penalty Credit Worksheet][nd-book] (pp. 14–15, lines
3a–3b, carried to 2026) adds Form 1040 lines 4b, 5b, and 6b (taxable IRAs, pensions, annuities, and Social
Security) and directs filers to "Reduce this total by amounts entered on Form ND-1, lines 8 and 15" (railroad
retirement and Social Security only), omitting ND-1's military and peace-officer pension exclusions.

**Household impact.** In all [three 2026 projections][nd-test], both spouses are 66 and spouse two receives
the $15,000 exempt military pension. The 2025 credit cap is $312. The model projects $319 for 2026.

- At $85,531 and $45,000 wages ($83,031 ND taxable, $4 table tax), the printed worksheet allows a $4
  credit and the statute gives $0 (**+$4** tax under the statute).
- At `$85,375` and `$45,000` wages with `$35,499` mortgage interest, the `$1` credit difference flips the optimal
  standard-versus-itemized election; splitting the same wages `$72,000`/`$58,375` reverses the direction (printed
  worksheet $0, statute $1).

**Engine and status.** The engine evaluates both readings across legal elections. If the winning outcomes
disagree, it reports incomplete under [#737][i737]. See [p673-nd-seniors.md][nd-p673] and
[p703-nd-retirement.md][nd-p703] ([#673][i673], [PR #704][pr704], [PR #726][pr726]).

## Oklahoma, 2026 — tax computation worksheet base at $95,000

The 2026 Form 511 worksheet drops **25¢** from the single base and **50¢** from the joint base. Rounded
tax falls by $1 for joint filers at $95,000 and for some single filers above $95,000.

**The law.** Enacted marginal brackets under [68 O.S. §2355][ok-law] give **$4,060.25** (single/separate) and
**$3,845.50** (joint, head of household, or surviving spouse) at `$95,000` of Oklahoma taxable income.

**The published worksheet.** The [2026 Form 511 Packet & Instructions][ok-511], page 35, Tax Computation
Worksheets ("$95,000 or more", line 5), prints **$4,060** (single/separate) and **$3,845** (joint/HOH/widow)
plus `4.5%` of the excess over `$95,000`.

**Household impact.** At `$95,000` joint taxable income (`$109,700` wages less `$12,700` standard deduction and
`$2,000` exemptions), statutory brackets round `$3,845.50` to `$3,846` versus `$3,845` on the worksheet (**+$1**
under the statute). At `$95,006` single taxable income, statutory tax rounds to `$4,061` versus `$4,060` on the
worksheet (**+$1**).

**Engine and status.** The engine currently follows the Form 511 worksheet (via a `$94,999` published-base row,
implemented December 4, 2026 before the statute-over-worksheets policy). Documented in
[p414-south-central.md][ok-note] and [p4-sc.md][sc-note] ([#418][i418], [PR #571][pr571]).

## Pennsylvania, 2026 — tax forgiveness for a dependent

**The law.** [72 P.S. §7301(c.2)](verification/2026/sources/p989-pa-poverty-law.txt) defines a claimant as someone
who "is not a dependent of another taxpayer for purposes of section 151" of the Internal Revenue Code. Section 7304
gives forgiveness only to a claimant and has no exception for a dependent whose parents are poor.

**The published form.** [Schedule SP](verification/2026/sources/p4-ne-pa-forgiveness.txt), questions 1 and 2, lets a
dependent claim if the person who may claim them also qualifies. The Department's
[PIT Guide](verification/2026/sources/p989-pa-pit-guide.txt), "Dependent Child as a Claimant", bases that exception on
the General Assembly's intent in enacting the 1974 law.

**Household impact.** A dependent student earning $8,000 has $246 of tax. Schedule SP forgives 40%, or $98.

| Parents qualify | Statute | Schedule SP | Statute minus form |
| --- | ---: | ---: | ---: |
| Yes | $246 | $148 | **+$98** |
| No | $246 | $246 | $0 |

**Engine and status.** The engine follows the statute, by user decision on December 23, 2026
([#989](https://github.com/yuorme/tax-visualizer/issues/989)). It asks nothing about the parents. The Philadelphia
wage refund needs approved forgiveness, so a dependent gets none. The
[verification note](verification/2026/us/p989-pa.md) has the calculations.

## Pennsylvania, 2025–2026 — child and dependent care credit income cap

Pennsylvania's child and dependent care statute keys the credit percentage exclusively to *federal* AGI, but
Schedule DC adds a maximum-credit chart keyed to *Pennsylvania* taxable income.

**The law.** [Fiscal Code §§1602-W and 1603-W(c)][pa-law] grant `100%` of capped employment-related expenses
(`$3,000` one qualifying individual, `$6,000` two or more) multiplied by the 2022 IRC §21(a)(2) applicable
percentage, which depends solely on federal AGI and imposes no Pennsylvania-income cap.

**The published form.** [2025 PA-40 Schedule DC instructions][pa-dc], Section III, line 2 (p. 4, carried to
2026), add: "Credit cannot exceed amount shown in chart on next page, based on number of dependents and amount
of PA taxable income." The chart caps the credit at `$1,050`/`$2,100` for PA income `$43,000` and under, and
`$600`/`$1,200` over `$43,000`. Because Pennsylvania taxes traditional 401(k) deferrals while federal AGI
excludes them, a taxpayer can fall below `$43,000` federal AGI yet exceed `$43,000` PA income.

**Household impact.** Both households received the federal credit.

- **Single filer:** `$45,000` PA compensation with a `$5,000` traditional 401(k) deferral (`$40,000` federal
  AGI), one qualifying child, and `$3,000` expenses. Statute gives `$3,000 × 22% = $660`; Schedule DC caps at
  `$600` (**−$60** annual tax under the statute).
- **Joint couple:** `$48,000` PA compensation with a `$6,000` deferral (`$42,000` federal AGI), two qualifying
  children, and `$6,000` expenses. Statute gives `$6,000 × 21% = $1,260`; Schedule DC caps at `$1,200` (**−$60**).

**Engine and status.** The model carries the 2025 chart into 2026 by [decision on PR #657][decision]
and applies it after the statutory formula. See [p628-pa.md][pa-note] and [#909][i909] for care comparisons.

## Halifax (Nova Scotia), 2019–2020 and 2026–2027 — low-income property tax exemption minimum payable

Halifax's 2026/27 Affordable Access Program guide and Table T carry forward the prior year's minimum remaining
tax payable instead of updating the minimums under Administrative Order 10's formula; the 2019/20 guide did the
same.

**The law.** [Administrative Order 10 (AO10)][hfx-ao10], section 6.1, sets the minimum tax payable to the greater
of `$100` and `1%` of the income band's midpoint, rounded to `$10`. For the 2026/27 income bands (`$0–$39,000`
through `$54,001–$59,000`), that gives **$200 / $420 / $470 / $520 / $570**. For the 2019/20 bands (`$0–$22,000`
through `$31,001–$34,000`), the [derived floors][i1066] assume half-up rounding and give
**$110 / $240 / $270 / $300 / $330**.

**The published guides.** The [2026/27 Affordable Access Guidebook][hfx-guide26] (p. 5) and official Table T
image print **$170 / $350 / $390 / $430 / $470** — unchanged from 2025/26 — and also use the parenthetical
"deducted from rebate" even though AO10 floors the remaining bill rather than subtracting the floor from every
maximum. Likewise, the 2019/20 Table T repeated 2018/19's `$230 / $260 / $290 / $320` for bands 2–5. (In 2024/25,
Table T also misprinted band 5's lower bound as `$40,001` instead of `$44,001`, overlapping band 4.)

**Household impact.** In 2026/27, a Band 1 homeowner with a `$1,300` bill receives `$1,100` relief under AO10's
`$200` floor versus `$1,130` under the guide's `$170` floor (**+$30** annual tax under AO10; up to **+$100** in
Band 5 where `$570` vs `$470`). Assuming half-up rounding in 2019/20, `$24,000` income on a `$300` bill gives
$60 relief under AO10 versus `$70` under the guide (**+$10**).

**2019/20 verification, December 27, 2026.** The [March 31, 2026 consolidation][hfx-order-url]
records approval on April 27, 2010. The [May 3, 2022 council package][hfx-council-url]
shows the [amendments](verification/2022/sources/310-ns-halifax-amendment-2022.txt) to income
and maximum calculations. Section 6.1 remained unchanged. It says “shall not reduce the tax payable”
and “1% of the median point” rounded “to the nearest $10”. Section 4.2(c) specifies “equal increments”.
The [May 2, 2019 guide](verification/2019/sources/310-ns-halifax-guide-2019.txt), p. 5, instead prints
“Minimum Tax Payable (deducted from rebate)” and “$110 $230 $260 $290 $320”.

Equal $3,000 intervals above $22,000 give 1% midpoints of $235, $265, $295 and $325, all ties.
Taking the guide's whole-dollar lower endpoints literally adds half a cent to each result.
For example, ($22,001 + $25,000) / 200 = $235.005, which rounds to $240. AO10 specifies neither
a tie direction nor that extra dollar. I found no corrected 2019/20 table or worked low-bill award
in the municipal guides or council materials. The four calculated amounts remain estimated.
The 2019 model shows conflicting awards as incomplete. For a qualifying senior in 2020 the default
Halifax calculation uses the preceding AO10 award. At $300 less $60 the 50% rebate is $120,
versus $115 at $300 less $70, assuming confirmed January eligibility.

**Owner question ([#1066][i1066]).** Should the page keep both awards unresolved, use the higher
half-up floors, or use Table T for 2019/20 Halifax homeowners in bands 2–5 where the floor binds?
The higher floors cost those owners up to $10 in 2019 and can raise eligible seniors’ 2020
provincial rebates by up to $5.

**Engine and status.** The engine stores both `orderFloor` (AO10) and `tableFloor` (guide), uses AO10's
remaining-tax formula, and marks low-bill households where the two floors disagree as `incomplete` with both
awards reported. [#1066][i1066] tracks the unresolved awards. Documented in
[municipal-follow-up.md][hfx-note], [22-property-tax-relief.md][ca-22], and [310-history/NS.md][ns-310]
([#22][i22], [#225][i225], [#310][i310], [PR #229][pr229], [PR #234][pr234], [PR #326][pr326], [PR #339][pr339]).

## Manitoba, 2019–2024 — homeowners' school tax assistance and seniors' rebate

CRA's Form MB479 diverges from Manitoba's Income Tax Act on three historical homeowner property-tax provisions,
changing awards by up to `$125`.

**The law.**
- **2019–2020 age-55 school tax assistance:** [Income Tax Act s. 5.5(2)(c)][mb-l19] subtracts the EPTC tax-return
  claim `K = max(0, E − advance)` (after deducting the on-bill advance), giving occupancy residual `C − K`.
- **2021 seniors' school tax rebate:** [S.M. 2021 c. 55, s. 12][mb-a21] (ITA s. 5.5.1(5)) multiplies the `$470`
  maximum by `0.75`, giving **$352.50**.
- **2022–2024 age-55 school tax assistance:** [S.M. 2022 c. 45, s. 12(2)][mb-a22] (ITA s. 5.5(2)) places the
  phasedown factor `q` (`0.625` in 2022; `0.50` in 2023–2024) *outside* the minimum:
  `q × min(max(0, T − E − S), max(0, 175 − 0.02 × max(0, I − 15000)))`, with a 2022 maximum of `$109.375`.

**The published forms.**
- **2019–2020:** [Form MB479][mb-f19] (p. 4, lines 49–51) subtracts line 28 (total EPTC entitlement `E` *before*
  the advance), giving `C − E`.
- **2021:** [Form MB479][mb-f21] (p. 3, line 38) prints **$353** (and Budget 2022 rounds its table to
  `$353`/`$294`).
- **2022–2024:** [Form MB479][mb-f24] (lines 59–71 in 2022–2023; lines 60–72 in 2024) applies `q` *inside* the
  school-tax residual (`max(0, q × T − E − S)`), and in 2022 prints `$109.38`.

**Household impact.**
- **2019–2020:** Age-60 full-year owner with `$0` income, `$750` school tax (`T = C = $750`), `$700` advance
  (`E = $700`, `K = $0`), and `$0` rebate receives **$175** under the statute versus **$50** on MB479 (**−$125**).
- **2021:** At the rebate maximum, the statute gives `$352.50` versus `$353` on MB479 (**+$0.50**).
- **2022–2024:** Age-60 homeowner in 2024 with `$0` income, `$750` school tax, `$350` EPTC, and `$0` rebate
  receives **$87.50** under the statute versus **$25** on MB479 lines 67–72 (**−$62.50**).

**Engine and status.** The engine follows the statute for all three rules. Documented in
[310-history/MB.md][mb-310] and [310-history/README.md][ca-310] ([#310][i310], [PR #326][pr326], [PR #339][pr339]).

## Manitoba, 2025 — renters tax credit monthly floor

CRA's 2025 Form MB479 truncates the monthly Renters Tax Credit amount to `$47.91`, which multiplies to `$574.92`
over 12 months instead of the statute's `$575` annual figure.

**The law.** [Manitoba Income Tax Act, s. 5.6.1(3)–(5)][mb-ita25] sets the ordinary Renters Tax Credit to
`min(eligibleRent, $575 × eligibleMonths / 12)` (`$575.00` for 12 months; raised to `$625.00` for 2026) with no
instruction to round a monthly intermediate.

**The published form.** [2025 Form MB479][mb-f25] prints **$47.91** as the ordinary monthly amount. Multiplying
`$47.91 × 12` yields **$574.92** (while rounding `$575 / 12` to `$47.92` first would give `$575.04`).

**Household impact.** For a full-year renter with sufficient rent, the statute gives `$575.00` versus `$574.92`
from 12 × `$47.91` (**−$0.08** annual tax under the statute).

**Engine and status.** The engine follows the statute (`$575` in 2025, `$625` in 2026). Documented in
[manitoba-follow-up.md][mb-fu] and [22-property-tax-relief.md][ca-22] ([#22][i22], [#223][i223], [PR #229][pr229],
[PR #230][pr230]).

## Newfoundland and Labrador, 2023 — Seniors' Benefit income cutoff

CRA's 2023 GST/HST credit guide printed the raised `$1,516` Seniors' Benefit maximum alongside the previous
year's income cutoff.

**The law.** [NLR 34/23][nl-reg34] raises the Seniors' Benefit maximum to `$1,516` from July 1, 2023 while
retaining the `$29,402` threshold and `11.66%` taper rate. The exact zero is
`$29,402 + $1,516 / 0.1166 = $42,403.72` (whole-dollar cutoff **$42,404**, confirmed by RC4210-24 and the
November 2023 Seniors' Advocate report).

**The published guide.** [CRA Guide RC4210-23][nl-rc23], page 8, prints the new `$1,516` maximum alongside the
stale **$41,787** cutoff (which belonged to the earlier `$1,444` maximum).

**Household impact.** At $41,787 adjusted family net income, the annual rate for the benefit year
starting in July is $1,516 − 0.1166 × ($41,787 − $29,402) = **$71.91** rounded. July–December accounts
for $35.9545 before rounding. Treating $41,787 as the cutoff would give $0.

**Engine and status.** The engine uses the enacted maximum, threshold, and taper rate (`$1,516`, `$29,402`,
`11.66%`). Documented in [196-history/NL.md][nl-196] ([#196][i196], [#220][i220], [PR #312][pr312],
[PR #338][pr338]).

## Quebec, 2019 — senior municipal tax increase grant carryover cap

The 2019 Revenu Québec claim form prints an unqualified `$500` maximum on preceding-roll carryovers, whereas the
statute limits that `$500` cap to preceding rolls ending in 2016.

**The law.** The [Act respecting municipal taxation, s. 210.7][qc-2017] (final paragraph, enacted by 2017 c. 1,
s. 44) deems the preceding-roll carryover `E` to be `$500` when it exceeds `$500` **only if the preceding
assessment roll ends in 2016**.
The 2017 text alone caps the total. [2021 c. 14 §13][qc-amendment] retroactively caps the current
increment at $500 before adding the carryover.


**The published form.** Both the English and French editions of [2019 Form TP-1029.TM-V][qc-tm19] (p. 2, line 43)
print a `$500` maximum on the carryover line without limiting it to rolls ending in 2016. (Separately, the
English 2019 form's page 1 cessation paragraph refers to a `2018` tax bill, while the French form correctly
refers to `2019`.)

**Household impact.** In 2019 with a preceding roll ending in 2018 and `P = $300`, `E = $700`, `O = $0`, the
statute grants **$1,000** (`$300 + $700`), whereas the form's unqualified line-43 cap limits the grant to
**$800** (`$300 + $500`) — **−$200** annual tax under the statute.

**Engine and status.** The engine follows the statute's conditional 2016-roll cap via program
`qc-senior-municipal-tax-increase-grant-legacy-carryover`. Documented in [310-history/QC.md][qc-310] and
[310-history/README.md][ca-310] ([#310][i310], [PR #326][pr326], [PR #339][pr339]).

## Quebec, 2024 — Senior Assistance Tax Credit taper rate

The 2022 Finance Québec bulletin specifies rounding the annual Senior Assistance taper rate *down* to `0.01`
percentage point, which gives `5.30%` for 2024, but all final 2024 publications use `5.31%`.

**The law.** [Taxation Act §1029.8.61.104][qc-law] ([original][qc-law-orig]) requires truncation.

**The earlier bulletin formula.** [Information Bulletin 2022-7][qc-b22] (December 8, 2022, s. 1, p. 4) introduces
annual revaluation of the reduction rate as `100 × 4,000 / (119,350 − coupleThreshold)`, **rounded down** to
`0.01` percentage point. Substituting 2024's `$44,015` couple threshold yields `5.309617...%`, which rounds down
to **5.30%**.

**The published 2024 filing materials.** The [2024 Parameters of the Personal Income Tax System][qc-p24] (Table
3, p. 10), final [2024 Form TP-1029.SA][qc-a24] (p. 2), and 2024 TP-1 Guide (p. 78) all publish **5.31%**.

**Household impact.** The `0.01` percentage-point difference reduces the credit by `$0.01` per `$100` of family
income above the threshold ($27,065 single or $44,015 couple). At 5.31%, the credit for a couple with
two eligible seniors reaches zero near $119,345 ($44,015 + $4,000 ÷ 0.0531), a difference of about
**$7.53**. The $119,350 figure is a formula constant.

**Engine and status.** The engine uses the final published filing rate (**5.31%**) and records the unresolved
derivation discrepancy against the statute and bulletin. Documented in [196-history/QC.md][qc-196] ([#196][i196],
[#220][i220], [PR #304][pr304], [PR #338][pr338]).

## Estimated payments and withholding

### United States (Federal), 2026 — IRC §68 itemized deduction limitation

For high-income itemizers, [26 U.S.C. §68(a)][us-s68] reduces itemized deductions by **2/37** (about 5.4054%),
while the 2026 estimated-tax guidance multiplies by **5.4%**.

**The law.** [26 U.S.C. §68(a)][us-s68] (as amended by Pub. L. 119-21) provides that itemized deductions
"shall be reduced by 2⁄37 of the lesser of" total itemized deductions or pre-§68 taxable income (plus itemized
deductions) exceeding the start of the 37% bracket (`$640,600` single or head of household; `$768,700` joint).

**The published guidance.** [IRS Publication 505 (2026)][us-p505], Worksheet 2-6, line 12, approximates
the statutory ratio as 5.4% for estimated payments.

**Household impact.** For a single filer with `$700,000` pre-deduction income and `$100,000` of itemized
deductions (`$59,400` above `$640,600`), the statute reduces deductions by `$59,400 × 2/37 = $3,210.81`, whereas
Publication 505 gives $59,400 × 0.054 = $3,207.60. Taxable income is $603,210.81 versus $603,207.60.
Both amounts fall in the [35% single bracket][rates], so the regular-tax difference is **+$1.12**
before whole-dollar rounding.

**Engine and status.** The engine follows the statute (`2/37`), documented in [p4-fed.md][us-p4fed]
([#414][i414], [#422][i422], [PR #457][pr457], [PR #538][pr538]).

### Kentucky, 2026 — biweekly withholding worked example

The [2026 Kentucky Withholding Tax Formula (Form 42A003)][ky-form] miscomputes its biweekly worked example by
nearly a dollar per paycheck.

**The published formula.** Form 42A003 specifies annualizing wages, subtracting the `$3,360` standard deduction,
multiplying by the `3.5%` flat rate, and dividing by annual pay periods.

**The published worked example.** On `$1,500` biweekly wages (`$39,000` annual, `$35,640` taxable, `$1,247.40`
annual tax), step 4 prints: "`$1,247.40 ÷ 26 = $47 (bi-weekly withholding)`." Exact division gives
**$47.9769...** (`$47.98` or `$48` rounded), whereas the monthly example directly above it (`$1,255.80 ÷ 12 =
$104.65`) is exact.

**Household impact.** Following the printed `$47` figure underwithholds by about `$0.98` per paycheck (`$25.40`
over 26 pay periods), though annual tax liability on the return is unaffected.

**Engine and status.** The engine computes annual tax from the statutory flat rate and standard deduction and
does not adopt the inconsistent `$47` example. Documented in [p4-sc.md][sc-note] ([#418][i418], [PR #443][pr443],
[PR #571][pr571]).

## Publication comparisons

### Canada (Federal), 2023 — basic personal amount minimum

CRA's January 2023 payroll formulas publication states a minimum federal basic personal amount (BPA) `$1` higher
than the final 2023 T1 return and federal worksheet.

**The published filing forms.** The final [2023 T1 return][ca-t1-23] (p. 5, line 30000) and
[2023 Federal Worksheet][ca-ws-23] (p. 3) publish a minimum BPA of **$13,520** (at net income `$235,675` or
more) with a `$1,480` supplement below `$165,430` (corroborated by Finance Canada's tax-expenditures report).

**The conflicting payroll guide.** The January 2023 [CRA T4127 Payroll Deductions Formulas][ca-t4127] instead
prints a **$13,521** minimum BPA and `$1,479` supplement.

**Household impact.** For any taxpayer with net income above `$165,430`, the `$1` BPA base difference changes
federal tax by up to **+$0.15** (at the `15%` credit rate), plus small foreign-tax-credit and Yukon interactions
across 20 audited 2023 scenarios.

**Engine and status.** The engine follows the final 2023 T1 and federal worksheet (`$13,520`). Documented in
[287-bpa-2023.md][ca-287] ([#287][i287], [PR #297][pr297]).

### Alberta, 2026 — Alberta Seniors Benefit first-half single taper rate

Alberta's July 2026 rate sheet reprints the 2025 single reduction rate in its retrospective January–June 2026
column, conflicting with both the January and April 2026 sheets and the province's own online estimator.

**The contemporaneous sheets and official estimator.** Both the [January 2026][ab-jan26] and April 2026 Alberta
Seniors Benefit rate sheets print a **15.52%** single ordinary reduction rate for January–June 2026 (with a
`$3,946` annual maximum). Probing the [official Alberta benefit estimator][ab-est] for January 2026 at `$10,000`
program income returns `$199.50/month`, matching `(3,946 − 0.1552 × 10,000) / 12 = $199.50` exactly.

**The conflicting retrospective sheet.** The [July 2026 rate sheet][ab-jul26] prints **15.22%** (the July–December
2025 rate) in its retrospective January–June 2026 single column. Substituting `15.22%` would give `$202.00/month`.

**Household impact.** At `$10,000` program income, the `0.30` percentage-point difference moves six months of
benefit by **$15** (`$2.50/month`).

**Engine and status.** The engine uses **15.52%**, following the contemporaneous January/April 2026 sheets and
the official estimator. Documented in [21-provincial-supplements.md][ca-21] and
[evidence-territories-phase2.md][ab-p2] ([#21][i21], [PR #217][pr217]).

### Nunavut, 2025–2026 — Allowance age range

The [Grants and Contributions Policy][nu-pol] (Schedule A-11, p. 23) prints ages 60–84 for the
Allowance. The engine uses the federal Allowance range of 60–64 ([territories.md][nu-terr]).

### Nunavut, 2019–2026 — Senior Citizen Supplementary Benefit amount

**Ruling, 2026-12-27 ([#1063][i1063]).**
[Nunavut Gazette Part II, March 31, 2015, p. 27](verification/2026/sources/1063-nu-gazette.txt)
changes the amount “by substituting "$200"”. [Section 1][nu-reg] prescribes “$200 a month”.
The [program page][nu-web] (read December 27, 2026) says “a monthly payment of $300.00” and
the [2023–24 report][nu-rep] says “The SCSB has increased to $300/month”.
The [history research][nu-196] dates the reported increase to 2021 without establishing its first month.

We retain $200 in 2019–20, fill the 2021 gap at $200 and replace $300 with $200 in 2022–26.
That reduces a full year's modelled payments by $1,200 per eligible adult in 2022–26.
See the [Gazette, amendments and calculations](verification/1063-nu-rate.md).

### Manitoba, 2019–2026 — 55 PLUS junior component terminal band

**Ruling, 2026-12-27 ([#1062][i1062]).** Both tables in [M.R. 129/2008, s. 3][mb-55-129]
([registered August 15, published August 23, 2008](https://web2.gov.mb.ca/laws/regs/annual/2008/129.pdf))
begin “Where the eligibility criteria of section 2 are met”. The [consolidation][mb-55-reg]
([M.R. 64/90](https://web2.gov.mb.ca/laws/regs/current/064-90.php?lang=en), checked 2026-12-27)
retains that condition in both subsections. Section 2(1)(c)–(d) requires “$9,722.40 or less”
or “$16,207.20 or less” respectively. The last printed rows cannot confer eligibility.

The [program page](https://www.gov.mb.ca/fs/eia/55plus.html) instead offers partial benefits
“up to $9,746.40” and “up to $16,255.20” ([November 5, 2026 extract][mb-55-web]).
For 2019–2026 the page here formerly followed those limits. It now applies section 2 first.
See the [independent calculations](verification/1062-mb-junior.md), superseding the boundary
choice in [the original note][mb-p2] and [historical handoff][mb-196].

## Ambiguities in the law

### New Mexico, 2026 — PIT-RC line 4 and employee health premiums

When a worker exchanges $7,471 of a $42,000 salary for health coverage under §125, should
line 4 include $42,000 or $34,529? The following sources leave that question open.

- [NMSA §7-2-2(C), (L)(1) and (M)(1)](verification/2026/sources/p669-nm-day-care-law.txt)
  counts compensation for services and excludes payments for medical expenses. It does
  not classify salary exchanged for coverage.
- [3.3.1.10 NMAC](verification/2026/sources/p777-nm-nmac.txt) disallows tax deductions
  against modified gross income and gives an example of an insurer paying a medical bill.
  Neither provision says whether the worker received the exchanged salary.
- [PIT-RC instructions, RC-4](https://realfile.tax.newmexico.gov/2025pit-rc-ins.pdf#page=4)
  count taxable and exempt compensation, restore wages removed on PIT-ADJ and except medical
  benefits on line 11. They give no §125 health premium addback.
- The [TRD search of 15 published rulings](verification/2026/sources/p736-nm-rulings.txt)
  found no decision on this election.

**Project decision, December 21, 2026.** Use wages after the election, consistent with W-2
box 1 for this premium. Enter $34,529 and do not add the election back on line 11.
With two exemptions, line 14 pays $41. Using gross salary would pay zero.

Across the [eight launch comparisons](verification/2026/us/p914-section125.md), using wages
before §125 would raise annual tax by up to **+$235.69**. A joint owner would lose $59
on line 14 and $176.69 in estimated county relief on line 18c.

**Status** — The project has not yet asked the New Mexico Taxation and Revenue Department (TRD)
for a ruling. [#914](https://github.com/yuorme/tax-visualizer/issues/914) records the investigation.

## Template for future entries

- **Jurisdiction and tax year** — name the program, form and line in the heading.
- **Law** — cite the governing section and explain the calculation.
- **Published guidance** — link the dated instructions, worksheet, calculator or example and identify the difference.
- **Household examples** — state the assumptions and cite the inputs. Include a small table with income,
  statutory result, published result and signed annual household tax change (statute minus published).
- **Engine** — describe the rule implemented and link the tests or verification notes.
- **Status** — record the date, tracking issue, whether the agency was notified and any response or correction.

## Candidates to verify

These comparisons need additional evidence before they can be classified as conflicts with the law.

- **Minnesota, 2026 — qualifying-person ceiling.** As above, a parent operates a licensed family day care
  home and the newborn is enrolled there. [M1CD][mn-m1cd] ([original][mn-m1cd-orig]) lines 1 and 28 count
  qualifying people.
  Table 2, column (d) mentions paying for two people without making that the only route to $6,000.
  Joint parents earn $50,000 and $4,000, exclude $3,000 of care benefits and elect $3,000 of deemed
  newborn expenses. They pay nothing for a qualifying eight-year-old. Restricting the ceiling to one
  paid person would leave $0 after benefits. The [statutory count][mn-care-law] gives a $6,000 ceiling
  and a $600 credit ($3,000 × 20%). The $0 result tests a hypothetical restriction ([#692][i692],
  [PR #709][pr709]).
- **Arkansas, 2026 — Form AR1000ES cliff at $100,000** ([p414-south-central.md][ok-note], [p6b.md][us-p6b]):
  the estimated-tax voucher produces `$3,621.73` at `$99,999` and drops to `$3,618` at `$100,000`; verify against
  the final 2026 Form AR1000F booklet when published.
- **Maryland, 2025 — State and Anne Arundel tax table misprinted upper bound** ([p612-md-va-gaps.md][md-p612],
  [2025 tables][md-tables]): both tables print `35,950` to `21,000` (instead of `36,000`) while printing the
  correct midpoint tax (`$1,656` state, `$971` Anne Arundel); check whether the final 2026 booklet fixes it.
- **Minnesota, 2026 — cumulative bracket bases.** The [final M1 instructions, p. 39][mn-book]
  ([original][mn-book-orig]) retain the cent-rounded bases documented in [p6c-mw.md][mn-p6c] and
  [p6b.md][us-p6b] (`$1,782.09` single vs `$1,782.085`; `$23,789.82` joint vs `$23,789.815`), shifting
  rounded whole-dollar tax by `$1` at half-dollar ties (`$5,649` vs `$5,648` at `$90,169` single; `$23,877`
  vs `$23,876` and `$545` vs $544 marriage credit at $338,810 joint). The final separate schedule corrects
  the draft's $96,470 to $96,740.
- **Ohio, 2026 — motor fuel tax holiday.** The [October 2 release][oh-gas] printed 0.0001 cent per gallon.
  The [model][oh-note] uses $0.0001 (0.01 cent).
- **Oregon Kids Credit — 2025 booklet, corrected January 2026.** [Oregon DOR's errata][or-fix]
  ([original][or-fix-orig], p. 2) document the correction. The original misprint is missing from the
  [archived evidence][or-p6a] ([p6c-w.md][or-p6c]).
- **Canada (Federal), 2019–2025 — OAS Allowance commencement wording and 2024 indexation column**
  ([203-history/FED.md][fed-203]): Service Canada's web page says Allowance starts the month a person turns 60,
  while Form ISP3008A p. 1 and OAS Act s. 23(1)–(2) say the month *after* turning 60; separately, the 2024
  OAS/GIS statistical book prints `2.8` in its October indexation column when published rates rose ~`1.3%`.
- **British Columbia, 2022–2023 and 2026 — historical Family Benefit page and 75+ Senior's Supplement summary**
  ([2022-rule-shapes.md][bc-2022], [21-provincial-supplements.md][ca-21]): BC's current web page prints
  historical 2022/23 baseline figures that conflict with contemporary CRA T4114, and the January 2026 BC 75+
  summary prints an inconsistent single OAS total; exact misprinted figures were not logged.
- **Manitoba and Prince Edward Island, 2019–2025 — age-credit worksheet zero-cutoff shortcuts**
  ([196-history/MB.md][mb-196], [196-history/PE.md][pe-196]): MB428 (2020–2025) and PE428 (2020–2023) worksheets
  say enter zero "at or above" `$52,602` (MB) or `$53,112`/`$62,072` (PE), where the continuous `15%` formulas
  still leave `$0.05` of credit base (under `$0.01` of tax).
- **Newfoundland and Labrador — $2 payment suppression.** [Official sources][nl-196] disagree
  on whether the $2 Seniors' Benefit suppression threshold is annual or quarterly.
- **Nova Scotia, 2019–2020 and 2026 — Property Tax Rebate for Seniors age/Allowance conflicts**
  ([310-history/NS.md][ns-310]): original 2019 regulations named Allowance while requiring every applicant to be
  65 in the prior year (until June 10, 2021), and the 2026 application form uses simplified age-in-2026 wording
  that differs from Regulation s. 3(ba)'s age-in-2025 test; administrative practice is unconfirmed.
- **Quebec, 2019–2023 — QPP self-employed Work Chart 445 rounded multipliers** ([237-history/QC.md][qc-237]):
  printed rounded multipliers (`0.486486 + 0.027027`) differ from direct statutory rates by fractions of a cent;
  unverified whether any reachable income shifts rounded tax by `$0.01`.
- **Toronto (Ontario), 2023–2024 — Property Tax Increase Cancellation ownership-duration condition**
  ([310-history/ON.md][on-310]): Bylaw 170-2023 and Municipal Code §767-5.4A dropped ownership-duration and
  principal-residence language from cancellation's property definition, yet the 2024 application still requires
  one year of ownership and occupation; statutory basis is unconfirmed.

### Delaware, 2025–2026 — EITC spouse assignment on combined-separate returns

When married federal joint filers elect Delaware filing status 4 (combined separate), the statute assigns the
state earned income tax credit by tax due, while the form instructions assign it by taxable income.

**The law.** [30 Del. C. §1117(b)][de-law] states that for spouses who file a joint federal return and compute
Delaware tax separately, the credit "may only be used by the spouse with the greater tax otherwise due, computed
without regard to this credit."

**The published guidance.** The [2025 Form PIT-RES instructions][de-inst] (line 34, pp. 8–10; also PIT-RSS line
12) assign the joint federal EITC to the spouse with the higher **line 23 taxable income**.
The model carries this instruction into 2026 ([#1065][i1065]).

**Household impact.** Because line 33 balance subtracts personal and age-60+ credits, the higher-taxable-income
spouse can have the *smaller* balance when only that spouse is 60 or older. With wages of `$20,000` and `$22,000`,
one child, and the higher earner aged 62, the instructions give the higher earner a `$462` offset and the other
spouse owes `$366`. Reading §1117(b) as the line 33 balance gives the lower earner a `$476` offset and the higher
earner owes `$352` — **−$14** annual tax under the line 33 reading.

That difference depends on interpreting “tax otherwise due” as line 33. Line 26 schedule tax selects
the same spouse as line 23 in this example.

**Engine and status.** The engine currently follows the PIT-RES instructions (line 23 taxable income), a choice
recorded before the December 20, 2026 statute-over-worksheets policy. Documented in [p414-south-atlantic.md][de-note]
([#587][i587], [PR #629][pr629]).

[code]: verification/2026/sources/p669-nyc-care-phaseout.txt
[form]: https://www.tax.ny.gov/pdf/2026/inc/it216_2026_fill_in.pdf#page=2
[instructions]: https://www.tax.ny.gov/forms/html-instructions/2026/it/it216i-2026.htm
[test]: ../tests/us/p669-northeast/care.test.ts#L104-L108
[calculations]: verification/2026/us/p669-northeast-care.md
[goldens]: ../tests/us/p669-northeast/golden.json#L14-L15
[issue]: https://github.com/yuorme/tax-visualizer/issues/669
[us-s68]: verification/2026/sources/p4-fed-usc-68.txt
[us-p505]: verification/2026/sources/p4-fed-irs-p505-worksheets.txt
[us-p4fed]: verification/2026/us/p4-fed.md
[us-p4012]: verification/2026/sources/p4-sc-irs-filing-chart-a.txt
[us-rp2532]: verification/2026/sources/p4-fed-irs-inflation.txt
[us-1040es]: verification/2026/sources/p4-fed-irs-estimated-tax.txt
[us-saltcorr]: verification/2026/sources/p4-fed-irs-salt-correction.txt
[de-law]: verification/2026/sources/p4-sa-fix-de-personal-credit.txt
[de-inst]: verification/2026/sources/p587-de-pit-res-instructions.txt
[de-note]: verification/2026/us/p414-south-atlantic.md#delaware-status-4-verification-587
[ky-form]: verification/2026/sources/p4-sc-ky-formula.txt
[sc-note]: verification/2026/us/p4-sc.md
[md-law]: verification/2026/sources/p612-md-poverty-credit.txt
[md-book]: verification/2026/sources/p4-sa-md-return.txt
[md-tables]: verification/2026/sources/p4-sa-fix-md-complete-tables.txt
[md-p612]: verification/2026/us/p612-md-va-gaps.md
[md-p671]: verification/2026/us/p671.md
[mn-amt-law]: verification/2026/sources/p1069-mn-290-091.txt
[mn-amt-law-orig]: https://www.revisor.mn.gov/statutes/2026/cite/290.091#stat.290.091.2
[mn-m1mt]: verification/2026/sources/p1069-mn-m1mt.txt
[mn-m1mt-orig]: https://www.revenue.state.mn.us/sites/default/files/2026-12/m1mt-26.pdf
[mn-care-law]: verification/2026/sources/p669-mn-care-law.txt
[mn-m1cd]: verification/2026/sources/p1069-mn-m1cd.txt
[mn-m1cd-orig]: https://www.revenue.state.mn.us/sites/default/files/2026-12/m1cd-26.pdf#page=4
[mn-book]: verification/2026/sources/p1069-mn-m1-instructions.txt
[mn-book-orig]: https://www.revenue.state.mn.us/sites/default/files/2026-12/m1-inst-26_1.pdf#page=39
[mn-p692]: verification/2026/us/p692-midwest-care.md
[mn-p6c]: verification/2026/us/p6c-mw.md
[us-p6b]: verification/2026/us/p6b.md
[mt-law]: verification/2026/sources/p801-mt-2ec-law.txt
[mt-ric]: verification/2026/sources/p801-mt-2ec-example.txt
[mt-2ec]: verification/2026/sources/p4-w-mt-2ec.txt
[mt-p801]: verification/2026/us/p801.md
[nm-law]: verification/2026/sources/p4-w-nm-rate-law.txt
[nm-trt]: verification/2026/sources/p624-nm-pit-trt.txt
[nm-p624]: verification/2026/us/p624-resident-schedules.md
[nd-law]: verification/2026/sources/p4-mw-r1-nd-credit-law.txt
[nd-book]: verification/2026/sources/p4-mw-nd-book.txt
[nd-p673]: verification/2026/us/p673-nd-seniors.md
[nd-p703]: verification/2026/us/p703-nd-retirement.md
[ok-law]: verification/2026/sources/p4-sc-ok-rates-law.txt
[ok-511]: verification/2026/sources/p414-ok-511-tax-worksheet.txt
[ok-note]: verification/2026/us/p414-south-central.md
[pa-law]: verification/2026/sources/p628-pa-fiscal-code.txt
[pa-dc]: verification/2026/sources/p628-pa-schedule-dc.txt
[pa-note]: verification/2026/us/p628-pa.md
[oh-note]: verification/2026/us/p414-midwest.md
[oh-gas]: verification/2026/sources/p4-mw-oh-gas-release.txt
[or-p6a]: verification/2026/us/p6a-w.md
[or-p6c]: verification/2026/us/p6c-w.md
[ca-t1-23]: verification/2023/sources/196-fed-t1.txt
[ca-ws-23]: verification/2023/sources/196-fed-worksheet.txt
[ca-t4127]: verification/2023/sources/federal-t4127.txt
[ca-287]: verification/287-bpa-2023.md
[ab-jan26]: verification/21-provincial-supplements/sources/ab-january-2026.txt
[ab-jul26]: verification/21-provincial-supplements/sources/ab-july-2026.txt
[ab-est]: verification/21-provincial-supplements/sources/territories-phase2-ab-estimator-cases.txt
[ab-p2]: verification/21-provincial-supplements/evidence-territories-phase2.md
[ca-21]: verification/21-provincial-supplements.md
[hfx-order-url]: https://cdn.halifax.ca/sites/default/files/documents/city-hall/legislation-by-laws/AO-10.pdf
[hfx-council-url]: https://cdn.halifax.ca/sites/default/files/documents/city-hall/regional-council/220503rc1512.pdf
[hfx-ao10]: verification/22-property-tax-relief/sources/atlantic-ns-halifax-ao10.txt
[hfx-guide26]: verification/22-property-tax-relief/sources/gap-municipal-halifax-guide-2026.txt
[hfx-note]: verification/22-property-tax-relief/municipal-follow-up.md
[ca-22]: verification/22-property-tax-relief.md
[ns-310]: verification/310-history/NS.md
[mb-l19]: verification/2019/sources/310-mb-income-tax-act.txt
[mb-a21]: verification/2021/sources/310-mb-school-rebate-amendment.txt
[mb-a22]: verification/2022/sources/310-mb-renter-credit-amendment.txt
[mb-f19]: verification/2019/sources/provincial-5007-tc.txt
[mb-f21]: verification/2021/sources/provincial-5007-tc.txt
[mb-f24]: verification/2024/sources/rule-mb479-2024.txt
[mb-310]: verification/310-history/MB.md
[ca-310]: verification/310-history/README.md
[mb-ita25]: verification/22-property-tax-relief/sources/gap-mb-statute-2025.txt
[mb-f25]: verification/22-property-tax-relief/sources/mb-479-2025.txt
[mb-fu]: verification/22-property-tax-relief/manitoba-follow-up.md
[mb-55-reg]: verification/21-provincial-supplements/sources/mbqc-mb-junior-regulation.txt
[mb-55-129]: verification/21-provincial-supplements/sources/mbqc-phase2-junior-original-129-2008.txt
[mb-55-web]: verification/21-provincial-supplements/sources/mbqc-phase2-junior-current-overview.txt
[mb-p2]: verification/21-provincial-supplements/evidence-mb-phase2.md
[mb-196]: verification/196-history/MB.md
[nl-reg34]: verification/2022/sources/rule-nl-supplement-2023.txt
[nl-rc23]: verification/2023/sources/provincial-rc4210.txt
[nl-196]: verification/196-history/NL.md
[nu-reg]: verification/21-provincial-supplements/sources/territories-nu-regulation.txt
[nu-web]: https://www.gov.nu.ca/en/social-supports/senior-citizen-supplementary-benefit-scsb
[nu-rep]: verification/21-provincial-supplements/sources/territories-phase2-nu-report-2024.txt
[nu-pol]: https://www.gov.nu.ca/sites/default/files/policies-legislations/2024-01/Grants%20and%20Contributions%20Policy%200823%200327.pdf
[nu-terr]: verification/21-provincial-supplements/territories.md
[nu-196]: verification/196-history/NU.md
[qc-2017]: verification/22-property-tax-relief/sources/gap-quebec-grant-2017-amendment.txt
[qc-tm19]: verification/2019/sources/310-qc-grant-form.txt
[qc-310]: verification/310-history/QC.md
[qc-b22]: verification/2022/sources/196-qc-assistance-enhancement.txt
[qc-p24]: verification/2024/sources/provincial-quebec-parameters.txt
[qc-a24]: verification/2024/sources/196-qc-assistance.txt
[qc-196]: verification/196-history/QC.md
[fed-203]: verification/203-history/FED.md
[bc-2022]: verification/2022-rule-shapes.md
[pe-196]: verification/196-history/PE.md
[qc-237]: verification/237-history/QC.md
[on-310]: verification/310-history/ON.md
[i21]: https://github.com/yuorme/tax-visualizer/issues/21
[i22]: https://github.com/yuorme/tax-visualizer/issues/22
[i196]: https://github.com/yuorme/tax-visualizer/issues/196
[i220]: https://github.com/yuorme/tax-visualizer/issues/220
[i223]: https://github.com/yuorme/tax-visualizer/issues/223
[i225]: https://github.com/yuorme/tax-visualizer/issues/225
[i287]: https://github.com/yuorme/tax-visualizer/issues/287
[i310]: https://github.com/yuorme/tax-visualizer/issues/310
[i414]: https://github.com/yuorme/tax-visualizer/issues/414
[i418]: https://github.com/yuorme/tax-visualizer/issues/418
[i422]: https://github.com/yuorme/tax-visualizer/issues/422
[i587]: https://github.com/yuorme/tax-visualizer/issues/587
[i612]: https://github.com/yuorme/tax-visualizer/issues/612
[i624]: https://github.com/yuorme/tax-visualizer/issues/624
[i645]: https://github.com/yuorme/tax-visualizer/issues/645
[i671]: https://github.com/yuorme/tax-visualizer/issues/671
[i673]: https://github.com/yuorme/tax-visualizer/issues/673
[i692]: https://github.com/yuorme/tax-visualizer/issues/692
[i801]: https://github.com/yuorme/tax-visualizer/issues/801
[pr217]: https://github.com/yuorme/tax-visualizer/pull/217
[pr229]: https://github.com/yuorme/tax-visualizer/pull/229
[pr230]: https://github.com/yuorme/tax-visualizer/pull/230
[pr234]: https://github.com/yuorme/tax-visualizer/pull/234
[pr297]: https://github.com/yuorme/tax-visualizer/pull/297
[pr304]: https://github.com/yuorme/tax-visualizer/pull/304
[pr312]: https://github.com/yuorme/tax-visualizer/pull/312
[pr326]: https://github.com/yuorme/tax-visualizer/pull/326
[pr338]: https://github.com/yuorme/tax-visualizer/pull/338
[pr339]: https://github.com/yuorme/tax-visualizer/pull/339
[pr443]: https://github.com/yuorme/tax-visualizer/pull/443
[pr457]: https://github.com/yuorme/tax-visualizer/pull/457
[pr519]: https://github.com/yuorme/tax-visualizer/pull/519
[pr538]: https://github.com/yuorme/tax-visualizer/pull/538
[pr571]: https://github.com/yuorme/tax-visualizer/pull/571
[pr629]: https://github.com/yuorme/tax-visualizer/pull/629
[pr630]: https://github.com/yuorme/tax-visualizer/pull/630
[pr636]: https://github.com/yuorme/tax-visualizer/pull/636
[pr670]: https://github.com/yuorme/tax-visualizer/pull/670
[pr704]: https://github.com/yuorme/tax-visualizer/pull/704
[pr709]: https://github.com/yuorme/tax-visualizer/pull/709
[pr726]: https://github.com/yuorme/tax-visualizer/pull/726
[pr740]: https://github.com/yuorme/tax-visualizer/pull/740
[pr802]: https://github.com/yuorme/tax-visualizer/pull/802
[filing]: verification/2026/sources/p1069-fed-usc-6012.txt
[filing-orig]: https://uscode.house.gov/us/usc/119-124/t26/s6012/
[i1061]: https://github.com/yuorme/tax-visualizer/issues/1061
[i1062]: https://github.com/yuorme/tax-visualizer/issues/1062
[i1063]: https://github.com/yuorme/tax-visualizer/issues/1063
[i1064]: https://github.com/yuorme/tax-visualizer/issues/1064
[i1065]: https://github.com/yuorme/tax-visualizer/issues/1065
[i1066]: https://github.com/yuorme/tax-visualizer/issues/1066
[chart]: verification/2026/sources/p849-irs.txt#L90-L103
[salt-law]: verification/2026/sources/p4-fed-usc-164.txt
[correction]: https://www.irs.gov/forms-pubs/correction-to-state-and-local-income-tax-deduction-amount-in-the-2026-form-1040-es
[rates]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[mn-engine]: ../src/us/engine/state/schedules/minnesota.ts#L45
[mn-operator]: ../src/us/engine/state/credits/regions/mw/care.ts#L309-L312
[nd-test]: ../tests/us/p673/north-dakota.test.ts#L90-L105
[i737]: https://github.com/yuorme/tax-visualizer/issues/737
[i741]: https://github.com/yuorme/tax-visualizer/issues/741
[i909]: https://github.com/yuorme/tax-visualizer/issues/909
[decision]: https://github.com/yuorme/tax-visualizer/pull/657#issuecomment-7448008267
[qc-amendment]: verification/22-property-tax-relief/sources/gap-quebec-grant-2021-cap-amendment.txt
[qc-law]: verification/2024/sources/1069-qc-taxation-act-1029-8-61-104.txt
[qc-law-orig]: https://www.publicationsduquebec.gouv.qc.ca/fileadmin/gazette/pdf_encrypte/gaz_entiere/2346-A.pdf#page=53
[or-fix]: verification/2026/sources/p1069-or-2025-booklet-errata.txt
[or-fix-orig]: https://www.oregon.gov/dor/programs/individuals/Documents/Errata%20for%20Full-Year%20Printed%20Booklet%2001-29-2026%20accessible.pdf
