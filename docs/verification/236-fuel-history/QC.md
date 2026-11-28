# #236 stage 1: Quebec gasoline fuel tax, 2019–2024

For the **Montréal reference city**, Quebec's ordinary gasoline tax is **$0.192/L**, plus the
**$0.030/L ARTM regional tax**, throughout every calendar year from **2019 through 2024**.
The combined provincial and regional amount is **$0.222/L**. There are no within-year rate changes,
temporary cuts, tax holidays or expiry dates to encode in this period.

This note supplies the Quebec/Montréal inputs for stage 2 of #236. Federal excise, carbon pricing,
sales taxes on fuel and diesel are outside this collection. Quebec's reduced regional rates do not
apply to Montréal. The split follows [the 2025 verification note](../7-fuel-2025.md) and
[2025 Quebec YAML](../../../data/years/2025/provinces/QC.yaml): the regular provincial rate goes in
`gasoline`, and the additional metropolitan tax goes in `regional.gasoline` with `name: ARTM`.

## Official evidence

Each relied-on publication is cached with `npm run fetch-source`; the corresponding year's source
index records its original URL, fetch date and SHA-256. Shared evidence is cached once and applies
across years according to the publication's stated history, rather than its cache directory's year.

- **Revenu Québec:** [fuel-qc-rq-regional-rates.txt][rq], CA-1-V, June 2017 version, PDF/printed page 1.
  The heading identifies the table as in force as of April 1, 2015. Section 1.1, Gasoline, gives
  **$0.1920/L**. Section 1.2, the ARTM gasoline row, explicitly gives regular rate **$0.1920**,
  reduction **N/A**, increase **$0.0300**, and net tax **$0.2220**. These are separate published
  components; the regional amount is not inferred by subtracting two totals. Footnote 2 says ARTM
  replaced the Agence métropolitaine de transport on June 1, 2017, before the collection period.
- **Finances Québec:** [fuel-qc-finances-rate-history.txt][history], *Dépenses fiscales 2025*,
  “Réduction du taux de la taxe dans certaines régions,” Description → Régions frontalières (1982).
  The regular gasoline rate is stated as “19,2 cents le litre depuis le 1er avril 2013.”
  The Régions éloignées (1985) subsection repeats the same rate and date. This retrospective official
  history covers the entire 2019–2024 period, rather than merely supplying a current rate.
- **ARTM:** Each year's budget below explicitly states the dedicated tax per litre sold in its
  territory. The 2019 and 2020 budgets say “l’Autorité reçoit 0,03 $ de taxe dédiée”; the 2021–2024
  budgets retain **$0.03/L** under “Taxe sur l’essence.” Their estimated annual revenue totals are
  not estimates of the tax rate. The 2021 budget attributes lower gasoline-tax revenue to reduced
  consumption during the pandemic, while continuing to state the same per-litre rate.

All amounts are directly published official rates. Dividing cents by 100 only changes the unit;
it does not make a value estimated. No `estimated: true` flags or secondary sources are needed.

## Rate periods

Each row runs from January 1 through December 31 of its year. January 1 is the required annual
schedule boundary, not a claim that a new tax took effect then. The RQ table supplies both component
figures; the Finances history confirms the continuing provincial rate and each annual budget checks ARTM.

| Year | From-date | Provincial `gasoline` $/L | ARTM `regional.gasoline` $/L | Combined $/L | Source file and exact figure location |
| --- | --- | ---: | ---: | ---: | --- |
| 2019 | 2019-01-01 | 0.192 | 0.030 | 0.222 | [fuel-qc-rq-regional-rates.txt][rq], p. 1, §1.2 ARTM row: regular 0.1920, increase 0.0300; [history][history], Description, regular rate since April 1, 2013; [fuel-qc-artm-budget-2019.txt][b2019], PDF/printed p. 17, Taxe sur l’essence: 0,03 $/L. |
| 2020 | 2020-01-01 | 0.192 | 0.030 | 0.222 | [fuel-qc-rq-regional-rates.txt][rq], p. 1, §1.2 ARTM row; [history][history], Description; [fuel-qc-artm-budget-2020.txt][b2020], PDF p. 18, printed p. 16, Taxe sur l’essence: 0,03 $/L. |
| 2021 | 2021-01-01 | 0.192 | 0.030 | 0.222 | [fuel-qc-rq-regional-rates.txt][rq], p. 1, §1.2 ARTM row; [history][history], Description; [fuel-qc-artm-budget-2021.txt][b2021], PDF p. 21, printed p. 19, Taxe sur l’essence: 0,03 $/L. |
| 2022 | 2022-01-01 | 0.192 | 0.030 | 0.222 | [fuel-qc-rq-regional-rates.txt][rq], p. 1, §1.2 ARTM row; [history][history], Description; [fuel-qc-artm-budget-2022.txt][b2022], PDF p. 18, printed p. 16, Taxe sur l’essence: 0,03 $/L. |
| 2023 | 2023-01-01 | 0.192 | 0.030 | 0.222 | [fuel-qc-rq-regional-rates.txt][rq], p. 1, §1.2 ARTM row; [history][history], Description; [fuel-qc-artm-budget-2023.txt][b2023], PDF p. 18, printed p. 16, Taxe sur l’essence: 0,03 $/L. |
| 2024 | 2024-01-01 | 0.192 | 0.030 | 0.222 | [fuel-qc-rq-regional-rates.txt][rq], p. 1, §1.2 ARTM row; [history][history], Description; [fuel-qc-artm-budget-2024.txt][b2024], PDF p. 16, printed p. 14, Taxe sur l’essence: 0,03 $/L. |

