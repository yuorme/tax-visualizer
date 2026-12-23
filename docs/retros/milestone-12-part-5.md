# Milestone 12 retro, part 5 · December 22–23, 2026

**Two counted merges, both CI work, and no new states.** Publication stays at 47 of 51 jurisdictions, with 208
published comparison columns still incomplete. Most of the effort went into one US entry-form change, #1115.
Reviewers rejected all six heads they saw, and it was parked. A smaller replacement, #1120, is open.

This covers merges after #1099, from December 22, 11:00 UTC to December 23, 06:00 UTC: #1116 and #1118. #1117, the
part 4 retro, was Markdown-only. The user asked for this retro below the usual five-merge minimum.

## Dispatch and approval

A is Codex `gpt-6.3-astra` and O is Claude `claude-opus-5-6`. M, H and X mean medium, high and xhigh. Plus joins
independent reviews of one head, and arrows separate rounds. Codex totals are as reported by the CLI. Opus totals are
uncached input, cache writes and output. An asterisk marks a minimum because the coder's tokens weren't found.

| Issue / PR | Class | Coder | Reviews | Fixes in order | Codex tokens | Opus tokens | Result |
| --- | --- | --- | --- | --- | ---: | ---: | --- |
| #1114 / #1116 | Normal | A H | A M → A M | A M closed a scope bypass | 82,710* | — | Merged |
| #1114 / #1118 | Normal | O H | A H + O H | — | 72,924 | 544,940 | Merged |
| #1113 / #1115 | Complex | A X | A H + A H → A H → A X + O X → A X → A X → A X | A H → A H → O X → A X → A X removed child care | 2,060,975 | 1,260,116 | Parked |
| #1113 / #1119 | Normal | O X | A X + O X → A X | A H → A H → A H base merge, stopped | 675,315 | 1,896,597 | Closed, replaced by #1120 |
| #1113 / #1120 | Normal | A X | A X, second arm pending | — | 440,847 | — | Open, changes requested |

## What happened

- **#1115 kept adding wrong totals that `main` doesn't have.** It set out to stop the editor losing unfinished
  answers. In the last four rejected heads, reviewers found errors of $280 to $1,050, then $480, then $1,050. The last
  head had three blockers: wrong totals of $155 to $1,050, and withheld totals with $262 and $2,200 at stake. None
  reached the live site.
- **The stop came too late.** Part 4 already asked for a diagnosis or split after a second failed fix on one field.
  The failures kept moving between fields, so the orchestrator kept patching. The third fix included a diagnosis.
  The fifth change split out child care but kept the same draft design, and the next review found three blockers.
- **#1119 was built on #1115.** Its Maine and Illinois tax rules needed two small fixes. It still couldn't merge,
  had to absorb its parent's changes and was finally rebuilt on `main` as #1120.
- **Random tests passed and missed the bugs.** #1115's last version matched `main` at 1,419 checkpoints and #1120 at
  600 edits that left out the property fields. Reviewers then found six editor blockers. Five came from
  editing while another field was blank or rejected, or typing a value the form refuses. One was a checkbox conflict.
- **The remaining UI work had no current plan.** The December 2 plan covers the views but not how the form holds
  answers. The user asked for one before more form work starts.

## Reviewer evidence

Three heads had both an Astra and an Opus review at equal effort. On #1118 both approved. On #1115 (`35d8f731`) both
rejected, each with a blocker the other missed. On #1119 Opus approved and Astra found a missing-bill blocker.
In an unfinished replay of earlier PRs, Opus high found 3 of 7 known blockers on five of the seven planned reviews.
This is too little to change who reviews, so this PR proposes nothing on it.

## Required CI

The final heads took 11m36s (#1116) and 12m03s (#1118), a median of 11m50s against 11m24s in part 4. #1118's run
overlapped another PR's. Its isolated runs had a 9m09s median, against 11m21s for earlier PR runs. #1120's run on the
new layout took 9m16s. The slowest jobs were `e2e-features-4` (11m03s) on #1116 and `node-tests-9` (8m42s) on #1118.
The slowest by median was `e2e-features-4` (8m56s), across one run on each layout.
#946 tracks overlapping runs.

## Process changes

1. **Stop when a fix adds a new blocking result, or a second fix fails on one field.** Rebuild the sound part on
   `main` in a smaller PR, or write a design first. This widens and replaces part 4's same-field rule. #1115 used
   2,060,975 Codex tokens and merged nothing. Stopping at its third rejected head would have avoided three more.
2. **Don't stack on an unapproved PR.** Start a stacked child only after its parent's current head is approved.
   This replaces the rule that let dispatch and review run early. #1119 cost 675,315 Codex and 1,896,597 Opus tokens.
3. **Make editor tests hostile.** Random edit sequences compared with `main` must include edits made while another
   field is blank or rejected, refused text, and removal then re-entry. Neither suite above caught those errors.
