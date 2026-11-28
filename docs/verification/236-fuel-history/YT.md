# #236 stage 1: Yukon gasoline fuel tax, 2019–2024

Yukon's ordinary gasoline tax is **$0.062/L throughout every calendar year from 2019 through 2024**.
There are no rate changes, temporary cuts, tax holidays or restoration dates within this period.
**Whitehorse has no additional regional or municipal gasoline tax**, so every year uses a scalar and omits
`regional`. All six historical YT YAML files identify Whitehorse as `propertyTax.city`.

This note supplies inputs for the later integration pull request. The units and scalar/schedule convention follow
the [2025 verification note](../7-fuel-2025.md),
[2025 YT YAML](../../../data/years/2025/provinces/YT.yaml) and
[`fuelRate` schema comment](../../../src/data/schema.ts).
Carbon pricing, sales tax on fuel, federal excise and diesel are outside this collection.

## Official evidence

- **Historical rate:** [fuel-yt-historical-tax-rates.txt][history], Government of Yukon, *Yukon historical tax
  rates*, updated February 8, 2024, PDF page 2 of 3. In the **Fuel Tax Rates (per litre)** table, the
  **Gasoline Tax Rate** row under **Effective Date: July 1993** is **$0.062**. No later effective-date column
  appears. This is an official rate history covering the requested years through its 2024 update.
- **Legal rate:** [fuel-yt-fuel-oil-tax-act.txt][act], *Fuel Oil Tax Act*, RSY 2002, c. 97, section 3(1)(d),
  PDF page 7 of 22 (printed page 3), sets the residual ordinary fuel rate at
  “six and two-tenths cents per litre”. Section 2, PDF page 6 (printed page 2), imposes the tax on fuel
  purchased in Yukon. Section 4's listed exemptions, PDF page 7, do not exempt ordinary road gasoline.
  The consolidation includes amendments through 2023; its general section 3 annotation includes a 2019
  amendment, so the historical rate table independently establishes rate continuity.
- **Whitehorse regional/municipal check:** [fuel-yt-municipal-act.txt][municipal], *Municipal Act*, RSY 2002,
  c. 154, section 246, PDF page 125 of 192 (printed page 109), authorizes real-property and local-improvement
  taxes. Sections 247–248, PDF page 126 (printed page 110), concern seniors' property-tax deferrals and municipal
  service charges. These provisions contain no gasoline-consumption taxing power or Whitehorse fuel surcharge.
  Their amendment annotations end at SY 2015, c. 12, s. 85; the consolidation's information page, PDF page 2,
  includes amendments through 2024. This unchanged framework and the territory-wide rate support the historical
  conclusion that no Whitehorse regional/municipal gasoline tax applied in 2019–2024.
- **Independent corroboration and 2025 continuity:** the existing official
  [Yukon rate page archived July 11, 2025][rates2025], **Current fuel tax rates in the Yukon**, gasoline bullet,
  states **6.2 cents per litre** and identifies April 5, 2018 as its rate-content update date. It agrees with the
  historical table and the Act across the 2024/2025 boundary. The existing
  [NRCan consumption-levies extract][nrcan], **How are fuels taxed? / Fixed taxes**, identifies Vancouver,
  Victoria and Montreal as the three municipalities applying gasoline taxes; Whitehorse is absent.
  That later NRCan publication corroborates the municipal conclusion; the unchanged Yukon legislation supplies
  the historical check.

The statutory documents are Yukon Legislative Counsel Office consolidations, whose covers describe them as
unofficial reading copies of the legislation. The municipal copy is hosted by the Village of Carmacks, an official
Yukon municipality. The rate history and Yukon tax-administration page are official territorial publications.
No secondary source or estimated rate is used. Converting 6.2 cents to $0.062 is an exact unit conversion.
The no-surcharge conclusion is a reading of the published taxing provisions and the official municipal list,
not an estimated positive regional rate.

## Rate periods

Each row covers January 1 through December 31, inclusive. The from-date is the opening boundary for that
calendar year's data, not a newly enacted rate date. The prior rate change is listed as July 1993 in the
official history; its exact day is outside the requested period and is not needed for these scalar inputs.

