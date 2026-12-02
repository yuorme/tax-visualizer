# Federal 2025–2026 year-diff verification (#343)

Data collector — Codex Sol (`gpt-6.2-sol`), effort `xhigh`.

The comparison on PR #388's `0ecbe45` reported 29 unchanged federal amounts in 10 rows, five large changes and
nine added, removed or replaced rows. Both year files now cite the same 21 fixed amounts. Eight regional Canada
Workers Benefit amounts still appear in three unchanged rows. The audit found zero numerical corrections.

| File | Explained by comment | Corrected amounts | Open unchanged amounts |
| --- | ---: | ---: | ---: |
| `data/years/2025/federal.yaml` | 21 | 0 | 8 |
| `data/years/2026/federal.yaml` | 21 | 0 | 8 |

The counts in each file refer to the same 29 comparison values. Changes to source links and explanatory comments
preserve the calculator's inputs and results.

## Fixed amounts

- The Old Age Security Act fixes the 12 GIS and Allowance inputs. Paragraphs (b.1)(i)–(ii) of the definition of
  income in s. 2 exclude the first $5,000 of earnings and 50% of the next $10,000. The second exclusion is capped
  at $5,000, so its income range is twice that cap. Subsections 12(5)–(6) round monthly base income down by $2.
  Dividing annual income by 12 or combined annual income by 24 gives $24 and $48 annual steps. The Allowance's
  $4 monthly joint-income bands also give $48 annual steps. Sections 12.1 and 22.1 fix the $2,000/$4,000
  top-up thresholds and round the excess down by $4 after dividing by 12 or 24, giving $48/$96 steps.
  Regular GIS falls by $1 in each band
  ($2 ÷ 2 or $4 ÷ 4), as do the top-ups ($4 ÷ 4). The Act rounds the pension up in $4 increments under
  s. 12(6)(b) and the Allowance pension equivalent up in $3 increments under s. 22(1). The Allowance's pension
  portion falls by $3 per band under s. 22(3)(b), or three quarters of $4.
  [Old Age Security Act s. 2](../2025/sources/gis-income-act.txt), [s. 12](../2025/sources/gis-rates-act.txt),
  [s. 12.1](../2025/sources/gis-act-12.1.txt), [s. 22](../2025/sources/gis-act-22.txt),
  [s. 22.1](../2025/sources/gis-act-22.1.txt), [ESDC calculation guide](../2025/sources/gis-calculations.txt).
- The child care deduction's $8,000, $5,000 and $11,000 annual limits are in the definition in Income Tax Act
  s. 63(3). The $2,000 pension income credit base is in s. 118(3). Both provisions sit outside the annual
  adjustment list in s. 117.1(2). [Child care statute](../2020/sources/238-fed-ita-section63.txt),
  [Pension income credit statute](../2026/sources/343-federal-ita-pension-income.txt),
  [Annual adjustment list](../2026/sources/343-federal-ita-indexation.txt).
