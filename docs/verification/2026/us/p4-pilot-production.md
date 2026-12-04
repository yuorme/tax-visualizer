# First US production year

For [#414](https://github.com/yuorme/tax-visualizer/issues/414), the integration branch merged the reviewed
pilot commit `d91273f3` into `afa9fc09` without conflicts. The [pilot manifest][manifest] pins the regional
inputs and extracts. The federal data, 117 source records, collector tests and reference values came across intact.

`loadYear(2026)` reads the federal and regional YAML, resolves credit parameters by jurisdiction and program ID,
and validates the assembled year and its source references. The result goes directly to `calculateHousehold`.
The year includes California, Texas and New York. The P8b tests retain fixtures for other states.

## New York credit fields

With the original pilot files, both households matched in CA and TX. NY reported missing refundability for the
owner and a missing child age bound for the renting family. The [P6c manifest][p6c] identifies five fields
added after the regional file was pinned. The loader adds these from `credit-parameters/NY.yaml` and rejects
an unknown or ambiguous credit program or an attempt to replace an existing parameter.

- IT-213 uses the under-four and under-17 age limits. For 2026 the awards are $1,000 and $500 respectively.
  The original NY file already supplies both awards. [New York child credit][child]
- IT-214 line 7 selects Table A at age 65, including for a claimed dependent. Line 20 and the payment instructions
  establish refundability. At $18,000 of qualifying income the Table A award is $150 and the Table B award is $50.
  All seven Table A rows and the age threshold retain P6c's estimated 2025 carry-forward. [2025 IT-214][property]

## Household verification

Both shared P8b scenarios run with the production federal data and all three production columns. The assertions
cover every ledger line, the preliminary payment, both taxable incomes, the deduction elections, the tax total,
ranking eligibility and the separate health premium. The table shows annual tax in USD rounded for display.
The tests use the original precision and tolerance. [Locked households][cases] · [Independent calculations][p8b]

| Household | CA | TX | NY |
| --- | ---: | ---: | ---: |
| NY owner | 28,446.34 | 25,696.37 | 29,659.92 |
| TX renting family | 15,957.80 | 13,477.00 | 18,724.66 |

The two negative NY cases still exercise the unsupplemented collector input. Production credit sets are also
checked against the reviewed P6c projection, including Table A rows outside the two household examples.
The pilot retains the [collector's estimates and publication limits][pilot].

[manifest]: ../../../../tests/us/p4-fed/pilot/imports.json
[p6c]: ../../../../tests/us/p6c/inputs/imports.json
[child]: https://www.tax.ny.gov/pit/credits/empire_state_child_credit.htm
[property]: https://www.tax.ny.gov/pdf/2025/inc/it214_2025_fill_in.pdf
[cases]: ../../../../tests/us/p8b/households.json
[p8b]: p8b.md
[pilot]: p4-pilot.md
