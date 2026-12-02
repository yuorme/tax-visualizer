# P4-OH: Ohio local income taxes, 2026

Issue [#420](https://github.com/yuorme/tax-visualizer/issues/420). Data collector: Codex Sol
(`gpt-6.1-sol`), effort `xhigh`; requested reviewer: Codex Astra, `high`.
This is the Ohio local supplement for P4-fed integration, not an engine or publication change.
No existing golden, Canadian data, contract, derivation script, or regional Ohio file changes.

## Result and coverage

The estimated Basic local rate is **1.45233635672309% of gross wages**: municipal **1.25536552818997%**
plus school **0.196970828533119%**. School levies occupy the `county` output component exactly once;
municipal levies occupy `city`. These labels do not claim that a school levy is a county-government tax.
No modeled levy starts only above the benchmark, so each `onlyAboveBenchmark` flag is false.

`data/us/2026/local/oh/local-income.yaml` is the P3 loader supplement. `schedules.yaml` retains statutory rates,
tax-base categories, source evidence and published effective ranges, separately from the derived effective rates.
It has 681 municipal entries (670 positive), 613 current Finder school entries (214 positive: 146 traditional,
68 earned-income), an explicit inferred-zero entry for school 7105, and the separate 153-schedule JEDD/JEDZ inventory.
All 884 positive ordinary municipal/school levies appear in the allocation. No 2027 levy is imported.
All ordinary municipal/school rates used here apply throughout 2026; no source-supported mid-year rate change
was found in those schedules. RITA's mid-year **agency start** dates are not tax-rate effective dates.

The default assumes an ordinary adult worker outside special JEDD/JEDZ parcels. Their rates are retained,
but a statewide compatible boundary allocation was not sourced. This conservative omission can understate tax;
it is recorded as `estimated: true`, not verified zero. See the gaps below before publication.

## Official sources and source discrepancies

All extracts have the `p4-oh-` prefix under [sources](../sources/). Original response hashes and retrieval dates
are in their headers; `derive-input.json` pins every extract's bytes. `sources.yaml` supplies the registry for
P4-fed to merge into its shared registry. The shared source index remains P4-fed-owned.

- [Finder municipal rates][municipal] retain the original dated rows. [Finder school rates][schools] give tax IDs,
  IRNs, dates, rates and base labels. The final [2026 school table][school-list] independently confirms the taxing
  districts and distinguishes traditional and earned bases. Its table contains 214 taxing districts; the general
  school-information webpage's older count of 210 is not used.
- [ORC 718.01][muni-law], especially division (R), defines qualifying municipal wages; [718.03][withholding]
  establishes withholding on that base. [ORC 5748.01][school-law] distinguishes the two resident school bases.
- [2025 final return instructions][instructions] publish the $2,150 exemption in the $40,001–$80,000 MAGI band.
  The enacted [HB96 Greenbook][freeze], printed page 2, freezes exemption indexing in 2025 and 2026.
  This amount is enacted for 2026, not an inflation projection. The older dollar amounts printed directly in
  ORC 5747.025 are adjusted statutory starting amounts, not the final return's applicable exemption table.
- [KFF's final 2026 summary][kff] supplies the $1,672 single worker premium used by the shared Basic assumptions.
- [RITA's 2026 table][rita] and dated profiles supply rates missing from Finder: [Germantown][germantown] 1.5%
  since January 2020; [North Hampton][north-hampton] 1% since July 2025; [Stockport][stockport] 1% since July 2023.
  An expired/absent Finder row must not be interpreted as zero where the collecting authority publishes a levy.
- [Washington Court House's city notice][washington] explicitly reduces the rate from 1.95% to **1.75%** on
  January 1, 2026. It supersedes Finder's stale 1.95% municipal row. The original row remains visible in
  `supersededFinder`. Finder's separate Jefferson Township–Washington Court House JEDD row already records 1.75%.
  A proposed ordinance to retain 1.95% is not treated as enacted.
- The [Clayton/CCA notice][clayton] confirms 2.5% from January 2026, consistent with Finder. The undated CCA
  general table's older 1.5% is not used. RITA's table includes distinct Valley View and Valleyview entries;
  removing spaces from names would incorrectly join the latter's zero to the former's 2% levy.

Finder retains three historical municipal codes: `81214` Washington → current Census `81718` Washington Court
House, `81942` Waverly City → `81935` Waverly village, and `83111` West Carrollton City → `83090` West Carrollton.
These name/code joins are explicit estimates in `schedules.yaml`; levy IDs preserve the tax authority's code.
The [Waverly authority extract][waverly] also confirms its 1% wage levy. Other joins use matching published codes.

## Benchmark and independent worksheets

Single adult under 65, no dependents, full-year residence/work in the same municipality and resident school
district, one ordinary private-sector covered job, $75,000 gross wages. Use the Basic Section 125 single premium
of $1,672 and zero retirement deferrals. No other income, MAGI adjustment, expense deduction or special credit.
The $75,000 scenario is selected by the plan, not presented as an officially published taxpayer example.

- Municipal qualifying wages: $75,000 − $1,672 = **$73,328**. No FICA wage cap; traditional retirement deferrals
  would be included in municipal qualifying wages. Same-workplace/residence tax is counted once; no credit for
  tax paid to a different municipality is assumed.
- Earned school base: compensation included in MAGI, **$73,328**, without personal exemptions.
- Traditional school base: MAGI less one exemption, $73,328 − $2,150 = **$71,178**. The state income-tax zero
  bracket and federal standard deduction do not reduce this school base. City tax does not credit school tax.
- School worksheets round the resulting liability half-up to whole dollars. The published 2025 SD100 general
  rounding instruction is carried forward as an estimate pending the final 2026 booklet. Municipal worksheets
  retain nearest cents as a common-case rounding estimate; no uniform municipality-specific return-rounding
  rule is claimed. The benchmark worker has no senior credit. Derived liabilities remain estimates even where
  the underlying statutory rate is published and unestimated.

The separate `tests/us/p4-oh/worked-2026.json` contains 13 independently calculated cases. Existing goldens are
untouched. These are data worksheets, not engine snapshots or new engine behavior.

| Example | Municipal calculation | School calculation | Combined local dollars |
| --- | --- | --- | ---: |
| Cleveland / Cleveland CSD | 73,328 × 2.5% = 1,833.20 | Untaxed district | 1,833.20 |
| Columbus / Westerville CSD | 73,328 × 2.5% = 1,833.20 | Earned: 73,328 × 0.75% = 549.96 → 550 | 2,383.20 |
| Newark / Newark CSD | 73,328 × 1.75% = 1,283.24 | Traditional: 71,178 × 1% = 711.78 → 712 | 1,995.24 |
| Bowling Green / Bowling Green CSD | 73,328 × 2.15% = 1,576.55 | Traditional: 71,178 × 1.25% → 890 | 2,466.55 |
| Washington Court House / its CSD | 73,328 × 1.75% = 1,283.24 | Earned: 73,328 × 1% → 733 | 2,016.24 |
| Germantown / Valley View LSD | 73,328 × 1.5% = 1,099.92 | Traditional: 71,178 × 1.75% → 1,246 | 2,345.92 |
| North Hampton / Northwestern LSD | 73,328 × 1% = 733.28 | Earned: 73,328 × 1% → 733 | 1,466.28 |

Additional cases cover Athens, the Waverly/West Carrollton code joins, Stockport, inferred untaxed Southeastern
Ross, the 0.25% earned-school rate and the 2% traditional-school rate. Tests check actual municipal/school
intersection presence for the combined examples, the 884 levy worksheets, statutory bases and effective periods.

## Boundaries, population and allocation

The official [Vintage 2025 Ohio subcounty file][population] supplies state **11,900,510**, all 88 county totals,
and county-specific incorporated-place counts. Its layout defines summary level 157 as county/place parts;
the published `99990` rows are county balances. Statewide place totals are not substituted for county parts. County/place counts
use the same vintage. The [2025 place boundaries][places] match that population geography.

The [2020 PL file][blocks] geographic records at summary level 750 supply all **276,428** blocks, **11,799,448**
residents, population counts and internal points. Point-in-polygon membership joins them to incorporated places
and Ohio's official [OGRIP school polygons][boundaries], whose `TAXID` links directly to school-tax schedules.
Census school relationships alone are not used to establish a school taxing boundary. Block internal points
are a spatial estimate: no claim is made to know the distribution of residents inside a boundary-crossing block.

`normalize-geography.py` retains exact sums, block counts and sorted block-row hashes for **2,332**
county/place/school intersections. Its two compact extracts include original download URLs/hashes and all needed
population columns. The full CSV exceeds `fetch-source`'s 250 KB cap; the command was attempted, then the selected
unaltered columns were cached with the original hash. Geometry/ZIP responses are pinned by original hashes;
the reproducible spatial normalization caches their compact derived sufficient statistics.

The unchanged P3a script preserves each 2025 county-place count, then divides it among school intersections
using 2020 population shares and exact integer largest remainders. It separately divides county population
minus incorporated-place residents among remainder intersections. Summing blocks within the same intersection
before passing weights to P3a preserves every denominator, remainder and tie result; no additional rounding
occurs. Thus the normalized packet has one `block-sum-*` weight per intersection rather than repeated block IDs.

The final **2,330** mutually exclusive areas reconcile to every county and place and the state denominator.
They contain **7,526,884** residents with ordinary municipal levies and **2,383,179** with school levies, with
overlaps retained. **3,235,977** residents have neither modeled levy and remain in the denominator at zero.
Franklin County's Columbus/Westerville intersection receives **36,865** residents; the Columbus city tax and
Westerville school tax appear once each there, rather than treating all Columbus residents as one school district.

Independent Python `Decimal`/integer arithmetic, written separately from P3a, reproduced population-weighted
cents of **175,803,998,600** for school and **1,120,461,751,641** for municipal tax. Divide each by
11,900,510 × 75,000 to obtain the percentage components above. The fixtures retain those integer numerators;
the derivation's floating-point percentages differ from the exact rational result by less than 0.00000000000001
percentage points. The tests use the independent rational values and check both numerators exactly.

## Estimates and remaining gaps

All derived defaults, populations used for 2026, allocation counts, benchmark dollars and effective percentages
are `estimated: true`, with source vintages and derivations. Published underlying 2026 statutory rates are not
marked projected. There are no indexed-amount projections in this supplement.

- JEDD/JEDZ allocation remains unsourced. The explicit common-case assumption is that benchmark residence and
  workplace lie outside their parcels. The inventory is not evidence of zero liability inside those districts.
- For ordinary municipalities omitted from Finder and without another sourced levy, infer zero after the RITA
  cross-check. This is a conservative default assumption, not a guarantee for every address or an independently
  verified zero for every collecting authority. RITA supplies the three positive omissions listed above.
- School 7105 (Southeastern, Ross) lacks an active Finder row; its last historical tax ended in 2004, and the
  final 2026 taxing list omits it. Record estimated zero, not the expired 0.75%. Its areas have 6,104 allocated
  residents. Ohio's `Not a School District` polygon (LEA 99997) is separately preserved without a school levy.
- Nine populated block points, totaling 295 Census residents, fall just outside the Ohio school polygons.
  Choose the nearest polygon; distances are retained in coordinate degrees, not mislabeled as meters. All nine
  assigned school districts are untaxed, so these repairs do not create school tax. The choice remains estimated.
- Youngstown's Trumbull county-place part has one 2025 resident but zero population in all three 2020 school
  intersections. Assign that one resident to untaxed Girard CSD 7807, the conservative tied zero-tax choice, and
  discard the other two zero-weight areas. No 2020 resident is lost; this explains 2,332 raw versus 2,330 output areas.
- Three legacy code/name joins, Census boundary proxies, the Section 125 benchmark, school instruction carry-forward
  and municipal rounding are the other estimates described above. Address-level commuting credits and JEDD job
  locations are not inferred from resident populations.

No core municipal or school rule needs a contract change. `local-taxable-income` plus a sourced worksheet
expresses both school bases and municipal qualifying wages, including rounding. The unresolved JEDD boundaries
are missing collection evidence, not an unexpressible formula. Review/publication should decide whether the
documented outside-JEDD assumption is sufficient or commission a separate boundary collection.

## Reproduction, integration and validation

```sh
fnm exec --using=26 npm ci
fnm exec --using=26 node --import tsx tests/us/p4-oh/collect.ts
fnm exec --using=26 node --import tsx scripts/us/derive/local-income.ts \
  data/us/2026/local/oh/derive-input.json > /tmp/p4-oh-derived.json
fnm exec --using=26 node --import tsx tests/us/p4-oh/write-supplement.ts /tmp/p4-oh-derived.json
fnm exec --using=26 node --import tsx --test tests/us/p4-oh/collection.test.ts
fnm exec --using=26 npm run check
```

To repeat the spatial extraction, download the four originals listed in `p4-oh-geography.txt`, compare their
SHA-256 hashes, install `shapely==2.0.7` and `pyshp==3.1.10` in a temporary Python environment, then run
`normalize-geography.py` with the PL ZIP, place ZIP, school GeoJSON and subcounty CSV paths in that order.
Its population selection and group sums must match the two committed compact extracts.

P4-fed merges the Ohio source registry into its shared `2026/sources.yaml` and retains the specialist file.
The Midwest regional Ohio file leaves `localIncome` missing for the production loader to attach this supplement.
The loader test copies the existing synthetic federal/regional fixture to a temporary directory, changes only
its jurisdiction to OH, and attaches the production supplement with its complete source registry. It does not
claim the still-separate Midwest/federal collection is present in this branch.

Validation: `npm ci`, the unchanged derivation CLI, independent worksheet arithmetic, source-pin checks,
production loader attachment and the targeted Ohio tests. Full `npm run check` results are recorded in the PR.
`npm run year-diff -- 2026` also passed: it compares only `data/years/`, so it reports the existing Canadian
2025–2026 difference (387 changed, 21 suspiciously unchanged, 27 added, 17 removed, four replaced; 788 opted out).
Those are unchanged baseline Canadian values, outside this issue; no Ohio or other US value is inspected by that
command. The Ohio reference/derivation tests supply the relevant year-specific verification here.

[municipal]: https://thefinder.tax.ohio.gov/api/file-downloads/content?target=Muni%2FOHMuniRateTable.csv
[schools]: https://thefinder.tax.ohio.gov/api/file-downloads/content?target=SD%2FOHSDRateTable.csv
[school-list]: https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/employer_withholding/2025-2026%20NYP%20Updates/School_Districts_2026.pdf
[muni-law]: https://codes.ohio.gov/ohio-revised-code/section-718.01
[withholding]: https://codes.ohio.gov/ohio-revised-code/section-718.03
[school-law]: https://codes.ohio.gov/ohio-revised-code/section-5748.01
[instructions]: https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf
[freeze]: https://www.lsc.ohio.gov/assets/legislation/136/hb96/en0/files/hb96-tax-greenbook-as-enacted-136th-general-assembly.pdf
[kff]: https://files.kff.org/attachment/Employer-Health-Benefits-Survey-2026-Annual-Survey-Summary-of-Findings.pdf
[rita]: https://www.ritaohio.com/TaxRatesTable/Home/GetTaxRatesByYear?TaxYear=2026&FilterString=ALL
[germantown]: https://www.ritaohio.com/municipalities/Home/MemberPage?id=353
[north-hampton]: https://www.ritaohio.com/municipalities/Home/MemberPage?id=695
[stockport]: https://www.ritaohio.com/municipalities/Home/MemberPage?id=719
[washington]: https://cityofwch.com/183/Tax-Department
[clayton]: https://www.clayton.oh.us/DocumentCenter/View/6946/Clayton-NP-WH
[waverly]: https://webgen1files1.revize.com/waverlyoh/Documents/Village%20By%20Department/Village%20Departments/Income%20Tax/Employer/New%20Employer%20Information7.pdf
[population]: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_39.csv
[places]: https://www2.census.gov/geo/tiger/TIGER2025/PLACE/tl_2025_39_place.zip
[blocks]: https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Ohio/oh2020.pl.zip
[boundaries]: https://maps.ohio.gov/arcgis/rest/services/Education/ODE_Layers/MapServer/1
