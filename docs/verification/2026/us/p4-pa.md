# P4-PA: Pennsylvania local income, 2026

Review draft for [#421](https://github.com/yuorme/tax-visualizer/issues/421); federal integration is #414.
Dispatch: Data, Codex Sol (`gpt-6.1-sol`), `xhigh`; requested reviewer: Codex Astra, `high`.
Coverage is tax year **2026 only**. No engine, contract, derivation script or existing golden is changed.

The collection retains all **2,627 rows / 2,619 unique PSDs** in DCED's official June 15, 2026 register.
Eight repeated PSDs are cross-county municipal portions. Their rates, fees and exemption amounts agree;
historical date completeness differs in a few rows, so the original rows remain in the source extracts.
`schedules.json` retains resident municipal/school rates, nonresident rates, reported adoption dates,
2026 effective periods, EIT/LST income exemptions and the verified zero school PIT entries.

The unmodified P3a script produces **1.5905526542166688%** of gross wages for Basic, about **$1,192.91**
at the $75,000 benchmark. County is zero; city contains municipality, school, workplace excess and LST once.
This is an estimated resident-population average, with the allocation limitations below, not an official
Pennsylvania average or a rate appropriate to every household.

## Publications and statutory bases

- [DCED official register](https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel&type=O):
  official enacted 2026 schedules; extracts `p4-pa-register-2026-{1,2,3}.txt` retain every numerical column.
  The [statewide XLS download](https://apps.dced.pa.gov/munstats-public/ReportToPdf.aspx?report=EitWithCollector_Dyn_Excel&paramList=O;2026)
  is the underlying publication, with original SHA-256 recorded in each extract.
- [DCED Act 32 FAQ](https://dced.pa.gov/local-government/local-income-tax-information/act32-faq/) and
  [withholding FAQ](https://dced.pa.gov/local-government/local-income-tax-information/local-withholding-tax-faqs/):
  local EIT compensation follows Pennsylvania PIT definitions. Municipality and school resident shares add;
  compare that total with the workplace nonresident rate and apply the higher amount. Do not add both totals.
  School tax and municipal tax collection districts are not additional county levies.
- [Legislative municipal deskbook, EIT](https://www.lgc.state.pa.us/getfile.cfm?file=%2FReports%2Fdeskbook2025%2FTaxation+and+Finance+-+08+-+Earned+Income+Taxes.pdf):
  Act 511/Act 32, special school authorities, Act 1 and other exceptions permit rates above the usual 1%.
  Schools tax residents; the Philadelphia Sterling Act exception and cross-jurisdiction credits require care.
- [Philadelphia Wage Tax](https://www.phila.gov/services/payments-assistance-taxes/taxes/business-taxes/business-taxes-by-type/wage-tax-employers/)
  and [rate history](https://www.phila.gov/departments/department-of-revenue/forms-documents/regulations-rulings/tax-rate-history/):
  all employed city residents owe resident Wage Tax regardless of work location; nonresidents owe it for city work.
  City rates already include the resident PICA component. Earnings Tax is the payment route where no employer
  withholds, not an additional levy. Net Profits Tax and School Income Tax do not add tax to this wage benchmark.
- [DCED LST rules](https://dced.pa.gov/local-government/local-income-tax-information/local-services-tax/) and
  [legislative LST deskbook](https://www.lgc.state.pa.us/getfile.cfm?file=%2FReports%2Fdeskbook2025%2FTaxation+and+Finance+-+06+-+Local+Services+Tax.pdf):
  LST follows the worksite and combines municipal and school charges once. The usual combined ceiling is $52;
  special authority permits $156. Keep the register's actual school amounts rather than imposing a generic cap.
  Harrisburg reports $156 with a $24,500 municipal exemption; Scranton reports $156 and $15,600.

The benchmark has one full-year employee, $75,000 cash wages, no dependents, retirement or health deferrals,
deductible employee expenses, military/disability exemption or volunteer credit. EIT's statutory base is local
taxable compensation; it happens to equal gross at this benchmark. The Philadelphia base is covered gross
compensation. All published income exemptions are below $75,000. The income-based Philadelphia refund to a
1.5% rate is therefore not applied. No 2026 tax parameter is projected or indexed from an unpublished amount.

## Effective periods and register corrections

Philadelphia is 3.74% resident / 3.43% nonresident January 1–June 30 and 3.735% / 3.425% July 1–December 31.
These are enacted cuts, not budget projections. Uniform daily wages give 181 and 184 days respectively.

Collingdale (231101), Liberty in Susquehanna (580408), and Springfield in Delaware (231202) start municipal
resident/nonresident EIT of 1% on July 1. Their prior rates are zero in the official 2025 register, retained in
`p4-pa-register-2025-prior.txt`. McKeesport school entries also report July 1, but remain 0.5% in both editions;
the input keeps the periods without inventing a rate change.

The December 2 real-time register was compared with all official rows. Numeric changes concern Philadelphia,
one Lancaster LST row, and future Kennett-area schedules. East Marlborough's Kennett school rate falls from
1% to 0.5% **January 1, 2027**, so 2026 retains 1%; the other reported Kennett dates are also 2027.
The numeric/date comparison extract is `p4-pa-register-realtime.txt`.

For Lancaster PSD 360999, June's row totals only $47; the current register gives $52.
The [City's tax FAQ](https://www.cityoflancasterpa.gov/tax-fees-faq/) independently confirms **$47 city + $5 school**
for all three city school districts. The normalized schedules use that sourced $52 total throughout 2026.

## Population and boundaries

[Vintage 2025 Pennsylvania estimates](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_42.csv)
give **13,059,432** residents. State and all 67 county totals reconcile exactly. Preserve all 2,570 county-specific
MCD counts plus coextensive Philadelphia's county-place count. For incorporated places the MCD counts equal
the county-specific place counts in this release. Thus townships also keep current counts instead of sharing a
single county remainder. The script's `places` entries deliberately include these Census MCDs.

Join DCED county/name/class to those geographies, retaining cross-county parts and normalizing home-rule names.
The register spells Upper Mahantongo as Upper Mahantango. River Valley's ID is confirmed as NCES 4203750 in
[PDE EdNA](https://www.edna.pa.gov/Screens/wfInstitutionDetails.aspx?ID=26696), matching Census's former
Blairsville-Saltsburg label. The explicit crosswalk is `boundary-crosswalk.json`.

For the 61 municipal pieces with multiple PSDs, intersect the internal points from
[2020 Census geographic-header blocks](https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Pennsylvania/pa2020.pl.zip)
with [TIGER 2025 MCD](https://www2.census.gov/geo/tiger/TIGER2025/COUSUB/tl_2025_42_cousub.zip) and
[unified-school boundaries](https://www2.census.gov/geo/tiger/TIGER2025/UNSD/tl_2025_42_unsd.zip).
Applying current MCD boundaries first includes prior annexations such as Wheatland into Hermitage.
Constrain each school assignment to a DCED-published municipal/school pair. If no unique school polygon covers
a point, retain its 2020 school assignment when that pair is permitted; no nearest-boundary fallback was needed.
The extract retains 22,705 block rows, original codes, counts, coordinates and derived current assignments.

P3a scales the old block shares to each current municipal count with integer largest remainders, using area ID
to break ties. Every block occurs once and every resident is allocated once. The result contains 2,634 areas,
including untaxed residents and zero-weight district portions. Benner illustrates a material split: its 8,995
current residents become 8,853 Bellefonte / 142 State College, with different school EIT rates.

The [state's boundary-change report](https://www.pa.gov/content/dam/copapwp-pagov/en/oa/documents/programs/information-technology/documents/geoboardquarterlymeeting_20260820_slides.pdf)
supports combining former Sandy/DuBois, Callimont/Larimer and South New Castle/Shenango pieces for 2026 tax
purposes while retaining their 2025 counts. DuBois/Sandy's pre-January-5 rates and LST agree, so the four-day
pre-consolidation period does not change the benchmark. The report also lists 2026 Landisburg/Tyrone and
Pittston/Jenkins boundary adjustments. Their transferred population is not independently available here;
those weights retain the 2025 geography proxy and are estimated.

## Estimates and unresolved portions

Every P3a output number is `estimated: true`, including verified zero component results: it is a benchmark,
period allocation, population proxy, effective-rate conversion or weighted estimate. The original enacted
rates, fees and exemption amounts in `schedules.json` remain published, not estimated.

Eleven register portions have no block internal point within the permitted school polygon. Zero allocation is
an assumption, not evidence that the legal taxing portion has no residents. Seven do not affect benchmark tax
because their alternatives have identical liability. Four have a material range:

| Municipality | Current residents | Benchmark alternatives including LST | Allocation used |
| --- | ---: | ---: | --- |
| Lower Allen | 21,254 | $1,214.50–$1,402 | All to higher Mechanicsburg portion |
| Black Lick, Indiana | 1,105 | $802–$989.50 | Mapped River Valley portion, higher liability |
| Young, Indiana | 1,670 | $802–$989.50 | All to higher River Valley portion |
| Wampum | 541 | $797–$802 | Mapped Ellwood City portion, higher LST |

The first and third require explicit conservative overrides of the point-derived allocation; all original
geographic assignments remain in the extract. All eleven gaps and the two overrides are machine-readable in
`normalization-summary.json`. The total upper-to-lower sensitivity for these four municipalities is
**0.00046026938 percentage points**, or about **$0.35** at the benchmark. This bounds these four allocation gaps;
it does not bound all older-block, geographic-change or worker-population sampling error.

LST uses the full statutory annual charge, a conservative assumption where payroll frequency is absent.
DCED requires period withholding and downward cent rounding for combined charges above $10; $52 over 24
periods can withhold $51.84. The contract has no payroll calendar. Applying the resulting effective percent to
other wages also approximates fixed fees and low-income relief. Commutes, multiple worksites/employers,
interstate/Philadelphia credits, actual local deductions and individual relief cannot be reconstructed from
the household facts. Their schedules and considerations are retained for review, not silently added as tax.
No whole core schedule or default is blocked by the contract.

## Independent examples and validation

`tests/us/p4-pa/independent-2026.json` contains new locked reference cases. They were calculated separately with
Python rational arithmetic from the publisher schedules and allocation inputs, without reading engine/P3a
output. Representative calculations at $75,000 are:

| Case | Independent calculation | Annual local tax |
| --- | --- | ---: |
| Pittsburgh / Pittsburgh SD | $75,000 × (1% + 2%) + $52 | $2,302 |
| Pittsburgh / Baldwin-Whitehall SD | $75,000 × (1% + 0.5%) + $52 | $1,177 |
| Scranton | $75,000 × (2.4% + 1%) + $156 | $2,706 |
| Harrisburg | $75,000 × (1.5% + 0.5%) + $156 | $1,656 |
| Pennsbury, same residence/work | $75,000 × max(0.312%, 1%) + $52 | $802 |
| Philadelphia resident | $75,000 × (3.74% × 181 + 3.735% × 184) / 365 | $2,803.109589… |
| Philadelphia nonresident city worker | $75,000 × (3.43% × 181 + 3.425% × 184) / 365 | $2,570.609589… |
| Collingdale | $75,000 × 1% × 184 / 365 | $378.082192… |
| Springfield, Delaware | Collingdale calculation + $52 LST | $430.082192… |
| Yardley | Verified zero EIT and LST, residents remain in denominator | $0 |

Independent exact statewide rate: `9098010832811 / 5720031216000` percent. Tests verify all publisher rows,
effective periods, sources/pins, full supplement reproduction, population reconciliation, material overlaps,
the boundary assumptions and attachment through the production loader. Other state/federal fields in that
loader test are explicitly synthetic; the PA specialist never writes another collector's files.

Reproduce with the pinned Node 26 toolchain:

```sh
fnm exec --using=26 npm ci
fnm exec --using=26 node --import tsx scripts/us/derive/local-income.ts data/us/2026/local/pa/local-input.json
fnm exec --using=26 node --import tsx tests/us/p4-pa/regenerate.ts
fnm exec --using=26 node --import tsx --test tests/us/p4-pa/collection.test.ts
fnm exec --using=26 npm run check
```

The serializer only shares identical evidence objects, capped below YAML's safe alias limit; it changes no
values or evidence text. `sources.yaml` is a collector-owned registry to merge into the federal registry.
The loader consumes only `local-income.yaml`; the other files retain normalized source inputs and limitations.

HTML/PDF publications were cached with the required `fetch-source` command. The shared source index was
restored because it is outside this collector's ownership. The register form yields no text through that
helper, XLS is unsupported, and the full Census CSV exceeds its 250 KB limit. Those sources therefore use
explicit column projections with original URLs/hashes and extraction methods; no collector contacts are copied.
The block extract records derived assignments separately from verbatim Census fields and pins boundary ZIPs.

`npm run year-diff -- 2026 --data data/us` reports `no other year to compare 2026 with`.
There is no US 2025 baseline; Canadian year differences are unrelated to this collection.
The scoped reference/loader tests and full `npm run check` are the relevant validation gates.

Final validation passed: `npm ci`, all eight PA reference/loader tests, and `npm run check` with 12,840 tests,
build, smoke inventory and browser smoke checks (40 pages, 323 states, 28 contrast scans, four axe scans).
All 22,705 cached block counts, original codes/coordinates and packet weights were also checked against the
original Census geographic-header file; assignments agree except for the two documented conservative overrides.

The browser required execution outside the macOS sandbox. One run then timed out in the unchanged Canadian
GIS scenario; a fresh complete run passed. The built app is byte-identical to base commit `dc1aa87`:
`42b80299db74cb22c0eee7b5acba7c4b29ee710a6302e70725ce8d91d6430340` (SHA-256).
