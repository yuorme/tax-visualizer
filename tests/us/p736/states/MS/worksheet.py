"""Mississippi 80-105, Schedule A and code 44 for the 2026 launch returns."""
from math import floor

# Standard deduction and line 11 personal exemption, before dependent and age boxes.
STATUS = {"single": (2_300, 6_000), "head-of-household": (3_400, 8_000),
          "married-filing-jointly": (4_600, 12_000)}


def whole(value):
    return floor(value + .5)


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    adults, children = unit["adults"], unit["dependents"]
    workers = quantities["workers"]
    wages = [g - h - k for g, _, h, k in workers]
    # Qualified pensions and taxable Social Security are excluded from MS, not Schedule A line 1.
    agi = sum(wages) + sum(a.get("annualQualifyingPension", 0) + a.get("socialSecurityBenefits", {}).get("taxable", 0)
                           for a in adults)
    senior = sum(a["age"] >= 65 for a in adults)
    if row["tenure"] == "owner" and row.get("seniorResidence"):
        cells["property"] = (25_000 - 7_500) * 80 / 1_000
    status = unit["filingStatus"]
    if status == "head-of-household":
        assert any(c["monthsInHome"] == 12 and c["relationship"] == "child" for c in children)
    standard, personal = STATUS[status]
    exemptions = personal + 1_500 * (len(children) + senior)
    # 80-105 Schedule A lines 2–5. No deduction for state income or in-lieu sales tax.
    medical = row["medical"] + sum(p - h for _, p, h, _ in workers)
    gifts = max(0, min(row["charity"], .60 * agi) - .005 * agi)
    itemized = max(0, medical - .075 * agi) + cells["property"] + row["mortgageInterest"] + gifts
    # Combined filers can allocate the allowance freely. Both earners in these
    # fixtures can use a full zero band. Never split a sole earner's income.
    allowance = exemptions + max(standard, whole(itemized))

    def column(income):
        return whole(max(0, income - 10_000) * 4 / 100)

    if len(wages) == 2 and min(wages) > 0:
        # Line 17 adds two separately rounded columns. Try every whole-dollar
        # allocation leaving both nonnegative (a loss would forfeit a band).
        left, right = wages
        splits = range(max(0, allowance - right), min(left, allowance) + 1)
        tax = min(column(left - part) + column(right - (allowance - part)) for part in splits)
    else:
        tax = column(sum(wages) - allowance)
    credit = 0
    if (care := unit.get("dependentCare")) and agi <= 50_000:
        person, = care["persons"]
        assert agi == 34_529 and person["ageAtCare"] < 13 and not care.get("excludedDependentCareBenefits")
        # Federal line 11, limited by the HoH Tax Table at $10,379 taxable.
        claimed = min(1_038, whole(.40 * min(3_000, person["netExpenses"], *wages)))
        credit = min(tax, whole(claimed / 4))
    return {
        "property": cells["property"],
        "county-income": 0, "city-income": 0, "ms-employee-payroll-zero": 0,
        "ms-common-case-credits": 0, "ms-dependent-care": credit,
        "state-refund": 0, "state-income": tax - credit,
    }


def edited_total(scenario):
    """Both states' editors have the same two working-age, wage-only profiles."""
    from worksheet import common, housing, mileage, sales_tables

    unit = scenario["filingUnit"]
    state = scenario["home"][-2:]
    joint = len(unit["adults"]) == 2
    h = scenario["household"]
    overrides = scenario.get("homeOverrides", {})
    row = dict(state=state, tenure=scenario["tenure"], filingUnit=unit,
               mortgageInterest=h.get("annualMortgageInterest", 0), charity=h.get("annualCharitableGifts", 0),
               medical=h.get("annualUnreimbursedMedical", 0))
    cells, quantities = common(row)
    workers = quantities["workers"]
    gross = sum(g for g, _, _, _ in workers)
    covered = sum(g - section for g, _, section, _ in workers)
    agi = covered - sum(k for _, _, _, k in workers)
    assert (70_244 if joint else 19_540) < agi <= covered < 184_500
    local = gross * sum(overrides.get(k, 0) for k in ("countyEffectivePercentOfGross", "cityEffectivePercentOfGross")) / 100
    rate = sales_tables()[1][state]
    spending = h.get("annualTaxableSpending", cells["sales"] * 100 / rate)
    sales = spending * overrides.get("combinedSalesPercent", rate) / 100
    if row["tenure"] == "owner":
        bill, _, median = housing(state)
        cells["property"] = overrides.get("annualPropertyBill", bill * h.get("homeValue", median) / median)
    miles = h.get("annualMiles", mileage()[state] * len(workers))
    fuel = (cells["state_gasoline"] + cells["federal_gasoline"]) * miles / (mileage()[state] * len(workers))
    fuel *= h.get("litresPer100Km", 9) / 9

    # Both state payments are independent of the federal SALT election on these inputs.
    standard = 32_200 if joint else 16_100
    medical = max(0, row["medical"] + sum(p - s for _, p, s, _ in workers) - .075 * agi)
    if state == "MS":
        tax = calculate(row, quantities, cells)["state-income"]
    else:
        assert state == "LA" and medical < standard  # IT-540 line 9D is zero under either election.
        tax = whole((agi - (25_676 if joint else 12_838)) * 3 / 100)
    salt = cells["property"] + max(sales, tax + local)
    assert salt < 40_400 and row["charity"] <= .6 * agi
    itemized = salt + medical + row["mortgageInterest"] + max(0, row["charity"] - .005 * agi)
    regular = standard + min(row["charity"], 2_000 if joint else 1_000)
    taxable = agi - max(regular, itemized)
    # Publication 1040 Tax Table columns single and MFJ. No EIC or AMT in this set.
    before = next(values[int(joint)] for low, high, *values in tax_table if low <= taxable < high)
    savers = 0
    if joint and agi <= 80_500:
        assert agi > 52_500
        savers = .10 * sum(min(k, 2_000) for _, _, _, k in workers)
    children = len(unit["dependents"])
    federal = before - savers - 2_200 * children
    assert -federal <= min(1_700 * children, .15 * (agi - 2_500))
    return federal + tax + local + covered * .0765 + sales + cells["property"] + fuel


if __name__ == "__main__":
    import json
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parents[5] / "scripts/us/acceptance"))
    from worksheet import source

    assert sys.argv[1:] == ["--edits"]
    tax_table = []
    for line in source("p672-tax-table.txt").splitlines():
        fields = line.replace(",", "").split()
        if len(fields) == 6 and all(s.isdecimal() for s in fields):
            tax_table.append(tuple(map(int, fields)))
    totals = {}
    for entry in map(json.loads, sys.stdin):
        state = entry["scenario"]["home"][-2:]
        slots = totals.setdefault(entry["edit"], {}).setdefault(state, [None] * 4)
        assert slots[entry["index"]] is None
        slots[entry["index"]] = round(edited_total(entry["scenario"]), 4)
    print(json.dumps(totals, indent=2))
