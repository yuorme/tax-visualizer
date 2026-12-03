# Vermont renter credit for 2026 income

Claims filed in 2027 use HUD limits and fair market rents in effect on June 30, 2026. The state’s one-year
credit rate is 12.5% and the maximum is $3,250. This calculation supersedes the renter estimates in the
[Northeast collection note](p4-ne.md#vermont).
[Definitions](../sources/p4-ne-vt-renter-definitions.txt) · [Credit formula](../sources/p4-ne-vt-housing-law.txt)

The HUD schedule covers 12 Vermont areas. Chittenden uses Burlington–South Burlington. Franklin and Grand Isle
use the arithmetic mean across the 12 areas for each rent and income column under § 6061. Count the metro area
once in that mean. Retain separate resident counts for all three counties when weighting household awards.
[HUD rents](../sources/p4-ne-vt-hud-rents-2026.txt) · [Census weights](../sources/p4-ne-fix-vt-county-pop.txt)

The full-credit threshold is HUD’s extremely low-income limit for the household size. The upper limit is 1.3
times HUD’s very low-income limit. Keep full precision through the calculation. Chittenden has the highest
one-person ceiling at $43,650 × 1.3 = $56,745. A single renter earning $59,090 exceeds all 14 ceilings.
[HUD income limits, p. 230](../sources/p4-ne-vt-hud-limits-2026.txt)

For an unsubsidized three-person Chittenden household, the monthly rent is $2,745. The annual credit base
is $2,745 × 12 × 12.5% = $4,117.50. At or below $33,700 the household receives $3,250 for a full year. At
$53,347.50, halfway from $33,700 to $72,995, it receives $2,058.75. The partial-credit calculation needs the
uncapped monthly rent. The county tables retain the capped full-year maximum as a separate value.

HUD publishes one- through four-bedroom rents. For five through eight exemptions the data uses the four-bedroom
rent, following Vermont’s published tax-year 2025 convention. This convention, the statewide-area averages,
scaled limits, calculated awards and population-weighted defaults are marked estimated pending the state’s
claim-year 2027 tables. [Vermont’s published bedroom columns](../sources/p4-ne-fix-vt-renter-awards.txt)

At full eligibility, the sum of one-person county awards times 2025 residents is $1,206,254,345.
Dividing by 644,663 residents gives $1,871.14. At $40,000 of income, applying each county’s phaseout before
weighting gives $777.48. For two, three, and four through eight exemptions the weighted full credits are
$2,341.48, $2,772.86, and $3,006.63 respectively.