| Year | From-date | Territorial gasoline $/L | Whitehorse regional/municipal tax | Source file, page/section and figure location |
| --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 0.062 | None | [fuel-yt-historical-tax-rates.txt][history], PDF p. 2, Fuel Tax Rates, Gasoline Tax Rate / July 1993: $0.062. [Act][act], PDF p. 7, §3(1)(d). [Municipal powers][municipal], PDF pp. 125–126, §§246–248. |
| 2020 | 2020-01-01 | 0.062 | None | [fuel-yt-historical-tax-rates.txt][history], PDF p. 2, Fuel Tax Rates, Gasoline Tax Rate / July 1993: $0.062. [Act][act], PDF p. 7, §3(1)(d). [Municipal powers][municipal], PDF pp. 125–126, §§246–248. |
| 2021 | 2021-01-01 | 0.062 | None | [fuel-yt-historical-tax-rates.txt][history], PDF p. 2, Fuel Tax Rates, Gasoline Tax Rate / July 1993: $0.062. [Act][act], PDF p. 7, §3(1)(d). [Municipal powers][municipal], PDF pp. 125–126, §§246–248. |
| 2022 | 2022-01-01 | 0.062 | None | [fuel-yt-historical-tax-rates.txt][history], PDF p. 2, Fuel Tax Rates, Gasoline Tax Rate / July 1993: $0.062. [Act][act], PDF p. 7, §3(1)(d). [Municipal powers][municipal], PDF pp. 125–126, §§246–248. |
| 2023 | 2023-01-01 | 0.062 | None | [fuel-yt-historical-tax-rates.txt][history], PDF p. 2, Fuel Tax Rates, Gasoline Tax Rate / July 1993: $0.062. [Act][act], PDF p. 7, §3(1)(d). [Municipal powers][municipal], PDF pp. 125–126, §§246–248. |
| 2024 | 2024-01-01 | 0.062 | None | [fuel-yt-historical-tax-rates.txt][history], PDF p. 2, Fuel Tax Rates, Gasoline Tax Rate / July 1993: $0.062. [2025 rate page][rates2025], gasoline bullet. [Municipal powers][municipal], PDF pp. 125–126, §§246–248. |

## Changes and temporary-relief check

There is no ordinary gasoline rate change between January 1, 2019 and December 31, 2024 to encode:
the [official historical rate table](https://yukon.ca/sites/yukon.ca/files/fin/fin-historical-tax-rates.pdf)
continues the July 1993 rate, while
[section 3(1)(d) of the Fuel Oil Tax Act](https://laws.yukon.ca/cms/images/LEGISLATION/PRINCIPAL/2002/2002-0097/2002-0097_3.pdf)
and the [official 2025 rate-page snapshot](https://web.archive.org/web/20250711190021/https://yukon.ca/en/fuel-tax-rates)
agree on 6.2 cents per litre. The published history contains no temporary cut or tax holiday in 2019–2024,
and no restoration date is required. The January 1 rows above must not be interpreted as rate-change announcements.

## Ready-to-paste YAML

These use the same shape as 2025 and need no `estimated: true` flag or `regional` field.
The integration should add the official source URLs above to each year's `sources` list.

### 2019

```yaml
fuelTax: {gasoline: 0.062}   # $ per litre; no Whitehorse regional/municipal gasoline tax
```

### 2020

```yaml
fuelTax: {gasoline: 0.062}   # $ per litre; no Whitehorse regional/municipal gasoline tax
```

### 2021

```yaml
fuelTax: {gasoline: 0.062}   # $ per litre; no Whitehorse regional/municipal gasoline tax
```

### 2022

```yaml
fuelTax: {gasoline: 0.062}   # $ per litre; no Whitehorse regional/municipal gasoline tax
```

### 2023

```yaml
fuelTax: {gasoline: 0.062}   # $ per litre; no Whitehorse regional/municipal gasoline tax
```

### 2024

```yaml
fuelTax: {gasoline: 0.062}   # $ per litre; no Whitehorse regional/municipal gasoline tax
```

## 2025 continuity and integration check

The December 31, 2024 rate of **$0.062/L** exactly matches the opening 2025 `fuelTax.gasoline: 0.062`.
Both omit `regional`. There is no transition adjustment. At 1,000 litres per year, each year's territorial
gasoline tax is exactly **$62**; the 2020 and 2024 leap years do not affect a scalar rate.
There are no estimates, unsourced rates, schema changes or open questions for this collection.

## Cache provenance

The historical table and Fuel Oil Tax Act are cached once under 2019 and shared across all six years.
The Municipal Act is cached under 2024. All three new extracts were made with `npm run fetch-source`;
their source-index rows retain retrieval URLs, fetch dates and original-file SHA-256 hashes.
Direct downloads from Yukon.ca and laws.yukon.ca returned HTTP 403 Cloudflare challenges, so the official
history and fuel statute were fetched from Internet Archive snapshots of the original government URLs,
dated October 9 and July 6, 2024 respectively. The municipal statute downloaded directly from Carmacks.ca.
The existing 2025 Yukon and NRCan extracts are reused unchanged. No mirror of uncertain provenance is retained.

[history]: ../2019/sources/fuel-yt-historical-tax-rates.txt
[act]: ../2019/sources/fuel-yt-fuel-oil-tax-act.txt
[municipal]: ../2024/sources/fuel-yt-municipal-act.txt
[rates2025]: ../2025/sources/yukon-fuel-tax-rates.txt
[nrcan]: ../2025/sources/nrcan-fuel-consumption-levies.txt
