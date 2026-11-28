# Automatic pension income splitting (#20)

Coverage: 2025–2026. Research checked 2026-11-27. Historical back-fill needs a separate History issue after merge.

This implements the pension-splitting portion of [the #135 sizing study](16-seniors-sizing.md#pension-splitting),
after [public pensions](18-oas-cpp.md), [senior credit classification](138-senior-credit-rules.md) and the
[Alberta supplemental-credit study](147-alberta-supplemental-credit.md). The sizing study's $30,000 election
is a feasible illustration, not an independently established optimum for the complete current model.

## Primary sources and supported receipts

The following official publications were downloaded with `npm run fetch-source`; their cached headers record
the URL, retrieval date, publication metadata and original-file SHA-256:

- [CRA pension income splitting](20-pension-splitting/sources/pension-split-cra.txt).
- [2025 T1032, all four pages](20-pension-splitting/sources/pension-split-t1032.txt).
- [Quebec 2025 guide, pages 22–23 and 35](20-pension-splitting/sources/pension-split-qc-guide.txt).
- [2025 Quebec Schedule Q](20-pension-splitting/sources/pension-split-qc-q.txt).

Revenu Québec's HTML endpoint returned HTTP 403 to the downloader; its official PDF guide and Schedule Q
were accessible and are the cached filing evidence. Existing credit classification also uses CRA's
[line 31400 chart](2025/sources/seniors-pension.txt). The continuing rule is used for 2026 pending final forms;
that continuation is marked estimated in the new annual program entries.

| Receipt already supported by the model | Federal transferor under 65 | Federal transferor 65+ | Quebec transfer |
| --- | --- | --- | --- |
| RPP lifetime pension | Eligible | Eligible | Eligible only if transferor 65+ |
| RRIF/LIF | Only eligible survivor receipts | Eligible | Eligible only if transferor 65+ |
| RRSP annuity | Only eligible survivor receipts | Eligible | Eligible only if transferor 65+ |
| Ordinary RRSP withdrawal | Ineligible | Ineligible | Eligible line 122 income if transferor 65+ |
| OAS, CPP/QPP, GIS/Allowance | Ineligible | Ineligible | Ineligible |

The supported receipts are domestic cash retained after rollovers. An ordinary RRSP withdrawal is not an
RRSP annuity. RRIF amounts rolled to an RRSP, another RRIF or an annuity are excluded federally; Schedule Q
also subtracts specified transfers, refunds and deductions from its eligible line-122 amount. Special slips,
foreign pensions, RCA receipts, death-year/part-year marriage and cross-province spouses remain outside the
existing input model. Do not infer eligibility for those cases from these four receipt types.

## Elections, credits and cash

T1032 permits at most **50%** of the transferor's eligible pension income. There is only one federal joint
election per year: where both spouses have pensions, consider either direction, not two simultaneous transfers.
The recipient may be any age. The election reduces the transferor's line 23600/26000 income through line 21000
and adds line 11600 income to the recipient. Pension cash stays with the original payee.

Recompute credits and unused-credit transfers after the election. T1032 step 4 reduces the transferor's
eligible pension-credit base. A recipient 65+ may count the received eligible amount. For a recipient under
65, step 4 note 1 excludes the older transferor's ordinary RRIF/annuity receipts from its eligible subset;
eligible survivor receipts are excepted. The younger recipient's creditable incoming amount is capped by
half of that qualifying subset, as well as the amount actually elected. This is not a pro-rata allocation
of an arbitrarily selected pension type. Existing own pension income and each jurisdiction's cap still apply.

Quebec Schedule Q is a separate provincial election. The transferor must be 65+ even for an RPP lifetime
pension; the recipient has no minimum age. Within the supported domestic inputs its eligible base includes
ordinary RRSP withdrawals, unlike the federal election. The elections may have different amounts or directions.
Use the provincial election for Quebec income, Schedule B's retirement amount and Schedule F, while importing
the actual federal OAS repayment deduction on TP-1 line 250. Preserve federal income bases for federal benefits.

T1032 step 5 transfers the pension's tax withheld in proportion to the elected income. Schedule Q part B
does the equivalent for Quebec withholding. This engine models final annual liability, not pension withholding
or return balances. Its `wh` is foreign dividend withholding. Consequently no pension-withholding adjustment
is added to tax or cash, and foreign withholding is untouched.

## Optimization design

Each province evaluates the complete household objective, including OAS recovery and its deduction,
GIS/Allowance, provincial cash supplements, refundable credits, childcare and property relief. Sales, fuel
and the gross property bill are constant for a given province and election. Include zero explicitly and
retain it on a tie; a chosen result must never be worse than the evaluated no-election household.

Elections use integer cents, with the legal cap rounded down, never up. The scalar search exhausts a
100-interval global mesh over the legal range, including both directions, then adds income/credit roots
from the year's data. It tests the boundary and adjacent cents. Coordinates include individual taxable/net
income, family income before/after floors, gross return income, pension caps, credit exhaustion and the
Manitoba spouse-age switch. Repeating GIS/Allowance and GAINS bands and Ontario CARE steps are expanded
from their sourced widths/offsets; Manitoba's OAS offset is applied before looking for its table edges.
Every sampled minimum is refined with integer golden-section steps and an exhaustive final cent interval.
The whole objective is not assumed convex. Foreign-tax-credit ratios are evaluated rather than linearized.

Quebec uses a joint 50-interval mesh on each axis before refining each connected minimum basin. Conditional
scalar refinements include the same data breakpoints and repeat until the election stabilizes or a tied
state repeats. An axis without eligible income is fixed at zero and the remaining axis uses the scalar search.
Connected flat minima are refined together; this avoids repeatedly exploring the same flat
return. Critical boundaries are also tested on mesh edges even when all sampled costs tie: individual-income
ties, credit exhaustion, Quebec retirement caps and family benefit thresholds must not disappear in a plateau.
A boundary that improves on the mesh is refined along both axes. Zero remains a candidate throughout.
When federal repayments, foreign-credit capacity and federal
benefit/childcare interactions cannot change provincial results, the two axes are separable and each is
searched once. An OAS recovery deduction or foreign-credit interaction instead triggers the joint search.
The full ledgers have a bounded evaluation cache; the Cartesian product is not retained in memory.

Grid spacing alone does not locate the optimum: tax-credit exhaustion, inclusive property cliffs and
Quebec's retirement-cap boundary are resolved separately to cents. Tests compare the production search
against every cent across an actual property cliff and all 22,801 federal/provincial cent pairs for a
Quebec OAS-recovery household. Additional analytic non-convex cases exercise a narrow inclusive cliff,
both directions and different federal/provincial optima. Future rule programs with new decision surfaces
must add their boundary coordinates alongside targeted and golden coverage.

## Alberta #147 re-sizing

The earlier conservative bound already allows the claimant's full own pension credit and the spouse's
full unused pension and age credits together with a full spouse amount and maximum payroll credits.
Splitting cannot enlarge any of those annual caps. After splitting, claimant net income is still at least
taxable income and household pension cash is conserved. OAS adds nonnegative taxable cash; its recovery
deduction cannot enlarge the supported credit-base bound or create cash below taxable income.

Therefore the #147 inequalities continue to hold for the selected election, including the combination
of automatic OAS and splitting: `B <= 2p + a + 2k + w + A(t)` and `H >= q + 50u` for nonnegative income
components. The independently calculated maximum usable household relief remains $50.535304 in 2025
and $53.593391 in 2026; the effective-rate/gap bounds remain 0.080822 and 0.083897 percentage points.
They are below the 0.1-point scope rule. A freely chosen unrelated capital loss has the same disclosed
denominator sensitivity as #147 and is not new evidence of materiality. No Alberta supplement data is added.
Tests exercise the actual selected Alberta election as well as this invariant bound.

## Existing golden changes: independent checks

Legacy `tests/golden/2025.json` and `2026.json` contain no typed eligible couple pensions and do not change.
Only `features/senior-credits.json` and `features/senior-audit.json` change: 13 existing cases, 27 numeric
assertions. There are no input, tolerance, assertion-count or unrelated baseline changes.

| Year | Province | Cases | Numeric assertions changed | Reason |
| --- | --- | ---: | ---: | --- |
| 2025 | MB | 3 | 7 | Pension transfer and spouse-age family-benefit interaction |
| 2025 | ON | 1 | 2 | Small election before the provincial pension-credit cap starts falling |
| 2025 | SK | 3 | 5 | Shared child/senior pool and spouse credit after income transfer |
| 2025 | QC | 1 | 2 | Federal repayment deduction and provincial household pool |
| 2026 | MB | 3 | 7 | Same continuing Manitoba rules |
| 2026 | ON | 1 | 2 | Indexed Ontario pension cap |
| 2026 | QC | 1 | 2 | Indexed Quebec pool, same repayment interaction |

All thirteen cases have eligible couple pensions and lower complete household totals. Nothing changes in
2019–2024, in the other provinces' existing cases, or in single/no-eligible-income cases. These aggregate
counts concern existing expected assertions, not a recapture of engine snapshots.

Independent arithmetic uses the already cached annual return/worksheet sources in the #138 and #206 notes:

- Manitoba's $20,000/$21,000 and $19,508/$21,000 couples each elect $1,000 of the $3,000 RPP. Retained
  pension still supplies the donor's full federal $2,000 and Manitoba $1,000 caps. Manitoba S2 prior capacity
  falls $1,000, giving recipient transfers $1,508 and $2,000. Unused age, rather than only unused pension,
  now supplies the spouse-age family base $2,065. Recipient family benefit rises from $18.90 to
  `$18.90 + (2,065 − .09 × 1,000) × .108 = $232.20`. Additional usable pension relief is $108;
  combined saving is `$108 + $213.30 = $321.30`, in either year. Both federal returns remain at zero.
  These cases combine two effects of the same election: S2 and the spouse-age family benefit.
- Manitoba's $80,000/$20,000 couple instead moves $1,000 toward the higher earner. Their new own pension
  credit plus released S2 base saves `$2,000 × .108 = $216`, against $127.50 additional Manitoba bracket
  tax. Federal net cost is `$1,000 × (.205 − .145) = $60` in 2025, or $65 in 2026. Net savings are
  **$28.50/$23.50**; the donor's tax stays zero. Transfer base is $1,508 instead of $508.
- Saskatchewan's same $80,000/$20,000 couple has prior capacity $509 before, zero afterwards. Released
  base $509 plus new own pension $1,000 saves `$1,509 × .105 = $158.445`; the spouse amount also rises
  $1,000, saving $105. Additional provincial bracket tax is $125 and federal net cost $60. Household saving
  is **$78.445**; senior transfer is $8,813 instead of $8,304.
- The two order-reversed Saskatchewan child-pool cases elect $500. Child transfer rises $500 and senior
  transfer falls $500, preserving the shared pool. Own recipient pension and spouse bases each add $500.
  Saving is `$1,000 × .105 − $500 × (.125 + .205 − .145) = $12.50` in either input order.
- Ontario's employed pension donor keeps its own provincial cap by moving exactly `$2,000 − $1,762 = $238`
  in 2025, or `$2,000 − $1,796 = $204` in 2026. Prior taxable income $21,835 falls to $21,597/$21,631.
  S2 transfer rises dollar for dollar to $279.75/$638.75. Two provincial credit increments at .0505 offset
  .0915 bracket tax, saving `.0095s`. Federal bracket/credit cost is `.06s`/`.065s`, while the donor's Ontario
  Health Premium falls `.06s`. Complete savings are **$2.261/$0.918**; moving past these caps is worse.
- Quebec's existing recovery couples elect the maximum federal $1,500, reducing repayment by
  `$1,500 × .15 = $225`: $981.90 → $756.90 and $701.55 → $476.55. Less federal recovery deduction raises
  combined Quebec line 275 income $225. The household pool therefore falls `$225 × .1875 = $42.1875`:
  $3,515.48125 → $3,473.29375 and $3,927.103125 → $3,884.915625. The independent provincial elections are
  `$3,000 − $3,470 / 1.25 = $224` and `$3,000 − $3,541 / 1.25 = $167.20`: the last dollar retaining both
  Quebec retirement caps while reducing Schedule F income. These cases combine the federal repayment
  deduction with the Quebec pool; copying the federal election would lose retirement credit.

## New golden map and complete-objective example

`tests/golden/features/pension-splitting.json` adds 23 cases; its test runner has no engine capture mode.
`python3 -B docs/verification/20-pension-splitting/calculate.py` independently reproduces the annual bracket
totals, the Ontario example and the Alberta bounds. Its constants are transcribed from the annual schedules
already cached for #138/#206 and the property-relief verification; it imports no production engine or data.

| Rule path or boundary | New golden IDs (both years unless stated) |
| --- | --- |
| Zero remains best even with eligible pensions | `AB-zero-tie` |
| No eligible RRIF/annuity before 65; ordinary withdrawals excluded federally | `AB-no-eligible` |
| RPP before 65; one transferor; binding 50% cap | `AB-cap-rppLifetime` |
| RRIF and annuity at 65; binding cap | `AB-cap-rrif`, `AB-cap-rrspAnnuity` |
| Both spouses have eligible pensions; reverse direction | `AB-both-reverse` |
| Quebec's own 65-year transferor rule | `QC-younger-RPP` |
| Quebec ordinary withdrawal and separate election | `QC-ordinary-separate` |
| Younger recipient's qualifying subset, defeating pro-rata treatment | `younger-recipient-subset` |
| Survivor income before 65; younger recipient's credit | `younger-survivor` |
| OAS and CPP excluded from both eligible pension and pension credit | `ON-public-excluded` |
| Inclusive benefit cliff; full objective differs from tax-only | `2026-ON-property-cliff` |

The last example has a 70-year-old with $58,000 RPP, a 64-year-old spouse with zero income, a $500,000
Toronto home and its $3,800 estimated levy. Personal credits are off to isolate tax brackets, the existing
Ontario tax reduction, health premium and property programs; refundable credits are on. Stated prior levy
is zero, so the otherwise eligible cancellation equals the whole current levy. No OAS/GIS is entered.

An election of $4,000 produces federal taxable incomes $54,000/$4,000 and gross household return income
`$58,000 + $4,000 = $62,000`, exactly the inclusive cancellation limit. Federal tax is `$58,000 × .14 = $8,120`.
Ontario donor bracket tax is `$53,891 × .0505 + $109 × .0915 = $2,731.469`; the recipient's $202 bracket
tax is entirely removed by Ontario's tax reduction. Health premium is $600. Refunds/relief are GEB $311.60,
Ontario sales credit $0, homeowners grant $67.10, senior OEPTC $998.42 and cancellation $3,800: **$5,177.12**.
Thus the household objective is **$6,274.349**, $366 below the no-election result. Another cent of election
loses the $3,800 cancellation. Tax alone instead prefers $5,940.59, the last cent retaining the recipient's
full Ontario tax reduction; using that election in the full household result is materially worse.

The existing S2 unit test now explicitly evaluates a zero election, preserving its original independently
calculated capacity assertion. Its separate optimized golden cases test the new automatic behavior.
The invariant matrix checks 104 year/province/household combinations, including GIS/Allowance and property
relief, for a result no higher than no split, conserved cash, unchanged foreign withholding and legal caps.
The selected-election Alberta/OAS example has zero usable supplemental credit in both years; the wider
independent #147 bound above remains below 0.1 points. No Alberta data value changes.

## Runtime and page validation

Run `fnm exec --using=26 node --import tsx docs/verification/20-pension-splitting/benchmark.ts` on the M1 Pro.
At the initially reviewed head `fead71c`, one measured 2026 run gave:

| Household | All 13 primary household optimizations | Full `computeAll`, including marginal counterfactuals |
| --- | ---: | ---: |
| Small eligible pension ($2,000; other income $80,000) | 547 ms | 4,513 ms |
| Sizing-study incomes/pensions ($100,000/$40,000; pensions $80,000/$20,000) | 379 ms | 3,044 ms |
| Same study household plus automatic OAS for both | 851 ms | 5,919 ms |

These are wall-clock observations, not performance assertions. The page's full result also re-optimizes each
marginal/investment counterfactual; those dominate runtime. A connected-plateau optimization reduced the
OAS example from about 25 seconds to about 6 seconds without changing the chosen objective. No background
worker existed at that head. Review round 1 below replaces that synchronous page path with an inlined worker.
The full built-page smoke suite exercises the added tooltip sequence.

The ledger shows the household's federal transfer, direction and share for the selected province, plus
Quebec's independent provincial transfer. Both tooltip texts state the complete objective, typed eligible
receipts, exclusions, recipient-credit check, cap and year coverage. Existing notes no longer say splitting
is unsupported in these years. Age/cap values in the tooltip come from annual data. Assertions for each
tooltip and ledger/page overflow run at 375, 430 and desktop width in both themes. A focused run passed all
six combinations, with both Ontario and Quebec selected and no browser errors.

## Review round 1: responsiveness and interaction coverage

The posted [Astra review](https://github.com/yuorme/tax-visualizer/pull/242#issuecomment-7234960699)
identified repeated synchronous optimization and six surviving mutants. No existing golden input, expected
value, assertion or tolerance changes in this round. New expectations are in the separate
`features/pension-splitting-interactions.json` fixture; the original 23 cases remain intact.

### Work reduction and cancellation

`compute()` now submits the primary household, all income bumps and the investment counterfactual to one
per-province search plan. They share a global mesh, boundary evaluations and numerical caches. Each objective
still selects its own optimum: holding the primary election fixed would change marginal results at cliffs.
The scalar search refines each objective's basins; the joint Quebec search does the same on the shared surface.
Extra boundary/refinement samples evaluate only their owning objective, on demand; they do not multiply all
other counterfactual calculations. Constant coordinate layout/threshold metadata is reused across samples.
Independent Quebec objectives are grouped separately from coupled ones: a foreign-dividend counterfactual
must not force every otherwise independent objective through a Cartesian mesh. A targeted comparison against
standalone household searches checks all six income bumps in Ontario and Quebec, including OAS recovery.
An additional differential run against `fead71c` matched totals, benefits, investment tax, all marginal rates
and chosen elections for 78 province/year/household combinations: both years, all 13 provinces, and the small,
OAS-recovery and investment-income household profiles. No different tie elections or rounding results occurred.

Provable pruning skips thresholds outside each edge's coordinate image using binary search over the sorted
source values. Constant coordinate edges and flat interior basins remain skipped. The childcare setup pass
needs effective people and earnings only, so it uses the explicit zero-election engine path without marginal
calculations. Completed province/history results are cached by the complete calculation input; display changes
reuse them. No income approximation, tax constant or search-precision reduction is introduced.

These cuts alone still measured 2.52–2.58 seconds for a real income event, or 10.78–11.00 seconds at 4× CPU
throttling, on the review's $80,000 other-income/$2,000 RPP couple. Consequently the page runs pension calculations
and historical comparisons in a Web Worker. The build bundles its code into a string in the single HTML;
the page creates a local Blob worker, with no fetch or separate asset. Engine code remains DOM-free.
New requests terminate the old worker, stopping its computation, and obsolete render revisions cannot publish.
The page saves the newest inputs immediately and marks results busy until their matching answer arrives.

The browser regression measures trusted Chromium income `input` events at normal and 4× CPU speed, checks the
event and next animation frame against 500 ms, sends two changes while a job is running, verifies termination
and the newest result, and checks that a sort change starts no calculation. Both original ledger tooltips
still pass all six viewport/theme combinations. An isolated run at 375 px, opening `dist/index.html` directly
from `file://`, measured the following on the M1 Pro:

| Chromium CPU rate | Trusted income-event handling | Next animation frame |
| --- | ---: | ---: |
| Normal | 1.9 ms | 9.1 ms |
| 4× throttling | 6.9 ms | 8.5 ms |

This standalone-file run also passed worker cancellation, newest-result publication and the display-cache
assertions, with no script errors or unexpected asset requests. The numbers measure main-thread input latency;
the numerical calculation continues asynchronously and can still take seconds. Full validation is reported
in the PR. A six-viewport/theme comparison against `fead71c` showed no text or control-state differences.
Chromium's page CPU throttling does not throttle dedicated workers. These measurements demonstrate input
responsiveness, not numerical throughput on a phone. The round-2 reviewer measured input-to-final-results
latency of 2.85 seconds normally and 2.79 seconds with page-only 4× throttling on the reviewed head.

### Independent new expectations

These use the existing cached annual forms linked in the [senior-rule audit](138-senior-credit-rules.md),
[Schedule F verification](91-qc-health-fund.md),
[supplement verification](21-provincial-supplements/evidence-west-phase2.md)
and [GIS verification](19-gis-allowance.md), plus the CRA and Quebec election sources cached above.
`calculate.py` transcribes the following arithmetic without importing production code or YAML.

- **Recipient age taper:** a $10,000 federal election into an older spouse's $50,000 other income creates
  $60,000 net income. The federal age base is `9,208 − .15 × (60,000 − 46,432) = 7,172.80`; Alberta's is
  `6,345 − .15 × (60,000 − 47,234) = 4,430.10`. Omitting incoming pension from the taper overstates both
  bases by $1,500. The fixture also asserts the full $10,000 incoming eligible pension and $60,000 taxable income.
- **Quebec retirement pool:** the older donor has $60,000 other income and $30,000 RPP; the spouse starts
  at zero. A $2,000 provincial election leaves $28,000/$2,000 eligible receipts and $90,000 family income.
  Schedule B's pool is `2 × 3,986 + min(3,541, 1.25 × 28,000) + min(3,541, 1.25 × 2,000)
  − .1875 × (90,000 − 42,955) = 5,192.0625`. The higher-income return can use the whole pool, giving
  `.14 × 5,192.0625 = 726.88875` credit. Ignoring the election loses the recipient's $2,500 base/$350 credit.
- **Quebec Schedule F:** both spouses are 68; $30,000 RPP belongs to one spouse. With personal credits
  enabled and refundable credits off, ordinary income tax is zero. The unsplit contribution is
  `min(150, .01 × (30,000 − 18,500)) = $115`. A legal provincial transfer of at least $11,500 puts both
  incomes at or below $18,500, giving zero contribution and total. The optimized fixture asserts the $115 saving.
- **Alberta individual floors:** older OAS spouses have $4,000 RPP/$6,000 RRSP deduction and $20,000 RPP.
  Without splitting, ASB income is `max(0, 4,000 − 6,000) + 20,000 = 20,000`. A $2,000 election from the
  second spouse gives `max(0, 4,000 + 2,000 − 6,000) + 18,000 = 18,000`. Each half-year's annual couple
  payment is `5,918 − income × rate`, using .1554 then .1717; divide by 24 for each person's monthly amount,
  round to four intermediate decimals, then upward to cents. At $18,000 the monthly amounts are $130.04 and
  $117.81: `2 × 6 × (130.04 + 117.81) = $2,974.20`. At $20,000 they are $117.09 and $103.50, totalling
  $2,647.08. The difference is **$327.12**. Named recipients each receive $1,487.10; all $2,974.20 is reported
  on the higher-income spouse's return. Adding signed income only after the individual floors is wrong.
- **GIS accounting:** an OAS/GIS pensioner has $6,000 RPP and elects $2,000 to the Allowance spouse.
  ISP3026 other/tested income is $4,000/$2,000 per person; the household table input remains $6,000.
  Removing both signed adjustments leaves the combined input unchanged, so an aggregate-only assertion cannot
  detect this mutant. The fixture asserts both individual `other`/`income` entries and the combined table input.
- **Boundary neighbours:** two analytic golden cases test the scalar/joint search contract, rather than
  purporting to be another government benefit. On the cent lattice, the open band
  `[1,234.56 − .01, 1,234.56)` contains exactly $1,234.55. A $100 refund only in this band has the unique
  federal optimum $1,234.55 and objective −$100; the exact root and right neighbour get zero. All global mesh
  points tie at zero, preventing basin refinement from accidentally rescuing a missing left neighbour.
  This catches the review mutant that retained only `+1` at scalar and joint boundary edges.

`python3 -B docs/verification/20-pension-splitting/mutations.py` replays the ten review mutants in an isolated
temporary copy, first requiring the pristine targeted suite to pass. It preserves the review mutations; the
RPP-age mutation is restricted to the eligibility predicate so it does not introduce an unrelated out-of-scope
variable into the donor-subset predicate. Logs name the specific failed assertions. This round adds five
household interaction goldens and two analytic boundary goldens; existing fixtures are never recaptured.

Final replay: **10/10 mutants killed, zero survivors**. Each formerly surviving mutant fails its new independent
case: recipient age taper, Quebec retirement pool, Schedule F, Alberta individual income floors, GIS per-person
accounting and both boundary-neighbour cases. The original four killed mutants (younger-recipient subset cap,
RPP age rule, separate Quebec election and 50% cap) remain killed. The pristine targeted suite passes first.

## Review round 2: pending surfaces and returning to cached inputs

The [second review](https://github.com/yuorme/tax-visualizer/pull/242#issuecomment-7235563285) found that the
normal-flow status was offscreen at the ledger, leaving old values looking final, and that a cache hit did
not cancel a different unfinished job. Both new browser assertions failed on `fe22738` before the fixes.

While calculating, stale household totals, chart values/order, comparison, rankings, complete ledgers,
history tables and calculated panel summaries use `visibility: hidden`, preserving their layout boxes.
Inputs remain available. Numeric tooltips are dismissed and suppressed until results are ready. A reserved
status slot prevents page movement while its visible message stays fixed in the viewport, including at the
bottom of the ledger. Pending ends after the matching result has been rendered. The regression holds real
worker replies at the message boundary;
at 375, 430 and desktop in light/dark it checks hidden stale values, visible status, unchanged page geometry
and scroll position, no sideways scrolling, and restoration after the matching result arrives. It also
checks a previously populated history table while the next comparison is pending.

The calculation client cancels unfinished work before returning a cached answer; same-input pending requests
still share their promise. The exact `7777 → 12345 → 7777` regression requires immediate termination, no new
worker for the cache return, and the cached 7777 result. This round changes no engine code, data or goldens.
