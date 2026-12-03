# Exact payroll arithmetic for 2026 US returns

Issue #501 follows the wage-to-credit handoff in [PR #486][ne-review] and the filing ties in [PR #493][filing-review].
The cases below start with gross wages and accepted employee deductions. Both the federal return and state credits
use the sum of the workers' federal income wages. States starting from gross wages apply their own exclusions before
rounding the state income line. The arithmetic aligns the signed decimal amounts at a common integer scale.

## Federal wages and accepted contributions

A qualifying Section 125 health premium reduces income, Social Security and Medicare wages. A traditional 401(k)
deferral reduces income wages only. A designated Roth contribution remains in all three wage bases. Form 1040
line 1a totals the W-2 box 1 amounts. For these wage-only households the same total flows to AGI and earned income.
[Publication 15-B, Table 2-1][benefits] · [W-2 instructions, boxes 1, 3 and 5][w2] · [Form 1040 instructions][irs].

- A 40-year-old earns $16,384.01 and requests $6,383.51 traditional and $20,000 Roth. The model accepts the
  traditional request first. The compensation limit leaves $10,000.50 for Roth. Federal income wages are
  $10,000.50 and both FICA wage bases are $16,384.01. [IRS contribution limits][limits].
- A 55-year-old earns $160,000 and requests $24,500.01 traditional and $0.02 Roth. Under the model's existing
  current-employer wage proxy, catch-up must be Roth. The $24,500 ordinary deferral leaves $135,500 in income
  wages and $160,000 in both FICA bases. The $0.01 catch-up plus $0.02 elected Roth totals $0.03.
  [IRS Notice 2025-67, §§402(g) and 414(v)][notice].
- At age 55, the $24,500 elective deferral limit plus the $8,000 catch-up allows $32,500 in 2026.
  Catch-up must be Roth when 2025 FICA wages from the plan sponsor exceeded $150,000. The model uses this
  worker's $160,000 in current FICA wages as its proxy. It applies the $32,500 traditional request first:
  $24,500 stays traditional and $8,000 goes to Roth. That uses the full $32,500, leaving $0 for the separate
  $1,000 Roth request. Income wages are $160,000 − $24,500 = $135,500 and both FICA bases are $160,000.
  [IRS Notice 2025-67][notice] · [IRS catch-up contribution rules][catch-up].
- The household contract also accepts fractional cents. As an arithmetic control, $100.0000003 of pay less
  a $0.0000001 premium gives $100.0000002 in both FICA bases. Subtracting a $0.0000002 traditional deferral gives
  exactly $100 of income wages. The Roth request and payment are zero. This checks mixed decimal scales and
  scientific notation for the two small inputs.

## Maine and New Jersey earned income credits

Each adult is 18, has an eligible SSN and has no qualifying children. Federal EITC is zero at that age.
The 2026 single and joint childless income limits are exclusive. The draft IRS table's last eligible single row
pays $2 and the last joint row pays $1. Maine extends eligibility to ages 18–24 and gives 50% with no qualifying
children, rounding the return line to a dollar. New Jersey's age-only exception uses 40% of the $664 federal
childless maximum, or $265.60 rounded to $266. [2026 limits][inflation] · [IRS single and joint rows][last-rows] ·
[Maine §5219-S(1-A), (6)][maine] · [NJ age exception][nj-age] · [NJ-1040 line 58][nj-form].

- Single gross pay of $32,768.02 less a $13,228.02 premium gives exactly $19,540. Both credits are zero.
  One cent less gross gives $19,539.99 and credits of $1 in ME and $266 in NJ. One cent more gives $19,540.01
  and zero in both. Binary subtraction on the original head paid $1 and $266 at the cutoff.
- Joint W-2 wages of $10,000.01 and $16,819.98 total $26,819.99. Maine rounds 50% of $1 up to $1, and NJ
  pays $266. Increasing the second W-2 by one cent reaches $26,820 and eliminates both credits. The test checks
  the federal AGI and earned-income lines and the state's worker sum separately. Its isolated state schedule
  supplies $0 tax, so the net is the negative of the refundable credit.

## New Jersey and Virginia filing thresholds

Both return passes run the wage, federal, state base and schedule stages. Each single filer earns $16,384.01.

- **New Jersey.** The wage line excludes the accepted traditional 401(k) deferral. Subtracting $6,383.51 gives
  $10,000.50, rounded to $10,001. This exceeds the inclusive $10,000 single exemption. The $1,000 personal
  exemption leaves $9,001 taxable. The engine's existing estimated-payment schedule applies 1.4%, giving $126.014.
  Increasing the deferral by one cent gives $10,000.49, $10,000 on the return, $9,000 taxable and zero tax.
  Decreasing it by one cent gives $10,000.51 and the same liability as the tie. The final resident tax table
  remains a separate data limitation. [NJ-1040, rounding, wages and filing thresholds][nj-form] ·
  [2026 NJ-1040-ES, Tables A and B][nj-es].
