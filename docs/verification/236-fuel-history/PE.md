# #236 stage 1: Prince Edward Island gasoline fuel tax, 2019–2024

PE's ordinary gasoline tax is **$0.0968/L throughout 2019** and **$0.0847/L throughout 2020–2024**.
There are no changes within any of these calendar years, temporary cuts, tax holidays or restorations.
**Charlottetown has no additional regional or municipal gasoline tax** in this period; omit `regional`.

Charlottetown is `propertyTax.city` in each year's PE YAML. This note supplies stage 2 inputs only.
Carbon pricing, sales tax on fuel, federal excise and diesel are outside this collection.
The existing [2025 verification note](../7-fuel-2025.md),
[2025 PE YAML](../../../data/years/2025/provinces/PE.yaml) and
[`fuelRate` schema comment](../../../src/data/schema.ts) establish dollars per litre and the scalar/schedule shape.

## Rate periods

Each row runs through December 31, inclusive. For 2021–2024, January 1 is the opening boundary of that year's
data, not a new legal effective date: the underlying rate took effect January 1, 2020.
All amounts are published official rates. Dividing cents by 100 is an exact unit conversion, not an estimate.

| Year | From-date | Provincial gasoline $/L | Charlottetown regional/municipal tax | Cached source, page/section and direct quote or figure location |
| --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 0.0968 | None | [fuel-pe-historical-rates.txt][history], PDF p. 1, 2019 row: `2019 01-Jan-19 9.68`; [fuel-pe-notice-302.txt][notice302], PDF p. 1, provincial-rate table, gasoline row under effective January 1, 2019. |
| 2020 | 2020-01-01 | 0.0847 | None | [fuel-pe-notice-302.txt][notice302], PDF p. 1, provincial-rate table, gasoline row under effective January 1, 2020: “8.47 cents”; [fuel-pe-historical-rates.txt][history], PDF p. 1, 2020 row. |
| 2021 | 2021-01-01 | 0.0847 | None | [fuel-pe-historical-rates.txt][history], PDF p. 1, 2021 row, date `01-Jan-20`, gasoline `8.47`. |
| 2022 | 2022-01-01 | 0.0847 | None | [fuel-pe-historical-rates.txt][history], PDF p. 1, 2022 row, date `01-Jan-20`, gasoline `8.47`; [fuel-pe-notice-309.txt][notice309], PDF p. 1, gasoline row, first rate column: `$0.0847`, heading “(no change)”. |
| 2023 | 2023-01-01 | 0.0847 | None | [fuel-pe-historical-rates.txt][history], PDF p. 1, 2023 row, date `01-Jan-20`, gasoline `8.47`. |
| 2024 | 2024-01-01 | 0.0847 | None | [fuel-pe-historical-rates.txt][history], PDF p. 1, 2024 row, date `01-Jan-20`, gasoline `8.47`; [fuel-pe-irac-pw24-052.txt][irac2024], PDF p. 6, regular gasoline row, PEI provincial-tax column `8.47`. |

## Changes and continuity

