# Toolchain

- **Node 26** (Active LTS from Oct 2026, supported to Apr 2029), pinned by major in `.node-version`; CI reads the
  same file. `.npmrc` sets `engine-strict`, so the wrong Node fails `npm ci` instead of warning. Locally, fnm
  switches versions on `cd`. In agent shells, run commands as `fnm exec --using=26 <cmd>` (sandboxes refuse
  `eval "$(fnm env)"`) — the system `node` on this machine is v16.
- **Dependencies are pinned exactly** in `package.json` and `package-lock.json` is committed. Install with
  `npm ci`; use `npm install -E <pkg>@<version>` only to add or upgrade, and commit the lockfile with it.
  `@types/node` tracks the Node major.
- **npm 11 runs install scripts only for packages listed in `allowScripts`** (esbuild, fsevents), keyed by
  version. After upgrading one of them, run `npm install-scripts approve <pkg>` (or the install warns), then
  `npm install-scripts prune` to drop the old version's entry.
- **TypeScript (7) only typechecks.** `tsx` and esbuild strip types without checking them, so a compiler upgrade
  can't change the built page. Upgrades that touch output (esbuild, zod, yaml) should leave `dist/index.html`
  byte-identical, or explain why not.
- **Biome formats and lints** `src/`, `tests/` and `scripts/` (2 spaces, 120 columns; it doesn't format HTML or
  YAML, but does lint `index.html`). Run `npm run format` before committing. The whole codebase was reformatted in
  one commit listed in `.git-blame-ignore-revs`; run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once
  so `git blame` skips it.
- **New lint findings** (Biome minor releases add recommended rules, and warnings fail CI): fix the code if the rule
  makes sense here. If a few lines need the flagged pattern on purpose, suppress it for those lines with a comment
  saying why (`biome-ignore`, as in `tests/e2e/smoke.mjs`). Switch a rule off in `biome.json` only if it never
  fits this codebase.
- **zod 4 rejects `Infinity` in `z.number()`.** Bracket limits use `.inf` in YAML, so the schema allows
  `z.literal(Infinity)` explicitly.
- Python is fine for verification and analysis tooling; the engine stays TypeScript.
- **Claude usage readings need an interactive Claude Code session open** with the status line enabled. Its status
  line writes `~/.claude/rate-limits.json`, which `npm run limits` and the usage guard read. In
  `~/.claude/statusline.sh`, replace the quoted filter in the rate-limits `jq` command with the contents of
  [statusline-rate-limits.jq](../scripts/statusline-rate-limits.jq). Keep the existing `src` and `old` arguments.
  Each window stays unknown until the status line receives a fresh reading for it with a future reset.
- Upgrade on a dedicated branch, not mid-feature. Move to the next Node major when it reaches Active LTS (each
  October; from v27 every major becomes LTS).
