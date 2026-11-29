# Historical self-employment implementation, #237

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Class: Normal.

Ordinary net business profit is supported in 2019–2024 across all thirteen jurisdictions, extending
the [#14 contract](../14-self-employment.md). The reviewed [FED](FED.md) and [QC](QC.md) notes are the
source of every new parameter. Their cached official sources are linked there and added to each federal
YAML's `sources`. Existing CPP, QPP, employee QPIP and EI values needed no correction. No new estimates.
The inactive second band before 2024 retains `yampe: ympe` and `enh2: 0`; it is not an official YAMPE.

## Shared historical QPP policy

`qpp-no-retirement-stop` has only `contributionStartAge`: neither a finite cessation age nor an election
can stop QPP. Payroll dispatch ignores a retirement stop election as `ineligible-stop` and keeps twelve
contribution months, including past age 72. The same calculation handles wages in a mixed business case.
The payroll dispatch and `qppRetirement` schema definition are intended for #239's employee-only history.
There are no year-number formula branches.

Business `qppStopAge: null` explicitly represents unlimited age. Schema validation requires the shared
historical program when it is null. From 2024 it is 72 and the modern QPP program applies. The contribution
band calculation, both shares, credit and deduction allocation otherwise retain the existing program.

Historical timing rules live in `selfEmployment.params.retirement`, available only when a person explicitly
supplies business profit, including zero. This keeps employee-only historical activation assigned to #239;
it does not silently switch on the existing retirement UI. Modern top-level timing rules retain precedence.
Historical age cases exercise `payrollDetailsOf` directly: historical age/pension credits are still absent,
so full personal-tax calculations with `age` and retirement UI/history retain their existing coverage limits.
The ordinary business input and age-free history now include every installed year without a UI source change.

Self-employed-only CPP effective-month elections, separate QPP business elections, entry-year age 18,
losses, disability, death and interprovincial allocation remain outside the contract. RR-50 from 2024
stops wages only. Historical HSF remains omitted, as documented in SCOPE; this task does not back-fill it.
No new person input or income-dependent household tax term is introduced, so pension-search keys and
the household tax-term registry need no additions.

## Golden audit

The existing `tests/golden/2019.json` through `2024.json` are byte-unchanged. A separate temporary script
loaded each original fixture with `git show origin/main:tests/golden/<year>.json`, compared its stored
contents with the working file, recomputed all 148 households across thirteen provinces, and recursively
counted differences by field and province. `tests/golden.test.ts` independently enforces the locked results.

| Year | Existing cells changed | Existing cases changed | Changed fields/provinces | New feature cases |
| --- | ---: | ---: | --- | ---: |
| 2019 | 0 | 0 | None | 57 |
| 2020 | 0 | 0 | None | 57 |
| 2021 | 0 | 0 | None | 57 |
| 2022 | 0 | 0 | None | 57 |
| 2023 | 0 | 0 | None | 57 |
| 2024 | 0 | 0 | None | 57 |

Every year checks 1,924 existing household/province results. There are no existing cells combining changes.
The feature fixture contains 342 cases: Ontario 23, Quebec 31, and NT, NU, YT one each per year.
Other provinces retain zero changed
baseline cells; omitted and explicit-zero business inputs are also compared across all thirteen provinces.
No old inputs, expectations, assertions or tolerances were removed or weakened. Unsupported-data tests
now remove the activation block explicitly, since all installed years support ordinary business profit.

The separate fixture is `tests/golden/features/self-employment-history.json`, tested by
`tests/self-employment-history.test.ts`. Regenerate only this new fixture with
`python3 tests/golden/self-employment-history-audit.py --write`; omit `--write` to audit it. The script
imports neither engine nor YAML. It uses Decimal arithmetic and published component rates from FED/QC,
plus the existing sourced employment-credit, EI and Quebec worker-deduction parameters. It calculates
total required contributions less the employee share, then doubles the residual business share.
Mixed cases therefore independently account for both shared-band settlement and deduction changes.
Numeric expectations are rounded to four decimals and raw results checked within 0.000050001;
this keeps the existing feature-test precision and comfortably meets the $1 goal.

| Rule or boundary | New golden suffixes, repeated for every year |
| --- | --- |
| Annual phase-in, both business shares, deductions and federal credit | ON/QC `profit-75000`, `mixed-first-band` |
| Exemption, YMPE, second-band absence or 2024 start and YAMPE | ON/QC `below-*`, `at-*`, `above-*` |
| Shared exemption and employee-consumed ceilings | ON/QC `unused-exemption`, `mixed-cross-ympe`, `employee-*` |
| QPIP minimum, combined-income test and employee refund | QC `qpip-below-minimum`, `at-minimum`, `above-minimum`, `combined-minimum`, `employee-refund` |
| QPIP annual cap and unused cap after wages | QC `qpip-below-ceiling`, `at-ceiling`, `above-ceiling`, `shared-ceiling`, `employee-at-ceiling` |
| CPP birthday month, annual profit and threshold proration | ON `age-69-*`, `age-70-*` (January, June, December), `age-71-*` |
| QPP unlimited historical age versus 2024 cessation | QC `age-72`, `age-73`, `age-90` |
| Explicit-zero business profit retains historical timing; omitted profit rejects | ON `zero-profit-turns-70-june`, QC `zero-profit-age-90` |
| Mixed CPT30 and historical/modern RR-50 behavior | ON `mixed-cpt30`, QC `mixed-rr50` |
| Wage-only territorial payroll and employment credits | NT/NU/YT `business-is-not-wages` |

Age-free cases also check federal and Quebec taxable income, cash and the federal contribution-credit
base after the QPIP deduction; Quebec receives no second contribution credit. Targeted tests additionally
move the historical data to 2099, replace the QPP policy without changing the year, reject invalid policy
combinations and retain explicit input/election errors. Browser assertions exercise every historical year
with positive and zero profit, preserve saved inputs, and check the longer ordinary history.

## Independent sample calculations

Use direct statutory component rates, as the existing engine does, rather than the paper forms' rounded
conversion factors. Those factors differ below a cent, as quantified in FED/QC; no tolerance was widened.

For profit of 75,000 and no wages, the first-band base is `YMPE - 3500`. Before 2024 there is no second
contribution. In 2024 add `(73200 - 68500) × 8% = 376`. These annual CPP maxima come directly from FED:

| Year | Business CPP | Federal credit basis | Pension deduction |
| --- | ---: | ---: | ---: |
| 2019 | 5,497.80 | 2,668.05 | 2,829.75 |
| 2020 | 5,796.00 | 2,732.40 | 3,063.60 |
| 2021 | 6,332.90 | 2,875.95 | 3,456.95 |
| 2022 | 6,999.60 | 3,039.30 | 3,960.30 |
| 2023 | 7,508.90 | 3,123.45 | 4,385.45 |
| 2024 | 8,111.00 | 3,217.50 | 4,893.50 |

- 2019 Quebec, 75,000 profit: QPP `(57400-3500) × 11.1% = 5982.90`; credit basis
  `53900 × 5.4% = 2910.60`; deduction `2910.60 + 53900 × 0.3% = 3072.30`.
  QPIP `75000 × 0.934% = 700.50`; deductible `700.50 × 43.683% = 305.999415`;
  remaining federal credit basis `394.500585`. Federal net income is `71621.700585`.
  All contributions continue at age 73 or 90; the modern age rule would wrongly eliminate QPP.
- 2024 Quebec, 75,000 profit: QPP `65000 × 12.8% + 4700 × 8% = 8696`;
  credit basis `3510`; deduction `3510 + 1300 + 376 = 5186`. QPIP is `658.50`;
  deductible `288.00156`; remaining credit basis `370.49844`. Net income is `69525.49844`.
  At age 73 QPP is zero, while QPIP continues. At age 72 the full QPP remains due.
- 2019 mixed CPP, wages 1,000 plus profit 3,000: only 500 exceeds the shared exemption;
  business CPP is `500 × 10.2% = 51`, credit basis `24.75`, deduction `26.25`.
- 2024 mixed CPP, wages 69,500 plus profit 20,000: the first band is already used;
  business CPP2 is `(73200-69500) × 8% = 296`, all deductible and with zero base credit.
- 2024 CPP, 70th birthday in June, annual profit 75,000: halve profit, exemption and both ceilings.
  Business base is `3217.50`, enhancement `838`, total `4055.50`, deduction `2446.75`.
- QPIP at combined income 1,999 is zero. At exactly 2,000 it is `18.68` in 2019 and `17.56`
  afterward. With 1,000 wages and 999 profit, employee QPIP of `5.26` or `4.94` is refunded too.

Before this change explicit historical profit, including zero, raised `UnsupportedSelfEmploymentError`;
the examples now calculate those contributions and deductions. Existing wage-only results remain unchanged.

## PR 308 review fix: explicit-zero retirement fallback

Added twelve independent goldens, two for every year, combining 30,000 wages, explicit zero profit and
June birth with either Ontario age 70 or Quebec age 90. These cover historical CPP, unlimited QPP in
2019–2023 and modern QPP cessation in 2024. Each new golden also removes `selfEmployment` and verifies
`UnsupportedRetirementPayrollError`, preserving the distinction between zero and omission. A scripted
comparison confirms that the original 330 cases and fixture defaults are unchanged.

The expectations use the same independent Decimal calculation and reviewed statutory rates:

- 2019 Quebec at age 90: no age cessation, so first-band wages are `30000 - 3500 = 26500`.
  Base QPP is `26500 × 5.4% = 1431`; enhancement is `26500 × 0.15% = 39.75`;
  total QPP is `1470.75`. Business contributions and deductions are zero. In 2024, age 90 stops QPP,
  while employee QPIP still applies to the wages.
- 2024 Ontario turning 70 in June: uniform wages yield `30000 × 6/12 = 15000` pensionable earnings,
  with exemption `3500 × 6/12 = 1750`. Base CPP is `13250 × 4.95% = 655.875`;
  enhancement is `13250 × 1% = 132.50`; total CPP is `788.375`. Profit and business contributions are zero.

Mutation proof: running `tests/self-employment-history.test.ts` with `--test-name-pattern=zero-profit`
passes all twelve new goldens. Replacing the historical fallback's `x.selfEmployment !== undefined`
with `(x.selfEmployment ?? 0) > 0` fails all twelve with `UnsupportedRetirementPayrollError`, including
both reviewer samples. Restoring the production source byte-for-byte passes all twelve again.
The complete historical feature test file passes 347 tests. No production code or old expectations changed.
