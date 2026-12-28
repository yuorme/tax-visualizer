# NH DP-8 municipal coverage for 2026

[Issue #732](https://github.com/yuorme/tax-visualizer/issues/732) stays open. These are provisional options.
The [DRA reports
page](https://www.revenue.nh.gov/about-dra/municipal-and-property-division/municipal-and-property-reports/municipal-and-village)
lists [2026 municipal
rates](https://www.revenue.nh.gov/sites/g/files/ehbemt736/files/documents/2026-municipal-tax-rates.pdf).
Direct requests returned HTTP 403 on December 23. Verify the latest report before release.
The latest [equalization
reports](https://www.revenue.nh.gov/about-dra/municipal-and-property-division/property-bureau/equalization/2025-equalization-reports)
I could verify cover 2025. DRA publishes the reports in May following the appeal period.

## Reconciliation and evidence

Both [2024](../sources/p732-nh-table-2024.txt) and [2025](../sources/p732-nh-table-2025.txt)
DP-8 Table 3 extracts have 140 entries on page 5 and 120 on page 6. Match case-insensitively
and map 2024 FRANCETOWN to 2025 FRANCESTOWN. Remove the [25 unincorporated
places](../sources/p732-nh-unincorporated.txt),
including Table 3's Erving's Grant for Erving's Location. This leaves 235 entries for 234 municipalities.
Only Concord is split. Keep both district suffixes. There are no separate village rows.
Withhold 125 municipalities below, leaving **110 choices for 109 municipalities**, including Manchester.
The existing loader sorts labels. New IDs start with `nh-` to distinguish them from legacy unlisted names.
No default, control, formula or Manchester input changed.

Use Table 3 C divided by $220,000 as the provisional ratio for all 109 added entries. Preserve ratios above one.
For line 14 use the following evidence in order of availability.

- [Concord and Penacook](../sources/p732-nh-concord.txt) supply the two state education rates.
  The city’s 2025 rates of 1.58 and 1.61 establish the match to ConcSchDist and MerrVlySchDist.
- For 64 more entries use State school on 2026 rows in the [November 20
republication](../sources/p732-nh-rates-2026.txt)
  of DRA's running table. This secondary copy has 139 certified municipal rows for 2026 and lacks the Concord split.
- Carry Table 3 B for the other 43 pending confirmation. Later certifications may exist.
  Manchester retains its [city rate](../sources/p771-nh-rates.txt) and [post-revaluation
estimate](../sources/p732-nh-revaluation.txt).

## Historical screen

For full ownership, eligible residential use and income factor of 100%, take an assessment above both caps.
Round each year's B × C / 1,000 to cents before taking the absolute difference. For example, Manchester
moves from $229.73 to $214.93, a $14.80 difference. The 235 observations include each district once.

| Absolute difference | Entries |
| --- | ---: |
| Through $5 | 38 |
| Over $5 through $10 | 40 |
| Over $10 through $15 | 32 |
| Over $15 through $25 | 63 |
| Over $25 through $50 | 54 |
| Over $50 | 8 |

Nearest ranks give $0.03 minimum (Dover), $7.69 first quartile, $15.67 median, $25.81 third quartile,
$37.60 p90, $45.09 p95 and $137.34 maximum (Landaff). This measures historical variation at the cap.
It cannot bound errors in 2026 or on parcels below the cap.

### Withheld above $15

Acworth, Alexandria, Alstead, Amherst, Andover, Antrim, Ashland, Atkinson, Auburn, Barnstead, Barrington, Bath,
Bedford, Bethlehem, Boscawen, Bow, Bradford, Canaan, Carroll, Chichester, Claremont, Clarksville, Colebrook, Columbia,
Cornish, Croydon, Dalton, Danbury, Dorchester, Dummer, East Kingston, Easton, Effingham, Ellsworth, Enfield, Epsom,
Errol, Exeter, Farmington, Fitzwilliam, Franconia, Fremont, Gilford, Gilmanton, Goffstown, Gorham, Goshen, Grafton,
Greenfield, Greenland, Groton, Hampstead, Hancock, Harrisville, Hart's Location, Hebron, Henniker, Hinsdale,
Holderness, Kingston, Landaff, Langdon, Lisbon, Litchfield, Littleton, Londonderry, Lyman, Lyme, Lyndeborough,
Madbury, Marlborough, Marlow, Meredith, Milan, Milford, Milton, Monroe, Mont Vernon, Nelson, New Boston, New Durham,
New Hampton, New Ipswich, Newington, Newmarket, Newport, North Hampton, Northfield, Northumberland, Northwood, Pelham,
Pembroke, Peterborough, Piermont, Plaistow, Plymouth, Portsmouth, Richmond, Rochester, Roxbury, Rumney, Salem,
Salisbury, Sandown, Sandwich, Seabrook, South Hampton, Springfield, Stark, Stoddard, Stratford, Sullivan, Sunapee,
Surry, Tamworth, Thornton, Tuftonboro, Unity, Walpole, Warren, Washington, Wentworth, Whitefield, Windham, Woodstock.

### Additional 2026 sensitivity

Holding the 2025 cap fixed and changing only B to the available 2026 rate moves the maximum by more
than $15 in 30 offered entries. This is a different comparison from two actual DP-8 tables.
Revaluation can change both inputs together. For example, Charlestown at the old cap falls from
$216.06 to $121.53. The actual 2026 difference remains unknown. Recheck these entries before release.

Bennington, Campton, Charlestown, Chatham, Concord (ConcSchDist), Concord (MerrVlySchDist), Danville, Dublin, Durham,
Eaton, Francestown, Freedom, Gilsum, Lee, Mason, Merrimack, New Castle, New London, Newbury, Plainfield, Sharon,
Shelburne, Strafford, Swanzey, Tilton, Warner, Weare, Westmoreland, Wilmot, Windsor.

## Independent rebate checks

A single owner at $13,328 income receives 100%. Multiply the lesser of assessment and local cap by
the rate per thousand. The highest and lowest provisional maximums are Sugar Hill and Windsor.

| Entry | Assessment | Local cap | Line 15 calculation | Line 17 |
| --- | ---: | ---: | --- | ---: |
| Sugar Hill | 300,000 | 208,560 | 208.56 × 1.18 | $246.10 |
| Windsor | 300,000 | 125,620 | 125.62 × 0.85 | $106.78 |
| Alton | 100,000 | 125,400 | 100 × 1.86 | $186.00 |
| Orange | 100,000 | 221,100 | 100 × 0.82 | $82.00 |
| Concord (ConcSchDist) | 200,000 | 135,300 | 135.3 × 1.09 | $147.48 |
| Concord (MerrVlySchDist) | 200,000 | 135,300 | 135.3 × 1.03 | $139.36 |
| Charlestown | 300,000 | 122,760 | 122.76 × 0.99 | $121.53 |
| Lempster | 300,000 | 229,680 | 229.68 × 0.97 | $222.79 |

With town and share blank, the existing maximum across choices now uses Alton's $1.86 for small
assessments. At $8,067 it rounds to $15.00 and at $8,068 to $15.01. A blank $15,156 parcel therefore
becomes incomplete. The original $15,156/$15,157 test retains the original Manchester-only list.

The single-file build grew from 7,844,358 to 7,847,086 bytes (+2,728).
