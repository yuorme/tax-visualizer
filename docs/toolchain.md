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
- **`npm run limits` refreshes Claude usage with a headless Haiku probe.** When orchestrating alone, it
  refreshes unknown readings or readings older than ten minutes. With Claude subagents active, it refreshes
  every five minutes below 50% five-hour usage, every three minutes from 50% to below 80%, and every two minutes
  at 80% or above or when five-hour usage is unknown. Add `-- --refresh` to force a probe. The probe needs
  an authenticated `claude` on PATH, times out after 60 seconds, and costs about $0.004. CI and tests skip live probes.
- **Set the active count with `npm run limits -- --claude-agents 2`.** Set it to `0` when the agents finish.
  `CLAUDE_AGENTS_ACTIVE=2` also works with the command and the usage guard. The flag takes precedence over the
  environment value on the same invocation. Either input records a new count in `~/.claude/rate-limits-agents.json`.
  Commands use the latest recorded count, and it expires after 60 minutes.
- **Run `npm run limits:watch &` to watch in the background.** It picks up recorded count changes, prints
  one line per refresh with the time, both windows, and the next interval, and exits on SIGINT or SIGTERM.
  The guard starts due probes in the background. Automatic refreshes from the command, guard, and watcher
  share a cooldown with a two-minute minimum. The guard warns when the cached five-hour reading is overdue.
- **The reader selects the newest reading for each window.** Probes save observations under
  `~/.claude/rate-limits-readings/`, and the interactive status line writes `~/.claude/rate-limits.json`.
  A reading needs a future reset and fresh file and window timestamps. The status-line setup uses
  [statusline-rate-limits.jq](../scripts/statusline-rate-limits.jq) as the quoted filter in the rate-limits
  `jq` command in `~/.claude/statusline.sh`. Keep the existing `src` and `old` arguments.
- Upgrade on a dedicated branch, not mid-feature. Move to the next Node major when it reaches Active LTS (each
  October; from v27 every major becomes LTS).
