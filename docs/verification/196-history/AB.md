# Alberta senior credits and supplements, 2019–2024

Research for **#196** (age and pension credits) and **#220** (provincial supplements), checked 2026-11-28.
Role: data-collector; class: Data; model: Codex Sol (`gpt-6.1-sol`); effort: `xhigh`.
This pass changes research and source caches only. It does not activate historical engine coverage.

The ordinary household paths use the same program ids as 2025 in all six years. The important exceptions are
the 2019 Schedule 2 tuition pool, the 2021 CERB income-estimate concession, and the income exclusions effective
July 1, 2022. The latter two cannot be added merely by changing the existing supplement's rate periods.
Historical payment precision and some administrative details remain assumptions, identified below.

## #196: provincial age and pension credits

### Evidence and parameter locations

All amounts are CAD **credit bases**, before multiplication by the provincial credit rate and tax-capacity limits.
Each row applies to the entire tax year, January 1–December 31; there is no half-year credit-rate change.
The age test is age on December 31, including the full year in which the claimant turns 65.

| Tax year | Minimum age / birth-year limit | Age maximum | Own net-income threshold | Reduction rate | Pension maximum | Credit rate |
|---|---|---:|---:|---:|---:|---:|
| 2019 | 65 / 1954 | 5,397 | 40,179 | 15% | 1,491 | 10% |
| 2020 | 65 / 1955 | 5,397 | 40,179 | 15% | 1,491 | 10% |
| 2021 | 65 / 1956 | 5,397 | 40,179 | 15% | 1,491 | 10% |
| 2022 | 65 / 1957 | 5,521 | 41,104 | 15% | 1,526 | 10% |
| 2023 | 65 / 1958 | 5,853 | 43,570 | 15% | 1,617 | 10% |
| 2024 | 65 / 1959 | 6,099 | 45,400 | 15% | 1,685 | 10% |

Source map (each cached file's header and its year's `INDEX.md` give the original official URL and file hash):

| Year | Age maximum, threshold, age test and 15%: worksheet PDF p. 1, line 58080, calculation lines 1–7 | Pension cap and credit rate: AB428 | Provincial guide, section line 58360 | Transfer: AB(S2), PDF p. 1 |
|---|---|---|---|---|
| 2019 | [worksheet](../2019/sources/provincial-5009-d.txt) | [AB428](../2019/sources/provincial-5009-c.txt), p. 1 line 16; p. 2 line 32 | [guide](../2019/sources/196-ab-guide.txt) | [S2](../2019/sources/196-ab-s2.txt), lines 1–9 |
| 2020 | [worksheet](../2020/sources/provincial-5009-d.txt) | [AB428](../2020/sources/provincial-5009-c.txt), p. 2 lines 27, 43 | [guide](../2020/sources/196-ab-guide.txt) | [S2](../2020/sources/196-ab-s2.txt), lines 1–11 |
| 2021 | [worksheet](../2021/sources/provincial-5009-d.txt) | [AB428](../2021/sources/provincial-5009-c.txt), p. 2 lines 27, 46 | [guide](../2021/sources/196-ab-guide.txt) | [S2](../2021/sources/196-ab-s2.txt), lines 1–11 |
| 2022 | [worksheet](../2022/sources/provincial-5009-d.txt) | [AB428](../2022/sources/provincial-5009-c.txt), p. 2 lines 27, 46 | [guide](../2022/sources/196-ab-guide.txt) | [S2](../2022/sources/196-ab-s2.txt), lines 1–11 |
| 2023 | [worksheet](../2023/sources/provincial-5009-d.txt) | [AB428](../2023/sources/provincial-5009-c.txt), p. 2 lines 27, 46 | [guide](../2023/sources/196-ab-guide.txt) | [S2](../2023/sources/196-ab-s2.txt), lines 1–11 |
| 2024 | [worksheet](../2024/sources/provincial-5009-worksheet.txt) | [AB428](../2024/sources/provincial-5009-c.txt), p. 2 lines 27, 46 | [guide](../2024/sources/196-ab-guide.txt) | [S2](../2024/sources/196-ab-s2.txt), lines 1–11 |