- **New Jersey joint.** The two workers earn $26,819.99 combined and contribute $1,000.10 and $5,819.39
  traditional, a total of $6,819.49. State wages are $20,000.50. The $20,001 return line exceeds the $20,000
  joint threshold. Two $1,000 personal exemptions leave $18,001 taxable and $252.014 under the same schedule.
  This checks the gross wage sum and the accepted deferral sum before the filing comparison.
- **Virginia.** The Section 125 premium of $4,434.51 gives $11,949.50 federal wages. VAGI rounds to $11,950,
  exactly the filing threshold. The $8,750 standard deduction and $930 exemption leave $2,270 taxable.
  The first bracket gives $45.40, rounded to $45. Increasing the premium by one cent gives $11,949.49,
  $11,949 on the return, $2,269 taxable and zero tax. Decreasing it by one cent gives $11,949.51 and the same
  $45 liability as the tie. Virginia has no further state subtraction for the premium.
  [2026 draft Form 760 instructions, rounding, lines 9–16 and rate schedule][va-form].

## Golden coverage

Three new fixtures cover 21 jurisdiction-specific cases in 2026. The payroll fixture adds four federal cases.
The EITC fixture adds five cases each for ME and NJ. The filing fixture adds four NJ and three VA cases and
checks each in both passes. Together they run 28 tests. Wage totals, credits, filing flags and rounded income
lines use strict equality. The NJ estimated schedule retains its existing percentage multiplication, so the tax
comparison allows a representation difference of $0.000000000001.

## State impact and regression checks

Against `721a1248`, a separate comparison replayed 2,332 existing state base, schedule and credit fixture results
across all 50 states and DC. All 258 schedule results and all 1,084 credit results matched in full. In 15 of the
990 base results, the copied federal AGI and alternative minimum taxable income differed by less than
$0.000000000015. Those cases were in AR, DC, DE, KY, MO and PA. Every state income line, liability and credit
in that comparison retained its value. The existing goldens therefore need zero edits.

To measure the effect beyond the named returns, a second comparison ran the $19,540 EITC cutoff and the
$10,000.50 and $11,949.50 filing ties in all 51 jurisdictions. It used the final pass and an ordinary wage-only owner
with zero property tax, an eligible SSN and the ordinary state deduction election. The EITC filer was 18 and the
filing-threshold filers were 40. The following groups give the furthest downstream change on any of the three
inputs. The state income amounts can rise by a dollar when a wage line reaches an exact half. Whether tax changes
depends on the jurisdiction's exemptions, brackets, rounding and credits.

| Changed output | Jurisdictions |
| --- | --- |
| Net state income tax after credits | IL, IN, MA, MD, ME, MI, NJ, OK, OR, PA, VA |
| Tax before credits, with the difference offset downstream | DE, NE, UT, WV |
| State taxable income | AL, AR, CA, HI, KY, MS, NY, OH |
| State AGI | AZ, CO, CT, DC, GA, IA, ID, KS, LA, MN, MO, MT, NC, ND, NM, RI, SC, VT, WI |

These are comparisons on the three stated inputs. The state amounts include existing estimated schedules and
credits. VT and WI have coverage through the schedule stage. The official calculations above supply the new
golden expectations independently of the sweep.

## Mutations

Twenty of the original 27 tests failed on the merge base. Each of the nine original mutations failed at least
one new assertion. The fourth payroll case catches a tenth mutation: using only the $24,500 traditional
reduction to compute remaining room accepts the extra $1,000 Roth request and pays $9,000 instead of $8,000.

| Deliberate change | Failing tests |
| --- | ---: |
| Binary Section 125 subtraction | 8 |
| Binary traditional deferral subtraction | 7 |
| Binary remaining compensation for Roth | 1 |
| Binary sum of required and elected Roth | 1 |
| Binary worker sum for federal AGI | 2 |
| Binary worker sum for state earned income | 2 |
| Binary state wage adjustments before whole-dollar rounding | 2 |
| Binary sum of the two state deferrals | 2 |
| Round every decimal payroll input to cents first | 1 |

[ne-review]: https://github.com/yuorme/tax-visualizer/pull/486#issuecomment-7370548543
[filing-review]: https://github.com/yuorme/tax-visualizer/pull/493#issuecomment-7369935354
[benefits]: https://www.irs.gov/publications/p15b
[w2]: https://www.irs.gov/instructions/iw2w3
[irs]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf
[limits]: https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits
[notice]: https://www.irs.gov/pub/irs-drop/n-25-67.pdf
[catch-up]: https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-catch-up-contributions
[inflation]: https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
[last-rows]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=57
[maine]: https://legislature.maine.gov/statutes/36/title36sec5219-S.html
[nj-age]: https://pub.njleg.state.nj.us/Bills/2020/PL21/130_.PDF#page=2
[nj-form]: https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf
[nj-es]: https://www.nj.gov/treasury/taxation/pdf/current/1040esi.pdf#page=3
[va-form]: https://www.tax.virginia.gov/sites/default/files/taxforms/early-release/2026-individual/instructions/draft-2026-760-instructions-early-release.pdf
