# Milestone 13 retro, part 1 · December 7–16, 2026

**74 PRs merged in 148 review rounds.** The median and mean were both two rounds. Just seven PRs finished
in one. Reviewers still requested changes in **54 of 70 second-round verdicts (77%)**. Among 18 senior batches
under #696, all 18 got second-round change requests. Sixteen needed a final fix. The other two moved known
gaps to #798 and #816. The most useful place to intervene is before the first review.

The period spans regional work, US launch acceptance and the California–province comparison. GitHub's UTC
merge dates include #709 at 00:11 on December 7, also discussed in [part 2](milestone-11-part-2.md).
#710 and #711 merged December 6. This folds in [draft #747](https://github.com/yuorme/tax-visualizer/pull/747)
and follows the work through #879. The two closed experiment branches, other repositories and open #883
are outside all merge statistics.

## Review effort and cost

| Measure | Result | Sample |
| --- | --- | --- |
| Median reported coder tokens per PR | 352k | 62 PRs with separable author figures |
| Median reported fixer tokens per PR | 347.5k | 56 with separate fix figures, including integration |
| Median tokens per reviewer verdict | 185.5k | 142 with individual figures |
| Single first review | 154k median, 4.54M total | 31 of 40 singles |
| Paired first review | 546k median, 18.50M total | 25 of 32 pairs with both figures |

The pair median was 3.5 times the single median. Pairs handled larger changes and several ran full local
suites. That comparison cannot predict the savings on the same work. #709 and #716 had three and four
first-round reviewers respectively. Paired verdicts count separately for the change-request rate, including
the split on #709 and two requests each on #726 and #758. Delta checks and merge rulings add no review round.

Counts use GitHub PR bodies, posted verdicts, fixes and merge timelines, cross-checked with dispatch and handoff
records. The job export starts December 12. Earlier costs and tokens come from #747 and session notes.
GitHub verifies findings and timing, but cannot verify private usage readings. Figures below are estimates in
thousands, rounded before aggregation. Unlabelled jobs were matched by role, handoff identifiers, commit and
verdict times. Unmatched jobs and cache-only or cache-inclusive figures without a comparable split are omitted.
Provider accounting varies. These figures estimate workload. They cannot establish the actual bill.
Across individual reported amounts, the coder median was 322k (70 entries) and the fixer median was 169k
(100 entries), excluding the three combined rows. These include separate segments where the logs split a
resume, so the per-PR figures above are better for planning a whole change.

Each cumulative resume counts once at its last reading. Incremental segments and fresh jobs add together.
#709, #716 and #719 combine coding and fixes (*). #746 has only the takeover figure and #754 only a partial
fix figure. Role medians per PR omit combined and partial cells. #772 includes the shared stack
repair and recapture for #778 and #785. #780 includes the joint integration with #779. For #842 the handoff
reports 1.15M before interruption and 1.65M cumulative after resume. We count 1.65M once. The 2.80M export
is consistent with counting the first reading twice.

## Reading the dispatch tables

- A = `gpt-6.2-astra`, B = `gpt-6.3-astra`, S = `gpt-6.2-sol`, G = `gemini-4-neon`,
  H = `gemini-4-hydrogen`, O = `claude-opus-5-5`, T = `claude-sonnet-5-5`.
  Lowercase m, h and x denote medium, high and xhigh. Class S = Simple, N = Normal, E = Normal engine,
  C = Complex. Classes without a recorded tier follow the work type.
- A model without digits has no separate comparable token count. A dash means no issue or no fix.
  Plus joins jobs or reviewers. A bare number repeats the preceding model and effort. Slashes separate rounds.
  For example, Sx312+Sh318 / Sh349 is two Sol reviews then a single Sol delta review.
- Plain rounds end in reviewer approval. D marks a final orchestrator delta pass, R a ruling with deferred
  findings, F a final fix after split verdicts on #709. Opus 5.5 did the orchestration. Delta effort was high
  or medium where reported, often unstated. The second table in each phase summarizes fixes and dispositions.

## December 7–10 · Engine experiments, launch rules and UI (18)

The 24 outstanding regional issues moved to milestones 13–17. #728 set the US pre-launch threshold at $15
combined per household, jurisdiction and year. Shared and Canadian work kept $2. Married filing separately
went to milestone 18. #729 assigned minor US findings above $2 to milestone 19.

