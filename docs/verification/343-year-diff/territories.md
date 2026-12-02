# 2025–2026 year-diff verification for YT, NT and NU (#343)

Data collector is Codex Sol (`gpt-6.2-sol`) at `xhigh` effort.

The baseline at `0ecbe45` reports 14 unchanged territorial values in 11 grouped rows, one large change and five
structural changes. The rerun reports two unchanged values, the confirmed large change and five structural
changes. The new annotations cover 12 distinct unchanged values and appear in both years' files.
The six parsed YAML files match the baseline after excluding source lists, so the audit has no effect on
calculated results.

| File | Values annotated | Corrections | Open flags |
| --- | ---: | ---: | ---: |
| 2025 YT | 6 | 0 | 0 |
| 2026 YT | 6 | 0 | 0 |
| 2025 NT | 4 | 0 | 0 |
| 2026 NT | 4 | 0 | 0 |
| 2025 NU | 2 | 0 | 3 |
| 2026 NU | 2 | 0 | 2 |

## Yukon

- The $500,000 top-bracket cutoff comes from the federal small-business limit under s. 125(2), incorporated by
  Yukon Income Tax Act s. 6(2)(b). A comment marks that single cutoff because the lower three track the indexed
  federal thresholds. [Yukon Income Tax Act][yt-act], [federal business limit][federal-business].
- Ordinary home owners receive half the tax up to $450. For tax under $200, the grant leaves at least $100
  payable. The senior grant is three-quarters of the tax up to $500. These four dollar amounts are set by
  ss. 2(2)–(3). [Home Owners Grant Act][yt-hog].
- Section 6(26) uses the federal pension amount. Federal s. 118(3) fixes the $2,000 cap and s. 117.1(2)
  excludes it from annual adjustment. [Yukon Income Tax Act][yt-act], [federal pension cap][federal-pension],
  [federal indexation list][federal-indexation].
- The 2026 `carbon` removal is correct. The federal fuel charge ceased on April 1, 2025 and Yukon's last
  scheduled household rebate was issued April 4, 2025. [Finance Canada][fuel-charge], [Yukon Finance][yt-carbon].

## Northwest Territories

- Yellowknife By-law 4207, s. 8 caps the municipal half of senior property relief at $1,000. Section 3(1) of the
  territorial Act authorizes an equal GNWT payment, hence the fixed matching factor of 1. Both annual guides
  describe the combined relief. [By-law 4207][nt-bylaw], [territorial Act][nt-relief],
  [2025 guide][nt-guide-25], [2026 guide][nt-guide-26].
- The $1,000 pension amount cap is fixed by s. 2.21(1)(b)(i), outside the annual adjustment list in s. 2.13.
  The Amount of Benefit Regulations, s. 1 sets the senior supplement at $196 monthly.
  [NWT Income Tax Act][nt-act], [Amount of Benefit Regulations][nt-reg].
- The 2026 `carbon` removal is correct. At-source rebates eliminated the household charge on April 1, 2025.
  The final scheduled Cost of Living Offset was in April 2025. Large emitters follow separate rules.
  [GNWT announcement][nt-carbon].

## Nunavut

- The $1,200 amount for each qualifying child under six is set by s. 2.211(1)(b). Section 2.13(1) excludes it
  from annual adjustment. Section 2.21(1) uses the federal $2,000 pension cap, which is also outside annual
  adjustment. [Nunavut Income Tax Act][nu-act], [federal pension cap][federal-pension],
  [federal indexation list][federal-indexation].
- The `claimants.childAmount.estimated` addition is valid. Sections 2.211(2) and 2.3(1) establish the
  lower-income claimant and transfer of unused credit. Section 2.211(2) also permits one spouse to renounce
  the claim on equal incomes. The model uses the 2025 Schedule NU(S2) calculation provisionally for 2026
  pending the 2026 filing form. [Nunavut Income Tax Act][nu-act], [2025 filing guide][nu-guide],
  [claimant verification][claimants].
