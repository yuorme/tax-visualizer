# #236 stage 1: Alberta gasoline fuel tax, 2019–2024

The reference city is Calgary in every `data/years/2019` through `2024` Alberta `propertyTax.city` entry.
This note records Alberta's ordinary tax on clear gasoline and checks for an additional Calgary municipal
or regional gasoline levy. Carbon pricing, sales taxes on fuel and diesel are outside this collection.
The provincial rates and effective dates below are published figures; none require `estimated: true`.

## Rate periods

All rates are dollars per litre. Each from-date is inclusive; a period ends immediately before the next
from-date or at the end of that calendar year. The January 1 entries for 2019–2022 continue the rate already
in force, rather than identifying new tax changes.

The main source is Alberta Treasury Board and Finance's [Historical fuel tax rates][history-url],
updated September 22, 2026. Its first-page gasoline column gives a continuous history covering the whole
collection period. The contemporaneous notices corroborate each change. Page numbers below count PDF sheets.

| Year | From-date | Rate ($/L) | Cached source file and page/section | Direct figure location |
| --- | --- | ---: | --- | --- |
| 2019 | 2019-01-01 | 0.13 | [fuel-ab-historical-rates.txt][history-cache], p. 1 | Gasoline (all grades), November 1, 2015–March 31, 2022 row: $0.13. |
| 2020 | 2020-01-01 | 0.13 | [fuel-ab-historical-rates.txt][history-cache], p. 1 | Same gasoline column and November 1, 2015–March 31, 2022 row: $0.13. |
| 2021 | 2021-01-01 | 0.13 | [fuel-ab-historical-rates.txt][history-cache], p. 1 | Same gasoline column and November 1, 2015–March 31, 2022 row: $0.13. |
| 2022 | 2022-01-01 | 0.13 | [fuel-ab-historical-rates.txt][history-cache], p. 1 | Same gasoline column and November 1, 2015–March 31, 2022 row: $0.13. |
| 2022 | 2022-04-01 | 0 | [fuel-ab-historical-rates.txt][history-cache], p. 1; [fuel-ab-notice-44.txt][notice44-cache], pp. 1–2, Application of Tax Relief / Reductions to Fuel Prices | Historical gasoline row April 1–September 30, 2022: $0.00; notice stops collection on April 1 and specifies the $0.13/L reduction for clear fuel. |
| 2022 | 2022-10-01 | 0.045 | [fuel-ab-notice-45.txt][notice45-cache], p. 1, Collection and Remittance of Alberta Fuel Tax Resumes October 1, 2022 | Opening paragraph specifies $0.045/L on clear gasoline from the beginning of October 1; historical table confirms the period ends December 31. |
| 2023 | 2023-01-01 | 0 | [fuel-ab-notice-46.txt][notice46-cache], p. 1, Fuel Tax Relief from January 1 to June 30, 2023; [fuel-ab-notice-47.txt][notice47-cache], p. 1, Fuel Tax Relief from July 1 to December 31, 2023 | Notice 46 sets the rate to nil for January–June; notice 47 keeps it at nil for July–December. Historical table p. 1 also gives $0.00 for the entire year. |
| 2024 | 2024-01-01 | 0.09 | [fuel-ab-notice-48.txt][notice48-cache], p. 1, Collection and Remittance of Alberta Fuel Tax Resumes January 1, 2024 | Opening paragraph specifies $0.09/L on clear gasoline from the beginning of January 1; historical table confirms the period ends March 31. |
| 2024 | 2024-04-01 | 0.13 | [fuel-ab-notice-50.txt][notice50-cache], p. 1, Increase to Alberta Fuel Tax Rate | Opening paragraph increases the rate from $0.09/L to $0.13/L from the beginning of April 1; historical gasoline row extends through February 28, 2025. |

There are no rate changes in 2019, 2020 or 2021. The zero rate continues across July 1, 2022, and July 1, 2023;
neither continuation needs another identical entry in the calendar-year schedule.

## Changes and temporary relief

- **April 1, 2022:** the 13-cent gasoline tax was suspended, as announced March 7 and explained in
  [Special Notice 44][notice44-url] (printed revision date March 23, 2022); the historical table confirms
  the suspension continued through September 30, rather than ending on its initially possible July 1 review date.
