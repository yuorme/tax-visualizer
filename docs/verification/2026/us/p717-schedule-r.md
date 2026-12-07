# Federal Schedule R nontaxable Social Security and railroad benefits, 2026

This note verifies the 2026 federal Schedule R (Form 1040) line 13a and lines 18–20 rules for nontaxable Social
Security and Tier 1 railroad retirement benefits treated as social security. Coverage is 2026 only; older years
remain archived. [Schedule R](../sources/p672-schedule-r.txt) ·
[Schedule R instructions](../sources/p672-schedule-r-instructions.txt)

## Household facts and coverage

Each adult in `src/us/contracts/household.ts` accepts two optional additive benefit statement objects:

- `socialSecurityBenefits`: Form SSA-1099 benefits before Medicare premiums, excluding lump-sum death benefits and
  guardian child benefits.
- `railroadRetirementBenefits`: Form RRB-1099 Tier 1 social security equivalent benefits treated as social security.

Each statement accepts optional nonnegative `gross`, `taxable`, and `nontaxable` amounts. When `gross` is present,
`taxable` and `nontaxable` cannot exceed `gross`, and when all three are present they must sum to `gross`.

For Schedule R line 13a:

- Omitting both fields preserves the existing wage-return assumption of zero Social Security and railroad benefits,
  leaving every existing golden unchanged.
- When a statement is entered, `nontaxable` is used directly when supplied, derived as `gross - taxable` when both
  are supplied (per Schedule R line 13a instructions for Form 1040 lines 6a minus 6b), or resolved as `$0` when
  `gross` is `$0`.
- When a statement leaves `nontaxable` unknown, the engine bounds the unknown portion by `[0, gross]` (or `[0, ∞)`
  if `gross` is also omitted) and evaluates Schedule R line 22 (`min(line 20, line 21)`) at both bounds. It raises
  a linked coverage gap (`#717`) only when the two bounds produce different applied credits; when tax liability
  (`afterCare`), AGI phaseout, or other known nontaxable benefits fix the applied credit across all possible values,
  it computes that invariant credit without gapping.
- Positive `taxable` benefits (direct or implied by `gross - nontaxable > 0`) raise a linked coverage gap (`#703`)
  because Form 1040 line 6b is not yet added to federal AGI. Note that for any household eligible for a positive
  Schedule R credit (AGI below `$17,500` single / `$25,000` joint and nontaxable benefits below `$5,000` / `$7,500`),
  provisional income is below the IRC §86 thresholds (`$25,000` / `$32,000`), so taxable benefits are `$0`.

## Worked calculations (2026 Schedule R)

All examples use `itemized-sales-tax` with `$0` itemized deductions and `$0` health premiums so federal tax before
credits is positive and Schedule R is exercised. The federal engine retains cents through intermediate lines.

- **Single senior with nontaxable Social Security benefits.** Age 65, `$15,000` wages, `$500` nontaxable Social
  Security (`{ gross: 500, taxable: 0, nontaxable: 500 }` or `{ gross: 500, taxable: 0 }`).
  - Form 1040 AGI (line 11b) = `$15,000`; Schedule 1-A Part V = `$6,000`; taxable income = `$9,000`; 2026 single
    tax table (`$9,000`–`$9,049` row) gives `$903` regular tax (Schedule R line 21 = `$903`).
  - Schedule R: line 10 (Box 1) = `$5,000`; line 12 = `$5,000`; line 13a/13c = `$500`; line 14 = `$15,000`;
    line 15 = `$7,500`; line 16 = `$7,500`; line 17 = `0.5 × $7,500 = $3,750`; line 18 = `$500 + $3,750 = $4,250`;
    line 19 = `$5,000 - $4,250 = $750`; line 20 = `0.15 × $750 = $112.50`; line 22 = `min($112.50, $903)` =
    **`$112.50`**. Net federal income tax = `$903 - $112.50` = **`$790.50`**.