- The annual child benefit rose from $348 to $696 per child (+100%), which is $29 to $58 monthly. The CRA
  guides confirm both schedules. Bill 4 took effect on July 1, 2026. The Assembly confirmed the first higher
  payment was scheduled for September, retroactive to July. [T4114-25][cb25], [T4114-26][cb26],
  [Bill 4][nu-bill], [June 11 Hansard][nu-hansard].
- The 2026 `carbon` removal is correct. The federal fuel charge ceased April 1, 2025 and the final
  scheduled Nunavut Carbon Credit was issued that April. [Finance Canada][fuel-charge],
  [2025 filing guide][nu-guide].

### Still flagged

- The $22,065 child-benefit threshold is correct for both benefit years. Bill 4 introduces full CPI
  indexation for base taxation years after 2025, starting with the July 2027 benefit year (2026 base year).
  The threshold remains flagged as it did in #77. [T4114-25][cb25], [T4114-26][cb26], [Bill 4][nu-bill].
- The $300 monthly senior supplement is supported by Family Services and the 2023–24 annual report. The
  policy in effect for both years points to the Amount of Benefit Regulations, which still publish $200.
  The legal instrument establishing $300 and its indexation treatment remains unverified.
  [Program page][nu-supp], [annual report][nu-report], [policy][nu-policy], [regulation][nu-reg].
- The 2025 `childBenefit.estimated` marker and `rateSource` text attribute the 3% one-child and 5%
  multi-child taper to 2026 Bill 4. The pre-amendment Act s. 3.2(2)(b) already sets both rates. Replacing
  the source text and removing the estimate marker left the amounts intact but failed the exact footer
  assertion in `tests/notes.test.ts` line 306. The assertion is outside this split audit's file ownership,
  so both metadata fields stay in place for the follow-up. The 2025 model excludes the territorial workers'
  supplement under the existing scope decision. Bill 4 ended that supplement for July 2026.
  [Nunavut Income Tax Act][nu-act], [Bill 4][nu-bill], [scope][scope].

## Source cache handoff

Existing caches are linked where available. The Yukon Income Tax Act was readable online, but direct downloads
of the PDF with `fetch-source` and curl returned HTTP 403 on December 1, 2026. The Nunavut official consolidation
was downloaded with curl and processed with the repository's `fetch-source` extract helpers.

