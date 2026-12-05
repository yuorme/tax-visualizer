# Editing 2026 US household assumptions

Household, Home, Driving and Retirement each have a Basic and an Advanced view. Basic shows the values in use.
An explicit entry has a Show button that opens its Advanced control. Clearing an entry restores its home default.
The info buttons show the source labels, vintage and derivation returned with each numeric default, including
estimated and carried-forward inputs. The editor uses the existing validated 2026 data.
[US assumptions and scope](../../../us-scoping.md#recorded-product-decisions)

The US worker resolves one household and asks P8b for the home and selected destination in a single calculation.
Both columns use the same housing value or rent, taxable spending, driving quantities and premiums.
Each jurisdiction supplies its own taxes. The actual property bill, its relief flag and the three rate overrides
apply at home. Changing home removes them, including when returning to the original home.
Selecting the comparison as the new home exchanges the two jurisdictions. An unavailable column shows a coverage gap.
[P8a defaults](p8a.md) · [P8b household engine](p8b.md)

The version-one link and device draft store the scenario's entries, including zero and false. Optional view settings
remember the topic, levels, driving units and comparison. Opening Advanced or switching units preserves full input
precision. The assumptions panel displays whole miles per year, US mpg and US gallons. Money edits round to whole USD.
[Scenario contract](p3.md) · [US wage precision](p9b.md)

## Independent checks

- **Texas owner.** A single 40-year-old earns $100,000, pays no employee premium and drives zero miles. Federal
  income tax is $13,176 with the standard deduction. FICA is $7,650. On $10,000 of taxable spending, a 5% home
  rate gives $500. County and city rates of 1% and 2% give $1,000 and $2,000 on gross wages. A $2,999.50 bill
  rounds to $3,000. Total yearly tax is **$27,326**. California still applies its own rates to the $400,000 home.
  [Single-earner federal calculation](p9b.md#independent-amounts)
- **Texas renting family.** The verified P8b family owes $13,477, including $984 sales tax on $12,000. Raising
  spending to $20,000 adds $656 at 8.2% in Texas and $719.20 at 8.99% in California. The totals become
  **$14,133** and **$16,677**. A 10% home rate raises Texas to **$14,493**. California stays at $16,677.
  [P8b family, rates and independently verified totals](../../../../tests/us/p8b/households.json)
- **Payroll treatment.** For the same family at its original spending, paying the $4,000 premium after tax
  increases federal income tax by $480 at 12% and FICA by $306 at 7.65%. Yearly tax becomes **$14,263**.
  Moving $1,000 of traditional deferrals to Roth adds $120 of income tax and leaves FICA fixed, giving **$14,383**.
  [Federal wage bases and schedules](p5.md) · [Texas family return](p8b.md)

The offline browser test checks local prefills against Basic, per-earner premium allocation and treatment,
itemized inputs, retirement, owner and renter controls, unit changes, provenance, clearing, and share restoration.
It compares default and user-entered household quantities across destinations at 375, 430 and 1280 px in both themes.
[Browser cases](../../../../tests/us/p9c/edit-topics.mjs) ·
[Worker and validation cases](../../../../tests/us/p9c/topics.test.ts)
