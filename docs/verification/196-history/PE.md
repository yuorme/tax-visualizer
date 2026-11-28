# PE senior credits (#196) and supplements (#220), 2019–2024

Research only, checked **2026-11-28**. Class: Data; dispatched model: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
The implementing coder can use all six credit blocks below with the existing program IDs. No production data,
engine, tests or goldens change in this pass. Federal eligibility and parameters are researched in [FED.md](FED.md).

## #196 — Provincial age and pension credits

### Evidence and effective dates

All credit figures below apply to the **January 1–December 31 tax year named**, using age on December 31.
These are final filing publications, so `provisionalRules: false` is appropriate. Turning 65 during the year
qualifies for the full annual age base; there is no birthday-month proration. All amounts are CAD.

The following publications were already cached. Each linked extract records the official URL, retrieval date
and original SHA-256; no duplicate credit extracts were needed. Page numbers below are **PDF pages**.

| Year | C: PE428, 5002-C | W: Worksheet PE428, 5002-D | G: PE information guide, 5002-PC | S: Schedule PE(S2), 5002-S2 |
| --- | --- | --- | --- | --- |
| 2019 | [C19](../2019/sources/provincial-5002-c.txt) | [W19](../2019/sources/provincial-5002-d.txt) | [G19](../2019/sources/241-pe-guide.txt) | [S19](../2019/sources/241-pe-s2.txt) |
| 2020 | [C20](../2020/sources/provincial-5002-c.txt) | [W20](../2020/sources/provincial-5002-d.txt) | [G20](../2020/sources/241-pe-guide.txt) | [S20](../2020/sources/241-pe-s2.txt) |
| 2021 | [C21](../2021/sources/provincial-5002-c.txt) | [W21](../2021/sources/provincial-5002-d.txt) | [G21](../2021/sources/241-pe-guide.txt) | [S21](../2021/sources/241-pe-s2.txt) |
| 2022 | [C22](../2022/sources/provincial-5002-c.txt) | [W22](../2022/sources/provincial-5002-d.txt) | [G22](../2022/sources/241-pe-guide.txt) | [S22](../2022/sources/241-pe-s2.txt) |
| 2023 | [C23](../2023/sources/provincial-5002-c.txt) | [W23](../2023/sources/provincial-5002-d.txt) | [G23](../2023/sources/241-pe-guide.txt) | [S23](../2023/sources/241-pe-s2.txt) |
| 2024 | [C24](../2024/sources/provincial-5002-c.txt) | [W24](../2024/sources/provincial-5002-worksheet.txt) | [G24](../2024/sources/241-pe-guide.txt) | [S24](../2024/sources/241-pe-s2.txt) |

### Every senior-credit parameter read by the 2025 implementation

The target structure is [`seniorCredits` in 2025 PE.yaml](../../../data/years/2025/provinces/PE.yaml).
The engine reads the province's first-bracket rate separately to convert credit bases to tax relief.

| Effective tax year | `age.params.minimumAge` | `age.params.maximum` | `age.params.threshold` | `age.params.reductionRate` | `pension.params.maximum` | `lowIncomeSenior.params.minimumAge` / `amount` | Credit rate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2019 | 65 | 3,764 | 28,019 | 0.15 | 1,000 | 65 / 250 | 9.8% |
| 2020 | 65 | 3,764 | 28,019 | 0.15 | 1,000 | 65 / 250 | 9.8% |
| 2021 | 65 | 3,764 | 28,019 | 0.15 | 1,000 | 65 / 250 | 9.8% |
| 2022 | 65 | 3,764 | 28,019 | 0.15 | 1,000 | 65 / 250 | 9.8% |
| 2023 | 65 | 4,679 | 30,879 | 0.15 | 1,000 | 65 / 250 | 9.8% |
| 2024 | 65 | 5,595 | 33,740 | 0.15 | 1,000 | 65 / 250 | 9.65% |

Exact figure locations for every row:

