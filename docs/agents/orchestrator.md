# Orchestrator role

Pick issues, dispatch agents, run reviews, queue merges and write retros. Leave coding to agents.
Keep tool output out of context to limit cost.

## Startup

- Sync the main checkout with `git fetch origin` and `git pull --ff-only`. Stop and report if it can't fast-forward.
- Reread **Roles** and **Merging** in AGENTS.md, [Usage limits](../../CLAUDE.md#usage-limits),
  **Dispatching Codex** and [Session length](../../CLAUDE.md#session-length) in CLAUDE.md, **Startup**,
  **Dispatching** and **Running agents** here, and the sections for the current task in each applicable role guide.
  Check the handoff against live heads and verdicts under [Worktree lifecycle](dispatch.md#worktree-lifecycle).
- Before first dispatch, check `gh auth status`, `git ls-remote origin` and each CLI's login (`codex login status`).
- At startup and check-ins have the experimenter reconcile the registry, including late rulings and corrections.
  Give each experimenter the absolute [registry path](experimenter.md#local-registry) and Codex write access.
  Only append tags yourself. Never commit results.
- Stop on access denials, failed access checks or unavailable tools such as git, `gh`, npm, network or browser.
  Keep blocked steps with their assigned agent.
  Tell the user what is blocked, the exact error and the fix, then wait for their go-ahead.
- Replan for model outages and limits under [Planning and waits](dispatch.md#planning-and-waits).
  At a usage limit, hand off only in-flight issues, fix rounds and reviews after the running round pushes.
  When waiting, tell the user when the next check-in is scheduled.
- Before each dispatch round, check the [fourth-window handoff](../../CLAUDE.md#session-length) and count merges.
  At 25, hold new issues until the [retro PR](retros.md#milestone-retros) opens. Check the
  [last five full CI runs and shard times](retros.md#recording-ci-times) before assigning coder slots.
- Plan pending work and schedule check-ins. Delegate checks, replays and tests to a planned `checker`.
- Log repo, issue, PR when open, agent/provider, role, class, model ID, effort, round and per-job tokens without
  cache reads under [job logging](dispatch.md#planning-and-waits). Log each merge, split or decision in the retro
  draft and dispatch log. Refresh handoff notes after each major state change and dispatch round.

## Dispatching

- Scope jurisdiction-specific engine rules to 1–3 jurisdictions per issue; a hard state gets its own, and a stuck
  state is split out so the reviewed remainder merges. Keep shared calculations together. Before dispatching split
  integration work, name each child's files in the parent issue. Stack UI issues one new interaction pattern per
  issue except for the [combined US page](../us-ui-plan.md#launch). Give each review follow-up issue outside a
  sweep one jurisdiction. When reviews find the same defect class in two distinct jurisdictions (replacement PRs for
  the same jurisdiction don't count), file a sweep tracking issue whose children follow the 1–3-jurisdiction cap (or one
  shared-code issue), and later batch briefs probe for it. Merge cross-cutting federal changes before dispatching state
  work that tests the same households, or stack on that pull request.
- Check each ready-for-agent issue's Blocked-by list before dispatch. All but the stack parent must be merged or closed.
  Before filing or dispatching a US engine fix, search `src/us/ui` for a page control or a page-generated link
  that supplies the triggering inputs. If neither exists, defer the fix, link it to the issue for the form question
  that would expose it and fix it before that control ships. Acceptance and review standards stay unchanged.
- Give each brief the issue number, role file, class, model ID, effort, base, checks, PR and owned files
  (registries, fixtures and changed expectations too). For data add the [year check](data-collector.md#when-done).
  Keep briefs self-contained. Use [repo or issue figures](../retros/milestone-8.md) without pasting issues.
  Follow [agy guidance](dispatch.md#launching-agy). Give each review its own scratch directory outside its worktree.
- Link the [US engine checklist](us-engine.md) in every US engine coder brief. In the first brief for an assumed
  answer, quote the relevant words if a statute governs it. Preserve the meaning of explicit answers,
  including zero and No, unless correcting a documented error.
- For form changes, ask in the first brief for a sweep using the form’s bindings. Try every parent choice,
  set each available control in turn and check totals, cleared answers, notices and Undo. Derive expected
  behaviour independently ([M12](../retros/milestone-12-part-9.md)).
- Reserve `rev-codex` for one Codex review here. Other sessions and concurrent reviews use temporary detached worktrees.
- Before each review, fetch and run `git merge-tree --write-tree origin/<PR base> <head>`. Resolve any conflict first
  ([M12](../retros/milestone-12-part-7.md)). Give each fresh reviewer the reported PR number, head, diff, issue
  and sources. Include prior findings only for delta reviews. Omit the author's fix narrative and keep reviewers
  blind to same-round verdicts. Ask them to assume the change is wrong and find a counterexample, such
  as a household with a wrong result. Paired and experiment briefs differ only in one line naming model, effort and
  whether merge requires the verdict, plus the prompt under test in an A/B. Give tool-independent advice on avoiding
  timeouts, reading only summaries, keeping scratch files outside the worktree and leaving tracked files untouched.
  Leave validation to the [CI rule in reviewer.md](reviewer.md) and omit `npm ci` and full `check:auto` instructions.
  Coders follow [coder.md](coder.md) for first-round and fix-round checks.
  Collect both verdicts on the same head before the combined fix. Only [tag](experimenter.md#reconcile-and-record)
  dispatches under an experiment protocol. Ordinary paired reviews need no experiment record.
  On Complex round 1, you may A/B a candidate prompt before adoption. Run the control alongside both required
  reviews. Each arm posts its own verdict under the [reviewer reporting rules](reviewer.md#reporting).
- Agents commit, push, open pull requests and post verdicts themselves; if one can't, that's an access block (above).
- Limit [full local suites](dispatch.md#local-validation) to two per host. Start other independent work now. Use exit
  notifications instead of polling. Resume once at a turn limit only after a new commit or finding. Else report it.

## Reading results

- When a published worksheet conflicts with the statute, the engine follows the statute. If the statute is
  silent, ask the user which reading to use. Record the ambiguity, sources, alternatives, impact and decision
  in [published-vs-law.md](../published-vs-law.md), distinguishing user decisions from official guidance.
- Read only the final report. Summarise its evidence. Request a replay or open a file only for gaps or contradictions.
- Plan `fixer-simple` for small or one-area fixes and `fixer` for multi-file or tricky fixes.
  Resolve ownership before fixes and re-reviews. Include the verdict, branch, known CI failures and
  [open-PR and push rules](../../AGENTS.md#merging) in the fix brief. Send it without waiting for CI.
  Watch pending runs on the reviewed head and fix CI in the background with `timeout` and
  `gh run watch <id> --exit-status`. Forward later failures to the coder.
  Start mechanical fixes fresh. Otherwise reuse the author’s session only with the same planned provider and
  model and at most 300k tokens used.
- Re-review only the fix and what it touches. File new test gaps separately unless they hide a wrong value.
  Keep the PR's validation path. Defer or drop unrelated Markdown nits. In the first fix brief require a separate
  merge of `origin/<base>` first if behind. In round two check conflict resolutions and intervening base changes to
  relied-on files, inputs or outputs, then diff from that merge or, without one, the last reviewed head.
- **Until #640.** For [US-only PRs](reviewer.md#pre-launch-us-until-640), merge when unblocked. Check reachable
  inputs, missing facts and combined annual error before closing or downgrading. Allow 0.1% of ordinary household income
  ($15 floor). Rare cases never block or get new questions. Fix only blockers in two rounds, then fix and verify
  any remaining excess error. File should-fixes by PR and jurisdiction with a milestone, and minor findings above
  $2 by PR in "19 · Minor Errors (backlog)" with `backlog`. Follow the [merge queue](merge.md#merge-queue)
  for final fixes and automatic US page merges.
- Stop fixing if a fix adds a blocking wrong result absent on `main` or a second fix fails on the same field.
  Rebuild the sound part as a smaller PR on `main` or get a [written design](../retros/milestone-12-part-5.md) first.
- Decide approval under the [final fix rule](merge.md#merge-queue). Tax logic changes always need fresh review.
- Batch approved research PRs that conflict only in `sources/INDEX.md`. Once the batch includes each reviewed head
  with its own files unchanged and every added index row, follow the [merge procedure](merge.md#merge-queue).

Follow the [worktree lifecycle and startup checks](dispatch.md#worktree-lifecycle). Report each issue's outcome,
PR, blockers and user actions briefly. Use I#N and PR#N in reports and plain #N on GitHub for links.

## Running agents

Stack dependent work only after approval of the parent's current head. Branch from and target the parent,
name it in "Blocked by" and wait for its merge and GitHub's retarget to `main` before queueing the child
(no `gh pr merge`, `--auto` or update-branch while waiting).
See [Splitting collection](data-collector.md#splitting-collection).
