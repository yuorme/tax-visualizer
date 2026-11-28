# #236 stage 1: Saskatchewan gasoline fuel tax, 2019–2024

Saskatchewan's ordinary gasoline tax is **$0.15/L throughout every calendar year from 2019 through 2024**.
There are no rate changes, temporary cuts, holidays or expiry dates within this period. **Saskatoon has no
additional regional or municipal gasoline tax**, so all six years use a scalar and omit `regional`.

Saskatoon is `propertyTax.city` in each of the six historical SK YAML files. This note supplies stage 2 inputs
only. Carbon pricing, sales tax on fuel, federal excise and diesel are outside this collection.
The existing [2025 verification note](../7-fuel-2025.md),
[2025 SK YAML](../../../data/years/2025/provinces/SK.yaml) and
[`fuelRate` schema comment](../../../src/data/schema.ts) establish the units and scalar/schedule convention.

## Official evidence

- **Rate and continuity:** [fuel-sk-fuel-tax-act.txt][act], The Fuel Tax and Road Use Charge Act,
  PDF/printed page 8, section 8(a), expressly sets the ordinary gasoline rate at $0.15 per litre.
  Section 8's amendment annotation lists the original 2000 enactment and 2005, chapter 14, section 3;
  there is no later amendment to the rate section. The cover, PDF page 1, lists amendments through 2024.
  This establishes the rate's continuity across 2019–2024 rather than projecting today's rate backward.
  Section 3, PDF page 5, imposes the provincial tax on recipients; section 8 has no Saskatoon surcharge.
- **Municipal authority:** [fuel-sk-saskatoon-tax-authority.txt][city], City of Saskatoon,
  November 30, 2015 revised budget agenda, Attachment 1, *Paying for City Services*.
  Section 1, PDF page 79 (paper page 5), identifies The Cities Act as the source of the City's authority.
  Section 4, PDF page 95 (paper page 21), states that the City is
  “unable to levy a tax on income, retail sales, and fuel consumption”.
  The municipal-authority statement and the continuing provincial rate provision support omitting a
  Saskatoon municipal/regional gasoline component throughout 2019–2024, as in 2025.
- **2025 corroboration:** [fuel-sk-general-information.txt][bulletin], Ministry of Finance information
  bulletin FT-1, revised July 2025, section A, PDF/printed page 2, fuel-rate table:
  “Gasoline & Gasohol 15¢”. This independently confirms the rate carried into 2025.

All three publications are official sources. The statute's consolidation carries the standard disclaimer that
original enactments govern interpretation. Its section-specific amendment annotations supply the historical
check; the ministry bulletin corroborates the administered rate. No secondary source or estimate is used.
The $0.15/L amount is stated directly in the Act; converting 15 cents to dollars gives the same exact amount.

## Rate periods

Each row covers January 1 through December 31, inclusive. January 1 is the opening boundary for that year's
data, not a newly enacted effective date. The same continuing legal provision supports all six years.
The source links name the cached files; the source indexes retain original URLs, fetch dates and hashes.

| Year | From-date | Provincial gasoline $/L | Saskatoon regional/municipal tax | Cached source, page/section and quote or figure location |
| --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 0.15 | None | [fuel-sk-fuel-tax-act.txt][act], PDF p. 8, §8(a): “$0.15 per litre”; amendment annotation immediately below §8. [City authority][city], PDF p. 95, §4. |
| 2020 | 2020-01-01 | 0.15 | None | [fuel-sk-fuel-tax-act.txt][act], PDF p. 8, §8(a), gasoline amount; §8 amendment annotation ends in 2005. [City authority][city], PDF p. 95, §4. |
| 2021 | 2021-01-01 | 0.15 | None | [fuel-sk-fuel-tax-act.txt][act], PDF p. 8, §8(a), gasoline amount; §8 amendment annotation ends in 2005. [City authority][city], PDF p. 95, §4. |
| 2022 | 2022-01-01 | 0.15 | None | [fuel-sk-fuel-tax-act.txt][act], PDF p. 8, §8(a), gasoline amount; §8 amendment annotation ends in 2005. [City authority][city], PDF p. 95, §4. |
| 2023 | 2023-01-01 | 0.15 | None | [fuel-sk-fuel-tax-act.txt][act], PDF p. 8, §8(a), gasoline amount; §8 amendment annotation ends in 2005. [City authority][city], PDF p. 95, §4. |
| 2024 | 2024-01-01 | 0.15 | None | [fuel-sk-fuel-tax-act.txt][act], PDF p. 8, §8(a), gasoline amount; cover p. 1 includes 2024 amendments, none to §8. [City authority][city], PDF p. 95, §4. |