| PR | Issue | Class | Coder | Fixes | Review by round | Rounds | check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #709 | #692 | E | Ah~600 | Ah* | Sx+Sh+Ox / Sh+Oh | 2F | 14:33 |
| #712 | — | S | Tm | Tm | Oh | 1 | docs |
| #716 | #713 | N | Oh228 | Oh* | Sh+Om+Hx300+Gh181 / Sh | 2D | 7:25 |
| #714 | #707 | E | Ah182 | Gh409+422 | Sx+Hh286 / Sh | 2D | 5:15 |
| #719 | #718 | S | Oh290 | Oh* | Sx / Sh | 2D | 7:37 |
| #715 | — | S | Oh | Hh316 | Sh+Hh80 / Sh48 / Sh54 | 3D | docs |
| #721 | #720 | S | Th78 | Th90 | Sh27+Hh65 / Hh49 | 2 | docs |
| #722 | #717 | E | Am78 | Gm477+Sx232 | Sx176 / Sh199 | 2D | 5:30 |
| #726 | #703 | E | Gm613 | Gm+Gh | Sx / Sh+Hh | 2D | 5:38 |
| #728 | #727 | S | Th | Th115 | Sh+Hh / Hh | 2 | docs |
| #729 | — | S | Th81 | Th90 | Hh / Hh | 2 | docs |
| #740 | #671 | S | Hh1146 | — | Sh | 1 | 6:38 |
| #744 | #743 | E | Gh486 | — | Hx322 | 1 | 6:14 |
| #742 | #730 | C | Gh361 | Gh361 | Sx+Hx641 / Hh | 2 | 8:02 |
| #735 | #434 | N | Oh352 | Oh+Gh | Sx+Hx335 / Hh | 2 | 7:44 |
| #746 | #734 | N | Oh+Gh201 | Gh | Hx255+Sh / Sh | 2 | 5:54 |
| #748 | #543 | N | Hh | Hh+Gm | Sh / Sh / Sh | 3 | 7:54 |
| #752 | #435 | E | Oh | Oh | Gh / Gm | 2 | 6:20 |

| PR | What changed after review, in round order |
| --- | --- |
| #709 | MN deemed earnings and newborn worksheet / $600 after failed residence test |
| #712 | Review probes and wording after approval |
| #716 | Atomic timing writes / isolate staging files |
| #714 | MA incapacity date / remove recipient inference |
| #719 | Detect exit zero / mixed summaries, keep fail-closed guard |
| #715 | Merge baseline / delta scope / stack wording |
| #721 | Third compaction stops new rounds and hands off results |
| #722 | Schedule R state crossover / narrow new state assumptions |
| #726 | ND saved pension gaps / partial exclusions and marriage worksheet |
| #728 | Annual tax definition, combined errors and data rule |
| #729 | Disclose small assumptions and assign filing to orchestrator |
| #740 | MD poverty thresholds passed, test follow-up #741 |
| #744 | IN and CA benefits passed after CA AMT correction |
| #742 | Spouse cap, care benefits, person switching and browser wiring |
| #735 | Publication manifest, source validation and reproducible status |
| #746 | DC split search after Hydrogen approval and Sol counterexample |
| #748 | Shell heredocs / document benign denials and scope |
| #752 | Incomplete Canadian property relief and pair API |

## December 12–13 · Acceptance, care and first senior batches (25)