For example, the 2024 worksheet states: "$45,400 or less, enter $6,099"; the same page prints 15% on
calculation line 5. The guide's pension section directs the filer to take the lesser of federal line 31400
and the provincial cap. Thus `federal-pension-capped` retains federal eligible-pension classification;
OAS and CPP/QPP do not become eligible provincial pension income. Federal classification and splitting
are covered by the separate federal research; this note supplies Alberta's cap and transfer rules.

For all years, use **individual federal net income, line 23600**, in `age-net-income`:

```text
ageBase = age >= 65 ? max(0, maximum - .15 * max(0, netIncome - threshold)) : 0
pensionBase = min(provincialMaximum, eligibleFederalPensionIncome)
```

Do not replace 15% with a slope inferred from rounded zero-income cutoffs. In 2022 the worksheet prints a
zero cutoff of $77,911; the continuous formula reaches zero at `41104 + 5521 / .15 = 77910.666…`.
This is arithmetic from published parameters, not an estimated data value. The other printed zero cutoffs
are $76,159 (2019–2021), $82,590 (2023), and $86,060 (2024).

### Transfers and differences from 2025

The annual S2s allow transfer of unused age and pension bases to an eligible spouse/common-law partner.
The schedule header ties eligibility to federal Schedule 2 and flags cross-province spouses for special rules.
There is no new provincial election, minimum recipient age, or claimant restriction for the supported
same-province couple. Provincial transfer capacity is separate from federal transfer capacity.

| Year | S2 taxable-income comparison | Above it | Prior bases deducted before calculating unused senior bases |
|---|---:|---|---|
| 2019 | 131,220 | AB428 line 46 tax / 10% | BPA and lines 58240, 58280, 58300, 58305, 58330, plus AB(S11) line 13 |
| 2020 | 131,220 | AB428 line 8 tax / 10% | BPA + AB428 line 24 + unused tuition/education amount used at line 58560 |
| 2021 | 131,220 | AB428 line 8 tax / 10% | Same bases as 2020 |
| 2022 | 134,238 | AB428 line 8 tax / 10% | Same bases as 2020 |
| 2023 | 142,292 | AB428 line 8 tax / 10% | Same bases as 2020 |
| 2024 | 148,269 | AB428 line 8 tax / 10% | Same bases as 2020 |

These thresholds and rates come from S2 line 6 in 2019 and line 5 thereafter. They are the year's existing
first bracket and credit rate, not new `seniorCredits` keys. Changes in form line numbers do not change the
supported senior formula. Existing inputs do not model adoption, disability or tuition claims; do not claim
these blocks add those paths. The 2019 S2 additionally includes a **designated current-year tuition transfer**
on line 4 in the transferable pool; S2 drops that entry in 2020 after Alberta's tuition-credit abolition.
That difference does not affect senior-only cases. Supporting it would require additional claim data and
a distinct transfer rule/program rather than pretending the current senior-only pool models tuition.

The 2025 S2 uses the new $60,000 first bracket and 8% rate, with revised prior-subtotal line numbers.
The existing `schedule2-unused-base` formula reads each year's bracket/rate, so the historical difference
is expressed by existing provincial data; no new senior program id is needed. The 2025 supplemental
tax credit (worksheet line 61545) is absent from the historical AB428s and must not be carried backward.

### Ready-to-paste credit YAML

These blocks use the **exact 2025 key structure** and final annual filing rules. No credit parameter is estimated.
The 10% historical credit rate belongs to the existing provincial bracket/tax data, outside these blocks.

2019:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5397, threshold: 40179, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1491}}
  transfer: schedule2-unused-base
```

2020:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5397, threshold: 40179, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1491}}
  transfer: schedule2-unused-base
```

2021:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5397, threshold: 40179, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1491}}
  transfer: schedule2-unused-base
```

2022:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5521, threshold: 41104, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1526}}
  transfer: schedule2-unused-base
```

2023:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5853, threshold: 43570, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1617}}
  transfer: schedule2-unused-base
```

2024:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 6099, threshold: 45400, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1685}}
  transfer: schedule2-unused-base
```

## #220: Alberta Seniors Benefit

### Scope, eligibility and income

Alberta Seniors Benefit (ASB) existed in **every year 2019–2024**. No year omits the program for non-existence.
The blocks below cover the same homeowner/renter/lodge household assumed by the 2025 implementation.
They do not add the separate accommodation, special-needs, dental/optical or loan programs.

