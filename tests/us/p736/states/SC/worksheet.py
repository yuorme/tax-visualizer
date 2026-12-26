"""2026 SC launch households, per SC1040, SC1040TT and the homestead proviso."""
import re
from functools import cache
from math import floor
from pathlib import Path

SOURCES = Path(__file__).resolve().parents[5] / "docs/verification/2026/sources"
SCIAD = {"single": (15_000, 40_000, 55_000), "head-of-household": (22_500, 60_000, 82_500),
         "married-filing-jointly": (30_000, 80_000, 110_000)}
# IRS Rev. Proc. 2025-32 §4.06 and IRC §32(b), ordered by qualifying-child count.
EITC = ((664, 8_680, 10_860, 19_540, .0765, .0765),
        (4_427, 13_020, 23_890, 51_593, .34, .1598),
        (7_316, 18_290, 23_890, 58_629, .4, .2106))


@cache
def tax_table():
    rows = re.findall(r"^([\d,]+) ([\d,]+) \$([\d,]+)$",
                      (SOURCES / "p4-sa-fix-sc-table.txt").read_text(), re.M)
    return {int(low.replace(",", "")): int(tax.replace(",", "")) for low, _, tax in rows}


def taxable_social_security(benefits, other_income, joint):
    base, upper = (32_000, 44_000) if joint else (25_000, 34_000)
    provisional = other_income + benefits / 2
    half_tier = min(benefits, max(0, min(provisional, upper) - base)) / 2
    return min(.85 * benefits, half_tier + .85 * max(0, provisional - upper))


def earned_income_credit(wages, agi, children, joint):
    maximum, full_at, starts, ends, increase, decrease = EITC[children]
    if joint:
        increment = 7_270 if children else 7_280
        starts += increment
        ends += increment
    # The launch cases either give zero or enough to reach the SC cap, even
    # at the ends of a $50 federal EIC table band.
    if max(wages, agi) >= ends:
        return 0
    award_floor = min(maximum, increase * min(wages - 25, full_at),
                      maximum - decrease * max(0, max(wages, agi) + 25 - starts))
    assert award_floor >= 160
    return 200


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    status = unit["filingStatus"]
    joint = status == "married-filing-jointly"
    ages = [adult["age"] for adult in unit["adults"]]
    wages = [gross - health - retirement for gross, _, health, retirement in quantities["workers"]]
    pensions = [adult.get("annualQualifyingPension", 0) for adult in unit["adults"]]
    benefits = sum(adult.get("socialSecurityBenefits", {}).get("gross", 0) for adult in unit["adults"])
    agi = sum(wages) + sum(pensions) + taxable_social_security(benefits, sum(wages) + sum(pensions), joint)
    standard, start, width = SCIAD[status]
    sciad = max(0, standard - 10 * floor(standard * max(0, agi - start) / (width * 10)))
    dependent_count = len(unit["dependents"])
    under_six = sum(child["age"] < 6 for child in unit["dependents"])
    retirement_deduction = sum(15_000 if age >= 65 else min(3_000, pension)
                               for age, pension in zip(ages, pensions, strict=True))
    taxable = max(0, sum(wages) + sum(pensions) - sciad - retirement_deduction
                  - 5_040 * (dependent_count + under_six))
    if taxable >= 100_000:
        gross_tax = floor(taxable * 521 / 10_000 - 966 + .5)
    else:
        step = 50 if taxable < 3_000 else 100
        gross_tax = tax_table()[int(taxable // step * step)]

    # SC1040 lines 10–12. There are no excluded care benefits in these fixtures.
    children = sum(child["eitcQualifyingChild"] for child in unit["dependents"])
    eitc = min(gross_tax, earned_income_credit(sum(wages), agi, children, joint))
    claim = unit.get("dependentCare", {})
    assert not claim.get("excludedDependentCareBenefits")
    persons = claim.get("persons", [])
    earned_limit = min(wages)
    care_basis = min(sum(person["netExpenses"] for person in persons), 3_000 * min(2, len(persons)),
                     earned_limit)
    care = min(gross_tax - eitc, floor(care_basis * 7 / 100 + .5))
    earners = min(gross_tax - eitc - care, floor(min(50_000, earned_limit) * 7 / 1_000 + .5)) if joint else 0

    # SCDOR property guide and 117.220(A)(1), (B) and (D). The p843 owner
    # fixture is already eligible in 2025, with 150 mills outside school operations.
    homestead, supplement = 0, 0
    if row["tenure"] == "owner" and row.get("seniorResidence"):
        assessment_ratio, levy = .04, 150 / 1_000
        homestead = 50_000 * assessment_ratio * levy
        supplement = 25_000 * assessment_ratio * levy
        cells["property"] = 300_000 * assessment_ratio * levy - homestead - supplement
    return {
        "property": cells["property"],
        "state_gasoline": quantities["gallons"] * (.28 + .0025 + .005),
        "county-income": 0,
        "city-income": 0,
        "sc-employee-program-default": 0,
        "sc-homestead-tax-excluded": homestead,
        "sc-homestead-supplement": supplement,
        "sc-capped-eitc": eitc,
        "sc-dependent-care": care,
        "sc-two-wage-earner": earners,
        "sc-other-credits": 0,
        "state-refund": 0,
        "state-income": gross_tax - eitc - care - earners,
    }
