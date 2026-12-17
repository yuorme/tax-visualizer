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

- The [#895](https://github.com/yuorme/tax-visualizer/issues/895)
  [two-child couple](../../../../data/us/2026/publication/profiles.yaml#L329-L362) earns
  $60,000 + $40,000. No reductions gives $127.48 statewide. The $7,471 family premium alone gives
  $92,529 × the weighted rate = $117.955295. After the offered $10,000 per spouse, each city
  charges $725.29 on $72,529, or $92.459441 statewide. Both tenures use standard deductions.
  Sum −$457 federal after the $400 [saver’s credit](https://www.irs.gov/pub/irs-prior/f8880--2026.pdf),
  $1,535 Missouri, $92,529 × 7.65% payroll, $1,502.439716 sales, $594.908290 fuel and city tax.
  This changes $10,381.30 to **$10,346.28** renting. Add $2,234.935097 before rounding to change
  $12,616.23 to **$12,581.21** owning. The [edit](../../../../data/us/2026/publication/profiles.yaml#L157-L160)
  leaves the gross calculation $35.02 too high in each tenure.
- At age 40 with $100,000 gross, a $30,000 traditional request reduces pay by the
  [2026 limit of $24,500](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits).
  At $12,000 gross the same request exhausts earnings. Neither case permits a negative base.
- For the single owner with a $20,000 traditional contribution, $25,000 interest and $5,000 property
  tax, preliminary MO-A adds $7,650 FICA. The [2026 chart](../sources/p4-mw-mo-estimated.txt)
  gives round($263 + 4.7% × ($42,350 − $9,436)) = $1,810. The two cities imply $101.983417
  statewide on $80,000. Payment is $1,911.983417, Schedule A is $31,911.983417 and MO-A is
  $31,912 + $7,650 − ($1,912 − $102) = **$37,752**. A 1% gross override retains $1,000 instead,
  and explicit zero retains nothing. Using the old $127 city retention gives $37,777.

## Existing Midwest goldens

The two [batch 3 examples](p414-midwest.md#L512-L527) keep their inputs, elections and chart taxes.
Use the [Kansas City exclusions](../sources/p736-kc-tax-faq.txt#L12-L15) and
[St. Louis exclusions](../sources/p808-mo-stl-wages.txt#L7-L10) above. Let C(W) be
W × 799,364 / 627,054,100 using the [place rows](../sources/p4-mw-place-2025.txt#L59-L60)
and [state row](../sources/p4-mw-county-2025.txt#L285). All working below uses unrounded C.
The arrows give the former and corrected expectations. Decimal tails reflect the fixture precision.

### ny-owner

[Wages and interest](../../../../tests/us/p8b/households.json#L17-L32) and
[original property, FICA and fuel calculations](p414-midwest.md#L512-L519) stay fixed.
[MO-A lines 1–12](../sources/p4-mw-mo-book.txt#L2886-L2896) add employee FICA and remove only net state tax.
The [Missouri chart](../sources/p4-mw-mo-estimated.txt#L154) is T(x) = round(263 + 0.047 × (x − 9,436))
in this band. Preliminary taxable income is 100,000 − round(18,000 + 3,293.9352935331995) − 7,650
= 71,056, giving T = 3,159.

| Expectation | Old → new USD | Independent calculation and reason |
| --- | --- | --- |
| City | 128.7540644419676 → 127.4792717247204 | C(101,000) → C(101,000 − 1,000) after the §125 premium. |
| Payment | 3287.754064441968 → 3286.4792717247205 | Schedule A line 5a adds C to 3,159 once. |
| Federal taxable | 75418.31064202484 → 75419.58543474208 | 100,000 − 18,000 − 3,293.9352935331995 − payment. The smaller deduction leaves both in the 75,425 tax-table row. |
| Missouri taxable | 69,231 → 69,233 | MO-A changes from 24,582 + 7,650 − (3,288 − 129) = 29,073 to 24,580 + 7,650 − (3,286 − 127) = 29,071. Subtract that and round(15% × 11,306) = 1,696 from 100,000. Both chart results round to 3,073. |
| Income score | 14507.754064441968 → 14506.47927172472 | Federal round(5,800 + 22% × (75,425 − 50,400)) + 3,073 + C. Only C changes. |
| Annual tax | 27304.270989995573 → 27302.996197278324 | Add 7,650 payroll, 62.58115373373604 + 102.00047828667086 fuel, 1,688 sales and 3,293.9352935331995 property to the corrected score. |

### tx-renting-family

[Worker entries](../../../../tests/us/p8b/households.json#L128-L144) give $55,000 and $40,000 of covered wages.
The [spouse worksheet](p414-midwest.md#L521-L527) splits $62,800 at 58% and 42%. Preliminary tax is
T(36,424) + T(26,376) = 1,531 + 1,059. The $62,825 federal midpoint gives
2,480 + 12% × (62,825 − 24,800) − 2,200 = 4,843. Subtract round(15% × 4,843) from 62,800,
then split $62,074 to get T(36,003) + T(26,071) = 1,512 + 1,045. Neither standard deduction depends on C.

| Expectation | Old → new USD | Independent calculation and reason |
| --- | --- | --- |
| City | 132.5784425937092 → 121.10530813848439 | C(104,000) → C(104,000 − 4,000 §125 − 5,000 traditional). |
| Payment | 2722.578442593709 → 2711.1053081384844 | Preliminary remittance is 2,590 + C. |
| Income score | 7532.578442593709 → 7521.105308138484 | Both exclusions reduce the city term in 4,843 + 2,557 + C. |
| Annual tax | 16195.378442593708 → 16183.905308138485 | Add unchanged 7,650 FICA and 1,012.80 sales to the score. |

## Acceptance comparisons

Only Missouri’s `worksheetDelta` changes. The [comparison](../../../../scripts/us/acceptance/compare.ts#L394-L447)
takes the [largest absolute difference with its sign](../../../../scripts/us/acceptance/compare.ts#L537-L544)
between the aligned and statewide views. The Kansas City override already expresses covered tax as a
percentage of gross. It stays fixed. For statewide returns the [hand rows](../sources/p736-hand.csv#L722-L743)
already tax covered wages. Each row below identifies the source lines in both that file and
[PolicyEngine’s statewide results](../sources/p736-midwest-policyengine.csv#L32-L53), abbreviated PE.
Use PE income_tax + state_income_tax. Unchanged payroll and costs cancel to within $0.001, including the
four-decimal precision of the [aligned payroll and taxes](../sources/p736-policyengine.csv#L722-L743).
The [KFF premiums](../sources/p4-fed-kff.txt#L195-L196) remove C(1,672) = 2.131453423 for singles or
C(7,471) = 9.523976391 for families. Eight senior rows have zero reductions and remain unchanged.

### Standard deductions

For each owner and renter below the corrected difference D equals federal + Missouri − PE.
The old difference is D + the exempt premium’s city tax. Neither income tax changes. Use the
[profile wages and claims](../../../../data/us/2026/publication/profiles.yaml#L169-L441),
[federal schedules](../sources/p4-fed-irs-inflation.txt#L287-L369),
[credit tables](../sources/p4-fed-irs-draft-tables.txt)
and MO-1040 lines 11–13 and 25–27. Federal tax uses $50 row midpoints and includes credits.
For instance, single uses $42,225, giving 1,240 + 12% × (42,225 − 12,400) = 4,819.
T(58,328 − 16,100 − round(15% × 4,819)) = 1,770. Payroll and general taxes are common to both sides.

| Profile, both tenures | Hand / PE lines | Federal + MO − PE = D | Old → new USD |
| --- | --- | --- | --- |
| single | 722–723 / 32–33 | 4,819 + 1,770 − 6,589.4673 = −0.4673 | 1.66 → −0.47 |
| single-eitc | 724–725 / 34–35 | −475 + 0 − (−475.1980) = 0.1980 | 2.33 → 0.20 |
| hoh-one-child | 728–729 / 38–39 | −399 + 723 − 324.4753 = −0.4753 | 9.05 → −0.48 |
| hoh-eitc-two-children | 730–731 / 40–41 | −8,714.35 + 0 − (−8,715.9502) = 1.6002 | 11.12 → 1.60 |
| hoh-child-care | 732–733 / 42–43 | −4,428 + 0 − (−4,426.8877) = −1.1123 | 8.41 → −1.11 |
| mfj-no-children | 734–735 / 44–45 | 9,143 + 1,922 + 1,471 − 12,536.1924 = −0.1924 | 9.33 → −0.19 |
| mfj-two-children | 736–737 / 46–47 | 2,343 + 1,426 + 1,032 − 4,801.1577 = −0.1577 | 9.37 → −0.16 |
| mfj-child-care | 738–739 / 48–49 | 1,443 + 1,669 + 1,272 − 4,384.2866 = −0.2866 | 9.24 → −0.29 |
| mfj-eitc-two-children | 740–741 / 50–51 | −10,020.35 + 0 − (−10,020.3496) = −0.0004 | 9.52 → −0.00 |

### Itemized deductions

For the [single](../../../../data/us/2026/publication/profiles.yaml#L211-L223) and
[joint](../../../../data/us/2026/publication/profiles.yaml#L443-L480) itemizers, start with covered wages
W = 298,328 or 442,529. Gifts after the 0.5% floor are 18,508.36 or 27,787.355.
Add owner-only interest of 25,000 or 36,000 and the owner's 2,234.935097 property bill to get B.
MO-A employee FICA F = 11,439 + round(4,325.756 + 884.952) = 16,650 single or
21,979 + round(6,416.6705 + 1,732.761) = 30,128 joint. Preliminary state tax P applies T to
W − round(B) − F. Joint filers split that amount 62/38 and apply T separately to each rounded share.

Schedule A deducts B + P + city. The single city amount drops from 382.437815 to 380.306362,
the joint from 573.656723 to 564.132746. Federal taxable X is W less Schedule A.
[Single tax](../sources/p4-fed-irs-inflation.txt#L361-L368) is 41,024 + 32% × (X − 201,775) owning
or 58,448 + 35% × (X − 256,225) renting. [Joint tax](../sources/p4-fed-irs-inflation.txt#L302-L305)
is 35,932 + 24% × (X − 211,400) − 2,250 after the child credit. MO-A now deducts
round(Schedule A) + F − P, retaining the rounded city tax. Apply T as above to W less this deduction.
Old differences include the premium overcharge as well as the former federal and state amounts.

| Profile and tenure | Hand / PE line | P and MO-A old → new | Old federal + MO + overcharge → corrected federal + MO, less PE | Old → new USD |
| --- | --- | --- | --- | --- |
| single-high-itemizing owner | 726 / 36 | P 10,908, 62,776 → 62,774 | (53,670.165468 + 10,890 + 2.131453 → 53,670.847533 + 10,891) − 64,561.2901 | 1.01 → 0.56 |
| single-high-itemizing renter | 727 / 37 | P 12,188, 35,541 → 35,539 | (62,306.470765 + 12,170 + 2.131453 → 62,307.216773 + 12,171) − 74,477.6993 | 0.90 → 0.52 |
| mfj-high-itemizing owner | 742 / 52 | P 15,919, 96,724 → 96,714 | (69,349.372763 + 15,892 + 9.523976 → 69,351.658518 + 15,893) − 85,243.6572 | 7.24 → 1.00 |
| mfj-high-itemizing renter | 743 / 53 | P 17,716, 58,489 → 58,479 | (78,094.477187 + 17,688 + 9.523976 → 78,096.762941 + 17,690) − 95,785.8008 | 6.20 → 0.96 |

The [combined-error regression](../../../../tests/us/p736/midwest.test.ts#L133-L152) keeps the
$564.1327 worksheet and $15 limit. It now explicitly injects the removed $9.523976 overcharge into
the joint owner’s correct result. The +$1.00 baseline stays within tolerance with either that error
or a $10 sales error alone. Adding both produces about +$20.53 and must fail.

### Acceptance evidence

The [manifest](../../../../tests/us/p736/states/MO/evidence.json#L137) now checks covered earnings,
including the edited example above. The verification hash on line 218 changes from
`85a4b5e5e676827492f7edb37eb2d0f1048441c312fd6651be4b23d13ed67af4` to
`3f30113ef60e8c2341ba6cfae554d72d15b085427f28cd0fe2e8d5f7cfe240b0`.
The [hash inputs](../../../../scripts/us/acceptance/compare.ts#L889-L1000) include the revised
explanation, component differences and signed totals. Recompute with
`fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --digest MO` and verify
without `--digest`. The [edited reproducer](p736-mo.md) checks both tenures separately.
The independent capture review and activation remain with [#895](https://github.com/yuorme/tax-visualizer/issues/895).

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
