"""Reproduce the original five P1 hand worksheets as JSON on stdout (stdlib only)."""

from __future__ import annotations

import json
from decimal import ROUND_HALF_UP, Decimal as D
from typing import NamedTuple


def dollars(value):
    return D(value).quantize(D("1"), rounding=ROUND_HALF_UP)


def cents(value):
    return D(value).quantize(D(".01"), rounding=ROUND_HALF_UP)


# Same order as the jurisdiction columns in the worksheets.
STATES = ("TX", "CA", "NY")
OWNER_RATES = (
    D(36455740200) / 2927719252700,
    D(54829879700) / 7787652183800,
    D(33388878200) / 2737130199700,
)
NY_LOCAL_RATE = (D(8584629) * 2201 + 212603 * 563) / 20002427 / 75000
FUEL_RATES = (D(".20"), (D(".612") * 181 + D(".634") * 184) / 365 + D(".02"), D(".241774"))


class Worksheet(NamedTuple):
    gross: tuple[int, int]
    covered: tuple[int, int]
    federal: int | D | None
    state_income: tuple[int, int | None, D | None]
    spending: D


def worksheets():
    # IT-2105-I Worksheet 1, lines 3, 4, 7 and 9.
    flat = D(120750) * D(".054")
    schedule = 1174 + (120750 - 27900) * D(".054")
    ny_advanced = dollars(schedule + (flat - schedule) * D(".5830"))
    # Independently read federal, CA and NY return lines. The two EIC cells use the draft IRS table.
    # TX Schedule A heading is 6.25%. The Advanced family supplies actual spending.
    return {
        "basic": Worksheet((49971, 15000), (42500, 15000), 2543,
                           (0, 685 - 316, dollars(1174 + (41450 - 27900) * D(".054"))), D(839) / D(".0625")),
        "advanced": Worksheet((110000, 37800), (107000, 37800), 11600 + 3800 * D(".22"),
                              (0, 4590 - 316, ny_advanced), D(20000)),
        "before": Worksheet((24771, 9499), (17300, 9499), -3,
                            (0, -57, dollars(10749 * D(".039")) - 45), D(624) / D(".0625")),
        "after": Worksheet((24771, 9500), (17300, 9500), -1,
                           (0, -57, dollars(10750 * D(".039")) - 45), D(624) / D(".0625")),
        "cap": Worksheet((185500, 65501), (184500, 65501), None, (0, None, None), D(1502) / D(".0625")),
    }


def ledger(sheet, advanced, column, state):
    miles, efficiency, value = (10000, 8, 350000) if advanced else (27670, 9, 318100)
    gallons = D(miles) * D("1.609344") * efficiency / 100 / D("3.785411784")
    ny_override = advanced and state == "NY"
    sales_rate = (D(".082"), D(".0899"), D(".08") if ny_override else D(".0854"))[column]
    covered = sum(sheet.covered)
    disability = 0
    paid_leave = 0
    if state == "NY":
        disability = sum(min(pay * D(".005"), 52 * D(".60")) for pay in sheet.gross)
        paid_leave = sum(min(pay * D(".00432"), D("411.91")) for pay in sheet.gross)
    elif state == "CA":
        disability = covered * D(".013")
    rows = {
        "federalIncome": sheet.federal,
        "stateIncome": sheet.state_income[column],
        "socialSecurity": sum(min(pay, 184500) for pay in sheet.covered) * D(".062"),
        "medicare": covered * D(".0145"),
        "additionalMedicare": max(0, covered - 250000) * D(".009"),
        "disability": disability,
        "paidLeave": paid_leave,
        "city": sum(sheet.gross) * NY_LOCAL_RATE if state == "NY" and not ny_override else 0,
        "county": 0,
        "sales": sheet.spending * sales_rate,
        "property": 3000 if ny_override else OWNER_RATES[column] * value,
        "federalGas": gallons * D(".184"),
        "stateGas": gallons * FUEL_RATES[column],
    }
    rounded = {key: cents(value) if value is not None else None for key, value in rows.items()}
    rounded["total"] = None if sheet.federal is None else sum(rounded.values())
    return {key: float(value) if value is not None else None for key, value in rounded.items()}


if __name__ == "__main__":
    results = {
        case: {state: ledger(sheet, case == "advanced", i, state) for i, state in enumerate(STATES)}
        for case, sheet in worksheets().items()
    }
    print(json.dumps(results, indent=2))
