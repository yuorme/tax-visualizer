# #236 stage 1: Manitoba gasoline fuel tax, 2019–2024

Manitoba's ordinary clear gasoline tax was **$0.14/L throughout 2019–2023** and **$0/L throughout 2024**.
Winnipeg is `propertyTax.city` in all six annual YAML files; it had **no regional or municipal gasoline tax**.
The 2024 holiday began January 1 and, after two extensions, ended December 31. There was no mid-year
restoration. The tax resumed at **$0.125/L on January 1, 2025**, explaining the difference from 2024 year-end.

This note supplies Manitoba/Winnipeg inputs for stage 2 of #236. Federal excise, carbon pricing, sales tax
and diesel are outside this collection. The YAML follows [the 2025 verification note](../7-fuel-2025.md),
[2025 Manitoba data](../../../data/years/2025/provinces/MB.yaml) and the `fuelRate` comment in
[the schema](../../../src/data/schema.ts). No application data, code or tests change in this stage.

## Official evidence

All sources below are official publications, cached with `npm run fetch-source`; their source-index rows
record URLs, fetch dates and original-file hashes. Sources applying to multiple years are cached once.
PDF page numbers below count from the first sheet; printed page numbers are given separately where useful.

- [fuel-mb-act-opening-2019.txt][opening], The Fuel Tax Act, archived version current November 8, 2018
  through February 28, 2019: PDF page 13 of 32, printed page 7, section 8(g), imposes 14¢/L on ordinary fuel.
- [fuel-mb-act-pre-holiday.txt][preholiday], the version current November 3, 2022 through December 6, 2023:
  PDF page 14 of 33, printed page 8, section 8(g), retains the same 14¢/L. In both versions the amendment
  annotation immediately below section 8 ends with S.M. 2013, c. 55, s. 9. Together these establish the
  unchanged rate provision across 2019–2023. The December 2023 holiday Act leaves section 8(g)'s amount
  intact and creates an exemption starting January 1, 2024, so December 7–31, 2023 remains taxable at 14¢/L.
- [fuel-mb-holiday-notice.txt][notice], Manitoba Finance Information Notice FUEL 23-01, issued December
  2023 and revised September 2024: PDF page 1 of 2, section 1, “Non-taxable Fuels,” gives the January 1
  through December 31, 2024 period and states: “The fuel tax rate is reduced from 14¢/L to 0¢/L.”
  This is the administered zero rate; the underlying statutory 14¢ rate must not be used during the exemption.
- [fuel-mb-holiday-act.txt][holiday], S.M. 2023, c. 49: PDF page 3 of 5, section 2, defines the initial
  January 1–June 30, 2024 holiday; PDF page 4, section 6, adds Fuel Tax Act section 12.2's exemption.
  PDF page 5, section 9, brings the Act into force on assent, December 7, 2023; the exemption's own
  defined period nevertheless starts January 1, 2024.
- [fuel-mb-holiday-extension-june.txt][june], M.R. 45/2024, PDF page 1, section 1, extends the holiday
  through September 30; [fuel-mb-holiday-extension-september.txt][september], M.R. 92/2024, PDF page 1,
  section 2, replaces that end date with December 31. Their registration dates are June 14 and September 27.
- [fuel-mb-rates-from-2025.txt][restoration], M.R. 143/2024: PDF page 2 of 3, section 2, prescribes
  12.5¢/L for the ordinary fuel category; PDF page 3, sections 7–8, repeals the holiday regulation and
  makes the new regulation effective January 1, 2025.

## Rate periods

Each row runs through December 31 of its year. January 1 entries in 2019–2023 carry forward an existing
rate; they are not new enactment dates. Exact unit conversion is cents divided by 100, not an estimate.

| Year | From-date | Provincial rate $/L | Winnipeg regional/municipal $/L | Cached source, section/page and figure location |
| --- | --- | ---: | ---: | --- |
| 2019 | 2019-01-01 | 0.14 | 0 | [fuel-mb-act-opening-2019.txt][opening], PDF p. 13, printed p. 7, §8(g): 14¢/L; unchanged provision confirmed by [pre-holiday Act][preholiday], §8 annotation. Local-tax evidence below. |
| 2020 | 2020-01-01 | 0.14 | 0 | [fuel-mb-act-pre-holiday.txt][preholiday], PDF p. 14, printed p. 8, §8(g): 14¢/L; section's amendment annotation ends in 2013. Local-tax evidence below. |
| 2021 | 2021-01-01 | 0.14 | 0 | [fuel-mb-act-pre-holiday.txt][preholiday], PDF p. 14, printed p. 8, §8(g): 14¢/L; section's amendment annotation ends in 2013. Local-tax evidence below. |
| 2022 | 2022-01-01 | 0.14 | 0 | [fuel-mb-act-pre-holiday.txt][preholiday], PDF p. 14, printed p. 8, §8(g): 14¢/L; section's amendment annotation ends in 2013. Local-tax evidence below. |
| 2023 | 2023-01-01 | 0.14 | 0 | [fuel-mb-act-pre-holiday.txt][preholiday], PDF p. 14, §8(g): 14¢/L; [holiday Act][holiday], PDF pp. 3–4, §§2, 6: exemption starts in 2024. Local-tax evidence below. |
| 2024 | 2024-01-01 | 0 | 0 | [fuel-mb-holiday-notice.txt][notice], PDF p. 1, §1, first non-taxable-fuel bullet: 14¢/L → 0¢/L, January 1–December 31; [M.R. 92/2024][september], §2, final extension. Local-tax evidence below. |

