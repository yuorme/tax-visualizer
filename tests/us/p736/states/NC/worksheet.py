"""2026 NC launch households, per AV-9, D-400 and the motor fuel notices."""
from datetime import date
from math import floor

STANDARD = {"single": 12_750, "head-of-household": 19_125, "married-filing-jointly": 25_500}
CHILD_BAND_FACTOR = {"single": 1, "head-of-household": 1.5, "married-filing-jointly": 2}
CHILD_BANDS = ((20_000, 3_000), (30_000, 2_500), (40_000, 2_000), (50_000, 1_500),
               (60_000, 1_000), (70_000, 500))


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    status = unit["filingStatus"]
    # AV-9 Part 2 and the p843 assumed principal residence. There is no Part 4 election.
    exclusion = 0
    if row["tenure"] == "owner" and row.get("seniorResidence"):
        fair_value, prior_income, mills = 300_000, 30_000, 10
        assert prior_income <= 38_800
        exclusion = max(25_000, fair_value / 2) * mills / 1_000
        cells["property"] = fair_value * mills / 1_000 - exclusion

    wages = sum(gross - health - retirement for gross, _, health, retirement in quantities["workers"])
    # NC deducts all federally taxable Social Security on Schedule S line 19.
    # These launch pension payments are ordinary, and all child profiles have wage income only.
    income = wages + sum(adult.get("annualQualifyingPension", 0) for adult in unit["adults"])
    qualifying_children = sum(child["childTaxCreditQualifyingChild"] for child in unit["dependents"])
    per_child = next((amount for limit, amount in CHILD_BANDS
                      if income <= limit * CHILD_BAND_FACTOR[status]), 0)
    housing = min(20_000, row["mortgageInterest"] + floor(cells["property"] + .5))
    # Only the high-wage profiles report charitable gifts; the §170 floor applies to their wage AGI.
    gifts = floor(max(0, row["charity"] - .005 * income) + .5)
    assert not row["medical"]
    taxable = max(0, income - qualifying_children * per_child - max(STANDARD[status], housing + gifts))

    # Inclusive October 10 to November 30. G.S. 119-18 inspection applies every day.
    suspended_days = (date(2026, 12, 1) - date(2026, 10, 10)).days
    rate = .0025 + .41 * (365 - suspended_days) / 365
    return {
        "property": cells["property"],
        "state_gasoline": quantities["gallons"] * rate,
        "county-income": 0,
        "city-income": 0,
        "nc-employee-program-default": 0,
        "nc-homestead-tax-excluded": exclusion,
        "nc-circuit-breaker-deferred": 0,
        "nc-dependent-care-repealed": 0,
        "nc-historic-home-rehabilitation-credit": 0,
        "nc-ordinary-wage-credit-default": 0,
        "state-refund": 0,
        "state-income": floor(taxable * 399 / 10_000 + .5),
    }
