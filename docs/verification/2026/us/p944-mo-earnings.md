# Missouri city wages and earnings tax payments

[Issue #944](https://github.com/yuorme/tax-visualizer/issues/944) corrects the 2026 statewide
estimate, the only US year in the repository. [RSMo §92.113](https://revisor.mo.gov/main/OneSection.aspx?section=92.113)
excludes plan contributions exempt from Missouri income tax when made.
[Kansas City’s employer FAQ](../sources/p736-kc-tax-faq.txt) uses the equivalent of W-2 box 1 for
these employees. The [St. Louis Collector](https://www.stlouis-mo.gov/government/departments/collector/earnings-tax/taxable-items.cfm)
lists both exclusions under **Income reported on W-2 for E-1 and W-10**. The employer payroll expense
tax has a different list. Use each worker’s accepted §125 and traditional 401(k) reductions. Leave
Roth contributions and after-tax insurance in earnings. A user-entered effective percentage already
incorporates local adjustments and still multiplies gross wages.

The [benchmark and population weights](../../../../data/us/2026/midwest/MO.yaml) are unchanged.
The benchmark has no contributions. For covered earnings W, the statewide city estimate is
W × 1% × (521,220 + 278,144) / 6,270,541, using the [Kansas City](../sources/p4-mw-mo-kc.txt)
and [St. Louis](../sources/p4-mw-mo-stl.txt) rates. Both cities use the same base. Carry full
precision through the remittance and Schedule A. [MO-A Part 2, lines 9–11](https://dor.mo.gov/forms/MO-1040%20Instructions_2025.pdf#page=16)
retains the whole-dollar city withholding when removing state income tax.

## Independent checks

- The [#895](https://github.com/yuorme/tax-visualizer/issues/895) two-child couple earns
  $60,000 + $40,000. No reductions gives $127.48 statewide. The $7,471 family premium alone gives
  $92,529 × the weighted rate = $117.955295. After the offered $10,000 per spouse, each city
  charges $725.29 on $72,529, or $92.459441 statewide. Both tenures use standard deductions.
  Sum −$457 federal after the $400 [saver’s credit](https://www.irs.gov/pub/irs-prior/f8880--2026.pdf),
  $1,535 Missouri, $92,529 × 7.65% payroll, $1,502.439716 sales, $594.908290 fuel and city tax.
  This gives **$10,346.28** renting. Add $2,234.935097 before rounding for **$12,581.21** owning.
  The gross calculation overstated each by $35.02.
- At age 40 with $100,000 gross, a $30,000 traditional request reduces pay by the
  [2026 limit of $24,500](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits).
  At $12,000 gross the same request exhausts earnings. Neither case permits a negative base.
- For the single owner with a $20,000 traditional contribution, $25,000 interest and $5,000 property
  tax, preliminary MO-A adds $7,650 FICA. The [2026 chart](../sources/p4-mw-mo-estimated.txt)
  gives round($263 + 4.7% × ($42,350 − $9,436)) = $1,810. The two cities imply $101.983417
  statewide on $80,000. Payment is $1,911.983417, Schedule A is $31,911.983417 and MO-A is
  $31,912 + $7,650 − ($1,912 − $102) = **$37,752**. A 1% gross override retains $1,000 instead,
  and explicit zero retains nothing. The separate
  [state worksheet](../../../../src/us/engine/state/base/regions/mw/missouri.ts)
  still calculates $37,777 on this example. Keep [#944](https://github.com/yuorme/tax-visualizer/issues/944)
  open until it uses the same covered earnings and the itemized checks pass.

## Existing Midwest goldens

These two 2026 Missouri calculations supersede the gross city amounts in the
[batch 3 worksheets](p414-midwest.md). The [saved households](../../../../tests/us/p8b/households.json)
and all other jurisdictions are unchanged. The new regressions isolate each exclusion and exercise
the two deduction elections separately.

- **Owner.** $101,000 less $1,000 of §125 premiums gives $100,000. City tax falls from $128.754064
  to $127.479272. Add the unchanged $3,159 preliminary state payment. Federal taxable income becomes
  $100,000 − $18,000 − $3,293.935294 − $3,286.479272 = $75,419.585435, in the same $75,425
  midpoint row ($11,306 tax). MO-A gives $24,580 + $7,650 − ($3,286 − $127) = $29,071.
  Subtract that and $1,696 federal tax relief to get $69,233. Chart tax rounds to $3,073.
  The income tax sum is $14,506.479272. Add $7,650 FICA, $164.581632 fuel, $1,688 sales and
  $3,293.935294 property to get **$27,303.00**.
- **Renting family.** $64,000 − $4,000 premium − $5,000 traditional + $40,000 = $95,000.
  City tax falls from $132.578443 to $121.105308. Add $1,531 + $1,059 preliminary state tax
  for a payment of $2,711.105308. Both standard deductions stand. $4,843 federal + $2,557
  state + city = $7,521.105308. Add $7,650 FICA and $1,012.80 sales for **$16,183.91**.

## Acceptance comparison

The [#736](https://github.com/yuorme/tax-visualizer/issues/736) worksheet already uses the two correct
city amounts. Its comparison takes the larger absolute signed difference of the aligned and statewide
returns, retaining the sign. The Kansas City comparison enters its effective percentage of gross, so
it does not change. For a single worker the statewide premium correction removes
$1,672 × 799,364 / 627,054,100 = $2.131453 before rounding. For a family it removes $9.523976.
For example, the single owner’s saved +$1.66 difference becomes −$0.47. Reprice itemizers using
the corrected remittance before taking the larger absolute difference. Keep the original hand and
PolicyEngine captures and the combined-error test’s $15 rejection threshold.

## Other nonzero local defaults

The following 2026 components also reach the generic percentage calculation. Applying Missouri’s
base to an entire mixed component would change unrelated taxes. Follow-ups remain with the state
comparisons under [#736](https://github.com/yuorme/tax-visualizer/issues/736).

| Local tax | Traditional 401(k) and qualified §125 health premiums |
| --- | --- |
| Kentucky occupational taxes | Both included under [KRS 67.750](https://apps.legislature.ky.gov/LAW/STATUTES/statute.aspx?id=48677). Keep gross wages. |
| Wilmington, DE | Deferrals taxable when made, §125 excluded under [earned income regulations, pp. 10 and 15](https://www.wilmingtonde.gov/home/showpublisheddocument/462/638206223264700000). Check premium-only adjustment in [#904](https://github.com/yuorme/tax-visualizer/issues/904). |
| Pennsylvania municipal and school EIT | [Act 32](../sources/p4-pa-act32-faq.txt) follows [PA compensation](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation). Traditional contributions taxable, qualifying health premiums excluded. [Philadelphia Revenue](https://www.phila.gov/2020-06-15-what-types-of-income-are-not-subject-to-the-wage-tax/) taxes both employee contributions. Separate those bases and worker fees in [#909](https://github.com/yuorme/tax-visualizer/issues/909). |
| Alabama city fees and Macon County | Neither exclusion established across the [municipal survey](../sources/p4-sc-al-local-league.txt), [supplemental rates](../sources/p4-sc-al-town-rates.txt) and [county act](../sources/p4-sc-al-macon.txt). [Alabama DOR, p. 3](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/whbooklet_0126.pdf#page=3) directs questions to each locality. Verify separately in [#902](https://github.com/yuorme/tax-visualizer/issues/902). |
| Oregon | [Eugene](../sources/p4-w-or-eugene-guide.txt) excludes both. [Metro and Multnomah](https://www.portland.gov/revenue/personal-tax) use Oregon taxable income with thresholds. [Portland Arts](../sources/p4-w-or-arts.txt) is a flat charge. Separate these bases in [#906](https://github.com/yuorme/tax-visualizer/issues/906). |
| NYC and Yonkers residents | Ordinary private-sector federal wages exclude both. [IT-201, lines 47 and 55](https://www.tax.ny.gov/forms/current-forms/it/it201i.htm) uses taxable income for NYC and a state tax surcharge for Yonkers. Reprice those returns in [#907](https://github.com/yuorme/tax-visualizer/issues/907). |
| Colorado and West Virginia | Per-worker fees under the [Colorado](../../../../data/us/2026/west/CO.yaml) and [West Virginia](../../../../data/us/2026/south-atlantic/WV.yaml) inventories. Neither contribution is a percentage-base deduction. |

Indiana counties, Michigan cities, Ohio municipalities and school districts, Iowa surtaxes and
Maryland local returns have separate calculations or replace the initial estimate. The Missouri
change leaves these paths and all county overrides alone.