- **January 1, 2019:** the rate fell from 13.1 to 9.68 cents/L; the
  [official historical table](https://www.princeedwardisland.ca/sites/default/files/publications/fuel_tax_rates_-_historical.pdf)
  supplies the old/new amounts and the January 1 effective date, while
  [Gasoline Tax Notice 293](https://www.princeedwardisland.ca/sites/default/files/publications/gtn_293_gas_tax_refund_jan_2019.pdf)
  (December 2018), cached as [fuel-pe-notice-293.txt][notice293], PDF p. 1, Introduction and Procedures,
  explicitly identifies the January 1, 2019 decrease and the December 31 inventory boundary.
- **January 1, 2020:** the rate fell from 9.68 to 8.47 cents/L;
  [Gasoline Tax Notice 302](https://www.princeedwardisland.ca/sites/default/files/publications/gtn_302_gas_tax_refund_jan_2020.pdf)
  (November 2019), cached above, PDF p. 1, Introduction and provincial-rate table, states both rates and dates
  and identifies Bill 58's amendment of the Gasoline Tax Act.
- **No further ordinary gasoline changes through December 31, 2024:** the historical table gives each of
  2020–2024 the same January 1, 2020 effective date and 8.47-cent rate. The already-cached
  [GTN 298 / CLN 109][notice298], PDF p. 1, gasoline row and first rate-column heading, explicitly leaves the
  ordinary tax unchanged on April 1, 2019. [GTN 309 / CLN 121][notice309], PDF p. 1, does the same on
  May 9, 2022. Neither combined notice creates an ordinary-fuel rate period. There is no temporary-cut expiry
  or holiday end to encode within 2019–2024.

The two reductions start on January 1, so every year uses a single number rather than a dated list.
The historical table's separate row for every target year avoids extrapolating a current rate backward.

## Charlottetown: no regional or municipal gasoline component

The following official records support omitting `regional` for all six years:

- [fuel-pe-municipal-government-act.txt][municipal], Municipal Government Act, November 29, 2023
  consolidation, PDF/printed pp. 84–88, Part 6, Division 2, sections 159–163, sets out municipal revenue powers:
  real-property taxation, the tourism-accommodation levy, fees and utility charges. It contains no gasoline
  consumption levy. The section annotations for all five provisions cite their original 2016 enactment,
  with no intervening amendments to these revenue provisions.
- [fuel-pe-irac-january-2019.txt][irac2019], January 1, 2019 approved-price page, opening paragraph and
  pump-price table, publishes one set of gasoline pump-price ranges across PEI, without a Charlottetown
  or regional exception.
- [fuel-pe-irac-pw24-052.txt][irac2024], December 27, 2024 order, PDF p. 5, Dealer Schedule,
  itemizes the province-wide all-brands retail calculation. It lists provincial tax, federal excise,
  federal fuel charge and HST, with no municipal/regional tax line or geographical surcharge.
  PDF p. 6 separately labels provincial gasoline tax at 8.47 cents/L.

The absence of a Charlottetown levy is a conclusion from these revenue provisions and regulated pricing
records, consistent with the existing 2025 evidence, rather than a quoted municipal zero-rate declaration.
The provincial historical rate table covers every intervening year; the municipal provisions and the IRAC
records establish no separate local component. No regional amount is estimated or added to the provincial rate.

## Ready-to-paste YAML

Each block follows 2025's shape. No `estimated: true` flag or `regional` component is needed.
The integration should also add the official sources above to each year's `sources` list.

### 2019

```yaml
fuelTax: {gasoline: 0.0968}   # $ per litre; effective January 1, 2019; no Charlottetown surcharge
```

### 2020

```yaml
fuelTax: {gasoline: 0.0847}   # $ per litre; effective January 1, 2020; no Charlottetown surcharge
```

### 2021

```yaml
fuelTax: {gasoline: 0.0847}   # $ per litre; unchanged since January 1, 2020
```

### 2022

```yaml
fuelTax: {gasoline: 0.0847}   # $ per litre; unchanged since January 1, 2020
```

### 2023

```yaml
fuelTax: {gasoline: 0.0847}   # $ per litre; unchanged since January 1, 2020
```

### 2024

```yaml
fuelTax: {gasoline: 0.0847}   # $ per litre; unchanged since January 1, 2020
```

## 2025 continuity and integration check

The **December 31, 2024 rate of $0.0847/L exactly matches 2025's opening rate**, `fuelTax.gasoline: 0.0847`.
The historical table's 2025 row and the existing
[archived July 2025 Finance rate page](../2025/sources/pei-gasoline-tax-rates.txt), current-rate section,
both confirm 8.47 cents/L effective January 1, 2020. Neither year has a Charlottetown regional component.
No transition adjustment is needed. At 1,000 litres, provincial ordinary gasoline tax is $96.80 in 2019
and $84.70 in each of 2020–2024. Leap years do not change a scalar rate.

All required rates and effective dates are sourced. There are no estimates, secondary sources, missing rate
periods, schema changes or open integration questions. Data, engine code, tests and goldens are unchanged.

## Cache provenance

New extracts were produced with `npm run fetch-source`; source indexes retain URLs, fetch dates and original
SHA-256 hashes. The shared historical table is cached once under 2019 and reused for all six years.
The notices are cached under their effective years, and the December 2024 IRAC order under 2024.
The municipal consolidation is cached under 2019 as shared historical evidence; its own November 2023 date
is explicit. The existing April 2019 notice and archived 2025 Finance page are reused unchanged.

[history]: ../2019/sources/fuel-pe-historical-rates.txt
[notice293]: ../2019/sources/fuel-pe-notice-293.txt
[notice298]: ../2019/sources/carbon-regional-pe-rates.txt
[notice302]: ../2020/sources/fuel-pe-notice-302.txt
[notice309]: ../2022/sources/fuel-pe-notice-309.txt
[municipal]: ../2019/sources/fuel-pe-municipal-government-act.txt
[irac2019]: ../2019/sources/fuel-pe-irac-january-2019.txt
[irac2024]: ../2024/sources/fuel-pe-irac-pw24-052.txt
