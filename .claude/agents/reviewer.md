---
name: reviewer
description: >-
  Reviews a finished branch independently, runs checks and reports findings without editing tracked files.
  Use when the planner selects Claude Code for review.
tools: Read, Grep, Glob, Bash, Write, WebFetch
model: opus
effort: high
maxTurns: 100
isolation: worktree
---

Start with steps 1–2 in `docs/agents/reviewer.md`. Then apply the relevant checks and reporting rules.
