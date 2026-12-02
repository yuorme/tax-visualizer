# P3a: reproducible US default derivations

Issue [#413](https://github.com/yuorme/tax-visualizer/issues/413), tax year **2026 only**.
Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Base: `d804a3a`, merged P3 contract #439.

The five Node-only collector scripts emit JSON fragments validated against the existing
[P3 contract](p3.md). They implement the default derivations in the
[US plan](../../../us-scoping.md#what-the-us-estimate-includes). Production collection belongs to P4.
The engine, UI, shared contracts, production data and existing goldens are unchanged.

## Running the scripts

Use the pinned Node toolchain and dependencies, then pass a local normalized extract packet:

```sh
fnm exec --using=26 npm ci
fnm exec --using=26 node --import tsx scripts/us/derive/local-income.ts tests/us/p3a/fixtures/local-income.json
fnm exec --using=26 node --import tsx scripts/us/derive/alaska-spending.ts tests/us/p3a/fixtures/alaska-spending.json
fnm exec --using=26 node --import tsx scripts/us/derive/irs-spending.ts tests/us/p3a/fixtures/irs-publisher.json
fnm exec --using=26 node --import tsx scripts/us/derive/housing.ts tests/us/p3a/fixtures/housing.json
fnm exec --using=26 node --import tsx scripts/us/derive/driving.ts tests/us/p3a/fixtures/driving.json
```

Redirect stdout to a collector-owned file when collecting real inputs. A failed validation writes only stderr
and exits nonzero. Scripts make no network requests, write no files and add no current timestamps.
Repeated runs sort object keys and relevant input sets, preserve meaningful table/period ordering, use the
packet's retrieval dates, and produce UTF-8 JSON with two-space indentation and one trailing newline.

Each packet has `year: 2026`, qualified `jurisdiction`, P3 `sources`, and `pins`:

```json
{
  "source": "irs-2025",
  "path": "../../../../docs/verification/2026/sources/p3a-irs-2025.txt",
  "sha256": "<64 lowercase hexadecimal characters>"
}
```

Pin paths resolve relative to the input packet. Every source must have exactly one pin. The CLI checks SHA-256
against the extract bytes before doing arithmetic. Copy publisher figures into the script-specific input fields,
keeping their source IDs. These are explicit normalization interfaces, not scrapers for changing publisher layouts.
Exported Zod input schemas and the small JSON packets under `tests/us/p3a/fixtures/` specify every accepted field.
When calling the exported derivation functions from another script, call `readPinned(file)` first.

Outputs retain `year`, `jurisdiction` and the source registry alongside one fragment:

| Script | Fragment | Units |
| --- | --- | --- |
| `local-income.ts` | `localIncome`, benchmark, population areas, levy worksheets, county/city/Basic rates | count, USD/year, percent |
| `alaska-spending.ts` | `sales.spending`, method `bls-alaska` | income and spending USD/year; family size count |
| `irs-spending.ts` | `sales.spending`, method `irs-state-cell` or `population-weighted-irs` | USD/year; heading fraction; family size count |
| `housing.ts` | `housing`, including retained aggregate numerator and denominator | USD, USD/year, USD/month, fraction |
| `driving.ts` | `driving` mileage fields, without gasoline | miles/year, count, miles/driver/year |

Merge fragments by field, not by replacing a whole jurisdiction with one fragment. Merge the source registry
into `sources.yaml`; preserve other `sales` and `driving` fields. P4 still runs the full year loader and its
publication/reference checks. A valid partial extract does not establish full grid or jurisdiction coverage.
All emitted numerical defaults are marked estimated, including explicit zero results, with source vintage and
a derivation. Missing housing values retain the P3 missing envelope. Household Default/User-entered resolution,
home-only overrides, and quantities held fixed across bars remain P8a/P9 responsibilities.

## Sources and normalization

Publisher extracts live under `docs/verification/2026/sources/p3a-*`. The accompanying
`p3a-publisher-pins.json` records their extract hashes; individual extracts also record response hashes,
retrieval date, URL and the extraction method. The test suite checks all committed extract hashes.
These evidence files provide definitions and tables, not a completed 51-jurisdiction data collection.

- Census [population estimates](https://www.census.gov/data/datasets/time-series/demo/popest/2020s-total-cities-and-towns.html)
  and [geographic relationships](https://www.census.gov/geographies/reference-files/time-series/geo/relationship-files.2020.html):
  `p3a-census-relationships.txt` pins relationship-file documentation. P4 must pin the actual Vintage 2025 state/county
  counts, block counts, taxing boundaries and current levy schedules it uses. Census relationships alone do not
  establish a school or taxing district boundary.
- BLS [PUMD estimation guide](https://www.bls.gov/cex/pumd-getting-started-guide.htm): `p3a-bls-method.txt`.
  Use the plan's 2025 CE release. P4 supplies source-selected UCC/category observations from Interview and Diary,
  annual income before taxes, family size, calendar weights, and annualization factors, plus pinned Alaska
  taxability and source-period tax rates. Record calendar-period attribution, weight normalization, UCC selection
  and survey integration in `normalization`. The script computes each category's mean within its own survey;
  it never treats the independent surveys as one consumer-unit sample. A quarterly amount may need factor 4,
  a weekly amount factor 52; already annual amounts need factor 1. Those are input choices justified by the
  pinned extraction, not assumptions inferred from a file name. The script does not read raw BLS ZIP archives or
  infer UCC taxability. Category sets must be disjoint and follow the BLS source-selection file.
- IRS [2025 Schedule A instructions](https://www.irs.gov/instructions/i1040sca): `p3a-irs-2025.txt` pins the state
  tables and footnotes. Normalize “but less than” income endpoints into inclusive whole-dollar bounds, and
  “over 5” family size into 6 through null. `null` is the open upper endpoint. Keep the cell's own heading rate,
  including uniform local components already incorporated in that edition; never substitute a current combined
  rate. The published Alabama example packet intentionally contains only one cell.
- ACS one-year [B25090](https://api.census.gov/data/2025/acs/acs1/groups/B25090.html),
  [B25082](https://api.census.gov/data/2025/acs/acs1/groups/B25082.html),
  [B25077](https://api.census.gov/data/2025/acs/acs1/groups/B25077.html) and
  [B25064](https://api.census.gov/data/2025/acs/acs1/groups/B25064.html): `p3a-acs-definitions.txt` pins the total
  variable metadata and universes. P4 supplies all four estimates in one state/series/vintage packet. Use the
  total owner-occupied numerator and denominator, not mortgage-only subsets, medians or all housing stock.
  Convert publisher suppression/unavailable annotations to explicit nulls; negative sentinel numbers are rejected.
- FHWA 2024 [VM-2](https://www.fhwa.dot.gov/policyinformation/statistics/2024/vm2.cfm),
  [VM-4](https://www.fhwa.dot.gov/policyinformation/statistics/2024/vm4.cfm) and
  [DL-201](https://www.fhwa.dot.gov/policyinformation/statistics/2024/dl201.cfm): the three `p3a-fhwa-*-2024.txt`
  extracts. Pin the same source vintage for all three. Group VM-2 into the six VM-4 classes: rural/urban interstate;
  rural/urban other arterials (other freeways/expressways, other principal arterials, minor arterials);
  rural/urban other (major/minor collectors and local). Keep VM-2's million-mile unit on input. Enter verified
  absent classes as zero, permitting null shares only for zero miles; missing shares for positive miles fail.
  Rounded publisher subtotals can differ from the sum of displayed class values; use the class inputs consistently.

## Calculations and independently worked fixtures

`fixtures/publisher.txt` explicitly identifies the synthetic examples as repository-authored test data.
`fixtures/golden.json` contains their independently calculated expectations. Neither file is an engine capture.

**Local income.** The collector first joins blocks to mutually exclusive taxing areas, including intersections
of overlapping districts and untaxed residents. A block appears exactly once. The script scales block resident
shares to each supplied county estimate with exact integer largest-remainder allocation; ties use area ID.
County estimates must sum exactly to the supplied state total. Area population totals are checked by P3 too.
The block-to-current-population allocation is an estimate, not an assumption that block counts are current.

Supply the plan's single-worker $75,000 benchmark, no dependents, same residence and workplace. Schedule mode
applies marginal brackets to the separately sourced statutory base, adds fixed annual charges, subtracts
nonrefundable credit, floors at zero, and prorates uniform annualized wages over inclusive effective days.
State-taxable income and state-tax liability must be independently worked and pinned; the tool does not invent
a state return. Use worksheet mode for cross-levy credits, statutory rounding, per-worker fees or timing rules
that the simple schedule cannot express. A worksheet's amount is the contribution for its stated period;
it is not prorated again. Successive schedules can share an output levy ID but must not overlap within an area.
Districts retain one county/city assignment. `onlyAboveBenchmark` is per levy and requires zero benchmark liability.
Untaxed areas require a source verifying zero employee liability. DC local lines are inapplicable, outside this tool.

The fixture divides 100 residents among equal block weights: 34, 33, 33 after the tie-break. County liability is
$30,000 × 1% + $30,000 × 2% = $900. City liability is $75,000 × 1% + $50 − $50 = $750, plus a district's
$2,000 state tax × 10% = $200. Area a has $900 county and $950 city; area b has $900 county; area c is untaxed.
County contribution is 67 × $900 × 100 / 100 / $75,000 = 0.804%. City contribution is
34 × $950 × 100 / 100 / $75,000 = 0.430666…%. Basic is their sum, 1.234666…%. A levy above $100,000 contributes
zero and keeps its flag. Boundary tests check base zero and $30,000, plus Jan 1–June 30's 181/365 share.

**Alaska spending.** For each category in a target cell, divide weighted annualized expenditures by its survey's
calendar-weight denominator, multiply the taxable fraction, divide by one plus the included source-period sales
tax fraction, then sum categories. All selected categories must be explicit per observation, including zero.
Nonpositive income maps to the first band; positive income is floored to the inclusive whole-dollar bounds.
An empty sample fails unless the collector explicitly supplies wider `sampleBounds` containing the target cell
and a `poolingReason`. The output derivation records the normalization, pooling reasons and observation counts.

Synthetic Interview clothing is (1 × $105 × 4 + 3 × $315 × 4) / (1 + 3) / 1.05 = $1,000.
Independent Diary food is 2 × $21 × 52 / 2 × 0.5 / 1.05 = $520. Annual taxable spending is $1,520.
Combining the two surveys' denominators, omitting annualization or leaving sales tax included fails this fixture.

**IRS spending.** Direct mode preserves annual tax cells and their same-vintage positive heading fraction,
carried together and marked estimated for earlier editions. P8a divides the selected cell by that heading rate.
Fallback mode requires identical donor grid bounds and exactly matching positive-rate donor populations;
each cell becomes sum(population × cell / source heading fraction) / sum(population).
P4 supplies all positive-rate donor jurisdictions when collecting the national fallback. The tool refuses
Alaska and a fallback home that already has a supplied positive-rate table.

Synthetic donors imply $600 / 0.05 = $12,000 and $900 / 0.10 = $9,000. Populations 1 and 3 give
($12,000 + 3 × $9,000) / 4 = $9,750. Averaging tax dollars before dividing by a rate gives the wrong answer.
The separate publisher example checks Alabama's actual 2025 first income/family cell: $306 / 0.04 = $7,650.
Its $20,000 exclusive upper endpoint is stored as $19,999.

**ACS housing.** $3,000 aggregate taxes / $300,000 aggregate owner value = 0.01, or 1%.
The $200,000 median owner value remains separate, as does $1,200 monthly gross rent. Dividing by the median
instead produces 1.5% and fails. Zero taxes give an available zero rate; absent taxes/value or a zero value
denominator give missing, while unrelated available fields survive. No inflation adjustment is applied.

**FHWA driving.** 1 million rural interstate miles × (40% cars + 20% light trucks), plus 2 million urban other
miles × (50% + 30%) = 2,200,000 light-duty miles. Dividing by 100 licensed drivers gives 22,000 miles/driver/year.
Using all vehicle miles, forgetting the million-mile conversion or averaging class shares fails this fixture.
All six classes must be present once; source vintages must match. This resident proxy includes visitor travel.

## Validation

Targeted tests cover the independent arithmetic, source integrity, missing/zero distinctions, invalid denominators,
overlapping grids, unmatched IRS populations, mixed FHWA vintages, incomplete/duplicated block allocations,
duplicate district components, effective dates and explicit BLS pooling. Every script runs twice through its CLI,
including a different timezone; bytes must match. Each fragment is also merged into a copied P3 year fixture and
validated through the production `validateYear` function. Existing goldens are preserved.

Validation commands: `fnm exec --using=26 npm ci`, targeted P3a tests, and `fnm exec --using=26 npm run check`.
Final outcomes are recorded in the pull request. No contract extension or other ownership exception was needed.
