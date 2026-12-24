# Schedule A payment checks for the 2026 launch households

[Payment rule and individual returns](p1151.md) · [Households](../../../../data/us/2026/publication/profiles.yaml)
· [Acceptance method and replay commands](p736.md)

## Annual results

Arkansas moved to [#1166](https://github.com/yuorme/tax-visualizer/issues/1166). All 30
[Arkansas launch results](p736-al-ar.md) matched main at `d16aa3c3`, including line 5a and the
signed annual total. The Arkansas capture rows, worksheets and publication status are unchanged.

These ten high-itemizing returns are the only launch totals that change. All ten continue to deduct
income tax below the $40,400 cap. The federal change equals the payment difference times the bracket
rate. The pre-existing signed annual totals include unchanged state and payroll liabilities, property,
sales and fuel. Subtract the federal savings before rounding. Seven changes exceed $15.

| State and return | Line 5a before → after | New federal taxable | Independent savings | Annual USD before → after |
| --- | ---: | ---: | ---: | ---: |
| ID single owner | 12,997 → 13,152 | 239,746.796844 | 155 × 32% = 49.60 | 86,564.10 → 86,514.50 |
| ID single renter | 14,424 → 14,579 | 265,240.64 | 155 × 35% = 54.25 | 94,503.40 → 94,449.15 |
| ID joint owner | 18,838 → 19,458 | 357,362.801844 | 620 × 24% = 148.80 | 122,865.96 → 122,717.16 |
| ID joint renter | 20,614 → 21,234 | 393,507.645 | 620 × 24% = 148.80 | 131,395.88 → 131,247.08 |
| MA joint owner | 21,076.70 → 21,516.70 | 351,323.053682 | 440 × 24% = 105.60 | 126,459.87 → 126,354.27 |
| MA joint renter | 20,876.70 → 21,316.70 | 393,424.945 | 440 × 24% = 105.60 | 130,462.43 → 130,356.83 |
| NE single owner | 10,905 → 10,957 | 240,326.631107 | 52 × 32% = 16.64 | 86,289.25 → 86,272.61 |
| NE joint owner | 15,714 → 15,766 | 359,439.636107 | 52 × 24% = 12.48 | 121,606.82 → 121,594.34 |
| NM joint owner | 17,989 → 18,043 | 358,942.960694 | 54 × 24% = 12.96 | 122,561.07 → 122,548.11 |
| NM joint renter | 20,217 → 20,271 | 394,470.645 | 54 × 24% = 12.96 | 131,299.03 → 131,286.07 |

For single filers use $300,000 − $1,672 = $298,328 AGI. Subtract $20,000 gifts less the
0.5% floor, giving $279,819.64 before housing and withholding. For couples use $280,000 +
$170,000 − $7,471 = $442,529 and $30,000 gifts less the same floor, leaving $414,741.645.
Owners also deduct $25,000 single or $36,000 joint interest plus property (ID $1,920.843156,
MA $5,901.891318, NE $3,536.008893, NM $1,755.684306). Subtract each payment above.
Single taxable stays between $201,775 and $256,225 for both owners, above $256,225 for the renter.
Joint taxable remains between $211,400 and $403,550. The [federal rate schedules](p5.md)
therefore give the savings directly, with no change in the child phaseout.

[ID Form 40](p414-west.md) removes the income deduction. Restore $155 per eligible person,
one single or four joint. [MA](p736-ma-ri.md) uses its own base and restores one $440 family
credit, keeping paid leave contributions intact. [NE Form PTC](p809.md) restores $52 per eligible owner,
including the two payment checks separate from signed state liability. [NM PIT](p736-nm.md) adds
back state tax and the two children provide $27 each. The federal taxable change cancels the addback
in each applicable state. No final state amount moves on these ten returns.

## Independent payment checks

Cases below use the baseline launch profile and the indicated tenure. Each calculation starts from
published schedule amounts, [regional worksheets](../sources/p736-hand.csv) or the independently
computed [state worksheets](../../../../tests/us/p736/states). EIC amounts of $475 for single EIC
and $650 for head with one child come from the [federal table](../sources/p736-nm-eic.txt).
Where the previous payment was positive, add back only the award previously netted there. When the
old payment was floored at zero, start from the schedule or signed balance and all applicable offsets.
HI uses a $6,624 family premium, leaving $48,376. At the $48,375 midpoint the
[one-child EIC](../../../../data/us/2026/federal.yaml) is round($4,427 − 15.98% × ($48,375 − $23,890)) = $514.

| State | Household and calculation, USD |
| --- | --- |
| [CO](p414-west.md) | Head with one child, owner. Restore round(25% × 650) to 866 for 1,029. |
| [CT](p736-ct-wi.md) | Same owner. 1,334 − 133 personal − 300 property = 901 before 510 EIC. |
| [DC](p736-dc.md) | Single owner. 941 + 1,475 Schedule H = 2,416. DC remains withheld for the existing blockers. |
| [DE](p736-de-ky.md) | Head EIC owner. −209 + 297 refundable EIC = 88. The 330 personal offset stays. |
| [HI](p555.md) | Head with one child. 780 + round(40% × 514) EIC + 2 × 90 food = 1,166. |
| [IA](p608-ia-nd.md) | Head with one child. 695.380904 + round(15% × 650) = 793.380904 including 25.380904 surtax. |
| [ID](p414-west.md) | Single owner. 1,831 + 155 = 1,986. See both high-income tenures above. |
| [IL](p414-midwest.md) | Single EIC renter. 420 + 20% × 475 = 515. Owner keeps 261 nonrefundable property offset. |
| [IN](p608-in.md) | Single EIC owner. 424 + round(10% × 475) = 472 including 166 county. |
| [KS](p736-ks-ne.md) | Head with one child. 1,338 + round(17% × 650) = 1,449. |
| [LA](p736-ms-la.md) | Head with one child. 623 + round(5% × 650) = 656. |
| [MA](p736-ma-ri.md) | Single EIC. 206 + 40% × 475 = 396. |
| [ME](p736-me.md) | Single owner. 1,992 + 267 fairness = 2,259. Joint care owner keeps 25 of nonrefundable care, 3,564 − 25 = 3,539. |
| [MI](p736-mi-mn.md) | Single owner. 1,653.348733 + 718 homestead = 2,371.348733 including city. |
| [MN](p736-mi-mn.md) | Single renter. 1,483 + 961 renter credit = 2,444. |
| [MT](p549.md) | Head with one child. 969 + 20% × 650 = 1,099. |
| [NE](p736-ks-ne.md) | Single owner. 1,722 + 52 PTC = 1,774. |
| [NJ](p736-nj.md) | Single EIC owner. −1,632 + 1,500 separate ANCHOR + 190 EIC = 58. |
| [NM](p736-nm.md) | Joint high renter. 20,217 + 2 × 27 = 20,271. |
| [NY](p736-ny.md) | Single EIC. 208 table − 45 household = 163. Restore 98 refundable EIC to 65. |
| [OK](p736-ok.md) | Single EIC. 16 + 10 EIC + 40 sales = 66. |
| [OR](p736-or.md) | Single EIC. 205 + round(14% × 475) = 272. Statewide payment is 204 + 67 = 271. |
| [PA](p736-pa.md) | Single EIC. round(13,328 × 3.07%) = 409 before 48 working credit. |
| [RI](p736-ma-ri.md) | Head with one child. 654.5875 + 16% × 650 = 758.5875. |
| [UT](p414-west.md) | Working single senior renter. 5,588 + 660 rent relief = 6,248. |
| [VA](p736-va-wv.md) | Single EIC. −16 + 20% × 475 = 79. |
| [VT](p736-vt.md) | Head with one child, owner. 589 + 38% × 650 = 836. General charitable credit is zero here. |
| [WI](p736-ct-wi.md) | Head with one child. 1,049 + 4% × 650 = 1,075. |
| [WV](p736-va-wv.md) | Single retired owner. 71 + 200 senior + 40 excess property = 311. |

## Reconciliation

The [oracle](../../../../scripts/us/acceptance/oracle.py) imports payment inputs. It checks downstream
results independently of the engine but cannot choose the withholding assumption. Replay the
[control and live exports](p736.md), regional captures and five statewide supplements with
PolicyEngine US 2.162.1 and core 3.39.0. Merge by state, profile and tenure. Retain PA's six separate
diagnostic columns. Rebuild the state hand worksheets with `worksheet.py`, then use
`batch.ts --digest`, `report.ts` and `npm run verify:publication`. The refreshed digests bind the
same claim facts, review references and adjustments. The prior review links describe the earlier
decisions. The new evidence is subject to review on this PR.

The control has 217 changed aligned inputs, the active run 226. The statewide Vermont joint
retired renter adds one key to each. Five affected DC inputs remain outside publication.
The six local allocations that were zero now carry IA head care $9.035821 both tenures,
IN head EIC $137/$120 and IN joint EIC $185/$168, owner then renter. No local bill changed.
The ten federal amounts above account for all federal movements. No raw comparison or acceptance
changed status. Raw agreement remains 1,389 of 1,530, with 135 mismatches and six incomplete.
All 1,500 published comparisons pass after existing adjustments.

Only five comparison rows change rounded differences, in both active and control views. ID single
owner federal 0.00 → −0.00, ID joint owner −0.00 → −0.01 and renter −0.01 → −0.00. NE joint owner
total −0.12 → −0.11. NM joint renter federal 0.00 → −0.01 and total −2.41 → −2.42, also in wave 4.
Federal before refunds moves identically to federal, and worksheet differences follow the totals.
These are float32 capture effects.

The six worksheets change 105 payment and election amounts (DE 8, ME 9, NY 44, OR 12, PA 24, VT 8).
Two further Maine editor totals reflect the same $267 credit. With AGI $58,328, medical deductions
rise from $16,236.990877 to $16,503.990877, moving the federal midpoint $42,075 → $41,825.
Interest deductions rise from $20,434.590877 to $20,701.590877, midpoint $37,875 → $37,625.
Five $50 rows at 12% save $30 each. Medical **15,659.5723 → 15,629.5723** and mortgage
**14,978.5723 → 14,948.5723**. The ME rejection probes move from 1,779.0050 → 3,539.0050
and 0.0050 → 329.0050, keeping the half-cent shift from the new awards.

## Household payment reconciliation

Amounts in dollars before → after, rounded to four decimal places as in the hand worksheets.
A dash means no change. The locality default is listed separately when that export also changed.
Control amounts follow the same pairs except that KS head care owner and ME and NE care households
have changes only in the active comparison. PA repeats its state payment as withholding. For the
DE, NY, OR and PA default worksheets use the same state component before adding locality amounts.

For NY, the larger of income and sales on line 5a changes for both tenures. The aligned and statewide
pairs respectively are 1,009.855 → 1,658 and 1,660.1124 → 2,355.1124 for head with one child,
920.185 → 956 and 920.185 → 1,488.3404 for head care, 2,689 → 3,689 and 3,956.4771 → 4,956.4771
for joint with two children, 1,579.90 → 4,229 and 2,136.2248 → 5,623.2248 for joint care.

| State | Launch profile | Owner | Renter |
| --- | --- | ---: | ---: |
| CO | hoh-child-care | 0 → 457 | 0 → 457 |
| CO | hoh-child-care (locality default) | 0 → 457 | 0 → 457 |
| CO | hoh-one-child | 866 → 1,029 | 866 → 1,029 |
| CO | hoh-one-child (locality default) | 866 → 1,029 | 866 → 1,029 |
| CT | hoh-child-care | — | 0 → 233 |
| CT | hoh-one-child | 391 → 901 | 691 → 1,201 |
| DC | hoh-child-care | 0 → 138 | — |
| DC | hoh-one-child | 0 → 1,302 | — |
| DC | mfj-child-care | 2,054 → 3,279 | 2,054 → 3,279 |
| DC | single | 941 → 2,416 | — |
| DE | hoh-eitc-two-children | 0 → 88 | 0 → 88 |
| DE | hoh-eitc-two-children (locality default) | 20.8062 → 108.8062 | 20.8062 → 108.8062 |
| DE | mfj-eitc-two-children | 0 → 14 | 0 → 14 |
| DE | mfj-eitc-two-children (locality default) | 24.2739 → 38.2739 | 24.2739 → 38.2739 |
| HI | hoh-child-care | 0 → 422 | 0 → 422 |
| HI | hoh-eitc-two-children | 0 → 34 | 0 → 34 |
| HI | hoh-one-child | 780 → 1,166 | 780 → 1,166 |
| HI | mfj-child-care | 2,319 → 4,119 | 2,319 → 4,119 |
| HI | mfj-eitc-two-children | 0 → 17 | 0 → 17 |
| HI | single-eitc | 0 → 58 | 0 → 58 |
| IA | hoh-child-care | 0 → 283.0358 | 0 → 283.0358 |
| IA | hoh-one-child | 695.3809 → 793.3809 | 695.3809 → 793.3809 |
| IA | mfj-child-care | 1,966.2001 → 2,596.2001 | 1,966.2001 → 2,596.2001 |
| ID | hoh-child-care | 0 → 10 | 0 → 10 |
| ID | hoh-one-child | 416 → 726 | 416 → 726 |
| ID | mfj-child-care | 1,958 → 2,578 | 1,958 → 2,578 |
| ID | mfj-high-itemizing | 18,838 → 19,458 | 20,614 → 21,234 |
| ID | mfj-no-children | 3,434 → 3,744 | 3,434 → 3,744 |
| ID | mfj-senior-retired | 0 → 10 | 0 → 10 |
| ID | mfj-senior-working | 0 → 290 | 0 → 290 |
| ID | mfj-two-children | 2,064 → 2,684 | 2,064 → 2,684 |
| ID | single | 1,831 → 1,986 | 1,831 → 1,986 |
| ID | single-high-itemizing | 12,997 → 13,152 | 14,424 → 14,579 |
| ID | single-senior-retired | 0 → 10 | 0 → 10 |
| ID | single-senior-working-pension | 4,881 → 5,036 | 4,881 → 5,036 |
| IL | hoh-child-care | 395 → 1,159 | 656 → 1,420 |
| IL | hoh-eitc-two-children | 0 → 123 | 0 → 384 |
| IL | hoh-one-child | 1,620 → 1,802 | 1,881 → 2,063 |
| IL | mfj-eitc-two-children | 0 → 176 | 0 → 437 |
| IL | single-eitc | 159 → 254 | 420 → 515 |
| IN | hoh-child-care | 1,050 → 1,323 | 1,002 → 1,275 |
| IN | hoh-child-care (locality default) | 1,094.7321 → 1,367.7321 | 1,045.4795 → 1,318.4795 |
| IN | hoh-eitc-two-children | 0 → 390 | 0 → 342 |
| IN | hoh-eitc-two-children (locality default) | 0 → 403.2724 | 0 → 354.0488 |
| IN | hoh-one-child | 1,849 → 1,914 | 1,801 → 1,866 |
| IN | hoh-one-child (locality default) | 1,913.7775 → 1,978.7775 | 1,864.4157 → 1,929.4157 |
| IN | mfj-eitc-two-children | 0 → 526 | 0 → 479 |
| IN | mfj-eitc-two-children (locality default) | 0 → 544.0431 | 0 → 495.6727 |
| IN | single-eitc | 424 → 472 | 376 → 424 |
| IN | single-eitc (locality default) | 440.0021 → 488.0021 | 390.5968 → 438.5968 |
| KS | hoh-child-care | 0 → 236 | 0 → 236 |
| KS | hoh-one-child | 1,338 → 1,449 | 1,338 → 1,449 |
| KS | single-eitc | 0 → 30 | 0 → 30 |
| LA | hoh-one-child | 623 → 656 | 623 → 656 |
| MA | hoh-child-care | 0 → 1,236 | 0 → 1,036 |
| MA | hoh-eitc-two-children | 0 → 13 | 0 → 13 |
| MA | hoh-one-child | 1,186 → 1,886 | 986 → 1,686 |
| MA | mfj-child-care | 3,506 → 4,386 | 3,306 → 4,186 |
| MA | mfj-eitc-two-children | 0 → 213 | 0 → 209 |
| MA | mfj-high-itemizing | 21,076.7 → 21,516.7 | 20,876.7 → 21,316.7 |
| MA | mfj-two-children | 3,006 → 3,886 | 2,806 → 3,686 |
| MA | single-eitc | 206 → 396 | 6 → 196 |
| MA | single-senior-retired | 74 → 744 | 0 → 544 |
| ME | hoh-child-care | 0 → 329 | 0 → 329 |
| ME | hoh-one-child | 0 → 1,083 | 433 → 1,083 |
| ME | mfj-child-care | 1,779 → 3,539 | 1,779 → 3,539 |
| ME | mfj-two-children | 2,301 → 2,931 | 2,301 → 2,931 |
| ME | single | 1,992 → 2,259 | — |
| MI | hoh-child-care | 82.7353 → 1,048.7353 | 82.7353 → 1,048.7353 |
| MI | hoh-one-child | 513.0317 → 1,633.0317 | 330.0317 → 1,633.0317 |
| MI | single | 1,653.3487 → 2,371.3487 | 1,470.3487 → 2,371.3487 |
| MI | single-eitc | 31.5536 → 347.5536 | 31.5536 → 347.5536 |
| MN | hoh-child-care | 0 → 334 | 0 → 334 |
| MN | hoh-one-child | 624 → 1,030 | 0 → 1,030 |
| MN | mfj-senior-working | — | 590 → 1,222 |
| MN | mfj-two-children | — | 2,439 → 2,709 |
| MN | single | — | 1,483 → 2,444 |
| MN | single-senior-retired | — | 0 → 147 |
| MT | hoh-child-care | 0 → 488 | 0 → 488 |
| MT | hoh-one-child | 969 → 1,099 | 969 → 1,099 |
| NE | hoh-child-care | 0 → 65 | 0 → 65 |
| NE | hoh-one-child | 664 → 781 | 716 → 781 |
| NE | mfj-child-care | 0 → 2,029 | 29 → 2,029 |
| NE | mfj-high-itemizing | 15,714 → 15,766 | — |
| NE | mfj-no-children | 3,309 → 3,361 | — |
| NE | mfj-senior-working | 759 → 811 | — |
| NE | mfj-two-children | 2,047 → 2,099 | — |
| NE | single | 1,722 → 1,774 | — |
| NE | single-high-itemizing | 10,905 → 10,957 | — |
| NE | single-senior-working-pension | 4,435 → 4,487 | — |
| NJ | hoh-child-care | 0 → 357 | 0 → 434 |
| NJ | hoh-eitc-two-children | 0 → 63 | 0 → 125 |
| NJ | hoh-one-child | 328 → 588 | 406 → 666 |
| NJ | mfj-child-care | 1,845 → 2,265 | 2,091 → 2,511 |
| NJ | mfj-eitc-two-children | 0 → 106 | 0 → 168 |
| NJ | single-eitc | 0 → 58 | 0 → 120 |
| NM | hoh-child-care | 0 → 94 | 0 → 94 |
| NM | hoh-one-child | 0 → 563 | 0 → 563 |
| NM | mfj-child-care | 2,343 → 2,507 | 2,343 → 2,507 |
| NM | mfj-high-itemizing | 17,989 → 18,043 | 20,217 → 20,271 |
| NM | mfj-two-children | 1,819 → 2,037 | 1,819 → 2,037 |
| NY | hoh-child-care | 0 → 956 | 0 → 956 |
| NY | hoh-child-care (locality default) | 532.3404 → 1,488.3404 | 532.3404 → 1,488.3404 |
| NY | hoh-eitc-two-children | 0 → 40 | 0 → 40 |
| NY | hoh-eitc-two-children (locality default) | 304.1945 → 344.1945 | 304.1945 → 344.1945 |
| NY | hoh-one-child | 963 → 1,658 | 963 → 1,658 |
| NY | hoh-one-child (locality default) | 1,660.1124 → 2,355.1124 | 1,660.1124 → 2,355.1124 |
| NY | mfj-child-care | 742 → 4,229 | 742 → 4,229 |
| NY | mfj-child-care (locality default) | 2,136.2248 → 5,623.2248 | 2,136.2248 → 5,623.2248 |
| NY | mfj-eitc-two-children | 0 → 7 | 0 → 7 |
| NY | mfj-eitc-two-children (locality default) | 354.8936 → 361.8936 | 354.8936 → 361.8936 |
| NY | mfj-two-children | 2,689 → 3,689 | 2,689 → 3,689 |
| NY | mfj-two-children (locality default) | 3,956.4771 → 4,956.4771 | 3,956.4771 → 4,956.4771 |
| NY | single-eitc | 65 → 163 | 65 → 163 |
| NY | single-eitc (locality default) | 255.1216 → 353.1216 | 255.1216 → 353.1216 |
| OK | hoh-child-care | 267 → 405 | 267 → 405 |
| OK | hoh-one-child | 1,008 → 1,088 | 1,008 → 1,088 |
| OK | single-eitc | 16 → 66 | 16 → 66 |
| OR | hoh-child-care | 0 → 1,447 | 0 → 1,447 |
| OR | hoh-child-care (locality default) | 11.885 → 1,458.885 | 11.885 → 1,458.885 |
| OR | hoh-one-child | 2,494 → 2,585 | 2,494 → 2,585 |
| OR | hoh-one-child (locality default) | 2,509.5637 → 2,600.5637 | 2,509.5637 → 2,600.5637 |
| OR | single-eitc | 205 → 272 | 282 → 349 |
| OR | single-eitc (locality default) | 208.2447 → 275.2447 | 286.2447 → 353.2447 |
| PA | hoh-child-care | 37 → 1,060 | 37 → 1,060 |
| PA | hoh-child-care (locality default) | 601.4222 → 1,624.4222 | 601.4222 → 1,624.4222 |
| PA | hoh-one-child | 1,394 → 1,459 | 1,394 → 1,459 |
| PA | hoh-one-child (locality default) | 2,158.291 → 2,223.291 | 2,158.291 → 2,223.291 |
| PA | mfj-child-care | 1,948 → 3,148 | 1,948 → 3,148 |
| PA | mfj-child-care (locality default) | 3,557.9827 → 4,757.9827 | 3,557.9827 → 4,757.9827 |
| PA | single-eitc | 361 → 409 | 361 → 409 |
| PA | single-eitc (locality default) | 573.3452 → 621.3452 | 573.3452 → 621.3452 |
| RI | hoh-child-care | 0 → 11.0875 | 0 → 11.0875 |
| RI | hoh-one-child | 654.5875 → 758.5875 | 654.5875 → 758.5875 |
| UT | mfj-senior-working | — | 316 → 976 |
| UT | single-senior-working-pension | — | 5,588 → 6,248 |
| VA | hoh-child-care | 399 → 945 | 399 → 945 |
| VA | hoh-eitc-two-children | 0 → 120 | 0 → 120 |
| VA | hoh-one-child | 1,735 → 1,865 | 1,735 → 1,865 |
| VA | single-eitc | 0 → 79 | 0 → 79 |
| VT | hoh-child-care | 0 → 400 | 0 → 400 |
| VT | hoh-child-care (locality default) | 0 → 400 | 0 → 400 |
| VT | hoh-one-child | 589 → 836 | 0 → 836 |
| VT | hoh-one-child (locality default) | 589 → 836 | 0 → 836 |
| VT | mfj-child-care | 0 → 2,186 | 0 → 2,186 |
| VT | mfj-child-care (locality default) | 0 → 2,186 | 0 → 2,186 |
| VT | mfj-senior-retired (locality default) | — | 0 → 32 |
| VT | single-senior-retired | — | 0 → 183 |
| VT | single-senior-retired (locality default) | — | 0 → 183 |
| WI | hoh-one-child | 1,049 → 1,075 | 1,049 → 1,075 |
| WV | single-senior-retired | 71 → 311 | — |
