# #236 stage 1: Ontario gasoline tax, 2019–2024

Ontario charged **$0.147/L through June 30, 2022**, then **$0.09/L from July 1, 2022**.
Toronto is `propertyTax.city` in all six annual Ontario YAML files. It had no additional municipal or
regional gasoline tax in this period; omit `regional`, as in 2025.
This note covers ordinary unleaded gasoline only. Carbon pricing, sales tax and diesel are excluded.

## Rate periods

Dates are inclusive. Each January 1 row records the rate already in force at the start of that calendar year.
The Ministry of Finance's historical CSV publishes cents per litre for regular and premium unleaded gasoline;
both have the same rates. Dividing published cents by 100 is a unit conversion, not an estimate.

| Year | From | Through | Provincial $/L | Cached source and section | Figure location |
| --- | --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 2019-12-31 | 0.147 | [fuel-on-gasoline-rate-history.txt][rates], CSV | `2017-04-01` row, regular unleaded column: `14.7`; next row is `2020-01-01`. |
| 2020 | 2020-01-01 | 2020-12-31 | 0.147 | [fuel-on-gasoline-rate-history.txt][rates], CSV | `2020-01-01` row, regular unleaded column: `14.7`; next row is `2022-07-01`. |
| 2021 | 2021-01-01 | 2021-12-31 | 0.147 | [fuel-on-gasoline-rate-history.txt][rates], CSV | `2020-01-01` row, regular unleaded column: `14.7`; no 2021 rate row. |
| 2022 | 2022-01-01 | 2022-06-30 | 0.147 | [fuel-on-gasoline-rate-history.txt][rates], CSV | `2020-01-01` row remains applicable before the `2022-07-01` row. |
| 2022 | 2022-07-01 | 2022-12-31 | 0.09 | [fuel-on-gasoline-rate-history.txt][rates], CSV; [fuel-on-july-2022-cut.txt][cut], PDF p. 6, Schedule 2, s. 1 | CSV `2022-07-01` row, regular unleaded: `9`; Act inserts s. 2(1.1)(a), beginning July 1, 2022. |
| 2023 | 2023-01-01 | 2023-12-31 | 0.09 | [fuel-on-gasoline-rate-history.txt][rates], CSV; [fuel-on-extension-2023.txt][extension-2023], PDF p. 12, Schedule 3, s. 1 | CSV `2022-07-01` row: `9`; extension replaces the December 31, 2022 expiry with December 31, 2023. |
| 2024 | 2024-01-01 | 2024-12-31 | 0.09 | [fuel-on-gasoline-rate-history.txt][rates], CSV; [fuel-on-extension-june-2024.txt][extension-june-2024], PDF p. 17, Schedule 4, s. 2; [fuel-on-extension-december-2024.txt][extension-december-2024], PDF p. 16, Schedule 5, s. 1 | CSV `2022-07-01` row: `9`; successive extensions cover January–June and July–December 2024. |

The CSV's January 1, 2020 row changes Northern Ontario aviation fuel, while the unleaded gasoline columns
remain 14.7 cents. Likewise, its July 1, 2025 row retains 9 cents for unleaded gasoline. Neither creates an
additional gasoline rate period. The complete historical CSV is cached once under 2019 and reused for all years.
PDF page references count from the first sheet; printed page numbers are given below where useful.

## Effective date and temporary-cut history

- **July 1, 2022:** [Tax Relief at the Pumps Act, 2022, Schedule 2, s. 1](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2022/2022-04/b111ra_e.pdf)
  reduced gasoline tax by 5.7 cents per litre from July 1 through December 31, 2022, taking the published
  14.7-cent rate to the published 9-cent rate; Royal Assent was April 14, 2022 (cached PDF pp. 1, 6–7).
- **December 8, 2022:** [2022 c. 23, Schedule 3, ss. 1–2](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2022/2022-12/b036ra_e.pdf)
  took effect on Royal Assent and extended the cut's inclusive end from December 31, 2022 to December 31, 2023
  (cached PDF pp. 1, 12; printed p. 8), keeping the rate at 9 cents through all of 2023.
- **December 4, 2023:** [2023 c. 21, Schedule 4, ss. 2 and 5(1)](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2023/2023-12/b146ra_e.pdf)
  took effect on Royal Assent and extended the cut's inclusive end to June 30, 2024
  (cached PDF pp. 1, 17; printed p. 11), preserving 9 cents from January 1, 2024.
