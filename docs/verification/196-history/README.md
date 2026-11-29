# Historical age and pension credits: #196

Implemented for **2019–2024**, federal and all thirteen provinces and territories. Combined with #17,
credit coverage is **2019–2026**. Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`; class Normal.

The reviewed research in this directory supplies only its #196 credit sections:
[federal](FED.md), [BC](BC.md), [AB](AB.md), [SK](SK.md), [MB](MB.md), [ON](ON.md), [QC](QC.md),
[NB](NB.md), [NS](NS.md), [PE](PE.md), [NL](NL.md), [YT](YT.md), [NT](NT.md), [NU](NU.md).
Their annual source maps identify the cached official T1/428, worksheet, Schedule 2 and Quebec Schedule B/TP-1
documents, with original URLs and document hashes. Each production YAML includes the corresponding official URLs.
The credit blocks are copied from those reviewed notes; NS's incomplete fragment is completed as described below.
All historical credit parameters are published final values, with `provisionalRules: false` and no estimates.
The federal 2023 BPA minimum correction from #287 is already in the base.

Supplements (#220), OAS (#199), GIS (#203) and pension splitting (#258) keep their separate historical work.
The page accepts typed historical receipts and applies age/credit rules, but this is not complete historical
senior-tax coverage. The pension-splitting tooltip now states its own 2025–2026 range.

## Rules and income dependencies

Federal and CRA provincial credits retain the existing pension eligibility, cap and unused-base transfer programs.
Historical Schedule 2 form reorganization, including AB and SK, does not change supported calculations.
Yukon copies the selected year's federal age amount. Quebec retains the one-family-income Schedule B pool;
its conversion rate is 15% through 2022 and 14% from 2023, supplied by annual data.

NS uses the new `age-net-and-taxable-income` program in all six historical years:

```text
if age >= 65:
  ordinary = max(0, 4141 - .15 * max(0, netIncome - 30828))
  enhanced = max(0, 1465 - .0293 * max(0, taxableIncome - 25000))
  ageBase = ordinary + enhanced
else:
  ageBase = 0
