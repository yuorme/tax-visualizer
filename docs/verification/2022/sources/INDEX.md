# 2022 source extracts

CRA T4114-22 now uses the official publications archive; its download required the catalogue Referer header.
The earlier CCH copy remains as audit evidence. RC4210-22 uses the official CRA-authored guide archived by
DT Tax after the original CRA URL returned 404. The cache preserves its retrieval URL and original hash.

Calgary and Vancouver property-tax tables and the Yukon Hansard extract were read through the web browsing
tool after direct downloads returned HTTP 403. Their caches explicitly identify manual transcriptions and
unavailable binary hashes. Scanned Iqaluit and Charlottetown tables were visually transcribed from downloaded
official PDFs; those caches retain the hashes of the original files.

Text extracts of official publications used for the 2022 data, made with
`npm run fetch-source -- <year> <url> [<name>]`. A data collector and the reviewer read the same text, and a
reviewer can check figures without opening PDFs. Each `.txt` file starts with the URL, the date fetched and the
SHA-256 of the original file. For a PDF or text file, download it again and compare the hash to confirm it
hasn't changed. Web pages embed per-request tracking code, so their hash differs on every fetch: refetch with
`--force` and compare the text with `git diff` instead.

The originals aren't kept in the repo, only the text, up to 250 KB per extract (for a larger PDF, `--pages`
keeps the pages the data uses). Nothing under `docs/` is imported by `src/`, so the build never bundles these.

| Name | Title | URL | Fetched | SHA-256 of the original |
|---|---|---|---|---|
| [310-bc-hog-act](310-bc-hog-act.txt) | Home Owner Grant Act | https://www.bclaws.gov.bc.ca/civix/document/id/consol40/consol40/00_96194_01 | 2026-11-28 | `e9b542d7c89a7dff09022eac5315cb2df89b9c2504777a5c2a8bcd122e1fb6a2` |
| [310-bc-hog-regulation](310-bc-hog-regulation.txt) | Home Owner Grant Regulation - 100_2002 - 2022-01-01 | https://www.bclaws.gov.bc.ca/civix/document/id/crbc/crbc/100_2002_pit_2022_01_01 | 2026-11-28 | `ca0a69fd12b4af5b27979bb96d9bea6076b5914440c6ec1be080465fa0eb5598` |
| [310-bc-hog-release](310-bc-hog-release.txt) | BC Gov News | https://news.gov.bc.ca/releases/2022FIN0001-000004 | 2026-11-28 | `c45315849930f55cec591292b637c79ceef8f84e0dfe1c7994e98a8f15bb21f2` |