## Winnipeg regional and municipal check

The IEA's official Canada energy-taxation documentation identifies Vancouver, Victoria and Montréal as the
three municipalities with additional fuel-consumption taxes, in both its
[2019 edition, fuel-mb-iea-2019-local-taxes.txt][local2019], PDF page 107 of 439, printed page 78,
“Energy taxation — Excise tax,” and its
[April 2024 edition, fuel-mb-iea-2024-local-taxes.txt][local2024], PDF page 93 of 607, printed page 93,
“Excise tax.” Winnipeg is absent from both exhaustive three-city lists. Combined with the province-wide
Fuel Tax Act rate and holiday above, these historical publications support **no additional Winnipeg tax
throughout 2019–2024**, consistent with the 2025 baseline. No `regional` object is required in any year.
This is a finding from the published jurisdiction lists, rather than an inferred nonzero rate or an estimate.

## Changes, extensions and the 2025 boundary

- **January 1, 2024:** the ordinary gasoline tax falls from $0.14/L to $0/L under
  [S.M. 2023, c. 49, sections 2 and 6](https://web2.gov.mb.ca/laws/statutes/2023/pdf/c04923.pdf),
  initially through June 30, 2024.
- **July 1–September 30, 2024:** the same $0/L continues because
  [M.R. 45/2024, section 1](https://web2.gov.mb.ca/laws/regs/annual/2024/045.pdf),
  registered June 14, extends the holiday before its original expiry.
- **October 1–December 31, 2024:** the same $0/L continues because
  [M.R. 92/2024, section 2](https://web2.gov.mb.ca/laws/regs/annual/2024/092.pdf),
  registered September 27, extends the holiday before its revised expiry.
- **January 1, 2025:** after the holiday ends on December 31, the rate becomes $0.125/L under
  [M.R. 143/2024, sections 2 and 8](https://web2.gov.mb.ca/laws/regs/annual/2024/143.pdf).
  The 2024 closing $0/L therefore intentionally differs from 2025's opening $0.125/L; the restoration
  is 1.5¢/L below the pre-holiday 14¢/L, and matches the existing 2025 YAML exactly.

There were no ordinary gasoline rate changes within 2019–2023. The 2024 extensions change the holiday's
end date without changing the rate in force. Do not add fictitious 14¢ restorations on July 1 or October 1,
or repeated zero-rate entries: all six years have one actual rate each.

## Ready-to-paste YAML

### 2019

```yaml
fuelTax: {gasoline: 0.14}
```

### 2020

```yaml
fuelTax: {gasoline: 0.14}
```

### 2021

```yaml
fuelTax: {gasoline: 0.14}
```

### 2022

```yaml
fuelTax: {gasoline: 0.14}
```

### 2023

```yaml
fuelTax: {gasoline: 0.14}
```

### 2024

```yaml
fuelTax: {gasoline: 0}
```

As an independent integration check, 1,000 litres gives $140 provincial tax in each of 2019–2023 and $0
in 2024; the regional addition is zero. Both leap years use full-year scalars, so no day weighting is needed.
The later integration should add these sources to the annual YAML `sources` lists.

All requested rates and change dates are sourced. There are no estimates, missing figures, secondary sources,
open questions or schema changes required for this collection.

[opening]: ../2019/sources/fuel-mb-act-opening-2019.txt
[preholiday]: ../2023/sources/fuel-mb-act-pre-holiday.txt
[notice]: ../2024/sources/fuel-mb-holiday-notice.txt
[holiday]: ../2024/sources/fuel-mb-holiday-act.txt
[june]: ../2024/sources/fuel-mb-holiday-extension-june.txt
[september]: ../2024/sources/fuel-mb-holiday-extension-september.txt
[restoration]: ../2024/sources/fuel-mb-rates-from-2025.txt
[local2019]: ../2019/sources/fuel-mb-iea-2019-local-taxes.txt
[local2024]: ../2024/sources/fuel-mb-iea-2024-local-taxes.txt
