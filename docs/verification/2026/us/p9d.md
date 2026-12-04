# Selecting a US region in 2026

The chart opens in the home's region. Selecting a different region changes the chart and saves that selection in
the US link and device draft. Home and destination stay selectable nationwide. Changing home selects its region.
Membership comes from the build's `virtual:us/regions` module, the same map used to validate the regional data
files. Its keys also validate the region in saved drafts and links. South Atlantic includes DC.
South Central combines the Census East South Central and West South Central divisions. The five groups cover
51 jurisdictions and range from 8 to 13 columns.
[Region map](../../../../src/us/data/load.ts) · [Census regions and divisions][census]

The worker requests the selected region, home and destination together. P8b resolves the household once and
applies each jurisdiction's rates and rules. A complete column shows signed net yearly tax. A dash marks a
coverage gap. Tapping or focusing the column shows its full name and the known subtotal when one is available.
[Domestic comparison scope](../../../us-scoping.md#choosing-states-and-dc-at-375-px)

## Independent checks

- The P8b New York homeowner pays **$29,659.92** in New York, **$28,446.34** in California and **$25,696.37**
  in Texas. The chart rounds these to whole USD in the detail tooltip. The homeowner's $4,000 property bill
  and 1% city override apply in New York. Switching regions keeps both ledgers and the shared quantities fixed.
  [Worked returns](p8b.md) · [Regional worker tests](../../../../tests/us/p9d/regions.test.ts)
- A single Texas renter, age 25, earns $5,000 with zero premium, spending, rent and driving. FICA of $382.50
  less $384 of EITC gives **−$1.50**. The chart labels it **−2** and draws the bar below zero.
  The browser checks the signed detail and the position of the bar against the baseline.
  [Tax table and payroll calculation](p9b.md#independent-amounts)
- P5 now returns the tier it used when selecting the household's premium. KFF's average worker contributions
  are $1,672 for single coverage and $7,471 for family coverage. Under the existing household assumption, one
  adult pays $1,672. Adding one dependent changes the payment to $7,471. With a spouse and no dependents, the
  higher-paid worker pays $7,471 and the other pays $0. Separate golden cases check both tier and payment.
  They reject counting only adults, ignoring a spouse, always returning single, and charging everyone the family rate.
  [KFF survey extract](../sources/p4-fed-kff.txt) · [Premium fixtures](../../../../tests/us/p9d/golden.json)
- The New York homeowner without home overrides pays **$24,756** after entering $40,000 of mortgage interest.
  Switching to renter clears the interest and gives the same **$29,263** as a fresh renter link. Before the fix,
  carrying $40,000 into renting gave $21,163. Carrying the fixture's original $18,000 gave $26,935.
  With interest omitted, federal income tax is $13,176 and New York income tax is $4,861. Payroll, city,
  sales and gasoline taxes add $11,226.07. The contract rejects an explicit renter interest entry, including zero.
  [Shared household fixture](../../../../tests/us/p8b/households.json)
- The browser restores a New York renter from both local draft formats with mortgage interest absent, $0 or $40,000.
  After switching to the US view, the saved household matches the original with interest omitted. The wrapped format
  also retains the editor defaults and view. A homeowner keeps the original mortgage interest.
  [Local draft upgrade check](../../../../tests/us/p9d/select-region.mjs)

The renter's subsidy default uses the label `Unknown`. The offline browser checks exercise the tenure and subsidy
fields, all five regions, full names on tap and focus, arrow keys, focus rings, invalid input, share restoration
and page and column bounds. The screenshots show all 13 West columns
at 375, 430 and 1280 px in light and dark.
[Topic checks](../../../../tests/us/p9c/edit-topics.mjs) · [Region checks](../../../../tests/us/p9d/select-region.mjs) ·
[Screenshots](../../../../tests/us/p9d/screenshots)

[census]: https://www2.census.gov/geo/pdfs/maps-data/maps/reference/us_regdiv.pdf
