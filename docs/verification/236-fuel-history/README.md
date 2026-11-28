# #236 stage 2: gasoline fuel tax integration, 2019–2024

This integrates the fourteen reviewed stage 1 notes into the six historical years. All 84 `fuelTax` blocks
are copied verbatim from those notes, including comments and dated schedules. Every block passes the existing
schema. Each annual file adds official source URLs from the already-cached publications linked by its note;
no source was re-researched. Removing only `fuelTax` and the added source entries reproduces the original
parsed YAML exactly. No engine, schema, driving-default, carbon or other tax parameter changes.

Ordinary gasoline taxes now cover 2019–2026. The reference city remains Vancouver for BC and Montréal for QC:
TransLink and ARTM apply there. Victoria's separate tax does not apply to the Vancouver reference household.
The UI's fuel notes and tooltips already depend on data availability, so they activate for these years without
a source change. `docs/SCOPE.md` now states the full coverage.

## Approved rates and source map

Amounts below are dollars per litre, excluding federal excise, carbon pricing and sales tax. Federal excise
is **$0.10/L throughout all six years**, supported by [FED.md](FED.md), historical Excise Tax Act Schedule I,
paragraph 9(a), and its amendment history. Each linked note identifies the exact official publication,
section/page, cached text and source-index provenance. There are no estimated or unsourced fuel rates.
Exact unit conversions and addition of published components do not create estimated data.

| Jurisdiction / approved note | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
| --- | --- | --- | --- | --- | --- | --- |
| [BC](BC.md), provincial | 0.085 | 0.085 | 0.085 | 0.085 | 0.085 | 0.085 |
| [BC](BC.md), TransLink | 0.170; 0.185 July 1 | 0.185 | 0.185 | 0.185 | 0.185 | 0.185 |
| [AB](AB.md) | 0.13 | 0.13 | 0.13 | 0.13; 0 April 1; 0.045 October 1 | 0 | 0.09; 0.13 April 1 |
| [SK](SK.md) | 0.15 | 0.15 | 0.15 | 0.15 | 0.15 | 0.15 |
| [MB](MB.md) | 0.14 | 0.14 | 0.14 | 0.14 | 0.14 | 0 |
| [ON](ON.md) | 0.147 | 0.147 | 0.147 | 0.147; 0.09 July 1 | 0.09 | 0.09 |
| [QC](QC.md), provincial | 0.192 | 0.192 | 0.192 | 0.192 | 0.192 | 0.192 |
| [QC](QC.md), ARTM | 0.03 | 0.03 | 0.03 | 0.03 | 0.03 | 0.03 |
| [NB](NB.md) | 0.155 | 0.155; 0.1087 April 1 | 0.1087 | 0.1087 | 0.1087 | 0.1087 |
| [NS](NS.md) | 0.155 | 0.155 | 0.155 | 0.155 | 0.155 | 0.155 |
| [PE](PE.md) | 0.0968 | 0.0847 | 0.0847 | 0.0847 | 0.0847 | 0.0847 |
| [NL](NL.md) | 0.165 | 0.165; 0.145 November 7 | 0.145 | 0.145; 0.075 June 2 | 0.075 | 0.075 |
| [YT](YT.md) | 0.062 | 0.062 | 0.062 | 0.062 | 0.062 | 0.062 |
| [NT](NT.md), Yellowknife Zone A | 0.107 | 0.107 | 0.107 | 0.107 | 0.107 | 0.107 |
| [NU](NU.md) | 0.064 | 0.064 | 0.064 | 0.064 | 0.064 | 0.064 |

All other reference cities have no additional regional gasoline tax, as documented in their notes.
Manitoba's two holiday extensions preserve zero throughout 2024; its $0.125/L restoration belongs to 2025.
Ontario's and NL's extensions likewise avoid fictitious restorations between the enacted extensions.

NL's approved November 2020 boundary follows Finance's express November 7 collection date. The law records
November 5 assent; the reason for the two-day difference remains unresolved in [NL.md](NL.md). Integration
preserves the approved administrative date and does not reinterpret that evidence.

## Golden audit and counts

The baseline is `cbd0e7f`. A temporary comparison script checks every original scenario against every
jurisdiction, using the unchanged engine and a clone of the current year's data with only `fuelTax` removed.
Every complete old snapshot must match the baseline git object before any expectation is updated.

