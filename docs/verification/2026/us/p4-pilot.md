# P4 pilot: pinned 2026 federal, CA, TX and NY inputs

Issue [#414](https://github.com/yuorme/tax-visualizer/issues/414), tax year **2026 only**.
Data-collector dispatch: Codex Sol (`gpt-6.1-sol`), effort `xhigh`, class Data.
Branch `us/p4-pilot` starts at federal PR [#446](https://github.com/yuorme/tax-visualizer/pull/446), `8451363`.
This branch supplies pinned inputs to P5 [#422](https://github.com/yuorme/tax-visualizer/issues/422),
P7 [#427](https://github.com/yuorme/tax-visualizer/issues/427) and
P8a [#428](https://github.com/yuorme/tax-visualizer/issues/428). No pilot PR is opened.

## Provenance and files

| Pilot | Approved branch | Source commit | Production file |
| --- | --- | --- | --- |
| CA | `feat/419-us-data-west` | `bcc261f78f2a4c9ac14ec4e4df7a9e34c5e0d4b4` | `data/us/2026/west/CA.yaml` |
| TX | `feat/418-us-data-south-central` | `89bcccffca9837c80d18a55f3b03a8ae8230ddb5` | `data/us/2026/south-central/TX.yaml` |
| NY | `feat/415-us-data-northeast` | `b1733b40d325f2fa014f07a9046c434ed817e248` | `data/us/2026/northeast/NY.yaml` |

The three production files, eleven derivation packets, three original verification notes and all required
publisher extracts are copied byte-for-byte from these heads. No other jurisdiction YAML is imported. The original
regional notes retain their broader regional context; only their CA, TX and NY portions describe this assembly.
All 35 federal sources remain unchanged. Add 29 CA, 14 TX and 39 NY source entries to
`data/us/2026/sources.yaml`, preserving IDs and metadata: **117 total**, with no collisions or unresolved sources.

The complete imported file list, SHA-256 pins, source-to-extract mappings, approved full commits and reference
selection provenance are in [imports.json](../../../../tests/us/p4-fed/pilot/imports.json). In addition to the
production files and that manifest, downstream authors have:

- `data/us/2026/federal.yaml` and `data/us/2026/sources.yaml`.
- `tests/us/p4-w/inputs/CA-{housing,driving,irs,local-income}.json`.
- `tests/us/p4-sc/packets/TX-{housing,driving,spending}.json`.
- `tests/us/p4-ne/packets/NY-{housing,driving,irs-spending,local-income}.json`.
- `tests/us/p4-fed/pilot/{CA,TX,NY}-references.json` and `NY-schedule-references.json`, selected from the
  approved regional references without changing any expectations or introducing other states' cases.
- `docs/verification/2026/us/p4-{fed,w,sc,ne}.md` and this note.
- 74 added source extracts under `docs/verification/2026/sources/p4-{w,sc,ne}-*.txt`, plus four unchanged
  shared `p3a-{irs-2025,fhwa-vm2-2024,fhwa-vm4-2024,fhwa-drivers-2024}.txt` extracts already on the federal base.
- `tests/reference/us/2026.test.ts`, `tests/us/p4-fed/pilot-parameters.ts` and `tests/us/p4-fed/pilot.test.ts`.
  The existing federal parameter helper, tests, source pins and independent worksheets remain available.

The production `loadYear(2026)` reads exactly CA/NY/TX together with the real federal file and merged source index.
It requires no synthetic federal fixture, schema change or regional test registry. Engine issues copy the input
files they exercise from the pinned commit, preserve their year/region layout, record the source commit and paths,
and call the production loader with the fixture root as specified by the P4 pilot plan.

## Independent references and carried estimates

The reference suite checks each supported filing status against the publishers: CA **13.3%**, including its 1%
behavioral-health surcharge on top of the 12.3% ordinary schedule; TX **0%**, explicitly verified by Texas.gov and
the Comptroller; NY **10.9%**, from 2026 IT-2105-I. These are state wage rates before federal tax, employee payroll,
local taxes and credits. CA's surcharge is additive; alternative minimum tax is not an additive top rate.

The approved CA Smith joint example remains $4,590 tax on $125,000 taxable income. TX's $75,000 single and
$200,000 joint zero cases remain independent applications of published zero, not publisher return examples.
NY retains 54 independently calculated schedule-boundary cases and both official PFL weekly examples:
$519 wages gives $2.24; $1,000 gives $4.32. The NYC/Yonkers local packet retains its $75,000 gross benchmark,
$1,672 Section 125 premium, $65,328 taxable income, $3,363 NY tax, $2,201 NYC net tax and $563 Yonkers tax.
Its 62 counties reconcile to 20,002,427 residents; NYC has 8,584,629 and Yonkers 212,603. The weighted local
percentage is `100 × (8584629 × 2201 + 212603 × 563) / (20002427 × 75000)`, entirely city, with untaxed residents
retained. CA's zero local packet retains the reviewed statutory-continuation caveat.

All approved estimates and coverage assumptions carry unchanged. In particular, CA still projects unpublished
indexed values and its CalEITC table; NY retains the estimated below-$65,000 schedule fallback and 2025 itemized,
household and property-credit rules. ACS 2025, IRS 2025 and FHWA 2024 defaults remain proxies, weighted local sales
and local-income defaults remain estimates, and narrow eligibility/unused credits keep their launch assumptions.
TX's employee-payroll zero retains its derived/estimated evidence. Nothing is relabelled as a final 2026 value.
The regional notes and source records contain the detailed derivations and publication gaps; this assembly
creates no new numerical estimate and does not activate an engine formula or publication gate.

## Carried federal review finding

Both retained dependent-care descriptions now require full-time enrollment at an educational organization during
at least five calendar months under [26 USC 21(e)(7)](https://uscode.house.gov/us/usc/119-134/t26/s21/). For an
incapable spouse, sections 21(d)(2) and 21(b)(1)(C) require a shared principal residence for more than half the
tax year. [Section 129(b)(2)](https://uscode.house.gov/us/usc/119-134/t26/s129/) imports the same rule for the FSA
exclusion. The existing federal pinned extracts already contain these provisions; no source is replaced.
The reference test protects both conditions independently in both programs and asserts `modelled: false`.

## Validation

Pilot tests use the real production loader, verify every imported file hash and source URL, and reproduce all
eleven packets with the unchanged derivation functions and their original source hashes. The CA local comparison
retains the approved continuation caveat while checking every derived value, population and levy. The new
reference checks and publisher/independent examples are additive; no existing golden, assertion or tolerance changes.
All 40 focused federal/pilot tests pass. Six deliberate mutations in an isolated temporary copy were rejected:
four instead of five student months, an inclusive half-year residence boundary, and `modelled: true`, independently
for both retained care programs. No production input was changed by this experiment.

`fnm exec --using=26 npm ci` and `fnm exec --using=26 npm run check` passed: lint, typecheck, all **12,872 tests**,
build, browser inventory and smoke (**321 states**, 28 contrast scans, four full axe scans). The final source-head
audit compared all 99 imported file records byte-for-byte, all 82 regional registry entries and all four selected
reference subsets against their approved commits; all 35 original federal registry entries remain identical.
No source, script, schema, contract, engine or existing golden file changed.
`fnm exec --using=26 npm run year-diff -- 2026 --data data/us` reports `no other year to compare 2026 with`
(expected exit 1): 2026 remains the only supported US year, so there is no cross-year report to interpret.