- The Québec Parental Insurance Plan's $2,000 minimum work income is set by s. 54 of the Act respecting parental
  insurance and appears in the 2025 Schedule R. The CPP and QPP basic exemptions are each $3,500 since 1998
  under Canada Pension Plan s. 20(2) and the Act respecting the Québec Pension Plan s. 42(c), respectively.
  [QPIP statute, Gazette p. 2762](../2026/sources/343-federal-qpip-gazette.txt),
  [Current QPIP statute](https://www.legisquebec.gouv.qc.ca/en/pdf/cs/A-29.011.pdf#page=23),
  [Schedule R](../2025/sources/qc-schedule-r-2025.txt),
  [CPP statute](../2026/sources/343-federal-cpp-exemption.txt),
  [QPP statute, s. 42(c)](../2026/sources/343-federal-qpp-basic-exemption.txt),
  [2025 Schedule U](../2025/sources/qc-schedule-u-2025.txt),
  [2026 payroll example](../2026/sources/343-federal-cra-t4032-qc.txt).
- The standard Canada Workers Benefit uses a $3,000 floor for both cases under Income Tax Act s. 122.7(2),
  description of A. Section 117.1(2)(q) indexes the two maximums in A and every dollar amount in B, excluding
  the floor in A. The CRA independently shows $3,000 for both years.
  [CWB statute](../2025/sources/issue-102-ita-122-7.txt),
  [Annual adjustment list](../2026/sources/343-federal-ita-indexation.txt),
  [CRA indexation table](../2026/sources/343-federal-cra-indexation.txt).

## Open unchanged amounts

The 2025 Schedule 6 forms establish all eight regional floor entries. CRA's indexation table gives the standard
figures and identifies separate agreements for Alberta, Nunavut and Québec. The regional 2026 schedules and the
applicable agreement terms were unavailable at verification, so the 2026 regional floors remain provisional.

| Federal paths | Count | Published 2025 evidence and open question |
| --- | ---: | --- |
| `workersBenefit.regional.AB.floor[0–1]` | 2 | $2,760 for both statuses. Alberta's fiscal plan describes alignment with the Income Support earnings exemption. The applicable 2026 federal floor or its indexation treatment still needs confirmation. [5009-S6](../2025/sources/343-federal-schedule6-ab.txt), [Alberta Fiscal Plan](../2026/sources/343-federal-ab-cwb-fiscal-plan.txt) |
| `workersBenefit.regional.NU.floor[0–1]` | 2 | $6,000 for both statuses. The same amount appears on the earlier 2024 schedule. The 2026 federal floor or its indexation treatment still needs confirmation. [5014-S6 for 2025](../2025/sources/343-federal-schedule6-nu.txt), [2024 schedule](../2024/sources/federal-cwb-nu.txt) |
| `workersBenefit.quebec.{single,couple,parent,coupleKids}[1]` | 4 | $2,400 with no eligible spouse and $3,600 with one. The earlier 2024 schedule agrees. The provincial work premium uses the same exclusions, and the 2026 federal floor or its indexation treatment still needs confirmation. [5005-S6 for 2025](../2025/sources/343-federal-schedule6-qc.txt), [2024 schedule](../2024/sources/federal-cwb-qc.txt), [Revenu Québec work premium](https://www.revenuquebec.ca/en/citizens/tax-credits/work-premium-tax-credits/tax-credit-amounts/) |

## Large changes

- `indexation` goes from 2.7% to 2.0%, a decrease of 0.7 percentage points. Income Tax Act s. 117.1 recalculates
  the factor each year from the change in the average Canadian CPI over the prescribed periods.
  [CRA indexation table](../2026/sources/343-federal-cra-indexation.txt),
  [Income Tax Act s. 117.1](../2026/sources/343-federal-ita-indexation.txt).
- `groceriesBenefit.adult` and `spouseOrFirstChild` each rise from $349 to $445. `child` and `singleSupplement.max`
  each rise from $184 to $234. The Canada Groceries and Essentials Benefit Act increases the regular maximums
  by 25% for five benefit years beginning July 2026, on top of the annual indexation. The CRA publishes all four
  amounts for the July 2025 and July 2026 benefit years. The June 2026 one-time top-up is a separate payment
  covered by the existing 2025 scope comment.
  [CRA payment table](../2026/sources/343-federal-cgeb-payment-amounts.txt),
  [Canada Groceries and Essentials Benefit Act](../2026/sources/343-federal-cgeb-act.txt).

## Added, removed and replaced rows

| Federal path | Verification |
| --- | --- |
| `pensionSplitting.estimated` | The 2026 marker records continuation of the 2025 filing method pending the 2026 form. CRA's joint T1032 election allocates up to 50% of eligible pension income. [CRA pension splitting](../2025/sources/seniors-split.txt) |
| `publicPensions.estimated` | The 2026 quarterly OAS payments and $95,323 recovery threshold are published. The model continues the 2025 line 23500 worksheet calculation for the 2026 tax-year settlement. [2026 ESDC Q1](../2026/sources/oas-q1.txt), [2026 ESDC Q4](../2026/sources/oas-q4.txt), [2025 worksheet](../2025/sources/oas-federal-worksheet.txt) |
| `investment.portfolioDefaults` | Illustrative UI inputs introduced in the latest year. Vanguard's 2026-09-30 underlying weights give 18.08% Canadian equity, 43.73% foreign equity (27.98 + 11.05 + 4.70) and 38.16% bonds (22.89 + 7.84 + 7.43). The defaults round to 20/40/40 and round the 2.22% distribution yield to 2.2%. The product issuer supplies the holdings and yield. [Vanguard VBAL](../2026/sources/vanguard-vbal.txt) |
| `payroll.selfEmployment.estimated` | 2026 continues the prior filing formulas from Schedule 8 and Québec Schedules U and R. Québec publishes a 0.764% self-employed QPIP rate and a 0.430% employee rate for 2026. `(0.764 − 0.430) ÷ 0.764` rounds to the provisional five-decimal deduction fraction 0.43717. [Schedule 8](../2025/sources/343-federal-schedule8.txt), [Schedule U](../2025/sources/qc-schedule-u-2025.txt), [Schedule R](../2025/sources/qc-schedule-r-2025.txt), [Québec 2026 QPIP](../2026/sources/qpip-self-employed-rates.txt) |
| `payroll.employeeRetirement.cpp.estimated` | The marker covers use of the 2025 Schedule 8 annual proration and election mechanics for the 2026 return. CRA publishes 2026 ceilings and payroll withholding rules. [Schedule 8](../2025/sources/343-federal-schedule8.txt), [2026 payroll guide](../2026/sources/77-nl-2026-indexation.txt), [CRA CPP timing](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/starting-stopping-cpp-deductions.html) |
| `payroll.employeeRetirement.qpp.estimated` | The marker covers use of the 2025 Schedule U annual settlement mechanics for the 2026 return. Retraite Québec documents the 65–72 election and cessation rules. [Schedule U](../2025/sources/qc-schedule-u-2025.txt), [2026 payroll guide](../2026/sources/343-federal-cra-t4032-qc.txt), [Retraite Québec](../2026/sources/343-federal-qpp-stop-election.txt) |
| `groceriesBenefit.formerName` | CRA dates the rename from the GST/HST credit to the Canada Groceries and Essentials Benefit to July 2026. [CRA rename notice](../2026/sources/343-federal-gst-hst-renamed.txt) |
| `workersBenefit.estimated` | The CRA publishes the 2026 standard maxima ($1,665/$2,869), phase-out starts ($27,392/$31,251) and secondary-earner exemption ($16,714). The marker is still needed for the regional figures. AB and NU maxima and phase-out starts use the respective 2025 Schedule 6 amounts multiplied by 1.02 and rounded to dollars. Québec's $12,808/$19,828 income-at-maximum figures follow the provincial work premium thresholds. The federal Québec phase-out bases still need the 2026 Schedule 6. The 2025 Québec form's line 24 explicitly prints all four bases, including $21,787.19 for a couple without dependants. [CRA indexation table](../2026/sources/343-federal-cra-indexation.txt), [5009-S6](../2025/sources/343-federal-schedule6-ab.txt), [5014-S6](../2025/sources/343-federal-schedule6-nu.txt), [5005-S6](../2025/sources/343-federal-schedule6-qc.txt), [Finances Québec, Table 3](../2026/sources/quebec-childcare-parameters.txt) |
| `fuelTax.gasoline` | The 2025 10¢/L scalar becomes a 2026 schedule with 10¢/L through April 19 and 0¢/L from April 20. The Canadian Fuel Affordability Act received assent October 29 and extends the suspension through January 31, 2027, covering the rest of 2026. [NRCan federal gasoline excise](../2025/sources/nrcan-fuel-consumption-levies.txt), [April suspension](../2026/sources/finance-fuel-excise-suspension.txt), [Extension statute](../2026/sources/343-federal-fuel-excise-act.txt) |

The direct Québec legislation PDF downloads returned HTTP 403 on December 1, 2026. The linked publications were
verified through the indexed official text. The cache includes the gazetted $2,000 QPIP rule and the $3,500
QPP exemption in s. 42(c), using the statutory attachment in a Retraite Québec disclosure. Schedule U and the
2026 payroll guide also give the QPP exemption. The superseded CRA RC4210 and T4127 URLs returned
HTTP 404. The CRA payment table, rename notice and T4032 payroll guides provide the current references.

## Source index rows for the merge

Copy the following rows into the corresponding year indexes.

### 2025

```markdown
| [343-federal-schedule6-ab](343-federal-schedule6-ab.txt) | CRA 2025 Schedule 6 — Canada Workers Benefit, Alberta | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5009-s6/5009-s6-25e.pdf | 2026-12-01 | `f9d677cca1552933eaf4590104dbc9e01c2ca72720bf7e994f3f1c055f994a9d` |
| [343-federal-schedule6-nu](343-federal-schedule6-nu.txt) | CRA 2025 Schedule 6 — Canada Workers Benefit, Nunavut | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5014-s6/5014-s6-25e.pdf | 2026-12-01 | `28b5b1f50f9003216087c9f0c3f2e4b92a3437b9da17b6646716422e4e8936cf` |
| [343-federal-schedule6-qc](343-federal-schedule6-qc.txt) | CRA 2025 Schedule 6 — Canada Workers Benefit, Québec | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5005-s6/5005-s6-25e.pdf | 2026-12-01 | `463b4f722befd9b3518cc808eadba63eaad7b56ebe9a7131479443f3c518efdc` |
| [343-federal-schedule8](343-federal-schedule8.txt) | CRA 2025 Schedule 8 — CPP contributions and overpayment | https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s8/5000-s8-25e.pdf | 2026-12-01 | `92a9584952b820f2215b7f959f12c1afe044a226b76b1151f35f83127b87a28c` |
```

### 2026

```markdown
| [343-federal-ab-cwb-fiscal-plan](343-federal-ab-cwb-fiscal-plan.txt) | Alberta Fiscal Plan 2022–25, CWB reconfiguration | https://open.alberta.ca/dataset/6d0f1358-beb5-4bb7-8da1-a350a138039c/resource/36771cab-bee0-44b5-99ad-a03d88da653c/download/budget-2022-fiscal-plan-2022-25.pdf | 2026-12-01 | `b1d633db459a3ff98eb0d73e7b3da987e096225b44f053aba1a696062619bd24` |
| [343-federal-cgeb-act](343-federal-cgeb-act.txt) | Canada Groceries and Essentials Benefit Act, S.C. 2026, c. 1 | https://laws-lois.justice.gc.ca/eng/AnnualStatutes/2026_1/FullText.html | 2026-12-01 | `4da3d7bf23a56c7f3e995531c4edd0fafa5e7920cbab44ab1d267ba59f9c52d0` |
| [343-federal-cgeb-payment-amounts](343-federal-cgeb-payment-amounts.txt) | CRA Canada Groceries and Essentials Benefit payment amounts | https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-groceries-essentials-benefit/how-much/payment-amounts.html | 2026-12-01 | `a4a30f8572eee164c4ad602521cd53d7e15ba5e67c5ba84b153b31c53a7c7922` |
| [343-federal-cpp-exemption](343-federal-cpp-exemption.txt) | Canada Pension Plan, section 20, basic exemption | https://laws-lois.justice.gc.ca/eng/acts/C-8/section-20.html | 2026-12-01 | `8cdff5ae67a46e46df05a217227ba8a792b28aa474ad9dfa53198d259cd2b993` |
| [343-federal-cra-indexation](343-federal-cra-indexation.txt) | CRA federal indexation and tax and benefit amounts, 2024–2027 | https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html | 2026-12-01 | `c587bb62eefa0f4dd80a3109c3bc87a73f01c32572dba7fb2ac2a5c83c8df2fc` |
| [343-federal-cra-t4032-qc](343-federal-cra-t4032-qc.txt) | CRA T4032QC January 2026, Quebec payroll contributions and exemptions | https://www.canada.ca/content/dam/cra-arc/migration/cra-arc/tx/bsnss/tpcs/pyrll/t4032/2026/t4032-qc-1-26e.pdf | 2026-12-01 | `4e3f178dd1cbb2cd0bab7c14ef9ce3c77e0800fe2cd121a93d12556843f79dad` |
| [343-federal-fuel-excise-act](343-federal-fuel-excise-act.txt) | Canadian Fuel Affordability Act, S.C. 2026, c. 25 | https://laws-lois.justice.gc.ca/eng/AnnualStatutes/2026_25/FullText.html | 2026-12-01 | `47e73e824029d58974e0790f3abae8c3a1b70771977c8c2c51a1328141288b2f` |
| [343-federal-gst-hst-renamed](343-federal-gst-hst-renamed.txt) | CRA, GST/HST credit renamed as of July 2026 | https://www.canada.ca/en/revenue-agency/services/child-family-benefits/gst-hst-credit.html | 2026-12-01 | `9ee91bd6cf53e198bdc81fa9201407b9c4c98f8ce3b94e8fa600f2c6d381bef7` |
| [343-federal-ita-indexation](343-federal-ita-indexation.txt) | Income Tax Act, section 117.1, annual adjustment | https://laws-lois.justice.gc.ca/eng/acts/I-3.3/section-117.1.html | 2026-12-01 | `80c41b39703a76e64c579f3c65bfd02d7d3d0f765caef8e01537e20a7a347d0d` |
| [343-federal-ita-pension-income](343-federal-ita-pension-income.txt) | Income Tax Act, section 118, pension income amount | https://laws-lois.justice.gc.ca/eng/acts/I-3.3/section-118.html | 2026-12-01 | `aa3d0b95e6e1341e70dacd275e8fe8d3b8d9ae5c13bfc55933eaa92a41c44cd0` |
| [343-federal-qpip-gazette](343-federal-qpip-gazette.txt) | Québec Gazette officielle, An Act respecting parental insurance, section 54 | https://www.publicationsduquebec.gouv.qc.ca/fileadmin/gazette/pdf_encrypte/lois_reglements/2001A/4347.pdf | 2026-12-01 | `75f92f338d2fd0708383a72980fec81be5b001cc465555cd56d5d92836fdf5a8` |
| [343-federal-qpp-stop-election](343-federal-qpp-stop-election.txt) | Retraite Québec, choosing to stop contributing to the QPP | https://www.retraitequebec.gouv.qc.ca/en/citizens/work/work-retirement/choosing-stop-contributing-quebec-pension-plan | 2026-12-01 | `6af59f4592e55ce50bd3cd53655c57526775cdbf72d830c53c9c7c0009bf50d1` |
```
