"""Georgia 2026 Form 500 and property/fuel lines for the launch households."""
from datetime import date
from math import floor


def whole(amount):
    return floor(amount + .5)


def form500(unit, workers, federal_salt, other_itemized, itemizes, care_credit):
    joint = unit["filingStatus"] == "married-filing-jointly"
    dependents = unit["dependents"]
    wages = [gross - health - retirement for gross, _, health, retirement in workers]
    adults = unit["adults"]
    pensions = [adult.get("annualQualifyingPension", 0) for adult in adults]
    benefits = sum(adult.get("socialSecurityBenefits", {}).get("taxable", 0) for adult in adults)
    agi = sum(wages) + sum(pensions) + benefits
    exclusion = sum(
        min(65_000 if adult["age"] >= 65 else 35_000, pension + min(5_000, wage))
        for adult, pension, wage in zip(adults, pensions, wages, strict=True) if adult["age"] >= 62
    )
    # IT-511 line 12 and §48-7-27(b)(3): retain the first $10,000 of federal §164 deductions.
    deduction = whole(other_itemized + min(10_000, federal_salt)) if itemizes else (30_000 if joint else 15_000)
    taxable = max(0, agi - benefits - exclusion - 5_000 * len(dependents) - deduction)
    tax = whole(taxable * 499 / 10_000)
    itemizer = 300 * len(adults) if itemizes else 0
    low_income = next((amount for limit, amount in ((6_000, 26), (8_000, 20), (10_000, 14),
                                                   (15_000, 8), (20_000, 5)) if agi < limit), 0)
    low_income *= len(adults) + len(dependents) + sum(adult["age"] >= 65 for adult in adults)
    young = 250 * sum(child["age"] < 6 and child["childTaxCreditQualifyingChild"] and child["monthsInHome"] > 6
                      for child in dependents)
    credits = {}
    for name, amount in (("ga-eligible-itemizer", itemizer), ("ga-low-income-credit", low_income),
                         ("ga-dependent-care", whole(care_credit / 2)), ("ga-qualifying-child-under-six", young)):
        applied = min(tax, amount)
        credits[name] = applied
        tax -= applied
    return tax, credits


def high_income_federal(agi, itemized, dependents):
    # Rev. Proc. 2025-32 §4.01 and Schedule 8812 Part I, for the four high cases.
    taxable = agi - itemized
    if dependents:
        assert 211_400 < taxable < 403_550
        credit = 2_200 * dependents - 50 * ((agi - 400_000 + 999) // 1_000)
        return 35_932 + .24 * (taxable - 211_400) - credit
    if taxable > 256_225:
        return 58_448 + .35 * (taxable - 256_225)
    assert taxable > 201_775
    return 41_024 + .32 * (taxable - 201_775)


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    workers = quantities["workers"]
    property_bill = cells["property"]
    if row["tenure"] == "owner" and row.get("seniorResidence", {}).get("levies"):
        # p843 approved county and school exemptions, then the $18,000 HTRG on both levies.
        assessed = 250_000 * .40
        property_bill = (assessed - 4_000 - 18_000) * .010 + (assessed - 10_000 - 18_000) * .015

    # Form 2441 line 11 for the two documented care households. The HOH $1,200 tentative
    # award is capped at the $1,038 tax table cell. Joint has enough liability for $2,100.
    care = unit.get("dependentCare")
    care_credit = 0
    if care:
        payments = sum(person["netExpenses"] for person in care["persons"])
        box1 = sum(gross - health - retirement for gross, _, health, retirement in workers)
        if len(unit["adults"]) == 1:
            assert (box1, payments) == (34_529, 6_000)
            care_credit = min(whole(.40 * 3_000), 1_038)
        else:
            assert (box1, payments) == (102_529, 12_000)
            care_credit = whole(.35 * 6_000)

    # Only the two high-income profiles have itemizing entries. For these four cases
    # federal itemizing beats standard with income taxes; its preliminary state charge
    # (line 19 itemizer applied) exceeds the competing general sales tax deduction.
    wages = sum(gross - health - retirement for gross, _, health, retirement in workers)
    itemizes = row["charity"] > 0
    assert not row["medical"]
    other_itemized = row["mortgageInterest"] + max(0, row["charity"] - wages * .005)
    payment, _ = form500(unit, workers, property_bill, other_itemized, itemizes, care_credit)
    federal_salt = min(40_400, payment + property_bill)
    if itemizes:
        standard = 16_100 if len(unit["adults"]) == 1 else 32_200
        assert payment > cells["sales"] and federal_salt + other_itemized > standard
    state_income, credits = form500(unit, workers, federal_salt, other_itemized, itemizes, care_credit)

    suspended = (date(2026, 6, 3) - date(2026, 3, 20)).days
    suspended += (date(2026, 12, 31) - date(2026, 9, 29)).days
    return {
        "property": property_bill,
        "state_gasoline": quantities["gallons"] * (.0075 + .333 * (365 - suspended) / 365),
        "county-income": 0,
        "city-income": 0,
        "ga-employee-program-default": 0,
        "state-refund": 0,
        "state-income": state_income,
        **credits,
        **({
            "federal-itemized-net": high_income_federal(wages, federal_salt + other_itemized, len(unit["dependents"])),
            "ga-schedule-a-payment": payment,
            "ga-federal-salt": federal_salt,
            "ga-salt-addback": max(0, federal_salt - 10_000),
            "review-ga-addback": state_income,
        } if itemizes else {}),
    }
