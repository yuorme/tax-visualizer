# #321: Nova Scotia's 2026 seniors' property tax rebate

This rule correction implements the minimum payment and preceding-year GIS age test for the existing
2026 program. The Survivor Allowance route is tracked separately in
[#328](https://github.com/yuorme/tax-visualizer/issues/328), which will generalize the St. John's
attestation with UI and saved-state support. **#321 remains open until #328 lands.**

## Evidence and parameters

The official [Senior Citizens' Property Tax Rebate Regulations](https://novascotia.ca/just/regulations/regs/scproptaxrebate.htm)
were checked on 2026-11-28 against the existing
[cached consolidation](22-property-tax-relief/sources/atlantic-ns-rebate-regulations.txt).
Sections 2, 3(b), 3(ba) and 7 support the correction; the legislative history lists the 2021 amendment
as the latest. The [#310 NS research](310-history/NS.md) and
[PR #320 review](https://github.com/yuorme/tax-visualizer/pull/320#issuecomment-7245601590)
identify and independently reproduce the shipped errors.

- Section 2 makes the rebate year the calendar year immediately before the program year. Section 3(ba)
  requires a GIS applicant to have reached 65 during that rebate year. The existing `seniorAge: 65`
  is retained; new `gisAgeYearOffset: 1` accounts for the model's program-year December 31 age.
  Actual GIS entitlement and the age test must belong to the same person. The offset applies only to GIS.
- Section 7 makes the payment the greater of $15 and half the eligible paid tax, capped at $800.
  New `minimum: 15` complements the existing `rate: 0.5` and `maximum: 800`. It is a payment floor,
  not a minimum bill, a minimum remaining tax, or a deduction from the percentage award.

All numeric parameters live in `data/years/2026/provinces/NS.yaml`, whose sources now include these
regulations. No amount, threshold, tax-year branch or new input is added to the engine. The schema
requires the minimum and a nonnegative integer GIS age-year offset. This repairs the existing legal
shape, so the program id stays unchanged.

The simplified [2026 application](22-property-tax-relief/sources/atlantic-ns-rebate-form-2025.txt)
says age 65 in 2026; its cached filename/title incorrectly says 2025. The regulations expressly specify
age during the rebate year, which is 2025 for this program. The correction follows that provision.

## Independent calculations

For an otherwise qualifying owner with positive eligible paid residential tax `T`, after municipal
exemptions, the statutory calculation is `max(15, min(800, T / 2))`, rounded to cents.
Ownership, principal residence and paid status retain the existing model assumptions. A zero paid-tax
proxy alone does not establish a qualifying paid bill; the existing zero-bill baseline remains $0.

The three original review reproductions, calculated without the engine:

- Age 70, receiving GIS, $20 paid tax and no municipal exemption: half the paid tax is $10;
  the greater of $15 and $10 is **$15**, correcting the former **$10** result.
- Turns 65 in June 2026, receiving GIS from July, $1,600 paid tax: age 64 throughout 2025 fails
  section 3(ba). Entitlement is **$0**, correcting the former **$800** result, regardless of the
  otherwise applicable half-tax maximum.
- Confirmed age-62 Survivor Allowance recipient, $1,600 paid tax: section 3(b)(ii)'s independent
  allowance route qualifies; `max(15, min(800, 1600 / 2))` is **$800**. The current model still returns
  **$0** because that attestation is absent for NS. This third correction belongs to **#328**.

At the payment-floor boundary, $29.98, $30 and $30.02 paid tax give percentage amounts $14.99,
$15 and $15.01, so the awards are $15, $15 and $15.01. Separate cases around a $15 **paid bill**
distinguish the payment floor from a bill threshold; a $14.99 paid bill can receive $15. An actual
municipal exemption is removed before this calculation, including on a custom net bill. A qualifying
ordinary spousal Allowance recipient also receives the floor without the GIS age-year restriction.

Someone turning 65 on December 31, 2025 qualifies for the age test; someone turning 65 on January 1,
2026 does not. Their December 31, 2026 ages are 66 and 65 respectively, so the existing age and
birth-month inputs distinguish the boundary without adding a birth-day field. Household tests confirm
that both receive positive GIS during 2026, isolating the provincial age-year rule.

The combined-rule case has a $20 bill and a GIS recipient turning 65 during 2026. The amount formula
would give $15 if eligible, but the preceding-year age gate fails first, so the independent result is $0.
The floor cannot create eligibility, and another adult's age cannot supply the recipient's age test.
All monetary checks use exact cents, meeting the $1 precision goal without widening any tolerance.

## Golden audit and validation

A throwaway Python script under the task's temporary directory compared the JSON against `origin/main`
by case id, verified baseline ordering and complete case equality, and independently recomputed every
new expected amount using decimal arithmetic and the statutory eligibility tests, without importing
the engine or reading its parameters. It also checked all other golden paths for changes.

**2026 NS:** 14 new cases with 14 new numeric expectation cells; **zero existing cases or cells changed
or removed**. All 81 original Atlantic cases and their 99 expectation cells, including NL, are preserved
exactly. Every other golden file and year is byte-unchanged. No capture command was run.

Minimum-payment cases cover the low-bill reproduction, bills around $15, percentage awards below/at/above
$15, a municipal-net bill and ordinary Allowance. GIS-age cases cover December 31 versus January 1 and
the June reproduction. Additional cases cover the combined-rule result and absent federal entitlement.
The existing cap, zero bill, missing-age, Allowance-age and municipal accounting cases remain intact.

The targeted household and handler tests exercise these paths separately from the golden runner.
Before the production edit, the 13 initial targeted tests passed 5 and failed 8, reproducing both defects.
After the correction and added accounting checks, all **123 Atlantic tests pass**. Validation uses Node 26
with `npm ci`, `npm run format`, and the full `npm run check` (lint, typecheck, tests, build and browser smoke).

Coverage remains 2026 only, as stated in `docs/SCOPE.md`; no historical coverage or Survivor Allowance
support is implied by this correction. Existing paid-tax, residence and income proxies remain estimated;
the statutory minimum and age-year offset are sourced values rather than estimates.
