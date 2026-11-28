# #236 stage 1: British Columbia gasoline fuel tax, 2019–2024

Vancouver's provincial component is **$0.085/L throughout 2019–2024**. TransLink's regional component is
**$0.170/L through June 30, 2019**, then **$0.185/L from July 1, 2019 through December 31, 2024**.
The combined provincial and regional rate is therefore $0.255/L before that change and $0.270/L afterward.
There are no temporary ordinary gasoline tax cuts, holidays or reversals in this period in the enactments below.

This note supplies the BC/Vancouver reference-city inputs for stage 2 of #236. Carbon pricing, sales taxes,
federal excise and diesel are outside this collection. Application data and golden results are unchanged.
The split follows [the 2025 verification note](../7-fuel-2025.md) and
[2025 BC YAML](../../../data/years/2025/provinces/BC.yaml): `gasoline` contains general revenue plus BCTFA,
and `regional.gasoline` contains TransLink. The Vancouver rate must not be replaced by the rest-of-BC rate.

## Official evidence and rate interpretation

All publications used below are official. Shared enactments are cached once and linked across years;
their operative periods, rather than the cache directory's year, determine their historical applicability.
The source indexes retain the original URLs, fetch dates and content hashes.

- **Act:** [fuel-bc-motor-fuel-tax-act.txt][act], Motor Fuel Tax Act, section 4(1)(b) and (c)(iv).
  The Vancouver general-revenue amount is 13.75 cents less the 12-cent amount in paragraph (c): 1.75 cents/L.
  Paragraph (d)'s additional TransLink amounts do not enter that subtraction.
- **History:** [fuel-bc-motor-fuel-tax-act-history.txt][history], the Act's point-in-time amendment history.
  The section 4 entries establish the continuing general-revenue rule and identify section 4(1)(d)(iii)'s
  addition by 2019-7-27, effective July 1, 2019. There is no subsequent section 4 change through 2024.
  Section 13's last listed amendment is a payment-timing amendment effective August 1, 2016.
- **BCTFA:** [fuel-bc-transportation-act-regulation.txt][bctfa], Transportation Act Regulation,
  B.C. Reg. 546/2004, section 2, under the heading “Prescribed area and tax.” It prescribes 6.75 cents/L
  throughout BC. Section 2 has no amendment annotation: this rate continues from the regulation's
  December 31, 2004 commencement through the collection period. The later amendments concern other sections.
- **2019 report:** [fuel-bc-translink-2019-annual-report.txt][report], TransLink's 2019 Statutory Annual Report,
  PDF page 13 of 100, printed page 13 of 61, “Funding,” final bullet:
  “The fuel tax increase from $0.17/L to $0.185/L was implemented on July 1, 2019.”
- **2019 bylaw:** [fuel-bc-translink-bylaw-132-2019.txt][bylaw], TransLink Motor Fuel Tax Bylaw 132-2019,
  PDF page 2 of 2. The recitals identify the existing 12-, 3- and 2-cent components; section 1 adds
  $0.015/L and section 3 makes it effective July 1, 2019. The totals in the report are thus independently
  reconciled to the enacted amounts: 12 + 3 + 2 = 17 cents, then 12 + 3 + 2 + 1.5 = 18.5 cents.
- **2022 plan:** [fuel-bc-translink-2022-investment-plan.txt][plan], TransLink's 2022 Investment Plan,
  PDF page 49 of 222, printed page 48, “MOTOR FUEL TAX.” It states:
  “The 2022 Investment Plan maintains the fuel tax at the statutory maximum 18.5 cents per litre.”
  The same paragraph identifies 2022–2024 as the three-year revenue period.
- **Bylaw register:** [fuel-bc-translink-bylaws.txt][register], TransLink's official “Motor Fuel Tax” section.
  The current enactments are 60-2009 (effective January 1, 2010), 76-2011 (April 1, 2012) and
  132-2019 (July 1, 2019). This register and the Act's amendment history establish that the enacted
  post-July-2019 regional schedule continued through 2020–2024 without a later rate change or holiday.

