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
  an unlabelled February deemed month, line 46 stays incomplete because the month can involve both student status and
  incapacity. Labelling the month as a student month or confirming capability at year end gives $0; confirming
  year-end incapacity and shared residence gives $440.
- **Filed Form 2441 totals and Part III exclusions.** Standalone filed totals that do not reproduce the household care
  claim (such as a $200 filed expense total alongside one five-year-old with $100 entered) or a positive Part III
  exclusion with no named care recipients ($5,000 exclusion alone, or an empty care roster with a positive exclusion)
  require `filedCarePersonIds` or `allQualifyingPeopleIdentified`. Identifying an additional co-resident incapable
  65-year-old dependent parent raises the single $50,000 filer's line 46 from $440 to $880; identifying an unnamed
  five-year-old on a $5,000 Part III return raises line 46 from $0 to $440. [Form 2441, Part III][i2441]
- **Complete Massachusetts roster with federal-only IDs.** When `allQualifyingPeopleIdentified` attests that all MA
  qualifying people are in the household roster, adding a federal-only ID such as a child released to the other parent
  preserves the settled $440 without asking for redundant state facts.
- **Partial-year stay and December membership.** Seven months in the home (January through July) does not establish
  December 31 household membership for a 65-year-old dependent or an incapable adult dependent. Without
  `memberAtYearEnd`, a seven-month stay remains incomplete; confirming departure gives $0 and confirming December
  membership gives $440. Confirming `memberAtYearEnd: false` also gives $0 for an ordinary five-year-old or an
  incapable spouse.

## Mutation and self-break checks

The original scratch sweep caught 30 of 31 changes. Round-one regression tests close the four remaining gaps:
`memberAtYearEnd: false` on an ordinary child under 13 and on an incapable spouse, filed-only incapacity evidence for
a listed co-resident adult dependent, and an explicit empty `filedCarePersonIds` contradicting a federal
qualifying-person count. Reverting each of the five round-one fixes and each of the four gap branches one at a time
fails targeted tests in [claim-facts.test.ts][tests]. [Earlier MA review][review]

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
[golden]: ../../../../tests/us/p669-ma/claim-facts-golden.json
[664]: https://github.com/yuorme/tax-visualizer/issues/664
[669]: https://github.com/yuorme/tax-visualizer/issues/669
[707]: https://github.com/yuorme/tax-visualizer/issues/707
[review]: https://github.com/yuorme/tax-visualizer/pull/708#issuecomment-7460359106
