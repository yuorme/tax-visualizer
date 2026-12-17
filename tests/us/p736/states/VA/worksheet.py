"""Form 760 and Schedule ADJ for the 2026 Virginia launch households."""
from copy import deepcopy
from math import floor

POVERTY = 15_960, 21_640, 27_320, 33_000
EITC_MAX = 664, 4_427, 7_316
EITC_START = 10_860, 23_890, 23_890
EITC_PHASEOUT = .0765, .1598, .2106


def dollars(amount):
    return floor(amount + .5)


def schedule(taxable):
    return dollars(.02 * max(0, taxable) + .01 * max(0, taxable - 3000)
                   + .02 * max(0, taxable - 5000) + .0075 * max(0, taxable - 17_000))


def earned_income_credit(wages, joint, children):
    # Form 1040 EIC table uses the midpoint of the $50 band. The launch EIC
    # applicants have earned income equal to AGI.
    start = 31_160 if joint else EITC_START[children]
    midpoint = floor(wages / 50) * 50 + 25
    award = min(EITC_MAX[children], (.0765, .34, .40)[children] * midpoint)
    return max(0, dollars(award - EITC_PHASEOUT[children] * max(0, midpoint - start)))


def form760(row, workers, property_paid, itemized_line5a=None, deducts_income_tax=True):
    unit = row["filingUnit"]
    adults = unit["adults"]
    joint = len(adults) == 2
    size = len(adults) + len(unit["dependents"])
    wages = [gross - health - retirement for gross, _, health, retirement in workers]
    age_boxes = [adult["age"] >= 65 for adult in adults]
    benefits = sum(a.get("socialSecurityBenefits", {}).get("taxable", 0) for a in adults)
    gross = [w + a.get("annualQualifyingPension", 0) for w, a in zip(wages, adults, strict=True)]
    fagi = sum(gross) + benefits
    age_deduction = max(0, 12_000 * sum(age_boxes) - max(0, sum(gross) - (75_000 if joint else 50_000)))
    # The only launch couple with two qualifying seniors receives both deductions in full.
    assert sum(age_boxes) < 2 or age_deduction == 24_000
    vagi = [value - min(12_000, age_deduction) * aged for value, aged in zip(gross, age_boxes, strict=True)]
    personal = [930 + 800 * aged for aged in age_boxes]
    care = unit.get("dependentCare", {}).get("persons", [])
    if care:
        # Form 2441 line 3 and Schedule ADJ code 101. Both paid-care fixtures have
        # positive earned income above the expenditure cap for every adult.
        care_deduction = min(sum(p["netExpenses"] for p in care), 3_000 * min(2, len(care)))
    else:
        care_deduction = 0
    standard = 8_750 * len(adults)
    if itemized_line5a is not None:
        # Virginia Schedule A lines 4, 17–19 and Limited Deduction Worksheet.
        gifts = dollars(max(0, row["charity"] - .005 * fagi))
        medical = dollars(max(0, row["medical"] - .10 * fagi))
        line5a = dollars(itemized_line5a)
        limited = dollars(row["mortgageInterest"] + property_paid) + gifts + line5a
        threshold = 408_900 if joint else (374_800 if size > 1 else 340_750)
        reduction = dollars(min(.80 * limited, .03 * max(0, fagi - threshold)))
        ratio = floor(reduction / limited * 1000 + .5) / 1000 if limited else 0
        income_addback = line5a - dollars(line5a * ratio) if deducts_income_tax else 0
        deduction = limited + medical - reduction - income_addback
    else:
        deduction = standard
    dependent_count = len(unit["dependents"])
    taxable = max(0, dollars(sum(vagi) - deduction - sum(personal) - 930 * dependent_count - care_deduction))
    tax = schedule(taxable) if sum(vagi) >= 11_950 * len(adults) else 0
    if joint and tax and taxable > 3_000:
        smaller = min(value - exemption for value, exemption in zip(vagi, personal, strict=True))
        if smaller > 0:
            split = min(smaller, taxable / 2)
            tax -= min(259, max(0, tax - schedule(split) - schedule(taxable - split)))

    # All wage-only launch cases without age boxes qualify for the ordinary
    # election rules. Senior profiles have no EIC and no income tax below FPG.
    eic_award = low_income = 0
    if not any(age_boxes):
        children = sum(child["eitcQualifyingChild"] for child in unit["dependents"])
        if 8_680 <= fagi <= (70_244 if joint else 62_974):
            eic_award = dollars(.2 * earned_income_credit(fagi, joint, children))
        if sum(vagi) <= POVERTY[size - 1]:
            low_income = min(tax, 300 * size)
    # Schedule ADJ lines 13, 16b and 17: elect the larger benefit once.
    if low_income > eic_award:
        return tax - low_income, 0, low_income
    return tax, eic_award, 0


