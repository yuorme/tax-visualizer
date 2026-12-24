# Milestone 12 retro, part 6 · December 23, 2026

**Eighteen counted merges, and 50 of 51 jurisdictions published, up from 47.** Oregon (#1125), Wisconsin (#1130) and
Ohio (#1148) were added. DC waits for a form question. The day's most useful work was a late check of ordinary
households: it showed that "published" didn't mean usable. This retro proposes three rule changes.

It covers merges after #1118, from December 23, 06:00 UTC to December 24, 04:20 UTC: #1124, #1125, #1127–#1133,
#1138, #1139, #1142, #1143, #1146, #1148, #1150, #1156 and #1159.

## Dispatch and approval

A is Codex `gpt-6.3-astra`, O is `claude-opus-5-6` and N is `gemini-4-neon`. M, H and X mean medium, high and xhigh.
Codex totals come from the CLI logs. Opus totals are the harness's count for each job. An asterisk marks a minimum
because some job logs weren't recounted.

| Issue / PR | Coder | Last review rounds → fixes | Codex tokens | Opus tokens | Result |
| --- | --- | --- | ---: | ---: | --- |
| #1113 / #1127 | A X | A H + O H → A H fix | 760,141* | — | Merged, replaced #1120 |
| #928 / #1128 | O | A H → A H, a new $45 error removed | 339,239* | 268,000* | Merged, DC not published |
| #664 / #1129 | O X | A H → A fix, a new $35 error removed | 252,016* | — | Merged |
| #794 / #1130 | O | A H ×3 → O H, A H, A M → A M | 670,402* | 369,000* | Merged, Wisconsin |
| #918 / #1148 | O M | A H → A M → A M | 272,186 | 154,000* | Merged, Ohio |
| #936, #939 / #1150 | N M | A M → A M | 60,505 | — | Merged |
| #1153 / #1159 | A M | A M | 183,394 | — | Merged, New Mexico |
| #664 / #1156 | O M | A H → A M → A M | 245,215 | 248,902 | Merged, Ohio default |
| #732 / #1149 | A M | A H | 337,012 | — | Parked |
| #1154 / #1158 | O M | A H → A H → A H → A M → A M | 540,139 | 283,129 | Approved, merging |
| #1155 / #1160 | A H, second pass A H | A H → A H → A H | 819,860* | — | Last fix running |
| #1151 / #1161 | A H after a rule study | A H + O H | 959,099* | 293,406 | Fix running |

#1124, #1125, #1131–#1133, #1138, #1139, #1142, #1143 and #1146 also merged. Their full totals weren't recounted.

## What happened

- **Ordinary households got no total.** Four plain working-age households were tried in each jurisdiction with page
  entries only. 37 of 204 stopped, across 12 states, because a rare question was blank. A wider sweep stopped 159 of
  600 in 27 states. All 30 launch profiles passed in those states because the fixtures supply the answers. Iowa and
  Utah had no control for theirs (#1153).
- **The same check found real errors on `main`.** About 3,900 households in 12 states gave four: state payments netted
  against refundable credits in 27 states, up to about $980 in sampled cases (#1151); no New York City tax for retirees
  (#1155); Pennsylvania care benefits (#1154); and a New Jersey exemption (#1152).
- **One first figure was wrong.** Pennsylvania was reported to the user as $234. A 2023 law made it $26. The review
  then found a separate $1,089 error in tax forgiveness.
- **Much review effort went to inputs nobody can enter.** The dependent flag and filed return lines have no control on
  the page, yet they drove four versions for #989, three for #782, and #984, #1140 and #1144.
- **Relaxing a safe gap kept adding wrong totals.** Optional fixes added $45 on #1128 and $35 on #1129. #1126 exposed a
  $1,576 error that the old gap had hidden, and was closed.
- **A known limit was ignored.** The New Hampshire analysis said no source bounded the 2026 ratios within $15. The
  towns were collected anyway, then parked after 337,012 tokens.
- **Claude quota ran out twice early.** One window reached 99% two hours before its reset. Two jobs re-sent their
  whole context 16 times after waiting on tests, about 30% of the window.

## Required CI

The median from first job to `check` was 16m01s, against 11m50s in part 5. The slowest was 51m50s (#1133). The
delay was queueing: no single job passed 9m56s (`e2e-features-8` on #1150). GitHub gives this repository 20 job slots,
and one full run uses them all. Merging one PR at a time brought #1130 to 10m18s and #1148 to 11m05s. #946 tracks it.

## Process changes

1. **Before launch, a US finding blocks only if a visitor can reach it.** Reach means page controls or a link the page
   makes. Other findings go in one issue tied to the form question that would expose them. This replaces "blocks even
   before the UI exposes the input" and the filed-lines path for US pull requests. Four versions of #989 are the cost.
2. **Keep a safe gap, and put only blockers in a fix round.** An unneeded gap no longer blocks unless a launch profile
   or a plain household needs the total. This replaces the rule that every unneeded gap blocks. Three of three
   relaxations above added or exposed a wrong total.
3. **Check plain households before publishing a state.** Use page entries only, with no fixture answers. This extends
   the existing reach check. 37 of 204 is the baseline.
