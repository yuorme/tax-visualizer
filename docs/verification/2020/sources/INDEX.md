# 2020 source extracts

T4114-20 was retrieved from the official Publications Canada archive using its catalogue referral header.
Alberta Budget 2020 and enacted section 30.2 confirm the $24467 ACFB threshold; T4114-20 prints $26769 in error.
Only recurring modeled programs are included; extraordinary cost-of-living and COVID payments are excluded.
Carbon measures are handled separately by issue #29.
Vancouver and Yukon Hansard caches explicitly identify manual web extracts.

## Provincial year-diff audit: 2020 against 2021

All 13 files validate against the 2021 Manitoba/Nova Scotia rules and 2020 B.C. transition rules.
The provincial comparison reports nine large changes and two structural changes, explained below.
The complete federal/provincial year-diff and integrated verification are recorded in the data PR;
independent fixture arithmetic is documented in `../../2020-golden-cases.md`.

Unchanged values were checked against the cached annual forms and benefit publications:

- Alberta brackets, personal amounts and ACFB amounts were frozen; Manitoba spouse amount stays $9134.
- New Brunswick child, working-income and HST credits retain the published fixed amounts and thresholds.
- Newfoundland child threshold and income supplement remain the statutory fixed amounts.
- Nova Scotia brackets, personal/spouse/child amounts, low-income reduction, child benefit and affordable
  living credit are unchanged in these two years, as confirmed by the annual forms and 2020 child regulation.
- Northwest Territories child age-group tables and taper, Nunavut child amount/benefit, and Yukon child
  benefit remain fixed. Yukon upper bracket stays $500000.
- Ontario upper brackets, LIFT and health-premium bands are not indexed; the annual forms confirm them.
- PEI brackets, reduction amounts, child amount, sales credit and surtax threshold remain fixed.
- Quebec work-premium employment exclusions stay $2400/$3600; other parameters were updated annually.

The nine large changes are published dividend-credit changes in AB/PE/QC/SK/YT and Manitoba introducing
its 25% school rebate in 2021 while reducing the education/renter caps from $700 to $525 and rent share
from 20% to 15%. The B.C. replacement reflects its October 2020 transition from an under-six benefit to
child opportunity benefit; 2021 uses the latter all year. Saskatchewan adds an estimated flag in 2021
because that later year was derived by indexation; the 2020 frozen values are published directly.

Estimates are explicit in YAML: annualized rounded monthly child payments (ON/NL/NU); assumed unchanged
Nunavut taper from the commissioned report; rounded Calgary mill rates; Winnipeg assessment and school
share; Saskatoon assessment portions/factors; Montreal Ville-Marie borough proxy excluding school tax;
and Iqaluit assessed-value-to-home-value assumption. Municipal calculations are given in file comments.
Montreal and Vancouver caches honestly mark manual web extracts because direct PDF retrieval was denied.
Iqaluit uses a visually checked manual transcription of its scanned bylaw with the original PDF hash.

Text extracts of official publications used for the 2020 data, made with
`npm run fetch-source -- <year> <url> [<name>]`. A data collector and the reviewer read the same text, and a
reviewer can check figures without opening PDFs. Each `.txt` file starts with the URL, the date fetched and the
SHA-256 of the original file. For a PDF or text file, download it again and compare the hash to confirm it
hasn't changed. Web pages embed per-request tracking code, so their hash differs on every fetch: refetch with
`--force` and compare the text with `git diff` instead.

The originals aren't kept in the repo, only the text, up to 250 KB per extract (for a larger PDF, `--pages`
keeps the pages the data uses). Nothing under `docs/` is imported by `src/`, so the build never bundles these.

| Name | Title | URL | Fetched | SHA-256 of the original |
|---|---|---|---|---|
| [310-bc-hog-regulation](310-bc-hog-regulation.txt) | Home Owner Grant Regulation - 100_2002 - 2020-01-01 | https://www.bclaws.gov.bc.ca/civix/document/id/crbc/crbc/100_2002_pit_2020_01_01 | 2026-11-28 | `baa04a5e00a17f4a82755e2bd1d5208b4b81192b6abb4c5727e6d4ae0340bdd1` |
| [310-bc-hog-release](310-bc-hog-release.txt) | BC Gov News | https://news.gov.bc.ca/releases/2019FIN0133-002479 | 2026-11-28 | `2476c6c7bced75851ad6ca544fd1208abf5a062ecc69663613a6daaba2419161` |
