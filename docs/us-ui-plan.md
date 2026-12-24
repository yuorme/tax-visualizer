# Finishing the US entry form and results

Plan, updated 24 December 2026 with your decisions, for
[#1113](https://github.com/yuorme/tax-visualizer/issues/1113) and
[#1108](https://github.com/yuorme/tax-visualizer/issues/1108). It follows P9a to P12 in [the first US
plan](us-scoping.md). Sections 1 to 7 are for you. Section 8 is for the coders.

**In short:**
- Stop the wrong totals first. Then give the form one place to keep answers. Then move the page to the layout the
  Canadian page already has.
- Ask about disability, uniformed service and being widowed once. A real answer replaces what the page assumes.
- Never show a number for a state whose checks haven't passed. Never count an example as a real total.
- Section 6 lists the steps in order, which ones launch needs, and which you merge.

Words used here:
- A **column** is one household in one state. The launch set has 30 households, so 51 jurisdictions make 1,530
  columns.
- A state is **blank** when a missing answer could change its total.
- An **assumed answer** is the usual answer to a rare question. You approved a list of them. The page shows each one
  and lets the visitor change it.
- A state is **withheld** when our own checks for it haven't passed. 50 of 51 are published. Only DC is withheld.

## 1. What works and what goes wrong

**Works.** Nothing scrolls sideways. The chart, totals, topics, share links and California–province card all work.
Most states give a working-age household a total with no extra questions.

**Goes wrong today:**

| Problem | Effect on the yearly total |
| --- | --- |
| Type 2,300 over a bill, then switch region | **$2** is saved as the bill |
| Edit a comparison bill while another box is invalid, then switch region | The edit is lost. New Mexico is **$1,000** too high |
| Remove a child or a care person after a rejected edit | Their care days move to someone else, or their claim stays: **$280 to $572** |
| Replace a bill in MA, RI or ME | Old credit amounts stay on the new bill: **$2,890, $715, $2,000** |
| Change a child's age from 13 to 14 and back | The form rewrites the age during care. Texas rises from $5,291 to **$6,341** |
| Type New Mexico care days, then erase them | "Not answered" turns into "no claim", and a blank state shows **−$5,849** |
| Own a home in Maine or Illinois on a large lot | The whole bill counts towards the credit: up to **$1,000** |
| Have a college student in New Jersey | An exemption is missing: **$25 to $55** too high |
| Look at DC | A $75,000 single owner sees $22,061, though DC is withheld |
| Clear one wage box | The whole chart and every total disappear |
| A state is blank | The reason is internal wording, such as "Iowa surtax requires IA 1040 line 18" |
| First visit | Wages are $0 and 16 of 51 states are blank |
| A retired single owner compares states | **49 of 51 states are blank** |

The page is also over 4,000 px long on a phone, so the chart scrolls out of sight while you edit.

## 2. How the form will hold answers

**The cause.** An answer can sit in three places today: the last valid household, the boxes on screen, and a list of
rejected edits filed by row number. When the screen is rebuilt or a row moves, the three disagree.

**The fix has two stages:**

1. **A guard.** While one group of boxes is unfinished, everything else locks until Done or Undo. This stops the errors
   above but is a little annoying.
2. **One household plus open edits.** The page keeps one accepted household. Each unfinished group is kept beside it,
   filed under its person, care statement or bill. Other boxes stay usable. The lock goes when the last card has moved.

**A group is what must be finished together:** a person's age and pay, Social Security and its taxable part, a care
statement's days and fee, a bill and its credit amounts. A group can span two cards. A child's age and their age during
care are linked, so you can always reach both.

**While a group is unfinished** the last finished totals stay on screen, with a pinned notice such as "Earner 2 isn't
finished. Using $58,000."

**Rules:**

1. A group counts only when all of it is valid, and only after you leave it or press Enter. Undo restores its last
   accepted values.
2. Nothing is accepted, saved or copied unless the whole household is valid and its link opens again.
3. Every person, care statement and bill has a permanent identity. Removing or moving one deletes what belongs to it
   in the same step, and nothing passes to its neighbour.
4. "Not answered" and "No" stay different. Erasing a box never means No.
5. Switching region, topic or level changes nothing.
6. The form never rewrites an answer. Two answers that conflict both stay and are flagged.
7. A reload brings back half-finished people as well as finished ones. Unfinished text is never priced or shared.
8. The page remembers whether you typed an answer or it was assumed, through a reload and in a link. Only an assumed
   one follows a later change. Losing that difference moves an Arkansas family's tax by $210.

**Privacy.** The finished household is saved on your device, as today. Unfinished entries stay in the browser tab
where you typed them and go when you close it. Neither is sent anywhere. Opening a link, or going Back to another
household, drops unfinished entries. A tooltip says so.

**The test.** A program makes at least 100,000 random edits, reloads and link opens, and a separate, simpler model
predicts each result. Every past failure runs first.

## 3. The missing questions

### Three facts, asked once

| Fact | The question must cover |
| --- | --- |
| **Disability** | Any adult disabled, blind or deaf, or paid for a disability (including a VA rating), since January 2024 |
| **Service** | Any adult who ever served in a US uniformed service, including the NOAA and Public Health Service corps |
| **Widowed** | Any adult ever widowed, even if they have since remarried |

Each takes No, Yes or Not sure. One button answers "No to all three". The wide wording matters. Asking only about
"military service" costs a Public Health Service veteran $250 in Vermont. Asking "are you widowed" can cost a
remarried couple $460 in Pennsylvania.

### How they work with the assumed answers

[#1164](https://github.com/yuorme/tax-visualizer/pull/1164) (open) adds your first list of assumed answers. You
approved a second list on 24 December in [#1153](https://github.com/yuorme/tax-visualizer/issues/1153).
A state uses the first of these it finds:

1. The visitor's own answer to that state's question.
2. **No** to the shared fact. It settles the state's question, and any "assumed" note goes away.
3. The approved assumed answer, if the shared fact is blank or **Not sure**. Not sure also lists the state's question,
   so it can be answered.
4. Otherwise the state is blank and asks its question.

**Yes** switches off every assumption the fact touches, for every adult. Those states ask their own question and stay
blank until it's answered. So an assumption can never contradict a shared answer.

| Shared fact | Assumed answers it controls |
| --- | --- |
| Disability | GA, HI, ME, MN, OK, OR, PA, VA and WV disability; CT renter grant; IA past rent refunds; NM other income and day care |
| Service | VT veteran; ME 100% VA rating; NM other income (VA benefits) |
| Widowed | WV surviving spouse; CT renter grant; UT past rent refund |

Where two facts share a state question, both must be No to settle it. IA, UT and CT also paid older people last year,
so for them No settles only younger households. A new adult isn't covered by an earlier No, so the page asks again.

### What each question fills

I reran the count on `main` with #1164 added. Blank columns fall from 541 to 463. Your second list takes them to about
433, and Iowa and Utah to about 381. The rows below split those 381. "Later" needs tax-engine work first.

| Question | Who sees it | Level | Now | Later |
| --- | --- | --- | ---: | ---: |
| 1. The three facts | Everyone, once | Basic | 0 | 14 |
| 2. **What kind of pension is it?** | Anyone with a pension | Basic | 51 | 2 |
| 3. **Is it a private, unsubsidized rental in a building that pays property tax?** | Renters | Basic | 15 | 2 |
| 4. **Does anyone else live there, or is there other income or a tax or rent refund?** | Low-income homes and seniors in some states | Advanced | 18 | 1 |
| 5. A state's own question, such as New Hampshire's town or Idaho food credit months | People comparing that state | Advanced | 43 | 0 |
| 6. **What would the tax bill be on a home there?** | Senior owners, and all owners comparing Hawaii | Advanced | 76 | 123 |
| 7. Nebraska property tax paid in 2026 | Owners comparing Nebraska | Advanced | 0 | 15 |
| 8. Claims we don't offer yet: AK, CO, DC, KS, LA, SD | Mostly seniors, and families paying for care | Advanced | 0 | 21 |

**The three facts changed purpose.** In the last version they filled 72 columns. The assumed answers now fill those.
The facts are still worth asking, because they correct an assumption that is wrong for that visitor. A Virginia couple
with disability pay would otherwise see up to $2,300 too much tax.

### Other inputs the page lacks

| Input | Where it goes | Why |
| --- | --- | --- |
| DC rent: full rent, helped by a program, or public or exempt housing ([#928](https://github.com/yuorme/tax-visualizer/issues/928)) | Home, Basic, renters who live in or compare DC | Up to $1,475. DC can't publish without it |
| DC child care details when comparing ([#916](https://github.com/yuorme/tax-visualizer/issues/916)) | Children & care | Only a DC home has them today |
| Iowa and Utah past rent refunds ([#1153](https://github.com/yuorme/tax-visualizer/issues/1153)) | One small box each, Home, Advanced | Blank for every working-age household today |
| New Jersey college student ([#1152](https://github.com/yuorme/tax-visualizer/issues/1152)) | One question beside the child's student box | $25 to $55 |
| State income tax actually paid | Deductions, Advanced, home state only | Only DC has it. Others use an estimate |
| Someone else claims you as a dependent ([#1147](https://github.com/yuorme/tax-visualizer/pull/1147)) | Special situations, per adult | It must ask "does claim", not "could claim": $393 |
| Ohio medical costs: what no employer plan or Medicare could cover ([#664](https://github.com/yuorme/tax-visualizer/issues/664)) | Deductions, Advanced | Ohio shows a subtotal only: $89 to $169 |
| Michigan city tax on other income ([#821](https://github.com/yuorme/tax-visualizer/issues/821)) | Pension payment type, plus boxes for investment and business income | Up to $185 at $75,000. The new income also changes federal and state tax |
| Nine rarer questions in AR, CO, LA, MO, MT, NY, OR and SC | Listed in section 8 | $210 to $6,000 |

The amounts are the largest found in the studies, not proven limits.

## 4. The layout

You chose B, the Canadian page's layout. It is what [#347](https://github.com/yuorme/tax-visualizer/issues/347)
agreed, with the topics regrouped.

- **Desktop.** The form is on the left. The results stay in view on the right: home and comparison totals, the regional
  chart with its stacked breakdown, and a table.
- **Phone.** The chart and both totals stay pinned at the top, and pay comes next. The pinned part lets go on very
  short screens.
- **People first.** A row of tabs holds each adult and child, with Add. Each child's care sits with that child.
- **Six cards:** Children & care, Home, Retirement, Spending & driving, Special situations (the three facts) and
  Deductions. Each shows a short summary, such as "Own · $8,200 bill".
- **Blank states** show a dashed "?" and one line says how many states need answers, with an Answer button. A withheld
  state is hatched and says "Not published yet".
- **Assumed answers** are listed beside the total they affect, each with a link to its box.
- **Senior owners** with no bill for a state see it blank, with "Enter bill" and "Show an example". The example is
  labelled and sits outside the chart.
- **Kept from #347:** Basic and Advanced last for one visit, hidden values have a Show button, and everything works by
  keyboard. The chart is one Tab stop with arrow keys.

The mockups are in the pull request description. They are static, use older figures, and still show Ohio and
Wisconsin as unpublished.

## 5. Shortlist and pair follow-ups

None of these is needed for launch:
- **[#437](https://github.com/yuorme/tax-visualizer/issues/437), shortlist across regions.** The five regions already
  reach every state.
- **[#756](https://github.com/yuorme/tax-visualizer/issues/756), extra overrides for the California–province pair.** It
  changes one card for one state.
- **[#757](https://github.com/yuorme/tax-visualizer/issues/757), the pair in Canadian dollars.** It adds a second way
  to enter the same wages, so it waits until answers live in one place.

## 6. Steps in order

Opus 5.6 codes them. Each starts from main and leaves it working. None is stacked.

**How to read the table.** Steps in the same **lane** share files, so only one runs at a time. Section 8 shows what
can run side by side. **Pair** means two blind first reviews, Astra high and Opus high. **One** means one Astra high
review. "a" and "b" are separate PRs.

| # | Step | What you see afterwards | Lane | Class | Review | Launch |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | Check before accepting ([#1165](https://github.com/yuorme/tax-visualizer/issues/1165), being coded) | No more $2 bills or links that open Canada | Form | Normal | Pair | Yes |
| 2 | Guard: lock around one group, permanent identities, recover half-finished people | The $280 to $1,050 errors are gone. Totals stay while you edit | Form | Complex | Pair | Yes |
| 3 | Clear old credit amounts when a bill is replaced, cleared or moved | MA, RI and ME are right after a new bill | Form | Normal | One | Yes |
| 4 | Maine and Illinois tax rule | **Done** in [#1127](https://github.com/yuorme/tax-visualizer/pull/1127) | | | | Done |
| 5 | The bill and qualifying-share boxes for that rule. Closes #1113 | ME and IL owners can say how much of a bill counts | Form | Normal | One | Yes |
| 6 | New Jersey student exemption: a. tax rule, b. question | NJ families with a college student pay $25 to $55 less | Engine, Form | Normal | One | Yes |
| 7 | Iowa and Utah: a. assumed answer, b. one box each | Both states fill for working-age households | Engine, Form | Normal | One | Yes |
| 8 | DC shows no number, and blank states say why in plain words | DC is hatched. New Mexico's tooltip explains its quarter-ends | Results | Normal | One | Yes |
| 9 | The new answer store and its random test, not connected | Nothing | Store | Complex | Pair | Yes |
| 10 | Every accepted change goes through the store. The lock stays | Nothing | Form | Complex | Pair | Yes |
| 11 | Move household, home, retirement and driving into it. The lock stays | Nothing | Form | Complex | Pair | Yes |
| 12 | Move people and care. Delete the old code and the lock | One unfinished box no longer blocks the page | Form | Complex | Pair | Yes |
| 13 | Calculator sends amounts by type, applied credits, assumed answers and which states can be ordered | Nothing | Results | Normal | One | Yes |
| 14 | Layout: frame, results beside the form, pinned phone chart | Direction B, with the $75,000 first visit | Form, Results | Complex, **you merge** | Pair | Yes |
| 15 | Layout: people, children and care, home | Each child's care sits with the child | Form, Results | Complex, **you merge** | Pair | Yes |
| 16 | Layout: other cards, results table, list of assumed answers | The rest of B | Form, Results | Normal, **you merge** | Pair | Yes |
| 17 | The three facts: a. how states use them, b. the card | Real answers replace assumed ones | Engine, Form | Normal | Pair for a, one for b | Yes |
| 18 | Pension, rental and other-income questions | About 84 columns can fill | Form | Normal | One | Yes |
| 19 | DC rent and DC child care questions | DC gets answers, still hatched | Form | Normal | One | Yes |
| 20 | Publish DC when its own checks pass | 51 of 51 published | Evidence | Data | One | Yes |
| 21 | Bills for 26 more states and DC, in two or three PRs | About 115 more columns can fill | Engine | Normal | Pair | Yes |
| 22 | Nebraska tax paid when comparing: a. rule, b. box | About 15 more | Engine, Form | Normal | One | Yes |
| 23 | The senior example | "Show an example" for owners aged 66 to 74 | Form, Results | Normal | One | Yes |
| 24 | Last state questions for launch households: CO, MO, LA, then AK, SD, KS, MT. Closes #1108 | About 34 more. Every launch column can fill | Engine, Form | Normal | One | Yes |
| 25 | New York City, Arkansas care, South Carolina student, Oregon birthday | Fewer blank states for lower-income families | Engine, Form | Normal | One | Later |
| 26 | Ohio medical cost split | A full Ohio total with medical costs entered | Form | Normal | One | Later |
| 27 | State income tax actually paid | Itemizers can replace our estimate | Engine, Form | Normal | Pair | Later |
| 28 | Someone else claims you as a dependent, with #1147 | Right totals for a working dependent | Engine, Form | Normal | Pair | Later |
| 29 | Michigan city tax on other income (#821) | A Michigan total for those incomes | Engine, Form | Complex | Pair | Later |

**Launch and later.** The "Later" steps leave a state blank or use an estimate the page describes. One is different:
until step 28 the page treats nobody as someone else's dependent, so step 16 adds that to the listed assumptions.
If launch can't wait, steps 9 to 12 could follow it. The guard already keeps totals right, but step 15 would then be
partly redone.

A test compares all 1,530 columns before and after steps 8 to 16. No finished household may change.

## 7. Decisions

### Decided

All on 24 December 2026.

1. **Layout:** B, the Canadian page's layout.
2. **Senior owners with no bill:** the state stays blank, with a labelled example they can open. It stays out of the
   chart, the order of states, saved households and links. The facts you allowed on 12 December for our own launch
   checks ([#794](https://github.com/yuorme/tax-visualizer/issues/794)) stay in those checks.
3. **Holding answers:** the guard first, then one household plus open edits. The lock goes when the last card moves.
4. **While an answer is unfinished:** the last finished totals stay, with a pinned "still using $58,000" notice.
5. **Three facts asked once:** disability, uniformed service and being widowed, with "No to all three". Yes or Not sure
   opens each state's own questions. Not sure keeps an approved assumption until the visitor answers.

### Defaults unless you change them

6. **First visit:** a $75,000 single owner, marked as an example, as in Canada. Not $0 wages.
7. **Reload:** unfinished work comes back, marked unfinished. Otherwise a half-added spouse is lost.
8. **Copy link with an unfinished answer:** it shares the last finished household and says so.
9. **Order of states:** by region, lowest total first. A full ranking can follow with the shortlist.
10. **California–province card:** its own results tab.
11. **#437, #756 and #757:** after launch, in that order.

**One question for later.** Five blanks in steps 24 and 25 have a clear usual answer: two in Colorado and one each in
Missouri, Oregon and South Carolina. They aren't on your approved lists, so the page will ask until you say otherwise.

## 8. Technical detail

**Counts.** Measured on 24 December 2026 at `d16aa3c3`, alone and merged with #1164 at `5823f196`. The replay takes the
30 launch cases against all 51 jurisdictions, with Florida as home (Washington for the Florida column). It keeps one
shared set of answers per household and adds the table's rows in the printed order. It enters $1,500 as the monthly
qualifying rent in row 3, says every pension is ordinary, and says No to each fact, so real visitors will fill fewer
columns. The second approved list isn't coded. I treated its answers as given, which removes 30 columns. Iowa and Utah
each remove 26. "Later" assigns each remaining column to the answer its gap names, so it is a forecast. On `main` alone
541 are blank: the boxes we have fill 311 and 230 can't be filled, 220 of them in published states. The previous version
counted 578 at `35df7f2e`.

Older counts, not rerun: after moving home from Florida to Texas, 1,237 of 1,470 columns stayed complete, against
1,240 before. Counting senior examples as real totals would have left 391 blanks for senior owners alone or 107 for
everyone, against 578. That option would have extended the #794 decision to live totals.

**The example (step 23).** It is a separate, named calculation using `seniorResidence: "launch-2026"`. That flag also
assumes prior income, disability and pension facts, so it must never be set on the household. The assumed homes cover
owners whose oldest adult is 66 to 74 at year end, with nobody blind. Others see "Enter bill" only.

**The shared facts (step 17).** Store each fact as No, Yes or Not sure with the ids of the adults it covered. An absent
fact keeps today's result, so saved links don't change.
- `src/us/engine/household/usual-answers.ts` applies the order in section 3 and drops an assumption on Yes.
- The other assumed answers don't depend on these facts: CA, NE, NJ, OH, and Hawaii months and rental. Oregon hours,
  age during care, New Mexico quarter-ends and Idaho food credit months also stay separate questions.
- A No is never written into a state's own field. Changing it to Yes or adding an adult then retracts it cleanly.
- A state's typed answer stays and wins. If it conflicts with the shared fact, flag both.
- Check each question's wording against that state's form, for each year it asks about.
- The California–province card (`src/us/ui/pair/scenario.ts`) treats any entry it doesn't know as outside its scope.
  Let No and Not sure through. Yes takes the household outside, with a plain reason.

**DC (steps 19 and 20).** The engine half merged in #1128. Step 19 adds the question worded in
[the DC renter note](verification/2026/us/p928-dc-renters.md#the-question-to-ask), including who pays the rent for a
couple, and removes the `dcRental` gate in `restoreUsScenario`. It also offers the `dc-care.ts` entries when DC is only
compared. Step 20 needs the independent rows described in [the DC evidence](verification/2026/us/p736-dc.md).

**Ohio (step 26).** The engine reads `ohMedicalPremiums` already. The
[Ohio note](verification/2026/us/p664-oh.md) has the wording. A single yes or no can't describe a part-year plan.

**The store.** A module with no page access, `src/us/ui/answers/store.ts`:

```ts
type Store = {
  household: UsScenario;             // accepted; the only thing priced, ordered or shared
  assumed: Set<FieldId>;             // accepted values nobody typed, keyed by permanent identity
  open: Map<GroupId, OpenGroup>;     // GroupId names a person, care statement or bill version
  nextId: number;                    // never goes back
};
type OpenGroup = { text: Record<Field, string>; error: string; accepted: Partial<UsScenario> };
apply(store, action): Store;         // type, leave, clear, undo, add, remove, move, setTenure, setStatus
```

- Region, topic, level and comparison state live outside the store.
- `leave` checks the group, `parseScenario`, field limits and the encoded link (`MAX_SCENARIO_HASH_LENGTH`). It then
  accepts the whole group or none of it. A child's care days across all statements may not exceed 365.
- Removing, moving or changing tenure deletes dependants first, then rechecks the open groups that remain.
- Age during care follows the child's age until someone types it, even if they type the same number. Links carry
  `assumed` too, which extends today's `defaults` list. An older link without it treats every age it holds as typed.
- The accepted household is saved in `localStorage`, as now. Open groups and `nextId` go in `sessionStorage`, tied to
  the history entry, so another tab or a pasted link never picks them up. An incoming link or Back replaces everything.
- Replies from the calculator carry the household's version. Older ones are ignored, also after a link replaces it.
- "Completes IA, UT" labels come from the calculator's last reply, never from a guess.

**How each failure class is prevented.** The exact sequences are in the reviews of #1115, #1120 and #1122. Each
becomes a fixed test before the writer it covers is switched.

| Class | Examples | Rule |
| --- | --- | --- |
| Counted too early | $2 from "2,300"; Idaho months 12 to 13 | 1 |
| Stranded group | Social Security without its taxable part; new spouse; days before a fee | 1 |
| Several care statements | 300 + 10 days changed to 100 + 20; third row undoing the first ($112, $120) | 1, 2 |
| Invalid household or link | 360 + 10 days; Indiana pension or Nebraska premium above its total; four children with 300 fee rows each | 2 |
| Wrong owner | Days moved to a sibling ($280, $288, $420, $572); replacement child inherited answers ($155, $220) | 3 |
| Old answers came back | Bill amounts in MA, RI, ME; removed care returned as "Other person" ($1,050); Maine limits after a move | 3 |
| Missing became No | Erased New Mexico days (−$5,849) | 4 |
| Lost when the page changed | $1,000 bill edit; New Mexico days ($288); old Home boxes after a topic switch | 5 |
| Rewritten | Age 13, 14, 13 (Texas $1,050); Maine split ($210); rejected 11.5 overwritten | 6 |
| Lost on reload | Second child while the first has no age; new wages mixed with an old bill ($7,691 or $10,086) | 7 |
| Typed taken for assumed | Care age typed as 5, reload, then year-end age corrected to 6 (Arkansas $210) | 8 |

The nine deliberate faults are: drop a keystroke, reuse a row, reorder commits, lose a finished child, delete on a
view change, tidy a conflict, revive cleared data on reload, accept a late reply, and forget that an answer was typed.
The test must catch each one. Steps 1 to 3 must pass every sequence that fails on main today.

**Lanes**

| Lane | Files |
| --- | --- |
| Form | `src/us/ui/topics/` (`editor.ts`, `fields.ts`, `care.ts`, `dc-care.ts`), `src/us/ui/wages/` (`editor.ts`, `draft.ts`, `fields.ts`), `src/ui/country/us-scenario.ts` |
| Results | `src/us/ui/topics/estimate.ts`, `src/us/ui/regions/`, `src/us/ui/wages/` (`result.ts`, `estimate.ts`, `worker.ts`), `src/us/ui/pair/`, `scripts/build.ts` |
| Engine | `src/us/contracts/`, `src/us/engine/`, `data/us/2026/` |
| Store | `src/us/ui/answers/`, `tests/us/answers/` |
| Evidence | `tests/us/p736/states/DC/`, its note and generated status |

New questions go in their own file beside `dc-care.ts`, with one line in `fields.ts`. A tax rule that merges before its
box must be refused from links and device saves, as #1127 and #1128 did in `restoreUsScenario`. That gate is the one
Form file an Engine step edits. The second PR to merge updates it.

**What can run side by side**

| When | Form | Beside it |
| --- | --- | --- |
| Now | 1 | 8 once #1164 merges, and 9 |
| Then | 2, 3, 5, 6b, 7b, in that order | The rest of 9; then 6a, 7a, 17a and 21, one at a time |
| Then | 10, 11, 12 | 13, and 21, 22a and 24's tax rules, one at a time |
| Then | 14, 15, 16 | Tax rules only. These steps use the results files too |
| Last | 17b, 18, 19, 22b, 23, 24's boxes | 24's tax rules, and 20 once 19 has merged |

Steps 1 and 5 also change the file that defines a household, so no Engine step runs beside those two. 6a and 7a must
merge before 6b and 7b.

**Study questions with no box yet (steps 24 and 25).** From the #1153 study. All are asked, not assumed.

| Input | Where it goes | Largest error found |
| --- | --- | --- |
| Colorado and Missouri disability and survivor claims | The three facts, then one state question | $1,178 to $1,550 |
| Louisiana care rating; Arkansas certified care | Children & care | Up to $6,000 and $420 |
| New York City resident | Home, people comparing New York | Up to $2,475 |
| Oregon child born on 1 January; South Carolina spouse a full-time student | Children & care | $240 to $480; $210 to $420 |
| Montana refundable credits received | Retirement, age 62 or older | Up to $1,082 |

**Files and tests**

| Step | Beyond the lane's files | Tests |
| ---: | --- | --- |
| 1 | `src/us/contracts/household.ts` | Typing, 365-day, field-limit and link-size cases, failing on main first |
| 2 | | A browser test for each row of section 1 it fixes. Every group finished and undone, including linked boxes on two cards |
| 3 | | Clear, replace, move, own to rent to own, hidden box |
| 5 | `src/us/contracts/household.ts`: move ME and IL from the saved list to `comparisonBills`, remove their gate | All #1120 cases, with $150, $175 and $650 for the $19 one. Rejected share, first digit, newer valid $500, hidden age. Bill and share box appear together |
| 6, 7 | IA already has a home-only field. UT has none. NJ needs one per child | New golden cases for each state, at home and compared. Assumed, typed and cleared |
| 8 | Publication status bundled by `scripts/build.ts` | No withheld amount in text, labels, table, order or pair. Every gap has plain wording. Engine comparisons don't change |
| 9 | | The random test, the fixed sequences and nine faults |
| 10–12 | | The same sequences in a browser. The 1,530 columns don't change. Cards that share a group stay locked until both have moved |
| 13 | | Parts add to the total, refunds included. Illinois shows its $410 |
| 14–16 | `src/ui/styles.css`, `tests/e2e/` | 375, 430 and desktop, both themes, 450 px tall, keyboard only. The default axe rules at 0, including labels that don't match their visible text |
| 17 | `usual-answers.ts` | Each fact blank, No, Yes and Not sure, per adult, all states at once, after a move and after adding an adult. The $250 and $460 cases. The pair |
| 18, 19 | | Every state at once, home and compared, saved, cleared and reopened |
| 20 | | Independent evidence, then `npm run verify:publication` writes `status.yaml` |
| 21 | One row per state in `comparisonBills`, which creates the box | Bill at home and compared, zero, cleared, moved. ME and IL close 8 of the 123 in step 5 |
| 22 | Four Nebraska senior columns also need their bill from step 21 | Paid, zero, blank. Prior-home payments |
| 23 | `src/us/data/senior-residences.ts` | Never in the chart, order, saved household or link. Ages 65, 66, 74 and 75 |
| 24, 25 | LA and OR fields exist. AR waits for [#1161](https://github.com/yuorme/tax-visualizer/pull/1161) | New golden cases for each state, at home and compared. The published known-gap list is empty after 24 |
| 26–29 | | Worked return for each, at home and compared. Blank keeps today's result |

Steps 17a, 21 and 27 to 29 get the pair because AGENTS.md asks for one on inputs shared across states and on four or
more rule paths.

**Size.** `fields.ts` has 3,735 lines and `editor.ts` 999, so step 11 wraps the existing fields in one adapter instead
of rewriting them. It may still need splitting by card.

**Limits.** The $1,000, $420, Vermont, Oregon, Arkansas, 370-day and link-size results were reproduced for the first
version, and `editor.ts` hasn't changed since. This update reran the first-visit, retired-owner and DC results. The
other amounts come from the reviews of #1115, #1120 and #1122, #1152 and the #1153 study. An axe run with the
default rules flagged label mismatches in 112 of 120 mockup views, so the mockups are not a clean accessibility
reference.
