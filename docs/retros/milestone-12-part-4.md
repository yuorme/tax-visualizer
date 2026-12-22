# Milestone 12 retro, part 4 · December 21–22, 2026

**22 counted merges brought publication from 42 to 47 of 51 jurisdictions.** Maine, New Hampshire, Pennsylvania,
Oklahoma and New Mexico went live. The median required check was **11m24s**, down from 16m02s in
[part 3](milestone-12-part-3.md) but still over the ten-minute cap. An audit written for New Mexico then showed
that 272 of 1,350 published comparison columns could not be completed. The session closed 64 of them.

Session end triggered this retro for `cb1fbf3a` in its fourth window. It covers merges from #1077 at
December 21, 16:01 UTC through #1099 at December 22, 11:00 UTC. #1055, the part 3 retro, was Markdown-only and
isn't counted. #1115 and #1116 were still open and count toward the next retro.

## Dispatch and approval

All Codex work ran on `gpt-6.3-astra`. M, H and X mean medium, high and xhigh. Plus joins blind reviewers on one
head, and an arrow starts another pass. Tokens are this session's Codex logs, with resumed sessions counted once.
They leave out Gemini coders and work logged before this session, marked with an asterisk, so they are minimums.

| Issue / PR | Review passes | Fixes | Codex tokens | Check |
| --- | --- | --- | ---: | ---: |
| #1072 / #1077 | H | — | 71,621* | 10:08 |
| #1068 | earlier session | — | n/r | 14:34 |
| #1074 | earlier session, low replay | — | 12,760* | 16:36 |
| #1058 / #1076 | H → H | M | 140,816* | 12:46 |
| #1059 / #1080 | H → H, low replay | M, M | 279,974* | 8:42 |
| #1050 / #1075 | H + H → H, low replay | H, H | 999,579* | 8:35 |
| #1078 / #1079 | H → H | H | 178,694* | 10:11 |
| #736 / #1083 | H + H → H | H | 872,747 | 10:16 |
| #1088 | H | — | 30,465* | 14:41 |
| #1084 / #1087 | H → H | H | 363,893* | 10:32 |
| #1092 | H | — | 47,765* | 11:31 |
| #1095 | H | — | 36,938* | 11:35 |
| #1090 / #1094 | H → H | H | 354,204* | 11:49 |
| #913 / #1089 | H → H | M | 767,614 | 11:43 |
| #1096 / #1097 | H | — | 351,480 | 14:46 |
| #736 / #1102 | H + H | — | 655,287 | 9:23 |
| #1103 / #1106 | H | — | 270,303 | 11:42 |
| #1105 / #1107 | H → H | H | 617,825 | 10:10 |
| #736 / #1109 | H + H | — | 502,237 | 11:36 |
| #1108 / #1110 | H + H | — | 478,882 | 10:21 |
| #1108 + #1111 / #1112 | H + H → H → H → H → H | H, M, H, H | 1,295,358 | 9:11 |
| #1098 / #1099 | H | — | 92,001 | 11:17 |

The low replays are Astra checker jobs, not review rounds. Separate evidence sign-offs for Pennsylvania and
New Mexico took another 405,863 tokens.

## What happened

- **One gap was found four times.** Published profiles depended on facts the editor never offered: New Mexico's
  county (#1083), Pennsylvania's rebate answers (#1094), then senior owners' property bills in Oklahoma and
  New Mexico. #1107 replaced the state-by-state discovery with an audit of all 51 jurisdictions. It found gaps in
  42 published ones. Incomplete columns show no total or ranking, so the user kept those states live.
- **#1112 needed five review passes.** An optional qualifying-tax amount for Maine and Illinois was correct in
  the engine from the first fix. Each editor patch then lost or revived the amount in a new way, worth up to
  $1,000. The orchestrator split those states out only after the third failed patch.
- **The cause was already live.** The editor could lose valid entries or restore cleared ones when a view
  rebuilt. #1113 tracks that and the $1,000 Maine error for lots over ten acres. #1115 is the open fix.
- **Entering a bill can disable a credit.** #1107's first review caught New Mexico's bill suppressing a $350
  county rebate. Later briefs asked for that check in every state, and #1110 passed round one for 14 states.
- **The labeler from #1079 never ran.** GitHub blocks its trigger on public repositories, and every run failed
  at startup. Tests of the workflow file couldn't show that. #1099 replaced the trigger 14 hours later.
- **#1099 cost the user two branch updates.** The orchestrator merged #1112 while #1099 was on auto-merge with CI
  running, which made it stale. Both #1099 updates ran all 22 test jobs for a workflow file and its test (#1114).
- **The orchestrator asked the user to merge #1079 for about three hours after they had merged it.** It now checks
  the PR state before each request.

No wrong published total was traced to a merge in this window. The Maine and editor errors predate it.

## Reviewer evidence

Seven paired rounds used two blind Astra high sessions. Both arms approved #1102, #1109 and #1110, and both
rejected #1075 and #1115. #1083 and #1112 split. In each split the approving arm missed the blocker: New Mexico's
hidden county question ($350) and Maine's acreage limit ($1,000). On #1115 each arm also blocked defects the
other missed. A second session of the same model therefore earned its cost on three of seven pairs.

| Replay on known blockers | Found | False blockers | Effective USD per review |
| --- | ---: | ---: | ---: |
| Gemini Helium high, #1107 / #1112 / #1112 / #1110 | 1 of 3 | 0 | 1.38 |
| Gemini Helium high, #950 / #953 / #959 | 0 of 5 | 0 | 1.12 |
| Astra medium, #950 / #953 / #959 | 3 of 5 | 0 | 0.41 |
| Sol high, #950 / #953 / #959 | 5 of 5 | 1 | 0.90 |

The samples are tiny, and effective cost depends on the temporary 3× Astra allowance. They rule out Helium as a
reviewer. They support Astra medium only where a miss is cheap. Its first Simple review, #1116, took
31,791 tokens and found a real bypass.

## Required CI

The slowest check was #1074 at 16m36s. Browser shards were the longest job on 20 of 22 final heads, and
`e2e-features-4` on 11. It ran about 11 minutes on several heads, so a full run can't finish in ten. A full run
also starts 22 jobs. With two runs active, some jobs waited up to 289 seconds. #1114 tracks rebalancing.

## Process changes

1. **Match review effort to risk.** Use Astra medium for a single review of a Simple PR and for narrow delta
   checks with no tax-rule change. Everything else stays high or above. Basis: 31,791 tokens on #1116 against
   a 118,121 median for the six single high round-one reviews from #1094 on, and 3 of 5 blockers at $0.41.
   Pairs become two blind Astra high sessions, matching the user's all-Astra rule and the three of seven pairs
   above. This removes the two-model pairing and its exclusion passes.
2. **Protect a user's queued merge.** Hold other merges while a human-merge PR is on auto-merge with CI running.
   Basis: one avoidable 12-minute rerun and a second manual update on #1099.
3. **Treat editor state as part of an engine input.** A field that depends on a bill clears with it, results must
   be reachable from offered questions, and a second failed fix on the same field triggers a diagnosis or a
   split. Basis: five passes and 1,295,358 tokens on #1112, and four separate reachability misses.

The same PR drops the retired `claude-opus-5-5` references now that Claude work uses 5.6 models.