The script then transcribes the table above independently of YAML and of the engine's fuel helpers.
It calculates litres as `max(0, km) × max(0, efficiency) / 100`, and each dated rate as
`sum(days at rate × rate) / days in year`. The independently calculated fuel amount is added to the
unrounded federal, provincial, withholding, payroll, sales and property components, followed by the
unchanged carbon amount. Net tax subtracts unchanged benefits; both averages divide by unchanged cash
when positive, otherwise remaining zero. Only then are the four stored values rounded to four decimals.

The entire adjusted old snapshot must equal the new engine snapshot. A separate full-result comparison
checks every other nested result, including carbon and credits; only the fuel object, those four totals
and cash left after tax differ. Cash left falls by the independently calculated fuel amount. The script
writes the independently adjusted old fixture, preserving its shape, ordering and scenario identifiers.
No golden-capture command is used and no inputs, assertions or tolerances change.

| Year | Changed result cases | Unchanged result cases | `gross` | `total` | `avg` | `grossAvg` | Changed values |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 1,300 | 624 | 1,300 | 1,300 | 1,274 | 1,274 | 5,148 |
| 2020 | 1,300 | 624 | 1,300 | 1,300 | 1,274 | 1,274 | 5,148 |
| 2021 | 1,300 | 624 | 1,300 | 1,300 | 1,274 | 1,274 | 5,148 |
| 2022 | 1,300 | 624 | 1,300 | 1,300 | 1,274 | 1,274 | 5,148 |
| 2023 | 1,300 | 624 | 1,300 | 1,300 | 1,274 | 1,274 | 5,148 |
| 2024 | 1,300 | 624 | 1,300 | 1,300 | 1,274 | 1,274 | 5,148 |
| Total | 7,800 | 3,744 | 7,800 | 7,800 | 7,644 | 7,644 | 30,888 |

The jurisdiction breakdown is identical in **each year**, including both holiday years:

| Jurisdiction | Changed cases | Unchanged cases | `gross` | `total` | `avg` | `grossAvg` | Changed values |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| BC | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| AB | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| SK | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| MB | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| ON | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| QC | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| NB | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| NS | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| PE | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| NL | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| YT | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| NT | 100 | 48 | 100 | 100 | 98 | 98 | 396 |
| NU | 100 | 48 | 100 | 100 | 98 | 98 | 396 |

All 624 unchanged results per year have zero distance or zero consumption. The 26 changed zero-cash results
keep both averages at zero. Provincial holidays still incur federal excise, so driving cases change in AB
2023 and MB 2024 as well. Annual 2025/2026 and every existing feature fixture remain unchanged.

Four 2020 derived values differ by $0.0001 from adding fuel to the old unrounded aggregate and rounding;
this is floating-point addition order at a rounding boundary. Reconstructing the documented total from
the unchanged components, with independently calculated fuel before carbon, matches all four exactly.
One 2023 average rounds to negative zero; JSON retains the numeric literal `-0`, since `JSON.stringify`
would erase its sign and fail the existing strict snapshot assertion. Neither finding changes a tolerance.
No changed value combines an unrelated rule correction with this fuel activation.

## Independent sample recalculations and rule coverage

Every sample uses unchanged golden scenario 0: `16,200 km × 9 L/100 km / 100 = 1,458 litres`.
The additions below include the federal $0.10/L, with carbon and sales tax unchanged.

| Year / jurisdiction | Day-weighted ordinary rate, $/L | Fuel addition, rounded to 4 decimals | Net total before → after |
| --- | --- | ---: | --- |
| 2019 BC | `0.10 + 0.085 + (181 × 0.170 + 184 × 0.185) / 365` | 528.6149 | 21,349.7210 → 21,878.3359 |
| 2020 NL | `0.10 + (311 × 0.165 + 55 × 0.145) / 366` | 381.9880 | 24,898.4166 → 25,280.4046 |
| 2021 QC | `0.10 + 0.192 + 0.030` | 469.4760 | 26,270.8809 → 26,740.3569 |
| 2022 AB | `0.10 + (90 × 0.13 + 183 × 0 + 92 × 0.045) / 365` | 209.0732 | 20,289.1464 → 20,498.2196 |
| 2023 AB | `0.10 + 0` | 145.8000 | 19,911.6249 → 20,057.4249 |
| 2024 MB | `0.10 + 0` | 145.8000 | 23,133.7931 → 23,279.5931 |
| 2024 AB | `0.10 + (91 × 0.09 + 275 × 0.13) / 366` | 320.8397 | 19,786.8010 → 20,107.6407 |

