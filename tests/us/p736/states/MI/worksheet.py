"""Michigan MI-1040CR replacements and independent MI/MN publication editor replay."""
import csv
import json
import sys
from math import ceil
from pathlib import Path
from runpy import run_path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[4] / "scripts/us/acceptance"), str(HERE.parents[1])]
from worksheet import KEY, common, housing, numeric_row, retirement_receipts, sales_tables
from midwest_worksheet import FUEL, city_rates, michigan_local, midwest_rows, whole


def homestead(resources, taxable_value, bill, rent):
    # MCL 206.520 and .522. All seniors exceed $30,000 and others exceed $6,000.
    assert resources > 6_000
    if not rent and whole(taxable_value) > 169_800:
        return 0
    eligible = whole(.23 * rent if rent else bill)
    regular = min(1_900, whole(.60 * max(0, eligible - whole(.032 * resources))))
    steps = max(0, ceil((resources - 64_100) / 1_000))
    return whole(regular * max(0, 10 - steps) / 10)


def calculate(row, quantities, cells):
    base, = midwest_rows([json.dumps({**row, "heatingClaim": False})])
    result = {k: float(v) for k, v in base.items() if k not in KEY}
    if not row["profile"].endswith("-senior-retired"):
        return result
    assert all(gross == premium == 0 for gross, premium, _, _ in quantities["workers"])
    assert not row["medical"]
    resources = retirement_receipts(row["filingUnit"])
    rent = quantities["rent"] if row["tenure"] == "renter" else 0
    assert rent <= resources * .4  # No alternate senior excess-rent credit.
    result.update({"mi-resources": resources, "mi-premiums": 0,
                   "review-mi-refund": homestead(resources, 100_000, result["property"], rent)})
    return result


def edited_total(scenario, cities, population, table_tax, m1):
    state = scenario["home"][-2:]
    unit, hh = scenario["filingUnit"], scenario["household"]
    overrides = scenario.get("homeOverrides", {})
    status = unit["filingStatus"]
    joint = status == "married-filing-jointly"
    children = len(unit["dependents"])
    assert children == (2 if joint else 0) and not unit.get("dependentCare")
    cells, q = common({"state": state, "tenure": scenario["tenure"], "filingUnit": unit}, FUEL[state])
    workers = q["workers"]
    gross = sum(w[0] for w in workers)
    wages = [g - h - k for g, _, h, k in workers]
    agi = sum(wages)
    after_tax = sum(p - h for _, p, h, _ in workers)
    ordinary, annual_rent, median = housing(state)
    value = hh.get("homeValue", median)
    bill = rent = 0
    if scenario["tenure"] == "owner":
        bill = overrides.get("annualPropertyBill", ordinary * value / median)
    else:
        rent = hh.get("monthlyQualifyingRent", annual_rent / 12) * hh.get("qualifyingRentMonths", 12)
    gifts = hh.get("annualCharitableGifts", 0)
    medical = hh.get("annualUnreimbursedMedical", 0) + after_tax
    interest = hh.get("annualMortgageInterest", 0)
    credit = 0
    if state == "MI":
        city = michigan_local(unit, agi, cities, population)
        credit = homestead(agi - after_tax, value / 2, bill, rent)
        state_tax = whole((agi - 5_900 * (len(workers) + children)) * 425 / 10_000)
        leave = 0
    else:
        city = 0
        state_tax = m1(wages, children, rent, bill, gifts, interest, medical)["review-mn-net"]
        leave = sum(min(g, 185_000) * .0044 for g, *_ in workers)
    if "cityEffectivePercentOfGross" in overrides:
        city = gross * overrides["cityEffectivePercentOfGross"] / 100
    local = city + gross * overrides.get("countyEffectivePercentOfGross", 0) / 100
    _, rates = sales_tables()
    spending = hh.get("annualTaxableSpending", cells["sales"] * 100 / rates[state])
    sales = spending * overrides.get("combinedSalesPercent", rates[state]) / 100
    gallons = q["gallons"]
    if "annualMiles" in hh:
        gallons = hh["annualMiles"] * 1.609344 * 9 / 100 / 3.785411784
    fuel = gallons * (.184 + cells["state_gasoline"] / q["gallons"]) * hh.get("litresPer100Km", 9) / 9

    # Form 1040, Schedule A, 8880 and 8812. Both profiles exceed the EITC ceiling.
    assert (70_244 if joint else 19_540) < agi <= gross < 184_500
    standard = (32_200 if joint else 16_100) + min(gifts, 2_000 if joint else 1_000)
    salt = bill + max(sales, state_tax + local + leave)
    itemized = salt + interest + max(0, medical - .075 * agi) + max(0, gifts - .005 * agi)
    basic = table_tax(agi - max(standard, itemized), status)
    saver = sum(min(k, 2_000) for _, _, _, k in workers) * .10 if joint and agi <= 80_500 else 0
    unused = max(0, 2_200 * children - (basic - saver))
    federal = max(0, basic - saver - 2_200 * children) - min(unused, 1_700 * children, .15 * (agi - 2_500))
    fica = sum((g - h) * .0765 for g, _, h, _ in workers)
    return federal + state_tax - credit + fica + leave + local + sales + bill + fuel