The $0.085/L provincial input is the exact sum of the official general-revenue and BCTFA components:
`(13.75 - 12 + 6.75) / 100 = 0.085`. This aggregation and the cents-to-dollars conversion follow the
2025 data convention. All component amounts and effective dates are published; no value is an estimate,
so the YAML below has no `estimated: true` flags.

## Rate periods

Amounts are dollars per litre of ordinary clear gasoline purchased in the Vancouver/TransLink service area.
Each row runs from the stated date through the day before the next row in that year, or December 31.
January 1 entries carry forward rates already in force; they do not imply new enactments on that date.
The table's source labels identify the cached filenames above, with exact sections or figure locations here.

| Year | From-date | Provincial `gasoline` $/L | TransLink `regional.gasoline` $/L | Provincial + regional $/L | Cached source and figure location |
| --- | --- | ---: | ---: | ---: | --- |
| 2019 | 2019-01-01 | 0.085 | 0.170 | 0.255 | [Act][act] §4(1)(b), (c)(iv): 13.75 − 12; [BCTFA][bctfa] §2: 6.75; [2019 report][report] PDF p. 13, Funding, final bullet: $0.17/L before July 1. |
| 2019 | 2019-07-01 | 0.085 | 0.185 | 0.270 | [Act][act] §4(1)(b), (c)(iv); [BCTFA][bctfa] §2; [2019 report][report] PDF p. 13: $0.185/L on July 1; [2019 bylaw][bylaw] PDF p. 2, §§1, 3. |
| 2020 | 2020-01-01 | 0.085 | 0.185 | 0.270 | [Act][act] §4(1)(b), (c)(iv); [BCTFA][bctfa] §2; [2019 bylaw][bylaw] PDF p. 2, recitals and §§1, 3; [History][history] §4 entries and [register][register], Motor Fuel Tax, show no later change. |
| 2021 | 2021-01-01 | 0.085 | 0.185 | 0.270 | [Act][act] §4(1)(b), (c)(iv); [BCTFA][bctfa] §2; [2019 bylaw][bylaw] PDF p. 2, recitals and §§1, 3; [History][history] §4 entries and [register][register], Motor Fuel Tax, show no later change. |
| 2022 | 2022-01-01 | 0.085 | 0.185 | 0.270 | [Act][act] §4(1)(b), (c)(iv); [BCTFA][bctfa] §2; [2019 bylaw][bylaw] PDF p. 2, §§1, 3, continues; [2022 plan][plan] PDF p. 49, Motor Fuel Tax: maintained at 18.5 cents. |
| 2023 | 2023-01-01 | 0.085 | 0.185 | 0.270 | [Act][act] §4(1)(b), (c)(iv); [BCTFA][bctfa] §2; [2022 plan][plan] PDF p. 49, Motor Fuel Tax: 18.5 cents, 2022–2024; [register][register], Motor Fuel Tax. |
| 2024 | 2024-01-01 | 0.085 | 0.185 | 0.270 | [Act][act] §4(1)(b), (c)(iv); [BCTFA][bctfa] §2; [2022 plan][plan] PDF p. 49, Motor Fuel Tax: 18.5 cents, 2022–2024; [register][register], Motor Fuel Tax. |

## Changes and temporary-relief check

