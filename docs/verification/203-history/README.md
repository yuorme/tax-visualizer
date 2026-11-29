# #203: GIS and the Allowance, 2019–2024

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`; class: Normal. Initially stacked on #335 (#199 OAS history),
which merged during initial validation. The follow-up integrates #336 (#258) from `origin/main` at `0c7a222`.
Coverage is now 2019–2026 in all thirteen jurisdictions, under the existing full-resident, timely-application,
stable-marital-status and current-income-proxy contract. This note describes the final #203 implementation;
[FED.md](FED.md) retains the research, exact legislative locations and the full quarterly parameter ledger.

## Rules and sources

The six federal data files install all 24 directly published quarterly maxima and top-ups, with
`estimated: false`. The stable OAS Act constants and source URLs accompany each block. No tax amounts,
rates or thresholds were added to engine or UI formulas. The payment-band helper remains unchanged.

- `gis-allowance-historical-income-bands` installs dated income profiles. In 2019 and January–June 2020,
  deduct the lesser of employment income and $3,500 separately from CPP/QPP/EI. Business earnings receive
  no earnings exemption; negative balances survive until the combined household income test is floored.
- From July 2020 the same entered annual receipts are processed under the combined employment/business
  exemption after payroll: first $5,000 plus half the next $10,000. Selection uses payment month, never
  `fed.year`. The ordinary `gis-allowance-income-bands` program handles 2021–2024 unchanged.
- `gis-allowance-june-tax-free-payment` checks positive June GIS or Allowance receipts. The
  [official announcement](https://www.canada.ca/en/employment-social-development/news/2020/07/canadian-seniors-to-receive-one-time-tax-free-payment-this-week.html)
  gives GIS recipients an additional $200 above OAS's $300, for $500 total; Allowance recipients get $500.
  The [official beneficiary data](https://open.canada.ca/data/en/dataset/960c4913-2cf9-4530-bf51-55f4aaff4b7b)
  fixes eligibility at June 2020, including the later retroactive payment wave. We apply the existing
  income proxy and opt-ins to June; historical award records, arrears and administrative extensions are absent.

The tax-free amount is reported per adult as `oneTimeTaxFree` and included once in the existing registered
`HouseholdTaxTerms.gisAllowance` cash term. Recurring adult GIS/Allowance alone enters net income, the
other-payments deduction and OAS recovery. Thus the one-time transfer cannot enlarge taxable income,
recovery income/cap or another program's income base. The ledger distinguishes the payment. No new input
or new household field is needed. Historical pension splitting now includes these benefits; the integration
below preserves the two 2020 profiles and separates the tax-free transfer in Quebec's bounds.

## Independent arithmetic and golden policy

`python3 docs/verification/203-history/verify.py` uses integer-cent arithmetic and Decimal earnings, with no
engine or application-YAML imports. Its constants come from FED.md's sourced ledger and the statutory
formulas. It checks both endpoints of every numeric row in cached Tables 1–4: **160,544 endpoint checks**
across all 24 quarters, including the French-formatted 2024 Q4 booklet. Every payment agrees exactly.
The same independent arithmetic verifies committed additive fixtures; `--write` only creates absent files.

All pre-existing golden inputs, expectations and tolerances are preserved. In particular,
`tests/golden/2019.json` through `2024.json` stay byte-identical: their scenarios never opt into GIS/Allowance.
The new `tests/golden/features/gis-history/<year>.json` files contain 2,540 cases and 66,544 numeric assertions.
There are **zero changed existing cases/cells in every year and province**. No re-capture was used.

| Year | Added cases | Added numeric assertions | ON cases / assertions | Each other jurisdiction |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 426 | 11,144 | 330 / 8,648 | 8 / 208 |
| 2020 | 434 | 11,336 | 338 / 8,840 | 8 / 208 |
| 2021 | 420 | 11,016 | 324 / 8,520 | 8 / 208 |
| 2022 | 420 | 11,016 | 324 / 8,520 | 8 / 208 |
| 2023 | 420 | 11,016 | 324 / 8,520 | 8 / 208 |
| 2024 | 420 | 11,016 | 324 / 8,520 | 8 / 208 |

The other jurisdictions are BC, AB, SK, MB, QC, NB, NS, PE, NL, YT, NT and NU. Each has all four categories
at zero income and 12,000 tested income; Ontario adds the common federal boundaries. These are aggregate
counts, not a cell inventory. Tests compare exact four-decimal expectations, tighter than the requested $1.

| Changed rule path | Separate golden cases and targeted tests |
| --- | --- |
| All 24 quarters, all four marital categories | `<category>-0` / `-1200000` in every province; all published table endpoints independently checked. |
| Base steps, top-up onset/exhaustion, base exhaustion, spouse-neither offset | `q<quarter>-<category>-edge-*`, one cent below, exactly at and one cent above every material boundary. |
| Allowance pension exhaustion, residual taper, protected GIS onset and final band | The same `spouse-allowance` boundary cases plus age-60, age-64 and age-65 cases in May, June and December. |
| Employment-only exemption, business distinction, no intermediate floor | `earnings-*`, `business-exemption-*`, `employment-payroll-spouse-offset`; unit checks preserve negative payroll balances. |
| July 2020 switch and both combined-exemption knees | `business-exemption-499999/500000/500001/1499999/1500000/1500001`; monthly January/April/June/July/October and annual assertions. |
| June transfer eligibility rather than July or annual receipt | `payment-oas-birth-*`, `payment-allowance-birth-*`, business 20,000; tests also cover opt-outs, missing OAS, high income and non-spouses. |
| Tax-free accounting, credit switches, recovery exclusion | Payment removal leaves all personal results identical in all thirteen provinces; benefits/net tax differ by exactly 700 for the sample couple. |
| Age-75 equivalent and exceptional 2021 grant exclusion | Age-70 and age-76 GIS reports agree in every year; 2024 Q4 matches 2025 Q1 at category boundaries. |

Examples independently reproduced without engine output:

- 2019 Q1, income 12,000: single `759.18 − 500 = 259.18`; spouse-OAS
  `501.34 − 250 = 251.34`. Both top-ups are exhausted, matching the published tables.
- A 2020 age-62 adult with 10,000 business income pays CPP `(10000−3500)×.105 = 682.50`.
  Tested income is 9,317.50 before July and `9317.50−5000−.5×4317.50 = 2158.75` from July.
- At age 76 in Ontario with 20,000 business income there is no CPP. Old tested income is 20,000,
  modern tested income is 10,000. June GIS is zero; July GIS is positive, but the special payment is zero.
- For a zero-income 2020 couple (GIS pensioner plus Allowance spouse), recurring GIS is
  `9×551.63 + 3×552.18 = 6621.21`; Allowance is `9×1165.16 + 3×1166.32 = 13985.40`.
  Their combined GIS/Allowance cash term is `6621.21+13985.40+200+500 = 21306.61`; OAS adds its separate
  300 benefit, so total household benefits are 21,606.61. Before #203 both opt-ins were excluded on the page.
  These assertions combine recurring back-fill with the one-time payment and use the independent sums above.

## Page coverage and limitations

Coverage is data-driven; both true and false flags now pass through every installed year. Unsupported data
still rejects/strips fields under the original contract, tested by removing the supported program from a
synthetic specimen. Tests preserve the existing malformed-input, incomplete-date and saved-draft checks.
Selected-year and both History modes use the shared #199 visible notice; it explicitly excludes the
**2022 GIS replacement grant** on affected 2020–2023 senior results. Other temporary provincial top-ups,
typed pandemic benefits and their special income exclusions remain outside scope. The generic Other income
field remains fully tested income. The income-year proxy, residency and birthday-month assumptions remain.

The browser suite asserts historical controls/results against the engine in all thirteen jurisdictions,
ON/QC ledgers, the separate 200/500 payment rows, 2019–2026 nominal/real History and visible grant exclusions.
Responsive checks run at 375, 430 and desktop widths in light/dark modes, including overflow and contrast.

Validation commands: Node 26 `npm ci`, `npm run format`, targeted GIS tests, independent verification above,
`npm run check`, `npm run compare -- origin/main`, and `npm run year-diff` for 2019–2024.
The original parent branch was deleted after #335 merged. The integration comparison uses `origin/main`
at `0c7a222`, including #336.
Final outcomes are recorded in the PR. The orchestrator owns the independent review.

## Integration with #258 / PR #336

The merge retains both programs and source lists in each federal file and both features' SCOPE coverage.
The exact ledger objective is already `householdNetTax`, whose registered `gisAllowance` term includes
recurring GIS/Allowance and the 2020 tax-free payment in every supported year. Two search assumptions needed changes:

- `pensionBenefitCoordinates` now registers each income profile, rather than January alone. In 2020 it
  exposes both January–June and July–December tested-income surfaces to the ordinary provincial search.
- Quebec's certified objective now builds separate income bases for each profile. It bounds each period's
  recurring amounts and June transfer separately, adds recurring amounts to net income/recovery, and adds
  both to the registered cash term. The period key also separates the local band-payment cache.
  The transfer must never enter taxable/net income or the recovery cap merely because it enters net tax.

`PensionSearchCache` already serializes the entire federal/provincial rules and every non-consumption household
input, preserving optional false/undefined and both adults. No production whitelist or extra key is needed.
The new cache tests change each adult's GIS/OAS/Allowance flags, dates, income types, deductions and payroll,
and each numerical leaf of GIS, dated income profiles, the 2020 transfer and OAS rules independently.
Existing childcare, credit-switch and household-relationship invalidation tests also remain enabled.

The additive `gis-pension-history.json` contains **16 cases / 160 numeric assertions**: two optimization cases
per year (ON and QC, 2019–2024), plus four 2020 explicit elections crossing June Allowance-transfer eligibility.
Every original #203 fixture and every existing baseline remains unchanged. `splitting.py` independently
enumerates all **200,001 legal cent elections** for each of the twelve optimization cases, without importing
the engine or application YAML. A separate test evaluates all 200,001 actual ledger elections for the 2020
Quebec specimen and requires the automatic result to be within $1 of both brute force and the independent optimum.

The specimen has a 70-year-old with full OAS/GIS and 2,600 other income, plus a 62-year-old Allowance spouse
with 8,000 wages and 4,000 lifetime RPP. Care costs are 1,200 for an infirm 19-year-old dependant, with
verified earned income `[0,8000]`. T778 permits the deduction for the infirm dependant; their age avoids CCB
and provincial child-benefit amounts. Personal credits are on, refundable credits off. Age/pension credits
leave income tax zero throughout the legal election range; payroll and GIS/Allowance determine the optimum.
The younger adult's earned-income cap is `8000×2/3 > 1200`; the older adult's is zero. A split from the
younger adult reverses the proxy claimant, making the 1,200 deduction available to the GIS income test.
Pension cash stays with its original payee. The Quebec donor is below Schedule Q's transferor age, so
its provincial election is necessarily zero, while the federal election remains available.

For 2020, the younger adult's federal proxy net is `12000 − 4500×.003 = 11986.50`; the older adult's is
`7364.19 + 2600 = 9964.19`. T778 switches strictly after `(11986.50−9964.19)/2 = 1011.155`, so the first
optimal cent election is −1,011.16. In Ontario, CPP is `4500×.0525 = 236.25` and EI is `8000×.0158 = 126.40`.
Before care, January income is `8000−236.25−126.40−3500+4000+2600 = 10737.35`; July income is
`(7637.35−5000)/2+4000+2600 = 7918.675`. After care these become **9,537.35 and 6,718.675**.
Published quarterly bands give GIS 6,211.89 and Allowance 7,510.08. Add GIS's 200, Allowance's 500 and
OAS's separate 300: benefits 14,721.97, net tax `362.65−14721.97 = −14359.32`. No split gives −13,432.14;
splitting improves the full objective by **927.18**, entirely through changed GIS/Allowance receipts.

In Quebec, QPP is `4500×.057 = 256.50`, EI is `8000×.012 = 96`, and QPIP is `8000×.00494 = 39.52`.
January/July tested incomes after care are 9,547.50 / 6,723.75. That July income crosses one more pension
reduction step than Ontario: Allowance is 18 lower annually. With payroll 392.02, optimum net tax is
**−14,311.95**, also a 927.18 saving. Sources are each year's cached `federal-t4127.txt` and
`federal-pension-components.txt`, the #258 T1032/Schedule Q publications, and the FED.md quarterly ledger.

The separate 2020 cliff uses RPP 15,000 and other income 15,400. At zero election, June Allowance is zero;
at −200, the changed proxy claimant reduces tested income by 1,200 and creates a **500** tax-free payment.
Point and interval checks require Quebec's bound to enclose those full ledger values, with the payment
outside recurring net income. All twelve golden automatic results are compared to their independently
enumerated optimum; both monthly profiles, annual receipts, baseline and savings are pinned separately.