- **October 1, 2022:** the suspension ended and collection resumed at 4.5 cents/L at the beginning of the day,
  according to [Special Notice 45][notice45-url], issued September 21, 2022.
- **January 1, 2023:** a new full tax holiday reduced the rate from 4.5 cents/L to nil through June 30,
  according to [Special Notice 46][notice46-url], issued November 24, 2022.
- **July 1, 2023 continuation:** [Special Notice 47][notice47-url], issued June 19, 2023, extended the nil rate
  through December 31, so the holiday covers all of calendar 2023 without an intervening rate change.
- **January 1, 2024:** the holiday ended and collection resumed at 9 cents/L at the beginning of the day,
  according to [Special Notice 48][notice48-url], issued December 19, 2023.
- **April 1, 2024:** the rate increased from 9 to 13 cents/L at the beginning of the day,
  according to [Special Notice 50][notice50-url], issued March 21, 2024; the historical table confirms
  13 cents/L remained in force for the rest of 2024.

## Calgary municipal/regional check

No additional municipal or regional gasoline tax applies in Calgary for 2019–2024. The official municipal
evidence distinguishes grants from an additional pump levy:

- Calgary's 2020 [Financial Task Force report][calgary2020-url], Annex 2, Table 6, item 9, printed/PDF p. 55
  ([cached extract][calgary2020-cache]), says Canadian municipalities do not levy municipal fuel taxes and
  explains that Calgary and Edmonton receive provincial grants from fuel-tax revenue collected in the cities.
  Its description of these arrangements says the province sets and collects the tax and remits revenue;
  it discusses authority to impose a municipal levy as a further power the province could grant.
- The council-approved July 2023 [RouteAhead plan][calgary2023-url], section 5.2.3, Figure 5-F,
  printed p. 91 / PDF p. 95 ([cached extract][calgary2023-cache]), still lists a fuel tax among
  “potential funding tools Calgary may explore in the future” and describes the need for provincial
  legislative changes or coordination with provincial and regional partners.
- Calgary's April 2025 [Inflation Review][calgary2025-url], p. 2, Chart 1
  ([cached extract][calgary2025-cache]), retrospectively breaks down Calgary gasoline tax components from
  January 2023 through April 2025 into federal excise, carbon and Alberta fuel tax. It identifies the
  January 2024 reinstatement at 9 cents and April 2024 increase to 13 cents, with no additional local levy.

The conclusion for the collection period rests on these municipal descriptions of existing grants and
potential new taxing powers, corroborated for 2023–2024 by the city's gasoline-component history. A grant
labelled fuel tax in a city budget is not an additional gasoline tax paid by Calgary drivers. Accordingly,
the YAML below omits `regional`, matching the 2025 representation. This is an absence of an applicable levy,
not an estimated rate.

## Paste-ready YAML

These blocks use the existing `fuelRate` shape: a scalar for an unchanged year, or a dated list beginning
January 1 for a year with changes. The engine will weight dated rates by calendar days; do not substitute
an annual average. The 2023 scalar zero explicitly records a full-year holiday.

### 2019

```yaml
fuelTax: {gasoline: 0.13}
```

### 2020

```yaml
fuelTax: {gasoline: 0.13}
```

### 2021

```yaml
fuelTax: {gasoline: 0.13}
```

### 2022

```yaml
fuelTax:
  gasoline:
    - {from: "2022-01-01", rate: 0.13}
    - {from: "2022-04-01", rate: 0}
    - {from: "2022-10-01", rate: 0.045}
```

### 2023

```yaml
fuelTax: {gasoline: 0}
```

### 2024

```yaml
fuelTax:
  gasoline:
    - {from: "2024-01-01", rate: 0.09}
    - {from: "2024-04-01", rate: 0.13}
```

## Check against 2025 and completeness

