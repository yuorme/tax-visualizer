---
name: orchestrator
description: Run this repo's issue work as orchestrator - pick ready issues, dispatch Codex and Claude agents, run reviews, queue merges and write retros. Use when the user asks to orchestrate, work the backlog or a milestone, or dispatch agents for issues here.
---

Read `docs/agents/orchestrator.md` and follow it: it is the orchestrator role definition, shared with Codex.
Claude-specific dispatch commands are in `CLAUDE.md` under "Dispatching Codex".

## When Claude's usage limit is near

The status line saves Claude's limits to `~/.claude/rate-limits.json`. The `five_hour` and `seven_day` windows
carry `used_percentage` and `resets_at` (epoch seconds). A refresh with rate-limit data drops expired cached
windows. Check the file before each dispatch and fix round, and treat a window as current only while its
`resets_at` is in the future.

A turn can be cut off when the limit is reached. Claude Code's built-in automatic continue handles limit hits
in supported interactive sessions. When you pause proactively, arm a resume before doing anything else once
the current five-hour window reaches 90%. Start a background Bash command (`run_in_background`) that exits
after the reset, for example

```bash
r=$(jq '.five_hour.resets_at // 0' ~/.claude/rate-limits.json)
until [ "$(date +%s)" -ge $((r + 60)) ]; do
  sleep 60
done
```

Keep the Claude session open so the exit notification can start a new turn. Then re-read the file, check what
finished while you were paused, and continue from the queue. Tell the user when you expect to resume. Codex
agents keep running through a Claude pause, and their completions can also wake the session. Arm only one wait
at a time.

## When Codex's weekly limit is near

Codex writes `rate_limits` into its session logs, `~/.codex/sessions/**/rollout-*.jsonl`. The weekly window is
the `primary` or `secondary` entry with `window_minutes == 10080`. This prints its `used_percent` and `resets_at`
(epoch seconds) from the newest log that has one, the way `~/.claude/statusline.sh` reads it:

```bash
for f in $(ls -t ~/.codex/sessions/*/*/*/rollout-*.jsonl | head -20); do
  w=$(grep '"rate_limits"' "$f" | tail -1 | jq -r '[.. | objects | select(has("rate_limits")) | .rate_limits
    | .primary, .secondary | select(. != null and .window_minutes == 10080)] | first // empty
    | "\(.used_percent) \(.resets_at)"')
  [ -n "$w" ] && { echo "$w"; break; }
done
```

Check it before each Codex dispatch. When a Codex run reports its usage limit, or the window reaches 95%, stop
dispatching new Codex work. Claude only finishes in-flight issues, their fix rounds and reviews; no new issue
starts until the reset. A Strong review never steps down (AGENTS.md). Arm one background wait, as above, that
exits 60 s after the weekly `resets_at`, tell the user when you expect to resume, then re-check and continue
from the queue. The wait may run for days and needs the Claude session open; if it closes, the next
`/orchestrator` session checks the limit on start.
