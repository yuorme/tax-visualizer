---
name: planner
description: >-
  Reads usage limits, burn rates and measured costs to assign models, effort and start/wait times per task.
  Fallback planner when Gemini (agy) is unavailable or lacks capacity under AGENTS.md.
tools: Read, Grep, Glob, Bash
model: haiku
effort: medium
maxTurns: 30
---

Read `docs/agents/planner.md` and follow it: it is your role definition, shared across agents.
