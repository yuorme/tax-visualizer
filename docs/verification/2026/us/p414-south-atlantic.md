# South Atlantic production import (#414)

## Batch 1 · Delaware, Florida, Georgia and North Carolina

The four columns, 13 default-input packets, their 13 derived outputs and 73 publisher extracts come from collector
commit `e5c15f62c23d13b2a32b29edd7386f59c5392011` ([#445][collector], [collector note][collector-note]).
`tests/us/p414-south-atlantic/imports-batch1.json` preserves all 103 collector SHA-256 hashes and pins a separate
production hash for each reviewed column. `data/us/2026/sources.yaml` appends all 73 collector records in collector
order, followed by sources added during production review. The collector's
`INDEX.md` holds 3 of these rows, so all 73 rows are built from the extract headers (assumption records and the
combined ACS extract say so in the hash column). Maryland, South Carolina, Virginia, West Virginia and DC come in later
batches.

### Reviewed changes to the imported columns

- **Federal subtraction program (all four).** The collector wrote `de-`, `fl-`, `ga-` and
  `nc-no-federal-tax-subtraction-v1` programs whose only parameter is a zero. The engine has no such program and
  returned a coverage gap for every household. Each is now `program: verified-zero`, the shape every other production
  column uses when federal income tax is not deductible. The id, evidence and zero parameter are unchanged.
- **Georgia SALT cap (GA only).** The Georgia base rule reads `itemized-salt-cap`. The P6a-sa review added it to the
  engine's fixture as a correction for #445 ([P6a-sa note][p6a-sa]); the collector column lacks it, and base programs
  cannot take a supplement file. O.C.G.A. 48-7-27(b)(3), in force from January 1, 2025, adds back any IRC §164 deduction
  above $10,000 ($5,000 married filing separately). The final 2025 IT-511 line 12 note uses the same limit and removes
  only other-state income taxes, so Georgia income tax stays in the deduction. No 2026 amendment or 2026 IT-511 is
  published, so the cap is marked a carry-forward estimate. The collector's `deduction-election` text, which said to
  remove state income taxes, now matches. The statute pages are cached as `p414-ga-salt-addback` and registered.
  [GA Code 48-7-27][ga-salt] · [2025 IT-511][ga-return]

- **Georgia child custody and eligible itemizers.** Imported the P6c parameters into the production column. Nonjoint
  custodial claimants need more than six months of custody for the $250 under-six credit. Eligible resident itemizers
  get a nonrefundable $300 per taxpayer with no carryforward, starting in 2024. The custody guidance is already cached.
  Signed SB 56 §2-5 and signed HB 463 §§2-1–2-3 and 5-1 are now cached and registered.
  [P6c verification][p6c-sa] · [Child credit][ga-child] · [Signed SB 56][ga-itemizer] · [Signed HB 463][ga-2026]
- **Sales defaults (FL, GA and NC).** Each combined rate adds the state rate and the population-weighted local rate.
  Using Tax Foundation's January 1, 2026 snapshot for the full year makes the combined rate an estimated statewide
  default. [January rate table][sales-defaults]

### Rules checked against the publications

- **Delaware.** Brackets of 0%, 2.2%, 3.9%, 4.8%, 5.2%, 5.55% and 6.6% start at $0, $2,000, $5,000, $10,000, $20,000,
  $25,000 and $60,000 (30 Del. C. §1102(a)(14)). Below $60,000 the table taxes the midpoint of each $50 bin; from
  $60,000 the excess over the unrounded $2,943.50 base is rounded to cents first. DOR's four examples ($12,345 → $373,
  $27,555 → $1,144, $75,000 → $3,934, $80,106 → $4,271) reproduce, and $60,000 gives $2,944. Standard deductions are
  $3,250 and $6,500 joint; the personal credit is $110 per federal exemption plus $110 at age 60, nonrefundable
  (§1110). The EITC election is 20% nonrefundable or 4.5% refundable of the federal credit. Paid leave is 0.32%
  parental, 0.40% medical and 0.08% family care for 2025 and 2026 on each worker's wages up to the $184,500 Social
  Security base. Employers may withhold up to 50% under §3705(d)–(f). The default estimates full coverage at an
  employer with at least 25 employees and assumes the employer withholds the full 50%, for a 0.4% employee rate.
  Wilmington's 1.25% wage tax is the only local income tax; weighted by residents it is 0.0866926% of gross.
  [Rates][de-rates] · [Examples][de-examples] · [Credits][de-credits] · [Paid leave][de-leave]
- **Florida.** No personal income tax; the schedule, base and credits are verified zeros. Sales are 6.98% (Tax
  Foundation combined default, estimated) and gasoline 40.096¢ (EIA minimum local levy). [DOR][fl-no-income]
- **Georgia.** Signed HB 463 sets the 4.99% rate from January 1, 2026, the $15,000 single, head-of-household and
  separate standard deduction, the $30,000 joint standard deduction and the $5,000 dependent deduction. Itemizing
  must follow the federal election. Wages of up to $5,000 per person aged 62 or more are excluded. The low-income
  credit is $26, $20, $14, $8 or $5 per person below $6,000, $8,000, $10,000, $15,000 and $20,000 of federal AGI
  (2024 table, carried forward). Gasoline is 34.05¢ except March 20–June 2 and September 29–December 30, when only
  the 0.75¢ fee applies. [Signed HB 463][ga-2026] · [Low-income table][ga-low] · [Suspension][ga-suspension]
- **North Carolina.** 3.99% for years after 2025. Standard deductions are $12,750, $19,125 head of household and
  $25,500 joint. Itemized mortgage interest and property tax together are capped at $20,000. The child deduction is
  $3,000 per child stepping down by $500 per $10,000 (single), $15,000 (head of household) or $20,000 (joint) of AGI.
  Gasoline is 41.25¢ except October 10–November 30 (Session Law 2026-62), when only the 0.25¢ inspection tax applies.
  [Rate][nc-rate] · [Deductions][nc-deductions] · [Child deduction][nc-child] · [Fuel][nc-suspension]

### Household calculations

The moved households, federal lines, fuel volume (340.114966 gallons) and FICA are as in the South Central batch 1
note ([P8b inputs][p8b], [South Central batch 1][sc-1]). Property is ACS B25090 aggregate owner taxes divided by B25082
aggregate value, times $400,000. None of the four states deducts federal income tax. The federal income-tax line takes
the year's state tax, local wage tax and, for an itemizer, Delaware's paid-leave contribution (the engine's list of
state plans treated as income taxes).

**Delaware owner.** State Schedule A keeps the $18,000 interest and $1,971.844663 property tax ($673,193,200 ÷
$136,561,101,900 × $400,000) and removes income taxes: $19,972. Taxable income is $80,028, so $2,943.50 + $1,321.85 =
$4,265.35, or $4,265, less the $110 credit is **$4,155**. Wilmington's share is 0.0866926% × $101,000 = $87.559531 and
paid leave is 0.4% × $100,000 = $400. Federal itemizing takes $4,642.559531 + $1,971.844663 + $18,000 = $24,614.40,
leaving $75,385.595806 and $11,295 in the $75,350 row. With 23¢ gasoline ($78.226442) and no sales tax, the yearly
total is **$25,700.21**.

**Delaware renting family (engine gap).** Jointly, $95,000 − $6,500 = $88,500 gives $4,824.50, or $4,825, less three
credits: $4,495, and $17,478.16 yearly. Delaware also lets federal joint filers compute separately on one return
(PIT-RES filing status 4). Each spouse takes $3,250: $51,750 and $36,750 fall in the $51,775 and $36,775 midpoints,
$2,487 and $1,655, and the three credits leave **$3,812**, $683 less. The yearly total should be **$16,795.16**. The
engine offers the separate candidate only to childless couples (`delawareRule.candidates`), so it keeps the joint
return. The test pins today's joint answer and the $683 difference; see the gap below.

**Florida owner.** Federal line 5a elects $1,396 of sales tax at 6.98%. With $3,126.996062 property, federal taxable
income is $77,477.003938 and the $77,450 row gives $11,757. Gasoline at 40.096¢ is $136.372497 and the yearly total is
**$24,128.95**. The renting family pays $837.60 sales, for **$13,330.60**.

**Georgia owner.** Federal and Georgia both itemize. Before deducting Georgia income tax itself, $100,000 − $21,118
in mortgage interest and property tax leaves $78,882. At 4.99% the preliminary tax rounds to $3,936. Subtract
the $300 itemizer credit to get $3,636 of Georgia tax paid. Federal Schedule A takes
$18,000 + $3,636 + $3,118.171141 = $24,754.171141. The two tax amounts sum to $6,754.171141, under Georgia's $10,000
SALT cap. Georgia deducts the rounded $24,754, leaving $75,246. At 4.99% the tax rounds to $3,755, less $300 for
**$3,455**. Federal taxable income is $75,245.828859. The $75,200–$75,250 row taxes its $75,225 midpoint at
$5,800 + 22% × ($75,225 − $50,400) = $11,261.50, rounded to $11,262. Total income tax is $14,717. Compared with
the original calculation, state tax falls $285 and federal tax rises $66. Adding $7,650 FICA, $1,498 sales,
$3,118.171141 property and $126.260459 fuel gives **$27,109.43**, down $219 from $27,328.43.
[Signed SB 56][ga-itemizer] · [Signed HB 463][ga-2026] · [SALT add-back][ga-salt] · [Federal table method][sc-1]

**Georgia renting family.** The $30,000 standard and $5,000 dependent deductions leave $60,000, which at 4.99% is
**$2,994**. Yearly tax is **$16,385.80**. The child is eight.

**North Carolina owner.** $18,000 interest and $2,538.294019 property exceed the $20,000 cap, which beats $12,750.
$80,000 at 3.99% is **$3,192**. Federal itemizing takes $23,730.294019, leaving $76,269.705981 and $11,493. Sales are
$1,400 and gasoline is 35.408904¢ weighted by days, $120.430982, for **$26,456.31**. The renting family deducts
$25,500 and a $1,500 child deduction (joint AGI over $80,000 up to $100,000): $68,000 is **$2,713** and the yearly total
**$16,046.00**.

| 2026 yearly tax | DE | FL | GA | NC |
| --- | ---: | ---: | ---: | ---: |
| NY owner | $25,700.21 | $24,128.95 | $27,109.43 | $26,456.31 |
| TX renting family | $16,795.16 (engine $17,478.16) | $13,330.60 | $16,385.80 | $16,046.00 |

The [goldens][goldens] pin the same fields as South Central. `tests/us/p414-south-atlantic/batch1.test.ts` reuses the
South Central `production.ts` helper; its packet path became an optional argument so the South Atlantic
`inputs/derive` packets, including Delaware's local-income packet, rerun through the derive scripts.

### Edge-case probes

Probes use whole-dollar wages with no premiums, deferrals, spending or miles. Each pins the state taxable income,
schedule tax and state tax. The yearly total is checked as FICA, payroll and local lines plus federal and state tax and
any entered property bill.

- **Delaware.** $63,250 single wages leave $60,000 and $2,944 − $110 = **$2,834**; $63,249 uses the $59,975 midpoint,
  $2,942 and **$2,832**. $28,250 gives $1,002 at the $25,025 midpoint, **$892**. At $5,250, $2,000 of taxable income
  gives $1 of tax, which absorbs $1 of credit; the $404 federal EITC then pays 4.5% = $18 refundable (20% = $81 has no
  tax to offset): **−$18**. At $50,000 the 60-year-old keeps two credits, **$1,990**, against **$2,100** at 59. A
  childless joint couple at $70,000/$30,000 owes $3,389 + $1,100 − $220 = **$4,269** separately against $4,935 jointly.
  At $200,000 paid leave stops at **$738** and tax is **$11,859**. The payroll expectation caps each worker at
  $184,500 before adding their wages. A head of household at $15,000 with two children has
  $346 of tax and $330 of credits; the $6,010 federal EITC gives 4.5% = $270 refundable against a $16 offset:
  **−$254**.
- **Florida.** A $500,000 single earner and a joint family with a child both owe **$0** state income tax.
- **Georgia.** $15,000 single is fully deducted. $19,999 leaves $4,999 at 4.99%, $249, less the $5 low-income credit:
  **$244**. $20,000 leaves $5,000 and **$250** with no credit. A joint $60,000 couple with a five-year-old owes $1,248
  less $250, **$998**; with a six-year-old **$1,248**. A 62-year-old with $40,000 excludes $5,000, **$998**, against
  **$1,248** at 61.
  - A head of household on $60,000 with a federally qualifying five-year-old deducts $15,000 and $5,000.
    The $40,000 balance at 4.99% gives **$1,996** at six months of custody. Seven months and a full year each
    qualify for $250 and owe **$1,746**. The missing threshold had left the qualifying case incomplete.
    [Georgia DOR custody guidance][ga-child] · [Signed HB 463][ga-2026]
  - A $200,000 owner with $20,000 interest and $15,000 property tax deducts $30,000 under the $10,000 SALT cap.
    The $170,000 balance at 4.99% gives $8,483 before credits. The $300 itemizer credit leaves **$8,183**.
    [Signed SB 56][ga-itemizer] · [Signed HB 463][ga-2026] · [SALT add-back][ga-salt]
- **North Carolina.** $12,750 single is fully deducted; $12,762 gives $0.48, **$0**, and $12,763 $0.52, **$1**. A joint
  $40,000 earner with a child deducts $3,000, **$459**; at $40,001 $2,500, **$479**. A head of household deducts $2,500
  at $45,000, **$933**, and $2,000 at $45,001, **$953**. A $100,000 owner with $25,000 interest and $5,000 property
  tax is capped at $20,000, **$3,192**; with $12,000 and $3,000 the $15,000 itemizes, and $85,000 × 3.99% = $3,391.50
  rounds up to **$3,392**.

### Mutation checks

Each of 47 isolated mutations of the four columns fails a targeted household, probe or reference assertion besides the
byte check (script run with each file restored afterwards).

| State | Mutations |
| --- | --- |
| DE | Standard single, joint, separate; 6.6%, 5.55% and 2.2% rates; $60,000 band start; table limit; $50 bin; personal and age credits; age 60; refundable and nonrefundable EITC; paid-leave rate and cap; Wilmington share; gasoline; ACS taxes |
| FL | Sales 6.98%; gasoline; ACS taxes; median owner value |
| GA | 4.99%; standard single and joint; dependent; SALT cap single and separate; exclusion age and cap; under-six amount and age; $5 band; $20,000 cutoff; suspension fuel; sales |
| NC | 3.99%; standard single, joint, head of household; $20,000 cap; child amount and band; head-of-household multiplier; October fuel; sales |

### Known engine gap

**Delaware combined-separate with dependents.** PIT-RES filing status 4 lets federal joint filers compute Delaware tax
separately on one return, allocating dependents. `src/us/engine/state/base/regions/sa/rules.ts` (`delawareRule`)
offers that candidate only when the couple has no dependents, and the base throws for dependents, so a family keeps the
joint return without a coverage gap. The moved renting family is overtaxed by $683 ($4,495 against $3,812). The
P6a-sa review recorded dependent allocation as a coverage limit; it should become a 1-state engine issue, either
allocating dependents (the personal credit follows each dependent; the EITC goes to the spouse with the greater tax) or
returning a coverage gap. [Credits][de-credits]

### Open questions and limits

- Signed HB 463 confirms Georgia's 2026 rate and deduction amounts. The SALT cap and the 2024 low-income table are
  carry-forward estimates.
- Delaware's paid-leave line assumes a covered employer that withholds the maximum 50% share; the Wilmington share is a
  statewide average; the table limit is carried from the 2025 table.
- Delaware's §1106(b)(2) low-income subtraction is unmodeled. Its age provision overlaps the contract. For example,
  a 62-year-old single adult with $2,400 in wages meets the age, earned-income and AGI limits for the $2,000
  subtraction. The $3,250 standard deduction already reduces taxable income to zero in that case.
  [Delaware Code §1106(b)(2)][de-base]
- Georgia's non-wage retirement income is outside the wage-only contract.
- Florida's homestead, senior, veteran and responder exemptions and North Carolina's homestead exclusions and circuit
  breaker are stored as unmodelled housing programs. Delaware's and Georgia's dependent-care credits, North Carolina's
  repealed one and the other narrow credits are stored unmodelled, as the collector note lists.
- Sales defaults are the Tax Foundation combined rates and ACS, FHWA and IRS proxies stay estimated, as in the
  [collector note][collector-note].

[collector]: https://github.com/yuorme/tax-visualizer/pull/445
[collector-note]: https://github.com/yuorme/tax-visualizer/blob/e5c15f62c23d13b2a32b29edd7386f59c5392011/docs/verification/2026/us/p4-sa.md
[p6a-sa]: p6a-sa.md
[p6c-sa]: p6c-sa.md
[p8b]: p8b.md
[sc-1]: p414-south-central.md#independent-household-calculations
[goldens]: ../../../../tests/us/p414-south-atlantic/golden-batch1.json
[ga-salt]: ../sources/p414-ga-salt-addback.txt
[ga-return]: ../sources/p4-sa-ga-return.txt
[ga-2026]: https://gov.georgia.gov/document/2026-signed-legislation/hb-463/download
[ga-itemizer]: ../sources/p6c-sa-ga-itemizer-law.txt
[ga-child]: ../sources/p4-sa-fix-ga-child-credit.txt
[ga-low]: ../sources/p4-sa-ga-low-table.txt
[ga-suspension]: ../sources/p4-sa-ga-suspension.txt
[de-rates]: ../sources/p4-sa-de-law-rates.txt
[de-base]: ../sources/p4-sa-de-law-base.txt
[de-examples]: ../sources/p4-sa-de-tax-rates.txt
[de-credits]: ../sources/p4-sa-fix-de-personal-credit.txt
[de-leave]: ../sources/p4-sa-de-leave.txt
[fl-no-income]: ../sources/p4-sa-fl-no-income.txt
[nc-rate]: ../sources/p4-sa-nc-rate.txt
[nc-deductions]: ../sources/p4-sa-nc-deductions.txt
[nc-child]: ../sources/p4-sa-nc-child.txt
[nc-suspension]: ../sources/p4-sa-nc-suspension.txt
[sales-defaults]: ../sources/p4-sa-sales-defaults.txt