```

Both components are credit bases, independently floored before summation. At net/taxable income 60,000,
ordinary is zero but enhanced is 439.50; a single combined floor gives the wrong result. At net income 40,000
and taxable income 25,000, the base is `2765.20 + 1465 = 4230.20`, rather than 3790.70 from treating both
income measures as 40,000. Targeted tests also drive this distinction through `personTax` with an existing
non-taxable-supplement income context; they do not enable historical GIS. Parameters and program selection
are tested independently of the year, including schema rejection of missing fields.

The enhanced age amount reduces personal tax inside the registered `taxesAndPayroll` household term.
It is not a new cash benefit or refundable-credit term; `household-tax-terms.ts` records that ownership.
The pension search cache already serializes complete federal/provincial rules and household inputs.
Tests change each of the seven NS parameters separately and require cache invalidation. The Quebec search's
disabled-credit eligibility call supplies both income arguments, without changing its bounds or enabling NS splitting.

## Independent expectations and golden coverage

The six new fixtures are `tests/golden/features/senior-credits-history/<year>.json`, exercised by
`tests/senior-credits-history.test.ts`. Expectations were calculated by a separate arithmetic script with
**no engine imports and no snapshots**. Credit constants came from the reviewed note blocks, while ordinary
brackets/BPA/spouse and child dependencies came from the existing sourced annual YAML. The final fixtures
store literal expectations; the generation script was temporary and is not a recapture command.
Values are locked to 0.0001 dollars, much tighter than the requested $1 precision.

Each year adds **626 cases and 1,144 asserted values**: **3,756 cases / 6,864 values** across six years.
The table applies separately to every year 2019, 2020, 2021, 2022, 2023 and 2024:

| Jurisdiction running the cases | New cases | New asserted values |
| --- | ---: | ---: |
| BC | 41 | 73 |
| AB | 41 | 73 |
| SK | 53 | 97 |
| MB | 50 | 88 |
| ON, including separate federal cases | 82 | 140 |
| QC | 36 | 96 |
| NB | 41 | 73 |
| NS | 53 | 103 |
| PE | 53 | 85 |
| NL | 41 | 73 |
| YT | 41 | 73 |
| NT | 41 | 73 |
| NU | 53 | 97 |

| Rule path | Golden case markers / independent calculation |
| --- | --- |
| Age eligibility and taper | `age-under`, `age-threshold`, `age-zero`: age 64/65; threshold and exact continuous zero ±$1. |
| NS two components | Additional `age-enhancement-threshold`, `age-enhancement-zero`; both component zeros and thresholds ±$1. |
| Pension cap and eligibility | `pension-cap` ±$1; all four receipt types at age 64/65; separate eligible-survivor RRIF/annuity cases. |
| S2 donor capacity | `transfer-capacity`, `transfer-exhausted`: BPA and BPA + transferable pool ±$1, in both directions. |
| S2 recipient capacity | `recipient-capacity`: zero/one/500 usable tax-base dollars, both directions; SK spouse credit included first. |
| SK supplementary amount | Age/zero/sample/transfer cases include its untapered base, including after ordinary age exhaustion. |
| SK/NU shared child pool | `shared-child`: child exhaustion and combined-pool exhaustion ±$1, both directions, capacity subtracted once. |
| MB family senior terms | `spouse-age-strict`: donor age base > capacity, equality and reverse direction; `family-age-zero` ±$1. |
| NS separate age tax credit | `separate-age`: ages 64/65 at 23,999.99, 24,000 and 24,000.01; tax-dollar capacity and strict boundary. |
| PE senior reduction | `senior-reduction`: one/two seniors at threshold and family-reduction zero ±$1, one family taper. |
| QC pool/rate/sharing | `age`, `retirement-cap`, `pool-taper`, `pool-zero`, `couple`: one/two seniors, both allocation directions. |

For the simple S2 donors there are no wages, contribution credits, tuition or dividends, so capacity is
`max(0, income - BPA)`. Their chosen incomes remain below age thresholds and first-bracket ceilings.
The transferable pool is age + capped pension + any SK supplementary base. Subtract donor capacity once.
Recipient cases independently subtract their own BPA and spouse credit before limiting the dollar relief.
For example, SK's donor at its BPA still leaves a spouse-credit base equal to the spouse income threshold;
the recipient-capacity cases include that base before testing the incoming credit's tax limit.
MB's spouse-family entitlement compares **age alone**, not age + pension, with donor capacity.

The ordinary age zeros use `threshold + maximum / .15`, not a line between rounded worksheet endpoints.
MB/PE printed shortcuts can differ by cents of base; the established continuous formula is retained, as reviewed.
PE's older whole-dollar bracket carry-forward convention is also unchanged; supported positive senior transfers
occur below that bracket. Quebec's golden household pools use one family taper, without a living-alone amount
for couples, and its general dollar transfer is independently checked alongside Schedule B allocation.

## Independent samples, one per jurisdiction

Each row corresponds to a new `independent-sample` golden in both years: single, age 65, total net/taxable
income 40,000 including a 2,000 RPP lifetime receipt, no wages or deductions. Relief below is the ordinary
age/pension amount before later reductions, surtax or separate MB/NS/PE relief. SK includes its supplementary
base; QC includes the one-adult living-alone base. These are direct annual worksheet calculations, not engine deltas.

| Jurisdiction | 2019 age base (QC: pooled base) | 2019 relief | 2024 age base (QC: pooled base) | 2024 relief |
| --- | ---: | ---: | ---: | ---: |
| Federal | 7,162.50 | 1,374.3750 | 8,790.00 | 1,618.5000 |
| BC | 4,140.00 | 260.0840 | 5,641.00 | 336.0346 |
| AB | 5,397.00 | 688.8000 | 6,099.00 | 778.4000 |
| SK | 4,358.50 | 698.3025 | 5,633.00 | 852.6000 |
| MB | 1,890.35 | 312.1578 | 1,890.35 | 312.1578 |
| ON | 4,935.45 | 323.1217 | 6,054.00 | 392.2840 |
| QC | 6,451.375 | 967.7063 | 8,367.00 | 1,171.3800 |
| NB | 4,608.65 | 542.9173 | 5,878.00 | 646.5320 |
| NS | 3,790.70 | 436.3092 | 3,790.70 | 436.3092 |
| PE | 1,966.85 | 290.7513 | 4,656.00 | 545.8040 |
| NL | 4,948.50 | 517.5195 | 6,581.30 | 659.5731 |
| YT | 7,162.50 | 586.4000 | 8,790.00 | 690.5600 |
| NT | 6,913.50 | 466.8965 | 8,498.00 | 560.3820 |
| NU | 9,882.50 | 475.3000 | 11,980.00 | 559.2000 |

Examples: 2019 BC is `(4791 - .15 × (40000 - 35660) + 1000) × .0506 = 260.084`.
2019 SK is `(4894 - .15 × 3570 + 1000 + 1292) × .105 = 698.3025`.
2019 QC is `(3212 + 1750 + 2500 - .1875 × (40000 - 34610)) × .15 = 967.70625`.
2024 QC is `(3798 + 2069 + 2500) × .14 = 1171.38`.
NS is `(4141 - .15 × 9172 + 1465 - .0293 × 15000 + 1173) × .0879 = 436.30923` in both years.
Other rows use the same published age/pension arithmetic and the jurisdiction's sourced annual credit rate.

## Existing golden changes

**No existing yearly baseline changes:** `tests/golden/2019.json` through `2024.json` each retain all cases
and values byte-for-byte, as do 2025/2026 and the existing senior fixtures. Their ordinary inputs do not activate
the new credit rules. Thus existing changed cases/cells are **zero in every year and province** in those files.
No baseline was recaptured, deleted, skipped or given a wider tolerance.

One existing feature case changes: **2024 QC**, in `retirement-payroll-history.json`, with **two changed
expected values and three added assertions**, no input change. The age-64 person has 30,000 Other income.
Before #196, the living-alone credit was recorded as 289.66 in each legacy spouse-credit field. With the new
Schedule B data, those fields become zero and the same relief enters the senior pool.
The independent [2024 Schedule B](../2024/sources/provincial-quebec-living-alone.txt) calculation is
`2069 × .14 = 289.66`, with no taper below 40,925, no age amount at 64 and no retirement receipts.
[TP-1](../2024/sources/provincial-quebec-return.txt) gives provincial tax
`(30000 - 18056 - 2069) × .14 = 1382.50`, unchanged economically.
The added assertions lock the 2,069 pool, its 289.66 applied relief and 1,382.50 provincial tax.
This is one presentation reclassification, with no cell combining two rule corrections.

No-data fallback tests now remove senior data from a clone instead of treating 2019–2024 as permanently unsupported.
Their original absent-data guarantees remain. Browser acceptance checks the newly supported historical chart,
both nominal/real histories, all installed years for age-independent receipts, and the independent splitting range.

## Validation and year-diff review

Required commands: `npm ci`, `npm run format`, `npm run check`, `npm run compare -- origin/main`, and
`npm run year-diff -- <year>` separately for 2019, 2020, 2021, 2022, 2023 and 2024, using Node 26.

The six year-diff reports were reviewed for the new credit fields. The oldest year compares with 2020;
other requested years compare with their predecessor. Constant age gates and pension caps are intentional.
AB's 2019–2021 freeze, MB's fixed amounts, NS's unchanged historical two-component rule and PE's 2019–2022
freeze match the reviewed annual publications. PE's larger 2023/2024 age increases and QC's 2023 rate change
are published changes. Other warnings concern pre-existing data outside this issue; no indexation was invented.
Final check and comparison results are recorded in the pull request.
