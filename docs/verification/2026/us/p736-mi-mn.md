# Michigan and Minnesota 2026 launch evidence

The [Michigan](../../../../tests/us/p736/states/MI/evidence.json) and
[Minnesota](../../../../tests/us/p736/states/MN/evidence.json) manifests reuse all 60
[Midwest worksheets](../sources/p736-hand.csv) and add columns on nine keys only.
The [original PE returns](../sources/p736-policyengine.csv) retain their input SHA-256
and raw results. Neither jurisdiction substitutes a county. Aligned and statewide returns coincide.

| State | Complete | Pass | Raw mismatches | Worst annual USD, app minus reference | Key | Other blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| MI | 30 | 30 | 4 | +3.50 | `MI/mfj-senior-working/owner` | 0 |
| MN | 30 | 30 | 5 | +5.20 | `MN/mfj-senior-working/owner` | 0 |

The [federal $40,650 row](../sources/p672-tax-table.txt#L1350) gives $4,385 versus
$4,382 continuous. Michigan adds $638 − $637.50 and Minnesota adds $1,222 − $1,219.80.
The signed comparison counts net income taxes, employee charges, locals, property, sales
and both fuel taxes once. A refund reduces tax. Gross tax, refund and program comparisons
remain separate checks. Every component and the combined household difference must pass
their existing limits, including $15 on the annual total.

[PE US 2.162.1](https://pypi.org/project/policyengine-us/2.162.1/) and core 3.39.0
supply modeled lines. The manifests pinpoint the formulas and prior reviews of the
[senior returns](https://github.com/yuorme/tax-visualizer/pull/875#issuecomment-7762781160)
and [Midwest discrepancies](https://github.com/yuorme/tax-visualizer/pull/811#issuecomment-7670339445).
The new replacements still require independent digest review. Publication remains withheld for
[#736](https://github.com/yuorme/tax-visualizer/issues/736).

## Michigan

[MI-1040CR lines 14–33](../sources/p414-mi-return-rounding.txt#L427) count household receipts.
[MCL 206.510(1)](../sources/p4-mw-mi-resource-definition.txt#L26) allows premiums paid and
excludes Medicare withheld from benefits. The
[retired profiles](../../../../data/us/2026/publication/profiles.yaml#L484)
have no premiums, repayments, moves, assistance or additional receipts. Private pensions plus gross
Social Security give $20,000 + $24,000 single and $30,000 + $40,000 joint. Both pensions are
below the [2026 subtraction limits](../sources/p870-mi-limit.txt). The original archive is tracked
in [#876](https://github.com/yuorme/tax-visualizer/issues/876) with zero numerical effect.
Tax before credits is zero after removing taxable Social Security and pensions.
[Senior calculations](p870.md#michigan)

[MCL 206.520(1), (8), (15)](../sources/p4-mw-mi-homestead-law.txt) index the prior
$165,400 taxable limit, $62,500 resource threshold and $1,900 cap. Multiplying by
[321.943 / 313.689](../sources/p4-mw-mi-cpi.txt) gives $169,752.12, $64,144.54 and
$1,949.994 before rounding to $100. Using the published 2.6% instead yields the same
$169,800, $64,100 and $1,900. These are statutory calculations flagged as estimates
pending the final booklet under [#736](https://github.com/yuorme/tax-visualizer/issues/736).
Rounding the last product to $1,950 prematurely would add $100 to the single $6,000 bill
credit. No baseline row reaches that cap.

The assumed senior bill is $100,000 taxable × 30 mills. Rent gives round($14,640 × 23%) =
$3,367 and falls below the 40% alternate threshold.
Under [§522(1)(b)(xi)](../sources/p4-mw-mi-homestead-formula.txt#L52)
subtract 3.2% of resources, take 60% and round. Six started $1,000 steps leave the couple
40% of that award. The table gives owner then renter values.

| Retired | Floor | Regular credit | Filed refund | Raw PE refund | Raw signed error |
| --- | ---: | --- | --- | --- | --- |
| Single | 1,408 | 955 / 1,175 | 955 / 1,175 | 1,001.9481 / 1,222.2681 | +46.95 / +47.27 |
| Joint | 2,240 | 456 / 676 | 182 / 270 | 439.5971 / 615.8531 | +257.60 / +345.85 |

PE `mi_household_resources.py` lines 169–170 and 215–216 deduct the modeled Part B
amount of $2,434.80 per retiree even with no expense entered. The [p870 control](p870.md#evidence-and-limits)
uses $41,565.20 and $65,130.40. With unrounded rent tax $3,367.20 and 100% or 80%
retained, those resources reproduce all four raw awards. Actually paying those premiums
would give filed refunds $1,002 / $1,222 and $440 / $616. Only the entered zero applies.
Replace `state_refundable_credits` once. The scorer moves state net by the opposite amount.

**Signed single retired owner.** Federal taxable income is zero after the $18,150 standard
and $6,000 senior deduction against $23,500 AGI. No earnings, city charge or other claims.
The [IRS $40,000 band](../sources/p4-mw-irs-2025.txt#L1175) gives $586 at 6%. Add
$83.5349 federal fuel, $242.4328 state fuel and $3,000 property. Subtract
round(($3,000 − $1,408) × 60%) = $955 for **$2,956.9677**.

[Resident city returns](p812.md#resident-base-and-weights) use federal wages, full-year
residence and work in the same city, no intercity refund, and exemptions for household members
and eligible seniors. Weight the 24 filed returns including Hudson cents and Saginaw's $750
and 1.5% by [place residents](../sources/p4-mw-place-2025.txt) over
[10,127,884 statewide](../sources/p4-mw-county-2025.txt). Untaxed places, county income,
[heating without a claim](../sources/p607-mi-heating-law.txt) and
[farmland without an agreement](../sources/p4-mw-mi-guide.txt) each contribute zero.
The [working returns](p812.md#launch-household-calculations) include the 30% EITC match.

## Minnesota

[M1 lines 4–10](../sources/p4-mw-mn-book.txt#L210) allow $30,600 joint plus two
[$5,300 exemptions](../sources/p4-mw-mn-inflation.txt#L24). Subtract the $7,471
cafeteria premium from the higher wage. Both tenures use [M1MA lines 6–8](../sources/p4-mw-mn-marriage.txt#L84).
The row starts at the lesser wage. The column starts at $49,000 or $59,000.

| Both tenures | AGI | Lesser wage | Taxable | M1 tax | Marriage | Renter award | Net owner / renter | Raw signed error each |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Two children | 92,529 | 40,000 | 51,329 | 2,786 | 77 | 270 | 2,709 / 2,439 | −37.58 |
| Child care | 102,529 | 45,000 | 61,329 | 3,466 | 215 | 0 | 3,251 / 3,251 | −30.58 |

PE `mn_marriage_credit.py` lines 39–48 uses continuous separate taxes on $24,700 +
$26,629 or $29,700 + $31,629. Each part falls in the 5.35% bracket, leaving $2,746.1015
or $3,281.1015 before renter relief. The [M1MA computation](../sources/p4-mw-mn-marriage-algorithm.txt)
requires table midpoints below $125,000. The replacement is the filed net
`state_income_tax`. PE already has the correct renter refund. The −$0.48 federal
difference stays in both totals. [M1CWFC lines 3–14](../sources/p4-mw-mn-family.txt)
phase out $388 + 2 × $1,800 even at the lowest edited joint AGI of $72,529.
The care couple exceeds the [M1CD $89,610 ceiling](../sources/p4-mw-r1-mn-care2026.txt#L105).

**Signed two-child renter.** [M1RENT lines 6–13](../sources/p4-mw-mn-rent.txt#L176)
take $92,529 − (1.4 + 1.3) × $5,300 = $78,219. Rent tax is round($16,284 × 17%) =
$2,768. The [worksheet](../sources/p4-mw-r1-mn-renter-instructions.txt#L121) caps
50% × ($2,768 − $1,564) at $270. The care household has $88,219 and receives zero.
The federal continuous tax on $60,329 is $2,480 + 12% × ($60,329 − $24,800) −
$4,400 = $2,343.48. Add $2,439 state net, $7,078.4685 FICA, $440 Paid Leave,
$1,331.0320 sales and $176.6663 + $320.4378 fuel for **$14,129.0846**.
The filed federal table gives $2,343 and the app total is $14,128.6046.

**High single renter.** [M1SA lines 15–21](../sources/p4-mw-mn-itemized.txt#L30)
give $20,000 − round(1% × $298,328) = $17,017. Worksheet A and M1SA line 28
reduce either deduction by round(3% × $53,928) = $1,618. PE `mn_itemizing.py` line 21
selects $15,399 over $13,682 and `mn_charity_subtraction.py` then returns zero.
Its continuous tax is $22,173.5098. [M1M line 13](../sources/p4-mw-mn-modifications.txt#L163)
allows round(($17,017 − $500) × 50%) = $8,259 with the standard deduction.
Together $21,941 beats $15,399. The [single schedule](../sources/p4-mw-mn-book.txt#L2076)
gives round($14,315.27 + 9.85% × ($276,387 − $203,150)) = **$21,529**.
Even taxing all AGI at [6.75%](../sources/p4-mw-mn-amt.txt#L46) gives less.
Raw difference −$644.51. The state-only election leaves the federal Schedule A payment
of $21,529 + $814 Paid Leave unchanged. The owner adds $25,000 interest and the property
bill, so itemizing wins there.

[Senior M1PR and M1RENT](p834.md#minnesota) cover distinct claims. The assumed
$4,000 senior bill absorbs round(($4,000 − $45,000 × 2%) × 68%) = $2,108 and
round(14.88% × $2,108) = $314, leaving $1,578. No additional prior receipt,
deferral loan or special increase. Without timely payment the bill would rise $2,422.
The four senior renters instead receive $2,151, $1,593, $0 and $632 with one senior
subtraction per household. No owner receives that award. All renters assume valid
certificates, taxable private accommodation and no subsidy. [Rent statute](../sources/p4-mw-mn-rent-law.txt#L68)
and [payable 2026 schedule](../sources/p414-mn-m1pr-payable-2026.txt#L1326).

## Shared inputs, comparison columns and editor checks

The [Midwest generator](../../../../tests/us/p736/midwest_worksheet.py) rebuilds charges from
the [shared tables](p736.md#phase-2b-midwest-worksheets). The manifests bind the excerpts,
including the survey, ACS, FHWA and fuel files. These statewide proxies are estimates under
[#736](https://github.com/yuorme/tax-visualizer/issues/736).

- Use annual wages after pre-tax deductions plus pension and gross benefits, with family size.
  Multiply the IRS cell by 6 / 6 in MI and 8.14 / 6.88 in MN. Annualize ACS median rent.
  Direct renter property tax is zero. Ordinary owners multiply median value by aggregate
  owner taxes over aggregate value. [ACS](../sources/p4-sc-acs-housing.txt) gives
  $269,500 × 11,236,493,100 / 989,025,120,500 and $353,800 × 6,995,781,900 / 692,218,894,900.
- Weight VM-2 road miles by VM-4 light-duty shares and divide by licensed drivers.
  Use one driver per adult, 9.0 L/100 km, 1.609344 km/mile and 3.785411784 L/gallon.
  [EIA rows 4, 31 and 32](../sources/p4-sa-eia-fuel.txt) give $0.184 federal,
  $0.524 + $0.01 MI and $0.326 + $0.001 MN. Add [two cents](../sources/p4-mw-mn-fuel-updates.txt#L74)
  for 123/365 of MN gallons. Assume uniform travel and full pass-through.
- [Minnesota locals](../sources/p4-mw-mn-local.txt) and local refunds are zero.
  [UI](../sources/p4-mw-ui-financing.txt#L60), [disability](../sources/p4-w-dol-tdi.txt)
  and [leave inventories](../sources/p4-mw-leave-inventory.txt) support zero other worker charges.
  Assume the maximum [MN employee share](../sources/p4-mw-mn-leave.txt#L18), 0.44% per worker
  up to $185,000. [Reportable wages](../sources/p4-mw-mn-payroll-wages.txt#L45)
  include cafeteria and elective deferrals. Employer pickup would remove the employee
  charge and its [Schedule A payment](../sources/p414-mn-paid-leave-federal.txt#L227).
- The comparison column keeps home quantities. Maine supplies $370,300 and $1,329/month
  for MI. Michigan supplies $269,500 and $1,220/month for MN. Reprice destination taxes
  on home spending and miles. Keep the assumed senior parcel. Ordinary MI column owners
  exceed the taxable-value cap at half of $370,300. MN column rent tax of $2,489 uses the
  [last printed band](../sources/p4-mw-r1-mn-renter-instructions.txt#L127).
  For high owners, the Schedule A payment changes with the property bill and any change
  in MN liability. Reprice the joint MN return with 31 exemption reduction steps and
  M1MA Part 2. Both federal marginal rates stay fixed at 32% single and 24% joint.
  Each of the 60 changes from home agrees within a cent and the combined error stays within $15.

The [editor replay](../../../../tests/us/p736/states/MI/worksheet.py) reads scenario inputs.
It compares federal standard plus eligible gifts against Schedule A including medical excess,
interest, charity after the 0.5% floor and property plus the better SALT election.
[Form 8880](../sources/p4-fed-irs-savers.txt), [federal rules](p4-fed.md) and
[IRS table](../sources/p672-tax-table.txt) govern the edited returns. The joint
traditional deferrals leave $72,529 AGI and $92,529 FICA wages. A $400 saver credit
and child credits yield −$457 federal. The renter totals are $10,403.4970 MI and
$9,486.2906 MN. Switching the MN premium payer puts $32,529 on M1MA line 6,
changing $77 to $26 and increasing both totals by $51.

For MI resources use compensation received. [Treasury RAB 2015-18](https://www.michigan.gov/taxes/rep-legal/rab/2015-revenue-administrative-bulletins/revenue-administrative-bulletin-2015-18)
distinguishes deferred distributions from wages. [IRS Topic 424](../sources/p4-fed-irs-401k-treatment.txt)
identifies elective deferrals as employer contributions outside current wages.
[Section 510(1)(i)](../sources/p4-mw-mi-resource-definition.txt#L44) excludes employer
health contributions. [IRS proposed §1.125-1(r)(2)](https://www.irs.gov/pub/irs-irbs/irb07-39.pdf#page=37)
classifies cafeteria salary reductions that way. MI-1040CR line 31 precludes deducting
those premiums again. Actual after-tax premiums come off once. As a countercheck,
adding back the pre-tax premium would wrongly reduce the single and single EITC
refunds by $33 each, the one-child and two-child EITC heads by $144, and the care
head and joint EITC family by $143 in both tenures. Other baseline awards would
be unchanged. Adding back only the traditional deferral would cut the edited single
award by $192 and the joint award by $45 owner or $63 renter. Roth leaves wages intact.

## Reproduction

The [state test](../../../../tests/us/p736/states/MI/state.test.ts) covers both jurisdictions.
It checks the original cells and raw failures, all supplemental operands and the signed
$15 limit on 60 homes and 60 columns. The 60 column movements and 116 edited totals
agree within a cent of the worksheets. On each changed key,
deleting a zero claim or reversing the replacement sign fails acceptance.

```sh
fnm exec --using=26 npm ci
scratch=$(mktemp -d)
states=tests/us/p736/states
fnm exec --using=26 node --import tsx scripts/us/acceptance/export.ts --staged MI MN > "$scratch/input"
for state in MI MN
do
  python3.12 -B "$states/$state/worksheet.py" < "$scratch/input" > "$scratch/$state.csv"
  cmp "$states/$state/hand.csv" "$scratch/$state.csv"
  python3.12 -B scripts/us/acceptance/worksheet.py "$state" --exceptions docs/verification/2026/sources/p736-hand.csv < "$scratch/input"
done
python3.12 -B "$states/MI/worksheet.py" --columns < "$scratch/input"
fnm exec --using=26 node --import tsx "$states/MI/state.test.ts" --export-edits > "$scratch/edits"
python3.12 -B "$states/MI/worksheet.py" --edits < "$scratch/edits"
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions MI MN
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p10/*.test.ts "$states/MI/state.test.ts"
```