For example, AB 2022 has $145.80 federal plus
`1,458 × (90 × 0.13 + 183 × 0 + 92 × 0.045) / 365 = $63.273205479452` provincial tax.
MB 2024 has $145.80 federal plus `1,458 × 0 = $0` provincial tax for all 366 days.
The BC 2019 sample checks the regional effective date; the QC sample checks the continuing ARTM addition.

The six annual reference files now check all thirteen provincial and regional rates, regional names,
federal excise and tax dollars at 1,000 litres. Expected rates are separately transcribed from the approved
publications, using explicit day counts; no fuel helper or YAML rate supplies the expectation.
Exact dated-list assertions additionally lock BC 2019, NB/NL 2020, AB/ON/NL 2022 and AB 2024 boundaries.
The AB 2023 and MB 2024 rate assertions reject a false restoration during either full-year holiday.
Together with 100 driving cases per jurisdiction/year and the preserved 48 no-fuel-use cases, these cover
every activated scalar, regional and dated-rate path. No new engine rule or program is introduced.

One existing browser assertion required adjustment: `tests/e2e/history.mjs` expected the history tooltip to
say ordinary gasoline taxes start in 2025. It now requires the absence of that partial-coverage warning in
every province and both dollar modes, because fuel covers every installed year. All other coverage checks
remain intact. Missing-fuel and synthetic specimens already remove fuel data explicitly, so
`tests/golden-features.test.ts` and `tests/fuel-2025.test.ts` are unchanged; their inputs, expectations,
assertions and tolerances remain intact.

## Year-diff review

All six requested `npm run year-diff -- <year>` commands pass. The script compares 2019 with its nearest
available year, 2020; every other requested year compares with its preceding year. Reports run chronologically.

| Command year | Comparison | Changed values | Over 15% | Suspicious unchanged | Opted out | Added | Removed | Replaced |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 2019 → 2020 | 254 | 44 | 138 | 4 | 6 | 6 | 11 |
| 2020 | 2019 → 2020 | 254 | 44 | 138 | 4 | 6 | 6 | 11 |
| 2021 | 2020 → 2021 | 313 | 78 | 154 | 4 | 3 | 0 | 6 |
| 2022 | 2021 → 2022 | 310 | 60 | 129 | 4 | 10 | 3 | 6 |
| 2023 | 2022 → 2023 | 375 | 124 | 113 | 4 | 15 | 3 | 5 |
| 2024 | 2023 → 2024 | 442 | 122 | 143 | 4 | 15 | 3 | 2 |

A second temporary script reconstructs the same reports from baseline git objects and asserts exact equality
of **every** non-fuel changed, unchanged and structural report entry, including before/after values and flags.
Thus every suspicious unchanged amount and all pre-existing large/structural flags are inherited unchanged;
they are outside this fuel-only integration. No new suspicious unchanged amount is introduced.
Every new fuel report entry has the following explanation:

- 2019/2020: PE's 0.0968 → 0.0847 reduction is 12.5%, effective January 1, 2020. BC's 2019 TransLink
  schedule becomes the continuing 2020 scalar; NB and NL become dated schedules for their 2020 cuts.
- 2021: NB and NL become full-year scalars at the closing 2020 rates, 0.1087 and 0.145.
- 2022: AB, ON and NL become dated schedules for the published relief and reduction dates above.
- 2023: AB becomes a full-year zero scalar; ON and NL become full-year 0.09 and 0.075 scalars.
- 2024: AB's zero scalar becomes its dated restoration schedule. MB's 0.14 → 0 is the sole new
  over-15% flag, exactly the documented full-year 2024 exemption, a 100% reduction.

The full command outputs accompany the pull request; the compact counts here avoid duplicating unrelated
historical tax tables. No data was changed to suppress inherited year-diff warnings.

## Validation

`fnm exec --using=26 npm ci` and `npm run format` complete successfully.
`fnm exec --using=26 npm run check` passes lint, typechecking, all 4,740 tests, build and browser smoke checks.
The targeted reference, annual golden, feature golden and 2025 fuel tests also pass: 469 tests, zero failures.
The initial sandboxed browser launch was denied by macOS's Chromium process handshake; full validation was
rerun with browser permissions. All six year-diff commands and the independent fixture/data/report audits pass.
The first browser run exposed the obsolete 2025-only history assertion described above; final validation
includes its task-required correction. `git diff --check` passes. No application source changes are needed.