def column_change(row, home, mn):
    """Reprice only the terms that can move when the home changes."""
    state, unit = row["state"], row["filingUnit"]
    cells, q = common({**row, "state": home}, FUEL[state])
    _, rates = sales_tables()
    sales = cells["sales"] * rates[state] / rates[home]
    bill = rent = 0
    if row["tenure"] == "owner":
        # The senior parcel stays in the destination, so its bill cancels.
        if not row.get("seniorResidence"):
            amount, _, value = housing(state)
            bill = amount * q["valuation"] / value
    else:
        rent = q["rent"]
    total = sales + cells["federal_gasoline"] + cells["state_gasoline"] + bill
    wages = sum(g - h - k for g, _, h, k in q["workers"])
    if state == "MI":
        resources = wages + retirement_receipts(unit)
        if row.get("seniorResidence"):
            assert rent <= resources * .4
        total -= homestead(resources, q["valuation"] / 2, bill, rent)
    elif rent:
        agi = wages + sum(a.get("annualQualifyingPension", 0) + a.get("socialSecurityBenefits", {}).get("taxable", 0)
                          for a in unit["adults"])
        adjusted = agi - (0, 7_420, 14_310)[len(unit["dependents"])] - (5_300 if row.get("seniorResidence") else 0)
        total -= mn["renter_credit"](adjusted, rent)
    if bill and row["mortgageInterest"]:
        # Both high owners elect Schedule A income taxes and remain in the
        # same marginal bracket. Only MN changes the payment as the bill moves.
        joint = len(unit["adults"]) == 2
        payment = 0
        if state == "MN":
            payment = mn["high_owner"](wages, bill, row["charity"], row["mortgageInterest"], joint)
            total += payment
        total -= (.24 if joint else .32) * (bill + payment)
    return total


if __name__ == "__main__":
    if sys.argv[1:] == ["--columns"]:
        mn = run_path(str(HERE.parent / "MN/worksheet.py"))
        for row in map(json.loads, sys.stdin):
            state = row["state"]
            home = {"MI": "ME", "MN": "MI"}[state]
            change = column_change(row, home, mn) - column_change(row, state, mn)
            print("/".join(row[k] for k in KEY), f"{change:.4f}")
    elif sys.argv[1:] == ["--edits"]:
        cities, population, _ = city_rates()
        table_tax = run_path(str(HERE.parent / "AZ/worksheet.py"))["table_tax"]
        m1 = run_path(str(HERE.parent / "MN/worksheet.py"))["m1"]
        for entry in map(json.loads, sys.stdin):
            total = edited_total(entry["scenario"], cities, population, table_tax, m1)
            print(entry["id"], f"{total:.4f}")
    else:
        changes = []
        for row in map(json.loads, sys.stdin):
            if row["state"] == "MI" and row["profile"].endswith("-senior-retired"):
                assert not row["heatingClaim"]
                cells, quantities = common(row, FUEL["MI"])
                changes.append(numeric_row(row, calculate(row, quantities, cells)))
        assert len(changes) == 4
        writer = csv.DictWriter(sys.stdout, changes[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(changes)
