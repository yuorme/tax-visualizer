# When published tax guidance differs from the law

On December 20, 2026, the project adopted a policy for conflicts between statutes and official worksheets,
instructions, calculators or examples. The engine follows the statute. We document the difference here because
incorrect worksheets should be corrected. Copying the error into the calculator would make it harder to spot.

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

## United States (Federal), 2026 — IRC §68 itemized deduction limitation

For high-income itemizers, [26 U.S.C. §68(a)][us-s68] reduces itemized deductions by **2/37** (about 5.4054%),
while the 2026 estimated-tax guidance multiplies by **5.4%**.

**The law.** [26 U.S.C. §68(a)][us-s68] (as amended by Pub. L. 119-21) provides that itemized deductions
"shall be reduced by 2⁄37 of the lesser of" total itemized deductions or pre-§68 taxable income (plus itemized
deductions) exceeding the start of the 37% bracket (`$640,600` single or head of household; `$768,700` joint).

**The published guidance.** [IRS Publication 505 (2026)][us-p505], Chapter 2, Itemized Deductions Limit
Worksheet, line 12 (p. 37; also p. 2 text), directs filers to "Multiply line 11 by 5.4% (0.054)."

**Household impact.** For a single filer with `$700,000` pre-deduction income and `$100,000` of itemized
deductions (`$59,400` above `$640,600`), the statute reduces deductions by `$59,400 × 2/37 = $3,210.81`, whereas
Publication 505 gives `$59,400 × 0.054 = $3,207.60`. That `$3.21` deduction difference adds about **+$1.19** in
federal tax at 37% (scaling linearly with the excess or itemized total).

