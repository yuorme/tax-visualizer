# 2024 source extracts

Vancouver is a documented exception: direct downloads returned HTTP 403. Its manual extract records the
official page's 2024 figures retrieved with the web browsing tool; no original-file hash is claimed.
The scanned Iqaluit bylaw includes a clearly labeled manual transcription alongside its original-file hash.

Text extracts of official publications used for the 2024 data, made with
`npm run fetch-source -- <year> <url> [<name>]`. A data collector and the reviewer read the same text, and a
reviewer can check figures without opening PDFs. Each `.txt` file starts with the URL, the date fetched and the
SHA-256 of the original file. For a PDF or text file, download it again and compare the hash to confirm it
hasn't changed. Web pages embed per-request tracking code, so their hash differs on every fetch: refetch with
`--force` and compare the text with `git diff` instead.

The originals aren't kept in the repo, only the text, up to 250 KB per extract (for a larger PDF, `--pages`
keeps the pages the data uses). Nothing under `docs/` is imported by `src/`, so the build never bundles these.

| Name | Title | URL | Fetched | SHA-256 of the original |
|---|---|---|---|---|
| [310-bc-hog-2025-continuity](310-bc-hog-2025-continuity.txt) | BC Gov News | https://news.gov.bc.ca/releases/2024FIN0056-001688 | 2026-11-28 | `810e0f820300e36be4630369ed11749010036610764679ac5faa38244cdd80f6` |
| [310-bc-hog-regulation](310-bc-hog-regulation.txt) | Home Owner Grant Regulation | https://www.bclaws.gov.bc.ca/civix/document/id/loo110/loo110/100_2002 | 2026-11-28 | `a247ac3c2104e544dadc0128118585fb5283c0425ed4c7cccb5ac2240ac6cdd5` |
| [310-bc-hog-release](310-bc-hog-release.txt) | BC Gov News | https://news.gov.bc.ca/releases/2023FIN0075-002026 | 2026-11-28 | `f35b20f01b83c659acf26e9508cabb8906a098346bc2def45321b06f1802bd5b` |
