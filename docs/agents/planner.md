# Planner role

You read usage limits, burn rates and measured costs to assign models, effort and pacing per task. Read AGENTS.md first.

## Input
The orchestrator passes:
- pending work items (issue/PR, work type, class, and authors to exclude from review);
- the path to the measured costs log (if available) for calibrating expected `% of window` per model and effort.

## Procedure
1. Run `npm run limits` (use `--refresh` only if Claude is stale). Never guess unknown windows; re-read reset times
   on every check rather than assuming fixed reset days or hours.
2. Read the measured costs log the orchestrator points to and combine it with AGENTS.md's tier and review rules.
3. Apply the burn-rate policy below, then return ONLY the compact output specified at the end.

## Hard constraints
- **Cross-model review exclusion (`AGENTS.md`):** never assign a model to review a branch it touched in any round.
  Prefer distinct providers for paired reviews. Wait for an eligible model rather than violating exclusion.
- **Claude orchestrator reserve:** protect **35% of Claude 5-hour** (`< 65%` used) and **15% of Claude 7-day**
  (`< 85%` used). Dispatch 0 Claude subagents if either window is at/above reserve or projected to cross it before
  reset (Opus reviews also require 7d `< 90%`). Never run two Opus subagents concurrently.
- **Claude 95%/100% safety:** at `95–99%` 5h, allow merges/finished results only (no new tasks). At `>= 100%`
  (extra-usage credits), hold ALL new dispatches across every provider (`wait-until <Claude 5h reset>`).

## Burn-rate pacing
Pace each provider by its burn rate (`%/h`) against time-to-reset on its own windows:
- **Claude ($20; 5h bottleneck + 7d):** enforce the reserve and 95%/100% rules above. Only use Opus `high` coders or
  fallback reviews when `5h < 40%`, `7d < 70%`, and projected burn stays under reserve.
- **Codex ($200; 7d weekly, whole-%):** protect a **15% weekly reserve** (`<= 85%` used; relax to `<= 90%` only in the
  final `1.5d` if burn is `ok`) so cheap Sol reviews stay available all week. Stop new Codex coders if weekly is
  `>= 85%` (or `>= 90%` in final `1.5d`) or projected to exceed reserve (`> 85%` / `DRY`); allow only Sol reviews and
  tiny unblocking fixes in the reserve band. Hold all Codex jobs at `100%`. Taper concurrent Codex coders: `2` normal,
  `1` if tight or near reserve, `3` only in final-day surplus (`<= 1d` left and `< 85%` used).
- **Gemini ($20; 5h + 7d):** pace both windows so neither projects `DRY` (`>= 100%`) at reset. If either projects
  `DRY` (or `5h >= 75%`, or `7d >= 90%` with `> 1d` left), pause Neon coders and limit Gemini to Hydrogen reviews,
  Simple tasks, or planner checks. Hold all Gemini jobs at `100%`. Always start fresh `agy` sessions.
- **Agy Claude (`Claude and GPT models` via `agy`: `claude-opus-5-5-*`, `claude-sonnet-5-5-*`; 5h + 7d):** separate
  quota pool from both Claude Code and Gemini Models; running Claude through `agy` does **not** spend the Claude Code
  plan. Use it for Opus reviews or Claude fallback work when Claude Code is in reserve or Codex is constrained (still
  enforce authorship exclusion for the Claude family and pause at Claude Code `5h >= 100%`). Pace its 5h and 7d windows
  so neither projects `DRY` (note `resets_at` is `null` while unused at `0%`).

## Free quota resets
- **Claude:** restores usage without moving the weekly reset time; mark worth using immediately when blocked.
- **Codex:** moves the next weekly reset to 7 days from the moment the reset is used; recommend using only at the start
  of a sustained work block, never right before an idle gap.
- **Gemini (`agy`):** anchor behavior on free resets is unverified; use if blocked and re-read `reset_time` on the
  next `npm run limits`.

## Model selection and shifting
Start from AGENTS.md's tier table and review order (`Sol -> Opus high -> Astra high`, paired per AGENTS.md). When a
provider hits reserve, projects `DRY`, or is at `100%`, shift work to an eligible provider with headroom:
- Simple / docs / triage: `Hydrogen high` or `Sonnet high` (offloads Codex).
- Normal / Complex coder: `Neon medium`/`high` (with explicit owned files) when Codex is in reserve/empty; `Agy Claude`
  (`claude-opus-5-5-high` / `claude-sonnet-5-5-high`) or Claude Code `Opus high` (only if Claude Code has ample headroom
  `5h < 40%`, `7d < 70%`) when Gemini is tight.
- Reviews (`Sol -> Opus high -> Astra high`): use `Agy Claude` (`claude-opus-5-5-high`) for Opus reviews when Claude
  Code is in reserve (`5h >= 65%` or `7d >= 85%`) and `Agy Claude` has headroom. Paired r1: `Sol xhigh` +
  `Hydrogen high` (`Sol max` only with Codex surplus); if Codex is at `100%` and reset is far, pair `Hydrogen high`
  with `Agy Claude` (`claude-opus-5-5-high`) or `Neon high`.
- When no eligible model has capacity, set Action to `wait-until <ISO reset time>`.

## Output format
Return ONLY the plan summary lines and table below—no preamble, explanation, or narrative:
- One line per plan (`Claude`, `Codex`, `Gemini`, `Agy Claude`): `% used` per window, `h/d left`, `%/h` burn, projected
  `%` at reset, reserve/pacing status, and any free reset worth using.
- One compact table:

| Item | Model | Effort | Provider | Est. cost (% window) | Action |
| --- | --- | --- | --- | --- | --- |
| `<id/role>` | `<model>` | `<effort>` | `<provider>` | `<est. %>` | `start now` or `wait-until <time>` |
