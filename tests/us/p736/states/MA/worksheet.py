"""Independent 2026 Form 1, Schedule CB and employee PFML launch worksheet."""

from math import ceil, floor

# Form 1 personal exemption, and the two AGI limits before dependent add-ons.
STATUS = {"single": (4_400, 8_000, 14_000),
          "head-of-household": (6_800, 14_400, 25_200),
          "married-filing-jointly": (8_800, 16_400, 28_700)}
CB_LIMIT = {"single": 77_000, "head-of-household": 96_000, "married-filing-jointly": 115_000}
# Rev. Proc. 2025-32 §3.06 and IRC §32(b): maximum, phaseout start and two rates.
EIC = ((664, 10_860, .0765, .0765), (4_427, 23_890, .34, .1598),
       (7_316, 23_890, .40, .2106))


def whole(amount):
    return floor(amount + .5)


def earned_income_credit(wages, unit, joint):
    children = sum(child["eitcQualifyingChild"] for child in unit["dependents"])
    if not wages or (not children and not any(25 <= adult["age"] < 65 for adult in unit["adults"])):
        return 0
    assert not any(adult.get("annualQualifyingPension") for adult in unit["adults"])
    maximum, start, increase, decrease = EIC[children]
    start += 7_270 if joint else 0
    midpoint = 50 * floor(wages / 50) + 25
    return whole(max(0, min(midpoint * increase, maximum, maximum - decrease * max(0, midpoint - start))))


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    status = unit["filingStatus"]
    adults, children = unit["adults"], unit["dependents"]
    residence = row.get("seniorResidence")
    owner = row["tenure"] == "owner"
    rent = 0 if owner else quantities["rent"]
    property_paid = cells["property"]
    if owner and residence:
        property_paid = sum(levy["taxableValue"] * levy["mills"] / 1000 for levy in residence["levies"])

    # Form 1 lines 3–4, 11, 14 and 18. All pensions in the launch set are ordinary.
    wages = sum(gross - section125 - traditional for gross, _, section125, traditional in quantities["workers"])
    pensions = sum(adult.get("annualQualifyingPension", 0) for adult in adults)
    benefits = sum(adult.get("socialSecurityBenefits", {}).get("gross", 0) for adult in adults)
    agi = wages + pensions
    fica_deduction = sum(min(2_000, whole(min(gross - section125, 184_500) * .062
                                         + (gross - section125) * .0145))
                         for gross, _, section125, _ in quantities["workers"])
    personal, nts, lic = STATUS[status]
    senior_exemption = 700 * sum(adult["age"] >= 65 for adult in adults)
    dependent_exemption = 1_000 * len(children)
    rent_deduction = min(4_000, rent / 2)
    # Launch gifts are ordinary cash gifts. Their amounts are below the MA limit.
    assert not row["medical"] and row["charity"] <= agi / 2
    taxable = max(0, agi - fica_deduction - rent_deduction - row["charity"]
                  - personal - senior_exemption - dependent_exemption)
    assert taxable <= 1_107_750
    # Form 1 line 22 uses upper-inclusive bands through $24,000.
    table_base = max(0, 50 * ceil(taxable / 50) - 25) if taxable <= 24_000 else taxable
    gross_tax = whole(.05 * table_base) if taxable > 10 else 0
    if status != "single":
        nts += 1_000 * len(children)
        lic += 1_750 * len(children)
    after_income_credit = min(gross_tax, whole(.1 * max(0, agi - nts))) if agi <= lic else gross_tax

    circuit_breaker = 0
    if senior_exemption:
        assert residence and residence["ordinaryPrivatePension"]
        # CB lines 3–9: add Box 5 benefits, subtract senior and dependent exemptions.
        income = agi + benefits - senior_exemption - dependent_exemption
        if income <= CB_LIMIT[status] and (not owner or residence["maAssessedValue"] <= 1_371_000):
            eligible_paid = property_paid + residence["maWaterSewer"] / 2 if owner else rent / 4
            circuit_breaker = min(2_890, max(0, whole(eligible_paid - .1 * income)))
    eitc = whole(.40 * earned_income_credit(wages, unit, status == "married-filing-jointly"))
    family = 440 * sum(child["age"] < 13 and child["monthsInHome"] > 6 for child in children)
    refund = circuit_breaker + eitc + family
    capped_pay = sum(min(gross, 184_500) for gross, *_ in quantities["workers"])
    return {
        "property": property_paid,
        "county-income": 0,
        "city-income": 0,
        "ma-pfml-family": capped_pay * .0018,
        "ma-pfml-medical": capped_pay * .0028,
        "ma-ui-worker-zero": 0,
        "ma-low-income": gross_tax - after_income_credit,
        "ma-earned-income": eitc,
        "ma-child-family": family,
        "ma-conservation-land-donation": 0,
        "ma-community-investment": 0,
        "ma-residential-improvement-credits": 0,
        "ma-senior-circuit-breaker": circuit_breaker,
        "state-refund": refund,
        "state-income": after_income_credit - refund,
    }
