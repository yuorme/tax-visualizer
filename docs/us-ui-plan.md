# Finishing the US entry form and results

**The owner’s choice.** After Opus and Astra reviewed each other’s prototypes, the
[owner chose Opus’s page on 25 December 2026](https://github.com/yuorme/tax-visualizer/issues/1211#issuecomment-8080995646)
with three additions from Astra. Add “+ Spouse” and “+ Child” buttons, a pay slider and exact amounts for all
51 places where available. Keep DC visible without a number at launch. This decision supersedes the earlier
layout below.

## Launch

Steps 14–16 ship together in one Complex PR for #1211. On 25 December 2026 the owner decided that until the
US launch, US page PRs, including Complex ones, merge automatically after independent review and green CI.
[Owner merge conditions](../AGENTS.md#merging) always take precedence.

1. Split the page. Done in [#1223](https://github.com/yuorme/tax-visualizer/pull/1223).
2. Always show a total ([#1227](https://github.com/yuorme/tax-visualizer/issues/1227)). Fill missing senior bills
   first. Use typical senior homes where applicable, otherwise the working-age bill without a senior discount.
   Extend `src/us/engine/household/usual-answers.ts` for other blanks. Keep guesses out of saves and links.
   Mark assumptions beside the total and link the control. Entered answers win. Follow
   [US scope](SCOPE.md#us-launch-scope) for coverage limits. Keep each state under 100 ms without searching
   possible answers. List remaining gaps in each PR.
3. Step 14 builds the frame, side-by-side results and pinned phone chart.
4. Step 15 moves people, children, care and home. Keep each child's care with that child.
5. Step 16 moves the remaining cards, results table and assumed answers.

Steps 14–16 landed in [#1235](https://github.com/yuorme/tax-visualizer/pull/1235). The
[December 24 order](https://github.com/yuorme/tax-visualizer/issues/1201#issuecomment-8059393432)
moved the layout ahead of the remaining questions. After the layout and bill defaults, finish step 3,
then 8, 5, 6, 32, 7, 30, 31, 19 and 20.

Check all 1,500 non-DC launch comparisons and 200 random ordinary households. Require totals for every non-DC
comparison in both sets and 50 of 51 for each of #1227’s three examples. Preserve existing complete totals.
The combined PR needs two blind Astra high reviews on the same head. The prototype reviews do not count.

### Layout B

The earlier choice in [#347](https://github.com/yuorme/tax-visualizer/issues/347) was layout B, the Canadian
page's layout.

- **Desktop.** The form is on the left. Totals, chart and table stay in view on the right.
- **Phone.** The chart and both totals stay pinned at the top, and pay comes next.
- **People first.** A row of tabs holds each adult and child. Each child's care sits with that child.
- **Six cards:** Children & care, Home, Retirement, Spending & driving, Special situations and Deductions.
- Explain any state whose income tax cannot be calculated. Hatch DC.
- **Assumed answers** are listed beside the total they affect, with a link where editable.

## After launch

Remaining work for [#1113](https://github.com/yuorme/tax-visualizer/issues/1113) and
[#1108](https://github.com/yuorme/tax-visualizer/issues/1108) follows. The research tables describe earlier
measurements and proposals. Rare situations get no new questions and never block a US PR.

### 1. What went wrong in the study

Most states give a working-age household a total with no extra questions. These cases go wrong:

| Problem | Effect on the yearly total |
| --- | --- |
| Type 2,300 over a bill, then switch region | **$2** is saved as the bill |
| Edit a bill while another box is invalid, then switch region | The edit is lost. New Mexico is **$1,000** too high |
| Remove a child or care person after a rejected edit | Their care days or claim go to someone else: **$280 to $572** |
| Replace a bill in MA, RI or ME | Old credit amounts stay: **$2,890, $715, $2,000** |
| Change a child's age from 13 to 14 and back | The age during care is rewritten. Texas rises by **$1,050** |
| Erase New Mexico care days | "Not answered" turns into "no claim" |
| Own a large lot in Maine or Illinois | The whole bill counts towards the credit: up to **$1,000** |
| Have a college student in New Jersey | An exemption is missing: **$25 to $55** too high |
| Look at DC | It shows an ordinary total, though it is withheld |

On a first visit 16 of 51 states are blank. For a retired single owner 49 are.

### 2. How the form will hold answers

An answer can sit in three places today, and they disagree when the screen is rebuilt. The fix has two stages.

1. **A guard.** While one group of boxes is unfinished, everything else locks until Done or Undo. A group is what must
   be finished together, such as a bill and its credit amounts. This stops the errors above.
2. **One household plus open edits.** Each unfinished group is kept beside the accepted household, under its person,
   care statement or bill. Other boxes stay usable and the lock goes.

In both stages:

- The last finished totals stay on screen, with a pinned notice such as "Earner 2 isn't finished. Using $58,000."
- An answer counts when you leave the box or press Enter. Undo brings the old one back.
- Removing a person, care statement or bill removes what belongs to it and nothing else.
- "Not answered" and "No" stay different. The form never rewrites an answer.

**Privacy.** The finished household is saved on your device, as today. Unfinished entries stay in the browser tab and
go when you close it. Opening a link, or going Back to another household, drops them. A tooltip says so.

### 3. Three facts, asked once

| Fact | The question covers |
| --- | --- |
| **Disability** | Any adult disabled, blind or deaf, or paid for a disability (including a VA rating), since January 2024 |
| **Service** | Any adult who ever served in a US uniformed service, including the NOAA and Public Health Service corps |
| **Widowed** | Any adult ever widowed, even if they have since remarried |

Narrower wording can miss $250 for a Vermont veteran. Same-year widowhood and remarriage are outside coverage.
Offer “No to all three” in step 17b.

| Answer | What it does |
| --- | --- |
| **No** | Settles only the state questions about that same fact. Other questions, such as New Mexico's other household income, stay open |
| **Yes** | Recheck affected assumptions even for states that already have totals |
| **Not sure** | Keep a marked assumption and preserve the answer as Not sure |

A visitor's own answer to a state's question always wins. If it conflicts with a shared answer, both stay and are
flagged. A new adult isn't covered by an earlier answer, so the page asks again.

### Earlier examples

| Question | Assumed | If that's wrong |
| --- | --- | --- |
| **12. Pennsylvania couples:** was a claimant widowed and remarried within the tax year? | No | Up to **$460** off |
| **13. Every adult:** does someone else claim you as a dependent, or could they? | Nobody | **$393** or **$580** too low in two examples |

### Defaults

- **6. First visit:** a $75,000 single owner, marked as an example. Not $0 wages.
- **7. Reload:** unfinished work comes back, marked unfinished.
- **8. Copy link with an unfinished answer:** it shares the last finished household and says so.
- **9. Order of states:** by region, lowest total first.
- **10. California–province card:** its own results tab.
- **11. After launch, in this order:** [#437](https://github.com/yuorme/tax-visualizer/issues/437),
  [#756](https://github.com/yuorme/tax-visualizer/issues/756) and
  [#757](https://github.com/yuorme/tax-visualizer/issues/757).

### A. Steps

Step numbers retain their earlier meaning. Start each from main. Split 17a and 17b into separate PRs.

**A tax rule and the box that lets a visitor correct it ship in one PR, or the box comes first.** One coder owns both
halves of steps 5, 6, 7, 19, 21, 22, 24 and 25 to 29.

| # | Step | What the visitor sees | Class | Review |
| ---: | --- | --- | --- | --- |
| 1 | Check before accepting | **Done** in [#1169](https://github.com/yuorme/tax-visualizer/pull/1169). No more $2 bills or links that open Canada | | |
| 2 | Guard ([#1177](https://github.com/yuorme/tax-visualizer/issues/1177)): lock around one group, identities while editing, recover half-finished people | Totals stay while editing. The $280 to $1,050 errors are gone, and the three in G ($863, $398, $737) | Complex | Pair |
| [#1164](https://github.com/yuorme/tax-visualizer/pull/1164) | Usual answers | Blank columns fall from 541 to 463 | Normal | Two rounds done |
| 3 | [Clear old property amounts](https://github.com/yuorme/tax-visualizer/issues/1201) and [former claimants](https://github.com/yuorme/tax-visualizer/issues/1222) | One notice names the cleared answers. Undo restores the previous household | Normal | One |
| 13 | Calculator sends amounts by type, applied credits, assumed answers and which states can be ordered | Nothing | Normal | One |
| 14–16 | Household cards, results, pinned chart and assumed answers | **Done** in [#1235](https://github.com/yuorme/tax-visualizer/pull/1235) | Complex | Pair |
| 4 | Maine and Illinois tax rule | **Done** in [#1127](https://github.com/yuorme/tax-visualizer/pull/1127) | | |
| 8 | DC shows no number, blank states say why, New Mexico's two-quarter assumption is explained | DC is hatched | Normal | One |
| 5 | The bill and qualifying-share boxes for that rule. Closes #1113 | ME and IL owners say how much of a bill counts | Normal | One |
| 6 | New Jersey student exemption, with its question ([#1152](https://github.com/yuorme/tax-visualizer/issues/1152)) | $25 to $55 less for those families | Normal | One |
| 32 | Louisiana's care provider rating, 0 to 5 stars for each child. The engine has the rule | Families paying for care can finish Louisiana. A blank leaves a $100 range | Normal | One |
| 7 | Iowa and Utah assumed answers, with one box each ([#1153](https://github.com/yuorme/tax-visualizer/issues/1153)) | Both fill for working-age households | Normal | One |
| 30 | Refine usual answers, finish fixes deferred from #1164 and disclose Pennsylvania’s limit. | More states fill, each marked as assumed. Pennsylvania shows the $460 risk | Normal | Pair |
| 31 | Does someone claim you as a dependent, or could they? Three answers, below | No wrong total for a claimed ($393) or claimable ($580) adult | Normal | Pair |
| 19 | DC: rent, who pays it, child care when comparing, and the four senior bills | DC gets answers, still hatched | Normal | Pair |
| 20 | DC evidence and publication ([#916](https://github.com/yuorme/tax-visualizer/issues/916)) | 51 of 51 published | Complex | Pair |
| 17 | The three facts: a. how states use them, b. the card | Real answers replace assumed ones | Normal | Pair for a, one for b |
| 18 | One pension question, one rental question, one on other income | About 84 columns can fill with fewer questions | Normal | Pair |
| 23 | The senior example | "Show an example" | Normal | One |
| 9 | The new answer store and its random test, not connected | Nothing | Complex | Pair |
| 10 | Every accepted change goes through the store. The lock stays | Nothing | Complex | Pair |
| 11 | Move household, home, retirement and driving into it. The lock stays | Nothing | Complex | Pair |
| 12 | Move people and care. Delete the old code and the lock | One unfinished box no longer blocks the page | Complex | Pair |
| 21 | Bills for 25 more states, in two or three PRs | About 111 more columns can fill | Normal | Pair |
| 22 | Nebraska tax paid when comparing, with its four senior bills | About 15 more | Normal | One |
| 24 | CO, MO, then AK, SD, KS, MT. One PR for each rule | About 32 more. Closes #1108 | Normal | One each |
| 25 | New York City, Arkansas care, South Carolina student, Oregon birthday. One PR each | Fewer blanks for lower-income families | Normal | One each |
| 26 | Ohio medical cost split ([#664](https://github.com/yuorme/tax-visualizer/issues/664)) | A full Ohio total with medical costs entered | Normal | One |
| 27 | State income tax actually paid | Itemizers replace our estimate | Normal | Pair |
| 28 | Full dependent rules, with [#1147](https://github.com/yuorme/tax-visualizer/pull/1147). Extends step 31 | Right totals for a claimed worker | Normal | Pair |
| 29 | Michigan city tax on other income ([#821](https://github.com/yuorme/tax-visualizer/issues/821)) | A Michigan total for those incomes | Complex | Pair |

**Reviews.** **One** is one Astra high review. **Pair** is two blind first reviews, both Astra high, under
[Usage limits](../CLAUDE.md#usage-limits). Step 1 also gets a pair. Pair reviews for four or more independent
rule paths or a new shared state input. See [Launch](#launch) for the single PR covering steps 14–16.

**Steps 31 and 28.** Three separate answers for each adult, stored apart from blank:

| Answer | Step 31 |
| --- | --- |
| Someone claims you | Record the claim separately for step 28 |
| Someone could but doesn't | Sets `claimableAsDependent`. The saver's credit stays |
| Nobody could | Sets it to false |

The second answer changes tax: the [New Mexico filed example](verification/2026/us/p1022.md) goes from $220 to $800 with
no actual claim. #1147 removes the saver's credit from any claimable adult, so step 28 must use the first answer.

A blank assumes nobody could claim you. Show it beside the total.

### B. Shared files and what can run side by side

Steps sharing a file run one after another, including open PRs. The table records the original estimates.

| File | Steps |
| --- | --- |
| `src/ui/country/us-scenario.ts` | 1, 2, 5, 10 to 12, 17, 19, 28, 31 |
| `src/us/ui/topics/fields.ts` | 1, 2, #1164, 3, 5, 6, 7, 8 (New Mexico hint near line 1006), 10 to 12, 14 to 16, 17b, 18, 19, 22 to 32 |
| `src/us/ui/topics/editor.ts`, `src/us/ui/wages/` | 1, 2, #1164, 3, 8, 10 to 16, 31 |
| `src/us/ui/topics/estimate.ts` | #1164, 8, 13 to 16, 19 (DC care limit, read from home today), 23, 30, 31 |
| `src/us/contracts/household.ts` | 1, 5, 6, 7, 17a, 19, 21, 22, 24, 25, 27 to 31 |
| `src/us/engine/household/usual-answers.ts` | #1164, 7, 17a, 30, 31 |
| `tests/us/p1105/comparison.test.ts` | 5, 7, 19, 20, 21, 22, 24, 32 |

| While this runs | This can run beside it |
| --- | --- |
| 1, 2, #1164, 3 | 13 beside 3 if the files are separate |
| 14–16, 8, 5, 6, 32, 7, 30, 31, 19, 20, one at a time in that order | 9 in its own folder, and drafting #916 evidence before 20 |
| 17a | 9 |
| 17b, 18, 23, 10, 11, 12, 22, 24, one at a time | 21, except beside 22 and 24 |

New questions go in their own file beside `dc-care.ts`, with one line in `fields.ts`. 17a merges before its card, so
`restoreUsScenario` must refuse shared answers in links and device saves until 17b, as #1127 and #1128 did.

### C. Counts

The earlier study measured 541 blanks in 1,530 comparisons, then 463 with #1164. It projected 433 with
more usual answers and 381 after Iowa and Utah. The rows split those 381.

| Question | Who sees it | Level | Now | Later |
| --- | --- | --- | ---: | ---: |
| 1. The three facts (CO and MO, once step 24 adds their rules) | Everyone, once | Basic | 0 | 14 |
| 2. **What kind of pension is it?** | Anyone with a pension | Basic | 51 | 2 |
| 3. **Is it a private, unsubsidized rental in a building that pays property tax?** | Renters | Basic | 15 | 2 |
| 4. **Does anyone else live there, or is there other income or a tax or rent refund?** | Low-income homes and seniors in some states | Advanced | 18 | 1 |
| 5. A state's own question, such as New Hampshire's town or Idaho food credit months | People comparing that state | Advanced | 43 | 0 |
| 6. **What would the tax bill be on a home there?** | Senior owners, and all owners comparing Hawaii | Advanced | 76 | 123 |
| 7. Nebraska property tax paid in 2026 | Owners comparing Nebraska | Advanced | 0 | 15 |
| 8. Claims we don't offer yet: AK, CO, DC, KS, LA, SD | Mostly seniors, and families paying for care | Advanced | 0 | 21 |

Of the 178 "Later" columns, step 5 fills 8, step 19 fills 10 and step 32 fills 2. The other 158 are steps 21 (111),
22 (15) and 24 (32).

**Counts.** Measured on 24 December 2026 at `d16aa3c3`, alone and merged with #1164 at `5823f196`. The replay takes
the 30 launch cases against all 51 jurisdictions, with Florida as home (Washington for the Florida column). It keeps
one shared set of answers per household and adds the rows in the table's order. It enters $1,500 as the monthly
qualifying rent in row 3, says every pension is ordinary, and says No to each fact, so real visitors will fill fewer
columns. The second list isn't coded. I treated its answers as given, with New Mexico's conditions, which
removes 30 columns. Iowa and Utah each remove 26. So 433 and 381 are forecasts, and nobody has checked them
independently. "Later" assigns each remaining column to the answer its gap names, so it is a forecast. On `main` alone
541 are blank: the boxes we have fill 311 and 230 can't be filled, 220 of them in published states. The previous
version counted 578 at `35df7f2e`.

Older counts, not rerun: after moving home from Florida to Texas, 1,237 of 1,470 columns stayed complete, against
1,240 before. Counting senior examples as real totals would have left 391 blanks for senior owners alone or 107 for
everyone, against 578. That option would have extended the #794 decision to live totals.

### D. Shared facts and assumed answers

Prefer an explicit state answer, then a shared answer on the exact fact, then a marked usual answer.
These examples describe the earlier study.

| State question | Assumed | Only when | Shared No that settles it |
| --- | --- | --- | --- |
| VA disability pay | $0 | The adult has wages or an ordinary pension | Disability |
| WV disability; HI, OR, MN disability | No | As in #1164, including West Virginia's entered senior credit | Disability |
| WV surviving spouse | None | | Widowed |
| NE care credit | Not reserved | No child is named on a certificate | None |
| NJ taxed rental; CA renter's credit | Yes | CA: after its income and rent tests | None |
| OH past lump-sum distribution credit | None | Neither adult elects a lump sum this year | None |
| IA and UT past rent refunds | None | | None. They are receipts |
| PA permanently disabled | No | | Disability |
| ME 100% VA rating | No | | Disability or Service |
| CT renter grant last year | None | | None. It is a receipt |
| NJ job outside Social Security | No | Aged 62 or older | None |
| VT veteran | No | | Service |
| GA totally disabled | No | No pension is entered | Disability |
| OK disabled | No | No children | Disability |
| HI months present; usual rental | Over 9 months; yes | No rent amount is assumed | None |
| NM other household income | $0 | Never for a single parent | None |
| NM paid day care | None | No care cost is entered, or one spouse doesn't work | None |
| WV property credit program | None | "No disability" holds. An entered amount always counts | None |

OK and KS earned income credit received is settled from entered facts, or asked.
**Pennsylvania, step 30.** The rebate has one claimant, and either spouse can be it. The engine applies the widowed age
test (50) to the first adult only. This is an existing error, run at `d16aa3c3`: joint renters with $19,000 wages and
line 13, $12,000 qualifying rent, landlord tax paid, no disability, premiums, spending or miles, and widowed Yes.

| Ages, in order | Widowed Yes | Blank or No |
| --- | ---: | ---: |
| 55, 49 | $1,264.67 | $1,724.67 |
| 49, 55 | **$1,724.67**, $460 too high | $1,724.67 |

[Same-year widowhood and remarriage](verification/2026/us/p1173-pa.md) are outside coverage. Disclose the
limitation without adding a question. Preserve saved `claimantAge` values.

Step 17a rechecks affected totals after a Yes, including receipts in CT, IA and UT and New Mexico's other income
and day care. Keep Not sure distinct from No. Use marked assumptions for remaining blanks.

**Storage.** The contract and links carry each fact's answer and the ids of the adults it covers. Assumed answers are
worked out for each state at pricing time. They are never saved as entries, and a shared No is never written into a
state's field.

**The California–province card** treats an entry it doesn't know as outside its scope. Let No and Not sure through. Yes
takes the household outside, with a plain reason.

**Step 18** uses shared answers only for identical questions. Keep assumed amounts distinct from entries.

**Must-pass cases.** The Vermont $250 household. Check disclosure for both Pennsylvania spouse orders. A
Florida head of household with $15,000 wages, a six-year-old, $3,000 care and no New Mexico care days: No to all three
must leave other income independent. Compare −$1,451.93 with no other income and −$996.24 with $20,000.

### E. The answer store

A module with no page access, `src/us/ui/answers/store.ts`. `UsScenario` has no ids for care statements or bills, so
the saved snapshot keeps them beside it.

```ts
type Snapshot = {                    // saved together in localStorage on every accepted change
  revision: string;                  // new each time
  household: UsScenario;             // the only thing priced or ordered; holds the shared answers
  rows: Record<ListKey, RowId[]>;    // ordered ids, one for each care statement, fee row or payer row
  bills: Record<BillKey, number>;    // version, raised when a bill is replaced, cleared or moved
  assumed: FieldKey[];               // starting values nobody typed; extends today's `defaults`
  nextId: number;                    // never goes back
};
type Drafts = {                      // sessionStorage, this tab only
  revision: string;                  // the snapshot these edits belong to
  nextId: number;                    // the counter again, saved as soon as an id is given out
  open: Record<GroupId, { text: Record<Field, string>; touched: Field[]; error: string }>;
};
apply(state, action): State;         // type, leave, clear, undo, add, remove, move, setTenure, setStatus
```

- A `GroupId` names a person, a row id or a bill version. Household groups have one too, such as DC's payer split.
- **Reload with two equal rows.** Accept two identical New Mexico rows, leave the second fee unfinished, reload, delete
  the first. The draft must still belong to the second row. This is a fixed test.
- **Reload with an unfinished person.** Restore the larger of the two `nextId` values before giving out an id. Add a
  child, leave the age unfinished, reload, add another: the ids must differ. This is a fixed test.
- **Another tab.** The tab keeps a copy of its own snapshot with its drafts, and reloads from that. If the revisions
  don't match, drop the drafts and say so. Another tab's save never absorbs them.
- **Links** carry the household, `assumed` and shared answers, never drafts or row ids. Ids are made on opening.
- **Old links and device saves must still open** with the same totals. Replay the 1,530 launch links and saves from
  before each store step. A link without `assumed` treats every age it holds as typed.
- **Calculator requests** carry the revision and the view (region and compared state). Switching the compared state
  doesn't change the household, so a revision alone would accept a late reply.
- `leave` checks the group, `parseScenario`, field limits and the encoded link. It accepts the whole group or none. A
  child's care days across all statements may not exceed 365.
- Removing, moving or changing tenure deletes dependants first, then rechecks the open groups that remain.
- Age during care follows the child's age until someone types it, even if they type the same number.
- Region, topic and level live outside the store. "Completes IA, UT" labels come from the calculator's last reply.

**The random test** makes at least 100,000 random edits, reloads and link opens. A separate, simpler model predicts each
result. A group can span two cards, such as a child's age and age during care, so both stay reachable.

The rules, by number, for the table below: **1** a group counts only when all of it is valid and left. **2** nothing is
accepted unless the household is valid and its link opens. **3** identities are permanent. **4** "Not answered" isn't
"No". **5** changing the view changes nothing. **6** no answer is rewritten; conflicts are flagged. **7** a reload keeps
unfinished people. **8** typed and assumed values stay apart.

**How each failure class is prevented.** The exact sequences are in the reviews of #1115, #1120, #1122 and #1164. Each
becomes a fixed test before the writer it covers is switched.

| Class | Examples | Rule |
| --- | --- | --- |
| Counted too early | $2 from "2,300"; Idaho months 12 to 13 | 1 |
| Stranded group | Social Security without its taxable part; new spouse; days before a fee | 1 |
| Several care statements | 300 + 10 days changed to 100 + 20; third row undoing the first ($112, $120) | 1, 2 |
| Invalid household or link | 360 + 10 days; Indiana pension or Nebraska premium above its total; four children with 300 fee rows each | 2 |
| Wrong owner | Days moved to a sibling ($280, $288, $420, $572); replacement child inherited answers ($155, $220) or a Nebraska certificate ($737); replacement spouse inherited Hawaii's ($398) | 3 |
| Old answers came back | Bill amounts in MA, RI, ME; removed care returned as "Other person" ($1,050); Maine limits after a move | 3 |
| Missing became No | Erased New Mexico days (−$5,849) | 4 |
| Lost when the page changed | $1,000 bill edit; New Mexico days ($288); old Home boxes after a topic switch; pending answers after a home change ($863) | 5 |
| Rewritten | Age 13, 14, 13 (Texas $1,050); Maine split ($210); rejected 11.5 overwritten | 6 |
| Lost on reload | Second child while the first has no age; new wages mixed with an old bill ($7,691 or $10,086) | 7 |
| Typed taken for assumed | Care age typed as 5, reload, then year-end age corrected to 6 (Arkansas $210) | 8 |

The nine deliberate faults are: drop a keystroke, reuse a row, reorder commits, lose a finished child, delete on a
view change, tidy a conflict, revive cleared data on reload, accept a late reply, and forget that an answer was typed.
The test must catch each one. Steps 1 to 3 must pass every sequence that fails on main today.

### F. DC, the example and the missing inputs

**DC, step 19.** The engine half merged in #1128. In one PR or box first:
- the question in [the DC renter note](verification/2026/us/p928-dc-renters.md#the-question-to-ask), with who pays the
  rent for a couple, on the Home card at Basic, for renters who live in or compare DC (up to $1,475);
- the `dc-care.ts` entries when DC is only compared. `topicEstimate` reads the DC care age limit from the home state
  today, so it must read DC's;
- the four DC senior owner bills, taken out of step 21, with their relief rules;
- removal of the `dcRental` gate in `restoreUsScenario`.

**DC, step 20.** After 19: add the rental answers for the six renter cases to
`data/us/2026/publication/profiles.yaml`, finish the independent rows in
[the DC evidence](verification/2026/us/p736-dc.md) for #916, add US-DC to `verifiedJurisdictions` there for #736, then
run `npm run verify:publication -- --write`. Without `--write` the command only checks.

**The example, step 23.** A separate, named calculation using `seniorResidence: "launch-2026"`. That flag also assumes
prior income, disability and pension facts, so never set it on the household.

**Bills, step 21.** One row per state in `comparisonBills` creates a live box at once. So each state's relief and
qualifying-payment rules must be in the same PR or earlier.

**Inputs the page lacks**

| Input | Where it goes | Why |
| --- | --- | --- |
| DC rent: full rent, helped by a program, or public or exempt housing ([#928](https://github.com/yuorme/tax-visualizer/issues/928)) | Home, Basic, renters who live in or compare DC | Up to $1,475. DC can't publish without it |
| DC child care details when comparing ([#916](https://github.com/yuorme/tax-visualizer/issues/916)) | Children & care | Only a DC home has them today |
| Iowa and Utah past rent refunds ([#1153](https://github.com/yuorme/tax-visualizer/issues/1153)) | One small box each, Home, Advanced | Blank for every working-age household today |
| New Jersey college student ([#1152](https://github.com/yuorme/tax-visualizer/issues/1152)) | One question beside the child's student box | $25 to $55 |
| State income tax actually paid | Deductions, Advanced, home state only | Only DC has it. Others use an estimate |
| Someone else claims you as a dependent ([#1147](https://github.com/yuorme/tax-visualizer/pull/1147)) | Special situations, per adult | $393 if claimed, $580 if only claimable. Step 28 prices both |
| Ohio medical costs: what no employer plan or Medicare could cover ([#664](https://github.com/yuorme/tax-visualizer/issues/664)) | Deductions, Advanced | Ohio shows a subtotal only: $89 to $169 |
| Michigan city tax on other income ([#821](https://github.com/yuorme/tax-visualizer/issues/821)) | Pension payment type, plus boxes for investment and business income | Up to $185 at $75,000. The new income also changes federal and state tax |
| Colorado and Missouri disability and survivor claims | The three facts, then one state question | $1,178 to $1,550 |
| Louisiana care rating; Arkansas certified care | Children & care | Up to $6,000 and $420 |
| New York City resident | Home, people comparing New York | Up to $2,475 |
| Oregon child born on 1 January; South Carolina spouse a full-time student | Children & care | $240 to $480; $210 to $420 |
| Montana refundable credits received | Retirement, age 62 or older | Up to $1,082 |

Ohio's engine half exists (`ohMedicalPremiums`). The [Ohio note](verification/2026/us/p664-oh.md) has the wording. A
single yes or no can't describe a part-year plan. The amounts are the largest found in the studies, not limits.

### G. Files and tests

| Step | Beyond the files in B | Tests |
| ---: | --- | --- |
| 1 | `src/us/contracts/household.ts` | Typing, 365-day, field-limit and link-size cases, failing on main first |
| 2 | `src/us/ui/wages/fields.ts` | A browser test for each row of section 1 it fixes, and the three named tests below. Every group finished and undone, including linked boxes on two cards |
| 3 | `src/us/contracts/property-amounts.ts`, `src/us/ui/people.ts`, `src/us/ui/cleared.ts` | [Inventory and totals](verification/2026/us/p1201.md), clear, replace, move, own to rent to own, hidden box, same bill, departing people and Undo |
| 5 | `src/us/contracts/household.ts`: move ME and IL from the saved list to `comparisonBills`, remove their gate | All #1120 cases, with $150, $175 and $650 for the $19 one. Rejected share, first digit, newer valid $500, hidden age. Bill and share box appear together |
| 6, 7 | IA already has a home-only field. UT has none. NJ needs one per child | New golden cases for each state, at home and compared. Assumed, typed and cleared |
| 8 | Publication status bundled by `scripts/build.ts` | No withheld amount in text, labels, table, order or pair. Every gap has plain wording. Engine comparisons don't change |
| 9 | | The random test, the fixed sequences and nine faults |
| 10–12 | | The same sequences in a browser. The 1,530 columns don't change. Cards that share a group stay locked until both have moved |
| 13 | | Parts add to the total, refunds included. Illinois shows its $410 |
| 14–16 | `src/ui/styles.css`, `tests/e2e/` | 375, 430 and desktop, both themes, 450 px tall, keyboard only. The default axe rules at 0, including labels that don't match their visible text |
| 17 | | Each fact blank, No, Yes and Not sure, per adult, all states at once, after a move and after adding an adult. The must-pass cases in D. The pair |
| 18, 19 | | Every state at once, home and compared, saved, cleared and reopened |
| 20 | | Independent evidence, then `npm run verify:publication -- --write`. Home, column and editor paths |
| 21 | Relief and qualifying-payment rules for each state | Bill at home and compared, zero, cleared, moved, and each state's relief |
| 22 | The Nebraska bill row, for four senior columns | Paid, zero, blank. Prior-home payments |
| 23 | `src/us/data/senior-residences.ts` | Never in the chart, order, saved household or link. Ages 65, 66, 74 and 75 |
| 24, 25 | The OR field exists. AR waits for [#1161](https://github.com/yuorme/tax-visualizer/pull/1161) | New golden cases for each state, at home and compared. The published known-gap list is empty after 24 |
| 32 | The field and rule exist | Both children, at home and compared, renter and owner: each rated alone, both, zeros and blank. The [LA note](verification/2026/us/p736-ms-la.md) has the totals |
| 30 | `src/us/engine/state/credits/regions/ne/pennsylvania.ts` | Both spouse orders, and the missing answers together. Each condition in D, met and not met. Every new assumption shown at home, compared and in the chart |
| 31 | | All three answers and blank, for each adult, in a link and after a reload. The New Mexico $220 and $800 example. The saver's credit under each answer |
| 26–29 | | Worked return for each, at home and compared. Blank keeps today's result |

**Step 2's three named tests,** from the [#1164](https://github.com/yuorme/tax-visualizer/pull/1164) review. The first two
are hidden on `main` behind a blank total. The third is wrong on `main` today.
- **Pending answer, home change.** A California renter blanks the wage, answers No on renter eligibility, moves to
  Texas, restores the wage and returns. The No must survive. The same sequence on Virginia disability pay costs $863.
- **Replacement spouse.** In Hawaii, earner 2 is certified. With another box invalid, go to single, then joint, and
  enter a new earner 2. They must start unanswered ($398 too low otherwise).
- **Nebraska certificate.** Certify a five-year-old, remove the child, reload, add a two-year-old. The new child must
  not get the old id or the certificate ($737 too low otherwise).

A test compares all 1,530 columns before and after steps 8 to 16. No finished total may change.

**Size.** `fields.ts` has 3,735 lines and `editor.ts` 999, so step 11 wraps the existing fields in one adapter instead
of rewriting them. It may still need splitting by card.

**Limits.** The $1,000, $420, Vermont, Oregon, Arkansas, 370-day and link-size results were reproduced for the first
version, and `editor.ts` hasn't changed since. This update reran the first-visit, retired-owner and DC results. The
other amounts come from the reviews of #1115, #1120 and #1122, #1152 and the #1153 study. An axe run with the
default rules flagged label mismatches in 112 of 120 mockup views, so the mockups are not a clean accessibility
reference.
