# Vermont housing credits on 2026 income

The 2027 claims use the existing wage-only, full-year household model. The new home and year overrides record
the claimant's housesite and local rates, or annual rent actually paid for occupancy during subsidized tenancy.
An origin home's overrides expire on a move. An eligible owner with incomplete town inputs or a subsidized
renter with only an ACS rent estimate still has a coverage gap.
[HS-122 and HI-144 instructions][hs] · [RCC-146 instructions, pp. 2–3][rcc] · [Statutory definitions][definitions]

## Homeowner

The $2,191.25 example comes from the [#602 review calculation][review] using hypothetical town facts.
HS-122 lines B4–B6 cover the housesite, which can be smaller than the parcel. Both bill rates are in dollars
per $100 of listed housesite value. To limit education tax, multiply the statutory equalized-value ceiling
by the town's common level of appraisal (listed divided by equalized value), then apply the bill rate to the
lesser of that ceiling and the listed housesite. The town's income spending adjustment is a separate multiplier.
[§6061(6), (11), (14), (17)][definitions] · [§6066(a)(1)–(5)][law]

The moved owner's $101,000 gross wages less $1,000 in Section 125 premiums leave $100,000 on W-2 box 1.
HI-144 lines d and p give $100,000 − $6,200 Social Security − $1,450 Medicare = $92,350 household income.
That falls between $90,000 and the inclusive $109,100 maximum. At a 1.0 appraisal ratio and 2% education rate,
the eligible tax on the first $225,000 is $4,500. The town's 1.25 income adjustment gives
$92,350 × 2% × 1.25 = $2,308.75. Education relief is **$2,191.25**. Municipal relief is zero at this income.
[HI-144 instructions, pp. 5–7][hs] · [2027 income limit][symposium] · [§6066(a)][law]

With those town inputs, the batch 3 owner completes the federal itemized-income-tax election. Vermont taxable
income is $86,750. IN-114 gives $1,700 + 6.6% × ($86,750 − $50,750) = $4,076. The housing payment reduces the
following property bill. We attribute it once to the income year, retain the existing net-bill guard, and keep
$4,076 as the income-tax payment and $5,537.232301 as the current property expense for Schedule A. With $18,000
mortgage interest, the federal taxable amount falls in the $72,350–$72,400 row. At its $72,375 midpoint,
$1,240 + $4,560 + 22% × $21,975 = $10,634.50, rounded to $10,635. Add $1,884.75 net state tax and the
previously verified $14,744.555042 subtotal for **$27,264.31**. The original household without town inputs
still has the same unranked subtotal. [HS-122, p. 4][hs] · [IN-114][rates] · [Batch 3 calculations][batch]

For income up to $47,000, compare the basic education relief with tax on the first $15,000 of equalized value
and with the education tax on the first $400,000 less the applicable circuit-breaker income share. The latter
is an additional credit on the remaining tax, so the total is the largest of those three routes. Municipal
relief uses the full municipal housesite tax less its own income share. Both components floor at zero.
[§6066(a)(1)(C), (3)–(5)][law]

- At $25,000 household income, a $360,000 listed housesite at 0.80 CLA has a $320,000 eligible listed
  education base. At 1.25%, the $4,000 education tax less 2% of income leaves $3,500. The $2,700 municipal
  bill at 0.75% less 3% of income leaves $1,950. The total is $5,450.
- At $47,000 income, a $25,000 listed site at 0.80 CLA and 2% education qualifies for $240 on the
  $15,000 × 0.80 listed-value reduction. Both income-based routes give zero. A dollar more income removes it.
- At zero income, a $400,000 site with $8,000 education and $4,000 municipal taxes pays $5,600 + $2,400 =
  **$8,000**. Reducing only the municipal bill to $1,000 gives $6,600. Reducing only the education bill
  to $2,000 gives $4,400. Unused room under one cap cannot increase the other component.
- The joint rounding probe uses $10 and $16,990 of wages. Employee FICA is $1,054 + $246.50, giving $1,301
  on line p and $15,699 of income. On $1,000 of each levy the credit is $1,000 − 1.5% × $15,699 plus
  $1,000 − 3% × $15,699 = $1,293.545, or $1,293.55 to cents.

The department applies the higher owner limits beginning with claims filed in 2028. The 2027 calculation uses
the existing $5,600 and $2,400 caps. [Effective dates in Act 169 highlights, p. 9][act] · [Department caps][caps]

## Subsidized renter

Section 6066(b)(1)(D) uses the tenant's actual annual gross rent for occupancy in every income-eligible county.
The six-month residence test still applies. Subdivision (E) exempts this route from a second month proration.
The ordinary wage household uses federal AGI for this test. School-age and newborn dependents enter through
claimed exemptions. The existing county estimates, co-resident share and full-year residency assumption apply.
The prior RCC-146 supplies filing mechanics. Act 169 supplies the 2027 rate and cap.
[§6066(b)–(c)][law] · [RCC-146, pp. 2–3][rcc] · [Act 169][act]

At $10,000 AGI all counties qualify. A tenant who paid $6,000 in six months receives **$750**. A tenant who
paid $30,000 reaches **$3,250** on $3,750 before the cap. An explicit $0 payment or only five months produces
zero. At $56,745 only Chittenden qualifies the single filer. The estimated state award is
$750 × 169,115 / 644,663 = $196.74814593. At $56,746 it is zero. Entered qualifying monthly rent remains a
source of actual rent when the annual override is absent. [County calculation and sources][batch] · [§6066(b)][law]

[review]: p414-northeast.md#vermont-coverage-and-publication-follow-ups
[batch]: p414-northeast.md#moved-p8b-households
[hs]: ../sources/p609-vt-hs122.txt
[rcc]: ../sources/p609-vt-rcc146.txt
[definitions]: ../sources/p4-ne-vt-renter-definitions.txt
[law]: ../sources/p4-ne-vt-housing-law.txt
[symposium]: ../sources/p4-ne-vt-symposium-2026.txt
[rates]: ../sources/p4-ne-vt-estimated-2026.txt
[caps]: ../sources/p4-ne-vt-property.txt
[act]: ../sources/p4-ne-vt-legislation-pdf-2026.txt
