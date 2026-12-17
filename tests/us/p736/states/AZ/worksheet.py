"""Rebuild the four Arizona care rows and replay AZ/GA launch editor totals."""
import json
import sys
from functools import cache
from math import floor
from pathlib import Path
from runpy import run_path

ROOT = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(ROOT / "scripts/us/acceptance"))
sys.path.insert(0, str(ROOT / "tests/us/p736"))
from worksheet import KEY, common, housing, mileage, numeric_row, sales_tables, source
from west_worksheet import FUEL, west_rows

SINGLE = "single"
HEAD = "head-of-household"
JOINT = "married-filing-jointly"
STANDARD = {SINGLE: 16_100, HEAD: 24_150, JOINT: 32_200}


def whole(amount):
    return floor(amount + .5)


@cache
def federal_table():
    # IRS Publication 1040, Tax Table. Columns after the lower and upper bounds
    # are single, joint, separate and head of household.
    result = {}
    for line in source("p672-tax-table.txt").splitlines():
        cells = line.replace(",", "").split()
        if len(cells) == 6 and all(cell.isdecimal() for cell in cells):
            low, high, single, joint, _, head = map(int, cells)
            result[low, high] = {SINGLE: single, JOINT: joint, HEAD: head}
    return result


def table_tax(taxable, status):
    taxable = max(0, taxable)
    if 93_000 <= taxable < 100_000 and status == JOINT:
        # The cached table extract ends at $93,000. The remaining joint rows
        # use the $50 interval midpoint in the 12% bracket (Rev. Proc. 2025-32).
        return whole(2_480 + .12 * (taxable // 50 * 50 + 25 - 24_800))
    return next(taxes[status] for (low, high), taxes in federal_table().items()
                if low <= taxable < high)


def form140(agi, deduction, dependents):
    return max(0, whole((agi - deduction) / 40) - 125 * dependents)


def calculate(row, quantities, _cells):
    # Keep West as the source for all original cells, including the assessed senior bill.
    west, = west_rows([json.dumps(row)])
    baseline = {key: float(value) for key, value in west.items() if key not in KEY}
    unit = row["filingUnit"]
    if not (care := unit.get("dependentCare")):
        return baseline
    workers = quantities["workers"]
    wages = [gross - health - retirement for gross, _, health, retirement in workers]
    agi = sum(wages)
    status = unit["filingStatus"]
    people = care["persons"]
    assert all(person["ageAtCare"] < 13 for person in people)
    assert not care.get("excludedDependentCareBenefits", 0)
    paid = sum(person["netExpenses"] for person in people)
    # Form 2441 line 6 takes the federal ceiling; line 11 has the liability limit.
    line6 = min(paid, 3_000 * len(people), *wages)
    rate = .40 if status == HEAD else .35
    assert (status == HEAD and 33_000 < agi <= 35_000) or (status == JOINT and 43_000 < agi <= 150_000)
    line11 = min(whole(line6 * rate), table_tax(agi - STANDARD[status], status))
    subtraction = paid - line11
    return {
        **baseline,
        "az-care-expenses": paid,
        "az-federal-care-credit": line11,
        "az-care-subtraction": subtraction,
        "az-dependent-credit": 125 * len(unit["dependents"]),
        "az-increased-excise-credit": 0,
        "az-property-refund": 0,
        "review-az-care": form140(agi - subtraction, STANDARD[status], len(unit["dependents"])),
    }


def care_rows(inputs):
    for row in inputs:
        if row["state"] != "AZ" or not row["filingUnit"].get("dependentCare"):
            continue
        _, quantities = common(row, FUEL["AZ"])
        yield numeric_row(row, calculate(row, quantities, {}))


def edited_total(scenario):
    state = scenario["home"][-2:]
    unit, household = scenario["filingUnit"], scenario["household"]
    overrides = scenario.get("homeOverrides", {})
    status = unit["filingStatus"]
    joint = status == JOINT
    owner = scenario["tenure"] == "owner"
    assert status in (SINGLE, JOINT) and not unit.get("dependentCare")
    assert all(18 <= adult["age"] < 62 for adult in unit["adults"])
    cells, quantities = common({"state": state, "tenure": scenario["tenure"], "filingUnit": unit}, FUEL.get(state))
    workers = quantities["workers"]
    agi = sum(gross - health - retirement for gross, _, health, retirement in workers)
    covered = sum(gross - health for gross, _, health, _ in workers)
    gross = sum(worker[0] for worker in workers)
    assert covered < 184_500 and agi <= 100_000
    county = gross * overrides.get("countyEffectivePercentOfGross", 0) / 100
    city = gross * overrides.get("cityEffectivePercentOfGross", 0) / 100
    local = county + city
    _, rates = sales_tables()
    spending = household.get("annualTaxableSpending", cells["sales"] * 100 / rates[state])
    sales = spending * overrides.get("combinedSalesPercent", rates[state]) / 100
    bill = cells["property"]
    if owner:
        ordinary, _, value = housing(state)
        bill = overrides.get("annualPropertyBill", ordinary * household.get("homeValue", value) / value)
    miles = household.get("annualMiles", mileage()[state] * len(workers))
    litres = household.get("litresPer100Km", 9)
    gallons = miles * 1.609344 * litres / 100 / 3.785411784
    state_fuel = cells["state_gasoline"] / quantities["gallons"]
    if state == "GA":
        state_fuel = .0075 + .333 * 197 / 365

    mortgage = household.get("annualMortgageInterest", 0)
    medical = household.get("annualUnreimbursedMedical", 0) + sum(premium - health for _, premium, health, _ in workers)
    gifts = household.get("annualCharitableGifts", 0)
    allowable_gifts = max(0, min(gifts, .6 * agi) - agi * .005)
    standard_gifts = min(gifts, 2_000 if joint else 1_000)
    fed_other = mortgage + max(0, medical - agi * .075) + allowable_gifts
    children = len(unit["dependents"])
    fica = covered * .0765
    # These profiles have no EITC even after the offered deferrals. Form 8880
    # takes 10% of up to $2,000 each at the edited joint AGI of $72,529.
    assert agi > (70_244 if joint else 19_540)
    savers = sum(min(retirement, 2_000) for _, _, _, retirement in workers) * .10 if joint and agi <= 80_500 else 0
    ctc = 2_200 * children

    def federal(deduction):
        before = table_tax(agi - deduction, status)
        available = max(0, before - savers)
        unused = max(0, ctc - available)
        return max(0, available - ctc) - min(unused, 1_700 * children, .15 * max(0, agi - 2_500))

    if state == "GA":
        form500 = run_path(str(Path(__file__).resolve().parents[1] / "GA/worksheet.py"))["form500"]

        def state_income(fed_election, salt):
            return form500(unit, workers, salt, fed_other, fed_election != "standard", 0)[0]
    else:
        def state_income(fed_election, salt):
            # Arizona may itemize independently. Paragraph B allows full medical costs.
            # Match an elected federal Schedule A tax. For a federal standard
            # return, test the available taxes on a pro forma Schedule A.
            az_salt = max(salt, bill + sales) if fed_election == "standard" else salt
            deduction = max(STANDARD[status] + standard_gifts,
                            mortgage + min(az_salt, 10_000) + medical + allowable_gifts)
            return form140(agi, deduction, children)

    alternatives = []
    for election in ("standard", "income", "sales"):
        preliminary_salt = bill + (sales if election == "sales" else local)
        payment = state_income(election, preliminary_salt) + local
        salt = bill + (sales if election == "sales" else payment)
        deduction = STANDARD[status] + standard_gifts if election == "standard" else min(40_400, salt) + fed_other
        alternatives.append(federal(deduction) + state_income(election, salt))
    return min(alternatives) + fica + local + sales + bill + gallons * (.184 + state_fuel)


if __name__ == "__main__":
    import csv

    if sys.argv[1:] == ["--edits"]:
        for entry in map(json.loads, sys.stdin):
            print(entry["id"], f'{edited_total(entry["scenario"]):.4f}')
    else:
        rows = list(care_rows(map(json.loads, sys.stdin)))
        writer = csv.DictWriter(sys.stdout, rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
