# P6c Northeast state credits — issue #465

Coder: Codex `gpt-6.1-sol`, effort `xhigh`; Normal dispatch. Tax year **2026 only**.
These fixes address [Astra's high review of 71db29c](https://github.com/yuorme/tax-visualizer/pull/486#issuecomment-7367264932).
No finding is disputed. Only `regions/ne/`, `tests/us/p6c-ne/` and this note change. No shared file changes.

## Final scope and integration

This extension registers **CT, MA, ME, NH, NJ, PA and RI**. NY remains in the pilot. The inventories contain
23 active entries mapped to 18 formulas and 26 disabled entries. Formula order is independent of YAML order.
Filing-unit refunds go to the first adult's state unit once; CT personal/property, MA low-income, NJ property
and PA forgiveness operate on applicable state returns. Negative state income tax represents a net refund.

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

**NJ #477 handoff:** import `newJerseyPropertyCredit(input, program)` for Worksheet H's eligible credit
candidate. Compare deduction savings after P6a/P6b, then set `base.returnLines.propertyTaxCreditElected`
to `1` for credit or `0` for deduction. Deduct property tax only in the deduction candidate's base. Rerun
credits for each candidate: NJ child bands use **taxable income**, whereas property eligibility uses
**gross NJ income**. Eligible returns without the marker are incomplete; no double benefit is granted.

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
  `round(664×.40)=266`. MA/PA wrap the shared percentage helper with form rounding; RI retains cents.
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

## Golden impact and validation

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

**Final `npm run check` passed:** lint/docs, typecheck, all **14,563 tests**, build, browser inventory and
smoke. Browser coverage: **40 pages, 323 states, 28 contrast scans and four full accessibility scans**,
including 375/430 px, desktop, light and dark; smoke completed in **594.6 seconds**. The final code also
passes the standalone typecheck and 228-test regional run. No browser expectation or timeout changed.
