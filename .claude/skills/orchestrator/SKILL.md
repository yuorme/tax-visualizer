---
name: orchestrator
description: Run this repo's issue work as orchestrator - pick ready issues, dispatch Codex and Claude agents, run reviews, queue merges and write retros. Use when the user asks to orchestrate, work the backlog or a milestone, or dispatch agents for issues here.
---

Read `docs/agents/orchestrator.md` and follow it: it is the orchestrator role definition, shared with Codex.
Claude-specific dispatch commands are in `CLAUDE.md` under "Dispatching Codex".

## When Claude's usage limit is near

The status line saves Claude's limits to `~/.claude/rate-limits.json`. The `five_hour` and `seven_day` windows
carry `used_percentage` and `resets_at` (epoch seconds). A refresh with rate-limit data drops expired cached
windows. Check the file before each dispatch and fix round. Use a reading only while its `resets_at` is in the
future. An expired window has reset to 0%.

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

Keep the Claude session open so the exit notification can start a new turn. On wake, re-read the file and re-arm
only if the five-hour window is still live and at or above 90%. Otherwise, check what finished and resume the
queue. Tell the user when you expect to resume. Codex agents keep running through a Claude pause, and their
completions can also wake the session. Arm only one wait at a time.

## When Codex's weekly limit is near

Codex writes `rate_limits` into `~/.codex/sessions/**/rollout-*.jsonl`. Among the 20 most recently modified logs,
use the latest valid weekly record (`window_minutes == 10080`) in the first log that has one. This command prints
`used_percent` and `resets_at` (epoch seconds) for a live window. An expired or missing reading counts as 0%.

```bash
ls -t "$HOME"/.codex/sessions/*/*/*/rollout-*.jsonl | head -20 | (
  while IFS= read -r f; do
    w=$(grep -F '"rate_limits"' "$f" | jq -Rnr '
      reduce (inputs | fromjson? | .. | objects | .rate_limits? | .primary?, .secondary?
        | objects | select(.window_minutes == 10080)
        | select((.used_percent | type) == "number" and (.resets_at | type) == "number")) as $window
        (null; $window)
      | if . == null then empty elif .resets_at > now then "\(.used_percent) \(.resets_at)" else "0" end')
    if [ -n "$w" ]; then printf '%s\n' "$w"; exit; fi
  done
  printf '0\n'
)
```

Check before each Codex dispatch. When a Codex run reports its usage limit or the live weekly window reaches 95%,
pause new Codex dispatches. While paused, Claude works only on in-flight issues and their fix rounds and reviews.
A Strong review never steps down (AGENTS.md). For a live window, arm one background wait that exits 60 s after
`resets_at` and tell the user when you expect to resume. On wake, re-read and re-arm only if a live weekly window
is at or above 95%. Otherwise, resume the queue. Keep the Claude session open for the wait. If it closes, check
the limit at the start of the next `/orchestrator` session.
