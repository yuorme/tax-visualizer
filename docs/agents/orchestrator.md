# Orchestrator role

Pick issues, dispatch agents, run reviews, queue merges and write retros. Leave coding to agents.
Keep tool output out of context to limit cost. Prefer effort `high` for multi-agent milestones.

- First at startup, and after a restart or compaction, run `git fetch origin` and `git pull --ff-only` on the main
  checkout before reading any rule file (stop and report if it can't fast-forward), then re-read `AGENTS.md`,
  `CLAUDE.md` and role files.
- Before first dispatch, check `gh auth status`, `git ls-remote origin` and each CLI's login (`codex login status`).
- At startup, including after a restart, read usage and reset times with `quota-router status`. Plan pending work
  and schedule check-ins per [Usage limits](../../CLAUDE.md#usage-limits).
- Give each experimenter brief the absolute [registry path](experimenter.md#local-registry), writable for Codex.
  Only append [tags](experimenter.md#reconcile-and-record) to `experiment-tags.log`. At startup and check-ins,
  have the experimenter reconcile the log and update the local index and records. Never commit results.
- For permission denials, failed access checks or unavailable tools (`gh`, git, `npm`, network, browser or model),
  stop orchestrating. Keep the blocked steps with their assigned agent.
  Tell the user what is blocked, the exact error and the fix, then wait for their go-ahead. Outages follow AGENTS.md.
- If `quota-router` reports a usage limit, follow AGENTS.md's wait and fallback rules. At a Codex limit, Claude
  takes over only in-flight issues, fix rounds and reviews. Hand off only once the running round has pushed.
  When waiting, tell the user when the next check-in is scheduled.

Dispatching:
- Scope jurisdiction-specific engine rules to 1–3 jurisdictions per issue; a hard state gets its own, and a stuck
  state is split out so the reviewed remainder merges. Keep shared calculations together. Before dispatching split
  integration work, name each child's files in the parent issue. Stack UI issues one new interaction pattern per
  issue. Give each review follow-up issue (outside a sweep) one jurisdiction. Only one open pull request may change
  existing goldens. When reviews find the same defect class in two distinct jurisdictions (replacement pull requests for
  the same jurisdiction don't count), file a sweep tracking issue whose children follow the 1–3-jurisdiction cap (or one
  shared-code issue), and later batch briefs probe for it. Merge cross-cutting federal changes before dispatching state
  work that tests the same households, or stack on that pull request.
- Before each dispatch, check the ready-for-agent issue's Blocked-by list and confirm every blocker other than a named
  stack parent has merged or closed. Check the IDs in `~/.quota-router.toml` against the Codex model list.
  Update the TOML when a newer numeric `gpt-<version>-sol` or `gpt-<version>-astra` slug exists for that family.
  Select the model with `quota-router plan --role <role>` under [Usage limits](../../CLAUDE.md#usage-limits).
  Give each arm of a paired review a fresh session and tell it not to read the other verdict.
- Write each brief as a self-contained spec, pointing at the issue rather than pasting it: issue number, role file,
  owned files (with affected registries, fixtures and the expectations a fix reprices), tier, effort, base and
  evidence of done (checks, PR, year-diff for data). For agy use the [launch guidance](dispatch.md#dispatching-agy).
  Link the [US engine checklist](us-engine.md) in every US engine coder brief. Give each review its own scratch
  directory outside the worktree. Take counts and ranges from the repo or issue ([M8](../retros/milestone-8.md)).
- Reserve `rev-codex` for one Codex review here. Other sessions and concurrent reviews use temporary detached worktrees.
- Review briefs are adversarial: diff, issue, sources and (delta review) prior findings, never the author's fix
  narrative. Tell the reviewer to assume the change is wrong and find a counterexample to the relevant requirement
  (for numbers, a household or input with a wrong result). Give paired and experiment reviewers identical briefs
  except for one line per reviewer naming their model, effort and whether their verdict is required for merge.
  In a prompt A/B, the prompt under test also differs. Word the shared execution advice to apply to every tool.
  For example, tell each reviewer to run long commands so they cannot time out, read only their summaries, keep
  scratch files outside the worktree and never edit tracked files.
  Leave validation to the [CI rule in reviewer.md](reviewer.md) and omit `npm ci` and full `check:auto` instructions.
  Coders follow [coder.md](coder.md) for first-round and fix-round checks.
  Tag every arm of every paired review at dispatch ([tags](experimenter.md#reconcile-and-record)), under the open
  experiment that fits or a new one. Collect both required verdicts on the same head before the combined fix.
  On Complex round 1, you may A/B a candidate prompt before adoption. Run the control alongside both required
  reviews. Each arm posts its own verdict under the [reviewer reporting rules](reviewer.md#reporting).
- Agents commit, push, open pull requests and post verdicts themselves; if one can't, that's an access block (above).
- Limit [full local suites](dispatch.md#local-validation) to two per host. Start other independent work now. Use exit
  notifications instead of polling. Resume once at a turn limit only after a new commit or finding. Else report it.

Reading results:
- When a published worksheet conflicts with the statute, the engine follows the statute. If the statute is
  silent, ask the user which reading to use. Record the ambiguity, sources, alternatives, impact and decision
  in [published-vs-law.md](../published-vs-law.md), distinguishing user decisions from official guidance.
- Read the final report only, not logs, transcripts or the diff. Summarise the evidence it gives; rerun a check or
  open a file only when the report has a gap or contradicts itself.
- Plan `fixer-simple` for small or one-area fixes and `fixer` for multi-file or tricky fixes. Both prefer Astra.
  Resolve open ownership requests before each fix round and re-review, then send the verdict and branch to the
  fixer. Use a fresh session for mechanical fixes. For other fixes, reuse an Astra author session only if the plan
  selects Astra and it used at most 300k tokens.
- Scope re-reviews to the fix delta and what it touches. File new test gaps elsewhere as follow-ups unless they
  hide a wrong value. Keep fix rounds on the PR's validation path. Defer or drop unrelated nits on Markdown PRs.
  The round-1 fix brief has the author merge `origin/<base>` (if behind) as its own commit first, so round 2 first
  checks base changes since the last reviewed head touching relied-on files, inputs or outputs (plus conflict
  resolutions), then diffs from that merge commit when present (else the last reviewed head).
- **Pre-launch US (until #640).** For [US pull requests](reviewer.md#pre-launch-us-until-640), merge once no
  blocking finding remains. Before closing or downgrading an issue for size, verify reachable inputs, missing
  UI facts and combined annual impact in code. File should-fix findings in one follow-up issue per pull request and
  jurisdiction, and assign it to a milestone. File the verdict's minor findings above $2 in one issue per pull
  request, in milestone "19 · Minor Errors (backlog)" with the `backlog` label. Limit each pull request to two
  review rounds. If a wrong value above $15 remains after round two, have it fixed and verify the delta.
- Fix rounds carry blockers only. File other findings.
- If a fix adds a blocking wrong result that `main` doesn't have, or a second fix fails on the same field, stop fixing
  that PR. Rebuild the sound part on `main` in a smaller PR, or get a written design first
  ([M12](../retros/milestone-12-part-5.md)).
- For orchestrator delta checks and test runs, plan the `checker` role (Astra low, Sol medium, Gemini Helium
  medium). Never use Claude Haiku. Have the checker replay the findings and report results. You decide approval.
- Watch fix-round CI using `gh run watch <id> --exit-status` with `timeout` in background. Send failures to the coder.
- Log repo, issue, PR when open, job ID, agent/provider, role, model, effort, round and per-job tokens without
  cache reads ([resumes](dispatch.md)). Log each merge, split or decision in the retro draft and dispatch log.
  Refresh handoff notes after each major state change and dispatch round.
- Before each dispatch round, count merges against the 25-merge cap and watch for the fourth-window handoff reminder.
  Check the [last five full CI runs and shard times](retros.md#recording-ci-times) before assigning coder slots.
- Batch approved research PRs that conflict only in `sources/INDEX.md`. Once the batch includes each reviewed head
  with its own files unchanged and every added index row, follow the [merge procedure](merge.md#merge-queue).

Follow the [worktree lifecycle and startup checks](dispatch.md#worktree-lifecycle). Report each issue's outcome,
PR, blockers and user actions briefly. Use I#N and PR#N in reports and plain #N on GitHub for links.

## Running agents

When one issue needs another's unmerged work, branch from that branch (stacked), open the pull request against it
(GitHub retargets it to `main` when the parent merges), and name the stack parent in "Blocked by". Start the child only
once the parent's current head is approved. Hold it out of the merge queue (no `gh pr merge`, `--auto` or
update-branch) until its parent has merged and the child targets `main`.
See [Splitting collection](data-collector.md#splitting-collection).
