# 2021 source extracts

T4114-21 was retrieved from the official Publications Canada archive using its catalogue referral header.
The original CRA link is retired. Vancouver and Yukon Hansard caches explicitly identify manual web extracts;
Iqaluit appends a manual transcription of its scanned schedule to the hashed official PDF extract.
Only recurring modeled programs are included; extraordinary cost-of-living and COVID payments are excluded.
Carbon measures are handled separately by issue #29.

The provincial comparison against 2022 flags the 2022 NL bracket
expansion, Ontario's LIFT taper falling from 10% to 5%, and PEI's non-eligible dividend credit falling from
1.96% to 1.30%. NL's eligible dividend credit also rises from 5.4% to 6.3%; the adjacent years' official forms
confirm each change. Program changes reflect BC's later
temporary enhancement, Manitoba's 2021 rent-share rule and Nova Scotia's unequal 2021 child amounts.
Calgary's 2021 property estimate uses the annual report's rounded mill rates; the 2022 source is more precise.

Unchanged figures are intentional: Alberta child benefits; Manitoba spouse amount; NB child and HST credits;
NL child and income-supplement thresholds; NS brackets, personal/spouse/child amounts, low-income reduction
and affordable-living credit; NT and NU child benefits; Ontario's upper brackets and health premium;
PEI brackets, child amount, regular sales credit, low-income credit amounts and surtax threshold;
Quebec work-premium earnings exclusions; and Yukon's upper bracket and child benefit. The cited annual forms,
benefit guide and unchanged statutory provisions support these values, rather than assumed annual inflation.

All 13 provincial files validate against the 2021 rule branch schema. Formatting, lint and typecheck pass.
The collector's full check stops at tests because federal files and golden results for its stacked 2021–2023
data are intentionally supplied by the federal integrator. Full-year checks and reference tests remain there.

Text extracts of official publications used for the 2021 data, made with
`npm run fetch-source -- <year> <url> [<name>]`. A data collector and the reviewer read the same text, and a
reviewer can check figures without opening PDFs. Each `.txt` file starts with the URL, the date fetched and the
SHA-256 of the original file. For a PDF or text file, download it again and compare the hash to confirm it
hasn't changed. Web pages embed per-request tracking code, so their hash differs on every fetch: refetch with
`--force` and compare the text with `git diff` instead.

The originals aren't kept in the repo, only the text, up to 250 KB per extract (for a larger PDF, `--pages`
keeps the pages the data uses). Nothing under `docs/` is imported by `src/`, so the build never bundles these.

| Name | Title | URL | Fetched | SHA-256 of the original |
|---|---|---|---|---|
| [310-bc-hog-amendment-act](310-bc-hog-amendment-act.txt) | Bill 6 – 2021: Home Owner Grant Amendment Act, 2021 | https://www.bclaws.gov.bc.ca/civix/document/id/bills/billsprevious/1st42nd:gov06-3 | 2026-11-28 | `0971e10a16c89d91e0bab26d3dc58c772f9fe193b5b4e98f0c5beee63758faf4` |
| [310-bc-hog-july-amendment](310-bc-hog-july-amendment.txt) | Vol. 64, No. 14 – B.C. Reg. 197/2021 | https://www.bclaws.gov.bc.ca/civix/document/id/lc/bcgaz2/v64n14_197-2021 | 2026-11-28 | `bc25883db69b8d3589f6a48e4c6e31044f3806e4dd66feb8bf98c6a0f007ba11` |
| [310-bc-hog-regulation-february](310-bc-hog-regulation-february.txt) | Home Owner Grant Regulation - 100_2002 - 2021-02-15 | https://www.bclaws.gov.bc.ca/civix/document/id/crbc/crbc/100_2002_pit_2021_02_15 | 2026-11-28 | `2c5b9634ec87b1b7936aaa24ec317d5d6f36e6d3bcc8b9356caed2077f60210b` |
| [310-bc-hog-regulation-january](310-bc-hog-regulation-january.txt) | Home Owner Grant Regulation - 100_2002 - 2021-01-01 | https://www.bclaws.gov.bc.ca/civix/document/id/crbc/crbc/100_2002_pit_2021_01_01 | 2026-11-28 | `f5c02cbfbb0a727519c58d1e40ee7532e3fb95bc6c7b9e9d510a07cc9cf5db53` |
| [310-bc-hog-regulation-july](310-bc-hog-regulation-july.txt) | Home Owner Grant Regulation - 100_2002 - 2021-07-15 | https://www.bclaws.gov.bc.ca/civix/document/id/crbc/crbc/100_2002_pit_2021_07_15 | 2026-11-28 | `352ae702c1b387d4b55c5fad8c265c2482546dd9baae5b69ff92296ce462f10f` |
| [310-bc-hog-release](310-bc-hog-release.txt) | BC Gov News | https://news.gov.bc.ca/releases/2021FIN0001-000002 | 2026-11-28 | `7f60be2a74100283327943f8d896ec9be822f97a6b219f82ecd7ff5f9464bb36` |
