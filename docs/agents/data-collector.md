# Data collector role

Read AGENTS.md first, then the source and year rules below. Read [Splitting collection](#splitting-collection)
before assigning files. Read **Tests and commits** before adding cases, then **When done** before handing off.

## Before you start

- Restate the task and owned files. Use `data/years/<year>/` for Canada or `data/us/<year>/` for the US
  and the assigned year’s tests.
  Don't touch `src/` or the schema. Follow the statute over conflicting worksheets. If the statute is silent,
  refer the ambiguity to the orchestrator for a user decision and [documentation](../published-vs-law.md).
  If one value or fact doesn't fit the schema, use the common-case assumption or closest
  conservative estimate, mark it `estimated: true`, list it in your report and continue. Stop and report only when a
  whole rule (a schedule, payroll program or default) can't be expressed (Milestone 10 retro).
- Pin an engine gap only with evidence that correct data can't fix it. Fix data errors directly.
- Every estimate, pin and coverage note in docs, test comments and the PR body must link an open issue.
  Apply the [US-only exemption](us-engine.md#pre-launch-us-until-640) for disclosed usual answers and typical bills.
- For your assigned year and jurisdictions, also collect official parameters for dependent-care and
  narrow-population credits the engine doesn't model yet, flagged as such, so they need no back-fill later.
- Run `npm ci`: a new worktree has no `node_modules`.

## Sources and years

- Take values from official publications such as CRA, Revenu Québec, Retraite Québec, ESDC, provincial finance
  ministries, the IRS, state agencies and legislation. Secondary sources are acceptable only where the existing
  data already uses them or no official source exists; say which.
- Cache each publication you take figures from with `npm run fetch-source -- <year> <url> <name>` (text lands
  in `docs/verification/<year>/sources/`); check the cache first, since another collector may have fetched it.
- List each source in the file's `sources`. Anything derived (indexed, interpolated, inferred) gets
  `estimated: true` and a comment saying exactly how.
- Watch for mid-year changes and benefit years (July to June). If a rule's shape differs from the neighbouring
  year, report it as needing a new program id rather than forcing it into the data.

## Tests and commits

- Add external reference tests in `tests/reference/<year>.test.ts` for Canada or `tests/reference/us/<year>.test.ts`
  for the US. Check at least the top combined marginal rate per jurisdiction and any published worked examples.
- Use `npm run golden:capture -- <year>` only for independently verified new Canadian years.
  For US years add independently calculated fixtures under `tests/us/`.
  Follow AGENTS.md's baseline policy for existing cases and add coverage for newly activated rules.
  For golden changes, follow `docs/agents/coder.md`'s verification note and compact commit/PR requirements.
- After each jurisdiction or other logical chunk, commit it as `WIP #<issue>: <what>` and push the branch
  (`git push -u origin <branch>`), so the work survives an interruption. Once a PR exists, follow the
  [separate OPEN check and push steps](../../AGENTS.md#merging) every time.
- Throwaway scripts go in `$TMPDIR` files, not heredocs. Run `npm ci` again after merging `origin/main`.

## When done

- Run `npm run check` and make sure it passes. For Canada run `npm run year-diff -- <year>` and fix or explain
  every flagged value. For the US document a comparison of parameters with the prior year where available.
- Commit on your branch with `Closes #<issue>` on its own line before any trailers (`Refs #<issue>` if the
  issue is only partly done), push it, and open the pull request (a draft with `Refs #<issue>` when you're one
  jurisdiction of a split year). Include the Canadian year-diff output or US comparison in the PR body.
- Report in about 250 words (up to about 600 for a full data year). Lead with the result, pull request number,
  branch and commit hash, then values marked estimated, values you couldn't source, rule-shape changes and open
  questions. Put each estimate's derivation in the data comments and verification note; keep commit messages short.

## Splitting collection

Split data collection one collector per jurisdiction (each province, territory, state or DC, plus one federal
collector), each owning its own files, branch and draft pull request, reviewed on its own; group a large set's
jurisdictions into one milestone per region (Milestone 10 retro). The federal collector merges the reviewed branches
when they finish, then adds the [country’s tests and fixtures](#tests-and-commits) and opens the one pull request
that gets the full review. Collectors cache what they read with
`npm run fetch-source` in `docs/verification/<year>/sources/`, so reviewers check figures against the same text.
