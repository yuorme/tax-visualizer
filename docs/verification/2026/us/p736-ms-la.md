# Mississippi and Louisiana launch checks, 2026

[Issue #903](https://github.com/yuorme/tax-visualizer/issues/903) supplies worksheets for
[#736](https://github.com/yuorme/tax-visualizer/issues/736). Activation and publication remain with the integrator.
The [MS](../../../../tests/us/p736/states/MS/evidence.json) and
[LA](../../../../tests/us/p736/states/LA/evidence.json) manifests bind source bytes, locators, estimates,
input facts, worksheet code and observations to the preview digests.

| State | Complete and passing | Worst signed USD, app minus reference | Key | Raw mismatches | Other blockers |
| --- | ---: | ---: | --- | ---: | ---: |
| MS | 30/30 | +3.0001 | MS/mfj-senior-working/owner | 0 | 0 |
| LA | 30/30 | −14.7422 | LA/single-eitc/renter | 0 | 0 |

Each state has 15 owner and 15 renter keys, 30 home runs, 30 comparison runs and 58 offered edits.
Neither state has a distinct aligned locality. Both previews are withheld pending review, with no exceptions.
The independent state-return comparison has a worst difference of +$3.00 for each state's working senior
couple owning a home. The tests require exact state net and applied credits, each hand charge within one cent,
and all existing component checks. Both the PE-backed total and the total substituting hand state net must
stay within $15. Credits already reduce net tax and parcel relief already reduces the bill. Neither is
subtracted again.

PolicyEngine US 2.162.1 / core 3.39.0 supplies modeled income and FICA lines. Match the full input SHA-256.
Reuse 58 [pinned rows](../sources/p736-policyengine.csv) and rerun just the two changed Louisiana inputs.
The [original ledger](../sources/p736-triage.csv) retains the missing-answer controls. No PE adjustment is used.
For estimates below, the comparison holds the fixture inputs fixed. The 2025 resident form layouts carry
forward with current law and published 2026 amounts. The annual update and launch evidence are tracked in
[#736](https://github.com/yuorme/tax-visualizer/issues/736).

## Common inputs and charges

- Use [KFF worker contributions](../sources/p4-fed-kff.txt) of $1,672 single or $7,471 family for the
  designated or highest wage earner, capped by wages, subject to explicit overrides. The plan qualifies under
  [Pub. 15-B, Cafeteria Plans](../sources/p4-fed-irs-fringe.txt). These are pre-tax wage reductions.
  [MS ¶105](../sources/p764-ms-reg.txt) explicitly excludes them and LA IT-540 line 7 starts at federal AGI.
  The after-tax editor instead deducts zero from wages. No unreported income, credit carryovers, specialized
  expenses, business, adoption, disability or certified charitable awards. No dependent-care FSA exclusions.
- The [2025 IRS optional tables](../sources/p4-mw-irs-2025.txt), second state in each heading group,
  use family size and wages after pre-tax elections plus gross benefits and pensions. Divide the cell by
  7% MS or 5% LA, then apply the [January 2026 combined rate](../sources/p4-mw-sales-2026.txt),
  7.06% or 10.11%. Both the prior-year spending cells and weighted rates are proxies.
- [2025 ACS](../sources/p4-sc-acs-housing.txt) B25077 × B25090 / B25082, all E001, estimates ordinary bills.
  MS FIPS 28 gives 192,700 × 1,101,790,400 / 210,343,587,700 = $1,009.3724.
  LA FIPS 22 gives 231,800 × 1,921,171,700 / 347,331,374,200 = $1,282.1404.
  Paid bills already include ordinary relief. Renters pay zero direct property tax and receive no parcel award.
- The [shared worksheet](../../../../scripts/us/acceptance/worksheet.py) groups 2024
  [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt) rural and urban volumes, applies
  [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt) car and light-truck shares and divides by
  [DL-201](../sources/p4-mw-fhwa-drivers-2024.txt) drivers. Assume uniform travel, one driver per adult,
  17,368.079236 miles MS or 13,878.151606 LA. Multiply by 1.609344 × .09 / 3.785411784 for gallons using
  [NIST Appendix C](../sources/p4-fed-nist-units.txt) and the estimated 9 L/100 km
  [fleet proxy](../sources/nrcan-passenger-transportation-variables.txt).
- [EIA January and July](../sources/p4-sa-eia-fuel.txt) E4 is $0.184, D33 is
  (181 × .214 + 184 × .244) / 365 including .004 environmental fee and the
  [July step](../sources/p4-sc-ms-gas.txt). No coastal seawall levy in the statewide MS price.
  D27 is [LA excise](../sources/p4-sc-la-gas.txt) .20 + .00125 inspection + 72 / 9,000 storage.
  Assume full fee pass-through. Neither adds general sales tax to gasoline.
- The [MS local inventory](../sources/p736-ms-la-local.txt) and
  [LA Article VII §4(C)](../sources/p4-sc-la-constitution.txt) support zero county and city income tax.
  The MS zero estimates the ordinary statewide case.
  [DOL employee taxes](../sources/p4-mw-ui-financing.txt), [leave](../sources/p4-mw-leave-inventory.txt)
  and [TDI](../sources/p4-w-dol-tdi.txt) support the zero employee charge. Only AK, NJ and PA collect worker UI.
  No mandatory transit, disability or paid leave assessment is identified for these private workers.
  These inventory estimates are independent of PE's absent local and state payroll lines.

## Mississippi

Use [DOR General Information](../sources/p4-sc-ms-general.txt), exemption and deduction tables and the
2026 rate row. [80-105 instructions](../sources/p4-sc-ms-return.txt) lines 1, 4–11 and 14–17 give
standard / personal amounts of $2,300 / $6,000 single, $3,400 / $8,000 head and $4,600 / $12,000 joint.
Add $1,500 per dependent and age box. Lines 46–47 exclude qualified pensions and Social Security.
Schedule A lines 1–5 use federal AGI, the 7.5% medical floor, property, interest and gifts after the
[§170 floor](../sources/p4-fed-usc-170.txt), excluding state income and in-lieu sales taxes.
Take the larger deduction. The credit inventory on page 17 and following has no general child credit,
state EIC or automatic refund for these facts.

All three heads are unmarried under [#731's launch definition](p731-ms-hoh.md), maintain the home and
claim children resident all 12 months. Page 6 explicitly includes the first child's $1,500 on top of $8,000.
For both tenures the one-child, two-child EIC and care returns owe $985, $0 and $205. For comparison,
Single with unchanged dependent allowances would give $1,109, $0 and $329. Neither a birth-year exception
nor a married-separate return is needed. For care, $34,529 AGI leaves $11,629 above the zero band.
Tax rounds to $465. [Code 44](../sources/p4-sc-ms-faq.txt) caps the credit at liability when AGI is at most
$50,000. The claimed federal $1,038 below gives $259.50 rounded to $260. Joint care AGI exceeds the ceiling.

DOR explicitly permits each working spouse to compute tax separately and add the results.
The worksheet tries all whole-dollar allocations of deductions and exemptions, applying 4% above $10,000
in each column and rounding each tax per page 22. A sole earner has one band. For the high-income renter
couple, $442,529 less $15,000 exemptions and $27,787 gifts leaves $379,742 above two bands.
Assigning $17 of allowances to the first spouse gives $262,512 and $117,230 above the bands,
or $10,500 + $4,689 = $15,189. As a sensitivity, the 2025 page 27 line 2 presentation sums excesses
before multiplying. At 4% that gives $15,190, reducing federal tax by $0.24 through Schedule A.
This is the only launch difference under that ordering. It also adds $1 to three joint edits
(owner mortgage, renter gifts and renter medical), with no federal change. Both readings pass.
Use the current published combined-return election throughout.

**Signed working senior owner.** The [approved parcel](p836.md) on the 2025 roll paid in 2026 gives
($25,000 − $7,500) × .080 = $1,400 under [Rule 1 §101](../sources/p836-ms-home.txt).
The alternative regular credit of at most $300 would leave at least $1,700. No second refund applies.
One worker owes .04 × ($55,000 − $4,600 − $13,500 − $10,000) = $1,076. The
[IRS table](../sources/p672-tax-table.txt) at $40,650 joint gives $4,385 versus PE's continuous $4,382.
Add $4,207.50 FICA, $1,500 × 7.06 / 7 sales, $244.5557 federal and $304.5294 state gasoline and
$1,400 property for **$13,130.44**, versus $13,127.44 using PE.

## Louisiana

[IT-540](../sources/p4-sc-la-return.txt) lines 7–11 and Schedule E 06E–07E remove taxable Social Security
and up to $12,324 of ordinary pension per [eligible recipient age 65](../sources/p849-la-age.txt).
[RIB 26-019](../sources/p4-sc-la-2026-final.txt) gives that limit and $12,838 single or $25,676 head/joint.
No additional dependent amount. Line 9D is zero even on medical edits. Round 3% on the remainder.
[Chart A](../sources/p849-irs.txt) screens gross income at $16,100 single, $24,150 head or $32,200 joint,
adding $2,050 single or $1,650 per joint senior. [R.S. 47:101(A)(1)](../sources/p4-sc-la-filing-law.txt)
eliminates tax below the filing requirement before line 16's refundable 5% of federal EIC.
The [IRS EIC table](../sources/p736-nm-eic.txt) gives $475, $650, $6,610, $2,728 and $7,316
for the five eligible wage households, producing $24, $33, $331, $136 and $366.
Use [#849's parcel](p849.md) with [approved freeze](../sources/p849-la-freeze.txt), $45,000 prior AGI,
no improvements and no city levy. ($22,500 − [homestead $7,500](../sources/p849-la-home.txt)) × .100
gives $1,500. A $5,000 higher assessment would add $500.

**Signed single EIC renter.** $15,000 − $1,672 = $13,328, below the filing threshold.
In PE US 2.162.1 under `variables/gov/states/la/tax/income/`, `la_taxable_income.py` lines 11–24
and `la_income_tax_before_non_refundable_credits.py` lines 13–17 apply 3% to $490 without this gate.
PE therefore gives $14.70 − $23.7599 = −$9.0599 versus −$24. The federal EIC contributes
+$0.1980 to the difference. With zero other charges beyond FICA, sales and gasoline, the form total is
−$475 − $24 + $1,019.592 + $632.886 + $97.7075 + $111.1157 = **$1,362.30**.
PE plus hand charges gives $1,377.04. Retain the full −$14.74 difference on both tenures.

### Care facts for #669

Use [the shared care contract](p763.md) and [#669](https://github.com/yuorme/tax-visualizer/issues/669).
Pages 3–4 of the [2026 guide](../sources/p4-sc-la-workforce-guide.txt) require R-10614 proof.
The joint fixture explicitly uses nonparticipating providers for both children in both tenures.
Set each dependent's `laCertifiedCareStars` to 0. The pinned PE person variable
`la_quality_rating_of_child_care_facility` defaults to zero, matching these facts only.
The comparison leaves the original blanks incomplete. Neither a missing pair nor one zero with the
second answer missing proves zero. The alternative ratings below are separate hand checks.

[§21(a),(c)](../sources/p4-fed-usc-21.txt) and [Form 2441](../sources/p736-nm-eic.txt) apply 40% to
$3,000 of the four-year-old's $6,000 and cap $1,200 at $1,038 of federal tax on $10,379.
[R.S. 47:297.4](../sources/p4-sc-la-care-law.txt) and the [nonrefundable worksheet](../sources/p763-la-worksheets.txt)
give 30% × $1,038 = $311 rounded. Only $266 fits. A five-star claim could add $622 of entitlement
versus $0 without a certificate, but both apply $0 more this year. The $136 EIC refund remains.

For ages two and five, $7,000 + $5,000 paid, the $6,000 federal cap at 35% gives $2,100,
below $7,943 on $70,329 taxable. At $102,529 AGI the ordinary credit is min($25, $210) = $25.
State tax rounds to $2,306 before credits. Two and five stars add round($25 × (.5 + 2)) = $63.
Two five-star certificates add $100. State net is $2,281, $2,218 or $2,181 respectively.
Federal net is $7,943 − $2,100 − $4,400 = $1,443. Add $7,843.4685 FICA, $2,015.934 sales and
$417.6463 fuel to federal and state net. Without certificates that gives **$14,001.05 renter** and
**$15,283.19 owner**. The [contrast test](../../../../tests/us/p736/states/LA/state.test.ts)
checks the same annual decreases at home and in the comparison column.

## Editor and mutation checks

The [editor worksheet](../../../../tests/us/p736/states/MS/worksheet.py) accepts scenario facts only.
Use [Pub. 15](../sources/p4-fed-irs-p15.txt) page 2 for 6.2% and 1.45% on covered wages,
[Topic 424](../sources/p4-fed-irs-401k-treatment.txt) for traditional versus Roth deferrals,
[Pub. 505](../sources/p4-fed-irs-p505.txt) for cash gifts, [Schedule A](../sources/p4-fed-irs-salt-correction.txt)
for the larger tax payment plus property, [Form 8880](../sources/p4-fed-irs-savers.txt) lines 6–12,
[Schedule 8812](../sources/p4-fed-irs-8812-draft-instructions.txt) and the IRS Tax Table above.
Two $10,000 traditional contributions leave $72,529 wages for income tax and $92,529 for FICA.
$4,343 − $400 − $4,400 = −$457 federal. Renter totals are $10,250.54 MS and $10,194.14 LA.
The $3,000 per worker after-tax premium edit instead gives $15,857.07 and $15,556.58 respectively.
The [tests](../../../../tests/us/p736/states/MS/state.test.ts) check all 116 edited totals to the cent.
Deleting the employee zero or adding $124 to the care head's net state line fails acceptance in both tenures.

## Reproduce

Set `venv` to the [pinned Python environment](p736.md) for the two changed oracle keys only.

```sh
fnm exec --using=26 npm ci
a=scripts/us/acceptance
s=tests/us/p736/states
t=$(mktemp -d)
fnm exec --using=26 node --import tsx "$a/export.ts" --staged MS LA > "$t/inputs"
for code in MS LA; do
  python3.12 -B "$a/worksheet.py" "$code" < "$t/inputs" | cmp - "$s/$code/hand.csv"
done
grep '"state":"LA".*"profile":"mfj-child-care"' "$t/inputs" | "$venv/bin/python" -B "$a/oracle.py" | cmp - "$s/LA/supplement.csv"
fnm exec --using=26 node --import tsx "$s/MS/state.test.ts" --export-edits | python3.12 -B "$s/MS/worksheet.py" --edits
fnm exec --using=26 node --import tsx "$a/batch.ts" --exceptions MS LA
fnm exec --using=26 node --import tsx --test tests/us/p736/*.test.ts tests/us/p10/*.test.ts "$s"/{MS,LA}/state.test.ts
```
