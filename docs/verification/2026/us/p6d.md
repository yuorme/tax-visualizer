# P6d: state deductions for federal income tax

Issue [#426](https://github.com/yuorme/tax-visualizer/issues/426), **tax year 2026 only**, class Normal.
Coder dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Assigned reviewer: Codex Astra (`gpt-6.2-astra`), `high`.

`calculateFederalSubtraction` implements `FederalSubtractionCalculator`: preliminary returns complete zero
without reading federal lines or state parameters; final returns one annual dollar subtraction for the federal
filing unit. P8b owns the two passes and fixed SALT estimate. P6a owns applying the subtraction and allocating
Missouri combined-return deductions. This module does not compute a state base, schedule, credit or election.

## Inputs and independent publications

Production `loadYear(2026, fixtureRoot)` loads the federal pilot and three federal-subtraction projections.
`tests/us/p6d/inputs/imports.json` records complete commits, original paths, source-index paths and SHA-256 hashes.
Federal YAML is byte-identical; state subtrees are parsed copies with unchanged parameters and evidence.
Unused state sections are explicitly missing scaffolding. The source registry retains only referenced entries.
Input formatting is disabled locally, as in P5, so formatting cannot rewrite the immutable pilot bytes.
No production `data/us/` files, contracts, other P6 paths or existing goldens change.

| Input | Pinned source |
| --- | --- |
| Federal | `us/p4-pilot`, `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`, `data/us/2026/federal.yaml` |
| Alabama | #443, `89bcccffca9837c80d18a55f3b03a8ae8230ddb5`, `data/us/2026/south-central/AL.yaml` |
| Missouri | #452, `7e6fc99f451811a43a971f822c390856815755e0`, `data/us/2026/midwest/MO.yaml` |
| Oregon | #442, `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4`, `data/us/2026/west/OR.yaml` |

Independent expectations were calculated from these official publications, not engine captures:

- [Alabama 2025 Form 40 booklet](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf),
  page 31, federal income tax deduction worksheet.
- [Missouri 2025 MO-1040 instructions](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf),
  pages 7–8, lines 9–13; page 4 whole-dollar rounding; page 42 Form 5695 premium worksheet.
  [Standalone Form 5695](https://dor.mo.gov/forms/5695.pdf), revised December 2025, confirms lines 6Y through 17S.
  [RSMo 143.171](https://revisor.mo.gov/main/OneSection.aspx?section=143.171), subsection 2, retains the bands/caps.
  [RSMo 143.121.7](https://revisor.mo.gov/main/OneSection.aspx?section=143.121) defines the premium AGI subtraction.
  [2026 MO-1040ES](https://dor.mo.gov/forms/MO-1040ES_2026.pdf), page 2, corroborates whole-dollar rounding;
  its simplified estimate worksheet does not state the federal-tax deduction.
- [Oregon 2025 OR-40 instructions](https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf),
  pages 14–15, worksheet and Table 4 annual AGI phaseout.
  [2026 withholding formulas](https://www.oregon.gov/dor/forms/FormsPubs/withholding-tax-formulas_206-436_2026.pdf)
  publish the updated $8,750 maximum and $7,000/$5,250/$3,500/$1,750 tiers.
- [IRS Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf), section 4,
  supplies 2026 federal schedules, deductions, CTC and AMT parameters. The
  [2026 draft 1040 instructions](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf) supply the lookup layout.

Checked December 2, 2026. The candidate final 2026 AL/MO/OR resident-booklet URLs could not be retrieved.
The collectors explicitly mark annual procedures carried from 2025 as estimated; Oregon combines the published
2026 cap with carried annual AGI bands. This implementation preserves that status and does not replace annual
AGI thresholds with withholding wage proxies. Final resident-form confirmation remains a publication prerequisite.

## Rules, calculations and golden coverage

Write L22 = max(0, P5 taxBeforeCredits − nonrefundableCredits). This includes AMT exactly once, with CTC/ODC
and saver credit already deducted. FICA, Additional Medicare, withholding and estimated payments are excluded.
The signed `netIncomeTax` is not used as L22, because it already reconciles refundable credits.

**Alabama.** Deduction = max(0, L22 − EITC − ACTC), rounded to the return's whole-dollar line.
The worksheet additionally allows NIIT and subtracts specified other refundable credits; those facts are zero
under the ordinary-wage assumptions below. $10,000 tax less $2,200 nonrefundable credit gives $7,800, without a
second CTC subtraction. $1,500 less $800 EITC gives $700. $800 less $801 EITC floors at zero. A $150,000 federal
liability stays $150,000: there is no cap or high-income phaseout. Synthetic AMT witnesses test inclusion once.

**Missouri.** Use combined Missouri AGI after MO-A's qualified-premium adjustment, before state deductions,
including for two earners. Start from P5 federal AGI, subtract the sum of Form 5695's separately rounded
line 17Y/17S premium entries,
and round AGI to whole dollars. Select 35% through $25,000; 25% through $50,000; 15% through
$100,000; 5% through $125,000; otherwise zero. Multiply the rounded eligible federal-tax line by the percentage,
round the result and cap at $5,000, or $10,000 combined. $10,000 eligible liability yields $3,500/$2,500/$1,500/$500
at the four inclusive upper edges, then $0 above the last. The published AGI examples $22,450/$58,750 select
35%/15%; hand-selected federal liabilities $2,000/$8,000 therefore deduct $700/$1,200.

Cap order matters: $20,000 × 35% caps at $5,000, whereas capping federal liability first would incorrectly give
$1,750. $28,568 × 35% rounds $9,999; $28,570 × 35% rounds $10,000 on a combined return. A combined $100,002 AGI
selects 5%, rather than selecting separate 15% bands for two $50,001 spouses. Federal line $15.50 rounds $16
before multiplication: $16 × 35% rounds $6, rather than $5 from multiplying unrounded input.
Percentage products use the data's exact decimal ratio and integer half-up arithmetic: $90 × 35% is $31.50,
rounded $32. Binary multiplication instead produces 31.499999999999996 and incorrectly rounds $31.

**Oregon.** Use **federal AGI**, as Table 4 explicitly requires, to select the cap. Deduct the lesser of L22
and that cap; preserve EITC. Oregon AGI modifications are not inputs to this phaseout. The carried worksheet's
refundable rows are AOTC, adoption and PTC, all assumed zero here. ACTC has no separate worksheet row and cannot
coexist with positive L22 in P5's supported returns. Caps are $8,750/$7,000/$5,250/$3,500/$1,750/$0, starting at
single AGI $0/$125,000/$130,000/$135,000/$140,000/$145,000. Joint and HOH starts are
$0/$250,000/$260,000/$270,000/$280,000/$290,000. Golden witnesses test each edge and the dollar before it for all
three statuses. L22 $1,500 with $800 EITC deducts $1,500; tax $5,000 less $2,200 nonrefundable credit deducts $2,800.

| Rule path | New golden families |
| --- | --- |
| AL credit reconciliation, refund floor, no cap, AMT, rounding | `al-*` (10 scalar cases) |
| MO all inclusive AGI edges, combined AGI, credit order, caps, rounding, AMT | `mo-*` (31 scalar cases) |
| OR all status-specific AGI edges, cap binding, EITC exception, AMT, rounding | `or-*` (43 scalar cases) |
| Both passes with actual P5 standard/itemized, joint CTC and HOH AMT lines | Four integration inputs × three states |
| MO Form 5695, decimal ties, federal/state AGI distinction and deferrals | `review-round2.json` |
| MO line 17 spouse entries, positive cap, both payers and line-sequence audit | `review-round3.json` |
| Missing/unknown/duplicate/partial programs, unsupported credit aggregates, bad parameters | Targeted coverage tests |

The original golden's 84 isolated cases and four P5 integration inputs remain unchanged, preserving all 96
subtraction expectations. `review-round2.json` adds five isolated cases and eight P5 inputs, with **15 additional
subtraction expectations** for 2026: MO 13 and OR 2. Round 3 adds two isolated cases and five P5 inputs, with
seven additional MO subtraction expectations. Final totals are **118 subtraction expectations**: AL 14,
MO 55, OR 49. No existing case or expectation changed. Isolated cases intentionally hold federal lines fixed to
distinguish formulas; they are not assertions that every combination is a full return.

The integration calculations independently use the IRS $50 lookup row's midpoint below $100,000 taxable income:

- Single $100,000, $16,100 standard deduction: taxable $83,900; midpoint $83,925 gives
  round($5,800 + ($83,925 − $50,400) × 22%) = $13,176. AL deducts $13,176; MO rounds 15% to $1,976; OR caps $8,750.
- Joint $100,000, $32,200 standard deduction: midpoint $67,825 gives $2,480 + ($67,825 − $24,800) × 12% = $7,643.
  Two children allow $4,400 CTC: L22 $3,243. AL/OR deduct $3,243; MO rounds 15% to $486.
- Single $100,000, itemized $4,000 income tax + $8,000 property tax + $12,000 eligible mortgage interest:
  deduction $24,000; taxable $76,000; midpoint $76,025 gives round($5,800 + $25,625 × 22%) = $11,438.
  AL deducts $11,438; MO rounds 15% to $1,716; OR caps $8,750.
- HOH $240,000 with $50,000 estimated income tax: allowed SALT $40,400; taxable $199,600; regular tax $38,691.
  AMTI $240,000 less $90,100 exemption, times 26%, gives $38,974; AMT is $283. AL deducts $38,974 once,
  MO phases out, and OR caps $8,750. This case detects adding AMT twice or omitting it.

## Review round 2: premium adjustments, rounding and AGI

The [Astra verdict on b29687b](https://github.com/yuorme/tax-visualizer/pull/468#issuecomment-7360678344)
identified the omitted Missouri premium modification and a binary half-dollar rounding error. New regressions
reproduced $670 instead of $2,009 and $31 instead of $32 before the fix; the original expectations stayed intact.

An audit of every AGI read found these worksheet-specific bases:

| Rule | Required base | Regression |
| --- | --- | --- |
| Alabama subtraction | No AGI band or cap; consume federal tax/credit lines | Existing `al-*` |
| Missouri percentage, MO-1040 line 6 | Combined Missouri AGI after MO-A/Form 5695 | After-tax, itemized and joint premium cases |
| Oregon cap, OR-40 Table 4 | Federal AGI after pre-tax premiums/traditional deferrals | Deferral and MO-versus-federal AGI cases |

Form 5695 assumes no Social Security benefits here. Sum qualified after-tax workplace premiums; pre-tax premiums
are already excluded in P5. Federal standard filers use the premium total, limited to federal taxable income.
For federal itemizers, Schedule A line 1 is other eligible medical expenses plus those after-tax premiums;
P5's `additionalLines.medicalDeduction` supplies Schedule A line 4. Form 5695 line 12 rounds their ratio to a
whole percent, then line 13 removes that percentage of premiums. Line 16 caps the remainder at federal taxable
income. Lines 17Y/17S allocate that amount using each spouse's exact line 9 premium share and round each dollar
entry separately; their sum is the Missouri AGI modification. The federal election controls this adjustment
even if the state election differs. Whole-dollar
worksheet lines and percentage products use half-up rounding; the percentage ratio also uses exact arithmetic.

Independent arithmetic for the new P5 cases:

- $101,000 wages, $2,000 after-tax premiums, federal standard: taxable $84,900, midpoint $84,925;
  round($5,800 + $34,525 × 22%) = $13,396. Form 5695 allows $2,000: MO AGI $99,000 selects 15%,
  round($13,396 × 15%) = **$2,009**, versus the old 5% result $670.
- $22,000 wages and $1,006 Roth deferral: taxable $5,900, midpoint $5,925; federal tax $593.
  The 50% saver credit is $503, leaving $90. Exact $90 × 35% = **$31.50 → $32**.
- $125,100 gross less $1,000 traditional deferral gives federal/Missouri AGI $124,100. Federal taxable income
  $108,000 gives $17,966 + $2,300 × 24% = $18,518. Missouri rounds 5% to **$926**; Oregon caps at **$8,750**.
  Using gross would incorrectly give $0/$7,000 respectively.
- Itemized $100,500 wages, $2,000 premiums, $20,000 other medical, $10,000 income tax and $20,000 interest:
  medical deduction = $22,000 − 7.5% × $100,500 = $14,462.50; total deduction $44,462.50;
  taxable $56,037.50. The $56,025 midpoint gives $7,038 tax. Form 5695 uses rounded $14,463 ÷ $22,000,
  or 66%; subtract $1,320 already deducted from $2,000 premiums, leaving $680. MO AGI $99,820 selects 15%,
  giving **$1,056**. Ignoring the remaining premium would incorrectly use 5% and give $352.
- Itemized $101,000 wages with $2,000 premiums below the medical floor, $10,000 property tax and $20,000
  interest: deduction $30,000, taxable $71,000; midpoint $71,025 gives $10,338 tax. No premium was federally
  deductible, so MO AGI $99,000 selects 15%: **$1,551**. This also covers the federal sales-tax election.
- $103,000 wages less $2,000 Section 125 premium gives federal/Missouri AGI $101,000 and federal tax $13,396.
  No second premium adjustment is allowed: MO selects 5% and deducts **$670**.
- Joint wages $50,500 each and $1,000 after-tax premiums each: federal AGI $101,000, taxable $68,800,
  midpoint $68,825 gives $7,763 tax. Combined MO AGI $99,000 selects 15%: **$1,164**.
- $125,100 wages and $2,000 after-tax premiums: federal AGI stays $125,100; taxable $109,000 gives
  $17,966 + $3,300 × 24% = $18,758 tax. MO AGI $123,100 permits **$938**, while OR's federal-AGI cap is **$7,000**.

Isolated Form 5695 cases cover the taxable-income cap, its zero boundary, and medical-percentage rounding.
At $101,000 AGI, $2,000 premiums capped by $500 federal taxable income reduce MO AGI only to $100,500;
the held $10,000 federal tax yields $500 at 5%. A zero cap leaves AGI unchanged. For the percentage tie,
$1,000 Schedule A line 4 divided by $8,000 line 1 is 12.5%, rounded to 13%. On $2,000 premiums, $260 is already
deducted and $1,740 remains; $101,750 − $1,740 = $100,010 selects 5%. Rounding down instead would select 15%.
A separate 100% medical-share witness leaves no eligible premium. These held-line cases do not claim to be
ordinary complete federal returns.

Missing worker/premium facts, other medical expenses or the required P5 medical line return incomplete coverage.
Unused medical facts do not suppress a standard-filer calculation or an itemizer with no after-tax premiums.
All three spending-gap descriptions now identify P6d; rule projections, source hashes and numeric data are intact.

## Review round 3: complete Form 5695 through line 17

The [Astra verdict on d66c541](https://github.com/yuorme/tax-visualizer/pull/468#issuecomment-7361261896)
identified that the implementation stopped at line 16. The new joint-itemizer regression reproduced $325
instead of $974 before the fix. Form 5695 line 17 allocates line 16 to Y and S using their respective line 9
premium shares. Round each entry independently, transfer each to MO-A line 13Y/13S, then sum those adjustments
before selecting the combined Missouri AGI band. Do not reconcile the rounded entries back to line 16:
two half-dollar entries can make the sum one dollar larger. Federal-tax deduction allocation still belongs to P6a;
this internal premium allocation is needed to choose P6d's percentage.

The rest of the wage-only Form 5695 sequence was checked against the standalone form and MO-1040's rounding
instructions. No other separately rounded Form 5695 dollar columns were omitted within the stated scope:

| Lines | Treatment and regression |
| --- | --- |
| 1–5 | Social Security benefits/premiums remain outside scope; skip to line 6 with zero benefits. |
| 6Y/6S, 7Y/7S | Round each payer's accepted after-tax premium separately; with no line 5 amount, line 7 equals line 6. |
| 8 | Add both rounded line 7 entries; the two-payer standard golden distinguishes counting only one. |
| 9Y/9S | Keep exact ratios of each rounded line 7 entry to line 8; the form does not request whole-percent rounding. |
| 10/11 | Round the single Schedule A expense/deduction entries once, as before. |
| 12 | Round to whole percent, as expressly required; prior half-percent coverage is retained. |
| 13/14 | Round the single premium product, then subtract it from line 8; retain decimal-safe arithmetic. |
| 15/16 | Round federal taxable income and take the lesser positive amount; do not discard premiums above the cap. |
| 17Y/17S | Multiply line 16 by each exact line 9 ratio; round each result half up, then sum without another cap. |

New independent calculations in `review-round3.json`:

- **Joint itemizer, $974:** wages $50,376 each give federal AGI $100,752. Premiums $501 each plus $9,073 other
  medical expenses give Schedule A line 1 $10,075. The medical floor is $7,556.40; line 4 is $2,518.60, entered
  as $2,519 on Form 5695 line 11. $40,000 interest gives federal deduction $42,518.60 and taxable $58,233.40;
  the $58,225 tax-table midpoint gives $2,480 + ($58,225 − $24,800) × 12% = **$6,491** federal tax.
  The medical ratio rounds to 25%; line 13 is round($1,002 × 25%) = $251; line 16 is $751.
  Lines 17Y/17S are round($751 ÷ 2) = $376 each, summing to $752. Missouri AGI $100,000 selects 15%:
  round($6,491 × 15%) = **$974**. Stopping at $751 instead selects 5% and gives $325.
- **Positive cap, $348:** single wages $26,000 less the $16,100 standard deduction give $9,900 federal taxable
  income. The $9,925 midpoint gives $993 tax. Paid premiums $10,000 are capped to $9,900 on line 16 and allocated
  entirely to the sole payer on line 17. Missouri AGI $16,100 selects 35%: round($993 × 35%) = **$348**.
  Discarding all premiums because they exceed taxable income would leave the 25% band and incorrectly give $248.
- **Joint standard, $1,173:** wages $50,750 each give AGI $101,500. The $32,200 standard deduction gives
  $69,300 taxable income; the $69,325 midpoint gives $7,823 federal tax. Premiums $1,000 each give line 8/16
  $2,000, line 17Y/17S $1,000 each and Missouri AGI $99,500. Round($7,823 × 15%) = **$1,173**.
  Counting just one payer would leave AGI $100,500 and give $391 at 5%.
- **Exact unequal shares:** replace the first case's premiums with $500/$502, leaving federal results and line 16
  unchanged. Lines 17Y/17S are round($751 × $500/$1,002) = $375 and round($751 × $502/$1,002) = $376.
  Their $751 sum leaves Missouri AGI $100,001 and deducts **$325**. Prematurely rounding both line 9 shares to
  50% would wrongly produce $974. A $1,002/$0 payer split likewise enters $751/$0, giving **$325**;
  it detects dividing by adult count rather than using the actual premium shares.
- **Separate line 6 rounding:** held-line premiums $500.50 each enter as $501/$501, line 8 $1,002.
  With Schedule A lines 1/4 entered as $1,001/$501, line 12 is 50%, line 13 $501 and line 16 $501.
  Line 17 enters $251/$251, summing to $502. At held federal AGI $100,502 and $10,000 tax, the subtraction
  is **$1,500** at 15%; aggregating raw premiums before rounding instead gives $500 at 5%.
- **Exact line 17 half-dollars:** held premiums $42/$78 give line 8 $120. A 25% medical share leaves line 16
  $90. Lines 17Y/17S are exactly $31.50/$58.50, rounded $32/$59, summing to $91. At held AGI $100,091 and
  $10,000 federal tax this selects 15%, giving **$1,500**. Binary division/multiplication can round the first
  entry down, leave AGI $100,001, and incorrectly give $500. These last two cases isolate form arithmetic;
  they do not claim to be complete federal wage returns.

All 111 pre-round-3 subtraction expectations remain unchanged and continue to run. The added cases supply
seven 2026 MO expectations, mapped to line 17 allocation/rounding, cap retention, both payers, exact shares
and the line 6/7 column sequence. No pinned numeric fixture data, source entries, other states or other years change.

## Assumptions and limits

#426 had no comments at dispatch. These common-case assumptions fill individual missing facts as authorized
by the brief; none prevents expressing the supported subtraction rule:

- Full-year ordinary resident wages only. No NIIT, foreign income/tax, education/adoption/PTC credit,
  credit carryovers, prior-year federal adjustments, or federal income-tax recapture. P5 supplies no recapture
  lines. Recapture additions and prior-year recapture boundaries therefore have **no claimed coverage**.
  These subtraction formulas contain no bracket recapture; state schedule recapture remains P6b's responsibility.
- Missouri's carried booklet line 9 cites federal line 29 (AOTC); its regional parameter prose names ACTC.
  P5 models no AOTC and has positive ACTC only after nonrefundable liability reaches zero. Following the data's
  ACTC subtraction therefore gives the same supported results. Schedule 2 Part I is removed on MO line 9 and
  restored on line 10; P5's aggregate includes AMT once. No extra AMT or other-federal-tax estimate is invented.
- The scalar interface returns the household deduction. Missouri allocation remains P6a's job. Alabama assumes
  a joint state return when federal filing is joint; separate-state allocation needs another interface.
- Qualified after-tax workplace health premiums are Missouri's supported AGI modification; no other Missouri
  AGI modifications are assumed. Federal and Missouri AGI coincide only when the eligible premium adjustment
  is zero. The health input represents ordinary qualifying medical insurance, with no long-term-care or
  Social Security premium treatment. Form 5695 details above replace the original broad AGI-equality assumption.
- `otherRefundableCredits` cannot distinguish the state worksheets' different credit categories. P5 currently
  returns zero. A nonzero aggregate returns incomplete coverage rather than silently claiming a full calculation.
- State amounts round to whole dollars; Missouri also rounds its federal-tax line before the percentage.
  OR/MO AGI is rounded before consulting whole-dollar annual tables. Inputs remain immutable.

`federalSubtractionCoverage` exports scope/assumptions/provisional status for P8b. The scalar `Covered<number>`
contract carries no evidence list; integration must retain the state program/parameter evidence to label estimates.
Unsupported/missing inventories or parameters remain incomplete; an explicitly inapplicable set returns zero.
No older US year, UI integration, special-population rule or full state return is implied.

## Review round 4: household cap before spouse allocation

The [round-3 review](https://github.com/yuorme/tax-visualizer/pull/468#issuecomment-7361877977) requested a
joint P5 integration alongside the single-filer cap case in `review-round3.json`. Wages of $20,000 per spouse
give federal AGI $40,000. The $32,200 joint standard deduction leaves $7,800 taxable income; the IRS tax-table
midpoint $7,825 gives round($7,825 × 10%) = **$783** federal tax, with no nonrefundable credits.

Under the [Form 5695](https://dor.mo.gov/forms/5695.pdf) sequence documented above, after-tax premiums of
$7,500 per spouse give line 8 $15,000 and line 9 shares of one-half each. The standard election leaves all
premiums eligible before line 16 caps the household amount at $7,800. Lines 17Y/17S allocate $3,900 each;
the combined Missouri AGI is $40,000 − $7,800 = $32,200. That selects 25%, so the subtraction is
round($783 × 25%) = **$196**. Allocating before capping each spouse at the full $7,800 would instead allow
$7,500 each, leave Missouri AGI $25,000, and incorrectly give round($783 × 35%) = **$274**.

The per-spouse-cap mutation was applied only in a temporary copy, keeping this worktree's `src/` untouched.
The targeted suite failed only the new case with **274 !== 196** (141 passed, one failed). Restoring the
temporary source byte-for-byte made all **142 tests pass**. No existing inputs or expectations changed.

Round 4 `fnm exec --using=26 npm run check` passed lint, typecheck, **13,326 tests**, build and browser
inventory. Its smoke launch was blocked by macOS sandbox IPC; rerunning `npm run e2e` with approved access
passed in **316.2 seconds**: **40 pages, 323 states, 28 contrast scans and four full axe scans**, including
375/430 px and light/dark. Final lint/Markdown validation and whitespace checks passed after recording results.

## Validation

- `fnm exec --using=26 npm ci` installed exact pins successfully.
- Initial targeted P6d tests: **113 passed**, covering fixture hashes, 96 subtraction expectations, applicability,
  missing parameters, partial-year rules and unsupported refundable-credit aggregates.
- Initial `fnm exec --using=26 npm run check` passed: lint, typecheck, **13,297 tests**, build, browser inventory
  and full smoke. Smoke passed in 384.2 seconds: **40 pages, 323 states, 28 contrast scans and four full axe scans**,
  including 375/430 px and light/dark. Browser execution used approved access to macOS IPC.
- The first check caught a formatter rewrite of the immutable federal fixture. The original bytes were restored
  and input formatting disabled; hash assertions and the full rerun passed without changing expectations.
- After recording these results, final lint/Markdown validation and staged whitespace checks passed.

Round 2 targeted verification: **134 tests passed**. Seven deliberate mutations were detected: Missouri gross
instead of AGI, Oregon gross instead of AGI, binary percentage multiplication, Missouri federal instead of state
AGI, omitted itemization adjustment, omitted taxable-income cap and Oregon state instead of federal AGI.
Each failed its named new regression, then the implementation was restored byte-for-byte and the suite rerun.
Round 2 `fnm exec --using=26 npm run check` passed: lint, typecheck, **13,318 tests**, build, browser inventory
and full smoke. Smoke passed in **290.0 seconds** with **40 pages, 323 states, 28 contrast scans and four full
axe scans**, including light/dark and 375/430 px. The 134-test targeted suite was rerun after preserving the
original fixtures' default-versus-entered provenance. Final lint/Markdown validation and whitespace checks passed
after recording these results. All eight modified/added files remain inside the original owned paths.

Round 3 targeted verification: **141 tests passed**. Seven deliberate mutations were detected: stopping at line 16,
discarding above-cap premiums, counting only the first payer, skipping separate line 6 rounding, prematurely rounding
line 9 shares, binary line 17 multiplication and equal allocation regardless of actual payer shares. Each failed its
intended new regression; the implementation was restored byte-for-byte and the targeted suite rerun successfully.
Round 3 `fnm exec --using=26 npm run check` passed: lint, typecheck, **13,325 tests**, build, browser inventory
and full smoke. Smoke passed in **316.4 seconds** with **40 pages, 323 states, 28 contrast scans and four full
axe scans**, including light/dark and 375/430 px. Final lint/Markdown validation and whitespace checks passed after
recording these results. All five modified/added files remain inside the original owned paths.