- **Age:** W19–W24, page 1, line 58080 heading and calculation lines 1–7: maximum, individual federal
  net income at line 23600, threshold and 15% reduction. The headings specify birth years 1954, 1955, 1956,
  1957, 1958 and 1959 respectively, establishing the December 31 age-65 gate in each year.
- **Pension:** C19 page 1, line 58360 / numbered line 16; C20–C24 page 2, line 58360 / numbered line 27.
  Each prints the $1,000 maximum. G19–G24 page 4, section **Line 58360 – Pension income amount**, says to
  take the lesser of the federal line 31400 amount and $1,000. Each guide also requires PE residence at
  year-end. This establishes `federal-pension-capped`, rather than a new PE receipt-eligibility formula.
- **Tax conversion:** C19 page 2, numbered line 33; C20–C24 page 2, numbered line 49.
  The printed non-refundable credit rate is 9.8% through 2023 and 9.65% in 2024.
- **Senior reduction:** C19 page 3, numbered lines 70/72, with age conditions in G19 page 8;
  C20 page 4, lines 74/76; C21–C23 page 4, lines 78/80; C24 page 4, lines 76/78.
  Each provides $250 for the qualifying claimant and another $250 for the qualifying spouse. In G19,
  line 70 explicitly requires age 65 or older on December 31; later forms print the equivalent birth-year gates.
- **Transfers and status:** S19–S24 page 1, age/pension entries and unused-base calculation below;
  `transfer: schedule2-unused-base` is supported in every year. The program names are implementation labels,
  not language in the CRA forms. Final publications support `provisionalRules: false` in all six years.

For an eligible PE resident, the existing formula remains:

```text
ageBase = max(0, maximum - 0.15 * max(0, own line 23600 - threshold)), if year-end age >= 65
pensionBase = min(1000, federal line 31400 base)
gross personal relief = (ageBase + pensionBase) * year's PE credit rate
```

The pension formula inherits the federal receipt classification documented in [FED.md](FED.md): lifetime RPP
income can qualify below 65; supported RRIF/RRSP-annuity receipts require the federal age or survivor condition;
ordinary RRSP withdrawals do not qualify. Do not add a PE age gate to all pension income. The PE guide introduces
no separate provincial election. Income splitting is a separate election, not an automatic credit transfer.

The worksheets' printed whole-dollar age cutoffs are $53,112 through 2022, $62,072 in 2023 and $71,040 in 2024.
Their literal 15% formulas reach zero at $53,112⅓, $62,072⅓ and $71,040 respectively. W19 says zero **above**
$53,112; W20–W22 say zero **at or above** $53,112; W23 says at or above $62,072. Thus a literal shortcut can
differ from the continuous formula by five cents of credit base at the printed whole-dollar boundary.
The existing program uses the continuous formula; record this filing-rounding distinction in boundary tests,
without inventing a different reduction rate or adding a rounded cutoff to YAML. These calculated zeros are
arithmetic checks, not estimated parameters or a substantive new program shape.

### Spouse transfers, claimant and tax ordering

S19–S24 page 1 all permit unused age and pension **bases** to transfer to an eligible spouse/common-law partner,
subject to eligibility for the corresponding federal Schedule 2 amounts. They reference the donor's PE428 and
warn about cross-province spouses. The ordinary same-province, full-year eligible-couple contract is unchanged.
Age eligibility belongs to the donor; the recipient need not be 65. Only each donor's own pension base is capped
at $1,000; do not cap the combined incoming transfer and recipient's own pension claim at $1,000.

| Year | Donor taxable-income branch limit | Divisor above limit | Donor bracket-tax source | Prior subtotal deducted from equivalent income | Final unused base |
| --- | ---: | ---: | --- | --- | --- |
| 2019 | 31,984 | 9.8% | C19 line 47 | S19 line 7: PE428 58040 + 58240 + 58280 + 58300 + 58305 + PE(S11) line 13 | S19 line 9 = max(0, line 5 − line 8) |
| 2020 | 31,984 | 9.8% | C20 line 8 | S20 lines 7–10: PE428 58040 + numbered line 24 + 58560 | S20 line 12 = max(0, line 5 − line 11) |
| 2021 | 31,984 | 9.8% | C21 line 8 | S21 lines 7–10: same fields as 2020 | S21 line 12, same formula |
| 2022 | 31,984 | 9.8% | C22 line 8 | S22 lines 7–10: same fields as 2020 | S22 line 12, same formula |
| 2023 | 31,984 | 9.8% | C23 line 8 | S23 lines 7–10: same fields as 2020 | S23 line 12, same formula |
| 2024 | 32,656 | 9.65% | C24 line 8 | S24 lines 7–10: same fields as 2020 | S24 line 12, same formula |