The official booklets establish age 65, three months' Alberta residence, citizenship/permanent residence,
OAS eligibility/receipt and the OAS-deferral disqualification. Benefits can begin in the birthday month,
unlike a credit tested on December 31. A spouse's income counts regardless of their age. GIS receipt is
not an independent ASB condition. The booklets describe July–June benefit years using the previous
calendar year's income. For cash paid in calendar year Y, **January–June normally uses Y−2 income and
July–December uses Y−1 income**. The existing engine instead uses current scenario income as the
historical-income proxy; these blocks inherit that approximation, not an official change to the income year.

| Source edition | Eligibility and benefit year | ASB residence/marital categories and maximum | Start/stop and application timing |
|---|---|---|---|
| [July 2018–June 2019](../2019/sources/196-ab-booklet-july-2018.txt) | PDF p. 3, printed p. 1 | PDF p. 4, printed p. 2; superseded by January 2019 rate sheet for maxima | PDF p. 5, printed p. 3 |
| [July 2019](../2019/sources/196-ab-booklet-july.txt), [November 2019](../2019/sources/196-ab-booklet-november.txt) | PDF p. 3 | PDF p. 4 | PDF p. 5 |
| [July 2020](../2020/sources/196-ab-booklet-july.txt) | PDF p. 3 | PDF p. 4 | PDF p. 5 |
| [July 2021](../2021/sources/196-ab-booklet-july.txt) | PDF p. 3 | PDF p. 4 | PDF p. 5 |
| [July 2022](../2022/sources/196-ab-booklet-july.txt) | PDF p. 3, also individual negative-income floor | PDF p. 4 | PDF p. 5 |
| [January 2023](../2023/sources/196-ab-booklet-january.txt), [July 2023](../2023/sources/196-ab-booklet-july.txt) | PDF p. 3, including individual floor | PDF p. 4 | PDF p. 5 |
| [January 2024](../2024/sources/196-ab-booklet-january.txt), [July 2024](../2024/sources/196-ab-booklet-july.txt) | PDF p. 3, including individual floor | PDF p. 4 | PDF p. 5 |

The July 2024 PDF's principal text is not extractable by the cache tool. Its original PDF p. 3 was checked
visually for eligibility, benefit year and the individual zero floor. Use January's readable extract and
the July rate sheet to review the values; do not infer missing text from the July extract's sparse output.

The [enacted 2019 income definition](../2019/sources/196-ab-income-definition-2019.txt), AR 224/2018,
section 2 replacing regulation 1(2)(c), (e), (f), (i) and (3), is effective **January 1, 2019** by section 11.
Locations: Gazette printed pp. 979–980, PDF pp. 20–21; commencement printed p. 982, PDF p. 23.
It expressly gives the employment deduction as the greater of employment income up to $3,600 and allowable
employment expenses. It starts from tax total income, subtracts RDSP income, and deducts OAS, CPP death
benefits, social assistance, GIS/Allowance, RRSP/RPP contributions and specified reverse-mortgage expenses.
Tax line numbers 150/125/210/116 became 15000/12500/21000/11600; that renumbering is not a new income concept.

The same 2019 enactment already provides the couple's matched elected split-pension deduction/receipt
treatment in regulation 1(2)(i)(iii). There is no newly available split-pension election in these years.
The unchanged employment-deduction clause is also visible in the
[consolidated regulation](../2019/sources/196-ab-general-regulation.txt), PDF p. 4, section 1(2)(c).
Thus **`employmentExemption: 3600` is published law, not an indexed estimate**, for all six years.
Section 6(2), PDF p. 10, states the $10 payment minimum; its amendment history ends in 2004.
The historical rate sheets independently repeat the same $10 minimum in each edition.

For the existing supported inputs, the engine's ASB base is each adult's taxable gross receipts excluding
OAS/GIS/social assistance, less their separately identified RRSP deduction and up to $3,600 employment income,
floored at zero before spouses are combined. Private pensions, CPP/QPP, taxable gains, grossed-up dividends
and investment income remain included. Generic deductions must not be treated as RPP contributions or
employment expenses. RDSP, CPP death benefits and reverse-mortgage expenses have no identified input here.
The 2022-and-later booklets expressly document the individual floor; its application to 2019–June 2022
is an unverified continuity assumption rather than a newly sourced historical administrative instruction.

### Dated rates and exact locations

