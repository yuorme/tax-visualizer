# Massachusetts resident Form 1 line 46 claim facts, 2026

On December 6 DOR's [personal income tax catalog][catalog] linked the [draft 2026 forms][draft] and the 2025 final
instructions. The live Form 1 and Schedule DI PDFs matched the SHA-256 digests of the cached copies.
Line 46a counts qualifying people. Section 6(x) fixes the refundable award at $440 per person with no phaseout,
expense requirement or tax limit. DOR accepts a qualifying person with an ITIN or MATIN. The multiplication has
no fractional-dollar intermediate. [Form 1, page 4][form] · [Schedule DI][di] · [Statute][law] · [DOR guidance][dor]

## Household calculations

| Resident return | Form 1 result |
| --- | --- |
| Single, $0 wages, five-year-old stepchild in the home one month, exemption claimed with the signed release | $440 |
| Single, $1.2 million, eight-year-old stepchild with a release and incapable of self-care, no expenses | $440 |
| Single, $50,000, released 15-year-old, two months in the home | Incapable at year end gives $440. Capable gives $0. |
| Single, dependent parent age 65, three months in the home | Still a member on December 31 gives $440. Left gives $0. |
| Single, $50,000, one five-year-old dependent, $100 on saved Form 2441 for that child | 1 × $440 = $440 |
| Same return, $100 for a different five-year-old also claimed here with a declaration | 2 × $440 = $880 |
| Joint, $50,000 and $0 wages, no expenses, one spouse incapable at year end and resident over half the year | $440 |

The §152(e) claim includes the written declaration attached to this return. A custodial parent's release to the
other parent bars counting that child here through the federal §21(e)(5) exception. For an incapable person the
ordinary §21 dependency test can still qualify someone outside the federal exemption roster. A short-stay senior
needs year-end household membership for the age route. A dependent can qualify by both age and incapacity and
contributes one unit to line 46a. [Supplemental budget TIR, part II][custody] · [DOR eligibility][dor]

The state inputs use the same person IDs as the dependent and care rosters. An ordinary saved household retains
its entered qualification flags, ordinary residence and absence of disability. A state incapacity declaration can
qualify a dependent or spouse without paid care or permanent disability. A federal deemed month supplies evidence
about that month. Where necessary, Form 1 can supply December incapacity and actual principal-home residence.
The entered upkeep test covers the spouses together. A failed test fixes the award at $0 for every possible count.
[Ordinary assumptions][ordinary] · [Household-cost definition, footnote 5][tir]

The original PA worksheet stores one expense per qualifying federal person, including $0 for a person with no
payments. A five-year-old on both forms gives $440. If the anonymous $0 row belongs to a second qualifying
five-year-old, the award is $880. The saved amount alone cannot distinguish these outcomes. A complete
Massachusetts roster attestation preserves the known $440 without requiring the federal identity. Alternatively,
named filed recipients join the household roster by ID. The same rules apply to standalone federal lines.
A short-stay unlisted recipient aged 64 at service can turn 65 and live in the home on December 31. The previous
targeted assertion of $0 for a failed half-year test now requires confirmed absence on December 31.
Existing golden fixtures have no changes. [Original saved-return contract][legacy] · [Regressions][tests] ·
[Golden households][golden]

## Spouse oval and W-2 reconciliation

The draft Form 1 has a single oval for claiming a spouse with a disability. Schedule DI excludes both filers.
Neither the draft nor the last final instructions explain how many to enter when both filers qualify. A count
assessed by DOR on that joint return settles the spouse component. Without it, one versus two changes the refund
by $440, so the household remains incomplete. A failed upkeep test settles even that return. The claimable-filer
upkeep regression runs at the standalone credit stage. The shared state-base stage tracks dependent filers
separately. [Form 1][form] · [2025 instructions, line 46][instructions] · [Dual-spouse ruling][707] · [Base scope][664]

At $50,000 wages after the federal exclusion, a saved $5,001 exclusion and a filed $7,500 exclusion produce MA
wages of $50,001 or $52,500. Both state passes use the source reconciled to the W-2. At $4,999 and $5,000, either
source gives exactly $50,000 in MA wages. The state ceiling is per return. The separate-return limit is $2,500
in the data. The supported MA household base uses single, head or joint status. [DOR fringe guide][fringe] ·
[2026 federal conformity][conformity] · [Final 2026 form verification][669]

