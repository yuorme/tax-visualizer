# Milestone 12 retro, part 4 · December 21–22, 2026

**22 counted merges brought publication from 42 to 47 of 51 jurisdictions.** Maine, New Hampshire, Pennsylvania,
Oklahoma and New Mexico went live. The median required check was **11m24s**, down from 16m02s in
[part 3](milestone-12-part-3.md) but still over the ten-minute cap. An audit written for New Mexico then showed
that 272 of 1,350 published comparison columns could not be completed. The changes closed 64 of them.

This retro covers merges from #1077 at
December 21, 16:01 UTC through #1099 at December 22, 11:00 UTC. #1055, the part 3 retro, was Markdown-only and
isn't counted. #1115 and #1116 were still open and count toward the next retro.

## Dispatch and approval

A is Codex `gpt-6.3-astra` and G is Gemini `gemini-4-neon`. M, H and X mean medium, high and xhigh.
Unmarked reviews and fixes used A. #1074's reviews were recorded as Codex GPT-6.
Plus joins blind reviews of one head. Arrows separate successive rounds. A dash means no fix and n/r means
unrecorded. Codex totals count resumed jobs once. Asterisks mark minimums excluding Gemini work or earlier logs.

| Issue / PR | Class | Coder | Reviews | Fixes in order | Codex tokens | Check |
| --- | --- | --- | --- | --- | ---: | ---: |
| #1072 / #1077 | Data | G M | H | — | 71,621* | 10:08 |
| #1057 / #1068 | n/r | A H | H → H | H isolated shared fixtures → H used private V8 copies and lazy tables, speed target waived | n/r | 14:34 |
| #1053 / #1074 | Normal | G M | H → H | G M retained senior parcels, resolved towns and cleared overrides → G M preserved cleared bills across wage edits and reloads | 12,760* | 16:36 |
| #1058 / #1076 | Normal | G M | H → H | M required browser runs for planner inputs and unlisted goldens | 140,816* | 12:46 |
| #1059 / #1080 | Normal | G M | H → H | M verified tenure and case ID before caching → M separated West captures from Midwest | 247,473* | 8:42 |
| #1050 / #1075 | Complex | A X | H + H → H | H deducted disability pay and combined missing facts → H bounded deductions by filed income and bounded missing answers together | 999,579* | 8:35 |
| #1078 / #1079 | Normal | G M | H → H | H compared trusted event diffs without checking out PR code | 178,694* | 10:11 |
| #736 / #1083 | Complex | A X | H + H → H | H held NM for the missing county question | 872,747 | 10:16 |
| #1085 / #1088 | Simple | G M | H | — | 30,465* | 14:41 |
| #1084 / #1087 | Normal | G M | H → H | H applied rebates to pre-rebate bills and gated the county question by eligibility | 408,050* | 10:32 |
| #1091 / #1092 | Simple | G M | H | — | 47,765* | 11:31 |
| #1093 / #1095 | Simple | G M | H | — | 36,938* | 11:35 |
| #1090 / #1094 | Normal | G M | H → H | H collected final PA bills and exposed Northeast rebate answers | 354,204* | 11:49 |
| #913 / #1089 | Normal | A H | H → H | M reported triage counts and tested both workers’ health elections at the joint limit | 767,614 | 11:43 |
| #1096 / #1097 | Normal | A H | H | — | 351,480 | 14:46 |
| #736 / #1102 | Complex | A X | H + H | — | 655,287 | 9:23 |
| #1103 / #1106 | Normal | A H | H | — | 270,303 | 11:42 |
| #1105 / #1107 | Normal | A H | H → H | H preserved NM county rebates on working-age comparison bills | 617,825 | 10:10 |
| #736 / #1109 | Complex | A X | H + H | — | 502,237 | 11:36 |
| #1108 / #1110 | Normal | A H | H + H | — | 478,882 | 10:21 |
| #1108 + #1111 / #1112 | Normal | A H | H + H → H → H → H → H | H separated qualifying amounts from full bills → M cleared amounts with bills → H hid amounts until bill entry → H deferred ME and IL | 1,295,358 | 9:11 |
| #1098 / #1099 | Simple | A M | H | — | 92,001 | 11:17 |

The orchestrator approved #1068 after the user accepted the speed shortfall. Low-effort Astra checker replays
on #1074, #1080 and #1075 supported orchestrator approval and did not count as reviews.
Separate evidence sign-offs for Pennsylvania and New Mexico took another 405,863 tokens.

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
- **#1099 cost the user two branch updates.** Both #1106 and #1112 merged during #1099 checks.
  The latter forced another 12-minute run. Both updates ran all 22 test jobs for a workflow file and its test (#1114).
- **The merge reminder continued after #1079 merged.** The orchestrator now checks PR state before each request.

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

The samples are small, and effective cost depends on the temporary 3× Astra allowance. Astra medium missed
**2 of 5 replay blockers**, all five on #959. That limits the case for medium to low-risk work.

## Required CI

The slowest check was #1074 at 16m36s. Browser shards ran longest on 20 of 22 final heads.
`e2e-features-4` was the slowest job by median (**8m28s**) and ran longest on 11 heads.
On [run 51038207936](https://github.com/yuorme/tax-visualizer/actions/runs/51038207936), the last validation
job started 289 seconds after workflow creation, 248 seconds after scope finished. #1114 tracks rebalancing.

## Process changes

1. **Match review effort to risk.** Use Astra medium for a single review of a Simple PR and for narrow delta
   reviews with no tax-rule change. #1116 caught a bypass in 31,791 tokens against a median of 42,352 for
   four Simple high reviews (#1088, #1092, #1095 and #1099). Keep other reviews high given the two misses.
   Pairs become two blind Astra high sessions, matching the user's all-Astra rule and the three of seven pairs
   above. This removes the two-model pairing and its exclusion passes.
2. **Protect a user's queued merge.** Hold other merges while a human-merge PR is on auto-merge with CI running.
   For generated evidence, cancel auto-merge and regenerate for review and CI if main moves. The two updates
   on #1099 included one avoidable 12-minute rerun.
3. **Treat editor state as part of an engine input.** Clear dependent fields with their parent and test affected
   published results through offered questions, allowing linked interim gaps. Diagnose or split after a second
   failed fix on one field. #1112 took five passes and 1,295,358 tokens. Four gaps surfaced separately.

The same PR drops the retired `claude-opus-5-5` references now that Claude work uses 5.6 models.
