# #310 Manitoba seniors' property-tax relief, 2019–2024

Research only, checked 2026-11-28. Class: Data. Model: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Refs #310; implementation depends on #232. No application data, engine, tests or goldens change here.

## Implementation finding

**Do not backdate the 2025 homeowner programs by changing their maxima.** HATC did not exist in
2019–2024. Its predecessor EPTC had a senior income test, and the seniors school rebate used a tax-due-date
eligibility rule and, from 2021, a reduced school-tax base. The age-55 School Tax Credit for Homeowners
also existed throughout these six years and disappeared in 2025. It needs separate historical behavior.

The **2022–2024 Renters Tax Credit fits the 2025 renter handler**, with the exact YAML below. There was
no separate Renters Tax Credit in 2019–2021: tenants instead used the EPTC's rent-based occupancy cost.
Omit the nonexistent program's YAML, rather than declaring a zero entitlement.

Four official-source differences must survive the handoff: the 2021 rebate's $353 paper-form cap versus
$352.50 statutory cap; the 2019–2020 age-55 credit's optional income table; its advance-dependent
statutory residual versus the forms' total-entitlement deduction; and the 2022–2024 age-55 credit's
different residual-tax ordering. Use the statutory basis for both residual calculations, retaining the
administrative discrepancies and counterexamples below.

## Sources and precise locations

All sources below are government publications. Existing caches are reused. Page numbers are PDF page
numbers unless identified as printed pages; form line numbers identify figures whose extraction order varies.
Each new `310-mb-` extract contains its original URL, fetch date and original-file hash.

