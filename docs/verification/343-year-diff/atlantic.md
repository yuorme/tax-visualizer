# Atlantic 2025–2026 year-diff audit (#343)

Data collector Codex Sol (`gpt-6.2-sol`), effort `xhigh`. Audited December 1, 2026, with `year-diff` from
PR #388 at `0ecbe45`. The counts cover originally flagged scalar values. Comments go in the 2026 files.

| Province file | Unchanged flags explained by comment | Corrected | Still flagged | Large changes confirmed | Original structural rows audited |
| --- | ---: | ---: | ---: | ---: | ---: |
| `NB.yaml` | 10 | 0 | 0 | 0 | 3 |
| `NS.yaml` | 16 | 0 | 10 | 10 | 4 |
| `PE.yaml` | 9 | 1 | 0 | 2 | 8 |
| `NL.yaml` | 20 | 0 | 0 | 8 | 5 |

The comparison dropped from 660 to 604 unchanged flags overall. PEI's correction changes the old
`childAmount.estimated` and `claimants.childAmount.estimated` additions into removals of the two full fields.

## New Brunswick

- Income Tax Act ss. 51(3)–(4) set the $250 Child Tax Benefit per child and its $20,000 reduction threshold, plus
  the Working Income Supplement's $3,750 earned-income floor, $250 family maximum and $20,921 reduction threshold.
  Section 52.02(2) sets the HST credit's $300 adult, $300 spouse, $100 child and $35,000 reduction threshold.
  Section 24(1) sets the $1,000 pension cap outside s. 16.1 indexation. [New Brunswick Income Tax Act][nb-act].
- Both added `estimated` fields concern the 2026 low-income tax reduction. Section 49.1(3) provides for unused
  balance transfers. The 2025 NB428 applies the reduction after the foreign tax credit and shows how to transfer
  the unused balance. Filing detail and claimant allocation continue provisionally pending the 2026 form.
  From the published 2025 threshold, `$21,920 × 1.02 = $22,358.40` gives the estimated whole-dollar $22,358.
  Section 49.1(2)(a) rounds the reduction up. `(22,358 − 13,664) × 0.094 = 817.236` gives $818.
  Section 16.1 indexes from the prior unrounded base, so the 2026 threshold remains provisional.
  [Act][nb-act], [2025 NB428][nb-form], [T4032NB][nb-index].

## Nova Scotia

- Income Tax Act s. 10I(2) fixes $100 per eligible month for a young child, annualized to $1,200. Section 22A(4)
  expressly excludes the $30,828 age amount threshold from indexation. Section 10H fixes the $1,173 pension cap
  outside s. 22A. Section 36B sets the $1,000 age tax credit and its $24,000 taxable-income cutoff.
  [Age, pension and young-child sections][ns-act], [indexation and low-income reduction sections][ns-index].
- Child Benefit Regulations ss. 3–4 set the $26,000 and $34,000 cutoffs. Affordable Living Tax Credit Regulations
  s. 3 fixes the $255 base, $60 per child and $30,000 threshold. Senior Citizens' Property Tax Rebate Regulations
  s. 7 sets the $15 minimum and $800 maximum. The GIS tax refund regulation s. 6(3)–(5) sets the $50 positive
  minimum and ordinary $10,000 cap. Section 7 provides for discretionary excess refunds on application.
  [Child Benefit][ns-child], [Affordable Living Tax Credit][ns-affordable], [property tax rebate][ns-rebate],
  [GIS refund][ns-gis].
- Halifax Table T raises the five income ceilings from $33,000/$37,000/$41,000/$45,000/$49,000 to
  $39,000/$44,000/$49,000/$54,000/$59,000. In AO10 s. 6.1, take 1% of each midpoint, round to the nearest $10
  and compare with the $100 floor. With ties rounded up, the old amounts are $170/$350/$390/$430/$470 and the
  new amounts are $200/$420/$470/$520/$570. The new first-band midpoint of $19,500 gives $195, rounded to $200.
  Section 4.4(a)–(d) gives the lowest income band 100% of the applicable maximum in the current and preceding tables.
  [2025/26 Table T][halifax-25], [2026/27 Table T][halifax-26], [AO10][halifax-order].
