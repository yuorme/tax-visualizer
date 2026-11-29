# Survivor Allowance attestation (#328, #321)

Coverage: property-relief benefit years 2025 and 2026. This corrects the missing NS receipt route and replaces
the St. John's-specific fact with `PropertyReliefFacts.survivorAllowance`. It does not calculate the federal
Allowance for the Survivor payment or add it to income. `Person.allowance` remains the ordinary spousal election.
No YAML amounts, program parameters, minimum-payment rules or GIS age-year rules change.

## Sources and interpretation

Checked November 28, 2026:

- [NS Senior Citizens' Property Tax Rebate Regulations, ss.2, 3(b)(ii), 3(ba), 7][ns]: the program year follows
  the rebate year. Both ordinary spousal and survivor Allowance qualify. The preceding-year age condition belongs
  to GIS applicants. The payment is 50% of paid eligible tax, with an $800 cap and $15 minimum. The consolidation
  includes the June 10, 2021 amendment, covering both years here.
- [Service Canada, Allowance for the Survivor eligibility][canada]: receipt is for ages 60–64. The app uses its
  existing whole year-end age convention, as it does for the ordinary property-relief Allowance route.
- [St. John's seniors' tax reductions][nl]: ages 60–64 receiving Survivor Allowance qualify, separately from
  senior GIS recipients; ownership, principal residence and a federal confirmation letter are required.

[ns]: https://novascotia.ca/just/regulations/regs/scproptaxrebate.htm
[canada]: https://www.canada.ca/en/services/benefits/publicpensions/old-age-security/guaranteed-income-supplement/allowance-survivor/eligibility.html
[nl]: https://www.stjohns.ca/resident-services/property-taxes-assessments/seniors-tax-reductions/

## Independent calculations and coverage

Expected amounts were written from the rules and arithmetic below, without capturing engine output.
Each year's fixture adds 12 NS cases with one entitlement expectation each:

| Rule path | Cases and independent expected result |
| --- | --- |
| Inclusive receipt ages | Ages 60, 62 and 64, paid tax $1,600: max(15, min(800, 1,600 × 0.5)) = $800 |
| Outside receipt ages | Ages 59 and 65, no GIS or ordinary Allowance entitlement: $0 |
| Attestation required | Age 62 without receipt confirmation: $0 |
| Minimum | Paid tax $20: max(15, 20 × 0.5) = $15 |
| Percentage below cap | Paid tax $1,000: 1,000 × 0.5 = $500 |
| Maximum | Paid tax $1,600.02: min(800, 800.01) = $800 |
| Municipal-net bill | $600 net plus $1,000 reflected exemption reconstructs $1,600 gross; paid base stays $600; $300 rebate |
| Default bill, 2025 | $1,830 levy less $1,100 preceding Halifax exemption = $730 paid; $365 rebate |
| Default bill, 2026 | $1,830 levy less $1,200 preceding Halifax exemption = $630 paid; $315 rebate |
| Ownership gate | Renter with confirmed receipt and no owner bill: $0 |

The existing Halifax tables supply those preceding exemptions at $30,000 gross income and $1,830 levy.
Their current-year exemptions are not substituted. See the prior verification in
[the 2025 property-relief note](232-relief-2025.md) and
[the Atlantic note](22-property-tax-relief/atlantic.md).

Before the correction, the qualifying 62-year-old custom-bill examples returned $0. They now give $800 for
$1,600 paid tax, $15 for $20 paid tax and $300 for the municipal-net example. These are new cases; no existing
expected value changes. The survivor receipt gate is the only changed rule in these amounts; the minimum,
maximum and municipal-net arithmetic already existed. No expectation combines two independently changed rules.

The 2025 fixture renames the input key in two NL cases; the 2026 Atlantic fixture renames it in six NL cases.
All eight retain their original expectations. No other golden files change. Targeted public `household()` tests
exercise ages 59, 60, 62, 64, 65 and missing age in both years, no-attestation and ordinary-election-only controls,
zero federal benefit cash and exactly one credit in the final household burden. Existing St. John's tests retain
the ordinary-Allowance exclusion, city gate, age bounds and history-copy behavior.

## State migration and browser checks

New device saves and scenario fragments use only `survivorAllowance`. Both readers accept the old
`stjohnsSurvivorAllowance` boolean when the new key is absent. An explicit new key wins, including false;
non-boolean values do not attest receipt. Old links without either field remain false. Migration tests cover
both NS and NL, false, malformed types, duplicate fields and serialization back to the new key.

The single checkbox remains checked when the home province changes. Both NS and NL comparison calculations
receive the same fact. NS shows it for custom and estimated bills; St. John's retains its default-city gate.
The explanation stays in its tooltip and names both programs and the distinction from ordinary Allowance.
Browser assertions cover the NS $800 route, both years, province changes, new URL and device persistence,
legacy device saves and links, clearing the migrated value, tooltip fit and absence of sideways scrolling.
They run at desktop, 375 px and 430 px in light and dark through `npm run check`.