At/below the limit, use donor line 26000 directly; above it, divide the donor's bracket tax by that year's
credit rate. Subtract the prior subtotal and floor at zero to obtain donor capacity. Subtract that capacity
once from the pool of transferable bases, flooring the unused base at zero. The supported prior components
are BPA and CPP/QPP/EI/QPIP credit bases; the 2019 form lists contributions individually instead of as line 24.
Tuition/disability entries in the paper schedule remain outside this research's supported senior-input contract.
The 2019-to-2020 renumbering requires no new senior-credit program ID.

There is also an existing tax-table precision dependency: C19 page 2 and C20 page 1 print bracket carry-forward
tax of $3,134.00 and $7,548.00. Continuous calculation from the published brackets gives $3,134.432 and
$7,548.362; C21 instead prints $3,134.43 and $7,548.36. S2 above the first bracket references that year's
form tax. Keep this whole-dollar versus continuous-tax distinction explicit in paper-form comparisons;
it is not a new senior-credit program, and this research does not change existing tax or golden baselines.
For the supported senior-only transferable pool, donors above the first bracket already have enough capacity
to consume their age/pension bases, so this distinction does not create a positive unused senior transfer.

Age, pension and transferred bases reduce non-refundable tax **before the existing PE surtax** in 2019–2023:
see C19 pages 2–3, lines 50–59; C20 page 3, lines 54–62; C21–C23 page 3, lines 58–66.
C24 page 3 has no surtax. This is an existing provincial-tax dependency, not an additional senior program.
Use the year's bracket tax, not its surtaxed final liability, for S2 donor capacity.

The $250 senior term is **tax dollars**, added to the family low-income reduction before its single taper.
It is neither a $250 credit base nor a refundable seniors' supplement. Count each qualifying spouse once.
Existing family-reduction data supplies the following dependencies; do not replace them with 2025's values.

| Year | Family threshold | Basic / spouse / child dollars | Taper | Senior lines | Reduction result / unused-spouse transfer lines |
| --- | ---: | --- | ---: | --- | --- |
| 2019 | 17,000 | 350 / 350 / 300 | 5% | C19 70 / 72 | C19 83 / 95–97, incoming 61 |
| 2020 | 18,000 | 350 / 350 / 300 | 5% | C20 74 / 76 | C20 85 / 97–99, incoming 64 |
| 2021 | 19,000 | 350 / 350 / 300 | 5% | C21 78 / 80 | C21 89 / 101–103, incoming 68 |
| 2022 | 20,000 | 350 / 350 / 300 | 5% | C22 78 / 80 | C22 89 / 101–103, incoming 68 |
| 2023 | 20,750 | 350 / 350 / 300 | 5% | C23 78 / 80 | C23 89 / 101–103, incoming 68 |
| 2024 | 21,500 | 350 / 350 / 300 | 5% | C24 76 / 78 | C24 87 / 99–101, incoming 66 |

These figures are printed in each C form's low-income-reduction section, pages 3–4, with the threshold and
percentage on page 4. Adjusted family income adds each spouse's net income and UCCB repayment (21300),
subtracts UCCB income (11700), floors each person's result at zero, then sums them. See C19 lines 63–68,
C20 lines 66–71, C21–C23 lines 70–75 and C24 lines 68–73. C24 explicitly preserves a negative net-income
starting amount before that adjustment; it makes no difference for the supported nonnegative-income contract.

