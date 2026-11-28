# #238 research: Newfoundland and Labrador child care amount, 2019–2024

Research only, 2026-11-28. Role: data-collector. Class: Data. Writer: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
No application data, engine code, tests or goldens change in this pass.

## Result and implementation decision

The credit existed in **all six years, 2019–2024**. For a household resident in the compared province, every
year uses the same calculation as 2025: each adult's federal child care deduction on line 21400 becomes their
NL428 line 58320 credit base, multiplied by **8.7%**. It is non-refundable and belongs to the federal claimant.
The annual forms and guides supporting each year are identified below; none of these years is an absent program.

There is one historical **eligibility** difference: the legislation added an express requirement to reside in NL
on the last day of the taxation year **from January 1, 2020**. The 2019 credit did not have that restriction.
Do not describe the legal rules for all filers as identical across these years. See the statutory boundary below.

For #238's ordinary resident household calculations, activate the existing `nl-childcare` program in all six
years with the blocks below. Its empty `params` is sufficient: the rate already comes from each year's first
provincial bracket, and the claim comes from that year's federal deduction calculation. No new program id is
needed within that resident scope. Broader non-resident coverage would need a distinct eligibility rule shape;
the existing empty parameter object cannot express the 2020 boundary.

## Every value the 2025 NL implementation reads

The starting structure is [2025 NL.yaml](../../../data/years/2025/provinces/NL.yaml). The schema accepts
`nl-childcare` with an empty object. [The credit calculation](../../../src/engine/childcare-credits.ts) reads the
name, program and first bracket rate, and uses the federal per-adult claims.
[Personal tax](../../../src/engine/personal.ts) applies each person's claim at that same rate inside the ordinary
non-refundable credit calculation.

| Input or rule | Value for each year 2019–2024 | Effective period and authority |
| --- | --- | --- |
| `childcareCredit.name` | `Newfoundland and Labrador child care amount` | Display label carried from 2025; each annual NL428 calls line 58320 the child care amount. |
| `childcareCredit.program` | `nl-childcare` | Internal identifier for the resident calculation; not a published numeric parameter. |
| `childcareCredit.params` | `{}` | Exact 2025 key structure; no NL-specific annual cap, income threshold or rate table is read here. |
| `brackets[0][1]` | `0.087` | Full calendar tax year in each row below; expressly printed as the non-refundable credit rate on NL428. Already correct in all six existing YAML files. |
| Credit base, per adult | The amount actually claimed on that adult's federal line 21400 | Full tax year; NL428 2019 directly identifies the source line, and the 2020–2024 guides expressly require equality. |
| Refundability and ordering | Non-refundable; included in ordinary provincial credits, before dividend credits and the low-income reduction | Each annual NL428's non-refundable-credit section and subsequent tax calculation; see form locations below. |
| Claimant/transfer | Same federal claimant; no separate NL election or direct transfer of unused childcare credit to a spouse | Federal-line equality plus each year's NL(S2), page 1, lines 1–5: the transferable pool contains age, pension, disability, tuition and education amounts. |
| Residence condition | 2019: no express last-day NL residence condition in section 17.2. 2020–2024: last-day NL residence required | Original 2011 enactment versus 2019 c26, sections 2 and 4(2), effective January 1, 2020. |

The federal age bands, annual expense limits, earnings cap, supporting-person comparison, equal-income choice
and exceptional claims belong to the **federal** childcare rules. NL imports the resulting claim; it does not
have a second set of those parameters or its own election. This note does not certify the separate federal
2019–2024 back-fill. In particular, do not import the obsolete federal caps printed in a 2011 announcement.

## Year-by-year evidence and dates

PDF page numbers below count the first sheet as page 1. Printed guide page numbers are supplied separately.
Each row covers **January 1 through December 31 of that tax year**, rather than a July–June benefit year.
No mid-year childcare rate or formula change appears in these annual forms or guides.