- **May 16, 2024:** [2024 c. 12, Schedule 5, ss. 1–2](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2024/2024-05/b180ra_e.pdf)
  took effect on Royal Assent and extended the cut's inclusive end to December 31, 2024
  (cached PDF pp. 1, 16; printed p. 12), preserving 9 cents from July 1, 2024.
- **November 6, 2024:** [2024 c. 20, Schedule 8, ss. 1–2](https://www.ola.org/sites/default/files/node-files/bill/document/pdf/2024/2024-11/b216ra_e_1.pdf)
  took effect on Royal Assent and extended the cut's inclusive end to June 30, 2025
  ([cached PDF pp. 1, 28][extension-june-2025]; printed p. 22), preserving 9 cents into 2025.

Every extension became law before the preceding expiry. Consequently no scheduled restoration to 14.7 cents
actually occurred in 2022–2024, and there was no zero-rate holiday. The only change in the rate paid in these
six years was July 1, 2022; extension enactments do not require extra entries in a dated rate list.

## Toronto municipal and regional check

The City's [official account of its taxing powers](https://www.toronto.ca/city-government/accountability-operations-customer-service/city-administration/city-managers-office/intergovernmental-affairs/city-of-toronto-act/)
states that the City of Toronto Act came into force January 1, 2007 and that new taxes are prohibited in
specified fields, including gas tax. The relevant figure location in
[fuel-on-toronto-tax-powers.txt][toronto] is **General**, the bullet beginning
“Broad permissive authority to raise new taxes except in areas specifically prohibited”.
This supports the absence of a Toronto municipal gasoline tax throughout 2019–2024.

Ontario's Gas Tax Program is a distribution of existing provincial gasoline-tax revenue to municipal transit.
The [Financial Accountability Office's September 2024 report](https://fao-on.org/wp-content/uploads/report/transit-subsidies-2024/Transit-Subsidies-EN.pdf)
explains that funding arrangement and its two-cents-per-litre funding envelope, and identifies Toronto as a
recipient. See [fuel-on-gas-tax-transit-allocation.txt][allocation], PDF p. 30 / printed p. 27,
**Ontario Gas Tax Program**, first two paragraphs. This funding allocation does not add a regional or
municipal levy to the published province-wide gasoline rate. Together with the complete provincial rate
history and the City's stated prohibition, these official sources support no additional Toronto-area
gasoline tax for any of the six years. No `regional` entry or estimated regional amount is needed.

## YAML for integration

All amounts are directly published official rates; none requires `estimated: true`.
The blocks deliberately preserve the July 2022 effective date for calendar-day weighting.

### 2019

```yaml
fuelTax: {gasoline: 0.147}
```

### 2020

```yaml
fuelTax: {gasoline: 0.147}
```

### 2021

```yaml
fuelTax: {gasoline: 0.147}
```

### 2022

```yaml
fuelTax:
  gasoline:
    - {from: "2022-01-01", rate: 0.147}
    - {from: "2022-07-01", rate: 0.09}
```

### 2023

```yaml
fuelTax: {gasoline: 0.09}
```

### 2024

```yaml
fuelTax: {gasoline: 0.09}
```

As an independent integration check, 2022 has 181 days at $0.147/L and 184 days at $0.09/L:
`(181 × 0.147 + 184 × 0.09) / 365 = $0.1182657534246575/L`.
That is the calendar-day average, not a replacement for the dated YAML schedule.

## Check against 2025 and remaining questions

The December 31, 2024 rate is $0.09/L, exactly matching the January 1, 2025 rate in
`data/years/2025/provinces/ON.yaml` (`fuelTax: {gasoline: 0.09}`) and
[the 2025 verification note](../7-fuel-2025.md). The November 2024 extension above legally bridges the year
boundary. Both years omit `regional` for Toronto. There is no discrepancy, estimate, unsourced rate or open question.

No data, engine, schema, tests or golden files change in this stage. The later integration pull request
will add fuel data only once every jurisdiction's note is available.

[rates]: ../2019/sources/fuel-on-gasoline-rate-history.txt
[toronto]: ../2019/sources/fuel-on-toronto-tax-powers.txt
[cut]: ../2022/sources/fuel-on-july-2022-cut.txt
[extension-2023]: ../2022/sources/fuel-on-extension-2023.txt
[extension-june-2024]: ../2023/sources/fuel-on-extension-june-2024.txt
[extension-december-2024]: ../2024/sources/fuel-on-extension-december-2024.txt
[extension-june-2025]: ../2024/sources/fuel-on-extension-june-2025.txt
[allocation]: ../2024/sources/fuel-on-gas-tax-transit-allocation.txt
