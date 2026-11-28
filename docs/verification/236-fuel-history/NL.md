# #236 stage 1: Newfoundland and Labrador gasoline tax, 2019–2024

NL charged **$0.165/L through November 6, 2020**, **$0.145/L from November 7, 2020 through June 1, 2022**,
and **$0.075/L from June 2, 2022 through December 31, 2024**. These are Finance's published effective dates;
the November 2020 collection date and legislative assent date are distinguished below.
St. John's is `propertyTax.city` in all six annual NL YAML files. No additional municipal or regional
gasoline tax applied there; omit `regional`, matching 2025.
This note covers ordinary gasoline tax only. Carbon pricing, sales tax on fuel and diesel are excluded.

## Rate periods

Dates are inclusive. January 1 entries carry forward the rate already in force, except the January 2019
opening rate, which was itself effective that day. The Finance historical table states all three rates
directly in dollars per litre. Its complete history is cached once under 2019 and reused across all six years.
PDF page numbers below count from the first sheet. Cents divided by 100 is a unit conversion, not an estimate.

| Year | From | Through | Provincial $/L | Cached source and page or section | Figure location |
| --- | --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 2019-12-31 | 0.165 | [fuel-nl-gasoline-rate-history.txt][rates], **Provincial Motive Fuel Tax Rates**; [fuel-nl-january-2019-law.txt][law-2019], ss. 23, 33(1) | Gasoline row: `0.165`, column effective Jan. 1, 2019 to Nov. 6, 2020; law replaces s. 51(e) with $0.165/L effective January 1, 2019. |
| 2020 | 2020-01-01 | 2020-11-06 | 0.165 | [fuel-nl-gasoline-rate-history.txt][rates], **Provincial Motive Fuel Tax Rates**; [fuel-nl-november-2020-cut.txt][cut-2020], PDF p. 2 | Historical Gasoline row: `0.165`; bulletin's ordinary gasoline table gives `16.5 cents` through November 6, 2020. |
| 2020 | 2020-11-07 | 2020-12-31 | 0.145 | [fuel-nl-november-2020-cut.txt][cut-2020], PDF p. 2, **GASOLINE TAX CREDIT ON RETAILER INVENTORY AS AT NOVEMBER 7, 2020** | Effective-date sentence specifies 12:01 a.m., November 7, 2020; Gasoline row changes from `16.5 cents` to `14.5 cents`. |
| 2021 | 2021-01-01 | 2021-12-31 | 0.145 | [fuel-nl-gasoline-rate-history.txt][rates], **Provincial Motive Fuel Tax Rates** | Gasoline row: `0.145`, column effective Nov. 7, 2020 to Jun. 1, 2022; no 2021 gasoline-tax change. |
| 2022 | 2022-01-01 | 2022-06-01 | 0.145 | [fuel-nl-gasoline-rate-history.txt][rates], **Provincial Motive Fuel Tax Rates**; [fuel-nl-june-2022-cut-march-2024-update.txt][cut-2022], PDF p. 1 | Historical Gasoline row: `0.145`; bulletin's first table gives `14.5 cents` in effect until June 1, 2022. |
| 2022 | 2022-06-02 | 2022-12-31 | 0.075 | [fuel-nl-june-2022-law.txt][law-2022], ss. 1–2; [fuel-nl-june-2022-cut-march-2024-update.txt][cut-2022], PDF p. 1 | Law inserts s. 51(2)(b), $0.075/L, effective one day after June 1 assent; bulletin gives `7.5 cents` as of June 2, 2022. |
| 2023 | 2023-01-01 | 2023-12-31 | 0.075 | [fuel-nl-gasoline-rate-history.txt][rates], **Provincial Motive Fuel Tax Rates**; [fuel-nl-extension-march-2023.txt][extension-2023], s. 1; [fuel-nl-extension-march-2024.txt][extension-2024], s. 1 | Gasoline row: `0.075` from June 2, 2022; successive amendments extend the cut through March 31, 2023 and March 31, 2024. |
| 2024 | 2024-01-01 | 2024-12-31 | 0.075 | [fuel-nl-gasoline-rate-history.txt][rates], **Provincial Motive Fuel Tax Rates**; [fuel-nl-extension-march-2025.txt][extension-2025], s. 1; [fuel-nl-june-2022-cut-march-2024-update.txt][cut-2022], PDF p. 1 | Gasoline row: `0.075`; amendment extends the cut through March 31, 2025; updated bulletin confirms the continuing `7.5 cents`. |

The historical table also contains later changes outside 2019–2024. They do not belong in these schedules.
Likewise, carbon-rate changes shown on page 1 of the November 2020 bulletin are separate from the ordinary
gasoline-tax reduction on page 2. Do not add carbon or an announcement's HST-inclusive pump-price saving here.