#769 compared 15 profiles and two tenures across 51 jurisdictions. Initially none cleared publication.
The West and Midwest worksheets (#780 and #811) exposed problems in both the model and the comparison
inputs. The first senior wave went from 8/72 complete to 72/72 with explicit launch assumptions (#794).
#807 allowed concurrent evidence updates while keeping attribution and report ownership separate.

| PR | Issue | Class | Coder | Fixes | Review by round | Rounds | check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #758 | — | S | Th | Ah | Sh / Sh+Oh / Sh / Sh | 4 | docs |
| #751 | #731 | E | Gh | Gh+Oh | Oh / Oh / Sh / Sh | 4 | 6:46 |
| #760 | #759 | N | Sx129 | Am39 | Ah55 / Sh47 | 2 | 9:40 |
| #774 | #770 | S | Sh116 | — | Ah80 | 1 | 7:01 |
| #784 | #783 | E | Ah178 | Ah218+Am88 | Sx140 / Sh143 | 2D | 6:24 |
| #754 | #436 | C | Oh | Oh+Am49 | Sx+Gh / Sh / Sh84 | 3 | 8:33 |
| #769 | #736 | C | Ax461 | Ah245+Am93+Ah131 | Sx196+Sx162 / Sh135 | 2D | 8:20 |
| #780 | #777 | N | Sx328 | Ah124+108+Am206 | Ah153 / Sh107 | 2D | 8:49 |
| #772 | #763 | E | Ah316 | Ah164+225+Am64 | Sx193+Sx323 / Sh281 | 2D | 9:08 |
| #778 | #775 | E | Ah183+16 | Am215+64 | Sx132 / Sh97 | 2D | 7:52 |
| #785 | #764 | E | Ah192 | Am67+Ah131 | Sx172 / Sh121 | 2R | 12:09 |
| #792 | #791 | E | Ah186 | Ah123 | Sx184 / Sh117 | 2R | 7:15 |
| #779 | #733 | N | Sx213+107 | Ah164+Am60 | Ah173 / Sh150 | 2 | 10:18 |
| #796 | #781 | E | Ah201 | Am59 | Sx159 / Sh80 | 2 | 8:31 |
| #773 | #771 | E | Ah257+294 | Ah169+Am53 | Sx216+Sx217 / Sh161 | 2R | 9:31 |
| #797 | #765 | E | Ah236 | Ah133+147 | Sx176 / Sh150 | 2D | 9:00 |
| #802 | #801 | E | Ah413 | Ah231+80+Am57+Ah177 | Sx241+Sx260 / Sh143 | 2D | 10:02 |
| #803 | #739 | E | Ah93+114 | Am73 | Sx123 / Sh106 | 2 | 10:29 |
| #804 | #767 | E | Ah224+125 | Ah109+Am65 | Sx154 / Sh102 | 2D | 11:05 |
| #811 | #808 | N | Sx361 | Sh169 | Ah150 / Am85 | 2 | 12:00 |
| #807 | #806 | S | Sh71 | Sh26+20 | Ah59 / Am31 | 2D | docs |
| #814 | #813 | E | Ah438+145 | Ah232 | Sx231+Sx200 / Sh129 | 2R | 10:17 |
| #815 | #766 | E | Ah574 | Ah175 | Sx181 / Sh106 | 2R | 9:25 |
| #818 | #812 | E | Ah436 | Ah250+Am260 | Sx192 / Sh112 | 2D | 10:30 |
| #822 | #810 | E | Ah386 | Ah159+Am183 | Sx172 / Sh101 | 2D | 10:41 |

| PR | What changed after review, in round order |
| --- | --- |
| #758 | Planner role selection / fallback order / wait before filling paired slots |
| #751 | MS lint and eligibility / main conflicts / newborn range |
| #760 | Missing planner, diagnostics and dispatch exclusions |
| #774 | HI premium exclusion passed, Roth test #776 |
| #784 | IN determined totals / repayment guard and #791 |
| #754 | Birth month and household switch / allow $0 owner bill |
| #769 | Align inputs / missing payroll / late B found NY locality and circular evidence |
| #780 | West sales worksheet / NM PIT-RC gate |
| #772 | LA adult care / gaps to #775 / late B found $315 understatement |
| #778 | LA parent care / filed $30 error and #782 |
| #785 | Three filed awards / $1 claim gap to #793 |
| #792 | NJ recovery in IN / remaining gap to #795 |
| #779 | DC child expenses and annual benefit allocation |
| #796 | HI annual wage cap assumption disclosed |
| #773 | WY pension and SD relief / WY gap to #798 |
| #797 | DE, GA and SC awards / stale earnings, SC follow-up #800 |
| #802 | CO survivors and SALT fixture / UT survivor refund |
| #803 | ND pension control and $979 determined return |
| #804 | ID award / AZ omitted filed line 11 |
| #811 | Midwest worksheet, MI city inputs and attribution |
| #807 | Preserve triage ownership / publish changed count tallies |
| #814 | MO disability relief / $0–5 spreads to #816 |
| #815 | HI care / RI $175 credit to #817 |
| #818 | MI wage base / city rate override |
| #822 | KS disability / advance after eligibility ends |

## December 14–15 · Regional batches and review trials (13)

The timing split in #829 briefly brought the next US checks below ten minutes. The later slowdown is visible
in the run log. The switch to Astra 6.3 coincided with changes in reviewer mix, workload and capacity.

| PR | Issue | Class | Coder | Fixes | Review by round | Rounds | check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #824 | #809 | E | Ah192 | Ah174 | Sx167 / Sh130 | 2 | 12:29 |
| #827 | #826 | E | Bh413 | Bh198+47+149 | Sx282+Sx280 / Sh273 | 2D | 11:11 |
| #829 | #825 | N | Gm546 | Bm57 | Sh178 / Sh140 | 2R | 8:14 |
| #832 | #819 | S | Gm331 | Bm58 | Sh151 / Sh181 | 2 | 6:50 |
| #828 | #702 | E | Bh422 | Bh206+252 | Sx334+Gh817 / Sh298 | 2D | 8:26 |
| #831 | #823 | E | Gh2003 | Bh165+227 | Sx205 / Sh255 | 2D | 7:53 |
| #835 | #816 | E | Gh815 | Bh228+181 | Sx297+Gh791 / Sh278 | 2D | 7:55 |
| #848 | #840 | S | Bm46 | — | Sh141 | 1 | 8:31 |
| #839 | #836 | E | Bh384 | Bh261+160 | Sx381+Gh1260 / Sh292 | 2D | 13:32 |
| #844 | #841 | E | Bh417 | Bh321+264 | Sx416+Sh277 / Sh373 | 2D | 9:45 |
| #837 | #834 | E | Bh393+29 | Bh324+221+Bm25 | Sx323+Gh2057 / Sh297 | 2D | 8:58 |
| #847 | #843 | E | Bh392 | Bh255+240 | Sx383+Sh303 / Sh257 | 2D | 9:25 |
| #842 | #838 | E | Bh476 | Bh251+240+46 | Sx367+Gh1650 / Sh340 | 2D | 10:27 |

| PR | What changed after review, in round order |
| --- | --- |
| #824 | NE community college credit and federal interaction |
| #827 | ID railroad offset and NM relief / AZ $234 claim |
| #829 | Feature discovery / duplicate and missing specs to #833 |
| #832 | MI tooltip clipping on short mobile screens |
| #828 | DC disability exclusion / claimant eligibility |
| #831 | KS prior eligibility / cleared gross-bill advance |
| #835 | MO SALT rounding / repayment cutoff and exact $15 spread |
| #848 | MI override precision and zero-rate ledger passed |
| #839 | AR blind filer and benefits / AR table, MS age, AL bill |
| #844 | CA gross bill and OR medical claim / allocation and known totals |
| #837 | MN blindness and Box 5 / WI and MN spouse cases, bill boundary |
| #847 | GA relief / joint disability, NC and SC owners, stale pension |
| #842 | MA property share / VT second veteran, ME spread, MA benefits |

## December 15–16 · Final session (18)

Fifteen of 16 second verdicts requested changes. All nine #696 batches needed final fixes. Seven still withheld
answers known exactly or within $15 (#851, #853, #855, #863, #874, #875, #880). Connecticut showed the opposite
risk on #878. A missing previous grant could change tax by $500 even though an explicit zero was valid.

| PR | Issue | Class | Coder | Fixes | Review by round | Rounds | check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #846 | #833 | N | Bm59 | Bm55+43 | Sh181 / Sh178 | 2D | 11:33 |
| #853 | #850 | E | Bh332 | Bh406 | Sx376+Sh387 / Sh263 | 2D | 13:20 |
| #869 | — | S | Sh29 | Sh37 | Bm22 / Bm14 | 2 | docs |
| #855 | #852 | E | Bh376 | Bh454 | Sx312+Sh318 / Sh349 | 2D | 10:45 |
| #863 | #856 | E | Bh398 | Bh633 | Sx263+Sh283 / Sh266 | 2D | 13:16 |
| #851 | #849 | E | Bh370 | Bh365+196+Bm39 | Sx575+Sh383 / Sh314 | 2D | 13:41 |
| #867 | #793 | S | Oh206 | Bm86 | Sh158 / Sh119 | 2D | 11:36 |
| #868 | #790 | E | Oh271 | Bh436+254 | Sx208+Bh143 / Sh213 | 2D | 13:59 |
| #864 | #858 | E | Bh400 | Bh332+294+Bm35 | Sx284+Sh367 / Sh199 | 2D | 16:34 |
| #871 | #798 | S | Gm560 | Bm90+Bh89 | Sh137 / Sh155 | 2D | 13:06 |
| #873 | #768, #786 | S | Gm229 | — | Sh71 | 1 | 16:54 |
| #872 | — | N | Sx116 | — | Bm37 | 1 | 15:16 |
| #874 | #857 | E | Bh277 | Bh302+177 | Sx230+Sh202 / Sh171 | 2D | 14:08 |
| #875 | #870 | E | Bh434 | Bm40+Bh396 | Sx213+Sh263 / Sh208 | 2D | 15:40 |
| #877 | #800 | N | Gm517 | Bm74+Bh48 | Sh137 / Sh121 | 2D | 13:59 |
| #878 | #859 | E | Bh356 | Bh353 | Sx166+Sh186 / Sh145 | 2D | 18:28 |
| #880 | #860 | E | Bh352 | Bh415 | Sx229+Sh187 / Sh179 | 2D | 14:46 |
| #879 | #693 | E | Bh331 | Bh429 | Sx187+Sh189 / Sh185 | 2D | 19:06 |

| PR | What changed after review, in round order |
| --- | --- |
| #846 | Standalone discovery / npm hooks, skipped shards and duplicate paths |
| #853 | HI deduction AGI and deafness / spouse presence and claimable totals |
| #869 | Keep fix-round checks targeted |
| #855 | NE assessment year / KS veteran route, NE $12.16 range and deductions |
| #863 | DE pensions, MD relief / January 1 totals, MD prior income and subsidy |
| #851 | KY filing, LA gross income / KY IRA, LA filed lines, OK disability |
| #867 | Legacy care payments / recipient eligibility and deemed earnings |
| #868 | State repayment totals / WI, NE, railroad, IL basis and joint checks |
| #864 | Mixed pensions / NY disability EIC and relief, Philadelphia wages |
| #871 | WY joint repayments / 85% bound, filed interest and combined uncertainty |
| #873 | $1 bill and DC sibling tests passed |
| #872 | Local US browser skip with CI coverage passed |
| #874 | VA premiums and WV survivors / VA joint losses, WV known tax |
| #875 | MI renter ceiling / OH spouse election and MI $9 range |
| #877 | SC addback / stale months and missing student status |
| #878 | CT previous grants / blank grant vs zero and RI infant |
| #880 | NJ basis and disability / Worksheet H, Freeze, blanks and known totals |
| #879 | Filed care and controls / DC and NE stale claims, PA credit, LA and MD ranges |

Indiana #883 (#882) remained open at the snapshot. On `6c68b849` the check took 14:31. Bh304 wrote it,
Sx189 and Sh170 both requested changes over a $507 disability-pay error. The fix had used at least Bh126.
Other findings included Lake County relief and a replaced unknown-bill regression. The ruling preserved that
regression and separated the launch case. Remaining work included #736, #669, #700, #881, #732, #794 and #420.

## Model experiments

The early API cost estimates below come from #747. The prices per million uncached input, cached input and
output tokens were $2/$0.10/$10 for Sol, $8/$0.40/$40 for Astra, $3/$0.15/$15 for Neon and
$1.50/$0.075/$7.50 for Hydrogen. Later aggregate job totals lack the split needed to price them reliably.

### Coding

- **Schedule R (#717).** Sol xhigh scored Astra medium #722 at 17/25 with three blockers and Neon medium
  #723 at 14/25 with four. Astra used 78k in 1,012 seconds vs 311k in 2,211. Both missed state crossover.
  On #722 Neon medium's 477k fix left seven blocking findings. Sol xhigh narrowed the final change in 232k.
- **North Dakota (#703).** Sol xhigh scored Neon medium #726 at 15/25 vs Astra medium #725 at 14/25.
  Both had two blockers. Astra's included a $488 marriage-credit error. Neon withheld two computable results.
  Neon cost $5.54 for 613k vs Astra's $9.65 for 248k, including the effect of different cache and output
  mixes. The selected Neon branch needed another $3.48 and $5.93 in fixes. Each model won one trial.
- **Other roles.** Hydrogen high wrote #740 in 1.15M tokens ($2.80–3.00) and passed in one round.
  Sol xhigh wrote #811 in 361k and fixed it at high in 169k. Astra caught the worksheet issues and approved
  round two. Opus high wrote #867 and #868 in about 206k and 271k. Both needed two rounds and Astra fixes.
  Neon high spent about 2M on one Kansas issue (#831), then Astra handled both fixes. These tasks differ
  substantially. The trials do not establish a universal coding winner.

### Review

Counts below are blocking findings in the posted verdicts. Overlap and later rulings make them unsuitable
for adding up as unique defects.

| PR and round | Sol | Comparison | What distinguished the reviews |
| --- | --- | --- | --- |
| #709 R1 and R2 | Requested changes twice | Opus approved twice | MN newborn and $600 known award |
| #714 R1 | 5 | Hydrogen 0 | Year-end facts vs care-time incapacity |
| #716 R1 | 1 | Opus, Hydrogen and Neon 0 blocking | Atomic write, then post-merge timing issues |
| #721 R1 | 1 | Hydrogen 2 | In-flight handoff boundary |
| #726 R2 | 5 at $1.59 | Hydrogen 2 at $2.69 | Partial pension exclusion, 3.1 vs 0.74 findings per dollar |
| #728 R1 | 4 at ~$0.23 | Hydrogen 3 at ~$0.36–0.47 | Stacking and contradictory data rules |
| #735 R1 | 4 at ~$1.14 | Hydrogen 2 at ~$1.96–2.36 | Manifest bypass vs stale status and tracking |
| #742 R1 | 5 at ~$2.40 | Hydrogen 2 at ~$2.20–2.50 | $3,288 spouse cap vs unwired browser tests |

#716's two Gemini reviews were post-merge experiments on the original head. Neon requested changes despite
listing no blocking item. #746 also changed after #747's snapshot. Sol found an unsafe DC split calculation
after Hydrogen approved. Neon fixed it and Sol approved round two. #735 merged after Hydrogen's second review.
#745 never merged. #758 and #760 replaced the local planner approach.

Hydrogen's first unscoped pass on #715 consumed 557k. The focused high-effort verdict used 80k.
The three resumed fix readings rose from 99k to 206k to 316k. Only the final cumulative figure appears
in the table. The unposted first pass is outside the verdict statistics. On #744 Neon found and fixed
a $492 CA AMT double subtraction before Hydrogen approved. On #742 Neon's implementation and fix cost
about $4.70–5.60 and $5–6 respectively.

Astra high found the DC expense error on #779 ($1,225) and holes in #780's West worksheets. Historical
exceptions allowed Sol to re-review its own original work on #760, #779 and #780. #835 also had a same-model
Neon experiment. Treat those as historical comparisons when interpreting the numbers.

Blind Sol pairs on #773 found different issues in WY and SD. On #828 Sol and Neon both found the DC disability
exclusion. On #835 they exposed $16 and $24 examples at the SALT cap. Neon added an Arkansas double subtraction
on #839 and Massachusetts pension treatment on #842. Neon needed a restart on #837 and #842. Its #844 run
ended after 159k without a verdict, so Sol high supplied the second arm and caught a $123 Oregon medical claim.

## Defects discovered after merge

I checked the 74 PR timelines for later cross-references and compared them with the original verdicts.
The clearest new reports were the three timing defects in #718 after #716. Running from a subdirectory
could wipe timings, a missing summary could pass, and a non-object timings file could be accepted.
#719 fixed them. The two Gemini comparisons in #716 exposed these after merge.

Several apparent regressions were known at merge. #722 left state coverage under #724, including #743 → #744.
#785's $1 claim became #793 → #867, #773's Wyoming gap became #798 → #871, and #814's Missouri spreads
became #816 → #835. #822's Kansas advance case became #823 → #831. #829's discovery gaps became #833 → #846.
#832's precision follow-up became #840 → #848. These separate fixes show the cost of deferral.

No later reference established a new tax regression in the final 18 by the cutoff. #871 caught a prospective
interaction with #868 before merging. #854, #861–#862, #865–#866, #876 and #881 were already tracked during
review. The short observation window and reliance on explicit links limit this finding.

## Blocking and interruptions

Handoff times are approximate and sometimes drift from GitHub timestamps. Use one clock for each interval.
Waits overlapped active work, so adding them would overstate elapsed time lost.

- **December 7–10.** Codex pauses delayed #714's first review. Opus work on #735 and #746 stopped for
  quota and Neon took over. On #746, `b9e1b355` deleted three #740 files and removed edits from a fourth.
  Neon restored all four in `237d9a35` before merge. #747 described four deletions. On December 10 the
  #754 fix waited roughly eight hours from the first hold until dispatch. #751 switched from Neon to Opus.
- **December 12–14.** #773 waited about nine hours for the launch assumption decision. #769 and #772 each
  received the second first-round verdict after round two. Fixes following those verdicts used 131k and 225k
  respectively, plus a 64k recapture on #772's stack. After #824 the handoff recorded about 5h45 until the next
  provider check-in. Earlier idle time after #815 ended when the coding cap changed.
- **December 14–15.** Three failed Neon runs on #702 spent 1.55M with only cached sources. #825 lost a
  first attempt to a scratch-path denial. A quota reset interrupted #819. Two Neon reviews (#837 and #842)
  needed resumes after 27 and 86 minutes. #844 switched reviewers. Separate main merges cost 25k on #837
  and 46k on #842. Three compactions ended the session with #851 and #855 awaiting more work.
- **December 16.** Eight concurrent full local suites drove load to 240 with 24 GB swap around 00:30–02:30
  UTC. Suites stalled about an hour. Six orphan polling loops needed cleanup. #869 stopped review briefs
  overriding CI guidance. Three coders alone still drove load to 170. #872 kept US browser coverage in CI.
  #851 and #855 waited for capacity. After #877 Neon cleanup paused again with other models still working.
- **Integration and scope.** #851 and #864 spent 39k and 35k on main merges. #863 reconciled #853's guard.
  #879 waited about 1h50 for #878's shared file. #874 stopped twice for list conflicts. #878 and open #883
  paused for neutral inputs. #875 needed a 40k completion job after three expectations failed. #871's shared
  guard and changed expected list needed explicit decisions. Approval-only latency was unrecorded.

## CI

For each merged non-docs head, `gh run list --workflow ci.yml --commit <sha>` returned one successful run.
From `gh run view <id> --json jobs`, measure first job start through required `check` completion, excluding
the initial queue. Eight docs-only heads are omitted. **31 of 66 exceeded ten minutes.** Median **9m35.5s**,
down 34.1% from 14m33s in the last formal retro. Slowest was #879 at **19m06s**. The longest job median
was `e2e-features-1` at **11m15s** across 28 runs where it existed. The prior unsplit job took 7m51s
across 38 runs. The cohorts differ in date and scope.

The eight non-docs merges in #747's original sample reproduce its 6m26s median and #742 maximum of 8m02s.
The eight Node shards in #716 relieved the previous bottleneck. #825 led to the three feature shards in #829.
In the final session all 17 code PRs exceeded ten minutes, median 13m59s. The first feature shard finished
last every time, median 13m24s. Filed #884.

## Process changes in this PR

1. **Define fixture scope up front.** Four stops on #874, #878 and open #883 involved independent list additions
   or neutral inputs. Assign fixtures and registries up front. Limit neutral edits to owned non-golden fixtures
   and independent list resolutions to base merges. Preserve ownership, assertions and baselines.
2. **Probe missing inputs before review and after fixes.** All 18 senior batches got second-round requests.
   Extend the US checklist to January 1 and adjacent birthdays, blank vs zero, stale saved facts against filed
   lines and withheld answers within the existing $15 rule.
3. **Stagger local suites.** Cap full suites at two per host. Three drove
   load to 170 and eight stalled for about an hour. Keep light work parallel.
4. **Check takeover diffs.** Inspect changes since the last pushed head and check file ownership against
   the base. #746 lost three files and edits in a fourth, including a golden fixture.
5. **Size issues in code.** The 15 title-based candidates yielded only four closures under $2 (#533, #539,
   #565, #695). Eleven stayed open. Check reachable inputs and combined annual impact before downgrading.
6. **Collect both required verdicts before fixing.** On #769 and #772, fixes after the late verdicts used 356k
   tokens. The avoidable share is unknown. Review one head so both sets of findings can be addressed together.
7. **Check agy access before retrying.** Three failed runs cost 1.55M on #702. Include a writable scratch
   path and scoped file list. Probe a denied operation before another full dispatch.
8. **Link job and PR records.** Eight author rows lack any figure and #842's two sources differ by 1.15M.
   Extend the existing dispatch log with repository, issue, PR and job ID. Keep provider, increments and resume totals.

The shared instructions now total 200 lines. Commands, launch details and merge procedures moved to linked
references. The US review criteria live with the checklist and the data split with the collector role.

### Considered and rejected

- **Changing the 300k cutoff or always starting fresh.** #778's resumed 215k and fresh 64k fixes differed
  in scope. Resumed #853 added 140k and #863 added 402k with a conflict. Fresh #868 and #864 finals used
  254k and 294k. Compare similar fixes before changing the threshold.
- **A mandatory model order or blanket single reviews.** The two coder trials split. Paired reviews cost
  more, but #773 and #844 show complementary findings. The early priced sample is too small to override routing.
- **Reinstating #745's quota bands or adding a planner role.** #758 and #760 already moved dispatch to
  quota-router. Keep its current controls. The historical pauses don't measure the benefit of another reserve.
- **Preapproving expected-value changes.** #883's lost unknown-bill regression shows why those still need
  independent justification. #785 also needed individual explanations for eight old tests.

## CI run log

Seconds by job. S = scope, L = node-static, N = node-tests in numerical order, D = e2e-desktop,
R = e2e-responsive, F = e2e-features or shards 1–3, C = check. Dashes indicate skipped jobs.

| PR | Run | S | L | N | D | R | F | C |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #709 | 47719206207 | 11 | 43 | 78 637 853 – – – – – | – | – | 287 | 5 |
| #716 | 47740382614 | 10 | 51 | 278 213 179 242 152 280 342 211 | 373 | 217 | 426 | 4 |
| #714 | 47787491900 | 12 | 36 | 223 123 188 176 156 206 179 178 | – | – | 296 | 3 |
| #719 | 47788662264 | 10 | 41 | 210 238 204 199 172 220 351 204 | 290 | 239 | 346 | 5 |
| #722 | 47944014326 | 13 | 60 | 243 203 236 152 138 245 183 194 | – | – | 308 | 5 |
| #726 | 47987183395 | 12 | 51 | 205 164 247 182 237 244 227 197 | – | – | 319 | 3 |
| #740 | 48215829778 | 13 | 55 | 178 205 147 247 179 175 180 186 | – | – | 375 | 5 |
| #744 | 48222949910 | 13 | 51 | 187 144 243 186 178 208 147 214 | – | – | 354 | 4 |
| #742 | 48257409541 | 13 | 47 | 242 209 213 330 236 281 217 268 | 383 | 278 | 461 | 4 |
| #735 | 48274099279 | 20 | 34 | 343 195 260 337 215 229 277 167 | 313 | 194 | 435 | 4 |
| #746 | 48303009078 | 11 | 44 | 162 155 160 172 184 243 226 215 | – | – | 334 | 4 |
| #748 | 48354377241 | 17 | 48 | 310 244 225 181 196 194 220 269 | 302 | 227 | 449 | 4 |
| #752 | 48480876420 | 11 | 53 | 271 231 171 207 146 158 192 244 | – | – | 357 | 7 |
| #751 | 48954954255 | 8 | 35 | 165 155 189 197 184 256 231 253 | – | – | 391 | 3 |
| #760 | 48955964512 | 8 | 44 | 170 184 223 194 171 244 346 290 | 374 | 225 | 390 | 4 |
| #774 | 48965216970 | 16 | 59 | 218 214 198 242 242 213 245 204 | – | – | 394 | 7 |
| #784 | 48991385545 | 11 | 37 | 216 174 197 266 169 227 243 164 | – | – | 362 | 6 |
| #754 | 48994103392 | 16 | 36 | 255 246 204 210 178 216 345 299 | 313 | 292 | 485 | 7 |
| #769 | 49000622077 | 11 | 44 | 429 169 207 214 224 283 209 233 | 298 | 246 | 481 | 4 |
| #780 | 49005247561 | 7 | 62 | 428 241 304 290 219 222 295 215 | 312 | 244 | 514 | 3 |
| #772 | 49012847472 | 12 | 52 | 187 141 274 163 197 272 291 216 | – | – | 525 | 6 |
| #778 | 49013899715 | 9 | 36 | 197 162 197 221 260 280 376 208 | – | – | 453 | 6 |
| #785 | 49014848673 | 11 | 63 | 202 237 201 212 231 263 378 276 | – | – | 510 | 6 |
| #792 | 49016449874 | 11 | 58 | 306 167 217 219 199 203 256 204 | – | – | 417 | 3 |
| #779 | 49025552029 | 12 | 40 | 304 190 314 351 217 241 194 325 | 243 | 237 | 599 | 4 |
| #796 | 49029490021 | 12 | 57 | 237 224 203 395 274 223 271 268 | – | – | 492 | 3 |
| #773 | 49032526216 | 13 | 55 | 237 193 297 345 232 235 284 329 | 228 | 297 | 550 | 4 |
| #797 | 49034772038 | 12 | 49 | 222 212 224 248 191 196 175 276 | – | – | 519 | 5 |
| #802 | 49073296680 | 9 | 59 | 350 220 174 348 310 302 250 337 | 292 | 212 | 585 | 3 |
| #803 | 49081218413 | 11 | 57 | 220 224 247 299 313 262 340 325 | 304 | 207 | 611 | 3 |
| #804 | 49090473097 | 10 | 55 | 187 248 228 413 216 203 222 234 | – | – | 647 | 4 |
| #811 | 49097913758 | 13 | 34 | 222 265 313 357 239 322 370 215 | 372 | 273 | 699 | 4 |
| #814 | 49113758279 | 19 | 49 | 242 168 268 312 218 309 205 193 | – | – | 590 | 3 |
| #815 | 49117627554 | 13 | 35 | 221 150 299 261 202 301 262 304 | – | – | 545 | 3 |
| #818 | 49161879531 | 13 | 57 | 200 263 313 289 224 312 210 220 | – | – | 609 | 4 |
| #822 | 49175106592 | 20 | 49 | 358 205 227 318 219 235 174 306 | – | – | 613 | 5 |
| #824 | 49185503159 | 10 | 40 | 195 233 240 320 170 310 297 230 | – | – | 730 | 4 |
| #827 | 49381785050 | 17 | 42 | 251 184 324 290 256 337 249 401 | 305 | 295 | 646 | 4 |
| #829 | 49390421150 | 12 | 62 | 209 286 191 306 316 211 397 474 | 376 | 217 | 320 262 210 | 4 |
| #832 | 49410131192 | 11 | 53 | 233 192 236 254 285 238 307 298 | – | – | 391 291 157 | 4 |
| #828 | 49437420910 | 12 | 64 | 334 174 310 203 302 230 295 204 | – | – | 482 298 168 | 7 |
| #831 | 49459545246 | 15 | 62 | 323 227 232 315 312 221 238 232 | – | – | 451 270 178 | 4 |
| #835 | 49472227325 | 9 | 51 | 280 201 267 222 309 320 226 192 | – | – | 455 291 160 | 6 |
| #848 | 49488519237 | 9 | 48 | 199 279 275 270 426 199 294 315 | – | – | 494 257 178 | 3 |
| #839 | 49508343241 | 12 | 51 | 278 207 235 258 255 234 292 194 | – | – | 616 347 235 | 4 |
| #844 | 49514877190 | 11 | 44 | 356 169 328 334 289 328 217 205 | – | – | 565 355 269 | 3 |
| #837 | 49541790089 | 21 | 56 | 352 249 326 247 384 243 316 280 | – | – | 509 318 233 | 4 |
| #847 | 49549357666 | 19 | 54 | 249 208 342 232 419 222 229 282 | – | – | 536 314 261 | 5 |
| #842 | 49582789005 | 22 | 37 | 264 193 292 319 260 338 421 237 | 359 | 236 | 595 378 244 | 5 |
| #846 | 49649789532 | 10 | 53 | 374 196 264 287 273 262 279 289 | 390 | 290 | 672 372 228 | 5 |
| #853 | 49689335660 | 9 | 51 | 382 309 287 239 425 233 270 228 | – | – | 705 409 228 | 4 |
| #855 | 49709778298 | 12 | 50 | 274 211 257 275 316 280 240 330 | – | – | 625 340 278 | 3 |
| #863 | 49712435275 | 10 | 52 | 321 298 223 239 284 252 338 245 | – | – | 777 354 341 | 5 |
| #851 | 49723750915 | 9 | 44 | 299 251 225 270 335 205 330 359 | – | – | 804 432 324 | 4 |
| #867 | 49727123740 | 8 | 49 | 384 214 249 354 343 238 291 280 | – | – | 678 356 309 | 5 |
| #868 | 49729183156 | 16 | 46 | 230 305 215 261 261 233 346 216 | – | – | 660 348 313 | 3 |
| #864 | 49739793995 | 15 | 59 | 337 332 256 376 438 287 259 304 | – | – | 895 457 321 | 3 |
| #871 | 49743274628 | 9 | 46 | 280 249 245 262 336 367 270 270 | – | – | 768 411 320 | 4 |
| #873 | 49745405659 | 10 | 37 | 382 229 287 244 308 384 206 220 | – | – | 764 347 388 | 5 |
| #872 | 49748678748 | 12 | 59 | 410 347 278 467 254 258 316 288 | 379 | 283 | 895 391 292 | 5 |
| #874 | 49753967048 | 12 | 56 | 341 255 287 281 343 283 271 364 | – | – | 823 468 295 | 5 |
| #875 | 49760298460 | 12 | 62 | 352 253 264 288 343 305 284 266 | – | – | 916 383 400 | 7 |
| #877 | 49771327172 | 12 | 46 | 285 264 272 297 451 380 359 209 | – | – | 817 321 315 | 5 |
| #878 | 49775515655 | 12 | 41 | 406 314 275 393 277 281 283 373 | – | – | 1085 334 410 | 5 |
| #880 | 49806587451 | 11 | 58 | 296 276 277 266 460 284 290 225 | – | – | 867 389 339 | 4 |
| #879 | 49812176133 | 22 | 53 | 306 389 287 484 453 265 309 291 | 285 | 274 | 1114 569 312 | 6 |