## Round-one review fixes

Round-one review findings tightened five claim-fact boundaries without changing any existing golden fixture:

- **Care-time versus December 31 incapacity.** Form 2441 tests inability to self-care during the care period, whereas
  Form 1 line 46 tests household eligibility at year end. A single $50,000 filer paying $100 for February care of a
  co-resident 30-year-old dependent keeps the $35 federal care credit (`35% × $100`) and $500 other-dependent credit
  (net federal tax $3,288, FICA $3,825, MA PFML $230). At $42,600 MA taxable income (`$50,000 − $2,000 − $5,400`),
  5% tax is $2,130. Without a year-end answer, line 46 stays incomplete. Confirming recovery gives $0 on line 46 and
  $9,473 yearly tax; confirming year-end incapacity gives $440 and $9,033. The same rule applies to an incapable spouse
  entered on the federal care roster. [DOR eligibility][dor] · [Form 2441 instructions][i2441]
- **Unlabelled deemed months for a student spouse.** On a $50,000/$0 joint return with a full-time student spouse and
  a deemed month, line 46 stays incomplete until December incapacity is answered (see round-two fixes below).
- **Filed Form 2441 totals and Part III exclusions.** Standalone filed Form 2441 lines (whether totals match or
  differ) and positive Part III exclusions with no named care recipients require `filedCarePersonIds` or
  `allQualifyingPeopleIdentified`. Identifying an additional co-resident incapable 65-year-old dependent parent raises
  the single $50,000 filer's line 46 from $440 to $880; identifying an unnamed five-year-old on a $5,000 Part III
  return raises line 46 from $0 to $440. [Form 2441, Part III][i2441]
- **Complete Massachusetts roster with federal-only IDs.** When `allQualifyingPeopleIdentified` attests that all MA
  qualifying people are in the household roster, adding a federal-only ID such as a child released to the other parent
  or a listed adult dependent preserves the settled state count without asking for redundant state facts.
- **Partial-year stay and December membership.** Months in the home below 12 (including stays under one month,
  `monthsInHome: 0`, and seven-month stays) do not establish December 31 household membership for a 65-year-old
  dependent or an incapable adult dependent. Without `memberAtYearEnd`, line 46 remains incomplete across both
  dependent-roster and unlisted entries; confirming departure gives $0 and confirming December membership gives $440.
  Confirming `memberAtYearEnd: false` also gives $0 for an ordinary five-year-old or an incapable spouse.

## Round-two review fixes

Round-two review removed the remaining cross-path inferences so every fact that can change line 46 (recipient
identity, December household membership, December incapacity, disabled-§152-dependent status) is read only from an
explicit answer, preserving all prior golden fixtures and adding four golden groups:

- **Independently filed Form 2441 totals.** Deleted `filedLinesMatchCareClaim` so matching federal totals never
  substitute for recipient identities. On a standalone state return (with or without `federalData`) where a single
  $50,000 filer has a five-year-old signed-release child in a $100 care worksheet alongside independently filed Form
  2441 lines reproducing all seven federal fields (`dependentCareCredit = $35`), omitting `filedCarePersonIds` and
  `allQualifyingPeopleIdentified` raises the linked coverage gap. Confirming `child-0` or the complete roster gives
  $440; identifying a co-resident incapable 65-year-old parent gives $880. When the household pipeline computes Form
  2441 directly from `dependentCare`, those named identities carry forward through the bound stage. [Form 2441][i2441]
- **Consistent December membership, including stays under one month.** Deleted the `monthsInHome === 0` non-member
  inference and the unlisted `disabledMember` default. For a single $50,000 filer with a claimed 65-year-old parent
  who moved in December 20 (`monthsInHome: 0`, no care), federal tax after $500 ODC is $3,323 (`$3,823 − $500`), FICA
  is $3,825, MA PFML is $230, and MA 5% tax on $42,600 (`$50,000 − $2,000 − $5,400`) is $2,130. Omitting
  `memberAtYearEnd` gaps; `memberAtYearEnd: false` gives $0 on line 46 and $9,508 yearly tax; `memberAtYearEnd: true`
  gives $440 and $9,068 yearly tax. A named 30-year-old §21-only recipient with incapacity and seven months of
  residence asks for `memberAtYearEnd` identically whether entered in `dependents` or outside the roster ($0 vs $440).
  [DOR eligibility][dor]
