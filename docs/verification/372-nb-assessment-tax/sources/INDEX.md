# Issue 372 source extracts

Text extracts of official publications used for the 2019–2024 Moncton property-tax correction, made with
`npm run fetch-source -- <year> <url> [<name>]`. A data collector and the reviewer read the same text, and a
reviewer can check figures without opening PDFs. Each `.txt` file starts with the URL, the date fetched and the
SHA-256 of the original file. For a PDF or text file, download it again and compare the hash to confirm it
hasn't changed. Web pages embed per-request tracking code, so their hash differs on every fetch: refetch with
`--force` and compare the text with `git diff` instead.

The originals aren't kept in the repo, only the text, up to 250 KB per extract (for a larger PDF, `--pages`
keeps the pages the data uses). Nothing under `docs/` is imported by `src/`, so the build never bundles these.

| Name | Title | URL | Fetched | SHA-256 of the original |
|---|---|---|---|---|
| [moncton-budget](moncton-budget.txt) | City of Moncton, Budget Information and tax-rate history | https://www.moncton.ca/en/budget | 2026-12-01 | `311406581f90475512030267b53e7e379cf7abc145520b0ca20139a5eee899d4` |
| [moncton-budget-2024](moncton-budget-2024.txt) | City of Moncton, 2024 operating budget announcement | https://www.moncton.ca/en/news-notices/city-moncton-reduces-tax-rate-addresses-inflationary-pressures | 2026-12-01 | `74445a3542787212dd87106300cc379a9296389962d3d5e038a6871668ac4d04` |
| [nb-real-property-tax-act](nb-real-property-tax-act.txt) | New Brunswick Real Property Tax Act, section 5 | https://laws.gnb.ca/en/pdf/cs/R-2.pdf | 2026-12-01 | `554be8dff228fac399a04975c8f2c49f1e4679ddd265536ffa059a5982135805` |
| [nb-residential-property-tax-relief-act](nb-residential-property-tax-relief-act.txt) | New Brunswick Residential Property Tax Relief Act, section 2.1 | https://laws.gnb.ca/en/pdf/cs/R-10.pdf | 2026-12-01 | `c5b7b6ec8ad0607f251378d655fe07039ea39a9dc4095cfd0a95634b909ec782` |
| [nb-residential-property-tax-relief-regulation](nb-residential-property-tax-relief-regulation.txt) | New Brunswick Regulation 84-191 under the Residential Property Tax Relief Act, section 6 | https://laws.gnb.ca/en/pdf/cr/84-191.pdf | 2026-12-01 | `e0c73b18b6ddae72edf4fff6ed6c2713a4ad4f5980b8ef67277e33afd7d9e075` |
| [snb-assessment-methodology](snb-assessment-methodology.txt) | Service New Brunswick, Evaluation of Property Tax Assessment Methodology, page 18 | https://www2.snb.ca/content/dam/snb/assessment/evaluation-property-tax-assessment-methodology-nb.pdf | 2026-12-01 | `a06d332d37d0390cb24d8a4a93575e57ad78fe093c837a48b5da092ba2a8ae68` |