| Year | Existence, credit base and rate: annual NL428 | Annual 5001-PC guide | Difference from 2025 |
| --- | --- | --- | --- |
| 2019 | [F19], p. 1, line 17 / field 58320: child care amount from federal line 21400. P. 2, lines 35–36: 8.7% conversion. P. 3, lines 53–57: subtraction with a zero floor. | [G19], PDF pp. 1, 3 and 5 (printed pp. 57, 59 and 61), inspected in full: its contents and body omit a separate child care heading. This omission does **not** override the explicit NL428 field. | Same resident calculation, but section 17.2 had no last-day NL residence condition. |
| 2020 | [F20], p. 1, line 25 / field 58320; p. 2, lines 47–48: 8.7%; p. 3, lines 56–60: credit subtraction and zero floor. | [G20], PDF p. 5 (printed p. 41), **Line 58320 – Child care amount**: federal-line equality and last-day NL residence. | Same calculation and residence rule as 2025, effective throughout 2020. |
| 2021 | [F21], p. 1, line 25 / field 58320; p. 2, lines 50–51: 8.7%; p. 3, lines 59–63: credit subtraction and zero floor. | [G21], PDF p. 4 (printed p. 36), **Line 58320 – Child care amount**: federal-line equality and last-day NL residence. | Same as 2025 throughout 2021. New NL479 physical activity credit is a separate program. |
| 2022 | [F22], p. 2, line 33 / field 58320 and lines 57–58: 8.7%; p. 3, lines 66–70: credit subtraction and zero floor. | [G22], PDF p. 4 (printed p. 36), **Line 58320 – Child care amount**: federal-line equality and last-day NL residence. | Same as 2025 throughout 2022. Form line renumbering does not change the formula. |
| 2023 | [F23], p. 2, line 33 / field 58320 and lines 57–58: 8.7%; p. 3, lines 66–70: credit subtraction and zero floor. | [G23], PDF p. 4 (printed p. 4), **Line 58320 – Child care amount**: federal-line equality and last-day NL residence. | Same as 2025 throughout 2023. |
| 2024 | [F24], p. 2, line 33 / field 58320 and lines 57–58: 8.7%; p. 3, lines 66–70: credit subtraction and zero floor. | [G24], PDF p. 4 (printed p. 4), **Line 58320 – Child care amount**: federal-line equality and last-day NL residence. | Same as 2025 throughout 2024. |

For a short quotation establishing the base, [F19] p. 1 says **“amount from line 21400 of your return”**.
Each of [G20], [G21], [G22], [G23] and [G24], in its line 58320 section, says:
**“the amount you claimed on line 21400 of your return.”**
The rate is a figure at the specific NL428 multiplication line listed in the table, not an inferred indexation.

Each year's [NL(S2) schedule](#cached-and-official-sources), page 1, lines 1–5, excludes childcare from the
transferable pool. The deduction still reduces the donor's own tax before the schedule measures unused
transferable amounts: 2019 NL(S2) line 7 includes field 58320; 2020–2021 line 8 imports NL428 line 27;
2022–2024 line 8 imports NL428 line 35. Both imported subtotals include the child care amount. Preserve that
interaction; it is not a transfer of childcare itself.

## Statutory boundary: 2019 versus 2020

