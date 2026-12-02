# P4-OH: Ohio local income taxes, 2026

Issue [#420](https://github.com/yuorme/tax-visualizer/issues/420), draft
[PR #451](https://github.com/yuorme/tax-visualizer/pull/451). Collector: Codex Sol (`gpt-6.1-sol`), `xhigh`.
Fix round addresses Codex Astra (`gpt-6.2-astra`), `high`, verdict at `fc97b85` and the #425 credit decision.
Only Ohio local data, tests, this note and `p4-oh-` extracts change. Canadian goldens, regional Ohio data,
contracts, engine and shared derivation scripts remain unchanged. Tax year 2026 only.

## Result and files

The estimated Basic default is **1.45856394373687% of gross wages**: municipal/JEDD **1.26159344392915%**
plus school **0.196970499807711%**. The unchanged P3a CLI returns 1.4585639437368685%; independent rational
arithmetic returns 1.4585639437368652%. This is an estimated effective rate at $75,000, not a statutory rate.
School levies occupy `county` once; municipal and JEDD/JEDZ levies occupy `city`. These are output buckets.

- `local-income.yaml`: loader supplement, produced by the unchanged `scripts/us/derive/local-income.ts`.
- `derive-input.json`: pinned normalized inputs; `collect.ts` reproduces it from retained publisher extracts.
- `schedules.yaml`: 682 municipal schedules (671 positive), 613 current school schedules (214 positive:
  146 traditional, 68 earned), school 7105 inferred zero, 153 JEDD schedules, and individual municipal zero audits.
- `credits.yaml`: 668 archived local credit programs, flagged `not-yet-modelled: true`; see #425 below.
- `sources.yaml`: specialist registry for the federal collector to integrate. The shared source index is not edited.

All 885 positive ordinary municipal/school levies are represented. Matched JEDD boundaries add 97 distinct
levy IDs, including zero-population intersections; 76 matched districts have populated 2020 blocks. There are
1,005 contextual input worksheets, because municipal tax after a JEDD credit differs from its ordinary variant.
No levy begins only above the benchmark, and no 2027 parameter is imported.

## Official publications and corrections

Every extract is under `docs/verification/2026/sources/p4-oh-*`. Headers retain retrieval dates and original
hashes; the input pins every retained extract's bytes. Large spatial downloads use compact, reproducible
sufficient statistics with original URLs and hashes, rather than pretending the geometry is a text publication.

- [Finder municipal rates][municipal] and [school rates][schools] retain their dated historical rows.
  The final [2026 school table][school-list] independently confirms all 214 taxing school districts and bases.
- [ORC 718.01(R)][muni-law] defines qualifying wages; [718.03][withholding] establishes withholding.
  [5748.01][school-law] distinguishes traditional and earned school bases. [715.72][jedd-law] supplies JEDD
  authority and Chapter 718 rules; [718.16][credit-law] requires municipal resident credit for JEDD/JEDZ work
  to the same extent as work in another municipality.
- [2025 return instructions][instructions] publish the $2,150 exemption at MAGI $40,001–$80,000.
  Enacted [HB96 Greenbook][freeze], printed page 2, freezes exemption indexing for 2025 and 2026. The exemption
  is enacted for 2026, not an inflation projection. School whole-dollar rounding carries forward the 2025
  instruction as an estimate pending final 2026 instructions. [KFF's 2026 summary][kff] supplies the $1,672 premium.
- RITA's dated profiles supply omitted/expired Finder levies: [Germantown][germantown] 1.5% since January 2020,
  [North Hampton][north-hampton] 1% since July 2025, and [Stockport][stockport] 1% since July 2023.
- [Washington Court House's notice][washington] reduces 1.95% to 1.75% on January 1, 2026, superseding Finder.
  [Clayton's notice][clayton] confirms its 2.5% 2026 rate. RITA agency start dates are not assumed rate changes.
- [Woodville's notice][woodville] implements Ordinance 1-2026, passed February 23: **1% from July 1, 2026**,
  with no commuter credit. Finder and the other rosters omit it. The PDF is scanned; the retained manual
  transcription was visually checked against a rendered page, including dates, rate and no-credit statement.
- [Indian Hill's January 2026 bulletin][indian-hill], page 3, confirms enacted **0.5% from January 1, 2026**.
  The village's [instructions][indian-instructions] and [FAQ][indian-faq] establish a resident Ohio-AGI base,
  local adjustments and no commuter credit. Carry forward the 2025 base instruction as estimated; the 2026 rate
  is enacted. Finder's stale 0.45% remains recorded as superseded. Retirement deferrals reduce Ohio AGI and are
  not added back as municipal qualifying wages. They are zero in this benchmark.

Finder's legacy municipal codes join to current Census codes by name: `81214` Washington → `81718` Washington
Court House; `81942` Waverly City → `81935` Waverly village; `83111` West Carrollton City → `83090` West Carrollton.
These three joins remain explicit estimates; levy IDs preserve the published tax codes. [Waverly's authority
publication][waverly] confirms its 1% wage tax. Distinct Valley View and Valleyview names are never collapsed.

## Individual checks of municipalities without a positive schedule

All **253** current Census municipalities without a positive schedule have individual records in
`unlistedMunicipalities`. Each name/code is checked against active Finder, [RITA's 2026 rate/credit table][rita],
the first [CCA 2026 table][cca], and [Columbus's statewide reference roster][roster]. No other positive match
is silently assigned zero. Columbus still lists College Corner at 1%; Finder explicitly ends that levy on
September 12, 2025 and publishes zero from September 13. The stale Columbus entry is recorded and superseded.
[Beavercreek's taxation page][beavercreek] explicitly confirms no current municipal income tax.

Eight zero entries have explicit official support. The other **245** remain conservative, unresolved zero
estimates after the four-roster check. Absence from several rosters is not a statutory no-tax statement; these
are individually flagged `estimated: true`, with sources and an explanation. This is the remaining sourcing
limit, not a claim that every local tax office has reported promptly. Woodville is removed from the zero audit.

## Benchmark and worked tests

Single adult under 65, no dependents; one ordinary covered private-sector job; full-year residence and work at
the same point. Gross wages $75,000, Section 125 single premium $1,672, no retirement deferrals or other income.
The benchmark is selected by the plan, not a published taxpayer example. Uniform wages across 365 days are an
explicit estimate for part-year taxes. Municipal/JEDD worksheets retain nearest cents as a common-case estimate.

- Ordinary municipal and earned-school base: $75,000 − $1,672 = **$73,328**. Municipal qualifying wages add back
  traditional retirement deferrals; the earned-school MAGI wage base does not. Neither deducts personal exemptions.
- Traditional school base: $73,328 − $2,150 = **$71,178**. No state zero bracket or federal standard deduction.
  School liability rounds half-up to whole dollars. City/JEDD tax does not credit school tax.
- Indian Hill resident Ohio AGI: **$73,328**, with no personal exemption or adjustment at this wages-only benchmark.
  $73,328 × 0.5% = **$366.64**. Woodville: $73,328 × 1% × **184/365** = **$369.65**.

The 13 original individual cases in `worked-2026.json` are preserved. `review-worked-2026.json` adds ten worked
area examples. Tests also cover the three May-start JEDD worksheets and senior-credit parameters. These are
independent data worksheets; the aggregate fixture changes only for the sourced corrections and new boundaries.

| Review example | Municipal tax after resident credit | JEDD tax | School tax |
| --- | ---: | ---: | ---: |
| Woodville, July 1 start | 369.65 | 0 | 0 |
| Indian Hill, resident Ohio AGI | 366.64 | 0 | 0 |
| Unincorporated Harpersfield–Geneva JEDD II | 0 | 1,099.92 | 917 |
| Bedford Heights / Beachwood West JEDZ | 1,466.56 − 1,466.56 = 0 | 1,466.56 | 0 |
| Columbus / Blendon Township JEDZ | 1,833.20 − 1,466.56 = 366.64 | 1,466.56 | 550 |
| Minerva Park / Blendon Township JEDZ, no credit | 1,466.56 | 1,466.56 | 550 |
| Norton / Norton–Barberton JEDZ, 1.5% credit cap | 1,466.56 − 1,099.92 = 366.64 | 1,466.56 | 0 |
| Perrysburg / Perrysburg Township–Toledo JEDZ | 1,099.92 − 549.96 = 549.96 | 1,099.92 | 356 |

For each overlap, credit = min(resident municipal tax, JEDD tax × factor, wages × credit limit). JEDD tax is
charged once and the credit reduces municipal tax once. Perrysburg's factor is 50%, capped at 0.75% of wages.
Norton's 100% factor is capped at 1.5%; Minerva Park has no credit. Columbus, Akron, Stow and Perrysburg use the
current Columbus roster as estimated 2026 carry-forwards; RITA/CCA's 2026 parameters take precedence.
The unmatched Sylvania–Toledo polygon remains in a worked area without an unsourced JEDD charge.
Missing Jersey–New Albany polygons do not erase their three May 1 worksheets:
$73,328 × 2% × **245/365** = **$984.40** each, retained in the catalog but not assigned invented populations.

## Boundaries, population and independent proof

The [Census Vintage 2025 subcounty file][population] supplies **11,900,510** residents, 88 county totals and
county-place counts (summary level 157, excluding `99990` balances). County and place counts use the same vintage;
statewide place totals are not substituted for county parts. [2025 place polygons][places] match that geography.
The [2020 PL file][blocks] supplies all **276,428** blocks, **11,799,448** residents and internal points.
Point-in-polygon membership joins current incorporated places, Ohio's [school polygons][boundaries] (`TAXID`),
and Ohio's [active JEDD/JEDZ polygons][jedd-polygons] (`jedd_id`). Blocks crossing boundaries remain spatial estimates.

There are 141 active statewide polygon IDs; **138** match the 153 active rate IDs. Matched districts contain
**487 populated blocks**, **42,975 Census 2020 residents**, in **76** districts with population. These are older
allocation weights, not current job counts. Unmatched polygon 9069 contains another 584 Census residents.
Union and Union City retain distinct names and credit rules; a worked overlap regression covers that join.
No block internal point belongs to multiple active JEDD IDs. Empty/unpopulated districts remain inventoried.

`normalize-geography.py` retains exact population sums, block counts, sorted block-row hashes and JEDD ID lists
for **2,478** intersections. The originals exceed the fetch utility's size cap or contain binary geometry;
compact normalized extracts retain their URLs/hashes and reproducible sufficient statistics. The unchanged P3a
script preserves each current county-place count, then splits it among school/JEDD intersections with exact
integer largest remainders using 2020 weights. It separately allocates each county's unincorporated remainder.
Summing block populations within an intersection preserves the allocation; stable area IDs break remainder ties.

The final **2,476** exclusive areas reconcile to every county, place and the state denominator. They contain
**7,567,136** residents with municipal/JEDD levies and **2,383,177** with school levies. **3,206,989** residents
have no modeled levy and remain at zero in the denominator. Franklin's Columbus/Westerville ordinary portion
has **36,314** residents and the JEDD portion **551**, preserving the combined **36,865**.

`independent-allocation.py` uses Python Decimal, fractions and integers, reading publisher extracts and geography
without P3a input/output. It reproduces weighted cents **175,803,705,200** school and **1,126,020,404,656**
municipal/JEDD. Divide each by 11,900,510 × 75,000 to obtain percentage points. Tests check both integers exactly
and percentages to 1e-10, unchanged tolerance. The school numerator decreases by 293,400 weighted cents because
finer intersections change integer remainders; school rates and individual worksheets are unchanged.

## Local credits archived for later modelling (#425)

Local credits exist. `credits.yaml` uses open program IDs and numeric datum envelopes, with
`not-yet-modelled: true`. Its `state-credit` stage is an archival contract envelope for these **local** programs,
not state-credit work reassigned from the Midwest collector. The launch loader does not attach this inventory
as state tax. Tests validate every program with the merged contract; federal integration retains the specialist file.

- [ORC 5748.06][senior] provides **$50 per school return**, capped at school tax due, if the taxpayer or a
  joint-return spouse attains age 65 during the year. It applies to traditional and earned bases. The benchmark
  adult is under 65. Worked examples retain $733 − $50 = **$683** and $20 − min($20, $50) = **$0**; a joint
  return gets one credit, not one per spouse. This is enacted for 2026, not projected.
- The other 667 programs retain matched municipal commuter-credit factors and limits, including explicit no-credit
  parameters for Indian Hill and Woodville. RITA and CCA supply 2026 tables; **222** entries use estimated
  carry-forwards of Columbus's current reference roster. ORC 718.16 extends these credits to JEDD/JEDZ work.
  Basic overlap worksheets apply them; the engine does not dynamically calculate household commuting credits.
- Fredericksburg and the three county-qualified Oakwoods lack unambiguous matching credit parameters; they
  remain an inventory gap, not an assertion of no credit.
  No additional local household credit with published 2026 parameters was identified in the checked publications.
  State credits and dependent-care credits are outside this specialist file.

## Estimates, unresolved evidence and contract fit

All defaults, 2026 population proxies, allocated counts, benchmark dollars and effective percentages are
`estimated: true`, with derivations. Published statutory 2026 rates are unestimated; there are no indexed projections.

- Rate IDs **9032, 9061, 9062, 9070, 9071, 9072, 9074, 9082, 9102, 9136, 9156, 9157, 9158, 9159, 9160** lack
  active polygons. Their schedules and worksheets are retained; allocation is conservatively omitted.
  Polygons **9022, 9069, 9123** lack active 2026 Finder rates. Membership is preserved with levy omitted as an
  unresolved estimate. Neither set is a verified zero or an invented district population.
- The 245 individually audited municipal zero assumptions and the 222 Columbus credit carry-forwards remain
  unresolved estimates. Current active polygons proxy 2026 boundaries; same residence/work proxies job location.
  Spatial municipality/JEDD overlaps are not certified parcels or observed commuting patterns.
- School 7105 (Southeastern, Ross) lacks an active Finder row; its last tax ended in 2004 and the final 2026
  taxing list omits it. Its estimated zero covers 6,104 allocated residents. The `Not a School District` polygon
  (LEA 99997) remains separate. The school senior credit is zero for the under-65 benchmark.
- Nine populated block points, totaling 295 residents, fall just outside school polygons. Assign the nearest
  polygon; distances remain in coordinate degrees. All nine assigned school districts are untaxed.
- Youngstown's Trumbull county-place part has one current resident and zero 2020 weights. Assign it to untaxed
  Girard CSD 7807 and discard the other two zero-weight areas, explaining 2,478 raw versus 2,476 output areas.
- Three legacy code joins, premium benchmark, Indian Hill base instruction, school rounding carry-forward and
  municipal cents rounding are the other estimates. No actual JEDD job counts are inferred from resident counts.

No core rule needs a contract change. `local-taxable-income` plus worksheets expresses both school bases,
municipal qualifying wages, partial years and cross-levy credits. `state-adjusted-gross-income` represents Indian
Hill. Remaining problems are missing evidence. No source, contract or derivation file outside ownership changes.

## Reproduction and validation

```sh
fnm exec --using=26 npm ci
fnm exec --using=26 node --import tsx tests/us/p4-oh/collect.ts
fnm exec --using=26 node --import tsx scripts/us/derive/local-income.ts \
  data/us/2026/local/oh/derive-input.json > /tmp/p4-oh-derived.json
fnm exec --using=26 node --import tsx tests/us/p4-oh/write-supplement.ts /tmp/p4-oh-derived.json
python3 tests/us/p4-oh/independent-allocation.py
fnm exec --using=26 node --import tsx --test tests/us/p4-oh/collection.test.ts
fnm exec --using=26 npm run lint
fnm exec --using=26 npm run check
```

To repeat geography, download the five originals in `p4-oh-geography.txt`, verify hashes, install
`shapely==2.0.7` and `pyshp==3.1.10` in a temporary environment, and pass PL ZIP, place ZIP, school GeoJSON,
population CSV and active JEDD GeoJSON to `normalize-geography.py`. Selected populations and groups must match.
The loader test attaches the real supplement and registry to a temporary synthetic federal/regional fixture;
it does not claim that concurrent federal/Midwest collections are present in this branch.

The previous collection ran `year-diff -- 2026`, which only inspects Canadian `data/years/`; its baseline report
was unchanged. Ohio source-pin, reproduction, loader, worked-example and independent allocation tests provide
the relevant verification here. Final lint and full check results are recorded on PR #451.

[municipal]: https://thefinder.tax.ohio.gov/api/file-downloads/content?target=Muni%2FOHMuniRateTable.csv
[schools]: https://thefinder.tax.ohio.gov/api/file-downloads/content?target=SD%2FOHSDRateTable.csv
[school-list]: https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/employer_withholding/2025-2026%20NYP%20Updates/School_Districts_2026.pdf
[muni-law]: https://codes.ohio.gov/ohio-revised-code/section-718.01
[withholding]: https://codes.ohio.gov/ohio-revised-code/section-718.03
[school-law]: https://codes.ohio.gov/ohio-revised-code/section-5748.01
[jedd-law]: https://codes.ohio.gov/ohio-revised-code/section-715.72
[credit-law]: https://codes.ohio.gov/ohio-revised-code/section-718.16
[instructions]: https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf
[freeze]: https://www.lsc.ohio.gov/assets/legislation/136/hb96/en0/files/hb96-tax-greenbook-as-enacted-136th-general-assembly.pdf
[kff]: https://files.kff.org/attachment/Employer-Health-Benefits-Survey-2026-Annual-Survey-Summary-of-Findings.pdf
[germantown]: https://www.ritaohio.com/municipalities/Home/MemberPage?id=353
[north-hampton]: https://www.ritaohio.com/municipalities/Home/MemberPage?id=695
[stockport]: https://www.ritaohio.com/municipalities/Home/MemberPage?id=719
[washington]: https://cityofwch.com/183/Tax-Department
[clayton]: https://www.clayton.oh.us/DocumentCenter/View/6946/Clayton-NP-WH
[woodville]: https://www.villageofwoodville.com/_files/ugd/ef2ef5_7f2c69d239cb4b4280d39b32dcae18ad.pdf
[indian-hill]: https://storage.googleapis.com/proudcity/indianhilloh/2026/01/0d483799-1-28-26-color-correction.pdf
[indian-instructions]: https://storage.googleapis.com/proudcity/indianhilloh/2026/01/7ab77d05-tax-form-2025-with-instructions-fillable.pdf
[indian-faq]: https://indianhill.gov/tax-faqs/
[rita]: https://www.ritaohio.com/TaxRatesTable/Home/GetTaxRatesByYear?TaxYear=2026&FilterString=ALL
[cca]: https://www.ccaohio.gov/tax-rates
[roster]: https://municipalities.columbus.gov/PrintAllMunis.aspx
[beavercreek]: https://beavercreekohio.gov/281/Taxation
[waverly]: https://webgen1files1.revize.com/waverlyoh/Documents/Village%20By%20Department/Village%20Departments/Income%20Tax/Employer/New%20Employer%20Information7.pdf
[population]: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_39.csv
[places]: https://www2.census.gov/geo/tiger/TIGER2025/PLACE/tl_2025_39_place.zip
[blocks]: https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Ohio/oh2020.pl.zip
[boundaries]: https://maps.ohio.gov/arcgis/rest/services/Education/ODE_Layers/MapServer/1
[jedd-polygons]: https://maps.ohio.gov/arcgis/rest/services/Hosted/JEDDJEDZ/FeatureServer/0
[senior]: https://codes.ohio.gov/ohio-revised-code/section-5748.06
