# #236 stage 1: Nunavut gasoline fuel tax, 2019–2024

Nunavut's ordinary gasoline tax is **$0.064/L throughout 2019–2024**. There are no in-year rate changes,
temporary cuts, tax holidays or restorations to encode. **Iqaluit has no additional regional or municipal
gasoline tax** in these years; omit `regional` in all six blocks below.

Iqaluit is `propertyTax.city` in every 2019–2024 NU YAML file. This note supplies gasoline tax inputs for
stage 2 only. Carbon pricing, sales tax on fuel, federal excise and diesel are outside this collection.
The [2025 verification note](../7-fuel-2025.md),
[2025 NU YAML](../../../data/years/2025/provinces/NU.yaml) and
[`fuelRate` schema comment](../../../src/data/schema.ts) establish the units and scalar/schedule convention.

## Rate periods

Each row runs through December 31 of its year. January 1 is the opening boundary of that year's data,
not an assertion that a new rate took effect that day. The official NWT Department of Finance comparisons
publish Nunavut's rate separately from carbon pricing. Read the **Nunavut row**, **Fuel Tax / Gasoline
(¢/litre) column**, rather than the NWT row or the carbon-tax column.

| Year | From-date | Gasoline $/L | Iqaluit regional/municipal | Cached source, page/section and quote or figure location |
| --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 0.064 | None | [fuel-nu-nwt-fiscal-review-2019.txt][rate2019], PDF p. 20, printed B18, rates at January 1, 2019: Nunavut gasoline figure **6.4** under cents/litre. |
| 2020 | 2020-01-01 | 0.064 | None | [fuel-nu-nwt-fiscal-review-2020.txt][rate2020], PDF p. 20, printed p. 19, rates at February 20, 2020: Nunavut gasoline figure **6.4** under cents/litre. |
| 2021 | 2021-01-01 | 0.064 | None | [fuel-nu-nwt-fiscal-review-2021.txt][rate2021], PDF p. 22, printed p. 20, rates at January 8, 2021: Nunavut gasoline figure **6.4** under cents/litre. |
| 2022 | 2022-01-01 | 0.064 | None | [fuel-nu-nwt-fiscal-review-2022.txt][rate2022], PDF p. 24, printed p. 22, rates at February 14, 2022: Nunavut gasoline figure **6.4** under cents/litre. |
| 2023 | 2023-01-01 | 0.064 | None | [fuel-nu-nwt-fiscal-review-2023.txt][rate2023], PDF p. 23, printed B23, rates at January 16, 2023: Nunavut gasoline figure **6.4** under cents/litre. |
| 2024 | 2024-01-01 | 0.064 | None | [fuel-nu-nwt-fiscal-review-2024.txt][rate2024], PDF p. 24, printed p. 22, rates at May 1, 2024: Nunavut gasoline figure **6.4** under cents/litre. |

The recurring legal provisions below establish continuity between these dated observations, including
January 1 and December 31. The municipal evidence is set out separately below.

## Legal continuity and changes check

The [Petroleum Products Tax Act][act], PDF pp. 6–7, printed pp. 2–3, sections 2(1)(a), 2(1)(b) and 2(2),
sets the off-highway gasoline rate at 0.6 times 17% of the prescribed taxable price, rounded to the nearest
tenth of a cent per litre. The [Petroleum Products Tax Regulations][regulations], PDF p. 2, section 1,
define the highway system by named roads outside Nunavut; Iqaluit does not fall within that system.
PDF p. 8, printed p. 7, section 12(3), states: “The taxable price per litre of gasoline is 62.9 cents.”
As an independent arithmetic check, `62.9 × 0.17 × 0.6 = 6.4158` cents, rounded to **6.4 cents = $0.064/L**.
The amount is also expressly published in each year's official comparison, so it is not an estimated input.

There is **no ordinary gasoline tax change within January 1, 2019–December 31, 2024**:

