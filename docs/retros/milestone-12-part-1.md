# Milestone 12 retro, part 1 · December 16–17, 2026

**Eleven counted merges took 17 review rounds and 9,042,425 logged tokens.** Five state batches cleared
round one. All six other PRs needed fixes, and four needed a final correction after round two. The median
required check took **15m58s**, up 66.5% from [the previous retro](milestone-13-part-1.md).

[PR #885](https://github.com/yuorme/tax-visualizer/pull/885) opened December 16 at 14:52:57 UTC and merged at
15:27:12. No other PR merged between those times. Through December 17 at 02:09 UTC, 13 subsequent PRs merged.
Only #886 and #922 were Markdown-only. The source extracts in #934 and #938 count. #940 was open.
This is the first part for **12 · US views** because eight issues belong to #736 and two to #794, all in
that open milestone. Indiana (#882) belongs to milestone 13 and was still open at the previous cutoff.

## Dispatch and approval

A = Codex `gpt-6.3-astra`, S = Codex `gpt-6.2-sol`, N = Gemini `gemini-4-neon`.
M, H and X mean medium, high and xhigh effort. E means Normal engine. Each row lists the coder, first-round
reviewers together, then the second reviewer after an arrow. Fixers were A/H except A/M on #938.
The three token columns sum all jobs per role, including fixes after the last verdict.

| Issue / PR | Class | Coder | Reviews | Rounds | Code | Review | Fix | List $ | Plan $ | Check |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #882 / #883 | E | A/H | S/X + S/H → S/H | 2 | 303,837 | 499,396 | 597,373 | 19.50 | 8.08 | [13:40][883] |
| #889 / #920 | Complex | A/X | S/X + A/M¹ → S/H | 2 | 254,139 | 354,888 | 305,589 | 13.64 | 5.38 | [14:50][920] |
| #887 / #919 | E | N/H | S/X → S/H | 2 | 674,792 | 350,494 | 254,566 | 11.31 | 8.08 | [15:00][919] |
| #897 / #927 | Normal | S/X | A/H | 1 | 324,327 | 114,158 | 0 | 3.71 | 2.26 | [14:53][927] |
| #892 / #933 | Simple | S/H | A/H | 1 | 225,917 | 128,191 | 0 | 3.51 | 1.88 | [16:16][933] |
| #891 / #932 | Simple | S/H | A/H | 1 | 201,426 | 102,853 | 0 | 2.91 | 1.61 | [17:57][932] |
| #890 / #926 | Simple | S/H | A/H | 1 | 220,727 | 111,167 | 0 | 3.16 | 1.75 | [15:00][926] |
| #893 / #937 | Simple | S/H | A/H | 1 | 454,430 | 145,554 | 0 | 4.92 | 3.08 | [16:01][937] |
| #913 / #934 | Complex | A/X | S/X → S/H | 2 | 329,381 | 279,007 | 117,393 | 9.81 | 4.15 | [18:27][934] |
| #888 / #931 | E | N/H | S/X → S/H | 2 | 1,160,591 | 323,302 | 523,488 | 19.75 | 13.11 | [18:11][931] |
| #914 / #938 | Complex | A/X | S/X → S/H | 2 | 318,231 | 296,101 | 71,107 | 8.80 | 3.87 | [15:58][938] |
| Total | | | | 17 | 4,467,798 | 2,705,111 | 1,869,516 | 101.02 | 53.27 | |

¹ A/M on #920 was a supplemental experiment arm. Its 92,570 tokens count toward review workload.

Estimates use blended list USD per million logged tokens of $19 for A, $4.75 for S and $7.12 for N.
Plan-effective cost divides A by three before rounding and leaves S and N unchanged. Totals use unrounded
costs. Shared #736 planning (A/H, 115,163 tokens, $2.19 list, $0.73 effective) sits outside the PR totals.

I matched dispatch IDs to quota-router jobs and checked roles against posted verdicts and fix mappings.
For #883 after coding and #938 round two, the dispatch files lacked IDs. Job times, roles and posted comments
identify those entries. Each job counts once, including resumed segments. Cache reads and cumulative session
displays add nothing. Orchestrator time and tokens were unmetered. The review experiment is ongoing.

## What changed before merge

| PR | First correction | Round two and disposition |
| --- | --- | --- |
| #883 | Handle missing disability earnings, pensions and Indiana relief. | Bound payroll uncertainty and require net bills on both filed paths. Final delta passed. |
| #920 | Reject copied worksheets, self-approval and missing captures. | Validate payment splits against raw captures and enforce pinned cells. Final delta passed. |
| #919 | Remove the zero-credit assumption for WI assessments and distinguish payments. | Clarify CT bills after senior relief and mark withheld WI property tax missing. Final delta passed. |
| #934 | Sum actual federal and OK receipts including prior payments before rounding once. | Approved the $80 correction. Premium treatment remains open in #913. |
| #931 | Combine DC filed-return uncertainties and handle confirmed rent shares. | Preserve care election ranges and compare pension and ELC outcomes even with zero Schedule H. Final delta passed. |
| #938 | Make eight NM passes conditional on covered quarter-ends for the $18 fee. | Approved the revised evidence. PIT-RC wages remain open in #914. |

Claude Opus 5.5 checked the four final deltas. Only #931 stated effort (high). These checks closed round two.
The five one-round approvals left evidence follow-ups for AK/NV/WY (#926 → #929), NC/SC (#927 → #930),
FL/TN/TX (#932 → #935), CA/HI/WA (#933 → #936) and CO/MT/UT (#937 → #939). Other known work included
#923 and #925 for acceptance, #924 for property bills and #928 for DC subsidy status.

**No post-merge defect was traced to any of the eleven by cutoff.** The observation window for #938 was
only about two minutes. Missouri (#944) and West Virginia (#945) surfaced during subsequent acceptance work.
Neither implicated a change in these merges.

Five documented scope stops affected three PRs. The gap from job end to resumed start was about 11s for
#883 (Lake fixture), 20s combined for #919 (tests and household ownership) and 13s combined for #931
(initial scope and shared election files). These gaps measure idle time between jobs only. Rework and time
inside each stop were unmeasured. No other interruption was documented for the remaining eight PRs.

## Required CI and branch updates

Each linked run is the latest successful CI attempt on the final PR head. Times run from the first job start
through `check` completion. **11/11 exceeded ten minutes** and all exceeded 125% of the previous 9m35.5s
median. The increase was 6m22.5s. Slowest was [#934 at 18m27s][934]. See #946 and the existing shard issue #884.

Job medians in seconds, excluding skips, were **876 for e2e-features-1**, 430 and 342 for shards 2 and 3,
383, 282, 410, 314, 283, 362, 290 and 391 for node-tests 1–8, 49 for node-static, 11 for scope and 5 for
check. Each ran 11 times. Only #920 ran e2e-desktop (304) and e2e-responsive (291).

Strict checks require a current base. GitHub main-into-branch commits show 13 successful branch updates
across #919 (1), #926 (4), #931 (1), #932 (2), #934 (2), #937 (1) and #938 (2). Each SHA triggered fresh
CI. Seven were final heads, three passed before another update and three were cancelled. These were new
runs, all attempt one. Commit history cannot distinguish CLI calls from UI clicks or count failed calls.
Local base merges are excluded. The six superseded runs do not establish how much wall time could be saved.

**Four of seven ordinary branch updates triggered superseded runs.** Three were on #926 and one on #932.
The final updates on those PRs and the sole update on #937 reached merge. The other six updates were
four on Complex PRs (#934 and #938) and two on generated-evidence PRs (#919 and #931).

## Proposed changes

1. **Check the edited total with the input.** In [open #942](https://github.com/yuorme/tax-visualizer/pull/942),
   Missouri passed 30/30 unedited rows. The 401(k) edit propagated but both tenures were $35.02 high.
   Combine propagation with independent signed-total checks or bounds before #736 sign-off.
2. **Refresh one ordinary queued PR at a time.** Four of seven ordinary updates triggered superseded CI.
   Follow the [merge procedure](../agents/merge.md#merge-queue) until merge or a stalled refresh. Compare
   superseded runs and merge time for the same ordinary queue next retro.
3. **Log every paired review as an experiment.** Added at the user's request after the cutoff.
   The #963 and #966 Sol xhigh + Astra high pairs ran after `astra-pair-01` closed and went untagged until
   back-filled. Tag each arm at dispatch in the [orchestrator rules](../agents/orchestrator.md).
4. **Label issues and pull requests apart in reports.** Added at the user's request after the cutoff. Issues and
   pull requests share one number sequence (PR #970 fixed issue #911; issue #974 followed PR #970), so a bare
   number is ambiguous in status reports. For: reports name both kinds every turn and the user cannot tell them
   apart. Against: `I#N` does not autolink on GitHub, so the rule covers reports to the user only.

The user dropped a proposed research-pairing change (one reviewer each on #934 and #938, no missed defect) and
restated pair staffing in the [then-current rules](https://github.com/yuorme/tax-visualizer/blob/5008fd5b2fd34b48b23be004bc8f1e9ac57d3d93/AGENTS.md#models-and-effort).
The pair used Sol xhigh and Astra high. A single Sol high reviewer covered Normal work.
At the user's request, reviewers now weigh evidence for and against each process change
([reviewer.md](../agents/reviewer.md)).

[883]: https://github.com/yuorme/tax-visualizer/actions/runs/49836490609
[919]: https://github.com/yuorme/tax-visualizer/actions/runs/49910787373
[920]: https://github.com/yuorme/tax-visualizer/actions/runs/49901309345
[926]: https://github.com/yuorme/tax-visualizer/actions/runs/49935250526
[927]: https://github.com/yuorme/tax-visualizer/actions/runs/49916848832
[931]: https://github.com/yuorme/tax-visualizer/actions/runs/49951425603
[932]: https://github.com/yuorme/tax-visualizer/actions/runs/49930732688
[933]: https://github.com/yuorme/tax-visualizer/actions/runs/49926357951
[934]: https://github.com/yuorme/tax-visualizer/actions/runs/49943329471
[937]: https://github.com/yuorme/tax-visualizer/actions/runs/49939784551
[938]: https://github.com/yuorme/tax-visualizer/actions/runs/49954158802
