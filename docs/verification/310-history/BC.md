# #310 research: BC seniors' property tax relief, 2019–2024

Research only, checked 2026-11-28. Data class; collector attribution: Codex Sol (`gpt-6.1-sol`), `xhigh`.
No production data, formulas, tests or golden expectations change.

## Implementation finding

The **home owner grant and low-income grant supplement existed in every year 2019–2024**. Both are grants:
the first reduces the current year's property tax; the second restores an assessment-driven grant reduction.
Property tax deferment also existed throughout, but is a repayable loan and receives **no relief YAML**.
There is no missing-program year for either of the two BC `propertyRelief` entries.

For the ordinary resident-owner household represented by the 2025 design, the amount formulas are unchanged.
Only `valueThreshold` changes: **1,650,000; 1,525,000; 1,625,000; 1,975,000; 2,125,000; 2,150,000**, respectively.
All other parameters read by the two handlers retain the published 2025 values. These changes are data.

**Do not infer that every legal eligibility rule was identical.** The important exception is the 2021 spouse
transition: the amending Act permits either the former or amended spouse definition for a **2021 grant**.
It preserves the former definition for a 2020 grant. There is also a 2024 treaty-land applicability change.
Neither distinction has an input or parameter in the existing 2025 calculation. The eligibility section below
gives precise limits and proposed program ids if the implementer adds those paths.

