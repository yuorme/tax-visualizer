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
    # Iowa Code 425.16 / HHS: the 2025 disability claim is on the 100% band.
    ia = totals["boundaries"]["IA"]
    ia["disabledRenter"] = {"award": min(1000, dollar(6000 * .23)), "total": 1147.50 - 397 - 1000}
    ia["september"] = {"eligible": 1838, "ineligible": 1838 + 6500 * .010}

    mo = totals["boundaries"]["MO"]
    ptc = min(1055, dollar(12000 * .20))
    mo["countyBills"] = {"blindOwner": round(250000 * 4786695300 / 581273749900, 2),
                        "beforeFreeze": round(50000 * 8.5679 / 100, 2), "afterFreeze": 2000}
    mo["disabledRenter"] = {"award": ptc, "total": -ptc}
    mo["repaidBenefits"] = {"income": 20000 - 8000, "award": ptc, "total": -ptc}
    taxable_ss = dollar(20400 * 4000 / 24000)
    public = 10000 - taxable_ss
    combined = 100400 - 35500 - dollar(5855 * .05) - 20400 - public
    share = dollar((10000 + taxable_ss) * 100 / 100400)
    chart = sum(missouri_tax(dollar(combined * pct / 100)) for pct in (share, 100 - share))
    mo["jointRepayments"] = {"publicExemption": public, "share": share, "state": chart, "total": chart + 5855 + 5355}
    mo["privatePhaseout"] = {"exemption": 7900 + 6000, "state": missouri_tax(32900 - 7900 - 6000 - 18150)}
    mo["smallPension"] = {"lowTotal": round(1530 + 25.495854 + missouri_tax(1850) - 903, 2),
                          "ordinary": missouri_tax(41340), "fullyExempt": missouri_tax(41240)}
    return totals


if __name__ == "__main__":
    with open(sys.argv[1], newline="") as sheet:
        print(json.dumps(senior_totals(csv.DictReader(sheet)), indent=2))