Each G guide's **Prince Edward Island low-income tax reduction** section says the spouses choose one family
claimant and the other may claim the unused balance. The incoming-transfer path cannot also claim a fresh
family reduction. Sources: G19 pages 7–8; G20–G22 page 7; G23 pages 6–7; G24 pages 7–8.
The guides exclude a deceased person's return and specified imprisonment cases, as outside the ordinary
living full-year household contract. The reduction, including its senior term, precedes the foreign tax credit.
Existing `minimum-household-tax`, unused-transfer and ordering settings therefore remain applicable.

### Ready-to-paste YAML

Append the appropriate block to that year's PE data. Retain the year's existing tax/claimant data and add the
corresponding C/W/G/S official URLs from the source headers to its `sources` list during implementation.
No field below needs `estimated: true`; no new program ID or provisional rule assumption is needed.

#### 2019

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 3764, threshold: 28019, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  lowIncomeSenior: {program: family-reduction-senior, params: {minimumAge: 65, amount: 250}}
```

#### 2020

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 3764, threshold: 28019, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  lowIncomeSenior: {program: family-reduction-senior, params: {minimumAge: 65, amount: 250}}
```

#### 2021

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 3764, threshold: 28019, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  lowIncomeSenior: {program: family-reduction-senior, params: {minimumAge: 65, amount: 250}}
```

#### 2022

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 3764, threshold: 28019, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  lowIncomeSenior: {program: family-reduction-senior, params: {minimumAge: 65, amount: 250}}
```

#### 2023

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 4679, threshold: 30879, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  lowIncomeSenior: {program: family-reduction-senior, params: {minimumAge: 65, amount: 250}}
```

#### 2024

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 5595, threshold: 33740, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
  lowIncomeSenior: {program: family-reduction-senior, params: {minimumAge: 65, amount: 250}}
```

### Continuity and independent arithmetic

The [2025 worksheet](../138-senior-credit-rules/sources/pe-worksheet-2025.txt),
[PE428](../138-senior-credit-rules/sources/pe-428-2025.txt) and
[S2](../138-senior-credit-rules/sources/pe-s2-2025.txt) support the production comparison below.
The [2023 Budget Address](../2023/sources/196-pe-sii-budget-2023.txt), printed page 9 / PDF page 11,
independently confirms the 2023 and 2024 age increases and the replacement of surtax in 2024.

| Input | 2024 final filing value | 2025 production value | Consequence |
| --- | ---: | ---: | --- |
| Age maximum / threshold | 5,595 / 33,740 | 6,510 / 36,600 | Published increases of 915 / 2,860; data only. |
| Age gate / reduction | 65 / 15% | 65 / 15% | Same formula. |
| Pension cap / senior family-reduction term | 1,000 / 250 | 1,000 / 250 | Unchanged; distinct base versus tax-dollar units. |
| Credit rate / S2 first-bracket limit | 9.65% / 32,656 | 9.5% / 33,328 | Use each year's existing bracket data. |
| Family-reduction threshold | 21,500 | 22,650 | Existing dependency; do not backdate the production 2025 threshold. |
| Program IDs / transfer / provisional status | Blocks above / S2 / false | Same | No new senior-credit shape. |

Paper-form calculations for future targeted tests, not engine snapshots or replacement goldens:

- At the age threshold plus $1,000, the age base is $3,614 in 2019–2022, $4,529 in 2023 and $5,445 in 2024.
  The 2024 gross age-credit relief is `5,445 × .0965 = 525.4425`, before non-refundable limits.
- A qualifying $1,000 pension base gives $98 gross provincial relief through 2023 and $96.50 in 2024.
  A qualifying $600 receipt gives a $600 base; a $1,600 receipt still gives a $1,000 base.
- A single senior's family-reduction entitlement is $600 at/below that year's family threshold,
  $300 at threshold + $6,000, and zero at threshold + $12,000. It is usable only against tax.
  A couple without children starts with $700, $950 or $1,200 for zero, one or two qualifying seniors.
