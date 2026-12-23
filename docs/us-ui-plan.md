# Finishing the US entry form and results

Proposal, revised 23 December 2026 after Astra's review, for
[#1113](https://github.com/yuorme/tax-visualizer/issues/1113) and
[#1108](https://github.com/yuorme/tax-visualizer/issues/1108). It follows P9a to P12 in [the first US
plan](us-scoping.md) and waits for your answers in section 7. Technical detail is in section 8.

**In short:**
- Stop the wrong totals first, with a small guard. Then give the form one place to keep answers.
- Move the US page to the layout the Canadian page already has (direction B in the mockups).
- Ask three facts once instead of state by state. "No" to all three fills 72 blank columns now and about 58 more after
  tax-engine work.
- Never show a number for a withheld state, and never rank a total that rests on an example.

Words used here:
- A **column** is one household in one state. The launch set has 30 households, so 51 jurisdictions make 1,530
  columns.
- A state is **blank** when a missing answer could change its total.
- A state is **withheld** when our own checks for it haven't passed. DC, Ohio, Oregon and Wisconsin are withheld.

## 1. What works and what goes wrong

I ran the built page from `35df7f2e` at 375 px and 1,280 px, in light and dark. Astra repeated most of these cases.

**Works.** Nothing scrolls sideways. The chart, totals, topics, share links and California–province card all work.
Most published states give a working-age household a total with no extra questions.

**Goes wrong today:**

| Problem | Effect on the yearly total |
| --- | --- |
| Type 2,300 over a bill, then switch region | **$2** is saved as the bill |
| Edit a comparison bill while another box is invalid, then switch region | The edit is lost. New Mexico is **$1,000** too high |
| Remove a child or a care person after a rejected edit | Their care days move to someone else, or their claim stays: **$280 to $572** |
| Replace a bill in MA, RI or ME | Old credit amounts stay on the new bill: **$2,890, $715, $2,000** |
| Change a child's age from 13 to 14 and back | The form rewrites the age during care. Texas rises from $5,291 to **$6,341** |
| Type New Mexico care days, then erase them | "Not answered" turns into "no claim", and a blank state shows **−$5,849** |
| Clear one wage box | The whole chart and every total disappear |
| DC, Ohio, Oregon or Wisconsin | Some households see ordinary totals. A $75,000 single owner sees DC and Wisconsin |
| A state is blank | The reason is internal wording, such as "Iowa surtax requires IA 1040 line 18" |
| First visit | Wages are $0 and 16 of 51 states are blank |
| A retired single owner compares states | **49 of 51 states are blank** |

The page is also 4,113 px long on a phone. The chart scrolls out of sight while you edit, which breaks the agreement
in [#347](https://github.com/yuorme/tax-visualizer/issues/347).

## 2. How the form should hold answers

**The cause.** An answer can sit in three places today: the last valid household, the boxes on screen, and a list of
rejected edits filed by row number. When the screen is rebuilt or a row moves, the three disagree.

| Design | How it works | Good | Bad |
| --- | --- | --- | --- |
| **Guard** (smallest) | While one group of boxes is unfinished, everything else locks until Done or Undo | Two PRs. Stops the errors above | Annoying. The three places stay in the code |
| **One household plus open edits** | One accepted household. Each unfinished group is kept beside it, under its person, care statement or bill | Removes the cause. Other boxes stay usable | Four PRs to move the form over |
| **Save per card** | Each card edits a copy until you press Save | Simple to get right | An extra tap for every edit. The chart waits |

**Recommendation:** ship the guard, then move to one household plus open edits. The lock goes when the last card
moves.

**A group is what must be finished together:** a person's age and pay, Social Security and its taxable part, a care
statement's days and fee, a bill and its credit amounts. Locking a single box would trap you, because gross Social
Security isn't valid until the taxable part is in.

**Rules:**

1. A group counts only when all of it is valid, and only after you leave it or press Enter. Undo restores its last
   accepted values.
2. Nothing is accepted, saved or copied unless the whole household is valid and its link opens again. Today 360 + 10
   care days in one year are accepted, and a household can be too large for its own link.
3. Every person, care statement and bill has a permanent identity. Removing or moving one deletes what belongs to it
   in the same step, and nothing passes to its neighbour.
4. "Not answered" and "No" stay different. Erasing a box never means No.
5. Switching region, topic or level changes nothing.
6. The form never rewrites an answer. Two answers that conflict both stay and are flagged.
7. A reload brings back half-finished people as well as finished ones. Unfinished text is never priced or shared.

**The test.** A program makes at least 100,000 random actions: keystrokes, clearing, removing, moving, late replies
from the calculator, reload, Back and copied links. A separate, simpler model predicts the result after every action.
We also break the code on purpose in eight ways, and the test must catch each one. Every past failure from #1115 and
#1120 runs first, as a fixed case.

## 3. The missing questions

At first open, 578 of the 1,530 columns are blank. The boxes we have can fill 348. The other 230 can't be filled
today: 208 in published states and 22 in withheld ones.

**What can be shared.** "No" to a broad fact settles every narrower state question. "Yes" or "Not sure" settles
nothing. It opens each state's own question for each adult. The wording matters: a veteran with no disability who
answers "none" to a disability question would lose Vermont's $250 credit.

Each count assumes the rows above are answered. "Later" needs tax-engine work first and is an estimate.

| Question | Who sees it | Level | Now | Later |
| --- | --- | --- | ---: | ---: |
| 1. **Has any adult had a disability, blindness or disability pay since 2024? Military service? Been widowed?** No, Yes or Not sure for each, or "No to all three" | Everyone, once | Basic | 72 | 58 |
| 2. **What kind of pension is it?** Ordinary private employer pension, or another kind | Anyone with a pension | Basic | 47 | 2 |
| 3. **Is it a private, unsubsidized rental in a building that pays property tax?** | Renters | Basic | 23 | 0 |
| 4. **Does anyone else live there, or is there other income or a tax or rent refund?** | Low-income homes and seniors in some states | Advanced | 22 | 1 |
| 5. **What would the tax bill be on a home there?** One question a state | Senior owners in 48 states, all HI owners | Advanced | 76 | 123 |
| 6. A state's own question, such as Oregon hours, Ohio elections or New Mexico jobs at each quarter's end | People comparing that state | Advanced | 108 | 0 |
| 7. State claims we don't offer yet: AK, CO, DC, IA, KS, LA, SD, UT | Mostly seniors, and families paying for care | Advanced | 0 | 31 |
| 8. Nebraska property tax paid in 2026 | NE owners | Advanced | 0 | 15 |

The counts add to 348 and 230. I applied each household's answers to every state at once, not one state at a time. I
then changed the home from Florida to Texas: 1,237 of 1,470 columns stayed complete, against 1,240 before.

**Not shared, because one answer would give a wrong total:**
- **Oregon hours.** Two $40,000 workers at 1,040 or 2,080 hours each differ by $18.72 together.
- **Age during care.** In one Arkansas case, age 5 or 6 changes the total by $210. Keep this box for every child.
- New Mexico quarter-ends, Hawaii months present, Idaho food credit months and Alabama's kind of pension plan.

**Is any question not worth asking?** No. Fourteen rare columns look easy to skip, but #1108 is done only when every
published column can be completed. They are in row 7.

**Withheld states.** Questions can fill their columns, but only our own checks can publish them
([#736](https://github.com/yuorme/tax-visualizer/issues/736)). Section 8 lists what each one needs.

## 4. Phone and desktop layout

The mockups show three directions on ten screens. Most use a married couple in Illinois earning $92,000 and $58,000,
with two children in care and an $8,200 tax bill. Others show a single person, a withheld home, a refund and a retired
owner. All figures are examples copied from the current engine. The file isn't in the repo; the pull request gives its
location.

| | A. Tidied | B. Rework | C. Rethink |
| --- | --- | --- | --- |
| Idea | Today's page in a clearer order | The Canadian page's layout | A sentence you edit and a ranked list |
| Desktop | Chart and exact totals on top, form below at full width | Form left, results stay in view right | Sentence left, all states ranked right |
| Phone | Results first, then a thin bar with the two totals | Chart and both totals stay pinned, pay comes next | Your total stays pinned; edits open in a sheet |
| Unfinished answer | Form locks except that group | Only that group is marked, and a pinned notice says what the totals still use | Stays in the sheet until Save |
| Blank states | A question per state | Three facts asked once | One question at a time |
| Pros | Least to learn and review | Matches Canada. One answer fills several states | Shortest start. Answers "where is it lowest?" |
| Cons | Questions grow with every state. The chart leaves the screen | Rewrites the layout and most of its browser tests | Assumptions are hidden, more taps, list waits for Save |
| Departs from #347 | Chart isn't beside the form or pinned. No stacked bars | Regrouped topics only | No topic cards, no Basic/Advanced, no regional chart |
| Cost (estimate) | 2 layout PRs | 3 layout PRs | 5 to 6 layout PRs |

**Recommendation: B**, and Astra agrees. It is what you already agreed in #347. C's ranked list can become a later tab
in B.

Whichever you pick, the page keeps what #347 settled: Basic and Advanced last for one visit, hidden values have a Show
button, and everything works by keyboard. In the mockups each chart, and C's list, is one Tab stop with arrow keys.

## 5. Shortlist and pair follow-ups

None of these is needed for launch:
- **[#437](https://github.com/yuorme/tax-visualizer/issues/437), shortlist across regions:** useful, but the five
  regions already reach every state. Do it first after launch. Direction C would include it.
- **[#756](https://github.com/yuorme/tax-visualizer/issues/756), extra overrides for the California–province pair:**
  after launch. It changes one card for one state.
- **[#757](https://github.com/yuorme/tax-visualizer/issues/757), entering the pair in Canadian dollars:** after
  launch, once answers live in one place, because it adds a second way to enter the same wages.

One risk comes sooner. The California–province card switches off when it sees an answer it doesn't know. Saving "No"
for Virginia disability pay does that today, so PR 15 has to protect it.

## 6. Pull requests in order

This assumes B and the recommended answers. Each PR starts from main and leaves it working, and none is stacked. PRs 4
and 6 can run beside the others. File names are in section 8.

| # | Pull request | Class | What you see afterwards |
| ---: | --- | --- | --- |
| 1 | Check before accepting: count text on leaving the box, and check the household and its link | Normal | No more $2 bills or links that open Canada |
| 2 | Guard: lock around one group with Done and Undo, permanent identities, recover half-finished people | Complex | The $280 to $1,000 errors are gone |
| 3 | Clear old credit amounts when a bill is replaced, cleared or moved | Normal | MA, RI and ME are right after a new bill |
| 4 | Maine and Illinois tax rule: only part of a bill counts (from #1120, with its $19 Maine case) | Normal engine | Nothing yet |
| 5 | The two boxes for that rule. Closes #1113 | Normal | ME and IL owners can say how much of a bill counts |
| 6 | Withheld states show no number anywhere, and blank states say why in plain words | Normal | DC, OH, OR and WI are hatched |
| 7 | The new answer store and its random test, not connected | Complex | Nothing |
| 8 | Every accepted change goes through the store. The lock stays | Complex | Nothing |
| 9 | Move household, home, retirement and driving edits into it | Complex | Those cards no longer lock |
| 10 | Move people and care. Delete the old code and the lock | Complex | One unfinished box no longer blocks the page |
| 11 | Calculator sends amounts by type, applied credits and which states can be ranked | Normal | Nothing |
| 12 | Layout: frame, results beside the form, pinned phone chart | Complex, you merge | Direction B, $75,000 first visit |
| 13 | Layout: people, children and care, home | Complex, you merge | Each child's care sits with the child |
| 14 | Layout: other cards and the results table | Normal, you merge | The rest of B |
| 15 | The three facts, using existing boxes. Protect the California–province card | Normal | 72 columns can fill |
| 16 | IA, UT, MO and CO accept those facts from another home state | Normal engine | About 58 more |
| 17 | Pension, rental and other-income questions | Normal | 92 more, and about 3 after engine work |
| 18 | Bills for the other 29 states, in several PRs, and the optional senior example | Normal engine | About 123 more |
| 19 | Nebraska tax paid | Normal engine | About 15 more |
| 20 | Remaining state claims in published states. Closes #1108 | Normal engine | About 25 more |
| 21 | DC questions, then publish each withheld state when its checks pass | Data, one PR a state | That state gets its number |

PRs 1 to 5 fix today's wrong totals and #1113 before any redesign. A test compares all 1,530 columns before and after
PRs 6 to 14, and no finished household may change.

## 7. Decisions for you

They are in order, because later ones depend on earlier ones. ★ marks the five that matter most. Costs are estimates.
Where Astra's review took a side, I say so. I know of no point where we still disagree, but Astra hasn't reviewed this
version yet.

1. ★ **Which direction?** A, B or C, or B with parts of C. *Recommend B; Astra agrees.* Cost: 3 layout PRs, against 2
   for A and 5 to 6 for C.
2. ★ **What should seniors see in states where they have no bill?** *Recommend b; Astra agrees.*
   - (a) Blank until they enter one. Cost: none.
   - (b) Blank, plus an example they can open. It is labelled, and stays out of the chart and the ranking. Cost: part
     of PR 18.
   - (c) The example counted everywhere. Blanks fall from 578 to 107, but only 187 of those 471 columns belong to
     senior owners. It also raises four finished Nevada totals by $1,086.85 each, because it swaps in an example home.
     This reverses your 12 December choice in #794. Two Texas seniors can differ by $500. Cost: one or two engine PRs.
3. ★ **How far do we go on holding answers?** (a) Stop at the guard, (b) guard, then one household plus open edits, or
   (c) Save on every card. *Recommend b; Astra suggested its simpler form.* Cost: 2 PRs for a, 6 for b. Direction C
   needs c.
4. ★ **What shows while an answer is unfinished?** (a) Nothing, as today, or (b) the last finished totals with a
   pinned "still using $58,000". *Recommend b; Astra agrees, if the notice stays pinned.* Cost: part of PRs 2 and 12.
5. ★ **Ask three facts once, or each state's own question?** *Recommend three facts*, with follow-ups on Yes or Not
   sure. Astra accepts this only where No is true in every state. Cost: PRs 15 and 16, plus a check against each form.
6. **What household opens first?** $0 wages, or a $75,000 example marked as one. *Recommend the example*, as in
   Canada. Cost: small.
7. **Does unfinished work survive a reload on this device?** (a) Yes, marked unfinished, or (b) only finished answers.
   *Recommend a*, or a half-added spouse is lost. It never goes into a link. Cost: small.
8. **Can you copy a link with an unfinished answer?** (a) Yes, sharing the last finished household and saying so, or
   (b) no. *Recommend a.* Cost: small.
9. **How are states ordered?** By region in alphabetical order, by region lowest first, or all ranked. *Recommend by
   region, lowest first.* A full ranking can follow with the shortlist. Cost: small.
10. **Where does the California–province card go?** At the bottom, or in its own results tab. *Recommend its own tab.*
    Cost: small, in PR 14.
11. **Do #437, #756 and #757 wait until after launch?** *Recommend yes*, in that order. Cost: none.

**Already settled, so not asked:** withheld states show no number (`docs/SCOPE.md`), the #347 items in section 4, age
during care stays, and no column is left out of #1108.

## 8. Technical detail

**Counts.** I ran the 30 launch cases against all 51 jurisdictions with the comparison logic in
`tests/us/p1105/comparison.test.ts`. The "Now" column replays one shared set of answers per household, adding one row
at a time. It assumes every answer to row 1 is No and every pension is ordinary, so real users will fill fewer
columns. "Later" assigns each column that can't be filled today to the answer its gap names. It is a forecast. Rows 5
and 6 are printed by theme; the replay asked row 6 before row 5. Of the 578, 79 are in withheld states; the boxes we
have fill 57 of those. Row 7's 31 columns include 6 in DC, so PR 20 covers 25.

**What each withheld state needs:**

- **DC:** subsidized rent ([#928](https://github.com/yuorme/tax-visualizer/issues/928)) and child care details
  ([#916](https://github.com/yuorme/tax-visualizer/issues/916)).
- **Ohio:** pension elections ([#664](https://github.com/yuorme/tax-visualizer/issues/664)), local tax on disability
  pay ([#420](https://github.com/yuorme/tax-visualizer/issues/420)), and school and city tax checks
  ([#918](https://github.com/yuorme/tax-visualizer/issues/918)).
- **Oregon:** hours or the flat method, for each worker ([#906](https://github.com/yuorme/tax-visualizer/issues/906)).
- **Wisconsin:** the bill and its credits ([#794](https://github.com/yuorme/tax-visualizer/issues/794),
  [#915](https://github.com/yuorme/tax-visualizer/issues/915)).

**Assumed facts.** Decision 2c is the existing `seniorResidence: "launch-2026"` flag. It also assumes prior income,
disability and pension facts for working-age households, and entering a home value doesn't turn all of it off. Applied
to senior owners alone it would leave 391 blanks. An example must therefore be a separate, named calculation that
never reaches the chart, the ranking, a saved household or a link.

**The store.** A module with no page access, `src/us/ui/answers/store.ts`:

```ts
type Store = {
  household: UsScenario;             // accepted; the only thing priced, ranked or shared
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
- Age during care follows the child's age, marked Default, until someone types it. After that only typing changes it.
- The device keeps one versioned snapshot: household, open groups and `nextId`. A link carries only the household. An
  incoming link or Back replaces the whole snapshot.
- Replies from the calculator carry the household's version, and older ones are ignored.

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

The eight deliberate faults are: drop a keystroke, reuse a row, reorder commits, lose a finished child, delete on a
view change, tidy a conflict, revive cleared data on reload, and accept a late reply.

PRs 1 to 3 must pass every sequence that fails on main today. The lock makes some of them impossible to reach, such as
editing one care row while another is rejected. PR 2 also stops the age rewrite.

**Files and tests**

| PR | Main files | Tests |
| ---: | --- | --- |
| 1 | `src/us/contracts/household.ts`, `src/ui/country/us-scenario.ts`, `src/us/ui/wages/editor.ts` | Typing, 365-day, field-limit and link-size cases, failing on main first |
| 2 | `src/us/ui/topics/editor.ts`, `care.ts`, `dc-care.ts`, `src/us/ui/wages/draft.ts` | A browser test for each row of section 1 it fixes, and every group finished and undone |
| 3 | `src/us/ui/topics/editor.ts`, `fields.ts` | Clear, replace, move, own to rent to own, hidden box |
| 4 | `src/us/engine/state/`, `src/us/contracts/household.ts` | All #1120 cases, with $150, $175 and $650 for the $19 one. Separate golden cases |
| 5 | `src/us/ui/topics/fields.ts` | Rejected share, first digit, newer valid $500, hidden age |
| 6 | `src/us/ui/topics/estimate.ts`, `regions/chart.ts`, `wages/result.ts`, `pair/view.ts` | No withheld amount in text, labels, table, ranking or pair. Every gap has plain wording |
| 7 | `src/us/ui/answers/`, `tests/us/answers/` | The random test, the fixed sequences and eight faults |
| 8–10 | `src/us/ui/topics/`, `src/us/ui/wages/`, `src/ui/country/` | The same sequences in a browser. The 1,530 columns don't change |
| 11 | `src/us/ui/topics/estimate.ts`, `src/us/ui/wages/worker.ts` | Parts add to the total, refunds included. Illinois shows its $410 |
| 12–14 | `src/us/ui/`, `src/ui/styles.css`, `tests/e2e/` | 375, 430 and desktop, both themes, 450 px tall, axe at 0, keyboard only |
| 15, 17 | `src/us/ui/topics/fields.ts`, `src/us/ui/pair/scenario.ts` | No, Yes and Not sure per adult, all states at once, after a move, and the pair |
| 16, 18–20 | `src/us/contracts/household.ts`, `src/us/engine/state/`, `src/us/engine/defaults/resolve.ts` | New golden cases for each state, at home and compared. The column count falls as section 3 says |
| 21 | Contract and engine files for DC, `data/us/2026/publication/` | Independent evidence, then `npm run verify:publication` writes `status.yaml` |

**Size.** `fields.ts` has 3,730 lines and `editor.ts` 999, so PR 9 wraps the existing fields in one adapter instead of
rewriting them. PR 9 may still need splitting by card.

**Limits.** I reproduced the $1,000, $420, Vermont, Oregon, Arkansas, 370-day, link-size and Nevada results. The other
amounts come from the reviews of #1115, #1120 and #1122. Row 1's wording needs a check against each state's form
before PR 15. PR counts are estimates.
