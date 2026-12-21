# Milestone 12 retro, part 3 · December 18–21, 2026

**Through Window 4, 29 counted PRs took 49 review rounds and 16,205,074 tokens** after reconciling
quota-router with session readings. Six other merges were Markdown-only. The median required check was
**16m02s**, two seconds faster than part 2. The slowest was #1021 at 24m49s. Feature shard 1 had the
highest job median at 14m52s. Across 18 heads before #1046 and 11 using the new shards, the median fell
from 17m19s to 9m05s. Wave 3 brought publication to 42/51. The [Window 4 update](#window-4)
covers the seven merges after the draft opened.

## Original reporting window through #1054

**23 counted merges took 39 review rounds and 12,599,278 logged Codex tokens.** Seven cleared round one.
Of the other 16, four won reviewer approval in round two, one needed a PR description correction and 11
needed a final fix and replay. Wave 2 brought publication to 41 of 51 jurisdictions. Maine showed why even
30 passing comparisons can leave a state unready for households.

**The median required check fell from 17m19s to 9m05s** across the change in #1046. Two of the five
new runs still missed ten minutes. On #1054 every job finished in seven minutes or less, yet the full run took 10m01s.

Session end triggered this retro for `36ac3ed8` before the 25-merge cap. I used the
[part 2](milestone-12-part-2.md) start at December 18, 17:31 UTC and this retro's start at December 21,
05:49 UTC. GitHub's merged PR list and changed files give 28 merges through #1054, including #1011, #1014
and #1016 from the previous handoff. Five were Markdown-only. Earlier work in this session through #1009
belongs to prior retros. At this cutoff #1040 was open. Its merge counts in Window 4.

## Dispatch and approval

A and S are Codex `gpt-6.3-astra` and `gpt-6.2-sol`. M, H and X mean medium, high and xhigh effort.
Classes S, N, E and C are Simple, Normal, Normal engine and Complex coder jobs. D denotes data collectors.
Issues identify dispatch assignments, including #736 for the eight-jurisdiction integration. Plus joins
reviewers on one head and the arrow starts round two. Each fix entry covers all fixes by that model and effort.

Claude Opus 5.5 high (`claude-opus-5-5`) made the final rulings. O marks its PR body correction.
In the rounds column, H marks a Claude Haiku replay (effort unreported) and C an Astra low replay.
Neither adds a review round.
Code, review and fix columns count tokens. The check links go to final-head CI runs.

| Issue / PR | Class | Author | Review | Fixer | Rounds | Code | Review | Fix | Check |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| #736 / #1011 | C | AX | SX + AH | AM | 1 | 194,984 | 314,400 | 17,877 | [15:14][1011] |
| #906 / #1014 | C | AX | SX + AH | — | 1 | 134,409 | 233,323 | 0 | [15:52][1014] |
| #1013 / #1016 | E | AH | SH → SH | AH | 2 | 124,785 | 184,118 | 40,483 | [15:35][1016] |
| #914 / #1019 | C | AX | SX + AH → SH | AM | 2 | 257,842 | 383,468 | 53,280 | [17:25][1019] |
| #999 / #1020 | D | SH | AH → AH | SH | 2O | 431,393 | 197,469 | 94,337 | [15:31][1020] |
| #1015 / #1021 | N | AH | SH → SH | AM | 2 | 118,688 | 196,166 | 27,954 | [24:49][1021] |
| #1008 / #1018 | E | AH | SX → SH | AH | 2H | 93,135 | 233,348 | 182,309 | [19:24][1018] |
| #1006 / #1034 | E | AH | AH → AH | AH | 2 | 127,597 | 219,521 | 69,468 | [16:24][1034] |
| #916 / #1031 | C | AX | AH + AH → AH | AM | 2H | 253,576 | 386,946 | 104,212 | [18:10][1031] |
| #913 / #1028 | C | AX | AH + AH → AH | AM | 2H | 298,556 | 347,201 | 86,981 | [20:08][1028] |
| #912 / #1033 | C | AX | AH + AH → AH | AM | 2H | 263,696 | 425,032 | 113,839 | [18:56][1033] |
| #1027 / #1032 | N | AH | AH → AH | AH | 2H | 133,995 | 245,145 | 129,790 | [20:39][1032] |
| #1022 / #1030 | E | AH | AH → AH | AH | 2H | 119,491 | 230,603 | 410,652 | [19:53][1030] |
| #1024 / #1038 | D | AM | AH | — | 1 | 84,915 | 60,306 | 0 | [15:34][1038] |
| #1029 / #1036 | N | AH | AH → AH | AH | 2H | 225,690 | 207,116 | 405,644 | [16:02][1036] |
| #1017 / #1035 | E | AH | AH → AH | AH | 2H | 237,634 | 252,843 | 402,413 | [17:13][1035] |
| #1037 / #1043 | S | AM | AH | — | 1 | 80,797 | 67,987 | 0 | [16:43][1043] |
| #1023 / #1039 | E | AH | AH → AH | AH | 2H | 263,047 | 278,332 | 526,940 | [19:43][1039] |
| #884 / #1046 | N | AH | AH | — | 1 | 104,694 | 65,411 | 0 | [12:29][1046] |
| #998 + #1002 / #1044 | N | AH | AH → AH | AH | 2C | 195,416 | 246,139 | 338,196 | [7:43][1044] |
| #732 / #1051 | D | AH | AH | — | 1 | 127,839 | 73,640 | 0 | [8:18][1051] |
| #1041 / #1048 | N | AH | AH → AH | AH | 2C | 142,240 | 214,983 | 118,620 | [9:05][1048] |
| #914 / #1054 | D | AH | AH | — | 1 | 210,728 | 145,143 | 0 | [10:01][1054] |
| **Total** | | | | | **39** | **4,225,147** | **5,208,640** | **3,122,995** | |

The table accounts for 31 author jobs, 45 reviews and 36 fixes. Two checker jobs add 42,496 tokens.
There was no dispatch summary. I matched quota-router's job ledger to saved job IDs, briefs, session
readings and GitHub verdicts. The earlier #914 session for #1019 used 257,842 tokens, separate from
#1054. All 29 separately logged resumes reconcile to cumulative session readings. #1020's first job covers
three segments at 321,579 cumulative, followed by a fresh 109,814. Counting interim readings would inflate it.
Totals exclude cached input, Claude work, approval automation, experiments outside review, unmerged work and
this report. Haiku's per-PR totals were unavailable.

## What changed before approval

| PR | First round | Round two and final disposition |
| --- | --- | --- |
| #1016 | Oregon could publish using fixture hours unavailable in the editor. | Held 26 wage cases for #1015. Approved. |
| #1019 | Sol found a known NM county had no effect on line 18c. | Named #1022 and care prerequisites. Approved evidence only. |
| #1020 | Tuskegee repricing dropped intermediate payment checks. | Restored probes passed. Added #1024, counts and examples to the PR body. |
| #1021 | Oregon tooltip counted overtime and training under flat reporting. | Limited guidance to the applicable method. Approved. |
| #1018 | Three Kansas parcel errors included payments above the example bill. | Four more cases around blank claims, saved lines and payment caps. Removed a $750 understatement. |
| #1034 | Birmingham wage exclusions made the worksheet withhold Alabama. | Separated premiums and deferrals. Joint bound fell to $8.36. Approved. |
| #1031 | DC replay lost exact live and filed checks. | All 22 probes failed as expected, yet digest and status checks still needed restoration. |
| #1028 | Oklahoma accepted drift in exact totals and four-decimal lines. | Restored view counts, proxy controls, inputs, filing status and explicit zero refund. |
| #1033 | Maine lost exact checks and changed four sales credits. | Restored missing worksheet, raw result and empty baseline checks. All 32 amounts verified. |
| #1032 | PA corrected payments could contradict the raw split. | Extended cent checks from statewide to aligned charges, raw and corrected. |
| #1030 | Unknown NM county left a rankable result. | Covered missing income, pension basis, stale facts and dependent relief in both paths. |
| #1036 | Guard checked its own replay instead of the state's operands. | Replaced file counts with runtime checks for missing, aliased and weakened comparisons. |
| #1035 | NM quarter uncertainty missed other credits. | Combined housing and receipt uncertainty with payroll. $24 withheld, $15 ranked. |
| #1039 | Oklahoma eligibility and receipts could hide $40. | Zero receipts still masked unknown disability. Fixed that and stale senior flags. |
| #1044 | Legacy worksheets skipped line checks. | Rejected split credits, missing zeros, renamed lines and offsetting ±$14 changes. |
| #1048 | Oklahoma hid decisive receipt and disability answers. | Removed an unnecessary residence hold at $2,001 received. A real $80 spread still blocks. |

The seven one-round approvals covered wave 2 (#1011, Kansas citation fixed after approval), Oregon's
58 editor totals (#1014), the Alabama weight audit (#1038), Iowa's five missing residents (#1043), sharding
(#1046), New Hampshire parcels (#1051) and New Mexico evidence (#1054). Approval for staging left OR, NH and NM
withheld. #1054 reproduced 30 complete returns in scratch with explicit care nonclaims, but only 22 passed.

### Markdown-only merges outside the totals

These used the same model key. Amounts in parentheses are tokens. O is Opus 5.5 high. A dash means no
separate reading. Each of #1042 and #1045 closed with an orchestrator check after the first fix.

| PR / issue | Class and author | Review | Fix | Rounds and outcome |
| --- | --- | --- | --- | --- |
| #1012 | S, O (~170,000) | SH (26,003) → SH (74,109) | O (—), SH (36,731) | 2, Haiku replay. Named model-free jobs, corrected resume and ownership rules, then adopted the session trigger. |
| #1025 | S, SH (33,150) | AH (40,963) | O (—) | 1, corrected sample and price comparison in the body. |
| #1026 / #909 | C, AX (229,495) | AH + AH (245,854) → AH (75,399) | AM (36,972) | 2, restored exact PA care, income and eligibility checks. Reviewer approved. |
| #1042 | S, AM (16,697) | AH (18,316) | AM (12,946) | 1, aligned both fourth-window reminders. |
| #1045 / #669 | S, AM (27,813) | AH (43,267) | AM (17,625) | 1, distinguished a rate-only example from the full NYC worksheet. |

#1012's initial Astra medium reporting attempt consumed another 30,496 tokens. The Opus estimate covers the
replacement reporter. The naming rule, final Opus fixes and Haiku replay have no separate usage figure.

## Review effectiveness

Six counted PRs had two first-round reviewers. In the earlier Sol xhigh and Astra high pairs, both approved
#1011 and #1014. On #1019 Astra approved, while Sol caught the county choice worth −$176.69 or +$173.31
against the statewide estimate. #1030 fixed it. The #1025 review corrected the initial sample from 13 pairs
to ten adjudicated pairs. The later update covered 16 adjudicated pairs in `astra-pair-01`. Astra found
11 of 18 confirmed blockers, Sol eight and the pair 14. #1025 allowed the author's model on single reviews.
The results leave four misses even with both reviewers.

**Two independent Astra high reviewers disagreed on Maine twice** in `astra-pair-02`. Only arm B caught
the following issues. The distinction between a numerical disagreement and a split PR verdict matters.

- [#1033](https://github.com/yuorme/tax-visualizer/pull/1033) had two change requests on `f54ee7db`.
  Both flagged weaker assertions. Arm A approved all 32 replacements. Arm B approved 28 and challenged four
  refunds. The fix rounded the indexed combined amount once, keeping $255 and $285 sales credits. That moved
  four comparisons by $5 each. The second round approved the numbers but still caught replay gaps.
- [#1040](https://github.com/yuorme/tax-visualizer/pull/1040) split on approval at `1baa8223`. Arm A
  approved. B removed the supplied care statements and tried to re-enter them. The editor lacked the provider
  split and all eight home and comparison results were incomplete. The difference between regular and Star 5
  care was $259 or $525. #1052 tracks the editor. Arm A used 186,535 tokens and B used 203,222 outside the
  totals. A publication test has to exercise what a household can enter.

On #1028 arm A blocked and B approved despite both reproducing the same precision loss. Both arms requested
changes on #1026 and #1031. Across these five pairs, independent contexts found different defects and also
ranked the same one differently. Five pairs cannot establish which reviewer will catch the next one.

## What went well and what didn't

- **Evidence changed decisions.** #1051 measured $100.44–$167.40 spreads from ownership share alone.
  Its reviewer found four missing NH comparison results with Nebraska home. #1053 covers both entry and
  propagation. The Ohio collector stopped at #1050 when default homes skipped the bases used for manual rates.
  #1038 documented a maximum $1.0632 change and deferred 32 golden edits pending better data.
- **Repeated fixes exposed a shared problem.** PA, OK, DC and ME all took two rounds to protect exact checks.
  PA won round-two approval. The other three needed final fixes. #1020 also lost a regression while repricing
  roughly 120 Alabama expectations across six files, per the handoff. Keeping the same cells and precision
  would have prevented some of this work. #1029 led to #1036,
  whose own reviewers twice bypassed the guard. #1044 then checked individual worksheet lines independently.
- **Capacity and interruptions.** The notes put five coders and five reviewers at 2.8 times the intended quota
  pace after reset. The user reduced both pools to four. An unquoted shell variable created a local branch
  called `origin/main`, corrected during the session. No lost time was recorded for it.
- **Waits by PR.** #1014 waited 3h46m from author job close to paired dispatch. #1039 waited 7h19m from
  the first fix job sequence ending to round-two dispatch. Causes are unrecorded. #1035 needed three fixture
  decisions, with 20m24s between its first two author jobs. #1039's two author resumes followed within
  25 seconds each. #1020 needed a fresh 29-minute completion job after 30 CI failures. These intervals
  overlap other work. No separate interruption time was attributable to the remaining PRs.

### After merge

The #1040 review found Oregon's generated hold still said hours could not be entered after #1021.
That left stale guidance under #906, with 26 cases still withheld. #1040 also missed six exact PA checks
during integration, before merge. The Maine editor gap surfaced after #1033 staged its evidence and before
publication. #1054's wage ambiguity and #1051's missing parcel facts were known at approval. No new signed-tax
regression attributable to a merged head was confirmed in the PR comments, issue reports or handoff by cutoff.
The latest head had less than five minutes of observation.

## Required CI and branch updates

I queried `ci.yml` by each final PR head SHA and read the jobs on the successful run's latest attempt.
All 23 had one successful first attempt. Times include delays between the first job starting and required
`check` finishing. Initial queue time and deployment are excluded.

| Cohort in merge order | Runs | Median | Slowest | Over 10 min | Slowest job by median |
| --- | ---: | ---: | --- | ---: | --- |
| Before #1046 | 18 | 17m19s | #1021, 24m49s | 18 | e2e-features-1, 15m45.5s |
| #1046 and later | 5 | 9m05s | #1046, 12m29s | 2 | e2e-features-5, 7m28s |
| Strictly after #1046 | 4 | 8m41.5s | #1054, 10m01s | 1 | e2e-features-5, 6m55.5s |
| All counted heads | 23 | 16m24s | #1021, 24m49s | 20 | e2e-features-1, 15m26s |

The overall median rose 20s (2.1%) from part 2's 16m04s. #1021, #1028 and #1032 exceeded the prior
median by more than 25%. Feature shard 1 was longest on all 18 old heads. #1046 split the topic editor
by viewport and expanded feature shards from three to five and Node shards from eight to eleven. The
new median fell 8m14s (47.5%). Only #1046 also ran the three extra browser jobs, so scope and contention
limit the comparison.

**Why the session notes say 9m22s.** The last six old heads had a 16m58s median. The
[reviewed #1046 head](https://github.com/yuorme/tax-visualizer/actions/runs/50707033477) took 9m22s,
38 seconds under the cap. A base update replaced `d719c22a` with [`dec2902e`][1046]. Feature shard 3
started 4m58s into the final run, ran 7m20s and finished last. On #1054 no job exceeded seven minutes,
yet feature shard 5 started 3m37s late. Conversely, #1048 finished in 9m05s despite an 8m37s shard.

The separate [#1048 main run](https://github.com/yuorme/tax-visualizer/actions/runs/50732786513)
took 14m40s through `check`. Node 7 started 7m28s after the first job. Node 8 ran 8m26s. Both late
starts and uneven shards deserve attention. #1047 tracks 130 unmeasured Node files and #946 covers queue delay.

Of 16 GitHub main-into-branch updates on 13 PRs, 13 were final heads, #1039 had an earlier success and
#1033 and #1032 each had a cancellation. Part 2's six cancellations on #981, #1003 and #1009 were all
base refreshes with no intervening author edit. Two on #981 actually started before #948 merged at 17:56 UTC.
The other four were later, including three on Complex #1009. These were mixed queue paths. The counts
alone cannot establish the effect of refreshing one ordinary queued PR at a time.

## First three process changes

1. **Give CI breaches the next coder slot.** [Record each full run](../agents/retros.md#recording-ci-times)
   at merge, flag jobs over eight minutes and check the five-run median every dispatch round. Above ten minutes,
   tell the user, assign a new or reopened issue to a milestone and prioritize it. **For** — #884 and
   #946 waited roughly four days without a scheduled fix. All 18 old heads breached the cap. The dispatch log lacked
   timings. Reserving capacity for #1046 cut the median nearly in half. **Against** — a slow runner can
   make one run look like a regression, and dropping feature work has a cost. The rolling median smooths
   spikes. Logging late starts separately helps distinguish queue pressure from slow tests.
2. **Use the checker role for orchestrator replays and tests.** Astra low, Sol medium and Gemini Helium
   medium replace Haiku. **For** — nine counted approvals used Haiku, estimated near 120k Claude tokens per
   check. Astra low used 25,314 on #1044 and 17,182 on #1048. It replayed the bypasses, ran 117 and 12
   targeted tests respectively and demonstrated the #1048 regression by reverting the fix in scratch.
   **Against** — two different tasks and different provider accounting cannot prove equal recall or a cost
   ratio. Neither fallback ran here. The checker reports evidence and the orchestrator retains approval.
3. **Separate statutory conflicts from silence.** Follow the statute over a conflicting worksheet. When
   the statute leaves the choice open, the orchestrator asks the user and records the alternatives and
   ruling in [published-vs-law.md](../published-vs-law.md). **For** — #1045 documents a $23 NYC difference.
   On #1054 the team left eight NM cases unresolved with up to $235.69 at stake. The user chose wages
   after §125 premiums for PIT-RC line 4. The engine used wages before premiums until
   #1067 corrected it. **Against** — asking delays sign-off and a user decision can be overtaken by agency guidance.
   Recording what was silent and whose interpretation was chosen makes the decision revisitable.

## Window 4

The session continued after compaction 3 on December 21. At the user's request this update covers the next seven merges
through #1049 at 11:52 UTC, verified against GitHub at 11:58. **Six count toward the merge total.** #1060
changed only Markdown. #1073 also changed seven text files and ran the shared suite. The original 23 and these
six remain separate for the [retro cadence](../agents/retros.md#milestone-retros). The original trigger
predates these merges, so they still count toward the next cutoff.

### Window 4 dispatch and approval

The same model key applies, with G for Gemini `gemini-4-neon` via agy. The table shows **quota-router job
totals** with checker tokens separate. #1071 includes both the first Ohio investigation and the resumed
collector. The asterisk marks a missing resume reading. O on #1060 denotes the orchestrator's final check.

| Issue / PR | Class | Author | Review | Fixer | Rounds | Code | Review | Fix | Checker | Check |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| #736 / #1040 | C | AX | AH + AH → AH | AH | 2 | 487,499 | 509,849 | 176,721 | 0 | [9:09][1040] |
| #1052 / #1056 | N | AH | AH → AH | AH | 2C | 202,432 | 232,475 | 132,921 | 11,490 | [8:48][1056] |
| #1069 / #1073 | S | GM | AH | — | 1 | 270,281 | 57,230 | 0 | 0 | [8:56][1073] |
| #914 / #1067 | E | AH | AH + AH → AH | AH | 2C | 275,379 | 431,020 | 257,814 | 14,857 | [8:20][1067] |
| #420 / #1071 | D | AH → AM | AH | — | 1 | 73,846* | 101,739 | 0 | 0 | [23:59][1071] |
| #1047 / #1049 | S | AM | AH → AH | AM | 2 | 88,060 | 112,103 | 17,919 | 0 | [18:06][1049] |
| **Counted** | | | | | **10** | **1,397,497** | **1,444,416** | **585,375** | **26,347** | |
| #669 / #1060 | S | GH | AH → AH | AM | 2O | 497,016 | 310,691 | 139,319 | 0 | Markdown |

**Accounting.** The six rows total 3,453,635 logged tokens. Same-session readings put the work at
**3,605,796**. #1071's session finished at 220,062, adding 146,216 missing from the ledger. Final readings
also add 1,041 on #1040, 3,873 on #1056 and 1,031 on #1067. Separately, #1060's last fix logged the
cumulative 76,491 after 62,828 had already been counted. Its actual increment was 13,663, bringing that
PR to 884,198. The #1040 fix comment says xhigh, but the resumed session header says high. #1060's brief
classified the work as Simple while the job ledger says `coder-normal`. The table uses the brief's class.

### Findings and outcomes

- **#1040 and #1056.** Round two approved Alabama alone, bringing publication to **42/51**. #1040 retained
  Maine's evidence, restored all eight PA senior checks and corrected the Oregon hold. #1056 then cleared a
  stale provider split after a child's birthday and combined the refund with the usable offset. Round two
  found competing adult care used the same liability. After the fix, $15 exposure completed and $16 blocked.
  All 16 tests passed. The checker flagged 26 files including a base merge. The orchestrator verified that
  the PR itself changed 13 files and no goldens or publication files.
- **#1060 and #1073.** The guidance survey reached 23 entries including NYC and the separate categories.
  Astra caught factual errors before reuse in a public article. The federal §68 example belonged under
  estimated payments, with a +$1.12 impact before rounding. Minnesota needed the licensed parent and
  enrollment assumptions, and a hypothetical $600 restriction moved to candidates. The second fix linked
  #1061–#1066, repaired the §6012 link and removed an unsupported year. #1073 passed in one round with
  seven verified sources. Nunavut returned HTTP 403 and the seven index rows remained outstanding.
- **#1067.** The user chose wages after §125 premiums for NM PIT-RC line 4. The engine and evidence now
  agree on 30/30 cases. Four live $960 care gaps under #669 still keep #914 open. The paired findings and
  second-round fix are below.
- **#1071.** Ohio's 924 municipalities and 153 workplace schedules passed data-only review. #1050 still
  needs to wire the statutory bases into default homes. #1072 tracks credit ordering, Oakwood matches,
  a citation and a district boundary. The collector's first stop prevented premature sign-off.
- **#1049.** The initial plan put another editor test on an overloaded browser shard. Round two verified
  the revised weights against three main runs. The slowest planned shard fell from 394.8s to 362.7s.
  The estimated **32.1s** saving assumes equal starts. The final PR run took 18m06s.

No new post-merge tax defect was confirmed in these seven PRs by the update. The unresolved items above
were known at review. #1049 had only six minutes of observation.

### What the second reviewer added

On [#1067](https://github.com/yuorme/tax-visualizer/pull/1067), both blind Astra high arms of
`astra-pair-02` blocked `96ef78a9`. Each independently verified 20 changed golden expectations, then found
two different blockers. Arm A found that a missing PIT-CG statement suppressed a result with only $6 at
stake and that a mutation dropping a confirmed $320 award survived. Arm B found a +$21 combined pension
and care error and a hold at exactly $15. The first fix resolved all four. Round two found another $25
exposure when wages were zero. The final fix combined pension and county uncertainty and corrected the
missing-facts message. Astra low confirmed all 58 tests passed.

This was the third example in the handoff after #1033 and #1040 where a single arm could miss a blocker.
On #1067 either arm alone would have missed two of four. The earlier Maine reviews differed in what they
caught and how they voted, so the 50% figure applies only to #1067.

### Test-suite audit and performance

Astra high's read-only audit used 194,585 tokens outside the merge totals. It traced the cost to repeated
setup in a suite of 363 Node files. The [baseline run](https://github.com/yuorme/tax-visualizer/actions/runs/50737568330)
used 105.2 parallel runner-minutes, 60.0 in Node and 44.3 in browsers. A browser shard finished last.
US-only PRs already skip three Canadian smoke jobs but run all five numbered feature shards. The follow-ups
were #1057 for private year fixtures, #1058 for proving browser inputs unchanged on evidence-only PRs and
#1059 for sharing acceptance setup while preserving both independent replays.

On open [#1068](https://github.com/yuorme/tax-visualizer/pull/1068), #1057's first version cut Node
runner-minutes from 56.4 to 49.7 but leaked mutations through six paths. Frozen getters stopped all six.
The [second review](https://github.com/yuorme/tax-visualizer/pull/1068#issuecomment-7910469431) measured
60.3 runner-minutes, **7.7% above the 56.0 median of ten US-only runs**. Comparing it with nine main
runs at 64.3 would have reversed the conclusion because main includes Canada. In three local trials of eight
West Virginia probes, private V8 copies took a median 2.47s against 9.68s with getters. That nearly fourfold
local improvement still needed a comparable CI run.

### Routing and interruptions

The user assigned two Gemini and two Codex coder slots, with Gemini for Simple and Normal work and Astra
for reviews. Neon high wrote #1060 and Neon medium wrote #1073. All 14 verdicts on these seven PRs used Astra high.
The notes report a Gemini fixer routing gap. The inspected routing table lists Neon high for `fixer`, and
the ledger records a Neon fix for open #1074. The candidate was available by the time of this update.

The orchestrator counted the #1056 fixer separately from four active coders, briefly reaching five, then
skipped the next refill. A checker also ran on Astra low despite a Helium plan. The notes do not give a
duration for either slip. On #1058 a Neon job waited for a host slot, retried after a sandbox failure and
timed out at 85 minutes. Its background check was running by then. The resume specified foreground checks.

### Final heads and merge queue

Across six heads the median was **9m02.5s**. The slowest job by median was `e2e-features-4` at 7m12.5s.
The last five had an 8m56s median. #1040 and #1056 ran in 9m09s and 8m48s on their PRs. The corresponding
main runs took [12m29s](https://github.com/yuorme/tax-visualizer/actions/runs/50748405724) and
[10m47s](https://github.com/yuorme/tax-visualizer/actions/runs/50758334964).
On the first, feature shard 2 started 4m52s late. On the second, feature shard 3 ran for 9m30s and
`check` took 50s. Slow starts explain only part of the delay.

Two or three approved branches fell behind after a merge. #1071 and #1049 refreshed within two seconds
of one another at 10:11 UTC and again at 11:05. Their six updates produced two final successes, three
superseded successes ([20m55s](https://github.com/yuorme/tax-visualizer/actions/runs/50777633261),
[26m46s](https://github.com/yuorme/tax-visualizer/actions/runs/50777639014) and
[21m41s](https://github.com/yuorme/tax-visualizer/actions/runs/50786624963)) and one cancellation.
#1071 waited 1h53m from approval to merge. Its last feature shard started 16m02s into a 23m59s run.
#1049 waited 2h07m from approval to merge.
Its last refresh followed #1071's merge. These waits overlap. #1060 spent 39 minutes between
orchestrator approval and merge. No other blocking interval was isolated.

### Three additional changes requested for Window 4

1. **Compare like workloads.** [Record the median](../agents/retros.md#recording-ci-times) for matching
   test scope and inventory, including after fixes. On #1068 this exposed a 7.7% regression. Against that,
   small samples and changing inventories can confound comparisons. Report the sample and elapsed time
   alongside runner-minutes, and flag missing controls.
2. **Allow at least two hours for agy and keep checks in the foreground.** The
   [dispatch rule](../agents/dispatch.md#dispatching-agy) addresses #1058's 85-minute timeout during a
   background check. A longer limit can also tie up a slot when a task hangs. Foreground execution keeps
   the exit status visible, and the two-slot limit still applies.
3. **Serialize ordinary branch refreshes.** The [queue rule](../agents/merge.md#merge-queue) already said
   to refresh one PR. Recheck the queue after every merge before refreshing the next. Three successful runs
   on #1049 and #1071 became obsolete. Serialization can delay a short PR behind a slow one, and these
   observations cannot quantify its savings. Keep the existing escape for a failed, conflicting or stale head.

## Final-head job log

Durations in seconds, with shards in numerical order. Static means `node-static`. The extra jobs
`e2e-features`, `e2e-desktop` and `e2e-responsive` took 87, 250 and 218 on #1046, 89, 256 and 234 on
#1073 and 83, 327 and 275 on #1049. Run links are in the two dispatch tables.

| PR | Scope | Static | Node tests | Feature shards | Check | Longest job |
| --- | ---: | ---: | --- | --- | ---: | --- |
| #1011 | 11 | 53 | 457 339 521 302 353 291 407 469 | 874 364 421 | 4 | e2e-features-1 |
| #1014 | 9 | 47 | 468 350 534 456 350 362 279 372 | 922 395 331 | 6 | e2e-features-1 |
| #1016 | 12 | 48 | 359 435 439 377 344 362 315 421 | 892 389 322 | 4 | e2e-features-1 |
| #1019 | 16 | 59 | 360 427 403 356 435 474 325 378 | 1011 430 438 | 5 | e2e-features-1 |
| #1020 | 13 | 46 | 411 283 485 303 436 470 313 411 | 850 388 340 | 3 | e2e-features-1 |
| #1021 | 9 | 46 | 399 432 330 333 385 283 481 546 | 1176 368 308 | 4 | e2e-features-1 |
| #1018 | 11 | 52 | 521 237 412 380 463 330 423 475 | 1139 391 320 | 2 | e2e-features-1 |
| #1034 | 10 | 60 | 356 251 411 433 382 520 400 359 | 957 514 317 | 4 | e2e-features-1 |
| #1031 | 12 | 42 | 514 345 368 355 422 478 413 274 | 1050 499 343 | 4 | e2e-features-1 |
| #1028 | 11 | 49 | 346 437 475 498 419 339 479 353 | 1105 363 330 | 4 | e2e-features-1 |
| #1033 | 12 | 58 | 472 436 326 465 351 311 470 262 | 934 521 349 | 4 | e2e-features-1 |
| #1032 | 8 | 50 | 324 326 499 331 493 299 306 448 | 912 395 307 | 4 | e2e-features-1 |
| #1030 | 13 | 43 | 340 267 484 384 335 446 330 415 | 1160 378 428 | 5 | e2e-features-1 |
| #1038 | 9 | 42 | 367 259 485 404 316 375 359 408 | 892 383 425 | 7 | e2e-features-1 |
| #1036 | 9 | 41 | 452 428 298 319 289 582 314 317 | 926 457 420 | 5 | e2e-features-1 |
| #1035 | 9 | 59 | 533 274 584 430 323 300 310 403 | 931 376 334 | 6 | e2e-features-1 |
| #1043 | 9 | 63 | 537 318 394 382 317 511 340 530 | 976 380 351 | 6 | e2e-features-1 |
| #1039 | 11 | 42 | 543 402 457 539 312 503 468 400 | 1156 401 430 | 3 | e2e-features-1 |
| #1046 | 13 | 64 | 208 375 393 299 513 380 444 297 316 430 258 | 329 397 440 347 448 | 4 | node-tests-5 |
| #1044 | 14 | 53 | 380 306 401 219 421 229 285 293 257 293 276 | 379 378 344 430 362 | 6 | e2e-features-4 |
| #1051 | 12 | 47 | 378 256 291 254 404 278 363 278 250 292 249 | 358 356 360 343 465 | 5 | e2e-features-5 |
| #1048 | 10 | 41 | 362 284 273 237 326 319 286 380 292 316 236 | 451 358 347 505 517 | 3 | e2e-features-5 |
| #1054 | 11 | 47 | 364 249 295 277 267 321 357 284 335 413 344 | 375 420 365 399 366 | 4 | e2e-features-2 |
| #1040 | 10 | 47 | 290 235 283 318 306 245 250 266 297 327 290 | 353 348 357 374 511 | 6 | e2e-features-5 |
| #1056 | 15 | 44 | 389 218 271 199 275 315 266 265 337 434 342 | 358 327 428 496 486 | 3 | e2e-features-4 |
| #1073 | 12 | 46 | 401 241 279 263 421 296 231 425 352 326 245 | 446 368 375 435 382 | 3 | e2e-features-1 |
| #1067 | 15 | 59 | 202 208 227 222 407 345 303 377 349 302 232 | 367 440 344 429 465 | 6 | e2e-features-5 |
| #1071 | 9 | 50 | 260 246 217 391 365 428 394 322 317 510 404 | 383 381 335 464 350 | 6 | node-tests-10 |
| #1049 | 10 | 64 | 344 286 282 319 414 400 377 448 336 329 343 | 505 539 388 430 321 | 5 | e2e-features-2 |

[1011]: https://github.com/yuorme/tax-visualizer/actions/runs/50349189292
[1014]: https://github.com/yuorme/tax-visualizer/actions/runs/50399732927
[1016]: https://github.com/yuorme/tax-visualizer/actions/runs/50440096148
[1019]: https://github.com/yuorme/tax-visualizer/actions/runs/50579340239
[1020]: https://github.com/yuorme/tax-visualizer/actions/runs/50585720177
[1021]: https://github.com/yuorme/tax-visualizer/actions/runs/50587103467
[1018]: https://github.com/yuorme/tax-visualizer/actions/runs/50590929021
[1034]: https://github.com/yuorme/tax-visualizer/actions/runs/50599481944
[1031]: https://github.com/yuorme/tax-visualizer/actions/runs/50603177999
[1028]: https://github.com/yuorme/tax-visualizer/actions/runs/50605253340
[1033]: https://github.com/yuorme/tax-visualizer/actions/runs/50607499325
[1032]: https://github.com/yuorme/tax-visualizer/actions/runs/50609951510
[1030]: https://github.com/yuorme/tax-visualizer/actions/runs/50613727421
[1038]: https://github.com/yuorme/tax-visualizer/actions/runs/50624034377
[1036]: https://github.com/yuorme/tax-visualizer/actions/runs/50634218113
[1035]: https://github.com/yuorme/tax-visualizer/actions/runs/50637711583
[1043]: https://github.com/yuorme/tax-visualizer/actions/runs/50697228764
[1039]: https://github.com/yuorme/tax-visualizer/actions/runs/50706111250
[1046]: https://github.com/yuorme/tax-visualizer/actions/runs/50708722622
[1044]: https://github.com/yuorme/tax-visualizer/actions/runs/50719355286
[1051]: https://github.com/yuorme/tax-visualizer/actions/runs/50727708720
[1048]: https://github.com/yuorme/tax-visualizer/actions/runs/50731702068
[1054]: https://github.com/yuorme/tax-visualizer/actions/runs/50736275549
[1040]: https://github.com/yuorme/tax-visualizer/actions/runs/50743742678
[1056]: https://github.com/yuorme/tax-visualizer/actions/runs/50756460462
[1073]: https://github.com/yuorme/tax-visualizer/actions/runs/50777118878
[1067]: https://github.com/yuorme/tax-visualizer/actions/runs/50784954480
[1071]: https://github.com/yuorme/tax-visualizer/actions/runs/50787106097
[1049]: https://github.com/yuorme/tax-visualizer/actions/runs/50791492493
