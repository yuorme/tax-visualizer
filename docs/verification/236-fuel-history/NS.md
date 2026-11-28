# Issue #236, stage 1: Nova Scotia gasoline fuel tax, 2019–2024

Nova Scotia's ordinary provincial gasoline tax was **$0.155/L (15.5¢/L) throughout every calendar year
from 2019 through 2024**. Halifax is the `propertyTax.city` in all six annual NS YAML files. No additional
regional or municipal gasoline tax applied there; omit `regional` in all six integration blocks below.
There were no in-period rate changes, temporary cuts, tax holidays or holiday endings to encode.

This note collects the provincial and local gasoline taxes only. Carbon pricing, sales tax on fuel,
diesel and the clean-fuel compliance adjustor are outside its scope. All values come from official
publications; none is estimated. Converting cents to dollars (`15.5 / 100 = 0.155`) is only a unit conversion.

## Published rate periods

Each row covers January 1 through December 31, inclusive. The January petroleum-price schedules are
contemporaneous observations, not gasoline-tax commencement dates. The continuous legal basis is
section 6(1) and its amendment history, discussed below.

In each cached NSUARB schedule, page 1 is Schedule A, **Nova Scotia Petroleum Price Schedule**;
the **Zone 1 → Regular Unleaded → Prov. Tax** cell is **15.5**, in cents per litre. The same provincial
tax appears for every gasoline grade and zone. The column headed federal excise is separate.

| Year | From | Through | Provincial $/L | Halifax regional $/L | Cached source and figure location |
| --- | --- | --- | ---: | ---: | --- |
| 2019 | 2019-01-01 | 2019-12-31 | 0.155 | 0 | [2019/fuel-ns-price-schedule-january.txt][schedule-2019], PDF p. 1, effective January 4: Zone 1, Regular Unleaded, Prov. Tax = 15.5 |
| 2020 | 2020-01-01 | 2020-12-31 | 0.155 | 0 | [2020/fuel-ns-price-schedule-january.txt][schedule-2020], PDF p. 1, effective January 3: Zone 1, Regular Unleaded, Prov. Tax = 15.5 |
| 2021 | 2021-01-01 | 2021-12-31 | 0.155 | 0 | [2021/fuel-ns-price-schedule-january.txt][schedule-2021], PDF p. 1, effective January 1: Zone 1, Regular Unleaded, Prov. Tax = 15.5 |
| 2022 | 2022-01-01 | 2022-12-31 | 0.155 | 0 | [2022/fuel-ns-price-schedule-january.txt][schedule-2022], PDF p. 1, effective January 7: Zone 1, Regular Unleaded, Prov. Tax = 15.5 |
| 2023 | 2023-01-01 | 2023-12-31 | 0.155 | 0 | [2023/fuel-ns-price-schedule-january.txt][schedule-2023], PDF p. 1, effective January 6: Zone 1, Regular Unleaded, Prov. Tax = 15.5 |
| 2024 | 2024-01-01 | 2024-12-31 | 0.155 | 0 | [2024/fuel-ns-price-schedule-january.txt][schedule-2024], PDF p. 1, effective January 5: Zone 1, Regular Unleaded, Prov. Tax = 15.5 |

The legal source for every provincial row is
[2019/fuel-ns-revenue-act-regulations.txt][regulations], **Part I → Payment of tax → section 6(1)**:
“15 5/10 cents per litre”. The local-tax source for every row is
[2019/fuel-ns-halifax-fuel-tax-authority.txt][halifax], page 10, explained below.
The source indexes record the original URLs, fetch dates and SHA-256 hashes.

## Continuity and changes checked

