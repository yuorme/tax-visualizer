# Halifax 2019/20 exemption and 2020 senior rebate

On December 27, 2026 the owner settled [#1066](https://github.com/yuorme/tax-visualizer/issues/1066)
by rounding midpoint ties up. This supersedes the uncertainty in the [historical research](310-history/NS.md).
[AO10](22-property-tax-relief/sources/atlantic-ns-halifax-ao10.txt) ss. 4.2(c) and 6.1 require equal
increments and a minimum remaining bill of at least $100, using 1% of the midpoint rounded to $10.
The four ties remain estimated because the order gives no tie direction. Both comparison inputs use
the settled floor for this schedule. [Table T, p. 5](2019/sources/310-ns-halifax-guide-2019.txt)
supplies the shares and $800 maximum on bills through $1,800. Its printed floors are recorded below.

| Income through | Midpoint × 1% | Printed | Half-up F | Maximum M |
| ---: | ---: | ---: | ---: | ---: |
| 22,000 | 11,000 × .01 = 110 | 110 | 110 | 800 × 1 = 800 |
| 25,000 | 23,500 × .01 = 235 | 230 | 240 | 800 × .8 = 640 |
| 28,000 | 26,500 × .01 = 265 | 260 | 270 | 800 × .6 = 480 |
| 31,000 | 29,500 × .01 = 295 | 290 | 300 | 800 × .4 = 320 |
| 34,000 | 32,500 × .01 = 325 | 320 | 330 | 800 × .2 = 160 |

## Before and after

For a default Halifax bill B the 2019 award is min(M, max(0, B − F)). A qualifying 70-year-old
with confirmed January eligibility receives [half the preceding paid tax](2020/sources/310-ns-program-2020.txt)
in 2020, bounded by $15 and $800. Neither bound applies here. Main already deducted the preceding
AO10 award. Only the 2019 current award could be withheld over the conflict.

| Income | Bill | 2019 before | 2019 after | 2020 before and after |
| ---: | ---: | --- | --- | --- |
| 20,000 | 500 | 390 | 500 − 110 = 390 | 110 / 2 = 55 |
| 24,000 | 500 | incomplete (270 vs 260) | 500 − 240 = 260 | 240 / 2 = 120 |
| 27,000 | 500 | incomplete (240 vs 230) | 500 − 270 = 230 | 270 / 2 = 135 |
| 30,000 | 500 | incomplete (210 vs 200) | 500 − 300 = 200 | 300 / 2 = 150 |
| 33,000 | 480 | incomplete (160 vs 150) | 480 − 330 = 150 | 330 / 2 = 165 |

## Both sides of each boundary

Each entry gives bill → 2019 award → 2020 rebate in dollars. At F − 2 and F the award is zero.
At F + 2 it is $2. At F + M − 2 the award is M − 2, leaving F. At F + M + 2 the award
stops at M, leaving F + 2. Divide the remainder by two. The historical relief fixtures cover
these five points per band in each year.

| Band | Below F | At F | Above F | Below F + M | Above F + M |
| --- | --- | --- | --- | --- | --- |
| 1 | 108 → 0 → 54 | 110 → 0 → 55 | 112 → 2 → 55 | 908 → 798 → 55 | 912 → 800 → 56 |
| 2 | 238 → 0 → 119 | 240 → 0 → 120 | 242 → 2 → 120 | 878 → 638 → 120 | 882 → 640 → 121 |
| 3 | 268 → 0 → 134 | 270 → 0 → 135 | 272 → 2 → 135 | 748 → 478 → 135 | 752 → 480 → 136 |
| 4 | 298 → 0 → 149 | 300 → 0 → 150 | 302 → 2 → 150 | 618 → 318 → 150 | 622 → 320 → 151 |
| 5 | 328 → 0 → 164 | 330 → 0 → 165 | 332 → 2 → 165 | 488 → 158 → 165 | 492 → 160 → 166 |

At a $35,000 assessment the 2019 city bill is $35,000 × 1.196% = $418.60.
Subtracting the five floors gives $308.60, $178.60, $148.60, $118.60 and $88.60.
The household test compares each signed total with an otherwise identical custom bill.
