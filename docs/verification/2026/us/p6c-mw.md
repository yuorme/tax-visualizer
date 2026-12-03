# P6c-MW: 2026 Midwest state credits

Issue [#467](https://github.com/yuorme/tax-visualizer/issues/467), parent
[#425](https://github.com/yuorme/tax-visualizer/issues/425).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal dispatch.
Rounds 2 and 3 coder: Codex `gpt-6.2-astra`, effort `high`.
Round 1 reviewer: Codex `gpt-6.2-astra`, effort `high`; the orchestrator runs that review.

## Coverage and integration

Tax year **2026 only**. Eleven states contribute 30 active credit or verified-zero entries, one Minnesota AMT
guard and 72 explicitly deferred entries. Wisconsin's five credits and five exclusions move together to
[#494](https://github.com/yuorme/tax-visualizer/issues/494). Commit `5280cc7` retains its rules and source inputs.
That issue covers the collector's overlapping homestead bands, Schedule I limits, occupancy and rental treatment.

| State | Active collector entries and behavior |
| --- | --- |
| IL | `il-eitc`: expanded federal match; `il-child-credit`: one young-child match per return |
| IL | `il-property-credit`: owner tax fraction, federal AGI ceiling, nonrefundable |
| IN | `in-eitc`: shared refundable match; `in-separate-housing-credit`: verified zero |
| MI | `mi-eitc`: shared refundable match; `mi-homestead-credit`: owner/renter circuit breaker |
| OH | `oh-exemption-credit`, then `oh-joint-credit`, then nonrefundable `oh-eitc` |
| OH | `oh-working-age-housing-credit`: verified zero |
| IA | `ia-personal-dependent`, then `ia-single-reduction`; refundable `ia-eitc` afterward |
| IA | `ia-ordinary-housing-credit`: verified zero; local school/EMS surtax remains outside P6c |
| KS | `ks-eitc`: shared match with all-listed-person SSN guard; `ks-general-housing-credit`: verified zero |
| MN | `mn-child-working-family`, `mn-marriage`, `mn-renter-credit`; `mn-minimum-tax`: stage guard |
| MO | `mo-working-family`: nonrefundable match for supported nonjoint returns, joint coverage limited by #485; ordinary housing: verified zero |
| NE | `ne-personal-credit`, then `ne-federal-liability-cap`, then refundable `ne-eitc` |
| NE | `ne-community-college-credit`: refund of the collected eligible bill share, estimated zero by default |
| ND | `nd-marriage-credit`: single-schedule comparison; `nd-income-return-housing-credit`: verified zero |
| SD | `sd-income-credits` and `sd-working-age-housing-credit`: verified zeros |

The production registry imports this module automatically. The common calculator owns refundability, liability
caps, return-line reconciliation and first-adult allocation of filing-unit refunds. The Midwest match delegates
its arithmetic to the shared `federalEitcMatch`; a data flag adds Kansas's extra identification restriction.
Reversed collector lists produce identical results. Prerequisite credits fail explicitly when absent.
Illinois expanded cases bind national parameters through `createStateCreditCalculator({ federalData })`.

P6a supplies state income, deductions, exemptions, adjustments and the elected deduction method. The tests
isolate these inputs and P6b schedule tax, and use production P5 wage bases. MN and ND marriage worksheets use
published brackets even when the resident return uses an income band.

### Missouri joint WFTC

When the federal joint return has positive EITC, both raw spouse columns report a gap before state filing-status
selection for an active Missouri WFTC. The regional match also reports a gap for a selected joint WFTC.
With zero federal EITC, both columns complete at their schedule tax and the joint WFTC is zero.
[#485](https://github.com/yuorme/tax-visualizer/issues/485) owns applying the credit once to combined liability.

With wages of 42,000 and 5,000, the 32,200 standard deduction leaves 14,800. The rounded 89% and 11% shares
give taxable incomes of 13,172 and 1,628. The two taxes are `263 + (13172 − 9436) × .047` and
`(1628 − 1348) × .02`, rounded to 439 and 6. The federal 47,000–47,049 joint EIC row gives 3,975 for two
children. MO-WFTC lines 5–10 cap the 795 entitlement at the combined 445 liability, leaving zero owed.
[MO-1040ES worksheet and tax chart](https://dor.mo.gov/forms/MO-1040ES_2026.pdf#page=2) ·
[IRS EIC table](https://www.irs.gov/pub/irs-dft/p1040--dft.pdf#page=24) ·
[MO-WFTC](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf#page=43)

### Minnesota AMT

M1MT lines 9 and 11 use M1SA medical and charitable deductions only for state itemizers. For a standard filer
in the ordinary wage model, P6a supplies the M1M line 13 charitable subtraction in `base.subtractions`.
M1MT line 18 includes it. Regular tax alone supplies line 28, rounded to whole dollars. A positive line 29
always reports a gap, even when an unrelated surcharge raises total tax. Unidentified additions also report a gap.
Charging the difference belongs to [P6b #495](https://github.com/yuorme/tax-visualizer/issues/495).

At 203,000 of wages, a head of household with four dependents and 5,000 of gifts subtracts
`(5000 − 2030 − 500) × .50 = 1235`. Regular taxable income is 201,765 − 23,000 − 21,200 = 157,565.
The HOH brackets give `41010 × .0535 + (157565 − 41010) × .068 = 10119.775`, rounded to 10,120.
AMTI of 201,765 reduces the 73,100 exemption by `round((201765 − 112500) × .25) = 22316`.
Tentative tax is `round((201765 − 50784) × .0675) = 10191`. The difference is 71.
A companion equality case would incorrectly report a gap if the charitable subtraction were omitted.
[M1MT](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1mt-26.pdf) ·
[M1M worksheet for line 13](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1m-26.pdf)

At 100,000 AGI, an itemizer with 18,000 medical expenses, 2,000 after-tax premiums and 5,000 of cash gifts
deducts 10,000 medical and 4,000 charity. Tentative tax is `round((86000 − 73100) × .0675) = 871`.
A regular schedule amount of 870.50 rounds to 871 on line 28. Standard filers get no M1SA medical deduction.
Without the charity subtraction or itemized expenses the tentative tax is 1,816.
[M1SA lines 4 and 21](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1sa-26.pdf)

## Pinned inputs and supplements

`tests/us/p6c-mw/inputs/imports.json` records full commits, original paths, original byte hashes and semantic
selection hashes. `loadYear` validates the projected year and its 122 source records. A test reverses the
declared supplements and renter threshold corrections and verifies each original selection hash.

- Midwest collector PR [#452](https://github.com/yuorme/tax-visualizer/pull/452), commit
  `7e6fc99f451811a43a971f822c390856815755e0`: `data/us/2026/midwest/{IA,IL,IN,KS,MI,MN,MO,ND,NE,OH,SD}.yaml`.
  Select both credit collections, including disabled inventory to exercise the scope gate; MN/ND also select
  their schedules for marriage worksheets. Source records come from `tests/us/p4-mw/sources.yaml` at that commit.
- Two additional sources support Illinois nondependent-child eligibility and federal birth-year residence.
  The selected passages and original download hashes are cached under `tests/us/p6c-mw/inputs/sources/`.

- Federal pin `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`: `data/us/2026/federal.yaml` and its source registry.
  This is the same published national input used by the P6c pilot, for wage bases and expanded Illinois EITC.
- Unused jurisdiction fields remain missing scaffolding. Evidence anchors have bounded reuse and validate
  with the production loader's ordinary alias limit.

Nineteen declared supplements expose missing form metadata in data. Seven renter thresholds also restore the
printed decimal spelling, as described under Round 3.

- IL EITC: numeric child/student age bounds and residence-month threshold, from Pub-132 and its 2026 instructions;
  the young-child credit also exposes the residence-month threshold for a qualifying child not claimed as dependent.
- IA single reduction, NE federal cap and MN AMT: explicit nonrefundable flags.
- MN family: childless age bounds and child residence months, from M1CWFC/M1DQC instructions.
- IL EITC/child and MN family: numeric newborn age and the ordinary lifetime-residence assumption, from the
  federal birth-year exception; whole-year age zero establishes current-year birth.
- MN rent: published 25-dollar rent-tax table width and the additional-dependent subtraction of 5,300.
- MN AMT: medical and charitable deduction floors/ceiling from M1MT/M1SA.
- MN single schedule: published bracket bases for M1MA direct lines 12 and 16, from the M1 instructions.

The collector/integrator must carry these supplements before production activation; unsupplemented required
fields yield gaps. No threshold, amount, statutory rate or age is embedded in formula code.

## Independent checks and rule-to-golden mapping

Official publications were checked on 2026-12-02. Blocked direct fetches use the collector's retained official
extracts, identified by their URLs, retrieval dates and original-download hashes. Existing draft, carried and
projected evidence remains estimated; it is not promoted to final 2026 guidance. The new `golden.json` contains
152 independent cases with 367 numeric expectations and six expected gaps, including eleven state inventories.
No capture command ran.

| Rule paths | Independent examples and golden groups |
| --- | --- |
| Shared matches / liability caps / Kansas IDs | Seven state-match cases, Kansas listed/adult ITIN cases |
| IL expansion / young-child match / owner ceiling | `IL-expanded-*`, age/residence rejection, young-child and property groups |
| Birth-year residence exception | `IL-newborn-*` and `MN-newborn-short-residence` |
| OH eligibility / all four tiers / ordering | `OH-exemption-*`, `OH-joint-*`, six exact tier edges, MAGI/earner limits |
| IA personal credit / single cap / refund | Four `IA-*` cases including capped personal allowance and HOH |
| NE personal / federal cap / additions / housing default | Three `NE-*` cases, federal before-credit and both federal passes |
| MI owner/renter / resources / value / phaseout | `MI-*` property cases including the rounded value ceiling and phaseout steps |
| MN child/older-child / facts / phaseout | Young/older, student/disabled, residence, ITIN, zero earned, greater-income groups |
| MN renter / dependents / tables / worksheet / limit | First cell, midpoints, sixth dependent, cutoff, cap, step 4 and 7 rounding |
| MN marriage / ND marriage | Published M1MA cells, direct line rounding/cap; projected ND worksheet and both cutoffs |
| Verified zeros / deferred scope gate | All eleven `*-whole-inventory` cases, plus exhaustive ID/flag reconciliation |
| MN AMT stage boundary | Standard and itemized elections, charity, medical, exemption phaseout, line 28 rounding and surcharges |
| MO joint WFTC | Positive and zero federal EITC on the combined return and both spouse columns in both federal passes |

Sources and sample calculations:

- [Illinois Pub-132](https://tax.illinois.gov/research/publications/pubs/illinois-earned-income-tax-credit-information.html)
  and [Pub-108](https://tax.illinois.gov/research/publications/pubs/illinois-property-tax-credit.html): an ordinary
  federal credit 1,000 gives state 200 and one young-child credit 80, including with two young dependents.
  A 12-year-old gives no child match. The national 2026 plateau 664 gives age-18 childless IL credit 133;
  the one-child plateau 4,427 gives ITIN household credits 885 and 354. Owner tax 4,000 gives 200; the
  nonjoint 250,000 AGI limit is inclusive and tested after return-line rounding.
  IDOR's [child-credit page](https://tax.illinois.gov/individuals/credits/childtaxcredit.html) explicitly permits
  a qualifying child who is not claimed as a dependent; that case retains the 80 child credit. A federal CTC
  qualification flag attests section 152 eligibility, including an eligible noncustodial released claim.
- [Ohio 5747.022](https://codes.ohio.gov/ohio-revised-code/section-5747.022),
  [5747.05](https://codes.ohio.gov/ohio-revised-code/section-5747.05) and
  [5747.71](https://codes.ohio.gov/ohio-revised-code/section-5747.71): tax 1,000, joint couple plus one
  dependent, first tier and federal EITC 3,000 give exemption 60, joint `round((1000 - 60) × .20) = 188`,
  and EITC limited to 752. Exact tier-edge cases distinguish inclusive upper tiers and the 650 cap.
- [Iowa 422.12](https://www.legis.iowa.gov/docs/code/2026/422.12.pdf) and the collector-pinned
  [single-filer worksheet](https://revenue.iowa.gov/media/4387/download?inline=): net income 9,050,
  tax 200 and one dependent give personal credit 80, reduction `200 - 80 - (9050 - 9000) = 70`, then
  refundable match 150 on federal EITC 1,000, leaving net tax -100. Refundable EITC does not reduce local surtax.
- [Nebraska 77-2715](https://www.nebraskalegislature.gov/laws/statutes.php?statute=77-2715),
  [2026 return](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2026/f_1040n.pdf) and
  [Form PTC](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2026/f_ptc.pdf): three persons
  give 528, so tax 1,000 with federal pre-credit liability 200 needs cap reduction 272. Refundable EITC 100
  leaves net 100. Additions 4,999 permit the cap; 5,000 do not. Community-college bill share is estimated zero.
- [Michigan 206.522](https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-206-522) and the retained Treasury
  guide: at resources 30,000 and rent 12,000, `(12000 × .23 - 30000 × .032) × .60 = 1080`.
  Owner tax 5,000 hits the projected 1,900 cap. At projected phaseout start 64,100, tax 5,000 gives
  `round((5000 - round(64100 × .032)) × .60) = 1769`; at 64,101 the first step leaves 1,592.
  After-tax premiums reduce resources; traditional deferrals are already excluded. A 339,600 home value is
  exactly the collected taxable-value ceiling after the estimated market-value fraction; 339,602 is ineligible.

- [Minnesota M1CWFC](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1cwfc-26.pdf) and the
  [credit statute](https://www.revisor.mn.gov/statutes/cite/290.0661): capped working credit rounds to 388.
  One qualifying 17-year-old adds 1,800, even with an ITIN and no federal qualification flag. An 18-year-old
  adds 1,020 instead. Age 19/23 requires supplied student status; disability permits an older child at any age.
  Six residence months do not qualify; seven do. At single income 40,000, one young child receives
  `2188 - round((40000 - 32680) × .12) = 1310`; one older child uses .09 and receives 749.
- [IRS Publication 501](https://www.irs.gov/publications/p501), birth-year residence exception, and the
  corresponding M1DQC instructions: a newborn's qualifying residence uses time alive, rather than the entire
  calendar year. With no birth-date/lifetime-history input, assume the newborn lived with the claimant throughout
  life. Short calendar residence therefore retains IL 885 + 354 at income 15,000 and MN 2,188 at income 20,000.
  Three separate cases cover IL EITC, its nondependent-child route, and MN eligibility independent of federal flags.
- [Minnesota return instructions](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf)
  and [renter algorithm](https://www.revenue.state.mn.us/sites/default/files/2026-10/renter-schedule-26.pdf):
  income 30,000 selects midpoint 30,605; rent-tax 2,040 selects 2,037.50. The table result is
  `round((2037.50 - 30605 × .016) × .80) = 1238`.
  At actual income 40,000, rent 14,706 produces rounded rent-tax 2,500 and worksheet credit 1,218;
  rent 14,700 stays in the table and gives 1,214. This pair catches using midpoints in the worksheet.
  The first dependent subtracts 7,420; the sixth adds 5,300 after the five-dependent total 31,800.
- [Minnesota M1MA](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1ma-26.pdf) and its retained
  [published worked algorithm](https://www.revenue.state.mn.us/sites/default/files/2026-10/marriage-credit-computation-steps-ty2026.pdf):
  lesser earnings 47,500 and joint taxable 164,000 give the published 9: joint tax 10,445.85 minus single
  taxes 1,722.70 and 8,714.30. The first table cell is 12. At lesser earnings 125,000 and taxable 219,400,
  split taxable is 109,700; each single tax 6,979.44 rounds to 6,979 on its own direct worksheet line.
  Supplied rounded joint schedule tax 14,485 leaves 527. The direct cap and last open table column have cases.
- North Dakota's retained 2025 ND-1 worksheet and 2026 ND-1ES brackets, identified in `imports.json` source
  records: wages 70,000 per spouse give taxable 107,800. Subtract the separate 16,100 worksheet deduction
  from lesser wages, rather than the eligibility cutoff. Two single schedule amounts round to 84 each;
  joint schedule 487.50 rounds to 488, so the projected 319 cap controls. Both eligibility limits are strict.
- The ordinary shared-match cases use published/carried 10% IN, 30% MI/OH, 15% IA, 17% KS, 20% MO and
  10% NE parameters. The [Kansas FAQ](https://ksrevenue.gov/faqs-taxii.html) requires valid SSNs for every
  listed dependent; a non-EITC ITIN dependent therefore disallows the entire state credit. The
  [Missouri FAQ](https://dor.mo.gov/faq/taxation/individual/missouri-working-family-tax-credit.html) confirms
  its nonrefundable 20% match. IN's pinned 2025 resident booklet supplies the carried 10% rate.

### Round 2 golden changes

Compared with `5280cc7`, 30 Wisconsin cases (63 values) moved to #494. The Missouri combined-return case now
requires a coverage gap in place of its 200 credit and zero net tax pending #485. The other 115 retained cases
keep every input and expected result. The 23 additional cases below add 47 numeric expectations and three gap paths.

- The whole-dollar matches use the return's rounded entitlement before the shared liability cap. On federal
  EITC of 1,005, IN and NE at 10% give 101, and MI and OH at 30% give 302. IA elects whole dollars consistently
  on its credit lines, giving 152 on 1,010 at 15%. MO gives 201 on 1,003 at 20%, subject to remaining tax.
  At federal EITC 4,427, Kansas gives `round(4427 × .17) = 753` with a claimed SSN child and an unclaimed ITIN
  child. All K-40 dependents must have eligible IDs, including those ineligible for federal EITC. An eligible
  adult SSN is assumed valid for the whole year. [K-40 instructions](https://www.ksrevenue.gov/pdf/ip25.pdf#page=6) ·
  [Indiana resident booklet](https://forms.in.gov/Download.aspx?id=16915)
- Subsidized private renters use actual tenant-paid rent. At 30,000 income and 12,000 tenant rent the Michigan
  formula above gives 1,080 and the Minnesota table gives 1,238. Gross-rent proxies cannot establish that payment.
  For the MI phaseout tie, tax of 3,918 less the rounded 2,243 resource threshold leaves 1,675. The 60% credit is
  1,005, and the seventh phaseout step leaves 30%. Line 44 rounds 301.50 to 302.
  [MI-1040CR](https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/IIT/TY2025/MI-1040CR.pdf) ·
  [Minnesota CRP instructions](https://www.revenue.state.mn.us/crp-instructions)
- Illinois counts the qualifying 23-year-old full-time student with an ITIN. At wages of 15,000 the one-child
  EITC plateau gives `round(4427 × .20) = 885`. Iowa's claimed ITIN dependent supplies the same 40 exemption
  credit and subsequent 70 low-income reduction as a claimed SSN dependent. Minnesota's renter subtraction
  for one such dependent is 7,420, giving 1,476. See the Illinois, Iowa and Minnesota sources above.
- Nebraska's line 35 worksheet subtracts line 13 decreases from line 12 increases. With 5,100 less 101,
  net adjustments are 4,999. Three personal exemptions, including the claimed ITIN dependent, give 528.
  The remaining 472 is reduced by 272 to the federal pre-credit liability of 200.
  [Nebraska individual booklet](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2025/f_Individual_Income_Tax_Booklet.pdf)
- Ohio's 28,000 joint AGI less three 2,400 exemptions gives 20,800. The 20% joint tier on 940 gives 188.
  A spouse with 500 gross less a 1 deferral falls below the 500 W-2 test. Minnesota's corresponding marriage
  case has 31,000 gross less a 1 deferral, below its 31,000 minimum. See Ohio 5747.05 and M1MA above.
- North Dakota's lower spouse earns 63,000 gross less 2,000 deferred. Subtracting 16,100 splits taxable 95,040
  into 44,900 and 50,140. Single taxes are zero and `round((50140 − 49575) × .0195) = 11`.
  Joint schedule line 10 is `round((95040 − 82800) × .0195) = 239`, giving credit 228. The synthetic return
  supplies band tax of 238 to distinguish worksheet line 10 from the ordinary return.
  [ND-1 marriage worksheet](https://www.tax.nd.gov/sites/www/files/documents/forms/individual/2025-iit/2025-individual-income-tax-booklet.pdf#page=16)
- The five new Minnesota AMT cases exercise the two elections, M1M subtraction, medical, phaseout, equality,
  rounded line 28 and unidentified additions using the M1MT calculations above. The separate surcharge test now
  requires a gap with 1,000 regular tax and 816 unidentified surcharge.

### Round 3 golden additions

All 139 cases at `fa95beb7` retain their inputs and expectations. Seven separate regressions cover the findings.
The two Missouri cases require the gap calculated above. Michigan adds four numeric expectations across the two
sides of the rounded ceiling. Minnesota adds six for the direct marriage and renter worksheets.

- At wages of 125,230 each, joint taxable income is 219,860 and each spouse's worksheet income is 109,930.
  M1MA lines 12 and 16 each give `6958.25 + (109930 − 109430) × .0785 = 6997.50`, rounded to 6,998.
  Joint tax is `12450.49 + (219860 − 193480) × .0785 = 14521.32`, rounded to 14,521. The credit is 525
  and the net tax is 13,996. Below the direct cutoff the published marriage table uses midpoint arithmetic.
  [M1MA](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1ma-26.pdf#page=1) ·
  [M1 schedules](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf#page=39)
- At income of 20,750 and rent of 14,706, rent tax rounds to 2,500. Step 4 rounds `20750 × .014 = 290.50`
  to 291. Step 7 gives `2209 × .85 = 1877.65`, rounded to 1,878. At income of 40,000 and annual rent of
  19,560, rent tax rounds to 3,325. Subtracting `40000 × .019 = 760` leaves 2,565. Step 7 rounds
  `2565 × .70 = 1795.50` to 1,796. Neither award reaches its row maximum. The projection restores .011,
  .013, .014 and .018 in seven rows. All 35 projected income bands agree with the printed step 3 and 6 rates.
  A separate source comparison checked 1,505 printed table cells and 17,820 direct worksheet calculations.
  [M1 renter worksheet](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf#page=31)
- At 339,600.50 market value, the half-value proxy gives 169,800.25. Line 9 rounds to the projected ceiling of
  169,800. At 30,000 income and 5,000 tax, `(5000 − 30000 × .032) × .60 = 2424` gives the capped 1,900
  refund. At 339,601, line 9 rounds up to 169,801 and the credit is zero.
  [MI-1040CR line 9](https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/IIT/TY2025/MI-1040CR.pdf) ·
  [Michigan rounding](https://www.michigan.gov/-/media/Project/Websites/taxes/Forms/IIT/TY2025/MI-1040-Book.pdf#page=4)

North Dakota also prints single and joint upper-bracket bases. Their reconstructed values of 3,916.0875
and 4,329.975 round to the printed 3,916.09 and 4,329.98. Increments of .025 per whole dollar of excess
give the same whole-dollar worksheet entries with either base.
[ND-1ES schedules](https://www.tax.nd.gov/sites/www/files/documents/forms/software-developer/individual-income-forms/28709-form-nd-1es-2026%20final.pdf#page=2)

### Round 4 golden additions

The 146 cases at `b3aef1d3` remain intact. Six new cases exercise inputs the previous goldens did not cover.

- Missouri adds three cases with seven numeric expectations. A childless couple earning 100,000 each exceeds the
  federal joint EITC phaseout of 26,820. MO-WFTC line 1 therefore ends the claim. MO-1040ES lines 6–10 split
  `200000 − 32200 = 167800` equally. Each column owes `263 + (83900 − 9436) × .047 = 3762.808`, rounded to
  3,763. The raw MFS columns skip WFTC under the program's filing-status filter. The combined return
  reports zero WFTC and 7,526 net tax. The tests exercise both preliminary and final federal lines.
  [IRS 2026 EITC amounts](https://www.irs.gov/irb/2025-45_IRB) ·
  [MO-1040ES](https://dor.mo.gov/forms/MO-1040ES_2026.pdf#page=2) ·
  [MO-WFTC](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf#page=43)
- Minnesota adds three cases with six numeric expectations. Both reviewers' worksheet examples use the
  20,410–22,669 income row with a .014 contribution, .85 multiplier and 2,490 cap. At income of 20,750 and
  rent of 14,718, line 12 rounds `14718 × .17 = 2502.06` to 2,502. Step 4 rounds 290.50 to 291, and step 7
  rounds `(2502 − 291) × .85 = 1879.35` to **1,879**. Omitting step 4 rounding pays 1,880. This is the
  new worksheet golden. At income of 20,463 and rent of 14,706, line 12 rounds to 2,500 and step 4 rounds
  286.482 to 286. Step 7 rounds 1,881.90 to **1,882**. Omitting step 4 rounding pays 1,881.
  [M1RENT lines 11–13](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1rent-26-grid.pdf) ·
  [M1 worksheet, page 31](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf#page=31)
- The other two Minnesota cases hold income at 2,000. With 2 of qualifying rent on line 11, line 12 rounds
  `2 × .17 = .34` to zero. The first printed cell (income below 2,260 and line 12 below 25) pays **1**.
  With zero qualifying rent the household receives zero.
  [M1 renter table, page 27](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf#page=27)

The P6b follow-up for the joint schedule's printed base is recorded in #495. At joint taxable income of
338,810 the printed calculation is `23789.82 + (338810 − 337930) × .0985 = 23876.50`. Equal taxable shares
of 169,405 yield single taxes of 11,666 each. The direct marriage credit is 545 using the printed joint tax
of 23,877. P6b's reconstructed joint base yields 23,876 and a credit of 544.
[P6b #495](https://github.com/yuorme/tax-visualizer/issues/495) ·
[M1 schedules, page 39](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf#page=39)

## Exclusions and ordinary-household assumptions

The [scope decisions](https://github.com/yuorme/tax-visualizer/issues/425#issuecomment-7351952312) explicitly defer
dependent-care and narrow-population credits while retaining collector parameters. Every `*-deferred` entry uses
`deferred-credit-parameters` with `not-yet-modelled: true`. The complete selected inventory and a test account for
all 72 exclusions in the eleven selected states.

| State | Deferred inventory and reason |
| --- | --- |
| IL | Care absence, education expenses, emergency volunteer: no supplied expenses/certification |
| IN | Care absence, adoption, 529, ABLE, elderly, college gifts, Lake County: special facts or locality |
| MI | Care absence, home heating, farmland agreement: separate energy/agency/land facts |
| OH | Care, senior, retirement, displaced worker, home school, scholarship gifts, private tuition: special facts |
| IA | Care, early development, tuition/textbooks, volunteers, elderly/blind, adoption: special facts/expenses |
| KS | Care, adoption, stillbirth/veteran exemptions, homestead, SAFESR: excluded specialized relief |
| MN | Care, long-term care, military/combat, stillbirth, student loan, K–12, teacher degree, 529: special facts |
| MO | Care absence, shared care, accessibility, survivor, adoption/donor, charity/disaster/property relief: special facts |
| NE | Care, elderly/disabled, stillbirth, blighted home, support worker, water filter, child care/adoption: special facts |
| NE | Caregiver, readiness provider/staff, emergency volunteer, contributor: agency/certification/business facts |
| ND | Care absence, family care, planned/education/pregnancy gifts, adoption: special expenses/certification |
| SD | Care absence, elderly/disability refund: outside ordinary wage-household scope |

Minnesota's separate M1PR Homestead Credit Refund is outside the collected credit inventory. The draft refund
table gives 1,354 where household income of 50,000 falls in the 49,910–52,169 row and qualifying property tax
of 3,000 falls in the 3,000–3,024 column. The homeowner estimate omits that refund.
[M1PR instructions, page 22](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1pr-inst-26.pdf#page=22)

Adults are not dependents, blind or disabled. Income is ordinary covered wages with no investment income,
credit disallowance, credit carryover, foreign income or special modifications. Timely ITINs are assumed where
permitted. Supplied child age, relationship, student, disability and residence facts are honored; unrepresented
joint-return/support tests use the ordinary eligible-child assumption. MN does not inherit federal age/SSN tests.
Newborns are assumed to have lived with the claimant throughout the time alive; supplied short calendar months
can reflect current-year birth. No recent adoption/foster placement, death or other temporary absence is inferred.
No MN advance child payments or prior-year minimum-credit base are assumed. MFS/separation histories are outside
the launch household contract; ordinary supported statuses receive complete credit results subject to the stage
and combined-return integration requirements above.

The household schema caps adult ages at 64. Seniors coverage will need the Illinois childless EITC expansion
for otherwise eligible filers aged 65 or older, including those whose federal EITC is zero because of age.
[Illinois Pub-132](https://tax.illinois.gov/research/publications/pubs/illinois-earned-income-tax-credit-information.html)

Housing covers an ordinary full-year private taxable principal residence. Subsidized private renters may enter the
qualifying tenant payment. Unknown subsidy status assumes ordinary private housing. Owner bills are steady-state
paid-tax proxies. Michigan estimates taxable value at half of market value. A 339,602 home exceeds the projected
169,800 ceiling on that basis, even when the long-term owner's actual capped value qualifies. At 30,000 income and
5,000 property tax this can omit the full 1,900 credit. Nebraska's estimated zero community-college levy share
omits 259 on the published Form PTC example's 5,760 bill. The total bill alone cannot determine this share.

`midwestCreditCoverage` exports this copy for P8b/tooltips alongside common P6c coverage; this issue adds no UI.
Gifts are current eligible cash contributions with no
carryover or special limitations. Shared housing/expense and worker-premium evidence follows consumed inputs.

## Validation

Round 2 uses the exact-pinned `npm ci`, the Midwest test suite, six isolated mutation checks, and `npm run check`.
Round 3 uses the pinned install, regional tests, source comparisons and the full check. The PR fix reports record
the run results. Round 4 repeats the pinned install and full check and verifies that omitting Minnesota step 4
rounding fails the new worksheet golden.
