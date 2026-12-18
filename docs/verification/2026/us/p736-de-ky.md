# Delaware and Kentucky launch returns for 2026

**Both states remain unsigned under [#904][task].** The [Kentucky correction](p972-ky-gifts.md)
resolved [#972][defect]. The four itemizers now agree with PE and Kentucky's scratch pass count
rose from 18 to 22. The original investigation below uses `1990351e`.
Both states still need the [#736][integration] statewide deduction
comparison reconciled and review of the conditional facts below. Publication found no other blockers.
The [discovery test](../../../../tests/us/p736/batch.test.ts) requires a passing bundle for every state
directory. As in [Vermont](p736-vt.md), the executable worksheets run in scratch. No shared rows,
declarations, attribution, approvals or expectations change.

| Comparison | Complete | Pass | Raw PE mismatches | Worst signed annual USD | Key |
| --- | ---: | ---: | ---: | ---: | --- |
| Stock DE, no hand rows | 30 | 0 | 0 | unavailable | — |
| Stock KY, no hand rows | 30 | 0 | 4 | unavailable | — |
| DE scratch, both views | 30 | 22 conditional | 0 | +4.5000 | `DE/mfj-senior-working/owner` |
| KY scratch, both views | 30 | 18 conditional | 4 | −76.9637 | `KY/mfj-high-itemizing/renter` |

Positive means higher app tax. Each state has 15 profiles × two tenures. The pinned comparison uses
identical remittances. Worst aligned and statewide differences after adding the hand-only lines are
+4.5000 and +4.5000 for DE, −76.9637 and −76.9615 for KY on the keys above. The separate
[filed worksheet](../../../../scripts/us/acceptance/filed-worksheet.ts) uses the independent state
return and employee amounts with PE federal income and FICA. Its worst differences are +3.0000 and
−77.0057 on the same keys. These are alternative comparisons of the same tax. Never sum them.

The independent full return instead recalculates the remittance and the federal tax it buys. It
compares every charge, credit, election of federal deduction, SALT, taxable income and signed total
to the [publication scenarios](../../../../src/us/publication/check.ts). All agreement is conditional
on the facts below. Within $15 on **each** calculation and the combined total, the counts are

| State | Aligned | Statewide home | Other home column | Offered edits | Worst full return | Worst edit |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| DE | 30/30 | 30/30 | 30/30 from DC | 58/58 | $0 to cents | $0 to cents |
| KY | 26/30 | 26/30 | 26/30 from KS | 56/58 | −$58.52 joint high, both tenures | −$16 joint two children, gifts, both tenures |

The [shared comparison](../../../../scripts/us/acceptance/compare.ts#L839-L848) checks ordinary
deduction against PE US 2.162.1's `taxable_income_deductions`. Its
`parameters/gov/irs/deductions/deductions_if_not_itemizing.yaml` includes
`additional_senior_deduction`. The app records [Schedule 1-A lines 37–43](../sources/p672-schedule-1a.txt)
separately. For single retired, joint retired, single working and joint working the differences are
−$6,000, −$12,000, −$2,076 and −$6,000 respectively, both tenures in each state. Taxable incomes
agree at $0, $0, $120,174 and $40,650. This is the only failing component on those 16 keys. It adds
nothing to annual tax. Preserve the test and reconcile definitions in [#736][integration].
Do not approve an offset or treat any of those keys as passed.

## Kentucky gifts and the annual effect

The [old attribution](p736.md#L831) relied on December 2024 conformity. [KRS 141.010(21),
141.019(2)(a)–(m) and 141.0101](../sources/p736-de-ky-ky.txt) and
[2026 KY-1345 pp. 5–6](../sources/p4-sc-ky-efile.txt)
adopt the December 31, 2025 IRC for tax years beginning in 2026. The codification includes both
HB 757 and HB 869. Neither the exclusions nor the depreciation rules remove [§170(b)(1)(I)
and the effective date of PL 119-21 §70425](../sources/p4-fed-usc-170.txt#L182). Apply the
0.5% floor to cash gifts, even on a Kentucky-only itemization.
The prior [Schedule A line 7](../sources/p4-sc-ky-schedule-a.txt)
records the payment. It predates the new limit.
The [engine](../../../../src/us/engine/state/base/regions/sc/spouse-elections.ts#L302-L315)
takes the full gift. [#972][defect] tracks the fix and new golden and boundary coverage.

In the pinned wheel under `variables/gov/`, `states/ky/tax/income/deductions/ky_itemized_deductions_unit.py`
lines 20–37 start with `itemized_deductions_less_salt`, excluding medical and second-home interest.
`irs/income/taxable_income/deductions/itemizing/charitable_deduction.py` lines 198–202 apply the
floor. With no other adjustments, 3.5% × (AGI − principal interest − gift + 0.005 × AGI) reproduces
the raw state liability within one cent in each view. PE is right about the floor. No line replacement.
For the four affected keys the raw return holds the lower payment fixed. The second calculation feeds
the whole-dollar corrected state tax back into Schedule A. The replay independently checks both
federal results and recaptures the changed statewide payment with its own digest.

| Profile | KY app → filed | Federal change after repricing | App minus filed annual |
| --- | ---: | ---: | ---: |
| Single high owner | 8,866 → 8,919 | −16.96 | −36.04 |
| Single high renter | 9,741 → 9,794 | −18.55 | −34.45 |
| Joint high owner | 13,179 → 13,256 | −18.48 | −58.52 |
| Joint high renter | 14,439 → 14,516 | −18.48 | −58.52 |

Single AGI $298,328 gives $20,000 − $1,491.64 of gifts. The owner adds $25,000 mortgage interest.
The $53 higher payment reduces federal tax at 32% for owners and 35% for renters. The offered
$8,000 gift edit gives $1,761 → $1,772 single and $2,959 → $2,975 joint at $58,328 and $92,529 AGI.
Both retain federal standard. The joint case takes $7,537 of gifts across both spouses and the
$16 error blocks. The single $11 difference shares the same cause.

**Worked KY joint high owner.** $280,000 + $170,000 − $7,471 = $442,529. Round $30,000 −
$2,212.645 to $27,787, add $36,000 interest and tax $378,742 at 3.5%, giving $13,256. Lawrenceburg
has $0 occupational charge. Add $5,209.192462 county and $2,196.201439 city for the statewide
benchmark. Federal SALT rises from $15,033.574447 to $22,438.968348 including $1,777.574447
property. Deduct another $63,787.355. On $356,302.676652 taxable, $35,932 + 24% of the excess
over $211,400 less $2,250 child credit gives $68,458.6424. The statewide signed sum is

```text
68,458.6424 federal + 13,256 KY + 7,405.393901 local + 0 employee state
+ 21,979 Social Security + 6,416.6705 Medicare + 1,732.761 additional
+ 2,126 sales + 1,777.574447 property + 211.172935 federal fuel + 291.763303 KY fuel
= 123,654.9785 versus app 123,596.4585
```

Lawrenceburg uses $70,235.9369 federal and totals $118,026.8791. The annual difference survives
both payment choices. Recheck all four payments, digests and the gift edits after [#972][defect].
The integrator owns any reclassification in the raw ledger.

## Local charges and state returns

- **DE.** [Wilmington's rate](../sources/p4-sa-fix-de-wilmington.txt) and the
  [authority limit](../sources/p4-sa-de-local-authority.txt) give zero county tax and zero in
  Kent County. Use 1.25% × [73,512 residents, place 77580](../sources/p4-sa-census-places.txt)
  / [1,059,952 statewide, 040/10](../sources/p4-sa-census-counties.txt) on gross wages for the
  city proxy. [19 Del. C. §§3701(24), 3705(b),(d)–(f)](../sources/p4-sa-de-leave.txt)
  and [1401 §§5.5, 6.4.5](../sources/p736-de-ky-de.txt) use each worker's capped FICA wages.
  Assume [25+ covered workers](../sources/p4-sa-de-labor.txt), no waiver or private plan and half of
  0.32% parental + 0.4% medical + 0.08% family withheld. Include the 0.4% once in payroll.
  [Rev. Rul. 2025-4 holding 1](p545.md) includes it in an itemizer's line 5a payment.
- [PIT-RES instructions lines 6–23, 26–34 and Schedule II](../sources/p587-de-pit-res-instructions.txt),
  [§§1106–1110](../sources/p4-sa-de-law-base.txt), [§§1114, 1117](../sources/p4-sa-fix-de-personal-credit.txt)
  and [line 31](../sources/p765-de-return.txt) govern. Follow [p856](p856.md#delaware) for each
  pension, benefit, line 11 exclusion and age box. Compare joint with status 4, a common deduction
  method and proportional allocation of unassigned items. Retain property and remove income taxes.
  Use the [midpoint table](../sources/p4-sa-fix-de-table.txt) below $60,000 and
  [rate schedule](../sources/p4-sa-de-tax-rates.txt)
  above. Allocate $110 per person and extra age-60 box, then half of Form 2441 to the lower taxable
  column. Compare 20% nonrefundable EIC against 4.5% refundable on the higher column. For the head
  with two children, $418 − $330 − $297 = −$209 net. Never deduct that refund a second time.
- **KY.** [Anderson N/A](../sources/p4-sc-ky-county-rates.txt), the
  [city register](../sources/p4-sc-ky-city-register.txt)
  and [employer inventory](../sources/p4-sc-ky-university-payroll.txt) support the assumed ordinary
  zero at Lawrenceburg, place 44146. Statewide, rebuild the [$75,000 benchmark](p4-sc.md#kentucky)
  from the [107 pinned source extracts and normalized schedules](../../../../tests/us/p4-sc/packets/KY-local.json).
  Use [Census 050 county and 157 place parts](../sources/p4-sc-ky-population.txt), largest remainders
  for block splits, day-weighted levy periods and the county residuals. Include Boone $625, Campbell
  $775, [Clark credit](../sources/p4-sc-ky-clark-credit.txt),
  [Daviess exclusion](../sources/p4-sc-ky-owensboro-return.txt)
  and district charges once. Divide the population-weighted dollars across 560 areas by 4,606,864
  and $75,000. Apply 1.15759832494% county and 0.48804476415% city before
  [§125 and deferrals](../sources/p4-sc-ky-kenton.txt).
  The occupational charge is the same amount paid on line 5a. No separate wage tax or local refund.
  Older rates, absent-city zeros, school boundaries and the linear benchmark are estimates.
- [Form 740 lines 5–24](../sources/p4-sc-ky-return.txt), [Schedule M 9–10](../sources/p849-ky-m.txt),
  [P 1–4](../sources/p849-ky-p.txt) and [ITC B–C](../sources/p849-ky-itc.txt) remove taxable benefits,
  exempt up to $31,110 of each private pension and allow $40 per age-65 box. Compare one $3,360
  deduction to one per earning spouse and proportional itemization. Round columns before pooling.
  [KY-1345 pp. 6–7](../sources/p4-sc-ky-efile.txt) and [KRS 141.066](../sources/p4-sc-ky-family-law.txt)
  give full family credit below the size threshold and zero above 133%. All cases fall in these
  extremes using the greater AGI. [KRS 141.067](../sources/p763-ky-067.txt) then takes 20% of
  allowed federal care, $208 or $420. No other [special claims](../sources/p4-sc-ky-credit-inventory.txt).
  [Employee UI](../sources/p4-mw-ui-financing.txt), [disability](../sources/p4-w-dol-tdi.txt) and
  [leave inventory](../sources/p4-sc-leave-inventory.txt) support zero other worker charges in both states.

**Worked DE joint working senior owner.** [p856](p856.md) gives AGI $55,000 + $25,500 = $80,500.
Federal taxable is $80,500 − $33,850 − $6,000 = $40,650. Delaware removes benefits and $9,000.
The $46,025 midpoint yields $2,168 less $440 = $1,728. PE uses continuous tax of $1,726.50
and $4,382 federal. Standard holds in both views. The state payment is $1,728, plus $47.680933
city statewide. The app and worksheet agree on

```text
4,385 federal + 1,728 DE + 3,410 Social Security + 797.50 Medicare + 220 leave
+ 1,500 property + 134.984382 federal fuel + 168.730477 state fuel + 0 sales
= 12,344.2149 Kent County, or 12,391.8958 with the city estimate
```

## Shared worksheet and conditional facts

Use the [15 profile inputs](../../../../data/us/2026/publication/profiles.yaml) for ordinary full-year
residents and workers. Owner and renter differ only as specified, including interest. The DC and KS
home columns keep spending, value, premiums and miles from home. All survey, location, timing,
prior-form and household proxies here are **estimated: true** under [#904][task] and [#736][integration].
Recheck final forms before signing.
The code below uses the [common generator](../../../../scripts/us/acceptance/worksheet.py)
and adapts the [Vermont federal worksheet](p736-vt.md) to these facts.

- Read [KFF worker contributions](../sources/p4-fed-kff.txt) of $1,672 single or $7,471 family once
  from the higher earner unless overridden. [Section 125](../sources/p4-fed-irs-fringe.txt) reduces
  box 1 and FICA. [Traditional deferrals](../sources/p4-fed-irs-401k-treatment.txt) reduce only
  box 1. Roth reduces neither. [Pub. 15](../sources/p4-fed-irs-p15.txt) gives 6.2% per worker
  up to $184,500 and 1.45% on all FICA wages. [8959 lines 5–7](../sources/p736-irs-8959.txt)
  add 0.9% over $200,000 or $250,000 joint. Use [Pub. 915 worksheet 1](../sources/p791-irs-915.txt)
  for benefits. See [p849](p849.md#kentucky) and [p856](p856.md) for senior ages and private pensions.
- [IRS 2025 sales tables](../sources/p4-mw-irs-2025.txt#L1151) use box 1 plus gross pension and
  benefits, by household size. Divide by the heading rate and apply
  [2026 combined rates](../sources/p4-mw-sales-2026.txt)
  of [6% KY](../sources/p4-sc-ky-sales.txt) and [zero DE](../sources/p4-sa-de-sales.txt). For DE's
  sales-rate edit use the same income cell in all 46 donor tables weighted by 333,154,013 Census
  residents. Single spending $11,378.0169 × 9% gives $1,024.0215.
- [ACS 0400000US10, 21, 11 and 20](../sources/p4-sc-acs-housing.txt) supply B25064 monthly rent,
  B25077 value and B25090/B25082 tax per dollar. No direct renter property charge, additional relief
  or special claims. For the [assumed parcels](https://github.com/yuorme/tax-visualizer/issues/794),
  use [DE approval](../sources/p856-de-application.txt) and [school credit](../sources/p856-de-school.txt)
  on $200,000 × (6 + 4) mills less half the school portion capped at $500. Paid up, domiciled since
  2012, applied by April 30 and 65 by June 30. [KY qualification](../sources/p849-ky-relief.txt) and
  [2025–26 amount](../sources/p849-ky-home.txt) give ($249,100 − $49,100) × .008 = $1,600 once.
- Multiply [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt) rural and urban interstate, other arterial
  and remaining volumes by [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt) car plus light truck shares.
  Divide miles by [DL-201 drivers](../sources/p4-mw-fhwa-drivers-2024.txt) for each home, giving
  9,586.441746 DE and 14,997.268671 KY per adult.
  Weight [NRCan](../sources/nrcan-passenger-transportation-variables.txt)
  7.7 and 10 by 9.871 × 13,261 and 11.506 × 15,180, round to 9.0 L/100 km and multiply miles by
  [1.609344 × .09 / 3.785411784](../sources/p4-fed-nist-units.txt).
  [EIA January and July E4 and D16](../sources/p4-sa-eia-fuel.txt)
  give 18.4¢ federal and 23¢ DE. [KY 26.4¢](../sources/p4-sc-ky-gas.txt) includes 1.4¢ storage.
  Subtract [10¢ for 31 days](../sources/p4-sc-ky-gas-order.txt) and
  [20 more days in 33 places](../sources/p4-sc-ky-gas-extension.txt#L24)
  covering 1,081,666 residents, uniform purchases, for 25.4220¢. Count no second sales levy.
- [Rev. Proc. 2025-32](../sources/p4-fed-irs-inflation.txt) and the [1040 table](../sources/p672-tax-table.txt)
  supply age additions, deductions, brackets and tax. Compare standard plus §170(p) with Schedule A
  [principal interest](../sources/p4-fed-usc-163.txt), qualifying gifts,
  [medical over 7.5%](../sources/p4-fed-usc-213.txt)
  and [SALT](../sources/p4-fed-irs-salt-correction.txt) capped at $40,400. Property plus the larger of
  sales and remittances, with state remittance floored at zero before local tax. [AMT](../sources/p4-fed-usc-55.txt)
  does not bind here. Use [2441](../sources/p4-fed-usc-21.txt) before [Schedule 8812](../sources/p4-fed-irs-ctc.txt),
  $2,200 per qualifying child before phaseout, up to $1,700 refundable subject to 15% over $2,500.
  Use the [EIC table](../sources/p736-nm-eic.txt) and [alternate rows](../sources/p736-vt-eic.txt)
  for eligible SSNs and qualifying resident children. Count each refundable credit once.

### What the fixture choices cost

The replay writes both annual amounts for **each** key and edit in `variants.json`. The figures below
are alternative minus filed USD. They test fixture choices, not adjustments to the PE comparison.
Validate them under [#904][task], [#794](https://github.com/yuorme/tax-visualizer/issues/794) and
[#696](https://github.com/yuorme/tax-visualizer/issues/696) before sign-off.

| Change to the assumed facts | DE | KY |
| --- | ---: | ---: |
| Head care ineligible, either tenure | +1,057 | +746 |
| Joint care ineligible, either tenure | +3,150 | +2,520 |
| Neither saver qualifies on the joint traditional edit | +400 | +400 |
| No approved senior parcel reduction | +500 | +392.80 |
| Working single loses pension domicile qualification | +825 | 0 |
| Employer pays full employee share, joint high owner | −1,077.68 | 0 |
| Premium after-tax, joint high statewide owner | +2,704.53 | +2,527.45 |
| No deductible gifts, joint high statewide owner | +8,063.57 | +7,408.45 |
| No eligible mortgage interest, same owner | +10,445.76 | +9,597.60 |
| Ineligible medical expenses on single owner edit | +516 | 0 |
| Local tax on box 1 instead of gross, joint high statewide owner | −4.92 | −93.44 |
| Zero local tax, same owner | −296.49 | −5,628.10 |
| All personal eligibility alternatives together, same owner | +20,297.05 | +18,682.93 |

Assume documented work-related expenses, eligible providers and no reimbursements or excluded benefits.
$6,000 for one and $7,000 + $5,000 for two give $3,000 × 40% capped at $1,038 and $6,000 × 35% =
$2,100. Ineligibility changes federal child-credit usage too. On the joint $10,000-per-worker
traditional edit, [Form 8880 lines 2–12](../sources/p4-fed-irs-savers.txt) gives 10% of $2,000 each
assuming no student, dependency or distribution disqualification. Roth alone gives no award.
The combined probe removes care, saver, parcel, pension domicile, interest, gift and medical eligibility,
sets premiums after-tax and removes employee leave withholding. The geography alternatives are separate.
Wilmington instead of the statewide city proxy adds $3,978.51 on the joint high owner. Replacing
Lawrenceburg with the statewide rate is a benchmark, not evidence for a particular employer.

## Reproduce

For the [current Kentucky replay](p972-ky-gifts.md#acceptance-replay), use the statutory payments
of $8,919, $9,794, $13,256 and $14,516 in the order above. Recapture both views from the corrected
export. Expect 22/30 conditional passes and eight senior deduction failures.

The commands below reproduce the **historical 18/30** and checksum at `7dbe0d2b`, the commit
that added this worksheet to `1990351e`. Run them from the repository root in a fresh shell.
The archive keeps the old payment controls (including $8,866) with their matching scorer and captures.
Set `PE_PYTHON` to an absolute path for
[Python 3.12 with PE US 2.162.1 and core 3.39.0](p736.md#reproduce-the-comparison).
The stock preview exits 1 with both states withheld. Use the following block to reproduce the
worksheet comparison. It byte-checks the aligned capture, generates only the 60 missing rows and
supplements, then reruns just the four changed payment keys. The scratch hash binds the publisher
extracts, packet pins, inputs, calculations, raw scores and alternatives. It confers no independent approval.
The wrong-line probes drop a county zero, alter a city payment and combine $9 state and property errors.

```sh
set -e
repo=$(mktemp -d)
git archive 7dbe0d2b20070a6b415a55388eae5600637d72ad | tar -x -C "$repo"
cd "$repo"
fnm exec --using=26 npm ci
d=$(mktemp -d)
echo "$d"
mkdir "$d/sheet"
a=scripts/us/acceptance
export PYTHONPATH="$a"
note=docs/verification/2026/us/p736-de-ky.md
awk -v d="$d" '/^```(python|js)$/{inside=1; getline; file=d "/" $2; next} /^```$/{inside=0} inside {print >file}' "$note"
printf 'from prices import calculate\n' > "$d/sheet/worksheet.py"
fnm exec --using=26 node --import tsx "$a/export.ts" DE KY > "$d/base"
python3.12 -B "$d/generate.py" < "$d/base"
"$PE_PYTHON" -B "$a/oracle.py" < "$d/base" > "$d/pe.csv"
grep -E '^(state,|DE,|KY,)' docs/verification/2026/sources/p736-policyengine.csv | cmp - "$d/pe.csv"
"$PE_PYTHON" -B "$a/oracle.py" --supplement "$d/hand.csv" < "$d/base" > "$d/supplement.csv"
"$PE_PYTHON" -B "$a/oracle.py" --supplement "$d/statutory.csv" < "$d/changed" > "$d/repriced.csv"
fnm exec --using=26 node --import tsx "$d/observe.mjs" > "$d/observed"
fnm exec --using=26 node --import tsx "$d/score.mjs"
python3.12 -B "$d/verify.py" > "$d/results"
cat "$d/results"
grep -Fxq 'Scratch SHA-256 ccfbbee6e045e6a38b461502c6b4611317fd85a2e5e01f46048e5f088c54bbc1' "$d/results"
```

```sh
fnm exec --using=26 node --import tsx scripts/us/acceptance/batch.ts --exceptions DE KY
```

[task]: https://github.com/yuorme/tax-visualizer/issues/904
[defect]: https://github.com/yuorme/tax-visualizer/issues/972
[integration]: https://github.com/yuorme/tax-visualizer/issues/736

<details>
<summary>Independent calculations and four-decimal generator</summary>

```python
# prices.py
import csv, json
from datetime import date
from functools import cache
from math import floor, ceil
from pathlib import Path
from worksheet import common, housing, sales_tables, sales_tax, source, FIPS, worker_payments

def whole(x):
    return floor(x+.5)

@cache
def kentucky():
    # Reaggregate the normalized publisher schedules, including overlap populations.
    packet=json.loads(Path("tests/us/p4-sc/packets/KY-local.json").read_text())
    census={(r[0],r[2],r[3]):int(r[-1]) for r in csv.reader(source("p4-sc-ky-population.txt").splitlines())
            if r and r[0] in ("050","157")}
    charges={}
    for levy in packet["levies"]:
        c=levy["calculation"]
        key=levy["key"]
        if c["kind"]=="schedule":
            bands=c["brackets"]
            tax=c["fixedAnnualAmount"]-c["nonrefundableCredit"]
            for i,b in enumerate(bands):
                end=bands[i+1]["from"] if i+1<len(bands) else 75000
                tax+=max(0,min(c["baseAtBenchmark"],end)-b["from"])*b["rateFraction"]
        else:
            tax={"ky-county-015":75000*.008+25,"ky-county-037":75000*.010+25,
                 "ky-clark-winchester-credit":max(0,75000*(.015-.0215))}[key]
            assert tax==c["taxForEffectivePeriod"]
        period=levy["effective"]
        days=(date.fromisoformat(period["through"])-date.fromisoformat(period["from"])).days+1
        charges[key]=(levy["component"],tax*days/365)
    totals=dict(county=0,city=0)
    population=count=0
    for county in packet["counties"]:
        code=county["id"][-3:]
        residents=census["050",code,"00000"]
        assert residents==county["residents"]
        blocks={b["id"]:b["residents"] for b in county.get("blocks",[])}
        areas={a["id"]:a for a in county["areas"]}
        groups=[]
        remaining=set(areas)
        for p in county["places"]:
            n=census["157",code,p["id"][-5:]]
            assert n==p["residents"]
            groups.append((p["areaIds"],n))
            residents-=n
            remaining.difference_update(p["areaIds"])
        groups.append((sorted(remaining),residents))
        for ids,n in groups:
            weights={i:sum(blocks[b] for b in areas[i].get("blockIds",[])) if len(ids)>1 else 1 for i in ids}
            total=sum(weights.values())
            parts={i:n*w//total for i,w in weights.items()}
            for i in sorted(ids,key=lambda i:(-(n*weights[i]%total),i))[:n-sum(parts.values())]:
                parts[i]+=1
            for i,pop in parts.items():
                population+=pop
                count+=1
                if i=="ky-county-005-place-44146":
                    assert pop==12329 and not areas[i]["levyKeys"]
                for key in areas[i]["levyKeys"]:
                    level,tax=charges[key]
                    totals[level]+=pop*tax
    assert (population,count)==(4606864,560)
    return tuple(t/(population*75000) for t in totals.values())

@cache
def extension():
    notice=source("p4-sc-ky-gas-extension.txt").split("the cities of ")[1].split(";")[0]
    towns=set(notice.replace(" and ",", ").split(", "))
    counties={"Jefferson","Carter","Graves","Magoffin","Morgan","Wolfe"}
    records=list(csv.reader(source("p4-sc-ky-population.txt").splitlines()))
    covered={r[2] for r in records if r and r[0]=="050" and r[8].removesuffix(" County") in counties}
    population=sum(int(r[-1]) for r in records if r and (r[0]=="050" and r[2] in covered or
        r[0]=="157" and r[2] not in covered and r[8].removesuffix(" city") in towns))
    assert len(towns)==27 and len(covered)==6 and population==1081666,population
    return population/4606864

@cache
def spending(income,size):
    pops={r[1]:int(r[-1]) for r in csv.reader(source("p4-sa-census-counties.txt").splitlines())
          if r and r[0]=="040"}
    amounts=people=0
    for code,(rate,bands) in sales_tables()[0].items():
        pop=pops[FIPS[code]]
        amounts+=pop*next(c[size-1] for low,c in reversed(bands) if income>=low)*100/rate
        people+=pop
    assert people==333154013
    return amounts/people

def delaware_tax(x):
    if x<60000:
        x=50*(x//50)+25
    else:
        return whole(2943.50+whole(6.6*(x-60000))/100)
    return whole(sum(max(0,min(x,hi)-lo)*rate for lo,hi,rate in [
        (2000,5000,.022),(5000,10000,.039),(10000,20000,.048),
        (20000,25000,.052),(25000,60000,.0555)]))

def resident(code,people,wages,agi,k,eic,care,items,ky_items,domicile):
    n=len(people)
    ages=[p["age"] for p in people]
    pension=[p.get("annualQualifyingPension",0) for p in people]
    if code=="KY":
        inc=[w+max(0,p-31110) for w,p in zip(wages,pension)]
        def due(x,d):
            return whole(max(0,x-d)*35/1000)
        options=[due(sum(inc),max(3360,ky_items))]
        if min(inc)>0 and n==2:
            options.append(sum(due(x,3360) for x in inc))
            options.append(sum(due(x,whole(ky_items*x/sum(inc))) for x in inc))
        tax=min(options)
        personal=min(tax,40*sum(a>=65 for a in ages))
        tax-=personal
        limit=(15960,21640,27320,33000)[n+k-1]
        assert agi<=limit or agi>1.33*limit
        family=tax if agi<=limit else 0
        credits={"ky-personal":personal,"ky-family-size":family,"ky-dependent-care":min(tax-family,whole(care*.2))}
        return min(options)-sum(credits.values()),credits

    inc=[w+max(0,p-(12500 if domicile else 0)) for w,p in zip(wages,pension)]
    options=[]
    for split in ([False,True] if n==2 and min(inc)>0 else [False]):
        parts=[[0],[1]] if split else [list(range(n))]
        bases=[]
        for part in parts:
            size=len(part)
            x=sum(inc[i] for i in part)
            if min(ages[i] for i in part)>=60 and x<=10000*size and sum(wages[i] for i in part)<2500*size:
                x-=2000*size
            standard=3250*size+2500*sum(ages[i]>=65 for i in part)
            item=whole(items*inc[part[0]]/sum(inc)) if split else whole(items)
            # Both spouses use the same method.
            use_items=items>3250*n+2500*sum(a>=65 for a in ages)
            bases.append(max(0,x-(item if use_items else standard)))
        for first in (range(k+1) if split else [k]):
            taxes=[delaware_tax(x) for x in bases]
            personal=0
            for i,part in enumerate(parts):
                claim=110*((first,k-first)[i]+len(part)+sum(ages[j]>=60 for j in part))
                personal+=min(claim,taxes[i])
                taxes[i]=max(0,taxes[i]-claim)
            low,high=bases.index(min(bases)),bases.index(max(bases))
            offset=min(taxes[low],whole(care/2))
            taxes[low]-=offset
            nr,ref=min(taxes[high],whole(.2*eic)),whole(.045*eic)
            credits={"de-personal-credit":personal,"de-dependent-care":offset,
                     "de-ordinary-housing-relief-default":0,
                     "de-eitc-election:nonrefundable":nr if nr>ref else 0,
                     "de-eitc-election:refundable":ref if nr<=ref else 0}
            options.append((sum(taxes)-max(nr,ref),credits))
    return min(options,key=lambda opt:opt[0])

@cache
def table(file,width):
    result = {}
    for line in source(file+".txt").splitlines():
        fields=line.replace(",","").split()
        if len(fields)==width and all(s.isdigit() for s in fields):
            low,high,*values=map(int,fields)
            if high==low+50:
                result[low]=values
    return result

def federal_tax(base,joint,head):
    if not base:
        return 0
    if base<100000:
        return table("p672-tax-table",6)[int(base//50)*50][1 if joint else 3 if head else 0]
    assert not head
    x=base/(2 if joint else 1)
    assert 105700<x<403550
    tax=17966+.24*(x-105700)+.08*max(0,x-201775)+.03*max(0,x-256225)
    return tax*(2 if joint else 1)

def compute(row,view,*,care=True,saver=True,withhold=True,relief=True,domicile=True,
            after_tax=False,eligible_gift=True,interest=True,qualifying_medical=True,
            floor_ky=True,local_net=False,local_zero=False,full_city=False):
    code=row["state"]
    de=code=="DE"
    home=row.get("home","US-"+code)[3:]
    unit=row["filingUnit"]
    hh,over=row.get("household",{}),row.get("homeOverrides",{})
    people,kids=unit["adults"],unit["dependents"]
    k,n=len(kids),len(people)
    old=sum(p["age"]>=65 for p in people)
    joint,head=n==2,unit["filingStatus"]=="head-of-household"
    workers=worker_payments(home,unit)
    if after_tax:
        workers=[(g,p,0,t) for g,p,h,t in workers]
    gross=sum(w[0] for w in workers)
    wages=[g-h-t for g,_,h,t in workers]
    fica=[g-h for g,_,h,t in workers]
    earned=sum(wages)
    pension=sum(p.get("annualQualifyingPension",0) for p in people)
    ss=sum(p.get("socialSecurityBenefits",{}).get("gross",0) for p in people)
    provisional=earned+pension+ss/2
    lo,hi=(32000,44000) if joint else (25000,34000)
    taxable_ss=min(.85*ss,.5*min(ss,max(0,min(hi,provisional)-lo))+.85*max(0,provisional-hi))
    agi=earned+pension+taxable_ss
    owner=row["tenure"]=="owner"
    bill,_,value=housing(code)
    prop=over.get("annualPropertyBill",hh.get("homeValue",housing(home)[2])*bill/value) if owner else 0
    if owner and old:
        prop=(2000-500*relief) if de else (249100-49100*relief)*.008
    if home=="DE":
        spend=spending(earned+pension+ss,n+k)
    else:
        spend=sales_tax(home,unit,workers)*100/sales_tables()[1][home]
    spend=hh.get("annualTaxableSpending",spend)
    sales=spend*over.get("combinedSalesPercent",0 if de else 6)/100
    cr,ci=(0,.0125*73512/1059952) if de else kentucky()
    if full_city and de:
        ci=.0125
    if view=="aligned" or local_zero:
        cr=ci=0
    base=earned if local_net else gross
    county=base*over.get("countyEffectivePercentOfGross",cr*100)/100
    city=base*over.get("cityEffectivePercentOfGross",ci*100)/100
    _,q=common({**row,"state":home})
    gallons=hh["annualMiles"]*1.609344*.09/3.785411784 if "annualMiles" in hh else q["gallons"]
    if hh.get("litresPer100Km")==0:
        gallons=0
    fuel=.23 if de else .264-.10*(31+20*extension())/365
    covered=sum(min(w,184500) for w in fica)
    leave=covered*.004 if de and withhold else 0
    lines={"property":prop,"sales":sales,"county-income":county,"city-income":city,
           "federal-gasoline":gallons*.184,"state-gasoline":gallons*fuel,
           "federal-social-security":covered*.062,"federal-medicare":sum(fica)*.0145,
           "federal-additional-medicare":max(0,sum(fica)-(250000 if joint else 200000))*.009,
           ("de-full-coverage-state-plan" if de else "ky-employee-payroll-zero"):leave}
    eic=0
    if earned and agi<((26820,58863,65899) if joint else (19540,51593,58629))[k]:
        assert earned==agi
        eic=(table("p736-nm-eic",10)|table("p736-vt-eic",10))[earned//50*50][4*joint+k]
    std=(32200 if joint else 24150 if head else 16100)+old*(1650 if joint else 2050)
    enhanced=old*max(0,6000-.06*max(0,agi-(150000 if joint else 75000)))
    ctc=max(0,2200*k-50*ceil(max(0,agi-(400000 if joint else 200000))/1000))
    expenses=unit.get("dependentCare",{}).get("persons",[])
    fees=sum(p["netExpenses"] for p in expenses) if care else 0
    basis=min(fees,3000*len(expenses),min(wages))
    rate=max(.35,.5-.01*ceil(max(0,agi-15000)/2000))
    assert not basis or agi<=(150000 if joint else 75000)
    care_credit=min(whole(basis*rate),federal_tax(max(0,agi-std),joint,head))
    saving=0
    if saver and joint and 60375<agi<=80500:
        saving=.1*sum(min(2000,w[3]+p.get("roth401kAnnual",0)) for p,w in zip(people,workers))
    gifts=hh.get("annualCharitableGifts",row.get("charity",0)) if eligible_gift else 0
    allowable=max(0,min(gifts,.60*agi)-.005*agi)
    medical=hh.get("annualUnreimbursedMedical",row.get("medical",0))+sum(p-h for _,p,h,_ in workers)
    med=max(0,medical-.075*agi) if qualifying_medical else 0
    mortgage=hh.get("annualMortgageInterest",row.get("mortgageInterest",0)) if interest else 0
    items=mortgage+allowable+med
    net,credits=resident(code,people,wages,agi,k,eic,care_credit,items+prop,
                         mortgage+whole(allowable if floor_ky else gifts),domicile)
    paid=max(0,net)+county+city
    salt=min(40400,prop+max(paid+leave,sales))
    standard=std+min(gifts,2000 if joint else 1000)
    item=items+salt>standard
    if item and paid+leave>=sales:
        paid+=leave
    assert not (basis and item)
    deduction=items+salt if item else standard
    taxable=max(0,agi-deduction-enhanced)
    regular=federal_tax(taxable,joint,head)
    amti=max(0,agi-(items if item else 0)-(140200 if joint else 90100))
    assert agi<500000 and .26*amti+.02*max(0,amti-244500)<=regular
    available=max(0,regular-care_credit-saving)
    additional=min(max(0,ctc-available),1700*k,.15*max(0,earned-2500))
    lines["federal-income"]=max(0,available-ctc)-additional-eic
    lines["state-income"]=net
    federal=dict(adjustedGrossIncome=agi,deduction=deduction,allowedSalt=salt if item else 0,
                 taxableIncome=taxable,regularIncomeTax=regular,earnedIncomeCredit=eic,
                 additionalChildTaxCredit=additional,childTaxCredit=min(ctc,available))
    method=("itemized-income-tax" if paid>=sales else "itemized-sales-tax") if item else "standard"
    return dict(lines=lines,credits=credits,total=sum(lines.values()),payment=paid,federal=federal,
                method=method,enhanced=enhanced,spend=spend)

def calculate(row,quantities,cells):
    # Keep the statutory liabilities and the current payment experiment distinct.
    result={}
    for view,prefix in [("aligned",""),("home","default-")]:
        r=compute(row,view)
        control=compute(row,view,floor_ky=False)
        lines=r["lines"]
        for name in ["county-income","city-income","state-income","federal-income"]:
            result[prefix+name]=lines[name]
        result[prefix+"local-refund"]=0
        result[prefix+"state-refund"]=r["credits"].get("de-eitc-election:refundable",0)
        local=lines["county-income"]+lines["city-income"]
        result[prefix+"state-payment"]=control["payment"]-local
        result[prefix+"statutory-payment"]=r["payment"]-local
        result[prefix+"salt"]=r["federal"]["allowedSalt"]
        if not prefix:
            result.update({k.replace(":","-"):v for k,v in r["credits"].items()})
            for name in ["de-full-coverage-state-plan","ky-employee-payroll-zero","property","sales"]:
                if name in lines:
                    result[name]=lines[name]
            result["state_gasoline"]=lines["state-gasoline"]
    return result
```

```python
# generate.py
import csv, json, sys
from pathlib import Path
from worksheet import generate, keyed
root=Path(__file__).parent
rows=list(map(json.loads,sys.stdin))
hand=keyed(r for code in ["DE","KY"] for r in generate(code,rows,root/"sheet"))
assert len(hand)==60
fields=list(dict.fromkeys(k for r in hand.values() for k in r))
for file in ["hand.csv","statutory.csv"]:
    with (root/file).open("w") as f:
        writer=csv.DictWriter(f,fieldnames=fields,lineterminator="\n")
        writer.writeheader()
        for r in hand.values():
            if file=="statutory.csv":
                if r["default-state-payment"]==r["default-statutory-payment"]:
                    continue
                r={**r,"default-state-payment":r["default-statutory-payment"]}
            writer.writerow(r)
with (root/"changed").open("w") as f:
    for row in rows:
        if row["state"]=="KY" and row["profile"].endswith("high-itemizing"):
            print(json.dumps(row),file=f)
```

</details>

<details>
<summary>Publication observations and unmodified scoring</summary>

```js
// observe.mjs
import assert from "node:assert/strict"
import {resolve} from "node:path"
const load = p => import(resolve(p))
const {context,preview,summary} = await load("scripts/us/acceptance/batch.ts")
const {launchCases} = await load("scripts/us/acceptance/cases.ts")
const {profileScenario,editedScenario,offered} = await load("src/us/publication/check.ts")
const {calculateHousehold} = await load("src/us/engine/household.ts")
const ctx=context(), {launch,data}=ctx
for (const code of ["DE","KY"]){
const target="US-"+code
const i=data.jurisdictions.findIndex(j=>j.jurisdiction===target)
const col=data.jurisdictions[i], near=data.jurisdictions[i-1]
const stock=preview(code,ctx)
assert.deepEqual(stock.checks.findings,[])
assert.equal(summary(stock).otherBlockers,0)
function save(view,profile,scenario,columns,observed){
  const result=observed??calculateHousehold(scenario,{...data,jurisdictions:columns}).results.find(r=>r.jurisdiction===target)
  const {tax,incomeTax}=result
  assert.equal(tax.status,"complete")
  assert.equal(incomeTax.status,"complete")
  const {federal,elections,stateTaxes,estimatedStateLocalIncomeTaxPaid}=incomeTax.value
  const awards=stateTaxes.flatMap(t=>[...t.nonrefundableCredits,...t.refundableCredits])
  const credits={}
  for(const c of awards)credits[c.programId]=(credits[c.programId]??0)+c.amount
  const lines=Object.fromEntries(tax.lines.map(l=>[l.id,l.amount??0]))
  console.log(JSON.stringify({code,view,profile,scenario,lines,credits,total:tax.netYearlyTax,elections,
    payment:estimatedStateLocalIncomeTaxPaid.value,federal:Object.fromEntries(Object.entries(federal).filter(([,v])=>typeof v==="number")),
    enhanced:federal.additionalLines?.enhancedSeniorDeduction??0}))
}
for(const {input:{profile,tenure},result,defaultResult} of launchCases(new Set([code]),launch,data)){
  const p=launch.profiles.find(p=>p.id===profile), home=profileScenario(p,tenure,target)
  save("aligned",profile,home,[col],result)
  save("home",profile,home,[col],defaultResult)
  save("column",profile,profileScenario(p,tenure,near.jurisdiction,target),[near,col])
  if(launch.editableInputs.profiles.includes(profile)) for(const edit of launch.editableInputs.edits){
    if(!offered(edit,profile,tenure,target)) continue
    const s=editedScenario(home,edit)
    assert(!("invalid" in s))
    save(edit.id,profile,s,edit.homeOverrides?[col,near]:[col])
  }
}
}
```

```js
// score.mjs
import assert from "node:assert/strict"
import {resolve} from "node:path"
import {readFileSync,writeFileSync} from "node:fs"
const load=p=>import(resolve(p))
const {context,preview,summary}=await load("scripts/us/acceptance/batch.ts")
const {launchCases}=await load("scripts/us/acceptance/cases.ts")
const {acceptsRun,scoreCase,selected,parseTable,modeledAgreement}=await load("scripts/us/acceptance/compare.ts")
const root=import.meta.dirname,ctx=context()
const read=file=>parseTable(readFileSync(resolve(root,file+".csv"),"utf8"))
const all={oracle:read("pe"),hand:read("hand"),supplement:read("supplement")}
const trace=[]
for(const code of ["DE","KY"]){
  const states=new Set([code]),tables=selected(all,states)
  const stock=preview(code,ctx)
  assert.equal(stock.checks.runs.length,118)
  for(const t of Object.values(tables))assert.equal(t.size,30)
  assert.equal(selected(ctx.base,states).hand.size,0)
  // Exercise the unmodified scorer in memory. No findings or proposed substitutions.
  const config={supplement:"supplement.csv",coverage:[],findings:[]}
  const runs=[]
  for(const sample of launchCases(states,ctx.launch,ctx.data)){
    const {profile,tenure}=sample.input,id=[code,profile,tenure].join("/")
    const gift=code==="KY" && profile.endsWith("high-itemizing")
    const run=scoreCase(sample,tables,config)
    runs.push(run)
    const f=sample.defaultResult.incomeTax.value.federal
    const extra=f.additionalLines?.enhancedSeniorDeduction??0
    const pin=tables.supplement.get(id)
    assert.ok(Math.abs(f.deduction+extra-Number(pin.taxable_income_deductions))<.01,id)
    assert.deepEqual(run.handComponents.filter(x=>Math.abs(x)>15),extra?[-extra]:[],id)
    assert.equal(modeledAgreement(run.comparable),!gift,id)
    assert.equal(modeledAgreement(run.statewide),!gift,id)
    assert.equal(acceptsRun(run),!extra && !gift,id)
    assert.ok(Object.values(run.handDifferences).every(x=>Math.abs(x)<.01),id)
    for(const filed of Object.values(run.filedWorksheets)){
      assert.equal(Math.abs(filed.delta)<=15,!gift,id)
      assert.equal(!filed.failures.length,!gift,id)
    }
    for(const x of [run.comparable.delta+run.handDelta,...run.worksheetTotals])
      assert.equal(Math.abs(x)<=15,!gift,id)
    if(profile==="single" && tenure==="owner"){
      const sheet=tables.hand.get(id)
      const mutate=patch=>scoreCase(sample,{...tables,hand:new Map(tables.hand).set(id,{...sheet,...patch})},config)
      assert.ok(!acceptsRun(mutate({"county-income":""})))
      assert.throws(()=>mutate({"default-city-income":"0.0000"}),/stale statewide inputs/)
      assert.ok(!acceptsRun(mutate({"state-income":String(+sheet["state-income"]+9),
        property:String(+sheet.property+9)})))
    }
  }
  trace.push(...runs)
  const {exceptions,...report}=summary({...stock,runs})
  console.log(report)
  for(const view of ["comparable","statewide"]){
    const list=runs.map(r=>[r.id,r[view].delta+r.handDelta]).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))
    console.log(view,list[0])
  }
}
writeFileSync(resolve(root,"trace.json"),JSON.stringify(trace))
```

</details>

<details>
<summary>Verification and alternative totals</summary>

```python
# verify.py
from prices import compute, common
from worksheet import keyed
import json,csv,hashlib,re
from pathlib import Path
root=Path(__file__).parent
def read(name):
    with (root/(name+".csv")).open() as f:
        return keyed(csv.DictReader(f))
inputs=keyed(map(json.loads,(root/"base").read_text().splitlines()))
hand,pe,extra,repriced=map(read,["hand","pe","supplement","repriced"])
assert len(repriced)==4 and repriced.keys()<=inputs.keys()
repriced=extra|repriced
assert len(inputs)==60 and inputs.keys()==hand.keys()==pe.keys()==extra.keys()==repriced.keys()
def close(x,y,tol=.0001):
    assert abs(float(x)-y)<tol,(key,x,y)
for key,row in inputs.items():
    code,profile,tenure=key
    assert row["county"]=={"DE":"KENT_COUNTY_DE","KY":"ANDERSON_COUNTY_KY"}[code]
    _,q=common(row)
    assert row["rent"]==q["rent"] and row["homeValue"]==q["valuation"] and not row["localPayment"]
    close(row["miles"]*1.609344*row["litresPer100Km"]/100/3.785411784,q["gallons"])
    for (_,p,h,t),w in zip(q["workers"],row["workers"],strict=True):
        assert p==w["premium"] and h==(p if w["treatment"]=="section125" else 0)
        assert t==w["traditional"]==w["roth"]==0
    for pin in [pe[key],extra[key],repriced[key]]:
        assert pin["digest"]==row["digest"]
    for alt,field in [(extra[key],"default-state-payment"),(repriced[key],"default-statutory-payment")]:
        county,city,state=[float(hand[key][k]) for k in ["default-county-income","default-city-income",field]]
        amounts=[county,city,county+city,state]
        data="|".join([row["digest"],*(f"{v:.4f}" for v in amounts)])
        assert alt["statewideDigest"]==hashlib.sha256(data.encode()).hexdigest()
        close(alt["state_withheld_income_tax"],state,.01)
        close(alt["local_income_tax"],county+city,.01)
    if code=="KY" and profile.endswith("high-itemizing"):
        agi=sum(g-h-t for g,_,h,t in q["workers"])
        formula=.035*(agi-row["mortgageInterest"]-row["charity"]+.005*agi)
        for pin in [pe[key],extra[key],repriced[key]]:
            close(pin["state_income_tax"],formula,.01)
        fixed=compute(row,"home")
        close(repriced[key]["income_tax"],fixed["lines"]["federal-income"],.02)
        close(repriced[key]["salt_deduction"],fixed["federal"]["allowedSalt"],.01)
    else:
        assert extra[key]==repriced[key]

observed=list(map(json.loads,(root/"observed").read_text().splitlines()))
errors={}
alternatives={}
options=dict(care=False,saver=False,withhold=False,relief=False,domicile=False,
             after_tax=True,interest=False,eligible_gift=False,qualifying_medical=False,
             local_net=True,local_zero=True,full_city=True,floor_ky=False)
for o in observed:
    code,v=o["code"],o["view"]
    s=o["scenario"]|{"state":code}
    key=code,o["profile"],s["tenure"]
    name="/".join((*key,v))
    assert name not in errors
    control=compute(s,v,floor_ky=False)
    ref=compute(s,v)
    for group in ["lines","credits","federal"]:
        if group!="federal":
            assert o[group].keys()<=control[group].keys()
        for field,x in control[group].items():
            got=o[group].get(field,0) if field=="ky-dependent-care" and not x else o[group][field]
            close(got,x)
    close(o["total"],control["total"])
    close(o["payment"],control["payment"])
    assert o["elections"]["federal"]==control["method"] and o["enhanced"]==control["enhanced"]
    if v in ["aligned","home"]:
        pin=pe[key] if v=="aligned" else extra[key]
        close(pin["taxable_income"],control["federal"]["taxableIncome"],.04)
        close(pin["adjusted_gross_income"],control["federal"]["adjustedGrossIncome"],.01)
        if o["elections"]["federal"]!="standard":
            close(pin["income_tax"],control["lines"]["federal-income"],.02)
    if v=="aligned":
        raw=inputs[key]
        assert s["filingUnit"]==raw["filingUnit"]
        for f,h in [("charity","annualCharitableGifts"),("mortgageInterest","annualMortgageInterest"),
                    ("medical","annualUnreimbursedMedical")]:
            assert raw[f]==s["household"].get(h,0)
        close(raw["incomeTaxPayment"],control["payment"])
        close(raw["property"],ref["lines"]["property"])
        close(raw["salesTax"],ref["lines"]["sales"])
        close(raw["spending"],ref["spend"])
    if v in ["aligned","home"]:
        prefix="default-" if v=="home" else ""
        for line,x in ref["lines"].items():
            if line.startswith("federal-") and line not in ["federal-gasoline","federal-income"]:
                continue
            column=prefix+line if line.endswith("-income") else line.replace("-gasoline","_gasoline")
            close(hand[key][column],x)
        for credit,x in ref["credits"].items():
            close(hand[key][credit.replace(":","-")],x)
    errors[name]=o["total"]-ref["total"]
    assert (abs(errors[name])>15)==(code=="KY" and (o["profile"].endswith("high-itemizing")
            or v=="charitable-gifts" and o["profile"]=="mfj-two-children"))
    alternatives[name]={"base":ref["total"],**{k:compute(s,v,**{k:x})["total"] for k,x in options.items()}}
    combined=dict(care=False,saver=False,withhold=False,relief=False,domicile=False,
                  interest=False,eligible_gift=False,qualifying_medical=False,after_tax=True)
    alternatives[name]["combined"]=compute(s,v,**combined)["total"]
assert len(errors)==296
(root/"variants.json").write_text(json.dumps(alternatives,sort_keys=True))
for code in ["DE","KY"]:
    for view in ["aligned","home","column","editor"]:
        subset={k:x for k,x in errors.items() if k.startswith(code+"/") and
                (k.split("/")[-1] if k.split("/")[-1] in ["aligned","home","column"] else "editor")==view}
        assert len(subset)==(58 if view=="editor" else 30)
        print(code,view,sum(abs(x)<=15 for x in subset.values()),max(subset.items(),key=lambda p:abs(p[1])))
    for option in [*options,"combined"]:
        changes={k:o[option]-o["base"] for k,o in alternatives.items() if k.startswith(code+"/")}
        print(code,option,max(changes.items(),key=lambda p:abs(p[1])))

digest=hashlib.sha256()
def bind(name,path):
    digest.update(name.encode()+b"\0"+hashlib.sha256(path.read_bytes()).digest())
packet=Path("tests/us/p4-sc/packets/KY-local.json")
bind("KY",packet)
sources=Path("docs/verification/2026/sources")
for pin in json.loads(packet.read_text())["pins"]:
    path=packet.parent/pin["path"]
    assert hashlib.sha256(path.read_bytes()).hexdigest()==pin["sha256"],path
    bind(pin["source"],path)
note=Path("docs/verification/2026/us/p736-de-ky.md").read_text()
for name in sorted(set(re.findall(r"\.\./sources/([\w.-]+\.txt)",note))):
    bind(name,sources/name)
for name in ["worksheet.py","oracle.py","compare.ts","scope.ts","filed-worksheet.ts","batch.ts","cases.ts"]:
    bind(name,Path("scripts/us/acceptance")/name)
for name in ["base","observed","prices.py","generate.py","observe.mjs","verify.py","score.mjs",
             "pe.csv","supplement.csv","repriced.csv","hand.csv","statutory.csv","variants.json","trace.json"]:
    bind(name,root/name)
print("Scratch SHA-256",digest.hexdigest())
```

</details>
