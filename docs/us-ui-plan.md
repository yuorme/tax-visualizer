# Finishing the US entry form and results

Plan, updated 24 December 2026 with your decisions, for
[#1113](https://github.com/yuorme/tax-visualizer/issues/1113) and
[#1108](https://github.com/yuorme/tax-visualizer/issues/1108). It follows P9a to P12 in [the first US
plan](us-scoping.md). The appendix is for coders.

**In short:** stop the wrong totals, ask the missing questions, publish DC and move the page to the Canadian layout.
The deeper rework of the form can follow launch.

- A state is **blank** when a missing answer could change its total.
- An **assumed answer** is the usual answer to a rare question, from the two lists you approved. The page will show it
  and let the visitor change it.
- A state is **withheld** when our own checks for it haven't passed. 50 of 51 are published. Only DC is withheld.

## 1. What goes wrong today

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

## 2. How the form will hold answers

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

## 3. Three facts, asked once

| Fact | The question covers |
| --- | --- |
| **Disability** | Any adult disabled, blind or deaf, or paid for a disability (including a VA rating), since January 2024 |
| **Service** | Any adult who ever served in a US uniformed service, including the NOAA and Public Health Service corps |
| **Widowed** | Any adult ever widowed, even if they have since remarried |

Narrower wording gives wrong totals: $250 for a Vermont veteran and $460 for a remarried Pennsylvania couple.

| Answer | What it does |
| --- | --- |
| **No** | Settles only the state questions about that same fact. Other questions, such as New Mexico's other household income, stay open |
| **Yes** | Switches off the assumed answers about that fact. It also rechecks states that already have a total. A state asks its own question if the answer could move its total by more than $15 |
| **Not sure** | Keeps the assumed answer, still marked as assumed, and lists the state's question. It never counts as No |

A visitor's own answer to a state's question always wins. If it conflicts with a shared answer, both stay and are
flagged. A new adult isn't covered by an earlier answer, so the page asks again.

**What this is for has changed.** Your approved answers will fill the 72 blank totals these facts were meant for, once
their steps merge. The facts correct an assumption that is wrong for that visitor, such as $2,668 too much tax for a
Virginia couple with disability pay.

## 4. The layout

You chose B, the Canadian page's layout, as [#347](https://github.com/yuorme/tax-visualizer/issues/347) agreed.

- **Desktop.** The form is on the left. Totals, chart and table stay in view on the right.
- **Phone.** The chart and both totals stay pinned at the top, and pay comes next.
- **People first.** A row of tabs holds each adult and child. Each child's care sits with that child.
- **Six cards:** Children & care, Home, Retirement, Spending & driving, Special situations and Deductions.
- **Blank states** show a dashed "?", and an Answer button leads to the questions. A withheld state is hatched.
- **Assumed answers** are listed beside the total they affect, each with a link to its box.

The mockups are partly outdated. Section 3 replaces their wording on service and widowhood, and Ohio and Wisconsin are
now published.

## 5. The order, and what launch needs

**Must, in this order:**

1. Stop bad entries and add the guard. Then apply your first list of assumed answers and clear old credit amounts.
2. Add the Maine and Illinois boxes, the New Jersey student exemption and Louisiana's care rating.
3. Fill Iowa and Utah, then apply your second list of assumed answers.
4. Show no number for DC, give plain reasons for blanks, and catch people someone else claims as a dependent.
5. Add DC's rent, child care and senior bill questions, then publish DC.
6. Move to layout B in three steps. **You merge these.**

**Should, straight after:**

7. Ask the three facts once, and the pension and rental questions once.
8. Add the senior example.
9. Rework how the form holds answers. The lock goes.

**Separate test:**

10. Let every launch household complete every state. That closes #1108, mostly with property bills for 25 more states.

**If you launch after only the "must" steps, you lose:**

- **Ease of editing.** The form locks while one group is unfinished. Totals are still right.
- **The shared questions.** Someone with a disability, service or a late spouse must correct each state's assumption.
- **The senior example.** Senior owners see blank states with a reason.
- **Some comparisons.** About 160 of the 1,530 launch totals (30 households, 51 places) can't be completed,
  mostly for senior owners (forecast).

Later steps cover New York City residents, Ohio medical costs, state tax actually paid, the full rules for dependents
and Michigan city tax on other income. Until then those totals are blank or labelled as estimates.

## 6. Decisions

### Waiting for your answer

May a blank take the usual answer? I recommend **yes** to both, shown as an assumption the visitor can change.

| Question | Assumed | If that's wrong |
| --- | --- | --- |
| **12. Pennsylvania couples:** was either of you widowed before? | Neither | Up to **$460** too high |
| **13. Every adult:** does someone else claim you as a dependent, or could they? | Nobody | **$393** or **$580** too low in two examples |

If **no**, the page asks where the answer moves the total by more than $15, and that total stays blank until then. The
steps work either way.

### Decided on 24 December 2026

1. **Layout:** B, the Canadian page's layout.
2. **Senior owners with no bill:** the state stays blank, with a labelled example they can open. It stays out of the
   chart, the order of states, saved households and links. **Its limits:** it works only when the oldest adult is 66
   to 74 at year end and no adult is blind. Others see "Enter bill" only. The facts you allowed for our launch checks
   ([#794](https://github.com/yuorme/tax-visualizer/issues/794)) stay in those checks.
3. **Holding answers:** the guard first, then one household plus open edits.
4. **While an answer is unfinished:** the last finished totals stay, with a pinned "still using $58,000" notice.
5. **Three facts asked once:** disability, uniformed service and being widowed, with "No to all three".

You also chose Opus to code, with Astra and Opus reviewing.

### Defaults unless you change them

- **6. First visit:** a $75,000 single owner, marked as an example. Not $0 wages.
- **7. Reload:** unfinished work comes back, marked unfinished.
- **8. Copy link with an unfinished answer:** it shares the last finished household and says so.
- **9. Order of states:** by region, lowest total first.
- **10. California–province card:** its own results tab.
- **11. After launch, in this order:** [#437](https://github.com/yuorme/tax-visualizer/issues/437),
  [#756](https://github.com/yuorme/tax-visualizer/issues/756) and
  [#757](https://github.com/yuorme/tax-visualizer/issues/757).

**For later.** The page asks five more rare blanks until you say otherwise: two in Colorado and one each in Missouri,
Oregon and South Carolina.

# Appendix for coders

## A. Steps

Rows are in working order. The numbers are names and keep their earlier meaning, so they aren't in sequence. Each step
starts from main. None is stacked. 17a and 17b are separate PRs.

**A tax rule and the box that lets a visitor correct it ship in one PR, or the box comes first.** One coder owns both
halves of steps 5, 6, 7, 19, 21, 22, 24 and 25 to 29.

| # | Step | What the visitor sees | Class | Review | Launch |
| ---: | --- | --- | --- | --- | --- |
| 1 | Check before accepting ([#1165](https://github.com/yuorme/tax-visualizer/issues/1165), being coded) | No more $2 bills or links that open Canada | Normal | Pair (extra) | Must |
| 2 | Guard: lock around one group, identities while editing, recover half-finished people | Totals stay while editing. The $280 to $1,050 errors are gone, and the three in G ($863, $398, $737) | Complex | Pair | Must |
| [#1164](https://github.com/yuorme/tax-visualizer/pull/1164) | The first approved list, a draft until step 2 merges. Then merge main into it, replay step 2's sequences, add the surviving West Virginia mutation as a test, and merge | Blank columns fall from 541 to 463 | Normal | Two rounds done | Must |
| 3 | Clear old credit amounts when a bill is replaced, cleared or moved | MA, RI and ME are right after a new bill | Normal | One | Must |
| 4 | Maine and Illinois tax rule | **Done** in [#1127](https://github.com/yuorme/tax-visualizer/pull/1127) | | | Done |
| 5 | The bill and qualifying-share boxes for that rule. Closes #1113 | ME and IL owners say how much of a bill counts | Normal | One | Must |
| 6 | New Jersey student exemption, with its question ([#1152](https://github.com/yuorme/tax-visualizer/issues/1152)) | $25 to $55 less for those families | Normal | One | Must |
| 32 | Louisiana's care provider rating, 0 to 5 stars for each child. The engine has the rule | Families paying for care can finish Louisiana. A blank leaves a $100 range | Normal | One | Must |
| 7 | Iowa and Utah assumed answers, with one box each ([#1153](https://github.com/yuorme/tax-visualizer/issues/1153)) | Both fill for working-age households | Normal | One | Must |
| 30 | The second approved list, with the fixes deferred from #1164. Pennsylvania's claimant and widowed question, as in D | More states fill, each marked as assumed. No hidden $460 error | Normal | Pair | Must |
| 8 | DC shows no number, blank states say why, New Mexico's two-quarter assumption is explained | DC is hatched | Normal | One | Must |
| 31 | Does someone claim you as a dependent, or could they? Three answers, below | No wrong total for a claimed ($393) or claimable ($580) adult | Normal | Pair | Must |
| 19 | DC: rent, who pays it, child care when comparing, and the four senior bills | DC gets answers, still hatched | Normal | Pair | Must |
| 13 | Calculator sends amounts by type, applied credits, assumed answers and which states can be ordered | Nothing | Normal | One | Must |
| 20 | DC evidence and publication ([#916](https://github.com/yuorme/tax-visualizer/issues/916)) | 51 of 51 published | Complex | Pair | Must |
| 14 | Layout: frame, results beside the form, pinned phone chart | Direction B, with the $75,000 first visit | Complex, **owner merges** | Pair | Must |
| 15 | Layout: people, children and care, home | Each child's care sits with the child | Complex, **owner merges** | Pair | Must |
| 16 | Layout: other cards, results table, list of assumed answers | The rest of B | Normal, **owner merges** | Pair (extra) | Must |
| 17 | The three facts: a. how states use them, b. the card | Real answers replace assumed ones | Normal | Pair for a, one for b | Should |
| 18 | One pension question, one rental question, one on other income | About 84 columns can fill with fewer questions | Normal | Pair | Should |
| 23 | The senior example | "Show an example" | Normal | One | Should |
| 9 | The new answer store and its random test, not connected | Nothing | Complex | Pair | Should |
| 10 | Every accepted change goes through the store. The lock stays | Nothing | Complex | Pair | Should |
| 11 | Move household, home, retirement and driving into it. The lock stays | Nothing | Complex | Pair | Should |
| 12 | Move people and care. Delete the old code and the lock | One unfinished box no longer blocks the page | Complex | Pair | Should |
| 21 | Bills for 25 more states, in two or three PRs | About 111 more columns can fill | Normal | Pair | #1108 |
| 22 | Nebraska tax paid when comparing, with its four senior bills | About 15 more | Normal | One | #1108 |
| 24 | CO, MO, then AK, SD, KS, MT. One PR for each rule | About 32 more. Closes #1108 | Normal | One each | #1108 |
| 25 | New York City, Arkansas care, South Carolina student, Oregon birthday. One PR each | Fewer blanks for lower-income families | Normal | One each | Later |
| 26 | Ohio medical cost split ([#664](https://github.com/yuorme/tax-visualizer/issues/664)) | A full Ohio total with medical costs entered | Normal | One | Later |
| 27 | State income tax actually paid | Itemizers replace our estimate | Normal | Pair | Later |
| 28 | Full dependent rules, with [#1147](https://github.com/yuorme/tax-visualizer/pull/1147). Replaces 31's stop | Right totals for a claimed worker | Normal | Pair | Later |
| 29 | Michigan city tax on other income ([#821](https://github.com/yuorme/tax-visualizer/issues/821)) | A Michigan total for those incomes | Complex | Pair | Later |

**Reviews.** **One** is one Astra high review. **Pair** is two blind first reviews, Astra high and Opus high. AGENTS.md
asks for two Astra high reviews in a pair. The mixed pair is the owner's choice of 24 December 2026, an exception for
these steps. The pairs on 1 and 16 are extra under the same choice, because AGENTS.md doesn't require them. Any other PR
that turns out to reach four rule paths, or to add an input shared across states, also gets the pair.

**Launch tests.** Three separate ones: every Must step is merged; [SCOPE](SCOPE.md#us-launch-scope) holds for 51 of 51,
with complete fixtures and reachable inputs; and #1108, tracked on its own. The gaps in steps 25, 26 and 29 stay
visible as blanks with a reason, and 27's estimate stays labelled.

**Steps 31 and 28.** Three separate answers for each adult, stored apart from blank:

| Answer | Step 31 |
| --- | --- |
| Someone claims you | No total, with the reason, until step 28 |
| Someone could but doesn't | Sets `claimableAsDependent`. The saver's credit stays. A state with no rule for it is blank, with the reason |
| Nobody could | Sets it to false |

The second answer changes tax: the [New Mexico filed example](verification/2026/us/p1022.md) goes from $220 to $800 with
no actual claim. #1147 removes the saver's credit from any claimable adult, so step 28 must use the first answer.

**Blank, by decision 13.** Yes: nobody could, listed as an assumption. No: the total is blank, and the page asks, if
claimability moves it by more than $15 or the adult's saver's credit is above $15. Build the "no" version until the
owner answers.

## B. Shared files and what can run side by side

Steps that name the same file run one after another. That includes open pull requests, so #1164 waits for steps 1 and 2.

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
| 1, 2, #1164, 3, 5, 6, 32, 7, 30, 8, 31, 19, one at a time in that order | 9 in its own folder, and drafting #916 evidence |
| 13 | 20 |
| 14, 15, 16 | 20 if still open, then 21. They share a test file |
| 17a | 9 |
| 17b, 18, 23, 10, 11, 12, 22, 24, one at a time | 21, except beside 22 and 24 |

New questions go in their own file beside `dc-care.ts`, with one line in `fields.ts`. 17a merges before its card, so
`restoreUsScenario` must refuse shared answers in links and device saves until 17b, as #1127 and #1128 did.

## C. Counts

The launch set has 30 households, so 51 jurisdictions make 1,530 columns. `main` has 541 blank columns until step 2
and then #1164 merge. That leaves 463, then about 433 with the second list and about 381 with Iowa and Utah. The rows
split those 381. "Later" needs a new box or tax-engine work first.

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
columns. The second approved list isn't coded. I treated its answers as given, with New Mexico's conditions, which
removes 30 columns. Iowa and Utah each remove 26. So 433 and 381 are forecasts, and nobody has checked them
independently. "Later" assigns each remaining column to the answer its gap names, so it is a forecast. On `main` alone
541 are blank: the boxes we have fill 311 and 230 can't be filled, 220 of them in published states. The previous
version counted 578 at `35df7f2e`.

Older counts, not rerun: after moving home from Florida to Texas, 1,237 of 1,470 columns stayed complete, against
1,240 before. Counting senior examples as real totals would have left 391 blanks for senior owners alone or 107 for
everyone, against 578. That option would have extended the #794 decision to live totals.

## D. Shared facts and assumed answers

**Order for each state question:** the visitor's own answer, then a shared No on the exact fact, then an approved
assumption if its condition holds, then blank.

**Each approved answer keeps its own condition.** A shared No never widens one.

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

- Store the claimant by adult id and ask which spouse was widowed. The page has no box for the claimant today. A saved
  `claimantAge` keeps working. Both orders must give the same total for the same people.
- Try every combination of the missing answers together: claimant, widowed and disabled. One that changes nothing while
  another is blank isn't settled.
- **Blank widowed, by decision 12.** Today it silently means No. Yes: neither was widowed, listed as an assumption. No:
  the total is blank, and the page asks, if the combinations differ by more than $15. Build the "no" version until the
  owner answers.
- A shared Widowed No settles it either way.

**Yes.** `withUsualAnswers` in #1164 retries only states with a gap, so it would miss a state that already has a total.
Step 17a must reopen the matching questions before pricing. Price every combination of the missing answers together,
with each spouse as the claimant or the person the fact covers. If the signed totals differ by more than $15, show the
state blank and ask. Otherwise keep the total. In Pennsylvania the remarried couple aged 55 and 54 gets $1,932.20 today
with the widowed answer missing, against $1,472.20 with Yes (`src/us/engine/state/credits/regions/ne/pennsylvania.ts`).
A Yes also switches off assumed receipts that depend on the fact: CT and IA for Disability, CT and UT for Widowed. It
does the same for New Mexico's other income and day care when Disability or Service is Yes.

**Not sure.** Stored as Not sure. It keeps an approved assumption with its note. Where none is approved and the answer
matters, the state is blank and asks.

**Absent.** Today's result, so saved links don't change.

**Storage.** The contract and links carry each fact's answer and the ids of the adults it covers. Assumed answers are
worked out for each state at pricing time. They are never saved as entries, and a shared No is never written into a
state's field.

**The California–province card** treats an entry it doesn't know as outside its scope. Let No and Not sure through. Yes
takes the household outside, with a plain reason.

**Step 18** follows the same rule. One answer settles only the state questions that ask exactly the same thing. Amounts
stay unknown until entered.

**Must-pass cases.** The Vermont $250 household. Both Pennsylvania $460 households, with the spouses in each order. A
Florida head of household with $15,000 wages, a six-year-old, $3,000 care and no New Mexico care days: No to all three
must leave New Mexico blank, because its total is −$1,451.93 with no other income and −$996.24 with $20,000.

## E. The answer store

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

## F. DC, the example and the missing inputs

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
| Someone else claims you as a dependent ([#1147](https://github.com/yuorme/tax-visualizer/pull/1147)) | Special situations, per adult | $393 if claimed, $580 if only claimable. Step 31 stops the first and prices the second, step 28 prices both |
| Ohio medical costs: what no employer plan or Medicare could cover ([#664](https://github.com/yuorme/tax-visualizer/issues/664)) | Deductions, Advanced | Ohio shows a subtotal only: $89 to $169 |
| Michigan city tax on other income ([#821](https://github.com/yuorme/tax-visualizer/issues/821)) | Pension payment type, plus boxes for investment and business income | Up to $185 at $75,000. The new income also changes federal and state tax |
| Colorado and Missouri disability and survivor claims | The three facts, then one state question | $1,178 to $1,550 |
| Louisiana care rating; Arkansas certified care | Children & care | Up to $6,000 and $420 |
| New York City resident | Home, people comparing New York | Up to $2,475 |
| Oregon child born on 1 January; South Carolina spouse a full-time student | Children & care | $240 to $480; $210 to $420 |
| Montana refundable credits received | Retirement, age 62 or older | Up to $1,082 |

Ohio's engine half exists (`ohMedicalPremiums`). The [Ohio note](verification/2026/us/p664-oh.md) has the wording. A
single yes or no can't describe a part-year plan. The amounts are the largest found in the studies, not limits.

## G. Files and tests

| Step | Beyond the files in B | Tests |
| ---: | --- | --- |
| 1 | `src/us/contracts/household.ts` | Typing, 365-day, field-limit and link-size cases, failing on main first |
| 2 | `src/us/ui/wages/fields.ts` | A browser test for each row of section 1 it fixes, and the three named tests below. Every group finished and undone, including linked boxes on two cards |
| 3 | | Clear, replace, move, own to rent to own, hidden box |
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
