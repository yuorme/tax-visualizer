"""2026 IL-1040, IA 1040 and MO-1040 annual launch worksheets.

Run after midwest_worksheet.py with its hand CSV as the argument. Inputs are
the four published family descriptions and the independently calculated costs.
"""
import csv
import json
import sys
from decimal import Decimal, ROUND_HALF_UP


def dollar(amount):
    return int(Decimal(str(amount)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


# Wages, taxable pensions, taxable SSA, federal standard and Schedule 1-A,
# federal liability, FICA, and number of taxpayers and seniors.
HOUSEHOLDS = {
    "single-senior-retired": (0, 20000, 3500, 18150, 6000, 0, 0, 1, 1),
    "mfj-senior-retired": (0, 30000, 11100, 35500, 12000, 0, 0, 2, 2),
    "single-senior-working-pension": (100000, 20000, 20400, 18150, 2076, 21439.76, 7650, 1, 1),
    "mfj-senior-working": (55000, 0, 25500, 33850, 6000, 4385, 4207.50, 2, 1),
}


def missouri_tax(income):
    for lower, fixed, rate in ((9436, 263, .047), (8088, 202, .045), (6740, 148, .04),
                               (5392, 101, .035), (4044, 61, .03), (2696, 27, .025),
                               (1348, 0, .02)):
        if income > lower:
            return dollar(fixed + (income - lower) * rate)
    return 0


def senior_totals(hand):
    totals = {}
    for row in hand:
        state, profile, tenure = (row[key] for key in ("state", "profile", "tenure"))
        if state not in ("IA", "IL", "MO") or profile not in HOUSEHOLDS:
            continue
        wage, pension, ss, standard, enhanced, federal, fica, people, seniors = HOUSEHOLDS[profile]
        bill = float(row["property"])
        if state == "IA":
            state_tax = max(0, dollar(max(0, wage - standard - enhanced) * .038) - people * 40 - seniors * 20)
        elif state == "IL":
            tax = dollar(max(0, wage - 2925 * people - 1000 * seniors) * .0495)
            state_tax = max(0, tax - dollar(bill * .05))
        else:
            # Each retired spouse has at least $6,000 of qualifying private pension.
            private = max(0, min(pension, 6000 * people) - max(0, wage + pension - (32000 if people == 2 else 25000)))
            agi = wage + pension + ss
            fed_share = next((rate for ceiling, rate in ((25000, .35), (50000, .25), (100000, .15), (125000, .05))
                              if agi <= ceiling), 0)
            combined = max(0, agi - ss - private - standard - dollar(federal * fed_share))
            if people == 1 or not combined:
                state_tax = missouri_tax(combined)
            else:
                # Working couple: the first spouse has $25,500 of MO AGI, the second $55,000.
                share = dollar(100 * ss / agi)
                state_tax = missouri_tax(dollar(combined * share / 100)) + missouri_tax(dollar(combined * (100-share) / 100))
        costs = sum(float(row[key]) for key in ("sales", "federal_gasoline", "state_gasoline",
                                                "default-city-income", "default-county-income"))
        total = round(federal + fica + state_tax + costs + bill, 2)
        totals.setdefault(state, {}).setdefault(profile, {})[tenure] = {"state": state_tax, "total": total}
    assert sum(len(tenures) for cases in totals.values() for tenures in cases.values()) == 24
    # Supplemental blindness and January 1 worksheets in p813.md.
    totals["boundaries"] = {}
    for state, blind_tax, joint_tax, joint_fed in (
            ("IL", dollar((50000 - 2925 - 1000) * .0495), dollar((90000 - 5850 - 1000) * .0495) - 100, 4061),
            ("IA", dollar(31850 * .038) - 60, dollar(40524 * .038) - 120, 4367),
            ("MO", missouri_tax(30956), missouri_tax(40465), 4331)):
        totals["boundaries"][state] = {
            "blind": {"state": blind_tax, "total": 3577 + 3825 + blind_tax},
            "joint": {"state": joint_tax, "total": joint_fed + 6885 + joint_tax + 2000},
        }
    # IA 41-145 compares line 4 and line 5 before the joint personal and age credits.
    alternate = min(dollar((36500 - 32000) * Decimal(".043")), dollar((36500 - 26000) * Decimal(".038")))
    totals["boundaries"]["IA"]["alternate"] = {"line5": alternate, "jointTax": alternate - 80 - 20}
    # MO-A Part 1 removes military retirement before the MO-1040 line 12 percentage lookup.
    deduction = dollar(14067 * .15)
    taxable = 110000 - 20000 - 18150 - deduction
    totals["boundaries"]["MO"]["military"] = {
        "federalDeduction": deduction, "taxable": taxable, "state": missouri_tax(taxable),
    }
    return totals


if __name__ == "__main__":
    with open(sys.argv[1], newline="") as sheet:
        print(json.dumps(senior_totals(csv.DictReader(sheet)), indent=2))
