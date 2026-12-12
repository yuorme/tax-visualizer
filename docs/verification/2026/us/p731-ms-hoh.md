# Mississippi Head of Family ordinary-unmarried federal HoH assumption (#731)

Issue [#731][issue731] resolves the `filingUnit.mississippiMaritalStatus` coverage gap in
`src/us/engine/state/base/regions/sc/other-bases.ts` that previously blocked every federal head of household
with a possible qualifying child, including both Mississippi head-of-household launch profiles (`hoh-one-child`
and `hoh-eitc-two-children`).

## Primary sources

1. **Miss. Code Ann. § 27-7-21(d) and (n)** (personal exemptions, Head of Family definition and status rule;
   [cached extract][ms-statute], lines 138 and 164):
   > **(d) Head of family individuals.** ... The term "head of family" means an individual who is single, or
   > married but not living with his spouse for the entire taxable year, who maintains a household which
   > constitutes the principal place of abode of himself and one or more individuals who are dependents under
   > the provisions of Section 152(a) of the Internal Revenue Code of 1954, as amended. The head of family
   > individual shall be entitled to the additional dependent exemption as provided in subsection (e) of this
   > section only to the extent of dependents in excess of the one (1) dependent needed to qualify as head of
   > family.
   >
   > **(n) Status.** The status on the last day of the taxable year, except in the case of the head of family
   > as provided in subsection (d) of this section, shall determine the right to the exemptions provided in
   > this section; provided, that a taxpayer shall be entitled to such exemptions, otherwise allowable, if the
   > husband or wife or dependent has died during the taxable year.
2. **2025 Mississippi Form 80-100 (Resident, Non-Resident and Part-Year Resident Income Tax Instructions for
   Forms 80-105 and 80-205, Rev. 12/25), p. 6** ([cached extract][ms-return], lines 381–408; carried forward
   for 2026 in `data/us/2026/south-central/MS.yaml` since 2026 Form 80-100 is not yet published):
   > **Line 4: Head of Family** — A Head of Family individual is a taxpayer who is single and who maintains a
   > household which constitutes the principal place of abode for himself or herself AND one or more
   > dependents. A married individual must live apart from his/her spouse for the entire year to qualify for
   > Head of Family filing status. If the dependent does not live in the same home with the taxpayer, such
   > taxpayer does not qualify as head of family even though the taxpayer may contribute to the support and
   > maintenance of a separate household for the dependent. You must have a dependent of yours living in the
   > home with you for the entire year to file as head of family. By checking line 4 of the tax return to file
   > as head of family, you are allowed $8,000 on line 11 and $1,500 for the required dependent listed on line
   > 6 which totals $9,500 for your head of family status exemption.
   >
   > **Line 5: Single** — A single taxpayer status is allowed for a person who is not married or who is married
   > but legally separated from his/her spouse on the last day of the tax year.
3. **Mississippi DOR Individual Income Tax FAQ** ([cached extract][ms-faq], lines 228–233):
   > Head of Family is an individual who is single and maintains a household which constitutes the principle
   > place of abode for himself/herself and has one or more dependent(s) living in the home.
   >
   > A married individual must live apart from his/her spouse for the entire year and have one or more
   > dependent(s) living in the home for the entire year to qualify as head of family.
4. **2026 Mississippi tax rate, standard deduction and exemption amounts** ([cached DOR General
   Information][ms-general]):
   - Standard deduction: `$3,400` Head of Family, `$2,300` Single.
   - Personal exemption: `$8,000` Head of Family, `$6,000` Single; `$1,500` per IRC § 152 dependent.
   - 2026 income tax rate: `0%` on the first `$10,000` of taxable income, `4%` on the excess over `$10,000`,
     rounded to the nearest whole dollar (Form 80-100, p. 22).

## Ruling

Beyond federal Head of Household (`26 U.S.C. § 2(b)` and `§ 7703(b)`), Mississippi requires:

1. **A full-year resident IRC § 152(a) dependent (`monthsInHome === 12`)** living in the taxpayer's home
   (including a qualifying foster child under `26 U.S.C. § 152(f)(1)(C)`). This rule remains enforced by
   `residentDependent` in `src/us/engine/state/base/regions/sc/other-bases.ts`. A federal Head of Household
   without a full-year resident dependent falls back to Mississippi **Single** (`$2,300` standard deduction,
   `$6,000` personal exemption), subject to the birth-year coverage gap below.
2. **Birth-year dependent (`age === 0`, `monthsInHome < 12`):** Neither Miss. Code Ann. § 27-7-21(d)/(n)
   (which states a death exception only and carves out Head of Family from the year-end status rule) nor
   Form 80-100 p. 6 nor the MS DOR FAQ nor Form 89-350 ([cached withholding guide][ms-guide], lines 861–876)
   settles whether a dependent child born during the tax year who lived in the home from birth satisfies
   Form 80-100's "living in the home with you for the entire year" requirement; the household contract also
   lacks birth-date and residence-since-birth facts. Under the pre-launch `$15` materiality rule
   (`docs/agents/us-engine.md` and `docs/SCOPE.md`, until #640), when no dependent lived there all year and a
   newborn (`age === 0` IRC § 152 dependent) is present, `other-bases.ts` prices the household's optimal
   Mississippi tax under both Head of Family and Single (choosing the better of standard vs. itemized for each
   status) and emits `filingUnit.mississippiHeadOfFamilyResidence` ([#755][issue755]) only when
   `|Single − Head of Family| > $15` (or when schedule/credit data are unavailable to price the difference).
   The `$15` is project policy, not a Mississippi amount; it is read from `head-of-family-residence-gap-materiality`
   in `data/us/2026/base-parameters/MS.yaml` (`estimated: true`). When the difference is `$15` or less, it completes
   with the higher-tax status, which is Single in every case found; Single also breaks a tie, as the strict
   reading of the full-year rule. Above `$15`, the household calculator (`resolveMississippiNewborn` in
   `src/us/engine/household/elections.ts`) replays the whole return under each reading, through both passes, and
   applies the threshold to the household's income taxes. This counts the federal Schedule A deduction of the
   Mississippi tax (see "Round-3 coverage" below). A standalone state return keeps its supplied federal lines and
   still gaps above `$15`. Following Alabama and Arkansas in the same region, short residence of an older
   dependent (`age > 0`, `monthsInHome < 12`) assumes a full year of life and falls back to Single. Tracked in
   [#755][issue755].
3. **Marital status:** For an unmarried (single, divorced, legally separated, or widowed) federal Head of
   Household — and for a married taxpayer living apart from their spouse for the entire year with a full-year
   dependent — Mississippi adds no marital requirement beyond federal Head of Household. Mississippi diverges
   only for married taxpayers who shared a home with a spouse during January–June (federal "considered
   unmarried" under `26 U.S.C. § 7703(b)`) or who lived apart all year without legal separation and have no
   full-year dependent; both must file a **Married** return in Mississippi.

Under the approved ruling (`docs/agents/us-engine.md` and `docs/SCOPE.md`):

- **Assume an ordinary single-adult federal Head of Household is unmarried or legally separated**, matching
  Alabama's existing Head of Family applicant assumption (`src/us/engine/state/base/regions/sc/index.ts`).
  Married-living-apart filers who must file a Married return in Mississippi sit with married filing
  separately outside US launch scope ([docs/SCOPE.md][scope]). For such a filer, Mississippi Head of Family
  vs. Single differs by `$3,100 × 4% = $124/year` (and vs. Married Filing Separate with split exemptions by
  `$3,850 × 4% = $154/year` for one child or `$4,600 × 4% = $184/year` for two children); this scope boundary
  is disclosed in `src/us/engine/state/base/regions/sc/index.ts`.
- **Remove** `possibleMarriedHead` and the `filingUnit.mississippiMaritalStatus` gap from
  `src/us/engine/state/base/regions/sc/other-bases.ts`, and remove the dead `issueLinks` entry from
  `data/us/2026/publication/profiles.yaml`.
- **Retain** `residentDependent`, the Single fallback when `!residentDependent` (except the narrow birth-year
  residence gap above), the federal-Single upkeep gap (`filingUnit.headOfFamilyMaintenance`), and the
  separately housed parent + resident dependent upkeep gap (`filingUnit.headOfFamilyMaintenance`,
  [#648][issue648]).

## Hand-computed 2026 Mississippi calculations

All calculations apply Form 80-105 lines 4–17 and the 2026 schedule (`0%` through `$10,000`, `4%` above
`$10,000`, rounded to the nearest whole dollar).

### Launch profiles (`data/us/2026/publication/profiles.yaml`)

Default family Section 125 employee health premium is `$7,471` (`data/us/2026/federal.yaml`, KFF 2026 proxy;
excluded from Mississippi wages per `section125-excluded: true`). Neither launch profile has enough itemized
deductions to exceed Mississippi's `$3,400` Head of Family standard deduction in either tenure.

- **`hoh-one-child` (owner and renter):** Wages `$55,000`, 1 full-year child age 8 (`monthsInHome: 12`, CTC).
  - Line 13 (MS AGI): `$55,000 − $7,471 = $47,529`
  - Line 4 / Line 14 (Head of Family standard deduction): `$3,400`
  - Line 15 (exemptions): `$8,000 + 1 × $1,500 = $9,500`
  - Line 16 (taxable income): `$47,529 − $3,400 − $9,500 = $34,629`
  - Line 17 (state income tax): `round(($34,629 − $10,000) × 4%) = round($985.16) =` **`$985`**
- **`hoh-eitc-two-children` (owner and renter):** Wages `$24,000`, 2 full-year children ages 3 and 6.
  - Line 13 (MS AGI): `$24,000 − $7,471 = $16,529`
  - Line 14 (Head of Family standard deduction): `$3,400`
  - Line 15 (exemptions): `$8,000 + 2 × $1,500 = $11,000`
  - Line 16 (taxable income): `$16,529 − $3,400 − $11,000 = $2,129`
  - Line 17 (state income tax): `$2,129 <= $10,000` -> **`$0`**

### Worked cases for changed goldens and new `#731` boundaries (zero health premium)

- **Batch 4 own-child probe (`$40,000`, 1 full-year child age 8):** Head of Family, `$3,400` standard,
  `$8,000 + $1,500 = $9,500` exemptions, taxable `$40,000 − $3,400 − $9,500 = $27,100`, state tax
  `($27,100 − $10,000) × 4% =` **`$684`**.
- **Full-year child vs. 11-month child boundary (`$50,000`, 1 child age 8):**
  - `monthsInHome: 12`: Head of Family, `$50,000 − $3,400 − $9,500 = $37,100` taxable, state tax
    `($37,100 − $10,000) × 4% =` **`$1,084`**.
  - `monthsInHome: 11` (and `7`, `6`, `0`; also `ms-foster-seven-months-spouse-status-unknown`): Single,
    `$50,000 − $2,300 − ($6,000 + $1,500) = $40,200` taxable, state tax `($40,200 − $10,000) × 4% =`
    **`$1,208`** (`+$124`).
- **Full-year foster child (`$50,000`, 1 foster child age 10, `monthsInHome: 12`, CTC):** Qualifying dependent
  under IRC § 152(f)(1)(C) living in the home all year -> Head of Family, `$3,400` standard, `$9,500`
  exemptions, taxable `$37,100`, state tax **`$1,084`**.
- **Birth-year child (`age: 0`, `monthsInHome: 5`, CTC) and `$15` materiality boundary:**
  - `$15,000` wages (1 newborn): Single `$15,000 − $2,300 − $7,500 = $5,200` taxable (**`$0`** tax) vs. Head
    of Family `$15,000 − $3,400 − $9,500 = $2,100` taxable (**`$0`** tax). Difference `$0 <= $15` -> no gap;
    tie defaults to Single (`$5,200` / `$0`).
  - `$20,000` wages (1 newborn): Single `$20,000 − $2,300 − $7,500 = $10,200` taxable
    (`round(($10,200 − $10,000) × 4%) =` **`$8`** tax) vs. Head of Family `$7,100` taxable (**`$0`** tax).
    Difference `$8 <= $15` -> no gap; lower-risk default Single (`$10,200` / `$8`).
  - `$20,187` wages (1 newborn, exact `$15` inclusive boundary): Single `$10,387` taxable
    (`round($387 × 4%) = round($15.48) =` **`$15`** tax) vs. Head of Family `$7,287` (**`$0`** tax).
    Difference `$15 <= $15` -> no gap; Single (`$10,387` / `$15`).
  - `$20,188` wages (1 newborn, first dollar above `$15`): Single `$10,388` taxable
    (`round($388 × 4%) = round($15.52) =` **`$16`** tax) vs. Head of Family `$7,288` (**`$0`** tax).
    Difference `$16 > $15` -> emits `filingUnit.mississippiHeadOfFamilyResidence` ([#755][issue755]).
  - `$25,000` wages + `$10,000` charitable gifts (1 newborn): Schedule A charity
    `$10,000 − 0.5% × $25,000 = $9,875` beats both standard deductions; Single itemized `$7,625` taxable
    (**`$0`**) vs. Head of Family itemized `$5,625` taxable (**`$0`**). Difference `$0 <= $15` -> no gap;
    Single itemized (`$9,875` deduction, `$7,625` taxable, **`$0`** tax).
  - `$50,000` wages (1 newborn, or 1 newborn alongside a 6-month age-8 child): Single `$40,200` taxable
    (**`$1,208`**) vs. Head of Family `$37,100` (**`$1,084`**) — or `$38,700` (**`$1,148`**) vs. `$35,600`
    (**`$1,024`**) with two dependents — a `$124` difference (`> $15`) -> emits
    `filingUnit.mississippiHeadOfFamilyResidence` ([#755][issue755]). With `monthsInHome: 12` (or alongside a
    full-year older child), `residentDependent` is true -> Head of Family (`$37,100` / `$1,084`, or `$35,600`
    / `$1,024` with two dependents). An age-0 EITC-only non-dependent (`CTC=false`, `ODC=false`) is not an
    IRC § 152 dependent -> Single (`$41,700` / `$1,268`).
- **Age-1 child with 5 months in home (`$50,000`, 1 child `age: 1`, `monthsInHome: 5`, CTC):** Older than
  birth-year (`age > 0`), so no birth-year gap applies -> Single, `$2,300` standard, `$7,500` exemptions,
  taxable `$40,200`, state tax **`$1,208`**.
- **Full-year parent + second dependent (`$50,000`, `ms-parent-and-newborn-two-months`,
  `ms-parent-and-recent-foster-placement`, `ms-parent-and-autumn-adoption`, and the five sibling p6a-sc
  parent-plus-dependent cases):** Full-year resident parent establishes Head of Family (`monthsInHome: 12`,
  ODC eligible) and both dependents earn `$1,500` exemptions regardless of the second dependent's months in
  home (`0`–`7`). Taxable income is `$50,000 − $3,400 − ($8,000 + 2 × $1,500) =` **`$35,600`**, state tax
  **`$1,024`**.
- **Full-year parent + 7-month EITC-only non-dependent child (`$50,000`,
  `ms-parent-and-seven-month-child-possible-released-claim`):** Full-year resident parent establishes Head of
  Family and one `$1,500` exemption; EITC-only child (`CTC=false`, `ODC=false`) adds no exemption. Taxable
  income is `$50,000 − $3,400 − $9,500 =` **`$37,100`**.
- **Two full-year children (`$100,000`, `ms-head-dependent`):** Head of Family, `$3,400` standard,
  `$8,000 + 2 × $1,500 = $11,000` exemptions, taxable `$100,000 − $3,400 − $11,000 =` **`$85,600`**.
- **No IRC § 152 dependent (`$50,000`, 0 dependents or 12-month EITC-only non-dependent child):** Single,
  `$2,300` standard, `$6,000` exemption, taxable **`$41,700`**, state tax **`$1,268`**.
- **Rounding step at `4%` (`$22,912` vs. `$22,913`, HoH with 1 full-year child):** Whole-dollar taxable income
  times `4%` cannot hit an exact `.50` (multiples of `$0.04`); the nearest step is `$0.48` vs. `$0.52`:
  `$10,012` taxable gives `$0.48` -> **`$0`**; `$10,013` taxable gives `$0.52` -> **`$1`**.
- **Itemized HoH with 2026 0.5% charitable floor (`$100,000` wages, `$15,000` gifts, 1 full-year child):**
  Schedule A charity `$15,000 − 0.5% × $100,000 = $14,500` (beats `$3,400` standard), exemptions `$9,500`,
  taxable `$100,000 − $14,500 − $9,500 = $76,000`, state tax `($76,000 − $10,000) × 4% =` **`$2,640`**.

## Round-3 coverage

Removing the marital gap made several Mississippi Head of Family paths complete for the first time. The round-3
review found three that came out silently wrong. A sweep of the other newly completed paths (seniors, blind,
care, EITC-only, itemizers) found no further difference. Tests are in
`tests/us/p731/mississippi-hoh-coverage.test.ts`.

**Federal offset in the newborn threshold (#755).** The household is federal HoH with `$45,000` wages, one newborn
who was in the home 5 months, `$27,100` mortgage interest, and no property tax, sales tax or miles. The federal
return itemizes.
- Mississippi Single itemized: `$45,000 − $27,100 − $7,500 = $10,400` taxable, so `$400 × 4% =` **`$16`** tax.
- Mississippi Head of Family itemized: `$45,000 − $27,100 − $9,500 = $8,400` taxable, so **`$0`** tax.
- Federal Schedule A includes the Mississippi tax:
  - Single: `$27,100 + $16 = $27,116`, so federal taxable income is `$17,884`. The HoH tax table row
    `$17,850–$17,900` is taxed at its `$17,875` midpoint: `$1,770 + 12% × ($17,875 − $17,700) =` **`$1,791`**.
  - Head of Family: `$27,100`, so federal taxable income is `$17,900`. The row `$17,900–$17,950` gives
    `$1,770 + 12% × ($17,925 − $17,700) =` **`$1,797`**.
- Household difference: `$16 − $6 = $10`. That is within `$15`, so the household completes as Single ($16 state).
- With `$27,105` of mortgage interest, the federal taxable incomes are `$17,879` and `$17,895`, the same table
  row. The difference stays `$16`, so the household gaps.
- Exact boundary, `$26,985` of mortgage interest:
  - Mississippi: Single `$10,515` taxable, `$515 × 4% = $20.60`, which rounds to `$21`. Head of Family `$0`.
  - Federal: Single `$17,994` taxable, so `$1,770 + 12% × ($17,975 − $17,700) = $1,803`. Head of Family `$18,015`,
    so `$1,809`.
  - Household difference: `$21 − $6 = $15`. Not above `$15`, so it completes as Single with `$21` of state tax.
- With `$26,978`, the federal taxable incomes `$18,001` and `$18,022` share a row. The difference stays `$21`, so
  the household gaps.

Why the base can still settle differences of `$15` or less on its own: Single's extra state tax only adds to the
federal Schedule A deduction. That lowers federal tax by at most the marginal rate times the state difference,
plus one tax-table row (`$50 × 24% = $12`). So a state difference of `$0`–`$15` gives a household difference
between `−$12` and `$15`, still within the threshold. Above `$15`, the household calculator prices both readings
through both passes and compares the scores (federal, state and local income tax).

**Age 65 and blind exemptions (#696).** Form 80-100 line 8 ([cached return][ms-return], lines 409–440) adds
`$1,500` for each filer who is 65 or older or blind. Take a 66-year-old federal HoH with `$50,000` wages and one
full-year child: `$50,000 − $3,400 − ($9,500 + $1,500) = $35,600` taxable, so **`$1,024`** tax. Without line 8
the engine gave `$1,084`. The household estimate already gaps seniors under #696, but the standalone base now
completed. The Mississippi base now raises `filingUnit.adults.age` (#696) for any adult outside working-age
coverage, meaning age 65 or older or blind, under every filing status. At age 64 the base completes at `$37,100`
taxable (`$1,084`).

**Filed Form 2441 credit (#669).** Mississippi code 44 ([MS DOR FAQ][ms-faq], line 340) is a credit of 25% of
the federal child and dependent care credit when AGI is `$50,000` or less. It is not modelled. Take a federal HoH
with `$45,000` wages, a full-year five-year-old and a filed federal care credit of `$1,050`:
- Without the credit: `$45,000 − $3,400 − $9,500 = $32,100` taxable, so `$884` tax.
- With the credit: `25% × $1,050 = $262.50`, which rounds to `$263`, so the tax should be `$621`.

The deferred-care guard used to return early when the household had no care claim. It now treats a positive
filed Form 2441 line (credit, tentative credit, net expenses or expense basis) as a claim. That is a shared
change, so it applies to every state with an unmodelled care program. Household estimates are unchanged,
because their federal lines come from the household claim.

**Sweep of the other newly completed paths.** Each is a federal HoH household priced through
`calculateHousehold`, and each matched a hand calculation:
- Age 64 with a full-year child, `$50,000`: Head of Family, `$37,100` taxable, `$1,084`.
- Age 65, or blind at 40: `filingUnit.adults.age` (#696). A qualifying pension gives `annualQualifyingPension`.
- A household care claim (`$3,000` for a five-year-old, `$45,000`): `ms-unused-dependent-care` (#669).
- EITC-only full-year child, `$30,000`: not a dependent, so Single. `$30,000 − $2,300 − $6,000 = $21,700`
  taxable, `$468`. Mississippi has no state EITC.
- Itemizer, `$90,000` with `$15,000` mortgage, `$4,000` property tax, `$9,000` medical and `$3,000` gifts:
  - Mississippi itemized: medical `$9,000 − 7.5% × $90,000 = $2,250`, charity `$3,000 − 0.5% × $90,000 = $2,550`,
    plus `$4,000` and `$15,000`, for a total of `$23,800`.
  - Taxable: `$90,000 − $23,800 − $9,500 = $56,700`, so `$1,868` tax.
- Medical-only itemizer, `$40,000` with `$8,000` medical: `$5,000` deduction, `$25,500` taxable, `$620`.
- Gifts-only itemizer, `$30,000` with `$6,000` gifts: `$5,850` deduction, `$14,650` taxable, `$186`.

## Existing golden and test changes

Only Mississippi Head of Household cases whose `filingUnit.mississippiMaritalStatus` gap clears were updated;
all inputs were preserved and no golden file was re-captured:

- `tests/us/p414-south-central/golden-batch4.json` (1 case): moved `"federal head of household with the
  taxpayer's own child"` from `gaps` to `probes` (`head-of-household`, `$3,400` standard, `$9,500`
  exemptions, `$27,100` taxable, `$684` state tax).
- `tests/us/p6a-sc/golden.json` (12 MS cases): replaced `filingUnit.mississippiMaritalStatus` gaps with
  independently computed complete bases:
  - 11 cases with a full-year resident dependent resolve to `head-of-household`: `ms-head-dependent`
    (`$85,600`), `ms-full-year-child-spouse-residence-unknown` (`$37,100`),
    `ms-parent-and-seven-month-child-possible-released-claim` (`$37,100`), and the 8 two-dependent full-year
    parent cases (`ms-parent-and-six-month-dependent-stepchild`,
    `ms-parent-and-seven-month-other-dependent-child`, `ms-parent-and-newborn-two-months`,
    `ms-parent-and-recent-foster-placement`, `ms-parent-and-autumn-adoption`,
    `ms-parent-and-december-adoption`, `ms-parent-and-december-foster-placement`,
    `ms-parent-and-five-completed-months-stepchild`, each `$35,600`).
  - 1 case without a full-year resident dependent (`ms-foster-seven-months-spouse-status-unknown`, 7-month
    age-10 foster child) resolves to `single` (`$2,300` standard, `$7,500` exemptions, `$40,200` taxable).
- `tests/us/p6a-sc/base.test.ts`: updated the zero-month birth/placement test to assert the complete
  `head-of-household` base (`$35,600`) for those three full-year-parent cases.
- `tests/us/p578/mississippi.test.ts`: updated the two released-claim tests (separately housed parent with
  0 months + 7-month EITC-only children) to assert `single` (`$40,200` taxable, `$1,208` state tax).
- `data/us/2026/publication/status.yaml`: regenerated via `npm run verify:publication -- --write`, removing
  only the `US-MS` `filingUnit.mississippiMaritalStatus` blocker for `hoh-one-child` and
  `hoh-eitc-two-children`.

## Mutation sweep

Eighteen isolated single-rule mutations of `mississippiAmounts` in
`src/us/engine/state/base/regions/sc/other-bases.ts` were executed in scratch space outside the worktree
against `tests/us/p731/mississippi-hoh.test.ts` with passing positive controls before and after and byte-exact
file restoration: **18/18 killed, 0 survived**:

1. `monthsInHome >= 11` instead of `=== 12` in `residentDependent` — killed.
2. `monthsInHome > 6` (federal rule) instead of `=== 12` — killed.
3. Round-1 survivor #1: `monthsInHome === 12 || d.age === 0` in `residentDependent` — killed.
4. Round-1 survivor #2: `&& d.relationship !== "foster-child"` in `residentDependent` — killed.
5. Dropping `otherDependentCreditEligible` from `residentDependent` — killed.
6. Dropping `childTaxCreditQualifyingChild` from `residentDependent` — killed.
7. Accepting `eitcQualifyingChild` in `residentDependent` — killed.
8. Dropping the birth-year `filingUnit.mississippiHeadOfFamilyResidence` guard — killed.
9. Dropping `!residentDependent` from the birth-year guard — killed.
10. Dropping `federalStatus === "head-of-household"` from the birth-year guard — killed.
11. Dropping the dependency test from the birth-year guard — killed.
12. Dropping `otherDependentCreditEligible` from the birth-year guard — killed.
13. Widening `d.age === 0` to `d.monthsInHome < 12` in the birth-year guard — killed.
14. Dropping the `!residentDependent` fallback to `"single"` — killed.
15. Mapping every federal `head-of-household` unconditionally to `"single"` — killed.
16. Dropping the federal-`single` `filingUnit.headOfFamilyMaintenance` guard — killed.
17. Dropping the separately housed parent `filingUnit.headOfFamilyMaintenance` guard — killed.
18. Changing `d.monthsInHome < 12` to `<= 12` in the separately housed parent guard — killed.

Round-2 fix sweep (19 isolated mutations on the age boundary, materiality comparison, data threshold, status
default, standard/itemized pricing and fail-closed guard, plus round-1 survivors) against
`tests/us/p731/mississippi-hoh.test.ts` and `tests/us/p578/mississippi.test.ts`, with passing controls before
and after and byte-exact restoration: **19/19 killed**. Mutants: `age <= 1`, no age guard, `>=` instead of `>`,
data threshold `0`, `14`, `16` and `200`, signed instead of absolute difference, tie to Head of Family, immaterial
to Head of Family, immaterial to the lower tax, standard-only pricing, `Math.max` instead of `Math.min`, fail-open
on missing schedule or credit data, always throw, never throw, Head of Family priced as Single,
`monthsInHome === 12 || age === 0`, and the other-dependent credit dropped from the birth-year guard.

Round-3 sweep: 20 isolated mutants against the two `tests/us/p731` files and `tests/us/p578/mississippi.test.ts`,
with a passing control before and after and byte-exact restore. 19 were killed:
- household replay: removed; `>=` instead of `>`; picks the lower tax; ignores the threshold; reading dropped
  from the preliminary or the final pass; base ignores the forced reading; data threshold `9` or `16`;
- senior and blind guard: removed; Head of Family only; age only, without blind;
- filed care: ignored at the early return or in the trigger; `>= 0`; each of the four filed lines dropped.

One mutant survived: the replay accepting a run that has a winner but also other gaps. It is equivalent in
practice. The replay starts only when `#755` is the sole gap, and the two readings differ only in the Mississippi
filing status. The check is kept as a guard.

[ms-statute]: ../sources/p731-ms-27-7-21.txt
[ms-return]: ../sources/p4-sc-ms-return.txt
[ms-faq]: ../sources/p4-sc-ms-faq.txt
[ms-general]: ../sources/p4-sc-ms-general.txt
[ms-guide]: ../sources/p4-sc-ms-guide.txt
[scope]: ../../../SCOPE.md#us-launch-scope
[issue648]: https://github.com/yuorme/tax-visualizer/issues/648
[issue731]: https://github.com/yuorme/tax-visualizer/issues/731
[issue755]: https://github.com/yuorme/tax-visualizer/issues/755
[tests]: ../../../../tests/us/p731/mississippi-hoh.test.ts
[golden]: ../../../../tests/us/p731/golden.json
