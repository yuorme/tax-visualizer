# Finishing the US entry form and results

Proposal, 22 December 2026, for [#1113](https://github.com/yuorme/tax-visualizer/issues/1113) and
[#1108](https://github.com/yuorme/tax-visualizer/issues/1108). It follows P9a to P12 in [the first US
plan](us-scoping.md) and waits for your answers in section 7. Technical detail is in section 8.

**In short:**
- Fix the wrong totals first with a small guard, then give the form one place to keep answers.
- Move the US page to the layout the Canadian page already has (direction B in the mockups).
- Ask one shared question instead of a separate one per state. One answer to it fills more blank states than any other
  answer.
- Show withheld states without a number. Today two of the four show ordinary totals.

Words used here:
- A **column** is one household in one state. The launch set has 30 households, so 51 jurisdictions make 1,530
  columns.
- A state is **blank** when a missing answer could change its total.
- A state is **withheld** when our own checks for it haven't passed. DC, Ohio, Oregon and Wisconsin are withheld.

## 1. What works and what goes wrong

I ran the built page from `35df7f2e` at 375 px and 1,280 px, in light and dark.

**Works.** Nothing scrolls sideways. The regional chart, the home and comparison totals, the five topics, share links
and the California–province card all work. Most published states give a working-age household a total with no extra
questions.

**Goes wrong:**

| Problem | Effect |
| --- | --- |
| Edit a comparison bill while another box is invalid, then switch region | The edit is lost. New Mexico is **$1,000** too high in my test |
| Remove a child after New Mexico care days were rejected | The days move to the other child: **$420** in my test |
| Remove a child, or a care person, after finishing their answers | Answers move or come back: **$280 to $572** in PR #1115's tests |
| Replace a bill in MA, RI or ME | Old credit amounts stay on the new bill: **$715 to $2,890**. PR #1120 would fix this |
| Clear one wage box | The whole chart and every total disappear, and Copy link stops |
| DC and Wisconsin are withheld | They still show ordinary totals. A $75,000 single owner sees both |
| A state is blank | The reason is internal wording, such as "Iowa surtax requires IA 1040 line 18" |
| First visit | Wages are $0 and 16 of 51 states are blank |
| A retired single owner compares states | **49 of 51 states are blank** |

The page is also long: 4,113 px on a phone at first visit. The chart scrolls out of sight while you edit, which breaks
the agreement in [#347](https://github.com/yuorme/tax-visualizer/issues/347).

## 2. How the form should hold answers

**The cause.** An answer can sit in three places today: the last valid household, the boxes on screen, and a list of
rejected edits filed by row number. When the screen is rebuilt or a row moves, the three disagree. PR #1115 tried to
keep them in step, and every reviewed version added a new wrong total.

| Design | How it works | Good | Bad |
| --- | --- | --- | --- |
| **Guard** (smallest) | While one box is unfinished, the rest of the form locks. Finish it or press Undo | One PR. Fixes the $1,000 and $420 errors | Annoying. Leaves the three places, and two smaller errors, in the code |
| **Answer sheet** | One list of answers, each filed under its person or home. The screen is drawn from it and never read back | Removes the cause. Other boxes stay usable | One large PR to move the form onto it |
| **Save per card** | Each person, home or care card edits a copy until you press Save | Simple to get right | An extra tap for every edit. The chart doesn't move as you type |

**Recommendation:** ship the guard now, then the answer sheet. Remove the lock when the sheet lands.

**Rules the sheet must keep.** One randomized test plays at least 100,000 random edits, removals, moves and reloads.
It compares the form with a separate, much simpler replay of the finished edits.

| Rule | How the test proves it |
| --- | --- |
| 1. Nothing unfinished is priced, saved or shared | The priced household equals the replay, and its link opens to the same household |
| 2. No cleared or removed answer returns | Every answer is a unique number. After a clear, that number may appear only where the page says "still using" |
| 3. An answer stays with its person | Each number is found only under the person who gave it |
| 4. No finished answer is lost | Every finished, uncleared number is still there after each step |
| 5. Looking around changes nothing | Switching region, topic or level leaves the sheet identical |
| 6. The form never rewrites an answer | Two answers that conflict are both kept and flagged |

Each rule also gets a deliberately broken copy of the sheet that the test must catch. Section 8 maps all 25 failures
from PR #1115 to these rules.

## 3. The missing questions

At first open, 578 of the 1,530 columns are blank. Hunting through the topics fills 348 of them. The other 230 can't
be filled today: 208 in published states and 22 in withheld ones. Most need a question we don't ask yet.

Rows run from most to fewest columns for each question asked. Each count assumes the rows above it are answered. "New"
is the part nobody can fill today.

| Question | Who sees it | Level | Columns | New |
| --- | --- | --- | ---: | ---: |
| 1. **Does any of this apply: disability benefits, disabled veteran, surviving spouse, rent refund last year?** "None of these" | Everyone, once | Basic | 131 | 58 |
| 2. What kind of pension is it? | Anyone with a pension | Basic | 54 | 2 |
| 3. Last year's rent, refunds and elections | Mostly OH and OK; senior renters in IA, UT and CO | Advanced | 56 | 24 |
| 4. Did you work and live there all year? | Workers comparing OR, ID, NM, HI | Basic | 39 | 0 |
| 5. Is heat included, is the rent subsidized, is the building taxed? | Renters, mainly NJ, VT, DC | Basic | 40 | 2 |
| 6. Other household income | NM, WI, PA, WV, AZ, OK, MA | Advanced | 20 | 0 |
| 7. Is the care licensed or rated? | Families paying for care in DC, LA, ME, NM | Basic | 14 | 6 |
| 8. Assessed value and lot | Owners in a few states | Advanced | 10 | 0 |
| 9. **What would the tax bill be on a home there?** | Senior owners in 48 states, and all HI owners | Advanced | 199 | 123 |
| 10. Nebraska property tax paid in 2026 | NE owners | Advanced | 15 | 15 |

Question 9 fills the most columns, but it is really a separate question for each state. Each answer fills one column
for that household, and few people know the bill on a home they don't own. Decision 2 offers another way.

**Withheld states.** Questions can fill their 22 columns, but only our own checks can publish them
([#736](https://github.com/yuorme/tax-visualizer/issues/736)):
- **DC:** ask renters whether their rent is subsidized ([#928](https://github.com/yuorme/tax-visualizer/issues/928)),
  and families for the DC child care credit details ([#916](https://github.com/yuorme/tax-visualizer/issues/916)).
- **Ohio:** ask once about earlier lump-sum pension elections
  ([#664](https://github.com/yuorme/tax-visualizer/issues/664)). School and city tax checks remain
  ([#918](https://github.com/yuorme/tax-visualizer/issues/918),
  [#420](https://github.com/yuorme/tax-visualizer/issues/420)).
- **Oregon:** hours worked, worth $18.72 a worker. "Worked all year" can fill it
  ([#906](https://github.com/yuorme/tax-visualizer/issues/906)).
- **Wisconsin:** the bill after credits ([#794](https://github.com/yuorme/tax-visualizer/issues/794),
  [#915](https://github.com/yuorme/tax-visualizer/issues/915)).

**Not worth asking.** These would fill 14 columns between them, 12 counted in question 3 and 2 in question 7: Alaska's
city sales tax relief for seniors (4), South Dakota's sales tax refund (4), the Kansas base year (3), Louisiana's care
star rating (2) and Montana's past refunds (1). Leave them blank with a plain reason, tracked in #1108.

## 4. Phone and desktop layout

The mockups show three directions with the same family: a married couple in Illinois earning $92,000 and $58,000, with
two children in care and an $8,200 tax bill. The first-visit screen uses a single person. All figures are examples
that I copied from the current engine. The file isn't in the repo; the pull request gives its location.

| | A. Tidied | B. Rework | C. Rethink |
| --- | --- | --- | --- |
| Idea | Today's page, cleaned up | The Canadian page's layout | A sentence you edit and a ranked list |
| Desktop | Chart on top, form and result below | Form left, results stay in view right | Sentence left, all states ranked right |
| Phone | Chart stays pinned | Chart stays pinned, then people and topic cards | Your total stays pinned; edits open in a sheet |
| Unfinished answer | Form locks | Only that box is marked | Stays in the sheet until Save |
| Blank states | A field per state | One shared question under the chart | One question at a time |
| Pros | Least to learn and review | Matches Canada, one question fills several states | Shortest start, answers "where is it lowest?" |
| Cons | Questions grow with every state, chart leaves the screen on a desktop | Rewrites the form and most of its browser tests | Defaults are hidden, more taps, chart waits for Save |
| Departs from #347 | Chart above the form, no stacked bars | Regrouped topics only | No topic cards, no Basic/Advanced, no regional chart |
| Cost (estimate) | 2 layout PRs | 3 layout PRs | 5 to 6 layout PRs |

**Recommendation: B.** It is what you already agreed in #347, and it leaves room for the shared question. C's ranked
list can become a later tab in B.

## 5. Shortlist and pair follow-ups

None of these is needed for launch:
- **[#437](https://github.com/yuorme/tax-visualizer/issues/437), shortlist across regions:** useful, but the five
  regions already reach every state. Do it first after launch. Direction C would include it.
- **[#756](https://github.com/yuorme/tax-visualizer/issues/756), extra overrides for the California–province pair:**
  after launch. It changes one card for one state.
- **[#757](https://github.com/yuorme/tax-visualizer/issues/757), entering the pair in Canadian dollars:** after
  launch. Build it on the answer sheet, because it adds a second way to enter the same wages.

## 6. Pull requests in order

This assumes B and the recommended answers. Each PR starts from main after the previous one merges. File names are in
section 8.

| # | Pull request | Class | What you see afterwards |
| ---: | --- | --- | --- |
| 1 | Land the Maine and Illinois tax rule from #1120 and clear old bill amounts. Its two new boxes wait for PR 7 | Normal engine | Correct credits after replacing a bill |
| 2 | Guard: lock while unfinished, never reuse a person's ID, check every household before saving or copying | Complex | The $1,000 and $420 errors are gone |
| 3 | Withheld states show no number, and blank states say why in plain words | Normal | DC, OH, OR and WI are hatched |
| 4 | Answer sheet and its randomized test, not connected yet | Complex | Nothing |
| 5 | Move the whole form onto the sheet, same look. Remove the lock | Complex | One unfinished box no longer blanks the page |
| 6 | New layout: people first, results beside the form, pinned phone chart | Complex, you merge | Direction B's frame, $75,000 first visit |
| 7 | Topic cards: children and care, home and bills | Complex, you merge | Each child's care sits with the child. ME and IL owners can say how much of a bill counts |
| 8 | Topic cards: retirement, spending, deductions. Results table | Normal, you merge | The rest of B |
| 9 | Let IA, UT, MO and CO take the shared facts from another home state | Normal engine | Nothing |
| 10 | The shared question, the pension kind and "all year" | Normal | Most working-age blanks fill with one tap |
| 11 | Senior property tax in other states, as decision 2 settles it | Normal engine | Seniors see most states |
| 12 | Nebraska tax paid, last-year and renter facts, DC questions | Normal | The remaining blanks worth filling |
| 13 | Publish each withheld state when its checks pass | Data, one PR a state | That state gets its number |

PR 5 is the one large step. Splitting it would leave two places holding answers, which is what broke #1115. The
numbers in PRs 2 to 8 must not change for any finished household; a test compares all 1,530 columns before and after
each.

## 7. Decisions for you

They are in order, because later ones depend on earlier ones. ★ marks the five that matter most. Costs are estimates.

1. ★ **Which direction?** A, B or C, or B with parts of C. *Recommend B.* Cost: 3 layout PRs, against 2 for A and 5 to
   6 for C.
2. ★ **What should seniors see in states where they have no bill?** (a) Blank until they enter one, (b) a total marked
   as an estimate, using the example relief our launch checks already use, or (c) a range. *Recommend b*, with the
   assumptions in the tooltip and any entered bill replacing it. This changes your 12 December choice in #794 to keep
   those assumptions out of the page. Two Texas seniors can differ by $500, so the mark must be obvious. With the same
   assumptions everywhere, blanks at first open fall from 578 to 107. Cost: one engine PR, plus making it work with an
   entered home value.
3. ★ **How should the form hold answers?** Guard only, guard then answer sheet, or Save on every card. *Recommend
   guard then sheet.* Cost: 3 PRs, all Complex. Direction C needs Save on every card.
4. ★ **What shows while an answer is unfinished?** Nothing (today), or the last finished result with "still using
   $58,000". *Recommend the last result.* Cost: part of PR 5.
5. ★ **Shared questions or one per state?** *Recommend shared*, placed under the chart with the states each one
   completes. Cost: one engine and one form PR, plus a check of each state's wording.
6. **What do withheld states show?** A hatched column with no number, a marked number, or no column. *Recommend
   hatched.* Cost: PR 3.
7. **What household opens first?** $0 wages, or a $75,000 example. *Recommend $75,000*, as in Canada. Cost: small.
8. **When does typing count?** At each key, or when you leave the box or press Enter. *Recommend on leaving*, so "2"
   is never priced on the way to "2,300". Cost: the chart moves slightly later.
9. **What does a reload keep?** *Recommend finished answers, with unfinished boxes blank and still marked.* The
   rejected text itself isn't saved. Cost: small.
10. **Can you copy a link with an unfinished answer?** *Recommend yes*: it shares the finished answers and says so.
    Cost: small.
11. **One age per child, or a second age for care?** *Recommend one*, and ask about care before the birthday only for
    a child who turned 13. Cost: small, and it removes a whole group of past errors.
12. **How are states ordered?** By region in alphabetical order, by region lowest first, or all ranked. *Recommend
    region, lowest first.* A ranked list can follow with the shortlist. Cost: small.
13. **What about the 14 rare columns in section 3?** Ask, assume or leave blank. *Recommend leave blank with the
    reason.* Cost: none.
14. **Where does the California–province card go?** At the bottom, or in its own results tab. *Recommend its own tab.*
    Cost: small, in PR 6.
15. **Do the shortlist and the pair follow-ups wait until after launch?** *Recommend yes.* Cost: none.

## 8. Technical detail

**Counts.** I ran the 30 launch cases against all 51 jurisdictions with the comparison logic in
`tests/us/p1105/comparison.test.ts`: once untouched and once after answering every control the editor offers. The
groups in section 3 come from leaving out one group of answers at a time and adding the group with the largest gain.
Bills are ranked last because each state needs its own. The counts add to 578. The question 1 count assumes everyone
answers "None of these". The assumed-relief test sets `seniorResidence: "launch-2026"`, which turns itself off when a
home value is entered. With it, 8 columns can't be completed instead of 230.

**The sheet.** A module with no page access, `src/us/ui/answers/sheet.ts`:

```ts
type Sheet = {
  household: UsScenario;                // always passes parseScenario; the only thing priced, saved or shared
  unfinished: Map<AnswerKey, string>;   // text by owner and question, e.g. "child-7/nmCareDays"
  joining: Person[];                    // people added but not complete
  nextId: number;                       // never goes back
};
apply(sheet, action): Sheet;            // set, clear, addPerson, removePerson, move, setTenure, setStatus
```

- Region, topic, level and comparison state live outside the sheet.
- One `dependsOn` table names each answer's parent. Clearing or removing the parent deletes the children in the same
  step: bill to its credit amounts, pension to its kind, federal care to the Maine split.
- Clearing an optional answer is a finished change. Clearing a required one leaves it unfinished: the box is blank and
  the page names the value still in use.
- An answer enters `household` only if `parseScenario` accepts the result. Otherwise it stays in `unfinished` with the
  reason.
- Saved data is `household` plus the names of the unfinished questions, never their text.

**How each PR #1115 failure is prevented:**

| Cause | Failures | Prevented by |
| --- | --- | --- |
| Counted too early | First digit of a bill published ($2) | Rule 1. Text counts on leaving the box |
| Rebuilding the page dropped or merged edits | NM days lost ($288); one row undid another's change ($112, $120); rejected days dropped a later fee ($120); DC months blocked a move; old Home boxes lost an edit after a topic switch | Rules 4 and 5. Every answer has its own key, and view changes never touch the sheet |
| Filed by row number | Replacement child inherited answers ($155, $220), also on the care topic; removal moved days ($280, $288); unfinished days moved ($420) | Rule 3. IDs are never reused |
| Old answers came back | Stale bill amounts; reload restored an old bill; reload mixed a new bill with old wages ($7,691 or $10,086); "No qualifying days" revived a claim ($288); removed child's care returned as "Other person" ($1,050); a move left Maine limits on ($3,000 of expenses) | Rule 2. One saved household, and children are deleted with their parent |
| Finished answers lost | Unfinished spouse lost wages on reload; one blank expense dropped another person's NM records ($480); second new child lost when the first had no age | Rule 4. Each person is complete or joining on their own |
| The form repaired answers | Maine split vanished ($210); rejected age 11.5 overwritten ($1,050); duplicate care people, then removal ($480); ages 13, 14, 13 rewrote care ($1,050, Maine $262) | Rule 6. Conflicts are flagged and both answers stay |
| Invalid household accepted | Copied link opened Canada ($2,200 at stake); Indiana pension and Nebraska premium above their totals | Rule 1. `parseScenario` runs before every change to `household` |

The guard covers the row-number, page-rebuild and invalid-household groups. It doesn't cover the Maine split or the
ages that rewrite care, so those errors stay until PR 5.

**Files and tests**

| PR | Main files | Tests |
| ---: | --- | --- |
| 1 | `src/us/engine/state/`, `src/us/contracts/household.ts` | The 24 cases in #1120, after its open $19 Maine finding is fixed |
| 2 | `src/us/ui/topics/editor.ts`, `care.ts`, `src/us/ui/wages/` | Browser test for each row in section 1's first three, failing on main first |
| 3 | `scripts/build.ts`, `src/us/ui/regions/chart.ts`, `src/us/ui/wages/result.ts` | Every status and gap has plain wording; no withheld number in the page |
| 4 | `src/us/ui/answers/`, `tests/us/answers/` | The randomized test and six broken copies |
| 5 | `src/us/ui/topics/`, `src/us/ui/wages/`, `src/ui/country/us-scenario.ts` | A short seeded browser run compares every box with the sheet |
| 6–8 | `src/us/ui/`, `src/ui/styles.css`, `tests/e2e/` | 375, 430 and desktop, light and dark, no sideways scroll, axe at 0 |
| 9 | `src/us/contracts/household.ts`, `src/us/engine/state/` | New golden cases for each state, at home and compared |
| 10–12 | `src/us/ui/topics/fields.ts` or its replacement; engine files for 11 | The column count falls by the numbers in section 3 |
| 13 | `data/us/2026/publication/status.yaml` | `src/us/publication/check.ts` passes for that state |

**Limits.** I reproduced the $1,000 and $420 errors myself. The other amounts come from the PR #1115 and #1120
reviews. "Licensed or rated" care in question 7 stands for separate rules in each state, and its wording needs
checking against each form. The PR counts are estimates.