- **Still flagged** in the Halifax current table are the five published minimum-payable floors above and the five
  tax-band values (upper limits $2,500 and $3,500, maxima $1,200/$1,300/$1,400). The 2026/27 guide repeats
  the 2025/26 minimum-payable row despite the new AO10 midpoint results. Actual administration at low bills is
  unresolved. Both guides publish the same tax-band limits and maxima. AO10 ss. 4.3–4.4 derive them from the
  prior year's average residential bill, so the guides establish equal published values with no freeze.
  [2025/26 Table T][halifax-25], [2026/27 Table T][halifax-26], [AO10][halifax-order].
- Added claimant `estimated` flags carry forward the 2025 NS428 rules for the lower-net-income young-child
  claimant and the family low-income tax reduction. NS(S2) excludes the young-child amount from transfers.
  The 2025 return applies the low-income reduction after the foreign tax credit and permits only one claim.
  The 2026 `propertyTax.estimated` flag reflects the derived Halifax rate. The city components sum to
  `0.798 + 0.015 + 0.008 + 0.014 + 0.300 = $1.135 per $100`. The province publishes a combined 2025/26 rate
  of $1.115 per $100. [NS428 guide][ns-guide], [2025 Schedule NS(S2)][ns-s2], [municipal rates audit][property].

## Prince Edward Island

- **Correction** removes the 2026 $1,200 young-child amount and its claimant setting. Bill 23, enacted as
  2026 c. 12, repeals Income Tax Act s. 9(5) effective January 1, 2026 (ss. 2 and 10(1)). The 2025 Act and PE428
  still set $100 per eligible month. Removing the 2026 amount also removes its two provisional metadata additions.
  [2025 Act][pe-act-25], [2025 PE428 guide][pe-guide], [Bill 23][pe-bill], [2026 Act][pe-act-26].
- Sections 9(2)–(3) set the $6,510 age amount, $36,600 age threshold and $1,000 pension cap. Section 32(2) sets
  the $350 individual and spouse/eligible-dependant amounts, $300 per eligible child and $250 per eligible senior.
  Section 32(5) permits adjustment by regulation. Sections 32(3)–(4) provide for one claimant and transfer of the
  unused balance. The added `claimants.lowIncomeReduction.estimated` flag covers continuation of the 2025 PE428
  filing order, which calculates the reduction and unused amount before the foreign tax credit.
  [2026 Act][pe-act-26], [2025 PE428][pe-form].
- Bill 23 ss. 1 and 10(1) end the former top 19% bracket at $200,000 and add the 20% bracket above it from
  January 1, 2026. Sections 9 and 10(2) raise the July 2026 Child Benefit by $50 in both bands, including the
  flagged $240 to $290. Income Tax Act s. 36.3.1(2) fixes the $45,000 and $80,000 cutoffs. At precisely $80,000
  the statute still pays the second-band amount. The engine uses a strict upper bound in both years. Exact
  inclusion of that endpoint needs a change outside the assigned files. [2025 Act][pe-act-25], [Bill 23][pe-bill],
  [2026 Act][pe-act-26].
- The PEI Sales Tax Credit gives $110 for the individual and $55 for a spouse or eligible dependant, plus up to
  $55 at 0.5% of income above $30,000, with a 2% reduction above $50,000. Bill 23 ss. 7–8 and 10(2) put the Essentials
  Benefit schedule into effect July 1, 2026. The annual maximum is $310 single or $365 for a couple or single
  parent, reduced by 1% of adjusted family income over $95,000 with a $175 annual minimum. The CRA issued July
  and October payments under the old name and began using the new name in November. The model shows annual
  amounts. [RC4210-25][rc4210], [Bill 23][pe-bill], [2026 Act][pe-act-26], [CRA transition][pe-benefits].
- IRAC confirms gasoline tax of 8.47¢ per litre before its temporary suspension on September 26, 2026. The
  published suspension runs through January 31, 2027, which accounts for the replacement by a dated schedule.
  [PEI 2025 gasoline rates][pe-fuel-25], [IRAC 2026 notice][pe-fuel-26].

