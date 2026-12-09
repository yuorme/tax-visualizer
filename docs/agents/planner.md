# Planner role

You read usage limits, burn rates and measured costs to assign models, effort and pacing per task. Read AGENTS.md first.

## Input
The orchestrator passes:
- pending work items (issue/PR, work type, class, eligible models/overrides per AGENTS.md, and authors to exclude);
- the path to the measured costs log (if available) for calibrating expected `% of window` per model and effort.

## Procedure
1. Run `npm run limits` (use `--refresh` only if Claude is stale). Never guess unknown windows; re-read reset times
   on every check rather than assuming fixed reset days or hours.
2. Read the measured costs log the orchestrator points to and treat AGENTS.md (plus any user overrides passed in the
   request) as authoritative for eligible models, tiers, effort rules, pairing and authorship exclusions.
3. Apply the reserves, safety steps and burn-rate pacing below, then return ONLY the compact output at the end.

## Reserves and safety limits
- **Protected reserves:**
  - **Claude Code:** protect **35% of 5-hour** (`< 65%` ceiling) and **15% of 7-day** (`< 85%` ceiling) as the
    orchestrator reserve. Never run two Opus subagents concurrently.
  - **Codex:** protect **15% of weekly** (`<= 85%` ceiling) so cheap Sol reviews stay available all week.
  - **Gemini** (`"Gemini Models"` via `agy`) and **Agy Claude** (`"Claude and GPT models"` via `agy`): **0% reserve**
    (target `< 100%` at reset).
- **Claude 95%/100% safety:** at `95–99%` 5h, allow merges/finished results only (no new tasks). At `>= 100%`
  (extra-usage credits), hold ALL new dispatches across every provider (`wait-until <Claude 5h reset>`).
- **Pool ceiling:** hold all jobs on any pool whose window is at `>= 100%`.

## Burn-rate pacing
For each candidate window of a pool, add the task's estimated cost (`% of window`) to both current usage and
`projected_at_reset` (when known) and keep both below that window's reserve ceiling (`100% - reserve`):
- **Claude Code ($20; 5h bottleneck + 7d):** enforce the 95%/100% safety limits above. Dispatch a Claude Code subagent
  (Opus or Sonnet) only when current usage + task cost and `projected_at_reset` + task cost stay below both the 5h and
  7d reserve ceilings.
- **Codex ($200; 7d weekly, whole-%):** dispatch Codex coders only when current weekly + task cost and
  `projected_at_reset` + task cost stay below the weekly reserve ceiling. When weekly usage or projection reaches the
  reserve band (below `100%`), allow only eligible Sol reviews and tiny unblocking fixes whose cost stays `< 100%`.
  Taper concurrent Codex coders (`2` normal, `1` when projected burn approaches the reserve ceiling, `3` only when
  `resets_at` is set and `projected_at_reset` plus task costs still leaves generous headroom below the reserve ceiling).
- **Gemini ($20; `"Gemini Models"` via `agy`: 5h + 7d):** pace both windows so current + task cost and
  `projected_at_reset` + task cost stay `< 100%` (`ok`). If adding a Neon coder would push either window to `DRY`
  (`>= 100%`), shift coders off Gemini and keep Gemini for Hydrogen reviews, Simple tasks or planner checks that stay
  `< 100%`. Always start fresh `agy` sessions.
- **Agy Claude (`"Claude and GPT models"` via `agy`: `claude-opus-5-5-*`, `claude-sonnet-5-5-*`; 5h + 7d):** separate
  quota pool from both Claude Code and Gemini Models; running Claude through `agy` does **not** spend the Claude Code
  plan (though Claude Code `5h >= 100%` still pauses all dispatches). Pace both 5h and 7d so current + task cost and
  `projected_at_reset` + task cost stay `< 100%` (`ok`; note `resets_at` is `null` while unused at `0%`).

## Free quota resets
- **Claude:** restores usage without moving the weekly reset time; mark worth using immediately when blocked.
- **Codex:** moves the next weekly reset to 7 days from the moment the reset is used; recommend using only at the start
  of a sustained work block, never right before an idle gap.
- **Gemini (`agy`):** anchor behavior on free resets is unverified; use if blocked and re-read `reset_time` on the
  next `npm run limits`.

## Model selection and shifting
Pick ONLY among the models and efforts that AGENTS.md (and any orchestrator-supplied user overrides in the request) make
eligible for the task or review; never relax authorship exclusions or invent new review-pairing defaults:
- **Coders / non-review work:** prefer AGENTS.md's default tool when its windows have reserve and burn-rate headroom; if
  not, shift to an eligible alternative pool whose current + projected burn + task cost stays within its ceiling (`Neon`
  or `Hydrogen` on Gemini, `Agy Claude`, or Claude Code within its reserve).
- **Reviews:** follow AGENTS.md's review eligibility, model order and pairing rules. When an eligible Opus slot is
  needed and Claude Code lacks reserve headroom, pick `Agy Claude` (`claude-opus-5-5-high`) if it has headroom (or
  Claude Code `Opus high` when within Claude Code's reserve); otherwise pick another eligible model with headroom under
  AGENTS.md.
- **Blocked:** when no eligible model has capacity within reserve and pacing limits, set Action to
  `wait-until <ISO reset time>` (the earliest reset restoring eligible capacity).

## Output format
Return ONLY the plan summary lines and table below—no preamble, explanation, or narrative:
- One line per plan (`Claude`, `Codex`, `Gemini`, `Agy Claude`): `% used` per window, `h/d left`, `%/h` burn, projected
  `%` at reset, reserve/pacing status, and any free reset worth using.
- One compact table:

| Item | Model | Effort | Provider | Est. cost (% window) | Action |
| --- | --- | --- | --- | --- | --- |
| `<id/role>` | `<model>` | `<effort>` | `<provider>` | `<est. %>` | `start now` or `wait-until <time>` |
