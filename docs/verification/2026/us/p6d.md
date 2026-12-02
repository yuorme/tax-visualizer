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
  pages 7–8, lines 9–13; page 4 whole-dollar rounding.
  [RSMo 143.171](https://revisor.mo.gov/main/OneSection.aspx?section=143.171), subsection 2, retains the bands/caps.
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

**Missouri.** Use combined Missouri AGI before deductions, including for two earners. Supported wage AGI equals
P5 federal AGI. Round AGI to whole dollars, then select 35% through $25,000; 25% through $50,000; 15% through
$100,000; 5% through $125,000; otherwise zero. Multiply the rounded eligible federal-tax line by the percentage,
round the result and cap at $5,000, or $10,000 combined. $10,000 eligible liability yields $3,500/$2,500/$1,500/$500
at the four inclusive upper edges, then $0 above the last. The published AGI examples $22,450/$58,750 select
35%/15%; hand-selected federal liabilities $2,000/$8,000 therefore deduct $700/$1,200.

Cap order matters: $20,000 × 35% caps at $5,000, whereas capping federal liability first would incorrectly give
$1,750. $28,568 × 35% rounds $9,999; $28,570 × 35% rounds $10,000 on a combined return. A combined $100,002 AGI
selects 5%, rather than selecting separate 15% bands for two $50,001 spouses. Federal line $15.50 rounds $16
before multiplication: $16 × 35% rounds $6, rather than $5 from multiplying unrounded input.

**Oregon.** Deduct the lesser of L22 and the applicable cap; preserve EITC. The carried annual worksheet's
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
| Missing/unknown/duplicate/partial programs, unsupported credit aggregates, bad parameters | Targeted coverage tests |

The new golden contains 84 isolated return-line cases and four P5 integration inputs, supplying **96 subtraction
expectations** for 2026: AL 14, MO 35, OR 47. Existing golden case/cell changes: zero. Isolated cases intentionally
hold federal lines fixed to distinguish formulas; they are not assertions that every combination is a full return.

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
- `otherRefundableCredits` cannot distinguish the state worksheets' different credit categories. P5 currently
  returns zero. A nonzero aggregate returns incomplete coverage rather than silently claiming a full calculation.
- State amounts round to whole dollars; Missouri also rounds its federal-tax line before the percentage.
  OR/MO AGI is rounded before consulting whole-dollar annual tables. Inputs remain immutable.

`federalSubtractionCoverage` exports scope/assumptions/provisional status for P8b. The scalar `Covered<number>`
contract carries no evidence list; integration must retain the state program/parameter evidence to label estimates.
Unsupported/missing inventories or parameters remain incomplete; an explicitly inapplicable set returns zero.
No older US year, UI integration, special-population rule or full state return is implied.

## Validation

- `fnm exec --using=26 npm ci` installed exact pins successfully.
- Targeted P6d tests: **113 passed**, covering fixture hashes, 96 subtraction expectations, applicability,
  missing parameters, partial-year rules and unsupported refundable-credit aggregates.
- `fnm exec --using=26 npm run check` passed: lint, typecheck, **13,297 tests**, build, browser inventory
  and full smoke. Smoke passed in 384.2 seconds: **40 pages, 323 states, 28 contrast scans and four full axe scans**,
  including 375/430 px and light/dark. Browser execution used approved access to macOS IPC.
- The first check caught a formatter rewrite of the immutable federal fixture. The original bytes were restored
  and input formatting disabled; hash assertions and the full rerun passed without changing expectations.
- After recording these results, final lint/Markdown validation and staged whitespace checks passed.
