# Milestone 4 retro: History

19 issues closed between November 27 and 29, 2026: the 13 back-fills that brought every 2025–2026 feature to 2019–2024,
plus 6 defects found along the way. One orchestrator session ran it, alongside the Milestone 3 session until that
milestone closed. Tokens are each Codex session's `tokens used` total, including cached input. They come from the
dispatch log kept during the milestone, with no reconstruction.

## How the work ran

- **Research first, then implementation.** While another session held the goldens slot, 56 research-only passes (one
  issue and one jurisdiction each) produced reviewed notes with ready-to-paste YAML and the rule-shape differences
  from 2025. Implementation then copied the notes. Most implementation pull requests changed no existing golden.
- **One agent per jurisdiction across all six years**, at the user's request (2026-11-27). Coders ran Codex Sol
  `xhigh` and reviewers Codex Astra `high`. Every branch got its own review. The Simple #291 review ran Claude
  Sonnet `high`, per the tier table.
- **Concurrency:** 3 Codex sessions at once, raised to 5 on November 28.
- **The user's scope decision**, option (c) on November 28: model the federal one-time OAS and GIS payments, and show
  a notice for the provincial and other temporary payments.

## Per issue

Runs and tokens include research, implementation, fixes and every review for the issue. Rounds are the most review
rounds any single pull request needed.

| Issue | Pull requests | Codex runs | Tokens (M) | Rounds | What the extra rounds fixed |
| --- | --- | ---: | ---: | ---: | --- |
| #236 fuel tax | #243–#257, #283 | 32 | 4.57 | 1 | |
| #241, #182 claimants | #267, #271–#276, #289 | 16 | 2.38 | 1 | Implementation stopped twice to widen scope |
| #237 self-employment | #264, #265, #308 | 8 | 1.25 | 2 | Missing golden for explicit-zero profit (mutation survived) |
| #239 retirement payroll | #268, #269, #318 | 10 | 2.08 | 2 | Research: R-9 s.9 deemed age; then a lint line |
| #240 Health Services Fund | #266, #332 | 5 | 0.73 | 1 | |
| #238 childcare | #277–#280, #282, #333 | 11 | 1.69 | 1 | |
| #196 age and pension credits | 17 research PRs, #334 | 35 | 5.98 | 2 | Research: QC taper discrepancy note |
| #199 OAS | #284, #335 | 6 | 1.32 | 2 | History hid the option (c) notice in a tooltip |
| #258 pension splitting | #336 | 2 | 0.46 | 1 | |
| #203 GIS and Allowance | #286, #337 | 5 | 1.22 | 1 | |
| #220 supplements | (in #196's research), #338 | 5 | 1.67 | 2 | PEI notice, NL child cases (mutation survived) |
| #232 relief 2025 | #330 | 3 | 0.84 | 1 | Stopped once: Halifax's uncapped exemption |
| #310 relief 2019–2024 | 9 research, #326, #327, #339 | 32 | 5.84 | 2 | MB, ON notes; lint, co-op selector |
| #287 2023 BPA minimum | #297 | 3 | 0.39 | 1 | |
| #291 PE coverage note | #307 | 2 | 0.07 | 1 | |
| #300 NB LISB reporting | #303 | 2 | 0.23 | 1 | |
| #317 OSHPTG minimum | #323 | 4 | 0.45 | 2 | Missing pre-rounding boundary (mutation survived) |
| #321, #328 NS rebate | #329, #331 | 7 | 0.78 | 2 | Unsupported zero-tax exclusion removed |

Totals: about 189 Codex runs and 32.0M tokens. Sol accounts for 22.9M of that, and Astra for 9.1M. Research used
10.8M, reviews 9.1M, implementation 11.5M, and batch merges 0.6M.

## Defects

- **Found after merge:** none in Milestone 4's merged work so far.
- **Found in shipped 2025–2026 results by the research:** #300 (NB LISB counted as income), #317 (Ontario's $25
  minimum), #321 (three NS rebate gaps) and #287 (2023 BPA, $1). All are fixed. #270 (the QPP election timing) is
  open in the backlog.

## Time lost

- **The goldens slot:** the Milestone 3 pull requests #242 and #263 held it for most of November 27–28. History
  research filled the wait.
- **Shared source-index conflicts:** every research branch appends rows to the same
  `docs/verification/<year>/sources/INDEX.md`. 8 batch merges were needed. One dropped 13 BC rows, which a scripted
  check caught before merge.
- **Orchestrator errors:**
  - #310's AB pass researched a jurisdiction with no program (0.20M tokens).
  - A brief cited a rate that belonged to another program; the coder caught it.
  - A research batch pull request closed #310 early, and it had to be reopened.

## Proposed process changes

1. **Small fixes go to a fresh session.** Resuming the author's session for a review fix reloads its whole context:
   16 resumes cost 5.6M tokens, 17% of the milestone. For example, a one-line Markdown rewrap on #318 cost 286k, and
   the #335 notice fix cost 542k. Fixes that need no memory of the work (wrapping, citations, wording, index rows) go
   to a fresh Codex Sol session at `medium`. This replaces the always-resume rule in `docs/agents/orchestrator.md`.
2. **The coder's report quotes the final check.** Two pull requests (#318, #339) reported `npm run check` passing and
   then failed lint on a note edited afterwards. The existing "checks ran after your last edit" bullet now requires
   the report to give the final run's result.
3. **Verified batch merges.** Approved research pull requests that conflict only in `INDEX.md` merge as one batch.
   Before queueing, confirm three things: each reviewed head is in the batch, each pull request's own files are
   byte-identical to that head, and every added index row is present. This writes down what 8 batches did, and the
   check is what caught the dropped rows.
