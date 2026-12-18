# Milestone 12 retro, part 2 · December 17–18, 2026

**Thirty-seven counted merges took 52 review rounds, 22,092,423 measured tokens and $594.32 at list prices
($255.97 plan-effective).** Twenty-two PRs cleared round one. The other 15 needed fixes, and seven of those
closed with an orchestrator delta check after round two. The median required check took **16m04s**, 6s (0.6%)
above [part 1](milestone-12-part-1.md).

**This retro is late.** Part 1 covered merges through December 17 at 02:09 UTC. Counting from there, the 10th
counted merge was [PR #959](https://github.com/yuorme/tax-visualizer/pull/959) at 06:12 and the 16th was #970
at 16:42, both while part 1 (#948) still awaited the user's merge at 17:56. Twenty-one more counted PRs merged
after #970 before this retro started on December 18 at 17:31, exceeding the former cap of 15 by 22. The cadence
check at the time asked for a count at each merge. Dispatch continued after part 1 merged without a new retro starting.

Scope: all 37 non-Markdown PRs merged after 02:09 through #1009 at 12:57:39 on December 18. #948 was
Markdown-only. Wave 2 (#1011) counts toward the next retro. The Markdown-only job-naming rule (#1012) does not.

## Dispatch and approval

A = Codex `gpt-6.3-astra`, S = Codex `gpt-6.2-sol`, N = Gemini `gemini-4-neon`. M, H and X mean medium, high and
xhigh effort. Class S is Simple, N Normal, E Normal engine and C Complex. Each row lists the coder, first-round
reviewers together, then the round-two reviewer after an arrow. † marks an orchestrator delta check (Claude Opus
5.5 high, replay by a Claude Haiku subagent) after round two. Fixers were A/H except A/M on #977 and the final
#1004 fix, and the S/X authors on #959 and #988. Token columns sum every job per role, including final fixes.

State acceptance evidence for #736:

| Issue / PR | Class | Coder | Reviews | Rounds | Code | Review | Fix | List $ | Plan $ | Check |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #896 / #943 | S | S/H | A/H | 1 | 191,320 | 130,444 | 0 | 6.51 | 4.18 | [19:45][943] |
| #895 / #942 | S | S/H | A/H → N/M | 2 | 228,059 | 261,311 | 107,205 | 11.86 | 6.94 | [15:05][942] |
| #894 / #940 | S | S/H | A/H | 1 | 194,919 | 157,572 | 0 | 7.10 | 3.91 | [18:44][940] |
| #906 / #947 | C | A/X | S/X + A/H | 1 | 335,531 | 353,578 | 0 | 18.12 | 7.15 | [26:23][947] |
| #907 / #949 | C | A/X | S/X + A/H | 1 | 445,221 | 343,685 | 0 | 20.92 | 8.05 | [19:43][949] |
| #898 / #950 | N | S/X | S/H + A/M | 1 | 588,701 | 191,224 | 0 | 9.16 | 8.45 | [20:19][950] |
| #899 / #953 | N | S/X | S/H + A/M | 1 | 323,155 | 223,036 | 0 | 8.46 | 7.67 | [14:42][953] |
| #908 / #960 | C | A/X | S/X + A/H → S/H | 2 | 410,714 | 480,736 | 137,020 | 27.58 | 10.65 | [15:51][960] |
| #900 / #964 | N | S/X | S/H + A/M | 1 | 359,491 | 248,149 | 0 | 8.06 | 7.22 | [16:04][964] |
| #910 / #966 | C | A/X | S/X + A/H | 1 | 407,100 | 303,035 | 0 | 18.27 | 6.67 | [22:35][966] |
| #909 / #963 | C | A/X | S/X + A/H → S/H | 2 | 421,543 | 357,181 | 100,585 | 21.04 | 7.79 | [14:29][963] |
| #901 / #968 | N | A/H | S/H | 1 | 243,641 | 148,515 | 0 | 12.22 | 4.61 | [14:40][968] |
| #902 / #969 | N | A/H | S/H | 1 | 309,082 | 147,281 | 0 | 12.53 | 4.67 | [14:52][969] |
| #911 / #970 | C | A/X | S/X + A/H → S/H | 2 | 358,361 | 413,726 | 107,666 | 21.34 | 8.22 | [14:22][970] |
| #903 / #975 | N | A/H | S/H | 1 | 205,177 | 146,594 | 0 | 11.07 | 4.28 | [16:29][975] |
| #904 / #976 | N | A/H | S/H | 1 | 245,580 | 132,983 | 0 | 13.79 | 5.06 | [14:56][976] |
| #912 / #977 | C | A/X | S/X + A/H → S/H | 2 | 325,255 | 388,930 | 53,547 | 20.50 | 7.83 | [20:22][977] |
| #905 / #981 | N | A/H | S/H | 1 | 238,857 | 136,953 | 0 | 12.75 | 4.70 | [24:42][981] |
| #915 / #997 | N | A/H | S/H | 1 | 279,271 | 165,634 | 0 | 11.64 | 4.52 | [16:06][997] |
| #904 / #1001 | N | A/H | S/H | 1 | 171,033 | 170,141 | 0 | 8.33 | 3.55 | [14:44][1001] |
| #910 / #1000 | C | A/X | S/X + A/H | 1 | 229,258 | 364,867 | 0 | 18.81 | 7.34 | [19:35][1000] |
| #908 / #1005 | C | A/X | S/X + A/H | 1 | 261,850 | 388,850 | 0 | 19.66 | 7.60 | [16:47][1005] |
| #899 / #1004 | N | A/H | S/H → S/H† | 2 | 177,594 | 282,204 | 87,225 | 15.85 | 6.86 | [14:44][1004] |
| #902 / #1003 | N | A/H | S/H → S/H | 2 | 164,904 | 279,951 | 59,803 | 13.97 | 5.93 | [16:33][1003] |
| #907 / #1009 | C | A/X | S/X + A/H | 1 | 280,204 | 253,430 | 0 | 19.36 | 6.97 | [15:17][1009] |
| Subtotal (25) | | | | 32 | 7,395,821 | 6,470,010 | 653,051 | 368.90 | 160.82 | |

Engine fixes, tooling and the wave-1 integration:

| Issue / PR | Class | Coder | Reviews | Rounds | Code | Review | Fix | List $ | Plan $ | Check |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #944 / #955 | E | A/H | S/X | 1 | 318,501 | 182,099 | 0 | 18.25 | 6.78 | [13:42][955] |
| #956 / #959 | N | S/X | A/M + S/H → A/M | 2 | 271,544 | 254,299 | 98,560 | 11.39 | 9.58 | [16:07][959] |
| #954 / #980 | E | A/H | S/H → S/H† | 2 | 126,700 | 274,875 | 221,929 | 17.86 | 6.99 | [14:11][980] |
| #961 / #986 | C | A/X | S/X + A/H → S/H† | 2 | 318,663 | 460,020 | 307,692 | 36.33 | 13.40 | [16:54][986] |
| #972 / #987 | E | A/H | S/H → S/H† | 2 | 250,000 | 327,851 | 257,798 | 27.10 | 10.31 | [15:22][987] |
| #945 / #990 | E | A/H | S/H | 1 | 209,256 | 120,922 | 0 | 9.72 | 3.61 | [15:30][990] |
| #974 / #985 | E | A/H | S/X + A/H → S/H† | 2 | 258,443 | 407,308 | 491,167 | 39.63 | 14.38 | [13:55][985] |
| #983 / #988 | S | S/H | A/H → A/H | 2 | 155,789 | 123,284 | 41,734 | 7.09 | 5.29 | [16:14][988] |
| #736 / #992 | C | A/X | S/X + A/H → S/H† | 2 | 290,476 | 583,077 | 193,044 | 31.34 | 12.45 | [16:11][992] |
| #994 / #995 | N | A/H | S/H | 1 | 117,931 | 137,407 | 0 | 6.16 | 2.59 | [15:31][995] |
| #993 / #1007 | S | S/H | A/M | 1 | 112,610 | 21,346 | 0 | 2.11 | 1.83 | [14:53][1007] |
| #978 / #996 | E | A/H | S/H → S/H† | 2 | 141,490 | 326,310 | 171,416 | 18.44 | 7.91 | [17:35][996] |
| Subtotal (12) | | | | 20 | 2,571,403 | 3,218,798 | 1,783,340 | 225.42 | 95.12 | |
| **Total (37)** | | | | **52** | **9,967,224** | **9,688,808** | **2,436,391** | **594.32** | **255.97** | |

Tokens are uncached input plus output from each Codex rollout, the quantity quota-router logs. Costs use
`codex_cost.py` list prices per rollout, so cached input is priced (about 1.46 billion cached tokens in the
window). Plan-effective cost divides Astra by three. The one Gemini job (#942 round two, 124,508 tokens) uses
part 1's $7.12 per million. Measured blends were **$39.84 per million logged Astra tokens and $8.85 for Sol**,
about twice part 1's estimated $19 and $4.75, so part 1's dollar totals were probably about half of list.
Where one session held both coding and a fix resume, its coder segment comes from quota-router.
Outside the PR totals: eight experimenter sessions (231,647 tokens, $3.60 list, $1.20 effective), 124 Codex
auto-review approval sessions (3,895,684 tokens, unpriced) and all Claude orchestration (unmetered).

**Quota-router logs were wrong for 9 of 37 PRs.** Every job opened and closed exactly once, but only 3 of the 17
resumed Codex segments logged their own increment. Eight were closed with no tokens, six of them in one 4-second
sweep at 20:44 on December 17 after 39 minutes to 3h14m open. Six logged the session's running total. That left
1,133,473 tokens missing on #980, #985, #986, #987 and #988 and 778,199 counted twice on #992, #996, #1003 and
#1004: 1,911,672 tokens (8.7%) misattributed, net 355,274 under. The rule asking for per-job tokens separate from
running totals already existed in [orchestrator.md](../agents/orchestrator.md). The #966 pair ran with no dispatch
label and was matched by time and worktree.

## What changed before merge

| PR | First correction | Round two and disposition |
| --- | --- | --- |
| #942 | MO edited 401(k) overcharged $35.02 in both tenures. | Held under #944 (fixed in #955). Neon approved. |
| #960 | MD occupancy rent (−$391 single) and filing-boundary controls. | Approved. MD stays unsigned. |
| #959 | Preview accepted invalid filed lines; NC and SC exclusions unchecked. | Approved. Fixes #920's defect #956. |
| #963 | PA statewide replay scored components wrongly. | Approved. PA stays unsigned. |
| #970 | Astra alone blocked a +$83 NJ evidence gap; Sol approved. | Approved. NJ waits on #974 (#985). |
| #977 | Maine proposal bundle passed while changing PFML (−$8.36). | Approved. Maine stays unsigned. |
| #980 | MD filed gross could exceed the filing floor without benefits. | Omitted gross voided MD tax. Delta check. |
| #986 | PA pension class (−$34.47), worker pay, child refund. | Filed path still −$34.47. Delta check. |
| #987 | KY deduction exceeded the overall itemized limit. | §68 hit the wrong unit on joint returns. Delta check. |
| #985 | NJ levy (+$49), Schedule 8812 (+$48.41), sales tax (−$53.96). | Blank embedded relief −$50. Delta check. |
| #988 | A failing reference test could skip PR validation. | Approved. The user merged it (`needs-human`). |
| #992 | Nebraska Form 7203 linked to the wrong gap; NJ aggregate test. | Link still wrong. Fix, orchestrator check. |
| #996 | Clearing a KS receipt priced an unknown as zero. | Receipt edit displaced the parcel. Two fixes, delta check. |
| #1003 | Joint 401(k) wage-base bound could exceed $15 for AL. | Kept AL withheld. Approved as interim evidence. |
| #1004 | WV city field charged +$77.09 or +$96.46 (#991). | Still blocked. Help-text fix and delta check. |

Twenty-two PRs merged after one round. Should-fix findings went to follow-ups such as #951, #952, #957, #962,
#965, #967, #971, #973, #979, #982, #984, #989, #998, #1002, #1006, #1008 and #1010.

**Offsetting per-line errors passed six of the eight wave-2 state PRs.** Reviewers found that ±$14 changes to
two components (net $0) or blanked required zeros still passed on #997 (CT), #1000 (VT), #1001 (DE/KY), #1003
(AL) and #1005 (MD). #1004 (WV) rejected worksheet offsets and blank zeros but accepted offsetting PolicyEngine
FICA and income-tax lines. Only #1009 (NY) rejected every probe. Each was a should-fix with $0 signed impact.
#1002 moves the check into the shared harness. It is open.

**Two post-merge defects traced to this window.** #990 merged with #991 as a should-fix: re-entering WV's
default 0.03% as a city override charged +$96.46. #1004 fixed it 14h06m later. #992 left New Mexico gap text
citing closed #693 ($0, #993). #1007 relinked it 4h43m later. #956, found by the #950 review, was a defect in
part 1's #920 (preview passed −$22 MA and +$1,100 RI mutations). #959 fixed it. #999 (Tuskegee rate) predates
this window.

**Time lost.** No Codex job ran from 06:56 to 14:33 on December 17 (7h38m) or from 23:24 to 03:13 (3h49m);
the logs record no cause. The first #985 CI run failed at 18:13 and no fixer started until 20:44. #988 waited
6h31m between approval and the user's merge. Nine documented scope or ownership stops hit four PRs: #985 (3),
#986 (3), #987 (2) and #992 (1). Five involved test fixtures, expectation files or generated rows and four
involved source files. No idle gap inside those sessions exceeded 11 minutes. On #986 the fixer
reported an unanswered ownership request for the standalone filed pension comparison in `retirement.ts`. Round two
then blocked on that path: the app returned +$334.18 against +$368.64, a $34.47 understatement.

## Required CI and branch updates

Each linked run is the only CI run on the final PR head, attempt one. Times run from the first job start through
`check` completion. **37/37 exceeded ten minutes**, and five exceeded 125% of part 1's 15m58s median: #947
(26m23s, slowest), #981 (24m42s), #966 (22m35s), #977 (20m22s) and #950 (20m19s). Fastest was #955 (13m42s).
The existing issues are #946 and #884.

Job medians in seconds were **873 for e2e-features-1** (876 in part 1), 386 and 340 for shards 2 and 3, 449,
310, 367, 339, 341, 324, 321 and 339 for node-tests 1–8, 50 for node-static, 12 for scope and 4 for check. Each
ran 37 times. Only #959 and #988 ran e2e-desktop (364) and e2e-responsive (243).

GitHub main-into-branch commits show **61 branch updates on 29 PRs**. Twenty-nine were final heads, 17 passed
before another update and 15 were cancelled by a later push. Nineteen local base merges are excluded. Five runs
failed: #955 (1), #985 (2) and #987 (2). Part 1's refresh-one-at-a-time rule merged at 17:56 on December 17.
Before it, 39 updates on 18 PRs gave 9 superseded runs (23%). After it, 22 updates on 11 PRs gave 6 (27%):
three on #1009, two on #981 and one on #1003. The rule shows no effect yet. The next retro should check whether
those six were ordinary queue refreshes before keeping or dropping it.

## Paired-review experiment

Seventeen round-one reviews were paired, and every arm is tagged in the local registry. #963 and #966 were
back-filled. Pairs: 13 Complex (Sol xhigh + Astra high) and four Normal (Sol high + Astra medium, #950, #953,
#959 and the extra #964). The Normal stratum closed on December 17. Sol high recalled 5/5 PR blockers and Astra
medium 3/5, so independent Astra medium stays and Sol high supplements Sol-authored acceptance work.

The Complex continuation pools ten adjudicated pairs (#947–#992). Sol xhigh caught 7 of 17 blockers, Astra high
11 and the pair 13. Astra alone made six blocking calls, including four material engine errors on #986 and #985.
It also approved #963 and #977 over Sol's blockers. Effective cost was $11.64 for Sol and $11.87 for Astra at
the 3× factor, so Astra is not cheaper. The ledger keeps the pair with Sol as the required sign-off. #1000, #1005
and #1009 await reconciliation.

## Proposed changes

1. **Write the retro at session end.** On December 18 the user replaced the first draft's 10/16 gate with a
   session-end trigger and a 25-merge cap. A milestone's last merge still triggers a retro. For this change,
   PRs vary in size and complexity, and one retro per session follows the work the orchestrator did. The third-window
   reminder leaves room for the retro and handoff without spending a fresh window on wind-down alone. The
   25-merge cap forces the retro to start before the count reaches the 37 merges recorded here. Against the change,
   short sessions can yield thin retros, and the timing depends on the hook firing before compaction #3. Allow a
   session with fewer than five counted merges to roll into the next retro when session end is the only trigger.
   At the next retro, record counted merges and tokens per retro and whether compaction #3 occurred.
2. **Log each resume's own tokens.** Only 3 of 17 resumes logged correctly, misattributing 1,911,672 tokens (8.7%)
   on nine PRs. For: per-PR cost and quota pacing depend on the log. Against: the rule already exists, and text
   alone failed. Better would be quota-router reading the increment from the Codex session id (worth an issue).
   The rule moves to the resume step in [dispatch.md](../agents/dispatch.md): subtract two running totals from the
   same Codex session, and omit `--tokens` when either reading is missing, as CLAUDE.md says.
3. **Answer ownership requests before the next round.** Nine scope stops on four PRs. Five involved tests,
   fixtures or generated rows. #986's request arose during the fix, went unanswered, and round two found a $34.47
   understatement on that path. Against: idle time per stop was minutes, and broader pre-approval can block
   parallel PRs on shared expectation files, which stay subject to owner agreement. The brief rule in
   orchestrator.md now names the expectation files that lock corrected values. Open requests are resolved before
   a fix round and before a re-review.

Dropped: **per-line checks in per-state briefs.** Six of eight wave-2 state PRs passed some offsetting ±$14
errors, but all were $0 should-fixes. The repetition argues for #1002's shared-harness check, and a brief rule
would duplicate it. Dispatch #1002 before more per-state evidence instead.

Recorded outside the cap, at the user's request:

- **Name background jobs** by task, reference, model and effort ([dispatch.md](../agents/dispatch.md), #1012). The
  round-one `gpt-6.2-sol` high review requested changes for jobs without a model. Fixed at 8a58f570.
- **Staffing decision of December 17.** Complex round one is Sol xhigh + Astra high. Normal work gets an Astra high
  coder and a single Sol high reviewer. Under it, 8 of 10 Normal PRs (#968–#1003) merged after one round.

[943]: https://github.com/yuorme/tax-visualizer/actions/runs/49956625574
[942]: https://github.com/yuorme/tax-visualizer/actions/runs/49960709091
[940]: https://github.com/yuorme/tax-visualizer/actions/runs/49965371255
[947]: https://github.com/yuorme/tax-visualizer/actions/runs/49968210413
[949]: https://github.com/yuorme/tax-visualizer/actions/runs/49972317976
[950]: https://github.com/yuorme/tax-visualizer/actions/runs/49975056488
[955]: https://github.com/yuorme/tax-visualizer/actions/runs/49978663064
[953]: https://github.com/yuorme/tax-visualizer/actions/runs/49981606382
[960]: https://github.com/yuorme/tax-visualizer/actions/runs/49983772578
[959]: https://github.com/yuorme/tax-visualizer/actions/runs/49987742375
[964]: https://github.com/yuorme/tax-visualizer/actions/runs/49993889804
[966]: https://github.com/yuorme/tax-visualizer/actions/runs/49996214998
[963]: https://github.com/yuorme/tax-visualizer/actions/runs/49999760179
[968]: https://github.com/yuorme/tax-visualizer/actions/runs/50085818902
[969]: https://github.com/yuorme/tax-visualizer/actions/runs/50092118586
[970]: https://github.com/yuorme/tax-visualizer/actions/runs/50101124091
[975]: https://github.com/yuorme/tax-visualizer/actions/runs/50105117793
[976]: https://github.com/yuorme/tax-visualizer/actions/runs/50108869427
[977]: https://github.com/yuorme/tax-visualizer/actions/runs/50113615699
[981]: https://github.com/yuorme/tax-visualizer/actions/runs/50119949189
[980]: https://github.com/yuorme/tax-visualizer/actions/runs/50131099703
[986]: https://github.com/yuorme/tax-visualizer/actions/runs/50149128528
[987]: https://github.com/yuorme/tax-visualizer/actions/runs/50156070055
[990]: https://github.com/yuorme/tax-visualizer/actions/runs/50162216900
[985]: https://github.com/yuorme/tax-visualizer/actions/runs/50180135931
[988]: https://github.com/yuorme/tax-visualizer/actions/runs/50213190758
[992]: https://github.com/yuorme/tax-visualizer/actions/runs/50237011962
[995]: https://github.com/yuorme/tax-visualizer/actions/runs/50249145068
[997]: https://github.com/yuorme/tax-visualizer/actions/runs/50254229394
[1001]: https://github.com/yuorme/tax-visualizer/actions/runs/50262937398
[1000]: https://github.com/yuorme/tax-visualizer/actions/runs/50269679225
[1005]: https://github.com/yuorme/tax-visualizer/actions/runs/50273267949
[1007]: https://github.com/yuorme/tax-visualizer/actions/runs/50279658178
[1004]: https://github.com/yuorme/tax-visualizer/actions/runs/50288307560
[996]: https://github.com/yuorme/tax-visualizer/actions/runs/50290882950
[1003]: https://github.com/yuorme/tax-visualizer/actions/runs/50294166792
[1009]: https://github.com/yuorme/tax-visualizer/actions/runs/50297427113