The provincial [Revenue Act Regulations](https://novascotia.ca/just/regulations/regs/revregs.htm)
set the ordinary gasoline rate in section 6(1). The Registrar's **Legislative History → Amendments by
Provision** table records only **N.S. Reg. 53/2002** against that subsection, with no later amendment.
The **Source Law** table lists just two amendments to these regulations during 2019–2024:
N.S. Reg. 91/2020, effective July 1, 2020, and N.S. Reg. 90/2022, effective May 10, 2022.
Neither changes section 6(1). The former affects fees and vaping provisions; the latter changes fuel
administration, definitions and records. Both tables are retained in [the cached consolidation][regulations].
This legal history establishes the unchanged rate between the annual observations, including the days
before each year's first January pump-price schedule. There is no ordinary gasoline-tax change in
2019, 2020, 2021, 2022, 2023 or 2024 requiring a new effective-date entry.

The province describes its online consolidation as unofficial reference text and directs readers to
the Royal Gazette for the official instruments. Its amendment history and the independently published
NSUARB schedules agree on the rate; this note does not treat a current rate alone as historical evidence.

## Halifax: no additional gasoline tax

The municipal [Tax Reform Committee document](https://legacycontent.halifax.ca/taxreform/documents/ConceptsinTaxReformProposal-May2008.pdf),
page 10, **Should there be a Municipal Fuel Tax?**, states:

> Nova Scotia municipalities do not have the authority to levy a fuel tax.

That is an explicit municipal statement predating the research period. Each of the six contemporary
provincial price schedules above shows the same 15.5¢/L tax for Halifax's Zone 1 and all other zones,
without a local gasoline-tax addition. NRCan's
[Fuel Consumption Levies in Canada](https://prod-natural-resources.azure.cloud.nrcan-rncan.gc.ca/domestic-international-markets/fuel-consumption-levies-canada),
**How are fuels taxed? → Fixed taxes**, names Vancouver, Victoria and Montréal as the municipalities
with gasoline taxes; Halifax is absent. The [cached NRCan page][nrcan] is current (its table says updated
September 2, 2026), so it corroborates local-tax coverage rather than supplying historical provincial rates.
Together these official sources support no Halifax regional or municipal gasoline levy throughout 2019–2024.
The zero in the table is represented by omitting `regional`, consistent with 2025.

## YAML for integration

The existing `fuelRate` schema uses a scalar for a whole year without a rate change. All six years
therefore use the same shape as `data/years/2025/provinces/NS.yaml`. No `estimated: true` is needed.

### 2019

```yaml
fuelTax: {gasoline: 0.155}
```

### 2020

```yaml
fuelTax: {gasoline: 0.155}
```

### 2021

```yaml
fuelTax: {gasoline: 0.155}
```

### 2022

```yaml
fuelTax: {gasoline: 0.155}
```

### 2023

```yaml
fuelTax: {gasoline: 0.155}
```

### 2024

```yaml
fuelTax: {gasoline: 0.155}
```

## Check against 2025

The December 31, 2024 provincial rate is $0.155/L, matching the opening 2025 rate in
`data/years/2025/provinces/NS.yaml` and [the 2025 verification note](../7-fuel-2025.md).
The existing [January 15, 2025 NSUARB schedule][schedule-2025], PDF page 1, Zone 1, Regular Unleaded,
also publishes 15.5 in its provincial-tax column. The unchanged section 6(1) bridges the year boundary.
Both 2024 and 2025 omit `regional` for Halifax. There is no discrepancy, estimate, unsourced rate or open question.

Application YAML, engine, schema, tests and golden fixtures are left for the later all-jurisdiction integration PR.

[regulations]: ../2019/sources/fuel-ns-revenue-act-regulations.txt
[halifax]: ../2019/sources/fuel-ns-halifax-fuel-tax-authority.txt
[schedule-2019]: ../2019/sources/fuel-ns-price-schedule-january.txt
[schedule-2020]: ../2020/sources/fuel-ns-price-schedule-january.txt
[schedule-2021]: ../2021/sources/fuel-ns-price-schedule-january.txt
[schedule-2022]: ../2022/sources/fuel-ns-price-schedule-january.txt
[schedule-2023]: ../2023/sources/fuel-ns-price-schedule-january.txt
[schedule-2024]: ../2024/sources/fuel-ns-price-schedule-january.txt
[nrcan]: ../2024/sources/fuel-ns-nrcan-local-tax-coverage.txt
[schedule-2025]: ../2025/sources/nsuarb-gasprice-251.txt
