# #236 stage 1: federal gasoline excise tax, 2019–2024

The federal excise tax on ordinary unleaded gasoline is **$0.10/L throughout each calendar year from 2019
through 2024**. There are no rate changes, temporary cuts, tax holidays or restoration dates in this period.
Each year therefore uses one scalar rate. No federal regional component applies.

This note supplies stage 2 inputs only. The units and scalar convention follow the
[2025 verification note](../7-fuel-2025.md),
[2025 federal YAML](../../../data/years/2025/federal.yaml) and
[`fuelRate` schema comment](../../../src/data/schema.ts).
Carbon pricing, sales tax on fuel, provincial/regional taxes, diesel and aviation fuel are outside this collection.

## Official evidence and amendment history

- **Statutory rate and historical coverage:** [fuel-fed-excise-tax-act-schedule-i.txt][schedule],
  Excise Tax Act, Schedule I (section 23), paragraph 9(a), states:
  “Unleaded gasoline and unleaded aviation gasoline, $0.10 per litre.”
  The archived page expressly identifies this as the schedule version from **2012-06-29 to 2026-06-17**.
  That single historical version spans every day of all six requested years and the opening of 2025.
  Paragraph 9(b)'s separate leaded-fuel category is not the ordinary unleaded gasoline input used here.
- **Provision-specific amendment check:** [fuel-fed-excise-amendment-history.txt][history], Justice Canada's
  Table of Public Statutes and Responsible Ministers, letter E, PDF/printed pages 38–39, identifies Schedule I
  and lists section 9's amendments. Its last entry is **1995, c. 36, s. 8**; there is no 2019–2024 entry.
  PDF/printed page 45's commencement entry for that Act identifies section 8(1) as deemed in force
  **February 28, 1995**, under section 8(2). This distinguishes the effective date from the November 8, 1995
  royal assent date. The schedule's own amendment annotations also end before the requested period.
- **Original rate announcement:** [fuel-fed-budget-1995.txt][budget], Finance Canada's February 27, 1995
  Budget Plan, *Gasoline Excise Tax*, printed page 174 (PDF page 178), expressly publishes the new unleaded
  rate as **10 cents per litre**. Printed page 189 (PDF page 193), Notice of Ways and Means Motion to amend
  the Excise Tax Act (1), paragraph (4), specifies the increase's **February 28, 1995** effective date.
  The amount is published directly; no rate is reconstructed from the announced increase.

The historical schedule and provision-specific amendment table jointly establish continuity; this is not a
projection of a current rate backward. The budget corroborates the earlier rate's origin. All evidence is
official, and there are no estimates or secondary sources.

## Rate periods

Every row runs through December 31 of its year, inclusive. January 1 is the year's opening data boundary,
not a newly enacted effective date. The legal rate was already in force before 2019.

| Year | From-date | Gasoline $/L | Cached source, section/page and quote or figure location |
| --- | --- | ---: | --- |
| 2019 | 2019-01-01 | 0.10 | [fuel-fed-excise-tax-act-schedule-i.txt][schedule], Schedule I, §9(a), unleaded gasoline amount; version dates above the schedule. [Amendment history][history], pp. 38–39, Schedule I, §9. |
| 2020 | 2020-01-01 | 0.10 | [fuel-fed-excise-tax-act-schedule-i.txt][schedule], Schedule I, §9(a), unleaded gasoline amount; same continuing schedule version. [Amendment history][history], pp. 38–39, Schedule I, §9. |
| 2021 | 2021-01-01 | 0.10 | [fuel-fed-excise-tax-act-schedule-i.txt][schedule], Schedule I, §9(a), unleaded gasoline amount; same continuing schedule version. [Amendment history][history], pp. 38–39, Schedule I, §9. |
| 2022 | 2022-01-01 | 0.10 | [fuel-fed-excise-tax-act-schedule-i.txt][schedule], Schedule I, §9(a), unleaded gasoline amount; same continuing schedule version. [Amendment history][history], pp. 38–39, Schedule I, §9. |
| 2023 | 2023-01-01 | 0.10 | [fuel-fed-excise-tax-act-schedule-i.txt][schedule], Schedule I, §9(a), unleaded gasoline amount; same continuing schedule version. [Amendment history][history], pp. 38–39, Schedule I, §9. |
| 2024 | 2024-01-01 | 0.10 | [fuel-fed-excise-tax-act-schedule-i.txt][schedule], Schedule I, §9(a), unleaded gasoline amount; same continuing schedule version. [Amendment history][history], pp. 38–39, Schedule I, §9. |

## Changes and temporary relief

There is no federal ordinary gasoline excise rate change within January 1, 2019–December 31, 2024:
[the historical Schedule I, paragraph 9(a)](https://laws-lois.justice.gc.ca/eng/acts/E-15/section-sched200398-20120629.html)
retains $0.10/L throughout, and the
[section 9 amendment history](https://laws-lois.justice.gc.ca/PDF/tops/eng/E.pdf), PDF page 39,
lists no intervening amendment. There is consequently no temporary cut, holiday or expiry/restoration pair
to encode for these years. The prior change was the February 28, 1995 increase to 10 cents per litre,
announced in [Budget 1995](https://budget.canada.ca/archives/budget95/binb/budget1995-eng.pdf),
printed pages 174 and 189, and identified in the amendment table as 1995, c. 36, section 8.

## Ready-to-paste YAML

Each block has the same shape as 2025's federal `fuelTax`. The published dollar amount needs no
`estimated: true` flag or derivation. Omit `regional`; provincial/regional components belong to the
jurisdiction's own collection. Integration should also add the official source URLs to each year's `sources`.

### 2019

```yaml
fuelTax:
  gasoline: 0.10
```

### 2020

```yaml
fuelTax:
  gasoline: 0.10
```

### 2021

```yaml
fuelTax:
  gasoline: 0.10
```

### 2022

```yaml
fuelTax:
  gasoline: 0.10
```

### 2023

```yaml
fuelTax:
  gasoline: 0.10
```

### 2024

```yaml
fuelTax:
  gasoline: 0.10
```

## 2025 continuity and integration check

The December 31, 2024 rate of **$0.10/L** exactly matches the January 1, 2025 rate in the same archived
Schedule I version and the existing `fuelTax.gasoline: 0.10` in the
[2025 federal YAML](../../../data/years/2025/federal.yaml). No transition adjustment is needed.
As an independent arithmetic check, 1,000 litres incurs exactly **$100** in federal excise tax in each year;
leap years do not affect a full-year scalar. There are no missing rates, estimates, schema changes or open questions.

## Cache provenance

The three shared publications are cached once under 2019 and linked for all six years. Each was downloaded
with `npm run fetch-source`; the [2019 index](../2019/sources/INDEX.md) retains its URL, fetch date and
original-file SHA-256. The amendment-table extract keeps PDF pages 38–39 and 45; the budget extract keeps
PDF pages 178 and 193. These include the cited provision, amendment and commencement entries and the
published rate/effective-date announcement. Publication metadata dates in the cache are not tax effective dates.

[schedule]: ../2019/sources/fuel-fed-excise-tax-act-schedule-i.txt
[history]: ../2019/sources/fuel-fed-excise-amendment-history.txt
[budget]: ../2019/sources/fuel-fed-budget-1995.txt
