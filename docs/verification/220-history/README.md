# Provincial seniors' supplements, 2019–2024 (#220)

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`; Normal class. Checked 2026-11-28.
Stacked on #337, `feat/203-gis-history`, starting at `70d04f2`.

The six years now use the reviewed [#196 provincial research](../196-history/README.md), under #220's
option (c). Continuing independent-living recipients and current income as a proxy for the historical
assessment years retain the existing supplement contract. Amounts and dates come from the publications
linked in each provincial note and in each implementing YAML's `sources`.

## Coverage and decisions

**December 27, 2026 update.** The [Nunavut ruling](../1063-nu-rate.md) supersedes the original
rate and 2021 omission below. The [Manitoba ruling](../1062-mb-junior.md) supersedes the junior
terminal-band choice. The counts below describe the original delivery.

BC, AB, SK, MB, ON, QC, NB, NS, NL and NT cover 2019–2024. NU covers 2019–2020 and 2022–2024.
There is no NU 2021 YAML: the first $300 payment month remains unknown. The published $200 in March
2020 is continued for that calendar year as an explicit estimate, rather than claiming verified timing.
The later administrative $300 rate is published; its authorizing instrument remains unresolved.

YT remains unsupported in every year, including 2023–2024: incomplete earlier indexed schedules and
unresolved category/commencement interpretations prevent a verified implementation. PE's assessed service
program is outside scope. Missing schedules show the existing `not modelled` comparison state, with a
visible selected-year and History coverage notice. They are not represented by zero-value programs.

Provincial emergency, recovery, affordability and other additional one-time or temporary payments are
excluded under option (c). In particular, NB stays at the regular $400 in 2024; neither $200 affordability
payment is folded into LISB. BC's $300/$150 additions, AB/MB affordability payments and YT/NU extras are
also excluded. Existing 2020–2023 notices remain; the 2024 supplement notice explicitly names omitted
provincial top-ups. The enacted dated GAINS payment schedules, including doubling the whole payment,
are implemented as requested by the brief; they are distinct from adding another payment program.

Published rates are not labelled estimates. The entry flags retain the researched qualifications:
BC's mixed-couple protection, older reporting exception, minimum carry-back and first-GIS-month proxy;
AB's rounding, recipient minimum and earlier loss floors; SK's basic-only federal reduction interpretation;
MB's terminal bands, timing, negative-offset floor and reporting classification; NB's prior-age/current-rate
eligibility proxy; NL's instalment rounding; ON 2019's reconstruction; and NU 2020's continuity assumption.
The BC proxy does not reproduce the historical notification wait or arrears. Full residence, application,
co-residence and ordinary independent living remain assumed. Property-relief data matches merged #339.

## Dated formulas

| New program | Applied data | Rule and material boundaries |
|---|---|---|
| `bc-senior-supplement-periods` | 2021 | January–March old maxima, April–December new maxima; reduction and positive minimum apply monthly |
| `sk-seniors-income-plan-periods` | 2021–2023 | July maxima/multipliers and 2021's $10-to-$15 minimum; round Allowance loss up per $3 before multiplying |
| `on-gains-quarterly-reduction` | 2020, 2024 | 2020 maxima 83/166/166/83 and reductions 1/2/2/1; 2024 maxima 83/83/87/87 and reductions 1/1/.5/.5 |
| `nl-seniors-benefit-calendar` | 2022–2023 | Calculate combined ordinary/senior calendar instalments, then subtract the legacy whole-year July-rate ordinary credit |

All other years retain existing program IDs. No engine formula branches on a tax year. New monthly
periods must cover January and have strictly increasing unique months. Ontario's additional program also
registers its offset bands in the pension search. The existing cache serializes the complete federal and
provincial rules, including every new parameter, and `household-tax-terms.ts` already registers provincial
cash and senior refundable credits in both household totals and Quebec election bounds.

The NL calendar adjustment applies only when the household has a senior eligible in at least the second
half. This is the joint ordinary/senior option in the research note. Non-senior households retain the
legacy ordinary benefit-year approximation; this PR does not change its standalone credit or YAML.
The adjustment can be negative near the senior cutoff: it reconciles a pre-existing ordinary credit,
so clamping it to zero would overstate cash. The combined small-payment test precedes calendar weighting.

### Narrowed Ontario 2019 estimate

The official Ministry summary tables hosted by DNSSAB establish **$83 single / $166 couple**, page 1:
[January–March](../2019/sources/220-on-gains-q1-maximum.txt) and
[July–September](../2019/sources/220-on-gains-q3-maximum.txt). They were fetched with `fetch-source --pages 1`;
extract headers record original URLs and SHA-256 hashes. Together with the already cached October table,
only Q2's maximum needs continuity, rather than Q1–Q3. Mixed-family origins remain estimated from
`48 × ceil(12 × OAS / 48)`: 7,248 / 7,248 / 7,296 / 7,392. No detailed 2019 mixed-family table was found.
This narrows the older [ON research note](../196-history/ON.md)'s gap without changing the dollar proposal.

## Independent calculations and golden policy

[calculate.mjs](calculate.mjs) imports neither engine code nor application YAML. It reads the reviewed
research blocks and #203's published federal-rate ledger, then independently applies cash and credit
arithmetic. Its immutable additive fixtures are under `tests/golden/features/senior-supplements-history/`.
Monthly tuples record independent federal receipt inputs as well as expected provincial payments.

| Year | Monthly boundary cases | Annual cases | Refundable-credit cases |
|---|---:|---:|---:|
| 2019 | 4,176 | 187 | 228 |
| 2020 | 4,176 | 187 | 228 |
| 2021 | 3,984 | 171 | 228 |
| 2022 | 4,164 | 187 | 264 |
| 2023 | 4,176 | 187 | 264 |
| 2024 | 4,176 | 187 | 228 |

Rule-to-golden mapping: each year/province/month/category tuple tests BC/SK/ON dated maxima, tapers,
positive floors and first zero; MB tuples test every senior table row and the quarter-specific neither-spouse
offset. Ontario additionally tests age 75 before/after the birthday month. Annual cases test single,
both-pensioner, neither-spouse and Allowance households for all cash jurisdictions, birthdays around dated
changes, AB's single/couple period cutoffs and MB junior age/income boundaries. Credit cases test QC's
one/two eligible seniors and family thresholds, MB senior addition, NS's zero/$50/$10,000 boundaries and
NL's ages 64/65/66, income zeros, July transitions and combined $10 instalment boundary. Tests also verify
reportable income, recipient cash, unchanged GIS, non-duplication in household benefits and cache invalidation.

### PR #338 review corrections (2026-11-29)

PEI now appears in the selected-year and History coverage notice for 2019–2024. The notice names its
assessed Seniors Independence Initiative as outside scope; no automatic cash program or zero entitlement
is inferred. A persistent browser regression checks the visible status notice in nominal and real History
at 375, 430 and desktop widths in light and dark, including horizontal overflow and contrast checks.

[nl-children.py](nl-children.py) independently transcribes the ordinary child/spouse amounts, senior rates
and July commencement dates from [NLR 32/16](../2019/sources/196-nl-supplement-original.txt),
[NLR 26/22](../2022/sources/rule-nl-supplement-2022.txt) and
[NLR 34/23](../2022/sources/rule-nl-supplement-2023.txt), with small-payment timing from
[Act s.34(10)–(12)](../2019/sources/196-nl-supplement-act-2016.txt). It uses Python Decimal arithmetic,
without reading application YAML or engine output. Its separate additive `nl-children.json` fixture has
**70 cases and 210 expected numeric cells per year**, 140 cases total. Existing fixtures remain unchanged;
the additive supplement matrix at that review correction contained **27,538 cases**.

The new cases cover one/two children, single/couple households, one/two eligible seniors and ages 65/66.
Each layout tests $35,000 and adjacent cents around each half's combined quarterly $10 boundary. For
non-cent cutoffs, the last cent below and first above are included; exact cent boundaries also test equality.
Each case asserts the ordinary credit, calendar correction and their sum, through both the credit helper
and the complete household path. The legacy ordinary credit retains its unrounded precision; the calendar
correction rounds once to cents. Thus some boundary totals retain fractions of a cent, as before.

For age 66, one child and $35,000:

- 2022 ordinary calendar cash is `(650 + 715) / 2 = 682.50`, senior cash is `725.7732`, and the total is
  **$1,408.27** after cent rounding. The legacy ordinary entry is $715 and its calendar correction is $693.27.
- 2023 ordinary calendar cash is `(715 + 751) / 2 = 733`, senior cash is `827.2732`, and the total is
  **$1,560.27**. The legacy ordinary entry is $751 and its calendar correction is $809.27.
- At $47,500 in 2022, the July annual combined award is exactly $40: its two calendar instalments total
  $20. At $47,500.01 the $39.9991 annual award is paid entirely in July. The analogous 2023 boundary is
  $47,900. January/April boundaries are tested separately, including awards paid in the preceding July.

`fnm exec --using=26 node docs/verification/220-history/mutate-nl-children.mjs` first verifies the new
household test passes, then removes only the calendar program's child component and requires an assertion
failure. It now reports **1/1 killed**, specifically `$1,418.27 != $1,408.27`, and restores the source in
`finally`. This reproduces and kills the reviewer's reachable surviving mutation. The independent fixture
can be rechecked with `python3 docs/verification/220-history/nl-children.py`.

### Integration with property relief (#339)

Merged `origin/main` at `bd15753` into this branch in `d86176f`, without conflicts. A structural audit of
all 78 historical provincial files confirms that every property-relief block and unrelated field matches
`origin/main`, every supplement block matches the pre-merge `2ae7966`, and both parents' sources survive.
The eight year-wide goldens, six property-history fixtures and shared `history2021.json` match #339 byte
for byte. The six GIS, six OAS, six supplement fixtures, NL child fixture and GIS/pension fixture retain
the supplement branch's expectations. **No pre-existing combined case or expectation needed correction.**

[calculate-combined.mjs](calculate-combined.mjs) generates 47 separate combined cases with 282 expected
numeric cells, using the existing independent supplement oracle and reviewed #310 formulas. It reads
neither engine code nor application YAML. The new fixture is `combined-property.json`; it adds 7/6/8/7/7/12
cases in 2019/2020/2021/2022/2023/2024 respectively. By jurisdiction: BC 2, MB 2, NS 37, NL 2 and NT 4.
The complete additive supplement matrix now contains **27,585 cases**. NS ordinary tax uses its published
[NS428](../2024/sources/rule-ns428-2024.txt) 8.79% first rate and $300-per-adult family reduction, tapered
at 5% above $15,000; personal credits are disabled in these integration cases to expose the GIS refund.
Federal OAS/GIS receipts come from [#203's quarterly published ledger](../203-history/FED.md).

The complete household path checks component amounts, reported income, actual GIS receipt, one credit
entry per property line and the registered tax total. Removing property relief leaves GIS and family net
income unchanged. Turning refundable credits off preserves GIS and provincial cash. Single/couple paths
and explicit GIS opt-outs/zero entitlement distinguish the federal receipt from the opt-in flag. NS's
2019–2020 January attestation is separate: confirmed January eligibility can still yield $800 even when
the annual GIS opt-in is off. Explicit January ineligibility yields zero; missing confirmation remains
Incomplete. Later years use calculated annual receipt. This preserves [#310's timing decision](../310-history/NS.md).

Independent combined calculations:

- 2021 BC couple: each receives `3 × 60.25 + 9 × 110.25 = 1,173`; combined cash is $2,346. The
  [standard senior property grant](../310-history/BC.md) is one $845 household award, giving $3,191.
- 2024 NT couple: `2 × 12 × 196 = 4,704` cash, plus one
  [Yellowknife exemption and match](../310-history/NT.md), `2 × min(.5 × levy, 1000) = 2,000`.
  Combined assistance is $6,704. Removing GIS removes the cash, while age-based property relief remains.
- For a zero-private-income 2022 NL senior, OAS $7,929.75 plus GIS $11,843.97 gives AFNI $19,773.72.
  The ordinary halves are `220 + .046 × 4773.72 = 439.59112` and
  `242 + .0506 × 4773.72 = 483.550232`. Their average plus senior $1,378.50, less the existing
  $483.550232 ordinary entry, gives the $1,356.52 calendar correction. Separately, the
  [St. John's discount](../310-history/NL.md) is `300000 × .0083 × .25 = 622.50`; their subtotal is
  $1,979.02. In 2023 the ordinary correction is −$12.50, so senior $1,480 gives $1,467.50 plus $622.50.
- 2024 MB single: OAS $8,618.04 + GIS $12,872.25 + 55 PLUS `4 × 161.80 = 647.20` gives AFNI
  $22,137.49. The senior personal credit is `195 + 113 − .01 × 22137.49 = 86.6251`, paid $86.63.
  Under [#310's statutory formulas](../310-history/MB.md), a $4,000 gross bill/$2,000 school tax gives
  EPTC `550 − .005 × 22137.49 = 439.31255`, percentage rebate $1,000, senior rebate $235 and
  assistance `.5 × (175 − .02 × (22137.49 − 15000)) = 16.1251`: paid property relief $1,690.44.
  Without supplements, AFNI is $21,490.29 and property relief is $1,700.15. Thus the net gain is
  `647.20 + 86.63 − 9.71 = 724.12`; the remaining credits and tax are unchanged at these incomes.
  A net bill $2,650/school $650 with $350 EPTC and $1,000 rebate already applied leaves $340.44 relief.
  Its full household burden equals the gross-bill case, proving neither advance is restored twice.

History previously disclosed Nunavut's property exclusion only in Home. It now places unresolved property
coverage beside the supplement notice for the displayed years when an owner's refundable credits are on.
The joint browser case checks both nominal and real modes, independent credit switching, clearing the
property notice for NL, and restoring it for NU at 375/430/desktop in light/dark. No property formula changed.

Relative to merged #339, the **six existing `tests/golden/2019.json`–`2024.json` remain byte-identical**.
No fixture inputs,
assertion tolerances or cases are removed. Required changes affect only the historical GIS/OAS integration
feature goldens. [reconcile.mjs](reconcile.mjs) starts from immutable `70d04f2` fixtures and independently
adds the sourced provincial amounts. It changes only numeric assertions and preserves all unrelated text.

The following table gives **changed cases / numeric cells** by year and province across those fixtures.
QC, NS, PE, NL and YT have zero changed existing cases/cells; their new coverage is additive.

| Year | BC | AB | SK | MB | ON | NB | NT | NU |
|---|---|---|---|---|---|---|---|---|
| 2019 | 4/4 | 10/14 | 4/4 | 4/4 | 165/168 | 8/8 | 8/8 | 8/8 |
| 2020 | 4/4 | 10/14 | 4/4 | 4/4 | 175/178 | 8/8 | 8/8 | 8/8 |
| 2021 | 4/4 | 10/14 | 4/4 | 4/4 | 164/167 | 8/8 | 8/8 | 0/0 |
| 2022 | 4/4 | 10/14 | 4/4 | 4/4 | 175/178 | 8/8 | 8/8 | 8/8 |
| 2023 | 4/4 | 10/14 | 4/4 | 4/4 | 175/177 | 8/8 | 8/8 | 8/8 |
| 2024 | 4/4 | 10/14 | 4/4 | 4/4 | 223/225 | 8/8 | 8/8 | 8/8 |

Examples and independent arithmetic:

- 2019 BC single at zero private income: existing benefits $10,860.96 become $11,452.56 by adding
  `12 × 49.30 = 591.60`. No federal receipt or income-test parameter changes.
- 2021 BC single maximum is `3 × 49.30 + 9 × 99.30 = 1,041.60`; a June 65th birthday gets only
  July–December, `6 × 99.30 = 595.80`, so an annual averaged maximum would fail.
- 2021 SK single maximum is `6 × 270 + 6 × 300 = 3,420`; two pensioners get
  `2 × (6 × 235 + 6 × 265) = 6,000`. Coefficients and floors apply before summing.
- 2020 ON single zero-income cash is `3 × 83 + 6 × 166 + 3 × 83 = 1,494`. At private income
  $1,992 it is zero in every quarter: doubling the maximum alone incorrectly extends eligibility.
- 2024 ON single maximum is `6 × 83 + 6 × 87 = 1,020`; second-half zero moves from $1,992 to
  $4,176 because the reduction changes as well as the maximum.
- 2019 AB older OAS-only recovery income rises from $7,271.67 to $10,702.71, adding $3,431.04 of
  rounded monthly assistance. It enters net income and is deducted from taxable income, while cash is
  counted once under benefits. AB's two OAS cases per year change those income and benefit assertions.
- At AFNI $35,000, 2022 NL pays ordinary `(450 + 495) / 2 = 472.50` plus senior
  `(1313 + 1444) / 2 − .1166 × 5598 = 725.7732`, yielding $1,198.27. In 2023 the analogous
  total is `(495 + 520) / 2 + 1480 − .1166 × 5598 = 1,334.7732`, rounded to $1,334.77.
  These new combined-credit cells contain both the ordinary calendar correction and senior addition;
  each component was substituted independently from the enacted schedules.

The historical Ontario GIS/splitting benefit cells combine federal receipts, the 2020 income-rule switch
where applicable, and the dated GAINS maxima/reductions. The reconciliation separately sums GAINS for
each proxy income profile and adds it to the independently verified federal subtotal. Optimal and baseline
objectives subtract their respective additional GAINS; the saving adds their difference. The original
200,001-election optimum constraints and first optimal election assertions remain active and pass.

## Validation

`npm ci`, formatting, typecheck, source-oracle verification and the targeted historical suites pass.
Full `npm run check`, comparison against `origin/feat/203-gis-history`, and `year-diff` for each of
2019–2024 are the required finishing checks. The year-diff reports contain expected permanent nominal
amounts (MB schedules, NS refund bounds, territorial flat rates) that are unchanged because their cited
rules were unchanged, rather than accidental carry-backs. Final execution results are recorded in the PR.
