"""2026 Form 40 and the AL/AR editor replay. Inputs are household facts only."""
import csv
import json
import re
import sys
from functools import cache
from math import ceil, floor
from pathlib import Path
from runpy import run_path

ROOT = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(ROOT / "scripts/us/acceptance"))
from worksheet import common, housing, mileage, sales_tables, source

STATES = Path(__file__).resolve().parents[1]
table_tax = run_path(str(STATES / "AZ/worksheet.py"))["table_tax"]


def whole(x):
    return floor(x + .5)


@cache
def local_weights():
    lines = source("p4-sc-al-population.txt").splitlines()
    start = next(i for i, line in enumerate(lines) if line.startswith("SUMLEV,"))
    rows = list(csv.DictReader(lines[start:]))
    people = sum(int(r["POPESTIMATE2025"]) for r in rows if r["SUMLEV"] == "050")
    places = {r["NAME"].rsplit(" ", 1)[0]: int(r["POPESTIMATE2025"]) for r in rows if r["SUMLEV"] == "162"}
    league = source("p4-sc-al-local-league.txt").replace("Hacklebug", "Hackleburg")
    rates = {name: float(pct) for name, pct in re.findall(r"^([A-Za-z ]+) ([.0-9]+)%$", league, re.M)}
    # The city brochure and occupational report supersede the survey for Tuskegee (#999).
    rates.update(Opelika=1, Irondale=.5, Tarrant=.5, Beaverton=1, Notasulga=1, Tuskegee=3)
    city = sum(places[name] * rate for name, rate in rates.items())
    # Macon County less the three already-taxed place parts under SB418.
    macon = sum(int(r["POPESTIMATE2025"]) for r in rows if r["COUNTY"] == "087" and r["SUMLEV"] == "157"
                and r["PLACE"] not in ("55440", "70128", "77304"))
    assert people == 5_193_088 and macon == 8_308 and len(rates) == 29
    return people, macon, city, places, rates


def local_rates():
    people, macon, city, _, _ = local_weights()
    return macon / people, city / people


def federal(unit, workers, payment, bill, sales, mortgage, medical, gifts):
    """1040 net and FICA liability for these 15 profiles and offered edits."""
    adults = unit["adults"]
    joint = len(adults) == 2
    status = unit["filingStatus"]
    wages = sum(g - health - k for g, _, health, k in workers)
    agi = wages + sum(a.get("annualQualifyingPension", 0) + a.get("socialSecurityBenefits", {}).get("taxable", 0)
                      for a in adults)
    seniors = sum(a["age"] >= 65 for a in adults)
    standard = {"single": 16_100, "head-of-household": 24_150, "married-filing-jointly": 32_200}[status]
    standard += seniors * (1_650 if joint else 2_050) + min(gifts, 1_000 * len(adults))
    enhanced = seniors * max(0, 6_000 - .06 * max(0, agi - 75_000 * len(adults)))
    assert agi < 505_000 and gifts <= .60 * agi
    itemized = mortgage + max(0, medical - .075 * agi) + max(0, gifts - .005 * agi)
    itemized += min(40_400, bill + max(payment, sales))
    taxable = max(0, agi - max(standard, itemized) - enhanced)
    if taxable < 100_000:
        tax = table_tax(taxable, status) if taxable else 0
    elif joint:
        assert 211_400 < taxable <= 403_550
        tax = 35_932 + .24 * (taxable - 211_400)
    elif taxable > 256_225:
        tax = 58_448 + .35 * (taxable - 256_225)
    elif taxable > 201_775:
        tax = 41_024 + .32 * (taxable - 201_775)
    else:
        assert 105_700 < taxable <= 201_775
        tax = 17_966 + .24 * (taxable - 105_700)
    kids = len(unit["dependents"])
    if care := unit.get("dependentCare"):
        assert agi in (34_529, 102_529)
        tax = max(0, tax - (2_100 if joint else 1_200))
    if joint and agi <= 80_500:
        tax = max(0, tax - .10 * sum(min(k, 2_000) for _, _, _, k in workers))
    credit = max(0, kids * 2_200 - 50 * ceil(max(0, agi - (400_000 if joint else 200_000)) / 1_000))
    net = max(0, tax - credit) - min(max(0, credit - tax), kids * 1_700, .15 * max(0, wages - 2_500))
    if wages and wages == agi and agi < (70_244 if kids and joint else 59_000 if kids else 26_000):
        line = next(s for s in source("p736-nm-eic.txt").splitlines() if s.startswith(f"{agi // 50 * 50:,} "))
        net -= int(line.replace(",", "").split()[2 + kids + 4 * joint])
    covered = [g - health for g, _, health, _ in workers]
    payroll = sum(.062 * min(184_500, w) + .0145 * w for w in covered)
    return net, payroll + .009 * max(0, sum(covered) - (250_000 if joint else 200_000))


