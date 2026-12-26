# Milestone 12 retro, part 8 · December 25, 2026

**Ten counted merges, and a change of course.** The owner stopped the hunt for rare cases and asked for a usable
prototype first. By the evening every published state had a total for retired homeowners' most common gap, children
got their usual credits, and the owner had picked a new page from two working prototypes.

The window starts after part 7 (December 25, 00:34 UTC) and ends at retro start, December 26 at 02:50 UTC. It
excludes the Markdown-only #1224 and #1228. Session end triggered this retro.

## Dispatch and approval

A = `gpt-6.3-astra`, O = `claude-opus-5-6`, N = `gemini-4-neon`. RC = request changes, OK = approve. Review counts come
from the verdicts on each PR and include short checks of a fix. Tokens are Codex totals for coding, fixes and reviews.
They are unknown for the earlier PRs, apart from single jobs in the dispatch log.

| Merged PR | Verdicts | What the extra rounds fixed | Tokens |
| --- | --- | --- | --- |
| #1200 New Jersey | RC ×2, OK | One unneeded question ($11.31) stayed by the owner's exception | Unknown |
| #1205 data snapshot test | RC ×3, OK | A new hole in each round until it was rebuilt at 441–453 lines instead of 1,082 | Unknown |
| #1209 Colorado city fees | RC, OK | Acceptance edits that the brief had not allowed | Unknown |
| #1206 page answers by person | RC ×6 | Answers moved to the wrong person. A list of 20 references found the rest | Unknown |
| #1214 results for the new page | RC ×3, OK | An unfinished part was shown as final, three times | Unknown |
| #1164 assumed answers | RC ×4, OK | A "No" outlived the spouse who gave it | Unknown |
| #1215 Oregon city taxes | RC ×3, OK | A search over possible answers was slow (2.5 s) and missed cases | Unknown |
| #1223 page split by country | RC ×2, OK | A saved household was lost because of an extra the brief had asked for | Unknown |
| #1229 retired homeowners | RC ×2, OK | Assumptions that changed a result but weren't shown | 1.17M |
| #1231 children's credits | RC ×3, OK | Rare dependents opened unanswered state questions | 1.20M |

Full CI on the final heads took 10.4 to 17.1 minutes, median 14.2, against the ten-minute cap (#946). #1214 was the
slowest. Part 7's figure and the slowest job by median were not collected again, which is a gap in this retro.

## What changed for a visitor

| Launch comparisons without a total, of 1,500 outside DC | Count |
| --- | --- |
| Before #1229 | 447 |
| After #1229 | 256 |
| #1233, not merged yet | 0 |

Before that, #1164 took the count from 541 to 463 of 1,530, DC included, by its own measure.

A retired couple with a $30,000 pension and a California home went from 2 totals to 47. A couple earning $100,000 with
children of 4 and 8 had been shown $4,400 too much tax in Texas and $5,382 too much in California (#1230). The Canadian
visit fell from 2.41 MB to 0.47 MB compressed.

## What we learned

- **Look at the page before choosing work.** Three ordinary households, tried in a few minutes, had 49, 46 and 2 totals.
  That said more about launch than weeks of findings by state. The children's credits error had been live and nobody
  had filed it. A prototype's screenshot showed it.
- **Scope by the ordinary case.** #1231 took three rejections because its first version covered every dependent.
  Limiting it to the filer's own children ended the chain. #1221 was closed for the same pattern in New York.
- **Derive a note from the calculator's own use of an assumption.** #1229's notes copied the calculator's conditions
  and missed a case in each round.
- **Sweep before review.** The first review pair on #1233 found gaps by hand that a sweep of 600 households in 50 states
  would have shown. After the fix that sweep passed 30,050 of 30,050. The next reviewer's own sweep still lacked 65 of
  15,000, all with care costs or joint benefits, which the first sweep had left out. A sweep needs every ordinary input.
- **Don't ask for more than the screen needs.** Extra points in my briefs caused all of #1214's blockers and the lost
  household in #1223.
- **Two prototypes were worth it.** Each model found real faults in the other's page, among them two households' totals
  on screen at once. Both scored 6 of 10 on a phone before fixes. The owner chose in one look.
- **A stated limit protects the machine.** With five agents and one heavy process each, load stayed below 6.

## Proposed process changes

This pull request includes all three changes for the owner to review and merge.

1. **Read instructions in stages.** The two root files shrank from 15,124 characters to 10,561.
   Agents read each procedure when they need it. The dispatch guide holds the detailed wait and logging rules.
2. **Test assumed answers before review.** On #1233 a second sweep found 65 missing totals in 15,000 comparisons.
   The [coder](../agents/coder.md#before-review) now runs random ordinary households with every ordinary input
   through all 50 states and reports each exception. This replaces the list of everyone who could give an answer.
3. **Keep paired reviews independent.** The first two reviewers on #1233 found gaps. Keep both posted verdicts
   but drop the experiment record for routine pairs now that both use Astra. Actual experiments still have records.
   A tax logic fix needs a fresh reviewer. The [final fix exception](../agents/merge.md#merge-queue) covers only
   exact replays and changes confined to tests that weaken nothing.

## Open at the end

- #1233, every state shows a total. Its last review found five faults, among them couples on Social Security.
- #1211, the new page, on branch `us/1211-new-page`.
- After launch: #1192, #1198, #1201, #1213, #1217, #1219, #1222, #1232 and the parked PRs #1197, #1204, #1216 and #1220.

Written by the orchestrator (`claude-opus-5-6`).
