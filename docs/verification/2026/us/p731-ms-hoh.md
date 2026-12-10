# Mississippi Head of Family ordinary-unmarried federal HoH assumption (#731)

Issue [#731][issue731] resolves the `filingUnit.mississippiMaritalStatus` coverage gap in
`src/us/engine/state/base/regions/sc/other-bases.ts` that previously blocked every federal head of household
with a possible qualifying child, including both Mississippi head-of-household launch profiles (`hoh-one-child`
and `hoh-eitc-two-children`).

## Primary sources

1. **Miss. Code Ann. § 27-7-21(d)–(e)** (personal exemptions, Head of Family definition):
   > The term "head of family" means an individual who is single, or married but not living with his spouse for
   > the entire taxable year, who maintains a household which constitutes the principal place of abode of
   > himself and one or more individuals who are dependents under the provisions of Section 152(a) of the
   > Internal Revenue Code of 1954, as amended.
2. **2025 Mississippi Form 80-100 (Resident, Non-Resident and Part-Year Resident Income Tax Instructions for
   Forms 80-105 and 80-205, Rev. 12/25), p. 6** ([cached extract](../sources/p4-sc-ms-return.txt), lines
   381–408; carried forward for 2026 in `data/us/2026/south-central/MS.yaml` since 2026 Form 80-100 is not yet
   published):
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
3. **Mississippi DOR Individual Income Tax FAQ** ([cached extract](../sources/p4-sc-ms-faq.txt), lines
   228–233):
   > Head of Family is an individual who is single and maintains a household which constitutes the principle
   > place of abode for himself/herself and has one or more dependent(s) living in the home.
   >
   > A married individual must live apart from his/her spouse for the entire year and have one or more
   > dependent(s) living in the home for the entire year to qualify as head of family.
4. **2026 Mississippi tax rate, standard deduction and exemption amounts** ([cached DOR General Information](../sources/p4-sc-ms-general.txt)):
   - Standard deduction: `$3,400` Head of Family, `$2,300` Single.
   - Personal exemption: `$8,000` Head of Family, `$6,000` Single; `$1,500` per IRC § 152 dependent.
   - 2026 income tax rate: `0%` on the first `$10,000` of taxable income, `4%` on the excess over `$10,000`,
     rounded to the nearest whole dollar (Form 80-100, p. 22).

## Ruling

Beyond federal Head of Household (`26 U.S.C. § 2(b)` and `§ 7703(b)`), Mississippi requires:

1. **A full-year resident IRC § 152(a) dependent (`monthsInHome === 12`)** living in the taxpayer's home. This
   rule remains enforced by `residentDependent` in `src/us/engine/state/base/regions/sc/other-bases.ts`. A
   federal Head of Household without a full-year resident dependent falls back to Mississippi **Single**
   (`$2,300` standard deduction, `$6,000` personal exemption).
2. **Marital status:** For an unmarried (single, divorced, legally separated, or widowed) federal Head of
   Household — and for a married taxpayer living apart from their spouse for the entire year with a full-year
   dependent — Mississippi adds no marital requirement beyond federal Head of Household. The only marital
   divergence is a married taxpayer qualifying federally as "considered unmarried" under `26 U.S.C. § 7703(b)`
   who shared a home with their spouse during January–June (or lived apart all year without legal separation
   and has no full-year resident dependent); Mississippi disqualifies them from Head of Family and Single and
   requires a **Married** return (combined/joint or married filing separately).

Under the approved ruling (`docs/agents/us-engine.md` and `docs/SCOPE.md`):

- **Assume an ordinary single-adult federal Head of Household is unmarried or legally separated**, matching
  Alabama's existing Head of Family applicant assumption (`src/us/engine/state/base/regions/sc/index.ts`).
  Married-living-apart filers who shared a home with a spouse during part of the year must file a Married
  return in Mississippi, which sits with married filing separately outside US launch scope
  ([docs/SCOPE.md](../../../SCOPE.md#us-launch-scope)). For a married-living-apart filer who lived with a
  spouse during January–June, Mississippi Head of Family vs. Single differs by `$3,100 × 4% = $124/year`
  (and vs. Married Filing Separate with split exemptions by `$3,850 × 4% = $154/year` for one child or
  `$4,600 × 4% = $184/year` for two children); this scope boundary is disclosed in
  `src/us/engine/state/base/regions/sc/index.ts`.
- **Remove** `possibleMarriedHead` and the `filingUnit.mississippiMaritalStatus` gap from
  `src/us/engine/state/base/regions/sc/other-bases.ts`, and remove the dead `issueLinks` entry from
  `data/us/2026/publication/profiles.yaml`.
- **Retain** `residentDependent` (`monthsInHome === 12` and `childTaxCreditQualifyingChild ||
  otherDependentCreditEligible`), the Single fallback when `!residentDependent`, the federal-Single upkeep gap
  (`filingUnit.headOfFamilyMaintenance`), and the separately housed parent + resident dependent upkeep gap
  (`filingUnit.headOfFamilyMaintenance`, [#648][issue648]).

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
- **Full-year child vs. 11-month child boundary (`$50,000`, 1 child):**
  - `monthsInHome: 12`: Head of Family, `$50,000 − $3,400 − $9,500 = $37,100` taxable, state tax
    `($37,100 − $10,000) × 4% =` **`$1,084`**.
  - `monthsInHome: 11` (and `7`, `6`, `0`; also `ms-foster-seven-months-spouse-status-unknown`): Single,
    `$50,000 − $2,300 − ($6,000 + $1,500) = $40,200` taxable, state tax `($40,200 − $10,000) × 4% =`
    **`$1,208`** (`+$124`).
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
    foster child) resolves to `single` (`$2,300` standard, `$7,500` exemptions, `$40,200` taxable).
- `tests/us/p6a-sc/base.test.ts`: updated the zero-month birth/placement test to assert the complete
  `head-of-household` base (`$35,600`) for those three full-year-parent cases.
- `tests/us/p578/mississippi.test.ts`: updated the two released-claim tests (separately housed parent with
  0 months + 7-month EITC-only children) to assert `single` (`$40,200` taxable, `$1,208` state tax).
- `data/us/2026/publication/status.yaml`: regenerated via `npm run verify:publication -- --write`, removing
  only the `US-MS` `filingUnit.mississippiMaritalStatus` blocker for `hoh-one-child` and
  `hoh-eitc-two-children`.

## Mutation sweep

Ten isolated single-rule mutations of `mississippiAmounts` in
`src/us/engine/state/base/regions/sc/other-bases.ts` were executed in scratch space outside the worktree
against `tests/us/p731/mississippi-hoh.test.ts` with passing positive controls before and after and byte-exact
file restoration: **10/10 killed, 0 survived**:

1. `monthsInHome >= 11` instead of `=== 12` in `residentDependent` — killed.
2. `monthsInHome > 6` (federal rule) instead of `=== 12` — killed.
3. Dropping `otherDependentCreditEligible` from `residentDependent` — killed.
4. Dropping `childTaxCreditQualifyingChild` from `residentDependent` — killed.
5. Accepting `eitcQualifyingChild` in `residentDependent` — killed.
6. Dropping the `!residentDependent` fallback to `"single"` — killed.
7. Mapping every federal `head-of-household` unconditionally to `"single"` — killed.
8. Dropping the federal-`single` `filingUnit.headOfFamilyMaintenance` guard — killed.
9. Dropping the separately housed parent `filingUnit.headOfFamilyMaintenance` guard — killed.
10. Changing `d.monthsInHome < 12` to `<= 12` in the separately housed parent guard — killed.

[issue648]: https://github.com/yuorme/tax-visualizer/issues/648
[issue731]: https://github.com/yuorme/tax-visualizer/issues/731
[tests]: ../../../../tests/us/p731/mississippi-hoh.test.ts
[golden]: ../../../../tests/us/p731/golden.json
