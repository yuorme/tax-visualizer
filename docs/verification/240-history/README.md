# Historical Quebec Health Services Fund implementation, #240

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Class: Normal.

Quebec's individual Health Services Fund contribution now covers 2019–2026. The six new data blocks use the
published annual Schedules F linked in the reviewed [research](QC.md). Each Quebec YAML cites its own Schedule F,
guide, Schedule R and Work Chart 445 / Schedule U. No historical parameter is estimated or reverse-indexed.
The 2026 continuation estimate is unchanged. The research's 2024–2025 continuity check remains applicable.

## Program and input coverage

`qc-health-services-fund-line-248` selects 2019's complete TP-1 line 248 deduction, including employee enhanced
QPP. `qc-health-services-fund` selects 2020 onward's narrower business deduction. Both use the same two-column
Part B arithmetic. There is no year check in the engine. The aggregate payroll enhancement includes business
enhancement; subtract that component before adding the employee amount, so business enhancement is deducted once.
Ordinary employee QPIP is never deductible here.

The subject base includes ordinary business profit, taxable positive gains, actual dividends, and subject `oth`,
including legacy pension/withdrawal receipts. Employment and dividend gross-ups are removed. The #237 business
deductions and #239 employee retirement payroll flow through their existing classified paths. Historical ages
do not enable separately typed pension, public pension or pension-election features that remain unsupported
for that year. Modern typed retirement receipts and the provincial pension election retain their existing path.
RRSP, FHSA, federal childcare and generic deductions do not reduce Schedule F income.

HSF already belongs to `taxesAndPayroll` in `household-tax-terms.ts`, in both the actual household ledger and
the Quebec pension-election bound. The bound now uses the same program-selected payroll classification.
No registry field or person input is added. `PensionSearchCache` serializes the complete provincial rule;
tests prove that changing the program or threshold invalidates it. A modern pension-election specimen exercises
both HSF variants against the actual ledger at several legal elections.

TP-22 allocation outside Quebec, restricted unclassified deductions, LE-35 cross-plan calculations, and
retroactive-payment/support-repayment averaging remain unsupported. The #91 note now acknowledges the third
guide-line-446 bullet continuing onto page 62. Generic `oth` cannot identify excluded OAS/support receipts.
The brief's published 5.31% rate concerns #196's senior assistance, not HSF; no such parameter changes here.

## Golden audit and patch method

The existing 148 shared inputs per year are unchanged, as are all assertions and tolerances. No baseline was
recaptured. A temporary audit loaded each original fixture with `git show origin/main:tests/golden/<year>.json`.
It first recomputed every original result with HSF disabled and required an exact snapshot match. It then
independently followed Schedule F, using the published annual parameters and 2019 employee deduction, to derive
each necessary change. It compared every resulting snapshot path with the enabled engine before writing only QC.
The separate form audit imports neither engine nor YAML and covers every shared scenario, every next-$100
counterfactual and every no-investment counterfactual across all installed years.

| Year | QC numeric cells changed | QC existing cases changed | Other 12 provinces: cells changed | New HSF cases |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 469 | 43 | 0 | 29 |
| 2020 | 461 | 43 | 0 | 29 |
| 2021 | 461 | 43 | 0 | 29 |
| 2022 | 457 | 43 | 0 | 29 |
| 2023 | 453 | 43 | 0 | 29 |
| 2024 | 457 | 43 | 0 | 29 |

There are 2,758 changed cells across 258 existing household/province cases. Only personal and household payroll
and totals, investment attribution, marginal rates and averages change. Income tax, net/taxable income, credits,
benefits, foreign-tax credit capacity and other provinces are unchanged. Every unrelated historical feature
fixture, all 2025–2026 baselines and original-other-income fixtures are unchanged.

The patch adds each person's independent contribution to payroll and total, sums it once into household payroll,
netTotal, gross and total, and recomputes averages. Investment attribution adds the contribution difference
between the ordinary and zero-investment inputs. Each marginal rate adds the contribution difference on the
active person's next $100, divided by $100. The original unrounded calculation with HSF disabled supplies the
unchanged portion before rounding to the locked four decimals. No expectation is derived from the new engine's
contribution. No rounding tolerance was widened; the checks are substantially tighter than $1.

2019 cells can combine activation with the newly classified employee deduction. The independent calculation
subtracts employee enhancement before applying Part B; the following samples explain the combined result.
No unrelated data or payroll-rule corrections are bundled into these cells.

## Independent samples

