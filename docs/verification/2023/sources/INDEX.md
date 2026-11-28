# 2023 source extracts

Vancouver is a documented manual-extract exception: direct download returned HTTP 403. Its official
report was read with the web browsing tool; no original-file hash is claimed.

Text extracts of official publications used for the 2023 data, made with
`npm run fetch-source -- <year> <url> [<name>]`. A data collector and the reviewer read the same text, and a
reviewer can check figures without opening PDFs. Each `.txt` file starts with the URL, the date fetched and the
SHA-256 of the original file. For a PDF or text file, download it again and compare the hash to confirm it
hasn't changed. Web pages embed per-request tracking code, so their hash differs on every fetch: refetch with
`--force` and compare the text with `git diff` instead.

The originals aren't kept in the repo, only the text, up to 250 KB per extract (for a larger PDF, `--pages`
keeps the pages the data uses). Nothing under `docs/` is imported by `src/`, so the build never bundles these.

| Name | Title | URL | Fetched | SHA-256 of the original |
|---|---|---|---|---|
| [310-mb-budget](310-mb-budget.txt) | BULLETIN NO | https://www.gov.mb.ca/finance/taxation/pubs/bulletins/2023budget.pdf | 2026-11-28 | `27734b336c97534de76de91f011c206d47c30c153c8a488d998308c7933be25c` |
