# Historical childcare implementation, #238

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Class: Normal.

Childcare now covers 2019–2026: the federal deduction in every jurisdiction, Ontario CARE, Quebec's refundable
credit and Newfoundland and Labrador's non-refundable child care amount. This back-fill uses the reviewed
[FED](FED.md), [ON](ON.md), [QC](QC.md) and [NL](NL.md) research and its cached official annual forms. Each new
YAML block adds those official source URLs; existing NL428 and benefit-age sources remain applicable.
All added numeric parameters are published, with no new estimates. The
[childcare contract](../childcare/README.md) continues to define eligible inputs and result statuses.

## Rules and scope

The nine federal parameters are identical throughout the historical period. The existing `federal-childcare`
program calculates the ordinary least-of-expenses, pooled-cap and two-thirds-earnings deduction. Earned income
and eligible expenses remain verified inputs. For 2020–2021, callers must include year-eligible EI/QPIP and
verify entitlement before applying the temporary activity-purpose waiver; neither is inferred from income.
Student and higher-income exceptions continue to use verified manual claims. The dependent-child income test
and other relationship/provider conditions remain attested, as in the current model.

Ontario uses `ontario-care` except for 2021's new `ontario-care-enhanced`, whose sourced `multiplier: 1.2`
enhances the base credit. The reported `rate` remains the published base rate. Calculation, pension-election
band generation and benefit-coordinate dispatch all recognize both programs. There are no year-number formula
branches. The 2019–2021 bankruptcy-discharge exception and its removal from 2022 remain outside automated
eligibility; copying the ordinary calculation does not automate bankruptcy returns.

Quebec retains `quebec-childcare`: 32 published income bands in 2019–2020, eight from 2021. The enhanced 2021
limits and rates apply to the full year. Annual limits, age boundaries and separate provincial severe-impairment
eligibility remain data-driven. The caller verifies remote-study rules, temporary 2020–2021 purpose relief,
dependency/income limits and provider evidence, including the ordinary RL-24 requirement from 2022.
The Quebec family base excludes the federal deduction and includes its worker deduction.

NL uses `nl-childcare` in all six years at its existing first-bracket rate, 8.7%, on each adult's federal claim.
It cannot exceed that adult's remaining provincial tax or transfer directly to another adult. Coverage is for
resident households: the express last-day-residence condition begins in 2020, and 2019 non-resident returns
are outside the model. No new income-dependent household tax term is introduced: the existing childcare
refund term in `household-tax-terms.ts` and Quebec election bound already cover this relief. Pension-search
keys already serialize all federal/provincial rules and childcare inputs; a targeted test checks multiplier edits.

History's UI already derives coverage from installed rules. Adding data removes the old 2025-only childcare
notice without a new UI year branch. Real mode scales costs, eligible earnings and manual claims; nominal mode
keeps them fixed, with year-end ages held constant. No layout change is needed.

## Golden audit and coverage

The six existing yearly fixtures are byte-identical to `origin/main`. A separate temporary audit loaded each
original using `git show`, checked file identity, and recomputed all 148 existing households across 13 provinces
against their stored snapshots. Every province has zero changed baseline cases and cells, including ON, QC and
NL; no existing cell combines corrections. Existing inputs, expectations, assertions and tolerances are preserved.

| Year | Existing cases checked | Changed cells/cases, all provinces | BC feature cases | ON | QC | NL | New total |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 2019 | 1,924 | 0 / 0 | 23 | 81 | 118 | 8 | 230 |
| 2020 | 1,924 | 0 / 0 | 22 | 81 | 118 | 8 | 229 |
| 2021 | 1,924 | 0 / 0 | 22 | 81 | 46 | 8 | 157 |
| 2022 | 1,924 | 0 / 0 | 22 | 81 | 46 | 8 | 157 |
| 2023 | 1,924 | 0 / 0 | 22 | 81 | 46 | 8 | 157 |
| 2024 | 1,924 | 0 / 0 | 22 | 81 | 46 | 8 | 157 |

The 1,087 additive cases live in `tests/golden/features/childcare-history.json`. Their independent Python
calculator, `tests/golden/childcare-history-audit.py`, imports neither engine nor YAML. It transcribes the
reviewed annual Schedule C tables and ON479-A printed bands, using Decimal arithmetic for expected amounts.
Run it without flags to audit the committed fixture; `--write` creates only this new fixture. The existing
feature runner keeps strict four-decimal expectations, well within the $1 precision goal; no tolerance changes.

