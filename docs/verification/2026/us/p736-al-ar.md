# Alabama and Arkansas launch returns, 2026

**Alabama qualifies for [wave 3](p736.md#wave-3-evidence).** All 30 returns and 58 edits pass.
The [review](https://github.com/yuorme/tax-visualizer/pull/1034#issuecomment-7883358963)
bounds both traditional deferral edits, including Tuskegee's outstanding wage definitions under
[#1006][bases]. The [#736 integrator][batch] stages the [#902][issue] evidence for activation.
Arkansas published in [wave 1](p736.md).

| State | Complete | Unedited preview passes | Raw mismatches | Worst annual USD, app minus expected | Key | Other automated blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| AL | 30/30 | 30 | 4 | +10.2151 | `AL/mfj-senior-working/owner` | 0 |
| AR | 30/30 | 30 | 8 | +11.0083 | `AR/hoh-one-child/owner` | 0 |

Each state has 15 profiles in both tenures. Neither has a county substitution, so statewide
and aligned inputs coincide. No supplemental capture is needed. The separate filed worksheet
comparison uses hand state tax and pinned federal and FICA lines. Its maximum is +$3.00 in
both states for the working senior couple owning a home. The [IRS row](../sources/p672-tax-table.txt#L1350)
taxes $40,650 at $4,385 versus $4,382 in PolicyEngine (PE). Alabama's larger preview difference
includes $2,028 Form 40 less $2,020.7849 PE. In Arkansas the head's $1,213 less $1,201 combines
with −$399 less −$398.0081 federal and sub-cent payroll and worksheet differences.

The [AL](../../../../tests/us/p736/states/AL/evidence.json) and
[AR](../../../../tests/us/p736/states/AR/evidence.json) manifests bind publisher extracts, the
30 keyed rows each and original PE inputs to each preview. The [shared scorer][comparison] preserves
the raw PE US 2.162.1/core 3.39.0 differences. Only the twelve specified net state lines change
in the comparable ledger. Findings link the prior rule reviews, not an approval of these captures.
Each component and the combined signed annual difference must be within $15. Fed and state refunds
reduce their own net line, owner relief reduces the property payment and local amounts enter once.
The [state tests][tests] also check payments, credits, tax bases, charges, signed returns and comparison
columns against independent calculations. Removing a worker zero fails acceptance on each corrected
key. Substituting PE's state tax for the independent replacement throws.

## Alabama occupational tax and Schedule A

The [population extract](../sources/p4-sc-al-population.txt) gives 5,193,088 residents in 67 counties.
For [Macon](../sources/p4-sc-al-macon.txt#L62), exclude Tuskegee, Shorter and the Notasulga part
from 18,132 to avoid overlapping occupations. The remaining 8,308 at 1% contribute 0.001599819%
of statewide gross wages. Weight 29 whole places by [League survey](../sources/p4-sc-al-local-league.txt)
rates with the [Opelika](../sources/p4-sc-al-opelika.txt), [Irondale](../sources/p4-sc-al-irondale.txt),
[Beaverton and Tarrant](../sources/p4-sc-al-town-rates.txt) and [Notasulga](../sources/p4-sc-al-notasulga.txt)
overrides. [Tuskegee's 3% correction](p999.md) adds 8,644 to 549,017 percentage-point residents,
giving 557,661 ÷ 5,193,088 = 0.107385240% statewide.
The [benchmark](../sources/p4-sc-local-method.txt) applies the $75,000 worker's effective rates to
gross wages. Current boundaries approximate the original exclusions and omitted places are assumed
untaxed. These are estimates, as in [P4](p4-sc.md#alabama).

### Which wages enter the local payment?

[Alabama](../sources/p736-al-ar-al-wages.txt) and [Arkansas](../sources/p736-al-ar-ar-wages.txt)
exclude qualified cafeteria premiums and traditional deferrals from state wages. The
[comparison method](../sources/p4-sc-local-method.txt#L176) fixes the local effective rate
at a benchmark with no deductions and applies it to gross pay, including after an edit.
The $24.98 came from treating state exclusions as possible throughout the area outside Auburn.
That was an overly broad worksheet assumption. The app follows the specified gross-pay method.
An explicit effective percentage always replaces its own component on gross.

For the separate sensitivity check, assume ordinary private employment, all work in the
locality, employee salary reductions and no expense reimbursements. These weights are
[2025 residents](../sources/p4-sc-al-population.txt) times percentage points at the survey
rates used above.

| Locality and authority | Weight | Wage-base evidence |
| --- | ---: | --- |
| [Macon remainder §45-44-244.30(4)](../sources/p736-al-ar-al-occupations.txt#L7) | 8,308 | Includes deductions before pay |
| [Auburn, individual return](../sources/p736-al-ar-auburn.txt#L10) | 85,113 | Includes retirement and benefits |
| [Bessemer, quarterly form](../sources/p736-al-ar-al-occupations.txt#L13) | 24,984 | All gross salaries, line 3 removes outside work |
| [Gadsden §74-111](../sources/p736-al-ar-al-occupations.txt#L19) | 33,367 × 2 | Includes deductions before take-home pay |
| [Glencoe G-1](../sources/p736-al-ar-al-occupations.txt#L26) | 5,426 × 2 | Gross pay, line 3 removes outside work |
| [Leeds, rate and base](../sources/p736-al-ar-al-occupations.txt#L32) | 12,831 | No deductions |
| [Opelika, occupation license](../sources/p736-al-ar-al-occupations.txt#L36) | 35,765 | [§14-26](p1006.md#municipal-authority) includes both employee elections |
| [Rainbow City, Ordinance 65 notice](../sources/p736-al-ar-al-occupations.txt#L40) | 10,406 × 2 | Explicitly includes savings plans and premiums |
| [Tuskegee, occupation license](../sources/p736-al-ar-al-occupations.txt#L44) | 8,644 × 3 | Unresolved, line 2 distinguishes taxable wages from gross |

**Current limits.** [Birmingham](p1006.md#municipal-authority) includes traditional deferrals and
excludes §125 health premiums. [Tuskegee's report](../sources/p736-al-ar-al-occupations.txt#L65)
distinguishes taxable and gross wages without defining either exclusion. [#1006][bases] tracks both.
Keep the [gross benchmark](p999.md) unchanged pending [#1024](https://github.com/yuorme/tax-visualizer/issues/1024).

For each joint traditional edit the $60,000 and $40,000 wages give county $1.5998 and city $107.3852.
The owner pays $13,242.3447 and the renter $12,383.6610. Birmingham contributes a fixed
$7,471 × 195,893 ÷ 519,308,800 = +$2.8182 of excess. With both $10,000 deferrals and that premium
excluded on all remaining uncertain wages, add $27,471 × 104,677 ÷ 519,308,800. The signed
difference reaches +$8.3555. Reopening Opelika too would raise it to +$10.2475.

The [boundary replay](p1006.md#intermediate-boundaries-and-replay) bounds both single deferral edits
at +$2.9835, both joint edits at +$8.3556 and the other 54 edits within $4.3242, rounded outwards.
The [historical stress cases](p1006.md) retain the original survey and corrected-rate comparisons
before Birmingham's deferral treatment was established. The former $17.3346 and $16.1273 differences
are regression controls. [#999][rate] resolved the separate rate error.

**Rounding and combined error.** For each home, comparison column and edit, split the
local range at every half dollar on Schedule A line 8. Within a band, preliminary state
tax is fixed. Higher payment can only reduce federal net through SALT, which can only
raise final state tax through the federal subtraction. Use each component's extrema
at the two ends, including both sides of each rounding boundary. The worksheet rounds
the resulting signed bounds outward to four decimals. Home fields `al-local-low` and
`al-local-high` measure benchmark minus repriced total. The tests add this interval
once to each signed residual, including the comparable PE and filed returns. All 30
remain within $15. The original cent checks and four PE corrections stay in force.

### Employer withholding and occupational deductions

[Form 40 page 19](../sources/p4-sc-al-full-return.txt#L3195) takes employer withholding on line 6
and W-2 county and city tax on line 8, rounded separately. PE's
`al_itemized_deductions.py` line 17 sums `deductions/itemized/sources.yaml` lines 4–17.
It includes `employee_payroll_tax` and omits occupational payments even when supplied. The
[2026 withholding booklet](../sources/p4-sc-al-withholding.txt#L70) confirms the standard tiers
and dependent amounts. Compare state standard with real estate, occupational, withheld FICA,
interest, medical above 4% of AGI and [gifts above the 0.5% floor](p581.md#itemized-charitable-gifts).
Page 31 deducts nonnegative federal liability after credits. The preliminary payment omits that
subtraction. Apply the [page 30 bases](../sources/p4-sc-al-full-return.txt#L5669) above $100,000
and midpoint tax below. PE uses continuous brackets, including bases $2 higher at $100,000.

| Profile / tenure | Withheld / local deductions | Preliminary state payment | Federal subtraction | Taxable | Form 40 | Raw PE | Raw signed difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High single owner | 16,650 / 327 | 11,730 | 53,851 | 181,588 | 9,037 | 9,055.7686 | −18.77 |
| High single renter | 16,650 / 327 | 13,025 | 62,033 | 199,310 | 9,924 | 9,941.8496 | −17.85 |
| High joint owner | 29,048 / 490 | 17,153 | 69,393 | 275,307 | 13,683 | 13,655.8418 | +27.16 |
| High joint renter | 29,048 / 490 | 18,998 | 77,807 | 303,797 | 15,108 | 15,080.3223 | +27.68 |

**Worked joint owner.** Wages of $272,529 and $170,000 after the family premium give
$21,979 Social Security and $6,416.6705 Medicare. [Pub. 15 pp. 29–30](../sources/p581-irs-withholding.txt#L114)
withholds 0.9% × $72,529 = $652.761 extra from the first employee.
[Form 8959](../sources/p736-irs-8959.txt#L122) instead charges 0.9% × $192,529 = $1,732.761.
PE deducts $1,080 more on line 6 and $490 less on line 8. For singles those Medicare bases agree
and the missing $327 saves $16.35 before rounding and the worksheet-base difference.

State itemized deductions total $29,048 + $490 + $904 property + $36,000 interest + $27,787
charity = $94,229. Subtract this and $3,600 exemptions from $442,529 for $344,700.
The preliminary worksheet gives $4,918 + 5% × $244,700 = $17,153. Federal SALT is
$17,153 + $490.4328 local + $903.6837 property. Subtract this, $36,000 interest and $27,787.355
gifts from AGI. Federal tax is $35,932 + 24% of taxable income above $211,400 less $2,250 CTC,
or $69,392.6868. This leaves $275,307 state taxable, giving $13,683. Add $30,128.4315 FICA,
$490.4328 local, $3,630.275 sales, $903.6837 property and $240.4282 + $405.0692 gasoline
for **$118,874.01**. The manifest's comparable probe uses pinned federal and FICA precision,
giving $118,874.0078.

## Arkansas annual schedules and credits

[2026 AR1000ES page 2](../sources/p4-sc-ar-estimated.txt#L98) gives $2,470 per adult and $29
per personal box. [Act 2 §1](../sources/p4-sc-ar-act2.txt#L38) includes annual adjustment under
§26-51-201(d). The [2026 DFA formula](../sources/p4-sc-ar-withholding.txt#L39) confirms both
the deduction and the $5,600, $11,200, $16,000 and $26,400 lower bounds through $94,700.
Use 2% through $4,700 and 3.7% above on the high schedule, less the statutory $290 to $10
transition through $97,600. Use the [prior annual midpoint method](../sources/p584-ar-annual-brackets.txt#L74)
through $100,000 and exact income above. This is a 2026 projection, pending the
[DFA annual table](https://www.dfa.arkansas.gov/office/taxes/income-tax-administration/individual-income-tax/forms/).
Recheck it at [integration][batch]. Applying PE's additional indexing instead produces the raw differences below.

In the [pinned wheel](https://pypi.org/project/policyengine-us/2.162.1/),
`ar_income_tax_helpers.py` lines 26–37 and 59–75 use uprated thresholds of $5,800, $11,500,
$16,500 and $27,200, with $4,800 on the high schedule. The 2026 parameter lookup for
`deductions.standard` gives $2,520 per separate column or $5,050 joint. Personal boxes remain $29.
`ar_files_separately.py` compares combined tax after the additional credit. The difference repeats
in both tenures. AR3 itemization loses to standard on all four profiles.

| Profile | Line 28, chosen columns | Tax before credits | Personal / care | Net joint / status 4 | PE chosen gross | PE net | Raw signed difference |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: |
| Joint no children | 60,059 + 47,530 | 1,855 + 1,392 | 58 / 0 | 3,843 / 3,189 | 1,843 + 1,377 | 3,162 | +26.52 |
| Joint two children | 50,059 + 37,530 | 1,485 + 1,022 | 116 / 0 | 2,756 / 2,391 | 1,473 + 1,007 | 2,364 | +26.52 |
| Joint care | 55,059 + 42,530 | 1,670 + 1,207 | 116 / 240 | 3,163 / 2,521 | 1,658 + 1,192 | 2,494 | +26.52 |
| Joint working senior | 50,060 joint | 1,485 | 116 / 0 | 1,369 / 1,401 | 1,470 | 1,354 | +18.00 |

**Worked childless owner.** Subtract $7,471 from $70,000 for the first worker. The other earns
$50,000. Deduct $2,470 each. At $60,050 and $47,550 the schedule is $609.60 plus 3.7% above
$26,400, rounded by column. The two $29 boxes reduce $3,247 to $3,189. Federal taxable income
$112,529 − $32,200 gives $9,143 by table. Add $8,608.4685 FICA, $1,736.2738 sales, $1,157.3664
property and $157.7278 + $214.3040 fuel for **$24,206.14**. PE's continuous $9,143.4805 instead
gives the comparable $24,206.6209. [Act 96 §2](../sources/p4-sc-ar-local-prohibition.txt#L80)
rules out county and city income taxes.

[AR1000F lines 7, 18, 25–29, 35–36 and 43](../sources/p4-sc-ar-return.txt) use both columns'
combined liability. All children are resident all year and have valid SSNs. The three EITC profiles
with $13,328, $16,529 and $20,529 fall in the single, head and joint zero bands even using gross
wages of $15,000, $24,000 and $28,000 for the eligibility ceiling and adjusted income for lookup.
Line 36 allows $60 through $26,500 per qualifying taxpayer, capped by remaining tax.
[AR3 lines 1–16 and 31–35](../sources/p4-sc-ar-return.txt#L2003) use medical above 10%, property,
eligible interest and cash gifts. [§26-51-419](https://law.justia.com/codes/arkansas/title-26/subtitle-5/chapter-51/subchapter-4/section-26-51-419/)
adopts 2019 §170. Allocate by whole-percent AGI. The high joint owner assigns 62% of $67,157
to the first spouse, leaving $230,892 and $144,480 taxable.

**Attendance alternatives.** The [AR2441 worksheet](p763.md#arkansas) covers qualifying work care
with no excluded benefits. $3,000 × 25% × 20% gives $150 for the head and $6,000 × 20% × 20%
gives $240 for the couple. The ordinary/refundable split is conditional on certification. Zero,
one of four and all days approved yield refunds of $0/$38/$150 and $0/$60/$240 respectively,
reducing ordinary credit dollar for dollar. Liability after personal credits is $732 and $2,761.
The annual totals stay **$1,259.50/$102.13** and **$15,354.03/$14,196.66** owner/renter.
The capture represents zero certified days. No signed pass relies on knowing attendance.

## Shared quantities and independent checks

- [Profiles](../../../../data/us/2026/publication/profiles.yaml) supply ordinary resident wages,
  private pensions, benefit splits, qualifying child care and itemizer facts. Assume one employer per worker,
  no disability or special claims, private rentals, no direct renter property payment and no other program awards.
  [AL credits](../sources/p4-sc-al-credits-current.txt) and [AR credits](../sources/p4-sc-ar-credit-instructions.txt)
  give no other offset here. UI is employer funded in [AL](../sources/p581-al-claimant-handbook.txt#L18)
  and [AR](../sources/p584-ar-ui-handbook.txt#L22). The [leave inventory](../sources/p4-sc-leave-inventory.txt)
  supports zero additional mandatory charges.
- [Common worksheet](../../../../scripts/us/acceptance/worksheet.py) uses KFF single/family
  $1,672/$7,471 unless overridden. Use [IRS 2025 Schedule A](../sources/p4-mw-irs-2025.txt#L1051)
  cells at wages net of §125 and traditional deferrals plus gross benefits and pension. Multiply by
  [9.46%](../sources/p4-mw-sales-2026.txt) divided by 4% AL or 6.5% AR.
  [ACS 2025](../sources/p4-sc-acs-housing.txt) gives AL $246,500 × 1,614,295,100 ÷ 440,335,190,100
  and AR $228,400 × 1,262,968,800 ÷ 249,240,054,000. These annual proxies already reflect ordinary relief.
- The [approved senior parcels](p836.md#parcel-and-claim-assumptions) replace these bills.
  Alabama H-4 has $20,000 prior federal taxable and $25,000 prior state AGI. County and school
  cost ($30,000 − $2,000) × .020 + $30,000 × .020 = $1,160. H-3 would give zero, H-2 $1,000.
  Arkansas has $40,000 frozen × .050 less $600 on the 2025 levy paid in 2026 = $1,400.
  Applying the [later $675](../sources/p4-sc-ar-homestead.txt#L46) a year early would understate
  the bill by $75. [Senior returns](p836.md#alabama) remove Social Security and use $6,000 per
  eligible pension recipient. Arkansas compares waiver for 65 Special. The working couple gets
  four boxes, the retired couple four with both exclusions and $52 applied of $120 additional credit.
- [FHWA method](p4-sc.md#shared-default-derivations-and-estimates) gives 17,074.944669 AL and
  11,201.651003 AR miles per adult. Multiply by 1.609344 × .09 ÷ 3.785411784.
  [EIA January and July](../sources/p4-sa-eia-fuel.txt#L20) give 18.4¢ federal, 30¢ + 1¢ AL
  and 24.7¢ + 0.3¢ AR per gallon. Use the [October non-border continuation](../sources/p4-sc-ar-gas-october.txt#L26).
  The 30 AK-home AL columns use [Alaska spending](../sources/p4-w-ak-bls-manifest.txt), value and
  miles. The 30 AL-home AR columns use Alabama quantities. Destination rates and senior parcels still apply.
- [Federal rates](../sources/p4-fed-irs-inflation.txt), [tax table](../sources/p672-tax-table.txt),
  [EIC rows](../sources/p736-nm-eic.txt), [Schedule 8812](../sources/p4-fed-irs-8812-draft-instructions.txt)
  and [Form 8880](../sources/p672-form-8880.txt) price each return independently, including signed refunds.
  All 60 homes, 60 columns and 116 offered edits match to the cent under the benchmark. Two $10,000
  traditional deferrals leave $72,529 wages and $92,529 FICA wages. The $400 saver credit and child
  credits give −$457 federal. Arkansas renter tax is $10,385.96. Changing instead to $3,000 after-tax
  premiums per worker gives $17,995.34 AL and $15,950.19 AR renting. The [AL worksheet][al] shares
  federal, column and editor arithmetic with the [AR worksheet][ar]. No engine output enters the generator.

## Reproduce

From the repository root, with Node 26 and Python 3.12, run the following. The optional PE replay
uses the [pinned environment](p736.md#reproduce-the-comparison). Only the integrator changes publication.
The final `--bounds` command exits 0 for all 58 Alabama edits.
The [regression test](../../../../tests/us/p1006/occupational-bases.test.ts) checks the
historical stress cases separately from the current bounds.

```sh
fnm exec --using=26 npm ci
scratch=$(mktemp -d)
acc=scripts/us/acceptance
states=tests/us/p736/states
fnm exec --using=26 node --import tsx "$acc/export.ts" --staged AL AR > "$scratch/cases"
for state in AL AR; do
  python3.12 -B "$acc/worksheet.py" "$state" < "$scratch/cases" > "$scratch/$state.csv"
  cmp "$scratch/$state.csv" "$states/$state/hand.csv"
done
fnm exec --using=26 node --import tsx "$states/AL/state.test.ts" --export-edits > "$scratch/edits"
python3.12 -B "$states/AL/worksheet.py" < "$scratch/edits"
python3.12 -B "$states/AL/worksheet.py" --stress < "$scratch/edits"
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts AL AR
fnm exec --using=26 node --import tsx --test tests/us/p736/batch.test.ts "$states/AL/state.test.ts"
python3.12 -B "$states/AL/worksheet.py" --bounds < "$scratch/edits"

# Optional, with the pinned Python environment activated
python -B "$acc/oracle.py" < "$scratch/cases" > "$scratch/pe.csv"
grep -E '^(state|AL|AR),' docs/verification/2026/sources/p736-policyengine.csv > "$scratch/pinned.csv"
cmp "$scratch/pe.csv" "$scratch/pinned.csv"
```

[bases]: https://github.com/yuorme/tax-visualizer/issues/1006
[rate]: https://github.com/yuorme/tax-visualizer/issues/999
[issue]: https://github.com/yuorme/tax-visualizer/issues/902
[batch]: https://github.com/yuorme/tax-visualizer/issues/736
[comparison]: ../../../../scripts/us/acceptance/compare.ts
[tests]: ../../../../tests/us/p736/states/AL/state.test.ts
[al]: ../../../../tests/us/p736/states/AL/worksheet.py
[ar]: ../../../../tests/us/p736/states/AR/worksheet.py