- **Student-labelled deemed months do not settle December incapacity.** Removed the `reason !== "student"` bypass in
  `spouseCount`. On a $50,000/$0 joint return with a five-year-old child, $100 care and student-labelled deemed months
  in January–April and December, federal regular tax on $17,800 (`$50,000 − $32,200`) is $1,783, Form 2441 credit is
  $35 (`35% × $100`), CTC/ACTC is $2,200 (`$1,748` nonrefundable + `$452` refundable), and one-child MFJ EITC at table
  midpoint $50,025 is $1,412 (`$4,427 − 0.1598 × ($50,025 − $31,160)`), giving net federal tax −$1,864; FICA is $3,825,
  MA PFML is $230, MA 5% tax on $38,200 (`$50,000 − $2,000 − $9,800`) is $1,910, and MA EITC is $565
  (`40% × $1,412`). Omitting spouse year-end incapacity gaps; confirming capability gives $440 on line 46 and $3,096
  yearly tax; confirming December incapacity and shared residence gives $880 and $2,656 yearly tax with federal care
  unchanged at $35. [Form 2441, lines 4–5][i2441]
- **Independent §6(x)(iii) disabled §152 dependent route.** Modeled disabled §152 dependents alongside the age-65 route
  without the §21 half-year residence test, with optional `maForm1.people[id].permanentlyDisabled` for unlisted
  recipients. A single $50,000 filer with a permanently disabled 60-year-old §152 dependent parent who moved in
  October (`monthsInHome: 3`) gaps until year-end incapacity and December membership are confirmed, then gets $440 on
  line 46 and $9,068 yearly tax (`$9,508` when absent or capable). A `section-21-only` entry with three months stays
  $0 because it lacks §152 dependency and fails the §21 half-year test. [Statute §6(x)(iii)][law] ·
  [2025 instructions, line 46][instructions]

## Mutation and self-break checks

The original scratch sweep caught 30 of 31 changes. Round-one regression tests closed four gaps, and round-two
regressions added coverage for a complete attestation with a listed adult dependent named only in `filedCarePersonIds`
and for standalone calculations without `federalData` (including inconsistent `careExpenseBasis`). Reverting each
round-two fix and regression guard one at a time in scratch space killed all 9 non-equivalent mutations (1 remaining
mutation on `status === "signed-release"` is equivalent on ages under 65) against [claim-facts.test.ts][tests] and
[care.test.ts][care-tests]. [Earlier MA review][review]

[legacy]: https://github.com/yuorme/tax-visualizer/commit/26d597f6
[catalog]: https://www.mass.gov/info-details/personal-income-tax-forms-and-instructions
[draft]: ../sources/p669-ma-form-index.txt
[form]: ../sources/p669-ma-form1.txt
[di]: ../sources/p669-ma-di.txt
[law]: ../sources/p4-ne-fix-ma-credit-law.txt
[dor]: ../sources/p669-ma-family.txt
[custody]: ../sources/p669-ma-custody.txt
[tir]: ../sources/p4-ne-ma-child.txt
[instructions]: ../sources/p4-ne-ma-form-instructions-2025.txt
[fringe]: ../sources/p669-ma-fringe.txt
[conformity]: ../sources/p4-ne-ma-conformity-2026.txt
[i2441]: https://www.irs.gov/pub/irs-dft/i2441--dft.pdf
[ordinary]: p6c-ne.md#ordinary-assumptions-and-genuine-limits
[tests]: ../../../../tests/us/p669-ma/claim-facts.test.ts
[care-tests]: ../../../../tests/us/p669-ma/care.test.ts
[golden]: ../../../../tests/us/p669-ma/claim-facts-golden.json
[664]: https://github.com/yuorme/tax-visualizer/issues/664
[669]: https://github.com/yuorme/tax-visualizer/issues/669
[707]: https://github.com/yuorme/tax-visualizer/issues/707
[review]: https://github.com/yuorme/tax-visualizer/pull/708#issuecomment-7460359106
