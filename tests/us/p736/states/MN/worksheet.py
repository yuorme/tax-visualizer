"""2026 Minnesota M1, M1MA, M1M and M1RENT for the five exceptions and two editor profiles."""
import csv
import json
import sys
from functools import cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[4] / "scripts/us/acceptance"), str(HERE.parents[1])]
from worksheet import KEY, common, numeric_row, source
from midwest_worksheet import FUEL, midwest_rows, whole


@cache
def rows(file, columns):
    result = []
    for line in source(file).splitlines():
        cells = line.replace(",", "").replace("$", "").split()
        if len(cells) == columns and all(c.isdecimal() for c in cells):
            result.append(tuple(map(int, cells)))
    return result


def marriage(lesser, taxable):
    if lesser < 31_000 or taxable < 49_000:
        return 0
    # M1MA page 3. Column 1 begins at $49,000, column 2 at $59,000.
    assert lesser < 125_000 and taxable < 199_000
    column = (taxable - 49_000) // 10_000
    return next(credits[column] for low, high, *credits in rows("p4-mw-mn-marriage.txt", 17)
                if low <= lesser < high)


def renter_credit(income, rent):
    if not rent or income >= 79_330:
        return 0
    tax = whole(rent * .17)
    if tax < 2_500:
        # MI-home columns have $2,489 of rent tax. Use the last printed band.
        assert 2_475 <= tax < 2_500
        table = source("p4-mw-r1-mn-renter-instructions.txt").split("2,475 2,500 and up")[1]
        for line in table.splitlines():
            cells = line.replace(",", "").split()
            if len(cells) in (12, 13) and cells[0].isdigit() and cells[1].isdigit() and int(cells[0]) <= income < int(cells[1]):
                return int(cells[11])
        raise ValueError(income)
    table = source("p4-mw-r1-mn-renter-instructions.txt").split("Step 3 Step 6 Step 8\n")[1]
    for line in table.splitlines():
        low, high, rate, share, cap = line.replace(",", "").split()
        if int(low) <= income < int(high):
            return min(int(cap), whole((tax - whole(income * float(rate))) * float(share)))
    raise ValueError(income)


def high_owner(agi, bill, gifts, interest, joint):
    # M1SA lines 27–29 and M1 line 5, only for the two high owner profiles.
    reduction = whole(.03 * min(93_400, agi - 244_400)) + whole(.10 * max(0, agi - 337_800))
    deduction = whole(bill) + gifts - whole(agi * .01) + interest - reduction
    taxable = agi - deduction
    if not joint:
        return whole(14_315.27 + (taxable - 203_150) * .0985)
    taxable -= 10_600 - whole(10_600 * .02 * 31)
    basic = whole(23_789.82 + (taxable - 337_930) * .0985)
    # M1MA Part 2 assigns the lesser earner half the joint standard deduction.
    a = 170_000 - 15_300
    b = taxable - a
    assert 109_430 < a < 203_150 < b
    separate = whole(6_958.25 + (a - 109_430) * .0785) + whole(14_315.27 + (b - 203_150) * .0985)
    return basic - min(1_894, max(0, basic - separate))


def m1(wages, children, rent, bill, gifts, interest, medical):
    joint = len(wages) == 2
    agi = sum(wages)
    assert agi <= 337_800 and children == (2 if joint else 0)
    # M1CWFC lines 3–14 and M1CD ceiling for the only paid-care return.
    assert whole(max(0, agi - (38_770 if joint else 32_680)) * (.12 if children else .09)) >= 388 + 1_800 * children
    limitation = whole(max(0, agi - 244_400) * .03)
    standard = (30_600 if joint else 15_300) - limitation
    charity = max(0, gifts - whole(agi * .01))
    subtraction = whole(max(0, charity - 500) / 2)
    itemized = whole(bill) + interest + charity + max(0, medical - whole(agi * .10))
    itemized -= min(limitation, whole(itemized * .80))
    taxable = agi - max(standard + subtraction, itemized) - children * 5_300
    if taxable < 90_000:
        basic = next(taxes[int(joint)] for low, high, *taxes in rows("p4-mw-mn-book.txt", 6)
                     if low <= taxable < high)
    else:
        assert not joint and taxable > 203_150
        basic = whole(14_315.27 + (taxable - 203_150) * .0985)
    credit = marriage(min(wages), taxable) if joint else 0
    renter = renter_credit(agi - (14_310 if children else 0), rent)
    return {"mn-taxable": taxable, "mn-basic": basic, "mn-marriage": credit,
            "mn-renter-credit": renter, "mn-standard-limited": standard,
            "mn-itemized-limited": itemized, "mn-charity-subtraction": subtraction,
            "review-mn-net": basic - credit - renter}


def calculate(row, quantities, cells):
    base, = midwest_rows([json.dumps({**row, "homesteadReceipt": False})])
    result = {k: float(v) for k, v in base.items() if k not in KEY}
    if row["profile"] not in ("mfj-two-children", "mfj-child-care") and (
            row["profile"], row["tenure"]) != ("single-high-itemizing", "renter"):
        return result
    unit = row["filingUnit"]
    wages = [g - h - k for g, _, h, k in quantities["workers"]]
    if unit.get("dependentCare"):
        assert sum(wages) >= 89_610
    rent = quantities["rent"] if row["tenure"] == "renter" else 0
    result.update(m1(wages, len(unit["dependents"]), rent, result["property"],
                     row["charity"], row["mortgageInterest"], row["medical"]))
    return result


if __name__ == "__main__":
    changes = []
    for row in map(json.loads, sys.stdin):
        if row["state"] == "MN":
            assert not row["homesteadReceipt"]
            cells, quantities = common(row, FUEL["MN"])
            result = calculate(row, quantities, cells)
            if "review-mn-net" in result:
                changes.append(numeric_row(row, result))
    assert len(changes) == 5
    writer = csv.DictWriter(sys.stdout, changes[0], lineterminator="\n")
    writer.writeheader()
    writer.writerows(changes)
