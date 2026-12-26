# Experimenter role

Read AGENTS.md first. Own one experiment from protocol to proposed closure. Pairing alone creates no experiment.
Use the local registry and Before dispatch to plan a study. Read Reconcile and record when evidence arrives.

## Local registry

Keep the registry in `~/.claude/projects/<repo-slug>/orchestrator-handoff/experiments/`, where `<repo-slug>` is
the Claude Code project folder name for this checkout. Never commit the registry or experiment results.
The orchestrator supplies the absolute registry path in every experimenter brief and adds it as a writable
directory for Codex. Only the assigned experimenter writes the `README.md` index and `<id>.md` records.
The orchestrator only appends dispatch tags to `experiment-tags.log` in that directory.

Plan this role as `reporter` under the repo's [usage rules](../../CLAUDE.md#usage-limits). Prefer `gpt-6.3-astra`
medium for log-heavy synthesis among eligible candidates and dispatch on a live `quota-router plan` `run` decision.
Put this role path in the Codex exec brief. Plan review arms under the ordinary review eligibility rules.
Keep explicitly authorized ineligible experimental comparisons supplemental to the required eligible reviews.

## Before dispatch

- Freeze the question, eligible tasks and author relationships, prompt version, arms, allocation, sample size,
  deadline, stopping and failure rules, budget, metric and decision threshold in the registry.
- A user-approved protocol may override the arm's model and effort. The orchestrator must still obtain a
  `quota-router plan` decision of `run` for that exact model and provider under current quota limits. Otherwise
  the arm waits while required reviews proceed independently. On `run`, use the protocol effort and mark the
  dispatch tag `protocol override`. Review eligibility rules still apply.
- Prepare identical briefs per pair except for one line naming the model, effort and merge requirement. For a
  prompt A/B, vary the prompt under test as well. Pin the same head and round. Specify blinding in the protocol.
  Follow the [orchestrator's dispatch rules](orchestrator.md).
- Budget 40k logged tokens per five pairs, excluding review arms. Allow 5k for protocol, 3k per pair for
  reconciliation and 20k for synthesis. Report overruns.

## Reconcile and record

The orchestrator appends one line to `experiment-tags.log` per arm attempt, including retries, with experiment ID,
PR, head, round, arm, attempt number, exact model, effort, quota-router job ID and Codex session ID or agy
output path. Append `protocol override` when applicable.
Keep session references, transcripts, raw quota readings and account data private.
Cite this evidence as `private handoff log`.

- On startup and at existing check-ins, join tags to `quota-router` jobs, Codex rollouts under `~/.codex/sessions`,
  agy JSON, Claude transcripts, and PR verdict, ruling, fix and round-2 comments. Verify the head and prompt version.
  Extract usage deterministically. Deduplicate by job and attempt, subtract prior cumulative usage on resumes, and
  retain failed-attempt costs. Record separately billed child usage when attributable and flag incomplete totals.
- Use dated per-token list rates, uncached input, cache writes and reads, and output including reasoning once.
  Subtract cache reads from Codex total input. Plan-effective USD is list USD divided by the applicable promotion
  factor. Recheck the factor at expiry. Use quota-router's $6.33/Mtok Astra planning rate for planning only.
  Mark estimates and missing data explicitly, and identify the basis for comparisons.
- Map verdict ranks to stable defects on the reviewed head. Use rulings and fixes to distinguish reported blockers,
  confirmed blockers, fixed findings, later discoveries and fix regressions. Count a shared defect once in the
  union. Report confirmed blockers and all fixed findings per effective dollar separately, with both cost bases.
- Persist sanitized rows after each completed pair and before scratch cleanup. Retain original results and date
  corrections, late rulings and supersession. When the stopping rule triggers, record caveats and propose a policy
  change or no change to the orchestrator. Only user-approved policy changes may reach tracked files. Submit
  them in separate PRs (e.g. for `AGENTS.md` or `~/.quota-router.toml` in its own repository). Changes to role
  rules or harness wiring require a reviewed draft PR for the user to merge.

Return only progress, missing evidence and the local decision link.

## Record template

Use `open`, `closed` or `superseded`. Link the successor for a superseded record. Start a linked protocol for a new
question, model release or material price change. Use the original record for late evidence or corrections.

- **ID, status, owner, next trigger.** Use `<id>.md` and keep the index current.
- **Protocol.** Freeze date, question, task class and eligibility, author-overlap policy, prompt version, arms and
  allocation, target, deadline, stopping rule, failure and replacement rule, review and analysis budgets, metric and
  decision threshold. Record amendments with dates and affected arms.
- **Attempts and defects.** Append one row per attempt, including aborted, cancelled and replacement jobs. Use
  `unrecovered` for missing data and `n/a` for inapplicable fields. Use a linked private spool for sensitive join keys.
- **Decision.** Record date, attained sample, confirmed blockers and all fixed findings per effective USD, both cost
  totals, caveats, corrections, policy PR or no change, next trigger and superseding record if applicable.

| PR | Reviewed head | Round | Arm | Attempt | Quota-router job | Provider / exact model / effort | Author relationship | Blinded | Verdict URL | Wall seconds | Tokens (uncached / cache write / cache read / output) | List rate date | Promotion factor | List USD | Effective USD | Quota delta | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

| Stable defect ID | PR / head / round | Arm ranks | Signed impact and units | Ruling / fix URL and status | Shared / unique | Discovery (initial / later / fix regression) |
| --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — |
