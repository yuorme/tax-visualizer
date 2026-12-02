# Ontario and Quebec 2025–2026 year-diff verification (#343)

Data collector Codex Sol (`gpt-6.2-sol`), effort `xhigh`. Audited December 1, 2026 on #388 commit `0ecbe45`.

`npm run year-diff -- 2025 2026` initially flagged 19 unchanged Ontario amounts and eight unchanged Quebec
amounts. Both years now cite the fixed amounts. Counts are distinct parameter paths per YAML file. The comparison
pairs the years, so the annotated paths across four files account for 27 unchanged flags.

| Tax data file | Explained by comment | Corrected | Still open |
| --- | ---: | ---: | ---: |
| `2025/provinces/ON.yaml` | 19 | 0 | 0 |
| `2026/provinces/ON.yaml` | 19 | 0 | 0 |
| `2025/provinces/QC.yaml` | 8 | 0 | 0 |
| `2026/provinces/QC.yaml` | 8 | 0 | 0 |

The rerun reports zero suspiciously unchanged amounts for either province. The six large or structural rows
remain visible and are verified below. No calculation parameters changed. All 12,728 tests passed, including
the locked results for both years.

## Ontario fixed amounts

- **Income tax brackets (2).** Taxation Act, 2007 s. 6(1) sets the $150,000 and $220,000 limits. Section 23(1),
  paras. 1–1.1 indexes the lower limits and excludes the top two. The comments apply to just those two rows.
  `bracketsFrozenSince` covers every bracket limit and would suppress future checks of the indexed lower limits.
  [Taxation Amendment Act, 2014, ss. 2–3](../2026/sources/343-on-bracket-indexation.txt),
  [CRA 2026 payroll tables](https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4032-payroll-deductions-tables/t4032on-jan/t4032on-january-general-information.html).
- **Senior homeowners' property tax grant (6).** Section 104.1(3) fixes the $500 cap and reduction thresholds of
  $35,000 and $45,000. Sections 104.1(7)–(8) fix the payable minimum at $25 and extinguish an unrounded grant
  of $0.50 or less. For either household type, `500 − 0.0333 × 15,000 = 0.50` gives the outer cutoffs of
  $50,000 and $60,000, as the CRA confirms. A smaller property tax bill can exhaust the grant earlier.
  [Taxation Act, 2007](../2026/sources/317-oshptg-statute.txt),
  [CRA grant questions and answers](../2026/sources/seniors-on-property.txt).
- **Toronto property tax increase cancellation (2).** Toronto Municipal Code § 767-5.4 A, eligible property
  (1)(d), sets the $975,000 assessment ceiling. The 2026 budget implementation report holds that ceiling until
  the next reassessment. Section 767-5.4 B(1) fixes the $10 minimum cancellation.
  [Municipal Code](../22-property-tax-relief/sources/gap-municipal-toronto-code767.txt),
  [2026 budget report](../22-property-tax-relief/sources/gap-municipal-toronto-budget-implementation-2026.txt).
- **Ontario CARE (7).** Taxation Act, 2007 s. 103.0.2(3) specifies the $20,000, $40,000 and $60,000 band
  boundaries and the respective $2,500, $5,000 and $3,600 income steps. Above $60,000 the credit loses two
  percentage points per step or partial step. At $150,000 the rate is `51% − 25 × 2% = 1%`, and it reaches
  zero immediately above that. The published 2025 table confirms the $150,000 upper boundary.
  [Taxation Act amendment](../2026/sources/ontario-care-legislation.txt),
  [Ontario CARE schedule](../2025/sources/ontario-care.txt).
