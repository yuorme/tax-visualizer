# Milestone 13 retro, part 1 · December 15–16, 2026

One orchestration session merged **18 PRs** across the regional milestones, including nine senior and blind
batches for #696. Indiana (#883) was still in its first fix at the handoff. The other work covered dependent
care, repayments, Wyoming relief, test coverage and CI. An investigation of #761 (Neon medium, 97k) found
the issue superseded and closed it without a PR.

**The second review still found blockers on 15 of 16 PRs (94%).** All nine merged senior batches needed another
fix and an orchestrator check. In seven (#851, #853, #855, #863, #874, #875, #880), reviewers still found a
withheld total that was known or within the $15 limit. A test for a missing answer needs to check both outcomes.
For example, Connecticut could lose $500 by assuming zero, while Michigan could give an answer despite a $9 range.

## Dispatch log

Figures in thousands of tokens, rounded independently. A = `gpt-6.3-astra`, S = `gpt-6.2-sol`,
O = `claude-opus-5-5`, G = `gemini-4-neon`. Efforts m, h and x mean medium, high and xhigh.
N = Normal, E = Normal engine, S in the class column = Simple. A dash in the issue column means a session decision.
Reviews show round one (+ joins a blind pair), then round two after the slash. D means a final fix and a passing
Opus 5.5 orchestrator delta check after two change requests, counted as two rounds. Only #846's delta header
specifies effort (medium). Delta tokens weren't logged. A numbered approval without D came from the reviewer.

| PR | Issue | Class | Author | Fixes and merges | Reviewers | Rounds | check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #846 | #833 | N | Am ~59 | Am ~55+43 | Sh ~181 / ~178–257 | 2D | 11:33 |
| #851 | #849 | E | Ah ~370 | Ah ~365+196, Am 39 | Sx+Sh ~959 / Sh 314 | 2D | 13:41 |
| #853 | #850 | E | Ah ~332 | Ah 406 | Sx+Sh ~762 / Sh 263 | 2D | 13:20 |
| #855 | #852 | E | Ah 376 | Ah 454 | Sx 312+Sh 318 / Sh 349 | 2D | 10:45 |
| #863 | #856 | E | Ah 398 | Ah 633 | Sx 263+Sh 283 / Sh 266 | 2D | 13:16 |
| #864 | #858 | E | Ah 400 | Ah 332+294, Am 35 | Sx 284+Sh 367 / Sh 199 | 2D | 16:34 |
| #867 | #793 | S | Oh ~206 | Am 86 | Sh 158 / Sh 119 | 2D | 11:36 |
| #868 | #790 | E | Oh ~271 | Ah 436+254 | Sx 208+Ah 143 / Sh 213 | 2D | 13:59 |
| #869 | — | S | Sh 29 | Sh 37 | Am 22 / Am 14 | 2 | docs |
| #871 | #798 | S | Gm 560 | Am 90 → Ah +89 | Sh 137 / Sh 155 | 2D | 13:06 |
| #872 | — | N | Sx 116 | — | Am 37 | 1 | 15:16 |
| #873 | #768, #786 | S | Gm 229 | — | Sh 71 | 1 | 16:54 |
| #874 | #857 | E | Ah 277 | Ah 302+177 | Sx 230+Sh 202 / Sh 171 | 2D | 14:08 |
| #875 | #870 | E | Ah 434 | Am 40, Ah 396 | Sx 213+Sh 263 / Sh 208 | 2D | 15:40 |
| #877 | #800 | N | Gm 517 | Am 74 → Ah +48 | Sh 137 / Sh 121 | 2D | 13:59 |
| #878 | #859 | E | Ah 356 | Ah 353 | Sx 166+Sh 186 / Sh 145 | 2D | 18:28 |
| #879 | #693 | E | Ah 331 | Ah 429 | Sx 187+Sh 189 / Sh 185 | 2D | 19:06 |
| #880 | #860 | E | Ah 352 | Ah 415 | Sx 229+Sh 187 / Sh 179 | 2D | 14:46 |
| #883 | #882 | E | Ah 304 | Ah ≥126 | Sx 189+Sh 170 | 1 open | 14:31* |

The dispatch list joins job IDs to router totals. Count the last cumulative reading once per session, including
resumes across rounds. Separate fix sessions add together. The two effort switches show incremental tokens.
Provider counts differ in cache accounting. No extra cache reads were added. Opus counts come from the draft.
Earlier jobs lack PR keys. Tildes on #846, #851 and #853 indicate likely matches by role, commit and verdict
times, including pooled pairs whose individual efforts cannot be assigned totals reliably. #846 round two had
two overlapping candidates (178k or 257k). #855's author matches the handoff. *#883 is a snapshot at
`6c68b849`, excluded from merged statistics.

- **Median tokens per session** using only named jobs on merged PRs with router totals were 356,100 for
  authors (11), 294,217 for fixes including merge and completion jobs (21), and 188,815 for reviewers (39).
  These measure dispatch cost within each role. A resumed fix can include two rounds.
- **Median two rounds**, 34 rounds across 18 merges (1.89 per PR). #872 and #873 passed immediately.
  #869 was the only round-two approval. The other 15 reached approval through a delta check.
- **Round-one cost** for nine fully logged pairs was 4.23M tokens total, median 431k per PR, versus 562k
  total for six singles, median 104k (4.1×). Pairs handled larger changes and three ran before #869.
  Ten of eleven merged pairs used two Sol efforts, so these numbers cannot isolate model diversity or show
  what a second reviewer alone prevented.

## What the extra rounds fixed

The left column describes the work that led to re-review. The right gives examples of what remained after it.

| PR | After round one | After round two |
| --- | --- | --- |
| #846 | Pin standalone discovery and guard against replay | Catch npm hooks, skipped shards and duplicate paths |
| #851 | KY combined filing, LA gross income, OK disability | KY IRA allocation, LA filed income, OK 538-H/S gaps |
| #853 | HI deduction AGI and deafness certification | Count each spouse's presence and restore claimable totals |
| #855 | NE bill year and age test | KS veteran route and assessments, NE $12.16 range and double deduction |
| #863 | DE mixed pensions, MD renter relief and SALT | Restore $0 and Jan 1 totals, MD prior income and subsidy |
| #864 | NY/PA mixed pensions | NY disability EIC, IT-221 and IT-214, Philadelphia wage tax |
| #867 | Bound legacy care payments and exclude ineligible care | Unsorted payments and spouse deemed earnings |
| #868 | Preserve determined state totals on repayments | WI tax, NE and railroad totals, IL basis, joint validation |
| #869 | Refer to coder checks so fix pushes stay targeted | Approved |
| #871 | WY joint repayments and shared refund guard | 85% bound, filed interest, combined uncertainty |
| #874 | VA premiums and disability, WV survivor and age rules | VA losses, dependent and funeral costs, WV known tax |
| #875 | MI renter ceiling and shared expectations | OH spouse-specific election and MI $9 range |
| #877 | SC student-month addback and needless gaps | Reject stale months and bound missing student status |
| #878 | CT prior grants after buying and survivor relief | Blank grant vs zero and RI dependent under one month |
| #879 | Filed care vs saved expenses, NE/NM controls | DC/NE stale claims, PA credit, LA/MD narrow ranges |
| #880 | NJ basis, disability, prior relief and exempt rent | Worksheet H, Freeze, rental blank, line 20a, two totals |

#872 kept US browser tests in CI. #873 added the $1 bill and sibling aggregation tests. Both passed round one.
On #883 both reviewers found the $507 disability-pay error. Other findings included property relief, the Lake
election and replacing an unknown-bill regression. The ruling kept the regression and separated the launch case.

## After merge

A search of all 18 GitHub timelines through the handoff found **no confirmed new defect attributed to a merged
head**. Later references mostly concerned merges or dependencies. #871's second review caught a prospective
interaction with #868 (saved repayment proving zero net benefits) before #871 merged. #874 carried repayment
handling into its new programs. #882 extended the senior batches to Indiana.

Known work filed before merge included #854 (LA disability), #861–#862 (HI sources and small assumptions),
#865–#866 (repayment editor and states), #876 (MI source access) and #881 (locked CO/IA care expectations).
Closing #696 still leaves #736 acceptance and the care, NH, DC/WI and OH work in #669, #700, #732, #794 and #420.

## Interruptions

The handoff's approximate UTC times drift from GitHub and router timestamps. Durations below use one clock
at a time. Overlapping waits cannot be added into a session total.

- Around 00:30–02:30 UTC eight agents ran full local checks. Load reached 240 with 24 GB swap and suites
  stalled about an hour. The review template overrode the existing CI rule. #869 removed that instruction,
  but three coders alone still drove load to about 170. #851 and #855 final fixes waited for capacity.
  Six orphan polling loops from stopped shards also needed cleanup.
- #851 and #864 needed dedicated main merges (39k and 35k). #863 reconciled #853's shared guard.
  #874 stopped twice for independent list additions from NY/PA and WY. #879 waited about 1h50 in the handoff
  for #878 to release the shared credit file. #875 needed a 40k completion job after three shared expectations failed.
- #878 stopped for a zero grant and #883 for a false Lake answer even after informal approval. Together with
  #874 that makes four avoidable stops. Individual approval latency was unrecorded. #871's shared guard and
  changed expected list needed separate scope decisions. #883 shows why changed assertions still need scrutiny.
- Quota windows shifted two jobs to Opus and delayed Neon cleanup until after reset. Neon was parked again
  after #877. Other models kept working. The log gives no isolated duration for quota-only downtime.

## CI

For each final head, `gh run list --workflow ci.yml --commit <sha>` identified the latest successful run.
From `gh run view <id> --json jobs`, measure first job start to required `check` completion, excluding queue time.
Skip #869. All 17 merged runs exceeded ten minutes. Median **13:59**, down 34 seconds (3.9%) from
[14:33](milestone-11-part-2.md). Slowest was #879 at **19:06**. The last prerequisite every time was
`e2e-features-1` (median **13:24**). Filed #884.

Job seconds below follow workflow groups. S = scope, L = node-static, N = node-tests-1 through 8,
D = e2e-desktop, R = e2e-responsive, F = e2e-features-1 through 3, C = check. Dashes mark skipped jobs.

| PR | Run | S | L | N | D | R | F | C |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #846 | 49649789532 | 10 | 53 | 374 196 264 287 273 262 279 289 | 390 | 290 | 672 372 228 | 5 |
| #851 | 49723750915 | 9 | 44 | 299 251 225 270 335 205 330 359 | – | – | 804 432 324 | 4 |
| #853 | 49689335660 | 9 | 51 | 382 309 287 239 425 233 270 228 | – | – | 705 409 228 | 4 |
| #855 | 49709778298 | 12 | 50 | 274 211 257 275 316 280 240 330 | – | – | 625 340 278 | 3 |
| #863 | 49712435275 | 10 | 52 | 321 298 223 239 284 252 338 245 | – | – | 777 354 341 | 5 |
| #864 | 49739793995 | 15 | 59 | 337 332 256 376 438 287 259 304 | – | – | 895 457 321 | 3 |
| #867 | 49727123740 | 8 | 49 | 384 214 249 354 343 238 291 280 | – | – | 678 356 309 | 5 |
| #868 | 49729183156 | 16 | 46 | 230 305 215 261 261 233 346 216 | – | – | 660 348 313 | 3 |
| #871 | 49743274628 | 9 | 46 | 280 249 245 262 336 367 270 270 | – | – | 768 411 320 | 4 |
| #872 | 49748678748 | 12 | 59 | 410 347 278 467 254 258 316 288 | 379 | 283 | 895 391 292 | 5 |
| #873 | 49745405659 | 10 | 37 | 382 229 287 244 308 384 206 220 | – | – | 764 347 388 | 5 |
| #874 | 49753967048 | 12 | 56 | 341 255 287 281 343 283 271 364 | – | – | 823 468 295 | 5 |
| #875 | 49760298460 | 12 | 62 | 352 253 264 288 343 305 284 266 | – | – | 916 383 400 | 7 |
| #877 | 49771327172 | 12 | 46 | 285 264 272 297 451 380 359 209 | – | – | 817 321 315 | 5 |
| #878 | 49775515655 | 12 | 41 | 406 314 275 393 277 281 283 373 | – | – | 1085 334 410 | 5 |
| #879 | 49812176133 | 22 | 53 | 306 389 287 484 453 265 309 291 | 285 | 274 | 1114 569 312 | 6 |
| #880 | 49806587451 | 11 | 58 | 296 276 277 266 460 284 290 225 | – | – | 867 389 339 | 4 |
| #883 | 49815849918 | 19 | 43 | 298 257 288 264 280 346 247 230 | – | – | 844 335 396 | 4 |

## Three proposed changes

1. **Allow narrow fixture and list edits in [coder.md](../agents/coder.md).** Four stops across #874, #878
   and #883 involved preserving both additions or supplying a neutral new fact. Fold those cases into scope
   while protecting assertions, the original scenario and golden baselines.
2. **Use the [US checklist](../agents/us-engine.md) before review and after fixes.** Nine of nine merged senior
   batches needed final fixes, seven involving withheld answers. Extend the age and zero checks to January 1,
   blank vs explicit answers and stale saved facts against filed lines. Reuse the existing $15 test.
3. **Stagger full suites in [orchestrator.md](../agents/orchestrator.md).** Replace unconditional simultaneous
   starts with two full local suites per host. Three still drove load to 170. Independent light work can proceed.

**Deferred.** Keep the 300k resume limit pending comparable fixes. The resumed #853 final fix added 140k,
while #863 added 402k including a shared conflict. Fresh final fixes on #868 and #864 cost 254k and 294k.
Compare incremental costs on similar changes before moving the cutoff. Revisit pairing with unique blocker
counts by reviewer once comparable jobs are available. Track browser shard balance separately in #884.