- **Joint couple (two seniors) with Social Security and Tier 1 railroad benefits.** Married filing jointly, spouse 1
  age 65 (`eligibleSsn: false`) with `$10,000` wages and `$1,000` nontaxable Social Security, spouse 2 age 64 with a
  January 1 birthday (`eligibleSsn: true`) with `$5,500` wages and Tier 1 railroad benefits `{ gross: 1500, taxable: 0 }`.
  - Form 1040 AGI = `$15,500`; Schedule 1-A Part V = `$6,000` (one eligible SSN); taxable income = `$9,500`; 2026
    joint tax table (`$9,500`–`$9,549` row) gives `$953` regular tax (line 21 = `$953`).
  - Schedule R: line 10 (Box 3, both attained age 65) = `$7,500`; line 12 = `$7,500`; line 13a/13c =
    `$1,000 + $1,500 = $2,500`; line 14 = `$15,500`; line 15 = `$10,000`; line 16 = `$5,500`; line 17 =
    `0.5 × $5,500 = $2,750`; line 18 = `$2,500 + $2,750 = $5,250`; line 19 = `$7,500 - $5,250 = $2,250`; line 20 =
    `0.15 × $2,250 = $337.50`; line 22 = `min($337.50, $953)` = **`$337.50`**. Net federal income tax =
    `$953 - $337.50` = **`$615.50`**.
  - Removing spouse 2's January 1 birthday switches to Box 7 (`$5,000` on line 10); line 18 (`$5,250`) exceeds
    line 12 (`$5,000`), giving **`$0`** credit.
- **Households where nontaxable benefits eliminate the credit.**
  - Single senior at `$15,000` wages with `$1,250` nontaxable Social Security: line 18 = `$1,250 + $3,750 = $5,000`;
    line 19 = `$0`; line 20 = **`$0`**; net federal tax = **`$903`**. At `$1,249` nontaxable benefits, line 19 =
    `$1` and line 20 = **`$0.15`**. At `$2,500` nontaxable benefits, line 18 = `$6,250 > $5,000` and line 19 floors
    at `$0` (credit = **`$0`**).
  - Joint couple, both age 65 (`eligibleSsn: true`), `$10,000` and `$5,500` wages, `$3,000` nontaxable Social
    Security and `$2,000` nontaxable Tier 1 railroad benefits: Part V = `$12,000`, taxable = `$3,500`, regular tax =
    `$353`; line 12 = `$7,500`, line 13c = `$5,000`, line 17 = `$2,750`, line 18 = `$7,750 > $7,500`, line 19 =
    `$0`, credit = **`$0`**, net federal tax = **`$353`**.
- **Fractional-cent exactness.** Single senior at `$15,000` wages with `$499.50` nontaxable Social Security:
  line 18 = `$4,249.50`, line 19 = `$750.50`, line 20 = `0.15 × $750.50` = **`$112.575`**.

## Mutation sweep

Each rule in `src/us/engine/federal/seniors.ts` and `src/us/contracts/household.ts` was individually removed or
mutated against `tests/us/p717/schedule-r.test.ts` (restoring the code afterward):

| Mutation | Test that failed |
| --- | --- |
| Omit line 13a subtraction (`totalReduction = agiReduction`) | Single senior and joint couple goldens |
| Drop `gross - taxable` derivation for line 13a | Single senior gross-minus-taxable golden and joint couple golden |
| Drop `railroadRetirementBenefits` from line 13a | Joint couple goldens and spouse-order test |
| Remove `Math.max(0, ...)` floor on line 19 | Single senior over-elimination golden (`$2,500` nontaxable) |
| Multiply line 13a by `0.5` (income-reduction rate) instead of `1.0` | Single senior `$500` golden and exact elimination boundary |
| Omit `#717` coverage gap when `minApplied !== maxApplied` | Unknown nontaxable benefits coverage gap test |
| Ignore `taxLimit` bound check (gap unconditionally on unknown statement) | Standard deduction and `$51` tax-liability cap tests |
| Drop `gross === 0` resolution to `$0` nontaxable | Explicit zero gross test |
| Drop `#703` coverage gap for positive `taxable` benefits | Positive taxable benefits coverage gap test |
| Drop archived-data `#717` guard for benefit statements | Archived federal data test |
| Drop `taxable + nontaxable === gross` schema refinement | Contract consistency validation test |
