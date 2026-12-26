# Commands

The pure TypeScript engine uses YAML in `data/years/<year>/`. The build writes the static app
to `dist/index.html` and the US view to `dist/us-<hash>.js`, with no server or database. See README.md for layout and
`docs/agents/` for role files.

- `npm run check:auto` — selects the PR's check under [Validation](../../AGENTS.md#validation).
- `npm run check:us` and `npm run check:ca` — full lint, typecheck, build and inventory with country-specific
  Node tests. Both run cross-country tests. Canada also runs browser smoke.
  Local US checks skip browser specs. CI runs them.
- `npm run check` — full suite for shared changes.
- `npm run format` — apply Biome's formatting and safe lint fixes. `npm run lint` also fails Markdown prose lines
  over 120 characters.
- `npm test` — data validation, golden results, published reference values (Node's built-in test runner). Runs
  every `tests/**/*.test.ts`; reference tests are one file per year in `tests/reference/<year>.test.ts`.
- `npm run golden:capture -- <year>` — capture one year's `tests/golden/<year>.json` from the engine. Refuses to
  overwrite without `--force`; never touches other years.
- `npm run compare -- <git-ref>` — build the page at a ref and at the working tree, walk both through the smoke
  steps at 375, 430 and desktop width in light and dark, and diff visible text and control state.
- `npm run preview [-- <PR#|branch>]` — build a PR, ref or this checkout; open it at 375, 430, desktop, dark and light.
- `year-diff`, `fetch-source`, `worktree:cleanup`, `golden:capture-legacy` and the rest: README.md's table.