## Changes and temporary-relief check

There is no ordinary gasoline rate change to date within January 1, 2019–December 31, 2024:
[section 8(a) and its amendment annotation](https://pubsaskdev.blob.core.windows.net/pubsask-prod/700/F23-21.pdf)
continue the same $0.15/L rate across the entire interval. No temporary cut, tax holiday or subsequent
restoration appears in that continuing rate provision. There is therefore no effective-date announcement
or start/end pair to encode. The Act's 2021 title change is identified on its cover and does not amend section 8.

## Ready-to-paste YAML

Each block follows 2025's `fuelTax` shape. The province's published rate requires no `estimated: true` flag.
There is no regional component to add. The integration should also cite the official sources above in `sources`.

### 2019

```yaml
fuelTax: {gasoline: 0.15}   # $ per litre; no Saskatoon regional/municipal gasoline tax
```

### 2020

```yaml
fuelTax: {gasoline: 0.15}   # $ per litre; no Saskatoon regional/municipal gasoline tax
```

### 2021

```yaml
fuelTax: {gasoline: 0.15}   # $ per litre; no Saskatoon regional/municipal gasoline tax
```

### 2022

```yaml
fuelTax: {gasoline: 0.15}   # $ per litre; no Saskatoon regional/municipal gasoline tax
```

### 2023

```yaml
fuelTax: {gasoline: 0.15}   # $ per litre; no Saskatoon regional/municipal gasoline tax
```

### 2024

```yaml
fuelTax: {gasoline: 0.15}   # $ per litre; no Saskatoon regional/municipal gasoline tax
```

## 2025 continuity and integration check

The December 31, 2024 rate of **$0.15/L** exactly matches 2025's opening `fuelTax.gasoline: 0.15`.
Neither period has a Saskatoon regional component. FT-1's July 2025 table, cited above, and the existing
[archived 2025 ministry rate page](../2025/sources/saskatchewan-fuel-tax.txt), gasoline rate bullet, agree.
No transition adjustment is needed. For each year, 1,000 litres incurs exactly $150 in provincial gasoline tax;
2020 and 2024 being leap years does not change a scalar rate. There are no estimates, missing rates,
schema changes or open questions for this collection.

## Cache provenance

Shared historical evidence is cached once under 2019 and linked across the six years. The July 2025 bulletin
is cached under 2024 for the year-end continuity check; its revision date is explicit, and the statute supplies
the historical applicability. Existing 2025 sources are reused unchanged.

All new extracts were produced with `npm run fetch-source`. Full downloads of the City's 88 MiB agenda were
truncated by the server/connection. Its complete original was retrieved using HTTP byte-range requests with
matching ETags and verified response ranges and lengths, then supplied to the unmodified fetch-source script
through a temporary fetch adapter. The cached SHA-256 hashes that complete original; only PDF pages 79 and 95
are retained as text. The rate Act and FT-1 were downloaded directly by the script.

[act]: ../2019/sources/fuel-sk-fuel-tax-act.txt
[city]: ../2019/sources/fuel-sk-saskatoon-tax-authority.txt
[bulletin]: ../2024/sources/fuel-sk-general-information.txt