- Existing case 16 has wages 600,000, gains 50,000 and eligible dividends 50,000. Subject income is
  `50,000 / 2 + 50,000 = 75,000`. In 2019 subtract `(57,400 - 3,500) × 0.15% = 80.85`, giving 74,919.15.
  HSF is `150 + (74,919.15 - 51,855) × 1% = 380.6415`. Total changes from 331,633.5621 to 332,014.2036.
  Reusing the modern deduction selection would instead add 381.45. The same existing case adds 372.55,
  365.90, 351.80, 316.50 and 286.85 in 2020–2024, using each year's published upper threshold.
- Existing case 17 has 50,000 actual eligible dividends and no wages. Every historical year is on the $150
  plateau. In 2024 total changes from 4,063.4760 to 4,213.4760. Using grossed-up dividends would incorrectly
  put this return into the second rising column.
- The research's 2019 counterexample has wages 57,400 and interest 20,000. Full line 248 deducts 80.85:
  `(20,000 - 80.85 - 14,915) / 100 = 50.0415`, or $50.04 to cents. The narrower program gives $50.85.
- New 2019 mixed-first-band case: wages 10,000 and profit 20,000. Employee enhancement is
  `(10,000 - 3,500) × 0.15% = 9.75`. Business QPP deduction is
  `20,000 × (5.4% + 2 × 0.15%) = 1,140`; business QPIP deduction is
  `20,000 × 0.934% × 43.683% = 81.599844`. Full deduction is 1,231.349844; base is 18,768.650156;
  HSF is 38.53650156. Deducting business enhancement twice or omitting employee enhancement fails this case.
- New business-75,000 case: 2019 QPP deduction is `2,910.60 + 161.70 = 3,072.30`; QPIP deduction is
  `700.50 × 43.683% = 305.999415`. Base is 71,621.700585 and HSF is 347.66700585.
  In 2024 the corresponding QPP deduction is `3,510 + 1,300 + 376 = 5,186`, including second additional QPP;
  QPIP deduction is `658.50 × 43.736% = 288.00156`. Base is 69,525.49844 and HSF is 232.1049844.

## Rule-to-golden mapping

`tests/golden/features/qc-health-fund-history.json` contains additive expectations, calculated by the independent
Decimal worksheet `tests/golden/qc-health-fund-history-audit.py`. Running it without flags verifies the committed
fixture. Its constants come from the reviewed HSF and business research, not YAML or engine snapshots.
`tests/qc-health-fund-history.test.ts` checks the fixture, exact ledger placement, unchanged income/benefit bases,
all supported marginal counterfactuals and investment attribution.

| Rule / material path | Golden suffix, repeated in every historical year |
| --- | --- |
| Annual thresholds, first plateau, second column, final cap | `threshold`, `first-cap`, `upper-threshold`, `overall-cap`, each `below/at/above` |
| Actual dividends, taxable gains, losses | `eligible-dividend-cash`, `noneligible-dividend-cash`, `foreign-dividend-cash`, `taxable-capital-gain`, `capital-loss-cannot-offset` |
| RRSP/FHSA/generic deductions not allowed | `unlisted-deductions` |
| Each return separate, caps not pooled | `two-people`, `two-person-caps` |
| 2019 employee deduction versus later exclusion; floor at zero | `employee-enhancement`, `explicit-zero-profit`, `deduction-floors-base` |
| Business QPP/QPIP shares, shared ceiling, second band | `business-75000`, `mixed-first-band`, `mixed-employee-ceiling`, `business-qpip-ceiling` |
| #239 retirement payroll and supported legacy pension income | `retired-legacy-pension`, `retired-business-and-pension` |

Targeted tests also move the 2019 rule into 2099, substitute the narrower program on identical data, verify both
programs in the pension-election bound, and prove pension-cache invalidation. The new program's mixed specimen
guards against counting business enhancement twice. Existing modern HSF tests retain their assertions.

## Validation

The browser HSF test now exercises all eight years, using actual income/dividend/deduction controls and checking
the ledger, payroll subtotal, independent total, lower threshold, both caps and upper threshold. Smoke runs it
at 375, 430 and desktop widths in light and dark. The existing HSF tooltip adds the line-248 exception by program
id. This is a tooltip correction and historical data activation; page layout is unchanged.
The history-tooltip browser assertion also requires the old partial HSF coverage warning to be absent in both
dollar modes for every province; remaining childcare caveats are preserved.

Validation commands: Node 26 `npm ci`, `npm run format`, `npm run check`, `npm run compare -- origin/main`,
`npm run year-diff -- <year>` for each of 2019–2024, the independent Decimal fixture audit and the temporary
full baseline audit. The year-diff reports show the intentional 2019→2020 program replacement, annual threshold
increases and fixed caps; no annual HSF value is inferred from the adjacent year. The 2019 default comparison
uses 2020 because no 2018 data exist. The browser comparison covers six width/theme combinations.