def form40(taxable, joint):
    if taxable >= 100_000:
        return whole((4_918 if joint else 4_958) + .05 * (taxable - 100_000))
    assert taxable >= (6_000 if joint else 3_000)
    return whole(.05 * (taxable // 100 * 100 + 50) - (80 if joint else 40))


def local_payments(workers, quantities):
    gross = sum(w[0] for w in workers)
    county, city = quantities.get("rates", local_rates())
    # Preserve the original Auburn-only counterfactual as a negative control.
    # The supported range uses local_bounds below.
    excluded = sum(health + k for _, _, health, k in workers) if quantities.get("stress") else 0
    overrides = quantities.get("overrides", {})
    county_base = gross if "countyEffectivePercentOfGross" in overrides else gross - excluded
    city_tax = gross * city / 100
    if "cityEffectivePercentOfGross" not in overrides:
        city_tax -= excluded * (city / 100 - .01 * 85_113 / 5_193_088)
    return county_base * county / 100, city_tax


def form40_lines(row, quantities, cells, *, city_change=0, line8=None):
    unit, workers = row["filingUnit"], quantities["workers"]
    joint = len(workers) == 2
    head = unit["filingStatus"] == "head-of-household"
    bill = cells["property"]
    if bill is None:
        bill = (30_000 - 2_000) * .020 + 30_000 * .020
    county, city = local_payments(workers, quantities)
    city += city_change
    occupational = whole(county + city) if line8 is None else line8
    agi = sum(g - health - k for g, _, health, k in workers)
    agi += sum(max(0, a.get("annualQualifyingPension", 0) - 6_000) for a in unit["adults"])
    covered = [g - health for g, _, health, _ in workers]
    withheld = whole(sum(min(w, 184_500) * .062 + w * .0145 + max(0, w - 200_000) * .009 for w in covered))
    medical = row["medical"] + sum(p - h for _, p, h, _ in workers)
    itemized = withheld + occupational + whole(bill) + row["mortgageInterest"]
    itemized += max(0, medical - whole(.04 * agi)) + max(0, whole(row["charity"] - .005 * agi))
    start, step, minimum = (8_500, 175, 5_000) if joint else (5_200, 135, 2_500) if head else (3_000, 25, 2_500)
    standard = max(minimum, start - step * max(0, (agi - 26_000) // 500 + 1))
    exemption = 3_000 if joint or head else 1_500
    exemption += len(unit["dependents"]) * (1_000 if agi <= 50_000 else 500 if agi <= 100_000 else 300)
    base = agi - max(standard, itemized) - exemption
    payment = form40(base, joint) + county + city
    net, fica = federal(unit, workers, payment, bill, cells["sales"], row["mortgageInterest"], medical, row["charity"])
    taxable = base - max(0, whole(net))
    tax = form40(taxable, joint)
    return {
        "property": bill, "county-income": county, "city-income": city, "al-employee-payroll-zero": 0,
        "al-withheld": withheld, "al-occupational": occupational, "al-taxable": taxable,
        "al-federal-subtraction": base - taxable, "al-credits": 0, "state-refund": 0, "state-income": tax,
        "payment": payment, "federal-net": net, "fica": fica,
        **({"review-al-withholding" if joint else "review-al-occupational": tax} if row["charity"] else {}),
    }


def local_bounds(row, quantities, cells, result):
    """Bound signed benchmark minus repriced tax, including intermediate Schedule A bands."""
    if "cityEffectivePercentOfGross" in quantities.get("overrides", {}):
        return 0, 0
    people, _, city, places, rates = local_weights()
    # p736-al-ar-al-occupations.txt and Auburn's return. Macon also taxes pre-deduction pay.
    gross_places = ("Auburn", "Bessemer", "Gadsden", "Glencoe", "Leeds", "Rainbow City")
    uncertain = city - sum(places[p] * rates[p] for p in gross_places)
    assert uncertain == 336_335
    # Opelika §14-26(f) includes deductions before take-home pay. Tuskegee line 2
    # still lacks a definition for both employee reductions (#1006).
    uncertain -= places["Opelika"] * rates["Opelika"]
    assert uncertain == 300_570
    # Birmingham §§3A-2-3(a)(8), 3A-2-36(6) and 3A-2-37(11): the premium is
    # always exempt there, but employee deferrals stay in the wage base.
    birmingham = places["Birmingham"] * rates["Birmingham"]
    uncertain -= birmingham
    assert birmingham == 195_893 and uncertain == 104_677
    premiums = sum(w[2] for w in quantities["workers"])
    deferrals = sum(w[3] for w in quantities["workers"])
    high = -premiums * birmingham / (100 * people)
    low = high - (premiums + deferrals) * uncertain / (100 * people)
    paid = result["county-income"] + result["city-income"]
    lower, upper = float("inf"), -float("inf")
    for deduction in range(whole(paid + low), whole(paid + high) + 1):
        # Within one rounded deduction, the preliminary state payment is fixed.
        # As local tax rises, federal net cannot rise and final state tax cannot fall.
        # Include both one-sided limits at each half dollar, even for partial exclusions.
        left = max(low, deduction - .5 - paid)
        right = min(high, deduction + .5 - paid)
        a, b = (form40_lines(row, quantities, cells, city_change=x, line8=deduction) for x in (left, right))
        base = result["federal-net"] + result["state-income"]
        lower = min(lower, base - right - a["federal-net"] - b["state-income"])
        upper = max(upper, base - left - b["federal-net"] - a["state-income"])
    # Round outwards at hand.csv precision.
    lower, upper = floor(lower * 10_000) / 10_000, ceil(upper * 10_000) / 10_000
    return lower, upper


def column_total(row, quantities, cells, compute):
    # checkJurisdiction uses the preceding home. Keep its household spending,
    # driving and value, then price the destination rates and senior parcel.
    home = {"AL": "AK", "AR": "AL"}[row["state"]]
    origin, _ = common({**row, "state": home})
    rates = sales_tables()[1]
    column = cells.copy()
    column["sales"] = origin["sales"] * rates[row["state"]] / rates[home]
    if row["tenure"] == "owner" and column["property"] is not None:
        column["property"] *= housing(home)[2] / quantities["valuation"]
    result = compute(row, quantities, column)
    if row["state"] == "AL":
        low, high = local_bounds(row, quantities, column, result)
        assert max(-low, high) <= 15, (row, low, high)
    fuel = (column["federal_gasoline"] + column["state_gasoline"]) * mileage()[home] / mileage()[row["state"]]
    return signed(result, column["sales"], fuel)


def calculate(row, quantities, cells):
    result = form40_lines(row, quantities, cells)
    low, high = local_bounds(row, quantities, cells, result)
    assert max(-low, high) <= 15, (row, low, high)
    alternative = form40_lines(row, {**quantities, "stress": True}, cells)
    fuel = cells["federal_gasoline"] + cells["state_gasoline"]
    # The hand comparisons cover the gross benchmark itself as well as the repriced range.
    return {**result, "al-local-low": min(0, low), "al-local-high": max(0, high),
            "al-local-alternative": signed(alternative, cells["sales"], fuel),
            "column-total": column_total(row, quantities, cells, form40_lines)}


def edited_total(scenario, stress=False, bounds=False):
    state, unit, tenure = scenario["home"][-2:], scenario["filingUnit"], scenario["tenure"]
    h, o = scenario["household"], scenario.get("homeOverrides", {})
    row = dict(state=state, filingUnit=unit, tenure=tenure, charity=h.get("annualCharitableGifts", 0),
               medical=h.get("annualUnreimbursedMedical", 0), mortgageInterest=h.get("annualMortgageInterest", 0))
    cells, q = common(row)
    q.update(stress=stress, overrides=o)
    county, city = local_rates() if state == "AL" else (0, 0)
    q["rates"] = o.get("countyEffectivePercentOfGross", county), o.get("cityEffectivePercentOfGross", city)
    rates = sales_tables()[1]
    spending = h.get("annualTaxableSpending", cells["sales"] * 100 / rates[state])
    cells["sales"] = spending * o.get("combinedSalesPercent", rates[state]) / 100
    if tenure == "owner":
        bill, _, value = housing(state)
        cells["property"] = o.get("annualPropertyBill", bill * h.get("homeValue", value) / value)
    miles = h.get("annualMiles", mileage()[state] * len(unit["adults"]))
    gallons = miles * 1.609344 * h.get("litresPer100Km", 9) / 100 / 3.785411784
    fuel = (cells["federal_gasoline"] + cells["state_gasoline"]) * gallons / q["gallons"]
    compute = form40_lines if state == "AL" else run_path(str(STATES / "AR/worksheet.py"))["ar1000f"]
    result = compute(row, q, cells)
    if bounds:
        return local_bounds(row, q, cells, result)
    return signed(result, cells["sales"], fuel)


def signed(result, sales, fuel):
    fields = ("property", "county-income", "city-income", "state-income", "federal-net", "fica")
    return sales + fuel + sum(result[k] for k in fields)


if __name__ == "__main__":
    blocked = []
    for entry in map(json.loads, sys.stdin):
        scenario = entry["scenario"]
        total = edited_total(scenario)
        if "--bounds" in sys.argv:
            if entry["id"].startswith("AL/"):
                low, high = edited_total(scenario, bounds=True)
                print(entry["id"], f"{total:.4f} {low:+.4f} {high:+.4f}")
                if max(-low, high) > 15:
                    blocked.append(entry["id"])
        elif "--stress" in sys.argv:
            alternative = edited_total(scenario, True)
            if abs(total - alternative) > .0001:
                print(entry["id"], f"{total:.4f} {alternative:.4f} {total - alternative:+.4f}")
        else:
            print(entry["id"], f"{total:.4f}")
    if blocked:
        sys.exit("Withhold AL: wage-base range exceeds $15 for " + ", ".join(blocked))