Effective **July 1, 2019**, TransLink increased its gasoline tax by $0.015/L, from $0.170/L to $0.185/L,
under [Bylaw 132-2019, sections 1 and 3](https://www.translink.ca/-/media/translink/documents/about-translink/governance-and-board/bylaws/bylaw_132_2019.pdf);
the [official annual report](https://www.translink.ca/-/media/translink/documents/about-translink/corporate-reports/statutory_annual_report/2019-statutory-annual-report-with-appendix-a.pdf)
confirms implementation on that date. This was the sole ordinary gasoline rate change in the requested period.
The provincial $0.085/L stayed in force, including across that date, because the subtraction in section 4(1)(b)
references paragraph (c)'s 12 cents, while the new 1.5 cents is imposed separately by paragraph (d)(iii).

The province's [March 25, 2022 gas-price relief announcement](https://news.gov.bc.ca/releases/2022pssg0016-000430)
provided a one-time ICBC insurance rebate of $110 for most eligible customers. Its opening paragraph and
eligibility paragraph are cached in [fuel-bc-icbc-relief-rebate.txt][relief]. That payment does not alter a
per-litre tax rate and creates no rate-cut start or end date. No temporary tax reduction or expiry appears in
the continuing gasoline provisions, BCTFA rule or TransLink enactments cited above; the 2022 plan expressly
maintains TransLink's rate. The six-year history therefore needs only the July 2019 boundary.

## Ready-to-paste YAML

These blocks use the existing `fuelTax` shape and the `fuelRate` convention in
[src/data/schema.ts](../../../src/data/schema.ts): a scalar for an unchanged annual rate, and a dated list
starting January 1 where a rate changes within the year. Only 2019's regional rate needs a dated list.
The displayed source URLs and cache links should also accompany the later integration's `sources` entries.

### 2019

```yaml
fuelTax:
  gasoline: 0.085
  area: Vancouver area
  regional:
    name: TransLink
    gasoline:
      - {from: "2019-01-01", rate: 0.170}
      - {from: "2019-07-01", rate: 0.185}
```

### 2020

```yaml
fuelTax:
  gasoline: 0.085
  area: Vancouver area
  regional: {name: TransLink, gasoline: 0.185}
```

### 2021

```yaml
fuelTax:
  gasoline: 0.085
  area: Vancouver area
  regional: {name: TransLink, gasoline: 0.185}
```

### 2022

```yaml
fuelTax:
  gasoline: 0.085
  area: Vancouver area
  regional: {name: TransLink, gasoline: 0.185}
```

### 2023

```yaml
fuelTax:
  gasoline: 0.085
  area: Vancouver area
  regional: {name: TransLink, gasoline: 0.185}
```

### 2024

```yaml
fuelTax:
  gasoline: 0.085
  area: Vancouver area
  regional: {name: TransLink, gasoline: 0.185}
```

## Independent date arithmetic and 2025 continuity

For integration checks, 2019 has 181 days at $0.170/L and 184 days at $0.185/L for TransLink.
Its calendar-day-weighted regional rate is `(181 × 0.170 + 184 × 0.185) / 365 = 0.1775616438356164` $/L;
adding the provincial scalar gives $0.2625616438356164/L. At 1,000 litres this is $262.5616438356164 before
rounding, excluding federal excise and carbon. Each full year from 2020 through 2024 gives $270 at 1,000 litres.
The 2020 and 2024 leap years have no within-year change and use the same scalar rates.

At **December 31, 2024**, the provincial and regional rates are respectively **$0.085/L** and **$0.185/L**.
They exactly match the opening 2025 values in the existing BC YAML and
[the cached Ministry of Finance rate table](../2025/sources/bc-motor-fuel-tax-rates.txt),
“Motor fuel and carbon tax rates on clear gasoline,” Vancouver Area row. That row gives 27 cents motor fuel tax,
split into 1.75 cents general revenue, 6.75 cents BCTFA and 18.50 cents TransLink. No transition adjustment is needed.
The table's separate carbon column is outside these inputs.

All requested rates and the sole change date are sourced. There are no estimates, missing figures, secondary
sources, open questions or schema changes required for this collection.

[act]: ../2019/sources/fuel-bc-motor-fuel-tax-act.txt
[history]: ../2019/sources/fuel-bc-motor-fuel-tax-act-history.txt
[bctfa]: ../2019/sources/fuel-bc-transportation-act-regulation.txt
[report]: ../2019/sources/fuel-bc-translink-2019-annual-report.txt
[bylaw]: ../2019/sources/fuel-bc-translink-bylaw-132-2019.txt
[plan]: ../2022/sources/fuel-bc-translink-2022-investment-plan.txt
[register]: ../2024/sources/fuel-bc-translink-bylaws.txt
[relief]: ../2022/sources/fuel-bc-icbc-relief-rebate.txt
