# Historical retirement-age employee payroll, issue 239

Coder: Codex Sol (`gpt-6.1-sol`), effort `xhigh`. Class: Normal.

Employee CPP/QPP now accepts the #146 input contract for 2019–2026. This back-fill adds the six
2019–2024 `payroll.employeeRetirement` blocks. The reviewed [CPP research](FED.md) and
[QPP research](QC.md) identify the annual official publications and exact figure locations.
Existing rates, earnings ceilings, exemption and ordinary payroll calculations are unchanged.
The annual source URLs are registered in each federal YAML; no new value is estimated.

## Rules and coverage

CPP uses `cpp-employee-retirement` in every year: pension receipt alone stops nothing, an eligible
election takes effect next month, and the 70th birthday month remains contributory. Both 2024
tiers share that window and prorated exemption/YMPE/YAMPE. Before 2024 there is no second band.

QPP reuses #237's `qpp-no-retirement-stop` through 2023. All adult ages remain compulsory,
including 73, 90 and 120; pension receipt and attempted historical stop elections change no wages.
From 2024 the existing `qpp-employee-retirement` program permits elections and includes the whole
year turning 72, with no contributions in the year turning 73. Optional stops retain full annual
exemption and ceilings; net liability excludes excess estimated monthly withholding once.

The historical program optionally carries `futureElection` rules from the sourced 2024 program.
They validate an election at its original future delivery date, without removing historical wages.
For example, a valid 2025 stop remains `stopped` while viewing 2023; a 2023 stop remains
`ineligible-stop`. Invalid future ages and same-year revocations retain their distinct statuses.
No rule branches on a hard-coded tax year. The shared program without forward metadata retains
its previous behavior. The installed employee rules take precedence for mixed earners as before.

The 2024 R-9 section 9 deemed-age rule permits June delivery for a June 65th birthday, effective
July; May delivery remains too early. January 2024 delivery can take effect in February.
The existing delivery-year floor rejects December 2023 delivery, including a proposed January
2024 effect. Administrative acceptance of that transition remains unresolved in the reviewed
research; this implementation retains that explicit contract limit. It does not claim the
delivery-year gate is equivalent to the statute's effective-date floor. The next-month pension
entitlement case remains outside the current-receipt contract and belongs to #270.

Age-only historical inputs now pass the separate senior-credit validator so that payroll can use
them. The household senior-credit gate also requires the actual data, preserving Quebec’s existing
living-alone credit rather than replacing it with a missing senior pool. Typed retirement receipts
still fail without senior-credit data. Historical age credits, OAS/GIS and typed pension income are
not back-filled. The page's selected-year notices and history
tooltip retain those separate coverage limits. Payroll history now includes 2019–2024 and derives
each row's age from birth year. No layout or controls change.

No new tax or refund term needs registration in `household-tax-terms.ts`: existing employee
contributions, base credits and enhanced deductions carry these amounts. Pension-search keys
already include the complete federal/provincial rules and person inputs, including elections,
birth month and weights; the new forward-rule metadata is therefore included without a key change.

## Golden audit

All existing annual baselines, inputs and tolerances are preserved byte-for-byte, including
`tests/golden/2019.json` through `2024.json`. Each still covers 148 households across 13 provinces.
There are **zero changed existing cases and zero changed existing cells in every province of every year**.
No existing fixture was recaptured. The new independent feature file is
`tests/golden/features/retirement-payroll-history.json`.

| Year | Changed existing cases/cells, all 13 provinces | New ON cases/numeric cells | New QC cases/numeric cells |
| --- | --- | --- | --- |
| 2019 | 0 / 0 | 27 / 270 | 26 / 260 |
| 2020 | 0 / 0 | 27 / 270 | 26 / 260 |
| 2021 | 0 / 0 | 27 / 270 | 26 / 260 |
| 2022 | 0 / 0 | 27 / 270 | 26 / 260 |
| 2023 | 0 / 0 | 27 / 270 | 26 / 260 |
| 2024 | 0 / 0 | 27 / 270 | 29 / 292 |

The new file has 321 cases and 3,212 numeric expected cells, plus 963 array/string assertions.
Expectations come from `tests/retirement-payroll-history-forms.ts`, which imports no production
engine, schema or YAML. Its constants are transcribed from the reviewed final Schedules 8 and
employer-guide tables. The contributory months are selected manually from those rules. Each test
checks the stored expectations and independently repeats the worksheet, including withholding,
net-income propagation and the base-contribution credit difference. Contributions are checked
to four decimals, comfortably within the requested $1 precision. Raw credit differences use a
1e-9 arithmetic tolerance to avoid subtracting independently rounded half-cent values.

Golden ID suffixes cover each applicable year and plan:

- **Age 65, pension alone, default contributions:** `age-64-default`, `age-65-default`,
  `pension-without-election`.
- **Lower election boundary and mid-year birthday:** `64-stop-ineligible`, `65-before-birthday`,
  `65-birthday-stop`.
- **CPP age 70 window and upper election boundary:** `age-69-default`, `age-70-default`,
  `age-71-default`, `70-stop-before-birthday`, `70-stop-birthday`.
- **CPP January/December birthdays and zero-pay eligible months:** `mandatory-birthday-january`,
  `mandatory-birthday-december`, `birthday-zero-pay-eligible-months`.
- **Historical unlimited QPP age and inoperative elections:** `age-72-default`, `age-73-default`,
  `age-90-default`, `unlimited-age-with-stop`, and the election cases.
- **Future election validity without historical effect:** `future-valid-stop`, `future-underage-stop`,
  `future-valid-restart`, `future-invalid-restart`, `future-pre-introduction-stop`.