The December 31, 2024 gasoline rate is $0.13/L, matching the January 1, 2025 rate in
[`data/years/2025/provinces/AB.yaml`](../../../data/years/2025/provinces/AB.yaml) and the
[2025 verification note](../7-fuel-2025.md). The historical table explicitly carries $0.130/L from
April 1, 2024 through February 28, 2025. Its next boundary, March 1, 2025, changes locomotive fuel;
gasoline remains $0.130/L. There is no discrepancy at the year boundary.

All six years and all in-period provincial rate changes are sourced from official publications. There are
no estimates, secondary-source dependencies, missing rate periods or unresolved questions. All publications
relied on here have source caches linked above, with fetch dates, URLs and original-file hashes in their
annual source indexes. The historical table is cached once under 2019 and supports all six years; the
city's retrospective 2025 chart is cached under 2024, the last collection year it corroborates.
This stage changes verification documentation and source caches only; integration of the YAML is separate.

[history-url]: https://open.alberta.ca/dataset/7769b631-d034-4690-9b3c-f9b1b00e2dfb/resource/30ef4caa-9321-4085-9a0e-0a606c2dacd2/download/tbf-tra-historical-fuel-tax-rates.pdf
[history-cache]: ../2019/sources/fuel-ab-historical-rates.txt
[notice44-url]: https://open.alberta.ca/dataset/c67faa61-8cd4-4d7c-b01d-b756f214d26f/resource/b20410b7-d362-4084-b534-d339df0d254d/download/tbf-tra-fuel-tax-act-special-notice-vol-1-no-44-2022-03-24.pdf
[notice44-cache]: ../2022/sources/fuel-ab-notice-44.txt
[notice45-url]: https://open.alberta.ca/dataset/271e69d8-1efa-4129-8f03-b1b87476cb2f/resource/31df02ab-828f-4604-bb54-c584d84dde3c/download/tbf-tra-fuel-tax-act-special-notice-vol-1-no-45-2022-09.pdf
[notice45-cache]: ../2022/sources/fuel-ab-notice-45.txt
[notice46-url]: https://open.alberta.ca/dataset/a2332231-4aba-4a58-b38a-4122b16956c6/resource/e21fcc2f-9f48-43c7-9f51-ed273668ddd9/download/tbf-tra-fuel-tax-act-special-notice-vol-1-no-46-2022-11.pdf
[notice46-cache]: ../2023/sources/fuel-ab-notice-46.txt
[notice47-url]: https://open.alberta.ca/dataset/f686641d-f6e8-42e8-b94e-fb775329c05e/resource/4bf57b90-0e1e-4a3b-a5b8-75f321441e96/download/tbf-tra-fuel-tax-act-special-notice-vol-1-no-47-2023-06.pdf
[notice47-cache]: ../2023/sources/fuel-ab-notice-47.txt
[notice48-url]: https://open.alberta.ca/dataset/dfaee45d-4eb5-471d-a2cc-1c1930a667f8/resource/d70f4470-77ad-44ed-8d3f-2c4cce7760cf/download/tbf-tra-fuel-tax-act-special-notice-vol-1-no-48-2023-12.pdf
[notice48-cache]: ../2024/sources/fuel-ab-notice-48.txt
[notice50-url]: https://open.alberta.ca/dataset/e9d6e1b4-9e55-4fb4-8902-29b2e5ab1c3d/resource/dbb97343-c564-4abd-985c-ac44a5557f20/download/tbf-tra-fuel-tax-act-special-notice-vol-1-no-50-2024-03.pdf
[notice50-cache]: ../2024/sources/fuel-ab-notice-50.txt
[calgary2020-url]: https://www.calgary.ca/content/dam/www/cfod/finance/documents/financial-task-force/Report-and-Recommendations.pdf
[calgary2020-cache]: ../2020/sources/fuel-ab-calgary-taskforce.txt
[calgary2023-url]: https://www.calgary.ca/content/dam/transit/plans---projects/RouteAhead_Council%20Approved_July%202023.pdf
[calgary2023-cache]: ../2023/sources/fuel-ab-calgary-routeahead.txt
[calgary2025-url]: https://www.calgary.ca/content/dam/www/cfod/finance/documents/corporate-economics/inflation-review/inflation-review-2025-04.pdf
[calgary2025-cache]: ../2024/sources/fuel-ab-calgary-gasoline-components.txt
