"""Resident launch cases and one-edit variants only. No engine or PE results."""

import json
from functools import cache
from math import ceil, floor
from worksheet import common, housing, sales_tax, source, worker_payments


def usd(x):
    return floor(x + 0.5 + 1e-9)


def fraction(x):
    return usd(10000 * min(1, max(0, x))) / 10000


@cache
def index(year):
    data = json.loads(source("p4-ne-fix-bls-api.txt").split("===\n\n")[-1])
    series = data["Results"]["series"][0]
    values = [
        float(x["value"])
        for x in series["data"]
        if (year - 1, "M06") < (int(x["year"]), x["period"]) <= (year, "M06")
    ]
    assert len(values) == 12 and series["seriesID"] == "SUUR0000SA0"
    return sum(values) / 12


def indexed(base, year, step):
    return floor(base * index(2025) / index(year) / step) * step


@cache
def table(name, cols):
    entries = {}
    for line in source(name + ".txt").splitlines():
        fields = line.replace(",", "").split()
        if len(fields) == cols and all(x.isdigit() for x in fields):
            low, high, *values = map(int, fields)
            if high == low + 50:
                entries[low] = values
    return entries


def federal_tax(income, joint, head):
    if not income:
        return 0
    if income < 100000:
        return table("p672-tax-table", 6)[income // 50 * 50][1 if joint else 3 if head else 0]
    half = income / (1 + joint)
    if joint and income <= 100800:
        return 2480 + 0.12 * (income - 24800)
    if half <= 105700:
        assert joint and half > 50400
        return 2 * (5800 + 0.22 * (half - 50400))
    assert not head and 105700 < half < 403550
    return (1 + joint) * (
        17966 + 0.24 * (half - 105700) + 0.08 * max(0, half - 201775) + 0.03 * max(0, half - 256225)
    )


def child_match(allowed, regular, star):
    total = regular + star
    if not total:
        return 0
    return sum(
        usd(usd(allowed * fraction(fee / total)) * rate) for fee, rate in ((regular, 0.25), (star, 0.50))
    )


def split(tax, child, adult):
    payments = {}
    for kind, amount in (("child", child), ("adult", adult)):
        refundable = min(amount, 500)
        offset = min(tax, amount - refundable)
        payments["me-" + kind + "-dependent-care:refundable"] = refundable
        payments["me-" + kind + "-dependent-care:nonrefundable"] = offset
        tax -= offset
    return payments


def combined_sales(joint, kids, receipts):
    # Schedule PTFC/STFC line 17 indexes the total before flooring to $5.
    extra = min(2, max(0, kids - (not joint)))
    base = (175 + 25 * extra) * 1279 // 5000 * 5
    steps = ceil(max(0, receipts - (52100 if joint else 39050)) / (1000 if joint else 750))
    return max(0, base - (20 if joint else 15) * steps)


def compute(
    row,
    *,
    after=False,
    gross_pfml=False,
    worker=True,
    care=True,
    saver=True,
    gifts=True,
    medical=True,
    interest=True,
    utilities=None,
    relief=True,
    pension_ok=True,
    dependent=None,
    pe_index=False,
    prior_care=False,
    parcel=True,
):
    u = row["filingUnit"]
    people, kids = u["adults"], u["dependents"]
    n, k = len(people), len(kids)
    joint, head = n == 2, u["filingStatus"] == "head-of-household"
    status = 2 if joint else 1 if head else 0
    old = sum(p["age"] >= 65 for p in people)
    home = row.get("home", "US-ME")[-2:]
    hh, over = row.get("household", {}), row.get("homeOverrides", {})
    workers = worker_payments(home, u)
    if after:
        workers = [(g, p, 0, t) for g, p, h, t in workers]
    gross = sum(g for g, _, _, _ in workers)
    fica = [g - h for g, _, h, _ in workers]
    wages = [g - h - t for g, _, h, t in workers]
    earned = sum(wages)
    leave = sum(min(184500, g if gross_pfml else g - h) * 0.005 for g, _, h, t in workers) if worker else 0
    pensions = [p.get("annualQualifyingPension", 0) for p in people]
    benefits = [p.get("socialSecurityBenefits", {}).get("gross", 0) for p in people]
    ss = sum(benefits)
    low, high = (32000, 44000) if joint else (25000, 34000)
    prov = earned + sum(pensions) + ss / 2
    ss_tax = min(0.85 * ss, 0.5 * min(ss, max(0, min(prov, high) - low)) + 0.85 * max(0, prov - high))
    agi = earned + sum(pensions) + ss_tax
    receipts = agi + ss - ss_tax
    ratio = fraction((agi - indexed((125000, 187500, 250000)[status], 2024, 50)) / 100000)
    rooms = [min(p, max(0, 49824 - b)) for p, b in zip(pensions, benefits)]
    subtraction = sum(x - usd(x * ratio) for x in rooms) if pension_ok else 0
    maine = agi - ss_tax - subtraction

    owner = row["tenure"] == "owner"
    bill, _, value = housing("ME")
    prop = (
        over.get("annualPropertyBill", hh.get("homeValue", housing(home)[2]) * bill / value) if owner else 0
    )
    if owner and old:
        prop = (225000 - (25000 if parcel else 0)) * 0.015
    rent = hh.get("monthlyQualifyingRent", housing(home)[1] / 12) * hh.get("qualifyingRentMonths", 12)
    included = "monthlyQualifyingRent" not in hh if utilities is None else utilities
    equivalent = usd((rent - (usd(0.15 * rent) if included else 0)) * 0.15)
    paid = usd(prop) if owner else equivalent
    limit = (
        indexed(4000, 2023, 50) if old else 2600 if not status else 4150 if k >= (1 if joint else 2) else 3350
    )
    ptfc = min(2000 if old else 1500, max(0, min(limit, paid) - usd(0.04 * receipts)))
    extra = min(2, max(0, k - head))
    st_base = (155, 220, 220)[status] + extra * 30
    steps = ceil(max(0, receipts - (26050, 39050, 52100)[status]) / (500, 750, 1000)[status])
    stfc = max(0, st_base - (10, 15, 20)[status] * steps)
    if pe_index and status:
        stfc = combined_sales(joint, k, receipts)
    multiplier = k + sum(p["age"] < 6 for p in kids)
    unit = dependent if dependent is not None else 310 if pe_index else indexed(300, 2023, 5)
    dep = max(
        0,
        unit * multiplier
        - 20 * ceil(max(0, maine - indexed((100000, 125000, 150000)[status], 2024, 50)) / 500),
    )
    eic = 0
    if earned and agi < ((26820, 58863, 65899) if joint else (19540, 51593, 58629))[k]:
        assert agi == earned
        eic = (table("p736-nm-eic", 10) | table("p736-vt-eic", 10))[earned // 50 * 50][4 * joint + k]
    credits = {
        "me-property-fairness": ptfc if relief else 0,
        "me-sales-fairness-" + u["filingStatus"]: stfc,
        "me-dependent-credit": dep,
        "me-earned-income": usd(eic * (0.25 if kids else 0.5)),
    }

    spend = hh.get("annualTaxableSpending", sales_tax(home, u, workers) / (0.06 if home == "MD" else 0.055))
    sales = spend * over.get("combinedSalesPercent", 5.5) / 100
    county = gross * over.get("countyEffectivePercentOfGross", 0) / 100
    city = gross * over.get("cityEffectivePercentOfGross", 0) / 100
    _, q = common({**row, "state": home})
    gallons = q["gallons"] if "annualMiles" not in hh else hh["annualMiles"] * 1.609344 * 0.09 / 3.785411784
    if hh.get("litresPer100Km") == 0:
        gallons = 0
    lines = {
        "sales": sales,
        "property": prop,
        "county-income": county,
        "city-income": city,
        "federal-gasoline": gallons * 0.184,
        "state-gasoline": gallons * 0.31452,
        "federal-social-security": sum(min(w, 184500) * 0.062 for w in fica),
        "federal-medicare": sum(fica) * 0.0145,
        "federal-additional-medicare": max(0, sum(fica) - (250000 if joint else 200000)) * 0.009,
        "me-pfml": leave,
    }
    cash = hh.get("annualCharitableGifts", row.get("charity", 0)) if gifts else 0
    gift = max(0, min(cash, 0.6 * agi) - 0.005 * agi)
    mortgage = hh.get("annualMortgageInterest", row.get("mortgageInterest", 0)) if interest else 0
    expense = hh.get("annualUnreimbursedMedical", row.get("medical", 0)) + sum(
        p - h for _, p, h, t in workers
    )
    med = max(0, expense - 0.075 * agi) if medical else 0
    std = (16100, 24150, 32200)[status] + old * (1650 if joint else 2050) + min(n * 1000, cash)
    enhanced = old * max(0, 6000 - 0.06 * max(0, agi - (150000 if joint else 75000)))
    ctc = max(0, k * 2200 - 50 * ceil(max(0, agi - (400000 if joint else 200000)) / 1000))
    saving = 0
    if saver and joint and 60375 < agi <= 80500:
        saving = 0.1 * sum(
            min(2000, t + p.get("roth401kAnnual", 0)) for p, (_, _, _, t) in zip(people, workers)
        )
    persons = u.get("dependentCare", {}).get("persons", [])
    fees = sum(p["netExpenses"] for p in persons)
    care_basis = min(min(wages), fees, 3000 * len(persons)) if care else 0
    rate = max(0.35, 0.5 - 0.01 * ceil(max(0, agi - 15000) / 2000))
    assert not fees or agi <= (150000 if joint else 75000)
    allowed = min(usd(rate * care_basis), federal_tax(max(0, agi - std), joint, head))
    provider = u.get("meCareProviderExpenses", {"regular": 0, "star5": 0})
    assert sum(provider.values()) == fees and not u.get("meAdultCareExpenses")
    match = usd(max(0.20, rate - 0.15) * care_basis) if prior_care else allowed
    child = child_match(match, provider["regular"], provider["star5"])

    # Schedule 2 requires federal itemization. Check standard and both SALT choices.
    results = []
    for method in ("standard", "itemized-income-tax", "itemized-sales-tax"):
        item = method != "standard"
        base = (15700, 23550, 31400)[status] + old * (1650 if joint else 2050)
        if item:
            base = max(base, usd(min(37100, gift + mortgage + prop) + med))
        phase = fraction((maine - (102250, 153400, 204550)[status]) / (75000, 112500, 150000)[status])
        ded = base - usd(base * phase)
        ep = fraction((maine - (341000, 375050, 409150)[status]) / 125000)
        ex = n * 5300 - usd(n * 5300 * ep)
        taxable = max(0, maine - ded - ex)
        lo, mid, hi, top = (
            (27400, 1589, 64850, 4117),
            (41100, 2384, 97300, 6178),
            (54850, 3181, 129750, 8237),
        )[status]
        pre = usd(
            0.058 * taxable
            if taxable < lo
            else mid + 0.0675 * (taxable - lo)
            if taxable < hi
            else top + 0.0715 * (taxable - hi)
        )
        awards = {**credits, **split(pre, child, 0)}
        net = pre - sum(awards.values())
        withheld = pre - sum(v for k, v in awards.items() if k.endswith(":nonrefundable"))
        payment = withheld + county + city + (leave if method == "itemized-income-tax" else 0)
        salt = min(40400, prop + (sales if method == "itemized-sales-tax" else payment)) if item else 0
        deductions = gift + mortgage + med + salt if item else std
        if item and deductions <= std and results[0]["lines"]["state-income"] <= net:
            continue
        fedbase = max(0, agi - deductions - enhanced)
        regular = federal_tax(fedbase, joint, head)
        amti = max(0, agi - (gift + mortgage + med if item else 0) - (140200 if joint else 90100))
        amt = max(0, 0.26 * amti + 0.02 * max(0, amti - 244500) - regular)
        available = max(0, regular + amt - saving - allowed)
        additional = min(max(0, ctc - available), k * 1700, 0.15 * max(0, earned - 2500))
        fed = max(0, available - ctc) - additional - eic
        amounts = {**lines, "state-income": net, "federal-income": fed}
        results.append(
            dict(
                total=sum(amounts.values()),
                lines=amounts,
                credits=awards,
                base=dict(adjustedGrossIncome=maine, deduction=ded, exemptions=ex, taxableIncome=taxable),
                federal=dict(
                    adjustedGrossIncome=agi,
                    taxableIncome=fedbase,
                    regularIncomeTax=regular,
                    alternativeMinimumTax=amt,
                    earnedIncomeCredit=eic,
                    allowedSalt=salt,
                    deduction=deductions,
                    additionalChildTaxCredit=additional,
                    childTaxCredit=min(ctc, available),
                ),
                payment=payment,
                method=method,
                care=allowed,
                pre=pre,
                paid=paid,
            )
        )
    best = min(results, key=lambda r: r["total"])
    assert not fees or best["method"] == "standard"
    return best


def adjustments(row, r, workers):
    """Absolute replacements for the three affected PE lines. No CSV or app inputs."""
    unit = row["filingUnit"]
    wages = sum(g - h for g, _, h, _ in workers)
    awards = r["credits"]
    # The pin caps gross pay per person. A qualified premium has no impact
    # when the worker's remaining wages still reach the cap.
    leave = r["lines"]["me-pfml"] if any(h and g - h < 184500 for g, _, h, _ in workers) else None
    refund = net = None
    if awards["me-dependent-credit"]:
        # Retain the continuous PE EIC and property terms on precisely these
        # six profiles. They are below the dependent phaseout and have no pensions.
        joint = len(workers) == 2
        kids = len(unit["dependents"])
        assert wages == r["base"]["adjustedGrossIncome"]
        if kids == 1:
            assert not joint and wages >= 23890
            eitc = max(0, 4427 - 0.1598 * (wages - 23890))
        else:
            assert kids == 2 and (wages <= 23890 or wages >= 65899)
            eitc = min(0.40 * wages, 7316) if wages <= 23890 else 0
        bill, rent, _ = housing("ME")
        paid = bill if row["tenure"] == "owner" else 0.15 * 0.85 * rent
        assert paid < 3350
        ptfc = min(1500, max(0, paid - 0.04 * wages))
        sales = combined_sales(joint, kids, wages)
        refund = (
            0.25 * eitc
            + ptfc
            + sales
            + awards["me-dependent-credit"]
            + awards["me-child-dependent-care:refundable"]
        )
        if joint and r["care"]:
            # Apply line 6 against PE tax at the original refund first. The
            # change to line 5 flows into net tax once when replacing refunds.
            taxable = wages - 31400 - 2 * 5250
            assert 54850 < taxable < 129750 and eitc == ptfc == sales == 0
            old_refund = 4 * 310 + 0.25 * (6000 * 0.20)
            net = (
                0.058 * 54850
                + 0.0675 * (taxable - 54850)
                - old_refund
                - awards["me-child-dependent-care:nonrefundable"]
            )
    return {"review-leave": leave, "review-refund": refund, "review-net": net}


def edit_totals(row):
    """Independent inputs from publication/profiles.yaml, editableInputs. Each starts at home."""
    if row["profile"] not in ("single", "mfj-two-children"):
        return {}
    edits = {
        "taxable-spending": dict(annualTaxableSpending=30000),
        "charitable-gifts": dict(annualCharitableGifts=8000),
        "medical-expenses": dict(annualUnreimbursedMedical=15000),
        "driving-distance": dict(annualMiles=15000),
        "no-gasoline": dict(litresPer100Km=0),
    }
    overrides = {
        "sales-rate": dict(combinedSalesPercent=9),
        "county-rate": dict(countyEffectivePercentOfGross=1),
        "city-rate": dict(cityEffectivePercentOfGross=1.5),
    }
    if row["tenure"] == "owner":
        edits["home-value"] = dict(homeValue=500000)
        edits["mortgage-interest"] = dict(annualMortgageInterest=15000)
        overrides["property-bill"] = dict(annualPropertyBill=6000)
        # No embedded relief on this example parcel.
        overrides["property-bill-before-relief"] = dict(
            annualPropertyBill=6000, propertyReliefAlreadyIncluded=False
        )
    else:
        edits["rent"] = dict(monthlyQualifyingRent=1800, qualifyingRentMonths=10)
        edits["housing-subsidy"] = {}  # Already unsubsidized.

    def price(**facts):
        return compute({**row, **facts})["total"]

    amounts = {k: price(household=v) for k, v in edits.items()}
    amounts.update({k: price(homeOverrides=v) for k, v in overrides.items()})
    unit = row["filingUnit"]
    for name, terms in (
        ("health-premium", dict(annualHealthPremium=3000, healthPremiumTreatment="after-tax")),
        ("traditional-401k", dict(traditional401kAnnual=10000)),
        ("roth-401k", dict(roth401kAnnual=6000)),
    ):
        amounts[name] = price(filingUnit={**unit, "adults": [{**adult, **terms} for adult in unit["adults"]]})
    if len(unit["adults"]) == 2:
        amounts["premium-payer"] = price(filingUnit={**unit, "defaultPremiumPayerId": "adult-2"})
    return {"edit-" + k: v for k, v in amounts.items()}


def calculate(row, quantities, cells):
    r = compute(row)
    lines = r["lines"]
    for field, x in cells.items():
        if x is not None:
            assert abs(lines[field.replace("_", "-")] - x) < 0.0001
    awards = r["credits"]
    return {
        **{key: value for key, value in lines.items() if not key.endswith("-gasoline")},
        "me-other-worker": 0,
        **{key.replace(":", "-"): value for key, value in awards.items() if not key.startswith("me-sales-")},
        "me-sales-fairness": awards["me-sales-fairness-" + row["filingUnit"]["filingStatus"]],
        "state-refund": sum(v for k, v in awards.items() if not k.endswith(":nonrefundable")),
        "state-payment": r["payment"],
        "me-before": r["pre"],
        "me-deduction": r["base"]["deduction"],
        "me-exemption": r["base"]["exemptions"],
        "me-agi": r["base"]["adjustedGrossIncome"],
        "me-taxable": r["base"]["taxableIncome"],
        "federal-agi": r["federal"]["adjustedGrossIncome"],
        "federal-taxable": r["federal"]["taxableIncome"],
        "federal-care": r["care"],
        "federal-eic": r["federal"]["earnedIncomeCredit"],
        "column-total": compute({**row, "home": "US-MD"})["total"],
        **adjustments(row, r, quantities["workers"]),
        **edit_totals(row),
    }
