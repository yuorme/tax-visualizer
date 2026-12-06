# California, Colorado and Oregon dependent care, 2026

These calculations cover full-year wage households in the only US data year. The shared claim records
current-year work-related payments after reimbursement, wages after the filed exclusion, and people qualifying
at the time of care. A timely ITIN can identify the care recipient. A child turning 13 can qualify for services
before the birthday. Incapable spouses and other qualifying individuals can qualify at older ages. The existing
birth-year and month-based residence estimate accepts an actual residence-test override. Federal Part II limits
expenses by each spouse's earnings and reduces the expense ceiling by the filed exclusion.
[Form 2441 verification](p661-federal-care.md) · [Residence estimate](https://github.com/yuorme/tax-visualizer/issues/679)

## California

The FTB's 2026 analysis distinguishes two changes in the same federal act. Section 70405 changes the percentage
used to compute the section 21 credit in California. Section 70404 leaves the California PIT wage exclusion at
$5,000. The EDD confirms the higher federal exclusion applies to SDI. Form 3506 lines 6–10 apply the federal
percentage before the California fraction, rounding each credit line. Both rate lookups use federal AGI.
Form 540 line 40 follows exemption credits and precedes the renter credit on line 46.
[FTB analysis][ca-law] · [EDD][edd] · [Form 3506][3506] · [Instructions][3506i] · [540 instructions][540]

- A head of household with one five-year-old, $70,000 wages and $3,000 of care in California has a section 21
  amount of $1,050. The 43% fraction gives $451.50, rounded to $452. Taxable income is $70,000 − $11,800 =
  $58,200. The head-of-household tax in the $58,151–$58,250 row is $1,012. Exemptions use $158 + $491, leaving
  **$363** for care. At $70,001 the same table row applies. The fraction falls to 34%, so **$357** is payable.
  [Tax table, page 3][ca-table] · [Indexed amounts][ca-index]
- At $100,000 of wages, the federal second phase-down takes 13 points off 35%. The $660 section 21 amount earns
  **$224** at 34%. At $100,001 the state award is zero. With $15,000 wages and $1,000 expenses the $500 tentative
  federal credit yields $250 of state entitlement, although the available state and federal tax are both zero.
  [FTB analysis][ca-law] · [Form 3506][3506]
- With one child, $50,000 post-exclusion wages and $7,500 fully reimbursed, state PIT wages are **$52,500**.
  The state exclusion consumes the one-person expense ceiling, giving zero care credit. At $31,551 of wages the
  same addback takes Form 3514 earned income to $34,051, the first zero for both CalEITC and YCTC. At $28,500,
  YCTC uses $31,000 earned, giving $1,229 − truncate($26.43 × $21.58, cents) = $658.65, rounded to **$659**.
  [EDD][edd] · [Form 3514 instructions][3514] · [2026 indexed amounts][ca-index]

For a full-year household living and working in one jurisdiction, we assume omitted service location means care
in that jurisdiction. At $50,000 for the five-year-old and $3,000 paid, California gives $1,050 × 43% = $451.50,
rounded to **$452** of entitlement. Exemptions exhaust tax, so **$0** applies. Explicit out-of-state care gives
zero entitlement. Mixed locations with a positive potential credit need an expense allocation. When more than
one person qualifies and the exclusion exceeds $5,000, final 2026 Part IV instructions are needed to reconcile
California line 30 with federal Form 2441 line 31. These paths report coverage gaps. The line numbering and order
use the final 2025 forms pending the 2026 versions. [Form and allocation follow-up][issue]

## Colorado

C.R.S. 39-22-119(1.7)(b), (2) and DR 0347 use 70% of the full section 21 credit for federal AGI through $60,000.
The credit is refundable. Colorado uses the federal expense and earnings limits, age and disability tests and
excluded benefits. The former separate low-income credit ended after 2025. [Statute][co-law] · [DOR guidance][co]

- At $15,000 wages with one five-year-old and $1,000 of care, Form 2441 gives $500 before liability. Federal tax
  is zero. Colorado refunds **$350**. With just $10 paid the same calculation gives $3.50, rounded to **$4**.
- At $60,000 and $3,000 net expenses for one five-year-old, $3,000 × 35% × 70% = **$735**. At $60,001 the award
  is zero. At $50,000 with $1,000 excluded and $3,000 net expenses, the ceiling falls to $2,000. The award is
  $2,000 × 35% × 70% = **$490**, with no state wage addback.

### Qualifying months and the earned-income limit

Form 2441 lines 4–5 count every qualifying month. A March payment or an annual expense total leaves the full
incapacity period unknown. The household supplies the complete month list when it can change the expense
basis. An explicit empty list claims no supplements. The care-specific adult flag records that a spouse meets
the federal full-time enrollment test. A student dependent does not establish that fact for a spouse.
[Form 2441 instructions, lines 4–5][fed-ins]

- At $15,000/$0 joint wages with $1,000 of March care for a co-resident incapable spouse, an explicitly claimed
  March gives $250 × 50% = $125 tentative federal and $125 × 70% = **$88** Colorado. Entering March and April
  gives a $500 limit, $250 tentative federal and a **$175** refund. At $39,000, Ohio pays 25% of the allowed
  federal amount. One month gives $250 × 38% × 25% = $23.75, or **$24**. Two give $47.50, or **$48**.
  California at $70,000 with one month pays 43% of round($250 × 35%), or **$38** on **$88** federal.
- At $30,000/$30,000 with the same $1,000 expense, both spouses already earn enough. Federal gives **$350**
  and Colorado refunds **$245** regardless of the March pay split. The same comparison applies when the
  other spouse's fixed earnings limit the basis.
- At $15,000/$0, five entered full-time student months give at least $1,250. The $1,000 paid for one child
  limits the federal basis. Colorado refunds $1,000 × 50% × 70% = **$350**. Confirmed full-time status alone
  establishes that minimum when only one spouse qualifies. At $1,251 of expenses the period can matter.
  Confirmed incapacity similarly covers one monthly floor without assigning dates. At $50,000/$0 with an eligible
  child and an incapable spouse explicitly outside the residence test, only the child qualifies. The $0
  earner limits the basis to **$0**. Imputing $250 would incorrectly give round($88 × 70%) = **$62**.
- For an entered month, compare actual pay with the statutory minimum. Any missing pay must fit within the
  worker's remaining annual pay. The worksheet compares the smallest and largest possible expense bases after
  the expense ceiling and the other earner's limit. A difference requires the missing facts. Oregon repeats
  this check using its own reimbursement treatment, expense ceiling and disability supplements.

## Oregon

Schedule OR-WFHDC lines 10 and 16–24 count what the taxpayer paid, including qualifying care reimbursed from
the plan. The filed section 129 exclusion separately reduces the $12,000/$24,000 ceiling. The lower earner can
further limit the basis. Household size includes co-resident qualifying people once, including a custodial child
whose exemption was released. The maximum size is eight. The percentage uses the youngest qualifying individual's
January 1 age and the greater of federal and Oregon AGI. Age at service controls eligibility. The credit is refundable.
[Form][or-form] · [Instructions, examples 6, 9 and 11][or-ins] · [Administrative rule][or-rule] · [Conformity][or-sb]

- For a parent and five-year-old, the 2026 poverty guideline is $21,640. At $50,000, income is above
  $49,772 (230%) and at or below $51,936 (240%). Row T, column 3–5, gives 28%. With $3,000 paid, the credit is
  **$840**. With $7,500 fully reimbursed, the basis is min($7,500, $12,000 − $7,500, $50,000) = $4,500.
  The award is **$1,260**, including when the federal award is zero.
- At $21,640, the same family uses row J (73%). With $1,000 net and $4,000 excluded, actual expenses are $5,000
  and the reduced ceiling is $8,000, yielding **$3,650**. Just $50 of expenses gives $36.50, rounded to **$37**.
  At $64,920, row X gives **$120** on $3,000. At $64,921, row Y gives zero.
- At $21,640 with $1,000 of expenses for the five-year-old, the parent also has custody of a ten-year-old whose
  exemption they released. Lines 11–15 count three members. The $27,320 poverty guideline puts the household in
  row H. The 3–5 column gives **$630**, compared with $730 for two. Ambiguous custody, relationship or six
  months of residence requires confirmation of that dependent's Oregon household membership. [Instructions][or-ins]
- A couple with two children and wages of $40,000 each uses the $33,000 four-person guideline. At 242.4%,
  row U gives 20% for the youngest child under three. Of $26,000 paid, $24,000 qualifies, yielding **$4,800**.
  If the second spouse earns $1,000, row L gives 66%, and the award is **$660**. One confirmed disability deemed
  month with zero actual pay adds $500 to this spouse's limit, giving **$990**. [Rate matrix][or-table] · [HHS][hhs]
- At $40,000 + $1,000 with $5,000 in care for children aged one and five, five federal student months with zero
  actual monthly pay raise the federal lower-earner limit to $3,500. With no school-related care, lines 20–21
  remove $2,500 of student imputation before taking the smaller spouse amount. Row L gives **$660** on $1,000.
  If $100 of wages fell in one student month and $200 in a sixth, incapacity month, the federal limit becomes
  $1,000 + $2,400 + $300 = $3,700. Oregon retains the $300 disability supplement and pays **$858** on $1,300.
  A saved March entry with $500 actual pay meets the two-person floor and adds $0 under either classification.
  Oregon pays **$660** without asking for a reason. At $499 the $1 supplement can change the basis.
  [Student imputed income worksheets, page 7][or-ins]
- At $21,640/$0 with an incapable spouse and $3,000 fully reimbursed, federal line 3 is zero. Oregon counts
  the reimbursement against its $9,000 remaining ceiling. With March as the sole claimed month, row J's
  adult column pays 55% × $250 = **$138**. A second eligible month would double the basis. The omitted period
  therefore requires a state-specific gap even with a settled federal credit.
- For the final 2026 schedule, recheck line 16 under [#669][issue]. The 2025 form says “paid for care for” two
  or more individuals. The instructions and OAR 150-315-0121(4)(b) count qualifying people. With $60,000 HOH
  wages, $14,000 paid for a five-year-old and $0 for an infant, the latter reading gives a $24,000 ceiling.
  Row R pays 40% × $14,000 = **$5,600**. Counting only people with payments would cap the basis at $12,000
  and pay **$4,800**. [Schedule, line 16][or-form] · [Instructions][or-ins] · [Rule][or-rule]

The 2026 dollar bands apply HHS guidelines to the 2025 DOR bands and rate matrix pending final 2026 tables.
A January 1 birthday can change the age column. Missing age only blocks when the two possible rates differ.
Unresolved student calculations, medical overlap on an itemized return, ambiguous household relationships or FSA
recipients, and legacy expenses lacking qualifying identities retain linked gaps. Payroll plan elections, carryovers
and prior-year expenses are outside the shared current-year claim. [Oregon follow-up][issue] · [Federal follow-up][fsa]

## Regression and mutation checks

The West fixture has 9 California, 8 Colorado and 7 Oregon single-parent cases. The joint fixture adds one
explicit one-month case each for California and Colorado, plus student-only and mixed-month cases for Oregon.
Further cases lock two-month Colorado and Ohio awards, nonbinding wages, a Colorado student and a nonresident
spouse, and Oregon's saved month at the monthly floor.
The $50,000/$3,000 all-state probe now completes in all three states. California applies $0 of $452, Colorado
refunds $735 and Oregon refunds $840. The $7,500 full-reimbursement probe now completes in California.
For Oregon that same probe previously produced an unasserted $0 on main. It now locks the corrected **$1,260**,
28% of the $4,500 reduced ceiling. No previously locked tax amount moves. Federal goldens are unchanged.
The pilot manifest keeps the original California collector digest and pins the revised production packet
separately. [Pin and gaps][issue]

An isolated Node loader replaced one expression per process, ran the production household assertions, then
discarded the change. The loader reused the three validated state packets to avoid re-parsing unrelated YAML.
The first sweep rejected 37 of 38 mutations. Substituting the allowed federal credit for the tentative amount in
California survived. The $15,000 California case now distinguishes the two. The pre-review sweep caught all 46.

- California tests rejected changed tier edges, rate, rounding, refundability, credit order, service location,
  two-person Part IV handling, tentative credit, PIT wage and addition lines, and both Form 3514 earned-income paths.
- Colorado tests rejected an exclusive AGI cutoff, the allowed federal line, a full federal match and nonrefundability.
- Oregon tests rejected altered eligibility, household membership and size, income and age bands, youngest person,
  January birthday, expenses, exclusion, ceilings, spouse earnings, student/disability and medical treatment,
  refundability and rounding. Shared tests rejected creating a no-claim ledger and silently accepting missing lines.

The review regressions exercise student and disability supplements separately, the other spouse becoming
the limiting earner, omitted or unclassified months, annual and dated expenses, monthly pay, residence,
medical overlap with the flag omitted, assumed California services and Oregon reimbursement.
The follow-up sweep also restores the closed issue in each derivation and selects the paid-person reading of
Oregon line 16. The all-state assertions cover the original probes with their original household inputs.

[fed-ins]: https://www.irs.gov/pub/irs-dft/i2441--dft.pdf
[ca-law]: ../sources/p669-ca-conformity.txt
[edd]: ../sources/p669-ca-dependent-benefits.txt
[3506]: ../sources/p4-w-ca-dependent-care.txt
[3506i]: ../sources/p4-w-ca-care-instructions.txt
[540]: ../sources/p4-w-ca-return.txt
[ca-table]: ../sources/p4-w-ca-taxtable.txt
[ca-index]: ../sources/p4-w-ca-indexing.txt
[3514]: ../sources/p4-w-ca-eitc.txt
[co-law]: ../sources/p4-w-co-care-law.txt
[co]: ../sources/p669-co-care.txt
[or-form]: ../sources/p669-or-wfhdc.txt
[or-ins]: ../sources/p4-w-or-care-2025.txt
[or-rule]: ../sources/p669-or-rule.txt
[or-sb]: ../sources/p4-w-or-sb1507.txt
[or-table]: ../sources/p4-w-or-care-tables.txt
[hhs]: ../sources/p4-w-or-fpl-2026.txt
[issue]: https://github.com/yuorme/tax-visualizer/issues/669
[fsa]: https://github.com/yuorme/tax-visualizer/issues/667