| Index year | Name | Title | URL | Fetched | SHA-256 of the original |
| --- | --- | --- | --- | --- | --- |
| 2025 | [343-nu-consumer-carbon-end](../2025/sources/343-nu-consumer-carbon-end.txt) | Finance Canada, removal of the consumer carbon price, April 1, 2025 | https://www.canada.ca/en/department-finance/news/2025/03/removing-the-consumer-carbon-price-effective-april-1-2025.html | 2026-12-01 | `97d5177983b05b1b8cd28ff94b7a8edd3296df3b6ba5553e1c0216e075eb0075` |
| 2025 | [343-nu-income-tax-act](../2025/sources/343-nu-income-tax-act.txt) | Nunavut Income Tax Act, official consolidation to September 18, 2025 | https://www.nunavutlegislation.ca/en/file-download/download/public/9014 | 2026-12-01 | `3a5f5568f03357345f8f40267aa26e2ceaeab190d5cf6df058270fe4eca5b95d` |
| 2026 | [343-nt-income-tax-act](../2026/sources/343-nt-income-tax-act.txt) | Northwest Territories Income Tax Act, ss. 2.13 and 2.21 | https://gnwt.ca/sites/default/files/legacy_justice/files/legislation/income-tax/income-tax.a.pdf | 2026-12-01 | `9dc92c5f2d74fc0ac7f95f4c8dcf9c3b27035fd9506b15337dc9288e916a5aba` |
| 2026 | [343-nu-bill-4-hansard](../2026/sources/343-nu-bill-4-hansard.txt) | Nunavut Assembly, June 11, 2026 Hansard (Bill 4 and assent) | https://www.assembly.nu.ca/sites/default/files/2026-06/20260611_Blues_English.pdf | 2026-12-01 | `96e2c4e634f12f55d5d295f39d8ee12d294118aff1079fcb58477c2825d09980` |
| 2026 | [343-yt-federal-business-limit](../2026/sources/343-yt-federal-business-limit.txt) | Federal Income Tax Act, s. 125 (business limit) | https://laws-lois.justice.gc.ca/eng/acts/I-3.3/section-125.html | 2026-12-01 | `b269fcaa0d3e7ae177a2aa1037d5ee75ceea0463a19012c405314fad532a0e02` |
| 2026 | [343-yt-federal-indexation](../2026/sources/343-yt-federal-indexation.txt) | Federal Income Tax Act, s. 117.1 (annual indexation list) | https://laws-lois.justice.gc.ca/eng/acts/I-3.3/section-117.1.html | 2026-12-01 | `ed8c6391a9472a97f22fd6fb8cee2ca974d802ebad155ec8ae9b2132715c5d22` |
| 2026 | [343-yt-federal-pension-cap](../2026/sources/343-yt-federal-pension-cap.txt) | Federal Income Tax Act, s. 118 (pension amount) | https://laws-lois.justice.gc.ca/eng/acts/I-3.3/section-118.html | 2026-12-01 | `aa3d0b95e6e1341e70dacd275e8fe8d3b8d9ae5c13bfc55933eaa92a41c44cd0` |

[yt-act]: https://laws.yukon.ca/cms/images/LEGISLATION/PRINCIPAL/2002/2002-0118/2002-0118.pdf
[federal-business]: ../2026/sources/343-yt-federal-business-limit.txt
[federal-pension]: ../2026/sources/343-yt-federal-pension-cap.txt
[federal-indexation]: ../2026/sources/343-yt-federal-indexation.txt
[yt-hog]: ../2019/sources/310-yt-hog-act.txt
[fuel-charge]: ../2025/sources/343-nu-consumer-carbon-end.txt
[yt-carbon]: ../2025/sources/carbon-regional-2025-yt-rebates.txt
[nt-bylaw]: ../22-property-tax-relief/sources/territories-nt-bylaw4207.txt
[nt-relief]: ../22-property-tax-relief/sources/territories-nt-act.txt
[nt-guide-25]: ../22-property-tax-relief/sources/territories-nt-guide-2025.txt
[nt-guide-26]: ../22-property-tax-relief/sources/territories-nt-guide-2026.txt
[nt-act]: ../2026/sources/343-nt-income-tax-act.txt
[nt-reg]: ../21-provincial-supplements/sources/territories-nt-regulation.txt
[nt-carbon]: ../2025/sources/carbon-regional-2025-nt-end.txt
[nu-act]: ../2025/sources/343-nu-income-tax-act.txt
[nu-guide]: ../2025/sources/nu-guide-2025.txt
[claimants]: ../92-claimant-rules.md
[scope]: ../../SCOPE.md
[cb25]: ../2025/sources/t4114-25.txt
[cb26]: ../2026/sources/t4114-26.txt
[nu-bill]: ../2026/sources/77-nu-bill-4.txt
[nu-hansard]: ../2026/sources/343-nu-bill-4-hansard.txt
[nu-supp]: ../2024/sources/196-nu-scsb-program.txt
[nu-report]: ../21-provincial-supplements/sources/territories-phase2-nu-report-2024.txt
[nu-policy]: https://www.gov.nu.ca/sites/default/files/policies-legislations/2024-01/Grants%20and%20Contributions%20Policy%200823%200327.pdf
[nu-reg]: ../21-provincial-supplements/sources/territories-nu-regulation.txt
