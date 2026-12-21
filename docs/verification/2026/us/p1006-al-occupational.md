# Alabama 2026 Opelika and Tuskegee occupational wage bases (#1006)

This note establishes, for ordinary private employees living and working entirely within each city in
2026, whether Opelika's and Tuskegee's occupational license fee bases include (a) employee §125
cafeteria health premiums and (b) employee traditional 401(k) deferrals, following the
[statute-over-worksheets policy](../../../published-vs-law.md), the [Tuskegee 3% rate correction](p999.md)
([#999][i999]), and the prior [acceptance bounds note](p1006.md).

**Summary of findings.**

| City (2026 rate, weight) | Employee §125 health premiums | Employee traditional 401(k) deferrals | Primary authority & status |
| --- | --- | --- | --- |
| **Opelika** (1%, 35,765) | **Included** | **Included** | [Code §14-26(f)][op-code] ("including any kind of deductions before 'take home' pay is received"), [Ord. 003-25][op-ord], [Form O-1][op-o1], [Form O-3][op-o3]; §14-26 text from secondary LOCUS v1.1 OCR (Municode Cloudflare-gated). |
| **Tuskegee** (3%, 25,932) | **Silent / unsettled** | **Silent / unsettled** | Operative ordinance (cited in secondary payroll references as Ord. 93-8, as amended) is not published online; [brochure][tu-brochure] says "3% of the gross wages" while [report][tu-report] taxes line 2 ("Taxable wages") without defining reductions. |

**Materiality result.** Repricing both `AL/mfj-two-children/{owner,renter}/traditional-401k` edits and
checking every intermediate Alabama Schedule A line 8 half-dollar rounding boundary across all 58 AL edits
confirms **no edit exceeds $15** under any plausible reading. The current supported upper bound is
**+$8.3555** (**+$8.3556** outward), and reopening Opelika to exclude both items reaches **+$10.2475**.
No engine (`src/`), data, golden, or AL acceptance expectation changes are required.

## Opelika (1% occupational license fee)

### Ordinance and code definitions

1. **Scope and rate.** [Ordinance No. 003-25, §1][op-ord] (adopted February 4, 2025; approved
   February 5, 2025; effective April 1, 2025; published legal notice in *The Opelika Observer*,
   February 18, 2025) amends Opelika Code §14-27 verbatim:
   > "It shall be unlawful for any person to engage in or follow any trade, occupation or profession
   > as defined in Section 14-26 within the city without paying license fees for the privilege of
   > engaging in or following such trade, occupation or profession, which license fees shall be
   > measured by one (1) per centum of the gross receipts of each such person."
2. **Definition of gross receipts and compensation.** [Opelika Code §14-26(b), (d), and (f)][op-code]
   (Chapter 14, Article II, cached from LOCUS v1.1 `doc_a443ed53e8f060ec80a4d9dc`, sections 890–901)
   covers ordinary private employees performing personal services within the city and defines the base:
   > "(f) The words 'gross receipts and compensation' shall have the same meaning and both words shall
   > mean and include the total gross amount of all salaries, wages, commissions, bonuses, or other
   > money payment of any kind, or any other considerations having monetary value, which a person
   > receives from, or is entitled to receive from or be given credit by his employer for any work
   > done or personal services rendered in any trade, occupation or profession, **including any kind
   > of deductions before 'take home' pay is received.** But the word 'gross receipts' and
   > 'compensation' shall not mean or include amounts paid to traveling salesmen or other workers as
   > allowance or reimbursement for traveling or other expenses incurred in the business of the
   > employer, except to the extent of the excess of such amounts over such expenses actually
   > incurred and accounted for by the employee to the employer."
3. **Statutory exclusions in Article II.** None of Article II's exclusions apply to an ordinary private
   employee living and working entirely in Opelika:
   - §14-26(b): domestic servants in private homes, ordained ministers in religious duties, and
     separately licensed businesses/occupations.
   - §14-26(f): employer business expense allowances or reimbursements actually incurred and accounted for.
   - §14-28: pro rata allocation for work performed outside the city limits.
   - §14-37: up to $25,000 of severance or termination pay upon downsizing or business closure.

### Municipal returns and instructions

- **[Form O-1 (Quarterly Return)][op-o1], lines 2–5:** Line 2 reports "Total Gross Wages, Salaries and
  Other Compensation Paid," line 3 subtracts "Less Compensation not Subject to License Fee," line 4 is
  "Earnings subject to License Fee (Line 2 minus line 3)," and line 5 computes 1% of line 4. Line 3
  accommodates Article II's statutory exclusions (such as out-of-city wages under §14-28 or qualifying
  severance under §14-37) and does not create a cafeteria or 401(k) exclusion.
- **[Form O-3 (Year-End Reconciliation)][op-o3], Instructions item 3:** Directs employers to report
  "gross earnings paid before any payroll deductions" (the unrevised form heading still prints the
  pre-April 2025 `1 1/2%` rate).
- **[Occupation License webpage][op-web] and [Business License Instructions][op-inst]:** Both confirm
  "1% of the gross wages earned" on all wages earned within city limits, stating only that wages
  earned outside the city are not subject to the fee.

### Opelika determination and source caveat

- **(a) Employee §125 cafeteria health premiums:** **Included.** An employee salary-reduction election
  under §125 is a deduction before take-home pay from compensation to which the employee is entitled or
  credited, not an employer business expense reimbursement.
- **(b) Employee traditional 401(k) deferrals:** **Included.** An elective 401(k) salary deferral is
  likewise a deduction before take-home pay credited for personal services rendered.
- **Source-confidence note:** Direct retrieval of `library.municode.com` and `api.municode.com` is
  gated by a Cloudflare managed challenge, so §14-26(f) rests on the secondary LOCUS v1.1 OCR extract
  ([method note][locus]). However, [Ordinance No. 003-25][op-ord] independently confirms §14-27 still
  cross-references §14-26 verbatim after the 2025 rate cut, and [Form O-1][op-o1], [Form O-3][op-o3],
  and the [city webpages][op-web] corroborate pre-deduction gross wages. For completeness, the
  repricing table below also prices reopening Opelika to exclude both items (`$1.8919` additional
  spread on the joint edits).

## Tuskegee (3% occupational license fee)

### Ordinance search and municipal publications

1. **Ordinance availability.** The City of Tuskegee does not publish its Code of Ordinances on
   Municode or eCode360, is absent from LOCUS v1.1 (`0` rows), and its official
   [ordinances page][tu-ord] lists only two unrelated ordinances (Back to School Tax Holiday Ordinance
   2020-03 and Vending Ordinance 2019-02). Secondary payroll references identify the enabling enactment
   as Ordinance No. 93-8 (as amended), but its operative text defining gross wages, taxable wages, and
   exclusions is not publicly available online.
2. **[Business License and Tax Information Brochure][tu-brochure] (p. 1):** States that occupation
   license fees are levied by city ordinance on salary or wages earned for work performed within city
   limits, that "The fee amounts to 3% of the gross wages earned within the City of Tuskegee," and
   that "Wages earned outside of the City of Tuskegee are not subject to the city's occupation license
   fee." It does not mention §125 plans or traditional 401(k) deferrals.
3. **[Occupational Tax Report][tu-report] and [Withholding Tax Reconciliation][tu-recon]:** The online
   report lists "1. Gross wages," "2. Taxable wages," and "3. Total tax due (3% of line 2)." The
   annual reconciliation requests "Total taxable wages" and "Occupational tax withheld." Neither form
   includes instructions stating whether reductions from line 1 to line 2 are limited to out-of-city
   wages or also include §125 health premiums or traditional 401(k) deferrals.

### Tuskegee determination and both readings

Both questions remain **silent / unsettled** in available public municipal sources. State income tax
exclusions (Form 40) do not establish local occupational license bases.

- **Reading A (Include in base — gross wages):** Line 2 differs from line 1 only for out-of-city wages
  (matching the brochure's text), so both §125 health premiums and traditional 401(k) deferrals are
  taxed at 3%.
- **Reading B (Exclude from base — reduced taxable wages):** Line 2 excludes employee §125 health
  premiums and/or traditional 401(k) deferrals.
- **Standalone Tuskegee dollar spread** on the $100,000 joint traditional-401k edits (weight
  `3 × 8,644 = 25,932` of `D = 519,308,800`):
  - Employee §125 health premium (`$7,471`): `$7,471 × 25,932 / 519,308,800 =` **$0.3731**
  - Employee traditional 401(k) deferrals (`$20,000`): `$20,000 × 25,932 / 519,308,800 =` **$0.9987**
  - Both combined (`$27,471`): `$27,471 × 25,932 / 519,308,800 =` **$1.3718**

Because Tuskegee's standalone spread is at most **$1.3718** and the combined unresolved AL range stays
well under $15, this silence does not block Alabama acceptance, but the two open readings are recorded
here for orchestrator/user review.

## Repricing the joint traditional-401k edits and rounding boundaries

Reproduce both `AL/mfj-two-children/{owner,renter}/traditional-401k` edits: `$60,000` and `$40,000`
gross wages (`$100,000` total), `$7,471` employee §125 health premium, two `$10,000` traditional
401(k) deferrals (`$20,000` total), county unchanged at `8,308 / 519,308,800 = $1.5998`. Statewide city
weight after [#999][i999] is `557,661` (`0.107385239765%`, benchmark city payment `$107.3852`).
Verified city weights follow [p1006.md](p1006.md) and [p736-al-ar.md](p736-al-ar.md): Birmingham
(`195,893`) exempts §125 and taxes 401(k); six verified gross cities plus Macon tax both; Opelika
(`35,765`) taxes both; Tuskegee (`25,932`) and other unresolved places (`78,745`) total `104,677`.

Across every row below, federal net tax stays **−$457**, Form 40 stays **$2,943** (owner) and
**$2,988** (renter), and the signed difference `app − alt` is identical in both tenures:

| Plausible reading (county fixed at $1.5998) | City tax | Line 8 | Owner total | Renter total | App − alt |
| --- | ---: | ---: | ---: | ---: | ---: |
| Engine benchmark (3% gross, `557,661`) | $107.3852 | $109 | $13,242.3447 | $12,383.6610 | $0.0000 |
| BHM §125 only; Opelika, Tuskegee & other = gross | $104.5670 | $106 | $13,239.5265 | $12,380.8428 | +$2.8182 |
| BHM §125 + Tuskegee §125 only (Opelika & other = gross) | $104.1940 | $106 | $13,239.1534 | $12,380.4697 | +$3.1913 |
| BHM §125 + Tuskegee 401(k) only (Opelika & other = gross) | $103.5683 | $105 | $13,238.5278 | $12,379.8441 | +$3.8169 |
| BHM §125 + Tuskegee both (Opelika & other = gross) | $103.1953 | $105 | $13,238.1547 | $12,379.4710 | +$4.1900 |
| BHM §125 + other max + Tuskegee neither (Opelika = gross) | $100.4015 | $102 | $13,235.3610 | $12,376.6772 | +$6.9837 |
| BHM §125 + other max + Tuskegee §125 only (Opelika = gross) | $100.0284 | $102 | $13,234.9879 | $12,376.3042 | +$7.3568 |
| BHM §125 + other max + Tuskegee 401(k) only (Opelika = gross) | $99.4028 | $101 | $13,234.3622 | $12,375.6785 | +$7.9825 |
| BHM §125 + other max + Tuskegee both (**current adverse**) | $99.0297 | $101 | $13,233.9892 | $12,375.3055 | +$8.3555 |
| Above + reopen Opelika §125 only | $98.5152 | $100 | $13,233.4746 | $12,374.7909 | +$8.8701 |
| Above + reopen Opelika 401(k) only | $97.6523 | $99 | $13,232.6118 | $12,373.9280 | +$9.7329 |
| Above + reopen Opelika both (**reopened adverse**) | $97.1378 | $99 | $13,232.0972 | $12,373.4135 | +$10.2475 |

### Intermediate Schedule A rounding boundaries across all 58 AL edits

Splitting each edit's local-tax interval at every half dollar of Alabama Schedule A line 8
(`tests/us/p736/states/AL/worksheet.py` and independent verification across all 58 edits):

| Scenario | Joint 401(k) (2 edits) | Single 401(k) (2 edits) | Other 54 edits | Exceeds $15? |
| --- | --- | --- | --- | --- |
| Opelika = gross, Tuskegee = both uncertain, other = uncertain (118 bands) | +$2.8182 to +$8.3556 | +$0.6307 to +$2.9835 | −$2.1818 to +$4.3242 | No |
| Opelika = gross, Tuskegee = gross, other = uncertain (92 bands) | +$2.8182 to +$6.9838 | +$0.6307 to +$2.4006 | −$2.1818 to +$3.9511 | No |
| Opelika = gross, Tuskegee = §125 only, other = uncertain (112 bands) | +$3.1912 to +$7.3569 | +$0.7142 to +$2.4841 | −$1.8088 to +$4.3242 | No |
| Opelika = gross, Tuskegee = 401(k) only, other = uncertain (92 bands) | +$3.8169 to +$7.9825 | +$1.1300 to +$2.9000 | −$2.1818 to +$3.9511 | No |
| Opelika = gross, Tuskegee = both exempt, other = uncertain (112 bands) | +$4.1899 to +$8.3556 | +$1.2135 to +$2.9835 | −$1.8088 to +$4.3242 | No |
| Opelika = reopened both, Tuskegee = both uncertain, other = uncertain (144 bands) | +$2.8182 to +$10.2475 | +$0.6307 to +$3.7873 | −$2.1818 to +$4.8387 | No |

All 58 AL edits stay well within the $15 materiality threshold across every plausible reading and
intermediate rounding boundary. The `AL/mfj-two-children/owner/medical-expenses` edit crosses one $5
Form 40 band step (`−$1.5150` to `+$3.4851`), already covered by the existing regression test
`tests/us/p1006/occupational-bases.test.ts`.

## Cached sources and hashes

All relied-on sources are cached in `docs/verification/2026/sources/` and indexed in
[INDEX.md](../sources/INDEX.md):

- [p1006-al-opelika-code.txt](../sources/p1006-al-opelika-code.txt) (`9bb4e5fb...`) — Opelika Code §§14-26 to 14-37 (LOCUS v1.1)
- [p1006-al-opelika-ord-003-25.txt](../sources/p1006-al-opelika-ord-003-25.txt) (`015da2d9...`) — Ordinance No. 003-25 legal notice
- [p4-sc-al-opelika.txt](../sources/p4-sc-al-opelika.txt) (`62ade23b...`) — Opelika Form O-1 quarterly return
- [p1006-al-opelika-reconciliation.txt](../sources/p1006-al-opelika-reconciliation.txt) (`c65dc0a2...`) — Opelika Form O-3 year-end reconciliation
- [p1006-al-opelika-occupation-license.txt](../sources/p1006-al-opelika-occupation-license.txt) (`86c48ece...`) — Opelika Occupation License webpage
- [p1006-al-opelika-instructions.txt](../sources/p1006-al-opelika-instructions.txt) (`e6db9eac...`) — Opelika Business License Instructions
- [p999-al-tuskegee-brochure.txt](../sources/p999-al-tuskegee-brochure.txt) (`5021840f...`) — Tuskegee Business License and Tax Information Brochure
- [p999-al-tuskegee-reporting.txt](../sources/p999-al-tuskegee-reporting.txt) (`b85e5c87...`) — Tuskegee Occupational Tax Report
- [p1006-al-tuskegee-reconciliation.txt](../sources/p1006-al-tuskegee-reconciliation.txt) (`fb70f9bb...`) — Tuskegee Occupational Withholding Tax Reconciliation
- [p1006-al-tuskegee-ordinances.txt](../sources/p1006-al-tuskegee-ordinances.txt) (`94e951d1...`) — Tuskegee ordinance index

[i999]: https://github.com/yuorme/tax-visualizer/issues/999
[op-code]: ../sources/p1006-al-opelika-code.txt
[op-ord]: ../sources/p1006-al-opelika-ord-003-25.txt
[op-o1]: ../sources/p4-sc-al-opelika.txt
[op-o3]: ../sources/p1006-al-opelika-reconciliation.txt
[op-web]: ../sources/p1006-al-opelika-occupation-license.txt
[op-inst]: ../sources/p1006-al-opelika-instructions.txt
[locus]: ../sources/p1006-locus-method.txt
[tu-brochure]: ../sources/p999-al-tuskegee-brochure.txt
[tu-report]: ../sources/p999-al-tuskegee-reporting.txt
[tu-recon]: ../sources/p1006-al-tuskegee-reconciliation.txt
[tu-ord]: ../sources/p1006-al-tuskegee-ordinances.txt