## Newfoundland and Labrador

- NLR 32/16 s. 3(a) fixes the ordinary income supplement ($254 base, up to $266 extra above $15,000, $69 spouse,
  $231 child and $40,000 reduction threshold). Section 3.1 indexes only the senior portion in s. 3(c). The same
  six ordinary amounts appear in both semiannual schedules to calculate whether the quarterly payment is small.
  The Income Tax Act, 2000 sets the $10 threshold in s. 34(10), and the $1,000 pension cap in s. 9(3) lies outside
  s. 6.1 indexation. [Income Supplement and Seniors' Benefit Regulations][nl-senior], [Income Tax Act][nl-act].
- The Basic Personal Amount goes from $11,067 on the 2025 NL428 to $13,094. SNL 2026 c. 14 ss. 1 and 5 put the
  budget increase into effect January 1, 2026, supporting the added `basicPersonalAmountChange` metadata.
  [2025 NL428][nl-form], [SNL 2026 c. 14][nl-bpa].
- NLR 18/26 s. 3 sets the individual low-income reduction at $997 for 2025 and $842 for 2026. The two added
  `estimated` fields cover carryover of the 2025 NL428 filing order and unused-balance transfer procedures, and
  the derivation of 2026 thresholds ($23,928 and $40,460 on the 2025 form multiplied by 1.011 and rounded to
  $24,191 and $40,905). [#77 audit][prior], [NLR 18/26][nl-reduction], [2026 T4032NL][nl-index].
- NLR 9/24 and NLR 16/26 confirm the July 2026 Child Benefit threshold increase from $17,397 to $20,397.
  The one-, two- and three-child reduction rates change from 16.10%/33.18%/51.51% to 10.61%/21.86%/33.94%.
  Each additional child's increment goes from 19.71 to 12.98 percentage points, as verified in #77.
  [NLR 9/24][nl-child-25], [NLR 16/26][nl-child-26], [#77 audit][prior].
- The second-half Seniors' Benefit schedule maximum goes from $1,551 (July 2025) to $1,882 (July 2026).
  NLR 17/26 sets the July 2026 amount and suspends 2026 indexation of that senior schedule. Full eligibility
  across both halves of calendar 2026 gives `($1,551 + $1,882) / 2 = $1,716.50`.
  [Seniors' Benefit audit][senior-audit], [NLR 17/26][nl-senior-26].
- The 7.5¢ per litre gasoline rate from 2025 continues in 2026 until December 1. SNL 2026 c. 20 provides
  the zero rate from that date through March 31, 2027, supporting the replacement by a dated schedule.
  [2025 tax reduction extension][nl-fuel-25], [SNL 2026 c. 20][nl-fuel-26], [gasoline audit][nl-fuel-audit].

## Carbon removal in all four files

The federal fuel charge went to zero on April 1, 2025, and the final scheduled Canada Carbon Rebate payment
started April 22, 2025. The four 2026 files therefore drop the 2025 `carbon` program, including the estimated
heating charge and quarterly rebates. [CRA fuel charge rates][carbon-rates], [CRA administration][carbon-rebates].

## PEI result impact

For two adults each with $30,000 of taxable income in 2026 and a child eligible all year under the former rule,
the repealed credit was $1,200 × 9.5%, or $114. Tax before that credit is `2 × ($30,000 − $15,000) × 9.5% = $2,850`
with no other credits or deductions. With the old credit it was $2,736. In the full calculator, the effect is
up to $114 more provincial income tax per formerly qualifying child, subject to the lower-income claimant's
available tax and interactions with other reductions. The related household tax totals, rates and counterfactuals
can move. [2025 PE428][pe-form], [2026 Act][pe-act-26], [Bill 23][pe-bill].

A read-only comparison reproduced the previous PE snapshots and counted these changed cases.

| Golden fixture | Affected 2026 PE cases |
| --- | ---: |
| `tests/golden/2026.json` | 56, first seen at scenario 5 |
| `tests/golden/other-income-original.json` | 3, scenarios 153–155 |
| `tests/golden/features/pei-young-children.json` | 26 |

In shared scenario 5 the $18.4537 young-child credit goes to zero and the low-income reduction rises by the
same amount. In original other-income scenario 153 the full $114 credit goes to zero, raising household
income tax from $14,419.8333 to $14,533.8333 and net total from $9,830.8443 to $9,944.8443.

`npm test` reported 12,696 passes and 32 failures, all from the repeal. The three fixtures above account for
28 failed tests. The annual and original other-income checks each stop at their first difference. Three further
assertions in `tests/pei-young-children.test.ts` expect the amount, claimant and footer text to continue in 2026.
The fourth is `tests/claimants-audit.test.ts`, whose independent worksheet in `tests/claimants-forms.ts` still
assigns PE $1,200 in 2026. The data-driven 2026 footer drops the credit. The historical footer's coverage sentence
in `src/ui/notes.ts` still describes 2026 as provisional. Those tests and the historical footer need updates
outside this collector's files.

## Source index rows

2025

```markdown
| [343-pe-income-tax-act](343-pe-income-tax-act.txt) | Prince Edward Island Income Tax Act, July 1 2025 consolidation | https://www.princeedwardisland.ca/sites/default/files/legislation/i-01-income_tax_act.pdf | 2026-12-01 | `4b50ee73ca3e3d968b2db5e2806752b8a18c33775478f5e222e364ea0b089ede` |
```

2026

```markdown
| [343-nb-2026-indexation](343-nb-2026-indexation.txt) | CRA T4032NB, New Brunswick indexation for 2026 | https://www.canada.ca/content/dam/cra-arc/migration/cra-arc/tx/bsnss/tpcs/pyrll/t4032/2026/t4032-nb-1-26e.pdf | 2026-12-01 | `2e55fa6874cac8062b00523990abe87646fb8e752caf2099fd999288226d8c98` |
| [343-nb-income-tax-act](343-nb-income-tax-act.txt) | New Brunswick Income Tax Act, indexation and audited provisions | https://laws.gnb.ca/en/pdf/cs/N-6.001.pdf | 2026-12-01 | `e8658fc9237437ccec4974dedd9f0058a26d5af1216d83337c5d0f1f0d15e624` |
| [343-nl-basic-personal-amount](343-nl-basic-personal-amount.txt) | SNL 2026 c. 14, An Act to Amend the Income Tax Act, 2000 | https://www.assembly.nl.ca/legislation/sr/annualstatutes/2026/2614.chp.htm | 2026-12-01 | `abdd41d11d615abe9a971d6b434c83bbf6686fbc255d349cfea3fe43c69bbc3e` |
| [343-ns-affordable-living](343-ns-affordable-living.txt) | Nova Scotia Affordable Living Tax Credit Regulations | https://novascotia.ca/JUST/REGULATIONS/regs/incaffordable.htm | 2026-12-01 | `7668215fb94bd44adeaee5f1bd47b6cd05039738dfc10080e01e8a7ab27f1881` |
| [343-ns-child-benefit](343-ns-child-benefit.txt) | Nova Scotia Child Benefit Regulations | https://novascotia.ca/just/REGULATIONS/regs/incchild.htm | 2026-12-01 | `7f004a4c40caa7308942d0210317422f2eb4ed4324cabad05bbb96158dc3eb9f` |
| [343-ns-income-tax-act-credits](343-ns-income-tax-act-credits.txt) | Nova Scotia Income Tax Act, age, pension and young-child credits | https://nslegislature.ca/sites/default/files/legc/statutes/income%20tax.pdf | 2026-12-01 | `0264112ce483a3054e061a75968d6f6616c5d2619addddcb5e114460f84814d4` |
| [343-pe-benefits](343-pe-benefits.txt) | CRA Prince Edward Island child and essentials benefits | https://www.canada.ca/en/revenue-agency/services/child-family-benefits/provincial-territorial-programs/province-prince-edward-island.html | 2026-12-01 | `2b724f2b3218df2375074c6b4d5b21ad1a4be98ae91dcdbb6e11819a2e384a8c` |
| [343-pe-bill-23](343-pe-bill-23.txt) | PEI Bill 23, An Act to Amend the Income Tax Act | https://docs.assembly.pe.ca/download/dms?fileName=Bill+23+Income+Tax+Act_INTRODUCED.pdf&objectId=4978726e-8527-4271-ba3b-758c54d67693 | 2026-12-01 | `d1e524c60947df642a1610a7ace0e130c545f6505cd329f55bf575d201b65e1c` |
| [343-pe-income-tax-act](343-pe-income-tax-act.txt) | Prince Edward Island Income Tax Act, July 1 2026 consolidation | https://www.princeedwardisland.ca/sites/default/files/0432/I-01-Income%20Tax%20Act_1.pdf | 2026-12-01 | `a96492409a83bfd2ffed99e4ffe3366feaf24474d6fd782bb5300c574a328d3f` |
```

[nb-act]: ../2026/sources/343-nb-income-tax-act.txt
[nb-form]: ../138-senior-credit-rules/sources/nb-428-2025.txt
[nb-index]: ../2026/sources/343-nb-2026-indexation.txt
[ns-act]: ../2026/sources/343-ns-income-tax-act-credits.txt
[ns-index]: ../2026/sources/77-ns-income-tax-act.txt
[ns-child]: ../2026/sources/343-ns-child-benefit.txt
[ns-affordable]: ../2026/sources/343-ns-affordable-living.txt
[ns-rebate]: ../22-property-tax-relief/sources/atlantic-ns-rebate-regulations.txt
[ns-gis]: ../21-provincial-supplements/sources/atlantic-ns-tax-refund.txt
[halifax-25]: ../22-property-tax-relief/sources/atlantic-ns-halifax-guide-2025.txt
[halifax-26]: ../22-property-tax-relief/sources/gap-municipal-halifax-guide-2026.txt
[halifax-order]: ../22-property-tax-relief/sources/atlantic-ns-halifax-ao10.txt
[ns-guide]: ../2025/sources/ns-guide-2025.txt
[ns-s2]: ../138-senior-credit-rules/sources/ns-s2-2025.txt
[property]: ../87-city-property-tax.md
[pe-act-25]: ../2025/sources/343-pe-income-tax-act.txt
[pe-act-26]: ../2026/sources/343-pe-income-tax-act.txt
[pe-bill]: ../2026/sources/343-pe-bill-23.txt
[pe-guide]: ../2025/sources/pe-guide-2025.txt
[pe-form]: ../138-senior-credit-rules/sources/pe-428-2025.txt
[pe-benefits]: ../2026/sources/343-pe-benefits.txt
[pe-fuel-25]: ../2025/sources/pei-gasoline-tax-rates.txt
[pe-fuel-26]: ../2026/sources/irac-pei-provincial-gas-tax-removal.txt
[nl-act]: ../21-provincial-supplements/sources/atlantic-phase2-nl-act.txt
[nl-senior]: ../21-provincial-supplements/sources/atlantic-nl-benefit-regulations.txt
[nl-senior-26]: ../21-provincial-supplements/sources/atlantic-nl-benefit-2026-amendment.txt
[nl-form]: ../2025/sources/nl-childcare-credit.txt
[nl-bpa]: ../2026/sources/343-nl-basic-personal-amount.txt
[nl-reduction]: ../2026/sources/77-nl-low-income-reduction.txt
[nl-index]: ../2026/sources/77-nl-2026-indexation.txt
[nl-child-25]: ../2025/sources/77-nl-child-reduction-2025.txt
[nl-child-26]: ../2026/sources/77-nl-child-reduction-2026.txt
[nl-fuel-25]: ../2025/sources/nl-gas-tax-reduction-continued.txt
[nl-fuel-26]: ../2026/sources/89-nl-revenue-admin-no3-2026.txt
[nl-fuel-audit]: ../89-nl-gas-tax.md
[prior]: ../77-year-diff/README.md
[senior-audit]: ../21-provincial-supplements.md#newfoundland-and-labrador
[rc4210]: ../2025/sources/rc4210-25.txt
[carbon-rates]: ../2025/sources/carbon-regional-2025-federal-rates.txt
[carbon-rebates]: ../2025/sources/carbon-regional-2025-nu-cra-dates.txt
