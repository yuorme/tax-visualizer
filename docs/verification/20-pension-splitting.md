# Automatic pension income splitting (#20)

Coverage: 2019–2026. Initial 2025–2026 research checked 2026-11-27; historical forms checked 2026-11-28.
The [#258 verification](258-pension-splitting-history.md) records annual evidence, calculations and regression coverage.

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

Quebec searches the complete legal cent domain with affine bounds on the household objective. It discards
an election region only when its lower bound rules out an improvement. Domains of up to 2,601 cent pairs
are scored exhaustively, including when one election is fixed at zero. When federal recovery, foreign-credit
and federal benefit or childcare interactions leave Schedule Q independent, the same method searches two
one-dimensional domains. The search keeps zero as the initial feasible election on each objective.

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

All thirteen cases have eligible couple pensions and lower complete household totals. At the original #20, nothing
changed in 2019–2024, in the other provinces' existing cases, or in single/no-eligible-income cases. These aggregate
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

## Issue #262 initial joint search and worker failure

The [post-merge audit](https://github.com/yuorme/tax-visualizer/pull/242#issuecomment-7237271319) found a
local minimum where the former alternating refinement stopped. The new search retains the minimum over
every point at the specified resolution. For a signed cent interval `[lo, hi]`, the global axis is
`round(lo + i × (hi − lo) / 50)` for every integer `i` from 0 through 50, plus zero. The two axes are
crossed without discarding cells or objectives. When the full cent product has at most 2,601 points, the
axes instead contain every cent. Each sampled pair updates a running minimum from zero, within machine
roundoff. Each finer neighbourhood tests all offsets from −3 to +3 on both axes, with steps divided by
four and rounded upward to cents. The small-domain guarantee covers the entire cent lattice. For larger
domains the global guarantee covers the specified 50-interval grid, augmented by the boundary and local
probes. A test with a hidden one-cent minimum exercises the small-domain guarantee. A steep diagonal test
requires the finer search to move both amounts at once.

For the audit household, the provincial FTC branch changes when the Quebec return's local credit capacity
equals foreign withholding minus the actual federal credit. Test the signed difference on the full mesh
edges, including the federal cap edge, with the cent neighbours on either side. A final tax of zero alone
cannot distinguish the plateau side of that boundary from the equality point.

### Independent expectations and mutation replay

Amounts and tax bases use the returns and instructions linked above, the annual schedules cited in the
[senior audit](138-senior-credit-rules.md), the [Schedule F verification](91-qc-health-fund.md) and the
[Manitoba supplement evidence](21-provincial-supplements/evidence-west-phase2.md#manitoba-55-plus).
All five new golden cases are Quebec couples in 2026. The 2025 and 2026 suites retain every existing
golden input, expected value, assertion and tolerance. There were zero moved cases or cells in either year.

**Audit FTC optimum.** Let `f` be the federal election and `q` Schedule Q. Both range from $0 to $23,000.
The donor's two basic taxable incomes are `51,500 − f` and `51,500 − q`. Both remain in the first brackets.
The donor credits $770 federally and $55 provincially, offsetting all $825 withheld. Schedule F is $150.
The recipient's pre-election taxable income is `1.38 × 500 + 10,000 − 23,000 = −12,310`. DTC is
`690 × .150198 = 103.63662` federally and `690 × .117 = 80.73` provincially. The recipient's federal FTC
uses all abated federal tax throughout the domain. The foreign-income share exceeds .835 throughout its
positive taxable range and withholding exceeds its maximum abated tax. For each fixed `q`, increasing
`f` saves `.14 × .835 = .1169` per dollar of donor tax. It can increase the recipient's provincial tax
by at most that same amount through reduced remaining withholding. The objective is therefore
nonincreasing in `f` and the federal cap suffices for the global audit minimum.

At that cap the recipient's federal FTC is `.835 × (.14 × 10,690 − 103.63662) = 1,163.1244223`.
The $336.8755777 remaining credit meets positive Quebec basic tax at
`q = 12,310 + (336.8755777 + 80.73) / .14 = 15,292.89698357…`. Below this point the recipient has
zero Quebec tax and the donor's .14 reduction exceeds the recipient's Schedule F increase of at most .01.
Above it, the recipient uses the entire remaining credit, even when `q` exceeds $22,310 and the
foreign-income share falls below 1. The basic provincial tax changes cancel and Schedule F is nondecreasing.
Compare the neighbouring cents, **$10,123.5743000** at $15,292.89 and **$10,123.5734223** at $15,292.90.
At the latter, donor federal plus provincial basic tax is $8,400.644, recipient provincial tax is
$0.0004223, recipient foreign withholding is $1,500, and Schedule F is $150 + $72.929.
At the former automatic election ($22,586 federal, $15,638.59 Schedule Q), the same four terms are
$8,400.644, $0.0004223, $1,500 and $150 + $76.3859, giving **$10,127.0303223**. At zero, the donor's
abated federal plus Quebec basic tax is $13,230.35, the recipient pays $1,500 withholding, and Schedule F
is $150, giving **$14,880.35**. The golden and both public engine entry points agree with the cent minimum.

**Odd-cent cap.** Half of $10,000.01 is $5,000.005, so the last legal cent in each jurisdiction is
$5,000.00. Moving tax base from the $110,000.01 donor to the zero-income spouse saves tax at every
possible step. Their incomes at the cap are $105,000.01 and $5,000.00. Federal tax after abatement
is `.835 × [.14 × (58,523 + 5,000) + .205 × (105,000.01 − 58,523)] = 15,381.54088675`.
Quebec bracket tax is `.14 × (54,345 + 5,000) + .19 × (105,000.01 − 54,345) = 17,932.7519` and
Schedule F is `150 + .01 × (105,000.01 − 64,355) = 556.4501`. The complete total is $33,870.74288675.
The upward-rounding mutant fails both the automatic cap golden and explicit rejection of $5,000.01.

**Foreign-credit guard.** The spouses start with taxable income $40,000/$6,000. The second has
$10,000 each of foreign dividends and ordinary RRSP withdrawals with a $14,000 RRSP deduction. At
Schedule Q zero, all $1,500 withholding is creditable regardless of the federal transfer, so a
federal-first search keeps zero. At federal zero the uncredited amount starts increasing once the reverse
Quebec transfer exceeds `(840 − (1,500 − 701.40)) / .14 = 295.714285…`. This limits the Schedule F saving
to about $2.96 in the guard bypass. At `(f, q) = (2,000, −1,500)` the recipient's FTCs can cover the entire
withholding, with federal $935.20 and provincial $564.80 against remaining Quebec capacity $630. This
legal pair reaches both lower bounds simultaneously. First-bracket tax is `.2569 × 46,000 = 11,817.40`
and the smaller possible household Schedule F is $150 because its cash base totals $60,000, giving
**$11,967.40**. The mutant gives $11,979.4429.

**Childcare guard.** A $10,000 RPP plus $30,000 other-income donor and a $35,000 other-income spouse
meet at $37,500 each with a federal transfer of $2,500. The first adult's attested earned income is
$12,000 and the second's is zero. At $2,499.99 the second is the lower earner on the form and the
claim is zero. At the tie the first can claim all $6,000, below both the $8,000 expense limit and
the $8,000 earnings limit. Abated federal tax falls `.1169 × 6,000 = 701.40` and CCB rises $420.
Quebec family income stays $75,000 so Schedule C pays `.70 × 6,000 = 4,200`. Quebec bracket tax is
$10,500 and Schedule F remains $300 across the provincial election. With the federal deduction, CCB
is `8,157 − .07 × (69,000 − 38,237) = 6,003.59` and Family Allowance is
`3,068 − .04 × (75,000 − 60,398) = 2,483.92`. The total is
`8,066.10 + 10,500 + 300 − 6,003.59 − 2,483.92 − 4,200 = 6,178.59`. This fixture's tax can agree
under the bypass, so a separate assertion checks that a changing claimant retains the joint search.

**Recovery guard.** The donor has $101,000 from other income and RPP, plus
`3 × (742.31 + 743.05 + 751.97 + 762.50) = 8,999.49` OAS. At federal zero the repayment is
`.15 × (109,999.49 − 95,323) = 2,201.4735`. The other spouse's $300,000 total receipts include
$20,000 ordinary RRSP withdrawals, eligible only for Schedule Q. The Quebec optimum sends $10,000 of
that income to the first spouse. This pays .19 and then .24 on incoming dollars, plus .01 Schedule F,
against .2575 tax relief on the sending return. The provincial net remains lowest at that cap for
every federal election. The donor's starting federal age base is
`9,208 − .15 × (107,798.0165 − 46,432) = 3.097525`. With personal credits enabled, a $500 federal
election reduces total federal tax by $17.42675, including the additional federal age credit and
the lower OAS recovery. At Quebec zero, the extra $75 of provincial taxable income costs $14.25.
At the optimal Quebec transfer it costs $18, making the federal election cost $0.57325 instead of
saving $3.17675. The joint minimum is federal zero. At that pair, the two basic federal tax amounts
after credits and abatement plus repayment are $15,436.962248715 and $59,201.49165. Quebec tax after
BPA is $17,466.99396 and $61,556.1825. Schedule F adds $616.45 and $1,000, giving
**$155,278.080358715**. The bypass chooses the $500 federal transfer with the same Schedule Q election.

**Manitoba junior numerical edge.** At the 2026 $14,479.21 inclusive couple cutoff the age-60 adult
qualifies for all four quarters of the $678.40 band and the age-50 spouse gets zero. $10,925.96 RPP
plus $3,553.25 other income equals that cutoff. The legal $5,458.10 transfer yields $5,467.86 and
$9,011.35, with the same sum. Flipping both signs leaves the exact algebra unchanged but reorders
floating-point additions in the engine. For this household the mutated sum is $14,479.209999999997
and selects the preceding $695.60 band. The targeted test checks the published cutoff with and
without the election.

The five audit mutations were recreated one at a time in an isolated copy and failed by assertion
after the pristine targets passed. Reproduce by rounding the half-cap instead of flooring it, removing
the withholding predicate, removing the childcare predicate, bypassing the endpoint recovery check,
or negating both spouses' federal election adjustment in the Manitoba junior income expression. Run
`node --import tsx --test tests/pension-splitting.test.ts` under Node 26 for each edit.

### Runtime

Median wall time across three alternating Node 26 runs per revision on an M1 Pro. The first three profiles
use the setup in [benchmark.ts](20-pension-splitting/benchmark.ts) across all 13 provinces. The audit row
measures Quebec alone, including all marginal counterfactuals in `compute()`. Times are in milliseconds.

| Household | Compute before | Compute after | Household only before | Household only after |
| --- | ---: | ---: | ---: | ---: |
| Small pension | 3,889 | 3,886 | 489 | 483 |
| Sizing study | 2,647 | 2,609 | 333 | 327 |
| OAS recovery | 5,303 | 5,238 | 775 | 753 |
| Audit household, Quebec | 5,325 | 3,850 | 683 | 526 |

### Worker failure

Only the current render can publish an error. Stale calculations stay hidden in the same layout
slots and the fixed status reports **Calculation unavailable** even at the bottom of the ledger.
The newest input stays saved and the next successful render restores the results. The browser test
forces a worker error between the audit's $102 and $7,777 inputs, verifies that the prior $82,102
comparison is absent from the accessibility tree, checks an obsolete failure while a newer request
is pending, and waits for the recovered $89,777 comparison.

## Issue #262 review round 1

[The review](https://github.com/yuorme/tax-visualizer/pull/263#issuecomment-7237731654) found a second
joint election missed by the mesh. The replacement searches the legal integer-cent domain using
branch and bound. For each rectangle it retains an enclosure `c + a·x + b·y ± e` with independent
normalized coordinates `x, y ∈ [−1, 1]`. Shared coefficients cancel opposed spouse transfers. Addition and
scaling maintain the enclosure. The intersection with ordinary interval bounds tightens the resulting
range without discarding any feasible value.

For a clamp with uncertain sign, `max(v, 0)` on `[l, h]`, where `l < 0 < h`, differs from the
line `h·v/(h−l)` by a value in `[0, −l·h/(h−l)]`. This includes bracket, credit and recovery
boundaries at any angle to the election axes. A discontinuous rule admits both branches when its
comparison straddles the cutoff. Banded GIS uses every applicable band across the tested-income
interval through the same month/category calculation as the ledger. Cent-rounded Quebec senior
assistance is constant when both interval endpoints round alike. Otherwise the rounding term
lies within half a cent.

Foreign tax credits use ratios. Their limits are bounded as
`basicFederal × foreign / max(taxableFederal, foreign / abatementFactor)` and
`basicQuebec × foreign / max(provincialFtcIncome, foreign)`. These denominators are positive on
returns with foreign withholding. For an enclosed numerator `n` and denominator `d`, the identity
`n/d = q₀ + (n−q₀d)/d₀ + (n−q₀d)(1/d − 1/d₀)` bounds the remainder using the two intervals,
with `q₀ = n₀/d₀`. Household withholding in excess of these limits is
`max(0, withholding − federalCapacity − provincialCapacity)`, which stays nonnegative even
across a binding limit. The bound sums basic tax before adding the unused withholding, preserving
the cancellation between returns in tax plateaus.

Every split partitions its parent into two disjoint integer-cent rectangles. An improved candidate
must either be explicitly scored by the ledger or lie in a rectangle that has yet to be eliminated.
The lower bound `c − |a| − |b| − e`, tightened by interval arithmetic, can eliminate a rectangle
only when it cannot contain a better result than the best feasible cent pair seen so far. Otherwise
subdivision reaches singleton pairs, which the ledger scores directly. The stopping argument
applies to the full cent lattice and does not require convexity or a fixed mesh. The search uses
the project's floating-point comparison tolerance and keeps both branches if a reconstructed
interval endpoint lies within roundoff of a cutoff.

The enclosure assumes the configured Quebec rule shapes, nonnegative foreign dividends and
withholding, and finite income within the engine's cent arithmetic. The Quebec Schedule B rate
must equal the first provincial bracket rate for the algebraic line 431 simplification. Payroll
and employment income are constant across elections. The tests assert the supported provincial
program inventory and that the rates and transfer rule permit that simplification. They also
compare singleton objectives and rectangle bounds against the full ledger across OAS, GIS,
allowance, credit limits, childcare, property relief and Schedule F cases in both years. The original
22,801-pair OAS brute-force test and the review's 6,171-pair brute-force check use the ledger alone.
A 2,001-pair synthetic case covers the collapsed-axis shortcut.

### Review household

The 2026 couple uses $62,000 RPP, $10,000 foreign dividends and a $43,000 RRSP deduction on the
first return, and $10,000 other income and a $38,144.57 RRSP deduction on the second. Personal and
refundable credits are disabled. Before elections the signed net incomes are $29,000 and
−$28,144.57. No split gives abated federal basic tax of `.1169 × 29,000 = 3,390.10`,
Quebec basic tax of `.14 × 29,000 = 4,060` and Schedule F of `150 + .01 × (72,000 − 64,355) = 226.45`.
The donor credits all $1,500 withheld, producing **$7,676.55**.

For every legal Schedule Q transfer the donor owes at least $150 in Schedule F. With a transfer
under $19,000, their Quebec basic tax exceeds the $1,400 foreign-credit capacity by at least
14¢ per dollar short, while reducing the spouse's contribution by at most 1¢ per dollar.
With a transfer over $19,000, the spouse's Schedule F alone exceeds $105. At $19,000 Quebec tax
before foreign credit is $1,400. The federal election must reach
`29,000 − 100 / .1169 = 28,144.568006…` to leave at least that amount of the $1,500 withheld.
The spouse starts to owe federal tax above $28,144.57. The only cent between those bounds is
**$28,144.57**, giving no remaining income tax, **$255** in Schedule F and **$1,500** withheld.
The complete objective is **$1,755.00**, down from $1,755.879 at $28,039.30 federal and $19,087.90
Schedule Q. Both engine entry points match the independent calculation.

### Accessible deductions and Manitoba cutoff

The disclosure's accessible name includes its input-derived deduction total even when results are
hidden. The total and label now update before dispatching the worker. The browser asserts that the
accessible name switches from $1,234 to $7,777 during the calculation and stays current after the
forced failure.

For the Manitoba junior benefit, redistributing 21¢ from the younger spouse's other income to
the recipient's CPP gives `10,925.96 + .21 + 3,553.04 = 14,479.21`. The spouses' signed pension
transfers sum to zero before the floor. Adding them separately had put a two-cent transfer a
binary bit below the cutoff. The inputs now omit both transfers from the family-income comparison.
The $678.40 payment holds at zero, at one and two cents, at the larger explicit election and
under automatic splitting.

The review household adds one 2026 Quebec golden with five assertions. Existing golden
expectations in both years remain identical.

### Review runtime

Median of three alternating wall-time runs per revision on the same M1 Pro with Node 26.
The first three profiles run across all provinces. The last two use Quebec alone. Compute
includes marginal counterfactuals. Times are in milliseconds.

| Household | Compute at ab9f044 | Compute after review | Household at ab9f044 | Household after review |
| --- | ---: | ---: | ---: | ---: |
| Small pension | 4,175 | 2,980 | 514 | 388 |
| Sizing study | 2,760 | 2,147 | 346 | 272 |
| OAS recovery | 5,518 | 3,081 | 799 | 441 |
| Original audit, Quebec | 3,879 | 24 | 528 | 3 |
| Review household, Quebec | 15,579 | 132 | 2,039 | 16 |

## Issue #262 review round 2 and the one-dollar tolerance

The [second review](https://github.com/yuorme/tax-visualizer/pull/263#issuecomment-7238242198)
found that reconstructing the ledger in binary64 could lose a benefit at a discontinuity. These
changes supersede the round 1 stopping argument. The result must be **within $1** of the lowest
household net tax among all legal election pairs and at least as good as no split. The comparison
provides an estimate. Chasing sub-dollar improvements adds work without improving that estimate
enough to justify the time. Elections still use integer cents and the ledger retains its raw tax
arithmetic.

### Enclosing the ledger

The affine form continues to retain shared coefficients for the two transfers. Addition and
scaling move the rounding of each stored coefficient into the residual. Interval endpoints and
residual arithmetic expand outwards by a relative binary64 ulp plus a subnormal unit. A transfer
box uses the signed cent endpoints, with outward allowance for their conversion to dollars and
reconstruction as a center and radius. Each rectangle intersects only intervals that enclose
the same quantity.

At a clamp, let `d = a − b` range over `[l, h]`. For any represented slope `s ∈ [0, 1]`, the
residual of `max(d, 0) − s·d` lies in `[0, max(−l·s, h·(1−s))]`. The bound expands this
residual outwards, including the subtraction used to form `1−s`. A cutoff selects one branch
only when the full test interval is on that side. A test whose transfer coefficients are zero
still carries its monetary residual. The senior-assistance bound rounds both endpoints using
the same cent conversion as the ledger. When they round differently the affine residual covers
half a cent and the rounding of the conversion operations.

For the foreign-credit ratios, let `n` and `d` be the enclosed numerator and positive
denominator. The expression `q + (n−q·d)·s + (n−q·d)·(1/d−s)` equals `n/d` for any
represented `q` and `s`. Bounding the final product with outward reciprocal endpoints covers
rounding of the chosen slope as well as variation across the rectangle. The foreign-credit
caps impose a positive denominator wherever a ratio affects the objective. The ledger's
shares, credit capacities and household expression then account for the same withholding once.

The ledger and bound group some continuous expressions differently. In addition to roundoff
in the enclosure itself, each regrouping stage widens by `2,048 × ε × S`, where `ε` is
`Number.EPSILON` and `S` includes absolute income and deduction components, tax, benefits,
eligible childcare costs and the open-gate grant. This allows 256 full rounding units at eight
times the household monetary scale per stage. The two returns' 2025–26 net-income, progressive
bracket, transfer, and family-benefit expressions fit within that allowance. Clamps and
minima have unit sensitivity to their largest operand error. Nonlinear stages carry the
allowance into the compared amounts before a branch or cent rounding, and into both ratio
operands before divide. The supported rule shapes, nonnegative withholding, and finite amounts
within safe cent arithmetic are the same assumptions as in round 1.

### Certifying a result within one dollar

For each discarded box, `lower >= best − $1`, so its true minimum is at least `best − $1`.
Every retained box eventually divides into smaller boxes or individual elections. The best
candidate can only improve after a box is discarded, which preserves its guarantee. Zero is
the initial candidate and stays available as a final check. The outward enclosure is computed
independently of the stopping tolerance.

When there is no foreign withholding, childcare, GIS, Allowance or varying OAS recovery, the
raw objective is a sum of separate federal and Quebec functions. Each scalar search spends
half of the dollar after reserving four regrouping allowances. The reservation covers the
rounding difference between the no-split ledger, two scalar ledgers and the combined ledger.
Where provincial foreign-credit capacity can bind, interpolating two ledger values proposes
the two cents surrounding its crossover. The search only accepts a cheaper scored candidate.

The balanced profile has 600,001 legal transfers on each axis. For both spouses, incomes
stay in the first federal and Quebec brackets, Schedule F stays capped at $150, and the FTC
limits of 11.69¢ federal and 14¢ Quebec cover the 15¢ withheld. Exact combined tax is
`76,002 × (.1169 + .14) + 300 = $19,824.9138`. The outward root lower bound already lies
above that total less $1, so the search can resolve all 360,001,200,001 pairs at the root.

### Regressions and structural coverage

- The five grant reproductions have exactly $64,200 of family net income before floating-point
  regrouping. For the largest case, the spouses' Canadian other income totals $44,000, taxable
  dividends are `1.38 × $766 + $429`, CPP/QPP is $13,754.20, and the ordinary withdrawal is
  $4,959.72. The two signed transfers cancel. The bound keeps the $500 award even when the
  zero-election ledger computes $64,200.00000000001. The exact-cent oracle reaches **$15,513.43**
  instead of the prior **$16,013.43**. It runs all 247,987 legal Schedule Q amounts.
- The half-cent senior-assistance household has $46,250 of exact provincial family net income.
  The unrounded support is `2,000 − .0547 × (46,250 − 46,200) = $1,997.265`. The region
  keeps the $1,997.27 branch as well as the $1,997.26 branch. The oracle's rounded total is
  **$7,695.66**.
- In #262, the foreign-credit reproduction's $0.60 election on both axes saved about $2.18 × 10⁻⁹.
  After #213 corrected the credit order, the raw saving is about $1.227 × 10⁻⁹.
  See the [revised derivation](213-qc-foreign-tax-credit.md#pension-election).
  Zero remains within tolerance at **$20,418.49**. A separate test checks
  that a $1.01 saving stays searchable and that the search can discard a $0.99 saving.

The household total and Quebec bound use the same signed registry of tax and benefit sources.
Both evaluators provide every required entry, including the registered refundable sources.
The structural test guards the ledger return and refund aggregation from bypassing that registry.
The provincial program inventory and ledger-enclosure comparisons still apply. The second
review's injected conditional $500 benefit fails the structural test.

The [third review](https://github.com/yuorme/tax-visualizer/pull/263#issuecomment-7239044385)
found a second injection path through the flattened credit list. Refunds now sum the registered
terms in their original order, and the list exposed by the ledger is read-only. The structural
test also rejects the reviewer's `credits.push` mutation for Quebec pension households with at
least three children and second-spouse federal net income from $40,000 to under $41,000.

The property test exhausts 256,864 legal cent pairs across 48 seeded small households in 2025–26
and 276,488 pairs across all seven reproductions, for 533,352 evaluations in total. Each chosen
total must be within $1 of the brute-force minimum and at least as good as zero. The tests also
check the bound against the unrounded oracle without extra comparison tolerance.

### Audit results and goldens

The first audit still gives **$10,123.5734223** at $23,000 federal and $15,292.90 Schedule Q.
The cap crossover yields the previously verified $3.4569 saving, and its automatic golden is
unchanged. The second audit's $1,755 reference now uses the independently verified explicit
election. Its amounts, tax, withholding and contribution expectations retain their exact
values. The automatic check uses the one-dollar contract alongside the original 6,171-pair
oracle. The automatic selection of $28,139.17 federal and $19,004.51 Schedule Q gives zero
remaining income tax. Its $100.631027 federal credit leaves $1,399.368973, enough to offset
the full $1,399.3686 Quebec liability. With $1,500 withheld and `150 + .01 × (29,004.51 − 18,500)`
in Schedule F, the total is **$1,755.0451**. The automatic OAS grid test also checks the dollar
tolerance, and its explicit $1 election on both axes still matches the raw grid minimum.

### Runtime with a one-dollar tolerance

Median of three runs per revision on the same M1 Pro with Node 26, in milliseconds. The first
three rows run across all provinces. The last four measure Quebec only. Compute includes the
marginal counterfactuals.

| Household | Compute at b72e6f0 | Compute after review | Household at b72e6f0 | Household after review |
| --- | ---: | ---: | ---: | ---: |
| Small pension | 3,591 | 3,303 | 451 | 402 |
| Sizing study | 2,334 | 2,051 | 300 | 270 |
| OAS recovery | 3,363 | 2,732 | 478 | 392 |
| Original audit | 26 | 26 | 3 | 3 |
| Second audit | 145 | 139 | 18 | 17 |
| Balanced plateau, cold first call | 4.27 | 4.34 | 5.37 | 5.20 |
| $500 municipal grant | 6.19 | 5.24 | 2.19 | 2.82 |
