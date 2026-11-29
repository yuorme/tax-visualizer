"""Independent Decimal oracle for NL's 2022/2023 calendar payments to families with children.

Run from any directory. Default verifies the additive fixture; --write creates it without overwriting.
No engine code or application YAML is read. All constants below are transcribed from cached legislation:
2019/sources/196-nl-supplement-original.txt (NLR 32/16, s. 3),
2019/sources/196-nl-supplement-act-2016.txt (2016 c. 18, s. 34(3), (10)-(12)),
2022/sources/rule-nl-supplement-2022.txt (NLR 26/22, ss. 1-2), and
2022/sources/rule-nl-supplement-2023.txt (NLR 34/23, ss. 1-2).
Dates and the prior-assessment-year age proxy follow 196-history/NL.md's calendar decision.
"""

import argparse
import json
from decimal import Decimal, ROUND_FLOOR, ROUND_HALF_UP
from pathlib import Path

D = Decimal
CENT = D(".01")
ZERO = D(0)
# senior maximum, ordinary base, extra cap, extra rate, spouse amount, child amount
SCHEDULES = {
    2021: (1313, 220, 230, ".046", 60, 200),
    2022: (1444, 242, 253, ".0506", 66, 220),
    2023: (1516, 254, 266, ".0532", 69, 231),
}
ROOT = Path(__file__).resolve().parents[3]
FIXTURE = ROOT / "tests/golden/features/senior-supplements-history/nl-children.json"


def ordinary(schedule, income, couple, kids):
    _, base, cap, rate, spouse, child = schedule
    phase_in = min(D(cap), D(rate) * max(ZERO, income - 15000))
    phase_out = D(".09") * max(ZERO, income - 40000)
    return max(ZERO, D(base + (spouse if couple else 0) + child * kids) + phase_in - phase_out)


def case(year, ages, kids, income, label):
    couple = len(ages) == 2
    calendar = ZERO
    for half, schedule in enumerate((SCHEDULES[year - 1], SCHEDULES[year])):
        age = 66 if half == 0 else 65
        senior = (
            max(ZERO, D(schedule[0]) - D(".1166") * max(ZERO, income - 29402))
            if any(a >= age for a in ages) else ZERO
        )
        annual = ordinary(schedule, income, couple, kids) + senior
        # s. 34(10)-(12): quarterly awards below $10 were paid entirely in their July.
        # For January/April that July precedes this calendar year; for July/October it is inside it.
        if annual / 4 < 10:
            calendar += annual if half == 1 else ZERO
        else:
            calendar += annual / 2
    legacy = ordinary(SCHEDULES[year], income, couple, kids)
    correction = (calendar - legacy).quantize(CENT, rounding=ROUND_HALF_UP)
    return {
        "id": f"{year}-NL-children-{'-'.join(map(str, ages))}-{kids}-{label}-{income}",
        "year": year,
        "code": "NL",
        "ages": ages,
        "income": float(income),
        "couple": couple,
        "kids": kids,
        "liabilities": [],
        "expected": float(correction),
        # The existing ordinary credit is unrounded; only the calendar correction rounds to cents.
        "expectedOrdinary": float(legacy),
        "expectedTotal": float(legacy + correction),
    }


def generate():
    cases = []
    for year in (2022, 2023):
        for ages in ([66], [65], [66, 64], [66, 66], [65, 64]):
            for kids in (1, 2):
                cases.append(case(year, ages, kids, D(35000), "ordinary"))
                for half, schedule in enumerate((SCHEDULES[year - 1], SCHEDULES[year])):
                    maximum, base, extra, _, spouse, child = schedule
                    full = base + extra + (spouse if len(ages) == 2 else 0) + child * kids
                    # At these incomes the senior component is zero and the extra term is saturated.
                    # Annual combined $40 is exactly a quarterly $10: strict '<', not '<='.
                    cutoff = D(40000) + D(full - 40) / D(".09")
                    lower_cent = cutoff.quantize(CENT, rounding=ROUND_FLOOR)
                    assert D(maximum) - D(".1166") * (lower_cent - CENT - 29402) < 0
                    for offset, label in ((-1, "lower-1"), (0, "lower"), (1, "upper")):
                        income = lower_cent + offset * CENT
                        cases.append(case(year, ages, kids, income, f"half{half + 1}-{label}"))
    assert len(cases) == 140
    assert cases[0]["expectedTotal"] == 1408.27
    return {"source": "docs/verification/220-history/nl-children.py", "cases": cases}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    expected = generate()
    if args.write:
        with FIXTURE.open("x") as file:
            json.dump(expected, file, indent=2)
            file.write("\n")
    else:
        assert json.loads(FIXTURE.read_text()) == expected, "NL child fixture differs from independent arithmetic"
    print(f"Verified {len(expected['cases'])} NL child cases (420 expected numeric cells)")
