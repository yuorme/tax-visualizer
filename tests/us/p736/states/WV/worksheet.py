"""Independent 2026 West Virginia IT-140, SCTC-A and HEPTC-1 launch calculations."""
from copy import deepcopy
from functools import cache
from math import floor
from runpy import run_path

from worksheet import STATES, housing, mileage, sales_tax, source, worker_payments

# Identical edited 1040 profiles, tax table, Schedule 8812 and Form 8880.
federal_editor_tax = run_path(str(STATES / "VA/worksheet.py"))["federal_editor_tax"]
POVERTY = (15_960, 21_640, 27_320, 33_000)


@cache
def annual_fee():
    # Census summary level 162 already combines each city's county parts.
    rates = {"Charleston": 3, "Huntington": 5, "Madison": 3, "Morgantown": 3,
             "Parkersburg": 2.50, "Weirton": (136 * 2 + 229 * 5) / 365, "Wheeling": 2}
    places = {line.split(",")[4].removesuffix(" city"): int(line.split(",")[-1])
              for line in source("p4-sa-census-places.txt").splitlines() if line.startswith("162,54,")}
    total, = (int(line.split(",")[-1]) for line in source("p4-sa-census-counties.txt").splitlines()
              if line.startswith("040,54,"))
    return 52 * sum(places[place] * rate for place, rate in rates.items()) / total


def dollars(amount):
    return floor(amount + .5)


def table_tax(taxable):
    # Project the 2025 IT-140 bands at the enacted 2026 rates. All launch
    # and edited taxable amounts fall above the table's first $100.
    assert taxable >= 100
    if taxable < 102_000:
        start, step = (40_000, 50) if taxable >= 40_000 else (25_000, 60) if taxable >= 25_000 else (0, 100)
        taxable += step // 2 - (taxable - start) % step
    for lower, base, rate in ((60_000, 1950.50, 458), (40_000, 1106.50, 422),
                              (25_000, 632.50, 316), (10_000, 211, 281), (0, 0, 211)):
        if taxable >= lower:
            return dollars(base + (taxable - lower) * rate / 10_000)


def it140(unit, workers, bill, enrolled):
    adults = unit["adults"]
    size = len(adults) + len(unit["dependents"])
    poverty = POVERTY[size - 1]
    agi = income = modification = 0
    for adult, (gross, _, health, retirement) in zip(adults, workers, strict=True):
        private = gross - health - retirement + adult.get("annualQualifyingPension", 0)
        benefits = adult.get("socialSecurityBenefits", {})
        taxable = benefits.get("taxable", 0)
        agi += private + taxable
        income += private + benefits.get("gross", 0)
        modification += taxable
        if adult["age"] >= 65:
            modification += min(private, max(0, 8_000 - taxable))
    assert agi > 10_000  # No line 5 earned-income exclusion.
    tax = table_tax(agi - modification - 2_000 * size)
    # No launch AGI falls in the partial family credit bands.
    assert agi <= poverty or agi > poverty + 2_700
    family = tax if agi <= poverty else 0
    care = 0
    if unit.get("dependentCare"):
        # Form 2441. The head's $3,000 basis at 40% exceeds line 10's
        # $1,038 tax limit. The joint $6,000 basis at 35% is fully allowed.
        joint = len(adults) == 2
        basis = min(sum(p["netExpenses"] for p in unit["dependentCare"]["persons"]), 6000 if joint else 3000)
        federal = basis * .35 if joint else min(basis * .40, dollars((agi - 24_150) * .10))
        care = min(tax - family, dollars(federal / 2))

    # SCTC-A on the next $20,000 of assessed value, then HEPTC-1 lines
    # 1–9. No other household receipts, AMT or disabled veteran claim.
    sctc = 20_000 * .010 if enrolled and agi <= 1.5 * poverty else 0
    excess = dollars(bill) - sctc - dollars(income * .04)
    heptc = min(1_000, excess) if agi <= 3 * poverty and excess >= 10 else 0
    return {
        "wv-family-tax-credit": family,
        "wv-dependent-care": care,
        # None of these households has a nonfamily adoption, qualifying
        # vehicle payment or disabled veteran claim.
        "wv-nonfamily-adoption-credit": 0,
        "wv-motor-vehicle-property-tax-credit": 0,
        "wv-disabled-veteran-property-tax-credit": 0,
        "wv-senior-citizens-property-tax-credit": sctc,
        "wv-homestead-excess-property-tax-credit": heptc,
        "state-refund": sctc + heptc,
        "state-income": tax - family - care - sctc - heptc,
    }


def calculate(row, quantities, cells):
    workers = quantities["workers"]
    enrolled = row["tenure"] == "owner" and bool(row.get("seniorResidence"))
    if enrolled:
        cells["property"] = (220_000 - 20_000) * .010
    state = it140(row["filingUnit"], workers, cells["property"], enrolled)
    fee = annual_fee() * sum(gross > 0 for gross, *_ in workers)
    return {
        **state,
        "property": cells["property"],
        "county-income": 0,
        "city-income": fee,
        "wv-employee-program-default": 0,
        # Replace the SCTC-only aggregate first, before restoring HEPTC.
        "review-sctc": state["wv-senior-citizens-property-tax-credit"],
        "review-heptc": state["wv-homestead-excess-property-tax-credit"],
        **editor_totals(row, cells, fee),
    }


def editor_totals(row, cells, fee):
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
        unit = deepcopy(row["filingUnit"])
        if edit == "premium-payer":
            unit["defaultPremiumPayerId"] = "adult-2"
        for adult in unit["adults"]:
            if edit == "health-premium":
                adult.update(annualHealthPremium=3000, healthPremiumTreatment="after-tax")
            if edit == "traditional-401k":
                adult["traditional401kAnnual"] = 10_000
        workers = worker_payments("WV", unit)
        gross = sum(g for g, _, _, _ in workers)
        covered = sum(g - h for g, _, h, _ in workers)
        agi = sum(g - h - k for g, _, h, k in workers)
        county = gross * .01 if edit == "county-rate" else 0
        city = gross * .015 if edit == "city-rate" else fee
        bill = cells["property"]
        if edit == "home-value":
            median_bill, _, value = housing("WV")
            bill = median_bill * 500_000 / value
        if edit in {"property-bill", "property-bill-before-relief"}:
            bill = 6_000
        sales = sales_tax("WV", unit, workers)
        if edit == "taxable-spending":
            sales = 30_000 * .0659
        if edit == "sales-rate":
            sales *= .09 / .0659
        fuel = cells["federal_gasoline"] + cells["state_gasoline"]
        if edit == "driving-distance":
            fuel *= 15_000 / (mileage()["WV"] * len(workers))
        if edit == "no-gasoline":
            fuel = 0
        state = it140(unit, workers, bill, False)["state-income"]
        gifts = 8_000 if edit == "charitable-gifts" else 0
        medical = 15_000 if edit == "medical-expenses" else 0
        interest = 15_000 if edit == "mortgage-interest" else 0
        standard = (32_200 if joint else 16_100) + min(gifts, 2_000 if joint else 1_000)
        itemized = (bill + max(sales, state + county) + interest
                    + max(0, gifts - .005 * agi) + max(0, medical - .075 * agi))
        federal = federal_editor_tax(agi, max(itemized, standard), joint, edit == "traditional-401k")
        totals[f"edit-{edit}"] = federal + state + covered * .0765 + county + city + bill + sales + fuel
    return totals
