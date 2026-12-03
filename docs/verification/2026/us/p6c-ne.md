# P6c Northeast state credits — issue #465

Original coder: Codex `gpt-6.1-sol`, effort `xhigh`. Round-three through round-seven fixes by Codex `gpt-6.2-astra`,
effort `high`.
Tax year **2026 only**.
Earlier fixes address [Astra's high review of 71db29c](https://github.com/yuorme/tax-visualizer/pull/486#issuecomment-7367264932).
No finding is disputed. Only `regions/ne/`, `tests/us/p6c-ne/` and this note change. No shared file changes.

## Final scope and integration

This extension registers **CT, MA, ME, NH, NJ, PA and RI**. NY remains in the pilot. The inventories contain
23 active entries mapped to 18 formulas and 26 disabled entries. Formula order is independent of YAML order.
Filing-unit refunds go to the first adult's state unit once. PA assigns its working credit to the higher-tax spouse
on split returns. CT personal/property, MA low-income, NJ property and PA forgiveness operate per state return.
Negative state income tax represents a net refund.

| State | Active program IDs |
| --- | --- |
| CT | `ct-personal-tax-credit` (four `ct-personal-credit-*` entries), `ct-property-tax-credit`, `ct-earned-income` |
| MA | `ma-low-income`, `ma-earned-income`, `ma-child-family` |
| ME | `me-earned-income`, `me-dependent-credit`, `me-sales-fairness` (three status entries), `me-property-fairness` |
| NH | `nh-low-moderate-property-relief`: known zero or explicit missing-town-facts result |
| NJ | `nj-earned-income`, `nj-child-credit`, `nj-property-tax-election`, `nj-anchor-prior-year-proxy` |
| PA | `pa-tax-forgiveness`, `pa-working-pennsylvanians`, subject to #489 below |
| RI | `ri-earned-income` |

**All Vermont credit work moves to [#488](https://github.com/yuorme/tax-visualizer/issues/488).** Its child,
EITC, charitable, owner and renter rules, input projection, sources and 40 goldens are removed here. There is
no VT credit registration or declared coverage. Everything remains recoverable from **71db29c**. Restoring
it requires refreshed 2026 HUD renter figures plus the review's owner-income, newborn/ITIN, cap and charitable
corrections. The five disabled Vermont inventory entries move with that inventory too.

**PA incoming-liability rounding remains a known limitation under
[#489](https://github.com/yuorme/tax-visualizer/issues/489).** At wages 6,531, `6531×.0307=200.5017`;
PA requires tax 201 before Schedule SP's 90%, then `round(201×.90)=181` forgiveness. The current P6b output
instead leads to `round(200.5017×.90)=180`. The orchestrator expressly deferred this shared P6b change.
No expectation is changed to bless that discrepancy. All other PA behavior remains in this PR.

**MA incoming tax** also depends on [#489](https://github.com/yuorme/tax-visualizer/issues/489), after
[#499](https://github.com/yuorme/tax-visualizer/pull/499). The limited income worksheet needs the whole-dollar
Form 1 line 22 tax table entry from the shared schedule.

**ME and NJ at the federal EITC cutoff** depend on [#501](https://github.com/yuorme/tax-visualizer/issues/501)
for exact payroll subtraction and wage aggregation. A floating-point result just below the cutoff can pay a refund.

**NJ housing election.** P6a uses `newJerseyPropertyCredit(input, program)` to enumerate Worksheet H's eligible
columns. Each base carries its own taxable income and election marker. P8b can send each through P6b and P6c
before comparing results. See the [candidate calculations and handoff](p6-nj-housing.md).

| State | Disabled IDs and reason |
| --- | --- |
| CT | `ct-dependent-care-inventory`, `ct-stillbirth-credit`, `ct-prior-minimum-tax-credit`, `ct-family-child-care-home-owner`: no care expenses, qualifying stillbirth, prior AMT carryover or licensed business |
| CT | `ct-senior-disabled-homeowner`, `ct-senior-disabled-renter`: senior/disability/survivor relief outside ordinary working-adult scope |
| MA | `ma-dependent-care-replaced`: repealed predecessor; `ma-child-family-adult-extension`: senior/disability extension excluded at launch |
| MA | `ma-conservation-land-donation`, `ma-community-investment`, `ma-residential-improvement-credits`: no certified special donation, allocation or improvement facts |
| MA | `ma-senior-circuit-breaker`: senior relief outside working-adult scope |
| ME | `me-child-dependent-care`, `me-adult-dependent-care`: no care expenses; `me-student-loan-repayment`: no loan/degree inputs |
| ME | `me-fairness-age-disability-extension`: senior/disabled-veteran extension excluded at launch |
| NH | `nh-dependent-care-inventory`: no credit; `nh-veterans-property-relief`: municipal veteran/disability facts absent |
| NJ | `nj-child-dependent-care`, `nj-wounded-warrior-caregiver`, `nj-senior-property-programs`: no care or narrow-population facts |
| PA | `pa-child-dependent-care`: no care expenses; `pa-property-tax-rent-rebate`: age/disability/widow eligibility outside ordinary scope |
| RI | `ri-child-dependent-care`, `ri-elderly-disabled-property`, `ri-residential-lead-credit`: no care, age/disability or certified improvement facts |

Disabled parameters remain under the decisions in [#425](https://github.com/yuorme/tax-visualizer/issues/425).
Tests reconcile every surviving program ID. They do not silently treat unknown active programs as zero.

## Inputs and collector follow-ups

The seven credit/housing subtrees are pinned to collector PR #444, commit
`b1733b40d325f2fa014f07a9046c434ed817e248`, paths `data/us/2026/northeast/{CT,MA,ME,NH,NJ,PA,RI}.yaml`.
`inputs/imports.json` records source paths, full commits, original SHA-256 and semantic selection hashes.
Unused loader fields are missing scaffolding. Publisher records come from that commit's
`tests/us/p4-ne/sources.json`, with the expressly declared review-fix references added.
The national projection retains retirement deferrals, Section 125, EITC/table layout and used wage defaults
from `data/us/2026/federal.yaml` at `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`.
Production `loadYear` validates every projection and source reference; tests require no upstream git objects.

Original selected fields remain unchanged apart from declared additions. The hash test removes only those
manifest-listed parameter/source additions before comparing selections. Production integration needs:

- Refundability: false for MA low-income; true for NH relief and NJ property/ANCHOR.
- ME sales dependent-column minima `[0]`, `[0,2,3]`, `[0,1,2]` for single/head/joint; two dependents for
  the higher head property base. These expose already collected table headings numerically.
- NJ property filing thresholds 10,000 single/separate and 20,000 joint/head.
- MA ordinary residence minimum seven whole months, with an explicit age-zero birth-year exception.
  Both representations are derived/estimated with their calculation and qualification assumptions.
- NH adult age 18 and household minimum two adults, sourced to RSA 21:44 and 198:56.

Review evidence adds CT Schedule 3, ME's timely-child-ITIN law and NJ's age-only rule. The collector's old
text excluding ME subsidized rent and requiring hypothetical NJ age-only EITC also needs correction.
Preserved collector text does not override the official rules below. Amounts and ages remain in data.

## Independent corrections and golden mapping

Official sources were checked on 2026-12-03 UTC. Expected values come from form/statute calculations,
never engine snapshots. Synthetic upstream awards/taxes isolate P6c rather than asserting full returns.
Unchanged baseline reasoning remains in the
[71db29c note](https://github.com/yuorme/tax-visualizer/blob/71db29c/docs/verification/2026/us/p6c-ne.md);
its Vermont sections and superseded ME rent/child-ID, MA residence and NJ age-only claims do not apply here.

- **CT child ID and rounding:** [DRS qualifying-child rules](https://portal.ct.gov/DRS/CT---EITC/CT-EITC-Information/CT-Earned-Income-Tax-Credit)
  require an eligible child SSN. Federal childless award 664 with an otherwise qualifying ITIN child gives
  `round(664×.40)=266`, without the 250 supplement. A supplied 664 with an eligible-SSN child gives 516.
  Birth-year cases exercise both ID branches. Existing federal-1,000 cases remain 400/650.
  [CT-1040 Schedule 3](https://portal.ct.gov/-/media/drs/forms/2025/income/ct-1040_1225.pdf) rounds line 67
  before line 68 subtraction: paid tax 110, reduction `round(110×.15)=17`, credit **93**. Liability 90
  then caps the applied amount at 90. `r1-ct-*` catches percentage rounding and the state-AGI measure.
- **ME child ITIN:** [36 MRS 5219-S(7)](https://legislature.maine.gov/statutes/36/title36sec5219-S.html)
  substitutes timely ITINs for both filer/spouse and qualifying-child SSNs. Reuse P5's national table with
  only permitted ID facts changed. The 2026 one-child plateau is 4,427, so `round(4427×.25)=1107` at
  20,000, including child-only ITIN and newborn cases. Childless age eligibility remains 18, giving 332
  on its plateau. These national amounts are published in
  [IRS Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf).
- **ME tenant-paid rent:** [PTFC/STFC line 5a and instructions](https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/25_1040me_sch_ptfc_fillable.pdf)
  exclude government-paid rent, not the tenant's paid portion. At income 20,000, qualifying rent 12,000
  gives `12000×.15-20000×.04=1000`; tenant-paid rent 6,000 gives 100. Only `acs-gross-rent-proxy`
  invokes line 5c's unknown-utility adjustment: `12000-1800=10200`, tax equivalent 1,530 less 800 gives
  **730**. Entered monthly rent 1,000 times default 12 months produces a Default annual total while
  retaining actual qualifying rent and the **1,000** award. Production P8a integration verifies this.
  `r1-me-*` covers basis/provenance/subsidy combinations and distinct state/federal incomes for **both**
  fairness credits. Their federal total ordinary wage income equals federal AGI in this scoped household.
  The collected indexed single sales table gives **155** through income **26,050**, even with state AGI
  50,000. Owner tax 2,000 less `20000×.04=800` gives **1,200**, even with state AGI 80,000. The unchanged
  indexed dependent base 315 times the under-six multiplier two gives a newborn **630**.
- **MA newborn/EITC:** [IRS Publication 501](https://www.irs.gov/publications/p501) permits birth-year
  residence when the home was the child's home for more than half the time alive.
  [MA TIR 24-4](https://www.mass.gov/technical-information-release/tir-24-4-provisions-in-the-2023-tax-relief-legislation)
  establishes the dependent-based family credit. An October newborn with three residence months gets
  **440**. A newborn with zero completed whole months also qualifies under the attested since-birth
  exception; a one-year-old with three months still fails the ordinary test. MA does not import federal
  CTC SSN restrictions: a claimed timely-ITIN/other-dependent newborn qualifies.
  [Form 1 whole-dollar instructions](https://www.mass.gov/doc/2025-form-1-instructions/download) give
  `round(664×.40)=266`. MA and PA enter the percentage in whole dollars. RI retains cents.
- **NJ age-only EITC:** [official age-only guidance](https://www.nj.gov/treasury/taxation/eitc/knoweitc.shtml)
  and [NJ-1040 line 58](https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf) require the fixed award
  when all federal rules except age are met. Forty percent of the current childless maximum gives
  `round(664×.40)=266`, including wages **1,000**, rather than a hypothetical low-income table award 31.
  Positive earnings, adult SSNs and national income limits still apply. Ordinary federal-age-eligible
  claimants use their supplied actual award. `r1-nj-*` tests flat/table, zero/over-limit earnings and IDs.
- **NJ claimed children/subsidy:** NJ-1040 line 65 counts dependents on **both lines 10 and 11**.
  A claimed four-year-old sibling at taxable income 25,000 gets **1,250** under the
  [2026 bands](https://pub.njleg.state.nj.us/Bills/2026/PL26/26_.HTM). Birth-year/ITIN/other-dependent
  cases also qualify; a claimed dependent is not discarded merely by relationship label.
  [Property-credit rules](https://nj.gov/treasury/taxation/questions/propertyd2.shtml) and
  [ANCHOR FAQ](https://www.nj.gov/treasury/taxation/propertytaxrelieffaq.shtml) turn on taxable property.
  Under the ordinary taxable-home assumption, subsidized qualifying rent 12,000 supports the **50**
  credit candidate and **450** ANCHOR proxy. Gross-versus-taxable property-income cases catch that mutation.
- **NH household/gaps:** [RSA 198:56](https://gc.nh.gov/rsa/html/XV/198/198-56.htm) includes heads of
  household or two adults sharing the homestead. A nonpaying adult dependent is not a tenant.
  [RSA 21:44](https://gc.nh.gov/rsa/html/I/21/21-44.htm) supplies age 18. One adult plus a resident
  adult dependent uses **47,000**; income 40,000 therefore needs missing town facts. Ceilings
  **37,000** single and **47,000** household are inclusive. Seven eligibility goldens assert a town-data
  coverage gap, never zero. Minor/nonresident dependents do not create a second resident adult.
  Supplied adult residents count independently of federal credit flags; a 17-year-old worker is not an
  adult under RSA 21:44. Existing single income 37,001
  remains zero; unreported dependent income is assumed absent.
- **PA EITC rounding:** [PA-40 instructions](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf)
  give `round(664×.10)=66`, while RI's 16% remains 106.24. Forgiveness preserves the published Schedule
  SP examples: married/two-child income 34,250 or single-parent/two-child 27,750 gives 10% of supplied tax.
  Section 125 benefits enter eligibility income; traditional 401(k) is restored once. #489 remains open.

## Ordinary assumptions and genuine limits

Adults are not claimed dependents, blind or disabled. Income is the filing unit's ordinary covered wages,
with no unreported household income, carryovers, prior disallowances or special business/certification facts.
Homes are ordinary taxable principal residences occupied all year; rent is the tenant-paid qualifying portion.
Only the labelled ACS gross-rent proxy receives an unknown-utilities reduction.

Qualification flags supply unrepresented support, student/disability and qualifying-residence facts. Claimed
dependents use child-CTC or other-dependent flags. For MA birth-year children, those flags attest since-birth
residence; no birth-date input is invented. Older children retain supplied residence-month tests. Other special
custody/temporary-absence exceptions remain unrepresented. PA retains its narrower child/descendant/foster
relationship test; NJ's child credit does not copy it. CT requires eligible child SSNs for its supplement;
ME accepts timely child ITINs; MA/NJ child awards do not inherit federal CTC identification restrictions.

NH needs town education-tax/equalization data for potentially eligible gross bills. Renters, zero tax,
owners above the correct cap, or entered bills already net of that same relief can establish zero.
The collected `default-award: 0` never hides missing town facts. ANCHOR retains its expressly estimated
current-facts proxy for prior-year eligibility; bill relief is not added again when already included.
CT/ME income-tax credits and NJ's separate return credit remain distinct from property-bill relief.
ME's recomputation and NJ's age-only route require bound national parameters.

## Golden impact and validation at 1076e967

Against **71db29c**, **40 VT cases / 84 numeric expectations** move to #488. Of retained original goldens,
only **one ME case / two values** change: subsidized-renter award **0 to 1,000**, net **1,000 to 0**,
because line 5a permits tenant-paid rent. Its ID and every input remain intact. All **158 other retained
original cases** keep every input and expectation. No other assertion/tolerance is removed or weakened.
The provenance test now asserts actual-basis 1,000 and explicit ACS-basis 730 instead of inferring utilities
from Default origin; its original 730 check remains on the correct gross-rent basis.

`round1-golden.json` adds **46 calculation cases / 92 numeric expectations** and **seven NH gap cases**.
Totals: **205 calculation cases / 412 numeric expectations** plus seven gaps; CT 48/98, MA 24/48, ME 56/112,
NH 7/14 plus seven gaps, NJ 52/104, PA 16/32, RI 2/4. Every implemented rule has golden coverage. No capture
ran; no Canadian, pilot or other-region golden changes. The original CT combined-order amounts remain intact.

All **228 regional tests** pass, including production P8a rent resolution and the VT coverage-removal assertion.
All nine temporary mutations were caught and restored: CT EITC rounding/child SSN, both ME fairness income
measures, ME child ITIN/rent basis, NH inclusive ceiling, NJ property gross income and NJ age-only maximum.
The five formerly surviving in-scope mutations now fail their distinguishing new cases. The baseline audit
confirms the exact removals/correction above. All seven original input selections still pass their hashes;
67 publisher source records remain after removing VT-only references and adding the six review references.

**At 1076e967, `npm run check` passed:** lint/docs, typecheck, all **14,563 tests**, build, browser inventory and
smoke. Browser coverage: **40 pages, 323 states, 28 contrast scans and four full accessibility scans**,
including 375/430 px, desktop, light and dark; smoke completed in **594.6 seconds**. That head also
passes the standalone typecheck and 228-test regional run. No browser expectation or timeout changed.

## Round-three verification against 1076e967

Each numeric golden for the second review checks the form award and the tax after applying it.
[Round-two findings](https://github.com/yuorme/tax-visualizer/pull/486#issuecomment-7368253543).

- **NJ EITC.** A qualifying newborn with an ITIN allows the self-only federal EITC for the 20-year-old SSN
  filer. The $1,000–$1,049 row gives $78. NJ line 58 rounds $78 × 40% = $31.20 to **$31**.
  An allowed federal award settles the claim before the age-only calculation needs national parameters.
  [IRS Schedule EIC](https://www.irs.gov/pub/irs-prior/f1040sei--2026.pdf#page=2),
  [2026 draft EIC table](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=54),
  [NJ-1040 line 58](https://nj.gov/treasury/taxation/pdf/current/1040i.pdf#page=44).
- **NH owner relief.** The married ceiling is $47,000 even with a 17-year-old spouse. At $40,000 with a
  gross $1,000 owner bill, the town education-tax rate and equalization ratio are still needed.
  [RSA 198:57 III(c)](https://gc.nh.gov/rsa/html/XV/198/198-57.htm).
- **CT whole dollars.** Single AGI of $19,000 selects .70. The $85 regular tax yields $59.50, entered as
  **$60**. Single AGI of $75,000 selects .45 on Schedule 3. On $270 paid, line 67 rounds $121.50 to
  **$122** and line 68 is **$148**. A separate test uses integer cents for all 300 whole-dollar bills
  across the six partial bands (1,800 comparisons).
  [2026 personal credit table](https://portal.ct.gov/-/media/drs/forms/2025/income/ct1040es-flat0126.pdf#page=8),
  [Schedule 3](https://portal.ct.gov/-/media/drs/forms/2025/income/ct-1040_1225.pdf#page=4),
  [property credit table](https://portal.ct.gov/-/media/drs/forms/2025/income/2025-ct-1040-instructions_1225#page=27).
- **Owner bills at the income limits.** The CT single-filer reduction reaches 100% at $109,501. The NJ
  ANCHOR homeowner income limit ends at $250,000. Both credits are zero one dollar above their last
  eligible income, including with an unavailable gross bill. The last eligible dollar still requires the bill.
  [CT table](https://portal.ct.gov/-/media/drs/forms/2025/income/2025-ct-1040-instructions_1225#page=27),
  [NJ ANCHOR eligibility](https://www.nj.gov/treasury/taxation/anchor/eligibility.shtml).
- **PA Schedule SP award.** Table 2 places $52,600 of combined income with four children in the 30% column
  (over $52,500 through $52,750). The $50,000 spouse starts with a whole $1,535 of tax. Line 16 rounds
  $1,535 × 30% = $460.50 to **$461**. This tests the award independently of the incoming-liability work in #489.
  [PA Schedule SP, table 2 and line 16](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40sp.pdf).
- **PA Schedule SP eligibility.** With $6,500.49 gross and $1,000.50 in Section 125 premiums, line 1 rounds
  $5,499.99 to $5,500 and line 10 rounds the premiums to $1,001. Table 1 at $6,501 gives 90%, or $152 on
  supplied tax of $169. A second test uses $6,500.57 less $2,405.07 to exercise an exact half on line 1.
  For two spouses earning $6,500.49 each, joint column A rounds $13,000.98 to $13,001 (90%). Split columns
  B and C each enter $6,500, totaling $13,000 (100%). The paired goldens use $100 of tax to isolate those bands.
  [Schedule SP instructions](https://www.pa.gov/agencies/revenue/resources/tax-types-and-information/personal-income-tax/tax-forgiveness),
  [PA-40 rounding](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf#page=4).
- **PA Working Pennsylvanians credit.** On $4,000 and $10,000 wages the respective taxes before credits are
  $123 and $307 in whole dollars. The federal joint self-only table at $14,000 gives $664. The $10,000 spouse
  claims the entire **$66** ($664 × 10%, rounded). The two fixtures isolate this refundable program.
  In the wage-only model both spouses use one flat rate and the same forgiveness band, so the higher PA taxable
  compensation ranks at least as high on tax otherwise due. Equal taxable bases use the first federal adult
  as a deterministic tie-break. Separate tests reverse worker order and distinguish taxable from gross wages.
  [Act 45 §1603-W.2](https://www.palegis.us/legislation/bills/text/HTM/2025/0/HB0416/PN2576),
  [2026 draft EIC table](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=56).

The regional audit covered every whole-dollar percentage product, including CT/MA/ME/NJ/PA EITC, MA low-income
tax, the ME property-fairness rent, utilities and income lines, and NJ rent equivalence. Published fractions and
percentage points now use the existing exact decimal ratio helpers. CT and PA form stepped rates in percentage
points before multiplying. RI's EITC retains cents. The fixture helper drops two obsolete Vermont overrides.

**Golden impact.** The 205 earlier calculation cases (412 numeric expectations) and seven earlier NH gaps
are byte-for-byte identical in their original files. `round2-golden.json` adds 11 calculation cases with
22 numeric expectations for the findings above (CT 3/6, NJ 2/4 and PA 6/12), plus one NH gap.
The branch now has 216 calculation cases, 434 numeric expectations and eight coverage gaps for 2026.

## Round-four verification against a38d694f

- **Maine property tax fairness.** The 2025 ACS Maine median gross rent is $1,329 per month (B25064, geography
  `0400000US23`). For one month, PTFC line 5c enters 15% for unknown utilities, $199.35 rounded to $199.
  Line 5d enters $1,130. Line 5e enters 15% of that, $169.50 rounded to $170. At $3,000 of income, line 10
  enters $120 (4%), leaving a $50 refundable credit. Carrying $199.35 through the subtraction gives $49.
  A separate owner case isolates line 10. At $3,013 of income, $120.52 rounds to $121, leaving $49 on $170 paid.
  [ACS table B25064][me-acs-rent] and [Schedule PTFC/STFC, lines 5–16][me-ptfc].
- **Massachusetts limited income credit.** A single filer with $9,006 of AGI qualifies for the line 29 worksheet.
  Subtracting the $8,000 single threshold leaves $1,006. Line 5 enters 10%, or $100.60 rounded to $101.
  With $196 of supplied tax the credit is $95 and net tax is $101.
  [Form 1 instructions, line 29 worksheet](https://www.mass.gov/doc/2025-form-1-instructions/download#page=14).
- **New Jersey age-only EITC.** For an otherwise eligible childless 18-year-old, the IRS table starts at $1.
  Wages of $0.75 give zero. At $1 and at $19,539.75 (inside the final single-filer row), only age prevents a
  federal award. NJ applies 40% of the 2026 childless maximum, $664, giving $265.60 rounded to $266.
  [NJ-1040 line 58][nj-line-58], [IRS EIC table][irs-eic-first] and [final single-filer row][irs-eic-last].
- **Maine EITC pattern check.** Maine also uses the federal table when recomputing for its age or timely ITIN
  extension. Passing the original wages and AGI preserves federal row boundaries. At $0.75 there is no row.
  For a childless ITIN filer earning $49.75, the first row pays $2. At $19,539.75 the final row also pays
  $2 for a childless filer meeting Maine's age rule. Maine's 50% share gives $1 in each eligible case.
  The other regional EITCs use the supplied federal award. The form-line audit also checked CT's Schedule 3
  reduction, PA's Schedule SP entries and award, and the NJ tenant's 18% rent entry on line 40a.
  [36 MRS §5219-S](https://legislature.maine.gov/statutes/36/title36sec5219-S.html),
  [IRS EIC table][irs-eic-first] and [final single-filer row][irs-eic-last].

**Golden impact.** All three earlier golden files retain their original bytes. The new 2026 fixture adds nine
cases and 18 numeric expectations (ME 5/10, MA 1/2, NJ 3/6). Each checks one credit and net tax. Totals are
225 calculation cases, 452 numeric expectations and eight coverage gaps. Five new EITC cases fail on the prior head.

[me-acs-rent]: https://www2.census.gov/programs-surveys/acs/summary_file/2025/table-based-SF/data/1YRData/acsdt1y2025-b25064.dat
[me-ptfc]: https://www1.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files/25_1040me_sch_ptfc_fillable.pdf
[nj-line-58]: https://nj.gov/treasury/taxation/pdf/current/1040i.pdf#page=44
[irs-eic-first]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=54
[irs-eic-last]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=57

## Round-five verification against 9b7f62f4

**New Jersey childless EITC.** The 2026 IRS instructions require both earned income and AGI to fall strictly below
the filing-status limit. For a childless 18-year-old with an eligible SSN, $19,540 single or $26,820 joint disqualifies
the return on income as well as age. The NJ age exception therefore gives $0. At $26,819.99 on a joint return with
both spouses aged 18, only age disqualifies them federally. NJ pays 40% of the $664 childless maximum, or $266
rounded. With zero tax before credits, the refund is $266. The prior single case covers the eligible side at $19,539.75.
[IRS limits][irs-2026-limits], [IRS final single row][irs-eic-last], [IRS final joint row][irs-eic-joint-last]
and [NJ age exception, §2(a)(4)][nj-age-exception].

**Golden impact.** A separate fixture adds three 2026 NJ cases and six numeric expectations for credit and net tax.
The four earlier golden files retain their original bytes. Totals are 228 calculation cases, 458 numeric expectations
and eight coverage gaps.

**Massachusetts schedule handoff for #489.** On single wages of $9,006, the $689 employee FICA deduction and $4,400
personal exemption leave $3,917 taxable. The Form 1 line 22 table assigns $196 to the $3,900–under-$3,950 row.
Line 28 carries $196, and the line 29 worksheet subtracts 10% of ($9,006 − $8,000), rounded to $101. The credit
is $95 and net tax is $101. The shared `ma-wage-schedule` instead passes $195.85 and the credit becomes $94.85.
PR #499 owns that schedule. Supply the whole-dollar tax from the applicable table row in P6b before P6c, and cover
the three stages together. Simply rounding the flat product works at $3,917 but gives $195 at $3,900 in the same row.
The CT schedule already rounds its regular tax. PA's separate Schedule SP handoff is described above.
[Form 1 rounding and line 29 worksheet][ma-form-1] and [line 22 tax table][ma-tax-table].

**Federal wage and AGI handoff for #501.** In decimal dollars, $32,768.02 less $13,228.02 of Section 125 premiums equals
$19,540.00. The single limit excludes both ME and NJ extensions. Binary subtraction in federal wage bases yields
$19,539.999999999996. With that value also passed as AGI, ME pays $1 and NJ pays $266. Use exact decimal subtraction
for Section 125 and traditional deferrals in `federal/wages.ts`, then one exact sum of worker income wages for both
`federal/index.ts` AGI and `state/credits/shared.ts` earned income. Test the resulting federal lines and both state
credits with the same worker inputs. CT, MA, PA and RI consume the supplied federal award. ME reuses the federal
table, and NJ alone implements a separate age-only income comparison.
[IRS final single row][irs-eic-last], [Maine §5219-S][me-eitc-law] and [NJ age exception][nj-age-exception].

[irs-2026-limits]: https://www.irs.gov/credits-deductions/individuals/earned-income-tax-credit/earned-income-and-earned-income-tax-credit-eitc-tables
[irs-eic-joint-last]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=58
[nj-age-exception]: https://pub.njleg.state.nj.us/Bills/2020/PL21/130_.PDF#page=2
[ma-form-1]: https://www.mass.gov/doc/2025-form-1-instructions/download#page=14
[ma-tax-table]: https://www.mass.gov/doc/2025-form-1-instructions/download#page=38
[me-eitc-law]: https://legislature.maine.gov/statutes/36/title36sec5219-S.html

## Round-six verification against 071980ec

**Maine EITC with a claimed other dependent.** A single 30-year-old claims a 20-year-old sibling who is neither
a full-time student nor permanently disabled. The filer has zero EITC qualifying children. At $10,000 wages and AGI,
the 2026 IRS table gives $664 in that column. Maine allows 50% of $664, or $332. With zero tax before the refundable
credit, net tax is −$332. Counting the sibling as an EITC child would halve the state credit to $166.
[2026 draft IRS EIC table, $10,000 row](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=55)
and [36 MRS §5219-S(1-A), (4)][me-eitc-law].

**Age extension and regional audit.** Maine extends childless eligibility to ages 18 through 24. At age 65 with
the same earnings and no dependents, the federal age test excludes the filer and Maine gives $0. New Jersey's
exception covers both federal age limits, so its credit is 40% of $664 rounded to $266. A credit-stage test exercises
this boundary directly because the household parser caps adults at 64. CT also checks EITC child status and requires
an eligible child SSN for its supplement. MA, PA and RI use the supplied federal EITC for the award.
[36 MRS §5219-S(5)–(6)][me-eitc-law] and [New Jersey age exception][nj-age-exception].

**Golden impact.** One new 2026 Maine case adds two numeric expectations for the childless percentage and its
refund. All five earlier golden files match the reviewed commit byte for byte.

## Round-seven sibling cases

Each single filer earns $10,000 and claims a 20-year-old sibling. The federal zero-qualifying-child column gives
$664. At age 22, the federal award is zero, but Maine's age extension pays 50% × $664 = $332 and New Jersey's
age exception pays 40% × $664 = $265.60, rounded to $266. At age 30, Connecticut pays 40% of the federal $664.
The sibling's SSN does not qualify the filer for the $250 child supplement. From zero liability, net tax is
−$332, −$266 and −$266 respectively. [IRS table][sibling-eic], [Maine statute][me-eitc-law],
[NJ statute][nj-age-exception] and [Connecticut Schedule CT-EITC][ct-sibling].

The three cases add six numeric expectations. The P6c Northeast totals are **232 calculation cases,
466 numeric expectations and eight coverage gaps**.

[sibling-eic]: https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=55
[ct-sibling]: https://portal.ct.gov/-/media/drs/forms/2025/income/schedule-ct-eitc_1225.pdf#page=2