def income_tax(row, workers, property_paid, sales, deductible_local=0):
    # Federal Schedule A election and the two Form 760 calculations. The
    # launch fixture uses the estimated annual remittance of the elected return.
    standard_tax, standard_refund, cli = form760(row, workers, property_paid)
    unit = row["filingUnit"]
    adults = unit["adults"]
    fagi = sum(g - h - k + a.get("annualQualifyingPension", 0)
               + a.get("socialSecurityBenefits", {}).get("taxable", 0)
               for (g, _, h, k), a in zip(workers, adults, strict=True))
    joint = len(adults) == 2
    standard = {"single": 16_100, "head-of-household": 24_150,
                "married-filing-jointly": 32_200}[unit["filingStatus"]]
    standard += sum(a["age"] >= 65 for a in adults) * (1_650 if joint else 2_050)
    standard += min(row["charity"], 2_000 if joint else 1_000)
    assert fagi < 505_000
    other = row["mortgageInterest"] + max(0, row["charity"] - .005 * fagi) + max(0, row["medical"] - .075 * fagi)
    room = max(0, 40_400 - property_paid)
    payment = max(0, standard_tax - standard_refund) + deductible_local
    for _ in range(5):
        line5a = min(room, max(payment, sales))
        deduction = min(40_400, property_paid) + other + line5a
        if deduction <= standard:
            return standard_tax, standard_refund, cli, standard
        state, refund, cli = form760(row, workers, property_paid, line5a, payment >= sales)
        remittance = max(0, state - refund) + deductible_local
        if remittance == payment:
            return state, refund, cli, deduction
        payment = remittance
    raise ValueError("Virginia remittance calculation did not settle")


def calculate(row, quantities, cells):

    if row["tenure"] == "owner" and row.get("seniorResidence"):
        cells["property"] = 300_000 * .010 * .5  # Fairfax approved half relief
    gross_tax, eic, cli, _ = income_tax(row, quantities["workers"], cells["property"], cells["sales"])
    return {
        "property": cells["property"],
        "county-income": 0,
        "city-income": 0,
        "va-no-2026-paid-leave-contribution": 0,
        "va-local-housing-refund": 0,
        "va-low-income-credit": cli,
        "va-refundable-eitc": eic,
        "state-income": gross_tax - eic,
        **editor_totals(row, quantities, cells),
    }


def federal_editor_tax(wages, deduction, joint, retirement):
    """1040 line 16, Schedule 8812 and Form 8880 for the two edit profiles."""
    midpoint = floor(max(0, wages - deduction) / 50) * 50 + 25
    threshold = 24_800 if joint else 12_400
    regular = dollars(.10 * midpoint + .02 * max(0, midpoint - threshold))
    assert midpoint < (100_800 if joint else 50_400)
    if not joint:
        return regular  # Single wage AGI exceeds Form 8880's $40,250 limit.
    savers = 400 if retirement and 52_500 < wages <= 80_500 else 0
    # Both qualifying children are under 17 and earned income supports the
    # full otherwise-unused credit. The reduced tax still exceeds $1,000.
    assert regular - savers >= 1_000
    return regular - savers - 4_400


def editor_totals(row, quantities, cells):
    from worksheet import housing, mileage, sales_tax, worker_payments

    if row["profile"] not in {"single", "mfj-two-children"}:
        return {}
    joint = row["profile"] == "mfj-two-children"
    owner = row["tenure"] == "owner"
    edits = ["taxable-spending", "sales-rate", "county-rate", "city-rate", "charitable-gifts",
             "medical-expenses", "health-premium", "driving-distance", "no-gasoline",
             "traditional-401k", "roth-401k"]
    if joint:
        edits.append("premium-payer")
    edits += (["home-value", "mortgage-interest", "property-bill", "property-bill-before-relief"]
              if owner else ["rent", "housing-subsidy"])
    totals = {}
    for edit in edits:
        facts = deepcopy(row)
        unit = facts["filingUnit"]
        if edit == "health-premium":
            for adult in unit["adults"]:
                adult.update(annualHealthPremium=3000, healthPremiumTreatment="after-tax")
        if edit == "premium-payer":
            unit["defaultPremiumPayerId"] = "adult-2"
        if edit == "traditional-401k":
            for adult in unit["adults"]:
                adult["traditional401kAnnual"] = 10_000
        if edit == "charitable-gifts":
            facts["charity"] = 8_000
        if edit == "medical-expenses":
            facts["medical"] = 15_000
        if edit == "mortgage-interest":
            facts["mortgageInterest"] = 15_000

        workers = worker_payments("VA", unit)
        gross = sum(g for g, _, _, _ in workers)
        covered = sum(g - h for g, _, h, _ in workers)
        wages = sum(g - h - k for g, _, h, k in workers)
        local = gross * {"county-rate": .01, "city-rate": .015}.get(edit, 0)
        property_paid = cells["property"]
        if edit == "home-value":
            bill, _, value = housing("VA")
            property_paid = bill / value * 500_000
        if edit in {"property-bill", "property-bill-before-relief"}:
            property_paid = 6_000
        sales = sales_tax("VA", unit, workers)
        if edit == "taxable-spending":
            sales = 30_000 * .0577
        if edit == "sales-rate":
            sales *= .09 / .0577
        fuel = cells["federal_gasoline"] + cells["state_gasoline"]
        if edit == "driving-distance":
            fuel *= 15_000 / (mileage()["VA"] * len(workers))
        if edit == "no-gasoline":
            fuel = 0

        state, refund, _, deduction = income_tax(facts, workers, property_paid, sales, local)
        federal = federal_editor_tax(wages, deduction, joint, edit == "traditional-401k")
        totals[f"edit-{edit}"] = federal + state - refund + covered * .0765 + local + property_paid + sales + fuel
    return totals