The table transcribes the **first ASB table**, row for homeowner/renter/lodge resident, from each linked sheet.
Every sheet is PDF p. 1. Column headings give the effective dates; the note immediately below the table
gives annual maxima, division by 12, the $10 monthly minimum and exclusion of negative results.
Percentages below become decimal `singleRate` / `coupleRate` values in YAML. Do not recalculate them from
thresholds: the dated published percentages are the evidence.

| Cash-payment months | Annual single maximum | Annual couple maximum | Single reduction | Couple reduction | Dated source / column |
|---|---:|---:|---:|---:|---|
| Jan–Jun 2019 | 3,431 | 5,146 | 16.52% | 16.56% | [January 2019](../2019/sources/196-ab-rates-january.txt), right; [July 2019](../2019/sources/196-ab-rates-july.txt), left |
| Jul–Dec 2019 | 3,431 | 5,146 | 16.27% | 16.31% | [July 2019](../2019/sources/196-ab-rates-july.txt), right |
| Jan–Jun 2020 | 3,431 | 5,146 | 16.27% | 16.31% | [July 2020](../2020/sources/196-ab-rates-july.txt), left (effective July 1, 2019) |
| Jul–Dec 2020 | 3,431 | 5,146 | 15.90% | 15.94% | [July 2020](../2020/sources/196-ab-rates-july.txt), right |
| Jan–Jun 2021 | 3,431 | 5,146 | 15.90% | 15.94% | [July 2021](../2021/sources/196-ab-rates-july.txt), left (effective July 1, 2020) |
| Jul–Dec 2021 | 3,431 | 5,146 | 15.60% | 15.64% | [July 2021](../2021/sources/196-ab-rates-july.txt), right |
| Jan–Jun 2022 | 3,431 | 5,146 | 15.60% | 15.64% | [July 2022](../2022/sources/196-ab-rates-july.txt), left (effective July 1, 2021) |
| Jul–Dec 2022 | 3,431 | 5,146 | 15.44% | 15.48% | [July 2022](../2022/sources/196-ab-rates-july.txt), right |
| Jan–Jun 2023 | 3,637 | 5,455 | 16.36% | 16.40% | [January 2023](../2023/sources/196-ab-rates-january.txt), right; [July 2023](../2023/sources/196-ab-rates-july.txt), left |
| Jul–Dec 2023 | 3,637 | 5,455 | 15.93% | 15.96% | [July 2023](../2023/sources/196-ab-rates-july.txt), right |
| Jan–Jun 2024 | 3,792 | 5,687 | 16.60% | 16.63% | [January 2024](../2024/sources/196-ab-rates-january.txt), right; [April](../2024/sources/196-ab-rates-april.txt), right; [July](../2024/sources/196-ab-rates-july.txt), left |
| Jul–Dec 2024 | 3,792 | 5,687 | 15.58% | 15.61% | [July 2024](../2024/sources/196-ab-rates-july.txt), right |

The January 2019 sheet compares July–December **2018** ($3,360/$5,040) with January–June **2019**
($3,431/$5,146). Do not copy the older left column or the 2018 booklet's maxima into 2019.
The July 2019 and July 2024 original table layouts were also checked visually.
No contradictory ordinary rates were found in the overlapping editions.

For reference, the same sheets publish the following guideline thresholds. They are **not** taper starting
points and are not fields read by the 2025 implementation. The official booklets explicitly describe the
total-income thresholds as guidelines for recipients of full OAS. Keep the published taper formula rather
than imposing an extra cutoff at a rounded guideline. Historical behavior in its small near-zero tail
still needs the rounding verification described below.

| Effective months | Program-income threshold, single / couple | Total-income guideline including full OAS, single / couple |
|---|---|---|
| Jan–Jun 2019 | 20,715 / 31,010 | 27,690 / 44,965 |
| Jul 2019–Jun 2020 | 21,030 / 31,480 | 28,150 / 45,720 |
| Jul 2020–Jun 2021 | 21,515 / 32,205 | 28,785 / 46,745 |
| Jul 2021–Jun 2022 | 21,925 / 32,820 | 29,285 / 47,545 |
| Jul 2022–Jun 2023 | 22,145 / 33,150 | 29,630 / 48,120 |
| Jul 2023–Jun 2024 | 22,745 / 34,050 | 31,080 / 50,720 |
| Jul–Dec 2024 | 24,225 / 36,265 | 33,410 / 54,640 |

