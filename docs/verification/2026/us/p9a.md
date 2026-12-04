# P9a country switching and scenario links

Opening the page without a scenario restores the Canadian device draft. The country button keeps the Canadian
editor mounted while the US view is open. Each country saves its own household. The Canadian save still uses
`taxcmp`, including its existing version-3 migrations. The US save uses `taxcmp-us`.
[Issue #430][issue] · [Country switching decision][plan] · [Canadian link contract][legacy]

| Address | Restoration |
| --- | --- |
| No fragment or no scenario marker, including `#notes` | Ordinary Canadian navigation and local draft |
| `#s=1&year=YYYY…` | Original Canadian reader, including legacy history and Survivor Allowance fields |
| `#s=1&country=US&year=2026&draft=…` | US household from the percent-encoded JSON draft |
| Unknown version or country, repeated markers, or malformed US draft | Clean Canadian defaults |

Only US links emit the country parameter. Both countries use fragment version 1 because the country identifies
the payload and the Canadian payload keeps its existing meaning. US links carry the filing unit, household
entries and home overrides separately. The US scenario contract validates the saved year, home and overrides.
Selecting a different home uses its existing transition to clear the bill and local rates while retaining
household quantities. An explicit zero remains an entry. The 50,000-character limit includes the leading
`#` and applies to both incoming and canonically encoded fragments. US links that exceed either limit open the
Canadian default. Oversized device drafts fall back to the US starting household. [US scenario contract][contract]

The 2026 US placeholder shows the home jurisdiction, its region and the currency. A fresh US draft starts in
California with one single adult aged 35, zero wages and no household overrides. The build inlines the existing
US region membership. P9b–P9d own wage inputs, calculated results, topic editors and region filtering. P9a adds
no monetary input, tax parameter or estimate. The selector labels all 50 states and DC by their full names.
[Domestic UI scope][scope] · [Region membership][regions] · [USPS names][usps]

For P10, filter out jurisdictions with `netTax === null` before producing ranked chart columns. Their details
can still show the known subtotal and identify missing coverage. Preserve zero and negative calculated totals.
[Country result contract][result] · [Publication scope][scope]

## Reproduction

Install the pinned dependencies with Node 26 and `npm ci`.

- `npm run check:auto -- origin/main HEAD` selects the full shared suite. It runs both offline browser scripts
  through `npm run e2e:country-links`. Shared CI runs the same command once in its features shard.
- After building, `node tests/us/p9a/switch-country.mjs` opens the single file offline. It switches a 2024 Quebec
  history draft and a 2026 two-earner Texas draft, changes home, copies the US link, reloads both views and
  checks markerless navigation from the US before and after reload, and verifies the fallback over saved
  households. A render between pasting a US fragment and receiving
  `hashchange` must preserve the incoming address. It checks page width at 375, 430 and 1280 px in both themes.
- `node tests/us/p2/legacy-link.mjs` opens the old countryless link over a conflicting device save, checks its
  exact canonical fragment after editing and restores the labels for all 13 Canadian bars after reload.
- `npm run compare -- origin/main` against `afa9fc091` found one difference in 6 runs of 13 steps each.
  Every snapshot added the button text “US view”. Canadian result text and captured control state matched.

[issue]: https://github.com/yuorme/tax-visualizer/issues/430
[plan]: ../../../us-scoping.md#comparing-countries
[scope]: ../../../us-scoping.md#m3-build-the-domestic-views
[legacy]: ../../12-shareable-links.md
[contract]: ../../../../src/us/contracts/household.ts
[regions]: ../../../../src/us/data/load.ts
[usps]: https://pe.usps.com/text/pub28/28apb.htm
[result]: ../../../../src/ui/country-result.ts