## Changes, temporary reduction and extensions

- **January 1, 2019:** [2018 c. 40, ss. 23 and 33(1)](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2018/1840.chp.htm)
  replaced Revenue Administration Act s. 51 and set ordinary gasoline at $0.165/L from January 1, 2019
  ([cached law][law-2019]); this is the opening rate, with no further change during 2019.
- **November 7, 2020:** Finance's [RAA-CARBON-002, issued November 6, 2020](https://www.gov.nl.ca/fin/files/Gasoline-and-Carbon-Products-Information-Bulletin-RAA-CARBON-002-November-7-2020.pdf)
  specifies a reduction from 16.5 to 14.5 cents/L at 12:01 a.m. on November 7, 2020
  ([cached PDF p. 2][cut-2020]); the historical rate table independently repeats this effective date.
- **June 2, 2022:** [2022 c. 19, ss. 1–2](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2022/2219.chp.htm)
  temporarily reduced ordinary gasoline tax to $0.075/L through December 31, 2022, effective one day after
  Royal Assent on June 1, 2022 ([cached law][law-2022]); Finance's bulletin independently specifies
  12:01 a.m., June 2, 2022 ([cached PDF p. 1][cut-2022]).
- **November 9, 2022:** [2022 c. 30, s. 1](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2022/2230.chp.htm)
  extended the inclusive end from December 31, 2022 to March 31, 2023
  ([cached law][extension-2023]), preserving 7.5 cents/L into 2023.