- For a 2022 senior donor with net/taxable income $12,000 including at least $1,000 eligible pension,
  and no payroll or other S2 subtotal items, capacity is `12,000 − 11,250 = 750` (C22 BPA).
  The unused senior base is `3,764 + 1,000 − 750 = 4,014`, giving `4,014 × .098 = 393.372`
  recipient gross relief where the eligible spouse has enough tax capacity.

Implementation coverage should separately exercise ages 64/65, each taper threshold and zero boundary,
eligible/ineligible pension types, pension caps, both transfer directions and donor-capacity branches,
one/two-senior family claims, unused-reduction transfer, and the pre-2024 surtax ordering.

## #220 — Provincial seniors' supplements

### Existing implementation and bounded absence finding

The 2025 PE file has **no `seniorSupplements` entry**. The reviewed
[supplements inventory](../21-provincial-supplements.md#prince-edward-island) excludes PE's
**Seniors Independence Initiative (SII)** from its automatic income-supplement contract because it funds
specified services and has additional eligibility requirements. The $250 term above belongs to #196.

For **each of 2019, 2020, 2021, 2022, 2023 and 2024**, there is therefore no PE #220 block to copy or create.
This does **not** mean SII did not exist: official annual reports and policies establish that it did.
No general automatic seniors' income supplement was identified in the six CRA guides and provincial
program records reviewed. This is a bounded inventory finding, not a claim that PE had no senior assistance.

### Official SII history and differences that must not be backdated

The new extracts below were made with `npm run fetch-source`. Live provincial HTML returned a Radware
challenge and the old policy PDF returned 404; the archive URLs preserve **official PE publications**, not
secondary accounts. Every archive-backed extract records its replay URL and original-payload SHA-256.
The annual reports and 2023 budget were available directly from the province.

| Calendar year / effective period | Official finding and source location | Implementation consequence |
| --- | --- | --- |
| 2019 | [2019–20 departmental report](../2019/sources/196-pe-sii-2019-20-report.txt), printed pages 6/9, PDF pages 12/15: SII is a Social Programs service and the indicator table records its use in 2018–19 and 2019–20. | Program existed; the report is not an individual funding schedule. No automatic #220 YAML. |
| 2020 | [2020–21 departmental report](../2020/sources/196-pe-sii-2020-21-report.txt), printed pages 6/8/9, PDF pages 8/10/11: operating program; review changes include higher thresholds/caps and non-cohabiting family providers. | Report gives no exact implementation date or dollar schedule; do not assign the later policy to all of calendar 2020. |
| 2021, policy effective April 1 | [Policy 1.1, archived January 2022](../2021/sources/196-pe-sii-policy-april-2021.txt), header and attachment on PDF page 3: three income bands, maximum $1,500. | New dated schedule below; keep January–March rules unresolved rather than backdating it. |
| 2021, June 17 announcement | [Release](../2021/sources/196-pe-sii-june-2021.txt), “New changes” bullets: assessment requirement removed and non-cohabiting family service providers permitted; maxima $26,500 single / $34,000 couple, funding up to $1,500. | Assessment wording conflicts with the policy; no unconditional benefit can be inferred. |
| 2022, April 1 | [March 10 release](../2022/sources/196-pe-sii-april-2022.txt), SII paragraphs: funding levels increase by $200, maximum $1,700; income limits remain $26,500 / $34,000; communications added. | Mid-year funding/service change; do not use the December bands from January. |
| 2022, December 1 | [November 3 release](../2022/sources/196-pe-sii-december-2022.txt), opening effective-date paragraph and SII paragraph; [revised policy](../2022/sources/196-pe-sii-policy-december-2022.txt), header, history page 3 and schedule page 4: higher income limits and a fourth $575 band. | Published four-band schedule below. |
| 2023 | The December 2022 policy was [archived November 16, 2023](../2022/sources/196-pe-sii-policy-december-2022.txt). The [May 25 budget](../2023/sources/196-pe-sii-budget-2023.txt), printed page 19 / PDF page 21, proposes $2,500 and limits $40,000 single / $50,000 couple. | The proposal supplies no operational schedule or commencement date. Do not claim either the proposal or an unchanged full-year schedule as conclusively implemented. |
| 2024, September 1 with July 1 retroactivity | [September 5 release](../2024/sources/196-pe-sii-july-2024.txt), effective-date paragraph and Backgrounder: maximum $1,800, retroactive for clients in the program since July 1; full bands below. | Do not treat the new maximum as effective January 1 or compute calendar cash by simply annualizing the ceiling. |

Published annual funding bands are **service-funding ceilings**, not an assertion of each applicant's cash receipt.

| Schedule and figure location | Single annual income | Couple annual income | Annual ceiling |
| --- | --- | --- | ---: |
| April 2021 policy, page 3 | Up to 19,500 | Up to 29,000 | 1,500 |
| Same | 19,501–23,000 | 29,001–31,500 | 1,125 |
| Same | 23,001–26,500 | 31,501–34,000 | 750 |
| December 2022 policy, page 4 | Up to 22,253 | Up to 31,470 | 1,700 |
| Same | 22,254–25,753 | 31,471–34,970 | 1,325 |
| Same | 25,754–29,253 | 34,971–38,470 | 950 |
| Same | 29,254–32,753 | 38,471–41,970 | 575 |
| July 2024 increase, September release Backgrounder | Up to 22,253 | Up to 31,470 | 1,800 |
| Same | 22,254–25,753 | 31,471–34,970 | 1,325 |
| Same | 25,754–29,253 | 34,971–38,470 | 950 |
| Same | 29,254–32,753 | 38,471–41,970 | 575 |

The April 2021 policy, sections 3.1–3.2 and 4.4–4.7 (pages 1–2), requires PE residence/status, age 65+,
independent/spousal living, income/assets verification and at-least-annual review. Its section 4.6 uses
**previous-tax-year** applicant-plus-spouse income: line 236(00) less departmental assistance identified on
line 145(00). This is not the current policy's unspecified income adjustments. Its asset statements themselves
differ at exactly $100,000: section 3.1 says less than, while section 4.7 excludes amounts exceeding it.

The December 2022 revision retains those provisions (pages 1–2), including the support-needs assessment in
section 4.1, despite the June 2021 release's removal announcement. The September 2024 release instead describes
income as NOA line 236 and allows assets no greater than $100,000 excluding home, land and vehicles.
Do not silently resolve the historical income-adjustment, exact-asset-boundary or assessment discrepancies
using the later policy. Whole-dollar band labels also leave cent-valued income boundaries unspecified.

The 2024 published bands match the SII amounts retained in the 2025 inventory; the
[later policy](../21-provincial-supplements/sources/atlantic-pe-sii-policy.txt) is revised in 2026 and is not
proof of unchanged historical assessment, dwelling or income rules. The 2025 production file models neither
schedule. Within #220's current PE contract, **no new program ID is needed because no SII benefit is added**.
If a future issue admits SII, it needs a separate service-benefit program and inputs for expenses/services,
application eligibility, household assets, prior-year income and payment timing; existing age/pension or
automatic income-supplement IDs cannot express those conditions. Its dated band changes can then be data,
while changed assessment/income rules need explicit supported rule shapes rather than year checks.

### Estimates, gaps and handoff questions

- **Estimates:** none. Every proposed #196 YAML value is directly published. No SII cash or missing historical
  band values have been estimated; the independently calculated credit examples above are not data estimates.
- **Unsourced requested implementation parameters:** none for #196; PE has no 2025 #220 parameters to back-fill.
- **Excluded SII gaps:** exact 2019–2020 and January–March 2021 funding schedules/effective dates; a fully
  published April–November 2022 band schedule; whether/when the 2023 budget proposal became operational;
  pre-July 2024 schedule continuity, payment/retroactivity mechanics, assessment and income-definition conflicts,
  exact asset and cent-valued band boundaries. These prevent claiming complete historical SII simulation.
- **Implementer decision:** retain #21's SII exclusion and leave `seniorSupplements` absent in all six PE files.
  If that scope changes, resolve the listed program questions first; do not substitute a maximum grant for
  actual eligible service funding. The #196 credit back-fill has no unresolved substantive rule-shape question.
