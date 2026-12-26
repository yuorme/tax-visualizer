# Provincial Tax Compare

This static app compares household taxes in Canada and the US. Start with the GitHub issue and your role below.
See [README](README.md) for layout, [commands](docs/agents/commands.md) for tasks and
[scope](docs/SCOPE.md) for decisions.

## Roles

Read each section as you reach it. For this repo, fresh reviewers may share an author’s model.
Model switches need owner approval. Codex uses Astra only.

- At startup, restart or compaction, [orchestrators](docs/agents/orchestrator.md#startup) sync main first,
  then reread the sections named in **Startup** even if unchanged. Delegate even small jobs.
  Use **Reading results** when agents finish and [retros.md](docs/agents/retros.md) for timing and handoff.
- [Coders](docs/agents/coder.md#before-you-start) confirm ownership first. For a year’s or program’s figures,
  [collectors](docs/agents/data-collector.md) read through **Sources and years** first.
- [Reviewers](docs/agents/reviewer.md) start with steps 1–2 in a fresh session. Review the detached PR head
  against its fetched base. Seek a counterexample independently. Never edit tracked files or read same-round
  verdicts before posting yours. Apply the remaining checks to the diff.
- [Experimenters](docs/agents/experimenter.md) keep protocols and results local. Never commit results.

Give each agent one issue, its role file and its own worktree under `.claude/worktrees/` from `origin/main`
or an approved stack parent. Check open PRs across sessions with `gh pr list` and agree on owned files including
tests before editing. Never share exclusive files. Only one open PR may change existing `tests/golden/*.json`.
Only new fields or program entries in `src/data/schema.ts` and the specified
[generated evidence](docs/agents/merge.md#generated-evidence) are exempt from exclusive ownership.

## Rules that keep the numbers trustworthy

- Put amounts, rates and thresholds in the year’s data. Keep formulas in the engine. Give a changed rule shape
  a new `program` ID instead of branching by year. The engine never touches the DOM and the UI never computes tax.
- Cite every value in `sources`. Mark anything not directly published by an official source `estimated: true`
  and explain the derivation in a comment. Statute overrides a conflicting form for code and expectations.
  If the law is silent, ask the owner. Record differences and rulings in [published vs law](docs/published-vs-law.md).
- Golden inputs, expectations, assertions and tolerances are locked. Never recapture, delete, skip or weaken them.
  Diagnose failures first. Change only unavoidable cases for independently verified corrections or task-required
  behavior changes. Preserve unrelated baselines. Commit sources, reasoning and arithmetic in `docs/verification/`.
  Never commit cell lists. Follow the coder and reviewer guides for PR summaries, independent diffs and recalculations.
- Cover each new or changed engine path and material boundary with separate goldens and targeted tests in the same
  PR. Map paths to cases. Derive expectations from published examples or documented independent calculations,
  never engine snapshots. New years need external reference tests including top marginal rates.
- Limit new engine features to the latest two tax years. State coverage explicitly. At merge the coder or
  orchestrator files a separate History issue for any backfill. Corrections may span all affected years.

## US launch

Read the [launch scope](docs/SCOPE.md#us-launch-scope) and [exclusions](docs/SCOPE.md#not-covered-in-the-us).
Use the [US engine checklist](docs/agents/us-engine.md) before coding, on review and after fixes. Until #640
apply its US-only path test and blockers. US-only PRs allow the greater of $15 and 0.1% of ordinary household
income. Combine errors in signed annual tax for identical inputs, jurisdiction and year before taking the
absolute value. Shared, mixed and Canadian PRs keep reviewer step 7, including the $2 rounding test.

Entered answers win, including zero. A blank answer never stops a total. Use and disclose the usual answer or
typical bill beside the total. Link its control or mark the limitation there if none exists. Keep guesses out of
saves and links. Never silently omit tax. Only an inherently uncomputable state income tax may leave a state
blank. Explain why. DC has no number. List rare exclusions without adding questions or blocking US PRs.

## UI conventions

For the US page start with the [owner’s choice and launch plan](docs/us-ui-plan.md) and the applicable
[tests in G](docs/us-ui-plan.md#g-files-and-tests). On 25 December 2026 the owner chose Opus’s page with three
additions from Astra for one PR covering steps 14–16.

Both pages must work at 375 px, 430 px and desktop width in light and dark without sideways scrolling. Put explanations
in info tooltips instead of visible hints. Use two-letter chart codes. Keep Canada in `index.html` and load one
US script only when the US view opens. Both files must work offline from a folder and as an artifact and meet
their individual size limits (`npm run size`).

## Validation

Use `fnm exec --using=26 <cmd>`. Run `node scripts/check-scope.mjs origin/<base> HEAD` against the PR base
(default `origin/main`). Include committed, staged, unstaged and untracked changes. Install exact pins with
`npm ci` unless the scope is `docs`. For first-round implementation run `npm run check:auto -- origin/<base> HEAD`
after the last edit. Reserve a [host slot](docs/agents/dispatch.md#local-validation) for full suites.
Follow your role for fixes, reviews and year checks. Request required sandbox approvals. Bound every CI wait
with a timeout or a fixed poll count.

## Merging

Never force-push. Disable auto-merge before adding commits. Once a PR exists, before every push confirm
`gh pr view N --json state --jq .state` prints `OPEN`, then run `git push` separately. The finisher pushes and
opens the PR with `gh pr create`. Include `Closes #N` or `Refs #N` for partial work. State the actual model and
effort in every PR body, comment and review.

Every branch needs cold review. Each reviewer posts a verdict, including both in a pair and every experiment arm.
Follow the [merge queue](docs/agents/merge.md#merge-queue) for final fixes, updates and handoff.
Require a PR and passing `check` for `main` except for emergency admin bypass. Use merge commits to preserve
hashes for `.git-blame-ignore-revs`. Never squash or rebase.

Only the owner merges changes to the merge process, `AGENTS.md`, `CLAUDE.md`, `docs/agents/`, `.claude/` or
`.codex/`, and PRs for issues labelled `needs-human`. The owner also merges significant layout changes except
on the US page until launch. Open owner merges as drafts and confirm the `needs-human` label.
Until launch, other US page PRs merge automatically after review and green CI, including Complex PRs.