- **Ontario GAINS (2).** Ontario Guaranteed Annual Income Act s. 2(4)(a)–(c) fixes the $24 single and $48
  couple income steps. Section 2(4.1) specifies a $0.50 reduction per full step from July 2024 onward.
  The s. 1.1 cost-of-living adjustment applies to the monthly maximum.
  [GAINS statute](../2026/sources/343-on-gains-indexation.txt),
  [Ontario quarterly tables and verification](../21-provincial-supplements.md#ontario).

## Ontario large and structural changes

- **Toronto first-time increase rate, 6.9% to 2.2% (−68.1%).** The 2025 budget combines a 5.4% operating
  increase and a 1.5% City Building Fund increase. The 2026 budget combines 0.7% and 1.5%. Using the 2026
  budget's $4,252 bill, `4,252 × 0.022 / 1.022 = $91.53` to the cent, matching the budget's example.
  [2025 budget](../22-property-tax-relief/sources/on-toronto-2025.txt),
  [2026 budget](../22-property-tax-relief/sources/on-toronto-2026.txt).
- **`childcareCredit.estimated: true` added.** The 2026 budget confirms CARE continues, and the statute fixes
  the formula above. The CRA's ON479-A catalogue still lists the 2025 form as of December 1. The metadata
  flags the continued filing treatment pending release of the 2026 form. The CRA catalogue was readable via
  the web index, while direct `fetch-source` returned HTTP 404.
  [Ontario Budget 2026](../2026/sources/ontario-care-budget.txt),
  [CRA ON479-A catalogue](https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/5006-tca.html).
- **`carbon` removed.** CRA's rates confirm Ontario's $0.1761/L January–March 2025 gasoline charge and zero
  from April 1. The adult rebate was $140 in January and $151 in April, with the corresponding spouse and
  child amounts in the CRA tables. The $58.86 heating estimate uses the pre-April gas rate and an exemption
  for heating oil. CRA identifies April 2025 as the final quarterly payment, so neither federal charge nor
  a scheduled rebate carries into 2026.
  [Fuel charge rates](../2025/sources/carbon-federal-rates.txt),
  [Ontario January amounts](../2025/sources/carbon-federal-2024-rebates.txt),
  [Ontario April amounts](../2025/sources/carbon-federal-rebates.txt),
  [Final payment](../2025/sources/343-on-carbon-end.txt), [Heating derivation](../carbon-heating.md).

## Quebec fixed amounts

- **Health Services Fund (2).** The Act respecting the Régie de l’assurance maladie du Québec s. 34.1.6 fixes
  the $150 first-band cap and $1,000 overall cap. Section 34.1.6.1 indexes the two income thresholds. Finances
  Québec verifies the fixed caps, $150 second-band base, and 2026 indexed thresholds of $18,500 and $64,355.
  [Statute](https://www.legisquebec.gouv.qc.ca/fr/pdf/lc/R-5%20.pdf#page=50),
  [Indexation amendment](../2026/sources/343-qc-hsf-indexation.txt),
  [2025 Schedule F](../2025/sources/qc-schedule-f-2025.txt),
  [Bulletin 2025-8, p. 10, n. 18](../2026/sources/343-qc-hsf-caps.txt).
- **Work premium (4).** Taxation Act s. 1029.8.116.5 fixes the work-income exclusions at $2,400 for one
  adult and $3,600 for two, with or without children. Section 1029.8.116.5.1 provides for annual publication of
  the separately determined reduction thresholds. The comments apply to just the exclusion in each tuple.
  [2006 amendment, ss. 193–194](../2026/sources/343-qc-work-premium-statute.txt),
  [2025 Schedule P, line 70](../2025/sources/qc-work-premium-income.txt),
  [Finances Québec 2026 parameters, s. 3](../138-senior-credit-rules/sources/qc-parameters-2026.txt).
- **Senior municipal tax increase grant (1).** Section 210.7, second paragraph, subpara. 7 of the Act respecting
  municipal taxation sets the $500 cap on the current roll's increment. Carryover from the preceding roll is
  added after that cap.
  [2021 amendment, s. 13](../22-property-tax-relief/sources/gap-quebec-grant-2021-cap-amendment.txt).
- **Senior assistance credit (1).** Finances Québec explicitly confirms that the $2,000 maximum per eligible
  senior ceased to be indexed in 2022. Its table shows the same $2,000 maximum in 2025 and 2026.
  [Tax Expenditures 2025, Table C.5](../21-provincial-supplements/sources/mbqc-qc-assistance-2025-2026-finance.txt).

## Quebec structural changes

The official TP-1-V catalogue still lists the 2025 return and its Schedules Q, F and B as of December 1, 2026.
Direct `fetch-source` for the catalogue returned HTTP 403. The official indexed page was readable and the
2025 schedules are cached. [TP-1-V catalogue](https://www.revenuquebec.ca/en/online-services/forms-and-publications/current-details/tp-1/).

- **`pensionSplitting.estimated: true` added.** The 2026 model continues the 2025 Schedule Q election, with a
  50% transfer limit and transferor age of at least 65.
  [2025 Schedule Q](../20-pension-splitting/sources/pension-split-qc-q.txt).
- **`healthServicesFund.estimated: true` added.** The metadata covers continuation of the 2025 Schedule F
  Part A income base. Bulletin 2025-8 confirms the 2026 Part B amounts and proposes a deduction for qualifying
  farming, forestry and fishing income for 2026 and 2027. The National Assembly records Bill 6 at introduction.
  [2025 Schedule F](../2025/sources/qc-schedule-f-2025.txt), [Bulletin 2025-8](../2026/sources/343-qc-hsf-caps.txt),
  [Bill 6 status](https://www.assnat.qc.ca/en/travaux-parlementaires/projets-loi/projet-loi-6-43-3.html).
- **`quebec.livingAlone.estimated: true` added.** Finances Québec publishes the $2,172 maximum and $42,955
  threshold for 2026. The calculation provisionally continues the 2025 Schedule B line 275 income base.
  [Finances Québec 2026 parameters, Table 3](../138-senior-credit-rules/sources/qc-parameters-2026.txt),
  [2025 Schedule B](../2025/sources/qc-schedule-b.txt),
  [2026 availability check](../2026/sources/qc-schedule-b-availability.txt).

## Source index rows for integration

The row links below are relative to the respective year's `sources/INDEX.md`.

2025

```markdown
| [343-on-carbon-end](343-on-carbon-end.txt) | CRA: final Canada Carbon Rebate and end of quarterly payments | https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-carbon-rebate/when-expect-payments.html | 2026-12-01 | `53de809d69d91d846013538dcf49ae1298277867246b5caa2d6781655fd3a410` |
```

2026

```markdown
| [343-on-bracket-indexation](343-on-bracket-indexation.txt) | Taxation Amendment Act, 2014, ss. 2–3: Ontario bracket limits | https://www.ola.org/en/legislative-business/bills/parliament-41/session-1/bill-26 | 2026-12-01 | `63b4479129fc05812b6924c82b1a38378c67c25d152e24fb22864732fa375a61` |
| [343-on-gains-indexation](343-on-gains-indexation.txt) | Ontario Guaranteed Annual Income Act, ss. 1.1 and 2(4)–(4.1): GAINS indexation and income bands | https://www.ontario.ca/laws/api/v2/legislation/en/doc-search/statute/90o17 | 2026-12-01 | `14647eea509a0e0a1a04af5c6bb51d47ba3b0a7c0bab51d1de277e0c879b28d3` |
| [343-qc-hsf-caps](343-qc-hsf-caps.txt) | Finances Québec, Information Bulletin 2025-8, pp. 10–11: Health Services Fund | https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/Bulletins/EN/BULEN_2025-8.pdf | 2026-12-01 | `b91194df871683825f74ccdf98bc4080de2cb9319d9cbd89d693ceaaf3d40c9e` |
| [343-qc-hsf-indexation](343-qc-hsf-indexation.txt) | Québec Health Services Fund, 2005 amendment, ss. 328–329: indexed income thresholds | https://www.publicationsduquebec.gouv.qc.ca/fileadmin/gazette/pdf_encrypte/gaz_entiere/0516-A.pdf | 2026-12-01 | `dc974aaf0f94140f6f89ba222e96564570d8cdba36adae4d4822cdfd4579bca8` |
| [343-qc-work-premium-statute](343-qc-work-premium-statute.txt) | Québec Taxation Act, 2006 amendment, ss. 193–194: work premium exclusions | https://www.publicationsduquebec.gouv.qc.ca/fileadmin/gazette/pdf_encrypte/gaz_entiere/0630-A.pdf | 2026-12-01 | `a45f95791eb6feac384ba23238a8af9be6e2e3f2d720882289b3b7e921840292` |
```
