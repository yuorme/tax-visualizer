# Ohio 2026 local schedules

[Collection #420](https://github.com/yuorme/tax-visualizer/issues/420) stages inputs for
[engine #1050](https://github.com/yuorme/tax-visualizer/issues/1050).
[Acceptance #918](https://github.com/yuorme/tax-visualizer/issues/918) remains pending.
Production still reports missing local income. The loader registers the sources only.
Parse `data/us/2026/local/oh/schedules.json` with `ohioLocalSchedulesSchema` in `src/us/data/schema.ts`.
All rates, credit factors and caps are fractions. Intersect inclusive periods with 2026.
Far-future end dates mean open-ended coverage in the roster. They make no prediction for future years.

## How to join the records

The keys in `population.areas` identify county, Census place, school and optional workplace district.
Use each row's explicit string keys in `schools`, `municipalities` and `workplaces`, preserving leading zeros.
Null municipality means unincorporated. Null workplace means no mapped district at the block point.
Each resident belongs to one area, including those without a levy. Charge school separately from municipal tax.

| School base | Taxing districts | Areas | Residents |
| --- | ---: | ---: | ---: |
| Traditional | 146 | 589 | 1,428,095 |
| Earned income | 68 | 291 | 955,082 |
| No levy | 0 | 1,597 | 9,517,333 |
| Total | 214 | 2,477 | 11,900,510 |

[ORC 5748.01(E)](https://codes.ohio.gov/ohio-revised-code/section-5748.01) separates modified AGI less exemptions
from earned compensation included in modified AGI. Compare the Finder CSV with the March state list by ID.
New Miami 0907 is traditional despite Finder's spelling. For the retired joint launch household, $30,000 pension
less two $2,400 exemptions gives $25,200. Arcadia 3201 takes 1% less one $50 senior credit, or $202.
Athens 0502 takes zero on the same return with no earnings. See [Ohio senior worksheet](p870.md).
School 7105 is an estimated zero after its 2004 expiry and absence from the 2026 list.
9999 represents LEA 99997 outside a school district.

## Municipal and workplace checks

Finder's December update includes Germantown, North Hampton, Washington Court House (81718, 1.75%) and
Woodville (86492). RITA supplies Stockport. The Indian Hill January bulletin page 3 supersedes Finder's
0.45% with 0.5% from January 1. For uniform qualifying wages of $73,328, Woodville owes
$73,328 × 1% × 184/365 = $369.65 from July 1. Jersey–New Albany 9158 through 9160 each give
$73,328 × 2% × 245/365 = $984.40 from May 1. These are cents illustrations before return rounding.

ORC 718.01(C)(3) excludes pensions from ordinary municipal pay. Indian Hill uses resident Ohio AGI.
Apply its income cutoff from the regional parameters before the line 4 deductions. Carry forward the
2025 instructions as estimated for 2026. Line 4a removes included benefits from the five listed systems.
Line 4b removes up to $4,000 of other retirement income eligible for Ohio's retirement credit.
Line 4c is military pay, outside the launch profiles. With no adjustments $73,328 × 0.5% = $366.64.

Under [ORC 718.16](https://codes.ohio.gov/ohio-revised-code/section-718.16), charge the workplace tax once.
Credit calculation order depends on the schedule's publisher:

- **RITA schedules** ([Form 37, p. 2](https://www.ritaohio.com/Media/703125/2025%20FORM%2037.pdf#page=2),
  cached in `p420-rita-form-37.txt`): cap before applying the factor. The Credit Rate Worksheet (Column E)
  and Section B Line 5c take `min(workplace tax, wages × cap)`, then Line 6 multiplies by `factor`, capped
  at resident liability: `min(resident tax, factor × min(workplace tax, wages × cap))`.
  Worked example for Cleveland Heights (`16014`, 2.25% rate, 50% factor, 1.00% credit rate) on $73,328
  qualifying wages with a 2.00% workplace tax ($1,466.56; resident tax $1,649.88):
  - Before (factor before cap): `min($1,649.88, $1,466.56 × 50%, $73,328 × 1.00%) = $733.28` credit,
    leaving $916.60 municipal plus $1,466.56 workplace ($2,383.16 total).
  - After (Form 37 cap before factor): `min($1,649.88, 50% × min($1,466.56, $73,328 × 1.00%)) = $366.64`
    credit, leaving $1,283.24 municipal plus $1,466.56 workplace ($2,749.80 total; +$366.64 tax).
  No mapped RITA overlap currently has a partial factor, so mapped overlaps are unaffected; #1050 must apply
  this cap-first order (or normalize RITA caps) before using partial RITA factors.
- **Non-RITA schedules** (e.g., Columbus roster): `cap` is already the post-factor limit, giving
  `min(resident tax, workplace tax × factor, wages × cap)`. In area `oh-173-p62148-s8708-j9054`, Perrysburg
  (Columbus roster) and the workplace each charge 1.5% of $73,328 or $1,099.92. The 50% factor and 0.75%
  cap both give $549.96, leaving $549.96 municipal plus $1,099.92 workplace.

## Evidence limits tracked by [#420](https://github.com/yuorme/tax-visualizer/issues/420)

- Of 924 places, 671 tax and 253 have zero schedules. Seven current places have explicit Finder zeros,
  including College Corner after repeal despite an older Columbus entry. Beavercreek confirms zero separately.
  The other 245 estimates follow individual code and name checks against Finder, RITA, CCA and Columbus.
- RITA and CCA take priority over 192 estimated Columbus carry-forwards. Null credit on a positive schedule
  means unresolved. Fredericksburg and Oakwood (Montgomery County, `57764`) lack clear matches. Oakwood
  (Cuyahoga, `57750`) matches RITA id 580 (100% up to 2.5%, cached in `p420-oakwood-cuyahoga-credit.txt`),
  and Oakwood (Paulding, `57792`) matches CCA (100% up to 1%). Another 30 Columbus entries have conflicting
  zero fields, caps above the tax rate or apparent unit ambiguity (positive factors below 10%). None of the
  32 has a mapped overlap. For example,
  [Granville](https://www.granville.oh.us/income-tax) (`p420-granville-credit.txt`) gives a 0.75% cap where
  the roster shows 50%. Explicit zero factors and limits represent no credit.
- 139 of 153 workplace IDs have boundaries (including 9136, refreshed 2026-12-21 with one unpopulated block;
  resident weights unchanged). Filter on `hasBoundary` for the 14 missing polygons.
  Polygon IDs 9022, 9069 and 9123 have no active rate. Retain membership without assuming a verified zero.
  Resident points proxy work locations. Boundaries and population estimates cannot establish parcel liability.
- Vintage 2025 county-place totals and each county's unincorporated residual are split by 2020 block population.
  Assign floors then distribute leftover residents by descending fractional remainder, breaking ties by area ID.
  Nine populated points (295 residents) use nearest school polygons. The single Trumbull Youngstown resident
  goes to Girard 7807 because all block weights there are zero. Drop the two other empty intersections.
  Join Waverly 81942 to place 81935 and West Carrollton 83111 to 83090 by name.

## Reproduction

The [registry](../../../../data/us/2026/sources/local-oh.yaml) identifies the `p420-*` extracts.
Reused publisher captures and normalization helpers come from [draft #451](https://github.com/yuorme/tax-visualizer/pull/451).
The updated municipal CSV replaces the older snapshot, and the JEDD boundary snapshot (`p420-jedd-boundaries.txt`
and `p420-geography.txt`) was refreshed 2026-12-21 for district 9136 (`normalize-geography.py` now emits
`jeddFeatures`). School, workplace and Indian Hill instruction downloads matched the original hashes. For
spatial reproduction, use the five URLs and hashes in `p420-geography.txt` with `normalize-geography.py`
(Shapely and pyshp). Compare groups and selected population rows.

```sh
fnm exec --using=26 node --import tsx tests/us/p4-oh/collection.test.ts --write
fnm exec --using=26 node --import tsx --test tests/us/p4-oh/collection.test.ts
```
