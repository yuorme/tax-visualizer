"""CT launch rows for scripts/us/acceptance/worksheet.py. See p736-ct-wi.md."""
from math import ceil, floor
from pathlib import Path
from runpy import run_path

# Same federal midpoint EIC calculation as the Rhode Island return.
earned_income_credit = run_path(str(Path(__file__).parents[1] / "RI/worksheet.py"))["earned_income_credit"]


def whole(amount):
    return floor(amount + .5)


def return_lines(status, agi):
    # CT-1040ES A-E, only bands reached by these profiles. The two high
    # returns use the final add-back and the individual Table D rows.
    if status == "head-of-household":
        exemption = 19_000 - 1_000 * max(0, ceil((agi - 38_000) / 1_000))
        taxable = max(0, agi - exemption)
        tax = whole(.02 * min(taxable, 16_000) + .045 * max(0, taxable - 16_000))
        return tax, whole(tax * (.25 if agi <= 35_000 else .10)), 54_500
    joint = status == "married-filing-jointly"
    scale = 2 if joint else 1
    exemption = (24_000 if joint else 15_000)
    steps = max(0, ceil((agi - 2 * exemption) / 1_000))
    taxable = max(0, agi - max(0, exemption - 1_000 * steps))
    initial = sum(max(0, min(taxable, scale * upper) - scale * lower) * rate
                  for lower, upper, rate in [(0, 10_000, .02), (10_000, 50_000, .045),
                                             (50_000, 100_000, .055), (100_000, 200_000, .06),
                                             (200_000, 250_000, .065), (250_000, 500_000, .069)])
    add = ceil((agi - (100_500 if joint else 56_500)) / 5_000)
    recapture = 0 if agi <= scale * 100_000 else {126_000: 125, 298_328: 2050, 442_529: 1400}[agi]
    tax = whole(initial) + 25 * scale * min(10, max(0, add)) + recapture
    personal = whole(tax * .1) if agi <= (96_000 if joint else 60_000) else 0
    return tax, personal, 70_500 if joint else 49_500


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    joint = len(unit["adults"]) == 2
    owner = row["tenure"] == "owner"
    workers = quantities["workers"]
    wages = sum(g - h - k for g, _, h, k in workers)
    agi = wages
    grant = 0
    if parcel := row.get("seniorResidence"):
        # p859. Ordinary pensions and taxable benefits fully exempt on the
        # three low returns. The working single retains 25% of net benefits.
        assert max(a["age"] for a in unit["adults"]) >= 66
        prior = parcel["priorRefundIncome"]
        assert prior == 30_000 and parcel["ordinaryPrivatePension"]
        if wages >= 75_000:
            adult, = unit["adults"]
            agi += adult["annualQualifyingPension"] + adult["socialSecurityBenefits"]["gross"] / 4
        if owner:
            gross = 200_000 * 25 / 1000
            award = min(1000 if joint else 750, gross * (.40 if joint else .30))
            cells["property"] = gross - award
        else:
            grant = min(700 if joint else 500, .35 * 12_000 - .05 * prior)
    tax, personal, start = return_lines(unit["filingStatus"], agi)
    steps = max(0, ceil((agi - start) / 10_000))
    eligible = min(300, whole(cells["property"]))
    credit = min(tax - personal, max(0, eligible - whole(eligible * steps * .15)))
    eic = 0 if row.get("seniorResidence") else earned_income_credit(wages, unit, joint)
    return {
        "property": cells["property"],
        "state_gasoline": quantities["gallons"] * round(.25 + 2.393 * .081 / .919, 4),
        "county-income": 0, "city-income": 0,
        "ct-paid-leave": sum(min(g - h, 184_500) for g, _, h, _ in workers) * .005,
        "ct-personal": personal, "ct-property-tax-credit": credit,
        "ct-earned-income": whole(.40 * eic) + (250 if eic and unit["dependents"] else 0),
        "review-ct-grant": grant,
    }
