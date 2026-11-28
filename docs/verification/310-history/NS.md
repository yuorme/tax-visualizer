# #310 history research: Nova Scotia property-tax relief, 2019–2024

Research only, checked **2026-11-28**. Role: data-collector; class: Data; dispatched model:
Codex Sol (`gpt-6.1-sol`), effort `xhigh`. No production data, engine, tests or goldens changed.

Both relevant programs existed in every requested year: the provincial **Property Tax Rebate for Seniors**
is a non-repayable cash rebate; Halifax's **partial property-tax exemption** reduces residential tax and is
available to qualifying owners of any age. Halifax's separate deferral/payment plans are repayable and do
not reduce the tax burden. There is no absent-program year to represent by omitting either program.

**Implementation blockers:** 2019–2020 provincial eligibility differs from 2025; every requested Halifax
year is uncapped by assessment, unlike the implemented 2026 handler. The three shipped 2026 gaps—the
$15 minimum, preceding-rebate-year GIS age test and Survivor Allowance route—are tracked separately in
[issue #321](https://github.com/yuorme/tax-visualizer/issues/321); their implementation is outside this research PR.
Do not copy the 2026 entry unchanged or conceal these differences with a very large assessment limit.

## Sources and exact locations

These are official provincial or municipal publications. Existing caches are reused where available.
PDF page numbers below count sheets from the beginning of the file; printed page numbers are identified
separately. Source headers contain retrieval dates, original URLs and SHA-256 hashes.

| Ref | Cached source | Official original | Location used |
| --- | --- | --- | --- |
| A | [Rebate Act](../2019/sources/310-ns-rebate-act.txt) | [Act, S.N.S. 2018 c.27](https://nslegislature.ca/sites/default/files/legc/statutes/senior%20citizens%27%20property%20tax%20rebate.pdf) | ss.5, 9, 12, 16, 18–19; PDF pp.4–7 |
| P | [2019 proclamation](../2019/sources/310-ns-proclamation-2019.txt) | [N.S. Reg.79/2019](https://novascotia.ca/just/regulations/rg2/2019/RG2-2019-06-21.pdf) | PDF p.22, printed p.228; June 4, 2019 replaces February proclamation |
| R19 | [Original regulations](../2019/sources/310-ns-original-regulations.txt) | [N.S. Reg.34/2019](https://novascotia.ca/Just/regulations/rg2/2019/RG2-2019-03-15.pdf) | PDF pp.8–10, printed pp.100–102; ss.2–10 |
| R21 | [2021 amendment](../2021/sources/310-ns-amendment-2021.txt) | [N.S. Reg.98/2021](https://novascotia.ca/just/Regulations/rg2/2021/RG2-2021-07-02.pdf) | PDF pp.12–14, printed pp.250–252; effective June 10, 2021 |
| RC | [Consolidated regulations, existing cache](../22-property-tax-relief/sources/atlantic-ns-rebate-regulations.txt) | [Consolidation/history](https://novascotia.ca/just/regulations/regs/scproptaxrebate.htm) | ss.2–10 and amendments-by-provision table; only 2019/2021 instruments |
| N19 | [2019 program release](../2019/sources/310-ns-program-2019.txt) | [July 4, 2019](https://news.novascotia.ca/en/2019/07/04/property-tax-rebate-benefit-seniors) | Previous-tax-year paragraph, changes list and qualification paragraph |
| N20 | [2020 municipal publication](../2020/sources/310-ns-program-2020.txt) | [December 2020 District 2 newsletter](https://cdn.halifax.ca/sites/default/files/documents/city-hall/districts-councillors/00316_Newsletter%23268_Hendsbee_DEC2020final.pdf) | Single PDF sheet, provincial rebate paragraph: January GIS, half paid tax, $800 |
| N21 | [2021 program release](../2021/sources/310-ns-program-2021.txt) | [June 17, 2021](https://news.novascotia.ca/en/2021/06/17/applications-seniors-property-tax-rebate-open-july-1) | Eligibility bullets, July–December application window, 2020 recipient count |
| N22 | [2022 program release](../2022/sources/310-ns-program-2022.txt) | [June 27, 2022](https://news.novascotia.ca/en/2022/06/27/2022-property-tax-rebate-seniors) | Opening and eligibility bullets: half, $800, 2021 taxes |
| N23 | [2023 program release](../2023/sources/310-ns-program-2023.txt) | [June 30, 2023](https://news.novascotia.ca/en/2023/06/30/applications-2023-property-tax-rebate-seniors-open-july-1) | Opening and eligibility bullets: half, $800, 2022 taxes |
| N24 | [2024 program release](../2024/sources/310-ns-program-2024.txt) | [July 3, 2024](https://news.novascotia.ca/en/2024/07/03/applications-open-2024-property-tax-rebate-seniors) | Opening and eligibility bullets: half, $800, 2023 taxes |
| F26 | [2026 application, existing cache with misleading 2025 filename/title](../22-property-tax-relief/sources/atlantic-ns-rebate-form-2025.txt) | [2026 form at the cached URL](https://beta.novascotia.ca/sites/default/files/documents/2-1781/property-tax-rebate-seniors-application-form-en.pdf) | PDF p.1: GIS/Allowance in 2026, 2025 paid taxes, municipal exemptions; URL is replaceable |
| H18 | [2018/19 Halifax form](../2019/sources/310-ns-halifax-preceding-2018.txt) | [2018 application](https://cdn.halifax.ca/sites/default/files/documents/home-property/property-taxes/TaxExemp_Form_Fillable_2018.pdf) | PDF pp.2–3, Table T on p.3; required for 2019's preceding bill |
| H19 | [2019/20 Halifax guide](../2019/sources/310-ns-halifax-guide-2019.txt) | [2019/20 guide](https://www.halifax.ca/sites/default/files/documents/about-halifax/Affordable%20Access%20Information%20Guide_0.pdf) | PDF p.5 Table T; p.3 household/ownership rules |
| H20 | [2020/21 Halifax guide](../2020/sources/310-ns-halifax-guide-2020.txt) | [2020/21 guide](https://www.halifax.ca/sites/default/files/documents/about-halifax/Affordable%20Access%20Information%20Guide.pdf) | PDF p.5 Table T explicitly dated 2020–2021; p.3 eligibility |
| H21 | [Guide with explicit 2021/22 table](../2023/sources/310-ns-halifax-guide-2023.txt) | [Underscore-2023 guide](https://cdn.halifax.ca/sites/default/files/documents/about-halifax/affordable-access-information-guide_2023.pdf) | PDF p.5 Table T says 2021–2022; NOT evidence for 2023/24 |
| H22 | [2022/23 Halifax guide](../2022/sources/310-ns-halifax-guide-2022.txt) | [May 2022 guide](https://www.halifax.ca/sites/default/files/documents/about-halifax/affordable-access-information-guide-may-2022-final_0.pdf) | PDF p.5 Table T explicitly dated 2022–2023 |
| C22 | [2022 council report/old and new order](../2022/sources/310-ns-halifax-amendment-2022.txt) | [May 3, 2022 report](https://cdn.halifax.ca/sites/default/files/documents/city-hall/regional-council/220503rc1512.pdf) | PDF pp.5–7 discussion/tables; pp.9–14 redline AO10; p.15 amending text |
| H23 | [Revised 2023/24 Halifax guide](../2023/sources/310-ns-halifax-guide-2023-revised.txt) | [Hyphen-2023 guide](https://cdn.halifax.ca/sites/default/files/documents/about-halifax/affordable-access-information-guide-2023.pdf) | PDF p.5 Table T explicitly dated 2023–2024 |
| H24 | [2024/25 guide, existing cache](../22-property-tax-relief/sources/atlantic-ns-halifax-guide-2024.txt) | [2024 guide](https://cdn.halifax.ca/sites/default/files/documents/about-halifax/affordable-access-information-guide2024.pdf) | PDF p.4 Table T; p.2 ownership/income documents |
| H25 | [2025/26 guide, existing cache](../22-property-tax-relief/sources/atlantic-ns-halifax-guide-2025.txt) | [2025 guide](https://cdn.halifax.ca/sites/default/files/documents/about-halifax/information-guide_affordable-access-program_2025.pdf) | PDF p.4 Table T; continuity endpoint |
| AO | [AO10, existing cache](../22-property-tax-relief/sources/atlantic-ns-halifax-ao10.txt) | [Administrative Order 10](https://cdn.halifax.ca/sites/default/files/documents/city-hall/legislation-by-laws/AO-10.pdf) | ss.2(b), 3.2–3.9, 4, 6–8; PDF p.8 amendment history |

## Provincial rebate: existence, parameters and changes

The 2019 Act **replaced** the Senior Citizens' Financial Aid Act; it did not invent a new 2019 benefit.
A s.18 and R19's repeal provision establish the predecessor. N19 confirms the moved-out-owner expansion
operating in 2019. P establishes **June 4, 2019** as the replacement Act's commencement; the original
February proclamation was revoked. This precedes the July 1 application window, so no fractional 2019
award or split annual formula is needed.

Let `T` be eligible residential municipal tax for the preceding calendar year, paid in full and after
municipal exemptions/rebates. The statutory amount in **all six years** is:

```text
max(15, min(800, 0.5 × T))
```

R19 s.7, PDF p.10, printed p.102 states the $15 floor, 50% and $800 cap. RC's history shows no amendment
to s.7. This is a **minimum payment**, not a minimum remaining tax. A zero-tax case must still establish
statutory eligibility and paid status; do not infer from this formula alone that a person with no tax
liability is entitled. For a qualifying positive $20 paid bill, the statutory payment is $15, not $10.

| Parameter read by the 2025/26 implementation | 2019–2020 | 2021–2024 | Effective date and primary location |
| --- | --- | --- | --- |
| `rate` | `0.5` | `0.5` | Replacement rules operative June 4, 2019; R19 s.7(b), PDF p.10; unchanged by R21 |
| `maximum` | `800` | `800` | Same provision; N19/N20/N21/N22/N23/N24 independently confirm annual operation |
| `seniorAge` numeric age | `65` in **rebate year**, applying to every applicant | `65` in **rebate year**, applying to GIS applicants | R19 s.3(a), PDF p.8; R21 s.1(1),(3), PDF p.13; RC s.3(ba) |
| `allowanceAge`/route | No independent 60–64 route under the original age clause | Federal spouse's **or survivor's** Allowance, normally ages 60–64 | Effective June 10, 2021; R21 s.1(1)–(3); F26 p.1 later confirms the administrative 60–64 range |
| Federal benefit timing | Receive **or be eligible in January** of program year | Receive **or be eligible at any point** during program year | R19 s.3(b), PDF pp.8–9; R21 s.1(2)(a), PDF p.13 |
| Own income threshold | None; named federal benefit eligibility | None; named federal benefit eligibility | R19/RC s.3(b); do not invent a provincial gross-income cutoff |
| Paid-tax basis | Program year minus one | Program year minus one | R19/RC ss.2, 3(c)–(d); F26 p.1 later confirms the municipal-exemption instruction |
| Claim frequency | One rebate in relation to a property per program year | Same | R19/RC s.8; no per-spouse multiplication |

The original age clause and Allowance wording are awkward together: R19 expressly names Allowance but
also requires every applicant to have been 65 in the preceding year. **Do not silently disregard the age
clause** to create a 60–64 entitlement in 2019 or 2020. N19's simplified announcement names Allowance
without explaining this conflict. No official contemporaneous exception to the age clause was found.

The June 10, 2021 amendment precedes the July 1 opening and therefore governs the entire 2021 application
round. It removes that general age clause, retains the prior-year age test specifically for GIS, and
expressly names both forms of Allowance. It also introduces a declaration route after two successive
maximum awards (s.4(1A)); that reduces paperwork and does not change the amount or create an election
between award formulas. Direct deposit in 2020 likewise changes payment administration only (N21).

| Program calendar year | Paid bill/rebate year | Applicable rules and annual source |
| --- | --- | --- |
| 2019 | 2018 | R19 original January test and prior-year 65 requirement; N19 |
| 2020 | 2019 | Same R19 rules; N20's January wording; N21 confirms 16,850 rebates paid in 2020 |
| 2021 | 2020 | R21 expanded eligibility, effective June 10; N21 |
| 2022 | 2021 | Same R21 rules; N22 |
| 2023 | 2022 | Same R21 rules; N23 |
| 2024 | 2023 | Same R21 rules; N24 |
| 2025 continuity | 2024 | RC ss.2, 3 and 7; legislative history lists no amendments after R21 (June 10, 2021) |

Ownership/residence is required during **at least part of the rebate year**, not necessarily the program
year (A s.9; R19/RC s.3(c)). Current owner-only input cannot fully describe moved-out applicants, already
eligible in 2019. R19/RC s.5 allows specified estate claims, s.9 permits administrative allocation among
co-owners based on tax paid, and s.10 allows payment after a submitted applicant dies. These are not new
2021 claimant elections and are not represented by the ordinary current-household model.

### Program-id and YAML disposition

Use a new id such as **`ns-senior-property-rebate-january`** for 2019–2020. It needs the January benefit
eligibility and preceding-year age facts; changing `allowanceAge` to 65 or suppressing an allowance amount
does not encode the January restriction. Keep all amounts in data, including `minimum: 15` when supported.
Do not add year checks inside the 2025 handler.

2021–2024 have the **same legal shape as 2025**. Their existing-key blocks are below, ready to reuse for
the parameters the current implementation reads. They are **not complete legal implementations** until
the shared omissions are corrected: `minimum` is not currently read, GIS age is currently tested in the
program year, and Survivor Allowance is not the ordinary federal `allowance` amount. Those are corrections
to the shipped 2026 handler, tracked in #321 and relevant prospectively to 2025; they are not evidence
that 2021–2024 need four new year-specific ids.
The any-point test also includes Allowance eligibility earlier in a year in which the applicant turns 65;
do not reject that route solely because year-end age is 65. Eligibility timing needs benefit-period facts.

```yaml
# 2021: benefit on paid 2020 taxes; same numeric keys as the intended 2025 entry.
- program: ns-senior-property-rebate
  name: Nova Scotia seniors' property tax rebate (2021)
  scope: provincial
  # estimated: current income/levy proxy prior income/paid tax; not an estimate of the four parameters.
  estimated: true
  params: {seniorAge: 65, allowanceAge: 60, rate: 0.5, maximum: 800}

# 2022: benefit on paid 2021 taxes.
- program: ns-senior-property-rebate
  name: Nova Scotia seniors' property tax rebate (2022)
  scope: provincial
  # estimated: same current-income/prior-paid-bill proxy, not the published parameters.
  estimated: true
  params: {seniorAge: 65, allowanceAge: 60, rate: 0.5, maximum: 800}

# 2023: benefit on paid 2022 taxes.
- program: ns-senior-property-rebate
  name: Nova Scotia seniors' property tax rebate (2023)
  scope: provincial
  # estimated: same current-income/prior-paid-bill proxy, not the published parameters.
  estimated: true
  params: {seniorAge: 65, allowanceAge: 60, rate: 0.5, maximum: 800}

# 2024: benefit on paid 2023 taxes.
- program: ns-senior-property-rebate
  name: Nova Scotia seniors' property tax rebate (2024)
  scope: provincial
  # estimated: same current-income/prior-paid-bill proxy, not the published parameters.
  estimated: true
  params: {seniorAge: 65, allowanceAge: 60, rate: 0.5, maximum: 800}
```

The separate #321 implementing correction can retain the existing id for the post-2021 legal rule while adding the
missing minimum and eligibility support across all affected years. If it instead introduces a corrected
rule version, give that version its own semantic id and migrate 2025/26 too; do not call the omissions a
historical rule change. This note does not authorize editing the live handler or its goldens.

## Halifax: annual parameters, uncapped eligibility and timing

H18 establishes the exemption before 2019; C22 describes a combined exemption/deferral program since
2006. AO10 is statutory municipal policy under the HRM Charter, not a provincial senior-only rebate.
Apply only to the default Halifax reference-city bill under #22's scope. A custom province bill does not
establish municipal eligibility. Separate repayable financing stays outside tax relief (AO s.8; C22).

**No assessed-value cap applies to 2019–2024 or 2025/26.** C22's AO10 ss.3.1–3.7 contain none; AO's amendment
history adds ss.3.8–3.10 effective **April 1, 2026**. The 2026 $425,000 cap/GIS exception must not be backdated.
The current schema requires a finite `assessmentLimit`, so `.inf`, zero, an enormous finite sentinel, or
the 2026 cap is not a faithful encoding. Use an uncapped id, for example
**`halifax-low-income-property-exemption-uncapped`**, for the historical rule (also needed by 2025), with
the existing `current`/`preceding` table structure. The provincial ordering lookup must recognize that id.

C22's approved amendment, effective **May 7, 2022** per AO history, expands the indexing references from
single-/three-person LICO to two-/four-person LICO and from one-third to 37.5% of the reference average tax.
For an evaluator consuming **published annual tables**, these are data changes: the income bands, tax
brackets, shares and grant maxima still have exactly the same form. H22 explicitly publishes the new
2022/23 table; do not prorate it by days before/after May 7 or paste the report's unadopted counterfactual
$36,000 table. The report's current-year discussion also corroborates 2021/22's $35,000 ceiling and
$1,050 maximum, independently of the stale-file H21 table.

For fiscal year `Y/Y+1`, `current` is that year's municipal exemption and `preceding` is `(Y−1)/Y`.
Halifax uses previous-calendar-year income (AO/C22 ss.3.4, 4.1–4.2). The NS program in calendar `Y` refunds
the previous bill year and therefore uses **`preceding`**, not the municipal `current` award. Fiscal-year
labelling follows #22's annual entitlement convention; it does not assert all cash arrives in calendar Y.

| Fiscal year / effective annual table | `bands[].through`, in order | `taxBands[].through` (last is `.inf`) | `taxBands[].maximum`, in order | `bands[].tableFloor`, in order | Source and figure location |
| --- | --- | --- | --- | --- | --- |
| 2018/19, preceding-only | 22000, 24750, 27500, 30250, 33000 | 1700, 2700, `.inf` | 800, 900, 1000 | 110, 230, 260, 290, 320 | H18 PDF p.3 Table T, three tax rows and minimum row |
| 2019/20 | 22000, 25000, 28000, 31000, 34000 | 1800, 2800, `.inf` | 800, 900, 1000 | 110, 230, 260, 290, 320 | H19 PDF p.5 Table T |
| 2020/21 | 23000, 26000, 29000, 32000, 35000 | 1900, 2900, `.inf` | 850, 950, 1050 | 120, 250, 280, 310, 340 | H20 PDF p.5 Table T |
| 2021/22 | 23000, 26000, 29000, 32000, 35000 | 1900, 2900, `.inf` | 850, 950, 1050 | 120, 250, 280, 310, 340 | H21 PDF p.5, table explicitly labelled 2021–2022; C22 PDF pp.5–6 corroboration |
| 2022/23, revised May 7 | 29000, 32500, 36000, 39500, 43000 | 1900, 2900, `.inf` | 1000, 1100, 1200 | 150, 310, 340, 380, 410 | H22 PDF p.5; C22 PDF p.6 revised table |
| 2023/24 | 30000, 33750, 37500, 41250, 45000 | 2100, 3100, `.inf` | 1050, 1150, 1250 | 150, 320, 360, 390, 430 | H23 PDF p.5 Table T; reject H21 for this year |
| 2024/25 | 32000, 36000, 40000, 44000, 48000 | 2300, 3300, `.inf` | 1100, 1200, 1300 | 160, 340, 380, 420, 460 | H24 PDF p.4 Table T |
| 2025/26 continuity | 33000, 37000, 41000, 45000, 49000 | 2500, 3500, `.inf` | 1200, 1300, 1400 | 170, 350, 390, 430, 470 | H25 PDF p.4 Table T; 2026 YAML's `preceding` matches |

In **every table**, `bands[].share` is **1, 0.8, 0.6, 0.4, 0.2**. The three maxima above are the first
income column's published amounts; multiply by the column share to obtain the other four columns.
No interpolation or CPI reconstruction is used. Inclusive upper limits follow the table; the next
published whole-dollar band starts at the previous limit plus $1, as in the 2025 implementation.

AO/C22 s.6.1 floors the **remaining tax** at the greater of $100 and 1% of the income-band midpoint,
rounded to $10. The guide's parenthetical says “deducted from rebate”; retain the legal remaining-tax
interpretation already documented for 2025. For band maximum `M`, share `s` and floor `F`, the exemption is
`min(M × s, max(0, bill − F))`, not `M × s − F` on every bill.

**2019/20 floor discrepancy:** H19 repeats 2018's $230/$260/$290/$320 upper-band floors after changing
the income endpoints. Ordinary half-up rounding of the new midpoints gives $240/$270/$300/$330 instead
(first band remains $110). Keep both schedules, as the existing table/order distinction permits.
`orderFloor` values in that 2019/20 table are **estimated: true**, derived from AO10 s.6.1 using the printed
income endpoints and half-up rounding. No official table publishing those four calculated values was
found; treatment of exact rounding ties/administrative awards remains qualified. Other years' midpoint
results agree with their published floors, so those numeric values need no estimate flag.

**2024/25 printing error:** H24 prints the last band's lower endpoint as `$40,001`, overlapping the fourth
band, while its upper endpoint is $48,000. AO10 s.4.2(c) requires equal increments, and the ordered endpoints
32/36/40/44/48 thousand make the last band **above $44,000**. The YAML's `through` values are all directly
published; interpreting the last band's lower bound is a documented inference, not a new estimated upper
threshold. If the implementation stores lower bounds explicitly, mark that corrected lower bound estimated.

### Pasteable annual table fragments

These are the exact `params.current`/`params.preceding`, `bands` and `taxBands` keys used by the 2025/26
design. Insert each fragment into its year's **uncapped** Halifax entry once that id is implemented;
do not insert them into the capped 2026 id unchanged. No legal `assessmentLimit` exists to paste. Set the
entry name to its fiscal year and `scope: municipal`. Mark `estimated: true` only for the stated model
proxies (current household income/bill as historical income/bill), and additionally the derived 2019 floors.

```yaml
# 2019: H19 current, H18 preceding. Derived current orderFloor values require estimated: true.
params:
  current:
    bands:
      - {through: 22000, share: 1, tableFloor: 110, orderFloor: 110}
      - {through: 25000, share: 0.8, tableFloor: 230, orderFloor: 240}
      - {through: 28000, share: 0.6, tableFloor: 260, orderFloor: 270}
      - {through: 31000, share: 0.4, tableFloor: 290, orderFloor: 300}
      - {through: 34000, share: 0.2, tableFloor: 320, orderFloor: 330}
    taxBands:
      - {through: 1800, maximum: 800}
      - {through: 2800, maximum: 900}
      - {through: .inf, maximum: 1000}
  preceding:
    bands:
      - {through: 22000, share: 1, tableFloor: 110, orderFloor: 110}
      - {through: 24750, share: 0.8, tableFloor: 230, orderFloor: 230}
      - {through: 27500, share: 0.6, tableFloor: 260, orderFloor: 260}
      - {through: 30250, share: 0.4, tableFloor: 290, orderFloor: 290}
      - {through: 33000, share: 0.2, tableFloor: 320, orderFloor: 320}
    taxBands:
      - {through: 1700, maximum: 800}
      - {through: 2700, maximum: 900}
      - {through: .inf, maximum: 1000}
```

```yaml
# 2020: H20 current, H19 preceding. Derived preceding orderFloor values require estimated: true.
params:
  current:
    bands:
      - {through: 23000, share: 1, tableFloor: 120, orderFloor: 120}
      - {through: 26000, share: 0.8, tableFloor: 250, orderFloor: 250}
      - {through: 29000, share: 0.6, tableFloor: 280, orderFloor: 280}
      - {through: 32000, share: 0.4, tableFloor: 310, orderFloor: 310}
      - {through: 35000, share: 0.2, tableFloor: 340, orderFloor: 340}
    taxBands:
      - {through: 1900, maximum: 850}
      - {through: 2900, maximum: 950}
      - {through: .inf, maximum: 1050}
  preceding:
    bands:
      - {through: 22000, share: 1, tableFloor: 110, orderFloor: 110}
      - {through: 25000, share: 0.8, tableFloor: 230, orderFloor: 240}
      - {through: 28000, share: 0.6, tableFloor: 260, orderFloor: 270}
      - {through: 31000, share: 0.4, tableFloor: 290, orderFloor: 300}
      - {through: 34000, share: 0.2, tableFloor: 320, orderFloor: 330}
    taxBands:
      - {through: 1800, maximum: 800}
      - {through: 2800, maximum: 900}
      - {through: .inf, maximum: 1000}
```

```yaml
# 2021: H21 current, H20 preceding; their property-tax tables are identical.
params:
  current:
    bands:
      - {through: 23000, share: 1, tableFloor: 120, orderFloor: 120}
      - {through: 26000, share: 0.8, tableFloor: 250, orderFloor: 250}
      - {through: 29000, share: 0.6, tableFloor: 280, orderFloor: 280}
      - {through: 32000, share: 0.4, tableFloor: 310, orderFloor: 310}
      - {through: 35000, share: 0.2, tableFloor: 340, orderFloor: 340}
    taxBands:
      - {through: 1900, maximum: 850}
      - {through: 2900, maximum: 950}
      - {through: .inf, maximum: 1050}
  preceding:
    bands:
      - {through: 23000, share: 1, tableFloor: 120, orderFloor: 120}
      - {through: 26000, share: 0.8, tableFloor: 250, orderFloor: 250}
      - {through: 29000, share: 0.6, tableFloor: 280, orderFloor: 280}
      - {through: 32000, share: 0.4, tableFloor: 310, orderFloor: 310}
      - {through: 35000, share: 0.2, tableFloor: 340, orderFloor: 340}
    taxBands:
      - {through: 1900, maximum: 850}
      - {through: 2900, maximum: 950}
      - {through: .inf, maximum: 1050}
```

```yaml
# 2022: H22 adopted current, H21 preceding.
params:
  current:
    bands:
      - {through: 29000, share: 1, tableFloor: 150, orderFloor: 150}
      - {through: 32500, share: 0.8, tableFloor: 310, orderFloor: 310}
      - {through: 36000, share: 0.6, tableFloor: 340, orderFloor: 340}
      - {through: 39500, share: 0.4, tableFloor: 380, orderFloor: 380}
      - {through: 43000, share: 0.2, tableFloor: 410, orderFloor: 410}
    taxBands:
      - {through: 1900, maximum: 1000}
      - {through: 2900, maximum: 1100}
      - {through: .inf, maximum: 1200}
  preceding:
    bands:
      - {through: 23000, share: 1, tableFloor: 120, orderFloor: 120}
      - {through: 26000, share: 0.8, tableFloor: 250, orderFloor: 250}
      - {through: 29000, share: 0.6, tableFloor: 280, orderFloor: 280}
      - {through: 32000, share: 0.4, tableFloor: 310, orderFloor: 310}
      - {through: 35000, share: 0.2, tableFloor: 340, orderFloor: 340}
    taxBands:
      - {through: 1900, maximum: 850}
      - {through: 2900, maximum: 950}
      - {through: .inf, maximum: 1050}
```

```yaml
# 2023: H23 revised current, H22 preceding.
params:
  current:
    bands:
      - {through: 30000, share: 1, tableFloor: 150, orderFloor: 150}
      - {through: 33750, share: 0.8, tableFloor: 320, orderFloor: 320}
      - {through: 37500, share: 0.6, tableFloor: 360, orderFloor: 360}
      - {through: 41250, share: 0.4, tableFloor: 390, orderFloor: 390}
      - {through: 45000, share: 0.2, tableFloor: 430, orderFloor: 430}
    taxBands:
      - {through: 2100, maximum: 1050}
      - {through: 3100, maximum: 1150}
      - {through: .inf, maximum: 1250}
  preceding:
    bands:
      - {through: 29000, share: 1, tableFloor: 150, orderFloor: 150}
      - {through: 32500, share: 0.8, tableFloor: 310, orderFloor: 310}
      - {through: 36000, share: 0.6, tableFloor: 340, orderFloor: 340}
      - {through: 39500, share: 0.4, tableFloor: 380, orderFloor: 380}
      - {through: 43000, share: 0.2, tableFloor: 410, orderFloor: 410}
    taxBands:
      - {through: 1900, maximum: 1000}
      - {through: 2900, maximum: 1100}
      - {through: .inf, maximum: 1200}
```

```yaml
# 2024: H24 current, H23 revised preceding.
params:
  current:
    bands:
      - {through: 32000, share: 1, tableFloor: 160, orderFloor: 160}
      - {through: 36000, share: 0.8, tableFloor: 340, orderFloor: 340}
      - {through: 40000, share: 0.6, tableFloor: 380, orderFloor: 380}
      - {through: 44000, share: 0.4, tableFloor: 420, orderFloor: 420}
      - {through: 48000, share: 0.2, tableFloor: 460, orderFloor: 460}
    taxBands:
      - {through: 2300, maximum: 1100}
      - {through: 3300, maximum: 1200}
      - {through: .inf, maximum: 1300}
  preceding:
    bands:
      - {through: 30000, share: 1, tableFloor: 150, orderFloor: 150}
      - {through: 33750, share: 0.8, tableFloor: 320, orderFloor: 320}
      - {through: 37500, share: 0.6, tableFloor: 360, orderFloor: 360}
      - {through: 41250, share: 0.4, tableFloor: 390, orderFloor: 390}
      - {through: 45000, share: 0.2, tableFloor: 430, orderFloor: 430}
    taxBands:
      - {through: 2100, maximum: 1050}
      - {through: 3100, maximum: 1150}
      - {through: .inf, maximum: 1250}
```

### Household and non-modelled adjacent pathways

AO/C22 ss.2(b), 3.4 and 4.1 use all principal-resident adults aged 18+, prior-year income, world income
and specified business withdrawals. Income excludes enumerated veterans' amounts, child benefits,
GST/HST and oil rebates. H18 p.2 explicitly names old T1 line 150; H24 p.2 names line 15000. The older
and later guides also exclude qualifying adult students' income with supporting enrolment documents.
Spouses-only federal AFNI is not an exact substitute. The 2025/26 engine's gross-income proxy and absent
student/exclusion facts remain estimates, not new historical thresholds or a reason to estimate sourced rates.

The ordinary exemption requires assessed ownership and principal residence; only the residential
component qualifies in a mixed assessment. Mobile homeowners can receive the exemption/payment plan
without qualifying for the deferral. AO ss.5–5A also contain fire-damage and land-title-clarification relief;
these are separate fact-specific pathways, not senior increments to the low-income Table T. The 2023/24
wildfire amendments do not change Table T's ordinary formula (AO amendment history). Do not infer a
senior benefit or an automatic second credit from those provisions.

## Continuity, independent calculations and remaining questions

2024 to 2025 **provincial** continuity follows from RC ss.2, 3 and 7: the prior-year tax basis, post-2021
eligibility, 50% rate, $800 cap and $15 floor are unchanged. RC's legislative history lists only the 2019
regulations and June 10, 2021 amendment, with no later amendments. Thus the 2025 program concerns paid
2024 taxes and requires GIS applicants to have been 65 during 2024; the survivor route continues too.

F26 is a **2026** application covering **2025** taxes, despite its cached filename/title. Its simplified
age-in-2026 wording differs from RC s.3(ba)'s age-in-2025 test. It supplies no evidence of a 2025 form's
wording. The shipped 2026 implementation gaps are assigned to #321, not this research PR.

2024 to 2025 **Halifax** changes are data only: income endpoints rise from 32/36/40/44/48 thousand to
33/37/41/45/49 thousand; tax cutoffs rise from $2,300/$3,300 to $2,500/$3,500; first-column maxima rise
from $1,100/$1,200/$1,300 to $1,200/$1,300/$1,400; floors rise by $10 each. The five shares stay unchanged.
**2025's preceding table must be 2024/25**, while the existing 2026 YAML's preceding table is 2025/26.
No 2025 NS production `propertyRelief` entry existed in this checkout at research time; the comparison
uses RC/H25 and the documented #232 target, not an invented already-merged 2025 implementation.

Independent worked checks for a qualifying owner, low enough income for the first band and a stated
$1,830 gross bill used for both current/prior proxies (not observed recipient averages):

| Program year | Current Halifax exemption | Preceding Halifax exemption used by NS | Provincial rebate calculation |
| --- | --- | --- | --- |
| 2019 | $900 | $900 (2018/19 middle tax bracket) | `(1830 − 900) × 0.5 = $465` |
| 2020 | $850 | $900 | `(1830 − 900) × 0.5 = $465` |
| 2021 | $850 | $850 | `(1830 − 850) × 0.5 = $490` |
| 2022 | $1,000 | $850 | `(1830 − 850) × 0.5 = $490` |
| 2023 | $1,050 | $1,000 | `(1830 − 1000) × 0.5 = $415` |
| 2024 | $1,100 | $1,050 | `(1830 − 1050) × 0.5 = $390` |
| 2025 continuity | $1,200 | $1,100 | `(1830 − 1100) × 0.5 = $365` |

Additional discriminating cases for the implementing tests: 2019 versus 2021 Allowance-only claimant;
January-ineligible but July-eligible GIS recipient in 2020 versus 2021; GIS applicant turning 65 in the
program year rather than the preceding year; $20/$30/$1,600 eligible paid bills; a high-assessment,
low-income non-GIS Halifax owner in 2024; and 2019 income $24,000 with a $300 bill (guide award $70 versus
derived AO award $60). Do not propagate the 2019 floor uncertainty into a supposedly exact 2020 provincial
rebate: its preceding municipal amount is also qualified whenever the competing awards differ.

All annual rates, caps and published table entries were sourced officially. The only additional numeric
estimates proposed here are the four **2019/20 derived order floors**, also used as 2020's preceding table.
The broad current-input/prior-input model proxies remain explicitly estimated as in #22. No missing
annual amount was filled by interpolation, and no secondary source was needed.

Remaining questions are administrative resolution of the original Allowance/age contradiction, the
GIS age discrepancy between the 2026 form and law, and the 2019/20 floor discrepancy/tie
rounding. Survivor Allowance, moved-out owners, estates, co-owner allocations, student income exclusions
and paid-bill facts require inputs or explicit limitations; none can be recovered just by changing rates.

Retrieval limitations: the historical 2020 provincial application was not found at the tried
`novascotia.ca/sns/pdf/consumer-rebate-seniors-application-2020.pdf` URL (404); the original regulations,
official 2020 municipal newsletter and 2021 provincial recipient count establish its operation instead.
A guessed Halifax `Affordable Access Information Guide 2021.pdf` URL also returned 404; H21 explicitly
labels the table 2021/22 and C22 independently confirms the headline limits. PDF metadata/filenames are
not treated as benefit-year proof. Browser-reader failures for some Halifax PDFs were bypassed by the
repository's successful direct-download extractor, not by substituting secondary figures.

## Validation

Initial research validation: integrated `origin/main` (then current), then reran `npm ci` under Node 26.
`node scripts/check-docs.mjs`
passes with 149 tracked Markdown files; `npm run format` made no fixes. The full `npm run check` passed:
lint, typecheck, **5,315 tests**, build, and browser smoke checks covering **62 pages, 391 states and
60 contrast scans** at desktop/430/375 in light/dark. The first sandboxed check passed tests/build but
Chromium could not launch; the full elevated rerun passed, including the browser suite.

Separately audited all local citations, seven YAML blocks, six adjacent current/preceding table pairs,
and all 17 new cache/index hashes. Visually inspected H19, H23 and H24's table images; the downloaded
H23/H24 originals match their cache hashes. The final staged diff passes whitespace and ownership checks:
one research note, 17 new extracts and six source-index files with all pre-existing rows preserved.
`check-scope.mjs origin/main HEAD` reports `docs_only=false` because extracts are `.txt`, hence full checks.
No year-diff or golden capture applies to this research-only change.

Review revision: relabelled the cached form as F26, based 2025 continuity on the unchanged regulations,
corrected C22's amending-text locator to PDF p.15, and linked the separate implementation work in #321.
Merged the updated `origin/main` without conflicts or source-index changes; reran the Markdown and
whitespace checks for this documentation correction.
