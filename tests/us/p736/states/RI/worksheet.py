"""Independent 2026 RI-1040, RI-1040H and employee TDI/TCI launch worksheet."""

import re
from functools import cache
from math import ceil, floor
from pathlib import Path

SOURCES = Path(__file__).resolve().parents[5] / "docs/verification/2026/sources"
STANDARD = {"single": 11_200, "head-of-household": 16_800, "married-filing-jointly": 22_400}
# Rev. Proc. 2025-32 §3.06 and IRC §32(b): maximum, phaseout start and two rates.
EIC = ((664, 10_860, .0765, .0765), (4_427, 23_890, .34, .1598),
       (7_316, 23_890, .40, .2106))


def whole(amount):
    return floor(amount + .5)


@cache
def tax_table():
    table = {}
    for line in (SOURCES / "p414-ri-tax-table-draft.txt").read_text().splitlines():
        if not re.fullmatch(r"[\d,]+(?: [\d,]+){2,}", line):
            continue
        amounts = [int(word.replace(",", "")) for word in line.split()]
        for low, high, tax in zip(amounts[::3], amounts[1::3], amounts[2::3]):
            if low % 50 or high != low + 50:
                continue
            assert table.setdefault(low, tax) == tax
    return table


def earned_income_credit(wages, unit, joint):
    children = sum(child["eitcQualifyingChild"] for child in unit["dependents"])
    if not wages or (not children and not any(25 <= adult["age"] < 65 for adult in unit["adults"])):
        return 0
    assert not any(adult.get("annualQualifyingPension") for adult in unit["adults"])
    maximum, start, increase, decrease = EIC[children]
    start += 7_270 if joint else 0
    midpoint = 50 * floor(wages / 50) + 25
    return whole(max(0, min(midpoint * increase, maximum, maximum - decrease * max(0, midpoint - start))))


def care_credit(unit, wages_by_worker, joint):
    people = unit.get("dependentCare", {}).get("persons", [])
    if not people:
        return 0
    expense = min(3_000 * len(people), sum(person["netExpenses"] for person in people), *wages_by_worker)
    assert len(people) <= 2 and all(person["ageAtCare"] < 13 for person in people)
    # The two wage-only launch returns use the federal standard deduction.
    wages = sum(wages_by_worker)
    rate = max(.35, .50 - .01 * ceil(max(0, wages - 15_000) / 2_000))
    assert wages <= (103_000 if joint else 75_000)
    taxable = wages - (32_200 if joint else 24_150)
    lower = 50 * floor(taxable / 50)
    table = (SOURCES / "p672-tax-table.txt").read_text().splitlines()
    cell, = (line.split() for line in table if re.fullmatch(r"[\d,]+(?: [\d,]+){5}", line)
             and line.split()[0] == f"{lower:,}" and line.split()[1] == f"{lower + 50:,}")
    federal_tax = int(cell[3 if joint else 5].replace(",", ""))
    federal = min(whole(expense * rate), federal_tax)
    return whole(federal / 4)


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    adults, children = unit["adults"], unit["dependents"]
    status = unit["filingStatus"]
    joint = status == "married-filing-jointly"
    wages_by_worker = [gross - section125 - traditional for gross, _, section125, traditional in quantities["workers"]]
    wages = sum(wages_by_worker)
    pensions = [adult.get("annualQualifyingPension", 0) for adult in adults]
    benefits = [adult.get("socialSecurityBenefits", {}).get("gross", 0) for adult in adults]
    taxable_benefits = sum(adult.get("socialSecurityBenefits", {}).get("taxable", 0) for adult in adults)
    federal_agi = wages + sum(pensions) + taxable_benefits

    # Schedule M lines 1q/1r use full retirement age. The 66-year-old spouse
    # has no January 1 birthday and does not reach full retirement age in 2026.
    limit = 138_100 if joint else 110_500
    eligible = [adult["age"] >= 67 for adult in adults]
    social_security = 0
    if federal_agi < limit and sum(benefits):
        share = sum(amount for amount, receives in zip(benefits, eligible, strict=True) if receives) / sum(benefits)
        social_security = whole(taxable_benefits * round(share, 4))
    pension = sum(min(amount, 50_000) for amount, receives in zip(pensions, eligible, strict=True)
                  if receives and federal_agi <= limit)
    agi = federal_agi - social_security - pension
    steps = 5 if agi > 290_800 else max(0, floor((agi - 261_000) / 7_450))
    exemptions = 5_250 * (len(adults) + len(children))
    taxable = max(0, agi - (STANDARD[status] + exemptions) * (5 - steps) / 5)
    if taxable < 100_000:
        gross_tax = tax_table()[50 * floor(whole(taxable) / 50)]
    elif taxable <= 186_450:
        gross_tax = whole(3_076.88 + .0475 * (taxable - 82_050))
    else:
        gross_tax = whole(8_035.88 + .0599 * (taxable - 186_450))
    care = min(gross_tax, care_credit(unit, wages_by_worker, joint))
    eitc = whole(.16 * earned_income_credit(wages, unit, joint))

    residence = row.get("seniorResidence")
    owner = row["tenure"] == "owner"
    property_paid = cells["property"]
    municipal = 0
    if owner and residence:
        municipal = residence["billCredit"]
        property_paid = sum(levy["taxableValue"] * levy["mills"] / 1_000 for levy in residence["levies"]) - municipal
    # RI-1040H starts with age/qualifying disability and the full household
    # receipts test. Launch wages use the default post-Section 125 cash income.
    # No household has SSDI, assistance, other residents or eligible land rent.
    housing = 0
    income = wages + sum(pensions) + sum(benefits)
    if any(adult["age"] >= 65 for adult in adults) and income <= 41_425:
        fourth = .06 if len(adults) + len(children) == 1 else .05
        brackets = ((7_105, .03), (10_655, .04), (14_205, .05), (17_755, fourth), (41_425, .06))
        share = next(rate for upper, rate in brackets if income <= upper)
        eligible_paid = property_paid if owner else quantities["rent"] / 5
        housing = max(0, min(715, whole(eligible_paid - whole(share * income))))
    tdi = sum(min(100_000, gross - premium - traditional) * .011
              for gross, premium, _, traditional in quantities["workers"])
    refund = eitc + housing
    return {
        "property": property_paid,
        "county-income": 0,
        "city-income": 0,
        "ri-tdi-tci": tdi,
        "ri-ui-worker-zero": 0,
        "ri-municipal-credit": municipal,
        "ri-child-dependent-care": care,
        "ri-earned-income": eitc,
        "ri-elderly-disabled-property": housing,
        "ri-residential-lead-credit": 0,
        "state-refund": refund,
        "state-income": gross_tax - care - refund,
    }
