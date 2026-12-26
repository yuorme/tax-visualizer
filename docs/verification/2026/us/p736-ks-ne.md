# Kansas and Nebraska 2026 launch evidence

[Nebraska](../../../../tests/us/p736/states/NE/evidence.json) publishes in wave 1 and
[Kansas](../../../../tests/us/p736/states/KS/evidence.json) in [wave 2](p736.md#wave-2-evidence).
The first two rows use the explicit claims below. The third preserves the Kansas missing-fact control.

| Preview | Complete and passing | Raw mismatches | Worst signed annual USD, app less reference | Key | Complete columns | Editors | Other blockers |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| KS published | 30/30 | 0 | −3.1391 | KS/hoh-child-care/renter | 30/30 | 58/58 | 0 |
| NE published | 30/30 | 0 | +3.0650 | NE/mfj-senior-working/owner | 30/30 | 60/60 | 0 |
| KS original | 27/30 | 0 | −3.1391 | KS/hoh-child-care/renter | 27/30 | 57/58 | 2 |

Each state has 15 profiles in both tenures. No county substitution applies,
so aligned and statewide returns coincide. The comparison keeps all tighter checks, including exact
K-40H dollars. It requires the absolute combined annual difference to be at most $15 on each key.
Add signed federal and state net taxes, employee charges, local, property, sales and both gasoline
amounts. Refund diagnostics never become another subtraction. No attribution, offset or replacement
of a modeled line was needed.

The pinned [PE US 2.162.1/core 3.39.0 capture](../sources/p736-policyengine.csv) supplies the modeled
lines. Reuse 27 KS and 20 NE digests. Use the supplements for
[three KS receipts](../../../../tests/us/p736/states/KS/supplement.csv) and
[ten NE inputs](../../../../tests/us/p736/states/NE/supplement.csv), including the two explicit
owner payments, even where the amount stays the same. Keep the original raw differences and missing
facts in the [control ledger](../sources/p736-triage.csv). Rebuilding the
[Midwest worksheet](../../../../tests/us/p736/midwest_worksheet.py) changes only three blank
Kansas award cells. No Nebraska hand cell changes.

## Kansas

These are declared household histories. The three owners occupy the whole principal residence
all year, with the listed qualifying children, no other residents or receipts, specials, business use,
disability or competing claims. Their federal EITC payments received during 2026 across **all** earlier
returns are the amounts in the second numeric column. The care owner received nothing. The others
each received a single 2025 two-child maximum payment. This is neither a receipt ceiling nor the
current EITC. [K-40H lines 4–15](../sources/p810-ks-claim.txt) ·
[2025 maximum, §3.06](../sources/p736-fed-rp-24-40-eitc.txt#L19)

| Owner | Kansas AGI | Received | Line 10 | Line 14 | Award | Award with $0 received | First receipt yielding $0 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| hoh-child-care | 34,529 | 0 | 34,529 | 5% | 35 | 35 | 9,903 |
| hoh-eitc-two-children | 16,529 | 7,152 | 23,681 | 20% | 140 | 385 | 27,903 |
| mfj-eitc-two-children | 20,529 | 7,152 | 27,681 | 5% | 35 | 245 | 23,903 |

Subtract the $7,471 family premium from $42,000, $24,000 and $28,000. Add receipts to line 4.
Lines 5–9 are zero. The $252,600 appraisal clears the $350,000 limit. Round $3,112.69 to $3,113,
cap at $700, multiply by the [line 14 rate](../sources/p808-ks-k40h-2026.txt) and round.
The care owner still gets $35 at $44,431. Every award vanishes at $44,432.
Renters receive zero. Other ordinary owners fail the income or claimant test. On the
[p852 senior parcels](p852.md#kansas), $25,000 × 120 mills gives $3,000. No SAFESR income
qualifies. Three $400 SVR awards ($3,000 less $2,600 base) beat the competing claims,
including the retired single's $35. The working single receives zero. Only one form pays.
[Booklet pp. 2–6](../sources/p810-ks-book.txt) · [Receipt sensitivities](p810.md)

For the joint two-child $6,000 net bill edit, explicitly record no 2025 award on any of the
three forms, as already recorded for the single owner. That establishes zero advance. Current
income alone cannot establish this. If a $385 advance had reduced the same net bill, the current
award would still be zero and repayment would add $385. The property line stays at $6,000.
[Advance law and settlement](p823.md)

### Kansas as a comparison column

With Indiana as home, [profileScenario](../../../../src/us/publication/check.ts) passes the
receipt to the Kansas return while leaving parcel and advance history at home.
[The receipt correction](p978-k40h.md) restores all three refunds in that column.
[PR #996](https://github.com/yuorme/tax-visualizer/pull/996#issuecomment-7838468986)
reviewed the routing. The reviewer on
[PR #1011](https://github.com/yuorme/tax-visualizer/pull/1011#issuecomment-7847979862)
independently reproduced and approved the current Kansas bundle digest. The
[publication test](../../../../tests/us/p10/publication.test.ts) removes these answers and checks
that all three homes and columns still require the receipt. Removing the separate advance history
blocks the joint bill edit. A default of zero could overstate a refund by up to $385.

## Nebraska

For each tenure assume the parent claims the listed dependents, has an approved DOR certificate
for exactly the children below and a final unprorated $2,000 reservation. These are fixture
facts, not predictions of DOR approval. There are no MAGI additions. The paid-care families
confirm licensed enrollment for each named child. The other two explicitly report no enrollment.
[Form 7203 pp. 1–3](../sources/p669-ne-7203-instructions.txt) · [DOR FAQ](../sources/p693-ne-care-faq.txt)
· [1040N line 48](../sources/p4-mw-ne-return.txt) · [HHS guidelines](../sources/p607-hhs-poverty.txt#L34)

| Both tenures | MAGI | Certified ages on December 31 | Eligibility | Line 48 |
| --- | ---: | --- | --- | ---: |
| hoh-eitc-two-children | 16,529 | 3 | ≤ $27,320 for three, age 6 excluded | 2,000 |
| mfj-eitc-two-children | 20,529 | 2 | ≤ $33,000 for four, age 7 excluded | 2,000 |
| hoh-child-care | 34,529 | 4 | Licensed, ≤ $75,000 | 2,000 |
| mfj-child-care | 102,529 | 2 and 5 | Licensed, over $75,000 through $150,000 | 2 × 1,000 |

These are conditional on the stated certificates. PE's
`variables/gov/states/ne/tax/income/credits/ctc/refundable/ne_refundable_ctc_eligible_child.py`
uses positive household care expenses or poverty. Explicit licensure and poverty facts put
the same children through that gate here. Its `ne_refundable_ctc.py` multiplies by the tier
without checking a reservation. On all eight keys, denial or nonclaim raises tax $2,000,
a $737 reservation raises it $1,263, and losing enrollment for both paid-care households
raises it $2,000 even with unchanged expenses. Other profiles have no age-eligible child.
No second subtraction is due for line 48.

Separately, [1040N line 23](../sources/p4-mw-ne-book.txt) takes 25% of federal care credit above
$29,000 AGI. [Form 2441](p693.md) caps expenses at $3,000 and $6,000. The head gets the lesser
of $1,200 and $1,038 federal liability. The couple gets $6,000 × 35% = $2,100. Nebraska takes
$260 and $525 after rounding. The two low-income households have no expenses and
[2441N line 6](../sources/p414-ne-2441n.txt) gives zero. Kansas applies
[50%](../sources/p669-ks-care-law.txt) subject to tax. For the care head,
$34,529 − $6,180 − $9,160 − $2,320 − $2,320 = $14,549, including the head exemption.
[Table](../sources/p852-ks-table.txt#L145) tax $755 less $519 care and $464 EITC gives −$228.

### The property payment

[Form PTC Part B](../sources/p4-mw-ne-ptc.txt) counts each eligible county receipt during
2026 once, rounded by parcel and tax year. Assume no escrow lag, other parcels, delinquency,
voter overrides or [college bonds](../sources/p809-ne-levies.txt). The sole 2025 Lincoln
district 1 parcel paid in full yields $279,200 × .0002 × (1 − .00119 / .01666284)
= $51.85 → $52 on lines 2a and 1 and 1040N line 45. Renters pay zero.
[Levies](../sources/p809-lincoln-levies.txt) · [Non-agland credit](../sources/p809-ne-bill-credit.txt)
· [Allocation step 4](../sources/p809-ne-allocation.txt)

For both editable owners the actual $52 is explicit. Changing current home value to $500,000
changes the cost estimate across columns but leaves the paid 2025 assessment alone.
A different $500,000 **assessment** would yield $93, reducing tax another $41.
The two $6,000 bill entries stipulate a separate $87 college receipt each, independent of the
property display flag. For scale, the [p809 example](p809.md) nets $6,000 at assessed value
$6,000 / (.01666284 − .00119 − .00925324 × 120579124.81 / 425299169.74) = $466,947.94.
The [school fraction](../sources/p809-lincoln-school.txt) affects school tax alone.
College tax $93.39 less $6.67 rounds to $87. Entering zero instead raises signed tax $87.
The standalone editor enters the form's $259 example, replacing $52 for a $207 reduction.
The four-row test uses $259 + $275 + $119 + $247 = $900. A blank on a custom bill withholds
the result. [Senior owners](p852.md#nebraska) use $70,000 prior income, no exemption and
$4,652.264928 − $332.25 − $800 = $3,520.014928 before PTC.

## Two signed returns

Take `hoh-eitc-two-children/owner`. The [IRS EIC table](../sources/p736-ok-tables.txt#L31)
gives $6,610 on $16,529. Federal taxable income is zero.
[Schedule 8812 lines 16b–20](../sources/p4-fed-irs-ctc.txt) limit ACTC to
15% × ($16,529 − $2,500) = $2,104.35 before whole-dollar reporting.
[Employee FICA](../sources/p4-fed-irs-p15.txt#L62) is $16,529 × 7.65% = $1,264.4685.
Both state bases produce zero after deductions and personal relief.
Kansas pays 17% × $6,610 → $1,124 and Nebraska 10% → $661.
[KS lines 17 and 22](../sources/p852-ks-k40.txt) · [NE lines 18, 35, 44–48](../sources/p4-mw-ne-return.txt)

- KS filed components give −$8,714.35 − $1,124 − $140 + $1,264.4685 + $727.2862 + $3,112.6897
  + $111.3512 + $151.4740 = **−$4,611.08**. The continuous PE reference uses $16,529 × 40%
  for EITC and 17% of that for Kansas. Its net lines −$8,715.9502 and −$1,123.9720,
  plus the same hand amounts and FICA, give **−$4,612.6526**.
- NE gives −$8,714.35 − $661 − $2,000 − $52 + $1,264.4685 + $535.5564 + $3,536.0089
  + $92.3887 + $164.1907 = **−$5,834.74**. PE net lines −$8,715.9502 and −$2,661.1602
  already include both the 10% match and certificate in state net. Subtract $52 once,
  for **−$5,836.4972**. Whole-dollar ACTC reporting adds $0.35 to either filed total.

At the worst Kansas key the $4,428 federal refund exceeds PE by $1.1123. Kansas tax of
−$228 differs by −$2.0270. At the Nebraska maximum, [p852](p852.md#nebraska) gives $4,385
federal versus $4,382 continuous and $811 before PTC versus $810.9351. The same $52 applies
on each side. The last decimals include four-place hand rounding.

## Shared lines and edits

The [profile inputs](../../../../data/us/2026/publication/profiles.yaml) are synthetic.
The following survey, residence, travel and price proxies are estimates under
[#736](https://github.com/yuorme/tax-visualizer/issues/736). The signed comparisons are
conditional on these specified quantities. There is no inference of payment from eligibility.

- Use [KFF worker amounts](../sources/p4-fed-kff.txt#L195) of $1,672 single or $7,471 family,
  capped at payer wages unless overridden. Subtract [§125 coverage](../sources/p4-fed-irs-fringe.txt)
  for income and FICA, [traditional deferrals](../sources/p4-fed-irs-401k-treatment.txt) for income only.
  The after-tax edit subtracts neither and allows $3,000 medical per adult. Moving the premium
  to the spouse changes neither total. Roth does not reduce wages.
- Use pay after those exclusions plus pensions and gross Social Security in the
  [IRS size and income cells](../sources/p4-mw-irs-2025.txt#L1131). For three people at $16,529
  the cells are $544 and [$422](../sources/p4-mw-irs-2025.txt#L1211). Multiply by the
  [January ratios](../sources/p4-mw-sales-2026.txt#L55) 8.69/6.50 and 6.98/5.50.
  [ACS rows 20 and 31](../sources/p4-sc-acs-housing.txt) give ordinary owner cost of
  $252,600 × 3,018,555,000 / 244,960,807,700 and $279,200 × 2,240,566,000 / 176,913,024,300.
  Renters pay no direct property tax or receive a housing refund.
- Weight [VM-2](../sources/p4-mw-fhwa-vm2-2024.txt) mileage by [VM-4](../sources/p4-mw-fhwa-vm4-2024.txt)
  passenger shares in each rural and urban road group. Divide by [drivers](../sources/p4-mw-fhwa-drivers-2024.txt)
  (1,745,260 and 1,485,949) for 15,816.084996 and 13,122.681936 miles per adult.
  Apply 1.609344 km/mile × [9.0 L/100 km](../sources/nrcan-passenger-transportation-variables.txt)
  / 3.785411784 L/gallon. [EIA January and July E4, D25 and D36](../sources/p4-sa-eia-fuel.txt)
  give $0.184 federal, KS $0.24 + $0.01 + $0.0003 and NE [$0.318](../sources/p4-mw-ne-gas.txt)
  + $0.009. Assume full pass-through. No extra general tax on this fuel under
  [KS 79-3606(a)](../sources/p736-ks-fuel-exemption.txt#L55)
  and [NE 77-2704.05](../sources/p736-ne-fuel-exemption.txt#L27).
- County, city and local refunds are zero under the [Kansas FAQ](../sources/p4-mw-ks-faq.txt#L168)
  and [Nebraska Treasurer](../sources/p736-ks-ne-local.txt). The [UI](../sources/p4-mw-ui-financing.txt#L60),
  [TDI](../sources/p4-w-dol-tdi.txt#L26) and [leave](../sources/p4-sc-leave-inventory.txt)
  inventories show no additional mandatory private employee charge in either state.

The [editor worksheet and tests](../../../../tests/us/p736/states/NE/state.test.ts) independently
check the signed amounts to less than a cent. Try federal standard, sales itemization and income
itemization with the preliminary state payment. The two profiles stay in the 12% federal bracket
for the winning choices. Apply [table midpoints](../sources/p672-tax-table.txt#L1404),
the [charity floor and standard gifts](../sources/p4-fed-irs-p505.txt#L223), medical above 7.5%,
and [Form 8880](../sources/p4-fed-irs-savers.txt) before the $4,400 combined child credits.
The joint traditional edit gives $72,529 AGI, $40,329 taxable, $4,343 tax, $400 saver credit
and −$457 federal. FICA remains $92,529 × 7.65%. All edits are below the SALT cap.

KS takes its better [standard](../sources/p4-mw-ks-estimated.txt) or
[Schedule A](../sources/p4-mw-ks-instructions.txt#L1370) independently, then uses the
[2026 K-40 table](../sources/p736-ks-ne-table.txt). NE uses the greater of standard or actual
federal itemization less line 5a income taxes. Apply the [electronic chart](../sources/p4-mw-ne-schedule.txt),
$176 per person, [federal liability ceiling](../sources/p4-mw-ne-liability-cap.txt) and PTC.
The ceiling never binds for the edits. The tests reject a missing NE payroll zero and the
$56 gross college levy substituted for the $52 payment. Both errors are checked independently of net.

## Reproduce

Use Node 26 and Python 3.12. The [Kansas worksheet](../../../../tests/us/p736/states/KS/worksheet.py)
uses the Midwest calculation and fills the three awards from the supplied receipts.
The comparison below reconstructs all 30 Kansas rows and checks the three replacements by key.
The original missing-fact cases run separately in the acceptance and Midwest tests.

```sh
acc=scripts/us/acceptance
out=$(mktemp -d)
fnm exec --using=26 node --import tsx "$acc/export.ts" KS NE > "$out/inputs"
python3.12 -B "$acc/worksheet.py" NE --exceptions docs/verification/2026/sources/p736-hand.csv < "$out/inputs"
python3.12 -B "$acc/worksheet.py" KS < "$out/inputs" > "$out/ks.csv"
python3.12 -c '
import csv, sys
def rows(file):
    return {(r["profile"], r["tenure"]): {k:v for k,v in r.items() if v}
            for r in csv.DictReader(open(file)) if r["state"] == "KS"}
base = rows("docs/verification/2026/sources/p736-hand.csv")
changes = rows("tests/us/p736/states/KS/hand.csv")
assert len(base) == 30 and len(changes) == 3 and base | changes == rows(sys.argv[1])
' "$out/ks.csv"
fnm exec --using=26 node --import tsx "$acc/batch.ts" KS NE
fnm exec --using=26 node --import tsx --test 'tests/us/p736/**/*.test.ts' 'tests/us/p10/*.test.ts'
```
