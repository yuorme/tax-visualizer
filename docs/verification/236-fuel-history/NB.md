# #236 stage 1: New Brunswick gasoline tax, 2019–2024

New Brunswick charged **$0.155/L through March 31, 2020**, then **$0.1087/L from April 1, 2020**.
Moncton is `propertyTax.city` in all six annual NB YAML files. No additional municipal or regional gasoline
tax applied there in 2019–2024; omit `regional`, as in 2025.
This note covers ordinary gasoline tax only. Carbon pricing, sales tax and diesel are outside its scope.
The clean-fuel compliance allowance in regulated prices is also excluded.

## Rate periods

Dates are inclusive. January 1 entries describe the rate already in force at the start of that calendar year.
The Finance and Treasury Board's refund application publishes the complete ordinary gasoline rate periods
from April 1, 2015 through March 31, 2020 and from April 1, 2020 onward. Its July 2023 revision, the regulator's
2020 announcement and Finance's continuing retailer guide agree. Published cents divided by 100 gives
dollars per litre; this unit conversion is not an estimate.

| Year | From | Through | Provincial $/L | Cached source and page/section | Figure location |
| --- | --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 2019-12-31 | 0.155 | [fuel-nb-refund-rate-history.txt][history], PDF p. 8, Gasoline and Motive Fuel Tax Rates | Gasoline row: `15.5¢`, column headed April 1, 2015 to March 31, 2020. |
| 2020 | 2020-01-01 | 2020-03-31 | 0.155 | [fuel-nb-refund-rate-history.txt][history], PDF p. 8, same table | Gasoline row: `15.5¢`, period ending March 31, 2020. |
| 2020 | 2020-04-01 | 2020-12-31 | 0.1087 | [fuel-nb-refund-rate-history.txt][history], PDF pp. 7–8; [fuel-nb-april-2020-announcement.txt][change], PDF p. 1 | Gasoline row: `10.87¢`, April 1, 2020 to Present; notice separately confirms the effective date. |
| 2021 | 2021-01-01 | 2021-12-31 | 0.1087 | [fuel-nb-refund-rate-history.txt][history], PDF pp. 7–8, Gasoline and Motive Fuel Tax Rates | Gasoline row: `10.87¢`, April 1, 2020 to Present. |
| 2022 | 2022-01-01 | 2022-12-31 | 0.1087 | [fuel-nb-refund-rate-history.txt][history], PDF pp. 7–8, same table | Gasoline row: `10.87¢`, April 1, 2020 to Present. |
| 2023 | 2023-01-01 | 2023-12-31 | 0.1087 | [fuel-nb-refund-rate-history.txt][history], PDF pp. 7–8; [fuel-nb-retailers-guide.txt][guide], What taxes are imposed on Gasoline and Motive Fuel? | Ordinary gasoline row remains `10.87¢`; continuing guide specifies 10.87 cents per litre effective April 1, 2020. |
| 2024 | 2024-01-01 | 2024-12-31 | 0.1087 | [fuel-nb-retailers-guide.txt][guide], What taxes are imposed on Gasoline and Motive Fuel? | Gasoline bullet: 10.87 cents per litre; rate-list introduction gives April 1, 2020 as its effective date. |

PDF page numbers count from the first sheet and match the printed numbers in the two NB PDFs.
The historical refund table is cached once under 2020 and reused across the years it covers; the continuing
guide is cached under 2024. The separate carbon tables on the refund form do not create ordinary fuel-tax
rate periods. No temporary ordinary gasoline-tax holiday, expiry or restoration appears in these rate periods.

## Effective-date history

**April 1, 2020:** the provincial gasoline tax fell by 4.63 cents per litre, from 15.5 to 10.87 cents, with no
scheduled expiry. The [Energy and Utilities Board's March 26, 2020 announcement](https://nbeub.ca/uploads/Scheduling%20Changes%20PPPA%20-%20Apr%201%202020.pdf)
states that Bills 30 and 32 had received Royal Assent and that the amendments would come into force on
April 1, 2020. Its ordinary gasoline-tax list gives the new 10.87-cent amount, separately from the carbon
emitting product tax. The refund application's two dated ordinary-tax columns independently confirm both
the preceding 15.5-cent rate and the new rate. This is the only ordinary gasoline-rate change in 2019–2024.

## Moncton municipal and regional check

Three official publications support the absence of an additional gasoline levy in Moncton:

- The International Energy Agency's [2019 country description][iea] (PDF p. 107 / printed p. 78,
  **Energy taxation → Excise tax**, opening paragraph) identifies Vancouver, Victoria and Montréal as
  Canada's three municipalities levying additional fuel-consumption taxes. Moncton is outside those areas.
