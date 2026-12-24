"""2026 MD launch fixtures only. Supply household inputs, never priced tax lines."""

from functools import cache
from math import ceil, floor
import json
import re
from worksheet import common, housing, sales_tax, source, worker_payments


@cache
def joint_standard():
    # §10-217(c). Each price index average runs from September through August.
    text = source("p4-sa-bls-chained-cpi.txt")
    data = json.loads(text[text.index("{") :])["Results"]["series"][0]["data"]
    values = {(int(r["year"]), int(r["period"][1:])): float(r["value"]) for r in data}

    def index(year):
        return sum(values[year - (m > 8), m] for m in range(1, 13)) / 12

    return 6700 + 50 * floor(6700 * (index(2025) / index(2024) - 1) / 50)


def whole(x):
    return floor(x + 0.5)


@cache
def weights():
    people = re.findall(r"^050,24,(\d+),Maryland,([^,]+),(\d+)", source("p4-sa-census-counties.txt"), re.M)
    rates = source("p4-sa-md-withholding.txt").splitlines()[88:112]
    assert len(people) == len(rates) == 24 and sum(int(n) for _, _, n in people) == 6265347
    # Same order by county FIPS, with Baltimore City last. Unrounded flat levies.
    bills = {}
    for (code, name, n), line in zip(people, rates, strict=True):
        label = name if code == "005" else name.removesuffix(" County")
        assert line.replace("’", "'").lower().startswith(label.lower() + " ")
        if code == "003":
            assert line.startswith("Anne Arundel")
            tax = whole(50000 * 0.027 + (68425 - 50000) * 0.0294)
            assert f"68,400 68,450 {tax:,} 1,847" in source("p4-sa-fix-md-complete-tables.txt")
        elif code == "021":
            assert line.startswith("Frederick")
            tax = 68400 * 0.0296
        else:
            tax = 68400 * float(line.split()[-1].rstrip("%")) / 100
        bills[code] = int(n) * tax
    city = bills.pop("510")
    return tuple(v / (6265347 * 75000) for v in (sum(bills.values()), city))


def pension_local(total, pension, single):
    """Resident average of the Form 502 line 28 tax added by the taxable pension (#1157), county then city.

    Only for returns without a local earned income or poverty credit.
    """
    people = re.findall(r"^050,24,(\d+),Maryland,[^,]+,(\d+)", source("p4-sa-census-counties.txt"), re.M)
    rates = source("p4-sa-md-withholding.txt").splitlines()[88:112]
    before = max(0, total - pension)
    assert single and 50000 < before and total < 150000
    added = {}
    for (code, n), line in zip(people, rates, strict=True):
        bills = []
        for taxable in (before, total):
            if code == "003":  # The local table under $100,000 taxes the midpoint of each $50 row.
                row = taxable // 50 * 50 + 25 if taxable < 100000 else taxable
                bills.append(row * 0.027 + (row - 50000) * 0.0024)
            elif code == "021":  # One rate on the whole amount
                bills.append(taxable * 0.0296)
            else:
                bills.append(taxable * float(line.split()[-1].rstrip("%")) / 100)
        added[code] = int(n) * (whole(bills[1]) - whole(bills[0])) / 6265347
    city = added.pop("510")
    return sum(added.values()), city


def schedule(base, bands):
    return sum(max(0, base - start) * increase for start, increase in bands)


def federal_tax(t, joint, head):
    # Delta rates for the occupied brackets, midpoint rows below $100,000.
    if not t:
        return 0
    x = t // 50 * 50 + 25 if t < 100000 else t
    if head:
        assert x < 67450
        bands = [(17700, 0.02)]
    else:
        scale = 2 if joint else 1
        bands = [
            (b * scale, r)
            for b, r in ((12400, 0.02), (50400, 0.10), (105700, 0.02), (201775, 0.08), (256225, 0.03))
        ]
    tax = schedule(x, [(0, 0.10), *bands])
    return whole(tax) if t < 100000 else tax