**Engine and status.** The engine follows the statute (`2/37`), documented in [p4-fed.md][us-p4fed]
([#414][i414], [#422][i422], [PR #457][pr457], [PR #538][pr538]).

## United States (Federal), 2026 — senior single filing threshold

[IRS Publication 4012 (Rev. 10-2026)][us-p4012], Tab A, Chart A ("Who Must File", p. A-2) prints a `$19,800`
filing threshold for single filers aged 65 or older — `$1,650` higher than the statutory sum.

**The law.** Under [Rev. Proc. 2025-32, §4.14][us-rp2532], the 2026 standard deduction for an unmarried
individual is `$16,100` and the additional standard deduction under IRC §63(f) for an unmarried individual aged
65 or older is `$2,050`, giving a filing threshold of **$18,150**.

**The published guidance.** [Publication 4012, Chart A][us-p4012] lists `$16,100` for Single under 65 and
**$19,800** for Single 65 or older (an extra `$1,650`, while Head of Household and Married Filing Jointly rows
match `$24,150 + $2,050 = $26,200` and `$32,200 + $1,650/$3,300 = $33,850/$35,500`).

**Household impact.** A single 65+ filer with gross income from `$18,150` through `$19,799` would appear exempt
from filing under Chart A. In states such as Maryland (Md. Code, Tax–General §§10-805 and 10-809) that eliminate
state and local income tax below the federal filing threshold, using `$19,800` would also zero state and local
tax for those filers.

**Engine and status.** The engine follows [Rev. Proc. 2025-32][us-rp2532] (`$18,150`), documented in
[p612-md-va-gaps.md][md-p612] ([#612][i612], [PR #636][pr636]).

## United States (Federal), 2026 — SALT deduction cap on Form 1040-ES

The Reminders section of [2026 Form 1040-ES][us-1040es] prints the unindexed 2025 state and local tax (SALT)
deduction cap (`$40,000`) and phase-down threshold (`$500,000`), and the IRS stated it will not revise the form.

**The law and IRS correction.** Under IRC §164(b)(6) and the [IRS correction notice][us-saltcorr], for 2026 the
SALT cap is **$40,400** (`$20,200` married filing separately) and phases down above **$505,000** modified AGI
(`$252,500` separate) to a `$10,000` (`$5,000`) floor. The notice states: "The 2026 Form 1040-ES will not be
revised."

**The published form.** [2026 Form 1040-ES][us-1040es] Reminders print: "The overall limit on the deduction for
state and local income, sales, and property taxes has increased to $40,000 ($20,000 if married filing
separately). The overall limit is reduced if your modified adjusted gross income is more than $500,000
($250,000 if married filing separately)."

**Household impact.** An itemizer with `$40,400` or more of SALT loses `$400` of deduction at MAGI up to
`$500,000` and `$1,900` of deduction at `$505,000` MAGI (`$38,500` vs `$40,400` under the 30% phase-down), worth
up to several hundred dollars in federal tax.

**Engine and status.** The engine follows the statute and IRS correction (`$40,400` cap and `$505,000`
threshold), documented in [p4-fed.md][us-p4fed] ([#414][i414], [#422][i422], [PR #457][pr457], [PR #538][pr538]).

## Delaware, 2025–2026 — EITC spouse assignment on combined-separate returns

When married federal joint filers elect Delaware filing status 4 (combined separate), the statute assigns the
state earned income tax credit by tax due, while the form instructions assign it by taxable income.

**The law.** [30 Del. C. §1117(b)][de-law] states that for spouses who file a joint federal return and compute
Delaware tax separately, the credit "may only be used by the spouse with the greater tax otherwise due, computed
without regard to this credit."

**The published guidance.** The [2025 Form PIT-RES instructions][de-inst] (line 34, pp. 8–10; also PIT-RSS line
12), carried to 2026, assign the joint federal EITC to the spouse with the higher **line 23 taxable income**.

**Household impact.** Because line 33 balance subtracts personal and age-60+ credits, the higher-taxable-income
spouse can have the *smaller* balance when only that spouse is 60 or older. With wages of `$20,000` and `$22,000`,
one child, and the higher earner aged 62, the instructions give the higher earner a `$462` offset and the other
spouse owes `$366`. Reading §1117(b) as the line 33 balance gives the lower earner a `$476` offset and the higher
earner owes `$352` — **−$14** annual tax under the line 33 reading.

**Engine and status.** The engine currently follows the PIT-RES instructions (line 23 taxable income), a choice
recorded before the December 20, 2026 statute-over-worksheets policy. Documented in [p414-south-atlantic.md][de-note]
([#587][i587], [PR #629][pr629]).

## Kentucky, 2026 — biweekly withholding worked example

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
[PR #538][pr538]).

## Maryland, 2025–2026 — poverty level credit at the exact threshold

Maryland's poverty level credit statute includes taxpayers whose income *equals* the federal poverty guideline,
but the Form 502 worksheet excludes them at equality.

**The law.** [Md. Code, Tax–General §10-709(a)(3)(i)–(ii)][md-law] defines an eligible low-income taxpayer as one
whose modified federal AGI "does not exceed" and whose earned income "does not exceed" the applicable poverty
income level (`<=`).

**The published guidance.** The [2025 Resident Instruction Booklet][md-book], Instruction 18, State Poverty Level
Credit Worksheet (18B), line 4, directs: "If Line 4 is greater than or equal to Line 3, STOP HERE. You do not
qualify for this credit. If Line 3 is greater than Line 4, continue to Line 5" (strict `<`). Local Worksheet 19C
repeats "If the amount on Line 3 is greater than the amount on Line 4." The 2026 booklet was not yet published
when checked on December 8, 2026.

**Household impact.** For an Allegany County head of household with two adult dependents (3-person 2026 HHS
guideline `$27,320`) and `$27,320` wages, statutory eligibility clears both the `$464` state tax and the `$348`
county tax, cutting annual household tax by **−$812** compared with the worksheet's `$0` credit. In an isolated
one-exemption case at `$15,960` earned income and `$1,000` schedule tax, the statute gives a `$798` state credit
versus `$0` (**−$798**).

**Engine and status.** The engine follows the statute (`<=` on both income tests), documented in
[p612-md-va-gaps.md][md-p612] and [p671.md][md-p671] ([#612][i612], [#645][i645], [#671][i671], [PR #636][pr636],
[PR #670][pr670], [PR #740][pr740]).

## Minnesota, 2026 — alternative minimum tax regular-tax offset

Draft 2026 Schedule M1MT subtracts regular tax *before* nonrefundable credits from tentative AMT, whereas the
statute defines regular tax *after* nonrefundable credits.

**The law.** [Minn. Stat. §290.091, subd. 2(d)][mn-amt-law] defines regular tax for AMT purposes after
subtracting nonrefundable credits (including the Schedule M1MA marriage credit).

**The published guidance.** The [2026 final-draft Schedule M1MT][mn-m1mt] (dated 11/13/26), line 28, enters
"Tax from the table (from line 10 of Form M1)" — regular tax before nonrefundable credits — and line 29 charges
`max(0, line 27 − line 28)`.

**Household impact.** For a joint couple earning `$175,000` and `$125,000` with eight dependents (`$228,668`
taxable, `$15,213` regular tax, `$16,202` tentative AMT, `$527` M1MA marriage credit), draft M1MT gives `$989`
AMT and `$15,675` net state tax (`$15,213 + $989 − $527`). Under §290.091 subd. 2(d), regular tax after the
marriage credit is `$14,686`, yielding `$1,516` AMT and `$16,202` net tax — **+$527** annual tax under the
statute.

**Engine and status.** The engine currently follows draft M1MT line 28 (implemented December 3, 2026 before the
statute-over-worksheets policy, flagged `estimated: true` to recheck against the final 2026 form). Documented in
[p6b.md][us-p6b] ([#495][i495], [PR #519][pr519]).

## Minnesota, 2026 — child and dependent care credit

Draft 2026 Schedule M1CD narrows two statutory rules for newborns and multi-dependent households.

**The law.** [Minn. Stat. §290.067, subd. 2c(a)–(b)][mn-care-law] permits a parent with a child under age one at
year-end to elect a `$3,000` deemed expense in lieu of actual expenses for that child, stating that "The earned
income limitation of section 21(d) of the Internal Revenue Code does not apply to this deemed amount."
[Subd. 1a(b)][mn-care-law] caps eligible expenses at `$3,000` for one qualifying individual or `$6,000` for two
or more qualifying individuals, regardless of whether care was paid for both.

**The published guidance.** The [October 1, 2026 draft Schedule M1CD][mn-m1cd] (p. 4) directs filers to the
birth-year worksheet only if newborn expenses or either parent's earnings are below `$3,000`. Separately, draft
Table 2, column (d) describes *payments* for two people, while line 28 uses the qualifying-person count.

**Household impact.**
- **Birth-year election:** Joint parents earning `$49,000` and `$4,000`, paying `$3,000` for a newborn and
  `$2,500` for an older child, are capped at the `$4,000` lower earner on the draft's ordinary lines (`$800`
  credit at 20%). Electing the statutory deemed newborn amount exempts it from the lower-earner cap, giving
  `($3,000 + $2,500) × 20% = $1,100` — **−$300** annual tax under the statute.
- **Qualifying-person ceiling:** Joint parents earning `$50,000` and `$4,000` with `$3,000` of excluded care
  benefits, a newborn, and a qualifying eight-year-old with `$0` paid get `$0` if capped at one paid person, vs
  `$3,000 × 20% = $600` when the second qualifying child lifts the ceiling to `$6,000` — **−$600** annual tax.

**Engine and status.** The engine follows the statute on both points, with the birth-year worksheet flagged
`estimated: true` pending the final 2026 M1CD. Documented in [p692-midwest-care.md][mn-p692] ([#692][i692],
[PR #709][pr709]).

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

**The published table.** [PIT-TRT, page T-7][nm-trt] (2025, carried to 2026) sets the over-`$100,000` base tax
at **$4,356** (single) and **$4,087** (joint and head of household) plus `4.9%` of excess over `$100,000` — each
`$2` below statutory tax, matching the `$99,900–$100,000` midpoint row (`$99,950`).

**Household impact.** Every filer with taxable income above `$100,000` pays **+$2** more annual tax under the
statutory brackets than under PIT-TRT page T-7 (e.g., `$4,383` vs `$4,381` at `$100,500` single).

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

**Household impact.**
- At `$85,531` and `$45,000` wages with a `$15,000` exempt military pension (both aged 66, `$83,031` ND taxable,
  `$4` table tax), the printed worksheet allows a `$4` credit whereas the statute gives `$0` (**+$4** tax under
  the statute).
- At `$85,375` and `$45,000` wages with `$35,499` mortgage interest, the `$1` credit difference flips the optimal
  standard-versus-itemized election; splitting the same wages `$72,000`/`$58,375` reverses the direction (printed
  worksheet `$0`, statute `$1`). Larger exempt pensions inside the credit range can move tax up to the credit
  cap (`$312` in 2025).

**Engine and status.** The engine evaluates both readings across legal elections and raises coverage gap
[#703][i703] whenever the worksheet and statutory readings produce different applied credits or elections; it
returns a result when both agree. Documented in [p673-nd-seniors.md][nd-p673] and
[p703-nd-retirement.md][nd-p703] ([#673][i673], [#703][i703], [PR #704][pr704], [PR #726][pr726]).

## Oklahoma, 2026 — tax computation worksheet base at $95,000

The 2026 Form 511 tax computation worksheet drops fractional cents from the statutory tax at `$95,000`, reducing
rounded tax by `$1` for joint filers at `$95,000` and for some single filers above `$95,000`.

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

**Household impact.**
- **Single filer:** `$45,000` PA compensation with a `$5,000` traditional 401(k) deferral (`$40,000` federal
  AGI), one qualifying child, and `$3,000` expenses. Statute gives `$3,000 × 22% = $660`; Schedule DC caps at
  `$600` (**−$60** annual tax under the statute).
- **Joint couple:** `$48,000` PA compensation with a `$6,000` deferral (`$42,000` federal AGI), two qualifying
  children, and `$6,000` expenses. Statute gives `$6,000 × 21% = $1,260`; Schedule DC caps at `$1,200` (**−$60**).

**Engine and status.** The engine applies the Schedule DC chart after the statutory formula — an explicit user
decision recorded on [#628][i628] before the December 20, 2026 policy (flagged `estimated: true` pending the
final 2026 form). Documented in [p628-pa.md][pa-note] ([#628][i628], [PR #657][pr657]).

## Canada (Federal), 2023 — basic personal amount minimum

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

## Alberta, 2026 — Alberta Seniors Benefit first-half single taper rate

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

## Halifax (Nova Scotia), 2019–2020 and 2026–2027 — low-income property tax exemption minimum payable

Halifax's 2026/27 Affordable Access Program guide and Table T carry forward the prior year's minimum remaining
tax payable instead of updating the minimums under Administrative Order 10's formula; the 2019/20 guide did the
same.

**The law.** [Administrative Order 10 (AO10)][hfx-ao10], section 6.1, sets the minimum tax payable to the greater
of `$100` and `1%` of the income band's midpoint, rounded to `$10`. For the 2026/27 income bands (`$0–$39,000`
through `$54,001–$59,000`), that gives **$200 / $420 / $470 / $520 / $570**. For the 2019/20 bands (`$0–$22,000`
through `$31,001–$34,000`), half-up rounding gives **$110 / $240 / $270 / $300 / $330**.

**The published guides.** The [2026/27 Affordable Access Guidebook][hfx-guide26] (p. 5) and official Table T
image print **$170 / $350 / $390 / $430 / $470** — unchanged from 2025/26 — and also use the parenthetical
"deducted from rebate" even though AO10 floors the remaining bill rather than subtracting the floor from every
maximum. Likewise, the 2019/20 Table T repeated 2018/19's `$230 / $260 / $290 / $320` for bands 2–5. (In 2024/25,
Table T also misprinted band 5's lower bound as `$40,001` instead of `$44,001`, overlapping band 4.)

**Household impact.** In 2026/27, a Band 1 homeowner with a `$1,300` bill receives `$1,100` relief under AO10's
`$200` floor versus `$1,130` under the guide's `$170` floor (**+$30** annual tax under AO10; up to **+$100** in
Band 5 where `$570` vs `$470`). In 2019/20, `$24,000` income on a `$300` bill gives `$60` relief under AO10
versus `$70` under the guide (**+$10**).

**Engine and status.** The engine stores both `orderFloor` (AO10) and `tableFloor` (guide), uses AO10's
remaining-tax formula, and marks low-bill households where the two floors disagree as `incomplete` with both
awards reported rather than presenting a conflicted award as exact. Documented in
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

## Manitoba, 2019–2026 — 55 PLUS junior component terminal band

Manitoba's 55 PLUS regulation conflicts with itself: its 2008 amendment extended the section 4 payment tables by
one income band without raising the eligibility ceiling in section 2(1).

**The conflicting official sources.**
- [Current regulation, s. 2(1)][mb-55-reg] caps junior-component eligibility at **$9,722.40** (single) and
  **$16,207.20** (couple).
- [M.R. 129/2008][mb-55-129] replaced section 4's payment tables so the last paid band runs through **$9,746.40**
  (single) and **$16,255.20** (couple), without amending section 2(1). The active
  [Manitoba government 55 PLUS page][mb-55-web] also states the higher `$9,746.40` / `$16,255.20` ceilings.

**Household impact.** Inside the disputed final band (`$9,722.41–$9,746.40` single; `$16,207.21–$16,255.20`
couple), section 4 and the government page pay **$55.60/year** (single) or **$52/year per eligible adult**
(**$104/year** for a two-senior couple), whereas strict section 2(1) pays `$0`.

**Engine and status.** The engine pays the final band through `$9,746.40` / `$16,255.20` (following section 4 and
active administration) and flags the boundary `estimated: true` because section 2(1) conflicts. Documented in
[evidence-mb-phase2.md][mb-p2], [21-provincial-supplements.md][ca-21], and [196-history/MB.md][mb-196]
([#21][i21], [#196][i196], [#220][i220], [PR #217][pr217], [PR #294][pr294], [PR #338][pr338]).

## Newfoundland and Labrador, 2023 — Seniors' Benefit income cutoff

CRA's 2023 GST/HST credit guide printed the raised `$1,516` Seniors' Benefit maximum alongside the previous
year's income cutoff.

**The law.** [NLR 34/23][nl-reg34] raises the Seniors' Benefit maximum to `$1,516` from July 1, 2023 while
retaining the `$29,402` threshold and `11.66%` taper rate. The exact zero is
`$29,402 + $1,516 / 0.1166 = $42,403.72` (whole-dollar cutoff **$42,404**, confirmed by RC4210-24 and the
November 2023 Seniors' Advocate report).

**The published guide.** [CRA Guide RC4210-23][nl-rc23], page 8, prints the new `$1,516` maximum alongside the
stale **$41,787** cutoff (which belonged to the earlier `$1,444` maximum).

**Household impact.** At `$41,787` adjusted family net income, the enacted formula still pays
`$1,516 − 0.1166 × ($41,787 − $29,402) =` **$71.91**, whereas treating `$41,787` as zero would pay `$0`.

**Engine and status.** The engine uses the enacted maximum, threshold, and taper rate (`$1,516`, `$29,402`,
`11.66%`). Documented in [196-history/NL.md][nl-196] ([#196][i196], [#220][i220], [PR #312][pr312],
[PR #338][pr338]).

## Nunavut, 2025–2026 — Senior Citizen Supplementary Benefit rate and age range

Nunavut's consolidated regulation on the official legislative website still lists `$200/month`, while the
territory administers `$300/month`, and its grants policy manual prints an Allowance age range of `60–84`.

**The conflicting official sources.**
- The [2015 consolidated Senior Citizens Benefits Regulations][nu-reg] linked from nunavutlegislation.ca states a
  rate of **$200/month** (`$2,400/year`) with no later rate amendment linked on that entry.
- The active [Nunavut SCSB program page][nu-web] and the [2023–24 official report][nu-rep] (plus the 2021–22
  Poverty Reduction Annual Report) state **$300/month** (`$3,600/year`), paid with federal OAS/GIS or Allowance.
- Separately, the Department of Family Services [Grants and Contributions Policy][nu-pol] (Schedule A-11, p. 23,
  revised August 10, 2023) prints the Allowance age range as **"60–84"** — an apparent typo for federal
  Allowance ages `60–64`.

**Household impact.** The `$200` versus `$300` monthly rate is **$1,200/year** per eligible adult (`$2,400/year`
for an eligible couple).

**Engine and status.** The engine uses the administered `$300/month` rate (noting that the authorizing regulatory
amendment remains unlocated) and follows federal Allowance ages (`60–64`), rejecting the `60–84` typo. Documented
in [21-provincial-supplements.md][ca-21], [territories.md][nu-terr], and [196-history/NU.md][nu-196]
([#21][i21], [#196][i196], [#220][i220], [PR #217][pr217], [PR #338][pr338]).

## Quebec, 2019 — senior municipal tax increase grant carryover cap

The 2019 Revenu Québec claim form prints an unqualified `$500` maximum on preceding-roll carryovers, whereas the
statute limits that `$500` cap to preceding rolls ending in 2016.

**The law.** The [Act respecting municipal taxation, s. 210.7][qc-2017] (final paragraph, enacted by 2017 c. 1,
s. 44) deems the preceding-roll carryover `E` to be `$500` when it exceeds `$500` **only if the preceding
assessment roll ends in 2016**.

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

**The earlier bulletin formula.** [Information Bulletin 2022-7][qc-b22] (December 8, 2022, s. 1, p. 4) introduces
annual revaluation of the reduction rate as `100 × 4,000 / (119,350 − coupleThreshold)`, **rounded down** to
`0.01` percentage point. Substituting 2024's `$44,015` couple threshold yields `5.309617...%`, which rounds down
to **5.30%**.

**The published 2024 filing materials.** The [2024 Parameters of the Personal Income Tax System][qc-p24] (Table
3, p. 10), final [2024 Form TP-1029.SA][qc-a24] (p. 2), and 2024 TP-1 Guide (p. 78) all publish **5.31%**.

**Household impact.** The `0.01` percentage-point difference reduces the credit by `$0.01` per `$100` of family
income above the threshold (`$27,065` single; `$44,015` couple) — up to **$7.53** for a couple near the
`$119,350` cutoff (or **$3.77** for a single near `$64,730`).

**Engine and status.** The engine uses the final published filing rate (**5.31%**) and records the unresolved
derivation discrepancy against the 2022 bulletin. Documented in [196-history/QC.md][qc-196] ([#196][i196],
[#220][i220], [PR #304][pr304], [PR #338][pr338]).

## Template for future entries

- **Jurisdiction and tax year** — name the program, form and line in the heading.
- **Law** — cite the governing section and explain the calculation.
- **Published guidance** — link the dated instructions, worksheet, calculator or example and identify the difference.
- **Household examples** — state the assumptions and cite the inputs. Include a small table with income,
  statutory result, published result and signed annual household tax change (statute minus published).
- **Engine** — describe the rule implemented and link the tests or verification notes.
- **Status** — record the date, tracking issue, whether the agency was notified and any response or correction.

## Candidates to verify

These items appeared in retros or verification notes but lack either final-year forms, complete official
citations, or independent confirmation of household impact:

- **Arkansas, 2026 — Form AR1000ES cliff at $100,000** ([p414-south-central.md][ok-note], [p6b.md][us-p6b]):
  the estimated-tax voucher produces `$3,621.73` at `$99,999` and drops to `$3,618` at `$100,000`; verify against
  the final 2026 Form AR1000F booklet when published.
- **Maryland, 2025 — State and Anne Arundel tax table misprinted upper bound** ([p612-md-va-gaps.md][md-p612],
  [2025 tables][md-tables]): both tables print `35,950` to `21,000` (instead of `36,000`) while printing the
  correct midpoint tax (`$1,656` state, `$971` Anne Arundel); check whether the final 2026 booklet fixes it.
- **Minnesota, 2026 — draft Form M1 rounded cumulative bracket bases and MFS typo** ([p6c-mw.md][mn-p6c],
  [p6b.md][us-p6b], [draft M1 book][mn-book]): draft page 39 rounds cumulative bracket bases to cents
  (`$1,782.09` single vs `$1,782.085`; `$23,789.82` joint vs `$23,789.815`), shifting rounded whole-dollar tax
  by `$1` at half-dollar ties (`$5,649` vs `$5,648` at `$90,169` single; `$23,877` vs `$23,876` and `$545` vs
  `$544` marriage credit at `$338,810` joint), and transposes `$96,740` to `$96,470` in the MFS schedule; verify
  against the final 2026 M1 instructions.
- **Ohio, 2026 — motor fuel tax holiday press release unit typo** ([p414-midwest.md][oh-note],
  [oh-gas extract][oh-gas]): the October 2, 2026 announcement printed `0.0001 cent` per gallon instead of
  `$0.0001` (`0.01 cent`); the consumer guidance extract is a paraphrase without cached original bytes.
- **Oregon, 2025/2026 — Kids Credit printed booklet errata** ([p6a-w.md][or-p6a], [p6c-w.md][or-p6c]): notes
  cite Oregon DOR's January 29, 2026 *Errata for Full-Year Printed Booklet*, page 2, but the original misprinted
  booklet text and errata are not cached in the repository.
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
- **Newfoundland and Labrador, 2020 and 2023 — fuel tax effective date and $2 payment suppression**
  ([236-fuel-history/NL.md][nl-236], [196-history/NL.md][nl-196]): S.N.L. 2020 c. 22 s. 1 received Royal Assent
  November 5, 2020 while Finance's bulletin places the `$0.145/L` rate on November 7, 2020; separately, official
  sources disagree on whether the `$2` Seniors' Benefit suppression threshold is annual or quarterly.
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
[mn-amt-law]: https://www.revisor.mn.gov/statutes/2026/cite/290.091#stat.290.091.2
[mn-m1mt]: verification/2026/sources/p4-mw-mn-amt.txt
[mn-care-law]: verification/2026/sources/p669-mn-care-law.txt
[mn-m1cd]: https://www.revenue.state.mn.us/sites/default/files/2026-10/m1cd-26.pdf#page=4
[mn-book]: verification/2026/sources/p4-mw-mn-book.txt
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
[oh-gas]: verification/2026/sources/p4-mw-oh-gas-holiday.txt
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
[nl-236]: verification/236-fuel-history/NL.md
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
[i495]: https://github.com/yuorme/tax-visualizer/issues/495
[i587]: https://github.com/yuorme/tax-visualizer/issues/587
[i612]: https://github.com/yuorme/tax-visualizer/issues/612
[i624]: https://github.com/yuorme/tax-visualizer/issues/624
[i628]: https://github.com/yuorme/tax-visualizer/issues/628
[i645]: https://github.com/yuorme/tax-visualizer/issues/645
[i671]: https://github.com/yuorme/tax-visualizer/issues/671
[i673]: https://github.com/yuorme/tax-visualizer/issues/673
[i692]: https://github.com/yuorme/tax-visualizer/issues/692
[i703]: https://github.com/yuorme/tax-visualizer/issues/703
[i801]: https://github.com/yuorme/tax-visualizer/issues/801
[pr217]: https://github.com/yuorme/tax-visualizer/pull/217
[pr229]: https://github.com/yuorme/tax-visualizer/pull/229
[pr230]: https://github.com/yuorme/tax-visualizer/pull/230
[pr234]: https://github.com/yuorme/tax-visualizer/pull/234
[pr294]: https://github.com/yuorme/tax-visualizer/pull/294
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
[pr657]: https://github.com/yuorme/tax-visualizer/pull/657
[pr670]: https://github.com/yuorme/tax-visualizer/pull/670
[pr704]: https://github.com/yuorme/tax-visualizer/pull/704
[pr709]: https://github.com/yuorme/tax-visualizer/pull/709
[pr726]: https://github.com/yuorme/tax-visualizer/pull/726
[pr740]: https://github.com/yuorme/tax-visualizer/pull/740
[pr802]: https://github.com/yuorme/tax-visualizer/pull/802
