"""2026 PIT-RES and shared DE/KY federal return. Inputs and publisher lines in p736-de-ky.md."""

import csv
from functools import cache
from math import floor, ceil
from worksheet import common, housing, sales_tables, sales_tax, source, FIPS, worker_payments


def whole(x):
    return floor(x + 0.5)


@cache
def spending(income, size):
    pops = {
        r[1]: int(r[-1])
        for r in csv.reader(source("p4-sa-census-counties.txt").splitlines())
        if r and r[0] == "040"
    }
    amounts = people = 0
    for code, (rate, bands) in sales_tables()[0].items():
        pop = pops[FIPS[code]]
        amounts += pop * next(c[size - 1] for low, c in reversed(bands) if income >= low) * 100 / rate
        people += pop
    assert people == 333154013
    return amounts / people


def delaware_tax(x):
    if x < 60000:
        x = 50 * (x // 50) + 25
    else:
        return whole(2943.50 + whole(6.6 * (x - 60000)) / 100)
    return whole(
        sum(
            max(0, min(x, hi) - lo) * rate
            for lo, hi, rate in [
                (2000, 5000, 0.022),
                (5000, 10000, 0.039),
                (10000, 20000, 0.048),
                (20000, 25000, 0.052),
                (25000, 60000, 0.0555),
            ]
        )
    )


def resident(people, wages, k, eic, care, items, domicile):
    n = len(people)
    ages = [p["age"] for p in people]
    pension = [p.get("annualQualifyingPension", 0) for p in people]
    inc = [w + max(0, p - (12500 if domicile else 0)) for w, p in zip(wages, pension)]
    options = []
    for split in [False, True] if n == 2 and min(inc) > 0 else [False]:
        parts = [[0], [1]] if split else [list(range(n))]
        bases = []
        for part in parts:
            size = len(part)
            x = sum(inc[i] for i in part)
            if (
                min(ages[i] for i in part) >= 60
                and x <= 10000 * size
                and sum(wages[i] for i in part) < 2500 * size
            ):
                x -= 2000 * size
            standard = 3250 * size + 2500 * sum(ages[i] >= 65 for i in part)
            item = whole(items * inc[part[0]] / sum(inc)) if split else whole(items)
            # Both spouses use the same method.
            use_items = items > 3250 * n + 2500 * sum(a >= 65 for a in ages)
            bases.append(max(0, x - (item if use_items else standard)))
        for first in range(k + 1) if split else [k]:
            taxes = [delaware_tax(x) for x in bases]
            personal = 0
            for i, part in enumerate(parts):
                claim = 110 * ((first, k - first)[i] + len(part) + sum(ages[j] >= 60 for j in part))
                personal += min(claim, taxes[i])
                taxes[i] = max(0, taxes[i] - claim)
            low, high = bases.index(min(bases)), bases.index(max(bases))
            offset = min(taxes[low], whole(care / 2))
            taxes[low] -= offset
            nr, ref = min(taxes[high], whole(0.2 * eic)), whole(0.045 * eic)
            credits = {
                "de-personal-credit": personal,
                "de-dependent-care": offset,
                "de-ordinary-housing-relief-default": 0,
                "de-eitc-election:nonrefundable": nr if nr > ref else 0,
                "de-eitc-election:refundable": ref if nr <= ref else 0,
            }
            options.append((sum(taxes) - max(nr, ref), credits))
    return min(options, key=lambda opt: opt[0])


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


def compute(
    row,
    view,
    *,
    care=True,
    saver=True,
    withhold=True,
    relief=True,
    domicile=True,
    after_tax=False,
    eligible_gift=True,
    interest=True,
    qualifying_medical=True,
    ky_return=None,
    local_rates=None,
    fuel_rate=0.23,
    local_net=False,
    local_zero=False,
    full_city=False,
):
    code = row["state"]
    de = code == "DE"
    assert de or (code == "KY" and ky_return and local_rates)
    home = row.get("home", "US-" + code)[3:]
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
    lo, hi = (32000, 44000) if joint else (25000, 34000)
    taxable_ss = min(
        0.85 * ss, 0.5 * min(ss, max(0, min(hi, provisional) - lo)) + 0.85 * max(0, provisional - hi)
    )
    agi = earned + pension + taxable_ss
    owner = row["tenure"] == "owner"
    bill, _, value = housing(code)
    prop = (
        over.get("annualPropertyBill", hh.get("homeValue", housing(home)[2]) * bill / value) if owner else 0
    )
    if owner and old:
        prop = (2000 - 500 * relief) if de else (249100 - 49100 * relief) * 0.008
    if home == "DE":
        spend = spending(earned + pension + ss, n + k)
    else:
        spend = sales_tax(home, unit, workers) * 100 / sales_tables()[1][home]
    spend = hh.get("annualTaxableSpending", spend)
    sales = spend * over.get("combinedSalesPercent", 0 if de else 6) / 100
    cr, ci = (0, 0.0125 * 73512 / 1059952) if de else local_rates()
    if full_city and de:
        ci = 0.0125
    if view == "aligned" or local_zero:
        cr = ci = 0
    base = earned if local_net else gross
    county = base * over.get("countyEffectivePercentOfGross", cr * 100) / 100
    city_base = sum(fica) if de and not local_net and "cityEffectivePercentOfGross" not in over else base
    city = city_base * over.get("cityEffectivePercentOfGross", ci * 100) / 100
    _, q = common({**row, "state": home})
    gallons = hh["annualMiles"] * 1.609344 * 0.09 / 3.785411784 if "annualMiles" in hh else q["gallons"]
    if hh.get("litresPer100Km") == 0:
        gallons = 0
    covered = sum(min(w, 184500) for w in fica)
    leave = covered * 0.004 if de and withhold else 0
    lines = {
        "property": prop,
        "sales": sales,
        "county-income": county,
        "city-income": city,
        "federal-gasoline": gallons * 0.184,
        "state-gasoline": gallons * fuel_rate,
        "federal-social-security": covered * 0.062,
        "federal-medicare": sum(fica) * 0.0145,
        "federal-additional-medicare": max(0, sum(fica) - (250000 if joint else 200000)) * 0.009,
        ("de-full-coverage-state-plan" if de else "ky-employee-payroll-zero"): leave,
    }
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
    gifts = hh.get("annualCharitableGifts", row.get("charity", 0)) if eligible_gift else 0
    allowable = max(0, min(gifts, 0.60 * agi) - 0.005 * agi)
    medical = hh.get("annualUnreimbursedMedical", row.get("medical", 0)) + sum(
        p - h for _, p, h, _ in workers
    )
    med = max(0, medical - 0.075 * agi) if qualifying_medical else 0
    mortgage = hh.get("annualMortgageInterest", row.get("mortgageInterest", 0)) if interest else 0
    items = mortgage + allowable + med
    if de:
        net, credits = resident(people, wages, k, eic, care_credit, items + prop, domicile)
    else:
        net, credits = ky_return(people, wages, agi, k, care_credit, mortgage + whole(allowable))
    paid = max(0, net + credits.get("de-eitc-election:refundable", 0)) + county + city
    salt = min(40400, prop + max(paid + leave, sales))
    standard = std + min(gifts, 2000 if joint else 1000)
    item = items + salt > standard
    if item and paid + leave >= sales:
        paid += leave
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
        spend=spend,
    )


def hand_rows(price, row, quantities, cells):
    result = {}
    for view, prefix in [("aligned", ""), ("home", "default-")]:
        r = price(row, view)
        lines = r["lines"]
        for name in ["county-income", "city-income", "state-income", "federal-income"]:
            result[prefix + name] = lines[name]
        result[prefix + "local-refund"] = 0
        result[prefix + "state-refund"] = r["credits"].get("de-eitc-election:refundable", 0)
        local = lines["county-income"] + lines["city-income"]
        result[prefix + "state-payment"] = r["payment"] - local
        result[prefix + "salt"] = r["federal"]["allowedSalt"]
        if not prefix:
            result.update({k.replace(":", "-"): v for k, v in r["credits"].items()})
            for name in ["de-full-coverage-state-plan", "ky-employee-payroll-zero", "property", "sales"]:
                if name in lines:
                    result[name] = lines[name]
            result["state_gasoline"] = lines["state-gasoline"]
    return result


def calculate(row, quantities, cells):
    assert row["state"] == "DE"
    return hand_rows(compute, row, quantities, cells)