def md_tax(t, single):
    if t < 50:
        return 0
    if t < 100000:
        assert t >= 3000
        return whole(90 + 0.0475 * (t // 50 * 50 + 25 - 3000))
    assert t < 500000
    cutoffs = (100000, 125000, 150000, 250000) if single else (150000, 175000, 225000, 300000)
    return whole(90 + 0.0475 * (t - 3000) + sum(max(0, t - b) for b in cutoffs) * 0.0025)


def htc(tax, assessment, income):
    contribution = schedule(income, [(8000, 0.04), (12000, 0.025), (16000, 0.025)])
    benefit = tax * min(1, 300000 / assessment) - contribution
    return whole(benefit) if benefit >= 1 and income <= 60000 else 0


def rtc(rent, income, older, children, size):
    if not older and (not children or income >= 15650 + 5500 * (size - 1)):
        return 0
    benefit = 0.15 * rent - schedule(income, [(4000, 0.025), (8000, 0.03)])
    return min(1000, whole(benefit)) if benefit >= 1 else 0


def compute(row, view, *, care=True, saver=True, claims=True, joint_std=None, exclude=False, utilities=0):
    # For the MA-home comparison, change shared quantities only.
    home = "MA" if view == "column" else "MD"
    unit = row["filingUnit"]
    people, kids = unit["adults"], unit["dependents"]
    n, k = len(people), len(kids)
    joint, head = n == 2, unit["filingStatus"] == "head-of-household"
    single = not joint and not head
    workers = worker_payments(home, unit)
    wages = [g - h - tr for g, _, h, tr in workers]
    gross = sum(w[0] for w in workers)
    ss = [a.get("socialSecurityBenefits", {}).get("gross", 0) for a in people]
    pensions = [a.get("annualQualifyingPension", 0) for a in people]
    old = sum(a["age"] >= 65 for a in people)
    earned = sum(wages)
    provisional = earned + sum(pensions) + sum(ss) / 2
    lo, hi = (32000, 44000) if joint else (25000, 34000)
    included = min(
        0.85 * sum(ss),
        0.5 * min(sum(ss), max(0, min(provisional, hi) - lo)) + 0.85 * max(0, provisional - hi),
    )
    agi = earned + sum(pensions) + included
    prior = gross + sum(pensions) + sum(ss) - (sum(w[2] for w in workers) if exclude else 0)
    hh, overrides = row.get("household", {}), row.get("homeOverrides", {})
    owner = row["tenure"] == "owner"
    bill, _, value = housing("MD")
    _, rent, market = housing(home)
    assessment = hh.get("homeValue", market)
    prop = overrides.get("annualPropertyBill", assessment * bill / value) if owner else 0
    if owner and old:
        prop = 3000 - (htc(3000, 300000, 40000) if claims else 0)
    credit = 0
    if owner and not overrides.get("propertyReliefAlreadyIncluded", True) and claims:
        credit = htc(prop, assessment, prior)
    # The launch proxy stands for occupancy rent. Only the alternatives treat it as a bundled lease.
    assert utilities in (0, 6, 12, 18)
    occupancy = rent * (100 - utilities) / 100
    if "monthlyQualifyingRent" in hh:
        occupancy = hh["monthlyQualifyingRent"] * hh["qualifyingRentMonths"]
    tenant = rtc(occupancy, prior, old, k, n + k) if claims and not owner else 0
    spending = hh.get(
        "annualTaxableSpending", sales_tax(home, unit, workers) / (0.0625 if home == "MA" else 0.06)
    )
    sales = spending * overrides.get("combinedSalesPercent", 6) / 100
    _, q = common({**row, "state": home})
    gallons = hh["annualMiles"] * 1.609344 * 0.09 / 3.785411784 if "annualMiles" in hh else q["gallons"]
    if hh.get("litresPer100Km") == 0:
        gallons = 0
    lines = {
        "property": prop,
        "sales": sales,
        "federal-gasoline": gallons * 0.184,
        "state-gasoline": gallons * (181 * 0.4621 + 184 * 0.4681) / 365,
        "md-no-2026-famli-contribution": 0,
        "federal-social-security": sum(0.062 * min(184500, g - h) for g, _, h, _ in workers),
        "federal-medicare": sum(0.0145 * (g - h) for g, _, h, _ in workers),
        "federal-additional-medicare": 0.009
        * max(0, sum(g - h for g, _, h, _ in workers) - (250000 if joint else 200000)),
    }
    # Published EIC cells. All other earned incomes exceed their applicable maxima or are zero.
    key = (joint, k, earned // 50 * 50)
    eic = 0
    for line in source("p736-nm-eic.txt").splitlines():
        if line.startswith(f"{key[2]:,} ") and len(line.split()) == 10:
            eic = int(line.split()[2 + 4 * joint + k].replace(",", ""))
    if not k and old == n:  # Pub. 596 Rule 11, including the no-benefits filing controls
        eic = 0
    elif not eic:
        assert not earned or agi >= ((26820, 58863, 65899) if joint else (19540, 51593, 58629))[k]
    fees = sum(p["netExpenses"] for p in unit.get("dependentCare", {}).get("persons", [])) if care else 0
    basis = min(fees, 3000 * k, min(wages))
    ctc = max(0, 2200 * k - 50 * ceil(max(0, agi - (400000 if joint else 200000)) / 1000))
    saving = 0
    if saver and joint and 60375 < agi <= 80500:
        saving = 0.1 * sum(min(2000, w[3] + a.get("roth401kAnnual", 0)) for w, a in zip(workers, people))
    std = (32200 if joint else 24150 if head else 16100) + old * (1650 if joint else 2050)
    enhanced = old * max(0, 6000 - 0.06 * max(0, agi - (150000 if joint else 75000)))
    floor_income = earned + sum(pensions) < std  # §10-805 excludes Social Security
    gifts = hh.get("annualCharitableGifts", row.get("charity", 0))
    medical = hh.get("annualUnreimbursedMedical", row.get("medical", 0))
    medical += sum(p - h for _, p, h, _ in workers)
    items = (
        hh.get("annualMortgageInterest", row.get("mortgageInterest", 0))
        + max(0, gifts - 0.005 * agi)
        + max(0, medical - 0.075 * agi)
    )
    md_cols = [w + max(0, p - max(0, 40600 - b)) for w, p, b in zip(wages, pensions, ss)]
    md_agi = sum(md_cols) - basis - (min(1200, min(md_cols)) if joint else 0)
    excess = agi - (100000 if single else 150000)
    allowance = 3200 if excess <= 0 else 1600 if excess <= 25000 else 800 if excess <= 50000 else 0
    exemptions = (n + k) * allowance + 1000 * old
    county, city = weights()
    options = []
    for method, itemize in [
        ("standard", False),
        ("income", False),
        ("income", True),
        ("sales", False),
        ("sales", True),
    ]:
        # The state deduction removes income payments. SALT never caps the winning itemization.
        md_ded = 3400 if single else (joint_std if joint_std is not None else joint_standard())
        if itemize:
            md_ded = max(
                0,
                whole(items + prop + (sales if method == "sales" else 0))
                - whole(0.075 * max(0, agi - 200000)),
            )
        taxable = max(0, md_agi - md_ded - exemptions)
        pre = 0 if floor_income else md_tax(taxable, single)
        nr = min(pre, whole(eic * (1 if single else 0.5)))
        refund = max(0, whole(eic * (1 if single else 0.45)) - pre)
        child = sum(a["age"] < 6 for a in kids) * max(0, 500 - 50 * ceil(max(0, agi - 15000) / 1000))
        senior = (1750 if old == 2 else 1000) if old and agi <= (100000 if single else 150000) else 0
        # No line 23 award. All rows with positive residual tax exceed the poverty limit.
        assert pre == nr or agi > 15960 + 5680 * (n + k - 1)
        # Form 502 lines 28–31. No optional refund under §10-704(d)(2).
        local_bill = 0 if floor_income else whole(0.032 * taxable)
        local_eic = min(local_bill, whole(0.32 * eic))
        if floor_income:
            county_tax = city_tax = 0
        elif view == "aligned":
            county_tax, city_tax = local_bill - local_eic, 0
        else:
            county_tax = gross * overrides.get("countyEffectivePercentOfGross", county * 100) / 100
            city_tax = gross * overrides.get("cityEffectivePercentOfGross", city * 100) / 100
            pension_base = min(taxable, sum(max(0, p - max(0, 40600 - b)) for p, b in zip(pensions, ss)))
            if pension_base:
                assert not local_eic and agi > 15960 + 5680 * (n + k - 1)
                added = pension_local(taxable, pension_base, single)
                county_tax += added[0] if "countyEffectivePercentOfGross" not in overrides else 0
                city_tax += added[1] if "cityEffectivePercentOfGross" not in overrides else 0
        state = pre - nr - min(senior, pre - nr) - child - refund
        # No care fixture can win by itemizing. Both keep the same credit in both passes.
        award = 0
        if basis:
            federal_care = min(basis * (0.35 if joint else 0.40), federal_tax(agi - std, joint, head))
            steps = ceil(max(0, agi - (50000 if joint else 30000)) / (3000 if joint else 2000))
            award = whole(federal_care * 0.32 * (1 - steps * 0.01))
            assert award < pre
            state -= min(award, pre - nr)
        paid = max(0, state) + county_tax + city_tax
        salt = min(40400, prop + (paid if method == "income" else sales)) if method != "standard" else 0
        deduction = std + min(gifts, 2000 if joint else 1000) if method == "standard" else items + salt
        ft = max(0, agi - deduction - enhanced)
        regular = federal_tax(ft, joint, head)
        care_credit = min(regular, basis * (0.35 if joint else 0.40))
        available = max(0, regular - care_credit - saving)
        additional = min(max(0, ctc - available), 1700 * k, 0.15 * max(0, earned - 2500))
        net = max(0, available - ctc) - additional - eic
        result = {
            **lines,
            "county-income": county_tax,
            "city-income": city_tax,
            "federal-income": net,
            "state-income": state - credit - tenant,
        }
        options.append(
            dict(
                lines=result,
                total=sum(result.values()),
                payment=paid,
                method=method,
                itemize=itemize,
                taxable=taxable,
                pre=pre,
                nr=nr,
                refund=refund,
                child=child,
                rtc=tenant,
                htc=credit,
                agi=agi,
                ft=ft,
                deduction=deduction,
                enhanced=enhanced,
                salt=salt,
                regular=regular,
                additional=additional,
                eic=eic,
                care=care_credit,
                senior=min(senior, pre - nr),
                local_bill=local_bill,
                local_eic=local_eic,
                md_care=min(award, pre - nr),
                saver=saving,
            )
        )
    best = min(options, key=lambda r: r["total"])
    assert best["salt"] < 40400 and (not basis or best["method"] == "standard")
    # Upper bound with SALT, ordinary and enhanced standard deductions excluded.
    assert agi < 500000
    amti = max(0, agi - (items if best["method"] != "standard" else 0) - (140200 if joint else 90100))
    assert 0.26 * amti + 0.02 * max(0, amti - 244500) <= best["regular"]
    return best


def calculate(row, quantities, cells):
    assert row["county"] == "ALLEGANY_COUNTY_MD"
    if row.get("seniorResidence"):
        parcel = row["seniorResidence"]
        assert parcel["levies"] == [{"taxableValue": 300000, "mills": 10}]
        assert parcel["priorRefundIncome"] == 40000 and parcel["ordinaryPrivatePension"]
    aligned, home = compute(row, "aligned"), compute(row, "home")
    lines = aligned["lines"]
    for name, amount in cells.items():
        if amount is not None:
            assert abs(amount - lines[name.replace("_", "-")]) < 0.0001

    # Same Maryland elections and credits on these fixtures. The local payment changes
    # federal itemization. HTC on the senior parcel is already in the net property bill.
    for field in ("taxable", "pre", "nr", "refund", "child", "rtc", "htc", "senior", "md_care"):
        assert aligned[field] == home[field]
    income_refund = aligned["refund"] + aligned["child"]
    result = {
        "property": lines["property"],
        "md-no-2026-famli-contribution": 0,
        "md-homeowners-credit": aligned["htc"],
        "md-renters-credit": aligned["rtc"],
        "md-eitc-reconciliation-nonrefundable": aligned["nr"],
        "md-eitc-reconciliation-refundable": aligned["refund"],
        "md-child-credit": aligned["child"],
        "md-senior-credit": aligned["senior"],
        "md-poverty-credit": 0,
        "md-dependent-care-nonrefundable": aligned["md_care"],
        "md-dependent-care-refundable": 0,
        "md-htc-in-bill": htc(3000, 300000, 40000)
        if row.get("seniorResidence") and row["tenure"] == "owner"
        else 0,
        "md-taxable": aligned["taxable"],
        "md-before-credits": aligned["pre"],
        "federal-eic": aligned["eic"],
        "md-local-bill": aligned["local_bill"],
        "md-local-eic": aligned["local_eic"],
        "review-county": aligned["local_bill"] - aligned["local_eic"],
        "review-refund": income_refund,
        "md-schedule-1a": aligned["enhanced"],
    }
    for field in ("federal-social-security", "federal-medicare", "federal-additional-medicare"):
        result[field] = lines[field]
    for prefix, ref in (("", aligned), ("default-", home)):
        for field in ("county-income", "city-income", "state-income", "federal-income"):
            result[prefix + field] = ref["lines"][field]
        result[prefix + "local-refund"] = 0
        result[prefix + "state-refund"] = income_refund + ref["rtc"] + ref["htc"]
        result[prefix + "state-payment"] = max(0, ref["lines"]["state-income"] + ref["rtc"] + ref["htc"])
        result[prefix + "federal-deduction"] = ref["deduction"]
        result[prefix + "federal-taxable"] = ref["ft"]
        result[prefix + "federal-salt"] = ref["salt"]
        result[prefix + "annual"] = ref["total"]
    return result
