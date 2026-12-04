# Milestone 11 retro data: US engine

**41 merged PRs closed 41 issues.** The 42nd closed issue was the integration parent #429.
Its three children each have a row below. The window is December 1–3, 2026. The first M11 merge was
December 2 at 21:44 UTC (#456) and the last was December 3 at 21:50 UTC (#534).
#434 and #478 moved to M12. #533 was filed during M11 and remains open in M12.
[Closed milestone issues](https://github.com/yuorme/tax-visualizer/milestone/11?closed=1) · [Parent #429](https://github.com/yuorme/tax-visualizer/issues/429)

## Per issue

All coders used Codex. Sol 6.1, Sol 6.2 and Astra denote `gpt-6.1-sol`, `gpt-6.2-sol`
and `gpt-6.2-astra`. Opus denotes Claude Opus 5.5 (`claude-opus-5-5`). Efforts are the actual dispatches.
Each PR link opens its verdicts. **Verdicts** counts posted reviewer decisions through final disposition.
**Heads** counts distinct reviewed revisions. A paired or triple review adds two or three verdicts on one head.
Coder reports, smoke-test updates and the explicitly partial review on #481 have no verdict.
On #532 the orchestrator accepted the final head after the second request for changes.

Token amounts sum the dispatch log in thousands before rounding to millions. Each resumed session contributes its
latest cumulative reading once. A missing session or final reading gives **n/r**, with the known subtotal in
parentheses. Approximate Opus readings retain the dispatch-row estimate. Review tokens include the 328k retrospective
comparison on #474, which has no pre-merge verdict. The separate 38k reproduction on main and collector-branch
work for #444 and #452 fall outside the 41 PRs. the dispatch log (orchestrator scratchpad, not committed)

| Issue | PR | Class | Coder model / effort | Coder tokens | Reviewer model / effort | Review tokens | Verdicts | Heads | What extra rounds fixed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [#422](https://github.com/yuorme/tax-visualizer/issues/422) | [#457](https://github.com/yuorme/tax-visualizer/pull/457) | Normal | Sol 6.1 xhigh/medium | 0.74M | Astra high | 0.42M | 5 | 5 | After-tax premiums, EITC eligibility and tables, deduction limits, boundary tests. |
| [#423](https://github.com/yuorme/tax-visualizer/issues/423) | [#469](https://github.com/yuorme/tax-visualizer/pull/469) | Normal | Sol 6.1 xhigh | 0.66M | Astra high | 0.34M | 3 | 3 | DC deduction floor, NY itemization floor, golden expectations and registry. |
| [#424](https://github.com/yuorme/tax-visualizer/issues/424) | [#471](https://github.com/yuorme/tax-visualizer/pull/471) | Normal | Sol 6.1 xhigh/medium | 0.92M | Astra high | 0.70M | 6 | 6 | Arkansas table boundaries, Colorado AMT addbacks, schedule coverage and tests. |
| [#425](https://github.com/yuorme/tax-visualizer/issues/425) | [#470](https://github.com/yuorme/tax-visualizer/pull/470) | Normal | Sol 6.1 xhigh | 0.90M | Astra high | 0.36M | 3 | 3 | Credit registry, renter eligibility, CA rounding and component registration tests. |
| [#426](https://github.com/yuorme/tax-visualizer/issues/426) | [#468](https://github.com/yuorme/tax-visualizer/pull/468) | Normal | Sol 6.1 xhigh/medium | 0.49M | Astra high | 0.35M | 4 | 4 | Missouri AGI, line 17 rounding and premium boundary tests. |
| [#427](https://github.com/yuorme/tax-visualizer/issues/427) | [#456](https://github.com/yuorme/tax-visualizer/pull/456) | Normal | Sol 6.1 xhigh/medium | 0.56M | Astra high | 0.34M | 4 | 4 | DC payroll evidence, WA premiums, AK/RI wage bases and fixture ages. |
| [#428](https://github.com/yuorme/tax-visualizer/issues/428) | [#455](https://github.com/yuorme/tax-visualizer/pull/455) | Normal | Sol 6.1 xhigh/medium | 0.75M | Astra high | 0.45M | 6 | 6 | Spending bands, fuel and rent defaults, integer-cent cutoffs and regression tests. |
| [#458](https://github.com/yuorme/tax-visualizer/issues/458) | [#473](https://github.com/yuorme/tax-visualizer/pull/473) | Normal | Sol 6.1 xhigh + Astra high | 1.33M | Astra high + Opus xhigh | 1.14M | 7 | 7 | West deduction goldens, Oregon elections, NM ratios and Colorado loss rounding. |
| [#459](https://github.com/yuorme/tax-visualizer/issues/459) | [#474](https://github.com/yuorme/tax-visualizer/pull/474) | Normal | Sol 6.1 xhigh + Astra high | n/r (0.86M logged) | Astra high + Sol 6.2 max + Opus high | n/r (1.83M logged) | 11 | 10 | Alabama head-of-family, Arkansas dependent status and spouse allocation, Mississippi residence. |
| [#460](https://github.com/yuorme/tax-visualizer/issues/460) | [#475](https://github.com/yuorme/tax-visualizer/pull/475) | Normal | Sol 6.1 xhigh/medium | 0.36M | Astra high | 0.30M | 3 | 3 | Maine deduction election and regional regression tests. |
| [#461](https://github.com/yuorme/tax-visualizer/issues/461) | [#479](https://github.com/yuorme/tax-visualizer/pull/479) | Normal | Sol 6.1 xhigh/medium | 0.57M | Astra high | 0.45M | 4 | 4 | Georgia SALT, NC deductions, WV income, Delaware spouse allocation and validation. |
| [#462](https://github.com/yuorme/tax-visualizer/issues/462) | [#481](https://github.com/yuorme/tax-visualizer/pull/481) | Normal | Sol 6.1 xhigh + Astra high | n/r (1.01M logged) | Astra high + Opus high/xhigh¹ + Sol 6.2 max | n/r (1.05M logged) | 8 | 7 | Missouri spouse allocations, SALT rounding, legal elections and worksheet coverage. |
| [#463](https://github.com/yuorme/tax-visualizer/issues/463) | [#484](https://github.com/yuorme/tax-visualizer/pull/484) | Normal | Sol 6.1 xhigh + Astra high | n/r (0.59M logged) | Astra high + Sol 6.2 max + Opus high | n/r (0.48M logged) | 5 | 5 | Housing income definitions, Oregon Kids Credit, Utah ITIN eligibility, Montana rounding. |
| [#464](https://github.com/yuorme/tax-visualizer/issues/464) | [#483](https://github.com/yuorme/tax-visualizer/pull/483) | Normal | Sol 6.1 xhigh + Astra high | 0.61M | Astra high + Opus xhigh | 0.38M | 2 | 2 | Split Arkansas, corrected newborn eligibility and Oklahoma EITC. |
| [#465](https://github.com/yuorme/tax-visualizer/issues/465) | [#486](https://github.com/yuorme/tax-visualizer/pull/486) | Normal | Sol 6.1 xhigh + Astra high | n/r (0.43M logged) | Astra high + Sol 6.2 max + Opus high | n/r (0.95M logged) | 7 | 7 | Split Vermont, corrected NJ eligibility, NH ceilings and Maine EITC tests. |
| [#466](https://github.com/yuorme/tax-visualizer/issues/466) | [#487](https://github.com/yuorme/tax-visualizer/pull/487) | Normal | Sol 6.1 xhigh + Astra high | n/r (0.72M logged) | Astra high + Sol 6.2 max + Opus high | n/r (0.27M logged) | 5 | 5 | Georgia newborns, Maryland housing relief and wage tests, West Virginia exemptions. |
| [#467](https://github.com/yuorme/tax-visualizer/issues/467) | [#490](https://github.com/yuorme/tax-visualizer/pull/490) | Normal | Sol 6.1 xhigh + Astra high/medium | n/r (0.74M logged) | Astra high + Sol 6.2 max + Opus high | n/r (0.74M logged) | 5 | 4 | Split Wisconsin, guarded Minnesota AMT, fixed Missouri EITC and renter rounding. |
| [#472](https://github.com/yuorme/tax-visualizer/issues/472) | [#482](https://github.com/yuorme/tax-visualizer/pull/482) | Simple | Sol 6.1 high | 0.15M | Astra medium | 0.05M | 1 | 1 | First verdict approved. |
| [#476](https://github.com/yuorme/tax-visualizer/issues/476) | [#493](https://github.com/yuorme/tax-visualizer/pull/493) | Simple | Sol 6.1 high + Astra high | n/r (0.15M logged) | Sol 6.2 max | n/r (0.19M logged) | 2 | 2 | Added threshold regression cases for New Jersey and Virginia. |
| [#477](https://github.com/yuorme/tax-visualizer/issues/477) | [#507](https://github.com/yuorme/tax-visualizer/pull/507) | Normal | Astra high | 0.18M | Opus high + Sol 6.2 max + Astra high | 0.71M | 4 | 2 | Separated candidate IDs, corrected payment eligibility, tested joint bills and dates. |
| [#480](https://github.com/yuorme/tax-visualizer/issues/480) | [#534](https://github.com/yuorme/tax-visualizer/pull/534) | Normal | Astra high | 0.21M | Sol 6.2 max | 0.29M | 2 | 2 | Corrected per-spouse EITC, medical floors and zero-wage coverage. |
| [#485](https://github.com/yuorme/tax-visualizer/issues/485) | [#499](https://github.com/yuorme/tax-visualizer/pull/499) | Normal | Astra high | n/r (0.29M logged) | Opus high | 0.20M | 2 | 2 | Added joint-cap and low-income-table guard tests. |
| [#488](https://github.com/yuorme/tax-visualizer/issues/488) | [#526](https://github.com/yuorme/tax-visualizer/pull/526) | Normal | Astra high | n/r (0.22M logged) | Opus high | 0.18M | 2 | 2 | Added subsidy, dependent-exemption and EITC rate regression cases. |
| [#489](https://github.com/yuorme/tax-visualizer/issues/489) | [#503](https://github.com/yuorme/tax-visualizer/pull/503) | Simple → Normal¹ | Astra high | 0.49M | Opus high + Astra high + Sol 6.2 max | 0.46M | 4 | 2 | Enabled integration tests, covered PA ties, UT fractions and MA widths. |
| [#491](https://github.com/yuorme/tax-visualizer/issues/491) | [#496](https://github.com/yuorme/tax-visualizer/pull/496) | Simple | Sol 6.1 high | n/r | Sol 6.2 max | 0.14M | 1 | 1 | First verdict approved. |
| [#492](https://github.com/yuorme/tax-visualizer/issues/492) | [#497](https://github.com/yuorme/tax-visualizer/pull/497) | Simple | Astra high | 0.13M | Sol 6.2 max | n/r | 1 | 1 | First verdict approved. |
| [#494](https://github.com/yuorme/tax-visualizer/issues/494) | [#525](https://github.com/yuorme/tax-visualizer/pull/525) | Normal | Astra high | n/r (0.20M logged) | Opus high | 0.12M | 1 | 1 | First verdict approved. |
| [#495](https://github.com/yuorme/tax-visualizer/issues/495) | [#519](https://github.com/yuorme/tax-visualizer/pull/519) | Normal | Astra high | n/r (0.14M logged) | Sol 6.2 max + Opus high | 0.27M | 2 | 2 | Documented draft-form exemption, added goldens and corrected label. |
| [#498](https://github.com/yuorme/tax-visualizer/issues/498) | [#504](https://github.com/yuorme/tax-visualizer/pull/504) | Normal | Astra high | 0.28M | Opus high + Astra high + Sol 6.2 max | 0.49M | 4 | 2 | Tested gift rounding, preliminary subtractions, AGI and filing-status caps. |
| [#500](https://github.com/yuorme/tax-visualizer/issues/500) | [#517](https://github.com/yuorme/tax-visualizer/pull/517) | Normal | Astra high | 0.20M | Sol 6.2 max | 0.28M | 2 | 2 | Added ITIN uncertainty, dependent-claim and low-income-table regression cases. |
| [#501](https://github.com/yuorme/tax-visualizer/issues/501) | [#508](https://github.com/yuorme/tax-visualizer/pull/508) | Normal / Complex¹ | Astra high/medium | 0.40M | Opus high + Sol 6.2 max | 0.22M | 2 | 2 | Added mandatory Roth catch-up coverage and corrected the exception type. |
| [#502](https://github.com/yuorme/tax-visualizer/issues/502) | [#505](https://github.com/yuorme/tax-visualizer/pull/505) | Simple | Astra high | 0.07M | Opus medium + Sol 6.2 max + Astra high | 0.23M | 3 | 1 | All three reviewers approved the original head. |
| [#506](https://github.com/yuorme/tax-visualizer/issues/506) | [#514](https://github.com/yuorme/tax-visualizer/pull/514) | Normal | Astra high | 0.15M | Sol 6.2 max | 0.37M | 2 | 2 | Restored original fixtures, corrected election ties and added preliminary-pass coverage. |
| [#511](https://github.com/yuorme/tax-visualizer/issues/511) | [#515](https://github.com/yuorme/tax-visualizer/pull/515) | n/r | Astra high | 0.22M | Sol 6.2 max | 0.38M | 3 | 3 | Restored cross-country tests, selector coverage and computed-import discovery. |
| [#512](https://github.com/yuorme/tax-visualizer/issues/512) | [#513](https://github.com/yuorme/tax-visualizer/pull/513) | n/r | Astra high | 0.12M | Sol 6.2 max | 0.25M | 2 | 2 | Added Mississippi and Alabama control cases. |
| [#516](https://github.com/yuorme/tax-visualizer/issues/516) | [#518](https://github.com/yuorme/tax-visualizer/pull/518) | Normal | Astra high | n/r (0.10M logged) | Sol 6.2 max | 0.26M | 2 | 2 | Added three-child Oregon Kids Credit golden. |
| [#520](https://github.com/yuorme/tax-visualizer/issues/520) | [#524](https://github.com/yuorme/tax-visualizer/pull/524) | Complex | Astra high | 0.32M | Opus high | 0.23M | 2 | 2 | Preserved Mississippi split candidates, checked Nebraska legality, reduced election runtime. |
| [#521](https://github.com/yuorme/tax-visualizer/issues/521) | [#529](https://github.com/yuorme/tax-visualizer/pull/529) | Normal | Astra high | 0.32M | Sol 6.2 max | 0.49M | 4 | 4 | Included payroll taxes, corrected NY child-credit eligibility and tested partial-year gaps. |
| [#522](https://github.com/yuorme/tax-visualizer/issues/522) | [#531](https://github.com/yuorme/tax-visualizer/pull/531) | Normal | Astra high | 0.17M | Sol 6.2 max | 0.22M | 2 | 2 | Asserted Alaska coverage gaps and corrected the source citation. |
| [#527](https://github.com/yuorme/tax-visualizer/issues/527) | [#532](https://github.com/yuorme/tax-visualizer/pull/532) | Normal | Astra high | 0.17M | Sol 6.2 max | 0.25M | 2 | 2 | Fixed real-rate half-dollar rounding and added Oregon and Colorado goldens. |
| [#528](https://github.com/yuorme/tax-visualizer/issues/528) | [#530](https://github.com/yuorme/tax-visualizer/pull/530) | n/r | Astra high | n/r (0.13M logged) | Sol 6.2 max | 0.26M | 2 | 2 | Added Mississippi cutoff, DC cache and payroll-gap tests. |

¹ #489 was scoped Simple and its expanded PR reports Normal. #501 was scoped and coded Normal, then reviewed
as Complex. #511, #512 and #528 have no explicit issue class in the inspected records. On #481 Opus xhigh stopped
before a verdict. On #483 the log labels approval round 3 after a stopped coder round, but the PR has two verdicts.
#486 and #487 have seven and five posted verdicts respectively, despite final log labels of eight and six.
#474 has ten reviewed heads and eleven pre-merge verdicts. The later Astra comparison used its ninth head.

## Totals

| Model | Coder tokens recorded | Review tokens recorded |
| --- | --- | --- |
| Codex gpt-6.1-sol | 11,566k + n/r | — |
| Codex gpt-6.2-astra | 5,497k + n/r | 7,769k |
| Codex gpt-6.2-sol | — | 6,325k + n/r |
| Claude Opus 5.5 | — | 2,972k + n/r |
| **Recorded total** | **17,063k (17.06M)** + n/r | **17,066k (17.07M)** + n/r |

Full coder totals are missing on 14 PRs and full review totals on 8.
The pre-merge review subtotal is 16,738k, including 7,441k Astra tokens. Counting all posted
decisions gives **142 verdicts, median 3, maximum 11** (#474). Counting one pass per reviewed revision gives
**131 passes, median 2, maximum 10** (#474).

### Jurisdictions and review rounds

Counts use the merged PR’s state/DC scope, including verified-zero states. For shared integration and fixture PRs,
the list gives the states directly exercised by the named cases. The regional credit rows show the scope after
splitting. Federal-only, shared arithmetic and CI work have no comparable state count. Each entry below gives
the PR, its jurisdictions and its posted verdict count.

| Jurisdictions per PR | PRs | Median verdicts | PR · jurisdictions · verdicts |
| --- | --- | --- | --- |
| 1 | 12 | 2 | #507 · NJ · 4<br>#534 · VA · 2<br>#499 · AR · 2<br>#526 · VT · 2<br>#496 · OK · 1<br>#525 · WI · 1<br>#519 · MN · 2<br>#504 · OR · 4<br>#517 · AR · 2<br>#505 · MO · 3<br>#514 · OR · 2<br>#518 · OR · 2 |
| 2 | 5 | 2 | #493 · NJ VA · 2<br>#503 · MA PA · 4<br>#513 · AL MS · 2<br>#532 · CO OR · 2<br>#530 · DC MS · 2 |
| 3 | 5 | 4 | #468 · AL MO OR · 4<br>#455 · CA NY TX · 6<br>#482 · CO CT NY · 1<br>#529 · CA NY TX · 4<br>#531 · AK NY TX · 2 |
| 4 | 2 | 3 | #469 · CA DC NY TX · 3<br>#470 · CA DC NY TX · 3 |
| 5 | 1 | 1 | #497 · AZ CO ID MT OR · 1 |
| 6 | 1 | 2 | #483 · AL KY LA MS OK TN · 2 |
| 7 | 2 | 9 | #474 · AL AR KY LA MS OK TN · 11<br>#486 · CT ME MA NH NJ PA RI · 7 |
| 8 | 3 | 4 | #475 · CT ME MA NH NJ PA RI VT · 3<br>#479 · DE FL GA MD NC SC VA WV · 4<br>#487 · DE FL GA MD NC SC VA WV · 5 |
| 10 | 1 | 2 | #524 · AL DC IA MA MS NE NJ NY OK TX · 2 |
| 11 | 1 | 5 | #490 · IL IN IA KS MI MN MO NE ND OH SD · 5 |
| 12 | 3 | 7 | #473 · AK AZ CO HI ID MT NV NM OR UT WA WY · 7<br>#481 · IL IN IA KS MI MN MO NE ND OH SD WI · 8<br>#484 · AK AZ CO HI ID MT NV NM OR UT WA WY · 5 |
| 51 | 2 | 5 | #471 · All 51 · 6<br>#456 · All 51 · 4 |
| n/a | 3 | 3 | #457 · Federal · 5<br>#508 · Shared · 2<br>#515 · CI · 3 |

#455 also used synthetic AK and NH probes. #456 audited 36 payroll program IDs across 51 jurisdictions.
#483 split off AR, #486 split off VT and retained PA credits while #503 handled schedule rounding.
#490 split off WI and kept MN credits while #519 supplied MN AMT. #503 also tested UT fractional tax as a control.
#508 added federal cases and state cases for ME, NJ and VA. #532 names MT as having no local income tax.
#530’s issue names DC and the merged PR also covers MS election pricing.

## Required CI on the final head

Every row is a successful `pull_request` workflow containing a successful required `check` job.
The run SHA equals the PR’s final head SHA in all 41 cases. Wall time runs from workflow start to completion
(GitHub Actions `startedAt` to `updatedAt`). Job medians use successful, executed jobs only. All 41 PRs changed code,
tests or CI. Groups follow merge timestamps, so #517 belongs before #515. The partitioning PR itself ran shared CI.

| Merge window | PRs | Median workflow | Slowest | Longest median job |
| --- | --- | --- | --- | --- |
| All M11 | 41 | 4m33s | #507 · 6m01s | `e2e-desktop` · 4m13s (31 runs) |
| Before #515 | 30 | 5m11s | #507 · 6m01s | `e2e-desktop` · 4m31.5s (30 runs) |
| #515 transition | 1 | 4m44s | #515 · 4m44s | `node-tests-3` · 4m12s (1 run) |
| After #515 | 10 | 2m17s | #530 · 2m47s | `node-tests-2` · 1m47.5s (10 runs) |

M10’s four non-docs PRs had a median of **5m18s**. M11’s overall median of **4m33s** is 45s faster.
The before/after medians differ by 2m54s. Including #515 with the later group gives 2m18s across 11 PRs.
The ten post-merge runs all skipped the browser jobs. [Milestone 10 CI](milestone-10.md#ci)

| PR | Final head | Merge relative to #515 | Successful workflow wall time |
| --- | --- | --- | --- |
| #456 | `b42b5b1b` | before | [5m35s](https://github.com/yuorme/tax-visualizer/actions/runs/46976573033) |
| #457 | `de4a7e86` | before | [4m42s](https://github.com/yuorme/tax-visualizer/actions/runs/46977994040) |
| #455 | `9ad630ad` | before | [4m31s](https://github.com/yuorme/tax-visualizer/actions/runs/46984849134) |
| #469 | `a5eed54e` | before | [4m21s](https://github.com/yuorme/tax-visualizer/actions/runs/46995392057) |
| #468 | `ebf1443f` | before | [4m23s](https://github.com/yuorme/tax-visualizer/actions/runs/46996582011) |
| #470 | `f7c012bc` | before | [4m30s](https://github.com/yuorme/tax-visualizer/actions/runs/47000461066) |
| #475 | `dc4f72c9` | before | [5m47s](https://github.com/yuorme/tax-visualizer/actions/runs/47012794976) |
| #471 | `d7daf3fd` | before | [5m34s](https://github.com/yuorme/tax-visualizer/actions/runs/47014164648) |
| #482 | `195477e3` | before | [5m23s](https://github.com/yuorme/tax-visualizer/actions/runs/47017977157) |
| #479 | `1a7fe095` | before | [4m02s](https://github.com/yuorme/tax-visualizer/actions/runs/47021212786) |
| #483 | `8eaadfc6` | before | [5m44s](https://github.com/yuorme/tax-visualizer/actions/runs/47032388316) |
| #473 | `73041130` | before | [5m51s](https://github.com/yuorme/tax-visualizer/actions/runs/47034963791) |
| #496 | `be081490` | before | [4m33s](https://github.com/yuorme/tax-visualizer/actions/runs/47041732309) |
| #497 | `75443369` | before | [5m26s](https://github.com/yuorme/tax-visualizer/actions/runs/47047123993) |
| #493 | `dd099f5a` | before | [5m05s](https://github.com/yuorme/tax-visualizer/actions/runs/47050798081) |
| #484 | `438ffd59` | before | [5m28s](https://github.com/yuorme/tax-visualizer/actions/runs/47065302373) |
| #499 | `7ea44b28` | before | [5m05s](https://github.com/yuorme/tax-visualizer/actions/runs/47067366706) |
| #481 | `2aaa4ce3` | before | [5m33s](https://github.com/yuorme/tax-visualizer/actions/runs/47068944102) |
| #474 | `07e7295c` | before | [4m57s](https://github.com/yuorme/tax-visualizer/actions/runs/47069924420) |
| #487 | `f750723c` | before | [5m52s](https://github.com/yuorme/tax-visualizer/actions/runs/47070763363) |
| #490 | `9cc85d0d` | before | [4m20s](https://github.com/yuorme/tax-visualizer/actions/runs/47071770768) |
| #486 | `cb30ac90` | before | [5m53s](https://github.com/yuorme/tax-visualizer/actions/runs/47109774613) |
| #505 | `cdeeedf9` | before | [5m51s](https://github.com/yuorme/tax-visualizer/actions/runs/47116004127) |
| #504 | `a59a0ee5` | before | [5m17s](https://github.com/yuorme/tax-visualizer/actions/runs/47123971176) |
| #507 | `f7bc5398` | before | [6m01s](https://github.com/yuorme/tax-visualizer/actions/runs/47125749338) |
| #508 | `cc0ff7bb` | before | [4m10s](https://github.com/yuorme/tax-visualizer/actions/runs/47129027566) |
| #503 | `df7ada98` | before | [4m13s](https://github.com/yuorme/tax-visualizer/actions/runs/47130003299) |
| #513 | `deca1bdc` | before | [5m53s](https://github.com/yuorme/tax-visualizer/actions/runs/47138234445) |
| #514 | `959f3631` | before | [4m26s](https://github.com/yuorme/tax-visualizer/actions/runs/47140121214) |
| #517 | `46b2941e` | before | [4m32s](https://github.com/yuorme/tax-visualizer/actions/runs/47157702810) |
| #515 | `43a914e0` | transition | [4m44s](https://github.com/yuorme/tax-visualizer/actions/runs/47164513624) |
| #519 | `eec784be` | after | [2m02s](https://github.com/yuorme/tax-visualizer/actions/runs/47169141756) |
| #518 | `12eaa19c` | after | [2m30s](https://github.com/yuorme/tax-visualizer/actions/runs/47170196867) |
| #525 | `7dc8604f` | after | [2m05s](https://github.com/yuorme/tax-visualizer/actions/runs/47175520006) |
| #526 | `474f1129` | after | [2m16s](https://github.com/yuorme/tax-visualizer/actions/runs/47178889874) |
| #524 | `fffd0c70` | after | [2m41s](https://github.com/yuorme/tax-visualizer/actions/runs/47181412354) |
| #530 | `0d7d061d` | after | [2m47s](https://github.com/yuorme/tax-visualizer/actions/runs/47188270769) |
| #529 | `a0513c1e` | after | [2m18s](https://github.com/yuorme/tax-visualizer/actions/runs/47195744310) |
| #531 | `6b0af286` | after | [2m38s](https://github.com/yuorme/tax-visualizer/actions/runs/47200114922) |
| #532 | `2a9f6f13` | after | [2m03s](https://github.com/yuorme/tax-visualizer/actions/runs/47201728539) |
| #534 | `610a31e3` | after | [1m48s](https://github.com/yuorme/tax-visualizer/actions/runs/47209399212) |

## Same-head reviewer comparisons

Seven PRs received reviews from different models on the same revision. The table gives the verdict on that
revision, even if a later revision earned approval. Token figures are in thousands. Each verdict link opens the
reviewer's comment, except for the retrospective Astra pass on #474, which the orchestrator recorded in the log.

| PR and head | Reviewer | Tokens | Verdict on this head | Findings specific to this reviewer |
| --- | --- | ---: | --- | --- |
| #474 `187174c` | Opus high | ~136k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7371534353) | AR’s 7–11-month “other” dependent already qualifies. Two newborn branches and an unclaimed-dependent test survived mutation. Flagged MS adoption placement. |
| #474 `187174c` | Sol 6.2 max | 283k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/474#issuecomment-7371552492) | AR’s 12-month housemate needs kinship facts. A custodial parent lost a legal election after releasing a claim. AR3 lacked a zero-denominator control. |
| #474 `187174c` | Astra high, after merge | 328k | Request changes, report only | AR low-income status ($309 versus $0) and household count ($67), MS stepparent release and AL minor-child gaps reproduced on main. [AR reproduction](https://github.com/yuorme/tax-visualizer/issues/500) · [MS/AL reproduction](https://github.com/yuorme/tax-visualizer/issues/512) |
| #481 `dad1110` | Opus high | ~109k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/481#issuecomment-7371541731) | Three test gaps covered MO spouse Social Security, OH medical rounding and the KS/MN medical floor. |
| #481 `dad1110` | Sol 6.2 max | 386k | [Approve](https://github.com/yuorme/tax-visualizer/pull/481#issuecomment-7371613454) | Identified MO-A line 1’s specific $50,000 versus $50,001 transfer. Opus also noted the underlying federal Schedule A cents. |
| #490 `b3aef1d3` | Opus high | ~123k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/490#issuecomment-7371540272) | IL childless EITC age 65+ lacked coverage. |
| #490 `b3aef1d3` | Sol 6.2 max | 377k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/490#issuecomment-7371619629) | MN’s printed joint bracket base changed the marriage credit by $1. Positive rent rounding to zero could still earn $1. |
| #503 `489774a7` | Opus high | 79k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/503#issuecomment-7379838242) | The MA Form 1 table lacked a cached source extract. |
| #503 `489774a7` | Astra high | 116k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/503#issuecomment-7380680952) | UT must preserve fractional schedule tax ($4.45). Identified an upstream MA wage tie. |
| #503 `489774a7` | Sol 6.2 max | 212k | [Approve with findings](https://github.com/yuorme/tax-visualizer/pull/503#issuecomment-7380702363) | PA joint versus separate return rounding needed coverage. Identified an upstream PA wage tie. |
| #504 `a0e03ca` | Opus high | 107k | [Approve with findings](https://github.com/yuorme/tax-visualizer/pull/504#issuecomment-7379238928) | Code 363 gift rounding direction, overlooked standard-deduction election worth about $80 (#506), and verification-note wording. |
| #504 `a0e03ca` | Astra high | 111k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/504#issuecomment-7379716827) | The 60% gift ceiling needs post-deferral AGI. Also flagged rounded Oregon AGI and a stale cash-floor example. |
| #504 `a0e03ca` | Sol 6.2 max | 207k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/504#issuecomment-7379784571) | Head-of-household cap, federal sales-tax itemizer, separate lines 10 and 13, and upstream payroll rounding. |
| #505 `76733d3` | Opus medium | 33k | [Approve](https://github.com/yuorme/tax-visualizer/pull/505#issuecomment-7379252055) | None. Both MO worksheet mutations failed. |
| #505 `76733d3` | Sol 6.2 max | 141k | [Approve](https://github.com/yuorme/tax-visualizer/pull/505#issuecomment-7379710072) | None. Both mutations failed. |
| #505 `76733d3` | Astra high | 59k | [Approve](https://github.com/yuorme/tax-visualizer/pull/505#issuecomment-7379842707) | None. Both mutations failed. |
| #507 `d6d3376` | Opus high | 107k | [Approve with findings](https://github.com/yuorme/tax-visualizer/pull/507#issuecomment-7380266297) | NJ line 29 rounding test and inconsistent base/credit filing-threshold rounding. |
| #507 `d6d3376` | Sol 6.2 max | 398k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/507#issuecomment-7380673900) | Crossed candidate IDs allowed both property benefits. Added joint-bill assertion and medical half-tie finding. |
| #507 `d6d3376` | Astra high | 126k | [Request changes](https://github.com/yuorme/tax-visualizer/pull/507#issuecomment-7380678254) | Missing program-start-date test and a rent case just below the half-dollar boundary. |

Shared findings matter to the comparison. On #474 Sol and Astra both disputed the six-month MS residence
conclusion. On #490 both reviewers found the Missouri zero-EITC gap and Minnesota renter rounding test.
Sol called the Missouri gap blocking. On #503 all three found the integration test missing from CI.
Sol and Astra also found the PA $65,000 tie and MA zero-width guard. On #504 both Codex reviewers found
the preliminary-pass omission. All three #507 reviewers identified the positive-payment eligibility problem.
Sol and Astra called it blocking, and Opus listed it as minor.

There was also a same-model effort comparison on #481 at `5446885`. Opus high used 174k, approved and asked for
MO boundary and KS/MN/OH AGI-floor tests. Opus xhigh stopped for quota, with tokens n/r and no final verdict.
It identified three additional test gaps covering MO wage bases, the IN joint cap and the WI premium limit.
[High-effort verdict](https://github.com/yuorme/tax-visualizer/pull/481#issuecomment-7367007399)

## Findings dropped under the whole-dollar rule

#509 was filed December 3 at **13:51:47 UTC** (05:51:47 PST). **Six findings in subsequent reviews have an
explicit cent-input disposition** in the log. The first five below are marked dropped. The sixth is marked
“cent-only, no issue.” This counts reviewer findings, so the paired CO/MT example is one finding.
[Decision #509](https://github.com/yuorme/tax-visualizer/issues/509)

| PR | Reviewer | Count | Disposition |
| --- | --- | ---: | --- |
| #507 | Sol 6.2 max | 1 | Dropped the $1,032.82 medical-input tie. |
| #507 | Astra high | 1 | Dropped the $47.22 rent-input test. |
| #503 | Sol 6.2 max | 1 | Dropped the $6,530.50 PA wage-input case. |
| #508 | Opus high | 2 | Dropped PA Section 125 subtraction and CO/MT federal-taxable-start cent-input tests. |
| #508 | Opus high | 1 | Closed the regional binary wage-sums minor without a follow-up. |

Two further findings from the retrospective #474 Astra comparison are labelled “cent-input” in the log.
Including these gives **eight post-decision findings** under the rule. The log gives no separate disposition
or examples for those two. A ninth finding, the Opus #507 $10,000.49 line-29 test, was posted **before** #509
at 13:43 UTC and explicitly dropped when the rule was adopted.

Two other precision decisions have different causes. On #513 the orchestrator dropped an AL finding whose
tax effect was about five cents. On #532 the orchestrator overruled a blocker requiring 16-significant-digit
rate overrides and filed #533. Both concern computed values. The $50 NJ credit remained actionable on
#507 because $2 whole-dollar rent also reproduced the error. [#513 review](https://github.com/yuorme/tax-visualizer/pull/513) · [#532 decision](https://github.com/yuorme/tax-visualizer/pull/532#issuecomment-7392355787) · [#507 verification](https://github.com/yuorme/tax-visualizer/pull/507#issuecomment-7381296918)

## Defects and their originating PRs

The issue where a defect surfaced and the PR that introduced the affected calculation can differ.
The first group includes defects in already-merged M11 code. The second records findings carried past their
own source PR’s merge. Issue creation and PR merge timestamps distinguish the two.

| Issue | Originating M11 PR | Finding and disposition |
| --- | --- | --- |
| [#489](https://github.com/yuorme/tax-visualizer/issues/489) | #471 | PA liability reached Schedule SP before whole-dollar rounding. MA’s table and line rounding were added to the issue. Found during #486 review and fixed by #503. |
| [#495](https://github.com/yuorme/tax-visualizer/issues/495) | #471 | The MN joint schedule used a reconstructed bracket base. #490 review found a $544 versus $545 marriage credit. #519 carried printed bases alongside the new AMT work. |
| [#498](https://github.com/yuorme/tax-visualizer/issues/498) | #473 | Oregon gifts went to the deduction instead of code 363 subtractions, understating the Kids Credit ($525 versus $735). Found on #484 and fixed by #504. |
| [#500](https://github.com/yuorme/tax-visualizer/issues/500) | #471, with #474 status and #499 credit interaction | AR selected a low-income table from listed dependents. #499 review found the gap. Two later #474 reproductions ($309 versus $0 and $0 versus $67) joined #500. Fixed by #517. |
| [#501](https://github.com/yuorme/tax-visualizer/issues/501) | #457, #469, #470 | Binary wage subtraction/aggregation in federal wages and shared state bases/credits crossed the ME/NJ $19,540 EITC boundary. Found on #486 and fixed by #508. |
| [#506](https://github.com/yuorme/tax-visualizer/issues/506) | #473 | Oregon’s election guard compared deductions before accounting for code 363. #504 review found the pre-existing guard. #514 corrected the comparison. |
| [#512](https://github.com/yuorme/tax-visualizer/issues/512) | #474 | MS stepparent release and AL resident-minor rules produced unnecessary gaps on main. The retrospective Astra review found both. #513 fixed them. |
| [#516](https://github.com/yuorme/tax-visualizer/issues/516) | #484 | Oregon Kids Credit rounded the phaseout product too early, understating the award by $1. Found during #514 review and fixed by #518. |
| [#521](https://github.com/yuorme/tax-visualizer/issues/521) | #468, #470, #524 | Pilot integration exposed the verified-zero subtraction rejection, NY child-credit residence and missing Schedule A payroll payments. The fixture issue predated #524. #529 fixed all three. |
| [#527](https://github.com/yuorme/tax-visualizer/issues/527) | #473, integrated by #524 | Oregon could not deduct local income tax separately. #524 review exposed the combined-payment assumption in the merged West base. #532 separated the payment for OR and CO. |

| Issue | Originating M11 PR | Timing and disposition |
| --- | --- | --- |
| [#472](https://github.com/yuorme/tax-visualizer/issues/472) | #469 | Missing federal AMT lines surfaced while #469 and #471 were open. #482 forwarded them to CO/CT and corrected NY line reporting. |
| [#476](https://github.com/yuorme/tax-visualizer/issues/476) | #471 | NJ/VA filing-threshold flags did not zero schedule tax. Filed before #471 merged and fixed afterward by #493. |
| [#528](https://github.com/yuorme/tax-visualizer/issues/528) | #524 | DC election pricing took up to 7.9s and lacked a §68 guard test. Filed 19:06:53 UTC, before the 19:09:49 merge. #530 fixed both. |
| [#533](https://github.com/yuorme/tax-visualizer/issues/533) | #532, on #524 household aggregation | Precision was lost on 16-digit split rates. Filed 21:08:46 UTC, before the 21:09:01 merge. Deferred to M12 and still open. |

#477, #478 and #480 documented missing filing or housing elections during reviews of #475 or #479.
#491, #492 and #502 added coverage for correct values. The regional splits #485, #488 and #494 carried
implementation into separate PRs.

## Time lost to usage limits

Times are Pacific Standard Time (UTC−8). Only one interval is recorded as fully idle. The log gives
dispatch decisions and completions, so the other windows establish delays but cannot establish total idle minutes.
the dispatch log (orchestrator scratchpad, not committed)

| Date and interval (PST) | Elapsed | What ran or waited |
| --- | ---: | --- |
| Dec 2, 20:20–23:21 | 3h01m | New Opus xhigh reviews were held for the 23:20 reset. Codex work and merges continued, including the 22:05 batch. At 22:55 the user paused new tasks while running sessions continued. Dispatch resumed at 23:21. |
| Dec 3, ~04:00–04:50 | ~50m | Claude’s five-hour limit stopped the orchestrator with no resume wake. The draft estimates 30–50 idle minutes. The user’s message restarted work and the hourly check-in was added at 04:50. |
| Dec 3, 07:34–08:25 | 51m | New dispatches were held. #517 review and #515 fixes completed, and #514 merged. The user released the hold at 08:25 and three Codex tasks were dispatched. |
| Dec 3, 08:25–09:41 | 1h16m | Codex worked with Claude limited to orchestration. After the #518 first verdict its fix waited for the 09:41 reset. The log also records #495’s coder dispatch during this window. |

During the 07:34 hold, the last posted coder completion was #515 at 07:41:34 PST. That leaves about 43 minutes
to the 08:25 restart with no further coder or reviewer completion recorded. The log has no session stop time
for that interval. [#515 fix report](https://github.com/yuorme/tax-visualizer/pull/515)
