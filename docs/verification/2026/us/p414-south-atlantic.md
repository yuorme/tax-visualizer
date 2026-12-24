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

**Delaware renting family (#587).** The spouses have $55,000 and $40,000 of income after payroll deductions.
The joint return taxes $95,000 − $6,500 = $88,500. Its $4,824.50 tax rounds to $4,825, less three $110 credits,
giving the $4,495 pinned by #586. Under status 4 each deducts $3,250. The $51,750 and $36,750 table rows give
$2,487 and $1,655. With one adult credit per column and the child's credit claimed once, Delaware tax is
**$3,812**. Federal standard filing keeps federal tax at $4,843. Add FICA of $7,650, paid leave of $400 and
Wilmington tax of $90.16 for **$16,795.16** yearly, down $683 from $17,478.16. The household golden now checks
the winning return, including its taxable incomes, estimated payment, score and yearly total.
[Resident form p. 2][de-form] · [Instructions pp. 5, 8–10][de-instructions] · [Tax table][de-table-587]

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
| TX renting family | $16,795.16 | $13,330.60 | $16,385.80 | $16,046.00 |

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

### Delaware status 4 verification (#587)

The 2026 calculation carries forward the 2025 PIT-RES instructions. Page 5 permits federal joint filers to compute
two columns. Line 27a gives each spouse a personal credit and divides federal dependents between columns in whole
$110 credits. Line 27b keeps the age credit with its spouse. Line 34 assigns the joint federal EITC once to the
spouse with higher **line 23 taxable income**. Schedule II limits the 20% option to that spouse's line 33 balance
and pays the 4.5% refundable option if it is at least as large. For equal taxable incomes the instructions give
no tie-breaker. The model uses the larger remaining balance, then the primary filer on an exact tie.
The archived collector's EITC parameter text said “higher Delaware liability”; the production file now says line 23
taxable income, and the archived copy under `tests/us/p6c-sa/` is left as collected.
[Form p. 2][de-form] · [Instructions pp. 8–10][de-instructions] · [30 Del. C. §§1110, 1117][de-credits]

**Statute versus instructions.** 30 Del. C. §1117(b) says that for spouses who file a joint federal return but
determine their Delaware taxes separately, the credit “may only be used by the spouse with the greater tax otherwise
due, computed without regard to this credit.” The explicit PIT-RES line 34 and PIT-RSS line 12 instructions assign
the credit by line 23 taxable income, and the department's forms are what a filer follows, so they govern here.
Where tax is read as the line 26 schedule tax, the two agree except inside one $50 table row. The model does not
read §1117(b) as the line 33 balance.

*Known limit.* The line 33 balance subtracts personal credits, so when exactly one spouse is 60 or over the two
readings can pick different spouses. Wages $20,000 / $22,000 with one child and the higher earner aged 62: the
instructions give the higher earner the EITC, a $462 offset, and the other spouse owes $366. Under the line 33
reading the lower earner, whose balance is larger, claims a $476 offset and the higher earner owes $352. The rule is
unchanged; the difference is $14 here and the instructions' reading is kept.
[Statute text](../sources/p4-sa-fix-de-personal-credit.txt)

Line 27a uses attested federal dependent status, including an eligible other dependent with an ITIN.
EITC-child eligibility alone adds no exemption. Line 34 uses the federal award, including its SSN, age and
residence tests. Delaware adds no second birth-year or residence test. Line 31, the separate dependent-care
expense credit, belongs to the lower-income column and requires Form 2441. Care expenses remain outside the
household inputs. [Instructions pp. 8–10][de-instructions]

- **First dollar status 4 wins.** One spouse earns $80,000 and the other $4,924 or $4,925, with one dependent.
  Filing jointly, line 23 is $78,424 or $78,425. Add $2,943.50 to 6.6% of the excess over $60,000, rounding the
  excess tax to cents first. The results round to $4,159 and $4,160. Less $330 gives $3,829 and $3,830.
  Separately, the lower earner owes zero. The other has $76,750 taxable and owes $4,049 − $220 = $3,829.
  Joint wins the tie at $4,924. Status 4 saves its first dollar at $4,925. The childless $70,000/$30,000 control
  still owes $4,269. [Rate examples][de-examples] · [Tax table][de-table-587]
- **Divide two dependents.** At wages of $13,250/$13,251 the separate table taxes are $262 each.
  The one-per-column allocation uses all $440 of personal credits. The federal two-child plateau is $7,316 and
  the $329 refundable option exceeds the higher earner's $42 remaining tax. Total Delaware tax is
  $42 + $42 − $329 = **−$245**. Putting both dependents on one column wastes $68.
  [Tax table][de-table-587] · [Federal limits][irs-2026]
- **Claimant and liability cap.** Reverse those wages and use one child. The first column claims the dependent
  on an allocation tie. Its $10,001 taxable income exceeds $10,000, though its $42 balance is below $152.
  Its refund is 4.5% × $4,427, or $199, giving **−$5** across both columns. At $20,001/$20,000 the $16,750
  table row gives $586 each. Federal EITC is $4,427 − 15.98% × ($40,025 − $31,160), rounded to $3,010.
  Put the dependent on the lower earner. The higher earner uses $476 of the $602 offset and the lower owes
  **$366**. At $20,000 each the primary can claim the dependent and the second spouse takes the $476 offset.
  [Instructions p. 10][de-instructions] · [Tax table][de-table-587] · [Federal limits][irs-2026]
- **Rounding.** At $6,150 combined wages with one child, the federal $6,175 midpoint at 34% yields $2,099.50,
  rounded to $2,100. With no Delaware tax to offset, the $94.50 refund rounds up to **$95**.
  [Instructions pp. 4, 10][de-instructions] · [Federal limits][irs-2026]

- **Equal line 23 and an age credit.** Two goldens pin the tie-break's use of each spouse's age credit. Wages
  $12,000 each less the $3,250 separate standard give $8,750 taxable, and the $8,750–$8,800 table row gives $213
  per column. The federal EITC reads AGI $24,000 in the $24,000–$24,050 row, midpoint $24,025.
  - *No dependents, primary aged 62.* Childless joint EITC is $664 − 7.65% × ($24,025 − $18,140) = $213.8, **$214**.
    The 20% option is $43 and the 4.5% option $10. The primary's personal credits are $110 + $110 age = $220, so
    the primary's balance is max(0, $213 − $220) = $0 and the second spouse's is $213 − $110 = $103. The second
    spouse claims the $43 offset. Total: $213 + $213 − $213 (applied, capped at tax) − $110 − $43 = **$60**.
    Dropping the other spouse's age credit makes the primary's balance look like $103 when the second spouse is
    evaluated, so that column ties and loses to the primary, while the primary column sees $0 against $103. Nobody
    claims, and the result is $426 − $213 − $110 = $103.
  - *One child, second spouse aged 62.* The one-child federal credit is the $4,427 plateau. Each column has $213
    tax. With the child on the primary, both columns have $220 of personal credits, applied $213 each, so the
    balances tie at $0 and the primary claims. The 4.5% option is $199.2, **$199** refundable, and the offset is $0.
    Total $213 + $213 − $213 − $213 − $199 = **−$199**. Putting the child on the second spouse gives −$96, so the
    allocation above wins. Dropping the other spouse's age credit makes the second spouse look like $103 to the
    primary's column, which then does not claim, and the tie fails for the second spouse. Nobody claims, and the
    result is −$96 from the second allocation.

  [Tax table][de-table-587] · [Instructions p. 10][de-instructions] · [Federal limits][irs-2026]

Twelve scratch mutations each failed a targeted assertion. They reinstated the family exclusion, restricted the
dependent splits, duplicated or miscounted dependents, lost the split between passes, changed the EITC claimant
or the equal-income tie, dropped the other spouse's age credit from that tie, pooled the EITC limit, or truncated
the refund. The original direct-base family rejection now verifies both taxable columns.
[Status 4 goldens](../../../../tests/us/p587/golden.json)

[de-form]: ../sources/p587-de-pit-res.txt
[de-instructions]: ../sources/p587-de-pit-res-instructions.txt
[de-table-587]: ../sources/p4-sa-fix-de-table.txt

### Open questions and limits

- Signed HB 463 confirms Georgia's 2026 rate and deduction amounts. The SALT cap and the 2024 low-income table are
  carry-forward estimates.
- Delaware's paid-leave line assumes a covered employer that withholds the maximum 50% share; the Wilmington share is a
  statewide average; the table limit is carried from the 2025 table.
- [Delaware's senior worksheet](p856.md) now includes the §1106(b)(2) low-income subtraction. For example,
  a 62-year-old single adult with $2,400 in wages meets the age, earned-income and AGI limits for the $2,000
  subtraction. The $3,250 standard deduction already reduces taxable income to zero in that case.
  [Delaware Code §1106(b)(2)][de-base]
- [The 2026 senior worksheet](p843.md) extends Georgia to qualified retirement payments and benefits.
- The original import left Florida and North Carolina housing relief unmodelled. The senior examples now use
  [assumed Florida assessments](p771.md) and [North Carolina's approved exclusion](p843.md).
  Delaware's and Georgia's dependent-care credits, North Carolina's
  repealed one and the other narrow credits are stored unmodelled, as the collector note lists.
- Sales defaults are the Tax Foundation combined rates and ACS, FHWA and IRS proxies stay estimated, as in the
  [collector note][collector-note].

## Batch 2 · Maryland, South Carolina, Virginia and West Virginia

The four columns, 14 default-input packets (Maryland's and West Virginia's include local income), their 14 derived
outputs and 56 publisher extracts come from the same collector commit.
`tests/us/p414-south-atlantic/imports-batch2.json` pins all 88 SHA-256 hashes, with a production hash for each of the
four changed columns. The columns and packets cite 68
sources: 12 were registered by batch 1, so `data/us/2026/sources.yaml` appends the other 56 collector records in
collector order, four supplement sources and three Maryland statutes for the review findings. `INDEX.md` records
the cached extracts. Batch 1 merged before the review fix round. DC comes in batch 3.

### Batch 2 reviewed changes

- **Federal subtraction program (all four).** As in batch 1, `md-`, `sc-`, `va-` and `wv-no-federal-tax-subtraction-v1`
  are not engine programs and made every household a coverage gap. Each is now `program: verified-zero`; the id,
  evidence and zero are unchanged.
- **South Carolina under-six cutoff (SC only).** The SC base rule reads `additional-dependent-age-exclusive`, which the
  P6a-sa fixture added for #445. The SC1040 instructions allow the extra deduction for each dependent "who had not
  reached the age of 6 by December 31". Base programs cannot take a supplement file, so the column gains the field
  with the collector's existing SC1040 evidence. [SC1040 instructions][sc-instructions]
- **Combined sales defaults.** South Carolina uses 6% + 1.49%, Virginia 5.30% + 0.47% and West Virginia 6% + 0.59%.
  Virginia's 5.30% includes its mandatory 1% local levy. The local components are January 1 population-weighted
  averages carried through the year, so the combined rates are marked derived and estimated. The rates and
  household totals stay the same. [January rate table][sales-defaults]
- The import test derives the four reviewed paths from actual bytes compared with the collector hashes. A mutation
  to the South Carolina driving output fails with just a production hash and also fails with both review fields.

### Batch 2 supplements

`data/us/2026/credit-parameters/MD.yaml` and `WV.yaml` add the credit fields the P6c-sa fixture added for #445, with
the same values, re-sourced from newly cached publications:

- **Maryland homeowners' credit.** `minimum-credit` $1: Tax-Property §9-104(j)(2) grants no credit below $1.
  [§9-104][md-owner]
- **Maryland renters' credit.** The 2026 RTC-1 application tests age 60 by December 31, 2025, or a dependent under 18,
  and at least six months of 2025 rent, so ages look back one year. Chart 2 lists 2025 income limits of $21,150 for two
  persons rising $5,500 per person through nine; the $15,650 one-person intercept and $5,500 increment are marked
  derived estimates. §9-102(h) sets the income contribution at 0% of the first $4,000, 2.5% of the next $4,000 and 5.5%
  above $8,000; §9-102(i)(4) grants no credit below $1. [RTC-1][md-rtc1] · [§9-102][md-renter]
- **West Virginia.** §11-21-22a sets the married-separate family credit threshold at 50% of the poverty guideline
  plus $1,350, as illustrated by FTC-1 Table 2. §11-21-23(b) does not refund excess homestead credit below $10.
  [§11-21-22a][wv-family-definitions] · [IT-140][wv-instructions] · [§11-21-23][wv-heptc]

### Batch 2 rules checked against the publications

- **Maryland.** 2%, 3% and 4% on the first $3,000, 4.75% to $100,000 single ($150,000 joint), then 5% to 6.5%, with
  6.25% and 6.5% above $500,000 and $1,000,000 single ($600,000 and $1,200,000 joint); the 2025 schedule gives $27,135
  at $500,000. Below $100,000 of taxable income the table taxes each $50 row's midpoint, except the printed $0 for
  $0–$50.
  The 2026 MW507 gives a $3,400 standard deduction; the $6,850 joint and head-of-household amount is the collector's
  chained-CPI estimate. Exemptions are $3,200 per person up to $100,000 single ($150,000 joint) of federal AGI, then
  $1,600, $800 and nothing. The two-income subtraction is the lesser spouse's income up to $1,200. Itemizers remove
  income taxes and lose 7.5% of federal AGI above $200,000. The child credit is $500 per child under six, less $50 per
  started $1,000 of AGI above $15,000. The EITC is 50% nonrefundable with a 45% refundable threshold, or 100% for an
  unmarried filer without a qualifying child. Renters receive 15% of rent less the income contribution, up to $1,000.
  FAMLI contributions start in 2027. County and Baltimore City tax is the statewide resident-weighted 2.5636% and
  0.2655% of gross at the $75,000 benchmark (collector derivation, estimated). Gasoline is 46.21¢ to June and 46.81¢
  from July. [Booklet][md-return] · [MW507][md-allowances] · [Child credit][md-child] · [Renters][md-renter-page]
- **South Carolina.** Information Letter 26-23 applies 1.99% to taxable income below $30,000 and 5.21% less $966 from
  $30,000, with the SC1040TT table below $100,000. The SCIAD is $15,000 single, $22,500 head of household and $30,000
  joint, reduced by its share of AGI between $40,000 and $95,000 ($60,000–$142,500; $80,000–$190,000), the reduction
  floored to $10. Dependents get $5,040, and $5,040 more before age six. The two-wage-earner credit is 0.7% of the
  lower earner's income up to $50,000 ($350); the EITC is 125% of federal up to $200, nonrefundable. Gasoline is 28.75¢.
  [IL 26-23][sc-changes] · [SC1040 instructions][sc-instructions] · [SC1040TT][sc-table]
- **Virginia.** 2%, 3%, 5% and 5.75% from $0, $3,000, $5,000 and $17,000. The standard deduction stays $8,750 and
  $17,500 for 2026; exemptions are $930; the filing threshold is $11,950 ($23,900 joint). The spouse tax adjustment is
  capped at $259; the instructions' example ($47,000 joint taxable, $12,000 for one spouse: $2,445 less $220)
  reproduces.
  Itemizers follow the federal choice, remove income taxes, deduct property tax without the SALT cap, and above
  $340,750 single lose the lesser of 3% of the excess and 80% of the limited items, with the income-tax modification
  reduced by the same ratio to three decimals. The low-income credit is $300 per person; the EITC is 20% refundable.
  Gasoline is 41.6¢ to June and 42.4¢ from July. [Instructions][va-resident] · [Schedule A][va-schedule-a] ·
  [Worksheet][va-a-form]
- **West Virginia.** 2.11%, 2.81%, 3.16%, 4.22% and 4.58% from $0, $10,000, $25,000, $40,000 and $60,000 ($975.25 on
  $30,000 separately). The 2026 table is the collector's projection: the 2025 bins at 2026 rates, midpoint rounded,
  estimated. Exemptions are $2,000 each, and earned income is excluded when federal AGI is $10,000 or less ($5,000
  separate). The family tax credit is 100% up to the poverty line, falling 10 points per $300 to 10% at poverty plus
  $2,700 (upper bounds inclusive). The homestead excess credit is property tax above 4% of income, up to $1,000, for
  AGI up to 300% of poverty. Municipal service fees are flat per-worker charges, averaged statewide as 0.0257% of gross
  and not deducted as income tax. Gasoline is 35.7¢. [Code][wv-law] · [IT-140][wv-instructions] · [HEPTC][wv-heptc]

### Batch 2 household calculations

Federal lines, gallons and FICA follow batch 1. Property is ACS B25090 ÷ B25082 × $400,000.

**Maryland owner.** County and city tax are 2.5636376% and 0.2655047% of $101,000: $2,589.273928 and $268.159774.
Property is $3,649.730779. Federal Schedule A takes $18,000, $3,518 state tax, the local $2,857.433702 and property:
$28,025.16. Maryland removes $6,375 of income taxes from the rounded $28,025, leaving $21,650; with the $3,200
exemption, taxable income is $75,150 and the $75,150–$75,200 row gives **$3,518** (midpoint $90 + 4.75% × $72,175).
Federal taxable income is $71,974.835519 and the $71,950 row gives $10,547. Sales are $1,200 and gasoline at 46.512466¢
(day-weighted) is $158.195857, for **$29,642.94**.

**Maryland renting family.** The lesser spouse's $40,000 allows the full $1,200 subtraction: $95,000 − $1,200 − $6,850 −
3 × $3,200 = $77,350, and the row gives **$3,623**. The child is eight (no child credit), there is no federal EITC and
the household is far above the renters' income limit. Local tax on $104,000 is $2,942.31 and sales $720, for
**$19,778.31**.

**South Carolina owner.** AGI reaches the $95,000 end, so there is no SCIAD and $100,000 uses the schedule:
5.21% × $100,000 − $966 = **$4,244**. Federal itemizing takes $18,000 + $4,244 + $1,797.480483, leaving
$75,958.519517 and $11,427. Sales at 7.49% are $1,498 and gasoline $97.783053, for **$26,776.84**. The renting family's
SCIAD is $30,000 − $4,090 ($4,090.91 floored), $25,910; with one $5,040 dependent, $64,050 is in the $64,000–$64,100
row, $2,371, less the 0.7% × $40,000 = $280 two-wage-earner credit: **$2,091** and **$15,482.80**.

**Virginia owner.** Virginia Schedule A takes $18,000 + $4,230 + $3,025.873907, rounded $25,256, less the $4,230 of
income tax: $21,026. With the $930 exemption, $78,044 gives $720 + 5.75% × $61,044 = **$4,230**. Federal taxable income
is $74,744.126093 and $11,152. Sales at 5.77% are $1,154 and gasoline at 42.003288¢ is $142.859468, for **$27,417.31**.

**Virginia renting family (engine gap).** Jointly, $95,000 − $17,500 − 3 × $930 = $74,710 gives $4,038. On the spouse
tax adjustment worksheet the smaller share, $40,000 − $930 = $39,070, exceeds $17,000 and taxable income exceeds
$34,000, so the adjustment is $259: **$3,779**, and the yearly total should be **$16,964.40**. Two status-3 returns
would cost $3,780 or $3,781 depending on who claims the child. The engine's separate-return candidate stops at the
unallocated dependent and the whole household returns a coverage gap; see below.

**West Virginia owner.** $98,000 is in the $98,000–$98,050 row: **$3,692**. The homestead credit is zero (4% of income
exceeds the bill, and AGI exceeds 300% of poverty). The 0.0256966% municipal fee, $25.953596, is not a deductible income
tax, so federal Schedule A takes $18,000 + $3,692 + $1,873.977522, leaving $76,434.022478 and $11,526. Sales are
$1,318 and gasoline $121.421043, for **$26,269.93**. The renting family's $89,000 row gives **$3,280**; $95,000 is far
above the $30,020 family-credit limit. Fees are $26.724495 and sales $790.80, for **$16,590.52**.

| 2026 yearly tax | MD | SC | VA | WV |
| --- | ---: | ---: | ---: | ---: |
| NY owner | $29,642.94 | $26,776.84 | $27,417.31 | $26,269.93 |
| TX renting family | $19,778.31 | $15,482.80 | $16,964.40 (engine gap) | $16,590.52 |

The [goldens][goldens-2] pin the same fields as batch 1, and an independent script reproduced every value from the
column parameters without the engine.

### Batch 2 edge-case probes

Probes use whole-dollar wages with no premiums, deferrals, spending or miles. Each pins taxable income, schedule tax,
the named credits and state tax, local lines as the default shares of gross, and the yearly total.

- **Maryland.** Single $100,000 keeps the $3,200 exemption: $93,400, **$4,385**; $100,001 gets $1,600: $95,001,
  **$4,461**. $104,999 uses the last row, **$4,696**; $105,000 reaches $100,000 and the schedule, $4,697.50, **$4,698**.
  Joint $50,000/$30,000 subtracts the capped $1,200, **$3,062**; $50,000/$900 subtracts $900, **$1,694**.
  A $250,000 owner with $30,000 interest and a $10,000 bill removes $17,839 of income taxes and loses $3,750:
  $213,750, **$10,766**. The four refund-only cases and the senior-dependent boundary are detailed below.
  At taxable income of $500,000, $500,007 and $500,008, the schedule gives $27,135, $27,135.4375 and $27,135.50,
  rounding to **$27,135**, **$27,135** and **$27,136**. At $49,999 and $50,000 taxable, the state rows give $2,321 and
  $2,324 and the published Anne Arundel single-filer rows show **$1,349** and **$1,351**. The probe checks the default
  local charge against gross, then enters each published county bill as an effective-gross override and checks its
  inclusion in federal SALT. [Maryland tax tables][md-tables]
- **South Carolina.** Joint $59,999 and $60,000 leave $29,999 and $30,000 taxable, in rows **$596** and **$600**.
  Single $40,036 reduces SCIAD
  by $9.82, floored to $0: $25,036; $40,037 by $10.09, floored to $10: $25,047, both **$498**. $94,999 keeps $10 of
  SCIAD, **$3,981**; $95,000 none, **$3,986**; $99,999 uses the last row, **$4,241**. Joint $60,000/$20,000 with a
  five-year-old deducts $10,080, $1,115 less $140, **$975**; with a six-year-old $5,040, **$1,236**. Joint
  $60,000/$60,000 keeps $19,100 of SCIAD: $100,900 on the schedule, $4,291 less the capped $350, **$3,941**.
- **Virginia.** Single $11,949 is below the $11,950 threshold, so 20% of the $583 federal EITC is refunded: **−$117**;
  at $11,950 the $45 tax less $116: **−$71**. At $15,000 the $300 low-income credit clears $136: **$0**. A head of
  household at $20,000 with a child owes $340; the 20% refundable EITC ($885) beats the $600 low-income credit:
  **−$545**. Joint $50,000/$50,000 owes $4,379 less the $259 adjustment, **$4,120**. A $100,000 owner with $10,000
  interest deducts the whole $45,000 bill although federal SALT stops at $40,400: $44,070, **$2,277**. A $600,000
  owner with $20,000 interest and a $30,000 bill: the federal cap falls to $11,900; Virginia's limited items are
  $61,900, the limitation is 3% × $259,250 = $7,778 (ratio 0.126), and the income-tax modification is $10,401:
  $555,349, **$31,675**.
  A single 24-year-old without children qualifies for the low-income credit at $15,960, clearing **$184**, and
  owes the full **$184** at $15,961. The Form 760 age worksheet for a single eligible filer gives $12,000 at
  $50,000 AFAGI, $11,999 at $50,001, $1 at $61,999 and zero at $62,000. The January 1 birthday case is detailed below.
  [Form 760 instructions][va-resident]
- **West Virginia.** $10,000 single excludes all earned income: **$0**; $10,001 is $8,001 taxable, $170, cleared by the
  family tax credit. $101,999 uses the last row, **$3,781**; $102,000 the schedule, $3,782.50, **$3,783**. A $40,000
  owner owes $1,043; a $2,500 bill gives $900 of homestead credit, **$143**, and $3,000 the $1,000 cap, **$43**. At
  $47,880 (300% of poverty) the credit stays, **$354**; at $47,881 it is lost, **$1,354**. A $12,000 owner's tax is
  cleared by the family credit, so a $1,500 bill refunds $1,000 (**−$1,000**), $489 leaves $9 unrefunded (**$0**) and
  $490 refunds **$10**. A joint family of three at $27,620 gets 90%, $538 − $484 = **$54**; at $30,020, 10%, **$545**;
  at $30,021 nothing, **$606**.
  The bins on either side of the $10,000, $25,000, $40,000 and $60,000 bracket boundaries give $210/$212,
  $631/$633, $1,106/$1,108 and $1,949/$1,952 using the projected 2026 table. The $24,900–$25,000 row uses its actual
  $24,950 midpoint, which gives $211 + 2.81% × $14,950 = $631.095.

### Batch 2 federal SALT row checks

Each homeowner earns $80,000, pays $18,000 of mortgage interest and itemizes income tax. At each listed property bill
the state calculation puts federal taxable income exactly at $55,000. One more dollar of property tax leaves
$54,999. The two federal rows use midpoints of $55,025 and $54,975. The single-filer schedule is $1,240 + $4,560
plus 22% over $50,400 and gives federal tax of **$6,818** and **$6,807** after rounding. [2026 federal rates][irs-2026]

| State | Property bill | State taxable | Published method and payment into federal SALT |
| --- | ---: | ---: | --- |
| MD | $1,953 | $56,847 | $56,800 row gives $2,647. The 3% county override adds $2,400, for $5,047. |
| SC | $4,009 | $75,900 | $75,900 row gives $2,991. The rate formula at $75,900 would give $2,988.39. |
| VA | $3,975 | $57,095 | $720 + 5.75% × $40,095 = $3,025.4625, rounded to $3,025. |
| WV | $4,224 | $78,000 | Projected $78,000 row gives $2,776. The municipal service fee stays out of SALT. |

For Maryland and Virginia the extra dollar also lowers state taxable income by $1. Maryland stays in its table row
and Virginia stays at the same rounded tax. The federal checks use the actual preliminary payment, taxable income,
and regular tax. [Maryland tables][md-tables] · [SC1040TT][sc-table] · [Form 760][va-resident] ·
[IT-140][wv-instructions]

### Batch 2 mutation checks

Eight tests change one loaded parameter at a time and verify that the named assertion rejects the result.
The rounded federal SALT payment assertion rejects $1 increases in the Maryland $56,800, South Carolina $75,900 and
West Virginia $78,000 rows and 5.76% in Virginia's top bracket. Four other assertions reject a Maryland county gross
rate of 2.5%, a South Carolina $20 SCIAD rounding increment, a Virginia one-person poverty threshold of $15,959 and
a West Virginia $11 HEPTC refund floor. The mutations run on copies of the production columns.

### Batch 2 known engine gaps

[Maryland and Virginia return corrections and recalculations (#612)](p612-md-va-gaps.md)

**Maryland refund-only filers.** §10-805 applies the federal filing requirement to these ordinary-wage households.
Gross wages are below the 2026 thresholds of $16,100 single and $24,150 head of household. §10-809 exempts them from
income tax and allows them to file for refundable credits. The Maryland base rule never signals
`belowFilingThreshold`, so the engine runs the schedule and subtracts its tax from refundable EITC. With zero
liability, worksheet 18A.1 gives the childless filer the full $575 federal EITC. Worksheet 21A gives each parent
45% × $4,427, rounded to $1,992. The parents retain the $1,000 renters' credit and their $500, $450 or zero child
credit. The rent calculation is 15% of $21,864 less the household contribution, capped at $1,000.
[§10-805][md-filing-law] · [§10-809][md-no-liability] · [IRS filing thresholds][irs-filing] · [Form 502][md-return]

| Refund-only household | Engine schedule tax | Engine refund → return refund |
| --- | ---: | ---: |
| Single, $12,000 | $205 | $370 → $575 |
| Head of household, $15,000, age-five child | $43 | $3,449 → $3,492 |
| Head of household, $16,000, age-five child | $81 | $3,361 → $3,442 |
| Head of household, $16,000, age-six child | $81 | $2,911 → $2,992 |

**Maryland local liability.** The $15,000 parent has $384.545633 county and $39.825709 city tax from the current
$75,000 benchmark rates. Their combined **$424.37** includes rounding once at the total. The refund-only return has
**$0** net local liability. Even applying Form 502's local formula to the engine's $1,750 taxable base, the local
EITC clears the bill. At a representative 3.2%, the tentative local tax is $56 and worksheet 19B gives
$4,427 × 0.32 = $1,416.64 of nonrefundable credit. A statewide rate change would affect all wages. The model needs
the filing gate and locality-specific taxable-income methods and credits. [§10-809][md-no-liability] ·
[Local worksheet][md-return]

**Maryland senior dependent.** At $80,000 of head-of-household wages, two $3,200 exemptions and the $6,850 standard
deduction leave $66,750. The table midpoint $66,775 gives $90 + 4.75% × $63,775 = $3,119.3125, or **$3,119**.
§10-211(b)(2) doubles the exemption for a qualifying dependent age 65 or older, subject to the same AGI bands
under §10-211(c). At age 65 another $3,200 leaves $63,550. Its midpoint $63,575 gives **$2,967**, down $152.
The Maryland base rule counts the dependent once at both ages. [§10-211][md-dependent-law] · [Tax tables][md-tables]

**Virginia Schedule A line 5a.** A single homeowner on $548,001 with $18,000 interest and a $4,444 property bill
has a federal SALT cap of $40,400 − 30% × ($548,001 − $505,000) = $27,499.70. Virginia rounds line 5a to $27,500
before summing $49,944 on worksheet line 10. The $6,218 limitation divided by that total rounds to 0.124.
Lines 13–15 remove $27,500 − $3,410 = $24,090, leaving a $19,636 deduction and $527,435 taxable after the
$930 exemption. The schedule rounds to **$30,070**. The engine carries $27,499.70 into the denominator,
rounds the ratio to 0.125, deducts $19,663 and charges **$30,068** on $527,408. The engine needs to round the
capped line 5a before both worksheet uses. [Schedule A instructions][va-schedule-a] · [Worksheet][va-a-form]

**Virginia January 1 birthday.** At $50,000 of wages the age-only input at 64 gives $40,320 taxable and **$2,061**.
A filer born January 1, 1962 has calendar age 64 on December 31, 2026 and qualifies for both the $12,000 age
deduction and $800 age exemption. With the $8,750 standard deduction and $930 personal exemption, the taxable
amount is $27,520 and tax is **$1,325**. The January 1 flag distinguishes that birthday from later birthdays
in 1962. [Form 760 instructions, Exemptions and line 4][va-resident]

**Virginia spouse allocation (historical Batch 2 results).** The two separate-return candidates surfaced coverage
gaps that also suppressed the joint results.

- The renting family triggered `virginia.dependentAllocation`. The joint state return is **$3,779** after the
  $259 spouse tax adjustment and the hand-calculated yearly total is **$16,964.40**. Assigning the whole dependent
  exemption to either spouse produces arithmetic alternatives of $3,780 or $3,781. In the mixed-residency
  instructions, Form 760 generally requires the spouse claiming a dependent to report at least half the joint
  federal AGI.
- The childless owner couple with $70,000/$30,000 wages, $40,000 interest and a $3,000 property bill triggered
  `virginia.itemizedAllocation`. The joint return deducts the full $43,000 and two $930 exemptions, leaving
  $55,140 taxable. Tax is $2,913 less the $259 spouse adjustment, or **$2,654**. Separate returns need each
  spouse's allowable expenses or confirmation the expenses cannot be accounted for separately, which permits
  allocation in proportion to joint federal AGI.

Both were unranked in Batch 2. The #612 fix preserved the computable joint results and compared separate returns
where allocation can be established. [Form 760 instructions][va-resident] ·
[Current results](p612-md-va-gaps.md#virginia)

### Batch 2 open questions and limits

- Maryland's $6,850 joint and head-of-household standard deduction is an indexed estimate; the 2026 MW507 prints only
  $3,400.
- Maryland's renters' credit uses the ACS gross rent default and assumes unsubsidized housing, as P6c-sa decided.
- West Virginia's 2026 table and its municipal fees (52 weeks per worker) are collector estimates; Virginia's 2026
  Schedule A and Form 760 instructions are draft early releases.
- The original batch excluded age-based items. The [2026 senior worksheet](p843.md) adds South Carolina's
  retirement and age deductions. [Maryland](p856.md) and [Virginia and West Virginia](p857.md) now cover seniors.

### Virginia and West Virginia senior acceptance

Signed renter / owner annual USD. All 16 previously lacked a signed total. The [worksheet](p857.md)
and [regressions](../../../../tests/us/p857/returns.test.ts) cover both spouses and deduction elections,
blindness, January 1, pension and survivor claims, assumed parcels and personal overrides.
West Virginia's single retired owner receives $200 SCTC-A and $40 HEPTC. The independent regional hand CSV
remains pending under [#736](https://github.com/yuorme/tax-visualizer/issues/736).

| Profile | VA | WV |
| --- | ---: | ---: |
| Single retired | 869.90 / 2,369.90 | 1,320.87 / 3,080.87 |
| Joint retired | 1,400.31 / 2,900.31 | 2,121.99 / 4,121.99 |
| Single working | 36,313.65 / 37,813.65 | 35,202.42 / 37,202.42 |
| Joint working | 11,085.04 / 12,585.04 | 11,832.64 / 13,832.64 |

### Delaware and Maryland senior acceptance

Each pair gives signed renter / owner annual USD. All 16 were incomplete before this change.
[Full arithmetic and assumptions](p856.md) and the [regressions](../../../../tests/us/p856/returns.test.ts)
cover both spouses, January 1, blind boxes, pension type, personal claims and both deduction elections.
The single Maryland retiree receives $1,000 on RTC-1, exceeding the other taxes by $179.48.
The regional hand CSV remains pending under [#736](https://github.com/yuorme/tax-visualizer/issues/736).

| Profile | DE | MD |
| --- | ---: | ---: |
| Single retired | 151.86 / 1,651.86 | −179.48 / 3,400.52 |
| Joint retired | 303.71 / 1,803.71 | 1,335.05 / 3,915.05 |
| Single working | 35,207.31 / 36,707.31 | 37,745.94 / 40,325.94 |
| Joint working | 10,891.90 / 12,391.90 | 12,402.57 / 14,982.57 |

### Georgia, North Carolina and South Carolina senior acceptance

All 24 results previously lacked a signed total. Each pair gives renter / owner annual USD.
[Independent state returns and parcels](p843.md) and [targeted tests](../../../../tests/us/p843/returns.test.ts)
cover both orders of a blind joint itemizer, retirement classification and January 1 birthdays.
The regional hand CSV for the national [acceptance gate](p736.md) is still pending.

| Profile | GA | NC | SC |
| --- | ---: | ---: | ---: |
| Single retired | 954.27 / 2,814.27 | 1,433.13 / 2,933.13 | 997.74 / 2,347.74 |
| Joint retired | 1,453.52 / 3,313.52 | 1,983.42 / 3,483.42 | 1,533.60 / 2,883.60 |
| Single working | 34,464.83 / 36,324.83 | 34,943.21 / 36,443.21 | 35,020.68 / 36,370.68 |
| Joint working | 11,092.71 / 12,952.71 | 11,625.97 / 13,125.97 | 10,376.79 / 11,726.79 |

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
[goldens-2]: ../../../../tests/us/p414-south-atlantic/golden-batch2.json
[md-return]: ../sources/p4-sa-md-return.txt
[md-filing-law]: ../sources/p606-md-filing-requirement.txt
[md-no-liability]: ../sources/p606-md-no-liability.txt
[md-dependent-law]: ../sources/p606-md-dependent-exemption.txt
[irs-filing]: ../sources/p4-sc-irs-filing-chart-a.txt
[md-tables]: ../sources/p4-sa-fix-md-complete-tables.txt
[md-allowances]: ../sources/p4-sa-md-allowances.txt
[md-child]: ../sources/p4-sa-fix-md-child-law.txt
[md-renter-page]: ../sources/p4-sa-md-renter-credit.txt
[md-rtc1]: ../sources/p414-md-renter-application.txt
[md-renter]: ../sources/p414-md-renter-statute.txt
[md-owner]: ../sources/p414-md-owner-statute.txt
[sc-changes]: ../sources/p4-sa-sc-changes.txt
[sc-instructions]: ../sources/p4-sa-fix-sc-instructions.txt
[sc-table]: ../sources/p4-sa-fix-sc-table.txt
[va-resident]: ../sources/p4-sa-fix-va-resident.txt
[va-schedule-a]: ../sources/p4-sa-fix-va-schedule-a.txt
[va-a-form]: ../sources/p4-sa-fix-va-a-form.txt
[wv-law]: ../sources/p4-sa-wv-law.txt
[wv-family-definitions]: ../sources/p4-sa-wv-family-definitions.txt
[wv-instructions]: ../sources/p4-sa-fix-wv-instructions.txt
[wv-heptc]: ../sources/p414-wv-heptc-law.txt
[irs-2026]: https://www.irs.gov/irb/2025-45_IRB#REV-PROC-2025-32

## Batch 3 — District of Columbia

2026 coverage is full-year resident ordinary wages. The import starts at collector
`e5c15f62c23d13b2a32b29edd7386f59c5392011`. The [manifest][dc-imports] pins the column, six packet files and
18 extracts. The 24 unchanged files match the collector byte for byte. The column uses the engine's
`verified-zero` federal tax subtraction, cites the noncustodial EITC statute, describes Schedule H's
eligibility and subsidy calculation, marks the combined sales rate estimated, cites OTR for the fuel rates, and
states the employer and employee PFL amounts supported by the cache.
The separate credit and payroll supplements add parameters absent from the collector column. The regional
source file adds the 18 collector records and three supplemental extracts. Shared regional sources already
resolve through the existing registry.

### Batch 3 source checks and estimates

- **D-40.** The taxable floors are $0, $10,000, $40,000, $60,000, $250,000, $500,000 and $1 million, with
  marginal rates of 4%, 6%, 6.5%, 8.5%, 9.25%, 9.75% and 10.75%. OTR's October notice supersedes the estimated
  payment booklet for the standard deduction. It sets $15,000 for single and separate, $22,500 for head of
  household and $30,000 for joint or separate on a combined return. The projected table retains all 2,001
  rows of the latest 2025 D-40, including $6,901 at exactly $100,000. Above that line use Calculation I, which
  gives $6,900 on $100,001. The table and the Calculation F/J form structure are carried forward pending final
  2026 forms with the same statutory brackets. [Rate law][dc-rates] · [OTR notice][dc-notice] · [D-40][dc-d40]
  · [Published table][dc-table] · [Schedule S][dc-schedule-s]
- **EITC.** The refundable credit with children is 85% of the federal credit in 2026. For the childless worksheet,
  7.65% of earned income reaches the shared $664 federal maximum. The projected DC-specific phase-out starts at
  $23,839 and uses 8.48%. The six July-ending metro CPI observations in each window sum to 1,917.196 and 1,872.854.
  Multiplying the 2025 threshold of $23,288 by their ratio gives $23,839.3705, floored to whole dollars as a
  projection. Section 47-1806.04(g) requires a resident parent age 18–30 with a minor child living elsewhere,
  a support order in force for at least half the year, and payment of all current support through a government
  collection unit. Claimants must be ineligible for the ordinary DC childless and federal EITCs. The font-garbled
  2025 Schedule N cache cannot verify the printed day count or multiplier. The probe uses an estimated 183 days,
  rounding up half of 365 days under §47-1806.04(g). Its estimated 85% multiplier comes from that subsection's
  reference to the 2026 credit in subsection (f). The final 2026 Schedule N is pending.
  [Credit law][dc-eitc] · [D-40 worksheet][dc-d40] · [CPI][dc-cpi]
  · [Schedule N][dc-schedule-n] · [Federal 2026 parameters][irs-2026] · [Final 2026 forms #686][dc-final-forms]
- **Child credits.** Keep Child Care Affordable refunds eligible payments up to $1,225 per child. DC taxable
  income can be at most $184,300 for single, head and joint or $92,100 for separate returns. A $1 increase over
  the applicable ceiling ends eligibility. The child is under four on September 30. August 31 ends qualifying
  services for a child who meets the pre-K enrollment age. Other eligible children can use later services.
  The live DC Code page for §47-1806.17 still displays the $420 credit for up to three children under six and its
  $20 reduction per $1,000 or part above the threshold. The page has no repeal marker. Law 26-55 (Act 26-148,
  effective December 6, 2025) repealed the section, with the repeal applicable as of October 1, 2024. Temporary
  Law 26-89 attempted to restore a $1,000 credit
  per child under 18, down $50 for every $1,000 or part above $55,000 single/head, $70,000 joint/combined, or
  $35,000 separate. Public Law 119-78 disapproved the temporary restoration. The full-year default remains an
  estimated $0 pending the final D-40. The historical phase-out stays in the deferred supplement.
  [Child care law][dc-care-dates] · [OTR notice][dc-notice] · [Live DC Code][dc-child-credit-live]
  · [Cached original credit][dc-child-credit]
  · [Repeal][dc-repeal] · [Temporary law][dc-temporary]
  · [Disapproval][dc-disapproval]
- **Schedule H.** Subtract 3%, 4% or 5% of the entire federal AGI for the bands beginning at $0, $25,000 and
  $52,000 from the property bill or 20% of rent. The refundable excess is limited to $1,475 and the non-senior
  AGI limit is $67,600 inclusive. Eligible seniors age 70 and up get the 3% band through $92,100. The claimed
  rental supplement comes out of the capped credit. Gross ACS rent is an estimated qualifying-rent proxy,
  and supported private-market examples assume no subsidy and full-year tenure. [Property credit statute][dc-h-law]
  · [2025 Schedule H][dc-h-form] · [OTR limits][dc-notice]
- **Sales, payroll and gasoline.** The general sales rate is 6% throughout 2026. The January combined default
  adds a population-weighted local component of 0% and remains estimated. DC has no separate local income tax.
  DOES lists a 0.75% employer PFL contribution for all four 2026 quarters. The employee contribution is $0.
  OTR confirms 35.7¢ per gallon through September, including a 12.2¢ indexed surcharge above the 10.3¢ statutory
  base. From October the published 23.5¢ excise plus 12.4¢ surcharge gives the derived 35.9¢ rate. The day-weighted
  calendar-year rate is 35.75041096¢ and gasoline is excluded from the general-sales line. The government fuel page
  cache uses the repository extractor on the titled main section because the default extraction captured site chrome.
  [OTR notice][dc-notice] · [Sales defaults][sales-defaults] · [DOES][dc-does] · [Leave law][dc-leave]
  · [OTR fuel rates][dc-fuel]

### Batch 3 household calculations

**NY owner moved to DC.** AGI and FICA wages are $100,000 after the $1,000 Section 125 premium. The DC property
proxy is $400,000 × (713,609,000 ÷ 113,340,836,600) = $2,518.453265. Calculation F removes federal SALT and adds
back the property tax, so the DC deduction is $18,000 + $2,518.453265, or $20,518 rounded on D-40 line 18.
Taxable income of $79,482 lands in the $79,450–$79,499 row (**$5,154**). Estimated income-tax payment then enters
federal SALT with the property bill, leaving $74,327.546735 in federal taxable income. The federal $74,300 row
gives $5,800 + 22% × ($74,325 − $50,400) = $11,063.50, rounded to $11,064. The state income and federal tax total
is $16,218. Sales are 6% × $20,000 = $1,200. FICA is $6,200 + $1,450. Converting 10,000 miles at 8 L/100 km
gives 340.114966 gallons, with $62.581154 federal and $121.592498 DC gas tax. Employee PFL is $0. Yearly tax is
**$27,770.63**. [Calculation F][dc-d40] · [Published table][dc-table] · [Federal 2026 parameters][irs-2026]

**TX renting family moved to DC.** Section 125 and the traditional deferral reduce $64,000/$40,000 to
$55,000/$40,000, for joint AGI of $95,000. The $30,000 DC deduction leaves $65,000 taxable and the joint table
tax is $3,926. Calculation J distributes the same deduction pool. Iterating the $0–$30,000 whole-dollar shares
against the publisher's table gives a minimum of $3,501. The first minimizing allocation is $14,801/$15,199,
leaving $40,199/$24,801 in the $2,211/$1,290 rows. There is no EITC at this income, no Schedule H and no active
general child credit. Federal taxable income is $95,000 − $32,200 = $62,800. With the $62,825 midpoint, joint
regular tax is $2,480 + 12% × ($62,825 − $24,800) = $7,043. After the $2,200 federal child credit it is $4,843.
Combined income tax is $8,344. Add $720 sales and $7,650 FICA for **$16,714.00**. The renter has no direct bill and
drives zero miles. Premiums of $1,000 and $4,000 remain household health costs in the respective cases.
[Schedule S][dc-schedule-s] · [Published table][dc-table] · [Federal 2026 parameters][irs-2026]

### Batch 3 probes and mutations

- The tests compare every cached D-40 row to production. They run through all bracket floors, including the
  $100,000 singleton, and the first whole-dollar increase above each upper floor. With-child EITC uses $4,427,
  $4,421, $3 and $0 of federal credit at $23,899, $23,900, $51,592 and $51,593. DC refunds round to $3,763,
  $3,758, $3 and $0. The childless phase-in first rounds to $664 at $8,674. It stays there through $23,844,
  falls to $663 at $23,845, and gives $1 at $31,663 and $0 at $31,664. [Credit law][dc-eitc]
- Historical child-credit probes cross the thresholds and first and last phase-out steps. For one child and
  $55,000/$55,001 AGI, the historical values are $1,000/$950. At $74,000/$74,001 they are $50/$0. The current
  District credit stays $0 throughout. Schedule H probes cross $25,000 and $52,000 where the contribution
  changes on all AGI, the $1,475 cap, and the last eligible dollar, $67,600. At that income a $4,500 owner
  bill leaves $1,120, and $1,800 monthly rent leaves $940. At $67,601 both are $0. [Temporary law][dc-temporary]
  · [Schedule H][dc-h-form] · [OTR notice][dc-notice]
- **SALT edge.** On $82,746 wages with $18,000 interest, $3,000/$3,001 of real estate tax gives DC taxable
  $61,746/$61,745. Both use the same $3,646 table row. Subtract the bill, interest and that whole-dollar DC
  amount from wages. Federal taxable income is $58,100/$58,099 and tax is $7,500/$7,489. Substituting the
  unrounded DC marginal formula at $61,746 would give $3,648.41 and incorrectly put the first household in
  the lower federal row. Legacy wages of $82,749.49/$82,749.50 with a $3,000 bill round to DC taxable
  $61,749/$61,750. The preliminary payment moves from $3,646 to $3,650 before federal SALT is computed.
  [D-40 rounding and Calculation F][dc-d40] · [Published table][dc-table]
- **Single itemizer.** On $220,000 wages with $5,000 mortgage interest and no real property tax, Calculation F
  removes federal SALT and leaves $5,000 before the limitation. The reduction is 5% × ($220,000 − $200,000) =
  $1,000. DC deducts $4,000 and taxes $216,000 at $3,500 + 8.5% × ($216,000 − $60,000) = **$16,760**. Changing
  the rate to 4% gives an $800 reduction. Changing the threshold to $210,000 gives a $500 reduction.
  [D-40 Calculations F and I][dc-d40]
- **Separate DC filers on one return.** A federal joint couple earns $135,000 and $70,000 and pays $35,000 in
  mortgage interest. Calculation F uses combined $205,000 AGI and the $100,000 separate-filer threshold. The
  reduction is 5% × ($205,000 − $100,000) = $5,250. Calculation J allocates the remaining **$29,750**. Total DC
  taxable income across both spouses is $175,250. Even with the entire deduction, the higher earner has at
  least $135,000 − $29,750 = $105,250 taxable. Moving the threshold to $150,000 cuts the reduction to $2,750.
  [D-40 Calculation F][dc-d40] · [Schedule S Calculation J][dc-schedule-s]
- **Childless filer at age 64.** Age 64 qualifies under the carried worksheet's under-65 rule. On $15,000
  wages, 7.65% × $15,000 = $1,147.50 before the $664 maximum. Income is below the projected $23,839 phase-out,
  so the return refunds **$664**. Changing the exclusive age ceiling to 64 makes the credit $0.
  [D-40 childless worksheet][dc-d40] · [Credit law][dc-eitc] · [Federal 2026 parameters][irs-2026]
- Twelve isolated mutations fail their targeted assertions, including both single Calculation F inputs,
  the separate-filer threshold and the childless age ceiling. Two audit mutations give a changed packet a
  production hash, first alone and then with a review description. Both fail. [Batch 3 tests][dc-tests]
  · [Goldens][dc-golden]

### Batch 3 known engine gaps

These were the gaps at import. [DC credit follow-ups](p622-dc-gaps.md) records the subsequent fixes and senior coverage.

| Case | Current result | Filed-return calculation or projection | Evidence and issue |
| --- | --- | --- | --- |
| Schedule N, age 24, $15,000, one minor child living apart, order for half the year and all support paid | The import lacked custody, court-order and payment inputs. | Projected $3,763 using $4,427 × 85% under the §47-1806.04(f) cross-reference. Confirm the final multiplier and order days. | [EITC law][dc-eitc] · [#686][dc-final-forms] |
| Childless filer, calendar age 24, $15,000 and January 1, 2002 birth date | $0 DC EITC when entered as 24. The age-only household cannot infer that birthday. | Projected $664 at tax age 25 under the carried worksheet. | [D-40 childless worksheet][dc-d40] · [#622][dc-engine-gaps] |
| Keep Child Care Affordable, $184,300 DC taxable income, one eligible child and $2,000 eligible care | $0. The household cannot enter the provider, subsidy and paid-care facts. | $1,225. At $184,301 the entitlement is $0. | [Child care law][dc-care-dates] · [OTR limits][dc-notice] · [#622][dc-engine-gaps] |
| Senior Schedule H, age 70, $80,000 AGI and $4,000 bill | The shared household age ends at 64. | The filed worksheet gives $1,475. The senior contribution is $2,400, leaving $1,600 before the cap. | [Schedule H statute][dc-h-law] · [OTR limits][dc-notice] · [#683](https://github.com/yuorme/tax-visualizer/issues/683) |
| Schedule H with 11 months at $1,500, $50,000 AGI | Coverage gap at qualifying rent months. The household cannot enter earlier leases. | $1,475 if full-year DC residency is established and this is the last lease in a year with more than one DC home. | [Schedule H instructions][dc-h-form] · [#622][dc-engine-gaps] |
| Schedule H, $1,500 monthly private rent, $50,000 AGI and $800 known rental supplement | Coverage gap at housing subsidy status. The household has no field for the supplement amount. | $675. Subtract $800 from the capped $1,475. A tax-exempt home would yield $0. | [Schedule H statute][dc-h-law] · [#622][dc-engine-gaps] |

Other inventory-only routes include the District dependent-care credit (32% of the federal credit before its
liability limit, for example $320 on $1,000 with sufficient DC tax) and the alternative fuel infrastructure credit
(50% of qualifying costs, up to $1,000 per residential station). The household's coverage assumption yields $0
shared responsibility payment. The official $845 figure is an input to a separate uninsured-month calculation.
The return extensions for qualified tips, overtime, car-loan interest and enhanced senior deductions likewise
need facts outside ordinary covered wages. [Dependent-care law][dc-care] · [Fuel infrastructure law][dc-alt-fuel]
· [OTR notice][dc-notice]

Recheck the carried table, the childless EITC worksheet, Schedule N multiplier and the conservative full-year
child-credit default when OTR issues the final 2026 return and schedules.

[dc-imports]: ../../../../tests/us/p414-south-atlantic/imports-batch3.json
[dc-tests]: ../../../../tests/us/p414-south-atlantic/batch3.test.ts
[dc-golden]: ../../../../tests/us/p414-south-atlantic/golden-batch3.json
[dc-rates]: ../sources/p4-sa-dc-income-law.txt
[dc-notice]: ../sources/p4-sa-dc-notice.txt
[dc-d40]: ../sources/p4-sa-dc-return.txt
[dc-final-forms]: https://github.com/yuorme/tax-visualizer/issues/686
[dc-table]: ../sources/p4-sa-dc-tax-table.txt
[dc-schedule-s]: ../sources/p4-sa-fix-dc-schedule-s.txt
[dc-eitc]: ../sources/p4-sa-dc-credit-law.txt
[dc-cpi]: ../sources/p4-sa-bls-dc-cpi-window.txt
[dc-schedule-n]: ../sources/p414-dc-schedule-n.txt
[dc-care-dates]: ../sources/p4-sa-fix-dc-care-dates.txt
[dc-care]: ../sources/p4-sa-fix-dc-care.txt
[dc-child-credit]: ../sources/p4-sa-dc-child-credit.txt
[dc-child-credit-live]: https://code.dccouncil.gov/us/dc/council/code/sections/47-1806.17
[dc-repeal]: ../sources/p4-sa-fix-dc-repeal.txt
[dc-temporary]: ../sources/p4-sa-fix-dc-temporary.txt
[dc-disapproval]: ../sources/p4-sa-dc-disapproval.txt
[dc-alt-fuel]: ../sources/p4-sa-fix-dc-alternative-fuel.txt
[dc-h-law]: ../sources/p4-sa-dc-housing-law.txt
[dc-h-form]: ../sources/p414-dc-schedule-h.txt
[dc-does]: ../sources/p4-sa-dc-payroll.txt
[dc-leave]: ../sources/p4-sa-dc-leave-law.txt
[dc-fuel]: ../sources/p414-dc-motor-fuel.txt
[dc-engine-gaps]: https://github.com/yuorme/tax-visualizer/issues/622
