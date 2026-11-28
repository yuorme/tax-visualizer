# #236 stage 1: Northwest Territories gasoline fuel tax, 2019–2024

The ordinary gasoline fuel tax for **Yellowknife (Zone A) is $0.107/L throughout 2019–2024**.
There are no rate changes, temporary cuts, tax holidays or restorations in those six calendar years.
Yellowknife has no additional regional or municipal gasoline tax; omit `regional`, as in 2025.

Yellowknife is `propertyTax.city` in every historical NT YAML file from 2019 through 2024. This note supplies
stage 2 inputs only. It follows the scalar/schedule convention in the
[`fuelRate` schema comment](../../../src/data/schema.ts) and the existing
[2025 NT YAML](../../../data/years/2025/provinces/NT.yaml). Carbon pricing, sales tax on fuel, federal excise
and diesel are outside this collection.

## Rate periods

Each row runs through December 31 of its year. January 1 records the opening calendar-year boundary, not a
newly enacted effective date. All rates are published official amounts; converting 10.7 cents to $0.107 is
an exact unit conversion and requires no `estimated: true` flag.

| Year | From-date | Territorial gasoline $/L | Cached source, page/section and quote or figure location |
| --- | --- | ---: | --- |
| 2019 | 2019-01-01 | 0.107 | [fuel-nt-revenue-options-2021.txt][options], PDF p. 19 / printed p. 13, Table 5, on-highway gasoline row: `$0.107`; preceding paragraph confirms the prescribed price has not changed since 1997. |
| 2020 | 2020-01-01 | 0.107 | [fuel-nt-revenue-options-2021.txt][options], PDF p. 19 / printed p. 13, Table 5, on-highway gasoline row and preceding continuity paragraph. |
| 2021 | 2021-01-01 | 0.107 | [fuel-nt-revenue-options-2021.txt][options], PDF p. 19 / printed p. 13, Table 5, on-highway gasoline row. |
| 2022 | 2022-01-01 | 0.107 | [fuel-nt-petroleum-tax-act.txt][act], PDF pp. 9–10 / printed pp. 7–8, ss. 2(1)(a), 2(2); [fuel-nt-petroleum-tax-regulations.txt][regs], PDF p. 16 / printed p. 14, s. 12(3), unchanged prescribed-price provision. Published amount: [Table 5][options], PDF p. 19. |
| 2023 | 2023-01-01 | 0.107 | [fuel-nt-petroleum-tax-act.txt][act], PDF pp. 9–10, ss. 2(1)(a), 2(2); [fuel-nt-petroleum-tax-regulations.txt][regs], PDF p. 16, s. 12(3), unchanged prescribed-price provision. Published amount: [Table 5][options], PDF p. 19. |
| 2024 | 2024-01-01 | 0.107 | [fuel-nt-budget-2024.txt][budget], PDF p. 56 / printed p. B22, May 1, 2024 comparison, Northwest Territories row, Fuel Tax / Gasoline column: `10.7` cents/L. [Regulations][regs], s. 12(3), confirms continuity. |

The rate and zone publication, [fuel-nt-zone-rates.txt][zones], PDF p. 1, item 1, publishes
“Zone A gasoline – 10.7 Cents/Litre” and expressly lists Yellowknife among the highway-system communities.
The lower off-highway Zone B rate does not apply to the reference city. These are territorial geographic
rate categories, not an additional municipal or regional tax.

## Legal continuity and change check

The [Petroleum Products and Carbon Tax Act, s. 2(1)(a)][act-url], PDF p. 9, sets on-highway gasoline tax at
17% of the prescribed taxable price; s. 2(2), PDF p. 10, rounds the tax to the nearest tenth of a cent/L.
The [Regulations, s. 12(3)][regs-url], PDF p. 16, prescribe 62.9 cents/L. Independently checking the
calculation gives `62.9 × 0.17 = 10.693` cents/L, rounded by the Act to **10.7 cents/L**.
The amount is also directly published in Finance's Table 5, so it is not an estimated or inferred rate.

The regulations' section 12 amendment annotation ends with R-023-97, s. 2; the cover gives that amendment's
effective date as April 1, 1997. The 2021 Finance discussion explicitly confirms the prescribed price has
remained unchanged since 1997. The Act's section 2 annotation ends in 2019; the later 2023 amendments listed
on its cover do not amend that section. The regulations' consolidation includes amendments through
April 1, 2025, without a later change to section 12's prescribed price. Together these records establish
continuity through all six years, rather than applying a current rate retrospectively without evidence.

There is therefore **no ordinary gasoline rate change to encode between January 1, 2019 and
December 31, 2024**, and no temporary cut or holiday with an end date. The continuing
[tax provision][act-url] and [prescribed-price provision][regs-url] are the applicable legal sources.
Changes elsewhere in the same Act or regulations do not create a new ordinary gasoline rate period.
The Department of Justice consolidations carry their standard disclaimer that the original enactments
govern legal interpretation; Finance's published amounts independently corroborate their calculation.

## Yellowknife municipal and regional check

