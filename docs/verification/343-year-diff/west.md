# 2025–2026 year-diff verification for BC, AB, SK and MB (#343)

Data collector, Codex Sol (`gpt-6.2-sol`), effort `xhigh`.

The report from `npm run year-diff -- 2025 2026` on the #388 stack had 524 suspiciously unchanged amounts in these
four provinces. The two large changes and nine added, removed or replaced entries are accounted for below. No
numeric corrections were required. Counts apply to the 2025 and 2026 file for each province because each unchanged
flag compares a value in both files. Manitoba's two bracket limits were already exempt under `bracketsFrozenSince`.

| Provincial files | Explained by new comments | Corrected | Open | Large changes verified | Structural changes verified |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2025/BC.yaml and 2026/BC.yaml | 27 | 0 | 1 | 1 | 1 |
| 2025/AB.yaml and 2026/AB.yaml | 2 | 0 | 0 | 0 | 2 |
| 2025/SK.yaml and 2026/SK.yaml | 5 | 0 | 0 | 1 | 2 |
| 2025/MB.yaml and 2026/MB.yaml | 489 | 0 | 0 | 0 | 4 |
| Region | 523 | 0 | 1 | 2 | 9 |

The rerun leaves only the $100 B.C. Allowance offset flagged in this region. Every provincial YAML file parses
to the same program data as before the audit, with source-list additions and revised comments.

## British Columbia

- **Family benefit, seven amounts.** Income Tax Act s. 13.092(2)(a)–(b) fixes the regular maxima at $1,750,
  $1,100 and $900 per successive child and the minimum schedule at $775, $750 and $725. The second-child
  amounts are the differences of the cumulative amounts in the Act, and CRA publishes both directly. The Act
  also fixes the $500 single-parent supplement. Subsection (8) indexes only the two income thresholds.
  Both July-to-June CRA editions give the same seven amounts. [B.C. Income Tax Act extract][bc-ita],
  [T4114 for July 2025][t4114-25], [T4114 for July 2026][t4114-26].