The 2025 YAML has not landed in this checkout: #232 is open. The blocks below use the exact two-entry key
structure in `data/years/2026/provinces/BC.yaml`, which implements the
[2025 specification](../22-property-tax-relief.md#bc-ordinary-grant-senior-replacement-and-restoration)
and shared accounting.
Reconcile with #232's final branch before implementation.

## Evidence files and dating

All sources are official. New extracts were made with `npm run fetch-source`; each has its URL, retrieval date
and original-file SHA-256, with an index row in its year's `sources/INDEX.md`. Existing caches were checked first.
PDF page numbers below count from the first PDF sheet, including covers. The PDF metadata modification date
is the publisher's file-generation date; **the consolidation's stated effective interval determines the law**.
HTML point-in-time histories show text **before** each listed amendment; the consolidated PDFs show the law
**from** the date in their title. They must not be interchanged.

| Key | Cached source and useful location |
| --- | --- |
| A-old | [Act amendment history](../2019/sources/310-bc-hog-act-history.txt): s.1 definitions and s.2 text before July 15, 2021; Schedules 1–4 before their July 2021 re-enactment; s.6.1 before April 25, 2024. |
| A22 | [Act at December 1, 2022](../2022/sources/310-bc-hog-act.txt): ss.1, 2, 6.1, 7.2, 18.1 and Schedules 1–4. |
| A-current | [Existing Act cache](../22-property-tax-relief/sources/bc-hog-act.txt): unchanged ss.2 and 18.1/Schedules; s.1.2 for the 2024 applicability change. Read with A-old's amendment dates. |
| R-history | [Regulation amendment history](../2019/sources/310-bc-hog-regulation-history.txt): effective-date index; former s.8 and current s.22; ss.11, 16–18 last changed in 2012. |
| R19 | [Regulation, January 1, 2018–December 31, 2019](../2019/sources/310-bc-hog-regulation.txt): s.8 PDF p.9; ss.9–11 pp.10–14; ss.16–17 p.16; s.18 p.19. |
| R20 | [Regulation for 2020](../2020/sources/310-bc-hog-regulation.txt): same section/page locations as R19. |
| R21a | [Regulation, January 1–February 14, 2021](../2021/sources/310-bc-hog-regulation-january.txt): s.8 p.9; ss.9–11 pp.10–14; ss.16–17 p.16; s.18 p.19. |
| R21b | [Regulation, February 15–July 14, 2021](../2021/sources/310-bc-hog-regulation-february.txt): s.8 p.9; ss.9–11 pp.12–16; ss.16–17 p.18; s.18 p.21. |
| R21c | [Regulation, July 15–December 31, 2021](../2021/sources/310-bc-hog-regulation-july.txt): ss.9–11 pp.9–14; ss.16–17 p.16; ss.18 and 22 p.19. |
| R22 | [Regulation for 2022](../2022/sources/310-bc-hog-regulation.txt): ss.9–11 pp.9–14; ss.16–17 p.16; ss.18 and 22 p.19. |
| R23 | [Regulation, January 1–May 14, 2023](../2023/sources/310-bc-hog-regulation.txt): same section/page locations as R22. The May 15 addition of s.26 concerns information sharing; R-history establishes no later change to these parameters in 2023. |
| R24 | [Regulation at December 31, 2024](../2024/sources/310-bc-hog-regulation.txt): ss.9–11, 16–18 and 22, by section heading. Its June 28 amendment concerns health-professional definitions, not these senior parameters. |
| T21 | [2021 amending Act, final third-reading text](../2021/sources/310-bc-hog-amendment-act.txt): ss.2(w), 40 and **43**. [B.C. Reg. 197/2021](../2021/sources/310-bc-hog-july-amendment.txt), opening order, brings ss.1–25 and 27–57 of SBC 2021 c.4 into force July 15, 2021. |
| F65 | [Existing FIN 65 cache, revision June 12, 2023](../22-property-tax-relief/sources/bc-fin65.txt): PDF p.1 qualifications; p.2 Part C lines 1–11 and prior-year example. Corroborates, rather than replaces, historical regulations. |

## Existence and annual threshold

Each threshold applies to the **whole named calendar/property-tax year**, January 1 through December 31.
Retroactive regulation deposits do not create two annual thresholds or require proration.
The year-specific releases also establish the grant's operation and distinguish the deferral program.

| Year | `valueThreshold` | Legal location and effective date | Dated official program page and figure location |
| --- | ---: | --- | --- |
| 2019 | 1650000 | R19 s.8, PDF p.9; B.C. Reg. 76/2018 effective January 1, 2018, continuing through December 31, 2019. | [2020 bulletin](../2020/sources/310-bc-hog-release.txt), January 3, 2020, second paragraph explicitly gives the 2019 threshold as $1.65 million. R19 ss.10, 16–18 establish the supplement in 2019. |
| 2020 | 1525000 | R20 s.8, PDF p.9; B.C. Reg. 70/2020 effective January 1, 2020, retroactive from March 30. | [2020 bulletin](../2020/sources/310-bc-hog-release.txt), opening paragraph, grant-amount bullets and paragraph on the supplement. |
| 2021 | 1625000 | R21a/R21b s.8, PDF p.9; B.C. Reg. 17/2021 effective January 1, retroactive from January 28. R21c s.22, p.19 re-enacts the same amount July 15. | [2021 bulletin](../2021/sources/310-bc-hog-release.txt), January 5, opening paragraph, two regional amount lists, and paragraph describing the supplement. |
| 2022 | 1975000 | R22 s.22, PDF p.19; B.C. Reg. 93/2022 effective January 1, 2022. | [2022 bulletin](../2022/sources/310-bc-hog-release.txt), January 5, opening three paragraphs and low-income supplement paragraph. |
| 2023 | 2125000 | R23 s.22, PDF p.19; B.C. Reg. 77/2023 effective January 1, retroactive from March 20. | [2023 bulletin](../2023/sources/310-bc-hog-release.txt), January 3, opening paragraph and next two regional-amount paragraphs. Supplement existence continues under R23 ss.10, 16–18. |
| 2024 | 2150000 | R24 s.22; B.C. Reg. 29/2024 effective January 1, retroactive from February 26. | [2024 bulletin](../2024/sources/310-bc-hog-release.txt), January 2, opening three paragraphs and Quick Facts phase-out figures. Supplement continues under R24 ss.10, 16–18. |

### Every other parameter read by the home owner grant

The following values apply in **each of 2019, 2020, 2021, 2022, 2023 and 2024**, effective for the entire year.
A-old establishes the earlier text; A22 and the amendment histories establish continuation to 2024.
The 2021 schedule re-enactment changes terminology from current-year taxes to property taxes, preserving amounts.

| Exact YAML parameter | Value in every year | Source section / figure location |
| --- | ---: | --- |
| `seniorAge` | 65 | A-old and A22 s.2(2)(a), age reached during the tax year; northern/rural s.2(2.1) adopts the same condition. |
| `standard.ordinary` | 570 | A-old and A22 Schedule 1, full-grant row: tax at least $920. |
| `standard.senior` | 845 | A-old and A22 Schedule 2, full-grant row: tax at least $945. This replaces Schedule 1. |
| `northernRural.ordinary` | 770 | A-old and A22 Schedule 3, full-grant row: tax at least $1,120. |
| `northernRural.senior` | 1045 | A-old and A22 Schedule 4, full-grant row: tax at least $1,145. This replaces Schedule 3. |
| `minimumRemaining.ordinary` | 350 | A-old and A22 Schedules 1 and 3, lower-tax row: tax less $350. |
| `minimumRemaining.senior` | 100 | A-old and A22 Schedules 2 and 4, lower-tax row: tax less $100. |
| `reductionPerThousand` | 5 | A-old and A22 s.2(3), rate per $1,000 above the threshold. No whole-thousand ceiling is specified. |

`standard` means Metro Vancouver, Capital and Fraser Valley regional districts; `northernRural` is outside
those boundaries (Act s.1 definition of northern and rural area). The Greater Vancouver name was updated to
Metro Vancouver in May 2018, before this task's first year. Do not backdate the **2027** rural-grant abolition.

The grant is one entitlement per eligible residence, not one award per senior. Citizenship/permanent residence,
ordinary BC residence and principal-residence occupancy are required by s.2(1). The applicant must qualify as an
owner or under a statutory eligible-occupant/deceased-owner route; a senior merely living in the household is
not by itself an ownership qualification. Those legal routes predate the back-fill (A-old ss.2, 3–7).

For gross eligible tax `T`, assessed/partitioned value `V`, annual threshold `H`, applicable cap `C` and floor `F`:

```text
schedule = min(C, max(0, T - F))
reduction = min(schedule, 5 * max(0, V - H) / 1000)
home owner grant = schedule - reduction
```

Apply the schedule **before** the value reduction. The assessment is the net taxable residential value for
school purposes, including the Act's partitioning for multiple residences, not an assumed market sale value.
The eligible tax excludes arrears, penalties, interest and school referendum taxes; see A-old s.1 definition
of current year taxes and A22 s.1 definition of property taxes. The existing app assumes an eligible gross levy.

### Every parameter read by the low-income grant supplement

These values also apply throughout **each of the six years**. Use R19/R20/R21a/R21b/R21c/R22/R23/R24 at the
sections and pages in the source table. R-history records no amendment to ss.11 or 16–18 after January 1, 2012.
The post-2011 clauses expressly govern all six years; the older $28,000/$30,000 bands are inapplicable.

| Exact YAML parameter | Value in every year | Source section / quote or figure location |
| --- | ---: | --- |
| `seniorAge` | 65 | Act s.2(2)(a), read with ss.2(8)–(10); regulation s.11(2)(b), (3)(c)–(d) for the age deductions. |
| `fullIncomeLimit` | 30000 | Regulation s.16(1)(b): post-2011 adjusted income at most $30,000; s.16(2) restores the reduction. |
| `halfIncomeLimit` | 32000 | Regulation s.17(1)(b): post-2011 adjusted income over $30,000 and at most $32,000. |
| `halfShare` | 0.5 | Regulation s.17(2)(a)–(b), one half of the relevant reduction. This is a step, not a linear taper. |
| `minimumPayable` | 25 | Regulation s.18: a supplement less than $25 is not payable. Exactly $25 qualifies. |
| `deductions.partner` | 3000 | Regulation s.11(3)(b), deduction for a shared-income partner. |
| `deductions.perSenior` | 3000 | Regulation s.11(2)(b), (3)(c) and (d), for each qualifying person aged 65 during the relief year. |
| `deductions.perChild` | 3000 | Regulation s.11(2)(c)(i), (3)(e)(i), before the statutory child-care offset. |

The supplement restores **only the actual high-assessment reduction** of the additional/senior schedule,
never a second full grant where no reduction occurred (Act s.2(8)–(9), regulation ss.16–17).
It requires a separate application and is paid separately; the current official
[program-page cache](../22-property-tax-relief/sources/bc-low-income.txt), supplement amount and application
sections, describes cheque payment. No historical rule was found converting it to a second on-notice grant.
Preserve the shared engine's separate program and zero-reflected-supplement convention.

Actual income is **previous-calendar-year federal net income**, floored separately at zero for each person
(regulation s.9 definitions of net income and previous tax year). Thus 2019 uses 2018 income, through 2024 using
2023 income. Add a shared-income partner's net income if applicable, then apply s.11 deductions. Section 9
requires the person to be the applicant's spouse both at application and at some time during the relief year.
This is more specific than counting every adult, or automatically using the previous December 31 family status.

The legal child deduction is $3,000 **less half the previous year's deductible child-care expense**, with the
reduction capped at $3,000 per child. Section 11 also deducts the specified net UCCB inclusion and $3,000 per
person for whom the relevant disability credit was claimed. Dependent children must satisfy s.9's under-19,
residence and support tests. The existing engine omits these special adjustments and proxies child eligibility.
F65 Part C confirms the income floors and deductions; its worked timing example uses 2019 income for 2020 relief.

## Eligibility differences and program-id decision

| Year | Difference from 2025 | Implementation consequence |
| --- | --- | --- |
| 2019 | Former legal spouse definition; pre-2024 treaty-land rule. Grant/supplement amount formulas unchanged. | Annual threshold is data. Existing ids reproduce 2025's ordinary-household approximation; exact historical spouse/land eligibility needs the separate paths below. |
| 2020 | Same former spouse rule; T21 s.43(1) expressly preserves it for a grant for 2020, including a later application. | No amount-formula id change. Do not apply the modern separation rule simply because the application was filed after July 15, 2021. |
| 2021 | Provincial administration replaces municipal applications. February 15 interim provisions, followed by July 15 re-enactment; threshold moves s.8 to s.22 unchanged. **T21 s.43(2) permits either spouse definition for a grant for 2021.** | Administrative transfer and section renumbering need no new amount id. The alternative spouse eligibility cannot be represented by changing a threshold or prorating grants at July 15. A full claimant implementation needs a transition id. |
| 2022 | Modern spouse definition; ordinary calculation and supplement unchanged. | Threshold is data; no new amount id. |
| 2023 | Same; May 15 information-sharing amendment does not change entitlement parameters. | Threshold is data; no new amount id. Ordinary renter credit begins separately in 2023. |
| 2024 | April 25 replaces former s.6.1 with s.1.2, excluding treaty lands generally and Nisga'a Lands. June 28 health-professional amendment concerns disability certification. | No change to the researched senior amount arithmetic. Exact treaty-land coverage is a distinct eligibility path, absent from current inputs. |

**Spouse detail.** Before July 15, 2021, Act s.1 treated married people or qualifying two-year marriage-like
partners as spouses; its separation exclusion referred to married spouses living apart with a written
separation agreement or a court order. The amended definition excludes persons living separate and apart for
at least **90 days because of relationship breakdown**, or subject to a court order recognizing separation.
Both definitions retain the two-year common-law qualification. See A-old s.1 before the 2021 amendment,
T21 s.2(w), and A22 s.1.

T21 s.43 is a **tax-year transition**, not just a switch based on application date: 2020 grants retain the old
definition and 2021 grants permit either. Section 43 says **grant**, not supplement; do not assume its alternative
definitions automatically extend to the separately defined low-income supplement. The cached legal text does
not explain administration of that edge case. The standard continuing couple/single cases have identical results.

If full claimant fidelity is added, reserve **`bc-home-owner-grant-legacy-spouse`** for the former definition and
**`bc-home-owner-grant-spouse-transition`** for the 2021 alternative. A supplement needing the former spouse test
would need **`bc-low-income-grant-supplement-legacy-spouse`**. These are proposed ids, **not existing schema ids**.
They require claimant/ownership, relationship history, separation/order facts and an explicit treatment of the
2021 alternative; existing `ctx.couple` cannot recover those facts. Keep one grant entitlement and one ledger id
per bill: do not run both alternatives as independently additive grants. No engine year checks.

**Land detail.** Former s.6.1 excluded an owner's interest in lands of a *taxing* treaty first nation and in
Nisga'a Lands. Since April 25, 2024, s.1.2 says the Act does not apply to treaty lands of a treaty first nation
or Nisga'a Lands. See A-old's s.6.1 repeal and s.1.2 commencement entries, and A-current s.1.2.
If that distinction is modelled, proposed **`bc-home-owner-grant-legacy-treaty-eligibility`** and corresponding
**`bc-low-income-grant-supplement-legacy-treaty-eligibility`** need land jurisdiction/status facts. It cannot be
encoded in the existing amount parameters. There is no basis to prorate a standard BC grant on April 25.

The blocks below therefore cover the **same ordinary household scope as 2025**, with the existing input proxies.
They do not silently implement the legacy/transition eligibility branches. Decide that coverage explicitly in
the implementation PR; an unchanged formula alone does not establish complete historical claimant coverage.

## Ready-to-paste propertyRelief blocks

All numeric parameters are officially stated; **none is an estimated historical amount**. The program-level
`estimated: true` flags below preserve the established model's input approximations: entered market/home value
stands in for assessed value; any represented senior selects the owner schedule; current net income stands in
for previous-year net income; child-care, UCCB and disability adjustments are omitted. These proxies are not
published tax parameters. Their derivation is exactly the stated substitution, with no interpolation or indexing.
Retain that distinction when describing estimates in the implementation PR.

Paste the appropriate block into its year's BC file. Merge source entries into the existing root `sources` list;
do not replace unrelated sources or create a second root list. The grant **must precede** the supplement.

### 2019

```yaml
propertyRelief:
  - name: B.C. home owner grant
    program: bc-home-owner-grant
    scope: provincial
    estimated: true   # home value proxies assessed value; any represented senior selects the owner schedule
    params:
      seniorAge: 65
      standard: {ordinary: 570, senior: 845}
      northernRural: {ordinary: 770, senior: 1045}
      minimumRemaining: {ordinary: 350, senior: 100}
      valueThreshold: 1650000   # R19 s.8, PDF p.9; effective throughout 2019
      reductionPerThousand: 5
  - name: B.C. low-income grant supplement
    program: bc-low-income-grant-supplement
    scope: provincial
    estimated: true   # current net income proxies 2018 income; special statutory deductions omitted (see note)
    params:
      seniorAge: 65
      fullIncomeLimit: 30000
      halfIncomeLimit: 32000
      halfShare: 0.5
      minimumPayable: 25
      deductions: {partner: 3000, perSenior: 3000, perChild: 3000}
```

### 2020

```yaml
propertyRelief:
  - name: B.C. home owner grant
    program: bc-home-owner-grant
    scope: provincial
    estimated: true   # home value proxies assessed value; any represented senior selects the owner schedule
    params:
      seniorAge: 65
      standard: {ordinary: 570, senior: 845}
      northernRural: {ordinary: 770, senior: 1045}
      minimumRemaining: {ordinary: 350, senior: 100}
      valueThreshold: 1525000   # R20 s.8, PDF p.9; effective January 1, 2020
      reductionPerThousand: 5
  - name: B.C. low-income grant supplement
    program: bc-low-income-grant-supplement
    scope: provincial
    estimated: true   # current net income proxies 2019 income; special statutory deductions omitted (see note)
    params:
      seniorAge: 65
      fullIncomeLimit: 30000
      halfIncomeLimit: 32000
      halfShare: 0.5
      minimumPayable: 25
      deductions: {partner: 3000, perSenior: 3000, perChild: 3000}
```

### 2021

```yaml
propertyRelief:
  - name: B.C. home owner grant
    program: bc-home-owner-grant
    scope: provincial
    estimated: true   # ordinary-household approximation; see note for the 2021 spouse transition
    params:
      seniorAge: 65
      standard: {ordinary: 570, senior: 845}
      northernRural: {ordinary: 770, senior: 1045}
      minimumRemaining: {ordinary: 350, senior: 100}
      valueThreshold: 1625000   # R21a/R21b s.8 and R21c s.22; unchanged across July 15
      reductionPerThousand: 5
  - name: B.C. low-income grant supplement
    program: bc-low-income-grant-supplement
    scope: provincial
    estimated: true   # current net income proxies 2020 income; special statutory deductions omitted (see note)
    params:
      seniorAge: 65
      fullIncomeLimit: 30000
      halfIncomeLimit: 32000
      halfShare: 0.5
      minimumPayable: 25
      deductions: {partner: 3000, perSenior: 3000, perChild: 3000}
```

### 2022

```yaml
propertyRelief:
  - name: B.C. home owner grant
    program: bc-home-owner-grant
    scope: provincial
    estimated: true   # home value proxies assessed value; any represented senior selects the owner schedule
    params:
      seniorAge: 65
      standard: {ordinary: 570, senior: 845}
      northernRural: {ordinary: 770, senior: 1045}
      minimumRemaining: {ordinary: 350, senior: 100}
      valueThreshold: 1975000   # R22 s.22, PDF p.19; effective January 1, 2022
      reductionPerThousand: 5
  - name: B.C. low-income grant supplement
    program: bc-low-income-grant-supplement
    scope: provincial
    estimated: true   # current net income proxies 2021 income; special statutory deductions omitted (see note)
    params:
      seniorAge: 65
      fullIncomeLimit: 30000
      halfIncomeLimit: 32000
      halfShare: 0.5
      minimumPayable: 25
      deductions: {partner: 3000, perSenior: 3000, perChild: 3000}
```

### 2023

```yaml
propertyRelief:
  - name: B.C. home owner grant
    program: bc-home-owner-grant
    scope: provincial
    estimated: true   # home value proxies assessed value; any represented senior selects the owner schedule
    params:
      seniorAge: 65
      standard: {ordinary: 570, senior: 845}
      northernRural: {ordinary: 770, senior: 1045}
      minimumRemaining: {ordinary: 350, senior: 100}
      valueThreshold: 2125000   # R23 s.22, PDF p.19; effective January 1, 2023
      reductionPerThousand: 5
  - name: B.C. low-income grant supplement
    program: bc-low-income-grant-supplement
    scope: provincial
    estimated: true   # current net income proxies 2022 income; special statutory deductions omitted (see note)
    params:
      seniorAge: 65
      fullIncomeLimit: 30000
      halfIncomeLimit: 32000
      halfShare: 0.5
      minimumPayable: 25
      deductions: {partner: 3000, perSenior: 3000, perChild: 3000}
```

### 2024

```yaml
propertyRelief:
  - name: B.C. home owner grant
    program: bc-home-owner-grant
    scope: provincial
    estimated: true   # home value proxies assessed value; any represented senior selects the owner schedule
    params:
      seniorAge: 65
      standard: {ordinary: 570, senior: 845}
      northernRural: {ordinary: 770, senior: 1045}
      minimumRemaining: {ordinary: 350, senior: 100}
      valueThreshold: 2150000   # R24 s.22; effective January 1, 2024
      reductionPerThousand: 5
  - name: B.C. low-income grant supplement
    program: bc-low-income-grant-supplement
    scope: provincial
    estimated: true   # current net income proxies 2023 income; special statutory deductions omitted (see note)
    params:
      seniorAge: 65
      fullIncomeLimit: 30000
      halfIncomeLimit: 32000
      halfShare: 0.5
      minimumPayable: 25
      deductions: {partner: 3000, perSenior: 3000, perChild: 3000}
```

For each year's root source list, use the official URL recorded in its regulation cache and bulletin, plus
the Act/history. Suitable shared entries are:

```yaml
  - label: B.C. Home Owner Grant Act, section 2 and Schedules 1-4
    url: https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96194_01
  - label: B.C. Home Owner Grant Act, historical amendments and effective dates
    url: https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96194_pit
```

Use the dated **R19/R20/R21/R22/R23/R24 URL** for supplement ss.9–18 as well as the threshold; the live regulation
alone would now show the wrong annual threshold. Include T21 and its commencement order when documenting 2021.

## 2024–2025 continuity and independent checks

The [January 2, 2025 bulletin](../2024/sources/310-bc-hog-2025-continuity.txt), threshold paragraph, explicitly
increases the threshold by $25,000 to $2,175,000. R-history s.22 before the January 1, 2026 amendment confirms
that amount; its previous entry gives $2,150,000 for 2024. This agrees with the 2025 specification in #22.
The 2025 change is effective January 1 (B.C. Reg. 31/2025, retroactive from March 3).
The existing [2026 release cache](../22-property-tax-relief/sources/bc-2026-release.txt) confirms the preceding
2025 threshold and unchanged regional grant amounts. No supplement parameter changes between 2024 and 2025
appear in the regulation history. In particular, do not copy the **2026** $2,075,000 threshold into 2025 or 2024.

These are independent applications of the published schedules, not engine snapshots or replacement goldens:

- Every researched year, eligible gross tax $4,000 and value at its annual threshold: standard ordinary $570,
  standard senior $845; northern/rural ordinary $770, senior $1,045. The supplement is $0 without a reduction.
- Every year, standard senior, tax $600 and value $20,000 above that year's threshold: schedule $500,
  reduction $100, grant $400. Ordinary schedule $250 less the same reduction gives $150.
- Every year, standard senior, tax $4,000 and value $200,000 above threshold: reduction exhausts $845.
  Adjusted income $30,000 restores $845; $30,001 or $32,000 restores $422.50; $32,001 restores $0.
  For a single senior with no other adjustments, these correspond to prior-year net incomes
  $33,000, $33,001, $35,000 and $35,001 after the official $3,000 age deduction.
- At full-share eligibility, value $4,999 above threshold produces a $24.995 supplement, below the $25 minimum;
  $5,000 produces $25. At half-share eligibility, the corresponding excess-value boundary is $10,000.
  Filing/payment rounding is not independently specified here; test the statutory comparison before rounding.
- At value $2,200,000 and tax $4,000, standard senior reduction is $250 in 2024 and $125 in 2025:
  grants $595/$720. Full-share supplements $250/$125 restore the same $845 total; half-share supplements
  $125/$62.50 give combined relief $720/$782.50. This isolates the $25,000 continuity change.
- The 2024 bulletin's full-bill zero endpoints independently match `threshold + cap / 0.005`:
  standard ordinary $2,264,000, standard senior $2,319,000, rural ordinary $2,304,000, rural senior $2,359,000.

## Adjacent programs, estimates and remaining questions

The [dated deferment publication](../2019/sources/310-bc-deferment.txt), May 17, 2018, calls deferment a low-interest
loan and describes its age-55/survivor/disability route. Each later annual bulletin continues to offer deferral;
the 2020 bulletin also links the low-income supplement separately. A financed bill is still debt, so there is
no additional tax forgiven and no `propertyRelief` entry for deferment. Its changing interest terms are outside
the grant handlers' parameters and this back-fill's amount calculation.

The [already cached renter-credit page](../2023/sources/provincial-bc-renter.txt), opening and eligibility sections,
dates the ordinary refundable renter credit to **2023**, with no senior amount schedule. No such credit for
2019–2022 should be invented. Preserve the existing 2023–2024 renter credit once, outside `propertyRelief`.
SAFER is a housing allowance assigned to #216 by the #22 scope decision, not another property-tax grant.
The Act's distinct veterans supplement is an eligibility-based veterans program, not a universal age-65 award;
its additional rules are outside the two 2025 handlers researched here. Do not silently treat it as an extra
senior entitlement or as part of the low-income restoration formula.

**Unestimated parameters:** every numeric parameter read by the two existing handlers was sourced officially
for every year. No secondary source, interpolation, guessed indexation or unsourced annual amount was needed.
The only `estimated: true` flags are the inherited household-input proxies explained above.

**Implementation questions:** confirm that #310 retains 2025's ordinary-household coverage and documented
claimant proxies, or add the proposed legacy/transition eligibility paths with explicit inputs and tests.
In particular, resolve administration of the 2021 alternative spouse definitions for grants, and whether any
analogous treatment was permitted for a separately claimed supplement; s.43's literal wording does not settle
the latter. Land-jurisdiction eligibility also cannot be inferred from the province code alone.
There are no outstanding numerical-source gaps. No new grant formula or amount proration was found.

## Validation

Research-only ownership is limited to this note, new `310-bc-` extracts, and their annual index rows.
Merged `origin/main` before the final checks. Under Node 26, `node scripts/check-docs.mjs`, `npm ci`,
`npm run format` (no fixes) and `npm run check` passed: 4,968 tests, build, and browser smoke coverage of
62 pages, 391 states and 60 contrast scans at desktop/430/375 in light/dark. The first sandboxed check passed
through build but could not launch Chromium (`bootstrap_check_in ... Permission denied`); the full rerun with
browser-launch permission passed. `check-scope.mjs origin/main HEAD` reports `docs_only=false` for the text caches.

All six YAML blocks parse and match the production key structure, with only the sourced annual threshold
varying in the parameters. Every note link resolves. An index audit confirms all existing index lines remain
byte-for-byte in their original order; only the 20 new BC rows were added. The final Markdown and whitespace
checks passed. The implementer must add independent targeted tests and separate historical golden cases;
these example calculations do not authorize recapturing baselines.
