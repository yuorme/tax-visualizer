# Historical property-tax relief, 2019–2024 (#310)

Implemented against `feat/203-gis-history` (#337). Class: Normal. Coder: Codex Sol (`gpt-6.1-sol`),
effort `xhigh`. The jurisdiction research below was reviewed separately before implementation.
#337 subsequently merged at `47d253c`; its final head `70d04f2` and that merge have identical trees.
The draft targets `main` because the parent branch was deleted after merging.

| Jurisdiction | Evidence and implemented coverage |
| --- | --- |
| BC | [Research](BC.md): ordinary/senior Home Owner Grant, annual assessment threshold and low-income supplement. |
| MB | [Research](MB.md): historical EPTC, percentage rebate, due-date senior rebate and age-55 assistance; renters credit from 2022. |
| ON | [Research](ON.md): OSHPTG, senior OEPTC overlap, Toronto cancellation and the separate 2024 co-operative grant. |
| QC | [Research](QC.md): municipal increase grant, with the conditional legacy carryover cap in 2019. |
| NL | [Research](NL.md): St. John's GIS and confirmed Survivor Allowance routes. |
| NS | [Research](NS.md): January eligibility in 2019–2020, expanded 2021+ routes, distinct Halifax tables. |
| NT | [Research](NT.md): Yellowknife exemption with equal territorial match. |
| NU | [Research](NU.md): separate Iqaluit/general-area awards explicitly Not modelled. |
| YT | [Research](YT.md): ordinary/senior and confirmed survivor schedules, including the senior low-bill override. |

AB has no historical relief program in this interval. SK, NB and PE receive no placeholder awards.
Every year's YAML retains its existing sources and adds the relevant official publications from the research caches.
No supplement data or supplement handlers change.

## Statutory choices and independent arithmetic

Manitoba's HATC is absent before 2025. Historical EPTC replaces the ordinary credit rather than being added to it;
the percentage school rebate is retained as its own line from 2021; it is absent before then.
For gross school tax `T`, eligible annual rent `R`,
family income `I` and applicable percentage `q`, the full-year senior EPTC ceiling is
`q × (1100 − min(400, .01 × I))`. Compare that ceiling with `q × (T + .20 × R)` through 2021,
and `q × T` from 2022. The ordinary ceiling is `q × 700`. From 2022, prorate the monetary ceiling by
eligible owner days before comparing with school tax. The separate renters credit starts in 2022.
The senior school rebate uses `max(0, min(q × 470, q × T − EPTC) − q × .02 × max(0, I − 40000))`.

The age-55 assistance follows the reviewed statute where the administrative form differs:

- In 2019–2020, subtract the return EPTC **after** its advance in the occupancy residual. At age 60, income zero,
  school tax $750 and EPTC $700, an advance of $700 produces assistance $175; advance zero produces $50.
  An unstated advance leaves assistance Incomplete. The official income-table election is retained: income
  $15,050 gives $175 under the table rather than $174 under the continuous formula.
- In 2021, use the scaled occupancy residual after EPTC and senior rebate. At age 60, income zero and school tax
  $750, `.75 × 750 − 525 = 37.50`, below the $131.25 income maximum.
- In 2022–2024, the statute places `q` outside the minimum. At age 60, income zero and 2024 school tax $750,
  EPTC $350 gives `.5 × min(750 − 350, 175) = 87.50`. The form would produce $25; it is not the model's basis.
- The 2021 senior rebate retains the statutory $352.50 maximum, rather than the form's rounded $353.
  The 2022 assistance maximum retains $109.375 internally; the paid ledger rounds to cents.

A 2024 net bill illustrates overlapping changes: total bill $2,650, school component $650, EPTC advance $350,
and percentage rebate $1,000 reconstruct gross bill $4,000 and gross school tax $2,000. At senior income zero,
EPTC is $550 (only $200 remains), the percentage rebate is $1,000 (nothing remains), senior rebate is $235,
and assistance is `.5 × min(2000 − 550 − 235, 175) = 87.50`. Neither on-bill amount is restored twice.
In 2021–2023 the percentage rebate was paid separately and cannot be entered as already on the bill.

Quebec's 2019 new-roll potential $500 plus prior awards $700 gives $1,000 when the preceding roll ends in 2016,
and $1,200 when it ends in 2018. An unstated end year leaves the above-cap carryover Incomplete.
The 2019 form's unqualified cap is retained as a documented discrepancy; the statute's conditional cap governs.
Later ordinary three-year rolls use the existing uncapped carryover program.

NS retains the $15 minimum, prior-year GIS age and the existing Survivor receipt attestation. Its 2019–2020
program separately requires January GIS/Allowance eligibility and the general prior-year age condition;
annual GIS alone does not establish January eligibility. From 2021, the existing Allowance routes apply.
On a $1,830 bill at income $20,000, provincial rebates for 2019–2024 are respectively
$465, $465, $490, $490, $415 and $390, using the preceding Halifax table, separately from the current award.
Halifax has an explicit null assessment limit throughout these six years. Conflicting low-bill floors remain
qualified and uncounted; the reconstructed 2019 AO10 floors retain their estimate flag.

OSHPTG retains the statutory $25 minimum above the $0.50 small-payment threshold and the hard income cutoff.
Toronto's older cancellation path excludes a non-resident co-owner. Its separate co-operative grant requires a
renter with confirmed agreement, occupancy, single-claim and paid-account facts; it is $50 at gross income
$57,112 and zero at $57,113 in 2024. It has no owner assessment cap or increase formula. Custom bills remain gated.

The introduction boundary uses the same otherwise-eligible renter in 2023 and 2024: age 70, annual rent $12,000,
gross income $35,000 and confirmed agreement/residence/account conditions. Article 13 starts January 1, 2024
([enactment evidence](ON.md#separate-toronto-grant-from-2024-new-program-required)), so the 2023 program is absent
and pays $0; the 2024 flat grant is $50. Golden and household-ledger checks assert both outcomes, while annual
coverage assertions require the program to be absent throughout 2019–2023. A scratch mutation copying the 2024
entry into 2023 fails all three checks: annual declaration, independent golden and household boundary.
The mutation restores the source file byte-for-byte. Browser regressions exercise unsupported-year and province
changes for the co-operative field after moving it into the rent panel, including returning to eligible Ontario 2024.

## Golden policy and coverage

The six new `tests/golden/features/property-relief-history/<year>.json` files contain 706 independent cases
with arithmetic in every `calc` field. The test runner exercises these expectations through the relief evaluator,
while separate household tests check credit replacement, actual federal benefit integration, pension-search facts
and rule edits.
The Quebec legacy grant uses the existing registered property refunds in `household-tax-terms.ts` and the Quebec
income-gate bound; no extra unbounded benefit is introduced. Pension cache keys already include the full rules
and household facts. Historical dollar scaling includes the EPTC advance; roll years and eligibility flags do not scale.

Existing baseline scenarios and tolerances are preserved. Each changed baseline was checked against the old
no-relief calculation first. Separate arithmetic then calculated BC's ordinary $570 grant, Yukon's ordinary
50%/$450 schedule, Manitoba's ordinary EPTC and percentage rebate, and Halifax's band/floor award. That arithmetic
also evaluated all next-$100 income counterfactuals and the investment-free counterfactual. Only the resulting
refund, benefit, net-total, average, marginal, investment-tax and credit-ledger changes were admitted; all personal
tax, payroll, family-income, gross-tax and unrelated fields were required to remain equal. No capture command ran.

Changed existing baseline cases/cells, by year and province (including ledger moves):

The cell metric counts changed scalar/string leaves within existing structures, but counts each newly added credit
array as one subtree. The table totals 5,370 under that convention, versus 5,971 true scalar/string leaves.

| Year | BC | MB | NS | YT |
| --- | --- | --- | --- | --- |
| 2019 | 35 / 209 | 79 / 316 | 5 / 36 | 35 / 209 |
| 2020 | 35 / 209 | 79 / 316 | 5 / 24 | 35 / 209 |
| 2021 | 35 / 209 | 79 / 491 | 5 / 24 | 35 / 209 |
| 2022 | 35 / 209 | 79 / 491 | 11 / 55 | 35 / 209 |
| 2023 | 35 / 209 | 79 / 491 | 11 / 56 | 35 / 209 |
| 2024 | 35 / 209 | 79 / 483 | 13 / 79 | 35 / 209 |

No other provinces' baseline cells change. Manitoba's ledger changes include separating the percentage rebate
from EPTC and moving EPTC from ordinary credits to registered property refunds. Its ordinary amounts retain their
published formulas; cent rounding now follows the property ledger. Three existing 2021 rental feature cases change
only the correct EPTC name/order (180/525/525 remain unchanged). Existing reference tests now read the complete
household credit ledger rather than the ordinary-credit module, retaining their $200/$150 published expectations.

For example, a $600,000 BC ordinary-owner household gains $570 in refunds and its total falls by $570;
the same Yukon household gains $450. A low-income Halifax household's total falls by its band award, while
investment tax can rise when investment income removes that exemption. These are independent applications
of the formulas above, including the counterfactual award, not snapshots used to justify snapshots.

Rule-to-golden mapping is by case prefix in every annual file:

| Rule paths | Case prefixes |
| --- | --- |
| BC age/region/value taper, supplement income and minimum, bill floor and net bill | `bc-age`, `bc-rural`, `bc-value`, `bc-supplement`, `bc-bill`, `bc-net` |
| MB EPTC age/income/cost, percentage rebate, due-date rebate, statutory assistance and table bands | `mb-age-income`, `mb-residual`, `mb-school-income`, `mb-due-date`, `mb-advance` |
| MB rental split, day proration, unknown school tax, simultaneous advances | `mb-renter`, `mb-half-year`, `mb-school-unknown`, `mb-net-both-advances` |
| Ontario prior-year age, small-payment floor, income cutoff, rent and single-parent replacement | `on-age`, `on-small-grant`, `on-cutoff`, `on-senior-renter`, `on-parent` |
| Toronto income/minimum/city/ownership and co-operative grant | `toronto-income`, `toronto-minimum`, `toronto-custom`, `toronto-nonresident`, `toronto-coop` |
| Quebec prior-year age, ownership, family-income boundary, co-owners and conditional carryover | `qc-gates`, `qc-coowners`, `qc-missing`, `qc-legacy` |
| NS January/age/receipt, minimum/maximum, survivor and ordered Halifax tables | `ns-age-benefit`, `ns-paid-tax`, `ns-survivor`, `ns-ordered-prior-bill`, `halifax` |
| Territorial age, low-bill schedule, residence, survivor, net bill, match and unknown ownership | `yt-schedule`, `yt-days`, `yt-survivor`, `yt-net`, `nt-match`, `nt-unknown`, `nt-custom` |
| NL GIS, survivor versus ordinary Allowance; NU unresolved award | `nl-gis`, `nl-no-gis`, `nl-survivor`, `nl-ordinary-allowance`, `nu-unresolved` |

## Limits and validation

The model uses the research notes' ordinary full-year claimant assumptions and current-year proxies for prior
income, assessment and eligible paid tax. It does not derive mobile-home school tax from fees, reconstruct
unequal ownership, compute Rent Assist/EIA/MSPD adjustments, or resolve Toronto's alternate NOA-year and
cancellation ownership-date discrepancies. Co-operative eligibility is an explicit attestation, not inferred from
ordinary rent. The 2016 Quebec cap is available by its historical program id; exceptional extended later rolls
need that program and a stated roll year rather than a calendar-year check in a formula.

Validation includes `npm ci`, `npm run check`, the stacked-base browser comparison and year-diff for 2019–2024.
Browser assertions cover historical advance/carryover/January/co-operative controls, persistence and coverage
at 375 px, 430 px and desktop widths in light and dark. Comparison and year-diff findings are summarized in the PR.
