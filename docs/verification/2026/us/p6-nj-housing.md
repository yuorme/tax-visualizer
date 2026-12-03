# New Jersey property tax deduction or credit, 2026

Issue [#477] supplies both Worksheet H columns to the household comparison in [#429].
The 2026 estimated return includes the election. The property parameters carry forward the 2025
resident instructions and retain their estimated provenance. The tests combine the pinned New Jersey
projections from P6a Northeast, P6b and P6c Northeast. [2026 NJ-1040-ES, pp. 1–4][es]
and [2025 NJ-1040, pp. 25–30][worksheet].

## Handoff to the household calculator

For each federal election, call `stateBaseCandidates` with the ordinary NJ state election (`no-deduction`)
in both passes. For an eligible household the first candidate deducts line 41 and carries
`propertyTaxCreditElected = 0`. The second preserves line 39 taxable income and carries
`propertyTaxCreditElected = 1`. Match the marker across passes, run P6b and P6c on each base, and score
the completed returns. Both alternatives describe the same filing unit. On equal savings, Worksheet H
line 8 directs the filer to column A. [Worksheet H][worksheet].

Direct `calculateStateBase` still supplies the unelected line 39 base. A base-only data projection can produce
that base, but P6c reports the missing housing collection. With housing data present, an eligible base lacking
its marker also gives a coverage gap. An ordinary household at or below its NJ gross-income threshold has one
base and zero housing benefit even if its bill is unknown. Above the threshold, an unknown owner bill or
qualifying rent is a gap. A known zero payment yields one base and zero benefit.

The household occupies one taxable NJ principal residence, with no other owners or tenants. Annual qualifying
rent is the tenant-paid amount. The deduction and credit share the same eligibility calculation. NJ follows
the federal filing unit for the launch statuses (single, head and joint). Direct federal separate filing,
multi-home allocations, part-year residency and senior or disability exceptions are outside this model.
[Division of Taxation eligibility and allocation rules][overview].

## Independent calculations

Line 29 includes Section 125 premiums taxed by NJ and excludes accepted traditional 401(k) deferrals. Exemptions
are $1,000 per adult and $1,500 per claimed dependent. The medical deduction is the excess of qualifying costs
over 2% of NJ gross income. Subtract medical and exemptions to obtain line 39. On the whole-dollar return,
round owner tax or 18% of qualifying rent half up for line 40a. Column A deducts the smaller of line 40a and
$15,000 and floors taxable income at zero. Column B takes the refundable $50 credit. The cases isolate the
property election, adding the child credit in the band-crossing case. [2026 estimated worksheet][es],
[NJ rounding instructions][rounding] and [Worksheet H][worksheet].

- **Deduction wins.** At $204,500 single wages, $5,090 medical less $4,090 leaves a $1,000 medical deduction.
  After the personal exemption, line 39 is $202,500. The $10,000 owner bill reduces column A to $192,500.
  Schedule A multiplies each by 0.0637 and subtracts $2,126.25. Net tax is $10,136 for the deduction and
  $10,773 − $50 = $10,723 for the credit. [2026 Schedule A][es].
- **Credit wins.** At $16,000 single wages, $2,777.78 of rent gives $500 on line 40a. Tax on $14,500 is
  $203, while tax on $15,000 is $210. The credit brings the latter to $160. These resident table entries also
  match the 2026 estimated schedule. P6b uses the estimated schedule below $100,000, so other low-income
  cases check the affected base and credit lines without assuming the approximation matches every table row.
  [NJ resident tax table][tax-table] and [2026 Schedule A][es].
- **Refund despite zero liability.** With $10,001 of NJ wages including $1,000 of Section 125 premiums,
  federal income is $9,001. NJ line 29 clears the $10,000 single threshold. Medical of $9,201 plus $1,000
  less $200.02 rounds to $10,001. After the exemption both columns have zero taxable income. Rent of $12,000
  supplies a $2,160 deduction in A, or a $50 refund in B. [Medical deduction and threshold][es].
- **Child credit recalculation.** A head of household earns $33,000 and claims a newborn with a timely ITIN.
  The adult and dependent exemptions leave $30,500 taxable. The $500 rent-equivalent deduction lowers it to
  $30,000. NJ's child credit is $1,250 in A and $1,000 in B. Only B adds the $50 property credit.
  [NJ child credit, P.L. 2026, c. 26][child] and [Worksheet H][worksheet].

## Golden coverage

The separate 2026 NJ fixture adds 17 households, 29 candidate outcomes and 139 numeric expectations.
Each runs in both passes. All earlier golden cases and expectations retain their original values.

| Rule | New golden coverage |
| --- | --- |
| Owner payment, rounding and shared cap | `owner-below-cap`, `owner-rounds-to-cap`, `joint-owner-over-cap` |
| Tenant percentage, half-dollar and cap | `renter-at-half`, `renter-below-half`, `renter-over-cap` |
| Positive rent-equivalent line | `renter-rounded-zero`, `renter-first-dollar`, `owner-zero` |
| Gross-income gates and filing status | `single-at-gross-threshold`, `joint-at-gross-threshold`, both `head-*-gross-threshold` cases |
| Mutually exclusive benefits and existing deductions | `owner-medical-and-deduction-win`, `renter-credit-wins-with-tax` |
| Zero taxable income and refund | `renter-refundable-at-zero-tax` |
| Recompute other credits per candidate | `head-child-credit-band` |

For the rounding pair, $4,025 × 18% = $724.50 becomes $725, and $4,024.99 × 18% = $724.4982 becomes $724.
For the zero boundary, $2.77 × 18% = $0.4986 and $2.78 × 18% = $0.5004 give $0 and $1. For owners,
$14,999.49 rounds down and $14,999.50 reaches the cap. On a joint return the two adults share the single
$15,000 maximum. [Rounding][rounding] and [NJ property deduction][overview].

All 21 single-rule mutations failed the housing tests in an isolated checkout. They changed the filing unit,
program selection or coverage, gross-income eligibility, tenure, payment rounding, cap, taxable-income floor,
medical deduction, election markers and credit application. The missing-bill mutant returned a definitive
zero and failed the above-threshold owner case.

[#477]: https://github.com/yuorme/tax-visualizer/issues/477
[#429]: https://github.com/yuorme/tax-visualizer/issues/429
[overview]: https://www.nj.gov/treasury/taxation/njit35.shtml
[worksheet]: https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf#page=31
[rounding]: https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf#page=6
[tax-table]: https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf#page=57
[es]: https://www.nj.gov/treasury/taxation/pdf/current/1040esi.pdf
[child]: https://pub.njleg.state.nj.us/Bills/2026/PL26/26_.HTM
