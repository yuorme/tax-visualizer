"""2026 Vermont launch fixtures. Use household facts and publisher extracts only."""

import csv
import re
from functools import cache
from math import ceil, floor
from statistics import mean
from worksheet import common, housing, sales_tax, source, worker_payments


def whole(x):
    return floor(x + 0.5)


@cache
def counties():
    """HUD June tables. Average each input before phasing out, capping and weighting."""
    pop = source("p4-ne-fix-vt-county-pop.txt")
    rows = csv.DictReader(pop[pop.index("SUMLEV,") :].splitlines())
    counts = {r["CTYNAME"].removesuffix(" County"): int(r["POPESTIMATE2025"]) for r in rows}
    assert counts.pop("Vermont") == 644663 == sum(counts.values())

    def name(s):
        return "Chittenden" if s.startswith("Burlington-") else s.split(" County")[0]

    rent = {}
    for line in source("p4-ne-vt-hud-rents-2026.txt").splitlines():
        if re.match(r"^.+, VT(?: MSA)?\.+ ", line):
            rent[name(line)] = list(map(int, line.split("..")[-1].lstrip(".").split()[1:5]))
    lines = source("p4-ne-vt-hud-limits-2026.txt").splitlines()
    limits = {
        name(lines[i - 2]): list(map(int, lines[i + 1 : i + 17]))
        for i, s in enumerate(lines)
        if s == "VERY LOW INCOME"
    }
    assert len(rent) == 12 and rent.keys() == limits.keys() == counts.keys() - {"Franklin", "Grand Isle"}
    for table in (rent, limits):
        avg = [mean(col) for col in zip(*table.values(), strict=True)]
        table["Franklin"] = table["Grand Isle"] = avg
    return {
        c: {
            "residents": pop,
            "monthly-fair-market-rents": rent[c],
            "full-credit-income-limits": limits[c][::2],
            "partial-credit-income-limits": [x * 1.3 for x in limits[c][1::2]],
            "maximum-awards": [min(3250, 1.5 * rent[c][min(i, 3)]) for i in range(8)],
        }
        for c, pop in counts.items()
    }


def award(size, income, months, aligned, subsidy=None, rounding=False):
    # Act 169 §§8–9, 16. Use the 2027 claim rate and limit for 2026 income.
    size = min(8, size)

    def county(row):
        lo = row["full-credit-income-limits"][size - 1]
        hi = row["partial-credit-income-limits"][size - 1]
        if rounding:
            lo, hi = 10 * whole(lo / 10), 10 * whole(hi / 10)
        if months < 6 or income > hi:
            return 0
        if subsidy is not None:
            return min(3250, 0.125 * subsidy)
        base = row["monthly-fair-market-rents"][min(size, 4) - 1] * 12 * 0.125
        frac = min(1, (hi - income) / (hi - lo))
        if rounding:
            return whole(min(3250, whole(base) * frac) * months / 12)
        return min(3250, base * frac) * months / 12

    if aligned:
        return county(counties()["Addison"])
    return sum(row["residents"] * county(row) for row in counties().values()) / 644663


@cache
def table(file, width):
    result = {}
    for line in source(file + ".txt").splitlines():
        fields = line.replace(",", "").split()
        if len(fields) == width and all(s.isdigit() for s in fields):
            low, high, *values = map(int, fields)
            if high == low + 50:
                result[low] = values
    return result


