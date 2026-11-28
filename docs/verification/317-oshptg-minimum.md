# Ontario senior homeowners' grant: statutory minimum (#317)

Verified 2026-11-28. Rule correction, class **Normal**. Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`.
Model and effort confirmed from this session's turn metadata. No subagents were used.

## Evidence and implementation

The [#310 Ontario research](https://github.com/yuorme/tax-visualizer/blob/cdba42015821d1e78c2e4e4592cff431fd3042b1/docs/verification/310-history/ON.md)
identified the omission in its OSHPTG section. The
[PR #315 review](https://github.com/yuorme/tax-visualizer/pull/315#issuecomment-7245001592)
reproduced a single senior's $49,900 adjusted family net income (AFNI) and $3,000 tax: $3.83 instead of $25.
That research PR remains separate from this implementation; its files were read at the linked commit.

The [Taxation Act, 2007, s.104.1](https://www.ontario.ca/laws/statute/07t11#BK205) supplies the rule:

- Subsection (3): cap eligible property tax at $500, then subtract 3.33% of AFNI above $35,000 single or $45,000 couple.
- Subsection (7): a calculated grant greater than $0.50 but less than $25 becomes $25.
- Subsection (8): a calculated grant of $0.50 or less pays nothing, including a negative calculated amount.

The [cached statutory provision](2026/sources/317-oshptg-statute.txt) reproduces all of s.104.1 from the official
e-Laws document API. Its current consolidation begins July 1, 2026; these minimum provisions retain their 2011
enactment citations and match the historical research. The public page is a JavaScript application shell, so the
cache uses `fetch-source`'s extraction, provenance and index helpers on the API JSON, as in #315.
The cache header discloses that fallback and the omitted sections. Its SHA-256 covers the entire original JSON.

The new data parameter is `minimum: {amount: 25, payableAbove: 0.50}`. Both statutory amounts are sourced in
2026 Ontario YAML and required by the program schema. The handler computes the existing grant, applies the
small-payment exclusion, then raises any payable grant to the data minimum. It preserves the existing age,
ownership and income gates. Comparison happens before cent rounding; the evaluator still rounds credited relief.
The OEPTC handler consumes the resulting grant through its existing overlap calculation.

This repairs the existing program without a new program id or year branch. Only 2026 declares this program in
the current checkout. Coverage remains as stated in `docs/SCOPE.md`: property relief is 2026 only; #232 and #310
track backfill. No scope-document edit or new backfill issue is needed for this correction.

## Independent calculations and golden audit

For the two changed existing cases, the $4,000 tax bill exceeds the $500 cap:

1. Single AFNI $49,999: excess income = $49,999 − $35,000 = $14,999. Reduction = $14,999 × 0.0333 = $499.4667.
   Calculated grant = $500 − $499.4667 = $0.5333. Since $0.50 < $0.5333 < $25, the award is **$25**.
2. Couple AFNI $59,999 ($40,000 + $19,999): excess income = $59,999 − $45,000 = $14,999.
   Reduction = $499.4667; calculated grant = $0.5333; subsection (7) again gives **$25** to the household once.

Both previously asserted $0.5333 for entitlement and nominal remaining relief; the runner rounds the latter
to $0.53. Correct credited relief is $25.00, an increase of $24.47 in each case. For the reported example,
$500 − ($49,900 − $35,000) × 0.0333 = $3.83, raised to $25: **$21.17** more relief.

A throwaway Python script compared parsed golden JSON against the pre-change `HEAD`, matched existing cases
by id and asserted unchanged inputs, ordering, assertions outside OSHPTG and unrelated expected values.
It checked each affected award using independent decimal arithmetic and rejected changes outside Ontario's
minimum-binding phase-out tail. It also verified the only modified golden file was
`tests/golden/features/property-relief-on-qc.json`; no capture command was used.

| Year / province | Existing cases changed | Existing numeric output cells changed | New cases | New numeric outputs |
|---|---:|---:|---:|---:|
| 2026 Ontario | 2 | 4 | 11 | 34 |
| Other years / provinces | 0 | 0 | 0 | 0 |

The four existing cells are entitlement and nominal remaining relief for two cases. The 34 added numeric outputs
comprise 26 entitlement/remaining values and eight OEPTC component values. No existing cell combines two rule
corrections; the only correction is the statutory minimum with its small-payment eligibility condition.
All pre-existing cases, inputs, tolerances and unrelated baselines are preserved.

## Boundary and integration coverage

The 11 new golden cases have independent `calc` explanations; the targeted tests exercise the same public
household calculation and verify the minimum's two values can be changed in program data.

| Rule path | Golden coverage and independent calculation |
|---|---|
| Reported symptom | Single $49,900, tax $3,000: $3.83 becomes $25. |
| Just above the floor | Single $49,264 / couple $59,264: $500 − $14,264 × 0.0333 = $25.0088, unchanged. |
| Just below the floor | Single $49,265 / couple $59,265: $500 − $14,265 × 0.0333 = $24.9755, raised to $25. |
| Exactly the floor | Low-income senior, tax $25: grant remains $25. |
| Small-payment boundary | Low-income tax of $0.49 / $0.50 / $0.51 produces $0 / $0 / $25. |
| Exclusion below the income cutoff | Tax $300, AFNI $43,994: raw $0.4998 pays zero; at $43,993, raw $0.5331 pays $25. |
| Hard income cutoff | Existing single $50,000 / couple $60,000 cases remain zero; targeted tests check above cutoff. |

The low-tax goldens also check how the corrected grant feeds OEPTC. At $0.51 occupancy and low income,
energy = property = $0.51 and raw OEPTC = $1.02. Overlap = $1.02 + $25 − $0.51 − $0.51 = $25;
the final OEPTC is max($0, $1.02 − $25) = $0. At $25 occupancy, raw OEPTC is $50, overlap is $25,
and final OEPTC is $25. These are calculated from the published component and overlap rules, independently
of engine output. They reject capping the minimum back to the tax bill or omitting the grant from overlap.

Targeted tests also preserve zero tax, a negative calculated grant, non-owner status and ineligible age.
The initial targeted run reproduced four failures, including actual $3.83 versus expected $25. After the handler
change, those four tests passed; the fixture run then identified exactly the two independently corrected cases.

Node 26 `npm ci`, `npm run format`, all 110 targeted property-relief tests and the independent golden audit passed.
The first `npm run check` passed lint, typecheck, all 5,657 tests and build. Browser smoke stopped at Chromium
launch because macOS denied its Mach bootstrap registration inside the sandbox. The final full check is rerun
outside the sandbox after this note; the pull request records its result. No UI code or known-failure list changes
are needed for this engine correction.
