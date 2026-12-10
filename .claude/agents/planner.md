---
name: planner
description: >-
  Reads usage limits, burn rates and measured costs to assign models, effort and start/wait times per task.
  Runs on Haiku (Sonnet when Haiku is unavailable) when `plan.planner` is `claude`; otherwise the orchestrator
  applies the plan directly.
tools: Read, Grep, Glob, Bash
model: haiku
effort: medium
maxTurns: 30
---

Read `docs/agents/planner.md` and follow it: it is your role definition, shared across agents.