- **March 27, 2023:** [2023 c. 3, s. 1](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2023/2303.chp.htm)
  extended the inclusive end to March 31, 2024 ([cached law][extension-2024]); the
  [March 13 announcement](https://www.gov.nl.ca/releases/2023/exec/0313n02/)
  explicitly gives the continuing 7.5-cent gasoline rate ([cached announcement][announcement-2023]).
- **March 13, 2024:** [2024 c. 2, s. 1](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2024/2402.chp.htm)
  extended the inclusive end to March 31, 2025 ([cached law][extension-2025]), following the
  [March 5 announcement](https://www.gov.nl.ca/releases/2024/fin/0305n03/)
  ([cached announcement][announcement-2024]); the March 21 bulletin confirms the revised end and rate.

Every extension was enacted before the preceding expiry. No restoration to 14.5 cents/L or zero-rate holiday
occurred during 2022–2024. Announcements describing an end at January 1, 2023 refer to the original cut's
December 31, 2022 inclusive statutory end. Section 7 of the
[Interpretation Act](https://www.assembly.nl.ca/legislation/sr/statutes/i19.htm)
([cached section 7][interpretation]) places expiry at the beginning of the following day.
Extensions change the expiry, not the rate, so they add no entries to the dated gasoline lists.

### November 2020 date discrepancy

[2020 c. 22, s. 1](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2020/2022.chp.htm)
([cached law][law-2020]) sets $0.145/L and records Royal Assent on **November 5, 2020**, without a separate
commencement provision. Finance's contemporaneous collection bulletin and historical rate table expressly
place the change on **November 7, 2020**. The proposed YAML follows that explicit tax-authority effective date.
The reason for the two-day difference was not established from the located publications; this is an open
legislative-versus-administrative timing question for review, not an inferred rate or an invented date.
Do not silently substitute the assent date for Finance's stated collection date.

## St. John's municipal and regional check

The six NL YAML files all name St. John's. NRCan's
[Fuel Consumption Levies in Canada](https://prod-natural-resources.azure.cloud.nrcan-rncan.gc.ca/domestic-international-markets/fuel-consumption-levies-canada),
**How are fuels taxed? → Fixed taxes**, identifies only Vancouver, Victoria and Montréal as municipalities
with additional gasoline taxes ([cached section][municipal-check]). This is a current national cross-check;
it does not, by itself, establish the historical position.

For historical coverage, the Assembly's City of St. John's Municipal Taxation Act consolidations cover
[May 31, 2017 through April 3, 2023](https://www.assembly.nl.ca/legislation/sr/pointintime/pitstatutes/pitc17-1.20230403.htm)
([cached Part I][municipal-2019]) and
[April 4, 2023 through December 3, 2024](https://www.assembly.nl.ca/legislation/sr/pointintime/pitstatutes/pitc17-1.20241203.htm)
([cached Part I][municipal-2023]). These are Assembly-hosted historical consolidations labelled
“not an official version”; their Part I lists property taxes, business-improvement levies, water taxes,
licence fees, deed-transfer fees and accommodation tax, with no gasoline consumption tax or regional fuel levy.
Section 24's business licence fee is an annual business charge, not a per-litre tax on household gasoline.

The [December 4, 2024 amending Act, 2024 c. 30, ss. 12–31](https://www.assembly.nl.ca/legislation/sr/annualstatutes/2024/2430.chp.htm)
([cached amendment][municipal-december-2024]) covers the remaining 2024 legislative change: affordable-housing
and administrative amendments introduce no gasoline levy. Read together with Finance's province-wide rate
history and NRCan's municipal list, these sources support no additional St. John's municipal or regional
gasoline tax in 2019–2024. Omit `regional` for all six years. This conclusion is a cross-check of the published
taxing provisions, not a claim that a current national table alone proves every historical year.

## YAML for integration

All proposed rates and schedule dates are stated in official Finance publications; none is estimated.
The November 2020 timing question above remains visible for review. The dated lists preserve the calendar-day
boundaries required by `fuelRate`; single-rate years use scalars, as in 2025.

### 2019

```yaml
fuelTax: {gasoline: 0.165}
```

### 2020

```yaml
fuelTax:
  gasoline:
    - {from: "2020-01-01", rate: 0.165}
    - {from: "2020-11-07", rate: 0.145}
```

### 2021

```yaml
fuelTax: {gasoline: 0.145}
```

### 2022

```yaml
fuelTax:
  gasoline:
    - {from: "2022-01-01", rate: 0.145}
    - {from: "2022-06-02", rate: 0.075}
```

### 2023

```yaml
fuelTax: {gasoline: 0.075}
```

### 2024

```yaml
fuelTax: {gasoline: 0.075}
```

For independent integration checks, 2020 has 311 days at $0.165/L and 55 days at $0.145/L in a leap year:
`(311 × 0.165 + 55 × 0.145) / 366 = $0.1619945355191257/L`.
2022 has 152 days at $0.145/L and 213 days at $0.075/L:
`(152 × 0.145 + 213 × 0.075) / 365 = $0.1041506849315068/L`.
These are calendar-day averages for checking the later integration, not replacement YAML rates.

## Check against 2025 and remaining questions

The December 31, 2024 rate is $0.075/L, matching the January 1, 2025 rate in
`data/years/2025/provinces/NL.yaml` (`fuelTax: {gasoline: 0.075}`) and the
[2025 verification note](../7-fuel-2025.md). The March 2024 extension legally bridges the year boundary.
The [March 3, 2025 announcement](https://www.gov.nl.ca/releases/2025/fin/0303n06/)
([existing 2025 cache][announcement-2025]) subsequently extended the same reduction through March 31, 2026.
Consequently the March 2024 bulletin's projected April 1, 2025 restoration did not occur.
Both years omit `regional` for St. John's.

There are no estimated or unsourced numerical rates and no rule-shape changes. The one open question is the
two-day difference between November 2020 assent and Finance's effective collection date, discussed above.
No data, engine, schema, tests or golden files change in this stage; the integration PR will add the YAML
after all jurisdictions' notes are available.

[rates]: ../2019/sources/fuel-nl-gasoline-rate-history.txt
[law-2019]: ../2019/sources/fuel-nl-january-2019-law.txt
[municipal-check]: ../2019/sources/fuel-nl-nrcan-municipal-tax-check.txt
[municipal-2019]: ../2019/sources/fuel-nl-st-johns-municipal-taxation-2017-2023.txt
[cut-2020]: ../2020/sources/fuel-nl-november-2020-cut.txt
[law-2020]: ../2020/sources/fuel-nl-november-2020-law.txt
[interpretation]: ../2020/sources/fuel-nl-interpretation-act.txt
[law-2022]: ../2022/sources/fuel-nl-june-2022-law.txt
[cut-2022]: ../2022/sources/fuel-nl-june-2022-cut-march-2024-update.txt
[extension-2023]: ../2022/sources/fuel-nl-extension-march-2023.txt
[extension-2024]: ../2023/sources/fuel-nl-extension-march-2024.txt
[announcement-2023]: ../2023/sources/fuel-nl-extension-2023-announcement.txt
[municipal-2023]: ../2023/sources/fuel-nl-st-johns-municipal-taxation-2023-2024.txt
[extension-2025]: ../2024/sources/fuel-nl-extension-march-2025.txt
[announcement-2024]: ../2024/sources/fuel-nl-extension-2024-announcement.txt
[municipal-december-2024]: ../2024/sources/fuel-nl-st-johns-december-2024-amendment.txt
[announcement-2025]: ../2025/sources/nl-gas-tax-reduction-continued.txt