## Changes and temporary-relief check

**No gasoline rate change occurs in the requested period.** The
[official provincial history](https://www.budget.finances.gouv.qc.ca/budget/outils/depenses-fiscales/fiches/fiche-330101.asp)
places the regular 19.2-cent rate's start on **April 1, 2013**, before 2019. The
[Revenu Québec table](https://www.revenuquebec.ca/documents/en/formulaires/ca/ca-1-v%282017-06%29.pdf)
already includes the 3-cent metropolitan addition before 2019, and all six contemporary ARTM budgets
retain it. No temporary cut, holiday, reversal or end date was identified in these official sources.
Accordingly, no dated rate list is needed for either component in any of the six years.

The [2024 ARTM budget](https://www.artm.quebec/wp-content/uploads/2024/03/2567_ARTM_Budget_2024_final_page_WEB.pdf),
printed page 14, separately introduces a vehicle-registration tax from January 1, 2024. Its gasoline-tax
paragraph still gives $0.03/L; the registration measure creates no gasoline rate boundary.

## Ready-to-paste YAML

The [schema's `fuelRate` convention](../../../src/data/schema.ts) uses a scalar for a full-year rate.
Every component here is unchanged throughout its year, so all six blocks use scalars in the 2025 shape.
The source URLs and cache references above should accompany the later integration's `sources` entries.

### 2019

```yaml
fuelTax:
  gasoline: 0.192
  regional: {name: ARTM, gasoline: 0.03}
```

### 2020

```yaml
fuelTax:
  gasoline: 0.192
  regional: {name: ARTM, gasoline: 0.03}
```

### 2021

```yaml
fuelTax:
  gasoline: 0.192
  regional: {name: ARTM, gasoline: 0.03}
```

### 2022

```yaml
fuelTax:
  gasoline: 0.192
  regional: {name: ARTM, gasoline: 0.03}
```

### 2023

```yaml
fuelTax:
  gasoline: 0.192
  regional: {name: ARTM, gasoline: 0.03}
```

### 2024

```yaml
fuelTax:
  gasoline: 0.192
  regional: {name: ARTM, gasoline: 0.03}
```

## 2025 continuity and integration check

At **December 31, 2024**, the provincial rate is **$0.192/L** and ARTM is **$0.03/L**.
Both match the opening 2025 rates in [the existing Quebec YAML](../../../data/years/2025/provinces/QC.yaml)
and [the 2025 verification note](../7-fuel-2025.md). No transition adjustment is required.

For an independent integration calculation, **1,000 litres** gives **$192 provincial + $30 ARTM = $222**
in each year from 2019 through 2024, excluding federal excise, carbon and sales taxes. Leap years do not
alter these full-year scalar rates. All requested figures are sourced; there are no estimates,
missing rates, unresolved rate questions or schema changes required by this collection.

[rq]: ../2019/sources/fuel-qc-rq-regional-rates.txt
[history]: ../2024/sources/fuel-qc-finances-rate-history.txt
[b2019]: ../2019/sources/fuel-qc-artm-budget-2019.txt
[b2020]: ../2020/sources/fuel-qc-artm-budget-2020.txt
[b2021]: ../2021/sources/fuel-qc-artm-budget-2021.txt
[b2022]: ../2022/sources/fuel-qc-artm-budget-2022.txt
[b2023]: ../2023/sources/fuel-qc-artm-budget-2023.txt
[b2024]: ../2024/sources/fuel-qc-artm-budget-2024.txt