[2011 c24, section 1](https://www.assembly.nl.ca/Legislation/sr/Annualstatutes/2011/1124.chp.htm)
([cached enactment](../2019/sources/238-nl-credit-enactment.txt)) added section 17.2. It multiplies the year's
appropriate percentage by the taxpayer's deduction under federal section 63, without a last-day NL residence
condition. Section 3 makes the enactment effective **January 1, 2011**. This establishes that the credit predates
the whole requested range, independently of the 2019 form.

[2019 c26, section 2](https://www.assembly.nl.ca/Legislation/sr/Annualstatutes/2019/1926.chp.htm)
([cached amendment](../2019/sources/238-nl-residency-amendment.txt)) replaces section 17.2 with the same A × B
formula, now limited to **“an individual who was resident in the province on the last day of the taxation year”**.
Section **4(2)** commences that replacement on **January 1, 2020**, despite assent on December 6, 2019.
It does not apply retroactively to the 2019 child care credit and does not create a mid-year 2019 split.

The [current Act](https://www.assembly.nl.ca/legislation/sr/statutes/i01-1.htm)
([cached consolidation](../2019/sources/238-nl-income-tax-act.txt)), section 17.2 and its amendment history,
retains that replacement. The annual 2020–2024 guides independently repeat the residence restriction.
The consolidation is supporting context, not a substitute for the two dated enactments.

**Program decision:** resident household arithmetic can use the existing `nl-childcare` in 2019 as well as
2020–2024. The calculator has no non-resident or multi-jurisdiction allocation input; see the existing
[scope](../../SCOPE.md). If eligibility for those filers is added, use a distinct historical program id
(for example `nl-childcare-pre-2020`) for the older rule, with the required residency/allocation inputs.
This eligibility difference cannot be encoded in the current empty `params`. Do not add a year check to the
existing formula or assert that every non-resident receives an unrestricted full credit in 2019.

## NL479 cross-check

The childcare amount is on **NL428**, not NL479. The existence or absence of an NL479 entry is not the test
for the childcare credit's existence.

| Years | What was inspected | Consequence for childcare |
| --- | --- | --- |
| 2019–2020 | [G19] PDF p. 3 and [G20] PDF p. 3 describe completing NL428; neither guide lists NL479 in its contents or body. The standard year-specific `5001-tc-19e.pdf` and `5001-tc-20e.pdf` paths returned 404 when checked. | No NL479 file was available at those paths. The explicit field 58320 on [F19] and [F20] proves that childcare existed in both years. |
| 2021 | [G21] PDF p. 2 (printed p. 34) announces a new refundable physical activity credit. [N21], p. 1, has physical activity and research and development credits only. | That new refundable program does not introduce or replace the child care amount. |
| 2022 | [N22], p. 1, again has physical activity and research and development credits only; [G22], PDF p. 8 (printed p. 40), excludes deductible childcare from physical activity expenses. | No change to the NL428 childcare formula or claimant. |
| 2023 | [N23], p. 1, has the same two programs; [G23], PDF p. 8 (printed p. 8), excludes deductible childcare. | No change to the NL428 childcare formula or claimant. |
| 2024 | [N24], p. 1, has the same two programs; [G24], PDF p. 8 (printed p. 8), excludes deductible childcare. | No change to the NL428 childcare formula or claimant. |

[G21] through [G24] state in the physical activity section:
**“Amounts deductible as child care expenses are not eligible expenses.”**
This is an interaction with a different credit, not an NL childcare expense cap or a new childcare `program`.

## Ready-to-paste YAML

These preserve the **exact 2025 key structure**. Add the corresponding official form and guide URLs from the
source list to each year's existing `sources` list. Keep that year's existing brackets; all already start at
`0.087`. No additional childcare-specific amount, rate, cap, threshold or `estimated` flag belongs in these blocks.
The **2019 block covers resident households only**; it does not represent the broader historical eligibility.

### 2019 — resident household calculation

```yaml
childcareCredit:
  name: Newfoundland and Labrador child care amount
  program: nl-childcare
  # NL428 line 58320 equals federal line 21400, converted at the first provincial bracket rate.
  params: {}
```

### 2020

```yaml
childcareCredit:
  name: Newfoundland and Labrador child care amount
  program: nl-childcare
  # NL428 line 58320 equals federal line 21400, converted at the first provincial bracket rate.
  params: {}
```

### 2021

```yaml
childcareCredit:
  name: Newfoundland and Labrador child care amount
  program: nl-childcare
  # NL428 line 58320 equals federal line 21400, converted at the first provincial bracket rate.
  params: {}
```

### 2022

```yaml
childcareCredit:
  name: Newfoundland and Labrador child care amount
  program: nl-childcare
  # NL428 line 58320 equals federal line 21400, converted at the first provincial bracket rate.
  params: {}
```

### 2023

```yaml
childcareCredit:
  name: Newfoundland and Labrador child care amount
  program: nl-childcare
  # NL428 line 58320 equals federal line 21400, converted at the first provincial bracket rate.
  params: {}
```

### 2024

```yaml
childcareCredit:
  name: Newfoundland and Labrador child care amount
  program: nl-childcare
  # NL428 line 58320 equals federal line 21400, converted at the first provincial bracket rate.
  params: {}
```

## Continuity, independent arithmetic and remaining scope

2024 [F24] and [G24] match the [cached 2025 NL428](../2025/sources/nl-childcare-credit.txt), p. 2,
field 58320 / line 33 and rate line 57, and the [2025 guide](../2025/sources/nl-childcare-guide.txt),
**Line 58320 – Child care amount**. The credit name, federal-line base, claimant, residence restriction,
8.7% conversion, non-refundable treatment and empty `params` all continue into the existing 2025 YAML.
The first income bracket threshold changes from $43,198 to $44,192; that threshold is not the childcare
conversion rate or a childcare expense cap and requires no extra NL childcare parameter.

Independent arithmetic for future correctness tests: a verified $1,000 line 21400 claim gives a calculated
childcare credit of $1,000 × 0.087 = **$87** in each requested year. In an isolated ordinary-tax case with only
$40 of tax remaining at its application point, only **$40** can apply; the unused $47 is not a refundable
payment or a childcare transfer. These are calculations from the published rule, not engine snapshots or
new data estimates. They do not include the separate savings from the federal/provincial income deduction.

**Estimates:** none. All numeric inputs are directly published; no interpolation, indexation or inferred
continuation is required. All external sources used are official.

**Sourcing limits:** the 2019 guide omits a childcare section, but the 2019 form and dated legislation settle
the rule. No 2019/2020 NL479 PDF was available at the standard paths; this does not leave the childcare rule
unsourced. Federal T778 history and exceptional, emigrant, deceased, bankrupt or multi-jurisdiction returns
are not certified by this NL resident-calculation note. The existing guides' end-of-year definitions and
the Act's sections 22, 24–26 and 31 contain separate special-return rules.

**Open implementation question:** confirm that #238 keeps the current resident household scope. Within that
scope there are no unresolved NL parameter values and no new NL program id. Broader residency support must
preserve the documented January 1, 2020 eligibility boundary.

## Cached and official sources

Existing NL428 caches were reused. All new extracts were created with `npm run fetch-source`; each year's
`sources/INDEX.md` records the official URL, retrieval date and SHA-256. The 2019 directory also stores the
cross-year enactments and current consolidation, explicitly labelled by their actual dates above.

| Year | NL428 cache | Guide cache | Transfer cache | NL479 cache |
| --- | --- | --- | --- | --- |
| 2019 | [F19 cache](../2019/sources/provincial-5001-c.txt) | [G19 cache](../2019/sources/238-nl-guide.txt) | [S19 cache](../2019/sources/238-nl-s2.txt) | See availability finding above |
| 2020 | [F20 cache](../2020/sources/provincial-5001-c.txt) | [G20 cache](../2020/sources/238-nl-guide.txt) | [S20 cache](../2020/sources/238-nl-s2.txt) | See availability finding above |
| 2021 | [F21 cache](../2021/sources/provincial-5001-c.txt) | [G21 cache](../2021/sources/238-nl-guide.txt) | [S21 cache](../2021/sources/238-nl-s2.txt) | [N21 cache](../2021/sources/238-nl-nl479.txt) |
| 2022 | [F22 cache](../2022/sources/provincial-5001-c.txt) | [G22 cache](../2022/sources/238-nl-guide.txt) | [S22 cache](../2022/sources/238-nl-s2.txt) | [N22 cache](../2022/sources/238-nl-nl479.txt) |
| 2023 | [F23 cache](../2023/sources/provincial-5001-c.txt) | [G23 cache](../2023/sources/238-nl-guide.txt) | [S23 cache](../2023/sources/238-nl-s2.txt) | [N23 cache](../2023/sources/238-nl-nl479.txt) |
| 2024 | [F24 cache](../2024/sources/provincial-5001-c.txt) | [G24 cache](../2024/sources/238-nl-guide.txt) | [S24 cache](../2024/sources/238-nl-s2.txt) | [N24 cache](../2024/sources/238-nl-nl479.txt) |

[F19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-19e.pdf
[F20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-20e.pdf
[F21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-21e.pdf
[F22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-22e.pdf
[F23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-23e.pdf?download=1
[F24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-c/5001-c-24e.pdf
[G19]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-19e.pdf
[G20]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-20e.pdf
[G21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-21e.pdf
[G22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-22e.pdf
[G23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-23e.pdf
[G24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pub/5001-pc/5001-pc-24e.pdf
[N21]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-tc/5001-tc-21e.pdf
[N22]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-tc/5001-tc-22e.pdf
[N23]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-tc/5001-tc-23e.pdf
[N24]: https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5001-tc/5001-tc-24e.pdf
