# Alabama and Arkansas launch returns, 2026

**Keep [#902][issue] open and Alabama unsigned.** The gross-wage benchmark reproduces all
30 Alabama returns, but the joint traditional 401(k) edit depends on local wage exclusions.
The two tested endpoints differ by $24.98. Confirm local treatment before approving Alabama.
Arkansas has no material difference on the published 2026 schedules. Neither state is activated.
Independent review and [#736][batch] promotion still apply.

| State | Complete | Preview passes | Raw mismatches | Worst annual USD, app minus expected | Key | Other blockers |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| AL | 30/30 | 30 conditional | 4 | +10.2151 | `AL/mfj-senior-working/owner` | 0 |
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
30 new rows each and original PE inputs to each preview. The [shared scorer][comparison] preserves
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
overrides. The sum is 549,017 percentage points times residents, or 0.105720720% statewide.
The [benchmark](../sources/p4-sc-local-method.txt) applies the $75,000 worker's effective rates to
gross wages. Current boundaries approximate the original exclusions and omitted places are assumed
untaxed. These are estimates, as in [P4](p4-sc.md#alabama).

**Conditional wage base.** [Alabama](../sources/p736-al-ar-al-wages.txt) and
[Arkansas](../sources/p736-al-ar-ar-wages.txt) exclude qualified cafeteria premiums and
traditional deferrals from state wages. The Alabama rule does not settle local exclusions.
[Auburn](../sources/p736-al-ar-auburn.txt) explicitly includes benefits and retirement.
[Opelika lines 2–4](../sources/p4-sc-al-opelika.txt) and the collector's deduction column
do not establish all other bases. For a conservative alternative, keep Auburn's 85,113 people
at 1% on gross, deduct both amounts everywhere else and recalculate the remittance, federal tax,
Form 40 and total. Keep explicit local rate edits on gross. The alternative is a sensitivity
test, not a finding that every other town allows both deductions.

- All 30 baseline comparisons are within $6.80 of the full alternative worksheet. The
  `al-local-alternative` column records that signed total. For the two-child couple, $7,471
  of premium lowers local tax $6.7934. The owner loses $5 of state savings and the renter loses
  none. Working and retired seniors have no premium or deferral.
- For the traditional edit, removing $7,471 plus $20,000 from the remaining base lowers local tax
  by $27,471 × (549,017 + 8,308 − 85,113) ÷ 519,308,800 = $24.9796. Both Form 40 bases
  stay in their original $100 bands. The owner moves from $13,240.6802 to $13,215.7006,
  the renter from $12,381.9965 to $12,357.0168. The single worker moves $10.6135 in
  each tenure. All other edits stay within $15 at both endpoints.
- [#902][issue] needs current municipal and county evidence for the combined exclusions,
  especially [Birmingham Title 3A chapter 2](https://library.municode.com/al/birmingham/codes/code_of_ordinances?nodeId=PT1THCOGEOR_TIT3ARETA_CH2OCTA).
  I could not verify the current Birmingham ordinance directly. Reprice the two joint edits
  using supported bases and bound the remaining uncertainty before sign-off. No confirmed
  above-threshold engine error follows from the stress case alone.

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
| High single owner | 16,650 / 322 | 11,730 | 53,852 | 181,592 | 9,038 | 9,055.6885 | −17.69 |
| High single renter | 16,650 / 322 | 13,025 | 62,035 | 199,313 | 9,924 | 9,941.7627 | −17.77 |
| High joint owner | 29,048 / 483 | 17,153 | 69,394 | 275,313 | 13,684 | 13,655.7529 | +28.26 |
| High joint renter | 29,048 / 483 | 18,999 | 77,808 | 303,803 | 15,108 | 15,080.2441 | +27.76 |

**Worked joint owner.** Wages of $272,529 and $170,000 after the family premium give
$21,979 Social Security and $6,416.6705 Medicare. [Pub. 15 pp. 29–30](../sources/p581-irs-withholding.txt#L114)
withholds 0.9% × $72,529 = $652.761 extra from the first employee.
[Form 8959](../sources/p736-irs-8959.txt#L122) instead charges 0.9% × $192,529 = $1,732.761.
PE deducts $1,080 more on line 6 and $483 less on line 8. For singles those Medicare bases agree
and the missing $322 saves $16.10 before rounding and the worksheet-base difference.

State itemized deductions total $29,048 + $483 + $904 property + $36,000 interest + $27,787
charity = $94,222. Subtract this and $3,600 exemptions from $442,529 for $344,707.
The preliminary worksheet gives $4,918 + 5% × $244,707 rounded to $17,153. Federal SALT is
$17,153 + $482.9424 local + $903.6837 property. Subtract this, $36,000 interest and $27,787.355
gifts from AGI. Federal tax is $35,932 + 24% of taxable income above $211,400 less $2,250 CTC,
or $69,394.4845. This leaves $275,313 state taxable, giving $13,684. Add $30,128.4315 FICA,
$482.9424 local, $3,630.275 sales, $903.6837 property and $240.4282 + $405.0692 gasoline
for **$118,869.31**. The manifest's comparable probe uses the pinned federal and FICA precision,
giving $118,869.3065.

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
  premiums per worker gives $17,998.68 AL and $15,950.19 AR renting. The [AL worksheet][al] shares
  federal, column and editor arithmetic with the [AR worksheet][ar]. No engine output enters the generator.

## Reproduce

From the repository root, with Node 26 and Python 3.12, run the following. The optional PE replay
uses the [pinned environment](p736.md#reproduce-the-comparison). The preview leaves publication withheld.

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
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions AL AR
fnm exec --using=26 node --import tsx --test tests/us/p736/batch.test.ts "$states/AL/state.test.ts"
# Optional, with the pinned Python environment activated
python -B "$acc/oracle.py" < "$scratch/cases" > "$scratch/pe.csv"
grep -E '^(state|AL|AR),' docs/verification/2026/sources/p736-policyengine.csv > "$scratch/pinned.csv"
cmp "$scratch/pe.csv" "$scratch/pinned.csv"
```

[issue]: https://github.com/yuorme/tax-visualizer/issues/902
[batch]: https://github.com/yuorme/tax-visualizer/issues/736
[comparison]: ../../../../scripts/us/acceptance/compare.ts
[tests]: ../../../../tests/us/p736/states/AL/state.test.ts
[al]: ../../../../tests/us/p736/states/AL/worksheet.py
[ar]: ../../../../tests/us/p736/states/AR/worksheet.py