- The [Act's section 2](https://www.nunavutlegislation.ca/en/file-download/download/public/285)
  has no rate amendment during the collection period. Its consolidation is current to November 9, 2012.
  The [official subsequent-amendment listing][act-status] identifies section 122 of the 2020 Legislation Act;
  that [amendment][amendment2020], PDF/printed p. 56, changes section 20.1, the Minister's administrative duty,
  and leaves the gasoline rate provisions intact.
- The [Regulations' section 12(3)](https://www.nunavutlegislation.ca/en/file-download/download/public/4800)
  retains the prescribed 62.9-cent price. Its amendment annotations and cover end with R-023-97,
  effective April 1, 1997; the [official consolidation listing][regulations-status] has no subsequent amendment
  warning. This is a fixed prescribed taxable price, not the changing retail pump price.
- Neither continuing rate provision contains a 2019–2024 temporary cut, holiday or expiry that changes the
  ordinary household gasoline rate. Consequently there is no start/end pair or effective-date announcement
  to encode. The Act's listing also mentions a replacement Fuel Tax Act enacted in 2025, outside this period.

These are publications of Nunavut's legislation authority. The consolidations carry the standard warning
that they are office consolidations and the original enactments govern. The annual Finance comparisons
corroborate the administered rate independently of the statutory calculation. No secondary source is used.

## Iqaluit regional/municipal check

The conclusion is **no additional per-litre gasoline tax** for the reference city throughout 2019–2024.
This is a cross-check of official tax and municipal revenue publications, rather than a separate city
notice announcing a zero rate:

- [NRCan's national inventory][municipal-inventory], **How are fuels taxed? / Fixed taxes**, names only
  Vancouver, Victoria and Montréal as municipalities applying gasoline taxes. Its Nunavut row lists 6.4¢/L.
  This copy was updated in 2026 and is corroboration of the municipal distinction, not the source for
  historical territorial rates or proof by itself of historical absence.
- The [Cities, Towns and Villages Act][municipal-act], PDF p. 75, printed p. 53, section 136(2)(b), requires
  budgets to include **all revenues**, including municipal service charges, property taxes and grants.
  Sections 54.3(f)–(g), PDF p. 53, and 169, PDF p. 88, concern service/licence charges. They are not evidence
  that an additional per-litre gasoline charge was actually levied.
- [Iqaluit's 2020 audited financial statements][city2020], PDF p. 7, printed p. 6, give the 2019 and 2020
  actual revenue categories; Schedule 2, PDF p. 27, and Schedule 7, PDF p. 32, detail the general operating
  revenues. There is no gasoline-tax revenue component or per-litre gasoline levy in these schedules.
- [Iqaluit's 2021 approved budget][city2021], PDF p. 3, printed p. 2, and Schedules 2 and 6, PDF pp. 5 and 9,
  supply the same cross-check for 2021; the columns are 2021 budget, 2020 budget and 2019 actual.
- [Iqaluit's 2024 operating budget][city2024], PDF/printed p. 3 and Schedules 2 and 6, PDF/printed pp. 5 and 9,
  detail 2022 actual and 2023–2024 budget revenue. Again there is no gasoline-tax revenue component or
  per-litre gasoline levy. These historical city records, together with the territorial law and NRCan's
  named municipal list, support omitting `regional` across all six years.

The 2020 statements' Note 2, PDF p. 16, printed p. 15, separately identifies **Gas Tax Funding** as
restricted capital-project funding. It must not be mistaken for an Iqaluit gasoline tax payable by motorists.
The note does not derive or estimate a local rate from municipal revenue amounts.

## Ready-to-paste YAML

Each year has one full-year rate, so use the scalar form. No value needs `estimated: true`: all six
territorial rates are published directly. There is no regional entry. Stage 2 should also add the relevant
official source URLs to each year's `sources` list.

### 2019

```yaml
fuelTax: {gasoline: 0.064}   # NWT Fiscal Review 2019-2020, B18; no Iqaluit regional gasoline tax
```

### 2020

```yaml
fuelTax: {gasoline: 0.064}   # NWT Fiscal Review 2020-2021, p. 19; no Iqaluit regional gasoline tax
```

### 2021

```yaml
fuelTax: {gasoline: 0.064}   # NWT Fiscal Review 2021-2022, p. 20; no Iqaluit regional gasoline tax
```

### 2022

```yaml
fuelTax: {gasoline: 0.064}   # NWT Fiscal Review 2022-2023, p. 22; no Iqaluit regional gasoline tax
```

### 2023

```yaml
fuelTax: {gasoline: 0.064}   # NWT Fiscal Review 2023-2024, B23; no Iqaluit regional gasoline tax
```

### 2024

```yaml
fuelTax: {gasoline: 0.064}   # NWT Fiscal Review 2024-2025, p. 22; no Iqaluit regional gasoline tax
```

## 2025 continuity and integration check

The December 31, 2024 territorial rate of **$0.064/L** exactly matches 2025's opening
`fuelTax: {gasoline: 0.064}`. Both omit `regional`. The existing
[2025 official NWT budget extract](../2025/sources/fuel7-nwt-budget-2025.txt), printed B22,
publishes Nunavut gasoline at 6.4¢/L as of January 30, 2025. No transition adjustment is needed.
As a simple integration check, 1,000 litres incurs **$64** of Nunavut ordinary gasoline tax in each year;
leap years do not change a scalar rate. There are no estimated rates, missing territorial rate periods,
schema changes or open rate questions.

## Cache provenance and source limitations

Every source relied on above is cached and linked here. New extracts were made with `npm run fetch-source`;
their yearly indexes contain original URLs, retrieval dates and SHA-256 hashes. The legislation site's
Node fetches returned HTTP 403, while curl downloaded the original PDFs and HTML successfully. An adapter
under `/private/tmp` supplied those unchanged response bytes to the unmodified cache script; the hashes
are of the original downloads. No adapter or downloaded binary is committed.

Direct requests for Nunavut's 2024 tax-rate-sheet PDF also returned HTTP 403. The six official NWT Finance
comparisons and Nunavut law supply the historical evidence instead. The municipal absence check's basis
and the later date of the NRCan inventory are explicit above; no standalone Iqaluit notice saying
"no gasoline tax in 2019–2024" was located. The 2025 budget extract is reused unchanged.

[rate2019]: ../2019/sources/fuel-nu-nwt-fiscal-review-2019.txt
[rate2020]: ../2020/sources/fuel-nu-nwt-fiscal-review-2020.txt
[rate2021]: ../2021/sources/fuel-nu-nwt-fiscal-review-2021.txt
[rate2022]: ../2022/sources/fuel-nu-nwt-fiscal-review-2022.txt
[rate2023]: ../2023/sources/fuel-nu-nwt-fiscal-review-2023.txt
[rate2024]: ../2024/sources/fuel-nu-nwt-fiscal-review-2024.txt
[act]: ../2019/sources/fuel-nu-petroleum-products-tax-act.txt
[regulations]: ../2019/sources/fuel-nu-petroleum-products-tax-regulations.txt
[amendment2020]: ../2020/sources/fuel-nu-legislation-act-2020.txt
[act-status]: ../2024/sources/fuel-nu-petroleum-products-tax-act-status.txt
[regulations-status]: ../2024/sources/fuel-nu-petroleum-products-tax-regulations-status.txt
[municipal-act]: ../2019/sources/fuel-nu-municipal-revenue-authority.txt
[municipal-inventory]: ../2024/sources/fuel-nu-nrcan-municipal-tax-inventory.txt
[city2020]: ../2020/sources/fuel-nu-iqaluit-financial-statements-2020.txt
[city2021]: ../2021/sources/fuel-nu-iqaluit-budget-2021.txt
[city2024]: ../2024/sources/fuel-nu-iqaluit-budget-2024.txt
