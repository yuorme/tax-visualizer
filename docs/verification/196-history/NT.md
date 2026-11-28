# #196 / #220 NT research: age and pension credits and seniors' supplement, 2019–2024

Research only, checked **2026-11-28**. Dispatch: **Data; Codex Sol (`gpt-6.1-sol`); effort `xhigh`**.
This note supplies Northwest Territories parameters for implementation and independent review. Federal credit
parameters and receipt classification are researched separately in [FED.md](FED.md). No application data,
engine code, tests or goldens change here.

**Finding:** all six calendar years fit the 2025 `seniorCredits` and `seniorSupplements` structures and program
IDs within the existing supported household contract. The age maximum and threshold vary; the pension cap,
age gate, age reduction rate, transfer method and SCSB monthly rate do not. There is no local mid-year change
to these modeled programs in 2019–2024, and no year in which the SCSB should be omitted. No proposed parameter
requires `estimated: true`. The existing question about SCSB eligibility for Allowance for the Survivor remains
open; do not treat this note as extending that coverage.

Scope follows [#17](../17-senior-credits.md), the NT row and CRA-jurisdiction rules in
[#138](../138-senior-credit-rules.md), and the NT section and reporting rules in
[#21](../21-provincial-supplements.md). Assume ordinary full-year residence, year-end ages, retained taxable
domestic retirement receipts and eligible spouses resident together in NT. Special returns, cross-province
spouses and changes of residence are outside those contracts. Pension splitting is separate work.

## #196: provincial age and pension credits

### Annual official source map

Existing NT428 and worksheet caches were checked and reused. Each new guide and spouse schedule was downloaded
with `npm run fetch-source`. Extract headers and each year's `sources/INDEX.md` identify the exact official
URL, retrieval date and original-document SHA-256. PDF pages below count sheets from one; printed guide
pages are also supplied because the early guides retain numbering from the combined tax package.

| Tax year | NT428: age gate, pension cap and credit rate | Worksheet: age formula | Provincial guide: general credit rules / pension rule | NT(S2): unused spouse transfer |
| --- | --- | --- | --- | --- |
| 2019 | [provincial-5012-c.txt](../2019/sources/provincial-5012-c.txt), pp.1–2, lines 58080, 58360 and 31 | [provincial-5012-d.txt](../2019/sources/provincial-5012-d.txt), p.1, line 58080 calculation | [196-nt-guide.txt](../2019/sources/196-nt-guide.txt), PDF pp.3–4 (printed pp.59–60), Part A / line 58360 | [196-nt-s2.txt](../2019/sources/196-nt-s2.txt), p.1, lines 1–9 |
| 2020 | [provincial-5012-c.txt](../2020/sources/provincial-5012-c.txt), pp.1–2, lines 58080, 58360 and 46 | [provincial-5012-d.txt](../2020/sources/provincial-5012-d.txt), p.1, line 58080 calculation | [196-nt-guide.txt](../2020/sources/196-nt-guide.txt), PDF pp.3–4 (printed pp.39–40), Part B / line 58360 | [196-nt-s2.txt](../2020/sources/196-nt-s2.txt), p.1, lines 1–12 |
| 2021 | [provincial-5012-c.txt](../2021/sources/provincial-5012-c.txt), pp.1–2, lines 58080, 58360 and 46 | [provincial-5012-d.txt](../2021/sources/provincial-5012-d.txt), p.1, line 58080 calculation | [196-nt-guide.txt](../2021/sources/196-nt-guide.txt), PDF pp.3–4 (printed pp.35–36), Part B / line 58360 | [196-nt-s2.txt](../2021/sources/196-nt-s2.txt), p.1, lines 1–12 |
| 2022 | [provincial-5012-c.txt](../2022/sources/provincial-5012-c.txt), pp.1–2, lines 58080, 58360 and 46 | [provincial-5012-d.txt](../2022/sources/provincial-5012-d.txt), p.1, line 58080 calculation | [196-nt-guide.txt](../2022/sources/196-nt-guide.txt), PDF pp.3–4 (printed pp.35–36), Part B / line 58360 | [196-nt-s2.txt](../2022/sources/196-nt-s2.txt), p.1, lines 1–12 |
| 2023 | [provincial-5012-c.txt](../2023/sources/provincial-5012-c.txt), pp.1–2, lines 58080, 58360 and 46 | [provincial-5012-d.txt](../2023/sources/provincial-5012-d.txt), p.1, line 58080 calculation | [196-nt-guide.txt](../2023/sources/196-nt-guide.txt), PDF/printed pp.3–4, Part B / line 58360 | [196-nt-s2.txt](../2023/sources/196-nt-s2.txt), p.1, lines 1–12 |
| 2024 | [provincial-5012-c.txt](../2024/sources/provincial-5012-c.txt), pp.1–2, lines 58080, 58360 and 46 | [provincial-5012-worksheet.txt](../2024/sources/provincial-5012-worksheet.txt), p.1, line 58080 calculation | [196-nt-guide.txt](../2024/sources/196-nt-guide.txt), PDF/printed pp.3–4, Part B / line 58360 | [196-nt-s2.txt](../2024/sources/196-nt-s2.txt), p.1, lines 1–12 |

Official originals follow these three patterns; replace `YY` with `19` through `24`:

```text
https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5012-c/5012-c-YYe.pdf
https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5012-d/5012-d-YYe.pdf
https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5012-s2/5012-s2-YYe.pdf
```

The guides use `pub`, not `pbg`, for example the
[2019 provincial guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5012-pc/5012-pc-19e.pdf) and
[2024 provincial guide](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5012-pc/5012-pc-24e.pdf).
Use these year-specific publications: some old package links redirect to the current HTML guide even when
their query string still names the historical year.

### Complete parameter inventory and effective dates

Every entry in each YAML block applies to the entire stated tax year, January 1 through December 31.
These are final filing publications, supporting `provisionalRules: false` rather than a provisional carry-back.
Amounts are non-refundable **credit bases**, in CAD, before multiplication by NT's 5.9% credit rate and the
available-tax limit. There is no monthly age-credit proration for this full-year resident case.

| Effective period | `age.params.maximum` | `age.params.threshold` | `age.params.minimumAge` | `age.params.reductionRate` | `pension.params.maximum` | Published age zero-claim cutoff | NT428 birth-year gate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2019-01-01–2019-12-31 | 7,245 | 37,790 | 65 | 0.15 | 1,000 | 86,090 | Born in 1954 or earlier |
| 2020-01-01–2020-12-31 | 7,382 | 38,508 | 65 | 0.15 | 1,000 | 87,722 | Born in 1955 or earlier |
| 2021-01-01–2021-12-31 | 7,456 | 38,893 | 65 | 0.15 | 1,000 | 88,600 | Born in 1956 or earlier |
| 2022-01-01–2022-12-31 | 7,635 | 39,826 | 65 | 0.15 | 1,000 | 90,726 | Born in 1957 or earlier |
| 2023-01-01–2023-12-31 | 8,116 | 42,335 | 65 | 0.15 | 1,000 | 96,442 | Born in 1958 or earlier |
| 2024-01-01–2024-12-31 | 8,498 | 44,325 | 65 | 0.15 | 1,000 | 100,979 | Born in 1959 or earlier |

Figure locations for **every row**: worksheet p.1, opening line-58080 bullets and calculation lines 1, 3 and 5
give the maximum, threshold, published cutoff and 15% reduction; NT428 line 58080 gives the age gate.
NT428 line 58360 and guide line 58360 give the $1,000 pension cap. The rate is on NT428 p.2, line 31 in
2019 or line 46 in 2020–2024. All six worksheets use the taxpayer's **own federal net income, line 23600**.
They do not use spouse income, household income, gross retirement receipts or taxable income.

Apply the worksheet's calculation:

```text
ageBase = ageAtDecember31 >= 65
  ? max(0, maximum - 0.15 * max(0, ownLine23600 - threshold))
  : 0
pensionBase = min(1000, ownFederalLine31400)
grossCredit = 0.059 * (ageBase + pensionBase)
```

The program IDs `age-net-income` and `federal-pension-capped` represent those sourced calculations.
The guides' pension sections all identify federal line 31400 and the lesser-of-$1,000 rule. Thus NT inherits
the supported federal domestic-receipt eligibility in [FED.md](FED.md): lifetime RPP pensions at any age;
eligible RRIF/LIF and RRSP annuities at 65 or with the qualifying survivor condition; ordinary RRSP withdrawals,
CPP/QPP, OAS and GIS/Allowance are not eligible pension-credit receipts. There is no separate NT pension age
parameter or NT-only claimant election to add.

The published whole-dollar zero cutoffs are not extra YAML parameters. For continuous calculation, the exact
zero is `threshold + maximum / 0.15`; do not replace the 15% reduction with an interpolation to the printed
cutoff. For example, the 2020 exact zero is 87,721⅓ and the 2024 exact zero is 100,978⅓. The 2019 wording says
zero above 86,090; its calculation also gives zero at exactly 86,090. This is not a different program shape.

### Spouse transfer: same method in every year

Every annual NT(S2) p.1 permits unused age and pension amounts to be transferred if the equivalent federal
transfer conditions are met. It uses the donor's territorial amounts, not the federal dollar amounts, and
caps the donor's pension base at $1,000. The existing `transfer: schedule2-unused-base` applies in all six
years; the recipient does not need to be 65 or to receive their own pension. Keep the ordinary eligible-couple
conditions described in [FED.md](FED.md); this is not a transfer between unrelated adults.

| Year | S2 line 6 first-bracket ceiling | Existing NT basic personal amount | Donor prior-credit subtotal on S2 | Official locations |
| --- | ---: | ---: | --- | --- |
| 2019 | 43,137 | 14,811 | Line 7: NT428 lines 58040, 58240, 58280, 58300, 58305 plus NT(S11) line 13 | NT(S2) p.1 lines 6–9; NT428 p.1 line 58040, pp.2–3 lines 44–45 |
| 2020 | 43,957 | 15,093 | Lines 7–10: NT428 line 58040 + line 23 + line 58560 | NT(S2) p.1 lines 6–12; NT428 p.1 lines 8, 23 and 58040 |
| 2021 | 44,396 | 15,243 | Same as 2020 | Same annual form locations as 2020 |
| 2022 | 45,462 | 15,609 | Same as 2020 | Same annual form locations as 2020 |
| 2023 | 48,326 | 16,593 | Same as 2020 | Same annual form locations as 2020 |
| 2024 | 50,597 | 17,373 | Same as 2020 | Same annual form locations as 2020 |

At or below the first-bracket ceiling, S2 starts from donor taxable income (line 26000). Above it, S2 starts
from donor NT bracket tax divided by **5.9%**: NT428 line 45 in 2019, line 8 in 2020–2024. Deduct the prior
subtotal, floor at zero, and subtract that capacity once from the transferable pool; floor the unused result
at zero. For the modeled senior-only pool, that pool is the donor's age plus pension bases. Pension and age
transfers share capacity; do not deduct capacity separately for each.

**2019 presentation difference:** NT428 places non-refundable credits before the bracket-tax calculation;
its S2 lists the individual contribution bases directly. From 2020, NT428 line 23 groups the same CPP/QPP/EI
bases and S2 lists BPA, that subtotal and tuition separately. This is a reordering of the forms, not a changed
senior-transfer formula. The 2019 S2 also repeats the full age amount below its threshold, while later forms
simply copy line 58080. Neither difference needs a new program ID. Tuition and disability pools are outside
this task's modeled senior inputs; the table records their official placement to prevent accidental inclusion
of spouse claims, dividends or incoming transfers in donor capacity.

### Ready-to-paste `seniorCredits` blocks

2019:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7245, threshold: 37790, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2020:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7382, threshold: 38508, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2021:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7456, threshold: 38893, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2022:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 7635, threshold: 39826, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2023:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 8116, threshold: 42335, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

2024:

```yaml
seniorCredits:
  provisionalRules: false
  age:
    program: age-net-income
    params: {minimumAge: 65, maximum: 8498, threshold: 44325, reductionRate: 0.15}
  pension: {program: federal-pension-capped, params: {maximum: 1000}}
  transfer: schedule2-unused-base
```

When implementing, retain each year's existing NT428 and worksheet `sources` and add the corresponding guide
and NT(S2) URLs from the source map. The first-bracket ceilings and BPAs above agree with existing historical
NT YAML; they are dependencies of the existing transfer implementation, not new `seniorCredits` keys.

## #220: provincial seniors' supplement

### SCSB authority, amount and effective period

The **Northwest Territories Senior Citizen Supplementary Benefit (SCSB)** existed throughout 2019–2024.
Reuse the cached [Senior Citizens Benefits Act](../21-provincial-supplements/sources/territories-nt-act.txt),
[Amount of Benefit Regulations](../21-provincial-supplements/sources/territories-nt-regulation.txt) and
[GNWT program page](../21-provincial-supplements/sources/territories-nt-program.txt).
The [official regulation](https://www.justice.gov.nt.ca/en/files/legislation/senior-citizens-benefits/senior-citizens-benefits.r1.pdf)
was checked again: PDF p.1 lists R-067-2017 in force **September 1, 2017**, and p.3, section 1, sets **$196
a month**. Its amendment list has no subsequent rate change. This official effective date predates all six
requested years; the figures are not extrapolated by inflation.

The Act, PDF p.3 (printed p.2), sections 1 and 3(1)–(2), supplies the eligibility and monthly calculation:
qualifying federal GIS or spouse's Allowance must be received in NT and not elsewhere; the person must have
made their home and be ordinarily resident in NT. Each qualifying receipt month can generate one flat
territorial payment. There is no separate territorial dollar-income threshold, reduction rate, spouse-income
allocation or age-65-only gate. A qualifying 60–64 spouse's Allowance recipient can receive it. Two eligible
adults each receive their own flat payment; it is not one payment per household.

GNWT's official annual reports independently confirm continued operation and the unchanged rate:

- [2022–2023 report](../2023/sources/196-nt-scsb-annual-2022-23.txt), PDF/printed p.21, “Senior Citizen
  Supplementary Benefit” and Table 7: $196 monthly; GIS or Spousal Allowance; historical caseload/expenditure
  rows for 2018–2019 through 2022–2023.
- [2024–2025 report](../2024/sources/196-nt-scsb-annual-2024-25.txt), PDF p.21 (printed p.18), “NWT Senior
  Citizen Supplementary Benefit” and Table 10: $196 monthly and the same qualifying federal benefits;
  historical rows for 2020–2021 through 2024–2025. These are fiscal-year operation checks, not inputs for
  calculating an individual's calendar-year payment.

| Effective calendar period | `program` | `params.monthly` | `reporting.kind` | `reporting.exemptThrough` | Full-year payment per eligible adult |
| --- | --- | ---: | --- | ---: | ---: |
| 2019-01-01–2019-12-31 | `territorial-senior-supplement` | 196 | `t5007` | 0 | 2,352 |
| 2020-01-01–2020-12-31 | `territorial-senior-supplement` | 196 | `t5007` | 0 | 2,352 |
| 2021-01-01–2021-12-31 | `territorial-senior-supplement` | 196 | `t5007` | 0 | 2,352 |
| 2022-01-01–2022-12-31 | `territorial-senior-supplement` | 196 | `t5007` | 0 | 2,352 |
| 2023-01-01–2023-12-31 | `territorial-senior-supplement` | 196 | `t5007` | 0 | 2,352 |
| 2024-01-01–2024-12-31 | `territorial-senior-supplement` | 196 | `t5007` | 0 | 2,352 |

Rate/effective-date location for every row: regulation p.1 commencement and p.3 section 1; monthly claimant
rule: Act p.3 section 3. Reporting locations and the meaning of zero are below. The name in the YAML is the
program name used by GNWT and the existing 2025 data, with no effect on the formula.

### Reporting and income definition

The cached GNWT program page, “Overview,” explicitly identifies T5007 reporting and says benefits are
non-taxable but reportable. Its $500 rule concerns **issuing the slip**, not an exclusion from recipient
income. The same distinction is visible in the official
[2019 T5007 issuer guide](../2019/sources/196-on-t5007-guide.txt), p.6, Chapters 3–4: means/needs/income-tested
social assistance is reportable; a series totaling $500 or less is exempt from the issuer's information
return. That issuer rule does not amend the recipient income inclusion in
[Income Tax Act paragraph 56(1)(u)](../21-provincial-supplements/sources/territories-phase2-income-tax-act-56.txt),
“Social assistance payments.” Consequently `exemptThrough: 0` represents reporting every positive classified
SCSB payment under the existing implementation. It is a legal-rule mapping, not an estimated dollar value.
Do not substitute `500` or make a one- or two-month SCSB receipt disappear from net income.

For calendar-year return handling, reuse CRA's
[2019 guide, line 14500](../2019/sources/196-ab-social-assistance-reporting.txt), PDF p.24,
[2024 guide, line 14500](../2024/sources/196-ab-social-assistance-reporting.txt), PDF p.18, and
[recipient instructions](../21-provincial-supplements/sources/mbqc-phase2-federal-social-assistance.txt)
(expressly covering 2024 and earlier),
“Who needs to report” / “How to report.” Social assistance enters line 14500 and net income; an equal
line-25000 deduction removes it from taxable income. For co-resident spouses, compare net incomes before
social assistance, childcare deductions and social-benefit repayments; the higher-income spouse reports the
payments, with equal incomes leaving reporting with the named recipient. Cash entitlement stays with each
SCSB recipient. This can affect the age-credit income test and unused transfers even though it is not taxable
or eligible pension income.

**Entitlement income is separate:** the territorial program has no independent income definition to encode.
Use the federal GIS/spouse's Allowance entitlement **for each month**. Federal benefit-year reassessments
and federal income exclusions can change the qualifying months without changing NT's $196. Preserve the
2025 implementation's explicit current-year-income proxy for historical federal assessment income; it is an
existing modeling assumption, not proof of an individual's actual past eligibility. Historical federal GIS/
Allowance rules are a dependency of #220, researched separately; do not carry 2025 federal cutoffs backward.

### Ready-to-paste `seniorSupplements` block

Paste this same block into **each of 2019, 2020, 2021, 2022, 2023 and 2024**. It has the exact 2025 key
structure; no year needs an omitted program, alternate rate period or new program ID.

```yaml
# Current income proxies historical federal assessment income; ordinary NT residence assumed.
seniorSupplements:
  - program: territorial-senior-supplement
    name: Northwest Territories Senior Citizen Supplementary Benefit
    params:
      monthly: 196
    reporting:
      kind: t5007
      exemptThrough: 0
```

Use the Act, regulation and GNWT program-page URLs in each implementing year's `sources`, retaining the
explicit income-proxy comment. The existing cached sources can be referenced across years without duplicating
identical extracts. No `estimated: true` flag is needed for the published monthly rate or reporting rule.

### Neighboring-program changes are not SCSB formula changes

- **2020:** GNWT's [COVID backgrounder](../2020/sources/196-nt-covid-programs.txt), pp.1 and 3, assigns the
  $500 single / $1,000 family emergency payment to **March 2020 Income Assistance clients**. It describes
  SCSB separately as combined with federal payments. Do not add these amounts to every GIS recipient's SCSB.
- **2024:** the [2024–2025 report](../2024/sources/196-nt-scsb-annual-2024-25.txt), PDF p.4 (printed p.1),
  dates the separate Income Assistance for Seniors and Persons with Disabilities program to **July 2024**.
  SCSB remains the separate $196 program on PDF p.21. The new IA program is not an election or mid-year
  version of `territorial-senior-supplement`.
- Senior Home Heating Subsidy and property-tax relief remain outside the SCSB block, as in #21's NT scope.
  Modeling those programs would need their own eligibility, expense and residence inputs; adding an SCSB
  amount cannot represent them.

## Continuity, independent arithmetic and implementation questions

### 2024 to 2025 continuity

The 2024 final worksheet gives maximum **8,498** and threshold **44,325**. The final
[2025 worksheet](../138-senior-credit-rules/sources/nt-worksheet-2025.txt), p.1 line 58080, gives **8,727**
and **45,522**, exactly matching [2025 NT data](../../../data/years/2025/provinces/NT.yaml). The increases
are 229 and 1,197. Both years use minimum age 65 and a 15% taper. The
[2025 NT428](../138-senior-credit-rules/sources/nt-428-2025.txt) retains the $1,000 pension cap and 5.9%
credit rate; [2025 NT(S2)](../138-senior-credit-rules/sources/nt-s2-2025.txt) retains the same unused-base
method. The $196 monthly SCSB and `t5007` / zero recipient exemption also agree with 2025. Do not use the
2025 age amounts or first bracket for earlier years.

### Independent calculation checks for the later implementation

These are paper-form arithmetic from the published inputs, independent of the engine and its snapshots.
They are examples for new correctness/golden cases, not authorization to change existing baselines.

| Year | Age base at own net income `threshold + 1,000` | Maximum age credit before tax-capacity limit | Unused senior base for the donor below | Recipient gross credit on that transfer |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 7,095 | 427.455 | 3,056 | 180.304 |
| 2020 | 7,232 | 435.538 | 3,475 | 205.025 |
| 2021 | 7,306 | 439.904 | 3,699 | 218.241 |
| 2022 | 7,485 | 450.465 | 4,244 | 250.396 |
| 2023 | 7,966 | 478.844 | 5,709 | 336.831 |
| 2024 | 8,348 | 501.382 | 6,871 | 405.389 |

For the transfer columns, the donor is 65+, has net and taxable income of 20,000 including at least 1,000
eligible pension income, and has no contribution, tuition, disability or other prior-credit bases. Assume an
eligible spouse with enough NT tax to use the transfer. At this income, age is untapered and S2 line 6 is
20,000. Thus `unused = ageMaximum + 1000 - (20000 - BPA)` and recipient relief before rounding is
`unused × 0.059`. For example, 2024 gives `8498 + 1000 - (20000 - 17373) = 6871` and `6871 × .059 = 405.389`.
These isolated credit calculations assume no reportable assistance; add separate combined SCSB cases.

For every year, the pension cap gives at most `1000 × .059 = 59` of own pension credit. An eligible 600
receipt gives 35.40 before tax-capacity limits. At age 64 there is no own age amount; turning 65 by year-end
opens the full annual age calculation. Under-65 pension eligibility still follows federal receipt type.

For every year, twelve qualifying SCSB months give `12 × 196 = 2352`; two qualifying adults give 4704.
One qualifying month gives 196; two give 392; three give 588. All remain recipient-reportable under the rule
above, even though one or two months do not cross the issuer's $500 slip threshold. Zero qualifying federal
months gives zero SCSB. A tiny positive federal monthly entitlement gives the full 196 for that month.

Implementation cases should cover age 64/65, threshold/taper/exact zero, pension below/at/above cap, both spouse
transfer directions and zero/partial/full donor capacity, both first-bracket branches, contribution bases,
zero versus positive monthly federal entitlement, one/two eligible recipients, a 60–64 Allowance spouse,
and reporting attribution (including ties). Source expectations independently and preserve unrelated baselines.

### Estimates, gaps and questions

- **Estimates:** none among the requested NT input values. Annualized payments and example credit amounts
  are transparent arithmetic, not estimated parameters. The existing historical-income proxy remains explicit.
- **Unpublished or missing numeric inputs:** none for the modeled age, pension, transfer and SCSB rules.
  Year-specific NT administrative slip notices were not located; historical reporting uses the statutory
  recipient rule, CRA instructions and the GNWT program's explicit T5007 classification, not an inferred
  exemption based on missing slips.
- **Rule-shape differences by year:** none requiring a new program ID within the existing scope. The 2019
  form reordering and the separate 2020/July-2024 IA changes are explained above.
- **Open question carried from #21:** the Act uses the older term “spouse's allowance,” and the program
  pages checked do not expressly resolve **Allowance for the Survivor**. Existing GIS/Allowance coverage
  excludes that survivor extension. Obtain an explicit administrative or legislative interpretation before
  claiming it; this is not evidence that the rule began or changed in one of these years.
- **Implementation dependency:** historical federal GIS/Allowance entitlement and reporting interactions
  must be enabled and verified alongside #220. This research PR alone does not expand supported app years.