- **Renter and pension credits, two amounts.** Sections 8.3(5) and 4.52(1)(e.1) keep the $400 renter's maximum
  while the income threshold in s. 8.3(6) is indexed. The $1,000 pension limit in s. 4.32(1) is outside the
  list of provisions indexed by s. 4.52(1). [B.C. Income Tax Act extract][bc-ita],
  [B.C. renter's credit](../22-property-tax-relief/sources/bc-renter.txt).
- **Home owner grant, seven amounts.** The 2026 announcement explicitly retains the grant amounts. Schedules
  1–4 of the Act prescribe the standard $570/$845 and northern or rural $770/$1,045 amounts for these two
  years and the $350/$100 tax floors. Section 2(3) prescribes the $5 reduction per $1,000 above the assessed
  value threshold. [Home Owner Grant Act](../22-property-tax-relief/sources/bc-hog-act.txt),
  [2026 grant announcement](../22-property-tax-relief/sources/bc-2026-release.txt).
- **Low-income grant supplement, six amounts.** Regulation ss. 16(1)(b) and 17(1)(b) set the full and half
  income limits at $30,000 and $32,000 after 2011, and s. 18 sets the $25 floor. Section 11(2)–(3) fixes the
  $3,000 deductions for a shared-income partner, each senior and each dependent child. The child amount is
  reduced by half the relevant child-care deduction up to $3,000. [Home Owner Grant Regulation][bc-hog-reg].
- **Senior's Supplement, four amounts.** The Office of the Seniors Advocate reports that the provincial
  supplement has no inflation indexation. The province's Rates policy sets the $99.30 single and $220.50
  couple maxima and directs readers to its rate tables for the calculation. The July 2025 and October 2026
  tables both specify $110.25 per pensioner in a couple and $99.83 for an Allowance recipient. The May 2025
  release and the 2026 program page give a $1 single minimum, and the 2026 income table shows that floor in
  the last positive single payment band. B.C. Reg. 108/2021, Appendix 1, s. 3 repealed the former supplement
  provision in the Employment and Assistance Regulation effective May 1, 2021.
  [Office of the Seniors Advocate, printed p. 56][bc-senior-indexation],
  [B.C. Rates policy][bc-senior-policy], [2025 rate table](../2025/sources/seniors-bc-supplement.txt),
  [2026 rate table][bc-senior-2026],
  [May 2025 payment range][bc-senior-min], [2026 program rates][bc-senior-rates],
  [2026 income table][bc-income-table], [B.C. Reg. 108/2021][bc-senior-repeal],
  [Employment and Assistance Regulation][bc-assistance-reg].
- **Senior’s Supplement reporting exemption, one amount.** The $500 exemption follows the T5007 annual slip
  exception, and the province's client guidance confirms the return treatment. [B.C. T5007 guidance][bc-t5007],
  [CRA T5007 guide][cra-t5007].
- **Open, `seniorSupplements[bc-senior-supplement].params.allowanceProtection` ($100).** Table 2 and Table 4
  in the October 2026 income schedule give $9.25 for a pensioner in a both-pensioner couple and $109.25
  for the pensioner in a mixed couple at $4,576–$4,607.99. The $100 difference supports the model's existing
  estimate. The public policy and tables give payments by category without specifying a fixed $100 mixed-couple
  offset or its indexation. [B.C. policy](../21-provincial-supplements/sources/bc-policy.txt),
  [October 2026 income tables 2 and 4][bc-income-table].
- **Large change, `bcTaxReduction.max` ($562 to $690, +22.8%).** BC428 line 73 gives $562 for 2025. Budget 2026
  increases the indexed 2026 amount of $575 by $115. Income Tax Act ss. 4.301 and 4.52(4.24) enact $690 and
  exempt that amount from an additional 2026 adjustment. [2025 BC428](../2025/sources/seniors-bc428.txt),
  [B.C. Budget 2026, printed p. 81](https://www.bcbudget.gov.bc.ca/2026/pdf/2026_Budget_and_Fiscal_Plan.pdf#page=91),
  [B.C. Income Tax Act extract][bc-ita].
- **Removed `carbon`.** B.C. charged 17.61¢/L through March 31, 2025 and eliminated its consumer carbon tax on
  April 1, 2025. April 2025 was also the final climate action tax credit payment. The 2026 calendar year has no
  entry for either the charge or the credit. [B.C. carbon tax rates][bc-carbon-rates],
  [B.C. climate action credit][bc-carbon-credit].

## Alberta

- **Alberta Seniors Benefit, two amounts.** The Seniors Benefit General Regulation s. 1(2)(c) sets the $3,600
  employment-income deduction cap where allowable employment expenses are lower. Section 6(2) sets the $10
  monthly payment minimum. The January 2025 and July 2026 sheets repeat the minimum. [Alta. Reg. 213/94][ab-reg],
  [January 2025 sheet][ab-rates-25], [July 2026 sheet][ab-rates-26].
- **Replaced `fuelTax.gasoline`.** Alberta's history table shows 13¢/L on clear gasoline throughout 2025 and
  through September 30, 2026. The 2025 row break concerns locomotive fuel. The effective October 1, 2026
  table sets clear gasoline to zero under the quarterly fuel tax relief program, so 2026 has two dated rates.
  [Alberta historical fuel tax rates][ab-fuel-history], [Alberta October 2026 rate table][ab-fuel-current].
- **Removed `carbon`.** The federal closure described below also applies to Alberta.

## Saskatchewan

- **Pension credit and Seniors Income Plan, five amounts.** Income Tax Act, 2000 s. 18(1) fixes the $1,000
  pension-credit base cap, with both annual provincial tables confirming it. Seniors Income Plan Regulations
  s. 4(1) sets $360 for the single or non-pensioner spouse category and $325 per pensioner where both are
  pensioners. Section 6(2) sets the $15 positive at-home minimum. Section 5(2)(a)(iv) fixes the $3 reduction
  step for an Allowance spouse. [Saskatchewan Income Tax Act extract][sk-ita],
  [2025 tax table][sk-2025], [2026 tax table][sk-2026], [Seniors Income Plan Regulations][sk-sip].
- **Large change, `seniorCredits.supplementary.params.amount` ($2,028 to $2,569, +26.7%).** Section 20(1.2)(a)–(b)
  gives the exact annual amounts. The four-year affordability plan adds $500 in 2026 in addition to ordinary
  indexation. This is the age-65 non-refundable credit base. [Saskatchewan Income Tax Act extract][sk-ita],
  [2026–27 Saskatchewan Budget, PDF pp. 42–43][sk-budget].
- **Added `claimants.childAmount.estimated`.** Sections 19(1.1) and 19(4)(b) support the lower-taxable-income
  claimant and $8,358 per child. Section 29 permits transferring unused amounts. The 2025 CRA filing guide
  specifies the lower **taxable** income and Schedule SK(S2). The 2026 payroll form uses lower **net** income
  and confirms a transfer of the unused amount. The model uses the Act's taxable-income test and keeps the
  2025 SK(S2) calculation provisional pending the 2026 filing schedule. [Saskatchewan Income Tax Act extract][sk-ita],
  [2025 CRA guide](../2025/sources/sk-guide-2025.txt), [2026 TD1SK][sk-td1],
  [CRA Schedule SK(S2) editions](https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/general-income-tax-benefit-package/saskatchewan/5008-s2.html).
- **Removed `carbon`.** The federal closure described below also applies to Saskatchewan.

## Manitoba

- **Basic, spouse, age and pension, seven amounts.** Income Tax Act s. 4.6(3)(c), (3.0.1) and (3.1) sets
  $15,780 and phases it out from $200,000 to $400,000, with the former indexation limited to 2017–2022.
  Sections 4.6(4), (5) and (10) set the $3,728 age maximum and $27,749 threshold, $9,134 spouse maximum and
  $1,000 pension cap. Manitoba's 2025 credits table and 2026 TD1MB confirm the values. S.M. 2025, c. 48,
  s. 14 removed bracket indexation from 2025, so the existing $47,000 and $100,000 bracket limits are
  already explained by `bracketsFrozenSince: 2025`. [Manitoba Income Tax Act][mb-ita],
  [Manitoba Finance 2025 credits](https://www.gov.mb.ca/finance/personal/pcredits.html), [2026 TD1MB][mb-td1],
  [S.M. 2025, c. 48][mb-2025-budget-law].
- **Family benefit and added `familyTaxBenefit.estimated`, five amounts.** Section 4.6(16.1) fixes the $2,065
  basic and dependant amounts, $2,752 per eligible child and $2,065 each for the senior and spouse terms.
  The 2026 payroll worksheet confirms the bases and 9% individual taper. The estimate covers carry-over
  of the final filing order and eligibility interpretation from 2025, including the age treatment, pending
  the 2026 MB428-A. [Income Tax Act family-benefit extract](../2025/sources/mb-income-tax-act.txt),
  [2025 CRA guide][mb-guide], [2026 TD1MB worksheet][mb-td1-ws].
- **Seniors school tax rebate, two amounts.** Section 5.5.1(2) retains the $235 maximum and the $40,000
  family income threshold. The 1% reduction exhausts the full $235 at $63,500. [Manitoba Income Tax Act][mb-ita],
  [2025 MB479 lines 38–44][mb-479].
- **55 PLUS, 471 amounts.** The four senior grids follow M.R. 65/90 s. 2(1)–(4), as enacted by M.R. 128/2008.
  The two junior grids follow M.R. 64/90 s. 4, as enacted by M.R. 129/2008. All 240 YAML rows in each year,
  including 468 positive numeric entries flagged by year-diff, match the English enacted grids. Each final
  zero-payment band's starting income is the last published paid band's upper bound plus $0.01. The senior
  regulation s. 2(3) sets the $4 OAS rounding increment and $47.99 offset. The junior regulation s. 3(b)
  sets the $500 employment-expense cap. The December 2025 amendment changed an Act reference and the French
  rounding wording without changing the amounts. The previous audit explains the omitted lines in the current
  senior consolidation and the junior eligibility cutoff discrepancy. [Enacted senior grids][mb-senior-grid],
  [Enacted junior grids][mb-junior-grid], [Junior regulation][mb-junior-reg],
  [M.R. 115/2025 s. 113](../2026/sources/343-mb-55plus-amendment.txt),
  [Earlier evidence](../21-provincial-supplements/evidence-mb-phase2.md).
- **Senior personal tax credit and added `seniorSupplements[mb-senior-personal-credit].estimated`, four amounts.**
  Section 5.7(2)(a), (b), (d) and (e) fixes the $195 adult, $113 senior, $195 eligible dependant and $26 child
  amounts. The 2025 MB479 confirms them. The 2026 estimate covers the use of the 2025 filing order while CRA's
  listing still shows the 2025 return form. [Manitoba Income Tax Act][mb-ita], [2025 MB479 lines 8–15][mb-479],
  [CRA MB479 editions](https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/5007-tc.html).
- **Removed `credits`.** The retired `mb-affordability-credits` entry was a simplified representation of the
  homeowner and renter credits. Both years have the dedicated `propertyRelief` entries, and the engine skips
  the old entry when the school-tax credit is present. The statutory credits continue. The homeowner maximum
  rises from $1,500 to $1,600, and the ordinary renter maximum rises from $575 to $625, with the senior top-up
  increasing from $328.57 to $357.14. [2025 MB479][mb-479], [S.M. 2025, c. 48, ss. 18, 21 and 52][mb-2025-budget-law],
  [Property-tax relief verification](../22-property-tax-relief.md#slice-2-223-bc-and-manitoba-built).
- **Removed `carbon`.** The federal closure also applies to Manitoba.

## Federal carbon closure affecting Alberta, Saskatchewan and Manitoba

Federal gasoline fuel charge was 17.61¢/L through March 31, 2025 and zero from April 1, 2025. CRA shows the
January 2025 quarterly payment from the 2023 base year and the final April 2025 payment from the 2024 base year.
The charge and consumer rebate both have zero 2026 calendar-year activity in these three provinces, which accounts
for all three `carbon` removals. [CRA fuel charge rates][federal-carbon-rates],
[CRA rebate history][federal-carbon-credit].

## Source index entries for the merged audit

The dates and SHA-256 hashes refer to the cached publications. The Saskatchewan statute download worked with
`curl` after `fetch-source` reported a connection failure. Its text extract uses the same repository helper.

| Year | Name | Title | URL | Fetched | SHA-256 of the original |
| --- | --- | --- | --- | --- | --- |
| 2025 | [343-bc-seniors-payment-range][bc-senior-min] | B.C. Senior’s Supplement payment range, May 2025 | https://archive.news.gov.bc.ca/releases/news_releases_2024-2028/2025SDPR0004-000463.pdf | 2026-12-01 | `b8a72a85e655fd662baeff9c21b9fd87bdf6b97fa8aeb1a35293834109d7257e` |
| 2025 | [343-sk-personal-income-tax][sk-2025] | 2025 Personal Income Tax Structure | https://www.saskatchewan.ca/Residents/Taxes-and-Investments/Personal-Income-Tax/2025-personal-income-tax-structure | 2026-12-01 | `d22b1bbb3f1886909b7a7957ea19e2b9dcad2c1287b2e6ae9ad892566f7439db` |
| 2026 | [343-bc-income-tax-act][bc-ita] | British Columbia Income Tax Act | https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96215_01 | 2026-12-01 | `4332681b96389c225cfc756a532cc7ee8c52a9ad698a6cae678044b5b50be9a5` |
| 2026 | [343-mb-td1][mb-td1] | 2026 Manitoba Personal Tax Credits Return | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/td1mb/td1mb-26e.pdf | 2026-12-01 | `d1612080a167246086a81f1ae80c13b8a5b8baa1b39d9733798c1e881249c5ae` |
| 2026 | [343-mb-td1-worksheet][mb-td1-ws] | Worksheet for the 2026 Manitoba Personal Tax Credits Return | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/td1mb-ws/td1mb-ws-26e.pdf | 2026-12-01 | `86145ad54311053e7abc30665f044766aa853707dd9ad5e68fe6d031fc2d347f` |
| 2026 | [343-sk-budget][sk-budget] | Saskatchewan 2026–27 Budget | https://budget.saskatchewan.ca/f/47i547mqkjc4xevocxv2v7hr9ptn36/2026-27-Budget-Document-WEB.pdf | 2026-12-01 | `f60de1b36c40e2384c54e559403744b0bee9336bb2abc51c21f458282554cc1b` |
| 2026 | [343-sk-income-tax-act][sk-ita] | Saskatchewan Income Tax Act, 2000 | https://publications.saskatchewan.ca/api/v1/products/583/formats/806/download | 2026-12-01 | `ea60d22a777ca65a8236c1451e26846c16b6a1d750969283f94e36e5b34625a1` |
| 2026 | [343-sk-personal-income-tax][sk-2026] | 2026 Personal Income Tax Structure | https://www.saskatchewan.ca/residents/taxes-and-investments/personal-income-tax/2026-personal-income-tax-structure | 2026-12-01 | `e101e9a51bc016191634348075b1091d66f45b62f48ac8236385ea81e8be4d1d` |
| 2026 | [343-sk-td1][sk-td1] | 2026 Saskatchewan Personal Tax Credits Return | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/td1sk/td1sk-26e.pdf | 2026-12-01 | `6090fb3af592bd051f4ef64be0f962f08b72471e4834ac45241787708c7fd5ab` |

[ab-fuel-current]: ../2026/sources/alberta-tax-levy-rates.txt
[ab-fuel-history]: ../2026/sources/alberta-historical-fuel-tax-rates.txt
[ab-rates-25]: ../21-provincial-supplements/sources/ab-january-2025.txt
[ab-rates-26]: ../21-provincial-supplements/sources/ab-july-2026.txt
[ab-reg]: ../2019/sources/196-ab-general-regulation.txt
[bc-assistance-reg]: https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/263_2002
[bc-carbon-credit]: ../2025/sources/carbon-bc-rebates.txt
[bc-carbon-rates]: ../2025/sources/carbon-bc-2024-rates.txt
[bc-hog-reg]: ../22-property-tax-relief/sources/bc-hog-regulation.txt
[bc-income-table]: ../21-provincial-supplements/sources/bc-income-tables.txt
[bc-ita]: ../2026/sources/343-bc-income-tax-act.txt
[bc-senior-2026]: ../21-provincial-supplements/sources/bc-rate-2026.txt
[bc-senior-indexation]: ../2026/sources/343-bc-seniors-indexation.txt
[bc-senior-min]: ../2025/sources/343-bc-seniors-payment-range.txt
[bc-senior-policy]: ../21-provincial-supplements/sources/bc-policy.txt
[bc-senior-rates]: ../2026/sources/343-bc-seniors-program-rates.txt
[bc-senior-repeal]: https://www.bclaws.gov.bc.ca/civix/document/id/lc/bcgaz2/v64n08_108-2021
[bc-t5007]: ../21-provincial-supplements/sources/bc-tax-slip.txt
[cra-t5007]: ../21-provincial-supplements/sources/atlantic-phase2-cra-t5007-guide.txt
[federal-carbon-credit]: ../2025/sources/carbon-federal-rebates.txt
[federal-carbon-rates]: ../2025/sources/carbon-federal-rates.txt
[mb-2025-budget-law]: ../2026/sources/343-mb-budget-amendments.txt
[mb-479]: ../21-provincial-supplements/sources/mbqc-mb-479-2025.txt
[mb-guide]: https://www.canada.ca/en/revenue-agency/services/forms-publications/tax-packages-years/general-income-tax-benefit-package/manitoba/5007-pc.html
[mb-ita]: ../2026/sources/343-mb-income-tax-act.txt
[mb-junior-grid]: ../21-provincial-supplements/sources/mbqc-phase2-junior-original-129-2008.txt
[mb-junior-reg]: ../21-provincial-supplements/sources/mbqc-mb-junior-regulation.txt
[mb-senior-grid]: ../21-provincial-supplements/sources/mbqc-phase2-senior-original-128-2008.txt
[mb-td1]: ../2026/sources/343-mb-td1.txt
[mb-td1-ws]: ../2026/sources/343-mb-td1-worksheet.txt
[sk-2025]: ../2025/sources/343-sk-personal-income-tax.txt
[sk-2026]: ../2026/sources/343-sk-personal-income-tax.txt
[sk-budget]: ../2026/sources/343-sk-budget.txt
[sk-ita]: ../2026/sources/343-sk-income-tax-act.txt
[sk-sip]: ../21-provincial-supplements/sources/sk-regulations.txt
[sk-td1]: ../2026/sources/343-sk-td1.txt
[t4114-25]: ../2025/sources/t4114-25.txt
[t4114-26]: ../2026/sources/t4114-26.txt
