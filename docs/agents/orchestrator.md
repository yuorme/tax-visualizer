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
- Check each ready-for-agent issue's Blocked-by list before dispatch. All but the stack parent must be merged or closed.
  Before filing or dispatching a US engine fix, search `src/us/ui` for a page control or a page-generated link
  that supplies the triggering inputs. If neither exists, defer the fix, link it to the issue for the form question
  that would expose it and fix it before that control ships. Acceptance and review standards stay unchanged.
  Update `~/.quota-router.toml` to the Codex list's newest numeric `gpt-<version>-sol` and `gpt-<version>-astra` IDs.
  Run `quota-router plan --role <role>` per [Usage limits](../../CLAUDE.md#usage-limits).
  Give each arm of a paired review a fresh session and tell it not to read the other verdict.
- Write each brief as a self-contained spec, pointing at the issue rather than pasting it: issue number, role file,
  owned files (with affected registries, fixtures and the expectations a fix reprices), tier, effort, base and
  evidence of done (checks, PR, year-diff for data). For agy use the [launch guidance](dispatch.md#dispatching-agy).
  Link the [US engine checklist](us-engine.md) in every US engine coder brief. Give each review its own scratch
  directory outside the worktree. Take counts and ranges from the repo or issue ([M8](../retros/milestone-8.md)).
- Reserve `rev-codex` for one Codex review here. Other sessions and concurrent reviews use temporary detached worktrees.
- Before each review, fetch and run `git merge-tree --write-tree origin/<PR base> <head>`. Resolve any conflict first
  ([M12](../retros/milestone-12-part-7.md)). Give reviewers the diff, issue, sources and prior findings for delta
  reviews. Omit the author's fix narrative. Ask them to assume the change is wrong and find a counterexample, such
  as a household with a wrong result. Paired and experiment briefs differ only in one line naming model, effort and
  whether merge requires the verdict, plus the prompt under test in an A/B. Give tool-independent advice on avoiding
  timeouts, reading only summaries, keeping scratch files outside the worktree and leaving tracked files untouched.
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
  Resolve ownership before fixes and re-reviews. Send the fixer the verdict and branch. Mechanical fixes start
  fresh. Otherwise reuse an Astra author only if planned for Astra and the session used at most 300k tokens.
- Re-review only the fix and what it touches. File new test gaps separately unless they hide a wrong value.
  Keep the PR's validation path. Defer or drop unrelated Markdown nits. In the first fix brief require a separate
  merge of `origin/<base>` first if behind. In round two check conflict resolutions and intervening base changes to
  relied-on files, inputs or outputs, then diff from that merge or, without one, the last reviewed head.
- **Pre-launch US (until #640).** For [US pull requests](reviewer.md#pre-launch-us-until-640), merge once no
  blocking finding remains. Before closing or downgrading an issue for size, verify reachable inputs, missing
  UI facts and combined annual impact in code. File should-fix findings in one follow-up issue per pull request and
  jurisdiction, and assign it to a milestone. File the verdict's minor findings above $2 in one issue per pull
  request, in milestone "19 · Minor Errors (backlog)" with the `backlog` label. Limit each pull request to two
  review rounds. If a wrong value above $15 remains after round two, have it fixed and verify the delta.
  Include only blockers in fix rounds; file other findings.
- Stop fixing if a fix adds a blocking wrong result absent on `main` or a second fix fails on the same field.
  Rebuild the sound part as a smaller PR on `main` or get a [written design](../retros/milestone-12-part-5.md) first.
- Plan `checker` (Astra low, Sol medium, Gemini Helium medium, never Claude Haiku) for delta checks and tests.
  Have it replay findings and report results. You decide approval.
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

Stack dependent work only after approval of the parent's current head. Branch from and target the parent,
name it in "Blocked by" and wait for its merge and GitHub's retarget to `main` before queueing the child
(no `gh pr merge`, `--auto` or update-branch while waiting).
See [Splitting collection](data-collector.md#splitting-collection).