The territorial tax provisions above contain no Yellowknife municipal or regional gasoline surcharge.
The [Cities, Towns and Villages Act][city-act-url], cached as [fuel-nt-municipal-powers.txt][city-act],
sets out the municipality's tax and fee powers: s. 70.1 addresses tourist accommodation tax, and
s. 72(e)–(f) addresses municipal service charges and licensing fees (PDF pp. 47–48, 51–52).
Sections 94–95 (PDF pp. 60–61) require a calendar-year budget including all municipal revenues.
The municipal revenue check covers each requested year:

- [fuel-nt-yellowknife-budget-2021.txt][city-2021], PDF p. 44 / printed p. 37,
  **General Fund – Fiscal Services**, has columns for 2019 actuals, 2020 budget/forecast and 2021 budget.
  Its taxation row is explained by note (1) as property taxation, including payments in lieu of property
  taxes. Other fiscal revenues are listed separately; there is no gasoline tax.
- [fuel-nt-yellowknife-budget-2024.txt][city-2024], PDF p. 45 / printed p. 39,
  **General Fund – Fiscal Services**, covers 2022 budget/actuals, 2023 budget/forecast and 2024 budget.
  Again, note (1) identifies the taxation row with property assessments and mill rates; there is no gasoline
  tax revenue. The all-funds summaries (2021 PDF p. 22; 2024 PDF p. 23) provide the wider revenue check.
- The **Gas Tax Agreement** line in the 2021 budget, PDF p. 25 / printed p. 18, is under Government of
  Canada Grants. The reader's guide, PDF p. 14 / printed p. 7, identifies it as a federal program administered
  through the GNWT. The renamed Canada Community-Building Fund is likewise a federal program in the
  2024 reader's guide, PDF p. 16 / printed p. 10. These receipts do not impose an extra Yellowknife fuel levy.

The absence of a local levy is a conclusion from the territorial tax provisions and the City's revenue
schedules across the period, rather than a quoted municipal zero-rate table. No local gasoline tax is
identified in these official records. Accordingly all six YAML blocks omit `regional`; no estimated local
amount is introduced.

## Ready-to-paste YAML

Each block follows 2025's shape and uses one full-year scalar. The integration should cite the official
sources above in the year's `sources` list.

### 2019

```yaml
fuelTax: {gasoline: 0.107}   # Zone A (highway system), including Yellowknife
```

### 2020

```yaml
fuelTax: {gasoline: 0.107}   # Zone A (highway system), including Yellowknife
```

### 2021

```yaml
fuelTax: {gasoline: 0.107}   # Zone A (highway system), including Yellowknife
```

### 2022

```yaml
fuelTax: {gasoline: 0.107}   # Zone A (highway system), including Yellowknife
```

### 2023

```yaml
fuelTax: {gasoline: 0.107}   # Zone A (highway system), including Yellowknife
```

### 2024

```yaml
fuelTax: {gasoline: 0.107}   # Zone A (highway system), including Yellowknife
```

## 2025 continuity and integration check

The December 31, 2024 territorial rate of **$0.107/L** exactly matches the opening 2025 rate in
[the NT YAML](../../../data/years/2025/provinces/NT.yaml) and
[the 2025 verification note](../7-fuel-2025.md). Neither period has a Yellowknife regional component.
The existing [2025 budget extract](../2025/sources/fuel7-nwt-budget-2025.txt), printed p. B22,
also reports 10.7 cents/L at January 30, 2025. No transition adjustment is required.
For each year, 1,000 litres incurs exactly **$107** in territorial gasoline tax; leap years do not affect a scalar.
There are no estimated rates, missing territorial rates or schema changes, and no open integration questions.

## Source provenance

All evidence is from official territorial or municipal publications. No secondary source is used.
Shared sources are cached once and linked across years: the Act and zone guidance under 2019, Finance's
historical continuity statement under 2021, and the later regulations and rate comparison under 2024.
The 2021 and 2024 city budgets span the six reference years; their actual, forecast and budget columns are
distinguished above. The 2025 budget source was already cached and is reused unchanged.
All new extracts were produced with `npm run fetch-source`; their index rows retain URLs, fetch dates and
original-file SHA-256 hashes. Justice's old URLs now redirect to the GNWT site; the migrated official PDF
locations below supply the legislative extracts.

[act]: ../2019/sources/fuel-nt-petroleum-tax-act.txt
[act-url]: https://gnwt.ca/sites/default/files/legacy_justice/files/legislation/petroleum-products-carbon-tax/petroleum-products-carbon-tax.a.pdf
[regs]: ../2024/sources/fuel-nt-petroleum-tax-regulations.txt
[regs-url]: https://gnwt.ca/sites/default/files/legacy_justice/files/legislation/petroleum-products-carbon-tax/petroleum-products-carbon-tax.r1.pdf
[options]: ../2021/sources/fuel-nt-revenue-options-2021.txt
[budget]: ../2024/sources/fuel-nt-budget-2024.txt
[zones]: ../2019/sources/fuel-nt-zone-rates.txt
[city-act]: ../2019/sources/fuel-nt-municipal-powers.txt
[city-act-url]: https://gnwt.ca/sites/default/files/legacy_justice/files/legislation/cities-towns-and-villages/cities-towns-and-villages.a.pdf
[city-2021]: ../2021/sources/fuel-nt-yellowknife-budget-2021.txt
[city-2024]: ../2024/sources/fuel-nt-yellowknife-budget-2024.txt