| ID | Cached source and original | Locations used |
|---|---|---|
| F19 | [2019 MB479](../2019/sources/provincial-5007-tc.txt), [CRA PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5007-tc/5007-tc-19e.pdf) | p.1 lines 1–6; p.2 lines 20–30; p.3 lines 32–40; p.4 lines 43–59 |
| F20 | [2020 MB479](../2020/sources/provincial-5007-tc.txt), [CRA PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5007-tc/5007-tc-20e.pdf) | p.1 lines 1–6; p.2 lines 20–30; p.3 lines 32–40; p.4 lines 43–59 |
| F21 | [2021 MB479](../2021/sources/provincial-5007-tc.txt), [CRA PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5007-tc/5007-tc-21e.pdf) | p.1 lines 1–6; p.2 lines 20–32; p.3 lines 34–44; p.4 lines 47–66 |
| F22 | [2022 MB479](../2022/sources/provincial-mb479.txt), [CRA PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5007-tc/5007-tc-22e.pdf) | p.2 lines 20–33; pp.2–3 lines 35–44; p.3 lines 46–56; p.4 lines 59–76 |
| F23 | [2023 MB479](../2023/sources/provincial-mb479.txt), [CRA PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5007-tc/5007-tc-23e.pdf) | p.2 lines 20–33; pp.2–3 lines 35–44; p.3 lines 46–56; p.4 lines 59–76 |
| F24 | [2024 MB479](../2024/sources/rule-mb479-2024.txt), [CRA PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5007-tc/5007-tc-24e.pdf) | p.2 lines 20–33; p.3 lines 35–44; p.4 lines 47–57; p.5 lines 60–77 |
| L19 | [Income Tax Act, 3 June 2019–5 November 2020](../2019/sources/310-mb-income-tax-act.txt) | pp.78–82 s.5.3; pp.82–85 s.5.4; pp.85–86 s.5.5; pp.86–90 s.5.5.1; pp.90–91 s.5.6 |
| L20 | [Income Tax Act, 6 November 2020–30 March 2021](../2020/sources/310-mb-income-tax-act.txt) | pp.78–82 s.5.3; pp.82–85 s.5.4; pp.85–86 s.5.5; pp.86–90 s.5.5.1 |
| L21 | [Income Tax Act, 14 October 2021–31 March 2022](../2021/sources/310-mb-income-tax-act.txt) | pp.78–83 s.5.3; pp.83–85 s.5.4; pp.85–86 s.5.5; pp.87–90 s.5.5.1 |
| L22 | [Income Tax Act, 3 November 2022–2 April 2023](../2022/sources/310-mb-income-tax-act.txt) | pp.78–82 s.5.3; pp.82–84 s.5.4; pp.84–86 s.5.5; pp.86–89 s.5.5.1; pp.95–96 s.5.6.1 |
| L24 | [Income Tax Act, 7 November–31 December 2024](../2024/sources/310-mb-income-tax-act.txt) | pp.75–80 s.5.3; pp.80–82 s.5.4; pp.82–84 s.5.5; pp.84–87 s.5.5.1; pp.93–95 s.5.6.1 |
| A21 | [S.M. 2021 c.55](../2021/sources/310-mb-school-rebate-amendment.txt), [enactment](https://web2.gov.mb.ca/laws/statutes/2021/c05521e.php) | ss.9–13 amend the credits; s.18 repeals M.R.27/2021; s.19 commencement; assent 20 May 2021 |
| R21 | [M.R.27/2021](../2021/sources/310-mb-school-reduction-regulation.txt), [original regulation](https://web2.gov.mb.ca/laws/regs/annual/2021/027.pdf) | p.1 s.1, 2021 EPTC advance; registered 9 April 2021 |
| A22 | [S.M. 2022 c.45](../2022/sources/310-mb-renter-credit-amendment.txt), [enactment](https://web2.gov.mb.ca/laws/statutes/2022/c04522e.php) | ss.9–14; s.77(6)–(8) makes the relevant changes effective 1 January 2022 |
| R22 | [M.R.45/2022](../2022/sources/310-mb-applicable-percentage-regulation.txt), [original regulation](https://web2.gov.mb.ca/laws/regs/annual/2022/045.pdf) | p.1 s.2 gives 62.5% for 2022, 50% from 2023; registered 12 April 2022 |
| B22 | [Budget 2022 tax measures](../2022/sources/provincial-mb-school-tax-rebate.txt), [province](https://www.gov.mb.ca/budget2022/tax-and-fee-measures.html) | Education Property Tax Credits and Rebates table; New Renters Tax Credit section |
| B23 | [Budget 2023 bulletin](../2023/sources/310-mb-budget.txt), [province PDF](https://www.gov.mb.ca/finance/taxation/pubs/bulletins/2023budget.pdf) | p.1 School Tax Rebate and proportional offsets |
| B24 | [Budget 2024 bulletin](../2024/sources/rule-mb-budget-2024.txt), [province PDF](https://www.gov.mb.ca/finance/taxation/pubs/bulletins/2024budget.pdf) | pp.1–2: 2024 amounts, bill delivery and 2025 replacements |
| A24 | [S.M. 2024 c.35](../2024/sources/310-mb-2025-transition-act.txt), [enactment PDF](https://web2.gov.mb.ca/laws/statutes/2024/pdf/c03524.pdf) | pp.16–22 ss.15–23; p.36 s.35; pp.56–58 s.78(5)–(9), (20)–(23) |
| R-EPTC | [M.R.166/2001, consolidated through M.R.181/2004](../2019/sources/310-mb-eptc-regulation.txt) | ss.2–5 residence/designation and special ownership arrangements; s.10 sale apportionment; repealed 1 January 2025 |
| T19 | [2019 CRA income table](../2019/sources/310-mb-guide-table.txt), [guide PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5007-pc/5007-pc-19e.pdf) | PDF p.21, printed p.77, Homeowners' school tax credit table |
| T20 | [2020 CRA income table](../2020/sources/310-mb-guide-table.txt), [guide PDF](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5007-pc/5007-pc-20e.pdf) | PDF p.16, printed p.52, Homeowners' school tax credit table |

Annual official program instructions are also cached in the [2019](../2019/sources/mb-guide.txt),
[2020](../2020/sources/mb-guide.txt), [2021](../2021/sources/mb-guide.txt),
[2022](../2022/sources/mb-guide.txt), [2023](../2023/sources/mb-guide.txt) and
[2024](../2024/sources/mb-guide.txt) CRA Manitoba guides. Use the named EPTC, renters, seniors school rebate
and School Tax Credit for Homeowners sections, including their medical-separation and moving subsections.

## Existence, form of relief and effective years

These are calendar taxation years, using the same year's family income and eligible costs, not July–June
benefit years. The MB479 credits are refundable even when no income tax is payable (each form's opening
instructions). An EPTC advance is the on-bill payment of part of the same credit, not a second award.

| Tax year | EPTC, including age-65 schedule | Seniors school rebate | Separate Renters Tax Credit | Age-55 homeowners school credit | Ordinary residential School Tax Rebate |
|---|---|---|---|---|---|
| 2019 | Refundable credit; owner advance possible | Refundable rebate | Did not exist; rent entered EPTC | Refundable credit; formula/table election | Did not exist |
| 2020 | Same | Same | Did not exist; rent entered EPTC | Same | Did not exist |
| 2021 | Credit reduced to 75% schedule | Rebate reduced to 75% schedule | Did not exist; rent entered EPTC | Credit; continuous taper replaces table | 25% of residential school tax; cheque |
| 2022 | Owner-only credit; 62.5% schedule | Rebate; 62.5% school-tax base | Refundable credit; new from 1 January | Credit; eligible-school-tax formula | 37.5%; cheque |
| 2023 | Owner-only credit; 50% schedule | Rebate; 50% school-tax base | Refundable credit | Credit | 50%; cheque |
| 2024 | Same | Same | Same | Same | 50%; on property-tax statement |

Sources: F19–F24 for annual existence/form; A21 Part 1 and B22–B24 for the ordinary rebate and delivery.
No listed MB479 program is a deferral or loan. HATC has **no YAML in any of 2019–2024**: A24 ss.18–19
replace EPTC and repeal the age-55 credit from 1 January 2025 under s.78(9). A24 ss.39–40 and s.78(23)
end the ordinary residential percentage rebate from that date. Do not confuse it with the senior rebate.

**Regulatory timing:** R21 temporarily set the 2021 advance to `min(525, 0.75 × schoolTax)`; A21 ss.13,
18 replaced that regulation with the same annual result on 20 May. R22 prescribed the 2022/2023 percentages;
A22 s.10 enacted them for those taxation years. A24 s.35(a), effective retrospectively from 1 January 2022
under s.78(20), later repealed R22. This is legislative replacement of annual rules, not a split-year award.
Use the final annual schedules, not an April or November fraction.

## Income, age and claimant facts

For every year, `I` below means **MB479 line 6 family income**, not household gross cash income or taxable
income: each person's line 23600 net income, plus UCCB/RDSP repayments, less UCCB/RDSP income, each result
floored at zero, then summed. F19–F24 p.1 provide the amounts and line locations. Medically required
separate residences exclude the other spouse's column. L19–L24 s.5.3(1) also define family income and
cohabitation; A22 s.10(1)(b) adds statutory split-income adjustments. The current handler's sum of floored
net incomes is a proxy where those adjustments are not represented by household inputs.

The forms permit the senior EPTC/rebate/renter schedule when the claimant **or spouse** is 65 by year-end.
The age-55 school credit requires the **claimant** to be 55, not merely the spouse (F19–F24's relevant
eligibility boxes; L19–L24 s.5.5(1)). Keep the same claimant for EPTC, senior rebate and homeowners school
credit. From 2022 the statute expressly prevents the spouse claiming EPTC while the other claims the
age-55 credit (A22 s.12). Do not create two credits for a couple.

One textual qualification predates 2022: L19/L20 s.5.4(4) and L21 s.5.4(4) describe the senior EPTC using
the individual's age, while F19–F21 instruct either spouse's age. Choosing the eligible older claimant
usually reconciles this; assessed-owner/advance restrictions in s.5.4(2.1) still need checking if a future
model explicitly supports unequal ownership. A blanket spouse-age shortcut is not proof of that edge case.

Historical senior rebate eligibility is tied to the **municipal tax due date**, including instalment-plan
definition, ownership/liability and principal residence (L19–L24 s.5.5.1(1)–(4); each guide's moving
subsection). The due date is local, not one province-wide numeric constant. On a sale before that date,
the qualifying new owner claims; after it, the old residence may qualify instead. There are estate/survivor
rules for death after age 65 before the due date. Unlike final 2025 law, there is no general rebate
`eligibleDays / daysInYear` multiplier. A24's initial 2025 amendments retained the due-date structure;
the final 2025 evidence in the #22 note includes the later 2025 replacement. Do not implement from A24 alone.

## Parameters: EPTC replaces the 2025 homeowner credit

`T` is gross eligible school tax before the advance and ordinary percentage rebate. `R` is eligible rent.
`q` is the applicable percentage below. `E` means total EPTC entitlement **including its advance**.
The ordinary School Tax Rebate is a separate amount `(1 − q) × T` from 2021. Never subtract it again
from a base already multiplied by `q`. The tax-return EPTC payment is `max(0, E − advance)`.
For a 2024 bill showing both the percentage rebate and EPTC advance, restore both when reconstructing
gross school tax. Restoring only the advance, as a 2025 HATC bill would require, understates `T`.
The 2021–2023 percentage-rebate cheque is not automatically an amount reflected on the tax notice
(B22–B24). Delivery changes gross/net accounting, not the annual entitlement.

| Effective tax year, from 1 January | q | Ordinary annual EPTC/maximum advance | Senior annual ceiling | Senior income reduction, starting at $0 | Cost cap | Figure locations |
|---|---:|---:|---:|---:|---|---|
| 2019 | 1 | 700 | 1,100 | 1%, maximum 400 | `T + 20% × R` occupancy cost | F19 p.2 lines 20–28; L19 ss.5.3(1), 5.4(3)–(4) |
| 2020 | 1 | 700 | 1,100 | 1%, maximum 400 | Same | F20 p.2 lines 20–28; L20 ss.5.3(1), 5.4(3)–(4) |
| 2021 | 0.75 | 525 | 825 | 0.75%, maximum 300 | `0.75 × (T + 20% × R)` | F21 p.2 lines 20–30; L21 ss.5.3(1), 5.4(3)–(4); A21 ss.9–10 |
| 2022 | 0.625 | 437.50 | 687.50 | 0.625%, maximum 250 | `0.625 × T`; owner only | F22 p.2 lines 20–31; L22 s.5.4(2)–(3); A22 ss.10–11 |
| 2023 | 0.5 | 350 | 550 | 0.5%, maximum 200 | `0.5 × T`; owner only | F23 p.2 lines 20–31; A22 s.10; B23 p.1 |
| 2024 | 0.5 | 350 | 550 | 0.5%, maximum 200 | `0.5 × T`; owner only | F24 p.2 lines 20–31; L24 s.5.4(2)–(3) |

Senior age is 65 throughout. For a full-year eligible senior, the ceiling is
`max(ordinary, seniorCeiling − seniorRate × I)`, capped by the cost column. Thus the top-up vanishes
at $40,000 income; it does not begin reducing at $40,000. These are published figures or the statute's
express `q ×` amounts, not estimates.

From 2022 the monetary ceiling is prorated by eligible ownership/residence days before comparison with
school taxes: `E = q × min(T, (1100 − min(400, 0.01 × I)) × eligibleDays / daysInYear)` for seniors.
Ordinary uses 700 in place of the senior expression. The forms print the algebraically equivalent
scaled ceiling. Use 365 days for 2022/2023 and 366 for 2024 (F22–F24 lines 29–31). Earlier occupancy
cost already concerns the qualifying residence/period; do not import the later day-prorated ceiling.
Mixed owner/renter years before 2022 use one combined occupancy cost, not two full credits.

Mobile homes have a separate change from **1 January 2024**, not the date of the November enactment:
A24 s.17(3), effective under s.78(8), adds s.5.3(1.3). For an owned mobile home on land the owner/spouse
does not own, school taxes become the home's actual school tax if assessable, otherwise 50% of its
municipal licence fee, **plus 10% of the land rental fee**. L24 pp.78–79 and the 2024 guide's mobile-home
section give the components. Earlier guides do not support backdating that new definition: the 2019
guide expressly reports lot rent as rent under the then-combined EPTC. An actual-school-tax input may
carry the eligible aggregate; deriving it from fees requires historical component rules and inputs,
not a new numeric maximum or a backdated 2025 school-tax definition.
No extra program ID is needed when the user supplies that aggregate. Automatic fee derivation is a new
rule shape that the current params cannot express: use a distinct credit-program shape, for example
`mb-education-property-senior-mobile-school-tax`, with the 0.5/0.1 coefficients in data, not year checks.

**Program decision:** `mb-homeowners-school-tax-credit` has only `max` and `reference`, so cannot express
these income tests or the earlier rental cost. New historical IDs are required. Suggested names:
`mb-education-property-senior-occupancy` for 2019–2021, and `mb-education-property-senior-school-tax`
for 2022–2024. `q`, ceilings, rates and rent share vary as data within each shape. No HATC YAML block
is valid for these years. Replace the existing ordinary EPTC calculation, preserving the general school
rebate already present in `mb-school-tax-credits[-rent-share]`; adding a whole EPTC would duplicate it.

## Parameters: historical seniors school rebate

For a qualifying full-year owner at the tax due date, the formula is:

```text
S = max(0, min(maximum, max(0, q × T − E)) − incomeRate × max(0, I − 40000))
```

Subtract **all EPTC claimable**, including the senior top-up and advance; declining the EPTC cannot enlarge
the rebate. The statute writes EPTC claim plus advance separately. Family income $63,500 is the exclusion
boundary on every form; on low-tax bills the actual rebate can reach zero sooner.

| Effective tax year, from 1 January | seniorAge | maximum, statutory | incomeRate | threshold | q applied to T | Figure locations |
|---|---:|---:|---:|---:|---:|---|
| 2019 | 65 | 470 | 0.02 | 40000 | 1 | F19 p.3 lines 32–40; L19 s.5.5.1(5)–(6) |
| 2020 | 65 | 470 | 0.02 | 40000 | 1 | F20 p.3 lines 32–40; L20 s.5.5.1(5)–(6) |
| 2021 | 65 | 352.50 | 0.015 | 40000 | 0.75 | F21 p.3 lines 34–44; A21 s.12; L21 s.5.5.1(5) |
| 2022 | 65 | 293.75 | 0.0125 | 40000 | 0.625 | F22 p.3 lines 46–56; L22 s.5.5.1(5) |
| 2023 | 65 | 235 | 0.01 | 40000 | 0.5 | F23 p.3 lines 46–56; A22 s.10; B23 p.1 |
| 2024 | 65 | 235 | 0.01 | 40000 | 0.5 | F24 p.4 lines 47–57; L24 s.5.5.1(5) |

**2021 precision:** F21 line 38 prints $353, and B22 rounds its comparison table to $353/$294 for
2021/2022. A21 s.12 and L21 explicitly use `q × 470`, giving **352.50**, not 353. F22 prints 293.75.
Use the statutory expression for a continuous entitlement model and document the filing discrepancy;
do not label either published figure estimated. At I=$63,500 the form's eligibility gate forbids a rebate,
even though using its rounded $353 cap alone would leave $0.50 after the $352.50 reduction.

**Program decision:** introduce, for example, `mb-senior-school-tax-rebate-due-date` for all six years,
with `schoolTaxFactor` in addition to the 2025 scalar keys and a dependency on historical EPTC. The
existing `mb-senior-school-tax-rebate` always reads the earlier HATC line and unscaled school tax, so
cannot run any of these years correctly just by changing `max`/`rate`. Even 2023/2024's identical
`235/0.01/40000/65` values do not make their rule shape identical to 2025.

## Parameters and pasteable YAML: Renters Tax Credit

| Effective tax year, from 1 January | seniorAge | ordinary | seniorMax | topUpMax | rate on I from $0 | Figure locations |
|---|---:|---:|---:|---:|---:|---|
| 2019 | — | — | — | — | — | No separate program; F19 p.2 EPTC |
| 2020 | — | — | — | — | — | No separate program; F20 p.2 EPTC |
| 2021 | — | — | — | — | — | No separate program; F21 p.2 EPTC |
| 2022 | 65 | 525 | 825 | 300 | 0.0075 | F22 pp.2–3 lines 35–44; A22 s.14, inserting s.5.6.1(3)–(5) |
| 2023 | 65 | 525 | 825 | 300 | 0.0075 | F23 pp.2–3 lines 35–44; same enacted s.5.6.1 |
| 2024 | 65 | 525 | 825 | 300 | 0.0075 | F24 p.3 lines 35–44; L24 s.5.6.1(3)–(5) |

For **each of 2022, 2023 and 2024**, paste this entry under that year's `propertyRelief` list. This is
the 2025/2026 key structure, with the contemporary display name. It replaces the ordinary renter credit
already computed in historical `credits`; the implementer must extend the skip/replacement integration
to avoid counting $525 twice. The handler itself needs no new program ID.

```yaml
propertyRelief:
  - name: Renters tax credit
    program: mb-renters-affordability-senior
    scope: provincial
    params: {seniorAge: 65, ordinary: 525, seniorMax: 825, topUpMax: 300, rate: 0.0075}
```

No `estimated: true`: the annual senior formula is explicitly enacted in A22 s.14. Ordinary $525 is
12 times the enacted $43.75 monthly amount, also printed as the annual amount in B22. For eligible months
`M`, the legal credit is `min(eligibleRent, (825 − min(300, 0.0075 × I)) × M / 12)` for seniors;
ordinary is `min(eligibleRent, 43.75 × M)`. One claimant per residence/month; occupancy must exceed half
the month's days; at most 12 months; an owner-occupied shared residence is excluded (s.5.6.1(2), (5)).
The current annual handler assumes all 12 months, as in 2025. Part-year precision needs months as an
input, not an invented yearly reduction. Eligible rent excludes meals/board; personal-care-home costs
have the specific 50% rule for amounts not claimed as medical expenses (s.5.6.1(1)).

At income $0/$35,000/$40,000, full-year senior renter awards are $825/$562.50/$525 with sufficient rent.
The annual formula has no cent discrepancy at $40,000 in these years.

## Historical age-55 School Tax Credit for Homeowners

This refundable credit is additional to EPTC and the senior rebate, subject to income and school/occupancy
cost caps. HATC's 2025 introduction repealed it; the #22 note's exclusion of it is **not** a historical
no-program finding. `seniorAge: 65` from the 2025 handlers cannot stand in for its claimant age 55.

| Effective tax year | Maximum before tax cap | Income taper above 15000 | Income endpoint | Residual-cost shape | Locations |
|---|---:|---:|---:|---|---|
| 2019 | 175 | 2%, or elected official table | 23750 formula; table pays $1 below 23800 | Three-way minimum including $160 school-tax floor; statutory residual depends on advance | F19 p.4 lines 43–52; L19 s.5.5(2)–(3); T19 |
| 2020 | 175 | 2%, or elected official table | Same | Same | F20 p.4 lines 43–52; L20 s.5.5(2)–(3); T20 |
| 2021 | 131.25 | 1.5% | 23750 | Remaining scaled occupancy cost after EPTC and S | F21 p.4 lines 47–59; A21 s.11; L21 s.5.5(2) |
| 2022 | 109.375 statutory; 109.38 form | 1.25% | 23750 | Eligible-school-tax formula; statute/form difference below | F22 p.4 lines 59–71; A22 s.12; L22 s.5.5(2) |
| 2023 | 87.50 | 1% | 23750 | Same statute/form difference | F23 p.4 lines 59–71; A22 ss.10, 12 |
| 2024 | 87.50 | 1% | 23750 | Same statute/form difference | F24 p.5 lines 60–72; L24 s.5.5(2) |

The dates are whole taxation years beginning 1 January; A21 defines its percentage by tax year and
A22 s.77(8) applies the replacement from 1 January 2022. The 2022 exact maximum is the statute's
`0.625 × 175`; retain it internally if using the continuous statute formula. The form explicitly prints
109.38, so its extra half-cent is an administrative precision difference, not an estimate.

For 2019/2020 let `C = T + 0.20 × R`. `E` still includes the advance. Let
`K = max(0, E − advance)` be the statutory tax-return EPTC amount under s.5.4(3)–(4), after deducting
the advance. Before the Rent Assist/social-assistance adjustments, the two calculations are:

```text
statute H = max(0, min(incomeAmount, max(0, T − 160 − S), max(0, C − K)))
CRA form H = max(0, min(incomeAmount, max(0, T − 160 − S), max(0, C − E)))
incomeAmount, statutory formula = max(0, 175 − 0.02 × max(0, I − 15000))
```

**Implementation basis: use the statute.** L19/L20 s.5.5(2)(c), PDF pp.85–86, subtract the EPTC amount
computed under s.5.4(3)–(4), PDF p.84, which has already deducted the school-tax reduction (advance).
Thus the statutory occupancy-cost residual is `C − (E − advance)` in the ordinary non-negative case.
F19/F20 p.4 lines 49–51 instead subtract line 28, the total entitlement before the advance, yielding
`C − E`. Keep that form calculation as an administrative discrepancy, not the model's entitlement basis.

For a full-year owner aged 60 with I=0, T=C=750, R=0, advance=700, E=700 and S=0, K is zero.
The income amount is 175 and the school-tax cap is `750 − 160 = 590`:

```text
statute H = min(175, 590, 750 − 0) = 175
CRA form H = min(175, 590, 750 − 700) = 50
```

The advance is therefore a required separate fact for the statutory calculation; a gross tax bill and
total EPTC entitlement alone are insufficient. With no advance in the same example, K=700 and both
calculations give 50. Do not assume an unknown advance is zero or deduct it a second time from `C`.

L19/L20 s.5.5(3) expressly allow an approved table instead of that income formula. T19/T20 pay 175 for
income under 15100, 173 for 15100–15199.99, then decline by $2 per $100 band, reaching $1 for
23700–23799.99 and zero from 23800. Both tables are cached in full. This is an election, **not** an
instruction to round every household's family income or to treat 23800 as the formula's zero endpoint.
For example, I=15050 gives formula 174 but elected table 175. Do not replace the table with a linear taper.

In 2021, `H = min(max(0, 131.25 − 0.015 × max(0, I − 15000)), max(0, q × C − E − S))`.
The $160 cap and table election were removed by A21 s.11. In 2022 the rental component disappears from
EPTC and s.5.5 is rewritten around eligible school taxes.

**2022–2024 implementation basis: use the statutory ordering.** A22 s.12(2) explicitly moves `q`
outside the minimum, as reflected in L22/L24 s.5.5(2):

```text
statute H = q × min(max(0, T − E − S), max(0, 175 − 0.02 × max(0, I − 15000)))
CRA form H = min(maximum − rate × max(0, I − 15000), max(0, q × T − E − S))
```

Both use total EPTC, since statutory EPTC claim plus school-tax reduction equals `E`. The ordinary
percentage rebate is not an EPTC advance; F24 p.2 footnote (2) says not to deduct it from school taxes.
For a 60-year-old in 2024 with I=0, T=750, E=350 and S=0, the statute gives **87.50** while F24
lines 67–72 give **25**. Use **87.50** for the project's continuous statutory-entitlement model; retain
**25** as the documented administrative form result. This difference is material, not rounding.
Keeping relief within gross school tax does not authorize replacing the enacted s.12(2) ordering.
The statutory result is not an estimate, and the form discrepancy must remain visible in verification notes.

**Program decision:** none of the 2025 IDs represent this credit. Suggested historical IDs are
`mb-homeowners-school-tax-assistance-table` for 2019/2020 (retaining the table/formula election and
advance-dependent statutory residual),
`mb-homeowners-school-tax-assistance-occupancy` for 2021, and
`mb-homeowners-school-tax-assistance-eligible-tax` for 2022–2024, with the percentage outside the minimum.
These are proposals, not IDs accepted by the current schema. Do not paste them into data without handlers.

F19/F20 p.4 and F21 p.4 also subtract Rent Assist from the combined property-credit subtotal; all annual
forms apply their stated Manitoba T5007 social-assistance fraction to the relevant subtotal. F22–F24
also include the personal credit before that fraction, as the earlier forms do. These need separate inputs if
modeled; the 2025 annual property handlers do not already implement them. Do not imply precise coverage
of Rent Assist/EIA/MSPD households from the simple formulas above.

## Reference school-tax parameters and estimation

The 2025 homeowner handler reads `reference.assessmentPortion` and `reference.schoolMills`. The same
named reference, **Winnipeg School Division No.1**, has these official historical figures. They are useful
inputs to historical handlers, not permission to put nonexistent HATC entries in YAML.

| Year, annual rate schedule | assessmentPortion | schoolMills | Residential provincial ESL | Source and figure location |
|---|---:|---:|---:|---|
| 2019 | 0.45 | 15.130 | 0 | [2019 city table](../2019/sources/provincial-winnipeg-property-tax.txt), p.1 Portioned Percentage / Winnipeg row, residential column |
| 2020 | 0.45 | 14.662 | 0 | [2020 city table](../2020/sources/provincial-winnipeg-property-tax.txt), p.1 same row/columns |
| 2021 | 0.45 | 14.583 | 0 | [2021 city table](../2021/sources/provincial-winnipeg-property-tax.txt), p.1 same row/columns |
| 2022 | 0.45 | 14.547 | 0 | [2022 city table](../2022/sources/provincial-winnipeg-property-tax.txt), p.1 same row/columns |
| 2023 | 0.45 | 13.539 | 0 | [2023 city table](../2023/sources/provincial-winnipeg-property.txt), p.1 same row/columns |
| 2024 | 0.45 | 13.930 | 0 | [2024 city table](../2024/sources/provincial-winnipeg-property-tax.txt), p.1 same row/columns |
| 2025 continuity | 0.45 | 14.630 | 0 | [#22 historical table](../22-property-tax-relief/sources/gap-mb-historical-mills.txt), p.2 |

`T = assessedValue × assessmentPortion × schoolMills / 1000` uses the school column, not combined
municipal/school mills, and applies 45% only once. Annual city publications are effective for their stated
tax year; publication/modification dates are not benefit start dates. Every listed rate is published.

**Only the proxy needs `estimated: true`:** substituting the user's home value for assessed value and one
school division for an entire province. State that derivation on the historical owner/rebate entries using
the proxy. With a supplied actual gross school-tax amount, that estimation assumption is unnecessary.
No statutory credit/rebate parameter above needs estimation or an interpolated annual value. Actual custom
bills need their own school component; missing does not mean zero or the whole municipal bill.

## Continuity with final 2025 evidence

The baseline is
[#22's MB findings](../22-property-tax-relief.md#manitoba-school-tax-base-and-the-existing-renter-credit),
its [follow-up](../22-property-tax-relief/manitoba-follow-up.md),
[final 2025 MB479](../22-property-tax-relief/sources/mb-479-2025.txt) and
[final 2025 statute](../22-property-tax-relief/sources/gap-mb-statute-2025.txt), ss.5.3–5.6.1.
#232 has not yet supplied 2025 `propertyRelief` YAML in this checkout; the key contract is the existing
2026 MB YAML/schema and the documented final 2025 values, not a guessed unmerged implementation.

| Parameter/behavior | 2024 | Final 2025 | Implementation consequence |
|---|---|---|---|
| Homeowner ordinary maximum | EPTC 350 | HATC 1500 | New program shape, not just new maximum |
| Homeowner senior ceiling/taper | 550 less 0.5% of I, floor 350 | No senior HATC top-up | Do not carry the retired EPTC increment forward |
| General residential percentage rebate | 50% | Discontinued | Preserve once historically; omit in 2025 |
| Senior rebate age/max/taper/threshold | 65 / 235 / 1% / 40000 | Same scalars | Historical `0.5 × T − E` becomes `T − HATC`; eligibility/days change |
| Age-55 homeowners credit | Up to 87.50 | Repealed | Historical-only program |
| Renter ordinary/senior/top-up/rate | 525 / 825 / 300 / 0.0075 | 575 / 903.57 / 328.57 / 0.008214 | Same annual formula/ID; data changes |
| Default school reference | 0.45 × 13.930 mills | 0.45 × 14.630 mills | Published annual rate changes; proxy still estimated |

Independent continuity example: senior I=35000, T=2000, full-year owner. In 2024 EPTC is 375,
general school rebate 1000, S is 235 and the age-55 credit is zero. In 2025 HATC is 1500 and S is 235;
no percentage rebate or age-55 credit remains. Renter credit at the same income rises from 562.50 to
616.08 (`903.57 − 0.008214 × 35000`), not to 903.57. No engine output was used to establish these values.

## Adjacent program and remaining questions

The official annual CRA guides also refer age-55 tenants to **School Tax Assistance for Tenants 55 Plus**,
which is separate from EPTC and the Renters Tax Credit. The
[Pensioner Tenants' School Tax Assistance Regulation, M.R.380/88 R](../2019/sources/310-mb-stat55-regulation.txt)
has been in force in this form since 23 December 1993; s.1(3) sets age 55 and s.4 sets shared-residence
and part-year rules. This confirms existence during all six researched years. It is direct tax assistance,
not a deferral. The 2025 #22 handlers do not read its parameters. This pass does not claim a complete
historical STAT 55+ award schedule or equate it with the tax-return homeowners credit. If #310 is expanded
to that separate program, collect its Act/form award rules and add its own program ID. Rent Assist remains
the separate #216 scope identified by #22.

No required 2025-handler scalar or reference rate remains unsourced. Implementation decisions and remaining questions:

1. Implement the statutory age-55 residuals: 2019/2020 subtract K after the advance; 2022–2024 put q
   outside the minimum. Preserve both T=750 statute/form counterexamples as separate correctness cases,
   including the 2019/2020 no-advance comparison; these implementation bases are resolved by review.
2. Record the 2021 352.50/353 and 2022 109.375/109.38 filing precision choices explicitly in tests/notes.
3. Preserve the 2019/2020 table election and identify whether the model exposes it or selects the lawful
   maximizing method. Test I=15050, 23750, 23799.99 and 23800; do not silently remove the election.
4. State the annual model's limits for historical claimant/assessed-owner cases, tax-due-date moves,
   survivor cases, eligible days/months and Rent Assist/T5007 interactions. They are missing facts, not $0 rules.

Suggested independent correctness cases also include each year's owner income 0/35000/40000/63500;
school tax just below/above the EPTC cap; age-55 claimant versus a 55-year-old spouse; rental costs below
the full credit; and 2021 mixed rent/ownership occupancy cost. The implementer must add separate historical
goldens and targeted tests without recapturing unrelated baselines.

## Validation

Initial research-pass validation with Node 26, after merging the then-current `origin/main`:

- `node scripts/check-docs.mjs`: passed; all local note links resolve.
- `npm ci`: passed, including the required fresh install after the merge.
- `npm run check`: lint, typecheck, all 4,968 tests and build passed. The browser stage's first launch
  was denied by the macOS sandbox (`bootstrap_check_in`, permission denied).
- `npm run e2e`, retried outside that sandbox: passed, 62 pages, 391 states and 60 contrast scans;
  desktop/430/375 widths in light and dark mode. No browser assertions were changed or skipped.
- `npm run format`: no fixes applied. `git diff --check`: passed. All 15 new extracts match their index
  entries, and existing index rows are preserved. `check-scope` reports `docs_only=false` because of the
  cached `.txt` publications, so the full application checks were run despite this being research only.

Review correction: reread L19/L20 ss.5.4(3)–(4), 5.5(2)(c), F19/F20 lines 49–51 and A22 s.12(2).
Recalculated the 2019/2020 advance=700 and advance=0 examples and the 2022–2024 percentage-ordering
example above. The Markdown checker and `git diff --check` passed after merging current `origin/main`.