- **Modern QPP 72/73 and birthday independence:** `72-stop-birthday`, `72-january-birthday`,
  `72-december-birthday`, `73-december-birthday`.
- **January 2024 introduction and deemed-age monthly boundary:** `65-january-birthday-stop`,
  `65-birthday-stop`, `65-before-birthday`, `65-december-birthday-stop`.
- **Prior delivery, December carryover and restart timing:** `january-stop`, `december-stop`,
  `prior-december-stop`, `same-year-restart`, `restart-june`.
- **Both 2024 tiers, actual contributing pay and annual QPP exemption/caps:** `both-tiers-half-year`,
  `annual-exemption-half-year`, `pay-after-stop`.
- **Historical Quebec living-alone credit survives age-only payroll inputs:** `historical-living-alone-preserved`.
- **Enhanced deductions and base credits:** every case's net-income expectations and independent
  credit-difference assertions.

No existing cell combines two changes. New capped 2024 cases combine timing and second-tier
contributions; the independent arithmetic below audits both together rather than treating an
engine snapshot as evidence. Negative controls reject a finite historical QPP stop age, a
one-month-early QPP birthday stop, and halving QPP's annual maxima. Targeted tests also change the
program independently of the selected year. Existing all-province tests preserve ordinary payroll,
independent elections, both spouses, marginal earnings weights and malformed-input failures.

## Independent samples

Before this change the employee-only inputs below threw `UnsupportedRetirementPayrollError`.
They now produce the following annual settled contributions, calculated from the published notes:

- **2019 CPP, turns 70 in June, $100,000 even wages:** six-month ceiling $28,700 and exemption
  $1,750. Base `(28700 - 1750) × 4.95% = 1334.025`; enhanced `26950 × 0.15% = 40.425`.
  Total **$1,374.45**. The first enhancement is not replaced by the later 1% rate.
- **2024 CPP, same age/pay:** six-month YMPE $34,250, YAMPE $36,600 and exemption $1,750.
  Base `32500 × 4.95% = 1608.75`; enhanced `32500 × 1% + 2350 × 4% = 419`.
  Total **$2,027.75**, with both tiers using the same months.
- **2019 QPP, age 90, $100,000 wages and claimed June stop:** full-year base
  `53900 × 5.4% = 2910.60`, enhanced `53900 × 0.15% = 80.85`, total **$2,991.45**.
  By contrast, in 2024 age 90 has no QPP contributions even without an election.
- **2024 QPP, valid June stop, $100,000 even wages:** contributing wages $50,000, annual base
  `46500 × 5.4% = 2511`, enhanced `46500 × 1% = 465`, total **$2,976**.
  Estimated withholding `(50000 - 1750) × 6.4% = 3088`; excess **$112** is excluded once.
- **2024 QPP, same stop with $160,000 wages:** contributing wages $80,000 reach the full maxima:
  base `65000 × 5.4% = 3510`, enhanced `65000 × 1% + 4700 × 4% = 838`, total **$4,348**.
- **2024 QPP, turns 65 in January, January delivery, $60,000 even wages:** one contributing
  month pays $5,000; full exemption leaves $1,500. Base $81 plus enhanced $15 gives **$96**.
  A June birthday with May delivery remains ineligible; June delivery leaves January–June pay.

The added living-alone case independently checks **$289.66**, not zero. [2024 Schedule B][schedule-b],
Part B, lines 16 and 20, gives the $40,925 threshold and $2,069 living-alone amount. At $30,000 net
income, no reduction applies. [2024 TP-1][return], line 377.1, multiplies non-refundable bases by
14%: `2069 × 14% = 289.66`. The cached [2024 guide](../2024/sources/237-qc-tp1-guide.txt),
line 361, treats the living-alone amount separately from age eligibility. Activating payroll age
must preserve this existing credit even while historical age/pension credits remain unmodelled.
The standalone published regression and an all-six-year comparison test reject the lost-credit bug.
These two additional official PDFs were read on 2026-11-28; original-file SHA-256 values:

```text
Schedule B: f25fd2313092863af3346ee26563cd61de91b28870f0b4ca7f496829080e5eed
TP-1:       08bfe65c6703c2ee55af5617a5934fb2ed70c14744c29a3379cc568d66cf7616
```

[schedule-b]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2024-12/TP-1.D.B-V%282024-12%29.pdf
[return]: https://www.revenuquebec.ca/documents/en/formulaires/tp/2024-12/TP-1.D-V%282024-12%29.pdf

## Validation

- `fnm exec --using=26 npm ci`: passed; no dependency or lockfile changes.
- The original commit `29c9d2f` did not pass the aggregate `npm run check`: this note's overlong prose
  line failed Markdown lint. The earlier validation claim was incorrect. Separate checks passed
  5,642 tests, typechecking, build and browser smoke (62 pages, 391 states and 60 contrast scans).
- After rewrapping and confirming `origin/main` is merged, `fnm exec --using=26 npm run check`
  passed in full: Markdown lint, typechecking, 5,642 tests, build and browser smoke (62 pages,
  391 states and 60 contrast scans, desktop/430/375 px in both themes).
- `npm run compare -- origin/main`: passed against `8e8c875c8`, six runs with five steps each,
  with no visible text or control-state differences in the ordinary scenarios.
- `npm run year-diff -- <year>`: passed for every year 2019–2024. The earliest year uses 2020
  as its nearest comparison; the others use the preceding year. Unchanged timing parameters are
  intentional statutory constants. The QPP program replacement occurs only at 2024.
- All existing 2019–2026 annual golden files were independently compared byte-for-byte to HEAD
  and remain unchanged. Final historical targeted checks also passed all 327 assertions/cases.
