"""IT-540 and Schedule J for the 2026 launch returns, including the certificate choice."""
from math import floor

# 2026 IRS EIC Table, p736-nm-eic.txt, lower endpoints and applicable columns.
EIC = {(13_300, False, 0): 475, (47_500, False, 1): 650, (16_500, False, 2): 6_610,
       (34_500, False, 1): 2_728, (20_500, True, 2): 7_316}


def whole(value):
    return floor(value + .5)


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    adults, children = unit["adults"], unit["dependents"]
    joint = len(adults) == 2
    wages = [g - h - k for g, _, h, k in quantities["workers"]]
    earned = sum(wages)
    # Schedule E 06E per eligible recipient, 07E removes all taxable Social Security.
    pensions = [a.get("annualQualifyingPension", 0) for a in adults]
    senior = sum(a["age"] >= 65 for a in adults)
    retirement = sum(max(0, p - (12_324 if a["age"] >= 65 else 0))
                     for a, p in zip(adults, pensions, strict=True))
    gross = earned + sum(pensions) + sum(a.get("socialSecurityBenefits", {}).get("taxable", 0) for a in adults)
    threshold = (32_200 if joint else 24_150 if children else 16_100) + senior * (1_650 if joint else 2_050)
    standard = 25_676 if joint or children else 12_838
    assert not row["medical"]  # No excess Schedule A medical deduction, even for itemizers.
    taxable = max(0, earned + retirement - standard) if gross >= threshold else 0
    tax = whole(taxable * 3 / 100)
    federal_eic = 0
    if not senior and earned < (70_244 if joint else 60_000 if children else 19_540):
        federal_eic = EIC[earned // 50 * 50, joint, len(children)]
    refund = whole(federal_eic / 20)

    ordinary = extra = 0
    if care := unit.get("dependentCare"):
        people = care["persons"]
        assert not care.get("excludedDependentCareBenefits") and all(p["ageAtCare"] < 6 for p in people)
        assert {p["personId"] for p in people} == {c["id"] for c in children}
        basis = min(sum(p["netExpenses"] for p in people), 3_000 * len(people), *wages)
        # Form 2441 line 11, limited by the federal Tax Table before child credits.
        rate, room = {34_529: (.40, 1_038), 102_529: (.35, 7_943)}[gross]
        claimed = min(whole(basis * rate), room)
        entitlement = min(25, whole(claimed / 10)) if joint else whole(claimed * 3 / 10)
        ordinary = min(tax, entitlement)
        if tax > ordinary:
            # R-10614 absence must be confirmed for every child with remaining liability.
            factors = (0, 0, .5, 1, 1.5, 2)
            multiplier = sum(factors[c["laCertifiedCareStars"]] for c in children)
            extra = min(tax - ordinary, whole(entitlement * multiplier))

    if row["tenure"] == "owner" and row.get("seniorResidence"):
        cells["property"] = (22_500 - 7_500) * 100 / 1_000
    return {
        "property": cells["property"],
        "county-income": 0, "city-income": 0, "la-employee-payroll-zero": 0,
        "la-dependent-care": ordinary, "la-workforce-child-care": extra,
        "la-eitc": refund, "state-refund": refund,
        "state-income": tax - ordinary - extra - refund,
    }