def federal_tax(base, joint, head):
    if not base:
        return 0
    if base < 100000:
        return table("p672-tax-table", 6)[int(base // 50) * 50][1 if joint else 3 if head else 0]
    assert not head
    x = base / (2 if joint else 1)
    assert 105700 < x < 403550
    tax = 17966 + 0.24 * (x - 105700) + 0.08 * max(0, x - 201775) + 0.03 * max(0, x - 256225)
    return tax * (2 if joint else 1)


def resident_tax(base, agi, joint, head, midpoints):
    # IN-114. Only the brackets reached here, with IN-111's table convention.
    if base == 0 or (midpoints and base < 100):
        return 0
    x = base // 100 * 100 + 50 if midpoints and base < 75000 else base
    if joint:
        bands = [(0, 0, 0.0335), (84700, 2837, 0.066), (204750, 10761, 0.076), (312050, 18916, 0.0875)]
    else:
        assert not head or x < 50750
        bands = [(0, 0, 0.0335), (50750, 1700, 0.066), (122850, 6459, 0.076), (256300, 16601, 0.0875)]
    start, amount, rate = max(b for b in bands if x > b[0])
    return whole(max(amount + rate * (x - start), 0.03 * agi if agi > 150000 else 0))


def compute(
    row,
    view,
    *,
    care=True,
    saver=True,
    withhold=True,
    tenant=True,
    subsidy=None,
    rounding=False,
    eligible_gift=True,
    vt_floor=True,
    after_tax=False,
    interest=True,
    qualifying_medical=True,
    midpoints=True,
    shared=False,
):
    home = "VA" if view == "column" else "VT"
    unit = row["filingUnit"]
    hh, over = row.get("household", {}), row.get("homeOverrides", {})
    people, kids = unit["adults"], unit["dependents"]
    k, n = len(kids), len(people)
    old = sum(p["age"] >= 65 for p in people)
    joint, head = n == 2, unit["filingStatus"] == "head-of-household"
    workers = worker_payments(home, unit)
    if after_tax:
        workers = [(g, p, 0, t) for g, p, h, t in workers]
    gross = sum(w[0] for w in workers)
    wages = [g - h - t for g, _, h, t in workers]
    fica = [g - h for g, _, h, t in workers]
    earned = sum(wages)
    pension = sum(p.get("annualQualifyingPension", 0) for p in people)
    ss = sum(p.get("socialSecurityBenefits", {}).get("gross", 0) for p in people)
    provisional = earned + pension + ss / 2
    # Pub. 915 Worksheet 1. Only RCC adds back a share of nontaxable benefits.
    lo, hi = (32000, 44000) if joint else (25000, 34000)
    taxable_ss = min(
        0.85 * ss, 0.5 * min(ss, max(0, min(hi, provisional) - lo)) + 0.85 * max(0, provisional - hi)
    )
    agi = earned + pension + taxable_ss
    rcc = agi + whole(0.75 * (ss - taxable_ss))
    owner = row["tenure"] == "owner"
    months = hh.get("qualifyingRentMonths", 12)
    # RCC-146. An explicit zero overrides the ACS proxy. A subsidized claim
    # uses actual unit rent and is not prorated a second time.
    paid = hh.get("monthlyQualifyingRent", housing(home)[1] / 12) * months
    rent = 0
    if tenant and not owner and (subsidy is not None or paid > 0):
        rent = award(n + k, rcc, months, view == "aligned", subsidy, rounding)
    if shared:
        rent /= 2
    bill, _, value = housing("VT")
    prop = (
        over.get("annualPropertyBill", hh.get("homeValue", housing(home)[2]) * bill / value) if owner else 0
    )
    # HS-122 senior parcel. The 2027 claim affects the FY 2028 bill only.
    if owner and old:
        prop = 250000 * (0.012 + 0.004)
    spend = hh.get(
        "annualTaxableSpending", sales_tax(home, unit, workers) / (0.0577 if home == "VA" else 0.0639)
    )
    sales = spend * over.get("combinedSalesPercent", 6.39) / 100
    county = gross * over.get("countyEffectivePercentOfGross", 0) / 100
    city = gross * over.get("cityEffectivePercentOfGross", 0) / 100
    _, q = common({**row, "state": home})
    gallons = hh["annualMiles"] * 1.609344 * 0.09 / 3.785411784 if "annualMiles" in hh else q["gallons"]
    if hh.get("litresPer100Km") == 0:
        gallons = 0
    lines = {
        "property": prop,
        "sales": sales,
        "county-income": county,
        "city-income": city,
        "federal-gasoline": gallons * 0.184,
        "state-gasoline": gallons * (181 * 0.3151 + 184 * 0.3126) / 365,
        "federal-social-security": sum(min(w, 184500) * 0.062 for w in fica),
        "federal-medicare": sum(fica) * 0.0145,
        "federal-additional-medicare": max(0, sum(fica) - (250000 if joint else 200000)) * 0.009,
        "vt-child-care-contribution": earned * 0.0011 if withhold else 0,
    }
    # Published EIC and income tax tables, then Form 2441 before Schedule 8812.
    eic = 0
    if earned and agi < ((26820, 58863, 65899) if joint else (19540, 51593, 58629))[k]:
        assert earned == agi
        eic = (table("p736-nm-eic", 10) | table("p736-vt-eic", 10))[earned // 50 * 50][4 * joint + k]
    std = (32200 if joint else 24150 if head else 16100) + old * (1650 if joint else 2050)
    enhanced = old * max(0, 6000 - 0.06 * max(0, agi - (150000 if joint else 75000)))
    ctc = max(0, 2200 * k - 50 * ceil(max(0, agi - (400000 if joint else 200000)) / 1000))
    expenses = unit.get("dependentCare", {}).get("persons", [])
    fees = sum(p["netExpenses"] for p in expenses) if care else 0
    basis = min(fees, 3000 * len(expenses), min(wages))
    rate = max(0.35, 0.5 - 0.01 * ceil(max(0, agi - 15000) / 2000))
    assert not basis or agi <= (150000 if joint else 75000)
    care_credit = min(whole(basis * rate), federal_tax(max(0, agi - std), joint, head))
    saving = 0
    if saver and joint and 60375 < agi <= 80500:
        saving = 0.1 * sum(min(2000, w[3] + p.get("roth401kAnnual", 0)) for p, w in zip(people, workers))
    # §5822(d)(3) tests §170-allowable contributions before the Vermont cap.
    gifts = hh.get("annualCharitableGifts", row.get("charity", 0)) if eligible_gift else 0
    allowable = max(0, min(gifts, 0.60 * agi) - 0.005 * agi)
    medical = hh.get("annualUnreimbursedMedical", row.get("medical", 0)) + sum(
        p - h for _, p, h, _ in workers
    )
    med = max(0, medical - 0.075 * agi) if qualifying_medical else 0
    exempt = taxable_ss * round(max(0, min(1, ((80000 if joint else 65000) - agi) / 10000)), 2)
    deductions = (15700 if joint else 11800 if head else 7850) + 1300 * old + 5400 * (n + k)
    assert med < deductions
    base = max(0, agi - exempt - deductions)
    pre = resident_tax(base, agi, joint, head, midpoints)
    gift_credit = min(pre, whole(0.05 * min(20000, allowable if vt_floor else gifts)))
    young = sum(p["age"] <= 6 for p in kids)
    credits = {
        "vt-child-credit": young * max(0, 1000 - 20 * ceil(max(0, agi - 125000) / 1000)),
        "vt-earned-income": whole(eic * (0.38 if kids else 1)),
        "vt-dependent-care": whole(care_credit * 0.72),
        "vt-renter-credit": rent,
        "vt-elderly-disabled": 0,
        "vt-veteran": 0,
        "vt-owner-property-credit": 0,
        "vt-general-charitable-credit": gift_credit,
    }
    # Only the charitable credit reduces withholding for these households.
    net = pre - sum(credits.values())
    paid = pre - gift_credit + county + city
    mortgage = hh.get("annualMortgageInterest", row.get("mortgageInterest", 0)) if interest else 0
    items = mortgage + allowable + med
    salt = min(40400, prop + max(paid, sales))
    standard = std + min(gifts, 2000 if joint else 1000)
    item = items + salt > standard
    assert not (basis and item)
    deduction = items + salt if item else standard
    taxable = max(0, agi - deduction - enhanced)
    regular = federal_tax(taxable, joint, head)
    amti = max(0, agi - (items if item else 0) - (140200 if joint else 90100))
    assert agi < 500000 and 0.26 * amti + 0.02 * max(0, amti - 244500) <= regular
    available = max(0, regular - care_credit - saving)
    additional = min(max(0, ctc - available), 1700 * k, 0.15 * max(0, earned - 2500))
    lines["federal-income"] = max(0, available - ctc) - additional - eic
    lines["state-income"] = net
    federal = dict(
        adjustedGrossIncome=agi,
        deduction=deduction,
        allowedSalt=salt if item else 0,
        taxableIncome=taxable,
        regularIncomeTax=regular,
        earnedIncomeCredit=eic,
        additionalChildTaxCredit=additional,
        childTaxCredit=min(ctc, available),
    )
    method = ("itemized-income-tax" if paid >= sales else "itemized-sales-tax") if item else "standard"
    return dict(
        lines=lines,
        credits=credits,
        total=sum(lines.values()),
        payment=paid,
        federal=federal,
        method=method,
        enhanced=enhanced,
        base=base,
        pre=pre,
        rcc=rcc,
        care=care_credit,
        saver=saving,
    )


def calculate(row, quantities, cells):
    a, b = (compute(row, v) for v in ("aligned", "home"))
    lines = a["lines"]
    for field, value in cells.items():
        if value is not None:
            assert abs(value - lines[field.replace("_", "-")]) < 0.0001
    # Hold the other PE refund terms fixed. The one-child head is in the EIC phaseout.
    care_refund = None
    if a["care"]:
        agi = a["federal"]["adjustedGrossIncome"]
        pe_eic = 0 if len(row["filingUnit"]["adults"]) == 2 else 4427 - 0.1598 * (agi - 23890)
        care_refund = a["credits"]["vt-child-credit"] + 0.38 * pe_eic + a["credits"]["vt-dependent-care"]
    return {
        "federal-income": lines["federal-income"],
        "federal-social-security": lines["federal-social-security"],
        "federal-medicare": lines["federal-medicare"],
        "federal-additional-medicare": lines["federal-additional-medicare"],
        "property": lines["property"],
        "county-income": 0,
        "city-income": 0,
        "default-county-income": 0,
        "default-city-income": 0,
        "default-local-refund": 0,
        "default-local-payment": 0,
        "default-state-payment": b["payment"],
        "default-vt-renter-credit": b["credits"]["vt-renter-credit"],
        "vt-child-care-contribution": lines["vt-child-care-contribution"],
        "vt-other-employee-payroll": 0,
        "vt-education-savings": 0,
        "vt-farm-income-averaging": 0,
        **a["credits"],
        "vt-tax-before-credits": a["pre"],
        "state-income": lines["state-income"],
        "default-state-income": b["lines"]["state-income"],
        "review-rent": a["credits"]["vt-renter-credit"],
        "review-weighted": b["credits"]["vt-renter-credit"],
        "review-gifts": a["pre"] - a["credits"]["vt-general-charitable-credit"]
        if row["profile"] == "single-high-itemizing"
        else None,
        "review-refund": care_refund,
    }
