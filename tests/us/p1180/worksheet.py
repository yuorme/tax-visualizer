"""Hand calculation behind golden.json for #1180. Reads publisher figures only, never the engine.

python3 -B tests/us/p1180/worksheet.py            check golden.json
python3 -B tests/us/p1180/worksheet.py --rows     price JSON rows from stdin
"""
import json
import sys
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts/us/acceptance"))
from worksheet import SOURCES, common  # noqa: E402

SINGLE, JOINT, HEAD = "single", "married-filing-jointly", "head-of-household"
# IT-2105-I (2026) page 10: over, base tax, rate.
NYC = {SINGLE: ((0, 0, ".03078"), (12000, 369, ".03762"), (25000, 858, ".03819"), (50000, 1813, ".03876")),
       JOINT: ((0, 0, ".03078"), (21600, 665, ".03762"), (45000, 1545, ".03819"), (90000, 3264, ".03876")),
       HEAD: ((0, 0, ".03078"), (14400, 443, ".03762"), (30000, 1030, ".03819"), (60000, 2176, ".03876"))}
NYS = {JOINT: ((0, 0, ".039"), (17150, 669, ".044"), (23600, 953, ".0515"), (27900, 1174, ".054"),
               (161550, 8391, ".059"), (323200, 17928, ".0685"), (2155350, 143430, ".0965"), (5000000, 417939, ".103")),
       SINGLE: ((0, 0, ".039"), (8500, 332, ".044"), (11700, 473, ".0515"), (13900, 586, ".054"),
                (80650, 4191, ".059"), (215400, 12141, ".0685"), (1077550, 71198, ".0965"), (5000000, 449714, ".103")),
       HEAD: ((0, 0, ".039"), (12800, 499, ".044"), (17650, 712, ".0515"), (20900, 879, ".054"),
              (107650, 5564, ".059"), (269300, 15101, ".0685"), (1616450, 107381, ".0965"), (5000000, 433894, ".103"))}
# Pages 3-7: flat rate through the first limit, then recapture base and incremental benefit.
FLAT = {JOINT: (161550, ".054"), SINGLE: (215400, ".059"), HEAD: (269300, ".059")}
RECAPTURE = {JOINT: ((161550, 333, 807), (323200, 1140, 3071), (2155350, 4211, 60350), (5000000, 64561, 32500)),
             SINGLE: ((215400, 567, 2047), (1077550, 2614, 30172), (5000000, 32786, 32500)),
             HEAD: ((269300, 787, 2559), (1616450, 3346, 45260), (5000000, 48606, 32500))}
STANDARD = {SINGLE: 8000, JOINT: 16050, HEAD: 11200}
# Page 8: fixed credit, end of the first band and the credit at that point.
SCHOOL = {SINGLE: (63, 12000, 21), JOINT: (125, 21600, 37), HEAD: (63, 14400, 25)}
# IT-270-I thresholds by claimed dependents.
ELIMINATION = {JOINT: (37765, 47580, 55992, 62691, 70218, 77199, 94340),
               HEAD: (32339, 37801, 47746, 55136, 61518, 67455, 76543, 90705)}
# IT-215-I Worksheet C: under, starting rate, excess over.
EIC_RATE = ((5000, ".30", 0), (7500, ".30", 4999), (15000, ".25", 0), (17500, ".25", 14999), (20000, ".20", 0),
            (22500, ".20", 19999), (40000, ".15", 0), (42500, ".15", 39999), (10**9, ".10", 0))
# Revenue Procedure figures by qualifying children: rate, earned amount, maximum, phaseout rate, threshold.
EIC = ((".0765", 8680, 664, ".0765", 10860), (".34", 13020, 4427, ".1598", 23890),
       (".40", 18290, 7316, ".2106", 23890), (".45", 18290, 8231, ".2106", 23890))
FEDERAL = {SINGLE: ((105700, 17966, ".24"), (201775, 41024, ".32"), (256225, 58448, ".35"), (640600, D("192979.25"), ".37")),
           JOINT: ((100800, 11600, ".22"), (211400, 35932, ".24"), (403550, 82048, ".32"))}