### Rule-shape changes and implementation decisions

| Year / effective date | Finding compared with 2025 | Data or new program? |
|---|---|---|
| 2019 | January maxima already include the January 1 indexation; July changes ordinary tapers. Same employment exemption, age, minimum and pension-split rule. | Existing id and January/July `periods`; retain noted precision/floor assumptions. |
| 2020 | Maxima frozen; July changes tapers. No ordinary formula or eligibility change found. | Existing id and `periods`. |
| 2021–22 fiscal year | Exceptional CERB policy allowed affected existing recipients to estimate current income despite a one-time CERB-driven increase. This is broader than the ordinary first-application exception. | Existing inputs cannot select a historical-income assessment/election. Supporting the concession needs explicit assessment data and a distinct program rule (or a designed data-driven rule); the present `periods` schema is insufficient. |
| July 1, 2022 | Regulation adds exclusion of the one-time payment under federal Budget Implementation Act 2021, No. 1, s. 275 and Heroes' Compensation Act lump sums. These exclusions cannot be presumed for 2019–June 2022. | Ordinary supported receipts keep the existing id. To model these identified receipts accurately across this boundary, add typed income/exclusion support and a versioned program or explicit exclusion schedule; no year check in the existing formula. |
| January 1 / July 1, 2023 | January increases maxima and tapers; July adjusts tapers. Separately, temporary affordability payments existed only January–June 2023. | Ordinary ASB changes fit `periods`. A temporary affordability benefit requires a separate program; never fold $600 into ASB's annual maximum. |
| April 1 / July 1, 2024 | Continuing-care terminology and the accommodation adjustment date change; ordinary January/July rates remain as listed. | No new ordinary-residence id. Full institutional accommodation rules remain outside the existing program. |

The [2021–2022 ministry annual report](../2021/sources/196-ab-cerb-income-election.txt), printed p. 16,
PDF p. 18, confirms the exceptional current-income assessment for CERB-affected recipients. It does **not**
state the precise opening/closing dates or complete administrative conditions. Do not invent a universal
CERB exemption or apply this election automatically to all households.

The [2022 enactment](../2022/sources/196-ab-income-definition-july-2022.txt), AR 1/2022, section 2,
replaces regulation 1(2)(i). Gazette printed pp. 4–6, PDF pp. 1–3, give both added exclusions and the matched
split-pension calculation; section 3 expressly commences **July 1, 2022**. The federal payment is the
one-time $500 payment to older seniors, not ordinary OAS or all pandemic benefits. No source found here
establishes an earlier administrative exclusion for that payment or Heroes' compensation.

The [2024 amendments](../2024/sources/196-ab-continuing-care-amendments.txt), AR 22/2024 section 22,
Gazette printed pp. 95–97, PDF pp. 77–79, revise institutional and spouse definitions; AR 23/2024,
printed p. 99, PDF p. 81, changes the accommodation adjustment date from June 1 to July 1 effective April 1.
The April rate sheet independently confirms that ordinary January–June 2024 parameters are unchanged.

The [2023–2024 ministry report](../2023/sources/196-ab-affordability-payments.txt), printed p. 16,
PDF p. 18, documents separate **$100 monthly January–June 2023** affordability payments, automatic for
ASB recipients, with a broader application route for eligible seniors below $180,000 household income.
It states those payments were non-taxable and did not affect program benefits. They are not represented
by any 2025 supplement entry, so the ASB-only back-fill below excludes them. If #220 intends complete
temporary-support coverage, this needs separately scoped eligibility/timing research and a new program id.
That temporary program has no YAML for 2019–2022 or 2024, when it did not operate.

### Precision, reporting and estimates

`minimumAge: 65`, `employmentExemption: 3600`, `minimum: 10`, and every dated maximum/rate are official
published values. `from: 1` / `from: 7` directly encode the dated effective months. The program/name keys
identify the existing implementation, not new empirical parameters.

**`precision: 4` is not stated by any historical publication located.** The 2025 implementation derives it
from near-zero probes of the official estimator: round intermediate monthly amounts to four decimals,
then round upward to cents. Historical continuation of that method is unverified. The same is true of
splitting a couple's result among eligible recipients before each recipient's $10 minimum is applied.
Use `estimated: true` for these inherited calculation assumptions; do not label the published rates estimates.
The pre-July-2022 individual loss-floor assumption is separately identified above. The blocks are ready to
paste for the **existing approximation**, not evidence of independently verified historical cent boundaries.

