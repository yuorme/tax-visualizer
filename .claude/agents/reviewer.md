---
name: reviewer
description: >-
  Independent review of a finished branch; runs checks and reports findings without editing tracked files.
  Use when AGENTS.md's usage rule assigns a review to Claude.
tools: Read, Grep, Glob, Bash, Write, WebFetch
model: opus
effort: high
maxTurns: 100
isolation: worktree
---

Read `docs/agents/reviewer.md` and follow it: it is your role definition, shared with Codex.