PEOPLE, NYC_PEOPLE, YONKERS_PEOPLE = 20002427, 8584629, 212603


def whole(value):
    return int(D(value).quantize(D(1), rounding=ROUND_HALF_UP))


def fraction(part, width):
    return (D(part) / width).quantize(D("0.0001"), rounding=ROUND_HALF_UP)


def bracket(taxable, rows):
    over, tax, rate = [row for row in rows if taxable > row[0]][-1] if taxable else rows[0]
    return tax + (taxable - over) * D(rate)


def state_tax(status, agi, taxable):
    tax = bracket(taxable, NYS[status])
    if agi <= 107650:
        return whole(tax)
    limit, rate = FLAT[status]
    if taxable <= limit:
        flat = taxable * D(rate)
        return whole(flat if agi >= 157650 else tax + (flat - tax) * fraction(agi - 107650, 50000))
    over, base, benefit = [row for row in RECAPTURE[status] if taxable > row[0]][-1]
    return whole(tax + base + benefit * fraction(min(50000, agi - over), 50000))


def federal_eic(joint, kids, income):
    if not income:
        return 0
    rate, _, maximum, phaseout, threshold = EIC[min(kids, 3)]
    middle = D(income // 50 * 50 + 25)  # The IRS table uses the middle of each $50 row.
    excess = max(D(0), middle - threshold - (7270 if joint else 0))
    return whole(max(D(0), min(D(maximum), middle * D(rate), maximum - excess * D(phaseout))))


def step(table, agi):
    return next((amount for top, amount in table if agi <= top), 0)


def city(status, agi, nyagi, taxable, kids, eic, state):
    """IT-201 lines 47-54 and 69-70a, then line 55, each weighted by residents."""
    people = kids + (2 if status == JOINT else 1)
    tax = whole(bracket(taxable, NYC[status]))
    if status == SINGLE:
        household = step(((10000, 15), (12500, 10)), agi)
    else:
        household = people * step(((15000, 30), (17500, 25), (20000, 15), (22500, 10)), agi)
    fixed, first, base = SCHOOL[status]
    fixed = fixed if agi <= 250000 else 0
    reduction = 0
    if taxable <= 500000:
        reduction = whole(taxable * D(".00171")) if taxable <= first else base + whole((taxable - first) * D(".00228"))
    line54 = max(0, tax - household)
    rate, over = next((rate, over) for under, rate, over in EIC_RATE if nyagi < under)
    cut = ((nyagi - over) * D(".00002")).quantize(D("0.0001"), rounding=ROUND_HALF_UP) if over else 0
    earned = whole(eic * (D(rate) - cut))
    eliminated = 0
    if kids:
        rows = ELIMINATION[JOINT if status == JOINT else HEAD]
        left = max(0, 5000 - max(0, agi - rows[min(kids, len(rows)) - 1]))
        eliminated = whole(D(max(0, line54 - earned) * left) / 5000)
    nyc = line54 - earned - eliminated - fixed - reduction
    yonkers = whole(max(0, state) * D(".1675"))
    return {"payment": D(line54 * NYC_PEOPLE + yonkers * YONKERS_PEOPLE) / PEOPLE, "nyc": nyc, "yonkers": yonkers,
            "city": float(D(max(0, nyc) * NYC_PEOPLE + yonkers * YONKERS_PEOPLE) / PEOPLE),
            "refund": float(D(max(0, -nyc) * NYC_PEOPLE) / PEOPLE)}


def federal_tax(status, taxable):
    if taxable < 100000:
        column = {SINGLE: 0, JOINT: 1, HEAD: 3}[status]
        for line in (SOURCES / "p672-tax-table.txt").read_text().replace(",", "").splitlines():
            fields = line.split()
            if len(fields) == 6 and all(x.isdigit() for x in fields) and int(fields[0]) <= taxable < int(fields[1]):
                return int(fields[2 + column])
        raise ValueError(taxable)
    over, tax, rate = [row for row in FEDERAL[status] if taxable > row[0]][-1]
    return tax + (taxable - over) * D(rate)


def price(row):
    """Wage-only renters. Kids are claimed dependents at home all year, ages under 19."""
    status, wages, premium, ages = row["status"], row["wages"], row["premium"], row.get("kids", [])
    joint, kids = status == JOINT, len(ages)
    agi = sum(wages) - premium
    people = kids + 1 + joint
    taxable = max(0, agi - STANDARD[status] - 1000 * kids)
    before = state_tax(status, agi, taxable)
    if status == SINGLE:
        household = step(((5000, 75), (6000, 60), (7000, 50), (20000, 45), (25000, 40), (28000, 20)), agi)
    else:
        household = step(((5000, 90), (6000, 75), (7000, 65), (22000, 60), (25000, 50), (28000, 40), (32000, 20)), agi)
        household += (people - 1) * step(((20000, 15), (25000, 10), (32000, 5)), agi) if household else 0
    eic = federal_eic(joint, kids, agi)
    award = sum(1000 if age < 4 else 500 for age in ages if age < 17)
    steps = max(0, agi // 1000 - (110 if joint else 75))
    state = max(0, before - household) - max(0, whole(eic * D(".3")) - household) - max(0, award - whole(steps * D("16.5")))
    local = city(status, agi, agi, taxable, kids, eic, state)

    fica = [D(w) - (premium if not i else 0) for i, w in enumerate(wages)]
    security = sum(min(w, 184500) for w in fica) * D(".062")
    medicare = sum(fica) * D(".0145")
    extra = max(0, sum(fica) - (250000 if joint else 200000)) * D(".009")
    leave = sum(min(w * D(".00432"), D("411.91")) for w in wages)
    disability = sum(D("31.2") for w in wages if w / 52 > 120)
    # State and city tax after no refundable award, plus the covered employee contributions, on Schedule A.
    # The 2026 limit falls 30% above $505,000 to a $10,000 floor.
    paid = max(0, before - household) + local.pop("payment") + leave + disability
    salt = min(paid, max(D(10000), 40400 - D(".3") * max(0, agi - 505000)))
    standard = {SINGLE: 16100, JOINT: 32200, HEAD: 24150}[status]
    income = max(D(0), agi - max(D(standard), salt))
    regular = D(federal_tax(status, income))
    young = sum(age < 17 for age in ages)
    children = 2200 * young + 500 * (kids - young)
    used = min(regular, children)
    # Schedule 8812: any unused child amount at 15% of earnings above $2,500, at most $1,700 a child.
    actc = min(2200 * young, children - used, 1700 * young, max(D(0), D(".15") * (agi - 2500)))
    federal = regular - used - actc - eic

    home = row.get("home", "US-NY")[3:]
    unit = {"adults": [{"id": str(i), "grossAnnualWages": w, "annualHealthPremium": 0 if i else premium}
                       for i, w in enumerate(wages)], "dependents": [{} for _ in ages]}
    cells, quantities = common({"state": home, "filingUnit": unit, "tenure": "renter"})
    if home != "NY":  # A comparison column keeps the home's spending and mileage.
        from worksheet import sales_tables
        cells["sales"] *= sales_tables()[1]["NY"] / sales_tables()[1][home]
    fuel = quantities["gallons"] * (.184 + .08 + .158 + .0005 + .1375 / 42)
    total = (float(federal + state + security + medicare + extra + leave + disability) + cells["sales"] + fuel
             + local["city"] - local["refund"])
    return {**local, "taxable": taxable, "state": state, "federal": float(federal), "total": total}


def rounded(result):
    return {key: round(value, 4) for key, value in result.items()}


if __name__ == "__main__":
    if "--rows" in sys.argv:
        print(json.dumps([rounded(price(row)) for row in json.load(sys.stdin)]))
    else:
        golden = json.loads(Path(__file__).with_name("golden.json").read_text())
        for row in golden["households"]:
            assert rounded(price(row["input"])) == row["expected"], (row["id"], rounded(price(row["input"])))
        print(len(golden["households"]), "rows match")
