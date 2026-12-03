# P6c-MW: 2026 Midwest state credits

Issue [#467](https://github.com/yuorme/tax-visualizer/issues/467), parent
[#425](https://github.com/yuorme/tax-visualizer/issues/425).
Coder: Codex `gpt-6.1-sol`, effort `xhigh`, Normal dispatch.
Assigned independent reviewer: Codex `gpt-6.2-astra`, effort `high`; the orchestrator runs that review.

## Coverage and integration

Tax year **2026 only**, all twelve Midwest jurisdictions: IL, IN, MI, OH, WI, IA, KS, MN, MO, NE, ND and SD.
The region registers 22 rule shapes, plus the centrally registered `verified-zero`. It reconciles the collector's
36 active entries and skips all 77 explicitly deferred entries. Thirty-five active entries are credit/zero rules;
the remaining entry is Minnesota AMT, whose positive-tax path requires the shared-stage change described below.
No production `data/us/`, shared rule, contract, existing golden or Canadian input is changed.

| State | Active collector entries and behavior |
| --- | --- |
| IL | `il-eitc`: expanded federal match; `il-child-credit`: one young-child match per return |
| IL | `il-property-credit`: owner tax fraction, federal AGI ceiling, nonrefundable |
| IN | `in-eitc`: shared refundable match; `in-separate-housing-credit`: verified zero |
| MI | `mi-eitc`: shared refundable match; `mi-homestead-credit`: owner/renter circuit breaker |
| OH | `oh-exemption-credit`, then `oh-joint-credit`, then nonrefundable `oh-eitc` |
| OH | `oh-working-age-housing-credit`: verified zero |
| WI | `wi-itemized-credit`, `wi-school-property-credit`, `wi-married-couple-credit`, in form order |
| WI | `wi-eitc`: child-count match; `wi-homestead`: separate refundable Tables A/B |
| IA | `ia-personal-dependent`, then `ia-single-reduction`; refundable `ia-eitc` afterward |
| IA | `ia-ordinary-housing-credit`: verified zero; local school/EMS surtax remains outside P6c |
| KS | `ks-eitc`: shared match with all-listed-person SSN guard; `ks-general-housing-credit`: verified zero |
| MN | `mn-child-working-family`, `mn-marriage`, `mn-renter-credit`; `mn-minimum-tax`: stage guard |
| MO | `mo-working-family`: shared nonrefundable match on the combined return; ordinary housing: verified zero |
| NE | `ne-personal-credit`, then `ne-federal-liability-cap`, then refundable `ne-eitc` |
| NE | `ne-community-college-credit`: refund of the collected eligible bill share, estimated zero by default |
| ND | `nd-marriage-credit`: single-schedule comparison; `nd-income-return-housing-credit`: verified zero |
| SD | `sd-income-credits` and `sd-working-age-housing-credit`: verified zeros |

The production registry imports this module automatically. The common calculator owns refundability, liability
caps, return-line reconciliation and first-adult allocation of filing-unit refunds. The Midwest match delegates
its arithmetic to the shared `federalEitcMatch`; a data flag adds Kansas's extra identification restriction.
Reversed collector lists produce identical results. Prerequisite credits fail explicitly when absent.
Illinois expanded cases bind national parameters through `createStateCreditCalculator({ federalData })`.

P6a dependency: consume its existing `adjustedGrossIncome`, `taxableIncome`, `exemptions`, `deduction` and
`additions` interfaces, plus P6b's schedule/total tax. Wisconsin uses its actual standard deduction and reconciled
income; Ohio uses its exemptions; Iowa uses net income before federal deductions. Tests isolate those lines
with synthetic P6a/P6b outputs and use production P5 wage bases. No code is copied from open PR #481.
Missouri's P6a joint candidate contains two spouse schedule columns with state status MFS. P6c must receive the
combined return: sum both schedule liabilities and use federal joint status/adult IDs before credit selection.
The raw spouse-column input omits the other spouse's liability and cannot settle the whole-return credit cap;
its MFS state status also fails the collected federal-status eligibility filter. **P8b/the shared caller must
aggregate these columns before P6c**, rather than call credits independently on them. The new joint-credit case
uses wages 10,000/20,000, combined tax 200 and federal EITC 1,000: the whole 200 match offsets the combined tax.
This is a documented integration limit for raw P6a spouse-column calls; no shared-file workaround is installed.

The MN/ND marriage worksheets additionally read their published single/joint brackets from the jurisdiction data.
These are worksheet schedules even where an ordinary return uses an income lookup table.

### Shared-stage change needed

The collector stores `mn-alternative-minimum-tax` under `incomeTax.credits`. P6c can only subtract nonnegative
credits; it cannot increase liability. This region computes the ordinary wage-only AMT check, returns zero when
the supplied total tax already covers it, and reports an explicit gap when it would add tax. For example, AGI
100,000, no eligible expenses and exemption 73,100 give `round((100000 - 73100) × .0675) = 1816`.
Supplied regular tax 1,000 needs an 816 addition. A supplied total of 1,816 is accepted without a second charge.
**#425/P6b needs to add this tax before credits**, or provide an additive stage interface; this branch does not
edit the shared files. Its inputs settle the arithmetic, so this is a structural dependency, not an assumed zero.

## Pinned inputs and supplements

`tests/us/p6c-mw/inputs/imports.json` records full commits, original paths, original byte hashes and semantic
selection hashes. `loadYear` validates the projected year and its 133 referenced source records. A test removes
only declared supplements and verifies each original selection hash without requiring upstream git objects.

- Midwest collector PR [#452](https://github.com/yuorme/tax-visualizer/pull/452), commit
  `7e6fc99f451811a43a971f822c390856815755e0`: `data/us/2026/midwest/{IA,IL,IN,KS,MI,MN,MO,ND,NE,OH,SD,WI}.yaml`.
  Select both credit collections, including disabled inventory to exercise the scope gate; MN/ND also select
  their schedules for marriage worksheets. Source records come from `tests/us/p4-mw/sources.yaml` at that commit.
- Three additional official source records support Illinois nondependent-child eligibility, Wisconsin's 2026
  IRC cash-gift ceiling and the federal birth-year residence exception. Their metadata is in the source registry.
- Federal pin `d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97`: `data/us/2026/federal.yaml` and its source registry.
  This is the same published national input used by the P6c pilot, for wage bases and expanded Illinois EITC.
- Unused jurisdiction fields remain missing scaffolding. Evidence anchors have bounded reuse and validate
  with the production loader's ordinary alias limit.

Original selected values are preserved. Twenty-four declared supplements expose missing form metadata in data:

- IL EITC: numeric child/student age bounds and residence-month threshold, from Pub-132 and its 2026 instructions;
  the young-child credit also exposes the residence-month threshold for a qualifying child not claimed as dependent.
- IA single reduction, NE federal cap and MN AMT: explicit nonrefundable flags.
- MN family: childless age bounds and child residence months, from M1CWFC/M1DQC instructions.
- IL EITC/child and MN family: numeric newborn age and the ordinary lifetime-residence assumption, from the
  federal birth-year exception; whole-year age zero establishes current-year birth.
- MN rent: published 25-dollar rent-tax table width and the additional-dependent subtraction of 5,300.
- MN AMT: medical and charitable deduction floors/ceiling from M1MT/M1SA.
- WI homestead: minimum and no-earned-income eligibility ages; school credit: all 125 renter and 100 owner rows
  from the 2026 Form 1 instructions; itemized credit: medical-ratio precision and current cash-gift ceiling.

The collector/integrator must carry these supplements before production activation; unsupplemented required
fields yield gaps. No threshold, amount, statutory rate or age is embedded in formula code.

## Independent checks and rule-to-golden mapping

Official publications were checked on 2026-12-02. Blocked direct fetches use the collector's retained official
extracts, identified by their URLs, retrieval dates and original-download hashes. Existing draft, carried and
projected evidence remains estimated; it is not promoted to final 2026 guidance. The new `golden.json` contains
146 independently specified calculation cases / 362 numeric expectations, including twelve whole-inventory cases.
No capture command ran.

| Rule paths | Independent examples and golden groups |
| --- | --- |
| Shared matches / liability caps / Kansas IDs | Seven state-match cases, Kansas listed/adult ITIN cases |
| IL expansion / young-child match / owner ceiling | `IL-expanded-*`, age/residence rejection, young-child and property groups |
| Birth-year residence exception | `IL-newborn-*` and `MN-newborn-short-residence` |
| OH eligibility / all four tiers / ordering | `OH-exemption-*`, `OH-joint-*`, six exact tier edges, MAGI/earner limits |
| IA personal credit / single cap / refund | Four `IA-*` cases including capped personal allowance and HOH |
| NE personal / federal cap / additions / housing default | Three `NE-*` cases, federal before-credit and both federal passes |
| MI owner/renter / resources / value / phaseout | Twelve `MI-*` property cases including every material phaseout transition |
| WI itemized / spouse / child matches | Medical apportionment, state charity ceiling, spouse cap, child-count groups |
| WI school tables / homestead tables / eligibility | Owner/renter rows/caps; age/earnings, Table A/B, dependents/deferrals |
| MN child/older-child / facts / phaseout | Young/older, student/disabled, residence, ITIN, zero earned, greater-income groups |
| MN renter / dependents / tables / worksheet / limit | Midpoints, sixth dependent, cutoff pair, cap, no rent/owner, income ceiling |
| MN marriage / ND marriage | Published M1MA cells, direct line rounding/cap; projected ND worksheet and both cutoffs |
| Verified zeros / deferred scope gate | All twelve `*-whole-inventory` cases, plus exhaustive ID/flag reconciliation |
| MN AMT stage boundary | Targeted absent/present addition tests, against the independent 1,816 calculation above |

Sources and sample calculations:

- [Illinois Pub-132](https://tax.illinois.gov/research/publications/pubs/illinois-earned-income-tax-credit-information.html)
  and [Pub-108](https://tax.illinois.gov/research/publications/pubs/illinois-property-tax-credit.html): an ordinary
  federal credit 1,000 gives state 200 and one young-child credit 80, including with two young dependents.
  A 12-year-old gives no child match. The national 2026 plateau 664 gives age-18 childless IL credit 133;
  the one-child plateau 4,427 gives ITIN household credits 885 and 354. Owner tax 4,000 gives 200; the
  nonjoint 250,000 AGI limit is inclusive and tested after return-line rounding.
  IDOR's [child-credit page](https://tax.illinois.gov/individuals/credits/childtaxcredit.html) explicitly permits
  a qualifying child who is not claimed as a dependent; that case retains the 80 child credit. A federal CTC
  qualification flag attests section 152 eligibility, including an eligible noncustodial released claim.
- [Ohio 5747.022](https://codes.ohio.gov/ohio-revised-code/section-5747.022),
  [5747.05](https://codes.ohio.gov/ohio-revised-code/section-5747.05) and
  [5747.71](https://codes.ohio.gov/ohio-revised-code/section-5747.71): tax 1,000, joint couple plus one
  dependent, first tier and federal EITC 3,000 give exemption 60, joint `round((1000 - 60) × .20) = 188`,
  and EITC limited to 752. Exact tier-edge cases distinguish inclusive upper tiers and the 650 cap.
- [Iowa 422.12](https://www.legis.iowa.gov/docs/code/2026/422.12.pdf) and the collector-pinned
  [single-filer worksheet](https://revenue.iowa.gov/media/4387/download?inline=): net income 9,050,
  tax 200 and one dependent give personal credit 80, reduction `200 - 80 - (9050 - 9000) = 70`, then
  refundable match 150 on federal EITC 1,000, leaving net tax -100. Refundable EITC does not reduce local surtax.
- [Nebraska 77-2715](https://www.nebraskalegislature.gov/laws/statutes.php?statute=77-2715),
  [2026 return](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2026/f_1040n.pdf) and
  [Form PTC](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2026/f_ptc.pdf): three persons
  give 528, so tax 1,000 with federal pre-credit liability 200 needs cap reduction 272. Refundable EITC 100
  leaves net 100. Additions 4,999 permit the cap; 5,000 do not. Community-college bill share is estimated zero.
- [Michigan 206.522](https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-206-522) and the retained Treasury
  guide: at resources 30,000 and rent 12,000, `(12000 × .23 - 30000 × .032) × .60 = 1080`.
  Owner tax 5,000 hits the projected 1,900 cap. At projected phaseout start 64,100, tax 5,000 gives
  `round((5000 - round(64100 × .032)) × .60) = 1769`; at 64,101 the first step leaves 1,592.
  After-tax premiums reduce resources; traditional deferrals are already excluded. A 339,600 home value is
  exactly the collected taxable-value ceiling after the estimated market-value fraction; 339,602 is ineligible.
- [Wisconsin Form 1 instructions](https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf): owner tax
  100 gives school credit 14, not a flat 12. Rent 6,000 with heat included gives 145. The itemized example
  `(.05 × (10000 + 2000 - 5000))` gives 350. With AGI 40,000, premiums 2,000 and other medical 6,000,
  deductible medical is 5,000; the .25 premium ratio removes 1,250 already subtracted on Schedule SB,
  leaving 3,750 and credit 188. The medical floor precedes the premium subtraction. Lesser earnings 20,000
  produce the 480 spouse cap. Child-count match examples on federal 1,000 give 0/40/110/340, capped at three.
  The [DOR 2026 IRC update](https://www.revenue.wi.gov/Documents/2026-Fall-Tax-Update-Practitioners.pdf), slide 8,
  specifies a 50% cash-gift ceiling with no federal contribution floor: at income 40,000 and gifts 30,000,
  credit-eligible gifts are 20,000, producing a 1,000 credit before liability limits when standard deduction is zero.
- [Wisconsin Schedule H instructions](https://www.revenue.wi.gov/TaxForms2026/2026-ScheduleH-Inst.pdf):
  income 8,060 selects Table A amount 5. Tax 1,460 leaves excess 1,455, selecting Table B credit 1,164.
  One dependent at income 8,560 gives the same result. At state AGI 7,560 plus deferrals 500, the result is
  also 1,164. Rent 7,300 supplies equivalent tax 1,460. Table B explicitly awards 10 for a positive excess
  below 10; zero excess gives zero. At least age 18 is required, with earned income or the older-age route.
- [Minnesota M1CWFC](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1cwfc-26.pdf) and the
  [credit statute](https://www.revisor.mn.gov/statutes/cite/290.0661): capped working credit rounds to 388.
  One qualifying 17-year-old adds 1,800, even with an ITIN and no federal qualification flag. An 18-year-old
  adds 1,020 instead. Age 19/23 requires supplied student status; disability permits an older child at any age.
  Six residence months do not qualify; seven do. At single income 40,000, one young child receives
  `2188 - round((40000 - 32680) × .12) = 1310`; one older child uses .09 and receives 749.
- [IRS Publication 501](https://www.irs.gov/publications/p501), birth-year residence exception, and the
  corresponding M1DQC instructions: a newborn's qualifying residence uses time alive, rather than the entire
  calendar year. With no birth-date/lifetime-history input, assume the newborn lived with the claimant throughout
  life. Short calendar residence therefore retains IL 885 + 354 at income 15,000 and MN 2,188 at income 20,000.
  Three separate cases cover IL EITC, its nondependent-child route, and MN eligibility independent of federal flags.
- [Minnesota return instructions](https://www.revenue.state.mn.us/sites/default/files/2026-11/m1-inst-26_2.pdf)
  and [renter algorithm](https://www.revenue.state.mn.us/sites/default/files/2026-10/renter-schedule-26.pdf):
  income 30,000 selects midpoint 30,605; rent-tax 2,040 selects 2,037.50. The table result is
  `round((2037.50 - 30605 × .016) × .80) = 1238`.
  At actual income 40,000, rent 14,706 produces rounded rent-tax 2,500 and worksheet credit 1,218;
  rent 14,700 stays in the table and gives 1,214. This pair catches using midpoints in the worksheet.
  The first dependent subtracts 7,420; the sixth adds 5,300 after the five-dependent total 31,800.
- [Minnesota M1MA](https://www.revenue.state.mn.us/sites/default/files/2026-10/m1ma-26.pdf) and its retained
  [published worked algorithm](https://www.revenue.state.mn.us/sites/default/files/2026-10/marriage-credit-computation-steps-ty2026.pdf):
  lesser earnings 47,500 and joint taxable 164,000 give the published 9: joint tax 10,445.85 minus single
  taxes 1,722.70 and 8,714.30. The first table cell is 12. At lesser earnings 125,000 and taxable 219,400,
  split taxable is 109,700; each single tax 6,979.44 rounds to 6,979 on its own direct worksheet line.
  Supplied rounded joint schedule tax 14,485 leaves 527. The direct cap and last open table column have cases.
- North Dakota's retained 2025 ND-1 worksheet and 2026 ND-1ES brackets, identified in `imports.json` source
  records: wages 70,000 per spouse give taxable 107,800. Subtract the separate 16,100 worksheet deduction
  from lesser wages, rather than the eligibility cutoff. Two single schedule amounts round to 84 each;
  joint schedule 487.50 rounds to 488, so the projected 319 cap controls. Both eligibility limits are strict.
- The ordinary shared-match cases use published/carried 10% IN, 30% MI/OH, 15% IA, 17% KS, 20% MO and
  10% NE parameters. The [Kansas FAQ](https://ksrevenue.gov/faqs-taxii.html) requires valid SSNs for every
  listed dependent; a non-EITC ITIN dependent therefore disallows the entire state credit. The
  [Missouri FAQ](https://dor.mo.gov/faq/taxation/individual/missouri-working-family-tax-credit.html) confirms
  its nonrefundable 20% match. IN's pinned 2025 resident booklet supplies the carried 10% rate.

Initial hand-fixture corrections were checked against sources, without changing unrelated baselines:
the OH round-up input was corrected from 499.49 to 499.50; the MN direct worksheet example now uses independently
recomputed joint tax and separately rounded single lines; WI's smallest positive homestead award is the printed
10, replacing an incorrectly assumed midpoint result. No engine output was used to recapture expectations.
The IL nondependent-child expectation was also corrected from zero to 80 using IDOR's explicit eligibility note.
Retirement examples supply gross wages equal to their stated AGI plus the accepted deferral; zero-earned
homestead eligibility examples use zero AGI. Those input reconciliations leave their independent awards unchanged.

## Exclusions and ordinary-household assumptions

The [scope decisions](https://github.com/yuorme/tax-visualizer/issues/425#issuecomment-7351952312) explicitly defer
dependent-care and narrow-population credits while retaining collector parameters. Every `*-deferred` entry uses
`deferred-credit-parameters` with `not-yet-modelled: true`. The complete selected inventory and a test account for
all 77 entries; none is silently treated as an implemented zero statutory program.

| State | Deferred inventory and reason |
| --- | --- |
| IL | Care absence, education expenses, emergency volunteer: no supplied expenses/certification |
| IN | Care absence, adoption, 529, ABLE, elderly, college gifts, Lake County: special facts or locality |
| MI | Care absence, home heating, farmland agreement: separate energy/agency/land facts |
| OH | Care, senior, retirement, displaced worker, home school, scholarship gifts, private tuition: special facts |
| WI | Care, stillbirth, blind-worker transport, veteran property, historic home: special expenses/certification |
| IA | Care, early development, tuition/textbooks, volunteers, elderly/blind, adoption: special facts/expenses |
| KS | Care, adoption, stillbirth/veteran exemptions, homestead, SAFESR: excluded specialized relief |
| MN | Care, long-term care, military/combat, stillbirth, student loan, K–12, teacher degree, 529: special facts |
| MO | Care absence, shared care, accessibility, survivor, adoption/donor, charity/disaster/property relief: special facts |
| NE | Care, elderly/disabled, stillbirth, blighted home, support worker, water filter, child care/adoption: special facts |
| NE | Caregiver, readiness provider/staff, emergency volunteer, contributor: agency/certification/business facts |
| ND | Care absence, family care, planned/education/pregnancy gifts, adoption: special expenses/certification |
| SD | Care absence, elderly/disability refund: outside ordinary wage-household scope |

Adults are not dependents, blind or disabled. Income is ordinary covered wages with no investment income,
credit disallowance, credit carryover, foreign income or special modifications. Timely ITINs are assumed where
permitted. Supplied child age, relationship, student, disability and residence facts are honored; unrepresented
joint-return/support tests use the ordinary eligible-child assumption. MN does not inherit federal age/SSN tests.
Newborns are assumed to have lived with the claimant throughout the time alive; supplied short calendar months
can reflect current-year birth. No recent adoption/foster placement, death or other temporary absence is inferred.
No MN advance child payments or prior-year minimum-credit base are assumed. MFS/separation histories are outside
the launch household contract; ordinary supported statuses receive complete credit results subject to the stage
and combined-return integration requirements above.

Housing concerns one full-year ordinary private taxable principal residence, without other occupants,
assistance, special assessments or special veteran relief. Unknown subsidy status uses this ordinary case;
explicit subsidized rent reports a gap because its eligible-payment adjustment is unavailable. Rent and owner
bills are steady-state paid-amount proxies; Wisconsin assumes heat included. Michigan capped taxable value is
unavailable, so the collector's estimated market-value fraction remains visible in credit evidence. Nebraska's
eligible community-college levy cannot be isolated from a total bill; the collected estimated zero share is used
and is explicitly an input assumption. No primary-residence property-bill relief is awarded a second time.

`midwestCreditCoverage` exports this copy for P8b/tooltips alongside common P6c coverage; this issue adds no UI.
Mortgage interest is qualifying acquisition interest; gifts are current eligible cash contributions with no
carryover or special limitations. Shared housing/expense and worker-premium evidence follows consumed inputs.

## Validation

Exact-pinned `npm ci` passed. The final `npm run check` passed lint, typecheck, all 14,500 tests, build and
the e2e inventory check. Its browser stage timed out reloading an unchanged Canadian scenario at 375 px dark;
an earlier run timed out clicking a Canadian chart. No assertion, timeout or known-failure list was changed.
A fresh full `npm run e2e` then passed in 592.6 seconds: 40 pages, 323 states, 28 contrast scans and four full
axe scans, including 375/430 px and desktop in both themes. All check stages therefore have passing results,
although the final combined command exited on the transient browser timeout before the successful stage retry.

The branch's built HTML is byte-identical to the base commit's output (SHA-256
`42b80299db74cb22c0eee7b5acba7c4b29ee710a6302e70725ce8d91d6430340`); a separate base desktop smoke run also
passed. The targeted Midwest run passed all 165 tests, including 146 new golden cases. Final documentation and
diff whitespace checks passed after recording these results. Independent review and CI belong to the orchestrator.