| Rule path or boundary | Golden suffixes, repeated for each historical year |
| --- | --- |
| Federal pooled published example and zero-cost children | BC `published-pool` |
| Federal expense and two-thirds earnings caps | BC `expenses-*`, `earnings-11999/12000/12001` |
| Federal age 6/7, 16/17, benefit ages 5/6 and 17/18, infirmity and DTC | BC `young*`, `other7`, `age*`, `infirm22`, `dtc22` |
| Lower/zero/equal-income claimant, deduction reversal and manual replacement | BC `lower-second`, `zero-spouse`, `equal-election`, `deduction-flips-claimant`, `verified-manual` |
| Missing versus zero eligible earnings | BC `earnings-missing`, `earnings-zero` |
| All 38 Ontario printed band endpoints and next-cent steps, including the terminal cutoff | ON `band-*-at/above` |
| Ontario refundability, toggle, raw-income zero floor and combined federal claim | ON `refundable-zero-income`, `disabled-refund`, `raw-addback-floor`, `automatic-federal-base` |
| Unsupported Ontario supporting-person configuration | ON `unrelated-manual` |
| Every Quebec income endpoint: one dollar below, exact and one dollar above | QC `band-*-below/at/above` |
| Quebec young/other/severe expense caps: below, exact and above | QC `young-cap-*`, `other-cap-*`, `severe-cap-*` |
| Quebec age, separate impairment and pooled zero-cost-child limits | QC `young6`, `other7`, `age16/17`, `dtc22`, `infirm22`, `severe22`, `pooled-zero-cost-child` |
| Quebec attested expense portions and independent earnings, worker deduction and refund toggle | QC `expense-*`, `independent-earnings-*`, `worker-deduction-family-base`, `disabled-refund` |
| NL ordinary/manual allocation, non-transfer, toggle and tax-floor crossing | NL `automatic`, `manual-split`, `no-transfer`, `tax-floor-*`, `floor-boundary-*` |
| BC 2019 MSP half-addback of childcare rather than generic deductions | 2019 BC `msp-half-addback` |

The original federal childcare correctness tests now run for all eight installed years. They check all thirteen
jurisdictions' income/benefit integration, invalid/missing inputs, zero-income implicit spouses, exceptional
claims, immutable inputs and marginal counterfactuals. Their generic-deduction comparison isolates BC's separate
MSP addback, which has its own new golden. Existing 2025–2026 specimens retain their previous assertions.
The new program tests reject missing/invalid multipliers, distinguish 20% of the credit from 20 percentage points,
move the enhanced program to year 2099, check its refund/total-tax contribution and verify cache invalidation.

Browser assertions check every historical year and all three provincial credits, preserved saved inputs and
real/nominal History coverage. Existing History tests compare displayed rows with engine results after childcare
and age edits. Obsolete partial-coverage assertions in History and retirement tests are updated while retaining
the separate 2025–2026 age/pension-credit warning; `KNOWN` remains empty.

## Independent sample calculations

- Federal, every year: three young children contribute `3 × 8000 = 24000` to the pool, even if two have no
  expenses. With expenses 19,000 and claimant earnings 30,000, the cap is `30000 × 2/3 = 20000`, so the claim
  is 19,000. This also reproduces CRA folio paragraph 1.42. Earnings 11,999 instead cap a young-child claim
  at 7,999.3333; 12,000 reaches the 8,000 annual cap.
- Ontario, 2021: an attested 1,000 claim and raw adjusted family income 20,000 give `1000 × 75% × 1.2 = 900`.
  At 20,000.01 the base rate falls to 73%, giving 876. Other historical years give 750 and 730 respectively.
  With 60,000 income and an automatic 8,000 federal claim, federal taxable income becomes 52,000, while CARE
  still uses 60,000 and 51%: 4,080 ordinarily, 4,896 in 2021. This independently combines the deduction and
  new enhanced credit, rather than deriving expectations from engine snapshots.
- Quebec, 2019: a young-child cap of 9,660 at 20,000 family income gives `9660 × 75% = 7245`. With a second
  older zero-expense child, the pool becomes `9660 + 5085 = 14745`, giving 11,058.75 on sufficient expenses.
  At income 160,220, 1,000 of expenses earns 280; at 160,221 it earns 260. The terminal rate continues.
- Quebec, 2021: the full-year young cap is 10,400 and the first-band rate is 78%, giving 8,112. The superseded
  9,950 cap would fail the cap goldens. In the mixed-income sample, wages 1,000 plus foreign dividends 40,000
  give Quebec income `41000 - 60 = 40940`; a federal childcare claim of 1,000 reduces federal income to 40,000
  without changing Quebec's base. The 2021 rate is 72%, giving 720. This combines independently calculated
  federal deduction, worker deduction and Quebec credit paths.
- NL, every year: federal claims 6,000 and 4,000 produce `6000 × 8.7% = 522` and `4000 × 8.7% = 348`.
  If the second adult has no remaining tax, only 522 applies. With BPA disabled, income 15,999 and a manual
  8,000 claim leave `(15999 - 8000) × 8.7% = 695.913` tax, which caps the 696 credit. At income 16,000 the
  full 696 applies. Refundable-credit switches do not change this ordering or floor.
- BC, 2019: 50,000 unearned income less an 8,000 claim gives net income 42,000. With one child, MSP adjusted
  income is `42000 - 3000 + 8000 × 50% = 43000`, producing 450 annual premiums. The same amount under generic
  deductions would omit the addback and enter the 390 premium band. The production calculation was already correct.

Before this change, historical childcare returned `unsupported` and applied neither the federal deduction nor
the provincial credits. These examples now calculate the sourced amounts; households without childcare retain
their locked results.

## Validation

`npm ci` and `npm run check` pass: 7,258 tests, 62 browser pages, 392 UI states and 60 contrast scans.
`npm run compare -- origin/main` passes all six width/theme runs with no visible text or control-state differences.
The independent fixture/baseline audits and `year-diff` for each of 2019–2024 pass. Separate historical-childcare
browser checks also pass at 375, 430 and desktop width in light and dark. The year-diff reports show the 2021
Ontario program replacement and its reversal in 2022, and Quebec's 32-to-eight-band change. Unchanged federal
limits and Ontario statutory bands are published fixed values, not accidental carryovers. The 2019 default
report compares with the nearest available year, 2020. Browser commands require macOS execution outside the
sandbox because Chromium's Mach-port registration is denied inside it.
