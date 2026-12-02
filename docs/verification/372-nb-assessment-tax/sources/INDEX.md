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
| [fredericton-2021](fredericton-2021.txt) | City of Fredericton 2021 Annual Budget, property tax rates | https://www.fredericton.ca/sites/default/files/2023-05/budget_book_2021_-_final.pdf | 2026-12-01 | `553d6298d3b06a017a1f1edd6a0c901cacbfe1a1b776eab107af79468f076f1a` |
| [fredericton-2023](fredericton-2023.txt) | City of Fredericton 2023 Annual Budget, property tax rates | https://www.fredericton.ca/sites/default/files/2023-05/2023_annual_budget_book_-_final.pdf | 2026-12-01 | `fd5c564dad16a68628ef5cbdbf6c5d6a09ddcd3d60ebe043368077cd0b76535e` |
| [grand-bay-2019](grand-bay-2019.txt) | Town of Grand Bay-Westfield 2019 Annual Report, property tax rate and user charges | https://grandbaywestfield.ca/wp-content/uploads/2021/04/2019-Annual-Report.pdf | 2026-12-01 | `4cfaa49dbf0d385e6927e062b32f2a6dc7e87530d2dd483d4bb425fff17b41c2` |
| [grand-bay-2020](grand-bay-2020.txt) | Town of Grand Bay-Westfield 2020 Annual Report, Table 4 (property tax rates) | https://grandbaywestfield.ca/wp-content/uploads/2021/03/15.6.1-Annual-Report-2020.pdf | 2026-12-01 | `8cf4958b7f49e59e0509a1fb46ea734facb835daf98f5babceca7e4df5a5eaae` |
| [grand-bay-2022](grand-bay-2022.txt) | Town of Grand Bay-Westfield 2022 Annual Report, property tax rates | https://grandbaywestfield.ca/wp-content/uploads/2021/03/2022-Annual-Report-Final.pdf | 2026-12-01 | `829325e40b7c31aaf13cea5b15000762765a867461744f1b7b3568ca43266b47` |
| [maple-hills-2024](maple-hills-2024.txt) | Maple Hills Rural Community 2024 Annual Report, 2024 tax rates | https://maplehills.ca/images/files/2025-MHRC-Annual-Report-ENG-Web.pdf | 2026-12-01 | `2ac62761b2d898b1a1f56c4d0a2dcdadf7b15d01a973bd36a87568c51950420c` |
| [moncton-budget](moncton-budget.txt) | City of Moncton, Budget Information and tax-rate history | https://www.moncton.ca/en/budget | 2026-12-01 | `311406581f90475512030267b53e7e379cf7abc145520b0ca20139a5eee899d4` |
| [moncton-budget-2024](moncton-budget-2024.txt) | City of Moncton, 2024 operating budget announcement | https://www.moncton.ca/en/news-notices/city-moncton-reduces-tax-rate-addresses-inflationary-pressures | 2026-12-01 | `74445a3542787212dd87106300cc379a9296389962d3d5e038a6871668ac4d04` |
| [nb-real-property-tax-act](nb-real-property-tax-act.txt) | New Brunswick Real Property Tax Act, section 5 | https://laws.gnb.ca/en/pdf/cs/R-2.pdf | 2026-12-01 | `554be8dff228fac399a04975c8f2c49f1e4679ddd265536ffa059a5982135805` |
| [nb-residential-property-tax-relief-act](nb-residential-property-tax-relief-act.txt) | New Brunswick Residential Property Tax Relief Act, section 2.1 | https://laws.gnb.ca/en/pdf/cs/R-10.pdf | 2026-12-01 | `c5b7b6ec8ad0607f251378d655fe07039ea39a9dc4095cfd0a95634b909ec782` |
| [nb-residential-property-tax-relief-regulation](nb-residential-property-tax-relief-regulation.txt) | New Brunswick Regulation 84-191 under the Residential Property Tax Relief Act, section 6 | https://laws.gnb.ca/en/pdf/cr/84-191.pdf | 2026-12-01 | `e0c73b18b6ddae72edf4fff6ed6c2713a4ad4f5980b8ef67277e33afd7d9e075` |
| [snb-2019-annual-report](snb-2019-annual-report.txt) | Service New Brunswick Annual Report 2019–2020, Property Assessment Services | https://www.legnb.ca/content/house_business/60/1/tabled_documents/11/SNB-AR2019-2020.pdf | 2026-12-01 | `2abc5b51ccd9d3c174d8b77e17ff7dffa213fdf28c84c54c858c54b24e468efa` |
| [snb-2020-annual-report](snb-2020-annual-report.txt) | Service New Brunswick Annual Report 2020–2021, Property Assessment Services | https://www.gnb.ca/content/dam/snb/publications/2020-2021-annual-report.pdf | 2026-12-01 | `da4950daad903fd0031d6f195a6dc0c983a70bccc16c871bd2ee26a57246f863` |
| [snb-2021-annual-report](snb-2021-annual-report.txt) | Service New Brunswick Annual Report 2021–2022, Property Assessment Services | https://legnb.ca/content/house_business/60/2/tabled_documents/2021-2022%20SNB%20EN.pdf | 2026-12-01 | `13a717119dfac0ff5e38d14f90cdd204b54941f196deabe24a9766c60b75c2d0` |
| [snb-2022-annual-report](snb-2022-annual-report.txt) | Service New Brunswick Annual Report 2022–2023, Property Assessment Services | https://www.gnb.ca/content/dam/snb/publications/annual-report-2022-2023.pdf | 2026-12-01 | `56a6a5da82bc90e280bdf9d1c09acd8cbe24153b47fb93e4f96acdb5c31b4c14` |
| [snb-2023-annual-report](snb-2023-annual-report.txt) | Service New Brunswick Annual Report 2023–2024, Property Assessment Services | https://www.gnb.ca/content/dam/snb/publications/2023-2024-annual-report.pdf | 2026-12-01 | `ddb10c04a24f327347d0f2ce203dcb3e5e9e9619d72667759d30f68810103c85` |
| [snb-2024-annual-report](snb-2024-annual-report.txt) | Service New Brunswick Annual Report 2024–2025, Property Assessment Services | https://www.gnb.ca/content/dam/snb/publications/annual-report-2024-2025.pdf | 2026-12-01 | `662da86109a795222fc67cfe735fc9ce7ca9b300453e0cacbc0ce1cc74ef0cd6` |
| [snb-assessment-methodology](snb-assessment-methodology.txt) | Service New Brunswick, Evaluation of Property Tax Assessment Methodology, page 18 | https://www2.snb.ca/content/dam/snb/assessment/evaluation-property-tax-assessment-methodology-nb.pdf | 2026-12-01 | `a06d332d37d0390cb24d8a4a93575e57ad78fe093c837a48b5da092ba2a8ae68` |
