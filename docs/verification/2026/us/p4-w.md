# P4-W: California pilot contract blockers

Issue [#419](https://github.com/yuorme/tax-visualizer/issues/419), tax year **2026 only**.
Data-collector dispatch: Codex `gpt-6.1-sol`, effort `xhigh`; intended reviewer: Codex Astra, `high`.

Collection stopped during California, before a production column or pilot data commit was created.
The brief explicitly requires stopping if the merged contract cannot express a required rule.
The data schema accepts arbitrary program parameters, but the saved household and state calculator inputs
cannot carry the following eligibility facts. No zero, eligibility assumption or unsupported-rule workaround
has been inserted. The remaining twelve West jurisdictions have not been collected.

## Renter credit: property exemption facts

FTB's [Form 540 instructions](../sources/p4-w-ca-return.txt), under
“Nonrefundable Renter's Credit Qualification Record,” require both:

- Whether the rented property was exempt from property tax for more than half the year, with an exception
  when the renter or landlord paid possessory-interest taxes.
- Whether the taxpayer or spouse claimed a homeowner's property-tax exemption during the year; joint filers
  living apart for the whole year have a separate exception and potentially a reduced credit.

The credit is $60 for an eligible single renter and $120 for an eligible joint or head-of-household renter.
FTB's [2026 indexing release](../sources/p4-w-ca-indexing.txt) gives final 2026 California AGI ceilings of
$55,830 single/separate and $111,660 joint/head of household. The credit amounts and eligibility worksheet
are from the final **2025** instructions; carrying them to 2026 would require `estimated: true` until verified.

`scenarioSchema` has tenure, qualifying rent and `housingSubsidyStatus`, but no property-exemption facts.
Unsubsidized housing does not establish that the property is taxable. `propertyReliefAlreadyIncluded` describes
an actual owner's bill, is invalid without that bill, and cannot identify a renter's eligibility.
The same missing facts are absent from `SharedHouseholdQuantities`, `JurisdictionInputs` and `StateContext`.

Two otherwise identical eligible single wage households at $30,000 gross can therefore differ by a $60 credit
while having identical representable inputs. That is 0.2 percentage points of gross wages, above the plan's
0.1-point materiality test. This measures the credit's size; it is not a completed 2026 return calculation.

Needed: agreed eligibility facts (including unknown), saved-scenario validation and delivery to the state
credit calculator, or an explicit scope decision excluding these cases. The collector cannot make that
contract/scope decision or substitute subsidy status.

## Foster Youth Tax Credit: adult history

The final **2025** [FTB 3514 instructions](../sources/p4-w-ca-eitc.txt), “Foster Youth Tax Credit” and Step 10,
require an eligible adult aged 18–25 to have been in foster care at age 13 or older through the California
foster-care system. Eligibility is per adult; on a joint return both spouses may qualify. The published 2025
maximum is $1,189 per eligible adult, with phaseout above $27,425 earned income. These indexed amounts are
not asserted to be final 2026 amounts.

`workerSchema` accepts age, SSN eligibility, wages, premiums and retirement entries. It has no adult
foster-care history. A dependent's `relationship: foster-child` identifies a different person and fact.
Neither the saved scenario nor `StateContext` has another route for this information.

Needed: a per-adult California foster-care eligibility fact with an explicit unknown state, propagated to
the state credit calculator, or an explicit exclusion. Any 2025 amount carried forward must be estimated.

## Evidence preserved and validation

The five `p4-w-ca-*` extracts were fetched on 2026-12-02 with the unmodified `fetch-source` command in a
temporary mirror. Only the prefixed extracts were copied here, avoiding its automatic write to the unowned
shared `sources/INDEX.md`. Each extract retains its original URL, retrieval date and publisher-response hash.
The full return and credit instructions preserve eligibility exceptions for independent review.

Also preserved, without promoting them into a production column:

- [Final 2026 rate schedules](../sources/p4-w-ca-schedules.txt): all filing-status schedules and the official
  Smith joint-return example, $125,000 taxable income, $4,590.24 schedule tax, $4,590 on Form 540 line 31.
- [Final 2026 indexing release](../sources/p4-w-ca-indexing.txt): $5,900/$11,800 standard deductions,
  $158/$316 personal credits and $491 dependent credit. Other indexed amounts are due in late December.
- [EDD rates publication](../sources/p4-w-ca-payroll.txt): 2026 SDI at 1.3%, without a wage ceiling.

A temporary diagnostic parsed a valid single California renter scenario, then separately attempted to add
`rentalPropertyTaxExempt`, `claimedHomeownerExemption` and adult `californiaFosterCareAtOrAfterAge13` facts.
All three additions were rejected as unrecognized keys by `parseScenario`. Inspection of `StateContext`
confirmed there is no separate eligibility-fact argument. This is a contract limitation, not a Zod/data error.

`npm ci` passed. Full `npm run check` results are recorded in the draft pull request.
The production year loader cannot validate a West column because none was created. No source registry,
federal fixture, existing golden, engine, contract, derivation script or other collector's file was changed.
`year-diff` has no US pair to compare: collection is 2026-only, and the existing command targets Canadian data.

Resume with California first after the contract/scope decision. Complete its sources, parameters, derivations
and reference cases before announcing pilot availability, then collect the other West jurisdictions one at a time.
