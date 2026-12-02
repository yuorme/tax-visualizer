# P4 Northeast: 2026 collection

Issue [#415](https://github.com/yuorme/tax-visualizer/issues/415). Tax year **2026 only**.
Data class; dispatched Codex `gpt-6.1-sol`, effort `xhigh`. Review: Codex Astra, `high`.
Base `b5f5c67`; data-only review branch, for integration by #414. No Canadian baselines change.

## Layout and reproduction

Production jurisdiction YAML is under `data/us/2026/northeast/`. The region-owned source registry is
`tests/us/p4-ne/sources.json`; #414 merges its IDs into the shared `sources.yaml`. National defaults remain
the federal collector's responsibility. KFF appears here only as evidence for the local benchmark worksheet.

Packets under `tests/us/p4-ne/packets/` pin SHA-256 of retained source extracts. Run the unchanged P3a scripts:

```sh
fnm exec --using=26 node --import tsx scripts/us/derive/housing.ts tests/us/p4-ne/packets/NY-housing.json
fnm exec --using=26 node --import tsx scripts/us/derive/driving.ts tests/us/p4-ne/packets/NY-driving.json
fnm exec --using=26 node --import tsx scripts/us/derive/irs-spending.ts tests/us/p4-ne/packets/NY-irs-spending.json
fnm exec --using=26 node --import tsx scripts/us/derive/local-income.ts tests/us/p4-ne/packets/NY-local-income.json
fnm exec --using=26 node --import tsx --test tests/us/p4-ne/*.test.ts
```

Tests stage the production regional YAML and registry with P3's explicitly synthetic federal fixture in a temporary
directory and call the production loader. No synthetic federal value is proposed for production. P3a's cached IRS
and FHWA publications are reused. New publications use `fetch-source`; its generated shared index rows are excluded
to preserve ownership. Census API returned a Missing Key HTML page. Instead, selected state E001 rows from the
2025 ACS1 downloadable summary files and state/county/NYC/Yonkers rows from Vintage 2025 population CSV are retained
with original-file hashes. Full source files exceed the CLI's extract limit. Failed downloads are not evidence.

## New York pilot

Official [IT-2105-I 2026](https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf) supplies enacted standard deductions,
dependent exemptions, all filing-status brackets and recapture worksheet parameters, including four-decimal fraction
rounding and the flat 10.9% tax above $25 million AGI. Its schedule is an estimated fallback below $65,000 until
the final resident tax table is available. Final 2025 IT-196 itemized rules and IT-201 household credits are carried
forward, explicitly estimated. State EITC is 30% of federal EITC less household credit, refundable for full-year
residents. The enacted 2026 Empire State child credit is $1,000 under four and $500 at ages four through sixteen;
the earlier $330 amount is not used. Private-sector wage exclusions follow the retained official cafeteria-plan memo.

The [official PFL examples](https://paidfamilyleave.ny.gov/2026) give $2.24 weekly at $519 wages and $4.32 at $1,000.
The rate is 0.432% of gross pay per worker, annual cap $411.91. Disability is estimated employer incidence: assume
the permitted 0.5% employee charge, capped at $0.60 weekly, for 52 equal weeks. Employers may fund it instead.

The revised final 2025 IT-214 property-credit shape is carried forward. It requires taxes or rent equivalent to
exceed the FAGI share, then awards a **fixed credit table**; the older half-excess formula is not used. Retained
eligibility includes the $18,000 FAGI limit, $85,000 property limit, six months in the same residence, $450 adjusted
monthly rent limit, utility adjustments, excluded subsidies and net-of-STAR owner tax. Basic STAR itself needs a
school district and prior-year income; no extra statewide amount is asserted. Unknown facts remain coverage gaps.

NYC/Yonkers use the required single $75,000 gross benchmark. Subtract the shared $1,672 Section 125 premium and
$8,000 NY standard deduction: taxable income is $65,328. NY tax is
`round(586 + .054 × (65328 − 13900)) = 3363`. NYC tax is
`round(1813 + .03876 × (65328 − 50000)) − 63 − round(21 + .00228 × (65328 − 12000)) = 2201`.
Yonkers is `round(3363 × .1675) = 563`. School credits are a marked 2025 carry-forward. The 62 county populations
reconcile to 20,002,427. The five NYC counties total 8,584,629; Yonkers has 212,603; all other residents contribute
zero. Thus Basic is `100 × (8584629 × 2201 + 212603 × 563) / (20002427 × 75000)` percent, entirely city.
There are no overlapping taxing districts requiring older block allocation.

All 114 IRS state cells retain their **2025** 4% heading rate as an estimated pair. ACS1 2025 defaults are uninflated
survey proxies: median $470,900, annual owner taxes $33,388,878,200, owner value $2,737,130,199,700 and monthly gross
rent $1,704. The owner rate is the aggregate ratio. FHWA 2024 matches six rural/urban road classes and divides
derived light-duty miles by 12,439,380 licensed drivers; the unrounded result is retained.

Gasoline excludes general sales tax: 2026 PT-101 has 8¢ excise, 15.8¢ PBT and 0.05¢ testing, plus the carried spill
charge of 13.75¢ per barrel divided by 42. The resulting 24.17738095…¢ per gallon is estimated for the fee carry
and conversion, effective all year; federal fuel tax belongs only in `federal.yaml`. Tax Foundation's January
default is 4% state plus 4.54% weighted local = 8.54% combined; weighted values are estimated.

## Authorized New Jersey approximation

The orchestrator directs a zero local component and 6.625% combined default, both estimated. Tax Foundation's
January publication has −0.02% local and 6.60% combined, reflecting reduced-rate Urban Enterprise Zones. The model
does not apply those zones; its combined default is 0.025 percentage points higher. The shared contract is unchanged.

## Connecticut

2026 CT-1040ES supplies the AGI exemption step-down, seven brackets, 2% add-back, all recapture rows and the
personal tax-credit fractions for four filing statuses. Official initial-tax examples are $335 at $13,000 single
taxable income and $513 at $22,500 joint taxable income. The published top rate is 6.99%. Final 2025 resident
credit rules are carried forward: refundable 40% federal EITC plus $250 once for a return with a qualifying child,
and the nonrefundable $300 owner property credit with its AGI phaseout. CT-6251's 19% of adjusted federal tentative
minimum tax / 5.5% of adjusted federal AMTI cap is retained, using current federal context rather than old federal
exemption amounts. CT Paid Leave is 0.5% of FICA wages up to the shared federal Social Security base per employee.

Local zero carries the General Assembly's historical finding that municipalities lack income-tax authority.
The original report could only be retrieved through the official search index; this is marked estimated pending
current legal verification. EIA's 25¢ gasoline excise omits the petroleum gross earnings tax. OP161 and Schedule A
supply its 8.1% gross-receipts rate and $3 wholesale-price cap. A conservative annual proxy includes the capped
levy: `0.25 + 3 × 0.0881 = 0.5143` dollars per gallon. The rounded effective 8.81% is `8.1% / (1 − 8.1%)`, since
separately invoiced product tax is in first-sale gross earnings. This estimated upper-bound proxy can overstate
tax at lower wholesale prices; it excludes general sales and federal tax. Other defaults follow the NY methods.

## Maine

Revised 2026 schedules and both official phaseout worksheets provide all filing-status brackets, deductions,
personal exemptions and the new 2% surcharge. The top wage rate is 7.15% plus 2% = 9.15%. Current amended
36 MRS 5219-SS overrides the stale revenue summary: $300 per qualifying dependent, doubled under age six;
phaseout starts at $100,000 single, $125,000 head, $150,000 joint and $75,000 separate, reducing $20 for each
$500 or fraction over the limit. Final 2025 EITC shape is carried forward: 25% with children, 50% without,
with ITIN and age-18 modifications. Final 2025 fairness tables are estimated carry-forwards, with the enacted
2026 under65 property-credit maximum updated to $1,500 from statute. Rent-equivalent and income-share rules,
utility exclusions and separate-filer ineligibility are retained. PFML worker share assumes full permitted 0.5%
withholding on eligible wages up to the shared Social Security base. Official examples give $250 annual at
$50,000 wages and $922.50 at $200,000 wages. No official local-income zero has yet been verified.

## Massachusetts

Enacted 2026 wages are taxed at 5%, plus 4% over $1,107,750 taxable income. Ordinary exemptions, the per-worker
$2,000 FICA deduction, rent deduction, federal-itemization condition for medical relief, no-tax status, low-income
credit, refundable 40% EITC and $440 child/family credit are retained. TIR 24-4 supplies the child credit; the
under13 child age test differs from the federal CTC. Employee PFML assumes full permitted 0.18% family plus 0.28%
medical withholding up to the shared Social Security base. Employer contributions are excluded.

The final 2025 charitable deduction shape is carried forward, with TIR 26-4's enacted nonconformity to the federal
nonitemizer allowance and 0.5% floor. The current MA statute adopts January2024 IRC170, whose 60% cash exception
expires before2026. Use the baseline **50%** contribution-base cap for ordinary cash gifts to public charities as
a conservative interpretive estimate, with the regulation, statute and archived IRC retained. Recheck explicit
final MA guidance; no federal0.5% floor or federal-itemization requirement is imported. Noncash gifts/special donees
need lower limits. The ordinary under65 household cannot claim the age65 circuit breaker. Local zero is unverified.

## New Hampshire

DRA explicitly verifies zero tax on W-2 wages and zero general sales tax. Direct downloads returned HTTP403;
clearly labelled paraphrased official search-index evidence is retained, with no fictitious original hash.
NHES verifies employer-funded UI and the state PFML guide verifies voluntary private-sector purchase. The zero
mandatory employee-premium inventory carries that classification forward and is estimated. No voluntary policy
premium is included. A separate official statewide local-income inventory remains missing.

RSA 198:57 supplies the homeowner education-tax relief formula, $37,000/$47,000 income limits, $220,000 equalized
value cap and stepped award fractions. Town education rates and equalization ratios are unavailable in the
household inputs. A conservative zero award is therefore estimated; the known positive-award rule is preserved
for later support. This can overstate low-income owner burden. NH's spending fallback runs the unchanged IRS
script over all 46 positive-rate donor jurisdictions, using each 2025 IRS cell divided by its own heading rate,
weighted by Vintage 2025 Census population. It averages implied spending, not tax amounts, over 114 matching cells.

## Rhode Island

Final inflation advisory ADV 2025-22 supplies 2026 standard deductions, $5,250 exemptions, the $261,000–$290,800
phaseout in $7,450 steps and all three uniform brackets (top 5.99%). The enacted high-income surtax starts in
2027 and is excluded. Current statute supplies refundable 16% federal EITC. The resident instructions and RI1040H
posted in November are visibly **draft**, and registry/evidence preserve that status. Their wage-base, care-credit
and housing-eligibility descriptions are estimated pending final forms; ordinary under65 non-disabled adults
cannot claim RI1040H. Schedule use below the tax-table cutoff is an estimated fallback.

DLT's 2026 quick reference gives combined TDI/TCI at 1.1% on $100,000 per worker, derived $1,100 cap, and explicitly
zero employee UI. TCI is not charged a second time. Covered gross wages conservatively approximate the payroll
base until Section125 exclusions are verified. An official statewide local-income zero remains unverified.

## Vermont

IN114 explicitly labels its 2026 brackets preliminary: all four schedules are estimated, preserving published
rounded base taxes. The fall symposium supplies current standard deductions and $5,400 exemptions. Final 2025
ordinary base, 3% minimum-tax comparison above $150,000 AGI, charitable credit and 72% care-credit shape are carried
forward. Current statutes supply refundable $1,000 child credit through age six, its $20-per-$1,000-or-fraction
phaseout over $125,000 per child, and refundable EITC at 38% with children or 100% without.

The CCC guide defines the employee wage base by IRC3401 withholding wages, uncapped. Assume the employer withholds
the maximum 0.11%; mark incidence and the carry-forward estimated. JFO explicitly verifies local-income zero in
2025, carried forward. Housing statute and 2026 legislative highlights retain owner education/municipal components
and the one-time **12.5% / $3,250** renter expansion for claims filed in 2027 on 2026 income. The later $50,000 owner
circuit-breaker ceiling starts claims filed in 2028; retain $47,000. County FMR/income limits, town spending/valuation
adjustments and bill components remain unavailable. Conservative owner/renter default awards are zero, estimated;
the statutory positive-award shapes and known limits are retained. This overstates some low-income housing burden.

## New Jersey

2026 NJ1040ES supplies the two schedules (top 10.75%), $10,000/$20,000 gross-income filing thresholds, $1,000 adult
and $1,500 dependent exemptions, optional college-dependent exemption, and **2%**, not federal 7.5%, medical floor.
The multiply-minus schedule offsets are preserved when converting to tax at bracket floor, including published
half-dollar differences. Schedule use below $100,000 is an estimated tax-table fallback. No general standard or
itemized deduction applies. TB39 confirms Section125 salary reductions are taxable NJ wages while qualifying
traditional401k deferrals are excluded. Medical deductions can include qualifying premiums taxed in NJ.

Current Treasury guidance supplies refundable 40% EITC with childless age18 eligibility. The final 2025 refundable
child table ($1,000 through age five, falling in taxable-income steps to $200 through $80,000) is carried forward.
Payroll is collected per worker: TDI 0.19% / $171,100 / $325.09, FLI 0.23% / $171,100 / $393.53, UI 0.3825% and
workforce 0.0425%, both on $44,800. The employer handbook includes elected125 and401k reductions in remuneration.

The $15,000 property deduction versus $50 credit and 18% rent equivalent are carried forward and counted once.
ANCHOR's current payment relies on 2025 facts; an enacted FY2026 appropriation confirms the earlier $1,500/$1,000
owner and $450 tenant schedule. Its amount schedule and same-year income/residence proxy are explicitly estimated,
not labelled enacted tax-year2026 amounts. The sales approximation follows the orchestrator's direction above.
Jersey City's employer-only payroll tax is excluded; a complete official statewide employee-local zero is missing.

## Pennsylvania

2026 estimated instructions verify 3.07% wages. PA includes traditional401k deferrals and excludes qualifying125
health reductions; no general standard/itemized deduction or personal exemption. Schedule SP forgiveness uses
combined spouse eligibility income where required, $6,500 unmarried / $13,000 married plus $9,500 per child, and
10-point phaseout steps per $250 or fraction. Nontaxable withholding-plan health payments are added back for
eligibility. Official published examples allow partial forgiveness through $34,250 for married/two children and
$27,750 for unmarried/two children.

The new Working Pennsylvanians refundable credit is **10% of same-year federal EITC**; the current webpage's $805
maximum is based on 2025 federal parameters and is not imposed as a 2026 cap. Employee UI is 0.07% uncapped;
the employer's $10,000 wage base does not apply. Gross wages conservatively approximate any unverified125 payroll
exclusion. Ordinary under65 non-disabled non-widowed households cannot claim PTRR; widow/disability extensions
need facts outside the current household contract. All PA local income remains explicitly missing for its
separate collector. Sales state rate is verified against Revenue; weighted local/combined defaults use TF.

The final fuel reconciliation uses Revenue's explicit 2026 statement that the 57.6¢ gasoline rate has an additional
1.1¢ storage-tank fee. Total **58.7¢/gallon** includes ordinary gasoline. The ambiguous EIA farm-tank wording is
not used to exclude this fee. The cents total is derived and marked estimated, with full-year 2026 effective dates.

## Collection status

All nine jurisdiction files are collected. NY pilot `2b031a7` was committed/pushed first and announced in
[draft PR #444](https://github.com/yuorme/tax-visualizer/pull/444). Each subsequent state has
its own pushed `WIP #415` checkpoint. This remains a review-only draft for #414 integration, with `Refs #415`.

`tests/us/p4-ne/references.json` supplies all nine external state top wage rates (including verified NH zero) and
eleven published worksheet/table cases: CT initial tax, NY PFL, ME PFML, NJ child steps, VT child phaseout and PA
forgiveness. The tests calculate those cases independently from retained parameters. They also replay 28 pinned
P3a packets (housing, driving and spending for every state, plus NY local income) and validate all nine YAML files
through the production loader. The real federal file/source integration and executable engine reference suite
belong to later issues; these checks do not certify unimplemented engine formulas.

Every derived default is estimated: ACS1 2025 survey proxies and owner aggregate ratios, FHWA 2024 light-duty
travel per licensed driver, 2025 IRS cells/heading pairs and NH's weighted fallback, TF January local/combined
sales snapshots, and NYC/Yonkers benchmark/population weighting. Additional estimates are the carried resident
deduction/credit/AMT rules described by state above; tax-schedule fallbacks below table cutoffs; VT preliminary
brackets; RI draft descriptions; full permitted employer-to-worker premium incidence; RI/PA gross payroll-base
proxies; dated EIA fuel snapshot timing; CT capped petroleum levy; MA cash-charity interpretation; NJ UEZ and
ANCHOR approximations; and NH/VT conservative zero housing awards. Their derivations are in each evidence envelope.

Unresolved sources/inputs:

- Official statewide local-income zero inventories for ME, MA, NH, RI and NJ. These are `missing`, never zero.
  CT and VT legal-zero inventories are explicitly estimated carry-forwards. PA local income is intentionally
  specialist-owned and missing here.
- NH town education-tax rate/equalization ratio; VT county FMR/ELI/VLI and owner town/bill components. Known rules
  are retained, with estimated zero awards until those inputs are supplied. NY STAR district/prior-income amount
  is not asserted; unknown prior residence, utility/subsidy and net-bill facts remain limitations.
- Final VT rate schedule, final RI resident forms, and final resident tables/2026 confirmations for marked
  carry-forwards. MA's static-Code cash-gift cap and RI/PA Section125 payroll exclusions need explicit confirmation.
- No standalone official worked wage-tax case was located for MA, NH or RI. Their published top rates (including
  NH zero) are retained; do not describe independent hypothetical calculations as publisher-worked examples.
- NH direct DRA/PFML/NHES downloads returned HTTP403. Clearly labelled official-index paraphrases retain the
  zero/voluntary-program evidence, without claiming original-document hashes.

No whole tax rule needs a contract change. Program parameters preserve the known shapes, and authorized estimates
handle scalar/geographic defaults. Missing household facts limit application; they are not labelled exact coverage.
Do not publish the missing local-income columns or unresolved housing relief as verified complete estimates.

## Validation and year diff

`npm ci` used the exact lockfile under Node26. Final **`npm run check` passed**: lint/typecheck, all 12,839 tests,
build, e2e inventory and browser smoke tests. All seven regional tests pass, including all 28 derivation packets.
The first browser launch was sandbox-blocked at macOS Mach-port registration; an escalated isolated retry reached
a childcare click timeout while the full unit suite ran concurrently. A fresh complete escalated check passed,
including that unchanged childcare sequence and the responsive/accessibility checks. No check was weakened.

`npm run year-diff -- 2026` completed successfully, reporting:

```text
387 values changed from 2025 to 2026 (29 over 15%), 21 amounts suspiciously unchanged,
27 added, 17 removed, 4 replaced. 788 unchanged values opted out.
```

That script reads **Canadian** `data/years/2025` and `data/years/2026`; every flagged value is an existing Canadian
baseline outside this branch. The ownership diff confirms none changed. There is no 2025 US production year to
compare. Regional loader validation, source-pinned derivation replays and independent publisher cases are the US
checks here. Existing golden inputs, expectations, tolerances and files are untouched.