`reporting: {kind: t5007, exemptThrough: 0}` retains 2025's income-tested social-assistance treatment:
reportable receipts enter federal line 14500 and are deducted from taxable income at line 25000, with
the higher-income-spouse attribution rule. The official
[ASB audit](../21-provincial-supplements/sources/territories-phase2-ab-audit-tax.txt), printed p. 53,
expressly describes income inclusion and the offsetting taxable-income deduction; the annual federal
[2019 guide](../2019/sources/196-ab-social-assistance-reporting.txt), PDF/printed p. 24, and
[2024 guide](../2024/sources/196-ab-social-assistance-reporting.txt), PDF/printed p. 18, sections for
line 14500, supply recipient attribution.
The [#21 reporting analysis](../21-provincial-supplements.md#income-reporting-and-cash-conservation)
explains why the issuer's $500 information-slip exception is not a recipient-income exemption.
No ASB-specific 2019–2024 T5007 instruction or historical rounding specification was located; retain that
evidence limit. `exemptThrough: 0` expresses report-all-positive-amounts treatment, not a published ASB threshold.

### Ready-to-paste supplement YAML

Each calendar-year block has 2025's exact structure. Keep the estimate comments with the implementing data.
Historical income proxies and unsupported elections/receipts above still apply. The source rows must be
added to each implementing file's existing `sources` list using the official URLs in the linked cache index.

2019:

```yaml
seniorSupplements:
  - program: ab-seniors-benefit
    name: Alberta Seniors Benefit
    params:
      minimumAge: 65
      employmentExemption: 3600
      minimum: 10
      precision: 4
      periods:
        - from: 1
          single: 3431
          couple: 5146
          singleRate: 0.1652
          coupleRate: 0.1656
        - from: 7
          single: 3431
          couple: 5146
          singleRate: 0.1627
          coupleRate: 0.1631
    # Four-decimal/upward-cent and recipient-minimum methods carried from 2025 estimator probes.
    # Pre-July-2022 individual loss floor also assumes continuity; dated amounts/rates are official.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

2020:

```yaml
seniorSupplements:
  - program: ab-seniors-benefit
    name: Alberta Seniors Benefit
    params:
      minimumAge: 65
      employmentExemption: 3600
      minimum: 10
      precision: 4
      periods:
        - from: 1
          single: 3431
          couple: 5146
          singleRate: 0.1627
          coupleRate: 0.1631
        - from: 7
          single: 3431
          couple: 5146
          singleRate: 0.1590
          coupleRate: 0.1594
    # Four-decimal/upward-cent and recipient-minimum methods carried from 2025 estimator probes.
    # Pre-July-2022 individual loss floor also assumes continuity; dated amounts/rates are official.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

2021:

```yaml
seniorSupplements:
  - program: ab-seniors-benefit
    name: Alberta Seniors Benefit
    params:
      minimumAge: 65
      employmentExemption: 3600
      minimum: 10
      precision: 4
      periods:
        - from: 1
          single: 3431
          couple: 5146
          singleRate: 0.1590
          coupleRate: 0.1594
        - from: 7
          single: 3431
          couple: 5146
          singleRate: 0.1560
          coupleRate: 0.1564
    # Four-decimal/upward-cent and recipient-minimum methods carried from 2025 estimator probes.
    # Pre-July-2022 individual loss floor also assumes continuity; dated amounts/rates are official.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

2022:

```yaml
seniorSupplements:
  - program: ab-seniors-benefit
    name: Alberta Seniors Benefit
    params:
      minimumAge: 65
      employmentExemption: 3600
      minimum: 10
      precision: 4
      periods:
        - from: 1
          single: 3431
          couple: 5146
          singleRate: 0.1560
          coupleRate: 0.1564
        - from: 7
          single: 3431
          couple: 5146
          singleRate: 0.1544
          coupleRate: 0.1548
    # Four-decimal/upward-cent and recipient-minimum methods carried from 2025 estimator probes.
    # Pre-July-2022 individual loss floor also assumes continuity; dated amounts/rates are official.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

2023:

```yaml
seniorSupplements:
  - program: ab-seniors-benefit
    name: Alberta Seniors Benefit
    params:
      minimumAge: 65
      employmentExemption: 3600
      minimum: 10
      precision: 4
      periods:
        - from: 1
          single: 3637
          couple: 5455
          singleRate: 0.1636
          coupleRate: 0.1640
        - from: 7
          single: 3637
          couple: 5455
          singleRate: 0.1593
          coupleRate: 0.1596
    # Four-decimal/upward-cent and recipient-minimum methods carried from 2025 estimator probes.
    # Dated amounts/rates are official; separate temporary affordability payments are excluded.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

2024:

```yaml
seniorSupplements:
  - program: ab-seniors-benefit
    name: Alberta Seniors Benefit
    params:
      minimumAge: 65
      employmentExemption: 3600
      minimum: 10
      precision: 4
      periods:
        - from: 1
          single: 3792
          couple: 5687
          singleRate: 0.1660
          coupleRate: 0.1663
        - from: 7
          single: 3792
          couple: 5687
          singleRate: 0.1558
          coupleRate: 0.1561
    # Four-decimal/upward-cent and recipient-minimum methods carried from 2025 estimator probes.
    # Dated amounts/rates are official.
    estimated: true
    reporting:
      kind: t5007
      exemptThrough: 0
```

## Continuity into 2025 and implementation handoff

The [2025 province data](../../../data/years/2025/provinces/AB.yaml) was compared with final 2024 filing
documents and the official [January 2025 ASB sheet](../21-provincial-supplements/sources/ab-january-2025.txt),
whose left column reproduces July–December 2024. The credit sources are the
[2025 worksheet](../138-senior-credit-rules/sources/ab-worksheet-2025.txt) and
[2025 AB428](../138-senior-credit-rules/sources/ab-428-2025.txt) and
[S2](../138-senior-credit-rules/sources/ab-s2-2025.txt).

| Parameter | 2024 | 2025 | Finding |
|---|---|---|---|
| Age minimum / reduction | 65 / 15% | 65 / 15% | Same program |
| Age maximum / own-net threshold | 6,099 / 45,400 | 6,221 / 46,308 | Published amounts; no interpolation needed |
| Pension cap | 1,685 | 1,719 | Same federal-eligible base and transfer rule |
| Credit rate / first bracket | 10% / 148,269 | 8% / 60,000 | Read the year's existing tax data; do not use 2025's rate historically |
| ASB age / employment deduction / minimum | 65 / 3,600 / 10 | 65 / 3,600 / 10 | Unchanged published parameters |
| Ordinary ASB maxima, single / couple | 3,792 / 5,687 | 3,868 / 5,801 | January 2025 sheet reproduces the 2024 values, then changes maxima |
| Jan–Jun taper, single / couple | 16.60% / 16.63% | 15.89% / 15.92% | Dated annual run rates, not one full-year taper |
| Jul–Dec taper, single / couple | 15.58% / 15.61% | 15.22% / 15.24% | 2025 retrospective column confirms 2024 rates |
| July program-income thresholds | 24,225 / 36,265 | 25,295 / 37,865 | Guideline amounts; not taper-start keys |

Independent arithmetic checks, before the assumed monthly rounding, give single-senior ASB at $10,000
unchanged program income of $1,791.50 (2019), $1,822.50 (2020), $1,856 (2021), $1,879 (2022), $2,022.50
(2023) and $2,183 (2024). For example, 2024 is
`(3792 - .1660 * 10000) / 2 + (3792 - .1558 * 10000) / 2 = 2183`.
These calculations use the literal published rates and import no engine. They are not captured golden results.

Before implementing, preserve the distinction between fully sourced amounts and inherited assumptions:

- Credit blocks need no new program id or estimated numeric parameters for the existing senior input domain.
- ASB's ordinary January/July changes fit the existing id. Its historical cent precision, recipient minimum
  allocation and pre-July-2022 loss floor are not independently verified; retain the estimate explanation.
- Exact CERB-concession dates/conditions and any pre-July-2022 administrative exemption of the later excluded
  lump sums remain unsourced. These paths cannot be represented by merely changing rate-period values.
- Keep 2023 affordability payments separate. Decide explicitly whether #220's back-fill includes this temporary
  program; the ASB-only YAML does not implement it.
- The implementing PR still needs separate independently calculated cases and tests for all supported rule paths
  and material boundaries. This research pass changes no data, formulas, tests or golden expectations.