- Natural Resources Canada's [fuel-consumption levies explanation](https://prod-natural-resources.azure.cloud.nrcan-rncan.gc.ca/domestic-international-markets/fuel-consumption-levies-canada)
  identifies the same three municipalities in **How are fuels taxed? → Fixed taxes**, final sentence;
  see [fuel-nb-nrcan-municipal-tax-check.txt][municipal]. This is a continuing explanation, retrieved in 2026,
  rather than an archived 2024 rate table; it corroborates the historical description above.
- The NB regulator's [petroleum-pricing explanation](https://nbeub.ca/petroleum-prices-questions-answers),
  **How are the maximum prices established? → STEP 4: Taxes are added**, lists the applicable motor-fuel
  taxes: federal excise, provincial gasoline/motive fuel tax, federal fuel charge and HST, with no municipal
  or regional gasoline levy. See [fuel-nb-petroleum-price-tax-components.txt][components].

Read together, the historical municipal-tax description and the continuing federal and NB explanations
support no additional Moncton gasoline tax throughout 2019–2024. There is no separate regional rate to
estimate or add to the published provincial rate. This conclusion is based on the sources' stated coverage,
not on treating an empty search result as proof.

The regulator's **STEP 3: The Cost of Carbon Adjustor is added** describes an allowance for suppliers'
compliance costs under the federal Clean Fuel Regulations; **STEP 4** then adds taxes separately.
It is not an additional municipal or provincial gasoline tax and does not belong in these `fuelTax` blocks.
Delivery costs and retail margins in the same explanation are also price components, not additional taxes.

## YAML for integration

Every gasoline rate is directly published in an official source; none requires `estimated: true`.
The 2020 schedule preserves the effective date for calendar-day weighting, with its first entry on January 1.
All six years omit `regional` because no such tax applied in Moncton.

### 2019

```yaml
fuelTax: {gasoline: 0.155}
```

### 2020

```yaml
fuelTax:
  gasoline:
    - {from: "2020-01-01", rate: 0.155}
    - {from: "2020-04-01", rate: 0.1087}
```

### 2021

```yaml
fuelTax: {gasoline: 0.1087}
```

### 2022

```yaml
fuelTax: {gasoline: 0.1087}
```

### 2023

```yaml
fuelTax: {gasoline: 0.1087}
```

### 2024

```yaml
fuelTax: {gasoline: 0.1087}
```

As an independent integration check, leap-year 2020 has 91 days at $0.155/L and 275 days at $0.1087/L:
`(91 × 0.155 + 275 × 0.1087) / 366 = $0.12021174863387979/L`.
This calendar-day average checks the dated schedule; it should not replace it in YAML.

## Check against 2025 and remaining questions

The December 31, 2024 rate of $0.1087/L exactly matches the January 1, 2025 rate in
`data/years/2025/provinces/NB.yaml` (`fuelTax: {gasoline: 0.1087}`) and the
[2025 verification note](../7-fuel-2025.md). Both years omit `regional` for Moncton.
There is no discrepancy, estimated rate, unsourced rate or open question.

Only this note, new source extracts and their index rows change in this stage.
The integration pull request will add the YAML after all jurisdictions' evidence is ready.

[history]: ../2020/sources/fuel-nb-refund-rate-history.txt
[change]: ../2020/sources/fuel-nb-april-2020-announcement.txt
[guide]: ../2024/sources/fuel-nb-retailers-guide.txt
[iea]: ../2019/sources/fuel-nb-iea-2019-municipal-taxes.txt
[municipal]: ../2024/sources/fuel-nb-nrcan-municipal-tax-check.txt
[components]: ../2024/sources/fuel-nb-petroleum-price-tax-components.txt
