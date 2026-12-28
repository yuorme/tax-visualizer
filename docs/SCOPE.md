# What the model covers

"Included" describes the model as built, for the 2026 tax year and the historical years back to 2019. "Decided,
not built yet" records scope choices that roadmap items will implement. Open questions are listed at the end.

The calculator aims to be a quick, see-what-you-get estimate of a household's yearly tax burden, not a
line-by-line tax return. Simpler and slightly less precise is acceptable where it keeps the inputs easy.

See [published guidance and the law](published-vs-law.md) for differences that affect household tax.

For 2026 the four senior launch households have verified renter and owner totals in AK, CO, FL, MT, NH, NV, SD,
TN, TX, UT, WA and WY. Owners use disclosed representative parcels. Other households can enter their net bill.
Juneau and South Dakota use prior claim facts for sales rebates.
Texas assumes zero additional relief on an entered gross property bill of $15 or less. Colorado, Montana and
Utah compare pension classifications across deduction elections. Colorado and Utah also price small gross bills.
Montana compares the final bill with its 2EC offset and uses actual refund receipts when material.
Colorado and Utah check prior claims independently of current tenure. Utah tests survivor status at claim filing.
[First nine states](verification/2026/us/p771.md) · [CO, MT and UT worksheets](verification/2026/us/p801.md) ·
[Additional household inputs](https://github.com/yuorme/tax-visualizer/issues/794)

California and Oregon cover the four 2026 senior profiles in both tenures. Personal returns check
California rental eligibility and Oregon disability certification separately from the launch assumptions.
[California and Oregon worksheets](verification/2026/us/p841.md)

Georgia, North Carolina and South Carolina cover the four 2026 senior profiles in both tenures.
Personal estimates check pension types, Georgia disability eligibility and net property bills together.
[Georgia and Carolinas worksheets](verification/2026/us/p843.md)

US senior wage-household returns also cover federal, Indiana and North Dakota tax for 2026.
North Dakota covers wages, classified taxable pensions, Social Security (ND-1 line 15), and Railroad Tier 1
equivalent benefits (ND-1 line 8). In Retirement → Advanced, each recipient can confirm zero ND exclusions or enter
eligible railroad, peace-officer and military pension amounts. The working-senior launch profile assumes an ordinary
private pension. Marriage-credit differences between the printed worksheet and NDCC
§57-38-01.28(4)(a) remain [tracked for final 2026 forms](https://github.com/yuorme/tax-visualizer/issues/703).
[ND pension worksheet](verification/2026/us/p739.md) ·
[Federal and Indiana](verification/2026/us/p672-seniors.md) ·
[North Dakota seniors](verification/2026/us/p673-nd-seniors.md) ·
[North Dakota retirement](verification/2026/us/p703-nd-retirement.md)

## US launch scope

Compare all 50 states with the provinces. DC has no number. Launch profiles include
single, MFJ and head of household; with and without children; child and dependent care credit; seniors; Social
Security and pensions; renters and owners; low income with EITC; high income with itemized deductions. Married filing
separately is post-launch, tracked in milestone "18 · US married filing separately (backlog)".

For federal Schedule A we assume ordinary withholding covers state income tax after nonrefundable credits
and before refundable credits. Arkansas keeps its estimate after both kinds of credits. The Arkansas
work moved to [#1166](https://github.com/yuorme/tax-visualizer/issues/1166). The estimate assumes no
additional prior-year recovery income. An actual DC payment overrides the estimate.
[Payment convention and calculations](verification/2026/us/p1151.md)

The [owner’s decision of 25 December 2026](https://github.com/yuorme/tax-visualizer/issues/1227)
allows US-only PRs an error of up to 0.1% of ordinary household income, with a $15 floor ($75 on $75,000).
This follows [Canada’s approach](#how-scope-is-decided). Shared, mixed and Canadian PRs keep step 7’s $2 rounding test.
Combine errors in signed annual tax for identical inputs, jurisdiction and year. A $9 refund shown as $9 owed
is an $18 error. Compare launch totals with independent worksheets or tables and a pinned PolicyEngine run
where it models the tax. Verify other components independently.

Every published state shows a total at home and away. Entered answers win, including zero. For a blank, use the
usual answer or a typical property bill without separate approval. Mark it as assumed beside the total and link
the control that changes it. With no control, say what isn't covered. Never silently omit a tax. If the state's
income tax cannot be calculated at all, leave the state blank and explain why.

For [Oregon’s care credit](verification/2026/us/p1266.md), ask about a blank custody answer only
when membership is unresolved and the answer can change the credit or allow a total. There is no
usual custody answer. Show every saved answer with Reset while the child remains in the household
and Oregon is the home or comparison, even if the answer no longer affects the total.

Examples of assumptions include [Oregon hours](verification/2026/us/p736-or.md#full-time-assumption) and
[Ohio retirement claims](verification/2026/us/p664-oh.md#blank-prior-credit). The errors below are examples,
including stress cases, not upper bounds.

| Question | Assumed answer | Tax if wrong |
| --- | --- | --- |
| VA disability pay | $0 per adult | $2,300 high |
| WV surviving spouse | None | $458 high |
| WV permanent disability | No | $733 high |
| HI N-172 disability | No | $1,289 high |
| OR severe disability | No | $526 high |
| MN renter disability | No | $1,250 high |
| NE Form 7203 | No reservation | $4,000 high for two children |
| NJ rental subject to property tax | Yes | $2,095 low with six young children |
| CA renter’s credit after income and rent tests | Eligible | $120 low joint or head of household, $60 low single |
| OH prior lump sum **distribution** credit | No claim if neither adult elects a lump sum this year | $50 low per return |

See the [worked examples and Ohio history limits](verification/2026/us/p1153.md#ohio-distribution-history).

Publication: `npm run verify:publication` computes the launch profiles in `data/us/2026/publication/profiles.yaml`
for each jurisdiction and records the result in `status.yaml` beside it; a Node test fails CI when that file is stale.
A jurisdiction is published only when every profile is complete and sign-consistent as home and as a column, every
amount cites known source IDs, every editor entry reaches the estimate with its exact value, the editor can enter
every launch input, and the acceptance comparisons above exist (#736). Source IDs prove citation, not amounts.
[Check and current results](verification/2026/us/p10.md)

## Not covered in the US

Your total may be off by more than the usual limit if any of these apply to you.

- You married, separated, moved or had a death in the household during the year.
- You were widowed and remarried in the same year.
- Social Security repayments that a visitor's entries only imply.
- Your tax depends on a special certificate, a past-year election or a similar unusual circumstance.
- A student pays over half their own support. The [other dependent credit](https://github.com/yuorme/tax-visualizer/issues/576) can make tax $500 too low.
- You live in New York City and enter a city rate by hand. You could miss [about $466 in child care credit](https://github.com/yuorme/tax-visualizer/issues/700).
- In Maryland the lower earner paid for child care. The [refund can be about $57 too high](https://github.com/yuorme/tax-visualizer/issues/984).
- In Massachusetts your spouse needed care during the year but recovered before December 31. [Tax can be about $440 too low](https://github.com/yuorme/tax-visualizer/issues/707).
- In Ohio you qualify to deduct your after-tax health premiums in full. The [$89.14 overestimate](verification/2026/us/p664-oh.md#medical-worksheet) on [$3,000 of premiums](https://github.com/yuorme/tax-visualizer/issues/1082) assumes neither your employer nor your spouse’s offered a subsidized plan you could join, and you were ineligible for Medicare Part A even if you applied.
- Your child lived with you for six whole months but over half the nights. You could miss [about $1,050 in care credit](https://github.com/yuorme/tax-visualizer/issues/679).

List these limits beside affected totals. Rare cases never block a US PR or get a new question.

## One file for each country

Decided by the owner on 25 December 2026, replacing the single self-contained page: "only load each country when it's
needed and break this into two files" ([#1218](https://github.com/yuorme/tax-visualizer/issues/1218)).

- `index.html` has the shared page and Canada. `us-<hash>.js` has the US form, chart, California pair card, calculator
  and data. A Canadian visit never downloads it. A US link asks for it before the rest of the page arrives.
- The two files work from any one folder, also offline from disk. The script's name follows its contents and is
  written in the script too. The page checks that name, so it only runs the script it was built with. With another
  build's script, or in a tab left open across a new version, it asks for a reload.
- The build fails if `index.html` or the worker inside it picks up US code or a library. CI limits the compressed
  size of each file and checks the script against its name (`scripts/check-size.mjs`).
- Canada stays in `index.html`, and the US data isn't split by region.

## Included

**US District of Columbia, 2026.** The engine models D-40 and Schedule H for senior wage households.
The page shows no DC total. The credit uses the eligible owner of record or rent payer. A final DC lease can
follow earlier DC ownership.
[Worked DC returns and remaining claim facts](verification/2026/us/p683-dc-schedule-h.md) ·
[Working-age renters and the rental answer](verification/2026/us/p928-dc-renters.md)

**Income, per adult**
- Employment income: pays CPP/QPP, EI, QPIP and the territorial payroll tax; gets the Canada employment amount
  (and Yukon's), the CPP/EI credits, Quebec's deduction for workers and Ontario's LIFT credit; and is the working
  income for the Canada Workers Benefit (phase-in and secondary earner exemption), Quebec's work premium and the
  working-income parts of the Alberta Child and Family Benefit and New Brunswick's child benefit.
- Self-employment (2019–2026, #14 and #237): optional net business profit per adult, after business expenses.
  Both CPP/QPP shares and second additional contributions share ceilings with employment. The employer base
  share and both enhanced shares are deducted; one base share earns a credit. No EI opt-in, employment amount,
  LIFT phase-in or territorial wage tax on profit. Quebec charges self-employed QPIP on the remaining insurable
  earnings ceiling, with its deduction and federal credit. Profit counts for CWB, Quebec's work premium,
  Quebec's worker deduction, AB/NB child working-income components, and the illustrative RRSP shortcut.
  Business is wholly in the compared province; losses and multi-province allocation are unsupported.
  The first CPP/QPP enhancement phases in over 2019–2023; the second contribution band starts in 2024.
  Before 2024 QPP has no upper-age cessation or retirement stop election; from 2024 its mandatory stop
  follows the year turning 72. Historical business payroll timing is verified separately; age-aware personal
  tax and the retirement UI retain their separate coverage limits below. Quebec HSF includes ordinary business
  profit after its allowed payroll deductions in 2019–2026.
  Unsupported years reject even an explicit zero; omitted inputs preserve historical results.
  Each adult enters profit in the Other income topic; saved scenarios and versioned links retain it separately
  from employment. Empty means omitted; explicit zero stays zero. Malformed amounts are ignored on restore.
  Unsupported selected years retain the input but exclude profit with a visible notice, like retirement inputs.
  History omits years without self-employment data in both modes and retains the retirement entry-age guard.
  The contribution tooltip uses the engine's credit/deduction breakdown; the ledger shows the business marginal.
  A positive-profit, zero-wage employee CPP election is retained but not applied, with a visible notice;
  ordinary business contributions and mandatory age limits apply. The history tooltip also states this limitation.
  See the [input contract, evidence and golden map](verification/14-self-employment.md) and
  [historical verification](verification/237-history/README.md).
- Interest, rental and other income: taxed at the same rates and counted in net income and family net income for
  every benefit, credit, clawback and the Ontario Health Premium, but none of the employment-only treatment above,
  and no RRSP room. Legacy pensions in this field remain ordinary income. The 2019–2026 engine now accepts
  separately typed retirement receipts for pension credits through the per-adult Retirement income controls (#17).
  Move receipts out of other income when using those fields; do not copy them. For 2019–2026, Quebec's
  Health Services Fund contribution applies per
  person to subject non-employment income, including taxable gains and actual dividends. Other income is assumed
  subject: OAS, taxable support receipts and other Schedule F exclusions entered there cannot be identified.
  RRSP, FHSA and federal childcare deductions do not reduce this base. Unclassified other deductions are not
  subtracted; eligible carrying charges and deductible support need separate classification and remain
  unsupported. The 2019–2026 provincial pension election adjusts this base separately from the federal one.
  Business payroll deductions are classified separately:
  Schedule R line 26 and Work Chart 445 / Schedule U business deductions reduce the business-inclusive base.
  Ignoring an eligible claim can overstate this contribution; leaving
  RRSP/FHSA out is correct. In 2019, full TP-1 line 248 also deducts employee enhanced QPP; the later program
  excludes it. Ordinary employee QPIP is never deductible here.
  For 20,000 pension plus an illustrative 9,000 OAS entered together, this contribution is 90 too high;
  OAS alone or income on the 150 plateau can produce no error. The contribution base is an explicit allow-list:
  #18's engine keeps its separate OAS input out while retaining it for income tax, and includes separately
  entered CPP/QPP benefits in this base through the per-adult Retirement income controls. Business allocation
  outside Quebec
  (guide line 446 / TP-22)
  and restricted line 297 deductions are not modelled. Retroactive-payment/support-repayment averaging
  (box 404 / TP-766.2) is also unsupported in every year. See [Schedule F audit](verification/91-qc-health-fund.md)
  and [2019–2024 verification](verification/240-history/README.md). Historical coverage includes business profit
  and legacy pension receipts in `oth`; typed retirement receipts retain their own years of coverage.
  The 2026 rate and thresholds are published by Finances Québec; caps, the second-column base and income rules
  provisionally continue 2025 Schedule F (`estimated: true`). All 2019–2025 HSF parameters are published.

- Investment income can be entered as exact amounts (Manual) or estimated from a portfolio (Portfolio), per adult.
  Portfolio takes the value of non-registered holdings, an asset mix and one average yield, and only produces the
  engine's existing inputs: Canadian stocks give eligible dividends, U.S. and international stocks foreign dividends,
  and bonds interest added to other income, so Other income keeps a separate amount in Portfolio for taking that
  interest out without changing the Manual amount. A mix that doesn't total 100% is scaled. Capital gains stay one input
  shared by both views, with no assumed share realized. Non-eligible dividends exist only in Manual and count as zero
  in Portfolio. Each view keeps its inputs, and only the selected one counts. A quick estimate, not matching tax slips.

**Income tax (federal and every province and territory)**
- Brackets, basic personal amounts (including the federal, Yukon and Manitoba phase-outs), spouse or common-law
  partner amount, eligible dependant amount for single parents, Canada employment amount, credits for base
  CPP/QPP and EI/QPIP.
- Dividend gross-up and dividend tax credits; 50% inclusion of net capital gains; foreign tax credit for tax
  withheld on foreign dividends.
- Quebec couples transfer unused credits through TP-1 line 431 in **2019–2026**, with or without age or
  retirement inputs (#205). Negative line 430 includes unused BPA and dividend credits; BPA is transferred once,
  and the recipient cannot reduce line 432 below zero. The personal-credit switch also disables this transfer.
  The spouse-savings explanation includes the Quebec transfer actually used by either adult.
  This correction needs no historical senior parameters; #196 separately extends age and pension inputs to
  2019–2026. See [rule confirmation, calculations and golden changes](verification/205-qc-line-431.md).
- Annual deductions claimed per adult, itemized as RRSP, FHSA and other deductions; each reduces net income.
  Account room and contribution history are not calculated: the RRSP shortcut estimates room from employment
  income and supported business profit and is not a verified maximum. FHSA claims may include deferred claims.
- Federal childcare expense deduction (2019–2026); see Childcare below.
- Province-specific: Ontario surtax, Ontario tax reduction and LIFT credit, BC tax reduction, low-income
  reductions in Newfoundland and Labrador, New Brunswick, PEI and Nova Scotia, Saskatchewan's child amount,
  PEI's, Nova Scotia's and Nunavut's credits for children under 6, Quebec abatement, Quebec deduction for workers and
  amount for a person living alone.
- For 2019–2026, each child amount and family reduction uses its own spouse claimant rule. SK and NU transfer
  unused child bases; NS and PE do not. NB/NL/PE transfer unused family reductions; NS does not. Eligible tied
  child claimants and discretionary reduction elections minimize household tax. The 2019–2025 rules are verified;
  2026 provisionally continues them. See [claimant rules](verification/92-claimant-rules.md) and the
  [historical verification](verification/241-history/README.md).
- Manitoba family tax benefit correction for 2025–2026 (#145):
  ordinary basic, claimed spouse/eligible-dependant and qualifying-child bases, reduced by individual net income
  and limited to non-refundable capacity. Age 18 represents eligible-parent status earlier in the year under
  s. 4.6(16.1)(b), following MB428-A's birth-year band; age alone is not entitlement. Eligible-dependant children
  are excluded. The higher-net-income spouse claims children; at equality, the model interprets the Act's silence
  as allowing either spouse and minimizes household tax, following #92. For unrelated adults, the higher-income
  adult is assumed to be the eligible parent; at equality, the model elects the eligible claimant giving the
  lower household tax under Manitoba s. 4.6(16.2)(b). Eligibility is assumed; competing outside-household claims
  are assumed absent.
  The #17/#196 engine adds own-age and transfer-qualified spouse-age terms before the same reduction for 2019–2026.
  Spouse age alone does not qualify. Disability remains unsupported. The historical ordinary family benefit
  and senior terms are covered. See [audit](verification/145-manitoba-family-benefit.md).

- Age and pension credits for **2019–2026** (#17, #196): federal and all thirteen
  jurisdictions, separate unused spouse credit transfers, Saskatchewan's supplementary senior amount,
  Manitoba family-benefit senior terms, Nova Scotia's separate age credit and PE's senior reduction terms.
  Quebec uses one age/living-alone/retirement pool with one family-income taper, then the general unused-credit
  transfer. Federal and Quebec pension eligibility are independent. Year-end `age` retains the boundaries needed
  for later 60–64, 65–74 and 75+ rules; the existing payroll contract also requires `birthMonth` with age.
  Typed retained domestic receipts are RPP lifetime pensions, RRIF/LIF, RRSP annuities and ordinary RRSP withdrawals.
  Only RRIF/annuity inputs accept eligible-survivor status. Historical credits use final filing rules.
  NS uses independently floored net-income and taxable-income age components in 2019–2024. Quebec converts
  its pool at 15% through 2022 and 14% from 2023. Pension splitting also covers 2019–2026 (#258).
  Published 2026 amounts use provisional 2025 filing formulas.
  Living-alone eligibility keeps the existing one-adult dwelling assumption; adult-student single-parent additions,
  rollovers, special/foreign pension slips, partial-year residence and Schedule B transfer deductions remain
  unsupported.
  Per-adult Retirement income rows retain type, annual amount and eligible-survivor status in saved states and URLs.
  The existing birth-year/month controls supply year-end age; incomplete dates do not apply age inputs. A receipt
  needing age is retained but excluded until both date fields are complete or eligible-survivor status is asserted.
  All installed years accept typed receipts and age/pension credits. Nominal and real history preserve
  receipt categories, eligible-survivor status and per-year ages; the basis and tooltip state credit coverage.
  No existing Other income is moved automatically, including legacy pensions.
  Tooltips explain double counting, receipt eligibility, age assumptions and the unmodelled RRIF minimums,
  OAS/CPP deferral and residency rules. #18 adds full resident OAS below; GIS, CPP entitlement estimates and a
  complete senior tax burden are not implied.
  #91's unclassified `oth`
  exclusions/deductions remain as described above; the four supported receipts are subject to the Health Services Fund.
  Alberta supplemental-credit sizing (#147) remains outside this change.
  See [verification](verification/17-senior-credits.md) and the [historical audit](verification/196-history/README.md).

- OAS and CPP/QPP retirement income, **2019–2026** (#18, #199): per-adult opt-in `oas` calculates full
  resident OAS from published quarterly monthly amounts; `cppQpp` accepts annual gross retirement receipts.
  Both are additional cash and taxable income, so move any matching amounts out of `oth`, never copy them.
  Omitted inputs preserve legacy results; age alone does not opt in. OAS requires year-end age and birth month.
  Receipts begin the month after turning 65; from July 2022, the higher 75+ amount starts after the 75th birthday.
  Birthdays are resolved by month with no day-level exceptions. Full-year residence and commencement at 65
  are assumed; deferral, partial OAS, arrears and prior benefit overpayments remain unsupported.
  Current-year recovery is 15% above that year's threshold, capped at actual modelled OAS receipts plus any
  GIS/Allowance enabled under #19. It is deducted
  from net income and added once to federal liability after credits and Quebec abatement. Quebec imports the
  federal deduction even when federal childcare changes it. Income-tested credits use the resulting net income.
  T778's lower-income comparison and Ontario CARE instead use income before childcare and recovery deductions,
  as their forms require. CARE's add-back does not change CCB or Quebec childcare family income.
  OAS is not a refundable credit; recovery withholding based on earlier returns is unknown, not a second charge.
  Neither receipt earns employment or pension-income credits, RRSP room, or changes payroll elections.
  Published 2026 amounts and thresholds use provisional 2025 filing mechanics. All installed years accept these inputs.
  Per-adult controls sit with #17's Retirement income receipts;
  the existing birth-year/month controls supply OAS age. Incomplete dates retain the opt-in but exclude OAS until
  complete; CPP/QPP amounts need no age. Tooltips explain coverage, birthday timing, recovery versus withholding,
  deferral/residency assumptions and avoiding duplicate Other income. The ledger identifies gross OAS, CPP/QPP,
  the recovery deduction already included in deductions, and recovery added once to federal tax. URL and saved-state
  migration preserve omission, explicit false and zero, and never move legacy Other income or infer benefits from age.
  Nominal and real history cover all installed years, subject to the other active inputs' coverage. Real history
  scales entered CPP/QPP; OAS and one-time payments use each year's published data and eligibility.
  Separate programs award the 2020 tax-free $300 OAS payment to June pensioners (65th birthdays through May),
  and the 2021 taxable $500 grant to June pensioners who are 75 by June 2022 (including year-end age 74 with
  January–June birthdays). The grant increases income and recovery income, but never the repayment cap.
  The tax-free payment is a cash benefit, outside net/taxable income and the repayment cap. The ledger identifies
  both. Do not also enter the grant in Other income. CRB repayments remain unsupported in 2020–2021.
  A visible notice on 2020–2023 OAS results identifies excluded temporary senior payments and provincial top-ups.
  The separate GIS/Allowance payment is implemented by #203 below, without duplicating the OAS portion.
  GIS (#19), splitting (#20) and seniors' supplements (#21) are covered elsewhere.
  See [verification and rule coverage](verification/18-oas-cpp.md) and
  [historical calculations](verification/199-history/README.md).

- Automatic pension income splitting, **2019–2026, all thirteen jurisdictions** (#20, #258): couples with typed
  eligible pension receipts get a separate election for each province, with zero and both transfer directions
  considered. The objective includes every modelled benefit, OAS recovery, supplement and property relief;
  results never exceed the no-election result. Federal RPP lifetime pensions qualify at any age; RRIF/LIF
  and RRSP annuities require age 65 or eligible survivor status. OAS, CPP/QPP and ordinary RRSP withdrawals
  are excluded federally. The recipient's pension credit is checked separately. Quebec elects independently,
  requires a transferor 65+, and includes ordinary RRSP withdrawals. Each election is capped at 50%.
  Income and credits move for filing purposes; pension cash stays with its original payee. Pension withholding
  is outside the annual-liability model. The ledger identifies the household transfer, direction and share,
  including Quebec's separate election, with eligibility and coverage in tooltips. No new input or saved-state
  field is needed. Alberta's supplemental-credit re-sizing remains below the scope threshold.
  See [sources, search design, calculations and runtime](verification/20-pension-splitting.md) and
  [historical forms and calculations](verification/258-pension-splitting-history.md).

- GIS and the spouse's Allowance, **2019–2026, all thirteen jurisdictions** (#19, #203): explicit
  per-adult `gis` and `allowance` opt-ins preserve all existing scenarios when omitted. GIS requires actual
  modelled OAS receipts; OAS off means zero GIS. Single (including separated/divorced/widowed) and married or
  common-law categories distinguish a spouse receiving OAS, the Allowance, or neither. The Allowance starts
  after the 60th birthday and ends after the 65th birthday; its income taper and protected older-spouse GIS
  are calculated together. Monthly receipts use each quarter's rates, summed over the calendar year.
  Full Canadian residence, entitlement and timely application are assumed. Partial residency, sponsorship,
  involuntary separation, changes of marital status, arrears and Allowance for the Survivor are unsupported.
  Current income stands in for both historical income years used by the July–June payment periods.
  GIS-test income excludes OAS and supplements and includes CPP/QPP pensions, private pensions, taxable gains
  and grossed-up dividends. Through June 2020, the $3,500 employment-only exemption and full CPP/QPP/EI
  deductions are separate; business income receives no earnings exemption. From July 2020, combined earnings
  after payroll receive the $5,000 exemption plus half the next $10,000. The historical program selects this
  rule by payment month, processing the same entered receipts under both rules in 2020.
  The statutory excess dividend-credit adjustment and supported ordinary/RRSP/FHSA/childcare deductions apply.
  Proxy deductions and dividend credits are calculated before this year's new supplements; current T778
  claimant selection then includes the calculated supplements. This is an explicit single-year approximation.
  Receipts are netted against tax once, independent of the refundable-credit switch. They enter federal and
  Quebec net income for other income-tested programs, with offsetting deductions from taxable income; they
  do not create working income, pension credits, payroll contributions or Quebec Health Services Fund income.
  Per-adult GIS and Allowance opt-ins sit in Retirement income and reuse the birth-year/month controls.
  The Allowance control appears only for two adults marked as spouses/common-law partners; hidden flags remain drafts.
  URL and saved-state migration preserve omission and explicit false independently; legacy scenarios keep their
  results. Incomplete dates retain drafts but exclude that adult’s true opt-ins until complete. Dates too young
  for the modelled retirement rules get a separate result notice, retaining the opt-ins. Tooltips explain the
  income-year proxy, OAS prerequisite, marital categories, birthday/quarterly timing and residency assumptions.
  The ledger shows each adult’s gross benefits, net income, taxable-income deduction and supplement recovery;
  comparison rows and chart tooltips identify the household benefits netted against tax once. Benefits remain
  outside the chart’s income denominator and apply even with the credit switches off. No benefit is computed in UI.
  Both history modes cover all installed years, including explicit false without age; unsupported data still
  excludes both fields with a coverage notice. A separate June-eligibility program adds the 2020 tax-free
  payment: $200 for GIS alongside the separate $300 OAS payment ($500 total), or $500 for Allowance.
  June receipts use the same current-income proxy; July-only eligibility does not qualify. The transfer is
  netted against tax once and appears in the ledger, outside net/taxable income and the recovery cap.
  The 2022 GIS replacement grant, typed pandemic receipts and their special income exclusions, administrative
  payment extensions and arrears are excluded. A visible notice on affected 2020–2023 selected results and
  history identifies omitted temporary payments and provincial top-ups, explicitly naming the replacement grant.
  Automatic pension splitting (#20, #258) also covers 2019–2026, including these benefits.
  See [income definitions, sources, calculations and coverage](verification/19-gis-allowance.md).
  Historical sources, independent calculations and golden coverage:
  [#203 verification](verification/203-history/README.md).

- Provincial and territorial seniors' supplements, **2019–2026** (#21, #220): BC Senior's Supplement, Alberta Seniors
  Benefit, Saskatchewan Seniors Income Plan, Manitoba 55 PLUS and its refundable credit senior addition, Ontario
  GAINS, Quebec senior assistance credit, New Brunswick Low-Income Seniors' Benefit, Nova Scotia's seniors
  provincial income tax refund, Newfoundland and Labrador's Seniors' Benefit and the Northwest Territories and
  Nunavut senior supplements. No new inputs: programs tied to federal receipts follow the OAS, GIS and Allowance
  opt-ins. Quebec's assistance credit, Manitoba's credit senior addition and Newfoundland and Labrador's Seniors'
  Benefit use the ages and income entered, and Nova Scotia's refund also needs GIS. Manitoba's 55 PLUS also pays
  ages 55 to 64 on income alone, except for junior households with an OAS, GIS or Allowance recipient and the
  year an adult becomes OAS-eligible. Current income stands in for the prior-year income most programs test, an
  explicit single-year approximation. The page adds a comparison row ("not modelled" for Yukon and PEI, never $0),
  a per-adult ledger with the amount reported on T5007 line 14500 (the higher-income spouse reports the whole
  amount, each their own on equal incomes, and BC amounts of $500 or less a year are not reported), two tooltips
  beside GIS and Allowance and history coverage text. Cash supplements net against tax once, independent of the
  credit switches. The Quebec, Manitoba, Newfoundland and Labrador and Nova Scotia amounts are refundable credits
  and follow the switch; they appear under Refundable credits, as the tooltip says, so a $0 in the cash row is
  not read as no support. Not modelled: Yukon's Seniors Income Supplement, PEI's assessed Seniors Independence
  Initiative, the Coastal Labrador supplement, survivors and people in care. Housing and care programs (property
  tax grants, utility grants, assessed service grants) are in #216. Nunavut's 2021 transition is not modelled;
  the page identifies that gap, Yukon's missing schedules and PEI's excluded assessed service program beside
  selected-year and History results.
  History also identifies unresolved property relief for the displayed home province beside the supplement
  notice when owner inputs and refundable credits are active; either feature's notice remains independent.
  Historical BC and SK changes use monthly periods; Ontario's 2020 and 2024 GAINS reductions vary by quarter.
  NL's 2022–2023 joint senior/ordinary payment reconciles calendar halves for eligible senior households;
  non-senior households retain the ordinary benefit-year approximation. Provincial additional temporary and
  one-time payments are excluded under #220 option (c), including both NB affordability payments in 2024.
  See the [historical rules, estimates and independent checks](verification/220-history/README.md).
  See [rules, sources, estimates and coverage](verification/21-provincial-supplements.md).

**Payroll (employee share, plus both shares on self-employment)**
- CPP/QPP base and enhanced contributions, EI or EI plus QPIP, Ontario Health Premium, the 2% payroll tax in the
  Northwest Territories and Nunavut. EI and territorial payroll tax are on employment income only.
  CPP/QPP and Quebec QPIP also apply to the new business-profit input for 2025–2026.
- Retirement-age employee CPP/QPP for 2019–2026 (#146, #239), entered per adult in the Retirement topic (dates and pay
  timing at its Advanced level): birth year and month,
  continuous retirement-pension receipt, independent CPP/QPP stop/restart elections, and monthly
  earnings weights (equal monthly pay by default). CPP includes the 70th birthday month. QPP has no upper
  age or employee stop election in 2019–2023; from 2024 it includes the whole year turning 72.
  Turning 65 alone stops neither plan. From 2024 a QPP stop also qualifies when an optional "CPP or QPP retirement
  pension payable from" month, shown once the stop date is complete, is no later than the month after delivery
  (#270, #361). It is saved and linked separately from the receipt month; CPP stops still need receipt by delivery.
  QPP optional elections retain annual ceilings/exemption;
  the annual burden excludes excess withholding. EI/QPIP continue on employment income. One continuing employer,
  no disability/death or pension cancellation. Every installed year has employee payroll coverage;
  legacy inputs remain available in every year. Business payroll uses verified timing under #14 and #237:
  CPP includes the 70th birthday month and prorates annual profit; QPP has no upper-age stop before 2024,
  and includes the whole year turning 72 from 2024 onward.
  Mixed-earner CPT30 applies to both income sources, but RR-50 applies only to wages.
  Self-employed-only CPP elections and separate QPP business elections need effective-month inputs and remain
  unsupported. A positive-profit, zero-wage person cannot use an employee CPP election; the engine rejects it.
  The page retains birth year and derives `age = taxYear - birthYear` for the selected year
  and each history row; pension receipt and election dates stay in their original calendar years.
  A June 1960 birth with a valid June 2025 stop and no revocation remains stopped when selecting 2026.
  An incomplete birth date leaves the person on ordinary payroll. A selected year without
  `federal.payroll.employeeRetirement`, or an age at or below the contribution start age, uses ordinary
  CPP/QPP for that person and says so beside the results. When any person has retirement inputs, the
  historical view leaves out those years, and says which in its tooltip. Real mode needs published annual
  CPI as well. Age/pension credits, typed retirement income and OAS/CPP receipts also cover 2019–2026
  (#196, #199), as do pension splitting (#258), GIS (#203) and provincial supplements (#220), subject to the
  jurisdiction-specific supplement gaps described above.
  #17 omits unset retirement fields: `age: null` activates the path and throws, and any
  supplied valid age is accepted for historical payroll even at zero pay. Childcare's nullable drafts cannot
  be passed through as adult ages.
  One stop and optional revocation cannot represent two cycles affecting one tax year, or validate RR-50's
  condition that no earlier election was revoked in the year of a new stop; those histories are unsupported.
  Schedule 8's possible CRA proration of the basic exemption in the year a CPP pension starts is unmodelled.
  This can understate employee contributions by up to about $190 before income-tax credits and deductions;
  pension-start dates currently establish election eligibility only.
  See [input contract and audit](verification/146-retirement-payroll.md).
- Quebec's Health Services Fund contribution (2019–2026) also appears in the Payroll subtotal and ledger,
  separately from income tax. It is added exactly once and does not reduce income or any modelled benefit base.

**Benefits and refundable credits (netted off the tax shown)**
- Canada Child Benefit and every provincial or territorial child benefit that applies at the modelled incomes.
- Canada Groceries and Essentials Benefit, Canada Workers Benefit (including the Alberta, Nunavut and Quebec
  versions), Ontario sales tax credit and energy and property tax credit, Quebec solidarity tax credit and work
  premium, BC renter's credit, Manitoba renters and homeowners affordability credits, and the low-income
  credits in Saskatchewan, New Brunswick, Nova Scotia, PEI and Newfoundland and Labrador.
- Benefit-year amounts (July 2026 to June 2027) are applied to current-year income.

**Consumption and property**
- Sales tax (GST/HST/PST/QST/RST) on monthly taxable spending, estimated from household size and adjustable.
- Property tax for owners: home value × the typical rate in each province's largest city, or, in the home
  province only, the household's own annual bill if entered. The bill also feeds property-based credits there.
- Property-tax relief, tax years 2019–2026 (#223, #232, #310): BC's ordinary and senior Home Owner Grant (home value
  stands in for the assessed value) and the low-income grant supplement (current income proxies the prior year's, as in
  #21); Manitoba's homeowners credit on school tax, the seniors' school tax rebate and the renters credit's senior
  formula, which replace the old whole credit. Manitoba needs the bill's school tax, which is estimated for the
  default-city bill only. Historical Manitoba uses EPTC, the due-date senior rebate and age-55 assistance,
  with statutory advance and residual ordering; HATC is absent before 2025. Separate renters credit starts in 2022. See
  [rules, sources and limits](verification/22-property-tax-relief.md).
- Property-tax relief for Ontario, Toronto and Quebec, tax years 2019–2026 (#224, #232, #310): Ontario's senior
  homeowners'
  property tax grant and the senior schedule of the energy and property tax credit (net of the grant overlap),
  which replaces the ordinary credit for a household with someone 64 at the prior year end; Toronto's cancellation
  of a low-income senior's tax increase, on the default reference-city bill only, from a first-time estimate unless last
  year's levy and earlier cancelled increases are stated, tested on gross income; and Quebec's grant for seniors to
  offset a municipal tax increase, from the municipality's stated potential grant, the preceding roll's awards and
  what co-owners claim. The page asks for those figures, each with a tooltip; Quebec's stay incomplete until given.
  Prior-year income and tax are proxied by this year's. The Toronto disability route is not modelled.

- Atlantic property-tax relief, tax years 2019–2026 (#225, #232, #310): NS's rebate on preceding-year paid residential
  tax
  after municipal relief; Halifax's broader low-income exemption, using distinct current and preceding tables;
  and St. John's 25% senior reduction. Municipal awards apply only to default reference-city bills. Halifax low-bill
  awards remain qualified where its guide and AO10 minimums conflict. NB and PE have no identified in-scope program;
  repayable deferrals are excluded, and PE's ordinary resident credit is already in the reference rate. No placeholders.
  Halifax has no assessment cap in 2025/26; the cap and GIS exception begin in 2026/27. Both use one program,
  with an explicit null cap for uncapped years. NS's rebate includes its $15 minimum and preceding-year GIS age test.
  One confirmed Survivor Allowance receipt attestation serves NS and St. John's at ages 60–64 (#328), separately
  from ordinary spousal Allowance. Old saved states and URLs migrate; the federal Survivor cash benefit is not computed.

- Territorial property-tax relief, tax years 2019–2026 (#226, #232, #310): Yukon's ordinary and senior home owners'
  grant, including the senior low-bill override and confirmed survivor route; Yellowknife's combined municipal and
  territorial senior relief on the default reference-city bill only. Regular residence, paid eligible taxes and sole
  ownership are stated estimates, with controls for exceptions and unknown conditions. Missing special facts leave
  relief incomplete. Gross and net Yukon bills reconcile under one grant id. Nunavut's separate Iqaluit and general-area
  awards remain explicitly not modelled, without an inferred dollar award. Repayable deferrals forgive no tax.
  Historical relief is verified for 2019–2024 (#310); see [rules, calculations and
  limits](verification/310-history/README.md).
  Halifax is uncapped in every historical year. NS 2019–2020 requires January federal benefit eligibility and
  preceding-year age, separately from the 2021+ Allowance route. Quebec 2019 caps carryover only for a preceding roll
  ending in 2016. Toronto's 2019 estimate excludes a non-resident co-owner; 2024 adds the separate co-operative grant
  with confirmed agreement, residence and account conditions. Alberta has no program in these historical years.
  Ordinary full-year claimant assumptions, prior-year proxies, missing January/advance facts, municipal scope,
  Manitoba Rent Assist/social-assistance and Toronto income-document/ownership-date limits remain explicit.

**Fuel tax on gasoline**
- Federal excise, provincial or territorial fuel tax and the regional transit tax of each province's reference
  city (the same largest city used for property tax: TransLink in Vancouver, ARTM in Montreal). Regional taxes
  always apply: the household is assumed to live in the reference city.
- Litres = total distance a year across the household's vehicles × average fuel efficiency (L/100 km, weighted
  by how much each vehicle is driven) ÷ 100. 0 is allowed for either (no car, or electric).
- GST/HST/PST/QST on fuel is **not** added: fuel is already part of taxable spending, so sales tax on it is
  counted there. The fuel and spending tooltips both say so.
- A rate that changed during the year counts for the share of days it applied (driving spread evenly).
- Defaults: distance per province from the last Canadian Vehicle Survey (2009, per vehicle, not scaled by
  household size); one national efficiency default. Users can override both.
- Inputs can be shown in km and L/100 km, or miles and **US** mpg (what Canadian-market cars display when set to
  miles; the tooltip notes NRCan ratings use imperial mpg, about 20% higher). The engine stays metric.
- Fuel tax data covers **2019–2026**, including federal excise, all thirteen jurisdictions and the reference
  cities' applicable regional taxes. Historical rate changes use their effective dates; driving inputs feed
  ordinary fuel taxes and carbon pricing separately. See
  [the historical verification](verification/236-fuel-history/README.md).

**Carbon pricing in historical years.** The federal fuel charge on gasoline from the driving inputs, a typical
household heating carbon cost held in data (`estimated: true`, no input), and the Climate Action Incentive /
Canada Carbon Rebate, in the years and provinces where they applied; BC's carbon tax and climate action credit
get the same treatment. It is material: an Alberta family of four received about $1,500 a year in rebates
against a few hundred dollars of direct cost. Quebec's cap-and-trade has no tax line and stays out; indirect
carbon costs in goods and electricity are excluded. None of this applies to 2026. Rates, payment timing and
worked examples are in [carbon history](verification/carbon-history.md).

**Historical comparison.** A separate view compares the home province across installed tax years. Real mode
holds income, deductions, childcare amounts, spending, rent and home value at the same purchasing power using
Statistics Canada's annual Canada all-items CPI; household composition, ages, rates and driving stay fixed,
except that retirement-age CPP/QPP, age/pension credits and OAS use each person's age in that year from
their birth year.
Inputs and results use the latest completed annual CPI year's dollars, labelled in the view. Years without
published annual CPI appear only in nominal mode, which holds the entered dollar amounts fixed. This is a
comparison of modeled tax rules, not a reconstruction of the household's past circumstances or housing prices.
Coverage starts at 2019; 2016–2018 are possible later but not planned.

**Childcare (2019–2026, #95–#97 and #238).** A monthly household childcare amount, after fee subsidies and averaged
over the year, replaces the old frugality setting. It is the same in every province and is neither a tax nor taxable
spending.
- Federal childcare expense deduction with its claimant rules and limits, plus Ontario's, Quebec's and
  Newfoundland and Labrador's childcare credits, each with its own income base and refundability.
- Ontario's 2021 CARE credit includes its one-year 20% enhancement. Quebec uses the published annual caps and
  32-band table for 2019–2020, then the enhanced eight-band table from 2021. NL covers resident households.
- Eligible earnings default to each adult's employment, self-employment and other income and can be overridden. Ordinary
  single-parent and couple cases are automatic; a manual mode takes verified annual claims for exceptional cases.
- Historical expense/activity eligibility remains attested: federal 2020–2021 EI/QPIP earnings and purpose-test
  relief use verified earnings/expenses, without inferring benefit entitlement. Quebec's study/COVID and provider
  rules, Ontario's historical bankruptcy exception and NL's 2020 residence change are not automated.
- Quebec's credit needs the Quebec-eligible part of the expense, asked only when Quebec is the home province.
- Childcare inputs hide at zero children and keep their drafts; children's ages stay editable when costs are zero,
  since they still set benefit eligibility. Results go in the existing detailed comparison and tooltips, with no
  new summary widgets and no reset control.
- A tax-and-benefit comparison, not a childcare-price or cost-of-living model. Input behaviour and rule
  details: [childcare verification](verification/childcare/README.md).

## How scope is decided

The model is for comparing provinces, not for filing a return. A feature earns its inputs if, for the households
it applies to, it moves **either** the household's own effective rate **or** the gap between provinces by
**0.1 percentage points or more**. Size each candidate against that before building it. Below that, leave it out.

The model counts **taxes the household actually pays**. Costs passed on through lower wages or higher rent
(employer payroll taxes, landlords' property tax) and taxes only deferred to a later year are out.

## Decided, not built yet

Recorded here as the spec for the GitHub issues that implement them; the issues hold the order.

**Seniors (65+ per adult).** Moving in retirement is a main use case, so this is modelled fully. The
[seniors sizing study](verification/16-seniors-sizing.md) finds all seven planned categories below pass the
0.1-point rule for at least one applicable household; pension splitting also moves the BC–Ontario gap by 0.32
points. Individual provincial and territorial programs beyond the ones it measured are still sized before they're
built.
- Federal and provincial age amounts and pension income credit: implemented for 2019–2026 above (#17, #196).
- OAS with recovery tax and the 10% increase at 75, plus CPP/QPP retirement income: implemented for
  2019–2026 above, including page controls. GIS and the Allowance are also implemented for 2019–2026 above,
  including page controls (#203).
- Pension income splitting: implemented for 2019–2026 above (#20, #258).
- Provincial seniors' supplements (Ontario GAINS, Alberta Seniors Benefit, BC Senior's Supplement,
  Saskatchewan Seniors Income Plan and equivalents elsewhere): implemented for 2019–2026 above, except Yukon,
  PEI and Nunavut in 2021.
- Seniors' property tax grants and rebates (e.g. Ontario Senior Homeowners' Property Tax Grant). BC's Home Owner
  Grant with its senior schedule and low-income supplement, and Manitoba's seniors' school tax rebate, are
  implemented for 2025–2026 (#223, #232), as are Ontario's grant and senior credit schedule, Toronto's cancellation
  and Quebec's municipal-increase grant (#224). The Atlantic and territorial programs are listed above.
  Alberta and Saskatchewan have no in-scope program.
  Deferral programs are out: they delay tax, not reduce it.
- RRIF/RRSP withdrawals and workplace pensions are entered as amounts. Not modelled: minimum RRIF withdrawals,
  deferring OAS or CPP, partial OAS from residency rules (full OAS is assumed).

## Not included

Settled exclusions:
- **Employer-paid payroll taxes** (employer CPP/EI, provincial employer health taxes). The model shows what
  the household itself pays; a self-employed person's two CPP/QPP shares are included.
- **Property tax paid by renters** through rent (a pass-on, not a tax the household pays; in the backlog if
  this changes).
- **Corporate taxes** and other taxes not paid directly by the household.
- **Tax deferral programs** (e.g. seniors' property tax deferral).

For now:
- **Land transfer tax**, as a one-time cost.
- **Diesel, propane and home heating fuel taxes**; alcohol, tobacco, cannabis and other excise taxes.
- Disability, medical, tuition and donation credits; the alternative minimum tax. Medical and disability
  credits matter for seniors but depend on what each household spends; size them with the 0.1-point rule if
  they come up again.
- One-time government payments, such as the June 2026 GST/HST credit top-up (50% of the 2025-26 credit). The
  exceptions are the 2020 OAS and GIS/Allowance payments and 2021 older-seniors grant described above;
  other one-time support, including the 2022 GIS replacement grant, is excluded.
- Smaller programs: Manitoba's child benefit for very low incomes, Newfoundland and Labrador's prenatal–early
  childhood supplement, Nunavut's territorial workers' supplement, the Workers Benefit disability supplement,
  the Northern Ontario energy credit, Quebec's northern-village supplement.
- Differences in what each province's sales tax exempts beyond the basics; Ontario's 8% RST on some insurance.
- Living outside the reference city: one city per province sets property tax and regional fuel tax rates.
- PEI's 1.67% Charlottetown rate already includes the resident credit. Additional owner credits need ownership
  and assessment history and are not modelled; the annual-bill override can reflect them.
  See [the owner-credit audit](verification/86-charlottetown-owner-credit.md).

## Estimates in the 2026 data

Marked `estimated: true` in the data files where they appear:
- GIS/Allowance top-up components are exactly derived from published benefit-table rows after top-up exhaustion.
  The marker distinguishes derived values; all quarterly maximums are published. Net-income filing treatment
  continues the verified 2025 forms pending 2026 returns, as with OAS.
- Self-employment 2026 annual filing formulas continue 2025 Schedule 8 and Quebec Schedules U/R/10.
  Rates and ceilings are published; the QPIP deductible fraction is derived from the 2026 self-employed and
  employee rates, pending final filing forms. See the [audit](verification/14-self-employment.md).
- Retirement-age employee payroll annual settlement: published 2026 employer rules, rates and ceilings with
  2025 Schedule 8/Quebec Schedule U annual settlement continued pending the final 2026 return forms.
- Canada Workers Benefit 2026 amounts (2025 figures indexed by 2% until CRA publishes them).
- Ontario CARE 2026: continuing statutory formula, pending the 2026 return form (the budget confirms the program).
- SK/NS/NU child claimant and transfer rules and NS/NB/NL/PE family reduction elections/transfers: provisional
  continuation of verified 2025 return rules, pending 2026 CRA forms. The cached 2026 material indicates no change;
  these are not verified 2026 return rules. Claimant data is marked `estimated: true` separately from amounts.
- Saskatchewan low-income tax credit reduction rate (worked out from the published start and end points).
- Manitoba renters credit taken at its $625 maximum.
- Manitoba family tax benefit: TD1MB-WS publishes the ordinary amounts and 9% taper, but filing eligibility,
  child age cutoff, claimant restrictions and credit ordering provisionally continue 2025. These are not verified
  2026 filing rules; CRA's 2026 return forms publish in January 2027. The worksheet's "born in 2004" child cutoff
  is inconsistent with the Act's eligibility condition and the 2025 filing guide; it is not used as filing evidence.
- Newfoundland and Labrador child benefit: statutory reduction rates vary with the number of children. The 2025
  annual maxima are derived from the CRA's rounded monthly amounts. The 2026 per-child amounts are differences
  between the province's published cumulative annual maxima.
- NWT's separate age-group amounts and linear reduction are published by NWT Finance. CRA's T4114-26 confirms
  continuity for July 2026 to June 2027 (see [verification](verification/116-nwt-child-benefit.md)).
- New Brunswick low-income reduction uses 2025 figures indexed by 2%. Newfoundland and Labrador's individual and
  family thresholds provisionally use 2025 figures indexed by 1.1%, pending the 2026 return form.
- Reference-city property tax rates for Saskatoon and Winnipeg (taxable share of value), Iqaluit (residential
  class 7/8 as a proxy), Halifax (sum of the 2026/27 component rates), Yellowknife (municipal plus school
  by-law mills) and Moncton (city rate plus the provincial assessment tax), each derived from published 2026
  rates. See [verification](verification/87-city-property-tax.md).
- Quebec living-alone amount applied to any household with one adult.
- Quebec living-alone line 275 income base provisionally continues the 2025 Schedule B pending the 2026 form;
  the 2026 amounts are published.
- Starting monthly spending by household size (derived from Statistics Canada spending data; see the page notes).
- Starting distance driven per province: the average per light vehicle in the 2009 Canadian Vehicle Survey, the
  last one (vehicle-kilometres ÷ vehicles, to the nearest 100 km).
- Starting fuel efficiency of 9.0 L/100 km: NRCan's 2023 on-road averages for gasoline cars and light trucks,
  weighted by distance driven.
- Starting Portfolio mix of 20% Canadian stocks, 40% U.S. and international stocks and 40% bonds, and 2.2% yield:
  rounded from Vanguard Balanced ETF Portfolio's holdings and distribution yield as at Sep 30 2026. They sit in the
  2026 federal data, but the page reads the newest year that has them whichever year is selected, and a saved or
  shared portfolio keeps its own values.

## Open questions

- Should the household be able to say it lives outside the reference city (no regional fuel tax, a non-city
  property tax rate), and per province or once for all?
