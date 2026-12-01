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
