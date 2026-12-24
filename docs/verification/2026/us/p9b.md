# Editing a 2026 US wage household

The offline US view edits gross annual wages, year-end ages, SSN eligibility, one eligible filing status and
up to six dependents. Each dependent has an age (0–120), relationship, months at home, student and disability status,
and explicit federal credit eligibility. Selecting joint filing requires a second age and wage, including an
entered zero for a spouse without wages. Six is a form limit. An over-limit link keeps its original household
until the user chooses a supported count. Incomplete entries hide the amount and disable Copy link.

The build validates the production year with `loadYear` and embeds it compressed in the US worker. The worker
expands it once and calls P8b with the selected home column. Missing columns display a coverage gap. An incomplete
column displays the engine's known subtotal and reasons. Spending, housing, driving and earner assumptions show
their engine provenance. Info buttons carry the default's source, vintage and derivation when available.
[Household engine and sources](p8b.md) · [US scope](../../../us-scoping.md#choosing-states-and-dc-at-375-px)

## Input precision and persistence

The editor rounds wages with `Math.round` before each calculation and shows the accepted amount on commit.
Restoring a device draft or link rounds every monetary entry, including benefits contributions, spending and
the home property bill. Percentages, distance and fuel efficiency retain their precision. The contract accepts
the locked fractional-dollar fixtures. [US whole-dollar decision](https://github.com/yuorme/tax-visualizer/issues/509)

Text counts when the user leaves a box or presses Enter, and every other control finishes the open box first.
Finishing a box changes only what that box holds. Everything else comes from the last accepted household and the
entries finished since then, never from a box that is still being changed. A mouse press finishes the box only after
its click has landed, and rows keep their elements when they are renumbered, so a click, list, arrow or double click
stays with the person, statement or bill it was on. One click saves and updates the link at most once. Prefilled
amounts stay until the new estimate arrives.
An edit is accepted only when the whole household is valid and its link opens as the same household. Otherwise the
last accepted household stays in the link and device draft, and the reason appears at the box. Saving and Copy link
use the same check. A New Mexico child's signed care days may not exceed the days in the tax year. A link saved with
more still opens with the same result, and that child's statements must fit the year once they are edited.
[Acceptance cases](../../../../tests/us/p1165/acceptance.test.ts) ·
[Boxes, limits, reload and Back](../../../../tests/us/p1165/finish-boxes.mjs) ·
[Random edits against a model](../../../../tests/us/p1165/random-edits.mjs) ·
[Random mouse edits against a model](../../../../tests/us/p1165/random-mouse.mjs)

US version-one links keep the P9a household. The optional `defaults` parameter identifies controls still using
their starting values, including a default zero. An edited zero remains User-entered across sharing and reload.
P9a links and device drafts without provenance treat their supplied facts as entries. Changing home uses the
existing transition that clears its bill and rate overrides and retains the household's entries.
[Scenario routing](p9a.md) · [Household contract](p3.md)

## Independent amounts

The New York owner displays **$29,660** from the verified $29,659.922044726132 total. The Texas renting family
displays **$13,477** from $4,843 federal income tax, $7,650 FICA and $984 sales tax. The browser opens both
as US links and checks their home results. [P8b households and expectations](../../../../tests/us/p8b/households.json)

- Entering $64,999.50 for the family's first earner increases accepted pay by $1,000. The 12% bracket adds
  $120 and 7.65% FICA adds $76.50. The total displays as $13,674. Giving the second earner the same raise
  brings the total to $13,870.
- Moving their child from age 8 to 17 replaces the $2,200 child credit with $500, bringing tax to $15,570.
  Removing the dependent gives $16,070. Entering a dependent and confirming child or other dependent eligibility
  restores the corresponding credit.
- A Texas renter with no premium, taxable spending or mileage owes $382.50 FICA on $5,000 pay. At age 24,
  yearly tax displays as $383. At 25 the childless EITC is $384 ($5,025 table midpoint × 7.65%, rounded).
  Net tax displays as −$2. With two 24-year-olds each earning $5,000, FICA is $765. When either spouse
  qualifies by age, the $664 credit reduces net tax to $101. One EITC-qualifying child yields
  round($10,025 × 34%) = $3,409, bringing net tax to −$2,644.
- At $100,000 for one earner with zero other tax, the head-of-household standard deduction is $24,150.
  The $75,875 table midpoint gives round($7,740 + 22% × $8,425) = $9,594 of federal income tax.
  The single standard deduction of $16,100 gives round($5,800 + 22% × $33,525) = $13,176.
  Adding $7,650 FICA gives $17,244 and $20,826 respectively.

The independent calculations use the collected federal schedules, EITC table convention, child-credit parameters
and employee payroll rates. Each program cites the underlying publication.
[Federal parameters](../../../../data/us/2026/federal.yaml) · [Source index](../../../../data/us/2026/sources.yaml)

## Reproduction

Run `npm ci`, then `npm run check:auto -- origin/main HEAD` under Node 26. The production-worker tests check
both P8b households, missing and partial coverage, rounding of all entered monetary fields and link provenance.
After building, `node tests/us/p9b/edit-household.mjs` exercises edits, invalid combinations, sharing, restoration
and horizontal fit at 375, 430 and 1280 px in light and dark mode with the network disabled.
`npm run e2e:country-links` runs both routing checks and the wage editor check in the CI features shard for
US, Canadian and shared changes. `npm run compare -- origin/main`
compares the Canadian view and control state through 13 steps in all six viewport and theme combinations.
